/* ==========================================================================
   geoData GPS — Vídeo Documental Vertical (9:16) v2.4.3
   - Cero datos GPS ni números técnicos (sin km, desnivel, altitud, minutos,
     coordenadas ni referencias a geoData/GPS/POI/Biblioteca/track)
   - Precarga TODAS las fotos antes de asignarlas a cada parada (evitando que
     una URI content:// ilegible oculte la foto o la empuje al final)
   - El mapa de la ruta sale SOLO en la portada inicial (NUNCA repetido en
     cada parada). Si un lugar no tiene foto propia, usa una foto sin usar
     o una tarjeta editorial limpia
   - La galería final solo muestra fotos verdaderamente inéditas
   - Narración natural centrada EXCLUSIVAMENTE en qué hay en la ruta
   ========================================================================== */
(function (global) {
  'use strict';

  const MAX_DURATION_SEC = 300;
  const MIN_DURATION_SEC = 30;
  const WHATSAPP_MAX_MB = 19.0;
  const DETAIL_KEYS = ['summary', 'normal', 'verbose'];
  const VALID_TRANSITIONS = ['fade', 'slide_left', 'zoom', 'cut'];
  const VALID_KINDS = ['route_intro', 'index', 'stop', 'comment', 'collage', 'outro'];

  const CATEGORY_LABELS = {
    mirador: 'MIRADOR',
    patrimonio: 'PATRIMONIO',
    historia: 'HISTORIA',
    monumento: 'MONUMENTO',
    naturaleza: 'NATURALEZA',
    playa: 'COSTA',
    costa: 'COSTA',
    bosque: 'BOSQUE',
    pinar: 'PINAR',
    agua: 'AGUA',
    fuente: 'FUENTE',
    gastronomia: 'SABORES',
    pueblo: 'PUEBLO',
    ermita: 'ERMITA',
    iglesia: 'IGLESIA',
    torre: 'TORRE VIGÍA',
    faro: 'FARO',
    fauna: 'FAUNA',
    ruta: 'LUGAR DEL CAMINO'
  };

  function friendlyCategoryLabel(cat, name) {
    const k = String(cat || '').trim().toLowerCase();
    if (CATEGORY_LABELS[k]) return CATEGORY_LABELS[k];
    const n = String(name || '').toLowerCase();
    if (/mirador|atalaya|balc[oó]n/.test(n)) return 'MIRADOR';
    if (/torre|castillo|muralla|fortaleza/.test(n)) return 'PATRIMONIO';
    if (/ermita|iglesia|bas[ií]lica|capilla|convento/.test(n)) return 'HISTORIA';
    if (/playa|cala|acantilado|cabo|duna|marisma/.test(n)) return 'COSTA';
    if (/pinar|bosque|monte|dehesa|sendero/.test(n)) return 'NATURALEZA';
    if (/faro/.test(n)) return 'FARO';
    return 'LUGAR DESTACADO';
  }

  /** Strips markdown, URLs, coordinates, technical GPS units, filenames and app jargon. */
  function cleanDocumentaryText(raw, maxChars = 260) {
    let s = String(raw || '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/https?:\/\/\S+/gi, ' ')
      // Strip raw coordinates like 36.1234, -6.0123 FIRST (so dots don't split sentences)
      .replace(/[-+]?\d{1,3}\.\d{3,}\s*[,;\s]\s*[-+]?\d{1,3}\.\d{3,}/g, ' ')
      // Strip parenthetical numeric/unit chunks like "(+320 m)" or "(12,4 km)"
      .replace(/\(\s*[+−-]?\s*\d+(?:[.,]\d+)?\s*(?:km|m\.?s\.?n\.?m\.?|metros|mts?|min(?:utos?)?|ppm|kcal|º|°|m)(?:\s*[/·,-]\s*[+−-]?\s*\d+(?:[.,]\d+)?\s*(?:km|m|min|ppm|kcal)?)?\s*\)/gi, ' ')
      // Strip whole sentences referencing coordinates, geoData/GPS, or library/POI organization
      .replace(/[^.!?\n]*\b(?:coordenadas?|registrado\s+con|creado\s+con|geodata|ver\s+(?:el\s+)?poi|en\s+(?:la\s+)?biblioteca|archivo\s+gpx|datos\s+gps)\b[^.!?\n]*[.!?]?/gi, ' ')
      // Strip phrase fragments like "de 12.4 km", "a 4.2 km de la salida", "con 112 msnm"
      .replace(/\b(?:de|a|con|unos|unas|casi|desde|hasta)\s+[+−-]?\s*\d+(?:[.,]\d+)?\s*(?:km|m\.?s\.?n\.?m\.?|metros|mts?|min(?:utos?)?|ppm|kcal|º|°|m)\b(?:\s+de\s+la\s+salida)?/gi, ' ')
      .replace(/[+−-]?\s*\b\d+(?:[.,]\d+)?\s*(?:km|m\.?s\.?n\.?m\.?|metros|mts?|min(?:utos?)?|ppm|kcal|º|°|m)\b/gi, ' ')
      .replace(/\bD\s*[+-]\s*\d+(?:[.,]\d+)?\s*m?\b/gi, ' ')
      .replace(/\b(?:KM|Km|km)\s*\d+(?:[.,]\d+)?\b/g, ' ')
      // Strip camera filenames
      .replace(/\b(?:IMG|PXL|DSC|VID|PHOTO|FOTO)[_-]?\d[\w-]*(?:\.\w+)?\b/gi, ' ')
      // Strip remaining app / GIS organization terms
      .replace(/\b(?:geodata(?:\s*gps)?|gps|gpx|kmz|kml|pois?|waypoints?|tracks?|exifs?|biblioteca)\b/gi, ' ')
      .replace(/[#*_`>~|]+/g, ' ')
      .replace(/\(\s*[-,·\s/]*\)/g, ' ')
      .replace(/\s*[,;·–—-]\s*(?=[.,;]|$)/g, '')
      .replace(/\s+([.,;:])/g, '$1')
      .replace(/([.,;])\s*[.,;]+/g, '$1')
      .replace(/\s+/g, ' ')
      .replace(/^[\s.,;:–—-]+/, '')
      .trim();
    if (!s) return '';
    if (s.length > maxChars) {
      s = s.slice(0, maxChars - 1).replace(/\s+\S*$/, '').replace(/[,;·–—-]+$/, '') + '…';
    }
    return s;
  }

  function cleanPlaceTitle(raw, fallback = 'Rincón del camino') {
    const t = String(raw || '')
      .replace(/\.[a-z0-9]{3,4}$/i, '')
      .replace(/^(?:IMG|PXL|DSC|PHOTO|FOTO)[_-]?\d[\w-]*$/i, '')
      .replace(/\b(?:km\s*\d+(?:[.,]\d+)?)\b/gi, '')
      .replace(/[_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return t || fallback;
  }

  function normName(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function approxDistM(lat1, lon1, lat2, lon2) {
    const dLat = (Number(lat2) - Number(lat1)) * 111320;
    const dLon = (Number(lon2) - Number(lon1)) * 111320 * Math.cos((((Number(lat1) + Number(lat2)) * 0.5) * Math.PI) / 180);
    return Math.hypot(dLat, dLon);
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
        if (hitStop && Array.isArray(hitStop.photoSrcs) && hitStop.photoSrcs.length) {
          hitStop.photoSrcs.forEach((p) => out.push(p));
          continue;
        }
        const hitLib = (libraryPois || []).find((lp) => lp && normName(lp.name).includes(key));
        if (hitLib && global.RoutePdfEngine && global.RoutePdfEngine.collectUniquePhotos) {
          global.RoutePdfEngine.collectUniquePhotos(hitLib).forEach((p) => out.push(p));
        }
      } else {
        out.push(ref);
      }
    }
    return out;
  }

  /**
   * Filters the global device gallery index strictly to photos that belong to THIS route
   * (<= 150 m of track, or same date <= 500 m, or <= 120 m of a route POI when no track exists).
   * Never dumps unrelated photos from other cities/trips into the video.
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
    for (let i = 0; i < list.length && matched.length < 24; i++) {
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

  /**
   * Collects photo items with stable identity keys so (uri + thumbDataUrl) of the same
   * gallery photo never duplicate inside a slide or get dumped again at the end.
   */
  function collectPhotoEntries(routeSnap, stops, libraryPois, galleryPhotos, analyzed = null) {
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
    const addEntry = (candidates, caption, ownerKey, lat, lon, fromStopIdx = -1) => {
      const cleanCands = (candidates || []).map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean);
      const uniqueCands = cleanCands.filter((s) => !seenSrc.has(s));
      if (!uniqueCands.length) return;
      uniqueCands.forEach((s) => seenSrc.add(s));
      entries.push({
        key: ownerKey || uniqueCands[0],
        candidates: cleanCands, // keep fallbacks together
        caption: cleanPlaceTitle(caption, ''),
        lat: Number.isFinite(Number(lat)) ? Number(lat) : null,
        lon: Number.isFinite(Number(lon)) ? Number(lon) : null,
        fromStopIdx
      });
    };

    // 1. Photos from each stop (POIs + Library + own comments + attached gallery)
    (stops || []).forEach((st, idx) => {
      if (!st) return;
      const srcs = Array.isArray(st.photoSrcs) ? st.photoSrcs.filter(Boolean) : [];
      srcs.forEach((s, pi) => {
        const grouped = galCandidatesBySrc.get(String(s).trim());
        addEntry(grouped || [s], st.name || '', `stop_${idx}_${pi}`, st.lat, st.lon, idx);
      });
    });

    // 2. Photos from route-level comments (attached + inline + poi: refs)
    (Array.isArray(routeSnap.comments) ? routeSnap.comments : []).forEach((c, ci) => {
      if (!c) return;
      const att = collectPhotos(c);
      const inl = resolveInlinePhotosFromText(c.text, stops, libraryPois);
      [...att, ...inl].forEach((s, pi) => {
        const grouped = galCandidatesBySrc.get(String(s).trim());
        addEntry(grouped || [s], c.title || '', `cmt_${ci}_${pi}`, null, null, -1);
      });
    });

    // 3. Route decorativePhotos / own photos
    collectPhotos(routeSnap).forEach((s, pi) => {
      const grouped = galCandidatesBySrc.get(String(s).trim());
      addEntry(grouped || [s], routeSnap.name || '', `route_${pi}`, null, null, -1);
    });

    // 4. Geographically filtered gallery photos belonging to THIS route (never unrelated photos!)
    routeGallery.forEach((gp, gi) => {
      const cands = buildGalCands(gp);
      if (!cands.length) return;
      addEntry(cands, gp.placeName || gp.name || '', `gal_${gp.id || gi}`, gp.lat, gp.lon, -1);
    });

    return entries;
  }

  function collectAllUniqueSrcs(entries) {
    const out = new Set();
    (entries || []).forEach((e) => (e.candidates || []).forEach((s) => { if (s) out.add(s); }));
    return Array.from(out);
  }

  function pickLoadedEntrySrc(entry, imgMap) {
    if (!entry) return '';
    if (!imgMap) return entry.candidates[0] || '';
    for (const c of entry.candidates || []) {
      if (imgMap.has(c)) return c;
    }
    return '';
  }

  /** Numbered photo catalog F1..FN used by the AI Video/PPT Director prompt & script parser. */
  function collectPhotoCatalog(routeSnap, libraryPois = [], galleryPhotos = []) {
    const analyzed = routeSnap && (routeSnap.analyzed || (global.GPXEngine && Array.isArray(routeSnap.track) && routeSnap.track.length >= 2
      ? global.GPXEngine.analyzeTrack(routeSnap.track, routeSnap.activity || 'senderismo')
      : null));
    const stops = (global.RoutePdfEngine && typeof global.RoutePdfEngine.buildUnifiedGuideStops === 'function')
      ? global.RoutePdfEngine.buildUnifiedGuideStops(routeSnap || {}, analyzed, libraryPois, (routeSnap && routeSnap.comments) || [], galleryPhotos)
      : (Array.isArray(routeSnap && routeSnap.pois) ? routeSnap.pois : []);
    const entries = collectPhotoEntries(routeSnap || {}, stops, libraryPois, galleryPhotos, analyzed);
    return entries.map((p, idx) => ({
      id: `F${idx + 1}`,
      src: p.candidates[0] || '',
      candidates: p.candidates,
      caption: p.caption || `Escena ${idx + 1}`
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
        const kind = VALID_KINDS.includes(rawKind) ? rawKind : (idx === 0 ? 'route_intro' : (idx === parsed.slides.length - 1 ? 'outro' : 'stop'));
        const dur = Math.max(2, Math.min(45, Number(sl.durationSec || sl.duration || 6) || 6));
        const photos = Array.isArray(sl.photos)
          ? sl.photos.map((x) => String(x || '').trim().toUpperCase()).filter((x) => /^F\d+$/.test(x)).slice(0, 4)
          : [];
        return {
          kind,
          badge: cleanDocumentaryText(sl.badge || '', 40),
          title: cleanDocumentaryText(sl.title || `Escena ${idx + 1}`, 90) || `Escena ${idx + 1}`,
          subtitle: cleanDocumentaryText(sl.subtitle || '', 260),
          meta: cleanDocumentaryText(sl.meta || '', 80),
          photos,
          durationSec: dur,
          transition: normalizeTransition(sl.transition || defaultTrans, defaultTrans),
          narration: cleanDocumentaryText(sl.narration || sl.voiceover || sl.subtitle || sl.title || '', 500)
        };
      });

    if (!slides.length) return null;
    const totalDurationSec = Math.round(slides.reduce((acc, s) => acc + s.durationSec, 0));
    const speedRaw = Number(parsed.speechRate);
    return {
      title: cleanDocumentaryText(parsed.title || '', 120),
      voice: String(parsed.voice || parsed.voiceId || '').trim(),
      speechRate: Number.isFinite(speedRaw) ? Math.max(0.75, Math.min(1.30, speedRaw)) : null,
      transition: defaultTrans,
      totalDurationSec,
      slides
    };
  }

  /**
   * Builds video slide specs with ZERO GPS/technical data, placing each POI's real loaded
   * photos ON its own slide, showing the map ONLY on Slide 1, and avoiding dumping duplicates at the end.
   */
  function buildSlideSpecsData(routeSnap, opts = {}, libraryPois = [], galleryPhotos = [], imgMap = null) {
    const inc = opts.include || {};
    const incMap = inc.map !== false;
    const incTimeline = inc.timeline !== false;
    const incPois = inc.pois !== false;
    const incPhotos = inc.photos !== false;
    const incComments = inc.comments !== false;

    const detail = getDetailKey(opts.detail);
    const analyzed = routeSnap.analyzed || (global.GPXEngine && Array.isArray(routeSnap.track) && routeSnap.track.length >= 2
      ? global.GPXEngine.analyzeTrack(routeSnap.track, routeSnap.activity || 'senderismo')
      : null);
    const s = (analyzed && analyzed.stats) || {};
    const rawStops = (global.RoutePdfEngine && typeof global.RoutePdfEngine.buildUnifiedGuideStops === 'function')
      ? global.RoutePdfEngine.buildUnifiedGuideStops(routeSnap, analyzed, libraryPois, incComments ? (routeSnap.comments || []) : [], incPhotos ? galleryPhotos : [])
      : (Array.isArray(routeSnap.pois) ? routeSnap.pois : []);

    const photoEntries = incPhotos ? collectPhotoEntries(routeSnap, rawStops, libraryPois, galleryPhotos, analyzed) : [];

    // Resolve each entry to ONE actually-loaded src (when imgMap provided) and deduplicate identical src strings
    const resolvedPool = [];
    const seenResolvedSrc = new Set();
    photoEntries.forEach((entry) => {
      const src = pickLoadedEntrySrc(entry, imgMap);
      if (!src || seenResolvedSrc.has(src)) return;
      seenResolvedSrc.add(src);
      resolvedPool.push({ ...entry, src });
    });

    const routeTitle = cleanPlaceTitle(routeSnap.name, 'Recorrido');
    const routeZone = cleanDocumentaryText(routeSnap.placeInfo || routeSnap.zone || '', 80);
    const routeDesc = cleanDocumentaryText(routeSnap.description || '', detail === 'summary' ? 140 : 280);

    // Helper: get up to maxN photos belonging specifically to a stop (direct, inline, nearby <= 250 m, or name match)
    const getStopPhotos = (st, stopIdx, maxN = 4) => {
      if (!incPhotos || !resolvedPool.length) return [];
      const picked = [];
      const pickedSrc = new Set();
      const pushIf = (item) => {
        if (!item || pickedSrc.has(item.src) || picked.length >= maxN) return;
        pickedSrc.add(item.src);
        picked.push(item);
      };

      // 1) Direct stop photoSrcs
      const directSet = new Set(Array.isArray(st.photoSrcs) ? st.photoSrcs : []);
      resolvedPool.forEach((it) => {
        if (it.fromStopIdx === stopIdx || it.candidates.some((c) => directSet.has(c))) pushIf(it);
      });

      // 2) Nearby gallery photos within 250 m of this stop
      if (picked.length < maxN && Number.isFinite(Number(st.lat)) && Number.isFinite(Number(st.lon))) {
        resolvedPool.forEach((it) => {
          if (it.lat !== null && it.lon !== null && approxDistM(st.lat, st.lon, it.lat, it.lon) <= 250) {
            pushIf(it);
          }
        });
      }

      // 3) Name-matching photo captions (e.g. "Torre del Tajo")
      if (picked.length < maxN) {
        const sn = normName(st.name || '');
        if (sn.length >= 4) {
          resolvedPool.forEach((it) => {
            const cn = normName(it.caption || '');
            if (cn.length >= 4 && (cn.includes(sn) || sn.includes(cn))) pushIf(it);
          });
        }
      }
      return picked;
    };

    // --- AI-DIRECTED SCRIPT MODE ---
    if (opts.aiScript && Array.isArray(opts.aiScript.slides) && opts.aiScript.slides.length > 0) {
      const catalog = incPhotos ? collectPhotoCatalog(routeSnap, libraryPois, galleryPhotos) : [];
      const catById = new Map();
      catalog.forEach((c) => {
        let chosen = c.src;
        if (imgMap && Array.isArray(c.candidates)) {
          chosen = c.candidates.find((x) => imgMap.has(x)) || '';
        }
        if (chosen) catById.set(c.id, chosen);
      });

      const aiIndexItems = rawStops.slice(0, 8).map((st, idx) => {
        const sp = getStopPhotos(st, idx, 1);
        return {
          num: idx + 1,
          name: cleanPlaceTitle(st.name, `Lugar ${idx + 1}`),
          photoSrc: sp[0] ? sp[0].src : ''
        };
      });

      const aiSlides = opts.aiScript.slides.map((sl, idx) => {
        const mappedSrcs = (sl.photos || []).map((id) => catById.get(id)).filter(Boolean);
        return {
          kind: sl.kind || 'stop',
          badge: sl.badge || (sl.kind === 'route_intro' ? 'EL RECORRIDO' : (sl.kind === 'index' ? 'LUGARES DEL CAMINO' : (sl.kind === 'outro' ? 'HASTA PRONTO' : 'ESCENA'))),
          title: sl.title || routeTitle,
          subtitle: sl.subtitle || '',
          meta: sl.meta || (sl.kind === 'route_intro' ? routeZone : ''),
          indexItems: sl.kind === 'index' ? aiIndexItems : undefined,
          photoSrcs: mappedSrcs,
          photoSrc: mappedSrcs[0] || '',
          durationMs: Math.round(Math.max(2, Math.min(45, Number(sl.durationSec) || 6)) * 1000),
          transition: normalizeTransition(sl.transition || opts.aiScript.transition || 'fade'),
          narration: sl.narration || sl.subtitle || sl.title || ''
        };
      });

      return { slides: aiSlides, analyzed, stops: rawStops, stats: s, photoEntries, allPhotoPool: resolvedPool, isAiScript: true };
    }

    // --- STANDARD DOCUMENTARY MODE (ZERO GPS / ZERO NUMBERS / PHOTOS INSIDE EACH POI) ---
    const shownKeys = new Set();
    const shownSrcs = new Set();
    const markShown = (items) => {
      (items || []).forEach((it) => {
        if (!it) return;
        shownKeys.add(it.key);
        shownSrcs.add(it.src);
      });
    };

    let maxStopSlides = detail === 'summary' ? 4 : (detail === 'normal' ? 8 : 14);
    let maxCommentSlides = (!incComments || detail === 'summary') ? 0 : (detail === 'normal' ? 2 : 4);
    const subtitleMax = detail === 'summary' ? 140 : (detail === 'normal' ? 230 : 340);
    let narrationMax = detail === 'summary' ? 140 : (detail === 'normal' ? 280 : 500);
    let maxCollageSlides = detail === 'summary' ? 1 : (detail === 'normal' ? 2 : 4);

    let fixedSec = 0;
    if (!opts.aiScript && opts.autoDuration === false) {
      fixedSec = Math.max(MIN_DURATION_SEC, Math.min(MAX_DURATION_SEC, Number(opts.durationSec) || 60));
      if (fixedSec <= 40) {
        maxStopSlides = Math.min(maxStopSlides, 3);
        maxCommentSlides = 0;
        narrationMax = Math.min(narrationMax, 95);
        maxCollageSlides = 1;
      } else if (fixedSec <= 70) {
        maxStopSlides = Math.min(maxStopSlides, 5);
        maxCommentSlides = Math.min(maxCommentSlides, 1);
        narrationMax = Math.min(narrationMax, 145);
        maxCollageSlides = 1;
      }
    }

    // Precompute each stop's own photos
    const stopRecords = rawStops.map((st, idx) => ({
      stop: st,
      idx,
      name: cleanPlaceTitle(st.name, `Lugar ${idx + 1}`),
      ownPhotos: getStopPhotos(st, idx, 4)
    }));

    const stopsWithPhoto = stopRecords.filter((r) => r.ownPhotos.length > 0);
    const stopsNoPhoto = stopRecords.filter((r) => r.ownPhotos.length === 0);
    const orderedRecords = incPois
      ? [...stopsWithPhoto, ...stopsNoPhoto]
          .slice(0, maxStopSlides)
          .sort((a, b) => a.idx - b.idx)
      : [];

    const slides = [];

    // Slide 1: Route map ONCE at the beginning (clean map with NO stats ribbon)
    if (incMap) {
      const coverStrip = resolvedPool.slice(0, 3).map((p) => p.src);
      const placeListPreview = orderedRecords.slice(0, 4).map((r) => r.name).join(', ');
      const introNarration = routeDesc
        ? `${routeTitle}. ${routeDesc}`
        : (placeListPreview ? `${routeTitle}. Un recorrido para descubrir ${placeListPreview}.` : `${routeTitle}. Un paseo lleno de paisajes y rincones con encanto.`);
      slides.push({
        kind: 'route_intro',
        badge: routeZone ? routeZone.toUpperCase() : 'EL RECORRIDO',
        title: routeTitle,
        subtitle: routeDesc || (placeListPreview ? `Un camino para descubrir ${placeListPreview}.` : 'Paisajes, historia y rincones que merece la pena conocer.'),
        meta: routeZone,
        photoSrcs: coverStrip,
        photoSrc: coverStrip[0] || '',
        transition: 'fade',
        narration: cleanDocumentaryText(introNarration, narrationMax)
      });
    }

    // Slide 2: Clean places index (NO km column, NO elevation numbers, NO app jargon)
    const skipShortIndex = fixedSec > 0 && fixedSec <= 40 && orderedRecords.length <= 3;
    if (incTimeline && orderedRecords.length > 0 && !skipShortIndex) {
      const indexItems = orderedRecords.slice(0, 8).map((r, i) => ({
        num: i + 1,
        name: r.name,
        photoSrc: r.ownPhotos[0] ? r.ownPhotos[0].src : ''
      }));
      const indexHeaderPhotos = resolvedPool.slice(0, 4).map((p) => p.src);
      const namesSpoken = indexItems.slice(0, 5).map((it) => it.name).join(', ');
      slides.push({
        kind: 'index',
        badge: 'LUGARES DEL CAMINO',
        title: 'Qué veremos en la ruta',
        subtitle: '',
        meta: routeZone,
        indexItems,
        photoSrcs: indexHeaderPhotos,
        photoSrc: indexHeaderPhotos[0] || '',
        transition: 'slide_left',
        narration: cleanDocumentaryText(`Durante el camino pasaremos por lugares como ${namesSpoken}.`, 240)
      });
    }

    // Slides 3..K: Stops WITH THEIR OWN PHOTOS directly on their slide!
    orderedRecords.forEach((rec, i) => {
      const st = rec.stop;
      const catBadge = friendlyCategoryLabel(st.category, rec.name);
      const rawDesc = st.description || (incComments && st.comments && st.comments[0] && st.comments[0].text) || '';
      const cleanDesc = cleanDocumentaryText(rawDesc, subtitleMax);

      // Use stop's OWN photos first; if none, pick an UNUSED photo from pool (NEVER repeat the route map!)
      let slidePhotos = rec.ownPhotos;
      if (!slidePhotos.length && incPhotos) {
        const spare = resolvedPool.find((p) => !shownSrcs.has(p.src));
        if (spare) slidePhotos = [spare];
      }
      markShown(slidePhotos);

      const spoken = cleanDesc
        ? `${rec.name}. ${cleanDocumentaryText(rawDesc, narrationMax)}`
        : `${rec.name}, uno de los rincones que encontramos a lo largo del recorrido.`;

      slides.push({
        kind: 'stop',
        badge: catBadge,
        title: rec.name,
        subtitle: cleanDesc || 'Un rincón destacado del recorrido.',
        meta: '',
        photoSrcs: slidePhotos.map((p) => p.src),
        photoSrc: slidePhotos[0] ? slidePhotos[0].src : '',
        transition: i % 2 === 0 ? 'fade' : 'zoom',
        narration: cleanDocumentaryText(spoken, narrationMax)
      });
    });

    // Comments / Travel story slides (using their own photos if available)
    if (maxCommentSlides > 0 && Array.isArray(routeSnap.comments)) {
      const collectPhotos = (global.RoutePdfEngine && global.RoutePdfEngine.collectUniquePhotos)
        ? global.RoutePdfEngine.collectUniquePhotos
        : ((o) => (o && o.photo ? [o.photo] : []));
      const validComments = routeSnap.comments.filter((c) => c && cleanDocumentaryText(c.text, 200).length > 10).slice(0, maxCommentSlides);
      validComments.forEach((c, idx) => {
        const cRaw = [...collectPhotos(c), ...resolveInlinePhotosFromText(c.text, rawStops, libraryPois)];
        const cItems = resolvedPool.filter((it) => it.candidates.some((cand) => cRaw.includes(cand))).slice(0, 3);
        let finalItems = cItems;
        if (!finalItems.length && incPhotos) {
          const unused = resolvedPool.filter((p) => !shownSrcs.has(p.src)).slice(0, 2);
          finalItems = unused;
        }
        markShown(finalItems);
        const cleanCmt = cleanDocumentaryText(c.text, subtitleMax);
        slides.push({
          kind: 'comment',
          badge: 'IMPRESIONES',
          title: cleanPlaceTitle(c.title, idx === 0 ? 'Vivencias del camino' : 'Notas del paseo'),
          subtitle: cleanCmt,
          meta: '',
          photoSrcs: finalItems.map((p) => p.src),
          photoSrc: finalItems[0] ? finalItems[0].src : '',
          transition: 'fade',
          narration: cleanDocumentaryText(c.text, narrationMax)
        });
      });
    }

    // Extra gallery slide(s) ONLY for genuinely UNSHOWN photos (never duplicate already-shown POI photos!)
    if (incPhotos) {
      const unshown = resolvedPool.filter((p) => !shownSrcs.has(p.src) && !shownKeys.has(p.key));
      let cIdx = 0;
      for (let p = 0; p < unshown.length && cIdx < maxCollageSlides; p += 4) {
        const batch = unshown.slice(p, p + 4);
        if (!batch.length) break;
        cIdx++;
        markShown(batch);
        const caps = Array.from(new Set(batch.map((b) => b.caption).filter(Boolean))).slice(0, 3).join(', ');
        slides.push({
          kind: 'collage',
          badge: 'OTROS RINCONES',
          title: cIdx === 1 ? 'Más estampas del camino' : 'Estampas del camino',
          subtitle: caps,
          meta: '',
          photoSrcs: batch.map((b) => b.src),
          photoSrc: batch[0].src,
          transition: 'slide_left',
          narration: caps
            ? `Otras imágenes que nos regala este recorrido: ${caps}.`
            : 'Otras estampas inolvidables del camino.'
        });
      }
    }

    // Closing slide (clean documentary outro, ZERO geoData/GPS/counts)
    const outroPhotos = resolvedPool.slice(0, 4).map((p) => p.src);
    slides.push({
      kind: 'outro',
      badge: 'HASTA PRONTO',
      title: routeTitle,
      subtitle: routeZone ? `${routeZone}. Un lugar para disfrutar y volver.` : 'Un recorrido para disfrutar y recordar.',
      meta: '',
      photoSrcs: outroPhotos,
      photoSrc: outroPhotos[0] || '',
      transition: 'fade',
      narration: cleanDocumentaryText(`Así termina nuestro paseo por ${routeTitle}. Un lugar para disfrutar con calma y recordar.`, 220)
    });

    return { slides, analyzed, stops: rawStops, stats: s, photoEntries, allPhotoPool: resolvedPool, isAiScript: false };
  }

  function estimateVideo(routeSnap, opts = {}) {
    const quality = opts.quality === 'hd' ? 'hd' : 'whatsapp';
    const autoDuration = opts.autoDuration !== false;
    const speechRate = Math.max(0.75, Math.min(1.30, Number(opts.speechRate) || 0.95));
    const width = quality === 'hd' ? 1080 : 720;
    const height = quality === 'hd' ? 1920 : 1280;
    const fps = quality === 'hd' ? 24 : 15;
    const { slides, allPhotoPool, isAiScript } = buildSlideSpecsData(routeSnap || {}, opts, opts.libraryPois || [], opts.galleryPhotos || [], null);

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

  function drawPhotoStage(ctx, imgs, x, y, w, h, sc) {
    const gap = Math.round(10 * sc);
    const rad = Math.round(18 * sc);
    const valid = (imgs || []).filter((im) => im && im.width && im.height).slice(0, 4);

    if (valid.length === 1) {
      drawImageCover(ctx, valid[0], x, y, w, h, rad);
      return true;
    }
    if (valid.length === 2) {
      const topH = Math.round((h - gap) * 0.54);
      const botH = h - gap - topH;
      drawImageCover(ctx, valid[0], x, y, w, topH, rad);
      drawImageCover(ctx, valid[1], x, y + topH + gap, w, botH, rad);
      return true;
    }
    if (valid.length === 3) {
      const topH = Math.round((h - gap) * 0.56);
      const botH = h - gap - topH;
      const halfW = Math.round((w - gap) / 2);
      drawImageCover(ctx, valid[0], x, y, w, topH, rad);
      drawImageCover(ctx, valid[1], x, y + topH + gap, halfW, botH, rad);
      drawImageCover(ctx, valid[2], x + halfW + gap, y + topH + gap, w - halfW - gap, botH, rad);
      return true;
    }
    if (valid.length >= 4) {
      const halfW = Math.round((w - gap) / 2);
      const halfH = Math.round((h - gap) / 2);
      drawImageCover(ctx, valid[0], x, y, halfW, halfH, rad);
      drawImageCover(ctx, valid[1], x + halfW + gap, y, w - halfW - gap, halfH, rad);
      drawImageCover(ctx, valid[2], x, y + halfH + gap, halfW, h - halfH - gap, rad);
      drawImageCover(ctx, valid[3], x + halfW + gap, y + halfH + gap, w - halfW - gap, h - halfH - gap, rad);
      return true;
    }
    return false;
  }

  function drawEditorialCard(ctx, slide, padX, topY, contentW, botLimit, sc) {
    const cardH = Math.min(Math.round(680 * sc), botLimit - topY - Math.round(60 * sc));
    const cy = topY + Math.round((botLimit - topY - cardH) * 0.42);
    const pg = ctx.createLinearGradient(padX, cy, padX + contentW, cy + cardH);
    pg.addColorStop(0, 'rgba(19, 78, 74, 0.52)');
    pg.addColorStop(1, 'rgba(15, 23, 42, 0.72)');
    drawRoundedClip(ctx, padX, cy, contentW, cardH, 26 * sc);
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.35)';
    ctx.lineWidth = 2 * sc;
    ctx.stroke();

    // Accent bar
    drawRoundedClip(ctx, padX + contentW / 2 - 48 * sc, cy + 56 * sc, 96 * sc, 6 * sc, 3 * sc);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();

    let ty = cy + 96 * sc;
    ctx.fillStyle = '#f8fafc';
    ctx.font = `800 ${Math.round(48 * sc)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    wrapCanvasLines(ctx, slide.title || '', contentW - 64 * sc, 3).forEach((ln) => {
      ctx.fillText(ln, padX + contentW / 2, ty);
      ty += Math.round(58 * sc);
    });

    if (slide.subtitle) {
      ty += Math.round(24 * sc);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = `500 ${Math.round(30 * sc)}px "Plus Jakarta Sans", sans-serif`;
      wrapCanvasLines(ctx, slide.subtitle, contentW - 76 * sc, 7).forEach((ln) => {
        if (ty + 36 * sc <= cy + cardH - 36 * sc) {
          ctx.fillText(ln, padX + contentW / 2, ty);
          ty += Math.round(42 * sc);
        }
      });
    }
  }

  async function renderSlideToCanvas(slide, width, height, idx, total, imgsOrOne, mapCanvas) {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');
    const sc = width / 720;
    const imgs = Array.isArray(imgsOrOne)
      ? imgsOrOne.filter((im) => im && im.width && im.height)
      : (imgsOrOne && imgsOrOne.width ? [imgsOrOne] : []);

    // Rich dark documentary gradient background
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

    // Clean editorial badge pill (NO technical counters or GPS labels)
    ctx.font = `bold ${Math.round(21 * sc)}px "Plus Jakarta Sans", sans-serif`;
    const badgeTxt = String(slide.badge || 'RECORRIDO').toUpperCase();
    const bw = Math.min(contentW, ctx.measureText(badgeTxt).width + 38 * sc);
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

    const topY = Math.round(108 * sc);
    const botLimit = height - Math.round(62 * sc);

    // --- LAYOUT 1: ROUTE INTRO (Map ONLY here! NO KPI numbers, NO elevation profile) ---
    if (slide.kind === 'route_intro') {
      const mapH = Math.round(680 * sc);
      if (mapCanvas && mapCanvas.width && mapCanvas.height) {
        drawImageCover(ctx, mapCanvas, padX, topY, contentW, mapH, 22 * sc);
      } else if (imgs.length) {
        drawPhotoStage(ctx, imgs, padX, topY, contentW, mapH, sc);
      } else {
        drawEditorialCard(ctx, slide, padX, topY, contentW, botLimit, sc);
        // Progress bar
        const barY = height - Math.round(42 * sc);
        drawRoundedClip(ctx, padX, barY, contentW, 7 * sc, 4 * sc);
        ctx.fillStyle = 'rgba(148,163,184,0.24)'; ctx.fill();
        drawRoundedClip(ctx, padX, barY, Math.max(20 * sc, contentW * ((idx + 1) / Math.max(1, total))), 7 * sc, 4 * sc);
        ctx.fillStyle = '#14b8a6'; ctx.fill();
        return c;
      }

      if (imgs.length > 0 && mapCanvas) {
        const thN = Math.min(3, imgs.length);
        const thW = Math.round(124 * sc);
        const thH = Math.round(92 * sc);
        const thGap = Math.round(10 * sc);
        const sx0 = padX + 16 * sc;
        const sy0 = topY + mapH - thH - 16 * sc;
        for (let i = 0; i < thN; i++) {
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.6)';
          ctx.shadowBlur = 12 * sc;
          drawImageCover(ctx, imgs[i], sx0 + i * (thW + thGap), sy0, thW, thH, 12 * sc);
          ctx.restore();
        }
      }

      let ty = topY + mapH + Math.round(32 * sc);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `800 ${Math.round(46 * sc)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      wrapCanvasLines(ctx, slide.title || '', contentW, 2).forEach((ln) => {
        ctx.fillText(ln, padX, ty);
        ty += Math.round(54 * sc);
      });
      if (slide.meta) {
        ctx.fillStyle = '#fbbf24';
        ctx.font = `700 ${Math.round(23 * sc)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(String(slide.meta), padX, ty + 4 * sc, contentW);
        ty += Math.round(40 * sc);
      } else {
        ty += Math.round(12 * sc);
      }
      if (slide.subtitle && ty < botLimit - 24 * sc) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = `500 ${Math.round(27 * sc)}px "Plus Jakarta Sans", sans-serif`;
        wrapCanvasLines(ctx, slide.subtitle, contentW, 4).forEach((ln) => {
          if (ty + 34 * sc <= botLimit) {
            ctx.fillText(ln, padX, ty);
            ty += Math.round(36 * sc);
          }
        });
      }
    }

    // --- LAYOUT 2: CLEAN PLACES INDEX (NO km column, NO elevation chart) ---
    else if (slide.kind === 'index') {
      const topStripH = imgs.length ? Math.round(220 * sc) : 0;
      if (imgs.length > 0) {
        const n = Math.min(4, imgs.length);
        const gap = Math.round(8 * sc);
        const tw = Math.round((contentW - gap * (n - 1)) / n);
        for (let i = 0; i < n; i++) {
          drawImageCover(ctx, imgs[i], padX + i * (tw + gap), topY, tw, topStripH, 14 * sc);
        }
      }
      let ty = topY + (topStripH ? topStripH + Math.round(32 * sc) : Math.round(14 * sc));
      ctx.fillStyle = '#f8fafc';
      ctx.font = `800 ${Math.round(40 * sc)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(slide.title || 'Qué veremos en la ruta', padX, ty);
      ty += Math.round(58 * sc);

      const items = Array.isArray(slide.indexItems) ? slide.indexItems : [];
      const availH = Math.max(120 * sc, botLimit - ty - 16 * sc);
      if (items.length > 0) {
        const rowGap = Math.round(12 * sc);
        const rowH = Math.min(Math.round(104 * sc), Math.floor((availH - rowGap * (items.length - 1)) / items.length));
        items.forEach((it, idx2) => {
          const ry = ty + idx2 * (rowH + rowGap);
          drawRoundedClip(ctx, padX, ry, contentW, rowH, 16 * sc);
          ctx.fillStyle = 'rgba(255,255,255,0.07)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(94, 234, 212, 0.25)';
          ctx.lineWidth = 1.5 * sc;
          ctx.stroke();

          const nbW = Math.round(46 * sc);
          drawRoundedClip(ctx, padX + 12 * sc, ry + (rowH - nbW) / 2, nbW, nbW, nbW / 2);
          ctx.fillStyle = '#0d9488';
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = `800 ${Math.round(21 * sc)}px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(it.num), padX + 12 * sc + nbW / 2, ry + rowH / 2 + 1 * sc);

          let textX = padX + nbW + 28 * sc;
          if (it.imgObj && it.imgObj.width) {
            const thS = Math.min(rowH - 14 * sc, Math.round(76 * sc));
            drawImageCover(ctx, it.imgObj, textX, ry + (rowH - thS) / 2, thS, thS, 10 * sc);
            textX += thS + 16 * sc;
          }

          ctx.fillStyle = '#f8fafc';
          ctx.font = `700 ${Math.round(Math.min(28, Math.max(20, rowH * 0.34)) * sc)}px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          const maxNameW = Math.max(100, width - padX - 20 * sc - textX);
          const nameLine = wrapCanvasLines(ctx, it.name, maxNameW, 1)[0] || it.name;
          ctx.fillText(nameLine, textX, ry + rowH / 2);
        });
      }
    }

    // --- LAYOUT 3: COLLAGE / OUTRO ---
    else if (slide.kind === 'collage' || slide.kind === 'outro') {
      if (imgs.length > 0) {
        const mediaH = slide.kind === 'collage' ? Math.round(880 * sc) : Math.round(800 * sc);
        drawPhotoStage(ctx, imgs, padX, topY, contentW, mediaH, sc);

        let ty = topY + mediaH + Math.round(28 * sc);
        ctx.fillStyle = '#f8fafc';
        ctx.font = `800 ${Math.round(42 * sc)}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        wrapCanvasLines(ctx, slide.title || '', contentW, 2).forEach((ln) => {
          ctx.fillText(ln, padX, ty);
          ty += Math.round(50 * sc);
        });
        if (slide.subtitle && ty < botLimit - 24 * sc) {
          ctx.fillStyle = '#cbd5e1';
          ctx.font = `500 ${Math.round(26 * sc)}px "Plus Jakarta Sans", sans-serif`;
          wrapCanvasLines(ctx, slide.subtitle, contentW, 2).forEach((ln) => {
            if (ty + 32 * sc <= botLimit) {
              ctx.fillText(ln, padX, ty);
              ty += Math.round(34 * sc);
            }
          });
        }
      } else {
        drawEditorialCard(ctx, slide, padX, topY, contentW, botLimit, sc);
      }
    }

    // --- LAYOUT 4: STOP & COMMENT (Photos ONLY — NEVER repeat the route map!) ---
    else {
      if (imgs.length > 0) {
        ctx.font = `800 ${Math.round(42 * sc)}px "Plus Jakarta Sans", sans-serif`;
        const titleLines = wrapCanvasLines(ctx, slide.title || '', contentW, 2);
        ctx.font = `500 ${Math.round(27 * sc)}px "Plus Jakarta Sans", sans-serif`;
        const subLines = slide.subtitle ? wrapCanvasLines(ctx, slide.subtitle, contentW, 6) : [];
        const textBlockH = Math.round((titleLines.length * 50 + subLines.length * 36 + 44) * sc);
        const minMediaH = Math.round(560 * sc);
        const maxMediaH = Math.round(880 * sc);
        const mediaH = Math.max(minMediaH, Math.min(maxMediaH, (botLimit - topY) - textBlockH));

        drawPhotoStage(ctx, imgs, padX, topY, contentW, mediaH, sc);

        let ty = topY + mediaH + Math.round(28 * sc);
        ctx.fillStyle = '#f8fafc';
        ctx.font = `800 ${Math.round(42 * sc)}px "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        titleLines.forEach((ln) => {
          ctx.fillText(ln, padX, ty);
          ty += Math.round(50 * sc);
        });
        ty += Math.round(8 * sc);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = `500 ${Math.round(27 * sc)}px "Plus Jakarta Sans", sans-serif`;
        subLines.forEach((ln) => {
          if (ty + 32 * sc <= botLimit) {
            ctx.fillText(ln, padX, ty);
            ty += Math.round(36 * sc);
          }
        });
      } else {
        drawEditorialCard(ctx, slide, padX, topY, contentW, botLimit, sc);
      }
    }

    // Minimal clean progress bar ONLY (NO "GEODATA GPS · DIARIO EN VÍDEO")
    const barY = height - Math.round(42 * sc);
    drawRoundedClip(ctx, padX, barY, contentW, 7 * sc, 4 * sc);
    ctx.fillStyle = 'rgba(148,163,184,0.24)';
    ctx.fill();
    const fillW = Math.max(20 * sc, contentW * ((idx + 1) / Math.max(1, total)));
    drawRoundedClip(ctx, padX, barY, fillW, 7 * sc, 4 * sc);
    ctx.fillStyle = '#14b8a6';
    ctx.fill();
    return c;
  }

  async function buildMapSlideCanvas(routeSnap, analyzed, stops, mapLayer, width, height) {
    const mc = document.createElement('canvas');
    mc.width = Math.round(width * 0.92);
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
          { mapLayer: mapLayer || 'osm', dirPoints: routeSnap.dirPoints || [], hideStatsPill: true }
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
    const libPois = opts.libraryPois || [];
    const galPhotos = opts.galleryPhotos || [];
    const inc = opts.include || {};

    // STEP 1: Preload ALL candidate photos FIRST so each POI slide gets its real loaded photo!
    const preAnalyzed = routeSnap.analyzed || (global.GPXEngine && Array.isArray(routeSnap.track) && routeSnap.track.length >= 2
      ? global.GPXEngine.analyzeTrack(routeSnap.track, routeSnap.activity || 'senderismo')
      : null);
    const preStops = (global.RoutePdfEngine && typeof global.RoutePdfEngine.buildUnifiedGuideStops === 'function')
      ? global.RoutePdfEngine.buildUnifiedGuideStops(routeSnap, preAnalyzed, libPois, inc.comments !== false ? (routeSnap.comments || []) : [], inc.photos !== false ? galPhotos : [])
      : (Array.isArray(routeSnap.pois) ? routeSnap.pois : []);
    const allEntries = inc.photos !== false ? collectPhotoEntries(routeSnap, preStops, libPois, galPhotos, preAnalyzed) : [];
    const allSrcs = collectAllUniqueSrcs(allEntries);

    const loadImg = (global.RoutePdfEngine && global.RoutePdfEngine.loadCorsSafeImage)
      ? global.RoutePdfEngine.loadCorsSafeImage
      : (async () => null);
    const imgMap = new Map();
    if (allSrcs.length) {
      onProgress(5, `Cargando fotografías (${allSrcs.length})...`);
      await Promise.all(
        allSrcs.map(async (src) => {
          const im = await loadImg(src, est.width, Math.round(est.height * 0.65), 0.88);
          if (im) imgMap.set(src, im);
        })
      );
    }

    // STEP 2: Build slides USING imgMap so every POI picks its loaded photo (zero false fallbacks!)
    const { slides, analyzed, stops, isAiScript } = buildSlideSpecsData(routeSnap, opts, libPois, galPhotos, imgMap);

    onProgress(18, 'Preparando mapa de portada...');
    const mapCanvas = inc.map !== false ? await buildMapSlideCanvas(routeSnap, analyzed, stops, opts.mapLayer, est.width, est.height) : null;

    const renderedCanvases = [];
    for (let i = 0; i < slides.length; i++) {
      onProgress(22 + Math.round((i / Math.max(1, slides.length)) * 18), `Renderizando escena ${i + 1}/${slides.length}...`);
      const sl = slides[i];
      if (sl.kind === 'index' && Array.isArray(sl.indexItems)) {
        sl.indexItems.forEach((it) => { it.imgObj = it.photoSrc ? imgMap.get(it.photoSrc) || null : null; });
      }
      const srcs = Array.isArray(sl.photoSrcs) && sl.photoSrcs.length
        ? sl.photoSrcs
        : (sl.photoSrc ? [sl.photoSrc] : []);
      const imgs = srcs.map((s) => imgMap.get(s)).filter(Boolean);
      const cv = await renderSlideToCanvas(sl, est.width, est.height, i, slides.length, imgs, mapCanvas);
      renderedCanvases.push({ slide: sl, canvas: cv });
    }

    const baseName = String(opts.filename || `${(routeSnap.name || 'ruta').toLowerCase().replace(/[^a-z0-9]+/gi, '-')}-video`);
    const targetDurMs = est.durationSec * 1000;
    const defaultPerSlideMs = Math.max(3000, Math.round(targetDurMs / Math.max(1, renderedCanvases.length)));
    const voiceId = String(opts.voiceId || (opts.voiceMode === 'none' ? 'none' : (opts.voiceMode === 'offline' ? 'android:auto' : 'edge:es-ES-AlvaroNeural')));
    const speechRate = Math.max(0.75, Math.min(1.30, Number(opts.speechRate) || 0.95));

    if (bridge) {
      const jobId = `dv_${Date.now()}`;
      if (!bridge.beginDiaryVideoJob(jobId)) {
        throw new Error('No se pudo preparar la carpeta temporal de vídeo.');
      }
      const hasV2 = typeof bridge.addDiaryVideoSlideV2 === 'function';
      for (let i = 0; i < renderedCanvases.length; i++) {
        onProgress(40 + Math.round((i / Math.max(1, renderedCanvases.length)) * 10), `Enviando escena ${i + 1}/${renderedCanvases.length}...`);
        const sl = renderedCanvases[i].slide;
        const jpgUrl = renderedCanvases[i].canvas.toDataURL('image/jpeg', 0.88);
        const slideDurMs = isAiScript && Number.isFinite(sl.durationMs) ? sl.durationMs : defaultPerSlideMs;
        const slideTrans = normalizeTransition(sl.transition || 'fade');
        const ok = hasV2
          ? bridge.addDiaryVideoSlideV2(jobId, i, jpgUrl, slideDurMs, sl.narration || '', slideTrans)
          : bridge.addDiaryVideoSlide(jobId, i, jpgUrl, slideDurMs, sl.narration || '');
        if (!ok) throw new Error(`Error preparando escena ${i + 1}.`);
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

    // Web / Playwright fallback via Canvas + MediaRecorder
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
      onProgress(52 + Math.round((i / Math.max(1, renderedCanvases.length)) * 44), `Grabando escena ${i + 1}/${renderedCanvases.length}...`);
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
    cleanDocumentaryText,
    renderSlideToCanvas,
    generateDiaryVideo
  };
})(window);
