/* ==========================================================================
   geoData GPS — Fase 2 v2.4.2: Vídeo Documental Vertical (9:16) + Director IA
   - Respeta selección de contenidos compartida (opts.include: map, elevation,
     timeline/index, pois, photos, comments, health)
   - Mapa de la ruta AL PRINCIPIO + Índice + Paradas multifoto + Collages
   - Director IA (GEODATA_VIDEO_SCRIPT): catálogo numerado de fotos F1..FN,
     duraciones por diapositiva, transiciones reales (fade/slide_left/zoom/cut)
     y narración mejorada generada con IA para compilar en local
   - Codificador Android streaming ultrabajo consumo de RAM (< 15 MB pico)
   ========================================================================== */
(function (global) {
  'use strict';

  const MAX_DURATION_SEC = 300; // 5 min hard cap
  const MIN_DURATION_SEC = 30;
  const WHATSAPP_MAX_MB = 19.0; // safe margin under 20 MB
  const DETAIL_KEYS = ['summary', 'normal', 'verbose'];
  const VALID_TRANSITIONS = ['fade', 'slide_left', 'zoom', 'cut'];
  const VALID_KINDS = ['route_intro', 'index', 'stop', 'comment', 'collage', 'outro'];

  function cleanText(raw, maxChars = 260) {
    const s = String(raw || '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[#*_`>~]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!s) return '';
    return s.length > maxChars ? s.slice(0, maxChars - 1).replace(/\s+\S*$/, '') + '…' : s;
  }

  function normName(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function wrapCanvasLines(ctx, text, maxW, maxLines = 4) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let cur = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = cur + ' ' + words[i];
      if (ctx.measureText(test).width <= maxW) {
        cur = test;
      } else {
        lines.push(cur);
        if (lines.length >= maxLines) {
          lines[maxLines - 1] = lines[maxLines - 1].replace(/\s+\S*$/, '') + '…';
          return lines;
        }
        cur = words[i];
      }
    }
    if (lines.length < maxLines) lines.push(cur);
    return lines;
  }

  function getDetailKey(detailVal) {
    if (typeof detailVal === 'string' && DETAIL_KEYS.includes(detailVal)) return detailVal;
    const idx = Math.max(0, Math.min(2, Number(detailVal) || 0));
    return DETAIL_KEYS[idx];
  }

  function normalizeTransition(t, fallback = 'fade') {
    const raw = String(t || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (VALID_TRANSITIONS.includes(raw)) return raw;
    if (raw === 'slide' || raw === 'deslizar' || raw === 'push') return 'slide_left';
    if (raw === 'ken_burns' || raw === 'zoom_in' || raw === 'acercar') return 'zoom';
    if (raw === 'corte' || raw === 'none') return 'cut';
    if (raw === 'fundido' || raw === 'crossfade' || raw === 'dissolve') return 'fade';
    return VALID_TRANSITIONS.includes(fallback) ? fallback : 'fade';
  }

  function resolveInlinePhotosFromText(text, stops, libraryPois) {
    const out = [];
    const raw = String(text || '');
    const re = /!\[[^\]]*\]\(([^)]+)\)/g;
    let m;
    while ((m = re.exec(raw)) !== null) {
      const ref = String(m[1] || '').trim();
      if (!ref) continue;
      if (/^poi:/i.test(ref)) {
        const key = normName(ref.slice(4));
        if (!key) continue;
        const hitStop = (stops || []).find((st) => st && normName(st.name).includes(key));
        if (hitStop && Array.isArray(hitStop.photoSrcs) && hitStop.photoSrcs[0]) {
          out.push(hitStop.photoSrcs[0]);
          continue;
        }
        const hitLib = (libraryPois || []).find((lp) => lp && normName(lp.name).includes(key));
        if (hitLib && global.RoutePdfEngine && global.RoutePdfEngine.collectUniquePhotos) {
          const ps = global.RoutePdfEngine.collectUniquePhotos(hitLib);
          if (ps[0]) out.push(ps[0]);
        }
      } else {
        out.push(ref);
      }
    }
    return out;
  }

  function collectAllPhotosForVideo(routeSnap, stops, libraryPois, galleryPhotos) {
    const collectPhotos = (global.RoutePdfEngine && global.RoutePdfEngine.collectUniquePhotos)
      ? global.RoutePdfEngine.collectUniquePhotos
      : ((o) => (o && o.photo ? [o.photo] : (o && Array.isArray(o.photos) ? o.photos : [])));

    const seen = new Set();
    const pool = [];
    const pushPhoto = (src, caption, km) => {
      const s = typeof src === 'string' ? src.trim() : '';
      if (!s || seen.has(s)) return;
      seen.add(s);
      pool.push({ src: s, caption: String(caption || ''), km: Number.isFinite(km) ? km : null });
    };

    // 1. All photos from every unified stop (POIs + Library + attached gallery)
    (stops || []).forEach((st) => {
      (st.photoSrcs || []).forEach((src) => pushPhoto(src, st.name || 'Parada', st.routeKm));
    });

    // 2. All comments (attached + inline markdown + poi:Name refs)
    (Array.isArray(routeSnap.comments) ? routeSnap.comments : []).forEach((c) => {
      if (!c) return;
      const cap = c.author ? `Crónica · ${c.author}` : 'Crónica';
      collectPhotos(c).forEach((src) => pushPhoto(src, cap, null));
      resolveInlinePhotosFromText(c.text, stops, libraryPois).forEach((src) => pushPhoto(src, cap, null));
    });

    // 3. Route decorativePhotos / own photos
    collectPhotos(routeSnap).forEach((src) => pushPhoto(src, routeSnap.name || 'Ruta', null));

    // 4. Extra gallery photos near track / same date (up to 24)
    (Array.isArray(galleryPhotos) ? galleryPhotos : []).slice(0, 24).forEach((gp) => {
      const src = gp && (gp.thumbDataUrl || gp.jpegDataUrl || gp.dataUrl || gp.imageUrl || gp.photo || gp.src || '');
      if (src) pushPhoto(src, gp.placeName || gp.name || 'Galería', null);
    });

    return pool;
  }

  /** Numbered photo catalog F1..FN used by the AI Video/PPT Director prompt & script parser. */
  function collectPhotoCatalog(routeSnap, libraryPois = [], galleryPhotos = []) {
    const analyzed = routeSnap && (routeSnap.analyzed || (global.GPXEngine && Array.isArray(routeSnap.track) && routeSnap.track.length >= 2
      ? global.GPXEngine.analyzeTrack(routeSnap.track, routeSnap.activity || 'senderismo')
      : null));
    const stops = (global.RoutePdfEngine && typeof global.RoutePdfEngine.buildUnifiedGuideStops === 'function')
      ? global.RoutePdfEngine.buildUnifiedGuideStops(routeSnap || {}, analyzed, libraryPois, (routeSnap && routeSnap.comments) || [], galleryPhotos)
      : (Array.isArray(routeSnap && routeSnap.pois) ? routeSnap.pois : []);
    const pool = collectAllPhotosForVideo(routeSnap || {}, stops, libraryPois, galleryPhotos);
    return pool.map((p, idx) => ({
      id: `F${idx + 1}`,
      src: p.src,
      caption: p.caption || `Foto ${idx + 1}`,
      km: p.km
    }));
  }

  /** Parses GEODATA_VIDEO_SCRIPT ... END_GEODATA_VIDEO_SCRIPT (or fenced/raw JSON fallback). */
  function parseAiVideoScript(rawText) {
    const raw = String(rawText || '').trim();
    if (!raw) return null;

    let jsonStr = '';
    const blockMatch = raw.match(/GEODATA_VIDEO_SCRIPT\s*([\s\S]*?)\s*END_GEODATA_VIDEO_SCRIPT/i);
    if (blockMatch && blockMatch[1]) {
      jsonStr = blockMatch[1].trim();
    } else {
      const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
      if (fenceMatch && fenceMatch[1] && fenceMatch[1].includes('"slides"')) {
        jsonStr = fenceMatch[1].trim();
      } else if (raw.startsWith('{') && raw.includes('"slides"')) {
        jsonStr = raw;
      }
    }
    if (!jsonStr) return null;
    jsonStr = jsonStr.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

    let parsed = null;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (_) {
      return null;
    }
    if (!parsed || !Array.isArray(parsed.slides) || parsed.slides.length === 0) return null;

    const defaultTrans = normalizeTransition(parsed.transition || 'fade');
    const slides = parsed.slides
      .filter((sl) => sl && typeof sl === 'object')
      .slice(0, 24)
      .map((sl, idx) => {
        const rawKind = String(sl.kind || '').trim().toLowerCase();
        let kind = VALID_KINDS.includes(rawKind) ? rawKind : (idx === 0 ? 'route_intro' : (idx === parsed.slides.length - 1 ? 'outro' : 'stop'));
        const dur = Math.max(2, Math.min(45, Number(sl.durationSec || sl.duration || 6) || 6));
        const photos = Array.isArray(sl.photos)
          ? sl.photos.map((x) => String(x || '').trim().toUpperCase()).filter((x) => /^F\d+$/.test(x)).slice(0, 4)
          : [];
        return {
          kind,
          badge: String(sl.badge || '').trim(),
          title: String(sl.title || `Diapositiva ${idx + 1}`).trim(),
          subtitle: String(sl.subtitle || '').trim(),
          meta: String(sl.meta || '').trim(),
          photos,
          durationSec: dur,
          transition: normalizeTransition(sl.transition || defaultTrans, defaultTrans),
          narration: String(sl.narration || sl.voiceover || sl.subtitle || sl.title || '').trim(),
          routeKm: Number.isFinite(Number(sl.routeKm)) ? Number(sl.routeKm) : null
        };
      });

    if (!slides.length) return null;
    const totalDurationSec = Math.round(slides.reduce((acc, s) => acc + s.durationSec, 0));
    const speedRaw = Number(parsed.speechRate);
    return {
      title: String(parsed.title || '').trim(),
      voice: String(parsed.voice || parsed.voiceId || '').trim(),
      speechRate: Number.isFinite(speedRaw) ? Math.max(0.75, Math.min(1.30, speedRaw)) : null,
      transition: defaultTrans,
      totalDurationSec,
      slides
    };
  }

  function buildSlideSpecsData(routeSnap, opts = {}, libraryPois = [], galleryPhotos = []) {
    const inc = opts.include || {};
    const incMap = inc.map !== false;
    const incEle = inc.elevation !== false;
    const incTimeline = inc.timeline !== false;
    const incPois = inc.pois !== false;
    const incPhotos = inc.photos !== false;
    const incComments = inc.comments !== false;
    const incHealth = inc.health !== false;

    const detail = getDetailKey(opts.detail);
    const analyzed = routeSnap.analyzed || (global.GPXEngine && Array.isArray(routeSnap.track) && routeSnap.track.length >= 2
      ? global.GPXEngine.analyzeTrack(routeSnap.track, routeSnap.activity || 'senderismo')
      : null);
    const s = (analyzed && analyzed.stats) || {};
    const stops = (global.RoutePdfEngine && typeof global.RoutePdfEngine.buildUnifiedGuideStops === 'function')
      ? global.RoutePdfEngine.buildUnifiedGuideStops(routeSnap, analyzed, libraryPois, incComments ? (routeSnap.comments || []) : [], incPhotos ? galleryPhotos : [])
      : (Array.isArray(routeSnap.pois) ? routeSnap.pois : []);

    const collectPhotos = (global.RoutePdfEngine && global.RoutePdfEngine.collectUniquePhotos)
      ? global.RoutePdfEngine.collectUniquePhotos
      : ((o) => (o && o.photo ? [o.photo] : []));

    const allPhotoPool = incPhotos ? collectAllPhotosForVideo(routeSnap, stops, libraryPois, galleryPhotos) : [];
    const distStr = `${Number(s.distanceKm || 0).toFixed(1)} km`;
    const ascStr = `+${Math.round(s.ascentM || 0)} m`;
    const durMin = Math.round(Number(s.durationMin || 0));

    const healthObj = incHealth ? (routeSnap.health || opts.health || null) : null;
    const healthKpi = healthObj && (healthObj.avgHr || healthObj.avgHeartRate)
      ? { icon: '❤️', value: `${Math.round(healthObj.avgHr || healthObj.avgHeartRate)} ppm`, label: 'FC media' }
      : (healthObj && healthObj.calories ? { icon: '🔥', value: `${Math.round(healthObj.calories)} kcal`, label: 'Calorías' } : null);

    const baseKpis = [
      { icon: '📏', value: distStr, label: 'Distancia' },
      { icon: '⛰', value: ascStr, label: 'Desnivel +' },
      healthKpi || { icon: '⏱', value: durMin ? `${durMin} min` : '—', label: 'Duración' },
      { icon: '📍', value: `${stops.length}`, label: 'Paradas' }
    ];

    // --- AI-DIRECTED SCRIPT MODE ---
    if (opts.aiScript && Array.isArray(opts.aiScript.slides) && opts.aiScript.slides.length > 0) {
      const catalog = incPhotos ? collectPhotoCatalog(routeSnap, libraryPois, galleryPhotos) : [];
      const catById = new Map(catalog.map((p) => [p.id, p.src]));
      const aiIndexItems = stops.slice(0, 8).map((st, idx) => ({
        num: idx + 1,
        name: String(st.name || `Parada ${idx + 1}`),
        km: Number.isFinite(st.routeKm) ? `${st.routeKm.toFixed(1)} km` : '—',
        photoSrc: incPhotos && st.photoSrcs && st.photoSrcs[0] ? st.photoSrcs[0] : ''
      }));

      const aiSlides = opts.aiScript.slides.map((sl, idx) => {
        const mappedSrcs = (sl.photos || []).map((id) => catById.get(id)).filter(Boolean);
        const fallbackSrcs = (!mappedSrcs.length && incPhotos && catalog.length && sl.kind === 'collage')
          ? catalog.slice(0, 4).map((c) => c.src)
          : mappedSrcs;
        return {
          kind: sl.kind || 'stop',
          badge: sl.badge || (sl.kind === 'route_intro' ? 'MAPA Y PRESENTACIÓN' : (sl.kind === 'index' ? 'ÍNDICE DEL RECORRIDO' : (sl.kind === 'outro' ? 'FIN DEL DIARIO' : `ESCENA ${idx + 1}`))),
          title: sl.title || routeSnap.name || `Escena ${idx + 1}`,
          subtitle: sl.subtitle || '',
          meta: sl.meta || (sl.kind === 'route_intro' ? [routeSnap.placeInfo || routeSnap.zone || '', routeSnap.diaryDate || ''].filter(Boolean).join(' · ') : ''),
          kpis: sl.kind === 'route_intro' ? baseKpis : undefined,
          indexItems: sl.kind === 'index' ? aiIndexItems : undefined,
          photoSrcs: fallbackSrcs,
          photoSrc: fallbackSrcs[0] || '',
          routeKm: sl.routeKm,
          durationMs: Math.round(Math.max(2, Math.min(45, Number(sl.durationSec) || 6)) * 1000),
          transition: normalizeTransition(sl.transition || opts.aiScript.transition || 'fade'),
          narration: sl.narration || sl.subtitle || sl.title || '',
          showElevation: incEle
        };
      });

      return { slides: aiSlides, analyzed, stops, stats: s, allPhotoPool, isAiScript: true };
    }

    // --- STANDARD AUTOMATIC VIDEO MODE (respects shared checkboxes) ---
    const usedInMain = new Set();
    const maxStopSlides = detail === 'summary' ? 4 : (detail === 'normal' ? 8 : 14);
    const maxCommentSlides = (!incComments || detail === 'summary') ? 0 : (detail === 'normal' ? 2 : 4);
    const subtitleMax = detail === 'summary' ? 120 : (detail === 'normal' ? 220 : 340);
    const narrationMax = detail === 'summary' ? 130 : (detail === 'normal' ? 260 : 500);

    const stopsWithPhoto = stops.filter((st) => st && incPhotos && st.photoSrcs && st.photoSrcs.length > 0);
    const stopsNoPhoto = stops.filter((st) => !st || !incPhotos || !st.photoSrcs || !st.photoSrcs.length);
    const orderedStops = incPois
      ? [...stopsWithPhoto, ...stopsNoPhoto]
          .slice(0, maxStopSlides)
          .sort((a, b) => (Number(a.routeKm) || 0) - (Number(b.routeKm) || 0))
      : [];

    const slides = [];

    // Slide 1: Route map first (when Map checked)
    if (incMap) {
      const coverStrip = allPhotoPool.slice(0, 3).map((p) => p.src);
      const introNarration = detail === 'summary'
        ? `${routeSnap.name}. Ruta de ${distStr} y ${ascStr} de desnivel positivo, con ${stops.length} paradas.`
        : `${routeSnap.name}. Comenzamos viendo el trazado completo: ${distStr}, ${ascStr} de desnivel${durMin ? ` y unos ${durMin} minutos` : ''}. ${cleanText(routeSnap.description || '', narrationMax)}`;
      slides.push({
        kind: 'route_intro',
        badge: 'MAPA Y PRESENTACIÓN',
        title: String(routeSnap.name || 'Ruta geoData'),
        subtitle: cleanText(routeSnap.description || '', 150) || `${stops.length} parada${stops.length === 1 ? '' : 's'} destacada${stops.length === 1 ? '' : 's'} a lo largo de ${distStr}.`,
        meta: [routeSnap.placeInfo || routeSnap.zone || '', routeSnap.diaryDate || ''].filter(Boolean).join(' · '),
        kpis: baseKpis,
        photoSrcs: coverStrip,
        photoSrc: coverStrip[0] || '',
        transition: 'fade',
        narration: introNarration,
        showElevation: incEle
      });
    }

    // Slide 2: Index (when Timeline/Index checked)
    if (incTimeline) {
      const indexItems = (incPois ? orderedStops : stops).slice(0, 8).map((st, idx) => ({
        num: idx + 1,
        name: String(st.name || `Parada ${idx + 1}`),
        km: Number.isFinite(st.routeKm) ? `${st.routeKm.toFixed(1)} km` : '—',
        photoSrc: incPhotos && st.photoSrcs && st.photoSrcs[0] ? st.photoSrcs[0] : ''
      }));
      const indexHeaderPhotos = allPhotoPool.slice(0, 4).map((p) => p.src);
      const indexNames = indexItems.slice(0, 5).map((it) => it.name).join(', ');
      slides.push({
        kind: 'index',
        badge: 'ÍNDICE DEL RECORRIDO',
        title: 'Paradas y Etapas',
        subtitle: indexItems.length ? `${indexItems.length} hitos principales de la ruta.` : 'Resumen visual y perfil del trazado.',
        meta: `${distStr} · ${ascStr}`,
        indexItems,
        photoSrcs: indexHeaderPhotos,
        photoSrc: indexHeaderPhotos[0] || '',
        transition: 'slide_left',
        narration: indexItems.length
          ? `En el índice del recorrido repasaremos: ${indexNames}.`
          : `A continuación repasamos el recorrido y sus momentos destacados.`,
        showElevation: incEle
      });
    }

    // Slides 3..K: Stops (when POIs checked)
    orderedStops.forEach((st, idx) => {
      const kmLbl = Number.isFinite(st.routeKm) ? `KM ${st.routeKm.toFixed(1)}` : `PARADA ${idx + 1}`;
      const eleLbl = Number.isFinite(st.eleM) ? `${Math.round(st.eleM)} m` : '';
      const descFull = st.description || (incComments && st.comments && st.comments[0] && st.comments[0].text) || '';
      const ownPhotos = incPhotos && Array.isArray(st.photoSrcs) ? st.photoSrcs.filter(Boolean).slice(0, 4) : [];
      ownPhotos.forEach((p) => usedInMain.add(p));
      slides.push({
        kind: 'stop',
        badge: `${idx + 1}. ${kmLbl}${eleLbl ? ` · ${eleLbl}` : ''}`,
        title: String(st.name || `Parada ${idx + 1}`),
        subtitle: cleanText(descFull, subtitleMax) || 'Punto de interés destacado a lo largo del trazado.',
        meta: st.fromGallery ? '🖼 Galería' : (st.fromLibrary ? '📚 Biblioteca' : '📍 POI de ruta'),
        photoSrcs: ownPhotos,
        photoSrc: ownPhotos[0] || '',
        routeKm: Number.isFinite(st.routeKm) ? st.routeKm : null,
        lat: Number.isFinite(Number(st.lat)) ? Number(st.lat) : null,
        lon: Number.isFinite(Number(st.lon)) ? Number(st.lon) : null,
        transition: idx % 2 === 0 ? 'fade' : 'zoom',
        narration: `${st.name}. ${cleanText(descFull, narrationMax)}`,
        showElevation: incEle
      });
    });

    // Comments slides (when Comments checked)
    if (maxCommentSlides > 0 && Array.isArray(routeSnap.comments)) {
      const validComments = routeSnap.comments.filter((c) => c && (c.text || '').trim().length > 8).slice(0, maxCommentSlides);
      validComments.forEach((c, idx) => {
        const inlineP = incPhotos ? resolveInlinePhotosFromText(c.text, stops, libraryPois) : [];
        const attP = incPhotos ? collectPhotos(c) : [];
        const cPhotos = Array.from(new Set([...attP, ...inlineP])).filter(Boolean).slice(0, 3);
        cPhotos.forEach((p) => usedInMain.add(p));
        const fallbackPhotos = cPhotos.length
          ? cPhotos
          : (incPhotos && allPhotoPool.length ? allPhotoPool.slice(idx % allPhotoPool.length, (idx % allPhotoPool.length) + 2).map((p) => p.src) : []);
        slides.push({
          kind: 'comment',
          badge: c.author ? `CRÓNICA · ${String(c.author).toUpperCase()}` : `CRÓNICA ${idx + 1}`,
          title: c.title || 'Notas del Recorrido',
          subtitle: cleanText(c.text, subtitleMax),
          meta: c.date || '',
          photoSrcs: fallbackPhotos,
          photoSrc: fallbackPhotos[0] || '',
          transition: 'fade',
          narration: cleanText(c.text, narrationMax),
          showElevation: incEle
        });
      });
    }

    // Collage slides (when Photos checked)
    if (incPhotos) {
      const remaining = allPhotoPool.filter((p) => !usedInMain.has(p.src));
      const collageSource = remaining.length > 0 ? remaining : (allPhotoPool.length >= 3 ? allPhotoPool.slice(0, 4) : []);
      const maxCollageSlides = detail === 'summary' ? 1 : (detail === 'normal' ? 3 : 5);
      let collageIdx = 0;
      for (let p = 0; p < collageSource.length && collageIdx < maxCollageSlides; p += 4) {
        const batch = collageSource.slice(p, p + 4);
        if (!batch.length) break;
        collageIdx++;
        const captions = Array.from(new Set(batch.map((b) => b.caption).filter(Boolean))).slice(0, 3).join(' · ');
        slides.push({
          kind: 'collage',
          badge: `📸 GALERÍA DESTACADA ${collageIdx > 1 ? collageIdx : ''}`.trim(),
          title: collageIdx === 1 ? 'Imágenes de la Ruta' : `Más Imágenes (${collageIdx})`,
          subtitle: captions || `${batch.length} fotografías del recorrido.`,
          meta: `${batch.length} foto${batch.length === 1 ? '' : 's'}`,
          photoSrcs: batch.map((b) => b.src),
          photoSrc: batch[0].src,
          transition: 'slide_left',
          narration: `Galería fotográfica del recorrido. ${captions || 'Momentos destacados de la jornada.'}`,
          showElevation: incEle
        });
      }
    }

    // Closing slide (always ensure at least 1 slide even if user unchecked everything)
    const outroPhotos = allPhotoPool.slice(0, 4).map((p) => p.src);
    slides.push({
      kind: 'outro',
      badge: 'FIN DEL DIARIO',
      title: String(routeSnap.name || 'Ruta completada'),
      subtitle: `${distStr} · ${ascStr} · ${stops.length} parada${stops.length === 1 ? '' : 's'}${incPhotos ? ` · ${allPhotoPool.length} foto${allPhotoPool.length === 1 ? '' : 's'}` : ''}`,
      meta: 'Registrado con geoData GPS',
      photoSrcs: outroPhotos,
      photoSrc: outroPhotos[0] || '',
      transition: 'fade',
      narration: `Fin del diario de ${routeSnap.name}. Registrado con geoData GPS.`,
      showElevation: incEle
    });

    return { slides, analyzed, stops, stats: s, allPhotoPool, isAiScript: false };
  }

  function estimateVideo(routeSnap, opts = {}) {
    const quality = opts.quality === 'hd' ? 'hd' : 'whatsapp';
    const autoDuration = opts.autoDuration !== false;
    const speechRate = Math.max(0.75, Math.min(1.30, Number(opts.speechRate) || 0.95));
    const width = quality === 'hd' ? 1080 : 720;
    const height = quality === 'hd' ? 1920 : 1280;
    const fps = quality === 'hd' ? 24 : 15;
    const { slides, allPhotoPool, isAiScript } = buildSlideSpecsData(routeSnap || {}, opts, opts.libraryPois || [], opts.galleryPhotos || []);

    let estDurationSec = 0;
    if (isAiScript) {
      slides.forEach((sl) => {
        const aiSec = Math.max(2, (Number(sl.durationMs) || 6000) / 1000);
        const words = String(sl.narration || '').split(/\s+/).filter(Boolean).length;
        const speechSec = (opts.voiceMode === 'none' || opts.voiceId === 'none') ? 0 : (words / (2.35 * speechRate)) + 0.6;
        estDurationSec += Math.max(aiSec, speechSec);
      });
    } else if (autoDuration) {
      slides.forEach((sl) => {
        const words = String(sl.narration || '').split(/\s+/).filter(Boolean).length;
        const speechSec = Math.max(3.5, (words / (2.35 * speechRate)) + 0.9);
        estDurationSec += (opts.voiceMode === 'none' || opts.voiceId === 'none')
          ? Math.max(3.2, Math.min(6.0, speechSec * 0.6))
          : speechSec;
      });
    } else {
      estDurationSec = Math.max(MIN_DURATION_SEC, Math.min(MAX_DURATION_SEC, Number(opts.durationSec) || 60));
    }

    let cappedAt5Min = false;
    if (estDurationSec > MAX_DURATION_SEC) {
      estDurationSec = MAX_DURATION_SEC;
      cappedAt5Min = true;
    }
    estDurationSec = Math.round(estDurationSec);

    const audioBps = 96000;
    const videoBps = quality === 'hd'
      ? 3200000
      : Math.min(1800000, Math.max(280000, Math.floor((WHATSAPP_MAX_MB * 1024 * 1024 * 8) / Math.max(1, estDurationSec)) - audioBps));
    const estimatedMb = ((videoBps + audioBps) * estDurationSec) / 8 / (1024 * 1024);

    return {
      slideCount: slides.length,
      photoCount: allPhotoPool.length,
      durationSec: estDurationSec,
      width,
      height,
      fps,
      videoBps,
      estimatedMb: Number(estimatedMb.toFixed(1)),
      exceeds20Mb: estimatedMb > 20.0,
      cappedAt5Min,
      isAiScript
    };
  }

  function drawRoundedClip(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawImageCover(ctx, img, x, y, w, h, radius = 14) {
    ctx.save();
    drawRoundedClip(ctx, x, y, w, h, radius);
    ctx.clip();
    const iw = img.width || 1;
    const ih = img.height || 1;
    const fitScale = Math.max(w / iw, h / ih);
    const sw = w / fitScale;
    const sh = h / fitScale;
    ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
    ctx.restore();

    drawRoundedClip(ctx, x, y, w, h, radius);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawElevationChart(ctx, x, y, w, h, analyzed, highlightKm, sc) {
    const pts = (analyzed && Array.isArray(analyzed.points) ? analyzed.points : [])
      .filter((p) => p && Number.isFinite(Number(p.ele)));
    if (pts.length < 2) return false;

    const totalKm = Math.max(0.1, Number((analyzed.stats && analyzed.stats.distanceKm) || 1));
    let minE = Infinity;
    let maxE = -Infinity;
    pts.forEach((p) => {
      const e = Number(p.ele);
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
    });
    const spanE = Math.max(10, maxE - minE);

    ctx.save();
    drawRoundedClip(ctx, x, y, w, h, 14 * sc);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.28)';
    ctx.lineWidth = 1.5 * sc;
    ctx.stroke();
    ctx.clip();

    const px0 = x + 16 * sc;
    const py0 = y + 22 * sc;
    const pw = w - 32 * sc;
    const ph = h - 38 * sc;

    const step = Math.max(1, Math.floor(pts.length / 80));
    const sampled = [];
    for (let i = 0; i < pts.length; i += step) sampled.push(pts[i]);
    if (sampled[sampled.length - 1] !== pts[pts.length - 1]) sampled.push(pts[pts.length - 1]);

    const grad = ctx.createLinearGradient(0, py0, 0, py0 + ph);
    grad.addColorStop(0, 'rgba(20, 184, 166, 0.55)');
    grad.addColorStop(1, 'rgba(20, 184, 166, 0.04)');

    ctx.beginPath();
    sampled.forEach((p, i) => {
      const d = Number.isFinite(Number(p.distKm)) ? Number(p.distKm) : (i / Math.max(1, sampled.length - 1)) * totalKm;
      const sx = px0 + Math.min(1, d / totalKm) * pw;
      const sy = py0 + ph - ((Number(p.ele) - minE) / spanE) * ph;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.lineTo(px0 + pw, py0 + ph);
    ctx.lineTo(px0, py0 + ph);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    sampled.forEach((p, i) => {
      const d = Number.isFinite(Number(p.distKm)) ? Number(p.distKm) : (i / Math.max(1, sampled.length - 1)) * totalKm;
      const sx = px0 + Math.min(1, d / totalKm) * pw;
      const sy = py0 + ph - ((Number(p.ele) - minE) / spanE) * ph;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 2.8 * sc;
    ctx.stroke();

    if (Number.isFinite(highlightKm)) {
      const ratio = Math.max(0, Math.min(1, highlightKm / totalKm));
      const hx = px0 + ratio * pw;
      const hIdx = Math.min(pts.length - 1, Math.round(ratio * (pts.length - 1)));
      const hy = py0 + ph - ((Number(pts[hIdx].ele) - minE) / spanE) * ph;
      ctx.beginPath();
      ctx.arc(hx, hy, 6.5 * sc, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2 * sc;
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.font = `700 ${Math.round(14 * sc)}px monospace`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(`PERFIL ALTITUD · ${Math.round(minE)}–${Math.round(maxE)} m`, px0, y + 6 * sc);
    ctx.textAlign = 'right';
    ctx.fillText(`${totalKm.toFixed(1)} km`, x + w - 14 * sc, y + 6 * sc);
    ctx.restore();
    return true;
  }

  function drawPhotoStage(ctx, imgs, x, y, w, h, sc, mapCanvas, analyzed, highlightKm, showElevation = true) {
    const gap = Math.round(10 * sc);
    const rad = Math.round(18 * sc);
    const valid = (imgs || []).filter((im) => im && im.width && im.height).slice(0, 4);

    if (valid.length === 1) {
      drawImageCover(ctx, valid[0], x, y, w, h, rad);
      return;
    }
    if (valid.length === 2) {
      const topH = Math.round((h - gap) * 0.54);
      const botH = h - gap - topH;
      drawImageCover(ctx, valid[0], x, y, w, topH, rad);
      drawImageCover(ctx, valid[1], x, y + topH + gap, w, botH, rad);
      return;
    }
    if (valid.length === 3) {
      const topH = Math.round((h - gap) * 0.56);
      const botH = h - gap - topH;
      const halfW = Math.round((w - gap) / 2);
      drawImageCover(ctx, valid[0], x, y, w, topH, rad);
      drawImageCover(ctx, valid[1], x, y + topH + gap, halfW, botH, rad);
      drawImageCover(ctx, valid[2], x + halfW + gap, y + topH + gap, w - halfW - gap, botH, rad);
      return;
    }
    if (valid.length >= 4) {
      const halfW = Math.round((w - gap) / 2);
      const halfH = Math.round((h - gap) / 2);
      drawImageCover(ctx, valid[0], x, y, halfW, halfH, rad);
      drawImageCover(ctx, valid[1], x + halfW + gap, y, w - halfW - gap, halfH, rad);
      drawImageCover(ctx, valid[2], x, y + halfH + gap, halfW, h - halfH - gap, rad);
      drawImageCover(ctx, valid[3], x + halfW + gap, y + halfH + gap, w - halfW - gap, h - halfH - gap, rad);
      return;
    }

    const hasEle = showElevation && analyzed && Array.isArray(analyzed.points) && analyzed.points.length >= 2;
    const mapH = hasEle ? Math.round(h * 0.78) : h;
    if (mapCanvas && mapCanvas.width && mapCanvas.height) {
      drawImageCover(ctx, mapCanvas, x, y, w, mapH, rad);
    } else {
      const pg = ctx.createLinearGradient(x, y, x + w, y + mapH);
      pg.addColorStop(0, '#134e4a');
      pg.addColorStop(1, '#0f172a');
      ctx.save();
      drawRoundedClip(ctx, x, y, w, mapH, rad);
      ctx.fillStyle = pg;
      ctx.fill();
      ctx.restore();
    }
    if (hasEle) {
      drawElevationChart(ctx, x, y + mapH + gap, w, h - mapH - gap, analyzed, highlightKm, sc);
    }
  }

  async function renderSlideToCanvas(slide, width, height, idx, total, imgsOrOne, mapCanvas, analyzed) {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');
    const sc = width / 720;
    const showEle = slide.showElevation !== false;
    const imgs = Array.isArray(imgsOrOne)
      ? imgsOrOne.filter((im) => im && im.width && im.height)
      : (imgsOrOne && imgsOrOne.width ? [imgsOrOne] : []);

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#081512');
    grad.addColorStop(0.55, '#0f2620');
    grad.addColorStop(1, '#06100d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.08)';
    ctx.lineWidth = 3 * sc;
    ctx.beginPath();
    ctx.arc(width * 0.92, height * 0.08, 210 * sc, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const padX = Math.round(34 * sc);
    const contentW = width - padX * 2;
    const badgeY = Math.round(42 * sc);

    ctx.font = `bold ${Math.round(21 * sc)}px "Plus Jakarta Sans", sans-serif`;
    const badgeTxt = String(slide.badge || 'GEODATA').toUpperCase();
    const bw = Math.min(contentW - 90 * sc, ctx.measureText(badgeTxt).width + 38 * sc);
    drawRoundedClip(ctx, padX, badgeY, bw, 44 * sc, 22 * sc);
    ctx.fillStyle = 'rgba(13, 148, 136, 0.30)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.72)';
    ctx.lineWidth = 2 * sc;
    ctx.stroke();
    ctx.fillStyle = '#5eead4';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeTxt, padX + 19 * sc, badgeY + 23 * sc);

    ctx.fillStyle = 'rgba(226, 232, 240, 0.80)';
    ctx.font = `bold ${Math.round(20 * sc)}px monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(`${idx + 1}/${total}`, width - padX, badgeY + 23 * sc);

    const topY = Math.round(108 * sc);
    const botLimit = height - Math.round(74 * sc);

    if (slide.kind === 'route_intro') {
      const mapH = Math.round(620 * sc);
      if (mapCanvas && mapCanvas.width && mapCanvas.height) {
        drawImageCover(ctx, mapCanvas, padX, topY, contentW, mapH, 22 * sc);
      } else {
        drawPhotoStage(ctx, imgs, padX, topY, contentW, mapH, sc, null, analyzed, null, showEle);
      }
      if (imgs.length > 0 && mapCanvas) {
        const thN = Math.min(3, imgs.length);
        const thW = Math.round(118 * sc);
        const thH = Math.round(86 * sc);
        const thGap = Math.round(10 * sc);
        const sx0 = padX + 16 * sc;
        const sy0 = topY + mapH - thH - 14 * sc;
        for (let i = 0; i < thN; i++) {
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.6)';
          ctx.shadowBlur = 12 * sc;
          drawImageCover(ctx, imgs[i], sx0 + i * (thW + thGap), sy0, thW, thH, 12 * sc);
          ctx.restore();
        }
      }

      let ty = topY + mapH + Math.round(26 * sc);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `800 ${Math.round(42 * sc)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      wrapCanvasLines(ctx, slide.title || '', contentW, 2).forEach((ln) => {
        ctx.fillText(ln, padX, ty);
        ty += Math.round(50 * sc);
      });
      if (slide.meta) {
        ctx.fillStyle = '#fbbf24';
        ctx.font = `700 ${Math.round(21 * sc)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(String(slide.meta), padX, ty + 2 * sc, contentW);
        ty += Math.round(34 * sc);
      }
      const kpis = Array.isArray(slide.kpis) ? slide.kpis : [];
      if (kpis.length) {
        const kgap = Math.round(8 * sc);
        const kw = Math.round((contentW - kgap * (kpis.length - 1)) / kpis.length);
        const kh = Math.round(74 * sc);
        kpis.forEach((k, i) => {
          const kx = padX + i * (kw + kgap);
          drawRoundedClip(ctx, kx, ty + 6 * sc, kw, kh, 12 * sc);
          ctx.fillStyle = 'rgba(13, 148, 136, 0.20)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(94, 234, 212, 0.35)';
          ctx.lineWidth = 1.5 * sc;
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffffff';
          ctx.font = `800 ${Math.round(22 * sc)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(k.value, kx + kw / 2, ty + 24 * sc);
          ctx.fillStyle = '#94a3b8';
          ctx.font = `600 ${Math.round(14 * sc)}px sans-serif`;
          ctx.fillText(k.label, kx + kw / 2, ty + 54 * sc);
        });
        ty += kh + Math.round(20 * sc);
      }
      const remH = botLimit - ty;
      if (showEle && remH >= 90 * sc && analyzed && Array.isArray(analyzed.points) && analyzed.points.length >= 2) {
        drawElevationChart(ctx, padX, ty, contentW, Math.min(remH, 130 * sc), analyzed, null, sc);
      } else if (slide.subtitle && remH >= 40 * sc) {
        ctx.fillStyle = '#cbd5e1';
        ctx.textAlign = 'left';
        ctx.font = `500 ${Math.round(24 * sc)}px "Plus Jakarta Sans", sans-serif`;
        wrapCanvasLines(ctx, slide.subtitle, contentW, 2).forEach((ln) => {
          ctx.fillText(ln, padX, ty);
          ty += Math.round(32 * sc);
        });
      }
    } else if (slide.kind === 'index') {
      const topStripH = Math.round(190 * sc);
      if (imgs.length > 0) {
        const n = Math.min(4, imgs.length);
        const gap = Math.round(8 * sc);
        const tw = Math.round((contentW - gap * (n - 1)) / n);
        for (let i = 0; i < n; i++) {
          drawImageCover(ctx, imgs[i], padX + i * (tw + gap), topY, tw, topStripH, 14 * sc);
        }
      } else if (mapCanvas) {
        drawImageCover(ctx, mapCanvas, padX, topY, contentW, topStripH, 14 * sc);
      }
      let ty = topY + topStripH + Math.round(26 * sc);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `800 ${Math.round(38 * sc)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(slide.title || 'Índice del Recorrido', padX, ty);
      ty += Math.round(52 * sc);

      const items = Array.isArray(slide.indexItems) ? slide.indexItems : [];
      const chartH = (showEle && analyzed && Array.isArray(analyzed.points) && analyzed.points.length >= 2) ? Math.round(126 * sc) : 0;
      const listBottom = botLimit - (chartH ? chartH + 16 * sc : 0);
      const availH = Math.max(120 * sc, listBottom - ty);

      if (items.length > 0) {
        const rowGap = Math.round(10 * sc);
        const rowH = Math.min(Math.round(92 * sc), Math.floor((availH - rowGap * (items.length - 1)) / items.length));
        items.forEach((it, idx2) => {
          const ry = ty + idx2 * (rowH + rowGap);
          drawRoundedClip(ctx, padX, ry, contentW, rowH, 14 * sc);
          ctx.fillStyle = 'rgba(255,255,255,0.07)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(94, 234, 212, 0.25)';
          ctx.lineWidth = 1.5 * sc;
          ctx.stroke();

          const nbW = Math.round(44 * sc);
          drawRoundedClip(ctx, padX + 10 * sc, ry + (rowH - nbW) / 2, nbW, nbW, nbW / 2);
          ctx.fillStyle = '#0d9488';
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = `800 ${Math.round(20 * sc)}px monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(it.num).padStart(2, '0'), padX + 10 * sc + nbW / 2, ry + rowH / 2 + 1 * sc);

          let textX = padX + nbW + 24 * sc;
          if (it.imgObj && it.imgObj.width) {
            const thS = Math.min(rowH - 12 * sc, Math.round(68 * sc));
            drawImageCover(ctx, it.imgObj, textX, ry + (rowH - thS) / 2, thS, thS, 10 * sc);
            textX += thS + 14 * sc;
          }

          const kmW = Math.round(98 * sc);
          ctx.fillStyle = '#f8fafc';
          ctx.font = `700 ${Math.round(Math.min(26, Math.max(19, rowH * 0.34)) * sc)}px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          const maxNameW = Math.max(80, width - padX - kmW - 14 * sc - textX);
          const nameLine = wrapCanvasLines(ctx, it.name, maxNameW, 1)[0] || it.name;
          ctx.fillText(nameLine, textX, ry + rowH / 2);

          ctx.fillStyle = '#fbbf24';
          ctx.font = `700 ${Math.round(20 * sc)}px monospace`;
          ctx.textAlign = 'right';
          ctx.fillText(it.km, width - padX - 16 * sc, ry + rowH / 2);
        });
      }
      if (chartH) {
        drawElevationChart(ctx, padX, botLimit - chartH, contentW, chartH, analyzed, null, sc);
      }
    } else if (slide.kind === 'collage' || slide.kind === 'outro') {
      const mediaH = slide.kind === 'collage' ? Math.round(870 * sc) : Math.round(760 * sc);
      drawPhotoStage(ctx, imgs, padX, topY, contentW, mediaH, sc, mapCanvas, analyzed, null, showEle);

      let ty = topY + mediaH + Math.round(26 * sc);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `800 ${Math.round(40 * sc)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      wrapCanvasLines(ctx, slide.title || '', contentW, 2).forEach((ln) => {
        ctx.fillText(ln, padX, ty);
        ty += Math.round(48 * sc);
      });
      if (slide.meta) {
        ctx.fillStyle = '#fbbf24';
        ctx.font = `700 ${Math.round(22 * sc)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(String(slide.meta), padX, ty + 2 * sc, contentW);
        ty += Math.round(34 * sc);
      }
      if (slide.subtitle && ty < botLimit - 30 * sc) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = `500 ${Math.round(24 * sc)}px "Plus Jakarta Sans", sans-serif`;
        wrapCanvasLines(ctx, slide.subtitle, contentW, 2).forEach((ln) => {
          ctx.fillText(ln, padX, ty);
          ty += Math.round(32 * sc);
        });
      }
    } else {
      ctx.font = `800 ${Math.round(40 * sc)}px "Plus Jakarta Sans", sans-serif`;
      const titleLines = wrapCanvasLines(ctx, slide.title || '', contentW, 2);
      ctx.font = `500 ${Math.round(26 * sc)}px "Plus Jakarta Sans", sans-serif`;
      const subLines = slide.subtitle ? wrapCanvasLines(ctx, slide.subtitle, contentW, 6) : [];
      const textBlockH = Math.round(
        (titleLines.length * 48 + (slide.meta ? 34 : 10) + subLines.length * 34 + 34) * sc
      );
      const minMediaH = Math.round(520 * sc);
      const maxMediaH = Math.round(840 * sc);
      const mediaH = Math.max(minMediaH, Math.min(maxMediaH, (botLimit - topY) - textBlockH));

      drawPhotoStage(ctx, imgs, padX, topY, contentW, mediaH, sc, mapCanvas, analyzed, slide.routeKm, showEle);

      let ty = topY + mediaH + Math.round(26 * sc);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `800 ${Math.round(40 * sc)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      titleLines.forEach((ln) => {
        ctx.fillText(ln, padX, ty);
        ty += Math.round(48 * sc);
      });
      if (slide.meta) {
        ctx.fillStyle = '#fbbf24';
        ctx.font = `700 ${Math.round(22 * sc)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(String(slide.meta), padX, ty + 2 * sc, contentW);
        ty += Math.round(34 * sc);
      } else {
        ty += Math.round(10 * sc);
      }
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `500 ${Math.round(26 * sc)}px "Plus Jakarta Sans", sans-serif`;
      subLines.forEach((ln) => {
        if (ty + 30 * sc <= botLimit) {
          ctx.fillText(ln, padX, ty);
          ty += Math.round(34 * sc);
        }
      });
    }

    const barY = height - Math.round(52 * sc);
    drawRoundedClip(ctx, padX, barY, contentW, 8 * sc, 4 * sc);
    ctx.fillStyle = 'rgba(148,163,184,0.28)';
    ctx.fill();
    const fillW = Math.max(20 * sc, contentW * ((idx + 1) / Math.max(1, total)));
    drawRoundedClip(ctx, padX, barY, fillW, 8 * sc, 4 * sc);
    ctx.fillStyle = '#14b8a6';
    ctx.fill();

    ctx.fillStyle = 'rgba(148,163,184,0.78)';
    ctx.font = `600 ${Math.round(17 * sc)}px monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('GEODATA GPS · DIARIO EN VÍDEO', padX, barY + Math.round(14 * sc));
    return c;
  }

  async function buildMapSlideCanvas(routeSnap, analyzed, stops, mapLayer, width, height) {
    const mc = document.createElement('canvas');
    mc.width = Math.round(width * 0.92);
    mc.height = Math.round(height * 0.50);
    if (global.RoutePdfEngine && typeof global.RoutePdfEngine.renderAlignedMapCard === 'function') {
      try {
        await global.RoutePdfEngine.renderAlignedMapCard(
          mc.getContext('2d'),
          0,
          0,
          mc.width,
          mc.height,
          routeSnap,
          analyzed,
          null,
          stops,
          { mapLayer: mapLayer || 'osm', dirPoints: routeSnap.dirPoints || [] }
        );
        return mc;
      } catch (_) {}
    }
    return null;
  }

  async function generateDiaryVideo(routeSnap, opts = {}, callbacks = {}) {
    const onProgress = typeof callbacks.onProgress === 'function' ? callbacks.onProgress : () => {};
    const bridge = global.GeoDataAndroid && typeof global.GeoDataAndroid.encodeDiaryVideoJob === 'function'
      ? global.GeoDataAndroid
      : null;

    const est = estimateVideo(routeSnap, opts);
    const { slides, analyzed, stops, allPhotoPool, isAiScript } = buildSlideSpecsData(
      routeSnap,
      opts,
      opts.libraryPois || [],
      opts.galleryPhotos || []
    );

    const loadImg = (global.RoutePdfEngine && global.RoutePdfEngine.loadCorsSafeImage)
      ? global.RoutePdfEngine.loadCorsSafeImage
      : (async () => null);

    const uniqueSrcs = Array.from(new Set([
      ...allPhotoPool.map((p) => p.src),
      ...slides.flatMap((sl) => sl.photoSrcs || [])
    ].filter(Boolean)));
    const imgMap = new Map();
    if (uniqueSrcs.length) {
      onProgress(5, `Cargando fotografías (${uniqueSrcs.length})...`);
      await Promise.all(
        uniqueSrcs.map(async (src) => {
          const im = await loadImg(src, est.width, Math.round(est.height * 0.65), 0.88);
          if (im) imgMap.set(src, im);
        })
      );
    }

    onProgress(18, 'Generando mapa alineado de la ruta...');
    const mapCanvas = await buildMapSlideCanvas(routeSnap, analyzed, stops, opts.mapLayer, est.width, est.height);

    const renderedCanvases = [];
    for (let i = 0; i < slides.length; i++) {
      onProgress(22 + Math.round((i / Math.max(1, slides.length)) * 18), `Renderizando diapositiva ${i + 1}/${slides.length}...`);
      const sl = slides[i];
      if (sl.kind === 'index' && Array.isArray(sl.indexItems)) {
        sl.indexItems.forEach((it) => { it.imgObj = it.photoSrc ? imgMap.get(it.photoSrc) || null : null; });
      }
      const srcs = Array.isArray(sl.photoSrcs) && sl.photoSrcs.length
        ? sl.photoSrcs
        : (sl.photoSrc ? [sl.photoSrc] : []);
      const imgs = srcs.map((s) => imgMap.get(s)).filter(Boolean);
      const cv = await renderSlideToCanvas(sl, est.width, est.height, i, slides.length, imgs, mapCanvas, analyzed);
      renderedCanvases.push({ slide: sl, canvas: cv });
    }

    const baseName = String(opts.filename || `${(routeSnap.name || 'ruta').toLowerCase().replace(/[^a-z0-9]+/gi, '-')}-diario`);
    const targetDurMs = est.durationSec * 1000;
    const defaultPerSlideMs = Math.max(3000, Math.round(targetDurMs / Math.max(1, renderedCanvases.length)));
    const voiceId = String(opts.voiceId || (opts.voiceMode === 'none' ? 'none' : (opts.voiceMode === 'offline' ? 'android:auto' : 'edge:es-ES-AlvaroNeural')));
    const speechRate = Math.max(0.75, Math.min(1.30, Number(opts.speechRate) || 0.95));

    // --- PATH A: Native Android Streaming Low-RAM MediaCodec MP4 ---
    if (bridge) {
      const jobId = `dv_${Date.now()}`;
      if (!bridge.beginDiaryVideoJob(jobId)) {
        throw new Error('No se pudo preparar la carpeta temporal de vídeo.');
      }
      const hasV2 = typeof bridge.addDiaryVideoSlideV2 === 'function';
      for (let i = 0; i < renderedCanvases.length; i++) {
        onProgress(40 + Math.round((i / Math.max(1, renderedCanvases.length)) * 10), `Enviando diapositiva ${i + 1}/${renderedCanvases.length}...`);
        const sl = renderedCanvases[i].slide;
        const jpgUrl = renderedCanvases[i].canvas.toDataURL('image/jpeg', 0.88);
        const slideDurMs = isAiScript && Number.isFinite(sl.durationMs) ? sl.durationMs : defaultPerSlideMs;
        const slideTrans = normalizeTransition(sl.transition || 'fade');
        const ok = hasV2
          ? bridge.addDiaryVideoSlideV2(jobId, i, jpgUrl, slideDurMs, sl.narration || '', slideTrans)
          : bridge.addDiaryVideoSlide(jobId, i, jpgUrl, slideDurMs, sl.narration || '');
        if (!ok) throw new Error(`Error preparando diapositiva ${i + 1}.`);
        // Release canvas memory promptly on Android WebView
        renderedCanvases[i].canvas.width = 0;
        renderedCanvases[i].canvas.height = 0;
      }

      const encResult = await new Promise((resolve, reject) => {
        const cbId = `dv_cb_${Date.now()}`;
        window.__onDiaryVideoProgress = (pct, msg) => {
          onProgress(50 + Math.round(pct * 0.5), msg || 'Codificando MP4...');
        };
        window.__geoNativeCallbacks = window.__geoNativeCallbacks || {};
        window.__geoNativeCallbacks[cbId] = (res) => {
          try {
            const parsed = typeof res === 'string' ? JSON.parse(res) : res;
            if (parsed && parsed.ok) resolve(parsed);
            else reject(new Error((parsed && parsed.error) || 'Error generando vídeo MP4.'));
          } catch (e) {
            reject(e);
          }
        };
        bridge.encodeDiaryVideoJob(
          jobId,
          JSON.stringify({
            subDir: opts.subDir || '',
            filename: `${baseName}.mp4`,
            width: est.width,
            height: est.height,
            fps: est.fps,
            maxSizeBytes: opts.quality === 'hd' ? 0 : Math.round(WHATSAPP_MAX_MB * 1024 * 1024),
            autoDuration: isAiScript ? false : (opts.autoDuration !== false),
            targetTotalMs: isAiScript ? 0 : (opts.autoDuration !== false ? 0 : targetDurMs),
            respectSlideDurations: isAiScript,
            voiceMode: opts.voiceMode || 'neural',
            voiceId,
            speechRate,
            musicUri: opts.musicUri || ''
          }),
          cbId
        );
      });
      return {
        native: true,
        ...encResult,
        mimeType: 'video/mp4',
        previewCanvas: null,
        slideCount: renderedCanvases.length
      };
    }

    // --- PATH B: Web / PC / Playwright fallback via Canvas + MediaRecorder ---
    onProgress(50, 'Codificando vídeo en navegador...');
    const fallbackMime = (() => {
      if (typeof MediaRecorder === 'undefined') return '';
      const prefs = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
      return prefs.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    })();
    if (!fallbackMime) {
      throw new Error('Tu navegador no soporta MediaRecorder para generar vídeo localmente.');
    }

    const playCanvas = document.createElement('canvas');
    playCanvas.width = est.width;
    playCanvas.height = est.height;
    const pctx = playCanvas.getContext('2d');
    const stream = playCanvas.captureStream(12);
    const recorder = new MediaRecorder(stream, {
      mimeType: fallbackMime,
      videoBitsPerSecond: Math.min(1800000, est.videoBps)
    });
    const chunks = [];
    recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
    const recDone = new Promise((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: fallbackMime.split(';')[0] }));
    });
    recorder.start(250);

    const webSlideMs = opts.fastWebPreview ? 350 : Math.min(2800, Math.max(1200, Math.round(18000 / Math.max(1, renderedCanvases.length))));
    for (let i = 0; i < renderedCanvases.length; i++) {
      onProgress(52 + Math.round((i / Math.max(1, renderedCanvases.length)) * 44), `Grabando diapositiva ${i + 1}/${renderedCanvases.length}...`);
      pctx.drawImage(renderedCanvases[i].canvas, 0, 0);
      await new Promise((r) => setTimeout(r, webSlideMs));
    }
    recorder.stop();
    const blob = await recDone;
    const ext = fallbackMime.includes('mp4') ? 'mp4' : 'webm';
    onProgress(100, `Vídeo listo (${(blob.size / (1024 * 1024)).toFixed(2)} MB)`);
    return {
      native: false,
      blob,
      filename: `${baseName}.${ext}`,
      mimeType: fallbackMime.split(';')[0],
      sizeBytes: blob.size,
      durationSec: est.durationSec,
      previewCanvas: renderedCanvases[0] ? renderedCanvases[0].canvas : null,
      slideCount: renderedCanvases.length
    };
  }

  global.GeoDataDiaryVideo = {
    estimateVideo,
    buildSlideSpecsData,
    collectPhotoCatalog,
    parseAiVideoScript,
    renderSlideToCanvas,
    generateDiaryVideo
  };
})(window);
