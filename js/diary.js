/* ==========================================================================
   geoData GPS — Módulo de Diario de Ruta, Calendario Diario, Diario de Viaje
   y Generador de Vídeo Vertical 9:16 (v2.4.0 — Fase 1 ajustada + Fase 2)
   ========================================================================== */
(function (global) {
  'use strict';

  const MAX_TRAVEL_ITEMS = 10;
  const DAY_COLORS = ['#0d9488', '#e11d48', '#2563eb', '#d97706', '#7c3aed', '#16a34a'];
  const MONTH_NAMES = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];
  const WEEK_DAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  const DETAIL_LABELS = ['Resumen', 'Normal', 'Verbose'];

  let ctx = null;
  let diaryLayerGroup = null;
  let modalState = {
    routeId: null,
    execId: null,
    activeMode: 'pdf',
    lastKind: 'pdf', // 'pdf' | 'video'
    lastBlob: null,
    lastFilename: '',
    lastMimeType: 'application/pdf',
    lastNativeUri: '',
    lastDisplayPath: '',
    musicUri: '',
    musicName: '',
    generating: false
  };
  let travelLastBlob = null;
  let travelLastFilename = '';
  let travelAiParsed = null;
  let nativeArtifactsCache = { loaded: false, rootLabel: '', folders: [] };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/'/g, '&#39;');
  }

  function slugify(str) {
    return String(str || 'ruta')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 44) || 'ruta';
  }

  function formatDateKey(d) {
    const dt = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(dt.getTime())) return '';
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  function getTodayKey() {
    if (ctx && typeof ctx.getLocalDateKey === 'function') return ctx.getLocalDateKey();
    return formatDateKey(new Date());
  }

  function shiftDateKey(dateKey, delta) {
    if (ctx && typeof ctx.shiftLocalDateKey === 'function') {
      return ctx.shiftLocalDateKey(dateKey, delta);
    }
    const parts = String(dateKey || getTodayKey()).split('-').map(Number);
    const dt = new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1);
    if (delta.months) dt.setMonth(dt.getMonth() + delta.months);
    if (delta.days) dt.setDate(dt.getDate() + delta.days);
    return formatDateKey(dt);
  }

  function makeTravelItemKey(dateKey, routeId, execId) {
    return `${dateKey}|${routeId}|${execId || ''}`;
  }

  function ensureDiaryState() {
    if (!ctx) return { selectedDate: getTodayKey(), calendarMonth: getTodayKey().slice(0, 7), calendarCollapsed: false, travelItems: [], travelInstructions: '', travelAiRaw: '' };
    const st = ctx.getState();
    if (!st.diaryUi || typeof st.diaryUi !== 'object') {
      st.diaryUi = {
        selectedDate: getTodayKey(),
        calendarMonth: getTodayKey().slice(0, 7),
        calendarCollapsed: false,
        travelItems: [],
        travelInstructions: '',
        travelAiRaw: '',
        showDetail: false
      };
    }
    if (!Array.isArray(st.diaryUi.travelItems)) {
      st.diaryUi.travelItems = [];
      // Migrate legacy day-level travelDays if present
      if (Array.isArray(st.diaryUi.travelDays) && st.diaryUi.travelDays.length > 0) {
        const byDate = collectDiaryEntriesByDate();
        st.diaryUi.travelDays.forEach((dk) => {
          (byDate.get(dk) || []).forEach((ent) => {
            if (st.diaryUi.travelItems.length >= MAX_TRAVEL_ITEMS) return;
            const key = makeTravelItemKey(dk, ent.route.id, ent.exec ? ent.exec.id : '');
            if (!st.diaryUi.travelItems.some((x) => x.key === key)) {
              st.diaryUi.travelItems.push({
                key,
                dateKey: dk,
                routeId: ent.route.id,
                execId: ent.exec ? ent.exec.id : '',
                label: (ent.exec && ent.exec.name) || ent.route.name || 'Ruta'
              });
            }
          });
        });
        delete st.diaryUi.travelDays;
      }
    }
    if (!st.diaryUi.selectedDate) st.diaryUi.selectedDate = getTodayKey();
    if (!st.diaryUi.calendarMonth) st.diaryUi.calendarMonth = st.diaryUi.selectedDate.slice(0, 7);
    if (!st.diaryIndex || typeof st.diaryIndex !== 'object') st.diaryIndex = {};
    return st.diaryUi;
  }

  function getDiaryIndex() {
    const st = ctx && ctx.getState();
    if (!st) return {};
    if (!st.diaryIndex || typeof st.diaryIndex !== 'object') st.diaryIndex = {};
    return st.diaryIndex;
  }

  function extractFirstTsDate(track) {
    if (!Array.isArray(track)) return '';
    for (let i = 0; i < Math.min(track.length, 40); i++) {
      const p = track[i];
      const raw = p && (p.time || p.ts || p.timestamp);
      if (raw) {
        const k = formatDateKey(raw);
        if (k) return k;
      }
    }
    return '';
  }

  function extractFirstPhotoDate(route) {
    if (!route) return '';
    const sources = [];
    if (Array.isArray(route.pois)) sources.push(...route.pois);
    if (Array.isArray(route.comments)) sources.push(...route.comments);
    for (const item of sources) {
      if (!item) continue;
      if (item.exif && (item.exif.dateTimeOriginal || item.exif.dateMs)) {
        const k = formatDateKey(item.exif.dateMs || String(item.exif.dateTimeOriginal).replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'));
        if (k) return k;
      }
      if (item.date && /^\d{4}-\d{2}-\d{2}/.test(String(item.date))) {
        return String(item.date).slice(0, 10);
      }
    }
    return '';
  }

  function getRouteDiaryDateKey(route, exec = null) {
    if (exec) {
      const d = formatDateKey(exec.date || exec.recordedAt || '');
      if (d) return d;
      const td = extractFirstTsDate(exec.track);
      if (td) return td;
    }
    if (!route) return getTodayKey();
    if (route.diaryDate && /^\d{4}-\d{2}-\d{2}$/.test(String(route.diaryDate))) return String(route.diaryDate);
    const candidates = [
      route.recordedAt ? formatDateKey(route.recordedAt) : '',
      extractFirstTsDate(route.track),
      extractFirstPhotoDate(route),
      route.createdAt ? formatDateKey(route.createdAt) : ''
    ].filter(Boolean);
    return candidates[0] || getTodayKey();
  }

  function getRouteDiarySubdir(route, exec = null) {
    if (exec && exec.diaryFolder) return String(exec.diaryFolder);
    if (!exec && route && route.diaryFolder) return String(route.diaryFolder);
    const dk = getRouteDiaryDateKey(route, exec);
    const nm = (exec && exec.name) || (route && route.name) || 'ruta';
    return `${dk}_${slugify(nm)}`;
  }

  function getNativeBridge() {
    return (ctx && typeof ctx.getNativeBridge === 'function') ? ctx.getNativeBridge() : null;
  }

  async function resolveGalleryPhotosForExport() {
    if (ctx && typeof ctx.getGalleryPhotosForExport === 'function') {
      try {
        const arr = await ctx.getGalleryPhotosForExport();
        return Array.isArray(arr) ? arr : [];
      } catch (_) {}
    }
    const st = ctx && ctx.getState();
    return (st && Array.isArray(st.photoGalleryCache)) ? st.photoGalleryCache : [];
  }

  function getDiaryStorageConfig() {
    const bridge = getNativeBridge();
    if (bridge && typeof bridge.getDiaryStorageConfig === 'function') {
      try {
        const raw = bridge.getDiaryStorageConfig();
        if (raw) return JSON.parse(raw);
      } catch (_) {}
    }
    const st = ctx && ctx.getState();
    const ms = (st && st.mapSettings) || {};
    const customPath = String(ms.diaryDirPath || '').trim();
    const syncPath = (global.GeoDataDriveSync && typeof global.GeoDataDriveSync.getSyncDirPath === 'function')
      ? String(global.GeoDataDriveSync.getSyncDirPath() || '').trim()
      : '/DriveSyncFiles/Geodata';
    return {
      diaryDirPath: customPath,
      hasDiaryTree: false,
      diaryFolderName: '',
      syncDirPath: syncPath,
      hasSyncTree: false,
      hasActiveTree: false,
      usesSyncDefault: !customPath,
      effectivePath: customPath || (syncPath ? `${syncPath}/diario` : 'Descargas/geoData/diario')
    };
  }

  function prepareCameraDiaryFolderForCurrentContext() {
    if (!ctx) return '';
    const st = ctx.getState();
    const bridge = getNativeBridge();
    let subDir = '';
    const isRec = Boolean(st.record && st.record.active);
    if (isRec) {
      const recName = (st.record && st.record.name) || 'grabacion';
      subDir = `${getTodayKey()}_${slugify(recName)}`;
    } else {
      const activeRoute = typeof ctx.getActiveRoute === 'function' ? ctx.getActiveRoute() : null;
      if (activeRoute && !activeRoute.isChronology) {
        if (!activeRoute.diaryDate) activeRoute.diaryDate = getRouteDiaryDateKey(activeRoute, null) || getTodayKey();
        if (!activeRoute.diaryFolder) {
          activeRoute.diaryFolder = `${activeRoute.diaryDate}_${slugify(activeRoute.name)}`;
          if (typeof ctx.savePersistedState === 'function') ctx.savePersistedState();
        }
        subDir = activeRoute.diaryFolder;
      } else {
        subDir = `${getTodayKey()}_general`;
      }
    }
    if (bridge && typeof bridge.setPendingCameraDiarySubdir === 'function') {
      try { bridge.setPendingCameraDiarySubdir(subDir); } catch (_) {}
    }
    return subDir;
  }

  function recordDiaryArtifact(dateKey, subDir, kind, entry) {
    const idx = getDiaryIndex();
    const dk = dateKey || getTodayKey();
    if (!idx[dk]) idx[dk] = { pdfs: [], videos: [] };
    const listKey = kind === 'video' ? 'videos' : 'pdfs';
    if (!Array.isArray(idx[dk][listKey])) idx[dk][listKey] = [];
    const existing = idx[dk][listKey].findIndex((x) => x && x.name === entry.name && x.subDir === subDir);
    const full = { ...entry, subDir, savedAt: Date.now() };
    if (existing >= 0) idx[dk][listKey][existing] = full;
    else idx[dk][listKey].unshift(full);
    if (ctx && typeof ctx.savePersistedState === 'function') ctx.savePersistedState();
  }

  function refreshNativeDiaryIndex() {
    const bridge = getNativeBridge();
    if (!bridge || typeof bridge.listDiaryArtifacts !== 'function') return nativeArtifactsCache;
    try {
      const raw = bridge.listDiaryArtifacts();
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.ok && Array.isArray(parsed.folders)) {
        nativeArtifactsCache = { loaded: true, rootLabel: parsed.rootLabel || '', folders: parsed.folders };
        const idx = getDiaryIndex();
        parsed.folders.forEach((f) => {
          const dk = f.dateKey;
          if (!dk) return;
          if (!idx[dk]) idx[dk] = { pdfs: [], videos: [] };
          const mergeArr = (arr, targetKey) => {
            if (!Array.isArray(arr)) return;
            if (!Array.isArray(idx[dk][targetKey])) idx[dk][targetKey] = [];
            arr.forEach((item) => {
              const ex = idx[dk][targetKey].findIndex((x) => x && x.name === item.name && x.subDir === f.subDir);
              const rec = {
                name: item.name,
                uri: item.uri || '',
                size: Number(item.size || 0),
                displayPath: `${parsed.rootLabel || 'diario'}/${f.subDir}/${item.name}`,
                subDir: f.subDir,
                savedAt: Number(item.lastModified || Date.now())
              };
              if (ex >= 0) idx[dk][targetKey][ex] = { ...idx[dk][targetKey][ex], ...rec };
              else idx[dk][targetKey].push(rec);
            });
          };
          mergeArr(f.pdfs, 'pdfs');
          mergeArr(f.videos, 'videos');
        });
      }
    } catch (_) {}
    return nativeArtifactsCache;
  }

  function collectDiaryEntriesByDate() {
    const byDate = new Map();
    if (!ctx) return byDate;
    const st = ctx.getState();
    const routes = (ctx.getAllRoutes ? ctx.getAllRoutes() : []).filter((r) => r && !r.isChronology);
    const execMap = (st && st.routeExecutionsByRoute) || {};
    const addEntry = (dateKey, entry) => {
      if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
      if (!byDate.has(dateKey)) byDate.set(dateKey, []);
      byDate.get(dateKey).push(entry);
    };
    routes.forEach((r) => {
      const execs = Array.isArray(execMap[r.id]) ? execMap[r.id] : [];
      if (execs.length > 0) {
        execs.forEach((ex) => {
          if (!ex || ex.isMotherPlaceholder) return;
          const dk = getRouteDiaryDateKey(r, ex);
          addEntry(dk, { route: r, exec: ex, dateKey: dk, isExec: true });
        });
      }
      const hasExplicitUserDate = Boolean(
        r.diaryDate ||
        r.recordedAt ||
        r.isUserRoute ||
        extractFirstTsDate(r.track) ||
        extractFirstPhotoDate(r)
      );
      if (hasExplicitUserDate) {
        const dk = getRouteDiaryDateKey(r, null);
        addEntry(dk, { route: r, exec: null, dateKey: dk, isExec: false });
      }
    });
    return byDate;
  }

  function getAdjacentDiaryDates(selectedDate, byDate) {
    const sorted = Array.from(byDate.keys()).sort();
    let prevDate = null;
    let nextDate = null;
    for (const dk of sorted) {
      if (dk < selectedDate) prevDate = dk;
      else if (dk > selectedDate && !nextDate) {
        nextDate = dk;
        break;
      }
    }
    return { prevDate, nextDate, sorted };
  }

  function collectDayPhotos(entries) {
    const out = [];
    const seen = new Set();
    const pushPhoto = (src, caption) => {
      const s = typeof src === 'string' ? src.trim() : (src && (src.dataUrl || src.thumbDataUrl || src.src || src.url) || '');
      if (!s || seen.has(s)) return;
      seen.add(s);
      out.push({ src: String(s), caption: String(caption || '') });
    };
    (entries || []).forEach((ent) => {
      const r = ent.route;
      const ex = ent.exec;
      const nm = (ex && ex.name) || (r && r.name) || '';
      const pois = (ex && Array.isArray(ex.pois) && ex.pois.length) ? ex.pois : (Array.isArray(r && r.pois) ? r.pois : []);
      pois.forEach((p) => {
        if (!p) return;
        if (p.photo) pushPhoto(p.photo, p.name || nm);
        if (Array.isArray(p.photos)) p.photos.forEach((ph) => pushPhoto(ph, p.name || nm));
      });
      const cmts = (ex && Array.isArray(ex.comments)) ? ex.comments : (Array.isArray(r && r.comments) ? r.comments : []);
      cmts.forEach((c) => {
        if (!c) return;
        if (c.photo) pushPhoto(c.photo, c.author || nm);
        if (Array.isArray(c.photos)) c.photos.forEach((ph) => pushPhoto(ph, c.author || nm));
      });
      if (Array.isArray(r && r.decorativePhotos)) {
        r.decorativePhotos.forEach((dp) => pushPhoto(dp, nm));
      }
    });
    return out;
  }

  function collectDayMiniStops(entries) {
    const stops = [];
    const seen = new Set();
    const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};
    (entries || []).forEach((ent) => {
      const r = ent.route;
      const ex = ent.exec;
      const pois = (ex && Array.isArray(ex.pois) && ex.pois.length) ? ex.pois : (Array.isArray(r && r.pois) ? r.pois : []);
      pois.forEach((p) => {
        if (!p) return;
        const key = String(p.id || p.name || `${p.lat},${p.lon}`);
        if (seen.has(key)) return;
        seen.add(key);
        const photo = p.photo || (Array.isArray(p.photos) && p.photos[0] && (p.photos[0].dataUrl || p.photos[0].src || p.photos[0])) || '';
        const cat = cats[p.category] || { icon: '📍' };
        stops.push({ name: p.name || 'POI', icon: cat.icon || '📍', photo: String(photo || ''), lat: p.lat, lon: p.lon });
      });
    });
    return stops;
  }

  function buildScopedSnapshot(route, exec, scopeMode) {
    const baseSnap = ctx.buildExportRouteSnapshot(route);
    const st = ctx.getState();
    const execs = Array.isArray(st.routeExecutionsByRoute && st.routeExecutionsByRoute[route.id])
      ? st.routeExecutionsByRoute[route.id]
      : [];
    const activeExec = exec || (execs.length > 0 ? execs[0] : null);
    const enrichedLib = ctx.getEnrichedLibraryPoisForExport ? ctx.getEnrichedLibraryPoisForExport() : [];

    const dedupePois = (arr) => {
      const out = [];
      const seen = new Set();
      arr.forEach((raw) => {
        if (!raw) return;
        const p = ctx.enrichPoiForExport ? ctx.enrichPoiForExport(raw, enrichedLib) : raw;
        const k = p.id || `${String(p.name || '').toLowerCase()}|${Number(p.lat || 0).toFixed(4)}|${Number(p.lon || 0).toFixed(4)}`;
        if (seen.has(k)) return;
        seen.add(k);
        out.push(p);
      });
      return out;
    };

    const dedupeComments = (arr) => {
      const out = [];
      const seen = new Set();
      arr.forEach((c) => {
        if (!c) return;
        const k = c.id || `${c.author || ''}|${String(c.text || '').slice(0, 60)}`;
        if (seen.has(k)) return;
        seen.add(k);
        out.push(c);
      });
      return out;
    };

    const effectiveScope = (!execs.length && !exec) ? 'route_only' : (scopeMode || 'route_and_current');
    if (effectiveScope === 'current_only' && activeExec) {
      return {
        ...baseSnap,
        name: activeExec.name || baseSnap.name,
        recordedAt: activeExec.date || baseSnap.recordedAt,
        track: (Array.isArray(activeExec.track) && activeExec.track.length >= 2) ? activeExec.track : baseSnap.track,
        pois: dedupePois(Array.isArray(activeExec.pois) ? activeExec.pois : []),
        comments: dedupeComments(Array.isArray(activeExec.comments) ? activeExec.comments : []),
        health: activeExec.health || baseSnap.health || null
      };
    }
    if (effectiveScope === 'route_and_all' && execs.length) {
      const allExecPois = [];
      const allExecComments = [];
      execs.forEach((ex) => {
        if (Array.isArray(ex.pois)) allExecPois.push(...ex.pois);
        if (Array.isArray(ex.comments)) allExecComments.push(...ex.comments);
      });
      return {
        ...baseSnap,
        pois: dedupePois([...(baseSnap.pois || []), ...allExecPois]),
        comments: dedupeComments([...(baseSnap.comments || []), ...allExecComments])
      };
    }
    if (effectiveScope === 'route_and_current' && activeExec) {
      return {
        ...baseSnap,
        pois: dedupePois([...(baseSnap.pois || []), ...(Array.isArray(activeExec.pois) ? activeExec.pois : [])]),
        comments: dedupeComments([...(baseSnap.comments || []), ...(Array.isArray(activeExec.comments) ? activeExec.comments : [])]),
        health: activeExec.health || baseSnap.health || null
      };
    }
    return baseSnap;
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(reader.error || new Error('Error leyendo archivo'));
      reader.readAsDataURL(blob);
    });
  }

  async function persistDiaryBlob(blob, subDir, filename, mimeType, kind, dateKey) {
    const bridge = getNativeBridge();
    if (bridge && typeof bridge.saveDiaryFileBase64 === 'function') {
      try {
        const b64 = await blobToBase64(blob);
        const raw = bridge.saveDiaryFileBase64(subDir, filename, mimeType, b64, true);
        const res = raw ? JSON.parse(raw) : null;
        if (res && res.ok) {
          recordDiaryArtifact(dateKey, res.subDir || subDir, kind, {
            name: filename,
            uri: res.uri || '',
            size: blob.size,
            displayPath: res.displayPath || `${subDir}/${filename}`
          });
          return { savedNative: true, uri: res.uri || '', displayPath: res.displayPath || `${subDir}/${filename}` };
        }
      } catch (_) {}
    }
    if (ctx && typeof ctx.triggerBlobDownload === 'function') ctx.triggerBlobDownload(blob, filename);
    const cfg = getDiaryStorageConfig();
    const disp = `${cfg.effectivePath}/${subDir}/${filename}`;
    recordDiaryArtifact(dateKey, subDir, kind, { name: filename, uri: '', size: blob.size, displayPath: disp });
    return { savedNative: false, uri: '', displayPath: disp };
  }

  /* ========================================================================
     ROUTE DIARY MODAL (#routeDiaryOverlay) — PDF + Phase 2 Video
     ======================================================================== */
  function setProgress(pct, msg) {
    const box = $('diaryProgressBox');
    const bar = $('diaryProgressBar');
    const txt = $('diaryProgressText');
    if (box) box.style.display = 'block';
    if (bar) bar.style.width = `${Math.max(4, Math.min(100, Math.round(pct)))}%`;
    if (txt) txt.textContent = msg || '';
  }

  function updateDoneButtonsLabels(kind) {
    const sBtn = $('btnDiaryShareLastPdf');
    const oBtn = $('btnDiaryOpenLastPdf');
    if (sBtn) sBtn.textContent = kind === 'video' ? '📤 Compartir Vídeo' : '📤 Compartir PDF';
    if (oBtn) oBtn.textContent = kind === 'video' ? '▶ Abrir / Descargar' : '📂 Abrir / Descargar';
  }

  function renderModalCommentsList(route, exec, scopeMode) {
    const box = $('diaryCommentsChecklist');
    if (!box || !route) return;
    const snap = buildScopedSnapshot(route, exec, scopeMode);
    const cmts = Array.isArray(snap.comments) ? snap.comments : [];
    if (!cmts.length) {
      box.innerHTML = `<div style="font-size:11px;color:var(--ink-muted);padding:4px 0">Esta ruta no tiene comentarios guardados.</div>`;
      return;
    }
    box.innerHTML = cmts.map((c, i) => {
      const cid = c.id != null ? String(c.id) : `idx_${i}`;
      const author = c.author || (c.isAiComment ? 'IA' : 'Nota');
      const snippet = String(c.text || '').replace(/[#*_`>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 72);
      return `<label class="check-row diary-cmt-row">
        <input type="checkbox" class="diary-cmt-chk" value="${escapeAttr(cid)}" checked />
        <span><strong>${escapeHtml(author)}</strong>${c.date ? ` <small class="mono">(${escapeHtml(c.date)})</small>` : ''}: ${escapeHtml(snippet || '(multimedia)')}</span>
      </label>`;
    }).join('');
  }

  function getActiveModalTarget() {
    if (!ctx || !modalState.routeId) return { route: null, exec: null, execs: [] };
    const route = ctx.getAllRoutes().find((r) => r && r.id === modalState.routeId) || null;
    if (!route) return { route: null, exec: null, execs: [] };
    const st = ctx.getState();
    const execs = (st.routeExecutionsByRoute && st.routeExecutionsByRoute[route.id]) || [];
    const exec = modalState.execId ? execs.find((e) => e && e.id === modalState.execId) || null : null;
    return { route, exec, execs };
  }

  let deviceVoicesLoaded = false;

  function loadDeviceTtsVoicesOnce() {
    if (deviceVoicesLoaded) return;
    const br = getNativeBridge();
    const grp = $('diaryAndroidVoicesGroup');
    if (!br || typeof br.listDiaryTtsVoices !== 'function' || !grp) return;
    deviceVoicesLoaded = true;
    const cbId = `diary_voices_${Date.now()}`;
    window.__geoNativeCallbacks = window.__geoNativeCallbacks || {};
    window.__geoNativeCallbacks[cbId] = (res) => {
      try {
        const p = typeof res === 'string' ? JSON.parse(res) : res;
        if (!p || !p.ok || !Array.isArray(p.voices) || !p.voices.length) return;
        const sel = $('diaryVideoVoiceSelect');
        const prev = sel ? sel.value : '';
        grp.innerHTML = '<option value="android:auto">Mejor voz española del dispositivo (offline)</option>' +
          p.voices.map((v) => `<option value="${escapeAttr(v.id)}">${escapeHtml(v.label)}</option>`).join('');
        if (sel && prev) sel.value = prev;
      } catch (_) {}
    };
    try { br.listDiaryTtsVoices(cbId); } catch (_) {}
  }

  function formatSpeedLabel(rate) {
    const r = Number(rate) || 0.95;
    let tag = 'Normal';
    if (r <= 0.85) tag = 'Pausada';
    else if (r <= 0.97) tag = 'Documental';
    else if (r >= 1.15) tag = 'Rápida';
    return `${r.toFixed(2)}× (${tag})`;
  }

  function readVideoOptionsFromUI() {
    const autoDur = $('chkDiaryVideoAutoDur') ? $('chkDiaryVideoAutoDur').checked : true;
    const durationSec = $('diaryVideoDurationRange') ? Number($('diaryVideoDurationRange').value) || 60 : 60;
    const detail = $('diaryVideoDetailRange') ? Number($('diaryVideoDetailRange').value) : 1;
    const qEl = document.querySelector('input[name="diaryVideoQualityRadio"]:checked');
    const quality = (qEl && qEl.value === 'hd') ? 'hd' : 'whatsapp';
    const voiceId = $('diaryVideoVoiceSelect') ? $('diaryVideoVoiceSelect').value : 'edge:es-ES-AlvaroNeural';
    const speechRate = $('diaryVideoSpeedRange') ? Number($('diaryVideoSpeedRange').value) || 0.95 : 0.95;
    const voiceMode = voiceId === 'none' ? 'none' : (voiceId.startsWith('android:') ? 'offline' : 'neural');
    return { autoDuration: autoDur, durationSec, detail, quality, voiceMode, voiceId, speechRate, musicUri: modalState.musicUri || '' };
  }

  function updateVideoEstimateUI() {
    const { route, exec } = getActiveModalTarget();
    const opts = readVideoOptionsFromUI();
    const durInp = $('diaryVideoDurationRange');
    const durVal = $('diaryVideoDurationVal');
    const detVal = $('diaryVideoDetailVal');
    const spdVal = $('diaryVideoSpeedVal');
    if (durInp) durInp.disabled = opts.autoDuration;
    if (durVal) {
      const m = Math.floor(opts.durationSec / 60);
      const sec = opts.durationSec % 60;
      durVal.textContent = opts.autoDuration ? 'Automático' : (m > 0 ? `${m}m ${String(sec).padStart(2, '0')}s` : `${sec} s`);
    }
    if (detVal) detVal.textContent = DETAIL_LABELS[Math.max(0, Math.min(2, opts.detail))] || 'Normal';
    if (spdVal) spdVal.textContent = formatSpeedLabel(opts.speechRate);

    // Persist voice & speed preferences
    try {
      const ui = ensureDiaryUiState();
      if (ui) {
        ui.videoVoiceId = opts.voiceId;
        ui.videoSpeechRate = opts.speechRate;
      }
    } catch (_) {}

    if (!route || !global.GeoDataDiaryVideo) return;

    const scopeSel = $('diaryPoiScopeSelect');
    const scopeMode = scopeSel && scopeSel.closest('#diaryPoiScopeWrap') && scopeSel.closest('#diaryPoiScopeWrap').style.display !== 'none'
      ? scopeSel.value
      : 'route_only';
    const rawSnap = buildScopedSnapshot(route, exec, scopeMode);
    const inc = readDiaryIncludeOptions();
    const snap = filterSnapshotBySelectedComments(rawSnap, inc);
    const libPois = ctx.getEnrichedLibraryPoisForExport ? ctx.getEnrichedLibraryPoisForExport() : [];
    const galPhotos = (ctx.getState().photoGalleryCache) || [];
    const activeAi = modalState.aiVideoScript || null;
    const est = global.GeoDataDiaryVideo.estimateVideo(snap, {
      ...opts,
      include: inc,
      aiScript: activeAi || undefined,
      libraryPois: libPois,
      galleryPhotos: galPhotos
    });

    const estBox = $('diaryVideoEstimateBox');
    if (estBox) {
      const dm = Math.floor(est.durationSec / 60);
      const ds = est.durationSec % 60;
      const pTxt = Number.isFinite(est.photoCount) ? ` · <strong>${est.photoCount}</strong> foto${est.photoCount === 1 ? '' : 's'}` : '';
      const aiBadge = est.isAiScript ? ' <span style="color:#5eead4;font-weight:700">(Guión IA)</span>' : '';
      estBox.innerHTML = `<strong>${est.slideCount}</strong> diap.${aiBadge}${pTxt} · <strong>${dm > 0 ? `${dm}m ${String(ds).padStart(2, '0')}s` : `${ds} s`}</strong> · <code>${est.width}×${est.height}</code> · ~<strong>${est.estimatedMb} MB</strong>`;
    }
    const warnBox = $('diaryVideoSizeWarning');
    if (warnBox) {
      const warnings = [];
      if (est.exceeds20Mb) warnings.push(`⚠️ El tamaño estimado (<strong>${est.estimatedMb} MB</strong>) supera el límite de <strong>20 MB</strong> recomendado para WhatsApp. Cambia a <em>Móvil WhatsApp</em> para ajustarlo automáticamente.`);
      if (est.cappedAt5Min) warnings.push('ℹ️ La duración se ajustará al máximo permitido de <strong>5 min</strong>.');
      if (warnings.length) {
        warnBox.innerHTML = warnings.join('<br/>');
        warnBox.style.display = 'block';
      } else {
        warnBox.style.display = 'none';
      }
    }
  }

  function readDiaryIncludeOptions() {
    const selectedCommentIds = Array.from(document.querySelectorAll('.diary-cmt-chk:checked')).map((el) => el.value);
    return {
      map: $('chkDiaryIncMap') ? $('chkDiaryIncMap').checked : true,
      coverMap: $('chkDiaryIncMap') ? $('chkDiaryIncMap').checked : true,
      elevation: $('chkDiaryIncElevation') ? $('chkDiaryIncElevation').checked : true,
      timeline: $('chkDiaryIncTimeline') ? $('chkDiaryIncTimeline').checked : true,
      pois: $('chkDiaryIncPois') ? $('chkDiaryIncPois').checked : true,
      photos: $('chkDiaryIncPhotos') ? $('chkDiaryIncPhotos').checked : true,
      comments: $('chkDiaryIncComments') ? $('chkDiaryIncComments').checked : true,
      health: $('chkDiaryIncHealth') ? $('chkDiaryIncHealth').checked : true,
      turns: $('chkDiaryIncTurns') ? $('chkDiaryIncTurns').checked : true,
      selectedCommentIds
    };
  }

  function filterSnapshotBySelectedComments(snap, inc) {
    if (!snap) return snap;
    if (!inc || !inc.comments) {
      return { ...snap, comments: [] };
    }
    const allC = Array.isArray(snap.comments) ? snap.comments : [];
    const checks = document.querySelectorAll('.diary-cmt-chk');
    if (!checks || checks.length === 0) return snap;
    const allow = new Set(inc.selectedCommentIds || []);
    const filtered = allC.filter((c, idx) => allow.has(String((c && c.id) || `idx_${idx}`)));
    return { ...snap, comments: filtered };
  }

  function updateContentSelectSummary() {
    const el = $('diaryContentSelectSummary');
    if (!el) return;
    const inc = readDiaryIncludeOptions();
    const parts = [];
    if (inc.map) parts.push('Mapa');
    if (inc.elevation) parts.push('Perfil');
    if (inc.timeline) parts.push('Índice');
    if (inc.pois) parts.push('Paradas');
    if (inc.photos) parts.push('Fotos');
    if (inc.comments) parts.push(`Coment.${inc.selectedCommentIds.length ? ` (${inc.selectedCommentIds.length})` : ''}`);
    if (inc.health) parts.push('Salud');
    if (inc.turns) parts.push('Giros');
    el.textContent = `📦 Contenidos a incluir (${parts.length ? parts.join(' · ') : 'mínimo'})`;
  }

  function clearAiVideoScript() {
    modalState.aiVideoScript = null;
    if ($('diaryVideoAiStatus')) {
      $('diaryVideoAiStatus').style.display = 'none';
      $('diaryVideoAiStatus').innerHTML = '';
    }
    if ($('btnDiaryVideoClearAi')) $('btnDiaryVideoClearAi').style.display = 'none';
    if ($('btnDiaryGenerateVideoAi')) $('btnDiaryGenerateVideoAi').style.display = 'none';
    updateVideoEstimateUI();
  }

  function applyAiVideoScript(rawText, quiet = false) {
    if (!global.GeoDataDiaryVideo || typeof global.GeoDataDiaryVideo.parseAiVideoScript !== 'function') {
      return false;
    }
    const script = global.GeoDataDiaryVideo.parseAiVideoScript(rawText);
    if (!script) {
      if (!quiet && ctx && ctx.toast) ctx.toast('No se encontró un bloque GEODATA_VIDEO_SCRIPT válido.', 3800);
      return false;
    }
    modalState.aiVideoScript = script;
    // Sync optional voice & speed suggested by AI
    if (script.voice && $('diaryVideoVoiceSelect')) {
      const sel = $('diaryVideoVoiceSelect');
      const hasOpt = Array.from(sel.options).some((o) => o.value === script.voice);
      if (hasOpt) sel.value = script.voice;
    }
    if (Number.isFinite(script.speechRate) && $('diaryVideoSpeedRange')) {
      $('diaryVideoSpeedRange').value = String(script.speechRate);
    }
    const photoRefs = new Set();
    const transSet = new Set();
    script.slides.forEach((s) => {
      (s.photos || []).forEach((f) => photoRefs.add(f));
      if (s.transition) transSet.add(s.transition);
    });
    const statusEl = $('diaryVideoAiStatus');
    if (statusEl) {
      statusEl.innerHTML = `✅ <strong>Guión IA activo</strong>: ${script.slides.length} diap. · ~<strong>${script.totalDurationSec} s</strong> · <strong>${photoRefs.size}</strong> fotos · transiciones: <code>${Array.from(transSet).join(', ')}</code>${script.voice ? ` · voz: <code>${escapeHtml(script.voice)}</code>` : ''}`;
      statusEl.style.display = 'block';
    }
    if ($('diaryVideoAiReturnWrap')) $('diaryVideoAiReturnWrap').style.display = 'block';
    if ($('btnDiaryVideoClearAi')) $('btnDiaryVideoClearAi').style.display = '';
    if ($('btnDiaryGenerateVideoAi')) $('btnDiaryGenerateVideoAi').style.display = 'flex';
    updateVideoEstimateUI();
    if (!quiet && ctx && ctx.toast) ctx.toast(`🤖 Guión IA aplicado (${script.slides.length} diapositivas). Pulsa «Generar Vídeo con Guión IA».`, 4000);
    return true;
  }

  async function buildVideoAiPrompt(route, exec) {
    const scopeSel = $('diaryPoiScopeSelect');
    const scopeMode = scopeSel && scopeSel.closest('#diaryPoiScopeWrap') && scopeSel.closest('#diaryPoiScopeWrap').style.display !== 'none'
      ? scopeSel.value
      : 'route_only';
    const rawSnap = buildScopedSnapshot(route, exec, scopeMode);
    const inc = readDiaryIncludeOptions();
    const snap = filterSnapshotBySelectedComments(rawSnap, inc);
    const libPois = ctx.getEnrichedLibraryPoisForExport ? ctx.getEnrichedLibraryPoisForExport() : [];
    const galPhotos = await resolveGalleryPhotosForExport();
    const opts = readVideoOptionsFromUI();
    const userInstr = ($('diaryVideoAiInstructions') && $('diaryVideoAiInstructions').value.trim()) || '';

    const analyzed = snap.analyzed || (global.GPXEngine && Array.isArray(snap.track) && snap.track.length >= 2
      ? global.GPXEngine.analyzeTrack(snap.track, snap.activity || 'senderismo')
      : null);
    const s = (analyzed && analyzed.stats) || {};
    const catalog = (inc.photos && global.GeoDataDiaryVideo && typeof global.GeoDataDiaryVideo.collectPhotoCatalog === 'function')
      ? global.GeoDataDiaryVideo.collectPhotoCatalog(snap, libPois, galPhotos)
      : [];

    const lines = [
      'Eres director documental y guionista de vídeo vertical 9:16 y presentaciones PPT sobre naturaleza, patrimonio y viajes.',
      `TÍTULO DEL RECORRIDO: ${snap.name || 'Recorrido'}`,
      snap.zone ? `Lugar / entorno: ${snap.zone}` : '',
      snap.description ? `Qué ofrece el recorrido: ${String(snap.description).slice(0, 900)}` : '',
      userInstr ? `\nINSTRUCCIONES DEL USUARIO: ${userInstr}` : '',
      `\nEstilo de locución: duración ${opts.autoDuration ? 'automática' : `${opts.durationSec} s`} · detalle ${DETAIL_LABELS[opts.detail] || 'Normal'} · voz ${opts.voiceId} · velocidad ${opts.speechRate}x.`
    ].filter(Boolean);

    if (inc.pois && Array.isArray(snap.pois) && snap.pois.length) {
      lines.push('\nLUGARES Y PARADAS DEL RECORRIDO:');
      snap.pois.slice(0, 20).forEach((p, i) => {
        lines.push(`${i + 1}. ${p.name || 'Lugar'}${p.desc || p.description ? ` — ${String(p.desc || p.description).replace(/\s+/g, ' ').slice(0, 200)}` : ''}`);
      });
    }
    if (inc.comments && Array.isArray(snap.comments) && snap.comments.length) {
      lines.push('\nNOTAS Y RELATO DEL VIAJE:');
      snap.comments.slice(0, 12).forEach((c, i) => {
        lines.push(`${i + 1}. ${String(c.text || '').replace(/\s+/g, ' ').slice(0, 340)}`);
      });
    }
    if (inc.photos && catalog.length) {
      lines.push('\nFOTOGRAFÍAS DISPONIBLES (asigna cada ID F1..FN a la escena del lugar que le corresponde):');
      catalog.slice(0, 40).forEach((p) => {
        lines.push(`- ${p.id}: ${p.caption}`);
      });
    }

    lines.push(
      '\nREGLAS EDITORIALES IMPRESCINDIBLES:',
      '- NO incluyas datos de GPS, coordenadas, kilómetros, desnivel, altitudes, minutos ni cifras técnicas.',
      '- NO menciones geoData ni cómo está organizada la ruta (no digas "POI", "biblioteca", "track", "galería", "diapositiva" ni "registrado con").',
      '- Habla EXCLUSIVAMENTE de qué hay en la ruta: el paisaje, la historia, los rincones, la atmósfera y lo que se disfruta al visitarlo.',
      '- Asigna las fotos de cada lugar (F#) DIRECTAMENTE a su propia escena, sin dejar todas las fotos juntas al final.',
      '',
      'OBJETIVO DOBLE:',
      '1) Redacta un guión legible (válido también para una presentación PPT).',
      '2) Al final, devuelve EXACTAMENTE este bloque legible para montar el vídeo en local:',
      '',
      'GEODATA_VIDEO_SCRIPT',
      '{',
      `  "title": "${String(snap.name || 'Recorrido').replace(/"/g, '')}",`,
      `  "voice": "${opts.voiceId}",`,
      `  "speechRate": ${opts.speechRate},`,
      '  "transition": "fade",',
      '  "slides": [',
      '    {',
      '      "kind": "route_intro",',
      '      "badge": "RECORRIDO",',
      '      "title": "Título atractivo",',
      '      "subtitle": "Subtítulo evocador sin números técnicos",',
      '      "photos": ["F1", "F2"],',
      '      "durationSec": 7,',
      '      "transition": "fade",',
      '      "narration": "Locución documental natural sobre el lugar y lo que descubriremos."',
      '    }',
      '  ]',
      '}',
      'END_GEODATA_VIDEO_SCRIPT',
      '',
      'Formato JSON:',
      '- kind permitido: "route_intro" (mapa al inicio), "index" (lugares del camino), "stop", "comment", "collage" (solo si sobran fotos no mostradas), "outro".',
      '- transition permitida: "fade", "slide_left", "zoom", "cut".',
      '- durationSec entre 3 y 25 segundos por escena (total recomendado ≤ 300 s).'
    );
    return lines.join('\n');
  }

  function switchModalOutputMode(mode) {
    modalState.activeMode = mode === 'video' ? 'video' : 'pdf';
    document.querySelectorAll('[data-diary-out-mode]').forEach((b) => {
      const act = b.dataset.diaryOutMode === modalState.activeMode;
      b.classList.toggle('active', act);
      b.classList.toggle('btn-primary', act);
      b.classList.toggle('btn-secondary', !act);
    });
    const pdfPane = $('diaryPdfOptionsPane');
    const vidPane = $('diaryVideoOptionsPane');
    if (pdfPane) pdfPane.style.display = modalState.activeMode === 'pdf' ? '' : 'none';
    if (vidPane) vidPane.style.display = modalState.activeMode === 'video' ? '' : 'none';
    if (modalState.activeMode === 'video') {
      try {
        const ui = ensureDiaryUiState();
        if (ui && ui.videoVoiceId && $('diaryVideoVoiceSelect')) {
          $('diaryVideoVoiceSelect').value = ui.videoVoiceId;
        }
        if (ui && Number.isFinite(Number(ui.videoSpeechRate)) && $('diaryVideoSpeedRange')) {
          $('diaryVideoSpeedRange').value = String(ui.videoSpeechRate);
        }
      } catch (_) {}
      loadDeviceTtsVoicesOnce();
      updateVideoEstimateUI();
    }
  }

  function openRouteDiaryModal(route, exec = null, initialMode = 'pdf') {
    if (!route) {
      if (ctx) ctx.toast('Activa o selecciona una ruta primero.');
      return;
    }
    const overlay = $('routeDiaryOverlay');
    if (!overlay) return;
    const switchingRoute = modalState.routeId !== route.id;
    modalState.routeId = route.id;
    modalState.execId = exec ? exec.id : null;
    modalState.lastBlob = null;
    modalState.lastFilename = '';
    modalState.lastNativeUri = '';
    modalState.lastDisplayPath = '';
    modalState.generating = false;

    const st = ctx.getState();
    const execs = Array.isArray(st.routeExecutionsByRoute && st.routeExecutionsByRoute[route.id])
      ? st.routeExecutionsByRoute[route.id]
      : [];
    const subDir = getRouteDiarySubdir(route, exec);
    const cfg = getDiaryStorageConfig();

    if ($('diaryModalTitle')) {
      $('diaryModalTitle').textContent = exec ? `📔 Diario · ${exec.name || route.name}` : `📔 Diario · ${route.name}`;
    }
    if ($('diaryModalFolderPath')) {
      $('diaryModalFolderPath').textContent = `${cfg.effectivePath}/${subDir}/`;
    }
    const scopeWrap = $('diaryPoiScopeWrap');
    const scopeSel = $('diaryPoiScopeSelect');
    if (scopeWrap && scopeSel) {
      if (execs.length > 0 || exec) {
        scopeWrap.style.display = '';
        scopeSel.value = 'route_and_current';
      } else {
        scopeWrap.style.display = 'none';
      }
    }
    renderModalCommentsList(route, exec, scopeSel ? scopeSel.value : 'route_and_current');

    if (switchingRoute) {
      clearAiVideoScript();
    }
    if ($('diaryProgressBox')) $('diaryProgressBox').style.display = 'none';
    if ($('diaryDoneActions')) $('diaryDoneActions').style.display = 'none';
    if ($('btnDiaryGeneratePdf')) $('btnDiaryGeneratePdf').disabled = false;
    if ($('btnDiaryGenerateVideo')) $('btnDiaryGenerateVideo').disabled = false;
    if ($('btnDiaryGenerateVideoAi')) $('btnDiaryGenerateVideoAi').disabled = false;
    updateContentSelectSummary();

    switchModalOutputMode(initialMode === 'video' ? 'video' : 'pdf');
    overlay.classList.add('open');
  }

  function closeRouteDiaryModal() {
    const overlay = $('routeDiaryOverlay');
    if (overlay) overlay.classList.remove('open');
  }

  async function handleGenerateRouteDiaryPdf() {
    if (modalState.generating) return;
    const { route, exec } = getActiveModalTarget();
    if (!route || !global.RoutePdfEngine) return;

    const styleEl = document.querySelector('input[name="diaryStyleRadio"]:checked');
    const style = (styleEl && styleEl.value) || 'visual';
    const scopeSel = $('diaryPoiScopeSelect');
    const scopeMode = scopeSel && scopeSel.closest('#diaryPoiScopeWrap') && scopeSel.closest('#diaryPoiScopeWrap').style.display !== 'none'
      ? scopeSel.value
      : 'route_only';
    const snap = buildScopedSnapshot(route, exec, scopeMode);
    const inc = readDiaryIncludeOptions();
    const selectedCommentIds = inc.selectedCommentIds;
    const dateKey = getRouteDiaryDateKey(route, exec);
    const subDir = getRouteDiarySubdir(route, exec);
    const libraryPois = ctx.getEnrichedLibraryPoisForExport ? ctx.getEnrichedLibraryPoisForExport() : [];
    const galleryPhotos = await resolveGalleryPhotosForExport();

    modalState.generating = true;
    if ($('btnDiaryGeneratePdf')) $('btnDiaryGeneratePdf').disabled = true;
    if ($('diaryDoneActions')) $('diaryDoneActions').style.display = 'none';
    setProgress(4, 'Iniciando generación del diario PDF...');

    try {
      const res = await global.RoutePdfEngine.generateRoutePdfBlob(snap, {
        thumbImg: route.thumbImg || null,
        routeMapThumb: route.mapThumb || route.thumbImg || null,
        libraryPois,
        galleryPhotos,
        health: snap.health || route.health || null,
        mapLayer: ctx.getActiveTileKey ? ctx.getActiveTileKey() : 'osm',
        dirPoints: snap.dirPoints || [],
        diaryConfig: {
          style,
          include: inc,
          selectedCommentIds,
          dateLabel: dateKey,
          onProgress: (pct, msg) => setProgress(pct, msg)
        }
      });
      const styleSuffix = style === 'visual' ? '-visual' : (style === 'summary' ? '-resumen' : '-diario');
      const finalName = `${slugify(snap.name || route.name)}${styleSuffix}.pdf`;
      const saved = await persistDiaryBlob(res.blob, subDir, finalName, 'application/pdf', 'pdf', dateKey);

      modalState.lastKind = 'pdf';
      modalState.lastBlob = res.blob;
      modalState.lastFilename = finalName;
      modalState.lastMimeType = 'application/pdf';
      modalState.lastNativeUri = saved.uri;
      modalState.lastDisplayPath = saved.displayPath;
      updateDoneButtonsLabels('pdf');

      setProgress(100, `✅ Guardado (${res.pageCount} pág. · ${res.photoCount || 0} fotos): ${saved.displayPath}`);
      if ($('diaryDoneActions')) $('diaryDoneActions').style.display = 'flex';
      if (ctx.toast) ctx.toast(`📔 Diario PDF guardado (${res.pageCount} pág. · ${res.photoCount || 0} fotos)`, 3400);
      if (ctx.getState().activeTab === 'diary') renderDiaryPanel();
      if (ctx.getState().chartMode === 'diary') renderDiaryBottomBar();
    } catch (err) {
      setProgress(0, `Error: ${err && err.message ? err.message : String(err)}`);
      if (ctx.toast) ctx.toast('Error generando diario PDF: ' + (err && err.message ? err.message : String(err)), 4000);
    } finally {
      modalState.generating = false;
      if ($('btnDiaryGeneratePdf')) $('btnDiaryGeneratePdf').disabled = false;
    }
  }

  async function handleGenerateRouteDiaryVideo(useAiScript = false) {
    if (modalState.generating) return;
    const { route, exec } = getActiveModalTarget();
    if (!route) return;
    if (!global.GeoDataDiaryVideo || typeof global.GeoDataDiaryVideo.generateDiaryVideo !== 'function') {
      ctx.toast('Motor de vídeo no disponible.');
      return;
    }
    const aiScript = useAiScript ? (modalState.aiVideoScript || null) : null;
    if (useAiScript && !aiScript) {
      ctx.toast('Primero pega y aplica un guión IA válido (GEODATA_VIDEO_SCRIPT).');
      return;
    }

    const opts = readVideoOptionsFromUI();
    const scopeSel = $('diaryPoiScopeSelect');
    const scopeMode = scopeSel && scopeSel.closest('#diaryPoiScopeWrap') && scopeSel.closest('#diaryPoiScopeWrap').style.display !== 'none'
      ? scopeSel.value
      : 'route_only';
    const rawSnap = buildScopedSnapshot(route, exec, scopeMode);
    const inc = readDiaryIncludeOptions();
    const snap = filterSnapshotBySelectedComments(rawSnap, inc);
    const dateKey = getRouteDiaryDateKey(route, exec);
    const subDir = getRouteDiarySubdir(route, exec);
    const libraryPois = ctx.getEnrichedLibraryPoisForExport ? ctx.getEnrichedLibraryPoisForExport() : [];
    const galleryPhotos = await resolveGalleryPhotosForExport();
    const baseName = `${slugify(snap.name || route.name)}${aiScript ? '-video-ia' : '-video'}`;

    modalState.generating = true;
    if ($('btnDiaryGenerateVideo')) $('btnDiaryGenerateVideo').disabled = true;
    if ($('btnDiaryGenerateVideoAi')) $('btnDiaryGenerateVideoAi').disabled = true;
    if ($('diaryDoneActions')) $('diaryDoneActions').style.display = 'none';
    setProgress(3, aiScript ? 'Preparando vídeo con Guión IA...' : 'Preparando vídeo vertical 9:16...');

    try {
      const res = await global.GeoDataDiaryVideo.generateDiaryVideo(
        snap,
        {
          ...opts,
          include: inc,
          aiScript: aiScript || undefined,
          health: snap.health || route.health || null,
          subDir,
          filename: baseName,
          libraryPois,
          galleryPhotos,
          mapLayer: ctx.getActiveTileKey ? ctx.getActiveTileKey() : 'osm'
        },
        { onProgress: (pct, msg) => setProgress(pct, msg) }
      );

      let displayPath = res.displayPath || '';
      let nativeUri = res.uri || '';
      if (res.native) {
        recordDiaryArtifact(dateKey, res.subDir || subDir, 'video', {
          name: res.filename || `${baseName}.mp4`,
          uri: nativeUri,
          size: res.sizeBytes || 0,
          displayPath
        });
      } else if (res.blob) {
        const saved = await persistDiaryBlob(res.blob, subDir, res.filename, res.mimeType || 'video/webm', 'video', dateKey);
        displayPath = saved.displayPath;
        nativeUri = saved.uri;
      }

      modalState.lastKind = 'video';
      modalState.lastBlob = res.blob || null;
      modalState.lastFilename = res.filename || `${baseName}.mp4`;
      modalState.lastMimeType = res.mimeType || 'video/mp4';
      modalState.lastNativeUri = nativeUri;
      modalState.lastDisplayPath = displayPath;
      updateDoneButtonsLabels('video');

      const mb = ((res.sizeBytes || 0) / (1024 * 1024)).toFixed(2);
      const voiceInfo = res.voiceUsed ? ` · 🎙 ${res.voiceUsed}` : '';
      setProgress(100, `✅ Vídeo${aiScript ? ' IA' : ''} listo (${res.slideCount} diap. · ${mb} MB${voiceInfo}): ${displayPath}`);
      if ($('diaryDoneActions')) $('diaryDoneActions').style.display = 'flex';
      if (ctx.toast) ctx.toast(`🎬 Vídeo${aiScript ? ' IA' : ''} generado (${mb} MB${voiceInfo})`, 4200);
      if (ctx.getState().activeTab === 'diary') renderDiaryPanel();
      if (ctx.getState().chartMode === 'diary') renderDiaryBottomBar();
    } catch (err) {
      setProgress(0, `Error: ${err && err.message ? err.message : String(err)}`);
      if (ctx.toast) ctx.toast('Error generando vídeo: ' + (err && err.message ? err.message : String(err)), 4500);
    } finally {
      modalState.generating = false;
      if ($('btnDiaryGenerateVideo')) $('btnDiaryGenerateVideo').disabled = false;
      if ($('btnDiaryGenerateVideoAi')) $('btnDiaryGenerateVideoAi').disabled = false;
    }
  }

  /* ========================================================================
     MAP OVERLAY FOR DIARY DAY
     ======================================================================== */
  function ensureDiaryLayerGroup() {
    if (!ctx) return null;
    const m = ctx.getMap && ctx.getMap();
    if (!m || !global.L) return null;
    if (!diaryLayerGroup) diaryLayerGroup = global.L.layerGroup().addTo(m);
    else if (!m.hasLayer(diaryLayerGroup)) diaryLayerGroup.addTo(m);
    return diaryLayerGroup;
  }

  function clearDiaryMapLayer() {
    if (diaryLayerGroup) {
      try { diaryLayerGroup.clearLayers(); } catch (_) {}
    }
  }

  function renderDiaryDayOnMap(dateKey = null, fitBounds = false) {
    const ui = ensureDiaryState();
    const targetDate = dateKey || ui.selectedDate || getTodayKey();
    ui.selectedDate = targetDate;
    const lg = ensureDiaryLayerGroup();
    if (!lg || !global.L) return;
    lg.clearLayers();
    const byDate = collectDiaryEntriesByDate();
    const entries = byDate.get(targetDate) || [];
    const latlngsAll = [];

    entries.forEach((ent, i) => {
      const color = DAY_COLORS[i % DAY_COLORS.length];
      const trk = (ent.exec && Array.isArray(ent.exec.track) && ent.exec.track.length >= 2)
        ? ent.exec.track
        : (ent.route && Array.isArray(ent.route.track) ? ent.route.track : []);
      if (trk.length >= 2) {
        const pts = trk.map((p) => [Number(p.lat), Number(p.lon)]).filter(([la, lo]) => Number.isFinite(la) && Number.isFinite(lo));
        if (pts.length >= 2) {
          latlngsAll.push(...pts);
          global.L.polyline(pts, { color, weight: 4.5, opacity: 0.9 }).addTo(lg);
          global.L.circleMarker(pts[0], { radius: 6, color: '#fff', weight: 2, fillColor: '#16a34a', fillOpacity: 1 })
            .bindTooltip(`Inicio: ${ent.exec ? ent.exec.name || ent.route.name : ent.route.name}`)
            .addTo(lg);
          global.L.circleMarker(pts[pts.length - 1], { radius: 6, color: '#fff', weight: 2, fillColor: '#dc2626', fillOpacity: 1 })
            .bindTooltip(`Fin: ${ent.exec ? ent.exec.name || ent.route.name : ent.route.name}`)
            .addTo(lg);
        }
      }
    });
    if (fitBounds && latlngsAll.length >= 2) {
      const m = ctx.getMap && ctx.getMap();
      if (m) {
        try { m.fitBounds(global.L.latLngBounds(latlngsAll), { padding: [34, 34], maxZoom: 15 }); } catch (_) {}
      }
    }
  }

  /* ========================================================================
     TRAVEL DIARY (PER-ROUTE SELECTION, MAX 10 ROUTES + AI COMPENDIUM)
     ======================================================================== */
  function toggleTravelRoute(dateKey, routeId, execId = '', label = '') {
    const ui = ensureDiaryState();
    const key = makeTravelItemKey(dateKey, routeId, execId);
    const idx = ui.travelItems.findIndex((x) => x && x.key === key);
    if (idx >= 0) {
      ui.travelItems.splice(idx, 1);
    } else {
      if (ui.travelItems.length >= MAX_TRAVEL_ITEMS) {
        if (ctx && ctx.toast) ctx.toast(`Máximo ${MAX_TRAVEL_ITEMS} rutas por Diario de Viaje.`, 3200);
        return false;
      }
      ui.travelItems.push({ key, dateKey, routeId, execId: execId || '', label: label || routeId });
      ui.travelItems.sort((a, b) => String(a.dateKey).localeCompare(String(b.dateKey)));
    }
    if (ctx && ctx.savePersistedState) ctx.savePersistedState();
    renderDiaryPanel();
    if (ctx.getState().chartMode === 'diary') renderDiaryBottomBar();
    return true;
  }

  function isRouteInTravel(dateKey, routeId, execId = '') {
    const ui = ensureDiaryState();
    const key = makeTravelItemKey(dateKey, routeId, execId);
    return ui.travelItems.some((x) => x && x.key === key);
  }

  function resolveTravelItemEntry(item) {
    if (!ctx || !item) return null;
    const r = ctx.getAllRoutes().find((x) => x && x.id === item.routeId);
    if (!r) return null;
    const st = ctx.getState();
    const execs = (st.routeExecutionsByRoute && st.routeExecutionsByRoute[r.id]) || [];
    const ex = item.execId ? execs.find((e) => e && e.id === item.execId) || null : null;
    return { route: r, exec: ex, dateKey: item.dateKey };
  }

  function buildTravelAiPrompt(items, instructions) {
    const lines = [
      'Actúa como editor de guías y diarios de viaje de naturaleza y senderismo.',
      'Con la siguiente lista de rutas seleccionadas en geoData GPS, elabora un COMPENDIO narrativo atractivo y un ÍNDICE estructurado para la portada y primera sección del PDF «Diario de Viaje».',
      ''
    ];
    if (instructions && instructions.trim()) {
      lines.push(`INSTRUCCIONES DEL USUARIO:\n${instructions.trim()}\n`);
    }
    lines.push('RUTAS SELECCIONADAS:');
    items.forEach((it, i) => {
      const e = resolveTravelItemEntry(it);
      if (!e) return;
      const snap = buildScopedSnapshot(e.route, e.exec, e.exec ? 'current_only' : 'route_only');
      const an = snap.analyzed || (global.GPXEngine && Array.isArray(snap.track) && snap.track.length >= 2 ? global.GPXEngine.analyzeTrack(snap.track, snap.activity || 'senderismo') : null);
      const s = (an && an.stats) || {};
      const poiNames = (snap.pois || []).slice(0, 8).map((p) => p.name).filter(Boolean).join(', ');
      const cmtBrief = (snap.comments || []).slice(0, 2).map((c) => String(c.text || '').replace(/\s+/g, ' ').slice(0, 120)).filter(Boolean).join(' | ');
      lines.push(`- ${i + 1}. (${it.dateKey}) ${snap.name}: ${(s.distanceKm || 0).toFixed(1)} km, +${Math.round(s.ascentM || 0)} m.${poiNames ? ` Paradas: ${poiNames}.` : ''}${cmtBrief ? ` Notas: ${cmtBrief}` : ''}`);
    });
    lines.push('');
    lines.push('Responde devolviendo este bloque exacto para pegarlo en geoData:');
    lines.push('GEODATA_TRAVEL_DIARY');
    lines.push('TITULO: <título atractivo del viaje>');
    lines.push('INDICE:');
    lines.push('- <línea corta de índice 1>');
    lines.push('- <línea corta de índice 2>');
    lines.push('COMPENDIO:');
    lines.push('<texto en Markdown breve y evocador uniendo todas las rutas, hitos y recomendaciones>');
    lines.push('END_GEODATA_TRAVEL_DIARY');
    return lines.join('\n');
  }

  function parseTravelAiResponse(raw) {
    const txt = String(raw || '').trim();
    if (!txt) return null;
    const blockMatch = txt.match(/GEODATA_TRAVEL_DIARY([\s\S]*?)END_GEODATA_TRAVEL_DIARY/i);
    const body = blockMatch ? blockMatch[1].trim() : txt;
    let title = '';
    const indexItems = [];
    const titleM = body.match(/TITULO:\s*(.+)/i);
    if (titleM) title = titleM[1].trim();
    const idxM = body.match(/INDICE:\s*([\s\S]*?)(?=COMPENDIO:|$)/i);
    if (idxM) {
      idxM[1].split('\n').map((l) => l.replace(/^[-*•\d.]+\s*/, '').trim()).filter(Boolean).forEach((l) => indexItems.push(l));
    }
    const compM = body.match(/COMPENDIO:\s*([\s\S]*)$/i);
    const compendium = compM ? compM[1].trim() : body;
    return { title, indexItems, compendium };
  }

  async function generateTravelDiaryPdf() {
    const ui = ensureDiaryState();
    const items = ui.travelItems.slice().sort((a, b) => String(a.dateKey).localeCompare(String(b.dateKey)));
    if (!items.length) {
      ctx.toast('Marca al menos 1 ruta («☐ Viaje», hasta 10) para el Diario de Viaje.');
      return;
    }
    if (!global.RoutePdfEngine || typeof global.RoutePdfEngine.generateTravelDiaryPdfBlob !== 'function') {
      ctx.toast('Generador de Diario de Viaje no disponible.');
      return;
    }
    const libPois = ctx.getEnrichedLibraryPoisForExport ? ctx.getEnrichedLibraryPoisForExport() : [];
    const galleryPhotos = await resolveGalleryPhotosForExport();
    const grouped = new Map();
    items.forEach((it) => {
      const e = resolveTravelItemEntry(it);
      if (!e) return;
      if (!grouped.has(it.dateKey)) grouped.set(it.dateKey, []);
      const snap = buildScopedSnapshot(e.route, e.exec, e.exec ? 'current_only' : 'route_only');
      grouped.get(it.dateKey).push({
        routeSnapshot: snap,
        analyzed: snap.analyzed || null,
        libraryPois: libPois,
        galleryPhotos,
        health: snap.health || null,
        dirPoints: snap.dirPoints || []
      });
    });
    const daysSpec = Array.from(grouped.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([dateKey, routes]) => ({ dateKey, routes }));
    if (!daysSpec.length) {
      ctx.toast('Las rutas seleccionadas ya no están disponibles.');
      return;
    }

    const parsed = travelAiParsed || parseTravelAiResponse(ui.travelAiRaw || '');
    const title = (parsed && parsed.title) || `Diario de Viaje (${daysSpec[0].dateKey} – ${daysSpec[daysSpec.length - 1].dateKey})`;
    const progWrap = $('diaryTravelProgress');
    const progBar = $('diaryTravelProgressBar');
    const progTxt = $('diaryTravelProgressText');
    const showProg = (pct, msg) => {
      if (progWrap) progWrap.style.display = 'block';
      if (progBar) progBar.style.width = `${Math.max(4, Math.min(100, pct))}%`;
      if (progTxt) progTxt.textContent = msg || '';
    };

    try {
      showProg(4, 'Iniciando Diario de Viaje...');
      const res = await global.RoutePdfEngine.generateTravelDiaryPdfBlob({
        title,
        dateFrom: daysSpec[0].dateKey,
        dateTo: daysSpec[daysSpec.length - 1].dateKey,
        days: daysSpec,
        aiCompendiumMarkdown: (parsed && parsed.compendium) || '',
        aiIndexItems: (parsed && parsed.indexItems) || []
      }, {
        mapLayer: ctx.getActiveTileKey ? ctx.getActiveTileKey() : 'osm',
        onProgress: showProg
      });
      const fn = `${daysSpec[0].dateKey}_${slugify(title)}.pdf`;
      await persistDiaryBlob(res.blob, 'viajes', fn, 'application/pdf', 'pdf', daysSpec[daysSpec.length - 1].dateKey);
      travelLastBlob = res.blob;
      travelLastFilename = fn;
      showProg(100, `✅ Guardado (${res.pageCount} pág.): viajes/${fn}`);
      if ($('diaryTravelDoneBtns')) $('diaryTravelDoneBtns').style.display = 'flex';
      ctx.toast(`📘 Diario de Viaje PDF listo (${res.pageCount} pág.)`, 3600);
    } catch (err) {
      showProg(0, `Error: ${err && err.message ? err.message : String(err)}`);
      ctx.toast('Error generando Diario de Viaje: ' + (err && err.message ? err.message : String(err)), 4000);
    }
  }

  /* ========================================================================
     SHARED NAVIGATION & MINI-TIMELINE
     ======================================================================== */
  function navigateDiaryDate(dateKey) {
    const ui = ensureDiaryState();
    ui.selectedDate = dateKey;
    ui.calendarMonth = dateKey.slice(0, 7);
    if (ctx && ctx.savePersistedState) ctx.savePersistedState();
    renderDiaryPanel();
    if (ctx.getState().chartMode === 'diary') renderDiaryBottomBar();
    renderDiaryDayOnMap(dateKey, true);
  }

  function renderMiniTimelineHtml(entries) {
    const stops = collectDayMiniStops(entries);
    if (!stops.length) return '';
    return `<div class="diary-mini-timeline">${stops.slice(0, 12).map((st, i) => `
      <div class="diary-stop-node" data-diary-focus="${escapeAttr(st.lat)},${escapeAttr(st.lon)}" title="${escapeAttr(st.name)}">
        <div class="diary-stop-thumb-wrap">
          ${st.photo ? `<img class="diary-stop-thumb" src="${escapeAttr(st.photo)}" alt="${escapeAttr(st.name)}" />` : `<span class="diary-stop-ico">${st.icon}</span>`}
          <span class="diary-stop-num">${i + 1}</span>
        </div>
        <div class="diary-stop-lbl">${escapeHtml(st.name)}</div>
      </div>`).join('')}</div>`;
  }

  function renderPhotoStripHtml(entries) {
    const photos = collectDayPhotos(entries);
    if (!photos.length) return '';
    return `<div class="route-photo-strip" style="margin-top:6px">${photos.slice(0, 16).map((ph) => `
      <img src="${escapeAttr(ph.src)}" alt="${escapeAttr(ph.caption)}" data-lb-title="${escapeAttr(ph.caption)}" data-lb-src="${escapeAttr(ph.src)}" onclick="window.__openDirectPhotoLightbox && window.__openDirectPhotoLightbox(this.getAttribute('data-lb-title'), this.getAttribute('data-lb-src'))" />`).join('')}</div>`;
  }

  function renderArtifactsListHtml(dateKey) {
    const idx = getDiaryIndex();
    const rec = idx[dateKey] || { pdfs: [], videos: [] };
    const pdfs = Array.isArray(rec.pdfs) ? rec.pdfs : [];
    const videos = Array.isArray(rec.videos) ? rec.videos : [];
    if (!pdfs.length && !videos.length) return '';
    const renderItem = (it, mime, icon) => `
      <div class="diary-artifact-row">
        <div class="diary-artifact-info">
          <strong>${icon} ${escapeHtml(it.name || 'Archivo')}</strong>
          <small class="mono">${escapeHtml(it.displayPath || it.subDir || '')}</small>
        </div>
        ${it.uri ? `
        <div style="display:flex;gap:4px;flex-shrink:0">
          <button type="button" class="btn btn-secondary btn-sm" data-diary-open-uri="${escapeAttr(it.uri)}" data-diary-mime="${escapeAttr(mime)}" style="padding:3px 7px;font-size:10.5px">Abrir</button>
          <button type="button" class="btn btn-primary btn-sm" data-diary-share-uri="${escapeAttr(it.uri)}" data-diary-mime="${escapeAttr(mime)}" data-diary-title="${escapeAttr(it.name || 'Diario')}" style="padding:3px 7px;font-size:10.5px">📤</button>
        </div>` : `<span class="mono" style="font-size:10px;color:var(--ink-muted)">Guardado</span>`}
      </div>`;
    return `<div style="margin-top:8px;display:flex;flex-direction:column;gap:4px">
      ${pdfs.map((p) => renderItem(p, 'application/pdf', '📄')).join('')}
      ${videos.map((v) => renderItem(v, 'video/mp4', '🎬')).join('')}
    </div>`;
  }

  /* ========================================================================
     TOP TAB: 📔 Diario (#diaryPanelBody)
     ======================================================================== */
  function renderDiaryPanel() {
    const body = $('diaryPanelBody');
    if (!body || !ctx) return;
    refreshNativeDiaryIndex();
    const ui = ensureDiaryState();
    const selectedDate = ui.selectedDate || getTodayKey();
    const todayKey = getTodayKey();
    const calYM = ui.calendarMonth || selectedDate.slice(0, 7);
    const [yr, mo] = calYM.split('-').map(Number);
    const byDate = collectDiaryEntriesByDate();
    const { prevDate, nextDate } = getAdjacentDiaryDates(selectedDate, byDate);
    const idx = getDiaryIndex();
    const dayEntries = byDate.get(selectedDate) || [];
    const tripDatesSet = new Set(ui.travelItems.map((it) => it.dateKey));

    const firstOfMonth = new Date(yr, mo - 1, 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(yr, mo, 0).getDate();
    const cellsHtml = [];
    for (let b = 0; b < startOffset; b++) cellsHtml.push('<div class="diary-cal-cell is-empty"></div>');
    for (let d = 1; d <= daysInMonth; d++) {
      const dk = `${yr}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const hasRoutes = byDate.has(dk);
      const dIdx = idx[dk] || {};
      const hasPdf = Array.isArray(dIdx.pdfs) && dIdx.pdfs.length > 0;
      const hasVid = Array.isArray(dIdx.videos) && dIdx.videos.length > 0;
      const cls = [
        'diary-cal-cell',
        hasRoutes ? 'has-route' : '',
        dk === selectedDate ? 'is-selected' : '',
        dk === todayKey ? 'is-today' : '',
        tripDatesSet.has(dk) ? 'is-trip-picked' : ''
      ].filter(Boolean).join(' ');
      cellsHtml.push(`
        <button type="button" class="${cls}" data-diary-cal-date="${dk}">
          <span class="diary-cal-num">${d}</span>
          <span class="diary-cal-dots">
            ${hasRoutes ? '<i class="diary-dot-route" title="Con ruta/recorrido"></i>' : ''}
            ${hasPdf ? '<i class="diary-dot-pdf" title="PDF generado">📄</i>' : ''}
            ${hasVid ? '<i class="diary-dot-vid" title="Vídeo generado">🎬</i>' : ''}
          </span>
        </button>`);
    }

    const dayCardsHtml = dayEntries.length
      ? dayEntries.map((ent, ei) => {
          const r = ent.route;
          const ex = ent.exec;
          const title = ex ? `${ex.name || r.name}` : r.name;
          const km = ex && ex.stats ? Number(ex.stats.distanceKm || 0) : Number((r.analyzed && r.analyzed.stats && r.analyzed.stats.distanceKm) || 0);
          const inTrip = isRouteInTravel(selectedDate, r.id, ex ? ex.id : '');
          return `<div class="diary-route-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
              <strong style="font-size:12.5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${ex ? '🏃' : '🗺'} ${escapeHtml(title)}</strong>
              <span class="mono" style="font-size:10.5px;color:var(--ink-muted);flex-shrink:0">${km.toFixed(1)} km</span>
            </div>
            <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px">
              <button type="button" class="btn ${inTrip ? 'btn-primary' : 'btn-secondary'} btn-sm" data-diary-toggle-trip-route="${ei}" style="padding:3px 7px;font-size:10.5px" title="Incluir o quitar esta ruta del Diario de Viaje">${inTrip ? '☑️ En viaje' : '☐ Viaje'}</button>
              <button type="button" class="btn btn-primary btn-sm" data-diary-gen-pdf="${ei}" style="padding:3px 7px;font-size:10.5px">📄 PDF</button>
              <button type="button" class="btn btn-secondary btn-sm" data-diary-gen-vid="${ei}" style="padding:3px 7px;font-size:10.5px">🎬 Vídeo</button>
              <button type="button" class="btn btn-secondary btn-sm" data-diary-open-route="${escapeAttr(r.id)}" data-diary-open-exec="${escapeAttr(ex ? ex.id : '')}" style="padding:3px 7px;font-size:10.5px">↗ Abrir</button>
            </div>
          </div>`;
        }).join('')
      : `<div style="font-size:11.5px;color:var(--ink-muted);text-align:center;padding:8px 0">Sin rutas ni recorridos en el <strong>${escapeHtml(selectedDate)}</strong>.</div>`;

    const tripChipsHtml = ui.travelItems.length
      ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin:6px 0">${ui.travelItems.map((it) => `<button type="button" class="poi-route-chip" data-diary-rm-trip="${escapeAttr(it.key)}">${escapeHtml(it.dateKey)} · ${escapeHtml(String(it.label).slice(0, 22))} ✕</button>`).join('')}</div>`
      : `<div style="font-size:10.5px;color:var(--ink-muted);margin:4px 0">Pulsa «☐ Viaje» en las rutas que quieras unir (máx. ${MAX_TRAVEL_ITEMS}).</div>`;

    const cfg = getDiaryStorageConfig();

    body.innerHTML = `
      <div class="panel-card" style="padding:9px 10px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px">
          <div style="display:flex;align-items:center;gap:4px">
            <button type="button" class="btn btn-ghost btn-sm" id="btnDiaryCalMonthPrev" style="padding:2px 6px;font-size:11px" title="Mes anterior en calendario">‹</button>
            <strong style="font-size:13px">📔 ${MONTH_NAMES[mo - 1]} ${yr}</strong>
            <button type="button" class="btn btn-ghost btn-sm" id="btnDiaryCalMonthNext" style="padding:2px 6px;font-size:11px" title="Mes siguiente en calendario">›</button>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btnDiaryToggleCal" style="padding:3px 8px;font-size:10.5px">${ui.calendarCollapsed ? '📅 Ver cal.' : '▴ Ocultar cal.'}</button>
        </div>
        <div class="diary-simple-nav" style="margin-bottom:6px">
          <button type="button" class="btn btn-secondary btn-sm" id="btnDiaryPrevEntry" ${!prevDate ? 'disabled' : ''}>◀ Anterior</button>
          <input type="date" class="input mono" id="diaryTopDatePicker" value="${escapeAttr(selectedDate)}" aria-label="Fecha diario" />
          <button type="button" class="btn btn-ochre btn-sm" id="btnDiaryToday">Hoy</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnDiaryNextEntry" ${!nextDate ? 'disabled' : ''}>Próxima ▶</button>
        </div>
        ${ui.calendarCollapsed ? '' : `
          <div class="diary-cal-weekdays">${WEEK_DAYS.map((w) => `<span>${w}</span>`).join('')}</div>
          <div class="diary-cal-grid">${cellsHtml.join('')}</div>
          <div class="diary-cal-legend">
            <span><i class="diary-dot-route"></i> Ruta</span>
            <span>📄 PDF</span>
            <span>🎬 Vídeo</span>
            <span>☑️ Viaje</span>
          </div>
        `}
        <div class="mono" style="font-size:10px;color:var(--ink-muted);margin-top:5px">📁 ${escapeHtml(cfg.effectivePath)}/</div>
      </div>

      <div class="panel-card" style="padding:9px 10px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px">
          <strong style="font-size:12.5px">📅 ${escapeHtml(selectedDate)} (${dayEntries.length})</strong>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px">${dayCardsHtml}</div>
        ${renderMiniTimelineHtml(dayEntries)}
        ${renderPhotoStripHtml(dayEntries)}
        ${renderArtifactsListHtml(selectedDate)}
      </div>

      <div class="panel-card" style="padding:9px 10px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
          <strong style="font-size:12.5px">📘 Diario de Viaje (${ui.travelItems.length}/${MAX_TRAVEL_ITEMS} rutas)</strong>
          ${ui.travelItems.length ? `<button type="button" class="btn btn-ghost btn-sm" id="btnDiaryClearTrip" style="padding:2px 6px;font-size:10.5px">Limpiar</button>` : ''}
        </div>
        ${tripChipsHtml}
        <textarea id="diaryTravelInstructions" class="input" rows="2" placeholder="Instrucciones para la IA (ej: tono aventurero, destaca miradores y gastronomía)..." style="width:100%;font-size:11.5px;margin-top:4px;resize:vertical">${escapeHtml(ui.travelInstructions || '')}</textarea>
        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">
          <button type="button" class="btn btn-secondary btn-sm" id="btnDiaryTravelAi" style="flex:1">🤖 Compendio IA</button>
          <button type="button" class="btn btn-primary btn-sm" id="btnDiaryTravelGenerate" style="flex:1">📘 Generar PDF Viaje</button>
        </div>
        <details style="margin-top:6px" ${ui.travelAiRaw ? 'open' : ''}>
          <summary style="font-size:11px;font-weight:600;color:var(--ink-secondary);cursor:pointer">📥 Pegar respuesta de la IA (opcional)</summary>
          <textarea id="diaryTravelAiReturn" class="input mono" rows="3" placeholder="Pega aquí el bloque GEODATA_TRAVEL_DIARY devuelto por la IA..." style="width:100%;font-size:10.5px;margin-top:4px">${escapeHtml(ui.travelAiRaw || '')}</textarea>
          <div style="display:flex;gap:5px;margin-top:4px">
            <button type="button" class="btn btn-secondary btn-sm" id="btnDiaryTravelPasteClip" style="font-size:10.5px;padding:3px 7px">📋 Leer portapapeles</button>
            <button type="button" class="btn btn-primary btn-sm" id="btnDiaryTravelApplyAi" style="font-size:10.5px;padding:3px 7px">✓ Aplicar</button>
          </div>
        </details>
        <div id="diaryTravelProgress" class="diary-progress-box" style="display:none;margin-top:7px">
          <div class="diary-progress-track"><div class="diary-progress-fill" id="diaryTravelProgressBar"></div></div>
          <div class="mono" id="diaryTravelProgressText" style="font-size:10.5px;margin-top:4px"></div>
        </div>
        <div id="diaryTravelDoneBtns" style="display:${travelLastBlob ? 'flex' : 'none'};gap:6px;margin-top:6px">
          <button type="button" class="btn btn-primary btn-sm" id="btnDiaryTravelShare" style="flex:1">📤 Compartir Viaje</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnDiaryTravelDownload" style="flex:1">⬇ Descargar</button>
        </div>
      </div>
    `;

    // Bindings
    if ($('btnDiaryCalMonthPrev')) $('btnDiaryCalMonthPrev').addEventListener('click', () => {
      ui.calendarMonth = shiftDateKey(`${calYM}-15`, { months: -1 }).slice(0, 7);
      renderDiaryPanel();
    });
    if ($('btnDiaryCalMonthNext')) $('btnDiaryCalMonthNext').addEventListener('click', () => {
      ui.calendarMonth = shiftDateKey(`${calYM}-15`, { months: 1 }).slice(0, 7);
      renderDiaryPanel();
    });
    if ($('btnDiaryToggleCal')) $('btnDiaryToggleCal').addEventListener('click', () => {
      ui.calendarCollapsed = !ui.calendarCollapsed;
      if (ctx.savePersistedState) ctx.savePersistedState();
      renderDiaryPanel();
    });
    if ($('btnDiaryPrevEntry')) $('btnDiaryPrevEntry').addEventListener('click', () => { if (prevDate) navigateDiaryDate(prevDate); });
    if ($('btnDiaryNextEntry')) $('btnDiaryNextEntry').addEventListener('click', () => { if (nextDate) navigateDiaryDate(nextDate); });
    if ($('btnDiaryToday')) $('btnDiaryToday').addEventListener('click', () => navigateDiaryDate(getTodayKey()));
    if ($('diaryTopDatePicker')) $('diaryTopDatePicker').addEventListener('change', (e) => { if (e.target.value) navigateDiaryDate(e.target.value); });
    body.querySelectorAll('[data-diary-cal-date]').forEach((btn) => {
      btn.addEventListener('click', () => navigateDiaryDate(btn.dataset.diaryCalDate));
    });
    body.querySelectorAll('[data-diary-toggle-trip-route]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ent = dayEntries[Number(btn.dataset.diaryToggleTripRoute)];
        if (ent) toggleTravelRoute(selectedDate, ent.route.id, ent.exec ? ent.exec.id : '', (ent.exec && ent.exec.name) || ent.route.name);
      });
    });
    if ($('btnDiaryClearTrip')) $('btnDiaryClearTrip').addEventListener('click', () => {
      ui.travelItems = [];
      if (ctx.savePersistedState) ctx.savePersistedState();
      renderDiaryPanel();
      if (ctx.getState().chartMode === 'diary') renderDiaryBottomBar();
    });
    body.querySelectorAll('[data-diary-rm-trip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.diaryRmTrip;
        ui.travelItems = ui.travelItems.filter((x) => x.key !== key);
        if (ctx.savePersistedState) ctx.savePersistedState();
        renderDiaryPanel();
        if (ctx.getState().chartMode === 'diary') renderDiaryBottomBar();
      });
    });
    body.querySelectorAll('[data-diary-gen-pdf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ent = dayEntries[Number(btn.dataset.diaryGenPdf)];
        if (ent) openRouteDiaryModal(ent.route, ent.exec || null, 'pdf');
      });
    });
    body.querySelectorAll('[data-diary-gen-vid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ent = dayEntries[Number(btn.dataset.diaryGenVid)];
        if (ent) openRouteDiaryModal(ent.route, ent.exec || null, 'video');
      });
    });
    body.querySelectorAll('[data-diary-open-route]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (ctx.openRouteById) ctx.openRouteById(btn.dataset.diaryOpenRoute, btn.dataset.diaryOpenExec || null);
      });
    });
    body.querySelectorAll('[data-diary-focus]').forEach((el) => {
      el.addEventListener('click', () => {
        const [lat, lon] = String(el.dataset.diaryFocus || '').split(',').map(Number);
        const m = ctx.getMap && ctx.getMap();
        if (m && Number.isFinite(lat) && Number.isFinite(lon)) m.setView([lat, lon], Math.max(m.getZoom(), 15));
      });
    });
    body.querySelectorAll('[data-diary-open-uri]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const br = getNativeBridge();
        if (br && br.openOrShareDiaryFile) br.openOrShareDiaryFile(btn.dataset.diaryOpenUri, btn.dataset.diaryMime || 'application/pdf', false, 'Abrir diario');
      });
    });
    body.querySelectorAll('[data-diary-share-uri]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const br = getNativeBridge();
        if (br && br.openOrShareDiaryFile) br.openOrShareDiaryFile(btn.dataset.diaryShareUri, btn.dataset.diaryMime || 'application/pdf', true, btn.dataset.diaryTitle || 'Diario');
      });
    });
    if ($('diaryTravelInstructions')) {
      $('diaryTravelInstructions').addEventListener('input', (e) => { ui.travelInstructions = e.target.value || ''; });
    }
    if ($('btnDiaryTravelAi')) {
      $('btnDiaryTravelAi').addEventListener('click', async () => {
        if (!ui.travelItems.length) { ctx.toast('Marca primero las rutas del viaje (máx. 10).'); return; }
        const prompt = buildTravelAiPrompt(ui.travelItems, ui.travelInstructions || '');
        try { if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(prompt); } catch (_) {}
        if (ctx.openAiWithPrompt) ctx.openAiWithPrompt(prompt, 'Compendio Diario de Viaje');
        else ctx.toast('📋 Prompt copiado al portapapeles. Pégalo en tu IA.', 3500);
      });
    }
    if ($('btnDiaryTravelPasteClip')) {
      $('btnDiaryTravelPasteClip').addEventListener('click', async () => {
        try {
          const clip = navigator.clipboard && navigator.clipboard.readText ? await navigator.clipboard.readText() : '';
          if (clip && $('diaryTravelAiReturn')) {
            $('diaryTravelAiReturn').value = clip;
            ui.travelAiRaw = clip;
            travelAiParsed = parseTravelAiResponse(clip);
            if (ctx.savePersistedState) ctx.savePersistedState();
            ctx.toast('✓ Respuesta de IA aplicada al Diario de Viaje.');
          }
        } catch (_) {
          ctx.toast('Pega el texto manualmente en el recuadro.');
        }
      });
    }
    if ($('btnDiaryTravelApplyAi')) {
      $('btnDiaryTravelApplyAi').addEventListener('click', () => {
        const val = ($('diaryTravelAiReturn') && $('diaryTravelAiReturn').value) || '';
        ui.travelAiRaw = val;
        travelAiParsed = parseTravelAiResponse(val);
        if (ctx.savePersistedState) ctx.savePersistedState();
        ctx.toast(travelAiParsed ? '✓ Compendio e índice guardados para el PDF.' : 'Texto vacío.');
      });
    }
    if ($('btnDiaryTravelGenerate')) $('btnDiaryTravelGenerate').addEventListener('click', generateTravelDiaryPdf);
    if ($('btnDiaryTravelShare')) {
      $('btnDiaryTravelShare').addEventListener('click', () => {
        if (travelLastBlob && ctx.triggerNativeOrWebShare) ctx.triggerNativeOrWebShare(travelLastBlob, travelLastFilename, 'application/pdf', 'Diario de Viaje geoData');
      });
    }
    if ($('btnDiaryTravelDownload')) {
      $('btnDiaryTravelDownload').addEventListener('click', () => {
        if (travelLastBlob && ctx.triggerBlobDownload) ctx.triggerBlobDownload(travelLastBlob, travelLastFilename);
      });
    }
  }

  /* ========================================================================
     BOTTOM TAB: 📔 Diario (#diaryTelemetryPanel) — Simplified Nav & Swipe
     ======================================================================== */
  function renderDiaryBottomBar() {
    const panel = $('diaryTelemetryPanel');
    if (!panel || !ctx) return;
    const ui = ensureDiaryState();
    const selectedDate = ui.selectedDate || getTodayKey();
    const byDate = collectDiaryEntriesByDate();
    const { prevDate, nextDate } = getAdjacentDiaryDates(selectedDate, byDate);
    const entries = byDate.get(selectedDate) || [];
    const totalKm = entries.reduce((acc, e) => {
      const k = (e.exec && e.exec.stats && Number(e.exec.stats.distanceKm)) ||
        (e.route && e.route.analyzed && e.route.analyzed.stats && Number(e.route.analyzed.stats.distanceKm)) || 0;
      return acc + k;
    }, 0);
    const singleInTrip = entries.length === 1 ? isRouteInTravel(selectedDate, entries[0].route.id, entries[0].exec ? entries[0].exec.id : '') : false;
    const summaryText = entries.length
      ? `${selectedDate} · ${entries.length} ruta${entries.length === 1 ? '' : 's'} · ${totalKm.toFixed(1)} km`
      : `${selectedDate} · Sin rutas`;

    const multiTripChipsHtml = entries.length > 1
      ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px">${entries.map((ent, ei) => {
          const lbl = (ent.exec && ent.exec.name) || ent.route.name;
          const inT = isRouteInTravel(selectedDate, ent.route.id, ent.exec ? ent.exec.id : '');
          return `<button type="button" class="btn ${inT ? 'btn-primary' : 'btn-secondary'} btn-sm" data-btm-diary-trip-idx="${ei}" style="padding:2px 6px;font-size:10px">${inT ? '☑️' : '☐'} ${escapeHtml(String(lbl).slice(0, 18))}</button>`;
        }).join('')}</div>`
      : '';

    panel.innerHTML = `
      <div class="crono-bottom-wrap">
        <div class="crono-bottom-head">
          <strong style="font-size:12px;color:var(--ink-primary)">📔 ${escapeHtml(summaryText)}</strong>
          <div class="crono-bottom-actions">
            ${entries.length === 1 ? `<button type="button" class="btn ${singleInTrip ? 'btn-primary' : 'btn-secondary'} btn-sm" id="btnBottomDiaryTrip" style="padding:4px 7px;font-size:10.5px">${singleInTrip ? '☑️' : '☐'} Viaje (${ui.travelItems.length})</button>` : ''}
            <button type="button" class="btn btn-primary btn-sm" id="btnBottomDiaryPdf" ${!entries.length ? 'disabled' : ''} style="padding:4px 7px;font-size:10.5px">📄 PDF</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btnBottomDiaryVid" ${!entries.length ? 'disabled' : ''} style="padding:4px 7px;font-size:10.5px">🎬 Vídeo</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btnBottomDiaryFrame" ${!entries.length ? 'disabled' : ''} style="padding:4px 7px;font-size:10.5px">🗺</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btnBottomDiaryHide" style="padding:4px 7px;font-size:10.5px">🧹</button>
          </div>
        </div>
        <div class="diary-simple-nav">
          <button type="button" class="btn btn-secondary btn-sm" id="btnBottomDiaryPrevEntry" ${!prevDate ? 'disabled' : ''}>◀ Anterior</button>
          <input type="date" class="input mono" id="bottomDiaryDatePicker" value="${escapeAttr(selectedDate)}" aria-label="Fecha diario" />
          <button type="button" class="btn btn-ochre btn-sm" id="btnBottomDiaryToday">Hoy</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnBottomDiaryNextEntry" ${!nextDate ? 'disabled' : ''}>Próxima ▶</button>
        </div>
        ${multiTripChipsHtml}
        ${entries.length ? renderMiniTimelineHtml(entries) : ''}
      </div>
    `;

    // Swipe left/right jumps to Anterior / Próxima entry date
    if (!panel._diarySwipeBound) {
      panel._diarySwipeBound = true;
      let swX = null;
      let swY = null;
      let swT = 0;
      panel.addEventListener('touchstart', (ev) => {
        if (!ev.touches || ev.touches.length !== 1) { swX = null; return; }
        swX = ev.touches[0].clientX;
        swY = ev.touches[0].clientY;
        swT = Date.now();
      }, { passive: true });
      panel.addEventListener('touchend', (ev) => {
        if (window.__geoSlideHelpActive || swX === null || !ev.changedTouches || ev.changedTouches.length !== 1) { swX = null; return; }
        const dx = ev.changedTouches[0].clientX - swX;
        const dy = ev.changedTouches[0].clientY - swY;
        const dt = Date.now() - swT;
        swX = null;
        if (dt <= 1000 && Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.35) {
          const curUi = ensureDiaryState();
          const adj = getAdjacentDiaryDates(curUi.selectedDate || getTodayKey(), collectDiaryEntriesByDate());
          const target = dx < 0 ? adj.prevDate : adj.nextDate;
          if (target) navigateDiaryDate(target);
        }
      }, { passive: true });
    }

    if ($('bottomDiaryDatePicker')) $('bottomDiaryDatePicker').addEventListener('change', (e) => { if (e.target.value) navigateDiaryDate(e.target.value); });
    if ($('btnBottomDiaryPrevEntry')) $('btnBottomDiaryPrevEntry').addEventListener('click', () => { if (prevDate) navigateDiaryDate(prevDate); });
    if ($('btnBottomDiaryNextEntry')) $('btnBottomDiaryNextEntry').addEventListener('click', () => { if (nextDate) navigateDiaryDate(nextDate); });
    if ($('btnBottomDiaryToday')) $('btnBottomDiaryToday').addEventListener('click', () => navigateDiaryDate(getTodayKey()));
    if ($('btnBottomDiaryTrip')) $('btnBottomDiaryTrip').addEventListener('click', () => {
      if (entries[0]) toggleTravelRoute(selectedDate, entries[0].route.id, entries[0].exec ? entries[0].exec.id : '', (entries[0].exec && entries[0].exec.name) || entries[0].route.name);
    });
    panel.querySelectorAll('[data-btm-diary-trip-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ent = entries[Number(btn.dataset.btmDiaryTripIdx)];
        if (ent) toggleTravelRoute(selectedDate, ent.route.id, ent.exec ? ent.exec.id : '', (ent.exec && ent.exec.name) || ent.route.name);
      });
    });
    if ($('btnBottomDiaryPdf')) $('btnBottomDiaryPdf').addEventListener('click', () => { if (entries[0]) openRouteDiaryModal(entries[0].route, entries[0].exec || null, 'pdf'); });
    if ($('btnBottomDiaryVid')) $('btnBottomDiaryVid').addEventListener('click', () => { if (entries[0]) openRouteDiaryModal(entries[0].route, entries[0].exec || null, 'video'); });
    if ($('btnBottomDiaryFrame')) $('btnBottomDiaryFrame').addEventListener('click', () => renderDiaryDayOnMap(selectedDate, true));
    if ($('btnBottomDiaryHide')) $('btnBottomDiaryHide').addEventListener('click', clearDiaryMapLayer);
  }

  /* ========================================================================
     SETTINGS & MODAL BINDINGS
     ======================================================================== */
  function syncDiarySettingsUI() {
    const cfg = getDiaryStorageConfig();
    const inp = $('inputDiaryDirPath');
    const statusEl = $('diaryDirStatusText');
    if (inp && document.activeElement !== inp) inp.value = cfg.diaryDirPath || '';
    if (statusEl) {
      if (cfg.diaryDirPath && cfg.hasDiaryTree) {
        statusEl.innerHTML = `✅ Carpeta propia autorizada: <strong>${escapeHtml(cfg.diaryDirPath)}</strong> (fotos escaneadas para Google Fotos)`;
      } else if (cfg.diaryDirPath) {
        statusEl.innerHTML = `📁 Ruta indicada: <code>${escapeHtml(cfg.diaryDirPath)}</code> · pulsa <strong>Autorizar</strong> para conceder acceso.`;
      } else {
        statusEl.innerHTML = `Por defecto en carpeta de copia: <strong>${escapeHtml(cfg.effectivePath)}</strong> (subcarpeta por día_ruta).`;
      }
    }
  }

  function bindModalEvents() {
    if ($('btnCloseRouteDiaryModal')) $('btnCloseRouteDiaryModal').addEventListener('click', closeRouteDiaryModal);
    const ov = $('routeDiaryOverlay');
    if (ov) ov.addEventListener('click', (e) => { if (e.target === ov) closeRouteDiaryModal(); });
    document.querySelectorAll('[data-diary-out-mode]').forEach((b) => {
      b.addEventListener('click', () => switchModalOutputMode(b.dataset.diaryOutMode));
    });
    if ($('diaryPoiScopeSelect')) {
      $('diaryPoiScopeSelect').addEventListener('change', (e) => {
        const { route, exec } = getActiveModalTarget();
        if (route) renderModalCommentsList(route, exec, e.target.value);
        if (modalState.activeMode === 'video') updateVideoEstimateUI();
      });
    }
    if ($('btnDiaryCommentsAll')) {
      $('btnDiaryCommentsAll').addEventListener('click', () => {
        document.querySelectorAll('.diary-cmt-chk').forEach((c) => { c.checked = true; });
        updateContentSelectSummary();
        if (modalState.activeMode === 'video') updateVideoEstimateUI();
      });
    }
    if ($('btnDiaryCommentsNone')) {
      $('btnDiaryCommentsNone').addEventListener('click', () => {
        document.querySelectorAll('.diary-cmt-chk').forEach((c) => { c.checked = false; });
        updateContentSelectSummary();
        if (modalState.activeMode === 'video') updateVideoEstimateUI();
      });
    }
    if ($('diaryCommentsChecklist')) {
      $('diaryCommentsChecklist').addEventListener('change', () => {
        updateContentSelectSummary();
        if (modalState.activeMode === 'video') updateVideoEstimateUI();
      });
    }
    ['chkDiaryIncMap', 'chkDiaryIncElevation', 'chkDiaryIncTimeline', 'chkDiaryIncPois', 'chkDiaryIncPhotos', 'chkDiaryIncComments', 'chkDiaryIncHealth', 'chkDiaryIncTurns'].forEach((id) => {
      const el = $(id);
      if (el) {
        el.addEventListener('change', () => {
          updateContentSelectSummary();
          if (modalState.activeMode === 'video') updateVideoEstimateUI();
        });
      }
    });
    if ($('btnDiaryGeneratePdf')) $('btnDiaryGeneratePdf').addEventListener('click', handleGenerateRouteDiaryPdf);
    if ($('btnDiaryGenerateVideo')) $('btnDiaryGenerateVideo').addEventListener('click', () => handleGenerateRouteDiaryVideo(false));
    if ($('btnDiaryGenerateVideoAi')) $('btnDiaryGenerateVideoAi').addEventListener('click', () => handleGenerateRouteDiaryVideo(true));

    // AI Video / PPT Director buttons
    if ($('btnDiaryVideoSendAi')) {
      $('btnDiaryVideoSendAi').addEventListener('click', async () => {
        const { route, exec } = getActiveModalTarget();
        if (!route) return;
        const prompt = await buildVideoAiPrompt(route, exec);
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(prompt);
          }
        } catch (_) {}
        if ($('diaryVideoAiReturnWrap')) $('diaryVideoAiReturnWrap').style.display = 'block';
        if (ctx && ctx.openAiWithPrompt) {
          ctx.openAiWithPrompt(prompt, 'Director Vídeo / PPT');
        } else if (ctx && ctx.toast) {
          ctx.toast('📋 Prompt de Vídeo / PPT copiado al portapapeles.', 3500);
        }
      });
    }
    if ($('btnDiaryVideoApplyAi')) {
      $('btnDiaryVideoApplyAi').addEventListener('click', async () => {
        if ($('diaryVideoAiReturnWrap')) $('diaryVideoAiReturnWrap').style.display = 'block';
        const ta = $('diaryVideoAiReturn');
        let text = (ta && ta.value.trim()) || '';
        if (!text && navigator.clipboard && navigator.clipboard.readText) {
          try {
            text = (await navigator.clipboard.readText()) || '';
            if (ta && text) ta.value = text;
          } catch (_) {}
        }
        if (text) {
          applyAiVideoScript(text, false);
        } else if (ctx && ctx.toast) {
          ctx.toast('Pega la respuesta de la IA en el cuadro y pulsa «Aplicar guión IA».', 3200);
        }
      });
    }
    if ($('btnDiaryVideoParseAi')) {
      $('btnDiaryVideoParseAi').addEventListener('click', () => {
        const ta = $('diaryVideoAiReturn');
        applyAiVideoScript(ta ? ta.value : '', false);
      });
    }
    if ($('btnDiaryVideoClearAi')) {
      $('btnDiaryVideoClearAi').addEventListener('click', () => {
        clearAiVideoScript();
        if ($('diaryVideoAiReturn')) $('diaryVideoAiReturn').value = '';
        if (ctx && ctx.toast) ctx.toast('Guión IA quitado. Volviendo al modo automático.');
      });
    }

    // Phase 2 Video controls
    ['chkDiaryVideoAutoDur', 'diaryVideoDurationRange', 'diaryVideoDetailRange', 'diaryVideoVoiceSelect', 'diaryVideoSpeedRange'].forEach((id) => {
      const el = $(id);
      if (el) {
        el.addEventListener('input', updateVideoEstimateUI);
        el.addEventListener('change', updateVideoEstimateUI);
      }
    });
    if ($('btnDiaryPreviewVoice')) {
      $('btnDiaryPreviewVoice').addEventListener('click', () => {
        const opts = readVideoOptionsFromUI();
        if (opts.voiceId === 'none') {
          if (ctx && ctx.toast) ctx.toast('Has elegido «Sin voz». Selecciona una voz para probarla.');
          return;
        }
        const { route } = getActiveModalTarget();
        const sampleText = route && route.name
          ? `Bienvenidos a ${route.name}. Un recorrido para descubrir sus paisajes, rincones e historia.`
          : 'Bienvenidos. Un recorrido para descubrir los paisajes, rincones e historia del camino.';
        const btn = $('btnDiaryPreviewVoice');
        const br = getNativeBridge();
        if (br && typeof br.previewDiaryVoice === 'function') {
          if (btn) { btn.disabled = true; btn.textContent = '⏳...'; }
          const cbId = `diary_prev_${Date.now()}`;
          window.__geoNativeCallbacks = window.__geoNativeCallbacks || {};
          window.__geoNativeCallbacks[cbId] = (res) => {
            if (btn) { btn.disabled = false; btn.textContent = '▶ Probar'; }
            try {
              const p = typeof res === 'string' ? JSON.parse(res) : res;
              if (!p || !p.ok) {
                const detail = p && p.voiceUsed ? ` (${p.voiceUsed})` : '';
                if (ctx && ctx.toast) ctx.toast(`No se pudo reproducir la prueba de voz${detail}.`, 4000);
              } else if (p.voiceUsed && ctx && ctx.toast) {
                ctx.toast(`🎙 ${p.voiceUsed}`, 3400);
              }
            } catch (_) {}
          };
          br.previewDiaryVoice(opts.voiceId, Number(opts.speechRate) || 0.95, sampleText, cbId);
        } else if (typeof window.speechSynthesis !== 'undefined') {
          try {
            window.speechSynthesis.cancel();
            const utt = new SpeechSynthesisUtterance(sampleText);
            utt.lang = 'es-ES';
            utt.rate = Number(opts.speechRate) || 0.95;
            window.speechSynthesis.speak(utt);
            if (ctx && ctx.toast) ctx.toast('Reproduciendo prueba en navegador (en la APK usa voz neuronal).', 2800);
          } catch (_) {}
        } else if (ctx && ctx.toast) {
          ctx.toast('La prueba de voz neuronal está disponible en la APK Android.');
        }
      });
    }
    document.querySelectorAll('input[name="diaryVideoQualityRadio"]').forEach((r) => {
      r.addEventListener('change', updateVideoEstimateUI);
    });
    if ($('btnDiaryPickMusic')) {
      $('btnDiaryPickMusic').addEventListener('click', () => {
        const br = getNativeBridge();
        if (br && typeof br.pickDiaryMusicFile === 'function') {
          const cbId = `diary_music_${Date.now()}`;
          window.__geoNativeCallbacks = window.__geoNativeCallbacks || {};
          window.__geoNativeCallbacks[cbId] = (res) => {
            try {
              const p = typeof res === 'string' ? JSON.parse(res) : res;
              if (p && p.ok && p.uri) {
                modalState.musicUri = p.uri;
                modalState.musicName = p.name || 'musica.mp3';
                if ($('diaryVideoMusicLabel')) $('diaryVideoMusicLabel').textContent = `🎵 ${modalState.musicName}`;
                if ($('btnDiaryClearMusic')) $('btnDiaryClearMusic').style.display = '';
              }
            } catch (_) {}
          };
          br.pickDiaryMusicFile(cbId);
        } else if ($('diaryVideoMusicInput')) {
          $('diaryVideoMusicInput').click();
        }
      });
    }
    if ($('diaryVideoMusicInput')) {
      $('diaryVideoMusicInput').addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (f) {
          modalState.musicName = f.name;
          if ($('diaryVideoMusicLabel')) $('diaryVideoMusicLabel').textContent = `🎵 ${f.name} (solo APK Android mezcla audio)`;
          if ($('btnDiaryClearMusic')) $('btnDiaryClearMusic').style.display = '';
        }
      });
    }
    if ($('btnDiaryClearMusic')) {
      $('btnDiaryClearMusic').addEventListener('click', () => {
        modalState.musicUri = '';
        modalState.musicName = '';
        if ($('diaryVideoMusicLabel')) $('diaryVideoMusicLabel').textContent = 'Sin música de fondo';
        if ($('btnDiaryClearMusic')) $('btnDiaryClearMusic').style.display = 'none';
      });
    }

    if ($('btnDiaryShareLastPdf')) {
      $('btnDiaryShareLastPdf').addEventListener('click', () => {
        const br = getNativeBridge();
        if (modalState.lastNativeUri && br && br.openOrShareDiaryFile) {
          br.openOrShareDiaryFile(modalState.lastNativeUri, modalState.lastMimeType, true, modalState.lastFilename);
        } else if (modalState.lastBlob && ctx.triggerNativeOrWebShare) {
          ctx.triggerNativeOrWebShare(modalState.lastBlob, modalState.lastFilename, modalState.lastMimeType, 'Diario geoData');
        }
      });
    }
    if ($('btnDiaryOpenLastPdf')) {
      $('btnDiaryOpenLastPdf').addEventListener('click', () => {
        const br = getNativeBridge();
        if (modalState.lastNativeUri && br && br.openOrShareDiaryFile) {
          br.openOrShareDiaryFile(modalState.lastNativeUri, modalState.lastMimeType, false, modalState.lastFilename);
        } else if (modalState.lastBlob && ctx.triggerBlobDownload) {
          ctx.triggerBlobDownload(modalState.lastBlob, modalState.lastFilename);
        }
      });
    }

    // Settings diary folder controls
    if ($('btnSaveDiaryDir')) {
      $('btnSaveDiaryDir').addEventListener('click', () => {
        const val = ($('inputDiaryDirPath') && $('inputDiaryDirPath').value.trim()) || '';
        const br = getNativeBridge();
        if (br && typeof br.setDiaryDirPath === 'function') br.setDiaryDirPath(val);
        const st = ctx.getState();
        if (!st.mapSettings) st.mapSettings = {};
        st.mapSettings.diaryDirPath = val;
        if (ctx.savePersistedState) ctx.savePersistedState();
        syncDiarySettingsUI();
        ctx.toast(val ? `📁 Carpeta de diario guardada: ${val}` : '📁 Diario volverá a guardarse en la carpeta de copia (/diario).', 3200);
      });
    }
    if ($('btnPickDiaryFolder')) {
      $('btnPickDiaryFolder').addEventListener('click', () => {
        const br = getNativeBridge();
        if (!br || typeof br.pickDiaryFolder !== 'function') {
          ctx.toast('En PC usa la descarga normal o escribe una ruta informativa.', 2800);
          return;
        }
        const cbId = `diary_pick_${Date.now()}`;
        window.__geoNativeCallbacks = window.__geoNativeCallbacks || {};
        window.__geoNativeCallbacks[cbId] = (rawJson) => {
          try {
            const res = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
            if (res && res.ok) {
              const st = ctx.getState();
              if (!st.mapSettings) st.mapSettings = {};
              st.mapSettings.diaryDirPath = res.diaryDirPath || '';
              if (ctx.savePersistedState) ctx.savePersistedState();
              syncDiarySettingsUI();
              ctx.toast(`✅ Carpeta de diario autorizada: ${res.diaryDirPath}`, 3500);
            }
          } catch (_) {}
          delete window.__geoNativeCallbacks[cbId];
        };
        br.pickDiaryFolder(cbId);
      });
    }
  }

  function init(context) {
    ctx = context;
    ensureDiaryState();
    bindModalEvents();
    syncDiarySettingsUI();
  }

  global.GeoDataDiary = {
    init,
    openRouteDiaryModal,
    closeRouteDiaryModal,
    renderDiaryPanel,
    renderDiaryBottomBar,
    renderDiaryDayOnMap,
    clearDiaryMapLayer,
    navigateDiaryDate,
    prepareCameraDiaryFolderForCurrentContext,
    syncDiarySettingsUI,
    getDiaryStorageConfig,
    getRouteDiaryDateKey,
    getRouteDiarySubdir,
    toggleTravelRoute,
    updateVideoEstimateUI
  };
})(window);
