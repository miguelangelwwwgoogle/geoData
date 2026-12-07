/* ==========================================================================
   Geospatial Web Services for geoData (100% Client-Side for GitHub Pages)
   - Place search (Photon + Nominatim + Google Maps URL/coords parser)
   - Public trail library discovery (Overpass API / OpenStreetMap routes)
   - Elevation enrichment (Open-Meteo Copernicus DEM 90m)
   - Two-point local/web finder + OSM Pedestrian/Bike Route Builder (OSRM)
   ========================================================================== */

(function (global) {
  'use strict';

  function fetchWithTimeout(url, options = {}, timeoutMs = 14000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
  }

  /* ========================================================================
     1. Place Search (Term, Coordinates, Google Maps URL)
     ======================================================================== */

  function parseDirectCoordsOrGoogleUrl(input) {
    const s = String(input || '').trim();
    // Direct "lat, lon"
    const direct = s.match(/^(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)$/);
    if (direct) {
      const lat = parseFloat(direct[1]);
      const lon = parseFloat(direct[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        return { name: `Coordenadas (${lat.toFixed(5)}, ${lon.toFixed(5)})`, subtitle: 'Ubicación directa', lat, lon, source: 'Coordenadas' };
      }
    }
    // Google Maps URL patterns: @lat,lon or ?q=lat,lon or !3dLAT!4dLON
    const gAt = s.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
    const g3d = s.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
    const gQ = s.match(/[?&]q=(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
    const hit = g3d || gAt || gQ;
    if (hit) {
      const lat = parseFloat(hit[1]);
      const lon = parseFloat(hit[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        return { name: 'Ubicación de Google Maps', subtitle: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, lat, lon, source: 'Google Maps URL' };
      }
    }
    return null;
  }

  async function searchPlace(query, biasLat = 36.7782, biasLon = -6.3543) {
    const q = String(query || '').trim();
    if (!q) return [];

    const direct = parseDirectCoordsOrGoogleUrl(q);
    if (direct) return [direct];

    const results = [];
    const seen = new Set();

    const addResult = (item) => {
      if (!Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return;
      const key = `${item.lat.toFixed(4)},${item.lon.toFixed(4)}`;
      if (seen.has(key)) return;
      seen.add(key);
      results.push(item);
    };

    // 1. Photon (Komoot) — fast & great for restaurants/POIs ("Casa Bigote", "Restaurante El Bigote, Sanlúcar")
    try {
      const pUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lat=${biasLat.toFixed(4)}&lon=${biasLon.toFixed(4)}`;
      const res = await fetchWithTimeout(pUrl, {}, 9000);
      if (res.ok) {
        const data = await res.json();
        for (const f of data.features || []) {
          const [lon, lat] = f.geometry.coordinates;
          const p = f.properties || {};
          const name = p.name || p.street || p.city || q;
          const subtitle = [p.street, p.housenumber, p.city || p.town || p.village, p.state, p.country]
            .filter(Boolean)
            .join(', ');
          addResult({ name, subtitle: subtitle || p.osm_value || 'OpenStreetMap', lat, lon, source: 'Photon/OSM' });
        }
      }
    } catch (_) {
      // fallback to Nominatim
    }

    // 2. Nominatim (OpenStreetMap) — complementary structured search
    try {
      const nUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&q=${encodeURIComponent(q)}`;
      const res = await fetchWithTimeout(nUrl, { headers: { Accept: 'application/json' } }, 9000);
      if (res.ok) {
        const arr = await res.json();
        for (const item of arr || []) {
          const lat = parseFloat(item.lat);
          const lon = parseFloat(item.lon);
          const parts = String(item.display_name || '').split(',');
          addResult({
            name: parts[0].trim() || q,
            subtitle: parts.slice(1, 4).join(',').trim(),
            lat,
            lon,
            source: 'Nominatim'
          });
        }
      }
    } catch (_) {
      // ignore if offline
    }

    // Smart retry if user typed colloquial restaurant name like "restaurante el bigote, sanlucar"
    if (results.length === 0 && /\b(restaurante|bar|meson|venta|taberna)\b/i.test(q)) {
      const simplified = q.replace(/\b(restaurante|bar|meson|venta|taberna|el|la|los|las)\b/gi, ' ').replace(/\s+/g, ' ').trim();
      if (simplified.length >= 4 && simplified.toLowerCase() !== q.toLowerCase()) {
        return searchPlace(simplified, biasLat, biasLon);
      }
    }

    return results.slice(0, 7);
  }

  function buildGoogleMapsSearchUrl(query, lat, lon) {
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lon.toFixed(6)}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query || 'Sanlúcar de Barrameda')}`;
  }

  /* ========================================================================
     2. Route Proximity & Two-Point Local Matching
     ======================================================================== */

  function minDistanceToRouteKm(route, lat, lon) {
    const pts = (route.analyzed && route.analyzed.points) || route.track || [];
    if (pts.length === 0) return Infinity;
    let minM = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = global.GPXEngine.haversineMeters(lat, lon, pts[i].lat, pts[i].lon);
      if (d < minM) minM = d;
    }
    return Number((minM / 1000).toFixed(2));
  }

  function findLocalRoutesBetween(allRoutes, ptA, ptB, toleranceKm = 1.8) {
    const matches = [];
    for (const r of allRoutes) {
      const distA = minDistanceToRouteKm(r, ptA.lat, ptA.lon);
      const distB = minDistanceToRouteKm(r, ptB.lat, ptB.lon);
      if (distA <= toleranceKm && distB <= toleranceKm) {
        matches.push({
          route: r,
          distAKm: distA,
          distBKm: distB,
          scoreKm: Number((distA + distB).toFixed(2))
        });
      }
    }
    return matches.sort((a, b) => a.scoreKm - b.scoreKm);
  }

  /* ========================================================================
     3. Elevation Enrichment (Open-Meteo Copernicus DEM 90m — free, CORS)
     ======================================================================== */

  async function enrichTrackElevation(track) {
    if (!track || track.length === 0) return track;

    // Sample up to 90 evenly spaced points to stay fast & well within 100-coord API limit
    const maxSamples = 85;
    const step = track.length > maxSamples ? (track.length - 1) / (maxSamples - 1) : 1;
    const sampleIndices = [];
    for (let i = 0; i < Math.min(track.length, maxSamples); i++) {
      const idx = Math.min(track.length - 1, Math.round(i * step));
      if (sampleIndices[sampleIndices.length - 1] !== idx) sampleIndices.push(idx);
    }
    if (sampleIndices[sampleIndices.length - 1] !== track.length - 1) {
      sampleIndices.push(track.length - 1);
    }

    const lats = sampleIndices.map((idx) => track[idx].lat.toFixed(5)).join(',');
    const lons = sampleIndices.map((idx) => track[idx].lon.toFixed(5)).join(',');

    try {
      const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`;
      const res = await fetchWithTimeout(url, {}, 10000);
      if (!res.ok) return track;
      const data = await res.json();
      const eles = data.elevation;
      if (!Array.isArray(eles) || eles.length !== sampleIndices.length) return track;

      // Interpolate elevations across every point in the full track
      const out = track.map((p) => ({ ...p }));
      for (let s = 0; s < sampleIndices.length - 1; s++) {
        const i0 = sampleIndices[s];
        const i1 = sampleIndices[s + 1];
        const e0 = Number(eles[s]) || 0;
        const e1 = Number(eles[s + 1]) || 0;
        const span = Math.max(1, i1 - i0);
        for (let k = i0; k <= i1; k++) {
          const t = (k - i0) / span;
          out[k].ele = Number((e0 + (e1 - e0) * t).toFixed(1));
        }
      }
      return out;
    } catch (_) {
      return track;
    }
  }

  /* ========================================================================
     4. Public Trail Libraries Search (Overpass API — OSM Hiking/Cycling Routes)
     ======================================================================== */

  function extractTrackFromOverpassRelation(rel) {
    const members = rel.members || [];
    const segments = [];
    for (const m of members) {
      if (m.type === 'way' && Array.isArray(m.geometry) && m.geometry.length >= 2) {
        segments.push(m.geometry.map((g) => ({ lat: g.lat, lon: g.lon, ele: 0 })));
      }
    }
    if (segments.length === 0) return [];

    // Greedily chain segments by nearest endpoint so polyline doesn't jump wildly
    const ordered = [segments.shift()];
    while (segments.length > 0 && ordered.length < 180) {
      const curr = ordered[ordered.length - 1];
      const tail = curr[curr.length - 1];
      let bestIdx = 0;
      let bestDist = Infinity;
      let shouldReverse = false;
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const dStart = global.GPXEngine.haversineMeters(tail.lat, tail.lon, seg[0].lat, seg[0].lon);
        const dEnd = global.GPXEngine.haversineMeters(tail.lat, tail.lon, seg[seg.length - 1].lat, seg[seg.length - 1].lon);
        if (dStart < bestDist) {
          bestDist = dStart;
          bestIdx = i;
          shouldReverse = false;
        }
        if (dEnd < bestDist) {
          bestDist = dEnd;
          bestIdx = i;
          shouldReverse = true;
        }
      }
      const nextSeg = segments.splice(bestIdx, 1)[0];
      ordered.push(shouldReverse ? nextSeg.reverse() : nextSeg);
    }

    const flat = [];
    for (const seg of ordered) {
      for (const pt of seg) {
        const prev = flat[flat.length - 1];
        if (!prev || prev.lat !== pt.lat || prev.lon !== pt.lon) {
          flat.push(pt);
        }
      }
    }
    // Downsample if huge
    if (flat.length > 900) {
      const step = Math.ceil(flat.length / 600);
      return flat.filter((_, i) => i % step === 0 || i === flat.length - 1);
    }
    return flat;
  }

  const overpassCache = new Map();
  const OVERPASS_CACHE_TTL_MS = 180000;

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function bboxFromRadius(lat, lon, radiusKm) {
    const dLat = radiusKm / 111.32;
    const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
    const dLon = radiusKm / (111.32 * cosLat);
    return {
      south: Math.max(-85, lat - dLat),
      west: Math.max(-180, lon - dLon),
      north: Math.min(85, lat + dLat),
      east: Math.min(180, lon + dLon)
    };
  }

  async function queryOverpass(ql, onStatus = null) {
    const cached = overpassCache.get(ql);
    if (cached && Date.now() - cached.at < OVERPASS_CACHE_TTL_MS) {
      return cached.data;
    }

    const endpoints = [
      { name: 'Overpass DE', url: 'https://overpass-api.de/api/interpreter' },
      { name: 'Private.coffee', url: 'https://overpass.private.coffee/api/interpreter' },
      { name: 'VK Maps OSM', url: 'https://maps.mail.ru/osm/tools/overpass/api/interpreter' }
    ];

    let lastReason = 'servidores ocupados';
    const maxRounds = 2;

    for (let round = 0; round < maxRounds; round++) {
      if (round > 0) {
        if (onStatus) onStatus('Servidores ocupados, reintentando consulta...');
        await sleep(1600);
      }

      for (let i = 0; i < endpoints.length; i++) {
        const ep = endpoints[i];
        if (onStatus) {
          onStatus(`Consultando ${ep.name} (${i + 1}/${endpoints.length}${round > 0 ? ', reintento' : ''})...`);
        }
        try {
          const res = await fetchWithTimeout(
            ep.url,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
                Accept: 'application/json'
              },
              body: 'data=' + encodeURIComponent(ql)
            },
            22000
          );

          const text = await res.text();
          const trimmed = text.trim();

          if (!res.ok) {
            lastReason = `${ep.name} HTTP ${res.status}`;
            continue;
          }

          // Overpass sometimes returns XML/HTML error pages even with HTTP 200
          if (!trimmed.startsWith('{')) {
            const remarkMatch = trimmed.match(/<p[^>]*>([^<]+)<\/p>/i) || trimmed.match(/remark[^>]*>([^<]+)</i);
            lastReason = remarkMatch ? `${ep.name}: ${remarkMatch[1].trim()}` : `${ep.name} devolvió XML/HTML temporal`;
            continue;
          }

          const data = JSON.parse(trimmed);
          // If Overpass returned a timeout remark with zero elements, try next mirror
          if (data.remark && (!data.elements || data.elements.length === 0)) {
            lastReason = `${ep.name}: ${data.remark}`;
            continue;
          }

          overpassCache.set(ql, { at: Date.now(), data });
          return data;
        } catch (err) {
          lastReason = err && err.name === 'AbortError' ? `${ep.name}: tiempo agotado` : `${ep.name}: ${err.message}`;
        }
      }
    }

    throw new Error(`Servidores Overpass ocupados (${lastReason}).`);
  }

  async function searchPublicRoutes({ lat, lon, radiusKm = 10, minDistKm = 0, maxDistKm = 100, activity = 'all', onStatus = null }) {
    const safeRadiusKm = Math.min(35, Math.max(0.5, Number(radiusKm) || 10));
    const bb = bboxFromRadius(lat, lon, safeRadiusKm);
    const bboxStr = `${bb.south.toFixed(5)},${bb.west.toFixed(5)},${bb.north.toFixed(5)},${bb.east.toFixed(5)}`;

    const routeFilter =
      activity === 'bici'
        ? '"route"~"^(bicycle|mtb)$"'
        : activity === 'senderismo'
          ? '"route"~"^(hiking|foot|walking)$"'
          : '"route"~"^(hiking|foot|walking|bicycle|mtb)$"';

    // BBox query is 10x-50x faster on Overpass than around: on relations
    const ql = `[out:json][timeout:20][maxsize:16777216];
(
  relation["type"="route"][${routeFilter}](${bboxStr});
);
out geom 25;`;

    const data = await queryOverpass(ql, onStatus);
    const items = [];

    for (const el of data.elements || []) {
      if (el.type !== 'relation') continue;
      const tags = el.tags || {};
      const track = extractTrackFromOverpassRelation(el);
      if (track.length < 3) continue;

      const act = /bicycle|mtb/.test(tags.route || '') ? 'bici' : 'senderismo';
      const analyzed = global.GPXEngine.analyzeTrack(track, act);
      const distKm = analyzed.stats.distanceKm;

      if (distKm < minDistKm || distKm > maxDistKm) continue;

      const proxKm = minDistanceToRouteKm({ track }, lat, lon);
      if (proxKm > safeRadiusKm + 0.5) continue;

      const name = tags.name || tags.ref || `Ruta OSM #${el.id}`;

      items.push({
        osmId: el.id,
        name,
        ref: tags.ref || '',
        network: tags.network || '',
        activity: act,
        distanceKm: distKm,
        proximityKm: proxKm,
        description: tags.description || tags.note || `Ruta pública oficial catalogada en OpenStreetMap (${tags.route || 'trail'}).`,
        operator: tags.operator || 'OpenStreetMap / Waymarked Trails',
        track
      });
    }

    return items.sort((a, b) => a.proximityKm - b.proximityKm);
  }

  async function searchPublicRoutesBetween(ptA, ptB, onStatus = null) {
    const midLat = (ptA.lat + ptB.lat) / 2;
    const midLon = (ptA.lon + ptB.lon) / 2;
    const spanKm = global.GPXEngine.haversineMeters(ptA.lat, ptA.lon, ptB.lat, ptB.lon) / 1000;
    const radiusKm = Math.max(3, Math.min(25, spanKm * 0.75 + 2));

    const candidates = await searchPublicRoutes({
      lat: midLat,
      lon: midLon,
      radiusKm,
      minDistKm: 0.3,
      maxDistKm: 250,
      activity: 'all',
      onStatus
    });

    const tol = Math.max(1.5, spanKm * 0.35);
    return candidates
      .map((c) => {
        const distAKm = minDistanceToRouteKm({ track: c.track }, ptA.lat, ptA.lon);
        const distBKm = minDistanceToRouteKm({ track: c.track }, ptB.lat, ptB.lon);
        return { ...c, distAKm, distBKm, connectsBoth: distAKm <= tol && distBKm <= tol };
      })
      .sort((a, b) => (a.distAKm + a.distBKm) - (b.distAKm + b.distBKm))
      .slice(0, 8);
  }

  function getExternalLibraryLinks(lat, lon, queryText = '') {
    const z = 13;
    return [
      {
        label: 'Waymarked Trails (Senderismo)',
        url: `https://hiking.waymarkedtrails.org/#?map=${z}.0/${lat.toFixed(4)}/${lon.toFixed(4)}`
      },
      {
        label: 'Waymarked Trails (Ciclismo)',
        url: `https://cycling.waymarkedtrails.org/#?map=${z}.0/${lat.toFixed(4)}/${lon.toFixed(4)}`
      },
      {
        label: 'Wikiloc (zona actual)',
        url: `https://es.wikiloc.com/rutas?q=${encodeURIComponent(queryText || `${lat.toFixed(4)},${lon.toFixed(4)}`)}`
      },
      {
        label: 'Google Maps',
        url: buildGoogleMapsSearchUrl(queryText, lat, lon)
      }
    ];
  }

  /* ========================================================================
     5. Pedestrian / Cycling Route Builder over Existing OSM Trails (OSRM)
     ======================================================================== */

  async function buildOsmRoute(ptA, ptB, profile = 'foot') {
    const coords = `${ptA.lon.toFixed(6)},${ptA.lat.toFixed(6)};${ptB.lon.toFixed(6)},${ptB.lat.toFixed(6)}`;
    const isBike = profile === 'bike';

    const endpoints = isBike
      ? [
          `https://routing.openstreetmap.de/routed-bike/route/v1/bike/${coords}?overview=full&geometries=geojson&steps=true`,
          `https://router.project-osrm.org/route/v1/cycling/${coords}?overview=full&geometries=geojson&steps=true`
        ]
      : [
          `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coords}?overview=full&geometries=geojson&steps=true`,
          `https://router.project-osrm.org/route/v1/foot/${coords}?overview=full&geometries=geojson&steps=true`
        ];

    let routeJson = null;
    let usedEngine = 'OpenStreetMap (OSRM FOSSGIS)';
    let lastErr = null;

    for (let i = 0; i < endpoints.length; i++) {
      try {
        const res = await fetchWithTimeout(endpoints[i], {}, 12000);
        if (!res.ok) continue;
        const data = await res.json();
        if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
          routeJson = data.routes[0];
          usedEngine = i === 0
            ? (isBike ? 'OSM Caminos Ciclistas (FOSSGIS)' : 'OSM Caminos Peatonales (FOSSGIS)')
            : 'OSRM OpenStreetMap';
          break;
        }
      } catch (err) {
        lastErr = err;
      }
    }

    if (!routeJson || !routeJson.geometry || !routeJson.geometry.coordinates) {
      throw lastErr || new Error('No se pudo calcular la ruta sobre caminos existentes.');
    }

    let track = routeJson.geometry.coordinates.map(([lon, lat]) => ({
      lat: Number(lat.toFixed(6)),
      lon: Number(lon.toFixed(6)),
      ele: 0
    }));

    // Enrich with real Copernicus DEM terrain elevation from Open-Meteo
    track = await enrichTrackElevation(track);

    // Extract notable street/trail names from steps
    const streetNames = [];
    for (const leg of routeJson.legs || []) {
      for (const st of leg.steps || []) {
        if (st.name && st.name.trim() && !streetNames.includes(st.name.trim())) {
          streetNames.push(st.name.trim());
        }
      }
    }

    const nameA = ptA.name || `${ptA.lat.toFixed(4)}, ${ptA.lon.toFixed(4)}`;
    const nameB = ptB.name || `${ptB.lat.toFixed(4)}, ${ptB.lon.toFixed(4)}`;
    const distKm = Number((routeJson.distance / 1000).toFixed(2));
    const activity = isBike ? 'bici' : 'senderismo';
    const analyzed = global.GPXEngine.analyzeTrack(track, activity);

    return {
      id: 'osm-gen-' + Date.now().toString(36),
      name: `${isBike ? 'Ruta Bici' : 'Ruta Peatonal'}: ${nameA} → ${nameB}`,
      zone: 'Mis Rutas',
      activity,
      difficulty: distKm > 15 || analyzed.stats.ascentM > 250 ? 'Media' : 'Baja',
      circular: false,
      source: usedEngine,
      description: `Ruta ${isBike ? 'ciclista' : 'peatonal'} generada automáticamente por caminos y calles existentes de OpenStreetMap (${distKm} km, +${analyzed.stats.ascentM} m).${
        streetNames.length ? ' Pasa por: ' + streetNames.slice(0, 6).join(', ') + '.' : ''
      }`,
      tips: 'Ruta calculada sobre la red cartográfica de OpenStreetMap con altitudes reales (Open-Meteo DEM). Revisa cruces y señalización sobre el terreno.',
      isUserRoute: true,
      track,
      pois: [
        {
          id: 'gen-poi-a-' + Date.now().toString(36),
          name: 'Origen: ' + nameA,
          category: 'fuente',
          lat: ptA.lat,
          lon: ptA.lon,
          description: `Punto de salida seleccionado (${ptA.lat.toFixed(5)}, ${ptA.lon.toFixed(5)}).`,
          author: 'geoData Router',
          comments: []
        },
        {
          id: 'gen-poi-b-' + Date.now().toString(36),
          name: 'Destino: ' + nameB,
          category: 'mirador',
          lat: ptB.lat,
          lon: ptB.lon,
          description: `Punto de llegada seleccionado (${ptB.lat.toFixed(5)}, ${ptB.lon.toFixed(5)}).`,
          author: 'geoData Router',
          comments: []
        }
      ],
      comments: []
    };
  }

  global.GeoServices = {
    searchPlace,
    buildGoogleMapsSearchUrl,
    minDistanceToRouteKm,
    findLocalRoutesBetween,
    enrichTrackElevation,
    searchPublicRoutes,
    searchPublicRoutesBetween,
    getExternalLibraryLinks,
    buildOsmRoute
  };
})(window);
