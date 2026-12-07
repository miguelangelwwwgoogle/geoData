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

  /* ========================================================================
     6. Smart Sightseeing POI Discovery (OSM + Wikipedia ES),
        TSP Shortest-Order Optimizer (Nearest-Neighbor + 2-Opt),
        and Multi-Waypoint Pedestrian Tour Builder
     ======================================================================== */

  function formatOpeningHoursEs(raw) {
    if (!raw) return null;
    return String(raw)
      .replace(/\b24\/7\b/g, 'Abierto 24 h')
      .replace(/\bMo\b/g, 'Lun')
      .replace(/\bTu\b/g, 'Mar')
      .replace(/\bWe\b/g, 'Mié')
      .replace(/\bTh\b/g, 'Jue')
      .replace(/\bFr\b/g, 'Vie')
      .replace(/\bSa\b/g, 'Sáb')
      .replace(/\bSu\b/g, 'Dom')
      .replace(/\bPH\b/g, 'Festivos')
      .replace(/\boff\b/gi, 'cerrado')
      .trim();
  }

  function classifyOsmPoi(tags) {
    const h = (tags.historic || '').toLowerCase();
    const t = (tags.tourism || '').toLowerCase();
    const n = (tags.natural || '').toLowerCase();
    const l = (tags.leisure || '').toLowerCase();
    const a = (tags.amenity || '').toLowerCase();

    if (t === 'viewpoint' || n === 'peak' || n === 'cliff') {
      return { category: 'mirador', subType: t === 'viewpoint' ? 'Mirador' : 'Alto / Vistas', group: 'mirador', score: 26 };
    }
    if (h) {
      const subMap = {
        castle: 'Castillo / Fortaleza',
        ruins: 'Ruinas históricas',
        archaeological_site: 'Yacimiento arqueológico',
        monument: 'Monumento',
        memorial: 'Memorial histórico',
        palace: 'Palacio',
        manor: 'Casa señorial',
        fort: 'Fuerte / Baluarte',
        city_gate: 'Puerta histórica',
        tower: 'Torre histórica'
      };
      return { category: 'historia', subType: subMap[h] || 'Patrimonio histórico', group: 'historia', score: 30 };
    }
    if (t === 'museum') {
      return { category: 'historia', subType: 'Museo', group: 'historia', score: 28 };
    }
    if (a === 'place_of_worship') {
      return { category: 'historia', subType: 'Iglesia / Templo', group: 'historia', score: 22 };
    }
    if (n === 'beach') {
      return { category: 'playa', subType: 'Playa / Costa', group: 'naturaleza', score: 22 };
    }
    if (l === 'nature_reserve' || n === 'wetland' || tags.leisure === 'bird_hide') {
      return { category: 'aves', subType: 'Espacio natural / Fauna', group: 'naturaleza', score: 27 };
    }
    if (l === 'garden' || l === 'park' || n === 'spring' || n === 'cave_entrance') {
      return { category: 'naturaleza', subType: l === 'garden' ? 'Jardín histórico' : 'Naturaleza', group: 'naturaleza', score: 22 };
    }
    if (t === 'attraction' || t === 'artwork' || t === 'gallery' || a === 'theatre' || a === 'fountain') {
      return { category: 'historia', subType: t === 'artwork' ? 'Arte / Escultura' : 'Punto de interés', group: 'cultura', score: 24 };
    }
    return { category: 'naturaleza', subType: 'Punto de interés', group: 'cultura', score: 18 };
  }

  function classifyWikipediaTitle(title, extract = '') {
    const txt = `${title} ${extract}`.toLowerCase();
    if (/mirador|faro|cerro|pico|acantilado|vista/.test(txt)) {
      return { category: 'mirador', subType: 'Mirador / Hito', group: 'mirador' };
    }
    if (/playa|caleta|bahía|costa|desembocadura/.test(txt)) {
      return { category: 'playa', subType: 'Playa / Costa', group: 'naturaleza' };
    }
    if (/laguna|marisma|pinar|parque natural|doñana|reserva|salina|jardín|bosque/.test(txt)) {
      return { category: 'naturaleza', subType: 'Espacio natural', group: 'naturaleza' };
    }
    if (/castillo|palacio|iglesia|convento|basílica|ruina|yacimiento|romano|santuario|muralla|torre|monumento|museo|plaza|puerta|bodega/.test(txt)) {
      return { category: 'historia', subType: 'Patrimonio / Monumento', group: 'historia' };
    }
    return { category: 'historia', subType: 'Lugar de interés (Wikipedia)', group: 'cultura' };
  }

  async function fetchWikipediaGeosearch(lat, lon, radiusKm) {
    const radiusM = Math.min(10000, Math.max(400, Math.round(radiusKm * 1000)));
    const geoUrl = `https://es.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${lat.toFixed(5)}|${lon.toFixed(5)}&gsradius=${radiusM}&gslimit=25&format=json&origin=*`;
    try {
      const res = await fetchWithTimeout(geoUrl, {}, 9000);
      if (!res.ok) return [];
      const data = await res.json();
      const hits = (data.query && data.query.geosearch) || [];
      if (hits.length === 0) return [];

      const ids = hits.map((h) => h.pageid).join('|');
      const detUrl = `https://es.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages|info&exintro=1&explaintext=1&exsentences=3&piprop=thumbnail&pithumbsize=540&inprop=url&pageids=${ids}&format=json&origin=*`;
      const detRes = await fetchWithTimeout(detUrl, {}, 9000);
      const detJson = detRes.ok ? await detRes.json() : {};
      const pages = (detJson.query && detJson.query.pages) || {};

      return hits
        .map((h) => {
          const p = pages[String(h.pageid)] || {};
          const extract = (p.extract || '').trim();
          const cls = classifyWikipediaTitle(h.title, extract);
          return {
            name: h.title,
            lat: h.lat,
            lon: h.lon,
            category: cls.category,
            subType: cls.subType,
            group: cls.group,
            description: extract || `Punto de interés documentado en Wikipedia cerca del inicio.`,
            photo: (p.thumbnail && p.thumbnail.source) || null,
            wikiUrl: p.fullurl || `https://es.wikipedia.org/?curid=${h.pageid}`,
            openingHours: null,
            fee: null,
            wheelchair: null,
            website: null,
            phone: null,
            address: null,
            source: 'Wikipedia',
            score: ((p.thumbnail && p.thumbnail.source) ? 20 : 0) + (extract ? 12 : 0) + 18
          };
        })
        // Skip generic municipality article if it's the whole city itself and we have better spots
        .filter((item) => !/^(provincia de |andalucía|españa|cádiz)$/i.test(item.name));
    } catch (_) {
      return [];
    }
  }

  async function enrichOsmPoisWithWikipedia(osmPois) {
    // Batch-fetch Wikipedia thumbnails & extracts for OSM POIs that carry a wikipedia="es:..." tag
    const titles = [];
    const titleToPois = new Map();
    for (const p of osmPois) {
      if (!p._wikiTag) continue;
      const m = String(p._wikiTag).match(/^es:(.+)$/i);
      if (!m) continue;
      const title = m[1].trim();
      if (!titleToPois.has(title)) {
        titleToPois.set(title, []);
        titles.push(title);
      }
      titleToPois.get(title).push(p);
    }

    if (titles.length === 0) return;
    try {
      const batch = titles.slice(0, 25).join('|');
      const url = `https://es.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages|info&exintro=1&explaintext=1&exsentences=3&piprop=thumbnail&pithumbsize=540&inprop=url&redirects=1&titles=${encodeURIComponent(batch)}&format=json&origin=*`;
      const res = await fetchWithTimeout(url, {}, 9000);
      if (!res.ok) return;
      const json = await res.json();
      const pages = (json.query && json.query.pages) || {};
      const byTitle = new Map();
      for (const page of Object.values(pages)) {
        if (page.missing !== undefined) continue;
        byTitle.set(String(page.title || '').toLowerCase(), page);
      }
      for (const [title, list] of titleToPois.entries()) {
        const page = byTitle.get(title.toLowerCase());
        if (!page) continue;
        for (const p of list) {
          if (!p.photo && page.thumbnail && page.thumbnail.source) {
            p.photo = page.thumbnail.source;
            p.score += 18;
          }
          if (page.extract && (!p.description || p.description.length < 40)) {
            p.description = page.extract.trim();
            p.score += 8;
          }
          if (!p.wikiUrl && page.fullurl) p.wikiUrl = page.fullurl;
        }
      }
    } catch (_) {
      // non-fatal
    }
  }

  async function discoverNearbySightseeingPois({
    lat,
    lon,
    radiusKm = 2.5,
    groups = ['historia', 'mirador', 'naturaleza', 'cultura'],
    maxResults = 16,
    onStatus = null
  }) {
    const safeRadiusKm = Math.min(12, Math.max(0.3, Number(radiusKm) || 2.5));
    const bb = bboxFromRadius(lat, lon, safeRadiusKm);
    const bboxStr = `${bb.south.toFixed(5)},${bb.west.toFixed(5)},${bb.north.toFixed(5)},${bb.east.toFixed(5)}`;
    const groupSet = new Set(groups && groups.length ? groups : ['historia', 'mirador', 'naturaleza', 'cultura']);

    const qlParts = [];
    if (groupSet.has('historia')) {
      qlParts.push(`nwr["historic"]["name"](${bboxStr});`);
      qlParts.push(`nwr["tourism"="museum"]["name"](${bboxStr});`);
      qlParts.push(`nwr["amenity"="place_of_worship"]["heritage"]["name"](${bboxStr});`);
    }
    if (groupSet.has('mirador')) {
      qlParts.push(`nwr["tourism"="viewpoint"]["name"](${bboxStr});`);
      qlParts.push(`nwr["natural"~"^(peak|cliff)$"]["name"](${bboxStr});`);
    }
    if (groupSet.has('naturaleza')) {
      qlParts.push(`nwr["leisure"~"^(nature_reserve|garden|bird_hide)$"]["name"](${bboxStr});`);
      qlParts.push(`nwr["natural"~"^(spring|wetland|beach|cave_entrance)$"]["name"](${bboxStr});`);
    }
    if (groupSet.has('cultura')) {
      qlParts.push(`nwr["tourism"~"^(attraction|artwork|gallery)$"]["name"](${bboxStr});`);
      qlParts.push(`nwr["amenity"~"^(theatre|fountain)$"]["name"](${bboxStr});`);
    }

    const ql = `[out:json][timeout:20][maxsize:12582912];
(
  ${qlParts.join('\n  ')}
);
out center 90;`;

    if (onStatus) onStatus('Buscando monumentos, ruinas, miradores y espacios naturales...');

    // Query Overpass + Wikipedia Geosearch in parallel for rich results + real photos
    const [overpassRes, wikiPois] = await Promise.all([
      queryOverpass(ql, onStatus).catch(() => ({ elements: [] })),
      fetchWikipediaGeosearch(lat, lon, safeRadiusKm)
    ]);

    const osmPois = [];
    for (const el of overpassRes.elements || []) {
      const tags = el.tags || {};
      const name = (tags['name:es'] || tags.name || '').trim();
      if (!name) continue;
      const pLat = el.lat !== undefined ? el.lat : (el.center && el.center.lat);
      const pLon = el.lon !== undefined ? el.lon : (el.center && el.center.lon);
      if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) continue;

      const distKm = global.GPXEngine.haversineMeters(lat, lon, pLat, pLon) / 1000;
      if (distKm > safeRadiusKm + 0.15) continue;

      const cls = classifyOsmPoi(tags);
      if (!groupSet.has(cls.group)) continue;

      const openingHours = formatOpeningHoursEs(tags.opening_hours);
      const fee = tags.fee === 'yes' ? 'De pago' : tags.fee === 'no' ? 'Entrada gratuita' : (tags.charge || null);
      const wheelchair = tags.wheelchair === 'yes' ? 'Accesible' : tags.wheelchair === 'limited' ? 'Accesibilidad parcial' : tags.wheelchair === 'no' ? 'No adaptado' : null;
      const directImage = tags.image && /^https?:\/\//i.test(tags.image) ? tags.image : null;
      const address = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ') || null;
      const desc = (tags['description:es'] || tags.description || tags.note || '').trim();

      let score = cls.score;
      if (openingHours) score += 10;
      if (directImage) score += 15;
      if (tags.wikipedia) score += 14;
      if (tags.heritage) score += 10;
      if (desc) score += 8;

      osmPois.push({
        name,
        lat: Number(pLat.toFixed(6)),
        lon: Number(pLon.toFixed(6)),
        category: cls.category,
        subType: cls.subType,
        group: cls.group,
        description: desc || `${cls.subType} localizado en OpenStreetMap.`,
        photo: directImage,
        openingHours,
        fee,
        wheelchair,
        website: tags.website || tags['contact:website'] || null,
        phone: tags.phone || tags['contact:phone'] || null,
        address,
        wikiUrl: null,
        _wikiTag: tags.wikipedia || null,
        source: 'OpenStreetMap',
        score
      });
    }

    if (onStatus) onStatus('Enriqueciendo con fotos y resúmenes de Wikipedia...');
    await enrichOsmPoisWithWikipedia(osmPois);

    // Merge OSM + Wikipedia POIs (deduplicate spots within 85m or same normalized name)
    const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    const merged = [...osmPois];

    for (const wp of wikiPois) {
      if (!groupSet.has(wp.group)) continue;
      const distKm = global.GPXEngine.haversineMeters(lat, lon, wp.lat, wp.lon) / 1000;
      if (distKm > safeRadiusKm + 0.15) continue;

      const wpKey = norm(wp.name);
      const match = merged.find((m) => {
        const d = global.GPXEngine.haversineMeters(m.lat, m.lon, wp.lat, wp.lon);
        const mKey = norm(m.name);
        return d < 85 || (d < 250 && (mKey.includes(wpKey) || wpKey.includes(mKey)));
      });

      if (match) {
        if (!match.photo && wp.photo) { match.photo = wp.photo; match.score += 18; }
        if (wp.description && wp.description.length > match.description.length) match.description = wp.description;
        if (!match.wikiUrl && wp.wikiUrl) match.wikiUrl = wp.wikiUrl;
        match.source = 'OSM + Wikipedia';
      } else {
        merged.push(wp);
      }
    }

    // Deduplicate remaining OSM near-duplicates (e.g. node + way for same plaza/castle)
    const unique = [];
    for (const item of merged.sort((a, b) => b.score - a.score)) {
      const iKey = norm(item.name);
      const dup = unique.find((u) => {
        const d = global.GPXEngine.haversineMeters(u.lat, u.lon, item.lat, item.lon);
        return d < 55 || (norm(u.name) === iKey && d < 300);
      });
      if (!dup) {
        const distFromStartKm = Number((global.GPXEngine.haversineMeters(lat, lon, item.lat, item.lon) / 1000).toFixed(2));
        delete item._wikiTag;
        unique.push({
          ...item,
          id: 'tour-cand-' + Date.now().toString(36) + '-' + unique.length,
          distFromStartKm
        });
      }
    }

    // Rank by rich metadata + proximity bonus
    unique.sort((a, b) => (b.score - b.distFromStartKm * 4) - (a.score - a.distFromStartKm * 4));
    return unique.slice(0, maxResults);
  }

  /**
   * Shortest-order TSP optimizer (Nearest-Neighbor + 2-Opt local search)
   * Works for both circular tours (returning to startPt) and open linear walks.
   */
  function optimizeWaypointOrder(startPt, pois, circular = true) {
    if (!pois || pois.length <= 1) {
      return { orderedPois: pois ? [...pois] : [], estimatedDirectKm: 0 };
    }

    const dist = (a, b) => global.GPXEngine.haversineMeters(a.lat, a.lon, b.lat, b.lon);

    // 1. Greedy Nearest-Neighbor from startPt
    const remaining = [...pois];
    const order = [];
    let current = startPt;
    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestD = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = dist(current, remaining[i]);
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      current = remaining.splice(bestIdx, 1)[0];
      order.push(current);
    }

    const totalLen = (arr) => {
      if (arr.length === 0) return 0;
      let sum = dist(startPt, arr[0]);
      for (let i = 1; i < arr.length; i++) sum += dist(arr[i - 1], arr[i]);
      if (circular) sum += dist(arr[arr.length - 1], startPt);
      return sum;
    };

    // 2. 2-Opt iterative edge-swap optimization
    let improved = true;
    let guard = 0;
    while (improved && guard < 120) {
      improved = false;
      guard++;
      const bestDist = totalLen(order);
      for (let i = 0; i < order.length - 1; i++) {
        for (let k = i + 1; k < order.length; k++) {
          const candidate = [
            ...order.slice(0, i),
            ...order.slice(i, k + 1).reverse(),
            ...order.slice(k + 1)
          ];
          if (totalLen(candidate) + 1 < bestDist) {
            order.splice(0, order.length, ...candidate);
            improved = true;
            break;
          }
        }
        if (improved) break;
      }
    }

    return {
      orderedPois: order,
      estimatedDirectKm: Number((totalLen(order) / 1000).toFixed(2))
    };
  }

  /**
   * Build a complete multi-waypoint pedestrian route visiting all selected POIs
   * in the minimized shortest order over real OpenStreetMap footpaths & streets.
   */
  async function buildOptimizedWalkingTour(startPt, selectedPois, options = {}) {
    const circular = options.circular !== false;
    const onStatus = options.onStatus || null;
    if (!selectedPois || selectedPois.length === 0) {
      throw new Error('Selecciona al menos un punto de interés para generar la ruta.');
    }

    if (onStatus) onStatus('Optimizando el orden más corto (algoritmo 2-Opt)...');
    const { orderedPois } = optimizeWaypointOrder(startPt, selectedPois, circular);

    // Build waypoint coordinate sequence: Start -> P1 -> P2 -> ... -> Pn (-> Start)
    const waypoints = [startPt, ...orderedPois];
    if (circular) waypoints.push(startPt);

    const coordsStr = waypoints.map((w) => `${w.lon.toFixed(6)},${w.lat.toFixed(6)}`).join(';');
    const endpoints = [
      `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coordsStr}?overview=full&geometries=geojson&steps=false`,
      `https://router.project-osrm.org/route/v1/foot/${coordsStr}?overview=full&geometries=geojson&steps=false`
    ];

    if (onStatus) onStatus(`Trazando ruta peatonal por caminos OSM (${orderedPois.length} paradas)...`);
    let track = [];
    let usedEngine = 'OSM Caminos Peatonales (FOSSGIS)';

    for (let i = 0; i < endpoints.length; i++) {
      try {
        const res = await fetchWithTimeout(endpoints[i], {}, 15000);
        if (!res.ok) continue;
        const data = await res.json();
        if (data.code === 'Ok' && data.routes && data.routes[0] && data.routes[0].geometry) {
          track = data.routes[0].geometry.coordinates.map(([lon, lat]) => ({
            lat: Number(lat.toFixed(6)),
            lon: Number(lon.toFixed(6)),
            ele: 0
          }));
          usedEngine = i === 0 ? 'OSM Peatonal + Ruta Corta 2-Opt' : 'OSRM Peatonal + Ruta Corta 2-Opt';
          break;
        }
      } catch (_) {}
    }

    // Graceful fallback if routing server is unreachable: connect ordered waypoints smoothly
    if (track.length < 2) {
      usedEngine = 'Ruta Directa Optimizada 2-Opt';
      for (let i = 0; i < waypoints.length - 1; i++) {
        const a = waypoints[i];
        const b = waypoints[i + 1];
        for (let s = 0; s < 6; s++) {
          const t = s / 6;
          track.push({
            lat: Number((a.lat + (b.lat - a.lat) * t).toFixed(6)),
            lon: Number((a.lon + (b.lon - a.lon) * t).toFixed(6)),
            ele: 0
          });
        }
      }
      const last = waypoints[waypoints.length - 1];
      track.push({ lat: last.lat, lon: last.lon, ele: 0 });
    }

    if (onStatus) onStatus('Obteniendo altitudes reales del terreno (Open-Meteo DEM)...');
    track = await enrichTrackElevation(track);

    const analyzed = global.GPXEngine.analyzeTrack(track, 'senderismo');
    const s = analyzed.stats;
    const today = new Date().toLocaleDateString('es-ES');

    // Construct rich POIs with opening hours, images, links & practical comments
    const routePois = [
      {
        id: 'tour-start-' + Date.now().toString(36),
        name: `0. Salida: ${startPt.name || 'Punto de partida'}`,
        category: 'fuente',
        lat: startPt.lat,
        lon: startPt.lon,
        description: circular
          ? `Inicio y fin del circuito peatonal optimizado (${s.distanceKm} km, ${orderedPois.length} paradas).`
          : `Inicio del paseo peatonal optimizado (${s.distanceKm} km, ${orderedPois.length} paradas).`,
        author: 'geoData Tour',
        isUserPoi: true,
        comments: []
      },
      ...orderedPois.map((p, idx) => {
        const details = [];
        if (p.openingHours) details.push(`🕒 Horario: ${p.openingHours}`);
        if (p.fee) details.push(`🎟 ${p.fee}`);
        if (p.wheelchair) details.push(`♿ ${p.wheelchair}`);
        if (p.address) details.push(`📍 ${p.address}`);
        if (p.phone) details.push(`📞 ${p.phone}`);

        const initComments = [];
        if (details.length > 0) {
          initComments.push({
            author: 'Info práctica (OSM)',
            date: today,
            text: details.join(' · ')
          });
        }
        if (p.wikiUrl || p.website) {
          initComments.push({
            author: p.source || 'Guía',
            date: today,
            text: [p.website ? `Web: ${p.website}` : '', p.wikiUrl ? `Wikipedia: ${p.wikiUrl}` : ''].filter(Boolean).join(' · ')
          });
        }

        return {
          id: 'tour-poi-' + Date.now().toString(36) + '-' + (idx + 1),
          name: `${idx + 1}. ${p.name}`,
          category: p.category || 'historia',
          lat: p.lat,
          lon: p.lon,
          description: `${p.subType ? `[${p.subType}] ` : ''}${p.description || ''}`,
          author: p.source || 'OSM / Wikipedia',
          photo: p.photo || null,
          openingHours: p.openingHours || null,
          fee: p.fee || null,
          wheelchair: p.wheelchair || null,
          website: p.website || null,
          wikiUrl: p.wikiUrl || null,
          isUserPoi: true,
          comments: initComments
        };
      })
    ];

    const startLabel = (startPt.name || 'Zona seleccionada').split(',')[0].trim();
    const stopListText = orderedPois.map((p, i) => `${i + 1}. ${p.name}${p.openingHours ? ` (${p.openingHours})` : ''}`).join(' → ');

    return {
      id: 'tour-' + Date.now().toString(36),
      name: `Paseo Cultural (${orderedPois.length} paradas): ${startLabel}`,
      zone: 'Mis Rutas',
      activity: 'senderismo',
      difficulty: s.distanceKm > 10 || s.ascentM > 200 ? 'Media' : 'Baja',
      circular,
      source: usedEngine,
      description: `Ruta peatonal ${circular ? 'circular' : 'lineal'} generada automáticamente en orden minimizado (algoritmo 2-Opt) conectando ${orderedPois.length} puntos de interés cercanos (${s.distanceKm} km, +${s.ascentM} m).`,
      tips: 'Puedes pulsar cada parada en el mapa o en «Puntos» para ver fotos, horarios, accesibilidad y añadir tus propios comentarios.',
      isUserRoute: true,
      track,
      pois: routePois,
      comments: [
        {
          id: 'tour-cmt-' + Date.now().toString(36),
          author: 'Planificador geoData',
          tag: 'Itinerario optimizado',
          date: today,
          text: `Orden más corto calculado: ${stopListText}.`
        }
      ]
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
    buildOsmRoute,
    discoverNearbySightseeingPois,
    optimizeWaypointOrder,
    buildOptimizedWalkingTour
  };
})(window);

