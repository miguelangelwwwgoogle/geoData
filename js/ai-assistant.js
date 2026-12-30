/* ==========================================================================
   geoData GPS — Asistente de Análisis de Rutas con IA (ChatGPT / URL propia)
   Genera un prompt estructurado reutilizando datos reales de geoData (sin
   claves API ni envío de datos personales), lo copia al portapapeles, abre el
   navegador configurado y ofrece un modal offline para copiar o compartir.
   ========================================================================== */
(function (global) {
  'use strict';

  const DEFAULT_AI_URL = 'https://chatgpt.com/';
  const DEFAULT_GIS_RADIUS_M = 1000;
  const DEFAULT_GIS_MAX_ITEMS = 25;

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normText(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function truncate(s, maxLen = 160) {
    const clean = String(s || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    return clean.length <= maxLen ? clean : clean.slice(0, maxLen - 1).trim() + '…';
  }

  function limitWords(text, maxWords = 100) {
    const raw = String(text || '').trim();
    if (!raw || !maxWords || maxWords <= 0) return '';
    const tokens = raw.split(/\s+/).filter(Boolean);
    if (tokens.length <= maxWords) return raw;
    // Preserve line structure while capping total word count cleanly
    let count = 0;
    const outLines = [];
    const srcLines = raw.split('\n');
    for (let li = 0; li < srcLines.length; li++) {
      const words = srcLines[li].trim().split(/\s+/).filter(Boolean);
      if (!words.length) continue;
      const rem = maxWords - count;
      if (rem <= 0) break;
      if (words.length <= rem) {
        outLines.push(srcLines[li].trimEnd());
        count += words.length;
      } else {
        const leading = (srcLines[li].match(/^\s*/) || [''])[0];
        outLines.push(leading + words.slice(0, rem).join(' ') + '…');
        count = maxWords;
        break;
      }
    }
    return outLines.join('\n');
  }

  function haversineM(lat1, lon1, lat2, lon2) {
    if (global.GPXEngine && typeof global.GPXEngine.haversineMeters === 'function') {
      return global.GPXEngine.haversineMeters(lat1, lon1, lat2, lon2);
    }
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function fmtCoord(lat, lon) {
    const la = Number(lat);
    const lo = Number(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
    return `${la.toFixed(5)}, ${lo.toFixed(5)}`;
  }

  function fmtDateEs(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return null;
    try {
      return new Date(n).toLocaleString('es-ES', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (_) {
      return null;
    }
  }

  function fmtDuration(min) {
    const m = Math.round(Number(min) || 0);
    if (m <= 0) return null;
    const h = Math.floor(m / 60);
    const rm = m % 60;
    return h > 0 ? `${h}h ${rm}min` : `${rm}min`;
  }

  function simplifyRoutePoints(pts, maxPts = 24) {
    if (!Array.isArray(pts) || pts.length === 0) return [];
    if (pts.length <= maxPts) return pts;
    if (global.GPXEngine && typeof global.GPXEngine.simplifyDouglasPeucker === 'function') {
      const tolSteps = [0.00018, 0.00035, 0.0007, 0.0014, 0.0028, 0.005];
      for (const tol of tolSteps) {
        const s = global.GPXEngine.simplifyDouglasPeucker(pts, tol);
        if (Array.isArray(s) && s.length >= 6 && s.length <= maxPts) return s;
      }
    }
    const out = [];
    const step = (pts.length - 1) / (maxPts - 1);
    for (let i = 0; i < maxPts; i++) {
      out.push(pts[Math.round(i * step)]);
    }
    return out;
  }

  function minDistAndTrackKm(pts, lat, lon) {
    if (!Array.isArray(pts) || pts.length === 0) return { distM: null, kmPos: null };
    let bestDist = Infinity;
    let bestIdx = 0;
    const stride = pts.length > 400 ? Math.ceil(pts.length / 400) : 1;
    for (let i = 0; i < pts.length; i += stride) {
      const p = pts[i];
      if (!p) continue;
      const d = haversineM(p.lat, p.lon, lat, lon);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const last = pts[pts.length - 1];
    if (last) {
      const dl = haversineM(last.lat, last.lon, lat, lon);
      if (dl < bestDist) {
        bestDist = dl;
        bestIdx = pts.length - 1;
      }
    }
    const bestPt = pts[bestIdx];
    const kmPos = bestPt && Number.isFinite(Number(bestPt.distKm)) ? Number(bestPt.distKm) : null;
    return { distM: Number.isFinite(bestDist) ? Math.round(bestDist) : null, kmPos };
  }

  function detectFormatFromSource(route) {
    const src = String((route && (route.source || route.fileName || route.filename)) || '').trim();
    const low = src.toLowerCase();
    if (low.endsWith('.kmz')) return 'KMZ';
    if (low.endsWith('.kml')) return 'KML';
    if (low.endsWith('.gpx')) return 'GPX';
    if (route && route.isUserRoute && !src) return 'Trazado propio (geoData)';
    return 'GPX / catálogo geoData';
  }

  function isPriorityGisCategory(typeStr) {
    const t = normText(typeStr);
    return /monument|arqueolog|historia|museo|mirador|arbol|tree|forest|bosque|agua|fuente|rio|laguna|playa|aves|patrimonio/.test(t);
  }

  function extractFeatureCoord(feat) {
    if (!feat) return null;
    if (Number.isFinite(Number(feat.lat)) && Number.isFinite(Number(feat.lon))) {
      return { lat: Number(feat.lat), lon: Number(feat.lon) };
    }
    const coords = Array.isArray(feat.coords) ? feat.coords : Array.isArray(feat.points) ? feat.points : null;
    if (coords && coords.length > 0) {
      let sLat = 0;
      let sLon = 0;
      let cnt = 0;
      coords.forEach((c) => {
        const la = Array.isArray(c) ? Number(c[0]) : Number(c && c.lat);
        const lo = Array.isArray(c) ? Number(c[1]) : Number(c && (c.lon !== undefined ? c.lon : c.lng));
        if (Number.isFinite(la) && Number.isFinite(lo)) {
          sLat += la;
          sLon += lo;
          cnt++;
        }
      });
      if (cnt > 0) return { lat: sLat / cnt, lon: sLon / cnt };
    }
    return null;
  }

  function buildGisElementsList({ route, pts, gisLayers, libraryPois, radiusM, maxItems }) {
    const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};
    const candidates = [];
    const extRadiusM = Math.max(radiusM * 2.5, 2500);
    const seen = [];

    const tryPush = (item) => {
      if (!item || !Number.isFinite(Number(item.lat)) || !Number.isFinite(Number(item.lon))) return;
      const lat = Number(item.lat);
      const lon = Number(item.lon);
      const nName = normText(item.name || '');
      const dup = seen.some(
        (ex) =>
          (nName && ex.nName === nName && haversineM(ex.lat, ex.lon, lat, lon) < 60) ||
          (!nName && haversineM(ex.lat, ex.lon, lat, lon) < 25)
      );
      if (dup) return;
      seen.push({ nName, lat, lon });
      const { distM, kmPos } = minDistAndTrackKm(pts, lat, lon);
      const priority = item.onRoute || isPriorityGisCategory(item.typeLabel || item.category || '');
      if (!item.onRoute && distM !== null) {
        if (distM > extRadiusM) return;
        if (distM > radiusM && !priority) return;
      }
      candidates.push({
        ...item,
        lat,
        lon,
        distM,
        kmPos,
        priority: priority ? 1 : 0
      });
    };

    // 1. POIs propios de la ruta (siempre incluidos en la ruta)
    (route.pois || []).forEach((p) => {
      if (!p) return;
      const catMeta = cats[p.category] || {};
      const cmts = Array.isArray(p.comments)
        ? p.comments.map((c) => truncate(c && c.text, 90)).filter(Boolean).slice(0, 2)
        : [];
      const obs = [truncate(p.description, 150), cmts.length ? `Obs: ${cmts.join(' | ')}` : ''].filter(Boolean).join('. ');
      tryPush({
        origin: 'POI de ruta',
        onRoute: true,
        name: p.name || 'Punto de ruta',
        typeLabel: catMeta.label || p.category || 'POI',
        lat: p.lat,
        lon: p.lon,
        desc: obs,
        hasPhoto: Boolean(p.photo || (Array.isArray(p.photos) && p.photos.length > 0))
      });
    });

    // 2. POIs de Biblioteca cercanos (solo si están dentro del radio)
    (libraryPois || []).forEach((lp) => {
      if (!lp) return;
      const catMeta = cats[lp.category] || {};
      tryPush({
        origin: 'Biblioteca geoData',
        onRoute: false,
        name: lp.name || 'POI biblioteca',
        typeLabel: catMeta.label || lp.category || 'POI',
        lat: lp.lat,
        lon: lp.lon,
        desc: truncate(lp.description, 150),
        hasPhoto: Boolean(lp.photo || (Array.isArray(lp.photos) && lp.photos.length > 0))
      });
    });

    // 3. Elementos de capas GIS activas/visibles cercanos
    (gisLayers || []).forEach((layer) => {
      if (!layer || layer.visible === false || layer.isTempWeather) return;
      const lName = layer.name || 'Capa GIS';
      (layer.features || []).forEach((f) => {
        const c = extractFeatureCoord(f);
        if (!c) return;
        const typeMap = {
          polygon: 'Polígono / zona',
          line: 'Camino / línea GIS',
          tree: `Árbol (${f.species || 'especie'})`,
          task: `Tarea (${f.taskType || 'campo'})`,
          mushroom: `Seta (${f.mushroomSpecies || 'especie'})`,
          archaeology: `Patrimonio arqueológico (${f.archElement || 'hallazgo'})`,
          custom: f.customType || 'Elemento personalizado',
          point: 'Punto GIS'
        };
        const extras = [];
        if (f.notes) extras.push(truncate(f.notes, 120));
        if (f.archEra) extras.push(`Época: ${f.archEra}`);
        if (f.archMaterial) extras.push(`Material: ${f.archMaterial}`);
        if (f.mushroomHabitat) extras.push(`Hábitat: ${f.mushroomHabitat}`);
        if (f.count && Number(f.count) > 1) extras.push(`Ejemplares: ${Number(f.count)}`);
        tryPush({
          origin: `Capa GIS «${lName}»`,
          onRoute: false,
          name: f.name || f.species || f.mushroomSpecies || f.archElement || typeMap[f.type] || 'Elemento GIS',
          typeLabel: typeMap[f.type] || f.type || 'GIS',
          lat: c.lat,
          lon: c.lon,
          desc: extras.join('. '),
          hasPhoto: Boolean(f.photo)
        });
      });
    });

    // Priorizar POIs de la ruta, luego elementos dentro de radio estándar, luego prioritarios por cercanía
    candidates.sort((a, b) => {
      if (a.onRoute !== b.onRoute) return a.onRoute ? -1 : 1;
      const aInRad = a.distM !== null && a.distM <= radiusM ? 1 : 0;
      const bInRad = b.distM !== null && b.distM <= radiusM ? 1 : 0;
      if (aInRad !== bInRad) return bInRad - aInRad;
      if (a.priority !== b.priority) return b.priority - a.priority;
      return (a.distM || 0) - (b.distM || 0);
    });

    const totalEligible = candidates.length;
    const selected = candidates.slice(0, maxItems);
    return { items: selected, totalEligible, radiusM, extRadiusM };
  }

  function buildRoutePrompt(ctx = {}) {
    const route = ctx.route;
    if (!route) return { prompt: '', stats: { gisCount: 0, totalGis: 0, trackPts: 0 } };
    const settings = ctx.settings || {};
    const radiusM = Math.max(100, Math.min(10000, Number(settings.aiGisRadiusM) || DEFAULT_GIS_RADIUS_M));
    const maxItems = Math.max(5, Math.min(80, Number(settings.aiGisMaxItems) || DEFAULT_GIS_MAX_ITEMS));

    const analyzed = route.analyzed || {};
    const stats = analyzed.stats || {};
    const pts = Array.isArray(analyzed.points) ? analyzed.points : Array.isArray(route.track) ? route.track : [];
    const firstPt = pts[0] || null;
    const lastPt = pts.length > 0 ? pts[pts.length - 1] : null;
    const simplified = simplifyRoutePoints(pts, 24);

    // Calcular altitud media y pendientes reales si existen datos en analyzed.points
    let eleSum = 0;
    let eleCount = 0;
    let maxSlopeUp = -Infinity;
    let maxSlopeDown = Infinity;
    let slopeAbsSum = 0;
    let slopeCount = 0;
    for (let i = 0; i < pts.length; i++) {
      const e = Number(pts[i] && pts[i].ele);
      if (Number.isFinite(e)) {
        eleSum += e;
        eleCount++;
      }
      const g = Number(pts[i] && pts[i].gradePct);
      if (Number.isFinite(g)) {
        if (g > maxSlopeUp) maxSlopeUp = g;
        if (g < maxSlopeDown) maxSlopeDown = g;
        slopeAbsSum += Math.abs(g);
        slopeCount++;
      }
    }
    const avgEle = eleCount >= Math.ceil(pts.length * 0.5) && eleCount > 0 ? Math.round(eleSum / eleCount) : null;
    const avgSlope = slopeCount > 0 ? (slopeAbsSum / slopeCount).toFixed(1) : null;
    const maxUpStr = Number.isFinite(maxSlopeUp) && maxSlopeUp > -Infinity ? `+${maxSlopeUp.toFixed(1)}%` : null;
    const maxDownStr = Number.isFinite(maxSlopeDown) && maxSlopeDown < Infinity ? `${maxSlopeDown.toFixed(1)}%` : null;

    // Resumen compacto de perfil altimétrico (hitos cada ~20%)
    let eleProfileStr = '';
    if (eleCount >= 2 && pts.length >= 2) {
      const milestones = [];
      const steps = 5;
      for (let i = 0; i <= steps; i++) {
        const idx = Math.round(((pts.length - 1) * i) / steps);
        const p = pts[idx];
        if (!p) continue;
        const km = Number.isFinite(Number(p.distKm)) ? `${Number(p.distKm).toFixed(1)}km` : `${Math.round((i / steps) * 100)}%`;
        const el = Number.isFinite(Number(p.ele)) ? `${Math.round(Number(p.ele))}m` : 'n/d';
        milestones.push(`${km}:${el}`);
      }
      eleProfileStr = milestones.join(' → ');
    }

    // Sección A + B: DATOS DE LA RUTA
    const routeLines = [];
    routeLines.push(`- Nombre: ${route.name || 'Sin nombre'}`);
    if (route.description) routeLines.push(`- Descripción: ${truncate(route.description, 400)}`);
    if (route.tips) routeLines.push(`- Notas/consejos guardados: ${truncate(route.tips, 240)}`);
    if (route.source) routeLines.push(`- Archivo/origen: ${route.source}`);
    routeLines.push(`- Formato: ${detectFormatFromSource(route)}`);
    if (route.placeInfo || route.zone) {
      const loc = [route.placeInfo, route.zone].filter(Boolean).join(' · ');
      routeLines.push(`- Zona / localidad: ${loc}`);
    }
    const recTs = route.recordedAt || route.createdAt || (firstPt && firstPt.time) || null;
    const recDateStr = fmtDateEs(recTs);
    if (recDateStr) routeLines.push(`- Fecha de grabación/alta (track histórico): ${recDateStr}`);
    if (route.activity) routeLines.push(`- Modalidad: ${route.activity}`);
    if (typeof route.circular === 'boolean') routeLines.push(`- Tipo de trazado: ${route.circular ? 'Circular' : 'Lineal'}`);
    if (firstPt) routeLines.push(`- Coordenadas inicio: ${fmtCoord(firstPt.lat, firstPt.lon)}`);
    if (lastPt) routeLines.push(`- Coordenadas fin: ${fmtCoord(lastPt.lat, lastPt.lon)}`);
    if (simplified.length >= 2) {
      const geomText = simplified
        .map((p) => {
          const c = fmtCoord(p.lat, p.lon);
          if (!c) return null;
          const el = Number.isFinite(Number(p.ele)) ? ` (${Math.round(Number(p.ele))}m)` : '';
          return `${c}${el}`;
        })
        .filter(Boolean)
        .join(' ; ');
      routeLines.push(`- Geometría simplificada (${simplified.length} pts): ${geomText}`);
    }

    if (Number.isFinite(Number(stats.distanceKm))) {
      routeLines.push(`- Distancia total: ${Number(stats.distanceKm).toFixed(2)} km`);
    }
    if (Number.isFinite(Number(stats.ascentM)) || Number.isFinite(Number(stats.descentM))) {
      routeLines.push(`- Desnivel acumulado: +${Math.round(Number(stats.ascentM) || 0)} m / -${Math.round(Number(stats.descentM) || 0)} m`);
    }
    if (Number.isFinite(Number(stats.minEle)) && Number.isFinite(Number(stats.maxEle))) {
      const avgPart = avgEle !== null ? `, media ${avgEle} m` : '';
      routeLines.push(`- Altitud: mín. ${Math.round(Number(stats.minEle))} m, máx. ${Math.round(Number(stats.maxEle))} m${avgPart}`);
    }
    if (avgSlope !== null || maxUpStr || maxDownStr) {
      const sp = [];
      if (avgSlope !== null) sp.push(`media abs. ${avgSlope}%`);
      if (maxUpStr) sp.push(`máx. subida ${maxUpStr}`);
      if (maxDownStr) sp.push(`máx. bajada ${maxDownStr}`);
      routeLines.push(`- Pendientes: ${sp.join(', ')}`);
    }
    if (eleProfileStr) routeLines.push(`- Perfil altimétrico resumido: ${eleProfileStr}`);
    const durStr = fmtDuration(stats.durationMin);
    if (durStr) routeLines.push(`- Duración registrada/estimada: ${durStr}`);
    if (Number.isFinite(Number(stats.avgSpeedKmh)) && Number(stats.avgSpeedKmh) > 0) {
      routeLines.push(`- Velocidad media: ${Number(stats.avgSpeedKmh).toFixed(1)} km/h`);
    }
    if (route.difficulty) routeLines.push(`- Dificultad calculada/asignada: ${route.difficulty}`);
    if (route.terrain) routeLines.push(`- Tipo de terreno (si registrado): ${route.terrain}`);

    // Meteorología previa en caché solo como referencia (sin inventar previsión propia)
    if (ctx.cachedForecast && ctx.cachedForecast.summary) {
      routeLines.push(
        `- Referencia meteorológica previa almacenada (contrastar con fuentes actuales): ${ctx.cachedForecast.summary}`
      );
    }

    // Comentarios generales de la ruta (sin incluir nombres de usuario/autor)
    if (Array.isArray(route.comments) && route.comments.length > 0) {
      const cmts = route.comments
        .slice(0, 5)
        .map((c) => truncate(c && c.text, 140))
        .filter(Boolean);
      if (cmts.length) {
        routeLines.push(`- Observaciones de la ruta (${route.comments.length}): ${cmts.join(' | ')}`);
      }
    }

    // Sección C: ELEMENTOS GIS DISPONIBLES
    const gisRes = buildGisElementsList({
      route,
      pts,
      gisLayers: ctx.gisLayers || [],
      libraryPois: ctx.libraryPois || [],
      radiusM,
      maxItems
    });
    const gisLines = [];
    if (gisRes.items.length === 0) {
      gisLines.push(`- No hay POIs ni elementos de capas GIS activas registrados a menos de ${radiusM} m del trazado.`);
    } else {
      gisLines.push(
        `Mostrando ${gisRes.items.length} de ${gisRes.totalEligible} elementos relevantes (radio base ${radiusM} m, ampliado hasta ${gisRes.extRadiusM} m para patrimonio/elementos singulares; sin datos personales):`
      );
      gisRes.items.forEach((it, idx) => {
        const parts = [`${idx + 1}. ${it.name} [${it.typeLabel} · ${it.origin}]`];
        const coord = fmtCoord(it.lat, it.lon);
        if (coord) parts.push(`Coord: ${coord}`);
        if (it.distM !== null) parts.push(`Dist. a ruta: ${it.onRoute && it.distM < 30 ? 'en la ruta' : `${it.distM} m`}`);
        if (it.kmPos !== null) parts.push(`km aprox.: ${it.kmPos.toFixed(1)}`);
        if (it.desc) parts.push(`Detalle: ${it.desc}`);
        if (it.hasPhoto) parts.push('Con foto local');
        gisLines.push(`- ${parts.join(' · ')}`);
      });
    }

    // Sección D: POSICIÓN Y SEGUIMIENTO (solo si activo; diferenciado del track histórico)
    const follow = ctx.follow || null;
    const record = ctx.record || null;
    const posLines = [];
    if (follow && follow.active) {
      const prog = follow.progress || {};
      posLines.push('- Estado: Seguimiento GPS ACTIVO (datos en tiempo real, distintos del track histórico GPX).');
      if (follow.lastCoord) posLines.push(`- Posición GPS actual: ${fmtCoord(follow.lastCoord.lat, follow.lastCoord.lon)}`);
      if (Number.isFinite(Number(prog.completedKm))) posLines.push(`- Distancia recorrida actual: ${Number(prog.completedKm).toFixed(2)} km`);
      if (Number.isFinite(Number(prog.remainingKm))) posLines.push(`- Distancia restante: ${Number(prog.remainingKm).toFixed(2)} km`);
      if (prog.nextPoi && prog.nextPoi.name) {
        const dtw = Number.isFinite(Number(prog.nextPoiDistM)) ? ` (${Math.round(Number(prog.nextPoiDistM))} m)` : '';
        posLines.push(`- Próximo punto de interés/waypoint: ${prog.nextPoi.name}${dtw}`);
      }
      if (Number.isFinite(Number(prog.eteMin)) && Number(prog.eteMin) > 0) {
        posLines.push(`- Tiempo estimado restante: ${fmtDuration(prog.eteMin)}`);
      }
    } else if (record && record.active) {
      posLines.push('- Estado: Grabación GPS ACTIVA en curso (datos en tiempo real, distintos del track histórico GPX).');
      if (record.lastRawCoord) posLines.push(`- Última posición GPS registrada: ${fmtCoord(record.lastRawCoord.lat, record.lastRawCoord.lon)}`);
      if (record.statsAcc && Number.isFinite(Number(record.statsAcc.distM))) {
        posLines.push(`- Distancia grabada hasta ahora: ${(Number(record.statsAcc.distM) / 1000).toFixed(2)} km`);
      }
    } else {
      posLines.push('- Sin seguimiento ni grabación GPS en vivo en este momento (análisis sobre datos históricos de la ruta).');
    }

    const PROMPT_SECTIONS = [
      {
        id: 'resumen',
        label: '1. Resumen general',
        lines: [
          'Resumen general',
          '',
          'Describe el recorrido, sus características geográficas, longitud, desnivel, dificultad y principales particularidades.',
          '',
          'Indica si los datos permiten determinar razonablemente el nivel de dificultad y qué factores podrían modificarlo.'
        ]
      },
      {
        id: 'meteo',
        label: '2. Meteorología',
        lines: [
          'Meteorología',
          '',
          'Consulta la meteorología actualizada para la zona y para la fecha prevista de realización.',
          '',
          'Analiza:',
          '',
          '- Temperatura y sensación térmica.',
          '- Probabilidad e intensidad de precipitaciones.',
          '- Viento, rachas y dirección.',
          '- Humedad.',
          '- Nubosidad y visibilidad.',
          '- Riesgo de tormentas.',
          '- Horas de salida y puesta del sol.',
          '',
          'Considera que la meteorología puede variar a lo largo del recorrido por diferencias de altitud y exposición.',
          '',
          'Si no se indica fecha, interpreta que se desea realizar la ruta en la fecha actual.',
          '',
          'Si la actividad está prevista para una fecha demasiado lejana para disponer de una previsión fiable, indícalo expresamente.'
        ]
      },
      {
        id: 'alertas',
        label: '3. Alertas y seguridad',
        lines: [
          'Alertas y seguridad',
          '',
          'Busca avisos oficiales relevantes para el recorrido:',
          '',
          '- Avisos meteorológicos de AEMET.',
          '- Riesgo de tormentas, inundaciones o crecidas.',
          '- Riesgo de incendios forestales.',
          '- Restricciones de acceso a espacios naturales.',
          '- Cierres de caminos o senderos.',
          '- Alertas de protección civil.',
          '- Riesgos específicos del terreno.',
          '',
          'Prioriza fuentes oficiales y actuales.',
          '',
          'Distingue entre alertas confirmadas, riesgos potenciales y recomendaciones preventivas.',
          '',
          'No afirmes que existe una alerta si no puedes verificarla.'
        ]
      },
      {
        id: 'lugares',
        label: '4. Lugares interesantes',
        lines: [
          'Lugares interesantes que visitar',
          '',
          'Identifica los lugares de interés próximos al recorrido:',
          '',
          '- Patrimonio histórico y arqueológico.',
          '- Monumentos y arquitectura.',
          '- Paisajes singulares.',
          '- Árboles y especies vegetales destacables.',
          '- Espacios naturales.',
          '- Miradores.',
          '- Fuentes, ríos y otros elementos naturales.',
          '- Lugares de interés cultural o etnográfico.',
          '',
          'Utiliza primero los objetos GIS proporcionados por geoData y amplía la información mediante búsquedas web.',
          '',
          'Para cada lugar indica:',
          '',
          '- Nombre.',
          '- Qué es y por qué merece la visita.',
          '- Distancia aproximada a la ruta.',
          '- Si requiere desviarse.',
          '- Coordenadas, cuando estén disponibles.',
          '- Tiempo aproximado adicional de visita, si puede estimarse.',
          '',
          'Diferencia los elementos registrados en geoData de los descubiertos mediante búsquedas externas.'
        ]
      },
      {
        id: 'servicios',
        label: '5. Servicios y logística',
        lines: [
          'Servicios y logística',
          '',
          'Investiga, cuando sea relevante:',
          '',
          '- Aparcamientos.',
          '- Áreas recreativas.',
          '- Fuentes de agua potable.',
          '- Restaurantes y establecimientos.',
          '- Alojamientos.',
          '- Transporte público.',
          '- Centros de visitantes.',
          '- Servicios sanitarios próximos.',
          '',
          'Indica cuándo no se ha podido verificar que un servicio esté abierto o disponible.'
        ]
      },
      {
        id: 'recorrido',
        label: '6. Análisis del recorrido',
        lines: [
          'Análisis del recorrido',
          '',
          'Estudia:',
          '',
          '- Tramos con mayor pendiente.',
          '- Posibles zonas complicadas.',
          '- Tramos expuestos al sol.',
          '- Zonas con sombra.',
          '- Posibles dificultades de orientación.',
          '- Cruces de carreteras.',
          '- Posibles problemas de barro o inundación.',
          '- Alternativas de recorrido, cuando existan datos suficientes.',
          '',
          'Relaciona las recomendaciones con los puntos y coordenadas de la ruta.'
        ]
      },
      {
        id: 'recomendaciones',
        label: '7. Recomendaciones',
        lines: [
          'Recomendaciones prácticas',
          '',
          'Proporciona recomendaciones sobre:',
          '',
          '- Equipamiento.',
          '- Agua necesaria.',
          '- Protección solar.',
          '- Ropa adecuada según meteorología.',
          '- Horario recomendado de salida.',
          '- Duración estimada.',
          '- Precauciones específicas.',
          '- Posibles alternativas si las condiciones meteorológicas son desfavorables.'
        ]
      },
      {
        id: 'ejecutivo',
        label: '8. Resumen ejecutivo',
        lines: [
          'Resumen ejecutivo',
          '',
          'Termina con una valoración sintética:',
          '',
          '- Interés paisajístico.',
          '- Interés cultural.',
          '- Exigencia física.',
          '- Riesgo meteorológico.',
          '- Principales precauciones.',
          '- Tres lugares que no debería perderme.',
          '',
          'Indica si recomendarías realizar la ruta en las condiciones consultadas y explica los motivos.'
        ]
      }
    ];

    const selectedIds = Array.isArray(ctx.selectedSectionIds)
      ? new Set(ctx.selectedSectionIds)
      : new Set(PROMPT_SECTIONS.map((s) => s.id));
    const chosenSections = PROMPT_SECTIONS.filter((s) => selectedIds.has(s.id));
    const customQuestion = String(ctx.customQuestion || '').trim();

    const analysisBlock = [];
    if (chosenSections.length > 0) {
      analysisBlock.push('ANÁLISIS SOLICITADO', '');
      chosenSections.forEach((sec, idx) => {
        const [title, ...rest] = sec.lines;
        analysisBlock.push(`${idx + 1}. ${title}`, ...rest, '');
      });
    }

    const questionBlock = [];
    if (customQuestion) {
      questionBlock.push(
        'PREGUNTA CONCRETA DEL USUARIO',
        '',
        customQuestion,
        ''
      );
      if (chosenSections.length === 0) {
        questionBlock.push(
          'Responde de forma directa y concisa a esta pregunta concreta apoyándote en los datos de la ruta y, si es necesario, consultando fuentes actuales en Internet.',
          ''
        );
      }
    }

    const compactLevel = Number(ctx.compactLevel) || 0;
    if (compactLevel >= 2) {
      const cPts = simplifyRoutePoints(pts, 5)
        .map((p) => fmtCoord(p.lat, p.lon))
        .filter(Boolean)
        .join('; ');
      const cGis = gisRes.items
        .slice(0, 5)
        .map((g) => `${truncate(g.name, 26)}${Number.isFinite(g.distM) ? ` (${g.distM}m)` : ''}`)
        .join(', ');
      const cMeta = [
        Number.isFinite(Number(stats.distanceKm)) ? `${Number(stats.distanceKm).toFixed(1)} km` : '',
        Number.isFinite(Number(stats.ascentM)) ? `+${Math.round(Number(stats.ascentM))}m/-${Math.round(Number(stats.descentM) || 0)}m` : '',
        durStr || '',
        route.difficulty || '',
        route.activity || '',
        typeof route.circular === 'boolean' ? (route.circular ? 'Circular' : 'Lineal') : ''
      ].filter(Boolean).join(' · ');
      const cLines = [
        `INFORME RUTA geoData: ${truncate(route.name || 'Ruta', 60)}`,
        route.placeInfo || route.zone ? `Zona: ${truncate([route.placeInfo, route.zone].filter(Boolean).join(' · '), 60)}` : '',
        `Datos: ${cMeta}`,
        firstPt ? `Inicio: ${fmtCoord(firstPt.lat, firstPt.lon)}${lastPt ? ` | Fin: ${fmtCoord(lastPt.lat, lastPt.lon)}` : ''}` : '',
        cPts ? `Track: ${cPts}` : '',
        cGis ? `POIs: ${cGis}` : '',
        chosenSections.length ? `Analiza: ${chosenSections.map((s) => s.label).join(', ')}` : '',
        customQuestion ? `Pregunta: ${customQuestion}` : '',
        'Usa fuentes oficiales, incluye enlaces clicables y fotos si hay, sin inventar datos.'
      ].filter(Boolean);
      return {
        prompt: cLines.join('\n'),
        stats: {
          gisCount: gisRes.items.length,
          totalGis: gisRes.totalEligible,
          radiusM,
          trackPts: simplified.length,
          hasCoords: Boolean(firstPt),
          sectionsCount: chosenSections.length,
          hasQuestion: Boolean(customQuestion)
        }
      };
    }

    if (compactLevel === 1) {
      const cPts = simplifyRoutePoints(pts, 10)
        .map((p) => {
          const c = fmtCoord(p.lat, p.lon);
          if (!c) return null;
          return Number.isFinite(Number(p.ele)) ? `${c}(${Math.round(Number(p.ele))}m)` : c;
        })
        .filter(Boolean)
        .join('; ');
      const cGis = gisRes.items
        .slice(0, 10)
        .map((g) => `- ${truncate(g.name, 40)} [${g.category || g.type || 'POI'}]${Number.isFinite(g.distM) ? ` ${g.distM}m` : ''}${g.coord ? ` (${g.coord})` : ''}`);
      const cMeta = [
        Number.isFinite(Number(stats.distanceKm)) ? `${Number(stats.distanceKm).toFixed(2)} km` : '',
        Number.isFinite(Number(stats.ascentM)) ? `+${Math.round(Number(stats.ascentM))}m / -${Math.round(Number(stats.descentM) || 0)}m` : '',
        Number.isFinite(Number(stats.minEle)) && Number.isFinite(Number(stats.maxEle)) ? `Cota ${Math.round(stats.minEle)}-${Math.round(stats.maxEle)}m` : '',
        durStr ? `Dur ${durStr}` : '',
        Number.isFinite(Number(stats.avgSpeedKmh)) && Number(stats.avgSpeedKmh) > 0 ? `${Number(stats.avgSpeedKmh).toFixed(1)} km/h` : '',
        route.difficulty ? `Dif ${route.difficulty}` : '',
        route.activity || '',
        typeof route.circular === 'boolean' ? (route.circular ? 'Circular' : 'Lineal') : ''
      ].filter(Boolean).join(' · ');
      const secShort = {
        resumen: 'Resumen, dificultad y particularidades.',
        meteo: 'Meteorología actual (temp, lluvia, viento, sol).',
        alertas: 'Alertas oficiales AEMET, incendios o cierres.',
        lugares: 'Lugares de interés próximos con enlaces.',
        servicios: 'Agua, aparcamiento y servicios.',
        recorrido: 'Pendientes, sombra/sol y orientación.',
        recomendaciones: 'Equipamiento, agua y horario.',
        ejecutivo: 'Valoración final y 3 imprescindibles.'
      };
      const cLines = [
        'INFORME INTELIGENTE DE RUTA (geoData)',
        'Actúa como experto en senderismo, geografía, patrimonio y meteorología.',
        `Ruta: ${route.name || 'Sin nombre'}`,
        route.placeInfo || route.zone ? `Zona: ${[route.placeInfo, route.zone].filter(Boolean).join(' · ')}` : '',
        `Métricas: ${cMeta}`,
        route.description ? `Desc: ${truncate(route.description, 220)}` : '',
        eleProfileStr ? `Perfil: ${eleProfileStr}` : '',
        firstPt ? `Inicio: ${fmtCoord(firstPt.lat, firstPt.lon)}${lastPt ? ` | Fin: ${fmtCoord(lastPt.lat, lastPt.lon)}` : ''}` : '',
        cPts ? `Track(${simplifyRoutePoints(pts, 10).length}): ${cPts}` : '',
        cGis.length ? `GIS/POIs:\n${cGis.join('\n')}` : '',
        posLines.length ? `Estado: ${truncate(posLines.join(' | '), 220)}` : '',
        chosenSections.length ? `Analiza:\n${chosenSections.map((s, i) => `${i + 1}. ${secShort[s.id] || s.lines[0]}`).join('\n')}` : '',
        customQuestion ? `Pregunta: ${customQuestion}` : '',
        'Usa fuentes oficiales, no inventes datos, incluye coords (lat, lon) y enlaces/fotos Markdown (![título](url), [fuente](url)) si están disponibles. Sé conciso.'
      ].filter(Boolean);
      return {
        prompt: cLines.join('\n'),
        stats: {
          gisCount: gisRes.items.length,
          totalGis: gisRes.totalEligible,
          radiusM,
          trackPts: simplified.length,
          hasCoords: Boolean(firstPt),
          sectionsCount: chosenSections.length,
          hasQuestion: Boolean(customQuestion)
        }
      };
    }

    const prompt = [
      'INFORME INTELIGENTE DE RUTA',
      '',
      'Actúa como un experto en senderismo, turismo de naturaleza, geografía, patrimonio cultural, meteorología y seguridad en actividades al aire libre.',
      '',
      'Quiero que analices la siguiente ruta utilizando los datos proporcionados por geoData.',
      '',
      'No te limites a describir el recorrido. Investiga información complementaria actualizada cuando sea posible y proporciona recomendaciones prácticas para realizar la actividad.',
      '',
      'DATOS DE LA RUTA',
      '',
      ...routeLines,
      '',
      'ELEMENTOS GIS DISPONIBLES',
      '',
      ...gisLines,
      '',
      'POSICIÓN Y SEGUIMIENTO',
      '',
      ...posLines,
      '',
      ...analysisBlock,
      ...questionBlock,
      'CRITERIOS DE FIABILIDAD',
      '',
      '- No inventes información.',
      '- Distingue los datos de geoData de la información obtenida en Internet.',
      '- Utiliza fuentes oficiales para meteorología, alertas y restricciones.',
      '- Incluye enlaces a las fuentes consultadas.',
      '- Indica la fecha y hora de consulta.',
      '- Señala las estimaciones y su grado de confianza.',
      '- Si no encuentras información fiable, dilo expresamente.',
      '- No confundas proximidad geográfica con acceso real desde el sendero.',
      '',
      chosenSections.length > 0
        ? 'El informe debe ser práctico, descriptivo y adaptado a la ruta concreta, evitando explicaciones genéricas sobre senderismo y conciso para que se pueda visualizar en una o dos pantallas de PC.'
        : 'La respuesta debe ser práctica, directa y adaptada a la ruta concreta.',
      '',
      'Nota: Puedes modificar las preguntas anteriores o añadir otras concretas según lo que necesites antes de enviarlo.'
    ].join('\n');

    return {
      prompt,
      stats: {
        gisCount: gisRes.items.length,
        totalGis: gisRes.totalEligible,
        radiusM,
        trackPts: simplified.length,
        hasCoords: Boolean(firstPt),
        sectionsCount: chosenSections.length,
        hasQuestion: Boolean(customQuestion)
      }
    };
  }

  const PROMPT_SECTION_DEFS = [
    { id: 'resumen', label: '1. Resumen general' },
    { id: 'meteo', label: '2. Meteorología' },
    { id: 'alertas', label: '3. Alertas y seguridad' },
    { id: 'lugares', label: '4. Lugares interesantes' },
    { id: 'servicios', label: '5. Servicios y logística' },
    { id: 'recorrido', label: '6. Análisis del recorrido' },
    { id: 'recomendaciones', label: '7. Recomendaciones' },
    { id: 'ejecutivo', label: '8. Resumen ejecutivo' }
  ];

  async function copyPromptToClipboard(text, bridge) {
    let copied = false;
    if (bridge && typeof bridge.copyToClipboard === 'function') {
      try {
        copied = Boolean(bridge.copyToClipboard(text));
      } catch (_) {}
    }
    if (!copied && global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
      try {
        await global.navigator.clipboard.writeText(text);
        copied = true;
      } catch (_) {}
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (_) {}
    }
    return copied;
  }

  async function readClipboardText(bridge) {
    if (bridge && typeof bridge.readClipboardText === 'function') {
      try {
        const nativeTxt = bridge.readClipboardText();
        if (typeof nativeTxt === 'string' && nativeTxt.trim()) return nativeTxt;
      } catch (_) {}
    }
    if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.readText === 'function') {
      try {
        const webTxt = await global.navigator.clipboard.readText();
        if (typeof webTxt === 'string') return webTxt;
      } catch (_) {}
    }
    return '';
  }

  function cleanAiArtifacts(rawText) {
    let text = String(rawText || '').replace(/\r\n?/g, '\n');
    // Convert ChatGPT entity chips like \uE200entity\uE202["attraction","Doñana",...]\uE201 to plain label
    text = text.replace(/\uE200entity\uE202\[([^\]]*)\]\uE201/g, (_, inner) => {
      const strs = [];
      inner.replace(/"((?:\\.|[^"\\])*)"/g, (__, s) => {
        try { strs.push(JSON.parse(`"${s}"`)); } catch (_) { strs.push(s); }
        return '';
      });
      return strs.length >= 2 ? strs[1] : (strs[0] || '');
    });
    // Strip remaining ChatGPT private-use tokens (cite, navlist, etc.)
    text = text.replace(/\uE200[^\uE201]*\uE201/g, '');
    text = text.replace(/[\uE200-\uE2FF]/g, '');
    // Strip citation markers like 【4:0†source】 or citeturn0search1 / turn0search2
    text = text.replace(/【[^】]*†[^】]*】/g, '');
    text = text.replace(/\bcite(?:turn\d+[a-z]+\d+)+\b/gi, '');
    text = text.replace(/\[?turn\d+(?:search|news|image|view)\d+\]?/gi, '');
    // Remove utm_source=chatgpt.com tracking parameters cleanly
    text = text.replace(/([?&])utm_source=chatgpt\.com(&?)/gi, (_, sep, amp) => (sep === '?' && amp ? '?' : ''));
    return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function extractMapCoordsFromUrl(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u) return null;
    const valid = (lat, lon, zoom) => {
      const la = Number(lat);
      const lo = Number(lon);
      if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
      if (Math.abs(la) > 85 || Math.abs(lo) > 180) return null;
      const z = Number.isFinite(Number(zoom)) ? Math.max(5, Math.min(18, Math.round(Number(zoom)))) : 14;
      return { lat: la, lon: lo, zoom: z };
    };
    let m;
    // OpenStreetMap hash #map=Z/lat/lon
    m = u.match(/openstreetmap\.org\/[^#]*#map=(\d{1,2})\/(-?\d{1,2}(?:\.\d+)?)\/(-?\d{1,3}(?:\.\d+)?)/i);
    if (m) return valid(m[2], m[3], m[1]);
    // OpenStreetMap mlat=...&mlon=...
    const mlat = u.match(/[?&]mlat=(-?\d{1,2}(?:\.\d+)?)/i);
    const mlon = u.match(/[?&]mlon=(-?\d{1,3}(?:\.\d+)?)/i);
    if (mlat && mlon) {
      const mz = u.match(/[?&]zoom=(\d{1,2})/i);
      return valid(mlat[1], mlon[1], mz ? mz[1] : 14);
    }
    // Google Maps exact pin !3dLAT!4dLON
    m = u.match(/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/i);
    if (m) {
      const gz = u.match(/@-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?,(\d{1,2})(?:\.\d+)?z/i);
      return valid(m[1], m[2], gz ? gz[1] : 14);
    }
    // Google Maps viewport @lat,lon,Zz
    m = u.match(/@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)(?:,(\d{1,2})(?:\.\d+)?z)?/i);
    if (m) return valid(m[1], m[2], m[3] || 14);
    // Google Maps ?q=lat,lon / ?query=lat,lon / ?ll=lat,lon
    m = u.match(/(?:google\.[^/\s]+\/maps|maps\.google\.|maps\.app\.goo\.gl)[^?\s]*\?(?:[^#\s]*&)?(?:q|query|ll|destination)=(-?\d{1,2}(?:\.\d+)?)(?:%2C|,|\s+)(-?\d{1,3}(?:\.\d+)?)/i);
    if (m) return valid(m[1], m[2], 14);
    // geo:lat,lon URI
    m = u.match(/^geo:(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/i);
    if (m) return valid(m[1], m[2], 14);
    return null;
  }

  function isMapLikeUrl(url) {
    return /^geo:/i.test(url) || /google\.[^/\s]+\/maps|maps\.google\.|openstreetmap\.org/i.test(url);
  }

  function buildOsmTileInfo(lat, lon, zoom = 14) {
    const z = Math.max(5, Math.min(18, Math.round(Number(zoom) || 14)));
    const n = Math.pow(2, z);
    const xFloat = ((lon + 180) / 360) * n;
    const latRad = (lat * Math.PI) / 180;
    const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
    const tx = Math.floor(xFloat);
    const ty = Math.floor(yFloat);
    const fx = xFloat - tx;
    const fy = yFloat - ty;
    return { z, n, tx, ty, fx, fy };
  }

  function renderInlineMiniMapHtml({ lat, lon, zoom = 14, label = '', url = '' }) {
    const info = buildOsmTileInfo(lat, lon, zoom);
    const { z, n, tx, ty, fx, fy } = info;
    const dxs = fx < 0.5 ? [-1, 0, 1] : [0, 1, -1];
    const xs = dxs.slice(0, 2);
    const dys = [0];
    if (fy < 0.25 && ty > 0) dys.push(-1);
    else if (fy > 0.75 && ty + 1 < n) dys.push(1);
    const tilesHtml = [];
    for (const dx of xs) {
      for (const dy of dys) {
        const rx = ((tx + dx) % n + n) % n;
        const ry = ty + dy;
        if (ry < 0 || ry >= n) continue;
        const leftPx = Math.round((dx - fx) * 256);
        const topPx = Math.round((dy - fy) * 256);
        const src = `https://tile.openstreetmap.org/${z}/${rx}/${ry}.png`;
        tilesHtml.push(
          `<img class="cmt-minimap-tile" src="${escHtml(src)}" alt="" loading="lazy" style="left:${leftPx}px;top:${topPx}px" onerror="this.style.display='none'" />`
        );
      }
    }
    const coordStr = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    const lblText = label ? String(label).trim().slice(0, 48) : coordStr;
    const safeExtUrl = /^https?:\/\//i.test(String(url || '').trim()) ? String(url).trim() : '';
    return `<div class="cmt-minimap-card">
      <div class="cmt-minimap-viewport" onclick="window.__focusMapAtCoord && window.__focusMapAtCoord(${lat.toFixed(5)}, ${lon.toFixed(5)}, this.getAttribute('data-map-lbl') || '')" data-map-lbl="${escHtml(lblText)}">
        <div class="cmt-minimap-anchor">${tilesHtml.join('')}</div>
        <div class="cmt-minimap-pin" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="24" height="24"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" fill="#dc2626" stroke="#fff" stroke-width="1.5"/><circle cx="12" cy="9" r="2.7" fill="#fff"/></svg>
        </div>
        <span class="cmt-minimap-coords mono">${escHtml(coordStr)}</span>
      </div>
      <div class="cmt-minimap-bar">
        <span class="cmt-minimap-lbl">📍 ${escHtml(lblText)}</span>
        <div class="cmt-minimap-acts">
          <button type="button" class="cmt-minimap-btn" data-map-lbl="${escHtml(lblText)}" onclick="window.__focusMapAtCoord && window.__focusMapAtCoord(${lat.toFixed(5)}, ${lon.toFixed(5)}, this.getAttribute('data-map-lbl') || '')">🎯 Ver aquí</button>
          ${safeExtUrl ? `<a class="cmt-minimap-btn" href="${escHtml(safeExtUrl)}" target="_blank" rel="noopener noreferrer">🗺 Abrir</a>` : ''}
        </div>
      </div>
    </div>`;
  }

  function htmlToMarkdown(html) {
    if (!html || typeof DOMParser === 'undefined') return '';
    try {
      const doc = new DOMParser().parseFromString(String(html), 'text/html');
      const skipTags = new Set(['SCRIPT', 'STYLE', 'SVG', 'NOSCRIPT', 'IFRAME', 'BUTTON']);
      const nodeToMd = (node) => {
        if (!node) return '';
        if (node.nodeType === 3) return node.nodeValue || '';
        if (node.nodeType !== 1) return '';
        const tag = node.tagName.toUpperCase();
        if (skipTags.has(tag)) return '';
        if (tag === 'BR') return '\n';
        if (tag === 'HR') return '\n\n---\n\n';
        if (tag === 'IMG') {
          const src = String(node.getAttribute('src') || '').trim();
          if (/^(https?:\/\/|data:image\/)/i.test(src)) {
            const alt = String(node.getAttribute('alt') || 'Foto').replace(/[\[\]]/g, '').trim().slice(0, 80);
            return `\n\n![${alt}](${src})\n\n`;
          }
          return '';
        }
        if (tag === 'TABLE') {
          const rows = Array.from(node.querySelectorAll('tr'));
          if (!rows.length) return '';
          const mdRows = rows.map((tr) => {
            const cells = Array.from(tr.querySelectorAll('th,td')).map((td) =>
              nodeChildrenToMd(td).replace(/\s*\n+\s*/g, ' ').replace(/\|/g, '/').trim()
            );
            return `| ${cells.join(' | ')} |`;
          });
          if (mdRows.length >= 1) {
            const colCount = Math.max(1, rows[0].querySelectorAll('th,td').length);
            const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
            mdRows.splice(1, 0, sep);
          }
          return `\n\n${mdRows.join('\n')}\n\n`;
        }
        if (tag === 'UL' || tag === 'OL') {
          const items = Array.from(node.children).filter((ch) => ch.tagName && ch.tagName.toUpperCase() === 'LI');
          const lines = items.map((li, idx) => {
            const body = nodeChildrenToMd(li).replace(/\n{2,}/g, '\n').trim();
            return tag === 'OL' ? `${idx + 1}. ${body}` : `- ${body}`;
          });
          return `\n\n${lines.join('\n')}\n\n`;
        }
        if (tag === 'A') {
          const href = String(node.getAttribute('href') || '').trim();
          const inner = nodeChildrenToMd(node).trim();
          if (/^(https?:\/\/|geo:)/i.test(href)) {
            return inner ? `[${inner}](${href})` : href;
          }
          return inner;
        }
        if (/^H[1-6]$/.test(tag)) {
          const lvl = Math.min(4, Math.max(1, Number(tag[1]) || 3));
          const inner = nodeChildrenToMd(node).trim();
          return inner ? `\n\n${'#'.repeat(lvl)} ${inner}\n\n` : '';
        }
        if (tag === 'STRONG' || tag === 'B') {
          const inner = nodeChildrenToMd(node).trim();
          return inner ? `**${inner}**` : '';
        }
        if (tag === 'EM' || tag === 'I') {
          const inner = nodeChildrenToMd(node).trim();
          return inner ? `*${inner}*` : '';
        }
        if (tag === 'CODE') {
          const inner = node.textContent || '';
          return node.parentElement && node.parentElement.tagName.toUpperCase() === 'PRE' ? inner : `\`${inner}\``;
        }
        if (tag === 'PRE') {
          return `\n\n\`\`\`\n${String(node.textContent || '').trim()}\n\`\`\`\n\n`;
        }
        if (tag === 'BLOCKQUOTE') {
          const inner = nodeChildrenToMd(node).trim();
          return inner ? `\n\n${inner.split('\n').map((l) => `> ${l}`).join('\n')}\n\n` : '';
        }
        const inner = nodeChildrenToMd(node);
        if (tag === 'P' || tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'FIGURE') {
          return `\n\n${inner.trim()}\n\n`;
        }
        return inner;
      };
      const nodeChildrenToMd = (el) => Array.from(el.childNodes || []).map(nodeToMd).join('');
      return cleanAiArtifacts(nodeChildrenToMd(doc.body));
    } catch (_) {
      return '';
    }
  }

  async function readClipboardRich(bridge) {
    const plain = await readClipboardText(bridge);
    const hasMdMarkers = /^#{1,4}\s/m.test(plain)
      || /\*\*[^*]+\*\*/.test(plain)
      || /!\[[^\]]*\]\(/.test(plain)
      || /\[[^\]]+\]\(https?:\/\//i.test(plain);
    if (hasMdMarkers) return plain;

    let html = '';
    if (bridge && typeof bridge.readClipboardHtml === 'function') {
      try {
        const nativeHtml = bridge.readClipboardHtml();
        if (typeof nativeHtml === 'string' && nativeHtml.trim()) html = nativeHtml;
      } catch (_) {}
    }
    if (html && /<(img|a\s|h[1-4]|strong|b|table|li)\b/i.test(html)) {
      const md = htmlToMarkdown(html);
      if (md && md.trim()) return md;
    }
    return plain;
  }

  function stripMarkdownToPlainText(rawText) {
    let text = cleanAiArtifacts(rawText);
    if (!text) return '';
    // Images -> alt text only
    text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt) => (alt ? String(alt).trim() : ''));
    // Links -> label only
    text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label) => String(label || '').trim());
    // Fenced code blocks markers
    text = text.replace(/```[a-z0-9_-]*\n?/gi, '').replace(/```/g, '');
    // Table separator rows
    text = text.replace(/^\|?[\s:-]+\|[\s|:-]*$/gm, '');
    // Table pipes to separator dot
    text = text.replace(/^\|\s*(.+?)\s*\|$/gm, (_, row) => row.split('|').map((c) => c.trim()).filter(Boolean).join(' · '));
    // Headings, quotes, horizontal rules
    text = text.replace(/^#{1,6}\s+/gm, '');
    text = text.replace(/^>\s?/gm, '');
    text = text.replace(/^[-*_]{3,}\s*$/gm, '');
    // Bullet markers keep subtle dot
    text = text.replace(/^[ \t]*[-*]\s+/gm, '• ');
    // Inline emphasis & code
    text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
    text = text.replace(/__([^_]+)__/g, '$1');
    text = text.replace(/~~([^~]+)~~/g, '$1');
    text = text.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1$2');
    text = text.replace(/`([^`]+)`/g, '$1');
    return text.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  function parseAiMultimediaReply(rawText, opts = {}) {
    const preserveMarkdown = opts.preserveMarkdown !== false;
    let text = cleanAiArtifacts(rawText);
    const imageUrls = [];
    const seenImg = new Set();
    const links = [];
    const seenLink = new Set();
    const maps = [];
    const seenMap = new Set();

    const pushImg = (u) => {
      const clean = String(u || '').trim().replace(/[),.;]+$/, '');
      if (!/^(https?:\/\/|data:image\/)/i.test(clean) || seenImg.has(clean)) return;
      seenImg.add(clean);
      imageUrls.push(clean);
    };
    const pushMap = (label, u) => {
      const coords = extractMapCoordsFromUrl(u);
      if (!coords) return;
      const key = `${coords.lat.toFixed(4)},${coords.lon.toFixed(4)}`;
      if (seenMap.has(key)) return;
      seenMap.add(key);
      maps.push({ ...coords, label: String(label || '').trim(), url: u });
    };
    const pushLink = (label, u) => {
      const clean = String(u || '').trim().replace(/[),.;]+$/, '');
      if (!/^https?:\/\//i.test(clean) || seenImg.has(clean) || seenLink.has(clean)) return;
      seenLink.add(clean);
      let lbl = String(label || '').trim();
      if (!lbl) {
        try { lbl = new URL(clean).hostname.replace(/^www\./, ''); } catch (_) { lbl = 'Enlace'; }
      }
      links.push({ label: lbl.slice(0, 70), url: clean });
      if (isMapLikeUrl(clean)) pushMap(lbl, clean);
    };

    // 1. Markdown images ![alt](url)
    text = text.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/gi, (full, alt, url) => {
      const clean = url.replace(/[),.;]+$/, '');
      pushImg(clean);
      return preserveMarkdown ? `![${alt}](${clean})` : (alt ? String(alt).trim() : '');
    });

    // 2. Markdown links [label](url) — skip leading '!' so Markdown images aren't double-matched
    text = text.replace(/(^|[^!])\[([^\]]+)\]\(((?:https?:\/\/|geo:)[^\s)]+)\)/gi, (full, pre, label, url) => {
      const clean = url.replace(/[),.;]+$/, '');
      if (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(clean)) {
        pushImg(clean);
        return preserveMarkdown ? `${pre}\n![${label}](${clean})\n` : `${pre}${label ? String(label).trim() : ''}`;
      }
      if (/^geo:/i.test(clean)) pushMap(label, clean);
      else pushLink(label, clean);
      return preserveMarkdown ? `${pre}[${label}](${clean})` : `${pre}${String(label || '').trim()}`;
    });

    // 3. Bare URLs (image or link or standalone map)
    if (preserveMarkdown) {
      text = text.replace(/^(https?:\/\/[^\s<>"')\]}]+\.(?:jpe?g|png|webp|gif)(?:\?[^\s<>"')\]}]*)?)\s*$/gim, (_, rawUrl) => {
        const clean = rawUrl.replace(/[),.;]+$/, '');
        pushImg(clean);
        return `![Foto](${clean})`;
      });
    }
    const bareRe = /https?:\/\/[^\s<>"')\]}]+/gi;
    const bareMatches = text.match(bareRe) || [];
    bareMatches.forEach((rawUrl) => {
      const clean = rawUrl.replace(/[),.;]+$/, '');
      if (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(clean)) {
        pushImg(clean);
      } else {
        pushLink('', clean);
      }
    });

    const cleanText = text
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    return { text: cleanText, imageUrls, links, maps };
  }

  function renderCommentMarkdownHtml(rawText, opts = {}) {
    const photos = Array.isArray(opts.photos) ? opts.photos : [];
    const routeMapThumb = typeof opts.routeMapThumb === 'string' ? opts.routeMapThumb.trim() : '';
    const maxInlineMaps = Number.isFinite(Number(opts.maxInlineMaps)) ? Math.max(0, Number(opts.maxInlineMaps)) : 4;
    const rawPois = Array.isArray(opts.pois) ? opts.pois : [];
    const autoAttachPoiPhotos = opts.autoAttachPoiPhotos !== false;
    const usedInlinePhotos = new Set();
    const usedInlineLinks = new Set();
    const usedMapKeys = new Set();
    let inlineMapCount = 0;

    const clean = cleanAiArtifacts(rawText);
    if (!clean) return { html: '', usedInlinePhotos, usedInlineLinks, inlineMapCount };

    const normMatch = (txt) =>
      String(txt || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const extractPoiPhotos = (p) => {
      const seen = new Set();
      const list = [];
      const add = (x) => {
        const s = typeof x === 'string' ? x.trim() : (x && typeof x === 'object' ? String(x.dataUrl || x.src || x.url || '').trim() : '');
        if (s && !seen.has(s)) { seen.add(s); list.push(s); }
      };
      if (!p) return list;
      add(p.photo);
      if (Array.isArray(p.photos)) p.photos.forEach(add);
      if (Array.isArray(p.comments)) {
        p.comments.forEach((cm) => {
          if (!cm) return;
          add(cm.photo);
          if (Array.isArray(cm.photos)) cm.photos.forEach(add);
        });
      }
      return list;
    };

    // Build deduplicated index of route + library POIs that have photos (longest name first)
    const poiEntries = [];
    const seenPoiNorm = new Set();
    rawPois.forEach((p) => {
      if (!p || !p.name) return;
      const pPhotos = extractPoiPhotos(p);
      if (!pPhotos.length) return;
      const nName = normMatch(p.name);
      if (nName.length < 4 || seenPoiNorm.has(nName)) return;
      seenPoiNorm.add(nName);
      poiEntries.push({
        name: String(p.name).trim(),
        normName: nName,
        photos: pPhotos,
        fromLibrary: Boolean(p.fromLibrary || p.isLibRef || p.libraryPoiId || p.source === 'library')
      });
    });
    poiEntries.sort((a, b) => b.normName.length - a.normName.length);

    const shownPoiEntries = new Set();
    let pendingHeadingPoi = null;

    const findMatchingPois = (textSnippet, limit = 2) => {
      if (!autoAttachPoiPhotos || !poiEntries.length || !textSnippet) return [];
      const hay = ` ${normMatch(textSnippet)} `;
      if (hay.length < 6) return [];
      const found = [];
      for (const entry of poiEntries) {
        if (shownPoiEntries.has(entry.normName)) continue;
        if (hay.includes(` ${entry.normName} `)) {
          found.push(entry);
          if (found.length >= limit) break;
        }
      }
      return found;
    };

    const renderPoiPhotoFiguresHtml = (entry) => {
      if (!entry || shownPoiEntries.has(entry.normName)) return '';
      shownPoiEntries.add(entry.normName);
      const figs = [];
      for (const src of entry.photos.slice(0, 2)) {
        if (!src || usedInlinePhotos.has(src)) continue;
        usedInlinePhotos.add(src);
        const cap = `${entry.name}${entry.fromLibrary ? ' · 📚 Biblioteca' : ''}`;
        figs.push(
          `<figure class="cmt-md-fig"><img src="${escHtml(src)}" alt="${escHtml(cap)}" loading="lazy" data-lb-title="${escHtml(cap)}" data-lb-src="${escHtml(src)}" onclick="window.__openDirectPhotoLightbox && window.__openDirectPhotoLightbox(this.getAttribute('data-lb-title'), this.getAttribute('data-lb-src'))" /><figcaption>📍 ${escHtml(cap)}</figcaption></figure>`
        );
      }
      return figs.join('');
    };

    const resolveImgSrc = (rawSrc) => {
      const s = String(rawSrc || '').trim();
      if (/^photo:(\d+)$/i.test(s)) {
        const idx = Number(s.slice(6)) - 1;
        return idx >= 0 && idx < photos.length ? String(photos[idx] || '').trim() : '';
      }
      if (/^poi:(.+)$/i.test(s)) {
        const ref = s.slice(4).trim();
        if (/^\d+$/.test(ref)) {
          const idx = Number(ref) - 1;
          const p = rawPois[idx];
          const pList = extractPoiPhotos(p);
          return pList[0] || '';
        }
        const nRef = normMatch(ref);
        const match = poiEntries.find((e) => e.normName === nRef || e.normName.includes(nRef) || nRef.includes(e.normName));
        return match && match.photos[0] ? match.photos[0] : '';
      }
      if (/^route-map$/i.test(s)) return routeMapThumb;
      if (/^(https?:\/\/|data:image\/|thumbs\/)/i.test(s)) return s;
      return '';
    };

    const queueMapIfValid = (coords, label, url, outArr) => {
      if (!coords || inlineMapCount >= maxInlineMaps) return false;
      const key = `${coords.lat.toFixed(4)},${coords.lon.toFixed(4)}`;
      if (usedMapKeys.has(key)) return false;
      usedMapKeys.add(key);
      inlineMapCount++;
      outArr.push(renderInlineMiniMapHtml({ ...coords, label, url }));
      return true;
    };

    const formatInline = (str, blockMaps) => {
      const tokens = [];
      const put = (html) => {
        const idx = tokens.length;
        tokens.push(html);
        return `\u0000T${idx}\u0000`;
      };
      let s = String(str || '');

      // 1. Inline images ![alt](src)
      s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, rawSrc) => {
        const src = resolveImgSrc(rawSrc);
        if (!src) return alt ? escHtml(alt) : '';
        usedInlinePhotos.add(src);
        const cap = String(alt || '').trim();
        return put(
          `<figure class="cmt-md-fig"><img src="${escHtml(src)}" alt="${escHtml(cap || 'Foto')}" loading="lazy" data-lb-title="${escHtml(cap || 'Foto')}" data-lb-src="${escHtml(src)}" onclick="window.__openDirectPhotoLightbox && window.__openDirectPhotoLightbox(this.getAttribute('data-lb-title'), this.getAttribute('data-lb-src'))" />${cap ? `<figcaption>${escHtml(cap)}</figcaption>` : ''}</figure>`
        );
      });

      // 2. Inline links [label](url)
      s = s.replace(/\[([^\]]+)\]\(((?:https?:\/\/|geo:)[^)\s]+)\)/gi, (_, label, rawUrl) => {
        const cleanUrl = rawUrl.replace(/[),.;]+$/, '');
        const lbl = String(label || '').trim();
        if (/^(https?:\/\/|data:image\/)/i.test(cleanUrl) && /\.(jpe?g|png|webp|gif)(\?|$)/i.test(cleanUrl)) {
          usedInlinePhotos.add(cleanUrl);
          return put(
            `<figure class="cmt-md-fig"><img src="${escHtml(cleanUrl)}" alt="${escHtml(lbl || 'Foto')}" loading="lazy" data-lb-title="${escHtml(lbl || 'Foto')}" data-lb-src="${escHtml(cleanUrl)}" onclick="window.__openDirectPhotoLightbox && window.__openDirectPhotoLightbox(this.getAttribute('data-lb-title'), this.getAttribute('data-lb-src'))" />${lbl ? `<figcaption>${escHtml(lbl)}</figcaption>` : ''}</figure>`
          );
        }
        const coords = extractMapCoordsFromUrl(cleanUrl);
        if (coords && blockMaps) {
          usedInlineLinks.add(cleanUrl);
          queueMapIfValid(coords, lbl, /^https?:\/\//i.test(cleanUrl) ? cleanUrl : '', blockMaps);
        }
        if (/^geo:/i.test(cleanUrl)) {
          if (coords) {
            return put(`<button type="button" class="cmt-coord-chip" data-map-lbl="${escHtml(lbl)}" onclick="window.__focusMapAtCoord && window.__focusMapAtCoord(${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}, this.getAttribute('data-map-lbl') || '')">📍 ${escHtml(lbl || `${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`)}</button>`);
          }
          return escHtml(lbl);
        }
        usedInlineLinks.add(cleanUrl);
        return put(`<a class="cmt-md-link" href="${escHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer">${escHtml(lbl || cleanUrl)}</a>`);
      });

      // 3. Inline code `...`
      s = s.replace(/`([^`\n]+)`/g, (_, code) => put(`<code class="cmt-md-icode">${escHtml(code)}</code>`));

      // 4. Bare URLs
      s = s.replace(/https?:\/\/[^\s<>"')\]}]+/gi, (rawUrl) => {
        const cleanUrl = rawUrl.replace(/[),.;]+$/, '');
        const trail = rawUrl.slice(cleanUrl.length);
        if (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(cleanUrl)) {
          usedInlinePhotos.add(cleanUrl);
          return put(
            `<figure class="cmt-md-fig"><img src="${escHtml(cleanUrl)}" alt="Foto" loading="lazy" data-lb-title="Foto" data-lb-src="${escHtml(cleanUrl)}" onclick="window.__openDirectPhotoLightbox && window.__openDirectPhotoLightbox(this.getAttribute('data-lb-title'), this.getAttribute('data-lb-src'))" /></figure>`
          ) + trail;
        }
        const coords = extractMapCoordsFromUrl(cleanUrl);
        let shortLbl = cleanUrl;
        try { shortLbl = new URL(cleanUrl).hostname.replace(/^www\./, ''); } catch (_) {}
        if (coords && blockMaps) {
          queueMapIfValid(coords, '', cleanUrl, blockMaps);
          shortLbl = `Ver mapa (${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)})`;
        }
        usedInlineLinks.add(cleanUrl);
        return put(`<a class="cmt-md-link" href="${escHtml(cleanUrl)}" target="_blank" rel="noopener noreferrer">${escHtml(shortLbl)}</a>`) + trail;
      });

      // 5. Bare coordinates (lat, lon) outside URLs/tokens
      s = s.replace(/(^|[\s(])(-?\d{1,2}\.\d{3,6})\s*,\s*(-?\d{1,3}\.\d{3,6})(?=[\s).,;]|$)/g, (full, pre, la, lo) => {
        const lat = Number(la);
        const lon = Number(lo);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return full;
        if (blockMaps) queueMapIfValid({ lat, lon, zoom: 14 }, '', '', blockMaps);
        return pre + put(`<button type="button" class="cmt-coord-chip" onclick="window.__focusMapAtCoord && window.__focusMapAtCoord(${lat.toFixed(5)}, ${lon.toFixed(5)}, '')">📍 ${escHtml(`${lat.toFixed(4)}, ${lon.toFixed(4)}`)}</button>`);
      });

      // Escape remaining plain text then apply inline formatting
      let h = escHtml(s);
      h = h.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      h = h.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
      h = h.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
      h = h.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

      // Restore protected HTML tokens
      h = h.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] || '');
      return h;
    };

    const lines = clean.split('\n');
    const out = [];
    let i = 0;

    const flushPendingHeadingPoi = () => {
      if (pendingHeadingPoi) {
        const figHtml = renderPoiPhotoFiguresHtml(pendingHeadingPoi);
        if (figHtml) out.push(figHtml);
        pendingHeadingPoi = null;
      }
    };

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) { i++; continue; }

      // Fenced code block
      if (/^```/.test(trimmed)) {
        const codeLines = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        out.push(`<pre class="cmt-md-code"><code>${escHtml(codeLines.join('\n'))}</code></pre>`);
        continue;
      }

      // Horizontal rule
      if (/^[-*_]{3,}\s*$/.test(trimmed)) {
        flushPendingHeadingPoi();
        out.push('<hr class="cmt-md-hr" />');
        i++;
        continue;
      }

      // Heading
      const hm = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (hm) {
        flushPendingHeadingPoi();
        const lvl = hm[1].length;
        const bm = [];
        out.push(`<h4 class="cmt-md-h cmt-md-h${lvl}">${formatInline(hm[2], bm)}</h4>`);
        if (bm.length) out.push(bm.join(''));
        const hMatches = findMatchingPois(hm[2], 1);
        if (hMatches.length) pendingHeadingPoi = hMatches[0];
        i++;
        continue;
      }

      // Standalone image line ![alt](src)
      const im = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/);
      if (im) {
        const src = resolveImgSrc(im[2]);
        if (src) {
          usedInlinePhotos.add(src);
          const cap = String(im[1] || '').trim();
          out.push(`<figure class="cmt-md-fig"><img src="${escHtml(src)}" alt="${escHtml(cap || 'Foto')}" loading="lazy" data-lb-title="${escHtml(cap || 'Foto')}" data-lb-src="${escHtml(src)}" onclick="window.__openDirectPhotoLightbox && window.__openDirectPhotoLightbox(this.getAttribute('data-lb-title'), this.getAttribute('data-lb-src'))" />${cap ? `<figcaption>${escHtml(cap)}</figcaption>` : ''}</figure>`);
        }
        i++;
        continue;
      }

      // Standalone map link line [label](map-url) or bare map URL
      const smLink = trimmed.match(/^\[([^\]]+)\]\(((?:https?:\/\/|geo:)[^)\s]+)\)\s*$/i);
      const smBare = !smLink && /^(https?:\/\/|geo:)\S+$/i.test(trimmed) ? [trimmed, '', trimmed] : null;
      if (smLink || smBare) {
        const lbl = (smLink ? smLink[1] : '').trim();
        const url = (smLink ? smLink[2] : smBare[2]).replace(/[),.;]+$/, '');
        const coords = extractMapCoordsFromUrl(url);
        if (coords) {
          const bm = [];
          if (/^https?:\/\//i.test(url)) usedInlineLinks.add(url);
          if (queueMapIfValid(coords, lbl, /^https?:\/\//i.test(url) ? url : '', bm)) {
            out.push(bm.join(''));
            i++;
            continue;
          }
        }
      }

      // Markdown table
      if (trimmed.includes('|') && i + 1 < lines.length && /^\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())) {
        const parseRow = (r) => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
        const headCells = parseRow(line);
        const bodyRows = [];
        i += 2;
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          bodyRows.push(parseRow(lines[i]));
          i++;
        }
        const bm = [];
        const thead = `<thead><tr>${headCells.map((c) => `<th>${formatInline(c, bm)}</th>`).join('')}</tr></thead>`;
        const tbody = `<tbody>${bodyRows.map((row) => `<tr>${row.map((c) => `<td>${formatInline(c, bm)}</td>`).join('')}</tr>`).join('')}</tbody>`;
        out.push(`<div class="cmt-md-table-wrap"><table class="cmt-md-table">${thead}${tbody}</table></div>`);
        if (bm.length) out.push(bm.join(''));
        flushPendingHeadingPoi();
        continue;
      }

      // Blockquote
      if (/^>\s?/.test(trimmed)) {
        const qLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
          qLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        const bm = [];
        out.push(`<blockquote class="cmt-md-quote">${qLines.map((ql) => formatInline(ql, bm)).join('<br>')}</blockquote>`);
        if (bm.length) out.push(bm.join(''));
        continue;
      }

      // Unordered list
      if (/^[-*•]\s+/.test(trimmed)) {
        const items = [];
        const bm = [];
        while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*•]\s+/, '').trim());
          i++;
        }
        out.push(`<ul class="cmt-md-list">${items.map((it) => `<li>${formatInline(it, bm)}</li>`).join('')}</ul>`);
        if (bm.length) out.push(bm.join(''));
        flushPendingHeadingPoi();
        findMatchingPois(items.join(' '), 3).forEach((mPoi) => {
          const figHtml = renderPoiPhotoFiguresHtml(mPoi);
          if (figHtml) out.push(figHtml);
        });
        continue;
      }

      // Ordered list
      if (/^\d+[.)]\s+/.test(trimmed)) {
        const items = [];
        const bm = [];
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+[.)]\s+/, '').trim());
          i++;
        }
        out.push(`<ol class="cmt-md-list">${items.map((it) => `<li>${formatInline(it, bm)}</li>`).join('')}</ol>`);
        if (bm.length) out.push(bm.join(''));
        flushPendingHeadingPoi();
        findMatchingPois(items.join(' '), 3).forEach((mPoi) => {
          const figHtml = renderPoiPhotoFiguresHtml(mPoi);
          if (figHtml) out.push(figHtml);
        });
        continue;
      }

      // Paragraph (merge consecutive plain lines)
      const pLines = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        if (!cur || /^```/.test(cur) || /^#{1,4}\s+/.test(cur) || /^[-*_]{3,}\s*$/.test(cur)
          || /^>\s?/.test(cur) || /^[-*•]\s+/.test(cur) || /^\d+[.)]\s+/.test(cur)
          || /^!\[[^\]]*\]\([^)\s]+\)\s*$/.test(cur)
          || (cur.includes('|') && i + 1 < lines.length && /^\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim()))) {
          break;
        }
        pLines.push(cur);
        i++;
      }
      const bm = [];
      out.push(`<p class="cmt-md-p">${pLines.map((pl) => formatInline(pl, bm)).join('<br>')}</p>`);
      if (bm.length) out.push(bm.join(''));
      flushPendingHeadingPoi();
      findMatchingPois(pLines.join(' '), 2).forEach((mPoi) => {
        const figHtml = renderPoiPhotoFiguresHtml(mPoi);
        if (figHtml) out.push(figHtml);
      });
    }
    flushPendingHeadingPoi();

    return { html: out.join(''), usedInlinePhotos, usedInlineLinks, inlineMapCount };
  }

  const MAX_AI_URL_LENGTH = 7600;

  function buildCompactTextFallback(fullText, maxRawChars = 4200) {
    const collapsed = String(fullText || '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (collapsed.length <= maxRawChars) return collapsed;
    const footerMarkers = ['GEODATA_FILTER', 'FILTRO PARA BIBLIOTECA', 'ANÁLISIS SOLICITADO', 'PREGUNTA CONCRETA'];
    let footerStart = -1;
    for (const mk of footerMarkers) {
      const idx = collapsed.indexOf(mk);
      if (idx > 0 && (footerStart === -1 || idx < footerStart)) footerStart = idx;
    }
    if (footerStart > 0) {
      const footer = collapsed.slice(footerStart);
      if (footer.length < maxRawChars - 500) {
        const headBudget = maxRawChars - footer.length - 30;
        return `${collapsed.slice(0, headBudget).trim()}\n...\n${footer}`;
      }
    }
    return `${collapsed.slice(0, maxRawChars - 10).trim()}\n...`;
  }

  function bindAiReturnClipboardWatcher({ modal, bridge, getState, onClipboard, readClip }) {
    if (!modal || typeof onClipboard !== 'function') return;
    if (typeof modal._cleanupReturnWatcher === 'function') {
      try { modal._cleanupReturnWatcher(); } catch (_) {}
    }
    const reader = typeof readClip === 'function' ? readClip : () => readClipboardText(bridge);
    let checking = false;
    const checkClip = async () => {
      if (checking) return;
      const st = typeof getState === 'function' ? getState() : null;
      if (!st || !st.awaitingReturn || !modal.classList.contains('open')) return;
      checking = true;
      try {
        let clip = await reader();
        if (!clip || !clip.trim()) {
          await new Promise((r) => setTimeout(r, 250));
          clip = await reader();
        }
        const trimmed = String(clip || '').trim();
        if (!trimmed) return;
        if (st.lastSentPrompt && trimmed === st.lastSentPrompt.trim()) return;
        if (st.lastAutoPasted && trimmed === st.lastAutoPasted.trim()) return;
        const consumed = Boolean(onClipboard(trimmed));
        if (consumed) {
          st.lastAutoPasted = trimmed;
          st.awaitingReturn = false;
        }
      } catch (_) {} finally {
        checking = false;
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') checkClip();
    };
    const onFocus = () => checkClip();
    const onNativeFocus = () => checkClip();
    document.addEventListener('visibilitychange', onVis);
    global.addEventListener('focus', onFocus);
    global.addEventListener('geodata-app-focus', onNativeFocus);
    modal._cleanupReturnWatcher = () => {
      document.removeEventListener('visibilitychange', onVis);
      global.removeEventListener('focus', onFocus);
      global.removeEventListener('geodata-app-focus', onNativeFocus);
    };
  }

  function buildAiLaunchUrl(baseUrl, promptText, pasteInUrl = true) {
    const clean = String(baseUrl || '').trim() || DEFAULT_AI_URL;
    const safeUrl = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    const cleanPrompt = String(promptText || '').trim();
    if (!pasteInUrl || !cleanPrompt) {
      return { url: safeUrl, pastedInUrl: false, reason: 'disabled' };
    }
    if (safeUrl.includes('{prompt}')) {
      const candidate = safeUrl.replace(/\{prompt\}/g, encodeURIComponent(cleanPrompt));
      if (candidate.length <= MAX_AI_URL_LENGTH) {
        return { url: candidate, pastedInUrl: true, reason: 'ok' };
      }
      const stripped = safeUrl.replace(/[?&][^=&]*=\{prompt\}/g, '').replace(/\{prompt\}/g, '');
      return { url: stripped || DEFAULT_AI_URL, pastedInUrl: false, reason: 'too_long' };
    }
    let parsed;
    try {
      parsed = new URL(safeUrl);
    } catch (_) {
      return { url: safeUrl, pastedInUrl: false, reason: 'unsupported_host' };
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'chatgpt.com' || host === 'www.chatgpt.com' || host === 'chat.openai.com') {
      parsed.searchParams.set('q', cleanPrompt);
    } else if (host === 'claude.ai' || host === 'www.claude.ai') {
      if (!parsed.pathname || parsed.pathname === '/') parsed.pathname = '/new';
      parsed.searchParams.set('q', cleanPrompt);
    } else if (host === 'perplexity.ai' || host === 'www.perplexity.ai') {
      if (!parsed.pathname || parsed.pathname === '/') parsed.pathname = '/search';
      parsed.searchParams.set('q', cleanPrompt);
    } else if (host === 'copilot.microsoft.com') {
      parsed.searchParams.set('q', cleanPrompt);
    } else {
      return { url: safeUrl, pastedInUrl: false, reason: 'unsupported_host' };
    }
    const candidate = parsed.toString();
    if (candidate.length <= MAX_AI_URL_LENGTH) {
      return { url: candidate, pastedInUrl: true, reason: 'ok' };
    }
    return { url: safeUrl, pastedInUrl: false, reason: 'too_long' };
  }

  function formatAiLaunchToast(label, copied, launchRes) {
    if (!copied) {
      return '⚠️ No se pudo copiar automáticamente; selecciónalo en la vista previa.';
    }
    if (!launchRes || !launchRes.opened) {
      return '✅ Contexto copiado. Abre tu navegador si no se lanzó automáticamente.';
    }
    if (launchRes.pastedInUrl && launchRes.usedCompactUrl) {
      return `✅ ${label} completo copiado y versión compacta pre-rellenada en la URL de la IA.`;
    }
    if (launchRes.pastedInUrl) {
      return `✅ ${label} copiado y pre-rellenado en la URL de la IA.`;
    }
    if (launchRes.reason === 'too_long') {
      return `✅ ${label} completo copiado al portapapeles (sin recortar; supera el límite de URL). Pégalo en tu IA.`;
    }
    return `✅ ${label} copiado al portapapeles. Pégalo en la conversación de tu IA.`;
  }

  function launchAiUrl(url, bridge, opts = {}) {
    const { promptText = '', useExternalBrowser = false, pasteInUrl = true, fallbackPrompts = [] } = opts || {};
    let built = buildAiLaunchUrl(url, promptText, pasteInUrl);
    let usedCompactUrl = false;
    if (pasteInUrl && built.reason === 'too_long' && Array.isArray(fallbackPrompts) && fallbackPrompts.length > 0) {
      for (const fb of fallbackPrompts) {
        if (!fb) continue;
        const attempt = buildAiLaunchUrl(url, fb, true);
        if (attempt.pastedInUrl) {
          built = attempt;
          usedCompactUrl = true;
          break;
        }
      }
    }
    const finalUrl = built.url;
    let opened = false;
    if (bridge && typeof bridge.openAiBrowser === 'function') {
      try {
        opened = Boolean(bridge.openAiBrowser(finalUrl, Boolean(useExternalBrowser)));
      } catch (_) {}
    } else if (bridge && typeof bridge.openExternalUrl === 'function') {
      try {
        opened = Boolean(bridge.openExternalUrl(finalUrl, true));
      } catch (_) {}
    } else {
      try {
        global.open(finalUrl, '_blank', 'noopener,noreferrer');
        opened = true;
      } catch (_) {}
    }
    return { opened, pastedInUrl: built.pastedInUrl, usedCompactUrl, reason: built.reason, finalUrl };
  }

  function ensureAiPromptModal() {
    let modal = document.getElementById('aiPromptModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'aiPromptModal';
    modal.className = 'modal-backdrop';
    modal.style.zIndex = '9850';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="modal-card" style="max-width:480px;width:calc(100% - 20px);max-height:90vh;overflow-y:auto">
        <div class="modal-header">
          <span class="modal-title">🤖 Analizar ruta con IA</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btnCloseAiPromptModal" aria-label="Cerrar">✕</button>
        </div>
        <div id="aiPromptModalBody" style="font-size:12px;line-height:1.45"></div>
      </div>`;
    document.body.appendChild(modal);
    modal.querySelector('#btnCloseAiPromptModal').addEventListener('click', () => {
      modal.classList.remove('open');
    });
    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) modal.classList.remove('open');
    });
    return modal;
  }

  function openAiForRoute(ctx = {}) {
    const route = ctx.route;
    const toast = typeof ctx.toast === 'function' ? ctx.toast : () => {};
    if (!route) {
      toast('Selecciona primero una ruta para analizar con IA.');
      return;
    }
    const bridge = typeof ctx.getNativeBridge === 'function' ? ctx.getNativeBridge() : global.GeoDataAndroid || null;
    const settings = ctx.settings || {};
    const targetUrl = String(settings.aiUrl || DEFAULT_AI_URL).trim() || DEFAULT_AI_URL;

    const initialBuilt = buildRoutePrompt({
      ...ctx,
      selectedSectionIds: PROMPT_SECTION_DEFS.map((s) => s.id),
      customQuestion: ''
    });
    if (!initialBuilt.prompt) {
      toast('No hay datos suficientes de esta ruta para generar el prompt.');
      return;
    }

    const stats = initialBuilt.stats;
    const missingNotes = [];
    if (!stats.hasCoords) missingNotes.push('sin coordenadas');
    if (stats.gisCount === 0) missingNotes.push('sin elementos GIS cercanos');

    const modal = ensureAiPromptModal();
    const titleEl = modal.querySelector('.modal-title');
    if (titleEl) titleEl.textContent = '🤖 Analizar ruta con IA';
    const body = modal.querySelector('#aiPromptModalBody');
    if (!body) return;

    body.innerHTML = `
      <div class="mono" style="font-size:11px;color:var(--ink-secondary);margin-bottom:8px">
        Ruta: <strong>${escHtml(route.name || 'Sin nombre')}</strong> · ${stats.trackPts} pts · ${stats.gisCount}/${stats.totalGis} GIS (${stats.radiusM} m) · IA: ${escHtml(targetUrl)}${missingNotes.length ? ` · ⚠ ${escHtml(missingNotes.join(', '))}` : ''}
      </div>

      <div style="padding:8px 10px;border-radius:8px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle);margin-bottom:8px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid var(--border-subtle)">
          <strong style="font-size:11.5px">Apartados del informe</strong>
          <label class="check-row" style="margin:0;font-size:11px;font-weight:700;color:var(--accent-pine);cursor:pointer">
            <input type="checkbox" id="chkAiToggleAll" checked />
            <span>Quitar / poner todos</span>
          </label>
        </div>
        <div id="aiSectionsGrid" style="display:grid;grid-template-columns:1fr 1fr;gap:4px 8px">
          ${PROMPT_SECTION_DEFS.map(
            (s) => `<label class="check-row" style="margin:0;font-size:11px;cursor:pointer">
              <input type="checkbox" class="ai-section-chk" value="${escHtml(s.id)}" checked />
              <span>${escHtml(s.label)}</span>
            </label>`
          ).join('')}
        </div>
      </div>

      <div style="margin-bottom:8px">
        <label for="aiCustomQuestion" style="display:block;font-weight:700;font-size:11.5px;margin-bottom:3px">Pregunta concreta (opcional)</label>
        <div style="font-size:10.5px;color:var(--ink-muted);margin-bottom:4px">
          Si no quieres el informe completo, desmarca apartados y escribe preguntas concretas (ej.: <em>«¿Va a llover?, ¿hay sombra?, ¿hay un puente romano cerca?...»</em>).
        </div>
        <textarea id="aiCustomQuestion" rows="2" placeholder="Ej.: ¿Va a llover? ¿Hay sombra? ¿Hay un puente romano cerca?" style="width:100%;font-size:11.5px;padding:6px 8px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--ink-primary);resize:vertical"></textarea>
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
        <button type="button" class="btn btn-primary btn-sm" id="btnAiOpenBrowser" style="flex:1 1 auto">🌐 Abrir navegador</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnAiCopyAgain">📋 Copiar</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnAiSharePrompt">📤 Compartir</button>
      </div>

      <details id="aiRouteSaveDetails" style="margin-bottom:8px;padding:7px 9px;border-radius:8px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle);font-size:11.5px">
        <summary style="cursor:pointer;font-weight:700;color:var(--accent-pine);list-style:none;display:flex;align-items:center;justify-content:space-between;gap:6px">
          <span>📥 Guardar respuesta de la IA en esta ruta (fotos y enlaces)</span>
          <span style="font-size:10px;color:var(--ink-muted)">▾</span>
        </summary>
        <div style="margin-top:8px;display:flex;flex-direction:column;gap:6px">
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <button type="button" class="btn btn-secondary btn-sm" id="btnAiRoutePasteClip">📋 Pegar del portapapeles</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btnAiRouteInsertMap" title="Insertar el mapa de la ruta en la posición del cursor">🗺 +Mapa ruta</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btnAiRouteImportPoiPhotos" title="Añadir fotos existentes de los POIs de la ruta y de la biblioteca cercanos">📚 +Fotos POIs</button>
            <span style="font-size:10.5px;color:var(--ink-muted)">Conserva formato Markdown, fotos, tablas y minimapas en su sitio.</span>
          </div>
          <textarea id="aiRouteReplyText" rows="3" placeholder="Pega aquí la respuesta o resumen de tu conversación con la IA..." style="width:100%;font-size:11.5px;padding:6px 8px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--ink-primary);resize:vertical"></textarea>
          <div style="display:flex;gap:5px;align-items:center">
            <input type="text" id="aiRouteAddLinkInput" class="input" placeholder="Añadir enlace (Título | https://... o URL)" style="flex:1;font-size:11px;padding:4px 6px" />
            <button type="button" class="btn btn-secondary btn-sm" id="btnAiRouteAddLink" style="padding:4px 8px;flex-shrink:0">+ Enlace</button>
          </div>
          <div id="aiRouteLinksPreview" style="display:flex;flex-wrap:wrap;gap:4px"></div>
          <div style="display:flex;flex-direction:column;gap:4px">
            <label for="aiRoutePhotoInput" style="font-size:11px;font-weight:700">📷 Fotos (archivo local o URL):</label>
            <input type="file" id="aiRoutePhotoInput" class="input" accept="image/*" multiple style="font-size:11px;padding:3px 6px" />
            <div style="display:flex;gap:5px;align-items:center">
              <input type="url" id="aiRouteAddImgUrlInput" class="input" placeholder="https://.../foto.jpg" style="flex:1;font-size:11px;padding:4px 6px" />
              <button type="button" class="btn btn-secondary btn-sm" id="btnAiRouteAddImgUrl" style="padding:4px 8px;flex-shrink:0">+ Foto URL</button>
            </div>
            <div id="aiRoutePhotosPreview" style="display:flex;gap:5px;overflow-x:auto;padding-top:2px"></div>
          </div>
          <button type="button" class="btn btn-primary btn-sm btn-block" id="btnAiRouteSaveComment">💾 Añadir comentario multimedia a la ruta</button>
        </div>
      </details>

      <details style="font-size:11px">
        <summary id="aiPromptPreviewSummary" style="cursor:pointer;font-weight:700;color:var(--accent-pine);margin-bottom:4px">Ver o editar prompt completo (<span id="aiPromptCharCount">${initialBuilt.prompt.length}</span> caracteres)</summary>
        <textarea id="aiPromptPreviewText" style="width:100%;height:180px;font-size:10.5px;font-family:monospace;padding:6px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface-alt);color:var(--ink-primary)">${escHtml(initialBuilt.prompt)}</textarea>
      </details>

      <div style="font-size:10.5px;color:var(--ink-muted);margin-top:6px">
        Al pulsar «Abrir navegador» se copiarán al portapapeles los apartados marcados más tu pregunta para pegarlos en la conversación. Al volver, despliega «Guardar respuesta de la IA» para añadir fotos, enlaces y resumen a esta ruta.
      </div>
    `;

    const chkAll = body.querySelector('#chkAiToggleAll');
    const secChks = Array.from(body.querySelectorAll('.ai-section-chk'));
    const qInput = body.querySelector('#aiCustomQuestion');
    const previewTa = body.querySelector('#aiPromptPreviewText');
    const charCountEl = body.querySelector('#aiPromptCharCount');
    let previewManuallyEdited = false;

    const getSelectedIds = () => secChks.filter((c) => c.checked).map((c) => c.value);

    const buildCurrentPrompt = () =>
      buildRoutePrompt({
        ...ctx,
        selectedSectionIds: getSelectedIds(),
        customQuestion: qInput ? qInput.value : ''
      });

    const refreshPreview = () => {
      previewManuallyEdited = false;
      const { prompt: nextPrompt } = buildCurrentPrompt();
      if (previewTa) previewTa.value = nextPrompt;
      if (charCountEl) charCountEl.textContent = String(nextPrompt.length);
      if (chkAll) {
        chkAll.checked = secChks.length > 0 && secChks.every((c) => c.checked);
      }
      return nextPrompt;
    };

    const getFinalPromptText = () => {
      if (previewManuallyEdited && previewTa) return previewTa.value;
      return refreshPreview();
    };

    if (chkAll) {
      chkAll.addEventListener('change', () => {
        const checked = Boolean(chkAll.checked);
        secChks.forEach((c) => { c.checked = checked; });
        refreshPreview();
      });
    }
    secChks.forEach((c) => {
      c.addEventListener('change', refreshPreview);
    });
    if (qInput) {
      qInput.addEventListener('input', refreshPreview);
    }
    if (previewTa) {
      previewTa.addEventListener('input', () => {
        previewManuallyEdited = true;
        if (charCountEl) charCountEl.textContent = String(previewTa.value.length);
      });
    }

    const saveDetails = body.querySelector('#aiRouteSaveDetails');
    const replyTa = body.querySelector('#aiRouteReplyText');
    const addLinkIn = body.querySelector('#aiRouteAddLinkInput');
    const linksBox = body.querySelector('#aiRouteLinksPreview');
    const photoFileIn = body.querySelector('#aiRoutePhotoInput');
    const addImgUrlIn = body.querySelector('#aiRouteAddImgUrlInput');
    const photosBox = body.querySelector('#aiRoutePhotosPreview');
    const capturedLinks = [];
    const capturedPhotos = [];

    const renderCapturedLinks = () => {
      if (!linksBox) return;
      linksBox.innerHTML = capturedLinks
        .map(
          (l, idx) =>
            `<span class="cmt-link-chip" style="display:inline-flex;align-items:center;gap:4px">
              <a href="${escHtml(l.url)}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none">🔗 ${escHtml(l.label)}</a>
              <button type="button" data-ai-rm-link="${idx}" style="border:none;background:none;cursor:pointer;padding:0 2px;font-size:10px;color:var(--accent-danger)" aria-label="Quitar enlace">✕</button>
            </span>`
        )
        .join('');
      linksBox.querySelectorAll('[data-ai-rm-link]').forEach((b) => {
        b.addEventListener('click', () => {
          const idx = Number(b.dataset.aiRmLink);
          if (Number.isInteger(idx) && idx >= 0) {
            capturedLinks.splice(idx, 1);
            renderCapturedLinks();
          }
        });
      });
    };

    const insertAtCursor = (snippet) => {
      if (!replyTa || !snippet) return;
      const start = Number.isInteger(replyTa.selectionStart) ? replyTa.selectionStart : replyTa.value.length;
      const end = Number.isInteger(replyTa.selectionEnd) ? replyTa.selectionEnd : start;
      const before = replyTa.value.slice(0, start);
      const after = replyTa.value.slice(end);
      const padBefore = before && !before.endsWith('\n') ? '\n' : '';
      const padAfter = after && !after.startsWith('\n') ? '\n' : '';
      const ins = `${padBefore}${snippet}${padAfter}`;
      replyTa.value = `${before}${ins}${after}`;
      const pos = before.length + ins.length;
      try {
        replyTa.focus();
        replyTa.setSelectionRange(pos, pos);
      } catch (_) {}
    };

    const renderCapturedPhotos = () => {
      if (!photosBox) return;
      photosBox.innerHTML = capturedPhotos
        .map(
          (src, idx) =>
            `<div style="position:relative;flex-shrink:0">
              <img src="${escHtml(src)}" alt="Foto ${idx + 1}" style="height:52px;width:72px;object-fit:cover;border-radius:6px;border:1px solid var(--border-subtle);display:block" />
              <button type="button" data-ai-ins-photo="${idx}" title="Insertar esta foto en la posición del cursor" style="position:absolute;bottom:1px;left:1px;width:19px;height:19px;border-radius:99px;border:none;background:rgba(27,94,75,0.88);color:#fff;font-size:10px;line-height:1;cursor:pointer" aria-label="Insertar en texto">📌</button>
              <button type="button" data-ai-rm-photo="${idx}" style="position:absolute;top:1px;right:1px;width:18px;height:18px;border-radius:99px;border:none;background:rgba(0,0,0,0.68);color:#fff;font-size:10px;line-height:1;cursor:pointer" aria-label="Quitar foto">✕</button>
            </div>`
        )
        .join('');
      photosBox.querySelectorAll('[data-ai-ins-photo]').forEach((b) => {
        b.addEventListener('click', () => {
          const idx = Number(b.dataset.aiInsPhoto);
          if (Number.isInteger(idx) && idx >= 0 && idx < capturedPhotos.length) {
            insertAtCursor(`![Foto ${idx + 1}](photo:${idx + 1})`);
            toast(`📌 Foto ${idx + 1} insertada en el texto.`);
          }
        });
      });
      photosBox.querySelectorAll('[data-ai-rm-photo]').forEach((b) => {
        b.addEventListener('click', () => {
          const idx = Number(b.dataset.aiRmPhoto);
          if (Number.isInteger(idx) && idx >= 0) {
            capturedPhotos.splice(idx, 1);
            renderCapturedPhotos();
          }
        });
      });
    };

    const mergeLink = (label, url) => {
      const clean = String(url || '').trim();
      if (!/^https?:\/\//i.test(clean) || capturedLinks.some((x) => x.url === clean) || capturedLinks.length >= 12) return false;
      let lbl = String(label || '').trim();
      if (!lbl) {
        try { lbl = new URL(clean).hostname.replace(/^www\./, ''); } catch (_) { lbl = 'Enlace'; }
      }
      capturedLinks.push({ label: lbl.slice(0, 70), url: clean });
      return true;
    };

    const mergePhoto = (src) => {
      const clean = String(src || '').trim();
      if (!clean || capturedPhotos.includes(clean) || capturedPhotos.length >= 8) return false;
      capturedPhotos.push(clean);
      return true;
    };

    const routeReturnState = { awaitingReturn: false, lastSentPrompt: '', lastAutoPasted: '' };
    const applyPastedAiReply = (raw, { auto = false } = {}) => {
      if (!raw || !raw.trim()) return false;
      const parsed = parseAiMultimediaReply(raw, { preserveMarkdown: true });
      if (replyTa) {
        replyTa.value = (!auto && replyTa.value.trim())
          ? `${replyTa.value.trim()}\n\n${parsed.text}`
          : parsed.text;
      }
      let addedL = 0;
      let addedP = 0;
      parsed.links.forEach((l) => { if (mergeLink(l.label, l.url)) addedL++; });
      parsed.imageUrls.forEach((u) => { if (mergePhoto(u)) addedP++; });
      const mapCount = Array.isArray(parsed.maps) ? parsed.maps.length : 0;
      renderCapturedLinks();
      renderCapturedPhotos();
      if (saveDetails) {
        saveDetails.open = true;
        try { saveDetails.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {}
      }
      const mapTxt = mapCount > 0 ? `, ${mapCount} mapa${mapCount === 1 ? '' : 's'}` : '';
      toast(
        auto
          ? `📥 Respuesta IA pegada (${addedL} enlaces, ${addedP} fotos${mapTxt}). Pulsa «💾 Añadir comentario multimedia» para guardarla.`
          : `📋 Pegado: ${addedL} enlace${addedL === 1 ? '' : 's'}, ${addedP} foto${addedP === 1 ? '' : 's'}${mapTxt}.`,
        4000
      );
      return true;
    };

    bindAiReturnClipboardWatcher({
      modal,
      bridge,
      readClip: () => readClipboardRich(bridge),
      getState: () => routeReturnState,
      onClipboard: (clip) => applyPastedAiReply(clip, { auto: true })
    });

    body.querySelector('#btnAiOpenBrowser').addEventListener('click', async () => {
      const wasManualEdit = previewManuallyEdited;
      const txt = getFinalPromptText();
      const ids = getSelectedIds();
      const hasQ = Boolean(qInput && qInput.value.trim());
      if (ids.length === 0 && !hasQ && !wasManualEdit) {
        toast('Marca al menos un apartado o escribe una pregunta concreta.');
        return;
      }
      const copied = await copyPromptToClipboard(txt, bridge);
      const pasteInUrl = settings.aiPasteInUrl !== false;
      let fallbackPrompts = [];
      if (pasteInUrl) {
        if (!wasManualEdit) {
          const baseOpts = {
            ...ctx,
            selectedSectionIds: ids,
            customQuestion: qInput ? qInput.value : ''
          };
          fallbackPrompts = [
            buildRoutePrompt({ ...baseOpts, compactLevel: 1 }).prompt,
            buildRoutePrompt({ ...baseOpts, compactLevel: 2 }).prompt,
            buildCompactTextFallback(txt, 2600)
          ];
        } else {
          fallbackPrompts = [
            buildCompactTextFallback(txt, 4200),
            buildCompactTextFallback(txt, 2600)
          ];
        }
      }
      const launchRes = launchAiUrl(targetUrl, bridge, {
        promptText: txt,
        useExternalBrowser: Boolean(settings.aiUseExternalBrowser),
        pasteInUrl,
        fallbackPrompts
      });
      routeReturnState.lastSentPrompt = txt.trim();
      routeReturnState.lastAutoPasted = '';
      routeReturnState.awaitingReturn = true;
      if (saveDetails) saveDetails.open = true;
      toast(formatAiLaunchToast('Contexto', copied, launchRes), 3800);
    });

    const btnPaste = body.querySelector('#btnAiRoutePasteClip');
    if (btnPaste) {
      btnPaste.addEventListener('click', async () => {
        const raw = await readClipboardRich(bridge);
        if (!applyPastedAiReply(raw, { auto: false })) {
          toast('Portapapeles vacío o sin permiso. Mantén pulsado el cuadro para pegar manualmente.', 3200);
        }
      });
    }

    const btnInsertMap = body.querySelector('#btnAiRouteInsertMap');
    if (btnInsertMap) {
      btnInsertMap.addEventListener('click', () => {
        const thumb = typeof ctx.routeMapThumb === 'string' && ctx.routeMapThumb.trim() ? ctx.routeMapThumb.trim() : '';
        if (thumb) {
          insertAtCursor('![Mapa de la ruta](route-map)');
          toast('🗺 Mapa de la ruta insertado en el texto.');
          return;
        }
        const firstPt = route && Array.isArray(route.points) && route.points[0] ? route.points[0] : null;
        if (firstPt && Number.isFinite(Number(firstPt.lat)) && Number.isFinite(Number(firstPt.lon))) {
          const la = Number(firstPt.lat).toFixed(5);
          const lo = Number(firstPt.lon).toFixed(5);
          insertAtCursor(`[Mapa de la ruta](https://www.openstreetmap.org/?mlat=${la}&mlon=${lo}#map=14/${la}/${lo})`);
          toast('🗺 Minimapa de inicio insertado en el texto.');
        } else {
          toast('Esta ruta no tiene vista previa ni coordenadas de inicio.');
        }
      });
    }

    const btnImportPoiPhotos = body.querySelector('#btnAiRouteImportPoiPhotos');
    if (btnImportPoiPhotos) {
      btnImportPoiPhotos.addEventListener('click', () => {
        const pts = (route && ((route.analyzed && route.analyzed.points) || route.track || route.points)) || [];
        const routePois = Array.isArray(route && route.pois) ? route.pois : [];
        const libPois = Array.isArray(ctx.libraryPois) ? ctx.libraryPois : [];
        const replyNorm = String(replyTa ? replyTa.value : '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        const nearTrack = (la, lo) => {
          if (!pts.length || !Number.isFinite(Number(la)) || !Number.isFinite(Number(lo))) return false;
          const step = Math.max(1, Math.floor(pts.length / 80));
          for (let k = 0; k < pts.length; k += step) {
            const p = pts[k];
            if (!p || !Number.isFinite(Number(p.lat))) continue;
            const dLat = (Number(la) - Number(p.lat)) * 111320;
            const dLon = (Number(lo) - Number(p.lon)) * 111320 * Math.cos((Number(la) * Math.PI) / 180);
            if (Math.hypot(dLat, dLon) <= 220) return true;
          }
          return false;
        };
        const candidates = [...routePois];
        libPois.forEach((lp) => {
          if (!lp) return;
          const n = String(lp.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
          const mentioned = n.length >= 4 && replyNorm.includes(n);
          if (mentioned || nearTrack(lp.lat, lp.lon)) candidates.push(lp);
        });
        let added = 0;
        for (const p of candidates) {
          if (!p) continue;
          const list = [p.photo, ...(Array.isArray(p.photos) ? p.photos : [])].filter(Boolean);
          for (const raw of list) {
            const src = typeof raw === 'string' ? raw.trim() : (raw && typeof raw === 'object' ? String(raw.dataUrl || raw.src || raw.url || '').trim() : '');
            if (src && mergePhoto(src)) added++;
          }
        }
        renderCapturedPhotos();
        toast(added > 0 ? `📚 ${added} foto${added === 1 ? '' : 's'} de POIs/Biblioteca añadidas al comentario.` : 'No se encontraron fotos nuevas en los POIs de esta ruta o de la biblioteca cercana.');
      });
    }

    const btnAddLink = body.querySelector('#btnAiRouteAddLink');
    if (btnAddLink && addLinkIn) {
      btnAddLink.addEventListener('click', () => {
        const raw = addLinkIn.value.trim();
        if (!raw) return;
        const pipe = raw.match(/^([^|]+?)\s*\|\s*(https?:\/\/\S+)$/i);
        const md = !pipe ? raw.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/i) : null;
        let ok = false;
        if (pipe) ok = mergeLink(pipe[1], pipe[2]);
        else if (md) ok = mergeLink(md[1], md[2]);
        else ok = mergeLink('', raw);
        if (!ok) {
          toast('Introduce una URL válida que empiece por http:// o https://');
          return;
        }
        addLinkIn.value = '';
        renderCapturedLinks();
      });
    }

    const btnAddImgUrl = body.querySelector('#btnAiRouteAddImgUrl');
    if (btnAddImgUrl && addImgUrlIn) {
      btnAddImgUrl.addEventListener('click', () => {
        const raw = addImgUrlIn.value.trim();
        if (!/^https?:\/\//i.test(raw)) {
          toast('Introduce una URL de imagen válida (http:// o https://).');
          return;
        }
        if (mergePhoto(raw)) {
          addImgUrlIn.value = '';
          renderCapturedPhotos();
        }
      });
    }

    if (photoFileIn) {
      photoFileIn.addEventListener('change', async () => {
        const files = Array.from(photoFileIn.files || []);
        if (!files.length) return;
        for (const f of files) {
          if (capturedPhotos.length >= 8) break;
          try {
            let dataUrl = '';
            if (typeof ctx.compressPhotoFile === 'function') {
              dataUrl = await ctx.compressPhotoFile(f);
            } else {
              dataUrl = await new Promise((res, rej) => {
                const fr = new FileReader();
                fr.onload = () => res(String(fr.result || ''));
                fr.onerror = rej;
                fr.readAsDataURL(f);
              });
            }
            mergePhoto(dataUrl);
          } catch (err) {
            toast('No se pudo cargar una foto: ' + (err && err.message ? err.message : err));
          }
        }
        photoFileIn.value = '';
        renderCapturedPhotos();
      });
    }

    const btnSave = body.querySelector('#btnAiRouteSaveComment');
    if (btnSave) {
      btnSave.addEventListener('click', () => {
        const rawText = replyTa ? replyTa.value.trim() : '';
        const parsed = rawText ? parseAiMultimediaReply(rawText, { preserveMarkdown: true }) : null;
        // Parse any links/images pasted directly into the textarea too
        if (parsed) {
          parsed.links.forEach((l) => mergeLink(l.label, l.url));
          parsed.imageUrls.forEach((u) => mergePhoto(u));
        }
        if (typeof ctx.onSaveMultimediaComment === 'function') {
          const ok = ctx.onSaveMultimediaComment({
            text: parsed ? parsed.text : '',
            photos: [...capturedPhotos],
            links: [...capturedLinks],
            tag: 'Análisis IA'
          });
          if (ok) modal.classList.remove('open');
        }
      });
    }

    body.querySelector('#btnAiCopyAgain').addEventListener('click', async () => {
      const ok = await copyPromptToClipboard(getFinalPromptText(), bridge);
      toast(ok ? '📋 Prompt copiado al portapapeles.' : 'No se pudo copiar; selecciónalo en la vista previa.');
    });

    body.querySelector('#btnAiSharePrompt').addEventListener('click', async () => {
      const txt = getFinalPromptText();
      if (bridge && typeof bridge.shareText === 'function') {
        try {
          bridge.shareText(txt, `Analizar ruta: ${route.name || 'geoData'}`);
          return;
        } catch (_) {}
      }
      if (global.navigator && typeof global.navigator.share === 'function') {
        try {
          await global.navigator.share({ title: `Analizar ruta: ${route.name || 'geoData'}`, text: txt });
          return;
        } catch (_) {}
      }
      const ok = await copyPromptToClipboard(txt, bridge);
      toast(ok ? '📋 Prompt copiado para compartir manualmente.' : 'Copia el texto desde la vista previa.');
    });

    modal.classList.add('open');
  }

  const LIB_PROMPT_SECTIONS = [
    {
      id: 'elegir',
      label: '1. Recomendar 3 mejores',
      text: 'Recomienda las 3 mejores rutas según mis criterios y explica brevemente por qué destaca cada una.'
    },
    {
      id: 'comparar',
      label: '2. Comparar exigencia',
      text: 'Compara en una tabla compacta la exigencia física (distancia, desnivel, dificultad y tipo circular/lineal).'
    },
    {
      id: 'orden',
      label: '3. Plan / orden progresivo',
      text: 'Propón un orden recomendado para hacerlas (de menor a mayor exigencia o agrupadas por zona).'
    },
    {
      id: 'filtro',
      label: '4. Devolver filtro geoData',
      text: 'Devuelve un bloque GEODATA_FILTER listo para pegar y ejecutar en geoData con el filtro o los IDs exactos recomendados.'
    },
    {
      id: 'epoca',
      label: '5. Época, sombra y consejo',
      text: 'Indica cuál conviene más según exposición solar, época del año o logística práctica.'
    }
  ];

  const MAX_LIB_ROUTES_IN_PROMPT = 150;
  const WARN_LIB_ROUTES_THRESHOLD = 40;

  function buildLibraryPrompt(ctx = {}) {
    const routes = Array.isArray(ctx.routes) ? ctx.routes : [];
    const activeFiltersText = String(ctx.activeFiltersText || 'Sin filtros activos (Todas)').trim();
    const includeData = ctx.includeData !== false;
    const compactLevel = Number(ctx.compactLevel) || 0;
    const selectedIds = Array.isArray(ctx.selectedSectionIds)
      ? new Set(ctx.selectedSectionIds)
      : new Set(LIB_PROMPT_SECTIONS.map((s) => s.id));
    const chosen = LIB_PROMPT_SECTIONS.filter((s) => selectedIds.has(s.id));
    const customQuestion = String(ctx.customQuestion || '').trim();

    if (compactLevel >= 2) {
      const lines = ['ASISTENTE RUTAS (geoData)'];
      if (includeData) {
        const shown = routes.slice(0, MAX_LIB_ROUTES_IN_PROMPT);
        lines.push(`Filtros: ${truncate(activeFiltersText, 120)}`);
        lines.push(`RUTAS SELECCIONADAS (${shown.length}/${routes.length}):`);
        if (shown.length === 0) {
          lines.push('- Sin rutas seleccionadas.');
        } else {
          shown.forEach((r, idx) => {
            const s = ((r && r.analyzed) || {}).stats || {};
            const dist = Number.isFinite(Number(s.distanceKm)) ? `${Number(s.distanceKm).toFixed(1)}km` : '?';
            const asc = Number.isFinite(Number(s.ascentM)) ? `+${Math.round(Number(s.ascentM))}m` : '?';
            const tipo = r.circular ? 'Circ' : 'Lin';
            const zone = truncate([r.placeInfo, r.zone].filter(Boolean).join('/'), 28);
            lines.push(`${idx + 1}.[${r.id}] ${truncate(r.name, 38)} (${zone || '-'}·${r.activity || 'send'}·${tipo}·${r.difficulty || 'Media'}) ${dist} ${asc}`);
          });
        }
      } else {
        lines.push('MODO FILTRO (sin rutas)');
      }
      if (chosen.length > 0) {
        lines.push(`Consulta: ${chosen.map((s) => s.label).join('; ')}`);
      }
      if (customQuestion) {
        lines.push(`Criterio: ${customQuestion}`);
      }
      lines.push('Responde breve con bloque GEODATA_FILTER (texto/actividad/circular/dist_min/dist_max/subida_max/dificultad/ids) ... END_GEODATA_FILTER. No inventes IDs.');
      return {
        prompt: lines.join('\n'),
        stats: {
          totalRoutes: routes.length,
          includedRoutes: includeData ? Math.min(routes.length, MAX_LIB_ROUTES_IN_PROMPT) : 0,
          includeData
        }
      };
    }

    if (compactLevel === 1) {
      const lines = [
        'ASISTENTE DE SELECCIÓN DE RUTAS (geoData)',
        'Actúa como experto en senderismo, ciclismo y rutas al aire libre.'
      ];
      if (includeData) {
        const shown = routes.slice(0, MAX_LIB_ROUTES_IN_PROMPT);
        lines.push(`Filtros: ${activeFiltersText}`);
        lines.push(`RUTAS SELECCIONADAS (${shown.length}/${routes.length}):`);
        if (shown.length === 0) {
          lines.push('- No hay rutas seleccionadas.');
        } else {
          shown.forEach((r, idx) => {
            const s = ((r && r.analyzed) || {}).stats || {};
            const dist = Number.isFinite(Number(s.distanceKm)) ? `${Number(s.distanceKm).toFixed(1)} km` : '?';
            const asc = Number.isFinite(Number(s.ascentM)) ? `+${Math.round(Number(s.ascentM))} m` : '?';
            const desc = Number.isFinite(Number(s.descentM)) ? `-${Math.round(Number(s.descentM))} m` : '';
            const dur = fmtDuration(s.durationMin) || '';
            const tipo = r.circular ? 'Circular' : 'Lineal';
            const zone = truncate([r.placeInfo, r.zone].filter(Boolean).join(' · '), 40);
            const poisArr = Array.isArray(r.pois) ? r.pois : [];
            const poisStr = poisArr.length
              ? ` POIs: ${poisArr.slice(0, 3).map((p) => truncate(p.name, 20)).join(', ')}`
              : '';
            const descStr = truncate(r.description, 60);
            const meta = [dist, `${asc}${desc ? '/' + desc : ''}`, dur].filter(Boolean).join(' · ');
            lines.push(`${idx + 1}. [${r.id}] ${truncate(r.name, 46)} (${zone || '-'} · ${r.activity || 'senderismo'} · ${tipo} · ${r.difficulty || 'Media'}) — ${meta}${descStr ? ` · ${descStr}` : ''}${poisStr}`);
          });
        }
      } else {
        lines.push('MODO CONSULTA PARA CONSTRUIR FILTRO (sin listado de rutas).');
      }
      if (chosen.length > 0) {
        lines.push(`Pido: ${chosen.map((s) => s.text).join(' ')}`);
      }
      if (customQuestion) {
        lines.push(`Criterio: ${customQuestion}`);
      }
      lines.push('Incluye al final:\nGEODATA_FILTER\ntexto:\nactividad: all|senderismo|correr|bici\ncircular: si|no\ndist_min:\ndist_max:\nsubida_max:\ndificultad: Baja|Media|Alta\nids:\nEND_GEODATA_FILTER\nSé conciso. No inventes IDs.');
      return {
        prompt: lines.join('\n'),
        stats: {
          totalRoutes: routes.length,
          includedRoutes: includeData ? Math.min(routes.length, MAX_LIB_ROUTES_IN_PROMPT) : 0,
          includeData
        }
      };
    }

    const lines = [
      'ASISTENTE DE SELECCIÓN Y FILTRADO DE RUTAS (geoData)',
      '',
      'Actúa como un experto en senderismo, ciclismo y planificación de rutas al aire libre.',
      ''
    ];

    if (includeData) {
      const shown = routes.slice(0, MAX_LIB_ROUTES_IN_PROMPT);
      lines.push('FILTROS ACTIVOS EN BIBLIOTECA', '', `- ${activeFiltersText}`, '');
      lines.push(
        `RUTAS SELECCIONADAS (mostrando ${shown.length} de ${routes.length} con contexto detallado: métricas, perfil/tramos, POIs y comentarios):`,
        ''
      );
      if (shown.length === 0) {
        lines.push('- No hay rutas seleccionadas.');
      } else {
        const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};
        shown.forEach((r, idx) => {
          const an = (r && r.analyzed) || {};
          const s = an.stats || {};
          const pts = Array.isArray(an.points) ? an.points : Array.isArray(r.track) ? r.track : [];
          const dist = Number.isFinite(Number(s.distanceKm)) ? `${Number(s.distanceKm).toFixed(1)} km` : '?';
          const asc = Number.isFinite(Number(s.ascentM)) ? `+${Math.round(Number(s.ascentM))} m` : '?';
          const desc = Number.isFinite(Number(s.descentM)) ? `-${Math.round(Number(s.descentM))} m` : '';
          const cota = Number.isFinite(Number(s.minEle)) && Number.isFinite(Number(s.maxEle)) ? `${Math.round(s.minEle)}–${Math.round(s.maxEle)} m` : '';
          const dur = fmtDuration(s.durationMin) || '';
          const vel = Number.isFinite(Number(s.avgSpeedKmh)) && Number(s.avgSpeedKmh) > 0 ? `${Number(s.avgSpeedKmh).toFixed(1)} km/h` : '';
          const tipo = r.circular ? 'Circular' : 'Lineal';
          const zone = [r.placeInfo, r.zone].filter(Boolean).join(' · ');

          // Perfil/tramos resumidos (4 hitos) y pendiente máxima si existen datos
          let tramosStr = '';
          if (pts.length >= 2) {
            let maxG = -Infinity;
            let eleValid = 0;
            for (let i = 0; i < pts.length; i++) {
              if (Number.isFinite(Number(pts[i] && pts[i].ele))) eleValid++;
              const g = Number(pts[i] && pts[i].gradePct);
              if (Number.isFinite(g) && g > maxG) maxG = g;
            }
            const partsT = [];
            if (eleValid >= 2) {
              const segs = [];
              for (let k = 0; k <= 3; k++) {
                const p = pts[Math.round(((pts.length - 1) * k) / 3)];
                if (p && Number.isFinite(Number(p.ele))) {
                  const kmLbl = Number.isFinite(Number(p.distKm)) ? `${Number(p.distKm).toFixed(1)}km` : `${Math.round((k / 3) * 100)}%`;
                  segs.push(`${kmLbl}:${Math.round(Number(p.ele))}m`);
                }
              }
              if (segs.length) partsT.push(`Tramos ${segs.join('→')}`);
            }
            if (Number.isFinite(maxG) && maxG > 0) partsT.push(`Pend.máx +${maxG.toFixed(1)}%`);
            if (pts[0]) partsT.push(`Inicio ${fmtCoord(pts[0].lat, pts[0].lon)}`);
            tramosStr = partsT.join(' · ');
          }

          const catNames = Array.isArray(r._catNames) && r._catNames.length
            ? r._catNames.filter(Boolean).join(', ')
            : Array.isArray(r.categories) && r.categories.length
              ? r.categories.map((c) => (typeof c === 'string' ? c : (c && c.name) || '')).filter(Boolean).join(', ')
              : '';
          const execCount = Number(r._execCount || 0) || 0;

          const poisArr = Array.isArray(r.pois) ? r.pois : [];
          const poisStr = poisArr.length
            ? `POIs(${poisArr.length}): ${poisArr
                .slice(0, 12)
                .map((p) => {
                  const cl = (cats[p.category] && cats[p.category].label) || p.category || '';
                  return cl ? `${truncate(p.name, 32)}[${cl}]` : truncate(p.name, 32);
                })
                .join(', ')}${poisArr.length > 12 ? ` (+${poisArr.length - 12})` : ''}`
            : '';

          const cmtsArr = Array.isArray(r.comments) ? r.comments : [];
          const cmtsStr = cmtsArr.length
            ? `Comentarios(${cmtsArr.length}): ${cmtsArr
                .slice(0, 4)
                .map((c) => truncate(c && c.text, 120))
                .filter(Boolean)
                .join(' | ')}`
            : '';

          const descStr = [truncate(r.description, 320), truncate(r.tips, 180)].filter(Boolean).join(' · ');
          const metaParts = [
            dist,
            `${asc}${desc ? '/' + desc : ''}`,
            cota ? `Cota ${cota}` : '',
            dur,
            vel,
            execCount > 0 ? `${execCount} rec.` : ''
          ].filter(Boolean).join(' · ');
          const hdrExtra = [zone || 'Sin zona', catNames ? `Cat:${catNames}` : '', r.activity || 'senderismo', tipo, r.difficulty || 'Media'].filter(Boolean).join(' · ');
          const extraParts = [tramosStr, descStr ? `Info: ${descStr}` : '', poisStr, cmtsStr].filter(Boolean).join(' | ');

          const rawRouteBlock = `${idx + 1}. [${r.id}] ${truncate(r.name, 72)} (${hdrExtra}) — ${metaParts}${extraParts ? `\n   ${extraParts}` : ''}`;
          lines.push(limitWords(rawRouteBlock, 100));
        });
        if (routes.length > MAX_LIB_ROUTES_IN_PROMPT) {
          lines.push(
            `... (${routes.length - MAX_LIB_ROUTES_IN_PROMPT} rutas adicionales omitidas por límite de ${MAX_LIB_ROUTES_IN_PROMPT}; sugiere criterios de filtro si hace falta acotar más).`
          );
        }
      }
      lines.push('');
    } else {
      lines.push(
        'MODO CONSULTA PARA CONSTRUIR FILTRO (SIN LISTADO DE RUTAS)',
        '',
        '- No se adjuntan filtros activos ni listado de rutas. Construye y devuélveme directamente el bloque GEODATA_FILTER adecuado al criterio que te indico abajo para pegarlo y ejecutarlo en geoData.',
        ''
      );
    }

    if (chosen.length > 0) {
      lines.push('QUÉ NECESITO', '');
      chosen.forEach((sec, idx) => {
        lines.push(`${idx + 1}. ${sec.text}`);
      });
      lines.push('');
    }

    if (customQuestion) {
      lines.push('CRITERIO / PREGUNTA CONCRETA', '', customQuestion, '');
    }

    lines.push(
      'FORMATO DE FILTRO APLICABLE EN GEODATA (incluye este bloque al final para poder pegarlo y ejecutarlo automáticamente; omite las líneas que no apliquen):',
      '',
      'GEODATA_FILTER',
      'texto: palabra clave opcional',
      'actividad: all | senderismo | correr | bici',
      'circular: si | no',
      'dist_min: 0',
      'dist_max: 20',
      'subida_max: 500',
      'dificultad: Baja | Media | Alta',
      'ids: id_ruta_1, id_ruta_2',
      'END_GEODATA_FILTER',
      '',
      'Sé conciso y práctico (que quepa en 1 pantalla). No inventes IDs que no estén en la lista.'
    );

    return {
      prompt: lines.join('\n'),
      stats: {
        totalRoutes: routes.length,
        includedRoutes: includeData ? Math.min(routes.length, MAX_LIB_ROUTES_IN_PROMPT) : 0,
        includeData
      }
    };
  }

  function parseAiFilterResponse(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return null;
    const match = text.match(/GEODATA_FILTER([\s\S]*?)END_GEODATA_FILTER/i);
    const body = match ? match[1] : text;
    const out = {};
    let foundAny = false;
    body.split(/\r?\n/).forEach((line) => {
      const m = line.match(/^\s*[-*]?\s*([a-zA-Z_]+)\s*:\s*(.+?)\s*$/);
      if (!m) return;
      const key = m[1].toLowerCase();
      const val = m[2].trim();
      if (!val || /^ningun|ninguna|n\/a|opcional|-$/i.test(val)) return;
      if (key === 'texto' || key === 'text' || key === 'buscar') {
        out.texto = val;
        foundAny = true;
      } else if (key === 'actividad' || key === 'activity' || key === 'tipo') {
        const low = normText(val);
        if (low.includes('bici')) out.actividad = 'bici';
        else if (low.includes('corr')) out.actividad = 'correr';
        else if (low.includes('send') || low.includes('andar') || low.includes('pie')) out.actividad = 'senderismo';
        else if (low === 'all' || low === 'todas' || low === 'todos') out.actividad = 'all';
        if (out.actividad) foundAny = true;
      } else if (key === 'circular') {
        const low = normText(val);
        if (low === 'si' || low === 'true' || low === 'yes') { out.circular = true; foundAny = true; }
        else if (low === 'no' || low === 'false' || low === 'lineal') { out.circular = false; foundAny = true; }
      } else if (key === 'dist_min' || key === 'min_km') {
        const n = parseFloat(val.replace(',', '.'));
        if (Number.isFinite(n) && n >= 0) { out.distMin = n; foundAny = true; }
      } else if (key === 'dist_max' || key === 'max_km') {
        const n = parseFloat(val.replace(',', '.'));
        if (Number.isFinite(n) && n > 0) { out.distMax = n; foundAny = true; }
      } else if (key === 'subida_max' || key === 'ascent_max' || key === 'desnivel_max') {
        const n = parseFloat(val.replace(',', '.'));
        if (Number.isFinite(n) && n >= 0) { out.subidaMax = n; foundAny = true; }
      } else if (key === 'dificultad' || key === 'difficulty') {
        const low = normText(val);
        if (low.includes('baja')) { out.dificultad = 'Baja'; foundAny = true; }
        else if (low.includes('alta')) { out.dificultad = 'Alta'; foundAny = true; }
        else if (low.includes('media')) { out.dificultad = 'Media'; foundAny = true; }
      } else if (key === 'ids' || key === 'rutas') {
        const arr = val.split(/[,\s;]+/).map((s) => s.trim().replace(/^[\[\("'`]+|[\]\)"'`\.]+$/g, '')).filter((s) => s.length >= 2 && !/^id_ruta_/i.test(s));
        if (arr.length > 0) { out.ids = arr; foundAny = true; }
      }
    });
    return foundAny ? out : null;
  }

  function ensureAiLibraryModal() {
    let modal = document.getElementById('aiLibraryModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'aiLibraryModal';
    modal.className = 'modal-backdrop';
    modal.style.zIndex = '9855';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="modal-card" style="max-width:500px;width:calc(100% - 20px);max-height:90vh;overflow-y:auto">
        <div class="modal-header">
          <span class="modal-title">🤖 Asistente IA · Biblioteca</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btnCloseAiLibraryModal" aria-label="Cerrar">✕</button>
        </div>
        <div id="aiLibraryModalBody" style="font-size:12px;line-height:1.45"></div>
      </div>`;
    document.body.appendChild(modal);
    modal.querySelector('#btnCloseAiLibraryModal').addEventListener('click', () => {
      modal.classList.remove('open');
    });
    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) modal.classList.remove('open');
    });
    return modal;
  }

  function renderAiModeSwitcherHtml(ctx) {
    const sw = ctx && ctx.aiModeSwitcher;
    if (!sw || typeof sw.onSwitch !== 'function') return '';
    const act = sw.active || 'routes';
    const tabs = [
      { id: 'routes', label: '🗺 Rutas' },
      { id: 'pois', label: '📍 POIs' },
      { id: 'live', label: '🧭 En vivo' }
    ];
    return `<div class="ai-mode-switcher" style="display:flex;gap:4px;margin-bottom:8px;padding:3px;border-radius:8px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle)">
      ${tabs.map((t) => `<button type="button" class="btn ${act === t.id ? 'btn-primary' : 'btn-ghost'} btn-sm" data-ai-switch-mode="${t.id}" style="flex:1;padding:5px 6px;font-size:11.5px;font-weight:700">${t.label}</button>`).join('')}
    </div>`;
  }

  function bindAiModeSwitcher(body, modal, ctx) {
    const sw = ctx && ctx.aiModeSwitcher;
    if (!sw || typeof sw.onSwitch !== 'function' || !body) return;
    body.querySelectorAll('[data-ai-switch-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.aiSwitchMode;
        if (!nextMode || nextMode === sw.active) return;
        if (modal) modal.classList.remove('open');
        sw.onSwitch(nextMode);
      });
    });
  }

  function openAiForLibrary(ctx = {}) {
    const toast = typeof ctx.toast === 'function' ? ctx.toast : () => {};
    const bridge = typeof ctx.getNativeBridge === 'function' ? ctx.getNativeBridge() : global.GeoDataAndroid || null;
    const settings = ctx.settings || {};
    const targetUrl = String(settings.aiUrl || DEFAULT_AI_URL).trim() || DEFAULT_AI_URL;
    const routes = Array.isArray(ctx.routes) ? ctx.routes : [];

    let initialIncludeData = true;
    let emptyModeGuided = false;
    if (routes.length === 0) {
      initialIncludeData = false;
      emptyModeGuided = true;
    } else if (routes.length > WARN_LIB_ROUTES_THRESHOLD) {
      const msg =
        `Hay ${routes.length} rutas seleccionadas. A partir de ${WARN_LIB_ROUTES_THRESHOLD} el texto es largo y se copiará completo al portapapeles (sin recortar, hasta ${MAX_LIB_ROUTES_IN_PROMPT} rutas) para pegarlo en tu IA.\n\n` +
        `• Aceptar: continuar con las rutas seleccionadas (hasta ${MAX_LIB_ROUTES_IN_PROMPT}, hasta 100 palabras/ruta).\n` +
        `• Cancelar: abrir en vacío para construir primero un filtro.`;
      const goWithRoutes = typeof global.confirm === 'function' ? global.confirm(msg) : true;
      if (!goWithRoutes) {
        initialIncludeData = false;
        emptyModeGuided = true;
      }
    }

    const defaultLibSecs = emptyModeGuided ? ['filtro'] : LIB_PROMPT_SECTIONS.map((s) => s.id);
    const initial = buildLibraryPrompt({
      ...ctx,
      includeData: initialIncludeData,
      selectedSectionIds: defaultLibSecs,
      customQuestion: ''
    });

    const modal = ensureAiLibraryModal();
    const body = modal.querySelector('#aiLibraryModalBody');
    if (!body) return;

    const warnBannerHtml =
      routes.length === 0
        ? `<div id="aiLibNoSelectedWarn" style="padding:6px 8px;border-radius:7px;background:rgba(59,130,246,0.12);border:1px solid #3b82f6;font-size:11px;margin-bottom:7px">
            ℹ️ <strong>No hay rutas seleccionadas</strong> (checkbox) en Biblioteca. Marca una o varias rutas (o «Todas») para analizarlas, o usa el modo en vacío para construir un filtro.
          </div>`
        : routes.length > WARN_LIB_ROUTES_THRESHOLD
          ? `<div id="aiLibManyRoutesWarn" style="padding:6px 8px;border-radius:7px;background:rgba(200,90,50,0.14);border:1px solid #c85a32;font-size:11px;margin-bottom:7px">
              ⚠️ <strong>${routes.length} rutas:</strong> se incluirá el contexto completo (hasta ${MAX_LIB_ROUTES_IN_PROMPT} rutas, máx. 100 palabras/ruta). Si supera el límite de URL se copiará íntegro al portapapeles para pegarlo en la IA.${emptyModeGuided ? ' <strong>Modo en vacío activado:</strong> escribe abajo tu criterio para generar un filtro.' : ''}
            </div>`
          : '';

    body.innerHTML = `
      ${renderAiModeSwitcherHtml(ctx)}
      <div class="mono" style="font-size:11px;color:var(--ink-secondary);margin-bottom:6px">
        Rutas seleccionadas: <strong>${routes.length}</strong>${routes.length > MAX_LIB_ROUTES_IN_PROMPT ? ` (envía máx. ${MAX_LIB_ROUTES_IN_PROMPT})` : ''} · IA: ${escHtml(targetUrl)}
      </div>
      ${warnBannerHtml}

      <label class="check-row" style="margin:0 0 8px;padding:6px 8px;border-radius:7px;background:var(--pine-soft,var(--accent-pine-soft));border:1px solid var(--accent-pine);font-size:11.5px;font-weight:700;cursor:pointer">
        <input type="checkbox" id="chkAiLibIncludeData" ${initialIncludeData ? 'checked' : ''} />
        <span>Incluir filtros activos y resumen de rutas seleccionadas</span>
      </label>

      <div style="padding:8px 10px;border-radius:8px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle);margin-bottom:8px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid var(--border-subtle)">
          <strong style="font-size:11.5px">¿Qué quieres consultar?</strong>
          <label class="check-row" style="margin:0;font-size:11px;font-weight:700;color:var(--accent-pine);cursor:pointer">
            <input type="checkbox" id="chkAiLibToggleAll" ${!emptyModeGuided ? 'checked' : ''} />
            <span>Marcar todos / nada</span>
          </label>
        </div>
        <div style="display:grid;grid-template-columns:1fr;gap:4px">
          ${LIB_PROMPT_SECTIONS.map(
            (s) => `<label class="check-row" style="margin:0;font-size:11px;cursor:pointer">
              <input type="checkbox" class="ai-lib-sec-chk" value="${escHtml(s.id)}" ${defaultLibSecs.includes(s.id) ? 'checked' : ''} />
              <span>${escHtml(s.label)}</span>
            </label>`
          ).join('')}
        </div>
      </div>

      <div style="margin-bottom:8px">
        <label for="aiLibCustomQuestion" style="display:block;font-weight:700;font-size:11.5px;margin-bottom:3px">${emptyModeGuided ? 'Escribe tu criterio para construir el filtro' : 'Tu pregunta o criterio de filtro (opcional)'}</label>
        <textarea id="aiLibCustomQuestion" rows="2" placeholder="Ej.: Rutas circulares de menos de 12 km, dificultad baja o media, por pinares o costa..." style="width:100%;font-size:11.5px;padding:6px 8px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--ink-primary);resize:vertical"></textarea>
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
        <button type="button" class="btn btn-primary btn-sm" id="btnAiLibOpenBrowser" style="flex:1 1 auto">🌐 Abrir navegador</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnAiLibCopy">📋 Copiar</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnAiLibShare">📤 Compartir</button>
      </div>

      <div style="padding:8px 10px;border-radius:8px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle);margin-bottom:8px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:3px">
          <label for="aiLibApplyInput" style="font-weight:700;font-size:11.5px;margin:0">📥 Pegar filtro / selección devuelto por la IA</label>
          <button type="button" class="btn btn-secondary btn-sm" id="btnAiLibPasteFilter" style="padding:2px 7px;font-size:10.5px;flex-shrink:0">📋 Pegar</button>
        </div>
        <textarea id="aiLibApplyInput" rows="3" placeholder="Pega aquí el bloque GEODATA_FILTER que te devolvió la IA..." style="width:100%;font-size:11px;font-family:monospace;padding:6px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--ink-primary);margin-bottom:6px"></textarea>
        <button type="button" class="btn btn-primary btn-sm btn-block" id="btnAiLibApplyFilter">▶ Ejecutar filtro en Biblioteca</button>
      </div>

      <details style="font-size:11px">
        <summary style="cursor:pointer;font-weight:700;color:var(--accent-pine);margin-bottom:4px">Ver prompt completo (<span id="aiLibCharCount">${initial.prompt.length}</span> caracteres)</summary>
        <textarea id="aiLibPreviewText" style="width:100%;height:150px;font-size:10.5px;font-family:monospace;padding:6px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface-alt);color:var(--ink-primary)">${escHtml(initial.prompt)}</textarea>
      </details>
    `;

    bindAiModeSwitcher(body, modal, ctx);
    const chkInclude = body.querySelector('#chkAiLibIncludeData');
    const chkAll = body.querySelector('#chkAiLibToggleAll');
    const secChks = Array.from(body.querySelectorAll('.ai-lib-sec-chk'));
    const qInput = body.querySelector('#aiLibCustomQuestion');
    const previewTa = body.querySelector('#aiLibPreviewText');
    const charEl = body.querySelector('#aiLibCharCount');
    let manualEdit = false;

    const getSelectedIds = () => secChks.filter((c) => c.checked).map((c) => c.value);

    const refresh = () => {
      manualEdit = false;
      const { prompt } = buildLibraryPrompt({
        ...ctx,
        includeData: chkInclude ? Boolean(chkInclude.checked) : true,
        selectedSectionIds: getSelectedIds(),
        customQuestion: qInput ? qInput.value : ''
      });
      if (previewTa) previewTa.value = prompt;
      if (charEl) charEl.textContent = String(prompt.length);
      if (chkAll) chkAll.checked = secChks.length > 0 && secChks.every((c) => c.checked);
      return prompt;
    };

    const getFinalText = () => (manualEdit && previewTa ? previewTa.value : refresh());

    if (chkInclude) chkInclude.addEventListener('change', refresh);
    if (chkAll) {
      chkAll.addEventListener('change', () => {
        const v = Boolean(chkAll.checked);
        secChks.forEach((c) => { c.checked = v; });
        refresh();
      });
    }
    secChks.forEach((c) => c.addEventListener('change', refresh));
    if (qInput) qInput.addEventListener('input', refresh);
    if (previewTa) {
      previewTa.addEventListener('input', () => {
        manualEdit = true;
        if (charEl) charEl.textContent = String(previewTa.value.length);
      });
    }

    const libReturnState = { awaitingReturn: false, lastSentPrompt: '', lastAutoPasted: '' };
    const applyLibInput = body.querySelector('#aiLibApplyInput');
    const tryPasteLibFilter = (raw, isAuto = false) => {
      const text = String(raw || '').trim();
      if (!text) return false;
      if (isAuto && !parseAiFilterResponse(text)) return false;
      if (applyLibInput) {
        applyLibInput.value = text;
        try { applyLibInput.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {}
      }
      toast(
        isAuto
          ? '📥 Filtro devuelto por la IA pegado automáticamente. Pulsa «▶ Ejecutar filtro» para aplicarlo.'
          : '📋 Portapapeles pegado en el filtro.',
        3400
      );
      return true;
    };
    bindAiReturnClipboardWatcher({
      modal,
      bridge,
      getState: () => libReturnState,
      onClipboard: (clip) => tryPasteLibFilter(clip, true)
    });

    body.querySelector('#btnAiLibOpenBrowser').addEventListener('click', async () => {
      const wasManualEdit = manualEdit;
      const txt = getFinalText();
      const copied = await copyPromptToClipboard(txt, bridge);
      const pasteInUrl = settings.aiPasteInUrl !== false;
      // Never truncate or degrade multi-route prompts into a partial URL query;
      // if too long for URL, open clean AI page with full prompt copied to clipboard.
      const launchRes = launchAiUrl(targetUrl, bridge, {
        promptText: txt,
        useExternalBrowser: Boolean(settings.aiUseExternalBrowser),
        pasteInUrl,
        fallbackPrompts: []
      });
      libReturnState.lastSentPrompt = txt.trim();
      libReturnState.lastAutoPasted = '';
      libReturnState.awaitingReturn = true;
      toast(formatAiLaunchToast('Contexto de Biblioteca', copied, launchRes), 3600);
    });

    const btnLibPaste = body.querySelector('#btnAiLibPasteFilter');
    if (btnLibPaste) {
      btnLibPaste.addEventListener('click', async () => {
        const raw = await readClipboardText(bridge);
        if (!tryPasteLibFilter(raw, false)) {
          toast('Portapapeles vacío o sin permiso. Mantén pulsado el cuadro para pegar manualmente.');
        }
      });
    }

    body.querySelector('#btnAiLibCopy').addEventListener('click', async () => {
      const ok = await copyPromptToClipboard(getFinalText(), bridge);
      toast(ok ? '📋 Prompt de Biblioteca copiado.' : 'No se pudo copiar.');
    });

    body.querySelector('#btnAiLibShare').addEventListener('click', async () => {
      const txt = getFinalText();
      if (bridge && typeof bridge.shareText === 'function') {
        try { bridge.shareText(txt, 'Asistente IA · Biblioteca geoData'); return; } catch (_) {}
      }
      if (global.navigator && typeof global.navigator.share === 'function') {
        try { await global.navigator.share({ title: 'Asistente IA · Biblioteca geoData', text: txt }); return; } catch (_) {}
      }
      const ok = await copyPromptToClipboard(txt, bridge);
      toast(ok ? '📋 Copiado para compartir manualmente.' : 'Copia el texto desde la vista previa.');
    });

    body.querySelector('#btnAiLibApplyFilter').addEventListener('click', () => {
      const raw = applyLibInput ? applyLibInput.value : '';
      const parsed = parseAiFilterResponse(raw);
      if (!parsed) {
        toast('No se encontró ningún filtro válido (GEODATA_FILTER o líneas texto:/actividad:/ids:).', 3400);
        return;
      }
      libReturnState.awaitingReturn = false;
      modal.classList.remove('open');
      if (typeof ctx.onApplyFilter === 'function') {
        ctx.onApplyFilter(parsed);
      }
    });

    modal.classList.add('open');
    if (emptyModeGuided && qInput) {
      setTimeout(() => { try { qInput.focus(); } catch (_) {} }, 50);
    }
  }

  function formatDurationSec(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
  }

  /* ========================================================================
     Asistente IA de Actividades (Comparativa deportiva, Excel y Salud)
     ======================================================================== */
  const ACT_PROMPT_SECTIONS = [
    {
      id: 'compare',
      label: 'Comparativa de rendimiento (ritmo, velocidad, desnivel, potencia W/kg)',
      text: '1. Comparativa de rendimiento: compara distancia, tiempo, velocidad/ritmo, desnivel+, VAM, potencia estimada (W y W/kg) y eficiencia aeróbica entre las actividades seleccionadas, destacando puntos fuertes y débiles.'
    },
    {
      id: 'health',
      label: 'Análisis fisiológico y cardiovascular (FC, zonas Z1–Z5, deriva, edad)',
      text: '2. Análisis fisiológico y cardiovascular: evalúa frecuencia cardíaca media y máxima en relación con la edad, FC reposo y FC máx estimada, distribución de zonas (Z1–Z5), deriva cardíaca y adaptación aeróbica.'
    },
    {
      id: 'load',
      label: 'Carga de entrenamiento y fatiga (TRIMP, PMC CTL/ATL/TSB/ACWR)',
      text: '3. Carga de entrenamiento y fatiga: interpreta el TRIMP de cada sesión y los indicadores PMC (CTL Fitness, ATL Fatiga, TSB Forma, ACWR) para valorar riesgo de sobreentrenamiento y necesidad de recuperación.'
    },
    {
      id: 'calories',
      label: 'Gasto energético, nutrición e hidratación según perfil biométrico',
      text: '4. Gasto energético y recuperación: analiza las calorías consumidas según peso, altura, edad, sexo y duración, y da pautas concretas de hidratación y reposición.'
    },
    {
      id: 'progression',
      label: 'Evolución, récords y plan práctico para próximas sesiones',
      text: '5. Evolución y plan de mejora: identifica tendencias entre las sesiones analizadas y propón 3 recomendaciones concretas para las próximas salidas.'
    }
  ];

  function buildActivitiesPrompt(ctx = {}) {
    const activities = Array.isArray(ctx.activities) ? ctx.activities : [];
    const profile = ctx.userProfile || {};
    const pmc = ctx.pmc || null;
    const selectedIds = Array.isArray(ctx.selectedSectionIds) && ctx.selectedSectionIds.length
      ? new Set(ctx.selectedSectionIds)
      : new Set(ACT_PROMPT_SECTIONS.map((s) => s.id));
    const customQuestion = String(ctx.customQuestion || '').trim();
    const onlySelected = Boolean(ctx.onlySelected);

    const age = Number(profile.age) || 57;
    const weightKg = Number(profile.weightKg) || 85;
    const heightCm = Number(profile.heightCm) || 175;
    const restHr = Number(profile.restHr) || 60;
    const gender = profile.gender === 'F' ? 'Mujer' : 'Hombre';
    const bmi = heightCm > 0 ? (weightKg / ((heightCm / 100) * (heightCm / 100))).toFixed(1) : 'n/d';
    const maxHrEst = Math.round(208 - 0.7 * age);

    const lines = [
      'ANÁLISIS COMPARATIVO DE ACTIVIDADES Y SALUD — geoData GPS',
      '',
      'Actúa como un entrenador deportivo, fisiólogo del ejercicio y analista de datos deportivos experto.',
      `Analiza y compara las siguientes ${activities.length} actividades (${onlySelected ? 'seleccionadas por el usuario' : 'filtradas en la pestaña Actividades'}) utilizando los criterios del informe Excel de geoData y el perfil biométrico adjunto.`,
      '',
      'PERFIL BIOMÉTRICO Y DE SALUD',
      `- Edad: ${age} años | Sexo: ${gender} | Peso: ${weightKg} kg | Altura: ${heightCm} cm | IMC: ${bmi}`,
      `- FC reposo: ${restHr} lpm | FC máxima estimada (Tanaka): ${maxHrEst} lpm`
    ];

    if (pmc && (Number.isFinite(pmc.ctl) || Number.isFinite(pmc.atl))) {
      const pmcParts = [];
      if (Number.isFinite(pmc.ctl)) pmcParts.push(`CTL (Fitness): ${pmc.ctl.toFixed(1)}`);
      if (Number.isFinite(pmc.atl)) pmcParts.push(`ATL (Fatiga): ${pmc.atl.toFixed(1)}`);
      if (Number.isFinite(pmc.tsb)) pmcParts.push(`TSB (Forma): ${pmc.tsb.toFixed(1)}`);
      if (Number.isFinite(pmc.acwr)) pmcParts.push(`ACWR: ${pmc.acwr.toFixed(2)}`);
      if (pmc.statusLabel || pmc.status) pmcParts.push(`Estado: ${pmc.statusLabel || pmc.status}`);
      if (Number.isFinite(pmc.monotony)) pmcParts.push(`Monotonía Foster: ${pmc.monotony.toFixed(2)}`);
      if (pmc.polarizationLabel && pmc.polarizationLabel !== 'Sin pulso') pmcParts.push(`Polarización: ${pmc.polarizationLabel}`);
      lines.push(`- PMC (Carga acumulada): ${pmcParts.join(' | ')}`);
    }

    // Recovery, Goals & RPE context (v1.8.38)
    const recLog = Array.isArray(ctx.recoveryLog) ? ctx.recoveryLog.slice(-7) : [];
    const recSum = ctx.recoverySummary || null;
    const goals = ctx.sportGoals || null;
    const rpeVals = activities
      .map((it) => Number((it.metrics && it.metrics.rpe) || (it.health && it.health.rpe) || 0))
      .filter((v) => v >= 1 && v <= 10);
    if (recLog.length || (recSum && recSum.score !== null) || (goals && (goals.km > 0 || goals.ascentM > 0 || goals.hours > 0 || goals.sessions > 0)) || rpeVals.length) {
      lines.push('', 'RECUPERACIÓN, OBJETIVOS Y ESFUERZO PERCIBIDO');
      if (recSum && recSum.score !== null) {
        lines.push(`- Índice de recuperación actual: ${recSum.score}/100 (${recSum.label})`);
      }
      if (recLog.length) {
        const avgNum = (arr) => arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length) : null;
        const avgSlp = avgNum(recLog.map((d) => Number(d.sleepHours)).filter((v) => v > 0));
        const avgRhr = avgNum(recLog.map((d) => Number(d.restingHr)).filter((v) => v > 0));
        const avgHrv = avgNum(recLog.map((d) => Number(d.hrvMs)).filter((v) => v > 0));
        const rParts = [];
        if (avgSlp !== null) rParts.push(`Sueño medio: ${avgSlp.toFixed(1)} h`);
        if (avgRhr !== null) rParts.push(`FC rep.: ${Math.round(avgRhr)} lpm`);
        if (avgHrv !== null) rParts.push(`HRV RMSSD: ${avgHrv.toFixed(1)} ms`);
        if (rParts.length) lines.push(`- Últimos ${recLog.length} días Health Connect: ${rParts.join(' | ')}`);
      }
      if (goals && (goals.km > 0 || goals.ascentM > 0 || goals.hours > 0 || goals.sessions > 0)) {
        const gp = [];
        if (goals.km > 0) gp.push(`${goals.km} km`);
        if (goals.ascentM > 0) gp.push(`+${goals.ascentM} m`);
        if (goals.hours > 0) gp.push(`${goals.hours} h`);
        if (goals.sessions > 0) gp.push(`${goals.sessions} ses.`);
        lines.push(`- Objetivo ${goals.period === 'month' ? 'mensual' : 'semanal'} (${goals.sport || 'all'}): ${gp.join(', ')}`);
      }
      if (rpeVals.length) {
        const rpeAvg = (rpeVals.reduce((a, b) => a + b, 0) / rpeVals.length).toFixed(1);
        lines.push(`- RPE medio reportado (${rpeVals.length} ses.): ${rpeAvg}/10`);
      }
    }

    const buckets = Array.isArray(ctx.buckets) ? ctx.buckets : [];
    const periodLabel = ctx.periodLabel || 'Semanas';

    lines.push('', `ACTIVIDADES A ANALIZAR (${Math.min(activities.length, 40)} de ${activities.length}) — DATOS COMPLETOS TIPO EXCEL`);
    const cap = activities.slice(0, 40);
    cap.forEach((it, idx) => {
      const m = it.metrics || it || {};
      const ef = m.efficiency || {};
      const dateStr = it.dateMs ? new Date(it.dateMs).toISOString().slice(0, 10) : (m.date ? String(m.date).slice(0, 10) : 's/f');
      const distKm = Number(m.totalDistKm ?? m.distKm ?? 0) || 0;
      const totalSec = Number(m.totalSec ?? m.durationSec ?? 0) || 0;
      const movSec = Number(m.movingSec ?? totalSec) || totalSec;
      const totMin = totalSec / 60;
      const movMin = movSec / 60;
      const asc = Math.round(Number(m.ascentM ?? m.ascent ?? 0) || 0);
      const desc = Math.round(Number(m.descentM ?? m.descent ?? 0) || 0);
      const avgSpd = totMin > 0 && distKm > 0 ? distKm / (totMin / 60) : Number(m.avgSpeedKmh ?? m.avgSpeed ?? 0) || 0;
      const movSpd = movMin > 0 && distKm > 0 ? distKm / (movMin / 60) : Number(m.avgMovingSpeedKmh ?? avgSpd) || avgSpd;
      const maxSpd = Number(m.maxSpeedKmh ?? m.maxSpeed ?? 0) || 0;
      const paceMinKm = distKm > 0 && movMin > 0 ? (movMin / distKm).toFixed(2) : null;
      const gapMinKm = Number.isFinite(ef.gapSecPerKm) ? (ef.gapSecPerKm / 60).toFixed(2) : null;
      const avgHr = Number(m.avgHr ?? (it.health && it.health.avgHr) ?? 0) || 0;
      const maxHr = Number(m.maxHr ?? (it.health && it.health.maxHr) ?? 0) || 0;
      const kcal = Math.round(Number(m.calories ?? m.kcal ?? (it.health && it.health.calories) ?? 0) || 0);
      const kcalKm = kcal > 0 && distKm > 0 ? (kcal / distKm).toFixed(1) : null;
      const trimp = Number(m.trimp ?? 0) || 0;
      const tss = Number.isFinite(Number(ef.tss ?? m.tss)) ? Math.round(Number(ef.tss ?? m.tss)) : null;
      const ifVal = Number.isFinite(Number(ef.intensityFactor ?? m.intensityFactor)) ? Number(ef.intensityFactor ?? m.intensityFactor).toFixed(2) : null;
      const vo2 = Number.isFinite(Number(ef.estVo2Max ?? m.estVo2Max)) ? Number(ef.estVo2Max ?? m.estVo2Max).toFixed(1) : null;
      const powerW = Number(ef.avgPowerW ?? m.avgPowerW ?? m.powerW ?? 0) || 0;
      const wKg = powerW > 0 && weightKg > 0 ? (powerW / weightKg).toFixed(2) : null;
      const vam = Number(ef.vamMh ?? m.vamMh ?? m.vam ?? 0) || 0;
      const cad = Number(m.avgCadence ?? 0) || 0;
      const vel100 = avgHr > 0 && movSpd > 0 ? ((movSpd / avgHr) * 100).toFixed(2) : null;
      const efVal = avgHr > 0 && movSpd > 0 ? (((movSpd * 1000) / 60) / avgHr).toFixed(2) : null;
      const drift = Number.isFinite(Number(ef.cardiacDriftPct ?? m.hrDriftPct)) ? Number(ef.cardiacDriftPct ?? m.hrDriftPct).toFixed(1) : null;
      const h1Hr = Number.isFinite(Number(ef.firstHalfHr)) ? Math.round(Number(ef.firstHalfHr)) : null;
      const h2Hr = Number.isFinite(Number(ef.secondHalfHr)) ? Math.round(Number(ef.secondHalfHr)) : null;
      const spdCv = Number.isFinite(Number(ef.speedCvPct)) ? Number(ef.speedCvPct).toFixed(1) : null;
      const splitPct = Number.isFinite(Number(ef.splitPct ?? m.splitPct)) ? Number(ef.splitPct ?? m.splitPct).toFixed(1) : null;
      const durPct = Number.isFinite(Number(ef.durabilityPct ?? m.durabilityPct)) ? Number(ef.durabilityPct ?? m.durabilityPct).toFixed(1) : null;
      const beatsKm = avgHr > 0 && distKm > 0 && totMin > 0 ? Math.round((avgHr * totMin) / distKm) : null;
      const hrRec = Number.isFinite(Number(ef.hrRecoveryDrop)) ? Math.round(Number(ef.hrRecoveryDrop)) : null;

      const row = [
        `${idx + 1}. "${it.name || m.name || 'Actividad'}" (${dateStr}, ${it.activity || m.activity || 'senderismo'}${it.zone ? ', ' + it.zone : ''})`,
        `Dist:${distKm.toFixed(2)}km`,
        `Tiempo:${formatDurationSec(totalSec)}${movSec && Math.abs(totalSec - movSec) > 60 ? ' (mov ' + formatDurationSec(movSec) + ')' : ''}`,
        `D+${asc}m/D-${desc}m`,
        avgSpd > 0 ? `Vel:${avgSpd.toFixed(1)}km/h (mov ${movSpd.toFixed(1)}${maxSpd > 0 ? ', máx ' + maxSpd.toFixed(1) : ''})` : null,
        paceMinKm ? `Ritmo:${paceMinKm}min/km${gapMinKm ? ' (GAP ' + gapMinKm + ')' : ''}` : null,
        avgHr > 0 ? `FC:${Math.round(avgHr)}lpm (${Math.round((avgHr / maxHrEst) * 100)}%FCmáx)${maxHr > 0 ? '/máx ' + Math.round(maxHr) : ''}` : null,
        cad > 0 ? `Cad:${Math.round(cad)}` : null,
        kcal > 0 ? `Kcal:${kcal}${kcalKm ? ' (' + kcalKm + '/km)' : ''}` : null,
        trimp > 0 ? `TRIMP:${trimp.toFixed(0)}` : null,
        tss !== null ? `TSS:${tss}` : null,
        ifVal !== null ? `IF:${ifVal}` : null,
        vo2 !== null ? `VO2max:${vo2}` : null,
        powerW > 0 ? `Pot:${Math.round(powerW)}W${wKg ? ' (' + wKg + 'W/kg)' : ''}` : null,
        vam > 0 ? `VAM:${Math.round(vam)}m/h` : null,
        vel100 ? `Vel/100lpm:${vel100}` : null,
        efVal ? `EF:${efVal}` : null,
        drift !== null ? `DerivaFC:${drift}%${h1Hr && h2Hr ? ' (1ª:' + h1Hr + '/2ª:' + h2Hr + ')' : ''}` : null,
        spdCv !== null ? `CVvel:${spdCv}%` : null,
        splitPct !== null ? `Split:${splitPct}%` : null,
        durPct !== null ? `Durab:${durPct}%` : null,
        beatsKm ? `Lat/km:${beatsKm}` : null,
        hrRec !== null ? `RecupFC:-${hrRec}lpm` : null
      ].filter(Boolean);

      const zones = m.hrZonesPct || (it.health && it.health.zonesPct);
      if (Array.isArray(zones) && zones.length >= 5) {
        row.push(`Zonas(Z1-Z5):${zones.slice(0, 5).map((z) => Math.round(Number(z) || 0) + '%').join('/')}`);
      }
      lines.push(row.join(' | '));
    });

    if (buckets.length) {
      lines.push('', `PROGRESO POR ${periodLabel.toUpperCase()} (${buckets.length} tramos)`);
      buckets.forEach((b) => {
        const bDist = Number(b.distKm || 0).toFixed(1);
        const bAsc = Math.round(Number(b.ascentM || 0));
        const bCnt = Number(b.count || 0);
        const bTrimp = Math.round(Number(b.trimp || 0));
        const bKcal = Math.round(Number(b.calories || 0));
        lines.push(`- ${b.label || 'Tramo'}: ${bCnt} ses. | ${bDist} km | D+${bAsc}m${bTrimp ? ' | TRIMP:' + bTrimp : ''}${bKcal ? ' | ' + bKcal + ' kcal' : ''}`);
      });
    }

    const chosenSecs = ACT_PROMPT_SECTIONS.filter((s) => selectedIds.has(s.id));
    if (chosenSecs.length) {
      lines.push('', 'ANÁLISIS SOLICITADO');
      chosenSecs.forEach((s) => lines.push(s.text));
    }
    if (customQuestion) {
      lines.push('', 'PREGUNTA CONCRETA DEL USUARIO', customQuestion);
    }
    lines.push('', 'Sé práctico, claro y conciso (1–2 pantallas), usando tablas comparativas cuando ayuden.');

    return { prompt: lines.join('\n') };
  }

  function openAiForActivities(ctx = {}) {
    const toast = typeof ctx.toast === 'function' ? ctx.toast : () => {};
    const bridge = typeof ctx.getNativeBridge === 'function' ? ctx.getNativeBridge() : null;
    const settings = ctx.settings || {};
    const targetUrl = (settings.aiUrl && /^https?:\/\//i.test(String(settings.aiUrl).trim())) ? String(settings.aiUrl).trim() : DEFAULT_AI_URL;
    const activities = Array.isArray(ctx.activities) ? ctx.activities : [];

    if (!activities.length) {
      toast('No hay actividades seleccionadas o visibles para analizar con IA.', 2600);
      return;
    }

    const modal = ensureAiPromptModal();
    if (typeof modal._cleanupReturnWatcher === 'function') {
      modal._cleanupReturnWatcher();
      modal._cleanupReturnWatcher = null;
    }
    const titleEl = modal.querySelector('.modal-title');
    const body = modal.querySelector('#aiPromptModalBody');
    if (titleEl) {
      titleEl.textContent = `🤖 Asistente IA · Actividades (${activities.length})`;
    }

    const initial = buildActivitiesPrompt(ctx);
    const secHtml = ACT_PROMPT_SECTIONS.map((s) => `
      <label class="ai-sec-item">
        <input type="checkbox" class="ai-act-sec-chk" value="${escHtml(s.id)}" checked />
        <span>${escHtml(s.label)}</span>
      </label>
    `).join('');

    body.innerHTML = `
      <div class="ai-modal-meta">
        <div class="ai-meta-line"><strong>Actividades:</strong> ${activities.length} ${ctx.onlySelected ? '(seleccionadas)' : '(filtradas)'} · Incluye perfil biométrico, salud y métricas Excel</div>
        <div class="ai-meta-line"><strong>Destino IA:</strong> <span class="mono">${escHtml(targetUrl)}</span></div>
      </div>

      <div class="ai-sec-box">
        <div class="ai-sec-header">
          <strong>Qué analizar</strong>
          <label class="ai-sec-toggle-all">
            <input type="checkbox" id="aiActToggleAll" checked />
            <span>Marcar / desmarcar todo</span>
          </label>
        </div>
        <div class="ai-sec-grid">${secHtml}</div>
      </div>

      <div class="ai-custom-q-box">
        <label for="aiActCustomQuestion"><strong>Pregunta concreta (opcional)</strong></label>
        <div class="ai-custom-q-hint">Ej.: «¿Estoy mejorando en subida?», «¿Qué sesión tuvo mejor eficiencia aeróbica?», «¿Debo descansar mañana?»</div>
        <textarea id="aiActCustomQuestion" class="ai-custom-q-input" rows="2" placeholder="Escribe aquí tu pregunta concreta..." style="width:100%;font-size:11.5px;padding:6px 8px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--ink-primary);resize:vertical"></textarea>
      </div>

      <div class="ai-modal-actions">
        <button type="button" class="btn btn-primary btn-sm" id="btnAiActOpenBrowser">🌐 Abrir navegador</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnAiActCopy">📋 Copiar</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnAiActShare">📤 Compartir</button>
      </div>

      <details class="ai-preview-details">
        <summary>Ver o editar el prompt completo (<span id="aiActCharCount">${initial.prompt.length}</span> caracteres)</summary>
        <textarea id="aiActPreviewText" class="ai-prompt-textarea" rows="8" style="width:100%;height:160px;font-size:10.5px;font-family:monospace;padding:6px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface-alt);color:var(--ink-primary);resize:vertical">${escHtml(initial.prompt)}</textarea>
      </details>
    `;

    const chkAll = body.querySelector('#aiActToggleAll');
    const secChks = Array.from(body.querySelectorAll('.ai-act-sec-chk'));
    const qInput = body.querySelector('#aiActCustomQuestion');
    const previewTa = body.querySelector('#aiActPreviewText');
    const charEl = body.querySelector('#aiActCharCount');
    let manualEdit = false;

    const getSelectedIds = () => secChks.filter((c) => c.checked).map((c) => c.value);
    const refresh = () => {
      manualEdit = false;
      const { prompt } = buildActivitiesPrompt({
        ...ctx,
        selectedSectionIds: getSelectedIds(),
        customQuestion: qInput ? qInput.value : ''
      });
      if (previewTa) previewTa.value = prompt;
      if (charEl) charEl.textContent = String(prompt.length);
      if (chkAll) chkAll.checked = secChks.length > 0 && secChks.every((c) => c.checked);
      return prompt;
    };
    const getFinalText = () => (manualEdit && previewTa ? previewTa.value : refresh());

    if (chkAll) {
      chkAll.addEventListener('change', () => {
        const v = Boolean(chkAll.checked);
        secChks.forEach((c) => { c.checked = v; });
        refresh();
      });
    }
    secChks.forEach((c) => c.addEventListener('change', refresh));
    if (qInput) qInput.addEventListener('input', refresh);
    if (previewTa) {
      previewTa.addEventListener('input', () => {
        manualEdit = true;
        if (charEl) charEl.textContent = String(previewTa.value.length);
      });
    }

    body.querySelector('#btnAiActOpenBrowser').addEventListener('click', async () => {
      const txt = getFinalText();
      const copied = await copyPromptToClipboard(txt, bridge);
      const pasteInUrl = settings.aiPasteInUrl !== false;
      const launchRes = launchAiUrl(targetUrl, bridge, {
        promptText: txt,
        useExternalBrowser: Boolean(settings.aiUseExternalBrowser),
        pasteInUrl,
        fallbackPrompts: []
      });
      toast(formatAiLaunchToast('Contexto de Actividades', copied, launchRes), 3600);
    });
    body.querySelector('#btnAiActCopy').addEventListener('click', async () => {
      const ok = await copyPromptToClipboard(getFinalText(), bridge);
      toast(ok ? '📋 Prompt de Actividades copiado.' : 'No se pudo copiar.');
    });
    body.querySelector('#btnAiActShare').addEventListener('click', async () => {
      const txt = getFinalText();
      if (bridge && typeof bridge.shareText === 'function') {
        try { bridge.shareText(txt, 'Asistente IA · Actividades geoData'); return; } catch (_) {}
      }
      if (global.navigator && typeof global.navigator.share === 'function') {
        try { await global.navigator.share({ title: 'Asistente IA · Actividades geoData', text: txt }); return; } catch (_) {}
      }
      const ok = await copyPromptToClipboard(txt, bridge);
      toast(ok ? '📋 Copiado para compartir manualmente.' : 'Copia el texto desde la vista previa.');
    });

    modal.classList.add('open');
  }

  /* ========================================================================
     Asistente IA en vivo / GPS (Recorrido actual, tramo restante, rutas de
     vuelta/cercanas, meteorología concisa, vegetación e interés local +
     filtro GEODATA_FILTER para Biblioteca)
     ======================================================================== */
  const GPS_PROMPT_SECTIONS = [
    {
      id: 'remaining',
      label: 'Esfuerzo restante, tiempo de llegada real y tramo que queda',
      text: '1. Tramo restante y llegada: estima el esfuerzo que queda (distancia, desnivel+, pendientes, dureza) y la hora real de llegada según el ritmo/velocidad que llevo hasta ahora, avisando de puntos críticos.'
    },
    {
      id: 'return_routes',
      label: 'Otras rutas para volver al inicio',
      text: '2. Alternativas para volver: sugiere opciones prácticas para regresar al punto de inicio (usando las rutas cercanas listadas y/o caminos alternativos) e indica si acortan tiempo o desnivel.'
    },
    {
      id: 'nearby_routes',
      label: 'Rutas cercanas que van a otros sitios',
      text: '3. Rutas cercanas hacia otros destinos: destaca qué rutas de la biblioteca cercana merece la pena enlazar o explorar desde aquí hacia otros lugares.'
    },
    {
      id: 'weather',
      label: 'Meteorología concisa (próximas horas y puesta de sol)',
      text: '4. Meteorología concisa: consulta el tiempo actualizado justo para estas coordenadas en las próximas horas (temperatura, viento, probabilidad de lluvia y hora de puesta de sol).'
    },
    {
      id: 'local_spot',
      label: 'Vegetación, paisaje e interés justo del punto actual',
      text: '5. Punto actual (vegetación e interés): describe de forma breve y concreta la vegetación típica, paisaje, geología o elementos históricos/naturales interesantes justo donde estoy ahora.'
    }
  ];

  const GPS_EXPLORE_SECTIONS = [
    {
      id: 'explore_nearby_interest',
      label: 'Qué hay de interés cerca (POIs, miradores, fuentes, historia)',
      text: '1. Qué hay de interés cerca: resume los puntos de interés, miradores, fuentes, monumentos o lugares llamativos próximos a mi posición actual y qué merece más la pena visitar.'
    },
    {
      id: 'local_spot',
      label: 'Vegetación, paisaje, historia y geología del punto actual',
      text: '2. Entorno del punto actual: describe de forma breve y concreta la vegetación típica, paisaje, fauna/geología o elementos históricos/naturales interesantes justo donde estoy ahora.'
    },
    {
      id: 'nearby_routes',
      label: 'Rutas cercanas recomendadas para explorar desde aquí',
      text: '3. Rutas cercanas recomendadas: destaca qué rutas de las listadas cerca merece la pena iniciar o enlazar desde mi posición actual.'
    },
    {
      id: 'weather',
      label: 'Meteorología concisa (próximas horas y puesta de sol)',
      text: '4. Meteorología concisa: consulta el tiempo actualizado justo para estas coordenadas en las próximas horas (temperatura, viento, probabilidad de lluvia y hora de puesta de sol).'
    }
  ];

  const GPS_RECORDING_PERF_SECTION = {
    id: 'recording_perf',
    label: 'Rendimiento de la grabación GPS (ritmo, desnivel, pulso y esfuerzo)',
    text: 'Rendimiento de la grabación actual: analiza mi ritmo/velocidad media, distancia, desnivel acumulado y pulso (si hay datos) y dame consejos prácticos para dosificar el esfuerzo.'
  };

  function getLiveGpsSections(ctx = {}) {
    const isFollowing = Boolean(ctx.isFollowing || (ctx.followSummary && ctx.followSummary.hasProgress));
    const isRecording = Boolean(ctx.isRecording || (ctx.recordSummary && ctx.recordSummary.active));
    const base = isFollowing ? GPS_PROMPT_SECTIONS : GPS_EXPLORE_SECTIONS;
    return isRecording ? [...base, GPS_RECORDING_PERF_SECTION] : [...base];
  }

  function buildLiveGpsPrompt(ctx = {}) {
    const pos = ctx.currentPos || null;
    const rec = ctx.recordSummary || null;
    const follow = ctx.followSummary || null;
    const activeRoute = ctx.activeRoute || null;
    const isFollowing = Boolean(ctx.isFollowing || (follow && follow.hasProgress));
    const isRecording = Boolean(ctx.isRecording || (rec && rec.active));
    const returnRoutes = isFollowing && Array.isArray(ctx.returnRoutes) ? ctx.returnRoutes : [];
    const nearbyRoutes = Array.isArray(ctx.nearbyRoutes) ? ctx.nearbyRoutes : [];
    const nearbyPois = Array.isArray(ctx.nearbyPois) ? ctx.nearbyPois : [];
    const weatherRef = ctx.weatherRef || null;
    const activeSections = getLiveGpsSections(ctx);
    const selectedIds = Array.isArray(ctx.selectedSectionIds) && ctx.selectedSectionIds.length
      ? new Set(ctx.selectedSectionIds)
      : new Set(activeSections.map((s) => s.id));
    const customQuestion = String(ctx.customQuestion || '').trim();
    const nowStr = new Date().toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });

    const lines = [
      isFollowing
        ? 'ASISTENTE GPS EN VIVO (SEGUIMIENTO DE RUTA) — geoData GPS'
        : isRecording
          ? 'ASISTENTE GPS EN VIVO (EXPLORACIÓN Y GRABACIÓN) — geoData GPS'
          : 'ASISTENTE GPS EN VIVO (EXPLORACIÓN) — geoData GPS',
      '',
      'Actúa como un guía de montaña, meteorólogo y experto en navegación y botánica sobre el terreno.',
      isFollowing
        ? 'Estoy actualmente siguiendo una ruta. Dame respuestas directas, prácticas y concisas para leer rápido en el móvil.'
        : 'Estoy explorando la zona con el GPS (sin seguir una ruta fija). Dame respuestas directas, prácticas y concisas sobre el entorno, qué hay de interés cerca y opciones para moverme.',
      '',
      `FECHA Y HORA ACTUAL: ${nowStr}`,
      pos
        ? `POSICIÓN ACTUAL (${pos.source || 'GPS'}): ${Number(pos.lat).toFixed(5)}, ${Number(pos.lon).toFixed(5)}${Number.isFinite(pos.ele) ? ` | Altitud: ${Math.round(pos.ele)} m` : ''}${Number.isFinite(pos.speedKmh) ? ` | Vel: ${pos.speedKmh.toFixed(1)} km/h` : ''}${Number.isFinite(pos.bearingDeg) ? ` | Rumbo: ${Math.round(pos.bearingDeg)}°` : ''}`
        : 'POSICIÓN ACTUAL: No disponible (usa la zona de la ruta activa si existe).'
    ];

    if (rec && rec.active) {
      lines.push(
        '',
        'RECORRIDO REALIZADO HASTA AHORA (GRABACIÓN GPS)',
        `- Distancia realizada: ${Number(rec.distKm || 0).toFixed(2)} km | Tiempo: ${formatDurationSec(rec.elapsedSec || 0)} | Vel. media real: ${Number(rec.avgSpeedKmh || 0).toFixed(1)} km/h`,
        `- Desnivel realizado: +${Math.round(rec.ascentM || 0)} m / -${Math.round(rec.descentM || 0)} m${Number.isFinite(rec.avgHr) && rec.avgHr > 0 ? ` | FC media: ${Math.round(rec.avgHr)} lpm` : ''}`,
        rec.startCoord ? `- Punto de inicio del recorrido: ${Number(rec.startCoord.lat).toFixed(5)}, ${Number(rec.startCoord.lon).toFixed(5)}` : null
      );
    }

    if (activeRoute) {
      const st = (activeRoute.analyzed && activeRoute.analyzed.stats) || {};
      const rDistKm = Number(st.distanceKm || st.distKm || 0);
      const rAscentM = Math.round(Number(st.ascentM || st.ascent || 0));
      lines.push('', `RUTA ACTIVA: "${activeRoute.name || 'Ruta'}" (${activeRoute.activity || 'senderismo'}, ${rDistKm.toFixed(2)} km, D+${rAscentM}m)`);
      if (follow && follow.hasProgress) {
        lines.push(
          `- Progreso: ${Number(follow.doneKm || 0).toFixed(2)} km hechos (${Math.round(follow.pct || 0)}%) | Restante: ${Number(follow.remKm || 0).toFixed(2)} km`,
          `- Esfuerzo restante: D+${Math.round(follow.remAscentM || 0)} m / D-${Math.round(follow.remDescentM || 0)} m${follow.etaText ? ` | Llegada estimada según ritmo real: ${follow.etaText}` : ''}${follow.eteText ? ` (ETE: ${follow.eteText})` : ''}`,
          follow.nextPoiText ? `- Próximo POI/hito: ${follow.nextPoiText}` : null,
          follow.offRouteM > 35 ? `- Desvío actual respecto al track: ${Math.round(follow.offRouteM)} m` : null
        );
      }
    }

    if (weatherRef) {
      lines.push('', `REFERENCIA METEOROLÓGICA EN GEODATA: ${weatherRef}`);
    }

    if (nearbyPois.length) {
      lines.push('', `PUNTOS DE INTERÉS / CAPAS CERCA DEL PUNTO ACTUAL (${nearbyPois.length})`);
      nearbyPois.slice(0, 12).forEach((p) => {
        lines.push(`- ${p.name} [${p.category || 'POI'}] a ${p.distM}m${p.comment ? ': ' + String(p.comment).slice(0, 90) : ''}`);
      });
    }

    if (isFollowing && returnRoutes.length) {
      lines.push('', `RUTAS CERCANAS PARA VOLVER AL INICIO (${returnRoutes.length})`);
      returnRoutes.slice(0, 8).forEach((r) => {
        lines.push(`- [id:${r.id}] "${r.name}" | a ${r.distFromMeKm.toFixed(1)} km | ${r.distKm.toFixed(1)} km, D+${Math.round(r.ascent)}m | ${r.activity || 'senderismo'}${r.zone ? ' | ' + r.zone : ''}`);
      });
    }

    if (nearbyRoutes.length) {
      lines.push('', `${isFollowing ? 'OTRAS RUTAS CERCANAS HACIA OTROS SITIOS' : 'RUTAS CERCANAS EN LA ZONA'} (${nearbyRoutes.length})`);
      nearbyRoutes.slice(0, 12).forEach((r) => {
        lines.push(`- [id:${r.id}] "${r.name}" | a ${r.distFromMeKm.toFixed(1)} km | ${r.distKm.toFixed(1)} km, D+${Math.round(r.ascent)}m | ${r.activity || 'senderismo'}${r.zone ? ' | ' + r.zone : ''}`);
      });
    }

    const chosenSecs = activeSections.filter((s) => selectedIds.has(s.id));
    if (chosenSecs.length) {
      lines.push('', 'ANÁLISIS SOLICITADO');
      chosenSecs.forEach((s) => lines.push(s.text));
    }
    if (customQuestion) {
      lines.push('', 'PREGUNTA CONCRETA DEL USUARIO', customQuestion);
    }

    lines.push(
      '',
      'FILTRO PARA GEODATA (OPCIONAL): Si recomiendas rutas concretas, POIs existentes o sitios públicos nuevos en la zona, incluye al final el bloque correspondiente (puedes devolver rutas, POIs o ambos):',
      '```',
      'GEODATA_FILTER',
      'ids: id_ruta_1, id_ruta_2',
      'actividad: all|senderismo|correr|bici',
      'texto: palabra clave opcional',
      'END_GEODATA_FILTER',
      'GEODATA_POI_FILTER',
      'ids: id_poi_1, id_poi_2',
      'public_pois:',
      '- Nombre del sitio | 36.77820, -6.35430 | historia | Descripción breve',
      'END_GEODATA_POI_FILTER',
      '```'
    );

    return { prompt: lines.filter((l) => l !== null && l !== undefined).join('\n') };
  }

  function openAiForLiveGps(ctx = {}) {
    const toast = typeof ctx.toast === 'function' ? ctx.toast : () => {};
    const bridge = typeof ctx.getNativeBridge === 'function' ? ctx.getNativeBridge() : null;
    const settings = ctx.settings || {};
    const targetUrl = (settings.aiUrl && /^https?:\/\//i.test(String(settings.aiUrl).trim())) ? String(settings.aiUrl).trim() : DEFAULT_AI_URL;
    const isFollowing = Boolean(ctx.isFollowing || (ctx.followSummary && ctx.followSummary.hasProgress));
    const isRecording = Boolean(ctx.isRecording || (ctx.recordSummary && ctx.recordSummary.active));
    const activeSections = getLiveGpsSections(ctx);

    const modal = ensureAiPromptModal();
    const titleEl = modal.querySelector('.modal-title');
    const body = modal.querySelector('#aiPromptModalBody');
    if (titleEl) {
      titleEl.textContent = isFollowing
        ? '🤖 Asistente IA · GPS en ruta'
        : isRecording
          ? '🤖 Asistente IA · Exploración y grabación'
          : '🤖 Asistente IA · Exploración en vivo';
    }

    const pos = ctx.currentPos;
    const posLabel = pos ? `${Number(pos.lat).toFixed(4)}, ${Number(pos.lon).toFixed(4)} (${pos.source || 'GPS'})` : 'Sin fijación GPS';
    const initial = buildLiveGpsPrompt(ctx);
    const secHtml = activeSections.map((s) => `
      <label class="ai-sec-item">
        <input type="checkbox" class="ai-gps-sec-chk" value="${escHtml(s.id)}" checked />
        <span>${escHtml(s.label)}</span>
      </label>
    `).join('');

    body.innerHTML = `
      ${renderAiModeSwitcherHtml(ctx)}
      <div class="ai-modal-meta">
        <div class="ai-meta-line"><strong>Posición:</strong> <span class="mono">${escHtml(posLabel)}</span></div>
        <div class="ai-meta-line"><strong>Cercanas:</strong> ${isFollowing ? `${(ctx.returnRoutes || []).length} de vuelta · ${(ctx.nearbyRoutes || []).length} hacia otros sitios` : `${(ctx.nearbyRoutes || []).length} rutas cercanas`}</div>
        <div class="ai-meta-line"><strong>Destino IA:</strong> <span class="mono">${escHtml(targetUrl)}</span></div>
      </div>

      <div class="ai-sec-box">
        <div class="ai-sec-header">
          <strong>Qué consultar en vivo</strong>
          <label class="ai-sec-toggle-all">
            <input type="checkbox" id="aiGpsToggleAll" checked />
            <span>Marcar / desmarcar todo</span>
          </label>
        </div>
        <div class="ai-sec-grid">${secHtml}</div>
      </div>

      <div class="ai-custom-q-box">
        <label for="aiGpsCustomQuestion"><strong>Pregunta concreta (opcional)</strong></label>
        <div class="ai-custom-q-hint">Ej.: «¿Me da tiempo a terminar antes de anochecer?», «¿Qué árbol o planta es típica de esta ladera?», «¿Hay atajo para volver?»</div>
        <textarea id="aiGpsCustomQuestion" class="ai-custom-q-input" rows="2" placeholder="Escribe aquí tu pregunta concreta..." style="width:100%;font-size:11.5px;padding:6px 8px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--ink-primary);resize:vertical"></textarea>
      </div>

      <div class="ai-modal-actions">
        <button type="button" class="btn btn-primary btn-sm" id="btnAiGpsOpenBrowser">🌐 Abrir navegador</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnAiGpsCopy">📋 Copiar</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnAiGpsShare">📤 Compartir</button>
      </div>

      <div class="ai-apply-filter-box" style="margin-top:8px;padding:8px;border:1px solid var(--border-subtle);border-radius:8px;background:var(--bg-surface-alt)">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px">
          <label for="aiGpsApplyInput" style="font-size:11.5px;font-weight:700;margin:0;color:var(--ink-primary)">📥 Pegar respuesta IA (filtra rutas y/o POIs automáticamente)</label>
          <button type="button" class="btn btn-secondary btn-sm" id="btnAiGpsPasteFilter" style="padding:2px 7px;font-size:10.5px;flex-shrink:0">📋 Pegar</button>
        </div>
        <textarea id="aiGpsApplyInput" class="ai-custom-q-input" rows="3" placeholder="Pega aquí GEODATA_FILTER y/o GEODATA_POI_FILTER devuelto por la IA..." style="width:100%;font-size:11px;font-family:monospace;padding:6px 8px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--ink-primary);resize:vertical"></textarea>
        <div style="display:flex;justify-content:flex-end;margin-top:6px">
          <button type="button" class="btn btn-primary btn-sm" id="btnAiGpsApplyFilter">⚡ Aplicar filtro (Rutas / POIs)</button>
        </div>
      </div>

      <details class="ai-preview-details">
        <summary>Ver o editar el prompt completo (<span id="aiGpsCharCount">${initial.prompt.length}</span> caracteres)</summary>
        <textarea id="aiGpsPreviewText" class="ai-prompt-textarea" rows="8" style="width:100%;height:160px;font-size:10.5px;font-family:monospace;padding:6px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface-alt);color:var(--ink-primary);resize:vertical">${escHtml(initial.prompt)}</textarea>
      </details>
    `;

    bindAiModeSwitcher(body, modal, ctx);
    const chkAll = body.querySelector('#aiGpsToggleAll');
    const secChks = Array.from(body.querySelectorAll('.ai-gps-sec-chk'));
    const qInput = body.querySelector('#aiGpsCustomQuestion');
    const previewTa = body.querySelector('#aiGpsPreviewText');
    const charEl = body.querySelector('#aiGpsCharCount');
    let manualEdit = false;

    const getSelectedIds = () => secChks.filter((c) => c.checked).map((c) => c.value);
    const refresh = () => {
      manualEdit = false;
      const { prompt } = buildLiveGpsPrompt({
        ...ctx,
        selectedSectionIds: getSelectedIds(),
        customQuestion: qInput ? qInput.value : ''
      });
      if (previewTa) previewTa.value = prompt;
      if (charEl) charEl.textContent = String(prompt.length);
      if (chkAll) chkAll.checked = secChks.length > 0 && secChks.every((c) => c.checked);
      return prompt;
    };
    const getFinalText = () => (manualEdit && previewTa ? previewTa.value : refresh());

    if (chkAll) {
      chkAll.addEventListener('change', () => {
        const v = Boolean(chkAll.checked);
        secChks.forEach((c) => { c.checked = v; });
        refresh();
      });
    }
    secChks.forEach((c) => c.addEventListener('change', refresh));
    if (qInput) qInput.addEventListener('input', refresh);
    if (previewTa) {
      previewTa.addEventListener('input', () => {
        manualEdit = true;
        if (charEl) charEl.textContent = String(previewTa.value.length);
      });
    }

    const gpsReturnState = { awaitingReturn: false, lastSentPrompt: '', lastAutoPasted: '' };
    const applyGpsFilterInput = body.querySelector('#aiGpsApplyInput');
    const tryPasteGpsFilter = (raw, isAuto = false) => {
      const text = String(raw || '').trim();
      if (!text) return false;
      if (isAuto && !parseAiFilterResponse(text)) return false;
      if (applyGpsFilterInput) {
        applyGpsFilterInput.value = text;
        try { applyGpsFilterInput.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {}
      }
      toast(
        isAuto
          ? '📥 Filtro devuelto por la IA pegado automáticamente. Pulsa «⚡ Aplicar filtro» para ejecutarlo.'
          : '📋 Portapapeles pegado en el filtro.',
        3400
      );
      return true;
    };
    bindAiReturnClipboardWatcher({
      modal,
      bridge,
      getState: () => gpsReturnState,
      onClipboard: (clip) => tryPasteGpsFilter(clip, true)
    });

    body.querySelector('#btnAiGpsOpenBrowser').addEventListener('click', async () => {
      const txt = getFinalText();
      const copied = await copyPromptToClipboard(txt, bridge);
      const pasteInUrl = settings.aiPasteInUrl !== false;
      const launchRes = launchAiUrl(targetUrl, bridge, {
        promptText: txt,
        useExternalBrowser: Boolean(settings.aiUseExternalBrowser),
        pasteInUrl,
        fallbackPrompts: pasteInUrl ? [buildCompactTextFallback(txt, 4200), buildCompactTextFallback(txt, 2600)] : []
      });
      gpsReturnState.lastSentPrompt = txt.trim();
      gpsReturnState.lastAutoPasted = '';
      gpsReturnState.awaitingReturn = true;
      toast(formatAiLaunchToast('Contexto GPS en vivo', copied, launchRes), 3600);
    });
    const btnGpsPaste = body.querySelector('#btnAiGpsPasteFilter');
    if (btnGpsPaste) {
      btnGpsPaste.addEventListener('click', async () => {
        const raw = await readClipboardText(bridge);
        if (!tryPasteGpsFilter(raw, false)) {
          toast('Portapapeles vacío o sin permiso. Mantén pulsado el cuadro para pegar manualmente.');
        }
      });
    }
    body.querySelector('#btnAiGpsCopy').addEventListener('click', async () => {
      const ok = await copyPromptToClipboard(getFinalText(), bridge);
      toast(ok ? '📋 Prompt GPS en vivo copiado.' : 'No se pudo copiar.');
    });
    body.querySelector('#btnAiGpsShare').addEventListener('click', async () => {
      const txt = getFinalText();
      if (bridge && typeof bridge.shareText === 'function') {
        try { bridge.shareText(txt, 'Asistente IA · GPS en vivo geoData'); return; } catch (_) {}
      }
      if (global.navigator && typeof global.navigator.share === 'function') {
        try { await global.navigator.share({ title: 'Asistente IA · GPS en vivo geoData', text: txt }); return; } catch (_) {}
      }
      const ok = await copyPromptToClipboard(txt, bridge);
      toast(ok ? '📋 Copiado para compartir manualmente.' : 'Copia el texto desde la vista previa.');
    });
    body.querySelector('#btnAiGpsApplyFilter').addEventListener('click', () => {
      const raw = applyGpsFilterInput ? applyGpsFilterInput.value : '';
      const routeFilter = parseAiFilterResponse(raw);
      const poiFilter = parseAiPoiResponse(raw);
      if (!routeFilter && !poiFilter) {
        toast('No se encontró ningún filtro válido de rutas o POIs (GEODATA_FILTER / GEODATA_POI_FILTER).', 3400);
        return;
      }
      gpsReturnState.awaitingReturn = false;
      modal.classList.remove('open');
      if (typeof ctx.onApplyLiveCombined === 'function') {
        ctx.onApplyLiveCombined({ routeFilter, poiFilter, raw });
      } else if (routeFilter && typeof ctx.onApplyFilter === 'function') {
        ctx.onApplyFilter(routeFilter);
      }
    });

    modal.classList.add('open');
  }

  /* ========================================================================
     11. AI Assistant for POIs (Visible POIs, Active Short-Route POIs,
         and Public Place Search) with 3 Return Actions
     ======================================================================== */

  const poiReturnState = {
    awaitingReturn: false,
    onAutoFill: null,
    watcherInstalled: false
  };

  function installPoiReturnWatcher() {
    if (poiReturnState.watcherInstalled) return;
    poiReturnState.watcherInstalled = true;
    const onReturn = () => {
      if (!poiReturnState.awaitingReturn) return;
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      if (typeof poiReturnState.onAutoFill === 'function') {
        setTimeout(() => {
          if (poiReturnState.awaitingReturn && typeof poiReturnState.onAutoFill === 'function') {
            poiReturnState.onAutoFill();
          }
        }, 350);
      }
    };
    document.addEventListener('visibilitychange', onReturn);
    global.addEventListener('focus', onReturn);
  }

  function parseAiPoiResponse(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return null;
    const blockMatch =
      text.match(/GEODATA_POI_FILTER([\s\S]*?)END_GEODATA_POI_FILTER/i) ||
      text.match(/GEODATA_FILTER([\s\S]*?)END_GEODATA_FILTER/i);
    const body = blockMatch ? blockMatch[1] : text;
    const out = { ids: [], publicPois: [], texto: '', categoria: '' };
    let foundAny = false;
    let inPublicBlock = false;

    const tryParsePublicPoiLine = (lineStr) => {
      const cleaned = lineStr.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim();
      if (!cleaned) return null;
      // Format: Nombre | lat, lon | categoria | descripcion
      const parts = cleaned.split('|').map((s) => s.trim());
      if (parts.length >= 2) {
        const coordM = parts[1].match(/(-?\d{1,2}\.\d{3,})\s*[,;\s]\s*(-?\d{1,3}\.\d{3,})/);
        if (coordM) {
          const lat = Number(coordM[1]);
          const lon = Number(coordM[2]);
          if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
            return {
              name: parts[0] || 'Sitio IA',
              lat,
              lon,
              category: (parts[2] || 'historia').toLowerCase().trim(),
              description: parts.slice(3).join(' · ').trim()
            };
          }
        }
      }
      // Fallback inline coords anywhere in line: Name (lat, lon) - desc
      const anyCoord = cleaned.match(/(-?\d{1,2}\.\d{4,})\s*,\s*(-?\d{1,3}\.\d{4,})/);
      if (anyCoord) {
        const lat = Number(anyCoord[1]);
        const lon = Number(anyCoord[2]);
        if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
          const before = cleaned.slice(0, anyCoord.index).replace(/[\(\[\-:,]+$/, '').trim();
          const after = cleaned.slice(anyCoord.index + anyCoord[0].length).replace(/^[\)\]\-:,]+/, '').trim();
          return {
            name: before || 'Sitio IA',
            lat,
            lon,
            category: 'historia',
            description: after
          };
        }
      }
      return null;
    };

    body.split(/\r?\n/).forEach((rawLine) => {
      const line = rawLine.trim();
      if (!line) return;
      const kv = line.match(/^\s*[-*]?\s*([a-zA-Z_]+)\s*:\s*(.*)$/);
      if (kv) {
        const key = kv[1].toLowerCase();
        const val = (kv[2] || '').trim();
        if (key === 'public_pois' || key === 'sitios_publicos' || key === 'nuevos_pois' || key === 'pois') {
          inPublicBlock = true;
          if (val) {
            val.split(/\s*;;\s*/).forEach((chunk) => {
              const p = tryParsePublicPoiLine(chunk);
              if (p) { out.publicPois.push(p); foundAny = true; }
            });
          }
          return;
        }
        inPublicBlock = false;
        if (!val || /^ningun|ninguna|n\/a|opcional|-$/i.test(val)) return;
        if (key === 'ids' || key === 'poi_ids' || key === 'orden') {
          const arr = val
            .split(/[,\s;]+/)
            .map((s) => s.trim().replace(/^[\[\("'`]+|[\]\)"'`\.]+$/g, ''))
            .filter((s) => s.length >= 2 && !/^id_poi_/i.test(s));
          arr.forEach((id) => {
            if (!out.ids.includes(id)) out.ids.push(id);
          });
          if (arr.length > 0) foundAny = true;
        } else if (key === 'texto' || key === 'buscar') {
          out.texto = val;
          foundAny = true;
        } else if (key === 'categoria' || key === 'category') {
          out.categoria = val.toLowerCase();
          foundAny = true;
        }
        return;
      }
      if (inPublicBlock || line.includes('|')) {
        const p = tryParsePublicPoiLine(line);
        if (p) {
          out.publicPois.push(p);
          foundAny = true;
        }
      }
    });
    return foundAny ? out : null;
  }

  function buildPoisPrompt(ctx = {}) {
    const incVis = ctx.includeVisible !== undefined ? Boolean(ctx.includeVisible) : ctx.mode !== 'pois_public_search';
    const incShort = ctx.includeShortRoute !== undefined ? Boolean(ctx.includeShortRoute) : ctx.mode === 'pois_short_route';
    const incPub = ctx.includePublic !== undefined ? Boolean(ctx.includePublic) : ctx.mode === 'pois_public_search';
    const visiblePois = Array.isArray(ctx.visiblePois) ? ctx.visiblePois.slice(0, 60) : [];
    const shortRoutePois = Array.isArray(ctx.shortRoutePois) ? ctx.shortRoutePois.slice(0, 40) : [];
    const publicPois = Array.isArray(ctx.publicPois) ? ctx.publicPois.slice(0, 40) : [];
    const selectedRoute = ctx.selectedRoute || null;
    const bounds = ctx.bounds || null;
    const center = ctx.center || null;
    const customQuestion = String(ctx.customQuestion || '').trim();
    const activeFiltersText = String(ctx.activeFiltersText || '').trim();

    const fmtPoiLine = (p, i) => {
      const desc = limitWords(String(p.description || '').replace(/\s+/g, ' ').trim(), 28);
      const cmts = Array.isArray(p.comments) && p.comments.length
        ? ' | Cmt: ' + limitWords(p.comments.slice(0, 2).map((c) => c.text || '').join(' / '), 18)
        : '';
      return `${i + 1}. [id=${p.uid || p.id}] ${p.name || 'POI'} (${p.category || 'otro'}, ${p.origin || p.source || 'poi'}) @ ${Number(p.lat).toFixed(5)},${Number(p.lon).toFixed(5)}${desc ? ` — ${desc}` : ''}${cmts}`;
    };

    const lines = [];
    lines.push('Eres un asistente experto en puntos de interés (POI) y planificación de rutas cortas en geoData GPS.');
    const roleHints = [];
    if (incVis) roleHints.push('analizar y filtrar los POIs visibles en pantalla devolviendo sus IDs exactos');
    if (incShort) roleHints.push('tener en cuenta las paradas de la ruta corta activa para filtrar, completar o reordenar');
    if (incPub) roleHints.push('buscar y proponer nuevos sitios públicos reales con coordenadas lat, lon precisas en la zona');
    lines.push('Objetivos activos: ' + (roleHints.length ? roleHints.join('; ') : 'responder sobre los POIs y sugerir puntos interesantes') + '.');

    if (center && Number.isFinite(center.lat) && Number.isFinite(center.lon)) {
      lines.push(`Centro del mapa: ${center.lat.toFixed(5)}, ${center.lon.toFixed(5)}${bounds ? ` (área visible: S ${bounds.south.toFixed(4)}, N ${bounds.north.toFixed(4)}, O ${bounds.west.toFixed(4)}, E ${bounds.east.toFixed(4)})` : ''}`);
    }
    if (activeFiltersText) lines.push(`Filtros activos de POI: ${activeFiltersText}`);
    if (selectedRoute) {
      lines.push(`Ruta seleccionada de referencia: "${selectedRoute.name}" (${selectedRoute.distanceKm || '?'} km, ${selectedRoute.activity || 'senderismo'}).`);
    }

    if (incVis && visiblePois.length > 0) {
      lines.push(`\n=== POIs VISIBLES / SELECCIONADOS EN PANTALLA (${visiblePois.length}) ===`);
      visiblePois.forEach((p, i) => lines.push(fmtPoiLine(p, i)));
    }
    if (incShort && shortRoutePois.length > 0) {
      lines.push(`\n=== POIs ACTUALES EN RUTA CORTA (${shortRoutePois.length}) ===`);
      shortRoutePois.forEach((p, i) => lines.push(fmtPoiLine(p, i)));
    }
    if (publicPois.length > 0) {
      lines.push(`\n=== PUNTOS PÚBLICOS YA SELECCIONADOS (${publicPois.length}) ===`);
      publicPois.forEach((p, i) => lines.push(fmtPoiLine(p, i)));
    }

    lines.push('\n=== PETICIÓN DEL USUARIO ===');
    lines.push(
      customQuestion ||
        (incPub && !incVis && !incShort
          ? 'Sugiere entre 5 y 10 sitios públicos interesantes reales en esta zona (historia, miradores, gastronomía, naturaleza).'
          : incShort
            ? 'Propón el mejor conjunto y orden de paradas para una ruta corta equilibrada.'
            : 'Selecciona los puntos más interesantes de la lista y explica brevemente por qué.')
    );

    lines.push('\n=== FORMATO DE RESPUESTA PARA PEGAR EN GEODATA ===');
    lines.push('Al final de tu respuesta incluye SIEMPRE este bloque exacto (no inventes IDs existentes; usa los [id=...] de arriba en orden recomendado):');
    lines.push('GEODATA_POI_FILTER');
    if (incVis || incShort || visiblePois.length > 0 || shortRoutePois.length > 0) {
      lines.push('ids: id1, id2, id3');
    }
    if (incPub || incShort) {
      lines.push('public_pois:');
      lines.push('- Nombre real del sitio | 36.77820, -6.35430 | historia | Descripción breve de 1 línea');
    }
    lines.push('END_GEODATA_POI_FILTER');
    lines.push('Categorías válidas para public_pois: historia, mirador, naturaleza, fauna, fuente, gastronomia, bodega, playa, parking, otro.');

    return { text: lines.join('\n') };
  }

  function ensureAiPoisModal() {
    let modal = document.getElementById('aiPoisModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'aiPoisModal';
    modal.className = 'modal-backdrop';
    modal.style.zIndex = '9858';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="modal-card" style="max-width:520px;width:calc(100% - 20px);max-height:90vh;overflow-y:auto">
        <div class="modal-header">
          <span class="modal-title">🤖 Asistente IA · POIs y Rutas Cortas</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btnCloseAiPoisModal" aria-label="Cerrar">✕</button>
        </div>
        <div id="aiPoisModalBody" style="font-size:12px;line-height:1.45"></div>
      </div>`;
    document.body.appendChild(modal);
    modal.querySelector('#btnCloseAiPoisModal').addEventListener('click', () => {
      modal.classList.remove('open');
    });
    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) modal.classList.remove('open');
    });
    return modal;
  }

  function openAiForPois(ctx = {}) {
    const toast = typeof ctx.toast === 'function' ? ctx.toast : () => {};
    const bridge = typeof ctx.getNativeBridge === 'function' ? ctx.getNativeBridge() : global.GeoDataAndroid || null;
    const settings = ctx.settings || {};
    const targetUrl = String(settings.aiUrl || DEFAULT_AI_URL).trim() || DEFAULT_AI_URL;
    const visiblePois = Array.isArray(ctx.visiblePois) ? ctx.visiblePois : [];
    const shortRoutePois = Array.isArray(ctx.shortRoutePois) ? ctx.shortRoutePois : [];
    const publicPois = Array.isArray(ctx.publicPois) ? ctx.publicPois : [];

    let incVis = visiblePois.length > 0;
    let incShort = shortRoutePois.length > 0;
    let incPub = visiblePois.length === 0 && shortRoutePois.length === 0;
    const modal = ensureAiPoisModal();
    const body = modal.querySelector('#aiPoisModalBody');
    if (!body) return;

    body.innerHTML = `
      ${renderAiModeSwitcherHtml(ctx)}
      <div class="mono" style="font-size:11px;color:var(--ink-secondary);margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <span>POIs pantalla: <strong>${visiblePois.length}</strong> · Ruta corta: <strong>${shortRoutePois.length}</strong> · Públicos: <strong>${publicPois.length}</strong></span>
      </div>

      <div style="display:flex;flex-direction:column;gap:5px;padding:7px 9px;border-radius:8px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle);margin-bottom:8px">
        <strong style="font-size:11.5px">Qué incluir en la consulta (combinable):</strong>
        <label class="check-row" style="margin:0;font-size:11.5px;cursor:pointer">
          <input type="checkbox" class="ai-poi-opt-chk" id="chkAiPoiVisible" ${incVis ? 'checked' : ''} />
          <span><strong>📍 POIs visibles en pantalla</strong> — Preguntar y filtrar por IDs (${visiblePois.length})</span>
        </label>
        <label class="check-row" style="margin:0;font-size:11.5px;cursor:pointer">
          <input type="checkbox" class="ai-poi-opt-chk" id="chkAiPoiShortRoute" ${incShort ? 'checked' : ''} />
          <span><strong>🚶 POIs de ruta corta activa</strong> — Incluir paradas para filtrar o reordenar (${shortRoutePois.length})</span>
        </label>
        <label class="check-row" style="margin:0;font-size:11.5px;cursor:pointer">
          <input type="checkbox" class="ai-poi-opt-chk" id="chkAiPoiPublicSearch" ${incPub ? 'checked' : ''} />
          <span><strong>🏛 Búsqueda de sitios públicos</strong> — Buscar nuevos sitios públicos en la zona con la IA</span>
        </label>
      </div>

      <div style="margin-bottom:8px">
        <label for="aiPoiCustomQuestion" style="display:block;font-weight:700;font-size:11.5px;margin-bottom:3px">Tu pregunta o criterio</label>
        <textarea id="aiPoiCustomQuestion" class="ai-custom-q-input" rows="2" placeholder="Ej.: Dime cuáles tienen buenas vistas o restaurantes cerca y ordénalos para un paseo de 1 hora..." style="width:100%;font-size:11.5px;padding:6px 8px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--ink-primary);resize:vertical"></textarea>
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
        <button type="button" class="btn btn-primary btn-sm" id="btnAiPoiOpenBrowser" style="flex:1;min-width:140px">🚀 Abrir IA</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnAiPoiCopy">📋 Copiar</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnAiPoiShare">↗️ Compartir</button>
      </div>

      <details style="margin-bottom:8px">
        <summary style="cursor:pointer;font-size:11px;color:var(--ink-secondary)">👁 Ver vista previa del prompt (<span id="aiPoiCharCount">0</span> car.)</summary>
        <textarea id="aiPoiPromptPreview" readonly rows="5" style="width:100%;margin-top:4px;font-size:10.5px;font-family:monospace;padding:6px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface-alt);color:var(--ink-primary)"></textarea>
      </details>

      <div style="padding:8px 10px;border-radius:8px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px">
          <strong style="font-size:11.5px">📥 Respuesta de la IA (GEODATA_POI_FILTER)</strong>
          <button type="button" class="btn btn-ghost btn-sm" id="btnAiPoiPaste" style="padding:2px 7px;font-size:10.5px;border:1px solid var(--border-subtle)">📋 Pegar</button>
        </div>
        <textarea id="aiPoiReturnInput" rows="3" placeholder="Pega aquí el bloque GEODATA_POI_FILTER devuelto por la IA..." style="width:100%;font-size:11px;font-family:monospace;padding:6px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--ink-primary);margin-bottom:6px"></textarea>
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          <button type="button" class="btn btn-primary btn-sm" id="btnAiPoiApplyFilter" style="flex:1;min-width:110px">🎯 Aplicar filtro</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnAiPoiAddShortRoute" style="flex:1;min-width:125px">🚶 Añadir a ruta corta</button>
          <button type="button" class="btn btn-ochre btn-sm" id="btnAiPoiCreateRoute" style="flex:1;min-width:125px">🗺 Crear ruta con todos</button>
        </div>
      </div>
    `;

    const qInput = body.querySelector('#aiPoiCustomQuestion');
    const previewEl = body.querySelector('#aiPoiPromptPreview');
    const charCntEl = body.querySelector('#aiPoiCharCount');
    const returnInput = body.querySelector('#aiPoiReturnInput');

    bindAiModeSwitcher(body, modal, ctx);
    const chkVisEl = body.querySelector('#chkAiPoiVisible');
    const chkShortEl = body.querySelector('#chkAiPoiShortRoute');
    const chkPubEl = body.querySelector('#chkAiPoiPublicSearch');

    const getFinalText = () =>
      buildPoisPrompt({
        ...ctx,
        includeVisible: chkVisEl ? chkVisEl.checked : incVis,
        includeShortRoute: chkShortEl ? chkShortEl.checked : incShort,
        includePublic: chkPubEl ? chkPubEl.checked : incPub,
        customQuestion: qInput ? qInput.value : ''
      }).text;

    const refreshPreview = () => {
      const txt = getFinalText();
      if (previewEl) previewEl.value = txt;
      if (charCntEl) charCntEl.textContent = String(txt.length);
    };
    refreshPreview();

    body.querySelectorAll('.ai-poi-opt-chk').forEach((chk) => {
      chk.addEventListener('change', refreshPreview);
    });
    if (qInput) qInput.addEventListener('input', refreshPreview);

    installPoiReturnWatcher();
    const tryAutoPaste = async () => {
      try {
        let clip = '';
        if (bridge && typeof bridge.readClipboardText === 'function') clip = String(bridge.readClipboardText() || '');
        else if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.readText) {
          clip = await global.navigator.clipboard.readText();
        }
        if (clip && (/GEODATA_POI_FILTER|GEODATA_FILTER|public_pois:|ids:/i.test(clip))) {
          if (returnInput) returnInput.value = clip;
          toast('📋 Bloque de respuesta IA pegado automáticamente. Elige qué acción aplicar.', 2800);
        }
      } catch (_) {}
    };

    body.querySelector('#btnAiPoiOpenBrowser').addEventListener('click', async () => {
      const fullText = getFinalText();
      await copyPromptToClipboard(fullText, bridge);
      const launch = buildAiLaunchUrl(targetUrl, fullText, {
        pasteInUrl: settings.aiPasteInUrl !== false
      });
      poiReturnState.awaitingReturn = true;
      poiReturnState.onAutoFill = tryAutoPaste;
      if (bridge && typeof bridge.openExternalUrl === 'function') {
        try { bridge.openExternalUrl(launch.url, Boolean(settings.aiUseExternalBrowser)); } catch (_) { global.open(launch.url, '_blank', 'noopener'); }
      } else {
        global.open(launch.url, '_blank', 'noopener');
      }
      toast(
        launch.mode === 'query'
          ? '🚀 IA abierta con la consulta lista (y copiada al portapapeles).'
          : '📋 Consulta completa copiada al portapapeles. Pégala en la IA y vuelve con la respuesta.',
        3400
      );
    });

    body.querySelector('#btnAiPoiCopy').addEventListener('click', async () => {
      const ok = await copyPromptToClipboard(getFinalText(), bridge);
      toast(ok ? '📋 Prompt de POIs copiado.' : 'No se pudo copiar.');
    });

    body.querySelector('#btnAiPoiShare').addEventListener('click', async () => {
      const txt = getFinalText();
      if (bridge && typeof bridge.shareText === 'function') {
        try { bridge.shareText(txt, 'Asistente IA · POIs geoData'); return; } catch (_) {}
      }
      if (global.navigator && typeof global.navigator.share === 'function') {
        try { await global.navigator.share({ title: 'Asistente IA · POIs geoData', text: txt }); return; } catch (_) {}
      }
      const ok = await copyPromptToClipboard(txt, bridge);
      toast(ok ? '📋 Copiado para compartir manualmente.' : 'Copia el texto desde la vista previa.');
    });

    body.querySelector('#btnAiPoiPaste').addEventListener('click', async () => {
      try {
        let clip = '';
        if (bridge && typeof bridge.readClipboardText === 'function') clip = String(bridge.readClipboardText() || '');
        else if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.readText) {
          clip = await global.navigator.clipboard.readText();
        }
        if (clip && returnInput) {
          returnInput.value = clip;
          toast('📋 Pegado desde el portapapeles.', 1800);
        } else {
          toast('Portapapeles vacío o sin permiso. Mantén pulsado el cuadro para pegar manualmente.');
        }
      } catch (_) {
        toast('Mantén pulsado el cuadro para pegar manualmente.');
      }
    });

    const handleReturnAction = (actionKind) => {
      const raw = returnInput ? returnInput.value : '';
      const parsed = parseAiPoiResponse(raw);
      if (!parsed) {
        toast('No se encontraron IDs ni public_pois válidos (bloque GEODATA_POI_FILTER).', 3400);
        return;
      }
      poiReturnState.awaitingReturn = false;
      modal.classList.remove('open');
      if (typeof ctx.onApplyPoiResult === 'function') {
        ctx.onApplyPoiResult(parsed, actionKind);
      }
    };

    body.querySelector('#btnAiPoiApplyFilter').addEventListener('click', () => handleReturnAction('filter'));
    body.querySelector('#btnAiPoiAddShortRoute').addEventListener('click', () => handleReturnAction('add_short_route'));
    body.querySelector('#btnAiPoiCreateRoute').addEventListener('click', () => handleReturnAction('create_route'));

    modal.classList.add('open');
  }

  /* ========================================================================
     Asistente IA «¿Cómo lo hago?» (Guía interactiva paso a paso + panel lateral)
     ======================================================================== */

  const HELP_HTML_URL = 'https://miguelangelwwwgoogle.github.io/geoData/ayuda.html';
  const HELP_PDF_URL = 'https://miguelangelwwwgoogle.github.io/geoData/Guia_geoData_GPS.pdf';

  const HOWTO_PRESETS = [
    {
      id: 'load_route',
      label: '🗺 Cargar / buscar ruta',
      prompt: 'Cómo buscar, filtrar o cargar una ruta (en Biblioteca, descargar rutas públicas enriquecidas en Nuevas, importar GPX/KMZ o importar desde un enlace de Google Maps).'
    },
    {
      id: 'create_route',
      label: '✏️ Crear / editar ruta',
      prompt: 'Cómo crear o editar una ruta (calcular A→B con alternativas como recorridos, dibujar a mano, crear ruta corta desde POIs y activar giros automáticos).'
    },
    {
      id: 'navigate_gps',
      label: '🧭 Seguir y grabar GPS',
      prompt: 'Cómo seguir una ruta y grabar un recorrido GPS (alternar ETE/ETA, medir distancia o polilínea desde GPS, añadir punto solo a la grabación y guardar como recorrido o ruta).'
    },
    {
      id: 'live_share',
      label: '📡 Transmitir en vivo / Unirme',
      prompt: 'Cómo compartir mi posición y ruta activa en vivo (Privado con enlace, Sala de grupo o Público en live.html) o unirme a la ruta compartida de otros usuarios.'
    },
    {
      id: 'backup_sync',
      label: '☁️ Copia de seguridad y Sync',
      prompt: 'Cómo configurar la copia de seguridad incremental automática en Google Drive (1 toque) o con el directorio /DriveSyncFiles/Geodata usando Autosync for Google Drive.'
    },
    {
      id: 'pois_maps',
      label: '📍 POIs, fotos y G.Maps',
      prompt: 'Cómo añadir y editar POIs, indexar la galería de fotos / GeoTag, usar el filtro dinámico y límite de POIs, o abrir indicaciones en coche en Google Maps.'
    },
    {
      id: 'activities',
      label: '📊 Actividades y gráficas',
      prompt: 'Cómo analizar mis salidas en Actividades: forma/fatiga PMC, vista tabular completa, gráfica evolutiva de hasta 3 métricas, Tracks y convertir recorridos en ruta madre.'
    },
    {
      id: 'settings_setup',
      label: '⚙️ Ajustes / Modo Simple',
      prompt: 'Cómo configurar geoData desde el principio en Ajustes (Modo Simple vs Experto, nombre de usuario, visibilidad de módulos, BLE, mapas offline, Capas GIS y Cronología).'
    }
  ];

  const HOWTO_APP_MAP_REFERENCE = [
    'MAPA DE PANTALLAS, PESTAÑAS Y BOTONES REALES DE GEODATA GPS (v2.1.1):',
    '- Pestañas principales (barra superior/lateral):',
    '  1) 📚 Biblioteca: buscador lugar/Google Maps, puntos A y B (+pie / +bici con alternativas en recorridos), radio/distancia/actividad, botones Buscar Biblioteca y Buscar Públicas (descarga directa enriquecida con DEM+OSM+Wikipedia+Wikimedia en categoría "Nuevas"), búsqueda textual, filtros avanzados, botón 🤖 IA, categorías (Todas, Nuevas, Mis Rutas, Tracks, Actividades, Recientes, Cronología), lista de rutas con botón Activar/Ruta activa, botón coche Google Maps y botón Actividades.',
    '  2) 🧭 Ruta (Ruta activa): cabecera con Activar/Desactivar, IA, Editar, Sentido, Volver atrás, botón Giros automáticos (50m/15°), coche Google Maps, Recorridos/Tracks (incluye ruta madre resaltada; botones convertir en ruta madre o ruta independiente), POIs, Comentarios, Meteorología (capa viento/lluvia), GeoTag fotos, Descargar/Compartir (GPX, KMZ, Informe PDF), Mapas offline y DEM.',
    '  3) 📍 POI: buscador por texto/categorías/origen (Todos, Biblioteca, De rutas, Públicos, Fotos, Cronología), radio y Filtro dinámico, límite configurable de POIs en pantalla, galería de fotos, crear Ruta corta con POIs seleccionados, fusionar POIs, botón coche Google Maps.',
    '  4) 📊 Actividades: checkbox "Solo actividades", filtro por ruta específica (resetable), gráficas PMC (CTL/ATL/TSB/ACWR), vista Tabular completa deslizante horizontalmente, Gráfica evolutiva en panel aparte con hasta 3 campos de la tabla, asistente IA deportivo.',
    '  5) 📐 Capas (GIS): crear/importar/exportar GeoJSON/KML/KMZ, editar capa (polígonos, líneas, medición, árboles, tareas, setas, arqueología), tarjeta inferior con áreas/perímetros y edición.',
    '  6) 🕒 Crono. (Cronología): calendario diario/mensual, estancias > 30 min, recorrido del día, desplazamiento completo de detalle.',
    '  7) ⚙ Ajustes: Modo interfaz (Simple / Experto), Accesos (❓ Ayuda, 🌙 Tema, 🤖 ¿Cómo lo hago?), Visibilidad (Módulos + Datos en vivo + botones Medir distancia/polilínea + botón Añadir punto en grabación + Límite de POIs en pantalla por defecto 100), Perfil biométrico y Nombre de usuario (visible en POIs y seguimiento en vivo), GPS/Cursor/Anti-saltos/BLE, Asistente IA (URL IA), Galería de fotos, Capas GIS, Cronología, Mapas offline, Copia y sincronización automática (Directorio de sincronización por defecto /DriveSyncFiles/Geodata para Autosync for Google Drive + 📁 Autorizar carpeta + ☁️ Conectar Drive + 🔄 Sincronizar ahora + 📦 Copia completa + ⚙️ Opciones avanzadas Apps Script/Web Client ID), Backup JSON manual, 🚀 Actualizar app y ✨ Novedades.',
    '- Controles del mapa:',
    '  * Barra superior: 🤖 (Asistente IA en vivo/rutas/POIs), 📡 (Seguimiento en vivo: Privado/Sala/Público, Unirse a ruta, live.html; tú como flecha y los demás como muñequitos con nombre de Ajustes al pulsar), selector de mapas (OSM, Topo, Satélite, Senderos WMT, Catastro, IGN España), Brújula (Norte / Rumbo arriba).',
    '  * Barra izquierda de visualización: desplegable Ruta/POI + ver/ocultar rutas, ver/ocultar POIs, Capas GIS, Marco de fotos, Limpiar.',
    '  * Barra derecha GPS: 🧭 Seguir ruta, 📍 Añadir POI, ◎ Centrar/Seguir GPS, 📏 Medir punto, 📐 Medir polilínea (+ Ruta → B), ● Grabar, 📌 Añadir punto solo a grabación, ⏸ Pausa, ■ Guardar.',
    '  * Barra superior HUD en navegación: pulsar en ETE alterna a ETA (hora estimada de llegada).',
    '  * Panel inferior deslizable: Altura, Velocidad, Pulso, GPS, 👁 Visualización (filtros sincronizados de rutas y POIs + Filtro dinámico + check POIs de ruta activa), Capas, Crono.'
  ].join('\n');

  const howToReturnState = {
    awaitingReturn: false,
    onAutoFill: null,
    watcherInstalled: false
  };

  function installHowToReturnWatcher() {
    if (howToReturnState.watcherInstalled) return;
    howToReturnState.watcherInstalled = true;
    const trigger = () => {
      if (!howToReturnState.awaitingReturn) return;
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const fn = howToReturnState.onAutoFill;
      howToReturnState.awaitingReturn = false;
      if (typeof fn === 'function') setTimeout(fn, 280);
    };
    document.addEventListener('visibilitychange', trigger);
    global.addEventListener('focus', trigger);
  }

  const HOWTO_SCREENSHOT_CATALOG = [
    { key: 'settings-sync', src: 'docs/img/settings-sync.png', label: 'Ajustes · Copia y Drive/Autosync' },
    { key: 'modal-howto-ai', src: 'docs/img/modal-howto-ai.png', label: 'Asistente ¿Cómo lo hago?' },
    { key: 'floating-howto-guide', src: 'docs/img/floating-howto-guide.png', label: 'Guía flotante paso a paso' },
    { key: 'screen-live-web', src: 'docs/img/screen-live-web.png', label: 'Web en vivo (live.html)' },
    { key: 'modal-live-share', src: 'docs/img/modal-live-share.png', label: 'Seguimiento en vivo (📡)' },
    { key: 'drawer-filters', src: 'docs/img/drawer-filters.png', label: 'Panel inferior · Visualización y gráficas' },
    { key: 'tab-settings', src: 'docs/img/tab-settings.png', label: 'Pestaña ⚙ Ajustes' },
    { key: 'tab-library', src: 'docs/img/tab-library.png', label: 'Pestaña 📚 Biblioteca' },
    { key: 'tab-detail', src: 'docs/img/tab-detail.png', label: 'Pestaña 🧭 Ruta activa' },
    { key: 'tab-pois', src: 'docs/img/tab-pois.png', label: 'Pestaña 📍 POIs y galería' },
    { key: 'tab-activities', src: 'docs/img/tab-activities.png', label: 'Pestaña 📊 Actividades' },
    { key: 'tab-gis', src: 'docs/img/tab-gis.png', label: 'Pestaña 📐 Capas GIS' },
    { key: 'tab-crono', src: 'docs/img/tab-crono.png', label: 'Pestaña 🕒 Cronología' },
    { key: 'screen-map', src: 'docs/img/screen-map.png', label: 'Pantalla Mapa y controles GPS' }
  ];

  const HOWTO_IMG_DATA_CACHE = new Map();

  function resolveStepScreenshot(st) {
    if (!st) return null;
    if (st.image && typeof st.image === 'string' && /^docs\/img\/[a-z0-9._-]+\.(?:png|jpe?g|webp)$/i.test(st.image.trim())) {
      const explicit = st.image.trim();
      const found = HOWTO_SCREENSHOT_CATALOG.find((c) => c.src === explicit);
      return found || { key: 'custom', src: explicit, label: st.screen || 'Captura móvil' };
    }
    const scr = normText(st.screen || '');
    const btn = normText(st.button || '');
    const act = normText(st.action || '');
    const all = `${scr} ${btn} ${act}`;

    const byKey = (k) => HOWTO_SCREENSHOT_CATALOG.find((c) => c.key === k) || null;

    if (all.includes('drivesyncfiles') || all.includes('autosync') || all.includes('copia') || all.includes('sincroniz') || all.includes('autorizar carpeta') || (all.includes('drive') && !all.includes('google maps'))) {
      return byKey('settings-sync');
    }
    if (all.includes('live.html') || all.includes('web publica') || all.includes('github pages')) {
      return byKey('screen-live-web');
    }
    if (all.includes('en vivo') || all.includes('seguimiento en vivo') || all.includes('sala') || all.includes('transmitir') || all.includes('emitir') || all.includes('trazado recorrido') || (st.screen || '').includes('📡') || (st.button || '').includes('📡')) {
      return byKey('modal-live-share');
    }
    if (all.includes('como lo hago')) {
      return byKey('modal-howto-ai');
    }
    if (all.includes('guia flotante') || all.includes('guia lateral')) {
      return byKey('floating-howto-guide');
    }
    if (scr.includes('visualiz') || all.includes('filtro dinamico') || all.includes('panel inferior') || all.includes('grafica de altitud') || all.includes('pestana visualizacion')) {
      return byKey('drawer-filters');
    }
    if (scr.includes('ajuste') || scr.includes('ajust') || scr.includes('config')) {
      return byKey('tab-settings');
    }
    if (scr.includes('biblioteca') || scr.includes('bib')) {
      return byKey('tab-library');
    }
    if (scr.includes('ruta activa') || scr === 'ruta' || scr.includes('detalle')) {
      return byKey('tab-detail');
    }
    if (scr.includes('poi') || scr.includes('punto')) {
      return byKey('tab-pois');
    }
    if (scr.includes('actividad') || scr.includes('activ')) {
      return byKey('tab-activities');
    }
    if (scr.includes('capa') || scr.includes('gis')) {
      return byKey('tab-gis');
    }
    if (scr.includes('crono')) {
      return byKey('tab-crono');
    }
    if (scr.includes('mapa')) {
      return byKey('screen-map');
    }

    // Secondary inference from button + action when screen label is generic
    if (all.includes('ajuste') || all.includes('modo simple') || all.includes('modo experto') || all.includes('actualizar app') || all.includes('nombre de usuario') || all.includes('limite de poi') || all.includes('perfil biometrico') || all.includes('bluetooth') || all.includes('pulso ble')) {
      return byKey('tab-settings');
    }
    if (all.includes('biblioteca') || all.includes('rutas publicas') || all.includes('importar gpx') || all.includes('a->b') || all.includes('a→b') || all.includes('categoria')) {
      return byKey('tab-library');
    }
    if (all.includes('invertir sentido') || all.includes('giros automaticos') || all.includes('recorrido') || all.includes('ruta madre') || all.includes('informe pdf') || all.includes('tracks')) {
      return byKey('tab-detail');
    }
    if (all.includes('poi') || all.includes('galeria') || all.includes('ruta corta') || all.includes('google maps')) {
      return byKey('tab-pois');
    }
    if (all.includes('tabular') || all.includes('pmc') || all.includes('3 campos') || all.includes('actividad')) {
      return byKey('tab-activities');
    }
    if (all.includes('capa') || all.includes('gis') || all.includes('poligono') || all.includes('geojson') || all.includes('kml')) {
      return byKey('tab-gis');
    }
    if (all.includes('crono') || all.includes('estancia')) {
      return byKey('tab-crono');
    }
    if (all.includes('grabar') || all.includes('seguir ruta') || all.includes('medir') || all.includes('polilinea') || all.includes('brujula') || all.includes('mapa') || all.includes('gps')) {
      return byKey('screen-map');
    }
    return byKey('screen-map');
  }

  function openHowToImageLightbox(src, caption = '') {
    if (!src) return;
    let lb = document.getElementById('howtoImgLightbox');
    if (lb) lb.remove();
    lb = document.createElement('div');
    lb.id = 'howtoImgLightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:9960',
      'background:rgba(2,6,23,0.88)',
      'display:flex',
      'flex-direction:column',
      'align-items:center',
      'justify-content:center',
      'padding:14px',
      'gap:10px'
    ].join(';');
    lb.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;width:min(440px, 100%);gap:8px;color:#f8fafc">
        <strong style="font-size:13px">📱 ${escHtml(caption || 'Pantalla de geoData GPS')}</strong>
        <button type="button" class="btn btn-secondary btn-sm" id="btnCloseHowToLightbox" style="padding:4px 10px">✕ Cerrar</button>
      </div>
      <img src="${escHtml(src)}" alt="${escHtml(caption)}" style="max-width:min(420px, 94vw);max-height:78vh;border-radius:14px;border:2px solid rgba(74,222,128,0.6);box-shadow:0 16px 40px rgba(0,0,0,0.6);object-fit:contain;background:#0f172a" />
      <div style="font-size:11px;color:#94a3b8">Pulsa fuera o en «Cerrar» para volver a la guía</div>`;
    document.body.appendChild(lb);
    const close = () => lb.remove();
    lb.querySelector('#btnCloseHowToLightbox').addEventListener('click', close);
    lb.addEventListener('click', (ev) => {
      if (ev.target === lb) close();
    });
  }

  async function resolveImageAsDataUrl(relSrc) {
    if (!relSrc) return '';
    if (HOWTO_IMG_DATA_CACHE.has(relSrc)) return HOWTO_IMG_DATA_CACHE.get(relSrc);
    const fallbackUrl = `https://miguelangelwwwgoogle.github.io/geoData/${relSrc.replace(/^\/+/, '')}`;
    try {
      const resp = await fetch(relSrc, { cache: 'force-cache' });
      if (resp && resp.ok) {
        const blob = await resp.blob();
        const dataUrl = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => resolve('');
          reader.readAsDataURL(blob);
        });
        if (dataUrl && dataUrl.startsWith('data:image/')) {
          HOWTO_IMG_DATA_CACHE.set(relSrc, dataUrl);
          return dataUrl;
        }
      }
    } catch (_) {}
    return fallbackUrl;
  }

  function buildHowToPrompt({ customQuestion = '', selectedPresetIds = [], currentMode = 'expert', userName = '' } = {}) {
    const chosen = HOWTO_PRESETS.filter((p) => selectedPresetIds.includes(p.id));
    const qClean = String(customQuestion || '').trim();
    const lines = [
      'Actúa como tutor experto paso a paso de la aplicación **geoData GPS** (v2.1.3).',
      'Responde siempre en español claro, directo y práctico para un usuario que va a ir pulsando los botones mientras lee tu guía.',
      '',
      '=== DOCUMENTACIÓN OFICIAL DE REFERENCIA ===',
      `- Guía ilustrada HTML (con capturas móviles reales): ${HELP_HTML_URL}`,
      `- Guía completa en PDF: ${HELP_PDF_URL}`,
      'Consulta la guía oficial si tienes acceso web y apóyate en el mapa exacto de pantallas y botones de abajo (no inventes botones que no existan).',
      '',
      HOWTO_APP_MAP_REFERENCE,
      '',
      '=== CONTEXTO ACTUAL DEL USUARIO ===',
      `- Modo de interfaz activo: ${currentMode === 'simple' ? 'Simple (si un paso requiere Modo Experto, indícalo en el paso 1)' : 'Experto'}${userName ? ` · Usuario: ${userName}` : ''}`,
      ''
    ];

    if (chosen.length > 0) {
      lines.push('=== TEMAS SELECCIONADOS ===');
      chosen.forEach((p, idx) => lines.push(`${idx + 1}. ${p.label}: ${p.prompt}`));
      lines.push('');
    }
    if (qClean) {
      lines.push('=== PREGUNTA CONCRETA DEL USUARIO ===');
      lines.push(qClean);
      lines.push('');
    } else if (!chosen.length) {
      lines.push('=== PREGUNTA ===');
      lines.push('Explícame paso a paso cómo dar mis primeros pasos esenciales en geoData GPS (configurar Ajustes, cargar una ruta, seguirla con GPS y activar la copia de seguridad).');
      lines.push('');
    }

    lines.push('=== FORMATO OBLIGATORIO DE RESPUESTA (PARA GUÍA FLOTANTE LATERAL EN GEODATA) ===');
    lines.push('1. Da primero una explicación breve (2-3 líneas) y luego SIEMPRE incluye al final este bloque exacto (entre 3 y 10 pasos claros y concretos, nombrando la pantalla/pestaña exacta y el botón o campo exacto a pulsar):');
    lines.push('GEODATA_GUIDE');
    lines.push('titulo: Título corto de lo que vamos a hacer');
    lines.push('paso: Pantalla o Pestaña | Botón o campo exacto | Qué hacer en ese paso');
    lines.push('paso: Pantalla o Pestaña | Botón o campo exacto | Siguiente acción concreta');
    lines.push('nota: Consejo breve o aviso importante (opcional)');
    lines.push('END_GEODATA_GUIDE');

    return { text: lines.join('\n') };
  }

  function parseAiHowToGuide(rawText) {
    const raw = String(rawText || '').trim();
    if (!raw) return null;

    let titulo = 'Guía paso a paso · geoData';
    const steps = [];
    const notes = [];

    // 1. Primary structured block: GEODATA_GUIDE ... END_GEODATA_GUIDE
    const blockMatch = raw.match(/GEODATA_GUIDE([\s\S]*?)END_GEODATA_GUIDE/i);
    if (blockMatch && blockMatch[1]) {
      const lines = blockMatch[1].split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      for (const line of lines) {
        const clean = line.replace(/^[-*•]\s*/, '').replace(/\*\*/g, '').trim();
        if (/^titulo\s*:/i.test(clean)) {
          const v = clean.replace(/^titulo\s*:/i, '').trim();
          if (v) titulo = v;
        } else if (/^nota\s*:/i.test(clean)) {
          const v = clean.replace(/^nota\s*:/i, '').trim();
          if (v) notes.push(v);
        } else if (/^paso\s*\d*\s*:/i.test(clean)) {
          const body = clean.replace(/^paso\s*\d*\s*:/i, '').trim();
          const parts = body.split('|').map((s) => s.trim());
          if (parts.length >= 3) {
            steps.push({ screen: parts[0], button: parts[1], action: parts.slice(2).join(' · ') });
          } else if (parts.length === 2) {
            steps.push({ screen: parts[0], button: '', action: parts[1] });
          } else if (body) {
            steps.push({ screen: 'geoData', button: '', action: body });
          }
        }
      }
    }

    // 2. Graceful fallback: parse numbered or bulleted steps if AI omitted delimiters
    if (steps.length === 0) {
      const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      for (const line of lines) {
        if (/^#+\s+/.test(line) && titulo === 'Guía paso a paso · geoData') {
          titulo = line.replace(/^#+\s+/, '').replace(/\*\*/g, '').trim().slice(0, 70);
          continue;
        }
        const mNum = line.match(/^(?:\d+[\.\)]\s+|[-*•]\s+)(.+)$/);
        if (mNum && mNum[1]) {
          const content = mNum[1].trim();
          const boldMatch = content.match(/\*\*([^*]{2,45})\*\*/);
          const btnHint = boldMatch ? boldMatch[1].trim() : '';
          const plain = content.replace(/\*\*/g, '').trim();
          let screen = 'geoData';
          if (/ajustes|config|drive|autosync|copia/i.test(plain)) screen = '⚙ Ajustes';
          else if (/biblioteca/i.test(plain)) screen = '📚 Biblioteca';
          else if (/ruta activa|detalle/i.test(plain)) screen = '🧭 Ruta';
          else if (/\bpoi\b|puntos de inter/i.test(plain)) screen = '📍 POI';
          else if (/actividades|tabular|pmc/i.test(plain)) screen = '📊 Actividades';
          else if (/capas|gis/i.test(plain)) screen = '📐 Capas';
          else if (/cronolog/i.test(plain)) screen = '🕒 Crono.';
          else if (/en vivo|live\.html|sala|transmitir/i.test(plain)) screen = '📡 En vivo';
          else if (/visualizaci|filtro din/i.test(plain)) screen = '👁 Visualización';
          else if (/mapa|brújula|gps|grabar/i.test(plain)) screen = '🗺 Mapa';
          steps.push({ screen, button: btnHint, action: plain });
        }
      }
    }

    if (steps.length === 0) {
      steps.push({ screen: 'geoData', button: '', action: raw.replace(/\*\*/g, '').slice(0, 600) });
    }

    return {
      titulo,
      steps: steps.slice(0, 20),
      note: notes.join(' ')
    };
  }

  function detectQuickJumpTab(screenText, buttonText = '', actionText = '') {
    const matchText = (raw) => {
      const t = normText(raw || '');
      if (!t) return null;
      if (t.includes('en vivo') || t.includes('seguimiento en vivo') || t.includes('live') || t.includes('sala') || t.includes('transmitir') || t.includes('trazado recorrido')) {
        return { tab: 'live_modal', label: '📡 Ir' };
      }
      if (t.includes('visualizacion') || t.includes('filtro dinamico')) {
        return { tab: 'drawer:filters', label: '👁 Ir' };
      }
      if (t.includes('ajuste') || t.includes('ajust.') || t.includes('config') || t.includes('drive') || t.includes('autosync') || t.includes('copia') || t.includes('sincroniz') || t.includes('modo simple') || t.includes('modo experto') || t.includes('perfil') || t.includes('actualizar app')) {
        return { tab: 'share', label: '⚙ Ir' };
      }
      if (t.includes('biblioteca') || t.includes('bib.')) return { tab: 'library', label: '📚 Ir' };
      if (t.includes('ruta activa') || t === 'ruta' || t.includes('detalle') || t.includes('recorrido') || t.includes('invertir sentido') || t.includes('giros')) return { tab: 'detail', label: '🧭 Ir' };
      if (t.includes('poi') || t.includes('punto de interes') || t.includes('galeria') || t.includes('ruta corta')) return { tab: 'pois', label: '📍 Ir' };
      if (t.includes('actividad') || t.includes('activ.') || t.includes('tabular') || t.includes('pmc')) return { tab: 'activities', label: '📊 Ir' };
      if (t.includes('capa') || t.includes('gis') || t.includes('poligono')) return { tab: 'gis', label: '📐 Ir' };
      if (t.includes('crono') || t.includes('estancia')) return { tab: 'crono', label: '🕒 Ir' };
      if (t.includes('grafica') || t.includes('altitud') || t.includes('altura')) return { tab: 'drawer:elevation', label: '📈 Ir' };
      if (t.includes('velocidad')) return { tab: 'drawer:speed', label: '⚡ Ir' };
      if (t.includes('mapa') || t.includes('grabar') || t.includes('seguir') || t.includes('medir') || t.includes('brujula') || t.includes('gps')) return { tab: 'map', label: '🗺 Ir' };
      return null;
    };
    return matchText(screenText) || matchText(`${buttonText} ${actionText}`);
  }

  function buildDownloadableGuideHtml(guide, imgSrcMap = {}) {
    const safeTitle = escHtml((guide && guide.titulo) || 'Guía paso a paso · geoData GPS');
    const itemsHtml = ((guide && guide.steps) || []).map((st, idx) => {
      const shot = resolveStepScreenshot(st);
      const resolvedSrc = shot ? (imgSrcMap[shot.src] || `https://miguelangelwwwgoogle.github.io/geoData/${shot.src}`) : '';
      const imgBlock = shot && resolvedSrc
        ? `<div class="shot-box"><img src="${escHtml(resolvedSrc)}" alt="${escHtml(shot.label)}" class="shot-img" onclick="openLb(this.src, this.alt)" /><span class="shot-cap">📱 ${escHtml(shot.label)} (pulsa para ampliar)</span></div>`
        : '';
      return `
      <li class="step">
        <label class="step-row">
          <input type="checkbox" />
          <div class="step-body">
            <div class="badges">
              <span class="badge num">${idx + 1}</span>
              ${st.screen ? `<span class="badge scr">${escHtml(st.screen)}</span>` : ''}
              ${st.button ? `<span class="badge btn-tag">${escHtml(st.button)}</span>` : ''}
            </div>
            <div class="action">${escHtml(st.action)}</div>
            ${imgBlock}
          </div>
        </label>
      </li>`;
    }).join('\n');
    const noteHtml = guide && guide.note
      ? `<div class="note"><strong>💡 Nota:</strong> ${escHtml(guide.note)}</div>`
      : '';
    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle} · geoData GPS</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background:#0f172a; color:#f8fafc; margin:0; padding:16px; line-height:1.45; }
  .wrap { max-width:680px; margin:0 auto; background:#1e293b; border:1px solid #334155; border-radius:14px; padding:16px 18px; }
  h1 { margin:0 0 6px; font-size:18px; color:#4ade80; }
  .sub { font-size:12px; color:#94a3b8; margin-bottom:14px; }
  ol { list-style:none; padding:0; margin:0; display:flex; flex-direction:column; gap:10px; }
  .step { background:#0f172a; border:1px solid #334155; border-radius:10px; padding:10px 12px; }
  .step-row { display:flex; gap:10px; align-items:flex-start; cursor:pointer; }
  .step-row input { margin-top:4px; transform:scale(1.15); }
  .step-row input:checked + .step-body { opacity:0.5; text-decoration:line-through; }
  .badges { display:flex; flex-wrap:wrap; gap:5px; margin-bottom:4px; }
  .badge { font-size:11px; font-weight:700; padding:2px 7px; border-radius:999px; }
  .badge.num { background:#16a34a; color:#fff; }
  .badge.scr { background:#1d4ed8; color:#dbeafe; }
  .badge.btn-tag { background:#334155; color:#f8fafc; border:1px solid #475569; }
  .action { font-size:13.5px; color:#e2e8f0; }
  .shot-box { margin-top:8px; display:flex; align-items:center; gap:10px; padding:6px 8px; border-radius:8px; background:#1e293b; border:1px solid #334155; }
  .shot-img { width:68px; height:112px; object-fit:cover; object-position:top center; border-radius:8px; border:1.5px solid #475569; cursor:zoom-in; flex-shrink:0; }
  .shot-cap { font-size:11.5px; color:#94a3b8; }
  .note { margin-top:12px; padding:9px 11px; border-radius:9px; background:rgba(245,158,11,0.14); border-left:3px solid #f59e0b; font-size:12.5px; color:#fde68a; }
  #lb { display:none; position:fixed; inset:0; background:rgba(2,6,23,0.9); z-index:99; flex-direction:column; align-items:center; justify-content:center; padding:16px; gap:10px; }
  #lb.open { display:flex; }
  #lb img { max-width:94vw; max-height:80vh; border-radius:12px; border:2px solid #4ade80; }
  @media print { body { background:#fff; color:#111; } .wrap { background:#fff; border-color:#ccc; } .step { background:#f8fafc; border-color:#cbd5e1; } .action { color:#111; } }
</style>
</head>
<body>
  <div class="wrap">
    <h1>📌 ${safeTitle}</h1>
    <div class="sub">Guía rápida generada con geoData GPS · <a href="${HELP_HTML_URL}" style="color:#38bdf8">Manual completo</a></div>
    <ol>${itemsHtml}</ol>
    ${noteHtml}
  </div>
  <div id="lb" onclick="this.classList.remove('open')">
    <strong id="lbCap" style="color:#f8fafc;font-size:13px"></strong>
    <img id="lbImg" src="" alt="" />
    <span style="color:#94a3b8;font-size:11px">Pulsa en cualquier lugar para cerrar</span>
  </div>
  <script>
    function openLb(src, cap) {
      document.getElementById('lbImg').src = src;
      document.getElementById('lbCap').textContent = '📱 ' + (cap || 'Pantalla geoData');
      document.getElementById('lb').classList.add('open');
    }
  </script>
</body>
</html>`;
  }

  async function downloadHowToGuideHtml(guide, ctx = {}) {
    if (!guide) return false;
    const toast = typeof ctx.toast === 'function' ? ctx.toast : () => {};
    // Preload unique mobile screenshots as inline data URLs so downloaded HTML works 100% offline
    const uniqueSrcs = Array.from(new Set(
      (guide.steps || [])
        .map((st) => resolveStepScreenshot(st))
        .filter((s) => s && s.src)
        .map((s) => s.src)
    ));
    const imgSrcMap = {};
    await Promise.all(uniqueSrcs.map(async (src) => {
      imgSrcMap[src] = await resolveImageAsDataUrl(src);
    }));

    const html = buildDownloadableGuideHtml(guide, imgSrcMap);
    const slug = normText(guide.titulo || 'guia').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 42) || 'paso-a-paso';
    const filename = `guia-geodata-${slug}.html`;
    if (typeof ctx.onDownloadGuide === 'function') {
      try {
        ctx.onDownloadGuide(filename, html);
        return true;
      } catch (err) {
        toast('Error guardando la guía: ' + (err && err.message ? err.message : String(err)));
        return false;
      }
    }
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (_) {}
    }, 300);
    return true;
  }

  function renderFloatingHowToGuide(guide, ctx = {}) {
    if (!guide || !Array.isArray(guide.steps) || !guide.steps.length) return;
    let panel = document.getElementById('floatingHowToGuide');
    if (panel) panel.remove();

    const initW = Math.min(316, Math.max(220, window.innerWidth - 16));
    const initH = Math.min(Math.round(window.innerHeight * 0.56), 460);
    const initLeft = Math.max(8, window.innerWidth - initW - 8);
    const initTop = Math.max(56, window.innerHeight - initH - 72);

    panel = document.createElement('aside');
    panel.id = 'floatingHowToGuide';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Guía paso a paso');
    panel.style.cssText = [
      'position:fixed',
      `left:${initLeft}px`,
      `top:${initTop}px`,
      `width:${initW}px`,
      `height:${initH}px`,
      'min-width:210px',
      'min-height:130px',
      'max-width:calc(100vw - 12px)',
      'max-height:calc(100vh - 16px)',
      'z-index:9400',
      'display:flex',
      'flex-direction:column',
      'background:var(--bg-surface, #16201d)',
      'color:var(--ink-primary, #eef4f1)',
      'border:1.5px solid var(--accent-pine, #22c55e)',
      'border-radius:12px',
      'box-shadow:0 10px 28px rgba(0,0,0,0.48)',
      'overflow:hidden',
      'font-size:11.5px',
      'box-sizing:border-box'
    ].join(';');

    const total = guide.steps.length;
    const renderBody = () => {
      const stepsHtml = guide.steps.map((st, idx) => {
        const jump = detectQuickJumpTab(st.screen || '', st.button || '', st.action || '');
        const shot = resolveStepScreenshot(st);
        const thumbHtml = shot
          ? `<div class="howto-step-thumb-wrap" data-shot-src="${escHtml(shot.src)}" data-shot-cap="${escHtml(shot.label)}" title="Pulsa para ver la pantalla móvil en grande">
               <img class="howto-step-thumb" src="${escHtml(shot.src)}" alt="${escHtml(shot.label)}" loading="lazy" onerror="this.closest('.howto-step-thumb-wrap').style.display='none'" />
               <div class="howto-step-thumb-cap"><strong>📱 ${escHtml(shot.label)}</strong><span>Pulsa la captura para ampliar</span></div>
             </div>`
          : '';
        return `
          <div class="howto-step-item" data-step-idx="${idx}" style="padding:6px 8px;border-radius:8px;background:var(--bg-surface-alt, #1d2a26);border:1px solid var(--border-subtle, #2b3c37);display:flex;gap:7px;align-items:flex-start">
            <input type="checkbox" class="howto-step-chk" data-step-idx="${idx}" style="margin-top:3px;flex-shrink:0" />
            <div class="howto-step-txt" style="flex:1;min-width:0;line-height:1.35">
              <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:2px">
                <span style="font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:var(--accent-pine, #16a34a);color:#fff">${idx + 1}</span>
                ${st.screen ? `<span style="font-size:10px;font-weight:700;padding:1px 6px;border-radius:6px;background:rgba(59,130,246,0.2);color:#93c5fd">${escHtml(st.screen)}</span>` : ''}
                ${st.button ? `<span style="font-size:10px;font-weight:700;padding:1px 6px;border-radius:6px;background:var(--bg-surface, #0f172a);border:1px solid var(--border-subtle, #334155);color:var(--ink-primary, #f8fafc)">${escHtml(st.button)}</span>` : ''}
                ${jump ? `<button type="button" class="btn btn-ghost btn-sm howto-jump-btn" data-jump-tab="${escHtml(jump.tab)}" data-step-idx="${idx}" style="padding:1px 6px;font-size:9.5px;margin-left:auto;border:1px solid rgba(74,222,128,0.45)">${jump.label}</button>` : ''}
              </div>
              <div style="color:var(--ink-secondary, #cbd5e1)">${escHtml(st.action)}</div>
              ${thumbHtml}
            </div>
          </div>`;
      }).join('');

      return `
        <div id="floatingHowToHeader" title="Arrastra desde aquí para mover la guía" style="display:flex;align-items:center;gap:5px;padding:7px 9px;background:var(--bg-surface-alt, #1d2a26);border-bottom:1px solid var(--border-subtle, #2b3c37);cursor:move;touch-action:none;user-select:none;flex-shrink:0">
          <span aria-hidden="true" style="font-size:12px;color:var(--ink-muted, #94a3b8);flex-shrink:0;line-height:1">⠿</span>
          <strong style="flex:1;font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escHtml(guide.titulo)}">📌 ${escHtml(guide.titulo)}</strong>
          <span class="mono" id="floatingHowToProgress" style="font-size:10px;color:var(--accent-pine, #4ade80);font-weight:800;flex-shrink:0">0/${total}</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btnFloatingHowToDownload" title="Descargar esta guía en HTML" style="padding:2px 6px;font-size:11px">⬇</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btnFloatingHowToToggle" title="Minimizar / expandir guía" style="padding:2px 6px;font-size:11px">−</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btnFloatingHowToClose" title="Cerrar guía" style="padding:2px 6px;font-size:11px">✕</button>
        </div>
        <div id="floatingHowToList" style="flex:1;min-height:0;padding:7px 7px 20px 7px;overflow-y:auto;display:flex;flex-direction:column;gap:6px">
          ${stepsHtml}
          ${guide.note ? `<div style="font-size:10.5px;padding:6px 8px;border-radius:7px;background:rgba(245,158,11,0.14);border-left:3px solid #f59e0b;color:var(--ink-primary)">💡 ${escHtml(guide.note)}</div>` : ''}
        </div>
        <div id="btnFloatingHowToResize" role="separator" aria-label="Cambiar tamaño de la guía" title="Arrastra para cambiar ancho y alto" style="position:absolute;right:0;bottom:0;width:24px;height:24px;cursor:nwse-resize;touch-action:none;display:flex;align-items:flex-end;justify-content:flex-end;padding:3px;color:var(--accent-pine, #4ade80);background:linear-gradient(135deg, transparent 48%, rgba(34,197,94,0.28) 49%);border-bottom-right-radius:10px;user-select:none">
          <span aria-hidden="true" style="font-size:11px;line-height:1;font-weight:800">◢</span>
        </div>`;
    };

    panel.innerHTML = renderBody();
    document.body.appendChild(panel);

    let minimized = false;
    let savedWidth = initW;
    let savedHeight = initH;
    const headerEl = panel.querySelector('#floatingHowToHeader');
    const listEl = panel.querySelector('#floatingHowToList');
    const progEl = panel.querySelector('#floatingHowToProgress');
    const toggleBtn = panel.querySelector('#btnFloatingHowToToggle');
    const resizeHandle = panel.querySelector('#btnFloatingHowToResize');

    const clampPosition = () => {
      const rect = panel.getBoundingClientRect();
      const maxLeft = Math.max(6, window.innerWidth - Math.min(rect.width, window.innerWidth - 12) - 6);
      const maxTop = Math.max(6, window.innerHeight - Math.min(rect.height, window.innerHeight - 12) - 6);
      const curLeft = parseFloat(panel.style.left);
      const curTop = parseFloat(panel.style.top);
      const nextLeft = Math.max(6, Math.min(maxLeft, Number.isFinite(curLeft) ? curLeft : rect.left));
      const nextTop = Math.max(6, Math.min(maxTop, Number.isFinite(curTop) ? curTop : rect.top));
      panel.style.left = `${Math.round(nextLeft)}px`;
      panel.style.top = `${Math.round(nextTop)}px`;
    };

    // Drag header to move anywhere on screen (touch & mouse via Pointer Events)
    if (headerEl) {
      let dragActive = false;
      let dragPointerId = null;
      let dragStartX = 0;
      let dragStartY = 0;
      let panelStartLeft = 0;
      let panelStartTop = 0;

      headerEl.addEventListener('pointerdown', (ev) => {
        if (ev.target && ev.target.closest('button')) return;
        dragActive = true;
        dragPointerId = ev.pointerId;
        const rect = panel.getBoundingClientRect();
        dragStartX = ev.clientX;
        dragStartY = ev.clientY;
        panelStartLeft = rect.left;
        panelStartTop = rect.top;
        panel.style.left = `${Math.round(rect.left)}px`;
        panel.style.top = `${Math.round(rect.top)}px`;
        panel.style.right = 'auto';
        panel.style.bottom = 'auto';
        try { headerEl.setPointerCapture(ev.pointerId); } catch (_) {}
        ev.preventDefault();
      });

      headerEl.addEventListener('pointermove', (ev) => {
        if (!dragActive || ev.pointerId !== dragPointerId) return;
        const rect = panel.getBoundingClientRect();
        const maxLeft = Math.max(6, window.innerWidth - rect.width - 6);
        const maxTop = Math.max(6, window.innerHeight - rect.height - 6);
        const nextLeft = Math.max(6, Math.min(maxLeft, panelStartLeft + (ev.clientX - dragStartX)));
        const nextTop = Math.max(6, Math.min(maxTop, panelStartTop + (ev.clientY - dragStartY)));
        panel.style.left = `${Math.round(nextLeft)}px`;
        panel.style.top = `${Math.round(nextTop)}px`;
      });

      const endDrag = (ev) => {
        if (!dragActive || ev.pointerId !== dragPointerId) return;
        dragActive = false;
        dragPointerId = null;
        try { headerEl.releasePointerCapture(ev.pointerId); } catch (_) {}
      };
      headerEl.addEventListener('pointerup', endDrag);
      headerEl.addEventListener('pointercancel', endDrag);
    }

    // Drag bottom-right corner handle to resize both width and height (touch & mouse)
    if (resizeHandle) {
      let resizeActive = false;
      let resizePointerId = null;
      let resizeStartX = 0;
      let resizeStartY = 0;
      let startW = initW;
      let startH = initH;

      resizeHandle.addEventListener('pointerdown', (ev) => {
        if (minimized) return;
        resizeActive = true;
        resizePointerId = ev.pointerId;
        const rect = panel.getBoundingClientRect();
        resizeStartX = ev.clientX;
        resizeStartY = ev.clientY;
        startW = rect.width;
        startH = rect.height;
        panel.style.left = `${Math.round(rect.left)}px`;
        panel.style.top = `${Math.round(rect.top)}px`;
        panel.style.right = 'auto';
        panel.style.bottom = 'auto';
        try { resizeHandle.setPointerCapture(ev.pointerId); } catch (_) {}
        ev.preventDefault();
        ev.stopPropagation();
      });

      resizeHandle.addEventListener('pointermove', (ev) => {
        if (!resizeActive || ev.pointerId !== resizePointerId) return;
        const rect = panel.getBoundingClientRect();
        const maxW = Math.max(210, window.innerWidth - rect.left - 6);
        const maxH = Math.max(130, window.innerHeight - rect.top - 6);
        const nextW = Math.round(Math.max(210, Math.min(maxW, startW + (ev.clientX - resizeStartX))));
        const nextH = Math.round(Math.max(130, Math.min(maxH, startH + (ev.clientY - resizeStartY))));
        savedWidth = nextW;
        savedHeight = nextH;
        panel.style.width = `${nextW}px`;
        panel.style.height = `${nextH}px`;
      });

      const endResize = (ev) => {
        if (!resizeActive || ev.pointerId !== resizePointerId) return;
        resizeActive = false;
        resizePointerId = null;
        try { resizeHandle.releasePointerCapture(ev.pointerId); } catch (_) {}
      };
      resizeHandle.addEventListener('pointerup', endResize);
      resizeHandle.addEventListener('pointercancel', endResize);
    }

    const onWinResize = () => {
      if (!document.body.contains(panel)) {
        window.removeEventListener('resize', onWinResize);
        return;
      }
      clampPosition();
    };
    window.addEventListener('resize', onWinResize);

    panel.querySelectorAll('.howto-step-chk').forEach((chk) => {
      chk.addEventListener('change', () => {
        const item = chk.closest('.howto-step-item');
        const txt = item && item.querySelector('.howto-step-txt');
        if (txt) {
          txt.style.opacity = chk.checked ? '0.45' : '1';
          txt.style.textDecoration = chk.checked ? 'line-through' : 'none';
        }
        const done = panel.querySelectorAll('.howto-step-chk:checked').length;
        if (progEl) progEl.textContent = `${done}/${total}`;
      });
    });

    panel.querySelectorAll('.howto-step-thumb-wrap').forEach((wrap) => {
      wrap.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const src = wrap.getAttribute('data-shot-src');
        const cap = wrap.getAttribute('data-shot-cap') || '';
        if (src) openHowToImageLightbox(src, cap);
      });
    });

    panel.querySelectorAll('.howto-jump-btn').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const tab = btn.getAttribute('data-jump-tab');
        const idx = Number(btn.getAttribute('data-step-idx'));
        const st = Number.isFinite(idx) && guide.steps[idx] ? guide.steps[idx] : {};
        if (typeof ctx.onNavigateToTab === 'function' && tab) {
          ctx.onNavigateToTab({
            tab,
            screen: st.screen || '',
            button: st.button || '',
            action: st.action || ''
          });
        }
      });
    });

    toggleBtn.addEventListener('click', () => {
      minimized = !minimized;
      if (listEl) listEl.style.display = minimized ? 'none' : 'flex';
      if (resizeHandle) resizeHandle.style.display = minimized ? 'none' : 'flex';
      if (minimized) {
        panel.style.minHeight = '0';
        panel.style.height = 'auto';
        panel.style.width = `${Math.min(savedWidth, 250)}px`;
      } else {
        panel.style.minHeight = '130px';
        panel.style.width = `${Math.min(savedWidth, Math.max(210, window.innerWidth - 12))}px`;
        panel.style.height = `${Math.min(savedHeight, Math.max(130, window.innerHeight - 16))}px`;
      }
      clampPosition();
      toggleBtn.textContent = minimized ? '＋' : '−';
    });

    panel.querySelector('#btnFloatingHowToDownload').addEventListener('click', async () => {
      await downloadHowToGuideHtml(guide, ctx);
    });

    panel.querySelector('#btnFloatingHowToClose').addEventListener('click', () => {
      window.removeEventListener('resize', onWinResize);
      panel.remove();
    });
  }

  function ensureAiHowToModal() {
    let modal = document.getElementById('aiHowToModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'aiHowToModal';
    modal.className = 'modal-backdrop';
    modal.style.zIndex = '9860';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="modal-card" style="max-width:530px;width:calc(100% - 20px);max-height:92vh;overflow-y:auto">
        <div class="modal-header">
          <span class="modal-title">🤖 ¿Cómo lo hago? · Asistente IA geoData</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btnCloseAiHowToModal" aria-label="Cerrar">✕</button>
        </div>
        <div id="aiHowToModalBody" style="font-size:12px;line-height:1.45"></div>
      </div>`;
    document.body.appendChild(modal);
    modal.querySelector('#btnCloseAiHowToModal').addEventListener('click', () => {
      modal.classList.remove('open');
    });
    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) modal.classList.remove('open');
    });
    return modal;
  }

  function openAiForHowTo(ctx = {}) {
    const toast = typeof ctx.toast === 'function' ? ctx.toast : () => {};
    const bridge = typeof ctx.getNativeBridge === 'function' ? ctx.getNativeBridge() : global.GeoDataAndroid || null;
    const settings = ctx.settings || {};
    const targetUrl = String(settings.aiUrl || DEFAULT_AI_URL).trim() || DEFAULT_AI_URL;
    const modal = ensureAiHowToModal();
    const body = modal.querySelector('#aiHowToModalBody');
    if (!body) return;

    const selectedPresets = new Set();

    const chipsHtml = HOWTO_PRESETS.map((p) => `
      <button type="button" class="btn btn-secondary btn-sm ai-howto-preset-btn" data-preset-id="${p.id}" style="justify-content:flex-start;text-align:left;font-size:11px;padding:5px 7px;white-space:normal;line-height:1.25">
        ${escHtml(p.label)}
      </button>`).join('');

    body.innerHTML = `
      <div style="font-size:11px;color:var(--ink-secondary);margin-bottom:7px;padding:6px 8px;border-radius:8px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle)">
        Pregunta qué quieres hacer usando como referencia la <a href="ayuda.html" target="_blank" rel="noopener" style="color:var(--accent-pine);font-weight:700">guía HTML</a> y el <a href="Guia_geoData_GPS.pdf" target="_blank" rel="noopener" style="color:var(--accent-pine);font-weight:700">PDF</a>. Al volver con la respuesta podrás <strong>fijarla a un lado</strong> o <strong>descargarla</strong> para ir haciéndolo paso a paso.
      </div>

      <div style="margin-bottom:8px">
        <div style="font-weight:700;font-size:11.5px;margin-bottom:4px">Accesos rápidos (elige uno o varios, o escribe tu pregunta):</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px">${chipsHtml}</div>
      </div>

      <div style="margin-bottom:8px">
        <label for="aiHowToQuestionInput" style="display:block;font-weight:700;font-size:11.5px;margin-bottom:3px">¿Qué quieres hacer en geoData?</label>
        <textarea id="aiHowToQuestionInput" class="ai-custom-q-input" rows="2" placeholder="Ej.: Quiero crear una sala en vivo para salir con 3 amigos y que me vean en el mapa..." style="width:100%;font-size:12px;padding:7px 8px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--ink-primary);resize:vertical"></textarea>
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
        <button type="button" class="btn btn-primary btn-sm" id="btnAiHowToOpenBrowser" style="flex:1;min-width:140px">🚀 Abrir IA en navegador</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnAiHowToCopy">📋 Copiar</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnAiHowToShare">↗️ Compartir</button>
      </div>

      <details style="margin-bottom:8px">
        <summary style="cursor:pointer;font-size:11px;color:var(--ink-secondary)">👁 Ver prompt completo con referencia HTML/PDF (<span id="aiHowToCharCount">0</span> car.)</summary>
        <textarea id="aiHowToPromptPreview" readonly rows="5" style="width:100%;margin-top:4px;font-size:10.5px;font-family:monospace;padding:6px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface-alt);color:var(--ink-primary)"></textarea>
      </details>

      <div style="padding:8px 10px;border-radius:8px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px">
          <strong style="font-size:11.5px">📥 A la vuelta: pega la guía devuelta por la IA</strong>
          <button type="button" class="btn btn-ghost btn-sm" id="btnAiHowToPaste" style="padding:2px 7px;font-size:10.5px;border:1px solid var(--border-subtle)">📋 Pegar</button>
        </div>
        <textarea id="aiHowToReturnInput" rows="3" placeholder="Pega aquí la respuesta (o bloque GEODATA_GUIDE) devuelta por la IA..." style="width:100%;font-size:11.5px;font-family:monospace;padding:6px 8px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--ink-primary);margin-bottom:6px"></textarea>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-primary btn-sm" id="btnAiHowToOpenSideGuide" style="flex:1;min-width:140px">📌 Abrir guía a un lado</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnAiHowToDownloadGuide">⬇ Descargar guía</button>
        </div>
      </div>
    `;

    const qInput = body.querySelector('#aiHowToQuestionInput');
    const previewEl = body.querySelector('#aiHowToPromptPreview');
    const charCntEl = body.querySelector('#aiHowToCharCount');
    const returnInput = body.querySelector('#aiHowToReturnInput');

    const getFinalText = () => buildHowToPrompt({
      customQuestion: qInput ? qInput.value : '',
      selectedPresetIds: Array.from(selectedPresets),
      currentMode: ctx.currentMode || 'expert',
      userName: ctx.userName || ''
    }).text;

    const refreshPreview = () => {
      const txt = getFinalText();
      if (previewEl) previewEl.value = txt;
      if (charCntEl) charCntEl.textContent = String(txt.length);
    };
    refreshPreview();

    body.querySelectorAll('.ai-howto-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-preset-id');
        if (!pid) return;
        if (selectedPresets.has(pid)) {
          selectedPresets.delete(pid);
          btn.classList.remove('btn-primary');
          btn.classList.add('btn-secondary');
        } else {
          selectedPresets.add(pid);
          btn.classList.remove('btn-secondary');
          btn.classList.add('btn-primary');
        }
        refreshPreview();
      });
    });
    if (qInput) qInput.addEventListener('input', refreshPreview);

    installHowToReturnWatcher();
    const tryAutoPaste = async () => {
      try {
        let clip = '';
        if (bridge && typeof bridge.readClipboardText === 'function') clip = String(bridge.readClipboardText() || '');
        else if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.readText) {
          clip = await global.navigator.clipboard.readText();
        }
        if (clip && (/GEODATA_GUIDE|paso:/i.test(clip))) {
          if (returnInput) returnInput.value = clip;
          toast('📋 Guía devuelta por la IA pegada automáticamente. Pulsa «Abrir guía a un lado» o «Descargar».', 3200);
        }
      } catch (_) {}
    };

    body.querySelector('#btnAiHowToOpenBrowser').addEventListener('click', async () => {
      const fullText = getFinalText();
      await copyPromptToClipboard(fullText, bridge);
      const launch = buildAiLaunchUrl(targetUrl, fullText, {
        pasteInUrl: settings.aiPasteInUrl !== false
      });
      howToReturnState.awaitingReturn = true;
      howToReturnState.onAutoFill = tryAutoPaste;
      if (bridge && typeof bridge.openExternalUrl === 'function') {
        try { bridge.openExternalUrl(launch.url, Boolean(settings.aiUseExternalBrowser)); } catch (_) { global.open(launch.url, '_blank', 'noopener'); }
      } else {
        global.open(launch.url, '_blank', 'noopener');
      }
      toast(
        launch.mode === 'query'
          ? '🚀 IA abierta con tu consulta (y copiada al portapapeles). Al volver pega la guía aquí.'
          : '📋 Consulta copiada al portapapeles. Pégala en la IA y vuelve con la guía.',
        3600
      );
    });

    body.querySelector('#btnAiHowToCopy').addEventListener('click', async () => {
      const ok = await copyPromptToClipboard(getFinalText(), bridge);
      toast(ok ? '📋 Consulta «¿Cómo lo hago?» copiada.' : 'No se pudo copiar.');
    });

    body.querySelector('#btnAiHowToShare').addEventListener('click', async () => {
      const txt = getFinalText();
      if (bridge && typeof bridge.shareText === 'function') {
        try { bridge.shareText(txt, '¿Cómo lo hago? · geoData GPS'); return; } catch (_) {}
      }
      if (global.navigator && typeof global.navigator.share === 'function') {
        try { await global.navigator.share({ title: '¿Cómo lo hago? · geoData GPS', text: txt }); return; } catch (_) {}
      }
      const ok = await copyPromptToClipboard(txt, bridge);
      toast(ok ? '📋 Copiado para compartir manualmente.' : 'Copia el texto desde la vista previa.');
    });

    body.querySelector('#btnAiHowToPaste').addEventListener('click', async () => {
      try {
        let clip = '';
        if (bridge && typeof bridge.readClipboardText === 'function') clip = String(bridge.readClipboardText() || '');
        else if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.readText) {
          clip = await global.navigator.clipboard.readText();
        }
        if (clip && returnInput) {
          returnInput.value = clip;
          toast('📋 Pegado desde el portapapeles.', 1800);
        } else {
          toast('Portapapeles vacío o sin permiso. Mantén pulsado el cuadro para pegar manualmente.');
        }
      } catch (_) {
        toast('Mantén pulsado el cuadro para pegar manualmente.');
      }
    });

    body.querySelector('#btnAiHowToOpenSideGuide').addEventListener('click', () => {
      const raw = returnInput ? returnInput.value : '';
      const guide = parseAiHowToGuide(raw);
      if (!guide) {
        toast('Pega primero la respuesta o el bloque GEODATA_GUIDE devuelto por la IA.', 3200);
        return;
      }
      howToReturnState.awaitingReturn = false;
      modal.classList.remove('open');
      renderFloatingHowToGuide(guide, ctx);
      toast(`📌 Guía lateral abierta (${guide.steps.length} pasos). Puedes ir tachándolos mientras usas la app.`, 3800);
    });

    body.querySelector('#btnAiHowToDownloadGuide').addEventListener('click', async () => {
      const raw = returnInput ? returnInput.value : '';
      const guide = parseAiHowToGuide(raw);
      if (!guide) {
        toast('Pega primero la respuesta de la IA para descargarla como guía.', 3200);
        return;
      }
      await downloadHowToGuideHtml(guide, ctx);
    });

    modal.classList.add('open');
  }

  global.AiRouteAssistant = {
    DEFAULT_AI_URL,
    DEFAULT_GIS_RADIUS_M,
    DEFAULT_GIS_MAX_ITEMS,
    PROMPT_SECTION_DEFS,
    LIB_PROMPT_SECTIONS,
    ACT_PROMPT_SECTIONS,
    GPS_PROMPT_SECTIONS,
    HOWTO_PRESETS,
    HOWTO_SCREENSHOT_CATALOG,
    buildRoutePrompt,
    openAiForRoute,
    buildLibraryPrompt,
    parseAiFilterResponse,
    openAiForLibrary,
    buildActivitiesPrompt,
    openAiForActivities,
    buildLiveGpsPrompt,
    openAiForLiveGps,
    parseAiPoiResponse,
    buildPoisPrompt,
    openAiForPois,
    buildHowToPrompt,
    parseAiHowToGuide,
    resolveStepScreenshot,
    detectQuickJumpTab,
    renderFloatingHowToGuide,
    downloadHowToGuideHtml,
    openAiForHowTo,
    buildAiLaunchUrl,
    parseAiMultimediaReply,
    cleanAiArtifacts,
    htmlToMarkdown,
    renderCommentMarkdownHtml,
    stripMarkdownToPlainText,
    extractMapCoordsFromUrl
  };
})(window);
