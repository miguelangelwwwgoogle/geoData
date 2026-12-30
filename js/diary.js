/* ==========================================================================
   geoData GPS — Módulo de Diario de Ruta, Calendario Diario y Diario de Viaje
   Fase 1 (v2.3.0): PDF Visual con miniaturas, carpetas diario/, cámara original
   y pestaña superior/inferior Diario (excluyente con Cronología).
   ========================================================================== */
(function (global) {
  'use strict';

  const MAX_TRAVEL_DAYS = 10;
  const DAY_COLORS = ['#0d9488', '#e11d48', '#2563eb', '#d97706', '#7c3aed', '#16a34a'];
  const MONTH_NAMES = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];
  const WEEK_DAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

  let ctx = null;
  let diaryLayerGroup = null;
  let modalState = {
    routeId: null,
    execId: null,
    activeMode: 'pdf',
    lastBlob: null,
    lastFilename: '',
    lastNativeUri: '',
    lastDisplayPath: '',
    generating: false
  };
  let travelLastBlob = null;
  let travelLastFilename = '';
  let travelLastNativeUri = '';
  let travelLastDisplayPath = '';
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
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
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

  function ensureDiaryState() {
    if (!ctx) return { selectedDate: getTodayKey(), calendarCollapsed: false, travelDays: [], travelInstructions: '', travelAiRaw: '' };
    const st = ctx.getState();
    if (!st.diaryUi || typeof st.diaryUi !== 'object') {
      st.diaryUi = {
        selectedDate: getTodayKey(),
        calendarCollapsed: false,
        travelDays: [],
        travelInstructions: '',
        travelAiRaw: '',
        showDetail: false
      };
    }
    if (!Array.isArray(st.diaryUi.travelDays)) st.diaryUi.travelDays = [];
    if (!st.diaryUi.selectedDate) st.diaryUi.selectedDate = getTodayKey();
    if (!st.diaryIndex || typeof st.diaryIndex !== 'object') {
      st.diaryIndex = {};
    }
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
    if (route.diaryDate && /^\d{4}-\d{2}-\d{2}$/.test(String(route.diaryDate))) {
      return String(route.diaryDate);
    }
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
        if (!activeRoute.diaryDate) {
          activeRoute.diaryDate = getRouteDiaryDateKey(activeRoute, null) || getTodayKey();
        }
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
      // Include base route if it has a recorded/created/diary date (avoid flooding today with 290 static catalog routes!)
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

  function collectDayPhotos(entries) {
    const out = [];
    const seen = new Set();
    const pushPhoto = (src, caption) => {
      const s = String(src || '').trim();
      if (!s || seen.has(s)) return;
      seen.add(s);
      out.push({ src: s, caption: String(caption || '') });
    };
    (entries || []).forEach((ent) => {
      const r = ent.route;
      const ex = ent.exec;
      const nm = (ex && ex.name) || (r && r.name) || '';
      const pois = (ex && Array.isArray(ex.pois) && ex.pois.length) ? ex.pois : (Array.isArray(r && r.pois) ? r.pois : []);
      pois.forEach((p) => {
        if (!p) return;
        if (p.photo) pushPhoto(p.photo, p.name || nm);
        if (Array.isArray(p.photos)) p.photos.forEach((ph) => pushPhoto(ph && (ph.dataUrl || ph.src || ph), p.name || nm));
      });
      const cmts = (ex && Array.isArray(ex.comments)) ? ex.comments : (Array.isArray(r && r.comments) ? r.comments : []);
      cmts.forEach((c) => {
        if (!c) return;
        if (c.photo) pushPhoto(c.photo, c.author || nm);
        if (Array.isArray(c.photos)) c.photos.forEach((ph) => pushPhoto(ph && (ph.dataUrl || ph.src || ph), c.author || nm));
      });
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
      reader.onerror = () => reject(reader.error || new Error('Error leyendo PDF'));
      reader.readAsDataURL(blob);
    });
  }

  async function persistDiaryPdfBlob(blob, subDir, filename, dateKey) {
    const bridge = getNativeBridge();
    if (bridge && typeof bridge.saveDiaryFileBase64 === 'function') {
      try {
        const b64 = await blobToBase64(blob);
        const raw = bridge.saveDiaryFileBase64(subDir, filename, 'application/pdf', b64, true);
        const res = raw ? JSON.parse(raw) : null;
        if (res && res.ok) {
          recordDiaryArtifact(dateKey, res.subDir || subDir, 'pdf', {
            name: filename,
            uri: res.uri || '',
            size: blob.size,
            displayPath: res.displayPath || `${subDir}/${filename}`
          });
          return { savedNative: true, uri: res.uri || '', displayPath: res.displayPath || `${subDir}/${filename}` };
        }
      } catch (_) {}
    }
    // Web / fallback download + local index record
    if (ctx && typeof ctx.triggerBlobDownload === 'function') {
      ctx.triggerBlobDownload(blob, filename);
    }
    const cfg = getDiaryStorageConfig();
    const disp = `${cfg.effectivePath}/${subDir}/${filename}`;
    recordDiaryArtifact(dateKey, subDir, 'pdf', {
      name: filename,
      uri: '',
      size: blob.size,
      displayPath: disp
    });
    return { savedNative: false, uri: '', displayPath: disp };
  }

  /* ========================================================================
     ROUTE DIARY MODAL (#routeDiaryOverlay)
     ======================================================================== */
  function setProgress(pct, msg) {
    const box = $('diaryProgressBox');
    const bar = $('diaryProgressBar');
    const txt = $('diaryProgressText');
    if (box) box.style.display = 'block';
    if (bar) bar.style.width = `${Math.max(4, Math.min(100, Math.round(pct)))}%`;
    if (txt) txt.textContent = msg || '';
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
  }

  function getActiveModalTarget() {
    if (!ctx || !modalState.routeId) return { route: null, exec: null };
    const route = ctx.getAllRoutes().find((r) => r && r.id === modalState.routeId) || null;
    if (!route) return { route: null, exec: null };
    const st = ctx.getState();
    const execs = (st.routeExecutionsByRoute && st.routeExecutionsByRoute[route.id]) || [];
    const exec = modalState.execId ? execs.find((e) => e && e.id === modalState.execId) || null : null;
    return { route, exec, execs };
  }

  function openRouteDiaryModal(route, exec = null, initialMode = 'pdf') {
    if (!route) {
      if (ctx) ctx.toast('Activa o selecciona una ruta primero.');
      return;
    }
    const overlay = $('routeDiaryOverlay');
    if (!overlay) return;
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

    if ($('diaryProgressBox')) $('diaryProgressBox').style.display = 'none';
    if ($('diaryDoneActions')) $('diaryDoneActions').style.display = 'none';
    if ($('btnDiaryGeneratePdf')) $('btnDiaryGeneratePdf').disabled = false;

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
    if (!route) return;
    if (!global.RoutePdfEngine || typeof global.RoutePdfEngine.generateRoutePdfBlob !== 'function') {
      ctx.toast('Motor PDF no disponible.');
      return;
    }

    const styleEl = document.querySelector('input[name="diaryStyleRadio"]:checked');
    const style = (styleEl && styleEl.value) || 'visual';
    const scopeSel = $('diaryPoiScopeSelect');
    const scopeMode = scopeSel && scopeSel.closest('#diaryPoiScopeWrap') && scopeSel.closest('#diaryPoiScopeWrap').style.display !== 'none'
      ? scopeSel.value
      : 'route_only';
    const snap = buildScopedSnapshot(route, exec, scopeMode);
    const selectedCommentIds = Array.from(document.querySelectorAll('.diary-cmt-chk:checked')).map((el) => el.value);
    const inc = {
      coverMap: $('chkDiaryIncMap') ? $('chkDiaryIncMap').checked : true,
      elevation: $('chkDiaryIncElevation') ? $('chkDiaryIncElevation').checked : true,
      timeline: $('chkDiaryIncTimeline') ? $('chkDiaryIncTimeline').checked : true,
      pois: $('chkDiaryIncPois') ? $('chkDiaryIncPois').checked : true,
      photos: $('chkDiaryIncPhotos') ? $('chkDiaryIncPhotos').checked : true,
      comments: $('chkDiaryIncComments') ? $('chkDiaryIncComments').checked : true,
      health: $('chkDiaryIncHealth') ? $('chkDiaryIncHealth').checked : true,
      turns: $('chkDiaryIncTurns') ? $('chkDiaryIncTurns').checked : true
    };
    const dateKey = getRouteDiaryDateKey(route, exec);
    const subDir = getRouteDiarySubdir(route, exec);
    const libraryPois = ctx.getEnrichedLibraryPoisForExport ? ctx.getEnrichedLibraryPoisForExport() : [];

    modalState.generating = true;
    const genBtn = $('btnDiaryGeneratePdf');
    if (genBtn) genBtn.disabled = true;
    if ($('diaryDoneActions')) $('diaryDoneActions').style.display = 'none';
    setProgress(4, 'Iniciando generación del diario...');

    try {
      const res = await global.RoutePdfEngine.generateRoutePdfBlob(snap, {
        thumbImg: route.thumbImg || null,
        routeMapThumb: route.mapThumb || route.thumbImg || null,
        libraryPois,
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
      const saved = await persistDiaryPdfBlob(res.blob, subDir, finalName, dateKey);

      modalState.lastBlob = res.blob;
      modalState.lastFilename = finalName;
      modalState.lastNativeUri = saved.uri;
      modalState.lastDisplayPath = saved.displayPath;

      setProgress(100, `✅ Guardado (${res.pageCount} pág.): ${saved.displayPath}`);
      if ($('diaryDoneActions')) $('diaryDoneActions').style.display = 'flex';
      if (ctx.toast) ctx.toast(`📔 Diario PDF guardado (${res.pageCount} pág.)`, 3400);
      if (ctx.getState().activeTab === 'diary') renderDiaryPanel();
      if (ctx.getState().chartMode === 'diary') renderDiaryBottomBar();
    } catch (err) {
      setProgress(0, `Error: ${err && err.message ? err.message : String(err)}`);
      if (ctx.toast) ctx.toast('Error generando diario PDF: ' + (err && err.message ? err.message : String(err)), 4000);
    } finally {
      modalState.generating = false;
      if (genBtn) genBtn.disabled = false;
    }
  }

  /* ========================================================================
     MAP OVERLAY FOR DIARY DAY
     ======================================================================== */
  function ensureDiaryLayerGroup() {
    if (!ctx) return null;
    const m = ctx.getMap && ctx.getMap();
    if (!m || !global.L) return null;
    if (!diaryLayerGroup) {
      diaryLayerGroup = global.L.layerGroup().addTo(m);
    } else if (!m.hasLayer(diaryLayerGroup)) {
      diaryLayerGroup.addTo(m);
    }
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
        try {
          m.fitBounds(global.L.latLngBounds(latlngsAll), { padding: [34, 34], maxZoom: 15 });
        } catch (_) {}
      }
    }
  }

  /* ========================================================================
     TRAVEL DIARY (MULTI-DAY UP TO 10 DAYS + AI COMPENDIUM)
     ======================================================================== */
  function toggleTravelDay(dateKey) {
    const ui = ensureDiaryState();
    const idx = ui.travelDays.indexOf(dateKey);
    if (idx >= 0) {
      ui.travelDays.splice(idx, 1);
    } else {
      if (ui.travelDays.length >= MAX_TRAVEL_DAYS) {
        if (ctx && ctx.toast) ctx.toast(`Máximo ${MAX_TRAVEL_DAYS} días por Diario de Viaje.`, 3200);
        return false;
      }
      ui.travelDays.push(dateKey);
      ui.travelDays.sort();
    }
    if (ctx && ctx.savePersistedState) ctx.savePersistedState();
    renderDiaryPanel();
    if (ctx.getState().chartMode === 'diary') renderDiaryBottomBar();
    return true;
  }

  function buildTravelAiPrompt(selectedDays, instructions) {
    const byDate = collectDiaryEntriesByDate();
    const lines = [
      'Actúa como editor de guías y diarios de viaje de naturaleza y senderismo.',
      'Con la siguiente lista de jornadas realizadas en geoData GPS, elabora un COMPENDIO narrativo atractivo y un ÍNDICE estructurado para la portada y primera sección del PDF «Diario de Viaje».',
      ''
    ];
    if (instructions && instructions.trim()) {
      lines.push(`INSTRUCCIONES DEL USUARIO:\n${instructions.trim()}\n`);
    }
    lines.push('JORNADAS SELECCIONADAS:');
    selectedDays.forEach((dk, i) => {
      const ents = byDate.get(dk) || [];
      if (!ents.length) {
        lines.push(`- Día ${i + 1} (${dk}): sin rutas registradas`);
        return;
      }
      ents.forEach((e) => {
        const snap = buildScopedSnapshot(e.route, e.exec, e.exec ? 'current_only' : 'route_only');
        const an = snap.analyzed || (global.GPXEngine && Array.isArray(snap.track) && snap.track.length >= 2 ? global.GPXEngine.analyzeTrack(snap.track, snap.activity || 'senderismo') : null);
        const s = (an && an.stats) || {};
        const poiNames = (snap.pois || []).slice(0, 8).map((p) => p.name).filter(Boolean).join(', ');
        const cmtBrief = (snap.comments || []).slice(0, 2).map((c) => String(c.text || '').replace(/\s+/g, ' ').slice(0, 120)).filter(Boolean).join(' | ');
        lines.push(`- Día ${i + 1} (${dk}) · ${snap.name}: ${(s.distanceKm || 0).toFixed(1)} km, +${Math.round(s.ascentM || 0)} m.${poiNames ? ` Paradas: ${poiNames}.` : ''}${cmtBrief ? ` Notas: ${cmtBrief}` : ''}`);
      });
    });
    lines.push('');
    lines.push('Responde devolviendo este bloque exacto para pegarlo en geoData:');
    lines.push('GEODATA_TRAVEL_DIARY');
    lines.push('TITULO: <título atractivo del viaje>');
    lines.push('INDICE:');
    lines.push('- <línea corta de índice 1>');
    lines.push('- <línea corta de índice 2>');
    lines.push('COMPENDIO:');
    lines.push('<texto en Markdown breve y evocador uniendo todas las jornadas, hitos y recomendaciones>');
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
    let compendium = '';

    const titleM = body.match(/TITULO:\s*(.+)/i);
    if (titleM) title = titleM[1].trim();
    const idxM = body.match(/INDICE:\s*([\s\S]*?)(?=COMPENDIO:|$)/i);
    if (idxM) {
      idxM[1].split('\n').map((l) => l.replace(/^[-*•\d.]+\s*/, '').trim()).filter(Boolean).forEach((l) => indexItems.push(l));
    }
    const compM = body.match(/COMPENDIO:\s*([\s\S]*)$/i);
    compendium = compM ? compM[1].trim() : body;
    return { title, indexItems, compendium };
  }

  async function generateTravelDiaryPdf() {
    const ui = ensureDiaryState();
    const daysKeys = ui.travelDays.slice().sort();
    if (!daysKeys.length) {
      ctx.toast('Marca al menos 1 día (hasta 10) para el Diario de Viaje.');
      return;
    }
    if (!global.RoutePdfEngine || typeof global.RoutePdfEngine.generateTravelDiaryPdfBlob !== 'function') {
      ctx.toast('Generador de Diario de Viaje no disponible.');
      return;
    }
    const byDate = collectDiaryEntriesByDate();
    const libPois = ctx.getEnrichedLibraryPoisForExport ? ctx.getEnrichedLibraryPoisForExport() : [];
    const daysSpec = [];
    daysKeys.forEach((dk) => {
      const ents = byDate.get(dk) || [];
      if (!ents.length) return;
      daysSpec.push({
        dateKey: dk,
        routes: ents.map((e) => {
          const snap = buildScopedSnapshot(e.route, e.exec, e.exec ? 'current_only' : 'route_only');
          return {
            routeSnapshot: snap,
            analyzed: snap.analyzed || null,
            libraryPois: libPois,
            health: snap.health || null,
            dirPoints: snap.dirPoints || []
          };
        })
      });
    });
    if (!daysSpec.length) {
      ctx.toast('Los días marcados no tienen rutas ni recorridos.');
      return;
    }

    const parsed = travelAiParsed || parseTravelAiResponse(ui.travelAiRaw || '');
    const title = (parsed && parsed.title) || `Diario de Viaje (${daysKeys[0]} – ${daysKeys[daysKeys.length - 1]})`;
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
        dateFrom: daysKeys[0],
        dateTo: daysKeys[daysKeys.length - 1],
        days: daysSpec,
        aiCompendiumMarkdown: (parsed && parsed.compendium) || '',
        aiIndexItems: (parsed && parsed.indexItems) || []
      }, {
        mapLayer: ctx.getActiveTileKey ? ctx.getActiveTileKey() : 'osm',
        onProgress: showProg
      });

      const subDir = 'viajes';
      const fn = `${daysKeys[0]}_${slugify(title)}.pdf`;
      const saved = await persistDiaryPdfBlob(res.blob, subDir, fn, daysKeys[daysKeys.length - 1]);
      travelLastBlob = res.blob;
      travelLastFilename = fn;
      travelLastNativeUri = saved.uri;
      travelLastDisplayPath = saved.displayPath;
      showProg(100, `✅ Guardado (${res.pageCount} pág.): ${saved.displayPath}`);
      if ($('diaryTravelDoneBtns')) $('diaryTravelDoneBtns').style.display = 'flex';
      ctx.toast(`📘 Diario de Viaje PDF listo (${res.pageCount} pág.)`, 3600);
    } catch (err) {
      showProg(0, `Error: ${err && err.message ? err.message : String(err)}`);
      ctx.toast('Error generando Diario de Viaje: ' + (err && err.message ? err.message : String(err)), 4000);
    }
  }

  /* ========================================================================
     SHARED NAVIGATION & MINI-TIMELINE RENDERING
     ======================================================================== */
  function navigateDiaryDate(dateKey) {
    const ui = ensureDiaryState();
    ui.selectedDate = dateKey;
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
    const [yr, mo] = selectedDate.split('-').map(Number);
    const byDate = collectDiaryEntriesByDate();
    const idx = getDiaryIndex();
    const dayEntries = byDate.get(selectedDate) || [];
    const isSelectedForTravel = ui.travelDays.includes(selectedDate);

    // Calendar cells (Mon-Sun)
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
      const isSel = dk === selectedDate;
      const isToday = dk === todayKey;
      const isTrip = ui.travelDays.includes(dk);
      const cls = [
        'diary-cal-cell',
        hasRoutes ? 'has-route' : '',
        isSel ? 'is-selected' : '',
        isToday ? 'is-today' : '',
        isTrip ? 'is-trip-picked' : ''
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
          return `<div class="diary-route-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
              <strong style="font-size:12.5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${ex ? '🏃' : '🗺'} ${escapeHtml(title)}</strong>
              <span class="mono" style="font-size:10.5px;color:var(--ink-muted);flex-shrink:0">${km.toFixed(1)} km</span>
            </div>
            <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px">
              <button type="button" class="btn btn-primary btn-sm" data-diary-gen-pdf="${ei}" style="padding:3px 8px;font-size:11px">📄 Diario PDF</button>
              <button type="button" class="btn btn-secondary btn-sm" data-diary-gen-vid="${ei}" style="padding:3px 8px;font-size:11px">🎬 Vídeo</button>
              <button type="button" class="btn btn-secondary btn-sm" data-diary-open-route="${escapeAttr(r.id)}" data-diary-open-exec="${escapeAttr(ex ? ex.id : '')}" style="padding:3px 8px;font-size:11px">↗ Abrir</button>
            </div>
          </div>`;
        }).join('')
      : `<div style="font-size:11.5px;color:var(--ink-muted);text-align:center;padding:8px 0">Sin rutas ni recorridos en el <strong>${escapeHtml(selectedDate)}</strong>.</div>`;

    const tripChipsHtml = ui.travelDays.length
      ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin:6px 0">${ui.travelDays.map((dk) => `<button type="button" class="poi-route-chip" data-diary-rm-trip="${dk}">${dk} ✕</button>`).join('')}</div>`
      : `<div style="font-size:10.5px;color:var(--ink-muted);margin:4px 0">Pulsa «Incluir en viaje» en los días que quieras unir (máx. ${MAX_TRAVEL_DAYS}).</div>`;

    const cfg = getDiaryStorageConfig();

    body.innerHTML = `
      <div class="panel-card" style="padding:9px 10px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px">
          <strong style="font-size:13px">📔 Diario · ${MONTH_NAMES[mo - 1]} ${yr}</strong>
          <button type="button" class="btn btn-secondary btn-sm" id="btnDiaryToggleCal" style="padding:3px 8px;font-size:10.5px">${ui.calendarCollapsed ? '📅 Ver cal.' : '▴ Ocultar cal.'}</button>
        </div>
        <div class="crono-bottom-nav is-day-nav" style="margin-bottom:6px">
          <button type="button" class="btn btn-sm crono-nav-month" id="btnDiaryPrevMonth">«Mes</button>
          <button type="button" class="btn btn-sm crono-nav-day" id="btnDiaryPrevDay">‹Día</button>
          <input type="date" class="input mono" id="diaryTopDatePicker" value="${escapeAttr(selectedDate)}" aria-label="Fecha diario" />
          <button type="button" class="btn btn-sm crono-nav-today" id="btnDiaryToday">Hoy</button>
          <button type="button" class="btn btn-sm crono-nav-day" id="btnDiaryNextDay">Día›</button>
          <button type="button" class="btn btn-sm crono-nav-month" id="btnDiaryNextMonth">Mes»</button>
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
          <button type="button" class="btn ${isSelectedForTravel ? 'btn-primary' : 'btn-secondary'} btn-sm" id="btnDiaryToggleDayTrip" style="padding:3px 8px;font-size:11px">
            ${isSelectedForTravel ? '☑️ En viaje' : '☐ Incluir en viaje'} (${ui.travelDays.length}/${MAX_TRAVEL_DAYS})
          </button>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px">${dayCardsHtml}</div>
        ${renderMiniTimelineHtml(dayEntries)}
        ${renderPhotoStripHtml(dayEntries)}
        ${renderArtifactsListHtml(selectedDate)}
      </div>

      <div class="panel-card" style="padding:9px 10px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
          <strong style="font-size:12.5px">📘 Diario de Viaje (${ui.travelDays.length}/${MAX_TRAVEL_DAYS} días)</strong>
          ${ui.travelDays.length ? `<button type="button" class="btn btn-ghost btn-sm" id="btnDiaryClearTrip" style="padding:2px 6px;font-size:10.5px">Limpiar</button>` : ''}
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
    if ($('btnDiaryToggleCal')) $('btnDiaryToggleCal').addEventListener('click', () => {
      ui.calendarCollapsed = !ui.calendarCollapsed;
      if (ctx.savePersistedState) ctx.savePersistedState();
      renderDiaryPanel();
    });
    if ($('btnDiaryPrevMonth')) $('btnDiaryPrevMonth').addEventListener('click', () => navigateDiaryDate(shiftDateKey(selectedDate, { months: -1 })));
    if ($('btnDiaryNextMonth')) $('btnDiaryNextMonth').addEventListener('click', () => navigateDiaryDate(shiftDateKey(selectedDate, { months: 1 })));
    if ($('btnDiaryPrevDay')) $('btnDiaryPrevDay').addEventListener('click', () => navigateDiaryDate(shiftDateKey(selectedDate, { days: -1 })));
    if ($('btnDiaryNextDay')) $('btnDiaryNextDay').addEventListener('click', () => navigateDiaryDate(shiftDateKey(selectedDate, { days: 1 })));
    if ($('btnDiaryToday')) $('btnDiaryToday').addEventListener('click', () => navigateDiaryDate(getTodayKey()));
    if ($('diaryTopDatePicker')) $('diaryTopDatePicker').addEventListener('change', (e) => {
      if (e.target.value) navigateDiaryDate(e.target.value);
    });
    body.querySelectorAll('[data-diary-cal-date]').forEach((btn) => {
      btn.addEventListener('click', () => navigateDiaryDate(btn.dataset.diaryCalDate));
    });
    if ($('btnDiaryToggleDayTrip')) $('btnDiaryToggleDayTrip').addEventListener('click', () => toggleTravelDay(selectedDate));
    if ($('btnDiaryClearTrip')) $('btnDiaryClearTrip').addEventListener('click', () => {
      ui.travelDays = [];
      if (ctx.savePersistedState) ctx.savePersistedState();
      renderDiaryPanel();
    });
    body.querySelectorAll('[data-diary-rm-trip]').forEach((btn) => {
      btn.addEventListener('click', () => toggleTravelDay(btn.dataset.diaryRmTrip));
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
      $('diaryTravelInstructions').addEventListener('input', (e) => {
        ui.travelInstructions = e.target.value || '';
      });
    }
    if ($('btnDiaryTravelAi')) {
      $('btnDiaryTravelAi').addEventListener('click', async () => {
        if (!ui.travelDays.length) {
          ctx.toast('Marca primero los días del viaje (máx. 10).');
          return;
        }
        const prompt = buildTravelAiPrompt(ui.travelDays, ui.travelInstructions || '');
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(prompt);
        } catch (_) {}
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
        if (travelLastBlob && ctx.triggerNativeOrWebShare) {
          ctx.triggerNativeOrWebShare(travelLastBlob, travelLastFilename, 'application/pdf', 'Diario de Viaje geoData');
        }
      });
    }
    if ($('btnDiaryTravelDownload')) {
      $('btnDiaryTravelDownload').addEventListener('click', () => {
        if (travelLastBlob && ctx.triggerBlobDownload) ctx.triggerBlobDownload(travelLastBlob, travelLastFilename);
      });
    }
  }

  /* ========================================================================
     BOTTOM TAB: 📔 Diario (#diaryTelemetryPanel) — Swipe & Map Sync
     ======================================================================== */
  function renderDiaryBottomBar() {
    const panel = $('diaryTelemetryPanel');
    if (!panel || !ctx) return;
    const ui = ensureDiaryState();
    const selectedDate = ui.selectedDate || getTodayKey();
    const byDate = collectDiaryEntriesByDate();
    const entries = byDate.get(selectedDate) || [];
    const totalKm = entries.reduce((acc, e) => {
      const k = (e.exec && e.exec.stats && Number(e.exec.stats.distanceKm)) ||
        (e.route && e.route.analyzed && e.route.analyzed.stats && Number(e.route.analyzed.stats.distanceKm)) || 0;
      return acc + k;
    }, 0);
    const isTrip = ui.travelDays.includes(selectedDate);
    const summaryText = entries.length
      ? `${selectedDate} · ${entries.length} ruta${entries.length === 1 ? '' : 's'} · ${totalKm.toFixed(1)} km`
      : `${selectedDate} · Sin rutas`;

    panel.innerHTML = `
      <div class="crono-bottom-wrap">
        <div class="crono-bottom-head">
          <strong style="font-size:12px;color:var(--ink-primary)">📔 ${escapeHtml(summaryText)}</strong>
          <div class="crono-bottom-actions">
            <button type="button" class="btn ${isTrip ? 'btn-primary' : 'btn-secondary'} btn-sm" id="btnBottomDiaryTrip" style="padding:4px 7px;font-size:10.5px">${isTrip ? '☑️' : '☐'} Viaje (${ui.travelDays.length})</button>
            <button type="button" class="btn btn-primary btn-sm" id="btnBottomDiaryPdf" ${!entries.length ? 'disabled' : ''} style="padding:4px 7px;font-size:10.5px">📄 Diario</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btnBottomDiaryVid" ${!entries.length ? 'disabled' : ''} style="padding:4px 7px;font-size:10.5px">🎬 Vídeo</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btnBottomDiaryFrame" ${!entries.length ? 'disabled' : ''} style="padding:4px 7px;font-size:10.5px">🗺</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btnBottomDiaryHide" style="padding:4px 7px;font-size:10.5px">🧹</button>
          </div>
        </div>
        <div class="crono-bottom-nav is-day-nav">
          <button type="button" class="btn btn-sm crono-nav-month" id="btnBottomDiaryPrevMonth">«Mes</button>
          <button type="button" class="btn btn-sm crono-nav-day" id="btnBottomDiaryPrevDay">‹Día</button>
          <input type="date" class="input mono" id="bottomDiaryDatePicker" value="${escapeAttr(selectedDate)}" aria-label="Fecha diario" />
          <button type="button" class="btn btn-sm crono-nav-today" id="btnBottomDiaryToday">Hoy</button>
          <button type="button" class="btn btn-sm crono-nav-day" id="btnBottomDiaryNextDay">Día›</button>
          <button type="button" class="btn btn-sm crono-nav-month" id="btnBottomDiaryNextMonth">Mes»</button>
        </div>
        ${entries.length ? renderMiniTimelineHtml(entries) : ''}
      </div>
    `;

    // Bind swipe left/right identical to Cronología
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
          const cur = (ensureDiaryState().selectedDate) || getTodayKey();
          navigateDiaryDate(shiftDateKey(cur, { days: dx < 0 ? -1 : 1 }));
        }
      }, { passive: true });
    }

    if ($('bottomDiaryDatePicker')) $('bottomDiaryDatePicker').addEventListener('change', (e) => { if (e.target.value) navigateDiaryDate(e.target.value); });
    if ($('btnBottomDiaryPrevMonth')) $('btnBottomDiaryPrevMonth').addEventListener('click', () => navigateDiaryDate(shiftDateKey(selectedDate, { months: -1 })));
    if ($('btnBottomDiaryNextMonth')) $('btnBottomDiaryNextMonth').addEventListener('click', () => navigateDiaryDate(shiftDateKey(selectedDate, { months: 1 })));
    if ($('btnBottomDiaryPrevDay')) $('btnBottomDiaryPrevDay').addEventListener('click', () => navigateDiaryDate(shiftDateKey(selectedDate, { days: -1 })));
    if ($('btnBottomDiaryNextDay')) $('btnBottomDiaryNextDay').addEventListener('click', () => navigateDiaryDate(shiftDateKey(selectedDate, { days: 1 })));
    if ($('btnBottomDiaryToday')) $('btnBottomDiaryToday').addEventListener('click', () => navigateDiaryDate(getTodayKey()));
    if ($('btnBottomDiaryTrip')) $('btnBottomDiaryTrip').addEventListener('click', () => toggleTravelDay(selectedDate));
    if ($('btnBottomDiaryPdf')) $('btnBottomDiaryPdf').addEventListener('click', () => {
      if (entries[0]) openRouteDiaryModal(entries[0].route, entries[0].exec || null, 'pdf');
    });
    if ($('btnBottomDiaryVid')) $('btnBottomDiaryVid').addEventListener('click', () => {
      if (entries[0]) openRouteDiaryModal(entries[0].route, entries[0].exec || null, 'video');
    });
    if ($('btnBottomDiaryFrame')) $('btnBottomDiaryFrame').addEventListener('click', () => renderDiaryDayOnMap(selectedDate, true));
    if ($('btnBottomDiaryHide')) $('btnBottomDiaryHide').addEventListener('click', clearDiaryMapLayer);
  }

  /* ========================================================================
     SETTINGS DIARY FOLDER UI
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
      });
    }
    if ($('btnDiaryCommentsAll')) {
      $('btnDiaryCommentsAll').addEventListener('click', () => {
        document.querySelectorAll('.diary-cmt-chk').forEach((c) => { c.checked = true; });
      });
    }
    if ($('btnDiaryCommentsNone')) {
      $('btnDiaryCommentsNone').addEventListener('click', () => {
        document.querySelectorAll('.diary-cmt-chk').forEach((c) => { c.checked = false; });
      });
    }
    if ($('btnDiaryGeneratePdf')) {
      $('btnDiaryGeneratePdf').addEventListener('click', handleGenerateRouteDiaryPdf);
    }
    if ($('btnDiaryShareLastPdf')) {
      $('btnDiaryShareLastPdf').addEventListener('click', () => {
        if (modalState.lastBlob && ctx.triggerNativeOrWebShare) {
          ctx.triggerNativeOrWebShare(modalState.lastBlob, modalState.lastFilename, 'application/pdf', 'Diario de ruta geoData');
        }
      });
    }
    if ($('btnDiaryOpenLastPdf')) {
      $('btnDiaryOpenLastPdf').addEventListener('click', () => {
        const br = getNativeBridge();
        if (modalState.lastNativeUri && br && br.openOrShareDiaryFile) {
          br.openOrShareDiaryFile(modalState.lastNativeUri, 'application/pdf', false, modalState.lastFilename);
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
        if (br && typeof br.setDiaryDirPath === 'function') {
          br.setDiaryDirPath(val);
        }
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
    toggleTravelDay
  };
})(window);
