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
      'ANÁLISIS SOLICITADO',
      '',
      '1. Resumen general',
      '',
      'Describe el recorrido, sus características geográficas, longitud, desnivel, dificultad y principales particularidades.',
      '',
      'Indica si los datos permiten determinar razonablemente el nivel de dificultad y qué factores podrían modificarlo.',
      '',
      '2. Meteorología',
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
      'Si la actividad está prevista para una fecha demasiado lejana para disponer de una previsión fiable, indícalo expresamente.',
      '',
      '3. Alertas y seguridad',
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
      'No afirmes que existe una alerta si no puedes verificarla.',
      '',
      '4. Lugares interesantes que visitar',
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
      'Diferencia los elementos registrados en geoData de los descubiertos mediante búsquedas externas.',
      '',
      '5. Servicios y logística',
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
      'Indica cuándo no se ha podido verificar que un servicio esté abierto o disponible.',
      '',
      '6. Análisis del recorrido',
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
      'Relaciona las recomendaciones con los puntos y coordenadas de la ruta.',
      '',
      '7. Recomendaciones prácticas',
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
      '- Posibles alternativas si las condiciones meteorológicas son desfavorables.',
      '',
      '8. Resumen ejecutivo',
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
      'Indica si recomendarías realizar la ruta en las condiciones consultadas y explica los motivos.',
      '',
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
      'El informe debe ser práctico, descriptivo y adaptado a la ruta concreta, evitando explicaciones genéricas sobre senderismo y conciso para que se pueda visualizar en una o dos pantallas de PC.',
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
        hasCoords: Boolean(firstPt)
      }
    };
  }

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

  function launchAiUrl(url, bridge) {
    const clean = String(url || '').trim() || DEFAULT_AI_URL;
    const safeUrl = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    if (bridge && typeof bridge.openExternalUrl === 'function') {
      try {
        return Boolean(bridge.openExternalUrl(safeUrl, true));
      } catch (_) {}
    }
    try {
      global.open(safeUrl, '_blank', 'noopener,noreferrer');
      return true;
    } catch (_) {
      return false;
    }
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
      <div class="modal-card" style="max-width:480px;width:calc(100% - 20px)">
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

    toast('⏳ Preparando contexto de ruta para IA...', 2200);

    setTimeout(async () => {
      const { prompt, stats } = buildRoutePrompt(ctx);
      if (!prompt) {
        toast('No hay datos suficientes de esta ruta para generar el prompt.');
        return;
      }
      const copied = await copyPromptToClipboard(prompt, bridge);
      const missingNotes = [];
      if (!stats.hasCoords) missingNotes.push('sin coordenadas');
      if (stats.gisCount === 0) missingNotes.push('sin elementos GIS cercanos');

      const opened = launchAiUrl(targetUrl, bridge);
      const modal = ensureAiPromptModal();
      const body = modal.querySelector('#aiPromptModalBody');
      if (body) {
        body.innerHTML = `
          <div style="padding:8px 10px;border-radius:8px;background:var(--accent-pine-soft);border:1px solid var(--accent-pine);margin-bottom:8px">
            <strong>${copied ? '✅ Contexto copiado al portapapeles.' : '⚠️ No se pudo copiar automáticamente.'}</strong><br/>
            <span>Pégalo en la conversación de tu IA (${escHtml(targetUrl)}). <em>Puedes cambiar las preguntas o añadir otras concretas antes de enviarlo.</em></span>
          </div>
          <div class="mono" style="font-size:11px;color:var(--ink-secondary);margin-bottom:8px">
            Ruta: <strong>${escHtml(route.name || 'Sin nombre')}</strong> · ${stats.trackPts} pts trazado · ${stats.gisCount}/${stats.totalGis} elem. GIS (radio ${stats.radiusM} m)${missingNotes.length ? ` · ⚠ ${escHtml(missingNotes.join(', '))}` : ''}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
            <button type="button" class="btn btn-primary btn-sm" id="btnAiCopyAgain">📋 Copiar de nuevo</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btnAiSharePrompt">📤 Compartir</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btnAiOpenBrowser">🌐 Abrir IA</button>
          </div>
          <details style="font-size:11px">
            <summary style="cursor:pointer;font-weight:700;color:var(--accent-pine);margin-bottom:4px">Ver o editar prompt completo (${prompt.length} caracteres)</summary>
            <textarea id="aiPromptPreviewText" style="width:100%;height:190px;font-size:10.5px;font-family:monospace;padding:6px;border-radius:6px;border:1px solid var(--border-subtle);background:var(--bg-surface-alt);color:var(--ink-primary)">${escHtml(prompt)}</textarea>
          </details>
          <div style="font-size:10.5px;color:var(--ink-muted);margin-top:6px">
            ${opened ? 'Navegador solicitado en modo flotante/externo.' : 'Pulsa «Abrir IA» si el navegador no se abrió automáticamente.'} La preparación del prompt funciona también sin Internet.
          </div>
        `;
        const getCurrentText = () => {
          const ta = body.querySelector('#aiPromptPreviewText');
          return ta ? ta.value : prompt;
        };
        body.querySelector('#btnAiCopyAgain').addEventListener('click', async () => {
          const ok = await copyPromptToClipboard(getCurrentText(), bridge);
          toast(ok ? '📋 Prompt copiado al portapapeles.' : 'No se pudo copiar; selecciónalo en el cuadro.');
        });
        body.querySelector('#btnAiSharePrompt').addEventListener('click', async () => {
          const txt = getCurrentText();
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
          toast(ok ? '📋 Prompt copiado para compartir manualmente.' : 'Copia el texto desde el cuadro desplegable.');
        });
        body.querySelector('#btnAiOpenBrowser').addEventListener('click', () => {
          launchAiUrl(targetUrl, bridge);
        });
      }
      modal.classList.add('open');
      toast(
        copied
          ? '🤖 Contexto copiado al portapapeles. Pégalo en la conversación de tu IA.'
          : '🤖 Prompt generado. Pulsa «Copiar de nuevo» para copiarlo.',
        3800
      );
    }, 10);
  }

  global.AiRouteAssistant = {
    DEFAULT_AI_URL,
    DEFAULT_GIS_RADIUS_M,
    DEFAULT_GIS_MAX_ITEMS,
    buildRoutePrompt,
    openAiForRoute
  };
})(window);
