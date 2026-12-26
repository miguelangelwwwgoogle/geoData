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
  const BATTERY_SERVICE_UUID = 0x180f;
  const BATTERY_LEVEL_UUID = 0x2a19;

  // Standard + Legacy chest strap & sports watch GATT service UUIDs
  // (Polar H7/H10/OH1, Garmin HRM, Suunto, Wahoo, Decathlon, Coospo, Magene, Mi Band/Amazfit/Huami, Nordic UART)
  const LEGACY_OPTIONAL_SERVICES = [
    HR_SERVICE_UUID,
    BATTERY_SERVICE_UUID,
    0x180a, // Device Information
    0x1816, // Cycling Speed & Cadence
    0x1814, // Running Speed & Cadence
    0x1818, // Cycling Power
    0x1826, // Fitness Machine (FTMS)
    '0000fee0-0000-1000-8000-00805f9b34fb', // Xiaomi / Huami / Amazfit Mi Band legacy
    '0000fee1-0000-1000-8000-00805f9b34fb', // Huami auth / control
    'fb005c80-02e7-f387-1cad-8acd2d8df0c8', // Polar PMD / legacy
    '6217ff4b-fb31-1140-ad5a-a45545d7ecf3', // Polar legacy control
    '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART (legacy sports bands)
    'a026ee01-0a7d-4ab3-97fa-f1500f9feb8b'  // Wahoo legacy
  ];

  let bleDevice = null;
  let bleChar = null;
  let bleListener = null;
  let bleBatteryPct = null;
  let bleProtocol = 'BLE';
  let serialPort = null;
  let serialReader = null;

  function isBleSupported() {
    return typeof navigator !== 'undefined' && Boolean(navigator.bluetooth && navigator.bluetooth.requestDevice);
  }

  function isSerialSupported() {
    return typeof navigator !== 'undefined' && Boolean(navigator.serial && navigator.serial.requestPort);
  }

  function parseHeartRateValue(dataView) {
    if (!dataView || dataView.byteLength < 1) return null;
    // Some very old chest straps emit a raw 1-byte BPM value
    if (dataView.byteLength === 1) {
      const v = dataView.getUint8(0);
      return v >= 30 && v <= 240 ? v : null;
    }
    const flags = dataView.getUint8(0);
    const is16Bit = (flags & 0x01) !== 0;
    if (is16Bit && dataView.byteLength >= 3) {
      return dataView.getUint16(1, true);
    }
    return dataView.getUint8(1);
  }

  function parseLegacyPayloadBpm(dataView) {
    if (!dataView || dataView.byteLength < 1) return null;
    // Try standard BLE HR format first
    const std = parseHeartRateValue(dataView);
    if (Number.isFinite(std) && std >= 35 && std <= 230) return std;
    // Try ASCII / NMEA / Zephyr / Polar serial-like text packets inside Nordic UART
    try {
      const bytes = new Uint8Array(dataView.buffer, dataView.byteOffset, dataView.byteLength);
      const txt = new TextDecoder().decode(bytes);
      const m = txt.match(/(?:HR|BPM|FC)[^0-9]{0,4}(\d{2,3})/i) || txt.match(/\b(1?\d{2}|2[0-3]\d)\b/);
      if (m) {
        const v = parseInt(m[1], 10);
        if (v >= 35 && v <= 230) return v;
      }
    } catch (_) {}
    return null;
  }

  async function getAvailableBleDevices() {
    if (typeof navigator === 'undefined' || !navigator.bluetooth || !navigator.bluetooth.getDevices) {
      return [];
    }
    try {
      const list = await navigator.bluetooth.getDevices();
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  async function requestBleDevice(options = {}) {
    if (!isBleSupported()) {
      throw new Error('Este navegador no soporta Web Bluetooth (usa Chrome o Samsung Internet en Android).');
    }
    const useAll = Boolean(options.acceptAll || options.includeLegacy !== false);
    if (useAll) {
      return navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: LEGACY_OPTIONAL_SERVICES
      });
    }
    return navigator.bluetooth.requestDevice({
      filters: [{ services: [HR_SERVICE_UUID] }],
      optionalServices: LEGACY_OPTIONAL_SERVICES
    });
  }

  async function connectHeartRateMonitor(onBpm, onDisconnect, options = {}) {
    if (!isBleSupported()) {
      throw new Error('Este navegador no soporta Web Bluetooth (usa Chrome o Samsung Internet en Android).');
    }
    await disconnectHeartRateMonitor();

    let device = options.existingDevice || null;
    if (!device) {
      device = await requestBleDevice(options);
    }

    bleDevice = device;
    bleBatteryPct = null;
    bleProtocol = 'BLE 0x180D';
    if (onDisconnect) {
      device.addEventListener('gattserverdisconnected', () => {
        bleChar = null;
        bleListener = null;
        bleBatteryPct = null;
        onDisconnect(device.name || 'Sensor BLE');
      });
    }

    const server = await device.gatt.connect();

    // Optional battery level read (chest straps & watches)
    try {
      const battSvc = await server.getPrimaryService(BATTERY_SERVICE_UUID);
      const battChar = await battSvc.getCharacteristic(BATTERY_LEVEL_UUID);
      const battVal = await battChar.readValue();
      if (battVal && battVal.byteLength >= 1) {
        const pct = battVal.getUint8(0);
        if (pct >= 0 && pct <= 100) bleBatteryPct = pct;
      }
    } catch (_) {}

    let characteristic = null;
    let useLegacyParser = false;

    // 1. Standard BLE Heart Rate Service (0x180D / 0x2A37) — supported by Polar, Garmin, Suunto, Wahoo, Decathlon, Mi Band, etc.
    try {
      const service = await server.getPrimaryService(HR_SERVICE_UUID);
      characteristic = await service.getCharacteristic(HR_MEASUREMENT_UUID);
      bleProtocol = 'BLE FC (0x180D)';
    } catch (_) {
      // 2. Fallback scan across primary services for legacy / proprietary watches & chest straps
      if (server.getPrimaryServices) {
        try {
          const svcs = await server.getPrimaryServices();
          for (const svc of svcs) {
            try {
              const chars = await svc.getCharacteristics();
              const hrChar = chars.find((c) => {
                const u = String(c.uuid || '').toLowerCase();
                return (
                  u.includes('2a37') ||
                  u.includes('2ad2') ||
                  u.includes('2acd') ||
                  u.includes('2ace') ||
                  u.includes('6e400003')
                );
              });
              if (hrChar && (hrChar.properties.notify || hrChar.properties.indicate)) {
                characteristic = hrChar;
                useLegacyParser = !String(hrChar.uuid || '').toLowerCase().includes('2a37');
                bleProtocol = 'BLE Legacy';
                break;
              }
            } catch (_) {}
          }
        } catch (_) {}
      }
    }

    if (!characteristic) {
      try {
        if (device.gatt && device.gatt.connected) device.gatt.disconnect();
      } catch (_) {}
      bleDevice = null;
      throw new Error(
        `«${device.name || 'Dispositivo Bluetooth'}» no expone servicio de pulso BLE (0x180D ni legacy). En relojes/pulseras antiguas activa «Compartir FC / Broadcast HR» o usa «Clásico SPP».`
      );
    }

    bleChar = characteristic;
    bleListener = (event) => {
      const bpm = useLegacyParser
        ? parseLegacyPayloadBpm(event.target.value)
        : parseHeartRateValue(event.target.value);
      if (Number.isFinite(bpm) && bpm >= 30 && bpm <= 240 && onBpm) {
        onBpm(bpm, Date.now());
      }
    };
    characteristic.addEventListener('characteristicvaluechanged', bleListener);
    await characteristic.startNotifications();

    return {
      name: device.name || 'Sensor / Reloj BLE',
      id: device.id || '',
      protocol: bleProtocol,
      batteryPct: bleBatteryPct
    };
  }

  /**
   * Classic Bluetooth SPP (Serial Port Profile) support via Web Serial for older
   * Polar WearLink+ Bluetooth / Zephyr HxM / legacy Bluetooth 2.1/3.0 chest straps.
   */
  async function connectClassicSerialHr(onBpm, onDisconnect) {
    if (!isSerialSupported()) {
      throw new Error('Bluetooth Clásico SPP (Web Serial) solo está disponible en Chrome/Edge de escritorio.');
    }
    await disconnectHeartRateMonitor();
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 115200 });
    serialPort = port;
    bleProtocol = 'Bluetooth Clásico SPP';
    bleBatteryPct = null;

    const info = port.getInfo ? port.getInfo() : {};
    const name = info.usbProductId ? `Sensor SPP (${info.usbProductId})` : 'Cinta / Reloj BT Clásico (SPP)';

    const reader = port.readable.getReader();
    serialReader = reader;

    (async () => {
      let buf = [];
      try {
        while (serialPort === port) {
          const { value, done } = await reader.read();
          if (done) break;
          if (!value || !value.length) continue;
          // 1. Check Polar WearLink+ BT frame (0xFE, len, 0xFF-len, seq, status, HR...)
          for (let i = 0; i < value.length; i++) {
            buf.push(value[i]);
            if (buf.length > 128) buf.shift();
          }
          const feIdx = buf.indexOf(0xfe);
          if (feIdx >= 0 && buf.length >= feIdx + 6) {
            const frameLen = buf[feIdx + 1];
            if (frameLen >= 6 && frameLen <= 16 && buf[feIdx + 2] === (255 - frameLen)) {
              const hr = buf[feIdx + 5];
              if (hr >= 35 && hr <= 230 && onBpm) onBpm(hr, Date.now());
              buf = buf.slice(feIdx + frameLen);
              continue;
            }
          }
          // 2. Check Zephyr HxM frame (STX 0x02, MsgID 0x26, DLC 55, ..., HR at offset 12)
          const stxIdx = buf.indexOf(0x02);
          if (stxIdx >= 0 && buf.length >= stxIdx + 14 && buf[stxIdx + 1] === 0x26) {
            const hr = buf[stxIdx + 12];
            if (hr >= 35 && hr <= 230 && onBpm) onBpm(hr, Date.now());
            buf = buf.slice(stxIdx + 14);
            continue;
          }
          // 3. Fallback ASCII HR line
          const bpm = parseLegacyPayloadBpm(new DataView(value.buffer, value.byteOffset, value.byteLength));
          if (Number.isFinite(bpm) && onBpm) onBpm(bpm, Date.now());
        }
      } catch (_) {
      } finally {
        if (serialPort === port) {
          serialPort = null;
          serialReader = null;
          if (onDisconnect) onDisconnect(name);
        }
      }
    })();

    return { name, id: 'serial-spp', protocol: bleProtocol, batteryPct: null };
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
    try {
      if (serialReader) {
        await serialReader.cancel().catch(() => {});
        serialReader.releaseLock();
      }
      if (serialPort) {
        await serialPort.close().catch(() => {});
      }
    } catch (_) {}
    bleDevice = null;
    bleChar = null;
    bleListener = null;
    bleBatteryPct = null;
    serialReader = null;
    serialPort = null;
  }

  function isBleConnected() {
    return Boolean((bleDevice && bleDevice.gatt && bleDevice.gatt.connected) || serialPort);
  }

  function getBleDeviceName() {
    if (bleDevice) return bleDevice.name || 'Sensor BLE';
    if (serialPort) return 'Sensor BT Clásico (SPP)';
    return null;
  }

  function getBleBatteryPct() {
    return bleBatteryPct;
  }

  function getBleProtocol() {
    return bleProtocol;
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
   * User Biometrics & Sports Physiology Helpers (Tanaka FCmax, Keytel Calories, Banister TRIMP, BMI/BMR)
   */
  function normalizeUserProfile(profile) {
    const p = profile && typeof profile === 'object' ? profile : {};
    const weightKg = Math.max(30, Math.min(220, Number(p.weightKg) || 85));
    const age = Math.max(12, Math.min(95, Number(p.age) || 57));
    const heightCm = Math.max(120, Math.min(230, Number(p.heightCm) || 175));
    const gender = p.gender === 'F' || p.gender === 'O' ? p.gender : 'M';
    const restHr = Math.max(38, Math.min(110, Number(p.restHr) || 60));
    const rawMaxManual = Number(p.maxHrManual);
    const maxHrManual = Number.isFinite(rawMaxManual) && rawMaxManual >= 120 && rawMaxManual <= 230
      ? Math.round(rawMaxManual)
      : null;
    const rawLthr = Number(p.lthr);
    const lthr = Number.isFinite(rawLthr) && rawLthr >= 100 && rawLthr <= 215
      ? Math.round(rawLthr)
      : null;
    const rawGear = p.gearWeightKg !== undefined && p.gearWeightKg !== '' && p.gearWeightKg !== null
      ? Number(p.gearWeightKg)
      : NaN;
    const gearWeightKg = Number.isFinite(rawGear) && rawGear >= 0 && rawGear <= 40
      ? Number(rawGear.toFixed(1))
      : null;
    return { weightKg, age, heightCm, gender, restHr, maxHrManual, lthr, gearWeightKg };
  }

  function getUserMaxHr(profile) {
    const p = normalizeUserProfile(profile);
    if (p.maxHrManual) return p.maxHrManual;
    // Tanaka (2001) formula: more accurate than 220-age across adult ages
    return Math.round(208 - 0.7 * p.age);
  }

  function computeProfileSummary(profile) {
    const p = normalizeUserProfile(profile);
    const maxHr = getUserMaxHr(p);
    const hM = p.heightCm / 100;
    const bmi = Number((p.weightKg / (hM * hM)).toFixed(1));
    // Mifflin-St Jeor BMR
    const bmr = Math.round(
      10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.gender === 'F' ? -161 : p.gender === 'O' ? -78 : 5)
    );
    return { ...p, maxHr, bmi, bmr };
  }

  function computeBiometricActivityMetrics(profile, opts = {}) {
    const p = normalizeUserProfile(profile);
    const userMaxHr = getUserMaxHr(p);
    const durMin = Math.max(0.5, (Number(opts.durationSec) || 0) / 60);
    const distKm = Math.max(0, Number(opts.distanceKm) || 0);
    const ascentM = Math.max(0, Number(opts.ascentM) || 0);
    const spd = Math.max(0, Number(opts.avgSpeedKmh) || 0);
    const avgHr = Number.isFinite(Number(opts.avgHr)) && Number(opts.avgHr) > 35 ? Number(opts.avgHr) : null;
    const act = String(opts.activity || 'senderismo').toLowerCase();

    // 1. Physiological Calories: Keytel (2005) HR-based equation when HR exists, else METs + elevation
    let calories = 0;
    if (avgHr) {
      let kcalPerMin;
      if (p.gender === 'F') {
        kcalPerMin = (-20.4022 + 0.4472 * avgHr - 0.1263 * p.weightKg + 0.074 * p.age) / 4.184;
      } else {
        kcalPerMin = (-55.0969 + 0.6309 * avgHr + 0.1988 * p.weightKg + 0.2017 * p.age) / 4.184;
      }
      calories = Math.max(Math.round(durMin * 2.5), Math.round(Math.max(1.5, kcalPerMin) * durMin));
    } else {
      let met = 4.5;
      if (act === 'bici' || act === 'ciclismo') {
        met = spd >= 24 ? 10.0 : spd >= 19 ? 8.0 : spd >= 14 ? 6.2 : 4.8;
      } else if (act === 'correr' || spd >= 7.5) {
        met = spd >= 12 ? 11.5 : spd >= 9.5 ? 9.8 : 8.2;
      } else {
        met = spd >= 5.5 ? 6.0 : spd >= 4.2 ? 4.8 : 3.6;
      }
      // Elevation gain adds ~0.008 kcal per kg per meter climbed (mechanical efficiency ~25%)
      const climbKcal = ascentM * p.weightKg * 0.0095;
      calories = Math.round(((met * 3.5 * p.weightKg) / 200) * durMin + climbKcal);
    }

    // 2. Banister TRIMP (Training Impulse) when HR available, else session-effort estimate
    let trimp = null;
    let pctMaxHr = null;
    if (avgHr) {
      const hrMaxEff = Math.max(userMaxHr, Number(opts.maxHr) || 0);
      pctMaxHr = Math.round((avgHr / hrMaxEff) * 100);
      const hrr = Math.max(0.05, Math.min(1.05, (avgHr - p.restHr) / Math.max(40, hrMaxEff - p.restHr)));
      const kExp = p.gender === 'F' ? 1.67 : 1.92;
      const yFactor = p.gender === 'F' ? 0.86 : 0.64;
      trimp = Math.round(durMin * hrr * yFactor * Math.exp(kExp * hrr));
    } else {
      const intensityFactor =
        act === 'bici' ? Math.min(1.5, 0.55 + spd / 35) : Math.min(1.6, 0.5 + spd / 12 + ascentM / Math.max(1000, distKm * 1000) * 3);
      trimp = Math.round(durMin * intensityFactor * 0.85);
    }

    return { calories, trimp, pctMaxHr, userMaxHr };
  }

  /**
   * Compute Heart Rate stats & personalized Z1-Z5 zones (Tanaka FCmax from userProfile or observed maxHr).
   */
  function computeHealthStats(track, existingHealth = null, userProfile = null) {
    const hrPts = [];
    const cadVals = [];
    const pts = Array.isArray(track) ? track : [];
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      if (!pt) continue;
      if (Number.isFinite(pt.hr) && pt.hr > 25 && pt.hr < 245) {
        const tMs = typeof pt.time === 'number' && Number.isFinite(pt.time) ? pt.time : parseTimestampMs(pt.time);
        hrPts.push({ hr: pt.hr, tMs });
      }
      if (Number.isFinite(pt.cad) && pt.cad > 0) cadVals.push(pt.cad);
    }

    const base = existingHealth ? { ...existingHealth } : {};
    if (hrPts.length > 0) {
      let hrSum = 0;
      let maxHr = -Infinity;
      let minHr = Infinity;
      for (let i = 0; i < hrPts.length; i++) {
        const v = hrPts[i].hr;
        hrSum += v;
        if (v > maxHr) maxHr = v;
        if (v < minHr) minHr = v;
      }
      base.avgHr = Math.round(hrSum / hrPts.length);
      base.maxHr = maxHr;
      base.minHr = minHr;
      base.hrSampleCount = hrPts.length;

      const normProf = normalizeUserProfile(userProfile);
      const userMax = getUserMaxHr(normProf);
      const refMax = Math.max(userMax, base.maxHr);
      const lthr = normProf.lthr;
      const zonesSec = [0, 0, 0, 0, 0];
      let totalSec = 0;

      for (let i = 0; i < hrPts.length; i++) {
        let dt = 1;
        if (i > 0 && Number.isFinite(hrPts[i].tMs) && Number.isFinite(hrPts[i - 1].tMs) && hrPts[i].tMs > hrPts[i - 1].tMs) {
          dt = Math.min(30, Math.max(1, (hrPts[i].tMs - hrPts[i - 1].tMs) / 1000));
        } else if (i === 0 && hrPts.length > 1 && Number.isFinite(hrPts[0].tMs) && Number.isFinite(hrPts[1].tMs) && hrPts[1].tMs > hrPts[0].tMs) {
          dt = Math.min(30, Math.max(1, (hrPts[1].tMs - hrPts[0].tMs) / 1000));
        }
        const hr = hrPts[i].hr;
        let zIdx;
        if (lthr) {
          const pctL = hr / lthr;
          if (pctL < 0.81) zIdx = 0;
          else if (pctL < 0.89) zIdx = 1;
          else if (pctL < 0.95) zIdx = 2;
          else if (pctL < 1.0) zIdx = 3;
          else zIdx = 4;
        } else {
          const pct = hr / refMax;
          if (pct < 0.6) zIdx = 0;
          else if (pct < 0.7) zIdx = 1;
          else if (pct < 0.8) zIdx = 2;
          else if (pct < 0.9) zIdx = 3;
          else zIdx = 4;
        }
        zonesSec[zIdx] += dt;
        totalSec += dt;
      }

      if (totalSec > 0) {
        const raw = zonesSec.map((s) => (s / totalSec) * 100);
        const rounded = raw.map((p) => Math.floor(p));
        let rem = 100 - rounded.reduce((a, b) => a + b, 0);
        const order = raw.map((p, idx) => ({ idx, frac: p - Math.floor(p) })).sort((a, b) => b.frac - a.frac);
        for (let k = 0; k < order.length && rem > 0; k++, rem--) rounded[order[k].idx]++;
        base.zonesPct = rounded;
      } else {
        base.zonesPct = [0, 0, 0, 0, 0];
      }
      base.zonesMethod = lthr ? 'lthr' : 'hrmax';
    }

    if (cadVals.length > 0) {
      base.avgCadence = Math.round(cadVals.reduce((s, v) => s + v, 0) / cadVals.length);
    }

    const hasAny = Boolean(
      base.avgHr || base.maxHr || base.minHr || base.calories || base.steps || base.spo2 || base.avgCadence ||
      base.rpe || base.sRpe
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
    const routeName = parsed.name || fileName.replace(/\.tcx$/i, '');
    const detectedAct =
      global.GPXEngine && global.GPXEngine.classifyActivityByMetrics
        ? global.GPXEngine.classifyActivityByMetrics(track, { name: routeName })
        : 'senderismo';
    return {
      id: 'tcx-' + Date.now().toString(36),
      name: routeName,
      zone: 'Mis Rutas',
      activity: detectedAct,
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

  /**
   * Daily Recovery Score (0-100) using adaptive weights based on available signals:
   * - Sleep hours (target 7.5h or 28d baseline)
   * - Resting HR vs 28d baseline (lower is better)
   * - HRV RMSSD vs 28d baseline (higher is better)
   * - PMC TSB freshness (optional)
   */
  function computeRecoveryScore(dailyEntry, historyEntries = [], tsb = null) {
    const entry = dailyEntry && typeof dailyEntry === 'object' ? dailyEntry : {};
    const hist = (Array.isArray(historyEntries) ? historyEntries : []).filter(
      (d) => d && d.date && d.date !== entry.date
    );

    const recent28 = hist
      .slice()
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 28);

    const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
    const baseSleep = avg(recent28.map((d) => Number(d.sleepHours)).filter((v) => v > 1 && v < 18));
    const baseRhr = avg(recent28.map((d) => Number(d.restingHr)).filter((v) => v >= 32 && v <= 120));
    const baseHrv = avg(recent28.map((d) => Number(d.hrvMs)).filter((v) => v >= 5 && v <= 260));

    const parts = [];
    const sleepH = Number(entry.sleepHours);
    if (Number.isFinite(sleepH) && sleepH > 0.5 && sleepH < 18) {
      const target = Math.max(6.8, Math.min(8.5, baseSleep || 7.5));
      const sleepScore = Math.max(20, Math.min(100, Math.round(70 + ((sleepH - target) / 2.0) * 30 + (sleepH >= 7 ? 10 : -5))));
      parts.push({ key: 'sleep', weight: 0.35, score: sleepScore, value: sleepH, baseline: baseSleep });
    }

    const rhr = Number(entry.restingHr);
    if (Number.isFinite(rhr) && rhr >= 32 && rhr <= 120) {
      const refRhr = baseRhr || rhr;
      const diffRhr = rhr - refRhr; // positive = elevated HR (fatigue)
      const rhrScore = Math.max(20, Math.min(100, Math.round(80 - diffRhr * 6)));
      parts.push({ key: 'rhr', weight: 0.25, score: rhrScore, value: rhr, baseline: baseRhr ? Number(baseRhr.toFixed(1)) : null });
    }

    const hrv = Number(entry.hrvMs);
    if (Number.isFinite(hrv) && hrv >= 5 && hrv <= 260) {
      const refHrv = baseHrv || hrv;
      const relHrv = refHrv > 0 ? (hrv - refHrv) / refHrv : 0;
      const hrvScore = Math.max(20, Math.min(100, Math.round(78 + relHrv * 90)));
      parts.push({ key: 'hrv', weight: 0.25, score: hrvScore, value: hrv, baseline: baseHrv ? Number(baseHrv.toFixed(1)) : null });
    }

    if (Number.isFinite(Number(tsb)) && tsb !== null) {
      const tsbVal = Number(tsb);
      const tsbScore = Math.max(20, Math.min(100, Math.round(75 + tsbVal * 1.4)));
      parts.push({ key: 'tsb', weight: 0.15, score: tsbScore, value: Number(tsbVal.toFixed(1)), baseline: null });
    }

    if (!parts.length) {
      return {
        score: null,
        label: 'Sin datos',
        statusClass: 'rec-neu',
        recommendation: 'Sincroniza Health Connect o añade sueño / FC reposo / HRV.',
        components: {},
        baselines: { sleepHours: baseSleep, restingHr: baseRhr, hrvMs: baseHrv }
      };
    }

    const wSum = parts.reduce((a, p) => a + p.weight, 0);
    const score = Math.max(0, Math.min(100, Math.round(parts.reduce((a, p) => a + p.score * (p.weight / wSum), 0))));
    let label = 'Moderado';
    let statusClass = 'rec-warn';
    let recommendation = 'Mantén intensidad controlada hoy (Z1–Z2 o sesión moderada).';
    if (score >= 75) {
      label = 'Óptimo';
      statusClass = 'rec-ok';
      recommendation = 'Buena disponibilidad para una salida exigente o sesión de calidad.';
    } else if (score < 50) {
      label = 'Descanso recomendado';
      statusClass = 'rec-danger';
      recommendation = 'Prioriza recuperación activa, paseo suave o descanso.';
    }

    const components = {};
    parts.forEach((p) => { components[p.key] = p; });
    return {
      score,
      label,
      statusClass,
      recommendation,
      components,
      baselines: {
        sleepHours: baseSleep ? Number(baseSleep.toFixed(1)) : null,
        restingHr: baseRhr ? Number(baseRhr.toFixed(1)) : null,
        hrvMs: baseHrv ? Number(baseHrv.toFixed(1)) : null
      }
    };
  }

  global.HealthEngine = {
    isBleSupported,
    isSerialSupported,
    getAvailableBleDevices,
    requestBleDevice,
    connectHeartRateMonitor,
    connectClassicSerialHr,
    disconnectHeartRateMonitor,
    isBleConnected,
    getBleDeviceName,
    getBleBatteryPct,
    getBleProtocol,
    normalizeUserProfile,
    getUserMaxHr,
    computeProfileSummary,
    computeBiometricActivityMetrics,
    computeRecoveryScore,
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
