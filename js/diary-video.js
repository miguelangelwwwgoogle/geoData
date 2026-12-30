/* ==========================================================================
   geoData GPS — Fase 2: Generador de Vídeo Documental Vertical (9:16)
   - Reutiliza fotos cargadas vía RoutePdfEngine (proxy nativo sin CORS en Android)
   - Sliders: Duración (Automático o 30 s – 5 min) y Detalle (Resumen/Normal/Verbose)
   - Presupuesto WhatsApp: 720×1280 ≤ 20 MB garantizado (o HD 1080×1920 con aviso)
   - Android nativo: MediaCodec H.264/AAC + MediaMuxer + TextToSpeech + música MP3 (12%)
   - Navegador PC / Playwright: fallback real con Canvas + MediaRecorder
   ========================================================================== */
(function (global) {
  'use strict';

  const MAX_DURATION_SEC = 300; // 5 min hard cap
  const MIN_DURATION_SEC = 30;
  const WHATSAPP_MAX_MB = 19.0; // safe margin under 20 MB
  const DETAIL_KEYS = ['summary', 'normal', 'verbose'];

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

  function buildSlideSpecsData(routeSnap, opts = {}, libraryPois = [], galleryPhotos = []) {
    const detail = getDetailKey(opts.detail);
    const analyzed = routeSnap.analyzed || (global.GPXEngine && Array.isArray(routeSnap.track) && routeSnap.track.length >= 2
      ? global.GPXEngine.analyzeTrack(routeSnap.track, routeSnap.activity || 'senderismo')
      : null);
    const s = (analyzed && analyzed.stats) || {};
    const stops = (global.RoutePdfEngine && typeof global.RoutePdfEngine.buildUnifiedGuideStops === 'function')
      ? global.RoutePdfEngine.buildUnifiedGuideStops(routeSnap, analyzed, libraryPois, routeSnap.comments || [], galleryPhotos)
      : (Array.isArray(routeSnap.pois) ? routeSnap.pois : []);

    const collectPhotos = (global.RoutePdfEngine && global.RoutePdfEngine.collectUniquePhotos)
      ? global.RoutePdfEngine.collectUniquePhotos
      : ((o) => (o && o.photo ? [o.photo] : []));

    const maxStopSlides = detail === 'summary' ? 4 : (detail === 'normal' ? 9 : 16);
    const subtitleMax = detail === 'summary' ? 110 : (detail === 'normal' ? 190 : 310);
    const narrationMax = detail === 'summary' ? 120 : (detail === 'normal' ? 240 : 480);

    // Pick first available hero photo
    let heroPhoto = '';
    for (const st of stops) {
      const p = (st.photoSrcs && st.photoSrcs[0]) || '';
      if (p) { heroPhoto = p; break; }
    }
    if (!heroPhoto) {
      const extra = collectPhotos(routeSnap);
      if (extra.length) heroPhoto = extra[0];
    }

    const slides = [];
    // Slide 1: Cover
    const distStr = `${Number(s.distanceKm || 0).toFixed(1)} km`;
    const ascStr = `+${Math.round(s.ascentM || 0)} m`;
    const durMin = Math.round(Number(s.durationMin || 0));
    const coverNarration = detail === 'summary'
      ? `${routeSnap.name}. Ruta de ${distStr} y ${ascStr} de desnivel.`
      : `${routeSnap.name}. Un recorrido de ${distStr}, con ${ascStr} de desnivel positivo${durMin ? ` y unos ${durMin} minutos de duración` : ''}. ${cleanText(routeSnap.description || '', narrationMax)}`;
    slides.push({
      kind: 'cover',
      badge: 'DIARIO GEODATA',
      title: String(routeSnap.name || 'Ruta geoData'),
      subtitle: `${distStr} · ${ascStr}${durMin ? ` · ${durMin} min` : ''}`,
      meta: routeSnap.placeInfo || routeSnap.zone || '',
      photoSrc: heroPhoto,
      narration: coverNarration
    });

    // Slide 2: Aligned Map
    slides.push({
      kind: 'map',
      badge: 'TRAZADO DEL RECORRIDO',
      title: 'Mapa y Paradas',
      subtitle: `${stops.length} parada${stops.length === 1 ? '' : 's'} destacada${stops.length === 1 ? '' : 's'} a lo largo de ${distStr}.`,
      meta: `${distStr} · ${ascStr}`,
      photoSrc: '',
      narration: `El trazado recorre ${distStr} con ${stops.length} parada${stops.length === 1 ? '' : 's'} de interés.`
    });

    // Stops (prioritize stops WITH photos first if truncated)
    const stopsWithPhoto = stops.filter((st) => st && st.photoSrcs && st.photoSrcs.length > 0);
    const stopsNoPhoto = stops.filter((st) => !st || !st.photoSrcs || !st.photoSrcs.length);
    const orderedStops = [...stopsWithPhoto, ...stopsNoPhoto]
      .slice(0, maxStopSlides)
      .sort((a, b) => (Number(a.routeKm) || 0) - (Number(b.routeKm) || 0));

    orderedStops.forEach((st, idx) => {
      const kmLbl = Number.isFinite(st.routeKm) ? `KM ${st.routeKm.toFixed(1)}` : `PARADA ${idx + 1}`;
      const eleLbl = Number.isFinite(st.eleM) ? `${Math.round(st.eleM)} m` : '';
      const descFull = st.description || (st.comments && st.comments[0] && st.comments[0].text) || '';
      slides.push({
        kind: 'stop',
        badge: `${kmLbl}${eleLbl ? ` · ${eleLbl}` : ''}`,
        title: String(st.name || `Parada ${idx + 1}`),
        subtitle: cleanText(descFull, subtitleMax) || 'Punto de interés de la ruta.',
        meta: st.fromGallery ? 'Galería' : (st.fromLibrary ? 'Biblioteca' : 'POI de ruta'),
        photoSrc: (st.photoSrcs && st.photoSrcs[0]) || heroPhoto,
        narration: `${st.name}. ${cleanText(descFull, narrationMax)}`
      });
    });

    // Extra comments slide in normal/verbose
    if (detail !== 'summary' && Array.isArray(routeSnap.comments) && routeSnap.comments.length > 0) {
      const c = routeSnap.comments[0];
      if (c && c.text) {
        const cPhotos = collectPhotos(c);
        slides.push({
          kind: 'comment',
          badge: c.author ? `CRÓNICA · ${c.author.toUpperCase()}` : 'CRÓNICA DE RUTA',
          title: 'Notas del Recorrido',
          subtitle: cleanText(c.text, subtitleMax),
          meta: c.date || '',
          photoSrc: cPhotos[0] || heroPhoto,
          narration: cleanText(c.text, narrationMax)
        });
      }
    }

    // Closing slide
    slides.push({
      kind: 'outro',
      badge: 'FIN DEL DIARIO',
      title: String(routeSnap.name || 'Ruta completada'),
      subtitle: `${distStr} · ${ascStr} · ${stops.length} parada${stops.length === 1 ? '' : 's'}`,
      meta: 'Creado con geoData GPS',
      photoSrc: heroPhoto,
      narration: `Fin del diario de ${routeSnap.name}. Registrado con geoData GPS.`
    });

    return { slides, analyzed, stops, stats: s };
  }

  function estimateVideo(routeSnap, opts = {}) {
    const detail = getDetailKey(opts.detail);
    const quality = opts.quality === 'hd' ? 'hd' : 'whatsapp';
    const autoDuration = opts.autoDuration !== false;
    const width = quality === 'hd' ? 1080 : 720;
    const height = quality === 'hd' ? 1920 : 1280;
    const fps = quality === 'hd' ? 24 : 15;
    const { slides } = buildSlideSpecsData(routeSnap || {}, opts, opts.libraryPois || [], opts.galleryPhotos || []);

    let estDurationSec = 0;
    if (autoDuration) {
      slides.forEach((sl) => {
        const words = String(sl.narration || '').split(/\s+/).filter(Boolean).length;
        const speechSec = Math.max(3.5, (words / 2.25) + 1.0);
        estDurationSec += opts.voiceMode === 'none' ? Math.max(3.5, Math.min(7, speechSec * 0.65)) : speechSec;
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
      durationSec: estDurationSec,
      width,
      height,
      fps,
      videoBps,
      estimatedMb: Number(estimatedMb.toFixed(1)),
      exceeds20Mb: estimatedMb > 20.0,
      cappedAt5Min
    };
  }

  function drawRoundedClip(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function renderSlideToCanvas(slide, width, height, idx, total, imgObj, mapCanvas) {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');
    const sc = width / 720;

    // 1. Rich dark BBC-documentary gradient background
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#0a1814');
    grad.addColorStop(0.55, '#112922');
    grad.addColorStop(1, '#08120f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle decorative accent rings
    ctx.save();
    ctx.strokeStyle = 'rgba(20, 184, 166, 0.10)';
    ctx.lineWidth = 3 * sc;
    ctx.beginPath();
    ctx.arc(width * 0.9, height * 0.1, 180 * sc, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 2. Top badge pill
    const padX = Math.round(40 * sc);
    const badgeY = Math.round(52 * sc);
    ctx.font = `bold ${Math.round(22 * sc)}px "Plus Jakarta Sans", sans-serif`;
    const badgeTxt = String(slide.badge || 'GEODATA').toUpperCase();
    const bw = Math.min(width - padX * 2, ctx.measureText(badgeTxt).width + 40 * sc);
    drawRoundedClip(ctx, padX, badgeY, bw, 46 * sc, 23 * sc);
    ctx.fillStyle = 'rgba(13, 148, 136, 0.28)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.65)';
    ctx.lineWidth = 2 * sc;
    ctx.stroke();
    ctx.fillStyle = '#5eead4';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeTxt, padX + 20 * sc, badgeY + 24 * sc);

    // Slide counter top-right
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.font = `bold ${Math.round(21 * sc)}px monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(`${idx + 1}/${total}`, width - padX, badgeY + 24 * sc);

    // 3. Large hero image or aligned map card (upper 56%)
    const mediaX = padX;
    const mediaY = Math.round(126 * sc);
    const mediaW = width - padX * 2;
    const mediaH = Math.round(690 * sc);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 24 * sc;
    ctx.shadowOffsetY = 10 * sc;
    drawRoundedClip(ctx, mediaX, mediaY, mediaW, mediaH, 24 * sc);
    ctx.fillStyle = '#0f1f1a';
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedClip(ctx, mediaX, mediaY, mediaW, mediaH, 24 * sc);
    ctx.clip();
    const visualSource = slide.kind === 'map' && mapCanvas ? mapCanvas : imgObj;
    if (visualSource && visualSource.width && visualSource.height) {
      const iw = visualSource.width;
      const ih = visualSource.height;
      const fitScale = Math.max(mediaW / iw, mediaH / ih);
      const sw = mediaW / fitScale;
      const sh = mediaH / fitScale;
      ctx.drawImage(visualSource, (iw - sw) / 2, (ih - sh) / 2, sw, sh, mediaX, mediaY, mediaW, mediaH);
    } else {
      const pg = ctx.createLinearGradient(mediaX, mediaY, mediaX + mediaW, mediaY + mediaH);
      pg.addColorStop(0, '#134e4a');
      pg.addColorStop(1, '#0f172a');
      ctx.fillStyle = pg;
      ctx.fillRect(mediaX, mediaY, mediaW, mediaH);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.font = `bold ${Math.round(92 * sc)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(slide.kind === 'map' ? '🗺' : '🧭', mediaX + mediaW / 2, mediaY + mediaH / 2);
    }
    ctx.restore();

    drawRoundedClip(ctx, mediaX, mediaY, mediaW, mediaH, 24 * sc);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2.5 * sc;
    ctx.stroke();

    // 4. High-legibility mobile title & subtitle block (lower section)
    let ty = mediaY + mediaH + Math.round(44 * sc);
    ctx.fillStyle = '#f8fafc';
    ctx.font = `800 ${Math.round(44 * sc)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const titleLines = wrapCanvasLines(ctx, slide.title || '', width - padX * 2, 2);
    titleLines.forEach((ln) => {
      ctx.fillText(ln, padX, ty);
      ty += Math.round(54 * sc);
    });

    if (slide.meta) {
      ctx.fillStyle = '#fbbf24';
      ctx.font = `700 ${Math.round(23 * sc)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(String(slide.meta), padX, ty + Math.round(4 * sc), width - padX * 2);
      ty += Math.round(40 * sc);
    } else {
      ty += Math.round(12 * sc);
    }

    if (slide.subtitle) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `500 ${Math.round(28 * sc)}px "Plus Jakarta Sans", sans-serif`;
      const subLines = wrapCanvasLines(ctx, slide.subtitle, width - padX * 2, 5);
      subLines.forEach((ln) => {
        ctx.fillText(ln, padX, ty);
        ty += Math.round(38 * sc);
      });
    }

    // 5. Bottom progress bar & branding
    const barY = height - Math.round(62 * sc);
    const barW = width - padX * 2;
    drawRoundedClip(ctx, padX, barY, barW, 8 * sc, 4 * sc);
    ctx.fillStyle = 'rgba(148,163,184,0.28)';
    ctx.fill();
    const fillW = Math.max(20 * sc, barW * ((idx + 1) / Math.max(1, total)));
    drawRoundedClip(ctx, padX, barY, fillW, 8 * sc, 4 * sc);
    ctx.fillStyle = '#14b8a6';
    ctx.fill();

    ctx.fillStyle = 'rgba(148,163,184,0.75)';
    ctx.font = `600 ${Math.round(18 * sc)}px monospace`;
    ctx.textAlign = 'left';
    ctx.fillText('GEODATA GPS · DIARIO EN VÍDEO', padX, barY + Math.round(16 * sc));
    return c;
  }

  async function buildMapSlideCanvas(routeSnap, analyzed, stops, mapLayer, width, height) {
    const mc = document.createElement('canvas');
    mc.width = Math.round(width * 0.9);
    mc.height = Math.round(height * 0.56);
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
    const { slides, analyzed, stops } = buildSlideSpecsData(
      routeSnap,
      opts,
      opts.libraryPois || [],
      opts.galleryPhotos || []
    );

    onProgress(5, `Cargando imágenes (${slides.length} diapositivas)...`);
    const loadImg = (global.RoutePdfEngine && global.RoutePdfEngine.loadCorsSafeImage)
      ? global.RoutePdfEngine.loadCorsSafeImage
      : (async () => null);

    const uniqueSrcs = Array.from(new Set(slides.map((s) => s.photoSrc).filter(Boolean)));
    const imgMap = new Map();
    await Promise.all(
      uniqueSrcs.map(async (src) => {
        const im = await loadImg(src, est.width, Math.round(est.height * 0.58), 0.88);
        if (im) imgMap.set(src, im);
      })
    );

    onProgress(18, 'Generando mapa alineado de la ruta...');
    const mapCanvas = await buildMapSlideCanvas(routeSnap, analyzed, stops, opts.mapLayer, est.width, est.height);

    // Pre-render all vertical 9:16 slide canvases
    const renderedCanvases = [];
    for (let i = 0; i < slides.length; i++) {
      onProgress(22 + Math.round((i / Math.max(1, slides.length)) * 18), `Renderizando diapositiva ${i + 1}/${slides.length}...`);
      const sl = slides[i];
      const im = sl.photoSrc ? imgMap.get(sl.photoSrc) || null : null;
      const cv = await renderSlideToCanvas(sl, est.width, est.height, i, slides.length, im, mapCanvas);
      renderedCanvases.push({ slide: sl, canvas: cv });
    }

    const baseName = String(opts.filename || `${(routeSnap.name || 'ruta').toLowerCase().replace(/[^a-z0-9]+/gi, '-')}-diario`);
    const targetDurMs = est.durationSec * 1000;
    const perSlideMs = Math.max(3000, Math.round(targetDurMs / Math.max(1, renderedCanvases.length)));

    // --- PATH A: Native Android MediaCodec H.264 + AAC + TTS + Music MP4 ---
    if (bridge) {
      const jobId = `dv_${Date.now()}`;
      if (!bridge.beginDiaryVideoJob(jobId)) {
        throw new Error('No se pudo preparar la carpeta temporal de vídeo.');
      }
      for (let i = 0; i < renderedCanvases.length; i++) {
        onProgress(40 + Math.round((i / Math.max(1, renderedCanvases.length)) * 10), `Enviando diapositiva ${i + 1}/${renderedCanvases.length}...`);
        const jpgUrl = renderedCanvases[i].canvas.toDataURL('image/jpeg', 0.90);
        const ok = bridge.addDiaryVideoSlide(jobId, i, jpgUrl, perSlideMs, renderedCanvases[i].slide.narration || '');
        if (!ok) throw new Error(`Error preparando diapositiva ${i + 1}.`);
      }

      const encResult = await new Promise((resolve, reject) => {
        const cbId = `dv_cb_${Date.now()}`;
        window.__onDiaryVideoProgress = (pct, msg) => {
          onProgress(50 + Math.round((pct * 0.5)), msg || 'Codificando MP4...');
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
            autoDuration: opts.autoDuration !== false,
            targetTotalMs: opts.autoDuration !== false ? 0 : targetDurMs,
            voiceMode: opts.voiceMode || 'neural',
            musicUri: opts.musicUri || ''
          }),
          cbId
        );
      });
      return {
        native: true,
        ...encResult,
        mimeType: 'video/mp4',
        previewCanvas: renderedCanvases[0] ? renderedCanvases[0].canvas : null,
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

    // Quick smooth web capture (cap real-time wait in web fallback so UX stays snappy)
    const webSlideMs = opts.fastWebPreview ? 450 : Math.min(2800, Math.max(1200, Math.round(18000 / Math.max(1, renderedCanvases.length))));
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
    renderSlideToCanvas,
    generateDiaryVideo
  };
})(window);
