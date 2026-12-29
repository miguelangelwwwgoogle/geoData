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

  async function queryOverpass(ql, onStatus = null, maxRounds = 1, timeoutMs = 12000) {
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

    for (let round = 0; round < maxRounds; round++) {
      if (round > 0) {
        if (onStatus) onStatus('Servidores ocupados, reintentando consulta...');
        await sleep(1000);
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
            timeoutMs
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

  // Web Mercator (EPSG:3857) helpers for Waymarked Trails official OSM trail API
  function lonLatTo3857(lon, lat) {
    const x = (lon * 20037508.34) / 180;
    const clampedLat = Math.max(-85, Math.min(85, lat));
    const y = ((Math.log(Math.tan(((90 + clampedLat) * Math.PI) / 360)) / (Math.PI / 180)) * 20037508.34) / 180;
    return [x, y];
  }

  function mercator3857ToLatLon(x, y) {
    const lat = (Math.atan(Math.sinh((y * Math.PI) / 20037508.34)) * 180) / Math.PI;
    const lon = (x * 180) / 20037508.34;
    return [lat, lon];
  }

  function extractWaymarkedTrackAndMeta(routeObj) {
    const segs = [];
    const surfaces = new Map();

    function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (node.tags && node.tags.surface) {
        const s = String(node.tags.surface).trim();
        if (s) surfaces.set(s, (surfaces.get(s) || 0) + 1);
      }
      if (node.geometry && node.geometry.type === 'LineString' && Array.isArray(node.geometry.coordinates)) {
        const pts = [];
        for (const pair of node.geometry.coordinates) {
          if (!Array.isArray(pair) || pair.length < 2) continue;
          const [lat, lon] = mercator3857ToLatLon(pair[0], pair[1]);
          if (Number.isFinite(lat) && Number.isFinite(lon)) {
            pts.push({ lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)), ele: 0 });
          }
        }
        if (node.direction === -1) pts.reverse();
        if (pts.length >= 2) segs.push(pts);
      }
      if (Array.isArray(node.ways)) node.ways.forEach(walk);
      if (Array.isArray(node.main)) node.main.forEach(walk);
      if (Array.isArray(node.forward)) node.forward.forEach(walk);
      if (Array.isArray(node.backward)) node.backward.forEach(walk);
      if (Array.isArray(node.appendices)) node.appendices.forEach(walk);
    }

    walk(routeObj);

    const flat = [];
    for (const seg of segs) {
      for (const pt of seg) {
        const prev = flat[flat.length - 1];
        if (!prev || prev.lat !== pt.lat || prev.lon !== pt.lon) {
          flat.push(pt);
        }
      }
    }

    // Keep maps snappy even for long regional/national trails
    let track = flat;
    if (flat.length > 900) {
      const step = Math.ceil(flat.length / 600);
      track = flat.filter((_, i) => i % step === 0 || i === flat.length - 1);
    }

    let topSurface = '';
    if (surfaces.size > 0) {
      topSurface = Array.from(surfaces.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([k]) => k)
        .join(', ');
    }

    return { track, rawPointCount: flat.length, topSurface };
  }

  function buildPublicRouteItemFromTags({ osmId, tags, track, rawPointCount, act, lat, lon, extra = {} }) {
    const analyzed = global.GPXEngine.analyzeTrack(track, act);
    const mappedKm = extra.mappedLengthM ? Number((extra.mappedLengthM / 1000).toFixed(2)) : 0;
    const distKm = mappedKm > 0.2 ? mappedKm : analyzed.stats.distanceKm;
    const proxKm = minDistanceToRouteKm({ track }, lat, lon);

    const name = extra.name || tags.name || tags.ref || `Ruta OSM #${osmId}`;
    const itinerary = Array.isArray(extra.itinerary) ? extra.itinerary.filter(Boolean) : [];
    const circular =
      tags.roundtrip === 'yes' ||
      (itinerary.length >= 2 && itinerary[0].toLowerCase() === itinerary[itinerary.length - 1].toLowerCase()) ||
      global.GPXEngine.haversineMeters(
        track[0].lat,
        track[0].lon,
        track[track.length - 1].lat,
        track[track.length - 1].lon
      ) < 350;

    const sacRaw = String(tags.sac_scale || tags['mtb:scale'] || tags.difficulty || '').toLowerCase();
    let difficulty = 'Baja';
    if (/alpine|demanding|difficult|hard|alta|3|4|5|6/.test(sacRaw) || (act === 'senderismo' && distKm > 20) || (act === 'bici' && distKm > 45)) {
      difficulty = 'Alta';
    } else if (/mountain|moderate|medium|media|t2|1|2/.test(sacRaw) || (act === 'senderismo' && distKm > 10) || (act === 'bici' && distKm > 22)) {
      difficulty = 'Media';
    }

    const netLabels = {
      iwn: 'Red Internacional (IWN)',
      nwn: 'Red Nacional (NWN)',
      rwn: 'Red Regional / GR-PR (RWN)',
      lwn: 'Red Local / SL-PR (LWN)',
      icn: 'EuroVelo / Internacional (ICN)',
      ncn: 'Red Ciclista Nacional (NCN)',
      rcn: 'Red Ciclista Regional (RCN)',
      lcn: 'Red Ciclista Local (LCN)',
      LOC: 'Red Local (OSM)',
      REG: 'Red Regional (OSM)',
      NAT: 'Red Nacional (OSM)',
      INT: 'Red Internacional (OSM)'
    };
    const netKey = String(tags.network || extra.group || '');
    const networkLabel = netLabels[netKey.toLowerCase()] || netLabels[netKey] || netKey;

    const wikiTag = tags.wikipedia || extra.wikipedia || '';
    let wikiUrl = '';
    if (wikiTag) {
      if (/^https?:\/\//i.test(wikiTag)) {
        wikiUrl = wikiTag;
      } else {
        const parts = wikiTag.split(':');
        wikiUrl =
          parts.length >= 2
            ? `https://${parts[0]}.wikipedia.org/wiki/${encodeURIComponent(parts.slice(1).join(':'))}`
            : `https://es.wikipedia.org/wiki/${encodeURIComponent(wikiTag)}`;
      }
    }

    const from = tags.from || (itinerary.length >= 2 ? itinerary[0] : '');
    const to = tags.to || (itinerary.length >= 2 ? itinerary[itinerary.length - 1] : '');
    const surfaceMap = {
      dirt: 'tierra',
      ground: 'camino natural',
      gravel: 'grava',
      fine_gravel: 'zahorra',
      sand: 'arena',
      paved: 'pavimentado',
      asphalt: 'asfalto',
      concrete: 'hormigón',
      unhewn_cobblestone: 'empedrado tradicional',
      cobblestone: 'empedrado',
      paving_stones: 'adoquín',
      pebblestone: 'piedra suelta',
      compacted: 'tierra compactada',
      rock: 'roca',
      grass: 'hierba',
      unpaved: 'sin asfaltar',
      wood: 'pasarela de madera'
    };
    const rawSurface = tags.surface || extra.topSurface || '';
    const surface = rawSurface
      ? rawSurface
          .split(',')
          .map((s) => {
            const k = s.trim().toLowerCase();
            return surfaceMap[k] || s.trim();
          })
          .filter(Boolean)
          .join(', ')
      : '';
    const rawSymbol = String(tags.symbol || extra.symbolDescription || tags['osmc:symbol'] || '').trim();
    const symbol = rawSymbol && !/^[-–—_]+$/.test(rawSymbol) && rawSymbol.toLowerCase() !== 'none' ? rawSymbol : '';
    const operator = extra.operator || tags.operator || 'OpenStreetMap / Waymarked Trails';
    const description =
      extra.description ||
      tags.description ||
      tags.note ||
      `Ruta pública oficial catalogada en OpenStreetMap (${act === 'bici' ? 'ciclismo/MTB' : 'senderismo'}${networkLabel ? `, ${networkLabel}` : ''}).`;

    const comments = [];
    const noteText = extra.note || tags.note || '';
    if (noteText) {
      comments.push({ author: 'Nota OSM', date: 'OSM', text: noteText });
    }
    if (description && description !== noteText && (extra.description || tags.description)) {
      comments.push({ author: 'Descripción oficial', date: 'OSM', text: description });
    }
    const trailDetails = [];
    if (from && to) trailDetails.push(`Recorrido: ${from} → ${to}`);
    if (tags.via) trailDetails.push(`Paso por: ${tags.via}`);
    if (surface) trailDetails.push(`Firme: ${surface}`);
    if (symbol) trailDetails.push(`Señalización: ${symbol}`);
    if (tags.duration) trailDetails.push(`Duración estimada: ${tags.duration}`);
    if (tags.ascent || extra.ascent) trailDetails.push(`Desnivel+: ${tags.ascent || extra.ascent} m`);
    if (tags.sac_scale) trailDetails.push(`Escala SAC: ${tags.sac_scale}`);
    if (tags['mtb:scale']) trailDetails.push(`Escala MTB: ${tags['mtb:scale']}`);
    if (tags.access && tags.access !== 'yes') trailDetails.push(`Acceso: ${tags.access}`);
    if (trailDetails.length) {
      comments.push({
        author: operator,
        date: 'Ficha técnica',
        text: trailDetails.join(' · ')
      });
    }
    if (comments.length === 0) {
      comments.push({
        author: operator,
        date: 'Catálogo público',
        text: `Ruta pública ${circular ? 'circular' : 'lineal'} de ${distKm} km (${rawPointCount || track.length} puntos en trazado OSM)${networkLabel ? ` · ${networkLabel}` : ''}.`
      });
    }

    return {
      osmId,
      name,
      ref: extra.ref || tags.ref || '',
      network: tags.network || extra.group || '',
      networkLabel,
      activity: act,
      difficulty,
      circular,
      distanceKm: distKm,
      proximityKm: proxKm,
      trackPoints: rawPointCount || track.length,
      from,
      to,
      surface,
      symbol,
      duration: tags.duration || '',
      ascent: tags.ascent || extra.ascent || '',
      website: extra.url || tags.website || tags.url || '',
      wikiUrl,
      osmUrl: `https://www.openstreetmap.org/relation/${osmId}`,
      description,
      operator,
      comments,
      track
    };
  }

  const waymarkedDetailCache = new Map();
  const publicSearchCache = new Map();
  const PUBLIC_SEARCH_TTL_MS = 180000;

  async function searchPublicRoutesViaWaymarked({ lat, lon, radiusKm, minDistKm, maxDistKm, activity, onStatus }) {
    const bb = bboxFromRadius(lat, lon, radiusKm);
    const [x1, y1] = lonLatTo3857(bb.west, bb.south);
    const [x2, y2] = lonLatTo3857(bb.east, bb.north);
    const bboxParam = `${x1.toFixed(2)},${y1.toFixed(2)},${x2.toFixed(2)},${y2.toFixed(2)}`;

    const modes =
      activity === 'senderismo'
        ? [{ host: 'hiking.waymarkedtrails.org', act: 'senderismo', label: 'senderismo' }]
        : activity === 'bici'
          ? [
              { host: 'cycling.waymarkedtrails.org', act: 'bici', label: 'ciclismo' },
              { host: 'mtb.waymarkedtrails.org', act: 'bici', label: 'MTB' }
            ]
          : [
              { host: 'hiking.waymarkedtrails.org', act: 'senderismo', label: 'senderismo' },
              { host: 'cycling.waymarkedtrails.org', act: 'bici', label: 'ciclismo' },
              { host: 'mtb.waymarkedtrails.org', act: 'bici', label: 'MTB' }
            ];

    if (onStatus) onStatus(`Consultando Waymarked Trails (OSM) en radio ${radiusKm} km...`);

    const fetchListsOnce = () =>
      Promise.all(
        modes.map(async (m) => {
          try {
            const res = await fetchWithTimeout(
              `https://${m.host}/api/v1/list/by_area?bbox=${bboxParam}&limit=30`,
              { headers: { Accept: 'application/json' } },
              10000
            );
            if (!res.ok) return { ok: false, list: [] };
            const json = await res.json();
            const arr = Array.isArray(json.results) ? json.results : [];
            return {
              ok: true,
              list: arr
                .filter((r) => r && r.type === 'relation' && r.id)
                .map((r) => ({ ...r, _host: m.host, _act: m.act }))
            };
          } catch (_) {
            return { ok: false, list: [] };
          }
        })
      );

    let listResults = await fetchListsOnce();
    if (!listResults.some((r) => r.ok)) {
      if (onStatus) onStatus('Reintentando consulta a Waymarked Trails (OSM)...');
      await sleep(900);
      listResults = await fetchListsOnce();
    }

    const anySucceeded = listResults.some((r) => r.ok);
    if (!anySucceeded) {
      throw new Error('Waymarked Trails no respondió temporalmente');
    }

    // Deduplicate by OSM relation ID & prioritize LOC -> REG -> NAT (skip huge INT continental superroutes unless maxDistKm >= 150)
    const byId = new Map();
    for (const batch of listResults) {
      for (const r of batch.list) {
        if (!byId.has(r.id)) byId.set(r.id, r);
      }
    }

    const groupPriority = { LOC: 1, REG: 2, NAT: 3, INT: 4 };
    const candidates = Array.from(byId.values())
      .filter((r) => {
        if (r.group === 'INT' && maxDistKm < 150) return false;
        return true;
      })
      .sort((a, b) => (groupPriority[a.group] || 5) - (groupPriority[b.group] || 5))
      .slice(0, 14);

    if (candidates.length === 0) return [];

    if (onStatus) onStatus(`Cargando trazados y fichas de ${candidates.length} rutas públicas...`);

    const items = [];
    const BATCH = 4;
    for (let i = 0; i < candidates.length; i += BATCH) {
      if (i > 0) await sleep(150);
      const slice = candidates.slice(i, i + BATCH);
      const fetched = await Promise.all(
        slice.map(async (cand) => {
          const cacheKey = `${cand._host}:${cand.id}`;
          let detail = waymarkedDetailCache.get(cacheKey);
          if (!detail) {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 9500);
            try {
              const res = await fetch(`https://${cand._host}/api/v1/details/relation/${cand.id}`, {
                headers: { Accept: 'application/json' },
                signal: ctrl.signal
              });
              if (!res.ok) return null;
              detail = await res.json();
              waymarkedDetailCache.set(cacheKey, detail);
            } catch (_) {
              return null;
            } finally {
              clearTimeout(timer);
            }
          }
          if (!detail || !detail.route) return null;

          const { track, rawPointCount, topSurface } = extractWaymarkedTrackAndMeta(detail.route);
          if (track.length < 3) return null;

          const item = buildPublicRouteItemFromTags({
            osmId: detail.id || cand.id,
            tags: detail.tags || {},
            track,
            rawPointCount,
            act: cand._act,
            lat,
            lon,
            extra: {
              name: detail.name || cand.name,
              ref: detail.ref || cand.ref,
              group: detail.group || cand.group,
              itinerary: detail.itinerary || cand.itinerary,
              symbolDescription: cand.symbol_description || '',
              mappedLengthM: detail.route && Number(detail.route.length) > 0 ? Number(detail.route.length) : 0,
              operator: detail.operator,
              description: detail.description,
              note: detail.note,
              url: detail.url,
              wikipedia: detail.wikipedia,
              ascent: detail.ascent,
              topSurface
            }
          });

          if (item.distanceKm < minDistKm || item.distanceKm > maxDistKm) return null;
          if (item.proximityKm > radiusKm + 1.5) return null;
          return item;
        })
      );
      for (const it of fetched) {
        if (it) items.push(it);
      }
    }

    return items.sort((a, b) => a.proximityKm - b.proximityKm);
  }

  async function searchPublicRoutes({ lat, lon, radiusKm = 10, minDistKm = 0, maxDistKm = 100, activity = 'all', onStatus = null }) {
    const safeRadiusKm = Math.min(35, Math.max(0.5, Number(radiusKm) || 10));
    const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)},${safeRadiusKm},${minDistKm},${maxDistKm},${activity}`;
    const cached = publicSearchCache.get(cacheKey);
    if (cached && Date.now() - cached.at < PUBLIC_SEARCH_TTL_MS) {
      return cached.items;
    }

    // 1. Primary fast engine: Waymarked Trails (official OSM hiking/cycling/MTB API, CORS=*, ~1-2s, never hangs!)
    try {
      const wmItems = await searchPublicRoutesViaWaymarked({
        lat,
        lon,
        radiusKm: safeRadiusKm,
        minDistKm,
        maxDistKm,
        activity,
        onStatus
      });
      publicSearchCache.set(cacheKey, { at: Date.now(), items: wmItems });
      return wmItems;
    } catch (wmErr) {
      if (onStatus) onStatus('Waymarked ocupado, probando espejo Overpass OSM...');
    }

    // 2. Fallback: single-pass Overpass with short timeout so it never hangs
    const bb = bboxFromRadius(lat, lon, safeRadiusKm);
    const bboxStr = `${bb.south.toFixed(5)},${bb.west.toFixed(5)},${bb.north.toFixed(5)},${bb.east.toFixed(5)}`;

    const routeFilter =
      activity === 'bici'
        ? '"route"~"^(bicycle|mtb)$"'
        : activity === 'senderismo'
          ? '"route"~"^(hiking|foot|walking)$"'
          : '"route"~"^(hiking|foot|walking|bicycle|mtb)$"';

    const ql = `[out:json][timeout:12][maxsize:12582912];
(
  relation["type"="route"][${routeFilter}](${bboxStr});
);
out geom 20;`;

    const data = await queryOverpass(ql, onStatus, 1, 10000);
    const items = [];

    for (const el of data.elements || []) {
      if (el.type !== 'relation') continue;
      const tags = el.tags || {};
      const track = extractTrackFromOverpassRelation(el);
      if (track.length < 3) continue;

      const act = /bicycle|mtb/.test(tags.route || '') ? 'bici' : 'senderismo';
      const item = buildPublicRouteItemFromTags({
        osmId: el.id,
        tags,
        track,
        rawPointCount: track.length,
        act,
        lat,
        lon
      });

      if (item.distanceKm < minDistKm || item.distanceKm > maxDistKm) continue;
      if (item.proximityKm > safeRadiusKm + 1.5) continue;
      items.push(item);
    }

    const sorted = items.sort((a, b) => a.proximityKm - b.proximityKm);
    publicSearchCache.set(cacheKey, { at: Date.now(), items: sorted });
    return sorted;
  }

  async function searchPublicRoutesBetween(ptA, ptB, onStatus = null, opts = {}) {
    const midLat = (ptA.lat + ptB.lat) / 2;
    const midLon = (ptA.lon + ptB.lon) / 2;
    const spanKm = global.GPXEngine.haversineMeters(ptA.lat, ptA.lon, ptB.lat, ptB.lon) / 1000;
    const radiusKm = Math.max(3, Math.min(25, spanKm * 0.75 + 2));
    const activity = opts && opts.activity ? opts.activity : 'all';
    const minDistKm = opts && Number.isFinite(Number(opts.minDistKm)) ? Number(opts.minDistKm) : 0.3;
    const maxDistKm = opts && Number.isFinite(Number(opts.maxDistKm)) ? Number(opts.maxDistKm) : 250;

    const candidates = await searchPublicRoutes({
      lat: midLat,
      lon: midLon,
      radiusKm,
      minDistKm,
      maxDistKm,
      activity,
      onStatus
    });

    const tol = opts && Number.isFinite(Number(opts.toleranceKm))
      ? Number(opts.toleranceKm)
      : Math.max(1.5, spanKm * 0.35);
    return candidates
      .map((c) => {
        const distAKm = minDistanceToRouteKm({ track: c.track }, ptA.lat, ptA.lon);
        const distBKm = minDistanceToRouteKm({ track: c.track }, ptB.lat, ptB.lon);
        return { ...c, distAKm, distBKm, connectsBoth: distAKm <= tol && distBKm <= tol };
      })
      .sort((a, b) => (a.distAKm + a.distBKm) - (b.distAKm + b.distBKm))
      .slice(0, 12);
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
     5. Pedestrian / Cycling Multi-Alternative Route Builder
        (OSRM FOSSGIS + BRouter profiles with comparative tagging)
     ======================================================================== */

  async function fetchOsrmCandidates(ptA, ptB, isBike) {
    const coords = `${ptA.lon.toFixed(6)},${ptA.lat.toFixed(6)};${ptB.lon.toFixed(6)},${ptB.lat.toFixed(6)}`;
    const endpoints = isBike
      ? [
          { url: `https://routing.openstreetmap.de/routed-bike/route/v1/bike/${coords}?overview=full&geometries=geojson&steps=true&alternatives=3`, engine: 'OSM Bici (OSRM FOSSGIS)' },
          { url: `https://router.project-osrm.org/route/v1/cycling/${coords}?overview=full&geometries=geojson&steps=true&alternatives=3`, engine: 'OSRM Bici' }
        ]
      : [
          { url: `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coords}?overview=full&geometries=geojson&steps=true&alternatives=3`, engine: 'OSM A pie (OSRM FOSSGIS)' },
          { url: `https://router.project-osrm.org/route/v1/foot/${coords}?overview=full&geometries=geojson&steps=true&alternatives=3`, engine: 'OSRM A pie' }
        ];

    for (let i = 0; i < endpoints.length; i++) {
      try {
        const res = await fetchWithTimeout(endpoints[i].url, {}, 11000);
        if (!res.ok) continue;
        const data = await res.json();
        if (data.code === 'Ok' && Array.isArray(data.routes) && data.routes.length > 0) {
          return data.routes
            .filter((r) => r && r.geometry && Array.isArray(r.geometry.coordinates) && r.geometry.coordinates.length >= 2)
            .slice(0, 3)
            .map((r, idx) => {
              const streetNames = [];
              for (const leg of r.legs || []) {
                for (const st of leg.steps || []) {
                  if (st.name && st.name.trim() && !streetNames.includes(st.name.trim())) {
                    streetNames.push(st.name.trim());
                  }
                }
              }
              return {
                track: r.geometry.coordinates.map(([lon, lat]) => ({
                  lat: Number(lat.toFixed(6)),
                  lon: Number(lon.toFixed(6)),
                  ele: 0
                })),
                engine: endpoints[i].engine,
                profileHint: idx === 0 ? 'standard' : 'alt',
                profileLabel: idx === 0 ? 'Directa OSM' : `Alternativa ${idx + 1}`,
                streetNames,
                durationMin: Number.isFinite(Number(r.duration)) ? Math.max(1, Math.round(Number(r.duration) / 60)) : null
              };
            });
        }
      } catch (_) {}
    }
    return [];
  }

  async function fetchBrouterCandidate(ptA, ptB, brouterProfile, profileHint, profileLabel) {
    const lonlats = `${ptA.lon.toFixed(6)},${ptA.lat.toFixed(6)}|${ptB.lon.toFixed(6)},${ptB.lat.toFixed(6)}`;
    const url = `https://brouter.de/brouter?lonlats=${encodeURIComponent(lonlats)}&profile=${encodeURIComponent(brouterProfile)}&alternativeidx=0&format=geojson`;
    try {
      const res = await fetchWithTimeout(url, {}, 12000);
      if (!res.ok) return null;
      const data = await res.json();
      const feat = data && Array.isArray(data.features) ? data.features[0] : null;
      const coords = feat && feat.geometry && Array.isArray(feat.geometry.coordinates) ? feat.geometry.coordinates : [];
      if (coords.length < 2) return null;
      const track = coords.map((c) => ({
        lat: Number(Number(c[1]).toFixed(6)),
        lon: Number(Number(c[0]).toFixed(6)),
        ele: Number.isFinite(Number(c[2])) ? Number(Number(c[2]).toFixed(1)) : 0
      }));
      const props = feat.properties || {};
      const totalTimeSec = Number(props['total-time']);
      const filteredAsc = Number(props['filtered ascend']);
      return {
        track,
        engine: `BRouter (${brouterProfile})`,
        profileHint,
        profileLabel,
        streetNames: [],
        brouterAscentM: Number.isFinite(filteredAsc) ? Math.round(filteredAsc) : null,
        durationMin: Number.isFinite(totalTimeSec) && totalTimeSec > 0 ? Math.max(1, Math.round(totalTimeSec / 60)) : null
      };
    } catch (_) {
      return null;
    }
  }

  function isCandidateNearDuplicate(cand, existingList) {
    const midA = cand.track[Math.floor(cand.track.length / 2)];
    for (const ex of existingList) {
      const dMax = Math.max(cand.distanceKm, ex.distanceKm, 0.1);
      const distDiffRatio = Math.abs(cand.distanceKm - ex.distanceKm) / dMax;
      const ascDiff = Math.abs(cand.ascentM - ex.ascentM);
      const midB = ex.track[Math.floor(ex.track.length / 2)];
      const midGapM = global.GPXEngine.haversineMeters(midA.lat, midA.lon, midB.lat, midB.lon);
      if (distDiffRatio <= 0.03 && ascDiff <= 15 && midGapM <= 120) {
        return true;
      }
    }
    return false;
  }

  async function buildOsmRoutesMulti(ptA, ptB, profile = 'foot', pref = 'all') {
    const isBike = profile === 'bike';
    const activity = isBike ? 'bici' : 'senderismo';

    // Select up to 2 complementary BRouter profiles based on preference
    const brouterProfiles = isBike
      ? (pref === 'shortest'
          ? [
              { id: 'shortest', hint: 'shortest', label: 'Más corta' },
              { id: 'trekking', hint: 'flat', label: 'Equilibrada / menos pendiente' }
            ]
          : pref === 'flat'
            ? [
                { id: 'trekking', hint: 'flat', label: 'Menos pendiente / suave' },
                { id: 'shortest', hint: 'shortest', label: 'Más corta' }
              ]
            : [
                { id: 'mtb', hint: 'no_roads', label: 'Caminos / evita carretera' },
                { id: 'trekking', hint: 'flat', label: 'Cicloturismo / suave' }
              ])
      : (pref === 'shortest'
          ? [
              { id: 'shortest', hint: 'shortest', label: 'Más corta' },
              { id: 'hiking-mountain', hint: 'trails', label: 'Senderos / evita carretera' }
            ]
          : [
              { id: 'hiking-mountain', hint: 'no_roads', label: 'Senderos / evita carretera' },
              { id: 'shortest', hint: 'shortest', label: 'Más corta' }
            ]);

    const tasks = [
      fetchOsrmCandidates(ptA, ptB, isBike),
      ...brouterProfiles.map((bp) =>
        fetchBrouterCandidate(ptA, ptB, bp.id, bp.hint, bp.label).then((r) => (r ? [r] : []))
      )
    ];

    const settled = await Promise.allSettled(tasks);
    const rawCandidates = [];
    for (const st of settled) {
      if (st.status === 'fulfilled' && Array.isArray(st.value)) {
        for (const c of st.value) {
          if (c && Array.isArray(c.track) && c.track.length >= 2) rawCandidates.push(c);
        }
      }
    }

    if (rawCandidates.length === 0) {
      throw new Error('No se pudo calcular la ruta sobre caminos existentes.');
    }

    // Enrich missing elevations & analyze metrics
    const analyzedCandidates = [];
    for (const c of rawCandidates) {
      const hasEle = c.track.some((p) => Number.isFinite(p.ele) && Math.abs(p.ele) > 0.01);
      const track = hasEle ? c.track : await enrichTrackElevation(c.track);
      const analyzed = global.GPXEngine.analyzeTrack(track, activity);
      const obj = {
        ...c,
        track,
        analyzed,
        distanceKm: analyzed.stats.distanceKm,
        ascentM: Number.isFinite(c.brouterAscentM) && c.brouterAscentM > 0 && hasEle ? c.brouterAscentM : analyzed.stats.ascentM,
        descentM: analyzed.stats.descentM,
        durationMin: c.durationMin || analyzed.stats.durationMin
      };
      if (!isCandidateNearDuplicate(obj, analyzedCandidates)) {
        analyzedCandidates.push(obj);
      }
    }

    if (analyzedCandidates.length === 0) {
      throw new Error('No se obtuvieron trazados válidos entre A y B.');
    }

    const minDist = Math.min(...analyzedCandidates.map((c) => c.distanceKm));
    const minAsc = Math.min(...analyzedCandidates.map((c) => c.ascentM));
    const minDur = Math.min(...analyzedCandidates.map((c) => c.durationMin || Infinity));

    analyzedCandidates.forEach((c) => {
      const tags = [];
      if (c.distanceKm <= minDist + 0.05) tags.push('📏 Más corta');
      if (c.ascentM <= minAsc + 5) tags.push('📉 Menos pendiente');
      if (c.profileHint === 'no_roads' || c.profileHint === 'trails') tags.push('🌲 Evita carretera / pistas');
      if (c.durationMin && c.durationMin <= minDur + 1) tags.push('⚡ Más rápida');
      if (tags.length === 0 && c.profileLabel) tags.push(`🧭 ${c.profileLabel}`);
      c.buildTags = tags;
    });

    // Order candidates according to user preference
    const prefScore = (c) => {
      if (pref === 'shortest') return c.distanceKm;
      if (pref === 'flat') return c.ascentM * 10 + c.distanceKm;
      if (pref === 'no_roads' || pref === 'trails') {
        const isOffRoad = c.profileHint === 'no_roads' || c.profileHint === 'trails';
        return (isOffRoad ? 0 : 1000) + c.distanceKm;
      }
      // 'all': prioritize balanced mix (shortest/no_roads first)
      return c.distanceKm - (c.buildTags.length * 0.4);
    };
    analyzedCandidates.sort((a, b) => prefScore(a) - prefScore(b));

    const nameA = ptA.name || `${ptA.lat.toFixed(4)}, ${ptA.lon.toFixed(4)}`;
    const nameB = ptB.name || `${ptB.lat.toFixed(4)}, ${ptB.lon.toFixed(4)}`;
    const stamp = Date.now().toString(36);
    const today = new Date().toLocaleDateString('es-ES');

    return analyzedCandidates.slice(0, 4).map((c, idx) => {
      const tagsShort = c.buildTags.slice(0, 2).map((t) => t.replace(/^[^\wÁÉÍÓÚáéíóúÑñ]+/u, '').trim()).join(' · ');
      const labelSuffix = tagsShort || `Opción ${idx + 1}`;
      const viaText = c.streetNames && c.streetNames.length ? ` Pasa por: ${c.streetNames.slice(0, 6).join(', ')}.` : '';
      return {
        id: `osm-gen-${stamp}-${idx}`,
        name: `${isBike ? 'Bici' : 'A pie'}: ${nameA} → ${nameB} (${labelSuffix})`,
        zone: 'Mis Rutas',
        activity,
        difficulty: c.distanceKm > 15 || c.ascentM > 250 ? 'Media' : 'Baja',
        circular: false,
        source: c.engine,
        description: `Ruta ${isBike ? 'ciclista' : 'peatonal'} generada entre A y B (${c.distanceKm} km, +${c.ascentM} m). Etiquetas: ${c.buildTags.join(' · ')}.${viaText}`,
        tips: `Calculada con ${c.engine}. Compara las alternativas generadas antes de salir.`,
        isUserRoute: true,
        track: c.track,
        buildTags: c.buildTags,
        pois: [
          {
            id: `gen-poi-a-${stamp}-${idx}`,
            name: 'Origen: ' + nameA,
            category: 'fuente',
            lat: ptA.lat,
            lon: ptA.lon,
            description: `Punto de salida seleccionado (${ptA.lat.toFixed(5)}, ${ptA.lon.toFixed(5)}).`,
            author: 'geoData Router',
            comments: []
          },
          {
            id: `gen-poi-b-${stamp}-${idx}`,
            name: 'Destino: ' + nameB,
            category: 'mirador',
            lat: ptB.lat,
            lon: ptB.lon,
            description: `Punto de llegada seleccionado (${ptB.lat.toFixed(5)}, ${ptB.lon.toFixed(5)}).`,
            author: 'geoData Router',
            comments: []
          }
        ],
        comments: [
          {
            id: `gen-cmt-${stamp}-${idx}`,
            author: 'geoData Router',
            tag: 'Construcción A→B',
            date: today,
            text: `Etiquetas: ${c.buildTags.join(' · ')} — ${c.distanceKm} km · +${c.ascentM} m · ${c.durationMin} min (${c.engine}).`
          }
        ]
      };
    });
  }

  async function buildOsmRoute(ptA, ptB, profile = 'foot') {
    const routes = await buildOsmRoutesMulti(ptA, ptB, profile, 'all');
    return routes[0];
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

  const STREET_NAME_RE = /^(calle|c\/|avenida|avda\.?|av\.|carretera|ctra\.?|camino de |glorieta|rotonda|travesía|callejón|pasaje|ronda de |paseo marítimo de )\b/i;
  const MUNICIPALITY_EXTRACT_RE = /\b(es un municipio|municipio español|ciudad y municipio|ciudad española|localidad española|provincia de |comarca de |entidad local autónoma|pedanía|is a municipality|municipality in|city and municipality|town in the province)\b/i;
  const WINERY_RE = /\b(bodega|bodegas|winery|enoteca|vinícola)\b/i;

  const SIGHT_GROUP_META = {
    historia:    { label: 'Historia / Patrimonio', icon: '🏰', color: '#9a3412' },
    museos:      { label: 'Museos / Cultura',      icon: '🏺', color: '#7c3aed' },
    mirador:     { label: 'Mirador / Paisaje',     icon: '🔭', color: '#1b5e4b' },
    naturaleza:  { label: 'Naturaleza / Pinar',    icon: '🌲', color: '#2f7a4f' },
    playa:       { label: 'Playa / Costa',         icon: '🌊', color: '#0369a1' },
    aves:        { label: 'Observatorio / Aves',   icon: '🦩', color: '#0e7490' },
    gastronomia: { label: 'Gastronomía / Bodega',  icon: '🍷', color: '#b45309' },
    fuente:      { label: 'Acceso / Servicio',     icon: '💧', color: '#475569' },
    // Backwards-compatible aliases
    especial:    { label: 'Historia / Patrimonio', icon: '🏰', color: '#9a3412' },
    monumentos:  { label: 'Historia / Patrimonio', icon: '🏰', color: '#9a3412' }
  };

  function isInvalidSightNameOrExtract(name, extract = '', allowWineries = false) {
    const n = String(name || '').trim();
    if (!n || n.length < 3) return true;
    if (!allowWineries && WINERY_RE.test(n)) return true;
    if (/^(provincia de |andalucía|españa|cádiz|san fernando(\s*\(cádiz\))?|sanlúcar de barrameda|jerez de la frontera|el puerto de santa maría|chipiona|rota|trebujena|puerto real|chiclana)$/i.test(n)) {
      return true;
    }
    if (extract && MUNICIPALITY_EXTRACT_RE.test(extract.slice(0, 220))) {
      return true;
    }
    return false;
  }

  function classifyOsmPoi(tags) {
    const h = (tags.historic || '').toLowerCase();
    const t = (tags.tourism || '').toLowerCase();
    const n = (tags.natural || '').toLowerCase();
    const l = (tags.leisure || '').toLowerCase();
    const a = (tags.amenity || '').toLowerCase();
    const b = (tags.building || '').toLowerCase();
    const m = (tags.man_made || '').toLowerCase();
    const pl = (tags.place || '').toLowerCase();
    const cr = (tags.craft || '').toLowerCase();
    const hasHeritage = Boolean(tags.heritage || tags['heritage:operator'] || tags['ref:bic']);

    // 1. Historia / Patrimonio (BIC, Castillos, Palacios, Catedrales, Faros, Yacimientos)
    if (
      hasHeritage ||
      /^(castle|palace|archaeological_site|fort)$/.test(h) ||
      /^(castle|palace|cathedral)$/.test(b) ||
      m === 'lighthouse'
    ) {
      const subLabel =
        h === 'castle' || b === 'castle'
          ? 'Castillo / Fortaleza'
          : h === 'palace' || b === 'palace'
            ? 'Palacio histórico'
            : h === 'archaeological_site'
              ? 'Yacimiento arqueológico'
              : m === 'lighthouse'
                ? 'Faro'
                : b === 'cathedral'
                  ? 'Catedral / Basílica'
                  : 'Patrimonio histórico';
      return { category: 'historia', subType: subLabel, group: 'historia', score: 38 };
    }

    // 2. Museos y cultura visitable
    if (
      t === 'museum' ||
      t === 'gallery' ||
      t === 'attraction' ||
      t === 'artwork' ||
      t === 'information' ||
      a === 'theatre' ||
      a === 'arts_centre' ||
      a === 'marketplace'
    ) {
      const lbl =
        t === 'museum'
          ? 'Museo visitable'
          : t === 'gallery'
            ? 'Galería / Exposiciones'
            : t === 'information'
              ? 'Centro de visitantes'
              : a === 'theatre' || a === 'arts_centre'
                ? 'Teatro / Centro cultural'
                : a === 'marketplace'
                  ? 'Mercado tradicional'
                  : t === 'artwork'
                    ? 'Obra / Escultura'
                    : 'Atracción cultural';
      return { category: 'museos', subType: lbl, group: 'museos', score: t === 'museum' ? 34 : 28 };
    }

    // 3. Miradores y vistas
    if (t === 'viewpoint' || n === 'peak' || n === 'cliff') {
      return {
        category: 'mirador',
        subType: t === 'viewpoint' ? 'Mirador panorámico' : 'Alto / Vistas',
        group: 'mirador',
        score: 30
      };
    }

    // 4. Monumentos, ruinas e iglesias
    if (h) {
      const subMap = {
        ruins: 'Ruinas históricas',
        monument: 'Monumento',
        memorial: 'Memorial histórico',
        manor: 'Casa señorial',
        city_gate: 'Puerta histórica',
        tower: 'Torre histórica',
        wayside_cross: 'Cruz histórica',
        building: 'Edificio histórico'
      };
      return { category: 'historia', subType: subMap[h] || 'Monumento histórico', group: 'historia', score: 31 };
    }
    if (a === 'place_of_worship' || /^(church|monastery|chapel|ruins)$/.test(b)) {
      const label = b === 'monastery' ? 'Convento / Monasterio' : b === 'ruins' ? 'Ruinas' : 'Iglesia / Templo';
      return { category: 'historia', subType: label, group: 'historia', score: 27 };
    }
    if (m === 'tower' || m === 'windmill' || pl === 'square') {
      const lbl = pl === 'square' ? 'Plaza histórica' : m === 'tower' ? 'Torre' : 'Molino histórico';
      return { category: 'historia', subType: lbl, group: 'historia', score: 25 };
    }

    // 5. Playa / Costa
    if (n === 'beach' || n === 'bay' || l === 'marina') {
      return { category: 'playa', subType: l === 'marina' ? 'Puerto / Marina' : 'Playa / Costa', group: 'playa', score: 24 };
    }

    // 6. Observatorio / Aves
    if (l === 'bird_hide' || n === 'wetland') {
      return { category: 'aves', subType: l === 'bird_hide' ? 'Observatorio de aves' : 'Humedal / Aves', group: 'aves', score: 28 };
    }

    // 7. Gastronomía / Bodega
    if (a === 'restaurant' || a === 'bar' || a === 'cafe' || a === 'pub' || cr === 'winery' || t === 'winery') {
      const lbl = cr === 'winery' || t === 'winery' ? 'Bodega' : a === 'restaurant' ? 'Restaurante' : a === 'cafe' ? 'Cafetería' : 'Bar / Tapas';
      return { category: 'gastronomia', subType: lbl, group: 'gastronomia', score: 22 };
    }

    // 8. Acceso / Servicio (Fuentes, Agua, Parking, Picnic, Aseos)
    if (a === 'drinking_water' || a === 'fountain' || a === 'parking' || a === 'toilets' || t === 'picnic_site' || t === 'camp_site') {
      const lbl = a === 'drinking_water' || a === 'fountain' ? 'Fuente / Agua' : a === 'parking' ? 'Aparcamiento' : t === 'picnic_site' ? 'Área recreativa' : 'Servicio / Acceso';
      return { category: 'fuente', subType: lbl, group: 'fuente', score: 20 };
    }

    // 9. Naturaleza y parques
    if (l === 'nature_reserve' || l === 'garden' || l === 'park' || n === 'spring' || n === 'cave_entrance') {
      return { category: 'naturaleza', subType: l === 'garden' ? 'Jardín' : l === 'park' ? 'Parque' : 'Naturaleza', group: 'naturaleza', score: 24 };
    }
    return { category: 'historia', subType: 'Punto de interés', group: 'historia', score: 18 };
  }

  function classifyWikipediaTitle(title, extract = '') {
    const txt = `${title} ${extract}`.toLowerCase();
    // Museos y cultura visitable
    if (/museo|centro de visitantes|centro de interpretación|auditorio|teatro|galería|mercado de abastos|exposición|casa de la cultura|jardín botánico/.test(txt)) {
      return { category: 'museos', subType: 'Museo / Cultura', group: 'museos' };
    }
    // Miradores y vistas
    if (/mirador|cerro|pico|acantilado|balcón panorámico|vista panorámica/.test(txt)) {
      return { category: 'mirador', subType: 'Mirador / Vistas', group: 'mirador' };
    }
    // Playa / Costa
    if (/playa|caleta|bahía|costa|desembocadura|puerto deportivo/.test(txt)) {
      return { category: 'playa', subType: 'Playa / Costa', group: 'playa' };
    }
    // Observatorio / Aves
    if (/observatorio|flamenco|laguna|marisma|humedal|ornitolog/.test(txt)) {
      return { category: 'aves', subType: 'Observatorio / Aves', group: 'aves' };
    }
    // Gastronomía / Bodega
    if (/bodega|restaurante|taberna|gastronom/.test(txt)) {
      return { category: 'gastronomia', subType: 'Gastronomía / Bodega', group: 'gastronomia' };
    }
    // Naturaleza y parques
    if (/pinar|parque|doñana|reserva|salina|jardín|bosque/.test(txt)) {
      return { category: 'naturaleza', subType: 'Naturaleza / Parque', group: 'naturaleza' };
    }
    // Historia / Patrimonio
    if (/bien de interés cultural|patrimonio|castillo|alcázar|palacio|catedral|basílica|yacimiento|faro|santuario|fortaleza|iglesia|convento|ruina|romano|muralla|torre|monumento|puerta|ermita|capilla|plaza|casa señorial|hospital/.test(txt)) {
      return { category: 'historia', subType: 'Historia / Patrimonio', group: 'historia' };
    }
    return { category: 'historia', subType: 'Punto de interés (Wikipedia)', group: 'historia' };
  }

  async function fetchWikipediaGeosearch(lat, lon, radiusKm, lang = 'es') {
    const radiusM = Math.min(10000, Math.max(400, Math.round(radiusKm * 1000)));
    const geoUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${lat.toFixed(5)}|${lon.toFixed(5)}&gsradius=${radiusM}&gslimit=50&format=json&origin=*`;
    try {
      const res = await fetchWithTimeout(geoUrl, {}, 9000);
      if (!res.ok) return [];
      const data = await res.json();
      const hits = (data.query && data.query.geosearch) || [];
      if (hits.length === 0) return [];

      const ids = hits.slice(0, 50).map((h) => h.pageid).join('|');
      const detUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages|info&exintro=1&explaintext=1&exsentences=3&piprop=thumbnail&pithumbsize=540&inprop=url&pageids=${ids}&format=json&origin=*`;
      const detRes = await fetchWithTimeout(detUrl, {}, 9000);
      const detJson = detRes.ok ? await detRes.json() : {};
      const pages = (detJson.query && detJson.query.pages) || {};

      return hits
        .slice(0, 50)
        .map((h) => {
          const p = pages[String(h.pageid)] || {};
          const extract = (p.extract || '').trim();
          if (isInvalidSightNameOrExtract(h.title, extract)) return null;
          const distM = global.GPXEngine.haversineMeters(lat, lon, h.lat, h.lon);
          if (distM > radiusM + 120) return null;

          const cls = classifyWikipediaTitle(h.title, extract);
          return {
            name: h.title,
            lat: Number(h.lat.toFixed(6)),
            lon: Number(h.lon.toFixed(6)),
            category: cls.category,
            subType: cls.subType,
            group: cls.group,
            description: extract || `Punto de interés documentado en Wikipedia.`,
            photo: (p.thumbnail && p.thumbnail.source) || null,
            wikiUrl: p.fullurl || `https://${lang}.wikipedia.org/?curid=${h.pageid}`,
            openingHours: null,
            fee: null,
            wheelchair: null,
            website: null,
            phone: null,
            address: null,
            extraComments: [],
            source: `Wikipedia ${lang.toUpperCase()}`,
            score: ((p.thumbnail && p.thumbnail.source) ? 22 : 0) + (extract ? 12 : 0) + (cls.group === 'especial' ? 12 : 0) + (lang === 'es' ? 20 : 14)
          };
        })
        .filter(Boolean);
    } catch (_) {
      return [];
    }
  }

  /**
   * Query Wikidata SPARQL around (lat, lon) for Spanish heritage monuments (BIC),
   * museums, historic buildings, archaeological sites, churches, palaces, parks & viewpoints
   * with official Wikimedia Commons images (P18).
   */
  async function fetchWikidataNearby(lat, lon, radiusKm) {
    const rad = Math.min(10, Math.max(0.5, Number(radiusKm) || 2.5)).toFixed(2);
    const sparql = `
SELECT DISTINCT ?item ?itemLabel ?itemDescription ?coord ?image ?article WHERE {
  SERVICE wikibase:around {
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:center "Point(${lon.toFixed(5)} ${lat.toFixed(5)})"^^geo:wktLiteral .
    bd:serviceParam wikibase:radius "${rad}" .
  }
  FILTER NOT EXISTS { ?item wdt:P31 wd:Q2074737 . }
  FILTER NOT EXISTS { ?item wdt:P31 wd:Q515 . }
  FILTER NOT EXISTS { ?item wdt:P31 wd:Q15284 . }
  FILTER NOT EXISTS { ?item wdt:P31 wd:Q3957 . }
  FILTER NOT EXISTS { ?item wdt:P31 wd:Q532 . }
  FILTER NOT EXISTS { ?item wdt:P31 wd:Q486972 . }
  FILTER NOT EXISTS { ?item wdt:P31 wd:Q79007 . }
  FILTER NOT EXISTS { ?item wdt:P31 wd:Q34442 . }
  FILTER NOT EXISTS { ?item wdt:P31 wd:Q5 . }
  OPTIONAL { ?item wdt:P18 ?image . }
  OPTIONAL {
    ?article schema:about ?item ;
             schema:isPartOf <https://es.wikipedia.org/> .
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en" . }
}
LIMIT 80`;

    try {
      const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
      const res = await fetchWithTimeout(url, { headers: { Accept: 'application/sparql-results+json' } }, 11000);
      if (!res.ok) return [];
      const data = await res.json();
      const rows = (data.results && data.results.bindings) || [];
      const out = [];

      for (const row of rows) {
        const name = row.itemLabel && row.itemLabel.value;
        if (!name || /^Q\d+$/.test(name)) continue;
        const desc = (row.itemDescription && row.itemDescription.value) || '';
        if (isInvalidSightNameOrExtract(name, desc)) continue;
        if (STREET_NAME_RE.test(name)) continue;

        const coordStr = row.coord && row.coord.value;
        const m = coordStr && coordStr.match(/Point\((-?\d+\.?\d*)\s+(-?\d+\.?\d*)\)/i);
        if (!m) continue;
        const pLon = parseFloat(m[1]);
        const pLat = parseFloat(m[2]);
        if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) continue;

        const distKm = global.GPXEngine.haversineMeters(lat, lon, pLat, pLon) / 1000;
        if (distKm > Number(rad) + 0.15) continue;

        let photo = null;
        if (row.image && row.image.value) {
          const fname = decodeURIComponent(row.image.value.split('/').pop());
          photo = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(fname)}?width=540`;
        }

        const cls = classifyWikipediaTitle(name, desc);
        out.push({
          name,
          lat: Number(pLat.toFixed(6)),
          lon: Number(pLon.toFixed(6)),
          category: cls.category,
          subType: cls.subType,
          group: cls.group,
          description: desc ? desc.charAt(0).toUpperCase() + desc.slice(1) + '.' : 'Elemento catalogado en Wikidata (Patrimonio / Cultura).',
          photo,
          wikiUrl: (row.article && row.article.value) || null,
          openingHours: null,
          fee: null,
          wheelchair: null,
          website: null,
          phone: null,
          address: null,
          extraComments: [],
          source: 'Wikidata',
          score: (photo ? 22 : 0) + (desc ? 10 : 0) + (row.article ? 10 : 0) + (cls.group === 'especial' ? 10 : 0) + 18
        });
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  /**
   * Fetch geolocated Wikimedia Commons photos around (lat, lon) to enrich
   * nearby POIs that don't yet have a photo.
   */
  async function fetchCommonsNearbyPhotos(lat, lon, radiusKm) {
    const radiusM = Math.min(10000, Math.max(400, Math.round(radiusKm * 1000)));
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${lat.toFixed(5)}|${lon.toFixed(5)}&ggsradius=${radiusM}&ggslimit=50&ggsnamespace=6&prop=coordinates|imageinfo&iiprop=url&iiurlwidth=500&format=json&origin=*`;
    try {
      const res = await fetchWithTimeout(url, {}, 9000);
      if (!res.ok) return [];
      const data = await res.json();
      const pages = (data.query && data.query.pages) || {};
      const photos = [];
      for (const p of Object.values(pages)) {
        const coord = p.coordinates && p.coordinates[0];
        const info = p.imageinfo && p.imageinfo[0];
        if (!coord || !info) continue;
        const imgUrl = info.thumburl || info.url;
        if (!imgUrl || /\.(svg|pdf|ogg|webm|tif)$/i.test(imgUrl)) continue;
        photos.push({
          title: String(p.title || '').replace(/^File:/i, ''),
          lat: coord.lat,
          lon: coord.lon,
          url: imgUrl
        });
      }
      return photos;
    } catch (_) {
      return [];
    }
  }

  /**
   * Optional Google Maps Places API (New) — Nearby Search.
   * Only runs if the user saved their own Google Maps API Key locally in the browser.
   */
  async function fetchGooglePlacesNearby(lat, lon, radiusKm, apiKey) {
    const key = String(apiKey || '').trim();
    if (!key) return [];
    const radiusM = Math.min(50000, Math.max(300, Math.round(radiusKm * 1000)));
    try {
      const res = await fetchWithTimeout(
        'https://places.googleapis.com/v1/places:searchNearby',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': key,
            'X-Goog-FieldMask': 'places.displayName,places.location,places.formattedAddress,places.rating,places.userRatingCount,places.regularOpeningHours,places.editorialSummary,places.reviews,places.photos,places.websiteUri,places.googleMapsUri,places.primaryType'
          },
          body: JSON.stringify({
            includedTypes: [
              'historical_landmark',
              'monument',
              'museum',
              'art_gallery',
              'tourist_attraction',
              'cultural_landmark',
              'performing_arts_theater',
              'church',
              'park'
            ],
            maxResultCount: 20,
            languageCode: 'es',
            locationRestriction: {
              circle: {
                center: { latitude: lat, longitude: lon },
                radius: radiusM
              }
            }
          })
        },
        11000
      );
      if (!res.ok) return [];
      const data = await res.json();
      const out = [];
      for (const pl of data.places || []) {
        const name = pl.displayName && pl.displayName.text;
        const loc = pl.location;
        if (!name || !loc) continue;
        if (isInvalidSightNameOrExtract(name)) continue;
        const distKm = global.GPXEngine.haversineMeters(lat, lon, loc.latitude, loc.longitude) / 1000;
        if (distKm > radiusKm + 0.15) continue;

        let photo = null;
        if (pl.photos && pl.photos[0] && pl.photos[0].name) {
          photo = `https://places.googleapis.com/v1/${pl.photos[0].name}/media?maxWidthPx=540&key=${encodeURIComponent(key)}`;
        }
        const hoursArr = pl.regularOpeningHours && pl.regularOpeningHours.weekdayDescriptions;
        const openingHours = Array.isArray(hoursArr) && hoursArr.length ? hoursArr.slice(0, 3).join(' | ') : null;
        const summary = (pl.editorialSummary && pl.editorialSummary.text) || '';
        const ratingLine = pl.rating ? `⭐ ${pl.rating}/5 (${pl.userRatingCount || 0} reseñas en Google Maps)` : '';
        const reviews = (pl.reviews || []).slice(0, 3).map((rv) => ({
          author: (rv.authorAttribution && rv.authorAttribution.displayName) || 'Reseña Google Maps',
          date: rv.relativePublishTimeDescription || 'Google Maps',
          text: (rv.text && rv.text.text ? rv.text.text.slice(0, 220) : '') || ''
        })).filter((rv) => rv.text);

        const pType = (pl.primaryType || '').toLowerCase();
        let cls;
        if (pType === 'cultural_landmark' || (pl.rating >= 4.5 && (pl.userRatingCount || 0) >= 120)) {
          cls = { category: 'historia', subType: 'Punto singular (Google Maps)', group: 'especial' };
        } else if (pType === 'museum' || pType === 'art_gallery' || pType === 'tourist_attraction' || pType === 'performing_arts_theater') {
          cls = { category: 'historia', subType: pType === 'museum' ? 'Museo visitable' : 'Atracción visitable', group: 'museos' };
        } else if (pType === 'park' || pType === 'national_park') {
          cls = { category: 'naturaleza', subType: 'Parque / Naturaleza', group: 'naturaleza' };
        } else {
          cls = classifyWikipediaTitle(name, `${pType} ${summary}`);
        }
        out.push({
          name,
          lat: Number(loc.latitude.toFixed(6)),
          lon: Number(loc.longitude.toFixed(6)),
          category: cls.category,
          subType: cls.subType,
          group: cls.group,
          description: [summary, ratingLine].filter(Boolean).join(' · ') || 'Lugar destacado en Google Maps.',
          photo,
          openingHours,
          fee: null,
          wheelchair: null,
          website: pl.websiteUri || pl.googleMapsUri || null,
          wikiUrl: pl.googleMapsUri || null,
          phone: null,
          address: pl.formattedAddress || null,
          extraComments: reviews,
          source: 'Google Maps',
          score: 36 + (photo ? 18 : 0) + (openingHours ? 10 : 0) + (pl.rating ? Math.round(pl.rating * 3) : 0)
        });
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  /**
   * Enrich OSM POIs that carry wikipedia="es:..." with STRICT coordinate check
   * (rejects distant city articles like "San Fernando (Cádiz)" on "Calle San Fernando"!).
   */
  async function enrichOsmPoisWithWikipedia(osmPois) {
    const titles = [];
    const titleToPois = new Map();
    for (const p of osmPois) {
      if (!p._wikiTag) continue;
      const m = String(p._wikiTag).match(/^es:(.+)$/i);
      if (!m) continue;
      const title = m[1].trim();
      if (isInvalidSightNameOrExtract(title)) continue;
      if (!titleToPois.has(title)) {
        titleToPois.set(title, []);
        titles.push(title);
      }
      titleToPois.get(title).push(p);
    }

    if (titles.length === 0) return;
    try {
      const batch = titles.slice(0, 35).join('|');
      const url = `https://es.wikipedia.org/w/api.php?action=query&prop=coordinates|extracts|pageimages|info&exintro=1&explaintext=1&exsentences=3&piprop=thumbnail&pithumbsize=540&inprop=url&redirects=1&titles=${encodeURIComponent(batch)}&format=json&origin=*`;
      const res = await fetchWithTimeout(url, {}, 9000);
      if (!res.ok) return;
      const json = await res.json();
      const pages = (json.query && json.query.pages) || {};
      const redirectMap = new Map();
      for (const rd of (json.query && json.query.redirects) || []) {
        redirectMap.set(String(rd.from || '').toLowerCase(), String(rd.to || '').toLowerCase());
      }
      const byTitle = new Map();
      for (const page of Object.values(pages)) {
        if (page.missing !== undefined) continue;
        byTitle.set(String(page.title || '').toLowerCase(), page);
      }
      for (const [title, list] of titleToPois.entries()) {
        const key = title.toLowerCase();
        const resolvedKey = redirectMap.get(key) || key;
        const page = byTitle.get(resolvedKey);
        if (!page) continue;
        const extract = (page.extract || '').trim();
        if (isInvalidSightNameOrExtract(page.title, extract)) continue;
        const wCoord = page.coordinates && page.coordinates[0];

        for (const p of list) {
          // CRITICAL: reject Wikipedia article if its real coordinates are > 1.5 km away from this POI!
          if (wCoord && Number.isFinite(wCoord.lat) && Number.isFinite(wCoord.lon)) {
            const distM = global.GPXEngine.haversineMeters(p.lat, p.lon, wCoord.lat, wCoord.lon);
            if (distM > 1500) continue;
          }
          if (!p.photo && page.thumbnail && page.thumbnail.source) {
            p.photo = page.thumbnail.source;
            p.score += 18;
          }
          if (extract && (!p.description || p.description.length < 40)) {
            p.description = extract;
            p.score += 8;
          }
          if (!p.wikiUrl && page.fullurl) p.wikiUrl = page.fullurl;
        }
      }
    } catch (_) {
      // non-fatal
    }
  }

  function collectLocalLibraryNearbyPois(lat, lon, radiusKm) {
    const lib = global.SanlucarLibrary && global.SanlucarLibrary.ROUTES;
    if (!Array.isArray(lib)) return [];
    const out = [];
    for (const r of lib) {
      for (const poi of r.pois || []) {
        if (isInvalidSightNameOrExtract(poi.name)) continue;
        const distKm = global.GPXEngine.haversineMeters(lat, lon, poi.lat, poi.lon) / 1000;
        if (distKm > radiusKm) continue;
        const txt = `${poi.name} ${poi.description || ''}`.toLowerCase();
        let group = 'monumentos';
        if (poi.category === 'mirador') {
          group = 'mirador';
        } else if (poi.category === 'naturaleza' || poi.category === 'aves' || poi.category === 'playa') {
          group = 'naturaleza';
        } else if (/museo|centro de visitantes|fábrica de hielo|interpretación/.test(txt)) {
          group = 'museos';
        } else if (/castillo|palacio|santuario|corrales|faro|cabildo|bajo de guía|covacha/.test(txt)) {
          group = 'especial';
        } else if (poi.category === 'gastronomia') {
          continue; // exclude pure gastronomy/wineries
        }
        out.push({
          name: poi.name,
          lat: poi.lat,
          lon: poi.lon,
          category: poi.category || 'historia',
          subType: group === 'especial' ? 'Destacado singular local' : 'Destacado local',
          group,
          description: poi.description || '',
          photo: poi.photo || null,
          openingHours: poi.openingHours || null,
          fee: null,
          wheelchair: null,
          website: null,
          wikiUrl: null,
          phone: null,
          address: null,
          extraComments: poi.comments || [],
          source: 'Biblioteca Sanlúcar',
          score: group === 'especial' ? 34 : 29
        });
      }
    }
    return out;
  }

  async function discoverNearbySightseeingPois({
    lat,
    lon,
    radiusKm = 2.5,
    groups = ['historia', 'museos', 'mirador', 'naturaleza', 'playa', 'aves'],
    maxResults = 150,
    googleApiKey = '',
    onStatus = null
  }) {
    const safeRadiusKm = Math.min(12, Math.max(0.3, Number(radiusKm) || 2.5));
    const bb = bboxFromRadius(lat, lon, safeRadiusKm);
    const bboxStr = `${bb.south.toFixed(5)},${bb.west.toFixed(5)},${bb.north.toFixed(5)},${bb.east.toFixed(5)}`;
    const defaultGroups = ['historia', 'museos', 'mirador', 'naturaleza', 'playa', 'aves'];
    const rawGroups = groups && groups.length ? groups : defaultGroups;
    const groupSet = new Set(
      rawGroups.map((g) => (g === 'especial' || g === 'monumentos' ? 'historia' : g))
    );
    const allowWineries = groupSet.has('gastronomia');

    // Granular Overpass query aligned with unified POI_CATEGORIES
    const qlParts = [];
    if (groupSet.has('info')) {
      qlParts.push(`nwr["tourism"="information"]["name"](${bboxStr});`);
    }
    if (groupSet.has('historia')) {
      qlParts.push(`nwr["heritage"]["name"][!"highway"][!"boundary"](${bboxStr});`);
      qlParts.push(`nwr["historic"]["name"][!"highway"][!"boundary"](${bboxStr});`);
      qlParts.push(`nwr["amenity"="place_of_worship"]["name"](${bboxStr});`);
      qlParts.push(`nwr["building"~"^(castle|palace|cathedral|church|monastery|chapel|ruins)$"]["name"](${bboxStr});`);
      qlParts.push(`nwr["man_made"~"^(lighthouse|tower|windmill)$"]["name"](${bboxStr});`);
      qlParts.push(`nwr["place"="square"]["name"](${bboxStr});`);
    }
    if (groupSet.has('museos')) {
      qlParts.push(`nwr["tourism"~"^(museum|gallery|attraction|artwork)$"]["name"][!"highway"](${bboxStr});`);
      qlParts.push(`nwr["tourism"="information"]["information"~"^(office|visitor_centre)$"]["name"](${bboxStr});`);
      qlParts.push(`nwr["amenity"~"^(theatre|arts_centre|marketplace)$"]["name"](${bboxStr});`);
    }
    if (groupSet.has('mirador')) {
      qlParts.push(`nwr["tourism"="viewpoint"]["name"](${bboxStr});`);
      qlParts.push(`nwr["natural"~"^(peak|cliff)$"]["name"](${bboxStr});`);
    }
    if (groupSet.has('naturaleza')) {
      qlParts.push(`nwr["leisure"~"^(nature_reserve|garden|park)$"]["name"](${bboxStr});`);
      qlParts.push(`nwr["natural"~"^(spring|cave_entrance)$"]["name"](${bboxStr});`);
    }
    if (groupSet.has('playa')) {
      qlParts.push(`nwr["natural"~"^(beach|bay)$"]["name"](${bboxStr});`);
      qlParts.push(`nwr["leisure"="marina"]["name"](${bboxStr});`);
    }
    if (groupSet.has('aves')) {
      qlParts.push(`nwr["leisure"="bird_hide"](${bboxStr});`);
      qlParts.push(`nwr["natural"="wetland"]["name"](${bboxStr});`);
    }
    if (groupSet.has('gastronomia')) {
      qlParts.push(`nwr["amenity"~"^(restaurant|bar|cafe)$"]["name"](${bboxStr});`);
      qlParts.push(`nwr["craft"="winery"]["name"](${bboxStr});`);
      qlParts.push(`nwr["tourism"="winery"]["name"](${bboxStr});`);
    }
    if (groupSet.has('fuente')) {
      qlParts.push(`nwr["amenity"~"^(drinking_water|fountain|parking)$"]["name"](${bboxStr});`);
      qlParts.push(`nwr["tourism"~"^(picnic_site|camp_site)$"]["name"](${bboxStr});`);
    }

    const ql = `[out:json][timeout:25][maxsize:16777216];
(
  ${qlParts.join('\n  ')}
);
out center 250;`;

    if (onStatus) {
      onStatus(`Buscando en OpenStreetMap, Wikipedia, Wikidata, Commons${googleApiKey ? ' y Google Maps' : ''}...`);
    }

    // Run ALL sources in parallel!
    const [overpassRes, wikiEsPois, wikiEnPois, wikidataPois, commonsPhotos, googlePois] = await Promise.all([
      queryOverpass(ql, onStatus).catch(() => ({ elements: [] })),
      fetchWikipediaGeosearch(lat, lon, safeRadiusKm, 'es'),
      fetchWikipediaGeosearch(lat, lon, safeRadiusKm, 'en'),
      fetchWikidataNearby(lat, lon, safeRadiusKm),
      fetchCommonsNearbyPhotos(lat, lon, safeRadiusKm),
      fetchGooglePlacesNearby(lat, lon, safeRadiusKm, googleApiKey)
    ]);

    const localPois = collectLocalLibraryNearbyPois(lat, lon, safeRadiusKm);

    const osmPois = [];
    for (const el of overpassRes.elements || []) {
      const tags = el.tags || {};
      // Strictly exclude roads, streets, and administrative boundaries
      if (tags.highway || tags.boundary || tags.admin_level) continue;
      if (!allowWineries && (tags.craft === 'winery' || tags.industrial === 'winery' || tags.tourism === 'winery')) continue;
      if (/^(road|street|district|quarter|city)$/.test(tags.historic || '')) continue;
      if (/^(city|town|village|hamlet|suburb|neighbourhood|municipality)$/.test(tags.place || '')) continue;

      const name = (tags['name:es'] || tags.name || '').trim();
      if (isInvalidSightNameOrExtract(name)) continue;
      const isSpecificLandmark = /^(monument|palace|castle|ruins|archaeological_site|fort|tower|city_gate)$/.test(tags.historic || '')
        || tags.tourism === 'museum'
        || tags.amenity === 'place_of_worship';
      if (STREET_NAME_RE.test(name) && !isSpecificLandmark) continue;

      const pLat = el.lat !== undefined ? el.lat : (el.center && el.center.lat);
      const pLon = el.lon !== undefined ? el.lon : (el.center && el.center.lon);
      if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) continue;

      const distKm = global.GPXEngine.haversineMeters(lat, lon, pLat, pLon) / 1000;
      if (distKm > safeRadiusKm + 0.1) continue;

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
      if (tags.wikipedia) score += 12;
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
        extraComments: [],
        _wikiTag: tags.wikipedia || null,
        source: 'OpenStreetMap',
        score
      });
    }

    if (onStatus) onStatus('Cruzando fotos, horarios y filtrando duplicados...');
    await enrichOsmPoisWithWikipedia(osmPois);

    // Merge all sources cleanly with strict radius & smart landmark deduplication
    const norm = (s) =>
      String(s || '')
        .replace(/\([^)]*\)/g, ' ')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const STOP_WORDS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'en', 'y', 'a', 'sanlucar', 'barrameda', 'cadiz']);
    const tokens = (s) => norm(s).split(' ').filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

    const namesLookSame = (nameA, nameB) => {
      const a = norm(nameA).replace(/\s+/g, '');
      const b = norm(nameB).replace(/\s+/g, '');
      if (!a || !b) return false;
      if (a === b) return true;
      if (a.length >= 7 && b.length >= 7 && (a.includes(b) || b.includes(a))) return true;
      const tA = tokens(nameA);
      const tB = new Set(tokens(nameB));
      if (tA.length === 0 || tB.size === 0) return false;
      const shared = tA.filter((w) => tB.has(w));
      return shared.length >= 2 && shared.length / Math.min(tA.length, tB.size) >= 0.6;
    };

    const isSameLandmark = (a, b) => {
      const d = global.GPXEngine.haversineMeters(a.lat, a.lon, b.lat, b.lon);
      if (d < 18) return true;
      if (d < 280 && namesLookSame(a.name, b.name)) return true;
      return false;
    };

    const merged = [];
    const addOrMergeList = (list) => {
      for (const item of list) {
        if (item.group === 'especial' || item.group === 'monumentos') item.group = 'historia';
        if (!item.category) item.category = item.group || 'historia';
        if (!groupSet.has(item.group)) continue;
        const distKm = global.GPXEngine.haversineMeters(lat, lon, item.lat, item.lon) / 1000;
        if (distKm > safeRadiusKm + 0.1) continue;

        const match = merged.find((m) => isSameLandmark(m, item));
        if (match) {
          if (!match.photo && item.photo) { match.photo = item.photo; match.score += 18; }
          if (!match.openingHours && item.openingHours) { match.openingHours = item.openingHours; match.score += 10; }
          if (item.description && item.description.length > (match.description || '').length) match.description = item.description;
          if (!match.wikiUrl && item.wikiUrl) match.wikiUrl = item.wikiUrl;
          if (!match.website && item.website) match.website = item.website;
          if (!match.address && item.address) match.address = item.address;
          if (item.extraComments && item.extraComments.length) {
            match.extraComments = [...(match.extraComments || []), ...item.extraComments];
          }
          if (item.source && !match.source.includes(item.source)) {
            match.source = `${match.source} + ${item.source}`;
          }
        } else {
          merged.push(item);
        }
      }
    };

    addOrMergeList(googlePois);
    addOrMergeList(osmPois);
    addOrMergeList(wikiEsPois);
    addOrMergeList(wikidataPois);
    addOrMergeList(localPois);
    addOrMergeList(wikiEnPois);

    // Enrich POIs still missing a photo using nearby geolocated Wikimedia Commons photos (< 85 m)
    if (commonsPhotos.length > 0) {
      for (const poi of merged) {
        if (poi.photo) continue;
        let bestPhoto = null;
        let bestDist = 85;
        for (const cp of commonsPhotos) {
          const d = global.GPXEngine.haversineMeters(poi.lat, poi.lon, cp.lat, cp.lon);
          if (d < bestDist) {
            bestDist = d;
            bestPhoto = cp.url;
          }
        }
        if (bestPhoto) {
          poi.photo = bestPhoto;
          poi.score += 12;
        }
      }
    }

    // Final sort & strict radius enforcement
    const unique = [];
    for (const item of merged.sort((a, b) => b.score - a.score)) {
      const distKm = global.GPXEngine.haversineMeters(lat, lon, item.lat, item.lon) / 1000;
      if (distKm > safeRadiusKm + 0.1) continue;
      delete item._wikiTag;
      unique.push({
        ...item,
        id: 'tour-cand-' + Date.now().toString(36) + '-' + unique.length,
        distFromStartKm: Number(distKm.toFixed(2))
      });
    }

    unique.sort((a, b) => (b.score - b.distFromStartKm * 3.5) - (a.score - a.distFromStartKm * 3.5));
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
            author: p.source ? `Info práctica (${p.source})` : 'Info práctica',
            date: today,
            text: details.join(' · ')
          });
        }
        if (p.wikiUrl || p.website) {
          initComments.push({
            author: p.source || 'Guía',
            date: today,
            text: [p.website ? `Web: ${p.website}` : '', p.wikiUrl ? `Ficha: ${p.wikiUrl}` : ''].filter(Boolean).join(' · ')
          });
        }
        if (Array.isArray(p.extraComments) && p.extraComments.length > 0) {
          for (const ec of p.extraComments) {
            if (ec && ec.text) {
              initComments.push({
                author: ec.author || p.source || 'Comunidad',
                date: ec.date || today,
                text: ec.text
              });
            }
          }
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

  /* ========================================================================
     7. Multi-Waypoint Ordered Routing (2..N stops, 1 direct or 2–3 compare)
     ======================================================================== */

  async function fetchOsrmMultiCandidates(waypoints, isBike, allowAlts = true) {
    if (!Array.isArray(waypoints) || waypoints.length < 2) return [];
    const coords = waypoints.map((p) => `${Number(p.lon).toFixed(6)},${Number(p.lat).toFixed(6)}`).join(';');
    const altParam = allowAlts && waypoints.length === 2 ? '&alternatives=3' : '&alternatives=false';
    const endpoints = isBike
      ? [
          { url: `https://routing.openstreetmap.de/routed-bike/route/v1/bike/${coords}?overview=full&geometries=geojson&steps=true${altParam}`, engine: 'OSM Bici (OSRM FOSSGIS)' },
          { url: `https://router.project-osrm.org/route/v1/cycling/${coords}?overview=full&geometries=geojson&steps=true${altParam}`, engine: 'OSRM Bici' }
        ]
      : [
          { url: `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coords}?overview=full&geometries=geojson&steps=true${altParam}`, engine: 'OSM A pie (OSRM FOSSGIS)' },
          { url: `https://router.project-osrm.org/route/v1/foot/${coords}?overview=full&geometries=geojson&steps=true${altParam}`, engine: 'OSRM A pie' }
        ];
    for (let i = 0; i < endpoints.length; i++) {
      try {
        const res = await fetchWithTimeout(endpoints[i].url, {}, 14000);
        if (!res.ok) continue;
        const data = await res.json();
        if (data.code === 'Ok' && Array.isArray(data.routes) && data.routes.length > 0) {
          return data.routes
            .filter((r) => r && r.geometry && Array.isArray(r.geometry.coordinates) && r.geometry.coordinates.length >= 2)
            .slice(0, allowAlts ? 3 : 1)
            .map((r, idx) => {
              const streetNames = [];
              for (const leg of r.legs || []) {
                for (const st of leg.steps || []) {
                  if (st.name && st.name.trim() && !streetNames.includes(st.name.trim())) {
                    streetNames.push(st.name.trim());
                  }
                }
              }
              return {
                track: r.geometry.coordinates.map(([lon, lat]) => ({
                  lat: Number(lat.toFixed(6)),
                  lon: Number(lon.toFixed(6)),
                  ele: 0
                })),
                engine: endpoints[i].engine,
                profileHint: idx === 0 ? 'standard' : 'alt',
                profileLabel: idx === 0 ? 'Directa OSM' : `Alternativa ${idx + 1}`,
                streetNames,
                durationMin: Number.isFinite(Number(r.duration)) ? Math.max(1, Math.round(Number(r.duration) / 60)) : null
              };
            });
        }
      } catch (_) {}
    }
    return [];
  }

  async function fetchBrouterMultiCandidate(waypoints, brouterProfile, profileHint, profileLabel) {
    if (!Array.isArray(waypoints) || waypoints.length < 2) return null;
    const lonlats = waypoints.map((p) => `${Number(p.lon).toFixed(6)},${Number(p.lat).toFixed(6)}`).join('|');
    const url = `https://brouter.de/brouter?lonlats=${encodeURIComponent(lonlats)}&profile=${encodeURIComponent(brouterProfile)}&alternativeidx=0&format=geojson`;
    try {
      const res = await fetchWithTimeout(url, {}, 15000);
      if (!res.ok) return null;
      const data = await res.json();
      const feat = data && Array.isArray(data.features) ? data.features[0] : null;
      const coords = feat && feat.geometry && Array.isArray(feat.geometry.coordinates) ? feat.geometry.coordinates : [];
      if (coords.length < 2) return null;
      const track = coords.map((c) => ({
        lat: Number(Number(c[1]).toFixed(6)),
        lon: Number(Number(c[0]).toFixed(6)),
        ele: Number.isFinite(Number(c[2])) ? Number(Number(c[2]).toFixed(1)) : 0
      }));
      const props = feat.properties || {};
      const totalTimeSec = Number(props['total-time']);
      const filteredAsc = Number(props['filtered ascend']);
      return {
        track,
        engine: `BRouter (${brouterProfile})`,
        profileHint,
        profileLabel,
        streetNames: [],
        brouterAscentM: Number.isFinite(filteredAsc) ? Math.round(filteredAsc) : null,
        durationMin: Number.isFinite(totalTimeSec) && totalTimeSec > 0 ? Math.max(1, Math.round(totalTimeSec / 60)) : null
      };
    } catch (_) {
      return null;
    }
  }

  async function buildMultiWaypointRoutes(waypoints, profile = 'foot', pref = 'all', options = {}) {
    const cleanWps = (Array.isArray(waypoints) ? waypoints : []).filter(
      (p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon))
    );
    if (cleanWps.length < 2) {
      throw new Error('Se necesitan al menos 2 puntos válidos para calcular la ruta.');
    }
    // Cap waypoints to 25 for routing APIs while preserving start and end
    let routedWps = cleanWps;
    if (routedWps.length > 25) {
      const step = (routedWps.length - 1) / 24;
      const sampled = [];
      for (let i = 0; i < 24; i++) sampled.push(routedWps[Math.round(i * step)]);
      sampled.push(routedWps[routedWps.length - 1]);
      routedWps = sampled;
    }
    const isBike = profile === 'bike';
    const activity = isBike ? 'bici' : 'senderismo';
    const compare = options.compare !== undefined ? Boolean(options.compare) : pref === 'all';
    const maxOptions = compare ? Math.max(2, Math.min(3, Number(options.maxOptions) || 3)) : 1;

    let brouterProfiles = [];
    if (compare) {
      brouterProfiles = isBike
        ? [
            { id: 'shortest', hint: 'shortest', label: 'Más corta' },
            { id: 'trekking', hint: 'flat', label: 'Suave / menos pendiente' },
            { id: 'mtb', hint: 'no_roads', label: 'Caminos / evita carretera' }
          ]
        : [
            { id: 'shortest', hint: 'shortest', label: 'Más corta' },
            { id: 'hiking-mountain', hint: 'no_roads', label: 'Senderos / evita carretera' },
            { id: 'trekking', hint: 'flat', label: 'Suave / menos pendiente' }
          ];
    } else if (pref === 'shortest') {
      brouterProfiles = [{ id: 'shortest', hint: 'shortest', label: 'Más corta' }];
    } else if (pref === 'flat') {
      brouterProfiles = [{ id: 'trekking', hint: 'flat', label: 'Menos pendiente / suave' }];
    } else if (pref === 'no_roads' || pref === 'trails') {
      brouterProfiles = [
        isBike
          ? { id: 'mtb', hint: 'no_roads', label: 'Caminos / evita carretera' }
          : { id: 'hiking-mountain', hint: 'no_roads', label: 'Senderos / evita carretera' }
      ];
    } else {
      brouterProfiles = [{ id: 'shortest', hint: 'shortest', label: 'Más corta' }];
    }

    const tasks = [
      fetchOsrmMultiCandidates(routedWps, isBike, compare),
      ...brouterProfiles.map((bp) =>
        fetchBrouterMultiCandidate(routedWps, bp.id, bp.hint, bp.label).then((r) => (r ? [r] : []))
      )
    ];

    const settled = await Promise.allSettled(tasks);
    const rawCandidates = [];
    for (const st of settled) {
      if (st.status === 'fulfilled' && Array.isArray(st.value)) {
        for (const c of st.value) {
          if (c && Array.isArray(c.track) && c.track.length >= 2) rawCandidates.push(c);
        }
      }
    }
    if (rawCandidates.length === 0) {
      throw new Error('No se pudo calcular la ruta pasando por los puntos indicados.');
    }

    const analyzedCandidates = [];
    for (const c of rawCandidates) {
      const hasEle = c.track.some((p) => Number.isFinite(p.ele) && Math.abs(p.ele) > 0.01);
      const track = hasEle ? c.track : await enrichTrackElevation(c.track);
      const analyzed = global.GPXEngine.analyzeTrack(track, activity);
      const obj = {
        ...c,
        track,
        analyzed,
        distanceKm: analyzed.stats.distanceKm,
        ascentM: Number.isFinite(c.brouterAscentM) && c.brouterAscentM > 0 && hasEle ? c.brouterAscentM : analyzed.stats.ascentM,
        descentM: analyzed.stats.descentM,
        durationMin: c.durationMin || analyzed.stats.durationMin
      };
      if (!isCandidateNearDuplicate(obj, analyzedCandidates)) {
        analyzedCandidates.push(obj);
      }
    }
    if (analyzedCandidates.length === 0) {
      throw new Error('No se obtuvieron trazados válidos.');
    }

    const minDist = Math.min(...analyzedCandidates.map((c) => c.distanceKm));
    const minAsc = Math.min(...analyzedCandidates.map((c) => c.ascentM));
    const minDur = Math.min(...analyzedCandidates.map((c) => c.durationMin || Infinity));
    analyzedCandidates.forEach((c) => {
      const tags = [];
      if (c.distanceKm <= minDist + 0.05) tags.push('📏 Más corta');
      if (c.ascentM <= minAsc + 5) tags.push('📉 Menos pendiente');
      if (c.profileHint === 'no_roads' || c.profileHint === 'trails') tags.push('🌲 Evita carretera / pistas');
      if (c.durationMin && c.durationMin <= minDur + 1) tags.push('⚡ Más rápida');
      if (tags.length === 0 && c.profileLabel) tags.push(`🧭 ${c.profileLabel}`);
      c.buildTags = tags;
    });

    const prefScore = (c) => {
      if (compare || pref === 'shortest' || pref === 'all') return c.distanceKm;
      if (pref === 'flat') return c.ascentM * 10 + c.distanceKm;
      if (pref === 'no_roads' || pref === 'trails') {
        const isOffRoad = c.profileHint === 'no_roads' || c.profileHint === 'trails';
        return (isOffRoad ? 0 : 1000) + c.distanceKm;
      }
      return c.distanceKm;
    };
    analyzedCandidates.sort((a, b) => prefScore(a) - prefScore(b));

    return analyzedCandidates.slice(0, maxOptions).map((c, idx) => {
      const tagsShort = c.buildTags.slice(0, 2).map((t) => t.replace(/^[^\wÁÉÍÓÚáéíóúÑñ]+/u, '').trim()).join(' · ');
      return {
        index: idx,
        label: tagsShort || c.profileLabel || `Opción ${idx + 1}`,
        engine: c.engine,
        activity,
        track: c.track,
        analyzed: c.analyzed,
        distanceKm: c.distanceKm,
        ascentM: c.ascentM,
        descentM: c.descentM,
        durationMin: c.durationMin,
        buildTags: c.buildTags,
        streetNames: c.streetNames || []
      };
    });
  }

  /* ========================================================================
     8. Google Maps / geo: Share Parser (Single POI & /dir/ Multi-Stop Routes)
        + OSM/Wikipedia Enrichment (zero API keys)
     ======================================================================== */

  function parseLatLonPair(str) {
    const m = String(str || '').trim().match(/^(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})$/);
    if (!m) return null;
    const lat = Number(m[1]);
    const lon = Number(m[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat, lon };
  }

  function cleanMapsSegmentText(seg) {
    let s = String(seg || '');
    try { s = decodeURIComponent(s.replace(/\+/g, ' ')); } catch (_) { s = s.replace(/\+/g, ' '); }
    return s.replace(/\s+/g, ' ').trim();
  }

  function escapeXmlBasic(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildWaypointsGpxXml(routeName, waypoints) {
    const wptsXml = (waypoints || [])
      .map((w, idx) => {
        const name = escapeXmlBasic(w.name || `Parada ${idx + 1}`);
        const desc = w.address ? `<desc>${escapeXmlBasic(w.address)}</desc>` : '';
        return `  <wpt lat="${Number(w.lat).toFixed(6)}" lon="${Number(w.lon).toFixed(6)}"><name>${name}</name>${desc}</wpt>`;
      })
      .join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="geoData GPS">\n  <metadata><name>${escapeXmlBasic(routeName || 'Ruta Google Maps')}</name></metadata>\n${wptsXml}\n</gpx>`;
  }

  async function parseSharedGeoOrMapsPayload(payload, options = {}) {
    const rawText = String((payload && payload.rawText) || '').trim();
    const subject = String((payload && payload.subject) || '').trim();
    const rawUrl = String((payload && payload.rawUrl) || '').trim();
    let resolvedUrl = String((payload && payload.resolvedUrl) || rawUrl || '').trim();
    let pageTitle = String((payload && payload.pageTitle) || '').trim();
    let pageDesc = String((payload && payload.pageDesc) || '').trim();
    let pageImage = String((payload && payload.pageImage) || '').trim();

    if (
      typeof options.resolveUrlFn === 'function' &&
      resolvedUrl &&
      /maps\.app\.goo\.gl|goo\.gl\/maps/i.test(resolvedUrl)
    ) {
      try {
        const resObj = await options.resolveUrlFn(resolvedUrl);
        if (resObj && resObj.resolvedUrl) resolvedUrl = resObj.resolvedUrl;
        if (resObj && resObj.pageTitle && !pageTitle) pageTitle = resObj.pageTitle;
        if (resObj && resObj.pageDesc && !pageDesc) pageDesc = resObj.pageDesc;
        if (resObj && resObj.pageImage && !pageImage) pageImage = resObj.pageImage;
      } catch (_) {}
    }

    const urlToParse = resolvedUrl || rawUrl;

    // 1. Check for Google Maps multi-stop /dir/ route
    const dirMatch = urlToParse.match(/\/maps\/dir\/([^?#]+)/i);
    if (dirMatch) {
      const rawSegs = dirMatch[1].split('/').filter((seg) => seg && !seg.startsWith('@') && !seg.startsWith('data='));
      // Also inspect embedded !1d<lon>!2d<lat> coordinates inside data= as backup
      const dataCoords = [];
      const dataPart = urlToParse.match(/data=([^&]+)/i);
      if (dataPart) {
        const reD = /!1d(-?\d+\.\d+)!2d(-?\d+\.\d+)/g;
        let md;
        while ((md = reD.exec(dataPart[1])) !== null) {
          const lon = Number(md[1]);
          const lat = Number(md[2]);
          if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) dataCoords.push({ lat, lon });
        }
      }

      const waypoints = [];
      for (let i = 0; i < rawSegs.length; i++) {
        const seg = cleanMapsSegmentText(rawSegs[i]);
        if (!seg || /^am=|^entry=/i.test(seg)) continue;
        const directPair = parseLatLonPair(seg);
        if (directPair) {
          waypoints.push({
            lat: directPair.lat,
            lon: directPair.lon,
            name: `Parada ${waypoints.length + 1}`,
            address: `${directPair.lat.toFixed(5)}, ${directPair.lon.toFixed(5)}`
          });
          continue;
        }
        // Try geocoding via geoData searchPlace
        let geoHit = null;
        try {
          const hits = await searchPlace(seg);
          if (Array.isArray(hits) && hits.length > 0) geoHit = hits[0];
        } catch (_) {}
        if (geoHit && Number.isFinite(geoHit.lat) && Number.isFinite(geoHit.lon)) {
          waypoints.push({
            lat: geoHit.lat,
            lon: geoHit.lon,
            name: seg.split(',')[0].trim() || geoHit.name || `Parada ${waypoints.length + 1}`,
            address: geoHit.fullName || seg
          });
        } else if (dataCoords[waypoints.length]) {
          waypoints.push({
            lat: dataCoords[waypoints.length].lat,
            lon: dataCoords[waypoints.length].lon,
            name: seg.split(',')[0].trim() || `Parada ${waypoints.length + 1}`,
            address: seg
          });
        }
      }
      // Fallback: if /dir/ had empty segments but query params saddr/daddr/destination/waypoints exist
      if (waypoints.length < 2) {
        try {
          const u = new URL(urlToParse);
          const qpStops = [];
          const origin = u.searchParams.get('origin') || u.searchParams.get('saddr');
          const wpsParam = u.searchParams.get('waypoints');
          const dest = u.searchParams.get('destination') || u.searchParams.get('daddr');
          if (origin) qpStops.push(origin);
          if (wpsParam) wpsParam.split('|').forEach((w) => { if (w.trim()) qpStops.push(w.trim()); });
          if (dest) qpStops.push(dest);
          for (const st of qpStops) {
            const pair = parseLatLonPair(st);
            if (pair) {
              waypoints.push({ lat: pair.lat, lon: pair.lon, name: `Parada ${waypoints.length + 1}`, address: st });
            } else {
              const hits = await searchPlace(st).catch(() => []);
              if (hits && hits[0]) {
                waypoints.push({ lat: hits[0].lat, lon: hits[0].lon, name: st.split(',')[0].trim(), address: hits[0].fullName || st });
              }
            }
          }
        } catch (_) {}
      }
      if (waypoints.length >= 2) {
        const routeName = `Maps: ${waypoints[0].name} → ${waypoints[waypoints.length - 1].name}`;
        return {
          kind: 'route',
          name: routeName,
          waypoints,
          gpxXml: buildWaypointsGpxXml(routeName, waypoints),
          sourceUrl: urlToParse
        };
      }
    }

    // 2. Single Point / POI extraction (geo:, /place/, !3d!4d, @lat,lon, ?q=, or text)
    let lat = null;
    let lon = null;
    let name = '';
    let address = '';

    // geo:lat,lon?q=lat,lon(Label)
    const geoScheme = (urlToParse || rawText).match(/^geo:(-?\d+\.\d+),(-?\d+\.\d+)(?:\?([^#]+))?/i);
    if (geoScheme) {
      const gLat = Number(geoScheme[1]);
      const gLon = Number(geoScheme[2]);
      if (Math.abs(gLat) <= 90 && Math.abs(gLon) <= 180 && (Math.abs(gLat) > 0.001 || Math.abs(gLon) > 0.001)) {
        lat = gLat;
        lon = gLon;
      }
      if (geoScheme[3]) {
        const qp = new URLSearchParams(geoScheme[3]);
        const qVal = qp.get('q') || '';
        const parenM = qVal.match(/\(([^)]+)\)/);
        if (parenM) name = cleanMapsSegmentText(parenM[1]);
        const qCoords = qVal.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
        if (qCoords) {
          lat = Number(qCoords[1]);
          lon = Number(qCoords[2]);
        } else if (!name && qVal) {
          name = cleanMapsSegmentText(qVal);
        }
      }
    }

    // Google Maps !3d<lat>!4d<lon> (exact pin coords, higher priority than @viewport!)
    if (lat === null && urlToParse) {
      const m34 = urlToParse.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
      if (m34) {
        lat = Number(m34[1]);
        lon = Number(m34[2]);
      }
    }
    // Google Maps /place/<Name>/
    if (urlToParse) {
      const placeM = urlToParse.match(/\/maps\/place\/([^/@?#]+)/i);
      if (placeM) {
        const cleaned = cleanMapsSegmentText(placeM[1]);
        if (cleaned && !parseLatLonPair(cleaned)) name = name || cleaned;
      }
    }
    // Query params q / query / ll / destination
    if (lat === null && urlToParse && /^https?:\/\//i.test(urlToParse)) {
      try {
        const u = new URL(urlToParse);
        const qCand = u.searchParams.get('q') || u.searchParams.get('query') || u.searchParams.get('ll') || u.searchParams.get('destination') || '';
        const pair = parseLatLonPair(qCand);
        if (pair) {
          lat = pair.lat;
          lon = pair.lon;
        } else if (qCand && !name) {
          name = cleanMapsSegmentText(qCand);
        }
      } catch (_) {}
    }
    // @lat,lon fallback
    if (lat === null) {
      const direct = parseDirectCoordsOrGoogleUrl(urlToParse) || parseDirectCoordsOrGoogleUrl(rawText);
      if (direct) {
        lat = direct.lat;
        lon = direct.lon;
      }
    }

    // Extract clean name / address from shared text & page metadata
    const cleanedPageTitle = pageTitle.replace(/\s*[-·|]\s*Google\s*Maps.*$/i, '').trim();
    const textLines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !/^https?:\/\//i.test(l) && !/^geo:/i.test(l));
    if (!name) {
      name = subject || cleanedPageTitle || textLines[0] || '';
    }
    if (textLines.length >= 2) {
      address = textLines.slice(1).join(' · ');
    } else if (pageDesc && pageDesc !== name) {
      address = pageDesc;
    }

    // If still no coords, geocode the name/text
    if ((lat === null || lon === null) && (name || textLines[0])) {
      const qGeo = [name, address].filter(Boolean).join(', ');
      const hits = await searchPlace(qGeo || textLines[0]).catch(() => []);
      if (hits && hits[0]) {
        lat = hits[0].lat;
        lon = hits[0].lon;
        if (!name) name = hits[0].name;
        if (!address) address = hits[0].fullName || '';
      }
    }

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return null;
    }
    return {
      kind: 'point',
      lat,
      lon,
      name: name || `Ubicación (${lat.toFixed(5)}, ${lon.toFixed(5)})`,
      address,
      description: [address, pageDesc && pageDesc !== address ? pageDesc : ''].filter(Boolean).join('\n'),
      googleMapsUrl: /^https?:\/\//i.test(urlToParse) ? urlToParse : `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lon.toFixed(6)}`,
      imageUrl: pageImage || ''
    };
  }

  async function enrichSharedPointWithOsmAndWiki(lat, lon, hintName = '') {
    const out = { description: '', photo: '', wikiUrl: '', website: '', openingHours: '', category: '' };
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) return out;
    const tasks = [
      fetchWikipediaGeosearch(lat, lon, 0.25, 'es').catch(() => []),
      (async () => {
        const ql = `[out:json][timeout:8];(node(around:90,${Number(lat).toFixed(6)},${Number(lon).toFixed(6)})["name"];way(around:90,${Number(lat).toFixed(6)},${Number(lon).toFixed(6)})["name"];);out center tags 8;`;
        const json = await queryOverpass(ql, null, 1, 8000);
        return (json && Array.isArray(json.elements)) ? json.elements : [];
      })().catch(() => [])
    ];
    const [wikiRes, osmEls] = await Promise.all(tasks);
    const normHint = String(hintName || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    if (Array.isArray(osmEls) && osmEls.length > 0) {
      let best = osmEls[0];
      if (normHint) {
        const hit = osmEls.find((el) => {
          const n = String((el.tags && el.tags.name) || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          return n && (n.includes(normHint) || normHint.includes(n));
        });
        if (hit) best = hit;
      }
      const tags = (best && best.tags) || {};
      const cls = classifyOsmPoi(tags);
      if (cls && cls.category) out.category = cls.category;
      if (tags.opening_hours) out.openingHours = formatOpeningHoursEs(tags.opening_hours);
      if (tags.website || tags['contact:website']) out.website = tags.website || tags['contact:website'];
      if (tags.description) out.description = tags.description;
    }

    if (Array.isArray(wikiRes) && wikiRes.length > 0) {
      let bestW = wikiRes[0];
      if (normHint) {
        const hit = wikiRes.find((w) => {
          const n = String(w.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          return n && (n.includes(normHint) || normHint.includes(n));
        });
        if (hit) bestW = hit;
      }
      if (bestW) {
        if (bestW.description && (!out.description || bestW.description.length > out.description.length)) {
          out.description = bestW.description;
        }
        if (bestW.photo) out.photo = bestW.photo;
        if (bestW.wikiUrl) out.wikiUrl = bestW.wikiUrl;
        if (!out.category && bestW.category) out.category = bestW.category;
      }
    }
    return out;
  }

  /**
   * Enrich a downloaded public route with the exact same catalog sections & open sources
   * used in the original geoData catalog releases:
   *  - Wikipedia ES geosearch along the route corridor (extracts, wikiUrls, Wikimedia thumbnails)
   *  - OSM Overpass POIs along the route corridor (viewpoints, castles, springs, peaks, shrines, huts...)
   *  - Wikimedia Commons nearby geolocated photos (for POIs & representative route photo card)
   *  - Track key landmarks (Inicio y acceso, Cota máxima) + POI Guide comment + Wikimedia Photos comment
   */
  async function enrichPublicRouteCatalogData(routeObj, opts = {}) {
    const track = Array.isArray(routeObj && routeObj.track) ? routeObj.track : [];
    if (track.length < 2) {
      return { description: (routeObj && routeObj.description) || '', tips: (routeObj && routeObj.tips) || '', pois: [], comments: [] };
    }

    const maxPois = Math.max(4, Math.min(12, Number(opts.maxPois) || 8));
    const startPt = track[0];
    const midPt = track[Math.floor(track.length / 2)] || startPt;
    const endPt = track[track.length - 1] || startPt;

    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    let maxElePt = startPt;
    let minEle = Infinity, maxEle = -Infinity;
    for (let i = 0; i < track.length; i++) {
      const p = track[i];
      if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
      if (Number.isFinite(p.ele)) {
        if (p.ele < minEle) minEle = p.ele;
        if (p.ele > maxEle) { maxEle = p.ele; maxElePt = p; }
      }
    }
    const centerLat = (minLat + maxLat) / 2;
    const centerLon = (minLon + maxLon) / 2;
    const bboxSpanKm = global.GPXEngine.haversineMeters(minLat, minLon, maxLat, maxLon) / 1000;
    const searchRadKm = Math.min(8, Math.max(1.2, bboxSpanKm * 0.65));
    const osmCorridorKm = Math.min(1.2, Math.max(0.45, Number(opts.corridorKm) || 0.75));
    const wikiCorridorKm = Math.min(2.2, Math.max(1.0, osmCorridorKm * 1.8));

    // Bounding box padded by ~0.7 km for fast single Overpass corridor query
    const padLat = Math.max(0.006, osmCorridorKm / 111.32);
    const padLon = padLat / Math.max(0.25, Math.cos((centerLat * Math.PI) / 180));
    const sB = (minLat - padLat).toFixed(5);
    const wB = (minLon - padLon).toFixed(5);
    const nB = (maxLat + padLat).toFixed(5);
    const eB = (maxLon + padLon).toFixed(5);
    const ql = `[out:json][timeout:10];(
      node["tourism"~"^(viewpoint|attraction|museum|artwork|picnic_site|alpine_hut|wilderness_hut|information)$"]["name"](${sB},${wB},${nB},${eB});
      node["historic"~"^(castle|monument|ruins|archaeological_site|tower|memorial|bridge|wayside_shrine|fort|aqueduct)$"]["name"](${sB},${wB},${nB},${eB});
      node["natural"~"^(peak|spring|cave_entrance|waterfall|beach|saddle|cliff|volcano)$"]["name"](${sB},${wB},${nB},${eB});
      node["amenity"~"^(drinking_water|fountain|shelter|place_of_worship)$"]["name"](${sB},${wB},${nB},${eB});
      way["historic"~"^(castle|ruins|archaeological_site|monument)$"]["name"](${sB},${wB},${nB},${eB});
      way["tourism"~"^(viewpoint|attraction|museum)$"]["name"](${sB},${wB},${nB},${eB});
    );out center 45;`;

    // Query Wikipedia ES (start + midpoint if far apart), Wikimedia Commons, and OSM Overpass in parallel
    const startToMidKm = global.GPXEngine.haversineMeters(startPt.lat, startPt.lon, midPt.lat, midPt.lon) / 1000;
    const wikiTasks = [fetchWikipediaGeosearch(midPt.lat, midPt.lon, searchRadKm, 'es').catch(() => [])];
    if (startToMidKm > 2.0) {
      wikiTasks.push(fetchWikipediaGeosearch(startPt.lat, startPt.lon, Math.min(4, searchRadKm), 'es').catch(() => []));
    }

    const [wikiArrays, commonsPhotos, osmResp] = await Promise.all([
      Promise.all(wikiTasks),
      fetchCommonsNearbyPhotos(centerLat, centerLon, Math.min(5, searchRadKm)).catch(() => []),
      queryOverpass(ql, null, 1, 9000).catch(() => null)
    ]);

    const normName = (s) =>
      String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const rawCandidates = [];

    // 1. Wikipedia ES candidates along corridor
    const seenWikiTitle = new Set();
    for (const arr of wikiArrays) {
      for (const w of (Array.isArray(arr) ? arr : [])) {
        if (!w || !w.name) continue;
        const nk = normName(w.name);
        if (!nk || seenWikiTitle.has(nk)) continue;
        const distKm = minDistanceToRouteKm(routeObj, w.lat, w.lon);
        if (distKm > wikiCorridorKm) continue;
        seenWikiTitle.add(nk);
        rawCandidates.push({
          name: w.name,
          category: w.category || 'historia',
          lat: w.lat,
          lon: w.lon,
          description: w.description || 'Punto de interés documentado en Wikipedia.',
          author: 'Wikipedia ES',
          wikiUrl: w.wikiUrl || '',
          photo: w.photo || null,
          distKm,
          score: (w.photo ? 30 : 0) + (w.description && w.description.length > 60 ? 18 : 6) + Math.max(0, 20 - distKm * 10)
        });
      }
    }

    // 2. OSM Overpass candidates along corridor
    const osmElements = (osmResp && Array.isArray(osmResp.elements)) ? osmResp.elements : [];
    for (const el of osmElements) {
      const tags = el && el.tags;
      if (!tags || !tags.name) continue;
      const lat = el.type === 'node' ? el.lat : el.center && el.center.lat;
      const lon = el.type === 'node' ? el.lon : el.center && el.center.lon;
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const distKm = minDistanceToRouteKm(routeObj, lat, lon);
      if (distKm > osmCorridorKm) continue;
      const cls = classifyOsmPoi(tags);
      if (!cls) continue;
      const descBits = [];
      if (tags.description) descBits.push(tags.description);
      else if (cls.subType) descBits.push(`${cls.subType} junto al trazado (OpenStreetMap).`);
      if (tags.ele) descBits.push(`Altitud: ${tags.ele} m.`);
      if (tags.opening_hours) descBits.push(`Horario: ${formatOpeningHoursEs(tags.opening_hours)}.`);
      rawCandidates.push({
        name: String(tags.name).trim(),
        category: cls.category || 'naturaleza',
        lat: Number(lat.toFixed(6)),
        lon: Number(lon.toFixed(6)),
        description: descBits.join(' ') || 'Punto de interés en ruta (OpenStreetMap).',
        author: 'OpenStreetMap',
        wikiUrl: tags.wikipedia ? `https://es.wikipedia.org/wiki/${encodeURIComponent(String(tags.wikipedia).replace(/^[a-z]{2}:/, ''))}` : '',
        photo: null,
        distKm,
        score: (tags.description ? 16 : 8) + (tags.wikipedia ? 14 : 0) + Math.max(0, 22 - distKm * 20)
      });
    }

    // 3. Attach nearby Wikimedia Commons photos (< 350 m) to POIs without a photo
    const validCommons = Array.isArray(commonsPhotos) ? commonsPhotos : [];
    for (const cand of rawCandidates) {
      if (cand.photo) continue;
      let bestPhoto = null;
      let bestM = 350;
      for (const cp of validCommons) {
        const m = global.GPXEngine.haversineMeters(cand.lat, cand.lon, cp.lat, cp.lon);
        if (m < bestM) {
          bestM = m;
          bestPhoto = cp.url;
        }
      }
      if (bestPhoto) {
        cand.photo = bestPhoto;
        cand.score += 14;
      }
    }

    // 4. Sort & deduplicate (by normalized name or < 80 m proximity)
    rawCandidates.sort((a, b) => (b.score || 0) - (a.score || 0));
    const selectedPois = [];
    const routePrefix = String(routeObj.id || 'pub').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 28);
    for (const c of rawCandidates) {
      if (selectedPois.length >= maxPois) break;
      const nk = normName(c.name);
      const dup = selectedPois.some((ex) => {
        if (normName(ex.name) === nk) return true;
        return global.GPXEngine.haversineMeters(ex.lat, ex.lon, c.lat, c.lon) < 80;
      });
      if (dup) continue;
      selectedPois.push({
        id: `poi-${routePrefix}-${selectedPois.length + 1}`,
        name: c.name,
        category: c.category,
        lat: c.lat,
        lon: c.lon,
        description: c.description,
        author: c.author,
        ...(c.wikiUrl ? { wikiUrl: c.wikiUrl } : {}),
        ...(c.photo ? { photo: c.photo } : {}),
        comments: []
      });
    }

    // 5. Guarantee classic catalog landmarks (Inicio y acceso + Cota máxima if notable elevation)
    const distKmVal = Number(routeObj.distanceKm) || (routeObj.analyzed && routeObj.analyzed.stats && routeObj.analyzed.stats.distanceKm) || 0;
    const ascentMVal = (routeObj.analyzed && routeObj.analyzed.stats && routeObj.analyzed.stats.ascentM) || Number(routeObj.ascent) || 0;
    const hasStartPoi = selectedPois.some((p) => global.GPXEngine.haversineMeters(p.lat, p.lon, startPt.lat, startPt.lon) < 160);
    if (!hasStartPoi) {
      const eleSpan = Number.isFinite(minEle) && Number.isFinite(maxEle) && maxEle > minEle
        ? `${Math.round(minEle)}–${Math.round(maxEle)} m de altitud, `
        : '';
      selectedPois.push({
        id: `poi-${routePrefix}-start`,
        name: `Inicio y acceso · ${String(routeObj.name || 'Ruta').slice(0, 40)}`,
        category: 'fuente',
        lat: Number(startPt.lat.toFixed(6)),
        lon: Number(startPt.lon.toFixed(6)),
        description: `Punto de partida del trazado (${eleSpan}${distKmVal.toFixed(1)} km totales). Zona de referencia para iniciar el recorrido GPS.`,
        author: 'geoData',
        comments: []
      });
    }
    if (Number.isFinite(maxEle) && ascentMVal >= 60 && maxElePt && maxElePt !== startPt) {
      const hasPeakPoi = selectedPois.some((p) => global.GPXEngine.haversineMeters(p.lat, p.lon, maxElePt.lat, maxElePt.lon) < 220);
      if (!hasPeakPoi) {
        selectedPois.push({
          id: `poi-${routePrefix}-peak`,
          name: `Cota máxima y panorámica (${Math.round(maxEle)} m)`,
          category: 'mirador',
          lat: Number(maxElePt.lat.toFixed(6)),
          lon: Number(maxElePt.lon.toFixed(6)),
          description: `Punto más elevado del recorrido a ${Math.round(maxEle)} m sobre el nivel del mar (+${Math.round(ascentMVal)} m de desnivel acumulado).`,
          author: 'geoData',
          comments: []
        });
      }
    }

    // 6. Representative Wikimedia photos & Wikipedia links (same format as GeoDataRouteMeta!)
    const repPhotos = [];
    const repLinks = [];
    const repNames = [];
    const seenPhotoUrl = new Set();
    const seenLinkUrl = new Set();

    for (const p of selectedPois) {
      if (p.photo && !seenPhotoUrl.has(p.photo) && repPhotos.length < 4) {
        seenPhotoUrl.add(p.photo);
        repPhotos.push(p.photo);
        repNames.push(p.name);
      }
      if (p.wikiUrl && !seenLinkUrl.has(p.wikiUrl) && repLinks.length < 4) {
        seenLinkUrl.add(p.wikiUrl);
        repLinks.push({ label: `Wikipedia: ${p.name}`, url: p.wikiUrl });
      }
    }
    if (repPhotos.length < 3) {
      for (const cp of validCommons) {
        if (repPhotos.length >= 4) break;
        if (seenPhotoUrl.has(cp.url)) continue;
        if (minDistanceToRouteKm(routeObj, cp.lat, cp.lon) > Math.max(1.5, wikiCorridorKm)) continue;
        seenPhotoUrl.add(cp.url);
        repPhotos.push(cp.url);
        if (cp.title && repNames.length < 3) {
          repNames.push(cp.title.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').slice(0, 48));
        }
      }
    }

    // 7. Rich description & tips (combining OSM metadata + top Wikipedia landmark context)
    const baseDesc = String(routeObj.description || '').trim();
    const isGenericDesc = !baseDesc || /^ruta pública|^ruta (de )?senderismo|^ruta (de )?ciclismo|openstreetmap/i.test(baseDesc);
    const descParts = [];
    if (baseDesc && !isGenericDesc) descParts.push(baseDesc);
    const topWiki = selectedPois.find((p) => p.author === 'Wikipedia ES' && p.description && p.description.length > 45);
    if (topWiki && (!baseDesc || isGenericDesc || baseDesc.length < 120)) {
      descParts.push(`Entorno destacado (${topWiki.name}): ${topWiki.description}`);
    }
    if (descParts.length === 0) {
      descParts.push(baseDesc || `Recorrido de ${distKmVal.toFixed(1)} km descargado desde OpenStreetMap / Waymarked Trails.`);
    }
    const finalDescription = descParts.join(' ');

    const tipParts = [];
    if (routeObj.symbol) tipParts.push(`Señalización: ${routeObj.symbol}.`);
    if (routeObj.surface) tipParts.push(`Firme: ${routeObj.surface}.`);
    tipParts.push(`Recorrido de ${distKmVal.toFixed(1)} km${ascentMVal > 0 ? ` y +${Math.round(ascentMVal)} m de desnivel` : ''} con elevaciones DEM Open-Meteo y ${selectedPois.length} puntos de interés documentados.`);
    const finalTips = tipParts.join(' ');

    // 8. Structured catalog comments (POI Guide + Representative Wikimedia Photos card)
    const todayStr = new Date().toISOString().slice(0, 10);
    const extraComments = [];
    if (selectedPois.length > 0) {
      const bullets = selectedPois
        .slice(0, 8)
        .map((p) => {
          const d = String(p.description || '').trim();
          const shortD = d.length > 125 ? d.slice(0, 122) + '…' : d;
          return `• ${p.name}${shortD ? ` — ${shortD}` : ''}`;
        })
        .join('\n');
      extraComments.push({
        id: `poi-guide-${routePrefix}`,
        author: 'Guía de Puntos de Interés · geoData',
        date: todayStr,
        text: `Puntos de interés clave en esta ruta (${selectedPois.length} hitos señalizados en el mapa):\n${bullets}`
      });
    }
    if (repPhotos.length > 0) {
      extraComments.push({
        id: `meta-photo-${routePrefix}`,
        author: 'Fotos de referencia · Wikimedia Commons',
        tag: 'Fotos representativas',
        text: repNames.length ? `${repNames.slice(0, 3).join(' · ')} (Wikimedia Commons)` : 'Imágenes representativas de la zona (Wikimedia Commons).',
        photo: repPhotos[0],
        photos: repPhotos,
        links: repLinks,
        isDecorative: true,
        date: 'Wikimedia'
      });
    }

    return {
      description: finalDescription,
      tips: finalTips,
      pois: selectedPois,
      comments: extraComments,
      decorativePhotos: repPhotos
    };
  }

  global.GeoServices = {
    SIGHT_GROUP_META,
    searchPlace,
    buildGoogleMapsSearchUrl,
    minDistanceToRouteKm,
    findLocalRoutesBetween,
    enrichTrackElevation,
    enrichPublicRouteCatalogData,
    searchPublicRoutes,
    searchPublicRoutesBetween,
    getExternalLibraryLinks,
    buildOsmRoute,
    buildOsmRoutesMulti,
    buildMultiWaypointRoutes,
    parseSharedGeoOrMapsPayload,
    enrichSharedPointWithOsmAndWiki,
    discoverNearbySightseeingPois,
    optimizeWaypointOrder,
    buildOptimizedWalkingTour
  };
})(window);

