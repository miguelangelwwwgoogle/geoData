/* ==========================================================================
   geoData GPS — GIS Layers & Forestry Field Management Engine
   Completely independent of GPS tracking & Routes.
   - Standard GIS import/export: GeoJSON, KML, KMZ, GPX
   - Polygon & Polyline drawing (tap + 1-finger slide), auto-close polygon
   - Point-to-point distance & area measurement tool
   - SVG fill patterns (solid, hatch, cross, dots, forest), colors, stroke weights, opacity & Z-order
   - Forestry field management: tree plantations, field tasks, GIS field points
   - Bottom Telemetry Drawer "Capas" tab showing Area, Perimeter & forestry summary
   ========================================================================== */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'geodata_gis_layers_v1';
  const R_EARTH = 6378137;

  const STROKE_WEIGHTS = [
    { val: 2, label: 'Fino' },
    { val: 4, label: 'Medio' },
    { val: 6, label: 'Grueso' },
    { val: 9, label: 'Extra' }
  ];

  const FILL_PATTERNS = [
    { key: 'solid', label: 'Sólido' },
    { key: 'hatch', label: 'Rayado ///' },
    { key: 'cross', label: 'Cuadrícula #' },
    { key: 'dots', label: 'Puntos ••' },
    { key: 'forest', label: 'Forestal 🌲' }
  ];

  const TREE_SPECIES = [
    'Pino piñonero',
    'Encina',
    'Alcornoque',
    'Olivo',
    'Acebuche',
    'Algarrobo',
    'Eucalipto',
    'Sabina / Enebro',
    'Frutal',
    'Otra especie'
  ];

  const CONFIG_STORAGE_KEY = 'geodata_gis_config_v1';

  const DEFAULT_FOREST_TASKS = [
    'Poda',
    'Desbroce',
    'Riego',
    'Tratamiento fitosanitario',
    'Reposición marras',
    'Cortafuegos',
    'Cercado / Valla',
    'Revisión / Inventario'
  ];

  const FIELD_POINT_ICONS = [
    { icon: '📌', label: 'Punto campo' },
    { icon: '🪨', label: 'Mojón / Linde' },
    { icon: '💧', label: 'Pozo / Agua' },
    { icon: '🏚', label: 'Caseta / Nave' },
    { icon: '🚧', label: 'Acceso / Cancela' },
    { icon: '🔥', label: 'Hidrante / Incendio' },
    { icon: '🐝', label: 'Colmenar / Fauna' }
  ];

  const MUSHROOM_SPECIES = [
    'Boletus aereus (Hongo negro / Tentullo)',
    'Boletus edulis / pinophilus (Boleto)',
    'Lactarius deliciosus (Níscalo / Rovellón)',
    'Amanita ponderosa (Gurumelo)',
    'Amanita caesarea (Oronja / Yema de huevo)',
    'Cantharellus cibarius (Chantarela / Rebozuelo)',
    'Macrolepiota procera (Parasol / Apagador)',
    'Lepista nuda (Pie azul)',
    'Marasmius oreades (Senderuela)',
    'Pleurotus eryngii (Seta de cardo)',
    'Terfezia arenaria (Criadilla / Turma)',
    'Otra seta'
  ];

  const MUSHROOM_HABITATS = [
    'Alcornocal',
    'Pinar',
    'Encinar',
    'Jara / Monte bajo',
    'Dehesa / Prado',
    'Castañar',
    'Otro hábitat'
  ];

  const ARCHAEOLOGY_ELEMENTS = [
    'Cerámica / Ánfora',
    'Moneda',
    'Industria lítica / Sílex',
    'Estructura / Muro',
    'Inscripción / Estela',
    'Megalito / Dolmen',
    'Tumba / Necrópolis',
    'Escoria / Metalurgia',
    'Fósil',
    'Otro hallazgo'
  ];

  const ARCHAEOLOGY_ERAS = [
    'Prehistoria / Paleolítico',
    'Neolítico / Calcolítico',
    'Bronce / Tartésico',
    'Fenicio / Púnico',
    'Romano',
    'Visigodo',
    'Islámico / Andalusí',
    'Medieval / Moderno',
    'Indeterminada'
  ];

  const ARCHAEOLOGY_MATERIALS = [
    'Cerámica',
    'Piedra / Sílex',
    'Bronce / Cobre',
    'Hierro',
    'Plata / Oro',
    'Hueso / Concha',
    'Otro material'
  ];

  const ARCHAEOLOGY_CONDITIONS = [
    'Bueno / Completo',
    'Fragmentado',
    'Muy erosionado',
    'En peligro'
  ];

  const ARCHAEOLOGY_CONTEXTS = [
    'Superficie',
    'Talud / Corte',
    'Cauce / Rambla',
    'Abrigo / Cueva',
    'Yacimiento conocido'
  ];

  const CUSTOM_OBJECT_ICONS = [
    '✨', '🏷️', '⭐', '🔍', '🦅', '🦊', '🌸', '💧', '🪨', '🪵', '🧭', '⚠️', '🏠', '📷', '🌱', '🍄', '🏺', '📌'
  ];

  const POINT_KINDS = ['tree', 'task', 'point', 'mushroom', 'archaeology', 'custom'];

  const DEFAULT_ENABLED_OBJECTS = {
    tree: true,
    task: true,
    point: true,
    mushroom: true,
    archaeology: true,
    custom: true
  };

  const gisConfig = {
    enabledObjects: { ...DEFAULT_ENABLED_OBJECTS },
    taskActions: [...DEFAULT_FOREST_TASKS]
  };

  function loadGisConfig() {
    try {
      const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.enabledObjects && typeof parsed.enabledObjects === 'object') {
            POINT_KINDS.forEach((k) => {
              gisConfig.enabledObjects[k] = parsed.enabledObjects[k] !== false;
            });
          }
          if (Array.isArray(parsed.taskActions) && parsed.taskActions.length > 0) {
            const clean = parsed.taskActions.map((s) => String(s || '').trim()).filter(Boolean);
            if (clean.length > 0) gisConfig.taskActions = Array.from(new Set(clean));
          }
        }
      }
    } catch (_) {}
  }

  function saveGisConfig() {
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(gisConfig));
    } catch (_) {}
  }

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function haversineMeters(lat1, lon1, lat2, lon2) {
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R_EARTH * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // Geodesic spherical polygon area in m² (Chamberlain & Duquette)
  function computePolygonAreaM2(coords) {
    if (!Array.isArray(coords) || coords.length < 3) return 0;
    const toRad = (d) => (d * Math.PI) / 180;
    let total = 0;
    const n = coords.length;
    for (let i = 0; i < n; i++) {
      const p1 = coords[i];
      const p2 = coords[(i + 1) % n];
      const lon1 = toRad(p1[1]);
      const lat1 = toRad(p1[0]);
      const lon2 = toRad(p2[1]);
      const lat2 = toRad(p2[0]);
      total += (lon2 - lon1) * (2 + Math.sin(lat1) + Math.sin(lat2));
    }
    return Math.abs((total * R_EARTH * R_EARTH) / 2);
  }

  function computePathLengthM(coords, closed = false) {
    if (!Array.isArray(coords) || coords.length < 2) return 0;
    let sum = 0;
    for (let i = 1; i < coords.length; i++) {
      sum += haversineMeters(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
    }
    if (closed && coords.length >= 3) {
      const last = coords[coords.length - 1];
      const first = coords[0];
      sum += haversineMeters(last[0], last[1], first[0], first[1]);
    }
    return sum;
  }

  function formatArea(areaM2) {
    const m2 = Math.max(0, Number(areaM2) || 0);
    const ha = m2 / 10000;
    if (ha >= 0.1) {
      return `${ha.toFixed(2)} ha (${Math.round(m2).toLocaleString('es-ES')} m²)`;
    }
    return `${Math.round(m2).toLocaleString('es-ES')} m² (${ha.toFixed(4)} ha)`;
  }

  function formatDist(meters) {
    const m = Math.max(0, Number(meters) || 0);
    if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
    return `${Math.round(m)} m`;
  }

  // Internal state
  const gis = {
    L: null,
    map: null,
    toast: (msg) => console.log('[GIS]', msg),
    onVisibilityChange: null,
    onOpenPanel: null,
    onCloseSidebar: null,
    onEditModeChange: null,
    layers: [],
    layersGlobalVisible: true,
    moduleVisible: true,
    modeActive: false,
    bottomTabActive: false,
    taskSort: 'date', // 'date' | 'status' | 'priority'
    activeLayerId: null,
    tool: 'select', // select | polygon | polyline | measure | tree | task | point | delete
    draftCoords: [],
    measureCoords: [],
    isSliding: false,
    slidePointerId: null,
    activePointers: new Set(),
    selectedFeature: null, // { layerId, featureId }
    svgRenderer: null,
    layerGroupsById: new Map(),
    draftLayerGroup: null,
    measureLayerGroup: null
  };

  const GIS_IDB_NAME = 'geodata_primary_idb_v1';
  const GIS_IDB_STORE = 'kv';
  const GIS_IDB_KEY = 'gisLayers';
  let gisIdbPromise = null;

  function openGisIdb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (gisIdbPromise) return gisIdbPromise;
    gisIdbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(GIS_IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(GIS_IDB_STORE)) {
            db.createObjectStore(GIS_IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          gisIdbPromise = null;
          resolve(null);
        };
      } catch (_) {
        gisIdbPromise = null;
        resolve(null);
      }
    });
    return gisIdbPromise;
  }

  async function idbSaveGisLayers(toPersist) {
    const db = await openGisIdb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(GIS_IDB_STORE, 'readwrite');
        tx.objectStore(GIS_IDB_STORE).put(toPersist, GIS_IDB_KEY);
        tx.oncomplete = () => {
          try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
          resolve(true);
        };
        tx.onerror = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  async function idbLoadGisLayers() {
    const db = await openGisIdb();
    if (!db) return undefined;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(GIS_IDB_STORE, 'readonly');
        const req = tx.objectStore(GIS_IDB_STORE).get(GIS_IDB_KEY);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(undefined);
      } catch (_) {
        resolve(undefined);
      }
    });
  }

  function hydrateGisLayersArray(arr) {
    gis.layers = arr.map((l, idx) => ({
      id: l.id || 'gis-layer-' + Date.now().toString(36) + '-' + idx,
      name: l.name || `Capa ${idx + 1}`,
      visible: l.visible !== false,
      opacity: Number.isFinite(Number(l.opacity)) ? Math.max(0.1, Math.min(1, Number(l.opacity))) : 0.78,
      zOrder: Number.isFinite(Number(l.zOrder)) ? Number(l.zOrder) : idx,
      strokeColor: l.strokeColor || '#15803d',
      fillColor: l.fillColor || '#22c55e',
      fillPattern: l.fillPattern || 'solid',
      strokeWeight: Number(l.strokeWeight) || 4,
      features: Array.isArray(l.features) ? l.features : []
    }));
    if (gis.layers.length > 0 && !gis.activeLayerId) {
      gis.activeLayerId = gis.layers[0].id;
    }
  }

  function saveLayers() {
    const toPersist = (gis.layers || []).filter((l) => !l.isTemporaryWeather);
    if (typeof indexedDB !== 'undefined') {
      idbSaveGisLayers(toPersist).then((ok) => {
        if (!ok) {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(toPersist));
          } catch (err) {
            gis.toast('Aviso guardando capas GIS: ' + err.message);
          }
        }
      });
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toPersist));
    } catch (err) {
      gis.toast('Aviso guardando capas GIS: ' + err.message);
    }
  }

  async function loadLayersFromIdb() {
    const idbLayers = await idbLoadGisLayers();
    if (Array.isArray(idbLayers)) {
      hydrateGisLayersArray(idbLayers);
      renderAllGisLayers();
      renderGisPanel();
      renderGisTelemetryTab();
      notifyVisibility();
      return;
    }
    // Migrate legacy localStorage GIS layers into IndexedDB
    if (gis.layers.length > 0) {
      await idbSaveGisLayers(gis.layers.filter((l) => !l.isTemporaryWeather));
    }
  }

  function loadLayers() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          gis.layers = parsed.map((l, idx) => ({
            id: l.id || 'gis-layer-' + Date.now().toString(36) + '-' + idx,
            name: l.name || `Capa ${idx + 1}`,
            visible: l.visible !== false,
            opacity: Number.isFinite(Number(l.opacity)) ? Math.max(0.1, Math.min(1, Number(l.opacity))) : 0.78,
            zOrder: Number.isFinite(Number(l.zOrder)) ? Number(l.zOrder) : idx,
            strokeColor: l.strokeColor || '#15803d',
            fillColor: l.fillColor || '#22c55e',
            fillPattern: l.fillPattern || 'solid',
            strokeWeight: Number(l.strokeWeight) || 4,
            features: Array.isArray(l.features) ? l.features : []
          }));
        }
      }
    } catch (_) {
      gis.layers = [];
    }
    if (gis.layers.length > 0 && !gis.activeLayerId) {
      gis.activeLayerId = gis.layers[0].id;
    }
  }

  function getActiveLayer() {
    if (!gis.activeLayerId) return gis.layers[0] || null;
    return gis.layers.find((l) => l.id === gis.activeLayerId) || gis.layers[0] || null;
  }

  function hasVisibleLayers() {
    return gis.layersGlobalVisible && gis.layers.some((l) => l.visible);
  }

  function syncGisVisButton() {
    const mapBtn = document.getElementById('btnToggleGisVisibility');
    if (mapBtn) {
      mapBtn.classList.toggle('is-active', Boolean(gis.layersGlobalVisible && gis.layers.some((l) => l.visible)));
    }
  }

  function createNewLayer(opts = {}) {
    const palette = [
      { stroke: '#15803d', fill: '#22c55e' },
      { stroke: '#1d4ed8', fill: '#3b82f6' },
      { stroke: '#b45309', fill: '#f59e0b' },
      { stroke: '#7e22ce', fill: '#a855f7' },
      { stroke: '#be123c', fill: '#f43f5e' },
      { stroke: '#0f766e', fill: '#14b8a6' }
    ];
    const pal = palette[gis.layers.length % palette.length];
    const layer = {
      id: 'gis-layer-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
      name: opts.name || `Capa GIS ${gis.layers.length + 1}`,
      visible: opts.visible !== false,
      opacity: Number.isFinite(Number(opts.opacity)) ? Number(opts.opacity) : 0.78,
      zOrder: gis.layers.length,
      strokeColor: opts.strokeColor || pal.stroke,
      fillColor: opts.fillColor || pal.fill,
      fillPattern: opts.fillPattern || 'solid',
      strokeWeight: Number(opts.strokeWeight) || 4,
      features: Array.isArray(opts.features) ? opts.features : []
    };
    gis.layers.push(layer);
    gis.activeLayerId = layer.id;
    saveLayers();
    renderAllGisLayers();
    renderGisPanel();
    renderGisTelemetryTab();
    notifyVisibility();
    return layer;
  }

  function ensureActiveLayer() {
    let layer = getActiveLayer();
    if (!layer) {
      layer = createNewLayer({ name: 'Parcela / Campo 1' });
    } else if (!layer.visible) {
      layer.visible = true;
      saveLayers();
    }
    return layer;
  }

  function ensureSvgPattern(patternType, colorHex, opacity) {
    if (!patternType || patternType === 'solid') return null;
    if (!gis.svgRenderer || !gis.svgRenderer._container) return null;
    const svg = gis.svgRenderer._container;
    let defs = svg.querySelector('defs[data-gis-patterns="1"]');
    if (!defs) {
      defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      defs.setAttribute('data-gis-patterns', '1');
      svg.insertBefore(defs, svg.firstChild);
    }
    const cleanCol = String(colorHex || '#22c55e').replace(/[^0-9a-f]/gi, '');
    const opKey = Math.round((Number(opacity) || 0.7) * 100);
    const patId = `gis-pat-${patternType}-${cleanCol}-${opKey}`;
    if (defs.querySelector(`#${patId}`)) return `url(#${patId})`;

    const ns = 'http://www.w3.org/2000/svg';
    const pat = document.createElementNS(ns, 'pattern');
    pat.setAttribute('id', patId);
    pat.setAttribute('patternUnits', 'userSpaceOnUse');

    const bgRect = document.createElementNS(ns, 'rect');
    bgRect.setAttribute('fill', colorHex);
    bgRect.setAttribute('fill-opacity', String(Math.max(0.08, opacity * 0.2)));

    if (patternType === 'hatch') {
      pat.setAttribute('width', '10');
      pat.setAttribute('height', '10');
      pat.setAttribute('patternTransform', 'rotate(45)');
      bgRect.setAttribute('width', '10');
      bgRect.setAttribute('height', '10');
      pat.appendChild(bgRect);
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', '0');
      line.setAttribute('y1', '0');
      line.setAttribute('x2', '0');
      line.setAttribute('y2', '10');
      line.setAttribute('stroke', colorHex);
      line.setAttribute('stroke-width', '3');
      line.setAttribute('stroke-opacity', String(Math.min(1, opacity + 0.12)));
      pat.appendChild(line);
    } else if (patternType === 'cross') {
      pat.setAttribute('width', '12');
      pat.setAttribute('height', '12');
      bgRect.setAttribute('width', '12');
      bgRect.setAttribute('height', '12');
      pat.appendChild(bgRect);
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', 'M 0 0 L 12 12 M 12 0 L 0 12');
      path.setAttribute('stroke', colorHex);
      path.setAttribute('stroke-width', '1.8');
      path.setAttribute('stroke-opacity', String(Math.min(1, opacity + 0.1)));
      pat.appendChild(path);
    } else if (patternType === 'dots') {
      pat.setAttribute('width', '12');
      pat.setAttribute('height', '12');
      bgRect.setAttribute('width', '12');
      bgRect.setAttribute('height', '12');
      pat.appendChild(bgRect);
      const c1 = document.createElementNS(ns, 'circle');
      c1.setAttribute('cx', '3');
      c1.setAttribute('cy', '3');
      c1.setAttribute('r', '2.1');
      c1.setAttribute('fill', colorHex);
      c1.setAttribute('fill-opacity', String(Math.min(1, opacity + 0.15)));
      const c2 = document.createElementNS(ns, 'circle');
      c2.setAttribute('cx', '9');
      c2.setAttribute('cy', '9');
      c2.setAttribute('r', '2.1');
      c2.setAttribute('fill', colorHex);
      c2.setAttribute('fill-opacity', String(Math.min(1, opacity + 0.15)));
      pat.appendChild(c1);
      pat.appendChild(c2);
    } else if (patternType === 'forest') {
      pat.setAttribute('width', '18');
      pat.setAttribute('height', '18');
      bgRect.setAttribute('width', '18');
      bgRect.setAttribute('height', '18');
      pat.appendChild(bgRect);
      const tree = document.createElementNS(ns, 'path');
      tree.setAttribute('d', 'M 9 2 L 14 11 L 10.5 11 L 10.5 15 L 7.5 15 L 7.5 11 L 4 11 Z');
      tree.setAttribute('fill', colorHex);
      tree.setAttribute('fill-opacity', String(Math.min(1, opacity + 0.15)));
      pat.appendChild(tree);
    }

    defs.appendChild(pat);
    return `url(#${patId})`;
  }

  function renderAllGisLayers() {
    if (!gis.map || !gis.L) return;
    const L = gis.L;

    // Clear existing layer groups
    gis.layerGroupsById.forEach((lg) => {
      if (gis.map.hasLayer(lg)) gis.map.removeLayer(lg);
    });
    gis.layerGroupsById.clear();
    syncGisVisButton();

    const hasVisibleTempWeather = gis.layers.some((l) => l.isTemporaryWeather && l.visible);
    if (!gis.layersGlobalVisible && !hasVisibleTempWeather) {
      renderDraftLayer();
      renderMeasureLayer();
      return;
    }

    // Sort by zOrder ascending (lowest drawn first, highest on top)
    const sorted = [...gis.layers].sort((a, b) => (a.zOrder || 0) - (b.zOrder || 0));

    sorted.forEach((layer, zIdx) => {
      if (!layer.visible) return;
      if (!gis.layersGlobalVisible && !layer.isTemporaryWeather) return;
      const lg = L.layerGroup().addTo(gis.map);
      gis.layerGroupsById.set(layer.id, lg);

      const isTempWeather = Boolean(layer.isTemporaryWeather);
      const interactive = Boolean(gis.modeActive || gis.bottomTabActive || isTempWeather);
      const isSelectedLayer = layer.id === gis.activeLayerId;
      const op = Number.isFinite(layer.opacity) ? layer.opacity : 0.78;
      const weight = Number(layer.strokeWeight) || 4;
      const layerRenderer =
        isTempWeather && layer.routeZPos === 'below' && gis.svgBelowRenderer
          ? gis.svgBelowRenderer
          : gis.svgRenderer;
      const weatherPane =
        isTempWeather && layer.routeZPos === 'below' ? 'gisBelowPane' : 'gisMarkerPane';

      (layer.features || []).forEach((feat) => {
        const isSelFeat =
          gis.selectedFeature &&
          gis.selectedFeature.layerId === layer.id &&
          gis.selectedFeature.featureId === feat.id;
        const strokeCol = isSelFeat ? '#f59e0b' : (feat.strokeColor || layer.strokeColor);
        const fillCol = feat.fillColor || layer.fillColor;
        const featWeight = Number(feat.strokeWeight) || weight;

        if (feat.type === 'polygon' && Array.isArray(feat.coords) && feat.coords.length >= 3) {
          const polyFillOp =
            Number.isFinite(feat.fillOpacity)
              ? feat.fillOpacity
              : layer.fillPattern && layer.fillPattern !== 'solid'
                ? 1
                : op * 0.48;
          const poly = L.polygon(feat.coords, {
            renderer: layerRenderer,
            color: strokeCol,
            weight: isSelFeat ? featWeight + 2 : (isTempWeather ? Math.min(featWeight, 2) : featWeight),
            opacity: isTempWeather ? Math.min(0.85, polyFillOp + 0.25) : Math.min(1, op + 0.15),
            fillColor: fillCol,
            fillOpacity: polyFillOp,
            dashArray: isSelFeat ? '6 4' : null,
            interactive
          }).addTo(lg);

          // Apply SVG fill pattern after path is mounted
          if (!isTempWeather && layer.fillPattern && layer.fillPattern !== 'solid') {
            const patUrl = ensureSvgPattern(layer.fillPattern, fillCol, op);
            if (patUrl && poly._path) {
              poly._path.setAttribute('fill', patUrl);
              poly._path.setAttribute('fill-opacity', '1');
            }
          }

          const areaM2 = feat.areaM2 || computePolygonAreaM2(feat.coords);
          const perimM = feat.perimeterM || computePathLengthM(feat.coords, true);

          // Show area & perimeter label right inside the selected polygon
          if (isSelFeat) {
            const center = poly.getBounds().getCenter();
            const areaIcon = L.divIcon({
              className: '',
              html: `<div class="gis-area-inside-label mono">
                <div class="gis-area-inside-main">📐 ${escHtml(formatArea(areaM2))}</div>
                <div class="gis-area-inside-sub">${escHtml(feat.name || 'Polígono')} · Perím: ${escHtml(formatDist(perimM))}</div>
              </div>`,
              iconSize: [0, 0],
              iconAnchor: [0, 0]
            });
            L.marker(center, {
              icon: areaIcon,
              interactive: false,
              pane: 'gisMarkerPane',
              zIndexOffset: 760
            }).addTo(lg);
          }

          if (interactive) {
            const tip = feat.weatherType === 'rain'
              ? `${feat.name || 'Lluvia'} · ${Number(feat.rainProbPct || 0)}% · ${Number(feat.rainMm || 0).toFixed(1)} mm/h`
              : `${feat.name || 'Polígono'} · ${formatArea(areaM2)}`;
            poly.bindTooltip(tip, { sticky: true });
            poly.on('click', (ev) => {
              if (!gis.modeActive) {
                if (isTempWeather && gis.map) {
                  L.DomEvent.stopPropagation(ev);
                  L.popup({ maxWidth: 270 })
                    .setLatLng(ev.latlng)
                    .setContent(buildFeaturePopupHtml(layer, feat))
                    .openOn(gis.map);
                  return;
                }
                if (!gis.bottomTabActive) return;
                L.DomEvent.stopPropagation(ev);
                selectGisFeature(layer.id, feat.id, true);
                return;
              }
              if (gis.tool === 'delete') {
                L.DomEvent.stopPropagation(ev);
                deleteFeatureWithConfirm(layer.id, feat.id);
                return;
              }
              if (gis.tool !== 'select') return;
              L.DomEvent.stopPropagation(ev);
              const wasAlreadySelected =
                gis.selectedFeature &&
                gis.selectedFeature.layerId === layer.id &&
                gis.selectedFeature.featureId === feat.id;
              selectGisFeature(layer.id, feat.id);
              if (wasAlreadySelected && gis.map) {
                L.popup({ maxWidth: 270 })
                  .setLatLng(ev.latlng)
                  .setContent(buildFeaturePopupHtml(layer, feat))
                  .openOn(gis.map);
              }
            });
          }

          // Interactive vertex handles when this polygon is selected in edit mode
          if (gis.modeActive && isSelFeat && (gis.tool === 'select' || gis.tool === 'delete')) {
            renderFeatureVertexHandles(lg, layer, feat, poly);
          }
        } else if (feat.type === 'polyline' && Array.isArray(feat.coords) && feat.coords.length >= 2) {
          const line = L.polyline(feat.coords, {
            renderer: layerRenderer,
            color: strokeCol,
            weight: isSelFeat ? featWeight + 2 : featWeight,
            opacity: Number.isFinite(feat.fillOpacity) ? Math.min(1, feat.fillOpacity + 0.2) : op,
            lineCap: 'round',
            lineJoin: 'round',
            interactive
          }).addTo(lg);

          if (feat.weatherType === 'wind' && feat.coords.length >= 2) {
            const p0 = feat.coords[feat.coords.length - 2];
            const p1 = feat.coords[feat.coords.length - 1];
            const dLat = p1[0] - p0[0];
            const dLon = (p1[1] - p0[1]) * Math.cos((p1[0] * Math.PI) / 180);
            const deg = (Math.atan2(dLon, dLat) * 180) / Math.PI;
            const arrowIcon = L.divIcon({
              className: '',
              html: `<div style="transform:rotate(${deg.toFixed(1)}deg);color:${escHtml(strokeCol)};font-size:15px;font-weight:900;line-height:1;text-shadow:0 0 2px #fff;pointer-events:none">▲</div>`,
              iconSize: [16, 16],
              iconAnchor: [8, 8]
            });
            L.marker(p1, {
              icon: arrowIcon,
              interactive: false,
              pane: weatherPane === 'gisBelowPane' ? 'gisBelowPane' : 'gisMarkerPane',
              zIndexOffset: isTempWeather && layer.routeZPos === 'below' ? 385 : 680
            }).addTo(lg);
          }

          if (interactive) {
            const lenM = feat.lengthM || computePathLengthM(feat.coords, false);
            const tip = feat.weatherType === 'wind'
              ? `${feat.name || 'Viento'} · ${Number(feat.windSpeedKmh || 0).toFixed(0)} km/h (${feat.windDirCard || ''})`
              : `${feat.name || 'Línea'} · ${formatDist(lenM)}`;
            line.bindTooltip(tip, { sticky: true });
            line.on('click', (ev) => {
              if (!gis.modeActive) {
                if (isTempWeather && gis.map) {
                  L.DomEvent.stopPropagation(ev);
                  L.popup({ maxWidth: 270 })
                    .setLatLng(ev.latlng)
                    .setContent(buildFeaturePopupHtml(layer, feat))
                    .openOn(gis.map);
                  return;
                }
                if (!gis.bottomTabActive) return;
                L.DomEvent.stopPropagation(ev);
                selectGisFeature(layer.id, feat.id, true);
                return;
              }
              if (gis.tool === 'delete') {
                L.DomEvent.stopPropagation(ev);
                deleteFeatureWithConfirm(layer.id, feat.id);
                return;
              }
              if (gis.tool !== 'select') return;
              L.DomEvent.stopPropagation(ev);
              const wasAlreadySelected =
                gis.selectedFeature &&
                gis.selectedFeature.layerId === layer.id &&
                gis.selectedFeature.featureId === feat.id;
              selectGisFeature(layer.id, feat.id);
              if (wasAlreadySelected && gis.map) {
                L.popup({ maxWidth: 270 })
                  .setLatLng(ev.latlng)
                  .setContent(buildFeaturePopupHtml(layer, feat))
                  .openOn(gis.map);
              }
            });
          }

          if (gis.modeActive && isSelFeat && (gis.tool === 'select' || gis.tool === 'delete')) {
            renderFeatureVertexHandles(lg, layer, feat, line);
          }
        } else if (
          POINT_KINDS.includes(feat.type) &&
          Number.isFinite(feat.lat) &&
          Number.isFinite(feat.lon)
        ) {
          const badgeBg =
            feat.type === 'tree'
              ? '#15803d'
              : feat.type === 'task'
                ? feat.status === 'Completada'
                  ? '#16a34a'
                  : feat.priority === 'Alta'
                    ? '#dc2626'
                    : '#d97706'
                : feat.type === 'mushroom'
                  ? '#92400e'
                  : feat.type === 'archaeology'
                    ? '#7c2d12'
                    : feat.type === 'custom'
                      ? layer.strokeColor || '#6d28d9'
                      : layer.strokeColor || '#0284c7';
          const ico =
            feat.type === 'tree'
              ? '🌲'
              : feat.type === 'task'
                ? feat.status === 'Completada'
                  ? '✅'
                  : '📋'
                : feat.type === 'mushroom'
                  ? '🍄'
                  : feat.type === 'archaeology'
                    ? '🏺'
                    : feat.type === 'custom'
                      ? feat.icon || '✨'
                      : feat.icon || '📌';
          const countPill =
            feat.type === 'tree' && Number(feat.count) > 1
              ? `<span class="gis-pin-count">${Number(feat.count)}</span>`
              : '';
          const icon = L.divIcon({
            className: '',
            html: `<div class="gis-field-pin ${isSelFeat ? 'is-selected' : ''}" style="background:${badgeBg};opacity:${op}"><span>${ico}</span>${countPill}</div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14]
          });
          const mk = L.marker([feat.lat, feat.lon], {
            icon,
            interactive,
            pane: 'gisMarkerPane',
            zIndexOffset: 450 + zIdx * 10 + (isSelectedLayer ? 20 : 0)
          }).addTo(lg);

          if (interactive) {
            mk.bindTooltip(feat.name || (feat.type === 'tree' ? feat.species : feat.type === 'task' ? feat.taskType : feat.type === 'mushroom' ? feat.mushroomSpecies : feat.type === 'archaeology' ? feat.archElement : '') || 'Punto GIS', {
              direction: 'top'
            });
            mk.on('click', (ev) => {
              if (!gis.modeActive) {
                if (!gis.bottomTabActive) return;
                L.DomEvent.stopPropagation(ev);
                selectGisFeature(layer.id, feat.id, true);
                return;
              }
              if (gis.tool === 'delete') {
                L.DomEvent.stopPropagation(ev);
                deleteFeatureWithConfirm(layer.id, feat.id);
                return;
              }
              if (gis.tool !== 'select') return;
              L.DomEvent.stopPropagation(ev);
              selectGisFeature(layer.id, feat.id);
              if (gis.map) {
                L.popup({ maxWidth: 270 })
                  .setLatLng([feat.lat, feat.lon])
                  .setContent(buildFeaturePopupHtml(layer, feat))
                  .openOn(gis.map);
              }
            });
          }
        }
      });
    });

    renderDraftLayer();
    renderMeasureLayer();
  }

  function deleteFeatureWithConfirm(layerId, featId) {
    const l = gis.layers.find((x) => x.id === layerId);
    const f = l && (l.features || []).find((x) => x.id === featId);
    if (!l || !f) return;
    const kindLbl = f.type === 'polygon' ? 'el polígono' : f.type === 'polyline' ? 'la línea' : 'el elemento';
    if (!confirm(`¿Eliminar ${kindLbl} «${f.name || 'sin nombre'}» completo?`)) return;
    l.features = (l.features || []).filter((x) => x.id !== featId);
    if (gis.selectedFeature && gis.selectedFeature.featureId === featId) gis.selectedFeature = null;
    saveLayers();
    if (gis.map) gis.map.closePopup();
    renderAllGisLayers();
    renderGisPanel();
    renderGisTelemetryTab();
    updateGisToolbarStatus();
    syncDeleteSelectedButton();
    gis.toast(`🗑 ${f.type === 'polygon' ? 'Polígono' : f.type === 'polyline' ? 'Línea' : 'Elemento'} eliminado.`);
  }

  function deleteVertexFromFeature(layer, feat, vIdx) {
    if (!layer || !feat || !Array.isArray(feat.coords)) return;
    const minPts = feat.type === 'polygon' ? 3 : 2;
    if (feat.coords.length <= minPts) {
      const msg =
        feat.type === 'polygon'
          ? `Un polígono necesita al menos 3 vértices. ¿Eliminar el polígono «${feat.name || 'Polígono'}» completo?`
          : `Una línea necesita al menos 2 puntos. ¿Eliminar la línea «${feat.name || 'Línea'}» completa?`;
      if (confirm(msg)) {
        layer.features = (layer.features || []).filter((x) => x.id !== feat.id);
        if (gis.selectedFeature && gis.selectedFeature.featureId === feat.id) gis.selectedFeature = null;
        saveLayers();
        renderAllGisLayers();
        renderGisPanel();
        renderGisTelemetryTab();
        updateGisToolbarStatus();
        syncDeleteSelectedButton();
        gis.toast('🗑 Elemento eliminado.');
      }
      return;
    }
    feat.coords.splice(vIdx, 1);
    if (feat.type === 'polygon') {
      feat.areaM2 = computePolygonAreaM2(feat.coords);
      feat.perimeterM = computePathLengthM(feat.coords, true);
    } else {
      feat.lengthM = computePathLengthM(feat.coords, false);
    }
    saveLayers();
    renderAllGisLayers();
    renderGisPanel();
    renderGisTelemetryTab();
    updateGisToolbarStatus();
    gis.toast('🗑 Vértice eliminado.');
  }

  function renderFeatureVertexHandles(lg, layer, feat, shapeLayer) {
    if (!gis.L || !gis.map || !Array.isArray(feat.coords)) return;
    const L = gis.L;
    const isDelete = gis.tool === 'delete';

    feat.coords.forEach((coord, vIdx) => {
      const vIcon = L.divIcon({
        className: '',
        html: `<div class="gis-vertex-handle ${isDelete ? 'is-delete' : ''}" data-gis-vidx="${vIdx}">${isDelete ? '✕' : vIdx + 1}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
      const vMk = L.marker(coord, {
        icon: vIcon,
        interactive: true,
        pane: 'gisMarkerPane',
        zIndexOffset: 860
      }).addTo(lg);

      if (isDelete) {
        vMk.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          deleteVertexFromFeature(layer, feat, vIdx);
        });
        return;
      }

      // Long-press + drag to reposition vertex smoothly on touch & desktop
      const el = vMk.getElement();
      if (!el) return;
      const handleDiv = el.querySelector('.gis-vertex-handle') || el;
      let holdTimer = null;
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let activePointerId = null;

      const cancelHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
      };

      const onPointerMove = (ev) => {
        if (activePointerId !== null && ev.pointerId !== activePointerId) return;
        if (!dragging) {
          if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) {
            cancelHold();
            cleanup();
          }
          return;
        }
        ev.preventDefault();
        ev.stopPropagation();
        const pt = gis.map.mouseEventToContainerPoint(ev);
        const ll = gis.map.containerPointToLatLng(pt);
        const nextCoord = [Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6))];
        feat.coords[vIdx] = nextCoord;
        vMk.setLatLng(nextCoord);
        if (shapeLayer && typeof shapeLayer.setLatLngs === 'function') {
          shapeLayer.setLatLngs(feat.coords);
        }
        if (feat.type === 'polygon') {
          feat.areaM2 = computePolygonAreaM2(feat.coords);
          feat.perimeterM = computePathLengthM(feat.coords, true);
        } else {
          feat.lengthM = computePathLengthM(feat.coords, false);
        }
        updateGisToolbarStatus();
      };

      const cleanup = () => {
        cancelHold();
        if (dragging) {
          dragging = false;
          handleDiv.classList.remove('is-dragging');
          if (gis.map && gis.map.dragging) gis.map.dragging.enable();
          saveLayers();
          renderAllGisLayers();
          renderGisPanel();
          renderGisTelemetryTab();
          updateGisToolbarStatus();
          gis.toast('✅ Vértice actualizado.', 1500);
        }
        activePointerId = null;
        window.removeEventListener('pointermove', onPointerMove, { capture: true });
        window.removeEventListener('pointerup', onPointerEnd, { capture: true });
        window.removeEventListener('pointercancel', onPointerEnd, { capture: true });
      };

      const onPointerEnd = (ev) => {
        if (activePointerId !== null && ev.pointerId !== activePointerId) return;
        cleanup();
      };

      el.addEventListener('pointerdown', (ev) => {
        if (ev.button && ev.button !== 0) return;
        ev.stopPropagation();
        startX = ev.clientX;
        startY = ev.clientY;
        activePointerId = ev.pointerId;
        window.addEventListener('pointermove', onPointerMove, { capture: true, passive: false });
        window.addEventListener('pointerup', onPointerEnd, { capture: true });
        window.addEventListener('pointercancel', onPointerEnd, { capture: true });
        cancelHold();
        holdTimer = setTimeout(() => {
          holdTimer = null;
          dragging = true;
          handleDiv.classList.add('is-dragging');
          if (gis.map && gis.map.dragging) gis.map.dragging.disable();
          if (navigator.vibrate) try { navigator.vibrate(25); } catch (_) {}
          gis.toast('✋ Arrastra el vértice y suelta para moverlo.', 1600);
        }, 260);
      });
    });
  }

  function buildFeaturePopupHtml(layer, feat) {
    const safeLayerId = escHtml(layer.id);
    const safeFeatId = escHtml(feat.id);
    let body = '';
    if (feat.type === 'polygon') {
      const areaM2 = feat.areaM2 || computePolygonAreaM2(feat.coords);
      const perimM = feat.perimeterM || computePathLengthM(feat.coords, true);
      const rainHtml =
        feat.weatherType === 'rain' || Number.isFinite(feat.rainProbPct) || Number.isFinite(feat.rainMm)
          ? `<div style="margin-top:3px">🌧 <strong>Probabilidad:</strong> ${Number(feat.rainProbPct || 0)}% · <strong>Precipitación:</strong> ${Number(feat.rainMm || 0).toFixed(1)} mm/h</div>`
          : '';
      body = `
        <div class="mono" style="font-size:11px;margin:4px 0">
          ${rainHtml}
          <div>📐 <strong>Área:</strong> ${escHtml(formatArea(areaM2))}</div>
          <div>📏 <strong>Perímetro:</strong> ${escHtml(formatDist(perimM))}</div>
        </div>`;
    } else if (feat.type === 'polyline') {
      const lenM = feat.lengthM || computePathLengthM(feat.coords, false);
      const windHtml =
        feat.weatherType === 'wind' || Number.isFinite(feat.windSpeedKmh)
          ? `<div>💨 <strong>Dirección:</strong> ${Number(feat.windDirDeg || 0)}° (${escHtml(feat.windDirCard || '')}) · <strong>Fuerza:</strong> ${Number(feat.windSpeedKmh || 0).toFixed(0)} km/h</div>`
          : '';
      body = `<div class="mono" style="font-size:11px;margin:4px 0">${windHtml}<div>📏 <strong>Longitud:</strong> ${escHtml(formatDist(lenM))}</div></div>`;
    } else if (feat.type === 'tree') {
      body = `
        <div style="font-size:11.5px;margin:4px 0">
          <div>🌲 <strong>Especie:</strong> ${escHtml(feat.species || 'Árbol')}</div>
          <div>🔢 <strong>Ejemplares:</strong> ${Number(feat.count) || 1} · <strong>Año:</strong> ${escHtml(feat.year || '—')}</div>
          <div>💚 <strong>Estado:</strong> ${escHtml(feat.status || 'Sano')}</div>
        </div>`;
    } else if (feat.type === 'task') {
      const nextStatus = feat.status === 'Completada' ? 'Pendiente' : 'Completada';
      body = `
        <div style="font-size:11.5px;margin:4px 0">
          <div>📋 <strong>Tipo:</strong> ${escHtml(feat.taskType || 'Tarea')}</div>
          <div>⚡ <strong>Prioridad:</strong> ${escHtml(feat.priority || 'Media')} · <strong>Estado:</strong> ${escHtml(feat.status || 'Pendiente')}</div>
          ${feat.dueDate ? `<div>📅 <strong>Fecha:</strong> ${escHtml(feat.dueDate)}</div>` : ''}
          ${feat.estimatedDuration ? `<div>⏱ <strong>Duración est.:</strong> ${escHtml(feat.estimatedDuration)}</div>` : ''}
        </div>
        <button type="button" class="btn btn-primary btn-sm btn-block" style="margin-bottom:5px" onclick="window.__gisToggleTaskStatus('${safeLayerId}','${safeFeatId}','${nextStatus}')">
          ${feat.status === 'Completada' ? '↩ Marcar pendiente' : '✅ Marcar completada'}
        </button>`;
    } else if (feat.type === 'mushroom') {
      body = `
        <div style="font-size:11.5px;margin:4px 0">
          <div>🍄 <strong>Especie:</strong> ${escHtml(feat.mushroomSpecies || 'Seta')}</div>
          ${feat.mushroomQuantity ? `<div>⚖️ <strong>Cantidad:</strong> ${escHtml(feat.mushroomQuantity)}</div>` : ''}
          ${feat.mushroomHabitat ? `<div>🌳 <strong>Hábitat:</strong> ${escHtml(feat.mushroomHabitat)}</div>` : ''}
          ${feat.mushroomState ? `<div>🔍 <strong>Estado:</strong> ${escHtml(feat.mushroomState)}</div>` : ''}
          ${feat.foundDate ? `<div>📅 <strong>Fecha:</strong> ${escHtml(feat.foundDate)}</div>` : ''}
        </div>`;
    } else if (feat.type === 'archaeology') {
      body = `
        <div style="font-size:11.5px;margin:4px 0">
          <div>🏺 <strong>Elemento:</strong> ${escHtml(feat.archElement || 'Hallazgo')}</div>
          ${feat.archEra ? `<div>⏳ <strong>Época:</strong> ${escHtml(feat.archEra)}</div>` : ''}
          ${feat.archMaterial ? `<div>🪨 <strong>Material:</strong> ${escHtml(feat.archMaterial)}</div>` : ''}
          ${feat.archCondition ? `<div>🛡 <strong>Conservación:</strong> ${escHtml(feat.archCondition)}</div>` : ''}
          ${feat.archContext ? `<div>📍 <strong>Contexto:</strong> ${escHtml(feat.archContext)}</div>` : ''}
          ${feat.foundDate ? `<div>📅 <strong>Fecha:</strong> ${escHtml(feat.foundDate)}</div>` : ''}
        </div>`;
    } else if (feat.type === 'custom') {
      body = `
        <div style="font-size:11.5px;margin:4px 0">
          <div>${escHtml(feat.icon || '✨')} <strong>Tipo:</strong> Personalizado</div>
          ${feat.customDate ? `<div>📅 <strong>Fecha:</strong> ${escHtml(feat.customDate)}</div>` : ''}
        </div>`;
    }

    return `<div class="popup-card">
      <div class="popup-cat" style="color:${escHtml(layer.strokeColor)}">🗂 ${escHtml(layer.name)}</div>
      <div class="popup-title">${escHtml(feat.name || 'Elemento GIS')}</div>
      ${body}
      ${feat.notes ? `<div class="popup-desc">${escHtml(feat.notes)}</div>` : ''}
      <div style="display:flex;gap:5px;margin-top:6px">
        <button type="button" class="btn btn-secondary btn-sm" style="flex:1" onclick="window.__gisEditFeature('${safeLayerId}','${safeFeatId}')">✏️ Editar</button>
        <button type="button" class="btn btn-danger btn-sm" onclick="window.__gisDeleteFeature('${safeLayerId}','${safeFeatId}')">🗑</button>
      </div>
    </div>`;
  }

  function renderDraftLayer() {
    if (!gis.draftLayerGroup || !gis.L) return;
    const L = gis.L;
    gis.draftLayerGroup.clearLayers();
    if (!gis.modeActive || gis.draftCoords.length === 0) return;

    const active = getActiveLayer();
    const col = (active && active.strokeColor) || '#15803d';
    const fill = (active && active.fillColor) || '#22c55e';
    const w = (active && active.strokeWeight) || 4;

    if (gis.tool === 'polygon' && gis.draftCoords.length >= 3) {
      L.polygon(gis.draftCoords, {
        renderer: gis.svgRenderer,
        color: col,
        weight: w,
        fillColor: fill,
        fillOpacity: 0.28,
        dashArray: '6 5',
        interactive: false
      }).addTo(gis.draftLayerGroup);
    } else if (gis.draftCoords.length >= 2) {
      L.polyline(gis.draftCoords, {
        renderer: gis.svgRenderer,
        color: col,
        weight: w,
        dashArray: '6 5',
        interactive: false
      }).addTo(gis.draftLayerGroup);
    }

    gis.draftCoords.forEach((c, idx) => {
      const isStartClosable = gis.tool === 'polygon' && idx === 0 && gis.draftCoords.length >= 3;
      const pin = L.divIcon({
        className: '',
        html: `<div class="editor-open-end-pin" style="background:${isStartClosable ? '#16a34a' : idx === 0 ? '#0284c7' : col}">${isStartClosable ? '↻' : idx + 1}</div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11]
      });
      const mk = L.marker(c, {
        icon: pin,
        pane: 'gisMarkerPane',
        zIndexOffset: 820,
        interactive: isStartClosable
      }).addTo(gis.draftLayerGroup);
      if (isStartClosable) {
        mk.bindTooltip('Pulsa aquí para guardar el polígono', { direction: 'top' });
        mk.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          finishDraftShape();
        });
      }
    });

    updateGisToolbarStatus();
  }

  function renderMeasureLayer() {
    if (!gis.measureLayerGroup || !gis.L) return;
    const L = gis.L;
    gis.measureLayerGroup.clearLayers();
    if (!gis.modeActive || gis.measureCoords.length === 0) return;

    const coords = gis.measureCoords;
    if (coords.length >= 3) {
      L.polygon(coords, {
        renderer: gis.svgRenderer,
        color: '#f59e0b',
        weight: 2.5,
        dashArray: '6 4',
        fillColor: '#fbbf24',
        fillOpacity: 0.2,
        interactive: false
      }).addTo(gis.measureLayerGroup);
    } else if (coords.length === 2) {
      L.polyline(coords, {
        renderer: gis.svgRenderer,
        color: '#f59e0b',
        weight: 3,
        dashArray: '6 4',
        interactive: false
      }).addTo(gis.measureLayerGroup);
    }

    let totalM = 0;
    coords.forEach((c, idx) => {
      if (idx > 0) {
        const segM = haversineMeters(coords[idx - 1][0], coords[idx - 1][1], c[0], c[1]);
        totalM += segM;
        const mid = [(coords[idx - 1][0] + c[0]) / 2, (coords[idx - 1][1] + c[1]) / 2];
        const segLbl = L.divIcon({
          className: '',
          html: `<div class="gis-measure-tag mono">${formatDist(segM)}</div>`,
          iconSize: [70, 20],
          iconAnchor: [35, 10]
        });
        L.marker(mid, { icon: segLbl, interactive: false, pane: 'gisMarkerPane', zIndexOffset: 830 }).addTo(gis.measureLayerGroup);
      }
      const dot = L.divIcon({
        className: '',
        html: `<div class="editor-open-end-pin" style="background:#d97706;width:18px;height:18px;font-size:10px">${idx + 1}</div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9]
      });
      L.marker(c, { icon: dot, interactive: false, pane: 'gisMarkerPane', zIndexOffset: 840 }).addTo(gis.measureLayerGroup);
    });

    updateGisToolbarStatus(totalM);
  }

  function updateGisToolbarStatus(measureTotalM = null) {
    const el = document.getElementById('gisToolbarStatus');
    if (!el) return;
    const active = getActiveLayer();
    const layerLbl = active ? active.name : 'Sin capa';

    if (gis.tool === 'measure') {
      const n = gis.measureCoords.length;
      if (n < 2) {
        el.textContent = `📏 Medir · Pulsa 2 o más puntos en el mapa`;
      } else {
        const distM = measureTotalM != null ? measureTotalM : computePathLengthM(gis.measureCoords, false);
        if (n >= 3) {
          const areaM2 = computePolygonAreaM2(gis.measureCoords);
          const perimM = computePathLengthM(gis.measureCoords, true);
          el.textContent = `📏 ${formatDist(distM)} · Perím: ${formatDist(perimM)} · Área: ${formatArea(areaM2)}`;
        } else {
          el.textContent = `📏 Distancia: ${formatDist(distM)}`;
        }
      }
      return;
    }

    if (gis.tool === 'polygon') {
      const n = gis.draftCoords.length;
      if (n >= 3) {
        const areaM2 = computePolygonAreaM2(gis.draftCoords);
        el.textContent = `⬟ ${layerLbl} · ${n} pts · ${formatArea(areaM2)}`;
      } else {
        el.textContent = `⬟ Polígono (${layerLbl}) · Pulsa vértices (${n})`;
      }
      return;
    }

    if (gis.tool === 'polyline') {
      const n = gis.draftCoords.length;
      const lenM = computePathLengthM(gis.draftCoords, false);
      el.textContent = `〰️ Línea (${layerLbl}) · ${n} pts · ${formatDist(lenM)}`;
      return;
    }

    if (gis.tool === 'delete') {
      el.textContent = `🗑 Borrar · Pulsa vértice para quitar punto, o tramo para borrar completo`;
      return;
    }

    if (gis.tool === 'tree') {
      el.textContent = `🌲 Árbol (${layerLbl}) · Pulsa en el mapa`;
      return;
    }
    if (gis.tool === 'task') {
      el.textContent = `📋 Tarea (${layerLbl}) · Pulsa en el mapa`;
      return;
    }
    if (gis.tool === 'point') {
      el.textContent = `📌 Punto campo (${layerLbl}) · Pulsa en el mapa`;
      return;
    }
    if (gis.tool === 'mushroom') {
      el.textContent = `🍄 Setas (${layerLbl}) · Pulsa en el mapa`;
      return;
    }
    if (gis.tool === 'archaeology') {
      el.textContent = `🏺 Arqueología (${layerLbl}) · Pulsa en el mapa`;
      return;
    }
    if (gis.tool === 'custom') {
      el.textContent = `✨ Personalizado (${layerLbl}) · Pulsa en el mapa`;
      return;
    }

    if (gis.selectedFeature) {
      const sl = gis.layers.find((x) => x.id === gis.selectedFeature.layerId);
      const sf = sl && (sl.features || []).find((x) => x.id === gis.selectedFeature.featureId);
      if (sf && sf.type === 'polygon') {
        const a = sf.areaM2 || computePolygonAreaM2(sf.coords);
        const p = sf.perimeterM || computePathLengthM(sf.coords, true);
        el.textContent = `⬟ ${sf.name || 'Polígono'} · ${formatArea(a)} · Perím: ${formatDist(p)}`;
        return;
      }
      if (sf && sf.type === 'polyline') {
        const len = sf.lengthM || computePathLengthM(sf.coords, false);
        el.textContent = `〰️ ${sf.name || 'Línea'} · ${formatDist(len)} · Mantén pulsado vértice para mover`;
        return;
      }
    }
    el.textContent = `✏️ Edición · ${layerLbl}`;
  }

  function finishDraftShape() {
    if (gis.tool !== 'polygon' && gis.tool !== 'polyline') return;
    const minPts = gis.tool === 'polygon' ? 3 : 2;
    if (gis.draftCoords.length < minPts) {
      gis.toast(gis.tool === 'polygon' ? 'Necesitas al menos 3 vértices para guardar un polígono.' : 'Necesitas al menos 2 puntos para la línea.');
      return;
    }
    const layer = ensureActiveLayer();
    const coords = gis.draftCoords.map((c) => [Number(c[0].toFixed(6)), Number(c[1].toFixed(6))]);
    const isPoly = gis.tool === 'polygon';
    const areaM2 = isPoly ? computePolygonAreaM2(coords) : 0;
    const perimM = computePathLengthM(coords, isPoly);
    const defaultName = isPoly
      ? `Polígono ${(layer.features || []).filter((f) => f.type === 'polygon').length + 1}`
      : `Línea ${(layer.features || []).filter((f) => f.type === 'polyline').length + 1}`;
    const feat = {
      id: 'gis-f-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
      type: isPoly ? 'polygon' : 'polyline',
      name: defaultName,
      coords,
      notes: '',
      areaM2: isPoly ? areaM2 : 0,
      perimeterM: isPoly ? perimM : 0,
      lengthM: isPoly ? 0 : perimM
    };
    layer.features.push(feat);
    gis.draftCoords = [];
    gis.selectedFeature = { layerId: layer.id, featureId: feat.id };
    saveLayers();
    renderAllGisLayers();
    renderGisPanel();
    renderGisTelemetryTab();
    syncDeleteSelectedButton();
    notifyVisibility();
    gis.toast(
      isPoly
        ? `⬟ ${feat.name} guardado · Área: ${formatArea(areaM2)} · Perím: ${formatDist(perimM)}`
        : `〰️ ${feat.name} guardada · ${formatDist(perimM)}`
    );
  }

  function openGeometryEditModal(layer, feat) {
    if (!layer || !feat) return;
    let overlay = document.getElementById('gisFieldFeatureModal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'gisFieldFeatureModal';
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '9400';
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.classList.remove('open');
      });
      document.body.appendChild(overlay);
    }
    const isPoly = feat.type === 'polygon';
    const metaInfo = isPoly
      ? `Área: ${formatArea(feat.areaM2 || computePolygonAreaM2(feat.coords))} · Perím: ${formatDist(feat.perimeterM || computePathLengthM(feat.coords, true))}`
      : `Longitud: ${formatDist(feat.lengthM || computePathLengthM(feat.coords, false))}`;

    overlay.innerHTML = `
      <div class="modal-card" style="max-width:410px;width:94vw">
        <div class="modal-head">
          <h3>${isPoly ? '⬟ Editar Polígono' : '〰️ Editar Línea'}</h3>
          <button type="button" class="btn btn-ghost btn-sm" id="btnCloseGisFieldModal">✕</button>
        </div>
        <form id="gisFieldForm" class="modal-body">
          <div style="font-size:11px;color:var(--ink-muted);margin-bottom:6px">
            Capa: <strong>${escHtml(layer.name)}</strong> · <span class="mono">${escHtml(metaInfo)}</span>
          </div>
          <div class="form-group">
            <label class="form-label" for="gisFeatName">Nombre</label>
            <input class="input" id="gisFeatName" type="text" value="${escHtml(feat.name || '')}" maxlength="60" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="gisFeatNotes">Observaciones / Notas</label>
            <textarea class="textarea" id="gisFeatNotes" rows="3" placeholder="Observaciones..." maxlength="400">${escHtml(feat.notes || '')}</textarea>
          </div>
          <div class="form-row">
            <button type="button" class="btn btn-secondary btn-sm" id="btnCancelGisField">Cancelar</button>
            <button type="submit" class="btn btn-primary btn-sm">Guardar cambios</button>
          </div>
        </form>
      </div>`;

    document.getElementById('btnCloseGisFieldModal').onclick = () => overlay.classList.remove('open');
    document.getElementById('btnCancelGisField').onclick = () => overlay.classList.remove('open');
    document.getElementById('gisFieldForm').onsubmit = (ev) => {
      ev.preventDefault();
      const nextName = (document.getElementById('gisFeatName').value || '').trim();
      const nextNotes = (document.getElementById('gisFeatNotes').value || '').trim();
      if (nextName) feat.name = nextName;
      feat.notes = nextNotes;
      saveLayers();
      overlay.classList.remove('open');
      if (gis.map) gis.map.closePopup();
      renderAllGisLayers();
      renderGisPanel();
      renderGisTelemetryTab();
      updateGisToolbarStatus();
      gis.toast(`✅ «${feat.name}» actualizado.`);
    };
    overlay.classList.add('open');
  }

  function openFieldFeatureModal(kind, lat, lon, opts = {}) {
    const editFeat = opts && opts.editFeat ? opts.editFeat : null;
    const layer = (opts && opts.layer) || ensureActiveLayer();
    const isEdit = Boolean(editFeat);
    const todayStr = new Date().toISOString().slice(0, 10);

    let overlay = document.getElementById('gisFieldFeatureModal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'gisFieldFeatureModal';
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '9400';
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.classList.remove('open');
      });
      document.body.appendChild(overlay);
    }

    const titleMap = {
      tree: isEdit ? '✏️ Editar Árbol' : '🌲 Marcar Árbol',
      task: isEdit ? '✏️ Editar Tarea' : '📋 Nueva Tarea',
      mushroom: isEdit ? '✏️ Editar Seta (CA/HU)' : '🍄 Marcar Seta (Cádiz / Huelva)',
      archaeology: isEdit ? '✏️ Editar Hallazgo Arqueológico' : '🏺 Nuevo Hallazgo Arqueológico',
      custom: isEdit ? '✏️ Editar Objeto Personalizado' : '✨ Nuevo Objeto Personalizado',
      point: isEdit ? '✏️ Editar Punto de Campo' : '📌 Nuevo Punto de Campo GIS'
    };
    const title = titleMap[kind] || titleMap.point;
    const ef = editFeat || {};

    let fieldsHtml = '';
    if (kind === 'tree') {
      const spVal = ef.species || TREE_SPECIES[0];
      const spOpts = TREE_SPECIES.includes(spVal) ? TREE_SPECIES : [spVal, ...TREE_SPECIES];
      const stVal = ef.status || 'Sano';
      fieldsHtml = `
        <div class="form-group">
          <label class="form-label" for="gisTreeSpecies">Especie</label>
          <select class="select" id="gisTreeSpecies">
            ${spOpts.map((s) => `<option value="${escHtml(s)}" ${s === spVal ? 'selected' : ''}>${escHtml(s)}</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="gisTreeCount">Nº árboles</label>
            <input class="input mono" id="gisTreeCount" type="number" min="1" max="50000" value="${Number(ef.count) || 1}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="gisTreeYear">Año</label>
            <input class="input mono" id="gisTreeYear" type="number" min="1950" max="2040" value="${escHtml(ef.year || new Date().getFullYear())}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="gisTreeStatus">Estado</label>
          <select class="select" id="gisTreeStatus">
            <option value="Sano" ${stVal === 'Sano' ? 'selected' : ''}>💚 Sano</option>
            <option value="Riego necesario" ${stVal === 'Riego necesario' ? 'selected' : ''}>💧 Riego necesario</option>
            <option value="Plaga / Seco" ${stVal === 'Plaga / Seco' ? 'selected' : ''}>⚠ Plaga / Seco</option>
            <option value="Reposición" ${stVal === 'Reposición' ? 'selected' : ''}>🌱 Reposición</option>
          </select>
        </div>`;
    } else if (kind === 'task') {
      const actions = Array.isArray(gisConfig.taskActions) && gisConfig.taskActions.length > 0 ? gisConfig.taskActions : DEFAULT_FOREST_TASKS;
      const curAction = ef.taskType || actions[0];
      const actionOpts = actions.includes(curAction) ? actions : [curAction, ...actions];
      const prioVal = ef.priority || 'Media';
      const statusVal = ef.status || 'Pendiente';
      fieldsHtml = `
        <div class="form-group">
          <label class="form-label" for="gisTaskType">Acción / Tipo de tarea</label>
          <select class="select" id="gisTaskType">
            ${actionOpts.map((t) => `<option value="${escHtml(t)}" ${t === curAction ? 'selected' : ''}>${escHtml(t)}</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="gisTaskPriority">Prioridad</label>
            <select class="select" id="gisTaskPriority">
              <option value="Media" ${prioVal === 'Media' ? 'selected' : ''}>Media</option>
              <option value="Alta" ${prioVal === 'Alta' ? 'selected' : ''}>Alta</option>
              <option value="Baja" ${prioVal === 'Baja' ? 'selected' : ''}>Baja</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="gisTaskStatus">Estado</label>
            <select class="select" id="gisTaskStatus">
              <option value="Pendiente" ${statusVal === 'Pendiente' ? 'selected' : ''}>Pendiente</option>
              <option value="En curso" ${statusVal === 'En curso' ? 'selected' : ''}>En curso</option>
              <option value="Completada" ${statusVal === 'Completada' ? 'selected' : ''}>Completada</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="gisTaskDate">Fecha prevista</label>
            <input class="input mono" id="gisTaskDate" type="date" value="${escHtml(ef.dueDate || todayStr)}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="gisTaskDuration">Duración est. (opc.)</label>
            <input class="input" id="gisTaskDuration" type="text" placeholder="Ej: 2 h, 1 día" value="${escHtml(ef.estimatedDuration || '')}" maxlength="30" />
          </div>
        </div>`;
    } else if (kind === 'mushroom') {
      const spVal = ef.mushroomSpecies || MUSHROOM_SPECIES[0];
      const spOpts = MUSHROOM_SPECIES.includes(spVal) ? MUSHROOM_SPECIES : [spVal, ...MUSHROOM_SPECIES];
      const habVal = ef.mushroomHabitat || MUSHROOM_HABITATS[0];
      const habOpts = MUSHROOM_HABITATS.includes(habVal) ? MUSHROOM_HABITATS : [habVal, ...MUSHROOM_HABITATS];
      const mState = ef.mushroomState || 'Joven / Óptimo';
      fieldsHtml = `
        <div class="form-group">
          <label class="form-label" for="gisMushroomSpecies">Especie (Cádiz / Huelva)</label>
          <select class="select" id="gisMushroomSpecies">
            ${spOpts.map((s) => `<option value="${escHtml(s)}" ${s === spVal ? 'selected' : ''}>${escHtml(s)}</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="gisMushroomQty">Cantidad / Peso</label>
            <input class="input" id="gisMushroomQty" type="text" placeholder="Ej: 5 ej. / 0.8 kg" value="${escHtml(ef.mushroomQuantity || '')}" maxlength="30" />
          </div>
          <div class="form-group">
            <label class="form-label" for="gisMushroomDate">Fecha</label>
            <input class="input mono" id="gisMushroomDate" type="date" value="${escHtml(ef.foundDate || todayStr)}" />
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="gisMushroomHabitat">Hábitat</label>
            <select class="select" id="gisMushroomHabitat">
              ${habOpts.map((h) => `<option value="${escHtml(h)}" ${h === habVal ? 'selected' : ''}>${escHtml(h)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="gisMushroomState">Estado / Tamaño</label>
            <select class="select" id="gisMushroomState">
              <option value="Joven / Óptimo" ${mState === 'Joven / Óptimo' ? 'selected' : ''}>Joven / Óptimo</option>
              <option value="Maduro" ${mState === 'Maduro' ? 'selected' : ''}>Maduro</option>
              <option value="Pasado / No recoger" ${mState === 'Pasado / No recoger' ? 'selected' : ''}>Pasado / No recoger</option>
              <option value="Solo observación" ${mState === 'Solo observación' ? 'selected' : ''}>Solo observación</option>
            </select>
          </div>
        </div>`;
    } else if (kind === 'archaeology') {
      const elVal = ef.archElement || ARCHAEOLOGY_ELEMENTS[0];
      const elOpts = ARCHAEOLOGY_ELEMENTS.includes(elVal) ? ARCHAEOLOGY_ELEMENTS : [elVal, ...ARCHAEOLOGY_ELEMENTS];
      const eraVal = ef.archEra || 'Indeterminada';
      const eraOpts = ARCHAEOLOGY_ERAS.includes(eraVal) ? ARCHAEOLOGY_ERAS : [eraVal, ...ARCHAEOLOGY_ERAS];
      const matVal = ef.archMaterial || ARCHAEOLOGY_MATERIALS[0];
      const matOpts = ARCHAEOLOGY_MATERIALS.includes(matVal) ? ARCHAEOLOGY_MATERIALS : [matVal, ...ARCHAEOLOGY_MATERIALS];
      const condVal = ef.archCondition || ARCHAEOLOGY_CONDITIONS[0];
      const ctxVal = ef.archContext || ARCHAEOLOGY_CONTEXTS[0];
      fieldsHtml = `
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="gisArchElement">Tipo de hallazgo</label>
            <select class="select" id="gisArchElement">
              ${elOpts.map((e) => `<option value="${escHtml(e)}" ${e === elVal ? 'selected' : ''}>${escHtml(e)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="gisArchEra">Época / Cultura</label>
            <select class="select" id="gisArchEra">
              ${eraOpts.map((e) => `<option value="${escHtml(e)}" ${e === eraVal ? 'selected' : ''}>${escHtml(e)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="gisArchMaterial">Material</label>
            <select class="select" id="gisArchMaterial">
              ${matOpts.map((m) => `<option value="${escHtml(m)}" ${m === matVal ? 'selected' : ''}>${escHtml(m)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="gisArchCondition">Conservación</label>
            <select class="select" id="gisArchCondition">
              ${ARCHAEOLOGY_CONDITIONS.map((c) => `<option value="${escHtml(c)}" ${c === condVal ? 'selected' : ''}>${escHtml(c)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="gisArchContext">Contexto</label>
            <select class="select" id="gisArchContext">
              ${ARCHAEOLOGY_CONTEXTS.map((c) => `<option value="${escHtml(c)}" ${c === ctxVal ? 'selected' : ''}>${escHtml(c)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="gisArchDate">Fecha</label>
            <input class="input mono" id="gisArchDate" type="date" value="${escHtml(ef.foundDate || todayStr)}" />
          </div>
        </div>`;
    } else if (kind === 'custom') {
      const iconVal = ef.icon || '✨';
      const iconOpts = CUSTOM_OBJECT_ICONS.includes(iconVal) ? CUSTOM_OBJECT_ICONS : [iconVal, ...CUSTOM_OBJECT_ICONS];
      fieldsHtml = `
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="gisCustomIcon">Icono</label>
            <select class="select" id="gisCustomIcon">
              ${iconOpts.map((ic) => `<option value="${escHtml(ic)}" ${ic === iconVal ? 'selected' : ''}>${ic}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="gisCustomDate">Fecha</label>
            <input class="input mono" id="gisCustomDate" type="date" value="${escHtml(ef.customDate || todayStr)}" />
          </div>
        </div>`;
    } else {
      const curIcon = ef.icon || '📌';
      fieldsHtml = `
        <div class="form-group">
          <label class="form-label" for="gisPointIcon">Símbolo</label>
          <select class="select" id="gisPointIcon">
            ${FIELD_POINT_ICONS.map((ic) => `<option value="${escHtml(ic.icon)}" ${ic.icon === curIcon ? 'selected' : ''}>${ic.icon} ${escHtml(ic.label)}</option>`).join('')}
          </select>
        </div>`;
    }

    const namePlaceholder =
      kind === 'tree'
        ? 'Ej: Rodal pinos norte'
        : kind === 'task'
          ? 'Ej: Desbroce linde sur'
          : kind === 'mushroom'
            ? 'Ej: Rodal níscalos pinar'
            : kind === 'archaeology'
              ? 'Ej: Fragmento ánfora romana'
              : kind === 'custom'
                ? 'Nombre del objeto personalizado'
                : 'Ej: Mojón 3 / Pozo';

    overlay.innerHTML = `
      <div class="modal-card" style="max-width:420px;width:94vw">
        <div class="modal-head">
          <h3>${title}</h3>
          <button type="button" class="btn btn-ghost btn-sm" id="btnCloseGisFieldModal">✕</button>
        </div>
        <form id="gisFieldForm" class="modal-body">
          <div style="font-size:11px;color:var(--ink-muted);margin-bottom:6px">
            Capa: <strong>${escHtml(layer.name)}</strong> · <span class="mono">${Number(lat).toFixed(5)}, ${Number(lon).toFixed(5)}</span>
          </div>
          <div class="form-group">
            <label class="form-label" for="gisFeatName">${kind === 'custom' ? 'Nombre' : 'Nombre / Referencia'}</label>
            <input class="input" id="gisFeatName" type="text" placeholder="${namePlaceholder}" value="${escHtml(ef.name || '')}" ${kind === 'custom' ? 'required' : ''} maxlength="60" />
          </div>
          ${fieldsHtml}
          <div class="form-group">
            <label class="form-label" for="gisFeatNotes">${kind === 'custom' ? 'Observaciones' : 'Notas / Observaciones'}</label>
            <textarea class="textarea" id="gisFeatNotes" rows="2" placeholder="Observaciones..." maxlength="400">${escHtml(ef.notes || '')}</textarea>
          </div>
          <div class="form-row">
            <button type="button" class="btn btn-secondary btn-sm" id="btnCancelGisField">Cancelar</button>
            <button type="submit" class="btn btn-primary btn-sm">${isEdit ? 'Guardar cambios' : 'Guardar en capa'}</button>
          </div>
        </form>
      </div>`;

    document.getElementById('btnCloseGisFieldModal').onclick = () => overlay.classList.remove('open');
    document.getElementById('btnCancelGisField').onclick = () => overlay.classList.remove('open');
    document.getElementById('gisFieldForm').onsubmit = (ev) => {
      ev.preventDefault();
      const customName = (document.getElementById('gisFeatName').value || '').trim();
      const notes = (document.getElementById('gisFeatNotes').value || '').trim();
      const feat = isEdit
        ? editFeat
        : {
            id: 'gis-f-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
            type: kind,
            lat: Number(lat.toFixed(6)),
            lon: Number(lon.toFixed(6))
          };
      feat.notes = notes;

      if (kind === 'tree') {
        feat.species = document.getElementById('gisTreeSpecies').value;
        feat.count = Math.max(1, parseInt(document.getElementById('gisTreeCount').value, 10) || 1);
        feat.year = parseInt(document.getElementById('gisTreeYear').value, 10) || new Date().getFullYear();
        feat.status = document.getElementById('gisTreeStatus').value;
        feat.name = customName || `${feat.species} (${feat.count})`;
      } else if (kind === 'task') {
        feat.taskType = document.getElementById('gisTaskType').value;
        feat.priority = document.getElementById('gisTaskPriority').value;
        feat.status = document.getElementById('gisTaskStatus').value;
        feat.dueDate = document.getElementById('gisTaskDate').value;
        const durEl = document.getElementById('gisTaskDuration');
        feat.estimatedDuration = durEl ? (durEl.value || '').trim() : '';
        feat.name = customName || feat.taskType;
      } else if (kind === 'mushroom') {
        feat.mushroomSpecies = document.getElementById('gisMushroomSpecies').value;
        feat.mushroomQuantity = (document.getElementById('gisMushroomQty').value || '').trim();
        feat.foundDate = document.getElementById('gisMushroomDate').value;
        feat.mushroomHabitat = document.getElementById('gisMushroomHabitat').value;
        feat.mushroomState = document.getElementById('gisMushroomState').value;
        feat.name = customName || feat.mushroomSpecies.split(' (')[0];
      } else if (kind === 'archaeology') {
        feat.archElement = document.getElementById('gisArchElement').value;
        feat.archEra = document.getElementById('gisArchEra').value;
        feat.archMaterial = document.getElementById('gisArchMaterial').value;
        feat.archCondition = document.getElementById('gisArchCondition').value;
        feat.archContext = document.getElementById('gisArchContext').value;
        feat.foundDate = document.getElementById('gisArchDate').value;
        feat.name = customName || feat.archElement;
      } else if (kind === 'custom') {
        feat.icon = document.getElementById('gisCustomIcon').value || '✨';
        feat.customDate = document.getElementById('gisCustomDate').value;
        feat.name = customName || 'Personalizado';
      } else {
        feat.icon = document.getElementById('gisPointIcon').value;
        feat.name = customName || 'Punto campo';
      }

      if (!isEdit) {
        layer.features.push(feat);
      }
      gis.selectedFeature = { layerId: layer.id, featureId: feat.id };
      saveLayers();
      overlay.classList.remove('open');
      if (gis.map) gis.map.closePopup();
      renderAllGisLayers();
      renderGisPanel();
      renderGisTelemetryTab();
      syncDeleteSelectedButton();
      updateGisToolbarStatus();
      notifyVisibility();
      gis.toast(
        isEdit
          ? `✅ «${feat.name}» actualizado.`
          : `✅ «${feat.name}» guardado en capa «${layer.name}».`
      );
    };
    overlay.classList.add('open');
  }

  function syncDeleteSelectedButton() {
    const delSelBtn = document.getElementById('btnGisDeleteSelected');
    if (!delSelBtn) return;
    const isDrawing = gis.draftCoords.length > 0 || gis.tool === 'polygon' || gis.tool === 'polyline' || gis.tool === 'measure';
    const hasSel = Boolean(gis.modeActive && !isDrawing && gis.selectedFeature);
    delSelBtn.style.display = hasSel ? '' : 'none';
  }

  function selectGisFeature(layerId, featureId, scrollPanelTop = false) {
    gis.selectedFeature = { layerId, featureId };
    renderAllGisLayers();
    renderGisTelemetryTab();
    updateGisToolbarStatus();
    syncDeleteSelectedButton();
    if (scrollPanelTop) {
      const panel = document.getElementById('gisTelemetryPanel');
      if (panel) panel.scrollTop = 0;
    }
  }

  function setGisTool(tool) {
    gis.tool = tool;
    gis.isSliding = false;
    gis.slidePointerId = null;
    gis.activePointers.clear();
    if (tool !== 'polygon' && tool !== 'polyline') {
      gis.draftCoords = [];
    }
    if (tool !== 'measure') {
      gis.measureCoords = [];
    }
    if (gis.map) {
      const c = gis.map.getContainer();
      if (c && !gis.modeActive) c.style.touchAction = '';
    }
    document.querySelectorAll('.gis-tool-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gisTool === tool);
    });
    const finishBtn = document.getElementById('btnGisFinishShape');
    const undoBtn = document.getElementById('btnGisUndoPt');
    const clearBtn = document.getElementById('btnGisClearDraft');
    if (finishBtn) finishBtn.style.display = tool === 'polygon' || tool === 'polyline' ? '' : 'none';
    if (undoBtn) undoBtn.style.display = tool === 'polygon' || tool === 'polyline' || tool === 'measure' ? '' : 'none';
    if (clearBtn) clearBtn.style.display = tool === 'polygon' || tool === 'polyline' || tool === 'measure' ? '' : 'none';

    syncDeleteSelectedButton();
    renderAllGisLayers();
    updateGisToolbarStatus();
  }

  function handleMapClick(lat, lon) {
    if (!gis.modeActive) return false;
    if (gis.tool === 'select') return false;

    if (gis.tool === 'measure') {
      gis.measureCoords.push([lat, lon]);
      renderMeasureLayer();
      return true;
    }

    if (gis.tool === 'polygon') {
      // Auto-close polygon if tapping near first vertex with >= 3 points
      if (gis.draftCoords.length >= 3 && gis.map) {
        const pCur = gis.map.latLngToContainerPoint([lat, lon]);
        const pStart = gis.map.latLngToContainerPoint(gis.draftCoords[0]);
        if (Math.hypot(pCur.x - pStart.x, pCur.y - pStart.y) <= 30) {
          finishDraftShape();
          return true;
        }
      }
      gis.draftCoords.push([lat, lon]);
      renderDraftLayer();
      return true;
    }

    if (gis.tool === 'polyline') {
      gis.draftCoords.push([lat, lon]);
      renderDraftLayer();
      return true;
    }

    if (POINT_KINDS.includes(gis.tool)) {
      openFieldFeatureModal(gis.tool, lat, lon);
      return true;
    }
    return false;
  }

  /* ========================================================================
     Standard GIS Import (GeoJSON, KML, KMZ, GPX) & Export (GeoJSON, KML)
     ======================================================================== */
  async function importGisFile(file) {
    if (!file) return;
    const rawName = String(file.name || 'capa-gis');
    const lowerName = rawName.toLowerCase();
    const ext = (lowerName.split('.').pop() || '').toLowerCase();
    const baseName = rawName.replace(/\.(kmz\.zip|kmz|kml|geojson|json|gpx|zip)$/i, '') || rawName;
    let features = [];

    try {
      const buf = await file.arrayBuffer();
      const head = new Uint8Array(buf.slice(0, 4));
      const isZipMagic = head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05);

      if (isZipMagic || ext === 'kmz' || lowerName.endsWith('.kmz.zip') || ext === 'zip') {
        if (!global.JSZip) throw new Error('JSZip no disponible para leer KMZ.');
        const zip = await global.JSZip.loadAsync(buf);
        const kmlName = Object.keys(zip.files).find((k) => !zip.files[k].dir && k.toLowerCase().endsWith('.kml'));
        if (!kmlName) throw new Error('El archivo KMZ/ZIP no contiene ningún archivo .kml.');
        const kmlText = await zip.files[kmlName].async('text');
        features = parseKmlToFeatures(kmlText);
      } else {
        const text = new TextDecoder('utf-8').decode(buf);
        const trimmed = text.trim();
        if (ext === 'geojson' || ext === 'json' || trimmed.startsWith('{') || trimmed.startsWith('[')) {
          const json = JSON.parse(text);
          features = parseGeoJsonToFeatures(json);
        } else if (ext === 'kml' || /<kml[\s>]/i.test(trimmed)) {
          features = parseKmlToFeatures(text);
        } else if (ext === 'gpx' || /<gpx[\s>]/i.test(trimmed)) {
          features = parseGpxToFeatures(text);
        } else {
          throw new Error('Formato no soportado. Usa GeoJSON, KML, KMZ o GPX.');
        }
      }

      if (features.length === 0) {
        gis.toast('No se encontraron geometrías válidas en el archivo.');
        return;
      }

      const layer = createNewLayer({ name: baseName, features });
      fitLayerBounds(layer);
      gis.toast(`🗂 Capa «${layer.name}» importada (${features.length} elementos).`);
    } catch (err) {
      gis.toast('Error importando capa GIS: ' + err.message);
    }
  }

  function parseGeoJsonToFeatures(json) {
    const out = [];
    const rawList =
      json && json.type === 'FeatureCollection' && Array.isArray(json.features)
        ? json.features
        : json && json.type === 'Feature'
          ? [json]
          : json && json.type && json.coordinates
            ? [{ type: 'Feature', properties: {}, geometry: json }]
            : [];

    const pushGeom = (geom, props, idx) => {
      if (!geom || !geom.type) return;
      const name = (props && (props.name || props.Name || props.title || props.id)) || `Elemento ${idx + 1}`;
      const notes = (props && (props.description || props.notes || props.desc)) || '';
      if (geom.type === 'Polygon' && Array.isArray(geom.coordinates) && geom.coordinates[0]) {
        const ring = geom.coordinates[0]
          .filter((c) => Array.isArray(c) && c.length >= 2)
          .map((c) => [Number(c[1]), Number(c[0])]);
        if (ring.length >= 3) {
          out.push({
            id: 'gis-f-' + Date.now().toString(36) + '-' + out.length,
            type: 'polygon',
            name: String(name),
            coords: ring,
            notes: String(notes),
            areaM2: computePolygonAreaM2(ring),
            perimeterM: computePathLengthM(ring, true)
          });
        }
      } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
        geom.coordinates.forEach((poly, pIdx) => {
          pushGeom({ type: 'Polygon', coordinates: poly }, { ...props, name: `${name} (${pIdx + 1})` }, idx);
        });
      } else if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
        const pts = geom.coordinates
          .filter((c) => Array.isArray(c) && c.length >= 2)
          .map((c) => [Number(c[1]), Number(c[0])]);
        if (pts.length >= 2) {
          out.push({
            id: 'gis-f-' + Date.now().toString(36) + '-' + out.length,
            type: 'polyline',
            name: String(name),
            coords: pts,
            notes: String(notes),
            lengthM: computePathLengthM(pts, false)
          });
        }
      } else if (geom.type === 'MultiLineString' && Array.isArray(geom.coordinates)) {
        geom.coordinates.forEach((line, lIdx) => {
          pushGeom({ type: 'LineString', coordinates: line }, { ...props, name: `${name} (${lIdx + 1})` }, idx);
        });
      } else if (geom.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
        const pType = props && props.gisFeatureType;
        const base = {
          id: 'gis-f-' + Date.now().toString(36) + '-' + out.length,
          name: String(name),
          lat: Number(geom.coordinates[1]),
          lon: Number(geom.coordinates[0]),
          notes: String(notes)
        };
        if (pType === 'tree') {
          out.push({
            ...base,
            type: 'tree',
            species: props.species || 'Árbol',
            count: Number(props.count) || 1,
            year: props.year || '',
            status: props.status || 'Sano'
          });
        } else if (pType === 'task') {
          out.push({
            ...base,
            type: 'task',
            taskType: props.taskType || 'Tarea',
            priority: props.priority || 'Media',
            status: props.status || 'Pendiente',
            dueDate: props.dueDate || '',
            estimatedDuration: props.estimatedDuration || ''
          });
        } else {
          out.push({ ...base, type: 'point', icon: (props && props.icon) || '📌' });
        }
      }
    };

    rawList.forEach((f, idx) => pushGeom(f.geometry, f.properties || {}, idx));
    return out;
  }

  function parseKmlCoords(coordText) {
    return String(coordText || '')
      .trim()
      .split(/\s+/)
      .map((tok) => {
        const parts = tok.split(',').map(Number);
        if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
          return [parts[1], parts[0]]; // [lat, lon]
        }
        return null;
      })
      .filter(Boolean);
  }

  function parseKmlToFeatures(kmlText) {
    const parser = new DOMParser();
    const xml = parser.parseFromString(kmlText, 'text/xml');
    const out = [];
    const placemarks = Array.from(xml.getElementsByTagName('Placemark'));
    placemarks.forEach((pm, idx) => {
      const nameEl = pm.getElementsByTagName('name')[0];
      const descEl = pm.getElementsByTagName('description')[0];
      const name = (nameEl && nameEl.textContent.trim()) || `Elemento ${idx + 1}`;
      const notes = (descEl && descEl.textContent.trim()) || '';

      const polys = Array.from(pm.getElementsByTagName('Polygon'));
      polys.forEach((poly) => {
        const cEl = poly.getElementsByTagName('coordinates')[0];
        const coords = parseKmlCoords(cEl && cEl.textContent);
        if (coords.length >= 3) {
          out.push({
            id: 'gis-f-' + Date.now().toString(36) + '-' + out.length,
            type: 'polygon',
            name,
            coords,
            notes,
            areaM2: computePolygonAreaM2(coords),
            perimeterM: computePathLengthM(coords, true)
          });
        }
      });

      const lines = Array.from(pm.getElementsByTagName('LineString'));
      lines.forEach((ln) => {
        const cEl = ln.getElementsByTagName('coordinates')[0];
        const coords = parseKmlCoords(cEl && cEl.textContent);
        if (coords.length >= 2) {
          out.push({
            id: 'gis-f-' + Date.now().toString(36) + '-' + out.length,
            type: 'polyline',
            name,
            coords,
            notes,
            lengthM: computePathLengthM(coords, false)
          });
        }
      });

      const pts = Array.from(pm.getElementsByTagName('Point'));
      pts.forEach((pt) => {
        const cEl = pt.getElementsByTagName('coordinates')[0];
        const coords = parseKmlCoords(cEl && cEl.textContent);
        if (coords.length >= 1) {
          out.push({
            id: 'gis-f-' + Date.now().toString(36) + '-' + out.length,
            type: 'point',
            name,
            lat: coords[0][0],
            lon: coords[0][1],
            icon: '📌',
            notes
          });
        }
      });
    });
    return out;
  }

  function parseGpxToFeatures(gpxText) {
    const parser = new DOMParser();
    const xml = parser.parseFromString(gpxText, 'text/xml');
    const out = [];
    Array.from(xml.getElementsByTagName('trk')).forEach((trk, idx) => {
      const nameEl = trk.getElementsByTagName('name')[0];
      const name = (nameEl && nameEl.textContent.trim()) || `Línea GPX ${idx + 1}`;
      const coords = Array.from(trk.getElementsByTagName('trkpt'))
        .map((p) => [parseFloat(p.getAttribute('lat')), parseFloat(p.getAttribute('lon'))])
        .filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[1]));
      if (coords.length >= 2) {
        const first = coords[0];
        const last = coords[coords.length - 1];
        const isClosed = coords.length >= 4 && haversineMeters(first[0], first[1], last[0], last[1]) <= 20;
        out.push({
          id: 'gis-f-' + Date.now().toString(36) + '-' + out.length,
          type: isClosed ? 'polygon' : 'polyline',
          name,
          coords,
          notes: '',
          areaM2: isClosed ? computePolygonAreaM2(coords) : 0,
          perimeterM: isClosed ? computePathLengthM(coords, true) : 0,
          lengthM: isClosed ? 0 : computePathLengthM(coords, false)
        });
      }
    });
    Array.from(xml.getElementsByTagName('wpt')).forEach((w, idx) => {
      const lat = parseFloat(w.getAttribute('lat'));
      const lon = parseFloat(w.getAttribute('lon'));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      const name = (w.getElementsByTagName('name')[0]?.textContent || '').trim() || `Punto ${idx + 1}`;
      const notes = (w.getElementsByTagName('desc')[0]?.textContent || '').trim();
      out.push({
        id: 'gis-f-' + Date.now().toString(36) + '-' + out.length,
        type: 'point',
        name,
        lat,
        lon,
        icon: '📌',
        notes
      });
    });
    return out;
  }

  function exportLayerGeoJson(layer) {
    if (!layer) return;
    const fc = {
      type: 'FeatureCollection',
      name: layer.name,
      features: (layer.features || []).map((f) => {
        const props = {
          name: f.name || '',
          description: f.notes || '',
          gisFeatureType: f.type
        };
        if (f.type === 'polygon') {
          const ring = f.coords.map((c) => [c[1], c[0]]);
          if (ring.length > 0 && (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1])) {
            ring.push([...ring[0]]);
          }
          props.areaM2 = Math.round(f.areaM2 || computePolygonAreaM2(f.coords));
          props.areaHa = Number(((f.areaM2 || computePolygonAreaM2(f.coords)) / 10000).toFixed(4));
          props.perimeterM = Math.round(f.perimeterM || computePathLengthM(f.coords, true));
          return { type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [ring] } };
        }
        if (f.type === 'polyline') {
          props.lengthM = Math.round(f.lengthM || computePathLengthM(f.coords, false));
          return { type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: f.coords.map((c) => [c[1], c[0]]) } };
        }
        if (f.type === 'tree') {
          props.species = f.species;
          props.count = f.count;
          props.year = f.year;
          props.status = f.status;
        } else if (f.type === 'task') {
          props.taskType = f.taskType;
          props.priority = f.priority;
          props.status = f.status;
          props.dueDate = f.dueDate;
          if (f.estimatedDuration) props.estimatedDuration = f.estimatedDuration;
        } else if (f.type === 'mushroom') {
          props.mushroomSpecies = f.mushroomSpecies;
          if (f.mushroomQuantity) props.mushroomQuantity = f.mushroomQuantity;
          props.mushroomHabitat = f.mushroomHabitat;
          props.mushroomState = f.mushroomState;
          if (f.foundDate) props.foundDate = f.foundDate;
        } else if (f.type === 'archaeology') {
          props.archElement = f.archElement;
          props.archEra = f.archEra;
          props.archMaterial = f.archMaterial;
          props.archCondition = f.archCondition;
          props.archContext = f.archContext;
          if (f.foundDate) props.foundDate = f.foundDate;
        } else if (f.type === 'custom') {
          props.icon = f.icon || '✨';
          if (f.customDate) props.customDate = f.customDate;
        } else if (f.icon) {
          props.icon = f.icon;
        }
        return { type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: [f.lon, f.lat] } };
      })
    };
    downloadBlob(new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' }), `${formatDatePrefix()}_${slugify(layer.name)}.geojson`);
    gis.toast(`⬇ GeoJSON «${layer.name}» exportado.`);
  }

  function hexToKmlColor(hex, opacity = 1) {
    const clean = String(hex || '#15803d').replace('#', '');
    const r = clean.slice(0, 2) || '15';
    const g = clean.slice(2, 4) || '80';
    const b = clean.slice(4, 6) || '3d';
    const a = Math.round(Math.max(0, Math.min(1, Number(opacity))) * 255)
      .toString(16)
      .padStart(2, '0');
    return `${a}${b}${g}${r}`.toLowerCase();
  }

  function buildLayerKmlString(layer) {
    const op = Number.isFinite(layer.opacity) ? layer.opacity : 0.78;
    const strokeKml = hexToKmlColor(layer.strokeColor || '#15803d', Math.min(1, op + 0.15));
    const fillKml = hexToKmlColor(layer.fillColor || '#22c55e', op * 0.5);
    const weight = Number(layer.strokeWeight) || 4;
    const styleXml = `<Style id="gisLayerStyle"><LineStyle><color>${strokeKml}</color><width>${weight}</width></LineStyle><PolyStyle><color>${fillKml}</color><outline>1</outline></PolyStyle></Style>`;
    const pms = (layer.features || [])
      .map((f) => {
        const name = escHtml(f.name || 'Elemento');
        const desc = escHtml(
          f.type === 'tree'
            ? `Especie: ${f.species} | Cantidad: ${f.count} | Año: ${f.year} | Estado: ${f.status}${f.notes ? ' | ' + f.notes : ''}`
            : f.type === 'task'
              ? `Tarea: ${f.taskType} | Prioridad: ${f.priority} | Estado: ${f.status}${f.dueDate ? ' | Fecha: ' + f.dueDate : ''}${f.estimatedDuration ? ' | Duración est.: ' + f.estimatedDuration : ''}${f.notes ? ' | ' + f.notes : ''}`
              : f.type === 'mushroom'
                ? `Seta: ${f.mushroomSpecies}${f.mushroomQuantity ? ' | Cantidad: ' + f.mushroomQuantity : ''} | Hábitat: ${f.mushroomHabitat} | Estado: ${f.mushroomState}${f.foundDate ? ' | Fecha: ' + f.foundDate : ''}${f.notes ? ' | ' + f.notes : ''}`
                : f.type === 'archaeology'
                  ? `Hallazgo: ${f.archElement} | Época: ${f.archEra} | Material: ${f.archMaterial} | Conservación: ${f.archCondition} | Contexto: ${f.archContext}${f.foundDate ? ' | Fecha: ' + f.foundDate : ''}${f.notes ? ' | ' + f.notes : ''}`
                  : f.type === 'custom'
                    ? `${f.icon || '✨'} ${f.name || 'Personalizado'}${f.customDate ? ' | Fecha: ' + f.customDate : ''}${f.notes ? ' | ' + f.notes : ''}`
                    : f.notes || ''
        );
        if (f.type === 'polygon') {
          const ring = [...f.coords, f.coords[0]].map((c) => `${c[1]},${c[0]},0`).join(' ');
          return `<Placemark><name>${name}</name><description>${desc}</description><styleUrl>#gisLayerStyle</styleUrl><Polygon><outerBoundaryIs><LinearRing><coordinates>${ring}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;
        }
        if (f.type === 'polyline') {
          const line = f.coords.map((c) => `${c[1]},${c[0]},0`).join(' ');
          return `<Placemark><name>${name}</name><description>${desc}</description><styleUrl>#gisLayerStyle</styleUrl><LineString><coordinates>${line}</coordinates></LineString></Placemark>`;
        }
        return `<Placemark><name>${name}</name><description>${desc}</description><Point><coordinates>${f.lon},${f.lat},0</coordinates></Point></Placemark>`;
      })
      .join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${escHtml(layer.name)}</name>\n${styleXml}\n${pms}\n</Document></kml>`;
  }

  function exportLayerKml(layer) {
    if (!layer) return;
    const kml = buildLayerKmlString(layer);
    downloadBlob(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' }), `${formatDatePrefix()}_${slugify(layer.name)}.kml`);
    gis.toast(`⬇ KML «${layer.name}» exportado.`);
  }

  async function exportLayerKmz(layer) {
    if (!layer) return;
    if (!global.JSZip) {
      gis.toast('JSZip no disponible para exportar KMZ.');
      return;
    }
    try {
      const zip = new global.JSZip();
      zip.file('doc.kml', buildLayerKmlString(layer));
      const uint8 = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
      // Use application/octet-stream so Android/browsers never append .zip to .kmz
      const blob = new Blob([uint8], { type: 'application/octet-stream' });
      const filename = `${formatDatePrefix()}_${slugify(layer.name)}.kmz`;
      downloadBlob(blob, filename);
      gis.toast(`⬇ KMZ «${filename}» exportado.`);
    } catch (err) {
      gis.toast('Error exportando KMZ: ' + err.message);
    }
  }

  function formatDatePrefix() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}${m}${day}`;
  }

  function slugify(s) {
    return String(s || 'capa-gis')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'capa-gis';
  }

  function downloadBlob(blob, filename) {
    const bridge = global.GeoDataAndroid;
    if (bridge && typeof bridge.saveFileBase64 === 'function') {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        const comma = res.indexOf(',');
        const b64 = comma >= 0 ? res.slice(comma + 1) : res;
        bridge.saveFileBase64(filename, blob.type || 'application/octet-stream', b64);
      };
      reader.readAsDataURL(blob);
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 800);
  }

  function fitLayerBounds(layer) {
    if (!gis.map || !gis.L || !layer) return;
    const pts = [];
    (layer.features || []).forEach((f) => {
      if (Array.isArray(f.coords)) f.coords.forEach((c) => pts.push(c));
      else if (Number.isFinite(f.lat) && Number.isFinite(f.lon)) pts.push([f.lat, f.lon]);
    });
    if (pts.length === 1) gis.map.setView(pts[0], Math.max(gis.map.getZoom(), 16));
    else if (pts.length >= 2) gis.map.fitBounds(gis.L.latLngBounds(pts), { padding: [40, 40], maxZoom: 17 });
  }

  /* ========================================================================
     UI Rendering: GIS Layers Library Panel & Telemetry "Capas" Tab
     ======================================================================== */
  function renderGisPanel() {
    const body = document.getElementById('gisLayersPanelBody');
    if (!body) return;

    const sorted = [...gis.layers].sort((a, b) => (b.zOrder || 0) - (a.zOrder || 0)); // top-most first in UI
    const active = getActiveLayer();
    const visCount = gis.layers.filter((l) => l.visible).length;

    const listHtml = sorted.length
      ? sorted
          .map((l, idx) => {
            const isAct = active && active.id === l.id;
            const nPolys = (l.features || []).filter((f) => f.type === 'polygon').length;
            const nLines = (l.features || []).filter((f) => f.type === 'polyline').length;
            const nTrees = (l.features || []).filter((f) => f.type === 'tree').reduce((a, f) => a + (Number(f.count) || 1), 0);
            const nTasks = (l.features || []).filter((f) => f.type === 'task' && f.status !== 'Completada').length;
            const nMushrooms = (l.features || []).filter((f) => f.type === 'mushroom').length;
            const nArch = (l.features || []).filter((f) => f.type === 'archaeology').length;
            const nCustom = (l.features || []).filter((f) => f.type === 'custom').length;
            const nPts = (l.features || []).filter((f) => f.type === 'point').length;
            const summary = [
              nPolys ? `⬟${nPolys}` : '',
              nLines ? `〰️${nLines}` : '',
              nTrees ? `🌲${nTrees}` : '',
              nTasks ? `📋${nTasks}` : '',
              nMushrooms ? `🍄${nMushrooms}` : '',
              nArch ? `🏺${nArch}` : '',
              nCustom ? `✨${nCustom}` : '',
              nPts ? `📌${nPts}` : ''
            ]
              .filter(Boolean)
              .join(' · ') || 'Vacía';
            const isTempWeather = Boolean(l.isTemporaryWeather);
            const zPosLabel = l.routeZPos === 'below' ? '⬇ Debajo' : '⬆ Encima';
            return `
              <div class="gis-layer-row ${isAct ? 'is-active' : ''} ${isTempWeather ? 'is-temp-weather' : ''}" data-gis-layer-id="${escHtml(l.id)}">
                <input type="checkbox" data-gis-vis="${escHtml(l.id)}" ${l.visible ? 'checked' : ''} title="Mostrar/ocultar capa" />
                <span class="gis-color-dot" style="background:${escHtml(l.fillColor)};border-color:${escHtml(l.strokeColor)}"></span>
                <div class="gis-layer-info" data-gis-select="${escHtml(l.id)}">
                  <div class="gis-layer-name">${escHtml(l.name)}${isTempWeather ? ' <span class="badge-pill" style="font-size:9px;padding:1px 5px;background:#e0f2fe;color:#0369a1">🌦 Temporal</span>' : ''}</div>
                  <div class="gis-layer-sub mono">${summary} · ${Math.round((l.opacity || 0.78) * 100)}%</div>
                </div>
                <div class="gis-layer-order">
                  ${isTempWeather ? `<button type="button" class="btn btn-ghost btn-sm" style="padding:2px 5px;font-size:10px" data-gis-route-zpos="${escHtml(l.id)}" title="Poner debajo o encima de la ruta">${zPosLabel}</button><button type="button" class="btn btn-ghost btn-sm" style="padding:2px 5px;font-size:10px" data-gis-promote-weather="${escHtml(l.id)}" title="Guardar como capa normal permanente">💾</button>` : ''}
                  <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 5px" data-gis-up="${escHtml(l.id)}" ${idx === 0 ? 'disabled' : ''} title="Subir orden">▲</button>
                  <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 5px" data-gis-down="${escHtml(l.id)}" ${idx === sorted.length - 1 ? 'disabled' : ''} title="Bajar orden">▼</button>
                  <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 5px" data-gis-fit="${escHtml(l.id)}" title="Centrar en mapa">🎯</button>
                </div>
              </div>`;
          })
          .join('')
      : '<div style="font-size:11.5px;color:var(--ink-muted);text-align:center;padding:10px">Sin capas todavía. Crea una capa nueva o importa GeoJSON / KML / KMZ / GPX.</div>';

    const styleEditorHtml = active
      ? `
        <div class="gis-style-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px">
            <strong style="font-size:12px">🎨 Estilo: ${escHtml(active.name)}</strong>
            <div style="display:flex;gap:4px">
              <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px;font-size:11px" id="btnGisRenameLayer" title="Renombrar capa">✏️</button>
              <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px;font-size:11px;color:var(--accent-danger)" id="btnGisDeleteLayer" title="Eliminar capa">🗑</button>
            </div>
          </div>
          <div class="form-row" style="margin-bottom:6px">
            <label style="font-size:11px;display:flex;align-items:center;gap:5px">
              Trazo <input type="color" id="gisStrokeColor" value="${escHtml(active.strokeColor)}" style="width:28px;height:24px;border:none;background:none;cursor:pointer" />
            </label>
            <label style="font-size:11px;display:flex;align-items:center;gap:5px">
              Relleno <input type="color" id="gisFillColor" value="${escHtml(active.fillColor)}" style="width:28px;height:24px;border:none;background:none;cursor:pointer" />
            </label>
          </div>
          <div class="form-row" style="margin-bottom:6px">
            <div class="form-group" style="margin-bottom:0">
              <label class="form-label" for="gisFillPattern">Trama relleno</label>
              <select class="select" id="gisFillPattern" style="font-size:11.5px;padding:4px 6px">
                ${FILL_PATTERNS.map((p) => `<option value="${p.key}" ${active.fillPattern === p.key ? 'selected' : ''}>${p.label}</option>`).join('')}
              </select>
            </div>
            <div class="form-group" style="margin-bottom:0">
              <label class="form-label" for="gisStrokeWeight">Grosor trazo</label>
              <select class="select" id="gisStrokeWeight" style="font-size:11.5px;padding:4px 6px">
                ${STROKE_WEIGHTS.map((w) => `<option value="${w.val}" ${Number(active.strokeWeight) === w.val ? 'selected' : ''}>${w.label} (${w.val}px)</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="form-group" style="margin-bottom:6px">
            <label class="form-label" for="gisLayerOpacity">Transparencia: <strong class="mono" id="gisLayerOpacityVal">${Math.round((active.opacity || 0.78) * 100)}%</strong></label>
            <input class="range-slider" id="gisLayerOpacity" type="range" min="10" max="100" step="5" value="${Math.round((active.opacity || 0.78) * 100)}" />
          </div>
          <div class="form-row">
            <button type="button" class="btn btn-secondary btn-sm" id="btnGisExportGeoJson">⬇ GeoJSON</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btnGisExportKmz">⬇ KMZ</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btnGisExportKml">⬇ KML</button>
          </div>
        </div>`
      : '';

    body.innerHTML = `
      <div class="panel-card" style="border-color:${gis.modeActive ? '#f59e0b' : 'var(--border-subtle)'}">
        <div class="form-row" style="margin-bottom:6px">
          <button type="button" class="btn ${gis.modeActive ? 'btn-danger' : 'btn-primary'} btn-sm" id="btnGisPanelToggleMode" data-help="Activa la edición de capas para dibujar polígonos/líneas, medir distancias/áreas y añadir árboles o tareas forestales en el mapa.">
            ${gis.modeActive ? '⏹ Salir edición' : '✏️ Edición'}
          </button>
          <button type="button" class="btn ${gis.layersGlobalVisible ? 'btn-primary' : 'btn-secondary'} btn-sm" id="btnGisGlobalVis" data-help="Muestra u oculta todas las capas seleccionadas en el mapa.">
            ${gis.layersGlobalVisible ? `👁 Visibles (${visCount})` : '🙈 Ocultas'}
          </button>
        </div>
        <div class="form-row">
          <button type="button" class="btn btn-secondary btn-sm" id="btnGisNewLayer">➕ Nueva capa</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnGisImportFile">📂 Importar GIS</button>
          <input type="file" id="gisImportInput" accept=".geojson,.json,.kml,.kmz,.gpx,.zip,application/geo+json,application/json,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz,application/zip,application/octet-stream" hidden />
        </div>
      </div>
      <div class="gis-layers-list">${listHtml}</div>
      ${styleEditorHtml}
    `;

    const modeBtn = document.getElementById('btnGisPanelToggleMode');
    if (modeBtn) {
      modeBtn.onclick = () => {
        const next = !gis.modeActive;
        toggleGisMode(next);
        if (next && typeof gis.onCloseSidebar === 'function') gis.onCloseSidebar();
      };
    }
    const visBtn = document.getElementById('btnGisGlobalVis');
    if (visBtn) {
      visBtn.onclick = () => toggleLayersVisibility();
    }

    // Bind events
    const newBtn = document.getElementById('btnGisNewLayer');
    if (newBtn) {
      newBtn.onclick = () => {
        const name = prompt('Nombre de la nueva capa GIS:', `Capa ${gis.layers.length + 1}`);
        if (name && name.trim()) createNewLayer({ name: name.trim() });
      };
    }
    const impBtn = document.getElementById('btnGisImportFile');
    const impInput = document.getElementById('gisImportInput');
    if (impBtn && impInput) {
      impBtn.onclick = () => impInput.click();
      impInput.onchange = (ev) => {
        const f = ev.target.files && ev.target.files[0];
        if (f) importGisFile(f);
        ev.target.value = '';
      };
    }

    body.querySelectorAll('input[data-gis-vis]').forEach((chk) => {
      chk.onchange = () => {
        const l = gis.layers.find((x) => x.id === chk.dataset.gisVis);
        if (!l) return;
        l.visible = Boolean(chk.checked);
        if (l.visible && !gis.layersGlobalVisible) gis.layersGlobalVisible = true;
        saveLayers();
        renderAllGisLayers();
        renderGisPanel();
        renderGisTelemetryTab();
        notifyVisibility();
      };
    });
    body.querySelectorAll('[data-gis-select]').forEach((el) => {
      el.onclick = () => {
        gis.activeLayerId = el.dataset.gisSelect;
        renderGisPanel();
        updateGisToolbarStatus();
      };
    });
    body.querySelectorAll('button[data-gis-up]').forEach((btn) => {
      btn.onclick = () => reorderLayer(btn.dataset.gisUp, +1);
    });
    body.querySelectorAll('button[data-gis-down]').forEach((btn) => {
      btn.onclick = () => reorderLayer(btn.dataset.gisDown, -1);
    });
    body.querySelectorAll('button[data-gis-route-zpos]').forEach((btn) => {
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const l = gis.layers.find((x) => x.id === btn.dataset.gisRouteZpos);
        if (!l) return;
        l.routeZPos = l.routeZPos === 'below' ? 'above' : 'below';
        renderAllGisLayers();
        renderGisPanel();
        if (typeof gis.onTempWeatherChanged === 'function') gis.onTempWeatherChanged(l);
      };
    });
    body.querySelectorAll('button[data-gis-promote-weather]').forEach((btn) => {
      btn.onclick = (ev) => {
        ev.stopPropagation();
        if (typeof gis.onPromoteTempWeather === 'function') {
          gis.onPromoteTempWeather();
        } else {
          const promoted = promoteTempWeatherToNormalLayer();
          if (promoted) gis.toast(`💾 Capa guardada como normal: ${promoted.name}`);
        }
      };
    });
    body.querySelectorAll('button[data-gis-fit]').forEach((btn) => {
      btn.onclick = () => {
        const l = gis.layers.find((x) => x.id === btn.dataset.gisFit);
        if (l) {
          fitLayerBounds(l);
          if (typeof gis.onCloseSidebar === 'function') gis.onCloseSidebar();
        }
      };
    });

    if (active) {
      const sc = document.getElementById('gisStrokeColor');
      const fc = document.getElementById('gisFillColor');
      const fp = document.getElementById('gisFillPattern');
      const sw = document.getElementById('gisStrokeWeight');
      const op = document.getElementById('gisLayerOpacity');
      const opVal = document.getElementById('gisLayerOpacityVal');
      if (sc) sc.oninput = () => { active.strokeColor = sc.value; saveLayers(); renderAllGisLayers(); };
      if (fc) fc.oninput = () => { active.fillColor = fc.value; saveLayers(); renderAllGisLayers(); };
      if (fp) fp.onchange = () => { active.fillPattern = fp.value; saveLayers(); renderAllGisLayers(); };
      if (sw) sw.onchange = () => { active.strokeWeight = Number(sw.value) || 4; saveLayers(); renderAllGisLayers(); };
      if (op) {
        op.oninput = () => {
          active.opacity = Number(op.value) / 100;
          if (opVal) opVal.textContent = `${op.value}%`;
          saveLayers();
          renderAllGisLayers();
        };
      }
      const renBtn = document.getElementById('btnGisRenameLayer');
      if (renBtn) {
        renBtn.onclick = () => {
          const n = prompt('Nuevo nombre de la capa:', active.name);
          if (n && n.trim()) {
            active.name = n.trim();
            saveLayers();
            renderGisPanel();
            renderGisTelemetryTab();
            updateGisToolbarStatus();
          }
        };
      }
      const delBtn = document.getElementById('btnGisDeleteLayer');
      if (delBtn) {
        delBtn.onclick = () => {
          if (!confirm(`¿Eliminar la capa «${active.name}» y todos sus elementos?`)) return;
          gis.layers = gis.layers.filter((x) => x.id !== active.id);
          gis.activeLayerId = gis.layers[0] ? gis.layers[0].id : null;
          if (gis.selectedFeature && gis.selectedFeature.layerId === active.id) gis.selectedFeature = null;
          saveLayers();
          renderAllGisLayers();
          renderGisPanel();
          renderGisTelemetryTab();
          notifyVisibility();
          gis.toast('🗑 Capa GIS eliminada.');
        };
      }
      const expGj = document.getElementById('btnGisExportGeoJson');
      if (expGj) expGj.onclick = () => exportLayerGeoJson(active);
      const expKmz = document.getElementById('btnGisExportKmz');
      if (expKmz) expKmz.onclick = () => exportLayerKmz(active);
      const expKml = document.getElementById('btnGisExportKml');
      if (expKml) expKml.onclick = () => exportLayerKml(active);
    }
  }

  function reorderLayer(layerId, dir) {
    const sorted = [...gis.layers].sort((a, b) => (a.zOrder || 0) - (b.zOrder || 0));
    const idx = sorted.findIndex((l) => l.id === layerId);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
    const tmp = sorted[idx];
    sorted[idx] = sorted[swapIdx];
    sorted[swapIdx] = tmp;
    sorted.forEach((l, i) => { l.zOrder = i; });
    saveLayers();
    renderAllGisLayers();
    renderGisPanel();
  }

  function sortTasksList(items, mode) {
    const prioRank = (p) => (p === 'Alta' ? 0 : p === 'Media' ? 1 : 2);
    const statusRank = (s) => (s === 'En curso' ? 0 : s === 'Pendiente' ? 1 : 2);
    const dateKey = (d) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : '9999-12-31');
    return [...items].sort((a, b) => {
      const fa = a.feat;
      const fb = b.feat;
      const da = dateKey(fa.dueDate);
      const db = dateKey(fb.dueDate);
      const pa = prioRank(fa.priority);
      const pb = prioRank(fb.priority);
      const sa = statusRank(fa.status);
      const sb = statusRank(fb.status);
      if (mode === 'status') {
        return sa - sb || da.localeCompare(db) || pa - pb;
      }
      if (mode === 'priority') {
        return pa - pb || da.localeCompare(db) || sa - sb;
      }
      // Default ('date'): fecha creciente -> prioridad -> estado
      return da.localeCompare(db) || pa - pb || sa - sb;
    });
  }

  function renderGisTelemetryTab() {
    const tabBtn = document.getElementById('tabChartGis');
    const panel = document.getElementById('gisTelemetryPanel');
    const visibleLayers = gis.moduleVisible && gis.layersGlobalVisible ? gis.layers.filter((l) => l.visible) : [];
    const showTab = gis.moduleVisible && (visibleLayers.length > 0 || gis.modeActive);
    if (tabBtn) tabBtn.style.display = showTab ? '' : 'none';
    const teleEditBtn = document.getElementById('btnTelemetryGisEdit');
    if (teleEditBtn) {
      teleEditBtn.style.display = showTab ? '' : 'none';
      teleEditBtn.classList.toggle('is-active', Boolean(gis.modeActive));
      teleEditBtn.textContent = gis.modeActive ? '⏹ Salir' : '✏️ Edición';
      if (!teleEditBtn.dataset.gisBound) {
        teleEditBtn.dataset.gisBound = '1';
        teleEditBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          toggleGisMode();
        });
      }
    }
    if (!panel) return;

    let totalAreaM2 = 0;
    let totalPerimM = 0;
    let totalLineM = 0;
    let totalTrees = 0;
    let pendingTasks = 0;
    const closedPolys = [];
    const linesList = [];
    const treesList = [];
    const tasksList = [];
    const mushroomsList = [];
    const archList = [];
    const customList = [];
    const pointsList = [];

    visibleLayers.forEach((l) => {
      (l.features || []).forEach((f) => {
        if (f.type === 'polygon') {
          const a = f.areaM2 || computePolygonAreaM2(f.coords);
          const p = f.perimeterM || computePathLengthM(f.coords, true);
          totalAreaM2 += a;
          totalPerimM += p;
          closedPolys.push({ layer: l, feat: f, areaM2: a, perimM: p });
        } else if (f.type === 'polyline') {
          const len = f.lengthM || computePathLengthM(f.coords, false);
          totalLineM += len;
          linesList.push({ layer: l, feat: f, lengthM: len });
        } else if (f.type === 'tree') {
          totalTrees += Number(f.count) || 1;
          treesList.push({ layer: l, feat: f });
        } else if (f.type === 'task') {
          if (f.status !== 'Completada') pendingTasks++;
          tasksList.push({ layer: l, feat: f });
        } else if (f.type === 'mushroom') {
          mushroomsList.push({ layer: l, feat: f });
        } else if (f.type === 'archaeology') {
          archList.push({ layer: l, feat: f });
        } else if (f.type === 'custom') {
          customList.push({ layer: l, feat: f });
        } else if (f.type === 'point') {
          pointsList.push({ layer: l, feat: f });
        }
      });
    });

    let selHtml = '';
    if (gis.selectedFeature) {
      const sl = gis.layers.find((x) => x.id === gis.selectedFeature.layerId);
      const sf = sl && (sl.features || []).find((x) => x.id === gis.selectedFeature.featureId);
      if (sl && sf) {
        const sLid = escHtml(sl.id);
        const sFid = escHtml(sf.id);
        const selActionBtns = `<span style="display:inline-flex;gap:4px;flex-shrink:0">
          <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 7px;font-size:10px" onclick="window.__gisEditFeature('${sLid}','${sFid}')">✏️ Editar</button>
          <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 6px;font-size:10px;color:var(--accent-danger)" onclick="window.__gisDeleteFeature('${sLid}','${sFid}')">🗑</button>
        </span>`;

        if (sf.type === 'polygon') {
          const a = sf.areaM2 || computePolygonAreaM2(sf.coords);
          const p = sf.perimeterM || computePathLengthM(sf.coords, true);
          selHtml = `
            <div class="gis-tele-card is-sel">
              <div class="gis-tele-title" style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                <span>⬟ ${escHtml(sf.name)} <span style="color:var(--ink-muted);font-weight:500">(${escHtml(sl.name)})</span></span>
                ${selActionBtns}
              </div>
              <div class="gis-tele-kpis mono">
                <div><span>Área</span><strong>${escHtml(formatArea(a))}</strong></div>
                <div><span>Perímetro</span><strong>${escHtml(formatDist(p))}</strong></div>
              </div>
              ${sf.notes ? `<div class="gis-tele-notes">${escHtml(sf.notes)}</div>` : ''}
            </div>`;
        } else if (sf.type === 'polyline') {
          const len = sf.lengthM || computePathLengthM(sf.coords, false);
          selHtml = `
            <div class="gis-tele-card is-sel">
              <div class="gis-tele-title" style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                <span>〰️ ${escHtml(sf.name)} <span style="color:var(--ink-muted);font-weight:500">(${escHtml(sl.name)})</span></span>
                ${selActionBtns}
              </div>
              <div class="gis-tele-kpis mono"><div><span>Longitud</span><strong>${escHtml(formatDist(len))}</strong></div></div>
              ${sf.notes ? `<div class="gis-tele-notes">${escHtml(sf.notes)}</div>` : ''}
            </div>`;
        } else if (sf.type === 'tree') {
          selHtml = `
            <div class="gis-tele-card is-sel">
              <div class="gis-tele-title" style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                <span>🌲 ${escHtml(sf.name)} <span style="color:var(--ink-muted);font-weight:500">(${escHtml(sl.name)})</span></span>
                ${selActionBtns}
              </div>
              <div class="gis-tele-kpis mono">
                <div><span>Especie</span><strong>${escHtml(sf.species || 'Árbol')}</strong></div>
                <div><span>Ejemplares</span><strong>${Number(sf.count) || 1}</strong></div>
                ${sf.year ? `<div><span>Año</span><strong>${escHtml(sf.year)}</strong></div>` : ''}
                <div><span>Estado</span><strong>${escHtml(sf.status || 'Sano')}</strong></div>
              </div>
              ${sf.notes ? `<div class="gis-tele-notes">${escHtml(sf.notes)}</div>` : ''}
            </div>`;
        } else if (sf.type === 'task') {
          const nextStatus = sf.status === 'Completada' ? 'Pendiente' : 'Completada';
          selHtml = `
            <div class="gis-tele-card is-sel">
              <div class="gis-tele-title" style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
                <span>📋 ${escHtml(sf.name)} <span style="color:var(--ink-muted);font-weight:500">(${escHtml(sl.name)})</span></span>
                <span style="display:inline-flex;gap:4px">
                  <button type="button" class="btn btn-primary btn-sm" style="padding:2px 7px;font-size:10px" onclick="window.__gisToggleTaskStatus('${sLid}','${sFid}','${nextStatus}')">${sf.status === 'Completada' ? '↩ Pendiente' : '✅ Completar'}</button>
                  ${selActionBtns}
                </span>
              </div>
              <div class="gis-tele-kpis mono">
                <div><span>Acción</span><strong>${escHtml(sf.taskType || 'Tarea')}</strong></div>
                <div><span>Estado</span><strong>${escHtml(sf.status || 'Pendiente')}</strong></div>
                <div><span>Prioridad</span><strong>${escHtml(sf.priority || 'Media')}</strong></div>
                ${sf.dueDate ? `<div><span>Fecha</span><strong>${escHtml(sf.dueDate)}</strong></div>` : ''}
                ${sf.estimatedDuration ? `<div><span>Duración</span><strong>${escHtml(sf.estimatedDuration)}</strong></div>` : ''}
              </div>
              ${sf.notes ? `<div class="gis-tele-notes">${escHtml(sf.notes)}</div>` : ''}
            </div>`;
        } else if (sf.type === 'mushroom') {
          selHtml = `
            <div class="gis-tele-card is-sel">
              <div class="gis-tele-title" style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                <span>🍄 ${escHtml(sf.name)} <span style="color:var(--ink-muted);font-weight:500">(${escHtml(sl.name)})</span></span>
                ${selActionBtns}
              </div>
              <div class="gis-tele-kpis mono">
                <div><span>Especie</span><strong>${escHtml(sf.mushroomSpecies || 'Seta')}</strong></div>
                ${sf.mushroomQuantity ? `<div><span>Cantidad</span><strong>${escHtml(sf.mushroomQuantity)}</strong></div>` : ''}
                ${sf.mushroomHabitat ? `<div><span>Hábitat</span><strong>${escHtml(sf.mushroomHabitat)}</strong></div>` : ''}
                ${sf.mushroomState ? `<div><span>Estado</span><strong>${escHtml(sf.mushroomState)}</strong></div>` : ''}
                ${sf.foundDate ? `<div><span>Fecha</span><strong>${escHtml(sf.foundDate)}</strong></div>` : ''}
              </div>
              ${sf.notes ? `<div class="gis-tele-notes">${escHtml(sf.notes)}</div>` : ''}
            </div>`;
        } else if (sf.type === 'archaeology') {
          selHtml = `
            <div class="gis-tele-card is-sel">
              <div class="gis-tele-title" style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                <span>🏺 ${escHtml(sf.name)} <span style="color:var(--ink-muted);font-weight:500">(${escHtml(sl.name)})</span></span>
                ${selActionBtns}
              </div>
              <div class="gis-tele-kpis mono">
                <div><span>Elemento</span><strong>${escHtml(sf.archElement || 'Hallazgo')}</strong></div>
                ${sf.archEra ? `<div><span>Época</span><strong>${escHtml(sf.archEra)}</strong></div>` : ''}
                ${sf.archMaterial ? `<div><span>Material</span><strong>${escHtml(sf.archMaterial)}</strong></div>` : ''}
                ${sf.archCondition ? `<div><span>Estado</span><strong>${escHtml(sf.archCondition)}</strong></div>` : ''}
                ${sf.archContext ? `<div><span>Contexto</span><strong>${escHtml(sf.archContext)}</strong></div>` : ''}
                ${sf.foundDate ? `<div><span>Fecha</span><strong>${escHtml(sf.foundDate)}</strong></div>` : ''}
              </div>
              ${sf.notes ? `<div class="gis-tele-notes">${escHtml(sf.notes)}</div>` : ''}
            </div>`;
        } else if (sf.type === 'custom') {
          selHtml = `
            <div class="gis-tele-card is-sel">
              <div class="gis-tele-title" style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                <span>${escHtml(sf.icon || '✨')} ${escHtml(sf.name)} <span style="color:var(--ink-muted);font-weight:500">(${escHtml(sl.name)})</span></span>
                ${selActionBtns}
              </div>
              <div class="gis-tele-kpis mono">
                ${sf.customDate ? `<div><span>Fecha</span><strong>${escHtml(sf.customDate)}</strong></div>` : ''}
                <div><span>Coord.</span><strong>${Number(sf.lat).toFixed(5)}, ${Number(sf.lon).toFixed(5)}</strong></div>
              </div>
              ${sf.notes ? `<div class="gis-tele-notes">${escHtml(sf.notes)}</div>` : ''}
            </div>`;
        } else if (sf.type === 'point') {
          selHtml = `
            <div class="gis-tele-card is-sel">
              <div class="gis-tele-title" style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                <span>${escHtml(sf.icon || '📌')} ${escHtml(sf.name)} <span style="color:var(--ink-muted);font-weight:500">(${escHtml(sl.name)})</span></span>
                ${selActionBtns}
              </div>
              <div class="gis-tele-kpis mono"><div><span>Coord.</span><strong>${Number(sf.lat).toFixed(5)}, ${Number(sf.lon).toFixed(5)}</strong></div></div>
              ${sf.notes ? `<div class="gis-tele-notes">${escHtml(sf.notes)}</div>` : ''}
            </div>`;
        }
      }
    }

    const polyChipsHtml = closedPolys.length
      ? `<div class="gis-tele-section-head"><span>⬟ Polígonos (${closedPolys.length})</span></div>
         <div class="gis-tele-chips">${closedPolys
           .map((cp) => {
             const isSel = gis.selectedFeature && gis.selectedFeature.featureId === cp.feat.id;
             return `<button type="button" class="btn ${isSel ? 'btn-primary' : 'btn-secondary'} btn-sm" style="padding:2px 7px;font-size:10.5px" data-gis-tele-sel="${escHtml(cp.layer.id)}|${escHtml(cp.feat.id)}">⬟ ${escHtml(cp.feat.name)} (${(cp.areaM2 / 10000).toFixed(2)} ha)</button>`;
           })
           .join('')}</div>`
      : '';

    const lineChipsHtml = linesList.length
      ? `<div class="gis-tele-section-head"><span>〰️ Líneas (${linesList.length})</span></div>
         <div class="gis-tele-chips">${linesList
           .map((ln) => {
             const isSel = gis.selectedFeature && gis.selectedFeature.featureId === ln.feat.id;
             return `<button type="button" class="btn ${isSel ? 'btn-primary' : 'btn-secondary'} btn-sm" style="padding:2px 7px;font-size:10.5px" data-gis-tele-sel="${escHtml(ln.layer.id)}|${escHtml(ln.feat.id)}">〰️ ${escHtml(ln.feat.name)} (${escHtml(formatDist(ln.lengthM))})</button>`;
           })
           .join('')}</div>`
      : '';

    const treeChipsHtml = treesList.length
      ? `<div class="gis-tele-section-head"><span>🌲 Árboles (${totalTrees})</span></div>
         <div class="gis-tele-chips">${treesList
           .map((tr) => {
             const isSel = gis.selectedFeature && gis.selectedFeature.featureId === tr.feat.id;
             const cnt = Number(tr.feat.count) || 1;
             return `<button type="button" class="btn ${isSel ? 'btn-primary' : 'btn-secondary'} btn-sm" style="padding:2px 7px;font-size:10.5px" data-gis-tele-sel="${escHtml(tr.layer.id)}|${escHtml(tr.feat.id)}">🌲 ${escHtml(tr.feat.name || tr.feat.species)} (${cnt})</button>`;
           })
           .join('')}</div>`
      : '';

    const mushroomChipsHtml = mushroomsList.length
      ? `<div class="gis-tele-section-head"><span>🍄 Setas (${mushroomsList.length})</span></div>
         <div class="gis-tele-chips">${mushroomsList
           .map((ms) => {
             const isSel = gis.selectedFeature && gis.selectedFeature.featureId === ms.feat.id;
             return `<button type="button" class="btn ${isSel ? 'btn-primary' : 'btn-secondary'} btn-sm" style="padding:2px 7px;font-size:10.5px" data-gis-tele-sel="${escHtml(ms.layer.id)}|${escHtml(ms.feat.id)}">🍄 ${escHtml(ms.feat.name || ms.feat.mushroomSpecies)}</button>`;
           })
           .join('')}</div>`
      : '';

    const archChipsHtml = archList.length
      ? `<div class="gis-tele-section-head"><span>🏺 Arqueología (${archList.length})</span></div>
         <div class="gis-tele-chips">${archList
           .map((ar) => {
             const isSel = gis.selectedFeature && gis.selectedFeature.featureId === ar.feat.id;
             return `<button type="button" class="btn ${isSel ? 'btn-primary' : 'btn-secondary'} btn-sm" style="padding:2px 7px;font-size:10.5px" data-gis-tele-sel="${escHtml(ar.layer.id)}|${escHtml(ar.feat.id)}">🏺 ${escHtml(ar.feat.name || ar.feat.archElement)}</button>`;
           })
           .join('')}</div>`
      : '';

    const customChipsHtml = customList.length
      ? `<div class="gis-tele-section-head"><span>✨ Personalizados (${customList.length})</span></div>
         <div class="gis-tele-chips">${customList
           .map((cu) => {
             const isSel = gis.selectedFeature && gis.selectedFeature.featureId === cu.feat.id;
             return `<button type="button" class="btn ${isSel ? 'btn-primary' : 'btn-secondary'} btn-sm" style="padding:2px 7px;font-size:10.5px" data-gis-tele-sel="${escHtml(cu.layer.id)}|${escHtml(cu.feat.id)}">${escHtml(cu.feat.icon || '✨')} ${escHtml(cu.feat.name)}</button>`;
           })
           .join('')}</div>`
      : '';

    const pointChipsHtml = pointsList.length
      ? `<div class="gis-tele-section-head"><span>📌 Puntos (${pointsList.length})</span></div>
         <div class="gis-tele-chips">${pointsList
           .map((pt) => {
             const isSel = gis.selectedFeature && gis.selectedFeature.featureId === pt.feat.id;
             return `<button type="button" class="btn ${isSel ? 'btn-primary' : 'btn-secondary'} btn-sm" style="padding:2px 7px;font-size:10.5px" data-gis-tele-sel="${escHtml(pt.layer.id)}|${escHtml(pt.feat.id)}">${escHtml(pt.feat.icon || '📌')} ${escHtml(pt.feat.name)}</button>`;
           })
           .join('')}</div>`
      : '';

    const sortedTasks = sortTasksList(tasksList, gis.taskSort || 'date');
    const tasksHtml = sortedTasks.length
      ? `<div class="gis-tele-section-head">
           <span>📋 Tareas (${sortedTasks.length})</span>
           <div class="gis-tele-sort-btns">
             <button type="button" class="gis-sort-pill ${gis.taskSort === 'date' ? 'active' : ''}" data-gis-task-sort="date">Fecha ↑</button>
             <button type="button" class="gis-sort-pill ${gis.taskSort === 'status' ? 'active' : ''}" data-gis-task-sort="status">Estado</button>
             <button type="button" class="gis-sort-pill ${gis.taskSort === 'priority' ? 'active' : ''}" data-gis-task-sort="priority">Prioridad</button>
           </div>
         </div>
         <div class="gis-tele-tasks-list">${sortedTasks
           .map((tk) => {
             const f = tk.feat;
             const isSel = gis.selectedFeature && gis.selectedFeature.featureId === f.id;
             const stIco = f.status === 'Completada' ? '✅' : f.status === 'En curso' ? '⏳' : '📋';
             const prCls = f.priority === 'Alta' ? 'prio-high' : f.priority === 'Baja' ? 'prio-low' : 'prio-med';
             return `<button type="button" class="gis-tele-task-row ${isSel ? 'is-sel' : ''}" data-gis-tele-sel="${escHtml(tk.layer.id)}|${escHtml(f.id)}">
               <span class="gis-task-ico">${stIco}</span>
               <span class="gis-task-name">${escHtml(f.name || f.taskType || 'Tarea')}</span>
               <span class="gis-task-meta mono">
                 ${f.dueDate ? `<span>${escHtml(f.dueDate)}</span>` : ''}
                 <span class="gis-prio-badge ${prCls}">${escHtml(f.priority || 'Media')}</span>
                 ${f.estimatedDuration ? `<span>⏱${escHtml(f.estimatedDuration)}</span>` : ''}
               </span>
             </button>`;
           })
           .join('')}</div>`
      : '';

    const sortedAll = [...gis.layers].sort((a, b) => (b.zOrder || 0) - (a.zOrder || 0));
    const teleLayersHtml = sortedAll.length
      ? `<div class="gis-tele-section-head"><span>🗂 Capas (mantén pulsado para ordenar)</span></div>
         <div class="gis-tele-layers" id="gisTeleLayersList">
          ${sortedAll
            .map(
              (l, idx) => `
            <div class="gis-tele-layer-row" data-tele-layer-id="${escHtml(l.id)}">
              <input type="checkbox" data-tele-vis="${escHtml(l.id)}" ${l.visible ? 'checked' : ''} title="Activar/desactivar capa" />
              <span class="gis-color-dot" style="background:${escHtml(l.fillColor)};border-color:${escHtml(l.strokeColor)}"></span>
              <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:${l.id === gis.activeLayerId ? '800' : '600'};cursor:grab" data-tele-pick="${escHtml(l.id)}" title="Mantén pulsado y arrastra para cambiar el orden">${escHtml(l.name)}</span>
              <button type="button" class="btn btn-ghost btn-sm" style="padding:1px 4px;font-size:10px" data-tele-up="${escHtml(l.id)}" ${idx === 0 ? 'disabled' : ''}>▲</button>
              <button type="button" class="btn btn-ghost btn-sm" style="padding:1px 4px;font-size:10px" data-tele-down="${escHtml(l.id)}" ${idx === sortedAll.length - 1 ? 'disabled' : ''}>▼</button>
            </div>`
            )
            .join('')}
        </div>`
      : '';

    panel.innerHTML = `
      <div class="gis-tele-wrap">
        ${selHtml}
        <div class="gis-tele-card">
          <div class="gis-tele-title" style="display:flex;align-items:center;justify-content:space-between;gap:6px">
            <span>🗂 Capas (${visibleLayers.length}/${gis.layers.length})</span>
            <button type="button" class="btn ${gis.modeActive ? 'btn-danger' : 'btn-primary'} btn-sm" id="btnGisTeleToggleMode" style="padding:2px 8px;font-size:10.5px">${gis.modeActive ? '⏹ Salir edición' : '✏️ Editar capa'}</button>
          </div>
          <div class="gis-tele-kpis mono">
            <div><span>Área total</span><strong>${escHtml(formatArea(totalAreaM2))}</strong></div>
            <div><span>Perímetro</span><strong>${escHtml(formatDist(totalPerimM))}</strong></div>
            ${totalLineM ? `<div><span>Líneas</span><strong>${escHtml(formatDist(totalLineM))}</strong></div>` : ''}
            ${totalTrees ? `<div><span>🌲 Árboles</span><strong>${totalTrees}</strong></div>` : ''}
            ${pendingTasks ? `<div><span>📋 Tareas pend.</span><strong>${pendingTasks}</strong></div>` : ''}
            ${mushroomsList.length ? `<div><span>🍄 Setas</span><strong>${mushroomsList.length}</strong></div>` : ''}
            ${archList.length ? `<div><span>🏺 Arqueo.</span><strong>${archList.length}</strong></div>` : ''}
          </div>
          ${polyChipsHtml}
          ${lineChipsHtml}
          ${tasksHtml}
          ${treeChipsHtml}
          ${mushroomChipsHtml}
          ${archChipsHtml}
          ${customChipsHtml}
          ${pointChipsHtml}
          ${teleLayersHtml}
        </div>
      </div>`;

    const teleModeBtn = panel.querySelector('#btnGisTeleToggleMode');
    if (teleModeBtn) {
      teleModeBtn.onclick = () => toggleGisMode();
    }

    panel.querySelectorAll('[data-gis-task-sort]').forEach((btn) => {
      btn.onclick = () => {
        gis.taskSort = btn.dataset.gisTaskSort || 'date';
        renderGisTelemetryTab();
      };
    });

    panel.querySelectorAll('input[data-tele-vis]').forEach((chk) => {
      chk.onchange = () => {
        const l = gis.layers.find((x) => x.id === chk.dataset.teleVis);
        if (!l) return;
        l.visible = Boolean(chk.checked);
        if (l.visible && !gis.layersGlobalVisible) gis.layersGlobalVisible = true;
        saveLayers();
        renderAllGisLayers();
        renderGisPanel();
        renderGisTelemetryTab();
        notifyVisibility();
      };
    });
    panel.querySelectorAll('button[data-tele-up]').forEach((btn) => {
      btn.onclick = () => {
        reorderLayer(btn.dataset.teleUp, +1);
        renderGisTelemetryTab();
      };
    });
    panel.querySelectorAll('button[data-tele-down]').forEach((btn) => {
      btn.onclick = () => {
        reorderLayer(btn.dataset.teleDown, -1);
        renderGisTelemetryTab();
      };
    });
    // Long-press + vertical drag to reorder layers directly in the bottom Capas tab
    panel.querySelectorAll('.gis-tele-layer-row[data-tele-layer-id]').forEach((row) => {
      const lid = row.dataset.teleLayerId;
      let holdTimer = null;
      let dragging = false;
      let startY = 0;
      const cancelHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
      const onMove = (ev) => {
        if (!dragging) {
          if (Math.abs(ev.clientY - startY) > 10) cancelHold();
          return;
        }
        ev.preventDefault();
        const dy = ev.clientY - startY;
        if (dy <= -26) {
          startY = ev.clientY;
          reorderLayer(lid, +1);
          renderGisTelemetryTab();
        } else if (dy >= 26) {
          startY = ev.clientY;
          reorderLayer(lid, -1);
          renderGisTelemetryTab();
        }
      };
      const onEnd = () => {
        cancelHold();
        dragging = false;
        row.classList.remove('is-reordering');
        window.removeEventListener('pointermove', onMove, { capture: true });
        window.removeEventListener('pointerup', onEnd, { capture: true });
        window.removeEventListener('pointercancel', onEnd, { capture: true });
      };
      row.addEventListener('pointerdown', (ev) => {
        if (ev.target && ev.target.closest('input, button')) return;
        startY = ev.clientY;
        window.addEventListener('pointermove', onMove, { capture: true, passive: false });
        window.addEventListener('pointerup', onEnd, { capture: true });
        window.addEventListener('pointercancel', onEnd, { capture: true });
        cancelHold();
        holdTimer = setTimeout(() => {
          holdTimer = null;
          dragging = true;
          row.classList.add('is-reordering');
          if (navigator.vibrate) try { navigator.vibrate(30); } catch (_) {}
          gis.toast('↕ Arrastra arriba o abajo para cambiar el orden de la capa.', 1600);
        }, 350);
      });
    });

    panel.querySelectorAll('[data-gis-tele-sel]').forEach((btn) => {
      btn.onclick = () => {
        const [lid, fid] = btn.dataset.gisTeleSel.split('|');
        selectGisFeature(lid, fid, true);
        const l = gis.layers.find((x) => x.id === lid);
        const f = l && (l.features || []).find((x) => x.id === fid);
        if (f && gis.map && gis.L) {
          if (Array.isArray(f.coords) && f.coords.length >= 2) {
            gis.map.fitBounds(gis.L.latLngBounds(f.coords), { padding: [40, 40], maxZoom: 17 });
          } else if (Number.isFinite(f.lat) && Number.isFinite(f.lon)) {
            gis.map.setView([f.lat, f.lon], Math.max(gis.map.getZoom(), 16));
          }
        }
      };
    });
  }

  function setBottomTabActive(active) {
    const next = Boolean(active);
    const changed = gis.bottomTabActive !== next;
    gis.bottomTabActive = next;
    if (changed) {
      renderAllGisLayers();
    }
    if (next) {
      renderGisTelemetryTab();
    }
  }

  function setModuleVisible(visible) {
    const next = Boolean(visible);
    gis.moduleVisible = next;
    if (!next) {
      if (gis.modeActive) toggleGisMode(false);
      gis.layersGlobalVisible = false;
    }
    renderAllGisLayers();
    renderGisPanel();
    renderGisTelemetryTab();
    notifyVisibility();
  }

  function notifyVisibility() {
    if (typeof gis.onVisibilityChange === 'function') {
      gis.onVisibilityChange(gis.moduleVisible && (hasVisibleLayers() || gis.modeActive));
    }
  }

  function toggleLayersVisibility(forceState = null) {
    if (gis.layers.length === 0) {
      gis.toast('No hay capas GIS cargadas. Abre la pestaña Capas para crear o importar una.');
      if (typeof gis.onOpenPanel === 'function') gis.onOpenPanel();
      return;
    }
    gis.layersGlobalVisible = forceState !== null ? Boolean(forceState) : !gis.layersGlobalVisible;
    renderAllGisLayers();
    renderGisPanel();
    renderGisTelemetryTab();
    notifyVisibility();
    gis.toast(gis.layersGlobalVisible ? '🗂 Capas GIS visibles en el mapa.' : '🙈 Capas GIS ocultas en el mapa.', 1600);
  }

  function toggleGisMode(forceState = null) {
    const next = forceState !== null ? Boolean(forceState) : !gis.modeActive;
    gis.modeActive = next;
    if (next) {
      gis.layersGlobalVisible = true;
    } else {
      gis.draftCoords = [];
      gis.measureCoords = [];
      gis.tool = 'select';
    }
    if (gis.map) {
      const container = gis.map.getContainer();
      if (container) container.classList.toggle('gis-edit-mode-active', gis.modeActive);
      gis.map.closePopup();
    }
    const bar = document.getElementById('gisEditorToolbar');
    if (bar) bar.style.display = gis.modeActive ? 'flex' : 'none';
    const editBtn = document.getElementById('btnToggleGisEditMode');
    if (editBtn) editBtn.classList.toggle('is-active', gis.modeActive);
    document.querySelectorAll('.gis-tool-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gisTool === gis.tool);
    });
    if (typeof gis.onEditModeChange === 'function') {
      gis.onEditModeChange(gis.modeActive);
    }
    syncDeleteSelectedButton();
    renderGisPanel();
    renderAllGisLayers();
    renderGisTelemetryTab();
    updateGisToolbarStatus();
    notifyVisibility();
  }

  function syncToolbarObjectButtons() {
    POINT_KINDS.forEach((kind) => {
      const btn = document.querySelector(`.gis-tool-btn[data-gis-tool="${kind}"]`);
      if (btn) {
        btn.style.display = gisConfig.enabledObjects[kind] !== false ? '' : 'none';
      }
    });
    if (POINT_KINDS.includes(gis.tool) && gisConfig.enabledObjects[gis.tool] === false) {
      setGisTool('select');
    }
  }

  function renderGisConfigSettings() {
    document.querySelectorAll('input[data-gis-obj-toggle]').forEach((chk) => {
      const k = chk.dataset.gisObjToggle;
      if (k) chk.checked = gisConfig.enabledObjects[k] !== false;
    });
    const listEl = document.getElementById('gisTaskActionsList');
    if (listEl) {
      const actions = Array.isArray(gisConfig.taskActions) ? gisConfig.taskActions : [];
      listEl.innerHTML = actions
        .map(
          (act, idx) => `
          <span class="badge" style="display:inline-flex;align-items:center;gap:4px;background:var(--bg-surface-alt);color:var(--ink-primary);border:1px solid var(--border-subtle);padding:3px 7px;font-size:11px">
            ${escHtml(act)}
            ${actions.length > 1 ? `<button type="button" data-gis-rm-task-act="${idx}" style="border:none;background:none;color:var(--accent-danger);cursor:pointer;padding:0 1px;font-size:11px;line-height:1" title="Quitar acción">✕</button>` : ''}
          </span>`
        )
        .join('');
      listEl.querySelectorAll('button[data-gis-rm-task-act]').forEach((btn) => {
        btn.onclick = () => {
          const i = Number(btn.dataset.gisRmTaskAct);
          if (!Number.isFinite(i) || gisConfig.taskActions.length <= 1) return;
          gisConfig.taskActions.splice(i, 1);
          saveGisConfig();
          renderGisConfigSettings();
        };
      });
    }
  }

  function bindGisConfigSettings() {
    document.querySelectorAll('input[data-gis-obj-toggle]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const k = chk.dataset.gisObjToggle;
        if (!k) return;
        gisConfig.enabledObjects[k] = Boolean(chk.checked);
        saveGisConfig();
        syncToolbarObjectButtons();
      });
    });

    const addInp = document.getElementById('gisNewTaskActionInput');
    const addBtn = document.getElementById('btnGisAddTaskAction');
    const addAction = () => {
      if (!addInp) return;
      const val = addInp.value.trim();
      if (!val) return;
      if (!gisConfig.taskActions.some((x) => x.toLowerCase() === val.toLowerCase())) {
        gisConfig.taskActions.push(val);
        saveGisConfig();
        renderGisConfigSettings();
      }
      addInp.value = '';
    };
    if (addBtn) addBtn.addEventListener('click', addAction);
    if (addInp) {
      addInp.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          addAction();
        }
      });
    }

    const resetBtn = document.getElementById('btnGisResetTaskActions');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        gisConfig.taskActions = [...DEFAULT_FOREST_TASKS];
        saveGisConfig();
        renderGisConfigSettings();
        gis.toast('↺ Acciones de tarea restauradas por defecto.');
      });
    }
  }

  function init({ L, map, toast, onVisibilityChange, onOpenPanel, onCloseSidebar, onEditModeChange }) {
    gis.L = L;
    gis.map = map;
    if (toast) gis.toast = toast;
    gis.onVisibilityChange = onVisibilityChange || null;
    gis.onOpenPanel = onOpenPanel || null;
    gis.onCloseSidebar = onCloseSidebar || null;
    gis.onEditModeChange = onEditModeChange || null;

    // Dedicated Leaflet panes so GIS layers stay interactive while routes/POIs become inert background in edit mode
    if (!map.getPane('gisBelowPane')) {
      const pBl = map.createPane('gisBelowPane');
      pBl.style.zIndex = '380';
    }
    if (!map.getPane('gisOverlayPane')) {
      const pOv = map.createPane('gisOverlayPane');
      pOv.style.zIndex = '460';
    }
    if (!map.getPane('gisMarkerPane')) {
      const pMk = map.createPane('gisMarkerPane');
      pMk.style.zIndex = '660';
    }

    gis.svgBelowRenderer = L.svg({ padding: 0.5, pane: 'gisBelowPane' }).addTo(map);
    gis.svgRenderer = L.svg({ padding: 0.5, pane: 'gisOverlayPane' }).addTo(map);
    gis.draftLayerGroup = L.layerGroup().addTo(map);
    gis.measureLayerGroup = L.layerGroup().addTo(map);

    loadGisConfig();
    loadLayers();
    renderAllGisLayers();
    renderGisPanel();
    renderGisTelemetryTab();
    syncToolbarObjectButtons();
    renderGisConfigSettings();
    bindGisConfigSettings();
    loadLayersFromIdb().catch(() => {});

    // Prevent map clicks from firing through GIS toolbar
    const barEl = document.getElementById('gisEditorToolbar');
    if (barEl && L.DomEvent) {
      L.DomEvent.disableClickPropagation(barEl);
      L.DomEvent.disableScrollPropagation(barEl);
    }

    // Bind GIS floating toolbar buttons
    document.querySelectorAll('.gis-tool-btn').forEach((btn) => {
      btn.addEventListener('click', () => setGisTool(btn.dataset.gisTool));
    });
    const btnDelSel = document.getElementById('btnGisDeleteSelected');
    if (btnDelSel) {
      btnDelSel.addEventListener('click', () => {
        if (!gis.selectedFeature) return;
        deleteFeatureWithConfirm(gis.selectedFeature.layerId, gis.selectedFeature.featureId);
      });
    }
    const btnExitMode = document.getElementById('btnGisExitMode');
    if (btnExitMode) {
      btnExitMode.addEventListener('click', () => toggleGisMode(false));
    }
    const btnFinish = document.getElementById('btnGisFinishShape');
    if (btnFinish) btnFinish.addEventListener('click', finishDraftShape);
    const btnUndo = document.getElementById('btnGisUndoPt');
    if (btnUndo) {
      btnUndo.addEventListener('click', () => {
        if (gis.tool === 'measure') {
          gis.measureCoords.pop();
          renderMeasureLayer();
        } else {
          gis.draftCoords.pop();
          renderDraftLayer();
        }
      });
    }
    const btnClear = document.getElementById('btnGisClearDraft');
    if (btnClear) {
      btnClear.addEventListener('click', () => {
        if (gis.tool === 'measure') {
          gis.measureCoords = [];
          renderMeasureLayer();
        } else {
          gis.draftCoords = [];
          renderDraftLayer();
        }
      });
    }

    // Global popup action callbacks
    global.__gisDeleteFeature = (layerId, featId) => {
      const l = gis.layers.find((x) => x.id === layerId);
      if (!l) return;
      if (!confirm('¿Eliminar este elemento de la capa GIS?')) return;
      l.features = (l.features || []).filter((f) => f.id !== featId);
      if (gis.selectedFeature && gis.selectedFeature.featureId === featId) gis.selectedFeature = null;
      saveLayers();
      if (gis.map) gis.map.closePopup();
      renderAllGisLayers();
      renderGisPanel();
      renderGisTelemetryTab();
      syncDeleteSelectedButton();
      gis.toast('🗑 Elemento eliminado.');
    };

    global.__gisEditFeature = (layerId, featId) => {
      const l = gis.layers.find((x) => x.id === layerId);
      const f = l && (l.features || []).find((x) => x.id === featId);
      if (!f) return;
      if (f.type === 'polygon' || f.type === 'polyline') {
        openGeometryEditModal(l, f);
      } else {
        openFieldFeatureModal(f.type || 'point', f.lat, f.lon, { layer: l, editFeat: f });
      }
    };

    global.__gisToggleTaskStatus = (layerId, featId, nextStatus) => {
      const l = gis.layers.find((x) => x.id === layerId);
      const f = l && (l.features || []).find((x) => x.id === featId);
      if (!f) return;
      f.status = nextStatus;
      saveLayers();
      if (gis.map) gis.map.closePopup();
      renderAllGisLayers();
      renderGisPanel();
      renderGisTelemetryTab();
      gis.toast(`📋 Tarea marcada como «${nextStatus}».`);
    };
  }

  function getLayersSnapshot() {
    return JSON.parse(JSON.stringify((gis.layers || []).filter((l) => !l.isTemporaryWeather)));
  }

  const TEMP_WEATHER_LAYER_ID = 'gis-temp-weather';

  function getTempWeatherLayer() {
    return gis.layers.find((l) => l.id === TEMP_WEATHER_LAYER_ID || l.isTemporaryWeather) || null;
  }

  function upsertTempWeatherLayer({ name, visible, features, routeZPos } = {}) {
    let layer = getTempWeatherLayer();
    if (!layer) {
      const minZ = gis.layers.reduce((m, l) => Math.min(m, Number(l.zOrder) || 0), 0);
      layer = {
        id: TEMP_WEATHER_LAYER_ID,
        name: name || '🌦 Meteorología ruta',
        visible: visible !== undefined ? Boolean(visible) : true,
        opacity: 0.72,
        zOrder: routeZPos === 'above' ? (gis.layers.length + 1) : (minZ - 1),
        strokeColor: '#0284c7',
        fillColor: '#38bdf8',
        fillPattern: 'solid',
        strokeWeight: 3,
        isTemporaryWeather: true,
        routeZPos: routeZPos === 'above' ? 'above' : 'below',
        features: Array.isArray(features) ? features : []
      };
      gis.layers.push(layer);
    } else {
      if (name) layer.name = name;
      if (visible !== undefined) layer.visible = Boolean(visible);
      if (routeZPos === 'above' || routeZPos === 'below') layer.routeZPos = routeZPos;
      if (Array.isArray(features)) layer.features = features;
    }
    renderAllGisLayers();
    renderGisPanel();
    renderGisTelemetryTab();
    notifyVisibility();
    return layer;
  }

  function setTempWeatherVisible(visible) {
    const layer = getTempWeatherLayer();
    if (!layer) return false;
    layer.visible = Boolean(visible);
    renderAllGisLayers();
    renderGisPanel();
    renderGisTelemetryTab();
    notifyVisibility();
    return true;
  }

  function setTempWeatherRouteZPos(pos) {
    const layer = getTempWeatherLayer();
    if (!layer) return false;
    layer.routeZPos = pos === 'above' ? 'above' : 'below';
    if (layer.routeZPos === 'above') {
      const maxZ = gis.layers.reduce((m, l) => Math.max(m, Number(l.zOrder) || 0), 0);
      layer.zOrder = maxZ + 1;
    } else {
      const minZ = gis.layers.reduce((m, l) => Math.min(m, Number(l.zOrder) || 0), 0);
      layer.zOrder = minZ - 1;
    }
    renderAllGisLayers();
    renderGisPanel();
    return true;
  }

  function promoteTempWeatherToNormalLayer(customName = '') {
    const temp = getTempWeatherLayer();
    if (!temp || !Array.isArray(temp.features) || temp.features.length === 0) {
      gis.toast('No hay datos meteorológicos temporales en la capa para exportar.');
      return null;
    }
    const stamp = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    const clone = JSON.parse(JSON.stringify(temp));
    clone.id = 'gis-meteo-' + Date.now().toString(36);
    clone.name = (customName && customName.trim()) || `${temp.name || '🌦 Meteorología'} (${stamp})`;
    clone.isTemporaryWeather = false;
    clone.visible = true;
    clone.zOrder = gis.layers.length;
    gis.layers.push(clone);
    gis.activeLayerId = clone.id;
    gis.layersGlobalVisible = true;
    saveLayers();
    renderAllGisLayers();
    renderGisPanel();
    renderGisTelemetryTab();
    notifyVisibility();
    gis.toast(`💾 Capa normal «${clone.name}» guardada en Capas GIS.`);
    return clone;
  }

  function removeTempWeatherLayer() {
    const before = gis.layers.length;
    gis.layers = gis.layers.filter((l) => l.id !== TEMP_WEATHER_LAYER_ID && !l.isTemporaryWeather);
    if (gis.layers.length !== before) {
      if (gis.activeLayerId === TEMP_WEATHER_LAYER_ID) {
        gis.activeLayerId = gis.layers[0] ? gis.layers[0].id : null;
      }
      renderAllGisLayers();
      renderGisPanel();
      renderGisTelemetryTab();
      notifyVisibility();
    }
  }

  function getConfigSnapshot() {
    return JSON.parse(JSON.stringify(gisConfig));
  }

  function applyConfigSnapshot(cfg) {
    if (!cfg || typeof cfg !== 'object') return;
    if (cfg.enabledObjects && typeof cfg.enabledObjects === 'object') {
      POINT_KINDS.forEach((k) => {
        gisConfig.enabledObjects[k] = cfg.enabledObjects[k] !== false;
      });
    }
    if (Array.isArray(cfg.taskActions) && cfg.taskActions.length > 0) {
      const clean = cfg.taskActions.map((s) => String(s || '').trim()).filter(Boolean);
      if (clean.length > 0) gisConfig.taskActions = Array.from(new Set(clean));
    }
    saveGisConfig();
    syncToolbarObjectButtons();
    renderGisConfigSettings();
  }

  function mergeImportedLayers(incoming) {
    if (!Array.isArray(incoming) || incoming.length === 0) return 0;
    const existingIds = new Set(gis.layers.map((l) => l.id));
    let added = 0;
    incoming.forEach((l, idx) => {
      if (!l || typeof l !== 'object') return;
      if (l.id && existingIds.has(l.id)) return;
      gis.layers.push({
        id: l.id || 'gis-layer-' + Date.now().toString(36) + '-' + idx,
        name: l.name || `Capa importada ${gis.layers.length + 1}`,
        visible: l.visible !== false,
        opacity: Number.isFinite(Number(l.opacity)) ? Math.max(0.1, Math.min(1, Number(l.opacity))) : 0.78,
        zOrder: gis.layers.length,
        strokeColor: l.strokeColor || '#15803d',
        fillColor: l.fillColor || '#22c55e',
        fillPattern: l.fillPattern || 'solid',
        strokeWeight: Number(l.strokeWeight) || 4,
        features: Array.isArray(l.features) ? l.features : []
      });
      added++;
    });
    if (added > 0) {
      if (!gis.activeLayerId && gis.layers[0]) gis.activeLayerId = gis.layers[0].id;
      saveLayers();
      renderAllGisLayers();
      renderGisPanel();
      renderGisTelemetryTab();
      notifyVisibility();
    }
    return added;
  }

  global.GisLayersEngine = {
    init,
    toggleGisMode,
    toggleLayersVisibility,
    setBottomTabActive,
    setModuleVisible,
    isModeActive: () => gis.modeActive,
    hasVisibleLayers,
    handleMapClick,
    renderAllGisLayers,
    renderGisPanel,
    renderGisTelemetryTab,
    renderGisConfigSettings,
    getConfigSnapshot,
    applyConfigSnapshot,
    getLayersSnapshot,
    mergeImportedLayers,
    upsertTempWeatherLayer,
    getTempWeatherLayer,
    setTempWeatherVisible,
    setTempWeatherRouteZPos,
    promoteTempWeatherToNormalLayer,
    removeTempWeatherLayer
  };
})(window);
