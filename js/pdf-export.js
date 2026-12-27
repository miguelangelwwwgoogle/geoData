/* ==========================================================================
   geoData GPS — Pure-JS Offline Route PDF Report Generator
   Generates a crisp multi-page A4 PDF (.pdf) containing:
   - Route title, metadata, zone/place & activity
   - Map/track visual preview (with numbered POIs, Start/End & elevation colors)
   - Complete statistical & health metrics + elevation profile chart
   - Route description, tips, comments (with photos)
   - POIs with embedded thumbnail photos, coordinates, EXIF & comments
   - Route direction points (giros) if present
   Zero external CDN dependency — works 100% offline inside web & Android APK.
   ========================================================================== */
(function (global) {
  'use strict';

  const PAGE_W = 1240; // A4 @ ~150 DPI
  const PAGE_H = 1754;
  const MARGIN = 64;
  const CONTENT_W = PAGE_W - MARGIN * 2;

  function loadImageFromSrc(src, timeoutMs = 2800) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      let done = false;
      const img = new Image();
      if (/^https?:\/\//i.test(src)) img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          resolve(null);
        }
      }, timeoutMs);
      img.onload = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(null);
      };
      img.src = src;
    });
  }

  function wrapLines(ctx, text, maxW) {
    const clean = String(text || '').replace(/\r/g, '');
    if (!clean.trim()) return [];
    const paras = clean.split('\n');
    const lines = [];
    for (const para of paras) {
      const words = para.split(/\s+/).filter(Boolean);
      if (!words.length) {
        lines.push('');
        continue;
      }
      let cur = words[0];
      for (let i = 1; i < words.length; i++) {
        const test = cur + ' ' + words[i];
        if (ctx.measureText(test).width <= maxW) {
          cur = test;
        } else {
          lines.push(cur);
          cur = words[i];
        }
      }
      lines.push(cur);
    }
    return lines;
  }

  function drawRoundedRect(ctx, x, y, w, h, r, fill, stroke, lineW = 1.5) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineW;
      ctx.stroke();
    }
  }

  function formatDurationMin(mins) {
    const total = Math.max(0, Math.round(Number(mins) || 0));
    const h = Math.floor(total / 60);
    const m = total % 60;
    return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m} min`;
  }

  function mercatorProject(lat, lon, z) {
    const scale = 256 * Math.pow(2, z);
    const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
    const sinLat = Math.sin((clampedLat * Math.PI) / 180);
    const x = ((lon + 180) / 360) * scale;
    const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
    return { x, y };
  }

  function getPdfTileUrls(mapLayer, z, x, y) {
    const layer = String(mapLayer || 'osm').toLowerCase();
    const urls = [];
    if (layer === 'topo') {
      urls.push(`https://a.tile.opentopomap.org/${z}/${x}/${y}.png`);
    } else if (layer === 'sat') {
      urls.push(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`);
    } else if (layer === 'ign') {
      urls.push(`https://www.ign.es/wmts/mapa-raster?layer=MTN&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image%2Fjpeg&TileMatrix=${z}&TileCol=${x}&TileRow=${y}`);
    } else if (layer === 'trails') {
      urls.push(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`);
      urls.push(`https://tile.waymarkedtrails.org/hiking/${z}/${x}/${y}.png`);
    } else {
      urls.push(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`);
    }
    return urls;
  }

  function testTileDrawableCorsSafe(img) {
    try {
      const tc = document.createElement('canvas');
      tc.width = 2;
      tc.height = 2;
      const tctx = tc.getContext('2d');
      tctx.drawImage(img, 0, 0, 2, 2);
      tc.toDataURL('image/png');
      return true;
    } catch (_) {
      return false;
    }
  }

  async function renderAlignedMapCard(ctx, x, y, w, h, route, analyzed, _thumbImgObj, pois, opts = {}) {
    drawRoundedRect(ctx, x, y, w, h, 14, '#eef4f1', '#cbd5e1', 2);

    const pts = (analyzed && analyzed.points) || (route && route.track) || [];
    const safePois = Array.isArray(pois) ? pois : [];
    const safeDirPts = Array.isArray(opts.dirPoints) ? opts.dirPoints : (Array.isArray(route && route.dirPoints) ? route.dirPoints : []);
    const mapLayer = opts.mapLayer || 'osm';
    const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};

    // Compute geographic bounds including route track & POIs
    let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    for (const p of pts) {
      if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lon))) continue;
      const la = Number(p.lat), lo = Number(p.lon);
      if (la < minLat) minLat = la;
      if (la > maxLat) maxLat = la;
      if (lo < minLon) minLon = lo;
      if (lo > maxLon) maxLon = lo;
    }
    for (const poi of safePois) {
      if (!poi || !Number.isFinite(Number(poi.lat)) || !Number.isFinite(Number(poi.lon))) continue;
      const la = Number(poi.lat), lo = Number(poi.lon);
      if (la < minLat) minLat = la;
      if (la > maxLat) maxLat = la;
      if (lo < minLon) minLon = lo;
      if (lo > maxLon) maxLon = lo;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 2, y + 2, w - 4, h - 4);
    ctx.clip();

    // Base fallback background + subtle grid
    ctx.fillStyle = '#f2f7f4';
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.strokeStyle = 'rgba(27, 94, 75, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = x + 48; gx < x + w; gx += 48) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + h);
      ctx.stroke();
    }
    for (let gy = y + 48; gy < y + h; gy += 48) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
      ctx.stroke();
    }

    if (Number.isFinite(minLat) && Number.isFinite(maxLat) && Number.isFinite(minLon) && Number.isFinite(maxLon)) {
      const innerW = w - 4;
      const innerH = h - 4;
      const pad = 24;
      const fitW = Math.max(40, innerW - pad * 2);
      const fitH = Math.max(40, innerH - pad * 2);

      // Choose highest integer Web Mercator zoom where bounds fit comfortably
      let zoom = 14;
      const maxZoom = mapLayer === 'topo' || mapLayer === 'ign' ? 16 : 17;
      for (let z = maxZoom; z >= 4; z--) {
        const nw = mercatorProject(maxLat, minLon, z);
        const se = mercatorProject(minLat, maxLon, z);
        const spanX = Math.max(1, se.x - nw.x);
        const spanY = Math.max(1, se.y - nw.y);
        if (spanX <= fitW && spanY <= fitH) {
          zoom = z;
          break;
        }
        zoom = z;
      }

      const midLat = (minLat + maxLat) / 2;
      const midLon = (minLon + maxLon) / 2;
      const centerPx = mercatorProject(midLat, midLon, zoom);
      const originX = centerPx.x - innerW / 2;
      const originY = centerPx.y - innerH / 2;

      const toXY = (lat, lon) => {
        const p = mercatorProject(Number(lat), Number(lon), zoom);
        return {
          px: x + 2 + (p.x - originX),
          py: y + 2 + (p.y - originY)
        };
      };

      // Fetch and draw aligned basemap tiles (CORS-safe)
      const maxTileIdx = Math.pow(2, zoom) - 1;
      const tx0 = Math.max(0, Math.floor(originX / 256));
      const tx1 = Math.min(maxTileIdx, Math.floor((originX + innerW) / 256));
      const ty0 = Math.max(0, Math.floor(originY / 256));
      const ty1 = Math.min(maxTileIdx, Math.floor((originY + innerH) / 256));
      const tileJobs = [];
      for (let tx = tx0; tx <= tx1; tx++) {
        for (let ty = ty0; ty <= ty1; ty++) {
          tileJobs.push({ tx, ty });
        }
      }
      if (tileJobs.length <= 24) {
        const loaded = await Promise.all(
          tileJobs.map(async ({ tx, ty }) => {
            const urls = getPdfTileUrls(mapLayer, zoom, tx, ty);
            const imgs = await Promise.all(urls.map((u) => loadImageFromSrc(u, 2500)));
            return { tx, ty, imgs };
          })
        );
        let corsAllowed = null;
        for (const item of loaded) {
          const dx = x + 2 + (item.tx * 256 - originX);
          const dy = y + 2 + (item.ty * 256 - originY);
          for (const img of item.imgs) {
            if (!img || !img.width) continue;
            if (corsAllowed === null) corsAllowed = testTileDrawableCorsSafe(img);
            if (!corsAllowed) break;
            try {
              ctx.drawImage(img, dx, dy, 256, 256);
            } catch (_) {}
          }
        }
      }

      // Draw track using the exact same Web Mercator transform
      if (pts.length >= 2) {
        ctx.beginPath();
        pts.forEach((p, idx) => {
          const { px, py } = toXY(p.lat, p.lon);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();

        ctx.strokeStyle = mapLayer === 'sat' ? '#facc15' : '#dc2626';
        ctx.lineWidth = 3.5;
        ctx.stroke();

        // Compact Start (S) & End (M) markers
        const drawSmallPin = (px, py, radius, bg, lbl, fontSize) => {
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.fillStyle = bg;
          ctx.fill();
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
          if (lbl) {
            ctx.fillStyle = '#ffffff';
            ctx.font = `bold ${fontSize}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(lbl, px, py + 0.5);
          }
        };

        const pStart = toXY(pts[0].lat, pts[0].lon);
        const pEnd = toXY(pts[pts.length - 1].lat, pts[pts.length - 1].lon);
        drawSmallPin(pEnd.px, pEnd.py, 9, '#dc2626', 'M', 10);
        drawSmallPin(pStart.px, pStart.py, 9, '#16a34a', 'S', 10);

        // Small direction turn markers
        safeDirPts.slice(0, 40).forEach((dp) => {
          if (!dp || !Number.isFinite(Number(dp.lat)) || !Number.isFinite(Number(dp.lon))) return;
          const { px, py } = toXY(dp.lat, dp.lon);
          const isLeft = String(dp.dirType || '').includes('left');
          drawSmallPin(px, py, 5.5, isLeft ? '#2563eb' : '#16a34a', isLeft ? '↖' : '↗', 7);
        });

        // Small POI icons (compact radius 7px so long routes stay legible)
        safePois.slice(0, 60).forEach((poi, idx) => {
          if (!poi || !Number.isFinite(Number(poi.lat)) || !Number.isFinite(Number(poi.lon))) return;
          const { px, py } = toXY(poi.lat, poi.lon);
          const cat = cats[poi.category] || {};
          drawSmallPin(px, py, 7, cat.color || '#d97706', idx < 99 ? String(idx + 1) : '', 8);
        });
      }
    }

    ctx.restore();

    // Subtle badge overlay bottom-left
    const s = (analyzed && analyzed.stats) || {};
    drawRoundedRect(ctx, x + 12, y + h - 38, 250, 26, 7, 'rgba(15,23,42,0.78)', null);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${(s.distanceKm || 0).toFixed(2)} km · +${s.ascentM || 0} / -${s.descentM || 0} m`, x + 22, y + h - 25);
  }

  function drawElevationChart(ctx, x, y, w, h, analyzed) {
    drawRoundedRect(ctx, x, y, w, h, 12, '#f8fafc', '#cbd5e1', 1.5);
    const pts = (analyzed && analyzed.points) || [];
    if (pts.length < 2) return;
    const minE = Math.floor(analyzed.stats.minEle || 0);
    const maxE = Math.ceil(Math.max(minE + 10, analyzed.stats.maxEle || 100));
    const totalKm = Math.max(0.1, analyzed.stats.distanceKm || 1);
    const padL = 56, padR = 20, padT = 28, padB = 30;
    const gw = w - padL - padR;
    const gh = h - padT - padB;

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('Perfil de altitud (m)', x + 16, y + 8);

    // Horizontal grid lines
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.font = '12px sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 2; i++) {
      const ratio = i / 2;
      const gy = y + padT + gh * (1 - ratio);
      const val = Math.round(minE + (maxE - minE) * ratio);
      ctx.beginPath();
      ctx.moveTo(x + padL, gy);
      ctx.lineTo(x + padL + gw, gy);
      ctx.stroke();
      ctx.fillText(`${val}m`, x + padL - 6, gy);
    }

    // Area + line
    const step = Math.max(1, Math.floor(pts.length / 260));
    const sampled = [];
    for (let i = 0; i < pts.length; i += step) sampled.push(pts[i]);
    if (sampled[sampled.length - 1] !== pts[pts.length - 1]) sampled.push(pts[pts.length - 1]);

    ctx.beginPath();
    sampled.forEach((p, idx) => {
      const px = x + padL + ((p.distKm || 0) / totalKm) * gw;
      const py = y + padT + gh - ((p.ele - minE) / (maxE - minE)) * gh;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = '#1b5e4b';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.lineTo(x + padL + gw, y + padT + gh);
    ctx.lineTo(x + padL, y + padT + gh);
    ctx.closePath();
    ctx.fillStyle = 'rgba(27, 94, 75, 0.16)';
    ctx.fill();

    // Km ticks
    ctx.fillStyle = '#64748b';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    [0, 0.25, 0.5, 0.75, 1].forEach((r) => {
      const px = x + padL + gw * r;
      ctx.fillText(`${(totalKm * r).toFixed(1)} km`, px, y + padT + gh + 6);
    });
  }

  function dataUrlToUint8(dataUrl) {
    const comma = String(dataUrl || '').indexOf(',');
    const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : String(dataUrl || '');
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  /**
   * Build a valid multi-page PDF-1.4 Blob directly from A4 JPEG byte arrays.
   */
  function packJpegPagesIntoPdf(jpegPages) {
    const enc = new TextEncoder();
    const chunks = [];
    let offset = 0;
    const offsets = [0]; // 1-indexed object offsets

    const pushBytes = (u8) => {
      chunks.push(u8);
      offset += u8.length;
    };
    const pushStr = (s) => pushBytes(enc.encode(s));

    pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

    const n = jpegPages.length;
    // Object layout:
    // 1: Catalog
    // 2: Pages
    // For page i (0..n-1):
    //   pageObjId    = 3 + i * 3
    //   contentObjId = 4 + i * 3
    //   imgObjId     = 5 + i * 3
    const pageObjIds = [];
    for (let i = 0; i < n; i++) pageObjIds.push(3 + i * 3);

    offsets[1] = offset;
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    offsets[2] = offset;
    pushStr(`2 0 obj\n<< /Type /Pages /Count ${n} /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] >>\nendobj\n`);

    const ptW = '595.28';
    const ptH = '841.89';

    for (let i = 0; i < n; i++) {
      const pId = 3 + i * 3;
      const cId = 4 + i * 3;
      const imId = 5 + i * 3;
      const jpg = jpegPages[i];
      const streamCmd = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;

      offsets[pId] = offset;
      pushStr(
        `${pId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 ${imId} 0 R >> >> /Contents ${cId} 0 R >>\nendobj\n`
      );

      offsets[cId] = offset;
      pushStr(`${cId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}endstream\nendobj\n`);

      offsets[imId] = offset;
      pushStr(
        `${imId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${PAGE_W} /Height ${PAGE_H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`
      );
      pushBytes(jpg);
      pushStr('\nendstream\nendobj\n');
    }

    const totalObjs = 2 + n * 3;
    const xrefPos = offset;
    pushStr(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
    for (let id = 1; id <= totalObjs; id++) {
      pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

    return new Blob(chunks, { type: 'application/pdf' });
  }

  async function generateRoutePdfBlob(route, options = {}) {
    if (!route) throw new Error('No hay ruta activa para generar el PDF.');
    const analyzed = route.analyzed || (global.GPXEngine && global.GPXEngine.analyzeTrack(route.track, route.activity));
    const s = (analyzed && analyzed.stats) || {};
    const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};
    const pois = Array.isArray(route.pois) ? route.pois : [];
    const comments = Array.isArray(route.comments) ? route.comments : [];
    const dirPoints = Array.isArray(route.dirPoints) ? route.dirPoints : [];
    const health = options.health || route.health || null;

    // Preload images (route thumb + POI thumbnails + comment photos)
    const thumbImgObj = await loadImageFromSrc(options.thumbImg || route.thumbImg || null, 2000);
    const poiImgs = await Promise.all(
      pois.map((p) => loadImageFromSrc(p ? (p.photo || (Array.isArray(p.photos) && p.photos[0]) || p.thumb || null) : null, 2500))
    );
    const cmtImgs = await Promise.all(comments.map((c) => loadImageFromSrc(c && c.photo ? c.photo : null, 2000)));

    const pages = [];
    let canvas, ctx, cursorY, pageNum = 0;

    const startPage = (isFirst) => {
      pageNum++;
      canvas = document.createElement('canvas');
      canvas.width = PAGE_W;
      canvas.height = PAGE_H;
      ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, PAGE_W, PAGE_H);

      // Footer
      ctx.fillStyle = '#94a3b8';
      ctx.font = '18px sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`geoData GPS · Página ${pageNum}`, PAGE_W - MARGIN, PAGE_H - 26);
      ctx.textAlign = 'left';
      ctx.fillText(String(route.name || 'Ruta').slice(0, 64), MARGIN, PAGE_H - 26);

      cursorY = MARGIN;
      if (!isFirst) {
        ctx.fillStyle = '#1b5e4b';
        ctx.fillRect(MARGIN, cursorY, CONTENT_W, 4);
        cursorY += 20;
      }
    };

    const finishPage = () => {
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      pages.push(dataUrlToUint8(dataUrl));
    };

    const ensureSpace = (neededH) => {
      if (cursorY + neededH > PAGE_H - 72) {
        finishPage();
        startPage(false);
      }
    };

    // ---- PAGE 1 ----
    startPage(true);

    // Header banner
    drawRoundedRect(ctx, MARGIN, cursorY, CONTENT_W, 118, 16, '#1b5e4b', null);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const titleLines = wrapLines(ctx, route.name || 'Ruta geoData', CONTENT_W - 48);
    ctx.fillText(titleLines[0] || 'Ruta geoData', MARGIN + 24, cursorY + 20);
    const metaParts = [
      route.activity ? `Actividad: ${route.activity}` : '',
      route.zone || route.placeLabel ? `Zona: ${route.placeLabel || route.zone}` : '',
      route.circular ? 'Circular' : 'Lineal',
      route.difficulty ? `Dificultad: ${route.difficulty}` : '',
      route.recordedAt ? `Fecha: ${new Date(route.recordedAt).toLocaleDateString('es-ES')}` : ''
    ].filter(Boolean);
    ctx.fillStyle = '#d1fae5';
    ctx.font = '20px sans-serif';
    ctx.fillText(metaParts.join(' · ').slice(0, 96), MARGIN + 24, cursorY + 72);
    cursorY += 136;

    // Map Preview + Stats Grid
    const mapW = 540;
    const mapH = 310;
    await renderAlignedMapCard(ctx, MARGIN, cursorY, mapW, mapH, route, analyzed, thumbImgObj, pois, {
      mapLayer: options.mapLayer || 'osm',
      dirPoints
    });

    const statsX = MARGIN + mapW + 24;
    const statsW = CONTENT_W - mapW - 24;
    const kpis = [
      ['DISTANCIA', `${(s.distanceKm || 0).toFixed(2)} km`],
      ['DESNIVEL', `+${s.ascentM || 0} / -${s.descentM || 0} m`],
      ['COTA MÍN / MÁX', `${s.minEle || 0} – ${s.maxEle || 0} m`],
      ['TIEMPO EST.', formatDurationMin(s.durationMin || 0)],
      ['VELOCIDAD MEDIA', `${s.avgSpeedKmh || 0} km/h`],
      ['ELEMENTOS', `${pois.length} POIs · ${comments.length} notas${dirPoints.length ? ` · ${dirPoints.length} giros` : ''}`]
    ];
    if (health && (health.avgHr || health.calories || health.steps)) {
      const hParts = [];
      if (health.avgHr) hParts.push(`${health.avgHr} lpm`);
      if (health.calories) hParts.push(`${Math.round(health.calories)} kcal`);
      if (health.steps) hParts.push(`${health.steps} pasos`);
      kpis.push(['SALUD / PULSO', hParts.join(' · ')]);
    }

    const boxCols = 2;
    const boxGap = 12;
    const boxW = (statsW - boxGap) / boxCols;
    const boxH = kpis.length > 6 ? 70 : 94;
    kpis.forEach(([lbl, val], idx) => {
      const col = idx % boxCols;
      const row = Math.floor(idx / boxCols);
      const bx = statsX + col * (boxW + boxGap);
      const by = cursorY + row * (boxH + 12);
      drawRoundedRect(ctx, bx, by, boxW, boxH, 10, '#f8fafc', '#e2e8f0', 1.5);
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(lbl, bx + 12, by + 12);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 21px sans-serif';
      ctx.fillText(val, bx + 12, by + 36, boxW - 24);
    });
    cursorY += mapH + 22;

    // Elevation profile
    drawElevationChart(ctx, MARGIN, cursorY, CONTENT_W, 196, analyzed);
    cursorY += 218;

    // Description & Tips
    const descParts = [route.description, route.tips ? `Consejo: ${route.tips}` : ''].filter(Boolean);
    if (descParts.length) {
      ctx.font = '21px sans-serif';
      const dLines = wrapLines(ctx, descParts.join('\n'), CONTENT_W - 36);
      const boxHeight = Math.max(64, dLines.length * 29 + 34);
      ensureSpace(boxHeight + 14);
      drawRoundedRect(ctx, MARGIN, cursorY, CONTENT_W, boxHeight, 12, '#f8fafc', '#e2e8f0', 1.5);
      ctx.fillStyle = '#1e293b';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      dLines.forEach((ln, li) => {
        ctx.fillText(ln, MARGIN + 18, cursorY + 18 + li * 29);
      });
      cursorY += boxHeight + 20;
    }

    // Comments Section
    if (comments.length > 0) {
      ensureSpace(58);
      ctx.fillStyle = '#1b5e4b';
      ctx.font = 'bold 25px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`💬 Comentarios (${comments.length})`, MARGIN, cursorY);
      cursorY += 38;

      comments.forEach((c, ci) => {
        ctx.font = '20px sans-serif';
        const cleanCmtTxt = (window.AiRouteAssistant && typeof window.AiRouteAssistant.stripMarkdownToPlainText === 'function')
          ? window.AiRouteAssistant.stripMarkdownToPlainText(c.text || '')
          : (c.text || '');
        const cLines = wrapLines(ctx, cleanCmtTxt, CONTENT_W - (cmtImgs[ci] ? 210 : 36));
        const imgH = cmtImgs[ci] ? 130 : 0;
        const cardH = Math.max(imgH + 24, cLines.length * 27 + 58);
        ensureSpace(cardH + 12);
        drawRoundedRect(ctx, MARGIN, cursorY, CONTENT_W, cardH, 10, '#f8fafc', '#e2e8f0', 1.5);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 19px sans-serif';
        ctx.fillText(`${c.author || 'Usuario'} · ${c.date || ''}${c.tag ? ` [${c.tag}]` : ''}`, MARGIN + 16, cursorY + 14);
        ctx.fillStyle = '#334155';
        ctx.font = '20px sans-serif';
        cLines.forEach((ln, li) => {
          ctx.fillText(ln, MARGIN + 16, cursorY + 44 + li * 27);
        });
        if (cmtImgs[ci]) {
          ctx.drawImage(cmtImgs[ci], MARGIN + CONTENT_W - 178, cursorY + 12, 162, 120);
        }
        cursorY += cardH + 12;
      });
      cursorY += 10;
    }

    // POIs Section (with thumbnail photos)
    if (pois.length > 0) {
      ensureSpace(64);
      ctx.fillStyle = '#1b5e4b';
      ctx.font = 'bold 25px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`📍 Puntos de interés y fotos (${pois.length})`, MARGIN, cursorY);
      cursorY += 40;

      pois.forEach((poi, idx) => {
        const cat = cats[poi.category] || { label: 'Punto', icon: '📍', color: '#2563eb' };
        const hasPhoto = Boolean(poiImgs[idx]);
        const photoW = hasPhoto ? 220 : 0;
        const photoH = hasPhoto ? 165 : 0;
        const textW = CONTENT_W - photoW - (hasPhoto ? 52 : 36);

        ctx.font = '20px sans-serif';
        const bodyChunks = [];
        if (poi.description) bodyChunks.push(poi.description);
        if (poi.exif && global.PhotoExifEngine && global.PhotoExifEngine.formatExifLine) {
          const ex = global.PhotoExifEngine.formatExifLine(poi.exif);
          if (ex) bodyChunks.push(`EXIF: ${ex}`);
        }
        if (Array.isArray(poi.comments) && poi.comments.length > 0) {
          poi.comments.slice(0, 4).forEach((pc) => {
            bodyChunks.push(`• ${pc.author || 'Usuario'}: ${pc.text || ''}`);
          });
        }
        const pLines = wrapLines(ctx, bodyChunks.join('\n'), textW);
        const cardH = Math.max(hasPhoto ? photoH + 28 : 88, pLines.length * 26 + 68);
        ensureSpace(cardH + 14);

        drawRoundedRect(ctx, MARGIN, cursorY, CONTENT_W, cardH, 12, '#ffffff', '#cbd5e1', 1.5);
        // Header badge
        ctx.fillStyle = cat.color || '#1b5e4b';
        ctx.font = 'bold 17px sans-serif';
        const coordsTxt = Number.isFinite(poi.lat) && Number.isFinite(poi.lon)
          ? `${poi.lat.toFixed(5)}, ${poi.lon.toFixed(5)}`
          : '';
        ctx.fillText(`#${idx + 1} ${cat.icon || '📍'} ${cat.label || ''} · ${coordsTxt}`, MARGIN + 18, cursorY + 14);

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(String(poi.name || `Punto ${idx + 1}`), MARGIN + 18, cursorY + 38, textW);

        ctx.fillStyle = '#334155';
        ctx.font = '19px sans-serif';
        pLines.forEach((ln, li) => {
          ctx.fillText(ln, MARGIN + 18, cursorY + 68 + li * 26);
        });

        if (hasPhoto) {
          const img = poiImgs[idx];
          const px = MARGIN + CONTENT_W - photoW - 14;
          const py = cursorY + 14;
          const ratio = Math.min(photoW / img.width, photoH / img.height);
          const dw = img.width * ratio;
          const dh = img.height * ratio;
          drawRoundedRect(ctx, px, py, photoW, photoH, 8, '#f1f5f9', '#e2e8f0', 1);
          ctx.drawImage(img, px + (photoW - dw) / 2, py + (photoH - dh) / 2, dw, dh);
        }

        cursorY += cardH + 12;
      });
    }

    // Direction Points (giros) if present
    if (dirPoints.length > 0) {
      ensureSpace(64);
      cursorY += 8;
      ctx.fillStyle = '#d97706';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`🪧 Indicaciones de giro (${dirPoints.length})`, MARGIN, cursorY);
      cursorY += 36;
      dirPoints.forEach((dp, i) => {
        ensureSpace(54);
        drawRoundedRect(ctx, MARGIN, cursorY, CONTENT_W, 46, 8, '#fffbeb', '#fde68a', 1.5);
        ctx.fillStyle = '#92400e';
        ctx.font = 'bold 19px sans-serif';
        ctx.fillText(
          `${i + 1}. [${dp.dirType || 'giro'}] ${dp.comment || ''} (${Number(dp.lat).toFixed(5)}, ${Number(dp.lon).toFixed(5)})`,
          MARGIN + 14,
          cursorY + 13,
          CONTENT_W - 28
        );
        cursorY += 54;
      });
    }

    finishPage();

    const pdfBlob = packJpegPagesIntoPdf(pages);
    const slug = String(route.name || 'ruta-geodata')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return {
      blob: pdfBlob,
      filename: `${slug || 'ruta-geodata'}.pdf`,
      pageCount: pages.length
    };
  }

  function stripPlainUrls(text) {
    if (!text) return '';
    return String(text)
      .replace(/\|\s*(?:🗺\s*Maps|🥾\s*Senderos|🌐\s*Web|Wikipedia)\s*:\s*https?:\/\/\S+/gi, '')
      .replace(/(?:🗺\s*Maps|🥾\s*Senderos|🌐\s*Web|Wikipedia)\s*:\s*https?:\/\/\S+/gi, '')
      .replace(/·\s*🗺\s*https?:\/\/\S+/gi, '')
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  async function resizeImageForPdf(src, maxW = 640, maxH = 480, quality = 0.78) {
    if (!src) return null;
    try {
      const img = await loadImageFromSrc(src, 3000);
      if (!img || !img.width || !img.height) return null;
      const ratio = Math.min(1, maxW / img.width, maxH / img.height);
      const w = Math.max(1, Math.round(img.width * ratio));
      const h = Math.max(1, Math.round(img.height * ratio));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const cctx = c.getContext('2d');
      cctx.fillStyle = '#ffffff';
      cctx.fillRect(0, 0, w, h);
      cctx.drawImage(img, 0, 0, w, h);
      // Guard against CORS-tainted canvas
      const safeDataUrl = c.toDataURL('image/jpeg', quality);
      return await loadImageFromSrc(safeDataUrl, 1500);
    } catch (_) {
      return null;
    }
  }

  async function generateJournalPdfBlob(journalData = {}, options = {}) {
    const title = String(journalData.title || 'Diario geoData').trim();
    const subtitle = String(journalData.subtitle || '').trim();
    const summaryLine = String(journalData.summaryLine || '').trim();
    const description = stripPlainUrls(journalData.description || '');
    const track = Array.isArray(journalData.track) ? journalData.track : [];
    const analyzed = journalData.analyzed || (global.GPXEngine && track.length >= 2 ? global.GPXEngine.analyzeTrack(track, journalData.activity || 'senderismo') : null);
    const trips = Array.isArray(journalData.trips) ? journalData.trips : [];
    const stays = Array.isArray(journalData.stays) ? journalData.stays : [];
    const pois = Array.isArray(journalData.pois) ? journalData.pois : [];
    const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};
    const fmtHm = (t) => (t ? new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '');

    // Resize images safely before embedding (avoids CORS taint & mobile OOM)
    const safeThumb = await resizeImageForPdf(options.thumbImg || journalData.thumbImg || null, 1100, 520, 0.78);
    const resizedPoiImgs = await Promise.all(
      pois.map((p) => {
        const src = p ? (p.photo || (Array.isArray(p.photos) && p.photos[0]) || p.thumb || null) : null;
        return src ? resizeImageForPdf(src, 480, 360, 0.76) : Promise.resolve(null);
      })
    );

    const pages = [];
    let canvas, ctx, cursorY, pageNum = 0;

    const startPage = (isFirst) => {
      pageNum++;
      canvas = document.createElement('canvas');
      canvas.width = PAGE_W;
      canvas.height = PAGE_H;
      ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, PAGE_W, PAGE_H);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '18px sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`geoData GPS · Diario · Página ${pageNum}`, PAGE_W - MARGIN, PAGE_H - 26);
      ctx.textAlign = 'left';
      ctx.fillText(title.slice(0, 64), MARGIN, PAGE_H - 26);

      cursorY = MARGIN;
      if (!isFirst) {
        ctx.fillStyle = '#1b5e4b';
        ctx.fillRect(MARGIN, cursorY, CONTENT_W, 4);
        cursorY += 20;
      }
    };

    const finishPage = () => {
      const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
      pages.push(dataUrlToUint8(dataUrl));
    };

    const ensureSpace = (neededH) => {
      if (cursorY + neededH > PAGE_H - 68) {
        finishPage();
        startPage(false);
      }
    };

    // 1. Header
    startPage(true);
    drawRoundedRect(ctx, MARGIN, cursorY, CONTENT_W, 128, 16, '#0f2f26', '#1b5e4b', 2);
    ctx.fillStyle = '#a7f3d0';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(subtitle || 'INFORME DE DIARIO · geoData GPS', MARGIN + 26, cursorY + 20, CONTENT_W - 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(title, MARGIN + 26, cursorY + 48, CONTENT_W - 52);
    if (summaryLine) {
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '20px sans-serif';
      ctx.fillText(summaryLine, MARGIN + 26, cursorY + 92, CONTENT_W - 52);
    }
    cursorY += 148;

    // 2. Static map preview (offline-safe vector + optional safe thumb)
    const mapH = 380;
    ensureSpace(mapH + 20);
    await renderAlignedMapCard(ctx, MARGIN, cursorY, CONTENT_W, mapH, { track, name: title, dirPoints: journalData.dirPoints || [] }, analyzed, safeThumb, pois, {
      mapLayer: options.mapLayer || journalData.mapLayer || 'osm',
      dirPoints: journalData.dirPoints || []
    });
    cursorY += mapH + 24;

    // 3. Description and/or Trips
    if (description) {
      ctx.font = '19px sans-serif';
      const dLines = wrapLines(ctx, description, CONTENT_W - 36);
      const boxH = dLines.length * 26 + 52;
      ensureSpace(boxH + 14);
      drawRoundedRect(ctx, MARGIN, cursorY, CONTENT_W, boxH, 12, '#f8fafc', '#cbd5e1', 1.5);
      ctx.fillStyle = '#1b5e4b';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('📝 Resumen / Descripción', MARGIN + 18, cursorY + 14);
      ctx.fillStyle = '#334155';
      ctx.font = '19px sans-serif';
      dLines.forEach((ln, i) => ctx.fillText(ln, MARGIN + 18, cursorY + 42 + i * 26));
      cursorY += boxH + 18;
    }

    if (trips.length > 0) {
      ensureSpace(64);
      ctx.fillStyle = '#0369a1';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(`🚗 Trayectos (${trips.length})`, MARGIN, cursorY);
      cursorY += 34;
      trips.forEach((tr) => {
        ensureSpace(48);
        drawRoundedRect(ctx, MARGIN, cursorY, CONTENT_W, 40, 8, '#f0f9ff', '#bae6fd', 1.2);
        ctx.fillStyle = '#0c4a6e';
        ctx.font = 'bold 18px sans-serif';
        const distTxt = tr.distanceM > 0 ? ` · ${(tr.distanceM / 1000).toFixed(1)} km` : '';
        const spanTxt = tr.startTs ? `${fmtHm(tr.startTs)}–${fmtHm(tr.endTs)} (${tr.durationMin || 0} min${distTxt})` : `${tr.durationMin || 0} min${distTxt}`;
        ctx.fillText(`${tr.vehicleIcon || '➡️'} ${tr.vehicleLabel || 'Trayecto'}`, MARGIN + 14, cursorY + 11);
        ctx.textAlign = 'right';
        ctx.font = '18px sans-serif';
        ctx.fillText(spanTxt, MARGIN + CONTENT_W - 14, cursorY + 11);
        ctx.textAlign = 'left';
        cursorY += 48;
      });
      cursorY += 10;
    }

    if (stays.length > 0) {
      const orderedStays = stays.slice().sort((a, b) => (Number(a.startTs) || 0) - (Number(b.startTs) || 0));
      ensureSpace(64);
      ctx.fillStyle = '#c2410c';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(`● Estancias (${orderedStays.length})`, MARGIN, cursorY);
      cursorY += 34;
      orderedStays.forEach((st) => {
        ensureSpace(46);
        const stIcon = st.kind === 'home' ? '🏠' : st.kind === 'work' ? '🏢' : '●';
        const stBg = st.kind === 'home' ? '#eff6ff' : st.kind === 'work' ? '#fffbeb' : '#fff7ed';
        const stBorder = st.kind === 'home' ? '#bfdbfe' : st.kind === 'work' ? '#fde68a' : '#fed7aa';
        const stLabel = st.label || (st.kind === 'home' ? 'Casa' : st.kind === 'work' ? 'Trabajo' : 'Estancia');
        const spanTxt = `${fmtHm(st.startTs)}–${fmtHm(st.endTs)} (${st.durationMin || 0} min)`;
        drawRoundedRect(ctx, MARGIN, cursorY, CONTENT_W, 38, 8, stBg, stBorder, 1.2);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 18px sans-serif';
        ctx.fillText(`${stIcon} ${stLabel}`, MARGIN + 14, cursorY + 10);
        ctx.textAlign = 'right';
        ctx.font = '18px sans-serif';
        ctx.fillStyle = '#475569';
        ctx.fillText(spanTxt, MARGIN + CONTENT_W - 14, cursorY + 10);
        ctx.textAlign = 'left';
        cursorY += 46;
      });
      cursorY += 10;
    }

    // 4. Chronological POIs with times, descriptions, user comments, and resized photos
    const orderedPois = pois.slice().sort((a, b) => (Number(a.stayStartTs) || 0) - (Number(b.stayStartTs) || 0));
    ensureSpace(60);
    ctx.fillStyle = '#1b5e4b';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(`📍 Lugares y puntos visitados (${orderedPois.length})`, MARGIN, cursorY);
    cursorY += 36;

    if (!orderedPois.length) {
      ctx.fillStyle = '#64748b';
      ctx.font = '19px sans-serif';
      ctx.fillText('No hay puntos de interés ni estancias registradas.', MARGIN + 8, cursorY);
      cursorY += 34;
    } else {
      orderedPois.forEach((poi, idx) => {
        const origIdx = pois.indexOf(poi);
        const img = origIdx >= 0 ? resizedPoiImgs[origIdx] : null;
        const hasPhoto = Boolean(img && img.width > 0 && img.height > 0);
        const cat = cats[poi.category] || { icon: '📍', label: 'POI', color: '#1b5e4b' };
        const photoW = 200;
        const photoH = 150;
        const textW = hasPhoto ? CONTENT_W - photoW - 44 : CONTENT_W - 36;

        const bodyParts = [];
        const cleanDesc = stripPlainUrls(poi.description || '');
        if (cleanDesc) bodyParts.push(cleanDesc);
        if (Array.isArray(poi.comments) && poi.comments.length) {
          poi.comments.slice(0, 4).forEach((cm) => {
            const cTxt = stripPlainUrls(cm && cm.text ? cm.text : '');
            if (cTxt) bodyParts.push(`💬 ${cm.author || 'Nota'}: ${cTxt}`);
          });
        }
        ctx.font = '18px sans-serif';
        const lines = wrapLines(ctx, bodyParts.join('\n'), textW);
        const cardH = Math.max(hasPhoto ? photoH + 28 : 88, lines.length * 24 + 74);
        ensureSpace(cardH + 14);

        drawRoundedRect(ctx, MARGIN, cursorY, CONTENT_W, cardH, 12, '#ffffff', '#cbd5e1', 1.5);
        ctx.fillStyle = cat.color || '#1b5e4b';
        ctx.font = 'bold 16px sans-serif';
        const timePart = poi.stayStartTs
          ? `${fmtHm(poi.stayStartTs)}${poi.stayEndTs ? '–' + fmtHm(poi.stayEndTs) : ''}${poi.stayDurationMin ? ` (${poi.stayDurationMin} min)` : ''}`
          : '';
        ctx.fillText(`#${idx + 1} ${cat.icon || '📍'} ${cat.label || ''}${timePart ? ' · ' + timePart : ''}`, MARGIN + 18, cursorY + 14, textW);

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 21px sans-serif';
        ctx.fillText(String(poi.name || `Punto ${idx + 1}`), MARGIN + 18, cursorY + 38, textW);

        ctx.fillStyle = '#334155';
        ctx.font = '18px sans-serif';
        lines.forEach((ln, li) => {
          ctx.fillText(ln, MARGIN + 18, cursorY + 68 + li * 24);
        });

        if (hasPhoto) {
          const px = MARGIN + CONTENT_W - photoW - 14;
          const py = cursorY + 14;
          const ratio = Math.min(photoW / img.width, photoH / img.height);
          const dw = img.width * ratio;
          const dh = img.height * ratio;
          drawRoundedRect(ctx, px, py, photoW, photoH, 8, '#f1f5f9', '#e2e8f0', 1);
          ctx.drawImage(img, px + (photoW - dw) / 2, py + (photoH - dh) / 2, dw, dh);
        }

        cursorY += cardH + 12;
      });
    }

    finishPage();
    const pdfBlob = packJpegPagesIntoPdf(pages);
    const slug = (journalData.filename || title || 'diario-geodata')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return {
      blob: pdfBlob,
      filename: `${slug || 'diario-geodata'}.pdf`,
      pageCount: pages.length
    };
  }

  global.RoutePdfEngine = {
    generateRoutePdfBlob,
    generateJournalPdfBlob,
    resizeImageForPdf
  };
})(window);
