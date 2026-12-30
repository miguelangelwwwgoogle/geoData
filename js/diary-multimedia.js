/* ==========================================================================
   geoData GPS — Preparador de Paquetes Multimedia IA (.zip) (v2.5.0)
   Prepara físicamente todas las fotos de la ruta, mapa, perfil de altitud,
   comentarios multimedia completos e instrucciones listas para que una IA
   genere y devuelva para descargar una presentación PPT (.pptx), un cartel
   (.png/.pdf) o un vídeo (.mp4). Cero codificación local de vídeo.
   ========================================================================== */
(function (global) {
  'use strict';

  const MIN_DURATION_SEC = 30;
  const MAX_DURATION_SEC = 300;
  const MAX_ROUTE_GALLERY = 30;
  const DETAIL_NAMES = ['Resumen', 'Normal', 'Detallado'];

  const FORMAT_META = {
    ppt: {
      key: 'ppt',
      label: 'Presentación PPT (.pptx)',
      shortLabel: 'PPT',
      extLabel: '.pptx',
      icon: '📊'
    },
    poster: {
      key: 'poster',
      label: 'Cartel / Póster (.png / .pdf)',
      shortLabel: 'Cartel',
      extLabel: '.png y/o .pdf',
      icon: '🖼'
    },
    video: {
      key: 'video',
      label: 'Vídeo Multimedia (.mp4)',
      shortLabel: 'Vídeo',
      extLabel: '.mp4',
      icon: '🎬'
    }
  };

  function getFormatMeta(format) {
    return FORMAT_META[format] || FORMAT_META.ppt;
  }

  function getDetailKey(d) {
    if (d === 0 || d === '0' || d === 'summary') return 0;
    if (d === 2 || d === '2' || d === 'verbose' || d === 'detail') return 2;
    return 1;
  }

  function slugify(str, fallback = 'foto') {
    const out = String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
    return out || fallback;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normName(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function approxDistM(lat1, lon1, lat2, lon2) {
    const rad = Math.PI / 180;
    const dLat = (lat2 - lat1) * 111320;
    const dLon = (lon2 - lon1) * 111320 * Math.cos(((lat1 + lat2) * 0.5) * rad);
    return Math.hypot(dLat, dLon);
  }

  function formatDurationHuman(sec) {
    const s = Math.max(MIN_DURATION_SEC, Math.min(MAX_DURATION_SEC, Math.round(Number(sec) || 60)));
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m === 0) return `${r} segundos`;
    if (r === 0) return `${m} min`;
    return `${m} min ${String(r).padStart(2, '0')} s`;
  }

  /**
   * Filters global device gallery index strictly to photos belonging to THIS route
   * (<= 150 m of track, or same date <= 500 m, or <= 120 m of a route POI if no track exists).
   */
  function filterGalleryPhotosForRoute(routeSnap, analyzed, galleryPhotos) {
    const list = Array.isArray(galleryPhotos) ? galleryPhotos : [];
    if (!list.length) return [];

    const rawTrack = (analyzed && Array.isArray(analyzed.points) && analyzed.points.length)
      ? analyzed.points
      : (Array.isArray(routeSnap && routeSnap.track) ? routeSnap.track : []);
    const trackPts = [];
    for (let i = 0; i < rawTrack.length; i++) {
      const p = rawTrack[i];
      if (!p) continue;
      const lat = Number(p.lat);
      const lon = Number(p.lon);
      if (Number.isFinite(lat) && Number.isFinite(lon)) trackPts.push({ lat, lon });
    }

    const routeDateStr = String((routeSnap && (routeSnap.diaryDate || routeSnap.recordedAt || '')) || '').slice(0, 10);
    const poiCoords = [];
    if (trackPts.length === 0) {
      (Array.isArray(routeSnap && routeSnap.pois) ? routeSnap.pois : []).forEach((p) => {
        if (!p) return;
        const lat = Number(p.lat);
        const lon = Number(p.lon);
        if (Number.isFinite(lat) && Number.isFinite(lon)) poiCoords.push({ lat, lon });
      });
      if (!poiCoords.length) return [];
    }

    const step = trackPts.length > 0 ? Math.max(1, Math.floor(trackPts.length / 800)) : 1;
    const minDistToTrack = (lat, lon) => {
      let bestDist = Infinity;
      let bestIdx = 0;
      for (let i = 0; i < trackPts.length; i += step) {
        const d = approxDistM(lat, lon, trackPts[i].lat, trackPts[i].lon);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (step > 1) {
        const lo = Math.max(0, bestIdx - step);
        const hi = Math.min(trackPts.length - 1, bestIdx + step);
        for (let i = lo; i <= hi; i++) {
          const d = approxDistM(lat, lon, trackPts[i].lat, trackPts[i].lon);
          if (d < bestDist) bestDist = d;
        }
      }
      return bestDist;
    };

    const matched = [];
    for (let i = 0; i < list.length && matched.length < MAX_ROUTE_GALLERY; i++) {
      const gp = list[i];
      if (!gp) continue;
      const lat = Number(gp.lat);
      const lon = Number(gp.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

      if (trackPts.length > 0) {
        const d = minDistToTrack(lat, lon);
        const gpDateStr = gp.dateMs
          ? (() => { try { return new Date(gp.dateMs).toISOString().slice(0, 10); } catch (_) { return ''; } })()
          : String(gp.date || '').slice(0, 10);
        const sameDay = Boolean(routeDateStr && gpDateStr && routeDateStr === gpDateStr);
        if (d <= 150 || (sameDay && d <= 500)) {
          matched.push(gp);
        }
      } else {
        const nearPoi = poiCoords.some((pc) => approxDistM(lat, lon, pc.lat, pc.lon) <= 120);
        if (nearPoi) matched.push(gp);
      }
    }
    return matched;
  }

  /** Extracts inline photo refs from markdown images, HTML img tags, and poi:Name refs. */
  function resolveInlinePhotosFromText(rawText, stops, libraryPois) {
    const txt = String(rawText || '');
    if (!txt) return [];
    const collectPhotos = (global.RoutePdfEngine && global.RoutePdfEngine.collectUniquePhotos)
      ? global.RoutePdfEngine.collectUniquePhotos
      : ((o) => (o && o.photo ? [o.photo] : (o && Array.isArray(o.photos) ? o.photos : [])));
    const out = [];
    const seen = new Set();
    const pushRef = (r) => {
      const clean = String(r || '').trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      out.push(clean);
    };

    const re = /!\[[^\]]*\]\(([^)\s]+)\)|<img[^>]+src=["']([^"']+)["'][^>]*>|\[[^\]]+\]\(((?:https?:\/\/|data:image\/)[^)\s]+\.(?:jpe?g|png|webp|gif)(?:\?[^)\s]*)?)\)|(https?:\/\/[^\s<>"')\]}]+\.(?:jpe?g|png|webp|gif)(?:\?[^\s<>"')\]}]*)?)/gi;
    let m;
    while ((m = re.exec(txt)) !== null) {
      const ref = (m[1] || m[2] || m[3] || m[4] || '').trim();
      if (!ref) continue;
      if (ref.toLowerCase().startsWith('poi:')) {
        const key = normName(ref.slice(4));
        if (!key) continue;
        const hitStop = (stops || []).find((st) => st && normName(st.name).includes(key));
        if (hitStop && Array.isArray(hitStop.photoSrcs) && hitStop.photoSrcs.length) {
          hitStop.photoSrcs.forEach(pushRef);
          continue;
        }
        const hitLib = (libraryPois || []).find((lp) => lp && normName(lp.name).includes(key));
        if (hitLib) collectPhotos(hitLib).forEach(pushRef);
      } else {
        pushRef(ref);
      }
    }
    return out;
  }

  function analyzeRouteSnap(routeSnap) {
    if (!routeSnap) return null;
    if (routeSnap.analyzed) return routeSnap.analyzed;
    if (global.GPXEngine && Array.isArray(routeSnap.track) && routeSnap.track.length >= 2) {
      try {
        return global.GPXEngine.analyzeTrack(routeSnap.track, routeSnap.activity || 'senderismo');
      } catch (_) {}
    }
    return null;
  }

  function buildStops(routeSnap, analyzed, libraryPois, galleryPhotos, inc) {
    const useComments = !inc || inc.comments !== false;
    const usePhotos = !inc || inc.photos !== false;
    const usePois = !inc || inc.pois !== false;
    if (!usePois) return [];
    if (global.RoutePdfEngine && typeof global.RoutePdfEngine.buildUnifiedGuideStops === 'function') {
      return global.RoutePdfEngine.buildUnifiedGuideStops(
        routeSnap || {},
        analyzed,
        libraryPois || [],
        useComments ? ((routeSnap && routeSnap.comments) || []) : [],
        usePhotos ? (galleryPhotos || []) : []
      );
    }
    return Array.isArray(routeSnap && routeSnap.pois) ? routeSnap.pois : [];
  }

  /**
   * Collects all unique photos belonging to THIS route, respecting `inc` flags
   * and grouping gallery URI + thumbDataUrl under one physical file entry.
   */
  function collectPhotoEntries(routeSnap, stops, libraryPois, galleryPhotos, analyzed = null, inc = {}) {
    if (inc && inc.photos === false) return [];
    const usePois = !inc || inc.pois !== false;
    const useComments = !inc || inc.comments !== false;

    const collectPhotos = (global.RoutePdfEngine && global.RoutePdfEngine.collectUniquePhotos)
      ? global.RoutePdfEngine.collectUniquePhotos
      : ((o) => (o && o.photo ? [o.photo] : (o && Array.isArray(o.photos) ? o.photos : [])));

    const isNative = Boolean(global.GeoDataAndroid && typeof global.GeoDataAndroid.fetchImageAsDataUrl === 'function');
    const routeGallery = filterGalleryPhotosForRoute(routeSnap, analyzed, galleryPhotos);
    const galCandidatesBySrc = new Map();
    const buildGalCands = (gp) => {
      const cands = [];
      if (isNative && gp.uri) cands.push(String(gp.uri));
      if (gp.thumbDataUrl) cands.push(String(gp.thumbDataUrl));
      if (gp.jpegDataUrl) cands.push(String(gp.jpegDataUrl));
      if (gp.dataUrl) cands.push(String(gp.dataUrl));
      if (gp.photo) cands.push(String(gp.photo));
      if (gp.imageUrl) cands.push(String(gp.imageUrl));
      if (gp.src) cands.push(String(gp.src));
      return cands.map((x) => x.trim()).filter(Boolean);
    };
    routeGallery.forEach((gp) => {
      const cands = buildGalCands(gp);
      cands.forEach((c) => {
        if (!galCandidatesBySrc.has(c)) galCandidatesBySrc.set(c, cands);
      });
    });

    const seenSrc = new Set();
    const entries = [];
    const addEntry = (candidates, caption, sourceType, stopName, lat, lon, commentIdx = -1) => {
      const cleanCands = (candidates || []).map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean);
      const uniqueCands = cleanCands.filter((s) => !seenSrc.has(s));
      if (!uniqueCands.length) return null;
      uniqueCands.forEach((s) => seenSrc.add(s));
      const idxNum = entries.length + 1;
      const numStr = String(idxNum).padStart(2, '0');
      const cleanCap = String(caption || stopName || `Foto ${idxNum}`).replace(/\s+/g, ' ').trim();
      const entry = {
        id: `F${idxNum}`,
        fileName: `fotos/${numStr}_${slugify(cleanCap, `foto_${numStr}`)}.jpg`,
        candidates: cleanCands,
        caption: cleanCap,
        sourceType: sourceType || 'ruta',
        stopName: String(stopName || '').trim(),
        lat: Number.isFinite(Number(lat)) ? Number(lat) : null,
        lon: Number.isFinite(Number(lon)) ? Number(lon) : null,
        commentIdx
      };
      entries.push(entry);
      return entry;
    };

    // 1. Photos from each stop (POIs + Library + own stop comments + attached nearby gallery)
    if (usePois) {
      (stops || []).forEach((st) => {
        if (!st) return;
        const srcs = Array.isArray(st.photoSrcs) ? st.photoSrcs.filter(Boolean) : [];
        srcs.forEach((s) => {
          const grouped = galCandidatesBySrc.get(String(s).trim());
          addEntry(grouped || [s], st.name || 'Parada', st.fromGallery ? 'galeria_cercana' : 'poi', st.name || '', st.lat, st.lon);
        });
        if (useComments && Array.isArray(st.comments)) {
          st.comments.forEach((pc) => {
            if (!pc) return;
            const pcSrcs = [...collectPhotos(pc), ...resolveInlinePhotosFromText(pc.text, stops, libraryPois)];
            pcSrcs.forEach((s) => {
              const grouped = galCandidatesBySrc.get(String(s).trim());
              addEntry(grouped || [s], `${st.name || 'Parada'} — ${pc.author || 'Nota'}`, 'comentario_poi', st.name || '', st.lat, st.lon);
            });
          });
        }
      });
    }

    // 2. Photos from selected route-level multimedia comments (attached + inline + poi: refs)
    if (useComments && Array.isArray(routeSnap && routeSnap.comments)) {
      routeSnap.comments.forEach((c, ci) => {
        if (!c) return;
        const att = collectPhotos(c);
        const inl = resolveInlinePhotosFromText(c.text, stops, libraryPois);
        [...att, ...inl].forEach((s) => {
          const grouped = galCandidatesBySrc.get(String(s).trim());
          addEntry(grouped || [s], c.title || c.author || `Comentario ${ci + 1}`, 'comentario_multimedia', '', null, null, ci);
        });
      });
    }

    // 3. Route own / decorative photos
    collectPhotos(routeSnap || {}).forEach((s) => {
      const grouped = galCandidatesBySrc.get(String(s).trim());
      addEntry(grouped || [s], (routeSnap && routeSnap.name) || 'Ruta', 'ruta', '', null, null);
    });

    // 4. Geographically filtered gallery photos belonging to THIS route
    routeGallery.forEach((gp) => {
      const cands = buildGalCands(gp);
      if (!cands.length) return;
      addEntry(cands, gp.placeName || gp.name || 'Instantánea de la ruta', 'galeria_cercana', gp.placeName || '', gp.lat, gp.lon);
    });

    return entries;
  }

  /** Numbered photo catalog F1..FN for external callers. */
  function collectPhotoCatalog(routeSnap, libraryPois = [], galleryPhotos = [], inc = {}) {
    const analyzed = analyzeRouteSnap(routeSnap);
    const stops = buildStops(routeSnap, analyzed, libraryPois, galleryPhotos, inc);
    const entries = collectPhotoEntries(routeSnap || {}, stops, libraryPois, galleryPhotos, analyzed, inc);
    return entries.map((p) => ({
      id: p.id,
      fileName: p.fileName,
      src: p.candidates[0] || '',
      candidates: p.candidates,
      caption: p.caption,
      sourceType: p.sourceType
    }));
  }

  /** Fast UI summary for live badge in the Multimedia IA tab. */
  function summarizePack(routeSnap, opts = {}) {
    const inc = opts.include || {};
    const libPois = opts.libraryPois || [];
    const galPhotos = opts.galleryPhotos || [];
    const analyzed = analyzeRouteSnap(routeSnap);
    const stops = buildStops(routeSnap, analyzed, libPois, galPhotos, inc);
    const photoEntries = collectPhotoEntries(routeSnap || {}, stops, libPois, galPhotos, analyzed, inc);
    const commentsCount = inc.comments !== false && Array.isArray(routeSnap && routeSnap.comments)
      ? routeSnap.comments.length
      : 0;
    const turnsCount = inc.turns !== false && Array.isArray(routeSnap && routeSnap.dirPoints)
      ? routeSnap.dirPoints.length
      : 0;
    const hasTrack = Boolean(analyzed && Array.isArray(analyzed.points) && analyzed.points.length >= 2);
    const hasEle = Boolean(hasTrack && analyzed.points.some((p) => Number.isFinite(Number(p.ele))));
    const hasHealth = Boolean(inc.health !== false && routeSnap && routeSnap.health);
    return {
      stopCount: stops.length,
      photoCount: photoEntries.length,
      commentCount: commentsCount,
      turnCount: turnsCount,
      hasMap: inc.map !== false && hasTrack,
      hasElevation: inc.elevation !== false && hasEle,
      hasTimeline: inc.timeline !== false && stops.length > 0,
      hasHealth
    };
  }

  function canvasToBlob(canvas, mime = 'image/jpeg', quality = 0.88) {
    return new Promise((resolve) => {
      try {
        canvas.toBlob((blob) => resolve(blob || null), mime, quality);
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function imageElementToJpegBlob(img, maxDim = 1400, quality = 0.88) {
    if (!img) return null;
    const iw = img.naturalWidth || img.width || 0;
    const ih = img.naturalHeight || img.height || 0;
    if (iw <= 0 || ih <= 0) return null;
    const scale = Math.min(1, maxDim / Math.max(iw, ih));
    const tw = Math.max(1, Math.round(iw * scale));
    const th = Math.max(1, Math.round(ih * scale));
    const cv = document.createElement('canvas');
    cv.width = tw;
    cv.height = th;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, tw, th);
    ctx.drawImage(img, 0, 0, tw, th);
    const blob = await canvasToBlob(cv, 'image/jpeg', quality);
    cv.width = 0;
    cv.height = 0;
    return blob;
  }

  async function renderMapJpegBlob(routeSnap, analyzed, stops, mapLayer) {
    if (!global.RoutePdfEngine || typeof global.RoutePdfEngine.renderAlignedMapCard !== 'function') return null;
    if (!analyzed || !Array.isArray(analyzed.points) || analyzed.points.length < 2) return null;
    const w = 1200;
    const h = 900;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#f3efe6';
    ctx.fillRect(0, 0, w, h);
    try {
      await global.RoutePdfEngine.renderAlignedMapCard(
        ctx,
        0,
        0,
        w,
        h,
        routeSnap,
        analyzed,
        null,
        stops || [],
        { mapLayer: mapLayer || 'osm', dirPoints: (routeSnap && routeSnap.dirPoints) || [] }
      );
      const blob = await canvasToBlob(cv, 'image/jpeg', 0.88);
      cv.width = 0;
      cv.height = 0;
      return blob;
    } catch (_) {
      cv.width = 0;
      cv.height = 0;
      return null;
    }
  }

  async function renderElevationPngBlob(analyzed) {
    if (!analyzed || !Array.isArray(analyzed.points) || analyzed.points.length < 2) return null;
    const pts = analyzed.points.filter((p) => Number.isFinite(Number(p.ele)));
    if (pts.length < 2) return null;
    const totalKm = Math.max(0.1, Number((analyzed.stats && analyzed.stats.distanceKm) || 1));
    let minE = Infinity;
    let maxE = -Infinity;
    pts.forEach((p) => {
      const e = Number(p.ele);
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
    });
    if (!Number.isFinite(minE) || !Number.isFinite(maxE)) return null;
    const span = Math.max(15, maxE - minE);
    const padMin = Math.floor(minE - span * 0.12);
    const padMax = Math.ceil(maxE + span * 0.15);
    const padSpan = Math.max(10, padMax - padMin);

    const w = 1200;
    const h = 420;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#faf7f0';
    ctx.fillRect(0, 0, w, h);

    const mL = 82;
    const mR = 36;
    const mT = 60;
    const mB = 54;
    const pw = w - mL - mR;
    const ph = h - mT - mB;

    ctx.fillStyle = '#1c3a2d';
    ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
    ctx.fillText('Perfil de altitud del recorrido', mL, 38);

    // Grid lines
    ctx.strokeStyle = 'rgba(28,58,45,0.14)';
    ctx.lineWidth = 1.5;
    ctx.fillStyle = '#4f6259';
    ctx.font = '18px system-ui, -apple-system, sans-serif';
    for (let g = 0; g <= 4; g++) {
      const gy = mT + (ph * g) / 4;
      const val = Math.round(padMax - (padSpan * g) / 4);
      ctx.beginPath();
      ctx.moveTo(mL, gy);
      ctx.lineTo(mL + pw, gy);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(`${val} m`, mL - 12, gy + 6);
    }

    const sampleCount = Math.min(pts.length, 400);
    const xs = [];
    const ys = [];
    for (let i = 0; i < sampleCount; i++) {
      const idx = Math.min(pts.length - 1, Math.round((i * (pts.length - 1)) / Math.max(1, sampleCount - 1)));
      const p = pts[idx];
      const fracX = Number.isFinite(Number(p.distKm))
        ? Math.max(0, Math.min(1, Number(p.distKm) / totalKm))
        : i / Math.max(1, sampleCount - 1);
      const fracY = (Number(p.ele) - padMin) / padSpan;
      xs.push(mL + fracX * pw);
      ys.push(mT + ph - fracY * ph);
    }

    // Area fill
    const grad = ctx.createLinearGradient(0, mT, 0, mT + ph);
    grad.addColorStop(0, 'rgba(13,148,136,0.42)');
    grad.addColorStop(1, 'rgba(13,148,136,0.04)');
    ctx.beginPath();
    ctx.moveTo(xs[0], mT + ph);
    for (let i = 0; i < xs.length; i++) ctx.lineTo(xs[i], ys[i]);
    ctx.lineTo(xs[xs.length - 1], mT + ph);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Stroke curve
    ctx.beginPath();
    for (let i = 0; i < xs.length; i++) {
      if (i === 0) ctx.moveTo(xs[i], ys[i]);
      else ctx.lineTo(xs[i], ys[i]);
    }
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // X-axis labels
    ctx.fillStyle = '#4f6259';
    ctx.font = '18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    for (let t = 0; t <= 4; t++) {
      const tx = mL + (pw * t) / 4;
      const kmVal = ((totalKm * t) / 4).toFixed(totalKm >= 10 ? 1 : 2);
      ctx.fillText(`${kmVal} km`, tx, h - 18);
    }

    const blob = await canvasToBlob(cv, 'image/png', 1);
    cv.width = 0;
    cv.height = 0;
    return blob;
  }

  function buildAiPrompt(routeSnap, opts = {}, data = {}) {
    const fm = getFormatMeta(opts.format);
    const detailIdx = getDetailKey(opts.detail);
    const detailName = DETAIL_NAMES[detailIdx] || 'Normal';
    const autoDuration = opts.autoDuration !== false;
    const durationSec = Math.max(MIN_DURATION_SEC, Math.min(MAX_DURATION_SEC, Number(opts.durationSec) || 60));
    const inc = opts.include || {};
    const routeName = String((routeSnap && routeSnap.name) || 'Recorrido').trim();
    const userInstr = String(opts.instructions || '').trim();
    const savedPhotos = Array.isArray(data.savedPhotos) ? data.savedPhotos : [];
    const hasMap = Boolean(data.hasMap);
    const hasElevation = Boolean(data.hasElevation);
    const commentCount = Number(data.commentCount || 0);
    const stopCount = Number(data.stopCount || 0);

    const durLine = fm.key === 'poster'
      ? 'Formato estático de alta resolución (cartel vertical u horizontal según quede mejor).'
      : (autoDuration
          ? 'Duración automática equilibrada según los contenidos incluidos.'
          : `Duración objetivo: ${formatDurationHuman(durationSec)}.`);

    const slideHint = durationSec <= 40 ? '5–6 diapositivas' : (durationSec <= 120 ? '8–12 diapositivas' : '14–18 diapositivas');

    const lines = [
      `Eres diseñador editorial, realizador multimedia y redactor de viajes.`,
      `He adjuntado el paquete ZIP preparado desde geoData con TODOS los materiales físicos de la ruta «${routeName}».`,
      '',
      '=== ENCARGO FINAL (OBLIGATORIO: ENTREGAR ARCHIVO DESCARGABLE) ===',
      `- Tipo de contenido: ${fm.label}`,
      `- ${durLine}`,
      `- Nivel de detalle: ${detailName}`,
      ''
    ];

    if (fm.key === 'ppt') {
      lines.push(
        `Crea y entrégame un archivo PowerPoint **${fm.extLabel}** listo para descargar.`,
        `- Estructura sugerida: ${autoDuration ? 'adaptada al número de paradas y fotos' : slideHint}, portada con mapa y título, índice visual, una diapositiva cuidada por cada parada/historia integrando sus fotos reales de \`fotos/\`, diapositivas de comentarios multimedia si hay y cierre.`,
        '- Tipografía grande y legible, paleta natural elegante, notas del orador en cada diapositiva.'
      );
    } else if (fm.key === 'poster') {
      lines.push(
        `Diseña y entrégame un **cartel / póster visual en alta resolución (${fm.extLabel})** listo para descargar.`,
        '- Jerarquía editorial clara: título principal impactante, mapa de la ruta integrado si está en el paquete, collage visual con las mejores fotos reales de `fotos/`, línea de paradas destacadas y citas seleccionadas de `01_CONTENIDOS_Y_COMENTARIOS.md`.',
        '- Listo para compartir por WhatsApp o imprimir en buena calidad.'
      );
    } else {
      lines.push(
        `Genera y entrégame un **vídeo ${fm.extLabel}** listo para descargar.`,
        `- Formato recomendado: vertical 9:16 (1080×1920 o 720×1280 optimizado para móvil y WhatsApp) salvo que indique otra cosa.`,
        `- ${autoDuration ? 'Ajusta la duración de forma natural al guión.' : `Duración aproximada: ${formatDurationHuman(durationSec)}.`}`,
        '- Pon `mapa_ruta.jpg` al inicio (si está incluido), muestra las fotos reales de `fotos/` **en la escena del lugar que les corresponde** (no todas juntas al final), voz en off natural en español, subtítulos legibles y transiciones suaves.'
      );
    }

    lines.push('', '=== MATERIALES FÍSICOS ADJUNTOS EN EL ZIP ===');
    lines.push('- `00_PROMPT_IA.txt`: estas instrucciones.');
    lines.push('- `01_CONTENIDOS_Y_COMENTARIOS.md`: ficha, paradas, índice y **todos los comentarios multimedia seleccionados completos**.');
    lines.push('- `02_DOSSIER_VISUAL.html`: vista previa organizada con fotos y textos enlazados.');
    lines.push('- `manifest.json`: índice estructurado de archivos y metadatos.');
    if (hasMap) lines.push('- `mapa_ruta.jpg`: mapa real con el trazado de la ruta.');
    if (hasElevation) lines.push('- `perfil_altitud.png`: gráfico del perfil de elevación.');
    if (savedPhotos.length > 0) {
      lines.push(`- Carpeta \`fotos/\` con **${savedPhotos.length} fotografía${savedPhotos.length === 1 ? '' : 's'} física${savedPhotos.length === 1 ? '' : 's'}**:`);
      savedPhotos.forEach((p) => {
        lines.push(`  • \`${p.fileName}\` — ${p.caption}${p.stopName && p.stopName !== p.caption ? ` (Parada: ${p.stopName})` : ''}`);
      });
    } else if (inc.photos === false) {
      lines.push('- (Fotografías desmarcadas por el usuario.)');
    } else {
      lines.push('- (No había fotografías cargables en esta ruta.)');
    }

    const includedTags = [];
    if (inc.map !== false) includedTags.push('Mapa');
    if (inc.elevation !== false) includedTags.push('Perfil altitud');
    if (inc.timeline !== false) includedTags.push('Índice/línea');
    if (inc.pois !== false) includedTags.push(`Paradas/POIs (${stopCount})`);
    if (inc.photos !== false) includedTags.push(`Fotos (${savedPhotos.length})`);
    if (inc.comments !== false) includedTags.push(`Comentarios multimedia (${commentCount})`);
    if (inc.health !== false && routeSnap && routeSnap.health) includedTags.push('Salud/esfuerzo');
    if (inc.turns !== false && Array.isArray(routeSnap && routeSnap.dirPoints) && routeSnap.dirPoints.length) includedTags.push('Hoja de giros');

    lines.push('', `Apartados incluidos: ${includedTags.join(' · ') || 'Resumen básico'}.`);

    lines.push(
      '',
      '=== REGLAS IMPORTANTES ===',
      '- Usa **EXCLUSIVAMENTE** las fotografías reales incluidas en `fotos/` (no inventes imágenes de otros lugares ni sustituyas los monumentos reales).',
      '- Aprovecha el contenido de los comentarios multimedia y descripciones de `01_CONTENIDOS_Y_COMENTARIOS.md`.',
      `- **Devuélveme un enlace o archivo directo para descargar** el resultado final (${fm.extLabel}). Si tu entorno no puede compilar ${fm.extLabel} directamente, dímelo al principio y genera igualmente el código/archivo descargable listo para ejecutar o abrir.`
    );

    if (userInstr) {
      lines.push('', '=== INSTRUCCIONES PERSONALIZADAS DEL USUARIO ===', userInstr);
    }

    return lines.join('\n');
  }

  function buildContentsMarkdown(routeSnap, analyzed, stops, savedPhotos, inc, hasMap, hasElevation) {
    const s = (analyzed && analyzed.stats) || {};
    const name = String((routeSnap && routeSnap.name) || 'Recorrido').trim();
    const lines = [`# ${name}`, ''];
    if (routeSnap && routeSnap.diaryDate) lines.push(`- **Fecha:** ${routeSnap.diaryDate}`);
    if (routeSnap && routeSnap.zone) lines.push(`- **Zona:** ${routeSnap.zone}`);
    if (routeSnap && routeSnap.activity) lines.push(`- **Actividad:** ${routeSnap.activity}`);
    if (Number.isFinite(Number(s.distanceKm)) && Number(s.distanceKm) > 0) lines.push(`- **Distancia:** ${Number(s.distanceKm).toFixed(2)} km`);
    if (Number.isFinite(Number(s.elevationGain)) && Number(s.elevationGain) > 0) lines.push(`- **Desnivel positivo:** +${Math.round(Number(s.elevationGain))} m`);
    if (Number.isFinite(Number(s.elevationLoss)) && Number(s.elevationLoss) > 0) lines.push(`- **Desnivel negativo:** -${Math.round(Number(s.elevationLoss))} m`);
    if (hasMap) lines.push('', '![Mapa de la ruta](./mapa_ruta.jpg)');
    if (hasElevation) lines.push('', '![Perfil de altitud](./perfil_altitud.png)');

    if (routeSnap && routeSnap.description) {
      lines.push('', '## Descripción general', '', String(routeSnap.description).trim());
    }

    if (inc.timeline !== false && stops.length > 0) {
      lines.push('', '## Índice / Línea de paradas', '');
      stops.forEach((st, i) => {
        const km = Number.isFinite(Number(st.routeKm)) ? ` (km ${Number(st.routeKm).toFixed(1)})` : '';
        lines.push(`${i + 1}. **${st.name || `Parada ${i + 1}`}**${km}`);
      });
    }

    const photosByStop = new Map();
    savedPhotos.forEach((p) => {
      if (p.stopName) {
        if (!photosByStop.has(p.stopName)) photosByStop.set(p.stopName, []);
        photosByStop.get(p.stopName).push(p);
      }
    });

    if (inc.pois !== false && stops.length > 0) {
      lines.push('', '## Paradas y puntos de interés', '');
      stops.forEach((st, i) => {
        lines.push(`### ${i + 1}. ${st.name || `Parada ${i + 1}`}`);
        if (st.category) lines.push(`- **Categoría:** ${st.category}`);
        if (Number.isFinite(Number(st.routeKm))) lines.push(`- **Punto kilométrico:** ${Number(st.routeKm).toFixed(2)} km`);
        if (st.description) lines.push('', String(st.description).trim());
        const stPhotos = photosByStop.get(st.name || '') || [];
        if (stPhotos.length) {
          lines.push('');
          stPhotos.forEach((ph) => {
            lines.push(`![${ph.caption}](./${ph.fileName})`);
          });
        }
        if (inc.comments !== false && Array.isArray(st.comments) && st.comments.length) {
          lines.push('', '**Notas de esta parada:**');
          st.comments.forEach((pc) => {
            if (!pc) return;
            lines.push(`- **${pc.author || 'Nota'}**${pc.date ? ` (${pc.date})` : ''}: ${String(pc.text || '').trim()}`);
          });
        }
        if (Array.isArray(st.links) && st.links.length) {
          lines.push('', '**Enlaces:** ' + st.links.map((l) => (typeof l === 'string' ? l : `[${l.title || l.url}](${l.url})`)).join(' · '));
        }
        lines.push('');
      });
    }

    if (inc.comments !== false && Array.isArray(routeSnap && routeSnap.comments) && routeSnap.comments.length) {
      lines.push('', '## Comentarios multimedia seleccionados', '');
      const photosByComment = new Map();
      savedPhotos.forEach((p) => {
        if (p.commentIdx >= 0) {
          if (!photosByComment.has(p.commentIdx)) photosByComment.set(p.commentIdx, []);
          photosByComment.get(p.commentIdx).push(p);
        }
      });
      routeSnap.comments.forEach((c, ci) => {
        if (!c) return;
        const head = c.title || c.author || `Comentario ${ci + 1}`;
        lines.push(`### ${head}${c.date ? ` (${c.date})` : ''}`);
        if (c.author && c.title) lines.push(`*Autor:* ${c.author}`);
        if (c.text) lines.push('', String(c.text).trim());
        const cPhotos = photosByComment.get(ci) || [];
        if (cPhotos.length) {
          lines.push('');
          cPhotos.forEach((ph) => {
            lines.push(`![${ph.caption}](./${ph.fileName})`);
          });
        }
        lines.push('');
      });
    }

    if (inc.health !== false && routeSnap && routeSnap.health) {
      const h = routeSnap.health;
      lines.push('', '## Salud y esfuerzo', '');
      if (h.avgHr) lines.push(`- **FC media:** ${h.avgHr} ppm`);
      if (h.maxHr) lines.push(`- **FC máx:** ${h.maxHr} ppm`);
      if (h.calories) lines.push(`- **Calorías:** ${h.calories} kcal`);
    }

    if (inc.turns !== false && Array.isArray(routeSnap && routeSnap.dirPoints) && routeSnap.dirPoints.length) {
      lines.push('', '## Hoja de giros', '');
      routeSnap.dirPoints.forEach((t, ti) => {
        const km = Number.isFinite(Number(t.routeKm)) ? `km ${Number(t.routeKm).toFixed(2)} — ` : '';
        lines.push(`${ti + 1}. ${km}${t.label || t.instruction || t.text || t.type || 'Giro'}`);
      });
    }

    if (savedPhotos.length > 0) {
      lines.push('', '## Inventario completo de fotografías (`fotos/`)', '');
      savedPhotos.forEach((p) => {
        lines.push(`- \`${p.fileName}\` — ${p.caption} _(${p.sourceType})_`);
      });
    }

    return lines.join('\n');
  }

  function buildVisualDossierHtml(routeSnap, stops, savedPhotos, inc, hasMap, hasElevation, formatMeta) {
    const name = String((routeSnap && routeSnap.name) || 'Recorrido').trim();
    const parts = [];
    parts.push(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`);
    parts.push(`<title>${escapeHtml(name)} — Kit Multimedia IA</title>`);
    parts.push(`<style>
      body{font-family:system-ui,-apple-system,sans-serif;max-width:920px;margin:0 auto;padding:24px;background:#faf7f0;color:#1e2a24;line-height:1.55}
      h1{color:#154c3b;margin:0 0 6px} h2{color:#1c3a2d;border-bottom:2px solid #d5e2db;padding-bottom:4px;margin-top:28px}
      .badge{display:inline-block;background:#e6f2ed;color:#154c3b;font-weight:700;padding:4px 10px;border-radius:999px;font-size:12px}
      .card{background:#fff;border:1px solid #e2ddd0;border-radius:12px;padding:14px;margin:12px 0;box-shadow:0 2px 6px rgba(0,0,0,.04)}
      .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
      figure{margin:0;background:#fff;border:1px solid #e2ddd0;border-radius:10px;overflow:hidden}
      figure img{width:100%;height:190px;object-fit:cover;display:block}
      figcaption{padding:8px 10px;font-size:12px;color:#3f5048}
      img.full{max-width:100%;border-radius:10px;border:1px solid #e2ddd0}
      pre{white-space:pre-wrap;background:#f3efe6;padding:12px;border-radius:8px;font-size:13px}
    </style></head><body>`);
    parts.push(`<span class="badge">${escapeHtml(formatMeta.icon)} ${escapeHtml(formatMeta.label)}</span>`);
    parts.push(`<h1>${escapeHtml(name)}</h1>`);
    if (routeSnap && routeSnap.description) parts.push(`<p>${escapeHtml(routeSnap.description)}</p>`);
    if (hasMap) parts.push(`<h2>Mapa de la ruta</h2><img class="full" src="./mapa_ruta.jpg" alt="Mapa de la ruta" />`);
    if (hasElevation) parts.push(`<h2>Perfil de altitud</h2><img class="full" src="./perfil_altitud.png" alt="Perfil de altitud" />`);
    if (inc.pois !== false && stops.length) {
      parts.push(`<h2>Paradas / POIs (${stops.length})</h2>`);
      stops.forEach((st, i) => {
        parts.push(`<div class="card"><strong>${i + 1}. ${escapeHtml(st.name || `Parada ${i + 1}`)}</strong>${st.description ? `<p>${escapeHtml(st.description)}</p>` : ''}</div>`);
      });
    }
    if (inc.comments !== false && Array.isArray(routeSnap && routeSnap.comments) && routeSnap.comments.length) {
      parts.push(`<h2>Comentarios multimedia (${routeSnap.comments.length})</h2>`);
      routeSnap.comments.forEach((c, ci) => {
        if (!c) return;
        parts.push(`<div class="card"><strong>${escapeHtml(c.title || c.author || `Comentario ${ci + 1}`)}</strong><pre>${escapeHtml(c.text || '')}</pre></div>`);
      });
    }
    if (savedPhotos.length) {
      parts.push(`<h2>Fotografías físicas (${savedPhotos.length})</h2><div class="grid">`);
      savedPhotos.forEach((p) => {
        parts.push(`<figure><img src="./${escapeHtml(p.fileName)}" alt="${escapeHtml(p.caption)}" /><figcaption><strong>${escapeHtml(p.id)}</strong> · ${escapeHtml(p.caption)}</figcaption></figure>`);
      });
      parts.push(`</div>`);
    }
    parts.push(`</body></html>`);
    return parts.join('\n');
  }

  /**
   * Builds a downloadable ZIP archive containing ALL physical photos of THIS route,
   * optional route map & elevation profile, full selected multimedia comments,
   * visual HTML dossier, manifest.json, and ready-to-paste AI instructions (00_PROMPT_IA.txt).
   */
  async function buildMultimediaAiPack(routeSnap, opts = {}, callbacks = {}) {
    if (typeof global.JSZip !== 'function') {
      throw new Error('JSZip no está disponible para crear el paquete ZIP.');
    }
    const onProgress = typeof callbacks.onProgress === 'function' ? callbacks.onProgress : () => {};
    const inc = opts.include || {};
    const fm = getFormatMeta(opts.format);
    const libPois = opts.libraryPois || [];
    const galPhotos = opts.galleryPhotos || [];

    onProgress(5, 'Analizando ruta, paradas y comentarios multimedia...');
    const analyzed = analyzeRouteSnap(routeSnap);
    const stops = buildStops(routeSnap, analyzed, libPois, galPhotos, inc);
    const candidates = collectPhotoEntries(routeSnap || {}, stops, libPois, galPhotos, analyzed, inc);

    const zip = new global.JSZip();
    const loadImg = (global.RoutePdfEngine && global.RoutePdfEngine.loadCorsSafeImage)
      ? global.RoutePdfEngine.loadCorsSafeImage
      : (async () => null);

    // 1. Load and embed ALL physical photos in batches of 4
    const savedPhotos = [];
    const failedPhotos = [];
    if (candidates.length > 0) {
      const batchSize = 4;
      for (let i = 0; i < candidates.length; i += batchSize) {
        const batch = candidates.slice(i, i + batchSize);
        const pct = 10 + Math.round((i / candidates.length) * 55);
        onProgress(pct, `Incluyendo fotografías físicas (${Math.min(i + batch.length, candidates.length)}/${candidates.length})...`);
        await Promise.all(batch.map(async (entry) => {
          let imgEl = null;
          for (const src of entry.candidates) {
            try {
              const loaded = await loadImg(src, 1400, 1400, 0.90);
              if (loaded) { imgEl = loaded; break; }
            } catch (_) {}
          }
          if (!imgEl) {
            failedPhotos.push(entry.caption);
            return;
          }
          const blob = await imageElementToJpegBlob(imgEl, 1400, 0.88);
          if (!blob || blob.size < 200) {
            failedPhotos.push(entry.caption);
            return;
          }
          const finalIdx = savedPhotos.length + 1;
          const numStr = String(finalIdx).padStart(2, '0');
          const finalName = `fotos/${numStr}_${slugify(entry.caption, `foto_${numStr}`)}.jpg`;
          zip.file(finalName, blob, { compression: 'STORE' });
          savedPhotos.push({
            id: `F${finalIdx}`,
            fileName: finalName,
            caption: entry.caption,
            sourceType: entry.sourceType,
            stopName: entry.stopName,
            lat: entry.lat,
            lon: entry.lon,
            commentIdx: entry.commentIdx,
            sizeBytes: blob.size
          });
        }));
      }
    }

    // 2. Optional physical map image
    let hasMap = false;
    if (inc.map !== false) {
      onProgress(70, 'Renderizando mapa de la ruta...');
      const mapBlob = await renderMapJpegBlob(routeSnap, analyzed, stops, opts.mapLayer);
      if (mapBlob && mapBlob.size > 200) {
        zip.file('mapa_ruta.jpg', mapBlob, { compression: 'STORE' });
        hasMap = true;
      }
    }

    // 3. Optional physical elevation chart
    let hasElevation = false;
    if (inc.elevation !== false) {
      onProgress(78, 'Generando perfil de altitud...');
      const eleBlob = await renderElevationPngBlob(analyzed);
      if (eleBlob && eleBlob.size > 200) {
        zip.file('perfil_altitud.png', eleBlob, { compression: 'STORE' });
        hasElevation = true;
      }
    }

    // 4. Build prompt, markdown contents, HTML dossier, and manifest
    onProgress(84, 'Preparando instrucciones para la IA y dossier multimedia...');
    const commentCount = inc.comments !== false && Array.isArray(routeSnap && routeSnap.comments)
      ? routeSnap.comments.length
      : 0;
    const promptText = buildAiPrompt(routeSnap, opts, {
      savedPhotos,
      hasMap,
      hasElevation,
      stopCount: stops.length,
      commentCount
    });
    const contentsMd = buildContentsMarkdown(routeSnap, analyzed, stops, savedPhotos, inc, hasMap, hasElevation);
    const dossierHtml = buildVisualDossierHtml(routeSnap, stops, savedPhotos, inc, hasMap, hasElevation, fm);
    const manifest = {
      generator: 'geoData GPS v2.5.0',
      createdAt: new Date().toISOString(),
      routeName: (routeSnap && routeSnap.name) || 'Recorrido',
      diaryDate: (routeSnap && routeSnap.diaryDate) || '',
      requestedFormat: fm.key,
      requestedFormatLabel: fm.label,
      downloadableOutputRequested: true,
      autoDuration: opts.autoDuration !== false,
      durationSec: opts.autoDuration !== false ? null : Math.max(MIN_DURATION_SEC, Math.min(MAX_DURATION_SEC, Number(opts.durationSec) || 60)),
      detailLevel: DETAIL_NAMES[getDetailKey(opts.detail)],
      instructions: String(opts.instructions || '').trim(),
      includedSections: {
        map: hasMap,
        elevation: hasElevation,
        timeline: inc.timeline !== false,
        pois: inc.pois !== false,
        photos: inc.photos !== false,
        comments: inc.comments !== false,
        health: inc.health !== false && Boolean(routeSnap && routeSnap.health),
        turns: inc.turns !== false && Array.isArray(routeSnap && routeSnap.dirPoints) && routeSnap.dirPoints.length > 0
      },
      counts: {
        stops: stops.length,
        photos: savedPhotos.length,
        photosFailed: failedPhotos.length,
        comments: commentCount
      },
      photos: savedPhotos.map((p) => ({
        id: p.id,
        file: p.fileName,
        caption: p.caption,
        sourceType: p.sourceType,
        stopName: p.stopName,
        lat: p.lat,
        lon: p.lon,
        sizeBytes: p.sizeBytes
      }))
    };

    zip.file('00_PROMPT_IA.txt', promptText, { compression: 'DEFLATE' });
    zip.file('01_CONTENIDOS_Y_COMENTARIOS.md', contentsMd, { compression: 'DEFLATE' });
    zip.file('02_DOSSIER_VISUAL.html', dossierHtml, { compression: 'DEFLATE' });
    zip.file('manifest.json', JSON.stringify(manifest, null, 2), { compression: 'DEFLATE' });

    onProgress(92, 'Empaquetando archivo ZIP...');
    const blob = await zip.generateAsync({ type: 'blob' });
    const baseName = `${slugify((routeSnap && routeSnap.name) || 'ruta', 'ruta').replace(/_/g, '-')}-kit-ia-${fm.key}`;
    const filename = `${baseName}.zip`;
    const filesList = ['00_PROMPT_IA.txt', '01_CONTENIDOS_Y_COMENTARIOS.md', '02_DOSSIER_VISUAL.html', 'manifest.json'];
    if (hasMap) filesList.push('mapa_ruta.jpg');
    if (hasElevation) filesList.push('perfil_altitud.png');
    savedPhotos.forEach((p) => filesList.push(p.fileName));

    onProgress(100, `Paquete IA listo (${savedPhotos.length} fotos físicas)`);
    return {
      blob,
      filename,
      mimeType: 'application/zip',
      sizeBytes: blob.size,
      promptText,
      photoCount: savedPhotos.length,
      failedPhotoCount: failedPhotos.length,
      stopCount: stops.length,
      commentCount,
      hasMap,
      hasElevation,
      filesList
    };
  }

  global.GeoDataDiaryMultimedia = {
    summarizePack,
    buildAiPrompt,
    buildMultimediaAiPack,
    collectPhotoCatalog
  };
})(window);
