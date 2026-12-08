/* ==========================================================================
   Health & Biometrics Engine (Web Bluetooth BLE HR + TCX/GPX/CSV/JSON Merge)
   100% client-side for GitHub Pages.
   Supports:
   - Live BLE Heart Rate sensors (Standard GATT 0x180D / 0x2A37, e.g. Xiaomi Smart Band Pro
     with "Heart Rate Broadcasting / Compartir FC" enabled, chest straps, sports watches)
   - Post-workout merge from TCX, GPX (gpxtpx:hr), CSV (Mi Fitness / Zepp / Takeout),
     or Health Connect JSON exports matched by timestamp
   - Manual summary entry (Avg HR, Max HR, Calories, Steps, SpO2)
   - Heart-rate zone distribution (Z1–Z5)
   ========================================================================== */

(function (global) {
  'use strict';

  const HR_SERVICE_UUID = 0x180d;
  const HR_MEASUREMENT_UUID = 0x2a37;

  let bleDevice = null;
  let bleChar = null;
  let bleListener = null;

  function isBleSupported() {
    return typeof navigator !== 'undefined' && Boolean(navigator.bluetooth && navigator.bluetooth.requestDevice);
  }

  function parseHeartRateValue(dataView) {
    if (!dataView || dataView.byteLength < 2) return null;
    const flags = dataView.getUint8(0);
    const is16Bit = (flags & 0x01) !== 0;
    if (is16Bit && dataView.byteLength >= 3) {
      return dataView.getUint16(1, true);
    }
    return dataView.getUint8(1);
  }

  async function connectHeartRateMonitor(onBpm, onDisconnect) {
    if (!isBleSupported()) {
      throw new Error('Este navegador no soporta Web Bluetooth (usa Chrome o Samsung Internet en Android).');
    }
    await disconnectHeartRateMonitor();

    const device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [HR_SERVICE_UUID] }],
      optionalServices: [HR_SERVICE_UUID]
    });

    bleDevice = device;
    if (onDisconnect) {
      device.addEventListener('gattserverdisconnected', () => {
        bleChar = null;
        bleListener = null;
        onDisconnect(device.name || 'Sensor FC');
      });
    }

    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(HR_SERVICE_UUID);
    const characteristic = await service.getCharacteristic(HR_MEASUREMENT_UUID);

    bleChar = characteristic;
    bleListener = (event) => {
      const bpm = parseHeartRateValue(event.target.value);
      if (Number.isFinite(bpm) && bpm >= 30 && bpm <= 240 && onBpm) {
        onBpm(bpm, Date.now());
      }
    };
    characteristic.addEventListener('characteristicvaluechanged', bleListener);
    await characteristic.startNotifications();

    return { name: device.name || 'Pulsera / Sensor BLE' };
  }

  async function disconnectHeartRateMonitor() {
    try {
      if (bleChar && bleListener) {
        bleChar.removeEventListener('characteristicvaluechanged', bleListener);
        await bleChar.stopNotifications().catch(() => {});
      }
      if (bleDevice && bleDevice.gatt && bleDevice.gatt.connected) {
        bleDevice.gatt.disconnect();
      }
    } catch (_) {}
    bleDevice = null;
    bleChar = null;
    bleListener = null;
  }

  function isBleConnected() {
    return Boolean(bleDevice && bleDevice.gatt && bleDevice.gatt.connected);
  }

  function getBleDeviceName() {
    return bleDevice ? bleDevice.name || 'Sensor BLE' : null;
  }

  /* ========================================================================
     Multi-Format Health Data Parsers (TCX, GPX, CSV, JSON)
     ======================================================================== */

  function parseTimestampMs(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return raw > 1e12 ? raw : raw * 1000;
    }
    const s = String(raw).trim();
    if (/^\d{10}$/.test(s)) return Number(s) * 1000;
    if (/^\d{13}$/.test(s)) return Number(s);
    const ms = Date.parse(s);
    return Number.isFinite(ms) ? ms : null;
  }

  /**
   * Parse Garmin/Strava/Xiaomi TCX XML file.
   * Returns { samples: [{timeMs, lat, lon, ele, hr, cad}], summary: {calories, steps, avgHr, maxHr}, name }
   */
  function parseTCX(xmlText, fallbackName = 'Actividad TCX') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('Archivo TCX no válido.');
    }

    const sportAttr = doc.querySelector('Activity')?.getAttribute('Sport') || '';
    const actId = doc.querySelector('Activity > Id')?.textContent.trim() || '';
    const name = doc.querySelector('Course > Name')?.textContent.trim() || (sportAttr ? `${sportAttr} ${actId.slice(0, 10)}`.trim() : fallbackName);

    let totalCalories = 0;
    doc.querySelectorAll('Lap > Calories').forEach((c) => {
      const v = parseFloat(c.textContent);
      if (Number.isFinite(v)) totalCalories += v;
    });

    const samples = [];
    doc.querySelectorAll('Trackpoint').forEach((tp) => {
      const timeMs = parseTimestampMs(tp.querySelector('Time')?.textContent);
      const lat = parseFloat(tp.querySelector('Position > LatitudeDegrees')?.textContent);
      const lon = parseFloat(tp.querySelector('Position > LongitudeDegrees')?.textContent);
      const ele = parseFloat(tp.querySelector('AltitudeMeters')?.textContent);
      const hr = parseFloat(tp.querySelector('HeartRateBpm > Value')?.textContent);
      const cad = parseFloat(tp.querySelector('Cadence')?.textContent || tp.querySelector('RunCadence')?.textContent);
      if (!Number.isFinite(hr) && !Number.isFinite(lat)) return;
      samples.push({
        timeMs,
        lat: Number.isFinite(lat) ? lat : null,
        lon: Number.isFinite(lon) ? lon : null,
        ele: Number.isFinite(ele) ? ele : null,
        hr: Number.isFinite(hr) && hr > 25 && hr < 245 ? Math.round(hr) : null,
        cad: Number.isFinite(cad) && cad >= 0 ? Math.round(cad) : null
      });
    });

    return {
      name,
      source: 'Importado TCX',
      samples,
      summary: {
        calories: totalCalories > 0 ? Math.round(totalCalories) : null
      }
    };
  }

  /**
   * Parse GPX file specifically for health samples (gpxtpx:hr / hr / cad).
   */
  function parseGpxHealthSamples(xmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('Archivo GPX no válido.');
    }

    const readTagNum = (parent, localNames) => {
      const all = parent.getElementsByTagName('*');
      for (let i = 0; i < all.length; i++) {
        const ln = (all[i].localName || all[i].nodeName || '').toLowerCase().split(':').pop();
        if (localNames.includes(ln)) {
          const v = parseFloat(all[i].textContent);
          if (Number.isFinite(v)) return v;
        }
      }
      return null;
    };

    const samples = [];
    doc.querySelectorAll('trkpt').forEach((pt) => {
      const timeMs = parseTimestampMs(pt.querySelector('time')?.textContent);
      const lat = parseFloat(pt.getAttribute('lat'));
      const lon = parseFloat(pt.getAttribute('lon'));
      const ele = parseFloat(pt.querySelector('ele')?.textContent);
      const ext = pt.querySelector('extensions');
      const hr = ext ? readTagNum(ext, ['hr', 'heartrate', 'heart_rate']) : null;
      const cad = ext ? readTagNum(ext, ['cad', 'cadence']) : null;
      if (hr === null && cad === null) return;
      samples.push({
        timeMs,
        lat: Number.isFinite(lat) ? lat : null,
        lon: Number.isFinite(lon) ? lon : null,
        ele: Number.isFinite(ele) ? ele : null,
        hr: Number.isFinite(hr) && hr > 25 && hr < 245 ? Math.round(hr) : null,
        cad: Number.isFinite(cad) && cad >= 0 ? Math.round(cad) : null
      });
    });

    return {
      source: 'GPX con datos de salud',
      samples,
      summary: {}
    };
  }

  /**
   * Parse CSV exported from Mi Fitness, Zepp, Health Connect or spreadsheet.
   * Auto-detects delimiter (, or ;) and header columns.
   */
  function parseHealthCSV(csvText) {
    const lines = String(csvText || '')
      .replace(/\r/g, '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) throw new Error('Archivo CSV vacío o sin filas de datos.');

    const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : ',';
    const headers = lines[0].split(sep).map((h) => h.replace(/^"|"$/g, '').trim().toLowerCase());

    const findCol = (patterns) => headers.findIndex((h) => patterns.some((p) => h.includes(p)));
    const timeCol = findCol(['time', 'fecha', 'date', 'timestamp', 'hora']);
    const hrCol = findCol(['heart', 'hr', 'bpm', 'puls', 'lpm', 'fc']);
    const cadCol = findCol(['cad', 'step_rate', 'spm']);
    const calCol = findCol(['calor', 'kcal']);
    const stepsCol = findCol(['step', 'paso']);

    if (hrCol === -1 && calCol === -1 && stepsCol === -1) {
      throw new Error('No se encontraron columnas de pulsaciones (hr/bpm/heart_rate), calorías o pasos en el CSV.');
    }

    const samples = [];
    let maxCal = 0;
    let totalSteps = 0;

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(sep).map((c) => c.replace(/^"|"$/g, '').trim());
      const timeMs = timeCol >= 0 ? parseTimestampMs(cols[timeCol]) : null;
      const hr = hrCol >= 0 ? parseFloat(cols[hrCol]) : NaN;
      const cad = cadCol >= 0 ? parseFloat(cols[cadCol]) : NaN;
      const cal = calCol >= 0 ? parseFloat(cols[calCol]) : NaN;
      const st = stepsCol >= 0 ? parseFloat(cols[stepsCol]) : NaN;

      if (Number.isFinite(cal) && cal > maxCal) maxCal = cal;
      if (Number.isFinite(st) && st > 0) totalSteps += st;

      if (Number.isFinite(hr) && hr > 25 && hr < 245) {
        samples.push({
          timeMs,
          hr: Math.round(hr),
          cad: Number.isFinite(cad) && cad >= 0 ? Math.round(cad) : null
        });
      }
    }

    return {
      source: 'CSV Salud / Mi Fitness',
      samples,
      summary: {
        calories: maxCal > 0 ? Math.round(maxCal) : null,
        steps: totalSteps > 0 ? Math.round(totalSteps) : null
      }
    };
  }

  /**
   * Parse Health Connect / Google Takeout / Mi Fitness JSON export.
   */
  function parseHealthJSON(jsonText) {
    const data = JSON.parse(jsonText);
    const samples = [];
    let calories = null;
    let steps = null;

    function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      // Common Health Connect / Mi Fitness shapes: { bpm, time } or { beatsPerMinute, time } or { heart_rate, timestamp }
      const hrVal = Number(node.beatsPerMinute ?? node.bpm ?? node.heart_rate ?? node.heartRate ?? node.hr ?? node.value);
      const tVal = parseTimestampMs(node.time ?? node.timestamp ?? node.startTime ?? node.date);
      if (Number.isFinite(hrVal) && hrVal > 25 && hrVal < 245 && (node.beatsPerMinute !== undefined || node.bpm !== undefined || node.heart_rate !== undefined || node.heartRate !== undefined || node.hr !== undefined)) {
        samples.push({ timeMs: tVal, hr: Math.round(hrVal), cad: null });
      }
      if (Number.isFinite(Number(node.calories ?? node.kcal ?? node.energy?.inKilocalories))) {
        const c = Number(node.calories ?? node.kcal ?? node.energy?.inKilocalories);
        if (c > 0) calories = Math.round((calories || 0) + c);
      }
      if (Number.isFinite(Number(node.steps ?? node.count)) && (node.steps !== undefined || /step/i.test(String(node.type || node.recordType || '')))) {
        const s = Number(node.steps ?? node.count);
        if (s > 0) steps = Math.round((steps || 0) + s);
      }
      if (Array.isArray(node.samples)) node.samples.forEach(walk);
      if (Array.isArray(node.records)) node.records.forEach(walk);
      if (Array.isArray(node.data)) node.data.forEach(walk);
    }
    walk(data);

    if (samples.length === 0 && calories === null && steps === null) {
      throw new Error('No se detectaron pulsaciones, calorías ni pasos en este JSON.');
    }

    return {
      source: 'JSON Salud / Health Connect',
      samples,
      summary: { calories, steps }
    };
  }

  async function parseHealthFile(file) {
    const text = await file.text();
    const lower = (file.name || '').toLowerCase();
    if (lower.endsWith('.tcx')) return parseTCX(text, file.name.replace(/\.tcx$/i, ''));
    if (lower.endsWith('.gpx')) return parseGpxHealthSamples(text);
    if (lower.endsWith('.csv')) return parseHealthCSV(text);
    if (lower.endsWith('.json')) return parseHealthJSON(text);
    // Fallback auto-detect
    const trimmed = text.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) return parseHealthJSON(text);
    if (trimmed.includes('<TrainingCenterDatabase')) return parseTCX(text, file.name);
    if (trimmed.includes('<gpx')) return parseGpxHealthSamples(text);
    return parseHealthCSV(text);
  }

  /**
   * Compute Heart Rate stats & Z1-Z5 zones (based on maxHr or default 190 bpm).
   */
  function computeHealthStats(track, existingHealth = null) {
    const hrVals = [];
    const cadVals = [];
    for (const pt of track || []) {
      if (Number.isFinite(pt.hr) && pt.hr > 25 && pt.hr < 245) hrVals.push(pt.hr);
      if (Number.isFinite(pt.cad) && pt.cad > 0) cadVals.push(pt.cad);
    }

    const base = existingHealth ? { ...existingHealth } : {};
    if (hrVals.length > 0) {
      const sum = hrVals.reduce((s, v) => s + v, 0);
      base.avgHr = Math.round(sum / hrVals.length);
      base.maxHr = Math.max(...hrVals);
      base.minHr = Math.min(...hrVals);
      base.hrSampleCount = hrVals.length;

      // Estimate 5 HR zones relative to reference max (at least 180 or observed maxHr)
      const refMax = Math.max(180, base.maxHr);
      const zones = [0, 0, 0, 0, 0];
      for (const hr of hrVals) {
        const pct = hr / refMax;
        if (pct < 0.6) zones[0]++;
        else if (pct < 0.7) zones[1]++;
        else if (pct < 0.8) zones[2]++;
        else if (pct < 0.9) zones[3]++;
        else zones[4]++;
      }
      base.zonesPct = zones.map((c) => Math.round((c / hrVals.length) * 100));
    }

    if (cadVals.length > 0) {
      base.avgCadence = Math.round(cadVals.reduce((s, v) => s + v, 0) / cadVals.length);
    }

    const hasAny = Boolean(
      base.avgHr || base.maxHr || base.minHr || base.calories || base.steps || base.spo2 || base.avgCadence
    );
    return hasAny ? base : null;
  }

  /**
   * Merge parsed health samples (by timestamp or proportional progress fallback) onto a route track.
   */
  function mergeHealthIntoTrack(track, parsed) {
    const samples = (parsed.samples || []).filter((s) => Number.isFinite(s.hr) || Number.isFinite(s.cad));
    let matchedCount = 0;

    if (samples.length > 0 && Array.isArray(track) && track.length > 0) {
      const timedSamples = samples.filter((s) => Number.isFinite(s.timeMs)).sort((a, b) => a.timeMs - b.timeMs);
      const trackTimes = track.map((pt) => parseTimestampMs(pt.time));
      const hasTrackTimes = trackTimes.some((t) => Number.isFinite(t));

      // Try exact timestamp matching first (within ±120 s)
      if (hasTrackTimes && timedSamples.length > 0) {
        let sIdx = 0;
        for (let i = 0; i < track.length; i++) {
          const t = trackTimes[i];
          if (!Number.isFinite(t)) continue;
          while (sIdx < timedSamples.length - 1 && Math.abs(timedSamples[sIdx + 1].timeMs - t) <= Math.abs(timedSamples[sIdx].timeMs - t)) {
            sIdx++;
          }
          const best = timedSamples[sIdx];
          if (Math.abs(best.timeMs - t) <= 120000) {
            if (Number.isFinite(best.hr)) track[i].hr = best.hr;
            if (Number.isFinite(best.cad)) track[i].cad = best.cad;
            matchedCount++;
          }
        }
      }

      // Fallback: if timestamps didn't overlap (e.g. timezone offset or static route), map proportionally along the track
      if (matchedCount < Math.min(3, track.length)) {
        matchedCount = 0;
        for (let i = 0; i < track.length; i++) {
          const frac = track.length > 1 ? i / (track.length - 1) : 0;
          const s = samples[Math.min(samples.length - 1, Math.round(frac * (samples.length - 1)))];
          if (s) {
            if (Number.isFinite(s.hr)) track[i].hr = s.hr;
            if (Number.isFinite(s.cad)) track[i].cad = s.cad;
            matchedCount++;
          }
        }
      }
    }

    const mergedSummary = computeHealthStats(track, {
      ...(parsed.summary || {}),
      source: parsed.source || 'Datos de salud'
    });

    return { matchedCount, health: mergedSummary };
  }

  /**
   * Build a full standalone route directly from a TCX file that contains GPS coordinates.
   */
  function tcxToRoute(parsed, fileName = 'Actividad TCX') {
    const gpsPts = (parsed.samples || []).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon));
    if (gpsPts.length < 2) {
      throw new Error('Este archivo TCX no contiene suficientes coordenadas GPS para crear una ruta (puedes fusionar sus pulsaciones sobre la ruta activa).');
    }
    const track = gpsPts.map((s) => ({
      lat: Number(s.lat.toFixed(6)),
      lon: Number(s.lon.toFixed(6)),
      ele: Number((s.ele ?? 0).toFixed(1)),
      time: s.timeMs ? new Date(s.timeMs).toISOString() : null,
      ...(Number.isFinite(s.hr) ? { hr: s.hr } : {}),
      ...(Number.isFinite(s.cad) ? { cad: s.cad } : {})
    }));
    const health = computeHealthStats(track, { ...(parsed.summary || {}), source: parsed.source || 'TCX' });
    return {
      id: 'tcx-' + Date.now().toString(36),
      name: parsed.name || fileName.replace(/\.tcx$/i, ''),
      zone: 'Mis Rutas',
      activity: 'senderismo',
      difficulty: 'Media',
      circular: false,
      source: 'Archivo TCX (con salud)',
      description: `Actividad importada desde TCX${health && health.avgHr ? ` · FC media ${health.avgHr} lpm (máx ${health.maxHr} lpm)` : ''}${health && health.calories ? ` · ${health.calories} kcal` : ''}.`,
      tips: 'Puedes visualizar la curva de pulsaciones en la pestaña ❤️ Pulso inferior.',
      isUserRoute: true,
      track,
      health,
      pois: [],
      comments: []
    };
  }

  global.HealthEngine = {
    isBleSupported,
    connectHeartRateMonitor,
    disconnectHeartRateMonitor,
    isBleConnected,
    getBleDeviceName,
    parseTCX,
    parseGpxHealthSamples,
    parseHealthCSV,
    parseHealthJSON,
    parseHealthFile,
    computeHealthStats,
    mergeHealthIntoTrack,
    tcxToRoute
  };
})(window);
