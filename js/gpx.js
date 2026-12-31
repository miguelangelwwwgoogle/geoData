/* ==========================================================================
   GPX Parser, Generator, GPS Telemetry Math & Compact URL Sharing Engine
   Works 100% client-side on GitHub Pages (zero backend required)
   ========================================================================== */

(function (global) {
  'use strict';

  const EARTH_RADIUS_M = 6371000;

  function toRad(deg) {
    return (deg * Math.PI) / 180;
  }

  /** Haversine distance between two WGS84 points in meters */
  function haversineMeters(lat1, lon1, lat2, lon2) {
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  /**
   * Enrich raw track points [{lat, lon, ele, time?, speed?}] into complete
   * telemetry series with cumulative distance, smoothed elevation, grade %,
   * speed km/h, and route-wide KPIs.
   */
  function analyzeTrack(rawPoints, activity = 'senderismo') {
    if (!rawPoints || rawPoints.length === 0) {
      return {
        points: [],
        stats: {
          distanceKm: 0,
          ascentM: 0,
          descentM: 0,
          minEle: 0,
          maxEle: 0,
          avgSpeedKmh: 0,
          maxSpeedKmh: 0,
          durationMin: 0,
          hasTimestamps: false
        }
      };
    }

    const baseSpeed = activity === 'otros' ? 55 : activity === 'bici' ? 16.5 : activity === 'correr' ? 9.8 : 4.6;
    const n = rawPoints.length;

    // 1. Copy & normalize points
    const pts = rawPoints.map((p, idx) => ({
      idx,
      lat: Number(p.lat),
      lon: Number(p.lon),
      ele: Number.isFinite(Number(p.ele)) ? Number(p.ele) : 0,
      time: p.time ? new Date(p.time).getTime() : null,
      rawSpeed: Number.isFinite(Number(p.speed)) ? Number(p.speed) : null,
      hr: Number.isFinite(Number(p.hr)) && Number(p.hr) > 25 ? Math.round(Number(p.hr)) : null,
      cad: Number.isFinite(Number(p.cad)) && Number(p.cad) >= 0 ? Math.round(Number(p.cad)) : null,
      distKm: 0,
      grade: 0,
      speedKmh: 0,
      remAscentM: 0,
      remDescentM: 0
    }));

    // 2. Smooth elevation gently (3-point weighted moving average) for grade/gain accuracy
    const smoothEle = pts.map((p, i) => {
      if (i === 0 || i === n - 1) return p.ele;
      return (pts[i - 1].ele + 2 * p.ele + pts[i + 1].ele) / 4;
    });

    let totalDistM = 0;
    let ascentM = 0;
    let descentM = 0;
    let refEle = smoothEle[0];
    let minEle = pts[0].ele;
    let maxEle = pts[0].ele;
    let hasTimestamps = true;

    for (let i = 0; i < n; i++) {
      if (!pts[i].time || Number.isNaN(pts[i].time)) {
        hasTimestamps = false;
      } else if (i > 0 && hasTimestamps && pts[i].time < pts[i - 1].time) {
        hasTimestamps = false;
      }
      if (pts[i].ele < minEle) minEle = pts[i].ele;
      if (pts[i].ele > maxEle) maxEle = pts[i].ele;

      if (i > 0) {
        const segM = haversineMeters(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
        totalDistM += segM;
        pts[i].distKm = totalDistM / 1000;

        const dEle = smoothEle[i] - smoothEle[i - 1];
        const grade = segM > 4 ? Math.max(-25, Math.min(25, (dEle / segM) * 100)) : 0;
        pts[i].grade = grade;

        // Elevation gain/loss with 1.2m deadband hysteresis
        const diffFromRef = smoothEle[i] - refEle;
        if (diffFromRef >= 1.2) {
          ascentM += diffFromRef;
          refEle = smoothEle[i];
        } else if (diffFromRef <= -1.2) {
          descentM += Math.abs(diffFromRef);
          refEle = smoothEle[i];
        }
      }
    }
    if (n > 1 && hasTimestamps && pts[n - 1].time <= pts[0].time) {
      hasTimestamps = false;
    }

    // 3. Compute speed per point (use explicit speed, timestamps, or Tobler/cycling slope estimate)
    for (let i = 0; i < n; i++) {
      if (pts[i].rawSpeed !== null && pts[i].rawSpeed > 0) {
        pts[i].speedKmh = pts[i].rawSpeed;
      } else if (hasTimestamps && i > 0) {
        const dtSec = (pts[i].time - pts[i - 1].time) / 1000;
        const segM = (pts[i].distKm - pts[i - 1].distKm) * 1000;
        if (dtSec > 0.5 && segM > 0) {
          const kmh = (segM / dtSec) * 3.6;
          const maxSpeedCap = activity === 'otros' ? 180 : activity === 'bici' ? 85 : activity === 'correr' ? 32 : 20;
          pts[i].speedKmh = Math.min(maxSpeedCap, Math.max(0.8, kmh));
        } else {
          pts[i].speedKmh = pts[i - 1].speedKmh || baseSpeed;
        }
      } else {
        // Realistic slope-adjusted speed model
        const g = pts[i].grade / 100;
        const slopeFactor = activity === 'bici'
          ? Math.max(0.45, Math.min(1.45, 1 - g * 4.5))
          : activity === 'correr'
            ? Math.max(0.55, Math.min(1.18, Math.exp(-2.8 * Math.abs(g + 0.02))))
            : Math.max(0.55, Math.min(1.22, Math.exp(-3.0 * Math.abs(g + 0.03))));
        const subtleVar = 1 + 0.06 * Math.sin(i * 0.45);
        pts[i].speedKmh = Math.max(2.0, baseSpeed * slopeFactor * subtleVar);
      }
    }
    if (n > 1 && pts[0].speedKmh === 0) pts[0].speedKmh = pts[1].speedKmh;

    // Gentle speed smoothing
    const smoothSpeed = pts.map((p, i) => {
      if (i === 0 || i === n - 1) return p.speedKmh;
      return (pts[i - 1].speedKmh + 2 * p.speedKmh + pts[i + 1].speedKmh) / 4;
    });

    let sumSpeed = 0;
    let maxSpeed = 0;
    for (let i = 0; i < n; i++) {
      pts[i].speedKmh = Number(smoothSpeed[i].toFixed(1));
      sumSpeed += pts[i].speedKmh;
      if (pts[i].speedKmh > maxSpeed) maxSpeed = pts[i].speedKmh;
    }

    // 4. Precompute remaining ascent/descent from each index to end ("alturas que quedan")
    let remUp = 0;
    let remDown = 0;
    let tailRef = smoothEle[n - 1];
    pts[n - 1].remAscentM = 0;
    pts[n - 1].remDescentM = 0;
    for (let i = n - 2; i >= 0; i--) {
      const diff = tailRef - smoothEle[i]; // positive means going up toward end
      if (diff >= 1.2) {
        remUp += diff;
        tailRef = smoothEle[i];
      } else if (diff <= -1.2) {
        remDown += Math.abs(diff);
        tailRef = smoothEle[i];
      }
      pts[i].remAscentM = Math.round(remUp);
      pts[i].remDescentM = Math.round(remDown);
    }

    const distanceKm = totalDistM / 1000;
    let avgSpeedKmh = sumSpeed / n;
    let durationMin = avgSpeedKmh > 0 ? (distanceKm / avgSpeedKmh) * 60 : 0;

    if (hasTimestamps && n > 1 && pts[n - 1].time > pts[0].time) {
      durationMin = (pts[n - 1].time - pts[0].time) / 60000;
      if (durationMin > 0) {
        avgSpeedKmh = distanceKm / (durationMin / 60);
      }
    }

    const hrVals = pts.map((p) => p.hr).filter((v) => Number.isFinite(v));
    const hasHr = hrVals.length > 0;
    const avgHr = hasHr ? Math.round(hrVals.reduce((s, v) => s + v, 0) / hrVals.length) : null;
    const maxHr = hasHr ? Math.max(...hrVals) : null;
    const minHr = hasHr ? Math.min(...hrVals) : null;

    return {
      points: pts,
      stats: {
        distanceKm: Number(distanceKm.toFixed(2)),
        ascentM: Math.round(ascentM),
        descentM: Math.round(descentM),
        minEle: Math.round(minEle),
        maxEle: Math.round(maxEle),
        avgSpeedKmh: Number(avgSpeedKmh.toFixed(1)),
        maxSpeedKmh: Number(maxSpeed.toFixed(1)),
        durationMin: Math.round(durationMin),
        hasTimestamps,
        hasHr,
        avgHr,
        maxHr,
        minHr
      }
    };
  }

  /**
   * Project any GPS coordinate (lat, lon) onto the nearest point on a track
   * and calculate remaining distance, remaining elevation gain/loss, and next POI.
   */
  function computeFollowProgress(analyzed, pois, lat, lon, minIndex = 0, opts = {}) {
    const pts = analyzed.points;
    if (!pts || pts.length === 0) return null;

    const minIdx = Math.max(0, Math.min(pts.length - 1, Math.floor(Number(minIndex) || 0)));
    const dists = new Float32Array(pts.length - minIdx);
    let bestIdx = minIdx;
    let minDistM = Infinity;
    for (let i = minIdx; i < pts.length; i++) {
      const d = haversineMeters(lat, lon, pts[i].lat, pts[i].lon);
      dists[i - minIdx] = d;
      if (d < minDistM) {
        minDistM = d;
        bestIdx = i;
      }
    }

    const moveBearing = opts && Number.isFinite(Number(opts.moveBearingDeg)) ? Number(opts.moveBearingDeg) : null;
    const prevIdx = opts && Number.isFinite(Number(opts.prevIndex)) ? Math.floor(Number(opts.prevIndex)) : null;
    if (moveBearing !== null && pts.length > 1) {
      const candTol = Math.max(60, minDistM * 0.3);
      let bestScore = Infinity;
      let scoredIdx = bestIdx;
      for (let i = minIdx; i < pts.length; i++) {
        const d = dists[i - minIdx];
        if (d > minDistM + candTol) continue;
        const j0 = Math.max(minIdx, i - 1);
        const j1 = Math.min(pts.length - 1, i + 1);
        let score = d;
        if (j1 > j0) {
          const segBearing = computeBearingDeg(pts[j0].lat, pts[j0].lon, pts[j1].lat, pts[j1].lon);
          let diff = Math.abs(((moveBearing - segBearing) % 360 + 540) % 360 - 180);
          if (diff > 105) score += 120;
          else if (diff > 75) score += 35;
        }
        // Slight preference for forward continuity when two overlapping tracks tie
        if (prevIdx !== null && i < prevIdx - 2) {
          score += 18;
        }
        if (score < bestScore) {
          bestScore = score;
          scoredIdx = i;
        }
      }
      bestIdx = scoredIdx;
      minDistM = dists[bestIdx - minIdx];
    }

    const currentPt = pts[bestIdx];
    const totalKm = analyzed.stats.distanceKm || 0.01;
    const completedKm = currentPt.distKm;
    const remainingKm = Math.max(0, totalKm - completedKm);
    const progressPct = Math.min(100, Math.max(0, (completedKm / totalKm) * 100));

    // Highest elevation still remaining ahead
    let remMaxEle = currentPt.ele;
    for (let i = bestIdx; i < pts.length; i++) {
      if (pts[i].ele > remMaxEle) remMaxEle = pts[i].ele;
    }

    // Find next POI ahead along track (from minIdx onward so backtrack return POIs resolve ahead)
    let nextPoi = null;
    if (pois && pois.length > 0) {
      let bestPoiDelta = Infinity;
      for (const poi of pois) {
        if (!poi || !Number.isFinite(Number(poi.lat)) || !Number.isFinite(Number(poi.lon))) continue;
        const poiIdx = findNearestTrackIndex(pts, Number(poi.lat), Number(poi.lon), minIdx);
        const poiKm = pts[poiIdx].distKm;
        const deltaKm = poiKm - completedKm;
        if (deltaKm >= -0.05 && deltaKm < bestPoiDelta) {
          bestPoiDelta = deltaKm;
          let remAscToPoi = 0;
          if (poiIdx > bestIdx) {
            let refE = Number(pts[bestIdx].ele) || 0;
            for (let k = bestIdx + 1; k <= poiIdx; k++) {
              const e = Number(pts[k].ele) || 0;
              if (e - refE >= 1.2) {
                remAscToPoi += e - refE;
                refE = e;
              } else if (refE - e >= 1.2) {
                refE = e;
              }
            }
          }
          nextPoi = {
            poi,
            poiIdx,
            distanceKm: Math.max(0, deltaKm),
            trackDistKm: poiKm,
            remAscentM: Math.round(remAscToPoi)
          };
        }
      }
    }

    return {
      index: bestIdx,
      point: currentPt,
      offTrackMeters: Math.round(minDistM),
      isOffTrack: minDistM > 65,
      completedKm: Number(completedKm.toFixed(2)),
      remainingKm: Number(remainingKm.toFixed(2)),
      progressPct: Math.round(progressPct),
      currentEle: Math.round(currentPt.ele),
      remainingAscentM: currentPt.remAscentM,
      remainingDescentM: currentPt.remDescentM,
      remainingMaxEle: Math.round(remMaxEle),
      nextPoi
    };
  }

  function findNearestTrackIndex(pts, lat, lon, minIndex = 0) {
    if (!pts || pts.length === 0) return 0;
    const minIdx = Math.max(0, Math.min(pts.length - 1, Math.floor(Number(minIndex) || 0)));
    let best = minIdx;
    let minD = Infinity;
    for (let i = minIdx; i < pts.length; i++) {
      const d = haversineMeters(lat, lon, pts[i].lat, pts[i].lon);
      if (d < minD) {
        minD = d;
        best = i;
      }
    }
    return best;
  }

  /**
   * Parse standard GPX 1.0 / 1.1 XML string into our route object format.
   */
  function parseGPX(xmlText, fallbackName = 'Ruta GPX Importada') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const parseErr = doc.querySelector('parsererror');
    if (parseErr) {
      throw new Error('El archivo GPX no contiene XML válido.');
    }

    const nameEl =
      doc.querySelector('trk > name') ||
      doc.querySelector('rte > name') ||
      doc.querySelector('metadata > name');
    const descEl =
      doc.querySelector('trk > desc') ||
      doc.querySelector('metadata > desc');

    const name = (nameEl && nameEl.textContent.trim()) || fallbackName.replace(/\.gpx$/i, '');
    const description =
      (descEl && descEl.textContent.trim()) ||
      'Ruta importada desde archivo GPX local. Puedes seguirla con GPS, analizar su perfil y añadir puntos de interés o comentarios.';

    // Collect track points or route points
    let rawEls = Array.from(doc.querySelectorAll('trkpt'));
    if (rawEls.length === 0) {
      rawEls = Array.from(doc.querySelectorAll('rtept'));
    }
    if (rawEls.length < 2) {
      throw new Error('El archivo GPX no contiene suficientes puntos de trazado (<trkpt> o <rtept>).');
    }

    // Downsample very dense GPX tracks (> 1500 pts) gently to keep rendering super crisp
    const step = rawEls.length > 1500 ? Math.ceil(rawEls.length / 1200) : 1;
    const track = [];
    for (let i = 0; i < rawEls.length; i += step) {
      const el = rawEls[i];
      const lat = parseFloat(el.getAttribute('lat'));
      const lon = parseFloat(el.getAttribute('lon'));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const eleNode = el.querySelector('ele');
      const timeNode = el.querySelector('time');
      const readExtNum = (ptEl, names) => {
        const ext = ptEl.querySelector('extensions');
        if (!ext) return null;
        const nodes = ext.getElementsByTagName('*');
        for (let k = 0; k < nodes.length; k++) {
          const ln = (nodes[k].localName || nodes[k].nodeName || '').toLowerCase().split(':').pop();
          if (names.includes(ln)) {
            const v = parseFloat(nodes[k].textContent);
            if (Number.isFinite(v)) return v;
          }
        }
        return null;
      };
      const hrVal = readExtNum(el, ['hr', 'heartrate', 'heart_rate']);
      const cadVal = readExtNum(el, ['cad', 'cadence']);
      track.push({
        lat,
        lon,
        ele: eleNode ? parseFloat(eleNode.textContent) || 0 : 0,
        time: timeNode ? timeNode.textContent.trim() : null,
        ...(Number.isFinite(hrVal) && hrVal > 25 && hrVal < 245 ? { hr: Math.round(hrVal) } : {}),
        ...(Number.isFinite(cadVal) && cadVal >= 0 ? { cad: Math.round(cadVal) } : {})
      });
    }
    // Always include final point
    const lastEl = rawEls[rawEls.length - 1];
    const lastLat = parseFloat(lastEl.getAttribute('lat'));
    const lastLon = parseFloat(lastEl.getAttribute('lon'));
    if (
      track.length > 0 &&
      (track[track.length - 1].lat !== lastLat || track[track.length - 1].lon !== lastLon)
    ) {
      const eleNode = lastEl.querySelector('ele');
      const timeNode = lastEl.querySelector('time');
      track.push({
        lat: lastLat,
        lon: lastLon,
        ele: eleNode ? parseFloat(eleNode.textContent) || 0 : 0,
        time: timeNode ? timeNode.textContent.trim() : null
      });
    }

    // Extract waypoints (<wpt>) as POIs
    const pois = Array.from(doc.querySelectorAll('wpt')).map((wpt, idx) => {
      const lat = parseFloat(wpt.getAttribute('lat'));
      const lon = parseFloat(wpt.getAttribute('lon'));
      const wName = wpt.querySelector('name')?.textContent.trim() || `Punto ${idx + 1}`;
      const wDesc = wpt.querySelector('desc')?.textContent.trim() || wpt.querySelector('cmt')?.textContent.trim() || 'Waypoint importado del GPX.';
      const wType = (wpt.querySelector('type')?.textContent.trim() || '').toLowerCase();
      return {
        id: 'wpt-' + Date.now() + '-' + idx,
        name: wName,
        category: inferPoiCategory(wType + ' ' + wName),
        lat,
        lon,
        description: wDesc,
        author: 'Importado GPX',
        comments: []
      };
    }).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));

    const analyzed = analyzeTrack(track, 'senderismo');
    const activity = analyzed.stats.avgSpeedKmh > 10.5 ? 'bici' : 'senderismo';
    const difficulty =
      analyzed.stats.distanceKm > 18 || analyzed.stats.ascentM > 350
        ? 'Alta'
        : analyzed.stats.distanceKm > 10 || analyzed.stats.ascentM > 140
          ? 'Media'
          : 'Baja';
    const health =
      global.HealthEngine && global.HealthEngine.computeHealthStats
        ? global.HealthEngine.computeHealthStats(track, analyzed.stats.hasHr ? { source: 'GPX (gpxtpx:hr)' } : null)
        : analyzed.stats.hasHr
          ? { avgHr: analyzed.stats.avgHr, maxHr: analyzed.stats.maxHr, minHr: analyzed.stats.minHr, source: 'GPX' }
          : null;

    return {
      id: 'gpx-' + Date.now().toString(36),
      name,
      zone: 'Mis Rutas',
      activity,
      difficulty,
      circular: haversineMeters(track[0].lat, track[0].lon, track[track.length - 1].lat, track[track.length - 1].lon) < 350,
      source: 'Archivo GPX local',
      description,
      tips: 'Revisa el perfil de elevación y la distancia restante en la pestaña GPS.',
      isUserRoute: true,
      track,
      ...(health ? { health } : {}),
      pois,
      comments: []
    };
  }

  function inferPoiCategory(text) {
    const t = String(text || '').toLowerCase();
    if (/museo|museum|galer[ií]a|teatro|exposic|centro cultural|centro de interpret|visitor_centre|arts_centre|gallery|artwork/.test(t)) return 'museos';
    if (/ave|flamenco|observat|laguna|p[aá]jaro|bird|ornitolog|bird_hide|humedal|marisma/.test(t)) return 'aves';
    if (/mirador|viewpoint|vista|faro|lighthouse|duna|panor|pico|peak|cumbre|cerro|acantilado|cliff/.test(t)) return 'mirador';
    if (/castillo|castle|palacio|palace|iglesia|church|ermita|capilla|convento|monaster|historia|historic|monumento|monument|ruina|ruins|santuario|arqueol|romano|torre|tower|muralla|fort|puerta|plaza|molino|patrimonio|heritage/.test(t)) return 'historia';
    if (/playa|beach|caleta|bah[ií]a|mar\b|costa|corral|puerto|marina|embarcadero|r[ií]o|desembocadura/.test(t)) return 'playa';
    if (/bar\b|bodega|winery|venta|gastro|restaurante|restaurant|caf[eé]|tapa|mes[oó]n|taberna|chiringuito|enoteca|mercado/.test(t)) return 'gastronomia';
    if (/fuente|fountain|agua|water|parking|aparcamiento|acceso|inicio|salida|aseo|toilet|picnic|merendero|camping|refugio|shelter|estaci[oó]n/.test(t)) return 'fuente';
    return 'naturaleza';
  }

  function escapeXml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  /**
   * Generate standard GPX 1.1 XML string from a route (track + POIs).
   */
  function generateGPX(route) {
    const now = new Date().toISOString();
    const analyzed = analyzeTrack(route.track, route.activity);
    let syntheticTime = Date.now() - (analyzed.stats.durationMin || 60) * 60000;

    const wpts = (route.pois || [])
      .map((poi) => {
        return `  <wpt lat="${poi.lat.toFixed(6)}" lon="${poi.lon.toFixed(6)}">
    <name>${escapeXml(poi.name)}</name>
    <desc>${escapeXml(poi.description)}</desc>
    <type>${escapeXml(poi.category || 'naturaleza')}</type>
  </wpt>`;
      })
      .join('\n');

    const trkpts = analyzed.points
      .map((pt, i) => {
        let iso;
        if (pt.time) {
          iso = new Date(pt.time).toISOString();
        } else {
          if (i > 0) {
            const dKm = pt.distKm - analyzed.points[i - 1].distKm;
            const speed = Math.max(2, pt.speedKmh || 5);
            syntheticTime += Math.round((dKm / speed) * 3600000);
          }
          iso = new Date(syntheticTime).toISOString();
        }
        let extXml = '';
        if (Number.isFinite(pt.hr) || Number.isFinite(pt.cad)) {
          const hrTag = Number.isFinite(pt.hr) ? `<gpxtpx:hr>${Math.round(pt.hr)}</gpxtpx:hr>` : '';
          const cadTag = Number.isFinite(pt.cad) ? `<gpxtpx:cad>${Math.round(pt.cad)}</gpxtpx:cad>` : '';
          extXml = `<extensions><gpxtpx:TrackPointExtension>${hrTag}${cadTag}</gpxtpx:TrackPointExtension></extensions>`;
        }
        return `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lon.toFixed(6)}"><ele>${pt.ele.toFixed(1)}</ele><time>${iso}</time>${extXml}</trkpt>`;
      })
      .join('\n');

    const h = route.health || null;
    const healthParts = [];
    if (h) {
      if (h.avgHr) healthParts.push(`FC media ${h.avgHr} lpm`);
      if (h.maxHr) healthParts.push(`FC máx ${h.maxHr} lpm`);
      if (h.calories) healthParts.push(`${h.calories} kcal`);
      if (h.steps) healthParts.push(`${h.steps} pasos`);
      if (h.spo2) healthParts.push(`SpO2 ${h.spo2}%`);
    }
    const fullDesc = healthParts.length ? `${route.description || ''} | Salud: ${healthParts.join(' · ')}`.trim() : (route.description || '');
    const healthMetaXml = h
      ? `\n    <extensions><geodata:health xmlns:geodata="https://geodata.local/ns">${h.avgHr ? `<geodata:avgHr>${h.avgHr}</geodata:avgHr>` : ''}${h.maxHr ? `<geodata:maxHr>${h.maxHr}</geodata:maxHr>` : ''}${h.minHr ? `<geodata:minHr>${h.minHr}</geodata:minHr>` : ''}${h.calories ? `<geodata:calories>${h.calories}</geodata:calories>` : ''}${h.steps ? `<geodata:steps>${h.steps}</geodata:steps>` : ''}${h.spo2 ? `<geodata:spo2>${h.spo2}</geodata:spo2>` : ''}</geodata:health></extensions>`
      : '';

    return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="geoData GPS (GitHub Pages)" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <metadata>
    <name>${escapeXml(route.name)}</name>
    <desc>${escapeXml(fullDesc)}</desc>
    <time>${now}</time>${healthMetaXml}
  </metadata>
${wpts}
  <trk>
    <name>${escapeXml(route.name)}</name>
    <type>${escapeXml(route.activity || 'senderismo')}</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;
  }

  /* ========================================================================
     Compact Shareable Link Encoding for GitHub Pages (#route=... or #id=...)
     ======================================================================== */

  function uint8ToBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToUint8(str) {
    let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function compressString(str) {
    const raw = new TextEncoder().encode(str);
    if (typeof CompressionStream !== 'undefined') {
      try {
        const cs = new CompressionStream('deflate-raw');
        const writer = cs.writable.getWriter();
        writer.write(raw);
        writer.close();
        const compressed = await new Response(cs.readable).arrayBuffer();
        return 'z.' + uint8ToBase64Url(new Uint8Array(compressed));
      } catch (_) {
        // Fallback below
      }
    }
    return 'p.' + uint8ToBase64Url(raw);
  }

  async function decompressString(token) {
    const mode = token.slice(0, 2);
    const payload = token.slice(2);
    const bytes = base64UrlToUint8(payload);
    if (mode === 'z.' && typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const raw = await new Response(ds.readable).arrayBuffer();
      return new TextDecoder().decode(raw);
    }
    return new TextDecoder().decode(bytes);
  }

  /**
   * Build a compact shareable URL for the current route (including user POIs & comments).
   * Built-in routes share just their ID + user additions; custom/recorded routes encode
   * delta-compressed coordinates so links stay compact and reliable on GitHub Pages.
   */
  async function buildShareUrl(route, isBuiltIn, extraPois = [], extraComments = []) {
    const baseUrl = window.location.href.split('#')[0];

    if (isBuiltIn) {
      const hasExtras = extraPois.length > 0 || extraComments.length > 0;
      if (!hasExtras) {
        return `${baseUrl}#id=${encodeURIComponent(route.id)}`;
      }
      const extraPayload = {
        p: extraPois.map((p) => [p.name, p.category, Number(p.lat.toFixed(5)), Number(p.lon.toFixed(5)), p.description, p.author || 'Visitante']),
        c: extraComments.map((c) => [c.author, c.tag || '', c.text, c.date || ''])
      };
      const encoded = await compressString(JSON.stringify(extraPayload));
      return `${baseUrl}#id=${encodeURIComponent(route.id)}&extra=${encoded}`;
    }

    // Simplify track to <= 160 points for compact shareable URL
    const pts = route.track || [];
    const step = pts.length > 160 ? Math.ceil(pts.length / 160) : 1;
    const sampled = [];
    for (let i = 0; i < pts.length; i += step) sampled.push(pts[i]);
    if (pts.length > 1 && sampled[sampled.length - 1] !== pts[pts.length - 1]) {
      sampled.push(pts[pts.length - 1]);
    }

    // Delta-encode [lat*1e5, lon*1e5, ele*10]
    const deltas = [];
    let pLat = 0, pLon = 0, pEle = 0;
    for (const pt of sampled) {
      const la = Math.round(pt.lat * 1e5);
      const lo = Math.round(pt.lon * 1e5);
      const el = Math.round((pt.ele || 0) * 10);
      deltas.push(la - pLat, lo - pLon, el - pEle);
      pLat = la; pLon = lo; pEle = el;
    }

    const compact = {
      n: route.name,
      a: route.activity || 'senderismo',
      d: route.description || '',
      t: deltas,
      p: (route.pois || []).map((p) => [p.name, p.category, Number(p.lat.toFixed(5)), Number(p.lon.toFixed(5)), p.description, p.author || '']),
      c: (route.comments || []).map((c) => [c.author, c.tag || '', c.text, c.date || ''])
    };

    const token = await compressString(JSON.stringify(compact));
    return `${baseUrl}#route=${token}`;
  }

  /**
   * Parse URL hash if present: returns { type: 'id', id, extras } or { type: 'route', route } or null.
   */
  async function parseShareHash(hashString) {
    if (!hashString || hashString.length < 3) return null;
    const clean = hashString.replace(/^#/, '');
    const params = new URLSearchParams(clean);

    if (params.has('id')) {
      const id = params.get('id');
      let extras = null;
      if (params.has('extra')) {
        try {
          const json = await decompressString(params.get('extra'));
          const parsed = JSON.parse(json);
          extras = {
            pois: (parsed.p || []).map((arr, i) => ({
              id: 'sh-poi-' + Date.now() + '-' + i,
              name: arr[0],
              category: arr[1] || 'naturaleza',
              lat: arr[2],
              lon: arr[3],
              description: arr[4] || '',
              author: arr[5] || 'Compartido',
              isUserPoi: true,
              comments: []
            })),
            comments: (parsed.c || []).map((arr, i) => ({
              id: 'sh-cmt-' + Date.now() + '-' + i,
              author: arr[0] || 'Viajero',
              tag: arr[1] || 'Compartido',
              text: arr[2] || '',
              date: arr[3] || new Date().toLocaleDateString('es-ES'),
              isUserComment: true
            }))
          };
        } catch (err) {
          console.warn('No se pudieron leer extras del enlace:', err);
        }
      }
      return { type: 'id', id, extras };
    }

    if (params.has('route')) {
      try {
        const json = await decompressString(params.get('route'));
        const compact = JSON.parse(json);
        const deltas = compact.t || [];
        const track = [];
        let la = 0, lo = 0, el = 0;
        for (let i = 0; i + 2 < deltas.length; i += 3) {
          la += deltas[i];
          lo += deltas[i + 1];
          el += deltas[i + 2];
          track.push({ lat: la / 1e5, lon: lo / 1e5, ele: el / 10 });
        }
        const route = {
          id: 'shared-' + Date.now().toString(36),
          name: compact.n || 'Ruta compartida',
          zone: 'Mis Rutas',
          activity: compact.a || 'senderismo',
          difficulty: 'Media',
          circular: false,
          source: 'Compartida por enlace',
          description: compact.d || 'Recorrido GPS abierto desde un enlace compartido.',
          tips: 'Puedes guardarla en tu biblioteca local o descargar su archivo GPX.',
          isUserRoute: true,
          isShared: true,
          track,
          pois: (compact.p || []).map((arr, i) => ({
            id: 'sh-p-' + i,
            name: arr[0],
            category: arr[1] || 'naturaleza',
            lat: arr[2],
            lon: arr[3],
            description: arr[4] || '',
            author: arr[5] || 'Compartido',
            comments: []
          })),
          comments: (compact.c || []).map((arr, i) => ({
            id: 'sh-c-' + i,
            author: arr[0] || 'Viajero',
            tag: arr[1] || 'Recorrido',
            text: arr[2] || '',
            date: arr[3] || new Date().toLocaleDateString('es-ES')
          }))
        };
        return { type: 'route', route };
      } catch (err) {
        console.error('Error al decodificar ruta compartida:', err);
        return null;
      }
    }

    return null;
  }

  /**
   * Initial bearing in degrees [0, 360) from (lat1, lon1) to (lat2, lon2).
   */
  function computeBearingDeg(lat1, lon1, lat2, lon2) {
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const dLam = ((lon2 - lon1) * Math.PI) / 180;
    const y = Math.sin(dLam) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }

  /**
   * Signed angular difference (target - ref) normalized to (-180, 180].
   * Positive = turn RIGHT (clockwise), Negative = turn LEFT (counter-clockwise).
   */
  function normalizeAngleDelta(deltaDeg) {
    let d = ((deltaDeg + 180) % 360 + 360) % 360 - 180;
    if (d === -180) d = 180;
    return d;
  }

  /**
   * Sample interpolated {lat, lon} at distance targetDistM along analyzed points.
   */
  function samplePointAtDistM(points, targetDistM) {
    if (!points || points.length === 0) return null;
    const targetKm = Math.max(0, targetDistM / 1000);
    if (targetKm <= points[0].distKm) return points[0];
    const last = points[points.length - 1];
    if (targetKm >= last.distKm) return last;

    // Binary search
    let lo = 0;
    let hi = points.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (points[mid].distKm <= targetKm) lo = mid;
      else hi = mid;
    }
    const a = points[lo];
    const b = points[hi];
    const span = b.distKm - a.distKm;
    const t = span > 1e-7 ? (targetKm - a.distKm) / span : 0;
    return {
      lat: a.lat + (b.lat - a.lat) * t,
      lon: a.lon + (b.lon - a.lon) * t,
      ele: (a.ele || 0) + ((b.ele || 0) - (a.ele || 0)) * t,
      distKm: targetKm
    };
  }

  /**
   * Detect a continuous turn (> minAngleDeg, default 35°) within the next lookaheadM (default 50 m).
   * Verifies the deviation stays sustained over 15–25 m past the turn point so small GPS wiggles are ignored.
   */
  function detectUpcomingTurn(points, nearestIdx, lookaheadM = 50, minAngleDeg = 35) {
    if (!Array.isArray(points) || points.length < 3) {
      return { direction: 'straight', distanceM: null, angleDeg: 0, signedDeg: 0, sharp: false, bearingDeg: 0 };
    }
    const idx = Math.max(0, Math.min(points.length - 1, nearestIdx || 0));
    const curM = (points[idx].distKm || 0) * 1000;
    const totalM = (points[points.length - 1].distKm || 0) * 1000;

    // Reference incoming heading over current segment
    const pBack = samplePointAtDistM(points, Math.max(0, curM - 15));
    const pNow = samplePointAtDistM(points, curM);
    const pAheadShort = samplePointAtDistM(points, Math.min(totalM, curM + 10));
    const inRefA = curM >= 8 ? pBack : pNow;
    const inRefB = curM >= 8 ? pNow : pAheadShort;
    const inBearing =
      inRefA && inRefB && haversineMeters(inRefA.lat, inRefA.lon, inRefB.lat, inRefB.lon) > 1
        ? computeBearingDeg(inRefA.lat, inRefA.lon, inRefB.lat, inRefB.lon)
        : 0;

    if (totalM - curM < 15) {
      return { direction: 'finish', distanceM: Math.max(0, Math.round(totalM - curM)), angleDeg: 0, signedDeg: 0, sharp: false, bearingDeg: Math.round(inBearing) };
    }

    // Scan 5 m .. lookaheadM in 5 m steps for the actual vertex of the first sustained turn >= minAngleDeg
    for (let d = 5; d <= lookaheadM; d += 5) {
      const turnM = curM + d;
      if (turnM + 12 > totalM) break;
      const pTurn = samplePointAtDistM(points, turnM);
      const pOut5 = samplePointAtDistM(points, Math.min(totalM, turnM + 5));
      const pOut18 = samplePointAtDistM(points, Math.min(totalM, turnM + 18));
      const pOut28 = samplePointAtDistM(points, Math.min(totalM, turnM + 28));
      if (!pTurn || !pOut5 || !pOut18 || !pOut28) continue;

      const b5 = computeBearingDeg(pTurn.lat, pTurn.lon, pOut5.lat, pOut5.lon);
      const b18 = computeBearingDeg(pTurn.lat, pTurn.lon, pOut18.lat, pOut18.lon);
      const b28 = computeBearingDeg(pTurn.lat, pTurn.lon, pOut28.lat, pOut28.lon);
      const delta5 = normalizeAngleDelta(b5 - inBearing);
      const delta18 = normalizeAngleDelta(b18 - inBearing);
      const delta28 = normalizeAngleDelta(b28 - inBearing);

      // Continuous turn starting at pTurn: immediate 5m onset + sustained 18m & 28m deflection on the same side
      const sign = Math.sign(delta28);
      const sameSide = sign !== 0 && Math.sign(delta18) === sign && Math.sign(delta5) === sign;
      const onsetStarted = Math.abs(delta5) >= Math.min(20, minAngleDeg * 0.55);
      const sustainedMag = Math.max(Math.abs(delta18), Math.abs(delta28));

      if (sameSide && onsetStarted && Math.abs(delta28) >= minAngleDeg && Math.abs(delta18) >= minAngleDeg * 0.8) {
        const signed = Math.abs(delta18) > Math.abs(delta28) ? delta18 : delta28;
        const absDeg = Math.round(sustainedMag);
        return {
          direction: signed > 0 ? 'right' : 'left',
          distanceM: Math.round(d),
          angleDeg: absDeg,
          signedDeg: Math.round(signed),
          sharp: absDeg >= 75,
          bearingDeg: Math.round(inBearing)
        };
      }
    }

    return {
      direction: 'straight',
      distanceM: null,
      angleDeg: 0,
      signedDeg: 0,
      sharp: false,
      bearingDeg: Math.round(inBearing)
    };
  }

  /**
   * Compute remaining uphill distance on the current climb from nearestIdx until
   * the trail turns downhill or maintains minimal slope (< minGradePct) for at least flatBreakM (default 50 m).
   */
  function computeCurrentClimbAhead(points, nearestIdx, minGradePct = 1.5, flatBreakM = 50) {
    if (!Array.isArray(points) || points.length < 2) {
      return { climbing: false, distanceM: 0, gainM: 0, state: 'flat' };
    }
    const idx = Math.max(0, Math.min(points.length - 1, nearestIdx || 0));
    const curM = (points[idx].distKm || 0) * 1000;
    const totalM = (points[points.length - 1].distKm || 0) * 1000;
    if (totalM - curM < 10) {
      return { climbing: false, distanceM: 0, gainM: 0, state: 'flat' };
    }

    const stepM = 10;
    const pStart = samplePointAtDistM(points, curM);
    const startEle = pStart ? pStart.ele : points[idx].ele || 0;
    let prevEle = startEle;
    let peakEle = startEle;
    let peakDistM = curM;
    let startedClimb = false;
    let flatOrDownRunM = 0;
    let downRunM = 0;

    for (let d = curM + stepM; d <= totalM; d += stepM) {
      const p = samplePointAtDistM(points, d);
      if (!p) break;
      const gradePct = ((p.ele - prevEle) / stepM) * 100;
      prevEle = p.ele;

      if (gradePct >= minGradePct) {
        startedClimb = true;
        flatOrDownRunM = 0;
        downRunM = 0;
        if (p.ele >= peakEle) {
          peakEle = p.ele;
          peakDistM = d;
        }
      } else {
        flatOrDownRunM += stepM;
        if (gradePct <= -minGradePct) {
          downRunM += stepM;
        } else {
          downRunM = 0;
        }

        if (!startedClimb) {
          if (downRunM >= 20) {
            return { climbing: false, distanceM: 0, gainM: 0, state: 'down' };
          }
          if (flatOrDownRunM >= flatBreakM) {
            return { climbing: false, distanceM: 0, gainM: 0, state: 'flat' };
          }
        } else {
          if (flatOrDownRunM >= flatBreakM || downRunM >= 20 || peakEle - p.ele >= 2.5) {
            break;
          }
        }
      }
    }

    if (startedClimb && peakDistM > curM) {
      return {
        climbing: true,
        distanceM: Math.round(peakDistM - curM),
        gainM: Math.max(0, Math.round(peakEle - startEle)),
        state: 'up'
      };
    }
    return { climbing: false, distanceM: 0, gainM: 0, state: downRunM > 0 ? 'down' : 'flat' };
  }

  /**
   * Compute continuous uphill distance already climbed on the current hill during free recording
   * (walking backwards from latest point until a descent or >= 50 m of minimal slope < 1.5%).
   */
  function computeCurrentClimbRecorded(points, minGradePct = 1.5, flatBreakM = 50) {
    if (!Array.isArray(points) || points.length < 2) {
      return { climbing: false, distanceM: 0, gainM: 0, state: 'flat' };
    }
    const totalM = (points[points.length - 1].distKm || 0) * 1000;
    if (totalM < 10) return { climbing: false, distanceM: 0, gainM: 0, state: 'flat' };

    const stepM = 10;
    const pEnd = samplePointAtDistM(points, totalM);
    const endEle = pEnd ? pEnd.ele : 0;
    let nextEle = endEle;
    let baseEle = endEle;
    let baseDistM = totalM;
    let isClimbing = false;
    let flatOrDownRunM = 0;
    let downRunM = 0;

    for (let d = totalM - stepM; d >= 0; d -= stepM) {
      const p = samplePointAtDistM(points, d);
      if (!p) break;
      const gradePct = ((nextEle - p.ele) / stepM) * 100;
      nextEle = p.ele;

      if (gradePct >= minGradePct) {
        isClimbing = true;
        flatOrDownRunM = 0;
        downRunM = 0;
        if (p.ele <= baseEle) {
          baseEle = p.ele;
          baseDistM = d;
        }
      } else {
        flatOrDownRunM += stepM;
        if (gradePct <= -minGradePct) downRunM += stepM;
        else downRunM = 0;

        if (!isClimbing) {
          if (downRunM >= 20) return { climbing: false, distanceM: 0, gainM: 0, state: 'down' };
          if (flatOrDownRunM >= flatBreakM) return { climbing: false, distanceM: 0, gainM: 0, state: 'flat' };
        } else {
          if (flatOrDownRunM >= flatBreakM || downRunM >= 20 || p.ele - baseEle >= 2.5) break;
        }
      }
    }

    if (isClimbing && totalM > baseDistM) {
      return {
        climbing: true,
        distanceM: Math.round(totalM - baseDistM),
        gainM: Math.max(0, Math.round(endEle - baseEle)),
        state: 'up'
      };
    }
    return { climbing: false, distanceM: 0, gainM: 0, state: downRunM > 0 ? 'down' : 'flat' };
  }

  /**
   * Auto-classifies a route/track into 'senderismo' (Andar), 'correr' (Correr), or 'bici' (Bici)
   * using real speed & distance (or distance + explicit cycling/running markers when static).
   * Whenever there is any doubt, defaults strictly to 'senderismo' (Andar).
   */
  function classifyActivityByMetrics(rawPoints, opts = {}) {
    const pts = Array.isArray(rawPoints) ? rawPoints : [];
    const name = String(opts.name || '');
    const id = String(opts.id || '');
    const text = `${name} ${id}`;

    let totalDistM = 0;
    let movingDistM = 0;
    let movingSec = 0;
    let maxRealSpd = 0;
    let speedSamples = 0;
    let explicitSpdSum = 0;
    let explicitSpdN = 0;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!p) continue;
      if (Number.isFinite(Number(p.speed)) && Number(p.speed) > 0.5 && Number(p.speed) < 85) {
        explicitSpdSum += Number(p.speed);
        explicitSpdN++;
        if (Number(p.speed) > maxRealSpd) maxRealSpd = Number(p.speed);
      }
      if (i > 0 && pts[i - 1]) {
        const p0 = pts[i - 1];
        const segM = haversineMeters(Number(p0.lat), Number(p0.lon), Number(p.lat), Number(p.lon));
        if (!Number.isFinite(segM) || segM > 3000) continue;
        totalDistM += segM;

        const t0 = p0.time ? new Date(p0.time).getTime() : NaN;
        const t1 = p.time ? new Date(p.time).getTime() : NaN;
        if (Number.isFinite(t0) && Number.isFinite(t1) && t1 > t0) {
          const dt = (t1 - t0) / 1000;
          if (dt >= 0.5 && dt <= 600) {
            const kmh = (segM / dt) * 3.6;
            if (kmh >= 0.8 && kmh <= 80) {
              movingDistM += segM;
              movingSec += dt;
              speedSamples++;
              if (kmh > maxRealSpd) maxRealSpd = kmh;
            }
          }
        }
      }
    }

    const distKm = Number.isFinite(Number(opts.distanceKm)) ? Number(opts.distanceKm) : totalDistM / 1000;
    const hasRealSpeed = speedSamples >= 4 && movingSec >= 60 && movingDistM >= 150;
    let realAvgSpd = null;
    if (hasRealSpeed) {
      realAvgSpd = (movingDistM / movingSec) * 3.6;
    } else if (explicitSpdN >= 4) {
      realAvgSpd = explicitSpdSum / explicitSpdN;
    } else if (Number.isFinite(Number(opts.realAvgSpeedKmh)) && Number(opts.realAvgSpeedKmh) > 0) {
      realAvgSpd = Number(opts.realAvgSpeedKmh);
    }

    // 1. Primary classification when real speed data exists (GPX/TCX/recorded tracks)
    if (realAvgSpd !== null && Number.isFinite(realAvgSpd)) {
      if (realAvgSpd >= 14.5 || (realAvgSpd >= 11.8 && maxRealSpd >= 26) || (distKm >= 38 && realAvgSpd >= 11.0)) {
        return 'bici';
      }
      if (realAvgSpd >= 7.5 && realAvgSpd < 14.5 && distKm <= 50) {
        return 'correr';
      }
      return 'senderismo';
    }

    // 2. Static route classification (no real timestamps): use distance + unmistakable cues; doubt -> Andar
    const isLongWalkGR = /\b(gr\s?\d+|camino de santiago|v[ií]a serrana|grande rota|traves[ií]a a pie)\b/i.test(text);
    const isExplicitBike = /\b(btt|mtb|bici|bicicleta|ciclista|carril bici|eurovelo|v[ií]a verde|cima\s+hl)\b/i.test(text);
    const isExplicitRun = /\b(running|correr|carrera|10k|21k|media marat[oó]n|marat[oó]n|trail\s*run)\b/i.test(text);

    if (isExplicitBike && distKm >= 15) return 'bici';
    if (/\bcima\s+hl\d+/i.test(text)) return 'bici';
    if (distKm >= 35 && !isLongWalkGR) return 'bici';
    if (isExplicitRun && distKm <= 45) return 'correr';

    // Default on any doubt: Andar ('senderismo')
    return 'senderismo';
  }

  function simplifyDouglasPeucker(points, toleranceMeters = 6) {
    if (!Array.isArray(points) || points.length <= 3 || !(toleranceMeters > 0)) {
      return Array.isArray(points) ? points : [];
    }
    const tolSq = toleranceMeters * toleranceMeters;
    const midLat = Number(points[Math.floor(points.length / 2)].lat) || 0;
    const mPerLat = 111320;
    const mPerLon = 111320 * Math.max(0.2, Math.cos((midLat * Math.PI) / 180));
    const n = points.length;
    const keep = new Uint8Array(n);
    keep[0] = 1;
    keep[n - 1] = 1;

    const stack = [[0, n - 1]];
    while (stack.length > 0) {
      const [start, end] = stack.pop();
      if (end - start <= 1) continue;
      const a = points[start];
      const b = points[end];
      const ax = a.lon * mPerLon;
      const ay = a.lat * mPerLat;
      const bx = b.lon * mPerLon;
      const by = b.lat * mPerLat;
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;

      let maxDistSq = -1;
      let maxIdx = -1;
      for (let i = start + 1; i < end; i++) {
        const p = points[i];
        const px = p.lon * mPerLon;
        const py = p.lat * mPerLat;
        let distSq;
        if (lenSq < 1e-6) {
          const dpx = px - ax;
          const dpy = py - ay;
          distSq = dpx * dpx + dpy * dpy;
        } else {
          const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
          const projX = ax + t * dx;
          const projY = ay + t * dy;
          const dpx = px - projX;
          const dpy = py - projY;
          distSq = dpx * dpx + dpy * dpy;
        }
        if (distSq > maxDistSq) {
          maxDistSq = distSq;
          maxIdx = i;
        }
      }
      if (maxDistSq > tolSq && maxIdx > start && maxIdx < end) {
        keep[maxIdx] = 1;
        stack.push([start, maxIdx], [maxIdx, end]);
      }
    }

    const out = [];
    for (let i = 0; i < n; i++) {
      if (keep[i]) out.push(points[i]);
    }
    return out;
  }

  function _parsePtTimeMs(p) {
    if (!p) return NaN;
    if (typeof p.time === 'number' && Number.isFinite(p.time)) return p.time;
    if (p.time) {
      const ms = Date.parse(p.time);
      if (Number.isFinite(ms)) return ms;
    }
    return NaN;
  }

  function _bearingAbsDiff(b1, b2) {
    return Math.abs((((b2 - b1) % 360) + 540) % 360 - 180);
  }

  /**
   * Real-time tail pruning for urban multipath spikes, stationary ping-pong bounces,
   * and 2-point lateral glitches during live GPS recording.
   * Mutates `pts` in place and returns the number of removed points.
   */
  function pruneRecentRecordingSpikes(pts) {
    if (!Array.isArray(pts) || pts.length < 3) return 0;
    let removedCount = 0;
    let changed = true;

    while (changed && pts.length >= 3) {
      changed = false;
      const n = pts.length;
      const A = pts[n - 3];
      const B = pts[n - 2];
      const C = pts[n - 1];
      if (!A || !B || !C) break;

      const dAB = haversineMeters(A.lat, A.lon, B.lat, B.lon);
      const dBC = haversineMeters(B.lat, B.lon, C.lat, C.lon);
      const dAC = haversineMeters(A.lat, A.lon, C.lat, C.lon);
      const tA = _parsePtTimeMs(A);
      const tB = _parsePtTimeMs(B);
      const tC = _parsePtTimeMs(C);
      const dtAC = Number.isFinite(tA) && Number.isFinite(tC) ? (tC - tA) / 1000 : 0;
      const dtAB = Number.isFinite(tA) && Number.isFinite(tB) ? (tB - tA) / 1000 : 0;
      const dtBC = Number.isFinite(tB) && Number.isFinite(tC) ? (tC - tB) / 1000 : 0;

      const angB = dAB > 0.5 && dBC > 0.5
        ? _bearingAbsDiff(computeBearingDeg(A.lat, A.lon, B.lat, B.lon), computeBearingDeg(B.lat, B.lon, C.lat, C.lon))
        : 0;
      const detour = (dAB + dBC) / Math.max(1.0, dAC);
      const spdAB = dtAB > 0 ? (dAB / Math.max(0.5, dtAB)) * 3.6 : 0;
      const spdBC = dtBC > 0 ? (dBC / Math.max(0.5, dtBC)) * 3.6 : 0;

      let angP0B = null;
      if (n >= 4) {
        const P0 = pts[n - 4];
        const dP0A = haversineMeters(P0.lat, P0.lon, A.lat, A.lon);
        if (dP0A > 1.5 && dAB > 0.5) {
          angP0B = _bearingAbsDiff(
            computeBearingDeg(P0.lat, P0.lon, A.lat, A.lon),
            computeBearingDeg(A.lat, A.lon, B.lat, B.lon)
          );
        }
      }
      const bWasSmooth = angP0B !== null && angP0B < 28;

      const isSnapBack = (dtBC > 0 && dtBC <= 3.5) || (spdAB > 0 && spdBC >= spdAB * 1.6) || spdBC >= 20;
      const nonMonotonic = Number.isFinite(tA) && Number.isFinite(tB) && Number.isFinite(tC) && (tB < tA || tC < tB);
      let isSpike = false;
      // 1) Stationary ping-pong bounce / immediate snap-back to origin (preserves genuine slow out-and-back turns)
      if (dAB >= 4.0 && dtAC <= 60 && ((dAC <= 2.5 && isSnapBack) || (dAC <= 5.5 && !bWasSmooth && isSnapBack))) {
        isSpike = true;
      }
      // 2) Sharp lateral multipath spike between A and C
      else if (!bWasSmooth && angB >= 105 && detour >= 1.75 && Math.max(dAB, dBC) <= 120 && dtAC <= 45) {
        isSpike = true;
      }
      // 3) Double zig-zag (jump backward then snap forward along route, e.g. #604)
      else if (angP0B !== null && angP0B >= 110 && angB >= 110 && detour >= 1.45 && Math.max(dAB, dBC) <= 120 && dtAC <= 30) {
        isSpike = true;
      }
      // 4) Fast lateral snap-back even with moderate angle
      else if (!bWasSmooth && angB >= 85 && detour >= 1.75 && Math.max(spdAB, spdBC) >= 40 && dtAC <= 15) {
        isSpike = true;
      }
      // 5) Large (> 30 m) out-and-back / cell-tower / stale-provider spike (no 120 m cap) or out-of-order timestamp jump
      else if (
        dAB >= 30 &&
        dBC >= 30 &&
        ((detour >= 1.85 && (angB >= 95 || dAC <= Math.max(25, Math.min(dAB, dBC) * 0.25)) && dtAC <= 120) ||
          (nonMonotonic && detour >= 1.4))
      ) {
        isSpike = true;
      }

      if (isSpike) {
        pts.splice(n - 2, 1);
        removedCount += 1;
        changed = true;
        // Drop duplicate C right on top of A after a stationary ping-pong bounce
        if (pts.length >= 2) {
          const prev = pts[pts.length - 2];
          const last = pts[pts.length - 1];
          if (haversineMeters(prev.lat, prev.lon, last.lat, last.lon) < 2.5) {
            pts.pop();
            removedCount += 1;
          }
        }
        continue;
      }

      // 5) Two-point lateral excursion glitch [A, B1, B2, C]
      if (pts.length >= 4) {
        const m = pts.length;
        const A2 = pts[m - 4];
        const B1 = pts[m - 3];
        const B2 = pts[m - 2];
        const C2 = pts[m - 1];
        const dAB1 = haversineMeters(A2.lat, A2.lon, B1.lat, B1.lon);
        const dB1B2 = haversineMeters(B1.lat, B1.lon, B2.lat, B2.lon);
        const dB2C = haversineMeters(B2.lat, B2.lon, C2.lat, C2.lon);
        const dAC2 = haversineMeters(A2.lat, A2.lon, C2.lat, C2.lon);
        const tA2 = _parsePtTimeMs(A2);
        const tC2 = _parsePtTimeMs(C2);
        const dtAC2 = Number.isFinite(tA2) && Number.isFinite(tC2) ? (tC2 - tA2) / 1000 : 0;
        let b1WasSmooth = false;
        if (m >= 5) {
          const P02 = pts[m - 5];
          const dP0A2 = haversineMeters(P02.lat, P02.lon, A2.lat, A2.lon);
          if (dP0A2 > 1.5 && dAB1 > 0.5) {
            const angP0B1 = _bearingAbsDiff(
              computeBearingDeg(P02.lat, P02.lon, A2.lat, A2.lon),
              computeBearingDeg(A2.lat, A2.lon, B1.lat, B1.lon)
            );
            b1WasSmooth = angP0B1 < 28;
          }
        }
        const turnAB1_B2C = dAB1 > 0.5 && dB2C > 0.5
          ? _bearingAbsDiff(
              computeBearingDeg(A2.lat, A2.lon, B1.lat, B1.lon),
              computeBearingDeg(B2.lat, B2.lon, C2.lat, C2.lon)
            )
          : 0;
        if (
          !b1WasSmooth &&
          dAB1 + dB1B2 + dB2C >= 2.2 * Math.max(1.0, dAC2) &&
          Math.max(dAB1, dB2C) <= 120 &&
          dtAC2 <= 35 &&
          turnAB1_B2C >= 105
        ) {
          pts.splice(m - 3, 2);
          removedCount += 2;
          changed = true;
        }
      }
    }

    return removedCount;
  }

  /**
   * Replay real-time spike pruning over a full track and return a cleaned copy.
   */
  function cleanUrbanGpsSpikes(track) {
    if (!Array.isArray(track) || track.length < 3) return Array.isArray(track) ? track.slice() : [];
    const out = [];
    for (let i = 0; i < track.length; i++) {
      out.push(track[i]);
      pruneRecentRecordingSpikes(out);
    }
    return out;
  }

  global.GPXEngine = {
    haversineMeters,
    computeBearingDeg,
    normalizeAngleDelta,
    detectUpcomingTurn,
    computeCurrentClimbAhead,
    computeCurrentClimbRecorded,
    classifyActivityByMetrics,
    simplifyDouglasPeucker,
    pruneRecentRecordingSpikes,
    cleanUrbanGpsSpikes,
    analyzeTrack,
    computeFollowProgress,
    findNearestTrackIndex,
    parseGPX,
    generateGPX,
    buildShareUrl,
    parseShareHash
  };
})(window);
