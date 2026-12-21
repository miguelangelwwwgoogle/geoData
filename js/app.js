/* ==========================================================================
   geoData — Main Application Controller
   Extends Sanlúcar & Doñana GPS with:
   - POI Photos + full EXIF metadata extraction & Lightbox inspector
   - KMZ / KML import (with embedded images) & KMZ export (thumbnails + comments)
   - Batch Photo Geotagger tab (route-based GPS EXIF writer + auto POIs/comments)
   - Map place search (Photon/Nominatim + Google Maps) & proximity radius filter
   - Public trail library search (Overpass OSM / Waymarked Trails)
   - Two-point A→B local/web finder & OSM pedestrian/cycling route builder
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEY = 'geodata_sanlucar_state_v1';
  const REC_DRAFT_KEY = 'geodata_active_rec_draft_v1';
  const CURRENT_CATALOG_VERSION = 3;

  const DEFAULT_CATEGORIES = [
    {
      id: 'cat-sanlucar-donana',
      name: 'Sanlúcar y Doñana',
      group: 'cadiz',
      keywords: ['sanlucar de barrameda', 'algaida', 'tarelo', 'bonanza', 'bajo de guia', 'guadalquivir', 'chipiona', 'rota', 'costa noroeste', 'trebujena', 'miraflores', 'martin miguel', 'barrio alto', 'playa de la jara', 'montijo', 'parque nacional de donana', 'espacio natural de donana', 'la rocina', 'acebron', 'el acebuche', 'cuesta maneli', 'matalascanas', 'laguna del jaral'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-grazalema',
      name: 'Sierra de Grazalema',
      group: 'cadiz',
      keywords: ['grazalema', 'pinsapar', 'majaceite', 'benamahoma', 'ubrique', 'zahara de la sierra', 'garganta verde', 'torreon', 'salto del cabrero', 'benaocaz', 'villaluenga', 'republicano', 'algodonales', 'lijar', 'simancon', 'reloj', 'el gastor', 'boyar', 'palomas', 'bosque - benamahoma', 'en el bosque'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-alcornocales',
      name: 'Los Alcornocales',
      group: 'cadiz',
      keywords: ['los alcornocales', 'picacho', 'aljibe', 'alcala de los gazules', 'jimena', 'castellar', 'hozgarganta', 'valdeinfierno', 'rio de la miel', 'garganta del capitan', 'los barrios', 'algeciras', 'ojen', 'sauceda', 'hurones', 'bosque de niebla', 'san roque', 'montera'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-aracena',
      name: 'Sierra de Aracena',
      group: 'huelva',
      keywords: ['aracena', 'alajar', 'castano del robledo', 'fuenteheridos', 'galaroza', 'jabugo', 'linares de la sierra', 'los marines', 'valdelarco', 'cortegana', 'almonaster', 'santa ana la real', 'cortelazor', 'higuera de la sierra', 'valdeflores', 'pena de arias montano', 'castanar', 'picos de aroche', 'la nava', 'navahermosa'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-sierra-norte-minas',
      name: 'Sierra Norte y Minas',
      group: 'huelva',
      keywords: ['sierra norte', 'zufre', 'santa olalla del cala', 'arroyomolinos de leon', 'minas de cala', 'cumbres mayores', 'cumbres de san bartolome', 'encinasola', 'aroche', 'rosal de la frontera', 'riotinto', 'rio tinto', 'cuenca minera', 'nerva', 'zalamea', 'berrocal', 'murtigas', 'rivera de huelva', 'sierra del viento', 'hinojales', 'canaveral de leon'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-andevalo',
      name: 'El Andévalo',
      group: 'huelva',
      keywords: ['andevalo', 'tharsis', 'valverde del camino', 'puebla de guzman', 'el almendro', 'sanlucar de guadiana', 'el granado', 'san bartolome de la torre', 'paymogo', 'santa barbara de casa', 'cabezas rubias', 'calanas', 'alosno', 'cerro de andevalo', 'villanueva de los castillejos', 'chanza', 'sotiel coronada', 'puerto de la laja', 'via verde del guadiana', 'bajo guadiana', 'valdecerros', 'san silvestre'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-costa-huelva',
      name: 'Costa de Huelva y Doñana',
      group: 'huelva',
      keywords: ['costa de huelva', 'costa oeste de huelva', 'aldea del rocio', 'la rocina', 'matalascanas', 'mazagon', 'asperillo', 'cuesta maneli', 'el acebuche', 'acebron', 'palos de la frontera', 'rabida', 'marismas del odiel', 'punta umbria', 'enebrales', 'el portil', 'rompido', 'flecha del rompido', 'cartaya', 'el terron', 'lepe', 'islantilla', 'isla cristina', 'isla canela', 'ayamonte', 'punta del moral', 'moguer', 'almonte', 'donana huelva', 'via verde del litoral'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-portugal-algarve',
      name: 'Portugal · Tavira y Algarve',
      group: 'portugal',
      keywords: ['algarve', 'tavira', 'vila real de santo antonio', 'castro marim', 'monte gordo', 'praia da altura', 'manta rota', 'cacela', 'cabanas', 'santa luzia', 'ilha de tavira', 'ria formosa', 'odeleite', 'beliche', 'pedras del rei', 'barrocal', 'pego do inferno', 'santo estevao', 'conceicao de tavira', 'ecovia do litoral', 'sapal', 'alcaria do cume', 'pr1vrs', 'pr2vrs', 'pr3vrs', 'ctm', 'tvr'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-portugal-guadiana',
      name: 'Portugal · Guadiana y Alentejo',
      group: 'portugal',
      keywords: ['alentejo', 'alcoutim', 'guerreiros do rio', 'mertola', 'pulo do lobo', 'sao domingos', 'pomarao', 'serpa', 'barrancos', 'noudar', 'pereiro', 'vau', 'azambujal', 'gr15', 'grande rota do guadiana', 'portugal · guadiana', 'baixo alentejo', 'mina de sao domingos', 'vascao', 'martim longo', 'alcaria ruiva', 'pr1act', 'pr2act', 'pr4act', 'pr7act', 'pr8act', 'pr1mtl', 'pr5mtl', 'pontal'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-costa-playas',
      name: 'Costa y Acantilados',
      group: 'general',
      keywords: ['playa', 'praia', 'costa', 'acantilado', 'faro', 'trafalgar', 'bolonia', 'tarifa', 'barbate', 'brena', 'conil', 'roche', 'canos', 'estrecho', 'camarinal', 'sancti petri', 'corrales', 'calzada', 'piletas', 'palmar', 'cala', 'ria formosa', 'enebrales', 'asperillo', 'mazagon', 'isla canela', 'flecha del rompido', 'cacela'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-bahia-marismas',
      name: 'Bahía y Marismas',
      group: 'general',
      keywords: ['bahia', 'san fernando', 'puerto real', 'puerto de santa maria', 'chiclana', 'torunos', 'boqueron', 'salinas', 'marisma', 'rio san pedro', 'esteros', 'san cristobal', 'canteras', 'matagorda', 'caleta', 'cortadura', 'sapal'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-vias-verdes-bici',
      name: 'Vías Verdes y Bici',
      group: 'general',
      keywords: ['via verde', 'bici', 'ciclista', 'btt', 'zaframagon', 'puerto serrano', 'coripe', 'entre rios', 'eurovelo', 'corredor verde', 'vinedos', 'ecovia', 'molinos del agua'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-rios-lagunas',
      name: 'Ríos y Lagunas',
      group: 'general',
      keywords: ['rio', 'garganta', 'laguna', 'embalse', 'cascada', 'cascata', 'charco', 'arroyo', 'salto', 'canuto', 'molino', 'guadalete', 'ribeira', 'barragem', 'guadiana', 'tinto', 'odiel', 'chanza', 'murtigas', 'rivera', 'pego', 'vascao', 'beliche', 'odeleite'],
      routeIds: [],
      excludedRouteIds: []
    },
    {
      id: 'cat-pueblos-historia',
      name: 'Pueblos e Historia',
      group: 'general',
      keywords: ['castillo', 'castelo', 'forte', 'romano', 'romana', 'baelo claudia', 'arcos', 'medina sidonia', 'vejer', 'torre', 'santuario', 'calzada', 'dolmen', 'fortaleza', 'setenil', 'olvera', 'bornos', 'espera', 'cartuja', 'alcazar', 'pueblos blancos', 'ponte romana', 'mesquita', 'mezquita', 'rabida', 'muralla', 'mina', 'minero', 'minera', 'pombalina', 'aldeas'],
      routeIds: [],
      excludedRouteIds: []
    }
  ];

  function cloneDefaultCategories() {
    return DEFAULT_CATEGORIES.map((c) => ({
      ...c,
      group: c.group || 'general',
      keywords: [...c.keywords],
      routeIds: [...c.routeIds],
      excludedRouteIds: [...c.excludedRouteIds]
    }));
  }

  const state = {
    userRoutes: [],
    userPoisByRoute: {},      // { [routeId]: Poi[] }
    userCommentsByRoute: {},  // { [routeId]: Comment[] }
    userPoiComments: {},      // { [poiId]: {author, date, text}[] }
    userPoiPhotos: {},        // { [poiId]: { photo, exif, removed?: boolean } }
    userPoiEdits: {},         // { [poiId]: { name, category, lat, lon, description, author } }
    deletedPoiIds: [],        // Built-in POI IDs deleted/hidden by user
    routeExecutionsByRoute: {}, // { [routeId]: ExecutionRecord[] } — GPS followed runs & imported GPX/TCX executions
    activeExecutionId: null,  // Currently inspected execution ID on the active route
    categories: cloneDefaultCategories(),
    deletedRouteIds: [],      // Built-in routes hidden/deleted by user (restorable)
    activeRouteId: null,
    activeCategoryGroup: 'general', // 'general' | 'cadiz' | 'huelva' | 'portugal'
    activeFilter: 'Todas',    // 'Todas' | 'Mis Rutas' | '__group_cadiz' | '__group_huelva' | '__group_portugal' | category.id
    sortBy: 'default',        // 'default' | 'length' | 'ascent' | 'circular' | 'difficulty' | 'name' | 'pois' | 'activity'
    sortDir: 'asc',           // 'asc' | 'desc'
    routeActivityFilter: 'all', // 'all' | 'senderismo' | 'correr' | 'bici'
    searchQuery: '',
    activeTab: 'library',
    chartMode: 'elevation',
    hudMode: 'route',         // 'route' (ETA/Restante/Vel.media/Dist.subida) | 'gps' (Ritmo/Pendiente/Vel.media/Dist.subida)

    // Interactive map picking modes: null | 'poi' | 'ref' | 'pointA' | 'pointB' | 'tourStart'
    mapPickMode: null,

    // Pending photo & edit data in POI modals
    pendingPoiPhoto: null,
    pendingPoiPhotoRemoved: false,
    editingPoiTarget: null,   // null | { scope: 'route', routeId, poiId } | { scope: 'recording', poiId }
    pendingAttachPhoto: null,

    // Category modals working state
    catModalDraftSelected: new Set(),
    catModalDraftExcluded: new Set(),
    pendingDeleteCatId: null,
    pendingAssignContext: null, // { title, routeIds, publicItems }

    // Proximity / Place Search reference point
    refPoint: null,           // { lat, lon, name }
    proxRadiusKm: 10,
    minDistKm: 0,
    maxDistKm: 50,
    publicResults: [],
    nearbyLibRouteIds: new Set(),
    lastFilteredRouteIds: [],

    // Two-point A -> B Planner
    pointA: null,             // { lat, lon, name }
    pointB: null,             // { lat, lon, name }

    // Smart Sightseeing Tour (nearby POIs + TSP 2-Opt)
    tourStart: null,          // { lat, lon, name }
    tourCandidates: [],       // [{ ...poi, selected: true }]
    googleApiKey: '',         // Optional user-supplied Google Maps Places API (New) key

    // Batch Photo Geotagger
    photoBatch: [],           // [{ id, exif, thumbDataUrl, jpegDataUrl, assignedLat, assignedLon, assignedEle, assignedDistKm, matchMethod }]
    geotagMatchMode: 'time',
    previewPhotoBatchIdx: null,

    // Follow / Navigation Mode
    follow: {
      active: false,
      mode: null,
      watchId: null,
      simTimer: null,
      timerId: null,
      startTime: null,
      elapsedMs: 0,
      simIndex: 0,
      simSpeed: 5,
      simPaused: false,
      progress: null,
      lastCoord: null,
      upcomingTurn: null,
      lastOffTrackAlertAt: 0,
      announcedPoiIds: new Set()
    },

    // GPS Recording Mode
    record: {
      active: false,
      paused: false,
      autoPaused: false,
      lowSpeedSince: null,
      isDemo: false,
      watchId: null,
      sleepTimerId: null,
      nextWakeAt: 0,
      gpsSleeping: false,
      timerId: null,
      demoTimerId: null,
      startTime: null,
      elapsedMs: 0,
      lastSampleTime: 0,
      lastRawCoord: null,
      lastBearing: null,
      lastSpeedKmh: 0,
      points: [],
      pois: []
    },

    // Adaptive GPS Sampling & Auto-Pause (< 0.5 km/h)
    gpsSettings: {
      sampleMode: 'adaptive', // 'adaptive' | '1s' | '5s' | '10s' | '15m'
      autoPause: true,
      autoPauseThresholdKmh: 0.5
    },

    // Rule-based Library Advanced Filters
    advFilters: [], // [{ id, field, op, value, label }]

    // User Biometric Profile (default: 57 años, Hombre, 85 kg)
    userProfile: {
      name: '',
      weightKg: 85,
      age: 57,
      gender: 'M',
      heightCm: 175,
      restHr: 60
    },

    // Unified POI Library (standalone & merged POIs) + Recent Active Routes (max 10)
    libraryPois: [],
    recentRouteIds: [],
    poiUi: {
      search: '',
      source: 'all',
      category: 'all',
      sort: 'distance',
      onlyVisible: false,
      showAllOnMap: false,
      allSelected: true,
      dateField: 'createdAt',
      dateFrom: '',
      dateTo: ''
    },
    selectedMapPoiUids: new Set(),
    routePlanPoiUids: new Set(),
    lastSelectedMapPoint: null,
    photoGalleryVisible: false,
    photoGalleryCache: [],

    // Sports Activities Tab State
    activitiesUi: {
      period: 'weeks', // 'days' | 'weeks' | 'months'
      metric: 'km',    // 'km' | 'time' | 'kcal' | 'trimp'
      type: 'all',
      dur: 'all',
      hrOnly: false,
      search: '',
      selectedIds: new Set()
    },

    // Offline Map Tiles Settings (configured in Ajustes tab)
    offlineSettings: {
      maxMB: 100,
      zoomPreset: '12-15',
      bufferMeters: 600
    },
    offlineDownload: {
      active: false,
      abortController: null,
      routeId: null
    },

    // Map Orientation ('north' = Norte arriba | 'heading' = Rumbo por últimos puntos | manual 2-finger rotation)
    compass: {
      mode: 'north',
      headingDeg: 0,
      movementHeadingDeg: null,
      manualAngleDeg: null,
      sensorActive: false,
      lastSensorTime: 0
    },

    // Health & Biometrics (BLE Heart Rate Monitor + per-route health summaries/series)
    userRouteHealth: {},      // { [routeId]: { avgHr, maxHr, minHr, calories, steps, spo2, avgCadence, zonesPct, source, hrByIdx } }
    bleHr: {
      connected: false,
      deviceName: '',
      deviceId: '',
      protocol: '',
      batteryPct: null,
      currentBpm: null,
      lastBpmAt: 0,
      savedDevice: null // { name, id, protocol }
    },
    pendingHealthRouteId: null,
    pendingHealthParsed: null,

    // Multi-route map exploration (visual-only thin colored tracks alongside bold active route)
    selectedMapRouteIds: new Set(),
    routeColorMap: new Map(),

    // Active route styling, per-route colors, activity overrides, place/thumb overrides, distance markers, Gemelo & DEM cache
    routeColorsByRoute: {},      // { [routeId]: '#hex' }
    routeActivityOverrides: {},  // { [routeId]: 'senderismo' | 'correr' | 'bici' | 'otros' }
    routePlaceOverrides: {},     // { [routeId]: string }
    routeThumbOverrides: {},     // { [routeId]: dataUrl }
    routeNameOverrides: {},      // { [routeId]: string }
    routeMetaDates: {},          // { [routeId]: { createdAt: ms, updatedAt: ms } }
    poiScreenFilterActive: false,
    poisScreenVisible: true,
    mapSettings: {
      defaultActiveRouteColor: '#dc2626',
      routeColorMode: 'solid', // 'solid' | 'grade' | 'speed' | 'hr'
      showDistanceMarkers: false,
      distanceMarkerMeters: 1000,
      showDirectionArrows: false,
      showGhostTwin: true,
      showRoutesTab: false,
      showPoiTab: false,
      showActivitiesTab: false,
      showGisTab: true,
      showChronologyTab: true,
      showGalleryBtn: false
    },
    chronology: {
      enabled: false,
      intervalMin: 15,
      nightOverrideKey: '',
      lastSampleAt: 0,
      selectedDate: '',
      currentStay: null
    },
    routeDemCache: {},        // { [routeId]: { elevations: number[], fetchedAt: number } }
    demInFlightIds: new Set(),

    // Interactive Route Creator / Editor (always edits an isolated working copy!)
    editor: {
      active: false,
      mode: 'create',         // 'create' | 'edit'
      tool: 'add',            // 'add' | 'slide' | 'delete'
      sourceRouteId: null,
      sourceIsBuiltIn: false,
      sourceName: '',
      segments: [],           // Array<Array<{ lat, lon, ele }>>
      circular: false,
      cutPickA: null,         // { segIdx, ptIdx }
      cutPickB: null,         // { segIdx, ptIdx }
      cutLongArc: false,
      undoStack: [],
      workingPois: [],
      workingComments: [],
      workingActivity: 'senderismo',
      workingDifficulty: 'Media',
      workingDescription: '',
      workingTips: '',
      workingZone: 'Mis Rutas',
      isSliding: false,
      activePointers: new Set()
    }
  };

  const MULTI_ROUTE_COLORS = [
    '#2563eb', // Azul
    '#059669', // Esmeralda
    '#7c3aed', // Violeta
    '#d97706', // Ámbar
    '#0891b2', // Cian
    '#db2777', // Magenta
    '#4f46e5', // Índigo
    '#65a30d', // Lima
    '#0d9488', // Turquesa
    '#ea580c', // Naranja
    '#0284c7', // Celeste
    '#9333ea'  // Púrpura
  ];

  // Map & Chart references
  let map = null;
  let tileLayers = {};
  let activeTileKey = 'osm';
  let multiRouteLayerGroup = null; // non-active routes shown for visual exploration (underneath active)
  let routeLayerGroup = null;
  let poiLayerGroup = null;
  let liveLayerGroup = null;
  let overlayLayerGroup = null; // ref point, radius circle, A/B markers, batch photo pins
  let tourCandidateLayerGroup = null; // interactive sightseeing candidate pins before creating route
  let tourCandidateMarkers = [];
  let publicRoutesLayerGroup = null; // interactive public OSM routes rendered directly on the map
  let publicRouteMapRefs = [];
  let executionLayerGroup = null; // highlighted followed/imported execution track on map
  let editorLayerGroup = null; // interactive route creator / editor layer
  let unifiedPoiLayerGroup = null; // POIs shown on map from POI tab
  let photoGalleryLayerGroup = null; // clustered photo gallery thumbnails on map
  let chronologyLayerGroup = null; // background chronology day route + stay POIs (parallel to active route)
  let lastUserMapDragAt = 0;
  let lastAutoGpsPanAt = 0;
  let isUserDraggingMap = false;
  let hoverMarker = null;
  let userGpsMarker = null;
  let compassHeadingLine = null;
  let ghostTwinMarker = null;
  let recordingPolyline = null;
  let recordingPoiMarkers = [];
  let chart = null;

  const $ = (id) => document.getElementById(id);

  /* ========================================================================
     Persistence (localStorage)
     ======================================================================== */

  function loadPersistedState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.userRoutes)) state.userRoutes = parsed.userRoutes;
      if (parsed.userPoisByRoute) state.userPoisByRoute = parsed.userPoisByRoute;
      if (parsed.userCommentsByRoute) state.userCommentsByRoute = parsed.userCommentsByRoute;
      if (parsed.userPoiComments) state.userPoiComments = parsed.userPoiComments;
      if (parsed.userPoiPhotos) state.userPoiPhotos = parsed.userPoiPhotos;
      if (parsed.userPoiEdits && typeof parsed.userPoiEdits === 'object') state.userPoiEdits = parsed.userPoiEdits;
      if (Array.isArray(parsed.deletedPoiIds)) state.deletedPoiIds = parsed.deletedPoiIds;
      if (parsed.routeExecutionsByRoute && typeof parsed.routeExecutionsByRoute === 'object') {
        state.routeExecutionsByRoute = parsed.routeExecutionsByRoute;
      }
      if (Array.isArray(parsed.categories)) {
        const defaultByIdInit = new Map(DEFAULT_CATEGORIES.map((d) => [d.id, d]));
        state.categories = parsed.categories.map((c) => {
          const def = defaultByIdInit.get(c.id);
          return {
            id: c.id || 'cat-' + Date.now().toString(36),
            name: String(c.name || 'Categoría'),
            group: c.group || (def ? def.group : 'general'),
            keywords: Array.isArray(c.keywords) ? c.keywords : [],
            routeIds: Array.isArray(c.routeIds) ? c.routeIds : [],
            excludedRouteIds: Array.isArray(c.excludedRouteIds) ? c.excludedRouteIds : []
          };
        });

        // Non-destructive migration to catalogVersion 3 (adds Huelva & Portugal categories & assigns 4 group tabs)
        const savedCatalogVer = Number(parsed.catalogVersion || 1);
        if (savedCatalogVer < CURRENT_CATALOG_VERSION) {
          const existingIds = new Set(state.categories.map((c) => c.id));
          const newDefaults = DEFAULT_CATEGORIES.filter((d) => !existingIds.has(d.id)).map((c) => ({
            ...c,
            group: c.group || 'general',
            keywords: [...c.keywords],
            routeIds: [...c.routeIds],
            excludedRouteIds: [...c.excludedRouteIds]
          }));
          if (newDefaults.length > 0) {
            state.categories.push(...newDefaults);
          }
          // Refine old v1/v2 default keywords cleanly and ensure default group assignment
          const v1StaleByCat = {
            'cat-sanlucar-donana': ['sanlucar', 'donana'],
            'cat-grazalema': ['el bosque'],
            'cat-alcornocales': ['alcornocales']
          };
          state.categories.forEach((cat) => {
            const def = defaultByIdInit.get(cat.id);
            if (!def) {
              if (!cat.group) cat.group = 'general';
              return;
            }
            cat.group = def.group || 'general';
            const stale = v1StaleByCat[cat.id];
            if (stale) {
              cat.keywords = cat.keywords.filter((k) => !stale.includes(normText(k)));
            }
            const kwSet = new Set(cat.keywords.map((k) => normText(k)));
            def.keywords.forEach((dk) => {
              if (!kwSet.has(normText(dk))) {
                cat.keywords.push(dk);
                kwSet.add(normText(dk));
              }
            });
          });
        }
      }
      if (Array.isArray(parsed.deletedRouteIds)) state.deletedRouteIds = parsed.deletedRouteIds;
      if (typeof parsed.googleApiKey === 'string') state.googleApiKey = parsed.googleApiKey;
      if (parsed.userRouteHealth && typeof parsed.userRouteHealth === 'object') {
        state.userRouteHealth = parsed.userRouteHealth;
      }
      if (parsed.gpsSettings && typeof parsed.gpsSettings === 'object') {
        state.gpsSettings = {
          sampleMode: parsed.gpsSettings.sampleMode || 'adaptive',
          autoPause: parsed.gpsSettings.autoPause !== false,
          autoPauseThresholdKmh: Number(parsed.gpsSettings.autoPauseThresholdKmh) || 0.5
        };
      }
      if (parsed.offlineSettings && typeof parsed.offlineSettings === 'object') {
        state.offlineSettings = {
          maxMB: Number(parsed.offlineSettings.maxMB) || 100,
          zoomPreset: parsed.offlineSettings.zoomPreset || '12-15',
          bufferMeters: Number(parsed.offlineSettings.bufferMeters) || 600
        };
      }
      if (parsed.routeColorsByRoute && typeof parsed.routeColorsByRoute === 'object') {
        state.routeColorsByRoute = parsed.routeColorsByRoute;
      }
      if (parsed.routeActivityOverrides && typeof parsed.routeActivityOverrides === 'object') {
        state.routeActivityOverrides = parsed.routeActivityOverrides;
      }
      if (parsed.routePlaceOverrides && typeof parsed.routePlaceOverrides === 'object') {
        state.routePlaceOverrides = parsed.routePlaceOverrides;
      }
      if (parsed.routeThumbOverrides && typeof parsed.routeThumbOverrides === 'object') {
        state.routeThumbOverrides = parsed.routeThumbOverrides;
      }
      if (parsed.routeNameOverrides && typeof parsed.routeNameOverrides === 'object') {
        state.routeNameOverrides = parsed.routeNameOverrides;
      }
      if (parsed.routeMetaDates && typeof parsed.routeMetaDates === 'object') {
        state.routeMetaDates = parsed.routeMetaDates;
      }
      if (parsed.chronology && typeof parsed.chronology === 'object') {
        state.chronology = {
          enabled: Boolean(parsed.chronology.enabled),
          intervalMin: Math.max(1, Math.min(180, Number(parsed.chronology.intervalMin) || 15)),
          nightOverrideKey: String(parsed.chronology.nightOverrideKey || ''),
          lastSampleAt: Number(parsed.chronology.lastSampleAt) || 0,
          selectedDate: String(parsed.chronology.selectedDate || ''),
          currentStay: parsed.chronology.currentStay || null
        };
      }
      if (parsed.savedBleDevice && typeof parsed.savedBleDevice === 'object' && parsed.savedBleDevice.name) {
        state.bleHr.savedDevice = {
          name: String(parsed.savedBleDevice.name),
          id: String(parsed.savedBleDevice.id || ''),
          protocol: String(parsed.savedBleDevice.protocol || 'BLE')
        };
      }
      if (parsed.mapSettings && typeof parsed.mapSettings === 'object') {
        const mode = parsed.mapSettings.routeColorMode;
        state.mapSettings = {
          defaultActiveRouteColor: /^#[0-9a-f]{6}$/i.test(parsed.mapSettings.defaultActiveRouteColor || '')
            ? parsed.mapSettings.defaultActiveRouteColor
            : '#dc2626',
          routeColorMode: mode === 'grade' || mode === 'speed' || mode === 'hr' ? mode : 'solid',
          showDistanceMarkers: Boolean(parsed.mapSettings.showDistanceMarkers),
          distanceMarkerMeters: Math.max(50, Math.min(50000, Number(parsed.mapSettings.distanceMarkerMeters) || 1000)),
          showDirectionArrows: Boolean(parsed.mapSettings.showDirectionArrows),
          showGhostTwin: parsed.mapSettings.showGhostTwin !== undefined ? Boolean(parsed.mapSettings.showGhostTwin) : true,
          gpsArrowCursor: Boolean(parsed.mapSettings.gpsArrowCursor),
          showHeadingLine: Boolean(parsed.mapSettings.showHeadingLine),
          galleryDir: String(parsed.mapSettings.galleryDir || ''),
          galleryDateFrom: String(parsed.mapSettings.galleryDateFrom || ''),
          galleryDateTo: String(parsed.mapSettings.galleryDateTo || ''),
          galleryIncremental: Boolean(parsed.mapSettings.galleryIncremental),
          galleryLastIndexedMs: Number(parsed.mapSettings.galleryLastIndexedMs) || 0,
          showRoutesTab: parsed.mapSettings.showRoutesTab !== undefined ? Boolean(parsed.mapSettings.showRoutesTab) : false,
          showPoiTab: parsed.mapSettings.showPoiTab !== undefined ? Boolean(parsed.mapSettings.showPoiTab) : false,
          showActivitiesTab: parsed.mapSettings.showActivitiesTab !== undefined ? Boolean(parsed.mapSettings.showActivitiesTab) : false,
          showGisTab: parsed.mapSettings.showGisTab !== undefined ? Boolean(parsed.mapSettings.showGisTab) : true,
          showChronologyTab: parsed.mapSettings.showChronologyTab !== undefined ? Boolean(parsed.mapSettings.showChronologyTab) : true,
          showGalleryBtn: parsed.mapSettings.showGalleryBtn !== undefined ? Boolean(parsed.mapSettings.showGalleryBtn) : false
        };
      }
      if (Array.isArray(parsed.libraryPois)) state.libraryPois = parsed.libraryPois;
      if (Array.isArray(parsed.recentRouteIds)) state.recentRouteIds = parsed.recentRouteIds.slice(0, 10);
      if (parsed.routeDemCache && typeof parsed.routeDemCache === 'object') {
        state.routeDemCache = parsed.routeDemCache;
      }
      if (parsed.userProfile && typeof parsed.userProfile === 'object') {
        const pw = Number(parsed.userProfile.weightKg);
        const pa = Number(parsed.userProfile.age);
        const pg = parsed.userProfile.gender === 'F' || parsed.userProfile.gender === 'O' ? parsed.userProfile.gender : 'M';
        const ph = Number(parsed.userProfile.heightCm) || 175;
        const pr = Number(parsed.userProfile.restHr) || 60;
        const pname = String(parsed.userProfile.name || '').slice(0, 40);
        // Migrate untouched legacy default (75 kg, 40 años, M) -> new default (85 kg, 57 años, M)
        const isLegacyDefault = !parsed.profileDefaultV2 && pw === 75 && pa === 40 && pg === 'M' && ph === 175 && pr === 60;
        state.userProfile = isLegacyDefault
          ? { name: pname, weightKg: 85, age: 57, gender: 'M', heightCm: 175, restHr: 60 }
          : {
              name: pname,
              weightKg: Math.max(30, Math.min(220, pw || 85)),
              age: Math.max(12, Math.min(95, pa || 57)),
              gender: pg,
              heightCm: Math.max(120, Math.min(230, ph)),
              restHr: Math.max(38, Math.min(110, pr))
            };
      }
      // One-time reclassification of saved user routes by real speed & distance (doubt -> Andar)
      if (!parsed.activityReclassifiedV2 && Array.isArray(state.userRoutes) && state.userRoutes.length > 0 && window.GPXEngine && window.GPXEngine.classifyActivityByMetrics) {
        state.userRoutes.forEach((ur) => {
          if (ur && Array.isArray(ur.track) && ur.track.length >= 2) {
            ur.activity = window.GPXEngine.classifyActivityByMetrics(ur.track, { id: ur.id, name: ur.name });
          }
        });
      }
      if (parsed.theme === 'light') {
        document.documentElement.setAttribute('data-theme', 'light');
      } else {
        document.documentElement.setAttribute('data-theme', 'dark');
      }
      stampMissingSystemTimestamps();
    } catch (err) {
      console.warn('Error cargando estado local:', err);
    }
  }

  function createAsyncProgressController({ title = 'Procesando...', subtitle = '', cancelLabel = 'Cancelar' } = {}) {
    let overlay = document.getElementById('asyncTaskProgressModal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'asyncTaskProgressModal';
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '9800';
      overlay.innerHTML = `<div class="modal" style="max-width:430px;padding:14px">
        <div class="modal-head" style="margin-bottom:6px">
          <h3 class="modal-title" id="asyncTaskTitle" style="font-size:14px"></h3>
        </div>
        <div id="asyncTaskSubtitle" style="font-size:11px;color:var(--ink-muted);margin-bottom:8px"></div>
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;margin-bottom:4px">
          <span class="mono" id="asyncTaskCounter">0 / 0</span>
        </div>
        <div style="height:8px;width:100%;background:var(--bg-surface-alt);border-radius:999px;overflow:hidden;border:1px solid var(--border-subtle);margin-bottom:8px">
          <div id="asyncTaskBarFill" style="height:100%;width:0%;background:var(--accent-primary,#10b981);transition:width 0.08s linear"></div>
        </div>
        <div id="asyncTaskLog" style="max-height:180px;overflow-y:auto;font-size:10.5px;line-height:1.4;padding:6px 8px;border-radius:6px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle);display:flex;flex-direction:column;gap:2px;margin-bottom:10px"></div>
        <div style="display:flex;justify-content:flex-end">
          <button type="button" class="btn btn-danger btn-sm" id="btnAsyncTaskCancel" style="background:#dc2626;color:#fff">Cancelar</button>
        </div>
      </div>`;
      document.body.appendChild(overlay);
    }
    const titleEl = $('asyncTaskTitle');
    const subEl = $('asyncTaskSubtitle');
    const counterEl = $('asyncTaskCounter');
    const fillEl = $('asyncTaskBarFill');
    const logEl = $('asyncTaskLog');
    const cancelBtn = $('btnAsyncTaskCancel');

    let cancelled = false;
    if (titleEl) titleEl.textContent = title;
    if (subEl) {
      subEl.textContent = subtitle;
      subEl.style.display = subtitle ? 'block' : 'none';
    }
    if (counterEl) counterEl.textContent = '0 / 0';
    if (fillEl) fillEl.style.width = '0%';
    if (logEl) logEl.innerHTML = '';
    if (cancelBtn) {
      cancelBtn.disabled = false;
      cancelBtn.textContent = cancelLabel || 'Cancelar';
      cancelBtn.onclick = () => {
        cancelled = true;
        cancelBtn.disabled = true;
        cancelBtn.textContent = (cancelLabel && cancelLabel.includes('Parar')) ? '⏹ Parando...' : 'Cancelando...';
      };
    }
    overlay.classList.add('open');

    return {
      update(done, total, lineText) {
        const safeTotal = Math.max(0, Number(total) || 0);
        const safeDone = Math.max(0, Math.min(safeTotal || done, Number(done) || 0));
        if (counterEl) counterEl.textContent = `${safeDone} / ${safeTotal}`;
        if (fillEl) fillEl.style.width = `${safeTotal > 0 ? Math.round((safeDone / safeTotal) * 100) : 0}%`;
        if (logEl && lineText) {
          const row = document.createElement('div');
          row.textContent = lineText;
          row.style.wordBreak = 'break-word';
          logEl.appendChild(row);
          if (logEl.children.length > 250) {
            logEl.removeChild(logEl.firstChild);
          }
          logEl.scrollTop = logEl.scrollHeight;
        }
      },
      isCancelled() {
        return cancelled;
      },
      setCancelLabel(txt) {
        if (cancelBtn && txt) cancelBtn.textContent = txt;
      },
      close() {
        overlay.classList.remove('open');
      }
    };
  }

  function stampMissingSystemTimestamps() {
    const now = Date.now();
    if (!state.routeMetaDates || typeof state.routeMetaDates !== 'object') state.routeMetaDates = {};
    (state.userRoutes || []).forEach((ur) => {
      if (!ur || !ur.id) return;
      const c = Number(ur.createdAt) || 0;
      const u = Number(ur.updatedAt) || 0;
      if (!c) ur.createdAt = now;
      if (!u) ur.updatedAt = ur.createdAt;
      if (!state.routeMetaDates[ur.id]) {
        state.routeMetaDates[ur.id] = { createdAt: ur.createdAt, updatedAt: ur.updatedAt };
      } else {
        if (!Number(state.routeMetaDates[ur.id].createdAt)) state.routeMetaDates[ur.id].createdAt = ur.createdAt;
        if (!Number(state.routeMetaDates[ur.id].updatedAt)) state.routeMetaDates[ur.id].updatedAt = ur.updatedAt;
      }
    });
    (state.libraryPois || []).forEach((lp) => {
      if (!lp) return;
      if (!Number(lp.createdAt)) lp.createdAt = now;
      if (!Number(lp.updatedAt)) lp.updatedAt = lp.createdAt;
    });
    Object.values(state.userPoisByRoute || {}).forEach((arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((p) => {
        if (!p) return;
        if (!Number(p.createdAt)) p.createdAt = now;
        if (!Number(p.updatedAt)) p.updatedAt = p.createdAt;
      });
    });
  }

  function getRouteSystemCreatedAtMs(route) {
    if (!route) return 0;
    const meta = route.id && state.routeMetaDates ? state.routeMetaDates[route.id] : null;
    if (meta && Number(meta.createdAt) > 0) return Number(meta.createdAt);
    if (Number(route.createdAt) > 0) return Number(route.createdAt);
    if (typeof getRouteRecordedDateMs === 'function') {
      const rec = Number(getRouteRecordedDateMs(route)) || 0;
      if (rec > 0) return rec;
    }
    return 0;
  }

  function getRouteSystemUpdatedAtMs(route) {
    if (!route) return 0;
    const meta = route.id && state.routeMetaDates ? state.routeMetaDates[route.id] : null;
    if (meta && Number(meta.updatedAt) > 0) return Number(meta.updatedAt);
    if (Number(route.updatedAt) > 0) return Number(route.updatedAt);
    return getRouteSystemCreatedAtMs(route);
  }

  function markRouteModified(routeId) {
    if (!routeId) return;
    const now = Date.now();
    if (!state.routeMetaDates || typeof state.routeMetaDates !== 'object') state.routeMetaDates = {};
    const prev = state.routeMetaDates[routeId] || {};
    const rawUser = (state.userRoutes || []).find((ur) => ur && ur.id === routeId);
    const createdAt = Number(prev.createdAt || (rawUser && rawUser.createdAt)) || now;
    state.routeMetaDates[routeId] = { createdAt, updatedAt: now };
    if (rawUser) {
      if (!Number(rawUser.createdAt)) rawUser.createdAt = createdAt;
      rawUser.updatedAt = now;
    }
  }

  function savePersistedState() {
    try {
      stampMissingSystemTimestamps();
      const payload = {
        catalogVersion: CURRENT_CATALOG_VERSION,
        activityReclassifiedV2: true,
        profileDefaultV2: true,
        userRoutes: state.userRoutes,
        userPoisByRoute: state.userPoisByRoute,
        userCommentsByRoute: state.userCommentsByRoute,
        userPoiComments: state.userPoiComments,
        userPoiPhotos: state.userPoiPhotos,
        userPoiEdits: state.userPoiEdits,
        deletedPoiIds: state.deletedPoiIds,
        libraryPois: state.libraryPois,
        recentRouteIds: (state.recentRouteIds || []).slice(0, 10),
        routeExecutionsByRoute: state.routeExecutionsByRoute,
        userRouteHealth: state.userRouteHealth,
        routeColorsByRoute: state.routeColorsByRoute,
        routeActivityOverrides: state.routeActivityOverrides,
        routePlaceOverrides: state.routePlaceOverrides,
        routeThumbOverrides: state.routeThumbOverrides,
        routeNameOverrides: state.routeNameOverrides,
        routeMetaDates: state.routeMetaDates || {},
        savedBleDevice: state.bleHr.savedDevice || null,
        mapSettings: state.mapSettings,
        chronology: state.chronology,
        routeDemCache: state.routeDemCache,
        userProfile: state.userProfile,
        categories: state.categories,
        deletedRouteIds: state.deletedRouteIds,
        googleApiKey: state.googleApiKey || '',
        gpsSettings: state.gpsSettings,
        offlineSettings: state.offlineSettings,
        theme: document.documentElement.getAttribute('data-theme') || 'dark'
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
      console.warn('No se pudo guardar en localStorage:', err);
      toast('Aviso: espacio local lleno (las fotos ocupan memoria). Exporta KMZ o JSON.');
    }
  }

  /* ========================================================================
     Route Data & Dynamic Multi-Category Helpers
     ======================================================================== */

  function getDefaultAuthorName() {
    return (state.userProfile && state.userProfile.name && state.userProfile.name.trim()) || 'Usuario';
  }

  function getActivityMeta(act) {
    if (act === 'bici') return { key: 'bici', icon: '🚴', twinIcon: '🚴', label: 'Bici', full: '🚴 Bici', maxSpeedKmh: 120 };
    if (act === 'correr') return { key: 'correr', icon: '🏃', twinIcon: '🏃', label: 'Correr', full: '🏃 Correr', maxSpeedKmh: 120 };
    if (act === 'otros') return { key: 'otros', icon: '🚗', twinIcon: '🚗', label: 'Otros', full: '🚗 Otros', maxSpeedKmh: 180 };
    return { key: 'senderismo', icon: '🥾', twinIcon: '🚶', label: 'Andar', full: '🥾 Andar', maxSpeedKmh: 120 };
  }

  function getMaxLogicalSpeedKmh() {
    return 120;
  }

  function isSpuriousGpsJump(prevCoord, lat, lon, nowMs, activity) {
    if (!prevCoord || !Number.isFinite(prevCoord.lat) || !Number.isFinite(prevCoord.lon)) return false;
    const dtS = (nowMs - (prevCoord.time || 0)) / 1000;
    if (dtS <= 0 || dtS > 60) return false; // Allow recovery after long gap (> 60 s)
    const distM = window.GPXEngine.haversineMeters(prevCoord.lat, prevCoord.lon, lat, lon);
    if (distM < 18) return false; // Ignore tiny GPS jitter under 18 m
    const impliedKmh = (distM / Math.max(0.5, dtS)) * 3.6;
    const maxKmh = getMaxLogicalSpeedKmh(activity);
    return impliedKmh > maxKmh;
  }

  function normText(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function isBuiltInRoute(routeId) {
    return window.SanlucarLibrary.ROUTES.some((r) => r.id === routeId);
  }

  function getAllRoutes() {
    const deletedSet = new Set(state.deletedRouteIds || []);
    const builtIns = window.SanlucarLibrary.ROUTES.filter((r) => !deletedSet.has(r.id));
    return [...state.userRoutes, ...builtIns].map(hydrateRoute);
  }

  function getRouteById(id) {
    const deletedSet = new Set(state.deletedRouteIds || []);
    const raw =
      state.userRoutes.find((r) => r.id === id) ||
      (!deletedSet.has(id) && window.SanlucarLibrary.ROUTES.find((r) => r.id === id));
    return raw ? hydrateRoute(raw) : null;
  }

  function normSearchText(str) {
    return normText(str).replace(/\s+/g, ' ').trim();
  }

  function getRouteSearchHaystack(route) {
    if (!route) return '';
    const actWord =
      route.activity === 'bici'
        ? 'bici bicicleta ciclista btt mtb ciclismo'
        : route.activity === 'correr'
          ? 'correr running trail carrera'
          : 'andar senderismo caminata peatonal';

    const parts = [
      route.name,
      route.zone,
      route.placeInfo,
      route.description,
      route.tips,
      route.source,
      actWord
    ];

    (route.pois || []).forEach((p) => {
      if (!p) return;
      parts.push(p.name, p.category, p.description, p.author);
      (p.comments || []).forEach((c) => {
        if (!c) return;
        parts.push(c.text, c.author);
      });
    });

    (route.comments || []).forEach((c) => {
      if (!c) return;
      parts.push(c.text, c.tag, c.author);
    });

    return parts
      .map((s) => normSearchText(s))
      .filter(Boolean)
      .join(' | ');
  }

  function parseSearchQuery(rawQuery) {
    const normalized = String(rawQuery || '')
      .replace(/[“”«»]/g, '"')
      .trim();
    if (!normalized) return [];

    const terms = [];
    let i = 0;
    const len = normalized.length;
    while (i < len) {
      while (i < len && /\s/.test(normalized[i])) i += 1;
      if (i >= len) break;
      if (normalized[i] === '"') {
        i += 1;
        const start = i;
        while (i < len && normalized[i] !== '"') i += 1;
        const phrase = normSearchText(normalized.slice(start, i));
        if (phrase) terms.push({ phrase: true, value: phrase });
        if (i < len && normalized[i] === '"') i += 1;
      } else {
        const start = i;
        while (i < len && !/\s/.test(normalized[i]) && normalized[i] !== '"') i += 1;
        const tok = normSearchText(normalized.slice(start, i));
        if (tok) terms.push({ phrase: false, value: tok });
      }
    }
    return terms;
  }

  function matchesTextSearch(haystack, rawQuery) {
    const terms = parseSearchQuery(rawQuery);
    if (!terms.length) return true;
    const hay = normSearchText(haystack);
    return terms.every((t) => hay.includes(t.value));
  }

  function routeMatchesKeywords(route, keywords) {
    if (!Array.isArray(keywords) || keywords.length === 0) return false;
    const hay = getRouteSearchHaystack(route);
    return keywords.some((kw) => {
      const k = normText(kw).trim();
      if (k.length < 2) return false;
      if (k.length <= 4 && !k.includes(' ')) {
        const esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:^|[^a-z0-9])${esc}(?:s)?(?:$|[^a-z0-9])`).test(hay);
      }
      return hay.includes(k);
    });
  }

  function isRouteInCategory(route, cat) {
    if (!route || !cat) return false;
    if (Array.isArray(cat.excludedRouteIds) && cat.excludedRouteIds.includes(route.id)) return false;
    if (Array.isArray(cat.routeIds) && cat.routeIds.includes(route.id)) return true;
    return routeMatchesKeywords(route, cat.keywords);
  }

  function getCategoriesForRoute(route) {
    return state.categories.filter((cat) => isRouteInCategory(route, cat));
  }

  function getRoutesInCategory(cat, allRoutes = null) {
    const list = allRoutes || getAllRoutes();
    return list.filter((r) => isRouteInCategory(r, cat));
  }

  function hydrateRoute(raw) {
    const extraPois = state.userPoisByRoute[raw.id] || [];
    const extraComments = state.userCommentsByRoute[raw.id] || [];
    const deletedPoiSet = new Set(state.deletedPoiIds || []);

    const libPoiById = new Map((state.libraryPois || []).map((lp) => [lp.id, lp]));
    const mergedPois = [...(raw.pois || []), ...extraPois]
      .filter((poi) => !deletedPoiSet.has(poi.id))
      .map((poi) => {
        const edit = state.userPoiEdits[poi.id];
        const effectiveLibId = (edit && edit.libraryPoiId !== undefined) ? edit.libraryPoiId : poi.libraryPoiId;
        const effectiveIsLibRef = (edit && edit.isLibRef !== undefined) ? edit.isLibRef : poi.isLibRef;
        const effectiveRouteCustom = Boolean((edit && edit.isRouteCustom) || poi.isRouteCustom);
        const libRef = effectiveLibId ? libPoiById.get(effectiveLibId) : null;
        const photoOverride = state.userPoiPhotos[poi.id];
        const resolved = libRef
          ? (effectiveIsLibRef && !effectiveRouteCustom)
            ? {
                ...poi,
                libraryPoiId: libRef.id,
                isLibRef: true,
                name: libRef.name || poi.name,
                category: libRef.category || poi.category || 'naturaleza',
                lat: Number.isFinite(Number(libRef.lat)) ? Number(libRef.lat) : poi.lat,
                lon: Number.isFinite(Number(libRef.lon)) ? Number(libRef.lon) : poi.lon,
                description: libRef.description !== undefined ? libRef.description : (poi.description || ''),
                author: libRef.author || poi.author || '',
                photo: libRef.photo || (libRef.photos && libRef.photos[0]) || poi.photo || null,
                exif: libRef.exif || poi.exif || null
              }
            : {
                ...poi,
                libraryPoiId: libRef.id,
                name: poi.name || libRef.name,
                category: poi.category || libRef.category || 'naturaleza',
                description: poi.description || libRef.description || '',
                author: poi.author || libRef.author || '',
                photo: poi.photo || libRef.photo || (libRef.photos && libRef.photos[0]) || null,
                exif: poi.exif || libRef.exif || null
              }
          : { ...poi };
        const base = edit ? { ...resolved, ...edit } : resolved;
        const photoRemoved = Boolean(photoOverride && photoOverride.removed);
        const baseComments =
          libRef && effectiveIsLibRef && Array.isArray(libRef.comments) && libRef.comments.length > 0
            ? libRef.comments
            : Array.isArray(poi.comments) && poi.comments.length > 0
              ? poi.comments
              : libRef && Array.isArray(libRef.comments)
                ? libRef.comments
                : [];
        return {
          ...base,
          photo: photoRemoved ? null : (photoOverride && photoOverride.photo) || base.photo || null,
          exif: photoRemoved ? null : (photoOverride && photoOverride.exif) || base.exif || null,
          comments: [...baseComments, ...(state.userPoiComments[poi.id] || [])]
        };
      });

    const mergedComments = [...extraComments, ...(raw.comments || [])];
    const healthOverride = state.userRouteHealth[raw.id] || null;
    const demEntry = state.routeDemCache && state.routeDemCache[raw.id];
    let trackToAnalyze = raw.track;
    if (demEntry && Array.isArray(demEntry.elevations) && demEntry.elevations.length === raw.track.length) {
      trackToAnalyze = raw.track.map((pt, i) => ({
        ...pt,
        ele: Number.isFinite(Number(demEntry.elevations[i])) ? Number(demEntry.elevations[i]) : pt.ele
      }));
    }
    if (healthOverride && Array.isArray(healthOverride.hrSeries) && healthOverride.hrSeries.length === trackToAnalyze.length) {
      trackToAnalyze = trackToAnalyze.map((pt, i) => ({
        ...pt,
        ...(Number.isFinite(healthOverride.hrSeries[i]) ? { hr: healthOverride.hrSeries[i] } : {})
      }));
    }

    const effectiveActivity =
      (state.routeActivityOverrides && state.routeActivityOverrides[raw.id]) ||
      (raw.activity === 'bici' || raw.activity === 'correr' || raw.activity === 'otros' ? raw.activity : 'senderismo');
    const analyzed = window.GPXEngine.analyzeTrack(trackToAnalyze, effectiveActivity);
    const mergedHealth =
      window.HealthEngine && window.HealthEngine.computeHealthStats
        ? window.HealthEngine.computeHealthStats(trackToAnalyze, healthOverride || raw.health || null, state.userProfile)
        : healthOverride || raw.health || null;

    const rMeta = (window.GeoDataRouteMeta && window.GeoDataRouteMeta[raw.id]) || {};
    const resolvedPlace =
      state.routePlaceOverrides && state.routePlaceOverrides[raw.id] !== undefined
        ? state.routePlaceOverrides[raw.id]
        : raw.placeInfo !== undefined
          ? raw.placeInfo
          : rMeta.placeInfo || raw.zone || '';
    const resolvedThumb =
      (state.routeThumbOverrides && state.routeThumbOverrides[raw.id]) ||
      raw.mapThumb ||
      rMeta.thumb ||
      '';
    const resolvedName =
      state.routeNameOverrides && typeof state.routeNameOverrides[raw.id] === 'string' && state.routeNameOverrides[raw.id].trim()
        ? state.routeNameOverrides[raw.id].trim()
        : raw.name;

    return {
      ...raw,
      name: resolvedName,
      activity: effectiveActivity,
      placeInfo: resolvedPlace,
      mapThumb: resolvedThumb,
      isChronology: Boolean(raw.isChronology),
      chronologyDate: raw.chronologyDate || '',
      isShortTour: Boolean(raw.isShortTour),
      demFetched: Boolean(raw.demFetched || demEntry),
      createdAt: getRouteSystemCreatedAtMs(raw),
      updatedAt: getRouteSystemUpdatedAtMs(raw),
      track: trackToAnalyze,
      pois: mergedPois,
      comments: mergedComments,
      health: mergedHealth,
      analyzed
    };
  }

  function thumbLatLonToWorldPx(lat, lon, z) {
    const latC = Math.max(-85.05112878, Math.min(85.05112878, lat));
    const scale = 256 * Math.pow(2, z);
    const x = ((lon + 180) / 360) * scale;
    const sinLat = Math.sin((latC * Math.PI) / 180);
    const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
    return [x, y];
  }

  async function loadThumbTileImage(z, tx, ty) {
    const maxT = Math.pow(2, z);
    if (ty < 0 || ty >= maxT) return null;
    const txW = ((tx % maxT) + maxT) % maxT;

    if (window.OfflineTilesEngine && typeof window.OfflineTilesEngine.getTileBlob === 'function') {
      try {
        const blob = await window.OfflineTilesEngine.getTileBlob('osm', z, txW, ty);
        if (blob) {
          const url = URL.createObjectURL(blob);
          const im = await new Promise((res) => {
            const img = new Image();
            img.onload = () => res(img);
            img.onerror = () => res(null);
            img.src = url;
          });
          URL.revokeObjectURL(url);
          if (im) return im;
        }
      } catch (_) {}
    }

    const candidates = [
      `https://tile.openstreetmap.de/${z}/${txW}/${ty}.png`,
      `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${ty}/${txW}`
    ];
    for (const srcUrl of candidates) {
      const im = await new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        const timer = setTimeout(() => resolve(null), 3500);
        img.onload = () => {
          clearTimeout(timer);
          resolve(img);
        };
        img.onerror = () => {
          clearTimeout(timer);
          resolve(null);
        };
        img.src = srcUrl;
      });
      if (im) return im;
    }
    return null;
  }

  async function generateRouteMapThumbnailDataUrl(track) {
    if (!Array.isArray(track) || track.length === 0) return '';
    const W = 168;
    const H = 120;
    const padX = 14;
    const padY = 12;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const pts = (window.GPXEngine && window.GPXEngine.analyzeTrack(track, 'senderismo').points) || track;
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    for (const p of pts) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
    }

    let z = pts.length < 2 ? 14 : 8;
    let cx = 0;
    let cy = 0;
    if (pts.length >= 2) {
      const availW = W - 2 * padX;
      const availH = H - 2 * padY;
      for (let cand = 15; cand >= 8; cand--) {
        const [x0, y0] = thumbLatLonToWorldPx(maxLat, minLon, cand);
        const [x1, y1] = thumbLatLonToWorldPx(minLat, maxLon, cand);
        if (x1 - x0 <= availW && y1 - y0 <= availH) {
          z = cand;
          cx = (x0 + x1) / 2;
          cy = (y0 + y1) / 2;
          break;
        }
      }
      if (!cx && !cy) {
        const [x0, y0] = thumbLatLonToWorldPx(maxLat, minLon, z);
        const [x1, y1] = thumbLatLonToWorldPx(minLat, maxLon, z);
        cx = (x0 + x1) / 2;
        cy = (y0 + y1) / 2;
      }
    } else {
      [cx, cy] = thumbLatLonToWorldPx(pts[0].lat, pts[0].lon, z);
    }

    const topLeftX = cx - W / 2;
    const topLeftY = cy - H / 2;

    // Fallback subtle map grid background
    ctx.fillStyle = '#e8efe9';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#d6e0d9';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < W; gx += 24) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
    }
    for (let gy = 0; gy < H; gy += 24) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
    }

    const txMin = Math.floor(topLeftX / 256);
    const txMax = Math.floor((topLeftX + W - 1) / 256);
    const tyMin = Math.floor(topLeftY / 256);
    const tyMax = Math.floor((topLeftY + H - 1) / 256);
    const tileJobs = [];
    for (let tx = txMin; tx <= txMax; tx++) {
      for (let ty = tyMin; ty <= tyMax; ty++) {
        tileJobs.push(
          loadThumbTileImage(z, tx, ty).then((img) => ({ img, tx, ty }))
        );
      }
    }
    try {
      const tiles = await Promise.all(tileJobs);
      for (const t of tiles) {
        if (t.img) {
          ctx.drawImage(t.img, Math.round(t.tx * 256 - topLeftX), Math.round(t.ty * 256 - topLeftY));
        }
      }
    } catch (_) {}

    // Light wash for clear slope contrast
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(0, 0, W, H);

    const screenPts = [];
    for (const p of pts) {
      const [wx, wy] = thumbLatLonToWorldPx(p.lat, p.lon, z);
      const sx = wx - topLeftX;
      const sy = wy - topLeftY;
      const prev = screenPts[screenPts.length - 1];
      if (!prev || Math.abs(sx - prev.x) + Math.abs(sy - prev.y) >= 0.75) {
        screenPts.push({ x: sx, y: sy, grade: p.grade || 0 });
      }
    }

    if (screenPts.length >= 2) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(screenPts[0].x, screenPts[0].y);
      for (let i = 1; i < screenPts.length; i++) ctx.lineTo(screenPts[i].x, screenPts[i].y);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 4.2;
      ctx.stroke();

      ctx.lineWidth = 2.8;
      for (let i = 0; i < screenPts.length - 1; i++) {
        const a = screenPts[i];
        const b = screenPts[i + 1];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = getGradeColor((a.grade + b.grade) / 2);
        ctx.stroke();
      }

      const end = screenPts[screenPts.length - 1];
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(end.x, end.y, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      const start = screenPts[0];
      ctx.fillStyle = '#16a34a';
      ctx.beginPath(); ctx.arc(start.x, start.y, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (screenPts.length === 1) {
      const p0 = screenPts[0];
      ctx.fillStyle = '#16a34a';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(p0.x, p0.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    try {
      return canvas.toDataURL('image/jpeg', 0.76);
    } catch (_) {
      return '';
    }
  }

  async function ensureUserRouteThumbAndPlace(rawRoute, { forceThumb = false } = {}) {
    if (!rawRoute || !Array.isArray(rawRoute.track) || rawRoute.track.length === 0) return;
    let changed = false;
    if (!rawRoute.placeInfo && !rawRoute.isChronology) {
      const midPt = rawRoute.track[Math.floor(rawRoute.track.length / 2)] || rawRoute.track[0];
      let placeTxt = '';
      if (midPt && typeof reverseGeocodeViaNativeOrWeb === 'function') {
        try {
          placeTxt = await reverseGeocodeViaNativeOrWeb(midPt.lat, midPt.lon);
        } catch (_) {}
      }
      if (!placeTxt && midPt && typeof guessZoneLabelForCoords === 'function') {
        placeTxt = guessZoneLabelForCoords(midPt.lat, midPt.lon);
      }
      if (placeTxt) {
        rawRoute.placeInfo = placeTxt;
        changed = true;
      }
    }
    if (forceThumb || !rawRoute.mapThumb) {
      const dataUrl = await generateRouteMapThumbnailDataUrl(rawRoute.track);
      if (dataUrl) {
        rawRoute.mapThumb = dataUrl;
        changed = true;
      }
    }
    if (changed) {
      savePersistedState();
      renderRoutesList();
      if (state.activeRouteId === rawRoute.id) {
        const cur = getActiveRoute();
        if (cur) renderRouteDetail(cur);
      }
    }
  }

  function saveRoutePlaceInfo(routeId, newValue) {
    if (!routeId) return;
    const clean = String(newValue || '').trim().slice(0, 140);
    const rawUser = state.userRoutes.find((r) => r.id === routeId);
    if (rawUser) {
      rawUser.placeInfo = clean;
    }
    if (!state.routePlaceOverrides) state.routePlaceOverrides = {};
    state.routePlaceOverrides[routeId] = clean;
    markRouteModified(routeId);
    savePersistedState();
    renderRoutesList();
    toast('📍 Población / paraje actualizado.', 1600);
  }

  function saveExecutionPlaceInfo(routeId, execId, newValue) {
    if (!routeId || !execId) return;
    const list = state.routeExecutionsByRoute[routeId];
    const ex = Array.isArray(list) ? list.find((x) => x.id === execId) : null;
    if (!ex) return;
    ex.placeInfo = String(newValue || '').trim().slice(0, 140);
    savePersistedState();
    if (state.activeTab === 'activities') renderActivitiesTab();
    toast('📍 Población / paraje actualizado.', 1600);
  }

  async function ensureExecutionThumb(execRecord, routeId, { forceThumb = false } = {}) {
    if (!execRecord || !Array.isArray(execRecord.track) || execRecord.track.length < 2) return;
    let changed = false;
    if (!execRecord.placeInfo) {
      const midPt = execRecord.track[Math.floor(execRecord.track.length / 2)] || execRecord.track[0];
      let placeTxt = '';
      if (midPt && typeof reverseGeocodeViaNativeOrWeb === 'function') {
        try {
          placeTxt = await reverseGeocodeViaNativeOrWeb(midPt.lat, midPt.lon);
        } catch (_) {}
      }
      if (!placeTxt && midPt && typeof guessZoneLabelForCoords === 'function') {
        placeTxt = guessZoneLabelForCoords(midPt.lat, midPt.lon);
      }
      if (placeTxt) {
        execRecord.placeInfo = placeTxt;
        changed = true;
      }
    }
    if (forceThumb || !execRecord.mapThumb) {
      const dataUrl = await generateRouteMapThumbnailDataUrl(execRecord.track);
      if (dataUrl) {
        execRecord.mapThumb = dataUrl;
        changed = true;
      }
    }
    if (changed) {
      savePersistedState();
      if (state.activeTab === 'activities') renderActivitiesTab();
      if (state.activeRouteId === routeId && state.activeExecutionId === execRecord.id) {
        const cur = getActiveRoute();
        if (cur) renderRouteDetail(cur);
      }
    }
  }

  async function backfillMissingUserRouteThumbs() {
    let generated = 0;
    for (const ur of state.userRoutes || []) {
      if (generated >= 10) break;
      if (!ur || !Array.isArray(ur.track) || ur.track.length < 2) continue;
      if (!ur.mapThumb || (!ur.placeInfo && !ur.isChronology)) {
        generated++;
        await ensureUserRouteThumbAndPlace(ur);
        await new Promise((res) => setTimeout(res, 120));
      }
    }
    let exGen = 0;
    for (const [rid, list] of Object.entries(state.routeExecutionsByRoute || {})) {
      if (exGen >= 10) break;
      if (!Array.isArray(list)) continue;
      for (const ex of list) {
        if (exGen >= 10) break;
        if (!ex || !Array.isArray(ex.track) || ex.track.length < 2) continue;
        if (!ex.mapThumb) {
          exGen++;
          await ensureExecutionThumb(ex, rid);
          await new Promise((res) => setTimeout(res, 120));
        }
      }
    }
  }

  function getActiveRoute() {
    return getRouteById(state.activeRouteId);
  }

  function getActiveRouteColor(route) {
    if (route && route.id && state.routeColorsByRoute && state.routeColorsByRoute[route.id]) {
      return state.routeColorsByRoute[route.id];
    }
    return (state.mapSettings && state.mapSettings.defaultActiveRouteColor) || '#dc2626';
  }

  function routeNeedsDem(route) {
    if (!route || !Array.isArray(route.track) || route.track.length < 2) return false;
    if (route.demFetched || (state.routeDemCache && state.routeDemCache[route.id])) return false;
    let minE = Infinity;
    let maxE = -Infinity;
    let validCount = 0;
    for (let i = 0; i < route.track.length; i++) {
      const e = Number(route.track[i].ele);
      if (Number.isFinite(e)) {
        validCount++;
        if (e < minE) minE = e;
        if (e > maxE) maxE = e;
      }
    }
    if (validCount < Math.ceil(route.track.length * 0.5)) return true;
    // Flat/constant placeholder altitude (e.g. 0 m or 15 m on hand-drawn / flat GPX routes)
    if (maxE - minE < 0.8) return true;
    return false;
  }

  async function ensureActiveRouteDem(route, force = false) {
    if (!route || !route.id || !Array.isArray(route.track) || route.track.length < 2) return false;
    if (!window.GeoServices || !window.GeoServices.enrichTrackElevation) return false;
    if (!force && !routeNeedsDem(route)) return false;
    if (state.demInFlightIds.has(route.id)) return false;

    state.demInFlightIds.add(route.id);
    const badge = $('detailDemStatus');
    if (badge) badge.textContent = '⏳ Descargando altitud DEM...';

    try {
      const enriched = await window.GeoServices.enrichTrackElevation(route.track);
      if (!Array.isArray(enriched) || enriched.length !== route.track.length) return false;

      const elevations = enriched.map((p) => Number((Number(p.ele) || 0).toFixed(1)));
      // Persist directly on user route if user-owned, and always cache in routeDemCache
      const rawUser = state.userRoutes.find((r) => r.id === route.id);
      if (rawUser && Array.isArray(rawUser.track) && rawUser.track.length === elevations.length) {
        rawUser.track = rawUser.track.map((p, i) => ({ ...p, ele: elevations[i] }));
        rawUser.demFetched = true;
      }
      state.routeDemCache[route.id] = {
        elevations,
        fetchedAt: Date.now()
      };
      // Keep DEM cache compact (max 40 cached routes in localStorage)
      const cacheKeys = Object.keys(state.routeDemCache);
      if (cacheKeys.length > 40) {
        cacheKeys
          .sort((a, b) => (state.routeDemCache[a].fetchedAt || 0) - (state.routeDemCache[b].fetchedAt || 0))
          .slice(0, cacheKeys.length - 40)
          .forEach((k) => delete state.routeDemCache[k]);
      }

      savePersistedState();
      if (rawUser) {
        ensureUserRouteThumbAndPlace(rawUser, { forceThumb: true });
      }

      if (state.activeRouteId === route.id && !(state.editor && state.editor.active)) {
        const refreshed = getActiveRoute();
        if (refreshed) {
          renderRouteOnMap(refreshed, false);
          renderTelemetryBar(refreshed, null);
          if (chart && !state.activeExecutionId) {
            chart.setData(refreshed.analyzed, refreshed.pois, state.follow.progress ? state.follow.progress.index : null);
          }
          renderRouteDetail(refreshed);
          toast(`🏔 Altitudes DEM descargadas para «${refreshed.name}» (+${refreshed.analyzed.stats.ascentM} m).`, 2800);
        }
      }
      return true;
    } catch (err) {
      if (force) toast('No se pudo descargar el mapa de altitud DEM (¿sin conexión?).');
      return false;
    } finally {
      state.demInFlightIds.delete(route.id);
    }
  }

  async function ensureExecutionDem(route, exec, force = false) {
    if (!route || !exec || !exec.id || !Array.isArray(exec.track) || exec.track.length < 2) return false;
    if (!window.GeoServices || !window.GeoServices.enrichTrackElevation) return false;
    if (!force && exec.demFetched) return false;
    const key = `exec:${exec.id}`;
    if (state.demInFlightIds.has(key)) return false;

    state.demInFlightIds.add(key);
    const badge = $('detailDemStatus');
    if (badge) badge.textContent = '⏳ Descargando altitud DEM...';

    try {
      const enriched = await window.GeoServices.enrichTrackElevation(exec.track);
      if (!Array.isArray(enriched) || enriched.length !== exec.track.length) return false;

      exec.track = exec.track.map((p, i) => ({
        ...p,
        ele: Number((Number(enriched[i].ele) || 0).toFixed(1))
      }));
      exec.demFetched = true;
      const analyzed = window.GPXEngine.analyzeTrack(exec.track, exec.activity || route.activity || 'senderismo');
      exec.stats = {
        ...(exec.stats || {}),
        ascentM: analyzed.stats.ascentM,
        descentM: analyzed.stats.descentM,
        minEle: analyzed.stats.minEle,
        maxEle: analyzed.stats.maxEle
      };
      savePersistedState();
      ensureExecutionThumb(exec, route.id, { forceThumb: true });
      if (state.activeRouteId === route.id && state.activeExecutionId === exec.id) {
        refreshActiveExecutionViews(route, exec);
        toast(`🏔 Altitudes DEM descargadas para «${exec.name || 'Recorrido'}» (+${analyzed.stats.ascentM} m).`, 2800);
      }
      return true;
    } catch (err) {
      if (force) toast('No se pudo descargar el mapa de altitud DEM (¿sin conexión?).');
      return false;
    } finally {
      state.demInFlightIds.delete(key);
    }
  }

  function buildGoogleMapsDirectionsUrl(origin, destination, waypoints = [], travelmode = 'walking') {
    if (!origin || !destination) return '';
    const fmt = (p) => `${Number(p.lat).toFixed(6)},${Number(p.lon).toFixed(6)}`;
    const validWps = (waypoints || []).filter((p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)));
    // Google Maps Directions URL reliably accepts up to 9 intermediate waypoints on mobile & desktop
    let capped = validWps;
    if (validWps.length > 9) {
      capped = [];
      for (let i = 0; i < 9; i++) {
        const idx = Math.round((i * (validWps.length - 1)) / 8);
        capped.push(validWps[idx]);
      }
    }
    const params = new URLSearchParams({
      api: '1',
      origin: fmt(origin),
      destination: fmt(destination),
      travelmode: travelmode === 'bicycling' ? 'bicycling' : 'walking'
    });
    if (capped.length > 0) {
      params.set('waypoints', capped.map(fmt).join('|'));
    }
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }

  function buildGoogleMapsUrlForRoute(route) {
    if (!route) return '';
    const mode = route.activity === 'bici' ? 'bicycling' : 'walking';
    const pois = (route.pois || []).filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)));
    const track = (route.track || []).filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)));

    // Prefer ordered POIs when the route was built as a sightseeing tour or has multiple waypoints
    if (pois.length >= 2 && (String(route.id || '').startsWith('tour-') || pois.length >= 3)) {
      const origin = pois[0];
      const destination = route.circular ? origin : pois[pois.length - 1];
      const waypoints = route.circular ? pois.slice(1) : pois.slice(1, -1);
      return buildGoogleMapsDirectionsUrl(origin, destination, waypoints, mode);
    }

    if (track.length >= 2) {
      const origin = track[0];
      const destination = track[track.length - 1];
      // Include POIs or up to 3 intermediate track checkpoints for circular routes
      let waypoints = pois.slice(0, 9);
      if (waypoints.length === 0 && route.circular && track.length >= 6) {
        waypoints = [
          track[Math.floor(track.length * 0.25)],
          track[Math.floor(track.length * 0.5)],
          track[Math.floor(track.length * 0.75)]
        ];
      }
      return buildGoogleMapsDirectionsUrl(origin, destination, waypoints, mode);
    }
    return '';
  }

  /* ========================================================================
     Map Initialization & Overlays
     ======================================================================== */

  function initMap() {
    map = L.map('map', {
      center: [36.815, -6.345],
      zoom: 12,
      zoomControl: false
    });

    const makeLayer = (key, url, opts) => {
      if (window.OfflineTilesEngine && window.OfflineTilesEngine.createOfflineAwareLayer) {
        return window.OfflineTilesEngine.createOfflineAwareLayer(L, key, opts);
      }
      return L.tileLayer(url, opts);
    };

    tileLayers = {
      osm: makeLayer('osm', 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      }),
      topo: makeLayer('topo', 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
        attribution: '&copy; OpenTopoMap (CC-BY-SA)'
      }),
      sat: makeLayer('sat', 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 18,
        attribution: 'Tiles &copy; Esri'
      })
    };

    tileLayers.osm.addTo(map);

    multiRouteLayerGroup = L.layerGroup().addTo(map);
    routeLayerGroup = L.layerGroup().addTo(map);
    poiLayerGroup = L.layerGroup().addTo(map);
    liveLayerGroup = L.layerGroup().addTo(map);
    unifiedPoiLayerGroup = L.layerGroup().addTo(map);
    photoGalleryLayerGroup = L.layerGroup().addTo(map);
    chronologyLayerGroup = L.layerGroup().addTo(map);
    map.on('dragstart', () => { isUserDraggingMap = true; lastUserMapDragAt = Date.now(); });
    map.on('dragend', () => { isUserDraggingMap = false; lastUserMapDragAt = Date.now(); });
    map.on('popupopen', () => { syncUprightPopups(); });
    map.on('zoomend moveend', () => {
      updateCompassHeadingLine();
      syncUprightPopups();
      updateTourStartIndicator();
      if (state.photoGalleryVisible) renderPhotoGalleryOnMap();
      if (state.activeTab === 'pois' && state.poiUi && state.poiUi.onlyVisible) renderPoisTab();
    });
    if (L.Popup && L.Popup.prototype && !L.Popup.prototype._geodataUprightPatched) {
      const origPopupUpdate = L.Popup.prototype._updatePosition;
      L.Popup.prototype._updatePosition = function () {
        origPopupUpdate.apply(this, arguments);
        if (this._container) applyUprightTransformToOverlayEl(this._container);
      };
      L.Popup.prototype._geodataUprightPatched = true;
    }
    if (L.Tooltip && L.Tooltip.prototype && !L.Tooltip.prototype._geodataUprightPatched) {
      const origTooltipUpdate = L.Tooltip.prototype._updatePosition;
      L.Tooltip.prototype._updatePosition = function () {
        origTooltipUpdate.apply(this, arguments);
        if (this._container) applyUprightTransformToOverlayEl(this._container);
      };
      L.Tooltip.prototype._geodataUprightPatched = true;
    }
    if (map.dragging && map.dragging._draggable) {
      const drag = map.dragging._draggable;
      drag.on('predrag', () => {
        const deg = getEffectiveMapRotationDeg();
        if (!deg || !drag._startPos || !drag._newPos) return;
        const sx = (drag._parentScale && drag._parentScale.x) || 1;
        const sy = (drag._parentScale && drag._parentScale.y) || 1;
        const dx = (drag._newPos.x - drag._startPos.x) * sx;
        const dy = (drag._newPos.y - drag._startPos.y) * sy;
        const rad = (deg * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        drag._newPos.x = drag._startPos.x + (dx * cos - dy * sin);
        drag._newPos.y = drag._startPos.y + (dx * sin + dy * cos);
      });
    }

    // Two-finger manual map rotation (isolated from pinch-zoom/drag; stays rotated until user presses Norte)
    const mapEl = $('map');
    if (mapEl) {
      let rotStartAngle = null;
      let rotPrevAngle = null;
      let rotAccumDelta = 0;
      let rotStartDist = null;
      let rotBaseDeg = 0;
      let rotMode = null; // null | 'rotate' | 'zoom'
      let disabledForRot = false;
      const touchAngleDeg = (t0, t1) => (Math.atan2(t1.clientY - t0.clientY, t1.clientX - t0.clientX) * 180) / Math.PI;
      const touchDistPx = (t0, t1) => Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const setRotatorTransitionEnabled = (enabled) => {
        const rotator = $('mapRotator');
        const needle = $('compassNeedleSvg');
        if (rotator) rotator.style.transition = enabled ? '' : 'none';
        if (needle) needle.style.transition = enabled ? '' : 'none';
      };
      const endRotGesture = () => {
        const wasRotating = rotMode === 'rotate';
        setRotatorTransitionEnabled(true);
        if (disabledForRot && map) {
          if (map.touchZoom) map.touchZoom.enable();
          if (map.dragging && !(state.editor && state.editor.active && state.editor.tool === 'slide')) {
            map.dragging.enable();
          }
          disabledForRot = false;
        }
        rotStartAngle = null;
        rotPrevAngle = null;
        rotAccumDelta = 0;
        rotStartDist = null;
        rotMode = null;
        isMapRotGestureActive = false;
        if (wasRotating) scheduleUprightPopups(80);
      };
      mapEl.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches.length === 2) {
          rotStartAngle = touchAngleDeg(e.touches[0], e.touches[1]);
          rotPrevAngle = rotStartAngle;
          rotAccumDelta = 0;
          rotStartDist = touchDistPx(e.touches[0], e.touches[1]);
          rotBaseDeg = getEffectiveMapRotationDeg();
          rotMode = null;
        } else {
          endRotGesture();
        }
      }, { passive: true, capture: true });
      mapEl.addEventListener('touchmove', (e) => {
        if (rotStartAngle === null || !e.touches || e.touches.length !== 2) return;
        const curAngle = touchAngleDeg(e.touches[0], e.touches[1]);
        const curDist = touchDistPx(e.touches[0], e.touches[1]);
        let step = curAngle - (rotPrevAngle !== null ? rotPrevAngle : rotStartAngle);
        while (step > 180) step -= 360;
        while (step < -180) step += 360;
        rotPrevAngle = curAngle;
        rotAccumDelta += step;
        const distDelta = Math.abs(curDist - (rotStartDist || curDist));

        if (!rotMode) {
          if (Math.abs(rotAccumDelta) >= 9 && distDelta < 34) {
            rotMode = 'rotate';
            rotAccumDelta = 0;
            rotBaseDeg = getEffectiveMapRotationDeg();
            isMapRotGestureActive = true;
            setRotatorTransitionEnabled(false);
            if (uprightPopupTimer) {
              clearTimeout(uprightPopupTimer);
              uprightPopupTimer = null;
            }
            if (map) {
              if (map.touchZoom && map.touchZoom.enabled()) map.touchZoom.disable();
              if (map.dragging && map.dragging.enabled()) map.dragging.disable();
              disabledForRot = true;
            }
            return;
          } else if (distDelta >= 34) {
            rotMode = 'zoom';
            return;
          } else {
            return;
          }
        }
        if (rotMode !== 'rotate') return;
        e.preventDefault();
        e.stopPropagation();
        const nextDeg = ((rotBaseDeg - rotAccumDelta) % 360 + 360) % 360;
        applyManualMapRotation(nextDeg);
      }, { passive: false, capture: true });
      mapEl.addEventListener('touchend', (e) => {
        if (!e.touches || e.touches.length < 2) endRotGesture();
      }, { passive: true, capture: true });
      mapEl.addEventListener('touchcancel', endRotGesture, { passive: true, capture: true });
    }
    overlayLayerGroup = L.layerGroup().addTo(map);
    publicRoutesLayerGroup = L.layerGroup().addTo(map);
    tourCandidateLayerGroup = L.layerGroup().addTo(map);
    executionLayerGroup = L.layerGroup().addTo(map);
    editorLayerGroup = L.layerGroup().addTo(map);

    map.on('click', (e) => {
      const origTarget = e && e.originalEvent && e.originalEvent.target;
      if (
        origTarget &&
        origTarget.closest &&
        origTarget.closest(
          '.leaflet-popup, .leaflet-control, .route-editor-bar, .gis-layers-panel, .gis-editor-bar, .map-floating-top, .map-floating-left, .map-floating-right, .map-route-info-card, .public-map-bar, .map-pick-banner, .map-hud, button, a, input'
        )
      ) {
        return;
      }
      if (window.GisLayersEngine && window.GisLayersEngine.isModeActive()) {
        window.GisLayersEngine.handleMapClick(e.latlng.lat, e.latlng.lng);
        return;
      }
      if (state.mapPickMode) {
        handleMapCoordinatePick(e.latlng.lat, e.latlng.lng);
        return;
      }
      if (state.editor.active) {
        handleEditorMapClick(e.latlng.lat, e.latlng.lng);
        return;
      }
      hideMapRouteInfoCard();
    });

    if ($('routeEditorToolbar') && window.L && L.DomEvent) {
      L.DomEvent.disableClickPropagation($('routeEditorToolbar'));
      L.DomEvent.disableScrollPropagation($('routeEditorToolbar'));
    }

    // Single-finger slide drawing in editor 'slide' tool (2+ fingers ALWAYS pan & pinch-zoom natively!)
    const mapContainer = map.getContainer();
    mapContainer.addEventListener(
      'touchmove',
      (ev) => {
        if (!state.editor.active || state.editor.tool !== 'slide' || state.mapPickMode) return;
        if (ev.touches && ev.touches.length === 1) {
          ev.preventDefault();
        }
      },
      { passive: false }
    );
    mapContainer.addEventListener('pointerdown', (ev) => {
      if (!state.editor.active || state.editor.tool !== 'slide' || state.mapPickMode) return;
      if (
        ev.target &&
        ev.target.closest &&
        ev.target.closest('.leaflet-popup, .leaflet-marker-icon, .leaflet-control, .route-editor-bar, .map-floating-top, .map-floating-left, .map-floating-right, button, a, input')
      ) {
        return;
      }
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      state.editor.activePointers.add(ev.pointerId);
      if (state.editor.activePointers.size >= 2) {
        // Multi-touch detected: abort slide draw and let Leaflet pan/pinch-zoom cleanly
        state.editor.isSliding = false;
        try {
          if (state.editor.slidePointerId != null) mapContainer.releasePointerCapture(state.editor.slidePointerId);
        } catch (_) {}
        state.editor.slidePointerId = null;
        if (map && !map.dragging.enabled()) map.dragging.enable();
        return;
      }
      ev.preventDefault();
      const ll = map.mouseEventToLatLng(ev);
      if (!ll) return;
      state.editor.isSliding = true;
      state.editor.slidePointerId = ev.pointerId;
      try {
        mapContainer.setPointerCapture(ev.pointerId);
      } catch (_) {}
      pushEditorUndo();
      appendEditorSlidePoint(ll.lat, ll.lng, true);
    });
    mapContainer.addEventListener('pointermove', (ev) => {
      if (!state.editor.active || state.editor.tool !== 'slide' || !state.editor.isSliding) return;
      if (state.editor.activePointers.size >= 2) {
        state.editor.isSliding = false;
        if (map && !map.dragging.enabled()) map.dragging.enable();
        return;
      }
      if (state.editor.slidePointerId != null && ev.pointerId !== state.editor.slidePointerId) return;
      ev.preventDefault();
      const ll = map.mouseEventToLatLng(ev);
      if (!ll) return;
      appendEditorSlidePoint(ll.lat, ll.lng, false);
    });
    const endSlideDraw = (ev) => {
      if (ev && ev.pointerId != null) {
        state.editor.activePointers.delete(ev.pointerId);
        try {
          if (state.editor.slidePointerId === ev.pointerId) {
            mapContainer.releasePointerCapture(ev.pointerId);
          }
        } catch (_) {}
      } else {
        state.editor.activePointers.clear();
      }
      if (state.editor.activePointers.size === 0) {
        state.editor.slidePointerId = null;
        if (state.editor.isSliding) {
          state.editor.isSliding = false;
          renderEditorLayer();
          renderRouteDetail(getEditorWorkingRoute());
        }
        if (state.editor.active && state.editor.tool === 'slide' && map && map.dragging.enabled()) {
          map.dragging.disable();
        }
      }
    };
    window.addEventListener('pointerup', endSlideDraw);
    window.addEventListener('pointercancel', endSlideDraw);

    // Initialize standalone GIS Layers & Forestry engine
    if (window.GisLayersEngine && typeof window.GisLayersEngine.init === 'function') {
      window.GisLayersEngine.init({
        L,
        map,
        toast,
        onVisibilityChange: (hasGis) => {
          if (!hasGis && state.chartMode === 'gis') {
            setTelemetryMode('elevation', false);
          }
        },
        onOpenPanel: () => switchTab('gis', true),
        onCloseSidebar: () => {
          if (window.innerWidth <= 920) closeSidebarPanel();
        },
        onEditModeChange: (isEditingGis) => {
          setTelemetryDrawerHiddenForEdit(isEditingGis);
        }
      });
      const gisVisBtn = $('btnToggleGisVisibility');
      if (gisVisBtn) {
        gisVisBtn.addEventListener('click', () => {
          window.GisLayersEngine.toggleLayersVisibility();
        });
      }
    }
    const poisVisBtn = $('btnTogglePoisVisibility');
    if (poisVisBtn) {
      poisVisBtn.addEventListener('click', () => togglePoisScreenVisibility());
      syncPoisVisibilityBtn();
    }

    initKeyboardAutoScroll();
  }

  function syncPoisVisibilityBtn() {
    const btn = $('btnTogglePoisVisibility');
    if (!btn) return;
    const vis = state.poisScreenVisible !== false;
    btn.classList.toggle('is-active', vis);
    btn.style.opacity = vis ? '' : '0.52';
    btn.setAttribute('aria-pressed', vis ? 'true' : 'false');
  }

  function togglePoisScreenVisibility(forceState = null) {
    const next = forceState !== null ? Boolean(forceState) : state.poisScreenVisible === false;
    state.poisScreenVisible = next;
    syncPoisVisibilityBtn();
    const act = getActiveRoute();
    if (!next) {
      if (poiLayerGroup) poiLayerGroup.clearLayers();
      if (unifiedPoiLayerGroup) unifiedPoiLayerGroup.clearLayers();
      if (tourCandidateLayerGroup) tourCandidateLayerGroup.clearLayers();
      if (map) map.closePopup();
    } else {
      if (act && !(state.editor && state.editor.active)) {
        renderRouteOnMap(act, false);
      }
      renderUnifiedPoisOnMap();
      renderTourCandidateMarkers(false);
    }
    renderMultiRoutesOnMap();
    if (act && state.activeExecutionId) {
      const exec = getActiveExecution(act);
      if (exec) renderExecutionOnMap(act, exec, false);
    }
    if (state.editor && state.editor.active) renderEditorLayer();
    if (state.record && state.record.active) rebuildRecordingPoiMarkers();
    if (state.chronology && state.chronology.selectedDate && chronologyLayerGroup && chronologyLayerGroup.getLayers().length > 0) {
      renderChronologyDayOnMap(state.chronology.selectedDate, false);
    }
    toast(next ? '📍 Puntos de interés visibles en pantalla.' : '🙈 Todos los puntos ocultos en pantalla (tu selección en POI no cambia).', 1800);
  }

  function setTelemetryDrawerHiddenForEdit(hidden) {
    const drawer = $('telemetryDrawer');
    if (drawer) {
      drawer.style.display = hidden ? 'none' : '';
    }
    setTimeout(() => {
      if (map) map.invalidateSize();
      if (!hidden && chart && state.chartMode !== 'live' && state.chartMode !== 'gis') chart.render();
    }, 80);
  }

  // Auto-scroll focused inputs above mobile on-screen keyboard everywhere (sidebar, panels & modals)
  function initKeyboardAutoScroll() {
    let activeInput = null;
    let paddedContainer = null;
    let liftedModal = null;

    const findScrollParent = (el) => {
      let cur = el && el.parentElement;
      while (cur && cur !== document.body) {
        const st = window.getComputedStyle(cur);
        if (st.overflowY === 'auto' || st.overflowY === 'scroll') {
          return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    };

    const ensureVisible = (el) => {
      if (!el || !document.body.contains(el)) return;
      const modalBackdrop = el.closest ? el.closest('.modal-backdrop.open') : null;
      if (liftedModal && liftedModal !== modalBackdrop) {
        liftedModal.classList.remove('kb-open');
        liftedModal = null;
      }
      if (modalBackdrop) {
        modalBackdrop.classList.add('kb-open');
        liftedModal = modalBackdrop;
      }

      const scroller = findScrollParent(el);
      if (scroller && scroller !== paddedContainer) {
        if (paddedContainer) paddedContainer.style.paddingBottom = '';
        paddedContainer = scroller;
      }
      const vv = window.visualViewport;
      const visH = vv ? vv.height : window.innerHeight;
      const kbH = vv ? Math.max(0, window.innerHeight - vv.height) : 0;
      if (paddedContainer && paddedContainer !== modalBackdrop) {
        paddedContainer.style.paddingBottom = `${Math.round(Math.max(kbH + 64, window.innerHeight * 0.42))}px`;
      }

      // Compute exact visible target position so the focused input sits cleanly above the keyboard
      const rect = el.getBoundingClientRect();
      const safeBottom = visH - 28;
      if (scroller && (rect.bottom > safeBottom || rect.top < 48)) {
        const desiredTop = Math.max(56, Math.round(visH * 0.28));
        scroller.scrollTo({
          top: Math.max(0, scroller.scrollTop + (rect.top - desiredTop)),
          behavior: 'smooth'
        });
      } else {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        } catch (_) {
          try { el.scrollIntoView(false); } catch (__) {}
        }
      }
    };

    document.addEventListener('focusin', (e) => {
      const t = e.target;
      if (!t || !t.matches || !t.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"]), textarea, select')) {
        return;
      }
      activeInput = t;
      setTimeout(() => ensureVisible(t), 100);
      setTimeout(() => ensureVisible(t), 320);
      setTimeout(() => ensureVisible(t), 550);
    });

    document.addEventListener('focusout', () => {
      setTimeout(() => {
        const ae = document.activeElement;
        if (!ae || !ae.matches || !ae.matches('input, textarea, select')) {
          activeInput = null;
          if (paddedContainer) {
            paddedContainer.style.paddingBottom = '';
            paddedContainer = null;
          }
          if (liftedModal) {
            liftedModal.classList.remove('kb-open');
            liftedModal = null;
          }
        }
      }, 180);
    });

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => {
        if (activeInput) setTimeout(() => ensureVisible(activeInput), 60);
      });
    }
  }

  // Commit new coordinates after confirming a long-press drag of a POI marker
  function commitMovedPoiCoordinates(poiInfo, newLat, newLon) {
    const lat = Number(newLat.toFixed(6));
    const lon = Number(newLon.toFixed(6));
    const scope = poiInfo.scope;
    const poiId = poiInfo.poiId;

    if (scope === 'library') {
      const lp = (state.libraryPois || []).find((p) => p.id === poiId);
      if (lp) {
        lp.lat = lat;
        lp.lon = lon;
        // Also update any lightweight isLibRef references in routes
        Object.keys(state.userPoisByRoute || {}).forEach((rid) => {
          (state.userPoisByRoute[rid] || []).forEach((rp) => {
            if (rp && rp.libraryPoiId === poiId && rp.isLibRef) {
              rp.lat = lat;
              rp.lon = lon;
            }
          });
        });
      }
      savePersistedState();
      renderUnifiedPoisOnMap();
      if (state.activeTab === 'pois') renderPoisTab();
      if (getActiveRoute()) refreshActiveRouteViews();
      toast(`📍 «${poiInfo.name}» movido a ${lat.toFixed(5)}, ${lon.toFixed(5)}.`);
      return;
    }

    if (scope === 'execution') {
      const route = getRouteById(poiInfo.routeId) || getActiveRoute();
      const execList = (route && state.routeExecutionsByRoute[route.id]) || [];
      const exec = execList.find((ex) => ex.id === poiInfo.execId);
      const poi = exec && Array.isArray(exec.pois) ? exec.pois.find((p) => p.id === poiId) : null;
      if (poi) {
        poi.lat = lat;
        poi.lon = lon;
        savePersistedState();
        refreshActiveExecutionViews(route, exec);
        toast(`📍 «${poiInfo.name}» movido en el recorrido.`);
      }
      return;
    }

    // scope === 'route'
    const routeId = poiInfo.routeId || state.activeRouteId;
    const extraMatch = (state.userPoisByRoute[routeId] || []).find((p) => p.id === poiId);
    if (extraMatch) { extraMatch.lat = lat; extraMatch.lon = lon; }
    const rawUserRoute = state.userRoutes.find((r) => r.id === routeId);
    const rawMatch = rawUserRoute && Array.isArray(rawUserRoute.pois) ? rawUserRoute.pois.find((p) => p.id === poiId) : null;
    if (rawMatch) { rawMatch.lat = lat; rawMatch.lon = lon; }
    state.userPoiEdits[poiId] = { ...(state.userPoiEdits[poiId] || {}), lat, lon };
    savePersistedState();
    refreshActiveRouteViews();
    if (state.activeTab === 'pois') renderPoisTab();
    renderUnifiedPoisOnMap();
    toast(`📍 «${poiInfo.name}» movido a ${lat.toFixed(5)}, ${lon.toFixed(5)}.`);
  }

  // Long-press (480ms) + drag any POI marker to reposition it with confirmation on release
  function attachLongPressDragToPoiMarker(marker, poiInfo) {
    if (!marker || !poiInfo) return;
    marker.on('add', () => {
      const el = marker.getElement();
      if (!el || el.dataset.poiDragBound === '1') return;
      el.dataset.poiDragBound = '1';

      let holdTimer = null;
      let isDragging = false;
      let startClientX = 0;
      let startClientY = 0;
      let origLatLng = null;
      let activePid = null;

      const cancelHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
      };

      const finishDrag = (ev) => {
        cancelHold();
        if (!isDragging) return;
        isDragging = false;
        window.removeEventListener('pointermove', onWinMove, { capture: true });
        window.removeEventListener('pointerup', finishDrag, { capture: true });
        window.removeEventListener('pointercancel', finishDrag, { capture: true });
        window.removeEventListener('touchmove', onTouchBlock, { capture: true });

        const pin = el.querySelector('.poi-marker-pin');
        if (pin) pin.classList.remove('poi-dragging');
        if (map && map.dragging && !(state.editor && state.editor.active && state.editor.tool === 'slide')) {
          map.dragging.enable();
        }
        const curLL = marker.getLatLng();
        const movedM = origLatLng ? window.GPXEngine.haversineMeters(origLatLng.lat, origLatLng.lng, curLL.lat, curLL.lng) : 0;
        if (movedM >= 2) {
          const ok = confirm(
            `¿Mover el punto «${poiInfo.name || 'POI'}» a las nuevas coordenadas?\n\n` +
            `Nueva posición: ${curLL.lat.toFixed(5)}, ${curLL.lng.toFixed(5)}`
          );
          if (ok) {
            commitMovedPoiCoordinates(poiInfo, curLL.lat, curLL.lng);
          } else if (origLatLng) {
            marker.setLatLng(origLatLng);
            toast('Movimiento cancelado. Punto restaurado.', 1600);
          }
        } else if (origLatLng) {
          marker.setLatLng(origLatLng);
        }
        activePid = null;
      };

      const onTouchBlock = (ev) => {
        if (isDragging) ev.preventDefault();
      };

      const onWinMove = (ev) => {
        if (activePid != null && ev.pointerId !== activePid) return;
        if (!isDragging) {
          if (Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) > 10) {
            cancelHold();
            window.removeEventListener('pointermove', onWinMove, { capture: true });
            window.removeEventListener('pointerup', finishDrag, { capture: true });
            window.removeEventListener('pointercancel', finishDrag, { capture: true });
          }
          return;
        }
        ev.preventDefault();
        if (map) {
          const ll = map.mouseEventToLatLng(ev);
          if (ll) marker.setLatLng(ll);
        }
      };

      el.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType === 'mouse' && ev.button !== 0) return;
        if (state.mapPickMode || (state.editor && state.editor.active)) return;
        if (window.GisLayersEngine && window.GisLayersEngine.isModeActive()) return;
        startClientX = ev.clientX;
        startClientY = ev.clientY;
        activePid = ev.pointerId;
        origLatLng = marker.getLatLng();

        window.addEventListener('pointermove', onWinMove, { capture: true, passive: false });
        window.addEventListener('pointerup', finishDrag, { capture: true });
        window.addEventListener('pointercancel', finishDrag, { capture: true });

        cancelHold();
        holdTimer = setTimeout(() => {
          holdTimer = null;
          isDragging = true;
          if (navigator.vibrate) try { navigator.vibrate(35); } catch (_) {}
          if (map) {
            map.closePopup();
            if (map.dragging && map.dragging.enabled()) map.dragging.disable();
          }
          const pin = el.querySelector('.poi-marker-pin');
          if (pin) pin.classList.add('poi-dragging');
          window.addEventListener('touchmove', onTouchBlock, { capture: true, passive: false });
          toast('✋ Arrastra el punto y suelta para fijar su nueva posición.', 1800);
        }, 480);
      });
    });
  }

  function handleMapCoordinatePick(lat, lon) {
    const mode = state.mapPickMode;
    if (!mode) return false;
    setMapPickMode(null);
    if (mode === 'poi') {
      openPoiModal(lat, lon);
    } else if (mode === 'ref') {
      setReferencePoint(lat, lon, `Punto mapa (${lat.toFixed(4)}, ${lon.toFixed(4)})`, false);
    } else if (mode === 'pointA') {
      setPointA(lat, lon, `Punto A (${lat.toFixed(4)}, ${lon.toFixed(4)})`);
    } else if (mode === 'pointB') {
      setPointB(lat, lon, `Punto B (${lat.toFixed(4)}, ${lon.toFixed(4)})`);
    } else if (mode === 'tourStart') {
      setTourStart(lat, lon, `Punto elegido (${lat.toFixed(4)}, ${lon.toFixed(4)})`);
      openAccordion('accSightseeingTour');
    }
    return true;
  }

  function switchMapLayer(key) {
    if (!tileLayers[key] || key === activeTileKey) return;
    map.removeLayer(tileLayers[activeTileKey]);
    tileLayers[key].addTo(map);
    activeTileKey = key;
    document.querySelectorAll('.layer-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.layer === key);
    });
    const active = getActiveRoute();
    if (active) refreshDetailOfflineBox(active);
  }

  /* ========================================================================
     Map Compass & Orientation: "Norte arriba" vs "Rumbo arriba"
     ======================================================================== */

  function formatCardinal(deg) {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
    return dirs[idx];
  }

  const gpsHeadingHistory = [];

  function recordGpsHeadingPoint(lat, lon) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const prev = gpsHeadingHistory.length ? gpsHeadingHistory[gpsHeadingHistory.length - 1] : null;
    if (prev && window.GPXEngine && window.GPXEngine.haversineMeters(prev.lat, prev.lon, lat, lon) < 2) return;
    gpsHeadingHistory.push({ lat, lon });
    if (gpsHeadingHistory.length > 6) gpsHeadingHistory.shift();
    if (gpsHeadingHistory.length >= 2) {
      const a = gpsHeadingHistory[0];
      const b = gpsHeadingHistory[gpsHeadingHistory.length - 1];
      const dM = window.GPXEngine ? window.GPXEngine.haversineMeters(a.lat, a.lon, b.lat, b.lon) : 10;
      if (dM >= 3) {
        state.compass.movementHeadingDeg = window.GPXEngine.computeBearingDeg(a.lat, a.lon, b.lat, b.lon);
      }
    }
  }

  function getMovementHeadingDeg() {
    if (Number.isFinite(state.compass.movementHeadingDeg)) return state.compass.movementHeadingDeg;
    if (state.record && Number.isFinite(state.record.lastBearing)) return state.record.lastBearing;
    if (state.follow && state.follow.upcomingTurn && Number.isFinite(state.follow.upcomingTurn.bearingDeg)) {
      return state.follow.upcomingTurn.bearingDeg;
    }
    return null;
  }

  function getEffectiveMapRotationDeg() {
    if (Number.isFinite(state.compass.manualAngleDeg)) return state.compass.manualAngleDeg;
    if (state.compass.mode === 'heading') return state.compass.headingDeg || 0;
    return 0;
  }

  let uprightPopupTimer = null;
  let isMapRotGestureActive = false;

  function applyUprightTransformToOverlayEl(el) {
    if (!el || isMapRotGestureActive) return;
    const deg = getEffectiveMapRotationDeg();
    const base = (el.style.transform || '').replace(/\s*rotate\([^)]*\)/g, '').trim();
    if (Math.abs(deg) > 0.1) {
      el.style.transformOrigin = '50% 100%';
      el.style.transform = base ? `${base} rotate(${deg.toFixed(1)}deg)` : `rotate(${deg.toFixed(1)}deg)`;
    } else if (el.style.transform && el.style.transform.includes('rotate(')) {
      el.style.transform = base;
    }
  }

  function syncUprightPopups() {
    if (isMapRotGestureActive) return;
    document.querySelectorAll('#mapRotator .leaflet-popup, #mapRotator .leaflet-tooltip').forEach(applyUprightTransformToOverlayEl);
  }

  function scheduleUprightPopups(delayMs = 240) {
    if (uprightPopupTimer) clearTimeout(uprightPopupTimer);
    uprightPopupTimer = setTimeout(() => {
      uprightPopupTimer = null;
      if (!isMapRotGestureActive) syncUprightPopups();
    }, delayMs);
  }

  let renderedMapAngleDeg = 0;

  function setMapRotatorVisualAngle(targetHeadingDeg, activeClass) {
    const targetCss = -targetHeadingDeg;
    const delta = (((targetCss - renderedMapAngleDeg) % 360) + 540) % 360 - 180;
    renderedMapAngleDeg += delta;
    const rotator = $('mapRotator');
    const needle = $('compassNeedleSvg');
    if (rotator) {
      const nextActive = Boolean(activeClass);
      const wasActive = rotator.classList.contains('heading-active');
      if (wasActive !== nextActive && map) {
        const centerBefore = map.getCenter();
        const zoomBefore = map.getZoom();
        rotator.classList.toggle('heading-active', nextActive);
        map.invalidateSize({ animate: false, pan: false });
        map.setView(centerBefore, zoomBefore, { animate: false });
      } else {
        rotator.classList.toggle('heading-active', nextActive);
      }
      rotator.style.transform = `rotate(${renderedMapAngleDeg.toFixed(1)}deg)`;
    }
    if (needle) needle.style.transform = `rotate(${renderedMapAngleDeg.toFixed(1)}deg)`;
  }

  function applyManualMapRotation(deg) {
    if (!Number.isFinite(deg)) return;
    const norm = ((deg % 360) + 360) % 360;
    state.compass.manualAngleDeg = norm;
    state.compass.mode = 'north';
    const lbl = $('compassLabel');
    const btn = $('btnMapCompass');
    setMapRotatorVisualAngle(norm, true);
    if (lbl) lbl.textContent = `↺ ${Math.round(norm)}°`;
    if (btn) btn.classList.add('heading-mode');
    updateCompassHeadingLine();
    if (!isMapRotGestureActive) scheduleUprightPopups(240);
  }

  function applyMapHeading(headingDeg) {
    if (!Number.isFinite(headingDeg)) return;
    const norm = ((headingDeg % 360) + 360) % 360;
    state.compass.headingDeg = norm;

    // If user manually rotated with 2 fingers, keep that rotation until they press Norte
    if (Number.isFinite(state.compass.manualAngleDeg)) {
      updateCompassHeadingLine();
      if (!isMapRotGestureActive) scheduleUprightPopups(240);
      return;
    }

    const lbl = $('compassLabel');
    const btn = $('btnMapCompass');

    if (state.compass.mode === 'heading') {
      setMapRotatorVisualAngle(norm, true);
      if (lbl) lbl.textContent = `Rumbo ${formatCardinal(norm)}`;
      if (btn) btn.classList.add('heading-mode');
    } else {
      setMapRotatorVisualAngle(0, false);
      if (lbl) lbl.textContent = 'Norte';
      if (btn) btn.classList.remove('heading-mode');
    }
    updateCompassHeadingLine();
    scheduleUprightPopups(240);
  }

  function createGpsUserIcon(headingDeg) {
    if (state.mapSettings && state.mapSettings.gpsArrowCursor) {
      const rot = Number.isFinite(headingDeg) ? headingDeg : (getMovementHeadingDeg() || 0);
      return L.divIcon({
        className: 'gps-user-arrow-wrap',
        html: `<svg class="gps-user-arrow-svg" viewBox="0 0 24 24" width="20" height="20" style="transform:rotate(${rot.toFixed(1)}deg);display:block;filter:drop-shadow(0 1px 3px rgba(0,0,0,0.45))"><polygon points="12,2 20,21 12,16.5 4,21" fill="#2563eb" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/></svg>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      });
    }
    return L.divIcon({ className: '', html: '<div class="gps-user-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });
  }

  async function ensureCompassSensor() {
    // Desactivado intencionalmente: no usar brújula magnética (evita fallos en grabación GPS).
  }

  function updateCompassHeadingLine() {
    if (!map || !liveLayerGroup || !userGpsMarker) {
      if (compassHeadingLine && liveLayerGroup) {
        liveLayerGroup.removeLayer(compassHeadingLine);
        compassHeadingLine = null;
      }
      return;
    }
    const heading = getMovementHeadingDeg();
    if (heading !== null) {
      const markerEl = userGpsMarker.getElement && userGpsMarker.getElement();
      const arrowSvg = markerEl && markerEl.querySelector ? markerEl.querySelector('.gps-user-arrow-svg') : null;
      if (arrowSvg) arrowSvg.style.transform = `rotate(${heading.toFixed(1)}deg)`;
    }
    const showLine = Boolean(state.mapSettings && state.mapSettings.showHeadingLine);
    if (!showLine || heading === null) {
      if (compassHeadingLine) {
        liveLayerGroup.removeLayer(compassHeadingLine);
        compassHeadingLine = null;
      }
      return;
    }

    const startLatLng = userGpsMarker.getLatLng();
    const startPt = map.latLngToContainerPoint(startLatLng);
    const lenPx = Math.max(40, map.getSize().x / 4);
    const rad = (heading * Math.PI) / 180;
    const endPt = L.point(
      startPt.x + Math.sin(rad) * lenPx,
      startPt.y - Math.cos(rad) * lenPx
    );
    const endLatLng = map.containerPointToLatLng(endPt);
    if (!compassHeadingLine) {
      compassHeadingLine = L.polyline([startLatLng, endLatLng], {
        color: '#2563eb',
        weight: 2,
        opacity: 0.85,
        dashArray: '6 4',
        interactive: false
      }).addTo(liveLayerGroup);
    } else {
      compassHeadingLine.setLatLngs([startLatLng, endLatLng]);
    }
  }

  function stopCompassSensor() {
    state.compass.sensorActive = false;
  }

  async function toggleCompassMode() {
    // If map was manually rotated with 2 fingers, first press returns cleanly to Norte (0°)
    if (Number.isFinite(state.compass.manualAngleDeg)) {
      state.compass.manualAngleDeg = null;
      state.compass.mode = 'north';
      applyMapHeading(0);
      setTimeout(() => map && map.invalidateSize(), 230);
      toast('🧭 Orientación restaurada a Norte arriba.', 2000);
      return;
    }
    if (state.compass.mode === 'north') {
      state.compass.mode = 'heading';
      const mv = getMovementHeadingDeg();
      applyMapHeading(mv !== null ? mv : (state.compass.headingDeg || 0));
      setTimeout(() => map && map.invalidateSize(), 230);
      toast('🧭 Modo Rumbo arriba (calculado con tus últimos puntos GPS).', 2400);
    } else {
      state.compass.mode = 'north';
      state.compass.manualAngleDeg = null;
      applyMapHeading(0);
      setTimeout(() => map && map.invalidateSize(), 230);
      toast('🧭 Modo Norte arriba activado.', 2000);
    }
  }

  function setMapPickMode(mode) {
    state.mapPickMode = mode;
    const banner = $('mapPickBanner');
    const labels = {
      poi: '📍 Toca el mapa para colocar el punto',
      ref: '📡 Toca el mapa para fijar el centro de búsqueda',
      pointA: '🅰 Toca el mapa para fijar Origen (A)',
      pointB: '🅱 Toca el mapa para fijar Destino (B)',
      tourStart: '🏛 Toca el mapa para fijar la salida de la ruta'
    };
    if (mode && labels[mode]) {
      banner.classList.add('visible');
      $('map').style.cursor = 'crosshair';
      toast(labels[mode], 2400);
    } else {
      banner.classList.remove('visible');
      $('map').style.cursor = '';
    }
  }

  function renderMapOverlays() {
    overlayLayerGroup.clearLayers();

    // 1. Proximity Reference Point & Radius Circle
    if (state.refPoint) {
      const rp = state.refPoint;
      L.circle([rp.lat, rp.lon], {
        radius: state.proxRadiusKm * 1000,
        color: '#0e7490',
        weight: 1.8,
        dashArray: '6, 6',
        fillColor: '#0e7490',
        fillOpacity: 0.08
      }).addTo(overlayLayerGroup);

      const icon = L.divIcon({
        className: '',
        html: '<div class="ref-pin-badge">◎</div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      const gUrl = window.GeoServices.buildGoogleMapsSearchUrl(rp.name, rp.lat, rp.lon);
      L.marker([rp.lat, rp.lon], { icon, zIndexOffset: 700 })
        .bindPopup(`
          <div class="popup-card">
            <div class="popup-cat">📍 Punto de referencia</div>
            <div class="popup-title">${escapeHtml(rp.name)}</div>
            <div class="popup-meta mono">${rp.lat.toFixed(5)}, ${rp.lon.toFixed(5)} · Radio ${state.proxRadiusKm} km</div>
            <button type="button" class="btn btn-primary btn-sm btn-block" style="margin-bottom:5px" onclick="window.__addPlaceToShortRoute && window.__addPlaceToShortRoute(${rp.lat},${rp.lon},'${escapeAttr(rp.name)}')">🚶 + Ruta corta</button>
            <a class="btn btn-secondary btn-sm btn-block" href="${gUrl}" target="_blank" rel="noopener">Abrir en Google Maps ↗</a>
          </div>
        `)
        .addTo(overlayLayerGroup);
    }

    // 2. Two-Point A & B Markers
    if (state.pointA) {
      const iconA = L.divIcon({
        className: '',
        html: '<div class="endpoint-badge" style="background:#1b5e4b;width:28px;height:28px;font-size:13px">A</div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      L.marker([state.pointA.lat, state.pointA.lon], { icon: iconA, zIndexOffset: 750 })
        .bindTooltip('Origen A: ' + state.pointA.name, { direction: 'top' })
        .addTo(overlayLayerGroup);
    }
    if (state.pointB) {
      const iconB = L.divIcon({
        className: '',
        html: '<div class="endpoint-badge" style="background:#c85a32;width:28px;height:28px;font-size:13px">B</div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      L.marker([state.pointB.lat, state.pointB.lon], { icon: iconB, zIndexOffset: 750 })
        .bindTooltip('Destino B: ' + state.pointB.name, { direction: 'top' })
        .addTo(overlayLayerGroup);
    }

    // 3. Single Temporary Preview Pin (only when inspecting a specific batch item via Ver mapa / slider before Añadir)
    if (Number.isInteger(state.previewPhotoBatchIdx) && state.photoBatch[state.previewPhotoBatchIdx]) {
      const idx = state.previewPhotoBatchIdx;
      const it = state.photoBatch[idx];
      if (Number.isFinite(it.assignedLat) && Number.isFinite(it.assignedLon)) {
        const icon = L.divIcon({
          className: '',
          html: `<div class="photo-preview-pin" title="${escapeAttr(it.exif.fileName)}">📷</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13]
        });
        L.marker([it.assignedLat, it.assignedLon], { icon, zIndexOffset: 720 })
          .bindPopup(`
            <div class="popup-card">
              <div class="popup-cat">📷 Vista previa #${idx + 1} · Km ${it.assignedDistKm}</div>
              <img class="popup-photo-img" src="${it.thumbDataUrl}" alt="" />
              <div class="popup-title">${escapeHtml(it.exif.fileName)}</div>
              <div class="popup-meta mono">${it.assignedLat.toFixed(5)}, ${it.assignedLon.toFixed(5)} · ${it.assignedEle} m</div>
            </div>
          `)
          .addTo(overlayLayerGroup);
      }
    }
  }

  /* ========================================================================
     Multi-Route Visual Exploration, Bold Red Active Route & Clear All
     ======================================================================== */

  function getMultiRouteColor(routeId) {
    if (state.routeColorMap.has(routeId)) return state.routeColorMap.get(routeId);
    const used = new Set();
    for (const rid of state.selectedMapRouteIds) {
      if (state.routeColorMap.has(rid)) used.add(state.routeColorMap.get(rid));
    }
    const nextColor =
      MULTI_ROUTE_COLORS.find((c) => !used.has(c)) ||
      MULTI_ROUTE_COLORS[state.routeColorMap.size % MULTI_ROUTE_COLORS.length];
    state.routeColorMap.set(routeId, nextColor);
    return nextColor;
  }

  function hideMapRouteInfoCard() {
    const card = $('mapRouteInfoCard');
    if (card) {
      card.style.display = 'none';
      card.innerHTML = '';
    }
  }

  function buildPoiPopupHtml(route, poi, pts, isActiveRoute = true) {
    const cats = window.SanlucarLibrary.POI_CATEGORIES;
    const cat = cats[poi.category] || cats.naturaleza;
    const nearIdx = window.GPXEngine.findNearestTrackIndex(pts, poi.lat, poi.lon);
    const nearPt = pts[nearIdx] || { distKm: 0, ele: 0 };
    const cmtCount = poi.comments ? poi.comments.length : 0;
    const exifBrief = poi.exif ? window.PhotoExifEngine.formatExifLine(poi.exif) : '';

    const practicalParts = [];
    if (poi.openingHours) practicalParts.push(`🕒 ${escapeHtml(poi.openingHours)}`);
    if (poi.fee) practicalParts.push(`🎟 ${escapeHtml(poi.fee)}`);
    if (poi.wheelchair) practicalParts.push(`♿ ${escapeHtml(poi.wheelchair)}`);
    const linksParts = [];
    if (poi.website) linksParts.push(`<a href="${escapeAttr(poi.website)}" target="_blank" rel="noopener">Web ↗</a>`);
    if (poi.wikiUrl) linksParts.push(`<a href="${escapeAttr(poi.wikiUrl)}" target="_blank" rel="noopener">Wikipedia ↗</a>`);

    const poiCommentsHtml =
      cmtCount > 0
        ? `<div class="popup-comments-box">
            <div style="font-weight:700;margin-bottom:2px;color:var(--ink-primary)">💬 Comentarios (${cmtCount}):</div>
            ${poi.comments
              .slice(0, 3)
              .map(
                (cm) =>
                  `<div style="margin-bottom:3px"><strong>${escapeHtml(cm.author || 'Nota')}</strong>: ${escapeHtml(cm.text)}</div>`
              )
              .join('')}
          </div>`
        : '';

    const editorAddBtnHtml =
      state.editor && state.editor.active
        ? `<button type="button" class="btn btn-primary btn-sm btn-block" style="margin-bottom:6px" onclick="event.stopPropagation(); window.__addRoutePoiToEditor('${escapeAttr(route.id)}','${escapeAttr(poi.id)}')">➕ Añadir a ruta</button>`
        : '';

    const shortRouteBtnHtml = `<button type="button" class="btn btn-primary btn-sm btn-block" style="margin-top:5px" onclick="event.stopPropagation(); window.__addRoutePoiToShortRoute && window.__addRoutePoiToShortRoute('${escapeAttr(route.id)}','${escapeAttr(poi.id)}')">🚶 + Ruta corta</button>`;

    const actionsHtml = isActiveRoute
      ? `${editorAddBtnHtml}<div style="display:flex;gap:4px">
          <button class="btn btn-primary btn-sm" style="flex:1" onclick="window.__openPoiComment('${escapeAttr(poi.id)}')">Comentar</button>
          <button class="btn btn-secondary btn-sm" onclick="window.__openPoiEdit('${escapeAttr(poi.id)}')" title="Editar punto y foto">✏️</button>
          <button class="btn btn-secondary btn-sm" onclick="window.__openPoiAttachPhoto('${escapeAttr(poi.id)}')" title="Cambiar o quitar foto">📷</button>
          <button class="btn btn-danger btn-sm" onclick="window.__deletePoi('${escapeAttr(poi.id)}')" title="Eliminar punto">🗑</button>
        </div>${shortRouteBtnHtml}`
      : `${editorAddBtnHtml}<div style="display:flex;gap:5px;margin-top:4px">
          <button class="btn btn-danger btn-sm" style="flex:1;background:#dc2626" onclick="window.__activateRouteFromPopup('${escapeAttr(route.id)}')">★ Activar ruta</button>
        </div>${shortRouteBtnHtml}`;

    return `
      <div class="popup-card">
        <div class="popup-cat">${cat.icon} ${escapeHtml(cat.label)}${!isActiveRoute ? ` · <span style="opacity:0.8">${escapeHtml(route.name.slice(0, 28))}</span>` : ''}</div>
        ${poi.photo ? `<img class="popup-photo-img" src="${poi.photo}" alt="${escapeAttr(poi.name)}" onclick="window.__openPoiLightbox('${escapeAttr(poi.id)}','${escapeAttr(route.id)}')" />` : ''}
        <div class="popup-title">${escapeHtml(poi.name)}</div>
        <div class="popup-desc">${escapeHtml(poi.description || 'Sin descripción adicional.')}</div>
        ${practicalParts.length ? `<div class="popup-meta" style="color:var(--ink-primary)">${practicalParts.join(' · ')}</div>` : ''}
        ${linksParts.length ? `<div class="popup-meta">${linksParts.join(' · ')}</div>` : ''}
        ${exifBrief ? `<div class="popup-meta" style="color:var(--accent-pine)">📷 ${escapeHtml(exifBrief)}</div>` : ''}
        <div class="popup-meta mono">Km ${nearPt.distKm.toFixed(1)} · Alt ${Math.round(nearPt.ele)} m · ${cmtCount} coment.</div>
        ${poiCommentsHtml}
        ${actionsHtml}
      </div>
    `;
  }

  function showMapRouteInfoCard(route, color, isActive = false) {
    const card = $('mapRouteInfoCard');
    if (!card || !route) return;
    const s = route.analyzed.stats;
    const cats = getCategoriesForRoute(route);
    const actIcon = getActivityMeta(route.activity).icon;
    const typeLbl = route.circular ? 'Circular' : 'Lineal';
    const durH = Math.floor(s.durationMin / 60);
    const durM = s.durationMin % 60;
    const durStr = durH > 0 ? `${durH}h ${durM}m` : `${durM}m`;
    const execCount = (state.routeExecutionsByRoute[route.id] || []).length;
    const hdrLabel = isActive ? `🔴 Activa · ${escapeHtml(route.zone)}` : `👁 ${escapeHtml(route.zone)}`;
    const infoHelp = [route.description, route.tips].filter(Boolean).join(' · ');

    card.innerHTML = `
      <div class="map-route-info-stripe" style="background:${color}"></div>
      <div class="map-route-info-body">
        <div class="map-route-info-head">
          <div ${infoHelp ? `data-help="${escapeAttr(infoHelp)}"` : ''}>
            <div style="font-size:10px;font-weight:700;color:${color};text-transform:uppercase;margin-bottom:2px">
              ${hdrLabel}
            </div>
            <div class="map-route-info-title">${escapeHtml(route.name)}</div>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="btnCloseMapRouteInfo" style="padding:2px 6px" aria-label="Cerrar">✕</button>
        </div>
        <div style="font-size:10.5px;color:var(--ink-muted);margin-bottom:5px">
          ${actIcon} ${escapeHtml(route.difficulty)} · ${typeLbl} · 📍 ${route.pois.length}${execCount ? ` · 🏃 ${execCount}` : ''}
        </div>
        <div class="map-route-info-grid">
          <div class="map-route-info-stat">
            <div class="map-route-info-stat-lbl">Dist.</div>
            <div class="map-route-info-stat-val mono">${s.distanceKm.toFixed(2)} km</div>
          </div>
          <div class="map-route-info-stat">
            <div class="map-route-info-stat-lbl">Desnivel</div>
            <div class="map-route-info-stat-val mono">+${s.ascentM}/-${s.descentM}m</div>
          </div>
          <div class="map-route-info-stat">
            <div class="map-route-info-stat-lbl">Cota</div>
            <div class="map-route-info-stat-val mono">${s.minEle}–${s.maxEle}m</div>
          </div>
          <div class="map-route-info-stat">
            <div class="map-route-info-stat-lbl">Tiempo · Vel.</div>
            <div class="map-route-info-stat-val mono">${durStr} · ${s.avgSpeedKmh}</div>
          </div>
        </div>
        ${
          cats.length
            ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:7px">${cats
                .slice(0, 4)
                .map(
                  (c) =>
                    `<span style="font-size:10px;padding:1px 6px;border-radius:99px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle);color:var(--ink-secondary)">${escapeHtml(c.name)}</span>`
                )
                .join('')}</div>`
            : ''
        }
        <div style="display:flex;gap:5px">
          ${
            isActive
              ? `<button type="button" class="btn btn-ochre btn-sm btn-block" id="btnMapInfoDeactivate" data-help="Desactiva esta ruta como ruta activa (permanece visible en el mapa).">
                  ➖ Desactivar
                </button>`
              : `<button type="button" class="btn btn-danger btn-sm btn-block" id="btnMapInfoActivate" style="background:#dc2626" data-help="Establece esta ruta como la ruta activa.">
                  ★ Activar
                </button>`
          }
        </div>
      </div>
    `;
    card.style.display = 'block';

    $('btnCloseMapRouteInfo').addEventListener('click', hideMapRouteInfoCard);
    if (isActive) {
      $('btnMapInfoDeactivate').addEventListener('click', () => {
        hideMapRouteInfoCard();
        deactivateActiveRoute(true);
      });
    } else {
      $('btnMapInfoActivate').addEventListener('click', () => {
        hideMapRouteInfoCard();
        selectRoute(route.id, true);
      });
    }
  }

  function deactivateActiveRoute(keepOnMap = true) {
    const oldId = state.activeRouteId;
    if (!oldId) return;

    if (state.follow.active) {
      const recNote = state.record.active
        ? '\n\n(Tu grabación GPS en curso NO se detendrá y seguirá grabando normalmente.)'
        : '';
      const ok = confirm(
        `Estás siguiendo esta ruta con GPS.\n¿Quieres detener el seguimiento de la ruta y quitarla como ruta activa?${recNote}`
      );
      if (!ok) return;
      stopFollow();
    }

    state.activeRouteId = null;
    state.activeExecutionId = null;
    hideMapRouteInfoCard();
    if (routeLayerGroup) routeLayerGroup.clearLayers();
    if (poiLayerGroup) poiLayerGroup.clearLayers();
    if (executionLayerGroup) executionLayerGroup.clearLayers();
    if (map) map.closePopup();

    if (keepOnMap) {
      state.selectedMapRouteIds.add(oldId);
      getMultiRouteColor(oldId);
    } else {
      state.selectedMapRouteIds.delete(oldId);
    }

    renderMultiRoutesOnMap();
    renderRoutesList();
    renderRouteDetail(null);
    if (!state.record.active) {
      renderTelemetryBar(null, null);
      if (chart) chart.setData(null, [], null);
    }
    renderFollowPanel(null);
    renderPhotoBatchPanel(null);
    if ($('shareUrlInput')) $('shareUrlInput').value = '';
    updateMapSelectionBar();
    renderMapHud();

    const recSuffix = state.record.active ? ' (la grabación GPS continúa activa)' : '';
    toast(
      keepOnMap
        ? `Ruta quitada de activa; permanece visible en el mapa${recSuffix}.`
        : `Ruta quitada y ocultada del mapa${recSuffix}.`
    );
  }

  window.__activateRouteFromPopup = (routeId) => {
    map.closePopup();
    hideMapRouteInfoCard();
    selectRoute(routeId, true);
  };

  function renderMultiRoutesOnMap() {
    if (!multiRouteLayerGroup) return;
    multiRouteLayerGroup.clearLayers();

    const cats = window.SanlucarLibrary.POI_CATEGORIES;

    for (const rid of state.selectedMapRouteIds) {
      // Active route is rendered bold red with POIs in routeLayerGroup
      if (rid === state.activeRouteId) continue;
      const route = getRouteById(rid);
      if (!route || !route.analyzed || route.analyzed.points.length < 2) continue;

      const color = getMultiRouteColor(rid);
      const pts = route.analyzed.points;
      const latlngs = pts.map((p) => [p.lat, p.lon]);
      const s = route.analyzed.stats;

      // Subtle light halo so thin colored track stays crisp on satellite/topo
      L.polyline(latlngs, {
        color: '#ffffff',
        weight: 5,
        opacity: 0.52,
        interactive: false,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(multiRouteLayerGroup);

      // Thin colored visual-only track
      const visLine = L.polyline(latlngs, {
        color,
        weight: 3.2,
        opacity: 0.88,
        interactive: false,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(multiRouteLayerGroup);

      // Wide transparent hit-target so clicking thin tracks on map is effortless
      const hitLine = L.polyline(latlngs, {
        color,
        weight: 16,
        opacity: 0.001,
        interactive: true
      })
        .bindTooltip(`${route.name} · ${s.distanceKm.toFixed(1)} km · +${s.ascentM} m`, { sticky: true })
        .addTo(multiRouteLayerGroup);

      hitLine.on('mouseover', () => {
        visLine.setStyle({ weight: 5, opacity: 1 });
      });
      hitLine.on('mouseout', () => {
        visLine.setStyle({ weight: 3.2, opacity: 0.88 });
      });
      hitLine.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        if (state.mapPickMode) {
          handleMapCoordinatePick(ev.latlng.lat, ev.latlng.lng);
          return;
        }
        if (state.editor && state.editor.active) {
          handleEditorMapClick(ev.latlng.lat, ev.latlng.lng);
          return;
        }
        showMapRouteInfoCard(route, color, false);
      });

      // Also render interactive POIs (with info + photo popup!) for visualized non-active routes
      const multiPois =
        state.poisScreenVisible === false
          ? []
          : state.poiScreenFilterActive
            ? (route.pois || []).filter(
                (poi) =>
                  state.selectedMapPoiUids &&
                  (state.selectedMapPoiUids.has(`route:${route.id}:${poi.id}`) ||
                    (poi.libraryPoiId && state.selectedMapPoiUids.has(`lib:${poi.libraryPoiId}`)))
              )
            : (route.pois || []);
      multiPois.forEach((poi) => {
        if (!Number.isFinite(poi.lat) || !Number.isFinite(poi.lon)) return;
        const cat = cats[poi.category] || cats.naturaleza;
        const icon = L.divIcon({
          className: '',
          html: `<div class="poi-marker-pin is-multi-poi" style="background:${cat.color};border-color:${color}"><span>${poi.photo ? '📷' : cat.icon}</span></div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 24],
          popupAnchor: [0, -22]
        });
        const multiPoiMk = L.marker([poi.lat, poi.lon], { icon, zIndexOffset: 540 })
          .bindTooltip(`${poi.name} (${route.name.slice(0, 26)})`, { direction: 'top' })
          .bindPopup(() => buildPoiPopupHtml(route, poi, pts, false), { maxWidth: 280 });
        multiPoiMk.on('click', (ev) => {
          if (state.editor && state.editor.active && !state.mapPickMode && state.editor.tool !== 'delete') {
            L.DomEvent.stopPropagation(ev);
            addReferencePointToEditor({
              id: poi.id,
              libraryPoiId: poi.libraryPoiId || null,
              name: poi.name,
              category: poi.category,
              lat: poi.lat,
              lon: poi.lon,
              description: poi.description,
              author: poi.author,
              photo: poi.photo,
              exif: poi.exif,
              comments: poi.comments,
              ensureLibrary: true
            });
            setTimeout(() => multiPoiMk.closePopup(), 0);
          }
        });
        multiPoiMk.addTo(multiRouteLayerGroup);
      });
    }
  }

  function fitAllVisibleRoutesOnMap() {
    const allCoords = [];
    const active = getActiveRoute();
    if (active && active.analyzed && active.analyzed.points.length >= 2) {
      active.analyzed.points.forEach((p) => allCoords.push([p.lat, p.lon]));
    }
    for (const rid of state.selectedMapRouteIds) {
      if (rid === state.activeRouteId) continue;
      const r = getRouteById(rid);
      if (r && r.analyzed && r.analyzed.points.length >= 2) {
        r.analyzed.points.forEach((p) => allCoords.push([p.lat, p.lon]));
      }
    }
    if (allCoords.length >= 2) {
      map.fitBounds(L.latLngBounds(allCoords), { padding: [36, 36], maxZoom: 15 });
    }
  }

  function updateMapSelectionBar() {
    const bar = $('mapSelectionBar');
    const floatClear = $('btnFloatingClearMap');
    const zoneBtn = $('btnShowVisibleAreaRoutes');
    const hasActive = Boolean(state.activeRouteId && getActiveRoute());
    const selectedIds = Array.from(state.selectedMapRouteIds).filter((id) => Boolean(getRouteById(id)));
    const extraVisibleCount = selectedIds.filter((id) => id !== state.activeRouteId).length;
    const publicCount = Array.isArray(state.publicResults) ? state.publicResults.length : 0;
    const poiVisCount =
      (state.selectedMapPoiUids ? state.selectedMapPoiUids.size : 0) +
      (unifiedPoiLayerGroup ? unifiedPoiLayerGroup.getLayers().length : 0);

    const anyShown = hasActive || extraVisibleCount > 0 || selectedIds.length > 0 || publicCount > 0 || poiVisCount > 0;
    if (floatClear) {
      floatClear.style.display = 'inline-flex';
    }
    if (zoneBtn && extraVisibleCount === 0) {
      zoneBtn.classList.remove('has-zone-routes');
    }
    if (!bar) return;

    if (!anyShown) {
      bar.style.display = 'none';
      bar.innerHTML = '';
      return;
    }

    const parts = [];
    if (hasActive) parts.push('🔴 1 activa');
    if (extraVisibleCount > 0) parts.push(`👁 ${extraVisibleCount} en mapa`);
    if (publicCount > 0) parts.push(`🌐 ${publicCount} públicas`);

    bar.style.display = 'block';
    bar.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;padding:6px 8px;border-radius:var(--radius-sm);background:var(--bg-surface-alt);border:1px solid var(--border-subtle)">
        <span class="mono" style="font-size:11px;font-weight:700;color:var(--ink-primary)">${parts.join(' · ')}</span>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          <button type="button" class="btn btn-secondary btn-sm" id="btnFitAllVisibleRoutes" style="padding:3px 7px;font-size:11px" title="Encuadrar todas las rutas visibles en el mapa">🔍 Encuadrar</button>
          ${selectedIds.length > 0 ? `<button type="button" class="btn btn-danger btn-sm" id="btnDeleteSelectedRoutes" style="padding:3px 7px;font-size:11px;background:#dc2626;color:#fff" title="Borrar masivamente las rutas seleccionadas">🗑 Borrar (${selectedIds.length})</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" id="btnClearAllSelections" style="padding:3px 7px;font-size:11px;color:#ef4444;font-weight:700" title="Quitar todas las rutas y trazados visibles del mapa">🧹 Limpiar mapa</button>
        </div>
      </div>`;

    const fitBtn = $('btnFitAllVisibleRoutes');
    if (fitBtn) fitBtn.addEventListener('click', fitAllVisibleRoutesOnMap);
    const delSelBtn = $('btnDeleteSelectedRoutes');
    if (delSelBtn) delSelBtn.addEventListener('click', () => openBulkDeleteRoutesModal('selected'));
    const clearBtn = $('btnClearAllSelections');
    if (clearBtn) clearBtn.addEventListener('click', clearAllRoutesSelection);
  }

  function updateFloatingClearMapBtn() {
    updateMapSelectionBar();
  }

  function routeIntersectsBounds(route, bounds) {
    const pts = (route && route.track) || [];
    if (pts.length < 2) return false;
    const south = bounds.getSouth();
    const north = bounds.getNorth();
    const west = bounds.getWest();
    const east = bounds.getEast();
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.lat >= south && p.lat <= north && p.lon >= west && p.lon <= east) {
        return true;
      }
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
    }
    // Also catch long segments whose endpoints straddle the viewport
    return !(maxLat < south || minLat > north || maxLon < west || minLon > east);
  }

  function showRoutesInVisibleMapArea() {
    if (!map) return;
    const bounds = map.getBounds();
    const filteredRoutes = getFilteredRoutes({ ignoreProximity: true }).map((x) => x.route);
    const matches = filteredRoutes.filter((r) => routeIntersectsBounds(r, bounds));
    const visiblePoiMatches = getFilteredUnifiedPois({ ignoreRadius: true, boundsOverride: bounds }).filter(
      (it) => it.source !== 'public' && it.source !== 'photos'
    );

    if (matches.length === 0 && visiblePoiMatches.length === 0) {
      toast('No hay rutas ni puntos que cumplan los filtros actuales en la zona visible.');
      return;
    }

    matches.forEach((r) => {
      state.selectedMapRouteIds.add(r.id);
      getMultiRouteColor(r.id);
    });

    if (visiblePoiMatches.length > 0) {
      if (!state.selectedMapPoiUids) state.selectedMapPoiUids = new Set();
      visiblePoiMatches.forEach((it) => state.selectedMapPoiUids.add(it.uid));
    }

    renderMultiRoutesOnMap();
    renderUnifiedPoisOnMap();
    updateMapSelectionBar();
    renderRoutesList();
    syncSelectAllCategoryCheckbox();
    if (state.activeTab === 'pois') renderPoisTab();

    const zoneBtn = $('btnShowVisibleAreaRoutes');
    if (zoneBtn) zoneBtn.classList.add('has-zone-routes');
    const parts = [];
    if (matches.length) parts.push(`${matches.length} ruta(s)`);
    if (visiblePoiMatches.length) parts.push(`${visiblePoiMatches.length} punto(s)`);
    toast(`👁 ${parts.join(' y ')} dibujados en la zona visible según filtros.`);
  }

  function toggleMapRouteVisibility(routeId, explicitChecked = null) {
    const isNowSelected =
      explicitChecked !== null ? Boolean(explicitChecked) : !state.selectedMapRouteIds.has(routeId);

    if (isNowSelected) {
      state.selectedMapRouteIds.add(routeId);
      getMultiRouteColor(routeId);
    } else {
      state.selectedMapRouteIds.delete(routeId);
    }

    // Update card visual state IN PLACE (zero scroll jump!)
    const card = document.querySelector(`.route-card[data-route-id="${CSS.escape(routeId)}"]`);
    if (card) {
      const chk = card.querySelector('input[data-map-vis]');
      if (chk) chk.checked = isNowSelected;
      const dot = card.querySelector('.route-color-dot');
      if (isNowSelected) {
        const col = routeId === state.activeRouteId ? '#dc2626' : getMultiRouteColor(routeId);
        card.classList.add('is-multi-visible');
        card.style.setProperty('--route-multi-color', col);
        if (dot) {
          dot.style.background = col;
          dot.style.display = 'inline-block';
        }
      } else {
        card.classList.remove('is-multi-visible');
        card.style.removeProperty('--route-multi-color');
        if (dot && routeId !== state.activeRouteId) {
          dot.style.display = 'none';
        }
      }
    }

    renderMultiRoutesOnMap();
    updateMapSelectionBar();
    syncSelectAllCategoryCheckbox();

    // If newly checked route is outside current map view, fit all visible routes so user sees it right away
    if (isNowSelected && routeId !== state.activeRouteId) {
      const route = getRouteById(routeId);
      if (route && route.analyzed && route.analyzed.points.length >= 2) {
        const rBounds = L.latLngBounds(route.analyzed.points.map((p) => [p.lat, p.lon]));
        if (!map.getBounds().intersects(rBounds)) {
          fitAllVisibleRoutesOnMap();
        }
      }
    }
  }

  function syncSelectAllCategoryCheckbox() {
    const chk = $('chkSelectAllCategory');
    const lbl = $('lblSelectAllCategory');
    if (!chk || !lbl) return;
    const ids = state.lastFilteredRouteIds || [];
    const total = ids.length;
    if (total === 0) {
      chk.checked = false;
      chk.indeterminate = false;
      chk.disabled = true;
      lbl.textContent = 'Todas (0)';
      return;
    }
    chk.disabled = false;
    let selectedCount = 0;
    for (const id of ids) {
      if (state.selectedMapRouteIds.has(id)) selectedCount++;
    }
    if (selectedCount === 0) {
      chk.checked = false;
      chk.indeterminate = false;
      lbl.textContent = `Seleccionar todas (${total})`;
    } else if (selectedCount === total) {
      chk.checked = true;
      chk.indeterminate = false;
      lbl.textContent = `Deseleccionar todas (${total})`;
    } else {
      chk.checked = false;
      chk.indeterminate = true;
      lbl.textContent = `Todas (${selectedCount}/${total})`;
    }
  }

  function toggleSelectAllCategory(shouldSelectAll) {
    const ids = state.lastFilteredRouteIds || [];
    if (ids.length === 0) return;

    if (shouldSelectAll) {
      ids.forEach((id) => {
        state.selectedMapRouteIds.add(id);
        getMultiRouteColor(id);
      });
      if (!state.activeRouteId || !getRouteById(state.activeRouteId)) {
        selectRoute(ids[0], false);
      }
      renderMultiRoutesOnMap();
      updateMapSelectionBar();
      renderRoutesList();
      fitAllVisibleRoutesOnMap();
      toast(`👁 ${ids.length} ruta(s) de la categoría mostradas en el mapa.`);
    } else {
      const idSet = new Set(ids);
      ids.forEach((id) => state.selectedMapRouteIds.delete(id));
      if (state.activeRouteId && idSet.has(state.activeRouteId)) {
        const remaining = Array.from(state.selectedMapRouteIds).find((id) => Boolean(getRouteById(id)));
        if (remaining) {
          selectRoute(remaining, false);
        } else {
          if (state.follow.active) stopFollow();
          state.activeRouteId = null;
          state.activeExecutionId = null;
          hideMapRouteInfoCard();
          if (routeLayerGroup) routeLayerGroup.clearLayers();
          if (poiLayerGroup) poiLayerGroup.clearLayers();
          if (executionLayerGroup) executionLayerGroup.clearLayers();
          if (map) map.closePopup();
          renderRouteDetail(null);
          renderTelemetryBar(null, null);
          if (chart) chart.setData(null, [], null);
          renderFollowPanel(null);
          renderPhotoBatchPanel(null);
        }
      }
      renderMultiRoutesOnMap();
      updateMapSelectionBar();
      renderRoutesList();
      toast(`🧹 ${ids.length} ruta(s) de la categoría quitadas del mapa.`);
    }
  }

  function clearAllRoutesSelection() {
    state.selectedMapRouteIds.clear();
    state.nearbyLibRouteIds.clear();
    state.poiScreenFilterActive = false;
    hideMapRouteInfoCard();
    if (multiRouteLayerGroup) multiRouteLayerGroup.clearLayers();
    if (chronologyLayerGroup) chronologyLayerGroup.clearLayers();
    if (unifiedPoiLayerGroup) {
      unifiedPoiLayerGroup.clearLayers();
      if (state.poiUi) {
        state.poiUi.showAllOnMap = false;
        state.poiUi.allSelected = false;
      }
      if (state.selectedMapPoiUids) state.selectedMapPoiUids.clear();
      const selAllChk = $('chkPoiSelectAll');
      if (selAllChk) selAllChk.checked = false;
    }
    if (state.publicResults && state.publicResults.length) {
      clearPublicRoutesFromMap();
    }
    if (state.tourCandidates && state.tourCandidates.length) {
      state.tourCandidates = [];
      if (tourCandidateLayerGroup) tourCandidateLayerGroup.clearLayers();
      const tBox = $('tourResultsBox');
      if (tBox) tBox.innerHTML = '';
    }
    if (map) map.closePopup();

    const zoneBtn = $('btnShowVisibleAreaRoutes');
    if (zoneBtn) zoneBtn.classList.remove('has-zone-routes');

    const activeRouteBeforeClear = state.activeRouteId ? getActiveRoute() : null;
    let deactivatedActive = false;
    if (activeRouteBeforeClear && confirm(`¿Desactivar también la ruta activa «${activeRouteBeforeClear.name}»?`)) {
      deactivateActiveRoute(false);
      deactivatedActive = true;
    } else if (activeRouteBeforeClear && !(state.editor && state.editor.active)) {
      renderRouteOnMap(activeRouteBeforeClear, false);
    }

    renderRoutesList();
    updateMapSelectionBar();
    renderMapHud();
    if (state.activeTab === 'pois') renderPoisTab();
    toast(
      deactivatedActive
        ? '🧹 Mapa limpiado y ruta activa desactivada.'
        : state.activeRouteId
          ? '🧹 Limpiadas rutas y puntos no activos (ruta activa mantenida).'
          : '🧹 Mapa limpiado.'
    );
  }

  function selectRoute(routeId, fitBounds = true) {
    if (state.editor && state.editor.active) cancelRouteEditor(true);
    if (state.follow.active) stopFollow();
    state.activeRouteId = routeId;
    state.activeExecutionId = null;
    if (executionLayerGroup) executionLayerGroup.clearLayers();
    const route = getActiveRoute();
    if (!route) return;

    // Automatically track the 10 most recent non-chronology active routes
    if (!route.isChronology) {
      if (!Array.isArray(state.recentRouteIds)) state.recentRouteIds = [];
      state.recentRouteIds = [routeId, ...state.recentRouteIds.filter((id) => id !== routeId)].slice(0, 10);
      savePersistedState();
    }

    hideMapRouteInfoCard();
    renderCategoryChips();
    renderRoutesList();
    renderRouteDetail(route);
    renderMultiRoutesOnMap();
    renderRouteOnMap(route, fitBounds);
    renderTelemetryBar(route, null);
    chart.setData(route.analyzed, route.pois, null);
    renderFollowPanel(route);
    renderPhotoBatchPanel(route);
    updateSharePreview(route);
    updateMapSelectionBar();
    syncTelemetryExecutionControls();

    // Always auto-download DEM altitude profile if missing/flat on the active route
    if (routeNeedsDem(route)) {
      ensureActiveRouteDem(route, false);
    }
  }

  function getGradeColor(gradePct) {
    const g = Number(gradePct) || 0;
    if (g <= -8) return '#0284c7'; // Bajada fuerte
    if (g <= -3) return '#38bdf8'; // Bajada moderada
    if (g < 3) return '#16a34a';   // Llano
    if (g < 7) return '#eab308';   // Subida suave
    if (g < 12) return '#f97316';  // Subida fuerte
    return '#dc2626';              // Rampa dura (>12%)
  }

  function getSpeedColor(speedKmh, minSpd, maxSpd) {
    const v = Number(speedKmh) || 0;
    const span = Math.max(0.8, maxSpd - minSpd);
    const t = Math.max(0, Math.min(1, (v - minSpd) / span));
    if (t < 0.17) return '#2563eb';
    if (t < 0.34) return '#06b6d4';
    if (t < 0.52) return '#16a34a';
    if (t < 0.70) return '#eab308';
    if (t < 0.86) return '#f97316';
    return '#dc2626';
  }

  function getHrColor(hrVal) {
    const hr = Number(hrVal);
    if (!Number.isFinite(hr) || hr < 30) return '#94a3b8';
    if (hr < 115) return '#38bdf8'; // Z1 Recuperación
    if (hr < 135) return '#16a34a'; // Z2 Aeróbico
    if (hr < 155) return '#eab308'; // Z3 Tempo
    if (hr < 172) return '#f97316'; // Z4 Umbral
    return '#dc2626';               // Z5 Máximo
  }

  function drawColoredPolylineSegments(pts, mode, route, layerGroup) {
    if (!pts || pts.length < 2) return;
    let minSpd = Infinity;
    let maxSpd = -Infinity;
    if (mode === 'speed') {
      for (let i = 0; i < pts.length; i++) {
        const s = Number(pts[i].speedKmh) || 0;
        if (s < minSpd) minSpd = s;
        if (s > maxSpd) maxSpd = s;
      }
      if (!Number.isFinite(minSpd) || maxSpd - minSpd < 0.5) {
        minSpd = route && route.activity === 'bici' ? 8 : route && route.activity === 'correr' ? 6 : 2.5;
        maxSpd = route && route.activity === 'bici' ? 28 : route && route.activity === 'correr' ? 18 : 6.5;
      }
    }

    const segColorAt = (i) => {
      if (mode === 'grade') return getGradeColor(pts[i].grade);
      if (mode === 'hr') return getHrColor(pts[i].hr);
      return getSpeedColor(pts[i].speedKmh, minSpd, maxSpd);
    };

    let runColor = segColorAt(1);
    let runCoords = [[pts[0].lat, pts[0].lon], [pts[1].lat, pts[1].lon]];

    for (let i = 2; i < pts.length; i++) {
      const c = segColorAt(i);
      if (c === runColor) {
        runCoords.push([pts[i].lat, pts[i].lon]);
      } else {
        L.polyline(runCoords, {
          color: runColor,
          weight: 5.5,
          opacity: 0.98,
          interactive: false,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(layerGroup);
        runColor = c;
        runCoords = [[pts[i - 1].lat, pts[i - 1].lon], [pts[i].lat, pts[i].lon]];
      }
    }
    if (runCoords.length >= 2) {
      L.polyline(runCoords, {
        color: runColor,
        weight: 5.5,
        opacity: 0.98,
        interactive: false,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(layerGroup);
    }
  }

  function interpolatePointAtKm(pts, targetKm) {
    if (!pts || pts.length < 2) return null;
    for (let i = 1; i < pts.length; i++) {
      const d0 = pts[i - 1].distKm || 0;
      const d1 = pts[i].distKm || 0;
      if (d1 >= targetKm) {
        const span = Math.max(1e-6, d1 - d0);
        const t = Math.max(0, Math.min(1, (targetKm - d0) / span));
        const p0 = pts[i - 1];
        const p1 = pts[i];
        return {
          lat: p0.lat + (p1.lat - p0.lat) * t,
          lon: p0.lon + (p1.lon - p0.lon) * t,
          ele: (p0.ele || 0) + ((p1.ele || 0) - (p0.ele || 0)) * t,
          pPrev: p0,
          pNext: p1,
          idx: i
        };
      }
    }
    return null;
  }

  function addRouteDirectionArrows(pts, layerGroup, accentColor) {
    if (!state.mapSettings || !state.mapSettings.showDirectionArrows) return;
    if (!pts || pts.length < 2) return;
    const totalKm = pts[pts.length - 1].distKm || 0;
    if (totalKm < 0.08) return;

    // Place ~6..16 evenly spaced discrete transparent '>' direction chevrons when enabled in Ajustes
    const count = Math.max(6, Math.min(16, Math.round(totalKm / 0.6)));
    const stepKm = totalKm / (count + 1);

    for (let k = 1; k <= count; k++) {
      const hit = interpolatePointAtKm(pts, k * stepKm);
      if (!hit) continue;
      // Compute tangent bearing over a slightly wider local window so GPS micro-jitter doesn't spin arrows
      const iA = Math.max(0, hit.idx - 2);
      const iB = Math.min(pts.length - 1, hit.idx + 2);
      const pA = pts[iA];
      const pB = pts[iB];
      const dLat = pB.lat - pA.lat;
      const dLon = (pB.lon - pA.lon) * Math.cos((hit.lat * Math.PI) / 180);
      if (Math.abs(dLat) < 1e-8 && Math.abs(dLon) < 1e-8) continue;
      // '>' points East (right = 0 deg CSS rotation); atan2(-dLat, dLon) maps East=0, South=90, North=-90
      const cssDeg = Math.round((Math.atan2(-dLat, dLon) * 180) / Math.PI);

      const arrowIcon = L.divIcon({
        className: '',
        html: `<div class="route-dir-arrow" style="transform:rotate(${cssDeg}deg)"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3.5 3 L17 10 L3.5 17 L7.5 10 Z" fill="rgba(255,255,255,0.9)" stroke="rgba(15,23,42,0.88)" stroke-width="1.5" stroke-linejoin="round"/></svg></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      });
      L.marker([hit.lat, hit.lon], { icon: arrowIcon, interactive: false, zIndexOffset: 620 }).addTo(layerGroup);
    }
  }

  function addRouteDistanceMarkers(pts, layerGroup, intervalMeters, borderColor) {
    if (!pts || pts.length < 2) return;
    const totalKm = pts[pts.length - 1].distKm || 0;
    const stepKm = Math.max(0.05, (Number(intervalMeters) || 1000) / 1000);
    if (totalKm < stepKm) return;

    const maxMarkers = 120;
    const effectiveStepKm = totalKm / stepKm > maxMarkers ? totalKm / maxMarkers : stepKm;

    for (let dKm = effectiveStepKm; dKm <= totalKm - effectiveStepKm * 0.12; dKm += effectiveStepKm) {
      const hit = interpolatePointAtKm(pts, dKm);
      if (!hit) continue;
      const label =
        dKm < 1
          ? `${Math.round(dKm * 1000)}m`
          : Math.abs(dKm - Math.round(dKm)) < 0.05
            ? `${Math.round(dKm)}k`
            : `${dKm.toFixed(1)}k`;
      const pinIcon = L.divIcon({
        className: '',
        html: `<div class="route-dist-dot" style="border-color:${borderColor}">${label}</div>`,
        iconSize: [24, 16],
        iconAnchor: [12, 8]
      });
      L.marker([hit.lat, hit.lon], { icon: pinIcon, interactive: false, zIndexOffset: 630 }).addTo(layerGroup);
    }
  }

  function renderRouteOnMap(route, fitBounds = true) {
    routeLayerGroup.clearLayers();
    poiLayerGroup.clearLayers();
    if (!route || !route.analyzed || route.analyzed.points.length < 2) return;

    const pts = route.analyzed.points;
    const latlngs = pts.map((p) => [p.lat, p.lon]);
    const activeColor = getActiveRouteColor(route);
    const rawColorMode = (state.mapSettings && state.mapSettings.routeColorMode) || 'solid';
    const colorMode = rawColorMode === 'hr' && !route.analyzed.stats.hasHr ? 'solid' : rawColorMode;

    // Bold white halo so the active route stands out on OSM, Topo and Satellite
    L.polyline(latlngs, {
      color: '#ffffff',
      weight: 9,
      opacity: 0.9,
      interactive: false,
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(routeLayerGroup);

    if (state.follow.active && state.follow.progress) {
      const idx = state.follow.progress.index;
      const doneCoords = latlngs.slice(0, idx + 1);
      const remPts = pts.slice(idx);

      if (doneCoords.length > 1) {
        L.polyline(doneCoords, { color: '#64748b', weight: 4.5, opacity: 0.85, dashArray: '6, 6', interactive: false }).addTo(routeLayerGroup);
      }
      if (remPts.length > 1) {
        if (colorMode === 'grade' || colorMode === 'speed' || colorMode === 'hr') {
          drawColoredPolylineSegments(remPts, colorMode, route, routeLayerGroup);
        } else {
          L.polyline(remPts.map((p) => [p.lat, p.lon]), { color: activeColor, weight: 5.5, opacity: 0.98, interactive: false }).addTo(routeLayerGroup);
        }
      }
    } else if (colorMode === 'grade' || colorMode === 'speed' || colorMode === 'hr') {
      drawColoredPolylineSegments(pts, colorMode, route, routeLayerGroup);
    } else {
      L.polyline(latlngs, { color: activeColor, weight: 5.5, opacity: 0.98, interactive: false }).addTo(routeLayerGroup);
    }

    // Crisp direction arrows (❯) along the active route so loops & crossings show exact direction
    addRouteDirectionArrows(pts, routeLayerGroup, colorMode === 'solid' ? activeColor : '#0f172a');

    // Optional small distance markers every X meters (default 1000 m, configurable in Ajustes)
    if (state.mapSettings && state.mapSettings.showDistanceMarkers) {
      addRouteDistanceMarkers(
        pts,
        routeLayerGroup,
        state.mapSettings.distanceMarkerMeters || 1000,
        colorMode === 'solid' ? activeColor : '#0f172a'
      );
    }

    // Wide interactive hitbox on the active polyline (passes through in POI pick mode & route editor!)
    const activeHit = L.polyline(latlngs, {
      color: activeColor,
      weight: 18,
      opacity: 0.001,
      interactive: true
    })
      .bindTooltip(`${route.name} (Activa) · Pulsa para info o quitar de activa`, { sticky: true })
      .addTo(routeLayerGroup);

    activeHit.on('click', (ev) => {
      L.DomEvent.stopPropagation(ev);
      if (state.mapPickMode) {
        handleMapCoordinatePick(ev.latlng.lat, ev.latlng.lng);
        return;
      }
      if (state.editor && state.editor.active) {
        handleEditorMapClick(ev.latlng.lat, ev.latlng.lng);
        return;
      }
      showMapRouteInfoCard(route, activeColor, true);
    });

    const startIcon = L.divIcon({
      className: '',
      html: `<div class="endpoint-badge" style="background:${activeColor}">S</div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    });
    L.marker(latlngs[0], { icon: startIcon, zIndexOffset: 650 }).bindTooltip('Salida (Activa): ' + route.name, { direction: 'top' }).addTo(routeLayerGroup);

    if (!route.circular) {
      const endIcon = L.divIcon({
        className: '',
        html: `<div class="endpoint-badge" style="background:#0f172a;border-color:${activeColor}">M</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
      L.marker(latlngs[latlngs.length - 1], { icon: endIcon, zIndexOffset: 650 }).bindTooltip('Meta (Activa): ' + route.name, { direction: 'top' }).addTo(routeLayerGroup);
    }

    // POI Markers (dynamic popup so "➕ Añadir a ruta" appears immediately when Route Creator is active!)
    const cats = window.SanlucarLibrary.POI_CATEGORIES;
    const screenFilter = Boolean(state.poiScreenFilterActive);
    const selPoiUids = state.selectedMapPoiUids || new Set();
    const visibleRoutePois =
      state.poisScreenVisible === false
        ? []
        : screenFilter
          ? route.pois.filter(
              (poi) =>
                selPoiUids.has(`route:${route.id}:${poi.id}`) ||
                (poi.libraryPoiId && selPoiUids.has(`lib:${poi.libraryPoiId}`))
            )
          : route.pois;
    visibleRoutePois.forEach((poi) => {
      const cat = cats[poi.category] || cats.naturaleza;
      const icon = L.divIcon({
        className: '',
        html: `<div class="poi-marker-pin" style="background:${cat.color}"><span>${poi.photo ? '📷' : cat.icon}</span></div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 30],
        popupAnchor: [0, -28]
      });

      const marker = L.marker([poi.lat, poi.lon], { icon }).bindPopup(() => buildPoiPopupHtml(route, poi, pts, true), { maxWidth: 280 });
      marker.on('click', (ev) => {
        if (state.mapPickMode) return;
        if (state.editor && state.editor.active && state.editor.tool !== 'delete') {
          L.DomEvent.stopPropagation(ev);
          addReferencePointToEditor({
            id: poi.id,
            libraryPoiId: poi.libraryPoiId || null,
            name: poi.name,
            category: poi.category,
            lat: poi.lat,
            lon: poi.lon,
            description: poi.description,
            author: poi.author,
            photo: poi.photo,
            exif: poi.exif,
            comments: poi.comments,
            ensureLibrary: true
          });
          setTimeout(() => marker.closePopup(), 0);
          return;
        }
        highlightPoiInList(poi.id);
      });
      attachLongPressDragToPoiMarker(marker, {
        scope: poi.isLibRef && poi.libraryPoiId ? 'library' : 'route',
        poiId: poi.isLibRef && poi.libraryPoiId ? poi.libraryPoiId : poi.id,
        routeId: route.id,
        name: poi.name
      });
      marker.addTo(poiLayerGroup);
    });

    if (fitBounds) {
      map.fitBounds(L.latLngBounds(latlngs), { padding: [36, 36], maxZoom: 15 });
    }
  }

  function renderTelemetryBar(route, progress) {
    const kpisEl = $('telemetryKpis');
    if (!route || !route.analyzed) {
      kpisEl.innerHTML = '<span class="kpi-lbl">Sin datos de telemetría</span>';
      return;
    }
    const s = route.analyzed.stats;
    if (progress) {
      kpisEl.innerHTML = `
        <div class="kpi-inline"><span class="kpi-lbl">Restante:</span><span class="kpi-val ochre mono">${progress.remainingKm.toFixed(2)} km</span></div>
        <div class="kpi-inline"><span class="kpi-lbl">Subida queda:</span><span class="kpi-val ochre mono">+${progress.remainingAscentM} m</span></div>
        <div class="kpi-inline"><span class="kpi-lbl">Bajada queda:</span><span class="kpi-val mono">-${progress.remainingDescentM} m</span></div>
        <div class="kpi-inline"><span class="kpi-lbl">Altitud:</span><span class="kpi-val pine mono">${progress.currentEle} m</span></div>
        <div class="kpi-inline"><span class="kpi-lbl">Progreso:</span><span class="kpi-val teal mono">${progress.progressPct}%</span></div>
      `;
    } else {
      const durH = Math.floor(s.durationMin / 60);
      const durM = s.durationMin % 60;
      const durStr = durH > 0 ? `${durH}h ${durM}m` : `${durM} min`;
      const hrAvgVal = (route.health && route.health.avgHr) || s.avgHr;
      const hrKpiHtml = hrAvgVal
        ? `<div class="kpi-inline"><span class="kpi-lbl">Pulso:</span><span class="kpi-val mono" style="color:#e11d48">❤️ ${hrAvgVal} lpm</span></div>`
        : '';
      kpisEl.innerHTML = `
        <div class="kpi-inline"><span class="kpi-lbl">Dist:</span><span class="kpi-val mono">${s.distanceKm.toFixed(1)} km</span></div>
        <div class="kpi-inline"><span class="kpi-lbl">Desnivel:</span><span class="kpi-val pine mono">+${s.ascentM}m / -${s.descentM}m</span></div>
        <div class="kpi-inline"><span class="kpi-lbl">Cota:</span><span class="kpi-val mono">${s.minEle}–${s.maxEle} m</span></div>
        <div class="kpi-inline"><span class="kpi-lbl">Vel. media:</span><span class="kpi-val teal mono">${s.avgSpeedKmh} km/h</span></div>
        <div class="kpi-inline"><span class="kpi-lbl">Máx:</span><span class="kpi-val teal mono">${s.maxSpeedKmh} km/h</span></div>
        <div class="kpi-inline"><span class="kpi-lbl">Tiempo:</span><span class="kpi-val mono">${durStr}</span></div>
        ${hrKpiHtml}
      `;
    }
  }

  /* ========================================================================
     TAB 1: Biblioteca + Place Search + Proximity + Public Libraries + A→B
     ======================================================================== */

  function openAccordion(id) {
    const card = $(id);
    if (card) card.classList.add('open');
  }

  function updateCompactAbLabels() {
    const lblA = $('labelPointA');
    const btnClrA = $('btnClearPointA');
    const refA = state.pointA || state.refPoint;
    if (lblA) {
      if (refA) {
        lblA.textContent = refA.name || `${refA.lat.toFixed(4)}, ${refA.lon.toFixed(4)}`;
        lblA.title = `${refA.name || 'Origen A'} (${refA.lat.toFixed(5)}, ${refA.lon.toFixed(5)})`;
        lblA.style.color = 'var(--ink-primary)';
      } else {
        lblA.textContent = 'Centro del mapa';
        lblA.title = '';
        lblA.style.color = 'var(--ink-secondary)';
      }
    }
    if (btnClrA) btnClrA.style.display = refA ? 'inline-flex' : 'none';

    const lblB = $('labelPointB');
    const btnClrB = $('btnClearPointB');
    if (lblB) {
      if (state.pointB) {
        lblB.textContent = state.pointB.name || `${state.pointB.lat.toFixed(4)}, ${state.pointB.lon.toFixed(4)}`;
        lblB.title = `${state.pointB.name || 'Destino B'} (${state.pointB.lat.toFixed(5)}, ${state.pointB.lon.toFixed(5)})`;
        lblB.style.color = 'var(--ink-primary)';
      } else {
        lblB.textContent = 'Opcional (para buscar/crear A↔B)';
        lblB.title = '';
        lblB.style.color = 'var(--ink-muted)';
      }
    }
    if (btnClrB) btnClrB.style.display = state.pointB ? 'inline-flex' : 'none';
  }

  function setReferencePoint(lat, lon, name, fly = true) {
    state.refPoint = { lat, lon, name };
    state.pointA = { lat, lon, name };
    if ($('refPointStatus')) $('refPointStatus').style.display = 'flex';
    if ($('refPointLabel')) $('refPointLabel').textContent = `◎ ${name} (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
    if ($('inputPointA')) $('inputPointA').value = name;
    updateCompactAbLabels();
    renderMapOverlays();
    renderRoutesList();
    if (fly) map.flyTo([lat, lon], 14, { duration: 0.7 });
  }

  function clearReferencePoint() {
    state.refPoint = null;
    state.pointA = null;
    if ($('refPointStatus')) $('refPointStatus').style.display = 'none';
    if ($('inputPointA')) $('inputPointA').value = '';
    updateCompactAbLabels();
    renderMapOverlays();
    renderRoutesList();
  }

  function setPointA(lat, lon, name, fly = false) {
    state.pointA = { lat, lon, name };
    state.refPoint = { lat, lon, name };
    if ($('inputPointA')) $('inputPointA').value = name;
    if ($('refPointStatus')) $('refPointStatus').style.display = 'flex';
    if ($('refPointLabel')) $('refPointLabel').textContent = `◎ ${name} (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
    updateCompactAbLabels();
    renderMapOverlays();
    renderRoutesList();
    if (fly) map.flyTo([lat, lon], 14, { duration: 0.7 });
    else map.panTo([lat, lon]);
  }

  function clearPointA() {
    clearReferencePoint();
  }

  function setPointB(lat, lon, name) {
    state.pointB = { lat, lon, name };
    if ($('inputPointB')) $('inputPointB').value = name;
    updateCompactAbLabels();
    renderMapOverlays();
    map.panTo([lat, lon]);
  }

  function clearPointB() {
    state.pointB = null;
    if ($('inputPointB')) $('inputPointB').value = '';
    updateCompactAbLabels();
    renderMapOverlays();
  }

  async function handlePlaceSearch(e) {
    if (e) e.preventDefault();
    const q = $('placeSearchInput').value.trim();
    if (!q) return;

    if ($('btnOpenGoogleMapsTerm')) $('btnOpenGoogleMapsTerm').href = window.GeoServices.buildGoogleMapsSearchUrl(q);
    const box = $('placeSearchResults');
    if (!box) return;
    box.innerHTML = '<div style="font-size:12px;color:var(--ink-muted)"><span class="spinner-inline"></span> Buscando ubicación en el mapa...</div>';

    const center = map.getCenter();
    const results = await window.GeoServices.searchPlace(q, center.lat, center.lng);

    if (results.length === 0) {
      box.innerHTML = `
        <div class="status-banner status-warn" style="margin-top:4px;flex-direction:column;align-items:flex-start">
          <span>No encontramos coordenadas exactas en OpenStreetMap para «${escapeHtml(q)}».</span>
          <a href="${window.GeoServices.buildGoogleMapsSearchUrl(q)}" target="_blank" rel="noopener">Abrir directamente en Google Maps ↗</a>
        </div>`;
      return;
    }

    // Position the first result automatically as A/ref
    const top = results[0];
    setReferencePoint(top.lat, top.lon, top.name, true);
    if ($('btnOpenGoogleMapsTerm')) $('btnOpenGoogleMapsTerm').href = window.GeoServices.buildGoogleMapsSearchUrl(top.name, top.lat, top.lon);

    box.innerHTML = results
      .map(
        (r, i) => `
        <div class="place-item" data-idx="${i}">
          <div style="min-width:0">
            <div class="place-name">${escapeHtml(r.name)}</div>
            <div class="place-sub">${escapeHtml(r.subtitle)} · ${escapeHtml(r.source)}</div>
          </div>
          <div style="display:flex;gap:4px;flex-shrink:0">
            <button type="button" class="btn btn-primary btn-sm" data-action="ref" data-idx="${i}" style="padding:3px 7px;font-size:11px">Ir</button>
            <button type="button" class="btn btn-secondary btn-sm" data-action="short" data-idx="${i}" style="padding:3px 6px;font-size:11px" title="Añadir a ruta corta">🚶</button>
            <button type="button" class="btn btn-secondary btn-sm" data-action="setA" data-idx="${i}" style="padding:3px 6px;font-size:11px" title="Usar como Origen A">A</button>
            <button type="button" class="btn btn-secondary btn-sm" data-action="setB" data-idx="${i}" style="padding:3px 6px;font-size:11px" title="Usar como Destino B">B</button>
          </div>
        </div>`
      )
      .join('');

    box.querySelectorAll('button[data-action]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const r = results[Number(btn.dataset.idx)];
        if (btn.dataset.action === 'ref') {
          setReferencePoint(r.lat, r.lon, r.name, true);
          toast(`Centrado en ${r.name} (fijado como A).`);
        } else if (btn.dataset.action === 'short') {
          addItemToShortRoute({ name: r.name, lat: r.lat, lon: r.lon, description: r.subtitle || '', category: 'historia' });
        } else if (btn.dataset.action === 'setA') {
          setPointA(r.lat, r.lon, r.name, true);
          toast(`Origen A fijado en ${r.name}.`);
        } else if (btn.dataset.action === 'setB') {
          setPointB(r.lat, r.lon, r.name);
          toast(`Destino B fijado en ${r.name}.`);
        }
      });
    });

    box.querySelectorAll('.place-item').forEach((row) => {
      row.addEventListener('click', () => {
        const r = results[Number(row.dataset.idx)];
        setReferencePoint(r.lat, r.lon, r.name, true);
      });
    });
  }

  function getPublicRouteColor(idx) {
    return MULTI_ROUTE_COLORS[idx % MULTI_ROUTE_COLORS.length];
  }

  function buildPublicRoutePinIcon(r, color) {
    const iconTxt = r.selected ? '✓' : (r.activity === 'bici' ? '🚴' : '🥾');
    return L.divIcon({
      className: '',
      html: `<div class="public-route-pin ${r.selected ? 'is-selected' : ''}" style="background:${r.selected ? '#10b981' : color}">${iconTxt}</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });
  }

  function buildPublicRoutePopupHtml(r, idx) {
    const color = getPublicRouteColor(idx);
    const actLabel = r.activity === 'bici' ? '🚴 Ciclismo / MTB' : '🥾 Senderismo';
    const diffClass = r.difficulty === 'Alta' ? 'badge-hard' : r.difficulty === 'Media' ? 'badge-mod' : 'badge-easy';
    const circLabel = r.circular ? '🔄 Circular' : '➡ Lineal';

    const metaBits = [];
    if (r.ref) metaBits.push(`Ref. ${escapeHtml(r.ref)}`);
    if (r.networkLabel) metaBits.push(escapeHtml(r.networkLabel));
    else if (r.operator) metaBits.push(escapeHtml(r.operator));

    const extraFacts = [];
    if (r.from && r.to) extraFacts.push(`🗺 ${escapeHtml(r.from)} → ${escapeHtml(r.to)}`);
    if (r.surface) extraFacts.push(`🪨 Firme: ${escapeHtml(r.surface)}`);
    if (r.symbol) extraFacts.push(`🚩 ${escapeHtml(r.symbol)}`);
    if (r.duration) extraFacts.push(`⏱ ${escapeHtml(r.duration)}`);
    if (r.ascent) extraFacts.push(`↗ +${escapeHtml(r.ascent)} m`);

    const links = [];
    if (r.website) links.push(`<a href="${escapeAttr(r.website)}" target="_blank" rel="noopener">Web ↗</a>`);
    if (r.wikiUrl) links.push(`<a href="${escapeAttr(r.wikiUrl)}" target="_blank" rel="noopener">Wikipedia ↗</a>`);
    if (r.osmUrl) links.push(`<a href="${escapeAttr(r.osmUrl)}" target="_blank" rel="noopener">OSM ↗</a>`);

    const comments = Array.isArray(r.comments) ? r.comments.filter((cm) => cm && cm.text) : [];
    const commentsHtml = comments.length
      ? `<div class="popup-comments-box">
          <div style="font-weight:700;margin-bottom:3px;color:var(--ink-primary)">💬 Comentarios e información (${comments.length}):</div>
          ${comments
            .map(
              (cm) => `<div style="margin-bottom:4px"><strong>${escapeHtml(cm.author || 'OSM')}</strong>${cm.date ? ` (${escapeHtml(cm.date)})` : ''}: ${escapeHtml(cm.text)}</div>`
            )
            .join('')}
        </div>`
      : '';

    const selBtnClass = r.selected ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm';
    const selBtnText = r.selected ? '✓ Seleccionada (Quitar)' : '➕ Seleccionar ruta';

    return `
      <div class="popup-card">
        <div class="popup-cat" style="color:${color}">${actLabel}${metaBits.length ? ` · ${metaBits.join(' · ')}` : ''}</div>
        <div class="popup-title">${escapeHtml(r.name)}</div>
        <div class="popup-pill-row">
          <span class="popup-pill mono">📏 ${r.distanceKm} km</span>
          <span class="badge ${diffClass}" style="font-size:10.5px;padding:2px 7px">${escapeHtml(r.difficulty || 'Media')}</span>
          <span class="popup-pill">${circLabel}</span>
          <span class="popup-pill mono">📍 a ${r.proximityKm} km</span>
          <span class="popup-pill mono">${r.trackPoints || (r.track ? r.track.length : 0)} pts</span>
        </div>
        <div class="popup-desc">${escapeHtml(r.description || 'Ruta pública de OpenStreetMap.')}</div>
        ${extraFacts.length ? `<div class="popup-meta" style="color:var(--ink-primary)">${extraFacts.join(' · ')}</div>` : ''}
        ${links.length ? `<div class="popup-meta">${links.join(' · ')}</div>` : ''}
        ${commentsHtml}
        <div style="display:flex;gap:5px;margin-top:6px">
          <button type="button" class="${selBtnClass}" style="flex:1" onclick="window.__togglePublicRoute(${idx})">
            ${selBtnText}
          </button>
          <button type="button" class="btn btn-ochre btn-sm" onclick="window.__assignSinglePublicRoute(${idx})" title="Guardar y asignar a categoría existente o crear nueva">
            🏷 Categoría
          </button>
        </div>
        <button type="button" class="btn btn-ghost btn-sm btn-block" style="margin-top:4px;font-size:11px" onclick="window.__openPublicRouteDetail(${idx})">
          👁 Guardar y abrir ficha con perfil altimétrico
        </button>
      </div>
    `;
  }

  function updatePublicRoutesSummaryAndBar() {
    const items = state.publicResults || [];
    const selected = items.filter((r) => r.selected);
    const bar = $('publicRoutesMapBar');

    if (bar) {
      if (items.length === 0) {
        bar.style.display = 'none';
        bar.innerHTML = '';
      } else {
        bar.style.display = 'flex';
        bar.innerHTML = `
          <span class="public-map-bar-label">🌐 ${items.length} públicas${selected.length ? ` · <strong style="color:var(--accent-pine)">${selected.length} selec.</strong>` : ''}</span>
          <button type="button" class="btn ${selected.length ? 'btn-primary' : 'btn-secondary'} btn-sm" id="btnMapAssignPubCats" style="padding:4px 9px;font-size:11px" ${selected.length ? '' : 'title="Pulsa una ruta en el mapa para seleccionarla o pulsa aquí para asignar todas"'}>
            🏷 ${selected.length ? `Categorías (${selected.length})` : 'Guardar todas'}
          </button>
          <button type="button" class="btn btn-ghost btn-sm" id="btnMapClearPubRoutes" style="padding:3px 7px;font-size:11px" title="Quitar rutas públicas del mapa">✕</button>
        `;
        const assignBtn = $('btnMapAssignPubCats');
        if (assignBtn) {
          assignBtn.addEventListener('click', () => {
            const target = selected.length > 0 ? selected : items;
            openAssignCategoryModal({
              title: selected.length > 0
                ? `Asignar ${target.length} ruta(s) públicas seleccionadas a categoría(s)`
                : `Guardar las ${target.length} rutas públicas encontradas en categoría(s)`,
              publicItems: target
            });
          });
        }
        const clearBtn = $('btnMapClearPubRoutes');
        if (clearBtn) {
          clearBtn.addEventListener('click', () => clearPublicRoutesFromMap());
        }
      }
    }

    const summaryEl = $('publicSummaryHeader');
    if (summaryEl) {
      summaryEl.textContent = `✓ ${items.length} rutas públicas en el mapa · ${selected.length} seleccionadas:`;
    }
    const assignSelBtn = $('btnAssignSelectedPublicCats');
    if (assignSelBtn) {
      assignSelBtn.disabled = selected.length === 0;
      assignSelBtn.textContent =
        selected.length > 0
          ? `🏷 Asignar ${selected.length} seleccionada(s) a categoría o crear nueva...`
          : '🏷 Marca rutas en el mapa o en la lista para asignar a categoría';
    }
  }

  function clearPublicRoutesFromMap() {
    state.publicResults = [];
    publicRouteMapRefs = [];
    if (publicRoutesLayerGroup) publicRoutesLayerGroup.clearLayers();
    const box = $('publicRoutesBox');
    if (box) {
      const pubSec = box.querySelector('[data-pub-section="1"]');
      if (pubSec) pubSec.remove();
      else if (!box.querySelector('[data-lib-section]')) box.innerHTML = '';
    }
    updatePublicRoutesSummaryAndBar();
  }

  function renderPublicRoutesOnMap(fitBounds = false) {
    if (!publicRoutesLayerGroup) return;
    publicRoutesLayerGroup.clearLayers();
    publicRouteMapRefs = [];

    const items = state.publicResults || [];
    if (items.length === 0) {
      updatePublicRoutesSummaryAndBar();
      return;
    }

    const boundsPts = [];

    items.forEach((r, idx) => {
      if (!Array.isArray(r.track) || r.track.length < 2) return;
      const color = getPublicRouteColor(idx);
      const latlngs = r.track.map((p) => [p.lat, p.lon]);
      latlngs.forEach((ll, i) => {
        if (i === 0 || i === latlngs.length - 1 || i % Math.max(1, Math.floor(latlngs.length / 20)) === 0) {
          boundsPts.push(ll);
        }
      });

      const casing = L.polyline(latlngs, {
        color: '#ffffff',
        weight: r.selected ? 9 : 6,
        opacity: r.selected ? 0.92 : 0.45,
        lineJoin: 'round',
        interactive: false
      }).addTo(publicRoutesLayerGroup);

      const line = L.polyline(latlngs, {
        color: r.selected ? '#10b981' : color,
        weight: r.selected ? 5.5 : 3.8,
        opacity: r.selected ? 0.98 : 0.82,
        dashArray: r.selected ? null : '8 5',
        lineJoin: 'round',
        interactive: false
      }).addTo(publicRoutesLayerGroup);

      // Wide invisible touch-friendly hitbox so clicking anywhere along the trail opens its rich popup
      const hitbox = L.polyline(latlngs, {
        color: '#000000',
        weight: 16,
        opacity: 0.001,
        interactive: true
      })
        .bindTooltip(`${r.selected ? '✓ ' : ''}${r.name} · ${r.distanceKm} km (${r.difficulty || 'Media'})`, { sticky: true })
        .addTo(publicRoutesLayerGroup);

      hitbox.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        if (state.mapPickMode) {
          handleMapCoordinatePick(ev.latlng.lat, ev.latlng.lng);
          return;
        }
        if (state.editor && state.editor.active) {
          handleEditorMapClick(ev.latlng.lat, ev.latlng.lng);
          return;
        }
        L.popup({ maxWidth: 300 })
          .setLatLng(ev.latlng)
          .setContent(buildPublicRoutePopupHtml(r, idx))
          .openOn(map);
      });

      // Clickable badge pin at the start/anchor of the route (like monument markers!)
      const pinPt = r.track[0];
      const pin = L.marker([pinPt.lat, pinPt.lon], {
        icon: buildPublicRoutePinIcon(r, color),
        zIndexOffset: r.selected ? 760 : 680
      })
        .bindTooltip(`${r.selected ? '✓ ' : ''}${r.name} · ${r.distanceKm} km`, { direction: 'top' })
        .bindPopup(() => buildPublicRoutePopupHtml(r, idx), { maxWidth: 300 })
        .addTo(publicRoutesLayerGroup);

      publicRouteMapRefs[idx] = { casing, line, hitbox, pin, color };
    });

    if (fitBounds && boundsPts.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPts), { padding: [36, 48], maxZoom: 14 });
    }

    updatePublicRoutesSummaryAndBar();
  }

  function togglePublicRouteSelection(idx, explicitChecked = null) {
    const r = state.publicResults[idx];
    if (!r) return;
    r.selected = explicitChecked !== null ? Boolean(explicitChecked) : !r.selected;

    // Update sidebar checkbox & card IN PLACE
    const chk = document.querySelector(`input[data-pub-select="${idx}"]`);
    if (chk) {
      chk.checked = r.selected;
      const card = chk.closest('.public-route-card');
      if (card) card.classList.toggle('is-selected', r.selected);
    }

    // Update map polyline, casing, pin & open popup IN PLACE
    const ref = publicRouteMapRefs[idx];
    if (ref) {
      ref.casing.setStyle({ weight: r.selected ? 9 : 6, opacity: r.selected ? 0.92 : 0.45 });
      ref.line.setStyle({
        color: r.selected ? '#10b981' : ref.color,
        weight: r.selected ? 5.5 : 3.8,
        opacity: r.selected ? 0.98 : 0.82,
        dashArray: r.selected ? null : '8 5'
      });
      if (r.selected) {
        ref.casing.bringToFront();
        ref.line.bringToFront();
        ref.hitbox.bringToFront();
      }
      ref.pin.setIcon(buildPublicRoutePinIcon(r, ref.color));
      ref.pin.setZIndexOffset(r.selected ? 760 : 680);
      ref.pin.setTooltipContent(`${r.selected ? '✓ ' : ''}${r.name} · ${r.distanceKm} km`);
      ref.hitbox.setTooltipContent(`${r.selected ? '✓ ' : ''}${r.name} · ${r.distanceKm} km (${r.difficulty || 'Media'})`);

      const freshHtml = buildPublicRoutePopupHtml(r, idx);
      if (ref.pin.isPopupOpen()) ref.pin.setPopupContent(freshHtml);
      if (ref.hitbox.isPopupOpen()) ref.hitbox.setPopupContent(freshHtml);
    }

    updatePublicRoutesSummaryAndBar();
  }

  function focusPublicRouteOnMap(idx) {
    const r = state.publicResults[idx];
    const ref = publicRouteMapRefs[idx];
    if (!r || !ref) return;
    const bounds = ref.line.getBounds();
    if (bounds && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [46, 56], maxZoom: 15 });
    }
    setTimeout(() => {
      ref.pin.openPopup();
    }, 180);
    if (window.innerWidth <= 920) closeSidebarPanel();
  }

  window.__togglePublicRoute = (idx) => togglePublicRouteSelection(idx);
  window.__assignSinglePublicRoute = (idx) => {
    const r = state.publicResults[idx];
    if (!r) return;
    openAssignCategoryModal({
      title: `Asignar «${r.name}» a categoría(s) o crear nueva`,
      publicItems: [r]
    });
  };
  window.__openPublicRouteDetail = async (idx) => {
    const r = state.publicResults[idx];
    if (!r) return;
    map.closePopup();
    await loadPublicRouteIntoLibrary(r, null, false);
  };

  function renderPublicRoutesSidebar(linksHtml) {
    const box = $('publicRoutesBox');
    const items = state.publicResults || [];
    if (!box) return;
    const prevPub = box.querySelector('[data-pub-section="1"]');
    if (prevPub) prevPub.remove();
    if (items.length === 0) {
      return;
    }

    const selected = items.filter((r) => r.selected);
    const section = document.createElement('div');
    section.dataset.pubSection = '1';
    section.style.marginBottom = '6px';

    section.innerHTML =
      `<div style="margin-bottom:6px">
        <div id="publicSummaryHeader" style="font-size:11.5px;font-weight:700;color:var(--accent-pine);margin-bottom:5px">
          ✓ ${items.length} rutas públicas en el mapa · ${selected.length} seleccionadas:
        </div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px">
          <button type="button" class="btn btn-secondary btn-sm" id="btnPubSelectAll" style="padding:3px 7px;font-size:11px">Todas</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnPubSelectNone" style="padding:3px 7px;font-size:11px">Ninguna</button>
          <button type="button" class="btn btn-ochre btn-sm" id="btnPubViewOnMap" style="padding:3px 7px;font-size:11px">🗺 Ver en mapa</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btnPubClearMap" style="padding:3px 7px;font-size:11px" title="Quitar del mapa">✕ Quitar</button>
        </div>
        <button type="button" class="btn btn-primary btn-sm btn-block" id="btnAssignSelectedPublicCats" ${selected.length === 0 ? 'disabled' : ''}>
          ${selected.length > 0 ? `🏷 Asignar ${selected.length} seleccionada(s) a categoría o crear nueva...` : '🏷 Marca rutas en el mapa o en la lista para asignar a categoría'}
        </button>
      </div>` +
      items
        .map((r, idx) => {
          const color = getPublicRouteColor(idx);
          const snippet = r.description && r.description.length > 92 ? r.description.slice(0, 89) + '…' : (r.description || '');
          return `
          <div class="public-route-card ${r.selected ? 'is-selected' : ''}" style="--pub-color:${color}" data-focus-public="${idx}">
            <div class="public-route-head">
              <label style="display:flex;align-items:flex-start;gap:6px;flex:1;cursor:pointer" onclick="event.stopPropagation()">
                <input type="checkbox" data-pub-select="${idx}" ${r.selected ? 'checked' : ''} style="margin-top:2px;accent-color:var(--accent-pine)" />
                <span class="public-route-title">${r.activity === 'bici' ? '🚴' : '🥾'} ${escapeHtml(r.name)}</span>
              </label>
              <span class="prox-pill mono">${r.distanceKm} km</span>
            </div>
            <div class="public-route-meta mono">
              ${escapeHtml(r.difficulty || 'Media')} · ${r.circular ? 'Circular' : 'Lineal'} · ${r.distAKm !== undefined && r.distBKm !== undefined ? `A ${r.distAKm} km · B ${r.distBKm} km` : `a ${r.proximityKm} km`} · ${r.trackPoints || r.track.length} pts${r.comments && r.comments.length ? ` · 💬 ${r.comments.length}` : ''}
            </div>
            ${snippet ? `<div style="font-size:11px;color:var(--ink-secondary);line-height:1.35;margin-bottom:4px">${escapeHtml(snippet)}</div>` : ''}
          </div>`;
        })
        .join('') +
      (linksHtml || '');

    box.appendChild(section);

    const btnAll = section.querySelector('#btnPubSelectAll');
    if (btnAll) {
      btnAll.addEventListener('click', () => {
        state.publicResults.forEach((_, i) => togglePublicRouteSelection(i, true));
      });
    }
    const btnNone = section.querySelector('#btnPubSelectNone');
    if (btnNone) {
      btnNone.addEventListener('click', () => {
        state.publicResults.forEach((_, i) => togglePublicRouteSelection(i, false));
      });
    }
    const btnViewMap = section.querySelector('#btnPubViewOnMap');
    if (btnViewMap) {
      btnViewMap.addEventListener('click', () => {
        renderPublicRoutesOnMap(true);
        if (window.innerWidth <= 920) closeSidebarPanel();
      });
    }
    const btnClear = section.querySelector('#btnPubClearMap');
    if (btnClear) {
      btnClear.addEventListener('click', () => clearPublicRoutesFromMap());
    }
    const btnAssignSel = section.querySelector('#btnAssignSelectedPublicCats');
    if (btnAssignSel) {
      btnAssignSel.addEventListener('click', () => {
        const sel = state.publicResults.filter((r) => r.selected);
        if (sel.length === 0) return toast('Marca al menos una ruta en el mapa o en la lista.');
        openAssignCategoryModal({
          title: `Asignar ${sel.length} ruta(s) públicas seleccionadas a categoría(s) o crear nueva`,
          publicItems: sel
        });
      });
    }

    section.querySelectorAll('input[data-pub-select]').forEach((chk) => {
      chk.addEventListener('change', () => {
        togglePublicRouteSelection(Number(chk.dataset.pubSelect), chk.checked);
      });
    });

    section.querySelectorAll('.public-route-card[data-focus-public]').forEach((card) => {
      card.addEventListener('click', () => {
        focusPublicRouteOnMap(Number(card.dataset.focusPublic));
      });
    });
  }

  function clearNearbyLibrarySearchResults(silent = false) {
    if (state.nearbyLibRouteIds && state.nearbyLibRouteIds.size > 0) {
      state.nearbyLibRouteIds.forEach((rid) => {
        if (rid !== state.activeRouteId) {
          state.selectedMapRouteIds.delete(rid);
        }
      });
      state.nearbyLibRouteIds.clear();
      if (!silent) {
        renderMultiRoutesOnMap();
        renderRoutesList();
        updateMapSelectionBar();
      }
    }
  }

  function askSearchListMode() {
    const box = $('publicRoutesBox');
    const hasExisting =
      (Array.isArray(state.publicResults) && state.publicResults.length > 0) ||
      (state.nearbyLibRouteIds && state.nearbyLibRouteIds.size > 0) ||
      (state.builtAbRouteIds && state.builtAbRouteIds.size > 0) ||
      Boolean(box && box.querySelector('.public-route-card'));
    if (!hasExisting) return 'reset';
    return confirm(
      'Ya hay resultados en la lista.\n\n' +
      'Aceptar → Añadir a la lista actual\n' +
      'Cancelar → Resetear lista y mostrar solo la nueva búsqueda'
    )
      ? 'append'
      : 'reset';
  }

  function clearBuiltAbResults(silent = false) {
    if (state.builtAbRouteIds && state.builtAbRouteIds.size > 0) {
      state.builtAbRouteIds.forEach((rid) => {
        if (rid !== state.activeRouteId) state.selectedMapRouteIds.delete(rid);
      });
      state.builtAbRouteIds.clear();
      if (!silent) {
        renderMultiRoutesOnMap();
        renderRoutesList();
        updateMapSelectionBar();
      }
    }
  }

  function renderUnifiedLibraryCards(matches, opts = {}) {
    const box = $('publicRoutesBox');
    if (!box) return;
    const { titleHtml = '', append = false, builtMode = false } = opts;
    const section = document.createElement('div');
    section.dataset.libSection = builtMode ? 'built' : 'nearby';
    section.style.marginBottom = '6px';
    section.innerHTML =
      `<div style="margin-bottom:6px">
        <div style="font-size:11.5px;font-weight:700;color:${builtMode ? 'var(--accent-pine)' : 'var(--accent-ochre)'};margin-bottom:5px">
          ${titleHtml}
        </div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px">
          <button type="button" class="btn btn-ochre btn-sm" data-lib-fit="1" style="padding:3px 7px;font-size:11px">🗺 Ver en mapa</button>
          <button type="button" class="btn btn-secondary btn-sm" data-lib-assign-all="1" style="padding:3px 7px;font-size:11px">🏷 Asignar todas</button>
          <button type="button" class="btn btn-ghost btn-sm" data-lib-clear="1" style="padding:3px 7px;font-size:11px">✕ Quitar</button>
        </div>
      </div>` +
      matches
        .map((m) => {
          const route = m.route;
          const col = route.id === state.activeRouteId ? '#dc2626' : getMultiRouteColor(route.id);
          const analyzed = route.analyzed || window.GPXEngine.analyzeTrack(route.track || [], route.activity || 'senderismo');
          const s = analyzed.stats;
          const tags = Array.isArray(m.tags) && m.tags.length ? m.tags : (Array.isArray(route.buildTags) ? route.buildTags : []);
          const tagsHtml = tags.length
            ? `<div style="display:flex;gap:3px;flex-wrap:wrap;margin:3px 0">${tags.map((t) => `<span style="font-size:9.5px;font-weight:700;padding:1px 5px;border-radius:99px;background:var(--accent-pine-soft,#e6f4ee);color:var(--accent-pine)">${escapeHtml(t)}</span>`).join('')}</div>`
            : '';
          const metaLine = m.distAKm !== undefined && m.distBKm !== undefined
            ? `A ${m.distAKm} km de A · A ${m.distBKm} km de B · +${s.ascentM} m`
            : builtMode
              ? `+${s.ascentM} m · ${s.durationMin} min · ${escapeHtml(route.source || '')}`
              : `A ${m.proxKm} km · ${escapeHtml(route.difficulty)} · +${s.ascentM} m · 📍 ${(route.pois || []).length} · 💬 ${(route.comments || []).length}`;
          return `
            <div class="public-route-card" style="--pub-color:${col}" data-lib-nearby-id="${escapeAttr(route.id)}">
              <div class="public-route-head">
                <div class="public-route-title">${route.activity === 'bici' ? '🚴' : route.activity === 'correr' ? '🏃' : '🥾'} ${escapeHtml(route.name)}</div>
                <span class="prox-pill mono">${(m.distKm ?? s.distanceKm).toFixed(1)} km</span>
              </div>
              ${tagsHtml}
              <div class="public-route-meta mono">${metaLine}</div>
              <div style="display:flex;gap:5px">
                <button type="button" class="btn btn-danger btn-sm" style="flex:1;background:#dc2626;padding:3px 7px;font-size:11px" data-lib-activate="${escapeAttr(route.id)}">★ Activar</button>
                <button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;font-size:11px" data-lib-info="${escapeAttr(route.id)}">👁 Ver mapa</button>
                <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 7px;font-size:11px" data-lib-cat="${escapeAttr(route.id)}" title="Asignar a categoría">🏷</button>
              </div>
            </div>`;
        })
        .join('');

    if (!append) box.innerHTML = '';
    box.appendChild(section);

    const fitBtn = section.querySelector('[data-lib-fit]');
    if (fitBtn) {
      fitBtn.addEventListener('click', () => {
        fitAllVisibleRoutesOnMap();
        if (window.innerWidth <= 920) closeSidebarPanel();
      });
    }
    const assignAllBtn = section.querySelector('[data-lib-assign-all]');
    if (assignAllBtn) {
      assignAllBtn.addEventListener('click', () => {
        openAssignCategoryModal({
          title: `Asignar ${matches.length} ruta(s) a categoría(s)`,
          routeIds: matches.map((m) => m.route.id)
        });
      });
    }
    const clearBtn = section.querySelector('[data-lib-clear]');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        section.remove();
        if (builtMode) clearBuiltAbResults(false);
        else clearNearbyLibrarySearchResults(false);
      });
    }

    section.querySelectorAll('button[data-lib-activate]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectRoute(btn.dataset.libActivate, true);
        switchTab('detail');
      });
    });
    section.querySelectorAll('button[data-lib-info]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const r = getRouteById(btn.dataset.libInfo);
        if (!r) return;
        const pts = (r.analyzed && r.analyzed.points) || r.track || [];
        if (pts.length) {
          const b = L.latLngBounds(pts.map((p) => [p.lat, p.lon]));
          map.fitBounds(b, { padding: [46, 56], maxZoom: 15 });
        }
        showMapRouteInfoCard(r, r.id === state.activeRouteId ? '#dc2626' : getMultiRouteColor(r.id), r.id === state.activeRouteId);
        if (window.innerWidth <= 920) closeSidebarPanel();
      });
    });
    section.querySelectorAll('button[data-lib-cat]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const r = getRouteById(btn.dataset.libCat);
        if (!r) return;
        openAssignCategoryModal({ title: `Categorías de «${r.name}»`, routeIds: [r.id] });
      });
    });
  }

  function handleSearchLibraryNearby() {
    const listMode = askSearchListMode();
    if (listMode === 'reset') {
      clearPublicRoutesFromMap();
      clearNearbyLibrarySearchResults(true);
      clearBuiltAbResults(true);
      if ($('publicRoutesBox')) $('publicRoutesBox').innerHTML = '';
    }

    const ptA = state.pointA || state.refPoint || { lat: map.getCenter().lat, lon: map.getCenter().lng, name: 'Centro del mapa' };
    const ptB = state.pointB || null;
    const radiusKm = state.proxRadiusKm;
    const minDistKm = state.minDistKm;
    const maxDistKm = state.maxDistKm;
    const activity = $('publicActSelect') ? $('publicActSelect').value : 'all';
    const box = $('publicRoutesBox');

    let matches = [];
    if (ptB) {
      const tolKm = Math.max(1.5, Math.min(radiusKm, 3.0));
      matches = window.GeoServices.findLocalRoutesBetween(getAllRoutes(), ptA, ptB, tolKm)
        .filter((m) => {
          const d = m.route.analyzed.stats.distanceKm;
          if (d < minDistKm || d > maxDistKm) return false;
          if (activity !== 'all' && m.route.activity !== activity) return false;
          return true;
        })
        .map((m) => ({
          route: m.route,
          distKm: m.route.analyzed.stats.distanceKm,
          distAKm: m.distAKm,
          distBKm: m.distBKm,
          proxKm: m.scoreKm
        }));
    } else {
      matches = getAllRoutes()
        .map((r) => ({
          route: r,
          proxKm: window.GeoServices.minDistanceToRouteKm(r, ptA.lat, ptA.lon),
          distKm: r.analyzed.stats.distanceKm
        }))
        .filter((x) => {
          if (x.proxKm > radiusKm) return false;
          if (x.distKm < minDistKm || x.distKm > maxDistKm) return false;
          if (activity !== 'all' && x.route.activity !== activity) return false;
          return true;
        })
        .sort((a, b) => a.proxKm - b.proxKm);
    }

    if (matches.length === 0) {
      renderMultiRoutesOnMap();
      renderRoutesList();
      updateMapSelectionBar();
      if (box) {
        const msg = ptB
          ? `No hay rutas en tu biblioteca que pasen por A (${escapeHtml(ptA.name)}) y B (${escapeHtml(ptB.name)}) en cualquier sentido con esos filtros.`
          : `No hay rutas en tu biblioteca entre ${minDistKm} y ${maxDistKm} km en un radio de ${radiusKm} km de ${escapeHtml(ptA.name)}.`;
        const warn = document.createElement('div');
        warn.className = 'status-banner status-warn';
        warn.style.marginTop = '4px';
        warn.textContent = msg;
        if (listMode === 'reset') box.innerHTML = '';
        box.appendChild(warn);
      }
      return;
    }

    matches.forEach(({ route }) => {
      state.selectedMapRouteIds.add(route.id);
      state.nearbyLibRouteIds.add(route.id);
      getMultiRouteColor(route.id);
    });

    renderMultiRoutesOnMap();
    renderRoutesList();
    updateMapSelectionBar();
    fitAllVisibleRoutesOnMap();

    const titleHtml = ptB
      ? `📚 ${matches.length} ruta(s) en biblioteca por A ↔ B:`
      : `📚 ${matches.length} ruta(s) de tu biblioteca a ≤ ${radiusKm} km (${escapeHtml(ptA.name)}):`;
    renderUnifiedLibraryCards(matches, { titleHtml, append: listMode === 'append', builtMode: false });

    toast(
      ptB
        ? `📚 ${matches.length} ruta(s) de biblioteca pasan por A y B.`
        : `📚 ${matches.length} ruta(s) de la biblioteca mostradas en el mapa.`
    );
  }

  function resetLibrarySearchAndFilters() {
    // 1. Clear text filter, category filter & sort
    state.searchQuery = '';
    if ($('routeSearch')) $('routeSearch').value = '';
    if ($('advFilterValNum')) $('advFilterValNum').value = '';
    if ($('advFilterValDate')) $('advFilterValDate').value = '';
    if ($('catFilterText')) $('catFilterText').value = '';
    state.routeActivityFilter = 'all';
    if ($('routeActivityFilter')) $('routeActivityFilter').value = 'all';
    state.activeCategoryGroup = 'general';
    state.activeFilter = 'Todas';
    state.sortBy = 'default';
    state.sortDir = 'asc';
    if ($('routeSortBy')) $('routeSortBy').value = 'default';
    if ($('btnRouteSortDir')) $('btnRouteSortDir').textContent = '↑';

    // 2. Clear reference point & place search
    state.refPoint = null;
    if ($('placeSearchInput')) $('placeSearchInput').value = '';
    if ($('placeSearchResults')) $('placeSearchResults').innerHTML = '';
    if ($('placeResultsBox')) $('placeResultsBox').innerHTML = '';
    if ($('refPointStatus')) $('refPointStatus').style.display = 'none';
    state.proxRadiusKm = 10;
    state.minDistKm = 0;
    state.maxDistKm = 50;
    if ($('proxRadiusRange')) $('proxRadiusRange').value = '10';
    if ($('proxRadiusVal')) $('proxRadiusVal').textContent = '10 km';
    if ($('distMinInput')) $('distMinInput').value = '0';
    if ($('distMaxInput')) $('distMaxInput').value = '50';
    if ($('publicActSelect')) $('publicActSelect').value = 'all';
    if ($('abRoutePref')) $('abRoutePref').value = 'all';

    // 3. Clear A & B points and unified search results
    state.pointA = null;
    state.pointB = null;
    if ($('inputPointA')) $('inputPointA').value = '';
    if ($('inputPointB')) $('inputPointB').value = '';
    if ($('labelPointA')) {
      $('labelPointA').textContent = 'Centro del mapa';
      $('labelPointA').title = '';
    }
    if ($('labelPointB')) {
      $('labelPointB').textContent = 'Opcional (para buscar/crear A↔B)';
      $('labelPointB').title = '';
    }
    if ($('btnClearPointA')) $('btnClearPointA').style.display = 'none';
    if ($('btnClearPointB')) $('btnClearPointB').style.display = 'none';
    if ($('abResultsBox')) $('abResultsBox').innerHTML = '';

    // 4. Empty all discovered route lists & map search overlays
    clearPublicRoutesFromMap();
    clearNearbyLibrarySearchResults(true);
    clearBuiltAbResults(true);
    if ($('publicRoutesBox')) $('publicRoutesBox').innerHTML = '';

    state.tourStart = null;
    state.tourCandidates = [];
    if (tourCandidateLayerGroup) tourCandidateLayerGroup.clearLayers();
    if ($('tourResultsBox')) $('tourResultsBox').innerHTML = '';
    if ($('tourStartStatus')) $('tourStartStatus').textContent = 'Salida: punto de referencia o centro del mapa';

    // 4b. Clear advanced rule filters and selected multi-routes (active route stays active)
    state.advFilters = [];
    renderAdvFilterChips();
    state.selectedMapRouteIds.clear();

    // 5. Re-render overlays, category chips & library list
    renderMapOverlays();
    renderMultiRoutesOnMap();
    renderCategoryChips();
    renderRoutesList();
    updateMapSelectionBar();
    toast('↺ Filtros y rutas seleccionadas reseteados (la ruta activa se mantiene).');
  }

  async function handleSearchPublicRoutes() {
    const listMode = askSearchListMode();
    if (listMode === 'reset') {
      clearNearbyLibrarySearchResults(true);
      clearBuiltAbResults(true);
      state.publicResults = [];
      if ($('publicRoutesBox')) $('publicRoutesBox').innerHTML = '';
    }

    const ptA = state.pointA || state.refPoint || { lat: map.getCenter().lat, lon: map.getCenter().lng, name: 'Centro del mapa' };
    const ptB = state.pointB || null;
    const radiusKm = state.proxRadiusKm;
    const minDistKm = state.minDistKm;
    const maxDistKm = state.maxDistKm;
    const activity = $('publicActSelect') ? $('publicActSelect').value : 'all';

    const box = $('publicRoutesBox');
    let statusEl = document.createElement('div');
    statusEl.style.fontSize = '12px';
    statusEl.style.color = 'var(--ink-muted)';
    if (listMode === 'reset' && box) box.innerHTML = '';
    if (box) box.appendChild(statusEl);
    const setPubStatus = (msg) => {
      statusEl.innerHTML = `<span class="spinner-inline"></span> ${escapeHtml(msg)}`;
    };
    setPubStatus(
      ptB
        ? `Consultando rutas públicas OSM por A y B...`
        : `Consultando bibliotecas públicas en radio ${radiusKm} km...`
    );

    const extLinks = window.GeoServices.getExternalLibraryLinks(ptA.lat, ptA.lon, ptA.name);
    const linksHtml = `
      <div class="ext-links-row">
        ${extLinks.map((l) => `<a class="ext-link-pill" href="${l.url}" target="_blank" rel="noopener">${escapeHtml(l.label)} ↗</a>`).join('')}
      </div>`;

    try {
      const rawItems = ptB
        ? await window.GeoServices.searchPublicRoutesBetween(ptA, ptB, setPubStatus, {
            activity,
            minDistKm,
            maxDistKm,
            toleranceKm: Math.max(1.5, Math.min(radiusKm, 3.5))
          })
        : await window.GeoServices.searchPublicRoutes({
            lat: ptA.lat,
            lon: ptA.lon,
            radiusKm,
            minDistKm,
            maxDistKm,
            activity,
            onStatus: setPubStatus
          });
      if (statusEl.parentNode) statusEl.remove();

      const newItems = rawItems.map((it) => ({ ...it, selected: false }));
      if (listMode === 'append') {
        const seenKeys = new Set((state.publicResults || []).map((x) => x.osmId || x.id));
        const deduped = newItems.filter((it) => !seenKeys.has(it.osmId || it.id));
        state.publicResults = [...(state.publicResults || []), ...deduped];
      } else {
        state.publicResults = newItems;
      }

      if (newItems.length === 0) {
        renderPublicRoutesOnMap(false);
        const warnDiv = document.createElement('div');
        warnDiv.innerHTML = `
          <div class="status-banner status-warn" style="margin-top:4px">
            ${ptB ? 'No se encontraron rutas públicas OSM entre A y B con esos filtros.' : `No se encontraron relaciones OSM entre ${minDistKm} y ${maxDistKm} km en un radio de ${radiusKm} km.`}
          </div>
          ${linksHtml}`;
        if (box) box.appendChild(warnDiv);
        return;
      }

      renderPublicRoutesSidebar(linksHtml);
      renderPublicRoutesOnMap(true);
      updateMapSelectionBar();
      toast(`🌐 ${newItems.length} rutas públicas mostradas en el mapa.`);
    } catch (err) {
      if (statusEl.parentNode) statusEl.remove();
      if (listMode === 'reset') state.publicResults = [];
      try { renderPublicRoutesOnMap(false); } catch (_) {}
      if (box) {
        const errDiv = document.createElement('div');
        errDiv.innerHTML = `
          <div class="status-banner status-err" style="margin-top:4px;flex-direction:column;align-items:flex-start;gap:6px">
            <span>${escapeHtml(err.message)}</span>
            <button type="button" class="btn btn-secondary btn-sm" id="btnRetryPublicSearch">🔄 Reintentar consulta</button>
          </div>
          ${linksHtml}`;
        box.appendChild(errDiv);
        const retryBtn = $('btnRetryPublicSearch');
        if (retryBtn) retryBtn.addEventListener('click', handleSearchPublicRoutes);
      }
    }
  }

  async function loadPublicRouteIntoLibrary(pubItem, btnEl, silent = false) {
    // Reuse already-imported OSM route if the same osmId was already saved in userRoutes
    if (pubItem.osmId) {
      const existing = state.userRoutes.find((r) => r.osmId === pubItem.osmId);
      if (existing) {
        if (!silent) {
          selectRoute(existing.id, true);
          switchTab('detail');
        }
        return existing;
      }
    }

    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = '⏳ Altitudes...';
    }
    try {
      const enrichedTrack = await window.GeoServices.enrichTrackElevation(pubItem.track);
      const analyzed = window.GPXEngine.analyzeTrack(enrichedTrack, pubItem.activity);
      const computedDifficulty =
        pubItem.difficulty ||
        (analyzed.stats.distanceKm > 20 || analyzed.stats.ascentM > 500
          ? 'Alta'
          : analyzed.stats.distanceKm > 12 || analyzed.stats.ascentM > 250
            ? 'Media'
            : 'Baja');
      const newRoute = {
        id: 'osm-pub-' + pubItem.osmId + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        osmId: pubItem.osmId,
        name: pubItem.name,
        zone: 'Mis Rutas',
        activity: pubItem.activity,
        difficulty: computedDifficulty,
        circular:
          typeof pubItem.circular === 'boolean'
            ? pubItem.circular
            : window.GPXEngine.haversineMeters(
                enrichedTrack[0].lat,
                enrichedTrack[0].lon,
                enrichedTrack[enrichedTrack.length - 1].lat,
                enrichedTrack[enrichedTrack.length - 1].lon
              ) < 350,
        source: `OSM Público (${pubItem.operator || 'OpenStreetMap'})`,
        description: pubItem.description,
        tips: pubItem.symbol
          ? `Señalización OSM: ${pubItem.symbol}. Elevaciones enriquecidas con modelo DEM Open-Meteo.`
          : 'Ruta importada desde la biblioteca pública de OpenStreetMap con elevaciones enriquecidas (Open-Meteo DEM).',
        isUserRoute: true,
        track: enrichedTrack,
        pois: [],
        comments: Array.isArray(pubItem.comments)
          ? pubItem.comments.map((c) => ({ author: c.author || 'OSM', date: c.date || 'OSM', text: c.text }))
          : []
      };
      if (window.GPXEngine && window.GPXEngine.classifyActivityByMetrics) {
        newRoute.activity = window.GPXEngine.classifyActivityByMetrics(newRoute.track, { id: newRoute.id, name: newRoute.name });
      }
      state.userRoutes.unshift(newRoute);
      savePersistedState();
      ensureUserRouteThumbAndPlace(newRoute);
      if (!silent) {
        toast(`Ruta pública cargada: ${newRoute.name}`);
        renderCategoryChips();
        selectRoute(newRoute.id, true);
        switchTab('detail');
      }
      return newRoute;
    } catch (err) {
      if (!silent) toast('Error cargando ruta pública: ' + err.message);
      return null;
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = '⬇ Cargar al mapa';
      }
    }
  }

  /* Two-Point A -> B Search & OSM Pedestrian / Bike Multi-Option Builder */
  async function geocodeQuickEndpoint(which) {
    const input = $(which === 'A' ? 'inputPointA' : 'inputPointB');
    if (!input) return;
    const q = input.value.trim();
    if (!q) return toast('Escribe un lugar o dirección para buscar.');
    const c = map.getCenter();
    const res = await window.GeoServices.searchPlace(q, c.lat, c.lng);
    if (res.length === 0) {
      return toast(`No se encontró «${q}». Prueba tocar 📍.`);
    }
    const top = res[0];
    if (which === 'A') setPointA(top.lat, top.lon, top.name);
    else setPointB(top.lat, top.lon, top.name);
    toast(`Punto ${which} fijado: ${top.name}`);
  }

  async function handleFindRoutesBetweenAB() {
    return handleSearchLibraryNearby();
  }

  async function handleBuildOsmRoute(profile) {
    if (!state.pointA || !state.pointB) {
      return toast('Fija primero A y B (desde el buscador de lugar o tocando 📍).');
    }
    const listMode = askSearchListMode();
    if (listMode === 'reset') {
      clearPublicRoutesFromMap();
      clearNearbyLibrarySearchResults(true);
      clearBuiltAbResults(true);
      if ($('publicRoutesBox')) $('publicRoutesBox').innerHTML = '';
    }
    if (!state.builtAbRouteIds) state.builtAbRouteIds = new Set();

    const pref = $('abRoutePref') ? $('abRoutePref').value : 'all';
    const box = $('publicRoutesBox');
    const statusEl = document.createElement('div');
    statusEl.style.fontSize = '12px';
    statusEl.style.color = 'var(--ink-muted)';
    statusEl.innerHTML = `<span class="spinner-inline"></span> Calculando opciones ${profile === 'bike' ? '+bici' : '+pie'} entre A y B (OSRM + BRouter)...`;
    if (box) box.appendChild(statusEl);

    try {
      const builtRoutes =
        typeof window.GeoServices.buildOsmRoutesMulti === 'function'
          ? await window.GeoServices.buildOsmRoutesMulti(state.pointA, state.pointB, profile, pref)
          : [await window.GeoServices.buildOsmRoute(state.pointA, state.pointB, profile)];
      if (statusEl.parentNode) statusEl.remove();

      const builtMatches = [];
      for (let i = builtRoutes.length - 1; i >= 0; i--) {
        const r = builtRoutes[i];
        state.userRoutes.unshift(r);
        ensureUserRouteThumbAndPlace(r);
        state.selectedMapRouteIds.add(r.id);
        state.builtAbRouteIds.add(r.id);
        getMultiRouteColor(r.id);
      }
      savePersistedState();

      builtRoutes.forEach((r) => {
        const analyzed = window.GPXEngine.analyzeTrack(r.track, r.activity);
        r.analyzed = analyzed;
        builtMatches.push({
          route: r,
          distKm: analyzed.stats.distanceKm,
          tags: r.buildTags || []
        });
      });

      renderUnifiedLibraryCards(builtMatches, {
        titleHtml: `${profile === 'bike' ? '🚴' : '🚶'} ${builtRoutes.length} opción(es) construidas A → B:`,
        append: listMode === 'append',
        builtMode: true
      });
      renderMultiRoutesOnMap();
      renderRoutesList();
      updateMapSelectionBar();

      toast(`${builtRoutes.length} alternativa(s) ${profile === 'bike' ? '+bici' : '+pie'} guardadas y etiquetadas.`);
      selectRoute(builtRoutes[0].id, true);
      if (window.innerWidth <= 920) closeMobileSidebar();
    } catch (err) {
      if (statusEl.parentNode) statusEl.remove();
      if (box) {
        const errDiv = document.createElement('div');
        errDiv.className = 'status-banner status-err';
        errDiv.style.marginTop = '4px';
        errDiv.textContent = `No se pudo calcular la ruta: ${err.message}`;
        box.appendChild(errDiv);
      }
    }
  }

  /* ========================================================================
     Smart Nearby Sightseeing & Shortest Pedestrian Tour (TSP 2-Opt)
     ======================================================================== */

  function setTourStart(lat, lon, name) {
    state.lastSelectedMapPoint = { lat, lon, name: name || 'Punto seleccionado' };
    state.tourStart = state.lastSelectedMapPoint;
    updateTourStartIndicator();
    setReferencePoint(lat, lon, name, true);
  }

  function getEffectiveTourStart() {
    const bounds = map ? map.getBounds() : null;
    // 1. Live GPS position if currently visible on screen
    const gpsLatLng =
      (userGpsMarker && userGpsMarker.getLatLng && userGpsMarker.getLatLng()) ||
      (state.follow && state.follow.lastCoord && { lat: state.follow.lastCoord.lat, lng: state.follow.lastCoord.lon }) ||
      (state.record && state.record.lastRawCoord && { lat: state.record.lastRawCoord.lat, lng: state.record.lastRawCoord.lon }) ||
      null;
    if (gpsLatLng && Number.isFinite(gpsLatLng.lat) && Number.isFinite(gpsLatLng.lng)) {
      if (!bounds || bounds.contains([gpsLatLng.lat, gpsLatLng.lng])) {
        return { lat: gpsLatLng.lat, lon: gpsLatLng.lng, name: '🛰 Posición GPS (en pantalla)' };
      }
    }
    // 2. Last selected point on map if visible on screen
    if (state.lastSelectedMapPoint && Number.isFinite(state.lastSelectedMapPoint.lat) && Number.isFinite(state.lastSelectedMapPoint.lon)) {
      if (!bounds || bounds.contains([state.lastSelectedMapPoint.lat, state.lastSelectedMapPoint.lon])) {
        return {
          lat: state.lastSelectedMapPoint.lat,
          lon: state.lastSelectedMapPoint.lon,
          name: `📍 ${state.lastSelectedMapPoint.name || 'Último punto seleccionado'}`
        };
      }
    }
    // 3. Default: current map center
    const c = map ? map.getCenter() : { lat: 36.7782, lng: -6.3543 };
    return { lat: c.lat, lon: c.lng, name: `🗺 Centro mapa (${c.lat.toFixed(4)}, ${c.lng.toFixed(4)})` };
  }

  function updateTourStartIndicator() {
    const pt = getEffectiveTourStart();
    const st = $('tourStartStatus');
    if (st) st.textContent = `Centro: ${pt.name}`;
    const gm = $('btnPoiCenterGmaps');
    if (gm) gm.href = `https://www.google.com/maps/search/?api=1&query=${pt.lat.toFixed(6)},${pt.lon.toFixed(6)}`;
  }

  function getSelectedPoiCategories() {
    const chks = Array.from(document.querySelectorAll('#poiCategoryCheckboxes .poi-cat-chk'));
    if (chks.length === 0) {
      return ['historia', 'museos', 'mirador', 'naturaleza', 'playa', 'aves', 'gastronomia', 'fuente'];
    }
    return chks.filter((c) => c.checked && !c.disabled).map((c) => c.value);
  }

  function getTourSelectedGroups() {
    const picked = getSelectedPoiCategories();
    return picked.length ? picked : ['historia', 'museos', 'mirador', 'naturaleza', 'playa', 'aves'];
  }

  function getSightGroupMeta(group) {
    const mapMeta = (window.GeoServices && window.GeoServices.SIGHT_GROUP_META) || {};
    return mapMeta[group] || { label: 'Punto de interés', icon: '📍', color: '#1b5e4b' };
  }

  function buildTourCandidateIcon(c) {
    const meta = getSightGroupMeta(c.group);
    const cls = c.selected ? 'tour-cand-pin is-selected' : 'tour-cand-pin is-unselected';
    const bg = c.selected ? meta.color : '#f1f5f9';
    return L.divIcon({
      className: '',
      html: `<div class="${cls}" style="background:${bg}">${meta.icon}</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -16]
    });
  }

  function buildTourCandidatePopupHtml(c, idx) {
    const meta = getSightGroupMeta(c.group);
    const practical = [];
    if (c.openingHours) practical.push(`🕒 ${escapeHtml(c.openingHours)}`);
    if (c.fee) practical.push(`🎟 ${escapeHtml(c.fee)}`);
    if (c.wheelchair) practical.push(`♿ ${escapeHtml(c.wheelchair)}`);
    if (c.address) practical.push(`📍 ${escapeHtml(c.address)}`);

    const links = [];
    if (c.website) links.push(`<a href="${escapeAttr(c.website)}" target="_blank" rel="noopener">Web ↗</a>`);
    if (c.wikiUrl) links.push(`<a href="${escapeAttr(c.wikiUrl)}" target="_blank" rel="noopener">Ficha / Wiki ↗</a>`);

    const comments = Array.isArray(c.extraComments) ? c.extraComments.filter((cm) => cm && cm.text) : [];
    const commentsHtml = comments.length
      ? `<div class="popup-comments-box">
          <div style="font-weight:700;margin-bottom:3px;color:var(--ink-primary)">💬 Comentarios (${comments.length}):</div>
          ${comments
            .map(
              (cm) => `<div style="margin-bottom:4px"><strong>${escapeHtml(cm.author || c.source || 'Nota')}</strong>${cm.date ? ` (${escapeHtml(cm.date)})` : ''}: ${escapeHtml(cm.text)}</div>`
            )
            .join('')}
        </div>`
      : '';

    const isEditing = Boolean(state.editor && state.editor.active);
    const activeRoute = getActiveRoute();
    const hasActiveRoute = Boolean(activeRoute);
    const isActiveShortTour = Boolean(
      activeRoute && (activeRoute.isShortTour || String(activeRoute.id || '').startsWith('tour-'))
    );
    const btnClass = c.selected ? 'btn btn-secondary btn-sm btn-block' : 'btn btn-primary btn-sm btn-block';
    const btnText = c.selected ? '✓ En ruta corta (Quitar)' : '🚶 Añadir a ruta corta';
    const actionBtnHtml = `<div style="display:flex;flex-direction:column;gap:4px;margin-top:6px">
      ${
        isEditing
          ? `<button type="button" class="btn btn-primary btn-sm btn-block" onclick="event.stopPropagation(); window.__useTourCandidateInEditor(${idx})">➕ Asignar a ruta en edición</button>`
          : isActiveShortTour
            ? `<button type="button" class="btn btn-primary btn-sm btn-block" onclick="event.stopPropagation(); window.__addTourCandidateToShortRoute(${idx})">🚶 Añadir a esta ruta corta</button>`
            : `<button type="button" class="${btnClass}" onclick="event.stopPropagation(); window.__toggleTourCandidate(${idx})">${btnText}</button>`
      }
      ${
        hasActiveRoute && !isEditing
          ? `<button type="button" class="btn btn-ochre btn-sm btn-block" onclick="event.stopPropagation(); window.__addTourCandidateToActiveRoute(${idx})">📌 Añadir a ruta activa</button>`
          : ''
      }
      <button type="button" class="btn btn-secondary btn-sm btn-block" onclick="event.stopPropagation(); window.__addTourCandidateToLibrary(${idx})">⭐ Añadir a biblioteca POI</button>
    </div>`;

    return `
      <div class="popup-card">
        <div class="popup-cat" style="color:${meta.color}">${meta.icon} ${escapeHtml(meta.label)}</div>
        ${c.photo ? `<img class="popup-photo-img" src="${escapeAttr(c.photo)}" alt="${escapeAttr(c.name)}" />` : ''}
        <div class="popup-title">${escapeHtml(c.name)}</div>
        <div class="popup-meta mono" style="margin-bottom:4px">
          ${escapeHtml(c.subType || '')} · a ${c.distFromStartKm} km · ${escapeHtml(c.source || 'OSM')}
        </div>
        <div class="popup-desc">${escapeHtml(c.description || 'Sin descripción adicional.')}</div>
        ${practical.length ? `<div class="popup-meta" style="color:var(--ink-primary)">${practical.join(' · ')}</div>` : ''}
        ${links.length ? `<div class="popup-meta">${links.join(' · ')}</div>` : ''}
        ${commentsHtml}
        ${actionBtnHtml}
      </div>
    `;
  }

  function renderTourCandidateMarkers(fitBounds = false) {
    if (!tourCandidateLayerGroup) return;
    tourCandidateLayerGroup.clearLayers();
    tourCandidateMarkers = [];
    if (state.poisScreenVisible === false) return;

    const cands = state.tourCandidates || [];
    if (cands.length === 0) return;

    const boundsPts = [];
    const startPt = getEffectiveTourStart();
    if (!state.poiScreenFilterActive && startPt && Number.isFinite(startPt.lat) && Number.isFinite(startPt.lon)) {
      boundsPts.push([startPt.lat, startPt.lon]);
    }

    cands.forEach((c, idx) => {
      if (!Number.isFinite(c.lat) || !Number.isFinite(c.lon)) return;
      if (state.poiScreenFilterActive && !(state.selectedMapPoiUids && state.selectedMapPoiUids.has(`pub:${idx}`))) {
        return;
      }
      boundsPts.push([c.lat, c.lon]);
      const marker = L.marker([c.lat, c.lon], {
        icon: buildTourCandidateIcon(c),
        zIndexOffset: c.selected ? 780 : 730
      })
        .bindTooltip(`${c.selected ? '✓ ' : ''}${c.name}`, { direction: 'top' })
        .bindPopup(() => buildTourCandidatePopupHtml(state.tourCandidates[idx] || c, idx), { maxWidth: 290 });
      marker.on('click', (ev) => {
        if (state.editor && state.editor.active && !state.mapPickMode && state.editor.tool !== 'delete') {
          L.DomEvent.stopPropagation(ev);
          const item = state.tourCandidates[idx] || c;
          addReferencePointToEditor({
            name: item.name,
            category: item.category || 'monumento',
            lat: item.lat,
            lon: item.lon,
            description: item.description || item.summary || '',
            author: getDefaultAuthorName(),
            photo: item.photo || null,
            ensureLibrary: true
          });
          setTimeout(() => marker.closePopup(), 0);
        }
      });
      marker.addTo(tourCandidateLayerGroup);
      tourCandidateMarkers[idx] = marker;
    });

    if (fitBounds && boundsPts.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPts), { padding: [36, 36], maxZoom: 16 });
    }
  }

  function buildTourPreviewGmapsUrl(startPt, selected, circular) {
    if (!startPt || !selected || selected.length === 0) return '';
    const { orderedPois } = window.GeoServices.optimizeWaypointOrder(startPt, selected, circular);
    if (!orderedPois || orderedPois.length === 0) return '';
    const dest = circular ? startPt : orderedPois[orderedPois.length - 1];
    const wps = circular ? orderedPois : orderedPois.slice(0, -1);
    return buildGoogleMapsDirectionsUrl(startPt, dest, wps, 'walking');
  }

  function updateTourSummaryAndButtons() {
    const planCount = state.routePlanPoiUids ? state.routePlanPoiUids.size : 0;
    const badge = $('poiRoutePlanCount');
    if (badge) badge.textContent = String(planCount);
  }

  function toggleTourCandidate(idx, explicitChecked = null) {
    const c = state.tourCandidates[idx];
    if (!c) return;
    c.selected = explicitChecked !== null ? Boolean(explicitChecked) : !c.selected;
    const uid = `pub:${idx}`;
    if (!state.routePlanPoiUids) state.routePlanPoiUids = new Set();
    if (c.selected) state.routePlanPoiUids.add(uid);
    else state.routePlanPoiUids.delete(uid);

    const marker = tourCandidateMarkers[idx];
    if (marker) {
      marker.setIcon(buildTourCandidateIcon(c));
      marker.setZIndexOffset(c.selected ? 780 : 730);
      marker.setTooltipContent(`${c.selected ? '✓ ' : ''}${c.name}`);
      marker.setPopupContent(buildTourCandidatePopupHtml(c, idx));
    }

    updateTourSummaryAndButtons();
    if (state.activeTab === 'pois') renderPoisTab();
  }

  function focusTourCandidateOnMap(idx) {
    const c = state.tourCandidates[idx];
    const marker = tourCandidateMarkers[idx];
    if (!c || !marker) return;
    state.lastSelectedMapPoint = { lat: c.lat, lon: c.lon, name: c.name };
    updateTourStartIndicator();
    map.flyTo([c.lat, c.lon], Math.max(map.getZoom(), 16), { duration: 0.45 });
    marker.openPopup();
    if (window.innerWidth <= 920) closeMobileSidebar();
  }

  window.__toggleTourCandidate = (idx) => toggleTourCandidate(idx);
  window.__addTourCandidateToShortRoute = (idx) => {
    const c = (state.tourCandidates || [])[idx];
    if (c) addItemToShortRoute(c);
  };

  async function handleTourDiscover() {
    const startPt = getEffectiveTourStart();
    updateTourStartIndicator();
    const radiusKm = Number($('tourRadiusRange') ? $('tourRadiusRange').value : 2.5) || 2.5;
    const maxStops = 10;
    const groups = getTourSelectedGroups();
    const box = $('tourResultsBox');

    const setStatus = (msg) => {
      if (box) box.innerHTML = `<div style="font-size:11.5px;color:var(--ink-muted)"><span class="spinner-inline"></span> ${escapeHtml(msg)}</div>`;
    };
    setStatus(`Buscando puntos públicos en ${radiusKm} km...`);

    try {
      const foundRaw = await window.GeoServices.discoverNearbySightseeingPois({
        lat: startPt.lat,
        lon: startPt.lon,
        radiusKm,
        groups,
        maxResults: 150,
        googleApiKey: '',
        onStatus: setStatus
      });

      // Only bring public POIs that are NOT already in Biblioteca
      const libPois = state.libraryPois || [];
      const found = (foundRaw || []).filter((p) => {
        return !libPois.some((lp) => {
          if (!lp || !Number.isFinite(lp.lat) || !Number.isFinite(lp.lon)) return false;
          const d = window.GPXEngine.haversineMeters(lp.lat, lp.lon, p.lat, p.lon);
          if (d < 18) return true;
          if (d < 45 && normText(lp.name) === normText(p.name)) return true;
          return false;
        });
      });

      if (found.length === 0) {
        state.tourCandidates = [];
        if (state.routePlanPoiUids) {
          Array.from(state.routePlanPoiUids).forEach((u) => { if (u.startsWith('pub:')) state.routePlanPoiUids.delete(u); });
        }
        renderTourCandidateMarkers(false);
        const alreadyNote = foundRaw && foundRaw.length > 0 ? ' (los encontrados ya están en tu Biblioteca)' : '';
        if (box) box.innerHTML = `<div class="status-banner status-warn" style="margin-top:0;font-size:11px">No hay puntos públicos nuevos en ${radiusKm} km${alreadyNote}.</div>`;
        updateTourSummaryAndButtons();
        if (state.activeTab === 'pois') renderPoisTab();
        return [];
      }

      if (!state.routePlanPoiUids) state.routePlanPoiUids = new Set();
      Array.from(state.routePlanPoiUids).forEach((u) => { if (u.startsWith('pub:')) state.routePlanPoiUids.delete(u); });
      state.tourCandidates = found.map((p, idx) => {
        const sel = idx < maxStops;
        if (sel) state.routePlanPoiUids.add(`pub:${idx}`);
        return { ...p, selected: sel };
      });
      renderTourCandidates();
      renderTourCandidateMarkers(true);
      renderPoisTab();
      return state.tourCandidates;
    } catch (err) {
      if (box) box.innerHTML = `<div class="status-banner status-err" style="margin-top:0;font-size:11px">Error buscando puntos: ${escapeHtml(err.message)}</div>`;
      return [];
    }
  }

  function renderTourCandidates() {
    const box = $('tourResultsBox');
    const cands = state.tourCandidates;
    updateTourSummaryAndButtons();
    if (!box) return;
    if (!cands || cands.length === 0) {
      box.innerHTML = '';
      return;
    }
    const selCount = state.routePlanPoiUids ? state.routePlanPoiUids.size : 0;
    box.innerHTML = `<div style="font-size:11px;font-weight:700;color:var(--accent-pine)">✓ ${cands.length} públicos en la lista unificada · ${selCount} marcados para ruta</div>`;
  }

  function findOrCreateLibraryPoiForItem(item) {
    if (!item || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return null;
    if (item.source === 'library' && item.raw) return item.raw;
    const existing = (state.libraryPois || []).find(
      (lp) =>
        lp &&
        window.GPXEngine.haversineMeters(lp.lat, lp.lon, item.lat, item.lon) < 25 &&
        normText(lp.name) === normText(item.name)
    );
    if (existing) return existing;
    return addPoiToLibrary({
      name: item.name,
      category: item.category || 'historia',
      lat: item.lat,
      lon: item.lon,
      description: item.description || item.subType || '',
      author: item.author || getDefaultAuthorName(),
      photo: item.photo || null,
      comments: Array.isArray(item.comments) ? item.comments : (Array.isArray(item.extraComments) ? item.extraComments : [])
    });
  }

  async function handleTourBuildShort() {
    const startPt = getEffectiveTourStart();
    const box = $('tourResultsBox');
    const setStatus = (msg) => {
      if (box) box.innerHTML = `<div style="font-size:11.5px;color:var(--ink-muted)"><span class="spinner-inline"></span> ${escapeHtml(msg)}</div>`;
    };

    const allUnified = getUnifiedPoisList();
    const byUid = new Map(allUnified.map((x) => [x.uid, x]));
    const selectedItems = [];
    if (state.routePlanPoiUids && state.routePlanPoiUids.size > 0) {
      state.routePlanPoiUids.forEach((uid) => {
        const it = byUid.get(uid);
        if (it) selectedItems.push(it);
      });
    }
    if (selectedItems.length === 0) {
      return toast('Marca al menos un punto con «🚶 Ruta» en la lista para generar la ruta.');
    }

    try {
      // Save initial content of every marked POI in Library, and store lightweight references in the generated route
      const libRefs = selectedItems.map((it) => {
        const libPoi = findOrCreateLibraryPoiForItem(it);
        return { it, libPoi };
      });
      const waypoints = libRefs.map(({ it }) => ({
        name: it.name,
        category: it.category || 'historia',
        lat: it.lat,
        lon: it.lon,
        description: it.description || '',
        photo: it.photo || null,
        source: it.author || 'geoData',
        extraComments: it.comments || []
      }));

      const newRoute = await window.GeoServices.buildOptimizedWalkingTour(startPt, waypoints, {
        circular: false,
        onStatus: setStatus
      });

      newRoute.pois = (newRoute.pois || []).map((p) => {
        const match = libRefs.find(
          ({ libPoi }) => libPoi && window.GPXEngine.haversineMeters(libPoi.lat, libPoi.lon, p.lat, p.lon) < 35
        );
        if (match && match.libPoi) {
          if (!Array.isArray(match.libPoi.linkedRouteIds)) match.libPoi.linkedRouteIds = [];
          if (!match.libPoi.linkedRouteIds.includes(newRoute.id)) match.libPoi.linkedRouteIds.push(newRoute.id);
          return {
            id: p.id || ('rpoi-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)),
            libraryPoiId: match.libPoi.id,
            isLibRef: true,
            name: match.libPoi.name,
            category: match.libPoi.category || p.category || 'historia',
            lat: match.libPoi.lat,
            lon: match.libPoi.lon
          };
        }
        return p;
      });

      newRoute.isShortTour = true;
      newRoute.tourStartPt = { lat: startPt.lat, lon: startPt.lon, name: startPt.name || 'Inicio' };
      state.userRoutes.unshift(newRoute);
      savePersistedState();
      ensureUserRouteThumbAndPlace(newRoute);

      state.tourCandidates = [];
      if (state.routePlanPoiUids) state.routePlanPoiUids.clear();
      renderTourCandidateMarkers(false);
      updateTourSummaryAndButtons();
      map.closePopup();

      const s = window.GPXEngine.analyzeTrack(newRoute.track, 'senderismo').stats;
      const gmapsUrl = buildGoogleMapsUrlForRoute(newRoute);
      if (box) {
        box.innerHTML = `
          <div class="status-banner status-ok" style="margin-top:0;font-size:11px">
            ✓ Ruta corta creada: ${s.distanceKm} km · +${s.ascentM} m · ${selectedItems.length} paradas.
          </div>
          ${gmapsUrl ? `<a class="btn btn-primary btn-sm btn-block" href="${escapeAttr(gmapsUrl)}" target="_blank" rel="noopener" style="margin-top:5px;text-align:center">🗺 Abrir en Google Maps ↗</a>` : ''}`;
      }
      toast(`¡Ruta corta creada (${s.distanceKm} km, ${selectedItems.length} paradas)!`);
      selectRoute(newRoute.id, true);
      switchTab('detail');
      if (window.innerWidth <= 920) closeMobileSidebar();
    } catch (err) {
      if (box) box.innerHTML = `<div class="status-banner status-err" style="margin-top:0;font-size:11px">Error creando ruta: ${escapeHtml(err.message)}</div>`;
    }
  }

  /* ========================================================================
     Dynamic Multi-Category Bar & CRUD Modals (Keywords + Filters + Cascade)
     ======================================================================== */

  function isRouteInRegionGroup(route, groupKey, allCats = null) {
    if (!route) return false;
    const cats = (allCats || state.categories).filter((c) => (c.group || 'general') === groupKey);
    if (cats.some((c) => isRouteInCategory(route, c))) return true;
    const z = normText(route.zone || '');
    const id = normText(route.id || '');
    if (groupKey === 'portugal') {
      return z.includes('portugal') || z.includes('algarve') || z.includes('alentejo') || id.startsWith('pt-');
    }
    if (groupKey === 'huelva') {
      return (
        z.includes('aracena') ||
        z.includes('sierra norte') ||
        z.includes('andevalo') ||
        z.includes('huelva') ||
        id.startsWith('huelva-')
      );
    }
    if (groupKey === 'cadiz') {
      if (isRouteInRegionGroup(route, 'portugal', allCats) || isRouteInRegionGroup(route, 'huelva', allCats)) {
        return false;
      }
      return (
        !route.isUserRoute ||
        z.includes('cadiz') ||
        z.includes('grazalema') ||
        z.includes('alcornocales') ||
        z.includes('sanlucar') ||
        z.includes('bahia') ||
        z.includes('estrecho') ||
        z.includes('brena') ||
        z.includes('campina')
      );
    }
    return true;
  }

  function switchCategoryGroup(groupKey) {
    const validGroups = ['general', 'cadiz', 'huelva', 'portugal'];
    const grp = validGroups.includes(groupKey) ? groupKey : 'general';
    state.activeCategoryGroup = grp;
    if (grp === 'general') {
      state.activeFilter = 'Todas';
    } else {
      state.activeFilter = `__group_${grp}`;
    }
    renderCategoryChips();
    renderRoutesList();
  }

  function renderCategoryChips() {
    const bar = $('categoryChipsBar');
    if (!bar) return;
    const all = getAllRoutes();
    const normalRoutes = all.filter((r) => !r.isChronology);
    const cronoCount = all.length - normalRoutes.length;
    const userCount = normalRoutes.filter((r) => r.isUserRoute).length;
    const tracksCount = normalRoutes.filter((r) => Array.isArray(state.routeExecutionsByRoute[r.id]) && state.routeExecutionsByRoute[r.id].length > 0).length;
    const normalById = new Set(normalRoutes.map((r) => r.id));
    const recentCount = (state.recentRouteIds || []).filter((id) => normalById.has(id)).length;

    // Sync active visual state on the 4 group tabs
    const tabsWrap = $('categoryGroupTabs');
    if (tabsWrap) {
      tabsWrap.querySelectorAll('.cat-group-tab').forEach((btn) => {
        const isAct = btn.dataset.catGroup === state.activeCategoryGroup;
        btn.classList.toggle('active', isAct);
        btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
      });
    }

    const grp = state.activeCategoryGroup || 'general';
    const isGroupSummaryFilter =
      state.activeFilter === '__group_cadiz' ||
      state.activeFilter === '__group_huelva' ||
      state.activeFilter === '__group_portugal';

    // Validate activeFilter still exists
    if (
      state.activeFilter !== 'Todas' &&
      state.activeFilter !== 'Mis Rutas' &&
      state.activeFilter !== '__tracks' &&
      state.activeFilter !== '__recent' &&
      state.activeFilter !== '__cronologia' &&
      !isGroupSummaryFilter &&
      !state.categories.some((c) => c.id === state.activeFilter)
    ) {
      state.activeFilter = grp === 'general' ? 'Todas' : `__group_${grp}`;
    }

    const groupCats = state.categories.filter((cat) => (cat.group || 'general') === grp);
    let chips = [];

    if (grp === 'general') {
      chips = [
        { id: 'Todas', label: `Todas (${normalRoutes.length})` },
        { id: '__recent', label: `🕒 Recientes (${recentCount})` },
        { id: '__tracks', label: `🏃 Tracks (${tracksCount})` },
        { id: 'Mis Rutas', label: `⭐ Mis Rutas (${userCount})` },
        { id: '__cronologia', label: `🕒 Cronología (${cronoCount})` },
        ...groupCats.map((cat) => ({
          id: cat.id,
          label: `${cat.name} (${getRoutesInCategory(cat, normalRoutes).length})`
        }))
      ];
    } else {
      const grpLabels = { cadiz: 'Todas Cádiz', huelva: 'Todas Huelva', portugal: 'Todas Portugal' };
      const grpCount = normalRoutes.filter((r) => isRouteInRegionGroup(r, grp)).length;
      chips = [
        { id: `__group_${grp}`, label: `${grpLabels[grp] || 'Todas'} (${grpCount})` },
        ...groupCats.map((cat) => ({
          id: cat.id,
          label: `${cat.name} (${getRoutesInCategory(cat, normalRoutes).length})`
        }))
      ];
    }

    bar.innerHTML = chips
      .map(
        (ch) =>
          `<button type="button" class="chip ${state.activeFilter === ch.id ? 'active' : ''}" data-cat-id="${escapeAttr(ch.id)}">${escapeHtml(ch.label)}</button>`
      )
      .join('');

    bar.querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.activeFilter = chip.dataset.catId;
        renderCategoryChips();
        renderRoutesList();
      });
    });

    const isEditableCat =
      state.activeFilter !== 'Todas' &&
      state.activeFilter !== 'Mis Rutas' &&
      state.activeFilter !== '__tracks' &&
      state.activeFilter !== '__recent' &&
      state.activeFilter !== '__cronologia' &&
      !state.activeFilter.startsWith('__group_');
    if ($('btnEditActiveCat')) $('btnEditActiveCat').style.display = isEditableCat ? 'inline-flex' : 'none';
    if ($('btnDeleteActiveCat')) $('btnDeleteActiveCat').style.display = isEditableCat ? 'inline-flex' : 'none';
  }

  function parseKeywordsString(str) {
    return String(str || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
  }

  function getCatModalFilteredRoutes() {
    const all = getAllRoutes().filter((r) => !r.isChronology);
    const txtRaw = ($('catFilterText') ? $('catFilterText').value : '').trim();
    const maxDistRefRaw = $('catFilterMaxDistRef') ? $('catFilterMaxDistRef').value : '';
    const maxDistRef = maxDistRefRaw !== '' ? Number(maxDistRefRaw) : null;
    const act = $('catFilterActivity') ? $('catFilterActivity').value : '';
    const diff = $('catFilterDifficulty') ? $('catFilterDifficulty').value : '';
    const maxLenRaw = $('catFilterMaxLen') ? $('catFilterMaxLen').value : '';
    const maxLen = maxLenRaw !== '' ? Number(maxLenRaw) : null;

    const refPt = state.refPoint || (map ? { lat: map.getCenter().lat, lon: map.getCenter().lng, name: 'centro del mapa' } : null);

    return all
      .map((r) => {
        const distFromRef = refPt ? window.GeoServices.minDistanceToRouteKm(r, refPt.lat, refPt.lon) : null;
        return { route: r, distFromRef };
      })
      .filter(({ route: r, distFromRef }) => {
        if (txtRaw && !matchesTextSearch(getRouteSearchHaystack(r), txtRaw)) return false;
        if (maxDistRef !== null && Number.isFinite(maxDistRef) && maxDistRef >= 0 && distFromRef !== null && distFromRef > maxDistRef) {
          return false;
        }
        if (act && r.activity !== act) return false;
        if (diff && r.difficulty !== diff) return false;
        if (maxLen !== null && Number.isFinite(maxLen) && maxLen > 0 && r.analyzed.stats.distanceKm > maxLen) {
          return false;
        }
        return true;
      });
  }

  function renderCatModalChecklist() {
    const listEl = $('catRoutesChecklist');
    if (!listEl) return;

    const keywords = parseKeywordsString($('catKeywordsInput').value);
    const all = getAllRoutes();
    const kwMatchIds = new Set(all.filter((r) => routeMatchesKeywords(r, keywords)).map((r) => r.id));

    if ($('catKeywordPreview')) {
      $('catKeywordPreview').textContent = keywords.length
        ? `✓ ${kwMatchIds.size} ruta(s) coinciden automáticamente con estas palabras clave.`
        : 'Sin palabras clave: solo se incluirán las rutas que marques abajo.';
    }

    const refHint = $('catRefHint');
    if (refHint) {
      refHint.textContent = state.refPoint
        ? `Punto de referencia para distancia: ${state.refPoint.name}`
        : 'Punto de referencia para distancia: centro actual del mapa (o elige uno en «Buscar por punto»).';
    }

    const filtered = getCatModalFilteredRoutes();
    const isChecked = (id) =>
      !state.catModalDraftExcluded.has(id) && (state.catModalDraftSelected.has(id) || kwMatchIds.has(id));

    const totalIncluded = all.filter((r) => isChecked(r.id)).length;
    if ($('catTotalSelectedInfo')) {
      $('catTotalSelectedInfo').textContent = `${totalIncluded} incluidas (${filtered.length} visibles)`;
    }

    if (filtered.length === 0) {
      listEl.innerHTML = '<div style="font-size:11.5px;color:var(--ink-muted);padding:6px">Ninguna ruta cumple esos filtros.</div>';
      return;
    }

    listEl.innerHTML = filtered
      .map(({ route: r, distFromRef }) => {
        const checked = isChecked(r.id);
        const byKw = kwMatchIds.has(r.id) && !state.catModalDraftExcluded.has(r.id);
        const distInfo = distFromRef !== null ? ` · a ${distFromRef} km` : '';
        return `
          <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;padding:4px 6px;border-radius:4px;background:var(--bg-surface);border:1px solid var(--border-subtle);cursor:pointer">
            <input type="checkbox" data-cat-route="${escapeAttr(r.id)}" ${checked ? 'checked' : ''} style="accent-color:var(--accent-pine)" />
            <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${escapeAttr(r.name)}">${escapeHtml(r.name)}</span>
            <span class="mono" style="font-size:10px;color:var(--ink-muted);flex-shrink:0">${r.analyzed.stats.distanceKm.toFixed(1)} km${distInfo}${byKw ? ' · 🔑' : ''}</span>
          </label>`;
      })
      .join('');

    listEl.querySelectorAll('input[data-cat-route]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const rid = chk.dataset.catRoute;
        if (chk.checked) {
          state.catModalDraftSelected.add(rid);
          state.catModalDraftExcluded.delete(rid);
        } else {
          state.catModalDraftSelected.delete(rid);
          if (kwMatchIds.has(rid)) state.catModalDraftExcluded.add(rid);
        }
        const total = all.filter((r) => !state.catModalDraftExcluded.has(r.id) && (state.catModalDraftSelected.has(r.id) || kwMatchIds.has(r.id))).length;
        if ($('catTotalSelectedInfo')) {
          $('catTotalSelectedInfo').textContent = `${total} incluidas (${filtered.length} visibles)`;
        }
      });
    });
  }

  function openCategoryModal(editCatId = null) {
    const existing = editCatId ? state.categories.find((c) => c.id === editCatId) : null;
    $('catEditId').value = existing ? existing.id : '';
    $('catModalTitle').textContent = existing ? `✎ Editar categoría: ${existing.name}` : '🏷 Nueva categoría';
    $('catNameInput').value = existing ? existing.name : '';
    if ($('catGroupSelect')) {
      $('catGroupSelect').value = existing ? existing.group || 'general' : state.activeCategoryGroup || 'general';
    }
    $('catKeywordsInput').value = existing ? (existing.keywords || []).join(', ') : '';

    $('catFilterText').value = '';
    $('catFilterMaxDistRef').value = '';
    $('catFilterActivity').value = '';
    $('catFilterDifficulty').value = '';
    $('catFilterMaxLen').value = '';

    state.catModalDraftSelected = new Set(existing ? existing.routeIds || [] : []);
    state.catModalDraftExcluded = new Set(existing ? existing.excludedRouteIds || [] : []);

    renderCatModalChecklist();
    $('categoryModal').classList.add('open');
  }

  function closeCategoryModal() {
    $('categoryModal').classList.remove('open');
  }

  function saveCategoryFromModal(e) {
    e.preventDefault();
    const editId = $('catEditId').value.trim();
    const name = $('catNameInput').value.trim();
    if (!name) return;
    const group = ($('catGroupSelect') && $('catGroupSelect').value) || 'general';
    const keywords = parseKeywordsString($('catKeywordsInput').value);

    const routeIds = Array.from(state.catModalDraftSelected);
    const excludedRouteIds = Array.from(state.catModalDraftExcluded);

    if (editId) {
      const cat = state.categories.find((c) => c.id === editId);
      if (cat) {
        cat.name = name;
        cat.group = group;
        cat.keywords = keywords;
        cat.routeIds = routeIds;
        cat.excludedRouteIds = excludedRouteIds;
        state.activeCategoryGroup = group;
      }
      toast(`Categoría «${name}» actualizada.`);
    } else {
      const newCat = {
        id: 'cat-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        name,
        group,
        keywords,
        routeIds,
        excludedRouteIds
      };
      state.categories.push(newCat);
      state.activeCategoryGroup = group;
      state.activeFilter = newCat.id;
      toast(`Categoría «${name}» creada.`);
    }

    savePersistedState();
    closeCategoryModal();
    renderCategoryChips();
    renderRoutesList();
    const active = getActiveRoute();
    if (active) renderRouteDetail(active);
  }

  function openDeleteCategoryModal(catId) {
    const cat = state.categories.find((c) => c.id === catId);
    if (!cat) return;
    state.pendingDeleteCatId = cat.id;

    const all = getAllRoutes();
    const contained = getRoutesInCategory(cat, all);
    const otherCats = state.categories.filter((c) => c.id !== cat.id);
    const sharedCount = contained.filter((r) => otherCats.some((oc) => isRouteInCategory(r, oc))).length;
    const exclusiveCount = contained.length - sharedCount;

    $('delCatModalTitle').textContent = `🗑 Eliminar «${cat.name}»`;
    $('delCatModalBody').innerHTML = `
      <p style="margin-bottom:6px">
        La categoría <strong>${escapeHtml(cat.name)}</strong> contiene <strong>${contained.length} ruta(s)</strong>:
      </p>
      <ul style="margin:0 0 8px 18px;padding:0">
        <li><strong>${exclusiveCount}</strong> solo pertenecen a esta categoría.</li>
        <li><strong>${sharedCount}</strong> también pertenecen a otras categorías.</li>
      </ul>
      <p>¿Quieres eliminar también las rutas contenidas (incluyendo rutas de origen si las hay) o conservarlas?</p>
    `;
    $('btnDelCatExclusiveRoutes').style.display = exclusiveCount > 0 ? 'block' : 'none';
    $('btnDelCatAllRoutes').style.display = contained.length > 0 ? 'block' : 'none';
    $('deleteCategoryModal').classList.add('open');
  }

  function removeRoutesPermanently(routeIdsToRemove, { silent = false } = {}) {
    if (!routeIdsToRemove || routeIdsToRemove.length === 0) return;
    const idSet = new Set(routeIdsToRemove);
    const delBuiltInSet = new Set(state.deletedRouteIds || []);

    for (const rid of idSet) {
      if (isBuiltInRoute(rid)) {
        delBuiltInSet.add(rid);
      }
      const userR = state.userRoutes.find((r) => r.id === rid);
      const pois = [...((userR && userR.pois) || []), ...(state.userPoisByRoute[rid] || [])];
      pois.forEach((p) => {
        delete state.userPoiPhotos[p.id];
        delete state.userPoiComments[p.id];
      });
      delete state.userPoisByRoute[rid];
      delete state.userCommentsByRoute[rid];
      if (state.routeMetaDates) delete state.routeMetaDates[rid];
    }

    state.userRoutes = state.userRoutes.filter((r) => !idSet.has(r.id));
    state.deletedRouteIds = Array.from(delBuiltInSet);
    for (const rid of idSet) {
      state.selectedMapRouteIds.delete(rid);
    }
    state.categories.forEach((c) => {
      c.routeIds = (c.routeIds || []).filter((id) => !idSet.has(id));
      c.excludedRouteIds = (c.excludedRouteIds || []).filter((id) => !idSet.has(id));
    });
    if (!silent) {
      renderMultiRoutesOnMap();
      updateMapSelectionBar();
    }
  }

  function executeDeleteCategory(mode) {
    const catId = state.pendingDeleteCatId;
    const cat = state.categories.find((c) => c.id === catId);
    if (!cat) return;

    const all = getAllRoutes();
    const contained = getRoutesInCategory(cat, all);
    const otherCats = state.categories.filter((c) => c.id !== cat.id);

    let removedCount = 0;
    if (mode === 'exclusive') {
      const exclIds = contained
        .filter((r) => !otherCats.some((oc) => isRouteInCategory(r, oc)))
        .map((r) => r.id);
      removedCount = exclIds.length;
      removeRoutesPermanently(exclIds);
    } else if (mode === 'all') {
      const allIds = contained.map((r) => r.id);
      removedCount = allIds.length;
      removeRoutesPermanently(allIds);
    }

    state.categories = otherCats;
    if (state.activeFilter === catId) state.activeFilter = 'Todas';
    state.pendingDeleteCatId = null;
    savePersistedState();
    $('deleteCategoryModal').classList.remove('open');

    renderCategoryChips();
    const remaining = getAllRoutes();
    if (!getRouteById(state.activeRouteId)) {
      if (remaining.length > 0) {
        selectRoute(remaining[0].id, false);
      } else {
        state.activeRouteId = null;
        renderRoutesList();
        renderRouteDetail(null);
      }
    } else {
      renderRoutesList();
      renderRouteDetail(getActiveRoute());
    }

    toast(
      mode === 'keep'
        ? `Categoría «${cat.name}» eliminada. Sus rutas se conservan.`
        : `Categoría «${cat.name}» eliminada junto con ${removedCount} ruta(s).`
    );
  }

  function openAssignCategoryModal({ title, routeIds = [], publicItems = null }) {
    state.pendingAssignContext = { title, routeIds: [...routeIds], publicItems };
    $('assignCatModalTitle').textContent = '🏷 Asignar a categorías';
    $('assignCatSubtitle').textContent = title || `Selecciona a qué categoría(s) añadir ${routeIds.length} ruta(s):`;
    $('assignNewCatName').value = '';

    // Pre-check categories if assigning a single existing route
    const singleRoute = !publicItems && routeIds.length === 1 ? getRouteById(routeIds[0]) : null;
    const listEl = $('assignCatChecklist');
    listEl.innerHTML = state.categories
      .map((cat) => {
        const preChecked = singleRoute ? isRouteInCategory(singleRoute, cat) : false;
        return `
          <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;padding:6px 8px;border-radius:var(--radius-sm);background:var(--bg-surface-alt);border:1px solid var(--border-subtle);cursor:pointer">
            <input type="checkbox" data-assign-cat="${escapeAttr(cat.id)}" ${preChecked ? 'checked' : ''} style="accent-color:var(--accent-pine)" />
            <span style="flex:1;font-weight:600">${escapeHtml(cat.name)}</span>
          </label>`;
      })
      .join('');

    $('assignCategoryModal').classList.add('open');
  }

  async function confirmAssignCategoryModal() {
    const ctx = state.pendingAssignContext;
    if (!ctx) return;

    const btn = $('btnConfirmAssignCat');
    const selectedCatIds = Array.from(document.querySelectorAll('input[data-assign-cat]:checked')).map(
      (el) => el.dataset.assignCat
    );
    const newCatName = $('assignNewCatName').value.trim();

    if (selectedCatIds.length === 0 && !newCatName && !(ctx.routeIds && ctx.routeIds.length === 1 && !ctx.publicItems)) {
      return toast('Marca al menos una categoría o escribe el nombre de una nueva.');
    }

    let targetRouteIds = [...(ctx.routeIds || [])];
    let firstLoadedId = null;

    if (Array.isArray(ctx.publicItems) && ctx.publicItems.length > 0) {
      btn.disabled = true;
      btn.textContent = `⏳ Guardando ${ctx.publicItems.length} ruta(s) públicas...`;
      for (const pub of ctx.publicItems) {
        const created = await loadPublicRouteIntoLibrary(pub, null, true);
        if (created) {
          targetRouteIds.push(created.id);
          if (!firstLoadedId) firstLoadedId = created.id;
        }
      }
      btn.disabled = false;
      btn.textContent = 'Aplicar categorías';
    }

    if (targetRouteIds.length === 0) {
      $('assignCategoryModal').classList.remove('open');
      return toast('No se pudieron guardar las rutas seleccionadas.');
    }

    // If assigning a single existing route, allow both adding AND removing from unchecked categories
    const isSingleEdit = !ctx.publicItems && targetRouteIds.length === 1;
    if (isSingleEdit) {
      const rid = targetRouteIds[0];
      const routeObj = getRouteById(rid);
      const selSet = new Set(selectedCatIds);
      state.categories.forEach((cat) => {
        if (selSet.has(cat.id)) {
          if (!cat.routeIds.includes(rid)) cat.routeIds.push(rid);
          cat.excludedRouteIds = (cat.excludedRouteIds || []).filter((id) => id !== rid);
        } else {
          cat.routeIds = (cat.routeIds || []).filter((id) => id !== rid);
          if (routeObj && routeMatchesKeywords(routeObj, cat.keywords)) {
            if (!cat.excludedRouteIds.includes(rid)) cat.excludedRouteIds.push(rid);
          }
        }
      });
    } else {
      selectedCatIds.forEach((cid) => {
        const cat = state.categories.find((c) => c.id === cid);
        if (!cat) return;
        targetRouteIds.forEach((rid) => {
          if (!cat.routeIds.includes(rid)) cat.routeIds.push(rid);
          cat.excludedRouteIds = (cat.excludedRouteIds || []).filter((id) => id !== rid);
        });
      });
    }

    if (newCatName) {
      const newCat = {
        id: 'cat-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        name: newCatName,
        group: 'general',
        keywords: [],
        routeIds: [...targetRouteIds],
        excludedRouteIds: []
      };
      state.categories.push(newCat);
      state.activeCategoryGroup = 'general';
      state.activeFilter = newCat.id;
    }

    savePersistedState();
    $('assignCategoryModal').classList.remove('open');
    state.pendingAssignContext = null;

    renderCategoryChips();
    if (firstLoadedId) {
      selectRoute(firstLoadedId, true);
    } else {
      renderRoutesList();
      const active = getActiveRoute();
      if (active) renderRouteDetail(active);
    }
    toast(
      newCatName
        ? `✓ Nueva categoría «${newCatName}» creada con ${targetRouteIds.length} ruta(s).`
        : `✓ Categorías actualizadas para ${targetRouteIds.length} ruta(s).`
    );
  }

  function getDifficultyRank(diff) {
    const d = normText(diff || '');
    if (d.includes('baja') || d.includes('facil')) return 1;
    if (d.includes('media-alta') || d.includes('media alta')) return 3;
    if (d.includes('alta') || d.includes('dificil') || d.includes('muy')) return 4;
    if (d.includes('media') || d.includes('moderada')) return 2;
    return 2;
  }

  function getRouteRecordedDateMs(route) {
    if (!route) return 0;
    let best = 0;
    const consider = (val) => {
      if (val === null || val === undefined || val === '') return;
      const ms = typeof val === 'number' ? val : Date.parse(val);
      if (Number.isFinite(ms) && ms > best) best = ms;
    };
    consider(route.recordedAt);
    consider(route.createdAt);
    consider(route.date);
    consider(route.chronologyDate);
    if (Array.isArray(route.track) && route.track.length > 0) {
      consider(route.track[0] && route.track[0].time);
      consider(route.track[route.track.length - 1] && route.track[route.track.length - 1].time);
    }
    const execs = state.routeExecutionsByRoute && Array.isArray(state.routeExecutionsByRoute[route.id])
      ? state.routeExecutionsByRoute[route.id]
      : [];
    for (const ex of execs) {
      if (!ex) continue;
      consider(ex.recordedAt);
      consider(ex.date);
      if (Array.isArray(ex.track) && ex.track.length > 0) {
        consider(ex.track[0] && ex.track[0].time);
        consider(ex.track[ex.track.length - 1] && ex.track[ex.track.length - 1].time);
      }
    }
    return best;
  }

  function sortFilteredRoutes(items) {
    const sortBy = state.sortBy || 'default';
    const dir = state.sortDir === 'desc' ? -1 : 1;

    if (sortBy === 'default') {
      if (state.refPoint) {
        items.sort((a, b) => (a.proxKm ?? 999) - (b.proxKm ?? 999));
      }
      return items;
    }

    items.sort((a, b) => {
      const ra = a.route;
      const rb = b.route;
      let cmp = 0;
      if (sortBy === 'date') {
        cmp = getRouteRecordedDateMs(ra) - getRouteRecordedDateMs(rb);
      } else if (sortBy === 'length') {
        cmp = ra.analyzed.stats.distanceKm - rb.analyzed.stats.distanceKm;
      } else if (sortBy === 'ascent') {
        cmp = ra.analyzed.stats.ascentM - rb.analyzed.stats.ascentM;
      } else if (sortBy === 'circular') {
        // Circular first on asc (0 vs 1), linear first on desc
        cmp = (ra.circular ? 0 : 1) - (rb.circular ? 0 : 1);
      } else if (sortBy === 'difficulty') {
        cmp = getDifficultyRank(ra.difficulty) - getDifficultyRank(rb.difficulty);
      } else if (sortBy === 'name') {
        cmp = normText(ra.name).localeCompare(normText(rb.name), 'es');
      } else if (sortBy === 'pois') {
        cmp = (ra.pois ? ra.pois.length : 0) - (rb.pois ? rb.pois.length : 0);
      } else if (sortBy === 'activity') {
        const actRank = (a) => (a === 'bici' ? 2 : a === 'correr' ? 1 : 0);
        cmp = actRank(ra.activity) - actRank(rb.activity);
      }
      if (cmp !== 0) return cmp * dir;
      return normText(ra.name).localeCompare(normText(rb.name), 'es');
    });
    return items;
  }

  /* ========================================================================
     Rule-Based Library Advanced Filters (Numeric / Boolean / Enum)
     ======================================================================== */
  const ADV_FILTER_FIELDS = {
    distance: { label: 'Distancia', unit: 'km', type: 'number', placeholder: '30' },
    ascent: { label: 'Desnivel +', unit: 'm', type: 'number', placeholder: '400' },
    duration: { label: 'Duración', unit: 'min', type: 'number', placeholder: '90' },
    circular: { label: 'Circular', type: 'bool' },
    tracks: { label: 'Recorridos', unit: '', type: 'number', placeholder: '1' },
    pois: { label: 'POIs', unit: '', type: 'number', placeholder: '3' },
    hasHr: { label: 'Con pulso', type: 'bool' },
    activity: {
      label: 'Tipo',
      type: 'enum',
      options: [
        { v: 'senderismo', l: 'Andar' },
        { v: 'correr', l: 'Correr' },
        { v: 'bici', l: 'Bici' },
        { v: 'otros', l: 'Otros' }
      ]
    },
    difficulty: {
      label: 'Dificultad',
      type: 'enum',
      options: [
        { v: 'Baja', l: 'Baja' },
        { v: 'Media', l: 'Media' },
        { v: 'Alta', l: 'Alta' }
      ]
    },
    createdAt: { label: 'Fecha alta', type: 'date' },
    updatedAt: { label: 'Fecha modif.', type: 'date' }
  };

  function syncAdvFilterInputs() {
    const fieldSel = $('advFilterField');
    const opSel = $('advFilterOp');
    const numInp = $('advFilterValNum');
    const valSel = $('advFilterValSelect');
    const dateInp = $('advFilterValDate');
    if (!fieldSel || !opSel || !numInp || !valSel) return;
    const meta = ADV_FILTER_FIELDS[fieldSel.value] || ADV_FILTER_FIELDS.distance;
    if (meta.type === 'number') {
      opSel.innerHTML = `
        <option value="gt">&gt;</option>
        <option value="gte">≥</option>
        <option value="lt">&lt;</option>
        <option value="lte">≤</option>
        <option value="eq">=</option>`;
      numInp.style.display = 'inline-block';
      numInp.placeholder = meta.placeholder || 'Valor';
      valSel.style.display = 'none';
      if (dateInp) dateInp.style.display = 'none';
    } else if (meta.type === 'date') {
      opSel.innerHTML = `
        <option value="gte">≥</option>
        <option value="lte">≤</option>
        <option value="eq">=</option>
        <option value="gt">&gt;</option>
        <option value="lt">&lt;</option>`;
      numInp.style.display = 'none';
      valSel.style.display = 'none';
      if (dateInp) dateInp.style.display = 'inline-block';
    } else if (meta.type === 'bool') {
      opSel.innerHTML = `<option value="eq">Es</option>`;
      numInp.style.display = 'none';
      valSel.style.display = 'inline-block';
      valSel.innerHTML = `<option value="true">Sí</option><option value="false">No</option>`;
      if (dateInp) dateInp.style.display = 'none';
    } else {
      opSel.innerHTML = `<option value="eq">Es</option><option value="neq">No es</option>`;
      numInp.style.display = 'none';
      valSel.style.display = 'inline-block';
      valSel.innerHTML = (meta.options || [])
        .map((o) => `<option value="${escapeAttr(o.v)}">${escapeHtml(o.l)}</option>`)
        .join('');
      if (dateInp) dateInp.style.display = 'none';
    }
  }

  function renderAdvFilterChips() {
    const wrap = $('advFilterChips');
    const badge = $('advFilterCountBadge');
    if (badge) {
      badge.textContent = String(state.advFilters.length);
      badge.style.display = state.advFilters.length > 0 ? 'inline-grid' : 'none';
    }
    if (!wrap) return;
    if (state.advFilters.length === 0) {
      wrap.innerHTML = '';
      return;
    }
    wrap.innerHTML = state.advFilters
      .map(
        (f) => `
        <span class="adv-filter-chip">
          <span>${escapeHtml(f.label)}</span>
          <button type="button" data-rm-adv-filter="${escapeAttr(f.id)}" aria-label="Quitar filtro">✕</button>
        </span>`
      )
      .join('');
    wrap.querySelectorAll('button[data-rm-adv-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.advFilters = state.advFilters.filter((x) => x.id !== btn.dataset.rmAdvFilter);
        renderAdvFilterChips();
        renderRoutesList();
      });
    });
  }

  function addAdvFilterRule() {
    const fieldSel = $('advFilterField');
    const opSel = $('advFilterOp');
    const numInp = $('advFilterValNum');
    const valSel = $('advFilterValSelect');
    const dateInp = $('advFilterValDate');
    if (!fieldSel || !opSel) return;
    const field = fieldSel.value;
    const op = opSel.value;
    const meta = ADV_FILTER_FIELDS[field];
    if (!meta) return;

    let value;
    let label;
    const opLabels = { gt: '>', gte: '≥', lt: '<', lte: '≤', eq: '=', neq: '≠' };

    if (meta.type === 'number') {
      const n = parseFloat(numInp.value);
      if (!Number.isFinite(n)) {
        toast('Introduce un valor numérico para el filtro.', 2200);
        numInp.focus();
        return;
      }
      value = n;
      label = `${meta.label} ${opLabels[op] || op} ${n}${meta.unit ? ' ' + meta.unit : ''}`;
      numInp.value = '';
    } else if (meta.type === 'date') {
      const d = dateInp ? String(dateInp.value || '').trim() : '';
      if (!d) {
        toast('Selecciona una fecha para el filtro.', 2200);
        if (dateInp) dateInp.focus();
        return;
      }
      value = d;
      label = `${meta.label} ${opLabels[op] || op} ${d}`;
      if (dateInp) dateInp.value = '';
    } else if (meta.type === 'bool') {
      value = valSel.value === 'true';
      label = `${meta.label}: ${value ? 'Sí' : 'No'}`;
    } else {
      value = valSel.value;
      const opt = (meta.options || []).find((o) => o.v === value);
      label = `${meta.label} ${opLabels[op] || '='} ${opt ? opt.l : value}`;
    }

    state.advFilters.push({
      id: 'af-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
      field,
      op,
      value,
      label
    });
    renderAdvFilterChips();
    renderRoutesList();
  }

  function matchesAdvFilters(r) {
    if (!state.advFilters || state.advFilters.length === 0) return true;
    const s = r.analyzed && r.analyzed.stats ? r.analyzed.stats : {};
    const execs = Array.isArray(state.routeExecutionsByRoute[r.id]) ? state.routeExecutionsByRoute[r.id] : [];
    const hasHr = Boolean(s.hasHr || (r.health && r.health.avgHr) || execs.some((ex) => executionHasHr(ex)));

    for (const f of state.advFilters) {
      let actual;
      if (f.field === 'distance') actual = Number(s.distanceKm) || 0;
      else if (f.field === 'ascent') actual = Number(s.ascentM) || 0;
      else if (f.field === 'duration') actual = Number(s.durationMin) || 0;
      else if (f.field === 'circular') actual = Boolean(r.circular);
      else if (f.field === 'tracks') actual = execs.length;
      else if (f.field === 'pois') actual = (r.pois || []).length;
      else if (f.field === 'hasHr') actual = hasHr;
      else if (f.field === 'activity') actual = r.activity === 'bici' ? 'bici' : r.activity === 'correr' ? 'correr' : r.activity === 'otros' ? 'otros' : 'senderismo';
      else if (f.field === 'difficulty') actual = r.difficulty || 'Media';
      else if (f.field === 'createdAt' || f.field === 'updatedAt') {
        const ms = f.field === 'createdAt' ? getRouteSystemCreatedAtMs(r) : getRouteSystemUpdatedAtMs(r);
        if (!ms) return false;
        actual = getLocalDateKey(ms);
      } else continue;

      if (f.op === 'gt' && !(actual > f.value)) return false;
      if (f.op === 'gte' && !(actual >= f.value)) return false;
      if (f.op === 'lt' && !(actual < f.value)) return false;
      if (f.op === 'lte' && !(actual <= f.value)) return false;
      if (f.op === 'eq' && actual !== f.value) return false;
      if (f.op === 'neq' && actual === f.value) return false;
    }
    return true;
  }

  function getFilteredRoutes({ ignoreProximity = false } = {}) {
    const all = getAllRoutes();
    const rawQuery = (state.searchQuery || '').trim();
    const actFilter = state.routeActivityFilter || 'all';
    const isCronoFilter = state.activeFilter === '__cronologia';
    const isGroupFilter = typeof state.activeFilter === 'string' && state.activeFilter.startsWith('__group_');
    const groupFilterKey = isGroupFilter ? state.activeFilter.replace('__group_', '') : null;
    const activeCat =
      state.activeFilter !== 'Todas' &&
      state.activeFilter !== 'Mis Rutas' &&
      state.activeFilter !== '__tracks' &&
      state.activeFilter !== '__recent' &&
      !isCronoFilter &&
      !isGroupFilter
        ? state.categories.find((c) => c.id === state.activeFilter)
        : null;

    let filtered = all.map((r) => {
      const proxKm = state.refPoint
        ? window.GeoServices.minDistanceToRouteKm(r, state.refPoint.lat, state.refPoint.lon)
        : null;
      return { route: r, proxKm };
    });

    const recentList = Array.isArray(state.recentRouteIds) ? state.recentRouteIds : [];
    const recentSet = new Set(recentList);

    filtered = filtered.filter(({ route: r, proxKm }) => {
      if (isCronoFilter) {
        if (!r.isChronology) return false;
      } else {
        if (r.isChronology) return false;
      }
      if (state.activeFilter === 'Mis Rutas' && !r.isUserRoute) return false;
      if (state.activeFilter === '__recent' && !recentSet.has(r.id)) return false;
      if (state.activeFilter === '__tracks') {
        const execs = state.routeExecutionsByRoute[r.id];
        if (!Array.isArray(execs) || execs.length === 0) return false;
      }
      if (groupFilterKey && !isRouteInRegionGroup(r, groupFilterKey)) return false;
      if (activeCat && !isRouteInCategory(r, activeCat)) return false;
      if (actFilter !== 'all' && r.activity !== actFilter) return false;
      if (!ignoreProximity && state.refPoint && proxKm !== null && proxKm > state.proxRadiusKm) {
        return false;
      }
      if (!isCronoFilter) {
        const dist = r.analyzed.stats.distanceKm;
        if (dist < state.minDistKm || dist > state.maxDistKm) {
          return false;
        }
      }
      if (rawQuery && !matchesTextSearch(getRouteSearchHaystack(r), rawQuery)) {
        return false;
      }
      if (!matchesAdvFilters(r)) {
        return false;
      }
      return true;
    });

    if (isCronoFilter && state.sortBy === 'default') {
      filtered.sort((a, b) => String(b.route.chronologyDate || '').localeCompare(String(a.route.chronologyDate || '')));
    } else if (state.activeFilter === '__recent' && state.sortBy === 'default') {
      filtered.sort((a, b) => recentList.indexOf(a.route.id) - recentList.indexOf(b.route.id));
    } else {
      sortFilteredRoutes(filtered);
    }
    return filtered;
  }

  function renderRoutesList() {
    const container = $('routesList');
    const proxBar = $('proxAssignBar');
    const rawQuery = (state.searchQuery || '').trim();
    const actFilter = state.routeActivityFilter || 'all';
    const filtered = getFilteredRoutes({ ignoreProximity: false });

    state.lastFilteredRouteIds = filtered.map((x) => x.route.id);
    syncSelectAllCategoryCheckbox();

    // Show quick "Assign found routes to category / new category" bar when searching by point or query
    if (proxBar) {
      if ((state.refPoint || rawQuery || actFilter !== 'all' || state.advFilters.length > 0) && filtered.length > 0) {
        const desc = state.refPoint
          ? `${filtered.length} en ${state.proxRadiusKm} km`
          : `${filtered.length} ruta(s)`;
        proxBar.style.display = 'block';
        proxBar.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 8px;border-radius:var(--radius-sm);background:var(--accent-pine-soft);border:1px solid var(--accent-pine)">
            <span style="font-size:11px;font-weight:700;color:var(--accent-pine)">${escapeHtml(desc)}</span>
            <button type="button" class="btn btn-primary btn-sm" id="btnAssignFilteredToCat" style="padding:3px 8px;font-size:11px;flex-shrink:0">🏷 Categoría</button>
          </div>`;
        const assignBtn = $('btnAssignFilteredToCat');
        if (assignBtn) {
          assignBtn.addEventListener('click', () => {
            openAssignCategoryModal({
              title: `Asignar estas ${filtered.length} rutas a categorías:`,
              routeIds: state.lastFilteredRouteIds
            });
          });
        }
      } else {
        proxBar.style.display = 'none';
        proxBar.innerHTML = '';
      }
    }

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="panel-card" style="text-align:center;color:var(--ink-muted)">
          Sin resultados con estos filtros.
        </div>`;
      return;
    }

    container.innerHTML = filtered
      .map(({ route: r, proxKm }) => {
        const s = r.analyzed.stats;
        const isActive = r.id === state.activeRouteId;
        const isMultiVis = state.selectedMapRouteIds.has(r.id);
        const multiCol = isActive ? '#dc2626' : isMultiVis ? getMultiRouteColor(r.id) : '';
        const cardStyle = !isActive && isMultiVis ? `style="--route-multi-color:${multiCol}"` : '';
        const diffCls = r.difficulty === 'Alta' ? 'badge-hard' : r.difficulty === 'Media' ? 'badge-mod' : 'badge-easy';
        const actMeta = getActivityMeta(r.activity);
        const typePill = r.circular ? '<span class="route-type-pill">🔁 Circular</span>' : '<span class="route-type-pill">↔ Lineal</span>';
        const photoCount = r.pois.filter((p) => p.photo).length;
        const execCount = Array.isArray(state.routeExecutionsByRoute[r.id]) ? state.routeExecutionsByRoute[r.id].length : 0;
        const tracksBadgeHtml =
          execCount > 0
            ? `<span class="route-tracks-pill mono" data-help="Esta ruta tiene ${execCount} recorrido(s) guardado(s) y pertenece automáticamente a la categoría Tracks.">🏃 ${execCount}</span>`
            : '';
        const routeCats = getCategoriesForRoute(r);
        const allPills = [
          ...(execCount > 0 ? [{ name: 'Tracks' }] : []),
          ...routeCats
        ];
        const catPillsHtml = allPills.length
          ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 6px">${allPills
              .slice(0, 4)
              .map(
                (c) =>
                  `<span style="font-size:10px;padding:1px 6px;border-radius:99px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle);color:var(--ink-secondary)">${escapeHtml(c.name)}</span>`
              )
              .join('')}${allPills.length > 4 ? `<span style="font-size:10px;color:var(--ink-muted)">+${allPills.length - 4}</span>` : ''}</div>`
          : '';
        return `
          <article class="route-card ${isActive ? 'active' : ''} ${isMultiVis ? 'is-multi-visible' : ''}" ${cardStyle} data-route-id="${escapeAttr(r.id)}">
            <div class="route-card-top">
              <div style="display:flex;align-items:flex-start;gap:4px;min-width:0;flex:1">
                <label class="route-vis-wrap" data-vis-wrap="1" data-help="Marcar para visualizar en el mapa sin cambiar la ruta activa.">
                  <input type="checkbox" data-map-vis="${escapeAttr(r.id)}" ${isMultiVis ? 'checked' : ''} />
                  <span class="route-color-dot" style="background:${multiCol || '#2563eb'};display:${isActive || isMultiVis ? 'inline-block' : 'none'}"></span>
                </label>
                <h3 class="route-card-title"><span class="act-mini-icon" title="${escapeAttr(actMeta.label)}" data-help="Modalidad: ${escapeAttr(actMeta.label)}">${actMeta.icon}</span>${escapeHtml(r.name)}</h3>
              </div>
              <div style="display:flex;align-items:center;gap:4px;flex-shrink:0">
                ${isActive ? '<span class="badge badge-active-red">★ Activa</span>' : `<span class="badge ${r.isUserRoute ? 'badge-user' : diffCls}">${r.isUserRoute ? 'Propia' : escapeHtml(r.difficulty)}</span>`}
                <button type="button" class="btn btn-ghost btn-sm" data-cat-route-card="${escapeAttr(r.id)}" data-help="Asignar categorías." style="padding:2px 4px;font-size:11px">🏷</button>
                <button type="button" class="btn btn-ghost btn-sm" data-del-route="${escapeAttr(r.id)}" data-help="${r.isUserRoute ? 'Eliminar ruta propia.' : 'Ocultar ruta original (restaurable en Ajustes).'}" style="padding:2px 5px;color:var(--accent-danger)">🗑</button>
              </div>
            </div>
            <div class="route-card-body-row">
              <div class="route-card-info-col">
                <div class="route-card-zone">
                  <span class="route-act-pill act-${actMeta.key}" data-help="Tipo de ruta: ${escapeAttr(actMeta.label)}">${actMeta.full}</span>
                  ${typePill}
                  <span>${escapeHtml(r.zone)}</span>
                  ${proxKm !== null ? `<span class="prox-pill mono">a ${proxKm} km</span>` : ''}
                </div>
                ${r.placeInfo ? `<div class="route-card-place">📍 ${escapeHtml(r.placeInfo)}</div>` : ''}
                ${catPillsHtml}
                <div class="route-card-stats">
                  <div class="mini-stat">
                    <span class="mini-stat-val mono">${s.distanceKm.toFixed(1)} km</span>
                    <span class="mini-stat-lbl">Dist.</span>
                  </div>
                  <div class="mini-stat">
                    <span class="mini-stat-val mono">+${s.ascentM} m</span>
                    <span class="mini-stat-lbl">Subida</span>
                  </div>
                  <div class="mini-stat">
                    <span class="mini-stat-val mono">${s.avgSpeedKmh} km/h</span>
                    <span class="mini-stat-lbl">Vel.</span>
                  </div>
                </div>
              </div>
              ${r.mapThumb ? `<div class="route-card-thumb-col"><img class="route-card-map-thumb" src="${escapeAttr(r.mapThumb)}" loading="lazy" alt="Mapa de pendiente" /></div>` : ''}
            </div>
            <div class="route-card-foot">
              <span>📍 ${r.pois.length} · 📷 ${photoCount} · 💬 ${r.comments.length}</span>
              <div style="display:flex;align-items:center;gap:5px">
                ${tracksBadgeHtml}
                <button type="button" class="btn btn-secondary btn-sm route-card-foot-btn" data-stats-route-card="${escapeAttr(r.id)}" data-help="Abre el panel completo de estadísticas de esta ruta.">📋 Ficha</button>
              </div>
            </div>
          </article>`;
      })
      .join('');

    container.querySelectorAll('label[data-vis-wrap]').forEach((lbl) => {
      lbl.addEventListener('click', (ev) => ev.stopPropagation());
    });

    container.querySelectorAll('input[data-map-vis]').forEach((chk) => {
      chk.addEventListener('change', (ev) => {
        ev.stopPropagation();
        toggleMapRouteVisibility(chk.dataset.mapVis, chk.checked);
      });
    });

    container.querySelectorAll('button[data-stats-route-card]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openRouteStatsModal(btn.dataset.statsRouteCard, null);
      });
    });

    container.querySelectorAll('button[data-cat-route-card]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const r = getRouteById(btn.dataset.catRouteCard);
        if (r) {
          openAssignCategoryModal({
            title: `Categorías de «${r.name}»`,
            routeIds: [r.id]
          });
        }
      });
    });

    container.querySelectorAll('button[data-del-route]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        deleteUserRoute(btn.dataset.delRoute);
      });
    });

    container.querySelectorAll('.route-card').forEach((card) => {
      card.addEventListener('click', () => {
        selectRoute(card.dataset.routeId, true);
        if (window.innerWidth <= 920) closeMobileSidebar();
      });
    });
  }

  function isPoiExclusiveToRoute(routeId, poi, allRoutes) {
    if (!poi) return true;
    const libId = poi.libraryPoiId || null;
    for (const r of allRoutes) {
      if (r.id === routeId) continue;
      if ((r.pois || []).some((op) => (libId && op.libraryPoiId === libId) || (window.GPXEngine.haversineMeters(op.lat, op.lon, poi.lat, poi.lon) < 25 && normText(op.name) === normText(poi.name)))) {
        return false;
      }
    }
    return true;
  }

  function deleteUserRoute(routeId) {
    const userRoute = state.userRoutes.find((r) => r.id === routeId);
    const builtInRoute = !userRoute ? window.SanlucarLibrary.ROUTES.find((r) => r.id === routeId) : null;
    const rawRoute = userRoute || builtInRoute;
    if (!rawRoute) return;
    const route = hydrateRoute(rawRoute);
    const allRoutes = getAllRoutes();
    const pois = Array.isArray(route.pois) ? route.pois : [];
    const stats = route.analyzed && route.analyzed.stats ? route.analyzed.stats : { distanceKm: 0, ascentM: 0 };
    const cats = (window.SanlucarLibrary && window.SanlucarLibrary.POI_CATEGORIES) || {};

    let overlay = document.getElementById('deleteRouteConfirmModal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'deleteRouteConfirmModal';
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '9650';
      document.body.appendChild(overlay);
    }

    const poisHtml = pois.length
      ? `<div style="max-height:190px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;margin:8px 0;padding:6px;border-radius:7px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle)">
          ${pois
            .map((p) => {
              const cat = cats[p.category] || { icon: '📍', label: 'POI' };
              const excl = isPoiExclusiveToRoute(routeId, p, allRoutes);
              const badge = p.isLibRef
                ? (excl ? '<span class="badge badge-mod" style="font-size:9.5px">Ref. Bib. (solo aquí)</span>' : '<span class="badge badge-easy" style="font-size:9.5px">Compartido</span>')
                : (excl ? '<span class="badge badge-hard" style="font-size:9.5px">Creado/Import. aquí</span>' : '<span class="badge badge-easy" style="font-size:9.5px">Compartido</span>');
              return `<div style="display:flex;align-items:center;gap:6px;font-size:11px">
                ${p.photo ? `<img src="${escapeAttr(p.photo)}" style="width:28px;height:28px;object-fit:cover;border-radius:4px;flex-shrink:0"/>` : `<span style="width:28px;text-align:center;flex-shrink:0">${cat.icon}</span>`}
                <div style="min-width:0;flex:1">
                  <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(p.name)}</div>
                  <div style="font-size:10px;color:var(--ink-muted)">${escapeHtml(cat.label)}</div>
                </div>
                ${badge}
              </div>`;
            })
            .join('')}
        </div>`
      : `<div style="font-size:11.5px;color:var(--ink-muted);margin:6px 0">Esta ruta no tiene puntos asociados.</div>`;

    const poiChoiceHtml = pois.length
      ? `<div style="display:flex;flex-direction:column;gap:5px;margin:8px 0 10px;font-size:11.5px">
          <label class="check-row" style="margin:0"><input type="radio" name="delRoutePoiMode" value="all_exclusive" checked /><span>Borrar solo los POIs exclusivos de esta ruta (los compartidos se conservan)</span></label>
          <label class="check-row" style="margin:0"><input type="radio" name="delRoutePoiMode" value="keep_library" /><span>Dejar/pasar todos los POIs a Biblioteca</span></label>
          <label class="check-row" style="margin:0"><input type="radio" name="delRoutePoiMode" value="delete_all_incl_library" /><span>Borrar todos los POIs de esta ruta aunque estén en Biblioteca</span></label>
        </div>`
      : '';

    overlay.innerHTML = `<div class="modal" style="max-width:430px;max-height:86vh;overflow-y:auto;padding:14px">
      <div class="modal-head" style="margin-bottom:6px">
        <h3 class="modal-title" style="font-size:14px;color:var(--accent-danger)">🗑 ${userRoute ? 'Eliminar ruta' : 'Ocultar ruta original'}</h3>
        <button type="button" class="btn btn-ghost btn-sm" id="delRouteCancelX">✕</button>
      </div>
      <div style="font-size:12.5px;font-weight:800;color:var(--ink-primary)">${escapeHtml(route.name)}</div>
      <div class="mono" style="font-size:10.5px;color:var(--ink-muted);margin:2px 0 6px">
        ${escapeHtml(route.zone || '')} · ${Number(stats.distanceKm || 0).toFixed(1)} km · +${Math.round(stats.ascentM || 0)} m · ${pois.length} punto(s)
      </div>
      ${poisHtml}
      ${poiChoiceHtml}
      <div style="display:flex;gap:8px">
        <button type="button" class="btn btn-secondary btn-sm" id="delRouteCancelBtn" style="flex:1">Cancelar</button>
        <button type="button" class="btn btn-danger btn-sm" id="delRouteConfirmBtn" style="flex:1;background:#dc2626;color:#fff">🗑 Confirmar</button>
      </div>
    </div>`;
    overlay.classList.add('open');

    const closeModal = () => overlay.classList.remove('open');
    if ($('delRouteCancelX')) $('delRouteCancelX').onclick = closeModal;
    if ($('delRouteCancelBtn')) $('delRouteCancelBtn').onclick = closeModal;
    if ($('delRouteConfirmBtn')) {
      $('delRouteConfirmBtn').onclick = () => {
        const modeEl = overlay.querySelector('input[name="delRoutePoiMode"]:checked');
        const poiMode = modeEl ? modeEl.value : 'all_exclusive';
        closeModal();
        executeRouteDeletion(routeId, userRoute, route, pois, allRoutes, poiMode);
      };
    }
  }

  function executeRouteDeletion(routeId, userRoute, route, pois, allRoutes, poiMode, { silent = false } = {}) {
    // Handle route POIs according to user choice
    if (pois.length > 0 || poiMode === 'delete_all_incl_library') {
      if (poiMode === 'keep_library') {
        pois.forEach((p) => {
          if (!p.libraryPoiId) {
            const newLp = {
              id: 'libpoi-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
              name: p.name || 'Punto de biblioteca',
              category: p.category || 'naturaleza',
              lat: Number(p.lat),
              lon: Number(p.lon),
              description: p.description || '',
              author: p.author || getDefaultAuthorName(),
              photo: p.photo || null,
              photos: p.photo ? [p.photo] : [],
              exif: p.exif || null,
              comments: Array.isArray(p.comments) ? [...p.comments] : [],
              linkedRouteIds: [],
              relatedItems: [],
              createdAt: p.createdAt || Date.now(),
              updatedAt: Date.now()
            };
            if (!Array.isArray(state.libraryPois)) state.libraryPois = [];
            state.libraryPois.unshift(newLp);
            if (state.selectedMapPoiUids) state.selectedMapPoiUids.add(`lib:${newLp.id}`);
          }
        });
      } else if (poiMode === 'delete_all_incl_library') {
        const libIdsToDelete = new Set();
        const delBuiltInPoiIds = new Set(state.deletedPoiIds || []);
        pois.forEach((p) => {
          if (!p) return;
          if (p.libraryPoiId) libIdsToDelete.add(p.libraryPoiId);
          if (p.id) {
            delBuiltInPoiIds.add(p.id);
            delete state.userPoiComments[p.id];
            delete state.userPoiPhotos[p.id];
            delete state.userPoiEdits[p.id];
            if (state.selectedMapPoiUids) state.selectedMapPoiUids.delete(`route:${routeId}:${p.id}`);
          }
        });
        (state.libraryPois || []).forEach((lp) => {
          if (lp && Array.isArray(lp.linkedRouteIds) && lp.linkedRouteIds.includes(routeId)) {
            libIdsToDelete.add(lp.id);
          }
        });
        if (libIdsToDelete.size > 0) {
          state.libraryPois = (state.libraryPois || []).filter((lp) => !libIdsToDelete.has(lp.id));
          Object.keys(state.userPoisByRoute || {}).forEach((rid) => {
            const arr = state.userPoisByRoute[rid];
            if (!Array.isArray(arr)) return;
            state.userPoisByRoute[rid] = arr.filter((p) => !(p && p.libraryPoiId && libIdsToDelete.has(p.libraryPoiId) && p.isLibRef));
          });
          libIdsToDelete.forEach((lid) => {
            delete state.userPoiComments[lid];
            delete state.userPoiPhotos[lid];
            delete state.userPoiEdits[lid];
            if (state.selectedMapPoiUids) state.selectedMapPoiUids.delete(`lib:${lid}`);
          });
        }
        state.deletedPoiIds = Array.from(delBuiltInPoiIds);
      } else if (poiMode === 'all_exclusive') {
        const libIdsToDelete = new Set();
        pois.forEach((p) => {
          if (p && p.libraryPoiId && isPoiExclusiveToRoute(routeId, p, allRoutes)) {
            libIdsToDelete.add(p.libraryPoiId);
          }
        });
        if (libIdsToDelete.size > 0) {
          state.libraryPois = (state.libraryPois || []).filter((lp) => !libIdsToDelete.has(lp.id));
          libIdsToDelete.forEach((lid) => {
            if (state.selectedMapPoiUids) state.selectedMapPoiUids.delete(`lib:${lid}`);
          });
        }
      } else if (poiMode === 'imported') {
        // Backward-compatible: delete only library POIs created exclusively for this route (not manually shared ones)
        const libIdsToDelete = new Set();
        pois.forEach((p) => {
          if (p && p.libraryPoiId && !p.isLibRef && isPoiExclusiveToRoute(routeId, p, allRoutes)) {
            libIdsToDelete.add(p.libraryPoiId);
          }
        });
        if (libIdsToDelete.size > 0) {
          state.libraryPois = (state.libraryPois || []).filter((lp) => !libIdsToDelete.has(lp.id));
          libIdsToDelete.forEach((lid) => {
            if (state.selectedMapPoiUids) state.selectedMapPoiUids.delete(`lib:${lid}`);
          });
        }
      }
      // Always unlink deleted routeId from any remaining library POIs
      (state.libraryPois || []).forEach((lp) => {
        if (Array.isArray(lp.linkedRouteIds)) {
          lp.linkedRouteIds = lp.linkedRouteIds.filter((id) => id !== routeId);
        }
      });
    }

    if (userRoute) {
      removeRoutesPermanently([routeId], { silent });
      if (!silent) {
        savePersistedState();
        toast(`Ruta propia «${route.name}» eliminada.`);
      }
    } else {
      const delSet = new Set(state.deletedRouteIds || []);
      delSet.add(routeId);
      state.deletedRouteIds = Array.from(delSet);
      state.selectedMapRouteIds.delete(routeId);
      if (!silent) {
        savePersistedState();
        renderMultiRoutesOnMap();
        updateMapSelectionBar();
        updateHiddenOriginInfo();
        toast(`Ruta original «${route.name}» ocultada (restaurable en Ajustes).`);
      }
    }

    if (silent) return;

    renderCategoryChips();
    if (state.activeTab === 'pois') renderPoisTab();

    if (state.activeRouteId === routeId) {
      const remaining = getAllRoutes();
      if (remaining.length > 0) selectRoute(remaining[0].id, true);
      else {
        state.activeRouteId = null;
        if (routeLayerGroup) routeLayerGroup.clearLayers();
        if (poiLayerGroup) poiLayerGroup.clearLayers();
        renderRoutesList();
        renderRouteDetail(null);
        updateMapSelectionBar();
      }
    } else {
      renderRoutesList();
    }
  }

  function openBulkDeleteRoutesModal(scope = 'filtered') {
    const isSelectedScope = scope === 'selected';
    const targets = isSelectedScope
      ? Array.from(state.selectedMapRouteIds || []).map((id) => getRouteById(id)).filter(Boolean)
      : getFilteredRoutes({ ignoreProximity: false }).map((x) => x.route);
    if (targets.length === 0) {
      toast(isSelectedScope
        ? 'No hay rutas seleccionadas para borrar.'
        : 'No hay rutas que cumplan el filtro actual para borrar.');
      return;
    }
    const totalPois = targets.reduce((acc, r) => acc + ((r.pois && r.pois.length) || 0), 0);

    let overlay = document.getElementById('bulkDeleteRoutesModal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'bulkDeleteRoutesModal';
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '9700';
      document.body.appendChild(overlay);
    }

    const previewHtml = targets.slice(0, 8)
      .map((r) => `<div style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${r.isUserRoute ? '🗺' : '📦'} ${escapeHtml(r.name)} (${(r.pois || []).length} POIs)</div>`)
      .join('') + (targets.length > 8 ? `<div style="font-size:10.5px;color:var(--ink-muted)">… y ${targets.length - 8} más</div>` : '');

    overlay.innerHTML = `<div class="modal" style="max-width:440px;max-height:86vh;overflow-y:auto;padding:14px">
      <div class="modal-head" style="margin-bottom:6px">
        <h3 class="modal-title" style="font-size:14px;color:var(--accent-danger)">🗑 ${isSelectedScope ? 'Borrar rutas seleccionadas' : 'Borrado masivo de rutas'}</h3>
        <button type="button" class="btn btn-ghost btn-sm" id="bulkDelRouteCloseX">✕</button>
      </div>
      <div style="font-size:12px;color:var(--ink-primary);margin-bottom:6px">
        Se van a eliminar/ocultar <strong>${targets.length} ruta(s)</strong> ${isSelectedScope ? 'seleccionadas' : 'que cumplen el filtro actual'} (${totalPois} POI(s) en total).
      </div>
      <div style="font-size:11px;color:var(--accent-danger);background:var(--bg-surface-alt);border:1px solid rgba(220,38,38,0.35);border-radius:6px;padding:6px 8px;margin-bottom:8px">
        ⚠️ Durante el borrado podrás pulsar <strong>⏹ Parar</strong> para detener el proceso en cualquier momento, pero las rutas ya borradas <strong>no se pueden recuperar</strong>.
      </div>
      <div style="max-height:140px;overflow-y:auto;padding:6px 8px;border-radius:6px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle);margin-bottom:8px;display:flex;flex-direction:column;gap:3px">
        ${previewHtml}
      </div>
      <div style="display:flex;flex-direction:column;gap:5px;margin:6px 0 10px;font-size:11.5px">
        <label class="check-row" style="margin:0"><input type="radio" name="bulkDelRoutePoiMode" value="all_exclusive" checked /><span>Borrar solo los POIs exclusivos de estas rutas (los compartidos se conservan)</span></label>
        <label class="check-row" style="margin:0"><input type="radio" name="bulkDelRoutePoiMode" value="keep_library" /><span>Dejar/pasar todos los POIs a Biblioteca</span></label>
        <label class="check-row" style="margin:0"><input type="radio" name="bulkDelRoutePoiMode" value="delete_all_incl_library" /><span>Borrar todos los POIs de estas rutas aunque estén en Biblioteca</span></label>
      </div>
      <div style="display:flex;gap:8px">
        <button type="button" class="btn btn-secondary btn-sm" id="bulkDelRouteCancel" style="flex:1">Cancelar</button>
        <button type="button" class="btn btn-danger btn-sm" id="bulkDelRouteConfirm" style="flex:1;background:#dc2626;color:#fff">🗑 Borrar ${targets.length}</button>
      </div>
    </div>`;
    overlay.classList.add('open');

    const closeModal = () => overlay.classList.remove('open');
    if ($('bulkDelRouteCloseX')) $('bulkDelRouteCloseX').onclick = closeModal;
    if ($('bulkDelRouteCancel')) $('bulkDelRouteCancel').onclick = closeModal;
    if ($('bulkDelRouteConfirm')) {
      $('bulkDelRouteConfirm').onclick = async () => {
        const modeEl = overlay.querySelector('input[name="bulkDelRoutePoiMode"]:checked');
        const poiMode = modeEl ? modeEl.value : 'all_exclusive';
        closeModal();
        const prog = createAsyncProgressController({
          title: isSelectedScope ? '🗑 Borrando rutas seleccionadas' : '🗑 Borrando rutas filtradas',
          subtitle: 'Si pulsas ⏹ Parar se detiene el proceso; las rutas ya eliminadas no se pueden recuperar.',
          cancelLabel: '⏹ Parar'
        });
        let deletedCount = 0;
        const deletedIds = new Set();
        for (let i = 0; i < targets.length; i++) {
          if (prog.isCancelled()) break;
          const r = targets[i];
          const allRoutes = getAllRoutes();
          const userRoute = (state.userRoutes || []).find((ur) => ur.id === r.id) || null;
          executeRouteDeletion(r.id, userRoute, r, r.pois || [], allRoutes, poiMode, { silent: true });
          deletedIds.add(r.id);
          deletedCount++;
          prog.update(i + 1, targets.length, `🗑 ${r.name}`);
          await new Promise((res) => setTimeout(res, 10));
        }
        const wasCancelled = prog.isCancelled();
        prog.close();

        if (state.activeRouteId && deletedIds.has(state.activeRouteId)) {
          state.activeRouteId = null;
          state.activeExecutionId = null;
          if (routeLayerGroup) routeLayerGroup.clearLayers();
          if (poiLayerGroup) poiLayerGroup.clearLayers();
          if (executionLayerGroup) executionLayerGroup.clearLayers();
        }
        savePersistedState();
        renderCategoryChips();
        renderMultiRoutesOnMap();
        renderRoutesList();
        renderPoisTab();
        renderUnifiedPoisOnMap();
        renderRouteDetail(getActiveRoute());
        updateMapSelectionBar();
        updateHiddenOriginInfo();
        toast(wasCancelled
          ? `⏹ Borrado detenido: ${deletedCount} de ${targets.length} ruta(s) eliminadas.`
          : `🗑 ${deletedCount} ruta(s) eliminadas correctamente.`);
      };
    }
  }

  function isPoiDeletable(route, poi) {
    return Boolean(route && poi);
  }

  function refreshActiveRouteViews() {
    if (state.editor && state.editor.active) {
      renderEditorLayer();
      renderRouteDetail(getEditorWorkingRoute());
      return;
    }
    const updated = getActiveRoute();
    if (!updated) return;
    renderRoutesList();
    renderRouteDetail(updated);
    renderRouteOnMap(updated, false);
    if (!state.record.active || state.follow.active) {
      chart.setData(updated.analyzed, updated.pois, state.follow.progress ? state.follow.progress.index : null);
    }
    updateSharePreview(updated);
  }

  function deletePoi(poiId) {
    if (state.editor && state.editor.active) {
      const poi = (state.editor.workingPois || []).find((p) => p.id === poiId);
      if (!poi) return;
      if (!confirm(`¿Eliminar el punto "${poi.name}" de esta copia en edición?`)) return;
      pushEditorUndo();
      state.editor.workingPois = state.editor.workingPois.filter((p) => p.id !== poiId);
      map.closePopup();
      toast(`Punto «${poi.name}» eliminado de la copia en edición.`);
      refreshActiveRouteViews();
      return;
    }
    const route = getActiveRoute();
    if (!route) return;
    const poi = route.pois.find((p) => p.id === poiId);
    if (!poi) return;
    if (!confirm(`¿Eliminar el punto "${poi.name}"?`)) return;

    const edit = state.userPoiEdits[poiId];
    const effLibId = (edit && edit.libraryPoiId !== undefined) ? edit.libraryPoiId : poi.libraryPoiId;
    const isRouteCustom = Boolean(poi.isRouteCustom || (edit && edit.isRouteCustom));

    let removedFromUser = false;
    if (state.userPoisByRoute[route.id]) {
      const before = state.userPoisByRoute[route.id].length;
      state.userPoisByRoute[route.id] = state.userPoisByRoute[route.id].filter((p) => p.id !== poiId);
      if (state.userPoisByRoute[route.id].length < before) removedFromUser = true;
    }
    const rawUserRoute = state.userRoutes.find((r) => r.id === route.id);
    if (rawUserRoute && Array.isArray(rawUserRoute.pois)) {
      const before = rawUserRoute.pois.length;
      rawUserRoute.pois = rawUserRoute.pois.filter((p) => p.id !== poiId);
      if (rawUserRoute.pois.length < before) removedFromUser = true;
    }
    if (!removedFromUser) {
      const delSet = new Set(state.deletedPoiIds || []);
      delSet.add(poiId);
      state.deletedPoiIds = Array.from(delSet);
    }
    if (state.selectedMapPoiUids) state.selectedMapPoiUids.delete(`route:${route.id}:${poiId}`);
    if (state.routePlanPoiUids) state.routePlanPoiUids.delete(`route:${route.id}:${poiId}`);
    delete state.userPoiEdits[poiId];
    delete state.userPoiPhotos[poiId];
    delete state.userPoiComments[poiId];
    markRouteModified(route.id);

    if (effLibId) {
      const lp = (state.libraryPois || []).find((x) => x.id === effLibId);
      if (lp) {
        lp.linkedRouteIds = (lp.linkedRouteIds || []).filter((rid) => rid !== route.id);
        const stillUsedInOtherRoute = getAllRoutes().some((r) =>
          (r.pois || []).some((p) => {
            const pe = state.userPoiEdits[p.id];
            const eLib = (pe && pe.libraryPoiId !== undefined) ? pe.libraryPoiId : p.libraryPoiId;
            return eLib === effLibId;
          })
        );
        if (!isRouteCustom && lp.linkedRouteIds.length === 0 && !stillUsedInOtherRoute) {
          state.libraryPois = (state.libraryPois || []).filter((x) => x.id !== effLibId);
          if (state.selectedMapPoiUids) state.selectedMapPoiUids.delete(`lib:${effLibId}`);
          if (state.routePlanPoiUids) state.routePlanPoiUids.delete(`lib:${effLibId}`);
          delete state.userPoiComments[effLibId];
          delete state.userPoiPhotos[effLibId];
          delete state.userPoiEdits[effLibId];
        }
      }
    }

    savePersistedState();
    map.closePopup();
    toast(`Punto «${poi.name}» eliminado.`);
    refreshActiveRouteViews();
  }

  function removeRoutePoiPhoto(poiId) {
    if (state.editor && state.editor.active) {
      const poi = (state.editor.workingPois || []).find((p) => p.id === poiId);
      if (!poi || !poi.photo) return;
      if (!confirm(`¿Quitar la foto del punto "${poi.name}" en esta copia en edición?`)) return;
      pushEditorUndo();
      poi.photo = null;
      poi.exif = null;
      map.closePopup();
      toast(`Foto eliminada del punto «${poi.name}» en la copia.`);
      refreshActiveRouteViews();
      return;
    }
    const route = getActiveRoute();
    if (!route) return;
    const poi = route.pois.find((p) => p.id === poiId);
    if (!poi || !poi.photo) return;
    if (!confirm(`¿Quitar la foto del punto "${poi.name}"?`)) return;

    // Clear embedded photo on user-owned POI objects if present
    const extraList = state.userPoisByRoute[route.id] || [];
    const extraMatch = extraList.find((p) => p.id === poiId);
    if (extraMatch) { extraMatch.photo = null; extraMatch.exif = null; }
    const rawUserRoute = state.userRoutes.find((r) => r.id === route.id);
    if (rawUserRoute && Array.isArray(rawUserRoute.pois)) {
      const rawMatch = rawUserRoute.pois.find((p) => p.id === poiId);
      if (rawMatch) { rawMatch.photo = null; rawMatch.exif = null; }
    }
    state.userPoiPhotos[poiId] = { removed: true, photo: null, exif: null };
    markRouteModified(route.id);
    savePersistedState();
    map.closePopup();
    toast(`Foto eliminada del punto «${poi.name}».`);
    refreshActiveRouteViews();
  }

  function getActiveExecution(route = getActiveRoute()) {
    if (!route || !state.activeExecutionId || (state.editor && state.editor.active)) return null;
    const list = state.routeExecutionsByRoute[route.id];
    if (!Array.isArray(list)) return null;
    return list.find((ex) => ex.id === state.activeExecutionId) || null;
  }

  function refreshActiveExecutionViews(route = getActiveRoute(), exec = getActiveExecution(route)) {
    if (!route || !exec) return;
    if (!Array.isArray(exec.pois)) exec.pois = [];
    if (!Array.isArray(exec.comments)) exec.comments = [];
    const execAnalyzed = getAnalyzedExecution(exec, exec.activity || route.activity || 'senderismo');
    renderExecutionOnMap(exec, false);
    if (execAnalyzed && chart) chart.setData(execAnalyzed, exec.pois, null);
    if (execAnalyzed) renderTelemetryBar({ analyzed: execAnalyzed, health: exec.health }, null);
    renderRouteDetail(route);
    syncTelemetryExecutionControls();
    if (state.activeTab === 'activities') renderActivitiesTab();
  }

  function deleteExecPoi(poiId) {
    const route = getActiveRoute();
    const exec = getActiveExecution(route);
    if (!route || !exec || !Array.isArray(exec.pois)) return;
    const poi = exec.pois.find((p) => p.id === poiId);
    if (!poi) return;
    if (!confirm(`¿Eliminar el punto "${poi.name}" de este recorrido?`)) return;
    exec.pois = exec.pois.filter((p) => p.id !== poiId);
    savePersistedState();
    map.closePopup();
    toast(`Punto «${poi.name}» eliminado del recorrido.`);
    refreshActiveExecutionViews(route, exec);
  }

  function removeExecPoiPhoto(poiId) {
    const route = getActiveRoute();
    const exec = getActiveExecution(route);
    if (!route || !exec || !Array.isArray(exec.pois)) return;
    const poi = exec.pois.find((p) => p.id === poiId);
    if (!poi || !poi.photo) return;
    if (!confirm(`¿Quitar la foto del punto "${poi.name}"?`)) return;
    poi.photo = null;
    poi.exif = null;
    savePersistedState();
    map.closePopup();
    toast(`Foto eliminada del punto «${poi.name}».`);
    refreshActiveExecutionViews(route, exec);
  }

  function promoteExecPoiToLibrary(poiId) {
    const route = getActiveRoute();
    const exec = getActiveExecution(route);
    if (!route || !exec || !Array.isArray(exec.pois)) return;
    const poi = exec.pois.find((p) => p.id === poiId);
    if (!poi) return;
    addPoiToLibrary({
      name: poi.name,
      category: poi.category || 'naturaleza',
      lat: poi.lat,
      lon: poi.lon,
      description: poi.description || `Punto de recorrido «${exec.name}»`,
      author: poi.author || getDefaultAuthorName(),
      photo: poi.photo || null,
      exif: poi.exif || null,
      comments: Array.isArray(poi.comments) ? poi.comments.map((c) => ({ ...c })) : [],
      linkedRouteIds: [route.id]
    });
    if (state.activeTab === 'pois') renderPoisTab();
    renderUnifiedPoisOnMap();
    toast(`📚 Punto «${poi.name}» copiado a la Biblioteca POI.`);
  }

  function deleteExecComment(cmtIdx) {
    const route = getActiveRoute();
    const exec = getActiveExecution(route);
    if (!route || !exec || !Array.isArray(exec.comments) || !exec.comments[cmtIdx]) return;
    if (!confirm('¿Eliminar este comentario del recorrido?')) return;
    exec.comments.splice(cmtIdx, 1);
    savePersistedState();
    toast('Comentario eliminado del recorrido.');
    renderRouteDetail(route);
  }

  /* ========================================================================
     TAB 2: Detalle, POIs con Fotos/EXIF y Comentarios
     ======================================================================== */

  function renderExifChipsHtml(exif) {
    if (!exif) return '';
    const chips = [];
    if (exif.camera) chips.push(`📷 ${exif.camera}`);
    if (exif.dateFormatted) chips.push(`🕒 ${exif.dateFormatted}`);
    if (exif.focal) chips.push(exif.focal);
    if (exif.fNumber) chips.push(exif.fNumber);
    if (exif.exposure) chips.push(exif.exposure);
    if (exif.iso) chips.push(exif.iso);
    if (exif.hasGps) chips.push(`🛰 ${exif.lat.toFixed(4)}, ${exif.lon.toFixed(4)}`);
    if (exif.altitude !== null && exif.altitude !== undefined) chips.push(`⛰ ${exif.altitude}m`);
    if (exif.width && exif.height) chips.push(`${exif.width}×${exif.height}`);
    if (chips.length === 0 && exif.summaryText) chips.push(exif.summaryText);
    return chips.map((c) => `<span class="exif-chip">${escapeHtml(c)}</span>`).join('');
  }

  function renderExifFullTableHtml(exif) {
    if (!exif) return '<div style="color:var(--ink-muted)">Sin metadatos EXIF registrados.</div>';
    const rows = [];
    const add = (k, v) => { if (v !== null && v !== undefined && v !== '') rows.push([k, String(v)]); };
    add('Archivo', exif.fileName);
    add('Dimensiones', exif.width && exif.height ? `${exif.width} × ${exif.height} px (${exif.fileSizeKb || '?'} KB)` : null);
    add('Fecha captura', exif.dateFormatted ? `${exif.dateFormatted} (${exif.dateSource || 'EXIF'})` : null);
    add('Cámara', exif.camera);
    add('Objetivo', exif.lens);
    add('Parámetros', [exif.focal, exif.fNumber, exif.exposure, exif.iso].filter(Boolean).join(' · '));
    add('GPS EXIF', exif.hasGps ? `${exif.lat}, ${exif.lon}` : 'No incluido en original');
    add('Altitud EXIF', exif.altitude !== null && exif.altitude !== undefined ? `${exif.altitude} m` : null);
    add('Software', exif.software);

    if (exif.allFields) {
      const skip = new Set(['Make', 'Model', 'LensModel', 'DateTimeOriginal', 'FNumber', 'ExposureTime', 'ISO', 'FocalLength', 'latitude', 'longitude', 'GPSAltitude', 'Software']);
      for (const [k, v] of Object.entries(exif.allFields)) {
        if (!skip.has(k)) add(k, v);
      }
    }

    return rows
      .map(([k, v]) => `<div class="exif-kv"><strong>${escapeHtml(k)}</strong><span class="mono" style="text-align:right">${escapeHtml(v)}</span></div>`)
      .join('');
  }

  function buildDetailGeotagHtml(isExecView, isGlobalMode) {
    const curGeotagMode = state.geotagMatchMode === 'gps' || state.geotagMatchMode === 'auto' ? state.geotagMatchMode : 'time';
    const isOpen = isGlobalMode || state.photoBatch.length > 0;
    const globalHelp = 'Busca en la fuente de fotos (galería o directorio) y encuentra por fecha o por datos de geolocalización si hay rutas o recorridos para asignarlos como POI de observación. Si la fecha/hora coincide, al recorrido o ruta que corresponda; en caso de solo tener datos por GPS coincidente se asocia a la ruta que coincida si hay, y si no, busca si hay recorrido.';
    const localHelp = `Selecciona fotos del dispositivo o de la galería para situarlas por metadatos GPS o por hora en ${isExecView ? 'este recorrido' : 'la ruta'}, crear POIs y descargar JPEG con GPS EXIF.`;
    return `
        <details class="detail-geotag-box" id="detailGeotagDetails" ${isOpen ? 'open' : ''}>
          <summary data-help="${isGlobalMode ? globalHelp : localHelp}">
            <span>📷 GeoTag fotos (<span id="detailGeotagCount">${state.photoBatch.length}</span>)</span>
            <span>▾</span>
          </summary>
          <div class="detail-geotag-body">
            <div class="form-row" style="margin-bottom:6px">
              <button type="button" class="btn btn-primary btn-sm" id="btnChooseBatchPhotos" data-help="${isGlobalMode ? globalHelp : 'Abre el directorio de tu móvil u ordenador para elegir una o varias fotos.'}">📂 Elegir fotos</button>
              <button type="button" class="btn btn-secondary btn-sm" id="btnMatchGalleryPhotos" data-help="${isGlobalMode ? globalHelp : 'Busca fotos de tu galería según el modo seleccionado (por defecto coincidiendo en hora).'}">🖼 De galería</button>
            </div>
            <input type="file" id="photoBatchInput" accept="image/*" multiple hidden />
            <div class="form-group" style="margin-bottom:5px">
              <label class="form-label" for="geotagMatchMode" data-help="Hora (timestamps): solo fotos de la misma hora. Auto (GPS / Hora): añade también si hay coordenadas GPS cercanas. Metadatos (GPS): solo por GPS.">Posicionar por</label>
              <select class="select" id="geotagMatchMode" style="font-size:11.5px;padding:4px 6px">
                <option value="time" ${curGeotagMode === 'time' ? 'selected' : ''}>🕒 Hora (timestamps)</option>
                <option value="auto" ${curGeotagMode === 'auto' ? 'selected' : ''}>🔄 Auto (GPS / Hora)</option>
                <option value="gps" ${curGeotagMode === 'gps' ? 'selected' : ''}>📍 Metadatos (GPS)</option>
              </select>
            </div>
            <div class="form-row" style="margin-bottom:5px">
              <div class="form-group" style="margin-bottom:0">
                <label class="form-label" for="geotagOffsetMin" data-help="Desfase en minutos (+ o −) entre el reloj de tu cámara y el móvil.">Desfase (m)</label>
                <input class="input mono" id="geotagOffsetMin" type="number" value="0" step="1" style="font-size:11.5px;padding:4px 6px" />
              </div>
              <div class="form-group" style="margin-bottom:0">
                <label class="form-label" for="geotagStartTime" data-help="Hora de inicio estimada si el GPX no incluye timestamps.">Inicio</label>
                <input class="input mono" id="geotagStartTime" type="datetime-local" style="font-size:11px;padding:4px 6px" />
              </div>
            </div>
            <div class="form-row" style="margin-bottom:5px">
              <button class="btn btn-secondary btn-sm" type="button" id="btnRecalcGeotags" data-help="Recalcula la posición GPS y asignaciones de las fotos.">🔄 Recalcular</button>
              <button class="btn btn-ghost btn-sm" type="button" id="btnClearPhotoBatch" data-help="Vacía el lote actual de fotos.">Limpiar</button>
            </div>
            <div id="photoBatchActionsCard" style="display:none;padding-top:6px;border-top:1px solid var(--border-subtle);margin-top:4px">
              <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:5px">
                <label class="check-row" style="margin:0;font-size:11px" data-help="Crear puntos de interés (POIs) en el mapa con foto y EXIF.">
                  <input type="checkbox" id="chkAutoCreatePois" checked />
                  <span>POIs (<span id="photoBatchCount">0</span>)</span>
                </label>
                <label class="check-row" style="margin:0;font-size:11px" data-help="Crear comentarios con miniatura.">
                  <input type="checkbox" id="chkAutoCreateComments" checked />
                  <span>Comentarios</span>
                </label>
              </div>
              <input class="input" id="geotagAuthorInput" type="text" placeholder="Autor" maxlength="40" style="font-size:11.5px;padding:4px 7px;margin-bottom:5px" />
              <div class="form-row">
                <button class="btn btn-primary btn-sm" type="button" id="btnApplyPhotosToRoute" data-help="Añade las fotos geoetiquetadas como POIs/comentarios.">✨ Añadir</button>
                <button class="btn btn-ochre btn-sm" type="button" id="btnDownloadGeotaggedZip" data-help="Descarga un archivo ZIP con las fotos JPEG y coordenadas GPS escritas en EXIF.">⬇ ZIP EXIF</button>
              </div>
            </div>
            <div class="geotag-list" id="geotagList"></div>
          </div>
        </details>`;
  }

  function bindDetailGeotagListeners() {
    const btnChoosePhotos = $('btnChooseBatchPhotos');
    const pbInput = $('photoBatchInput');
    if (btnChoosePhotos && pbInput) {
      btnChoosePhotos.addEventListener('click', () => pbInput.click());
      pbInput.addEventListener('change', (e) => {
        handlePhotoBatchFiles(e.target.files);
        pbInput.value = '';
      });
    }
    if ($('btnMatchGalleryPhotos')) {
      $('btnMatchGalleryPhotos').addEventListener('click', () => matchGalleryPhotosForCurrentTarget());
    }
    if ($('geotagMatchMode')) {
      $('geotagMatchMode').addEventListener('change', (ev) => {
        state.geotagMatchMode = ev.target.value === 'gps' || ev.target.value === 'auto' ? ev.target.value : 'time';
        recalcPhotoBatchGeotags();
      });
    }
    if ($('geotagOffsetMin')) {
      $('geotagOffsetMin').addEventListener('input', recalcPhotoBatchGeotags);
      $('geotagOffsetMin').addEventListener('change', recalcPhotoBatchGeotags);
    }
    if ($('geotagStartTime')) $('geotagStartTime').addEventListener('change', recalcPhotoBatchGeotags);
    if ($('btnRecalcGeotags')) $('btnRecalcGeotags').addEventListener('click', recalcPhotoBatchGeotags);
    if ($('btnClearPhotoBatch')) {
      $('btnClearPhotoBatch').addEventListener('click', () => {
        state.photoBatch = [];
        state.previewPhotoBatchIdx = null;
        renderPhotoBatchCards();
        renderMapOverlays();
      });
    }
    if ($('btnApplyPhotosToRoute')) $('btnApplyPhotosToRoute').addEventListener('click', applyPhotoBatchToActiveRoute);
    if ($('btnDownloadGeotaggedZip')) {
      $('btnDownloadGeotaggedZip').addEventListener('click', async () => {
        const target = getPhotoBatchTarget();
        if (state.photoBatch.length === 0) return;
        try {
          toast('Escribiendo metadatos GPS EXIF y creando ZIP...');
          await window.PhotoExifEngine.downloadGeotaggedZip(state.photoBatch, target ? target.name : 'geoData_fotos');
          toast('ZIP con fotos geoetiquetadas descargado.');
        } catch (err) {
          toast('Error generando ZIP: ' + err.message);
        }
      });
    }
    renderPhotoBatchCards();
  }

  function renderRouteDetail(route) {
    const el = $('detailContent');
    if (state.editor && state.editor.active) {
      route = getEditorWorkingRoute();
    }
    const isEditing = Boolean(state.editor && state.editor.active);
    if (!route) {
      const createCardHtml = `
        <div class="panel-card" style="border-color:var(--accent-pine)">
          <div class="panel-card-title" data-help="Dibuja una ruta nueva desde cero tocando puntos o deslizando el dedo en el mapa.">✏️ Crear ruta</div>
          <button class="btn btn-primary btn-sm btn-block" id="btnStartCreateRoute" type="button">✏️ Crear en mapa</button>
        </div>`;
      if (state.record.active) {
        el.innerHTML = `
          ${createCardHtml}
          <div class="panel-card">
            <div class="panel-card-title">🔴 Grabando (${state.record.points.length} pts · ${state.record.pois.length} POIs)</div>
            <div class="form-row">
              <button class="btn btn-ochre btn-sm" id="btnEmptyRecAddPoi">📍 +Punto</button>
              <button class="btn btn-primary btn-sm" id="btnEmptyGoGps">■ Guardar GPS</button>
            </div>
          </div>`;
        if ($('btnStartCreateRoute')) $('btnStartCreateRoute').addEventListener('click', () => startRouteEditor('create', null));
        if ($('btnEmptyRecAddPoi')) {
          $('btnEmptyRecAddPoi').addEventListener('click', () => {
            setMapPickMode('poi');
            if (window.innerWidth <= 920) closeSidebarPanel();
          });
        }
        if ($('btnEmptyGoGps')) $('btnEmptyGoGps').addEventListener('click', () => stopAndSaveRecording());
        return;
      }
      el.innerHTML = `
        ${createCardHtml}
        <div class="panel-card" style="padding:8px 9px">
          ${buildDetailGeotagHtml(false, true)}
        </div>
        <div class="panel-card" style="text-align:center;color:var(--ink-muted);font-size:12px">Elige una ruta en Biblioteca o pulsa <strong>● GPS</strong> en el mapa.</div>`;
      if ($('btnStartCreateRoute')) $('btnStartCreateRoute').addEventListener('click', () => startRouteEditor('create', null));
      bindDetailGeotagListeners();
      return;
    }

    const cats = window.SanlucarLibrary.POI_CATEGORIES;
    const executions = Array.isArray(state.routeExecutionsByRoute[route.id]) ? state.routeExecutionsByRoute[route.id] : [];
    const activeExec = !isEditing && state.activeExecutionId ? executions.find((ex) => ex.id === state.activeExecutionId) : null;
    const isExecView = Boolean(activeExec);
    if (activeExec) {
      if (!Array.isArray(activeExec.pois)) activeExec.pois = [];
      if (!Array.isArray(activeExec.comments)) activeExec.comments = [];
    }
    const activeExecAnalyzed = activeExec
      ? getAnalyzedExecution(activeExec, activeExec.activity || route.activity || 'senderismo')
      : null;
    const pts =
      isExecView && activeExecAnalyzed && activeExecAnalyzed.points && activeExecAnalyzed.points.length
        ? activeExecAnalyzed.points
        : route.analyzed.points;
    const targetPois = isExecView ? activeExec.pois : route.pois;
    const targetComments = isExecView ? activeExec.comments : route.comments;

    const poisHtml = targetPois.length
      ? targetPois
          .map((poi) => {
            const cat = cats[poi.category] || cats.naturaleza;
            const idx = pts.length ? window.GPXEngine.findNearestTrackIndex(pts, poi.lat, poi.lon) : 0;
            const pt = pts[idx] || { distKm: 0, ele: 0 };
            const cmtsHtml = (poi.comments || [])
              .map(
                (c) => `
                <div class="poi-comment-mini">
                  <strong>${escapeHtml(c.author)}</strong> <span style="color:var(--ink-muted)">(${escapeHtml(c.date)})</span>: ${escapeHtml(c.text)}
                </div>`
              )
              .join('');

            const fnLightbox = isExecView ? '__openExecPoiLightbox' : '__openPoiLightbox';
            const fnEdit = isExecView ? '__openExecPoiEdit' : '__openPoiEdit';
            const fnAttach = isExecView ? '__openExecPoiAttachPhoto' : '__openPoiAttachPhoto';
            const fnRemovePhoto = isExecView ? '__removeExecPoiPhoto' : '__removePoiPhoto';
            const fnComment = isExecView ? '__openExecPoiComment' : '__openPoiComment';
            const fnDelete = isExecView ? '__deleteExecPoi' : '__deletePoi';

            const photoBlock = poi.photo
              ? `<div class="poi-photo-wrap">
                  <img class="poi-photo-img" src="${poi.photo}" alt="${escapeAttr(poi.name)}" onclick="window.${fnLightbox}('${escapeAttr(poi.id)}')" />
                  ${poi.exif ? `<div class="exif-strip">${renderExifChipsHtml(poi.exif)}</div>` : ''}
                </div>`
              : '';

            const practicalChips = [];
            if (poi.openingHours) practicalChips.push(`<span class="exif-chip">🕒 ${escapeHtml(poi.openingHours)}</span>`);
            if (poi.fee) practicalChips.push(`<span class="exif-chip">🎟 ${escapeHtml(poi.fee)}</span>`);
            if (poi.wheelchair) practicalChips.push(`<span class="exif-chip">♿ ${escapeHtml(poi.wheelchair)}</span>`);
            if (poi.website) practicalChips.push(`<a class="exif-chip" href="${escapeAttr(poi.website)}" target="_blank" rel="noopener">🌐 Web ↗</a>`);
            if (poi.wikiUrl) practicalChips.push(`<a class="exif-chip" href="${escapeAttr(poi.wikiUrl)}" target="_blank" rel="noopener">📖 Wikipedia ↗</a>`);
            const practicalBlock = practicalChips.length
              ? `<div class="exif-strip" style="margin-top:6px;border-radius:6px;border:1px solid var(--border-subtle)">${practicalChips.join('')}</div>`
              : '';

            return `
              <div class="poi-item" id="poi-card-${escapeAttr(poi.id)}">
                <div class="poi-item-head" data-fly-lat="${poi.lat}" data-fly-lon="${poi.lon}">
                  <div class="poi-dot" style="background:${cat.color}">${cat.icon}</div>
                  <div class="poi-info">
                    <div class="poi-name">${escapeHtml(poi.name)}</div>
                    <div class="poi-sub mono">${escapeHtml(cat.label)} · Km ${Number(pt.distKm || 0).toFixed(1)} · ${Math.round(Number(pt.ele || 0))} m</div>
                  </div>
                </div>
                ${photoBlock}
                ${practicalBlock}
                <p class="poi-desc">${escapeHtml(poi.description || '')}</p>
                <div class="poi-comments-box">
                  ${cmtsHtml}
                  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
                    <button class="btn btn-ghost btn-sm" style="padding:3px 6px" onclick="window.${fnEdit}('${escapeAttr(poi.id)}')">✏️ Editar</button>
                    <button class="btn btn-ghost btn-sm" style="padding:3px 6px" onclick="window.${fnAttach}('${escapeAttr(poi.id)}')">📷 ${poi.photo ? 'Cambiar foto' : 'Añadir foto'}</button>
                    ${poi.photo ? `<button class="btn btn-ghost btn-sm" style="padding:3px 6px;color:var(--accent-danger)" onclick="window.${fnRemovePhoto}('${escapeAttr(poi.id)}')">🖼 Quitar foto</button>` : ''}
                    ${poi.photo ? `<button class="btn btn-ghost btn-sm" style="padding:3px 6px" onclick="window.${fnLightbox}('${escapeAttr(poi.id)}')">ℹ EXIF</button>` : ''}
                    <button class="btn btn-ghost btn-sm" style="padding:3px 6px" onclick="window.${fnComment}('${escapeAttr(poi.id)}')">💬 Comentar</button>
                    ${isExecView ? `<button class="btn btn-ghost btn-sm" style="padding:3px 6px" onclick="window.__promoteExecPoiToLib('${escapeAttr(poi.id)}')" title="Guardar copia en la Biblioteca POI">📚 Biblioteca</button>` : ''}
                    <button class="btn btn-ghost btn-sm" style="padding:3px 6px;color:var(--accent-danger)" onclick="window.${fnDelete}('${escapeAttr(poi.id)}')">🗑 Eliminar</button>
                  </div>
                </div>
              </div>`;
          })
          .join('')
      : `<p style="font-size:12px;color:var(--ink-muted)">Todavía no hay puntos en ${isExecView ? 'este recorrido' : 'esta ruta'}. Pulsa «+ Punto» para añadir uno (con foto y metadatos EXIF).</p>`;

    const commentsHtml = targetComments.length
      ? targetComments
          .map(
            (c, cIdx) => `
            <div class="comment-card">
              <div class="comment-head">
                <span class="comment-author">${escapeHtml(c.author)}</span>
                <span class="comment-date" style="display:inline-flex;align-items:center;gap:6px">
                  ${escapeHtml(c.date)}
                  ${isExecView ? `<button type="button" class="btn btn-ghost btn-sm" style="padding:0 4px;font-size:11px;color:var(--accent-danger)" onclick="window.__deleteExecComment(${cIdx})" title="Eliminar comentario">🗑</button>` : ''}
                </span>
              </div>
              ${c.tag ? `<span class="comment-tag">${escapeHtml(c.tag)}</span>` : ''}
              <p class="comment-text">${escapeHtml(c.text)}</p>
              ${
                c.photo
                  ? `<div class="poi-photo-wrap" style="margin-top:6px">
                      <img class="poi-photo-img" style="max-height:130px" src="${c.photo}" alt="Foto del comentario" onclick="window.__openCommentLightbox(${cIdx})" />
                      ${c.exif ? `<div class="exif-strip">${renderExifChipsHtml(c.exif)}</div>` : ''}
                    </div>`
                  : ''
              }
            </div>`
          )
          .join('')
      : `<p style="font-size:12px;color:var(--ink-muted)">Sin comentarios todavía en ${isExecView ? 'este recorrido' : 'esta ruta'}.</p>`;

    const routeCats = getCategoriesForRoute(route);
    const detailCatsHtml = `
      <div style="display:flex;align-items:center;flex-wrap:wrap;gap:5px;margin:6px 0 8px">
        ${routeCats
          .map(
            (c) =>
              `<span style="font-size:10.5px;font-weight:600;padding:2px 7px;border-radius:99px;background:var(--accent-pine-soft);color:var(--accent-pine)">${escapeHtml(c.name)}</span>`
          )
          .join('')}
        <button type="button" class="btn btn-ghost btn-sm" id="btnDetailAssignCats" style="padding:2px 7px;font-size:11px">🏷 Categorías</button>
      </div>`;

    const gmapsUrl = buildGoogleMapsUrlForRoute(route);

    const formatExecDuration = (sec) => {
      const s = Math.max(0, Math.round(Number(sec) || 0));
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const r = s % 60;
      return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(r).padStart(2, '0')}s`;
    };

    const executionsHtml = executions.length
      ? executions
          .map((ex) => {
            const isViewing = state.activeExecutionId === ex.id;
            const dtStr = ex.date
              ? new Date(ex.date).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
              : '';
            const st = ex.stats || {};
            const hl = ex.health || {};
            const avgHr = hl.avgHr || st.avgHr;
            const maxHr = hl.maxHr || st.maxHr;
            const cals = hl.calories;
            const steps = hl.steps;
            const exActMeta = getActivityMeta(ex.activity || route.activity);
            const exCmtCount = Array.isArray(ex.comments) ? ex.comments.length : 0;
            return `
              <div class="exec-card ${isViewing ? 'is-viewing' : ''}" data-exec-id="${escapeAttr(ex.id)}">
                <div class="exec-head">
                  <div class="exec-title">${isViewing ? '🔵 ' : `<span class="act-mini-icon" title="${escapeAttr(exActMeta.label)}">${exActMeta.icon}</span>`}${escapeHtml(ex.name || 'Recorrido seguido')}</div>
                  <span class="exec-date mono">${escapeHtml(dtStr)}</span>
                </div>
                <div style="font-size:10.5px;color:var(--ink-muted);margin-top:2px">
                  ${escapeHtml(ex.source || 'GPS')} · ${(ex.track || []).length} pts${(ex.pois || []).length ? ` · 📍 ${ex.pois.length} POIs` : ''}${exCmtCount ? ` · 💬 ${exCmtCount}` : ''}
                </div>
                <div class="exec-stats-row mono">
                  <span class="exec-stat-pill">📏 ${Number(st.distanceKm || 0).toFixed(2)} km</span>
                  <span class="exec-stat-pill">⏱ ${formatExecDuration(st.totalTimeSec)}</span>
                  <span class="exec-stat-pill">⚡ ${Number(st.avgSpeedKmh || 0).toFixed(1)} km/h</span>
                  <span class="exec-stat-pill">↗ +${Math.round(st.ascentM || 0)} m</span>
                  ${avgHr ? `<span class="exec-stat-pill hr">❤️ ${avgHr}${maxHr ? `/${maxHr}` : ''} lpm</span>` : ''}
                  ${cals ? `<span class="exec-stat-pill">🔥 ${cals} kcal</span>` : ''}
                  ${steps ? `<span class="exec-stat-pill">👣 ${steps.toLocaleString('es-ES')}</span>` : ''}
                </div>
                <div class="exec-actions">
                  <button type="button" class="btn ${isViewing ? 'btn-primary' : 'btn-secondary'} btn-sm" style="padding:3px 7px;font-size:11px" data-exec-view="${escapeAttr(ex.id)}">
                    ${isViewing ? '✓ Viendo' : '🗺 Ver'}
                  </button>
                  <button type="button" class="btn btn-primary btn-sm" style="padding:3px 7px;font-size:11px" data-exec-stats="${escapeAttr(ex.id)}" title="Abrir ficha completa de estadísticas de este recorrido">📋 Ficha</button>
                  ${avgHr ? `<button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;font-size:11px;color:#f43f5e" data-exec-hr="${escapeAttr(ex.id)}">❤️ Pulso</button>` : ''}
                  <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 7px;font-size:11px" data-exec-gpx="${escapeAttr(ex.id)}" title="Descargar GPX de este recorrido">⬇ GPX</button>
                  <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 7px;font-size:11px;color:var(--accent-danger)" data-exec-del="${escapeAttr(ex.id)}" title="Eliminar este recorrido seguido">🗑</button>
                </div>
              </div>`;
          })
          .join('')
      : '<div style="font-size:11px;color:var(--ink-muted);margin-bottom:8px" data-help="Aquí se archivan los recorridos seguidos con GPS o importados en formato GPX rico / TCX (Mi Fitness, Garmin, Strava) para ver gráficas y comparativas.">Sin recorridos guardados.</div>';

    const editorSectionHtml = isEditing
      ? `
        <div class="panel-card" style="border-color:var(--accent-ochre);background:var(--bg-surface-alt)">
          <div class="panel-card-title" data-help="Los cambios de trazado, puntos y comentarios se aplican sobre una copia temporal hasta pulsar Terminar.">✏️ ${state.editor.mode === 'create' ? 'Creando ruta' : 'Editando copia'}</div>
          <div class="form-row">
            <button type="button" class="btn btn-primary btn-sm" id="btnDetailFinishEdit">✓ Terminar</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btnDetailCancelEdit">✕ Cancelar</button>
          </div>
        </div>`
      : '';

    const activeColor = getActiveRouteColor(route);
    const hasCustomColor = Boolean(state.routeColorsByRoute && state.routeColorsByRoute[route.id]);
    const colorMode = (state.mapSettings && state.mapSettings.routeColorMode) || 'solid';
    const distIntervalM = (state.mapSettings && state.mapSettings.distanceMarkerMeters) || 1000;
    const showDistMk = Boolean(state.mapSettings && state.mapSettings.showDistanceMarkers);
    const hasHrAvailable = Boolean(
      (route.analyzed && route.analyzed.stats && route.analyzed.stats.hasHr) ||
      executions.some((ex) => executionHasHr(ex))
    );
    const presetColors = ['#dc2626', '#2563eb', '#16a34a', '#ea580c', '#9333ea', '#0891b2', '#db2777'];
    const gradeLegendHtml =
      colorMode === 'grade'
        ? `<div class="route-legend-bar">
            <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#0284c7"></span>&lt;-8%</span>
            <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#38bdf8"></span>-3%</span>
            <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#16a34a"></span>Llano</span>
            <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#eab308"></span>+3–7%</span>
            <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#f97316"></span>+7–12%</span>
            <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#dc2626"></span>&gt;12%</span>
          </div>`
        : colorMode === 'speed'
          ? `<div class="route-legend-bar">
              <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#2563eb"></span>Lento</span>
              <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#06b6d4"></span>Suave</span>
              <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#16a34a"></span>Medio</span>
              <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#eab308"></span>Ágil</span>
              <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#f97316"></span>Rápido</span>
              <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#dc2626"></span>Máx</span>
            </div>`
          : colorMode === 'hr' && hasHrAvailable
            ? `<div class="route-legend-bar">
                <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#38bdf8"></span>Z1</span>
                <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#16a34a"></span>Z2</span>
                <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#eab308"></span>Z3</span>
                <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#f97316"></span>Z4</span>
                <span class="route-legend-chip"><span class="route-legend-swatch" style="background:#dc2626"></span>Z5</span>
              </div>`
            : '';
    const demTarget = isExecView ? activeExec : route;
    const demKey = isExecView ? `exec:${activeExec.id}` : route.id;
    const demIsLoading = state.demInFlightIds && state.demInFlightIds.has(demKey);
    const demHasProfile = !routeNeedsDem(demTarget);
    const demStatusTxt = demIsLoading
      ? '⏳ DEM...'
      : demTarget.demFetched || demHasProfile
        ? '🏔 DEM OK'
        : '⛰ Sin DEM';

    const demBoxHtml = isEditing
      ? ''
      : `
        <div class="offline-route-box" id="detailDemBox" style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <strong style="font-size:11.5px" data-help="Perfil de altitudes DEM (Modelo Digital de Elevación) para ${isExecView ? 'este recorrido' : 'esta ruta'}."><span id="detailDemStatus">${demStatusTxt}</span></strong>
          <button type="button" class="btn btn-secondary btn-sm" id="btnDetailFetchDem" style="padding:4px 9px;font-size:11px" data-help="Descarga o actualiza el perfil de altitudes DEM para ${isExecView ? 'este recorrido' : 'esta ruta'}.">↻ Actualizar DEM</button>
        </div>`;

    const routeDetailHelp = [route.description, route.tips].filter(Boolean).join(' · ');
    const actMeta = getActivityMeta(isExecView ? activeExec.activity || route.activity : route.activity);
    const targetGmapsUrl = isExecView
      ? buildGoogleMapsUrlForRoute({
          track: activeExec.track || [],
          pois: activeExec.pois || [],
          activity: activeExec.activity || route.activity
        })
      : gmapsUrl;
    const execDtStr =
      isExecView && activeExec.date
        ? new Date(activeExec.date).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        : '';
    const execSt = (isExecView && activeExec.stats) || {};
    const execHl = (isExecView && activeExec.health) || {};
    const execAvgHr = execHl.avgHr || execSt.avgHr;
    const execMaxHr = execHl.maxHr || execSt.maxHr;

    const execBannerHtml = isExecView
      ? `<div class="status-banner status-ok" style="margin:0 0 8px;justify-content:space-between;gap:6px;background:rgba(8,145,178,0.14);border-color:rgba(8,145,178,0.45)">
          <span style="font-size:11.5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🏃 Recorrido · <strong>${escapeHtml(route.name)}</strong></span>
          <button type="button" class="btn btn-secondary btn-sm" id="btnExitExecView" style="padding:3px 8px;font-size:11px;flex-shrink:0" data-help="Volver a la ruta base.">↩ Ruta base</button>
        </div>`
      : '';

    const execStatsSummaryHtml = isExecView
      ? `<div class="exec-stats-row mono" style="margin:6px 0 8px">
          <span class="exec-stat-pill">📏 ${Number(execSt.distanceKm || 0).toFixed(2)} km</span>
          <span class="exec-stat-pill">⏱ ${formatExecDuration(execSt.totalTimeSec)}</span>
          <span class="exec-stat-pill">⚡ ${Number(execSt.avgSpeedKmh || 0).toFixed(1)} km/h</span>
          <span class="exec-stat-pill">↗ +${Math.round(execSt.ascentM || 0)} m</span>
          ${execAvgHr ? `<span class="exec-stat-pill hr">❤️ ${execAvgHr}${execMaxHr ? `/${execMaxHr}` : ''} lpm</span>` : ''}
          ${execHl.calories ? `<span class="exec-stat-pill">🔥 ${execHl.calories} kcal</span>` : ''}
          ${execHl.steps ? `<span class="exec-stat-pill">👣 ${execHl.steps.toLocaleString('es-ES')}</span>` : ''}
        </div>`
      : '';

    const geotagDetailsHtml = buildDetailGeotagHtml(isExecView, false);

    const detailThumb = isExecView
      ? activeExec.mapThumb || route.mapThumb || ''
      : route.mapThumb || '';

    el.innerHTML = `
      ${editorSectionHtml}
      ${execBannerHtml}
      <div class="detail-header">
        <div class="detail-header-top-row">
          <div class="detail-header-main-col">
            <div style="display:flex;align-items:center;gap:6px">
              <h2 class="detail-title" style="margin:0;flex:1" ${!isExecView && routeDetailHelp ? `data-help="${escapeAttr(routeDetailHelp)}"` : ''}>${escapeHtml(isExecView ? activeExec.name || 'Recorrido seguido' : route.name)}</h2>
              ${!isExecView && !isEditing ? '<button type="button" class="btn btn-ghost btn-sm" id="btnRenameActiveRoute" style="padding:3px 7px;font-size:13px;flex-shrink:0" title="Renombrar ruta" data-help="Cambia el nombre de esta ruta.">✏️</button>' : ''}
            </div>
            <div class="detail-meta">
              ${
                isEditing
                  ? `<span>${actMeta.full}</span>`
                  : `<select class="select detail-act-select" id="${isExecView ? 'detailExecActivitySelect' : 'detailRouteActivitySelect'}" aria-label="Tipo de actividad" data-help="Cambia el tipo de actividad (Andar, Correr, Bici u Otros).">
                      <option value="senderismo" ${actMeta.key === 'senderismo' ? 'selected' : ''}>🥾 Andar</option>
                      <option value="correr" ${actMeta.key === 'correr' ? 'selected' : ''}>🏃 Correr</option>
                      <option value="bici" ${actMeta.key === 'bici' ? 'selected' : ''}>🚴 Bici</option>
                      <option value="otros" ${actMeta.key === 'otros' ? 'selected' : ''}>🚗 Otros</option>
                    </select>`
              }
              <span>·</span>
              <span>${((isExecView ? activeExec.track : route.track) || []).length} pts</span>
              <span>·</span>
              <span>${escapeHtml(isExecView ? execDtStr || activeExec.source || 'GPS' : route.source)}</span>
            </div>
            ${
              !isEditing
                ? `<div class="detail-place-edit-row">
                    <span class="detail-place-ico">📍</span>
                    <input type="text" class="input detail-place-input" id="detailPlaceInfoInput" maxlength="140" value="${escapeAttr(isExecView ? activeExec.placeInfo || route.placeInfo || '' : route.placeInfo || '')}" placeholder="Población, parque natural o elemento representativo..." data-help="Población, parque natural o paraje representativo ${isExecView ? 'del recorrido' : 'de la ruta'} (editable)." />
                  </div>`
                : ''
            }
          </div>
          ${
            detailThumb
              ? `<img class="detail-map-thumb" id="detailRouteMapThumb" src="${escapeAttr(detailThumb)}" alt="Vista previa mapa" data-help="Pulsa para encuadrar la ruta en el mapa." />`
              : ''
          }
        </div>
        ${isExecView ? execStatsSummaryHtml : isEditing ? '' : detailCatsHtml}

        <div class="section-head" style="margin-top:8px">
          <span class="section-title">Comentarios (${targetComments.length})</span>
        </div>
        <div class="comments-list">${commentsHtml}</div>
        <details class="detail-geotag-box" style="margin-top:4px;margin-bottom:6px">
          <summary data-help="Añade un nuevo comentario o foto a ${isExecView ? 'este recorrido' : 'esta ruta'}.">
            <span>💬 Añadir comentario</span>
            <span>▾</span>
          </summary>
          <div class="detail-geotag-body">
            <form class="comment-form" id="routeCommentForm" style="margin-top:0">
              <div class="form-row">
                <div class="form-group">
                  <label class="form-label" for="cmtAuthor">Nombre</label>
                  <input class="input" id="cmtAuthor" type="text" placeholder="Nombre" value="${escapeAttr(getDefaultAuthorName())}" required maxlength="40" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="cmtTag">Etiqueta</label>
                  <select class="select" id="cmtTag">
                    <option value="Sensaciones">Sensaciones</option>
                    <option value="Estado del camino">Camino</option>
                    <option value="Foto en ruta">Foto</option>
                    <option value="Aves vistas">Aves</option>
                    <option value="Consejo">Consejo</option>
                    <option value="Gastronomía">Gastronomía</option>
                  </select>
                </div>
              </div>
              <div class="form-group">
                <label class="form-label" for="cmtText">Nota</label>
                <textarea class="textarea" id="cmtText" placeholder="Escribe comentario..." required maxlength="500"></textarea>
              </div>
              <div class="form-group">
                <label class="form-label" for="cmtPhotoInput" data-help="Adjunta una foto opcional al comentario (extrae EXIF automáticamente).">📷 Foto</label>
                <input class="input" id="cmtPhotoInput" type="file" accept="image/*" />
              </div>
              <button class="btn btn-primary btn-sm btn-block" type="submit">Publicar</button>
            </form>
          </div>
        </details>

        ${
          isEditing
            ? ''
            : isExecView
              ? `
        <div class="detail-actions">
          <button type="button" class="btn btn-primary btn-sm" id="btnDetailOpenStats" data-help="Abre el panel completo de estadísticas de este recorrido.">📋 Ficha</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnExecExitToBase" data-help="Vuelve a la vista de la ruta base.">↩ Ruta base</button>
        </div>
        <div class="detail-actions" style="margin-top:6px">
          ${targetGmapsUrl ? `<a class="btn btn-secondary btn-sm" id="btnDetailGoogleMaps" href="${escapeAttr(targetGmapsUrl)}" target="_blank" rel="noopener" style="text-align:center" data-help="Abrir este recorrido en Google Maps.">🗺 Maps ↗</a>` : '<span></span>'}
          <button type="button" class="btn btn-secondary btn-sm" id="btnExecDownloadGpx" data-help="Descarga el archivo GPX de este recorrido con sus puntos.">⬇ GPX</button>
        </div>
        <div class="detail-actions" style="margin-top:6px">
          <button type="button" class="btn btn-ghost btn-sm" id="btnExecDeleteCurrent" style="color:var(--accent-danger);grid-column:span 2" data-help="Elimina este recorrido (podrás conservar sus puntos en Biblioteca o en la ruta).">🗑 Eliminar recorrido</button>
        </div>
        ${geotagDetailsHtml}
        <div class="offline-route-box" id="detailOfflineBox"></div>
        <div class="health-route-card" id="detailHealthBox"></div>
        ${demBoxHtml}`
              : `
        <div class="detail-actions">
          <button type="button" class="btn btn-primary btn-sm" id="btnDetailOpenStats" data-help="Abre el panel completo de estadísticas de la ruta.">📋 Ficha</button>
          <button type="button" class="btn btn-danger btn-sm" id="btnDetailDeactivate" style="background:#dc2626;color:#fff;font-weight:700" data-help="Desactiva esta ruta para explorar o grabar sin ruta activa.">⏹ Desactivar</button>
        </div>
        <div class="detail-actions" style="margin-top:6px">
          <button type="button" class="btn btn-primary btn-sm" id="btnStartEditRoute" data-help="Edita tramos, sentido, puntos y comentarios sobre una copia de esta ruta.">✏️ Editar</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnStartCreateRoute" data-help="Dibuja una ruta nueva desde cero tocando o deslizando en el mapa.">➕ Nueva</button>
        </div>
        <div class="detail-actions" style="margin-top:6px">
          ${gmapsUrl ? `<a class="btn btn-secondary btn-sm" id="btnDetailGoogleMaps" href="${escapeAttr(gmapsUrl)}" target="_blank" rel="noopener" style="text-align:center" data-help="Abrir el recorrido en Google Maps.">🗺 Maps ↗</a>` : '<span></span>'}
          <button class="btn btn-ghost btn-sm" id="btnDeleteUserRoute" style="color:var(--accent-danger)" data-help="${route.isUserRoute ? 'Borra definitivamente esta ruta propia.' : 'Oculta esta ruta original (puedes restaurarla en Ajustes).'}">
            ${route.isUserRoute ? '🗑 Eliminar' : '🗑 Ocultar'}
          </button>
        </div>
        ${geotagDetailsHtml}
        <div class="offline-route-box" id="detailOfflineBox"></div>
        <div class="health-route-card" id="detailHealthBox"></div>
        ${demBoxHtml}`
        }
      </div>

      ${
        isEditing || isExecView
          ? ''
          : `
      <div class="section-head">
        <span class="section-title" data-help="Recorridos seguidos con GPS o importados (GPX/TCX) sobre esta ruta.">🏃 Recorridos (${executions.length})</span>
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          ${executions.length >= 2 ? `<button type="button" class="btn btn-ochre btn-sm" id="btnDetailOpenAnalytics" data-help="Abre el dashboard de análisis deportivo comparativo entre los recorridos de esta ruta.">📊 Análisis</button>` : ''}
          <button type="button" class="btn btn-primary btn-sm" id="btnImportRouteExecution" data-help="Importa un archivo GPX rico o TCX (Mi Fitness, Garmin, Strava) como recorrido seguido.">⬆ GPX / TCX</button>
        </div>
        <input type="file" id="routeExecFileInput" accept=".gpx,.tcx,.xml" hidden />
      </div>
      <div class="exec-list">${executionsHtml}</div>`
      }

      <div class="section-head">
        <span class="section-title">Puntos (${targetPois.length})</span>
        <button class="btn btn-primary btn-sm" id="btnAddPoi" data-help="Añade un punto de interés en tu GPS o tocando el mapa.">+ Punto</button>
      </div>
      <div class="poi-list">${poisHtml}</div>
    `;

    if ($('btnRenameActiveRoute')) {
      $('btnRenameActiveRoute').addEventListener('click', () => {
        const next = prompt('Nuevo nombre de la ruta:', route.name);
        if (next === null) return;
        const trimmed = next.trim();
        if (!trimmed) {
          toast('El nombre de la ruta no puede estar vacío.');
          return;
        }
        if (trimmed === route.name) return;
        const rawUser = (state.userRoutes || []).find((r) => r.id === route.id);
        if (rawUser) {
          rawUser.name = trimmed;
          if (state.routeNameOverrides && state.routeNameOverrides[route.id]) {
            delete state.routeNameOverrides[route.id];
          }
        } else {
          if (!state.routeNameOverrides) state.routeNameOverrides = {};
          state.routeNameOverrides[route.id] = trimmed;
        }
        markRouteModified(route.id);
        savePersistedState();
        renderRoutesList();
        renderActivitiesTab();
        refreshActiveRouteViews();
        if ($('mapRouteInfoCard') && $('mapRouteInfoCard').classList.contains('open')) {
          const fresh = getRouteById(route.id);
          if (fresh) showMapRouteInfoCard(fresh, getActiveRouteColor(fresh), true);
        }
        toast(`✏️ Ruta renombrada a «${trimmed}».`);
      });
    }
    if ($('btnStartEditRoute')) $('btnStartEditRoute').addEventListener('click', () => openEditChoiceModal(route));
    if ($('btnStartCreateRoute')) $('btnStartCreateRoute').addEventListener('click', () => startRouteEditor('create', null));
    if ($('btnDetailFinishEdit')) $('btnDetailFinishEdit').addEventListener('click', () => openEditorFinishModal());
    if ($('btnDetailCancelEdit')) $('btnDetailCancelEdit').addEventListener('click', () => cancelRouteEditor(false));

    const assignCatBtn = $('btnDetailAssignCats');
    if (assignCatBtn) {
      assignCatBtn.addEventListener('click', () => {
        openAssignCategoryModal({
          title: `Categorías de «${route.name}»`,
          routeIds: [route.id]
        });
      });
    }

    if ($('btnDetailFollow')) {
      $('btnDetailFollow').addEventListener('click', () => {
        startRealGpsFollow();
        if (window.innerWidth <= 920) closeSidebarPanel();
      });
    }
    if ($('btnDetailOpenStats')) {
      $('btnDetailOpenStats').addEventListener('click', () => {
        openRouteStatsModal(route.id, state.activeExecutionId || null);
      });
    }
    const deactBtn = $('btnDetailDeactivate');
    if (deactBtn) {
      deactBtn.addEventListener('click', () => deactivateActiveRoute(true));
    }
    if ($('btnDetailKmz')) $('btnDetailKmz').addEventListener('click', () => downloadRouteKMZ(route));
    if ($('btnDetailDownloadGpx')) $('btnDetailDownloadGpx').addEventListener('click', () => downloadRouteGPX(route));
    if ($('btnDetailGoPhotos')) {
      $('btnDetailGoPhotos').addEventListener('click', () => {
        const det = $('detailGeotagDetails');
        if (det) {
          det.open = !det.open;
          if (det.open) det.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    }

    bindDetailGeotagListeners();
    if (!isEditing) {
      el.querySelectorAll('[data-route-color-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.routeColorMode;
          state.mapSettings.routeColorMode = mode === 'grade' || mode === 'speed' || mode === 'hr' ? mode : 'solid';
          savePersistedState();
          // If switching to HR coloring and currently viewing a base route with no HR, auto-activate first execution that has HR
          if (state.mapSettings.routeColorMode === 'hr' && !activeExec && !(route.analyzed && route.analyzed.stats && route.analyzed.stats.hasHr)) {
            const hrExec = executions.find((ex) => executionHasHr(ex));
            if (hrExec) {
              viewRouteExecution(route.id, hrExec.id, { fitMap: false, switchToHr: false });
              return;
            }
          }
          renderRouteOnMap(route, false);
          if (activeExec) renderExecutionOnMap(activeExec, false);
          renderRouteDetail(route);
        });
      });

      const applyPerRouteColor = (hex) => {
        if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return;
        state.routeColorsByRoute[route.id] = hex;
        state.mapSettings.routeColorMode = 'solid';
        savePersistedState();
        renderRouteOnMap(route, false);
        if (activeExec) renderExecutionOnMap(activeExec, false);
        renderRouteDetail(route);
      };
      el.querySelectorAll('[data-route-color]').forEach((btn) => {
        btn.addEventListener('click', () => applyPerRouteColor(btn.dataset.routeColor));
      });
      const colorPicker = $('detailRouteColorPicker');
      if (colorPicker) {
        colorPicker.addEventListener('change', (ev) => applyPerRouteColor(ev.target.value));
      }
      const resetColBtn = $('btnDetailResetColor');
      if (resetColBtn) {
        resetColBtn.addEventListener('click', () => {
          delete state.routeColorsByRoute[route.id];
          savePersistedState();
          renderRouteOnMap(route, false);
          renderRouteDetail(route);
          toast('Color restaurado al color por defecto de Ajustes.');
        });
      }
      const detailActSel = $('detailRouteActivitySelect');
      if (detailActSel) {
        detailActSel.addEventListener('change', (ev) => {
          const nextAct = ev.target.value;
          if (!['senderismo', 'correr', 'bici', 'otros'].includes(nextAct)) return;
          if (!state.routeActivityOverrides) state.routeActivityOverrides = {};
          state.routeActivityOverrides[route.id] = nextAct;
          const userR = state.userRoutes.find((ur) => ur.id === route.id);
          if (userR) userR.activity = nextAct;
          const execsForRoute = state.routeExecutionsByRoute[route.id];
          if (Array.isArray(execsForRoute)) {
            execsForRoute.forEach((ex) => {
              if (ex) ex.activity = nextAct;
            });
          }
          markRouteModified(route.id);
          savePersistedState();
          const refreshed = getRouteById(route.id);
          if (refreshed) {
            renderRouteDetail(refreshed);
            renderRouteOnMap(refreshed, false);
            renderTelemetryBar(refreshed, state.follow.progress);
            if (!state.activeExecutionId && chart) {
              chart.setData(refreshed.analyzed, refreshed.pois, state.follow.progress ? state.follow.progress.index : null);
            }
          }
          renderRoutesList();
          renderActivitiesTab();
          toast(`Tipo cambiado a ${getActivityMeta(nextAct).full}`, 1800);
        });
      }

      const distMkChk = $('chkDetailDistMarkers');
      if (distMkChk) {
        distMkChk.addEventListener('change', (ev) => {
          state.mapSettings.showDistanceMarkers = Boolean(ev.target.checked);
          savePersistedState();
          renderRouteOnMap(route, false);
        });
      }
      const twinChk = $('chkDetailGhostTwin');
      if (twinChk) {
        twinChk.addEventListener('change', (ev) => {
          state.mapSettings.showGhostTwin = Boolean(ev.target.checked);
          savePersistedState();
          syncMapSettingsUI();
          updateGhostTwinLive();
          renderLiveTelemetryDrawer();
        });
      }
      const fetchDemBtn = $('btnDetailFetchDem');
      if (fetchDemBtn) {
        fetchDemBtn.addEventListener('click', () => {
          if (isExecView && activeExec) ensureExecutionDem(route, activeExec, true);
          else ensureActiveRouteDem(route, true);
        });
      }

      if (isExecView && activeExec) {
        refreshDetailOfflineBox({ ...route, track: activeExec.track || route.track, name: activeExec.name || route.name });
        renderDetailHealthBox(route, activeExec);
      } else {
        refreshDetailOfflineBox(route);
        renderDetailHealthBox(route);
      }
    }

    const openAnalyticsBtn = $('btnDetailOpenAnalytics');
    if (openAnalyticsBtn) {
      openAnalyticsBtn.addEventListener('click', () => openRouteAnalyticsModal(route.id));
    }

    const importExecBtn = $('btnImportRouteExecution');
    const execFileInput = $('routeExecFileInput');
    if (importExecBtn && execFileInput) {
      importExecBtn.addEventListener('click', () => execFileInput.click());
      execFileInput.addEventListener('change', (ev) => {
        const f = ev.target.files && ev.target.files[0];
        if (f) importExecutionFileForRoute(route, f);
        ev.target.value = '';
      });
    }

    const exitExecBtn = $('btnExitExecView');
    if (exitExecBtn) {
      exitExecBtn.addEventListener('click', () => clearActiveExecutionView(route));
    }
    const exitExecBtn2 = $('btnExecExitToBase');
    if (exitExecBtn2) {
      exitExecBtn2.addEventListener('click', () => clearActiveExecutionView(route));
    }
    const execActSel = $('detailExecActivitySelect');
    if (execActSel && activeExec) {
      execActSel.addEventListener('change', (ev) => {
        const nextAct = ev.target.value;
        if (!['senderismo', 'correr', 'bici', 'otros'].includes(nextAct)) return;
        activeExec.activity = nextAct;
        savePersistedState();
        refreshActiveExecutionViews(route, activeExec);
        renderActivitiesTab();
        toast(`Tipo del recorrido cambiado a ${getActivityMeta(nextAct).full}`, 1800);
      });
    }
    const execGpxBtn = $('btnExecDownloadGpx');
    if (execGpxBtn && activeExec) {
      execGpxBtn.addEventListener('click', () => {
        downloadRouteGPX({
          name: activeExec.name || `${route.name} - Recorrido`,
          description: `Recorrido de ${route.name} (${activeExec.date || ''})`,
          track: activeExec.track || [],
          pois: activeExec.pois || []
        });
      });
    }
    const execDelBtn = $('btnExecDeleteCurrent');
    if (execDelBtn && activeExec) {
      execDelBtn.addEventListener('click', () => deleteRouteExecution(route.id, activeExec.id));
    }

    el.querySelectorAll('.exec-card[data-exec-id]').forEach((card) => {
      card.addEventListener('click', () => {
        viewRouteExecution(route.id, card.dataset.execId, { fitMap: true, switchToHr: false });
      });
    });
    el.querySelectorAll('button[data-exec-view]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        viewRouteExecution(route.id, btn.dataset.execView, { fitMap: true, switchToHr: false });
        if (window.innerWidth <= 920) closeSidebarPanel();
      });
    });
    el.querySelectorAll('button[data-exec-stats]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openRouteStatsModal(route.id, btn.dataset.execStats);
      });
    });
    el.querySelectorAll('button[data-exec-hr]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        viewRouteExecution(route.id, btn.dataset.execHr, { fitMap: true, switchToHr: true });
        if (window.innerWidth <= 920) closeSidebarPanel();
      });
    });
    el.querySelectorAll('button[data-exec-gpx]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const ex = executions.find((x) => x.id === btn.dataset.execGpx);
        if (ex) {
          downloadRouteGPX({
            name: ex.name || `${route.name} - Ejecución`,
            description: `Ejecución de ${route.name} (${ex.date || ''})`,
            track: ex.track || [],
            pois: ex.pois || []
          });
        }
      });
    });
    el.querySelectorAll('button[data-exec-del]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        deleteRouteExecution(route.id, btn.dataset.execDel);
      });
    });

    const placeInp = $('detailPlaceInfoInput');
    if (placeInp) {
      placeInp.addEventListener('change', (ev) => {
        if (isExecView && activeExec) saveExecutionPlaceInfo(route.id, activeExec.id, ev.target.value);
        else saveRoutePlaceInfo(route.id, ev.target.value);
      });
      placeInp.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          ev.target.blur();
        }
      });
    }

    const detailThumbEl = $('detailRouteMapThumb');
    if (detailThumbEl) {
      detailThumbEl.addEventListener('click', () => {
        const fitPts = isExecView && activeExec && Array.isArray(activeExec.track) && activeExec.track.length
          ? activeExec.track
          : route.track || [];
        if (map && fitPts.length >= 2) {
          map.fitBounds(L.latLngBounds(fitPts.map((p) => [p.lat, p.lon])), { padding: [36, 36], maxZoom: 16 });
        } else if (map && fitPts.length === 1) {
          map.setView([fitPts[0].lat, fitPts[0].lon], 15, { animate: true });
        }
        if (window.innerWidth <= 920) closeMobileSidebar();
      });
    }

    const delBtn = $('btnDeleteUserRoute');
    if (delBtn) {
      delBtn.addEventListener('click', () => deleteUserRoute(route.id));
    }

    $('btnAddPoi').addEventListener('click', () => {
      setMapPickMode('poi');
      if (window.innerWidth <= 920) closeMobileSidebar();
    });

    el.querySelectorAll('.poi-item-head').forEach((head) => {
      head.addEventListener('click', () => {
        map.flyTo([parseFloat(head.dataset.flyLat), parseFloat(head.dataset.flyLon)], 15, { duration: 0.65 });
        if (window.innerWidth <= 920) closeMobileSidebar();
      });
    });

    $('routeCommentForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const author = $('cmtAuthor').value.trim();
      const tag = $('cmtTag').value;
      const text = $('cmtText').value.trim();
      const photoFile = $('cmtPhotoInput').files[0];
      if (!author || !text) return;

      let photo = null;
      let exif = null;
      if (photoFile) {
        try {
          const extracted = await window.PhotoExifEngine.extractPhotoData(photoFile);
          photo = extracted.thumbDataUrl;
          exif = extracted.exif;
        } catch (err) {
          toast('Aviso leyendo foto: ' + err.message);
        }
      }

      const newCmt = {
        id: 'u-cmt-' + Date.now().toString(36),
        author,
        tag,
        text,
        photo,
        exif,
        date: new Date().toLocaleDateString('es-ES'),
        isUserComment: true
      };
      if (state.editor && state.editor.active) {
        pushEditorUndo();
        state.editor.workingComments.unshift(newCmt);
        toast('Comentario añadido a la copia en edición.');
        renderRouteDetail(getEditorWorkingRoute());
        return;
      }
      if (isExecView && activeExec) {
        if (!Array.isArray(activeExec.comments)) activeExec.comments = [];
        activeExec.comments.unshift(newCmt);
        savePersistedState();
        toast('Comentario guardado en el recorrido.');
        renderRouteDetail(route);
        if (state.activeTab === 'activities') renderActivitiesTab();
        return;
      }
      if (!state.userCommentsByRoute[route.id]) state.userCommentsByRoute[route.id] = [];
      state.userCommentsByRoute[route.id].unshift(newCmt);
      markRouteModified(route.id);
      savePersistedState();
      toast('Comentario guardado en la ruta.');
      const updated = getActiveRoute();
      renderRoutesList();
      renderRouteDetail(updated);
      updateSharePreview(updated);
    });
  }

  function highlightPoiInList(poiId) {
    document.querySelectorAll('.poi-item').forEach((el) => el.classList.remove('highlighted'));
    const card = document.getElementById('poi-card-' + poiId);
    if (card) {
      card.classList.add('highlighted');
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  /* ========================================================================
     POI Modals (New POI w/ Photo+EXIF, Attach Photo, Comment, Lightbox)
     ======================================================================== */

  function openPoiModal(lat, lon) {
    state.editingPoiTarget = null;
    state.pendingPoiPhoto = null;
    state.pendingPoiPhotoRemoved = false;
    const activeRoute = getActiveRoute();
    const activeExec = getActiveExecution(activeRoute);
    const zone = guessZoneLabelForCoords(lat, lon);
    const stamp = formatAutoPhotoStamp(Date.now());
    const author = getDefaultAuthorName();
    const routeRef = activeExec
      ? ` · Recorrido: ${activeExec.name}`
      : activeRoute
        ? ` · Ruta: ${activeRoute.name}`
        : '';
    const autoName = `__${zone} · ${stamp}`;
    const autoDesc = `__${zone}${routeRef} · ${lat.toFixed(5)}, ${lon.toFixed(5)} (${stamp})`;

    $('poiModalTitle').textContent = '📍 Nuevo Punto de Interés';
    $('poiLatInput').value = lat.toFixed(6);
    $('poiLonInput').value = lon.toFixed(6);
    $('poiCatInput').value = 'naturaleza';
    $('poiNameInput').value = autoName;
    $('poiDescInput').value = autoDesc;
    $('poiAuthorInput').value = author;
    $('poiPhotoInput').value = '';
    if ($('poiCameraInput')) $('poiCameraInput').value = '';
    $('poiPhotoPreviewBox').style.display = 'none';
    $('btnUsePhotoGps').style.display = 'none';
    if ($('btnDeletePoiFromModal')) $('btnDeletePoiFromModal').style.display = 'none';

    // Async reverse-geocode street/place name to refine __ defaults if user hasn't edited yet
    try {
      const revUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}&zoom=17&addressdetails=1`;
      fetch(revUrl, { headers: { Accept: 'application/json' } })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || !data.address || !$('poiModal').classList.contains('open') || state.editingPoiTarget) return;
          const a = data.address;
          const road = a.road || a.pedestrian || a.footway || a.path || a.square || a.suburb || a.neighbourhood || '';
          const city = a.city || a.town || a.village || a.municipality || '';
          const streetLbl = [road, city].filter(Boolean).join(', ') || data.name || '';
          if (!streetLbl) return;
          if ($('poiNameInput') && $('poiNameInput').value === autoName) {
            $('poiNameInput').value = `__${streetLbl} · ${stamp}`;
          }
          if ($('poiDescInput') && $('poiDescInput').value === autoDesc) {
            $('poiDescInput').value = `__${streetLbl}${routeRef} · ${lat.toFixed(5)}, ${lon.toFixed(5)} (${stamp})`;
          }
        })
        .catch(() => {});
    } catch (_) {}

    const targetBox = $('poiTargetBox');
    const alsoChk = $('chkPoiAlsoActiveRoute');
    const alsoLbl = $('lblPoiAlsoActiveRoute');
    if (state.record.active) {
      targetBox.style.display = 'flex';
      alsoChk.checked = false;
      if (activeRoute) {
        alsoChk.parentElement.style.display = 'flex';
        const verb = state.follow.active ? 'ruta seguida' : 'ruta activa';
        alsoLbl.textContent = `Incluir también en la ${verb} («${activeRoute.name}»)`;
      } else {
        alsoChk.parentElement.style.display = 'none';
      }
      if ($('btnPoiFormSubmit')) $('btnPoiFormSubmit').textContent = 'Guardar punto en la grabación';
    } else if (activeExec && activeRoute) {
      targetBox.style.display = 'flex';
      alsoChk.parentElement.style.display = 'flex';
      alsoChk.checked = true;
      alsoLbl.textContent = `Incluir también en este recorrido («${activeExec.name}»)`;
      if ($('btnPoiFormSubmit')) $('btnPoiFormSubmit').textContent = 'Guardar punto (Biblioteca + recorrido)';
    } else if (activeRoute) {
      targetBox.style.display = 'flex';
      alsoChk.parentElement.style.display = 'flex';
      alsoChk.checked = true;
      alsoLbl.textContent = `Incluir también en la ruta activa («${activeRoute.name}»)`;
      if ($('btnPoiFormSubmit')) $('btnPoiFormSubmit').textContent = 'Guardar punto (Biblioteca + ruta)';
    } else {
      targetBox.style.display = 'none';
      alsoChk.checked = false;
      if ($('btnPoiFormSubmit')) $('btnPoiFormSubmit').textContent = 'Guardar punto en Biblioteca';
    }

    state.pendingPoiRemovedRelatedIdxs = [];
    state.pendingPoiRemovedAutoRelatedIds = [];
    state.pendingPoiUnlinkLib = false;
    if ($('poiEditRouteModeBox')) $('poiEditRouteModeBox').style.display = 'none';
    if ($('radPoiEditUpdateLib')) $('radPoiEditUpdateLib').checked = true;
    if ($('poiModalRelatedBox')) {
      $('poiModalRelatedBox').style.display = 'none';
      $('poiModalRelatedBox').innerHTML = '';
    }
    $('poiModal').classList.add('open');
  }

  function populatePoiModalForEdit(poi, target) {
    if (!poi) return;
    const libPoiId = poi.libraryPoiId || (target && target.libraryPoiId) || null;
    const linkedLib = libPoiId ? (state.libraryPois || []).find((x) => x.id === libPoiId) : null;
    state.editingPoiTarget = target
      ? {
          ...target,
          libraryPoiId: libPoiId || undefined,
          origName: target.origName !== undefined ? target.origName : (poi.name || ''),
          origLat: target.origLat !== undefined ? target.origLat : poi.lat,
          origLon: target.origLon !== undefined ? target.origLon : poi.lon,
          prevPhoto: target.prevPhoto !== undefined ? target.prevPhoto : (poi.photo || null),
          prevExif: target.prevExif !== undefined ? target.prevExif : (poi.exif || null)
        }
      : target;
    state.pendingPoiPhoto = null;
    state.pendingPoiPhotoRemoved = false;
    state.pendingPoiRemovedRelatedIdxs = [];
    state.pendingPoiRemovedAutoRelatedIds = [];
    state.pendingPoiUnlinkLib = false;

    const editModeBox = $('poiEditRouteModeBox');
    if (editModeBox) {
      if (target && target.scope === 'route') {
        editModeBox.style.display = 'block';
        if ($('radPoiEditUpdateLib')) $('radPoiEditUpdateLib').checked = true;
        if ($('radPoiEditNewRoute')) $('radPoiEditNewRoute').checked = false;
      } else {
        editModeBox.style.display = 'none';
      }
    }

    $('poiModalTitle').textContent = '✏️ Editar Punto de Interés';
    $('poiLatInput').value = Number(poi.lat).toFixed(6);
    $('poiLonInput').value = Number(poi.lon).toFixed(6);
    $('poiNameInput').value = poi.name || '';
    $('poiCatInput').value = poi.category || 'naturaleza';
    $('poiAuthorInput').value = poi.author || '';
    $('poiDescInput').value = poi.description || '';
    $('poiPhotoInput').value = '';
    $('poiTargetBox').style.display = 'none';
    $('chkPoiAlsoActiveRoute').checked = false;

    if (poi.photo) {
      $('poiPhotoPreviewImg').src = poi.photo;
      $('poiPhotoExifSummary').innerHTML = renderExifFullTableHtml(poi.exif);
      $('poiPhotoPreviewBox').style.display = 'block';
      $('btnUsePhotoGps').style.display = poi.exif && poi.exif.hasGps ? 'inline-flex' : 'none';
    } else {
      $('poiPhotoPreviewBox').style.display = 'none';
      $('btnUsePhotoGps').style.display = 'none';
    }

    const relBox = $('poiModalRelatedBox');
    if (relBox) {
      const libRelated =
        target && target.scope === 'library'
          ? (Array.isArray(poi.relatedItems) ? poi.relatedItems : [])
          : (linkedLib && Array.isArray(linkedLib.relatedItems) ? linkedLib.relatedItems : []);
      const unifiedItem =
        target && target.scope === 'route'
          ? (lastUnifiedPoisByUid.get(`route:${target.routeId}:${target.poiId}`) || (Array.isArray(poi.relatedItems) ? poi : null))
          : null;
      const autoRelated =
        unifiedItem && Array.isArray(unifiedItem.relatedItems) && (!linkedLib || target.scope !== 'library')
          ? unifiedItem.relatedItems.filter((ri) => !libRelated.some((lr) => lr && ri && lr.id === ri.id))
          : [];

      const renderRelBox = () => {
        const rmLibSet = new Set(state.pendingPoiRemovedRelatedIdxs || []);
        const rmAutoSet = new Set(state.pendingPoiRemovedAutoRelatedIds || []);
        const visLib = libRelated.map((ri, idx) => ({ ri, idx })).filter(({ idx }) => !rmLibSet.has(idx));
        const visAuto = autoRelated.filter((ri) => ri && !rmAutoSet.has(ri.id));
        const showUnlinkLib = Boolean(target && target.scope === 'route' && linkedLib && !state.pendingPoiUnlinkLib);
        if (!showUnlinkLib && visLib.length === 0 && visAuto.length === 0) {
          relBox.style.display = 'none';
          relBox.innerHTML = '';
          return;
        }
        relBox.style.display = 'block';
        relBox.innerHTML = `
          <label class="form-label">🔗 Puntos asociados (${visLib.length + visAuto.length + (showUnlinkLib ? 1 : 0)})</label>
          <div style="display:flex;flex-direction:column;gap:4px;background:var(--bg-surface);border:1px solid var(--border-subtle);border-radius:6px;padding:6px 8px">
            ${
              showUnlinkLib
                ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11.5px">
                    <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">⭐ Biblioteca: <strong>${escapeHtml(linkedLib.name || 'Punto')}</strong></span>
                    <button type="button" class="btn btn-ghost btn-sm" id="btnPoiUnlinkLib" style="padding:2px 6px;font-size:10.5px;color:var(--accent-danger)">✕ Quitar</button>
                  </div>`
                : ''
            }
            ${visLib
              .map(
                ({ ri, idx }) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11.5px;border-top:1px solid var(--border-subtle);padding-top:4px">
                  <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🔗 ${escapeHtml(ri.name || 'Punto')}${ri.routeName ? ` <span style="color:var(--ink-muted)">(${escapeHtml(ri.routeName)})</span>` : ''}</span>
                  <button type="button" class="btn btn-ghost btn-sm" data-rm-rel-lib="${idx}" style="padding:2px 6px;font-size:10.5px;color:var(--accent-danger)">✕ Quitar</button>
                </div>`
              )
              .join('')}
            ${visAuto
              .map(
                (ri) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11.5px;border-top:1px solid var(--border-subtle);padding-top:4px">
                  <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🔗 ${escapeHtml(ri.name || 'Punto')}${ri.routeName ? ` <span style="color:var(--ink-muted)">(${escapeHtml(ri.routeName)})</span>` : ''}</span>
                  <button type="button" class="btn btn-ghost btn-sm" data-rm-rel-auto="${escapeAttr(ri.id)}" style="padding:2px 6px;font-size:10.5px;color:var(--accent-danger)">✕ Quitar</button>
                </div>`
              )
              .join('')}
          </div>`;
        const unlBtn = $('btnPoiUnlinkLib');
        if (unlBtn) {
          unlBtn.onclick = () => {
            state.pendingPoiUnlinkLib = true;
            renderRelBox();
          };
        }
        relBox.querySelectorAll('[data-rm-rel-lib]').forEach((b) => {
          b.onclick = () => {
            const idx = Number(b.dataset.rmRelLib);
            if (!state.pendingPoiRemovedRelatedIdxs.includes(idx)) state.pendingPoiRemovedRelatedIdxs.push(idx);
            renderRelBox();
          };
        });
        relBox.querySelectorAll('[data-rm-rel-auto]').forEach((b) => {
          b.onclick = () => {
            const rid = b.dataset.rmRelAuto;
            if (rid && !state.pendingPoiRemovedAutoRelatedIds.includes(rid)) state.pendingPoiRemovedAutoRelatedIds.push(rid);
            renderRelBox();
          };
        });
      };
      renderRelBox();
    }

    if ($('btnPoiFormSubmit')) $('btnPoiFormSubmit').textContent = 'Guardar cambios del punto';
    if ($('btnDeletePoiFromModal')) $('btnDeletePoiFromModal').style.display = 'inline-flex';
    map.closePopup();
    $('poiModal').classList.add('open');
  }

  function openPoiEditModal(poiId) {
    if (state.editor && state.editor.active) {
      const poi = (state.editor.workingPois || []).find((p) => p.id === poiId);
      if (!poi) return;
      populatePoiModalForEdit(poi, { scope: 'editor', poiId });
      return;
    }
    const route = getActiveRoute();
    const poi = route && route.pois.find((p) => p.id === poiId);
    if (!poi) return;
    populatePoiModalForEdit(poi, {
      scope: 'route',
      routeId: route.id,
      poiId,
      libraryPoiId: poi.libraryPoiId || null,
      isRouteCustom: Boolean(poi.isRouteCustom),
      origName: poi.name,
      origLat: poi.lat,
      origLon: poi.lon,
      prevPhoto: poi.photo || null,
      prevExif: poi.exif || null
    });
  }

  function openExecPoiEditModal(poiId) {
    const route = getActiveRoute();
    const exec = getActiveExecution(route);
    const poi = exec && Array.isArray(exec.pois) ? exec.pois.find((p) => p.id === poiId) : null;
    if (!poi) return;
    populatePoiModalForEdit(poi, { scope: 'execution', routeId: route.id, execId: exec.id, poiId });
  }

  function openRecPoiEditModal(poiId) {
    const poi = (state.record.pois || []).find((p) => p.id === poiId);
    if (!poi) return;
    populatePoiModalForEdit(poi, { scope: 'recording', poiId });
  }

  function closePoiModal() {
    $('poiModal').classList.remove('open');
    state.pendingPoiPhoto = null;
    state.pendingPoiPhotoRemoved = false;
    state.editingPoiTarget = null;
  }

  function openPoiCommentModal(poiId, scope = 'route') {
    let poi = null;
    if (scope === 'execution') {
      const exec = getActiveExecution();
      poi = exec && Array.isArray(exec.pois) ? exec.pois.find((p) => p.id === poiId) : null;
    } else if (state.editor && state.editor.active) {
      poi = (state.editor.workingPois || []).find((p) => p.id === poiId);
    } else {
      const route = getActiveRoute();
      poi = route && route.pois.find((p) => p.id === poiId);
    }
    if (!poi) return;
    state.commentingPoiScope = scope;
    $('poiCmtTargetId').value = poiId;
    $('poiCmtModalTitle').textContent = 'Comentar: ' + poi.name;
    $('poiCmtAuthor').value = getDefaultAuthorName();
    $('poiCmtText').value = '';
    $('poiCommentModal').classList.add('open');
  }

  function openPoiAttachPhotoModal(poiId, scope = 'route') {
    let poi = null;
    if (scope === 'recording') {
      poi = (state.record.pois || []).find((p) => p.id === poiId);
    } else if (scope === 'execution') {
      const exec = getActiveExecution();
      poi = exec && Array.isArray(exec.pois) ? exec.pois.find((p) => p.id === poiId) : null;
    } else if (state.editor && state.editor.active) {
      poi = (state.editor.workingPois || []).find((p) => p.id === poiId);
    } else {
      const route = getActiveRoute();
      poi = route && route.pois.find((p) => p.id === poiId);
    }
    if (!poi) return;
    state.pendingAttachPhoto = null;
    $('attachPoiTargetId').value = poiId;
    if ($('attachPoiScope')) $('attachPoiScope').value = scope;
    $('poiAttachModalTitle').textContent = '📷 Foto para: ' + poi.name;
    $('attachPhotoInput').value = '';
    if (poi.photo) {
      $('attachPreviewImg').src = poi.photo;
      $('attachExifSummary').innerHTML = renderExifFullTableHtml(poi.exif);
      $('attachPreviewBox').style.display = 'block';
      if ($('btnDeleteAttachPhoto')) $('btnDeleteAttachPhoto').style.display = 'inline-flex';
    } else {
      $('attachPreviewBox').style.display = 'none';
      if ($('btnDeleteAttachPhoto')) $('btnDeleteAttachPhoto').style.display = 'none';
    }
    map.closePopup();
    $('poiAttachPhotoModal').classList.add('open');
  }

  function openLightbox(title, imgSrc, exif) {
    $('lightboxTitle').textContent = title || 'Foto y metadatos EXIF';
    $('lightboxImg').src = imgSrc;
    $('lightboxExifBody').innerHTML = renderExifFullTableHtml(exif);
    $('lightboxModal').classList.add('open');
  }

  window.__openPoiComment = (poiId) => openPoiCommentModal(poiId, 'route');
  window.__openPoiEdit = openPoiEditModal;
  window.__openPoiAttachPhoto = (poiId) => openPoiAttachPhotoModal(poiId, 'route');
  window.__removePoiPhoto = removeRoutePoiPhoto;
  window.__deletePoi = deletePoi;
  window.__openExecPoiEdit = openExecPoiEditModal;
  window.__openExecPoiComment = (poiId) => openPoiCommentModal(poiId, 'execution');
  window.__openExecPoiAttachPhoto = (poiId) => openPoiAttachPhotoModal(poiId, 'execution');
  window.__removeExecPoiPhoto = removeExecPoiPhoto;
  window.__deleteExecPoi = deleteExecPoi;
  window.__promoteExecPoiToLib = promoteExecPoiToLibrary;
  window.__deleteExecComment = deleteExecComment;
  window.__openExecPoiLightbox = (poiId) => {
    const exec = getActiveExecution();
    const poi = exec && Array.isArray(exec.pois) ? exec.pois.find((p) => p.id === poiId) : null;
    if (poi && poi.photo) openLightbox(poi.name, poi.photo, poi.exif);
  };
  window.__openRecPoiEdit = openRecPoiEditModal;
  window.__openRecPoiAttachPhoto = (poiId) => openPoiAttachPhotoModal(poiId, 'recording');
  window.__removeRecPoiPhoto = (poiId) => removeRecordingPoiPhoto(poiId);
  window.__deleteRecPoi = (poiId) => deleteRecordingPoi(poiId);
  window.__openRecPoiLightbox = (poiId) => {
    const poi = (state.record.pois || []).find((p) => p.id === poiId);
    if (poi && poi.photo) openLightbox(poi.name, poi.photo, poi.exif);
  };
  window.__openPoiLightbox = (poiId, routeId = null) => {
    let poi = null;
    if (!routeId && state.editor && state.editor.active) {
      poi = (state.editor.workingPois || []).find((p) => p.id === poiId);
    }
    if (!poi) {
      const targetRoute = routeId ? getRouteById(routeId) : getActiveRoute();
      poi = targetRoute && targetRoute.pois.find((p) => p.id === poiId);
    }
    if (!poi) {
      for (const r of getAllRoutes()) {
        const hit = (r.pois || []).find((p) => p.id === poiId);
        if (hit) { poi = hit; break; }
      }
    }
    if (poi && poi.photo) openLightbox(poi.name, poi.photo, poi.exif);
  };
  window.__openCommentLightbox = (idx) => {
    const activeExec = getActiveExecution();
    if (activeExec && Array.isArray(activeExec.comments) && activeExec.comments[idx]) {
      const c = activeExec.comments[idx];
      if (c && c.photo) openLightbox(`Comentario de ${c.author}`, c.photo, c.exif);
      return;
    }
    const route = state.editor && state.editor.active ? getEditorWorkingRoute() : getActiveRoute();
    const c = route && route.comments[idx];
    if (c && c.photo) openLightbox(`Comentario de ${c.author}`, c.photo, c.exif);
  };

  /* ========================================================================
     Followed / Executed GPS Runs History per Route (GPS + Rich GPX / TCX)
     ======================================================================== */

  function compactExecutionTrack(track, maxPts = 900) {
    const clean = (track || [])
      .filter((p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)))
      .map((p) => {
        const out = {
          lat: Number(Number(p.lat).toFixed(6)),
          lon: Number(Number(p.lon).toFixed(6)),
          ele: Number((Number(p.ele) || 0).toFixed(1))
        };
        if (p.time) out.time = p.time;
        if (Number.isFinite(Number(p.hr)) && Number(p.hr) > 25 && Number(p.hr) < 245) {
          out.hr = Math.round(Number(p.hr));
        }
        if (Number.isFinite(Number(p.cad)) && Number(p.cad) >= 0) {
          out.cad = Math.round(Number(p.cad));
        }
        return out;
      });
    if (clean.length <= maxPts) return clean;
    const out = [];
    for (let i = 0; i < maxPts; i++) {
      const idx = Math.round((i * (clean.length - 1)) / (maxPts - 1));
      out.push(clean[idx]);
    }
    return out;
  }

  function buildExecutionRecord({ routeId, name, source, track, pois = [], health = null, elapsedMs = 0, dateIso = null }) {
    const compact = compactExecutionTrack(track);
    const analyzed = window.GPXEngine.analyzeTrack(compact, 'senderismo');
    const st = analyzed.stats;

    let totalTimeSec = elapsedMs > 0 ? Math.round(elapsedMs / 1000) : 0;
    if (!totalTimeSec && compact.length >= 2 && compact[0].time && compact[compact.length - 1].time) {
      const t0 = Date.parse(compact[0].time);
      const t1 = Date.parse(compact[compact.length - 1].time);
      if (Number.isFinite(t0) && Number.isFinite(t1) && t1 > t0) {
        totalTimeSec = Math.round((t1 - t0) / 1000);
      }
    }
    if (!totalTimeSec && st.durationMin > 0) {
      totalTimeSec = Math.round(st.durationMin * 60);
    }

    const realAvgSpeedKmh =
      totalTimeSec >= 30 && st.distanceKm > 0.05
        ? Number(((st.distanceKm / totalTimeSec) * 3600).toFixed(1))
        : st.avgSpeedKmh;

    const computedHealth =
      window.HealthEngine && (health || st.hasHr)
        ? window.HealthEngine.computeHealthStats(compact, health || { source: source || 'GPX / TCX' })
        : health || null;

    const firstTime = compact[0] && compact[0].time ? compact[0].time : null;
    const date = dateIso || (firstTime && !Number.isNaN(Date.parse(firstTime)) ? new Date(firstTime).toISOString() : new Date().toISOString());

    return {
      id: 'exec-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
      routeId,
      name: String(name || `Recorrido ${new Date(date).toLocaleDateString('es-ES')}`).trim(),
      date,
      source: source || 'GPS en directo',
      track: compact,
      pois: Array.isArray(pois) ? pois : [],
      stats: {
        distanceKm: st.distanceKm,
        ascentM: st.ascentM,
        descentM: st.descentM,
        minEle: st.minEle,
        maxEle: st.maxEle,
        avgSpeedKmh: realAvgSpeedKmh,
        maxSpeedKmh: st.maxSpeedKmh,
        totalTimeSec,
        avgHr: (computedHealth && computedHealth.avgHr) || st.avgHr || null,
        maxHr: (computedHealth && computedHealth.maxHr) || st.maxHr || null,
        minHr: (computedHealth && computedHealth.minHr) || st.minHr || null
      },
      health: computedHealth
    };
  }

  function executionHasHr(exec) {
    if (!exec) return false;
    if (exec.stats && Number.isFinite(Number(exec.stats.avgHr)) && Number(exec.stats.avgHr) > 0) return true;
    if (exec.health && Number.isFinite(Number(exec.health.avgHr)) && Number(exec.health.avgHr) > 0) return true;
    if (exec.health && Array.isArray(exec.health.hrSeries) && exec.health.hrSeries.some((v) => Number.isFinite(Number(v)))) return true;
    return Array.isArray(exec.track) && exec.track.some((p) => p && Number.isFinite(Number(p.hr)) && Number(p.hr) > 25);
  }

  function getAnalyzedExecution(exec, activity = 'senderismo') {
    if (!exec || !Array.isArray(exec.track) || exec.track.length < 2) return null;
    let track = exec.track;
    const hrSeries = exec.health && Array.isArray(exec.health.hrSeries) ? exec.health.hrSeries : null;
    if (hrSeries && hrSeries.length === track.length && !track.some((p) => Number.isFinite(Number(p.hr)))) {
      track = track.map((pt, i) => ({
        ...pt,
        ...(Number.isFinite(Number(hrSeries[i])) ? { hr: Math.round(Number(hrSeries[i])) } : {})
      }));
    }
    const analyzed = window.GPXEngine.analyzeTrack(track, activity || 'senderismo');
    const execStats = {
      ...analyzed.stats,
      durationMin: Math.max(1, Math.round((exec.stats?.totalTimeSec || 0) / 60)) || analyzed.stats.durationMin,
      avgSpeedKmh: exec.stats?.avgSpeedKmh || analyzed.stats.avgSpeedKmh
    };
    return { ...analyzed, stats: execStats };
  }

  function renderExecutionOnMap(exec, fitBounds = true) {
    if (!executionLayerGroup) return;
    executionLayerGroup.clearLayers();
    if (!exec || !Array.isArray(exec.track) || exec.track.length < 2) return;

    const parentRoute = getRouteById(exec.routeId);
    const analyzed = getAnalyzedExecution(exec, (parentRoute && parentRoute.activity) || 'senderismo');
    const pts = (analyzed && analyzed.points) || exec.track;
    const latlngs = pts.map((p) => [p.lat, p.lon]);
    const rawColorMode = (state.mapSettings && state.mapSettings.routeColorMode) || 'solid';
    const useColorMode =
      rawColorMode === 'hr'
        ? analyzed && analyzed.stats && analyzed.stats.hasHr
          ? 'hr'
          : 'solid'
        : rawColorMode === 'grade' || rawColorMode === 'speed'
          ? rawColorMode
          : 'solid';

    L.polyline(latlngs, {
      color: '#ffffff',
      weight: 9,
      opacity: 0.9,
      interactive: false,
      lineCap: 'round',
      lineJoin: 'round'
    }).addTo(executionLayerGroup);

    if (useColorMode === 'hr' || useColorMode === 'grade' || useColorMode === 'speed') {
      drawColoredPolylineSegments(pts, useColorMode, parentRoute || { activity: 'senderismo' }, executionLayerGroup);
      // Invisible tooltip hitbox on top
      L.polyline(latlngs, { color: '#06b6d4', weight: 14, opacity: 0.001, interactive: true })
        .bindTooltip(`🏃 ${exec.name} · ${Number(exec.stats?.distanceKm || 0).toFixed(2)} km`, { sticky: true })
        .addTo(executionLayerGroup);
    } else {
      L.polyline(latlngs, {
        color: '#06b6d4',
        weight: 5,
        opacity: 0.98,
        lineCap: 'round',
        lineJoin: 'round'
      })
        .bindTooltip(`🏃 ${exec.name} · ${Number(exec.stats?.distanceKm || 0).toFixed(2)} km`, { sticky: true })
        .addTo(executionLayerGroup);
    }

    addRouteDirectionArrows(pts, executionLayerGroup, useColorMode === 'solid' ? '#0891b2' : '#0f172a');

    const startIcon = L.divIcon({
      className: '',
      html: '<div class="endpoint-badge" style="background:#0891b2">▶</div>',
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    });
    const endIcon = L.divIcon({
      className: '',
      html: '<div class="endpoint-badge" style="background:#0e7490">🏁</div>',
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    });
    L.marker(latlngs[0], { icon: startIcon, zIndexOffset: 700 })
      .bindTooltip(`Inicio ejecución: ${exec.name}`, { direction: 'top' })
      .addTo(executionLayerGroup);
    L.marker(latlngs[latlngs.length - 1], { icon: endIcon, zIndexOffset: 700 })
      .bindTooltip(`Fin ejecución: ${exec.name}`, { direction: 'top' })
      .addTo(executionLayerGroup);

    if (state.poisScreenVisible !== false) (exec.pois || []).forEach((poi) => {
      if (!Number.isFinite(poi.lat) || !Number.isFinite(poi.lon)) return;
      const cats = window.SanlucarLibrary.POI_CATEGORIES;
      const cat = cats[poi.category] || cats.naturaleza;
      const pin = L.divIcon({
        className: '',
        html: `<div class="poi-marker-pin is-multi-poi" style="background:#0891b2;border-color:#ffffff"><span>${poi.photo ? '📷' : cat.icon || '📍'}</span></div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 24],
        popupAnchor: [0, -22]
      });
      const cmtsHtml = (poi.comments || [])
        .map((c) => `<div class="poi-comment-mini"><strong>${escapeHtml(c.author)}</strong>: ${escapeHtml(c.text)}</div>`)
        .join('');
      const execPoiMk = L.marker([poi.lat, poi.lon], { icon: pin, zIndexOffset: 710 })
        .bindPopup(`
          <div class="popup-card">
            <div class="popup-cat" style="color:#06b6d4">🏃 Recorrido · ${escapeHtml(exec.name)}</div>
            ${poi.photo ? `<img class="popup-photo-img" src="${poi.photo}" alt="${escapeAttr(poi.name)}" onclick="window.__openExecPoiLightbox('${escapeAttr(poi.id)}')" />` : ''}
            <div class="popup-title">${escapeHtml(poi.name || 'Punto grabado')}</div>
            <div class="popup-desc">${escapeHtml(poi.description || '')}</div>
            ${cmtsHtml}
            <div style="display:flex;gap:4px;margin-top:6px">
              <button class="btn btn-primary btn-sm" style="flex:1" onclick="window.__openExecPoiComment('${escapeAttr(poi.id)}')">Comentar</button>
              <button class="btn btn-secondary btn-sm" onclick="window.__openExecPoiEdit('${escapeAttr(poi.id)}')" title="Editar punto y foto">✏️</button>
              <button class="btn btn-secondary btn-sm" onclick="window.__openExecPoiAttachPhoto('${escapeAttr(poi.id)}')" title="Cambiar o quitar foto">📷</button>
              <button class="btn btn-danger btn-sm" onclick="window.__deleteExecPoi('${escapeAttr(poi.id)}')" title="Eliminar punto">🗑</button>
            </div>
          </div>
        `, { maxWidth: 260 });
      attachLongPressDragToPoiMarker(execPoiMk, {
        scope: 'execution',
        poiId: poi.id,
        routeId: exec.routeId || state.activeRouteId,
        execId: exec.id,
        name: poi.name || 'Punto grabado'
      });
      execPoiMk.addTo(executionLayerGroup);
    });

    if (fitBounds && latlngs.length >= 2) {
      map.fitBounds(L.latLngBounds(latlngs), { padding: [40, 40], maxZoom: 15 });
    }
  }

  function viewRouteExecution(routeId, execId, { fitMap = true, switchToHr = false, silentToast = false } = {}) {
    const route = getRouteById(routeId);
    const list = state.routeExecutionsByRoute[routeId] || [];
    const exec = list.find((x) => x.id === execId);
    if (!route || !exec) return;

    state.activeExecutionId = exec.id;
    const execAnalyzed = getAnalyzedExecution(exec, route.activity || 'senderismo');
    if (!execAnalyzed) return;

    renderExecutionOnMap(exec, fitMap);
    chart.setData(execAnalyzed, exec.pois || [], null);
    renderTelemetryBar({ analyzed: execAnalyzed, health: exec.health }, null);

    // Expand telemetry drawer so user immediately sees Height, Speed & HR graphs!
    const drawer = $('telemetryDrawer');
    if (drawer && drawer.classList.contains('collapsed')) {
      drawer.classList.remove('collapsed');
      if ($('btnToggleTelemetry')) $('btnToggleTelemetry').textContent = '▼ Ocultar';
      setTimeout(() => {
        if (map) map.invalidateSize();
        if (chart) chart.render();
      }, 220);
    }

    if (switchToHr && (execAnalyzed.stats.hasHr || (exec.health && exec.health.avgHr))) {
      setTelemetryMode('hr', true);
    } else if (state.chartMode === 'live') {
      setTelemetryMode('elevation', true);
    } else {
      syncTelemetryExecutionControls();
    }

    renderRouteDetail(route);
    if (state.photoBatch.length > 0) recalcPhotoBatchGeotags();
    if (!silentToast) {
      toast(`🏃 Viendo ejecución «${exec.name}» en el mapa y gráficas.`);
    }
  }

  function clearActiveExecutionView(route, silentToast = false) {
    state.activeExecutionId = null;
    if (executionLayerGroup) executionLayerGroup.clearLayers();
    if (route) {
      renderTelemetryBar(route, null);
      chart.setData(route.analyzed, route.pois, null);
      renderRouteOnMap(route, false);
      renderRouteDetail(route);
      if (state.photoBatch.length > 0) recalcPhotoBatchGeotags();
      syncTelemetryExecutionControls();
      if (!silentToast) toast('↩ Vista restaurada a la ruta base.');
    }
  }

  function syncTelemetryExecutionControls() {
    const navEl = $('telemetryExecNav');
    const badgeEl = $('telemetryExecNameBadge');
    const counterEl = $('telemetryExecCounter');
    const hrTab = $('tabChartHr');

    const route = getActiveRoute();
    const executions = route && Array.isArray(state.routeExecutionsByRoute[route.id]) ? state.routeExecutionsByRoute[route.id] : [];
    const activeExec = state.activeExecutionId ? executions.find((ex) => ex.id === state.activeExecutionId) : null;

    const routeHasHr = Boolean(route && route.analyzed && route.analyzed.stats && route.analyzed.stats.hasHr);
    const anyExecHasHr = executions.some((ex) => executionHasHr(ex));
    if (hrTab) {
      hrTab.classList.toggle('has-hr-data', routeHasHr || anyExecHasHr);
    }

    const busyGps = Boolean(state.follow.active || state.record.active || state.chartMode === 'live' || (state.editor && state.editor.active));
    const showSwitcher = Boolean(route && executions.length >= 1 && !busyGps);

    if (navEl) navEl.style.display = showSwitcher ? 'flex' : 'none';
    if (badgeEl) badgeEl.style.display = showSwitcher ? 'block' : 'none';
    const anBtn = $('btnExecAnalysis');
    if (anBtn) anBtn.style.display = showSwitcher && executions.length >= 2 ? 'grid' : 'none';
    if (!showSwitcher) return;

    // Cycle order: index 0 = Ruta base, indices 1..N = executions[0..N-1]
    const totalSlots = executions.length + 1;
    const currentIdx = activeExec ? executions.indexOf(activeExec) + 1 : 0;

    if (counterEl) {
      counterEl.textContent = `${currentIdx + 1}/${totalSlots}`;
    }
    if (badgeEl) {
      if (activeExec) {
        const dtStr = activeExec.date
          ? new Date(activeExec.date).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' })
          : '';
        badgeEl.textContent = `🏃 ${activeExec.name}${dtStr ? ` (${dtStr})` : ''}`;
      } else {
        badgeEl.textContent = `📍 Ruta base · ${route.name}`;
      }
    }
  }

  function cycleRouteExecution(delta) {
    if (state.follow.active || state.record.active) return;
    const route = getActiveRoute();
    if (!route) return;
    const executions = Array.isArray(state.routeExecutionsByRoute[route.id]) ? state.routeExecutionsByRoute[route.id] : [];
    if (executions.length === 0) return;

    const totalSlots = executions.length + 1; // 0 = base, 1..N = executions
    const curExecIdx = state.activeExecutionId ? executions.findIndex((ex) => ex.id === state.activeExecutionId) : -1;
    const curSlot = curExecIdx >= 0 ? curExecIdx + 1 : 0;
    const nextSlot = (curSlot + delta + totalSlots) % totalSlots;

    if (nextSlot === 0) {
      clearActiveExecutionView(route, true);
    } else {
      const targetExec = executions[nextSlot - 1];
      if (targetExec) {
        viewRouteExecution(route.id, targetExec.id, { fitMap: false, switchToHr: false, silentToast: true });
      }
    }
  }

  /* ========================================================================
     Full Route / Execution Statistics Panel (GPX Viewer Pro style)
     ======================================================================== */

  function formatNumEs(val, decimals = 1) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '—';
    return n.toLocaleString('es-ES', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  function formatDurationColonHMS(totalSec) {
    const s = Math.max(0, Math.round(Number(totalSec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h}h:${String(m).padStart(2, '0')}m:${String(r).padStart(2, '0')}s`;
    return `${m}m:${String(r).padStart(2, '0')}s`;
  }

  function formatPaceMinSec(secPerKm) {
    if (!Number.isFinite(secPerKm) || secPerKm <= 0 || secPerKm > 7200) return '—';
    const total = Math.round(secPerKm);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}m:${String(s).padStart(2, '0')}s/km`;
  }

  function formatDateWithUtcOffset(ms) {
    if (!Number.isFinite(ms)) return 'Sin fecha GPS';
    const d = new Date(ms);
    const day = `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
    const offMin = -d.getTimezoneOffset();
    const sign = offMin >= 0 ? '+' : '-';
    const oh = String(Math.floor(Math.abs(offMin) / 60)).padStart(2, '0');
    const om = String(Math.abs(offMin) % 60).padStart(2, '0');
    return `${day} ${time}<br><span style="font-size:11.5px;opacity:0.88">(UTC${sign}${oh}:${om})</span>`;
  }

  function buildMiniTrackSvg(track) {
    if (!Array.isArray(track) || track.length < 2) return '';
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    for (let i = 0; i < track.length; i++) {
      const p = track[i];
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
    }
    const spanLat = Math.max(1e-5, maxLat - minLat);
    const spanLon = Math.max(1e-5, maxLon - minLon);
    const step = Math.max(1, Math.floor(track.length / 80));
    const ptsStr = [];
    for (let i = 0; i < track.length; i += step) {
      const p = track[i];
      const x = 4 + ((p.lon - minLon) / spanLon) * 48;
      const y = 32 - ((p.lat - minLat) / spanLat) * 28;
      ptsStr.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const last = track[track.length - 1];
    ptsStr.push(`${(4 + ((last.lon - minLon) / spanLon) * 48).toFixed(1)},${(32 - ((last.lat - minLat) / spanLat) * 28).toFixed(1)}`);
    return `<svg viewBox="0 0 56 36" width="56" height="36"><polyline fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${ptsStr.join(' ')}" /></svg>`;
  }

  function computeDetailedRouteStats(track, activity = 'senderismo', opts = {}) {
    const analyzed = window.GPXEngine.analyzeTrack(track || [], activity || 'senderismo');
    const pts = analyzed.points || [];
    const st = analyzed.stats || {};
    const n = pts.length;

    let flatM = 0;
    let ascentDistM = 0;
    let descentDistM = 0;
    let exactGainM = 0;
    let exactLossM = 0;
    let sumEle = 0;
    let maxUpGrade = 0;
    let maxDownGrade = 0;
    let sumUpGradeW = 0;
    let sumDownGradeW = 0;

    let hasRealTimes = n >= 2 && Number.isFinite(pts[0].time) && Number.isFinite(pts[n - 1].time) && pts[n - 1].time > pts[0].time;
    let movingSec = 0;
    let stoppedSec = 0;
    let maxAccelMs2 = 0;
    let maxSpeedKmh = 0;
    let prevSpeedMs = null;

    for (let i = 0; i < n; i++) {
      const p = pts[i];
      sumEle += Number(p.ele) || 0;
      if (Number(p.speedKmh) > maxSpeedKmh) maxSpeedKmh = Number(p.speedKmh);
      if (i === 0) continue;

      const prev = pts[i - 1];
      const segM = Math.max(0, ((p.distKm || 0) - (prev.distKm || 0)) * 1000);
      const dEle = (Number(p.ele) || 0) - (Number(prev.ele) || 0);
      if (dEle > 0) exactGainM += dEle;
      else exactLossM += Math.abs(dEle);

      const g = Number(p.grade) || 0;
      if (g >= 2) {
        ascentDistM += segM;
        sumUpGradeW += g * segM;
        if (g > maxUpGrade) maxUpGrade = g;
      } else if (g <= -2) {
        descentDistM += segM;
        sumDownGradeW += g * segM;
        if (g < maxDownGrade) maxDownGrade = g;
      } else {
        flatM += segM;
      }

      if (hasRealTimes && Number.isFinite(p.time) && Number.isFinite(prev.time)) {
        const dtSec = (p.time - prev.time) / 1000;
        if (dtSec > 0 && dtSec < 3600) {
          const segSpeedMs = segM / dtSec;
          const segKmh = segSpeedMs * 3.6;
          if (segKmh >= 0.5) {
            movingSec += dtSec;
          } else {
            stoppedSec += dtSec;
          }
          if (prevSpeedMs !== null && dtSec >= 1 && segKmh < 180) {
            const accel = Math.abs(segSpeedMs - prevSpeedMs) / dtSec;
            if (accel < 12 && accel > maxAccelMs2) maxAccelMs2 = accel;
          }
          prevSpeedMs = segSpeedMs;
        }
      } else {
        const segKmh = Math.max(0.5, Number(p.speedKmh) || 4);
        const dtSec = segM / (segKmh / 3.6);
        movingSec += dtSec;
        const speedMs = segKmh / 3.6;
        if (prevSpeedMs !== null && dtSec >= 1) {
          const accel = Math.abs(speedMs - prevSpeedMs) / dtSec;
          if (accel < 12 && accel > maxAccelMs2) maxAccelMs2 = accel;
        }
        prevSpeedMs = speedMs;
      }
    }

    const totalDistKm = Math.max(0, (flatM + ascentDistM + descentDistM) / 1000);
    const totalSec = hasRealTimes
      ? Math.max(1, (pts[n - 1].time - pts[0].time) / 1000)
      : opts.elapsedSec > 0
        ? opts.elapsedSec
        : Math.max(1, movingSec || (st.durationMin || 1) * 60);

    if (!hasRealTimes || movingSec <= 0) {
      movingSec = totalSec;
      stoppedSec = 0;
    }

    const avgSpeedKmh = totalDistKm > 0.01 ? (totalDistKm / totalSec) * 3600 : st.avgSpeedKmh || 0;
    const avgMovingSpeedKmh = totalDistKm > 0.01 && movingSec > 0 ? (totalDistKm / movingSec) * 3600 : avgSpeedKmh;
    const paceSecPerKm = totalDistKm > 0.01 ? totalSec / totalDistKm : 0;
    const movingPaceSecPerKm = totalDistKm > 0.01 ? movingSec / totalDistKm : 0;

    const health =
      window.HealthEngine && window.HealthEngine.computeHealthStats
        ? window.HealthEngine.computeHealthStats(pts, opts.health || null)
        : opts.health || null;

    return {
      totalDistKm,
      flatKm: flatM / 1000,
      ascentKm: ascentDistM / 1000,
      descentKm: descentDistM / 1000,
      eleDiffM: Math.max(0, (st.maxEle || 0) - (st.minEle || 0)),
      minEle: st.minEle || 0,
      maxEle: st.maxEle || 0,
      avgEle: n > 0 ? sumEle / n : 0,
      gainM: Math.max(st.ascentM || 0, exactGainM > 0 ? st.ascentM : 0),
      lossM: Math.max(st.descentM || 0, exactLossM > 0 ? st.descentM : 0),
      hasRealTimes,
      startTimeMs: hasRealTimes ? pts[0].time : null,
      endTimeMs: hasRealTimes ? pts[n - 1].time : null,
      totalSec,
      movingSec,
      stoppedSec,
      paceSecPerKm,
      movingPaceSecPerKm,
      avgSpeedKmh,
      avgMovingSpeedKmh,
      maxSpeedKmh: Math.max(maxSpeedKmh, st.maxSpeedKmh || 0, avgMovingSpeedKmh),
      maxAccelMs2,
      maxUpGrade,
      maxDownGrade,
      avgUpGrade: ascentDistM > 10 ? sumUpGradeW / ascentDistM : 0,
      avgDownGrade: descentDistM > 10 ? sumDownGradeW / descentDistM : 0,
      pointsCount: n,
      poisCount: Array.isArray(opts.pois) ? opts.pois.length : 0,
      health
    };
  }

  let statsModalRouteId = null;

  function renderRouteStatsModal(routeId, execId = null) {
    const route = getRouteById(routeId);
    if (!route) return;
    statsModalRouteId = route.id;

    const executions = Array.isArray(state.routeExecutionsByRoute[route.id]) ? state.routeExecutionsByRoute[route.id] : [];
    const exec = execId ? executions.find((x) => x.id === execId) : null;

    const sourceBar = $('routeStatsSourceBar');
    const sourceSel = $('routeStatsSourceSelect');
    if (sourceBar && sourceSel) {
      if (executions.length > 0) {
        sourceBar.style.display = 'flex';
        sourceSel.innerHTML = [
          `<option value="">📍 Ruta base: ${escapeHtml(route.name)}</option>`,
          ...executions.map((ex) => {
            const dStr = ex.date ? new Date(ex.date).toLocaleDateString('es-ES') : '';
            return `<option value="${escapeAttr(ex.id)}" ${exec && exec.id === ex.id ? 'selected' : ''}>🏃 ${escapeHtml(ex.name)}${dStr ? ` (${dStr})` : ''}</option>`;
          })
        ].join('');
      } else {
        sourceBar.style.display = 'none';
      }
    }

    const track = exec ? exec.track : route.track;
    const pois = exec ? exec.pois || [] : route.pois || [];
    const healthIn = exec ? exec.health : route.health;
    const elapsedSec = exec && exec.stats ? exec.stats.totalTimeSec : 0;
    const titleSub = exec ? `🏃 ${exec.name} · ${route.name}` : route.name;

    // Merge HR series into track for execution if needed
    let trackWithHr = track || [];
    if (exec && exec.health && Array.isArray(exec.health.hrSeries) && exec.health.hrSeries.length === trackWithHr.length && !trackWithHr.some((p) => Number.isFinite(Number(p.hr)))) {
      trackWithHr = trackWithHr.map((pt, i) => ({
        ...pt,
        ...(Number.isFinite(Number(exec.health.hrSeries[i])) ? { hr: Math.round(Number(exec.health.hrSeries[i])) } : {})
      }));
    }

    const ds = computeDetailedRouteStats(trackWithHr, route.activity || 'senderismo', {
      health: healthIn,
      pois,
      elapsedSec
    });

    if ($('routeStatsSubtitle')) $('routeStatsSubtitle').textContent = titleSub;
    if ($('routeStatsMiniSvg')) $('routeStatsMiniSvg').innerHTML = buildMiniTrackSvg(trackWithHr);

    const h = ds.health || {};
    const hasHealth = Boolean(h.avgHr || h.maxHr || h.calories || h.steps || h.spo2);
    const z = h.zonesPct;
    const zonesHtml = z
      ? `<div class="stats-hr-zones-wrap">
          <div style="font-size:10px;font-weight:700;color:#9ca3af;text-transform:uppercase;margin-bottom:5px;text-align:center">Distribución por zonas de pulso</div>
          <div class="hr-zones-bar">
            <div style="width:${z.z1 || 0}%;background:#38bdf8" title="Z1 ${z.z1 || 0}%"></div>
            <div style="width:${z.z2 || 0}%;background:#16a34a" title="Z2 ${z.z2 || 0}%"></div>
            <div style="width:${z.z3 || 0}%;background:#eab308" title="Z3 ${z.z3 || 0}%"></div>
            <div style="width:${z.z4 || 0}%;background:#f97316" title="Z4 ${z.z4 || 0}%"></div>
            <div style="width:${z.z5 || 0}%;background:#dc2626" title="Z5 ${z.z5 || 0}%"></div>
          </div>
          <div class="hr-zones-legend mono" style="color:#d1d5db">
            <span>Z1 ${z.z1 || 0}%</span><span>Z2 ${z.z2 || 0}%</span><span>Z3 ${z.z3 || 0}%</span><span>Z4 ${z.z4 || 0}%</span><span>Z5 ${z.z5 || 0}%</span>
          </div>
        </div>`
      : '';

    const healthSectionHtml = hasHealth
      ? `
        <div class="stats-section-divider">❤️ Salud y Pulsaciones</div>
        <div class="stats-cell">
          <div class="stats-val c-rose mono">${h.avgHr ? `${h.avgHr} lpm` : '—'}</div>
          <div class="stats-lbl">PULSO MEDIO</div>
        </div>
        <div class="stats-cell">
          <div class="stats-val c-rose mono">${h.maxHr ? `${h.maxHr} / ${h.minHr || '—'} lpm` : '—'}</div>
          <div class="stats-lbl">PULSO MÁX. / MÍN.</div>
        </div>
        <div class="stats-cell">
          <div class="stats-val c-orange mono">${h.calories ? `${h.calories} kcal` : '—'}</div>
          <div class="stats-lbl">CALORÍAS</div>
        </div>
        <div class="stats-cell">
          <div class="stats-val c-cyan mono">${h.steps ? `${h.steps.toLocaleString('es-ES')}` : h.spo2 ? `${h.spo2}%` : '—'}</div>
          <div class="stats-lbl">${h.steps ? 'PASOS' : 'SpO₂'}</div>
        </div>
        ${zonesHtml}`
      : '';

    const bodyEl = $('routeStatsBody');
    if (bodyEl) {
      bodyEl.innerHTML = `
        <div class="stats-hero">
          <div class="stats-hero-val mono">
            ${formatNumEs(ds.flatKm, 3)} km / ${formatNumEs(ds.ascentKm, 3)} km / ${formatNumEs(ds.descentKm, 3)} km
          </div>
          <div class="stats-hero-lbl">DISTANCIA EN LLANO / ASCENSO / DESCENSO</div>
        </div>
        <div class="stats-grid">
          <div class="stats-cell">
            <div class="stats-val mono">${formatNumEs(ds.totalDistKm, 3)} km</div>
            <div class="stats-lbl">LONGITUD</div>
          </div>
          <div class="stats-cell">
            <div class="stats-val mono">${formatNumEs(ds.eleDiffM, 1)} m</div>
            <div class="stats-lbl">DIFERENCIA DE ALTITUD</div>
          </div>

          <div class="stats-cell">
            <div class="stats-val c-green mono">${formatNumEs(ds.gainM, 1)} m</div>
            <div class="stats-lbl">GANANCIA DE ALTITUD</div>
          </div>
          <div class="stats-cell">
            <div class="stats-val c-cyan mono">-${formatNumEs(ds.lossM, 1)} m</div>
            <div class="stats-lbl">PÉRDIDA DE ALTITUD</div>
          </div>

          <div class="stats-cell">
            <div class="stats-val is-sm c-yellow mono">${formatDateWithUtcOffset(ds.startTimeMs)}</div>
            <div class="stats-lbl">INICIO</div>
          </div>
          <div class="stats-cell">
            <div class="stats-val is-sm c-yellow mono">${formatDateWithUtcOffset(ds.endTimeMs)}</div>
            <div class="stats-lbl">FIN</div>
          </div>

          <div class="stats-cell">
            <div class="stats-val c-yellow mono">${formatDurationColonHMS(ds.totalSec)}</div>
            <div class="stats-lbl">DURACIÓN</div>
          </div>
          <div class="stats-cell">
            <div class="stats-val c-yellow mono">${formatDurationColonHMS(ds.movingSec)}</div>
            <div class="stats-lbl">DURACIÓN (EN MOVIMIENTO)</div>
          </div>

          <div class="stats-cell">
            <div class="stats-val c-yellow mono">${formatPaceMinSec(ds.paceSecPerKm)}</div>
            <div class="stats-lbl">RITMO</div>
          </div>
          <div class="stats-cell">
            <div class="stats-val c-yellow mono">${formatPaceMinSec(ds.movingPaceSecPerKm)}</div>
            <div class="stats-lbl">RITMO (EN MOVIMIENTO)</div>
          </div>

          <div class="stats-cell">
            <div class="stats-val c-orange mono">${formatNumEs(ds.avgSpeedKmh, 1)} km/h</div>
            <div class="stats-lbl">VELOCIDAD MEDIA</div>
          </div>
          <div class="stats-cell">
            <div class="stats-val c-orange mono">${formatNumEs(ds.avgMovingSpeedKmh, 1)} km/h</div>
            <div class="stats-lbl">VELOCIDAD MEDIA (EN MOVIMIENTO)</div>
          </div>

          <div class="stats-cell">
            <div class="stats-val c-orange mono">${formatNumEs(ds.maxSpeedKmh, 1)} km/h</div>
            <div class="stats-lbl">VELOCIDAD MÁXIMA</div>
          </div>
          <div class="stats-cell">
            <div class="stats-val c-orange mono">${formatNumEs(ds.maxAccelMs2, 1)} m/s²</div>
            <div class="stats-lbl">CAMBIO MÁXIMO DE VELOCIDAD</div>
          </div>

          <div class="stats-section-divider">⛰ Altitud, Pendientes y Detalles</div>
          <div class="stats-cell">
            <div class="stats-val is-sm mono">${formatNumEs(ds.minEle, 1)} m / ${formatNumEs(ds.maxEle, 1)} m</div>
            <div class="stats-lbl">COTA MÍN. / MÁX. (MEDIA ${formatNumEs(ds.avgEle, 0)} m)</div>
          </div>
          <div class="stats-cell">
            <div class="stats-val is-sm mono">+${formatNumEs(ds.maxUpGrade, 1)}% / ${formatNumEs(ds.maxDownGrade, 1)}%</div>
            <div class="stats-lbl">PENDIENTE MÁX. SUBIDA / BAJADA</div>
          </div>
          <div class="stats-cell">
            <div class="stats-val is-sm mono">+${formatNumEs(ds.avgUpGrade, 1)}% / ${formatNumEs(ds.avgDownGrade, 1)}%</div>
            <div class="stats-lbl">PENDIENTE MEDIA SUB. / BAJ.</div>
          </div>
          <div class="stats-cell">
            <div class="stats-val is-sm mono">${formatDurationColonHMS(ds.stoppedSec)} · ${ds.pointsCount} pts</div>
            <div class="stats-lbl">PARADO · PUNTOS GPS (${ds.poisCount} POIs)</div>
          </div>
          ${healthSectionHtml}
        </div>`;
    }
  }

  function openRouteStatsModal(routeId, execId = null) {
    renderRouteStatsModal(routeId, execId);
    if ($('routeStatsModal')) $('routeStatsModal').classList.add('open');
  }

  /* ========================================================================
     Multi-Session Sports Performance Analytics Dashboard (#routeAnalyticsModal)
     ======================================================================== */
  let analyticsMiniMap = null;
  let analyticsDeltaLayer = null;
  const analyticsState = {
    mode: 'route', // 'route' | 'activities'
    routeId: null,
    customItems: [], // [{ id, name, date, activity, zone, track, health, stats }]
    tab: 'temporal',
    segMeters: 500,
    sessAId: null,
    sessBId: null,
    geoMetric: 'speed',
    sessions: []
  };

  function recomputeAnalyticsSessions() {
    const SA = window.SportsAnalytics;
    if (!SA) return [];
    if (analyticsState.mode === 'activities') {
      analyticsState.sessions = (analyticsState.customItems || []).map((item, i) =>
        SA.analyzeExecutionMetrics(
          item,
          item.activity || 'senderismo',
          analyticsState.segMeters,
          i,
          state.userProfile
        )
      );
      return analyticsState.sessions;
    }
    const route = getRouteById(analyticsState.routeId);
    if (!route) return [];
    const executions = Array.isArray(state.routeExecutionsByRoute[route.id]) ? state.routeExecutionsByRoute[route.id] : [];
    analyticsState.sessions = executions.map((ex, i) =>
      SA.analyzeExecutionMetrics(ex, route.activity || 'senderismo', analyticsState.segMeters, i, state.userProfile)
    );
    return analyticsState.sessions;
  }

  function renderAnalyticsSessionChips() {
    const wrap = $('analyticsSessionChips');
    if (!wrap) return;
    wrap.innerHTML = analyticsState.sessions
      .map(
        (s) => `
        <span class="analytics-session-chip">
          <span class="session-dot" style="background:${s.color}"></span>
          <span>${escapeHtml(s.shortLabel)}</span>
          <span class="mono" style="color:#94a3b8">${s.totalDistKm} km</span>
        </span>`
      )
      .join('');
  }

  function renderAnalyticsTemporalTab() {
    const SA = window.SportsAnalytics;
    const sessions = analyticsState.sessions;
    const tblWrap = $('analyticsGlobalTable');
    if (tblWrap) {
      const rows = sessions
        .map(
          (s) => `
          <tr>
            <td>
              <span class="session-dot" style="background:${s.color};margin-right:5px"></span>
              <strong>${escapeHtml(s.shortLabel)}</strong>
            </td>
            <td class="mono">${SA.fmtDur(s.totalSec)}</td>
            <td class="mono">${SA.fmtDur(s.movingSec)}</td>
            <td class="mono">${SA.fmtNum(s.avgSpeedKmh, 1)} km/h</td>
            <td class="mono">${SA.fmtNum(s.maxSpeedKmh, 1)} km/h</td>
            <td class="mono">${SA.fmtNum(s.totalDistKm, 2)} km</td>
            <td class="mono">${s.avgHr ? `${s.avgHr}${s.pctMaxHr ? ` (${s.pctMaxHr}%)` : ''}` : '—'}</td>
            <td class="mono">${s.maxHr ? `${s.maxHr} lpm` : '—'}</td>
            <td class="mono">+${s.ascentM} m</td>
            <td class="mono">${s.avgCadence ? `${s.avgCadence}` : '—'}</td>
            <td class="mono">${s.calories ? `${s.calories} kcal` : '—'}</td>
            <td class="mono">${s.trimp !== null && s.trimp !== undefined ? `${s.trimp}` : '—'}</td>
          </tr>`
        )
        .join('');

      tblWrap.innerHTML = `
        <table class="analytics-table">
          <thead>
            <tr>
              <th>Sesión</th>
              <th>Total</th>
              <th>Mov.</th>
              <th>Vel. med</th>
              <th>Vel. máx</th>
              <th>Dist.</th>
              <th>Pulso (%máx)</th>
              <th>Máx.</th>
              <th>Subida</th>
              <th>Cad.</th>
              <th>Kcal</th>
              <th data-help="Carga deportiva Banister TRIMP calculada con tu peso, edad, género y FC.">TRIMP</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>`;
    }

    if ($('anSegSpeedLabel')) $('anSegSpeedLabel').textContent = `${analyticsState.segMeters} m`;
    SA.drawTimeComparisonChart($('anChartTime'), sessions);
    SA.drawSegmentSpeedChart($('anChartSegSpeed'), sessions, analyticsState.segMeters);
  }

  function renderAnalyticsCardioTab() {
    const SA = window.SportsAnalytics;
    const sessions = analyticsState.sessions;

    const kpiWrap = $('analyticsCardioKpis');
    if (kpiWrap) {
      kpiWrap.innerHTML = sessions
        .map(
          (s) => `
          <div class="analytics-kpi-card">
            <div class="analytics-kpi-head">
              <span class="session-dot" style="background:${s.color}"></span>
              <span>${escapeHtml(s.shortLabel)}</span>
            </div>
            <div class="analytics-kpi-row"><span>Media / Máxima</span><strong class="mono">${s.avgHr ? `${s.avgHr} / ${s.maxHr} lpm` : 'Sin pulso'}</strong></div>
            <div class="analytics-kpi-row"><span>Mínima</span><strong class="mono">${s.minHr ? `${s.minHr} lpm` : '—'}</strong></div>
            <div class="analytics-kpi-row"><span>Recuperación card.</span><strong class="mono">${s.efficiency.hrRecoveryDrop !== null ? `-${s.efficiency.hrRecoveryDrop} lpm` : '—'}</strong></div>
            <div class="analytics-kpi-row"><span>Latidos / km</span><strong class="mono">${s.efficiency.beatsPerKm ? `${s.efficiency.beatsPerKm}` : '—'}</strong></div>
          </div>`
        )
        .join('');
    }

    if ($('anSegHrLabel')) $('anSegHrLabel').textContent = `${analyticsState.segMeters} m`;
    SA.drawHrSummaryChart($('anChartHrSummary'), sessions);
    SA.drawSegmentHrChart($('anChartSegHr'), sessions, analyticsState.segMeters);

    const zWrap = $('analyticsZonesCompare');
    if (zWrap) {
      const zColors = ['#60a5fa', '#34d399', '#facc15', '#fb923c', '#f43f5e'];
      const hrSess = sessions.filter((s) => Array.isArray(s.zonesPct) && s.zonesPct.length >= 5);
      if (hrSess.length === 0) {
        zWrap.innerHTML = `<div class="analytics-perf-note">Ninguna sesión dispone de datos de pulso para desglosar zonas Z1–Z5.</div>`;
      } else {
        const legend = `
          <div class="analytics-legend-swatches" style="margin-bottom:8px;font-size:10.5px;color:#94a3b8">
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:${zColors[0]}"></span>Z1 Recup.</span>
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:${zColors[1]}"></span>Z2 Aerób.</span>
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:${zColors[2]}"></span>Z3 Tempo</span>
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:${zColors[3]}"></span>Z4 Umbral</span>
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:${zColors[4]}"></span>Z5 Máx.</span>
          </div>`;
        const bars = hrSess
          .map((s) => {
            const segs = s.zonesPct
              .slice(0, 5)
              .map((pct, i) =>
                pct > 0
                  ? `<div style="width:${pct}%;background:${zColors[i]}" title="Z${i + 1}: ${pct}%"></div>`
                  : ''
              )
              .join('');
            const summary = s.zonesPct
              .slice(0, 5)
              .map((p, i) => `Z${i + 1}:${p}%`)
              .join(' · ');
            return `
              <div class="analytics-zone-row">
                <div class="analytics-zone-meta">
                  <span><span class="session-dot" style="background:${s.color};margin-right:5px"></span><strong>${escapeHtml(s.shortLabel)}</strong></span>
                  <span class="mono" style="font-size:10px;color:#94a3b8">${summary}</span>
                </div>
                <div class="analytics-zone-bar">${segs}</div>
              </div>`;
          })
          .join('');
        zWrap.innerHTML = legend + bars;
      }
    }
  }

  function populateAnalyticsGeoSelectors() {
    const selA = $('anSelectSessA');
    const selB = $('anSelectSessB');
    const sessions = analyticsState.sessions;
    if (!selA || !selB || sessions.length < 2) return;

    const opts = sessions.map((s, idx) => `<option value="${escapeHtml(s.id)}">#${idx + 1} · ${escapeHtml(s.shortLabel)}</option>`).join('');
    selA.innerHTML = opts;
    selB.innerHTML = opts;

    if (!sessions.some((s) => s.id === analyticsState.sessAId)) {
      analyticsState.sessAId = sessions[1].id; // older reference
    }
    if (!sessions.some((s) => s.id === analyticsState.sessBId)) {
      analyticsState.sessBId = sessions[0].id; // latest compared
    }
    selA.value = analyticsState.sessAId;
    selB.value = analyticsState.sessBId;
  }

  function ensureAnalyticsMiniMap() {
    const container = $('analyticsDeltaMap');
    if (!container || typeof L === 'undefined') return null;
    if (!analyticsMiniMap) {
      analyticsMiniMap = L.map(container, {
        zoomControl: true,
        attributionControl: false
      });
      L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 19,
        subdomains: 'abcd'
      }).addTo(analyticsMiniMap);
      analyticsDeltaLayer = L.layerGroup().addTo(analyticsMiniMap);
    }
    return analyticsMiniMap;
  }

  function renderAnalyticsGeoTab() {
    const SA = window.SportsAnalytics;
    const sessions = analyticsState.sessions;
    const ctrlBar = $('analyticsGeoControlsBar');

    if (analyticsState.mode === 'activities') {
      if (ctrlBar) ctrlBar.style.display = 'none';
      const mini = ensureAnalyticsMiniMap();
      if (mini && analyticsDeltaLayer) {
        analyticsDeltaLayer.clearLayers();
        const allCoords = [];
        sessions.forEach((s) => {
          const coords = (s.track || []).map((p) => [p.lat, p.lon]);
          if (coords.length < 2) return;
          coords.forEach((c) => allCoords.push(c));
          L.polyline(coords, { color: s.color, weight: 4.5, opacity: 0.9 })
            .bindTooltip(
              `<div style="font-size:11px"><strong>${escapeHtml(s.name)}</strong><br/>${s.totalDistKm} km · ${s.avgSpeedKmh} km/h${s.avgHr ? ` · ❤️ ${s.avgHr} lpm` : ''}</div>`,
              { sticky: true }
            )
            .addTo(analyticsDeltaLayer);
        });
        setTimeout(() => {
          if (!analyticsMiniMap) return;
          analyticsMiniMap.invalidateSize();
          if (allCoords.length >= 2) {
            analyticsMiniMap.fitBounds(L.latLngBounds(allCoords), { padding: [18, 18] });
          }
        }, 130);
      }
      const legEl = $('analyticsGeoLegend');
      if (legEl) {
        legEl.innerHTML = `<span><strong>Mapa multi-actividad:</strong> ${sessions.length} recorridos comparados por deporte y esfuerzo.</span>`;
      }
      const tblWrap = $('analyticsGeoTable');
      if (tblWrap) {
        tblWrap.innerHTML = `
          <table class="analytics-table">
            <thead>
              <tr>
                <th>Actividad</th>
                <th>Lugar</th>
                <th>Dist.</th>
                <th>Vel. med</th>
                <th>Subida</th>
                <th>Pulso</th>
                <th>Kcal/km</th>
                <th>TRIMP</th>
              </tr>
            </thead>
            <tbody>
              ${sessions
                .map(
                  (s) => `
                  <tr>
                    <td><span class="session-dot" style="background:${s.color};margin-right:5px"></span><strong>${escapeHtml(s.shortLabel)}</strong></td>
                    <td>${escapeHtml(s.zone || '—')}</td>
                    <td class="mono">${SA.fmtNum(s.totalDistKm, 2)} km</td>
                    <td class="mono">${SA.fmtNum(s.avgSpeedKmh, 1)} km/h</td>
                    <td class="mono">+${s.ascentM} m</td>
                    <td class="mono">${s.avgHr ? `${s.avgHr} lpm` : '—'}</td>
                    <td class="mono">${s.kcalPerKm ? `${s.kcalPerKm}` : '—'}</td>
                    <td class="mono">${s.trimp !== null && s.trimp !== undefined ? s.trimp : '—'}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>`;
      }
      return;
    }

    if (ctrlBar) ctrlBar.style.display = 'flex';
    populateAnalyticsGeoSelectors();
    const sessA = sessions.find((s) => s.id === analyticsState.sessAId) || sessions[1] || sessions[0];
    const sessB = sessions.find((s) => s.id === analyticsState.sessBId) || sessions[0];
    if (!sessA || !sessB) return;

    const metric = analyticsState.geoMetric === 'hr' ? 'hr' : 'speed';
    if ($('anGeoModeSpeed')) $('anGeoModeSpeed').classList.toggle('active', metric === 'speed');
    if ($('anGeoModeHr')) $('anGeoModeHr').classList.toggle('active', metric === 'hr');

    const cmp = SA.compareTwoExecutionsSpatially(sessA, sessB, analyticsState.segMeters);

    // Legend
    const legEl = $('analyticsGeoLegend');
    if (legEl) {
      if (metric === 'speed') {
        legEl.innerHTML = `
          <span><strong>Δ Velocidad (B − A):</strong> ${escapeHtml(sessB.shortLabel)} frente a ${escapeHtml(sessA.shortLabel)}</span>
          <div class="analytics-legend-swatches">
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:#16a34a"></span>B ≥ +1,5 km/h</span>
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:#4ade80"></span>+0,4 a +1,5</span>
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:#eab308"></span>Similar (±0,4)</span>
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:#f97316"></span>-0,4 a -1,5</span>
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:#dc2626"></span>B ≤ -1,5 km/h</span>
          </div>`;
      } else {
        legEl.innerHTML = `
          <span><strong>Δ Pulsaciones (B − A):</strong> ${escapeHtml(sessB.shortLabel)} frente a ${escapeHtml(sessA.shortLabel)}</span>
          <div class="analytics-legend-swatches">
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:#16a34a"></span>B ≤ -8 lpm (menos esfuerzo)</span>
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:#4ade80"></span>-3 a -8</span>
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:#eab308"></span>Similar (±3)</span>
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:#f97316"></span>+3 a +8</span>
            <span class="analytics-legend-item"><span class="analytics-legend-swatch" style="background:#dc2626"></span>B ≥ +8 lpm</span>
          </div>`;
      }
    }

    // Mini-map draw
    const mini = ensureAnalyticsMiniMap();
    if (mini && analyticsDeltaLayer) {
      analyticsDeltaLayer.clearLayers();
      const allCoords = [];
      cmp.mapChunks.forEach((ch) => {
        if (!ch.coords || ch.coords.length < 2) return;
        ch.coords.forEach((c) => allCoords.push(c));
        const col = metric === 'hr' ? SA.getDeltaHrColor(ch.deltaHr) : SA.getDeltaSpeedColor(ch.deltaSpd);
        const signSpd = ch.deltaSpd > 0 ? '+' : '';
        const hrInfo =
          ch.hrA !== null && ch.hrB !== null
            ? `<br/>❤️ A: <b>${ch.hrA}</b> · B: <b>${ch.hrB} lpm</b> (Δ ${ch.deltaHr > 0 ? '+' : ''}${ch.deltaHr} lpm)`
            : '';
        L.polyline(ch.coords, {
          color: col,
          weight: 5.5,
          opacity: 0.92,
          lineCap: 'round',
          lineJoin: 'round'
        })
          .bindTooltip(
            `<div style="font-size:11px"><strong>Km ${ch.midKm}</strong><br/>⚡ A: <b>${ch.spdA}</b> · B: <b>${ch.spdB} km/h</b> (Δ <b>${signSpd}${ch.deltaSpd} km/h</b>)${hrInfo}</div>`,
            { sticky: true }
          )
          .addTo(analyticsDeltaLayer);
      });

      setTimeout(() => {
        if (!analyticsMiniMap) return;
        analyticsMiniMap.invalidateSize();
        if (allCoords.length >= 2) {
          analyticsMiniMap.fitBounds(L.latLngBounds(allCoords), { padding: [18, 18] });
        }
      }, 130);
    }

    // Segment delta table
    const tblWrap = $('analyticsGeoTable');
    if (tblWrap) {
      const rows = cmp.tableRows
        .map((r) => {
          const dSpdCls = r.deltaSpd === null ? '' : r.deltaSpd >= 0.4 ? 'delta-pos' : r.deltaSpd <= -0.4 ? 'delta-neg' : 'delta-neu';
          const dHrCls = r.deltaHr === null ? '' : r.deltaHr <= -3 ? 'delta-pos' : r.deltaHr >= 3 ? 'delta-neg' : 'delta-neu';
          return `
            <tr>
              <td class="mono"><strong>${escapeHtml(r.label)}</strong></td>
              <td class="mono">${r.spdA !== null ? `${SA.fmtNum(r.spdA, 1)}` : '—'}</td>
              <td class="mono">${r.spdB !== null ? `${SA.fmtNum(r.spdB, 1)}` : '—'}</td>
              <td class="mono ${dSpdCls}">${r.deltaSpd !== null ? `${r.deltaSpd > 0 ? '+' : ''}${SA.fmtNum(r.deltaSpd, 1)} km/h` : '—'}</td>
              <td class="mono">${r.hrA !== null ? `${r.hrA}` : '—'}</td>
              <td class="mono">${r.hrB !== null ? `${r.hrB}` : '—'}</td>
              <td class="mono ${dHrCls}">${r.deltaHr !== null ? `${r.deltaHr > 0 ? '+' : ''}${r.deltaHr} lpm` : '—'}</td>
              <td class="mono">+${r.gainM} m</td>
            </tr>`;
        })
        .join('');

      tblWrap.innerHTML = `
        <table class="analytics-table">
          <thead>
            <tr>
              <th>Tramo (${analyticsState.segMeters} m)</th>
              <th>Vel. A</th>
              <th>Vel. B</th>
              <th>Δ Vel. (B−A)</th>
              <th>Pulso A</th>
              <th>Pulso B</th>
              <th>Δ Pulso</th>
              <th>Subida</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>`;
    }
  }

  function drawSpatialDeltaOnMainMap() {
    const SA = window.SportsAnalytics;
    if (!SA || !executionLayerGroup || !map) return;
    const sessions = analyticsState.sessions;
    const sessA = sessions.find((s) => s.id === analyticsState.sessAId) || sessions[1] || sessions[0];
    const sessB = sessions.find((s) => s.id === analyticsState.sessBId) || sessions[0];
    if (!sessA || !sessB) return;

    const metric = analyticsState.geoMetric === 'hr' ? 'hr' : 'speed';
    const cmp = SA.compareTwoExecutionsSpatially(sessA, sessB, analyticsState.segMeters);

    executionLayerGroup.clearLayers();
    const allCoords = [];
    cmp.mapChunks.forEach((ch) => {
      if (!ch.coords || ch.coords.length < 2) return;
      ch.coords.forEach((c) => allCoords.push(c));
      const col = metric === 'hr' ? SA.getDeltaHrColor(ch.deltaHr) : SA.getDeltaSpeedColor(ch.deltaSpd);
      const signSpd = ch.deltaSpd > 0 ? '+' : '';
      const hrInfo =
        ch.hrA !== null && ch.hrB !== null
          ? `<br/>❤️ A: <b>${ch.hrA}</b> · B: <b>${ch.hrB} lpm</b> (Δ ${ch.deltaHr > 0 ? '+' : ''}${ch.deltaHr} lpm)`
          : '';
      L.polyline(ch.coords, {
        color: '#0f172a',
        weight: 9,
        opacity: 0.45,
        lineCap: 'round'
      }).addTo(executionLayerGroup);
      L.polyline(ch.coords, {
        color: col,
        weight: 6,
        opacity: 0.96,
        lineCap: 'round'
      })
        .bindTooltip(
          `<div style="font-size:11px"><strong>Δ Mapa · Km ${ch.midKm}</strong><br/>⚡ A: <b>${ch.spdA}</b> · B: <b>${ch.spdB} km/h</b> (Δ <b>${signSpd}${ch.deltaSpd} km/h</b>)${hrInfo}</div>`,
          { sticky: true }
        )
        .addTo(executionLayerGroup);
    });

    if ($('routeAnalyticsModal')) $('routeAnalyticsModal').classList.remove('open');
    if (window.innerWidth <= 920) closeSidebarPanel();
    if (allCoords.length >= 2) {
      map.fitBounds(L.latLngBounds(allCoords), { padding: [36, 36] });
    }
    toast(
      `🗺 Mapa de diferencias (${metric === 'hr' ? 'Δ Pulso' : 'Δ Velocidad'}): ${sessB.shortLabel} vs ${sessA.shortLabel}`
    );
  }

  function renderAnalyticsPerfTab() {
    const SA = window.SportsAnalytics;
    const sessions = analyticsState.sessions;

    const cardsWrap = $('analyticsPerfCards');
    if (cardsWrap) {
      const validEf = sessions.filter((s) => Number.isFinite(s.efficiency.efficiencyFactor));
      const bestEf = validEf.length ? validEf.reduce((a, b) => (b.efficiency.efficiencyFactor > a.efficiency.efficiencyFactor ? b : a)) : null;

      const validDrift = sessions.filter((s) => Number.isFinite(s.efficiency.cardiacDriftPct));
      const bestDrift = validDrift.length ? validDrift.reduce((a, b) => (Math.abs(b.efficiency.cardiacDriftPct) < Math.abs(a.efficiency.cardiacDriftPct) ? b : a)) : null;

      const validCons = sessions.filter((s) => Number.isFinite(s.efficiency.speedStdDev));
      const bestCons = validCons.length ? validCons.reduce((a, b) => (b.efficiency.speedStdDev < a.efficiency.speedStdDev ? b : a)) : null;

      const validVam = sessions.filter((s) => Number.isFinite(s.efficiency.vamMh));
      const bestVam = validVam.length ? validVam.reduce((a, b) => (b.efficiency.vamMh > a.efficiency.vamMh ? b : a)) : null;

      const validPow = sessions.filter((s) => Number.isFinite(s.efficiency.wPerKg));
      const bestPow = validPow.length ? validPow.reduce((a, b) => (b.efficiency.wPerKg > a.efficiency.wPerKg ? b : a)) : null;

      const validVo2 = sessions.filter((s) => Number.isFinite(s.efficiency.estVo2Max));
      const bestVo2 = validVo2.length ? validVo2.reduce((a, b) => (b.efficiency.estVo2Max > a.efficiency.estVo2Max ? b : a)) : null;

      cardsWrap.innerHTML = `
        <div class="analytics-kpi-card" data-help="Velocidad media dividida por pulsaciones medias (EF = m/min por latido). Mayor valor = mayor rendimiento por latido.">
          <div class="analytics-kpi-head">🫀 Eficiencia</div>
          <div class="analytics-kpi-row"><span>Mejor</span><strong>${bestEf ? escapeHtml(bestEf.shortLabel) : 'Sin pulso'}</strong></div>
          <div class="analytics-kpi-row"><span>Vel./100 lpm</span><strong class="mono delta-pos">${bestEf ? `${SA.fmtNum(bestEf.efficiency.speedPer100Hr, 2)} km/h` : '—'}</strong></div>
        </div>
        <div class="analytics-kpi-card" data-help="Desacoplo aeróbico entre 1ª y 2ª mitad. < 5% indica excelente resistencia; > 10% sugiere fatiga o calor.">
          <div class="analytics-kpi-head">📈 Deriva</div>
          <div class="analytics-kpi-row"><span>Menor</span><strong>${bestDrift ? escapeHtml(bestDrift.shortLabel) : 'Sin pulso'}</strong></div>
          <div class="analytics-kpi-row"><span>1ª→2ª mitad</span><strong class="mono">${bestDrift ? `${bestDrift.efficiency.cardiacDriftPct > 0 ? '+' : ''}${SA.fmtNum(bestDrift.efficiency.cardiacDriftPct, 1)}%` : '—'}</strong></div>
        </div>
        <div class="analytics-kpi-card" data-help="Desviación estándar (σ) de la velocidad por tramos de ${analyticsState.segMeters} m. Menor σ = ritmo más regular.">
          <div class="analytics-kpi-head">🎯 Consistencia</div>
          <div class="analytics-kpi-row"><span>Regular</span><strong>${bestCons ? escapeHtml(bestCons.shortLabel) : '—'}</strong></div>
          <div class="analytics-kpi-row"><span>σ (CV%)</span><strong class="mono delta-pos">${bestCons ? `±${SA.fmtNum(bestCons.efficiency.speedStdDev, 2)} (${SA.fmtNum(bestCons.efficiency.speedCvPct, 1)}%)` : '—'}</strong></div>
        </div>
        <div class="analytics-kpi-card" data-help="Velocidad Ascensional Media (metros subidos por hora en rampas ≥ 3%). Mide tu capacidad escaladora.">
          <div class="analytics-kpi-head">⛰ VAM</div>
          <div class="analytics-kpi-row"><span>Mejor</span><strong>${bestVam ? escapeHtml(bestVam.shortLabel) : 'Llano'}</strong></div>
          <div class="analytics-kpi-row"><span>Ascenso/h</span><strong class="mono delta-pos">${bestVam ? `${bestVam.efficiency.vamMh} m/h` : '—'}</strong></div>
        </div>
        <div class="analytics-kpi-card" data-help="Potencia mecánica estimada (vatios y W/kg) a partir de tu peso corporal, velocidad, pendiente y tipo de deporte.">
          <div class="analytics-kpi-head">⚡ Potencia</div>
          <div class="analytics-kpi-row"><span>Mejor</span><strong>${bestPow ? escapeHtml(bestPow.shortLabel) : '—'}</strong></div>
          <div class="analytics-kpi-row"><span>W · W/kg</span><strong class="mono delta-pos">${bestPow ? `${bestPow.efficiency.avgPowerW} W · ${SA.fmtNum(bestPow.efficiency.wPerKg, 2)}` : '—'}</strong></div>
        </div>
        <div class="analytics-kpi-card" data-help="Consumo máximo de oxígeno estimado (ml/kg/min) según ritmo/potencia y porcentaje de reserva cardíaca (requiere pulso y ≥ 5 min).">
          <div class="analytics-kpi-head">🫁 VO₂max est.</div>
          <div class="analytics-kpi-row"><span>Mejor</span><strong>${bestVo2 ? escapeHtml(bestVo2.shortLabel) : 'Sin pulso'}</strong></div>
          <div class="analytics-kpi-row"><span>ml/kg/min</span><strong class="mono delta-pos">${bestVo2 ? `${bestVo2.efficiency.estVo2Max}` : '—'}</strong></div>
        </div>`;
    }

    SA.drawSpeedVsHrScatterChart($('anChartScatter'), sessions);

    const tblWrap = $('analyticsPerfTable');
    if (tblWrap) {
      const rows = sessions
        .map((s) => {
          const ef = s.efficiency;
          const driftCls =
            ef.cardiacDriftPct === null
              ? ''
              : ef.cardiacDriftPct <= 5
                ? 'delta-pos'
                : ef.cardiacDriftPct >= 10
                  ? 'delta-neg'
                  : 'delta-neu';
          const splitCls =
            ef.splitPct === null
              ? ''
              : ef.splitPct >= 0
                ? 'delta-pos'
                : ef.splitPct <= -8
                  ? 'delta-neg'
                  : 'delta-neu';
          const halfStr =
            ef.firstHalfHr && ef.secondHalfHr ? `${ef.firstHalfHr}→${ef.secondHalfHr}` : '—';
          return `
            <tr>
              <td><span class="session-dot" style="background:${s.color};margin-right:5px"></span><strong>${escapeHtml(s.shortLabel)}</strong></td>
              <td class="mono">${ef.tss !== null && ef.tss !== undefined ? ef.tss : '—'}</td>
              <td class="mono">${ef.intensityFactor !== null && ef.intensityFactor !== undefined ? SA.fmtNum(ef.intensityFactor, 2) : '—'}</td>
              <td class="mono">${ef.durabilityPct !== null && ef.durabilityPct !== undefined ? `${SA.fmtNum(ef.durabilityPct, 0)}%` : '—'}</td>
              <td class="mono">${ef.vamMh !== null ? `${ef.vamMh}` : '—'}</td>
              <td class="mono">${ef.gapSecPerKm !== null ? SA.fmtPace(ef.gapSecPerKm) : '—'}</td>
              <td class="mono">${ef.avgPowerW !== null ? `${ef.avgPowerW}W (${SA.fmtNum(ef.wPerKg, 2)})` : '—'}</td>
              <td class="mono">${ef.estVo2Max !== null ? ef.estVo2Max : '—'}</td>
              <td class="mono ${splitCls}">${ef.splitPct !== null ? `${ef.splitPct > 0 ? '+' : ''}${SA.fmtNum(ef.splitPct, 1)}%` : '—'}</td>
              <td class="mono">${ef.speedPer100Hr !== null ? SA.fmtNum(ef.speedPer100Hr, 2) : '—'}</td>
              <td class="mono ${driftCls}">${ef.cardiacDriftPct !== null ? `${ef.cardiacDriftPct > 0 ? '+' : ''}${SA.fmtNum(ef.cardiacDriftPct, 1)}%` : '—'}</td>
              <td class="mono">${halfStr}</td>
              <td class="mono">${ef.speedStdDev !== null ? `±${SA.fmtNum(ef.speedStdDev, 2)}` : '—'}</td>
              <td class="mono">${ef.beatsPerKm !== null ? ef.beatsPerKm : '—'}</td>
              <td class="mono">${ef.hrRecoveryDrop !== null ? `-${ef.hrRecoveryDrop}` : '—'}</td>
            </tr>`;
        })
        .join('');

      tblWrap.innerHTML = `
        <table class="analytics-table">
          <thead>
            <tr>
              <th>Sesión</th>
              <th data-help="Training Stress Score (hrTSS/rTSS Coggan): 100 equivale a 1 hora al umbral funcional.">TSS</th>
              <th data-help="Factor de Intensidad (IF): intensidad relativa frente al umbral (0.75 aeróbico, 0.90 tempo, 1.0 umbral).">IF</th>
              <th data-help="Índice de Durabilidad: retención de velocidad/eficiencia en el último tercio respecto al primero.">Durab.</th>
              <th data-help="Velocidad Ascensional Media (m/h) en subidas ≥ 3%.">VAM</th>
              <th data-help="Grade Adjusted Pace (Minetti): ritmo equivalente en llano compensando la pendiente.">GAP</th>
              <th data-help="Potencia mecánica estimada en vatios y vatios/kg.">Pot. (W/kg)</th>
              <th data-help="VO₂max estimado (ml/kg/min) con reserva cardíaca.">VO₂</th>
              <th data-help="Cambio de velocidad 1ª→2ª mitad (%). Positivo = negative split (acabaste más fuerte).">Split %</th>
              <th data-help="Velocidad media por cada 100 pulsaciones por minuto.">Vel/100</th>
              <th data-help="Deriva cardíaca aeróbica entre 1ª y 2ª mitad (%).">Deriva</th>
              <th data-help="Pulsaciones medias 1ª mitad → 2ª mitad.">FC 1ª→2ª</th>
              <th data-help="Desviación estándar σ de velocidad entre tramos (km/h).">σ km/h</th>
              <th data-help="Total de latidos del corazón consumidos por kilómetro.">Lat/km</th>
              <th data-help="Descenso de pulsaciones al final del esfuerzo (lpm).">Recup.</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>`;
    }
  }

  function renderAnalyticsActiveTab() {
    renderAnalyticsSessionChips();
    if (analyticsState.tab === 'temporal') renderAnalyticsTemporalTab();
    else if (analyticsState.tab === 'cardio') renderAnalyticsCardioTab();
    else if (analyticsState.tab === 'geo') renderAnalyticsGeoTab();
    else if (analyticsState.tab === 'perf') renderAnalyticsPerfTab();
  }

  function switchAnalyticsTab(tab) {
    const allowed = ['temporal', 'cardio', 'geo', 'perf'];
    analyticsState.tab = allowed.includes(tab) ? tab : 'temporal';
    document.querySelectorAll('[data-analytics-tab]').forEach((btn) => {
      const isAct = btn.dataset.analyticsTab === analyticsState.tab;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });
    allowed.forEach((t) => {
      const panel = $(`anPanel-${t}`);
      if (panel) panel.classList.toggle('active', t === analyticsState.tab);
    });
    renderAnalyticsActiveTab();
  }

  function openRouteAnalyticsModal(routeId) {
    const route = getRouteById(routeId || state.activeRouteId);
    if (!route) return;
    const executions = Array.isArray(state.routeExecutionsByRoute[route.id]) ? state.routeExecutionsByRoute[route.id] : [];
    if (executions.length < 2) {
      toast('Necesitas al menos 2 recorridos seguidos en esta ruta para abrir el análisis comparativo.', true);
      return;
    }

    analyticsState.mode = 'route';
    analyticsState.routeId = route.id;
    analyticsState.customItems = [];
    const segSel = $('analyticsSegSelect');
    analyticsState.segMeters = segSel ? Number(segSel.value) || 500 : 500;
    recomputeAnalyticsSessions();

    // Default A = previous/older session, B = latest session
    analyticsState.sessBId = analyticsState.sessions[0] ? analyticsState.sessions[0].id : null;
    analyticsState.sessAId = analyticsState.sessions[1] ? analyticsState.sessions[1].id : analyticsState.sessBId;

    if ($('routeAnalyticsSubtitle')) {
      $('routeAnalyticsSubtitle').textContent = `${route.name} · ${analyticsState.sessions.length} sesiones`;
    }

    const modal = $('routeAnalyticsModal');
    if (modal) modal.classList.add('open');

    requestAnimationFrame(() => {
      switchAnalyticsTab(analyticsState.tab || 'temporal');
    });
  }

  function openCrossActivityAnalyticsModal(actItems) {
    if (!Array.isArray(actItems) || actItems.length < 2) {
      toast('Marca al menos 2 actividades para comparar rendimiento.');
      return;
    }
    analyticsState.mode = 'activities';
    analyticsState.routeId = null;
    analyticsState.customItems = actItems;
    const segSel = $('analyticsSegSelect');
    analyticsState.segMeters = segSel ? Number(segSel.value) || 500 : 500;
    recomputeAnalyticsSessions();

    analyticsState.sessBId = analyticsState.sessions[0] ? analyticsState.sessions[0].id : null;
    analyticsState.sessAId = analyticsState.sessions[1] ? analyticsState.sessions[1].id : analyticsState.sessBId;

    if ($('routeAnalyticsSubtitle')) {
      $('routeAnalyticsSubtitle').textContent = `Comparativa deportiva · ${analyticsState.sessions.length} actividades`;
    }

    const modal = $('routeAnalyticsModal');
    if (modal) modal.classList.add('open');

    requestAnimationFrame(() => {
      switchAnalyticsTab('temporal');
    });
  }

  /* ========================================================================
     TAB 3: Actividades Deportivas (Rutas + Recorridos con GPS y Fecha)
     ======================================================================== */
  function extractActivityDateMs(track, fallbackIso) {
    if (Array.isArray(track) && track.length > 0) {
      for (let i = 0; i < Math.min(5, track.length); i++) {
        const t = track[i] && track[i].time;
        if (t) {
          const ms = typeof t === 'number' ? t : Date.parse(t);
          if (Number.isFinite(ms) && ms > 946684800000) return ms;
        }
      }
    }
    if (fallbackIso) {
      const ms = Date.parse(fallbackIso);
      if (Number.isFinite(ms) && ms > 946684800000) return ms;
    }
    return null;
  }

  function detectActivitySport(act, avgSpeedKmh, name = '') {
    const low = `${act || ''} ${name || ''}`.toLowerCase();
    if (low.includes('bici') || low.includes('mtb') || low.includes('cicl') || low.includes('bike')) return 'bici';
    if (low.includes('corr') || low.includes('run') || low.includes('trail') || (act !== 'bici' && avgSpeedKmh >= 7.8 && avgSpeedKmh <= 17)) return 'correr';
    return 'senderismo';
  }

  function resolveActivitySport(route, ex = null, avgSpeedKmh = 0) {
    if (route && state.routeActivityOverrides && state.routeActivityOverrides[route.id]) {
      return state.routeActivityOverrides[route.id];
    }
    if (ex && (ex.activity === 'bici' || ex.activity === 'correr' || ex.activity === 'senderismo')) {
      return ex.activity;
    }
    if (route && (route.activity === 'bici' || route.activity === 'correr' || route.activity === 'senderismo')) {
      return route.activity;
    }
    return detectActivitySport(route ? route.activity : '', avgSpeedKmh, `${(ex && ex.name) || ''} ${(route && route.name) || ''}`);
  }

  function collectPerformedActivities() {
    const items = [];
    const allRoutes = getAllRoutes();
    const SA = window.SportsAnalytics;

    // 1. All followed/imported executions attached to any route
    allRoutes.forEach((route) => {
      if (route.isChronology) return;
      const routeHay = getRouteSearchHaystack(route);
      const execs = Array.isArray(state.routeExecutionsByRoute[route.id]) ? state.routeExecutionsByRoute[route.id] : [];
      execs.forEach((ex) => {
        const track = Array.isArray(ex.track) ? ex.track : [];
        if (track.length < 2) return;
        const dateMs = extractActivityDateMs(track, ex.date);
        if (!dateMs) return;
        const sport = resolveActivitySport(route, ex, 0);
        const m = SA ? SA.analyzeExecutionMetrics(ex, sport, 500, 0, state.userProfile) : null;
        if (!m) return;
        const exPoisTxt = (ex.pois || []).map((p) => `${p.name || ''} ${p.description || ''}`).join(' | ');
        const exCmtsTxt = (ex.comments || []).map((c) => `${c.author || ''} ${c.text || ''}`).join(' | ');
        items.push({
          uid: `exec:${route.id}:${ex.id}`,
          kind: 'exec',
          routeId: route.id,
          execId: ex.id,
          id: ex.id,
          name: ex.name || route.name,
          parentName: route.name,
          zone: route.zone || `${track[0].lat.toFixed(2)}, ${track[0].lon.toFixed(2)}`,
          placeInfo: ex.placeInfo || route.placeInfo || '',
          mapThumb: ex.mapThumb || route.mapThumb || '',
          dateMs,
          date: new Date(dateMs).toISOString(),
          activity: sport,
          poisCount: Array.isArray(ex.pois) ? ex.pois.length : 0,
          commentsCount: Array.isArray(ex.comments) ? ex.comments.length : 0,
          searchHaystack: `${normSearchText(ex.name)} | ${normSearchText(exPoisTxt)} | ${normSearchText(exCmtsTxt)} | ${routeHay}`,
          track,
          health: ex.health || null,
          stats: ex.stats || null,
          metrics: m
        });
      });

      // 2. Standalone user/imported/recorded routes that have GPS + real date/timestamps
      const hasTrackTs = Boolean(route.analyzed && route.analyzed.stats && route.analyzed.stats.hasTimestamps);
      const isDatedUserRoute = Boolean(route.isUserRoute && (hasTrackTs || route.createdAt || route.recordedAt));
      if (isDatedUserRoute && Array.isArray(route.track) && route.track.length >= 2) {
        const dateMs = extractActivityDateMs(route.track, route.recordedAt || route.createdAt);
        if (dateMs) {
          const synthExec = {
            id: route.id,
            name: route.name,
            date: new Date(dateMs).toISOString(),
            track: route.track,
            health: route.health || null,
            zone: route.zone
          };
          const sport = resolveActivitySport(route, null, 0);
          const m = SA ? SA.analyzeExecutionMetrics(synthExec, sport, 500, 0, state.userProfile) : null;
          if (m) {
            items.push({
              uid: `route:${route.id}`,
              kind: 'route',
              routeId: route.id,
              execId: null,
              id: route.id,
              name: route.name,
              parentName: route.zone || 'Ruta propia',
              zone: route.zone || `${route.track[0].lat.toFixed(2)}, ${route.track[0].lon.toFixed(2)}`,
              placeInfo: route.placeInfo || '',
              mapThumb: route.mapThumb || '',
              dateMs,
              date: new Date(dateMs).toISOString(),
              activity: sport,
              searchHaystack: routeHay,
              track: route.track,
              health: route.health || null,
              stats: null,
              metrics: m
            });
          }
        }
      }
    });

    items.sort((a, b) => b.dateMs - a.dateMs);
    return items;
  }

  function computeActivityProgressBuckets(items, period = 'weeks') {
    // Anchor at the latest activity date if it's in the future relative to clock, else today
    const nowMs = Date.now();
    const maxItemMs = items.length ? Math.max(...items.map((x) => x.dateMs)) : nowMs;
    const anchorDate = new Date(Math.max(nowMs, maxItemMs));
    anchorDate.setHours(23, 59, 59, 999);

    const buckets = [];
    const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

    for (let i = 9; i >= 0; i--) {
      let startMs;
      let endMs;
      let label;

      if (period === 'days') {
        const d = new Date(anchorDate);
        d.setDate(d.getDate() - i);
        const s = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
        const e = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
        startMs = s.getTime();
        endMs = e.getTime();
        label = `${d.getDate()}/${d.getMonth() + 1}`;
      } else if (period === 'months') {
        const d = new Date(anchorDate.getFullYear(), anchorDate.getMonth() - i, 1, 0, 0, 0, 0);
        const e = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
        startMs = d.getTime();
        endMs = e.getTime();
        label = monthNames[d.getMonth()];
      } else {
        // 10 rolling weeks (7-day windows)
        const e = new Date(anchorDate);
        e.setDate(e.getDate() - i * 7);
        const s = new Date(e);
        s.setDate(s.getDate() - 6);
        s.setHours(0, 0, 0, 0);
        startMs = s.getTime();
        endMs = e.getTime();
        label = `S-${i === 0 ? 'act' : i}`;
      }

      const inBucket = items.filter((it) => it.dateMs >= startMs && it.dateMs <= endMs);
      const km = inBucket.reduce((acc, it) => acc + (it.metrics.totalDistKm || 0), 0);
      const min = inBucket.reduce((acc, it) => acc + (it.metrics.totalSec || 0) / 60, 0);
      const kcal = inBucket.reduce((acc, it) => acc + (it.metrics.calories || 0), 0);
      const trimp = inBucket.reduce((acc, it) => acc + (it.metrics.trimp || 0), 0);
      const ascent = inBucket.reduce((acc, it) => acc + (it.metrics.ascentM || 0), 0);

      buckets.push({
        label,
        count: inBucket.length,
        km: Number(km.toFixed(1)),
        min: Math.round(min),
        kcal: Math.round(kcal),
        trimp: Math.round(trimp),
        ascent: Math.round(ascent)
      });
    }
    return buckets;
  }

  function renderActivitiesTab() {
    const SA = window.SportsAnalytics;
    const ui = state.activitiesUi;
    const allItems = collectPerformedActivities();

    // Filter activities
    const qRaw = (ui.search || '').trim();
    const filtered = allItems.filter((it) => {
      if (ui.type !== 'all' && it.activity !== ui.type) return false;
      const mins = (it.metrics.totalSec || 0) / 60;
      if (ui.dur === 'lt30' && !(mins < 30)) return false;
      if (ui.dur === '30to60' && !(mins >= 30 && mins <= 60)) return false;
      if (ui.dur === '60to120' && !(mins > 60 && mins <= 120)) return false;
      if (ui.dur === 'gt120' && !(mins > 120)) return false;
      if (ui.hrOnly && !it.metrics.avgHr) return false;
      if (qRaw && !matchesTextSearch(it.searchHaystack || normSearchText(`${it.name} ${it.parentName} ${it.zone}`), qRaw)) return false;
      return true;
    });

    // Sort activities
    const sortKey = ui.sort || 'date_desc';
    if ($('actSortSelect') && $('actSortSelect').value !== sortKey) {
      $('actSortSelect').value = sortKey;
    }
    filtered.sort((a, b) => {
      const ma = a.metrics || {};
      const mb = b.metrics || {};
      switch (sortKey) {
        case 'date_asc':
          return (a.dateMs || 0) - (b.dateMs || 0);
        case 'km_desc':
          return (mb.totalDistKm || 0) - (ma.totalDistKm || 0);
        case 'km_asc':
          return (ma.totalDistKm || 0) - (mb.totalDistKm || 0);
        case 'time_desc':
          return (mb.totalSec || 0) - (ma.totalSec || 0);
        case 'time_asc':
          return (ma.totalSec || 0) - (mb.totalSec || 0);
        case 'kcal_desc':
          return (mb.calories || 0) - (ma.calories || 0);
        case 'kcal_asc':
          return (ma.calories || 0) - (mb.calories || 0);
        case 'ascent_desc':
          return (mb.ascentM || 0) - (ma.ascentM || 0);
        case 'ascent_asc':
          return (ma.ascentM || 0) - (mb.ascentM || 0);
        case 'speed_desc':
          return (mb.avgSpeedKmh || 0) - (ma.avgSpeedKmh || 0);
        case 'speed_asc':
          return (ma.avgSpeedKmh || 0) - (mb.avgSpeedKmh || 0);
        case 'trimp_desc':
          return (mb.trimp || 0) - (ma.trimp || 0);
        case 'trimp_asc':
          return (ma.trimp || 0) - (mb.trimp || 0);
        case 'hr_desc':
          return (mb.avgHr || 0) - (ma.avgHr || 0);
        case 'hr_asc':
          return (ma.avgHr || 0) - (mb.avgHr || 0);
        case 'name_asc':
          return String(a.name || '').localeCompare(String(b.name || ''), 'es');
        case 'name_desc':
          return String(b.name || '').localeCompare(String(a.name || ''), 'es');
        case 'date_desc':
        default:
          return (b.dateMs || 0) - (a.dateMs || 0);
      }
    });

    // Clean up stale selected IDs
    const validUids = new Set(allItems.map((x) => x.uid));
    ui.selectedIds.forEach((uid) => {
      if (!validUids.has(uid)) ui.selectedIds.delete(uid);
    });

    // Sync period & metric pills
    document.querySelectorAll('[data-act-period]').forEach((b) => {
      b.classList.toggle('active', b.dataset.actPeriod === ui.period);
    });
    document.querySelectorAll('[data-act-metric]').forEach((b) => {
      b.classList.toggle('active', b.dataset.actMetric === ui.metric);
    });

    // 10-period summary buckets & KPIs
    const buckets = computeActivityProgressBuckets(filtered, ui.period);
    const totKm = buckets.reduce((a, b) => a + b.km, 0);
    const totCount = buckets.reduce((a, b) => a + b.count, 0);
    const totMin = buckets.reduce((a, b) => a + b.min, 0);
    const totKcal = buckets.reduce((a, b) => a + b.kcal, 0);
    const totTrimp = buckets.reduce((a, b) => a + b.trimp, 0);
    const avgDurMin = totCount > 0 ? Math.round(totMin / totCount) : 0;

    // Trend comparing recent 5 buckets vs previous 5 buckets
    const mKey = ui.metric === 'time' ? 'min' : ui.metric;
    const prev5 = buckets.slice(0, 5).reduce((a, b) => a + (b[mKey] || 0), 0);
    const next5 = buckets.slice(5).reduce((a, b) => a + (b[mKey] || 0), 0);
    let trendStr = '—';
    let trendCls = '';
    if (prev5 > 0) {
      const pct = Math.round(((next5 - prev5) / prev5) * 100);
      trendStr = `${pct >= 0 ? '↗ +' : '↘ '}${pct}%`;
      trendCls = pct >= 0 ? 'delta-pos' : 'delta-neg';
    } else if (next5 > 0) {
      trendStr = '↗ Nuevo';
      trendCls = 'delta-pos';
    }

    const kpisEl = $('actSummaryKpis');
    if (kpisEl) {
      kpisEl.innerHTML = `
        <div class="act-kpi-mini" data-help="Kilómetros totales acumulados en los últimos 10 tramos.">
          <div class="act-kpi-mini-val mono">${totKm.toFixed(1)}</div>
          <div class="act-kpi-mini-lbl">km (${totCount})</div>
        </div>
        <div class="act-kpi-mini" data-help="Duración media por actividad en este periodo.">
          <div class="act-kpi-mini-val mono">${avgDurMin}m</div>
          <div class="act-kpi-mini-lbl">Dur. med</div>
        </div>
        <div class="act-kpi-mini" data-help="Gasto calórico estimado según tu peso, edad, género y pulsaciones.">
          <div class="act-kpi-mini-val mono">${totKcal}</div>
          <div class="act-kpi-mini-lbl">Kcal</div>
        </div>
        <div class="act-kpi-mini" data-help="Tendencia de los últimos 5 tramos frente a los 5 anteriores (TRIMP total: ${totTrimp}).">
          <div class="act-kpi-mini-val mono ${trendCls}">${trendStr}</div>
          <div class="act-kpi-mini-lbl">Tendencia</div>
        </div>`;
    }

    if (SA && SA.drawActivityProgressChart) {
      requestAnimationFrame(() => {
        SA.drawActivityProgressChart($('actProgressChart'), buckets, ui.metric);
      });
    }

    // PMC Fitness / Fatigue / ACWR + Personal Records (PRs)
    if (SA && SA.computeTrainingLoadPMC) {
      const pmc = SA.computeTrainingLoadPMC(allItems);
      const pmcEl = $('actFitnessPmcBar');
      if (pmcEl) {
        pmcEl.innerHTML = `
          <div class="pmc-pill" data-help="Forma crónica (CTL): media exponencial de carga TRIMP en los últimos 42 días.">
            <div class="pmc-pill-val mono">${pmc.ctl.toFixed(1)}</div>
            <div class="pmc-pill-lbl">CTL</div>
          </div>
          <div class="pmc-pill" data-help="Fatiga aguda (ATL): media exponencial de carga TRIMP en los últimos 7 días.">
            <div class="pmc-pill-val mono">${pmc.atl.toFixed(1)}</div>
            <div class="pmc-pill-lbl">ATL</div>
          </div>
          <div class="pmc-pill" data-help="Equilibrio / Frescura (TSB = CTL − ATL). Positivo = fresco; negativo = acumulando fatiga.">
            <div class="pmc-pill-val mono ${pmc.tsb >= 0 ? 'delta-pos' : 'delta-neg'}">${pmc.tsb > 0 ? '+' : ''}${pmc.tsb.toFixed(1)}</div>
            <div class="pmc-pill-lbl">TSB</div>
          </div>
          <div class="pmc-pill" data-help="Ratio carga Aguda/Crónica (ACWR = ATL / CTL). Zona dulce: 0.80–1.30; > 1.50 riesgo de sobrecarga.">
            <div class="pmc-pill-val mono">${pmc.acwr.toFixed(2)}</div>
            <div class="pmc-pill-lbl">ACWR</div>
          </div>
          <span class="pmc-status ${pmc.statusClass}" data-help="Estado de carga deportiva calculado con ACWR (Aguda/Crónica).">${pmc.statusLabel}</span>`;
      }
      const prsEl = $('actPrsGrid');
      const prsBox = $('actPrsBox');
      if (prsEl && prsBox) {
        const prCards = [];
        if (pmc.prs.maxDist) {
          prCards.push(`<div class="act-pr-item"><div class="act-pr-lbl">📏 Distancia</div><div class="act-pr-val mono">${pmc.prs.maxDist.val.toFixed(1)} km</div><div class="act-pr-name">${escapeHtml(pmc.prs.maxDist.name)}</div></div>`);
        }
        if (pmc.prs.maxAscent) {
          prCards.push(`<div class="act-pr-item"><div class="act-pr-lbl">↗ Desnivel +</div><div class="act-pr-val mono">+${pmc.prs.maxAscent.val} m</div><div class="act-pr-name">${escapeHtml(pmc.prs.maxAscent.name)}</div></div>`);
        }
        if (pmc.prs.maxSpeed) {
          prCards.push(`<div class="act-pr-item"><div class="act-pr-lbl">⚡ Vel. media</div><div class="act-pr-val mono">${pmc.prs.maxSpeed.val} km/h</div><div class="act-pr-name">${escapeHtml(pmc.prs.maxSpeed.name)}</div></div>`);
        }
        if (pmc.prs.maxTrimp) {
          prCards.push(`<div class="act-pr-item"><div class="act-pr-lbl">🔥 Carga TRIMP</div><div class="act-pr-val mono">${pmc.prs.maxTrimp.val}</div><div class="act-pr-name">${escapeHtml(pmc.prs.maxTrimp.name)}</div></div>`);
        }
        if (pmc.prs.bestVo2) {
          prCards.push(`<div class="act-pr-item"><div class="act-pr-lbl">🫁 VO₂max est.</div><div class="act-pr-val mono">${pmc.prs.bestVo2.val}</div><div class="act-pr-name">${escapeHtml(pmc.prs.bestVo2.name)}</div></div>`);
        }
        prsBox.style.display = prCards.length ? '' : 'none';
        prsEl.innerHTML = prCards.join('');
      }
    }

    // Count label & Excel button state
    if ($('actCountLabel')) {
      $('actCountLabel').textContent = `${filtered.length} ${filtered.length === 1 ? 'actividad' : 'actividades'}`;
    }
    if ($('btnExportActivitiesExcel')) {
      $('btnExportActivitiesExcel').disabled = filtered.length === 0;
    }

    // Compare bar
    const cmpBar = $('actCompareBar');
    const cmpLbl = $('actCompareLabel');
    if (cmpBar && cmpLbl) {
      const nSel = ui.selectedIds.size;
      cmpBar.style.display = nSel > 0 ? 'flex' : 'none';
      cmpLbl.textContent = `${nSel} sel.`;
      if ($('btnCompareSelectedActs')) $('btnCompareSelectedActs').disabled = nSel < 2;
      if ($('btnExportCompareExcel')) $('btnExportCompareExcel').disabled = nSel < 1;
    }

    // Vertical sports list
    const listEl = $('activitiesList');
    if (!listEl) return;
    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="panel-card" style="text-align:center;color:var(--ink-muted);font-size:12px" data-help="Graba una salida con ● arriba o importa un GPX/TCX desde Ruta para poblar tu historial deportivo.">
          Sin actividades con GPS y fecha.
        </div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((it) => {
        const m = it.metrics;
        const actMeta = getActivityMeta(it.activity);
        const checked = ui.selectedIds.has(it.uid);
        const dtStr = new Date(it.dateMs).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: '2-digit' });
        return `
          <article class="act-card ${checked ? 'is-selected' : ''}" data-act-uid="${escapeAttr(it.uid)}" style="cursor:pointer">
            <div class="act-card-head">
              <div style="display:flex;align-items:flex-start;gap:6px;min-width:0;flex:1">
                <input type="checkbox" data-act-chk="${escapeAttr(it.uid)}" ${checked ? 'checked' : ''} style="margin-top:2px;cursor:pointer" />
                <span class="act-card-title"><span class="act-mini-icon" title="${escapeAttr(actMeta.label)}" data-help="Modalidad: ${escapeAttr(actMeta.label)}">${actMeta.icon}</span>${escapeHtml(it.name)}</span>
              </div>
              <span class="mono" style="font-size:10px;color:var(--ink-muted);flex-shrink:0">${escapeHtml(dtStr)}</span>
            </div>
            <div class="route-card-body-row">
              <div class="route-card-info-col">
                <div class="act-card-meta">
                  <span class="route-act-pill act-${actMeta.key}" data-help="Modalidad: ${escapeAttr(actMeta.label)}">${actMeta.full}</span>
                  ${it.kind === 'exec' ? `<span class="route-tracks-pill" style="background:rgba(8,145,178,0.16);color:#0891b2" title="Recorrido de «${escapeAttr(it.parentName || '')}»">🏃 Recorrido</span>` : ''}
                  <span>📍 ${escapeHtml(it.zone)}</span>
                  ${it.poisCount ? `<span class="mono" style="color:var(--ink-muted)">📍 ${it.poisCount}</span>` : ''}
                  ${it.commentsCount ? `<span class="mono" style="color:var(--ink-muted)">💬 ${it.commentsCount}</span>` : ''}
                  ${m.trimp ? `<span class="route-tracks-pill mono" data-help="Carga de entrenamiento Banister TRIMP.">⚡ ${m.trimp}</span>` : ''}
                  ${m.wPerKg ? `<span class="mono" style="color:#a78bfa;font-weight:700" data-help="Potencia mecánica estimada (${m.avgPowerW} W · ${m.wPerKg} W/kg).">${m.wPerKg} W/kg</span>` : ''}
                  ${m.estVo2Max ? `<span class="mono" style="color:#34d399;font-weight:700" data-help="VO₂max estimado (ml/kg/min).">VO₂ ${m.estVo2Max}</span>` : ''}
                  ${m.avgHr ? `<span class="mono" style="color:#fb7185;font-weight:700">❤️ ${m.avgHr}/${m.maxHr || m.avgHr}</span>` : ''}
                </div>
                ${it.placeInfo && it.placeInfo !== it.zone ? `<div class="route-card-place">📍 ${escapeHtml(it.placeInfo)}</div>` : ''}
                <div class="act-card-stats">
                  <div class="act-stat-box">
                    <div class="act-stat-val mono">${m.totalDistKm.toFixed(1)} km</div>
                    <div class="act-stat-lbl">Dist.</div>
                  </div>
                  <div class="act-stat-box">
                    <div class="act-stat-val mono">${SA.fmtDur(m.totalSec)}</div>
                    <div class="act-stat-lbl">Tiempo</div>
                  </div>
                  <div class="act-stat-box">
                    <div class="act-stat-val mono">${m.avgSpeedKmh} km/h</div>
                    <div class="act-stat-lbl">Vel. med</div>
                  </div>
                  <div class="act-stat-box">
                    <div class="act-stat-val mono">${m.calories ? `${m.calories}` : `+${m.ascentM}m`}</div>
                    <div class="act-stat-lbl">${m.calories ? 'Kcal' : 'Subida'}</div>
                  </div>
                </div>
              </div>
              ${it.mapThumb ? `<div class="route-card-thumb-col"><img class="route-card-map-thumb" src="${escapeAttr(it.mapThumb)}" loading="lazy" alt="Mapa de pendiente" /></div>` : ''}
            </div>
            <div class="act-card-foot">
              <span class="mono" style="color:var(--ink-muted)">+${m.ascentM}m${m.vamMh ? ` · VAM ${m.vamMh}` : ''}${m.pctMaxHr ? ` · ${m.pctMaxHr}%` : ''}</span>
              <div style="display:flex;gap:4px">
                <button type="button" class="btn btn-secondary btn-sm route-card-foot-btn" data-act-view="${escapeAttr(it.uid)}" data-help="Mostrar este recorrido en el mapa.">🗺 Ver</button>
                <button type="button" class="btn btn-primary btn-sm route-card-foot-btn" data-act-stats="${escapeAttr(it.uid)}" data-help="Abrir ficha de estadísticas completa.">📋 Ficha</button>
              </div>
            </div>
          </article>`;
      })
      .join('');

    listEl.querySelectorAll('article.act-card[data-act-uid]').forEach((card) => {
      card.addEventListener('click', (ev) => {
        if (ev.target.closest('input, button, a')) return;
        const it = filtered.find((x) => x.uid === card.dataset.actUid);
        if (!it) return;
        if (it.execId) {
          selectRoute(it.routeId, false);
          viewRouteExecution(it.routeId, it.execId, { fitMap: true, switchToHr: false });
          switchTab('detail', true);
        } else {
          state.activeExecutionId = null;
          if (executionLayerGroup) executionLayerGroup.clearLayers();
          selectRoute(it.routeId, true);
          switchTab('detail', true);
        }
      });
    });

    listEl.querySelectorAll('input[data-act-chk]').forEach((chk) => {
      chk.addEventListener('click', (ev) => ev.stopPropagation());
      chk.addEventListener('change', () => {
        const uid = chk.dataset.actChk;
        if (chk.checked) ui.selectedIds.add(uid);
        else ui.selectedIds.delete(uid);
        renderActivitiesTab();
      });
    });

    listEl.querySelectorAll('button[data-act-stats]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const it = filtered.find((x) => x.uid === btn.dataset.actStats);
        if (it) openRouteStatsModal(it.routeId, it.execId || null);
      });
    });

    listEl.querySelectorAll('button[data-act-view]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const it = filtered.find((x) => x.uid === btn.dataset.actView);
        if (!it) return;
        if (it.execId) {
          selectRoute(it.routeId, false);
          viewRouteExecution(it.routeId, it.execId, { fitMap: true, switchToHr: false });
        } else {
          state.activeExecutionId = null;
          if (executionLayerGroup) executionLayerGroup.clearLayers();
          selectRoute(it.routeId, true);
        }
        if (window.innerWidth <= 920) closeSidebarPanel();
      });
    });
  }

  async function exportActivitiesToExcel(onlySelected = false) {
    if (!window.ExcelExporter || !window.ExcelExporter.generateSportsAnalysisXlsx) {
      toast('Módulo Excel no disponible.', 2500);
      return;
    }
    const SA = window.SportsAnalytics;
    const ui = state.activitiesUi;
    const allItems = collectPerformedActivities();
    const qRaw = (ui.search || '').trim();
    const filtered = allItems.filter((it) => {
      if (ui.type !== 'all' && it.activity !== ui.type) return false;
      const mins = (it.metrics.totalSec || 0) / 60;
      if (ui.dur === 'lt30' && !(mins < 30)) return false;
      if (ui.dur === '30to60' && !(mins >= 30 && mins <= 60)) return false;
      if (ui.dur === '60to120' && !(mins > 60 && mins <= 120)) return false;
      if (ui.dur === 'gt120' && !(mins > 120)) return false;
      if (ui.hrOnly && !it.metrics.avgHr) return false;
      if (qRaw && !matchesTextSearch(it.searchHaystack || normSearchText(`${it.name} ${it.parentName} ${it.zone}`), qRaw)) return false;
      return true;
    });

    const target = onlySelected
      ? allItems.filter((x) => ui.selectedIds.has(x.uid))
      : filtered;

    if (!target.length) {
      toast('No hay actividades para exportar a Excel.', 2500);
      return;
    }

    try {
      const periodNames = { days: 'Días', weeks: 'Semanas', months: 'Meses' };
      const buckets = computeActivityProgressBuckets(target, ui.period);
      const pmc = SA && SA.computeTrainingLoadPMC ? SA.computeTrainingLoadPMC(onlySelected ? target : allItems) : null;
      const blob = await window.ExcelExporter.generateSportsAnalysisXlsx({
        title: onlySelected ? 'Análisis Comparativo de Actividades · geoData' : 'Análisis Deportivo Completo · geoData',
        activities: target,
        buckets,
        periodLabel: periodNames[ui.period] || 'Semanas',
        userProfile: state.userProfile,
        pmc
      });
      const stamp = new Date().toISOString().slice(0, 10);
      const suffix = onlySelected ? 'seleccion' : 'actividades';
      triggerBlobDownload(blob, `geoData_analisis_${suffix}_${stamp}.xlsx`);
      toast(`📥 Excel generado (${target.length} actividades con fórmulas).`, 3000);
    } catch (err) {
      console.error('Excel export error:', err);
      toast(`Error generando Excel: ${err.message || err}`, 3200);
    }
  }

  async function exportAnalyticsModalToExcel() {
    if (!window.ExcelExporter || !window.ExcelExporter.generateSportsAnalysisXlsx) {
      toast('Módulo Excel no disponible.', 2500);
      return;
    }
    const sessions = analyticsState.sessions || [];
    if (!sessions.length) {
      toast('No hay sesiones en el análisis actual.', 2500);
      return;
    }
    try {
      const items = sessions.map((s) => ({
        uid: s.id,
        name: s.name,
        activity: s.activity || 'senderismo',
        zone: s.zone || '',
        dateMs: s.date ? Date.parse(s.date) || Date.now() : Date.now(),
        metrics: s
      }));
      const SA = window.SportsAnalytics;
      const pmc = SA && SA.computeTrainingLoadPMC ? SA.computeTrainingLoadPMC(items) : null;
      const buckets = computeActivityProgressBuckets(items, state.activitiesUi.period || 'weeks');
      const modalTitle = ($('analyticsModalTitle') && $('analyticsModalTitle').textContent.trim()) || 'Análisis Deportivo geoData';
      const blob = await window.ExcelExporter.generateSportsAnalysisXlsx({
        title: modalTitle,
        activities: items,
        buckets,
        periodLabel: 'Semanas',
        userProfile: state.userProfile,
        pmc
      });
      const stamp = new Date().toISOString().slice(0, 10);
      triggerBlobDownload(blob, `geoData_analisis_sesiones_${stamp}.xlsx`);
      toast(`📥 Excel descargado (${sessions.length} sesiones con fórmulas y tramos).`, 3000);
    } catch (err) {
      console.error('Analytics Excel export error:', err);
      toast(`Error generando Excel: ${err.message || err}`, 3200);
    }
  }

  /* ========================================================================
     Biometric User Profile Controller (Ajustes)
     ======================================================================== */
  function syncUserProfileUI() {
    const p = state.userProfile || { name: '', weightKg: 85, age: 57, gender: 'M', heightCm: 175, restHr: 60 };
    if ($('userNameInput')) $('userNameInput').value = String(p.name || '');
    if ($('userWeightInput')) $('userWeightInput').value = String(p.weightKg);
    if ($('userAgeInput')) $('userAgeInput').value = String(p.age);
    if ($('userGenderSelect')) $('userGenderSelect').value = p.gender || 'M';
    if ($('userHeightInput')) $('userHeightInput').value = String(p.heightCm);
    if ($('userRestHrInput')) $('userRestHrInput').value = String(p.restHr || 60);
    if ($('profileComputedBadge') && window.HealthEngine && window.HealthEngine.computeProfileSummary) {
      const sum = window.HealthEngine.computeProfileSummary(p);
      $('profileComputedBadge').textContent = `FCmáx ${sum.maxHr} · IMC ${sum.bmi}`;
    }
  }

  function updateProfileBadgeOnly() {
    if ($('profileComputedBadge') && window.HealthEngine && window.HealthEngine.computeProfileSummary) {
      const sum = window.HealthEngine.computeProfileSummary(state.userProfile);
      $('profileComputedBadge').textContent = `FCmáx ${sum.maxHr} · IMC ${sum.bmi}`;
    }
  }

  function updateUserProfileFromInputs(commit = false) {
    const cur = state.userProfile || { name: '', weightKg: 85, age: 57, gender: 'M', heightCm: 175, restHr: 60 };
    const rawName = $('userNameInput') ? String($('userNameInput').value || '').slice(0, 40) : (cur.name || '');
    const rawW = $('userWeightInput')?.value;
    const rawA = $('userAgeInput')?.value;
    const rawG = $('userGenderSelect')?.value;
    const rawH = $('userHeightInput')?.value;
    const rawR = $('userRestHrInput')?.value;

    const parsedW = parseFloat(rawW);
    const parsedA = parseInt(rawA, 10);
    const parsedH = parseInt(rawH, 10);
    const parsedR = parseInt(rawR, 10);

    if (commit) {
      state.userProfile = {
        name: rawName.trim(),
        weightKg: Number.isFinite(parsedW) ? Math.max(30, Math.min(220, parsedW)) : cur.weightKg,
        age: Number.isFinite(parsedA) ? Math.max(12, Math.min(95, parsedA)) : cur.age,
        gender: rawG === 'F' || rawG === 'O' ? rawG : 'M',
        heightCm: Number.isFinite(parsedH) ? Math.max(120, Math.min(230, parsedH)) : cur.heightCm,
        restHr: Number.isFinite(parsedR) ? Math.max(38, Math.min(110, parsedR)) : cur.restHr
      };
      savePersistedState();
      syncUserProfileUI();
      if (state.activeTab === 'activities') renderActivitiesTab();
    } else {
      state.userProfile.name = rawName.trim();
      // Live keystroke: only update valid in-range numbers without rewriting input.value!
      let changed = false;
      if (Number.isFinite(parsedW) && parsedW >= 30 && parsedW <= 220) {
        state.userProfile.weightKg = parsedW;
        changed = true;
      }
      if (Number.isFinite(parsedA) && parsedA >= 12 && parsedA <= 95) {
        state.userProfile.age = parsedA;
        changed = true;
      }
      if (rawG === 'M' || rawG === 'F' || rawG === 'O') {
        state.userProfile.gender = rawG;
        changed = true;
      }
      if (Number.isFinite(parsedH) && parsedH >= 120 && parsedH <= 230) {
        state.userProfile.heightCm = parsedH;
        changed = true;
      }
      if (Number.isFinite(parsedR) && parsedR >= 38 && parsedR <= 110) {
        state.userProfile.restHr = parsedR;
        changed = true;
      }
      if (changed) {
        savePersistedState();
        updateProfileBadgeOnly();
      }
    }
  }

  /* ========================================================================
     Global Long-Press Help Speech Bubble (Bocadillo explicativo)
     Hold ~420ms on any element with [data-help] or [title] -> appears above,
     disappears immediately when finger/pointer is released.
     ======================================================================== */
  function initLongPressHelpBubbles() {
    const bubble = $('helpPopoverBubble');
    if (!bubble) return;

    let holdTimer = null;
    let activeTarget = null;
    let startX = 0;
    let startY = 0;
    let bubbleShown = false;
    let suppressNextClickUntil = 0;

    const hideBubble = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      if (bubbleShown) {
        bubble.classList.remove('visible');
        bubble.setAttribute('aria-hidden', 'true');
        bubbleShown = false;
        suppressNextClickUntil = Date.now() + 320;
      }
      activeTarget = null;
    };

    const showBubbleFor = (el) => {
      const text = (el.getAttribute('data-help') || el.getAttribute('title') || '').trim();
      if (!text) return;
      bubble.textContent = text;
      bubble.classList.remove('is-below');
      bubble.style.left = '0px';
      bubble.style.top = '0px';
      bubble.classList.add('visible');
      bubble.setAttribute('aria-hidden', 'false');

      const rect = el.getBoundingClientRect();
      const bRect = bubble.getBoundingClientRect();
      const vw = window.innerWidth;
      let cx = rect.left + rect.width / 2;
      const halfW = bRect.width / 2;
      cx = Math.max(halfW + 10, Math.min(vw - halfW - 10, cx));

      let top = rect.top - bRect.height - 38;
      if (top < 8) {
        top = rect.bottom + 38;
        bubble.classList.add('is-below');
      }
      bubble.style.left = `${Math.round(cx)}px`;
      bubble.style.top = `${Math.round(top)}px`;
      bubbleShown = true;
    };

    document.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button && e.button !== 0) return;
        const rawEl = e.target;
        // Never intercept native typing/dropdown interaction directly on form fields
        if (rawEl && (rawEl.tagName === 'INPUT' || rawEl.tagName === 'SELECT' || rawEl.tagName === 'TEXTAREA')) {
          return;
        }
        const target = rawEl && rawEl.closest ? rawEl.closest('[data-help], [title]') : null;
        if (!target) return;
        const text = (target.getAttribute('data-help') || target.getAttribute('title') || '').trim();
        if (!text) return;
        activeTarget = target;
        startX = e.clientX;
        startY = e.clientY;
        if (holdTimer) clearTimeout(holdTimer);
        holdTimer = setTimeout(() => {
          if (activeTarget) showBubbleFor(activeTarget);
        }, 420);
      },
      { passive: true }
    );

    document.addEventListener(
      'pointermove',
      (e) => {
        if (!holdTimer && !bubbleShown) return;
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > 14) {
          hideBubble();
        }
      },
      { passive: true }
    );

    ['pointerup', 'pointercancel', 'scroll', 'blur'].forEach((evt) => {
      window.addEventListener(evt, hideBubble, { passive: true, capture: true });
    });

    // Prevent accidental button activation when releasing a long-press help bubble
    document.addEventListener(
      'click',
      (e) => {
        if (Date.now() < suppressNextClickUntil) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true
    );

    // Suppress mobile context menu & text selection on long-press of help-annotated controls
    document.addEventListener('contextmenu', (e) => {
      if (bubbleShown || (e.target && e.target.closest && e.target.closest('[data-help]'))) {
        e.preventDefault();
      }
    });
    document.addEventListener('selectstart', (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (bubbleShown || activeTarget || (e.target && e.target.closest && e.target.closest('[data-help]'))) {
        e.preventDefault();
      }
    });
  }

  async function importExecutionFileForRoute(route, file) {
    if (!route || !file) return;
    const lower = file.name.toLowerCase();
    try {
      const text = await file.text();
      let parsedTrack = [];
      let parsedHealth = null;
      let parsedPois = [];
      let sourceLabel = 'GPX importado';
      let execName = file.name.replace(/\.(gpx|tcx|xml)$/i, '');

      if ((lower.endsWith('.tcx') || text.includes('<TrainingCenterDatabase')) && window.HealthEngine) {
        const parsedTcx = window.HealthEngine.parseTCX(text, execName);
        const asRoute = window.HealthEngine.tcxToRoute(parsedTcx, file.name);
        parsedTrack = asRoute.track || [];
        parsedHealth = asRoute.health || parsedTcx.summary || null;
        sourceLabel = 'TCX (Mi Fitness / Wearable)';
        execName = parsedTcx.name || execName;
      } else {
        const asRoute = window.GPXEngine.parseGPX(text, execName);
        parsedTrack = asRoute.track || [];
        parsedHealth = asRoute.health || null;
        parsedPois = asRoute.pois || [];
        sourceLabel = parsedHealth && parsedHealth.avgHr ? 'GPX rico (con pulso)' : 'GPX importado';
        execName = asRoute.name || execName;
      }

      if (parsedTrack.length < 2) {
        throw new Error('El archivo no contiene suficientes puntos GPS.');
      }

      const execRecord = buildExecutionRecord({
        routeId: route.id,
        name: execName,
        source: sourceLabel,
        track: parsedTrack,
        pois: parsedPois,
        health: parsedHealth
      });

      if (!Array.isArray(state.routeExecutionsByRoute[route.id])) {
        state.routeExecutionsByRoute[route.id] = [];
      }
      state.routeExecutionsByRoute[route.id].unshift(execRecord);
      savePersistedState();
      ensureExecutionThumb(execRecord, route.id);

      const hrTxt = execRecord.stats.avgHr ? ` · ❤️ ${execRecord.stats.avgHr} lpm` : '';
      toast(`✓ Ejecución «${execRecord.name}» cargada (${execRecord.stats.distanceKm.toFixed(2)} km${hrTxt}).`);
      renderCategoryChips();
      renderRoutesList();
      viewRouteExecution(route.id, execRecord.id, { fitMap: true, switchToHr: Boolean(execRecord.stats.avgHr) });
    } catch (err) {
      toast('Error cargando GPX/TCX en la ruta: ' + err.message);
    }
  }

  function finalizeDeleteRouteExecution(routeId, execId) {
    const list = state.routeExecutionsByRoute[routeId] || [];
    state.routeExecutionsByRoute[routeId] = list.filter((x) => x.id !== execId);
    if (state.activeExecutionId === execId) {
      state.activeExecutionId = null;
      if (executionLayerGroup) executionLayerGroup.clearLayers();
    }
    savePersistedState();
    renderCategoryChips();
    renderRoutesList();
    if (state.activeTab === 'pois') renderPoisTab();
    const route = getRouteById(routeId);
    if (route) {
      if (!state.activeExecutionId) {
        renderTelemetryBar(route, null);
        chart.setData(route.analyzed, route.pois, null);
      }
      renderRouteDetail(route);
      syncTelemetryExecutionControls();
    }
    toast('Recorrido seguido eliminado.');
  }

  function deleteRouteExecution(routeId, execId) {
    const list = state.routeExecutionsByRoute[routeId] || [];
    const exec = list.find((x) => x.id === execId);
    if (!exec) return;
    const execPois = Array.isArray(exec.pois) ? exec.pois : [];
    if (execPois.length === 0) {
      if (!confirm('¿Eliminar este recorrido seguido del historial de la ruta?')) return;
      finalizeDeleteRouteExecution(routeId, execId);
      return;
    }

    const route = getRouteById(routeId);
    const cats = (window.SanlucarLibrary && window.SanlucarLibrary.POI_CATEGORIES) || {};
    let overlay = document.getElementById('deleteExecConfirmModal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'deleteExecConfirmModal';
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '9650';
      document.body.appendChild(overlay);
    }

    const savedSet = new Set();
    const renderExecModal = () => {
      overlay.innerHTML = `<div class="modal" style="max-width:430px;max-height:86vh;overflow-y:auto;padding:14px">
        <div class="modal-head" style="margin-bottom:6px">
          <h3 class="modal-title" style="font-size:14px;color:var(--accent-danger)">🗑 Eliminar recorrido</h3>
          <button type="button" class="btn btn-ghost btn-sm" id="delExecCancelX">✕</button>
        </div>
        <div style="font-size:12px;font-weight:700;margin-bottom:4px">${escapeHtml(exec.name || 'Recorrido')} (${execPois.length} punto${execPois.length === 1 ? '' : 's'})</div>
        <p style="font-size:11.5px;color:var(--ink-secondary);margin:0 0 8px">
          Al borrar el recorrido se borran sus puntos. Puedes guardar individualmente en Biblioteca los que quieras conservar o pasar todos antes de borrar:
        </p>
        <div style="max-height:190px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;margin-bottom:10px;padding:6px;border-radius:7px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle)">
          ${execPois
            .map((p, idx) => {
              const cat = cats[p.category] || { icon: '📍', label: 'POI' };
              const isSaved = savedSet.has(idx);
              return `<div style="display:flex;align-items:center;gap:6px;font-size:11px">
                ${p.photo ? `<img src="${escapeAttr(p.photo)}" style="width:28px;height:28px;object-fit:cover;border-radius:4px;flex-shrink:0"/>` : `<span style="width:28px;text-align:center;flex-shrink:0">${cat.icon}</span>`}
                <div style="min-width:0;flex:1">
                  <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(p.name || 'Punto')}</div>
                  <div style="font-size:10px;color:var(--ink-muted)">${escapeHtml(cat.label)}</div>
                </div>
                <button type="button" class="btn ${isSaved ? 'btn-secondary' : 'btn-primary'} btn-sm" data-exec-save-lib="${idx}" style="font-size:10px;padding:2px 6px" ${isSaved ? 'disabled' : ''}>${isSaved ? '✓ En Bib.' : '⭐ Bib.'}</button>
              </div>`;
            })
            .join('')}
        </div>
        <div style="display:flex;flex-direction:column;gap:6px">
          <button type="button" class="btn btn-primary btn-sm" id="delExecAllToLib">⭐ Pasar todos a Biblioteca y borrar</button>
          ${route ? `<button type="button" class="btn btn-ochre btn-sm" id="delExecAllToRoute">📌 Pasar todos a «${escapeHtml(route.name.slice(0, 24))}» y borrar</button>` : ''}
          <div style="display:flex;gap:6px">
            <button type="button" class="btn btn-secondary btn-sm" id="delExecCancelBtn" style="flex:1">Cancelar</button>
            <button type="button" class="btn btn-danger btn-sm" id="delExecOnlyBtn" style="flex:1;background:#dc2626;color:#fff">🗑 Borrar recorrido</button>
          </div>
        </div>
      </div>`;

      const closeModal = () => overlay.classList.remove('open');
      if ($('delExecCancelX')) $('delExecCancelX').onclick = closeModal;
      if ($('delExecCancelBtn')) $('delExecCancelBtn').onclick = closeModal;
      overlay.querySelectorAll('[data-exec-save-lib]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.execSaveLib);
          const p = execPois[i];
          if (!p || savedSet.has(i)) return;
          addPoiToLibrary({
            name: p.name || 'Punto recorrido',
            category: p.category || 'naturaleza',
            lat: p.lat,
            lon: p.lon,
            description: p.description || '',
            author: p.author || getDefaultAuthorName(),
            photo: p.photo || null,
            comments: Array.isArray(p.comments) ? p.comments : []
          });
          savedSet.add(i);
          toast(`⭐ «${p.name}» guardado en Biblioteca.`);
          renderExecModal();
        });
      });
      if ($('delExecAllToLib')) {
        $('delExecAllToLib').onclick = () => {
          execPois.forEach((p, idx) => {
            if (savedSet.has(idx)) return;
            addPoiToLibrary({
              name: p.name || 'Punto recorrido',
              category: p.category || 'naturaleza',
              lat: p.lat,
              lon: p.lon,
              description: p.description || '',
              author: p.author || getDefaultAuthorName(),
              photo: p.photo || null,
              comments: Array.isArray(p.comments) ? p.comments : []
            });
          });
          closeModal();
          finalizeDeleteRouteExecution(routeId, execId);
        };
      }
      if ($('delExecAllToRoute') && route) {
        $('delExecAllToRoute').onclick = () => {
          execPois.forEach((p) => {
            addPoiToRouteDirect(route, {
              name: p.name || 'Punto recorrido',
              category: p.category || 'naturaleza',
              lat: p.lat,
              lon: p.lon,
              description: p.description || '',
              author: p.author || getDefaultAuthorName(),
              photo: p.photo || null,
              comments: Array.isArray(p.comments) ? p.comments : []
            });
          });
          closeModal();
          finalizeDeleteRouteExecution(routeId, execId);
        };
      }
      if ($('delExecOnlyBtn')) {
        $('delExecOnlyBtn').onclick = () => {
          closeModal();
          finalizeDeleteRouteExecution(routeId, execId);
        };
      }
    };

    renderExecModal();
    overlay.classList.add('open');
  }

  /* ========================================================================
     Interactive Route Creator & Editor (Working Copy · Add / Slide / Cut / Reverse)
     ======================================================================== */

  function deepCloneEditorData(obj) {
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch {
      return obj;
    }
  }

  function computeNextCopyName(baseName, allowBareFirst = false) {
    const raw = String(baseName || 'Nueva ruta').trim() || 'Nueva ruta';
    const existing = new Set();
    (window.SanlucarLibrary.ROUTES || []).forEach((r) => existing.add(String(r.name || '').trim().toLowerCase()));
    (state.userRoutes || []).forEach((r) => existing.add(String(r.name || '').trim().toLowerCase()));

    if (allowBareFirst && !existing.has(raw.toLowerCase())) {
      return raw;
    }
    const stem = raw.replace(/_\d+$/, '').trim() || raw;
    let n = 1;
    while (existing.has(`${stem}_${n}`.toLowerCase())) {
      n += 1;
    }
    return `${stem}_${n}`;
  }

  function computeRouteCopiaName(baseName) {
    const raw = String(baseName || 'Ruta editada').trim() || 'Ruta editada';
    const existing = new Set();
    const overrides = state.routeNameOverrides || {};
    (window.SanlucarLibrary.ROUTES || []).forEach((r) => {
      const nm = overrides[r.id] ? overrides[r.id] : r.name;
      existing.add(String(nm || '').trim().toLowerCase());
    });
    (state.userRoutes || []).forEach((r) => existing.add(String(r.name || '').trim().toLowerCase()));

    const first = `${raw}_copia`;
    if (!existing.has(first.toLowerCase())) return first;
    let n = 2;
    while (existing.has(`${first}_${n}`.toLowerCase())) {
      n += 1;
    }
    return `${first}_${n}`;
  }

  function flattenEditorSegments() {
    const ed = state.editor;
    const flat = [];
    (ed.segments || []).forEach((seg) => {
      if (!Array.isArray(seg) || seg.length === 0) return;
      seg.forEach((p) => {
        if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lon))) return;
        const pt = {
          lat: Number(Number(p.lat).toFixed(6)),
          lon: Number(Number(p.lon).toFixed(6)),
          ele: Number((Number(p.ele) || 15).toFixed(1))
        };
        if (flat.length > 0) {
          const prev = flat[flat.length - 1];
          if (Math.abs(prev.lat - pt.lat) < 1e-7 && Math.abs(prev.lon - pt.lon) < 1e-7) return;
        }
        flat.push(pt);
      });
    });

    if (ed.circular && flat.length >= 3) {
      const first = flat[0];
      const last = flat[flat.length - 1];
      const gapM = window.GPXEngine.haversineMeters(first.lat, first.lon, last.lat, last.lon);
      if (gapM > 5) {
        flat.push({ ...first });
      }
    }
    return flat;
  }

  function getEditorWorkingRoute() {
    const ed = state.editor;
    const flat = flattenEditorSegments();
    const activity = ed.workingActivity || 'senderismo';
    let analyzed;
    if (flat.length >= 2) {
      analyzed = window.GPXEngine.analyzeTrack(flat, activity);
    } else {
      const pts = flat.map((p) => ({ ...p, distKm: 0, speedKmh: 0, gradePct: 0 }));
      analyzed = {
        points: pts,
        stats: {
          distanceKm: 0,
          ascentM: 0,
          descentM: 0,
          minEle: flat[0] ? flat[0].ele : 0,
          maxEle: flat[0] ? flat[0].ele : 0,
          avgSpeedKmh: 0,
          maxSpeedKmh: 0,
          durationMin: 0,
          hasHr: false
        }
      };
    }
    const displayName =
      ed.mode === 'create'
        ? 'Nueva ruta (en creación)'
        : `${ed.sourceName || 'Ruta'} (copia en edición)`;

    return {
      id: '__editor_working__',
      name: displayName,
      activity,
      difficulty: ed.workingDifficulty || 'Media',
      zone: ed.workingZone || 'Mis Rutas',
      circular: Boolean(ed.circular),
      description: ed.workingDescription || (ed.mode === 'create' ? 'Ruta en creación sobre el mapa.' : ''),
      tips: ed.workingTips || '',
      source: ed.mode === 'create' ? 'Creación en mapa' : 'Copia en edición',
      isUserRoute: true,
      track: flat,
      pois: ed.workingPois || [],
      comments: ed.workingComments || [],
      analyzed
    };
  }

  function pushEditorUndo() {
    const ed = state.editor;
    ed.undoStack.push({
      segments: deepCloneEditorData(ed.segments),
      circular: Boolean(ed.circular),
      workingPois: deepCloneEditorData(ed.workingPois),
      workingComments: deepCloneEditorData(ed.workingComments)
    });
    if (ed.undoStack.length > 40) ed.undoStack.shift();
    if ($('btnEdUndo')) $('btnEdUndo').disabled = ed.undoStack.length === 0;
  }

  function undoEditorAction() {
    const ed = state.editor;
    if (!ed.active || ed.undoStack.length === 0) return;
    const prev = ed.undoStack.pop();
    ed.segments = prev.segments || [];
    ed.circular = Boolean(prev.circular);
    ed.workingPois = prev.workingPois || [];
    ed.workingComments = prev.workingComments || [];
    ed.cutPickA = null;
    ed.cutPickB = null;
    ed.cutLongArc = false;
    renderEditorLayer();
    renderRouteDetail(getEditorWorkingRoute());
    toast('↩ Último cambio deshecho.');
  }

  function openEditChoiceModal(route) {
    if (!route) return;
    if (state.editor && state.editor.active) {
      toast('Ya hay una edición de ruta en curso.');
      return;
    }
    state.pendingEditChoiceRoute = route;
    if ($('editorChoiceRouteName')) $('editorChoiceRouteName').textContent = `«${route.name}»`;
    if ($('editorStartChoiceModal')) {
      $('editorStartChoiceModal').classList.add('open');
    } else {
      const asCopy = confirm(`¿Crear copia de «${route.name}» con "_copia" al final?\nAceptar = Crear copia (_copia) · Cancelar = Modificar original`);
      startRouteEditor('edit', route, { editChoice: asCopy ? 'copy' : 'original' });
    }
  }

  function startRouteEditor(mode, sourceRoute = null, options = {}) {
    if (state.follow.active) stopFollow();
    if (state.mapPickMode) setMapPickMode(null);
    hideMapRouteInfoCard();

    const ed = state.editor;
    ed.active = true;
    ed.mode = mode === 'edit' && sourceRoute ? 'edit' : 'create';
    ed.editChoice = options && options.editChoice === 'original' ? 'original' : 'copy';
    ed.sourceRouteId = ed.mode === 'edit' ? sourceRoute.id : null;
    ed.sourceIsBuiltIn = ed.mode === 'edit' ? !sourceRoute.isUserRoute : false;
    ed.sourceName = ed.mode === 'edit' ? sourceRoute.name : '';
    ed.cutPickA = null;
    ed.cutPickB = null;
    ed.cutLongArc = false;
    ed.undoStack = [];
    ed.isSliding = false;
    ed.activePointers.clear();

    if (ed.mode === 'edit' && sourceRoute) {
      const clonedTrack = deepCloneEditorData(sourceRoute.track || []).map((p) => ({
        lat: Number(p.lat),
        lon: Number(p.lon),
        ele: Number(p.ele) || 15
      }));
      let isCirc = Boolean(sourceRoute.circular);
      if (clonedTrack.length >= 4) {
        const endGapM = window.GPXEngine.haversineMeters(
          clonedTrack[0].lat,
          clonedTrack[0].lon,
          clonedTrack[clonedTrack.length - 1].lat,
          clonedTrack[clonedTrack.length - 1].lon
        );
        if (endGapM < 120) isCirc = true;
        if (isCirc && endGapM < 35) {
          clonedTrack.pop();
        }
      }
      ed.segments = clonedTrack.length > 0 ? [clonedTrack] : [];
      ed.circular = isCirc && clonedTrack.length >= 3;
      ed.workingPois = deepCloneEditorData(sourceRoute.pois || []);
      ed.workingComments = deepCloneEditorData(sourceRoute.comments || []);
      ed.workingActivity = sourceRoute.activity || 'senderismo';
      ed.workingDifficulty = sourceRoute.difficulty || 'Media';
      ed.workingDescription = sourceRoute.description || '';
      ed.workingTips = sourceRoute.tips || '';
      ed.workingZone = sourceRoute.zone || 'Mis Rutas';
    } else {
      ed.segments = [];
      ed.circular = false;
      ed.workingPois = [];
      ed.workingComments = [];
      ed.workingActivity = 'senderismo';
      ed.workingDifficulty = 'Media';
      ed.workingDescription = '';
      ed.workingTips = '';
      ed.workingZone = 'Mis Rutas';
    }

    // In 'edit' mode hide the original route being edited; in 'create' mode keep active & visualized routes + POIs visible so user can tap their POIs to add segments!
    if (ed.mode === 'edit') {
      if (routeLayerGroup) routeLayerGroup.clearLayers();
      if (poiLayerGroup) poiLayerGroup.clearLayers();
    }
    if (executionLayerGroup) executionLayerGroup.clearLayers();

    if ($('routeEditorToolbar')) $('routeEditorToolbar').style.display = 'flex';
    setTelemetryDrawerHiddenForEdit(true);

    // Default tool: 'add' when creating from scratch, 'delete' (select span) when editing an existing route
    const initialTool = ed.mode === 'edit' && ed.segments.length > 0 ? 'delete' : 'add';
    setEditorTool(initialTool);

    // Close sidebar drawer so user can work directly on the map
    closeSidebarPanel();

    if (ed.mode === 'edit' && ed.segments.length > 0 && ed.segments[0].length >= 2) {
      const bounds = L.latLngBounds(ed.segments[0].map((p) => [p.lat, p.lon]));
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 16 });
    }

    renderEditorLayer();
    renderRouteDetail(getEditorWorkingRoute());
    if (state.tourCandidates && state.tourCandidates.length > 0) renderTourCandidates();
  }

  function cancelRouteEditor(silent = false) {
    const ed = state.editor;
    if (!ed.active) return;
    if (!silent) {
      const hasChanges = ed.undoStack.length > 0 || (ed.mode === 'create' && ed.segments.length > 0);
      if (hasChanges && !confirm('¿Salir del modo edición sin guardar los cambios?')) return;
    }

    ed.active = false;
    ed.isSliding = false;
    ed.activePointers.clear();
    ed.cutPickA = null;
    ed.cutPickB = null;
    ed.cutLongArc = false;
    ed.undoStack = [];
    ed.isSliding = false;
    ed.slidePointerId = null;
    if (ed.activePointers) ed.activePointers.clear();
    if (map) {
      if (!map.dragging.enabled()) map.dragging.enable();
      if (map.getContainer()) map.getContainer().style.touchAction = '';
    }
    if (editorLayerGroup) editorLayerGroup.clearLayers();
    if ($('routeEditorToolbar')) $('routeEditorToolbar').style.display = 'none';
    setTelemetryDrawerHiddenForEdit(false);
    if ($('editorSaveModal')) $('editorSaveModal').classList.remove('open');
    if (state.tourCandidates && state.tourCandidates.length > 0) renderTourCandidates();

    if (!silent) {
      const active = getActiveRoute();
      if (active) {
        renderRouteOnMap(active, false);
        renderRouteDetail(active);
        renderTelemetryBar(active, null);
        chart.setData(active.analyzed, active.pois, null);
      } else {
        renderRouteDetail(null);
      }
      toast('Edición cancelada. La ruta original no ha sido modificada.');
    }
  }

  function setEditorTool(tool) {
    const ed = state.editor;
    if (!ed.active) return;
    ed.tool = tool;
    ed.isSliding = false;
    ed.slidePointerId = null;
    if (ed.activePointers) ed.activePointers.clear();
    if (tool !== 'delete') {
      ed.cutPickA = null;
      ed.cutPickB = null;
      ed.cutLongArc = false;
    }
    if (map) {
      const container = map.getContainer();
      if (tool === 'slide') {
        map.dragging.disable();
        if (container) container.style.touchAction = 'none';
      } else {
        map.dragging.enable();
        if (container) container.style.touchAction = '';
      }
    }
    if ($('btnEdAdd')) $('btnEdAdd').classList.toggle('active', tool === 'add');
    if ($('btnEdSlide')) $('btnEdSlide').classList.toggle('active', tool === 'slide');
    if ($('btnEdCutMode')) $('btnEdCutMode').classList.toggle('active', tool === 'delete');
    renderEditorLayer();
  }

  function findClosestEditorVertex(lat, lon, maxPx = 30) {
    if (!map) return null;
    const clickPt = map.latLngToContainerPoint([lat, lon]);
    let best = null;
    let bestDistPx = maxPx;
    (state.editor.segments || []).forEach((seg, segIdx) => {
      seg.forEach((p, ptIdx) => {
        const pt = map.latLngToContainerPoint([p.lat, p.lon]);
        const d = Math.hypot(pt.x - clickPt.x, pt.y - clickPt.y);
        if (d < bestDistPx) {
          bestDistPx = d;
          best = { segIdx, ptIdx, distPx: d };
        }
      });
    });
    return best;
  }

  function computeSelectedCutRange() {
    const ed = state.editor;
    if (!ed.cutPickA || !ed.cutPickB) return null;
    if (ed.cutPickA.segIdx !== ed.cutPickB.segIdx) return null;
    const seg = ed.segments[ed.cutPickA.segIdx];
    if (!seg || seg.length < 2) return null;
    const a = Math.min(ed.cutPickA.ptIdx, ed.cutPickB.ptIdx);
    const b = Math.max(ed.cutPickA.ptIdx, ed.cutPickB.ptIdx);
    if (a === b) return null;

    const isCirc = ed.circular && ed.segments.length === 1;
    let deleteWrap = false;
    if (isCirc) {
      const lenIn = b - a;
      const lenWrap = seg.length - lenIn;
      const shortIsInterior = lenIn <= lenWrap;
      deleteWrap = ed.cutLongArc ? shortIsInterior : !shortIsInterior;
    }
    return { segIdx: ed.cutPickA.segIdx, a, b, isCirc, deleteWrap };
  }

  function handleEditorPolylinePick(segIdx, ptIdx) {
    const ed = state.editor;
    if (!ed.active) return;
    if (ed.tool !== 'delete') {
      ed.tool = 'delete';
      if (map && !map.dragging.enabled()) map.dragging.enable();
      if ($('btnEdAdd')) $('btnEdAdd').classList.remove('active');
      if ($('btnEdSlide')) $('btnEdSlide').classList.remove('active');
      if ($('btnEdCutMode')) $('btnEdCutMode').classList.add('active');
    }

    if (!ed.cutPickA || ed.cutPickA.segIdx !== segIdx || (ed.cutPickA && ed.cutPickB)) {
      ed.cutPickA = { segIdx, ptIdx };
      ed.cutPickB = null;
      ed.cutLongArc = false;
      toast('Inicio de tramo marcado (A). Pulsa otro punto de la línea para marcar el final (B).', 2400);
    } else if (ptIdx === ed.cutPickA.ptIdx) {
      toast('Pulsa un punto distinto en la polilínea para marcar el final del tramo.', 2200);
      return;
    } else {
      ed.cutPickB = { segIdx, ptIdx };
      ed.cutLongArc = false;
      toast('Tramo seleccionado (A → B). Pulsa «🗑 Borrar» para eliminarlo.', 2600);
    }
    renderEditorLayer();
  }

  function handleEditorMapClick(lat, lon) {
    const ed = state.editor;
    if (!ed.active || state.mapPickMode) return;
    if (Date.now() < (ed.suppressMapClickUntil || 0)) return;

    if (ed.tool === 'delete') {
      const hit = findClosestEditorVertex(lat, lon, 34);
      if (hit) {
        handleEditorPolylinePick(hit.segIdx, hit.ptIdx);
      } else {
        toast('Pulsa directamente sobre la polilínea para marcar inicio y fin del tramo a borrar.', 2200);
      }
      return;
    }

    if (ed.tool === 'slide') return;

    // tool === 'add'
    if (ed.circular && ed.segments.length === 1) {
      const hit = findClosestEditorVertex(lat, lon, 28);
      if (hit) {
        handleEditorPolylinePick(hit.segIdx, hit.ptIdx);
      } else {
        toast('La ruta está cerrada (circular). Pulsa 2 puntos de la polilínea con ➖ Tramo para abrir y borrar un tramo.', 2800);
      }
      return;
    }

    const clickPt = map.latLngToContainerPoint([lat, lon]);
    if (ed.segments.length === 1 && ed.segments[0].length >= 3) {
      const startP = ed.segments[0][0];
      const startPx = map.latLngToContainerPoint([startP.lat, startP.lon]);
      if (Math.hypot(clickPt.x - startPx.x, clickPt.y - startPx.y) <= 32) {
        pushEditorUndo();
        ed.circular = true;
        renderEditorLayer();
        renderRouteDetail(getEditorWorkingRoute());
        toast('🔄 Ruta cerrada (circular).');
        return;
      }
    }

    if (ed.segments.length >= 2 && ed.segments[1].length >= 1) {
      const nextStart = ed.segments[1][0];
      const nextPx = map.latLngToContainerPoint([nextStart.lat, nextStart.lon]);
      if (Math.hypot(clickPt.x - nextPx.x, clickPt.y - nextPx.y) <= 32) {
        pushEditorUndo();
        ed.segments[0] = ed.segments[0].concat(ed.segments[1]);
        ed.segments.splice(1, 1);
        renderEditorLayer();
        renderRouteDetail(getEditorWorkingRoute());
        toast('🔗 Tramos unidos en una sola polilínea.');
        return;
      }
    }

    pushEditorUndo();
    if (ed.segments.length === 0) {
      ed.segments.push([{ lat, lon, ele: 15 }]);
    } else {
      const seg = ed.segments[0];
      const lastEle = seg.length > 0 ? (seg[seg.length - 1].ele || 15) : 15;
      seg.push({ lat, lon, ele: lastEle });
    }
    renderEditorLayer();
    renderRouteDetail(getEditorWorkingRoute());
  }

  function addReferencePointToEditor(ref) {
    const ed = state.editor;
    if (!ed || !ed.active || state.mapPickMode || ed.tool === 'delete') return false;
    if (!ref || !Number.isFinite(Number(ref.lat)) || !Number.isFinite(Number(ref.lon))) return false;
    const lat = Number(ref.lat);
    const lon = Number(ref.lon);

    if (ed.circular && ed.segments.length === 1) {
      toast('La ruta está cerrada (circular). Abre primero un tramo con ➖ Tramo.', 2400);
      return true;
    }

    // Returning to the start point closes the route as circular
    if (ed.segments.length === 1 && ed.segments[0].length >= 3 && map) {
      const startP = ed.segments[0][0];
      const clickPx = map.latLngToContainerPoint([lat, lon]);
      const startPx = map.latLngToContainerPoint([startP.lat, startP.lon]);
      const distM = window.GPXEngine.haversineMeters(lat, lon, startP.lat, startP.lon);
      if (Math.hypot(clickPx.x - startPx.x, clickPx.y - startPx.y) <= 32 || distM <= 18) {
        pushEditorUndo();
        ed.circular = true;
        ed.isSliding = false;
        if (map) map.closePopup();
        renderEditorLayer();
        renderRouteDetail(getEditorWorkingRoute());
        toast('🔄 Ruta cerrada (circular).');
        return true;
      }
    }

    pushEditorUndo();
    if (ed.segments.length === 0) {
      ed.segments.push([{ lat, lon, ele: 15 }]);
    } else {
      const seg = ed.segments[0];
      const lastEle = seg.length > 0 ? (seg[seg.length - 1].ele || 15) : 15;
      seg.push({ lat, lon, ele: lastEle });
    }

    // Resolve or ensure a Library POI so the route stores a clean reference
    let libPoiId = ref.libraryPoiId || null;
    if (!libPoiId) {
      const existing = (state.libraryPois || []).find(
        (lp) =>
          (ref.id && lp.id === ref.id) ||
          (Math.abs(lp.lat - lat) < 0.00015 && Math.abs(lp.lon - lon) < 0.00015 && (lp.name || '') === (ref.name || ''))
      );
      if (existing) {
        libPoiId = existing.id;
      } else if (ref.ensureLibrary) {
        const created = addPoiToLibrary({
          name: ref.name || 'Punto de referencia',
          category: ref.category || 'naturaleza',
          lat,
          lon,
          description: ref.description || '',
          author: ref.author || getDefaultAuthorName(),
          photo: ref.photo || null,
          exif: ref.exif || null,
          comments: Array.isArray(ref.comments) ? ref.comments.map((c) => ({ ...c })) : []
        });
        libPoiId = created ? created.id : null;
      }
    }

    if (!Array.isArray(ed.workingPois)) ed.workingPois = [];
    const alreadyInWorking = ed.workingPois.some(
      (wp) =>
        (libPoiId && wp.libraryPoiId === libPoiId) ||
        (Math.abs(wp.lat - lat) < 0.0001 && Math.abs(wp.lon - lon) < 0.0001 && (wp.name || '') === (ref.name || ''))
    );
    if (!alreadyInWorking) {
      if (libPoiId) {
        ed.workingPois.push({
          id: 'ed-ref-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
          libraryPoiId: libPoiId,
          isLibRef: true,
          name: ref.name || 'Punto de referencia',
          category: ref.category || 'naturaleza',
          lat,
          lon,
          photo: ref.photo || null,
          isUserPoi: true
        });
      } else {
        ed.workingPois.push({
          id: 'ed-poi-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
          name: ref.name || 'Punto de referencia',
          category: ref.category || 'naturaleza',
          lat,
          lon,
          description: ref.description || '',
          author: ref.author || getDefaultAuthorName(),
          photo: ref.photo || null,
          exif: ref.exif || null,
          isUserPoi: true,
          comments: []
        });
      }
    }

    ed.suppressMapClickUntil = Date.now() + 260;
    if (map) map.closePopup();
    renderEditorLayer();
    renderRouteDetail(getEditorWorkingRoute());
    toast(`📍 «${ref.name || 'Punto'}» incluido como referencia en la ruta.`, 1800);
    return true;
  }

  function addGalleryPhotoRefToEditor(photo) {
    if (!photo || !state.editor || !state.editor.active || state.mapPickMode || state.editor.tool === 'delete') return false;
    const placeTxt = (photo.placeName || '').trim();
    const cleanPhotoFile = String(photo.name || 'Foto galería').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    const wr = typeof getEditorWorkingRoute === 'function' ? getEditorWorkingRoute() : null;
    const baseName = wr
      ? `I_${getNearestDistKmLabel(wr, photo.lat, photo.lon)}`
      : formatPhotoCompactCode(photo.dateMs || photo.dateIso || Date.now());
    const desc = `📷 ${cleanPhotoFile}${placeTxt ? ` · __${placeTxt}` : ''}${photo.dateFormatted ? ` (${photo.dateFormatted})` : ''}`;
    return addReferencePointToEditor({
      name: baseName,
      category: 'mirador',
      lat: photo.lat,
      lon: photo.lon,
      description: desc,
      author: getDefaultAuthorName(),
      photo: photo.viewThumb || photo.pinThumb || null,
      exif: photo.dateFormatted ? { dateFormatted: photo.dateFormatted, lat: photo.lat, lon: photo.lon, hasGps: true } : null,
      ensureLibrary: true
    });
  }

  function appendEditorSlidePoint(lat, lon, isNewStroke = false) {
    const ed = state.editor;
    if (!ed.active) return;
    if (ed.circular) {
      if (isNewStroke) toast('Ruta circular cerrada. Abre primero un tramo con ➖ Tramo.', 2400);
      ed.isSliding = false;
      return;
    }

    if (ed.segments.length === 0) {
      ed.segments.push([{ lat, lon, ele: 15 }]);
      renderEditorLayer();
      return;
    }

    const seg = ed.segments[0];
    const last = seg[seg.length - 1];
    if (last && map) {
      const p1 = map.latLngToContainerPoint([last.lat, last.lon]);
      const p2 = map.latLngToContainerPoint([lat, lon]);
      const dPx = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (!isNewStroke && dPx < 9) return;
    }

    // Snap-bridge to second open segment if sliding near its start
    if (ed.segments.length >= 2 && ed.segments[1].length > 0 && map) {
      const pCur = map.latLngToContainerPoint([lat, lon]);
      const pNext = map.latLngToContainerPoint([ed.segments[1][0].lat, ed.segments[1][0].lon]);
      if (Math.hypot(pCur.x - pNext.x, pCur.y - pNext.y) <= 28) {
        ed.segments[0] = ed.segments[0].concat(ed.segments[1]);
        ed.segments.splice(1, 1);
        ed.isSliding = false;
        renderEditorLayer();
        renderRouteDetail(getEditorWorkingRoute());
        toast('🔗 Tramos unidos.');
        return;
      }
    }

    // Snap-close circular loop if sliding back near the start point
    if (ed.segments.length === 1 && seg.length >= 4 && map) {
      const pCur = map.latLngToContainerPoint([lat, lon]);
      const pStart = map.latLngToContainerPoint([seg[0].lat, seg[0].lon]);
      if (Math.hypot(pCur.x - pStart.x, pCur.y - pStart.y) <= 30) {
        ed.circular = true;
        ed.isSliding = false;
        renderEditorLayer();
        renderRouteDetail(getEditorWorkingRoute());
        toast('🔄 Ruta cerrada (circular).');
        return;
      }
    }

    seg.push({ lat, lon, ele: last ? (last.ele || 15) : 15 });
    renderEditorLayer();
  }

  function executeDeleteSelectedSpan() {
    const ed = state.editor;
    const range = computeSelectedCutRange();
    if (!range) return;

    pushEditorUndo();
    const seg = ed.segments[range.segIdx];
    const { a, b, isCirc, deleteWrap } = range;

    if (isCirc) {
      // Deleting a span on a circular route opens it into ONE continuous open segment [b..a] (or [a..b])
      const remaining = deleteWrap
        ? seg.slice(a, b + 1)
        : [...seg.slice(b), ...seg.slice(0, a + 1)];
      ed.segments = remaining.length >= 2 ? [remaining] : [];
      ed.circular = false;
      toast('🗑 Tramo borrado: la ruta pasa a ser abierta. Al terminar, estos extremos serán salida y meta.');
    } else {
      const left = seg.slice(0, a + 1);
      const right = seg.slice(b);
      const pieces = [];
      if (left.length >= 2) pieces.push(left);
      if (right.length >= 2) pieces.push(right);
      if (pieces.length === 0) {
        if (left.length === 1) pieces.push(left);
        else if (right.length === 1) pieces.push(right);
      }
      ed.segments.splice(range.segIdx, 1, ...pieces);
      toast(
        pieces.length >= 2
          ? '🗑 Tramo borrado. Puedes seguir borrando con ➖ o añadir nuevos tramos con ➕.'
          : '🗑 Tramo seleccionado borrado.'
      );
    }

    ed.cutPickA = null;
    ed.cutPickB = null;
    ed.cutLongArc = false;
    renderEditorLayer();
    renderRouteDetail(getEditorWorkingRoute());
  }

  function swapEditorCutArc() {
    const ed = state.editor;
    if (!ed.active || !ed.circular || !ed.cutPickA || !ed.cutPickB) return;
    ed.cutLongArc = !ed.cutLongArc;
    renderEditorLayer();
  }

  function reverseEditorRoute() {
    const ed = state.editor;
    if (!ed.active) return;
    const totalPts = (ed.segments || []).reduce((acc, s) => acc + s.length, 0);
    if (totalPts < 2) return;
    pushEditorUndo();
    ed.segments = ed.segments.slice().reverse().map((s) => s.slice().reverse());
    ed.cutPickA = null;
    ed.cutPickB = null;
    ed.cutLongArc = false;
    renderEditorLayer();
    renderRouteDetail(getEditorWorkingRoute());
    toast('⇄ Sentido de la ruta invertido (salida ↔ meta).');
  }

  function renderEditorLayer() {
    if (!editorLayerGroup) return;
    editorLayerGroup.clearLayers();
    const ed = state.editor;
    if (!ed.active) return;

    const totalPts = (ed.segments || []).reduce((acc, s) => acc + s.length, 0);
    const working = getEditorWorkingRoute();
    const distKm = working.analyzed.stats.distanceKm || 0;

    // Draw each segment
    (ed.segments || []).forEach((seg, segIdx) => {
      if (seg.length === 0) return;

      const coords = seg.map((p) => [p.lat, p.lon]);
      if (ed.circular && ed.segments.length === 1 && seg.length >= 3) {
        coords.push([seg[0].lat, seg[0].lon]);
      }

      if (coords.length >= 2) {
        L.polyline(coords, {
          color: '#ffffff',
          weight: 9,
          opacity: 0.92,
          interactive: false,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(editorLayerGroup);

        L.polyline(coords, {
          color: '#ea580c',
          weight: 5,
          opacity: 0.98,
          interactive: false,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(editorLayerGroup);

        // Direction chevron indicators along the polyline so user sees current direction before reversing
        const step = Math.max(1, Math.floor(seg.length / 4));
        for (let i = step; i < seg.length - 1; i += step) {
          const pA = seg[i];
          const pB = seg[Math.min(seg.length - 1, i + 1)];
          const angle = Math.atan2(pB.lon - pA.lon, pB.lat - pA.lat) * (180 / Math.PI);
          const arrowIcon = L.divIcon({
            className: '',
            html: `<div style="transform:rotate(${Math.round(angle)}deg);color:#ffffff;text-shadow:0 0 3px #9a3412;font-size:12px;font-weight:900;line-height:14px;text-align:center">▲</div>`,
            iconSize: [14, 14],
            iconAnchor: [7, 7]
          });
          L.marker([pA.lat, pA.lon], { icon: arrowIcon, interactive: false, zIndexOffset: 740 }).addTo(editorLayerGroup);
        }

        // Wide interactive hitbox on polyline to select cut start/end points cleanly
        const hitLine = L.polyline(coords, {
          color: '#ea580c',
          weight: 22,
          opacity: 0.001,
          interactive: true
        }).addTo(editorLayerGroup);

        hitLine.on('click', (ev) => {
          if (state.mapPickMode) return;
          if (ed.tool === 'delete' || (ed.tool === 'add' && ed.circular)) {
            L.DomEvent.stopPropagation(ev);
            const idx = window.GPXEngine.findNearestTrackIndex(seg, ev.latlng.lat, ev.latlng.lng);
            handleEditorPolylinePick(segIdx, idx);
          }
        });
      }

      // Open endpoints (subtle indicators while editing — final S/M assigned only on Terminar)
      if (!ed.circular) {
        const first = seg[0];
        const last = seg[seg.length - 1];
        const isClosableStart = segIdx === 0 && ed.segments.length === 1 && seg.length >= 3 && (ed.tool === 'add' || ed.tool === 'slide');
        const isBridgeTarget = segIdx === 1 && (ed.tool === 'add' || ed.tool === 'slide');

        const startPin = L.divIcon({
          className: '',
          html: `<div class="editor-open-end-pin" style="background:${isClosableStart ? '#16a34a' : isBridgeTarget ? '#2563eb' : '#0f766e'}">${isClosableStart ? '↻' : isBridgeTarget ? '🔗' : '●'}</div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11]
        });
        const startMarker = L.marker([first.lat, first.lon], { icon: startPin, zIndexOffset: 760 })
          .bindTooltip(
            isClosableStart
              ? 'Pulsa aquí para cerrar como ruta circular'
              : isBridgeTarget
                ? 'Pulsa aquí para unir el tramo abierto'
                : 'Extremo abierto (provisional)',
            { direction: 'top' }
          )
          .addTo(editorLayerGroup);

        startMarker.on('click', (ev) => {
          if (state.mapPickMode) return;
          if (isClosableStart) {
            L.DomEvent.stopPropagation(ev);
            pushEditorUndo();
            ed.circular = true;
            renderEditorLayer();
            renderRouteDetail(getEditorWorkingRoute());
            toast('🔄 Ruta cerrada (circular).');
          } else if (isBridgeTarget) {
            L.DomEvent.stopPropagation(ev);
            pushEditorUndo();
            ed.segments[0] = ed.segments[0].concat(ed.segments[1]);
            ed.segments.splice(1, 1);
            renderEditorLayer();
            renderRouteDetail(getEditorWorkingRoute());
            toast('🔗 Tramos unidos en una sola polilínea.');
          }
        });

        if (seg.length >= 2) {
          const endPin = L.divIcon({
            className: '',
            html: `<div class="editor-open-end-pin" style="background:${segIdx === 0 ? '#ea580c' : '#64748b'}">○</div>`,
            iconSize: [20, 20],
            iconAnchor: [10, 10]
          });
          L.marker([last.lat, last.lon], { icon: endPin, interactive: false, zIndexOffset: 755 })
            .addTo(editorLayerGroup);
        }
      }
    });

    // Highlight selected cut span & A/B pins
    const cutRange = computeSelectedCutRange();
    if (cutRange) {
      const seg = ed.segments[cutRange.segIdx];
      let spanPts = [];
      if (cutRange.isCirc && cutRange.deleteWrap) {
        spanPts = [...seg.slice(cutRange.b), ...seg.slice(0, cutRange.a + 1)];
      } else {
        spanPts = seg.slice(cutRange.a, cutRange.b + 1);
      }
      if (spanPts.length >= 2) {
        L.polyline(
          spanPts.map((p) => [p.lat, p.lon]),
          {
            color: '#ef4444',
            weight: 8,
            opacity: 0.95,
            dashArray: '8, 7',
            interactive: false,
            lineCap: 'round'
          }
        ).addTo(editorLayerGroup);
      }
    }

    if (ed.cutPickA && ed.segments[ed.cutPickA.segIdx] && ed.segments[ed.cutPickA.segIdx][ed.cutPickA.ptIdx]) {
      const pA = ed.segments[ed.cutPickA.segIdx][ed.cutPickA.ptIdx];
      L.marker([pA.lat, pA.lon], {
        icon: L.divIcon({ className: '', html: '<div class="editor-cut-pin">A</div>', iconSize: [24, 24], iconAnchor: [12, 12] }),
        interactive: false,
        zIndexOffset: 820
      }).addTo(editorLayerGroup);
    }
    if (ed.cutPickB && ed.segments[ed.cutPickB.segIdx] && ed.segments[ed.cutPickB.segIdx][ed.cutPickB.ptIdx]) {
      const pB = ed.segments[ed.cutPickB.segIdx][ed.cutPickB.ptIdx];
      L.marker([pB.lat, pB.lon], {
        icon: L.divIcon({ className: '', html: '<div class="editor-cut-pin">B</div>', iconSize: [24, 24], iconAnchor: [12, 12] }),
        interactive: false,
        zIndexOffset: 820
      }).addTo(editorLayerGroup);
    }

    // Draw working-copy POIs on map with full edit/photo/delete popup actions
    const cats = window.SanlucarLibrary.POI_CATEGORIES;
    if (state.poisScreenVisible !== false) (ed.workingPois || []).forEach((poi) => {
      if (!Number.isFinite(poi.lat) || !Number.isFinite(poi.lon)) return;
      const cat = cats[poi.category] || cats.naturaleza;
      const pin = L.divIcon({
        className: '',
        html: `<div class="poi-marker-pin" style="background:${cat.color}"><span>${poi.photo ? '📷' : cat.icon}</span></div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 30],
        popupAnchor: [0, -28]
      });
      const photoHtml = poi.photo
        ? `<img class="popup-photo-img" src="${poi.photo}" alt="${escapeAttr(poi.name)}" onclick="window.__openPoiLightbox('${escapeAttr(poi.id)}')" />`
        : '';
      L.marker([poi.lat, poi.lon], { icon: pin, zIndexOffset: 780 })
        .bindPopup(
          `<div class="popup-card">
            <div class="popup-cat" style="color:${cat.color}">${cat.icon} ${escapeHtml(cat.label)} (copia en edición)</div>
            ${photoHtml}
            <div class="popup-title">${escapeHtml(poi.name)}</div>
            <div class="popup-desc">${escapeHtml(poi.description || '')}</div>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              <button class="btn btn-secondary btn-sm" style="font-size:11px;padding:3px 7px" onclick="window.__openPoiEdit('${escapeAttr(poi.id)}')">✏️ Editar</button>
              <button class="btn btn-secondary btn-sm" style="font-size:11px;padding:3px 7px" onclick="window.__openPoiAttachPhoto('${escapeAttr(poi.id)}')">📷 Foto</button>
              ${poi.photo ? `<button class="btn btn-ghost btn-sm" style="font-size:11px;padding:3px 7px;color:var(--accent-danger)" onclick="window.__removePoiPhoto('${escapeAttr(poi.id)}')">🖼 Quitar</button>` : ''}
              <button class="btn btn-ghost btn-sm" style="font-size:11px;padding:3px 7px;color:var(--accent-danger)" onclick="window.__deletePoi('${escapeAttr(poi.id)}')">🗑</button>
            </div>
          </div>`,
          { maxWidth: 270 }
        )
        .addTo(editorLayerGroup);
    });

    // Update toolbar controls & status text
    const hasCutPair = Boolean(cutRange);
    if ($('btnEdDeleteSpan')) $('btnEdDeleteSpan').disabled = !hasCutPair;
    if ($('btnEdSwapArc')) $('btnEdSwapArc').style.display = hasCutPair && ed.circular ? 'inline-flex' : 'none';
    if ($('btnEdUndo')) $('btnEdUndo').disabled = ed.undoStack.length === 0;
    if ($('btnEdReverse')) $('btnEdReverse').disabled = totalPts < 2;
    if ($('btnEdFinish')) $('btnEdFinish').disabled = totalPts < 2;

    const statusEl = $('routeEditorStatus');
    if (statusEl) {
      const shapeTag = ed.circular ? '🔄 Circular' : ed.segments.length > 1 ? `✂️ ${ed.segments.length} tramos` : '📍 Abierta';
      const summary = totalPts > 0 ? `${distKm.toFixed(2)} km · ${totalPts} pts · ${shapeTag}` : 'Sin puntos aún';
      let hint = '';
      if (ed.tool === 'add') {
        hint =
          totalPts === 0
            ? 'Pulsa en el mapa para iniciar el trazado'
            : ed.circular
              ? 'Circular cerrada · Usa ➖ Tramo para abrir'
              : ed.segments.length >= 2
                ? 'Pulsa para alargar o toca 🔗 para unir'
                : totalPts >= 3
                  ? 'Pulsa para añadir o toca ↻ inicio para cerrar'
                  : 'Sigue pulsando para añadir tramos';
      } else if (ed.tool === 'slide') {
        hint = 'Desliza 1 dedo para dibujar · 2 dedos mover/zoom';
      } else {
        hint = hasCutPair
          ? 'Tramo A→B listo · Pulsa 🗑 Borrar'
          : ed.cutPickA
            ? 'Punto A marcado · Pulsa el final (B) en la línea'
            : 'Pulsa 2 puntos de la polilínea para borrar tramo';
      }
      statusEl.textContent = `${hint} · ${summary}`;
    }

    // Live chart preview while editing
    if (chart && working.analyzed.points.length >= 2) {
      chart.setData(working.analyzed, working.pois, null);
      renderTelemetryBar(working, null);
    }
  }

  function openEditorFinishModal() {
    const ed = state.editor;
    if (!ed.active) return;
    const flat = flattenEditorSegments();
    if (flat.length < 2) {
      toast('Añade al menos 2 puntos en el mapa antes de terminar la edición.');
      return;
    }

    const working = getEditorWorkingRoute();
    const st = working.analyzed.stats;
    if ($('editorSaveTitle')) {
      $('editorSaveTitle').textContent = ed.mode === 'create' ? '💾 Guardar nueva ruta' : '💾 Terminar edición y guardar ruta';
    }
    if ($('editorSaveSummary')) {
      $('editorSaveSummary').textContent =
        `${st.distanceKm.toFixed(2)} km · +${Math.round(st.ascentM)} m · ${flat.length} pts · ${ed.circular ? 'Circular' : 'Abierta (salida → meta)'} · ${ed.workingPois.length} POIs · ${ed.workingComments.length} comentarios`;
    }

    const defaultCopyName =
      ed.mode === 'edit'
        ? computeRouteCopiaName(ed.sourceName || 'Ruta editada')
        : computeNextCopyName('Nueva ruta', true);
    const preferOriginal = ed.mode === 'edit' && ed.editChoice === 'original' && Boolean(ed.sourceRouteId);

    if ($('edSaveName')) {
      $('edSaveName').value = preferOriginal ? (ed.sourceName || defaultCopyName) : defaultCopyName;
      $('edSaveName').dataset.copyDefault = defaultCopyName;
      $('edSaveName').dataset.origName = ed.sourceName || defaultCopyName;
    }
    if ($('edSaveActivity')) $('edSaveActivity').value = ed.workingActivity || 'senderismo';
    if ($('edSaveDifficulty')) $('edSaveDifficulty').value = ed.workingDifficulty || 'Media';
    if ($('edSaveDesc')) $('edSaveDesc').value = ed.workingDescription || '';

    const modeBox = $('edSaveModeBox');
    if (modeBox) {
      if (ed.mode === 'edit' && ed.sourceRouteId) {
        modeBox.style.display = 'block';
        if ($('edRadioCopy')) $('edRadioCopy').checked = !preferOriginal;
        if ($('edRadioReplace')) $('edRadioReplace').checked = preferOriginal;
        if ($('edReplaceLabel')) {
          $('edReplaceLabel').textContent = ed.sourceIsBuiltIn
            ? 'Sustituir original (oculta la ruta predefinida)'
            : 'Sustituir original (elimina la ruta propia anterior)';
        }
        if ($('edReplaceHelp')) {
          $('edReplaceHelp').textContent = ed.sourceIsBuiltIn
            ? 'Guarda la ruta editada y oculta la original del catálogo (siempre podrás restaurarla en Ajustes).'
            : 'Elimina tu ruta propia anterior y guarda esta versión en su lugar conservando sus categorías.';
        }
      } else {
        modeBox.style.display = 'none';
      }
    }

    if ($('editorSaveModal')) $('editorSaveModal').classList.add('open');
  }

  function confirmEditorSave(e) {
    if (e) e.preventDefault();
    const ed = state.editor;
    if (!ed.active) return;

    const flat = flattenEditorSegments();
    if (flat.length < 2) {
      toast('La ruta necesita al menos 2 puntos.');
      return;
    }

    const name = ($('edSaveName') ? $('edSaveName').value : '').trim()
      || (ed.mode === 'edit' ? computeRouteCopiaName(ed.sourceName || 'Ruta editada') : computeNextCopyName('Nueva ruta', true));
    const activity = $('edSaveActivity') ? $('edSaveActivity').value : ed.workingActivity || 'senderismo';
    const difficulty = $('edSaveDifficulty') ? $('edSaveDifficulty').value : ed.workingDifficulty || 'Media';
    const description = ($('edSaveDesc') ? $('edSaveDesc').value : '').trim() || (ed.mode === 'create' ? 'Ruta creada manualmente en el mapa.' : ed.workingDescription || '');
    const replaceOriginal =
      ed.mode === 'edit' &&
      Boolean(ed.sourceRouteId) &&
      Boolean($('edRadioReplace') && $('edRadioReplace').checked);

    const newRouteId = 'ed-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5);
    const clonedPois = deepCloneEditorData(ed.workingPois || []).map((p, idx) => ({
      ...p,
      id: `ed-poi-${Date.now().toString(36)}-${idx}`
    }));
    const clonedComments = deepCloneEditorData(ed.workingComments || []).map((c, idx) => ({
      ...c,
      id: `ed-cmt-${Date.now().toString(36)}-${idx}`
    }));

    const newRoute = {
      id: newRouteId,
      name,
      zone: ed.workingZone || 'Mis Rutas',
      activity,
      difficulty,
      circular: Boolean(ed.circular),
      source: ed.mode === 'create' ? 'Creada en mapa' : `Editada de ${ed.sourceName || 'ruta'}`,
      description,
      tips: ed.workingTips || '',
      isUserRoute: true,
      track: flat,
      pois: clonedPois,
      comments: clonedComments
    };

    const oldSourceId = ed.sourceRouteId;
    const oldWasBuiltIn = ed.sourceIsBuiltIn;

    // Preserve category memberships and custom color when editing an existing route
    if (oldSourceId && Array.isArray(state.categories)) {
      state.categories.forEach((cat) => {
        if (Array.isArray(cat.routeIds) && cat.routeIds.includes(oldSourceId)) {
          if (!cat.routeIds.includes(newRouteId)) cat.routeIds.push(newRouteId);
          if (replaceOriginal) {
            cat.routeIds = cat.routeIds.filter((id) => id !== oldSourceId);
          }
        }
      });
    }
    if (oldSourceId && state.routeColorsByRoute && state.routeColorsByRoute[oldSourceId]) {
      state.routeColorsByRoute[newRouteId] = state.routeColorsByRoute[oldSourceId];
      if (replaceOriginal) delete state.routeColorsByRoute[oldSourceId];
    }

    if (replaceOriginal && oldSourceId) {
      if (oldWasBuiltIn) {
        const delSet = new Set(state.deletedRouteIds || []);
        delSet.add(oldSourceId);
        state.deletedRouteIds = Array.from(delSet);
        state.selectedMapRouteIds.delete(oldSourceId);
      } else {
        state.userRoutes = state.userRoutes.filter((r) => r.id !== oldSourceId);
        state.selectedMapRouteIds.delete(oldSourceId);
        delete state.userPoisByRoute[oldSourceId];
        delete state.userCommentsByRoute[oldSourceId];
        delete state.userRouteHealth[oldSourceId];
      }
    }

    state.userRoutes.unshift(newRoute);

    // Cleanly close editor BEFORE selecting the newly saved route
    ed.active = false;
    ed.isSliding = false;
    ed.activePointers.clear();
    ed.cutPickA = null;
    ed.cutPickB = null;
    ed.cutLongArc = false;
    ed.undoStack = [];
    if (map && !map.dragging.enabled()) map.dragging.enable();
    if (editorLayerGroup) editorLayerGroup.clearLayers();
    if ($('routeEditorToolbar')) $('routeEditorToolbar').style.display = 'none';
    if ($('editorSaveModal')) $('editorSaveModal').classList.remove('open');
    if (state.tourCandidates && state.tourCandidates.length > 0) renderTourCandidates();

    savePersistedState();
    ensureUserRouteThumbAndPlace(newRoute, { forceThumb: true });
    updateHiddenOriginInfo();
    selectRoute(newRoute.id, true);
    toast(
      replaceOriginal
        ? oldWasBuiltIn
          ? `✓ Ruta «${newRoute.name}» guardada y original predefinida ocultada.`
          : `✓ Ruta «${newRoute.name}» actualizada (original sustituida).`
        : `✓ Ruta «${newRoute.name}» guardada en tu biblioteca.`,
      3500
    );
  }

  function appendPoiToEditorRoute(poiData, silent = false) {
    const ed = state.editor;
    if (!ed.active || !poiData) return false;
    const lat = Number(poiData.lat);
    const lon = Number(poiData.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;

    if (ed.circular && ed.segments.length === 1) {
      if (!silent) toast('La ruta en edición está cerrada (circular). Abre primero un tramo con ➖ Tramo.');
      return false;
    }

    pushEditorUndo();

    let closedNow = false;
    let bridgedNow = false;
    if (ed.segments.length === 0) {
      ed.segments.push([{ lat, lon, ele: Number(poiData.ele) || 15 }]);
    } else if (ed.segments.length === 1) {
      const seg = ed.segments[0];
      const dStartM = window.GPXEngine.haversineMeters(lat, lon, seg[0].lat, seg[0].lon);
      if (seg.length >= 3 && dStartM <= 30) {
        ed.circular = true;
        closedNow = true;
      } else {
        const lastEle = seg.length > 0 ? (seg[seg.length - 1].ele || 15) : 15;
        seg.push({ lat, lon, ele: Number(poiData.ele) || lastEle });
      }
    } else {
      const nextStart = ed.segments[1][0];
      const dNextM = nextStart ? window.GPXEngine.haversineMeters(lat, lon, nextStart.lat, nextStart.lon) : Infinity;
      if (dNextM <= 30) {
        ed.segments[0] = ed.segments[0].concat(ed.segments[1]);
        ed.segments.splice(1, 1);
        bridgedNow = true;
      } else {
        const seg = ed.segments[0];
        const lastEle = seg.length > 0 ? (seg[seg.length - 1].ele || 15) : 15;
        seg.push({ lat, lon, ele: Number(poiData.ele) || lastEle });
      }
    }

    // Copy POI metadata into workingPois if not already present at the same place
    const normName = normText(poiData.name || '');
    const alreadyExists = (ed.workingPois || []).some((p) => {
      const dM = window.GPXEngine.haversineMeters(lat, lon, p.lat, p.lon);
      return dM < 18 && normText(p.name || '') === normName;
    });
    if (!alreadyExists) {
      const catMap = {
        especial: 'historia',
        monumentos: 'historia',
        museos: 'historia',
        mirador: 'mirador',
        naturaleza: 'naturaleza'
      };
      const resolvedCat =
        (poiData.category && window.SanlucarLibrary.POI_CATEGORIES[poiData.category] && poiData.category) ||
        catMap[poiData.group] ||
        'historia';
      const extraCmts = Array.isArray(poiData.extraComments)
        ? poiData.extraComments.filter((c) => c && c.text).map((c) => ({
            author: c.author || poiData.source || 'Nota',
            text: c.text,
            date: c.date || new Date().toLocaleDateString('es-ES')
          }))
        : [];
      const baseCmts = Array.isArray(poiData.comments) ? deepCloneEditorData(poiData.comments) : [];
      ed.workingPois.push({
        id: 'ed-ref-poi-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        name: String(poiData.name || 'Punto de interés').trim(),
        category: resolvedCat,
        lat,
        lon,
        description: poiData.description || '',
        photo: poiData.photo || null,
        exif: poiData.exif ? deepCloneEditorData(poiData.exif) : null,
        openingHours: poiData.openingHours || null,
        fee: poiData.fee || null,
        wheelchair: poiData.wheelchair || null,
        website: poiData.website || null,
        wikiUrl: poiData.wikiUrl || null,
        comments: [...baseCmts, ...extraCmts],
        isUserPoi: true
      });
    }

    // Keep editor in 'add' tool so the user can keep adding segments seamlessly
    if (ed.tool !== 'add') {
      ed.tool = 'add';
      if (map && !map.dragging.enabled()) map.dragging.enable();
      if ($('btnEdAdd')) $('btnEdAdd').classList.add('active');
      if ($('btnEdSlide')) $('btnEdSlide').classList.remove('active');
      if ($('btnEdCutMode')) $('btnEdCutMode').classList.remove('active');
    }

    if (!silent) {
      ed.suppressMapClickUntil = Date.now() + 450;
      if (map) map.closePopup();
      renderEditorLayer();
      renderRouteDetail(getEditorWorkingRoute());
      if (closedNow) toast(`🔄 Ruta cerrada circular en «${poiData.name}».`);
      else if (bridgedNow) toast(`🔗 Tramos unidos en «${poiData.name}».`);
      else toast(`➕ Tramo y punto «${poiData.name}» añadidos a la ruta.`);
    }
    return true;
  }

  window.__addRoutePoiToEditor = (routeId, poiId) => {
    if (!state.editor || !state.editor.active) return;
    const srcRoute = getRouteById(routeId);
    const poi = srcRoute && (srcRoute.pois || []).find((p) => p.id === poiId);
    if (!poi) return toast('No se encontró ese punto de interés.');
    appendPoiToEditorRoute(poi, false);
  };

  window.__useTourCandidateInEditor = (idx) => {
    if (!state.editor || !state.editor.active) return;
    const c = (state.tourCandidates || [])[idx];
    if (!c) return;
    if (!c.selected) {
      toggleTourCandidate(idx, true);
    }
    appendPoiToEditorRoute(c, false);
  };

  /* ========================================================================
     TAB 3: Batch Photo Geotagger (Route GPS EXIF + Auto POIs & Comments)
     ======================================================================== */

  function getPhotoBatchTarget(route = getActiveRoute()) {
    if (!route) return null;
    const activeExec = getActiveExecution(route);
    if (activeExec && Array.isArray(activeExec.track) && activeExec.track.length > 0) {
      const analyzed = getAnalyzedExecution(activeExec, activeExec.activity || route.activity || 'senderismo');
      return {
        route,
        exec: activeExec,
        isExec: true,
        name: activeExec.name || route.name,
        track: activeExec.track,
        activity: activeExec.activity || route.activity || 'senderismo',
        analyzed: analyzed || window.GPXEngine.analyzeTrack(activeExec.track, activeExec.activity || route.activity || 'senderismo')
      };
    }
    return {
      route,
      exec: null,
      isExec: false,
      name: route.name,
      track: route.track || [],
      activity: route.activity || 'senderismo',
      analyzed: route.analyzed || window.GPXEngine.analyzeTrack(route.track || [], route.activity || 'senderismo')
    };
  }

  function getTrackTimeRangeMs(track, analyzed) {
    const pts = analyzed && Array.isArray(analyzed.points) ? analyzed.points : [];
    if (analyzed && analyzed.stats && analyzed.stats.hasTimestamps && pts.length >= 2) {
      const t0 = Number(pts[0].time);
      const t1 = Number(pts[pts.length - 1].time);
      if (Number.isFinite(t0) && Number.isFinite(t1)) {
        return { startMs: t0 - 10 * 60000, endMs: t1 + 10 * 60000, midMs: (t0 + t1) / 2 };
      }
    }
    if (Array.isArray(track) && track.length >= 2) {
      let minT = Infinity;
      let maxT = -Infinity;
      for (const p of track) {
        const raw = p && p.time;
        const ms = typeof raw === 'number' ? raw : (raw ? Date.parse(raw) : NaN);
        if (Number.isFinite(ms)) {
          if (ms < minT) minT = ms;
          if (ms > maxT) maxT = ms;
        }
      }
      if (Number.isFinite(minT) && Number.isFinite(maxT) && maxT >= minT) {
        return { startMs: minT - 10 * 60000, endMs: maxT + 10 * 60000, midMs: (minT + maxT) / 2 };
      }
    }
    return null;
  }

  function findGlobalTargetForPhoto(item, offsetMin, mode) {
    const offsetMs = (Number(offsetMin) || 0) * 60000;
    const exif = item && item.exif ? item.exif : {};
    const phMs = Number.isFinite(Number(exif.dateMs))
      ? Number(exif.dateMs)
      : (exif.dateIso ? Date.parse(exif.dateIso) : NaN);
    const hasValidGps =
      exif.lat !== null &&
      exif.lat !== undefined &&
      exif.lat !== '' &&
      exif.lon !== null &&
      exif.lon !== undefined &&
      exif.lon !== '' &&
      Number.isFinite(Number(exif.lat)) &&
      Number.isFinite(Number(exif.lon));

    const allRoutes = getAllRoutes();
    const routeTargets = [];
    const execTargets = [];

    for (const r of allRoutes) {
      if (!r || !Array.isArray(r.track) || r.track.length === 0) continue;
      const rAnalyzed = r.analyzed || window.GPXEngine.analyzeTrack(r.track, r.activity || 'senderismo');
      routeTargets.push({
        route: r,
        exec: null,
        isExec: false,
        name: r.name,
        track: r.track,
        activity: r.activity || 'senderismo',
        analyzed: rAnalyzed
      });
      const execs = Array.isArray(state.routeExecutionsByRoute[r.id]) ? state.routeExecutionsByRoute[r.id] : [];
      for (const ex of execs) {
        if (!ex || !Array.isArray(ex.track) || ex.track.length === 0) continue;
        const exAnalyzed = getAnalyzedExecution(ex, ex.activity || r.activity || 'senderismo')
          || window.GPXEngine.analyzeTrack(ex.track, ex.activity || r.activity || 'senderismo');
        execTargets.push({
          route: r,
          exec: ex,
          isExec: true,
          name: ex.name || r.name,
          track: ex.track,
          activity: ex.activity || r.activity || 'senderismo',
          analyzed: exAnalyzed
        });
      }
    }

    let chosen = null;
    let chosenMode = null;

    // 1. Time match (for 'time' or 'auto'): check executions first, then routes
    if ((mode === 'time' || mode === 'auto') && Number.isFinite(phMs)) {
      const adjMs = phMs + offsetMs;
      let bestExec = null;
      let bestExecDiff = Infinity;
      for (const t of execTargets) {
        const range = getTrackTimeRangeMs(t.track, t.analyzed);
        if (range && adjMs >= range.startMs && adjMs <= range.endMs) {
          const diff = Math.abs(adjMs - range.midMs);
          if (diff < bestExecDiff) {
            bestExecDiff = diff;
            bestExec = t;
          }
        }
      }
      if (bestExec) {
        chosen = bestExec;
        chosenMode = 'time';
      } else {
        let bestRoute = null;
        let bestRouteDiff = Infinity;
        for (const t of routeTargets) {
          const range = getTrackTimeRangeMs(t.track, t.analyzed);
          if (range && adjMs >= range.startMs && adjMs <= range.endMs) {
            const diff = Math.abs(adjMs - range.midMs);
            if (diff < bestRouteDiff) {
              bestRouteDiff = diff;
              bestRoute = t;
            }
          }
        }
        if (bestRoute) {
          chosen = bestRoute;
          chosenMode = 'time';
        }
      }
    }

    // 2. GPS-only match (for 'gps' or 'auto' without time match):
    //    associate to ROUTE first; only if no route matches, look for an EXECUTION.
    if (!chosen && (mode === 'gps' || mode === 'auto') && hasValidGps) {
      const lat = Number(exif.lat);
      const lon = Number(exif.lon);
      let bestRoute = null;
      let bestRouteDist = Infinity;
      for (const t of routeTargets) {
        const d = minDistToTrackMeters(lat, lon, t.track);
        if (d <= 250 && d < bestRouteDist) {
          bestRouteDist = d;
          bestRoute = t;
        }
      }
      if (bestRoute) {
        chosen = bestRoute;
        chosenMode = 'gps';
      } else {
        let bestExec = null;
        let bestExecDist = Infinity;
        for (const t of execTargets) {
          const d = minDistToTrackMeters(lat, lon, t.track);
          if (d <= 250 && d < bestExecDist) {
            bestExecDist = d;
            bestExec = t;
          }
        }
        if (bestExec) {
          chosen = bestExec;
          chosenMode = 'gps';
        }
      }
    }

    if (!chosen) return null;

    const assignedArr = window.PhotoExifEngine.assignGeolocationFromRoute([item], chosen, {
      timeOffsetMin: Number(offsetMin) || 0,
      startTimeIso: null,
      matchMode: chosenMode || mode
    });
    const assigned = assignedArr && assignedArr[0] ? assignedArr[0] : item;
    return {
      ...assigned,
      globalTarget: {
        routeId: chosen.route.id,
        execId: chosen.exec ? chosen.exec.id : null,
        isExec: chosen.isExec,
        targetName: chosen.name,
        matchKind: chosenMode || mode
      }
    };
  }

  async function matchGalleryPhotosForCurrentTarget() {
    const target = getPhotoBatchTarget();
    let allPhotos = [];
    if (window.PhotoGalleryEngine && typeof window.PhotoGalleryEngine.getAllPhotos === 'function') {
      try {
        allPhotos = await window.PhotoGalleryEngine.getAllPhotos();
      } catch (_) {}
    }
    if ((!Array.isArray(allPhotos) || allPhotos.length === 0) && Array.isArray(state.photoGalleryCache)) {
      allPhotos = state.photoGalleryCache;
    }
    if (!Array.isArray(allPhotos) || allPhotos.length === 0) {
      return toast('No hay fotos indexadas en la galería. Indexa la galería en Ajustes o usa «Elegir fotos».');
    }

    const modeEl = $('geotagMatchMode');
    const mode = modeEl ? modeEl.value : (state.geotagMatchMode || 'time');
    state.geotagMatchMode = mode === 'gps' || mode === 'auto' ? mode : 'time';
    const offsetMin = Number($('geotagOffsetMin')?.value) || 0;
    const offsetMs = offsetMin * 60000;

    // GLOBAL mode when NO route is active
    if (!target) {
      if (!confirm(`Se van a analizar ${allPhotos.length} foto(s) de la galería para asociarlas por hora o GPS a tus rutas y recorridos.\n\nEs un proceso largo (podrás cancelarlo en cualquier momento).\n\n¿Continuar?`)) {
        return;
      }
      const existingGalleryIds = new Set(state.photoBatch.map((b) => b.galleryPhotoId).filter(Boolean));
      const matched = [];
      const prog = createAsyncProgressController({
        title: '🖼 Buscando coincidencias en galería',
        subtitle: 'Puedes cancelar en cualquier momento.'
      });
      for (let i = 0; i < allPhotos.length; i++) {
        if (prog.isCancelled()) break;
        const ph = allPhotos[i];
        if (ph && ph.id && !existingGalleryIds.has(ph.id)) {
          const phMs = Number.isFinite(Number(ph.dateMs))
            ? Number(ph.dateMs)
            : (ph.dateIso ? Date.parse(ph.dateIso) : NaN);
          const hasValidGps =
            ph.lat !== null &&
            ph.lat !== undefined &&
            ph.lat !== '' &&
            ph.lon !== null &&
            ph.lon !== undefined &&
            ph.lon !== '' &&
            Number.isFinite(Number(ph.lat)) &&
            Number.isFinite(Number(ph.lon));
          const dataUrl = ph.viewThumb || ph.pinThumb || '';
          if (dataUrl) {
            const dateIso = ph.dateIso || (Number.isFinite(phMs) ? new Date(phMs).toISOString() : null);
            const baseItem = {
              id: 'ph-gal-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
              galleryPhotoId: ph.id,
              exif: {
                fileName: ph.name || `Foto ${ph.id}`,
                dateIso,
                dateMs: Number.isFinite(phMs) ? phMs : null,
                dateFormatted: ph.dateFormatted || (dateIso ? new Date(dateIso).toLocaleString('es-ES') : ''),
                hasGps: hasValidGps,
                lat: hasValidGps ? Number(ph.lat) : null,
                lon: hasValidGps ? Number(ph.lon) : null,
                altitude: null
              },
              thumbDataUrl: dataUrl,
              jpegDataUrl: dataUrl
            };
            const hit = findGlobalTargetForPhoto(baseItem, offsetMin, state.geotagMatchMode);
            if (hit) {
              matched.push(hit);
              existingGalleryIds.add(ph.id);
              prog.update(i + 1, allPhotos.length, `✓ ${ph.name || `Foto ${ph.id}`} → ${hit.globalTarget ? hit.globalTarget.targetName : 'destino'}`);
            } else if (i % 10 === 0 || i === allPhotos.length - 1) {
              prog.update(i + 1, allPhotos.length);
            }
          }
        }
        if (i % 4 === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      const wasCancelled = prog.isCancelled();
      prog.close();

      if (wasCancelled) {
        if (matched.length === 0) {
          toast('Búsqueda en galería cancelada.');
          return;
        }
        const discard = confirm(
          `Búsqueda cancelada con ${matched.length} coincidencia(s) encontrada(s).\n\n` +
          `Pulsa Aceptar para DESCARTARLAS y salir.\n` +
          `Pulsa Cancelar para MANTENERLAS en el lote.`
        );
        if (discard) {
          toast('Búsqueda cancelada: coincidencias descartadas.');
          return;
        }
      }

      if (matched.length === 0) {
        return toast('Ninguna foto de galería coincide con ninguna ruta o recorrido según el criterio elegido.');
      }
      state.previewPhotoBatchIdx = null;
      state.photoBatch = [...state.photoBatch, ...matched];
      renderPhotoBatchCards();
      renderMapOverlays();
      const targetNames = new Set(matched.map((m) => m.globalTarget && m.globalTarget.targetName).filter(Boolean));
      toast(`🖼 ${matched.length} foto(s) asociadas a ${targetNames.size} ruta(s)/recorrido(s). Pulsa «✨ Añadir» para guardarlas.`);
      return;
    }

    if (!Array.isArray(target.track) || target.track.length === 0) {
      return toast('Selecciona primero una ruta o recorrido válido.');
    }

    const pts = target.analyzed && Array.isArray(target.analyzed.points) ? target.analyzed.points : [];

    let rangeStartMs = null;
    let rangeEndMs = null;
    if (target.analyzed && target.analyzed.stats && target.analyzed.stats.hasTimestamps && pts.length >= 2) {
      rangeStartMs = pts[0].time - 10 * 60000;
      rangeEndMs = pts[pts.length - 1].time + 10 * 60000;
    } else if ($('geotagStartTime')?.value) {
      const parsedStart = new Date($('geotagStartTime').value).getTime();
      if (Number.isFinite(parsedStart)) {
        const durMs = Math.max(60000, ((target.analyzed && target.analyzed.stats && target.analyzed.stats.durationMin) || 60) * 60000);
        rangeStartMs = parsedStart - 10 * 60000;
        rangeEndMs = parsedStart + durMs + 10 * 60000;
      }
    }

    if (state.geotagMatchMode === 'time' && (rangeStartMs === null || rangeEndMs === null)) {
      return toast('Este trazado no tiene marcas de hora. Indica «Inicio» o usa «Auto (GPS / Hora)» o «Metadatos (GPS)».');
    }

    const existingGalleryIds = new Set(state.photoBatch.map((b) => b.galleryPhotoId).filter(Boolean));
    const matched = [];
    for (const ph of allPhotos) {
      if (!ph || !ph.id || existingGalleryIds.has(ph.id)) continue;
      const phMs = Number.isFinite(Number(ph.dateMs))
        ? Number(ph.dateMs)
        : (ph.dateIso ? Date.parse(ph.dateIso) : NaN);
      const hasTimeMatch =
        rangeStartMs !== null &&
        rangeEndMs !== null &&
        Number.isFinite(phMs) &&
        (phMs + offsetMs >= rangeStartMs && phMs + offsetMs <= rangeEndMs);
      const hasValidGps =
        ph.lat !== null &&
        ph.lat !== undefined &&
        ph.lat !== '' &&
        ph.lon !== null &&
        ph.lon !== undefined &&
        ph.lon !== '' &&
        Number.isFinite(Number(ph.lat)) &&
        Number.isFinite(Number(ph.lon));
      const hasGpsMatch =
        hasValidGps && minDistToTrackMeters(Number(ph.lat), Number(ph.lon), target.track) <= 250;

      const ok =
        state.geotagMatchMode === 'time'
          ? hasTimeMatch
          : state.geotagMatchMode === 'gps'
            ? hasGpsMatch
            : (hasTimeMatch || hasGpsMatch);
      if (!ok) continue;

      const dataUrl = ph.viewThumb || ph.pinThumb || '';
      if (!dataUrl) continue;
      const dateIso = ph.dateIso || (Number.isFinite(phMs) ? new Date(phMs).toISOString() : null);
      matched.push({
        id: 'ph-gal-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        galleryPhotoId: ph.id,
        exif: {
          fileName: ph.name || `Foto ${ph.id}`,
          dateIso,
          dateFormatted: ph.dateFormatted || (dateIso ? new Date(dateIso).toLocaleString('es-ES') : ''),
          hasGps: hasValidGps,
          lat: hasValidGps ? Number(ph.lat) : null,
          lon: hasValidGps ? Number(ph.lon) : null,
          altitude: null
        },
        thumbDataUrl: dataUrl,
        jpegDataUrl: dataUrl
      });
      existingGalleryIds.add(ph.id);
    }

    if (matched.length === 0) {
      return toast(
        state.geotagMatchMode === 'time'
          ? 'Ninguna foto de galería coincide con el horario de este trazado.'
          : state.geotagMatchMode === 'gps'
            ? 'Ninguna foto de galería está a menos de 250 m del trazado.'
            : 'No se encontraron fotos de galería coincidentes por hora ni por GPS.'
      );
    }

    state.previewPhotoBatchIdx = null;
    state.photoBatch = [...state.photoBatch, ...matched];
    recalcPhotoBatchGeotags();
    toast(`🖼 ${matched.length} foto(s) encontradas para «${target.name}». Pulsa «✨ Añadir» para guardarlas.`);
  }

  function renderPhotoBatchPanel(route) {
    const target = getPhotoBatchTarget(route);
    if ($('geotagRouteName')) {
      $('geotagRouteName').textContent = target ? target.name : 'Búsqueda global en todas las rutas/recorridos';
    }
    if (state.photoBatch.length > 0 && target) {
      recalcPhotoBatchGeotags();
    } else {
      renderPhotoBatchCards();
    }
  }

  async function handlePhotoBatchFiles(fileList) {
    const target = getPhotoBatchTarget();
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
    if (files.length === 0) return toast('No se detectaron archivos de imagen válidos.');

    const modeEl = $('geotagMatchMode');
    const mode = modeEl ? modeEl.value : (state.geotagMatchMode || 'time');
    state.geotagMatchMode = mode === 'gps' || mode === 'auto' ? mode : 'time';
    const offsetMin = Number($('geotagOffsetMin')?.value) || 0;

    toast(`Analizando EXIF de ${files.length} foto(s)...`);
    const extracted = [];
    let skipped = 0;
    for (const file of files) {
      try {
        const res = await window.PhotoExifEngine.extractPhotoData(file);
        const item = {
          id: 'ph-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
          exif: res.exif,
          thumbDataUrl: res.thumbDataUrl,
          jpegDataUrl: res.jpegDataUrl
        };
        if (!target) {
          const hit = findGlobalTargetForPhoto(item, offsetMin, state.geotagMatchMode);
          if (hit) extracted.push(hit);
          else skipped++;
        } else {
          extracted.push(item);
        }
      } catch (err) {
        console.warn('Error leyendo foto:', file.name, err);
      }
    }

    if (extracted.length === 0) {
      return toast('Ninguna foto coincide con ninguna ruta o recorrido según el criterio elegido.');
    }

    state.photoBatch = [...state.photoBatch, ...extracted];
    if (!target) {
      renderPhotoBatchCards();
      renderMapOverlays();
      const targetNames = new Set(extracted.map((m) => m.globalTarget && m.globalTarget.targetName).filter(Boolean));
      toast(`${extracted.length} foto(s) asociadas a ${targetNames.size} ruta(s)/recorrido(s)${skipped ? ` (${skipped} sin coincidencia)` : ''}.`);
    } else {
      recalcPhotoBatchGeotags();
      toast(`${extracted.length} foto(s) posicionadas sobre «${target.name}».`);
    }
  }

  function recalcPhotoBatchGeotags() {
    const target = getPhotoBatchTarget();
    if (state.photoBatch.length === 0) {
      renderPhotoBatchCards();
      renderMapOverlays();
      return;
    }

    const timeOffsetMin = Number($('geotagOffsetMin')?.value) || 0;
    const startTimeIso = $('geotagStartTime')?.value || null;
    const matchMode = $('geotagMatchMode')?.value || state.geotagMatchMode || 'time';
    state.geotagMatchMode = matchMode === 'gps' || matchMode === 'auto' ? matchMode : 'time';

    if (!target) {
      state.photoBatch = state.photoBatch
        .map((it) => findGlobalTargetForPhoto(it, timeOffsetMin, state.geotagMatchMode) || it);
      renderPhotoBatchCards();
      renderMapOverlays();
      return;
    }

    state.photoBatch = window.PhotoExifEngine.assignGeolocationFromRoute(state.photoBatch, target, {
      timeOffsetMin,
      startTimeIso,
      matchMode: state.geotagMatchMode
    });
    renderPhotoBatchCards();
    renderMapOverlays();
  }

  function renderPhotoBatchCards() {
    const listEl = $('geotagList');
    const actionsCard = $('photoBatchActionsCard');
    const countEl = $('photoBatchCount');
    const detCountEl = $('detailGeotagCount');
    if (detCountEl) detCountEl.textContent = String(state.photoBatch.length);
    if (!listEl || !actionsCard) return;

    const target = getPhotoBatchTarget();
    const totalKm = target && target.analyzed ? target.analyzed.stats.distanceKm : 10;

    if (state.photoBatch.length === 0) {
      actionsCard.style.display = 'none';
      listEl.innerHTML = '';
      return;
    }

    actionsCard.style.display = 'block';
    if (countEl) countEl.textContent = String(state.photoBatch.length);

    listEl.innerHTML = state.photoBatch
      .map((it, idx) => {
        const gt = it.globalTarget;
        const targetBadgeHtml = gt
          ? `<div style="font-size:10.5px;font-weight:700;color:${gt.isExec ? '#0e7490' : 'var(--accent-pine)'};margin-top:2px">🎯 ${gt.isExec ? 'Recorrido' : 'Ruta'}: ${escapeHtml(gt.targetName)} (${gt.matchKind === 'time' ? 'Hora' : 'GPS'})</div>`
          : '';
        const sliderHtml = target
          ? `<div class="geotag-slider-row">
              <span class="mono" style="min-width:56px">Km <strong id="gtKmVal-${idx}">${it.assignedDistKm}</strong></span>
              <input class="range-slider" type="range" min="0" max="${totalKm.toFixed(2)}" step="0.05" value="${it.assignedDistKm}" data-gt-slider="${idx}" />
            </div>`
          : '';
        return `
        <div class="geotag-card">
          <div class="geotag-top">
            <img class="geotag-thumb" src="${it.thumbDataUrl}" alt="${escapeAttr(it.exif.fileName)}" data-lb-batch="${idx}" />
            <div class="geotag-meta">
              <div class="geotag-name">#${idx + 1} · ${escapeHtml(it.exif.fileName)}</div>
              <div class="geotag-coords mono">
                Km ${it.assignedDistKm} · ${it.assignedLat.toFixed(5)}, ${it.assignedLon.toFixed(5)} · ${it.assignedEle}m
              </div>
              <div class="geotag-method">
                ${escapeHtml(it.matchMethod)}${it.exif.dateFormatted ? ' · ' + escapeHtml(it.exif.dateFormatted) : ''}${it.exif.camera ? ' · ' + escapeHtml(it.exif.camera) : ''}
              </div>
              ${targetBadgeHtml}
            </div>
          </div>
          ${sliderHtml}
          <div class="geotag-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-gt-fly="${idx}">📍 Ver mapa</button>
            <button type="button" class="btn btn-primary btn-sm" data-gt-dl="${idx}">⬇ JPEG + GPS</button>
            <button type="button" class="btn btn-ghost btn-sm" data-gt-rm="${idx}" style="color:var(--accent-danger)">✕</button>
          </div>
        </div>`;
      })
      .join('');

    listEl.querySelectorAll('img[data-lb-batch]').forEach((img) => {
      img.addEventListener('click', () => {
        const it = state.photoBatch[Number(img.dataset.lbBatch)];
        const mergedExif = { ...it.exif, hasGps: true, lat: it.assignedLat, lon: it.assignedLon, altitude: it.assignedEle };
        openLightbox(it.exif.fileName, it.thumbDataUrl, mergedExif);
      });
    });

    listEl.querySelectorAll('input[data-gt-slider]').forEach((sl) => {
      sl.addEventListener('input', () => {
        if (!target || !target.analyzed) return;
        const idx = Number(sl.dataset.gtSlider);
        const km = parseFloat(sl.value);
        const geo = window.PhotoExifEngine.interpolateAtDistance(target.analyzed, km);
        const it = state.photoBatch[idx];
        it.assignedLat = geo.lat;
        it.assignedLon = geo.lon;
        it.assignedEle = geo.ele;
        it.assignedDistKm = geo.distKm;
        it.matchMethod = 'Ajuste manual en ruta';
        const lbl = $('gtKmVal-' + idx);
        if (lbl) lbl.textContent = geo.distKm;
        state.previewPhotoBatchIdx = idx;
        renderMapOverlays();
      });
      sl.addEventListener('change', () => renderPhotoBatchCards());
    });

    listEl.querySelectorAll('button[data-gt-fly]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.gtFly);
        const it = state.photoBatch[idx];
        if (!it) return;
        state.previewPhotoBatchIdx = idx;
        renderMapOverlays();
        map.flyTo([it.assignedLat, it.assignedLon], 15, { duration: 0.6 });
      });
    });

    listEl.querySelectorAll('button[data-gt-dl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const it = state.photoBatch[Number(btn.dataset.gtDl)];
        const tLabel = target ? target.name : (it.globalTarget ? it.globalTarget.targetName : 'geoData');
        try {
          const taggedUrl = window.PhotoExifEngine.writeGpsExifToJpeg(
            it.jpegDataUrl,
            it.assignedLat,
            it.assignedLon,
            it.assignedEle,
            `${tLabel} - Km ${it.assignedDistKm}`
          );
          const fname = (it.exif.fileName || 'foto.jpg').replace(/\.[^.]+$/, '') + '_geo.jpg';
          window.PhotoExifEngine.downloadDataUrl(taggedUrl, fname);
          toast(`Foto descargada con GPS EXIF (${it.assignedLat.toFixed(4)}, ${it.assignedLon.toFixed(4)}).`);
        } catch (err) {
          toast('Error escribiendo EXIF: ' + err.message);
        }
      });
    });

    listEl.querySelectorAll('button[data-gt-rm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.photoBatch.splice(Number(btn.dataset.gtRm), 1);
        state.previewPhotoBatchIdx = null;
        renderPhotoBatchCards();
        renderMapOverlays();
      });
    });
  }

  async function applyPhotoBatchToActiveRoute() {
    if (state.photoBatch.length === 0) return;
    const route = getActiveRoute();
    const createPois = $('chkAutoCreatePois') ? $('chkAutoCreatePois').checked : true;
    const createComments = $('chkAutoCreateComments') ? $('chkAutoCreateComments').checked : true;
    if (!createPois && !createComments) {
      return toast('Marca al menos una opción (crear POIs o comentarios).');
    }

    const activeExec = route ? getActiveExecution(route) : null;
    const batchSnapshot = [...state.photoBatch];
    const targetDesc = route
      ? (activeExec ? `el recorrido «${activeExec.name}»` : `la ruta «${route.name}»`)
      : 'las rutas / recorridos correspondientes';
    if (!confirm(`Se van a procesar ${batchSnapshot.length} foto(s) y añadir nuevos puntos/comentarios en ${targetDesc}.\n\nEste proceso puede añadir muchos puntos nuevos y tardar unos instantes (podrás cancelar en cualquier momento).\n\n¿Continuar?`)) {
      return;
    }

    const author = ($('geotagAuthorInput') && $('geotagAuthorInput').value.trim()) || getDefaultAuthorName();
    const today = new Date().toLocaleDateString('es-ES');
    const prog = createAsyncProgressController({
      title: '📷 Añadiendo fotos geoetiquetadas',
      subtitle: 'Puedes cancelar en cualquier momento.'
    });

    const addedRecords = [];
    const processedIndices = new Set();
    const touchedTargets = new Set();
    let appliedCount = 0;

    const rollbackAdded = () => {
      for (let k = addedRecords.length - 1; k >= 0; k--) {
        const rec = addedRecords[k];
        if (rec.isExec && rec.execId) {
          const exList = state.routeExecutionsByRoute[rec.routeId];
          const ex = Array.isArray(exList) ? exList.find((x) => x.id === rec.execId) : null;
          if (ex) {
            if (rec.poiId && Array.isArray(ex.pois)) ex.pois = ex.pois.filter((p) => p.id !== rec.poiId);
            if (rec.cmtId && Array.isArray(ex.comments)) ex.comments = ex.comments.filter((c) => c.id !== rec.cmtId);
          }
        } else {
          if (rec.poiId && Array.isArray(state.userPoisByRoute[rec.routeId])) {
            state.userPoisByRoute[rec.routeId] = state.userPoisByRoute[rec.routeId].filter((p) => p.id !== rec.poiId);
          }
          if (rec.cmtId && Array.isArray(state.userCommentsByRoute[rec.routeId])) {
            state.userCommentsByRoute[rec.routeId] = state.userCommentsByRoute[rec.routeId].filter((c) => c.id !== rec.cmtId);
          }
        }
      }
    };

    for (let idx = 0; idx < batchSnapshot.length; idx++) {
      if (prog.isCancelled()) break;
      const it = batchSnapshot[idx];
      let targetRoute = route;
      let targetExec = activeExec;
      let isExec = Boolean(activeExec);

      if (!route) {
        const gt = it.globalTarget;
        if (!gt || !gt.routeId) {
          prog.update(idx + 1, batchSnapshot.length, `– ${it.exif.fileName || `Foto ${idx + 1}`} (sin destino)`);
          continue;
        }
        targetRoute = getRouteById(gt.routeId);
        if (!targetRoute) {
          prog.update(idx + 1, batchSnapshot.length, `– ${it.exif.fileName || `Foto ${idx + 1}`} (ruta no encontrada)`);
          continue;
        }
        const execList = Array.isArray(state.routeExecutionsByRoute[targetRoute.id]) ? state.routeExecutionsByRoute[targetRoute.id] : [];
        targetExec = gt.isExec && gt.execId ? execList.find((ex) => ex.id === gt.execId) : null;
        isExec = Boolean(targetExec);
      }

      const targetName = targetExec ? (targetExec.name || targetRoute.name) : targetRoute.name;
      if (targetExec) {
        if (createPois && !Array.isArray(targetExec.pois)) targetExec.pois = [];
        if (createComments && !Array.isArray(targetExec.comments)) targetExec.comments = [];
      } else {
        if (createPois && !state.userPoisByRoute[targetRoute.id]) state.userPoisByRoute[targetRoute.id] = [];
        if (createComments && !state.userCommentsByRoute[targetRoute.id]) state.userCommentsByRoute[targetRoute.id] = [];
      }

      const updatedExif = {
        ...it.exif,
        lat: it.assignedLat,
        lon: it.assignedLon,
        altitude: it.assignedEle,
        hasGps: true,
        geotaggedFromRoute: targetName
      };
      const cleanTitle = (it.exif.fileName || `Foto ${idx + 1}`).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      const distKmStr =
        it.assignedDistKm !== undefined && it.assignedDistKm !== null && it.assignedDistKm !== '' && Number.isFinite(Number(it.assignedDistKm))
          ? String(it.assignedDistKm)
          : getNearestDistKmLabel(targetRoute, it.assignedLat, it.assignedLon);
      const shortPoiName = `I_${distKmStr}`;
      const exifLine = window.PhotoExifEngine.formatExifLine(updatedExif);
      const nowMs = Date.now();
      let newPoiId = null;
      let newCmtId = null;

      if (createPois) {
        newPoiId = 'geo-poi-' + nowMs.toString(36) + '-' + idx + '-' + Math.random().toString(36).slice(2, 5);
        const newPoiObj = {
          id: newPoiId,
          name: shortPoiName,
          category: 'mirador',
          lat: it.assignedLat,
          lon: it.assignedLon,
          description: `📷 ${cleanTitle} · Foto${!route ? ' de observación' : ''} geolocalizada automáticamente sobre «${targetName}» (${it.matchMethod}). ${exifLine}`,
          author,
          photo: it.thumbDataUrl,
          exif: updatedExif,
          isUserPoi: true,
          createdAt: nowMs,
          updatedAt: nowMs,
          comments: [{ author, date: it.exif.dateFormatted ? it.exif.dateFormatted.split(',')[0] : today, text: `📷 ${cleanTitle}` }]
        };
        if (targetExec) targetExec.pois.push(newPoiObj);
        else state.userPoisByRoute[targetRoute.id].push(newPoiObj);
      }

      if (createComments) {
        newCmtId = 'geo-cmt-' + nowMs.toString(36) + '-' + idx + '-' + Math.random().toString(36).slice(2, 5);
        const newCmtObj = {
          id: newCmtId,
          author,
          tag: !route ? 'Observación foto' : 'Foto en ruta',
          date: it.exif.dateFormatted ? it.exif.dateFormatted.split(',')[0] : today,
          text: `Foto «${cleanTitle}» capturada en el Km ${distKmStr} (${it.assignedLat.toFixed(5)}, ${it.assignedLon.toFixed(5)} · ${it.assignedEle} m).`,
          photo: it.thumbDataUrl,
          exif: updatedExif,
          isUserComment: true
        };
        if (targetExec) targetExec.comments.unshift(newCmtObj);
        else state.userCommentsByRoute[targetRoute.id].unshift(newCmtObj);
      }

      markRouteModified(targetRoute.id);
      addedRecords.push({
        isExec,
        routeId: targetRoute.id,
        execId: targetExec ? targetExec.id : null,
        poiId: newPoiId,
        cmtId: newCmtId
      });
      processedIndices.add(idx);
      appliedCount++;
      touchedTargets.add(`${isExec ? 'exec' : 'route'}:${targetRoute.id}:${targetExec ? targetExec.id : ''}`);
      prog.update(idx + 1, batchSnapshot.length, `✓ ${shortPoiName} (${cleanTitle}) → ${targetName}`);
      await new Promise((r) => setTimeout(r, 10));
    }

    const wasCancelled = prog.isCancelled();
    prog.close();

    if (wasCancelled) {
      if (addedRecords.length > 0) {
        const shouldRollback = confirm(
          `Proceso cancelado (${appliedCount} de ${batchSnapshot.length} foto(s) añadidas).\n\n` +
          `Pulsa Aceptar para QUITAR los ${appliedCount} punto(s)/comentario(s) añadidos en esta exportación.\n` +
          `Pulsa Cancelar para DEJARLOS guardados y salir.`
        );
        if (shouldRollback) {
          rollbackAdded();
          savePersistedState();
          renderMapOverlays();
          renderRoutesList();
          renderUnifiedPoisOnMap();
          if (route) {
            if (activeExec) refreshActiveExecutionViews(route, activeExec);
            else refreshActiveRouteViews();
          } else {
            renderRouteDetail(null);
          }
          toast(`Exportación cancelada: se retiraron los ${appliedCount} punto(s) añadidos.`);
          return;
        }
      }
      state.photoBatch = batchSnapshot.filter((_, i) => !processedIndices.has(i));
      state.previewPhotoBatchIdx = null;
      savePersistedState();
      renderMapOverlays();
      renderRoutesList();
      renderUnifiedPoisOnMap();
      if (route) {
        if (activeExec) refreshActiveExecutionViews(route, activeExec);
        else refreshActiveRouteViews();
      } else {
        renderRouteDetail(null);
      }
      toast(`Exportación cancelada: se conservaron ${appliedCount} punto(s) añadidos.`);
      return;
    }

    if (appliedCount === 0) {
      return toast('Ninguna foto tiene una ruta o recorrido destino válido.');
    }

    state.photoBatch = [];
    state.previewPhotoBatchIdx = null;
    savePersistedState();
    renderMapOverlays();
    if (!route) {
      renderRoutesList();
      renderUnifiedPoisOnMap();
      renderRouteDetail(null);
      toast(`¡${appliedCount} foto(s) asignadas como observación a ${touchedTargets.size} ruta(s)/recorrido(s)!`);
      return;
    }
    if (activeExec) {
      toast(`¡${appliedCount} foto(s) añadidas al recorrido con sus metadatos GPS EXIF!`);
      refreshActiveExecutionViews(route, activeExec);
    } else {
      toast(`¡${appliedCount} foto(s) añadidas a la ruta con sus metadatos GPS EXIF!`);
      const updated = getActiveRoute();
      renderRoutesList();
      renderRouteDetail(updated);
      renderRouteOnMap(updated, false);
      chart.setData(updated.analyzed, updated.pois, state.follow.progress ? state.follow.progress.index : null);
    }
    switchTab('detail');
  }

  /* ========================================================================
     TAB 4: Follow Route ("Alturas que quedan") & GPS Recorder
     ======================================================================== */

  /* ========================================================================
     Offline Map Tiles UI (Ruta activa + Ajustes)
     ======================================================================== */

  function parseZoomPreset(presetStr) {
    const parts = String(presetStr || '12-15').split('-').map(Number);
    return {
      minZoom: Number.isFinite(parts[0]) ? parts[0] : 12,
      maxZoom: Number.isFinite(parts[1]) ? parts[1] : 15
    };
  }

  async function refreshDetailOfflineBox(route) {
    const box = $('detailOfflineBox');
    if (!box || !route || !window.OfflineTilesEngine) return;
    const eng = window.OfflineTilesEngine;
    const layerKey = activeTileKey || 'osm';
    const layerCfg = eng.LAYER_CONFIGS[layerKey] || eng.LAYER_CONFIGS.osm;
    const { minZoom, maxZoom } = parseZoomPreset(state.offlineSettings.zoomPreset);
    const buf = state.offlineSettings.bufferMeters || 600;
    const est = eng.estimateDownloadMB(route.track, layerKey, minZoom, maxZoom, buf);
    const existing = await eng.getPackage(route.id, layerKey);
    const isDownloadingThis = state.offlineDownload.active && state.offlineDownload.routeId === route.id;

    if (isDownloadingThis) {
      box.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:5px">
          <span style="font-size:11.5px;font-weight:700;color:var(--accent-pine)">📥 Descargando mapa (${escapeHtml(layerCfg.name)})...</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btnCancelOfflineDl" style="padding:2px 6px;font-size:11px;color:#dc2626">✕ Cancelar</button>
        </div>
        <div class="offline-progress-track"><div class="offline-progress-fill" id="detailOfflineProgFill" style="width:0%"></div></div>
        <div class="mono" id="detailOfflineProgText" style="font-size:10.5px;color:var(--ink-muted);margin-top:4px">Preparando teselas...</div>`;
      const cancelBtn = $('btnCancelOfflineDl');
      if (cancelBtn) {
        cancelBtn.addEventListener('click', () => {
          if (state.offlineDownload.abortController) state.offlineDownload.abortController.abort();
        });
      }
      return;
    }

    if (!box.isConnected) return;
    if (existing) {
      const mb = (existing.bytes / (1024 * 1024)).toFixed(2);
      box.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
          <strong style="font-size:11.5px;color:var(--accent-pine)" data-help="${existing.tileCount} teselas · ${mb} MB · z${existing.minZoom}–${existing.maxZoom} (${escapeAttr(existing.layerName)})${existing.partial ? ' parcial' : ''}.">✓ Offline (${mb} MB)</strong>
          <div style="display:flex;gap:4px">
            <button type="button" class="btn btn-secondary btn-sm" id="btnDetailOfflineDownload" style="padding:3px 7px;font-size:11px" data-help="Actualizar mapa offline guardado para esta ruta.">↻</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btnDetailOfflineDelete" style="padding:3px 7px;font-size:11px;color:var(--accent-danger)" data-help="Borrar mapa offline de esta ruta.">🗑</button>
          </div>
        </div>`;
      const dlBtn = $('btnDetailOfflineDownload');
      const delBtn = $('btnDetailOfflineDelete');
      if (dlBtn) dlBtn.addEventListener('click', () => startOfflineDownloadForRoute(route));
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          await eng.deletePackage(existing.key);
          toast(`Mapa offline de «${route.name}» eliminado.`);
          refreshDetailOfflineBox(route);
          renderOfflineSettingsPanel();
        });
      }
    } else {
      box.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
          <strong style="font-size:11.5px" data-help="Descarga el mapa (${escapeAttr(layerCfg.name)}) alrededor de esta ruta para navegar sin cobertura: ~${est.estimatedMB.toFixed(1)} MB (${est.tileCount} teselas, z${minZoom}–${maxZoom}). Límite: ${state.offlineSettings.maxMB} MB.">🗺 Offline (~${est.estimatedMB.toFixed(1)} MB)</strong>
          <button type="button" class="btn btn-primary btn-sm" id="btnDetailOfflineDownload" style="padding:4px 9px;font-size:11px" data-help="Descargar mapa offline para usar esta ruta sin conexión.">📥 Bajar</button>
        </div>`;
      const dlBtn = $('btnDetailOfflineDownload');
      if (dlBtn) dlBtn.addEventListener('click', () => startOfflineDownloadForRoute(route));
    }
  }

  async function startOfflineDownloadForRoute(route) {
    if (!route || !window.OfflineTilesEngine) return;
    if (state.offlineDownload.active) {
      return toast('Ya hay una descarga de mapa offline en curso.');
    }
    const eng = window.OfflineTilesEngine;
    const layerKey = activeTileKey || 'osm';
    const { minZoom, maxZoom } = parseZoomPreset(state.offlineSettings.zoomPreset);
    const bufferMeters = state.offlineSettings.bufferMeters || 600;
    const maxTotalMB = state.offlineSettings.maxMB || 100;

    const ac = new AbortController();
    state.offlineDownload = { active: true, abortController: ac, routeId: route.id };
    refreshDetailOfflineBox(route);

    try {
      const res = await eng.downloadRouteTiles({
        route,
        layerKey,
        minZoom,
        maxZoom,
        bufferMeters,
        maxTotalMB,
        signal: ac.signal,
        onProgress: ({ done, total, pkgBytes, failed }) => {
          const pct = Math.min(100, Math.round((done / Math.max(1, total)) * 100));
          const fill = $('detailOfflineProgFill');
          const txt = $('detailOfflineProgText');
          if (fill) fill.style.width = `${pct}%`;
          if (txt) {
            txt.textContent = `${done}/${total} teselas (${pct}%) · ${(pkgBytes / (1024 * 1024)).toFixed(2)} MB${failed ? ` · ${failed} omit.` : ''}`;
          }
        }
      });

      if (res.aborted) {
        toast(`Descarga cancelada (${res.savedCount} teselas guardadas).`);
      } else if (res.hitLimit) {
        toast(`⚠ Límite local de ${maxTotalMB} MB alcanzado (${res.savedCount}/${res.totalPlanned} teselas). Aumenta el límite en Ajustes.`);
      } else {
        toast(`✓ Mapa offline guardado (${res.savedCount} teselas, ${(res.bytes / (1024 * 1024)).toFixed(2)} MB).`);
      }
    } catch (err) {
      toast('Error descargando mapa offline: ' + (err.message || err));
    } finally {
      state.offlineDownload = { active: false, abortController: null, routeId: null };
      const cur = getActiveRoute();
      if (cur) refreshDetailOfflineBox(cur);
      renderOfflineSettingsPanel();
    }
  }

  async function renderOfflineSettingsPanel() {
    if (!window.OfflineTilesEngine) return;
    if ($('offlineMaxMbSelect')) $('offlineMaxMbSelect').value = String(state.offlineSettings.maxMB || 100);
    if ($('offlineZoomPresetSelect')) $('offlineZoomPresetSelect').value = state.offlineSettings.zoomPreset || '12-15';
    if ($('offlineBufferSelect')) $('offlineBufferSelect').value = String(state.offlineSettings.bufferMeters || 600);

    const stats = await window.OfflineTilesEngine.getStorageStats();
    const maxMB = state.offlineSettings.maxMB || 100;
    const pct = Math.min(100, Math.round((stats.totalMB / Math.max(1, maxMB)) * 100));

    if ($('offlineStorageUsageText')) {
      $('offlineStorageUsageText').textContent = `${stats.totalMB.toFixed(2)} MB / ${maxMB} MB (${stats.tileCount} teselas)`;
    }
    const barFill = $('offlineStorageBarFill');
    if (barFill) {
      barFill.style.width = `${pct}%`;
      barFill.classList.toggle('warn', pct >= 70 && pct < 92);
      barFill.classList.toggle('full', pct >= 92);
    }

    const list = $('offlinePackagesList');
    if (!list) return;
    if (!stats.packages.length) {
      list.innerHTML = '<div style="font-size:11.5px;color:var(--ink-muted)">Todavía no hay mapas offline guardados. Abre una ruta en <strong>Ruta activa</strong> y pulsa <strong>📥 Bajar offline</strong>.</div>';
      return;
    }

    list.innerHTML = stats.packages
      .map((p) => {
        const mb = ((p.bytes || 0) / (1024 * 1024)).toFixed(2);
        return `
          <div class="offline-pkg-row">
            <div style="min-width:0;flex:1">
              <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(p.routeName)}</div>
              <div class="mono" style="font-size:10.5px;color:var(--ink-muted)">${escapeHtml(p.layerName)} · ${p.tileCount} teselas · ${mb} MB</div>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-del-offline-pkg="${escapeAttr(p.key)}" style="padding:2px 6px;color:var(--accent-danger)" title="Borrar mapa offline">🗑</button>
          </div>`;
      })
      .join('');

    list.querySelectorAll('[data-del-offline-pkg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await window.OfflineTilesEngine.deletePackage(btn.dataset.delOfflinePkg);
        toast('Mapa offline borrado.');
        renderOfflineSettingsPanel();
        const active = getActiveRoute();
        if (active) refreshDetailOfflineBox(active);
      });
    });
  }

  function syncGpsSettingsUI() {
    const { sampleMode, autoPause } = state.gpsSettings;
    if ($('recSampleModeSelect')) $('recSampleModeSelect').value = sampleMode;
    if ($('settingsSampleModeSelect')) $('settingsSampleModeSelect').value = sampleMode;
    if ($('chkRecAutoPause')) $('chkRecAutoPause').checked = Boolean(autoPause);
    if ($('chkSettingsAutoPause')) $('chkSettingsAutoPause').checked = Boolean(autoPause);
    if (typeof syncChronologyUI === 'function') syncChronologyUI();
  }

  /* ========================================================================
     Health & Biometrics Controller (BLE Heart Rate + Mi Fitness / TCX/GPX/CSV)
     ======================================================================== */

  const blePickerState = {
    devices: [], // [{ key, name, id, protocol, deviceObj, isSavedOnly }]
    pickedKey: null
  };

  function updateBleHrUI() {
    const btn = $('btnConnectBleHr');
    const pill = $('bleHrLivePill');
    const statusBox = $('bleSelectedStatusBox');

    if (btn) {
      btn.textContent = state.bleHr.connected
        ? `❤️ Desconectar`
        : '❤️ Auto BLE';
    }
    if (pill) {
      if (state.bleHr.connected) {
        pill.style.display = 'inline-flex';
        const batt = Number.isFinite(state.bleHr.batteryPct) ? ` · 🔋${state.bleHr.batteryPct}%` : '';
        pill.textContent = Number.isFinite(state.bleHr.currentBpm)
          ? `❤️ ${state.bleHr.currentBpm} lpm${batt}`
          : `❤️ Conectado${batt}`;
      } else {
        pill.style.display = 'none';
      }
    }

    if (statusBox) {
      if (state.bleHr.connected) {
        const bpmStr = Number.isFinite(state.bleHr.currentBpm) ? ` · <strong class="mono" style="color:#fb7185">${state.bleHr.currentBpm} lpm</strong>` : '';
        const battStr = Number.isFinite(state.bleHr.batteryPct) ? ` · 🔋${state.bleHr.batteryPct}%` : '';
        const protoStr = state.bleHr.protocol ? ` <span style="opacity:.75">(${escapeHtml(state.bleHr.protocol)})</span>` : '';
        statusBox.className = 'ble-selected-status is-connected';
        statusBox.innerHTML = `
          <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">❤️ <strong>${escapeHtml(state.bleHr.deviceName || 'Sensor BLE')}</strong>${bpmStr}${battStr}${protoStr}</span>
          <button type="button" class="btn btn-danger btn-sm route-card-foot-btn" id="btnDisconnectBleSettings" style="flex-shrink:0" data-help="Desconecta el sensor Bluetooth actual.">Desconectar</button>`;
        const discBtn = $('btnDisconnectBleSettings');
        if (discBtn) discBtn.addEventListener('click', () => disconnectBleHeartRate(false));
      } else if (state.bleHr.savedDevice && state.bleHr.savedDevice.name) {
        const sd = state.bleHr.savedDevice;
        statusBox.className = 'ble-selected-status is-saved';
        statusBox.innerHTML = `
          <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">📡 <strong>${escapeHtml(sd.name)}</strong> <span style="opacity:.7">(en espera)</span></span>
          <div style="display:flex;gap:4px;flex-shrink:0">
            <button type="button" class="btn btn-secondary btn-sm route-card-foot-btn" id="btnReconnectSavedBle" data-help="Reconectar con este sensor Bluetooth.">Conectar</button>
            <button type="button" class="btn btn-ghost btn-sm route-card-foot-btn" id="btnForgetSavedBle" style="color:var(--accent-danger)" data-help="Quitar este sensor Bluetooth seleccionado.">✕</button>
          </div>`;
        const recBtn = $('btnReconnectSavedBle');
        if (recBtn) {
          recBtn.addEventListener('click', async () => {
            if (isNativeBleAvailable() && sd.id) {
              await connectNativeBleAddress(sd.id, sd.name);
              return;
            }
            const known = window.HealthEngine && window.HealthEngine.getAvailableBleDevices
              ? await window.HealthEngine.getAvailableBleDevices()
              : [];
            const match = known.find((d) => (sd.id && d.id === sd.id) || (d.name && d.name === sd.name));
            if (match) {
              await connectBleHeartRateWithOptions({ existingDevice: match });
            } else {
              await connectBleHeartRateWithOptions({ acceptAll: true, includeLegacy: true });
            }
          });
        }
        const forgetBtn = $('btnForgetSavedBle');
        if (forgetBtn) {
          forgetBtn.addEventListener('click', () => disconnectBleHeartRate(true));
        }
      } else {
        statusBox.className = 'ble-selected-status';
        statusBox.innerHTML = `<span>📡 Sin sensor Bluetooth seleccionado</span>`;
      }
    }
  }

  async function refreshBleDevicesList() {
    const wrap = $('bleDevicesList');
    if (!wrap || !window.HealthEngine || !window.HealthEngine.getAvailableBleDevices) return;
    const devices = await window.HealthEngine.getAvailableBleDevices();
    if (!devices || devices.length === 0) {
      wrap.innerHTML = '';
      return;
    }
    wrap.innerHTML = devices
      .map((d, idx) => {
        const isCur = state.bleHr.connected && ((state.bleHr.deviceId && d.id === state.bleHr.deviceId) || state.bleHr.deviceName === d.name);
        return `
        <div class="ble-device-row">
          <span>📡 <strong>${escapeHtml(d.name || 'Dispositivo BLE')}</strong>${isCur ? ' <span style="color:#22c55e">●</span>' : ''}</span>
          <button type="button" class="btn ${isCur ? 'btn-danger' : 'btn-secondary'} btn-sm route-card-foot-btn" data-ble-known-idx="${idx}">${isCur ? 'Desconectar' : 'Conectar'}</button>
        </div>`;
      })
      .join('');
    wrap.querySelectorAll('button[data-ble-known-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dev = devices[Number(btn.dataset.bleKnownIdx)];
        if (!dev) return;
        const isCur = state.bleHr.connected && ((state.bleHr.deviceId && dev.id === state.bleHr.deviceId) || state.bleHr.deviceName === dev.name);
        if (isCur) disconnectBleHeartRate(false);
        else connectBleHeartRateWithOptions({ existingDevice: dev });
      });
    });
  }

  function isNativeBleAvailable() {
    const b = getNativeBridge();
    return Boolean(b && typeof b.isNativeBleAvailable === 'function' && b.isNativeBleAvailable());
  }

  window.__onNativeBleBpm = (bpm, batteryPct) => {
    const val = Number(bpm);
    if (!Number.isFinite(val) || val < 30 || val > 240) return;
    state.bleHr.connected = true;
    state.bleHr.currentBpm = Math.round(val);
    state.bleHr.lastBpmAt = Date.now();
    if (Number.isFinite(Number(batteryPct)) && Number(batteryPct) >= 0) {
      state.bleHr.batteryPct = Math.round(Number(batteryPct));
    }
    updateBleHrUI();
    renderLiveTelemetryDrawer();
  };

  window.__onNativeBleDisconnected = (devName) => {
    const keepSaved = state.bleHr.savedDevice;
    state.bleHr = {
      connected: false,
      deviceName: '',
      deviceId: '',
      protocol: '',
      batteryPct: null,
      currentBpm: null,
      lastBpmAt: 0,
      savedDevice: keepSaved
    };
    updateBleHrUI();
    refreshBleDevicesList();
    renderLiveTelemetryDrawer();
    toast(`Sensor Bluetooth «${devName || 'BLE'}» desconectado.`);
  };

  async function disconnectBleHeartRate(forgetSaved = false) {
    const prevSaved = forgetSaved ? null : state.bleHr.savedDevice;
    state.bleHr = {
      connected: false,
      deviceName: '',
      deviceId: '',
      protocol: '',
      batteryPct: null,
      currentBpm: null,
      lastBpmAt: 0,
      savedDevice: prevSaved
    };
    if (forgetSaved) savePersistedState();
    updateBleHrUI();
    renderLiveTelemetryDrawer();
    const nb = getNativeBridge();
    if (nb && typeof nb.disconnectNativeBluetooth === 'function') {
      try { nb.disconnectNativeBluetooth(); } catch (_) {}
    }
    if (window.HealthEngine && window.HealthEngine.disconnectHeartRateMonitor) {
      await window.HealthEngine.disconnectHeartRateMonitor();
    }
    refreshBleDevicesList();
    toast(forgetSaved ? 'Sensor Bluetooth eliminado.' : 'Sensor Bluetooth desconectado.');
  }

  async function connectNativeBleAddress(address, fallbackName = 'Sensor Bluetooth') {
    const nb = getNativeBridge();
    if (!nb || typeof nb.connectNativeBluetooth !== 'function') return false;
    toast(`Conectando con «${fallbackName}»…`, 2500);
    const res = await callNativeAsync((cbId) => nb.connectNativeBluetooth(String(address || ''), cbId), 15000);
    if (!res || !res.ok) {
      toast('Error Bluetooth: ' + ((res && res.error) || 'No se pudo conectar'), 3800);
      return false;
    }
    state.bleHr.connected = true;
    state.bleHr.deviceName = res.name || fallbackName;
    state.bleHr.deviceId = res.id || address;
    state.bleHr.protocol = res.protocol || 'Bluetooth';
    state.bleHr.batteryPct = Number.isFinite(Number(res.batteryPct)) ? Number(res.batteryPct) : null;
    state.bleHr.savedDevice = {
      name: state.bleHr.deviceName,
      id: state.bleHr.deviceId,
      protocol: state.bleHr.protocol
    };
    savePersistedState();
    updateBleHrUI();
    toast(`❤️ Conectado a «${state.bleHr.deviceName}» (${state.bleHr.protocol}).`);
    return true;
  }

  async function connectBleHeartRateWithOptions(options = {}) {
    if (isNativeBleAvailable()) {
      if (options.nativeAddress) {
        return connectNativeBleAddress(options.nativeAddress, options.nativeName || 'Sensor Bluetooth');
      }
      await openBlePickerModal();
      return false;
    }
    if (!window.HealthEngine) return false;
    if (!window.HealthEngine.isBleSupported()) {
      toast('Tu navegador no soporta Web Bluetooth (usa Chrome en Android o importa GPX/TCX).', 3200);
      return false;
    }
    try {
      toast(
        options.acceptAll || options.includeLegacy
          ? 'Conectando sensor Bluetooth (BLE + relojes/cintas antiguos)...'
          : 'Buscando sensor de pulso BLE...',
        2400
      );
      const info = await window.HealthEngine.connectHeartRateMonitor(
        (bpm, atMs) => {
          state.bleHr.currentBpm = bpm;
          state.bleHr.lastBpmAt = atMs;
          if (window.HealthEngine.getBleBatteryPct) {
            state.bleHr.batteryPct = window.HealthEngine.getBleBatteryPct();
          }
          updateBleHrUI();
          renderLiveTelemetryDrawer();
        },
        (devName) => {
          const keepSaved = state.bleHr.savedDevice;
          state.bleHr = {
            connected: false,
            deviceName: '',
            deviceId: '',
            protocol: '',
            batteryPct: null,
            currentBpm: null,
            lastBpmAt: 0,
            savedDevice: keepSaved
          };
          updateBleHrUI();
          refreshBleDevicesList();
          renderLiveTelemetryDrawer();
          toast(`Sensor Bluetooth «${devName}» desconectado.`);
        },
        options
      );
      state.bleHr.connected = true;
      state.bleHr.deviceName = info.name;
      state.bleHr.deviceId = info.id || '';
      state.bleHr.protocol = info.protocol || 'BLE';
      state.bleHr.batteryPct = Number.isFinite(info.batteryPct) ? info.batteryPct : null;
      state.bleHr.savedDevice = { name: info.name, id: info.id || '', protocol: info.protocol || 'BLE' };
      savePersistedState();
      updateBleHrUI();
      refreshBleDevicesList();
      toast(`❤️ Conectado a «${info.name}» (${state.bleHr.protocol}).`);
      return true;
    } catch (err) {
      if (err && err.name !== 'NotFoundError') {
        toast('Error Bluetooth: ' + (err.message || err), 3800);
      }
      return false;
    }
  }

  async function connectClassicSerialHeartRate() {
    if (!window.HealthEngine || !window.HealthEngine.connectClassicSerialHr) return false;
    try {
      const info = await window.HealthEngine.connectClassicSerialHr(
        (bpm, atMs) => {
          state.bleHr.currentBpm = bpm;
          state.bleHr.lastBpmAt = atMs;
          updateBleHrUI();
          renderLiveTelemetryDrawer();
        },
        (devName) => {
          const keepSaved = state.bleHr.savedDevice;
          state.bleHr = {
            connected: false,
            deviceName: '',
            deviceId: '',
            protocol: '',
            batteryPct: null,
            currentBpm: null,
            lastBpmAt: 0,
            savedDevice: keepSaved
          };
          updateBleHrUI();
          renderLiveTelemetryDrawer();
          toast(`Sensor «${devName}» desconectado.`);
        }
      );
      state.bleHr.connected = true;
      state.bleHr.deviceName = info.name;
      state.bleHr.deviceId = info.id || 'serial-spp';
      state.bleHr.protocol = info.protocol || 'BT Clásico SPP';
      state.bleHr.savedDevice = { name: info.name, id: info.id || 'serial-spp', protocol: state.bleHr.protocol };
      savePersistedState();
      updateBleHrUI();
      toast(`❤️ Conectado a «${info.name}».`);
      return true;
    } catch (err) {
      if (err && err.name !== 'NotFoundError') {
        toast('Error BT Clásico: ' + (err.message || err), 3600);
      }
      return false;
    }
  }

  async function toggleBleHeartRate() {
    if (state.bleHr.connected) {
      await disconnectBleHeartRate(false);
      return;
    }
    if (isNativeBleAvailable()) {
      if (state.bleHr.savedDevice && state.bleHr.savedDevice.id) {
        const ok = await connectNativeBleAddress(state.bleHr.savedDevice.id, state.bleHr.savedDevice.name);
        if (ok) return;
      }
      await openBlePickerModal();
      return;
    }
    if (!window.HealthEngine) return;
    await connectBleHeartRateWithOptions({ acceptAll: false, includeLegacy: false });
  }

  function renderBlePickerModal() {
    const statusEl = $('blePickerStatusBanner');
    const listEl = $('blePickerList');
    const serialBtn = $('btnBlePickerSerial');
    const chooseBtn = $('btnBlePickerChoose');
    const nativeBle = isNativeBleAvailable();
    const bleSupported = nativeBle || Boolean(window.HealthEngine && window.HealthEngine.isBleSupported && window.HealthEngine.isBleSupported());
    const serialSupported = !nativeBle && Boolean(window.HealthEngine && window.HealthEngine.isSerialSupported && window.HealthEngine.isSerialSupported());

    if (serialBtn) serialBtn.style.display = serialSupported ? '' : 'none';

    if (statusEl) {
      if (state.bleHr.connected) {
        const bpmTxt = Number.isFinite(state.bleHr.currentBpm) ? ` · ${state.bleHr.currentBpm} lpm` : '';
        statusEl.innerHTML = `❤️ Conectado ahora: <strong>${escapeHtml(state.bleHr.deviceName)}</strong>${bpmTxt}`;
      } else if (!bleSupported) {
        statusEl.innerHTML = `⚠️ Este navegador no expone Web Bluetooth directamente (disponible en Chrome / Samsung Internet o APK Android).`;
      } else if (nativeBle) {
        statusEl.innerHTML = `📡 Bluetooth Android activo (BLE + relojes/cintas Clásico emparejados). Pulsa <strong>Buscar nuevos</strong> o elige uno.`;
      } else {
        statusEl.innerHTML = `📡 Selecciona un sensor de la lista o pulsa <strong>Buscar nuevos</strong> para escanear BLE y relojes/cintas antiguos.`;
      }
    }

    if (!listEl) return;
    if (blePickerState.devices.length === 0) {
      listEl.innerHTML = `
        <div class="ble-picker-empty">
          No hay dispositivos Bluetooth detectados en la lista.<br />
          Activa el Bluetooth y «Compartir FC» en tu reloj o cinta pectoral, y pulsa <strong>Buscar nuevos</strong> o <strong>Elegir</strong>.
        </div>`;
    } else {
      listEl.innerHTML = blePickerState.devices
        .map((d) => {
          const isPicked = blePickerState.pickedKey === d.key;
          const isConn = state.bleHr.connected && ((state.bleHr.deviceId && d.id === state.bleHr.deviceId) || state.bleHr.deviceName === d.name);
          return `
            <div class="ble-picker-item ${isPicked ? 'is-picked' : ''}" data-ble-pick="${escapeAttr(d.key)}" role="option" aria-selected="${isPicked ? 'true' : 'false'}">
              <div style="min-width:0">
                <div style="font-weight:700;color:var(--ink-primary)">${isConn ? '❤️ ' : '📡 '}${escapeHtml(d.name)}</div>
                <div style="font-size:10.5px;color:var(--ink-muted)">${escapeHtml(d.protocol || 'Bluetooth BLE')}${isConn ? ' · Conectado' : d.isSavedOnly ? ' · Guardado' : ''}</div>
              </div>
              <span style="font-size:12px;font-weight:800;color:var(--accent-pine)">${isPicked ? '✓' : ''}</span>
            </div>`;
        })
        .join('');

      listEl.querySelectorAll('[data-ble-pick]').forEach((row) => {
        row.addEventListener('click', () => {
          blePickerState.pickedKey = row.dataset.blePick;
          renderBlePickerModal();
        });
      });
    }

    if (chooseBtn) {
      chooseBtn.textContent = blePickerState.pickedKey ? '✓ Elegir y conectar' : '✓ Elegir';
    }
  }

  async function openBlePickerModal() {
    const modal = $('blePickerModal');
    if (!modal) return;

    const merged = [];
    const seen = new Set();
    const pushItem = (item) => {
      if (!item || !item.key || seen.has(item.key)) return;
      seen.add(item.key);
      merged.push(item);
    };

    // 1. Previously authorized Web Bluetooth devices
    if (!isNativeBleAvailable() && window.HealthEngine && window.HealthEngine.getAvailableBleDevices) {
      const known = await window.HealthEngine.getAvailableBleDevices();
      known.forEach((d, idx) => {
        pushItem({
          key: d.id || `known-${idx}-${d.name || 'ble'}`,
          name: d.name || 'Sensor Bluetooth',
          id: d.id || '',
          protocol: 'BLE autorizado',
          deviceObj: d,
          isSavedOnly: false
        });
      });
    }

    // 2. Keep any session-scanned devices
    blePickerState.devices.forEach((d) => {
      if (d.deviceObj || d.isNative) pushItem(d);
    });

    // 3. Include currently connected or saved device
    if (state.bleHr.connected && state.bleHr.deviceName) {
      pushItem({
        key: state.bleHr.deviceId || `conn-${state.bleHr.deviceName}`,
        name: state.bleHr.deviceName,
        id: state.bleHr.deviceId || '',
        protocol: state.bleHr.protocol || 'BLE',
        deviceObj: null,
        isNative: isNativeBleAvailable(),
        isSavedOnly: false
      });
    } else if (state.bleHr.savedDevice && state.bleHr.savedDevice.name) {
      pushItem({
        key: state.bleHr.savedDevice.id || `saved-${state.bleHr.savedDevice.name}`,
        name: state.bleHr.savedDevice.name,
        id: state.bleHr.savedDevice.id || '',
        protocol: state.bleHr.savedDevice.protocol || 'BLE',
        deviceObj: null,
        isNative: isNativeBleAvailable() && Boolean(state.bleHr.savedDevice.id),
        isSavedOnly: true
      });
    }

    blePickerState.devices = merged;
    if (!blePickerState.pickedKey || !merged.some((d) => d.key === blePickerState.pickedKey)) {
      blePickerState.pickedKey = merged.length > 0 ? merged[0].key : null;
    }

    renderBlePickerModal();
    modal.classList.add('open');

    // Inside native Android APK, automatically scan paired & nearby BLE/Classic sensors upon opening!
    if (isNativeBleAvailable()) {
      scanNewBleDeviceForPicker();
    }
  }

  function closeBlePickerModal() {
    const modal = $('blePickerModal');
    if (modal) modal.classList.remove('open');
  }

  async function scanNewBleDeviceForPicker() {
    const includeLegacy = $('chkBleLegacyCompat') ? Boolean($('chkBleLegacyCompat').checked) : true;
    const scanBtn = $('btnBlePickerScan');

    if (isNativeBleAvailable()) {
      const nb = getNativeBridge();
      if (scanBtn) {
        scanBtn.disabled = true;
        scanBtn.textContent = '⏳ Buscando…';
      }
      try {
        const res = await callNativeAsync((cbId) => nb.scanNativeBluetooth(includeLegacy, cbId), 12000);
        if (!res || !res.ok) {
          toast((res && res.error) || 'No se pudo escanear Bluetooth.', 3200);
          return;
        }
        const list = Array.isArray(res.devices) ? res.devices : [];
        const next = list.map((d, idx) => ({
          key: d.id || `nat-${idx}-${d.name}`,
          name: d.name || 'Sensor Bluetooth',
          id: d.id || '',
          protocol: d.protocol || 'Bluetooth',
          deviceObj: null,
          isNative: true,
          isSavedOnly: false
        }));
        blePickerState.devices = next;
        if (!blePickerState.pickedKey || !next.some((x) => x.key === blePickerState.pickedKey)) {
          blePickerState.pickedKey = next.length > 0 ? next[0].key : null;
        }
        renderBlePickerModal();
        toast(next.length ? `📡 ${next.length} dispositivo(s) Bluetooth encontrados.` : 'Sin dispositivos Bluetooth detectados.');
      } finally {
        if (scanBtn) {
          scanBtn.disabled = false;
          scanBtn.textContent = '🔍 Buscar nuevos';
        }
      }
      return;
    }

    if (!window.HealthEngine || !window.HealthEngine.isBleSupported()) {
      toast('Este navegador no soporta escaneo Web Bluetooth. Usa Chrome en Android.', 3200);
      return;
    }
    try {
      const dev = await window.HealthEngine.requestBleDevice({ acceptAll: true, includeLegacy });
      if (!dev) return;
      const key = dev.id || `dev-${Date.now()}`;
      const existing = blePickerState.devices.find((x) => x.key === key || (dev.name && x.name === dev.name));
      if (existing) {
        existing.deviceObj = dev;
        existing.isSavedOnly = false;
        blePickerState.pickedKey = existing.key;
      } else {
        blePickerState.devices.unshift({
          key,
          name: dev.name || 'Dispositivo Bluetooth',
          id: dev.id || '',
          protocol: includeLegacy ? 'BLE / Legacy' : 'BLE FC',
          deviceObj: dev,
          isSavedOnly: false
        });
        blePickerState.pickedKey = key;
      }
      renderBlePickerModal();
      toast(`📡 Detectado «${dev.name || 'Dispositivo Bluetooth'}». Pulsa Elegir para conectar.`);
    } catch (err) {
      if (err && err.name !== 'NotFoundError') {
        toast('Error buscando Bluetooth: ' + (err.message || err), 3400);
      }
    }
  }

  async function confirmBlePickerChoice() {
    const picked = blePickerState.devices.find((d) => d.key === blePickerState.pickedKey);
    const includeLegacy = $('chkBleLegacyCompat') ? Boolean($('chkBleLegacyCompat').checked) : true;

    if (isNativeBleAvailable()) {
      if (picked && picked.id) {
        const ok = await connectNativeBleAddress(picked.id, picked.name);
        if (ok) closeBlePickerModal();
        return;
      }
      await scanNewBleDeviceForPicker();
      return;
    }

    if (picked && picked.deviceObj) {
      const ok = await connectBleHeartRateWithOptions({ existingDevice: picked.deviceObj, includeLegacy });
      if (ok) closeBlePickerModal();
      return;
    }

    if (!window.HealthEngine || !window.HealthEngine.isBleSupported()) {
      toast('Sin acceso a Web Bluetooth en este navegador. Pulsa Cancelar o importa GPX/TCX.', 3200);
      return;
    }
    const ok = await connectBleHeartRateWithOptions({ acceptAll: true, includeLegacy });
    if (ok) closeBlePickerModal();
  }

  function renderDetailHealthBox(route, exec = null) {
    const box = $('detailHealthBox');
    if (!box || !route) return;
    const isExec = Boolean(exec && exec.id);
    const h = isExec ? (exec.health || null) : (route.health || null);
    const hasHrSeries = isExec
      ? executionHasHr(exec)
      : Boolean(route.analyzed && route.analyzed.stats && route.analyzed.stats.hasHr);
    const execIdArg = isExec ? exec.id : null;

    if (!h) {
      box.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
          <strong style="font-size:11.5px" data-help="Incorpora pulsaciones, calorías, pasos y SpO₂ desde Mi Fitness / Xiaomi Band (.tcx, .gpx, .csv, Health Connect o resumen manual).">❤️ Salud</strong>
          <button type="button" class="btn btn-secondary btn-sm" id="btnDetailOpenHealth" style="padding:4px 8px;font-size:11px" data-help="Incorporar datos de salud (pulso, calorías, pasos) desde Mi Fitness / Band Pro (.tcx, .gpx, .csv o manual).">+ Datos salud</button>
        </div>`;
      $('btnDetailOpenHealth').addEventListener('click', () => openHealthModal(route.id, execIdArg));
      return;
    }

    const kpis = [];
    if (h.avgHr) kpis.push({ val: `${h.avgHr} lpm`, lbl: 'FC Media' });
    if (h.maxHr) kpis.push({ val: `${h.maxHr} lpm`, lbl: 'FC Máx.' });
    if (h.minHr) kpis.push({ val: `${h.minHr} lpm`, lbl: 'FC Mín.' });
    if (h.calories) kpis.push({ val: `${h.calories} kcal`, lbl: 'Calorías' });
    if (h.steps) kpis.push({ val: `${h.steps.toLocaleString('es-ES')}`, lbl: 'Pasos' });
    if (h.spo2) kpis.push({ val: `${h.spo2}%`, lbl: 'SpO₂' });
    else if (h.avgCadence) kpis.push({ val: `${h.avgCadence} ppm`, lbl: 'Cadencia' });

    const zoneColors = ['#64748b', '#0ea5e9', '#10b981', '#f59e0b', '#e11d48'];
    const zonesHtml = Array.isArray(h.zonesPct) && h.zonesPct.some((z) => z > 0)
      ? `
        <div class="hr-zones-bar" title="Distribución de zonas de frecuencia cardíaca Z1–Z5">
          ${h.zonesPct.map((pct, i) => `<div style="width:${pct}%;background:${zoneColors[i]}" title="Z${i + 1}: ${pct}%"></div>`).join('')}
        </div>
        <div class="hr-zones-legend mono">
          ${h.zonesPct.map((pct, i) => `<span>Z${i + 1} ${pct}%</span>`).join('')}
        </div>`
      : '';

    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
        <strong style="font-size:12px;color:#e11d48">❤️ Datos de salud${h.source ? ` · ${escapeHtml(h.source)}` : ''}</strong>
        <div style="display:flex;gap:4px">
          ${hasHrSeries ? `<button type="button" class="btn btn-primary btn-sm" id="btnDetailShowHrChart" style="padding:2px 7px;font-size:10.5px">📈 Gráfica pulso</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" id="btnDetailOpenHealth" style="padding:2px 6px;font-size:11px" title="Editar o fusionar datos de salud">✎</button>
        </div>
      </div>
      <div class="health-kpi-grid">
        ${kpis.map((k) => `<div class="health-kpi-box"><span class="health-kpi-val mono">${escapeHtml(k.val)}</span><span class="health-kpi-lbl">${escapeHtml(k.lbl)}</span></div>`).join('')}
      </div>
      ${zonesHtml}`;

    $('btnDetailOpenHealth').addEventListener('click', () => openHealthModal(route.id, execIdArg));
    if ($('btnDetailShowHrChart')) {
      $('btnDetailShowHrChart').addEventListener('click', () => {
        setTelemetryMode('hr', true);
        if (window.innerWidth <= 920) closeMobileSidebar();
      });
    }
  }

  /* ========================================================================
     Native Android App Bridge (Zero Capacitor: Foreground GPS + Health Connect)
     ======================================================================== */

  const nativeAsyncCallbacks = new Map();
  let nativeCbSeq = 1;

  function getNativeBridge() {
    try {
      if (window.GeoDataAndroid && typeof window.GeoDataAndroid.isNativeApp === 'function' && window.GeoDataAndroid.isNativeApp()) {
        return window.GeoDataAndroid;
      }
    } catch (_) {}
    return null;
  }

  window.__onNativeCallback = (cbId, jsonStr) => {
    const entry = nativeAsyncCallbacks.get(cbId);
    if (!entry) return;
    nativeAsyncCallbacks.delete(cbId);
    try {
      entry.resolve(JSON.parse(jsonStr || '{}'));
    } catch (err) {
      entry.resolve({ ok: false, error: 'Respuesta nativa inválida: ' + err.message });
    }
  };

  function callNativeAsync(invoker, timeoutMs = 25000) {
    return new Promise((resolve) => {
      const cbId = 'cb_' + (nativeCbSeq++);
      const timer = setTimeout(() => {
        if (nativeAsyncCallbacks.has(cbId)) {
          nativeAsyncCallbacks.delete(cbId);
          resolve({ ok: false, error: 'Tiempo de espera agotado al comunicar con Android.' });
        }
      }, timeoutMs);
      nativeAsyncCallbacks.set(cbId, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        }
      });
      try {
        invoker(cbId);
      } catch (err) {
        clearTimeout(timer);
        nativeAsyncCallbacks.delete(cbId);
        resolve({ ok: false, error: err.message || String(err) });
      }
    });
  }

  function getRouteHealthTimeWindow(route) {
    const pts = (route && route.track) || [];
    let minMs = Infinity;
    let maxMs = -Infinity;
    for (const p of pts) {
      if (p && p.time) {
        const ms = Date.parse(p.time);
        if (Number.isFinite(ms)) {
          if (ms < minMs) minMs = ms;
          if (ms > maxMs) maxMs = ms;
        }
      }
    }
    if (Number.isFinite(minMs) && Number.isFinite(maxMs) && maxMs >= minMs) {
      // Pad window slightly (-2 min .. +5 min) to catch Xiaomi Band / Mi Fitness sync boundary samples
      return {
        startIso: new Date(minMs - 2 * 60 * 1000).toISOString(),
        endIso: new Date(maxMs + 5 * 60 * 1000).toISOString(),
        fromTrack: true
      };
    }
    // Fallback: last 3 hours
    const now = Date.now();
    return {
      startIso: new Date(now - 3 * 3600 * 1000).toISOString(),
      endIso: new Date(now).toISOString(),
      fromTrack: false
    };
  }

  async function requestNativeHealthConnectPermissions() {
    const bridge = getNativeBridge();
    if (!bridge) return { ok: false, granted: false, error: 'Solo disponible en la app Android nativa.' };
    return callNativeAsync((cbId) => bridge.requestHealthPermissions(cbId), 60000);
  }

  async function readNativeHealthConnectForRoute(route, autoRequestPerms = true) {
    const bridge = getNativeBridge();
    if (!bridge) return { ok: false, error: 'Solo disponible en la app Android nativa.' };

    const win = getRouteHealthTimeWindow(route);
    let res = await callNativeAsync((cbId) => bridge.readHealthData(win.startIso, win.endIso, cbId), 25000);
    if (res && res.needsPermissions && autoRequestPerms) {
      const permRes = await requestNativeHealthConnectPermissions();
      if (permRes && permRes.granted) {
        res = await callNativeAsync((cbId) => bridge.readHealthData(win.startIso, win.endIso, cbId), 25000);
      } else {
        return { ok: false, needsPermissions: true, error: 'Permisos de Google Health Connect no concedidos.' };
      }
    }
    return { ...res, window: win };
  }

  async function handleReadHealthConnectInModal() {
    const target = getPendingHealthTarget();
    if (!target) return;
    const statusEl = $('healthConnectStatus');
    if (statusEl) {
      statusEl.style.color = 'var(--ink-secondary)';
      statusEl.textContent = '⏳ Consultando Google Health Connect (pulso, pasos, calorías)...';
    }
    const res = await readNativeHealthConnectForRoute({ track: target.track }, true);
    if (!res || !res.ok) {
      if (statusEl) {
        statusEl.style.color = '#dc2626';
        statusEl.textContent = '⚠ ' + ((res && res.error) || 'No se pudieron leer datos de Health Connect.');
      }
      return;
    }

    const samples = Array.isArray(res.samples) ? res.samples : [];
    const summary = res.summary || {};
    state.pendingHealthParsed = {
      source: summary.source || 'Google Health Connect',
      samples,
      summary
    };

    if (summary.avgHr && $('hlAvgHr')) $('hlAvgHr').value = Math.round(summary.avgHr);
    if (summary.maxHr && $('hlMaxHr')) $('hlMaxHr').value = Math.round(summary.maxHr);
    if (summary.minHr && $('hlMinHr')) $('hlMinHr').value = Math.round(summary.minHr);
    if (summary.calories && $('hlCalories')) $('hlCalories').value = Math.round(summary.calories);
    if (summary.steps && $('hlSteps')) $('hlSteps').value = Math.round(summary.steps);
    if (summary.spo2 && $('hlSpo2')) $('hlSpo2').value = Math.round(summary.spo2);

    const hasAny = samples.length > 0 || summary.avgHr || summary.calories || summary.steps || summary.spo2;
    if (statusEl) {
      if (hasAny) {
        statusEl.style.color = 'var(--accent-pine)';
        const parts = [];
        if (samples.length) parts.push(`${samples.length} muestras de pulso (${summary.avgHr || '?'} lpm med.)`);
        if (summary.steps) parts.push(`${Number(summary.steps).toLocaleString('es-ES')} pasos`);
        if (summary.calories) parts.push(`${Math.round(summary.calories)} kcal`);
        if (summary.spo2) parts.push(`SpO₂ ${Math.round(summary.spo2)}%`);
        statusEl.textContent = `✓ Health Connect: ${parts.join(' · ')}. Pulsa «Guardar datos de salud» para aplicarlos.`;
      } else {
        statusEl.style.color = 'var(--accent-ochre)';
        statusEl.textContent = 'ℹ No hay registros en Health Connect para ese tramo horario todavía. Si acabas de terminar, abre Mi Fitness para sincronizar tu Xiaomi Band y vuelve a pulsar «Leer de Health Connect».';
      }
    }
  }

  async function tryAutoSyncHealthConnectForRoute(routeId) {
    const bridge = getNativeBridge();
    if (!bridge) {
      setTimeout(() => openHealthModal(routeId), 350);
      return;
    }
    const route = getRouteById(routeId);
    if (!route) return;

    // Try silent read first (no intrusive permission popup if not yet granted)
    const res = await readNativeHealthConnectForRoute(route, false);
    const samples = (res && Array.isArray(res.samples)) ? res.samples : [];
    const summary = (res && res.summary) || {};
    const hasAny = Boolean(res && res.ok && (samples.length > 0 || summary.avgHr || summary.calories || summary.steps));

    if (hasAny && window.HealthEngine) {
      const userRouteObj = state.userRoutes.find((r) => r.id === routeId);
      const workingTrack = userRouteObj ? userRouteObj.track : route.track.map((pt) => ({ ...pt }));
      const mergedInfo = window.HealthEngine.mergeHealthIntoTrack(workingTrack, {
        source: summary.source || 'Google Health Connect',
        samples,
        summary
      });
      const finalHealth = {
        ...(route.health || {}),
        ...(mergedInfo.health || {}),
        ...(summary.avgHr ? { avgHr: Math.round(summary.avgHr) } : {}),
        ...(summary.maxHr ? { maxHr: Math.round(summary.maxHr) } : {}),
        ...(summary.minHr ? { minHr: Math.round(summary.minHr) } : {}),
        ...(summary.calories ? { calories: Math.round(summary.calories) } : {}),
        ...(summary.steps ? { steps: Math.round(summary.steps) } : {}),
        ...(summary.spo2 ? { spo2: Math.round(summary.spo2) } : {}),
        source: summary.source || 'Google Health Connect'
      };
      const hrSeries = workingTrack.map((pt) => (Number.isFinite(pt.hr) ? pt.hr : null));
      if (hrSeries.some((v) => v !== null)) finalHealth.hrSeries = hrSeries;
      if (userRouteObj) userRouteObj.health = finalHealth;
      state.userRouteHealth[routeId] = finalHealth;
      savePersistedState();
      selectRoute(routeId, false);
      if (hrSeries.some((v) => v !== null)) setTelemetryMode('hr', true);
      const bits = [];
      if (finalHealth.avgHr) bits.push(`FC ${finalHealth.avgHr} lpm`);
      if (finalHealth.steps) bits.push(`${finalHealth.steps.toLocaleString('es-ES')} pasos`);
      if (finalHealth.calories) bits.push(`${finalHealth.calories} kcal`);
      toast(`❤️ Health Connect sincronizado automáticamente: ${bits.join(' · ')}.`, 4500);
    } else {
      // Open modal so user can grant Health Connect permissions or sync after Mi Fitness updates
      setTimeout(() => openHealthModal(routeId), 350);
    }
  }

  function drainNativeGpsBuffer() {
    const bridge = getNativeBridge();
    if (!bridge || !state.record.active || state.record.isDemo) return;
    try {
      const raw = bridge.drainBufferedNativePoints();
      if (!raw) return;
      const pts = JSON.parse(raw);
      if (!Array.isArray(pts) || pts.length === 0) return;
      pts.forEach((p) => {
        if (state.record.active && !state.record.paused) {
          pushRecordedPoint(p.lat, p.lon, p.ele, p.time, p.speed, Boolean(p.sleepFix), true);
        }
      });
      const lastPt = pts[pts.length - 1];
      if (lastPt && Number.isFinite(lastPt.lat) && Number.isFinite(lastPt.lon)) {
        autoCenterMapOnLiveGps(lastPt.lat, lastPt.lon, { force: true });
      }
    } catch (_) {}
  }

  window.__onNativeGpsPoint = (lat, lon, ele, timestampMs, speedMs, accuracyM, isSleepFix) => {
    if (!state.record.active || state.record.isDemo || state.record.paused) return;
    if (accuracyM && accuracyM > (isSleepFix ? 95 : 65)) return;
    pushRecordedPoint(
      lat,
      lon,
      Number.isFinite(ele) ? ele : 5,
      timestampMs || Date.now(),
      Number.isFinite(speedMs) && speedMs >= 0 ? speedMs : null,
      Boolean(isSleepFix)
    );
  };

  window.__onNativeGpsState = (sleeping, nextWakeAtMs) => {
    if (!state.record.active || state.record.isDemo) return;
    state.record.gpsSleeping = Boolean(sleeping);
    state.record.nextWakeAt = Number(nextWakeAtMs) || 0;
    updateRecordUI();
    renderLiveTelemetryDrawer();
  };

  window.__handleAndroidBack = () => {
    const modals = [
      'routeAnalyticsModal',
      'routeStatsModal',
      'editorStartChoiceModal',
      'editorSaveModal',
      'lightboxModal',
      'poiModal',
      'poiCommentModal',
      'poiAttachPhotoModal',
      'healthModal',
      'recoverRecordingModal',
      'categoryModal',
      'deleteCategoryModal',
      'assignCategoryModal'
    ];
    for (const id of modals) {
      const m = $(id);
      if (m && m.classList.contains('open')) {
        m.classList.remove('open');
        return true;
      }
    }
    if (isSidebarOpen() && window.innerWidth <= 920) {
      closeSidebarPanel();
      return true;
    }
    return false;
  };

  const WEB_APP_VERSION = '1.6.12';

  async function checkAndInstallRepoUpdate(btn) {
    const bridge = getNativeBridge();
    const prevLabel = btn ? btn.textContent : '🚀 Actualizar app';
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Comprobando...';
    }
    try {
      if (bridge && typeof bridge.checkLatestRepoRelease === 'function' && typeof bridge.downloadAndInstallRepoApk === 'function') {
        const res = await callNativeAsync((cbId) => bridge.checkLatestRepoRelease(cbId), 20000);
        if (!res || !res.ok) {
          toast((res && res.error) || 'No se pudo comprobar la última versión en GitHub.');
          return;
        }
        const installed = res.installedVersionName || WEB_APP_VERSION;
        const remote = res.remoteVersionName || 'última';
        const sizeMb = res.assetSize ? `${(Number(res.assetSize) / (1024 * 1024)).toFixed(1)} MB` : 'APK';
        const dateStr = res.updatedAt || res.publishedAt
          ? new Date(res.updatedAt || res.publishedAt).toLocaleDateString('es-ES')
          : '';
        const titleLine = res.hasUpdate
          ? `Nueva versión disponible en GitHub: v${remote} (instalada: v${installed})`
          : `Ya tienes instalada la última versión (v${installed}).`;
        const msg = res.hasUpdate
          ? `${titleLine}\n` +
            `${res.assetName || 'geoData-gps-android.apk'} · ${sizeMb}${dateStr ? ` · ${dateStr}` : ''}\n\n` +
            `Se descargará y reinstalará desde el repositorio conservando todos tus datos (POIs, fotos, indexación de la galería, rutas, capas y ajustes) y todos los permisos concedidos.\n\n` +
            `¿Descargar e instalar ahora?`
          : `${titleLine}\n` +
            `${res.assetName || 'geoData-gps-android.apk'} · ${sizeMb}${dateStr ? ` · ${dateStr}` : ''}\n\n` +
            `¿Quieres reinstalar esta misma versión desde el repositorio?\n` +
            `Se conservarán todos tus datos (POIs, fotos, indexación de galería, rutas, capas y ajustes) y todos los permisos concedidos.`;
        if (!confirm(msg)) return;

        // Extra safety snapshot in Download/geoData (never alters live localStorage/IndexedDB)
        try {
          if (typeof bridge.saveSilentJsonBackup === 'function') {
            bridge.saveSilentJsonBackup('geodata-preupdate-backup.json', JSON.stringify(buildJsonBackupPayload()));
          }
        } catch (_) {}

        window.__onNativeApkUpdateProgress = (pct) => {
          if (!btn) return;
          btn.textContent = pct >= 0 ? `⬇ ${pct}%` : '⬇ Descargando...';
        };
        if (btn) btn.textContent = '⬇ 0%';
        toast('⬇ Descargando última versión desde GitHub...');
        const dl = await callNativeAsync((cbId) => bridge.downloadAndInstallRepoApk(res.downloadUrl, cbId), 240000);
        window.__onNativeApkUpdateProgress = null;
        if (!dl || !dl.ok) {
          if (dl && dl.needsInstallPermission) {
            alert('Activa el permiso «Permitir desde esta fuente» para geoData GPS en la pantalla que se acaba de abrir y vuelve a pulsar «🚀 Actualizar app».');
          } else {
            toast((dl && dl.error) || 'No se pudo completar la actualización desde el repositorio.');
          }
          return;
        }
        toast('📦 Instalador abierto. Pulsa «Actualizar» para conservar todos tus POIs, fotos, galería, ajustes y permisos.');
        return;
      }

      // Web / PWA fallback: verify GitHub release info & refresh Service Worker / CacheStorage ONLY
      // (explicitly preserves localStorage & IndexedDB photo gallery database)
      let repoLabel = 'última versión del repositorio';
      let repoVer = '';
      let apkDownloadUrl = '';
      try {
        const resp = await fetch('https://api.github.com/repos/miguelangelwwwgoogle/geoData/releases/tags/android-latest', {
          headers: { Accept: 'application/vnd.github+json' },
          cache: 'no-store'
        });
        if (resp.ok) {
          const rel = await resp.json();
          const m = String((rel.name || '') + ' ' + (rel.body || '')).match(/v(\d+\.\d+\.\d+)/);
          if (m) {
            repoVer = m[1];
            repoLabel = `v${m[1]}`;
          }
          const apkAsset = Array.isArray(rel.assets) ? rel.assets.find((a) => /\.apk$/i.test(a.name || '')) : null;
          if (apkAsset && apkAsset.browser_download_url) apkDownloadUrl = apkAsset.browser_download_url;
        }
      } catch (_) {}

      const isSameWebVer = repoVer && repoVer === WEB_APP_VERSION;
      const okWeb = confirm(
        isSameWebVer
          ? `Ya tienes instalada la última versión (v${WEB_APP_VERSION}).\n\n` +
            `¿Quieres reinstalar esta misma versión desde el repositorio?\n` +
            `Se conservarán todos tus datos (POIs, fotos, indexación de galería, rutas, capas y ajustes) y permisos.`
          : `Actualizar desde el repositorio (${repoLabel} · actual web v${WEB_APP_VERSION}).\n\n` +
            `Se recargará la última versión conservando todos tus datos (POIs, fotos, indexación de galería, rutas y ajustes) y permisos.\n\n` +
            `¿Actualizar ahora?`
      );
      if (!okWeb) return;

      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
      toast(`✓ Caché actualizada (${repoLabel}). Recargando manteniendo tus datos...`);
      setTimeout(() => {
        const base = window.location.href.split('#')[0].split('?')[0];
        window.location.replace(`${base}?update=${Date.now()}`);
      }, 350);
      if (apkDownloadUrl && window.innerWidth < 10) console.debug(apkDownloadUrl);
    } finally {
      window.__onNativeApkUpdateProgress = null;
      if (btn) {
        btn.disabled = false;
        btn.textContent = prevLabel;
      }
    }
  }

  let deferredPwaPrompt = null;
  let pwaSupportInitialized = false;

  function initPwaSupport() {
    if (pwaSupportInitialized) return;
    pwaSupportInitialized = true;
    const verBadge = $('appVersionBadge');
    const bridge = getNativeBridge();
    if (verBadge) {
      let ver = WEB_APP_VERSION;
      try {
        if (bridge && typeof bridge.getAppVersion === 'function') {
          const nv = bridge.getAppVersion();
          if (nv) ver = nv;
        }
      } catch (_) {}
      verBadge.textContent = `v${String(ver).replace(/^v/i, '')}`;
    }

    const repoUpdateBtn = $('btnRepoUpdateApp');
    if (repoUpdateBtn) {
      repoUpdateBtn.addEventListener('click', () => checkAndInstallRepoUpdate(repoUpdateBtn));
    }

    const refreshCacheBtn = $('btnForceRefreshCache');
    if (refreshCacheBtn) {
      refreshCacheBtn.addEventListener('click', async () => {
        try {
          if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          }
          if ('serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map((r) => r.unregister()));
          }
        } catch (_) {}
        toast('🔄 Caché borrada. Recargando catálogo HD...');
        setTimeout(() => {
          const base = window.location.href.split('#')[0].split('?')[0];
          window.location.replace(`${base}?refresh=${Date.now()}`);
        }, 350);
      });
    }

    if (bridge) return;
    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
      let swReloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (swReloading) return;
        swReloading = true;
        window.location.reload();
      });
      navigator.serviceWorker
        .register('./sw.js?v=20261221-v1612', { updateViaCache: 'none' })
        .then((reg) => {
          try { reg.update(); } catch (_) {}
        })
        .catch(() => {});
    }
    const installBtn = $('btnPwaInstall');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPwaPrompt = e;
      if (installBtn) installBtn.style.display = 'inline-flex';
    });
    window.addEventListener('appinstalled', () => {
      deferredPwaPrompt = null;
      if (installBtn) installBtn.style.display = 'none';
      toast('✓ geoData GPS instalada como aplicación en tu dispositivo.');
    });
    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredPwaPrompt) return;
        deferredPwaPrompt.prompt();
        try {
          const choice = await deferredPwaPrompt.userChoice;
          if (choice && choice.outcome === 'accepted') {
            installBtn.style.display = 'none';
          }
        } catch (_) {}
        deferredPwaPrompt = null;
      });
    }
  }

  function initNativeAndroidUI() {
    initPwaSupport();
    const bridge = getNativeBridge();
    if (!bridge) return;
    const card = $('androidNativeSettingsCard');
    if (card) card.style.display = 'block';
    const desc = $('androidNativeStatusDesc');
    if (desc) {
      const hcStatus = bridge.getHealthConnectStatus ? bridge.getHealthConnectStatus() : 'UNAVAILABLE';
      const hcLabel =
        hcStatus === 'AVAILABLE'
          ? 'Google Health Connect disponible ✓'
          : hcStatus === 'UPDATE_REQUIRED'
          ? 'Actualiza Google Health Connect en Play Store'
          : 'Health Connect no instalado en este dispositivo';
      desc.innerHTML = `<strong>GPS nativo en segundo plano activo</strong> (servicio Android con notificación fija) · <strong>${escapeHtml(hcLabel)}</strong>.`;
    }
  }

  function getPendingHealthTarget() {
    const routeId = state.pendingHealthRouteId;
    const execId = state.pendingHealthExecId || null;
    const route = routeId ? getRouteById(routeId) : null;
    if (!route) return null;
    if (execId) {
      const list = state.routeExecutionsByRoute[routeId];
      const exec = Array.isArray(list) ? list.find((x) => x.id === execId) : null;
      if (!exec) return null;
      return {
        route,
        exec,
        isExec: true,
        name: exec.name || `${route.name} · Recorrido`,
        track: Array.isArray(exec.track) ? exec.track : [],
        health: exec.health || null
      };
    }
    return {
      route,
      exec: null,
      isExec: false,
      name: route.name,
      track: Array.isArray(route.track) ? route.track : [],
      health: route.health || null
    };
  }

  function openHealthModal(routeId, execId = null) {
    const route = getRouteById(routeId);
    if (!route) return;
    state.pendingHealthRouteId = route.id;
    state.pendingHealthExecId = execId || null;
    state.pendingHealthParsed = null;

    const target = getPendingHealthTarget();
    if (!target) return;
    const kindLbl = target.isExec ? 'Recorrido' : 'Ruta';

    if ($('healthModalTitle')) $('healthModalTitle').textContent = target.isExec ? '❤️ Incorporar datos de salud al recorrido' : '❤️ Incorporar datos de salud a la ruta';
    if ($('healthModalRouteName')) $('healthModalRouteName').textContent = target.name;
    if ($('healthFileInput')) $('healthFileInput').value = '';
    if ($('healthFileStatus')) $('healthFileStatus').textContent = '';
    if ($('healthConnectStatus')) $('healthConnectStatus').textContent = '';

    const isNative = Boolean(getNativeBridge());
    if ($('healthConnectNativeBox')) {
      $('healthConnectNativeBox').style.display = isNative ? 'block' : 'none';
    }
    if ($('healthModalSubtitle')) {
      $('healthModalSubtitle').innerHTML = isNative
        ? `${kindLbl}: <strong id="healthModalRouteName">${escapeHtml(target.name)}</strong>. Puedes leer directamente <strong>Google Health Connect</strong> (pulsaciones, pasos y calorías de tu Xiaomi Band Pro / Mi Fitness), importar archivo o editar el resumen (se exporta en el <code>.gpx</code> con <code>&lt;gpxtpx:hr&gt;</code>).`
        : `${kindLbl}: <strong id="healthModalRouteName">${escapeHtml(target.name)}</strong>. Los navegadores web no pueden leer Android Health Connect directamente, pero puedes incorporar los datos de tu <strong>Xiaomi Band Pro / Mi Fitness</strong> de 2 formas (y se exportan en el <code>.gpx</code> con <code>&lt;gpxtpx:hr&gt;</code>):`;
    }

    const h = target.health || {};
    if ($('hlAvgHr')) $('hlAvgHr').value = h.avgHr || '';
    if ($('hlMaxHr')) $('hlMaxHr').value = h.maxHr || '';
    if ($('hlMinHr')) $('hlMinHr').value = h.minHr || '';
    if ($('hlCalories')) $('hlCalories').value = h.calories || '';
    if ($('hlSteps')) $('hlSteps').value = h.steps || '';
    if ($('hlSpo2')) $('hlSpo2').value = h.spo2 || '';

    $('healthModal').classList.add('open');
  }

  function closeHealthModal() {
    $('healthModal').classList.remove('open');
    state.pendingHealthRouteId = null;
    state.pendingHealthExecId = null;
    state.pendingHealthParsed = null;
  }

  async function handleHealthFileSelected(file) {
    if (!file || !window.HealthEngine) return;
    const statusEl = $('healthFileStatus');
    try {
      const parsed = await window.HealthEngine.parseHealthFile(file);
      state.pendingHealthParsed = parsed;
      const hrSamples = (parsed.samples || []).filter((s) => Number.isFinite(s.hr));
      if (hrSamples.length > 0) {
        const vals = hrSamples.map((s) => s.hr);
        const avg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
        if ($('hlAvgHr')) $('hlAvgHr').value = avg;
        if ($('hlMaxHr')) $('hlMaxHr').value = Math.max(...vals);
        if ($('hlMinHr')) $('hlMinHr').value = Math.min(...vals);
      }
      if (parsed.summary && parsed.summary.calories && $('hlCalories')) $('hlCalories').value = parsed.summary.calories;
      if (parsed.summary && parsed.summary.steps && $('hlSteps')) $('hlSteps').value = parsed.summary.steps;

      if (statusEl) {
        statusEl.style.color = 'var(--accent-pine)';
        statusEl.textContent = `✓ Leídas ${hrSamples.length} muestras de pulso${parsed.summary?.calories ? ` · ${parsed.summary.calories} kcal` : ''}${parsed.summary?.steps ? ` · ${parsed.summary.steps} pasos` : ''}. Pulsa «Guardar datos de salud» para fusionarlas al trazado.`;
      }
    } catch (err) {
      state.pendingHealthParsed = null;
      if (statusEl) {
        statusEl.style.color = '#dc2626';
        statusEl.textContent = '⚠ ' + (err.message || err);
      }
    }
  }

  function saveHealthModal(e) {
    e.preventDefault();
    const target = getPendingHealthTarget();
    if (!target) return closeHealthModal();
    const { route, exec, isExec } = target;
    const routeId = route.id;

    const readNum = (id) => {
      const v = $(id) ? Number($(id).value) : NaN;
      return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
    };

    const avgHr = readNum('hlAvgHr');
    const maxHr = readNum('hlMaxHr');
    const minHr = readNum('hlMinHr');
    const calories = readNum('hlCalories');
    const steps = readNum('hlSteps');
    const spo2 = readNum('hlSpo2');

    if (isExec && exec) {
      if (!Array.isArray(exec.track)) exec.track = [];
      let mergedInfo = { matchedCount: 0, health: null };
      if (state.pendingHealthParsed && window.HealthEngine) {
        mergedInfo = window.HealthEngine.mergeHealthIntoTrack(exec.track, state.pendingHealthParsed);
      }
      const manualHealth = {
        ...(exec.health || {}),
        ...(mergedInfo.health || {})
      };
      if (avgHr) manualHealth.avgHr = avgHr;
      if (maxHr) manualHealth.maxHr = maxHr;
      if (minHr) manualHealth.minHr = minHr;
      if (calories) manualHealth.calories = calories;
      if (steps) manualHealth.steps = steps;
      if (spo2) manualHealth.spo2 = spo2;
      if (!manualHealth.source) manualHealth.source = 'Mi Fitness / Salud';

      const hrSeries = exec.track.map((pt) => (Number.isFinite(pt.hr) ? pt.hr : null));
      if (hrSeries.some((v) => v !== null)) {
        manualHealth.hrSeries = hrSeries;
      }
      const finalHealth =
        window.HealthEngine && typeof window.HealthEngine.computeHealthStats === 'function'
          ? { ...manualHealth, ...(window.HealthEngine.computeHealthStats(exec.track, manualHealth) || {}) }
          : manualHealth;
      exec.health = finalHealth;
      exec.stats = {
        ...(exec.stats || {}),
        avgHr: finalHealth.avgHr || exec.stats?.avgHr || null,
        maxHr: finalHealth.maxHr || exec.stats?.maxHr || null,
        minHr: finalHealth.minHr || exec.stats?.minHr || null
      };
      savePersistedState();
      closeHealthModal();
      refreshActiveExecutionViews(route, exec);
      if (hrSeries.some((v) => v !== null)) {
        setTelemetryMode('hr', true);
      }
      toast(
        mergedInfo.matchedCount > 0
          ? `❤️ Datos de salud fusionados en el recorrido (${mergedInfo.matchedCount} pts con pulso).`
          : '❤️ Datos de salud guardados en el recorrido.'
      );
      return;
    }

    const userRouteObj = state.userRoutes.find((r) => r.id === routeId) || null;
    const workingTrack = userRouteObj ? userRouteObj.track : route.track.map((pt) => ({ ...pt }));
    let mergedInfo = { matchedCount: 0, health: null };

    if (state.pendingHealthParsed && window.HealthEngine) {
      mergedInfo = window.HealthEngine.mergeHealthIntoTrack(workingTrack, state.pendingHealthParsed);
    }

    const manualHealth = {
      ...(route.health || {}),
      ...(mergedInfo.health || {})
    };

    if (avgHr) manualHealth.avgHr = avgHr;
    if (maxHr) manualHealth.maxHr = maxHr;
    if (minHr) manualHealth.minHr = minHr;
    if (calories) manualHealth.calories = calories;
    if (steps) manualHealth.steps = steps;
    if (spo2) manualHealth.spo2 = spo2;
    if (!manualHealth.source) manualHealth.source = 'Mi Fitness / Salud';

    // Persist HR series cleanly for built-in routes too
    const hrSeries = workingTrack.map((pt) => (Number.isFinite(pt.hr) ? pt.hr : null));
    if (hrSeries.some((v) => v !== null)) {
      manualHealth.hrSeries = hrSeries;
    }

    if (userRouteObj) {
      userRouteObj.health = manualHealth;
    }
    state.userRouteHealth[routeId] = manualHealth;
    savePersistedState();
    closeHealthModal();

    const updated = getRouteById(routeId);
    if (updated && state.activeRouteId === routeId) {
      selectRoute(routeId, false);
      if (updated.analyzed.stats.hasHr) {
        setTelemetryMode('hr', true);
      }
    }
    toast(
      mergedInfo.matchedCount > 0
        ? `❤️ Datos de salud fusionados (${mergedInfo.matchedCount} puntos con pulso). Ya puedes ver la gráfica ❤️ Pulso y exportar GPX.`
        : '❤️ Datos de salud guardados en la ruta y listos para exportar en GPX.'
    );
  }

  /* ========================================================================
     Bottom Drawer: Chart Modes + "🧭 GPS Vivo" Tab (50m Turn Assistant)
     ======================================================================== */

  function formatDurationHMS(ms) {
    const secs = Math.max(0, Math.floor((ms || 0) / 1000));
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function syncChartZoomUI(zoomLevel = 1) {
    const z = Number(zoomLevel) || 1;
    const ctrl = $('chartZoomControls');
    const btnIn = $('btnChartZoomIn');
    const btnOut = $('btnChartZoomOut');
    const btnReset = $('btnChartZoomReset');
    if (ctrl) ctrl.style.display = state.chartMode === 'live' ? 'none' : 'flex';
    if (btnOut) btnOut.disabled = z <= 1.01;
    if (btnIn) btnIn.disabled = z >= 15.9;
    if (btnReset) {
      btnReset.style.display = z > 1.01 ? 'block' : 'none';
      btnReset.textContent = `${Number.isInteger(z) ? z : z.toFixed(1)}×`;
    }
  }

  function setTelemetryMode(mode, autoExpand = false) {
    state.chartMode = (mode && mode !== 'both') ? mode : 'elevation';
    document.querySelectorAll('.chart-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.chart === state.chartMode);
    });
    const isLive = state.chartMode === 'live';
    const isGis = state.chartMode === 'gis';
    const isCrono = state.chartMode === 'crono';
    const hideChart = isLive || isGis || isCrono;
    const canvas = $('telemetryChart');
    const tip = $('chartTooltip');
    const livePanel = $('liveTelemetryPanel');
    const gisPanel = $('gisTelemetryPanel');
    const cronoPanel = $('cronoTelemetryPanel');
    if (canvas) canvas.style.display = hideChart ? 'none' : 'block';
    if (tip) tip.style.display = hideChart ? 'none' : '';
    if (livePanel) livePanel.style.display = isLive ? 'grid' : 'none';
    if (gisPanel) gisPanel.style.display = isGis ? 'block' : 'none';
    if (cronoPanel) cronoPanel.style.display = isCrono ? 'block' : 'none';
    if (window.GisLayersEngine && typeof window.GisLayersEngine.setBottomTabActive === 'function') {
      window.GisLayersEngine.setBottomTabActive(isGis);
    } else if (isGis && window.GisLayersEngine && typeof window.GisLayersEngine.renderGisTelemetryTab === 'function') {
      window.GisLayersEngine.renderGisTelemetryTab();
    }
    if (isCrono) {
      renderChronologyBottomBar();
      const chDate = (state.chronology && state.chronology.selectedDate) || getLocalDateKey();
      renderChronologyDayOnMap(chDate, false);
    }
    syncChartZoomUI(chart && chart.getZoomLevel ? chart.getZoomLevel() : 1);

    // When clicking ❤️ HR tab while NOT following/recording: if base route has no HR but an execution inside it does, load that HR execution automatically!
    if (state.chartMode === 'hr' && !state.follow.active && !state.record.active && !state.activeExecutionId) {
      const route = getActiveRoute();
      const baseHasHr = Boolean(route && route.analyzed && route.analyzed.stats && route.analyzed.stats.hasHr);
      if (route && !baseHasHr) {
        const execs = Array.isArray(state.routeExecutionsByRoute[route.id]) ? state.routeExecutionsByRoute[route.id] : [];
        const hrExec = execs.find((ex) => executionHasHr(ex));
        if (hrExec) {
          const execAnalyzed = getAnalyzedExecution(hrExec, route.activity || 'senderismo');
          if (execAnalyzed) {
            state.activeExecutionId = hrExec.id;
            renderExecutionOnMap(hrExec, false);
            if (chart) chart.setData(execAnalyzed, hrExec.pois || [], null);
            renderTelemetryBar({ analyzed: execAnalyzed, health: hrExec.health }, null);
            renderRouteDetail(route);
          }
        }
      }
    }

    if (autoExpand) {
      const drawer = $('telemetryDrawer');
      if (drawer && drawer.classList.contains('collapsed')) {
        drawer.classList.remove('collapsed');
        if ($('btnToggleTelemetry')) $('btnToggleTelemetry').textContent = '▼ Ocultar';
        setTimeout(() => {
          if (map) map.invalidateSize();
          if (chart && !hideChart) chart.render();
        }, 230);
      }
    }

    if (isLive) {
      renderLiveTelemetryDrawer();
    } else if (isCrono) {
      renderChronologyBottomBar();
    } else if (chart) {
      chart.setMode(state.chartMode);
    }
    syncTelemetryExecutionControls();
  }

  /* ========================================================================
     Real-Time Virtual Twin ("Gemelo") Engine — Active Route or Selected Execution
     ======================================================================== */

  function clearGhostTwinMarker() {
    if (ghostTwinMarker && liveLayerGroup) {
      liveLayerGroup.removeLayer(ghostTwinMarker);
    }
    ghostTwinMarker = null;
  }

  function getGhostReferenceData(route) {
    if (!route) return null;
    const executions = Array.isArray(state.routeExecutionsByRoute[route.id]) ? state.routeExecutionsByRoute[route.id] : [];
    const activeExec = state.activeExecutionId
      ? executions.find((ex) => ex.id === state.activeExecutionId)
      : null;

    let pts = null;
    let sourceName = route.name;
    let isExecution = false;

    if (activeExec && Array.isArray(activeExec.track) && activeExec.track.length >= 2) {
      if (!activeExec._ghostAnalyzed || activeExec._ghostActivity !== route.activity) {
        activeExec._ghostAnalyzed = window.GPXEngine.analyzeTrack(activeExec.track, route.activity);
        activeExec._ghostActivity = route.activity;
      }
      pts = activeExec._ghostAnalyzed.points;
      sourceName = activeExec.name || 'Recorrido';
      isExecution = true;
    } else if (route.analyzed && Array.isArray(route.analyzed.points) && route.analyzed.points.length >= 2) {
      pts = route.analyzed.points;
    }

    if (!pts || pts.length < 2) return null;

    const n = pts.length;
    const cumSec = new Array(n).fill(0);
    const t0 = Number.isFinite(pts[0].time) ? pts[0].time : null;
    const tLast = Number.isFinite(pts[n - 1].time) ? pts[n - 1].time : null;
    const hasRealTimes = t0 !== null && tLast !== null && tLast - t0 >= 5000;

    if (hasRealTimes) {
      for (let i = 1; i < n; i++) {
        const ti = Number.isFinite(pts[i].time) ? pts[i].time : pts[i - 1].time;
        const sec = Math.max(cumSec[i - 1], (ti - t0) / 1000);
        cumSec[i] = sec;
      }
    } else {
      for (let i = 1; i < n; i++) {
        const dKm = Math.max(0, (pts[i].distKm || 0) - (pts[i - 1].distKm || 0));
        const spd = Math.max(1.0, Number(pts[i].speedKmh) || 4.6);
        cumSec[i] = cumSec[i - 1] + (dKm / spd) * 3600;
      }
    }

    return {
      pts,
      cumSec,
      totalSec: cumSec[n - 1] || 1,
      totalDistKm: pts[n - 1].distKm || 0,
      sourceName,
      isExecution
    };
  }

  function sampleGhostTwinAtSec(ref, elapsedSec) {
    const pts = ref.pts;
    const cum = ref.cumSec;
    const n = pts.length;
    const t = Math.max(0, Math.min(ref.totalSec, Number(elapsedSec) || 0));

    if (t <= 0) {
      return { lat: pts[0].lat, lon: pts[0].lon, distKm: pts[0].distKm || 0, speedKmh: Number(pts[0].speedKmh) || 0, finished: false };
    }
    if (t >= ref.totalSec) {
      const last = pts[n - 1];
      return { lat: last.lat, lon: last.lon, distKm: last.distKm || 0, speedKmh: Number(last.speedKmh) || 0, finished: true };
    }

    // Binary search for segment [lo, lo + 1] containing t
    let lo = 0;
    let hi = n - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= t) lo = mid;
      else hi = mid;
    }
    const dt = Math.max(0.001, cum[lo + 1] - cum[lo]);
    const frac = Math.max(0, Math.min(1, (t - cum[lo]) / dt));
    const p0 = pts[lo];
    const p1 = pts[lo + 1];
    return {
      lat: p0.lat + (p1.lat - p0.lat) * frac,
      lon: p0.lon + (p1.lon - p0.lon) * frac,
      distKm: (p0.distKm || 0) + ((p1.distKm || 0) - (p0.distKm || 0)) * frac,
      speedKmh: Number(((Number(p0.speedKmh) || 0) + ((Number(p1.speedKmh) || 0) - (Number(p0.speedKmh) || 0)) * frac).toFixed(1)),
      finished: false
    };
  }

  function formatTwinDistDelta(meters) {
    const m = Math.round(Number(meters) || 0);
    const sign = m >= 0 ? '+' : '−';
    const abs = Math.abs(m);
    if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(2)} km`;
    return `${sign}${abs} m`;
  }

  function updateGhostTwinLive() {
    const enabled = Boolean(state.mapSettings && state.mapSettings.showGhostTwin !== false);
    if (!state.follow.active || !enabled) {
      state.follow.ghostState = null;
      clearGhostTwinMarker();
      return null;
    }

    const route = getActiveRoute();
    const ref = getGhostReferenceData(route);
    if (!ref) {
      state.follow.ghostState = null;
      clearGhostTwinMarker();
      return null;
    }

    const elapsedSec =
      state.follow.mode === 'sim' && Number.isFinite(state.follow.twinSimSec)
        ? state.follow.twinSimSec
        : (state.follow.elapsedMs || 0) / 1000;

    const twin = sampleGhostTwinAtSec(ref, elapsedSec);

    let deltaDistM = 0;
    let deltaSpeedKmh = 0;
    let refSpdAtMyPos = twin.speedKmh;

    const p = state.follow.progress;
    if (p && p.point) {
      const curLat = state.follow.lastCoord ? state.follow.lastCoord.lat : p.point.lat;
      const curLon = state.follow.lastCoord ? state.follow.lastCoord.lon : p.point.lon;
      const myRefIdx = window.GPXEngine.findNearestTrackIndex(ref.pts, curLat, curLon);
      const myRefPt = ref.pts[myRefIdx] || p.point;
      const myDistKm = Number(myRefPt.distKm) || 0;
      refSpdAtMyPos = Number(myRefPt.speedKmh) || 0;
      // Positive = user ahead of twin; Negative = twin ahead of user
      deltaDistM = Math.round((myDistKm - twin.distKm) * 1000);
      // Difference between user's current speed and reference speed at user's exact point
      deltaSpeedKmh = Number(((Number(p.liveSpeedKmh) || 0) - refSpdAtMyPos).toFixed(1));
    }

    const actMeta = getActivityMeta(route.activity);
    const speedTxt = `${twin.speedKmh.toFixed(1)} km/h`;
    const html = `
      <div class="ghost-twin-wrap">
        <div class="ghost-twin-speed">${speedTxt}</div>
        <div class="ghost-twin-avatar">${actMeta.twinIcon}</div>
      </div>`;

    if (liveLayerGroup) {
      const icon = L.divIcon({
        className: '',
        html,
        iconSize: [64, 42],
        iconAnchor: [32, 30]
      });
      if (!ghostTwinMarker) {
        ghostTwinMarker = L.marker([twin.lat, twin.lon], { icon, interactive: false, zIndexOffset: 880 }).addTo(liveLayerGroup);
      } else {
        ghostTwinMarker.setLatLng([twin.lat, twin.lon]);
        ghostTwinMarker.setIcon(icon);
      }
    }

    const ghostState = {
      ...twin,
      deltaDistM,
      deltaSpeedKmh,
      refSpdAtMyPos,
      sourceName: ref.sourceName,
      isExecution: ref.isExecution
    };
    state.follow.ghostState = ghostState;
    return ghostState;
  }

  function renderLiveTelemetryDrawer() {
    const card = $('liveTurnCard');
    const arrowEl = $('liveTurnArrow');
    const distEl = $('liveTurnDist');
    const titleEl = $('liveTurnTitle');
    const subEl = $('liveTurnSub');
    if (!card || !arrowEl) return;

    const f = state.follow;
    const r = state.record;
    card.classList.remove('turn-left', 'turn-right', 'turn-sharp', 'turn-straight');
    const eleLblEl = $('liveDrawerEleLbl');
    const eleValEl = $('liveDrawerEle');
    const extraLblEl = $('liveDrawerExtraLbl');
    const extraValEl = $('liveDrawerExtra');
    if (eleValEl) eleValEl.classList.remove('live-val-pos', 'live-val-neg');
    if (extraValEl) extraValEl.classList.remove('live-val-pos', 'live-val-neg');

    // Priority 1: Active Follow Mode (real GPS or Simulation) -> shows 50m continuous turn > 35° + follow telemetry + Gemelo
    if (f.active && f.progress) {
      const p = f.progress;
      const turn = f.upcomingTurn || { direction: 'straight', distanceM: null, angleDeg: 0, sharp: false, bearingDeg: 0 };

      if (turn.direction === 'right') {
        card.classList.add('turn-right');
        if (turn.sharp) card.classList.add('turn-sharp');
        arrowEl.textContent = turn.sharp ? '↪' : '↱';
        distEl.textContent = `en ${turn.distanceM} m`;
        titleEl.textContent = turn.sharp ? 'Giro cerrado a la derecha' : 'Desviación a la derecha';
        subEl.textContent = `Giro continuo +${turn.angleDeg}° en los próximos 50 m`;
      } else if (turn.direction === 'left') {
        card.classList.add('turn-left');
        if (turn.sharp) card.classList.add('turn-sharp');
        arrowEl.textContent = turn.sharp ? '↩' : '↰';
        distEl.textContent = `en ${turn.distanceM} m`;
        titleEl.textContent = turn.sharp ? 'Giro cerrado a la izquierda' : 'Desviación a la izquierda';
        subEl.textContent = `Giro continuo -${turn.angleDeg}° en los próximos 50 m`;
      } else if (turn.direction === 'finish') {
        card.classList.add('turn-straight');
        arrowEl.textContent = '🏁';
        distEl.textContent = `${turn.distanceM} m`;
        titleEl.textContent = 'Llegando a la meta';
        subEl.textContent = 'Tramo final del recorrido';
      } else {
        card.classList.add('turn-straight');
        arrowEl.textContent = '⬆';
        distEl.textContent = 'Recto · 50 m';
        titleEl.textContent = `Sigue de frente (${formatCardinal(turn.bearingDeg || 0)})`;
        subEl.textContent = p.isOffTrack
          ? `⚠ Fuera de ruta a ${p.offTrackMeters} m`
          : 'Sin giros continuos > 35° en los próximos 50 m';
      }

      $('liveDrawerSpeed').textContent = `${p.liveSpeedKmh.toFixed(1)} km/h`;
      $('liveDrawerDistLbl').textContent = 'Hecho / Queda';
      $('liveDrawerDist').textContent = `${p.completedKm.toFixed(2)} / ${p.remainingKm.toFixed(2)} km`;
      $('liveDrawerTime').textContent = formatDurationHMS(f.elapsedMs);
      $('liveDrawerAscLbl').textContent = 'Subida queda';
      $('liveDrawerAsc').textContent = `+${p.remainingAscentM} m`;

      const ghost = updateGhostTwinLive();
      if (ghost) {
        // Gemelo ON: replace Altitud -> Δ Vel. punto; replace Orientación/Extra -> 👥 Gemelo (±m)
        if (eleLblEl) {
          eleLblEl.textContent = 'Δ Vel. punto';
          eleLblEl.setAttribute('data-help', `Diferencia entre tu velocidad actual y la velocidad de «${ghost.sourceName}» en este punto (${ghost.refSpdAtMyPos.toFixed(1)} km/h).`);
        }
        if (eleValEl) {
          const sSign = ghost.deltaSpeedKmh >= 0 ? '+' : '−';
          eleValEl.textContent = `${sSign}${Math.abs(ghost.deltaSpeedKmh).toFixed(1)} km/h`;
          eleValEl.classList.add(ghost.deltaSpeedKmh >= 0 ? 'live-val-pos' : 'live-val-neg');
        }
        if (extraLblEl) {
          extraLblEl.textContent = ghost.isExecution ? '👥 Gemelo (Rec.)' : '👥 Gemelo';
          extraLblEl.setAttribute('data-help', `Ventaja respecto a tu gemelo virtual sobre «${ghost.sourceName}» (+ vas delante, − el gemelo va delante).`);
        }
        if (extraValEl) {
          extraValEl.textContent = formatTwinDistDelta(ghost.deltaDistM);
          extraValEl.classList.add(ghost.deltaDistM >= 0 ? 'live-val-pos' : 'live-val-neg');
        }
      } else {
        if (eleLblEl) {
          eleLblEl.textContent = 'Altitud';
          eleLblEl.removeAttribute('data-help');
        }
        if (eleValEl) eleValEl.textContent = `${p.currentEle} m`;
        const liveHrFollow =
          (state.bleHr.connected && Number.isFinite(state.bleHr.currentBpm) ? state.bleHr.currentBpm : null) ||
          (p.point && Number.isFinite(p.point.hr) ? p.point.hr : null);
        if (liveHrFollow) {
          if (extraLblEl) extraLblEl.textContent = 'Pulso ❤️';
          if (extraValEl) extraValEl.textContent = `${liveHrFollow} lpm`;
        } else {
          if (extraLblEl) extraLblEl.textContent = p.nextPoi ? 'Próx. POI' : 'Orientación';
          if (p.nextPoi) {
            const dStr = p.nextPoi.distanceKm < 1 ? `${Math.round(p.nextPoi.distanceKm * 1000)} m` : `${p.nextPoi.distanceKm.toFixed(1)} km`;
            if (extraValEl) extraValEl.textContent = `${dStr} · ${p.nextPoi.poi.name.slice(0, 14)}`;
          } else if (extraValEl) {
            extraValEl.textContent = state.compass.mode === 'heading' ? 'Rumbo arriba' : 'Norte arriba';
          }
        }
      }
      return;
    }

    // Priority 2: Active GPS Recording Mode (without following a route)
    if (eleLblEl) eleLblEl.textContent = 'Altitud';
    if (r.active) {
      const analyzed = window.GPXEngine.analyzeTrack(r.points, 'senderismo');
      const lastPt = analyzed.points[analyzed.points.length - 1];
      const heading = Number.isFinite(r.lastBearing) ? r.lastBearing : state.compass.headingDeg || 0;
      const spd = Number.isFinite(r.lastSpeedKmh) ? r.lastSpeedKmh : (lastPt ? lastPt.speedKmh : 0);
      const sleepMs = getSleepIntervalMs(state.gpsSettings.sampleMode);

      if (r.paused || r.autoPaused) {
        card.classList.add('turn-right');
        arrowEl.textContent = '⏸';
        distEl.textContent = r.autoPaused ? 'Auto-pausa' : 'En pausa';
        titleEl.textContent = r.autoPaused ? 'Velocidad < 0,5 km/h' : 'Grabación pausada';
        subEl.textContent = r.autoPaused ? 'Se reanuda sola al volver a caminar' : 'Pulsa Reanudar para seguir grabando';
      } else if (sleepMs > 0 && r.gpsSleeping) {
        const remS = Math.max(0, Math.ceil((r.nextWakeAt - Date.now()) / 1000));
        const mm = String(Math.floor(remS / 60)).padStart(2, '0');
        const ss = String(remS % 60).padStart(2, '0');
        card.classList.add('turn-straight');
        arrowEl.textContent = '🔋';
        distEl.textContent = `GPS OFF · ${mm}:${ss}`;
        titleEl.textContent = `Ahorro máximo (${r.points.length} pts)`;
        subEl.textContent = 'Chip GPS desconectado hasta la próxima lectura';
      } else {
        card.classList.add('turn-straight');
        arrowEl.textContent = '🧭';
        distEl.textContent = `${formatCardinal(heading)} ${Math.round(heading)}°`;
        titleEl.textContent = `Grabando · ${r.points.length} pts`;
        subEl.textContent = `Muestreo: ${state.gpsSettings.sampleMode} · ${state.gpsSettings.autoPause ? 'Auto-pausa ON' : 'Auto-pausa OFF'}`;
      }

      $('liveDrawerSpeed').textContent = `${spd.toFixed(1)} km/h`;
      $('liveDrawerDistLbl').textContent = 'Grabado';
      $('liveDrawerDist').textContent = `${analyzed.stats.distanceKm.toFixed(2)} km`;
      $('liveDrawerTime').textContent = formatDurationHMS(r.elapsedMs);
      $('liveDrawerEle').textContent = `${lastPt ? Math.round(lastPt.ele) : 0} m`;
      $('liveDrawerAscLbl').textContent = 'Desnivel +';
      $('liveDrawerAsc').textContent = `+${analyzed.stats.ascentM} m`;
      if (state.bleHr.connected && Number.isFinite(state.bleHr.currentBpm)) {
        $('liveDrawerExtraLbl').textContent = 'Pulso ❤️';
        $('liveDrawerExtra').textContent = `${state.bleHr.currentBpm} lpm`;
      } else {
        $('liveDrawerExtraLbl').textContent = 'POIs / Puntos';
        $('liveDrawerExtra').textContent = `${r.pois.length} POIs · ${r.points.length} pts`;
      }
      return;
    }

    // Idle state
    arrowEl.textContent = '🧭';
    distEl.textContent = 'En espera';
    titleEl.textContent = 'Sin navegación ni grabación activa';
    subEl.textContent = 'Inicia «Seguir ruta» (para giros a 50 m) o «Grabar GPS»';
    $('liveDrawerSpeed').textContent = '0.0 km/h';
    $('liveDrawerDistLbl').textContent = 'Distancia';
    $('liveDrawerDist').textContent = '0.00 km';
    $('liveDrawerTime').textContent = '00:00:00';
    $('liveDrawerEle').textContent = '0 m';
    $('liveDrawerAscLbl').textContent = 'Desnivel +';
    $('liveDrawerAsc').textContent = '+0 m';
    $('liveDrawerExtraLbl').textContent = state.bleHr.connected ? 'Pulso ❤️' : 'Orientación';
    $('liveDrawerExtra').textContent =
      state.bleHr.connected && Number.isFinite(state.bleHr.currentBpm)
        ? `${state.bleHr.currentBpm} lpm`
        : state.compass.mode === 'heading'
          ? 'Rumbo arriba'
          : 'Norte arriba';
  }

  /* ========================================================================
     TAB 4: Follow Active Route (GPS / Sim) & Record GPS (Adaptive + Auto-Pause)
     ======================================================================== */

  function renderFollowPanel(route) {
    if ($('followRouteName')) {
      $('followRouteName').textContent = route ? route.name : 'Ninguna ruta seleccionada';
    }
    updateFollowUI();
  }

  function startFollowElapsedTimer() {
    if (state.follow.timerId) clearInterval(state.follow.timerId);
    state.follow.startTime = Date.now();
    state.follow.elapsedMs = 0;
    state.follow.twinSimSec = 0;
    state.follow.timerId = setInterval(() => {
      if (!state.follow.active) return;
      if (state.follow.mode === 'sim' && state.follow.simPaused) return;
      state.follow.elapsedMs += 1000;
      if (state.follow.mode === 'gps') {
        updateGhostTwinLive();
      }
      if (state.chartMode === 'live') renderLiveTelemetryDrawer();
    }, 1000);
  }

  function startRealGpsFollow() {
    const route = getActiveRoute();
    if (!route) return toast('Selecciona una ruta primero.');
    if (!navigator.geolocation) return toast('Tu navegador no soporta GPS. Usa el Simulador.');
    stopFollow();
    lastUserMapDragAt = 0;
    lastAutoGpsPanAt = 0;
    state.follow.active = true;
    state.follow.mode = 'gps';
    state.follow.lastCoord = null;
    startFollowElapsedTimer();
    setTelemetryMode('live', true);
    updateGhostTwinLive();
    toast('Activando seguimiento GPS real...');
    state.follow.watchId = navigator.geolocation.watchPosition(
      (pos) => applyFollowPosition(pos.coords.latitude, pos.coords.longitude, pos.coords.speed, pos.coords.heading),
      (err) => {
        toast('Error GPS: ' + err.message);
        stopFollow();
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );
    updateFollowUI();
  }

  function startSimulatedFollow() {
    const route = getActiveRoute();
    if (!route || route.analyzed.points.length < 2) return toast('Selecciona una ruta primero.');
    stopFollow();
    lastUserMapDragAt = 0;
    lastAutoGpsPanAt = 0;
    state.follow.active = true;
    state.follow.mode = 'sim';
    state.follow.simIndex = 0;
    state.follow.simPaused = false;
    state.follow.lastCoord = null;
    startFollowElapsedTimer();
    setTelemetryMode('live', true);
    $('simSlider').max = route.analyzed.points.length - 1;
    $('simSlider').value = 0;
    stepSimulation(0);
    runSimLoop();
    updateFollowUI();
    toast('Simulación GPS iniciada: observa giros a 50 m, Gemelo y datos en «GPS».');
  }

  function runSimLoop() {
    if (state.follow.simTimer) clearInterval(state.follow.simTimer);
    const intervalMs = Math.max(120, Math.round(900 / state.follow.simSpeed));
    state.follow.simTimer = setInterval(() => {
      if (!state.follow.active || state.follow.mode !== 'sim' || state.follow.simPaused) return;
      const route = getActiveRoute();
      if (!route) return stopFollow();
      if (state.follow.simIndex < route.analyzed.points.length - 1) {
        state.follow.simIndex += 1;
        stepSimulation(state.follow.simIndex);
      } else {
        state.follow.simPaused = true;
        updateFollowUI();
        toast('¡Meta alcanzada en la simulación!');
      }
    }, intervalMs);
  }

  function stepSimulation(idx) {
    const route = getActiveRoute();
    if (!route) return;
    const pts = route.analyzed.points;
    const safeIdx = Math.max(0, Math.min(pts.length - 1, idx));
    state.follow.simIndex = safeIdx;
    const pt = pts[safeIdx];
    $('simSlider').value = safeIdx;
    const ref = getGhostReferenceData(route);
    if (ref && pts.length > 1) {
      // Advance virtual twin evenly with average reference pace so terrain/execution variations show live ±m & ±km/h
      state.follow.twinSimSec = (safeIdx / (pts.length - 1)) * ref.totalSec;
    }
    let simHeading = null;
    if (safeIdx < pts.length - 1) {
      const nxt = pts[safeIdx + 1];
      simHeading = window.GPXEngine.computeBearingDeg(pt.lat, pt.lon, nxt.lat, nxt.lon);
    }
    // Slight realistic ±6% pace variation in simulation so Δ Vel. punto displays live fluctuations
    const simSpdKmh = Math.max(1.2, pt.speedKmh * (1 + 0.06 * Math.sin(safeIdx * 0.35)));
    applyFollowPosition(pt.lat, pt.lon, simSpdKmh / 3.6, simHeading);
  }

  function triggerOffTrackAlert(meters) {
    const audioEnabled = $('chkFollowAudioAlert') ? $('chkFollowAudioAlert').checked : true;
    const now = Date.now();
    if (now - state.follow.lastOffTrackAlertAt < 15000) return;
    state.follow.lastOffTrackAlertAt = now;

    toast(`⚠ Aviso: estás a ${meters} m fuera de la ruta.`);
    if (!audioEnabled) return;

    try {
      if (navigator.vibrate) navigator.vibrate([220, 100, 220]);
    } catch (_) {}

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      [0, 0.22].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime + offset);
        gain.gain.setValueAtTime(0.14, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + 0.17);
      });
      setTimeout(() => ctx.close().catch(() => {}), 600);
    } catch (_) {}
  }

  function triggerPoiProximityAlert(poi, meters) {
    const audioEnabled = $('chkFollowAudioAlert') ? $('chkFollowAudioAlert').checked : true;
    toast(`🔔 ¡Punto de interés a ${meters} m! ${poi.name}`);
    highlightPoiInList(poi.id);
    if (!audioEnabled) return;

    try {
      if (navigator.vibrate) navigator.vibrate([120, 60, 180]);
    } catch (_) {}

    // Pleasant, clearly recognizable ascending 3-note bell chime (C5 -> E5 -> G5)
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = [
        { freq: 523.25, t: 0.0, dur: 0.16 },
        { freq: 659.25, t: 0.14, dur: 0.16 },
        { freq: 783.99, t: 0.28, dur: 0.30 }
      ];
      notes.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, ctx.currentTime + n.t);
        gain.gain.setValueAtTime(0.001, ctx.currentTime + n.t);
        gain.gain.linearRampToValueAtTime(0.18, ctx.currentTime + n.t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + n.t + n.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + n.t);
        osc.stop(ctx.currentTime + n.t + n.dur + 0.02);
      });
      setTimeout(() => ctx.close().catch(() => {}), 850);
    } catch (_) {}
  }

  function applyFollowPosition(lat, lon, speedMs, gpsHeading = null) {
    const route = getActiveRoute();
    if (!route) return;
    const nowMs = Date.now();
    if (state.follow.mode === 'gps' && state.follow.lastCoord && isSpuriousGpsJump(state.follow.lastCoord, lat, lon, nowMs, route.activity)) {
      return; // Ignore physically impossible GPS jump
    }
    const progress = window.GPXEngine.computeFollowProgress(route.analyzed, route.pois, lat, lon);
    if (!progress) return;
    progress.isOffTrack = progress.offTrackMeters > 50;
    progress.liveSpeedKmh = Number.isFinite(speedMs) && speedMs > 0
      ? Number((speedMs * 3.6).toFixed(1))
      : progress.point.speedKmh;
    state.follow.progress = progress;

    // Detect continuous turn (> 35°) in the next 50 m along the route
    const turnInfo = window.GPXEngine.detectUpcomingTurn(route.analyzed.points, progress.index, 50, 35);
    state.follow.upcomingTurn = turnInfo;

    // Record smoothed movement direction from last GPS points (no magnetic compass)
    recordGpsHeadingPoint(lat, lon);
    let moveHeading = getMovementHeadingDeg();
    if (moveHeading === null && Number.isFinite(gpsHeading)) moveHeading = gpsHeading;
    if (moveHeading === null && Number.isFinite(turnInfo.bearingDeg)) moveHeading = turnInfo.bearingDeg;
    state.follow.lastCoord = { lat, lon, time: nowMs };
    if (state.compass.mode === 'heading' && Number.isFinite(moveHeading)) {
      applyMapHeading(moveHeading);
    }
    // Keep position indicator roughly centered while following (unless user just panned manually or app is hidden)
    autoCenterMapOnLiveGps(lat, lon);

    if (progress.isOffTrack) {
      triggerOffTrackAlert(progress.offTrackMeters);
    } else {
      state.follow.lastOffTrackAlertAt = 0;
    }

    // Check first-time proximity (< 30 m) to any POI along the route
    if (Array.isArray(route.pois) && route.pois.length > 0) {
      for (const poi of route.pois) {
        if (!poi || !Number.isFinite(poi.lat) || !Number.isFinite(poi.lon)) continue;
        if (state.follow.announcedPoiIds.has(poi.id)) continue;
        const distM = window.GPXEngine.haversineMeters(lat, lon, poi.lat, poi.lon);
        if (distM <= 30) {
          state.follow.announcedPoiIds.add(poi.id);
          triggerPoiProximityAlert(poi, Math.round(distM));
          break;
        }
      }
    }

    if (!userGpsMarker) {
      const icon = createGpsUserIcon(state.compass.headingDeg);
      userGpsMarker = L.marker([lat, lon], { icon, zIndexOffset: 900 }).addTo(liveLayerGroup);
      ensureCompassSensor();
    } else {
      userGpsMarker.setLatLng([lat, lon]);
    }
    updateCompassHeadingLine();

    renderRouteOnMap(route, false);
    renderTelemetryBar(route, progress);
    chart.setProgressIndex(progress.index);
    updateFollowUI();
    renderLiveTelemetryDrawer();
  }

  function stopFollow() {
    if (state.follow.watchId !== null) navigator.geolocation.clearWatch(state.follow.watchId);
    if (state.follow.simTimer) clearInterval(state.follow.simTimer);
    if (state.follow.timerId) clearInterval(state.follow.timerId);
    state.follow.watchId = null;
    state.follow.simTimer = null;
    state.follow.timerId = null;
    state.follow.active = false;
    state.follow.mode = null;
    state.follow.progress = null;
    state.follow.upcomingTurn = null;
    state.follow.lastCoord = null;
    state.follow.elapsedMs = 0;
    state.follow.twinSimSec = 0;
    state.follow.ghostState = null;
    state.follow.lastOffTrackAlertAt = 0;
    state.follow.announcedPoiIds = new Set();
    clearGhostTwinMarker();
    if (userGpsMarker && !state.record.active) {
      liveLayerGroup.removeLayer(userGpsMarker);
      userGpsMarker = null;
      updateCompassHeadingLine();
    }
    const route = getActiveRoute();
    if (route) {
      renderRouteOnMap(route, false);
      renderTelemetryBar(route, null);
      chart.setProgressIndex(null);
    }
    updateFollowUI();
    renderLiveTelemetryDrawer();
    syncTelemetryExecutionControls();
  }

  function formatClimbHudText(climbInfo) {
    if (!climbInfo) return 'Llano';
    if (climbInfo.climbing && climbInfo.distanceM > 0) {
      return climbInfo.distanceM >= 1000
        ? `${(climbInfo.distanceM / 1000).toFixed(2)} km`
        : `${climbInfo.distanceM} m`;
    }
    return climbInfo.state === 'down' ? 'Bajada' : 'Llano';
  }

  function formatPaceMinKm(kmh) {
    if (!Number.isFinite(kmh) || kmh < 0.5) return '--:--';
    const minPerKm = 60 / kmh;
    let pM = Math.floor(minPerKm);
    let pS = Math.round((minPerKm - pM) * 60);
    if (pS === 60) { pM += 1; pS = 0; }
    return `${pM}:${String(pS).padStart(2, '0')} /km`;
  }

  function renderMapHud() {
    const hud = $('mapHud');
    const offBadge = $('hudOffTrackBadge');
    const modeBtn = $('btnToggleHudMode');
    if (!hud) return;

    const f = state.follow;
    const r = state.record;
    const hasFollow = Boolean(f.active && f.progress);
    const hasRec = Boolean(r.active);

    if (!hasFollow && !hasRec) {
      hud.classList.remove('visible');
      if (offBadge) offBadge.style.display = 'none';
      if (modeBtn) modeBtn.style.display = 'none';
      return;
    }

    hud.classList.add('visible');
    const activeRoute = getActiveRoute();

    // Determine route progress (directly from Follow, or projected onto active route during Recording)
    let routeProgress = hasFollow && activeRoute ? f.progress : null;
    if (!routeProgress && hasRec && activeRoute && r.points.length > 0) {
      const lastRaw = r.points[r.points.length - 1];
      routeProgress = window.GPXEngine.computeFollowProgress(
        activeRoute.analyzed,
        activeRoute.pois,
        lastRaw.lat,
        lastRaw.lon
      );
    }

    const canShowRouteMode = Boolean(activeRoute && routeProgress);
    const effectiveMode = canShowRouteMode && state.hudMode !== 'gps' ? 'route' : 'gps';

    if (modeBtn) {
      if (canShowRouteMode) {
        modeBtn.style.display = 'inline-flex';
        modeBtn.textContent = effectiveMode === 'route' ? 'Ruta ⇄' : 'Ritmo ⇄';
        modeBtn.title =
          effectiveMode === 'route'
            ? 'Mostrando datos de ruta · Pulsa para ver Ritmo / Pendiente GPS'
            : 'Mostrando datos GPS · Pulsa para ver ETA / Restante de ruta';
      } else {
        modeBtn.style.display = 'none';
      }
    }

    // Compute average speed & slope depending on active session
    let avgKmh = 0;
    let curSlope = 0;
    let climbAhead = null;
    let climbRecorded = null;

    if (hasFollow) {
      const p = f.progress;
      const defaultSpd = activeRoute && activeRoute.activity === 'bici' ? 14 : 4.2;
      const routeAvgSpd =
        activeRoute && activeRoute.analyzed && activeRoute.analyzed.stats && activeRoute.analyzed.stats.avgSpeedKmh > 0.5
          ? activeRoute.analyzed.stats.avgSpeedKmh
          : defaultSpd;
      const elapsedHrs = (f.elapsedMs || 0) / 3600000;
      avgKmh = routeAvgSpd;
      if (f.mode === 'real' && elapsedHrs >= 15 / 3600 && p.completedKm >= 0.02) {
        avgKmh = p.completedKm / elapsedHrs;
      } else if (Number.isFinite(p.liveSpeedKmh) && p.liveSpeedKmh >= 0.5) {
        avgKmh = p.liveSpeedKmh;
      }
      curSlope = p.point && Number.isFinite(p.point.slopePct) ? p.point.slopePct : 0;
      if (activeRoute && activeRoute.analyzed && window.GPXEngine.computeCurrentClimbAhead) {
        climbAhead = window.GPXEngine.computeCurrentClimbAhead(activeRoute.analyzed.points, p.index, 1.5, 50);
      }
    }

    if (hasRec && (!hasFollow || effectiveMode === 'gps')) {
      const analyzed = window.GPXEngine.analyzeTrack(r.points, 'senderismo');
      const lastPt = analyzed.points[analyzed.points.length - 1];
      const dispSpd = r.autoPaused ? 0 : (Number.isFinite(r.lastSpeedKmh) ? r.lastSpeedKmh : (lastPt ? lastPt.speedKmh : 0));
      const elapsedHrs = (r.elapsedMs || 0) / 3600000;
      const recAvgKmh =
        elapsedHrs >= 5 / 3600 && analyzed.stats.distanceKm >= 0.01
          ? analyzed.stats.distanceKm / elapsedHrs
          : dispSpd;
      if (!hasFollow) {
        avgKmh = recAvgKmh;
        curSlope = lastPt && Number.isFinite(lastPt.slopePct) ? lastPt.slopePct : 0;
      }
      if (window.GPXEngine.computeCurrentClimbRecorded) {
        climbRecorded = window.GPXEngine.computeCurrentClimbRecorded(analyzed.points, 1.5, 50);
      }
      if (!climbAhead && activeRoute && routeProgress && window.GPXEngine.computeCurrentClimbAhead) {
        climbAhead = window.GPXEngine.computeCurrentClimbAhead(activeRoute.analyzed.points, routeProgress.index, 1.5, 50);
      }
    }

    if (effectiveMode === 'route' && canShowRouteMode) {
      const defaultSpd = activeRoute.activity === 'bici' ? 14 : 4.2;
      const routeAvgSpd =
        activeRoute.analyzed && activeRoute.analyzed.stats && activeRoute.analyzed.stats.avgSpeedKmh > 0.5
          ? activeRoute.analyzed.stats.avgSpeedKmh
          : defaultSpd;
      const etaPace = avgKmh >= 0.8 ? avgKmh : routeAvgSpd;
      let etaText = 'Meta';
      if (routeProgress.remainingKm > 0.02 && etaPace > 0) {
        const etaDate = new Date(Date.now() + (routeProgress.remainingKm / etaPace) * 3600000);
        etaText = etaDate.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
      }
      if ($('hudEtaLbl')) $('hudEtaLbl').textContent = 'ETA';
      if ($('hudEta')) $('hudEta').textContent = etaText;
      if ($('hudDistRemLbl')) $('hudDistRemLbl').textContent = 'Restante';
      if ($('hudDistRem')) $('hudDistRem').textContent = `${routeProgress.remainingKm.toFixed(2)} km`;
      if ($('hudAvgSpeedLbl')) $('hudAvgSpeedLbl').textContent = 'Vel. media';
      if ($('hudAvgSpeed')) $('hudAvgSpeed').textContent = `${avgKmh.toFixed(1)} km/h`;
      if ($('hudClimbDistLbl')) $('hudClimbDistLbl').textContent = 'Dist. subida';
      if ($('hudClimbDist')) {
        $('hudClimbDist').textContent = formatClimbHudText(climbAhead);
        $('hudClimbDist').title = climbAhead && climbAhead.climbing
          ? `Quedan ${climbAhead.distanceM} m de subida (+${climbAhead.gainM} m) hasta bajada o ≥50 m llanos`
          : 'Sin subida continua activa en este tramo';
      }
    } else {
      const climbUse = hasFollow ? climbAhead : climbRecorded;
      const slopeText = `${curSlope > 0 ? '+' : ''}${curSlope.toFixed(1)}%`;
      if ($('hudEtaLbl')) $('hudEtaLbl').textContent = 'Ritmo';
      if ($('hudEta')) $('hudEta').textContent = formatPaceMinKm(avgKmh);
      if ($('hudDistRemLbl')) $('hudDistRemLbl').textContent = 'Pendiente';
      if ($('hudDistRem')) $('hudDistRem').textContent = slopeText;
      if ($('hudAvgSpeedLbl')) $('hudAvgSpeedLbl').textContent = 'Vel. media';
      if ($('hudAvgSpeed')) $('hudAvgSpeed').textContent = `${avgKmh.toFixed(1)} km/h`;
      if ($('hudClimbDistLbl')) $('hudClimbDistLbl').textContent = 'Dist. subida';
      if ($('hudClimbDist')) {
        $('hudClimbDist').textContent = formatClimbHudText(climbUse);
        $('hudClimbDist').title = climbUse && climbUse.climbing
          ? `${hasFollow ? 'Quedan' : 'Llevas'} ${climbUse.distanceM} m de subida continua (+${climbUse.gainM} m)`
          : 'Sin subida continua activa en este tramo';
      }
    }

    if (offBadge) {
      const showOff = Boolean(hasFollow && f.progress && f.progress.isOffTrack);
      offBadge.style.display = showOff ? 'inline-flex' : 'none';
      if (showOff) offBadge.textContent = `⚠ FUERA DE RUTA (${f.progress.offTrackMeters} m)`;
    }
  }

  let screenWakeLockSentinel = null;
  let lastKeepScreenOnState = null;

  function syncScreenWakeLock() {
    const shouldKeepAwake = Boolean(
      (state.follow && state.follow.active) || (state.record && state.record.active)
    );
    if (lastKeepScreenOnState !== shouldKeepAwake) {
      lastKeepScreenOnState = shouldKeepAwake;
      const bridge = window.GeoDataAndroid;
      if (bridge && typeof bridge.setKeepScreenOn === 'function') {
        try { bridge.setKeepScreenOn(shouldKeepAwake); } catch (_) {}
      }
    }
    if (navigator.wakeLock && typeof navigator.wakeLock.request === 'function') {
      if (shouldKeepAwake) {
        if (!screenWakeLockSentinel && document.visibilityState === 'visible') {
          navigator.wakeLock.request('screen').then((sentinel) => {
            screenWakeLockSentinel = sentinel;
            sentinel.addEventListener('release', () => {
              if (screenWakeLockSentinel === sentinel) screenWakeLockSentinel = null;
            });
          }).catch(() => {});
        }
      } else if (screenWakeLockSentinel) {
        const s = screenWakeLockSentinel;
        screenWakeLockSentinel = null;
        s.release().catch(() => {});
      }
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      lastKeepScreenOnState = null;
      syncScreenWakeLock();
    }
  });

  function updateFollowUI() {
    const f = state.follow;
    const p = f.progress;
    syncScreenWakeLock();
    if ($('followActiveBox')) $('followActiveBox').style.display = f.active ? 'block' : 'none';
    if ($('simControlsBox')) $('simControlsBox').style.display = f.active && f.mode === 'sim' ? 'flex' : 'none';
    if ($('btnStopFollow')) $('btnStopFollow').style.display = f.active ? 'inline-flex' : 'none';
    if ($('btnSimToggle')) $('btnSimToggle').textContent = f.simPaused ? '▶ Reanudar' : '⏸ Pausar';

    // Sync compact icon-only on-map Seguir button
    const mapFollowBtn = $('btnMapFollowToggle');
    if (mapFollowBtn) {
      mapFollowBtn.classList.toggle('is-active', Boolean(f.active));
      mapFollowBtn.textContent = f.active ? '■' : '🧭';
    }

    if (f.active && p) {
      if ($('flCompleted')) $('flCompleted').textContent = `${p.completedKm.toFixed(2)} km`;
      if ($('flRemaining')) $('flRemaining').textContent = `${p.remainingKm.toFixed(2)} km`;
      if ($('flRemAscent')) $('flRemAscent').textContent = `+${p.remainingAscentM} m`;
      if ($('flRemDescent')) $('flRemDescent').textContent = `-${p.remainingDescentM} m`;
      if ($('flCurrentEle')) $('flCurrentEle').textContent = `${p.currentEle} m`;
      if ($('flRemMaxEle')) $('flRemMaxEle').textContent = `${p.remainingMaxEle} m`;
      if ($('flProgressFill')) $('flProgressFill').style.width = `${p.progressPct}%`;
      if ($('flProgressText')) $('flProgressText').textContent = `${p.progressPct}% completado`;

      const nextPoiEl = $('flNextPoi');
      if (nextPoiEl) {
        if (p.nextPoi) {
          const dStr = p.nextPoi.distanceKm < 1 ? `${Math.round(p.nextPoi.distanceKm * 1000)} m` : `${p.nextPoi.distanceKm.toFixed(2)} km`;
          nextPoiEl.innerHTML = `Próximo punto: <strong>${escapeHtml(p.nextPoi.poi.name)}</strong> a ${dStr}`;
        } else {
          nextPoiEl.textContent = 'Tramo final hacia la meta.';
        }
      }
      const offEl = $('flOffTrack');
      if (offEl) {
        offEl.style.display = p.isOffTrack ? 'flex' : 'none';
        if (p.isOffTrack) offEl.textContent = `⚠ Te has alejado ${p.offTrackMeters} m del trazado de la ruta.`;
      }
    }
    renderMapHud();
  }

  /* GPS Recorder (with Adaptive Sampling + Auto-Pause < 0.5 km/h) */
  function clearRecordingPoiMarkers() {
    recordingPoiMarkers.forEach((m) => liveLayerGroup.removeLayer(m));
    recordingPoiMarkers = [];
  }

  function addRecordingPoiMarker(poi) {
    if (state.poisScreenVisible === false) return;
    const cats = window.SanlucarLibrary.POI_CATEGORIES;
    const cat = cats[poi.category] || cats.naturaleza;
    const icon = L.divIcon({
      className: '',
      html: `<div class="poi-marker-pin" style="background:#c0262d"><span>${poi.photo ? '📷' : cat.icon}</span></div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 30],
      popupAnchor: [0, -28]
    });
    const exifBrief = poi.exif ? window.PhotoExifEngine.formatExifLine(poi.exif) : '';
    const popupHtml = `
      <div class="popup-card">
        <div class="popup-cat" style="color:#c0262d">🔴 Grabación · ${cat.icon} ${escapeHtml(cat.label)}</div>
        ${poi.photo ? `<img class="popup-photo-img" src="${poi.photo}" alt="${escapeAttr(poi.name)}" onclick="window.__openRecPoiLightbox('${escapeAttr(poi.id)}')" />` : ''}
        <div class="popup-title">${escapeHtml(poi.name)}</div>
        <div class="popup-desc">${escapeHtml(poi.description || '')}</div>
        ${exifBrief ? `<div class="popup-meta" style="color:var(--accent-pine)">📷 ${escapeHtml(exifBrief)}</div>` : ''}
        <div class="popup-meta mono">${Number(poi.lat).toFixed(5)}, ${Number(poi.lon).toFixed(5)}</div>
        <div style="display:flex;gap:4px">
          <button class="btn btn-primary btn-sm" style="flex:1" onclick="window.__openRecPoiEdit('${escapeAttr(poi.id)}')">✏️ Editar</button>
          <button class="btn btn-secondary btn-sm" onclick="window.__openRecPoiAttachPhoto('${escapeAttr(poi.id)}')" title="Cambiar o quitar foto">📷</button>
          <button class="btn btn-danger btn-sm" onclick="window.__deleteRecPoi('${escapeAttr(poi.id)}')" title="Eliminar punto">🗑</button>
        </div>
      </div>`;
    const m = L.marker([poi.lat, poi.lon], { icon, zIndexOffset: 860 })
      .bindTooltip(`🔴 POI grabación: ${poi.name}`, { direction: 'top' })
      .bindPopup(popupHtml, { maxWidth: 280 })
      .addTo(liveLayerGroup);
    recordingPoiMarkers.push(m);
  }

  function rebuildRecordingPoiMarkers() {
    clearRecordingPoiMarkers();
    (state.record.pois || []).forEach((p) => addRecordingPoiMarker(p));
  }

  function renderRecordingPoisList() {
    const listEl = $('recPoisList');
    const cntEl = $('recPoisListCount');
    const pois = state.record.pois || [];
    if (cntEl) cntEl.textContent = String(pois.length);
    if (!listEl) return;

    if (pois.length === 0) {
      listEl.innerHTML =
        '<p style="font-size:11.5px;color:var(--ink-muted);margin:0">Sin puntos todavía. Pulsa «📍 + Punto aquí» o «🗺 + En el mapa» para añadir puntos a este track (aunque no tengas ninguna ruta activa).</p>';
      return;
    }

    const cats = window.SanlucarLibrary.POI_CATEGORIES;
    listEl.innerHTML = pois
      .map((poi) => {
        const cat = cats[poi.category] || cats.naturaleza;
        const photoBlock = poi.photo
          ? `<div class="poi-photo-wrap" style="margin-top:6px">
              <img class="poi-photo-img" style="max-height:110px" src="${poi.photo}" alt="${escapeAttr(poi.name)}" onclick="window.__openRecPoiLightbox('${escapeAttr(poi.id)}')" />
              ${poi.exif ? `<div class="exif-strip">${renderExifChipsHtml(poi.exif)}</div>` : ''}
            </div>`
          : '';
        return `
          <div class="poi-item" id="rec-poi-card-${escapeAttr(poi.id)}">
            <div class="poi-item-head" data-rec-fly-lat="${poi.lat}" data-rec-fly-lon="${poi.lon}">
              <div class="poi-dot" style="background:#c0262d">${cat.icon}</div>
              <div class="poi-info">
                <div class="poi-name">${escapeHtml(poi.name)}</div>
                <div class="poi-sub mono">${escapeHtml(cat.label)} · ${Number(poi.lat).toFixed(4)}, ${Number(poi.lon).toFixed(4)}</div>
              </div>
            </div>
            ${photoBlock}
            ${poi.description ? `<p class="poi-desc" style="margin-top:4px">${escapeHtml(poi.description)}</p>` : ''}
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">
              <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 6px" onclick="window.__openRecPoiEdit('${escapeAttr(poi.id)}')">✏️ Editar</button>
              <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 6px" onclick="window.__openRecPoiAttachPhoto('${escapeAttr(poi.id)}')">📷 ${poi.photo ? 'Cambiar foto' : 'Añadir foto'}</button>
              ${poi.photo ? `<button type="button" class="btn btn-ghost btn-sm" style="padding:3px 6px;color:var(--accent-danger)" onclick="window.__removeRecPoiPhoto('${escapeAttr(poi.id)}')">🖼 Quitar foto</button>` : ''}
              <button type="button" class="btn btn-ghost btn-sm" style="padding:3px 6px;color:var(--accent-danger)" onclick="window.__deleteRecPoi('${escapeAttr(poi.id)}')">🗑 Eliminar</button>
            </div>
          </div>`;
      })
      .join('');

    listEl.querySelectorAll('[data-rec-fly-lat]').forEach((head) => {
      head.addEventListener('click', () => {
        map.flyTo([parseFloat(head.dataset.recFlyLat), parseFloat(head.dataset.recFlyLon)], 16, { duration: 0.55 });
        if (window.innerWidth <= 920) closeMobileSidebar();
      });
    });
  }

  function deleteRecordingPoi(poiId) {
    const idx = (state.record.pois || []).findIndex((p) => p.id === poiId);
    if (idx < 0) return;
    const poi = state.record.pois[idx];
    if (!confirm(`¿Eliminar el punto "${poi.name}" de la grabación actual?`)) return;
    state.record.pois.splice(idx, 1);
    rebuildRecordingPoiMarkers();
    renderRecordingPoisList();
    saveRecordingDraft();
    updateRecordUI();
    map.closePopup();
    if (!getActiveRoute()) renderRouteDetail(null);
    toast(`Punto «${poi.name}» eliminado de la grabación.`);
  }

  function removeRecordingPoiPhoto(poiId) {
    const poi = (state.record.pois || []).find((p) => p.id === poiId);
    if (!poi || !poi.photo) return;
    if (!confirm(`¿Quitar la foto del punto "${poi.name}"?`)) return;
    poi.photo = null;
    poi.exif = null;
    rebuildRecordingPoiMarkers();
    renderRecordingPoisList();
    saveRecordingDraft();
    map.closePopup();
    toast(`Foto quitada del punto «${poi.name}».`);
  }

  function getSleepIntervalMs(mode) {
    if (mode === 'sleep1m') return 60 * 1000;
    if (mode === 'sleep5m') return 5 * 60 * 1000;
    if (mode === 'sleep10m') return 10 * 60 * 1000;
    return 0;
  }

  function saveRecordingDraft() {
    if (!state.record.active || state.record.isDemo || state.record.points.length < 1) return;
    try {
      localStorage.setItem(
        REC_DRAFT_KEY,
        JSON.stringify({
          savedAt: Date.now(),
          startTime: state.record.startTime,
          elapsedMs: state.record.elapsedMs,
          sampleMode: state.gpsSettings.sampleMode,
          linkedRouteId: state.record.linkedRouteId || null,
          forceNewRoute: Boolean(state.record.forceNewRoute),
          chosenActivity: state.record.chosenActivity || null,
          farRouteChecked: Boolean(state.record.farRouteChecked),
          points: state.record.points,
          pois: state.record.pois
        })
      );
    } catch (_) {}
  }

  function clearRecordingDraft() {
    try {
      localStorage.removeItem(REC_DRAFT_KEY);
    } catch (_) {}
  }

  function saveDraftAsUserRoute(draft) {
    if (!draft || !Array.isArray(draft.points) || draft.points.length < 2) return null;
    const pts = draft.points.filter((p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)));
    if (pts.length < 2) return null;
    const analyzed = window.GPXEngine.analyzeTrack(pts, draft.chosenActivity || 'senderismo');
    const detectedAct =
      draft.chosenActivity ||
      (window.GPXEngine && window.GPXEngine.classifyActivityByMetrics
        ? window.GPXEngine.classifyActivityByMetrics(pts, { name: '' })
        : analyzed.stats.avgSpeedKmh > 11
          ? 'bici'
          : 'senderismo');
    const savedAtMs = Number(draft.savedAt) || Date.now();
    const recovered = {
      id: 'rec-' + Date.now().toString(36),
      name: `Grabación recuperada ${new Date(savedAtMs).toLocaleDateString('es-ES')} ${new Date(savedAtMs).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`,
      zone: 'Mis Rutas',
      recordedAt: new Date(savedAtMs).toISOString(),
      activity: detectedAct,
      difficulty: analyzed.stats.ascentM > 150 || analyzed.stats.distanceKm > 12 ? 'Media' : 'Baja',
      circular: false,
      source: 'Grabación GPS recuperada',
      description: `Recorrido recuperado de borrador automático (${analyzed.stats.distanceKm.toFixed(2)} km, +${analyzed.stats.ascentM} m).`,
      tips: 'Guardado automáticamente para proteger salidas largas en segundo plano.',
      isUserRoute: true,
      track: pts,
      pois: Array.isArray(draft.pois) ? draft.pois : [],
      comments: []
    };
    state.userRoutes.unshift(recovered);
    savePersistedState();
    ensureUserRouteThumbAndPlace(recovered);
    renderCategoryChips();
    renderRoutesList();
    selectRoute(recovered.id, true);
    return recovered;
  }

  function resumeRecordingFromDraft(draft) {
    if (!draft || !Array.isArray(draft.points) || draft.points.length < 1) return;
    stopRecordingSensors();
    if (state.record.timerId) {
      clearInterval(state.record.timerId);
      state.record.timerId = null;
    }
    if (state.record.demoTimerId) {
      clearInterval(state.record.demoTimerId);
      state.record.demoTimerId = null;
    }

    const pts = draft.points
      .filter((p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)))
      .map((p) => ({ ...p, lat: Number(p.lat), lon: Number(p.lon), ele: Number.isFinite(Number(p.ele)) ? Number(p.ele) : 0 }));
    if (pts.length === 0) return;

    const lastPt = pts[pts.length - 1];
    const lastTimeMs = (lastPt.time && !Number.isNaN(Date.parse(lastPt.time))) ? Date.parse(lastPt.time) : (Number(draft.savedAt) || Date.now());

    state.record.active = true;
    state.record.paused = false;
    state.record.autoPaused = false;
    state.record.lowSpeedSince = null;
    state.record.isDemo = false;
    state.record.linkedRouteId = draft.linkedRouteId || null;
    state.record.forceNewRoute = Boolean(draft.forceNewRoute);
    state.record.chosenActivity = draft.chosenActivity || null;
    state.record.farRouteChecked = true;
    state.record.startTime = Number(draft.startTime) || Date.now();
    state.record.elapsedMs = Number(draft.elapsedMs) || 0;
    state.record.lastSampleTime = lastTimeMs;
    state.record.lastRawCoord = { lat: lastPt.lat, lon: lastPt.lon, time: lastTimeMs };
    state.record.lastBearing = null;
    state.record.lastSpeedKmh = 0;
    state.record.gpsSleeping = false;
    state.record.nextWakeAt = 0;
    state.record.points = pts;
    state.record.pois = Array.isArray(draft.pois) ? [...draft.pois] : [];

    if (recordingPolyline) liveLayerGroup.removeLayer(recordingPolyline);
    recordingPolyline = L.polyline(
      pts.map((p) => [p.lat, p.lon]),
      { color: '#c0262d', weight: 5, opacity: 0.95 }
    ).addTo(liveLayerGroup);
    rebuildRecordingPoiMarkers();

    if (map && pts.length >= 2) {
      map.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lon])), { padding: [36, 36], maxZoom: 16 });
    }
    setTelemetryMode('live', true);

    let lastTickAt = Date.now();
    state.record.timerId = setInterval(() => {
      const now = Date.now();
      const dt = Math.max(0, now - lastTickAt);
      lastTickAt = now;
      if (!state.record.paused && !state.record.autoPaused) {
        state.record.elapsedMs += dt;
      }
      updateRecordUI();
      renderLiveTelemetryDrawer();
    }, 1000);

    saveRecordingDraft();
    configureActiveRecordingCapture();
    if (pts.length >= 2 && !state.follow.active && chart) {
      const analyzed = window.GPXEngine.analyzeTrack(pts, state.record.chosenActivity || 'senderismo');
      chart.setData(analyzed, state.record.pois, null);
      renderTelemetryBar({ analyzed }, null);
    }
    updateRecordUI();
    renderRecordingPoisList();
    renderLiveTelemetryDrawer();
    centerMapOnCurrentGps(true);
    toast(`▶ Grabación reanudada (${pts.length} pts). Los nuevos puntos se añaden al mismo track.`, 3500);
  }

  function openRecoverRecordingModal(draft) {
    if (!draft || !Array.isArray(draft.points) || draft.points.length < 2) return;
    let overlay = document.getElementById('recoverRecordingModal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'recoverRecordingModal';
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '9650';
      document.body.appendChild(overlay);
    }
    const when = new Date(draft.savedAt || Date.now()).toLocaleString('es-ES');
    const analyzed = window.GPXEngine.analyzeTrack(draft.points, draft.chosenActivity || 'senderismo');
    const poiCount = Array.isArray(draft.pois) ? draft.pois.length : 0;
    const kmTxt = `${Number(analyzed.stats.distanceKm || 0).toFixed(2)} km`;

    overlay.innerHTML = `<div class="modal" style="max-width:390px;padding:15px">
      <div class="modal-head" style="margin-bottom:8px">
        <h3 class="modal-title" style="font-size:14.5px">🛰 Grabación interrumpida</h3>
        <button type="button" class="btn btn-ghost btn-sm" id="btnRecoverCloseX" title="Decidir más tarde">✕</button>
      </div>
      <p style="font-size:12px;color:var(--ink-secondary);margin:0 0 10px;line-height:1.45">
        Del <strong>${escapeHtml(when)}</strong> · <strong>${draft.points.length} pts</strong> · <strong>${escapeHtml(kmTxt)}</strong>${poiCount ? ` · <strong>${poiCount} POI(s)</strong>` : ''}.<br/>
        ¿Quieres continuar añadiendo puntos al mismo track o guardar esta ruta aparte?
      </p>
      <div style="display:flex;flex-direction:column;gap:7px">
        <button type="button" class="btn btn-primary btn-sm" id="btnRecoverContinue">▶ Continuar grabación (mismo track)</button>
        <button type="button" class="btn btn-ochre btn-sm" id="btnRecoverSaveAndNew">💾 Guardar anterior y crear nueva</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnRecoverSaveOnly">📁 Solo guardar anterior</button>
        <button type="button" class="btn btn-ghost btn-sm" id="btnRecoverDiscard" style="color:var(--accent-danger)">🗑 Descartar</button>
      </div>
    </div>`;

    overlay.classList.add('open');

    const closeModal = () => overlay.classList.remove('open');
    const stopNativeIfAny = () => {
      const bridge = getNativeBridge();
      if (bridge && typeof bridge.stopNativeGpsRecording === 'function') {
        try { bridge.stopNativeGpsRecording(); } catch (_) {}
      }
    };

    const btnX = document.getElementById('btnRecoverCloseX');
    const btnCont = document.getElementById('btnRecoverContinue');
    const btnSaveNew = document.getElementById('btnRecoverSaveAndNew');
    const btnSaveOnly = document.getElementById('btnRecoverSaveOnly');
    const btnDiscard = document.getElementById('btnRecoverDiscard');

    if (btnX) btnX.onclick = closeModal;
    if (btnCont) {
      btnCont.onclick = () => {
        closeModal();
        resumeRecordingFromDraft(draft);
      };
    }
    if (btnSaveNew) {
      btnSaveNew.onclick = () => {
        closeModal();
        const saved = saveDraftAsUserRoute(draft);
        clearRecordingDraft();
        beginRecordingSession(false, {
          forceNewRoute: true,
          chosenActivity: draft.chosenActivity || null,
          farRouteChecked: true
        });
        toast(
          saved
            ? `💾 Anterior guardada («${saved.name}»). Grabando ruta nueva.`
            : '✨ Nueva grabación iniciada.',
          3500
        );
      };
    }
    if (btnSaveOnly) {
      btnSaveOnly.onclick = () => {
        closeModal();
        stopNativeIfAny();
        const saved = saveDraftAsUserRoute(draft);
        clearRecordingDraft();
        if (saved) toast(`✓ Grabación guardada en «Mis Rutas» (${saved.track.length} pts).`);
      };
    }
    if (btnDiscard) {
      btnDiscard.onclick = () => {
        closeModal();
        stopNativeIfAny();
        clearRecordingDraft();
        toast('Borrador de grabación descartado.');
      };
    }
  }

  function checkRecoverRecordingDraft() {
    try {
      let draft = null;
      const raw = localStorage.getItem(REC_DRAFT_KEY);
      if (raw) {
        try {
          draft = JSON.parse(raw);
        } catch (_) {
          draft = null;
        }
      }

      // Merge any buffered points captured by the native Android foreground service while WebView was stopped
      const bridge = getNativeBridge();
      if (bridge && typeof bridge.drainBufferedNativePoints === 'function') {
        try {
          const bufRaw = bridge.drainBufferedNativePoints();
          const bufPts = bufRaw ? JSON.parse(bufRaw) : [];
          if (Array.isArray(bufPts) && bufPts.length > 0) {
            const validBuf = bufPts
              .filter((p) => p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)))
              .map((p) => ({
                lat: Number(Number(p.lat).toFixed(6)),
                lon: Number(Number(p.lon).toFixed(6)),
                ele: Number((Number.isFinite(Number(p.ele)) ? Number(p.ele) : 0).toFixed(1)),
                time: new Date(Number(p.time) || Date.now()).toISOString()
              }));
            if (validBuf.length > 0) {
              if (!draft || !Array.isArray(draft.points)) {
                draft = {
                  savedAt: Date.now(),
                  startTime: Date.parse(validBuf[0].time) || Date.now(),
                  elapsedMs: Math.max(0, (Date.parse(validBuf[validBuf.length - 1].time) || Date.now()) - (Date.parse(validBuf[0].time) || Date.now())),
                  sampleMode: state.gpsSettings.sampleMode,
                  points: [],
                  pois: []
                };
              }
              const lastExistingMs = draft.points.length
                ? (Date.parse(draft.points[draft.points.length - 1].time || '') || 0)
                : 0;
              validBuf.forEach((bp) => {
                const bpMs = Date.parse(bp.time) || 0;
                if (bpMs > lastExistingMs || draft.points.length === 0) {
                  draft.points.push(bp);
                }
              });
              draft.savedAt = Date.now();
              try { localStorage.setItem(REC_DRAFT_KEY, JSON.stringify(draft)); } catch (_) {}
            }
          }
        } catch (_) {}
      }

      if (!draft || !Array.isArray(draft.points) || draft.points.length < 2) {
        if (raw) clearRecordingDraft();
        return;
      }
      openRecoverRecordingModal(draft);
    } catch (_) {
      clearRecordingDraft();
    }
  }

  function shouldAcceptRecordedPoint(distM, dtMs, speedKmh, headingDeltaDeg) {
    const mode = state.gpsSettings.sampleMode || 'adaptive';
    if (mode === '1s') return dtMs >= 1000 && distM >= 2;
    if (mode === '5s') return dtMs >= 5000 && distM >= 3;
    if (mode === '10s') return dtMs >= 10000 && distM >= 4;
    if (mode === '15m') return distM >= 15;
    if (mode === '100m') return distM >= 100;
    if (getSleepIntervalMs(mode) > 0) return distM >= 8;

    // Adaptive mode: high frequency (1 s) on curves > 25° or fast speeds, relaxed (3–7 s) on straight slow sections
    if (Math.abs(headingDeltaDeg) >= 25 && distM >= 3) return dtMs >= 1000;
    if (speedKmh >= 12) return dtMs >= 1500 && distM >= 4;
    if (speedKmh >= 4) return dtMs >= 3000 && distM >= 4;
    return dtMs >= 7000 && distM >= 5;
  }

  function stopRecordingSensors() {
    const bridge = getNativeBridge();
    if (bridge) {
      try {
        if (state.record.active && state.record.paused && bridge.pauseNativeGpsRecording) {
          bridge.pauseNativeGpsRecording(true);
        } else if (bridge.stopNativeGpsRecording) {
          bridge.stopNativeGpsRecording();
        }
      } catch (_) {}
    }
    if (state.record.watchId !== null) {
      navigator.geolocation.clearWatch(state.record.watchId);
      state.record.watchId = null;
    }
    if (state.record.sleepTimerId) {
      clearInterval(state.record.sleepTimerId);
      state.record.sleepTimerId = null;
    }
    state.record.gpsSleeping = false;
    state.record.nextWakeAt = 0;
  }

  function captureSingleSleepGpsFix(intervalMs) {
    if (!state.record.active || state.record.isDemo || state.record.paused) return;
    state.record.gpsSleeping = false;
    updateRecordUI();
    renderLiveTelemetryDrawer();

    const approxLimitM = intervalMs >= 300000 ? 120 : 85;
    const finishSleepCycle = (pos) => {
      if (!state.record.active) return;
      if (pos && pos.coords) {
        const acc = pos.coords.accuracy;
        if (!acc || acc <= 140) {
          const pts = state.record.points;
          const nowMs = pos.timestamp || Date.now();
          let movedEnough = true;
          if (pts.length > 0 && state.gpsSettings.autoPause) {
            const last = pts[pts.length - 1];
            const movedM = window.GPXEngine.haversineMeters(last.lat, last.lon, pos.coords.latitude, pos.coords.longitude);
            const avgKmh = (movedM / Math.max(10, intervalMs / 1000)) * 3.6;
            if (movedM < 12 && avgKmh < (state.gpsSettings.autoPauseThresholdKmh || 0.5)) {
              state.record.autoPaused = true;
              movedEnough = false;
            } else {
              state.record.autoPaused = false;
            }
          }
          if (movedEnough) {
            pushRecordedPoint(
              pos.coords.latitude,
              pos.coords.longitude,
              Number.isFinite(pos.coords.altitude) ? pos.coords.altitude : 5,
              nowMs,
              pos.coords.speed,
              true
            );
          }
        }
      }
      // Immediately power down GPS until next scheduled wake cycle
      state.record.gpsSleeping = true;
      state.record.nextWakeAt = Date.now() + intervalMs;
      updateRecordUI();
      renderLiveTelemetryDrawer();
    };

    const maxApproxAge = Math.min(45000, Math.round(intervalMs * 0.25));
    navigator.geolocation.getCurrentPosition(
      (approxPos) => {
        if (!state.record.active) return;
        const acc = approxPos && approxPos.coords ? approxPos.coords.accuracy : 9999;
        if (Number.isFinite(acc) && acc <= approxLimitM) {
          finishSleepCycle(approxPos);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (gpsPos) => finishSleepCycle(gpsPos),
          () => finishSleepCycle(approxPos),
          { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
        );
      },
      () => {
        navigator.geolocation.getCurrentPosition(
          (gpsPos) => finishSleepCycle(gpsPos),
          () => finishSleepCycle(null),
          { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
        );
      },
      { enableHighAccuracy: false, maximumAge: maxApproxAge, timeout: 4500 }
    );
  }

  function configureActiveRecordingCapture() {
    if (!state.record.active || state.record.isDemo) return;
    const mode = state.gpsSettings.sampleMode || 'adaptive';
    const bridge = getNativeBridge();

    // Inside native Android APK: use true Android Foreground GPS Service (survives screen-off all day!)
    if (bridge && bridge.startNativeGpsRecording) {
      if (state.record.watchId !== null) {
        navigator.geolocation.clearWatch(state.record.watchId);
        state.record.watchId = null;
      }
      if (state.record.sleepTimerId) {
        clearInterval(state.record.sleepTimerId);
        state.record.sleepTimerId = null;
      }
      bridge.startNativeGpsRecording(mode);
      const sleepMs = getSleepIntervalMs(mode);
      state.record.gpsSleeping = sleepMs > 0;
      state.record.nextWakeAt = sleepMs > 0 ? Date.now() + sleepMs : 0;
      return;
    }

    stopRecordingSensors();
    const sleepMs = getSleepIntervalMs(mode);

    if (sleepMs > 0) {
      // Ultra-low-power mode: no continuous watchPosition; single fix then GPS chip disconnects!
      state.record.gpsSleeping = true;
      state.record.nextWakeAt = Date.now() + sleepMs;
      captureSingleSleepGpsFix(sleepMs);
      state.record.sleepTimerId = setInterval(() => {
        if (!state.record.active || state.record.paused) return;
        captureSingleSleepGpsFix(sleepMs);
      }, sleepMs);
    } else {
      state.record.watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (state.record.paused || (pos.coords.accuracy && pos.coords.accuracy > 55)) return;
          pushRecordedPoint(
            pos.coords.latitude,
            pos.coords.longitude,
            Number.isFinite(pos.coords.altitude) ? pos.coords.altitude : 5,
            pos.timestamp || Date.now(),
            pos.coords.speed,
            false
          );
        },
        (err) => toast('Error GPS al grabar: ' + err.message),
        { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
      );
    }
  }

  function updateUserGpsMarker(lat, lon, accuracy = 15) {
    if (!map || !liveLayerGroup || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
    if (!map.hasLayer(liveLayerGroup)) liveLayerGroup.addTo(map);
    const heading = typeof getMovementHeadingDeg === 'function' ? getMovementHeadingDeg() : state.compass.headingDeg;
    const icon = createGpsUserIcon(heading);
    if (!userGpsMarker) {
      userGpsMarker = L.marker([lat, lon], { icon, zIndexOffset: 900 }).addTo(liveLayerGroup);
      ensureCompassSensor();
    } else {
      userGpsMarker.setLatLng([lat, lon]);
      userGpsMarker.setIcon(icon);
    }
    updateCompassHeadingLine();
  }

  async function locateSingleGpsPosition({ silent = false, allowCachedLive = true, lowPower = false } = {}) {
    const now = Date.now();
    const maxCacheAgeMs = lowPower ? 90000 : 5000;
    if (allowCachedLive) {
      if (state.follow && state.follow.active && state.follow.lastCoord && Number.isFinite(state.follow.lastCoord.lat) && now - (state.follow.lastCoord.time || 0) < maxCacheAgeMs) {
        return {
          lat: state.follow.lastCoord.lat,
          lon: state.follow.lastCoord.lon,
          ele: Number.isFinite(state.follow.lastCoord.ele) ? state.follow.lastCoord.ele : 5,
          accuracy: 12
        };
      }
      if (state.record && state.record.active && state.record.lastRawCoord && Number.isFinite(state.record.lastRawCoord.lat) && now - (state.record.lastRawCoord.time || 0) < maxCacheAgeMs) {
        return {
          lat: state.record.lastRawCoord.lat,
          lon: state.record.lastRawCoord.lon,
          ele: 5,
          accuracy: 12
        };
      }
    }

    const bridge = getNativeBridge();
    if (lowPower && bridge && typeof bridge.getLowPowerFix === 'function') {
      try {
        const res = await callNativeAsync((cbId) => bridge.getLowPowerFix(cbId), 8000);
        if (res && res.ok && Number.isFinite(Number(res.lat)) && Number.isFinite(Number(res.lon))) {
          return {
            lat: Number(res.lat),
            lon: Number(res.lon),
            ele: Number.isFinite(Number(res.ele)) ? Number(res.ele) : 5,
            accuracy: Number.isFinite(Number(res.accuracy)) ? Number(res.accuracy) : 60
          };
        }
      } catch (_) {}
    }
    if (bridge && typeof bridge.getSingleGpsFix === 'function') {
      try {
        const res = await callNativeAsync((cbId) => bridge.getSingleGpsFix(cbId), 10000);
        if (res && res.ok && Number.isFinite(Number(res.lat)) && Number.isFinite(Number(res.lon))) {
          return {
            lat: Number(res.lat),
            lon: Number(res.lon),
            ele: Number.isFinite(Number(res.ele)) ? Number(res.ele) : 5,
            accuracy: Number.isFinite(Number(res.accuracy)) ? Number(res.accuracy) : 15
          };
        }
      } catch (_) {}
    }

    if (!navigator.geolocation) {
      if (!silent) toast('GPS no disponible en este dispositivo.');
      return null;
    }

    const tryGetPos = (opts) =>
      new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              ele: Number.isFinite(pos.coords.altitude) ? pos.coords.altitude : 5,
              accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 20
            }),
          () => resolve(null),
          opts
        );
      });

    if (lowPower) {
      let fix = await tryGetPos({ enableHighAccuracy: false, timeout: 5000, maximumAge: 90000 });
      if (!fix) {
        fix = await tryGetPos({ enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 });
      }
      return fix;
    }

    let fix = await tryGetPos({ enableHighAccuracy: true, timeout: 9000, maximumAge: 5000 });
    if (!fix) {
      fix = await tryGetPos({ enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
    }
    return fix;
  }

  function autoCenterMapOnLiveGps(lat, lon, { force = false } = {}) {
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
    if (document.visibilityState === 'hidden') return;
    if (isUserDraggingMap || isMapRotGestureActive) return;
    const now = Date.now();
    if (!force && now - lastUserMapDragAt <= 4000) return;
    if (!force && now - lastAutoGpsPanAt < 900) return;
    lastAutoGpsPanAt = now;
    map.panTo([lat, lon], { animate: true, duration: 0.25 });
  }

  async function centerMapOnCurrentGps(silent = false) {
    if (!map) return;
    lastUserMapDragAt = 0;
    const btn = $('btnMapLocateGps');
    if (btn) btn.classList.add('is-locating');
    if (!silent) toast('Buscando posición GPS...', 1800);
    try {
      const fix = await locateSingleGpsPosition({ silent, allowCachedLive: true });
      if (!fix) {
        if (!silent) toast('No se pudo obtener la posición GPS actual.');
        return;
      }
      updateUserGpsMarker(fix.lat, fix.lon, fix.accuracy);
      map.setView([fix.lat, fix.lon], Math.max(map.getZoom(), 16), { animate: true });
      if (window.innerWidth <= 920 && isSidebarOpen()) closeSidebarPanel();
    } finally {
      if (btn) btn.classList.remove('is-locating');
    }
  }

  function minDistToTrackMeters(lat, lon, track) {
    if (!Array.isArray(track) || track.length === 0 || !Number.isFinite(lat) || !Number.isFinite(lon)) return Infinity;
    let minD = Infinity;
    const step = Math.max(1, Math.floor(track.length / 80));
    for (let i = 0; i < track.length; i += step) {
      const d = window.GPXEngine.haversineMeters(lat, lon, track[i].lat, track[i].lon);
      if (d < minD) minD = d;
    }
    const last = track[track.length - 1];
    const dLast = window.GPXEngine.haversineMeters(lat, lon, last.lat, last.lon);
    return Math.min(minD, dLast);
  }

  function openFarRouteStartModal(linkedRoute, distM, onDecision) {
    let overlay = document.getElementById('farRouteStartModal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'farRouteStartModal';
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '9600';
      document.body.appendChild(overlay);
    }
    const kmTxt = distM >= 1000 ? `${(distM / 1000).toFixed(1)} km` : `${Math.round(distM)} m`;
    const defaultAct = linkedRoute.activity || 'senderismo';
    overlay.innerHTML = `<div class="modal" style="max-width:360px;padding:14px">
      <div class="modal-head" style="margin-bottom:8px">
        <h3 class="modal-title" style="font-size:14px">📍 Ruta activa muy lejos</h3>
        <button type="button" class="btn btn-ghost btn-sm" id="farRouteKeepX">✕</button>
      </div>
      <p style="font-size:12px;color:var(--ink-secondary);margin:0 0 10px">
        Estás a <strong>${escapeHtml(kmTxt)}</strong> de «<strong>${escapeHtml(linkedRoute.name)}</strong>».<br/>
        ¿Quieres empezar una <strong>ruta nueva</strong>? Elige el tipo:
      </p>
      <div style="margin-bottom:12px">
        <select id="farRouteActSelect" class="input" style="width:100%;font-size:13px;padding:7px 8px">
          <option value="senderismo"${defaultAct === 'senderismo' ? ' selected' : ''}>🥾 Andar</option>
          <option value="correr"${defaultAct === 'correr' ? ' selected' : ''}>🏃 Correr</option>
          <option value="bici"${defaultAct === 'bici' ? ' selected' : ''}>🚴 Bici</option>
          <option value="otros"${defaultAct === 'otros' ? ' selected' : ''}>🚗 Otros</option>
        </select>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-primary btn-sm" id="farRouteNewBtn" style="flex:1">✨ Empezar ruta nueva</button>
        <button type="button" class="btn btn-secondary btn-sm" id="farRouteKeepBtn" style="flex:1">Seguir con la activa</button>
      </div>
    </div>`;
    overlay.classList.add('open');
    const closeWith = (asNew) => {
      const sel = document.getElementById('farRouteActSelect');
      const act = sel ? sel.value : 'senderismo';
      overlay.classList.remove('open');
      if (onDecision) onDecision({ asNew, activity: act });
    };
    const btnNew = document.getElementById('farRouteNewBtn');
    const btnKeep = document.getElementById('farRouteKeepBtn');
    const btnX = document.getElementById('farRouteKeepX');
    if (btnNew) btnNew.onclick = () => closeWith(true);
    if (btnKeep) btnKeep.onclick = () => closeWith(false);
    if (btnX) btnX.onclick = () => closeWith(false);
  }

  function startRecording(isDemo = false) {
    if (!isDemo && !navigator.geolocation) return toast('Sin GPS disponible. Prueba «Simular grabación».');
    const activeRoute = !isDemo && state.activeRouteId ? getRouteById(state.activeRouteId) : null;
    if (activeRoute && Array.isArray(activeRoute.track) && activeRoute.track.length > 0) {
      const knownCoord =
        (userGpsMarker && userGpsMarker.getLatLng && userGpsMarker.getLatLng()) ||
        (state.follow && state.follow.lastCoord) ||
        null;
      if (knownCoord && Number.isFinite(knownCoord.lat)) {
        const kLon = Number.isFinite(knownCoord.lon) ? knownCoord.lon : knownCoord.lng;
        if (Number.isFinite(kLon)) {
          const dM = minDistToTrackMeters(knownCoord.lat, kLon, activeRoute.track);
          if (dM > 500) {
            openFarRouteStartModal(activeRoute, dM, ({ asNew, activity }) => {
              beginRecordingSession(false, {
                forceNewRoute: asNew,
                chosenActivity: asNew ? activity : null,
                farRouteChecked: true
              });
            });
            return;
          }
        }
      }
    }
    beginRecordingSession(isDemo, { forceNewRoute: false, chosenActivity: null, farRouteChecked: false });
  }

  function beginRecordingSession(isDemo = false, opts = {}) {
    lastUserMapDragAt = 0;
    lastAutoGpsPanAt = 0;
    if (!isDemo) centerMapOnCurrentGps(true);

    state.record.active = true;
    state.record.paused = false;
    state.record.autoPaused = false;
    state.record.lowSpeedSince = null;
    state.record.isDemo = isDemo;
    state.record.forceNewRoute = Boolean(opts.forceNewRoute);
    state.record.chosenActivity = opts.chosenActivity || null;
    state.record.farRouteChecked = Boolean(opts.farRouteChecked);
    state.record.linkedRouteId = opts.forceNewRoute ? null : (state.activeRouteId || null);
    state.record.startTime = Date.now();
    state.record.elapsedMs = 0;
    state.record.lastSampleTime = 0;
    state.record.lastRawCoord = null;
    state.record.lastBearing = null;
    state.record.lastSpeedKmh = 0;
    state.record.gpsSleeping = false;
    state.record.nextWakeAt = 0;
    state.record.points = [];
    state.record.pois = [];
    clearRecordingPoiMarkers();

    if (recordingPolyline) liveLayerGroup.removeLayer(recordingPolyline);
    recordingPolyline = L.polyline([], { color: '#c0262d', weight: 5, opacity: 0.95 }).addTo(liveLayerGroup);

    setTelemetryMode('live', true);

    let lastTickAt = Date.now();
    state.record.timerId = setInterval(() => {
      const now = Date.now();
      const dt = Math.max(0, now - lastTickAt);
      lastTickAt = now;
      if (!state.record.paused && !state.record.autoPaused) {
        state.record.elapsedMs += dt;
      }
      updateRecordUI();
      renderLiveTelemetryDrawer();
    }, 1000);

    if (isDemo) {
      const startLat = 36.7876;
      const startLon = -6.3514;
      let step = 0;
      map.flyTo([startLat, startLon], 15, { duration: 0.6 });
      const pushDemo = () => {
        if (!state.record.active || state.record.paused) return;
        const lat = startLat - step * 0.00035 + Math.sin(step * 0.14) * 0.00025;
        const lon = startLon - step * 0.00055 + Math.cos(step * 0.14) * 0.0002;
        const ele = 3 + Math.max(0, Math.sin(step * 0.22) * 14 + step * 0.25);
        pushRecordedPoint(lat, lon, ele, Date.now(), 1.45, true);
        step += 1;
      };
      pushDemo();
      state.record.demoTimerId = setInterval(pushDemo, 1100);
      toast('Grabación demo iniciada en Bajo de Guía.');
    } else {
      configureActiveRecordingCapture();
      const sleepMs = getSleepIntervalMs(state.gpsSettings.sampleMode);
      const actTag = opts.forceNewRoute && opts.chosenActivity ? ` · Ruta nueva (${getActivityMeta(opts.chosenActivity).full})` : '';
      toast(
        sleepMs > 0
          ? `🔋 Grabación Ahorro máximo iniciada${actTag} (GPS cada ${Math.round(sleepMs / 60000)} min).`
          : `Grabación GPS iniciada${actTag} (muestreo: ${state.gpsSettings.sampleMode}${state.gpsSettings.autoPause ? ', auto-pausa < 0,5 km/h' : ''}).`
      );
    }
    updateRecordUI();
    renderRecordingPoisList();
    renderLiveTelemetryDrawer();
    if (!getActiveRoute()) renderRouteDetail(null);
  }

  function pushRecordedPoint(lat, lon, ele, timestamp, gpsSpeedMs = null, bypassSampling = false, suppressAutoPan = false) {
    const r = state.record;
    const pts = r.points;
    const nowMs = timestamp || Date.now();
    const activeRouteForLimit = (r.linkedRouteId && getRouteById(r.linkedRouteId)) || getActiveRoute();
    const recActType = r.chosenActivity || (activeRouteForLimit ? activeRouteForLimit.activity : 'otros');

    // If recording started before GPS fix was known, check once on first valid GPS point if active route is > 500 m away
    if (!r.isDemo && !r.farRouteChecked && r.linkedRouteId) {
      r.farRouteChecked = true;
      const lr = getRouteById(r.linkedRouteId);
      if (lr && Array.isArray(lr.track) && lr.track.length > 0) {
        const dM = minDistToTrackMeters(lat, lon, lr.track);
        if (dM > 500) {
          openFarRouteStartModal(lr, dM, ({ asNew, activity }) => {
            if (asNew && state.record.active) {
              state.record.forceNewRoute = true;
              state.record.linkedRouteId = null;
              state.record.chosenActivity = activity;
              toast(`✨ Grabando como ruta nueva (${getActivityMeta(activity).full}).`, 2800);
            }
          });
        }
      }
    }

    // Protect against spurious GPS jumps / impossible velocities (> 100 km/h)
    if (!bypassSampling && !r.isDemo && r.lastRawCoord && isSpuriousGpsJump(r.lastRawCoord, lat, lon, nowMs, recActType)) {
      return;
    }

    // Compute instantaneous speed & bearing from raw GPS ticks
    let speedKmh = Number.isFinite(gpsSpeedMs) && gpsSpeedMs >= 0 ? gpsSpeedMs * 3.6 : null;
    let rawDistM = 0;
    if (r.lastRawCoord) {
      rawDistM = window.GPXEngine.haversineMeters(r.lastRawCoord.lat, r.lastRawCoord.lon, lat, lon);
      const rawDtS = Math.max(0.5, (nowMs - r.lastRawCoord.time) / 1000);
      if (speedKmh === null) {
        speedKmh = (rawDistM / rawDtS) * 3.6;
      }
      if (rawDistM > 2.5) {
        r.lastBearing = window.GPXEngine.computeBearingDeg(r.lastRawCoord.lat, r.lastRawCoord.lon, lat, lon);
      }
    }
    if (speedKmh === null) speedKmh = 0;
    const maxLogicalKmh = getMaxLogicalSpeedKmh(recActType);
    if (!bypassSampling && !r.isDemo && speedKmh > maxLogicalKmh) {
      return;
    }
    r.lastSpeedKmh = speedKmh;
    r.lastRawCoord = { lat, lon, time: nowMs };
    recordGpsHeadingPoint(lat, lon);

    // Always update live marker & heading-up map even if point is skipped by sampling
    if (!userGpsMarker) {
      const icon = createGpsUserIcon(getMovementHeadingDeg());
      userGpsMarker = L.marker([lat, lon], { icon, zIndexOffset: 900 }).addTo(liveLayerGroup);
    } else {
      userGpsMarker.setLatLng([lat, lon]);
    }
    updateCompassHeadingLine();
    const mvHeading = getMovementHeadingDeg();
    if (state.compass.mode === 'heading' && !state.follow.active && Number.isFinite(mvHeading)) {
      applyMapHeading(mvHeading);
    }
    if (!suppressAutoPan) {
      autoCenterMapOnLiveGps(lat, lon);
    }

    // Auto-Pause logic (< 0.5 km/h)
    const threshold = state.gpsSettings.autoPauseThresholdKmh || 0.5;
    if (state.gpsSettings.autoPause && !bypassSampling && pts.length >= 1) {
      if (speedKmh < threshold) {
        if (!r.lowSpeedSince) r.lowSpeedSince = nowMs;
        if (!r.autoPaused && nowMs - r.lowSpeedSince >= 2500) {
          r.autoPaused = true;
          toast('⏸ Auto-pausa activada (velocidad < 0,5 km/h).', 2200);
        }
        if (r.autoPaused) {
          updateRecordUI();
          renderLiveTelemetryDrawer();
          return;
        }
      } else {
        r.lowSpeedSince = null;
        if (r.autoPaused && (speedKmh >= threshold + 0.3 || rawDistM >= 5)) {
          r.autoPaused = false;
          toast('▶ Grabación reanudada automáticamente.', 2000);
        }
      }
    }

    // Adaptive / interval / distance sampling filter
    if (pts.length > 0) {
      const lastSaved = pts[pts.length - 1];
      const distFromLastSaved = window.GPXEngine.haversineMeters(lastSaved.lat, lastSaved.lon, lat, lon);
      const dtFromLastSaved = Math.max(0, nowMs - (r.lastSampleTime || 0));
      let headingDelta = 0;
      if (pts.length >= 2) {
        const prevB = window.GPXEngine.computeBearingDeg(pts[pts.length - 2].lat, pts[pts.length - 2].lon, lastSaved.lat, lastSaved.lon);
        const curB = window.GPXEngine.computeBearingDeg(lastSaved.lat, lastSaved.lon, lat, lon);
        headingDelta = window.GPXEngine.normalizeAngleDelta(curB - prevB);
      }
      if (!bypassSampling && !shouldAcceptRecordedPoint(distFromLastSaved, dtFromLastSaved, speedKmh, headingDelta)) {
        updateRecordUI();
        renderLiveTelemetryDrawer();
        return;
      }
      if (bypassSampling && distFromLastSaved < 4) return;
    }

    r.lastSampleTime = nowMs;
    const liveBleHr =
      state.bleHr.connected &&
      Number.isFinite(state.bleHr.currentBpm) &&
      nowMs - (state.bleHr.lastBpmAt || 0) < 15000
        ? state.bleHr.currentBpm
        : null;
    pts.push({
      lat: Number(lat.toFixed(6)),
      lon: Number(lon.toFixed(6)),
      ele: Number(ele.toFixed(1)),
      time: new Date(nowMs).toISOString(),
      ...(liveBleHr ? { hr: liveBleHr } : {})
    });
    recordingPolyline.addLatLng([lat, lon]);
    saveRecordingDraft();

    if (pts.length >= 2 && !state.follow.active) {
      const analyzed = window.GPXEngine.analyzeTrack(pts, 'senderismo');
      chart.setData(analyzed, state.record.pois, null);
      renderTelemetryBar({ analyzed }, null);
    }
    updateRecordUI();
    renderLiveTelemetryDrawer();
  }

  function stopAndSaveRecording() {
    if (!state.record.active) return;
    drainNativeGpsBuffer();
    state.record.paused = false;
    stopRecordingSensors();
    if (state.record.timerId) clearInterval(state.record.timerId);
    if (state.record.demoTimerId) clearInterval(state.record.demoTimerId);

    const recordedPts = [...state.record.points];
    const recordedPois = [...state.record.pois];
    const recordedElapsedMs = Number(state.record.elapsedMs || 0);
    const forceNewRoute = Boolean(state.record.forceNewRoute);
    const chosenActivity = state.record.chosenActivity || null;
    const linkedRouteId = forceNewRoute ? null : (state.record.linkedRouteId || state.activeRouteId || null);
    const linkedRoute = linkedRouteId ? getRouteById(linkedRouteId) : null;
    state.record.active = false;
    state.record.paused = false;
    state.record.autoPaused = false;
    state.record.lowSpeedSince = null;
    state.record.linkedRouteId = null;
    state.record.forceNewRoute = false;
    state.record.chosenActivity = null;
    state.record.farRouteChecked = false;
    state.record.timerId = null;
    state.record.demoTimerId = null;
    state.record.pois = [];
    clearRecordingDraft();

    if (recordingPolyline) { liveLayerGroup.removeLayer(recordingPolyline); recordingPolyline = null; }
    clearRecordingPoiMarkers();
    if (userGpsMarker && !state.follow.active) { liveLayerGroup.removeLayer(userGpsMarker); userGpsMarker = null; updateCompassHeadingLine(); }
    updateRecordUI();
    renderRecordingPoisList();
    renderLiveTelemetryDrawer();

    if (recordedPts.length < 2) {
      toast('Recorrido demasiado corto para guardar.');
      const active = getActiveRoute();
      if (active) selectRoute(active.id, false);
      return;
    }

    let saveAsLinked = linkedRoute;
    if (linkedRoute && Array.isArray(linkedRoute.track) && linkedRoute.track.length > 0) {
      let minDistM = Infinity;
      const rStep = Math.max(1, Math.floor(recordedPts.length / 12));
      const tStep = Math.max(1, Math.floor(linkedRoute.track.length / 40));
      for (let i = 0; i < recordedPts.length; i += rStep) {
        const rp = recordedPts[i];
        for (let j = 0; j < linkedRoute.track.length; j += tStep) {
          const tp = linkedRoute.track[j];
          const d = window.GPXEngine.haversineMeters(rp.lat, rp.lon, tp.lat, tp.lon);
          if (d < minDistM) minDistM = d;
        }
      }
      if (minDistM > 500) {
        const kmTxt = minDistM >= 1000 ? `${(minDistM / 1000).toFixed(1)} km` : `${Math.round(minDistM)} m`;
        const asNew = confirm(
          `La grabación está muy lejos (${kmTxt}) de la ruta activa «${linkedRoute.name}».\n\n¿Quieres guardarla como RUTA NUEVA en lugar de como recorrido?\n(Aceptar = Ruta nueva · Cancelar = Recorrido de «${linkedRoute.name}»)`
        );
        if (asNew) saveAsLinked = null;
      }
    }

    const nowDateStr = `${new Date().toLocaleDateString('es-ES')} ${new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
    const defaultTitle = saveAsLinked
      ? `Seguimiento GPS · ${nowDateStr}`
      : `Recorrido GPS ${nowDateStr}`;
    const promptMsg = saveAsLinked
      ? `Guardar en «Recorridos seguidos» de «${saveAsLinked.name}».\nNombre de esta ejecución:`
      : 'Nombre para guardar tu nueva ruta GPS:';
    const name = prompt(promptMsg, defaultTitle);
    if (!name) {
      const active = getActiveRoute();
      if (active) selectRoute(active.id, false);
      return;
    }

    const analyzed = window.GPXEngine.analyzeTrack(recordedPts, 'senderismo');
    const bleHealth =
      window.HealthEngine && analyzed.stats.hasHr
        ? window.HealthEngine.computeHealthStats(recordedPts, { source: state.bleHr.deviceName || 'Sensor BLE' })
        : null;

    if (saveAsLinked) {
      const execRecord = buildExecutionRecord({
        routeId: saveAsLinked.id,
        name: name.trim(),
        source: bleHealth ? 'Seguimiento GPS + Pulso BLE' : 'Seguimiento GPS',
        track: recordedPts,
        pois: recordedPois,
        health: bleHealth,
        elapsedMs: recordedElapsedMs
      });
      if (!Array.isArray(state.routeExecutionsByRoute[saveAsLinked.id])) {
        state.routeExecutionsByRoute[saveAsLinked.id] = [];
      }
      state.routeExecutionsByRoute[saveAsLinked.id].unshift(execRecord);
      savePersistedState();
      ensureExecutionThumb(execRecord, saveAsLinked.id);
      renderCategoryChips();
      renderRoutesList();
      toast(`✓ Guardado en «Recorridos seguidos» de ${saveAsLinked.name}${bleHealth ? ` (❤️ ${bleHealth.avgHr} lpm)` : ''}.`);
      if (state.activeRouteId !== saveAsLinked.id) {
        selectRoute(saveAsLinked.id, false);
      }
      switchTab('detail');
      viewRouteExecution(saveAsLinked.id, execRecord.id, { fitMap: true, switchToHr: Boolean(bleHealth) });
      return;
    }

    const detectedRecAct =
      chosenActivity ||
      (window.GPXEngine && window.GPXEngine.classifyActivityByMetrics
        ? window.GPXEngine.classifyActivityByMetrics(recordedPts, { name: name.trim() })
        : 'senderismo');
    const newRoute = {
      id: 'rec-' + Date.now().toString(36),
      name: name.trim(),
      zone: 'Mis Rutas',
      recordedAt: new Date().toISOString(),
      activity: detectedRecAct,
      difficulty: analyzed.stats.ascentM > 150 || analyzed.stats.distanceKm > 12 ? 'Media' : 'Baja',
      circular: false,
      source: bleHealth ? 'Grabada con GPS + Pulso BLE' : 'Grabada con GPS',
      description: `Recorrido GPS grabado el ${new Date().toLocaleDateString('es-ES')} (${analyzed.stats.distanceKm.toFixed(2)} km, +${analyzed.stats.ascentM} m${bleHealth ? `, FC media ${bleHealth.avgHr} lpm` : ''}).`,
      tips: 'Puedes añadir fotos con EXIF, incorporar datos de Mi Fitness / Salud, exportar a GPX/KMZ o compartir enlace.',
      isUserRoute: true,
      track: recordedPts,
      ...(bleHealth ? { health: bleHealth } : {}),
      pois: recordedPois,
      comments: []
    };
    state.userRoutes.unshift(newRoute);
    if (bleHealth) {
      state.userRouteHealth[newRoute.id] = bleHealth;
    }
    savePersistedState();
    ensureUserRouteThumbAndPlace(newRoute);
    toast(`¡Recorrido guardado${recordedPois.length ? ` con ${recordedPois.length} punto(s)` : ''}${bleHealth ? ` y FC media ${bleHealth.avgHr} lpm` : ''}!`);
    selectRoute(newRoute.id, true);
    switchTab('detail');
    tryAutoSyncHealthConnectForRoute(newRoute.id);
  }

  function updateRecordUI() {
    const r = state.record;
    syncScreenWakeLock();
    if ($('recIdleControls')) $('recIdleControls').style.display = r.active ? 'none' : 'flex';
    if ($('recActiveBox')) $('recActiveBox').style.display = r.active ? 'block' : 'none';
    if ($('btnRecPause')) $('btnRecPause').textContent = r.paused ? '▶ Reanudar' : '⏸ Pausar';

    // Sync always-visible on-map GPS recording buttons
    const mapRecBtn = $('btnMapRecToggle');
    const mapPauseBtn = $('btnMapRecPause');
    const mapSaveBtn = $('btnMapRecSave');
    if (mapRecBtn) {
      mapRecBtn.style.display = r.active ? 'none' : 'inline-flex';
      mapRecBtn.classList.toggle('is-active', Boolean(r.active));
    }
    if (mapPauseBtn) {
      mapPauseBtn.style.display = r.active ? 'inline-flex' : 'none';
      mapPauseBtn.textContent = r.paused ? '▶' : '⏸';
    }
    if (mapSaveBtn) {
      mapSaveBtn.style.display = r.active ? 'inline-flex' : 'none';
    }

    if ($('recStateLabel')) {
      const sleepMs = getSleepIntervalMs(state.gpsSettings.sampleMode);
      if (r.paused) {
        $('recStateLabel').textContent = 'Pausada';
      } else if (r.autoPaused) {
        $('recStateLabel').textContent = '⏸ Auto-pausa (<0,5 km/h)';
      } else if (sleepMs > 0 && r.gpsSleeping) {
        const remS = Math.max(0, Math.ceil((r.nextWakeAt - Date.now()) / 1000));
        $('recStateLabel').textContent = `🔋 GPS OFF (${Math.floor(remS / 60)}:${String(remS % 60).padStart(2, '0')})`;
      } else {
        $('recStateLabel').textContent = 'Grabando';
      }
    }
    if (!r.active) {
      renderMapHud();
      return;
    }
    if ($('recTime')) $('recTime').textContent = formatDurationHMS(r.elapsedMs);
    const analyzed = window.GPXEngine.analyzeTrack(r.points, 'senderismo');
    const lastPt = analyzed.points[analyzed.points.length - 1];
    const dispSpd = r.autoPaused ? 0 : (Number.isFinite(r.lastSpeedKmh) ? r.lastSpeedKmh : (lastPt ? lastPt.speedKmh : 0));
    if ($('recDist')) $('recDist').textContent = `${analyzed.stats.distanceKm.toFixed(2)} km`;
    if ($('recSpeed')) $('recSpeed').textContent = `${dispSpd.toFixed(1)} km/h`;
    if ($('recAscent')) $('recAscent').textContent = `+${analyzed.stats.ascentM} m`;
    if ($('recPtsCount')) $('recPtsCount').textContent = `${r.points.length} pts`;
    if ($('recPoisCount')) $('recPoisCount').textContent = `${r.pois.length} POIs`;

    renderMapHud();
  }

  /* ========================================================================
     TAB 5: Ajustes (Import GPX/TCX/KMZ/KML, Export GPX/KMZ, Share & JSON)
     ======================================================================== */

  async function handleRouteFileImport(file) {
    if (!file) return;
    const lower = file.name.toLowerCase();
    try {
      let route;
      if (lower.endsWith('.kmz')) {
        toast('Descomprimiendo archivo KMZ y fotos embebidas...');
        route = await window.KMZEngine.parseKMZ(file);
      } else if (lower.endsWith('.kml')) {
        const text = await file.text();
        route = window.KMZEngine.parseKML(text, file.name);
      } else if (lower.endsWith('.tcx') && window.HealthEngine) {
        const text = await file.text();
        const parsedTcx = window.HealthEngine.parseTCX(text, file.name);
        route = window.HealthEngine.tcxToRoute(parsedTcx, file.name);
      } else {
        const text = await file.text();
        route = window.GPXEngine.parseGPX(text, file.name);
      }
      if (route && Array.isArray(route.track) && window.GPXEngine && window.GPXEngine.classifyActivityByMetrics) {
        route.activity = window.GPXEngine.classifyActivityByMetrics(route.track, { id: route.id, name: route.name });
      }
      state.userRoutes.unshift(route);
      if (route.health) {
        state.userRouteHealth[route.id] = route.health;
      }
      savePersistedState();
      ensureUserRouteThumbAndPlace(route);
      const photosInPois = (route.pois || []).filter((p) => p.photo).length;
      const hrNote = route.health && route.health.avgHr ? `, ❤️ ${route.health.avgHr} lpm` : '';
      toast(`Ruta cargada: ${route.name} (${route.track.length} pts, ${route.pois.length} POIs${photosInPois ? `, ${photosInPois} fotos` : ''}${hrNote})`);
      selectRoute(route.id, true);
      switchTab('detail');
    } catch (err) {
      toast('Error importando ruta: ' + err.message);
    }
  }

  function buildExportRouteSnapshot(route) {
    if (!route) return null;
    const basePois = Array.isArray(route.pois) ? route.pois : [];
    const extraPois = Array.isArray(state.userPoisByRoute[route.id]) ? state.userPoisByRoute[route.id] : [];
    const seenPoiIds = new Set(basePois.map((p) => p && p.id));
    const mergedPois = [...basePois, ...extraPois.filter((p) => p && !seenPoiIds.has(p.id))];

    const baseComments = Array.isArray(route.comments) ? route.comments : [];
    const extraComments = Array.isArray(state.userCommentsByRoute[route.id]) ? state.userCommentsByRoute[route.id] : [];
    const seenCmtIds = new Set(baseComments.map((c) => c && c.id));
    const mergedComments = [...extraComments.filter((c) => c && !seenCmtIds.has(c.id)), ...baseComments];

    return { ...route, pois: mergedPois, comments: mergedComments };
  }

  function downloadRouteGPX(route) {
    if (!route) return;
    const snapshot = buildExportRouteSnapshot(route);
    const xml = window.GPXEngine.generateGPX(snapshot);
    const blob = new Blob([xml], { type: 'application/gpx+xml;charset=utf-8' });
    triggerBlobDownload(blob, `${slugify(route.name)}.gpx`);
    toast('Archivo GPX descargado.');
  }

  async function downloadRouteKMZ(route) {
    if (!route) return;
    try {
      const includePhotos = $('chkKmzPhotos') ? $('chkKmzPhotos').checked : true;
      const includeComments = $('chkKmzComments') ? $('chkKmzComments').checked : true;
      const snapshot = buildExportRouteSnapshot(route);
      toast('Empaquetando archivo KMZ...');
      const { blob, filename } = await window.KMZEngine.generateKMZBlob(snapshot, { includePhotos, includeComments });
      triggerBlobDownload(blob, filename);
      toast(`KMZ descargado (${filename}).`);
    } catch (err) {
      toast('Error generando KMZ: ' + err.message);
    }
  }

  function triggerBlobDownload(blob, filename) {
    const bridge = getNativeBridge();
    if (bridge && bridge.saveFileBase64) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        const comma = res.indexOf(',');
        const b64 = comma >= 0 ? res.slice(comma + 1) : res;
        try {
          bridge.saveFileBase64(filename, blob.type || 'application/octet-stream', b64);
        } catch (err) {
          toast('Error guardando archivo en Android: ' + err.message);
        }
      };
      reader.readAsDataURL(blob);
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function slugify(str) {
    return String(str || 'ruta')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'ruta-geodata';
  }

  async function updateSharePreview(route) {
    const input = $('shareUrlInput');
    if (!route || !input) return;
    const builtIn = isBuiltInRoute(route.id);
    const extraPois = state.userPoisByRoute[route.id] || [];
    const extraComments = state.userCommentsByRoute[route.id] || [];
    input.value = await window.GPXEngine.buildShareUrl(route, builtIn, extraPois, extraComments);
  }

  async function copyShareLink() {
    const route = getActiveRoute();
    if (!route) return;
    await updateSharePreview(route);
    const url = $('shareUrlInput').value;
    if (navigator.share) {
      try {
        await navigator.share({ title: `geoData: ${route.name}`, url });
        return;
      } catch (_) {}
    }
    try {
      await navigator.clipboard.writeText(url);
      toast('Enlace copiado al portapapeles.');
    } catch (_) {
      $('shareUrlInput').select();
      document.execCommand('copy');
      toast('Enlace copiado.');
    }
  }

  function buildJsonBackupPayload() {
    const gisLayers =
      window.GisLayersEngine && typeof window.GisLayersEngine.getLayersSnapshot === 'function'
        ? window.GisLayersEngine.getLayersSnapshot()
        : [];
    const gisConfig =
      window.GisLayersEngine && typeof window.GisLayersEngine.getConfigSnapshot === 'function'
        ? window.GisLayersEngine.getConfigSnapshot()
        : undefined;
    return {
      app: 'geodata-sanlucar',
      version: 2,
      exportedAt: new Date().toISOString(),
      userProfile: state.userProfile,
      mapSettings: state.mapSettings,
      routeColorsByRoute: state.routeColorsByRoute,
      routeActivityOverrides: state.routeActivityOverrides,
      routePlaceOverrides: state.routePlaceOverrides,
      routeThumbOverrides: state.routeThumbOverrides,
      routeNameOverrides: state.routeNameOverrides,
      routeMetaDates: state.routeMetaDates || {},
      chronology: state.chronology,
      recentRouteIds: state.recentRouteIds,
      userRoutes: state.userRoutes,
      libraryPois: state.libraryPois || [],
      userPoisByRoute: state.userPoisByRoute,
      userCommentsByRoute: state.userCommentsByRoute,
      userPoiComments: state.userPoiComments,
      userPoiPhotos: state.userPoiPhotos,
      userPoiEdits: state.userPoiEdits,
      deletedPoiIds: state.deletedPoiIds,
      routeExecutionsByRoute: state.routeExecutionsByRoute,
      categories: state.categories,
      deletedRouteIds: state.deletedRouteIds,
      gisLayers,
      ...(gisConfig ? { gisConfig } : {})
    };
  }

  function exportJsonBackup() {
    const backup = buildJsonBackupPayload();
    triggerBlobDownload(
      new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
      `geodata-backup-${new Date().toISOString().slice(0, 10)}.json`
    );
    toast(
      `Copia completa guardada (${(state.userRoutes || []).length} rutas, ${(state.libraryPois || []).length} POIs, ${(backup.gisLayers || []).length} capas GIS y configuración).`
    );
  }

  function importJsonBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (data.userProfile && typeof data.userProfile === 'object') {
          state.userProfile = { ...state.userProfile, ...data.userProfile };
        }
        if (data.mapSettings && typeof data.mapSettings === 'object') {
          state.mapSettings = { ...state.mapSettings, ...data.mapSettings };
        }
        if (data.routeColorsByRoute && typeof data.routeColorsByRoute === 'object') {
          Object.assign(state.routeColorsByRoute, data.routeColorsByRoute);
        }
        if (data.routeActivityOverrides && typeof data.routeActivityOverrides === 'object') {
          if (!state.routeActivityOverrides) state.routeActivityOverrides = {};
          Object.assign(state.routeActivityOverrides, data.routeActivityOverrides);
        }
        if (data.routePlaceOverrides && typeof data.routePlaceOverrides === 'object') {
          if (!state.routePlaceOverrides) state.routePlaceOverrides = {};
          Object.assign(state.routePlaceOverrides, data.routePlaceOverrides);
        }
        if (data.routeThumbOverrides && typeof data.routeThumbOverrides === 'object') {
          if (!state.routeThumbOverrides) state.routeThumbOverrides = {};
          Object.assign(state.routeThumbOverrides, data.routeThumbOverrides);
        }
        if (data.routeNameOverrides && typeof data.routeNameOverrides === 'object') {
          if (!state.routeNameOverrides) state.routeNameOverrides = {};
          Object.assign(state.routeNameOverrides, data.routeNameOverrides);
        }
        if (data.routeMetaDates && typeof data.routeMetaDates === 'object') {
          if (!state.routeMetaDates) state.routeMetaDates = {};
          Object.assign(state.routeMetaDates, data.routeMetaDates);
        }
        if (data.chronology && typeof data.chronology === 'object') {
          state.chronology = { ...state.chronology, ...data.chronology };
        }
        if (Array.isArray(data.recentRouteIds)) {
          state.recentRouteIds = data.recentRouteIds;
        }
        if (Array.isArray(data.userRoutes)) {
          const ids = new Set(state.userRoutes.map((r) => r.id));
          data.userRoutes.forEach((r) => { if (!ids.has(r.id)) state.userRoutes.push(r); });
        }
        if (Array.isArray(data.libraryPois)) {
          if (!Array.isArray(state.libraryPois)) state.libraryPois = [];
          const libIds = new Set(state.libraryPois.map((p) => p.id));
          data.libraryPois.forEach((p) => { if (p && !libIds.has(p.id)) state.libraryPois.push(p); });
        }
        if (data.userPoisByRoute) {
          for (const [k, v] of Object.entries(data.userPoisByRoute)) state.userPoisByRoute[k] = [...(state.userPoisByRoute[k] || []), ...v];
        }
        if (data.userCommentsByRoute) {
          for (const [k, v] of Object.entries(data.userCommentsByRoute)) state.userCommentsByRoute[k] = [...(state.userCommentsByRoute[k] || []), ...v];
        }
        if (data.userPoiComments) {
          for (const [k, v] of Object.entries(data.userPoiComments)) state.userPoiComments[k] = [...(state.userPoiComments[k] || []), ...v];
        }
        if (data.userPoiPhotos) {
          Object.assign(state.userPoiPhotos, data.userPoiPhotos);
        }
        if (data.userPoiEdits) {
          Object.assign(state.userPoiEdits, data.userPoiEdits);
        }
        if (Array.isArray(data.deletedPoiIds)) {
          state.deletedPoiIds = data.deletedPoiIds;
        }
        if (data.routeExecutionsByRoute && typeof data.routeExecutionsByRoute === 'object') {
          for (const [k, v] of Object.entries(data.routeExecutionsByRoute)) {
            const cur = Array.isArray(state.routeExecutionsByRoute[k]) ? state.routeExecutionsByRoute[k] : [];
            const seen = new Set(cur.map((x) => x.id));
            (Array.isArray(v) ? v : []).forEach((ex) => { if (ex && !seen.has(ex.id)) cur.push(ex); });
            state.routeExecutionsByRoute[k] = cur;
          }
        }
        if (Array.isArray(data.categories)) {
          state.categories = data.categories;
        }
        if (Array.isArray(data.deletedRouteIds)) {
          state.deletedRouteIds = data.deletedRouteIds;
        }
        let importedLayers = 0;
        if (Array.isArray(data.gisLayers) && window.GisLayersEngine && typeof window.GisLayersEngine.mergeImportedLayers === 'function') {
          importedLayers = window.GisLayersEngine.mergeImportedLayers(data.gisLayers);
        }
        if (data.gisConfig && window.GisLayersEngine && typeof window.GisLayersEngine.applyConfigSnapshot === 'function') {
          window.GisLayersEngine.applyConfigSnapshot(data.gisConfig);
        }
        savePersistedState();
        syncUserProfileUI();
        syncGpsSettingsUI();
        syncMapSettingsUI();
        if (typeof syncChronologyUI === 'function') syncChronologyUI();
        applyWorkspaceVisibility();
        renderCategoryChips();
        renderRoutesList();
        renderPoisTab();
        renderUnifiedPoisOnMap();
        updateHiddenOriginInfo();
        toast(`Copia restaurada (rutas, POIs, configuración${importedLayers ? ` y ${importedLayers} capa(s) GIS` : ''}).`);
        const first = getAllRoutes().find((r) => !r.isChronology) || getAllRoutes()[0];
        if (first) selectRoute(state.activeRouteId || first.id, false);
        setTimeout(backfillMissingUserRouteThumbs, 400);
      } catch (_) {
        toast('Archivo JSON no válido.');
      }
    };
    reader.readAsText(file);
  }

  function updateHiddenOriginInfo() {
    const infoEl = $('hiddenOriginInfo');
    if (!infoEl) return;
    const hiddenRoutes = (state.deletedRouteIds || []).length;
    const hiddenPois = (state.deletedPoiIds || []).length;
    if (hiddenRoutes > 0 || hiddenPois > 0) {
      const parts = [];
      if (hiddenRoutes > 0) parts.push(`${hiddenRoutes} ruta${hiddenRoutes === 1 ? '' : 's'} original${hiddenRoutes === 1 ? '' : 'es'} oculta${hiddenRoutes === 1 ? '' : 's'}`);
      if (hiddenPois > 0) parts.push(`${hiddenPois} punto${hiddenPois === 1 ? '' : 's'} original${hiddenPois === 1 ? '' : 'es'} oculto${hiddenPois === 1 ? '' : 's'}`);
      infoEl.textContent = `Actualmente hay ${parts.join(' y ')}. Restaurar no borra tus rutas propias.`;
    } else {
      infoEl.textContent = 'Recupera rutas originales ocultas sin borrar tus rutas propias.';
    }
  }

  function restoreOriginCatalog() {
    const hiddenCount = (state.deletedRouteIds || []).length;
    if (!confirm(`¿Restaurar las rutas originales${hiddenCount > 0 ? ` (${hiddenCount} ocultas)` : ''} y las categorías iniciales?\n\nTus rutas propias se conservarán intactas.`)) {
      return;
    }
    state.deletedRouteIds = [];
    state.deletedPoiIds = [];
    // Restore default categories while keeping any custom user categories
    const defaultIds = new Set(DEFAULT_CATEGORIES.map((d) => d.id));
    const customCats = (state.categories || []).filter((c) => !defaultIds.has(c.id));
    state.categories = [...cloneDefaultCategories(), ...customCats];
    state.activeCategoryGroup = 'general';
    state.activeFilter = 'Todas';
    savePersistedState();
    renderCategoryChips();
    renderRoutesList();
    updateHiddenOriginInfo();
    const first = getAllRoutes()[0];
    if (first) selectRoute(state.activeRouteId && getRouteById(state.activeRouteId) ? state.activeRouteId : first.id, false);
    toast(
      hiddenCount > 0
        ? `✓ ${hiddenCount} ruta(s) original(es) restauradas. Tus rutas propias se mantienen intactas.`
        : '✓ Rutas originales restauradas. Tus rutas propias se mantienen intactas.'
    );
  }

  /* ========================================================================
     UI Navigation & Event Wiring (Unified Topbar Tabs + Map Return)
     ======================================================================== */

  function isSidebarOpen() {
    const sb = $('sidebar');
    if (!sb) return false;
    if (window.innerWidth <= 920) {
      return sb.classList.contains('mobile-open');
    }
    return !sb.classList.contains('desktop-collapsed');
  }

  function syncTopbarTabHighlight() {
    const open = isSidebarOpen();
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const isActive = open && btn.dataset.tab === state.activeTab;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
    const mapBtn = $('btnReturnToMap');
    if (mapBtn) {
      mapBtn.classList.toggle('is-map-active', !open);
      mapBtn.title = open ? 'Volver al mapa (ocultar panel)' : 'Viendo el mapa';
    }
    const backdrop = $('sidebarBackdrop');
    if (backdrop) {
      backdrop.classList.toggle('visible', window.innerWidth <= 920 && open);
    }
  }

  function openSidebarPanel() {
    const sb = $('sidebar');
    if (!sb) return;
    if (window.innerWidth <= 920) {
      sb.classList.add('mobile-open');
    } else {
      sb.classList.remove('desktop-collapsed');
      setTimeout(() => map && map.invalidateSize(), 230);
    }
    syncTopbarTabHighlight();
  }

  function closeSidebarPanel() {
    const sb = $('sidebar');
    if (!sb) return;
    if (window.innerWidth <= 920) {
      sb.classList.remove('mobile-open');
    } else {
      sb.classList.add('desktop-collapsed');
      setTimeout(() => map && map.invalidateSize(), 230);
    }
    syncTopbarTabHighlight();
  }

  function openMobileSidebar() {
    openSidebarPanel();
  }

  function closeMobileSidebar() {
    if (window.innerWidth <= 920) {
      closeSidebarPanel();
    }
  }

  function switchTab(tabName, openPanel = false) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'panel-' + tabName));
    if (openPanel) {
      openSidebarPanel();
    } else {
      syncTopbarTabHighlight();
    }
    if (tabName === 'share') {
      updateSharePreview(getActiveRoute());
      renderOfflineSettingsPanel();
      syncGpsSettingsUI();
      syncUserProfileUI();
      refreshBleDevicesList();
      updateHiddenOriginInfo();
      refreshPhotoGalleryDbCount();
    } else if (tabName === 'activities') {
      renderActivitiesTab();
    } else if (tabName === 'pois') {
      renderPoisTab();
      if (!state.photoGalleryCache || state.photoGalleryCache.length === 0) {
        preloadIndexedGalleryPhotos();
      }
    } else if (tabName === 'gis') {
      if (window.GisLayersEngine && typeof window.GisLayersEngine.renderGisPanel === 'function') {
        window.GisLayersEngine.renderGisPanel();
      }
    } else if (tabName === 'crono') {
      if (typeof renderChronologyPanel === 'function') renderChronologyPanel();
      if (typeof renderChronologyDayOnMap === 'function') {
        renderChronologyDayOnMap((state.chronology && state.chronology.selectedDate) || getLocalDateKey(), true);
      }
    }
  }

  function updateThemeToggleLabel() {
    const btn = $('btnThemeToggle');
    if (!btn) return;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    btn.textContent = isDark ? '☀ Claro' : '🌙 Oscuro';
  }

  function toggleTheme() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'light' : 'dark');
    updateThemeToggleLabel();
    savePersistedState();
    chart.render();
  }

  function toast(message, durationMs = 3400) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    $('toastStack').appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 240ms ease';
      setTimeout(() => el.remove(), 260);
    }, durationMs);
  }

  function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, '&#39;');
  }

  function bindGlobalEvents() {
    // Unified topbar tabs: tap once opens panel, tap same active tab again folds back to map
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        if (isSidebarOpen() && state.activeTab === target) {
          closeSidebarPanel();
        } else {
          switchTab(target, true);
        }
      });
    });

    // Topbar GPS locate button (closes sidebar on mobile and centers map on current GPS)
    if ($('btnReturnToMap')) {
      $('btnReturnToMap').addEventListener('click', () => {
        closeSidebarPanel();
        centerMapOnCurrentGps(false);
      });
    }
    if ($('sidebarBackdrop')) {
      $('sidebarBackdrop').addEventListener('click', closeSidebarPanel);
    }
    window.addEventListener('resize', syncTopbarTabHighlight);

    document.querySelectorAll('.accordion-head').forEach((btn) => {
      btn.addEventListener('click', () => $(btn.dataset.acc).classList.toggle('open'));
    });

    // Ajustes quick actions (Share & Theme)
    if ($('btnSettingsShare')) $('btnSettingsShare').addEventListener('click', copyShareLink);
    if ($('btnThemeToggle')) $('btnThemeToggle').addEventListener('click', toggleTheme);

    // Place Search
    $('placeSearchForm').addEventListener('submit', handlePlaceSearch);
    $('placeSearchInput').addEventListener('input', (e) => {
      $('btnOpenGoogleMapsTerm').href = window.GeoServices.buildGoogleMapsSearchUrl(e.target.value.trim());
    });

    // Proximity & Public Libraries (unified with compact A/B)
    if ($('btnPickRefPoint')) {
      $('btnPickRefPoint').addEventListener('click', () => {
        setMapPickMode('ref');
        if (window.innerWidth <= 920) closeMobileSidebar();
      });
    }
    if ($('btnRefFromGps')) {
      $('btnRefFromGps').addEventListener('click', () => {
        if (!navigator.geolocation) return toast('Sin GPS disponible.');
        navigator.geolocation.getCurrentPosition(
          (pos) => setPointA(pos.coords.latitude, pos.coords.longitude, 'Mi ubicación GPS', true),
          () => toast('No se pudo obtener tu ubicación GPS.')
        );
      });
    }
    if ($('btnClearRefPoint')) $('btnClearRefPoint').addEventListener('click', clearReferencePoint);
    if ($('proxRadiusRange')) {
      $('proxRadiusRange').addEventListener('input', (e) => {
        state.proxRadiusKm = Number(e.target.value);
        if ($('proxRadiusVal')) $('proxRadiusVal').textContent = `${state.proxRadiusKm} km`;
        renderMapOverlays();
        renderRoutesList();
      });
    }
    if ($('distMinInput')) {
      $('distMinInput').addEventListener('input', (e) => {
        state.minDistKm = Math.max(0, Number(e.target.value) || 0);
        renderRoutesList();
      });
    }
    if ($('distMaxInput')) {
      $('distMaxInput').addEventListener('input', (e) => {
        state.maxDistKm = Math.max(1, Number(e.target.value) || 50);
        renderRoutesList();
      });
    }
    if ($('btnSearchPublicRoutes')) $('btnSearchPublicRoutes').addEventListener('click', handleSearchPublicRoutes);
    if ($('btnSearchLibraryNearby')) $('btnSearchLibraryNearby').addEventListener('click', handleSearchLibraryNearby);

    // Compact A / B controls & multi-option builder (+pie / +bici)
    if ($('btnPickPointA')) $('btnPickPointA').addEventListener('click', () => { setMapPickMode('pointA'); if (window.innerWidth <= 920) closeMobileSidebar(); });
    if ($('btnPickPointB')) $('btnPickPointB').addEventListener('click', () => { setMapPickMode('pointB'); if (window.innerWidth <= 920) closeMobileSidebar(); });
    if ($('btnClearPointA')) $('btnClearPointA').addEventListener('click', clearPointA);
    if ($('btnClearPointB')) $('btnClearPointB').addEventListener('click', clearPointB);
    if ($('btnGeoA')) $('btnGeoA').addEventListener('click', () => geocodeQuickEndpoint('A'));
    if ($('btnGeoB')) $('btnGeoB').addEventListener('click', () => geocodeQuickEndpoint('B'));
    if ($('btnFindBetweenLocalWeb')) $('btnFindBetweenLocalWeb').addEventListener('click', handleFindRoutesBetweenAB);
    if ($('btnBuildFootRoute')) $('btnBuildFootRoute').addEventListener('click', () => handleBuildOsmRoute('foot'));
    if ($('btnBuildBikeRoute')) $('btnBuildBikeRoute').addEventListener('click', () => handleBuildOsmRoute('bike'));

    // Smart Sightseeing Tour (auto-centered + unified POI list)
    if ($('tourRadiusRange')) {
      $('tourRadiusRange').addEventListener('input', (e) => {
        if ($('tourRadiusVal')) $('tourRadiusVal').textContent = `${e.target.value} km`;
        if (state.activeTab === 'pois') renderPoisTab();
      });
    }
    if ($('tourMaxStops')) {
      $('tourMaxStops').addEventListener('change', (e) => {
        if (state.tourCandidates.length === 0) return;
        const n = Math.min(25, Math.max(2, Number(e.target.value) || 8));
        state.tourCandidates.forEach((_, idx) => {
          toggleTourCandidate(idx, idx < n);
        });
      });
    }
    const gKeyInput = $('tourGoogleApiKey');
    if (gKeyInput) {
      gKeyInput.value = state.googleApiKey || '';
      gKeyInput.addEventListener('change', (e) => {
        state.googleApiKey = e.target.value.trim();
        savePersistedState();
        toast(state.googleApiKey ? 'Clave de Google Maps guardada localmente en este navegador.' : 'Clave de Google Maps eliminada.');
      });
    }
    $('btnTourDiscover').addEventListener('click', handleTourDiscover);
    $('btnTourBuildShort').addEventListener('click', () => handleTourBuildShort(state.tourCandidates.length > 0));

    // Local Library Search (explicit button / Enter / clear so typing stays fast & responsive)
    const runLibraryTextSearch = () => {
      const inp = $('routeSearch');
      state.searchQuery = inp ? inp.value : '';
      renderRoutesList();
    };
    if ($('btnRouteSearchGo')) {
      $('btnRouteSearchGo').addEventListener('click', () => {
        runLibraryTextSearch();
        if ($('routeSearch')) $('routeSearch').blur();
      });
    }
    if ($('routeSearch')) {
      $('routeSearch').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          runLibraryTextSearch();
          e.target.blur();
        }
      });
      $('routeSearch').addEventListener('search', () => {
        runLibraryTextSearch();
      });
      $('routeSearch').addEventListener('input', (e) => {
        // Only auto-refresh when the user empties the box completely (e.g. clicking clear ×)
        if (e.target.value === '' && state.searchQuery !== '') {
          state.searchQuery = '';
          renderRoutesList();
        }
      });
    }

    // 4 Category Group Tabs (General, Cádiz, Huelva, Portugal)
    const groupTabs = $('categoryGroupTabs');
    if (groupTabs) {
      groupTabs.querySelectorAll('.cat-group-tab').forEach((btn) => {
        btn.addEventListener('click', () => switchCategoryGroup(btn.dataset.catGroup));
      });
    }

    // Master Select All / Deselect All Checkbox for Active Category
    const chkAllCat = $('chkSelectAllCategory');
    if (chkAllCat) {
      chkAllCat.addEventListener('change', (e) => {
        toggleSelectAllCategory(Boolean(e.target.checked));
      });
    }

    // Route Type Filter & Sorting inside Active Category
    const actFilterSel = $('routeActivityFilter');
    if (actFilterSel) {
      actFilterSel.addEventListener('change', (e) => {
        state.routeActivityFilter = e.target.value || 'all';
        renderRoutesList();
      });
    }
    const sortSel = $('routeSortBy');
    const sortDirBtn = $('btnRouteSortDir');
    const updateSortDirBtn = () => {
      if (!sortDirBtn) return;
      sortDirBtn.textContent = state.sortDir === 'desc' ? '↓' : '↑';
      sortDirBtn.title = state.sortDir === 'desc' ? 'Orden descendente (clic para invertir)' : 'Orden ascendente (clic para invertir)';
    };
    if (sortSel) {
      sortSel.addEventListener('change', (e) => {
        state.sortBy = e.target.value || 'default';
        // Smart default direction: POIs and recorded Date default to descending (newest / most POIs first)
        state.sortDir = state.sortBy === 'pois' || state.sortBy === 'date' ? 'desc' : 'asc';
        updateSortDirBtn();
        renderRoutesList();
      });
    }
    if (sortDirBtn) {
      sortDirBtn.addEventListener('click', () => {
        if (state.sortBy === 'default') {
          state.sortBy = 'length';
          if (sortSel) sortSel.value = 'length';
        }
        state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
        updateSortDirBtn();
        renderRoutesList();
      });
    }

    $('btnNewCategory').addEventListener('click', () => openCategoryModal(null));
    $('btnEditActiveCat').addEventListener('click', () => {
      if (state.activeFilter !== 'Todas' && state.activeFilter !== 'Mis Rutas' && !state.activeFilter.startsWith('__group_')) {
        openCategoryModal(state.activeFilter);
      }
    });
    $('btnDeleteActiveCat').addEventListener('click', () => {
      if (state.activeFilter !== 'Todas' && state.activeFilter !== 'Mis Rutas' && !state.activeFilter.startsWith('__group_')) {
        openDeleteCategoryModal(state.activeFilter);
      }
    });

    // Category Create / Edit Modal
    $('btnCloseCatModal').addEventListener('click', closeCategoryModal);
    $('categoryForm').addEventListener('submit', saveCategoryFromModal);
    ['catKeywordsInput', 'catFilterText', 'catFilterMaxDistRef', 'catFilterActivity', 'catFilterDifficulty', 'catFilterMaxLen'].forEach((id) => {
      const el = $(id);
      if (el) {
        el.addEventListener('input', renderCatModalChecklist);
        el.addEventListener('change', renderCatModalChecklist);
      }
    });
    $('btnCatSelectFiltered').addEventListener('click', () => {
      const filtered = getCatModalFilteredRoutes();
      filtered.forEach(({ route }) => {
        state.catModalDraftSelected.add(route.id);
        state.catModalDraftExcluded.delete(route.id);
      });
      renderCatModalChecklist();
    });
    $('btnCatClearManual').addEventListener('click', () => {
      state.catModalDraftSelected.clear();
      const keywords = parseKeywordsString($('catKeywordsInput').value);
      getAllRoutes().forEach((r) => {
        if (routeMatchesKeywords(r, keywords)) state.catModalDraftExcluded.add(r.id);
      });
      renderCatModalChecklist();
    });

    // Delete Category Modal (with 3 cascade options)
    $('btnCloseDelCatModal').addEventListener('click', () => $('deleteCategoryModal').classList.remove('open'));
    $('btnDelCatKeepRoutes').addEventListener('click', () => executeDeleteCategory('keep'));
    $('btnDelCatExclusiveRoutes').addEventListener('click', () => executeDeleteCategory('exclusive'));
    $('btnDelCatAllRoutes').addEventListener('click', () => executeDeleteCategory('all'));

    // Assign Category Modal (point search, public search, or single route)
    $('btnCloseAssignCatModal').addEventListener('click', () => $('assignCategoryModal').classList.remove('open'));
    $('btnConfirmAssignCat').addEventListener('click', confirmAssignCategoryModal);

    // Map zoom pill (+ / −), visible-area routes button, layers, Floating & Library Clear, HUD mode toggle & Telemetry drawer
    if ($('btnMapZoomIn')) $('btnMapZoomIn').addEventListener('click', () => map && map.zoomIn());
    if ($('btnMapZoomOut')) $('btnMapZoomOut').addEventListener('click', () => map && map.zoomOut());
    if ($('btnShowVisibleAreaRoutes')) $('btnShowVisibleAreaRoutes').addEventListener('click', showRoutesInVisibleMapArea);
    if ($('btnLibraryResetFilters')) $('btnLibraryResetFilters').addEventListener('click', resetLibrarySearchAndFilters);
    if ($('btnLibraryClearMap')) $('btnLibraryClearMap').addEventListener('click', clearAllRoutesSelection);
    if ($('btnBulkDeleteFilteredRoutes')) $('btnBulkDeleteFilteredRoutes').addEventListener('click', openBulkDeleteRoutesModal);
    if ($('btnToggleHudMode')) {
      $('btnToggleHudMode').addEventListener('click', () => {
        state.hudMode = state.hudMode === 'gps' ? 'route' : 'gps';
        renderMapHud();
      });
    }
    document.querySelectorAll('.layer-btn').forEach((btn) => btn.addEventListener('click', () => switchMapLayer(btn.dataset.layer)));
    $('btnFloatingClearMap').addEventListener('click', clearAllRoutesSelection);
    if ($('btnCenterOnGps')) $('btnCenterOnGps').addEventListener('click', () => centerMapOnCurrentGps(false));
    document.querySelectorAll('.chart-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        setTelemetryMode(btn.dataset.chart, true);
      });
    });
    if ($('btnChartZoomIn')) $('btnChartZoomIn').addEventListener('click', () => chart && chart.zoomIn());
    if ($('btnChartZoomOut')) $('btnChartZoomOut').addEventListener('click', () => chart && chart.zoomOut());
    if ($('btnChartZoomReset')) $('btnChartZoomReset').addEventListener('click', () => chart && chart.resetZoom());
    $('btnToggleTelemetry').addEventListener('click', () => {
      const drawer = $('telemetryDrawer');
      drawer.classList.toggle('collapsed');
      $('btnToggleTelemetry').textContent = drawer.classList.contains('collapsed') ? '▲ Ver' : '▼ Ocultar';
      setTimeout(() => { map.invalidateSize(); if (state.chartMode !== 'live') chart.render(); }, 220);
    });

    // Floating Compass Orientation Button (Norte arriba <-> Rumbo arriba)
    if ($('btnMapCompass')) {
      $('btnMapCompass').addEventListener('click', toggleCompassMode);
    }

    // Offline Maps Settings (Ajustes tab)
    const onOfflineSettingsChange = () => {
      if ($('offlineMaxMbSelect')) state.offlineSettings.maxMB = Number($('offlineMaxMbSelect').value) || 100;
      if ($('offlineZoomPresetSelect')) state.offlineSettings.zoomPreset = $('offlineZoomPresetSelect').value || '12-15';
      if ($('offlineBufferSelect')) state.offlineSettings.bufferMeters = Number($('offlineBufferSelect').value) || 600;
      savePersistedState();
      renderOfflineSettingsPanel();
      const active = getActiveRoute();
      if (active) refreshDetailOfflineBox(active);
    };
    ['offlineMaxMbSelect', 'offlineZoomPresetSelect', 'offlineBufferSelect'].forEach((id) => {
      if ($(id)) $(id).addEventListener('change', onOfflineSettingsChange);
    });
    if ($('btnClearAllOffline')) {
      $('btnClearAllOffline').addEventListener('click', async () => {
        if (!window.OfflineTilesEngine) return;
        if (!confirm('¿Borrar todos los mapas offline guardados en este dispositivo?')) return;
        await window.OfflineTilesEngine.clearAll();
        toast('Todos los mapas offline locales han sido eliminados.');
        renderOfflineSettingsPanel();
        const active = getActiveRoute();
        if (active) refreshDetailOfflineBox(active);
      });
    }

    // Adaptive GPS Sampling & Auto-Pause (< 0.5 km/h) Controls (synced between GPS tab & Ajustes tab)
    const setSampleMode = (val) => {
      state.gpsSettings.sampleMode = val || 'adaptive';
      syncGpsSettingsUI();
      savePersistedState();
      if (state.record.active && !state.record.isDemo && !state.record.paused) {
        configureActiveRecordingCapture();
        const sleepMs = getSleepIntervalMs(state.gpsSettings.sampleMode);
        toast(
          sleepMs > 0
            ? `🔋 Ahorro máx. activado: GPS se apaga entre lecturas cada ${Math.round(sleepMs / 60000)} min.`
            : `🛰 Muestreo actualizado a ${state.gpsSettings.sampleMode}.`
        );
      }
      updateRecordUI();
      renderLiveTelemetryDrawer();
    };
    const setAutoPause = (checked) => {
      state.gpsSettings.autoPause = Boolean(checked);
      if (!state.gpsSettings.autoPause && state.record.autoPaused) {
        state.record.autoPaused = false;
        state.record.lowSpeedSince = null;
      }
      syncGpsSettingsUI();
      savePersistedState();
      updateRecordUI();
      renderLiveTelemetryDrawer();
    };
    if ($('recSampleModeSelect')) $('recSampleModeSelect').addEventListener('change', (e) => setSampleMode(e.target.value));
    if ($('settingsSampleModeSelect')) $('settingsSampleModeSelect').addEventListener('change', (e) => setSampleMode(e.target.value));
    if ($('chkRecAutoPause')) $('chkRecAutoPause').addEventListener('change', (e) => setAutoPause(e.target.checked));
    if ($('chkSettingsAutoPause')) $('chkSettingsAutoPause').addEventListener('change', (e) => setAutoPause(e.target.checked));
    if ($('chkSettingsChronoEnabled')) {
      $('chkSettingsChronoEnabled').addEventListener('change', (e) => {
        setChronologyEnabled(Boolean(e.target.checked), { manual: true });
      });
    }
    if ($('settingsChronoIntervalMin')) {
      $('settingsChronoIntervalMin').addEventListener('change', (e) => {
        setChronologyIntervalMin(e.target.value);
      });
    }

    // Catch-up GPS wake when returning from background sleep (browser or native Android service)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        if (state.record.active && !state.record.isDemo && state.record.points.length >= 1) {
          saveRecordingDraft();
        }
        return;
      }
      if (document.visibilityState !== 'visible') return;
      if (state.record.active && !state.record.isDemo && !state.record.paused) {
        if (getNativeBridge()) {
          drainNativeGpsBuffer();
        } else {
          const sleepMs = getSleepIntervalMs(state.gpsSettings.sampleMode);
          if (sleepMs > 0 && Date.now() >= (state.record.nextWakeAt || 0)) {
            captureSingleSleepGpsFix(sleepMs);
          }
        }
      }
      const fgCoord =
        (state.follow && state.follow.active && state.follow.lastCoord) ||
        (state.record && state.record.active && state.record.lastRawCoord) ||
        null;
      if (fgCoord && Number.isFinite(fgCoord.lat) && Number.isFinite(fgCoord.lon)) {
        autoCenterMapOnLiveGps(fgCoord.lat, fgCoord.lon, { force: true });
      }
    });
    const persistDraftOnExit = () => {
      if (state.record.active && !state.record.isDemo && state.record.points.length >= 1) {
        saveRecordingDraft();
      }
    };
    window.addEventListener('pagehide', persistDraftOnExit);
    window.addEventListener('beforeunload', persistDraftOnExit);

    // Map Pick Banner buttons
    $('btnCancelPickPoi').addEventListener('click', () => setMapPickMode(null));
    $('btnUseGpsForPoi').addEventListener('click', () => {
      const mode = state.mapPickMode;
      const applyCoord = (lat, lon) => {
        setMapPickMode(null);
        if (mode === 'poi') openPoiModal(lat, lon);
        else if (mode === 'ref') setReferencePoint(lat, lon, 'Mi GPS', true);
        else if (mode === 'pointA') setPointA(lat, lon, 'Mi GPS');
        else if (mode === 'pointB') setPointB(lat, lon, 'Mi GPS');
        else if (mode === 'tourStart') setTourStart(lat, lon, 'Mi GPS');
      };
      if (state.follow.progress) return applyCoord(state.follow.progress.point.lat, state.follow.progress.point.lon);
      if (!navigator.geolocation) return toast('Sin GPS disponible. Toca directamente en el mapa.');
      navigator.geolocation.getCurrentPosition(
        (pos) => applyCoord(pos.coords.latitude, pos.coords.longitude),
        () => toast('No se pudo obtener tu GPS. Toca en el mapa.')
      );
    });

    // New / Edit POI Modal + Photo EXIF auto-extraction + Direct Camera auto-save
    $('btnClosePoiModal').addEventListener('click', closePoiModal);
    const handlePoiPhotoFileSelected = async (file, autoSaveAfter = false) => {
      if (!file) return;
      try {
        const res = await window.PhotoExifEngine.extractPhotoData(file);
        state.pendingPoiPhoto = res;
        state.pendingPoiPhotoRemoved = false;
        $('poiPhotoPreviewImg').src = res.thumbDataUrl;
        $('poiPhotoExifSummary').innerHTML = renderExifFullTableHtml(res.exif);
        $('poiPhotoPreviewBox').style.display = 'block';

        if (res.exif.hasGps) {
          $('btnUsePhotoGps').style.display = 'inline-flex';
          $('btnUsePhotoGps').textContent = `🛰 Usar GPS de la foto (${res.exif.lat.toFixed(5)}, ${res.exif.lon.toFixed(5)})`;
          if (!autoSaveAfter) toast('Metadatos EXIF y GPS extraídos de la foto.');
        } else {
          $('btnUsePhotoGps').style.display = 'none';
          if (!autoSaveAfter) toast(`Metadatos EXIF extraídos (${res.exif.tagCount} campos).`);
        }
        if (autoSaveAfter && $('poiForm')) {
          const form = $('poiForm');
          if (typeof form.requestSubmit === 'function') form.requestSubmit();
          else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        }
      } catch (err) {
        toast('Error leyendo la foto: ' + err.message);
      }
    };
    $('poiPhotoInput').addEventListener('change', async (e) => {
      await handlePoiPhotoFileSelected(e.target.files[0], false);
    });
    if ($('btnPoiDirectCamera') && $('poiCameraInput')) {
      $('btnPoiDirectCamera').addEventListener('click', () => {
        $('poiCameraInput').value = '';
        $('poiCameraInput').click();
      });
      $('poiCameraInput').addEventListener('change', async (e) => {
        await handlePoiPhotoFileSelected(e.target.files[0], true);
      });
    }

    $('btnUsePhotoGps').addEventListener('click', () => {
      if (state.pendingPoiPhoto && state.pendingPoiPhoto.exif.hasGps) {
        $('poiLatInput').value = state.pendingPoiPhoto.exif.lat.toFixed(6);
        $('poiLonInput').value = state.pendingPoiPhoto.exif.lon.toFixed(6);
        toast('Coordenadas actualizadas con el GPS EXIF de la foto.');
      }
    });

    if ($('btnRemovePoiModalPhoto')) {
      $('btnRemovePoiModalPhoto').addEventListener('click', () => {
        state.pendingPoiPhoto = null;
        state.pendingPoiPhotoRemoved = true;
        $('poiPhotoInput').value = '';
        $('poiPhotoPreviewBox').style.display = 'none';
        $('btnUsePhotoGps').style.display = 'none';
        toast('Foto retirada. Pulsa «Guardar» para aplicar.');
      });
    }

    if ($('btnDeletePoiFromModal')) {
      $('btnDeletePoiFromModal').addEventListener('click', () => {
        const target = state.editingPoiTarget;
        if (!target) return;
        closePoiModal();
        if (target.scope === 'recording') {
          deleteRecordingPoi(target.poiId);
        } else if (target.scope === 'execution') {
          deleteExecPoi(target.poiId);
        } else if (target.scope === 'library') {
          if (!confirm('¿Eliminar este punto de tu biblioteca de POIs?')) return;
          deleteLibraryPoiById(target.poiId);
        } else {
          deletePoi(target.poiId);
        }
      });
    }

    $('poiForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const route = getActiveRoute();
      const lat = parseFloat($('poiLatInput').value);
      const lon = parseFloat($('poiLonInput').value);
      const name = $('poiNameInput').value.trim();
      const category = $('poiCatInput').value;
      const description = $('poiDescInput').value.trim();
      const author = $('poiAuthorInput').value.trim() || getDefaultAuthorName();
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return;

      // EDIT MODE (recording POI, execution POI, editor POI, library POI, or route POI)
      if (state.editingPoiTarget) {
        const target = state.editingPoiTarget;
        if (target.scope === 'execution') {
          const execList = state.routeExecutionsByRoute[target.routeId] || [];
          const exec = execList.find((ex) => ex.id === target.execId);
          const poi = exec && Array.isArray(exec.pois) ? exec.pois.find((p) => p.id === target.poiId) : null;
          if (poi) {
            poi.name = name;
            poi.category = category;
            poi.lat = lat;
            poi.lon = lon;
            poi.description = description || '';
            poi.author = author;
            if (state.pendingPoiPhoto) {
              poi.photo = state.pendingPoiPhoto.thumbDataUrl;
              poi.exif = state.pendingPoiPhoto.exif;
            } else if (state.pendingPoiPhotoRemoved) {
              poi.photo = null;
              poi.exif = null;
            }
            savePersistedState();
          }
          closePoiModal();
          refreshActiveExecutionViews(getRouteById(target.routeId) || route, exec);
          toast(`Punto «${name}» actualizado en el recorrido.`);
          return;
        }
        if (target.scope === 'library') {
          const lp = (state.libraryPois || []).find((p) => p.id === target.poiId);
          if (lp) {
            lp.name = name;
            lp.category = category;
            lp.lat = lat;
            lp.lon = lon;
            lp.description = description || '';
            lp.author = author;
            lp.updatedAt = Date.now();
            if (Array.isArray(state.pendingPoiRemovedRelatedIdxs) && state.pendingPoiRemovedRelatedIdxs.length > 0 && Array.isArray(lp.relatedItems)) {
              const rmSet = new Set(state.pendingPoiRemovedRelatedIdxs);
              lp.relatedItems = lp.relatedItems.filter((_, idx) => !rmSet.has(idx));
            }
            if (state.pendingPoiPhoto) {
              lp.photo = state.pendingPoiPhoto.thumbDataUrl;
              lp.exif = state.pendingPoiPhoto.exif;
              lp.photos = [state.pendingPoiPhoto.thumbDataUrl, ...(lp.photos || []).filter((x) => x && x !== lp.photo)].slice(0, 6);
            } else if (state.pendingPoiPhotoRemoved) {
              lp.photo = null;
              lp.exif = null;
              lp.photos = [];
            }
            savePersistedState();
          }
          closePoiModal();
          renderPoisTab();
          renderUnifiedPoisOnMap();
          if (getActiveRoute()) refreshActiveRouteViews();
          toast(`⭐ Punto «${name}» actualizado en Biblioteca.`);
          return;
        }

        if (target.scope === 'recording') {
          const poi = (state.record.pois || []).find((p) => p.id === target.poiId);
          if (poi) {
            poi.name = name;
            poi.category = category;
            poi.lat = lat;
            poi.lon = lon;
            poi.description = description || poi.description;
            poi.author = author;
            if (state.pendingPoiPhoto) {
              poi.photo = state.pendingPoiPhoto.thumbDataUrl;
              poi.exif = state.pendingPoiPhoto.exif;
            } else if (state.pendingPoiPhotoRemoved) {
              poi.photo = null;
              poi.exif = null;
            }
            rebuildRecordingPoiMarkers();
            renderRecordingPoisList();
            saveRecordingDraft();
            updateRecordUI();
          }
          closePoiModal();
          toast(`Punto «${name}» actualizado en la grabación.`);
          return;
        }

        if (target.scope === 'editor' || (state.editor && state.editor.active)) {
          const poi = (state.editor.workingPois || []).find((p) => p.id === target.poiId);
          if (poi) {
            pushEditorUndo();
            poi.name = name;
            poi.category = category;
            poi.lat = lat;
            poi.lon = lon;
            poi.description = description || poi.description;
            poi.author = author;
            if (state.pendingPoiPhoto) {
              poi.photo = state.pendingPoiPhoto.thumbDataUrl;
              poi.exif = state.pendingPoiPhoto.exif;
            } else if (state.pendingPoiPhotoRemoved) {
              poi.photo = null;
              poi.exif = null;
            }
          }
          closePoiModal();
          refreshActiveRouteViews();
          toast(`Punto «${name}» actualizado en la copia en edición.`);
          return;
        }

        // Route POI edit:
        // - Default: update/promote shared Library POI so all routes using it stay in sync (no duplicate).
        // - Opt-in ('route_new'): create a new independent POI in this route and associate it to this route.
        const poiId = target.poiId;
        const routeId = target.routeId;
        const createNewOnRoute = Boolean($('radPoiEditNewRoute') && $('radPoiEditNewRoute').checked) && !state.pendingPoiUnlinkLib;
        const extraArr = state.userPoisByRoute[routeId] || [];
        const extraIdx = extraArr.findIndex((p) => p && p.id === poiId);
        const rawUserRoute = state.userRoutes.find((r) => r.id === routeId);
        const rawPoisArr = rawUserRoute && Array.isArray(rawUserRoute.pois) ? rawUserRoute.pois : null;
        const rawIdx = rawPoisArr ? rawPoisArr.findIndex((p) => p && p.id === poiId) : -1;

        const nextPhoto = state.pendingPoiPhoto
          ? state.pendingPoiPhoto.thumbDataUrl
          : state.pendingPoiPhotoRemoved
            ? null
            : (target.prevPhoto || null);
        const nextExif = state.pendingPoiPhoto
          ? state.pendingPoiPhoto.exif
          : state.pendingPoiPhotoRemoved
            ? null
            : (target.prevExif || null);

        if (createNewOnRoute) {
          // Detach routeId from previous Library POI if it had one (leave original Library POI untouched!)
          if (target.libraryPoiId) {
            const oldLp = (state.libraryPois || []).find((x) => x.id === target.libraryPoiId);
            if (oldLp && Array.isArray(oldLp.linkedRouteIds)) {
              oldLp.linkedRouteIds = oldLp.linkedRouteIds.filter((rid) => rid !== routeId);
            }
          }
          const newRoutePoiId = 'u-poi-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5);
          const newLibPoi = addPoiToLibrary({
            name,
            category,
            lat,
            lon,
            description: description || 'Punto de interés de ruta.',
            author,
            photo: nextPhoto,
            exif: nextExif,
            linkedRouteIds: [routeId]
          });
          const newRouteRef = {
            id: newRoutePoiId,
            libraryPoiId: newLibPoi.id,
            isLibRef: true,
            isRouteCustom: true,
            name,
            category,
            lat,
            lon,
            isUserPoi: true
          };
          if (extraIdx !== -1) {
            extraArr[extraIdx] = newRouteRef;
          } else if (rawIdx !== -1 && rawPoisArr) {
            rawPoisArr[rawIdx] = newRouteRef;
          } else {
            // Built-in route POI (IDs are unique per route): hide old built-in ref and add new custom ref on this route
            if (!Array.isArray(state.deletedPoiIds)) state.deletedPoiIds = [];
            if (!state.deletedPoiIds.includes(poiId)) state.deletedPoiIds.push(poiId);
            if (!Array.isArray(state.userPoisByRoute[routeId])) state.userPoisByRoute[routeId] = [];
            state.userPoisByRoute[routeId].push(newRouteRef);
          }
          delete state.userPoiEdits[poiId];
          delete state.userPoiPhotos[poiId];
          savePersistedState();
          closePoiModal();
          refreshActiveRouteViews();
          if (state.activeTab === 'pois') renderPoisTab();
          renderUnifiedPoisOnMap();
          toast(`📍 Creado punto nuevo «${name}» asociado a esta ruta.`);
          return;
        }

        // Default mode: update Library POI (or promote/link into Library) unless user explicitly unlinked it
        if (!state.pendingPoiUnlinkLib) {
          let lp = target.libraryPoiId ? (state.libraryPois || []).find((x) => x.id === target.libraryPoiId) : null;
          const origLat = Number.isFinite(Number(target.origLat)) ? Number(target.origLat) : lat;
          const origLon = Number.isFinite(Number(target.origLon)) ? Number(target.origLon) : lon;
          const origNameNorm = normText(target.origName || name);
          if (!lp && origNameNorm) {
            lp = (state.libraryPois || []).find(
              (x) =>
                x &&
                Math.abs(x.lat - origLat) <= 0.0007 &&
                Math.abs(x.lon - origLon) <= 0.0008 &&
                normText(x.name) === origNameNorm &&
                window.GPXEngine.haversineMeters(x.lat, x.lon, origLat, origLon) <= 50
            );
          }
          if (!lp) {
            lp = addPoiToLibrary({
              name,
              category,
              lat,
              lon,
              description: description || 'Punto de interés.',
              author,
              photo: nextPhoto,
              exif: nextExif,
              linkedRouteIds: [routeId]
            });
          } else {
            lp.name = name;
            lp.category = category;
            lp.lat = lat;
            lp.lon = lon;
            lp.description = description || '';
            lp.author = author;
            lp.updatedAt = Date.now();
            if (Array.isArray(state.pendingPoiRemovedRelatedIdxs) && state.pendingPoiRemovedRelatedIdxs.length > 0 && Array.isArray(lp.relatedItems)) {
              const rmSet = new Set(state.pendingPoiRemovedRelatedIdxs);
              lp.relatedItems = lp.relatedItems.filter((_, idx) => !rmSet.has(idx));
            }
            if (state.pendingPoiPhoto) {
              lp.photo = state.pendingPoiPhoto.thumbDataUrl;
              lp.exif = state.pendingPoiPhoto.exif;
              lp.photos = [state.pendingPoiPhoto.thumbDataUrl, ...(lp.photos || []).filter((x) => x && x !== lp.photo)].slice(0, 6);
            } else if (state.pendingPoiPhotoRemoved) {
              lp.photo = null;
              lp.exif = null;
              lp.photos = [];
            }
            if (!Array.isArray(lp.linkedRouteIds)) lp.linkedRouteIds = [];
            if (!lp.linkedRouteIds.includes(routeId)) lp.linkedRouteIds.push(routeId);
            markRouteModified(routeId);
          }

          // Link current route POI + any other non-custom route POIs sharing the same place/name to lp.id
          const prevExcl = (state.userPoiEdits[poiId] && Array.isArray(state.userPoiEdits[poiId].excludedRelatedIds))
            ? state.userPoiEdits[poiId].excludedRelatedIds
            : [];
          const nextExcl = Array.isArray(state.pendingPoiRemovedAutoRelatedIds) && state.pendingPoiRemovedAutoRelatedIds.length > 0
            ? Array.from(new Set([...prevExcl, ...state.pendingPoiRemovedAutoRelatedIds]))
            : prevExcl;
          const linkRefPatch = {
            libraryPoiId: lp.id,
            isLibRef: true,
            name,
            category,
            lat,
            lon,
            ...(nextExcl.length > 0 ? { excludedRelatedIds: nextExcl } : {})
          };
          if (extraIdx !== -1) Object.assign(extraArr[extraIdx], linkRefPatch);
          if (rawIdx !== -1 && rawPoisArr) Object.assign(rawPoisArr[rawIdx], linkRefPatch);
          if (extraIdx === -1 && rawIdx === -1) {
            state.userPoiEdits[poiId] = {
              libraryPoiId: lp.id,
              isLibRef: true,
              ...(nextExcl.length > 0 ? { excludedRelatedIds: nextExcl } : {})
            };
          } else {
            delete state.userPoiEdits[poiId];
          }
          delete state.userPoiPhotos[poiId];

          // Also sync matching shared POIs in other routes so they stay deduplicated & updated
          if (!target.isRouteCustom && origNameNorm) {
            getAllRoutes().forEach((otherR) => {
              if (!otherR || otherR.id === routeId) return;
              (otherR.pois || []).forEach((op) => {
                if (!op || op.isRouteCustom) return;
                const opEdit = state.userPoiEdits[op.id];
                if (opEdit && opEdit.isRouteCustom) return;
                const sameLib = op.libraryPoiId === lp.id;
                const sameSpot =
                  normText(op.name || '') === origNameNorm &&
                  Math.abs(op.lat - origLat) <= 0.0007 &&
                  Math.abs(op.lon - origLon) <= 0.0008 &&
                  window.GPXEngine.haversineMeters(op.lat, op.lon, origLat, origLon) <= 50;
                if (!sameLib && !sameSpot) return;
                if (!lp.linkedRouteIds.includes(otherR.id)) lp.linkedRouteIds.push(otherR.id);
                const oExtra = (state.userPoisByRoute[otherR.id] || []).find((x) => x.id === op.id);
                const oRawR = state.userRoutes.find((r) => r.id === otherR.id);
                const oRaw = oRawR && Array.isArray(oRawR.pois) ? oRawR.pois.find((x) => x.id === op.id) : null;
                if (oExtra) { oExtra.libraryPoiId = lp.id; oExtra.isLibRef = true; }
                if (oRaw) { oRaw.libraryPoiId = lp.id; oRaw.isLibRef = true; }
                if (!oExtra && !oRaw) {
                  state.userPoiEdits[op.id] = { ...(state.userPoiEdits[op.id] || {}), libraryPoiId: lp.id, isLibRef: true };
                }
              });
            });
          }

          savePersistedState();
          closePoiModal();
          refreshActiveRouteViews();
          if (state.activeTab === 'pois') renderPoisTab();
          renderUnifiedPoisOnMap();
          toast(`⭐ Punto «${name}» actualizado en Biblioteca.`);
          return;
        }

        // Unlinked fallback (when user clicked Quitar on Biblioteca link)
        const patch = {
          name,
          category,
          lat,
          lon,
          description: description || 'Punto de interés.',
          author,
          isLibRef: false,
          isRouteCustom: true,
          libraryPoiId: null
        };
        if (target.libraryPoiId) {
          const linkedLp = (state.libraryPois || []).find((x) => x.id === target.libraryPoiId);
          if (linkedLp && Array.isArray(linkedLp.linkedRouteIds)) {
            linkedLp.linkedRouteIds = linkedLp.linkedRouteIds.filter((rid) => rid !== routeId);
          }
        }
        if (Array.isArray(state.pendingPoiRemovedAutoRelatedIds) && state.pendingPoiRemovedAutoRelatedIds.length > 0) {
          const prevExcl = (state.userPoiEdits[poiId] && Array.isArray(state.userPoiEdits[poiId].excludedRelatedIds))
            ? state.userPoiEdits[poiId].excludedRelatedIds
            : [];
          patch.excludedRelatedIds = Array.from(new Set([...prevExcl, ...state.pendingPoiRemovedAutoRelatedIds]));
        }
        const patchObj = { ...patch, updatedAt: Date.now() };
        const extraMatch = extraIdx !== -1 ? extraArr[extraIdx] : null;
        if (extraMatch) Object.assign(extraMatch, patchObj);
        const rawMatch = rawIdx !== -1 && rawPoisArr ? rawPoisArr[rawIdx] : null;
        if (rawMatch) Object.assign(rawMatch, patchObj);
        state.userPoiEdits[poiId] = { ...(state.userPoiEdits[poiId] || {}), ...patchObj };

        if (state.pendingPoiPhoto) {
          if (extraMatch) { extraMatch.photo = state.pendingPoiPhoto.thumbDataUrl; extraMatch.exif = state.pendingPoiPhoto.exif; }
          if (rawMatch) { rawMatch.photo = state.pendingPoiPhoto.thumbDataUrl; rawMatch.exif = state.pendingPoiPhoto.exif; }
          state.userPoiPhotos[poiId] = {
            photo: state.pendingPoiPhoto.thumbDataUrl,
            exif: state.pendingPoiPhoto.exif
          };
        } else if (state.pendingPoiPhotoRemoved) {
          if (extraMatch) { extraMatch.photo = null; extraMatch.exif = null; }
          if (rawMatch) { rawMatch.photo = null; rawMatch.exif = null; }
          state.userPoiPhotos[poiId] = { removed: true, photo: null, exif: null };
        }
        markRouteModified(routeId);
        savePersistedState();
        closePoiModal();
        refreshActiveRouteViews();
        if (state.activeTab === 'pois') renderPoisTab();
        renderUnifiedPoisOnMap();
        toast(`Punto «${name}» actualizado.`);
        return;
      }

      // CREATE MODE
      const basePoi = {
        id: 'u-poi-' + Date.now().toString(36),
        name,
        category,
        lat,
        lon,
        description: description || 'Punto de interés añadido por la comunidad.',
        author,
        photo: state.pendingPoiPhoto ? state.pendingPoiPhoto.thumbDataUrl : null,
        exif: state.pendingPoiPhoto ? state.pendingPoiPhoto.exif : null,
        isUserPoi: true,
        comments: []
      };

      if (state.editor && state.editor.active) {
        pushEditorUndo();
        state.editor.workingPois.push({ ...basePoi });
        closePoiModal();
        refreshActiveRouteViews();
        toast(`Punto «${name}» añadido a la copia en edición.`);
        return;
      }

      const isRecording = state.record.active;
      const activeExec = !isRecording ? getActiveExecution(route) : null;
      const alsoActiveRoute = Boolean(route && $('chkPoiAlsoActiveRoute') && $('chkPoiAlsoActiveRoute').checked);

      // Always save initial manual POI into Library (so it's immediately available for short routes too)
      let libPoi = null;
      if (!isRecording) {
        libPoi = addPoiToLibrary({
          name: basePoi.name,
          category: basePoi.category,
          lat: basePoi.lat,
          lon: basePoi.lon,
          description: basePoi.description,
          author: basePoi.author,
          photo: basePoi.photo,
          exif: basePoi.exif,
          comments: [],
          linkedRouteIds: alsoActiveRoute && route ? [route.id] : []
        });
      }

      if (isRecording) {
        state.record.pois.push({ ...basePoi });
        addRecordingPoiMarker(basePoi);
        renderRecordingPoisList();
        saveRecordingDraft();
        updateRecordUI();
      }

      if (alsoActiveRoute && route && activeExec) {
        if (!Array.isArray(activeExec.pois)) activeExec.pois = [];
        activeExec.pois.push({
          ...basePoi,
          libraryPoiId: libPoi ? libPoi.id : null
        });
        savePersistedState();
      } else if (alsoActiveRoute && route) {
        if (!state.userPoisByRoute[route.id]) state.userPoisByRoute[route.id] = [];
        if (libPoi && !isRecording) {
          // Lightweight reference to Library POI (no content duplication unless later edited in the route)
          state.userPoisByRoute[route.id].push({
            id: basePoi.id,
            libraryPoiId: libPoi.id,
            isLibRef: true,
            name: libPoi.name,
            category: libPoi.category,
            lat: libPoi.lat,
            lon: libPoi.lon,
            isUserPoi: true
          });
        } else {
          state.userPoisByRoute[route.id].push({
            ...basePoi,
            id: isRecording ? basePoi.id + '-r' : basePoi.id
          });
        }
        savePersistedState();
      }

      state.lastSelectedMapPoint = { lat, lon, name };
      updateTourStartIndicator();
      closePoiModal();
      if (isRecording && alsoActiveRoute && route) {
        toast(`Punto «${name}» guardado en la grabación GPS y en «${route.name}».`);
      } else if (isRecording) {
        toast(`Punto «${name}» añadido a la grabación GPS actual.`);
      } else if (alsoActiveRoute && activeExec) {
        toast(`⭐ Punto «${name}» guardado en Biblioteca y en el recorrido «${activeExec.name}».`);
      } else if (alsoActiveRoute && route) {
        toast(`⭐ Punto «${name}» guardado en Biblioteca y enlazado en «${route.name}».`);
      } else {
        toast(`⭐ Punto «${name}» guardado en Biblioteca POI (disponible para ruta corta).`);
      }

      if (activeExec && route) {
        refreshActiveExecutionViews(route, activeExec);
      } else if (route) {
        refreshActiveRouteViews();
      } else if (isRecording) {
        renderRouteDetail(null);
      }
      if (state.activeTab === 'pois') renderPoisTab();
      renderUnifiedPoisOnMap();
    });

    // Attach / Change / Delete Photo to Existing POI Modal (Route, Execution, or Recording)
    $('btnCloseAttachModal').addEventListener('click', () => $('poiAttachPhotoModal').classList.remove('open'));
    $('attachPhotoInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const res = await window.PhotoExifEngine.extractPhotoData(file);
        state.pendingAttachPhoto = res;
        $('attachPreviewImg').src = res.thumbDataUrl;
        $('attachExifSummary').innerHTML = renderExifFullTableHtml(res.exif);
        $('attachPreviewBox').style.display = 'block';
      } catch (err) {
        toast('Error leyendo la foto: ' + err.message);
      }
    });
    if ($('btnDeleteAttachPhoto')) {
      $('btnDeleteAttachPhoto').addEventListener('click', () => {
        const poiId = $('attachPoiTargetId').value;
        const scope = $('attachPoiScope') ? $('attachPoiScope').value : 'route';
        $('poiAttachPhotoModal').classList.remove('open');
        state.pendingAttachPhoto = null;
        if (!poiId) return;
        if (scope === 'recording') removeRecordingPoiPhoto(poiId);
        else if (scope === 'execution') removeExecPoiPhoto(poiId);
        else removeRoutePoiPhoto(poiId);
      });
    }
    $('poiAttachPhotoForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const poiId = $('attachPoiTargetId').value;
      const scope = $('attachPoiScope') ? $('attachPoiScope').value : 'route';
      if (!poiId || !state.pendingAttachPhoto) {
        toast('Selecciona una foto nueva o pulsa «🗑 Quitar foto».');
        return;
      }
      if (scope === 'recording') {
        const poi = (state.record.pois || []).find((p) => p.id === poiId);
        if (poi) {
          poi.photo = state.pendingAttachPhoto.thumbDataUrl;
          poi.exif = state.pendingAttachPhoto.exif;
          rebuildRecordingPoiMarkers();
          renderRecordingPoisList();
          saveRecordingDraft();
        }
        $('poiAttachPhotoModal').classList.remove('open');
        state.pendingAttachPhoto = null;
        toast('Foto y metadatos EXIF guardados en el punto de la grabación.');
        return;
      }
      if (scope === 'execution') {
        const route = getActiveRoute();
        const exec = getActiveExecution(route);
        const poi = exec && Array.isArray(exec.pois) ? exec.pois.find((p) => p.id === poiId) : null;
        if (poi) {
          poi.photo = state.pendingAttachPhoto.thumbDataUrl;
          poi.exif = state.pendingAttachPhoto.exif;
          savePersistedState();
        }
        $('poiAttachPhotoModal').classList.remove('open');
        state.pendingAttachPhoto = null;
        toast('Foto y metadatos EXIF guardados en el punto del recorrido.');
        refreshActiveExecutionViews(route, exec);
        return;
      }
      if (state.editor && state.editor.active) {
        const poi = (state.editor.workingPois || []).find((p) => p.id === poiId);
        if (poi) {
          pushEditorUndo();
          poi.photo = state.pendingAttachPhoto.thumbDataUrl;
          poi.exif = state.pendingAttachPhoto.exif;
        }
        $('poiAttachPhotoModal').classList.remove('open');
        state.pendingAttachPhoto = null;
        toast('Foto y metadatos EXIF guardados en el punto de la copia.');
        refreshActiveRouteViews();
        return;
      }
      state.userPoiPhotos[poiId] = {
        photo: state.pendingAttachPhoto.thumbDataUrl,
        exif: state.pendingAttachPhoto.exif
      };
      savePersistedState();
      $('poiAttachPhotoModal').classList.remove('open');
      state.pendingAttachPhoto = null;
      toast('Foto y metadatos EXIF guardados en el punto.');
      refreshActiveRouteViews();
    });

    // POI Comment Modal & Lightbox Modal
    $('btnClosePoiCmtModal').addEventListener('click', () => $('poiCommentModal').classList.remove('open'));
    $('poiCommentForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const poiId = $('poiCmtTargetId').value;
      const author = $('poiCmtAuthor').value.trim();
      const text = $('poiCmtText').value.trim();
      if (!poiId || !author || !text) return;
      if (state.commentingPoiScope === 'execution') {
        const route = getActiveRoute();
        const exec = getActiveExecution(route);
        const poi = exec && Array.isArray(exec.pois) ? exec.pois.find((p) => p.id === poiId) : null;
        if (poi) {
          if (!Array.isArray(poi.comments)) poi.comments = [];
          poi.comments.push({ author, text, date: new Date().toLocaleDateString('es-ES') });
          savePersistedState();
        }
        state.commentingPoiScope = 'route';
        $('poiCommentModal').classList.remove('open');
        toast('Comentario añadido al punto del recorrido.');
        refreshActiveExecutionViews(route, exec);
        return;
      }
      if (state.editor && state.editor.active) {
        const poi = (state.editor.workingPois || []).find((p) => p.id === poiId);
        if (poi) {
          pushEditorUndo();
          if (!Array.isArray(poi.comments)) poi.comments = [];
          poi.comments.push({ author, text, date: new Date().toLocaleDateString('es-ES') });
        }
        $('poiCommentModal').classList.remove('open');
        toast('Comentario añadido al punto de la copia en edición.');
        refreshActiveRouteViews();
        return;
      }
      if (!state.userPoiComments[poiId]) state.userPoiComments[poiId] = [];
      state.userPoiComments[poiId].push({ author, text, date: new Date().toLocaleDateString('es-ES') });
      savePersistedState();
      $('poiCommentModal').classList.remove('open');
      toast('Comentario añadido al punto.');
      const updated = getActiveRoute();
      renderRouteDetail(updated);
      renderRouteOnMap(updated, false);
    });
    $('btnCloseLightbox').addEventListener('click', () => $('lightboxModal').classList.remove('open'));
    $('lightboxModal').addEventListener('click', (e) => {
      if (e.target === $('lightboxModal')) $('lightboxModal').classList.remove('open');
    });

    // On-Map Floating GPS Action Dock (Seguir · Grabar GPS · Pausar · Guardar · +Punto)
    if ($('mapGpsDock') && typeof L !== 'undefined' && L.DomEvent) {
      L.DomEvent.disableClickPropagation($('mapGpsDock'));
    }
    const toggleRecPause = () => {
      if (!state.record.active) return;
      state.record.paused = !state.record.paused;
      if (!state.record.isDemo) {
        if (state.record.paused) {
          stopRecordingSensors();
          toast('⏸ Grabación pausada (GPS desconectado).', 2200);
        } else {
          configureActiveRecordingCapture();
          toast('▶ Grabación reanudada.', 1800);
        }
      }
      updateRecordUI();
      renderLiveTelemetryDrawer();
    };
    if ($('btnMapFollowToggle')) {
      $('btnMapFollowToggle').addEventListener('click', () => {
        if (state.follow.active) stopFollow();
        else startRealGpsFollow();
      });
    }
    if ($('btnMapRecToggle')) {
      $('btnMapRecToggle').addEventListener('click', () => startRecording(false));
    }
    if ($('btnMapLocateGps')) {
      $('btnMapLocateGps').addEventListener('click', () => centerMapOnCurrentGps(false));
    }
    if ($('btnMapRecPause')) $('btnMapRecPause').addEventListener('click', toggleRecPause);
    if ($('btnMapRecSave')) $('btnMapRecSave').addEventListener('click', stopAndSaveRecording);
    if ($('btnMapQuickAddPoi')) {
      $('btnMapQuickAddPoi').addEventListener('click', () => {
        setMapPickMode('poi');
        if (window.innerWidth <= 920) closeSidebarPanel();
      });
    }

    // Rule-Based Library Advanced Filters
    if ($('btnToggleAdvFilters')) {
      $('btnToggleAdvFilters').addEventListener('click', () => {
        const panel = $('advFilterPanel');
        if (!panel) return;
        const open = panel.style.display === 'none';
        panel.style.display = open ? 'block' : 'none';
        if (open) syncAdvFilterInputs();
      });
    }
    if ($('advFilterField')) $('advFilterField').addEventListener('change', syncAdvFilterInputs);
    if ($('btnAddAdvFilter')) $('btnAddAdvFilter').addEventListener('click', addAdvFilterRule);
    if ($('advFilterValNum')) {
      $('advFilterValNum').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addAdvFilterRule();
        }
      });
    }
    if ($('btnClearAdvFilters')) {
      $('btnClearAdvFilters').addEventListener('click', () => {
        state.advFilters = [];
        state.searchQuery = '';
        if ($('routeSearch')) $('routeSearch').value = '';
        if ($('advFilterValNum')) $('advFilterValNum').value = '';
        if ($('advFilterValDate')) $('advFilterValDate').value = '';
        state.routeActivityFilter = 'all';
        if ($('routeActivityFilter')) $('routeActivityFilter').value = 'all';
        renderAdvFilterChips();
        renderRoutesList();
      });
    }

    // Sports Activities Tab (#panel-activities)
    document.querySelectorAll('[data-act-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activitiesUi.period = btn.dataset.actPeriod;
        renderActivitiesTab();
      });
    });
    document.querySelectorAll('[data-act-metric]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activitiesUi.metric = btn.dataset.actMetric;
        renderActivitiesTab();
      });
    });
    if ($('actFilterType')) {
      $('actFilterType').addEventListener('change', (e) => {
        state.activitiesUi.type = e.target.value;
        renderActivitiesTab();
      });
    }
    if ($('actFilterDur')) {
      $('actFilterDur').addEventListener('change', (e) => {
        state.activitiesUi.dur = e.target.value;
        renderActivitiesTab();
      });
    }
    if ($('actFilterHrOnly')) {
      $('actFilterHrOnly').addEventListener('change', (e) => {
        state.activitiesUi.hrOnly = Boolean(e.target.checked);
        renderActivitiesTab();
      });
    }
    if ($('actSortSelect')) {
      $('actSortSelect').addEventListener('change', (e) => {
        state.activitiesUi.sort = e.target.value || 'date_desc';
        renderActivitiesTab();
      });
    }
    const runActivitiesTextSearch = () => {
      const inp = $('actFilterSearch');
      state.activitiesUi.search = inp ? inp.value : '';
      renderActivitiesTab();
    };
    if ($('btnActSearchGo')) {
      $('btnActSearchGo').addEventListener('click', () => {
        runActivitiesTextSearch();
        if ($('actFilterSearch')) $('actFilterSearch').blur();
      });
    }
    if ($('actFilterSearch')) {
      $('actFilterSearch').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          runActivitiesTextSearch();
          e.target.blur();
        }
      });
      $('actFilterSearch').addEventListener('search', runActivitiesTextSearch);
      $('actFilterSearch').addEventListener('input', (e) => {
        if (e.target.value === '' && state.activitiesUi.search !== '') {
          state.activitiesUi.search = '';
          renderActivitiesTab();
        }
      });
    }
    if ($('btnClearSelectedActs')) {
      $('btnClearSelectedActs').addEventListener('click', () => {
        state.activitiesUi.selectedIds.clear();
        renderActivitiesTab();
      });
    }
    if ($('btnCompareSelectedActs')) {
      $('btnCompareSelectedActs').addEventListener('click', () => {
        const all = collectPerformedActivities();
        const chosen = all.filter((x) => state.activitiesUi.selectedIds.has(x.uid));
        openCrossActivityAnalyticsModal(chosen);
      });
    }
    if ($('btnExportActivitiesExcel')) {
      $('btnExportActivitiesExcel').addEventListener('click', () => exportActivitiesToExcel(false));
    }
    if ($('btnExportCompareExcel')) {
      $('btnExportCompareExcel').addEventListener('click', () => exportActivitiesToExcel(true));
    }

    // Biometric User Profile & Author Name inputs (Ajustes)
    ['userNameInput', 'userWeightInput', 'userAgeInput', 'userGenderSelect', 'userHeightInput', 'userRestHrInput'].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => updateUserProfileFromInputs(false));
      el.addEventListener('change', () => updateUserProfileFromInputs(true));
      el.addEventListener('blur', () => updateUserProfileFromInputs(true));
    });

    // Simulator & BLE controls (inside Ajustes -> GPS y BLE)
    if ($('btnStartSimFollow')) $('btnStartSimFollow').addEventListener('click', startSimulatedFollow);
    if ($('btnStopFollow')) $('btnStopFollow').addEventListener('click', stopFollow);
    if ($('btnSimToggle')) {
      $('btnSimToggle').addEventListener('click', () => {
        state.follow.simPaused = !state.follow.simPaused;
        updateFollowUI();
      });
    }
    if ($('simSpeedSelect')) {
      $('simSpeedSelect').addEventListener('change', (e) => {
        state.follow.simSpeed = Number(e.target.value) || 5;
        if (state.follow.active && state.follow.mode === 'sim') runSimLoop();
      });
    }
    if ($('simSlider')) {
      $('simSlider').addEventListener('input', (e) => {
        if (state.follow.active && state.follow.mode === 'sim') stepSimulation(Number(e.target.value));
      });
    }
    if ($('btnStartDemoRec')) $('btnStartDemoRec').addEventListener('click', () => startRecording(true));
    if ($('btnConnectBleHr')) $('btnConnectBleHr').addEventListener('click', toggleBleHeartRate);
    if ($('btnScanAllBle')) {
      $('btnScanAllBle').addEventListener('click', openBlePickerModal);
    }
    if ($('btnCloseBlePicker')) $('btnCloseBlePicker').addEventListener('click', closeBlePickerModal);
    if ($('btnBlePickerCancel')) $('btnBlePickerCancel').addEventListener('click', closeBlePickerModal);
    if ($('btnBlePickerScan')) $('btnBlePickerScan').addEventListener('click', scanNewBleDeviceForPicker);
    if ($('btnBlePickerChoose')) $('btnBlePickerChoose').addEventListener('click', confirmBlePickerChoice);
    if ($('btnBlePickerSerial')) {
      $('btnBlePickerSerial').addEventListener('click', async () => {
        const ok = await connectClassicSerialHeartRate();
        if (ok) closeBlePickerModal();
      });
    }
    if ($('blePickerModal')) {
      $('blePickerModal').addEventListener('click', (ev) => {
        if (ev.target === $('blePickerModal')) closeBlePickerModal();
      });
    }

    // Health Modal & Native Health Connect
    if ($('btnCloseHealthModal')) $('btnCloseHealthModal').addEventListener('click', closeHealthModal);
    if ($('btnSkipHealthModal')) $('btnSkipHealthModal').addEventListener('click', closeHealthModal);
    if ($('btnReadHealthConnect')) $('btnReadHealthConnect').addEventListener('click', handleReadHealthConnectInModal);
    const onGrantHealthPerms = async () => {
      const res = await requestNativeHealthConnectPermissions();
      if (res && res.granted) {
        toast('✓ Permisos de Google Health Connect concedidos (pulso, pasos, calorías).');
        initNativeAndroidUI();
      } else {
        toast('⚠ ' + ((res && res.error) || 'No se concedieron los permisos de Health Connect.'));
      }
    };
    if ($('btnGrantHealthConnect')) $('btnGrantHealthConnect').addEventListener('click', onGrantHealthPerms);
    if ($('btnSettingsHealthConnect')) $('btnSettingsHealthConnect').addEventListener('click', onGrantHealthPerms);
    if ($('btnSettingsOpenHealthApp')) {
      $('btnSettingsOpenHealthApp').addEventListener('click', () => {
        const bridge = getNativeBridge();
        if (bridge && bridge.openHealthConnectSettings) bridge.openHealthConnectSettings();
      });
    }
    if ($('healthFileInput')) {
      $('healthFileInput').addEventListener('change', (e) => {
        if (e.target.files[0]) handleHealthFileSelected(e.target.files[0]);
      });
    }
    if ($('healthManualForm')) $('healthManualForm').addEventListener('submit', saveHealthModal);
    if ($('healthModal')) {
      $('healthModal').addEventListener('click', (e) => {
        if (e.target === $('healthModal')) closeHealthModal();
      });
    }

    // Import GPX / KMZ / KML / TCX File Picker Button
    const dropzone = $('gpxDropzone');
    const fileInput = $('gpxFileInput');
    if (dropzone && fileInput) {
      dropzone.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', (e) => {
        if (e.target.files[0]) handleRouteFileImport(e.target.files[0]);
        fileInput.value = '';
      });
    }

    // Export KMZ, GPX, Share Link & JSON Backup
    $('btnExportCurrentKmz').addEventListener('click', () => downloadRouteKMZ(getActiveRoute()));
    $('btnExportCurrentGpx').addEventListener('click', () => downloadRouteGPX(getActiveRoute()));
    $('btnCopyShareUrl').addEventListener('click', copyShareLink);
    $('btnExportJson').addEventListener('click', exportJsonBackup);
    $('btnImportJson').addEventListener('click', () => $('jsonFileInput').click());
    $('btnRestoreOriginRoutes').addEventListener('click', restoreOriginCatalog);
    $('jsonFileInput').addEventListener('change', (e) => { if (e.target.files[0]) importJsonBackup(e.target.files[0]); e.target.value = ''; });

    // Interactive Route Creator / Editor toolbar & save modal
    if ($('btnEdAdd')) $('btnEdAdd').addEventListener('click', () => setEditorTool('add'));
    if ($('btnEdSlide')) $('btnEdSlide').addEventListener('click', () => setEditorTool('slide'));
    if ($('btnEdCutMode')) $('btnEdCutMode').addEventListener('click', () => setEditorTool('delete'));
    if ($('btnEdDeleteSpan')) $('btnEdDeleteSpan').addEventListener('click', executeDeleteSelectedSpan);
    if ($('btnEdSwapArc')) $('btnEdSwapArc').addEventListener('click', swapEditorCutArc);
    if ($('btnEdReverse')) $('btnEdReverse').addEventListener('click', reverseEditorRoute);
    if ($('btnEdUndo')) $('btnEdUndo').addEventListener('click', undoEditorAction);
    if ($('btnEdFinish')) $('btnEdFinish').addEventListener('click', openEditorFinishModal);
    if ($('btnEdCancel')) $('btnEdCancel').addEventListener('click', () => cancelRouteEditor(false));

    const closeEdChoiceModal = () => {
      if ($('editorStartChoiceModal')) $('editorStartChoiceModal').classList.remove('open');
      state.pendingEditChoiceRoute = null;
    };
    if ($('btnCloseEdChoiceModal')) $('btnCloseEdChoiceModal').addEventListener('click', closeEdChoiceModal);
    if ($('btnEdChoiceCancel')) $('btnEdChoiceCancel').addEventListener('click', closeEdChoiceModal);
    if ($('editorStartChoiceModal')) {
      $('editorStartChoiceModal').addEventListener('click', (e) => {
        if (e.target === $('editorStartChoiceModal')) closeEdChoiceModal();
      });
    }
    if ($('btnEdChoiceCopy')) {
      $('btnEdChoiceCopy').addEventListener('click', () => {
        const r = state.pendingEditChoiceRoute;
        closeEdChoiceModal();
        if (r) startRouteEditor('edit', r, { editChoice: 'copy' });
      });
    }
    if ($('btnEdChoiceOriginal')) {
      $('btnEdChoiceOriginal').addEventListener('click', () => {
        const r = state.pendingEditChoiceRoute;
        closeEdChoiceModal();
        if (r) startRouteEditor('edit', r, { editChoice: 'original' });
      });
    }

    const closeEdSaveModal = () => {
      if ($('editorSaveModal')) $('editorSaveModal').classList.remove('open');
    };
    if ($('btnCloseEditorSaveModal')) $('btnCloseEditorSaveModal').addEventListener('click', closeEdSaveModal);
    if ($('btnBackToEditor')) $('btnBackToEditor').addEventListener('click', closeEdSaveModal);
    if ($('editorSaveModal')) {
      $('editorSaveModal').addEventListener('click', (e) => {
        if (e.target === $('editorSaveModal')) closeEdSaveModal();
      });
    }
    if ($('edRadioCopy')) {
      $('edRadioCopy').addEventListener('change', () => {
        const inp = $('edSaveName');
        if (inp && $('edRadioCopy').checked && inp.dataset.copyDefault) {
          if (inp.value.trim() === (inp.dataset.origName || '').trim()) {
            inp.value = inp.dataset.copyDefault;
          }
        }
      });
    }
    if ($('edRadioReplace')) {
      $('edRadioReplace').addEventListener('change', () => {
        const inp = $('edSaveName');
        if (inp && $('edRadioReplace').checked && inp.dataset.origName) {
          if (inp.value.trim() === (inp.dataset.copyDefault || '').trim()) {
            inp.value = inp.dataset.origName;
          }
        }
      });
    }
    if ($('editorSaveForm')) $('editorSaveForm').addEventListener('submit', confirmEditorSave);

    // Ajustes: Color mode (solid/grade/speed/hr), default active route color & distance marker interval (meters)
    document.querySelectorAll('[data-settings-color-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.settingsColorMode || 'solid';
        state.mapSettings.routeColorMode = mode === 'grade' || mode === 'speed' || mode === 'hr' ? mode : 'solid';
        savePersistedState();
        syncMapSettingsUI();
        const active = getActiveRoute();
        if (active && !(state.editor && state.editor.active)) {
          renderRouteOnMap(active, false);
          if (state.activeExecutionId) {
            const exList = state.routeExecutionsByRoute[active.id] || [];
            const ex = exList.find((x) => x.id === state.activeExecutionId);
            if (ex) renderExecutionOnMap(ex, false);
          }
        }
      });
    });
    if ($('chkSettingsDistMarkers')) {
      $('chkSettingsDistMarkers').addEventListener('change', (e) => {
        state.mapSettings.showDistanceMarkers = Boolean(e.target.checked);
        savePersistedState();
        const active = getActiveRoute();
        if (active && !(state.editor && state.editor.active)) {
          renderRouteOnMap(active, false);
        }
      });
    }

    const applyDefaultRouteColor = (hex) => {
      if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return;
      state.mapSettings.defaultActiveRouteColor = hex;
      savePersistedState();
      syncMapSettingsUI();
      const active = getActiveRoute();
      if (active && !(state.editor && state.editor.active)) {
        renderRouteOnMap(active, false);
        renderRouteDetail(active);
      }
      toast(`Color por defecto de ruta activa guardado (${hex}).`, 2000);
    };
    document.querySelectorAll('[data-default-color]').forEach((btn) => {
      btn.addEventListener('click', () => applyDefaultRouteColor(btn.dataset.defaultColor));
    });
    if ($('settingsDefaultRouteColor')) {
      $('settingsDefaultRouteColor').addEventListener('change', (e) => applyDefaultRouteColor(e.target.value));
    }

    const applyDistMarkerInterval = (metersVal) => {
      const m = Math.max(50, Math.min(50000, Math.round(Number(metersVal) || 1000)));
      state.mapSettings.distanceMarkerMeters = m;
      savePersistedState();
      syncMapSettingsUI();
      const active = getActiveRoute();
      if (active && !(state.editor && state.editor.active)) {
        renderRouteOnMap(active, false);
        renderRouteDetail(active);
      }
    };
    if ($('settingsDistMarkerMeters')) {
      $('settingsDistMarkerMeters').addEventListener('change', (e) => applyDistMarkerInterval(e.target.value));
    }
    document.querySelectorAll('[data-dist-preset]').forEach((btn) => {
      btn.addEventListener('click', () => applyDistMarkerInterval(btn.dataset.distPreset));
    });
    if ($('chkSettingsDirArrows')) {
      $('chkSettingsDirArrows').addEventListener('change', (e) => {
        state.mapSettings.showDirectionArrows = Boolean(e.target.checked);
        savePersistedState();
        const active = getActiveRoute();
        if (active && !(state.editor && state.editor.active)) {
          renderRouteOnMap(active, false);
          if (state.activeExecutionId) {
            const exList = state.routeExecutionsByRoute[active.id] || [];
            const ex = exList.find((x) => x.id === state.activeExecutionId);
            if (ex) renderExecutionOnMap(ex, false);
          }
        }
      });
    }
    if ($('chkSettingsGhostTwin')) {
      $('chkSettingsGhostTwin').addEventListener('change', (e) => {
        state.mapSettings.showGhostTwin = Boolean(e.target.checked);
        savePersistedState();
        syncMapSettingsUI();
        updateGhostTwinLive();
        renderLiveTelemetryDrawer();
      });
    }

    // Bottom chart up/down execution switcher (▲ / ▼) & multi-session Analytics trigger (📊)
    if ($('btnExecPrev')) $('btnExecPrev').addEventListener('click', () => cycleRouteExecution(-1));
    if ($('btnExecNext')) $('btnExecNext').addEventListener('click', () => cycleRouteExecution(1));
    if ($('btnExecAnalysis')) {
      $('btnExecAnalysis').addEventListener('click', () => openRouteAnalyticsModal(state.activeRouteId));
    }

    // 4-Tab Sports Performance Analytics Dashboard Modal (#routeAnalyticsModal)
    const closeAnalyticsModal = () => {
      if ($('routeAnalyticsModal')) $('routeAnalyticsModal').classList.remove('open');
    };
    if ($('btnCloseAnalyticsModal')) $('btnCloseAnalyticsModal').addEventListener('click', closeAnalyticsModal);
    if ($('btnCloseAnalyticsFooter')) $('btnCloseAnalyticsFooter').addEventListener('click', closeAnalyticsModal);
    if ($('btnExportAnalyticsExcel')) $('btnExportAnalyticsExcel').addEventListener('click', exportAnalyticsModalToExcel);
    if ($('routeAnalyticsModal')) {
      $('routeAnalyticsModal').addEventListener('click', (e) => {
        if (e.target === $('routeAnalyticsModal')) closeAnalyticsModal();
      });
    }
    document.querySelectorAll('[data-analytics-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchAnalyticsTab(btn.dataset.analyticsTab));
    });
    if ($('analyticsSegSelect')) {
      $('analyticsSegSelect').addEventListener('change', (e) => {
        analyticsState.segMeters = Number(e.target.value) || 500;
        recomputeAnalyticsSessions();
        renderAnalyticsActiveTab();
      });
    }
    if ($('anSelectSessA')) {
      $('anSelectSessA').addEventListener('change', (e) => {
        analyticsState.sessAId = e.target.value;
        renderAnalyticsGeoTab();
      });
    }
    if ($('anSelectSessB')) {
      $('anSelectSessB').addEventListener('change', (e) => {
        analyticsState.sessBId = e.target.value;
        renderAnalyticsGeoTab();
      });
    }
    if ($('anGeoModeSpeed')) {
      $('anGeoModeSpeed').addEventListener('click', () => {
        analyticsState.geoMetric = 'speed';
        renderAnalyticsGeoTab();
      });
    }
    if ($('anGeoModeHr')) {
      $('anGeoModeHr').addEventListener('click', () => {
        analyticsState.geoMetric = 'hr';
        renderAnalyticsGeoTab();
      });
    }
    if ($('btnAnShowOnMainMap')) {
      $('btnAnShowOnMainMap').addEventListener('click', () => drawSpatialDeltaOnMainMap());
    }

    // Full Route / Execution Statistics Panel Modal (#routeStatsModal)
    const closeStatsModal = () => {
      if ($('routeStatsModal')) $('routeStatsModal').classList.remove('open');
    };
    if ($('btnCloseRouteStatsModal')) $('btnCloseRouteStatsModal').addEventListener('click', closeStatsModal);
    if ($('btnStatsCloseFooter')) $('btnStatsCloseFooter').addEventListener('click', closeStatsModal);
    if ($('routeStatsModal')) {
      $('routeStatsModal').addEventListener('click', (e) => {
        if (e.target === $('routeStatsModal')) closeStatsModal();
      });
    }
    if ($('btnStatsOpenDetail')) {
      $('btnStatsOpenDetail').addEventListener('click', () => {
        closeStatsModal();
        if (statsModalRouteId && statsModalRouteId !== state.activeRouteId) {
          selectRoute(statsModalRouteId, true);
        }
        switchTab('detail');
      });
    }
    if ($('routeStatsSourceSelect')) {
      $('routeStatsSourceSelect').addEventListener('change', (e) => {
        if (!statsModalRouteId) return;
        renderRouteStatsModal(statsModalRouteId, e.target.value || null);
      });
    }

    // Ajustes: GPS Solid Arrow & 1/4 Heading Line (movement-based, no magnetic compass)
    if ($('chkSettingsGpsArrow')) {
      $('chkSettingsGpsArrow').addEventListener('change', (e) => {
        state.mapSettings.gpsArrowCursor = Boolean(e.target.checked);
        savePersistedState();
        if (userGpsMarker) {
          userGpsMarker.setIcon(createGpsUserIcon(getMovementHeadingDeg()));
          updateCompassHeadingLine();
        }
      });
    }
    if ($('chkSettingsHeadingLine')) {
      $('chkSettingsHeadingLine').addEventListener('change', (e) => {
        state.mapSettings.showHeadingLine = Boolean(e.target.checked);
        savePersistedState();
        updateCompassHeadingLine();
      });
    }

    // Ajustes: Photo Gallery DB directory picker, date range, incremental & clear
    if ($('settingsGalleryDirInput')) {
      $('settingsGalleryDirInput').addEventListener('click', handlePickGalleryDirectory);
    }
    if ($('btnPickGalleryDir')) {
      $('btnPickGalleryDir').addEventListener('click', handlePickGalleryDirectory);
    }
    if ($('galleryAndroidFolderSelect')) {
      $('galleryAndroidFolderSelect').addEventListener('change', (e) => {
        const val = String(e.target.value || '').trim();
        state.mapSettings.galleryDir = val;
        if ($('settingsGalleryDirInput')) $('settingsGalleryDirInput').value = val;
        savePersistedState();
      });
    }
    if ($('galleryDateFrom')) {
      $('galleryDateFrom').addEventListener('change', (e) => {
        state.mapSettings.galleryDateFrom = String(e.target.value || '');
        savePersistedState();
      });
    }
    if ($('galleryDateTo')) {
      $('galleryDateTo').addEventListener('change', (e) => {
        state.mapSettings.galleryDateTo = String(e.target.value || '');
        savePersistedState();
      });
    }
    if ($('chkGalleryIncremental')) {
      $('chkGalleryIncremental').addEventListener('change', (e) => {
        state.mapSettings.galleryIncremental = Boolean(e.target.checked);
        savePersistedState();
      });
    }
    if ($('btnIndexPhotoGallery')) {
      $('btnIndexPhotoGallery').addEventListener('click', handleIndexPhotoGalleryClick);
    }
    if ($('galleryFolderInput')) {
      $('galleryFolderInput').addEventListener('change', async (e) => {
        const files = e.target.files;
        if (files && files.length > 0) {
          const firstRel = files[0].webkitRelativePath || '';
          const dirName = firstRel.includes('/') ? firstRel.split('/')[0] : 'Carpeta seleccionada';
          state.mapSettings.galleryDir = dirName;
          if ($('settingsGalleryDirInput')) $('settingsGalleryDirInput').value = dirName;
          savePersistedState();
          await indexWebPhotoGalleryFiles(files);
        }
        e.target.value = '';
      });
    }
    if ($('galleryFilesInput')) {
      $('galleryFilesInput').addEventListener('change', async (e) => {
        const files = e.target.files;
        if (files && files.length > 0) {
          state.mapSettings.galleryDir = `Galería (${files.length} fotos)`;
          if ($('settingsGalleryDirInput')) $('settingsGalleryDirInput').value = state.mapSettings.galleryDir;
          savePersistedState();
          await indexWebPhotoGalleryFiles(files);
        }
        e.target.value = '';
      });
    }
    if ($('btnClearPhotoGallery')) {
      $('btnClearPhotoGallery').addEventListener('click', async () => {
        if (!window.PhotoGalleryEngine) return;
        if (!confirm('¿Vaciar la base de datos local de miniaturas de galería?')) return;
        await window.PhotoGalleryEngine.clearAllPhotos();
        state.photoGalleryCache = [];
        state.mapSettings.galleryLastIndexedMs = 0;
        savePersistedState();
        if (photoGalleryLayerGroup) photoGalleryLayerGroup.clearLayers();
        refreshPhotoGalleryDbCount();
        toast('🗑 Base de datos de galería vaciada.');
      });
    }
    if ($('btnTogglePhotoGalleryMap')) {
      $('btnTogglePhotoGalleryMap').addEventListener('click', togglePhotoGalleryOnMap);
    }

    // Workspace tabs & buttons visibility checkboxes in Ajustes
    [
      ['chkVisRoutes', 'showRoutesTab'],
      ['chkVisPoi', 'showPoiTab'],
      ['chkVisActivities', 'showActivitiesTab'],
      ['chkVisGis', 'showGisTab'],
      ['chkVisChronology', 'showChronologyTab'],
      ['chkVisGallery', 'showGalleryBtn']
    ].forEach(([elId, key]) => {
      const chk = $(elId);
      if (!chk) return;
      chk.addEventListener('change', () => {
        state.mapSettings[key] = Boolean(chk.checked);
        savePersistedState();
        applyWorkspaceVisibility();
      });
    });

    // POI Tab Place Search (center map before searching POIs)
    const runPoiPlaceSearch = async () => {
      const q = $('poiPlaceSearchInput') ? $('poiPlaceSearchInput').value.trim() : '';
      const resBox = $('poiPlaceResults');
      if (!q || !window.GeoServices) return;
      if (resBox) {
        resBox.style.display = 'block';
        resBox.innerHTML = `<div style="font-size:11px;color:var(--ink-muted)">⏳ Buscando «${escapeHtml(q)}»...</div>`;
      }
      try {
        const c = map ? map.getCenter() : { lat: 36.7782, lng: -6.3543 };
        const hits = await window.GeoServices.searchPlace(q, c.lat, c.lng);
        if (!hits || hits.length === 0) {
          if (resBox) resBox.innerHTML = `<div style="font-size:11px;color:var(--accent-danger)">Sin resultados para «${escapeHtml(q)}».</div>`;
          return;
        }
        const first = hits[0];
        state.lastSelectedMapPoint = { lat: first.lat, lon: first.lon, name: first.name };
        if (map) map.flyTo([first.lat, first.lon], Math.max(map.getZoom(), 15), { duration: 0.5 });
        updateTourStartIndicator();
        if (resBox) {
          resBox.innerHTML = hits
            .slice(0, 4)
            .map(
              (h, idx) =>
                `<button type="button" class="btn btn-ghost btn-sm btn-block" data-poi-place-idx="${idx}" style="justify-content:flex-start;text-align:left;font-size:11px;padding:3px 6px;margin-bottom:2px">📍 ${escapeHtml(h.name)}${h.subtitle ? ` <span style="color:var(--ink-muted)">(${escapeHtml(h.subtitle.slice(0, 32))})</span>` : ''}</button>`
            )
            .join('');
          resBox.querySelectorAll('[data-poi-place-idx]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const h = hits[Number(btn.dataset.poiPlaceIdx)];
              if (!h) return;
              state.lastSelectedMapPoint = { lat: h.lat, lon: h.lon, name: h.name };
              if (map) map.flyTo([h.lat, h.lon], Math.max(map.getZoom(), 15), { duration: 0.45 });
              updateTourStartIndicator();
              resBox.style.display = 'none';
              renderPoisTab();
            });
          });
        }
      } catch (err) {
        if (resBox) resBox.innerHTML = `<div style="font-size:11px;color:var(--accent-danger)">Error: ${escapeHtml(err.message)}</div>`;
      }
    };
    if ($('btnPoiPlaceSearch')) $('btnPoiPlaceSearch').addEventListener('click', runPoiPlaceSearch);
    if ($('poiPlaceSearchInput')) {
      $('poiPlaceSearchInput').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          runPoiPlaceSearch();
        }
      });
    }

    // POI Tab Controls
    const syncCategoryFilterForSource = () => {
      const cats = (window.SanlucarLibrary && window.SanlucarLibrary.POI_CATEGORIES) || {};
      const isPublic = state.poiUi.source === 'public';
      document.querySelectorAll('#poiCategoryCheckboxes .poi-cat-chk').forEach((chk) => {
        const meta = cats[chk.value];
        const disabled = Boolean(isPublic && meta && meta.publicSupported === false);
        chk.disabled = disabled;
        if (chk.parentElement) chk.parentElement.style.opacity = disabled ? '0.45' : '1';
      });
    };
    const runPoiSearch = () => {
      state.poiUi.search = $('poiSearchInput') ? $('poiSearchInput').value.trim() : '';
      renderPoisTab();
    };
    if ($('btnPoiSearchGo')) $('btnPoiSearchGo').addEventListener('click', runPoiSearch);
    if ($('poiSearchInput')) {
      $('poiSearchInput').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          runPoiSearch();
        }
      });
    }
    if ($('poiSourceFilter')) {
      $('poiSourceFilter').addEventListener('change', (e) => {
        state.poiUi.source = e.target.value || 'all';
        syncCategoryFilterForSource();
        renderPoisTab();
      });
    }
    document.querySelectorAll('#poiCategoryCheckboxes .poi-cat-chk').forEach((chk) => {
      chk.addEventListener('change', () => {
        renderPoisTab();
      });
    });
    if ($('poiSortBy')) {
      $('poiSortBy').addEventListener('change', (e) => {
        state.poiUi.sort = e.target.value || 'distance';
        renderPoisTab();
      });
    }
    if ($('btnPoiClearRoutePlan')) {
      $('btnPoiClearRoutePlan').addEventListener('click', () => {
        if (state.routePlanPoiUids) state.routePlanPoiUids.clear();
        (state.tourCandidates || []).forEach((c) => { c.selected = false; });
        renderTourCandidateMarkers(false);
        updateTourSummaryAndButtons();
        renderPoisTab();
        toast('Desmarcados todos los puntos para generar ruta.');
      });
    }
    if ($('chkPoiSelectAll')) {
      $('chkPoiSelectAll').addEventListener('change', (e) => {
        const checked = Boolean(e.target.checked);
        if (!state.selectedMapPoiUids) state.selectedMapPoiUids = new Set();
        state.poiScreenFilterActive = false;
        state.poiUi.allSelected = checked;
        if (!checked) {
          state.poiUi.showAllOnMap = false;
          state.selectedMapPoiUids.clear();
        } else {
          const items = getFilteredUnifiedPois();
          items.forEach((it) => state.selectedMapPoiUids.add(it.uid));
        }
        renderTourCandidateMarkers(false);
        renderPoisTab();
        {
          const actR = getActiveRoute();
          if (actR && !(state.editor && state.editor.active)) renderRouteOnMap(actR, false);
        }
        updateMapSelectionBar();
      });
    }
    if ($('btnPoiSelScreen')) {
      $('btnPoiSelScreen').addEventListener('click', () => {
        const checked = getCheckedUnifiedPoiItems();
        if (checked.length === 0) return toast('Marca al menos un elemento en la lista.');
        state.poisScreenVisible = true;
        syncPoisVisibilityBtn();
        state.poiScreenFilterActive = true;
        state.poiUi.allSelected = false;
        state.poiUi.showAllOnMap = false;
        state.selectedMapPoiUids = new Set(checked.map((it) => it.uid));
        if (state.photoGalleryVisible) {
          state.photoGalleryVisible = false;
          if (photoGalleryLayerGroup) photoGalleryLayerGroup.clearLayers();
          if ($('btnTogglePhotoGalleryMap')) $('btnTogglePhotoGalleryMap').classList.remove('is-active');
          if ($('btnPoiToggleGallery')) {
            $('btnPoiToggleGallery').classList.remove('btn-primary');
            $('btnPoiToggleGallery').classList.add('btn-secondary');
          }
        }
        renderUnifiedPoisOnMap(lastFilteredUnifiedPois);
        renderTourCandidateMarkers(false);
        {
          const actR = getActiveRoute();
          if (actR && !(state.editor && state.editor.active)) renderRouteOnMap(actR, false);
        }
        renderPoisTab();
        updateMapSelectionBar();
        if (map) {
          const pts = checked.filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon)).map((x) => [x.lat, x.lon]);
          if (pts.length >= 2) map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 16 });
          else if (pts.length === 1) map.flyTo(pts[0], Math.max(map.getZoom(), 16), { duration: 0.4 });
        }
        if (window.innerWidth <= 920) closeSidebarPanel();
        toast(`🖥 Mostrando solo ${checked.length} punto(s) seleccionado(s) en pantalla.`);
      });
    }
    if ($('btnPoiSelAddLib')) {
      $('btnPoiSelAddLib').addEventListener('click', () => {
        const checked = getCheckedUnifiedPoiItems();
        if (checked.length === 0) return toast('Marca al menos un elemento para añadir a Biblioteca.');
        const existingIds = new Set((state.libraryPois || []).map((x) => x.id));
        let added = 0;
        const promotedMap = new Map();
        checked.forEach((it) => {
          if (it.source === 'library') return;
          const beforeLen = (state.libraryPois || []).length;
          const lp = ensureUnifiedItemInLibrary(it);
          if (lp && !existingIds.has(lp.id) && (state.libraryPois || []).length > beforeLen) {
            added++;
            existingIds.add(lp.id);
          }
          if (lp && state.selectedMapPoiUids) {
            state.selectedMapPoiUids.add(`lib:${lp.id}`);
          }
          if (lp && it.source === 'public' && Number.isFinite(it.pubIdx)) {
            promotedMap.set(it.pubIdx, `lib:${lp.id}`);
          }
        });
        if (promotedMap.size > 0 && Array.isArray(state.tourCandidates)) {
          const oldCands = state.tourCandidates;
          const nextCands = [];
          const nextSel = new Set(Array.from(state.selectedMapPoiUids || []).filter((u) => !u.startsWith('pub:')));
          const nextPlan = new Set(Array.from(state.routePlanPoiUids || []).filter((u) => !u.startsWith('pub:')));
          oldCands.forEach((c, oldIdx) => {
            if (promotedMap.has(oldIdx)) {
              const libUid = promotedMap.get(oldIdx);
              if (state.routePlanPoiUids && state.routePlanPoiUids.has(`pub:${oldIdx}`)) nextPlan.add(libUid);
            } else {
              const newIdx = nextCands.length;
              nextCands.push(c);
              if (state.selectedMapPoiUids && state.selectedMapPoiUids.has(`pub:${oldIdx}`)) nextSel.add(`pub:${newIdx}`);
              if (state.routePlanPoiUids && state.routePlanPoiUids.has(`pub:${oldIdx}`)) nextPlan.add(`pub:${newIdx}`);
            }
          });
          state.tourCandidates = nextCands;
          if (state.selectedMapPoiUids) state.selectedMapPoiUids = nextSel;
          if (state.routePlanPoiUids) state.routePlanPoiUids = nextPlan;
          renderTourCandidates();
          renderTourCandidateMarkers(false);
        }
        savePersistedState();
        renderPoisTab();
        updateMapSelectionBar();
        toast(added > 0 ? `⭐ ${added} elemento(s) añadido(s) a Biblioteca POI.` : '✓ Los elementos seleccionados ya estaban en Biblioteca POI.');
      });
    }
    if ($('btnPoiSelReplaceRoute')) {
      $('btnPoiSelReplaceRoute').addEventListener('click', () => applySelectedPoisToRoute('replace'));
    }
    if ($('btnPoiSelAppendRoute')) {
      $('btnPoiSelAppendRoute').addEventListener('click', () => applySelectedPoisToRoute('append'));
    }
    if ($('btnPoiSelDelete')) {
      $('btnPoiSelDelete').addEventListener('click', () => openBulkDeletePoisModal('selected'));
    }
    if ($('chkPoiOnlyVisibleMap')) {
      $('chkPoiOnlyVisibleMap').addEventListener('change', (e) => {
        state.poiUi.onlyVisible = Boolean(e.target.checked);
        renderPoisTab();
      });
    }
    if ($('btnPoiAddPhotos') && $('poiAddPhotosInput')) {
      $('btnPoiAddPhotos').addEventListener('click', () => $('poiAddPhotosInput').click());
      $('poiAddPhotosInput').addEventListener('change', async (e) => {
        const files = e.target.files;
        if (files && files.length > 0) await handlePoiAddPhotos(files);
        e.target.value = '';
      });
    }
    if ($('btnPoiShowAllOnMap')) {
      $('btnPoiShowAllOnMap').addEventListener('click', () => {
        state.poiUi.showAllOnMap = !state.poiUi.showAllOnMap;
        $('btnPoiShowAllOnMap').classList.toggle('btn-primary', state.poiUi.showAllOnMap);
        $('btnPoiShowAllOnMap').classList.toggle('btn-secondary', !state.poiUi.showAllOnMap);
        if (state.poiUi.showAllOnMap) {
          renderUnifiedPoisOnMap();
          if (window.innerWidth <= 920) closeSidebarPanel();
        } else if (unifiedPoiLayerGroup) {
          unifiedPoiLayerGroup.clearLayers();
        }
      });
    }
    if ($('btnPoiToggleGallery')) {
      $('btnPoiToggleGallery').addEventListener('click', togglePhotoGalleryOnMap);
    }
    if ($('btnPoiOpenMerge')) {
      $('btnPoiOpenMerge').addEventListener('click', () => openMergePoisModal(null));
    }
    if ($('btnPoiBulkDeleteFiltered')) {
      $('btnPoiBulkDeleteFiltered').addEventListener('click', () => openBulkDeletePoisModal('filtered'));
    }
    if ($('poiDateField')) {
      $('poiDateField').addEventListener('change', (e) => {
        state.poiUi.dateField = e.target.value === 'updatedAt' ? 'updatedAt' : 'createdAt';
        renderPoisTab();
      });
    }
    if ($('poiDateFrom')) {
      $('poiDateFrom').addEventListener('change', (e) => {
        state.poiUi.dateFrom = e.target.value || '';
        renderPoisTab();
      });
    }
    if ($('poiDateTo')) {
      $('poiDateTo').addEventListener('change', (e) => {
        state.poiUi.dateTo = e.target.value || '';
        renderPoisTab();
      });
    }
    if ($('btnPoiClearDates')) {
      $('btnPoiClearDates').addEventListener('click', () => {
        state.poiUi.dateFrom = '';
        state.poiUi.dateTo = '';
        if ($('poiDateFrom')) $('poiDateFrom').value = '';
        if ($('poiDateTo')) $('poiDateTo').value = '';
        renderPoisTab();
      });
    }
    if ($('btnCloseMergePoisModal')) $('btnCloseMergePoisModal').addEventListener('click', closeMergePoisModal);
    if ($('btnCancelMergePois')) $('btnCancelMergePois').addEventListener('click', closeMergePoisModal);
    if ($('mergePoisModal')) {
      $('mergePoisModal').addEventListener('click', (e) => {
        if (e.target === $('mergePoisModal')) closeMergePoisModal();
      });
    }
    if ($('mergeAnchorPoiSelect')) $('mergeAnchorPoiSelect').addEventListener('change', refreshMergeCandidatesList);
    if ($('mergeRadiusInput')) $('mergeRadiusInput').addEventListener('input', refreshMergeCandidatesList);
    if ($('btnConfirmMergePois')) $('btnConfirmMergePois').addEventListener('click', confirmMergePois);
  }

  function removeRoutePoiEntrySilent(rid, pid) {
    if (!rid || !pid) return false;
    let removedFromUser = false;
    if (state.userPoisByRoute && Array.isArray(state.userPoisByRoute[rid])) {
      const before = state.userPoisByRoute[rid].length;
      state.userPoisByRoute[rid] = state.userPoisByRoute[rid].filter((p) => p && p.id !== pid);
      if (state.userPoisByRoute[rid].length < before) removedFromUser = true;
    }
    const rawUserRoute = (state.userRoutes || []).find((r) => r.id === rid);
    if (rawUserRoute && Array.isArray(rawUserRoute.pois)) {
      const before = rawUserRoute.pois.length;
      rawUserRoute.pois = rawUserRoute.pois.filter((p) => p && p.id !== pid);
      if (rawUserRoute.pois.length < before) removedFromUser = true;
    }
    if (!removedFromUser) {
      const delSet = new Set(state.deletedPoiIds || []);
      delSet.add(pid);
      state.deletedPoiIds = Array.from(delSet);
    }
    if (state.selectedMapPoiUids) state.selectedMapPoiUids.delete(`route:${rid}:${pid}`);
    if (state.routePlanPoiUids) state.routePlanPoiUids.delete(`route:${rid}:${pid}`);
    delete state.userPoiEdits[pid];
    delete state.userPoiPhotos[pid];
    delete state.userPoiComments[pid];
    markRouteModified(rid);
    return true;
  }

  function deleteSinglePoiSilent(item) {
    if (!item) return false;
    if (item.source === 'library') {
      const id = item.id;
      const itemNorm = normText(item.name || '');
      const allRoutes = getAllRoutes();
      allRoutes.forEach((r) => {
        (r.pois || []).forEach((p) => {
          if (!p) return;
          const edit = state.userPoiEdits[p.id];
          const isRouteCustom = Boolean(p.isRouteCustom || (edit && edit.isRouteCustom));
          const effLibId = (edit && edit.libraryPoiId !== undefined) ? edit.libraryPoiId : p.libraryPoiId;
          const matchesLib = effLibId === id || (
            !isRouteCustom &&
            itemNorm &&
            normText(p.name || '') === itemNorm &&
            Math.abs(item.lat - p.lat) <= 0.0007 &&
            Math.abs(item.lon - p.lon) <= 0.0008 &&
            window.GPXEngine.haversineMeters(item.lat, item.lon, p.lat, p.lon) <= 50
          );
          if (matchesLib) removeRoutePoiEntrySilent(r.id, p.id);
        });
      });
      state.libraryPois = (state.libraryPois || []).filter((x) => x.id !== id);
      if (state.selectedMapPoiUids) state.selectedMapPoiUids.delete(`lib:${id}`);
      if (state.routePlanPoiUids) state.routePlanPoiUids.delete(`lib:${id}`);
      delete state.userPoiComments[id];
      delete state.userPoiPhotos[id];
      delete state.userPoiEdits[id];
      return true;
    }
    if (item.source === 'routes' && item.routeId && item.id) {
      const targetRouteIds = new Set([item.routeId]);
      (item.linkedRoutes || []).forEach((lr) => {
        if (lr && lr.id) targetRouteIds.add(lr.id);
      });
      const itemNorm = normText(item.name || '');
      const allRoutes = getAllRoutes();
      let anyRemoved = false;
      allRoutes.forEach((r) => {
        if (!targetRouteIds.has(r.id)) return;
        (r.pois || []).forEach((p) => {
          if (!p) return;
          const edit = state.userPoiEdits[p.id];
          const isRouteCustom = Boolean(p.isRouteCustom || (edit && edit.isRouteCustom));
          const effLibId = (edit && edit.libraryPoiId !== undefined) ? edit.libraryPoiId : p.libraryPoiId;
          const matchesPoi =
            p.id === item.id ||
            (item.libraryPoiId && effLibId === item.libraryPoiId) ||
            (!item.isRouteCustom && !isRouteCustom && itemNorm &&
              normText(p.name || '') === itemNorm &&
              Math.abs(item.lat - p.lat) <= 0.0008 &&
              Math.abs(item.lon - p.lon) <= 0.0009 &&
              window.GPXEngine.haversineMeters(item.lat, item.lon, p.lat, p.lon) <= 60);
          if (matchesPoi) {
            if (removeRoutePoiEntrySilent(r.id, p.id)) anyRemoved = true;
          }
        });
      });
      if (!anyRemoved) {
        removeRoutePoiEntrySilent(item.routeId, item.id);
      }
      if (state.selectedMapPoiUids) state.selectedMapPoiUids.delete(item.uid);
      if (state.routePlanPoiUids) state.routePlanPoiUids.delete(item.uid);

      if (item.libraryPoiId) {
        const libId = item.libraryPoiId;
        const lp = (state.libraryPois || []).find((x) => x.id === libId);
        if (lp) {
          lp.linkedRouteIds = (lp.linkedRouteIds || []).filter((rid) => !targetRouteIds.has(rid));
          const stillUsedInOtherRoute = getAllRoutes().some((r) =>
            (r.pois || []).some((p) => {
              const edit = state.userPoiEdits[p.id];
              const effLibId = (edit && edit.libraryPoiId !== undefined) ? edit.libraryPoiId : p.libraryPoiId;
              return effLibId === libId;
            })
          );
          if (lp.linkedRouteIds.length === 0 && !stillUsedInOtherRoute) {
            state.libraryPois = (state.libraryPois || []).filter((x) => x.id !== libId);
            if (state.selectedMapPoiUids) state.selectedMapPoiUids.delete(`lib:${libId}`);
            if (state.routePlanPoiUids) state.routePlanPoiUids.delete(`lib:${libId}`);
            delete state.userPoiComments[libId];
            delete state.userPoiPhotos[libId];
            delete state.userPoiEdits[libId];
          }
        }
      }
      return true;
    }
    if (item.source === 'public') {
      if (Array.isArray(state.tourCandidates)) {
        const before = state.tourCandidates.length;
        state.tourCandidates = state.tourCandidates.filter((c) => c !== item.raw);
        if (state.selectedMapPoiUids) state.selectedMapPoiUids.delete(item.uid);
        if (state.routePlanPoiUids) state.routePlanPoiUids.delete(item.uid);
        return state.tourCandidates.length < before;
      }
      return false;
    }
    if (item.source === 'photos' && item.id) {
      const lp = (state.libraryPois || []).find((x) => x && x.sourcePhotoId === item.id);
      if (lp) {
        return deleteSinglePoiSilent({ ...item, source: 'library', id: lp.id, name: lp.name || item.name, lat: lp.lat, lon: lp.lon });
      }
      return false;
    }
    return false;
  }

  function openBulkDeletePoisModal(scope = 'filtered') {
    const isSelectedScope = scope === 'selected';
    const sourceList = isSelectedScope
      ? getCheckedUnifiedPoiItems()
      : getFilteredUnifiedPois({ ignoreRadius: false });
    const deletable = sourceList.filter((it) => {
      if (it.source === 'library' || it.source === 'routes') return true;
      if (isSelectedScope && it.source === 'public') return true;
      if (it.source === 'photos' && (state.libraryPois || []).some((x) => x && x.sourcePhotoId === it.id)) return true;
      return false;
    });
    if (deletable.length === 0) {
      if (isSelectedScope && sourceList.length > 0 && sourceList.every((it) => it.source === 'photos')) {
        toast('Las fotos indexadas de la galería sin guardar como POI no se eliminan desde aquí.');
      } else {
        toast(isSelectedScope
          ? 'No hay POIs seleccionados (de Biblioteca, rutas o públicos) para borrar.'
          : 'No hay POIs de Biblioteca ni de rutas que cumplan el filtro actual para borrar.');
      }
      return;
    }
    const libCount = deletable.filter((x) => x.source === 'library').length;
    const routeCount = deletable.filter((x) => x.source === 'routes').length;
    const pubCount = deletable.filter((x) => x.source === 'public').length;

    let overlay = document.getElementById('bulkDeletePoisModal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'bulkDeletePoisModal';
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '9700';
      document.body.appendChild(overlay);
    }

    const previewHtml = deletable.slice(0, 8)
      .map((p) => {
        const icon = p.source === 'library' ? '⭐' : p.source === 'public' ? '🏛' : '🗺';
        const rCount = (p.linkedRoutes && p.linkedRoutes.length) || 0;
        const rLabel = rCount > 0 ? ` · ${rCount} ruta(s)` : '';
        return `<div style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${icon} ${escapeHtml(p.name)}${rLabel}</div>`;
      })
      .join('') + (deletable.length > 8 ? `<div style="font-size:10.5px;color:var(--ink-muted)">… y ${deletable.length - 8} más</div>` : '');

    const breakdownParts = [`${libCount} de Biblioteca`, `${routeCount} de rutas`];
    if (pubCount > 0) breakdownParts.push(`${pubCount} públicos`);

    overlay.innerHTML = `<div class="modal" style="max-width:420px;max-height:86vh;overflow-y:auto;padding:14px">
      <div class="modal-head" style="margin-bottom:6px">
        <h3 class="modal-title" style="font-size:14px;color:var(--accent-danger)">🗑 ${isSelectedScope ? 'Borrar POIs seleccionados' : 'Borrado masivo de POIs'}</h3>
        <button type="button" class="btn btn-ghost btn-sm" id="bulkDelPoiCloseX">✕</button>
      </div>
      <div style="font-size:12px;color:var(--ink-primary);margin-bottom:6px">
        Se van a borrar <strong>${deletable.length} POI(s)</strong> ${isSelectedScope ? 'seleccionados' : 'que cumplen el filtro actual'} (${breakdownParts.join(' · ')}). Se quitarán de las rutas donde estén y, si no quedan en ninguna otra, se eliminarán del todo.
      </div>
      <div style="font-size:11px;color:var(--accent-danger);background:var(--bg-surface-alt);border:1px solid rgba(220,38,38,0.35);border-radius:6px;padding:6px 8px;margin-bottom:8px">
        ⚠️ Durante el borrado podrás pulsar <strong>⏹ Parar</strong> para detener el proceso en cualquier momento, pero los puntos ya borrados <strong>no se pueden recuperar</strong>.
      </div>
      <div style="max-height:140px;overflow-y:auto;padding:6px 8px;border-radius:6px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle);margin-bottom:10px;display:flex;flex-direction:column;gap:3px">
        ${previewHtml}
      </div>
      <div style="display:flex;gap:8px">
        <button type="button" class="btn btn-secondary btn-sm" id="bulkDelPoiCancel" style="flex:1">Cancelar</button>
        <button type="button" class="btn btn-danger btn-sm" id="bulkDelPoiConfirm" style="flex:1;background:#dc2626;color:#fff">🗑 Borrar ${deletable.length}</button>
      </div>
    </div>`;
    overlay.classList.add('open');

    const closeModal = () => overlay.classList.remove('open');
    if ($('bulkDelPoiCloseX')) $('bulkDelPoiCloseX').onclick = closeModal;
    if ($('bulkDelPoiCancel')) $('bulkDelPoiCancel').onclick = closeModal;
    if ($('bulkDelPoiConfirm')) {
      $('bulkDelPoiConfirm').onclick = async () => {
        closeModal();
        const prog = createAsyncProgressController({
          title: isSelectedScope ? '🗑 Borrando POIs seleccionados' : '🗑 Borrando POIs filtrados',
          subtitle: 'Si pulsas ⏹ Parar se detiene el proceso; los puntos ya eliminados no se pueden recuperar.',
          cancelLabel: '⏹ Parar'
        });
        let deleted = 0;
        for (let i = 0; i < deletable.length; i++) {
          if (prog.isCancelled()) break;
          const item = deletable[i];
          const ok = deleteSinglePoiSilent(item);
          if (ok) deleted++;
          const srcTxt = item.source === 'library' ? 'Bib.' : item.source === 'public' ? 'Púb.' : 'Ruta';
          prog.update(i + 1, deletable.length, `${ok ? '🗑' : '–'} ${item.name} (${srcTxt})`);
          await new Promise((r) => setTimeout(r, 10));
        }
        const wasCancelled = prog.isCancelled();
        prog.close();
        savePersistedState();
        if (map) map.closePopup();
        renderTourCandidates();
        renderTourCandidateMarkers(false);
        updateTourSummaryAndButtons();
        renderPoisTab();
        renderUnifiedPoisOnMap();
        renderRoutesList();
        if (getActiveRoute()) refreshActiveRouteViews();
        updateMapSelectionBar();
        toast(wasCancelled
          ? `⏹ Borrado detenido: ${deleted} de ${deletable.length} POI(s) eliminados.`
          : `🗑 ${deleted} POI(s) eliminados correctamente.`);
      };
    }
  }

  /* ========================================================================
     Unified POI Tab, Public POI 3-Action Handlers, Auto-Photos & Merge POIs
     ======================================================================== */

  function guessZoneLabelForCoords(lat, lon) {
    const routes = getAllRoutes();
    let bestZone = '';
    let bestD = Infinity;
    for (const r of routes) {
      if (!r.track || !r.track.length) continue;
      const d = window.GPXEngine.haversineMeters(lat, lon, r.track[0].lat, r.track[0].lon);
      if (d < bestD) {
        bestD = d;
        bestZone = r.zone || r.name || '';
      }
    }
    if (bestZone && bestD < 25000) return bestZone;
    return `${lat.toFixed(3)},${lon.toFixed(3)}`;
  }

  function formatAutoPhotoStamp(dateVal) {
    const d = dateVal ? new Date(dateVal) : new Date();
    const valid = !isNaN(d.getTime()) ? d : new Date();
    return `${valid.toLocaleDateString('es-ES')} ${valid.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
  }

  function formatPhotoCompactCode(dateLike) {
    const d = dateLike instanceof Date ? dateLike : new Date(dateLike || Date.now());
    const valid = !isNaN(d.getTime()) ? d : new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    return `I${String(valid.getFullYear()).slice(-2)}${pad2(valid.getMonth() + 1)}${pad2(valid.getDate())}${pad2(valid.getHours())}${pad2(valid.getMinutes())}`;
  }

  function getNearestDistKmLabel(route, lat, lon) {
    if (route && route.analyzed && Array.isArray(route.analyzed.points) && route.analyzed.points.length > 0 && window.GPXEngine && window.GPXEngine.nearestPointOnTrack) {
      const nearest = window.GPXEngine.nearestPointOnTrack(route.analyzed.points, lat, lon);
      if (nearest && nearest.point && Number.isFinite(nearest.point.distKm)) {
        return String(Number(nearest.point.distKm.toFixed(1)));
      }
    }
    return '0';
  }

  function addPoiToRouteDirect(route, poiData) {
    if (!route) return false;
    if (!state.userPoisByRoute[route.id]) state.userPoisByRoute[route.id] = [];
    const newPoi = {
      id: poiData.id || ('poi-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6)),
      name: poiData.name || 'Punto de interés',
      category: poiData.category || 'naturaleza',
      lat: Number(poiData.lat),
      lon: Number(poiData.lon),
      description: poiData.description || '',
      author: poiData.author || getDefaultAuthorName(),
      photo: poiData.photo || null,
      exif: poiData.exif || null,
      comments: Array.isArray(poiData.comments) ? [...poiData.comments] : [],
      ...(poiData.libraryPoiId ? { libraryPoiId: poiData.libraryPoiId, isLibRef: Boolean(poiData.isLibRef) } : {})
    };
    state.userPoisByRoute[route.id].push(newPoi);
    savePersistedState();
    const updated = getRouteById(route.id);
    if (updated && state.activeRouteId === route.id) {
      renderRouteOnMap(updated, false);
      renderRouteDetail(updated);
    }
    return true;
  }

  function addPoiToLibrary(poiData) {
    if (!Array.isArray(state.libraryPois)) state.libraryPois = [];
    const newLibPoi = {
      id: poiData.id || ('libpoi-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6)),
      name: poiData.name || 'Punto de biblioteca',
      category: poiData.category || 'naturaleza',
      lat: Number(poiData.lat),
      lon: Number(poiData.lon),
      description: poiData.description || '',
      author: poiData.author || getDefaultAuthorName(),
      photo: poiData.photo || null,
      photos: Array.isArray(poiData.photos) ? poiData.photos : (poiData.photo ? [poiData.photo] : []),
      exif: poiData.exif || null,
      comments: Array.isArray(poiData.comments) ? [...poiData.comments] : [],
      linkedRouteIds: Array.isArray(poiData.linkedRouteIds) ? [...poiData.linkedRouteIds] : [],
      relatedItems: Array.isArray(poiData.relatedItems) ? [...poiData.relatedItems] : [],
      ...(poiData.sourcePhotoId ? { sourcePhotoId: poiData.sourcePhotoId } : {}),
      createdAt: poiData.createdAt || Date.now(),
      updatedAt: poiData.updatedAt || poiData.createdAt || Date.now()
    };
    state.libraryPois.unshift(newLibPoi);
    if (!state.selectedMapPoiUids) state.selectedMapPoiUids = new Set();
    state.selectedMapPoiUids.add(`lib:${newLibPoi.id}`);
    savePersistedState();
    updateMapSelectionBar();
    if (state.activeTab === 'pois') renderPoisTab();
    return newLibPoi;
  }

  window.__addTourCandidateToActiveRoute = (idx) => {
    const c = (state.tourCandidates || [])[idx];
    const active = getActiveRoute();
    if (!c) return;
    if (!active) {
      toast('No hay ninguna ruta activa seleccionada.');
      return;
    }
    addPoiToRouteDirect(active, {
      name: c.name,
      category: c.category || 'historia',
      lat: c.lat,
      lon: c.lon,
      description: c.description || c.subType || '',
      author: getDefaultAuthorName(),
      photo: c.photo || null,
      comments: Array.isArray(c.extraComments) ? c.extraComments : []
    });
    toast(`📌 «${c.name}» añadido a la ruta activa «${active.name}».`);
    if (state.activeTab === 'pois') renderPoisTab();
  };

  window.__addTourCandidateToLibrary = (idx) => {
    const c = (state.tourCandidates || [])[idx];
    if (!c) return;
    addPoiToLibrary({
      name: c.name,
      category: c.category || 'historia',
      lat: c.lat,
      lon: c.lon,
      description: c.description || c.subType || '',
      author: getDefaultAuthorName(),
      photo: c.photo || null,
      comments: Array.isArray(c.extraComments) ? c.extraComments : []
    });
    toast(`⭐ «${c.name}» guardado en tu biblioteca de POIs.`);
  };

  function getUnifiedPoisList() {
    const items = [];
    const routes = getAllRoutes();
    const routeNameById = new Map(routes.map((r) => [r.id, r.name]));

    // 1. Standalone / unified Library POIs
    (state.libraryPois || []).forEach((lp) => {
      if (!lp || !Number.isFinite(lp.lat) || !Number.isFinite(lp.lon)) return;
      const extraCmts = state.userPoiComments[lp.id] || [];
      const comments = [...(lp.comments || []), ...extraCmts];
      const linkedRoutes = (lp.linkedRouteIds || [])
        .map((rid) => ({ id: rid, name: routeNameById.get(rid) }))
        .filter((x) => x.name);
      const relatedItems = Array.isArray(lp.relatedItems) ? lp.relatedItems : [];
      items.push({
        uid: `lib:${lp.id}`,
        id: lp.id,
        source: 'library',
        name: lp.name || 'POI Biblioteca',
        category: lp.category || 'naturaleza',
        lat: lp.lat,
        lon: lp.lon,
        description: lp.description || '',
        author: lp.author || getDefaultAuthorName(),
        photo: lp.photo || (lp.photos && lp.photos[0]) || null,
        photos: lp.photos || (lp.photo ? [lp.photo] : []),
        comments,
        linkedRoutes,
        relatedItems,
        createdAt: Number(lp.createdAt) || 0,
        updatedAt: Number(lp.updatedAt || lp.createdAt) || 0,
        raw: lp
      });
    });

    // 2. All POIs belonging to routes: deduplicate shared/passing-by POIs against Library and across routes
    //    unless explicitly marked as route-custom (isRouteCustom: true).
    const libItemsList = items.filter((x) => x.source === 'library');
    const libItemById = new Map(libItemsList.map((x) => [x.id, x]));
    const routePoiItems = [];
    routes.forEach((r) => {
      (r.pois || []).forEach((p) => {
        if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return;
        const edit = state.userPoiEdits[p.id];
        const isRouteCustom = Boolean(p.isRouteCustom || (edit && edit.isRouteCustom));
        const effLibId = (edit && edit.libraryPoiId !== undefined) ? edit.libraryPoiId : p.libraryPoiId;
        const pNorm = normText(p.name || '');

        let matchedLib = null;
        if (effLibId && libItemById.has(effLibId)) {
          matchedLib = libItemById.get(effLibId);
        } else if (!isRouteCustom && pNorm) {
          matchedLib = libItemsList.find(
            (li) =>
              Math.abs(li.lat - p.lat) <= 0.0007 &&
              Math.abs(li.lon - p.lon) <= 0.0008 &&
              normText(li.name) === pNorm &&
              window.GPXEngine.haversineMeters(li.lat, li.lon, p.lat, p.lon) <= 50
          );
        }

        if (matchedLib) {
          if (!matchedLib.linkedRoutes.some((lr) => lr.id === r.id)) {
            matchedLib.linkedRoutes.push({ id: r.id, name: r.name });
          }
          return;
        }

        // Deduplicate identical/shared route POIs across multiple routes (same place + same name, not route-custom)
        if (!isRouteCustom && pNorm) {
          const dupRouteItem = routePoiItems.find(
            (ex) =>
              !ex.isRouteCustom &&
              ex.routeId !== r.id &&
              Math.abs(ex.lat - p.lat) <= 0.0008 &&
              Math.abs(ex.lon - p.lon) <= 0.0009 &&
              normText(ex.name) === pNorm &&
              window.GPXEngine.haversineMeters(ex.lat, ex.lon, p.lat, p.lon) <= 60
          );
          if (dupRouteItem) {
            if (!dupRouteItem.linkedRoutes.some((lr) => lr.id === r.id)) {
              dupRouteItem.linkedRoutes.push({ id: r.id, name: r.name });
            }
            if (!dupRouteItem.photo && p.photo) {
              dupRouteItem.photo = p.photo;
              dupRouteItem.photos = [p.photo];
            }
            if (Array.isArray(p.comments) && p.comments.length > 0 && dupRouteItem.comments.length === 0) {
              dupRouteItem.comments = [...p.comments];
            }
            return;
          }
        }

        const pCreated = Number(p.createdAt || r.createdAt || 0) || 0;
        const pUpdated = Number((edit && edit.updatedAt) || p.updatedAt || pCreated || r.updatedAt || 0) || 0;
        routePoiItems.push({
          uid: `route:${r.id}:${p.id}`,
          id: p.id,
          source: 'routes',
          routeId: r.id,
          routeName: r.name,
          libraryPoiId: effLibId || null,
          isRouteCustom,
          name: p.name || 'Punto de ruta',
          category: p.category || 'naturaleza',
          lat: p.lat,
          lon: p.lon,
          description: p.description || '',
          author: p.author || '',
          photo: p.photo || null,
          photos: p.photo ? [p.photo] : [],
          comments: Array.isArray(p.comments) ? p.comments : [],
          linkedRoutes: [{ id: r.id, name: r.name }],
          relatedItems: [],
          createdAt: pCreated,
          updatedAt: pUpdated,
          raw: p
        });
      });
    });

    // Auto-link nearby DISTINCT route POIs (<= 60 m across different routes) so related points & routes are visible
    for (let i = 0; i < routePoiItems.length; i++) {
      const a = routePoiItems[i];
      const exclA = new Set([
        ...((a.raw && Array.isArray(a.raw.excludedRelatedIds)) ? a.raw.excludedRelatedIds : []),
        ...((state.userPoiEdits[a.id] && Array.isArray(state.userPoiEdits[a.id].excludedRelatedIds)) ? state.userPoiEdits[a.id].excludedRelatedIds : [])
      ]);
      for (let j = i + 1; j < routePoiItems.length; j++) {
        const b = routePoiItems[j];
        if (a.routeId === b.routeId) continue;
        if (Math.abs(a.lat - b.lat) > 0.0008 || Math.abs(a.lon - b.lon) > 0.0008) continue;
        const exclB = new Set([
          ...((b.raw && Array.isArray(b.raw.excludedRelatedIds)) ? b.raw.excludedRelatedIds : []),
          ...((state.userPoiEdits[b.id] && Array.isArray(state.userPoiEdits[b.id].excludedRelatedIds)) ? state.userPoiEdits[b.id].excludedRelatedIds : [])
        ]);
        if (exclA.has(b.id) || exclB.has(a.id)) continue;
        const d = window.GPXEngine.haversineMeters(a.lat, a.lon, b.lat, b.lon);
        if (d <= 60) {
          a.relatedItems.push({
            id: b.id, name: b.name, routeId: b.routeId, routeName: b.routeName,
            lat: b.lat, lon: b.lon, photo: b.photo, description: b.description,
            comments: b.comments, author: b.author
          });
          b.relatedItems.push({
            id: a.id, name: a.name, routeId: a.routeId, routeName: a.routeName,
            lat: a.lat, lon: a.lon, photo: a.photo, description: a.description,
            comments: a.comments, author: a.author
          });
        }
      }
    }
    items.push(...routePoiItems);

    // 3. Public POIs from active search (tourCandidates)
    (state.tourCandidates || []).forEach((c, idx) => {
      if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lon)) return;
      items.push({
        uid: `pub:${idx}`,
        id: `pub-${idx}`,
        pubIdx: idx,
        source: 'public',
        name: c.name || 'Punto público',
        category: c.category || 'historia',
        lat: c.lat,
        lon: c.lon,
        description: c.description || c.subType || '',
        author: c.source || 'OSM',
        photo: c.photo || null,
        photos: c.photo ? [c.photo] : [],
        comments: Array.isArray(c.extraComments) ? c.extraComments : [],
        linkedRoutes: [],
        relatedItems: [],
        selected: Boolean(c.selected),
        createdAt: 0,
        updatedAt: 0,
        raw: c
      });
    });

    // 4. Indexed Gallery Photos
    (state.photoGalleryCache || []).forEach((ph) => {
      if (!ph || !Number.isFinite(ph.lat) || !Number.isFinite(ph.lon)) return;
      const place = (ph.placeName && String(ph.placeName).trim()) || '';
      const phTs = ph.dateMs || (ph.dateIso ? Date.parse(ph.dateIso) : 0) || 0;
      items.push({
        uid: `photo:${ph.id}`,
        id: ph.id,
        source: 'photos',
        name: ph.name || 'Foto galería',
        category: 'naturaleza',
        lat: ph.lat,
        lon: ph.lon,
        description: [place, ph.dateFormatted || '', ph.folder || ''].filter(Boolean).join(' · '),
        author: getDefaultAuthorName(),
        photo: ph.viewThumb || ph.pinThumb || null,
        photos: [ph.viewThumb || ph.pinThumb].filter(Boolean),
        comments: [],
        linkedRoutes: [],
        relatedItems: [],
        createdAt: phTs,
        updatedAt: phTs,
        raw: ph,
        rawPhoto: ph
      });
    });

    return items;
  }

  function getFilteredUnifiedPois({ ignoreRadius = false, boundsOverride = null } = {}) {
    const ui = state.poiUi || { search: '', source: 'all', category: 'all', sort: 'distance', onlyVisible: false, dateField: 'createdAt', dateFrom: '', dateTo: '' };
    const startPt = getEffectiveTourStart();
    const bounds = boundsOverride || (ui.onlyVisible && map ? map.getBounds() : null);
    const q = (ui.search || '').trim();
    const cats = (window.SanlucarLibrary && window.SanlucarLibrary.POI_CATEGORIES) || {};
    const dateField = ui.dateField === 'updatedAt' ? 'updatedAt' : 'createdAt';
    const dateFrom = String(ui.dateFrom || '').trim();
    const dateTo = String(ui.dateTo || '').trim();
    const hasDateFilter = Boolean(dateFrom || dateTo);

    let list = getUnifiedPoisList().map((it) => {
      const distKm = window.GPXEngine.haversineMeters(startPt.lat, startPt.lon, it.lat, it.lon) / 1000;
      return { ...it, distKm };
    });

    const selectedCats = new Set(getSelectedPoiCategories());
    const radiusKm = Number($('tourRadiusRange') ? $('tourRadiusRange').value : 2.5) || 2.5;
    list = list.filter((it) => {
      if (ui.source === 'all' && it.source === 'photos') return false;
      if (ui.source === 'library' && it.source !== 'library') return false;
      if (ui.source === 'routes' && it.source !== 'routes') return false;
      if (ui.source === 'public' && it.source !== 'public') return false;
      if (ui.source === 'photos' && it.source !== 'photos') return false;
      if (it.source === 'photos') {
        if (selectedCats.size === 0) return false;
      } else if (!selectedCats.has(it.category || 'naturaleza')) {
        return false;
      }
      if (!ignoreRadius && Number.isFinite(it.distKm) && it.distKm > radiusKm) return false;
      if (bounds && !bounds.contains([it.lat, it.lon])) return false;
      if (hasDateFilter) {
        const ts = Number(it[dateField]) || 0;
        if (ts <= 0) return false;
        const dKey = getLocalDateKey(ts);
        if (dateFrom && dKey < dateFrom) return false;
        if (dateTo && dKey > dateTo) return false;
      }
      if (q) {
        const cmtsText = (it.comments || []).map((c) => `${c.author || ''} ${c.text || ''}`).join(' ');
        const rNames = (it.linkedRoutes || []).map((lr) => lr.name).join(' ');
        const relText = (it.relatedItems || []).map((ri) => `${ri.name || ''} ${ri.description || ''} ${ri.routeName || ''}`).join(' ');
        const catLbl = (cats[it.category] && cats[it.category].label) || it.category || '';
        const hay = `${it.name} ${catLbl} ${it.description} ${it.author} ${rNames} ${cmtsText} ${relText}`;
        if (!matchesTextSearch(hay, q)) return false;
      }
      return true;
    });

    if (ui.sort === 'category') {
      list.sort((a, b) => {
        const la = (cats[a.category] && cats[a.category].label) || a.category || '';
        const lb = (cats[b.category] && cats[b.category].label) || b.category || '';
        return normText(la).localeCompare(normText(lb), 'es') || (a.distKm - b.distKm);
      });
    } else if (ui.sort === 'name') {
      list.sort((a, b) => normText(a.name).localeCompare(normText(b.name), 'es'));
    } else if (ui.sort === 'routes') {
      list.sort((a, b) => (b.linkedRoutes.length - a.linkedRoutes.length) || (a.distKm - b.distKm));
    } else if (ui.sort === 'recent') {
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    } else if (ui.sort === 'updated') {
      list.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    } else {
      list.sort((a, b) => a.distKm - b.distKm);
    }
    return list;
  }

  function previewRouteOnMapWithoutActivating(rid) {
    if (!rid) return;
    const route = getRouteById(rid);
    if (!route) return;
    if (rid !== state.activeRouteId) {
      state.selectedMapRouteIds.add(rid);
      getMultiRouteColor(rid);
      renderMultiRoutesOnMap();
      renderRoutesList();
      updateMapSelectionBar();
    }
    if (map && route.analyzed && route.analyzed.points && route.analyzed.points.length >= 2) {
      const b = L.latLngBounds(route.analyzed.points.map((p) => [p.lat, p.lon]));
      map.fitBounds(b, { padding: [36, 36], maxZoom: 15 });
    }
    if (window.innerWidth <= 920) closeSidebarPanel();
    toast(
      rid === state.activeRouteId
        ? `🗺 Mostrando ruta activa: «${route.name}».`
        : `👁 Ruta «${route.name}» mostrada en mapa (sin activar). Pulsa sobre ella para activarla.`,
      3200
    );
  }

  function handlePoiActivateOrContext(it) {
    if (!it) return;
    // Never auto-activate any route when tapping a POI; open its context (photos, comments, linked routes)
    openPoiContextModal(it);
  }

  function openPoiContextModal(it) {
    if (!it) return;
    let overlay = document.getElementById('poiContextOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'poiContextOverlay';
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '9400';
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.classList.remove('open');
      });
      document.body.appendChild(overlay);
    }

    const photos = (it.photos && it.photos.length ? it.photos : (it.photo ? [it.photo] : [])).filter(Boolean);
    const photosHtml = photos.length
      ? `<div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;margin-bottom:8px">
          ${photos.map((ph) => `<img src="${escapeAttr(ph)}" style="height:130px;max-width:220px;object-fit:cover;border-radius:7px;flex-shrink:0;border:1px solid var(--border-subtle)"/>`).join('')}
        </div>`
      : '';

    const routesHtml = it.linkedRoutes && it.linkedRoutes.length
      ? `<div style="margin-bottom:8px">
          <div style="font-size:11px;font-weight:700;color:var(--ink-muted);margin-bottom:4px">Rutas asociadas (${it.linkedRoutes.length})</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap">
            ${it.linkedRoutes.map((lr) => `<button type="button" class="poi-route-chip" onclick="document.getElementById('poiContextOverlay').classList.remove('open');window.__openRouteFromPoi('${escapeAttr(lr.id)}')">🗺 ${escapeHtml(lr.name)}</button>`).join('')}
          </div>
        </div>`
      : '';

    const relItems = Array.isArray(it.relatedItems) ? it.relatedItems : [];
    const relatedHtml = relItems.length
      ? `<div style="margin-bottom:8px">
          <div style="font-size:11px;font-weight:700;color:var(--ink-muted);margin-bottom:4px">Puntos asociados (${relItems.length})</div>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:200px;overflow-y:auto">
            ${relItems
              .map((ri, rIdx) => {
                const riCmts = Array.isArray(ri.comments) && ri.comments.length ? ri.comments[0].text : (ri.description || '');
                return `<div style="display:flex;gap:7px;align-items:flex-start;padding:6px;border-radius:7px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle)">
                  ${ri.photo ? `<img src="${escapeAttr(ri.photo)}" style="width:48px;height:48px;object-fit:cover;border-radius:6px;flex-shrink:0"/>` : `<div style="width:48px;height:48px;border-radius:6px;display:flex;align-items:center;justify-content:center;background:var(--bg-surface);font-size:18px;flex-shrink:0">📍</div>`}
                  <div style="min-width:0;flex:1">
                    <div style="font-size:11.5px;font-weight:700;color:var(--ink-primary)">${escapeHtml(ri.name || 'Punto')}</div>
                    ${riCmts ? `<div style="font-size:10.5px;color:var(--ink-secondary);margin-top:2px">${escapeHtml(String(riCmts).slice(0, 130))}</div>` : ''}
                    ${ri.routeId && ri.routeName ? `<button type="button" class="poi-route-chip" style="margin-top:4px" onclick="document.getElementById('poiContextOverlay').classList.remove('open');window.__openRouteFromPoi('${escapeAttr(ri.routeId)}')">🗺 ${escapeHtml(ri.routeName)}</button>` : ''}
                  </div>
                </div>`;
              })
              .join('')}
          </div>
        </div>`
      : '';

    const cmtsList = Array.isArray(it.comments) ? it.comments : [];
    const canEditComments = it.source === 'library' || it.source === 'routes';
    const cmtsHtml = `<div style="margin-bottom:8px">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
        <div style="font-size:11px;font-weight:700;color:var(--ink-muted)">Comentarios (${cmtsList.length})</div>
        ${canEditComments ? `<button type="button" class="btn btn-secondary btn-sm" id="btnPoiCtxAddCmt" style="font-size:10px;padding:2px 6px">💬 + Comentario</button>` : ''}
      </div>
      ${
        cmtsList.length
          ? `<div style="display:flex;flex-direction:column;gap:4px;max-height:150px;overflow-y:auto">
              ${cmtsList
                .map(
                  (c, idx) => `<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:6px;font-size:11px;padding:5px 7px;border-radius:6px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle)">
                    <div style="min-width:0;flex:1"><strong>${escapeHtml(c.author || 'Nota')}</strong>${c.date ? ` <span class="mono" style="font-size:10px;color:var(--ink-muted)">(${escapeHtml(c.date)})</span>` : ''}: ${escapeHtml(c.text || '')}</div>
                    ${
                      canEditComments
                        ? `<div style="display:flex;gap:3px;flex-shrink:0">
                            <button type="button" class="btn btn-ghost btn-sm" data-ctx-edit-cmt="${idx}" style="padding:1px 4px;font-size:10px" title="Editar comentario">✏️</button>
                            <button type="button" class="btn btn-ghost btn-sm" data-ctx-del-cmt="${idx}" style="padding:1px 4px;font-size:10px;color:var(--accent-danger)" title="Borrar comentario">🗑</button>
                          </div>`
                        : ''
                    }
                  </div>`
                )
                .join('')}
            </div>`
          : `<div style="font-size:11px;color:var(--ink-muted)">Sin comentarios todavía.</div>`
      }
    </div>`;

    overlay.innerHTML = `<div class="modal" style="max-width:440px;max-height:85vh;overflow-y:auto">
      <div class="modal-head" style="margin-bottom:8px">
        <h3 class="modal-title" style="font-size:13.5px;word-break:break-word">📍 ${escapeHtml(it.name)}</h3>
        <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('poiContextOverlay').classList.remove('open')">✕</button>
      </div>
      ${photosHtml}
      ${it.description ? `<div style="font-size:12px;color:var(--ink-secondary);margin-bottom:8px">${escapeHtml(it.description)}</div>` : ''}
      ${routesHtml}
      ${relatedHtml}
      ${cmtsHtml}
      <div class="form-row" style="gap:6px">
        <button type="button" class="btn btn-primary btn-sm" id="btnPoiCtxEdit" style="flex:1">✏️ Editar</button>
        <button type="button" class="btn btn-secondary btn-sm" id="btnPoiCtxFly" style="flex:1">📍 En mapa</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('poiContextOverlay').classList.remove('open')">Cerrar</button>
      </div>
    </div>`;
    overlay.classList.add('open');

    const refreshPoiCtxAfterCommentChange = () => {
      savePersistedState();
      if (state.activeTab === 'pois') renderPoisTab();
      renderUnifiedPoisOnMap();
      if (getActiveRoute()) refreshActiveRouteViews();
      const updated = getUnifiedPoisList().find((x) => x.uid === it.uid);
      if (updated) openPoiContextModal(updated);
      else overlay.classList.remove('open');
    };

    const getEditableCommentsRef = () => {
      if (it.source === 'library' && it.raw) {
        if (!Array.isArray(it.raw.comments)) it.raw.comments = [];
        return it.raw.comments;
      }
      if (it.source === 'routes') {
        if (!Array.isArray(state.userPoiComments[it.id])) state.userPoiComments[it.id] = [];
        return state.userPoiComments[it.id];
      }
      return null;
    };

    const addCmtBtn = document.getElementById('btnPoiCtxAddCmt');
    if (addCmtBtn) {
      addCmtBtn.addEventListener('click', () => {
        const txt = prompt(`Añadir comentario a «${it.name}»:`, '');
        if (!txt || !txt.trim()) return;
        const targetArr = getEditableCommentsRef();
        if (!targetArr) return;
        targetArr.unshift({
          author: getDefaultAuthorName(),
          date: formatAutoPhotoStamp(Date.now()),
          text: txt.trim()
        });
        toast('💬 Comentario guardado.');
        refreshPoiCtxAfterCommentChange();
      });
    }

    overlay.querySelectorAll('[data-ctx-edit-cmt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.ctxEditCmt);
        const cur = cmtsList[idx];
        if (!cur) return;
        const nextTxt = prompt('Editar comentario:', cur.text || '');
        if (nextTxt === null || !nextTxt.trim()) return;
        if (it.source === 'library' && it.raw && Array.isArray(it.raw.comments) && it.raw.comments[idx]) {
          it.raw.comments[idx].text = nextTxt.trim();
        } else {
          cur.text = nextTxt.trim();
        }
        toast('💬 Comentario actualizado.');
        refreshPoiCtxAfterCommentChange();
      });
    });

    overlay.querySelectorAll('[data-ctx-del-cmt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.ctxDelCmt);
        if (!confirm('¿Eliminar este comentario?')) return;
        if (it.source === 'library' && it.raw && Array.isArray(it.raw.comments) && idx < it.raw.comments.length) {
          it.raw.comments.splice(idx, 1);
        } else if (Array.isArray(state.userPoiComments[it.id])) {
          const cur = cmtsList[idx];
          state.userPoiComments[it.id] = state.userPoiComments[it.id].filter((x) => x !== cur);
          if (it.raw && Array.isArray(it.raw.comments)) {
            it.raw.comments = it.raw.comments.filter((x) => x !== cur);
          }
        }
        toast('🗑 Comentario eliminado.');
        refreshPoiCtxAfterCommentChange();
      });
    });

    const editBtn = document.getElementById('btnPoiCtxEdit');
    if (editBtn) {
      editBtn.addEventListener('click', () => {
        overlay.classList.remove('open');
        openUnifiedPoiForEdit(it);
      });
    }

    const flyBtn = document.getElementById('btnPoiCtxFly');
    if (flyBtn) {
      flyBtn.addEventListener('click', () => {
        overlay.classList.remove('open');
        if (state.selectedMapPoiUids) state.selectedMapPoiUids.add(it.uid);
        renderUnifiedPoisOnMap();
        updateMapSelectionBar();
        if (map) map.flyTo([it.lat, it.lon], Math.max(map.getZoom(), 16), { duration: 0.4 });
        if (window.innerWidth <= 920) closeSidebarPanel();
      });
    }
  }

  function openUnifiedPoiForEdit(it) {
    if (!it) return;
    if (it.source === 'library') {
      const lp = (state.libraryPois || []).find((x) => x.id === it.id) || it;
      populatePoiModalForEdit(lp, { scope: 'library', poiId: it.id });
      return;
    }
    if (it.source === 'routes' && it.routeId) {
      populatePoiModalForEdit(it, {
        scope: 'route',
        routeId: it.routeId,
        poiId: it.id,
        libraryPoiId: it.libraryPoiId || (it.raw && it.raw.libraryPoiId) || null,
        isRouteCustom: Boolean((it.raw && it.raw.isRouteCustom) || (state.userPoiEdits[it.id] && state.userPoiEdits[it.id].isRouteCustom)),
        origName: it.name,
        origLat: it.lat,
        origLon: it.lon,
        prevPhoto: it.photo || null,
        prevExif: (it.raw && it.raw.exif) || null
      });
      return;
    }
    if (it.source === 'public' || it.source === 'photos') {
      const lp = ensureUnifiedItemInLibrary(it);
      if (lp) populatePoiModalForEdit(lp, { scope: 'library', poiId: lp.id });
    }
  }

  function renderPoisTab() {
    const listEl = $('poiTabList');
    const cntEl = $('poiTabCountLabel');
    if (!listEl) return;
    updateTourStartIndicator();
    updateTourSummaryAndButtons();
    const items = getFilteredUnifiedPois();
    lastFilteredUnifiedPois = items;
    if (cntEl) cntEl.textContent = `${items.length} punto${items.length === 1 ? '' : 's'}`;
    const screenOnly = Boolean(state.poiScreenFilterActive);
    const allCheckedMode = !screenOnly && Boolean(state.poiUi && (state.poiUi.allSelected || state.poiUi.showAllOnMap));
    const selAllChk = $('chkPoiSelectAll');
    if (selAllChk) {
      selAllChk.checked =
        items.length > 0 &&
        (allCheckedMode || (state.selectedMapPoiUids && items.every((x) => state.selectedMapPoiUids.has(x.uid))));
    }
    renderUnifiedPoisOnMap(items);
    updatePoiSelectionBar(items);

    if (items.length === 0) {
      listEl.innerHTML = `<div class="panel-card" style="text-align:center;color:var(--ink-muted);font-size:12px">No hay puntos que coincidan con el filtro actual.</div>`;
      return;
    }

    const activeRoute = getActiveRoute();
    const isEditing = Boolean(state.editor && state.editor.active);
    const cats = (window.SanlucarLibrary && window.SanlucarLibrary.POI_CATEGORIES) || {};
    const routePlanSet = state.routePlanPoiUids || new Set();

    listEl.innerHTML = items
      .slice(0, 150)
      .map((it) => {
        const cat = cats[it.category] || { icon: '📍', label: 'POI' };
        const isChecked = Boolean(allCheckedMode || (state.selectedMapPoiUids && state.selectedMapPoiUids.has(it.uid)));
        const isInRoutePlan = routePlanSet.has(it.uid);
        const srcBadge =
          it.source === 'library'
            ? '<span class="badge badge-easy" style="font-size:9.5px">⭐ Bib.</span>'
            : it.source === 'public'
              ? '<span class="badge badge-mod" style="font-size:9.5px">🏛 Público</span>'
              : it.source === 'photos'
                ? '<span class="badge" style="font-size:9.5px;background:rgba(15,118,110,0.16);color:#0f766e">🖼 Foto</span>'
                : '<span class="badge" style="font-size:9.5px;background:var(--accent-teal-soft);color:var(--accent-teal)">🗺 Ruta</span>';
        const distTxt = it.distKm < 1 ? `${Math.round(it.distKm * 1000)} m` : `${it.distKm.toFixed(1)} km`;
        const routesHtml = it.linkedRoutes.length
          ? `<div style="display:flex;gap:4px;flex-wrap:wrap">${it.linkedRoutes
              .map(
                (lr) =>
                  `<button type="button" class="poi-route-chip" data-poi-open-route="${escapeAttr(lr.id)}" title="Ver esta ruta en el mapa sin activarla">🗺 ${escapeHtml(lr.name.slice(0, 26))}</button>`
              )
              .join('')}</div>`
          : '';
        const relItems = Array.isArray(it.relatedItems) ? it.relatedItems : [];
        const relatedHtml = relItems.length
          ? `<details style="font-size:10.5px;background:var(--bg-surface);border-radius:6px;padding:4px 6px;border:1px solid var(--border-subtle)">
              <summary style="cursor:pointer;font-weight:700;color:var(--accent-pine)">🔗 Puntos asociados (${relItems.length})</summary>
              <div style="display:flex;flex-direction:column;gap:4px;margin-top:5px">
                ${relItems
                  .map(
                    (ri) => `<div style="display:flex;align-items:center;gap:6px;padding:3px 0;border-top:1px solid var(--border-subtle)">
                      ${ri.photo ? `<img src="${escapeAttr(ri.photo)}" style="width:30px;height:30px;object-fit:cover;border-radius:4px;flex-shrink:0"/>` : ''}
                      <div style="min-width:0;flex:1">
                        <div style="font-weight:700;color:var(--ink-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(ri.name || 'Punto')}</div>
                        ${ri.routeId && ri.routeName ? `<button type="button" class="poi-route-chip" style="font-size:9.5px;padding:1px 5px;margin-top:2px" data-poi-open-route="${escapeAttr(ri.routeId)}">🗺 ${escapeHtml(ri.routeName.slice(0, 24))}</button>` : ''}
                      </div>
                    </div>`
                  )
                  .join('')}
              </div>
            </details>`
          : '';
        const cmtsHtml =
          it.comments && it.comments.length > 0
            ? `<div style="font-size:10.5px;color:var(--ink-secondary);background:var(--bg-surface);border-radius:6px;padding:4px 6px;border:1px solid var(--border-subtle)">
                ${it.comments
                  .slice(0, 2)
                  .map((c) => `<div><strong>${escapeHtml(c.author || 'Nota')}:</strong> ${escapeHtml((c.text || '').slice(0, 110))}</div>`)
                  .join('')}
                ${it.comments.length > 2 ? `<div style="color:var(--ink-muted)">+${it.comments.length - 2} comentarios más</div>` : ''}
              </div>`
            : '';

        let actionsHtml = `<button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;font-size:10.5px" data-poi-focus="${escapeAttr(it.uid)}">📍 Ver</button>`;
        actionsHtml += `<button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;font-size:10.5px" data-poi-edit="${escapeAttr(it.uid)}">✏️ Editar</button>`;
        actionsHtml += `<button type="button" class="btn ${isInRoutePlan ? 'btn-primary' : 'btn-secondary'} btn-sm" style="padding:3px 7px;font-size:10.5px" data-poi-route-plan="${escapeAttr(it.uid)}" title="Marcar o desmarcar este punto para generar ruta corta">${isInRoutePlan ? '✓ Ruta' : '🚶 Ruta'}</button>`;
        if (relItems.length > 0 || it.photos.length > 0 || it.comments.length > 0) {
          actionsHtml += `<button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;font-size:10.5px" data-poi-context="${escapeAttr(it.uid)}">🔎 Detalle</button>`;
        }
        if (it.source === 'public') {
          if (isEditing) {
            actionsHtml += `<button type="button" class="btn btn-primary btn-sm" style="padding:3px 7px;font-size:10.5px" onclick="window.__useTourCandidateInEditor(${it.pubIdx})">➕ A edición</button>`;
          }
          if (activeRoute && !isEditing) {
            actionsHtml += `<button type="button" class="btn btn-ochre btn-sm" style="padding:3px 7px;font-size:10.5px" onclick="window.__addTourCandidateToActiveRoute(${it.pubIdx})">📌 Activa</button>`;
          }
          actionsHtml += `<button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;font-size:10.5px" onclick="window.__addTourCandidateToLibrary(${it.pubIdx})">⭐ Bib.</button>`;
        } else if (it.source === 'photos') {
          if (activeRoute && !isEditing) {
            actionsHtml += `<button type="button" class="btn btn-ochre btn-sm" style="padding:3px 7px;font-size:10.5px" data-poi-assign-active="${escapeAttr(it.uid)}">📌 A activa</button>`;
          }
          actionsHtml += `<button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;font-size:10.5px" onclick="window.__addGalleryPhotoToLib('${encodeURIComponent(it.id)}')">⭐ Bib.</button>`;
        } else {
          if (activeRoute && !it.linkedRoutes.some((lr) => lr.id === activeRoute.id)) {
            actionsHtml += `<button type="button" class="btn btn-ochre btn-sm" style="padding:3px 7px;font-size:10.5px" data-poi-assign-active="${escapeAttr(it.uid)}">📌 A activa</button>`;
          }
          if (it.source === 'library') {
            actionsHtml += `<button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;font-size:10.5px" data-poi-comment-lib="${escapeAttr(it.id)}">💬 Nota</button>`;
            actionsHtml += `<button type="button" class="btn btn-ghost btn-sm" style="padding:3px 6px;font-size:10.5px;color:var(--accent-danger)" data-poi-del-lib="${escapeAttr(it.id)}">🗑</button>`;
          }
        }

        return `<div class="poi-unified-card">
          <div class="poi-unified-head">
            <label style="display:flex;align-items:center;padding-top:2px;cursor:pointer" data-help="Mostrar u ocultar este punto en el mapa.">
              <input type="checkbox" class="poi-vis-chk" data-poi-vis="${escapeAttr(it.uid)}" ${isChecked ? 'checked' : ''} />
            </label>
            <div style="display:flex;gap:8px;flex:1;min-width:0;cursor:pointer" data-poi-tap="${escapeAttr(it.uid)}">
              ${it.photo ? `<img class="poi-unified-thumb" src="${escapeAttr(it.photo)}" alt="${escapeAttr(it.name)}" />` : `<div class="poi-unified-thumb" style="display:flex;align-items:center;justify-content:center;font-size:20px;background:var(--bg-surface)">${cat.icon}</div>`}
              <div style="min-width:0;flex:1">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:4px">
                  <strong style="font-size:12px;color:var(--ink-primary);word-break:break-word">${escapeHtml(it.name)}</strong>
                  ${srcBadge}
                </div>
                <div class="mono" style="font-size:10px;color:var(--ink-muted)">${cat.icon} ${escapeHtml(cat.label)} · ${distTxt}${relItems.length ? ` · 🔗 ${relItems.length}` : ''}${it.photos.length > 1 ? ` · 📷 ${it.photos.length}` : ''}${it.comments.length ? ` · 💬 ${it.comments.length}` : ''}</div>
                ${it.description ? `<div style="font-size:11px;color:var(--ink-secondary);margin-top:2px">${escapeHtml(it.description.slice(0, 120))}</div>` : ''}
              </div>
            </div>
          </div>
          ${routesHtml}
          ${relatedHtml}
          ${cmtsHtml}
          <div style="display:flex;gap:4px;flex-wrap:wrap">${actionsHtml}</div>
        </div>`;
      })
      .join('');

    // Wire dynamic controls
    const byUid = new Map(items.map((x) => [x.uid, x]));
    listEl.querySelectorAll('[data-poi-route-plan]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const uid = btn.dataset.poiRoutePlan;
        const it = byUid.get(uid);
        if (!it) return;
        if (it.source === 'public' && Number.isFinite(it.pubIdx)) {
          toggleTourCandidate(it.pubIdx);
          return;
        }
        if (!state.routePlanPoiUids) state.routePlanPoiUids = new Set();
        if (state.routePlanPoiUids.has(uid)) state.routePlanPoiUids.delete(uid);
        else state.routePlanPoiUids.add(uid);
        updateTourSummaryAndButtons();
        renderPoisTab();
      });
    });
    listEl.querySelectorAll('.poi-vis-chk').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        e.stopPropagation();
        const uid = chk.dataset.poiVis;
        if (!state.selectedMapPoiUids) state.selectedMapPoiUids = new Set();
        if (chk.checked) {
          state.selectedMapPoiUids.add(uid);
          if (selAllChk && !state.poiScreenFilterActive && items.every((x) => state.selectedMapPoiUids.has(x.uid))) {
            state.poiUi.allSelected = true;
            selAllChk.checked = true;
          }
        } else {
          if (!state.poiScreenFilterActive && state.poiUi && (state.poiUi.allSelected || state.poiUi.showAllOnMap)) {
            items.forEach((x) => state.selectedMapPoiUids.add(x.uid));
            state.poiUi.allSelected = false;
            state.poiUi.showAllOnMap = false;
          }
          state.selectedMapPoiUids.delete(uid);
          if (selAllChk) selAllChk.checked = false;
        }
        renderUnifiedPoisOnMap(items);
        if (state.poiScreenFilterActive) {
          renderTourCandidateMarkers(false);
          const actR = getActiveRoute();
          if (actR && !(state.editor && state.editor.active)) renderRouteOnMap(actR, false);
        }
        updatePoiSelectionBar(items);
        updateMapSelectionBar();
      });
    });
    listEl.querySelectorAll('[data-poi-tap]').forEach((el) => {
      el.addEventListener('click', () => {
        const it = byUid.get(el.dataset.poiTap);
        if (!it) return;
        if (it.source === 'photos') {
          window.__previewGalleryPhoto && window.__previewGalleryPhoto(encodeURIComponent(it.id));
        } else {
          handlePoiActivateOrContext(it);
        }
      });
    });
    listEl.querySelectorAll('[data-poi-context]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const it = byUid.get(btn.dataset.poiContext);
        if (!it) return;
        if (it.source === 'photos') {
          window.__previewGalleryPhoto && window.__previewGalleryPhoto(encodeURIComponent(it.id));
        } else {
          openPoiContextModal(it);
        }
      });
    });
    listEl.querySelectorAll('[data-poi-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const it = byUid.get(btn.dataset.poiEdit);
        if (it) openUnifiedPoiForEdit(it);
      });
    });
    listEl.querySelectorAll('[data-poi-focus]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const it = byUid.get(btn.dataset.poiFocus);
        if (!it || !map) return;
        if (it.source === 'public' && Number.isFinite(it.pubIdx) && !state.poiScreenFilterActive) {
          focusTourCandidateOnMap(it.pubIdx);
          return;
        }
        state.lastSelectedMapPoint = { lat: it.lat, lon: it.lon, name: it.name };
        updateTourStartIndicator();
        if (!state.selectedMapPoiUids) state.selectedMapPoiUids = new Set();
        state.selectedMapPoiUids.add(it.uid);
        const chk = listEl.querySelector(`.poi-vis-chk[data-poi-vis="${CSS.escape(it.uid)}"]`);
        if (chk) chk.checked = true;
        renderUnifiedPoisOnMap(items);
        if (state.poiScreenFilterActive) renderTourCandidateMarkers(false);
        updatePoiSelectionBar(items);
        updateMapSelectionBar();
        map.flyTo([it.lat, it.lon], Math.max(map.getZoom(), 16), { duration: 0.4 });
        if (window.innerWidth <= 920) closeSidebarPanel();
      });
    });
    listEl.querySelectorAll('[data-poi-open-route]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rid = btn.dataset.poiOpenRoute;
        if (!rid) return;
        previewRouteOnMapWithoutActivating(rid);
      });
    });
    listEl.querySelectorAll('[data-poi-assign-active]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const it = byUid.get(btn.dataset.poiAssignActive);
        const active = getActiveRoute();
        if (!it || !active) return;
        const payload =
          it.source === 'photos' && it.rawPhoto
            ? buildGalleryPhotoPoiPayload(it.rawPhoto, active)
            : {
                name: it.name,
                category: it.category,
                lat: it.lat,
                lon: it.lon,
                description: it.description,
                author: it.author || getDefaultAuthorName(),
                photo: it.photo,
                comments: it.comments,
                ...(it.source === 'library' ? { libraryPoiId: it.id, isLibRef: true } : {})
              };
        addPoiToRouteDirect(active, payload);
        if (it.source === 'library' && it.raw) {
          if (!Array.isArray(it.raw.linkedRouteIds)) it.raw.linkedRouteIds = [];
          if (!it.raw.linkedRouteIds.includes(active.id)) it.raw.linkedRouteIds.push(active.id);
          savePersistedState();
        }
        toast(`📌 «${payload.name}» asignado a «${active.name}».`);
        renderPoisTab();
      });
    });
    listEl.querySelectorAll('[data-poi-comment-lib]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lp = (state.libraryPois || []).find((x) => x.id === btn.dataset.poiCommentLib);
        if (!lp) return;
        const txt = prompt(`Añadir comentario a «${lp.name}»:`, '');
        if (!txt || !txt.trim()) return;
        if (!Array.isArray(lp.comments)) lp.comments = [];
        lp.comments.unshift({
          author: getDefaultAuthorName(),
          date: formatAutoPhotoStamp(Date.now()),
          text: txt.trim()
        });
        savePersistedState();
        renderPoisTab();
        toast('💬 Comentario guardado.');
      });
    });
    listEl.querySelectorAll('[data-poi-del-lib]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.poiDelLib;
        if (!confirm('¿Eliminar este punto de tu biblioteca de POIs?')) return;
        deleteLibraryPoiById(id);
      });
    });
  }

  function deleteLibraryPoiById(id) {
    if (!id) return;
    state.libraryPois = (state.libraryPois || []).filter((x) => x.id !== id);
    if (state.selectedMapPoiUids) state.selectedMapPoiUids.delete(`lib:${id}`);
    let routeRefChanged = false;
    Object.keys(state.userPoisByRoute || {}).forEach((rid) => {
      const arr = state.userPoisByRoute[rid];
      if (!Array.isArray(arr)) return;
      const before = arr.length;
      state.userPoisByRoute[rid] = arr.filter((p) => !(p && p.libraryPoiId === id && p.isLibRef));
      if (state.userPoisByRoute[rid].length !== before) routeRefChanged = true;
    });
    savePersistedState();
    if (map) map.closePopup();
    renderPoisTab();
    renderUnifiedPoisOnMap();
    updateMapSelectionBar();
    if (routeRefChanged && getActiveRoute()) {
      refreshActiveRouteViews();
    }
    toast('🗑 Punto eliminado de la biblioteca.');
  }

  let lastUnifiedPoisByUid = new Map();
  let lastFilteredUnifiedPois = [];

  function buildUnifiedPoiPopupHtml(it) {
    const cats = (window.SanlucarLibrary && window.SanlucarLibrary.POI_CATEGORIES) || {};
    const cat = cats[it.category] || cats.naturaleza || { icon: '📍', label: 'POI', color: '#0ea5e9' };
    const relCount = Array.isArray(it.relatedItems) ? it.relatedItems.length : 0;
    const routesBtns = (it.linkedRoutes || [])
      .map(
        (lr) =>
          `<button type="button" class="poi-route-chip" onclick="window.__openRouteFromPoi('${escapeAttr(lr.id)}')">🗺 ${escapeHtml(lr.name.slice(0, 26))}</button>`
      )
      .join('');
    const cmtPreview =
      it.comments && it.comments.length
        ? `<div style="font-size:10.5px;color:var(--ink-secondary);margin-top:4px;padding-top:4px;border-top:1px solid var(--border-subtle)"><strong>${escapeHtml(it.comments[0].author || 'Nota')}:</strong> ${escapeHtml(String(it.comments[0].text || '').slice(0, 100))}</div>`
        : '';
    const encUid = encodeURIComponent(it.uid);
    return `<div class="poi-popup" style="min-width:200px">
      ${it.photo ? `<img class="poi-popup-photo" src="${escapeAttr(it.photo)}" alt="${escapeAttr(it.name)}" style="width:100%;max-height:150px;object-fit:cover;border-radius:6px;margin-bottom:6px;display:block"/>` : ''}
      <div class="poi-popup-cat" style="color:${cat.color};font-size:11px;font-weight:700">${cat.icon} ${escapeHtml(cat.label)}</div>
      <div class="poi-popup-title" style="font-size:13px;font-weight:800;margin:2px 0">${escapeHtml(it.name)}</div>
      ${it.description ? `<div class="poi-popup-desc" style="font-size:11.5px;color:var(--ink-secondary);margin-bottom:4px">${escapeHtml(it.description)}</div>` : ''}
      ${cmtPreview}
      ${routesBtns ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px">${routesBtns}</div>` : ''}
      <div style="display:flex;gap:5px;margin-top:7px">
        <button type="button" class="btn btn-primary btn-sm" style="flex:1;font-size:11px;padding:4px 6px" onclick="window.__editUnifiedPoiByUid('${encUid}')">✏️ Editar</button>
        <button type="button" class="btn btn-secondary btn-sm" style="flex:1;font-size:11px;padding:4px 6px" onclick="window.__openPoiContextByUid('${encUid}')">🔎 Detalle${relCount ? ` (${relCount})` : ''}</button>
      </div>
      <button type="button" class="btn btn-primary btn-sm btn-block" style="margin-top:5px;font-size:11px;padding:4px 6px" onclick="window.__addUnifiedPoiToShortRoute && window.__addUnifiedPoiToShortRoute('${encUid}')">🚶 + Ruta corta</button>
    </div>`;
  }

  function renderUnifiedPoisOnMap(preFiltered) {
    if (!unifiedPoiLayerGroup || !map) return;
    unifiedPoiLayerGroup.clearLayers();
    if (state.poisScreenVisible === false) return;
    const selSet = state.selectedMapPoiUids || new Set();
    const screenOnly = Boolean(state.poiScreenFilterActive);
    const showAll = !screenOnly && Boolean(state.poiUi && (state.poiUi.allSelected || state.poiUi.showAllOnMap));
    if (!showAll && selSet.size === 0) return;

    const allItems = preFiltered || getFilteredUnifiedPois();
    lastUnifiedPoisByUid = new Map(allItems.map((x) => [x.uid, x]));
    const cats = (window.SanlucarLibrary && window.SanlucarLibrary.POI_CATEGORIES) || {};
    const toDraw = showAll ? allItems.slice(0, 200) : allItems.filter((it) => selSet.has(it.uid));
    if (selSet.size > 0) {
      const drawnUids = new Set(toDraw.map((x) => x.uid));
      const missingSel = Array.from(selSet).filter((u) => !drawnUids.has(u));
      if (missingSel.length > 0) {
        const missingSet = new Set(missingSel);
        getUnifiedPoisList().forEach((it) => {
          if (missingSet.has(it.uid)) {
            toDraw.push(it);
            lastUnifiedPoisByUid.set(it.uid, it);
          }
        });
      }
    }
    toDraw.forEach((it) => {
      if (it.source === 'public') return; // already rendered by tourCandidateLayerGroup
      if (it.source === 'photos' && !selSet.has(it.uid)) return;
      if (it.source === 'photos' && !screenOnly && (!state.poiUi || state.poiUi.source !== 'photos')) return;
      const cat = cats[it.category] || cats.naturaleza || { icon: '📍', color: '#0ea5e9' };
      const pinColor = it.source === 'photos' ? '#0f766e' : cat.color;
      const pinHtml =
        it.source === 'photos' && it.photo
          ? `<div class="poi-marker-pin" style="background:${pinColor};padding:2px;overflow:hidden"><img src="${escapeAttr(it.photo)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:99px" /></div>`
          : `<div class="poi-marker-pin" style="background:${pinColor}"><span>${it.photo ? '📷' : cat.icon}</span></div>`;
      const icon = L.divIcon({
        className: '',
        html: pinHtml,
        iconSize: [30, 30],
        iconAnchor: [15, 30],
        popupAnchor: [0, -28]
      });
      const mk = L.marker([it.lat, it.lon], { icon, zIndexOffset: 560 });
      mk.bindTooltip(it.name, { direction: 'top' });
      mk.bindPopup(() => buildUnifiedPoiPopupHtml(it), { maxWidth: 280 });
      mk.on('click', (ev) => {
        if (state.editor && state.editor.active && !state.mapPickMode && state.editor.tool !== 'delete') {
          L.DomEvent.stopPropagation(ev);
          addReferencePointToEditor({
            id: it.id,
            libraryPoiId: it.source === 'library' ? it.id : it.libraryPoiId || null,
            name: it.name,
            category: it.category,
            lat: it.lat,
            lon: it.lon,
            description: it.description,
            author: it.author,
            photo: it.photo,
            exif: it.exif,
            comments: it.comments,
            ensureLibrary: true
          });
          setTimeout(() => mk.closePopup(), 0);
        }
      });
      if (it.source !== 'photos') {
        attachLongPressDragToPoiMarker(mk, {
          scope: it.source === 'library' ? 'library' : 'route',
          poiId: it.id,
          routeId: it.routeId || (it.linkedRoutes && it.linkedRoutes[0] && it.linkedRoutes[0].id) || state.activeRouteId,
          name: it.name
        });
      }
      mk.addTo(unifiedPoiLayerGroup);
    });
  }

  function ensureUnifiedItemInLibrary(item) {
    if (!item || !Number.isFinite(Number(item.lat)) || !Number.isFinite(Number(item.lon))) return null;
    if (item.source === 'library' && item.raw) return item.raw;
    if (item.source === 'photos' || item.rawPhoto) {
      const photo = item.rawPhoto || item.raw;
      if (!photo) return null;
      const existingByPhoto = (state.libraryPois || []).find(
        (lp) =>
          lp &&
          ((lp.sourcePhotoId && lp.sourcePhotoId === photo.id) ||
            window.GPXEngine.haversineMeters(lp.lat, lp.lon, photo.lat, photo.lon) < 20)
      );
      if (existingByPhoto) return existingByPhoto;
      return addPoiToLibrary(buildGalleryPhotoPoiPayload(photo));
    }
    return findOrCreateLibraryPoiForItem(item);
  }

  async function rebuildShortTourRoute(activeRoute) {
    if (!activeRoute || !window.GeoServices || !window.GeoServices.buildOptimizedWalkingTour) return;
    const hydrated = getRouteById(activeRoute.id) || activeRoute;
    const rawUser = (state.userRoutes || []).find((r) => r.id === activeRoute.id);
    if (!rawUser) return;
    const seenKeys = new Set();
    const stops = [];
    (hydrated.pois || []).forEach((p) => {
      if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return;
      const k = p.libraryPoiId || `${p.lat.toFixed(4)}_${p.lon.toFixed(4)}_${normText(p.name)}`;
      if (seenKeys.has(k)) return;
      seenKeys.add(k);
      stops.push({
        name: p.name || 'Parada',
        category: p.category || 'historia',
        lat: p.lat,
        lon: p.lon,
        description: p.description || '',
        photo: p.photo || null,
        source: p.author || 'geoData',
        extraComments: Array.isArray(p.comments) ? p.comments : []
      });
    });
    if (stops.length < 1) return;
    const startPt =
      rawUser.tourStartPt ||
      (Array.isArray(rawUser.track) && rawUser.track.length > 0
        ? { lat: rawUser.track[0].lat, lon: rawUser.track[0].lon, name: 'Inicio' }
        : { lat: stops[0].lat, lon: stops[0].lon, name: 'Inicio' });
    try {
      const rebuilt = await window.GeoServices.buildOptimizedWalkingTour(startPt, stops, {
        circular: Boolean(rawUser.circular)
      });
      if (rebuilt && Array.isArray(rebuilt.track) && rebuilt.track.length >= 2) {
        rawUser.track = rebuilt.track;
        rawUser.isShortTour = true;
        rawUser.tourStartPt = startPt;
        savePersistedState();
        ensureUserRouteThumbAndPlace(rawUser, { forceThumb: true });
        if (state.activeRouteId === rawUser.id) {
          refreshActiveRouteViews();
        } else {
          renderRoutesList();
        }
      }
    } catch (err) {
      toast('Aviso reoptimizando ruta corta: ' + err.message, 2500);
    }
  }

  async function addItemToShortRoute(sourceItem) {
    if (!sourceItem || !Number.isFinite(Number(sourceItem.lat)) || !Number.isFinite(Number(sourceItem.lon))) return;
    const libPoi = ensureUnifiedItemInLibrary(sourceItem);
    if (!libPoi) return;
    const active = getActiveRoute();
    const isActiveShortTour = Boolean(
      active && (active.isShortTour || String(active.id || '').startsWith('tour-'))
    );
    if (isActiveShortTour) {
      if (!state.userPoisByRoute[active.id]) state.userPoisByRoute[active.id] = [];
      const curRefs = state.userPoisByRoute[active.id];
      const rawUser = (state.userRoutes || []).find((r) => r.id === active.id);
      const rawPois = rawUser && Array.isArray(rawUser.pois) ? rawUser.pois : [];
      const alreadyOnRoute =
        curRefs.some((p) => p && (p.libraryPoiId === libPoi.id || window.GPXEngine.haversineMeters(p.lat, p.lon, libPoi.lat, libPoi.lon) < 15)) ||
        rawPois.some((p) => p && (p.libraryPoiId === libPoi.id || window.GPXEngine.haversineMeters(p.lat, p.lon, libPoi.lat, libPoi.lon) < 15));
      if (!alreadyOnRoute) {
        curRefs.push({
          id: 'rpoi-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
          libraryPoiId: libPoi.id,
          isLibRef: true,
          name: libPoi.name,
          category: libPoi.category || 'historia',
          lat: libPoi.lat,
          lon: libPoi.lon
        });
        if (!Array.isArray(libPoi.linkedRouteIds)) libPoi.linkedRouteIds = [];
        if (!libPoi.linkedRouteIds.includes(active.id)) libPoi.linkedRouteIds.push(active.id);
        savePersistedState();
        await rebuildShortTourRoute(active);
        toast(`🚶 «${libPoi.name}» añadido a la ruta corta y recorrido reoptimizado.`);
      } else {
        toast(`✓ «${libPoi.name}» ya está en esta ruta corta.`);
      }
      if (state.activeTab === 'pois') renderPoisTab();
      return;
    }

    if (!state.routePlanPoiUids) state.routePlanPoiUids = new Set();
    state.routePlanPoiUids.add(`lib:${libPoi.id}`);
    updateTourSummaryAndButtons();
    if (state.activeTab === 'pois') renderPoisTab();
    toast(`🚶 «${libPoi.name}» guardado en Biblioteca y añadido a ruta corta (${state.routePlanPoiUids.size} paradas).`);
  }

  function getCheckedUnifiedPoiItems() {
    const baseItems =
      Array.isArray(lastFilteredUnifiedPois) && lastFilteredUnifiedPois.length > 0
        ? lastFilteredUnifiedPois
        : getFilteredUnifiedPois();
    const screenOnly = Boolean(state.poiScreenFilterActive);
    const allCheckedMode = !screenOnly && Boolean(state.poiUi && (state.poiUi.allSelected || state.poiUi.showAllOnMap));
    const selSet = new Set(state.selectedMapPoiUids || []);
    const listEl = $('poiTabList');
    if (listEl) {
      listEl.querySelectorAll('.poi-vis-chk:checked').forEach((chk) => {
        if (chk && chk.dataset && chk.dataset.poiVis) selSet.add(chk.dataset.poiVis);
      });
    }
    let matched = baseItems.filter((it) => allCheckedMode || selSet.has(it.uid));
    if (!allCheckedMode && selSet.size > matched.length) {
      const haveUids = new Set(matched.map((x) => x.uid));
      getUnifiedPoisList().forEach((it) => {
        if (selSet.has(it.uid) && !haveUids.has(it.uid)) {
          matched.push(it);
          haveUids.add(it.uid);
        }
      });
    }
    if (matched.length === 0 && !allCheckedMode && state.routePlanPoiUids && state.routePlanPoiUids.size > 0) {
      const planSet = state.routePlanPoiUids;
      matched = baseItems.filter((it) => planSet.has(it.uid));
      if (planSet.size > matched.length) {
        const haveUids = new Set(matched.map((x) => x.uid));
        getUnifiedPoisList().forEach((it) => {
          if (planSet.has(it.uid) && !haveUids.has(it.uid)) {
            matched.push(it);
            haveUids.add(it.uid);
          }
        });
      }
    }
    return matched;
  }

  function updatePoiSelectionBar(itemsOverride = null) {
    const bar = $('poiSelectionBar');
    const cnt = $('poiSelBarCount');
    const delBtn = $('btnPoiSelDelete');
    if (!bar) return;
    const items = Array.isArray(itemsOverride) ? itemsOverride : lastFilteredUnifiedPois;
    const screenOnly = Boolean(state.poiScreenFilterActive);
    const allCheckedMode = !screenOnly && Boolean(state.poiUi && (state.poiUi.allSelected || state.poiUi.showAllOnMap));
    const selSet = new Set(state.selectedMapPoiUids || []);
    const listEl = $('poiTabList');
    if (listEl) {
      listEl.querySelectorAll('.poi-vis-chk:checked').forEach((chk) => {
        if (chk && chk.dataset && chk.dataset.poiVis) selSet.add(chk.dataset.poiVis);
      });
    }
    const checkedCount = (items || []).reduce((acc, it) => acc + (allCheckedMode || selSet.has(it.uid) ? 1 : 0), 0);
    const planCount =
      checkedCount === 0 && !allCheckedMode && state.routePlanPoiUids && state.routePlanPoiUids.size > 0
        ? (items || []).reduce((acc, it) => acc + (state.routePlanPoiUids.has(it.uid) ? 1 : 0), 0) || state.routePlanPoiUids.size
        : 0;
    const effectiveCount = checkedCount > 0 ? checkedCount : planCount;
    if (cnt) cnt.textContent = checkedCount > 0 ? `${checkedCount} sel.` : planCount > 0 ? `${planCount} ruta` : '0 sel.';
    if (delBtn) delBtn.textContent = effectiveCount > 0 ? `🗑 Borrar (${effectiveCount})` : '🗑 Borrar';
    bar.style.display = effectiveCount > 0 ? 'flex' : 'none';
  }

  async function applySelectedPoisToRoute(mode = 'append') {
    const checked = getCheckedUnifiedPoiItems();
    if (checked.length === 0) return toast('Marca al menos un elemento en la lista.');
    const libRefs = [];
    const seenLibIds = new Set();
    checked.forEach((it) => {
      const lp = ensureUnifiedItemInLibrary(it);
      if (lp && !seenLibIds.has(lp.id)) {
        seenLibIds.add(lp.id);
        libRefs.push(lp);
      }
    });
    if (libRefs.length === 0) return;

    if (!state.routePlanPoiUids) state.routePlanPoiUids = new Set();
    if (mode === 'replace') {
      state.routePlanPoiUids.clear();
      (state.tourCandidates || []).forEach((c) => { c.selected = false; });
      renderTourCandidateMarkers(false);
    }
    libRefs.forEach((lp) => state.routePlanPoiUids.add(`lib:${lp.id}`));
    updateTourSummaryAndButtons();

    const active = getActiveRoute();
    if (active) {
      if (mode === 'replace') {
        (state.libraryPois || []).forEach((lp) => {
          if (Array.isArray(lp.linkedRouteIds)) {
            lp.linkedRouteIds = lp.linkedRouteIds.filter((rid) => rid !== active.id);
          }
        });
        state.userPoisByRoute[active.id] = [];
        const rawUser = (state.userRoutes || []).find((r) => r.id === active.id);
        if (rawUser) {
          rawUser.pois = [];
        } else {
          const delSet = new Set(state.deletedPoiIds || []);
          (active.pois || []).forEach((p) => {
            if (p && p.id) delSet.add(p.id);
          });
          state.deletedPoiIds = Array.from(delSet);
        }
      }
      if (!Array.isArray(state.userPoisByRoute[active.id])) state.userPoisByRoute[active.id] = [];
      const curList = state.userPoisByRoute[active.id];
      const existingBuiltIn =
        mode === 'replace'
          ? []
          : ((active.pois || []).filter((p) => p && !(state.deletedPoiIds || []).includes(p.id)));

      libRefs.forEach((lp) => {
        const dup =
          curList.some((p) => p && (p.libraryPoiId === lp.id || window.GPXEngine.haversineMeters(p.lat, p.lon, lp.lat, lp.lon) < 15)) ||
          existingBuiltIn.some((p) => p && (p.libraryPoiId === lp.id || window.GPXEngine.haversineMeters(p.lat, p.lon, lp.lat, lp.lon) < 15));
        if (!dup) {
          curList.push({
            id: 'rpoi-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            libraryPoiId: lp.id,
            isLibRef: true,
            name: lp.name,
            category: lp.category || 'naturaleza',
            lat: lp.lat,
            lon: lp.lon
          });
        }
        if (!Array.isArray(lp.linkedRouteIds)) lp.linkedRouteIds = [];
        if (!lp.linkedRouteIds.includes(active.id)) lp.linkedRouteIds.push(active.id);
      });

      savePersistedState();
      if (active.isShortTour || String(active.id || '').startsWith('tour-')) {
        await rebuildShortTourRoute(active);
      } else {
        refreshActiveRouteViews();
      }
      toast(
        mode === 'replace'
          ? `🔄 Puntos de «${active.name}» sustituidos (${libRefs.length}).`
          : `➕ ${libRefs.length} punto(s) añadidos a «${active.name}».`
      );
    } else {
      savePersistedState();
      toast(
        mode === 'replace'
          ? `🔄 Plan de ruta corta sustituido (${libRefs.length} paradas).`
          : `➕ ${libRefs.length} parada(s) añadidas al plan de ruta corta.`
      );
    }
    if (state.activeTab === 'pois') renderPoisTab();
  }

  window.__addRoutePoiToShortRoute = (routeId, poiId) => {
    const r = getRouteById(routeId) || getActiveRoute();
    const p = r && Array.isArray(r.pois) ? r.pois.find((x) => x.id === poiId) : null;
    if (!p) return;
    addItemToShortRoute(p);
  };

  window.__addUnifiedPoiToShortRoute = (encUid) => {
    const uid = decodeURIComponent(encUid || '');
    const it = lastUnifiedPoisByUid.get(uid) || getUnifiedPoisList().find((x) => x.uid === uid);
    if (!it) return;
    addItemToShortRoute(it);
  };

  window.__addGalleryPhotoToShortRoute = (encId) => {
    const photo = findGalleryPhotoByEncodedId(encId);
    if (!photo) return;
    addItemToShortRoute({ rawPhoto: photo, raw: photo, source: 'photos', lat: photo.lat, lon: photo.lon });
  };

  window.__addPlaceToShortRoute = (lat, lon, name) => {
    addItemToShortRoute({
      name: name || 'Punto mapa',
      lat: Number(lat),
      lon: Number(lon),
      category: 'historia',
      description: `Punto añadido a ruta corta (${Number(lat).toFixed(5)}, ${Number(lon).toFixed(5)})`
    });
  };

  window.__openPoiContextByUid = (encUid) => {
    const uid = decodeURIComponent(encUid || '');
    const it = lastUnifiedPoisByUid.get(uid) || getFilteredUnifiedPois().find((x) => x.uid === uid);
    if (it) openPoiContextModal(it);
  };

  window.__editUnifiedPoiByUid = (encUid) => {
    const uid = decodeURIComponent(encUid || '');
    const it = lastUnifiedPoisByUid.get(uid) || getFilteredUnifiedPois().find((x) => x.uid === uid);
    if (it) openUnifiedPoiForEdit(it);
  };

  window.__openRouteFromPoi = (rid) => {
    if (!rid) return;
    previewRouteOnMapWithoutActivating(rid);
  };

  async function geocodeStreetViaNativeOrWeb(placeName, cacheMap) {
    const q = String(placeName || '').trim();
    if (!q) return null;
    const key = q.toLowerCase();
    if (cacheMap && cacheMap.has(key)) return cacheMap.get(key);
    let coords = null;
    const bridge = getNativeBridge();
    if (bridge && bridge.geocodeAddress) {
      try {
        const res = await callNativeAsync((cbId) => bridge.geocodeAddress(q, cbId), 8000);
        if (res && res.ok && Number.isFinite(res.lat) && Number.isFinite(res.lon)) {
          coords = { lat: Number(res.lat), lon: Number(res.lon) };
        }
      } catch (_) {}
    }
    if (!coords && window.GeoServices && typeof window.GeoServices.searchPlace === 'function') {
      try {
        const hits = await window.GeoServices.searchPlace(q);
        const first = Array.isArray(hits) && hits.length > 0 ? hits[0] : null;
        if (first && Number.isFinite(first.lat) && Number.isFinite(first.lon)) {
          coords = { lat: Number(first.lat), lon: Number(first.lon) };
        }
      } catch (_) {}
    }
    if (cacheMap) cacheMap.set(key, coords);
    return coords;
  }

  async function reverseGeocodeViaNativeOrWeb(lat, lon) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return '';
    const bridge = getNativeBridge();
    if (bridge && bridge.reverseGeocode) {
      try {
        const res = await callNativeAsync((cbId) => bridge.reverseGeocode(lat, lon, cbId), 6000);
        if (res && res.ok && res.label) return String(res.label).trim();
      } catch (_) {}
    }
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}&zoom=17&addressdetails=1`;
      const resp = await fetch(url, { headers: { Accept: 'application/json' } });
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.address) {
          const a = data.address;
          const road = a.road || a.pedestrian || a.footway || a.path || a.square || a.suburb || a.neighbourhood || '';
          const city = a.city || a.town || a.village || a.municipality || '';
          const lbl = [road, city].filter(Boolean).join(', ') || data.name || '';
          if (lbl) return lbl.trim();
        }
      }
    } catch (_) {}
    return '';
  }

  function extractPlaceNameFromExifTags(tags) {
    if (!tags || typeof tags !== 'object') return '';
    const clean = (raw) => {
      if (!raw) return '';
      const s = String(raw)
        .replace(/^(ASCII|UNICODE|JIS)\u0000*/i, '')
        .replace(/\u0000+/g, ' ')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
      if (s.length < 3 || s.length > 150) return '';
      if (/^(default|none|null|unknown|hdr|burst|panorama|portrait|selfie|samsung|android|dcim|camera|whatsapp)$/i.test(s)) return '';
      if (/^(img|dsc|pxl|vid|screenshot|photo|image|samsung|shot on|http|www\.)/i.test(s)) return '';
      if (/^[0-9_\-.:/\s]+$/.test(s)) return '';
      return s;
    };
    const subloc = clean(tags.Location || tags.Sublocation || tags['Iptc4xmpCore:Location'] || tags['Iptc4xmpExt:Sublocation']);
    const city = clean(tags.City || tags['photoshop:City'] || tags['Iptc4xmpExt:City']);
    const state = clean(tags.State || tags.ProvinceState || tags['photoshop:State']);
    const country = clean(tags.Country || tags.CountryName || tags['photoshop:Country']);
    const parts = [];
    for (const p of [subloc, city, state, country]) {
      if (p && !parts.includes(p) && parts.length < 3) parts.push(p);
    }
    if (parts.length > 0) return parts.join(', ');
    return clean(tags.GPSAreaInformation) || clean(tags.ImageDescription) || clean(tags.Description) || clean(tags.UserComment) || '';
  }

  let pendingPhotoPreviewLayer = null;

  function clearPendingPhotoPreviewLayer() {
    if (pendingPhotoPreviewLayer && map) {
      map.removeLayer(pendingPhotoPreviewLayer);
      pendingPhotoPreviewLayer = null;
    }
  }

  async function handlePoiAddPhotos(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && (/^image\//i.test(f.type || '') || /\.(jpe?g|png|webp|heic)$/i.test(f.name || '')));
    if (!files.length) return;
    toast(`⏳ Analizando ${files.length} foto(s) y deduciendo ubicación...`, 3000);

    const author = getDefaultAuthorName();
    const fallbackPt = getEffectiveTourStart();
    const geoCache = new Map();
    const staged = [];

    for (const file of files) {
      try {
        const extracted = window.PhotoExifEngine && window.PhotoExifEngine.extractPhotoData
          ? await window.PhotoExifEngine.extractPhotoData(file)
          : null;
        let rawTags = null;
        if (window.exifr && typeof window.exifr.parse === 'function') {
          rawTags = await window.exifr.parse(file, {
            tiff: true, exif: true, gps: true, ifd0: true, xmp: true, iptc: true, mergeOutput: true
          }).catch(() => null);
        }
        const exif = extracted ? extracted.exif : null;
        const thumb = extracted ? extracted.thumbDataUrl : null;
        let lat = exif && exif.hasGps && Number.isFinite(exif.lat) ? exif.lat : (rawTags && Number.isFinite(Number(rawTags.latitude)) ? Number(rawTags.latitude) : null);
        let lon = exif && exif.hasGps && Number.isFinite(exif.lon) ? exif.lon : (rawTags && Number.isFinite(Number(rawTags.longitude)) ? Number(rawTags.longitude) : null);
        if (lat !== null && lon !== null && (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001))) {
          lat = null;
          lon = null;
        }
        let placeName = extractPlaceNameFromExifTags(rawTags || (exif && exif.allFields));
        let approxLocation = false;
        let locSource = 'GPS EXIF';

        if ((lat === null || lon === null) && placeName) {
          const resolved = await geocodeStreetViaNativeOrWeb(placeName, geoCache);
          if (resolved) {
            lat = resolved.lat;
            lon = resolved.lon;
            approxLocation = true;
            locSource = 'Calle (aprox.)';
          }
        }
        if (lat !== null && lon !== null && !placeName) {
          placeName = await reverseGeocodeViaNativeOrWeb(lat, lon);
        }
        if (lat === null || lon === null) {
          lat = fallbackPt.lat;
          lon = fallbackPt.lon;
          approxLocation = true;
          locSource = 'Centro mapa';
        }
        const stamp = (exif && exif.dateFormatted) || formatAutoPhotoStamp((exif && exif.dateIso) || file.lastModified || Date.now());
        const zone = placeName || guessZoneLabelForCoords(lat, lon);
        const cleanFileName = String(file.name || 'Foto').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        const photoDt = new Date((exif && exif.dateIso) || file.lastModified || Date.now());
        const safeDt = Number.isFinite(photoDt.getTime()) ? photoDt : new Date();
        const pad2 = (n) => String(n).padStart(2, '0');
        const yymmddhhmm = `${String(safeDt.getFullYear()).slice(-2)}${pad2(safeDt.getMonth() + 1)}${pad2(safeDt.getDate())}${pad2(safeDt.getHours())}${pad2(safeDt.getMinutes())}`;
        staged.push({
          checked: true,
          fileName: file.name,
          lat: Number(lat.toFixed(6)),
          lon: Number(lon.toFixed(6)),
          approxLocation,
          locSource,
          placeName: zone,
          stamp,
          name: `I${yymmddhhmm}`,
          comment: `📷 ${cleanFileName} · __${zone} · ${stamp}`,
          author,
          photo: thumb,
          exif
        });
      } catch (_) {}
    }

    if (staged.length === 0) {
      toast('⚠ No se pudo leer ninguna de las fotos seleccionadas.');
      return;
    }

    // Show staged photos directly on the map (just like gallery thumbnails) before confirming!
    clearPendingPhotoPreviewLayer();
    if (map) {
      pendingPhotoPreviewLayer = L.layerGroup().addTo(map);
      const latlngs = [];
      staged.forEach((it) => {
        latlngs.push([it.lat, it.lon]);
        const icon = L.divIcon({
          className: 'photo-single-pin',
          html: `<div class="photo-pin-box" style="${it.photo ? `background-image:url('${it.photo}')` : ''};border:2px solid #2563eb"></div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 17]
        });
        L.marker([it.lat, it.lon], { icon, zIndexOffset: 760 })
          .bindTooltip(`${it.name} (${it.locSource})`, { direction: 'top' })
          .addTo(pendingPhotoPreviewLayer);
      });
      if (latlngs.length === 1) {
        map.flyTo(latlngs[0], Math.max(map.getZoom(), 16), { duration: 0.45 });
      } else if (latlngs.length > 1) {
        map.fitBounds(L.latLngBounds(latlngs), { padding: [45, 45], maxZoom: 16 });
      }
    }

    openPendingPhotoPoisModal(staged);
  }

  function openPendingPhotoPoisModal(staged) {
    let overlay = document.getElementById('poiAddPhotosConfirmModal');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'poiAddPhotosConfirmModal';
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '9650';
      document.body.appendChild(overlay);
    }
    const activeRoute = getActiveRoute();
    const renderBody = () => {
      const selCount = staged.filter((x) => x.checked).length;
      overlay.innerHTML = `<div class="modal" style="max-width:440px;max-height:85vh;overflow-y:auto;padding:14px">
        <div class="modal-head" style="margin-bottom:6px">
          <h3 class="modal-title" style="font-size:14px">📷 Confirmar fotos como POI (${selCount}/${staged.length})</h3>
          <button type="button" class="btn btn-ghost btn-sm" id="btnCancelPhotoPoisX">✕</button>
        </div>
        <div style="max-height:240px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;margin:6px 0 10px">
          ${staged
            .map(
              (it, idx) => `<div style="display:flex;align-items:center;gap:7px;padding:5px;border-radius:7px;background:var(--bg-surface-alt);border:1px solid var(--border-subtle)">
                <input type="checkbox" class="staged-photo-chk" data-idx="${idx}" ${it.checked ? 'checked' : ''} />
                ${it.photo ? `<img src="${escapeAttr(it.photo)}" style="width:42px;height:42px;object-fit:cover;border-radius:5px;flex-shrink:0"/>` : `<div style="width:42px;height:42px;display:flex;align-items:center;justify-content:center;background:var(--bg-surface);border-radius:5px">📷</div>`}
                <div style="min-width:0;flex:1">
                  <div style="font-size:11.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(it.comment)}</div>
                  <div class="mono" style="font-size:10px;color:var(--ink-muted)">${escapeHtml(it.locSource)} · ${it.lat.toFixed(5)}, ${it.lon.toFixed(5)}</div>
                  <div style="font-size:10px;color:var(--ink-secondary)">${escapeHtml(it.stamp)}</div>
                </div>
              </div>`
            )
            .join('')}
        </div>
        ${
          activeRoute
            ? `<label class="check-row" style="margin:0 0 10px;font-size:11.5px">
                <input type="checkbox" id="chkAddPhotosAlsoActiveRoute" />
                <span>Incluir también como referencia en «${escapeHtml(activeRoute.name)}»</span>
              </label>`
            : ''
        }
        <div style="display:flex;gap:8px">
          <button type="button" class="btn btn-secondary btn-sm" id="btnCancelPhotoPois" style="flex:1">Cancelar</button>
          <button type="button" class="btn btn-primary btn-sm" id="btnConfirmPhotoPois" style="flex:1" ${selCount === 0 ? 'disabled' : ''}>✓ Crear ${selCount} POI(s)</button>
        </div>
      </div>`;

      const closeAndClear = () => {
        overlay.classList.remove('open');
        clearPendingPhotoPreviewLayer();
      };
      if ($('btnCancelPhotoPoisX')) $('btnCancelPhotoPoisX').onclick = closeAndClear;
      if ($('btnCancelPhotoPois')) $('btnCancelPhotoPois').onclick = closeAndClear;
      overlay.querySelectorAll('.staged-photo-chk').forEach((chk) => {
        chk.addEventListener('change', () => {
          const i = Number(chk.dataset.idx);
          if (staged[i]) staged[i].checked = chk.checked;
          renderBody();
        });
      });
      if ($('btnConfirmPhotoPois')) {
        $('btnConfirmPhotoPois').onclick = () => {
          const alsoActive = Boolean(activeRoute && $('chkAddPhotosAlsoActiveRoute') && $('chkAddPhotosAlsoActiveRoute').checked);
          let created = 0;
          const createdLatLngs = [];
          if (!state.selectedMapPoiUids) state.selectedMapPoiUids = new Set();
          staged.filter((x) => x.checked).forEach((it) => {
            const lp = addPoiToLibrary({
              name: it.name,
              category: 'naturaleza',
              lat: it.lat,
              lon: it.lon,
              description: it.comment,
              author: it.author,
              photo: it.photo,
              exif: it.exif,
              comments: [{ author: it.author, date: it.stamp, text: it.comment }],
              linkedRouteIds: alsoActive && activeRoute ? [activeRoute.id] : []
            });
            if (lp) {
              state.selectedMapPoiUids.add(`lib:${lp.id}`);
              createdLatLngs.push([lp.lat, lp.lon]);
            }
            if (alsoActive && activeRoute && lp) {
              if (!state.userPoisByRoute[activeRoute.id]) state.userPoisByRoute[activeRoute.id] = [];
              state.userPoisByRoute[activeRoute.id].push({
                id: 'u-poi-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
                libraryPoiId: lp.id,
                isLibRef: false,
                isRouteCustom: true,
                name: `I_${getNearestDistKmLabel(activeRoute, lp.lat, lp.lon)}`,
                category: lp.category,
                lat: lp.lat,
                lon: lp.lon,
                description: lp.description || '',
                author: lp.author || getDefaultAuthorName(),
                photo: lp.photo || null,
                exif: lp.exif || null,
                comments: Array.isArray(lp.comments) ? [...lp.comments] : [],
                isUserPoi: true
              });
            }
            created++;
          });
          savePersistedState();
          closeAndClear();
          renderPoisTab();
          renderUnifiedPoisOnMap();
          updateMapSelectionBar();
          if (alsoActive && activeRoute) refreshActiveRouteViews();
          if (map && createdLatLngs.length === 1) {
            map.setView(createdLatLngs[0], Math.max(map.getZoom(), 15));
          } else if (map && createdLatLngs.length > 1) {
            map.fitBounds(L.latLngBounds(createdLatLngs), { padding: [40, 40], maxZoom: 16 });
          }
          toast(`📷 ${created} punto(s) creados, seleccionados y visibles en el mapa.`);
        };
      }
    };
    renderBody();
    overlay.classList.add('open');
  }

  /* --- Merge Nearby POIs Modal --- */
  function openMergePoisModal(anchorUid) {
    const modal = $('mergePoisModal');
    const sel = $('mergeAnchorPoiSelect');
    if (!modal || !sel) return;
    const all = getUnifiedPoisList().filter((x) => x.source !== 'public');
    if (all.length < 2) {
      toast('Necesitas al menos 2 puntos en biblioteca o rutas para fusionar.');
      return;
    }
    sel.innerHTML = all
      .map((it) => `<option value="${escapeAttr(it.uid)}">${escapeHtml(it.name)} (${it.source === 'library' ? 'Bib.' : it.routeName})</option>`)
      .join('');
    if (anchorUid && all.some((x) => x.uid === anchorUid)) sel.value = anchorUid;
    modal.classList.add('open');
    refreshMergeCandidatesList();
  }

  function closeMergePoisModal() {
    if ($('mergePoisModal')) $('mergePoisModal').classList.remove('open');
  }

  function refreshMergeCandidatesList() {
    const sel = $('mergeAnchorPoiSelect');
    const radInp = $('mergeRadiusInput');
    const box = $('mergeCandidatesList');
    const nameInp = $('mergeResultNameInput');
    if (!sel || !box) return;
    const all = getUnifiedPoisList().filter((x) => x.source !== 'public');
    const anchor = all.find((x) => x.uid === sel.value) || all[0];
    if (!anchor) return;
    if (nameInp && !nameInp.value.trim()) nameInp.value = anchor.name.replace(/^__/, '');
    const radM = Math.max(10, Number(radInp ? radInp.value : 150) || 150);
    const nearby = all
      .filter((x) => x.uid !== anchor.uid)
      .map((x) => ({ ...x, dM: window.GPXEngine.haversineMeters(anchor.lat, anchor.lon, x.lat, x.lon) }))
      .filter((x) => x.dM <= radM)
      .sort((a, b) => a.dM - b.dM);

    if (nearby.length === 0) {
      box.innerHTML = `<div style="font-size:11.5px;color:var(--ink-muted);padding:8px">No hay otros puntos a menos de ${radM} m. Aumenta el radio.</div>`;
      return;
    }
    box.innerHTML = nearby
      .map(
        (n) => `<label class="check-row" style="margin:0;padding:5px 7px;border:1px solid var(--border-subtle);border-radius:7px;font-size:11.5px">
          <input type="checkbox" class="merge-cand-chk" value="${escapeAttr(n.uid)}" checked />
          <span><strong>${escapeHtml(n.name)}</strong> <span class="mono" style="color:var(--ink-muted)">(${Math.round(n.dM)} m · ${escapeHtml(n.source === 'library' ? 'Bib.' : n.routeName)})</span></span>
        </label>`
      )
      .join('');
  }

  function confirmMergePois() {
    const sel = $('mergeAnchorPoiSelect');
    const nameInp = $('mergeResultNameInput');
    if (!sel) return;
    const all = getUnifiedPoisList().filter((x) => x.source !== 'public');
    const byUid = new Map(all.map((x) => [x.uid, x]));
    const anchor = byUid.get(sel.value);
    if (!anchor) return;
    const pickedUids = Array.from(document.querySelectorAll('.merge-cand-chk:checked')).map((c) => c.value);
    if (pickedUids.length === 0) {
      toast('Selecciona al menos un punto cercano para fusionar.');
      return;
    }
    const group = [anchor, ...pickedUids.map((u) => byUid.get(u)).filter(Boolean)];
    const routeIdsSet = new Set();
    const photos = [];
    const comments = [];
    const relatedItems = [];
    const seenPhotos = new Set();
    const seenComments = new Set();
    const seenRelated = new Set();

    group.forEach((g) => {
      (g.linkedRoutes || []).forEach((lr) => routeIdsSet.add(lr.id));
      (g.photos || []).forEach((ph) => {
        if (ph && !seenPhotos.has(ph)) {
          seenPhotos.add(ph);
          photos.push(ph);
        }
      });
      (g.comments || []).forEach((cm) => {
        const key = `${cm.author || ''}|${cm.text || ''}`;
        if (cm && cm.text && !seenComments.has(key)) {
          seenComments.add(key);
          comments.push(cm);
        }
      });
      if (g.description && !seenComments.has(`desc|${g.description}`)) {
        seenComments.add(`desc|${g.description}`);
        comments.push({ author: g.author || getDefaultAuthorName(), date: '', text: g.description });
      }
      // Preserve child relatedItems if already merged, or add this point itself
      if (Array.isArray(g.relatedItems) && g.relatedItems.length > 0 && g.source === 'library') {
        g.relatedItems.forEach((ri) => {
          const rk = `${ri.id || ri.name}|${ri.routeId || ''}`;
          if (!seenRelated.has(rk)) {
            seenRelated.add(rk);
            relatedItems.push(ri);
          }
        });
      } else {
        const rk = `${g.id}|${g.routeId || ''}`;
        if (!seenRelated.has(rk)) {
          seenRelated.add(rk);
          relatedItems.push({
            id: g.id,
            name: g.name,
            routeId: g.routeId || (g.linkedRoutes && g.linkedRoutes[0] ? g.linkedRoutes[0].id : null),
            routeName: g.routeName || (g.linkedRoutes && g.linkedRoutes[0] ? g.linkedRoutes[0].name : null),
            lat: g.lat,
            lon: g.lon,
            photo: g.photo || null,
            description: g.description || '',
            comments: Array.isArray(g.comments) ? g.comments : [],
            author: g.author || getDefaultAuthorName()
          });
        }
      }
    });

    // Remove old libraryPois that were merged into the new unified generic library POI
    const mergedLibIds = new Set(group.filter((g) => g.source === 'library').map((g) => g.id));
    state.libraryPois = (state.libraryPois || []).filter((lp) => !mergedLibIds.has(lp.id));

    const finalName = (nameInp && nameInp.value.trim()) || anchor.name;
    addPoiToLibrary({
      name: finalName,
      category: anchor.category || 'naturaleza',
      lat: anchor.lat,
      lon: anchor.lon,
      description: `Punto unificado (${relatedItems.length} puntos · ${routeIdsSet.size} rutas).`,
      author: getDefaultAuthorName(),
      photo: photos[0] || null,
      photos,
      comments,
      linkedRouteIds: Array.from(routeIdsSet),
      relatedItems
    });

    closeMergePoisModal();
    renderPoisTab();
    toast(`🔗 Fusionados ${relatedItems.length} puntos en «${finalName}» (Biblioteca POI).`);
  }

  /* ========================================================================
     Photo Gallery Map Layer (IndexedDB Thumbnails + Zoom Clustering)
     ======================================================================== */

  async function refreshPhotoGalleryDbCount() {
    if (!window.PhotoGalleryEngine) return;
    try {
      const n = await window.PhotoGalleryEngine.countPhotos();
      if ($('galleryDbCountBadge')) $('galleryDbCountBadge').textContent = `${n} fotos`;
    } catch (_) {}
  }

  async function renderPhotoGalleryOnMap() {
    if (!window.PhotoGalleryEngine || !photoGalleryLayerGroup || !map) return;
    if (!state.photoGalleryVisible) {
      photoGalleryLayerGroup.clearLayers();
      return;
    }
    if (!state.photoGalleryCache || state.photoGalleryCache.length === 0) {
      try {
        state.photoGalleryCache = await window.PhotoGalleryEngine.getAllPhotos();
      } catch (_) {
        state.photoGalleryCache = [];
      }
    }
    window.PhotoGalleryEngine.renderClustersOnLayer(L, map, photoGalleryLayerGroup, state.photoGalleryCache, {
      hasActiveRoute: () => Boolean(getActiveRoute())
    });
  }

  async function togglePhotoGalleryOnMap() {
    state.photoGalleryVisible = !state.photoGalleryVisible;
    const mapBtn = $('btnTogglePhotoGalleryMap');
    const poiBtn = $('btnPoiToggleGallery');
    if (mapBtn) mapBtn.classList.toggle('is-active', state.photoGalleryVisible);
    if (poiBtn) {
      poiBtn.classList.toggle('btn-primary', state.photoGalleryVisible);
      poiBtn.classList.toggle('btn-secondary', !state.photoGalleryVisible);
    }
    if (!state.photoGalleryVisible) {
      if (photoGalleryLayerGroup) photoGalleryLayerGroup.clearLayers();
      toast('🖼 Galería de fotos oculta en el mapa.', 1600);
      return;
    }
    state.photoGalleryCache = window.PhotoGalleryEngine ? await window.PhotoGalleryEngine.getAllPhotos() : [];
    if (state.photoGalleryCache.length === 0) {
      toast('🖼 Aún no hay fotos indexadas. Ve a Ajustes → Galería de fotos → Indexar miniaturas.');
      state.photoGalleryVisible = false;
      if (mapBtn) mapBtn.classList.remove('is-active');
      if (poiBtn) {
        poiBtn.classList.remove('btn-primary');
        poiBtn.classList.add('btn-secondary');
      }
      return;
    }
    renderPhotoGalleryOnMap();
    if (window.innerWidth <= 920) closeSidebarPanel();
    toast(`🖼 Mostrando ${state.photoGalleryCache.length} fotos de galería en el mapa.`);
  }

  function getGalleryDateFilterMs() {
    const fromStr = ($('galleryDateFrom') ? $('galleryDateFrom').value : (state.mapSettings.galleryDateFrom || '')).trim();
    const toStr = ($('galleryDateTo') ? $('galleryDateTo').value : (state.mapSettings.galleryDateTo || '')).trim();
    const inc = $('chkGalleryIncremental') ? $('chkGalleryIncremental').checked : Boolean(state.mapSettings.galleryIncremental);
    let fromMs = fromStr ? new Date(fromStr + 'T00:00:00').getTime() : null;
    const toMs = toStr ? new Date(toStr + 'T23:59:59.999').getTime() : null;
    if (inc && state.mapSettings.galleryLastIndexedMs > 0) {
      fromMs = fromMs !== null ? Math.max(fromMs, state.mapSettings.galleryLastIndexedMs) : state.mapSettings.galleryLastIndexedMs;
    }
    return { fromMs, toMs, inc };
  }

  async function collectFilesFromDirHandle(dirHandle, out = []) {
    for await (const entry of dirHandle.values()) {
      if (entry.kind === 'file') {
        const f = await entry.getFile();
        if (f && (/^image\//i.test(f.type || '') || /\.(jpe?g|png|webp|heic)$/i.test(f.name || ''))) {
          out.push(f);
        }
      } else if (entry.kind === 'directory') {
        await collectFilesFromDirHandle(entry, out);
      }
    }
    return out;
  }

  async function handlePickGalleryDirectory() {
    const bridge = getNativeBridge();
    if (bridge && bridge.listAndroidGalleryFolders) {
      const sel = $('galleryAndroidFolderSelect');
      try {
        const data = await callNativeAsync((cbId) => bridge.listAndroidGalleryFolders(cbId), 15000);
        if (data && data.ok && Array.isArray(data.folders) && sel) {
          sel.innerHTML =
            `<option value="">Galería completa (todas las carpetas)</option>` +
            data.folders.map((f) => `<option value="${escapeAttr(f)}">${escapeHtml(f)}</option>`).join('');
          sel.value = state.mapSettings.galleryDir || '';
          sel.style.display = 'block';
          sel.focus();
          return;
        }
      } catch (_) {}
    }

    // Modern desktop Chrome/Edge folder picker
    if (typeof window.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await window.showDirectoryPicker();
        state.mapSettings.galleryDir = dirHandle.name || 'Carpeta seleccionada';
        if ($('settingsGalleryDirInput')) $('settingsGalleryDirInput').value = state.mapSettings.galleryDir;
        savePersistedState();
        const files = await collectFilesFromDirHandle(dirHandle);
        if (files.length > 0) await indexWebPhotoGalleryFiles(files);
        else toast('No se encontraron imágenes en esa carpeta.');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    // Mobile browsers (Samsung Internet, Android Chrome, iOS Safari) ignore webkitdirectory -> use multi-file image picker!
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
    if (isMobile && $('galleryFilesInput')) {
      $('galleryFilesInput').click();
    } else if ($('galleryFolderInput')) {
      $('galleryFolderInput').click();
    } else if ($('galleryFilesInput')) {
      $('galleryFilesInput').click();
    }
  }

  async function handleIndexPhotoGalleryClick() {
    const bridge = getNativeBridge();
    const statusEl = $('galleryIndexStatus');
    const dirFilter = ($('settingsGalleryDirInput') ? $('settingsGalleryDirInput').value : (state.mapSettings.galleryDir || '')).trim();
    const { fromMs, toMs } = getGalleryDateFilterMs();
    if (bridge && bridge.scanAndroidGalleryPhotos) {
      if (statusEl) statusEl.textContent = '⏳ Iniciando escaneo completo de toda la galería Android...';
      let pendingWrites = Promise.resolve();
      let streamedCount = 0;
      let activeScanCbId = null;

      window.__onNativeGalleryBatch = (cbId, payloadJson) => {
        if (activeScanCbId && cbId !== activeScanCbId) return;
        try {
          const b = JSON.parse(payloadJson || '{}');
          const rawPhotos = Array.isArray(b.photos) ? b.photos : [];
          if (rawPhotos.length > 0) {
            const mapped = rawPhotos.map((p) => ({
              ...p,
              dateIso: p.dateMs ? new Date(p.dateMs).toISOString() : new Date().toISOString(),
              dateFormatted: formatAutoPhotoStamp(p.dateMs || Date.now())
            }));
            streamedCount += mapped.length;
            pendingWrites = pendingWrites.then(() => window.PhotoGalleryEngine.putPhotosBatch(mapped)).catch(() => {});
          }
          if (statusEl) {
            const approxTxt = b.approx ? ` (${b.approx} por calle)` : '';
            statusEl.textContent = `⏳ Revisadas ${b.scanned || 0} / ${b.total || '?'} · ${b.found || streamedCount} localizadas${approxTxt}...`;
          }
        } catch (_) {}
      };

      try {
        const data = await callNativeAsync((cbId) => {
          activeScanCbId = cbId;
          bridge.scanAndroidGalleryPhotos(dirFilter, fromMs || 0, toMs || 0, cbId);
        }, 900000);
        await pendingWrites;
        window.__onNativeGalleryBatch = null;
        if (!data || !data.ok) {
          if (statusEl) statusEl.textContent = `⚠ ${(data && data.error) || 'Error escaneando galería'}`;
          toast((data && data.error) || 'Error escaneando galería Android');
          return;
        }
        if (!data.streamed && Array.isArray(data.photos) && data.photos.length > 0) {
          const photos = data.photos.map((p) => ({
            ...p,
            dateIso: p.dateMs ? new Date(p.dateMs).toISOString() : new Date().toISOString(),
            dateFormatted: formatAutoPhotoStamp(p.dateMs || Date.now())
          }));
          await window.PhotoGalleryEngine.putPhotosBatch(photos);
          streamedCount = photos.length;
        }
        state.mapSettings.galleryLastIndexedMs = Date.now();
        savePersistedState();
        state.photoGalleryCache = await window.PhotoGalleryEngine.getAllPhotos();
        refreshPhotoGalleryDbCount();
        if (state.photoGalleryVisible) renderPhotoGalleryOnMap();
        const foundTotal = Number.isFinite(data.found) ? data.found : streamedCount;
        const approxNote = data.approx ? ` · ${data.approx} aprox. por calle` : '';
        if (statusEl) {
          statusEl.textContent = `✓ ${foundTotal} fotos localizadas${approxNote} (${data.scanned || 0} de ${data.total || data.scanned || 0} revisadas).`;
        }
        toast(`🖼 Galería completa indexada: ${foundTotal} fotos${approxNote}.`);
      } catch (err) {
        window.__onNativeGalleryBatch = null;
        if (statusEl) statusEl.textContent = `⚠ ${err.message}`;
      }
      return;
    }
    // Web browser: open folder/gallery picker directly
    await handlePickGalleryDirectory();
  }

  async function indexWebPhotoGalleryFiles(fileList) {
    if (!window.PhotoGalleryEngine) return;
    const statusEl = $('galleryIndexStatus');
    const { fromMs, toMs } = getGalleryDateFilterMs();
    if (statusEl) statusEl.textContent = '⏳ Procesando imágenes y extrayendo GPS / calles EXIF-XMP...';
    const res = await window.PhotoGalleryEngine.indexWebFiles(
      fileList,
      (prog) => {
        const approxTxt = prog.approxCount ? ` (${prog.approxCount} por calle)` : '';
        if (statusEl) statusEl.textContent = `⏳ ${prog.processed}/${prog.total} · ${prog.indexed} localizadas${approxTxt}...`;
      },
      { fromMs, toMs }
    );
    state.mapSettings.galleryLastIndexedMs = Date.now();
    savePersistedState();
    state.photoGalleryCache = await window.PhotoGalleryEngine.getAllPhotos();
    refreshPhotoGalleryDbCount();
    if (state.photoGalleryVisible) renderPhotoGalleryOnMap();
    const dateNote = res.skippedDate ? ` · ${res.skippedDate} fuera de fecha` : '';
    const approxNote = res.approxCount ? ` · ${res.approxCount} aprox. por calle` : '';
    if (statusEl) statusEl.textContent = `✓ ${res.indexed} fotos localizadas${approxNote} (${res.skippedNoGps} sin ubicación${dateNote}).`;
    toast(`🖼 Indexadas ${res.indexed} fotos en la BD local${approxNote}.`);
  }

  function findGalleryPhotoByEncodedId(encId) {
    const id = decodeURIComponent(encId || '');
    return (state.photoGalleryCache || []).find((p) => p.id === id) || null;
  }

  window.__openGalleryPhoto = (encId) => {
    const photo = findGalleryPhotoByEncodedId(encId);
    if (!photo) return;
    const bridge = getNativeBridge();
    if (bridge && bridge.openGalleryPhoto && photo.uri && photo.uri.startsWith('content://')) {
      bridge.openGalleryPhoto(photo.uri);
      return;
    }
    toast(`🖼 ${photo.folder ? photo.folder + '/' : ''}${photo.name} (${photo.dateFormatted || ''})`, 4000);
  };

  async function preloadIndexedGalleryPhotos() {
    if (!window.PhotoGalleryEngine || typeof window.PhotoGalleryEngine.getAllPhotos !== 'function') return [];
    if (Array.isArray(state.photoGalleryCache) && state.photoGalleryCache.length > 0) {
      return state.photoGalleryCache;
    }
    try {
      state.photoGalleryCache = (await window.PhotoGalleryEngine.getAllPhotos()) || [];
      if (state.activeTab === 'pois') renderPoisTab();
    } catch (_) {
      state.photoGalleryCache = [];
    }
    return state.photoGalleryCache;
  }

  function buildGalleryPhotoPoiPayload(photo, targetRoute = null) {
    const zone = (photo.placeName && String(photo.placeName).trim()) || guessZoneLabelForCoords(photo.lat, photo.lon);
    const stamp = photo.dateFormatted || formatAutoPhotoStamp(photo.dateIso);
    const author = getDefaultAuthorName();
    const cleanPhotoFile = String(photo.name || 'Foto galería').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    const placeLine = photo.placeName
      ? ` · 📍 ${photo.placeName}${photo.approxLocation ? ' (ubicación aprox.)' : ''}`
      : '';
    const shortName = targetRoute
      ? `I_${getNearestDistKmLabel(targetRoute, photo.lat, photo.lon)}`
      : formatPhotoCompactCode(photo.dateMs || photo.dateIso || Date.now());
    return {
      name: shortName,
      category: 'naturaleza',
      lat: photo.lat,
      lon: photo.lon,
      sourcePhotoId: photo.id,
      placeName: photo.placeName || '',
      approxLocation: Boolean(photo.approxLocation),
      description: `📷 ${cleanPhotoFile} · __Foto galería · ${stamp}${placeLine}`,
      author,
      photo: photo.viewThumb || photo.pinThumb || null,
      comments: [{
        author,
        date: stamp,
        text: photo.placeName
          ? `📷 ${cleanPhotoFile} · __Foto en ${photo.placeName}${photo.approxLocation ? ' (ubicación aprox.)' : ''} (${stamp})`
          : `📷 ${cleanPhotoFile} · __Foto en ${zone} (${stamp})`
      }]
    };
  }

  window.__addGalleryPhotoToLib = (encId) => {
    const photo = findGalleryPhotoByEncodedId(encId);
    if (!photo) return;
    const payload = buildGalleryPhotoPoiPayload(photo, null);
    addPoiToLibrary(payload);
    toast(`⭐ Foto añadida a Biblioteca POI como «${payload.name}».`);
  };

  window.__addGalleryPhotoToRoute = (encId) => {
    const photo = findGalleryPhotoByEncodedId(encId);
    const active = getActiveRoute();
    if (!photo || !active) return;
    const payload = buildGalleryPhotoPoiPayload(photo, active);
    addPoiToRouteDirect(active, payload);
    toast(`📌 Foto «${payload.name}» añadida a la ruta activa «${active.name}».`);
  };

  window.__previewGalleryPhoto = (encId) => {
    const photo = findGalleryPhotoByEncodedId(encId);
    if (!photo) return;
    if (state.editor && state.editor.active && !state.mapPickMode && state.editor.tool !== 'delete') {
      addGalleryPhotoRefToEditor(photo);
      return;
    }
    let overlay = document.getElementById('galleryLocalPreviewOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'galleryLocalPreviewOverlay';
      overlay.className = 'modal-backdrop';
      overlay.style.zIndex = '9500';
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.classList.remove('open');
      });
      document.body.appendChild(overlay);
    }
    const img = photo.viewThumb || photo.pinThumb || '';
    const hasActive = Boolean(getActiveRoute());
    const placeRow = photo.placeName
      ? `<div style="font-size:11.5px;font-weight:700;color:var(--pine);margin-bottom:4px">📍 ${escapeHtml(photo.placeName)}${photo.approxLocation ? ' <span style="color:var(--ochre)">(ubicación aprox.)</span>' : ''}</div>`
      : '';
    overlay.innerHTML = `<div class="modal" style="max-width:420px;padding:12px">
      <div class="modal-head" style="margin-bottom:8px">
        <h3 class="modal-title" style="font-size:13px;word-break:break-word">🖼 ${escapeHtml(photo.name)}</h3>
        <button type="button" class="btn btn-ghost btn-sm" onclick="document.getElementById('galleryLocalPreviewOverlay').classList.remove('open')">✕</button>
      </div>
      ${img ? `<img src="${img}" alt="${escapeAttr(photo.name)}" style="width:100%;max-height:58vh;object-fit:contain;border-radius:8px;background:#0f172a;display:block;margin-bottom:8px"/>` : ''}
      ${placeRow}
      <div class="mono" style="font-size:11px;color:var(--ink-muted);margin-bottom:8px">
        ${escapeHtml(photo.dateFormatted || '')}${photo.folder ? ` · ${escapeHtml(photo.folder)}` : ''}<br/>
        ${photo.approxLocation ? 'GPS aprox.' : 'GPS'}: ${Number(photo.lat).toFixed(5)}, ${Number(photo.lon).toFixed(5)}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">
        <button type="button" class="btn btn-secondary btn-sm" style="flex:1" onclick="window.__openGalleryPhoto('${encId}')">🖼 Ir a galería</button>
        <button type="button" class="btn btn-primary btn-sm" style="flex:1" onclick="window.__addGalleryPhotoToLib('${encId}')">⭐ Biblioteca</button>
        <button type="button" class="btn btn-primary btn-sm" style="width:100%" onclick="window.__addGalleryPhotoToShortRoute && window.__addGalleryPhotoToShortRoute('${encId}')">🚶 + Ruta corta</button>
        ${hasActive ? `<button type="button" class="btn btn-ochre btn-sm" style="width:100%" onclick="window.__addGalleryPhotoToRoute('${encId}')">📌 Añadir a ruta activa</button>` : ''}
      </div>
    </div>`;
    overlay.classList.add('open');
  };

  function syncMapSettingsUI() {
    const defColor = (state.mapSettings && state.mapSettings.defaultActiveRouteColor) || '#dc2626';
    const distM = (state.mapSettings && state.mapSettings.distanceMarkerMeters) || 1000;
    const ghostOn = Boolean(state.mapSettings && state.mapSettings.showGhostTwin !== false);
    const curMode = (state.mapSettings && state.mapSettings.routeColorMode) || 'solid';
    document.querySelectorAll('[data-settings-color-mode]').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.settingsColorMode || 'solid') === curMode);
    });
    if ($('chkSettingsDistMarkers')) {
      $('chkSettingsDistMarkers').checked = Boolean(state.mapSettings && state.mapSettings.showDistanceMarkers !== false);
    }
    if ($('settingsDefaultRouteColor')) $('settingsDefaultRouteColor').value = defColor;
    document.querySelectorAll('[data-default-color]').forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.defaultColor || '').toLowerCase() === defColor.toLowerCase());
    });
    if ($('settingsDistMarkerMeters')) $('settingsDistMarkerMeters').value = String(distM);
    if ($('chkSettingsDirArrows')) $('chkSettingsDirArrows').checked = Boolean(state.mapSettings && state.mapSettings.showDirectionArrows);
    if ($('chkSettingsGhostTwin')) $('chkSettingsGhostTwin').checked = ghostOn;
    if ($('chkDetailGhostTwin')) $('chkDetailGhostTwin').checked = ghostOn;
    if ($('chkSettingsGpsArrow')) $('chkSettingsGpsArrow').checked = Boolean(state.mapSettings && state.mapSettings.gpsArrowCursor);
    if ($('chkSettingsHeadingLine')) $('chkSettingsHeadingLine').checked = Boolean(state.mapSettings && state.mapSettings.showHeadingLine);
    if ($('settingsGalleryDirInput')) $('settingsGalleryDirInput').value = String((state.mapSettings && state.mapSettings.galleryDir) || '');
    if ($('galleryDateFrom')) $('galleryDateFrom').value = String((state.mapSettings && state.mapSettings.galleryDateFrom) || '');
    if ($('galleryDateTo')) $('galleryDateTo').value = String((state.mapSettings && state.mapSettings.galleryDateTo) || '');
    if ($('chkGalleryIncremental')) $('chkGalleryIncremental').checked = Boolean(state.mapSettings && state.mapSettings.galleryIncremental);
    if ($('chkVisRoutes')) $('chkVisRoutes').checked = state.mapSettings.showRoutesTab !== false;
    if ($('chkVisPoi')) $('chkVisPoi').checked = state.mapSettings.showPoiTab !== false;
    if ($('chkVisActivities')) $('chkVisActivities').checked = state.mapSettings.showActivitiesTab !== false;
    if ($('chkVisGis')) $('chkVisGis').checked = state.mapSettings.showGisTab !== false;
    if ($('chkVisChronology')) $('chkVisChronology').checked = state.mapSettings.showChronologyTab !== false;
    if ($('chkVisGallery')) $('chkVisGallery').checked = state.mapSettings.showGalleryBtn !== false;
  }

  function applyWorkspaceVisibility() {
    const ms = state.mapSettings || {};
    const showRoutes = ms.showRoutesTab !== false;
    const showPoi = ms.showPoiTab !== false;
    const showAct = ms.showActivitiesTab !== false;
    const showGis = ms.showGisTab !== false;
    const showChrono = ms.showChronologyTab !== false;
    const showGallery = ms.showGalleryBtn !== false;

    // 1. Topbar tabs (Ajustes / 'share' is ALWAYS visible)
    const tabVisMap = {
      library: showRoutes,
      detail: showRoutes,
      pois: showPoi,
      activities: showAct,
      gis: showGis,
      crono: showChrono,
      share: true
    };
    document.querySelectorAll('.topbar-tabs .tab-btn[data-tab]').forEach((btn) => {
      const t = btn.dataset.tab;
      if (t in tabVisMap) {
        btn.style.display = tabVisMap[t] ? '' : 'none';
      }
    });

    // 2. Gallery button on map
    const galBtn = $('btnTogglePhotoGalleryMap');
    if (galBtn) galBtn.style.display = showGallery ? '' : 'none';
    if (!showGallery && state.photoGalleryVisible) {
      state.photoGalleryVisible = false;
      if (photoGalleryLayerGroup) photoGalleryLayerGroup.clearLayers();
      if (galBtn) galBtn.classList.remove('is-active');
    }

    // 3. Capas GIS button & layers (when hidden, hide button and all GIS layers)
    const gisVisBtn = $('btnToggleGisVisibility');
    if (gisVisBtn) gisVisBtn.style.display = showGis ? '' : 'none';
    if (window.GisLayersEngine && typeof window.GisLayersEngine.setModuleVisible === 'function') {
      window.GisLayersEngine.setModuleVisible(showGis);
    }
    const poisVisBtn = $('btnTogglePoisVisibility');
    if (poisVisBtn) {
      poisVisBtn.style.display = showRoutes || showPoi ? '' : 'none';
      syncPoisVisibilityBtn();
    }

    // 3b. Chronology layer & bottom tab cleanup if tab hidden
    const cronoBottomTab = $('tabChartCrono');
    if (cronoBottomTab) cronoBottomTab.style.display = showChrono ? '' : 'none';
    if (!showChrono) {
      if (chronologyLayerGroup) chronologyLayerGroup.clearLayers();
      if (state.chartMode === 'crono') {
        setTelemetryMode(showRoutes ? 'elevation' : (showGis && window.GisLayersEngine && window.GisLayersEngine.hasVisibleLayers() ? 'gis' : 'live'), false);
      }
    }

    // 4. Rutas (when hidden: hide Follow & Visualizar buttons, clear active/visible routes, hide alt/vel/hr bottom chart tabs)
    const followBtn = $('btnMapFollowToggle');
    if (followBtn) followBtn.style.display = showRoutes ? '' : 'none';
    const visZoneBtn = $('btnShowVisibleAreaRoutes');
    if (visZoneBtn) visZoneBtn.style.display = showRoutes ? '' : 'none';

    // 4b. Añadir punto only visible if Rutas or POI is visible
    const quickPoiBtn = $('btnMapQuickAddPoi');
    if (quickPoiBtn) quickPoiBtn.style.display = showRoutes || showPoi ? '' : 'none';

    // 4c. Locate GPS button & floating right toolbar ALWAYS remain visible even when all modules are hidden
    const gpsGroup = $('topbarGpsGroup');
    if (gpsGroup) gpsGroup.style.display = '';
    const locateBtn = $('btnMapLocateGps');
    if (locateBtn) locateBtn.style.display = '';

    const routeChartModes = ['elevation', 'speed', 'hr'];
    routeChartModes.forEach((m) => {
      const b = document.querySelector(`.chart-tab[data-chart="${m}"]`);
      if (b) b.style.display = showRoutes ? '' : 'none';
    });

    if (!showRoutes) {
      if (state.follow && state.follow.active) {
        stopFollow();
      }
      if (state.activeRouteId || state.selectedMapRouteIds.size > 0) {
        state.activeRouteId = null;
        state.activeExecutionId = null;
        state.selectedMapRouteIds.clear();
        hideMapRouteInfoCard();
        if (routeLayerGroup) routeLayerGroup.clearLayers();
        if (poiLayerGroup) poiLayerGroup.clearLayers();
        if (executionLayerGroup) executionLayerGroup.clearLayers();
        if (overlayLayerGroup) overlayLayerGroup.clearLayers();
        if (map) map.closePopup();
        renderMultiRoutesOnMap();
        renderRoutesList();
        renderRouteDetail(null);
      }
      if (routeChartModes.includes(state.chartMode)) {
        setTelemetryMode(showGis && window.GisLayersEngine && window.GisLayersEngine.hasVisibleLayers() ? 'gis' : 'live', false);
      }
    }

    // 5. If current active sidebar tab is now hidden, switch to the first visible tab (e.g. Capas or Ajustes)
    if (state.activeTab && tabVisMap[state.activeTab] === false) {
      const preferredOrder = ['gis', 'library', 'pois', 'activities', 'crono', 'share'];
      const fallbackTab = preferredOrder.find((t) => tabVisMap[t]) || 'share';
      switchTab(fallbackTab, false);
    }
  }

  /* ========================================================================
     Chronology Background Engine, Stay Detection & Crono. Tab UI
     ======================================================================== */

  let chronoWebTimerId = null;
  let chronoSampleQueue = Promise.resolve();

  function getLocalDateKey(ts = Date.now()) {
    const d = new Date(ts);
    const valid = isNaN(d.getTime()) ? new Date() : d;
    const y = valid.getFullYear();
    const m = String(valid.getMonth() + 1).padStart(2, '0');
    const day = String(valid.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function shiftLocalDateKey(dateKey, { days = 0, months = 0 } = {}) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ''));
    const base = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0) : new Date();
    if (months) {
      const origDay = base.getDate();
      base.setDate(1);
      base.setMonth(base.getMonth() + months);
      const maxDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
      base.setDate(Math.min(origDay, maxDay));
    }
    if (days) {
      base.setDate(base.getDate() + days);
    }
    return getLocalDateKey(base.getTime());
  }

  function isChronoNightHour(ts = Date.now()) {
    const h = new Date(ts).getHours();
    return h >= 22 || h < 8;
  }

  function getChronoNightKey(ts = Date.now()) {
    const h = new Date(ts).getHours();
    if (h >= 22) return getLocalDateKey(ts);
    if (h < 8) return getLocalDateKey(ts - 12 * 3600000);
    return '';
  }

  function canChronoSampleAt(ts = Date.now()) {
    if (!isChronoNightHour(ts)) return true;
    const ov = (state.chronology && state.chronology.nightOverrideKey) || '';
    return Boolean(ov && ov === getChronoNightKey(ts));
  }

  function getOrCreateChronologyRoute(dateKey) {
    const routeId = `cronologia-${dateKey}`;
    let raw = (state.userRoutes || []).find((r) => r && r.id === routeId);
    if (!raw) {
      raw = {
        id: routeId,
        name: `cronologia_${dateKey}`,
        zone: 'Cronología',
        placeInfo: '',
        activity: 'senderismo',
        difficulty: 'Baja',
        circular: false,
        source: 'Cronología GPS',
        description: `Cronología automática diaria del ${dateKey}.`,
        tips: 'Ruta diaria generada por el modo Cronología en segundo plano.',
        isUserRoute: true,
        isChronology: true,
        chronologyDate: dateKey,
        createdAt: Date.now(),
        track: [],
        pois: [],
        comments: []
      };
      state.userRoutes.unshift(raw);
    }
    raw.isChronology = true;
    raw.chronologyDate = raw.chronologyDate || dateKey;
    return raw;
  }

  async function createOrLinkChronologyStayPoi(stay, rawChronoRoute, durationMin) {
    if (!stay || !rawChronoRoute) return null;
    const fmtHm = (t) => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    const timeRange = `${fmtHm(stay.firstTs)}–${fmtHm(stay.lastTs)}`;
    const stayText = `🕒 Estancia ${timeRange} (${durationMin} min · ${stay.count} lecturas)`;
    const dateKey = stay.dateKey || getLocalDateKey(stay.firstTs);

    let lp = stay.poiId ? (state.libraryPois || []).find((x) => x && x.id === stay.poiId) : null;
    if (!lp) {
      // Only associate an EXISTING Library POI within 100 m — never create a new POI automatically
      let best = null;
      let bestD = Infinity;
      (state.libraryPois || []).forEach((cand) => {
        if (!cand || !Number.isFinite(Number(cand.lat)) || !Number.isFinite(Number(cand.lon))) return;
        const d = window.GPXEngine.haversineMeters(stay.lat, stay.lon, Number(cand.lat), Number(cand.lon));
        if (d <= 100 && d < bestD) {
          bestD = d;
          best = cand;
        }
      });
      if (!best) return null;
      lp = best;
      stay.poiId = lp.id;
    }

    if (!Array.isArray(lp.comments)) lp.comments = [];
    const stayCmt = lp.comments.find((c) => c && c.isChronoStay && c.date === dateKey);
    const updatedLine = lp._placeLabel ? `${stayText} · 📍 ${lp._placeLabel}` : stayText;
    if (stayCmt) {
      stayCmt.text = updatedLine;
    } else {
      lp.comments.unshift({
        author: getDefaultAuthorName(),
        date: dateKey,
        text: updatedLine,
        isChronoStay: true
      });
    }
    lp.updatedAt = Date.now();

    if (!Array.isArray(lp.linkedRouteIds)) lp.linkedRouteIds = [];
    if (!lp.linkedRouteIds.includes(rawChronoRoute.id)) lp.linkedRouteIds.push(rawChronoRoute.id);
    if (!Array.isArray(rawChronoRoute.pois)) rawChronoRoute.pois = [];
    const existingRoutePoi = rawChronoRoute.pois.find((p) => p && p.libraryPoiId === lp.id);
    if (existingRoutePoi) {
      existingRoutePoi.stayEndTs = stay.lastTs;
      existingRoutePoi.stayDurationMin = durationMin;
      existingRoutePoi.isChronoStay = true;
    } else {
      rawChronoRoute.pois.push({
        id: 'rpoi-chrono-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        libraryPoiId: lp.id,
        isLibRef: true,
        isChronoStay: true,
        stayStartTs: stay.firstTs,
        stayEndTs: stay.lastTs,
        stayDurationMin: durationMin,
        name: lp.name,
        category: lp.category || 'naturaleza',
        lat: lp.lat,
        lon: lp.lon
      });
    }
    return lp;
  }

  function processChronologySample(sample, opts = {}) {
    const task = chronoSampleQueue.then(() => processChronologySampleImpl(sample, opts)).catch(() => null);
    chronoSampleQueue = task;
    return task;
  }

  async function processChronologySampleImpl(
    { lat, lon, ele = 5, time = Date.now(), accuracy = 20 } = {},
    { ignoreNightGuard = false } = {}
  ) {
    const nLat = Number(lat);
    const nLon = Number(lon);
    if (!Number.isFinite(nLat) || !Number.isFinite(nLon)) return null;
    const ts = Number.isFinite(Number(time)) ? Number(time) : Date.parse(String(time)) || Date.now();
    if (!ignoreNightGuard && !canChronoSampleAt(ts)) {
      syncChronologyUI();
      return { skipped: 'night', dateKey: getLocalDateKey(ts) };
    }

    const dateKey = getLocalDateKey(ts);
    const rawRoute = getOrCreateChronologyRoute(dateKey);
    if (!Array.isArray(rawRoute.track)) rawRoute.track = [];

    const prevLast = rawRoute.track[rawRoute.track.length - 1];
    const prevTs = prevLast && prevLast.time ? Date.parse(prevLast.time) : 0;
    if (!prevLast || Math.abs(prevTs - ts) >= 1000) {
      rawRoute.track.push({
        lat: Number(nLat.toFixed(6)),
        lon: Number(nLon.toFixed(6)),
        ele: Number((Number.isFinite(Number(ele)) ? Number(ele) : 5).toFixed(1)),
        time: new Date(ts).toISOString()
      });
    }

    if (!state.chronology) state.chronology = { enabled: false, intervalMin: 15, nightOverrideKey: '', lastSampleAt: 0, selectedDate: dateKey, currentStay: null };
    state.chronology.lastSampleAt = Math.max(Number(state.chronology.lastSampleAt) || 0, ts);
    if (!state.chronology.selectedDate) state.chronology.selectedDate = dateKey;

    let stay = state.chronology.currentStay;
    if (
      stay &&
      stay.dateKey === dateKey &&
      Number.isFinite(stay.lat) &&
      Number.isFinite(stay.lon) &&
      window.GPXEngine.haversineMeters(stay.lat, stay.lon, nLat, nLon) <= 85
    ) {
      const nextCount = (Number(stay.count) || 1) + 1;
      stay.lat = (stay.lat * (nextCount - 1) + nLat) / nextCount;
      stay.lon = (stay.lon * (nextCount - 1) + nLon) / nextCount;
      stay.count = nextCount;
      stay.firstTs = Math.min(Number(stay.firstTs) || ts, ts);
      stay.lastTs = Math.max(Number(stay.lastTs) || ts, ts);
    } else {
      stay = {
        dateKey,
        lat: nLat,
        lon: nLon,
        firstTs: ts,
        lastTs: ts,
        count: 1,
        poiId: null
      };
      state.chronology.currentStay = stay;
    }

    const durationMin = Math.max(0, Math.round((stay.lastTs - stay.firstTs) / 60000));
    if (stay.count > 2 || durationMin >= 30) {
      await createOrLinkChronologyStayPoi(stay, rawRoute, durationMin);
    }

    savePersistedState();

    if (
      rawRoute.track.length >= 2 &&
      (rawRoute.track.length <= 4 || rawRoute.track.length % 5 === 0 || !rawRoute.mapThumb)
    ) {
      ensureUserRouteThumbAndPlace(rawRoute, { forceThumb: true });
    }

    renderCategoryChips();
    if (state.activeFilter === '__cronologia') renderRoutesList();
    syncChronologyUI();
    if (state.activeTab === 'crono') {
      renderChronologyPanel();
    }
    if (state.chartMode === 'crono') {
      renderChronologyBottomBar();
    }
    if (state.activeTab === 'crono' || state.chartMode === 'crono') {
      if ((state.chronology.selectedDate || dateKey) === dateKey) {
        renderChronologyDayOnMap(dateKey, false);
      }
    }
    return { dateKey, routeId: rawRoute.id, stayCount: stay.count, durationMin, poiId: stay.poiId || null };
  }

  function startOrStopWebChronoTimer() {
    if (chronoWebTimerId) {
      clearInterval(chronoWebTimerId);
      chronoWebTimerId = null;
    }
    if (!state.chronology || !state.chronology.enabled) return;
    if (getNativeBridge() && typeof getNativeBridge().startNativeChronology === 'function') return;
    chronoWebTimerId = setInterval(() => {
      if (!state.chronology || !state.chronology.enabled) return;
      const now = Date.now();
      if (!canChronoSampleAt(now)) {
        syncChronologyUI();
        return;
      }
      const intervalMs = Math.max(1, Number(state.chronology.intervalMin) || 15) * 60000;
      const lastAt = Number(state.chronology.lastSampleAt) || 0;
      if (now - lastAt >= intervalMs - 2000) {
        captureChronologySampleNow({ silent: true, ignoreNightGuard: false });
      }
    }, 30000);
  }

  async function captureChronologySampleNow({ silent = false, ignoreNightGuard = true } = {}) {
    const fix = await locateSingleGpsPosition({ silent, allowCachedLive: true, lowPower: true });
    if (!fix) {
      if (!silent) toast('No se pudo obtener posición aproximada/GPS para Cronología.');
      return null;
    }
    const res = await processChronologySample(
      { lat: fix.lat, lon: fix.lon, ele: fix.ele || 5, time: Date.now(), accuracy: fix.accuracy || 15 },
      { ignoreNightGuard }
    );
    if (!silent && res && res.routeId) {
      toast(`🕒 Punto añadido a ${res.routeId.replace('cronologia-', 'cronologia_')}.`);
    }
    return res;
  }

  function setChronologyEnabled(enabled, { manual = false } = {}) {
    if (!state.chronology) state.chronology = { enabled: false, intervalMin: 15, nightOverrideKey: '', lastSampleAt: 0, selectedDate: getLocalDateKey(), currentStay: null };
    state.chronology.enabled = Boolean(enabled);
    const now = Date.now();
    if (state.chronology.enabled) {
      if (manual && isChronoNightHour(now)) {
        state.chronology.nightOverrideKey = getChronoNightKey(now);
      } else if (!isChronoNightHour(now)) {
        state.chronology.nightOverrideKey = '';
      }
    } else {
      state.chronology.nightOverrideKey = '';
    }
    savePersistedState();

    const bridge = getNativeBridge();
    if (bridge) {
      try {
        if (state.chronology.enabled && bridge.startNativeChronology) {
          bridge.startNativeChronology(
            Math.max(1, Math.min(180, Number(state.chronology.intervalMin) || 15)),
            state.chronology.nightOverrideKey || ''
          );
        } else if (!state.chronology.enabled && bridge.stopNativeChronology) {
          bridge.stopNativeChronology();
        }
      } catch (_) {}
    }
    startOrStopWebChronoTimer();
    syncChronologyUI();
    if (state.activeTab === 'crono') renderChronologyPanel();
    if (state.chronology.enabled && manual && !(bridge && bridge.startNativeChronology)) {
      captureChronologySampleNow({ silent: true, ignoreNightGuard: true });
    }
  }

  function setChronologyIntervalMin(minVal) {
    if (!state.chronology) return;
    const clamped = Math.max(1, Math.min(180, Math.round(Number(minVal) || 15)));
    state.chronology.intervalMin = clamped;
    savePersistedState();
    syncChronologyUI();
    if (state.chronology.enabled) {
      const bridge = getNativeBridge();
      if (bridge && bridge.startNativeChronology) {
        try {
          bridge.startNativeChronology(clamped, state.chronology.nightOverrideKey || '');
        } catch (_) {}
      }
      startOrStopWebChronoTimer();
    }
  }

  async function drainNativeChronologyBuffer() {
    const bridge = getNativeBridge();
    if (!bridge || typeof bridge.drainBufferedChronologyPoints !== 'function') return 0;
    try {
      const rawJson = bridge.drainBufferedChronologyPoints();
      const arr = JSON.parse(rawJson || '[]');
      if (!Array.isArray(arr) || arr.length === 0) return 0;
      arr.sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
      for (const pt of arr) {
        if (!pt || !Number.isFinite(Number(pt.lat)) || !Number.isFinite(Number(pt.lon))) continue;
        await processChronologySample({
          lat: Number(pt.lat),
          lon: Number(pt.lon),
          ele: Number(pt.ele) || 5,
          time: Number(pt.time) || Date.now(),
          accuracy: Number(pt.accuracy) || 20
        });
      }
      return arr.length;
    } catch (_) {
      return 0;
    }
  }

  function syncChronologyUI() {
    const ch = state.chronology || { enabled: false, intervalMin: 15 };
    if ($('chkSettingsChronoEnabled')) $('chkSettingsChronoEnabled').checked = Boolean(ch.enabled);
    if ($('settingsChronoIntervalMin')) $('settingsChronoIntervalMin').value = String(Math.max(1, Math.min(180, Number(ch.intervalMin) || 15)));
    if ($('cronoIntervalMinInput')) $('cronoIntervalMinInput').value = String(Math.max(1, Math.min(180, Number(ch.intervalMin) || 15)));
  }

  function initChronologyEngine() {
    if (!state.chronology) {
      state.chronology = { enabled: false, intervalMin: 15, nightOverrideKey: '', lastSampleAt: 0, selectedDate: getLocalDateKey(), currentStay: null };
    }
    if (!state.chronology.selectedDate) state.chronology.selectedDate = getLocalDateKey();
    syncChronologyUI();
    drainNativeChronologyBuffer();
    if (state.chronology.enabled) {
      const bridge = getNativeBridge();
      if (bridge && bridge.startNativeChronology) {
        try {
          bridge.startNativeChronology(
            Math.max(1, Math.min(180, Number(state.chronology.intervalMin) || 15)),
            state.chronology.nightOverrideKey || ''
          );
        } catch (_) {}
      }
      startOrStopWebChronoTimer();
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        drainNativeChronologyBuffer();
      }
    });
  }

  window.__onNativeChronoPoint = (lat, lon, ele, time, accuracy) => {
    processChronologySample({
      lat: Number(lat),
      lon: Number(lon),
      ele: Number(ele),
      time: Number(time),
      accuracy: Number(accuracy)
    });
  };
  window.__processChronologySample = processChronologySample;

  function renderChronologyDayOnMap(dateKey, fitBounds = true) {
    if (!chronologyLayerGroup || !map) return;
    chronologyLayerGroup.clearLayers();
    if (state.mapSettings && state.mapSettings.showChronologyTab === false) return;
    const key = dateKey || (state.chronology && state.chronology.selectedDate) || getLocalDateKey();
    const route = getRouteById(`cronologia-${key}`);
    if (!route || !Array.isArray(route.track) || route.track.length === 0) return;

    const boundsPts = [];
    if (route.track.length >= 2) {
      const latlngs = route.track.map((p) => {
        boundsPts.push([p.lat, p.lon]);
        return [p.lat, p.lon];
      });
      L.polyline(latlngs, { color: '#ffffff', weight: 7, opacity: 0.55 }).addTo(chronologyLayerGroup);
      L.polyline(latlngs, { color: '#7c3aed', weight: 4.5, opacity: 0.92 }).addTo(chronologyLayerGroup);
    }

    route.track.forEach((p, idx) => {
      if (route.track.length === 1) boundsPts.push([p.lat, p.lon]);
      const hm = p.time ? new Date(p.time).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : `#${idx + 1}`;
      L.circleMarker([p.lat, p.lon], {
        radius: route.track.length === 1 ? 6 : 4,
        color: '#ffffff',
        weight: 1.5,
        fillColor: idx === 0 ? '#16a34a' : idx === route.track.length - 1 ? '#dc2626' : '#7c3aed',
        fillOpacity: 0.95
      })
        .bindTooltip(`🕒 ${key} ${hm}`, { direction: 'top' })
        .addTo(chronologyLayerGroup);
    });

    const cats = (window.SanlucarLibrary && window.SanlucarLibrary.POI_CATEGORIES) || {};
    if (state.poisScreenVisible !== false) (route.pois || []).forEach((p) => {
      if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return;
      boundsPts.push([p.lat, p.lon]);
      const cat = cats[p.category] || { icon: '🕒', color: '#7c3aed' };
      const icon = L.divIcon({
        className: '',
        html: `<div class="poi-marker-pin" style="background:#7c3aed;border:2px solid #fff"><span>${p.photo ? '📷' : cat.icon || '🕒'}</span></div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 30],
        popupAnchor: [0, -28]
      });
      const mk = L.marker([p.lat, p.lon], { icon, zIndexOffset: 650 });
      mk.bindTooltip(`🕒 ${p.name || 'Estancia'}`, { direction: 'top' });
      const uItem = {
        uid: p.libraryPoiId ? `lib:${p.libraryPoiId}` : `route:${route.id}:${p.id}`,
        id: p.libraryPoiId || p.id,
        source: p.libraryPoiId ? 'library' : 'routes',
        routeId: route.id,
        name: p.name || 'Estancia',
        category: p.category || 'naturaleza',
        lat: p.lat,
        lon: p.lon,
        description: p.description || '',
        photo: p.photo || null,
        comments: Array.isArray(p.comments) ? p.comments : [],
        linkedRoutes: [{ id: route.id, name: route.name }],
        relatedItems: []
      };
      mk.bindPopup(() => buildUnifiedPoiPopupHtml(uItem), { maxWidth: 280 });
      mk.addTo(chronologyLayerGroup);
    });

    if (fitBounds && boundsPts.length > 0) {
      if (boundsPts.length >= 2) {
        map.fitBounds(L.latLngBounds(boundsPts), { padding: [40, 40], maxZoom: 16 });
      } else {
        map.setView(boundsPts[0], 15, { animate: true });
      }
    }
  }

  function navigateChronologyDate(nextDate) {
    if (!nextDate) return;
    if (!state.chronology) {
      state.chronology = { enabled: false, intervalMin: 15, nightOverrideKey: '', lastSampleAt: 0, selectedDate: nextDate, currentStay: null };
    }
    state.chronology.selectedDate = nextDate;
    savePersistedState();
    renderChronologyPanel();
    renderChronologyBottomBar();
    renderChronologyDayOnMap(nextDate, true);
  }

  function renderChronologyBottomBar() {
    const panel = $('cronoTelemetryPanel');
    if (!panel) return;
    if (!state.chronology) {
      state.chronology = { enabled: false, intervalMin: 15, nightOverrideKey: '', lastSampleAt: 0, selectedDate: getLocalDateKey(), currentStay: null };
    }
    const ch = state.chronology;
    const selectedDate = ch.selectedDate || getLocalDateKey();
    const chronoRoutes = getAllRoutes().filter((r) => r.isChronology && r.chronologyDate);
    const dayRoute = chronoRoutes.find((r) => r.chronologyDate === selectedDate) || null;
    const summaryText = dayRoute
      ? `${dayRoute.name} · ${(dayRoute.track || []).length} pts · ${(dayRoute.analyzed && dayRoute.analyzed.stats ? dayRoute.analyzed.stats.distanceKm : 0).toFixed(1)} km · ${(dayRoute.pois || []).length} estancias`
      : `cronologia_${selectedDate} · Sin registros`;

    panel.innerHTML = `
      <div class="crono-bottom-wrap">
        <div class="crono-bottom-head">
          <strong style="font-size:12px;color:var(--ink-primary)">🕒 ${escapeHtml(summaryText)}</strong>
          <div class="crono-bottom-actions">
            <button type="button" class="btn btn-primary btn-sm" id="btnBottomCronoFrame" ${dayRoute ? '' : 'disabled'} style="padding:4px 8px;font-size:11px">🗺 Encuadrar</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btnBottomCronoHide" style="padding:4px 8px;font-size:11px">🧹 Ocultar</button>
          </div>
        </div>
        <div class="crono-bottom-nav">
          <button type="button" class="btn btn-secondary btn-sm" id="btnBottomCronoPrevMonth" data-help="Mes anterior">« Mes</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnBottomCronoPrevDay" data-help="Día anterior">‹ Día</button>
          <input type="date" class="input mono" id="bottomCronoDatePicker" value="${escapeAttr(selectedDate)}" aria-label="Fecha cronología" />
          <button type="button" class="btn btn-secondary btn-sm" id="btnBottomCronoToday">Hoy</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnBottomCronoNextDay" data-help="Día posterior">Día ›</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnBottomCronoNextMonth" data-help="Mes posterior">Mes »</button>
        </div>
      </div>
    `;

    if ($('bottomCronoDatePicker')) {
      $('bottomCronoDatePicker').addEventListener('change', (e) => {
        if (e.target.value) navigateChronologyDate(e.target.value);
      });
    }
    if ($('btnBottomCronoToday')) $('btnBottomCronoToday').addEventListener('click', () => navigateChronologyDate(getLocalDateKey()));
    if ($('btnBottomCronoPrevMonth')) $('btnBottomCronoPrevMonth').addEventListener('click', () => navigateChronologyDate(shiftLocalDateKey(selectedDate, { months: -1 })));
    if ($('btnBottomCronoPrevDay')) $('btnBottomCronoPrevDay').addEventListener('click', () => navigateChronologyDate(shiftLocalDateKey(selectedDate, { days: -1 })));
    if ($('btnBottomCronoNextDay')) $('btnBottomCronoNextDay').addEventListener('click', () => navigateChronologyDate(shiftLocalDateKey(selectedDate, { days: 1 })));
    if ($('btnBottomCronoNextMonth')) $('btnBottomCronoNextMonth').addEventListener('click', () => navigateChronologyDate(shiftLocalDateKey(selectedDate, { months: 1 })));
    if ($('btnBottomCronoFrame')) {
      $('btnBottomCronoFrame').addEventListener('click', () => {
        renderChronologyDayOnMap(selectedDate, true);
      });
    }
    if ($('btnBottomCronoHide')) {
      $('btnBottomCronoHide').addEventListener('click', () => {
        if (chronologyLayerGroup) chronologyLayerGroup.clearLayers();
      });
    }
  }

  function renderChronologyPanel() {
    renderChronologyBottomBar();
    const body = $('cronoPanelBody');
    if (!body) return;
    if (!state.chronology) {
      state.chronology = { enabled: false, intervalMin: 15, nightOverrideKey: '', lastSampleAt: 0, selectedDate: getLocalDateKey(), currentStay: null };
    }
    const ch = state.chronology;
    const selectedDate = ch.selectedDate || getLocalDateKey();
    const now = Date.now();
    const isNightPaused = Boolean(ch.enabled && isChronoNightHour(now) && !canChronoSampleAt(now));
    const statusCls = !ch.enabled ? '' : isNightPaused ? 'is-night' : 'is-active';
    const statusTxt = !ch.enabled
      ? '⏸ Inactiva'
      : isNightPaused
        ? '🌙 Reposo nocturno (22–08h)'
        : '🟢 Activa (2º plano)';

    const chronoRoutes = getAllRoutes()
      .filter((r) => r.isChronology && r.chronologyDate)
      .sort((a, b) => String(b.chronologyDate).localeCompare(String(a.chronologyDate)));
    const dayRoute = chronoRoutes.find((r) => r.chronologyDate === selectedDate) || null;
    const cats = (window.SanlucarLibrary && window.SanlucarLibrary.POI_CATEGORIES) || {};

    const chipsHtml = chronoRoutes.length
      ? `<div class="crono-day-chips">
          ${chronoRoutes
            .slice(0, 14)
            .map(
              (r) =>
                `<button type="button" class="crono-day-chip ${r.chronologyDate === selectedDate ? 'active' : ''}" data-crono-chip-date="${escapeAttr(r.chronologyDate)}">${escapeHtml(r.chronologyDate)} (${(r.track || []).length})</button>`
            )
            .join('')}
        </div>`
      : '';

    let dayHtml = '';
    if (!dayRoute) {
      dayHtml = `
        <div class="panel-card" style="text-align:center;color:var(--ink-muted);font-size:12px">
          Sin registros de cronología para el <strong>${escapeHtml(selectedDate)}</strong>.
        </div>`;
    } else {
      const s = dayRoute.analyzed.stats;
      const stayPois = dayRoute.pois || [];
      const stayCardsHtml = stayPois.length
        ? stayPois
            .map((p) => {
              const cat = cats[p.category] || { icon: '🕒', label: 'Estancia' };
              const targetUid = p.libraryPoiId ? `lib:${p.libraryPoiId}` : `route:${dayRoute.id}:${p.id}`;
              const durLabel = p.stayDurationMin ? ` · ${p.stayDurationMin} min` : '';
              return `
                <div class="crono-stay-card">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                    <strong style="font-size:12px;color:var(--ink-primary);word-break:break-word">${cat.icon} ${escapeHtml(p.name)}</strong>
                    <span class="mono" style="font-size:10px;color:var(--ink-muted);flex-shrink:0">${escapeHtml(cat.label)}${escapeHtml(durLabel)}</span>
                  </div>
                  ${p.description ? `<div style="font-size:11px;color:var(--ink-secondary)">${escapeHtml(p.description.slice(0, 140))}</div>` : ''}
                  <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:2px">
                    <button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;font-size:10.5px" data-crono-focus-poi="${escapeAttr(p.lat)},${escapeAttr(p.lon)}">📍 Ver</button>
                    <button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;font-size:10.5px" data-crono-edit-poi="${escapeAttr(targetUid)}">✏️ Editar</button>
                  </div>
                </div>`;
            })
            .join('')
        : `<div style="font-size:11.5px;color:var(--ink-muted);margin-top:4px">Sin estancias largas (&gt; 30 min o &gt; 2 lecturas) todavía en este día.</div>`;

      dayHtml = `
        <div class="panel-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px">
            <strong style="font-size:12.5px">📅 ${escapeHtml(dayRoute.name)}</strong>
            <span class="mono" style="font-size:11px;color:var(--ink-muted)">${(dayRoute.track || []).length} pts · ${s.distanceKm.toFixed(1)} km</span>
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px">
            <button type="button" class="btn btn-primary btn-sm" id="btnCronoFrameDay" style="flex:1">🗺 Encuadrar</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btnCronoOpenDetail" style="flex:1">📋 Ver en Ruta</button>
            <button type="button" class="btn btn-ghost btn-sm" id="btnCronoClearMap">🧹 Ocultar</button>
          </div>
          <div style="font-size:11.5px;font-weight:700;color:var(--ink-primary);margin-top:6px">Estancias y POIs (${stayPois.length})</div>
          <div class="crono-stay-list">${stayCardsHtml}</div>
        </div>`;
    }

    body.innerHTML = `
      <div class="panel-card">
        <div class="crono-status-row">
          <span class="crono-status-pill ${statusCls}">${statusTxt}</span>
          <div style="display:flex;align-items:center;gap:5px">
            <label class="form-label" for="cronoIntervalMinInput" style="margin:0;font-size:10.5px">Cada (m)</label>
            <input class="input mono" id="cronoIntervalMinInput" type="number" min="1" max="180" step="1" value="${Math.max(1, Math.min(180, Number(ch.intervalMin) || 15))}" style="width:58px;font-size:11.5px;padding:3px 6px" />
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn ${ch.enabled ? 'btn-danger' : 'btn-primary'} btn-sm" id="btnCronoToggle" style="flex:1">${ch.enabled ? '⏹ Desactivar' : '▶ Activar cronología'}</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnCronoCaptureNow" data-help="Registra ahora tu posición actual en la cronología de hoy.">📍 Capturar ahora</button>
        </div>
      </div>

      <div class="panel-card">
        <div style="display:flex;gap:6px;align-items:center">
          <input type="date" class="input mono" id="cronoDatePicker" value="${escapeAttr(selectedDate)}" style="flex:1;font-size:12px;padding:5px 8px" />
          <button type="button" class="btn btn-secondary btn-sm" id="btnCronoToday">Hoy</button>
        </div>
        <div class="crono-nav-arrows">
          <button type="button" class="btn btn-secondary btn-sm" id="btnCronoPrevMonth" data-help="Mes anterior">« Mes</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnCronoPrevDay" data-help="Día anterior">‹ Día</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnCronoNextDay" data-help="Día posterior">Día ›</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btnCronoNextMonth" data-help="Mes posterior">Mes »</button>
        </div>
        ${chipsHtml}
      </div>

      ${dayHtml}
    `;

    const navigateDate = (nextDate) => navigateChronologyDate(nextDate);

    if ($('btnCronoToggle')) {
      $('btnCronoToggle').addEventListener('click', () => setChronologyEnabled(!ch.enabled, { manual: true }));
    }
    if ($('btnCronoCaptureNow')) {
      $('btnCronoCaptureNow').addEventListener('click', () => captureChronologySampleNow({ silent: false, ignoreNightGuard: true }));
    }
    if ($('cronoIntervalMinInput')) {
      $('cronoIntervalMinInput').addEventListener('change', (e) => setChronologyIntervalMin(e.target.value));
    }
    if ($('cronoDatePicker')) {
      $('cronoDatePicker').addEventListener('change', (e) => {
        if (e.target.value) navigateDate(e.target.value);
      });
    }
    if ($('btnCronoToday')) $('btnCronoToday').addEventListener('click', () => navigateDate(getLocalDateKey()));
    if ($('btnCronoPrevMonth')) $('btnCronoPrevMonth').addEventListener('click', () => navigateDate(shiftLocalDateKey(selectedDate, { months: -1 })));
    if ($('btnCronoPrevDay')) $('btnCronoPrevDay').addEventListener('click', () => navigateDate(shiftLocalDateKey(selectedDate, { days: -1 })));
    if ($('btnCronoNextDay')) $('btnCronoNextDay').addEventListener('click', () => navigateDate(shiftLocalDateKey(selectedDate, { days: 1 })));
    if ($('btnCronoNextMonth')) $('btnCronoNextMonth').addEventListener('click', () => navigateDate(shiftLocalDateKey(selectedDate, { months: 1 })));

    body.querySelectorAll('[data-crono-chip-date]').forEach((chip) => {
      chip.addEventListener('click', () => navigateDate(chip.dataset.cronoChipDate));
    });
    if ($('btnCronoFrameDay')) {
      $('btnCronoFrameDay').addEventListener('click', () => {
        renderChronologyDayOnMap(selectedDate, true);
        if (window.innerWidth <= 920) closeSidebarPanel();
      });
    }
    if ($('btnCronoOpenDetail') && dayRoute) {
      $('btnCronoOpenDetail').addEventListener('click', () => {
        selectRoute(dayRoute.id, true);
        switchTab('detail');
      });
    }
    if ($('btnCronoClearMap')) {
      $('btnCronoClearMap').addEventListener('click', () => {
        if (chronologyLayerGroup) chronologyLayerGroup.clearLayers();
      });
    }
    body.querySelectorAll('[data-crono-focus-poi]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const parts = String(btn.dataset.cronoFocusPoi || '').split(',').map(Number);
        if (map && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
          renderChronologyDayOnMap(selectedDate, false);
          map.flyTo([parts[0], parts[1]], Math.max(map.getZoom(), 16), { duration: 0.4 });
          if (window.innerWidth <= 920) closeSidebarPanel();
        }
      });
    });
    body.querySelectorAll('[data-crono-edit-poi]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.dataset.cronoEditPoi;
        const item = getUnifiedPoisList().find((x) => x.uid === uid);
        if (item) openUnifiedPoiForEdit(item);
      });
    });
  }

  /* ========================================================================
     Bootstrap
     ======================================================================== */

  async function init() {
    loadPersistedState();
    initMap();

    chart = new window.TelemetryChart($('telemetryChart'), $('chartTooltip'), {
      onHover: (pt) => {
        if (!hoverMarker) {
          const icon = L.divIcon({ className: '', html: '<div class="chart-hover-dot"></div>', iconSize: [14, 14], iconAnchor: [7, 7] });
          hoverMarker = L.marker([pt.lat, pt.lon], { icon, interactive: false, zIndexOffset: 800 }).addTo(liveLayerGroup);
        } else {
          hoverMarker.setLatLng([pt.lat, pt.lon]);
        }
      },
      onLeave: () => {
        if (hoverMarker) { liveLayerGroup.removeLayer(hoverMarker); hoverMarker = null; }
      },
      onClickPoint: (pt) => map.panTo([pt.lat, pt.lon]),
      onZoomChange: (z) => syncChartZoomUI(z)
    });

    bindGlobalEvents();
    initLongPressHelpBubbles();
    initNativeAndroidUI();
    syncTopbarTabHighlight();
    updateThemeToggleLabel();
    syncGpsSettingsUI();
    syncMapSettingsUI();
    syncUserProfileUI();
    syncAdvFilterInputs();
    updateBleHrUI();
    refreshBleDevicesList();
    syncChartZoomUI(1);
    renderOfflineSettingsPanel();
    updateHiddenOriginInfo();
    renderLiveTelemetryDrawer();
    renderCategoryChips();

    const available = getAllRoutes();
    const normalAvailable = available.filter((r) => !r.isChronology);
    const showRoutesAtInit = state.mapSettings.showRoutesTab !== false;
    let initialId = showRoutesAtInit && normalAvailable.length > 0 ? normalAvailable[0].id : null;
    const shared = await window.GPXEngine.parseShareHash(window.location.hash);
    if (shared) {
      if (shared.type === 'id' && getRouteById(shared.id)) {
        initialId = shared.id;
        if (shared.extras) {
          if (shared.extras.pois.length) state.userPoisByRoute[initialId] = [...(state.userPoisByRoute[initialId] || []), ...shared.extras.pois];
          if (shared.extras.comments.length) state.userCommentsByRoute[initialId] = [...shared.extras.comments, ...(state.userCommentsByRoute[initialId] || [])];
          savePersistedState();
          toast('Ruta y puntos compartidos cargados desde el enlace.');
        }
      } else if (shared.type === 'route' && shared.route) {
        state.userRoutes.unshift(shared.route);
        savePersistedState();
        initialId = shared.route.id;
        toast(`Ruta compartida cargada: ${shared.route.name}`);
        ensureUserRouteThumbAndPlace(shared.route);
      }
    }

    if (initialId && showRoutesAtInit) {
      selectRoute(initialId, true);
    } else {
      renderRoutesList();
      renderRouteDetail(null);
    }

    applyWorkspaceVisibility();
    setTimeout(checkRecoverRecordingDraft, 450);
    setTimeout(backfillMissingUserRouteThumbs, 2500);
    preloadIndexedGalleryPhotos();
    initChronologyEngine();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
