/* ==========================================================================
   geoData GPS — Pure-JS Offline Mobile "Cuaderno de Campo" PDF Generator
   Generates a crisp multi-page mobile-reading (9:16) Field Notebook PDF:
   - Dedicated Cover Page (Portada) with editorial title, metadata, aligned
     topographic map, key stats & Table of Contents
   - Warm archival field-notebook paper aesthetic (cream parchment, dot grid,
     forest-green spine & stitched ochre accents)
   - Distinct Roman-numeral sections (Apartados):
       I.   Perfil Altitudinal y Ficha Técnica
       II.  Descripción y Consejos de Campo
       III. Comentarios, Análisis y Multimedia (rich Markdown formatting:
            headings, bold, italic, lists, quotes, tables, inline & attached
            photos, EXIF & clickable PDF link annotations)
       IV.  Puntos de Interés y Fotografías (multi-photo cards + comments)
       V.   Hoja de Giros e Indicaciones
   Zero external CDN dependency — works 100% offline inside web & Android APK.
   ========================================================================== */
(function (global) {
  'use strict';

  // Mobile-optimized 9:16 vertical reading page (crisp @ 2.5x retina density)
  const PAGE_W = 900;
  const PAGE_H = 1600;
  const PDF_PT_W = 360.0; // 5.0 in
  const PDF_PT_H = 640.0; // 8.89 in (exact 9:16 phone viewport)
  const SPINE_W = 14;
  const MARGIN_L = 52;
  const MARGIN_R = 44;
  const MARGIN_TOP = 64;
  const MARGIN_BOTTOM = 74;
  const CONTENT_W = PAGE_W - MARGIN_L - MARGIN_R;

  // Field Notebook ("Cuaderno de Campo") palette
  const PALETTE = {
    paper: '#f7f2e4',
    paperDot: 'rgba(130, 112, 82, 0.16)',
    spine: '#1e4d3b',
    spineStitch: '#c98a2b',
    cardBg: '#fffdf7',
    cardAlt: '#f2ead7',
    cardBorder: '#d9ccb2',
    forest: '#1b4d3a',
    forestLight: '#e6f0eb',
    forestBorder: '#9ec2b1',
    ochre: '#b45309',
    ochreLight: '#fef3c7',
    ochreBorder: '#e5b96f',
    ink: '#26211c',
    inkSoft: '#4b4238',
    inkMuted: '#786b59',
    link: '#0f6a56',
    linkBg: '#e4f2ee',
    rule: '#dfd4be'
  };

  function loadImageFromSrc(src, timeoutMs = 4500, useCors = true) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      let done = false;
      const img = new Image();
      if (useCors && /^https?:\/\//i.test(src)) img.crossOrigin = 'anonymous';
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

  function isImageCorsSafe(img) {
    if (!img || !img.width || !img.height) return false;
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

  async function fetchImageAsDataUrl(url, timeoutMs = 5500) {
    if (!/^https?:\/\//i.test(url) || typeof fetch !== 'function') return '';
    try {
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
      const resp = await fetch(url, { mode: 'cors', signal: ctrl ? ctrl.signal : undefined });
      if (timer) clearTimeout(timer);
      if (!resp || !resp.ok) return '';
      const blob = await resp.blob();
      if (!blob || !blob.size) return '';
      return await new Promise((resolve) => {
        const fr = new FileReader();
        fr.onload = () => resolve(typeof fr.result === 'string' ? fr.result : '');
        fr.onerror = () => resolve('');
        fr.readAsDataURL(blob);
      });
    } catch (_) {
      return '';
    }
  }

  async function loadCorsSafeImage(src, maxW = 900, maxH = 860, quality = 0.87) {
    if (!src) return null;
    try {
      const cleanSrc = String(src).trim();
      if (!cleanSrc) return null;
      const isData = cleanSrc.startsWith('data:image/');
      const isRemote = /^https?:\/\//i.test(cleanSrc);
      const isNativeUri = /^(content|file):\/\//i.test(cleanSrc);
      const bridge = global.GeoDataAndroid && typeof global.GeoDataAndroid.fetchImageAsDataUrl === 'function'
        ? global.GeoDataAndroid
        : null;

      let img = null;
      // 1. On Android native APK: proxy remote & content:// / file:// images natively (no CORS, no 403, EXIF rotated!)
      if (!isData && bridge && (isRemote || isNativeUri)) {
        try {
          const proxied = bridge.fetchImageAsDataUrl(cleanSrc, Math.max(maxW, maxH));
          if (proxied && proxied.startsWith('data:image/')) {
            img = await loadImageFromSrc(proxied, 3500, false);
          }
        } catch (_) {}
      }

      // 2. Standard web / fallback path
      if (!img) {
        img = await loadImageFromSrc(cleanSrc, isRemote ? 5500 : 4000, isRemote);
        if (img && !isImageCorsSafe(img)) img = null;
      }
      if (!img && isRemote) {
        const fetchedDataUrl = await fetchImageAsDataUrl(cleanSrc, 5500);
        if (fetchedDataUrl) {
          img = await loadImageFromSrc(fetchedDataUrl, 3000, false);
        }
      }
      if (!img && !isRemote && !isNativeUri) {
        img = await loadImageFromSrc(cleanSrc, 3000, false);
      }
      if (!img || !img.width || !img.height || !isImageCorsSafe(img)) return null;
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
      const safeUrl = c.toDataURL('image/jpeg', quality);
      return await loadImageFromSrc(safeUrl, 2000, false);
    } catch (_) {
      return null;
    }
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
    const rad = Math.min(r, Math.max(0, w / 2), Math.max(0, h / 2));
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

  function activityBadgeInfo(act) {
    const a = String(act || 'senderismo').toLowerCase();
    if (a.includes('bici') || a.includes('cicl') || a.includes('mtb')) return { icon: '🚴', label: 'Bicicleta', color: '#1d4ed8' };
    if (a.includes('corr') || a.includes('run') || a.includes('trail')) return { icon: '🏃', label: 'Correr / Trail', color: '#b45309' };
    if (a.includes('otro')) return { icon: '🧭', label: 'Exploración', color: '#6d28d9' };
    return { icon: '🥾', label: 'Senderismo', color: '#1b4d3a' };
  }

  function dirTypeArrowLabel(dirType) {
    const t = String(dirType || '').toLowerCase();
    if (t === 'left') return { arrow: '↰', label: 'Giro izquierda', color: '#1d4ed8' };
    if (t === 'right') return { arrow: '↱', label: 'Giro derecha', color: '#15803d' };
    if (t === 'slight-left') return { arrow: '↖', label: 'Desvío izq.', color: '#2563eb' };
    if (t === 'slight-right') return { arrow: '↗', label: 'Desvío der.', color: '#16a34a' };
    if (t === 'sharp-left') return { arrow: '↩', label: 'Giro cerrado izq.', color: '#1e40af' };
    if (t === 'sharp-right') return { arrow: '↪', label: 'Giro cerrado der.', color: '#166534' };
    if (t === 'straight') return { arrow: '⬆', label: 'Seguir recto', color: '#0f766e' };
    if (t === 'uturn') return { arrow: '🔄', label: 'Cambio sentido', color: '#7c3aed' };
    if (t === 'danger') return { arrow: '⚠️', label: 'Precaución', color: '#b91c1c' };
    return { arrow: '↱', label: dirType || 'Indicación', color: '#b45309' };
  }

  /* ========================================================================
     Aligned Topographic Map Renderer (Web Mercator exact tile + track match)
     ======================================================================== */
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

  async function renderAlignedMapCard(ctx, x, y, w, h, route, analyzed, _thumbImgObj, pois, opts = {}) {
    // Field-map matted frame
    drawRoundedRect(ctx, x, y, w, h, 16, '#fffdf7', '#c5b494', 2.5);

    const inset = 8;
    const mx = x + inset;
    const my = y + inset;
    const mw = w - inset * 2;
    const mh = h - inset * 2;

    const pts = (analyzed && analyzed.points) || (route && route.track) || [];
    const safePois = Array.isArray(pois) ? pois : [];
    const safeDirPts = Array.isArray(opts.dirPoints) ? opts.dirPoints : (Array.isArray(route && route.dirPoints) ? route.dirPoints : []);
    const mapLayer = opts.mapLayer || 'osm';
    const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};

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
    drawRoundedRect(ctx, mx, my, mw, mh, 10, null, null);
    ctx.clip();

    // Base fallback topographic parchment grid
    ctx.fillStyle = '#edf3ec';
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = 'rgba(27, 77, 58, 0.10)';
    ctx.lineWidth = 1;
    for (let gx = mx + 48; gx < mx + mw; gx += 48) {
      ctx.beginPath();
      ctx.moveTo(gx, my);
      ctx.lineTo(gx, my + mh);
      ctx.stroke();
    }
    for (let gy = my + 48; gy < my + mh; gy += 48) {
      ctx.beginPath();
      ctx.moveTo(mx, gy);
      ctx.lineTo(mx + mw, gy);
      ctx.stroke();
    }

    if (Number.isFinite(minLat) && Number.isFinite(maxLat) && Number.isFinite(minLon) && Number.isFinite(maxLon)) {
      const padSide = 42;
      const padTop = 36;
      const padBot = 72;
      const fitW = Math.max(40, mw - padSide * 2);
      const fitH = Math.max(40, mh - padTop - padBot);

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
      const originX = centerPx.x - mw / 2;
      const originY = centerPx.y - (padTop + fitH / 2);

      const toXY = (lat, lon) => {
        const p = mercatorProject(Number(lat), Number(lon), zoom);
        return {
          px: mx + (p.x - originX),
          py: my + (p.y - originY)
        };
      };

      const maxTileIdx = Math.pow(2, zoom) - 1;
      const tx0 = Math.max(0, Math.floor(originX / 256));
      const tx1 = Math.min(maxTileIdx, Math.floor((originX + mw) / 256));
      const ty0 = Math.max(0, Math.floor(originY / 256));
      const ty1 = Math.min(maxTileIdx, Math.floor((originY + mh) / 256));
      const tileJobs = [];
      for (let tx = tx0; tx <= tx1; tx++) {
        for (let ty = ty0; ty <= ty1; ty++) {
          tileJobs.push({ tx, ty });
        }
      }
      if (tileJobs.length <= 28) {
        const loaded = await Promise.all(
          tileJobs.map(async ({ tx, ty }) => {
            const urls = getPdfTileUrls(mapLayer, zoom, tx, ty);
            const imgs = await Promise.all(urls.map((u) => loadImageFromSrc(u, 2500)));
            return { tx, ty, imgs };
          })
        );
        let corsAllowed = null;
        for (const item of loaded) {
          const dx = mx + (item.tx * 256 - originX);
          const dy = my + (item.ty * 256 - originY);
          for (const img of item.imgs) {
            if (!img || !img.width) continue;
            if (corsAllowed === null) corsAllowed = isImageCorsSafe(img);
            if (!corsAllowed) break;
            try {
              ctx.drawImage(img, dx, dy, 256, 256);
            } catch (_) {}
          }
        }
      }

      // Draw track line
      if (pts.length >= 2) {
        ctx.beginPath();
        pts.forEach((p, idx) => {
          const { px, py } = toXY(p.lat, p.lon);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 7.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();

        ctx.strokeStyle = mapLayer === 'sat' ? '#facc15' : '#c81e1e';
        ctx.lineWidth = 4.2;
        ctx.stroke();

        const drawSmallPin = (px, py, radius, bg, lbl, fontSize) => {
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.fillStyle = bg;
          ctx.fill();
          ctx.lineWidth = 1.8;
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
        drawSmallPin(pEnd.px, pEnd.py, 14, '#dc2626', 'M', 15);
        drawSmallPin(pStart.px, pStart.py, 14, '#16a34a', 'S', 15);

        safeDirPts.slice(0, 40).forEach((dp) => {
          if (!dp || !Number.isFinite(Number(dp.lat)) || !Number.isFinite(Number(dp.lon))) return;
          const { px, py } = toXY(dp.lat, dp.lon);
          const isLeft = String(dp.dirType || '').includes('left');
          drawSmallPin(px, py, 8, isLeft ? '#2563eb' : '#16a34a', isLeft ? '↖' : '↗', 10);
        });

        safePois.slice(0, 60).forEach((poi, idx) => {
          if (!poi || !Number.isFinite(Number(poi.lat)) || !Number.isFinite(Number(poi.lon))) return;
          const { px, py } = toXY(poi.lat, poi.lon);
          const cat = cats[poi.category] || {};
          drawSmallPin(px, py, 13, cat.color || '#d97706', idx < 99 ? String(idx + 1) : '', 14);
        });
      }
    }

    ctx.restore();

    // Subtle compass rose medallion top-right
    const crX = mx + mw - 38;
    const crY = my + 38;
    ctx.beginPath();
    ctx.arc(crX, crY, 26, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(247, 242, 228, 0.94)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.forest;
    ctx.stroke();
    ctx.fillStyle = '#c81e1e';
    ctx.beginPath();
    ctx.moveTo(crX, crY - 17);
    ctx.lineTo(crX - 6, crY - 2);
    ctx.lineTo(crX + 6, crY - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.forest;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', crX, crY + 11);

    // Bottom-left topographic summary ribbon (optional; hidden in clean documentary videos)
    if (!opts.hideStatsPill) {
      const s = (analyzed && analyzed.stats) || {};
      const ribbonText = `${(s.distanceKm || 0).toFixed(2)} km · +${Math.round(s.ascentM || 0)} / -${Math.round(s.descentM || 0)} m`;
      ctx.font = 'bold 21px sans-serif';
      const rw = Math.min(mw - 24, Math.max(250, ctx.measureText(ribbonText).width + 36));
      drawRoundedRect(ctx, mx + 12, my + mh - 54, rw, 42, 10, 'rgba(27, 46, 38, 0.90)', 'rgba(255,255,255,0.32)', 1.2);
      ctx.fillStyle = '#fffdf7';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(ribbonText, mx + 28, my + mh - 33);
    }
  }

  function drawElevationChart(ctx, x, y, w, h, analyzed, stops = []) {
    drawRoundedRect(ctx, x, y, w, h, 14, 'rgba(255, 253, 247, 0.94)', PALETTE.cardBorder, 1.8);
    const pts = (analyzed && analyzed.points) || [];
    if (pts.length < 2) return;
    const minE = Math.floor(analyzed.stats.minEle || 0);
    const maxE = Math.ceil(Math.max(minE + 10, analyzed.stats.maxEle || 100));
    const totalKm = Math.max(0.1, analyzed.stats.distanceKm || 1);
    const padL = 96, padR = 30, padT = 62, padB = 54;
    const gw = w - padL - padR;
    const gh = h - padT - padB;

    ctx.fillStyle = PALETTE.forest;
    ctx.font = 'bold 28px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('Perfil de altitud (m)', x + 20, y + 14);

    ctx.strokeStyle = '#e5dcc8';
    ctx.lineWidth = 1.4;
    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = PALETTE.inkMuted;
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
      ctx.fillText(`${val} m`, x + padL - 12, gy);
    }

    const step = Math.max(1, Math.floor(pts.length / 240));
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
    ctx.strokeStyle = PALETTE.forest;
    ctx.lineWidth = 4.2;
    ctx.stroke();

    ctx.lineTo(x + padL + gw, y + padT + gh);
    ctx.lineTo(x + padL, y + padT + gh);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, y + padT, 0, y + padT + gh);
    grad.addColorStop(0, 'rgba(27, 77, 58, 0.30)');
    grad.addColorStop(1, 'rgba(27, 77, 58, 0.04)');
    ctx.fillStyle = grad;
    ctx.fill();

    // Plot numbered guide stops along the elevation profile
    if (Array.isArray(stops) && stops.length > 0) {
      stops.slice(0, 18).forEach((st, idx) => {
        if (!st || !Number.isFinite(st.routeKm)) return;
        const frac = Math.max(0, Math.min(1, st.routeKm / totalKm));
        const sx = x + padL + frac * gw;
        const eleVal = Number.isFinite(st.eleM) ? st.eleM : minE;
        const sy = y + padT + gh - (Math.max(0, Math.min(1, (eleVal - minE) / (maxE - minE)))) * gh;
        ctx.beginPath();
        ctx.arc(sx, sy, 12, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.ochre;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), sx, sy + 0.5);
      });
    }

    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    [0, 0.5, 1].forEach((r) => {
      const px = x + padL + gw * r;
      ctx.fillText(`${(totalKm * r).toFixed(1)} km`, px, y + padT + gh + 12);
    });
  }

  /* ========================================================================
     Designer Travel-Journal Watermarks (Vector Art, 100% Offline)
     ======================================================================== */
  function drawCompassWatermark(ctx, cx, cy, r, alpha = 0.085) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#5c462d';
    ctx.fillStyle = '#5c462d';

    // Outer calibrated degree rings
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Degree ticks every 15 deg
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const major = deg % 45 === 0;
      const r0 = major ? r * 0.80 : r * 0.88;
      ctx.lineWidth = major ? 2 : 1.1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(rad) * r0, Math.sin(rad) * r0);
      ctx.lineTo(Math.cos(rad) * r, Math.sin(rad) * r);
      ctx.stroke();
    }

    // 4 secondary ordinal points (NE, SE, SW, NW)
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate(((i * 90 + 45) * Math.PI) / 180);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.62);
      ctx.lineTo(r * 0.09, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.62);
      ctx.lineTo(-r * 0.09, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // 4 primary cardinal points (N, E, S, O)
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * 90 * Math.PI) / 180);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.84);
      ctx.lineTo(r * 0.14, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fillStyle = i === 0 ? '#1b4d3a' : '#5c462d';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.84);
      ctx.lineTo(-r * 0.14, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }

    // Center pivot rosette
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.08, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.paper;
    ctx.fill();
    ctx.stroke();

    // Cardinal letters
    ctx.fillStyle = '#3f3020';
    ctx.font = `bold ${Math.round(r * 0.18)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 0, -r * 1.13);
    ctx.fillText('S', 0, r * 1.13);
    ctx.fillText('E', r * 1.13, 0);
    ctx.fillText('O', -r * 1.13, 0);
    ctx.restore();
  }

  function drawTopographicContoursWatermark(ctx, ox, oy, scale = 1, alpha = 0.075) {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#6c563a';
    ctx.fillStyle = '#6c563a';

    // Concentric organic elevation loops
    const rings = [42, 74, 108, 146, 186, 228, 272];
    rings.forEach((rad, ri) => {
      ctx.lineWidth = ri % 2 === 0 ? 1.8 : 1.1;
      ctx.beginPath();
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const wobble =
          1 +
          0.16 * Math.sin(a * 2 + ri * 0.35) +
          0.10 * Math.cos(a * 3 - ri * 0.4) +
          0.05 * Math.sin(a * 5 + 0.7);
        const rx = Math.cos(a) * rad * 1.32 * wobble;
        const ry = Math.sin(a) * rad * 0.86 * wobble;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.stroke();
    });

    // Subtle elevation contour numbers
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('520m', 12, -32);
    ctx.fillText('380m', 96, -78);
    ctx.fillText('240m', 184, -124);
    ctx.restore();
  }

  function drawTravelStampWatermark(ctx, cx, cy, r = 82, angleRad = -0.22, alpha = 0.08) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#7c3f1d';
    ctx.fillStyle = '#7c3f1d';

    // Double stamp ring + inner dashed ring
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, r - 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, r - 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Banner text inside stamp
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★ EXPEDICIÓN ★', 0, -r + 17);
    ctx.fillText('GEODATA · CAMPO', 0, r - 17);

    // Mountain peaks emblem in center
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-36, 16);
    ctx.lineTo(-14, -16);
    ctx.lineTo(2, 4);
    ctx.lineTo(16, -12);
    ctx.lineTo(36, 16);
    ctx.closePath();
    ctx.stroke();
    // Sun over peak
    ctx.beginPath();
    ctx.arc(20, -24, 6, 0, Math.PI * 2);
    ctx.fill();

    // Wavy postal cancellation lines trailing right
    ctx.lineWidth = 1.8;
    for (let li = -1; li <= 1; li++) {
      const ly = li * 13;
      ctx.beginPath();
      for (let wx = r + 6; wx <= r + 104; wx += 8) {
        const wy = ly + Math.sin((wx - r) * 0.22) * 3.8;
        if (wx === r + 6) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMountainTrailWatermark(ctx, x, y, w, h, alpha = 0.075) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#1b4d3a';
    ctx.fillStyle = '#1b4d3a';

    // Distant mountain range silhouette
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.lineTo(w * 0.16, h * 0.30);
    ctx.lineTo(w * 0.28, h * 0.56);
    ctx.lineTo(w * 0.46, h * 0.14);
    ctx.lineTo(w * 0.62, h * 0.52);
    ctx.lineTo(w * 0.78, h * 0.24);
    ctx.lineTo(w, h * 0.68);
    ctx.stroke();

    // Winding dashed hiking trail with X destination & pin
    ctx.setLineDash([9, 7]);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(w * 0.05, h * 0.92);
    ctx.bezierCurveTo(w * 0.28, h * 0.66, w * 0.52, h * 1.02, w * 0.88, h * 0.76);
    ctx.stroke();
    ctx.setLineDash([]);

    // Trail destination X
    const dx = w * 0.88, dy = h * 0.76;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(dx - 8, dy - 8);
    ctx.lineTo(dx + 8, dy + 8);
    ctx.moveTo(dx + 8, dy - 8);
    ctx.lineTo(dx - 8, dy + 8);
    ctx.stroke();

    // Minimalist pine trees along ridge base
    const pines = [0.12, 0.20, 0.68, 0.74];
    pines.forEach((pf) => {
      const px = w * pf;
      const py = h * 0.78;
      ctx.beginPath();
      ctx.moveTo(px, py - 24);
      ctx.lineTo(px - 10, py);
      ctx.lineTo(px + 10, py);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  }

  function drawCoverCornerOrnaments(ctx, x, y, w, h, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.2;
    const sz = 22;
    const corners = [
      [x, y, 1, 1],
      [x + w, y, -1, 1],
      [x, y + h, 1, -1],
      [x + w, y + h, -1, -1]
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * 10, cy + sy * (10 + sz));
      ctx.lineTo(cx + sx * 10, cy + sy * 10);
      ctx.lineTo(cx + sx * (10 + sz), cy + sy * 10);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + sx * 18, cy + sy * 18, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ========================================================================
     Field Notebook Canvas Document Builder (9:16 mobile + clickable PDF links)
     ======================================================================== */
  function drawNotebookPaper(ctx, isCover, headerTitle, pageIdx = 0) {
    // Rich warm archival travel-journal parchment gradient
    const bgGrad = ctx.createLinearGradient(0, 0, PAGE_W, PAGE_H);
    bgGrad.addColorStop(0, '#fbf7eb');
    bgGrad.addColorStop(0.5, '#f6efdd');
    bgGrad.addColorStop(1, '#eee2c7');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Subtle vintage paper fiber grain
    ctx.fillStyle = 'rgba(138, 114, 78, 0.03)';
    for (let gy = 8; gy < PAGE_H; gy += 12) {
      ctx.fillRect(SPINE_W, gy, PAGE_W - SPINE_W, 1.5);
    }

    // Subtle field-notebook dot grid
    ctx.fillStyle = 'rgba(130, 112, 82, 0.13)';
    const dotStep = 36;
    for (let gx = SPINE_W + 28; gx < PAGE_W - 18; gx += dotStep) {
      for (let gy = 34; gy < PAGE_H - 40; gy += dotStep) {
        ctx.fillRect(gx, gy, 2, 2);
      }
    }

    // Designer Travel Watermarks (crisp yet subtle so text & photos pop on mobile)
    if (isCover) {
      drawTopographicContoursWatermark(ctx, PAGE_W - 70, 210, 1.05, 0.11);
      drawTravelStampWatermark(ctx, 185, 255, 78, -0.24, 0.10);
      drawCompassWatermark(ctx, PAGE_W - 135, PAGE_H - 185, 138, 0.12);
      drawMountainTrailWatermark(ctx, 74, PAGE_H - 220, 320, 125, 0.105);
    } else if (pageIdx % 2 === 1) {
      drawTopographicContoursWatermark(ctx, PAGE_W - 40, 240, 0.98, 0.095);
      drawCompassWatermark(ctx, PAGE_W - 140, PAGE_H - 205, 142, 0.11);
      drawMountainTrailWatermark(ctx, 64, PAGE_H - 230, 330, 120, 0.095);
    } else {
      drawTravelStampWatermark(ctx, PAGE_W - 185, 215, 84, 0.18, 0.10);
      drawTopographicContoursWatermark(ctx, 90, PAGE_H - 165, 0.95, 0.095);
      drawMountainTrailWatermark(ctx, PAGE_W - 390, PAGE_H - 210, 320, 120, 0.095);
    }

    // Left leather-green binding spine with subtle depth bevel + ochre saddle-stitch
    const spineGrad = ctx.createLinearGradient(0, 0, SPINE_W + 22, 0);
    spineGrad.addColorStop(0, '#14382a');
    spineGrad.addColorStop(0.55, '#1f513e');
    spineGrad.addColorStop(0.64, 'rgba(20, 45, 34, 0.16)');
    spineGrad.addColorStop(1, 'rgba(20, 45, 34, 0)');
    ctx.fillStyle = spineGrad;
    ctx.fillRect(0, 0, SPINE_W + 22, PAGE_H);

    ctx.strokeStyle = PALETTE.spineStitch;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([9, 6]);
    ctx.beginPath();
    ctx.moveTo(SPINE_W + 5, 14);
    ctx.lineTo(SPINE_W + 5, PAGE_H - 14);
    ctx.stroke();
    ctx.setLineDash([]);

    if (!isCover) {
      // Interior running notebook header (crisp & large for mobile)
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('🧭 GUÍA DE CAMPO', MARGIN_L, 18);
      const rawHdr = String(headerTitle || 'Ruta').trim();
      const shortHdr = rawHdr.length > 32 ? rawHdr.slice(0, 31).trim() + '…' : rawHdr;
      ctx.textAlign = 'right';
      ctx.font = 'italic 20px Georgia, serif';
      ctx.fillText(shortHdr, PAGE_W - MARGIN_R, 18);
      ctx.strokeStyle = PALETTE.forest;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(MARGIN_L, 48);
      ctx.lineTo(PAGE_W - MARGIN_R, 48);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.spineStitch;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(MARGIN_L, 53);
      ctx.lineTo(PAGE_W - MARGIN_R, 53);
      ctx.stroke();
    }
  }

  function createNotebookDocument(docTitle) {
    const pages = []; // { canvas, ctx, links: [] }
    let cur = null;
    let cursorY = MARGIN_TOP;

    const startPage = (isCover = false) => {
      const canvas = document.createElement('canvas');
      canvas.width = PAGE_W;
      canvas.height = PAGE_H;
      const ctx = canvas.getContext('2d');
      drawNotebookPaper(ctx, isCover, docTitle, pages.length);
      cur = { canvas, ctx, links: [], isCover };
      pages.push(cur);
      cursorY = isCover ? 34 : MARGIN_TOP + 10;
      return cur;
    };

    const ensureSpace = (neededH) => {
      if (!cur) startPage(false);
      if (cursorY + neededH > PAGE_H - MARGIN_BOTTOM) {
        startPage(false);
      }
    };

    const addLinkRect = (x, y, w, h, url) => {
      if (!cur || !url || !/^https?:\/\//i.test(url)) return;
      cur.links.push({ x, y, w, h, url });
    };

    const drawSectionBanner = (numeral, title, badgeText = '') => {
      ensureSpace(240);
      const ctx = cur.ctx;
      const y = cursorY;
      // Warm forest ribbon tab with gold bottom trim
      drawRoundedRect(ctx, MARGIN_L, y, CONTENT_W, 78, 14, PALETTE.forest, null);
      ctx.fillStyle = PALETTE.spineStitch;
      ctx.fillRect(MARGIN_L + 14, y + 73, CONTENT_W - 28, 3.5);
      // Ochre numeral pill on left
      drawRoundedRect(ctx, MARGIN_L + 12, y + 14, 64, 50, 10, PALETTE.spineStitch, null);
      ctx.fillStyle = '#fffdf7';
      ctx.font = 'bold 28px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(numeral, MARGIN_L + 44, y + 40);

      ctx.fillStyle = '#fffdf7';
      ctx.font = 'bold 35px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const maxTitleW = CONTENT_W - (badgeText ? 255 : 102);
      ctx.fillText(title, MARGIN_L + 90, y + 40, maxTitleW);

      if (badgeText) {
        ctx.font = 'bold 21px sans-serif';
        const bw = Math.min(180, ctx.measureText(badgeText).width + 32);
        drawRoundedRect(ctx, MARGIN_L + CONTENT_W - bw - 12, y + 20, bw, 38, 19, 'rgba(255,253,247,0.22)', 'rgba(255,253,247,0.48)', 1.4);
        ctx.fillStyle = '#fef3c7';
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, MARGIN_L + CONTENT_W - bw / 2 - 12, y + 40);
      }
      cursorY += 98;
    };

    const finalizeToPdfPages = () => {
      const total = pages.length;
      return pages.map((pg, idx) => {
        const ctx = pg.ctx;
        if (!pg.isCover) {
          ctx.strokeStyle = PALETTE.rule;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(MARGIN_L, PAGE_H - 58);
          ctx.lineTo(PAGE_W - MARGIN_R, PAGE_H - 58);
          ctx.stroke();
        }
        ctx.fillStyle = PALETTE.inkMuted;
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('geoData GPS · Guía de Campo', MARGIN_L, PAGE_H - 29);
        ctx.textAlign = 'right';
        ctx.font = 'bold 21px Georgia, serif';
        ctx.fillStyle = PALETTE.forest;
        ctx.fillText(`pág. ${idx + 1} / ${total}`, PAGE_W - MARGIN_R, PAGE_H - 29);

        const dataUrl = pg.canvas.toDataURL('image/jpeg', 0.87);
        return {
          jpg: dataUrlToUint8(dataUrl),
          links: pg.links
        };
      });
    };

    return {
      get ctx() { return cur.ctx; },
      get y() { return cursorY; },
      set y(v) { cursorY = v; },
      startPage,
      ensureSpace,
      addLinkRect,
      drawSectionBanner,
      finalizeToPdfPages
    };
  }

  /* ========================================================================
     Rich Markdown & Multimedia Parser + Mobile Field Notebook Renderer
     ======================================================================== */
  function cleanCommentText(raw) {
    let s = String(raw || '').replace(/\r/g, '');
    // Strip internal AI filter blocks if any leaked into text
    s = s.replace(/GEODATA_FILTER[\s\S]*?END_GEODATA_FILTER/g, '');
    s = s.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '');
    return s.trim();
  }

  function parseInlineSegments(text) {
    // Returns array of { text, bold, italic, code, url }
    const segments = [];
    const str = String(text || '');
    // Tokenize: [label](url), **bold**, *italic*, `code`, or bare https:// URLs
    const re = /(\[([^\]]+)\]\(((?:https?:\/\/|geo:)[^)\s]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\n]+)\*|`([^`]+)`|(https?:\/\/[^\s)<>]+))/g;
    let lastIdx = 0;
    let m;
    while ((m = re.exec(str)) !== null) {
      if (m.index > lastIdx) {
        segments.push({ text: str.slice(lastIdx, m.index), bold: false, italic: false, code: false, url: '' });
      }
      if (m[2] && m[3]) {
        const cleanUrl = m[3].replace(/[),.;]+$/, '');
        segments.push({ text: m[2], bold: false, italic: false, code: false, url: /^https?:\/\//i.test(cleanUrl) ? cleanUrl : '' });
      } else if (m[4] || m[5]) {
        segments.push({ text: m[4] || m[5], bold: true, italic: false, code: false, url: '' });
      } else if (m[6]) {
        segments.push({ text: m[6], bold: false, italic: true, code: false, url: '' });
      } else if (m[7]) {
        segments.push({ text: m[7], bold: false, italic: false, code: true, url: '' });
      } else if (m[8]) {
        const cleanUrl = m[8].replace(/[),.;]+$/, '');
        let shortLbl = cleanUrl.replace(/^https?:\/\/(www\.)?/i, '');
        if (shortLbl.length > 34) shortLbl = shortLbl.slice(0, 31) + '…';
        segments.push({ text: shortLbl, bold: false, italic: false, code: false, url: cleanUrl });
      }
      lastIdx = re.lastIndex;
    }
    if (lastIdx < str.length) {
      segments.push({ text: str.slice(lastIdx), bold: false, italic: false, code: false, url: '' });
    }
    return segments;
  }

  function layoutRichParagraph(ctx, text, maxW, baseSize = 23, family = 'sans-serif') {
    const segs = parseInlineSegments(text);
    const words = [];
    for (const seg of segs) {
      const parts = seg.text.split(/(\s+)/);
      for (const p of parts) {
        if (!p) continue;
        words.push({
          text: p,
          isSpace: /^\s+$/.test(p),
          bold: seg.bold,
          italic: seg.italic,
          code: seg.code,
          url: seg.url
        });
      }
    }
    const fontFor = (w) => {
      if (w.code) return `600 ${Math.round(baseSize * 0.9)}px monospace`;
      const weight = w.bold ? 'bold ' : '';
      const style = w.italic ? 'italic ' : '';
      return `${style}${weight}${baseSize}px ${family}`;
    };

    const lines = [];
    let curLine = [];
    let curW = 0;

    for (const w of words) {
      if (w.isSpace && curLine.length === 0) continue;
      ctx.font = fontFor(w);
      const ww = ctx.measureText(w.text).width;
      if (curLine.length > 0 && curW + ww > maxW && !w.isSpace) {
        // trim trailing spaces
        while (curLine.length && curLine[curLine.length - 1].isSpace) curLine.pop();
        lines.push(curLine);
        curLine = [];
        curW = 0;
      }
      curLine.push({ ...w, width: ww, font: fontFor(w) });
      curW += ww;
    }
    while (curLine.length && curLine[curLine.length - 1].isSpace) curLine.pop();
    if (curLine.length) lines.push(curLine);
    return lines;
  }

  function drawRichLine(doc, line, x, y, baseSize = 23, baseColor = PALETTE.ink) {
    const ctx = doc.ctx;
    let cx = x;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (const tok of line) {
      ctx.font = tok.font;
      if (tok.code) {
        drawRoundedRect(ctx, cx - 2, y - 1, tok.width + 4, baseSize + 5, 5, '#ede5d2', null);
        ctx.fillStyle = PALETTE.forest;
      } else if (tok.url) {
        ctx.fillStyle = PALETTE.link;
      } else {
        ctx.fillStyle = baseColor;
      }
      ctx.fillText(tok.text, cx, y);
      if (tok.url && !tok.isSpace) {
        ctx.strokeStyle = PALETTE.link;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx, y + baseSize + 2);
        ctx.lineTo(cx + tok.width, y + baseSize + 2);
        ctx.stroke();
        doc.addLinkRect(cx, y - 2, tok.width, baseSize + 8, tok.url);
      }
      cx += tok.width;
    }
  }

  function normSearchText(txt) {
    return String(txt || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseMarkdownBlocks(rawText, resolveImgSrc) {
    const clean = cleanCommentText(rawText);
    if (!clean) return { blocks: [], usedPhotos: new Set(), usedLinks: new Set() };
    const rawLines = clean.split('\n');
    const blocks = [];
    const usedPhotos = new Set();
    const usedLinks = new Set();

    const extractInlineImageOrText = (line) => {
      // Match ![alt](src), image links [alt](https://...jpg|png|webp|gif), or bare image URLs
      const imgRe = /!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(((?:https?:\/\/|data:image\/)[^)\s]+\.(?:jpe?g|png|webp|gif)(?:\?[^)\s]*)?)\)|(https?:\/\/[^\s<>"')\]}]+\.(?:jpe?g|png|webp|gif)(?:\?[^\s<>"')\]}]*)?)/gi;
      let m;
      let last = 0;
      const pieces = [];
      while ((m = imgRe.exec(line)) !== null) {
        const before = line.slice(last, m.index).trim();
        if (before) pieces.push({ type: 'text', text: before });
        const rawAlt = m[1] !== undefined ? m[1] : (m[3] || '');
        const rawSrc = m[2] || m[4] || m[5] || '';
        const src = resolveImgSrc(rawSrc);
        if (src) {
          usedPhotos.add(src);
          pieces.push({ type: 'image', src, caption: String(rawAlt || '').trim() });
        } else if (rawAlt) {
          pieces.push({ type: 'text', text: String(rawAlt).trim() });
        }
        last = imgRe.lastIndex;
      }
      const after = line.slice(last).trim();
      if (after) pieces.push({ type: 'text', text: after });
      return pieces;
    };

    const collectLinks = (str) => {
      const lre = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gi;
      let lm;
      while ((lm = lre.exec(str)) !== null) {
        const u = lm[2].replace(/[),.;]+$/, '');
        if (!/\.(jpe?g|png|webp|gif)(\?|$)/i.test(u)) usedLinks.add(u);
      }
    };

    let i = 0;
    while (i < rawLines.length) {
      const ln = rawLines[i].trim();
      if (!ln) {
        i++;
        continue;
      }
      if (/^[-*_]{3,}$/.test(ln)) {
        blocks.push({ type: 'hr' });
        i++;
        continue;
      }
      // Markdown heading #, ##, ###
      const hMatch = ln.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        blocks.push({ type: 'heading', level: hMatch[1].length, text: hMatch[2].replace(/\*\*/g, '').trim() });
        i++;
        continue;
      }
      // Markdown table | a | b |
      if (ln.startsWith('|') && ln.endsWith('|')) {
        const rows = [];
        while (i < rawLines.length && rawLines[i].trim().startsWith('|') && rawLines[i].trim().endsWith('|')) {
          const rowRaw = rawLines[i].trim().slice(1, -1).split('|').map((c) => c.trim());
          if (!rowRaw.every((c) => /^[-:\s]+$/.test(c))) {
            rows.push(rowRaw);
          }
          i++;
        }
        if (rows.length) blocks.push({ type: 'table', rows });
        continue;
      }
      // Blockquote >
      if (ln.startsWith('>')) {
        const qLines = [];
        while (i < rawLines.length && rawLines[i].trim().startsWith('>')) {
          qLines.push(rawLines[i].trim().replace(/^>\s*/, ''));
          i++;
        }
        const qTxt = qLines.join(' ').trim();
        collectLinks(qTxt);
        if (qTxt) blocks.push({ type: 'quote', text: qTxt });
        continue;
      }
      // Bullet list - / * / •
      const bMatch = ln.match(/^[-*•]\s+(.+)$/);
      if (bMatch) {
        collectLinks(bMatch[1]);
        const pieces = extractInlineImageOrText(bMatch[1]);
        for (const p of pieces) {
          if (p.type === 'image') blocks.push(p);
          else blocks.push({ type: 'bullet', text: p.text });
        }
        i++;
        continue;
      }
      // Ordered list 1.
      const oMatch = ln.match(/^(\d+)[.)]\s+(.+)$/);
      if (oMatch) {
        collectLinks(oMatch[2]);
        const pieces = extractInlineImageOrText(oMatch[2]);
        for (const p of pieces) {
          if (p.type === 'image') blocks.push(p);
          else blocks.push({ type: 'ordered', num: oMatch[1], text: p.text });
        }
        i++;
        continue;
      }
      // Regular paragraph (may include inline images)
      collectLinks(ln);
      const pieces = extractInlineImageOrText(ln);
      for (const p of pieces) {
        if (p.type === 'image') blocks.push(p);
        else blocks.push({ type: 'paragraph', text: p.text });
      }
      i++;
    }
    return { blocks, usedPhotos, usedLinks };
  }

  function drawPolaroidPhoto(doc, img, x, y, maxW, maxH, caption = '') {
    if (!img || !img.width || !img.height) return 0;
    const pad = 12;
    const capH = caption ? 48 : 10;
    const ratio = Math.min((maxW - pad * 2) / img.width, (maxH - pad - capH) / img.height);
    const dw = Math.max(90, Math.round(img.width * ratio));
    const dh = Math.max(90, Math.round(img.height * ratio));
    const frameW = Math.min(maxW, Math.max(dw + pad * 2, Math.min(maxW, 340)));
    const frameH = dh + pad + capH + 10;
    const fx = x + Math.round((maxW - frameW) / 2);

    const ctx = doc.ctx;
    ctx.save();
    ctx.shadowColor = 'rgba(38, 33, 28, 0.19)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 6;
    drawRoundedRect(ctx, fx, y, frameW, frameH, 13, '#ffffff', PALETTE.cardBorder, 1.8);
    ctx.restore();

    const ix = fx + Math.round((frameW - dw) / 2);
    const iy = y + pad;
    ctx.drawImage(img, ix, iy, dw, dh);
    ctx.strokeStyle = 'rgba(130, 112, 82, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ix, iy, dw, dh);

    if (caption) {
      ctx.fillStyle = PALETTE.inkSoft;
      ctx.font = 'italic 25px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(caption.slice(0, 56), fx + frameW / 2, iy + dh + 12, frameW - 24);
    }
    return frameH;
  }

  function drawPhotoGalleryGrid(doc, imgs, x, maxW, captions = []) {
    const valid = [];
    (imgs || []).forEach((im, idx) => {
      if (im && im.width && im.height) valid.push({ im, cap: captions[idx] || '' });
    });
    if (!valid.length) return;
    // Huge full-width mobile-first photo presentation (one big crisp photo per row!)
    const targetMaxH = 700;
    for (const { im, cap } of valid) {
      const estH = Math.min(targetMaxH, Math.round(((maxW - 24) / im.width) * im.height) + (cap ? 70 : 34));
      doc.ensureSpace(Math.min(estH + 20, PAGE_H - MARGIN_TOP - MARGIN_BOTTOM - 20));
      const usedH = drawPolaroidPhoto(doc, im, x, doc.y, maxW, targetMaxH, cap);
      doc.y += usedH + 20;
    }
  }

  function drawLinkPills(doc, links, x, maxW) {
    const safe = (links || []).filter((l) => l && l.url && /^https?:\/\//i.test(l.url));
    if (!safe.length) return;
    const pillH = 52;
    const gap = 12;
    let cx = x;
    doc.ensureSpace(pillH + 16);
    for (const l of safe) {
      const ctx = doc.ctx;
      ctx.font = 'bold 24px sans-serif';
      const lbl = `🔗 ${String(l.label || l.url.replace(/^https?:\/\/(www\.)?/i, '')).slice(0, 32)}`;
      const pw = Math.min(maxW, Math.max(130, ctx.measureText(lbl).width + 36));
      if (cx > x && cx + pw > x + maxW) {
        doc.y += pillH + 12;
        doc.ensureSpace(pillH + 16);
        cx = x;
      }
      const c2 = doc.ctx;
      drawRoundedRect(c2, cx, doc.y, pw, pillH, 26, PALETTE.linkBg, '#84c2b2', 1.8);
      c2.fillStyle = PALETTE.link;
      c2.font = 'bold 24px sans-serif';
      c2.textAlign = 'left';
      c2.textBaseline = 'middle';
      c2.fillText(lbl, cx + 18, doc.y + pillH / 2, pw - 32);
      doc.addLinkRect(cx, doc.y, pw, pillH, l.url);
      cx += pw + gap;
    }
    doc.y += pillH + 18;
  }

  function renderMarkdownBlocks(doc, blocks, imgMap, x, maxW, opts = {}) {
    const baseSize = opts.baseSize || 34;
    const lineH = Math.round(baseSize * 1.44);
    const poiEntries = Array.isArray(opts.poiEntries) ? opts.poiEntries : [];
    const shownPoiSet = opts.shownPoiSet || new Set();
    const shownImgSrcs = opts.shownImgSrcs || new Set();
    let pendingHeadingPoi = null;

    const findMatchingPois = (snippet, limit = 2) => {
      if (!poiEntries.length || !snippet) return [];
      const hay = ` ${normSearchText(snippet)} `;
      if (hay.length < 6) return [];
      const found = [];
      for (const entry of poiEntries) {
        if (!entry || !entry.normName || shownPoiSet.has(entry.normName)) continue;
        if (hay.includes(` ${entry.normName} `)) {
          found.push(entry);
          if (found.length >= limit) break;
        }
      }
      return found;
    };

    const drawEmbeddedPoiPhotos = (entry) => {
      if (!entry || shownPoiSet.has(entry.normName)) return;
      shownPoiSet.add(entry.normName);
      const kmTxt = Number.isFinite(entry.routeKm) ? ` · Km ${entry.routeKm.toFixed(1)}` : '';
      const libTxt = entry.fromLibrary ? ' · 📚 Biblioteca' : '';
      const caption = `📍 ${entry.name}${kmTxt}${libTxt}`;
      const imgsToDraw = [];
      const caps = [];
      for (const src of (entry.photoSrcs || []).slice(0, 2)) {
        if (!src || shownImgSrcs.has(src)) continue;
        const im = imgMap.get(src);
        if (!im) continue;
        shownImgSrcs.add(src);
        imgsToDraw.push(im);
        caps.push(caps.length === 0 ? caption : `${entry.name} (${caps.length + 1})`);
      }
      if (imgsToDraw.length > 0) {
        drawPhotoGalleryGrid(doc, imgsToDraw, x, maxW, caps);
      }
    };

    const flushPendingHeadingPoi = () => {
      if (pendingHeadingPoi) {
        drawEmbeddedPoiPhotos(pendingHeadingPoi);
        pendingHeadingPoi = null;
      }
    };

    for (const blk of blocks) {
      if (blk.type === 'hr') {
        flushPendingHeadingPoi();
        doc.ensureSpace(28);
        const ctx = doc.ctx;
        ctx.strokeStyle = PALETTE.rule;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x, doc.y + 12);
        ctx.lineTo(x + maxW, doc.y + 12);
        ctx.stroke();
        doc.y += 28;
        continue;
      }
      if (blk.type === 'heading') {
        flushPendingHeadingPoi();
        const hSize = blk.level <= 2 ? 41 : 37;
        doc.ctx.font = `bold ${hSize}px Georgia, serif`;
        const hLines = wrapLines(doc.ctx, blk.text, maxW);
        const needH = hLines.length * (hSize + 10) + 28;
        doc.ensureSpace(needH);
        const ctx = doc.ctx;
        ctx.fillStyle = PALETTE.forest;
        ctx.font = `bold ${hSize}px Georgia, serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        doc.y += 10;
        hLines.forEach((ln) => {
          ctx.fillText(ln, x, doc.y);
          doc.y += hSize + 9;
        });
        if (blk.level <= 2) {
          ctx.strokeStyle = PALETTE.forestBorder;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x, doc.y);
          ctx.lineTo(x + Math.min(maxW, 320), doc.y);
          ctx.stroke();
          doc.y += 12;
        } else {
          doc.y += 8;
        }
        const hm = findMatchingPois(blk.text, 1);
        if (hm.length) pendingHeadingPoi = hm[0];
        continue;
      }
      if (blk.type === 'quote') {
        const qSize = Math.max(26, baseSize - 2);
        const qLineH = Math.round(qSize * 1.42);
        const qLines = layoutRichParagraph(doc.ctx, blk.text, maxW - 44, qSize, 'Georgia, serif');
        const boxH = qLines.length * qLineH + 30;
        doc.ensureSpace(Math.min(boxH + 18, 340));
        const startY = doc.y;
        const ctx = doc.ctx;
        drawRoundedRect(ctx, x, startY, maxW, boxH, 13, 'rgba(254, 243, 199, 0.92)', PALETTE.ochreBorder, 1.8);
        ctx.fillStyle = PALETTE.ochre;
        ctx.fillRect(x, startY + 8, 8, boxH - 16);
        doc.y = startY + 15;
        for (const qLine of qLines) {
          if (doc.y + qLineH > PAGE_H - MARGIN_BOTTOM) {
            doc.startPage(false);
          }
          drawRichLine(doc, qLine, x + 24, doc.y, qSize, PALETTE.inkSoft);
          doc.y += qLineH;
        }
        doc.y = Math.max(doc.y + 16, startY + boxH + 16);
        continue;
      }
      if (blk.type === 'table') {
        const rows = blk.rows || [];
        if (!rows.length) continue;
        const colCount = Math.max(1, rows[0].length);
        const colW = Math.floor(maxW / colCount);
        const tFont = colCount >= 4 ? 22 : 25;
        const tLineH = colCount >= 4 ? 30 : 34;
        for (let ri = 0; ri < rows.length; ri++) {
          const row = rows[ri];
          doc.ctx.font = ri === 0 ? `bold ${tFont}px sans-serif` : `${tFont}px sans-serif`;
          const cellLines = row.map((cell) => wrapLines(doc.ctx, String(cell || '').replace(/\*\*/g, ''), colW - 18));
          const maxLn = Math.max(1, ...cellLines.map((cl) => cl.length));
          const rowH = maxLn * tLineH + 20;
          doc.ensureSpace(ri === 0 && rows.length > 1 ? rowH * 2 + 16 : rowH + 6);
          const ctx = doc.ctx;
          drawRoundedRect(
            ctx,
            x,
            doc.y,
            maxW,
            rowH,
            ri === 0 ? 10 : 6,
            ri === 0 ? PALETTE.forestLight : (ri % 2 === 1 ? 'rgba(255,253,247,0.95)' : 'rgba(244,238,224,0.95)'),
            PALETTE.cardBorder,
            1.3
          );
          ctx.fillStyle = ri === 0 ? PALETTE.forest : PALETTE.ink;
          ctx.font = ri === 0 ? `bold ${tFont}px sans-serif` : `${tFont}px sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          cellLines.forEach((cl, ci) => {
            cl.forEach((ln, li) => {
              ctx.fillText(ln, x + ci * colW + 10, doc.y + 10 + li * tLineH, colW - 18);
            });
          });
          doc.y += rowH + 4;
        }
        doc.y += 14;
        flushPendingHeadingPoi();
        continue;
      }
      if (blk.type === 'image') {
        const img = imgMap.get(blk.src);
        if (!img) continue;
        shownImgSrcs.add(blk.src);
        const targetMaxH = 700;
        const estH = Math.min(targetMaxH, Math.round(((maxW - 24) / img.width) * img.height) + (blk.caption ? 70 : 36));
        doc.ensureSpace(Math.min(estH + 20, PAGE_H - MARGIN_TOP - MARGIN_BOTTOM - 20));
        const usedH = drawPolaroidPhoto(doc, img, x, doc.y, maxW, targetMaxH, blk.caption || '');
        doc.y += usedH + 20;
        continue;
      }
      if (blk.type === 'bullet' || blk.type === 'ordered') {
        const indent = 40;
        const pLines = layoutRichParagraph(doc.ctx, blk.text, maxW - indent, baseSize, 'sans-serif');
        for (let li = 0; li < pLines.length; li++) {
          doc.ensureSpace(lineH + 6);
          if (li === 0) {
            const ctx = doc.ctx;
            ctx.fillStyle = PALETTE.forest;
            ctx.font = `bold ${baseSize}px sans-serif`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(blk.type === 'ordered' ? `${blk.num}.` : '▸', x + 4, doc.y);
          }
          drawRichLine(doc, pLines[li], x + indent, doc.y, baseSize, PALETTE.ink);
          doc.y += lineH;
        }
        doc.y += 10;
        flushPendingHeadingPoi();
        findMatchingPois(blk.text, 2).forEach(drawEmbeddedPoiPhotos);
        continue;
      }
      // Standard paragraph
      const pLines = layoutRichParagraph(doc.ctx, blk.text, maxW, baseSize, 'sans-serif');
      for (const pLine of pLines) {
        doc.ensureSpace(lineH + 6);
        drawRichLine(doc, pLine, x, doc.y, baseSize, PALETTE.ink);
        doc.y += lineH;
      }
      doc.y += 14;
      flushPendingHeadingPoi();
      findMatchingPois(blk.text, 2).forEach(drawEmbeddedPoiPhotos);
    }
    flushPendingHeadingPoi();
  }

  /* ========================================================================
     PDF-1.4 Binary Packager (Mobile 9:16 MediaBox + Clickable URI Annotations)
     ======================================================================== */
  function dataUrlToUint8(dataUrl) {
    const comma = String(dataUrl || '').indexOf(',');
    const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : String(dataUrl || '');
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function escapePdfStr(s) {
    return String(s || '').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }

  function packJpegPagesIntoPdf(rawPages) {
    const enc = new TextEncoder();
    const chunks = [];
    let offset = 0;
    const offsets = [0]; // 1-indexed object offsets

    const pushBytes = (u8) => {
      chunks.push(u8);
      offset += u8.length;
    };
    const pushStr = (s) => pushBytes(enc.encode(s));

    const pages = rawPages.map((p) => (p instanceof Uint8Array ? { jpg: p, links: [] } : p));
    const n = pages.length;

    // Assign object IDs:
    // 1: Catalog, 2: Pages
    // For each page: pageObjId, contentObjId, imgObjId, plus one annotObjId per clickable link
    let nextId = 3;
    const pagePlan = pages.map((pg) => {
      const pId = nextId++;
      const cId = nextId++;
      const imId = nextId++;
      const annotIds = (pg.links || []).map(() => nextId++);
      return { pg, pId, cId, imId, annotIds };
    });
    const totalObjs = nextId - 1;

    pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

    offsets[1] = offset;
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    offsets[2] = offset;
    pushStr(`2 0 obj\n<< /Type /Pages /Count ${n} /Kids [${pagePlan.map((p) => `${p.pId} 0 R`).join(' ')}] >>\nendobj\n`);

    const ptWStr = PDF_PT_W.toFixed(2);
    const ptHStr = PDF_PT_H.toFixed(2);
    const scaleX = PDF_PT_W / PAGE_W;
    const scaleY = PDF_PT_H / PAGE_H;

    for (const plan of pagePlan) {
      const { pg, pId, cId, imId, annotIds } = plan;
      const streamCmd = `q\n${ptWStr} 0 0 ${ptHStr} 0 0 cm\n/Im0 Do\nQ\n`;
      const annotsEntry = annotIds.length ? ` /Annots [${annotIds.map((id) => `${id} 0 R`).join(' ')}]` : '';

      offsets[pId] = offset;
      pushStr(
        `${pId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptWStr} ${ptHStr}] /Resources << /XObject << /Im0 ${imId} 0 R >> >>${annotsEntry} /Contents ${cId} 0 R >>\nendobj\n`
      );

      offsets[cId] = offset;
      pushStr(`${cId} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}endstream\nendobj\n`);

      offsets[imId] = offset;
      pushStr(
        `${imId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${PAGE_W} /Height ${PAGE_H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpg.length} >>\nstream\n`
      );
      pushBytes(pg.jpg);
      pushStr('\nendstream\nendobj\n');

      for (let li = 0; li < annotIds.length; li++) {
        const aId = annotIds[li];
        const lk = pg.links[li];
        const x1 = (lk.x * scaleX).toFixed(2);
        const y1 = (PDF_PT_H - (lk.y + lk.h) * scaleY).toFixed(2);
        const x2 = ((lk.x + lk.w) * scaleX).toFixed(2);
        const y2 = (PDF_PT_H - lk.y * scaleY).toFixed(2);
        offsets[aId] = offset;
        pushStr(
          `${aId} 0 obj\n<< /Type /Annot /Subtype /Link /Rect [${x1} ${y1} ${x2} ${y2}] /Border [0 0 0] /A << /S /URI /URI (${escapePdfStr(lk.url)}) >> >>\nendobj\n`
        );
      }
    }

    const xrefPos = offset;
    pushStr(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
    for (let id = 1; id <= totalObjs; id++) {
      pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

    return new Blob(chunks, { type: 'application/pdf' });
  }

  /* ========================================================================
     Helpers to collect ALL photos from comments and POIs
     ======================================================================== */
  function collectUniquePhotos(obj) {
    const out = [];
    const seen = new Set();
    const isNative = Boolean(global.GeoDataAndroid && typeof global.GeoDataAndroid.fetchImageAsDataUrl === 'function');
    const push = (src) => {
      let raw = '';
      if (typeof src === 'string') raw = src;
      else if (src && typeof src === 'object') {
        raw = src.dataUrl || src.thumbDataUrl || src.jpegDataUrl || src.src || src.url || src.imageUrl || src.image || src.img || src.imgSrc || '';
        if (!raw && isNative && src.uri) raw = String(src.uri);
      }
      const s = typeof raw === 'string' ? raw.trim() : '';
      if (!s || seen.has(s)) return;
      seen.add(s);
      out.push(s);
    };
    if (obj) {
      if (isNative && obj.exif && obj.exif.nativeOriginUri) push(obj.exif.nativeOriginUri);
      if (obj.photo) push(obj.photo);
      if (Array.isArray(obj.photos)) obj.photos.forEach(push);
      if (obj.thumbDataUrl) push(obj.thumbDataUrl);
      if (obj.jpegDataUrl) push(obj.jpegDataUrl);
      if (obj.dataUrl) push(obj.dataUrl);
      if (obj.imageUrl) push(obj.imageUrl);
      if (obj.image) push(obj.image);
      if (obj.imgSrc) push(obj.imgSrc);
      if (Array.isArray(obj.decorativePhotos)) obj.decorativePhotos.forEach(push);
      if (obj.thumb) push(obj.thumb);
    }
    return out;
  }

  function stripPlainUrls(text) {
    if (!text) return '';
    return String(text)
      .replace(/\|\s*(?:🗺\s*Maps|🥾\s*Senderos|🌐\s*Web|Wikipedia)\s*:\s*https?:\/\/\S+/gi, '')
      .replace(/(?:🗺\s*Maps|🥾\s*Senderos|🌐\s*Web|Wikipedia)\s*:\s*https?:\/\/\S+/gi, '')
      .replace(/·\s*🗺\s*https?:\/\/\S+/gi, '')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  /* ========================================================================
     Unified Guide Stops Builder (Route POIs + Library POIs in route order)
     ======================================================================== */
  function approxDistMeters(lat1, lon1, lat2, lon2) {
    const dLat = (Number(lat2) - Number(lat1)) * 111320;
    const dLon = (Number(lon2) - Number(lon1)) * 111320 * Math.cos((((Number(lat1) + Number(lat2)) * 0.5) * Math.PI) / 180);
    return Math.hypot(dLat, dLon);
  }

  function projectCoordOntoTrack(lat, lon, pts) {
    if (!Array.isArray(pts) || !pts.length || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) {
      return { routeKm: null, distM: Infinity, eleM: null };
    }
    let bestDist = Infinity;
    let bestKm = 0;
    let bestEle = null;
    const step = pts.length > 600 ? Math.floor(pts.length / 400) : 1;
    for (let i = 0; i < pts.length; i += step) {
      const p = pts[i];
      if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lon))) continue;
      const d = approxDistMeters(lat, lon, p.lat, p.lon);
      if (d < bestDist) {
        bestDist = d;
        bestKm = Number.isFinite(Number(p.distKm)) ? Number(p.distKm) : 0;
        bestEle = Number.isFinite(Number(p.ele)) ? Number(p.ele) : null;
      }
    }
    return { routeKm: bestKm, distM: bestDist, eleM: bestEle };
  }

  function collectPoiAllLinks(poi) {
    const out = [];
    const seen = new Set();
    const push = (label, url) => {
      const u = typeof url === 'string' ? url.trim() : '';
      if (!/^https?:\/\//i.test(u) || seen.has(u)) return;
      seen.add(u);
      out.push({ label: String(label || 'Enlace').trim(), url: u });
    };
    if (!poi) return out;
    if (Array.isArray(poi.links)) {
      poi.links.forEach((l) => { if (l && l.url) push(l.label || 'Enlace', l.url); });
    } else if (poi.links && typeof poi.links === 'object') {
      Object.entries(poi.links).forEach(([k, u]) => push(k, u));
    }
    if (poi.wikiUrl) push('Wikipedia', poi.wikiUrl);
    if (poi.website) push('Web oficial', poi.website);
    if (poi.googleMapsUrl) push('Google Maps', poi.googleMapsUrl);
    if (poi.externalUrls && typeof poi.externalUrls === 'object') {
      Object.entries(poi.externalUrls).forEach(([k, u]) => push(k, u));
    }
    return out;
  }

  function buildUnifiedGuideStops(route, analyzed, libraryPois, comments, galleryPhotos = []) {
    const pts = (analyzed && analyzed.points) || (route && route.track) || [];
    const rawRoutePois = Array.isArray(route && route.pois) ? route.pois : [];
    const libList = Array.isArray(libraryPois) ? libraryPois : [];

    // Full text corpus of route description + multimedia comments to catch mentioned Library POIs
    const corpusNorm = ` ${normSearchText(
      [
        route && route.description,
        route && route.tips,
        ...(Array.isArray(comments) ? comments.map((c) => (c && c.text) || '') : [])
      ].filter(Boolean).join(' ')
    )} `;

    const usedLibIds = new Set();
    const unified = [];

    const mergeStopFields = (basePoi, libPoi) => {
      const photoSeen = new Set();
      const photoSrcs = [];
      const addPhotos = (obj) => {
        collectUniquePhotos(obj).forEach((s) => {
          if (!photoSeen.has(s)) { photoSeen.add(s); photoSrcs.push(s); }
        });
      };
      addPhotos(basePoi);
      if (libPoi) addPhotos(libPoi);

      const cmtSeen = new Set();
      const mergedCmts = [];
      const addCmts = (arr) => {
        if (!Array.isArray(arr)) return;
        for (const c of arr) {
          if (!c) continue;
          const k = `${c.date || ''}|${c.author || ''}|${c.text || ''}`;
          if (!cmtSeen.has(k)) {
            cmtSeen.add(k);
            mergedCmts.push(c);
          }
        }
      };
      addCmts(basePoi && basePoi.comments);
      if (libPoi) addCmts(libPoi.comments);
      mergedCmts.forEach((c) => addPhotos(c));

      const src = basePoi || libPoi || {};
      const lat = Number.isFinite(Number(src.lat)) ? Number(src.lat) : (libPoi ? Number(libPoi.lat) : NaN);
      const lon = Number.isFinite(Number(src.lon)) ? Number(src.lon) : (libPoi ? Number(libPoi.lon) : NaN);
      const proj = projectCoordOntoTrack(lat, lon, pts);
      const eleOwn = Number.isFinite(Number(src.ele)) ? Number(src.ele) : (libPoi && Number.isFinite(Number(libPoi.ele)) ? Number(libPoi.ele) : null);
      const links = collectPoiAllLinks(src);
      if (libPoi) {
        const libLinks = collectPoiAllLinks(libPoi);
        const seenU = new Set(links.map((x) => x.url));
        libLinks.forEach((l) => { if (!seenU.has(l.url)) { seenU.add(l.url); links.push(l); } });
      }

      const name = String((basePoi && basePoi.name) || (libPoi && libPoi.name) || 'Punto de interés').trim();
      return {
        ...(libPoi || {}),
        ...(basePoi || {}),
        name,
        normName: normSearchText(name),
        lat,
        lon,
        category: (basePoi && basePoi.category) || (libPoi && libPoi.category) || 'naturaleza',
        description: (basePoi && (basePoi.description || basePoi.desc)) || (libPoi && (libPoi.description || libPoi.desc)) || '',
        openingHours: (basePoi && basePoi.openingHours) || (libPoi && libPoi.openingHours) || '',
        fee: (basePoi && basePoi.fee) || (libPoi && libPoi.fee) || '',
        wheelchair: (basePoi && basePoi.wheelchair) || (libPoi && libPoi.wheelchair) || '',
        exif: (basePoi && basePoi.exif) || (libPoi && libPoi.exif) || null,
        fromLibrary: Boolean(libPoi || (basePoi && (basePoi.fromLibrary || basePoi.isLibRef || basePoi.libraryPoiId))),
        photoSrcs,
        comments: mergedCmts,
        links,
        routeKm: proj.routeKm,
        distFromTrackM: proj.distM,
        eleM: eleOwn !== null ? eleOwn : proj.eleM
      };
    };

    // 1. All route POIs enriched with matching Library POIs
    rawRoutePois.forEach((p) => {
      if (!p) return;
      let matchedLib = p.libraryPoiId ? libList.find((lp) => lp && lp.id === p.libraryPoiId) : null;
      if (!matchedLib && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon))) {
        const pn = normSearchText(p.name || '');
        matchedLib = libList.find((lp) => {
          if (!lp || !Number.isFinite(Number(lp.lat)) || !Number.isFinite(Number(lp.lon))) return false;
          const d = approxDistMeters(p.lat, p.lon, lp.lat, lp.lon);
          if (d <= 25) return true;
          return d <= 70 && pn.length >= 3 && normSearchText(lp.name || '') === pn;
        }) || null;
      }
      if (matchedLib && matchedLib.id) usedLibIds.add(matchedLib.id);
      unified.push(mergeStopFields(p, matchedLib));
    });

    // 2. Include Library POIs near the track (<= 200 m) OR explicitly mentioned in comments/description
    libList.forEach((lp) => {
      if (!lp || (lp.id && usedLibIds.has(lp.id))) return;
      const nName = normSearchText(lp.name || '');
      const mentioned = nName.length >= 4 && corpusNorm.includes(` ${nName} `);
      const proj = projectCoordOntoTrack(lp.lat, lp.lon, pts);
      const near = Number.isFinite(proj.distM) && proj.distM <= 200;
      if (!mentioned && !near) return;
      // Avoid duplicates against already-added stops
      const dup = unified.some((ex) => {
        if (nName.length >= 4 && ex.normName === nName) return true;
        if (Number.isFinite(ex.lat) && Number.isFinite(lp.lat) && approxDistMeters(ex.lat, ex.lon, lp.lat, lp.lon) <= 30) return true;
        return false;
      });
      if (dup) return;
      if (lp.id) usedLibIds.add(lp.id);
      unified.push(mergeStopFields(null, lp));
    });

    // 3. Include indexed gallery photos near the track (<= 150 m, or same route date <= 500 m)
    const galList = Array.isArray(galleryPhotos) ? galleryPhotos : [];
    if (galList.length > 0 && pts.length > 0) {
      const routeDateStr = String((route && (route.diaryDate || route.recordedAt || '')) || '').slice(0, 10);
      const isNative = Boolean(global.GeoDataAndroid && typeof global.GeoDataAndroid.fetchImageAsDataUrl === 'function');
      let addedGalStops = 0;
      for (const gp of galList) {
        if (!gp || !Number.isFinite(Number(gp.lat)) || !Number.isFinite(Number(gp.lon))) continue;
        const proj = projectCoordOntoTrack(gp.lat, gp.lon, pts);
        const gpDateStr = gp.dateMs ? new Date(gp.dateMs).toISOString().slice(0, 10) : String(gp.date || '').slice(0, 10);
        const sameDay = Boolean(routeDateStr && gpDateStr && routeDateStr === gpDateStr);
        const isNear = (Number.isFinite(proj.distM) && proj.distM <= 150) || (sameDay && Number.isFinite(proj.distM) && proj.distM <= 500);
        if (!isNear) continue;
        const src = (isNative && gp.uri ? String(gp.uri) : '') || gp.thumbDataUrl || gp.photo || '';
        const fallbackThumb = gp.thumbDataUrl || gp.photo || '';
        if (!src && !fallbackThumb) continue;
        const nearStop = unified.find((st) => Number.isFinite(st.lat) && Number.isFinite(st.lon) && approxDistMeters(st.lat, st.lon, gp.lat, gp.lon) <= 90);
        if (nearStop) {
          if (src && !nearStop.photoSrcs.includes(src)) nearStop.photoSrcs.push(src);
          if (fallbackThumb && !nearStop.photoSrcs.includes(fallbackThumb)) nearStop.photoSrcs.push(fallbackThumb);
        } else if (addedGalStops < 18) {
          const pList = [];
          if (src) pList.push(src);
          if (fallbackThumb && !pList.includes(fallbackThumb)) pList.push(fallbackThumb);
          const nm = String(gp.placeName || gp.name || gp.fileName || 'Rincón del camino').replace(/\.[a-z0-9]{3,4}$/i, '');
          unified.push({
            id: `gal_${gp.id || addedGalStops}`,
            name: nm,
            normName: normSearchText(nm),
            lat: Number(gp.lat),
            lon: Number(gp.lon),
            category: 'mirador',
            description: gp.placeName ? `Vista en ${gp.placeName}.` : 'Instantánea tomada durante el recorrido.',
            fromLibrary: false,
            fromGallery: true,
            photoSrcs: pList,
            comments: [],
            links: [],
            routeKm: proj.routeKm,
            distFromTrackM: proj.distM,
            eleM: proj.eleM
          });
          addedGalStops++;
        }
      }
    }

    // Sort chronologically along the route from Start (Km 0) to Finish
    unified.sort((a, b) => {
      const ka = Number.isFinite(a.routeKm) ? a.routeKm : 1e9;
      const kb = Number.isFinite(b.routeKm) ? b.routeKm : 1e9;
      return ka - kb;
    });
    return unified;
  }

  function summarizeOneLine(rawText, maxChars = 96) {
    if (!rawText) return '';
    const plain = stripPlainUrls(String(rawText))
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[#*_`>~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!plain) return '';
    return plain.length > maxChars ? plain.slice(0, maxChars - 1).trim() + '…' : plain;
  }

  function drawStopDataChips(doc, chips, x, maxW) {
    const safe = (chips || []).filter(Boolean);
    if (!safe.length) return;
    const chipH = 42;
    const gap = 10;
    let cx = x;
    doc.ensureSpace(chipH + 12);
    for (const ch of safe) {
      const ctx = doc.ctx;
      ctx.font = 'bold 21px sans-serif';
      const txt = String(ch.txt || '').slice(0, 38);
      const pw = Math.min(maxW, Math.max(96, ctx.measureText(txt).width + 28));
      if (cx > x && cx + pw > x + maxW) {
        doc.y += chipH + 8;
        doc.ensureSpace(chipH + 12);
        cx = x;
      }
      const c2 = doc.ctx;
      drawRoundedRect(c2, cx, doc.y, pw, chipH, 21, ch.bg || PALETTE.cardAlt, ch.border || PALETTE.cardBorder, 1.4);
      c2.fillStyle = ch.fg || PALETTE.inkSoft;
      c2.font = 'bold 21px sans-serif';
      c2.textAlign = 'left';
      c2.textBaseline = 'middle';
      c2.fillText(txt, cx + 14, doc.y + chipH / 2, pw - 24);
      cx += pw + gap;
    }
    doc.y += chipH + 14;
  }

  function drawRouteStopsTimeline(doc, stops, cats, totalKm) {
    if (!Array.isArray(stops) || stops.length === 0) return;

    doc.ensureSpace(120);
    // Timeline title card
    const ctx0 = doc.ctx;
    ctx0.fillStyle = PALETTE.forest;
    ctx0.font = 'bold 31px Georgia, serif';
    ctx0.textAlign = 'left';
    ctx0.textBaseline = 'top';
    ctx0.fillText('🗺 Hilo del recorrido: paradas en orden', MARGIN_L, doc.y);
    doc.y += 44;

    const lineX = MARGIN_L + 26;
    // Start node
    doc.ensureSpace(56);
    drawRoundedRect(doc.ctx, MARGIN_L + 64, doc.y, CONTENT_W - 64, 46, 10, PALETTE.forestLight, PALETTE.forestBorder, 1.4);
    doc.ctx.beginPath();
    doc.ctx.arc(lineX, doc.y + 23, 18, 0, Math.PI * 2);
    doc.ctx.fillStyle = '#16a34a';
    doc.ctx.fill();
    doc.ctx.fillStyle = '#ffffff';
    doc.ctx.font = 'bold 18px sans-serif';
    doc.ctx.textAlign = 'center';
    doc.ctx.textBaseline = 'middle';
    doc.ctx.fillText('S', lineX, doc.y + 24);
    doc.ctx.fillStyle = PALETTE.forest;
    doc.ctx.font = 'bold 24px sans-serif';
    doc.ctx.textAlign = 'left';
    doc.ctx.fillText('Salida · Km 0.0', MARGIN_L + 82, doc.y + 24);
    doc.y += 56;

    stops.forEach((st, idx) => {
      const cat = cats[st.category] || { label: 'Parada', icon: '📍', color: PALETTE.forest };
      const sumTxt = summarizeOneLine(st.description || (st.comments && st.comments[0] && st.comments[0].text) || '', 68);
      const itemH = sumTxt ? 104 : 74;
      doc.ensureSpace(itemH + 14);
      const y0 = doc.y;
      const ctx = doc.ctx;

      // Vertical spine connector
      ctx.strokeStyle = PALETTE.forestBorder;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(lineX, y0 - 12);
      ctx.lineTo(lineX, y0 + itemH + 8);
      ctx.stroke();

      // Numbered stop circle
      ctx.beginPath();
      ctx.arc(lineX, y0 + 34, 21, 0, Math.PI * 2);
      ctx.fillStyle = cat.color || PALETTE.forest;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 21px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), lineX, y0 + 35);

      // Stop summary card
      const cardX = MARGIN_L + 64;
      const cardW = CONTENT_W - 64;
      drawRoundedRect(ctx, cardX, y0, cardW, itemH, 12, 'rgba(255, 253, 247, 0.95)', PALETTE.cardBorder, 1.5);

      const kmBadge = Number.isFinite(st.routeKm) ? `Km ${st.routeKm.toFixed(1)}` : '';
      let rightReserve = 16;
      if (kmBadge) {
        ctx.font = 'bold 20px sans-serif';
        const bw = ctx.measureText(kmBadge).width + 24;
        drawRoundedRect(ctx, cardX + cardW - bw - 12, y0 + 11, bw, 32, 16, PALETTE.ochreLight, PALETTE.ochreBorder, 1.2);
        ctx.fillStyle = PALETTE.ochre;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(kmBadge, cardX + cardW - bw / 2 - 12, y0 + 27);
        rightReserve = bw + 26;
      }

      ctx.fillStyle = PALETTE.ink;
      ctx.font = 'bold 27px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(st.name, cardX + 16, y0 + 11, cardW - rightReserve - 22);

      const flags = [];
      flags.push(`${cat.icon || '📍'} ${cat.label || 'POI'}`);
      if (st.fromLibrary) flags.push('📚 Biblioteca');
      if (st.photoSrcs && st.photoSrcs.length) flags.push(`📷 ${st.photoSrcs.length}`);
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(flags.join(' · '), cardX + 16, y0 + 44, cardW - 32);

      if (sumTxt) {
        ctx.fillStyle = PALETTE.inkSoft;
        ctx.font = '21px sans-serif';
        ctx.fillText(sumTxt, cardX + 16, y0 + 70, cardW - 32);
      }

      doc.y += itemH + 10;
    });

    // Finish node
    doc.ensureSpace(64);
    drawRoundedRect(doc.ctx, MARGIN_L + 64, doc.y, CONTENT_W - 64, 46, 10, '#fee2e2', '#fca5a5', 1.4);
    doc.ctx.beginPath();
    doc.ctx.arc(lineX, doc.y + 23, 18, 0, Math.PI * 2);
    doc.ctx.fillStyle = '#dc2626';
    doc.ctx.fill();
    doc.ctx.fillStyle = '#ffffff';
    doc.ctx.font = 'bold 18px sans-serif';
    doc.ctx.textAlign = 'center';
    doc.ctx.textBaseline = 'middle';
    doc.ctx.fillText('M', lineX, doc.y + 24);
    doc.ctx.fillStyle = '#991b1b';
    doc.ctx.font = 'bold 24px sans-serif';
    doc.ctx.textAlign = 'left';
    doc.ctx.fillText(`Meta · Km ${Number(totalKm || 0).toFixed(2)}`, MARGIN_L + 82, doc.y + 24);
    doc.y += 66;
  }

  function drawCoverPhotoMosaic(ctx, x, y, w, h, imgs) {
    const list = (imgs || []).filter(Boolean).slice(0, 4);
    if (!list.length) return false;
    const drawCoverImg = (img, dx, dy, dw, dh) => {
      ctx.save();
      drawRoundedRect(ctx, dx, dy, dw, dh, 10, '#e5e7eb', PALETTE.cardBorder, 1.4);
      ctx.beginPath();
      const r = 10;
      ctx.moveTo(dx + r, dy);
      ctx.arcTo(dx + dw, dy, dx + dw, dy + dh, r);
      ctx.arcTo(dx + dw, dy + dh, dx, dy + dh, r);
      ctx.arcTo(dx, dy + dh, dx, dy, r);
      ctx.arcTo(dx, dy, dx + dw, dy, r);
      ctx.closePath();
      ctx.clip();
      const iw = img.width || 1;
      const ih = img.height || 1;
      const scale = Math.max(dw / iw, dh / ih);
      const sw = dw / scale;
      const sh = dh / scale;
      const sx = (iw - sw) / 2;
      const sy = (ih - sh) / 2;
      ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
      ctx.restore();
    };
    const gap = 8;
    if (list.length === 1) {
      drawCoverImg(list[0], x, y, w, h);
    } else if (list.length === 2) {
      const cw = (w - gap) / 2;
      drawCoverImg(list[0], x, y, cw, h);
      drawCoverImg(list[1], x + cw + gap, y, cw, h);
    } else {
      const count = list.length;
      const cw = (w - gap * (count - 1)) / count;
      list.forEach((im, i) => drawCoverImg(im, x + i * (cw + gap), y, cw, h));
    }
    return true;
  }

  function drawVisualThumbnailTimeline(doc, guideStops, cats, imgMap, totalKm) {
    if (!guideStops || !guideStops.length) return;
    doc.ensureSpace(170);
    doc.ctx.fillStyle = PALETTE.forest;
    doc.ctx.font = 'bold 26px sans-serif';
    doc.ctx.textAlign = 'left';
    doc.ctx.textBaseline = 'top';
    doc.ctx.fillText('LÍNEA VISUAL DE PARADAS Y DISTANCIA', MARGIN_L, doc.y);
    doc.y += 40;

    const lineX = MARGIN_L + 30;
    // Start node
    doc.ensureSpace(64);
    drawRoundedRect(doc.ctx, MARGIN_L + 64, doc.y, CONTENT_W - 64, 46, 10, PALETTE.forestLight, PALETTE.forestBorder, 1.4);
    doc.ctx.beginPath();
    doc.ctx.arc(lineX, doc.y + 23, 18, 0, Math.PI * 2);
    doc.ctx.fillStyle = '#15803d';
    doc.ctx.fill();
    doc.ctx.fillStyle = '#ffffff';
    doc.ctx.font = 'bold 18px sans-serif';
    doc.ctx.textAlign = 'center';
    doc.ctx.textBaseline = 'middle';
    doc.ctx.fillText('S', lineX, doc.y + 24);
    doc.ctx.fillStyle = PALETTE.forest;
    doc.ctx.font = 'bold 23px sans-serif';
    doc.ctx.textAlign = 'left';
    doc.ctx.fillText('Salida · Km 0.0', MARGIN_L + 84, doc.y + 24);
    doc.y += 58;

    guideStops.forEach((st, idx) => {
      const cat = cats[st.category] || { label: 'Parada', icon: '📍', color: PALETTE.forest };
      const firstPhotoSrc = (st.photoSrcs && st.photoSrcs.find((s) => imgMap && imgMap.get(s))) || '';
      const thumbImg = firstPhotoSrc ? imgMap.get(firstPhotoSrc) : null;
      const thumbSize = 96;
      const itemH = 118;
      doc.ensureSpace(itemH + 14);
      const y0 = doc.y;
      const ctx = doc.ctx;

      // Vertical spine connector
      ctx.strokeStyle = PALETTE.forestBorder;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(lineX, y0 - 12);
      ctx.lineTo(lineX, y0 + itemH + 8);
      ctx.stroke();

      // Numbered node dot
      ctx.beginPath();
      ctx.arc(lineX, y0 + itemH / 2, 20, 0, Math.PI * 2);
      ctx.fillStyle = cat.color || PALETTE.forest;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), lineX, y0 + itemH / 2 + 1);

      // Card with thumbnail left + info right
      const cardX = MARGIN_L + 64;
      const cardW = CONTENT_W - 64;
      drawRoundedRect(ctx, cardX, y0, cardW, itemH, 13, 'rgba(255, 253, 247, 0.96)', PALETTE.cardBorder, 1.6);

      const tx = cardX + 12;
      const ty = y0 + 11;
      if (thumbImg) {
        ctx.save();
        ctx.beginPath();
        const r = 10;
        ctx.moveTo(tx + r, ty);
        ctx.arcTo(tx + thumbSize, ty, tx + thumbSize, ty + thumbSize, r);
        ctx.arcTo(tx + thumbSize, ty + thumbSize, tx, ty + thumbSize, r);
        ctx.arcTo(tx, ty + thumbSize, tx, ty, r);
        ctx.arcTo(tx, ty, tx + thumbSize, ty, r);
        ctx.closePath();
        ctx.clip();
        const iw = thumbImg.width || 1;
        const ih = thumbImg.height || 1;
        const sc = Math.max(thumbSize / iw, thumbSize / ih);
        const sw = thumbSize / sc;
        const sh = thumbSize / sc;
        ctx.drawImage(thumbImg, (iw - sw) / 2, (ih - sh) / 2, sw, sh, tx, ty, thumbSize, thumbSize);
        ctx.restore();
        drawRoundedRect(ctx, tx, ty, thumbSize, thumbSize, 10, null, PALETTE.cardBorder, 1.2);
      } else {
        drawRoundedRect(ctx, tx, ty, thumbSize, thumbSize, 10, PALETTE.cardAlt, PALETTE.cardBorder, 1.2);
        ctx.fillStyle = PALETTE.forest;
        ctx.font = '40px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cat.icon || '📍', tx + thumbSize / 2, ty + thumbSize / 2 + 2);
      }

      const contentX = tx + thumbSize + 16;
      const contentW = cardW - thumbSize - 40;
      const kmBadge = Number.isFinite(st.routeKm) ? `Km ${st.routeKm.toFixed(1)}` : '';
      let rightReserve = 8;
      if (kmBadge) {
        ctx.font = 'bold 20px sans-serif';
        const bw = ctx.measureText(kmBadge).width + 22;
        drawRoundedRect(ctx, cardX + cardW - bw - 12, y0 + 12, bw, 32, 16, PALETTE.ochreLight, PALETTE.ochreBorder, 1.2);
        ctx.fillStyle = PALETTE.ochre;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(kmBadge, cardX + cardW - bw / 2 - 12, y0 + 28);
        rightReserve = bw + 20;
      }

      ctx.fillStyle = PALETTE.ink;
      ctx.font = 'bold 27px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(String(st.name || `Parada ${idx + 1}`), contentX, y0 + 13, Math.max(80, contentW - rightReserve));

      const metaParts = [`${cat.icon || '📍'} ${cat.label || 'POI'}`];
      if (Number.isFinite(st.eleM)) metaParts.push(`${Math.round(st.eleM)} m`);
      if (st.fromLibrary) metaParts.push('📚 Bib.');
      if (st.photoSrcs && st.photoSrcs.length) metaParts.push(`📷 ${st.photoSrcs.length}`);
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(metaParts.join(' · '), contentX, y0 + 50, contentW);

      const oneLine = summarizeOneLine(st.description || (st.comments && st.comments[0] && st.comments[0].text) || '', 58);
      if (oneLine) {
        ctx.fillStyle = PALETTE.inkSoft;
        ctx.font = '20px sans-serif';
        ctx.fillText(oneLine, contentX, y0 + 78, contentW);
      }

      doc.y += itemH + 10;
    });

    // Finish node
    doc.ensureSpace(64);
    drawRoundedRect(doc.ctx, MARGIN_L + 64, doc.y, CONTENT_W - 64, 46, 10, '#fee2e2', '#fca5a5', 1.4);
    doc.ctx.beginPath();
    doc.ctx.arc(lineX, doc.y + 23, 18, 0, Math.PI * 2);
    doc.ctx.fillStyle = '#dc2626';
    doc.ctx.fill();
    doc.ctx.fillStyle = '#ffffff';
    doc.ctx.font = 'bold 18px sans-serif';
    doc.ctx.textAlign = 'center';
    doc.ctx.textBaseline = 'middle';
    doc.ctx.fillText('M', lineX, doc.y + 24);
    doc.ctx.fillStyle = '#991b1b';
    doc.ctx.font = 'bold 23px sans-serif';
    doc.ctx.textAlign = 'left';
    doc.ctx.fillText(`Meta · Km ${Number(totalKm || 0).toFixed(2)}`, MARGIN_L + 84, doc.y + 24);
    doc.y += 64;
  }

  /* ========================================================================
     MAIN EXPORT 1: Mobile Visual Field Guide ("Guía / Cuaderno de Campo") PDF
     ======================================================================== */
  async function generateRoutePdfBlob(route, options = {}) {
    if (!route) throw new Error('No hay ruta activa para generar el PDF.');
    const diaryCfg = options.diaryConfig && typeof options.diaryConfig === 'object' ? options.diaryConfig : null;
    const style = diaryCfg && (diaryCfg.style === 'visual' || diaryCfg.style === 'summary') ? diaryCfg.style : 'story';
    const incRaw = (diaryCfg && diaryCfg.include && typeof diaryCfg.include === 'object') ? diaryCfg.include : {};
    const inc = {
      coverMap: incRaw.coverMap !== false,
      elevation: incRaw.elevation !== false,
      timeline: incRaw.timeline !== false,
      comments: incRaw.comments !== false,
      pois: incRaw.pois !== false,
      photos: incRaw.photos !== false,
      health: incRaw.health !== false,
      turns: incRaw.turns !== false
    };
    const reportProgress = (pct, msg) => {
      if (diaryCfg && typeof diaryCfg.onProgress === 'function') {
        try { diaryCfg.onProgress(Math.max(0, Math.min(100, Math.round(pct))), String(msg || '')); } catch (_) {}
      }
    };
    reportProgress(8, 'Analizando trazado y paradas...');

    const analyzed = route.analyzed || (global.GPXEngine && global.GPXEngine.analyzeTrack(route.track, route.activity));
    const s = (analyzed && analyzed.stats) || {};
    const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};
    let comments = inc.comments && Array.isArray(route.comments) ? route.comments : [];
    if (diaryCfg && diaryCfg.selectedCommentIds) {
      const allowedSet = diaryCfg.selectedCommentIds instanceof Set
        ? diaryCfg.selectedCommentIds
        : new Set(Array.isArray(diaryCfg.selectedCommentIds) ? diaryCfg.selectedCommentIds : []);
      comments = comments.filter((c, i) => {
        if (!c) return false;
        const cid = c.id != null ? String(c.id) : `idx_${i}`;
        return allowedSet.has(cid) || allowedSet.has(String(i));
      });
    }
    const dirPoints = inc.turns
      ? (Array.isArray(options.dirPoints) ? options.dirPoints : (Array.isArray(route.dirPoints) ? route.dirPoints : []))
      : [];
    const health = inc.health ? (options.health || route.health || null) : null;
    const routeMapThumb = options.routeMapThumb || route.mapThumb || options.thumbImg || route.thumbImg || '';

    // 1. Build unified stops combining Route POIs + Library POIs + nearby Gallery Photos (ordered along route!)
    const libraryPois = Array.isArray(options.libraryPois) ? options.libraryPois : [];
    const galleryPhotos = Array.isArray(options.galleryPhotos) ? options.galleryPhotos : [];
    const guideStops = inc.pois ? buildUnifiedGuideStops(route, analyzed, libraryPois, comments, galleryPhotos) : [];

    // Search index of stops with photos (longest name first) for embedding inside multimedia comments
    const searchablePhotoStops = inc.photos
      ? guideStops
          .filter((st) => st && st.normName && st.normName.length >= 4 && st.photoSrcs && st.photoSrcs.length > 0)
          .slice()
          .sort((a, b) => b.normName.length - a.normName.length)
      : [];

    // 2. Parse comments & gather ALL image sources (comments + inline + route POIs + library POIs + gallery + decorativePhotos)
    const imgSrcSet = new Set();
    if (routeMapThumb) imgSrcSet.add(routeMapThumb);

    if (inc.photos) {
      if (Array.isArray(route.decorativePhotos)) {
        route.decorativePhotos.forEach((src) => {
          const s = typeof src === 'string' ? src.trim() : '';
          if (s) imgSrcSet.add(s);
        });
      }
      guideStops.forEach((st) => {
        (st.photoSrcs || []).forEach((src) => imgSrcSet.add(src));
        (st.comments || []).forEach((pc) => {
          collectUniquePhotos(pc).forEach((src) => imgSrcSet.add(src));
        });
      });
    }

    const parsedComments = comments.map((c) => {
      const cPhotos = inc.photos ? collectUniquePhotos(c) : [];
      cPhotos.forEach((src) => imgSrcSet.add(src));
      const resolveImgSrc = (rawSrc) => {
        if (!inc.photos) return '';
        const rs = String(rawSrc || '').trim();
        if (/^photo:(\d+)$/i.test(rs)) {
          const idx = Number(rs.slice(6)) - 1;
          return idx >= 0 && idx < cPhotos.length ? cPhotos[idx] : '';
        }
        if (/^poi:(.+)$/i.test(rs)) {
          const ref = rs.slice(4).trim();
          if (/^\d+$/.test(ref)) {
            const idx = Number(ref) - 1;
            const st = guideStops[idx];
            return st && st.photoSrcs && st.photoSrcs[0] ? st.photoSrcs[0] : '';
          }
          const nRef = normSearchText(ref);
          const match = searchablePhotoStops.find((st) => st.normName === nRef || st.normName.includes(nRef) || nRef.includes(st.normName));
          return match && match.photoSrcs[0] ? match.photoSrcs[0] : '';
        }
        if (/^route-map$/i.test(rs)) return routeMapThumb;
        if (/^(https?:\/\/|data:image\/|thumbs\/)/i.test(rs)) return rs;
        return '';
      };
      const parsed = parseMarkdownBlocks(c && c.text ? c.text : '', resolveImgSrc);
      parsed.usedPhotos.forEach((src) => imgSrcSet.add(src));
      const extraPhotos = cPhotos.filter((src) => !parsed.usedPhotos.has(src));
      const cLinks = Array.isArray(c && c.links) ? c.links.filter((l) => l && l.url && /^https?:\/\//i.test(l.url)) : [];
      const extraLinks = cLinks.filter((l) => !parsed.usedLinks.has(l.url));
      return { comment: c, blocks: parsed.blocks, extraPhotos, extraLinks };
    });

    // Preload all unique images safely in parallel
    reportProgress(20, `Cargando imágenes (${imgSrcSet.size})...`);
    const imgMap = new Map();
    const uniqueSrcs = Array.from(imgSrcSet);
    await Promise.all(
      uniqueSrcs.map(async (src) => {
        const loaded = await loadCorsSafeImage(src, 900, 860, 0.87);
        if (loaded) imgMap.set(src, loaded);
      })
    );
    reportProgress(42, 'Maquetando portada...');

    const doc = createNotebookDocument(route.name || 'Ruta geoData');
    const actInfo = activityBadgeInfo(route.activity);
    const hasDescOrTips = Boolean((route.description && route.description.trim()) || (route.tips && route.tips.trim()));
    const hasStorySection = style !== 'summary' && (hasDescOrTips || parsedComments.length > 0);
    const totalPhotosLoaded = imgMap.size;
    const allLoadedPhotoList = [];
    imgMap.forEach((im, src) => {
      if (src !== routeMapThumb) allLoadedPhotoList.push(im);
    });

    // Dynamic Roman numerals for the Guide Table of Contents
    const tocItems = [];
    const romanList = ['I', 'II', 'III', 'IV', 'V'];
    let secCursor = 0;
    const secNums = {};
    secNums.overview = romanList[secCursor++];
    tocItems.push(`${secNums.overview}. ${style === 'visual' ? 'Perfil y línea visual de paradas' : (style === 'summary' ? 'Resumen y línea visual' : 'Perfil y hoja de ruta de paradas')}`);
    if (hasStorySection) {
      secNums.story = romanList[secCursor++];
      tocItems.push(`${secNums.story}. ${style === 'visual' ? 'Crónicas destacadas' : 'Historia del recorrido y crónicas'}${parsedComments.length ? ` (${parsedComments.length})` : ''}`);
    }
    if (style === 'summary' && inc.photos && allLoadedPhotoList.length > 0) {
      secNums.gallery = romanList[secCursor++];
      tocItems.push(`${secNums.gallery}. Mejores fotos (${Math.min(8, allLoadedPhotoList.length)})`);
    }
    if (style !== 'summary' && guideStops.length > 0) {
      secNums.stops = romanList[secCursor++];
      tocItems.push(`${secNums.stops}. ${style === 'visual' ? 'Recorrido fotográfico por paradas' : 'Guía de paradas: datos y fotos'} (${guideStops.length})`);
    }
    if (dirPoints.length > 0) {
      secNums.turns = romanList[secCursor++];
      tocItems.push(`${secNums.turns}. Hoja de giros (${dirPoints.length})`);
    }

    /* ======================================================================
       PORTADA (Cover Page — Page 1, dedicated mobile full-screen guide cover)
       ====================================================================== */
    doc.startPage(true);
    const cctx = doc.ctx;

    drawRoundedRect(cctx, MARGIN_L - 10, 24, CONTENT_W + 20, PAGE_H - 80, 20, null, PALETTE.forest, 2.8);
    drawRoundedRect(cctx, MARGIN_L - 3, 31, CONTENT_W + 6, PAGE_H - 94, 16, null, PALETTE.spineStitch, 1.5);
    drawCoverCornerOrnaments(cctx, MARGIN_L - 3, 31, CONTENT_W + 6, PAGE_H - 94, PALETTE.spineStitch);

    let cy = 48;
    // Top leather header banner
    drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, 70, 13, PALETTE.forest, null);
    cctx.fillStyle = '#fef3c7';
    cctx.font = 'bold 23px sans-serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'middle';
    const bannerTitle = (diaryCfg && diaryCfg.subtitleOverride)
      ? diaryCfg.subtitleOverride
      : (style === 'visual' ? '📸 DIARIO VISUAL · GEODATA' : (style === 'summary' ? '📋 RESUMEN DE RUTA · GEODATA' : '🧭 GUÍA DE CAMPO · GEODATA'));
    cctx.fillText(bannerTitle, MARGIN_L + 24, cy + 35);
    const dateStamp = (diaryCfg && diaryCfg.dateLabel)
      ? String(diaryCfg.dateLabel)
      : (route.recordedAt
          ? new Date(route.recordedAt).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })
          : new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }));
    cctx.textAlign = 'right';
    cctx.font = 'bold 19px sans-serif';
    cctx.fillStyle = '#d1fae5';
    cctx.fillText(dateStamp.toUpperCase(), MARGIN_L + CONTENT_W - 22, cy + 35);
    cy += 88;

    // Large Editorial Route Title
    cctx.fillStyle = PALETTE.ink;
    cctx.font = 'bold 54px Georgia, serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'top';
    const titleLines = wrapLines(cctx, route.name || 'Ruta geoData', CONTENT_W - 24).slice(0, 3);
    for (const tl of titleLines) {
      cctx.fillText(tl, MARGIN_L + 12, cy);
      cy += 63;
    }

    // Subtitle pills: Activity, Circular/Linear, Difficulty
    cy += 6;
    const pills = [
      { txt: `${actInfo.icon} ${actInfo.label}`, bg: PALETTE.forestLight, fg: PALETTE.forest, border: PALETTE.forestBorder },
      { txt: route.circular ? '🔄 Circular' : '➡ Lineal', bg: PALETTE.cardAlt, fg: PALETTE.inkSoft, border: PALETTE.cardBorder }
    ];
    if (route.difficulty) {
      pills.push({ txt: `⛰ ${route.difficulty}`, bg: PALETTE.ochreLight, fg: PALETTE.ochre, border: PALETTE.ochreBorder });
    }
    let px = MARGIN_L + 12;
    cctx.font = 'bold 23px sans-serif';
    for (const pill of pills) {
      const pw = Math.min(320, cctx.measureText(pill.txt).width + 34);
      if (px + pw > MARGIN_L + CONTENT_W - 12) {
        cy += 52;
        px = MARGIN_L + 12;
      }
      drawRoundedRect(cctx, px, cy, pw, 44, 22, pill.bg, pill.border, 1.6);
      cctx.fillStyle = pill.fg;
      cctx.textAlign = 'left';
      cctx.textBaseline = 'middle';
      cctx.fillText(pill.txt, px + 17, cy + 22);
      px += pw + 10;
    }
    cy += 56;

    const placeStr = route.placeLabel || route.zone || '';
    if (placeStr) {
      cctx.fillStyle = PALETTE.inkSoft;
      cctx.font = 'italic 27px Georgia, serif';
      cctx.textAlign = 'left';
      cctx.textBaseline = 'top';
      cctx.fillText(`📍 ${placeStr}`, MARGIN_L + 14, cy, CONTENT_W - 28);
      cy += 42;
    }

    // Large Full-Width Aligned Topographic Map on Cover (+ visual photo mosaic strip for visual style!)
    const showCoverMosaic = style === 'visual' && inc.photos && allLoadedPhotoList.length > 0;
    if (inc.coverMap) {
      const reserveBottom = showCoverMosaic ? 695 : 555;
      const coverMapH = Math.max(300, Math.min(showCoverMosaic ? 380 : 490, PAGE_H - cy - reserveBottom));
      await renderAlignedMapCard(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, coverMapH, route, analyzed, null, guideStops, {
        mapLayer: options.mapLayer || 'osm',
        dirPoints
      });
      cy += coverMapH + 14;
    }
    if (showCoverMosaic) {
      const mosaicH = inc.coverMap ? 132 : Math.max(240, Math.min(420, PAGE_H - cy - 555));
      drawCoverPhotoMosaic(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, mosaicH, allLoadedPhotoList);
      cy += mosaicH + 16;
    } else if (!inc.coverMap) {
      cy += 10;
    }

    // 4 Key Cover KPI Tiles (2x2 huge legible mobile tiles)
    const coverKpis = [
      ['DISTANCIA', `${(s.distanceKm || 0).toFixed(2)} km`, PALETTE.forest],
      ['DESNIVEL', `+${Math.round(s.ascentM || 0)} / -${Math.round(s.descentM || 0)} m`, PALETTE.ochre],
      ['TIEMPO · VEL.', `${formatDurationMin(s.durationMin || 0)} · ${s.avgSpeedKmh || 0} km/h`, PALETTE.ink],
      ['PARADAS · FOTOS', `${guideStops.length} paradas · ${totalPhotosLoaded} fotos`, PALETTE.forest]
    ];
    const kpiGap = 14;
    const kpiW = (CONTENT_W - 16 - kpiGap) / 2;
    const kpiH = 104;
    coverKpis.forEach(([lbl, val, accent], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = MARGIN_L + 8 + col * (kpiW + kpiGap);
      const by = cy + row * (kpiH + 12);
      drawRoundedRect(cctx, bx, by, kpiW, kpiH, 13, 'rgba(255, 253, 247, 0.93)', PALETTE.cardBorder, 1.7);
      cctx.fillStyle = accent;
      cctx.fillRect(bx, by + 14, 7, kpiH - 28);
      cctx.fillStyle = PALETTE.inkMuted;
      cctx.font = 'bold 19px sans-serif';
      cctx.textAlign = 'left';
      cctx.textBaseline = 'top';
      cctx.fillText(lbl, bx + 20, by + 14);
      cctx.fillStyle = PALETTE.ink;
      cctx.font = 'bold 33px sans-serif';
      cctx.fillText(val, bx + 20, by + 48, kpiW - 28);
    });
    cy += kpiH * 2 + 24;

    // Cover Table of Contents ("Índice de la Guía")
    const tocBoxH = Math.max(140, Math.min(255, PAGE_H - cy - 72));
    drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, tocBoxH, 13, 'rgba(242, 234, 215, 0.90)', PALETTE.cardBorder, 1.6);
    cctx.fillStyle = PALETTE.forest;
    cctx.font = 'bold 22px sans-serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'top';
    cctx.fillText('ÍNDICE DE LA GUÍA', MARGIN_L + 26, cy + 16);
    cctx.fillStyle = PALETTE.inkSoft;
    cctx.font = '26px Georgia, serif';
    const tocRowH = tocItems.length > 3 ? 40 : 46;
    tocItems.forEach((item, idx) => {
      const ty = cy + 52 + idx * tocRowH;
      if (ty + 28 < cy + tocBoxH) {
        cctx.fillText(item, MARGIN_L + 26, ty, CONTENT_W - 52);
      }
    });

    /* ======================================================================
       APARTADO I: Perfil, Ficha Técnica e Hilo Visual de Paradas
       ====================================================================== */
    reportProgress(55, 'Dibujando perfil y línea visual de paradas...');
    doc.startPage(false);
    doc.drawSectionBanner(
      secNums.overview,
      style === 'visual' ? 'Perfil y Línea Visual' : (style === 'summary' ? 'Resumen de la Ruta' : 'Perfil y Hoja de Ruta')
    );

    if (inc.elevation) {
      doc.ensureSpace(340);
      drawElevationChart(doc.ctx, MARGIN_L, doc.y, CONTENT_W, 320, analyzed, guideStops);
      doc.y += 342;
    }

    // Technical summary card (mobile-large)
    const techRows = [];
    const pts = (analyzed && analyzed.points) || (route && route.track) || [];
    if (pts.length >= 2) {
      const p0 = pts[0];
      const p1 = pts[pts.length - 1];
      techRows.push(['Inicio (S)', `${Number(p0.lat).toFixed(5)}, ${Number(p0.lon).toFixed(5)}`]);
      techRows.push(['Meta (M)', `${Number(p1.lat).toFixed(5)}, ${Number(p1.lon).toFixed(5)}`]);
    }
    techRows.push(['Cotas', `${Math.round(s.minEle || 0)} m mín. · ${Math.round(s.maxEle || 0)} m máx.`]);
    if (s.maxSlopePct || s.avgSlopePct) {
      techRows.push(['Pendiente', `Máx. ${Math.round(s.maxSlopePct || 0)}% · Media ${Number(s.avgSlopePct || 0).toFixed(1)}%`]);
    }
    const libCount = guideStops.filter((st) => st.fromLibrary).length;
    techRows.push([
      'Contenido',
      `${guideStops.length} parada${guideStops.length === 1 ? '' : 's'}${libCount ? ` (${libCount} Bibl.)` : ''} · ${totalPhotosLoaded} foto${totalPhotosLoaded === 1 ? '' : 's'} · ${parsedComments.length} nota${parsedComments.length === 1 ? '' : 's'}`
    ]);
    if (health && (health.avgHr || health.maxHr || health.calories || health.steps)) {
      const hParts = [];
      if (health.avgHr) hParts.push(`FC ${Math.round(health.avgHr)} lpm`);
      if (health.calories) hParts.push(`${Math.round(health.calories)} kcal`);
      if (health.steps) hParts.push(`${Math.round(health.steps)} pasos`);
      techRows.push(['Esfuerzo', hParts.join(' · ')]);
    }

    const techRowH = 62;
    const techBoxH = techRows.length * techRowH + 24;
    doc.ensureSpace(techBoxH + 20);
    drawRoundedRect(doc.ctx, MARGIN_L, doc.y, CONTENT_W, techBoxH, 13, 'rgba(255, 253, 247, 0.94)', PALETTE.cardBorder, 1.7);
    const tCtx = doc.ctx;
    techRows.forEach(([k, v], i) => {
      const ry = doc.y + 14 + i * techRowH;
      if (i > 0) {
        tCtx.strokeStyle = '#ece3d0';
        tCtx.lineWidth = 1.4;
        tCtx.beginPath();
        tCtx.moveTo(MARGIN_L + 16, ry - 6);
        tCtx.lineTo(MARGIN_L + CONTENT_W - 16, ry - 6);
        tCtx.stroke();
      }
      tCtx.fillStyle = PALETTE.inkMuted;
      tCtx.font = 'bold 23px sans-serif';
      tCtx.textAlign = 'left';
      tCtx.textBaseline = 'top';
      tCtx.fillText(k, MARGIN_L + 18, ry + 8);
      tCtx.fillStyle = PALETTE.ink;
      tCtx.font = '25px sans-serif';
      tCtx.fillText(v, MARGIN_L + 195, ry + 7, CONTENT_W - 212);
    });
    doc.y += techBoxH + 30;

    // Visual story timeline uniting all stops from Start to Finish
    if (inc.timeline && guideStops.length > 0) {
      if (style === 'visual' || style === 'summary') {
        drawVisualThumbnailTimeline(doc, guideStops, cats, imgMap, s.distanceKm || 0);
      } else {
        drawRouteStopsTimeline(doc, guideStops, cats, s.distanceKm || 0);
      }
    }

    if (style === 'summary' && inc.photos && allLoadedPhotoList.length > 0) {
      reportProgress(78, 'Añadiendo galería resumen...');
      doc.drawSectionBanner(secNums.gallery, 'Mejores Fotos', `${Math.min(8, allLoadedPhotoList.length)} foto${allLoadedPhotoList.length === 1 ? '' : 's'}`);
      drawPhotoGalleryGrid(doc, allLoadedPhotoList.slice(0, 8), MARGIN_L + 2, CONTENT_W - 4);
    }

    /* ======================================================================
       APARTADO II: La Historia del Recorrido (Relato y Comentarios Multimedia)
       ====================================================================== */
    if (hasStorySection) {
      reportProgress(68, 'Maquetando crónicas y comentarios...');
      doc.drawSectionBanner(
        secNums.story,
        style === 'visual' ? 'Crónicas Destacadas' : 'Historia y Crónicas',
        parsedComments.length ? `${parsedComments.length} nota${parsedComments.length === 1 ? '' : 's'}` : ''
      );

      if (route.description && route.description.trim()) {
        const descParsed = parseMarkdownBlocks(route.description, () => '');
        renderMarkdownBlocks(doc, descParsed.blocks, imgMap, MARGIN_L + 2, CONTENT_W - 4, {
          baseSize: 34,
          poiEntries: searchablePhotoStops
        });
        doc.y += 10;
      }

      if (route.tips && route.tips.trim()) {
        const tipSize = 31;
        const tipLineH = 44;
        const tipLines = layoutRichParagraph(doc.ctx, route.tips, CONTENT_W - 44, tipSize, 'sans-serif');
        const tipH = tipLines.length * tipLineH + 74;
        doc.ensureSpace(Math.min(tipH + 18, 340));
        const sy = doc.y;
        drawRoundedRect(doc.ctx, MARGIN_L, sy, CONTENT_W, tipH, 13, 'rgba(254, 243, 199, 0.93)', PALETTE.ochreBorder, 2);
        doc.ctx.fillStyle = PALETTE.ochre;
        doc.ctx.font = 'bold 25px sans-serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText('💡 CONSEJO DE CAMPO', MARGIN_L + 22, sy + 16);
        doc.y = sy + 58;
        for (const tl of tipLines) {
          if (doc.y + tipLineH > PAGE_H - MARGIN_BOTTOM) doc.startPage(false);
          drawRichLine(doc, tl, MARGIN_L + 22, doc.y, tipSize, PALETTE.ink);
          doc.y += tipLineH;
        }
        doc.y = Math.max(doc.y + 18, sy + tipH + 22);
      }

      // Multimedia comments — automatically embedding Route + Library POI photos right inside the story!
      for (let ci = 0; ci < parsedComments.length; ci++) {
        const { comment: c, blocks, extraPhotos, extraLinks } = parsedComments[ci];
        doc.ensureSpace(140);

        const isAi = Boolean(c && c.isAiComment);
        const headBg = isAi ? 'rgba(227, 241, 236, 0.95)' : 'rgba(242, 234, 215, 0.94)';
        const headBorder = isAi ? PALETTE.forestBorder : PALETTE.cardBorder;
        const headAccent = isAi ? PALETTE.forest : PALETTE.ochre;
        const hy = doc.y;
        drawRoundedRect(doc.ctx, MARGIN_L, hy, CONTENT_W, 74, 13, headBg, headBorder, 1.8);
        doc.ctx.fillStyle = headAccent;
        doc.ctx.fillRect(MARGIN_L, hy + 10, 8, 54);

        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 29px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'middle';
        const authorTxt = `${isAi ? '🤖 ' : '✍️ '}${c.author || 'Usuario'}`;
        doc.ctx.fillText(authorTxt, MARGIN_L + 22, hy + 37, CONTENT_W - 280);

        const rightMeta = [c.tag ? `[${c.tag}]` : '', c.date || ''].filter(Boolean).join(' · ');
        if (rightMeta) {
          doc.ctx.fillStyle = PALETTE.inkMuted;
          doc.ctx.font = 'bold 21px sans-serif';
          doc.ctx.textAlign = 'right';
          doc.ctx.fillText(rightMeta, MARGIN_L + CONTENT_W - 16, hy + 37, 265);
        }
        doc.y = hy + 90;

        const commentShownImgs = new Set();
        const commentShownPois = new Set();
        if (blocks.length > 0) {
          renderMarkdownBlocks(doc, blocks, imgMap, MARGIN_L + 2, CONTENT_W - 4, {
            baseSize: 34,
            poiEntries: searchablePhotoStops,
            shownPoiSet: commentShownPois,
            shownImgSrcs: commentShownImgs
          });
        }

        // Render any remaining attached photos (c.photo + c.photos[]) full-width
        const loadedExtra = extraPhotos
          .filter((src) => !commentShownImgs.has(src))
          .map((src) => imgMap.get(src))
          .filter(Boolean);
        if (loadedExtra.length > 0) {
          drawPhotoGalleryGrid(doc, loadedExtra, MARGIN_L + 2, CONTENT_W - 4);
        }

        // Render attached links as large clickable pills
        if (extraLinks.length > 0) {
          drawLinkPills(doc, extraLinks, MARGIN_L + 2, CONTENT_W - 4);
        }

        // Render EXIF strip if present on comment
        if (c && c.exif) {
          const exLine = typeof c.exif === 'string'
            ? c.exif.trim()
            : (global.PhotoExifEngine && typeof global.PhotoExifEngine.formatExifLine === 'function'
                ? global.PhotoExifEngine.formatExifLine(c.exif)
                : '');
          if (exLine) {
            doc.ensureSpace(44);
            doc.ctx.fillStyle = PALETTE.inkMuted;
            doc.ctx.font = '22px monospace';
            doc.ctx.textAlign = 'left';
            doc.ctx.textBaseline = 'top';
            doc.ctx.fillText(`📷 ${exLine}`, MARGIN_L + 4, doc.y, CONTENT_W - 8);
            doc.y += 38;
          }
        }

        doc.y += 12;
        if (ci < parsedComments.length - 1) {
          doc.ensureSpace(28);
          doc.ctx.strokeStyle = PALETTE.rule;
          doc.ctx.lineWidth = 1.6;
          doc.ctx.setLineDash([7, 7]);
          doc.ctx.beginPath();
          doc.ctx.moveTo(MARGIN_L + 20, doc.y);
          doc.ctx.lineTo(MARGIN_L + CONTENT_W - 20, doc.y);
          doc.ctx.stroke();
          doc.ctx.setLineDash([]);
          doc.y += 26;
        }
      }
      doc.y += 16;
    }

    /* ======================================================================
       APARTADO III: Guía Visual de Paradas (Datos y Fotos Punto a Punto)
       ====================================================================== */
    if (style !== 'summary' && guideStops.length > 0) {
      reportProgress(78, `Maquetando ${guideStops.length} paradas...`);
      doc.drawSectionBanner(
        secNums.stops,
        style === 'visual' ? 'Recorrido Fotográfico' : 'Guía de Paradas',
        `${guideStops.length} parada${guideStops.length === 1 ? '' : 's'}`
      );

      for (let idx = 0; idx < guideStops.length; idx++) {
        const poi = guideStops[idx];
        const cat = cats[poi.category] || { label: 'Parada', icon: '📍', color: PALETTE.forest };
        const loadedPoiImgs = inc.photos ? (poi.photoSrcs || []).map((src) => imgMap.get(src)).filter(Boolean) : [];

        const firstImg = loadedPoiImgs[0] || null;
        const estFirstPhotoH = firstImg
          ? Math.min(700, Math.round(((CONTENT_W - 28) / firstImg.width) * firstImg.height) + 70)
          : 120;
        const keepTogetherH = Math.min(PAGE_H - MARGIN_TOP - MARGIN_BOTTOM - 20, 120 + 60 + estFirstPhotoH);
        doc.ensureSpace(keepTogetherH);
        const hy = doc.y;
        // Stop header card (huge, crisp, scannable on mobile)
        drawRoundedRect(doc.ctx, MARGIN_L, hy, CONTENT_W, 106, 14, 'rgba(255, 253, 247, 0.96)', PALETTE.cardBorder, 2);
        // Numbered color circle
        doc.ctx.beginPath();
        doc.ctx.arc(MARGIN_L + 38, hy + 53, 26, 0, Math.PI * 2);
        doc.ctx.fillStyle = cat.color || PALETTE.forest;
        doc.ctx.fill();
        doc.ctx.fillStyle = '#ffffff';
        doc.ctx.font = 'bold 26px sans-serif';
        doc.ctx.textAlign = 'center';
        doc.ctx.textBaseline = 'middle';
        doc.ctx.fillText(String(idx + 1), MARGIN_L + 38, hy + 54);

        const kmTag = Number.isFinite(poi.routeKm) ? `Km ${poi.routeKm.toFixed(1)}` : '';
        let rightSpace = 18;
        if (kmTag) {
          doc.ctx.font = 'bold 22px sans-serif';
          const kw = doc.ctx.measureText(kmTag).width + 26;
          drawRoundedRect(doc.ctx, MARGIN_L + CONTENT_W - kw - 14, hy + 14, kw, 38, 19, PALETTE.ochreLight, PALETTE.ochreBorder, 1.4);
          doc.ctx.fillStyle = PALETTE.ochre;
          doc.ctx.textAlign = 'center';
          doc.ctx.textBaseline = 'middle';
          doc.ctx.fillText(kmTag, MARGIN_L + CONTENT_W - kw / 2 - 14, hy + 33);
          rightSpace = kw + 28;
        }

        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 34px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText(String(poi.name || `Parada ${idx + 1}`), MARGIN_L + 78, hy + 15, CONTENT_W - 88 - rightSpace);

        const subTags = [`${cat.icon || '📍'} ${cat.label || 'POI'}`];
        if (poi.fromLibrary) subTags.push('📚 Biblioteca');
        if (loadedPoiImgs.length > 0) subTags.push(`📷 ${loadedPoiImgs.length} foto${loadedPoiImgs.length === 1 ? '' : 's'}`);
        doc.ctx.fillStyle = PALETTE.inkMuted;
        doc.ctx.font = 'bold 22px sans-serif';
        doc.ctx.fillText(subTags.join(' · '), MARGIN_L + 78, hy + 62, CONTENT_W - 94);
        doc.y = hy + 120;

        // Visual summary data chips strip (coords, elevation, hours, fee, accessibility)
        const dataChips = [];
        if (style !== 'visual' && Number.isFinite(poi.lat) && Number.isFinite(poi.lon)) {
          dataChips.push({ txt: `📍 ${poi.lat.toFixed(5)}, ${poi.lon.toFixed(5)}`, bg: PALETTE.cardAlt, fg: PALETTE.inkSoft, border: PALETTE.cardBorder });
        }
        if (Number.isFinite(poi.eleM)) {
          dataChips.push({ txt: `⛰ ${Math.round(poi.eleM)} m`, bg: PALETTE.forestLight, fg: PALETTE.forest, border: PALETTE.forestBorder });
        }
        if (poi.openingHours) {
          dataChips.push({ txt: `🕒 ${poi.openingHours}`, bg: PALETTE.ochreLight, fg: PALETTE.ochre, border: PALETTE.ochreBorder });
        }
        if (poi.fee) {
          dataChips.push({ txt: `💶 ${poi.fee}`, bg: PALETTE.cardAlt, fg: PALETTE.inkSoft, border: PALETTE.cardBorder });
        }
        if (poi.wheelchair) {
          dataChips.push({ txt: `♿ ${poi.wheelchair}`, bg: PALETTE.forestLight, fg: PALETTE.forest, border: PALETTE.forestBorder });
        }
        if (dataChips.length > 0) {
          drawStopDataChips(doc, dataChips, MARGIN_L + 2, CONTENT_W - 4);
        }

        // POI photo(s) HUGE full-width (Route + Library photos!)
        if (loadedPoiImgs.length > 0) {
          const captions = loadedPoiImgs.map((_, pi) =>
            pi === 0
              ? `${poi.name}${poi.fromLibrary ? ' · 📚 Biblioteca' : ''}`
              : `${poi.name} (${pi + 1}/${loadedPoiImgs.length})`
          );
          drawPhotoGalleryGrid(doc, loadedPoiImgs, MARGIN_L + 2, CONTENT_W - 4, captions);
        }

        // POI description (concise in visual mode, full Markdown in story mode)
        let poiDescClean = stripPlainUrls(poi.description || '');
        if (style === 'visual' && poiDescClean.length > 280) {
          poiDescClean = poiDescClean.slice(0, 277).replace(/\s+\S*$/, '') + '…';
        }
        if (poiDescClean) {
          const pParsed = parseMarkdownBlocks(poiDescClean, () => '');
          renderMarkdownBlocks(doc, pParsed.blocks, imgMap, MARGIN_L + 4, CONTENT_W - 8, { baseSize: 34 });
        }

        // POI links (Wikipedia, Web, Google Maps) as big clickable pills
        if (poi.links && poi.links.length > 0) {
          drawLinkPills(doc, poi.links, MARGIN_L + 4, CONTENT_W - 8);
        }

        // POI EXIF line
        if (poi.exif) {
          const ex = typeof poi.exif === 'string'
            ? poi.exif.trim()
            : (global.PhotoExifEngine && typeof global.PhotoExifEngine.formatExifLine === 'function'
                ? global.PhotoExifEngine.formatExifLine(poi.exif)
                : '');
          if (ex) {
            doc.ensureSpace(44);
            doc.ctx.fillStyle = PALETTE.inkMuted;
            doc.ctx.font = '22px monospace';
            doc.ctx.textAlign = 'left';
            doc.ctx.textBaseline = 'top';
            doc.ctx.fillText(`📷 ${ex}`, MARGIN_L + 4, doc.y, CONTENT_W - 8);
            doc.y += 38;
          }
        }

        // POI comments (with large text & full-width photos)
        if (Array.isArray(poi.comments) && poi.comments.length > 0) {
          for (const pc of poi.comments.slice(0, 6)) {
            if (!pc) continue;
            const pcTxt = `**${pc.author || 'Usuario'}**${pc.date ? ` (${pc.date})` : ''}: ${pc.text || ''}`;
            const pcLines = layoutRichParagraph(doc.ctx, pcTxt, CONTENT_W - 44, 30, 'sans-serif');
            for (let li = 0; li < pcLines.length; li++) {
              doc.ensureSpace(44);
              if (li === 0) {
                doc.ctx.fillStyle = PALETTE.ochre;
                doc.ctx.font = 'bold 30px sans-serif';
                doc.ctx.textAlign = 'left';
                doc.ctx.textBaseline = 'top';
                doc.ctx.fillText('•', MARGIN_L + 10, doc.y);
              }
              drawRichLine(doc, pcLines[li], MARGIN_L + 34, doc.y, 30, PALETTE.inkSoft);
              doc.y += 42;
            }
            const pcImgs = collectUniquePhotos(pc).map((src) => imgMap.get(src)).filter(Boolean);
            if (pcImgs.length > 0) {
              doc.y += 8;
              drawPhotoGalleryGrid(doc, pcImgs, MARGIN_L + 2, CONTENT_W - 4);
            }
            doc.y += 8;
          }
        }

        doc.y += 24;
      }
    }

    /* ======================================================================
       APARTADO IV: Hoja de Giros e Indicaciones
       ====================================================================== */
    if (dirPoints.length > 0) {
      doc.drawSectionBanner(secNums.turns, 'Hoja de Giros', `${dirPoints.length} giro${dirPoints.length === 1 ? '' : 's'}`);

      dirPoints.forEach((dp, i) => {
        const info = dirTypeArrowLabel(dp.dirType);
        const primaryTxt = String(dp.comment || dp.name || info.label).trim();
        const extraDesc = dp.desc && dp.desc.trim() && dp.desc.trim() !== primaryTxt ? ` — ${dp.desc.trim()}` : '';
        const commentTxt = `${primaryTxt}${extraDesc}`;
        const proj = projectCoordOntoTrack(dp.lat, dp.lon, pts);
        const kmStr = Number.isFinite(proj.routeKm) ? `Km ${proj.routeKm.toFixed(1)} · ` : '';
        doc.ctx.font = 'bold 30px sans-serif';
        const cLines = wrapLines(doc.ctx, commentTxt, CONTENT_W - 122);
        const cardH = Math.max(98, cLines.length * 40 + 54);
        doc.ensureSpace(cardH + 16);

        const cy2 = doc.y;
        drawRoundedRect(doc.ctx, MARGIN_L, cy2, CONTENT_W, cardH, 13, 'rgba(255, 253, 247, 0.96)', PALETTE.ochreBorder, 1.8);
        // Arrow badge
        drawRoundedRect(doc.ctx, MARGIN_L + 14, cy2 + 16, 62, 62, 12, info.color, null);
        doc.ctx.fillStyle = '#ffffff';
        doc.ctx.font = 'bold 36px sans-serif';
        doc.ctx.textAlign = 'center';
        doc.ctx.textBaseline = 'middle';
        doc.ctx.fillText(info.arrow, MARGIN_L + 45, cy2 + 48);

        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 30px sans-serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        cLines.forEach((ln, li) => {
          doc.ctx.fillText(`${li === 0 ? `${i + 1}. ` : ''}${ln}`, MARGIN_L + 92, cy2 + 14 + li * 40);
        });

        doc.ctx.fillStyle = PALETTE.inkMuted;
        doc.ctx.font = '21px monospace';
        doc.ctx.fillText(
          `${kmStr}${info.label} · ${Number(dp.lat).toFixed(5)}, ${Number(dp.lon).toFixed(5)}`,
          MARGIN_L + 92,
          cy2 + cardH - 32,
          CONTENT_W - 108
        );
        doc.y += cardH + 14;
      });
    }

    // Guaranteed photo inclusion: if ANY loaded route/POI/library/gallery/decorative photo has not yet been
    // drawn full-width in the story/stops (e.g. decorativePhotos or comments/pois deselected), append Album section!
    if (inc.photos && allLoadedPhotoList.length > 0) {
      const shownInStops = new Set();
      if (style !== 'summary') {
        guideStops.forEach((st) => {
          (st.photoSrcs || []).forEach((s) => shownInStops.add(s));
          (st.comments || []).forEach((pc) => collectUniquePhotos(pc).forEach((s) => shownInStops.add(s)));
        });
      }
      if (hasStorySection) {
        parsedComments.forEach(({ extraPhotos, blocks }) => {
          extraPhotos.forEach((s) => shownInStops.add(s));
          blocks.forEach((b) => { if (b && b.type === 'image' && b.src) shownInStops.add(b.src); });
        });
      }
      const unshownImgs = [];
      const unshownCaps = [];
      imgMap.forEach((im, src) => {
        if (src === routeMapThumb || !im) return;
        if (style === 'summary' && allLoadedPhotoList.slice(0, 8).includes(im)) return;
        if (!shownInStops.has(src)) {
          unshownImgs.push(im);
          unshownCaps.push('');
        }
      });
      // Hard guarantee: if summary/story/visual still rendered zero photos, show ALL loaded photos!
      const fallbackImgs = (unshownImgs.length > 0)
        ? unshownImgs
        : ((style !== 'summary' && shownInStops.size === 0) ? allLoadedPhotoList : []);
      if (fallbackImgs.length > 0) {
        reportProgress(88, `Añadiendo álbum fotográfico (${fallbackImgs.length} fotos)...`);
        doc.drawSectionBanner('📷', 'Álbum Fotográfico', `${fallbackImgs.length} foto${fallbackImgs.length === 1 ? '' : 's'}`);
        drawPhotoGalleryGrid(doc, fallbackImgs, MARGIN_L + 2, CONTENT_W - 4, unshownCaps);
      }
    }

    reportProgress(92, 'Empaquetando PDF...');
    const pdfPages = doc.finalizeToPdfPages();
    const pdfBlob = packJpegPagesIntoPdf(pdfPages);
    reportProgress(100, `PDF listo (${pdfPages.length} páginas · ${allLoadedPhotoList.length} fotos)`);
    const slug = String(route.name || 'ruta-geodata')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return {
      blob: pdfBlob,
      filename: `${slug || 'ruta-geodata'}.pdf`,
      pageCount: pdfPages.length,
      photoCount: allLoadedPhotoList.length
    };
  }

  /* ========================================================================
     MAIN EXPORT 2: Mobile Visual Field Guide Journal / Chronology PDF
     ======================================================================== */
  async function generateJournalPdfBlob(journalData = {}, options = {}) {
    const title = String(journalData.title || 'Diario geoData').trim();
    const subtitle = String(journalData.subtitle || 'GUÍA DE CAMPO · DIARIO').trim();
    const summaryLine = String(journalData.summaryLine || '').trim();
    const description = stripPlainUrls(journalData.description || '');
    const track = Array.isArray(journalData.track) ? journalData.track : [];
    const analyzed = journalData.analyzed || (global.GPXEngine && track.length >= 2 ? global.GPXEngine.analyzeTrack(track, journalData.activity || 'senderismo') : null);
    const trips = Array.isArray(journalData.trips) ? journalData.trips : [];
    const stays = Array.isArray(journalData.stays) ? journalData.stays : [];
    const pois = Array.isArray(journalData.pois) ? journalData.pois : [];
    const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};
    const fmtHm = (t) => (t ? new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '');

    const imgMap = new Map();
    const poiPhotoLists = pois.map((p) => collectUniquePhotos(p));
    const uniqueSrcs = Array.from(new Set(poiPhotoLists.flat()));
    await Promise.all(
      uniqueSrcs.map(async (src) => {
        const loaded = await loadCorsSafeImage(src, 900, 860, 0.87);
        if (loaded) imgMap.set(src, loaded);
      })
    );

    const doc = createNotebookDocument(title);

    // Portada de Diario
    doc.startPage(true);
    const cctx = doc.ctx;
    drawRoundedRect(cctx, MARGIN_L - 10, 24, CONTENT_W + 20, PAGE_H - 80, 20, null, PALETTE.forest, 2.8);
    drawRoundedRect(cctx, MARGIN_L - 3, 31, CONTENT_W + 6, PAGE_H - 94, 16, null, PALETTE.spineStitch, 1.5);
    drawCoverCornerOrnaments(cctx, MARGIN_L - 3, 31, CONTENT_W + 6, PAGE_H - 94, PALETTE.spineStitch);

    let cy = 48;
    drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, 70, 13, PALETTE.forest, null);
    cctx.fillStyle = '#fef3c7';
    cctx.font = 'bold 23px sans-serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'middle';
    cctx.fillText(`🧭 ${subtitle.toUpperCase().slice(0, 40)}`, MARGIN_L + 24, cy + 35);
    cy += 88;

    cctx.fillStyle = PALETTE.ink;
    cctx.font = 'bold 52px Georgia, serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'top';
    const tLines = wrapLines(cctx, title, CONTENT_W - 24).slice(0, 3);
    for (const tl of tLines) {
      cctx.fillText(tl, MARGIN_L + 12, cy);
      cy += 60;
    }
    if (summaryLine) {
      cy += 6;
      cctx.fillStyle = PALETTE.inkSoft;
      cctx.font = 'bold 26px sans-serif';
      cctx.fillText(summaryLine, MARGIN_L + 12, cy, CONTENT_W - 24);
      cy += 46;
    }

    const mapH = Math.max(430, Math.min(580, PAGE_H - cy - 310));
    await renderAlignedMapCard(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, mapH, { track, name: title, dirPoints: journalData.dirPoints || [] }, analyzed, null, pois, {
      mapLayer: options.mapLayer || journalData.mapLayer || 'osm',
      dirPoints: journalData.dirPoints || []
    });
    cy += mapH + 24;

    if (description) {
      cctx.font = '28px Georgia, serif';
      const dLines = wrapLines(cctx, description, CONTENT_W - 44).slice(0, 5);
      const boxH = Math.max(110, dLines.length * 40 + 36);
      drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, boxH, 13, 'rgba(255, 253, 247, 0.94)', PALETTE.cardBorder, 1.7);
      cctx.fillStyle = PALETTE.inkSoft;
      cctx.font = '28px Georgia, serif';
      dLines.forEach((ln, li) => cctx.fillText(ln, MARGIN_L + 24, cy + 18 + li * 40));
    }

    // Interior pages
    let secIdx = 0;
    const romans = ['I', 'II', 'III', 'IV'];
    if (trips.length > 0 || stays.length > 0 || pois.length > 0) {
      doc.startPage(false);
    }

    if (trips.length > 0) {
      doc.drawSectionBanner(romans[secIdx++], 'Trayectos del Día', `${trips.length}`);
      trips.forEach((tr, idx) => {
        const icon = tr.mode === 'coche' ? '🚗' : tr.mode === 'bici' ? '🚴' : '🚶';
        const line = `${idx + 1}. ${icon} ${fmtHm(tr.startMs)} → ${fmtHm(tr.endMs)} · ${Number(tr.distKm || 0).toFixed(2)} km · ${tr.durMin || 0} min · ${Number(tr.avgKmh || 0).toFixed(1)} km/h`;
        doc.ensureSpace(84);
        drawRoundedRect(doc.ctx, MARGIN_L, doc.y, CONTENT_W, 74, 12, 'rgba(255, 253, 247, 0.95)', PALETTE.cardBorder, 1.6);
        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 26px sans-serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'middle';
        doc.ctx.fillText(line, MARGIN_L + 18, doc.y + 37, CONTENT_W - 36);
        doc.y += 84;
      });
      doc.y += 14;
    }

    if (stays.length > 0) {
      doc.drawSectionBanner(romans[secIdx++], 'Estancias y Paradas', `${stays.length}`);
      stays.forEach((st, idx) => {
        const titleTxt = `${idx + 1}. ⏸ ${st.label || 'Estancia'}`;
        const subTxt = `${fmtHm(st.startMs)} – ${fmtHm(st.endMs)} (${st.durMin || 0} min)${Number.isFinite(st.lat) ? ` · ${st.lat.toFixed(5)}, ${st.lon.toFixed(5)}` : ''}`;
        doc.ensureSpace(108);
        drawRoundedRect(doc.ctx, MARGIN_L, doc.y, CONTENT_W, 96, 12, 'rgba(254, 243, 199, 0.93)', PALETTE.ochreBorder, 1.6);
        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 29px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText(titleTxt, MARGIN_L + 18, doc.y + 14, CONTENT_W - 36);
        doc.ctx.fillStyle = PALETTE.ochre;
        doc.ctx.font = 'bold 23px sans-serif';
        doc.ctx.fillText(subTxt, MARGIN_L + 18, doc.y + 56, CONTENT_W - 36);
        doc.y += 108;
      });
      doc.y += 14;
    }

    if (pois.length > 0) {
      doc.drawSectionBanner(romans[secIdx++], 'Lugares y Fotografías', `${pois.length}`);
      pois.forEach((poi, idx) => {
        const cat = cats[poi.category] || { label: 'Lugar', icon: '📍', color: PALETTE.forest };
        const loadedImgs = (poiPhotoLists[idx] || []).map((src) => imgMap.get(src)).filter(Boolean);
        doc.ensureSpace(145);
        const hy = doc.y;
        drawRoundedRect(doc.ctx, MARGIN_L, hy, CONTENT_W, 98, 13, 'rgba(255, 253, 247, 0.96)', PALETTE.cardBorder, 1.8);
        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 33px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText(`${idx + 1}. ${cat.icon || '📍'} ${poi.name || `Lugar ${idx + 1}`}`, MARGIN_L + 18, hy + 14, CONTENT_W - 36);
        const coordsTxt = Number.isFinite(Number(poi.lat)) && Number.isFinite(Number(poi.lon)) ? `${Number(poi.lat).toFixed(5)}, ${Number(poi.lon).toFixed(5)}` : '';
        doc.ctx.fillStyle = PALETTE.inkMuted;
        doc.ctx.font = 'bold 22px sans-serif';
        doc.ctx.fillText(`${cat.label || ''}${coordsTxt ? ` · ${coordsTxt}` : ''}`, MARGIN_L + 18, hy + 58, CONTENT_W - 36);
        doc.y = hy + 112;

        if (loadedImgs.length > 0) {
          drawPhotoGalleryGrid(doc, loadedImgs, MARGIN_L + 2, CONTENT_W - 4);
        }
        const descClean = stripPlainUrls(poi.description || poi.desc || '');
        if (descClean) {
          const pParsed = parseMarkdownBlocks(descClean, () => '');
          renderMarkdownBlocks(doc, pParsed.blocks, imgMap, MARGIN_L + 4, CONTENT_W - 8, { baseSize: 34 });
        }
        doc.y += 20;
      });
    }

    const pdfPages = doc.finalizeToPdfPages();
    const pdfBlob = packJpegPagesIntoPdf(pdfPages);
    const slug = String(journalData.filename || title || 'diario-geodata')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return {
      blob: pdfBlob,
      filename: `${slug || 'diario-geodata'}.pdf`,
      pageCount: pdfPages.length
    };
  }

  /* ========================================================================
     MAIN EXPORT 3: Multi-Day Travel Diary ("Diario de Viaje") PDF
     ======================================================================== */
  async function generateTravelDiaryPdfBlob(travelSpec = {}, options = {}) {
    const days = Array.isArray(travelSpec.days) ? travelSpec.days.filter((d) => d && Array.isArray(d.routes) && d.routes.length > 0) : [];
    if (!days.length) throw new Error('No hay días con rutas para generar el Diario de Viaje.');
    const reportProgress = (pct, msg) => {
      if (typeof options.onProgress === 'function') {
        try { options.onProgress(Math.max(0, Math.min(100, Math.round(pct))), String(msg || '')); } catch (_) {}
      }
    };
    reportProgress(5, 'Preparando Diario de Viaje...');
    const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};
    const title = String(travelSpec.title || `Diario de Viaje (${travelSpec.dateFrom || days[0].dateKey} – ${travelSpec.dateTo || days[days.length - 1].dateKey})`).trim();
    const dateRangeStr = `${travelSpec.dateFrom || days[0].dateKey} → ${travelSpec.dateTo || days[days.length - 1].dateKey}`;

    // Aggregate KPIs & collect all image sources
    let totalKm = 0;
    let totalAsc = 0;
    let totalRoutes = 0;
    let totalStops = 0;
    const imgSrcSet = new Set();
    const preparedDays = [];

    for (const day of days) {
      const pRoutes = [];
      for (const rItem of day.routes) {
        const snap = rItem.routeSnapshot || rItem.route;
        if (!snap) continue;
        const analyzed = rItem.analyzed || (global.GPXEngine && Array.isArray(snap.track) && snap.track.length >= 2 ? global.GPXEngine.analyzeTrack(snap.track, snap.activity || 'senderismo') : null);
        const s = (analyzed && analyzed.stats) || {};
        totalKm += Number(s.distanceKm || 0);
        totalAsc += Number(s.ascentM || 0);
        totalRoutes += 1;
        const comments = Array.isArray(snap.comments) ? snap.comments : [];
        const libPois = Array.isArray(rItem.libraryPois) ? rItem.libraryPois : [];
        const galPhotos = Array.isArray(rItem.galleryPhotos) ? rItem.galleryPhotos : [];
        const stops = buildUnifiedGuideStops(snap, analyzed, libPois, comments, galPhotos);
        totalStops += stops.length;
        if (Array.isArray(snap.decorativePhotos)) {
          snap.decorativePhotos.forEach((src) => {
            const s = typeof src === 'string' ? src.trim() : '';
            if (s) imgSrcSet.add(s);
          });
        }
        stops.forEach((st) => (st.photoSrcs || []).forEach((src) => imgSrcSet.add(src)));
        comments.forEach((c) => collectUniquePhotos(c).forEach((src) => imgSrcSet.add(src)));
        pRoutes.push({ snap, analyzed, s, stops, comments, dirPoints: Array.isArray(rItem.dirPoints) ? rItem.dirPoints : [] });
      }
      if (pRoutes.length > 0) preparedDays.push({ dateKey: day.dateKey, routes: pRoutes });
    }

    reportProgress(18, `Cargando imágenes del viaje (${imgSrcSet.size})...`);
    const imgMap = new Map();
    const srcs = Array.from(imgSrcSet).slice(0, 60);
    await Promise.all(
      srcs.map(async (src) => {
        const loaded = await loadCorsSafeImage(src, 860, 760, 0.85);
        if (loaded) imgMap.set(src, loaded);
      })
    );
    const allPhotos = Array.from(imgMap.values());

    reportProgress(36, 'Maquetando portada del viaje...');
    const doc = createNotebookDocument(title);
    doc.startPage(true);
    const cctx = doc.ctx;
    drawRoundedRect(cctx, MARGIN_L - 10, 24, CONTENT_W + 20, PAGE_H - 80, 20, null, PALETTE.forest, 2.8);
    drawRoundedRect(cctx, MARGIN_L - 3, 31, CONTENT_W + 6, PAGE_H - 94, 16, null, PALETTE.spineStitch, 1.5);
    drawCoverCornerOrnaments(cctx, MARGIN_L - 3, 31, CONTENT_W + 6, PAGE_H - 94, PALETTE.spineStitch);

    let cy = 50;
    drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, 70, 13, PALETTE.forest, null);
    cctx.fillStyle = '#fef3c7';
    cctx.font = 'bold 23px sans-serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'middle';
    cctx.fillText('📔 DIARIO DE VIAJE · GEODATA', MARGIN_L + 24, cy + 35);
    cctx.textAlign = 'right';
    cctx.font = 'bold 19px sans-serif';
    cctx.fillStyle = '#d1fae5';
    cctx.fillText(dateRangeStr, MARGIN_L + CONTENT_W - 22, cy + 35);
    cy += 94;

    cctx.fillStyle = PALETTE.ink;
    cctx.font = 'bold 52px Georgia, serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'top';
    wrapLines(cctx, title, CONTENT_W - 24).slice(0, 3).forEach((tl) => {
      cctx.fillText(tl, MARGIN_L + 12, cy);
      cy += 60;
    });
    cy += 14;

    if (allPhotos.length > 0) {
      drawCoverPhotoMosaic(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, 300, allPhotos);
      cy += 322;
    }

    const kpis = [
      ['JORNADAS', `${preparedDays.length} días · ${totalRoutes} rutas`, PALETTE.forest],
      ['DISTANCIA TOTAL', `${totalKm.toFixed(1)} km`, PALETTE.ochre],
      ['DESNIVEL + TOTAL', `+${Math.round(totalAsc)} m`, PALETTE.ink],
      ['PARADAS · FOTOS', `${totalStops} paradas · ${allPhotos.length} fotos`, PALETTE.forest]
    ];
    const kpiGap = 14;
    const kpiW = (CONTENT_W - 16 - kpiGap) / 2;
    const kpiH = 104;
    kpis.forEach(([lbl, val, accent], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = MARGIN_L + 8 + col * (kpiW + kpiGap);
      const by = cy + row * (kpiH + 12);
      drawRoundedRect(cctx, bx, by, kpiW, kpiH, 13, 'rgba(255, 253, 247, 0.93)', PALETTE.cardBorder, 1.7);
      cctx.fillStyle = accent;
      cctx.fillRect(bx, by + 14, 7, kpiH - 28);
      cctx.fillStyle = PALETTE.inkMuted;
      cctx.font = 'bold 19px sans-serif';
      cctx.textAlign = 'left';
      cctx.textBaseline = 'top';
      cctx.fillText(lbl, bx + 20, by + 14);
      cctx.fillStyle = PALETTE.ink;
      cctx.font = 'bold 31px sans-serif';
      cctx.fillText(val, bx + 20, by + 48, kpiW - 28);
    });
    cy += kpiH * 2 + 28;

    // Cover Index of Days (plus AI index items if provided)
    const idxBoxH = Math.max(160, PAGE_H - cy - 72);
    drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, idxBoxH, 13, 'rgba(242, 234, 215, 0.90)', PALETTE.cardBorder, 1.6);
    cctx.fillStyle = PALETTE.forest;
    cctx.font = 'bold 22px sans-serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'top';
    cctx.fillText('ÍNDICE DEL VIAJE', MARGIN_L + 26, cy + 16);
    const indexLines = [];
    if (Array.isArray(travelSpec.aiIndexItems) && travelSpec.aiIndexItems.length) {
      travelSpec.aiIndexItems.forEach((it) => indexLines.push(String(it)));
    } else {
      preparedDays.forEach((d, di) => {
        const names = d.routes.map((r) => r.snap.name || 'Ruta').join(' + ');
        indexLines.push(`Día ${di + 1} (${d.dateKey}): ${names}`);
      });
    }
    cctx.fillStyle = PALETTE.inkSoft;
    cctx.font = '24px Georgia, serif';
    const rowStep = Math.max(32, Math.min(44, Math.floor((idxBoxH - 64) / Math.max(1, indexLines.length))));
    indexLines.forEach((ln, idx) => {
      const ty = cy + 54 + idx * rowStep;
      if (ty + 26 < cy + idxBoxH) {
        cctx.fillText(ln, MARGIN_L + 26, ty, CONTENT_W - 52);
      }
    });

    // AI Compendium section (if present)
    const compMd = String(travelSpec.aiCompendiumMarkdown || '').trim();
    if (compMd) {
      reportProgress(48, 'Añadiendo compendio e índice de la IA...');
      doc.startPage(false);
      doc.drawSectionBanner('I', 'Compendio del Viaje', 'Síntesis IA');
      const parsed = parseMarkdownBlocks(compMd, () => '');
      renderMarkdownBlocks(doc, parsed.blocks, imgMap, MARGIN_L + 2, CONTENT_W - 4, { baseSize: 34 });
    }

    // Day-by-day visual diaries
    for (let di = 0; di < preparedDays.length; di++) {
      const day = preparedDays[di];
      const pct = 52 + Math.round((di / Math.max(1, preparedDays.length)) * 38);
      reportProgress(pct, `Maquetando Día ${di + 1}/${preparedDays.length} (${day.dateKey})...`);
      doc.startPage(false);
      const dayKm = day.routes.reduce((a, r) => a + Number(r.s.distanceKm || 0), 0);
      doc.drawSectionBanner(
        `D${di + 1}`,
        `${day.dateKey}`,
        `${day.routes.length} ruta${day.routes.length === 1 ? '' : 's'} · ${dayKm.toFixed(1)} km`
      );

      for (const r of day.routes) {
        doc.ensureSpace(340);
        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 38px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText(r.snap.name || 'Ruta', MARGIN_L, doc.y, CONTENT_W);
        doc.y += 48;

        const rMeta = `${(r.s.distanceKm || 0).toFixed(2)} km · +${Math.round(r.s.ascentM || 0)} m · ${r.stops.length} parada${r.stops.length === 1 ? '' : 's'}`;
        doc.ctx.fillStyle = PALETTE.ochre;
        doc.ctx.font = 'bold 23px sans-serif';
        doc.ctx.fillText(rMeta, MARGIN_L, doc.y, CONTENT_W);
        doc.y += 38;

        await renderAlignedMapCard(doc.ctx, MARGIN_L, doc.y, CONTENT_W, 330, r.snap, r.analyzed, null, r.stops, {
          mapLayer: options.mapLayer || 'osm',
          dirPoints: r.dirPoints
        });
        doc.y += 352;

        if (r.stops.length > 0) {
          drawVisualThumbnailTimeline(doc, r.stops, cats, imgMap, r.s.distanceKm || 0);
        }

        // Key route comments (compact)
        for (const c of r.comments.slice(0, 3)) {
          if (!c || !c.text) continue;
          const clean = stripPlainUrls(c.text);
          if (clean) {
            const snippet = clean.length > 420 ? clean.slice(0, 417).replace(/\s+\S*$/, '') + '…' : clean;
            const cParsed = parseMarkdownBlocks(`**${c.author || 'Nota'}**: ${snippet}`, () => '');
            renderMarkdownBlocks(doc, cParsed.blocks, imgMap, MARGIN_L + 4, CONTENT_W - 8, { baseSize: 32 });
          }
          const cImgs = collectUniquePhotos(c).map((src) => imgMap.get(src)).filter(Boolean).slice(0, 2);
          if (cImgs.length) drawPhotoGalleryGrid(doc, cImgs, MARGIN_L + 2, CONTENT_W - 4);
        }

        // Highlight stop photos (up to 4 per route so PDF stays mobile-friendly)
        const highlightImgs = [];
        const highlightCaps = [];
        r.stops.forEach((st) => {
          if (highlightImgs.length >= 4) return;
          const first = (st.photoSrcs || []).map((s) => imgMap.get(s)).find(Boolean);
          if (first) {
            highlightImgs.push(first);
            highlightCaps.push(st.name || '');
          }
        });
        if (highlightImgs.length > 0) {
          drawPhotoGalleryGrid(doc, highlightImgs, MARGIN_L + 2, CONTENT_W - 4, highlightCaps);
        }
        doc.y += 18;
      }
    }

    reportProgress(94, 'Empaquetando Diario de Viaje PDF...');
    const pdfPages = doc.finalizeToPdfPages();
    const pdfBlob = packJpegPagesIntoPdf(pdfPages);
    reportProgress(100, `Diario de Viaje listo (${pdfPages.length} páginas)`);
    const slug = String(title || 'diario-de-viaje')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return {
      blob: pdfBlob,
      filename: `${slug || 'diario-de-viaje'}.pdf`,
      pageCount: pdfPages.length
    };
  }

  global.RoutePdfEngine = {
    generateRoutePdfBlob,
    generateJournalPdfBlob,
    generateTravelDiaryPdfBlob,
    loadCorsSafeImage,
    buildUnifiedGuideStops,
    renderAlignedMapCard,
    collectUniquePhotos
  };
})(window);
