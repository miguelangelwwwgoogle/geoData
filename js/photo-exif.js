/* ==========================================================================
   Photo EXIF Metadata Extractor, Thumbnail Generator & Route GPS Geotagger
   Uses exifr (read full EXIF/GPS/XMP), piexifjs (write real binary JPEG GPS
   EXIF tags) and JSZip (batch download geotagged photos).
   ========================================================================== */

(function (global) {
  'use strict';

  function formatExposure(val) {
    if (!Number.isFinite(val) || val <= 0) return null;
    if (val >= 1) return `${val.toFixed(1)} s`;
    const denom = Math.round(1 / val);
    return `1/${denom} s`;
  }

  function formatDateEs(dateObj) {
    if (!dateObj || Number.isNaN(dateObj.getTime())) return null;
    return dateObj.toLocaleString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  function parseExifDate(val) {
    if (!val) return null;
    if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
    const str = String(val).trim();
    // Standard EXIF format "YYYY:MM:DD HH:MM:SS"
    const m = str.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (m) {
      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
    }
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
      reader.readAsDataURL(file);
    });
  }

  function loadImageElement(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Formato de imagen no soportado por el navegador.'));
      img.src = src;
    });
  }

  /**
   * Create a compact JPEG thumbnail (for POI cards, popups, localStorage & KMZ)
   * capped to maxDim on its longest side and ~20 KB binary (<= 28 000 Base64 chars),
   * and optionally a full-resolution JPEG copy for binary EXIF writing.
   */
  async function createImageVariants(dataUrl, maxThumbDim = 360, thumbQuality = 0.62, maxThumbChars = 28000) {
    const img = await loadImageElement(dataUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;

    const longest = Math.max(width || 1, height || 1);
    const encodeAt = (dim, q) => {
      const scale = longest > dim ? dim / longest : 1;
      const tw = Math.max(1, Math.round(width * scale));
      const th = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, tw, th);
      return canvas.toDataURL('image/jpeg', q);
    };

    let thumbDataUrl = encodeAt(maxThumbDim, thumbQuality);
    if (maxThumbChars > 0 && thumbDataUrl.length > maxThumbChars) {
      const attempts = [
        [maxThumbDim, Math.min(thumbQuality, 0.54)],
        [maxThumbDim, 0.46],
        [Math.min(maxThumbDim, 300), 0.50],
        [Math.min(maxThumbDim, 280), 0.44],
        [Math.min(maxThumbDim, 240), 0.42]
      ];
      for (const [dim, q] of attempts) {
        const candidate = encodeAt(dim, q);
        if (candidate.length < thumbDataUrl.length) thumbDataUrl = candidate;
        if (thumbDataUrl.length <= maxThumbChars) break;
      }
    }

    // Ensure we have a JPEG dataUrl for piexifjs (if input was PNG/WebP)
    let jpegDataUrl = dataUrl;
    if (!/^data:image\/jpe?g/i.test(dataUrl)) {
      const fullCanvas = document.createElement('canvas');
      fullCanvas.width = width;
      fullCanvas.height = height;
      fullCanvas.getContext('2d').drawImage(img, 0, 0);
      jpegDataUrl = fullCanvas.toDataURL('image/jpeg', 0.94);
    }

    return { width, height, thumbDataUrl, jpegDataUrl };
  }

  /**
   * Extract comprehensive EXIF/GPS/Camera metadata + thumbnail from an image File.
   */
  async function extractPhotoData(file) {
    const rawDataUrl = await fileToDataUrl(file);
    let rawTags = {};

    if (global.exifr && typeof global.exifr.parse === 'function') {
      try {
        const parsed = await global.exifr.parse(file, {
          tiff: true,
          exif: true,
          gps: true,
          ifd0: true,
          xmp: true,
          iptc: true,
          mergeOutput: true
        });
        if (parsed && typeof parsed === 'object') {
          rawTags = parsed;
        }
      } catch (err) {
        console.warn('exifr parse warning:', err);
      }
    }

    // Fallback to piexifjs if exifr missed JPEG tags
    if (Object.keys(rawTags).length === 0 && global.piexif && /^data:image\/jpe?g/i.test(rawDataUrl)) {
      try {
        const p = global.piexif.load(rawDataUrl);
        if (p['0th']) {
          rawTags.Make = p['0th'][global.piexif.ImageIFD.Make];
          rawTags.Model = p['0th'][global.piexif.ImageIFD.Model];
          rawTags.DateTime = p['0th'][global.piexif.ImageIFD.DateTime];
        }
        if (p.Exif) {
          rawTags.DateTimeOriginal = p.Exif[global.piexif.ExifIFD.DateTimeOriginal];
          rawTags.ISO = p.Exif[global.piexif.ExifIFD.ISOSpeedRatings];
        }
        if (p.GPS && p.GPS[global.piexif.GPSIFD.GPSLatitude]) {
          const latDms = p.GPS[global.piexif.GPSIFD.GPSLatitude];
          const latRef = p.GPS[global.piexif.GPSIFD.GPSLatitudeRef] || 'N';
          const lonDms = p.GPS[global.piexif.GPSIFD.GPSLongitude];
          const lonRef = p.GPS[global.piexif.GPSIFD.GPSLongitudeRef] || 'E';
          rawTags.latitude = global.piexif.GPSHelper.dmsRationalToDeg(latDms, latRef);
          rawTags.longitude = global.piexif.GPSHelper.dmsRationalToDeg(lonDms, lonRef);
        }
      } catch (_) {
        // ignore non-EXIF image
      }
    }

    const variants = await createImageVariants(rawDataUrl);

    const dateObj =
      parseExifDate(rawTags.DateTimeOriginal) ||
      parseExifDate(rawTags.CreateDate) ||
      parseExifDate(rawTags.DateTime) ||
      (file.lastModified ? new Date(file.lastModified) : null);

    const lat = Number.isFinite(Number(rawTags.latitude)) ? Number(Number(rawTags.latitude).toFixed(6)) : null;
    const lon = Number.isFinite(Number(rawTags.longitude)) ? Number(Number(rawTags.longitude).toFixed(6)) : null;
    const altitude = Number.isFinite(Number(rawTags.GPSAltitude)) ? Number(Number(rawTags.GPSAltitude).toFixed(1)) : null;

    const camera = [rawTags.Make, rawTags.Model]
      .filter(Boolean)
      .map((s) => String(s).trim())
      .filter((v, i, arr) => i === 0 || !v.toLowerCase().startsWith(arr[0].toLowerCase()))
      .join(' ') || null;

    const fNumber = Number.isFinite(Number(rawTags.FNumber))
      ? `f/${Number(rawTags.FNumber).toFixed(1).replace(/\.0$/, '')}`
      : null;
    const exposure = formatExposure(Number(rawTags.ExposureTime));
    const iso = rawTags.ISO || rawTags.ISOSpeedRatings || null;
    const focal = Number.isFinite(Number(rawTags.FocalLength))
      ? `${Math.round(Number(rawTags.FocalLength))} mm`
      : null;

    // Collect human-readable list of all extracted non-binary metadata fields
    const allFields = {};
    const skipKeys = new Set(['MakerNote', 'UserComment', 'thumbnail', 'ApplicationNotes']);
    for (const [k, v] of Object.entries(rawTags)) {
      if (skipKeys.has(k) || v === null || v === undefined) continue;
      if (v instanceof Uint8Array || ArrayBuffer.isView(v)) continue;
      if (v instanceof Date) {
        allFields[k] = formatDateEs(v);
      } else if (typeof v === 'object') {
        if (Array.isArray(v) && v.length <= 6) allFields[k] = v.join(', ');
      } else {
        const s = String(v).trim();
        if (s && s.length <= 120) allFields[k] = s;
      }
    }

    const exif = {
      fileName: file.name,
      fileSizeKb: Math.round(file.size / 1024),
      width: variants.width,
      height: variants.height,
      lat,
      lon,
      altitude,
      hasGps: lat !== null && lon !== null,
      dateIso: dateObj ? dateObj.toISOString() : null,
      dateFormatted: formatDateEs(dateObj),
      dateSource: rawTags.DateTimeOriginal || rawTags.CreateDate ? 'EXIF' : 'Archivo',
      camera,
      lens: rawTags.LensModel ? String(rawTags.LensModel).trim() : null,
      fNumber,
      exposure,
      iso: iso ? `ISO ${iso}` : null,
      focal,
      software: rawTags.Software ? String(rawTags.Software).trim() : null,
      orientation: rawTags.Orientation || null,
      tagCount: Object.keys(allFields).length,
      allFields
    };

    return {
      exif,
      thumbDataUrl: variants.thumbDataUrl,
      jpegDataUrl: variants.jpegDataUrl
    };
  }

  /**
   * Build a clean HTML summary block of photo EXIF metadata (used in POI cards,
   * popups, and KMZ descriptions).
   */
  function formatExifLine(exif) {
    if (!exif) return '';
    const parts = [];
    if (exif.camera) parts.push(exif.camera);
    if (exif.dateFormatted) parts.push(exif.dateFormatted);
    const tech = [exif.focal, exif.fNumber, exif.exposure, exif.iso].filter(Boolean).join(' · ');
    if (tech) parts.push(tech);
    if (exif.hasGps) {
      parts.push(`GPS ${exif.lat.toFixed(5)}, ${exif.lon.toFixed(5)}${exif.altitude !== null ? ` (${exif.altitude}m)` : ''}`);
    }
    if (exif.width && exif.height) parts.push(`${exif.width}×${exif.height}px`);
    return parts.join(' | ');
  }

  /**
   * Interpolate exact { lat, lon, ele, distKm } at a given distance along an analyzed track.
   */
  function interpolateAtDistance(analyzed, targetDistKm) {
    const pts = analyzed.points;
    if (!pts || pts.length === 0) return { lat: 0, lon: 0, ele: 0, distKm: 0 };
    const total = analyzed.stats.distanceKm || 0.001;
    const d = Math.max(0, Math.min(total, targetDistKm));

    for (let i = 1; i < pts.length; i++) {
      if (pts[i].distKm >= d || i === pts.length - 1) {
        const a = pts[i - 1];
        const b = pts[i];
        const span = b.distKm - a.distKm;
        const t = span > 0 ? Math.max(0, Math.min(1, (d - a.distKm) / span)) : 0;
        return {
          lat: Number((a.lat + (b.lat - a.lat) * t).toFixed(6)),
          lon: Number((a.lon + (b.lon - a.lon) * t).toFixed(6)),
          ele: Number((a.ele + (b.ele - a.ele) * t).toFixed(1)),
          distKm: Number(d.toFixed(2))
        };
      }
    }
    const last = pts[pts.length - 1];
    return { lat: last.lat, lon: last.lon, ele: last.ele, distKm: last.distKm };
  }

  /**
   * Compute route-based geolocation for a batch of uploaded photos.
   * mode = 'time': aligns EXIF capture timestamps against route timestamps (or startTimeIso + route duration).
   * mode = 'spread': distributes photos proportionally along the route by capture order/time.
   */
  function assignGeolocationFromRoute(items, route, options = {}) {
    const analyzed = route.analyzed || global.GPXEngine.analyzeTrack(route.track, route.activity);
    const pts = analyzed.points;
    const totalKm = analyzed.stats.distanceKm || 0.1;
    const durationMs = Math.max(60000, (analyzed.stats.durationMin || 60) * 60000);
    const mode = options.mode || 'time';
    const offsetMs = (Number(options.timeOffsetMin) || 0) * 60000;

    // Sort copies chronologically when dates exist, else by filename
    const sorted = [...items].sort((a, b) => {
      const ta = a.exif.dateIso ? new Date(a.exif.dateIso).getTime() : Infinity;
      const tb = b.exif.dateIso ? new Date(b.exif.dateIso).getTime() : Infinity;
      if (ta !== tb) return ta - tb;
      return (a.exif.fileName || '').localeCompare(b.exif.fileName || '');
    });

    // Determine route start/end time
    let routeStartMs = null;
    let routeEndMs = null;
    if (analyzed.stats.hasTimestamps && pts.length > 1) {
      routeStartMs = pts[0].time;
      routeEndMs = pts[pts.length - 1].time;
    } else if (options.startTimeIso) {
      const d = new Date(options.startTimeIso);
      if (!Number.isNaN(d.getTime())) {
        routeStartMs = d.getTime();
        routeEndMs = routeStartMs + durationMs;
      }
    }

    // Fallback: use earliest raw photo time as route start so +/- timeOffsetMin visibly shifts photos
    const rawTimes = sorted
      .map((it) => (it.exif.dateIso ? new Date(it.exif.dateIso).getTime() : null))
      .filter((t) => t !== null);

    if (routeStartMs === null && rawTimes.length > 0) {
      routeStartMs = Math.min(...rawTimes);
      const maxT = Math.max(...rawTimes);
      routeEndMs = maxT > routeStartMs + 60000 ? maxT : routeStartMs + durationMs;
    }

    const offsetMin = Number(options.timeOffsetMin) || 0;
    const offsetTag = offsetMin !== 0 ? ` (${offsetMin > 0 ? '+' : ''}${offsetMin} min)` : '';
    const matchMode = options.matchMode === 'gps' || options.matchMode === 'time' ? options.matchMode : 'auto';

    const n = sorted.length;
    const positioned = sorted.map((item, idx) => {
      const hasValidGps = Boolean(
        item.exif &&
        item.exif.hasGps &&
        item.exif.lat !== null &&
        item.exif.lat !== undefined &&
        item.exif.lat !== '' &&
        item.exif.lon !== null &&
        item.exif.lon !== undefined &&
        item.exif.lon !== '' &&
        Number.isFinite(Number(item.exif.lat)) &&
        Number.isFinite(Number(item.exif.lon))
      );
      if ((matchMode === 'auto' || matchMode === 'gps') && hasValidGps) {
        const lat = Number(item.exif.lat);
        const lon = Number(item.exif.lon);
        const nearIdx = global.GPXEngine && global.GPXEngine.findNearestTrackIndex
          ? global.GPXEngine.findNearestTrackIndex(pts, lat, lon)
          : 0;
        const nearPt = pts[nearIdx] || pts[0] || { distKm: 0, ele: 0 };
        return {
          ...item,
          assignedLat: Number(lat.toFixed(6)),
          assignedLon: Number(lon.toFixed(6)),
          assignedEle: Number((item.exif.altitude ?? nearPt.ele ?? 0).toFixed(1)),
          assignedDistKm: Number((nearPt.distKm || 0).toFixed(2)),
          matchMethod: matchMode === 'gps' ? 'GPS EXIF (metadatos)' : 'GPS EXIF original'
        };
      }

      let targetKm = 0;
      let matchMethod = matchMode === 'gps' ? 'Sin GPS EXIF (estimada)' : 'Posición en ruta';
      let missingGps = matchMode === 'gps' && !hasValidGps;

      if (item.exif && item.exif.dateIso && routeStartMs !== null && routeEndMs > routeStartMs) {
        const photoMs = new Date(item.exif.dateIso).getTime() + offsetMs;
        if (analyzed.stats.hasTimestamps) {
          if (photoMs <= pts[0].time) {
            targetKm = 0;
          } else if (photoMs >= pts[pts.length - 1].time) {
            targetKm = totalKm;
          } else {
            for (let i = 1; i < pts.length; i++) {
              if (pts[i].time >= photoMs) {
                const span = pts[i].time - pts[i - 1].time;
                const frac = span > 0 ? (photoMs - pts[i - 1].time) / span : 0;
                targetKm = pts[i - 1].distKm + (pts[i].distKm - pts[i - 1].distKm) * frac;
                break;
              }
            }
          }
          matchMethod =
            matchMode === 'time'
              ? `Por hora EXIF ↔ Track${offsetTag}`
              : matchMode === 'gps'
                ? `Sin GPS EXIF (hora${offsetTag})`
                : `Hora EXIF${offsetTag} ↔ GPX`;
        } else {
          const frac = Math.max(0, Math.min(1, (photoMs - routeStartMs) / (routeEndMs - routeStartMs)));
          targetKm = frac * totalKm;
          matchMethod =
            matchMode === 'time'
              ? `Por hora EXIF${offsetTag}`
              : matchMode === 'gps'
                ? `Sin GPS EXIF (estimada${offsetTag})`
                : `Hora EXIF${offsetTag}`;
        }
      } else {
        const frac = n === 1 ? 0.5 : 0.05 + (idx / (n - 1)) * 0.9;
        targetKm = frac * totalKm;
      }

      const geo = interpolateAtDistance(analyzed, targetKm);
      return {
        ...item,
        assignedLat: geo.lat,
        assignedLon: geo.lon,
        assignedEle: geo.ele,
        assignedDistKm: geo.distKm,
        matchMethod,
        ...(missingGps ? { missingGps: true } : {})
      };
    });

    // Auto-separate photos that land on the exact same spot (< 6 m apart) into a small spiral (~10 m spacing)
    const distMeters = (lat1, lon1, lat2, lon2) => {
      if (global.GPXEngine && global.GPXEngine.haversineMeters) {
        return global.GPXEngine.haversineMeters(lat1, lon1, lat2, lon2);
      }
      const dLat = (lat2 - lat1) * 111320;
      const dLon = (lon2 - lon1) * 111320 * Math.cos((lat1 * Math.PI) / 180);
      return Math.hypot(dLat, dLon);
    };

    const placed = [];
    for (let i = 0; i < positioned.length; i++) {
      const it = positioned[i];
      let lat = it.assignedLat;
      let lon = it.assignedLon;
      let collisionCount = 0;

      while (
        placed.some((p) => distMeters(lat, lon, p.lat, p.lon) < 7) &&
        collisionCount < 32
      ) {
        collisionCount++;
        const angle = collisionCount * 2.3999632; // golden angle spiral
        const radiusM = 9 + Math.floor((collisionCount - 1) / 6) * 6;
        const dLatDeg = (radiusM * Math.cos(angle)) / 111320;
        const cosLat = Math.max(0.2, Math.cos((it.assignedLat * Math.PI) / 180));
        const dLonDeg = (radiusM * Math.sin(angle)) / (111320 * cosLat);
        lat = Number((it.assignedLat + dLatDeg).toFixed(6));
        lon = Number((it.assignedLon + dLonDeg).toFixed(6));
      }

      if (collisionCount > 0) {
        it.assignedLat = lat;
        it.assignedLon = lon;
        it.matchMethod = `${it.matchMethod} · sep. +${Math.round(9 + Math.floor((collisionCount - 1) / 6) * 6)}m`;
      }
      placed.push({ lat, lon });
    }

    return positioned;
  }

  /**
   * Inject real binary GPS EXIF metadata into a JPEG DataURL using piexifjs.
   */
  function writeGpsExifToJpeg(jpegDataUrl, lat, lon, ele, description = '') {
    if (!global.piexif) {
      throw new Error('La librería piexifjs no está cargada.');
    }
    let exifObj;
    try {
      exifObj = global.piexif.load(jpegDataUrl);
    } catch (_) {
      exifObj = { '0th': {}, Exif: {}, GPS: {}, Interop: {}, '1st': {}, thumbnail: null };
    }

    if (!exifObj['0th']) exifObj['0th'] = {};
    if (!exifObj.GPS) exifObj.GPS = {};

    const gps = exifObj.GPS;
    gps[global.piexif.GPSIFD.GPSVersionID] = [2, 3, 0, 0];
    gps[global.piexif.GPSIFD.GPSLatitudeRef] = lat >= 0 ? 'N' : 'S';
    gps[global.piexif.GPSIFD.GPSLatitude] = global.piexif.GPSHelper.degToDmsRational(Math.abs(lat));
    gps[global.piexif.GPSIFD.GPSLongitudeRef] = lon >= 0 ? 'E' : 'W';
    gps[global.piexif.GPSIFD.GPSLongitude] = global.piexif.GPSHelper.degToDmsRational(Math.abs(lon));
    if (Number.isFinite(ele)) {
      gps[global.piexif.GPSIFD.GPSAltitudeRef] = ele < 0 ? 1 : 0;
      gps[global.piexif.GPSIFD.GPSAltitude] = [Math.round(Math.abs(ele) * 10), 10];
    }
    gps[global.piexif.GPSIFD.GPSMapDatum] = 'WGS-84';

    if (description) {
      // EXIF ImageDescription expects ASCII-safe string
      const ascii = description
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\x20-\x7E]/g, ' ')
        .slice(0, 180);
      exifObj['0th'][global.piexif.ImageIFD.ImageDescription] = ascii;
    }

    const exifBytes = global.piexif.dump(exifObj);
    return global.piexif.insert(exifBytes, jpegDataUrl);
  }

  function dataUrlToUint8Array(dataUrl) {
    const base64 = dataUrl.split(',')[1];
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function downloadDataUrl(dataUrl, filename) {
    const bytes = dataUrlToUint8Array(dataUrl);
    const blob = new Blob([bytes], { type: 'image/jpeg' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function downloadGeotaggedZip(items, routeName = 'ruta-geodata') {
    if (!global.JSZip) throw new Error('JSZip no está disponible.');
    const zip = new global.JSZip();
    const manifest = [];

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const baseName = (it.exif.fileName || `foto_${i + 1}.jpg`).replace(/\.[^.]+$/, '') + '_geo.jpg';
      const taggedUrl = writeGpsExifToJpeg(
        it.jpegDataUrl,
        it.assignedLat,
        it.assignedLon,
        it.assignedEle,
        `${routeName} - Km ${it.assignedDistKm}`
      );
      zip.file(baseName, dataUrlToUint8Array(taggedUrl));
      manifest.push({
        file: baseName,
        lat: it.assignedLat,
        lon: it.assignedLon,
        ele: it.assignedEle,
        distKm: it.assignedDistKm,
        matchMethod: it.matchMethod,
        originalExif: it.exif
      });
    }

    zip.file('geotag_resumen.json', JSON.stringify({ route: routeName, photos: manifest }, null, 2));
    const blob = await zip.generateAsync({ type: 'blob' });
    const slug = routeName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'fotos'}-geotagged.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  global.PhotoExifEngine = {
    extractPhotoData,
    formatExifLine,
    interpolateAtDistance,
    assignGeolocationFromRoute,
    writeGpsExifToJpeg,
    downloadDataUrl,
    downloadGeotaggedZip,
    dataUrlToUint8Array
  };
})(window);
