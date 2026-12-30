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

  function loadImageFromSrc(src, timeoutMs = 3000) {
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

  async function loadCorsSafeImage(src, maxW = 900, maxH = 840, quality = 0.86) {
    if (!src) return null;
    try {
      const img = await loadImageFromSrc(src, 3200);
      if (!img || !img.width || !img.height) return null;
      if (!isImageCorsSafe(img)) return null;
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
      return await loadImageFromSrc(safeUrl, 1500);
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
      const pad = 34;
      const fitW = Math.max(40, mw - pad * 2);
      const fitH = Math.max(40, mh - pad * 2);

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
      const originY = centerPx.y - mh / 2;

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
        drawSmallPin(pEnd.px, pEnd.py, 10.5, '#dc2626', 'M', 11);
        drawSmallPin(pStart.px, pStart.py, 10.5, '#16a34a', 'S', 11);

        safeDirPts.slice(0, 40).forEach((dp) => {
          if (!dp || !Number.isFinite(Number(dp.lat)) || !Number.isFinite(Number(dp.lon))) return;
          const { px, py } = toXY(dp.lat, dp.lon);
          const isLeft = String(dp.dirType || '').includes('left');
          drawSmallPin(px, py, 6, isLeft ? '#2563eb' : '#16a34a', isLeft ? '↖' : '↗', 8);
        });

        safePois.slice(0, 60).forEach((poi, idx) => {
          if (!poi || !Number.isFinite(Number(poi.lat)) || !Number.isFinite(Number(poi.lon))) return;
          const { px, py } = toXY(poi.lat, poi.lon);
          const cat = cats[poi.category] || {};
          drawSmallPin(px, py, 8.5, cat.color || '#d97706', idx < 99 ? String(idx + 1) : '', 9.5);
        });
      }
    }

    ctx.restore();

    // Subtle compass rose medallion top-right
    const crX = mx + mw - 34;
    const crY = my + 34;
    ctx.beginPath();
    ctx.arc(crX, crY, 22, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(247, 242, 228, 0.92)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = PALETTE.forest;
    ctx.stroke();
    ctx.fillStyle = '#c81e1e';
    ctx.beginPath();
    ctx.moveTo(crX, crY - 14);
    ctx.lineTo(crX - 5, crY - 1);
    ctx.lineTo(crX + 5, crY - 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.forest;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', crX, crY + 9);

    // Bottom-left topographic summary ribbon
    const s = (analyzed && analyzed.stats) || {};
    const ribbonText = `${(s.distanceKm || 0).toFixed(2)} km · +${Math.round(s.ascentM || 0)} / -${Math.round(s.descentM || 0)} m`;
    ctx.font = 'bold 16px sans-serif';
    const rw = Math.min(mw - 24, Math.max(220, ctx.measureText(ribbonText).width + 30));
    drawRoundedRect(ctx, mx + 12, my + mh - 44, rw, 32, 8, 'rgba(27, 46, 38, 0.88)', 'rgba(255,255,255,0.28)', 1);
    ctx.fillStyle = '#fffdf7';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(ribbonText, mx + 25, my + mh - 28);
  }

  function drawElevationChart(ctx, x, y, w, h, analyzed) {
    drawRoundedRect(ctx, x, y, w, h, 14, 'rgba(255, 253, 247, 0.94)', PALETTE.cardBorder, 1.8);
    const pts = (analyzed && analyzed.points) || [];
    if (pts.length < 2) return;
    const minE = Math.floor(analyzed.stats.minEle || 0);
    const maxE = Math.ceil(Math.max(minE + 10, analyzed.stats.maxEle || 100));
    const totalKm = Math.max(0.1, analyzed.stats.distanceKm || 1);
    const padL = 82, padR = 26, padT = 50, padB = 46;
    const gw = w - padL - padR;
    const gh = h - padT - padB;

    ctx.fillStyle = PALETTE.forest;
    ctx.font = 'bold 23px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('Perfil de altitud (m)', x + 18, y + 12);

    ctx.strokeStyle = '#e5dcc8';
    ctx.lineWidth = 1.2;
    ctx.font = 'bold 17px sans-serif';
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
      ctx.fillText(`${val} m`, x + padL - 10, gy);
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
    ctx.lineWidth = 3.8;
    ctx.stroke();

    ctx.lineTo(x + padL + gw, y + padT + gh);
    ctx.lineTo(x + padL, y + padT + gh);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, y + padT, 0, y + padT + gh);
    grad.addColorStop(0, 'rgba(27, 77, 58, 0.30)');
    grad.addColorStop(1, 'rgba(27, 77, 58, 0.04)');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    [0, 0.25, 0.5, 0.75, 1].forEach((r) => {
      const px = x + padL + gw * r;
      ctx.fillText(`${(totalKm * r).toFixed(1)} km`, px, y + padT + gh + 10);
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

    // Designer Travel Watermarks (rotated & varied per page, never interfering with legibility)
    if (isCover) {
      drawTopographicContoursWatermark(ctx, PAGE_W - 70, 210, 1.05, 0.085);
      drawTravelStampWatermark(ctx, 175, 255, 76, -0.24, 0.075);
      drawCompassWatermark(ctx, PAGE_W - 135, PAGE_H - 185, 132, 0.095);
      drawMountainTrailWatermark(ctx, 74, PAGE_H - 220, 320, 125, 0.085);
    } else if (pageIdx % 2 === 1) {
      drawTopographicContoursWatermark(ctx, PAGE_W - 40, 240, 0.98, 0.075);
      drawCompassWatermark(ctx, PAGE_W - 140, PAGE_H - 205, 138, 0.085);
      drawMountainTrailWatermark(ctx, 64, PAGE_H - 230, 330, 120, 0.075);
    } else {
      drawTravelStampWatermark(ctx, PAGE_W - 185, 210, 80, 0.18, 0.078);
      drawTopographicContoursWatermark(ctx, 90, PAGE_H - 165, 0.95, 0.075);
      drawMountainTrailWatermark(ctx, PAGE_W - 390, PAGE_H - 210, 320, 120, 0.072);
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
    ctx.lineWidth = 2.2;
    ctx.setLineDash([9, 6]);
    ctx.beginPath();
    ctx.moveTo(SPINE_W + 5, 14);
    ctx.lineTo(SPINE_W + 5, PAGE_H - 14);
    ctx.stroke();
    ctx.setLineDash([]);

    if (!isCover) {
      // Interior running notebook header (larger, crisp for mobile)
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('🧭 CUADERNO DE CAMPO', MARGIN_L, 20);
      ctx.textAlign = 'right';
      ctx.font = 'italic 17px Georgia, serif';
      ctx.fillText(String(headerTitle || 'Ruta').slice(0, 38), PAGE_W - MARGIN_R, 19);
      ctx.strokeStyle = PALETTE.forest;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(MARGIN_L, 46);
      ctx.lineTo(PAGE_W - MARGIN_R, 46);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.spineStitch;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(MARGIN_L, 51);
      ctx.lineTo(PAGE_W - MARGIN_R, 51);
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
      cursorY = isCover ? 34 : MARGIN_TOP + 8;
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
      ensureSpace(106);
      const ctx = cur.ctx;
      const y = cursorY;
      // Warm forest ribbon tab with subtle gold bottom trim
      drawRoundedRect(ctx, MARGIN_L, y, CONTENT_W, 66, 13, PALETTE.forest, null);
      ctx.fillStyle = PALETTE.spineStitch;
      ctx.fillRect(MARGIN_L + 14, y + 62, CONTENT_W - 28, 3);
      // Ochre numeral pill on left
      drawRoundedRect(ctx, MARGIN_L + 12, y + 12, 58, 42, 9, PALETTE.spineStitch, null);
      ctx.fillStyle = '#fffdf7';
      ctx.font = 'bold 24px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(numeral, MARGIN_L + 41, y + 34);

      ctx.fillStyle = '#fffdf7';
      ctx.font = 'bold 29px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const maxTitleW = CONTENT_W - (badgeText ? 230 : 96);
      ctx.fillText(title, MARGIN_L + 84, y + 34, maxTitleW);

      if (badgeText) {
        ctx.font = 'bold 18px sans-serif';
        const bw = Math.min(155, ctx.measureText(badgeText).width + 28);
        drawRoundedRect(ctx, MARGIN_L + CONTENT_W - bw - 12, y + 16, bw, 34, 17, 'rgba(255,253,247,0.20)', 'rgba(255,253,247,0.45)', 1.2);
        ctx.fillStyle = '#fef3c7';
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, MARGIN_L + CONTENT_W - bw / 2 - 12, y + 34);
      }
      cursorY += 84;
    };

    const finalizeToPdfPages = () => {
      const total = pages.length;
      return pages.map((pg, idx) => {
        const ctx = pg.ctx;
        if (!pg.isCover) {
          ctx.strokeStyle = PALETTE.rule;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(MARGIN_L, PAGE_H - 54);
          ctx.lineTo(PAGE_W - MARGIN_R, PAGE_H - 54);
          ctx.stroke();
        }
        ctx.fillStyle = PALETTE.inkMuted;
        ctx.font = 'bold 17px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('geoData GPS · Cuaderno de Campo', MARGIN_L, PAGE_H - 28);
        ctx.textAlign = 'right';
        ctx.font = 'bold 18px Georgia, serif';
        ctx.fillStyle = PALETTE.forest;
        ctx.fillText(`pág. ${idx + 1} / ${total}`, PAGE_W - MARGIN_R, PAGE_H - 28);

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

  function parseMarkdownBlocks(rawText, resolveImgSrc) {
    const clean = cleanCommentText(rawText);
    if (!clean) return { blocks: [], usedPhotos: new Set(), usedLinks: new Set() };
    const rawLines = clean.split('\n');
    const blocks = [];
    const usedPhotos = new Set();
    const usedLinks = new Set();

    const extractInlineImageOrText = (line) => {
      // Check if line contains ![alt](src) or image link [alt](https://...jpg)
      const imgRe = /!\[([^\]]*)\]\(([^)\s]+)\)/g;
      let m;
      let last = 0;
      const pieces = [];
      while ((m = imgRe.exec(line)) !== null) {
        const before = line.slice(last, m.index).trim();
        if (before) pieces.push({ type: 'text', text: before });
        const src = resolveImgSrc(m[2]);
        if (src) {
          usedPhotos.add(src);
          pieces.push({ type: 'image', src, caption: (m[1] || '').trim() });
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
        usedLinks.add(lm[2].replace(/[),.;]+$/, ''));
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
    const capH = caption ? 42 : 10;
    const ratio = Math.min((maxW - pad * 2) / img.width, (maxH - pad - capH) / img.height);
    const dw = Math.max(80, Math.round(img.width * ratio));
    const dh = Math.max(80, Math.round(img.height * ratio));
    const frameW = Math.min(maxW, Math.max(dw + pad * 2, Math.min(maxW, 300)));
    const frameH = dh + pad + capH + 8;
    const fx = x + Math.round((maxW - frameW) / 2);

    const ctx = doc.ctx;
    ctx.save();
    ctx.shadowColor = 'rgba(38, 33, 28, 0.18)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 5;
    drawRoundedRect(ctx, fx, y, frameW, frameH, 12, '#ffffff', PALETTE.cardBorder, 1.6);
    ctx.restore();

    const ix = fx + Math.round((frameW - dw) / 2);
    const iy = y + pad;
    ctx.drawImage(img, ix, iy, dw, dh);
    ctx.strokeStyle = 'rgba(130, 112, 82, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ix, iy, dw, dh);

    if (caption) {
      ctx.fillStyle = PALETTE.inkSoft;
      ctx.font = 'italic 21px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(caption.slice(0, 62), fx + frameW / 2, iy + dh + 11, frameW - 24);
    }
    return frameH;
  }

  function drawPhotoGalleryGrid(doc, imgs, x, maxW) {
    const valid = (imgs || []).filter((im) => im && im.width && im.height);
    if (!valid.length) return;
    // Large full-width mobile-first photo presentation (one big crisp photo per row!)
    const targetMaxH = 660;
    for (const im of valid) {
      const estH = Math.min(targetMaxH, Math.round(((maxW - 24) / im.width) * im.height) + 32);
      doc.ensureSpace(Math.min(estH + 18, PAGE_H - MARGIN_TOP - MARGIN_BOTTOM - 20));
      const usedH = drawPolaroidPhoto(doc, im, x, doc.y, maxW, targetMaxH, '');
      doc.y += usedH + 18;
    }
  }

  function drawLinkPills(doc, links, x, maxW) {
    const safe = (links || []).filter((l) => l && l.url && /^https?:\/\//i.test(l.url));
    if (!safe.length) return;
    const pillH = 44;
    const gap = 12;
    let cx = x;
    doc.ensureSpace(pillH + 14);
    for (const l of safe) {
      const ctx = doc.ctx;
      ctx.font = 'bold 20px sans-serif';
      const lbl = `🔗 ${String(l.label || l.url.replace(/^https?:\/\/(www\.)?/i, '')).slice(0, 34)}`;
      const pw = Math.min(maxW, Math.max(110, ctx.measureText(lbl).width + 32));
      if (cx > x && cx + pw > x + maxW) {
        doc.y += pillH + 10;
        doc.ensureSpace(pillH + 14);
        cx = x;
      }
      const c2 = doc.ctx;
      drawRoundedRect(c2, cx, doc.y, pw, pillH, 22, PALETTE.linkBg, '#84c2b2', 1.6);
      c2.fillStyle = PALETTE.link;
      c2.font = 'bold 20px sans-serif';
      c2.textAlign = 'left';
      c2.textBaseline = 'middle';
      c2.fillText(lbl, cx + 16, doc.y + pillH / 2, pw - 28);
      doc.addLinkRect(cx, doc.y, pw, pillH, l.url);
      cx += pw + gap;
    }
    doc.y += pillH + 16;
  }

  function renderMarkdownBlocks(doc, blocks, imgMap, x, maxW, opts = {}) {
    const baseSize = opts.baseSize || 26;
    const lineH = Math.round(baseSize * 1.44);

    for (const blk of blocks) {
      if (blk.type === 'hr') {
        doc.ensureSpace(26);
        const ctx = doc.ctx;
        ctx.strokeStyle = PALETTE.rule;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, doc.y + 10);
        ctx.lineTo(x + maxW, doc.y + 10);
        ctx.stroke();
        doc.y += 24;
        continue;
      }
      if (blk.type === 'heading') {
        const hSize = blk.level <= 2 ? 32 : 28;
        doc.ctx.font = `bold ${hSize}px Georgia, serif`;
        const hLines = wrapLines(doc.ctx, blk.text, maxW);
        const needH = hLines.length * (hSize + 9) + 22;
        doc.ensureSpace(needH);
        const ctx = doc.ctx;
        ctx.fillStyle = PALETTE.forest;
        ctx.font = `bold ${hSize}px Georgia, serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        doc.y += 8;
        hLines.forEach((ln) => {
          ctx.fillText(ln, x, doc.y);
          doc.y += hSize + 8;
        });
        if (blk.level <= 2) {
          ctx.strokeStyle = PALETTE.forestBorder;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(x, doc.y);
          ctx.lineTo(x + Math.min(maxW, 280), doc.y);
          ctx.stroke();
          doc.y += 10;
        } else {
          doc.y += 6;
        }
        continue;
      }
      if (blk.type === 'quote') {
        const qSize = baseSize - 1;
        const qLineH = Math.round(qSize * 1.42);
        const qLines = layoutRichParagraph(doc.ctx, blk.text, maxW - 40, qSize, 'Georgia, serif');
        const boxH = qLines.length * qLineH + 26;
        doc.ensureSpace(Math.min(boxH + 16, 280));
        const startY = doc.y;
        const ctx = doc.ctx;
        drawRoundedRect(ctx, x, startY, maxW, boxH, 12, 'rgba(254, 243, 199, 0.90)', PALETTE.ochreBorder, 1.6);
        ctx.fillStyle = PALETTE.ochre;
        ctx.fillRect(x, startY + 8, 7, boxH - 16);
        doc.y = startY + 13;
        for (const qLine of qLines) {
          if (doc.y + qLineH > PAGE_H - MARGIN_BOTTOM) {
            doc.startPage(false);
          }
          drawRichLine(doc, qLine, x + 22, doc.y, qSize, PALETTE.inkSoft);
          doc.y += qLineH;
        }
        doc.y = Math.max(doc.y + 14, startY + boxH + 14);
        continue;
      }
      if (blk.type === 'table') {
        const rows = blk.rows || [];
        if (!rows.length) continue;
        const colCount = Math.max(1, rows[0].length);
        const colW = Math.floor(maxW / colCount);
        const tFont = 22;
        const tLineH = 29;
        for (let ri = 0; ri < rows.length; ri++) {
          const row = rows[ri];
          doc.ctx.font = ri === 0 ? `bold ${tFont}px sans-serif` : `${tFont}px sans-serif`;
          const cellLines = row.map((cell) => wrapLines(doc.ctx, String(cell || '').replace(/\*\*/g, ''), colW - 16));
          const maxLn = Math.max(1, ...cellLines.map((cl) => cl.length));
          const rowH = maxLn * tLineH + 18;
          doc.ensureSpace(ri === 0 && rows.length > 1 ? rowH * 2 + 14 : rowH + 5);
          const ctx = doc.ctx;
          drawRoundedRect(
            ctx,
            x,
            doc.y,
            maxW,
            rowH,
            ri === 0 ? 9 : 5,
            ri === 0 ? PALETTE.forestLight : (ri % 2 === 1 ? 'rgba(255,253,247,0.95)' : 'rgba(244,238,224,0.95)'),
            PALETTE.cardBorder,
            1.2
          );
          ctx.fillStyle = ri === 0 ? PALETTE.forest : PALETTE.ink;
          ctx.font = ri === 0 ? `bold ${tFont}px sans-serif` : `${tFont}px sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          cellLines.forEach((cl, ci) => {
            cl.forEach((ln, li) => {
              ctx.fillText(ln, x + ci * colW + 10, doc.y + 9 + li * tLineH, colW - 16);
            });
          });
          doc.y += rowH + 4;
        }
        doc.y += 12;
        continue;
      }
      if (blk.type === 'image') {
        const img = imgMap.get(blk.src);
        if (!img) continue;
        const targetMaxH = 680;
        const estH = Math.min(targetMaxH, Math.round(((maxW - 24) / img.width) * img.height) + (blk.caption ? 62 : 34));
        doc.ensureSpace(Math.min(estH + 18, PAGE_H - MARGIN_TOP - MARGIN_BOTTOM - 20));
        const usedH = drawPolaroidPhoto(doc, img, x, doc.y, maxW, targetMaxH, blk.caption || '');
        doc.y += usedH + 18;
        continue;
      }
      if (blk.type === 'bullet' || blk.type === 'ordered') {
        const indent = 34;
        const pLines = layoutRichParagraph(doc.ctx, blk.text, maxW - indent, baseSize, 'sans-serif');
        for (let li = 0; li < pLines.length; li++) {
          doc.ensureSpace(lineH + 4);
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
        doc.y += 8;
        continue;
      }
      // Standard paragraph
      const pLines = layoutRichParagraph(doc.ctx, blk.text, maxW, baseSize, 'sans-serif');
      for (const pLine of pLines) {
        doc.ensureSpace(lineH + 4);
        drawRichLine(doc, pLine, x, doc.y, baseSize, PALETTE.ink);
        doc.y += lineH;
      }
      doc.y += 12;
    }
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
    const push = (src) => {
      let raw = '';
      if (typeof src === 'string') raw = src;
      else if (src && typeof src === 'object') raw = src.dataUrl || src.src || src.url || src.img || '';
      const s = typeof raw === 'string' ? raw.trim() : '';
      if (!s || seen.has(s)) return;
      seen.add(s);
      out.push(s);
    };
    if (obj) {
      if (obj.photo) push(obj.photo);
      if (Array.isArray(obj.photos)) obj.photos.forEach(push);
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
     MAIN EXPORT 1: Mobile "Cuaderno de Campo" Route Report PDF
     ======================================================================== */
  async function generateRoutePdfBlob(route, options = {}) {
    if (!route) throw new Error('No hay ruta activa para generar el PDF.');
    const analyzed = route.analyzed || (global.GPXEngine && global.GPXEngine.analyzeTrack(route.track, route.activity));
    const s = (analyzed && analyzed.stats) || {};
    const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};
    const pois = Array.isArray(route.pois) ? route.pois : [];
    const comments = Array.isArray(route.comments) ? route.comments : [];
    const dirPoints = Array.isArray(options.dirPoints) ? options.dirPoints : (Array.isArray(route.dirPoints) ? route.dirPoints : []);
    const health = options.health || route.health || null;
    const routeMapThumb = options.routeMapThumb || route.mapThumb || options.thumbImg || route.thumbImg || '';

    // 1. Parse comments & gather ALL image sources (comment photos, inline Markdown images, POI photos, POI comment photos)
    const imgSrcSet = new Set();
    const parsedComments = comments.map((c) => {
      const cPhotos = collectUniquePhotos(c);
      cPhotos.forEach((src) => imgSrcSet.add(src));
      const resolveImgSrc = (rawSrc) => {
        const rs = String(rawSrc || '').trim();
        if (/^photo:(\d+)$/i.test(rs)) {
          const idx = Number(rs.slice(6)) - 1;
          return idx >= 0 && idx < cPhotos.length ? cPhotos[idx] : '';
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

    const poiPhotoLists = pois.map((p) => {
      const list = collectUniquePhotos(p);
      list.forEach((src) => imgSrcSet.add(src));
      if (p && Array.isArray(p.comments)) {
        p.comments.forEach((pc) => {
          collectUniquePhotos(pc).forEach((src) => imgSrcSet.add(src));
        });
      }
      return list;
    });

    // Preload all unique images safely (CORS-checked) in parallel
    const imgMap = new Map();
    const uniqueSrcs = Array.from(imgSrcSet);
    await Promise.all(
      uniqueSrcs.map(async (src) => {
        const loaded = await loadCorsSafeImage(src, 900, 840, 0.86);
        if (loaded) imgMap.set(src, loaded);
      })
    );

    const doc = createNotebookDocument(route.name || 'Ruta geoData');
    const actInfo = activityBadgeInfo(route.activity);
    const hasDescOrTips = Boolean((route.description && route.description.trim()) || (route.tips && route.tips.trim()));

    // Compute dynamic Roman numerals for the Table of Contents & sections
    const tocItems = [];
    const romanList = ['I', 'II', 'III', 'IV', 'V'];
    let secCursor = 0;
    const secNums = {};
    secNums.profile = romanList[secCursor++];
    tocItems.push(`${secNums.profile}. Perfil altitudinal y ficha técnica`);
    if (hasDescOrTips) {
      secNums.desc = romanList[secCursor++];
      tocItems.push(`${secNums.desc}. Descripción y consejos de campo`);
    }
    if (comments.length > 0) {
      secNums.comments = romanList[secCursor++];
      tocItems.push(`${secNums.comments}. Comentarios y multimedia (${comments.length})`);
    }
    if (pois.length > 0) {
      secNums.pois = romanList[secCursor++];
      tocItems.push(`${secNums.pois}. Puntos de interés y fotos (${pois.length})`);
    }
    if (dirPoints.length > 0) {
      secNums.turns = romanList[secCursor++];
      tocItems.push(`${secNums.turns}. Hoja de giros (${dirPoints.length})`);
    }

    /* ======================================================================
       PORTADA (Cover Page — Page 1, dedicated mobile full-screen cover)
       ====================================================================== */
    doc.startPage(true);
    const cctx = doc.ctx;

    // Outer stitched cover border + brass-ochre corner ornaments
    drawRoundedRect(cctx, MARGIN_L - 10, 26, CONTENT_W + 20, PAGE_H - 80, 20, null, PALETTE.forest, 2.8);
    drawRoundedRect(cctx, MARGIN_L - 3, 33, CONTENT_W + 6, PAGE_H - 94, 16, null, PALETTE.spineStitch, 1.4);
    drawCoverCornerOrnaments(cctx, MARGIN_L - 3, 33, CONTENT_W + 6, PAGE_H - 94, PALETTE.spineStitch);

    let cy = 50;
    // Top leather header banner
    drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, 66, 12, PALETTE.forest, null);
    cctx.fillStyle = '#fef3c7';
    cctx.font = 'bold 20px sans-serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'middle';
    cctx.fillText('🧭 CUADERNO DE CAMPO · GEODATA', MARGIN_L + 24, cy + 33);
    const dateStamp = route.recordedAt
      ? new Date(route.recordedAt).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })
      : new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
    cctx.textAlign = 'right';
    cctx.font = 'bold 17px sans-serif';
    cctx.fillStyle = '#d1fae5';
    cctx.fillText(dateStamp.toUpperCase(), MARGIN_L + CONTENT_W - 22, cy + 33);
    cy += 84;

    // Editorial Route Title (large & crisp on mobile)
    cctx.fillStyle = PALETTE.ink;
    cctx.font = 'bold 48px Georgia, serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'top';
    const titleLines = wrapLines(cctx, route.name || 'Ruta geoData', CONTENT_W - 24).slice(0, 3);
    for (const tl of titleLines) {
      cctx.fillText(tl, MARGIN_L + 12, cy);
      cy += 56;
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
    cctx.font = 'bold 20px sans-serif';
    for (const pill of pills) {
      const pw = Math.min(290, cctx.measureText(pill.txt).width + 30);
      if (px + pw > MARGIN_L + CONTENT_W - 12) {
        cy += 46;
        px = MARGIN_L + 12;
      }
      drawRoundedRect(cctx, px, cy, pw, 40, 20, pill.bg, pill.border, 1.5);
      cctx.fillStyle = pill.fg;
      cctx.textAlign = 'left';
      cctx.textBaseline = 'middle';
      cctx.fillText(pill.txt, px + 15, cy + 20);
      px += pw + 10;
    }
    cy += 52;

    const placeStr = route.placeLabel || route.zone || '';
    if (placeStr) {
      cctx.fillStyle = PALETTE.inkSoft;
      cctx.font = 'italic 23px Georgia, serif';
      cctx.textAlign = 'left';
      cctx.textBaseline = 'top';
      cctx.fillText(`📍 ${placeStr}`, MARGIN_L + 14, cy, CONTENT_W - 28);
      cy += 38;
    }

    // Large Full-Width Aligned Topographic Map on Cover
    const coverMapH = Math.max(410, Math.min(540, PAGE_H - cy - 525));
    await renderAlignedMapCard(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, coverMapH, route, analyzed, null, pois, {
      mapLayer: options.mapLayer || 'osm',
      dirPoints
    });
    cy += coverMapH + 20;

    // 4 Key Cover KPI Tiles (2x2 large legible mobile tiles)
    const coverKpis = [
      ['DISTANCIA', `${(s.distanceKm || 0).toFixed(2)} km`, PALETTE.forest],
      ['DESNIVEL', `+${Math.round(s.ascentM || 0)} / -${Math.round(s.descentM || 0)} m`, PALETTE.ochre],
      ['TIEMPO · VEL.', `${formatDurationMin(s.durationMin || 0)} · ${s.avgSpeedKmh || 0} km/h`, PALETTE.ink],
      ['COTAS MÍN / MÁX', `${Math.round(s.minEle || 0)} m – ${Math.round(s.maxEle || 0)} m`, PALETTE.ink]
    ];
    const kpiGap = 14;
    const kpiW = (CONTENT_W - 16 - kpiGap) / 2;
    const kpiH = 96;
    coverKpis.forEach(([lbl, val, accent], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = MARGIN_L + 8 + col * (kpiW + kpiGap);
      const by = cy + row * (kpiH + 12);
      drawRoundedRect(cctx, bx, by, kpiW, kpiH, 12, 'rgba(255, 253, 247, 0.93)', PALETTE.cardBorder, 1.6);
      cctx.fillStyle = accent;
      cctx.fillRect(bx, by + 12, 6, kpiH - 24);
      cctx.fillStyle = PALETTE.inkMuted;
      cctx.font = 'bold 17px sans-serif';
      cctx.textAlign = 'left';
      cctx.textBaseline = 'top';
      cctx.fillText(lbl, bx + 20, by + 14);
      cctx.fillStyle = PALETTE.ink;
      cctx.font = 'bold 30px sans-serif';
      cctx.fillText(val, bx + 20, by + 44, kpiW - 28);
    });
    cy += kpiH * 2 + 26;

    // Cover Table of Contents ("Apartados del cuaderno")
    const tocBoxH = Math.max(130, Math.min(250, PAGE_H - cy - 72));
    drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, tocBoxH, 12, 'rgba(242, 234, 215, 0.88)', PALETTE.cardBorder, 1.5);
    cctx.fillStyle = PALETTE.forest;
    cctx.font = 'bold 19px sans-serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'top';
    cctx.fillText('ÍNDICE DEL CUADERNO', MARGIN_L + 26, cy + 14);
    cctx.fillStyle = PALETTE.inkSoft;
    cctx.font = '22px Georgia, serif';
    const tocRowH = tocItems.length > 4 ? 33 : 38;
    tocItems.forEach((item, idx) => {
      const ty = cy + 48 + idx * tocRowH;
      if (ty + 24 < cy + tocBoxH) {
        cctx.fillText(item, MARGIN_L + 26, ty, CONTENT_W - 52);
      }
    });

    /* ======================================================================
       APARTADO I: Perfil Altitudinal y Ficha Técnica (Page 2+)
       ====================================================================== */
    doc.startPage(false);
    doc.drawSectionBanner(secNums.profile, 'Perfil y Ficha Técnica');

    doc.ensureSpace(325);
    drawElevationChart(doc.ctx, MARGIN_L, doc.y, CONTENT_W, 305, analyzed);
    doc.y += 326;

    // Technical summary card (large readable rows for mobile)
    const techRows = [];
    const pts = (analyzed && analyzed.points) || (route && route.track) || [];
    if (pts.length >= 2) {
      const p0 = pts[0];
      const p1 = pts[pts.length - 1];
      techRows.push(['Inicio (S)', `${Number(p0.lat).toFixed(5)}, ${Number(p0.lon).toFixed(5)}`]);
      techRows.push(['Meta (M)', `${Number(p1.lat).toFixed(5)}, ${Number(p1.lon).toFixed(5)}`]);
    }
    techRows.push(['Elementos', `${pois.length} punto(s) de interés · ${comments.length} comentario(s)${dirPoints.length ? ` · ${dirPoints.length} giro(s)` : ''}`]);
    if (s.maxSlopePct || s.avgSlopePct) {
      techRows.push(['Pendiente', `Máx. ${Math.round(s.maxSlopePct || 0)}% · Media ${Number(s.avgSlopePct || 0).toFixed(1)}%`]);
    }
    if (health && (health.avgHr || health.maxHr || health.calories || health.steps)) {
      const hParts = [];
      if (health.avgHr) hParts.push(`FC media ${Math.round(health.avgHr)} lpm`);
      if (health.maxHr) hParts.push(`Máx ${Math.round(health.maxHr)} lpm`);
      if (health.calories) hParts.push(`${Math.round(health.calories)} kcal`);
      if (health.steps) hParts.push(`${Math.round(health.steps)} pasos`);
      techRows.push(['Salud / Esfuerzo', hParts.join(' · ')]);
    }

    const techRowH = 54;
    const techBoxH = techRows.length * techRowH + 24;
    doc.ensureSpace(techBoxH + 18);
    drawRoundedRect(doc.ctx, MARGIN_L, doc.y, CONTENT_W, techBoxH, 12, 'rgba(255, 253, 247, 0.94)', PALETTE.cardBorder, 1.6);
    const tCtx = doc.ctx;
    techRows.forEach(([k, v], i) => {
      const ry = doc.y + 14 + i * techRowH;
      if (i > 0) {
        tCtx.strokeStyle = '#ece3d0';
        tCtx.lineWidth = 1.2;
        tCtx.beginPath();
        tCtx.moveTo(MARGIN_L + 16, ry - 6);
        tCtx.lineTo(MARGIN_L + CONTENT_W - 16, ry - 6);
        tCtx.stroke();
      }
      tCtx.fillStyle = PALETTE.inkMuted;
      tCtx.font = 'bold 20px sans-serif';
      tCtx.textAlign = 'left';
      tCtx.textBaseline = 'top';
      tCtx.fillText(k, MARGIN_L + 18, ry + 6);
      tCtx.fillStyle = PALETTE.ink;
      tCtx.font = '22px sans-serif';
      tCtx.fillText(v, MARGIN_L + 215, ry + 5, CONTENT_W - 232);
    });
    doc.y += techBoxH + 28;

    /* ======================================================================
       APARTADO II: Descripción y Consejos de Campo
       ====================================================================== */
    if (hasDescOrTips) {
      doc.drawSectionBanner(secNums.desc, 'Descripción y Notas');
      if (route.description && route.description.trim()) {
        const descParsed = parseMarkdownBlocks(route.description, () => '');
        renderMarkdownBlocks(doc, descParsed.blocks, imgMap, MARGIN_L + 4, CONTENT_W - 8, { baseSize: 26 });
        doc.y += 10;
      }
      if (route.tips && route.tips.trim()) {
        const tipSize = 25;
        const tipLineH = 36;
        const tipLines = layoutRichParagraph(doc.ctx, route.tips, CONTENT_W - 44, tipSize, 'sans-serif');
        const tipH = tipLines.length * tipLineH + 62;
        doc.ensureSpace(Math.min(tipH + 18, 280));
        const sy = doc.y;
        drawRoundedRect(doc.ctx, MARGIN_L, sy, CONTENT_W, tipH, 12, 'rgba(254, 243, 199, 0.92)', PALETTE.ochreBorder, 1.8);
        doc.ctx.fillStyle = PALETTE.ochre;
        doc.ctx.font = 'bold 21px sans-serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText('💡 CONSEJO DE CAMPO', MARGIN_L + 20, sy + 14);
        doc.y = sy + 50;
        for (const tl of tipLines) {
          if (doc.y + tipLineH > PAGE_H - MARGIN_BOTTOM) doc.startPage(false);
          drawRichLine(doc, tl, MARGIN_L + 20, doc.y, tipSize, PALETTE.ink);
          doc.y += tipLineH;
        }
        doc.y = Math.max(doc.y + 18, sy + tipH + 20);
      }
    }

    /* ======================================================================
       APARTADO III: Comentarios, Análisis y Multimedia
       ====================================================================== */
    if (parsedComments.length > 0) {
      doc.drawSectionBanner(secNums.comments, 'Comentarios y Multimedia', `${parsedComments.length} nota${parsedComments.length === 1 ? '' : 's'}`);

      for (let ci = 0; ci < parsedComments.length; ci++) {
        const { comment: c, blocks, extraPhotos, extraLinks } = parsedComments[ci];
        doc.ensureSpace(125);

        // Comment notebook entry header bar
        const isAi = Boolean(c && c.isAiComment);
        const headBg = isAi ? 'rgba(227, 241, 236, 0.94)' : 'rgba(242, 234, 215, 0.92)';
        const headBorder = isAi ? PALETTE.forestBorder : PALETTE.cardBorder;
        const headAccent = isAi ? PALETTE.forest : PALETTE.ochre;
        const hy = doc.y;
        drawRoundedRect(doc.ctx, MARGIN_L, hy, CONTENT_W, 62, 12, headBg, headBorder, 1.6);
        doc.ctx.fillStyle = headAccent;
        doc.ctx.fillRect(MARGIN_L, hy + 8, 7, 46);

        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 24px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'middle';
        const authorTxt = `${isAi ? '🤖 ' : '✍️ '}${c.author || 'Usuario'}`;
        doc.ctx.fillText(authorTxt, MARGIN_L + 20, hy + 31, CONTENT_W - 270);

        const rightMeta = [c.tag ? `[${c.tag}]` : '', c.date || ''].filter(Boolean).join(' · ');
        if (rightMeta) {
          doc.ctx.fillStyle = PALETTE.inkMuted;
          doc.ctx.font = 'bold 18px sans-serif';
          doc.ctx.textAlign = 'right';
          doc.ctx.fillText(rightMeta, MARGIN_L + CONTENT_W - 16, hy + 31, 260);
        }
        doc.y = hy + 76;

        // Render rich Markdown body (large mobile text + full-width inline photos & clickable links!)
        if (blocks.length > 0) {
          renderMarkdownBlocks(doc, blocks, imgMap, MARGIN_L + 4, CONTENT_W - 8, { baseSize: 26 });
        }

        // Render ALL remaining attached photos (c.photo + c.photos[]) full-width
        const loadedExtra = extraPhotos.map((src) => imgMap.get(src)).filter(Boolean);
        if (loadedExtra.length > 0) {
          drawPhotoGalleryGrid(doc, loadedExtra, MARGIN_L + 4, CONTENT_W - 8);
        }

        // Render attached links as clickable pills
        if (extraLinks.length > 0) {
          drawLinkPills(doc, extraLinks, MARGIN_L + 4, CONTENT_W - 8);
        }

        // Render EXIF strip if present on comment
        if (c && c.exif) {
          const exLine = typeof c.exif === 'string'
            ? c.exif.trim()
            : (global.PhotoExifEngine && typeof global.PhotoExifEngine.formatExifLine === 'function'
                ? global.PhotoExifEngine.formatExifLine(c.exif)
                : '');
          if (exLine) {
            doc.ensureSpace(38);
            doc.ctx.fillStyle = PALETTE.inkMuted;
            doc.ctx.font = '19px monospace';
            doc.ctx.textAlign = 'left';
            doc.ctx.textBaseline = 'top';
            doc.ctx.fillText(`📷 ${exLine}`, MARGIN_L + 6, doc.y, CONTENT_W - 12);
            doc.y += 34;
          }
        }

        // Subtle separator between comments
        doc.y += 10;
        if (ci < parsedComments.length - 1) {
          doc.ensureSpace(24);
          doc.ctx.strokeStyle = PALETTE.rule;
          doc.ctx.lineWidth = 1.4;
          doc.ctx.setLineDash([6, 6]);
          doc.ctx.beginPath();
          doc.ctx.moveTo(MARGIN_L + 20, doc.y);
          doc.ctx.lineTo(MARGIN_L + CONTENT_W - 20, doc.y);
          doc.ctx.stroke();
          doc.ctx.setLineDash([]);
          doc.y += 22;
        }
      }
      doc.y += 14;
    }

    /* ======================================================================
       APARTADO IV: Puntos de Interés y Fotografías
       ====================================================================== */
    if (pois.length > 0) {
      doc.drawSectionBanner(secNums.pois, 'Puntos de Interés', `${pois.length} punto${pois.length === 1 ? '' : 's'}`);

      for (let idx = 0; idx < pois.length; idx++) {
        const poi = pois[idx];
        const cat = cats[poi.category] || { label: 'Punto', icon: '📍', color: PALETTE.forest };
        const loadedPoiImgs = (poiPhotoLists[idx] || []).map((src) => imgMap.get(src)).filter(Boolean);

        doc.ensureSpace(145);
        const hy = doc.y;
        // POI header card (large mobile-friendly card)
        drawRoundedRect(doc.ctx, MARGIN_L, hy, CONTENT_W, 88, 13, 'rgba(255, 253, 247, 0.95)', PALETTE.cardBorder, 1.8);
        // Numbered color circle
        doc.ctx.beginPath();
        doc.ctx.arc(MARGIN_L + 34, hy + 44, 22, 0, Math.PI * 2);
        doc.ctx.fillStyle = cat.color || PALETTE.forest;
        doc.ctx.fill();
        doc.ctx.fillStyle = '#ffffff';
        doc.ctx.font = 'bold 22px sans-serif';
        doc.ctx.textAlign = 'center';
        doc.ctx.textBaseline = 'middle';
        doc.ctx.fillText(String(idx + 1), MARGIN_L + 34, hy + 45);

        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 28px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText(String(poi.name || `Punto ${idx + 1}`), MARGIN_L + 68, hy + 13, CONTENT_W - 84);

        const coordsTxt = Number.isFinite(Number(poi.lat)) && Number.isFinite(Number(poi.lon))
          ? `${Number(poi.lat).toFixed(5)}, ${Number(poi.lon).toFixed(5)}`
          : '';
        doc.ctx.fillStyle = PALETTE.inkMuted;
        doc.ctx.font = 'bold 19px sans-serif';
        doc.ctx.fillText(`${cat.icon || '📍'} ${cat.label || 'POI'}${coordsTxt ? ` · ${coordsTxt}` : ''}`, MARGIN_L + 68, hy + 52, CONTENT_W - 84);
        doc.y = hy + 102;

        // POI photo(s) HUGE full-width for effortless mobile viewing
        if (loadedPoiImgs.length > 0) {
          drawPhotoGalleryGrid(doc, loadedPoiImgs, MARGIN_L + 2, CONTENT_W - 4);
        }

        // POI description (large rich Markdown + links)
        const poiDescClean = stripPlainUrls(poi.description || poi.desc || '');
        if (poiDescClean) {
          const pParsed = parseMarkdownBlocks(poiDescClean, () => '');
          renderMarkdownBlocks(doc, pParsed.blocks, imgMap, MARGIN_L + 6, CONTENT_W - 12, { baseSize: 26 });
        }

        // POI links if present (object or array)
        const poiLinkList = [];
        if (Array.isArray(poi.links)) {
          poi.links.forEach((l) => { if (l && l.url) poiLinkList.push(l); });
        } else if (poi.links && typeof poi.links === 'object') {
          Object.entries(poi.links).forEach(([k, u]) => {
            if (typeof u === 'string' && /^https?:\/\//i.test(u)) poiLinkList.push({ label: k, url: u });
          });
        }
        if (poiLinkList.length > 0) {
          drawLinkPills(doc, poiLinkList, MARGIN_L + 6, CONTENT_W - 12);
        }

        // POI EXIF line
        if (poi.exif) {
          const ex = typeof poi.exif === 'string'
            ? poi.exif.trim()
            : (global.PhotoExifEngine && typeof global.PhotoExifEngine.formatExifLine === 'function'
                ? global.PhotoExifEngine.formatExifLine(poi.exif)
                : '');
          if (ex) {
            doc.ensureSpace(38);
            doc.ctx.fillStyle = PALETTE.inkMuted;
            doc.ctx.font = '19px monospace';
            doc.ctx.textAlign = 'left';
            doc.ctx.textBaseline = 'top';
            doc.ctx.fillText(`📷 ${ex}`, MARGIN_L + 6, doc.y, CONTENT_W - 12);
            doc.y += 34;
          }
        }

        // POI comments (with large text & full-width photos)
        if (Array.isArray(poi.comments) && poi.comments.length > 0) {
          for (const pc of poi.comments.slice(0, 6)) {
            if (!pc) continue;
            const pcTxt = `${pc.author || 'Usuario'}${pc.date ? ` (${pc.date})` : ''}: ${pc.text || ''}`;
            const pcLines = layoutRichParagraph(doc.ctx, pcTxt, CONTENT_W - 44, 24, 'sans-serif');
            for (let li = 0; li < pcLines.length; li++) {
              doc.ensureSpace(36);
              if (li === 0) {
                doc.ctx.fillStyle = PALETTE.ochre;
                doc.ctx.font = 'bold 24px sans-serif';
                doc.ctx.textAlign = 'left';
                doc.ctx.textBaseline = 'top';
                doc.ctx.fillText('•', MARGIN_L + 12, doc.y);
              }
              drawRichLine(doc, pcLines[li], MARGIN_L + 32, doc.y, 24, PALETTE.inkSoft);
              doc.y += 34;
            }
            const pcImgs = collectUniquePhotos(pc).map((src) => imgMap.get(src)).filter(Boolean);
            if (pcImgs.length > 0) {
              doc.y += 8;
              drawPhotoGalleryGrid(doc, pcImgs, MARGIN_L + 4, CONTENT_W - 8);
            }
            doc.y += 6;
          }
        }

        doc.y += 20;
      }
    }

    /* ======================================================================
       APARTADO V: Hoja de Giros e Indicaciones
       ====================================================================== */
    if (dirPoints.length > 0) {
      doc.drawSectionBanner(secNums.turns, 'Hoja de Giros', `${dirPoints.length} giro${dirPoints.length === 1 ? '' : 's'}`);

      dirPoints.forEach((dp, i) => {
        const info = dirTypeArrowLabel(dp.dirType);
        const primaryTxt = String(dp.comment || dp.name || info.label).trim();
        const extraDesc = dp.desc && dp.desc.trim() && dp.desc.trim() !== primaryTxt ? ` — ${dp.desc.trim()}` : '';
        const commentTxt = `${primaryTxt}${extraDesc}`;
        doc.ctx.font = 'bold 24px sans-serif';
        const cLines = wrapLines(doc.ctx, commentTxt, CONTENT_W - 110);
        const cardH = Math.max(82, cLines.length * 32 + 46);
        doc.ensureSpace(cardH + 14);

        const cy2 = doc.y;
        drawRoundedRect(doc.ctx, MARGIN_L, cy2, CONTENT_W, cardH, 12, 'rgba(255, 253, 247, 0.95)', PALETTE.ochreBorder, 1.6);
        // Arrow badge
        drawRoundedRect(doc.ctx, MARGIN_L + 14, cy2 + 14, 54, 54, 11, info.color, null);
        doc.ctx.fillStyle = '#ffffff';
        doc.ctx.font = 'bold 30px sans-serif';
        doc.ctx.textAlign = 'center';
        doc.ctx.textBaseline = 'middle';
        doc.ctx.fillText(info.arrow, MARGIN_L + 41, cy2 + 42);

        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 24px sans-serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        cLines.forEach((ln, li) => {
          doc.ctx.fillText(`${li === 0 ? `${i + 1}. ` : ''}${ln}`, MARGIN_L + 82, cy2 + 14 + li * 32);
        });

        doc.ctx.fillStyle = PALETTE.inkMuted;
        doc.ctx.font = '18px monospace';
        doc.ctx.fillText(
          `${info.label} · ${Number(dp.lat).toFixed(5)}, ${Number(dp.lon).toFixed(5)}`,
          MARGIN_L + 82,
          cy2 + cardH - 28
        );
        doc.y += cardH + 12;
      });
    }

    const pdfPages = doc.finalizeToPdfPages();
    const pdfBlob = packJpegPagesIntoPdf(pdfPages);
    const slug = String(route.name || 'ruta-geodata')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return {
      blob: pdfBlob,
      filename: `${slug || 'ruta-geodata'}.pdf`,
      pageCount: pdfPages.length
    };
  }

  /* ========================================================================
     MAIN EXPORT 2: Mobile "Cuaderno de Campo" Journal / Chronology PDF
     ======================================================================== */
  async function generateJournalPdfBlob(journalData = {}, options = {}) {
    const title = String(journalData.title || 'Diario geoData').trim();
    const subtitle = String(journalData.subtitle || 'CUADERNO DE CAMPO · DIARIO').trim();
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
        const loaded = await loadCorsSafeImage(src, 900, 840, 0.86);
        if (loaded) imgMap.set(src, loaded);
      })
    );

    const doc = createNotebookDocument(title);

    // Portada de Diario
    doc.startPage(true);
    const cctx = doc.ctx;
    drawRoundedRect(cctx, MARGIN_L - 10, 26, CONTENT_W + 20, PAGE_H - 80, 20, null, PALETTE.forest, 2.8);
    drawRoundedRect(cctx, MARGIN_L - 3, 33, CONTENT_W + 6, PAGE_H - 94, 16, null, PALETTE.spineStitch, 1.4);
    drawCoverCornerOrnaments(cctx, MARGIN_L - 3, 33, CONTENT_W + 6, PAGE_H - 94, PALETTE.spineStitch);

    let cy = 50;
    drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, 66, 12, PALETTE.forest, null);
    cctx.fillStyle = '#fef3c7';
    cctx.font = 'bold 20px sans-serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'middle';
    cctx.fillText(`🧭 ${subtitle.toUpperCase().slice(0, 44)}`, MARGIN_L + 24, cy + 33);
    cy += 84;

    cctx.fillStyle = PALETTE.ink;
    cctx.font = 'bold 46px Georgia, serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'top';
    const tLines = wrapLines(cctx, title, CONTENT_W - 24).slice(0, 3);
    for (const tl of tLines) {
      cctx.fillText(tl, MARGIN_L + 12, cy);
      cy += 54;
    }
    if (summaryLine) {
      cy += 6;
      cctx.fillStyle = PALETTE.inkSoft;
      cctx.font = 'bold 23px sans-serif';
      cctx.fillText(summaryLine, MARGIN_L + 12, cy, CONTENT_W - 24);
      cy += 42;
    }

    const mapH = Math.max(450, Math.min(600, PAGE_H - cy - 290));
    await renderAlignedMapCard(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, mapH, { track, name: title, dirPoints: journalData.dirPoints || [] }, analyzed, null, pois, {
      mapLayer: options.mapLayer || journalData.mapLayer || 'osm',
      dirPoints: journalData.dirPoints || []
    });
    cy += mapH + 24;

    if (description) {
      cctx.font = '24px Georgia, serif';
      const dLines = wrapLines(cctx, description, CONTENT_W - 44).slice(0, 5);
      const boxH = Math.max(96, dLines.length * 34 + 34);
      drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, boxH, 12, 'rgba(255, 253, 247, 0.94)', PALETTE.cardBorder, 1.6);
      cctx.fillStyle = PALETTE.inkSoft;
      cctx.font = '24px Georgia, serif';
      dLines.forEach((ln, li) => cctx.fillText(ln, MARGIN_L + 24, cy + 18 + li * 34));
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
        doc.ensureSpace(74);
        drawRoundedRect(doc.ctx, MARGIN_L, doc.y, CONTENT_W, 64, 11, 'rgba(255, 253, 247, 0.95)', PALETTE.cardBorder, 1.5);
        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 22px sans-serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'middle';
        doc.ctx.fillText(line, MARGIN_L + 16, doc.y + 32, CONTENT_W - 32);
        doc.y += 74;
      });
      doc.y += 12;
    }

    if (stays.length > 0) {
      doc.drawSectionBanner(romans[secIdx++], 'Estancias y Paradas', `${stays.length}`);
      stays.forEach((st, idx) => {
        const titleTxt = `${idx + 1}. ⏸ ${st.label || 'Estancia'}`;
        const subTxt = `${fmtHm(st.startMs)} – ${fmtHm(st.endMs)} (${st.durMin || 0} min)${Number.isFinite(st.lat) ? ` · ${st.lat.toFixed(5)}, ${st.lon.toFixed(5)}` : ''}`;
        doc.ensureSpace(92);
        drawRoundedRect(doc.ctx, MARGIN_L, doc.y, CONTENT_W, 82, 11, 'rgba(254, 243, 199, 0.92)', PALETTE.ochreBorder, 1.5);
        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 24px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText(titleTxt, MARGIN_L + 16, doc.y + 13, CONTENT_W - 32);
        doc.ctx.fillStyle = PALETTE.ochre;
        doc.ctx.font = 'bold 19px sans-serif';
        doc.ctx.fillText(subTxt, MARGIN_L + 16, doc.y + 48, CONTENT_W - 32);
        doc.y += 92;
      });
      doc.y += 12;
    }

    if (pois.length > 0) {
      doc.drawSectionBanner(romans[secIdx++], 'Lugares y Fotografías', `${pois.length}`);
      pois.forEach((poi, idx) => {
        const cat = cats[poi.category] || { label: 'Lugar', icon: '📍', color: PALETTE.forest };
        const loadedImgs = (poiPhotoLists[idx] || []).map((src) => imgMap.get(src)).filter(Boolean);
        doc.ensureSpace(125);
        const hy = doc.y;
        drawRoundedRect(doc.ctx, MARGIN_L, hy, CONTENT_W, 84, 12, 'rgba(255, 253, 247, 0.95)', PALETTE.cardBorder, 1.6);
        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 27px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText(`${idx + 1}. ${cat.icon || '📍'} ${poi.name || `Lugar ${idx + 1}`}`, MARGIN_L + 18, hy + 13, CONTENT_W - 36);
        const coordsTxt = Number.isFinite(Number(poi.lat)) && Number.isFinite(Number(poi.lon)) ? `${Number(poi.lat).toFixed(5)}, ${Number(poi.lon).toFixed(5)}` : '';
        doc.ctx.fillStyle = PALETTE.inkMuted;
        doc.ctx.font = 'bold 19px sans-serif';
        doc.ctx.fillText(`${cat.label || ''}${coordsTxt ? ` · ${coordsTxt}` : ''}`, MARGIN_L + 18, hy + 50, CONTENT_W - 36);
        doc.y = hy + 98;

        if (loadedImgs.length > 0) {
          drawPhotoGalleryGrid(doc, loadedImgs, MARGIN_L + 2, CONTENT_W - 4);
        }
        const descClean = stripPlainUrls(poi.description || poi.desc || '');
        if (descClean) {
          const pParsed = parseMarkdownBlocks(descClean, () => '');
          renderMarkdownBlocks(doc, pParsed.blocks, imgMap, MARGIN_L + 6, CONTENT_W - 12, { baseSize: 26 });
        }
        doc.y += 18;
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

  global.RoutePdfEngine = {
    generateRoutePdfBlob,
    generateJournalPdfBlob
  };
})(window);
