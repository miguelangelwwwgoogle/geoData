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

  async function loadCorsSafeImage(src, maxW = 820, maxH = 680, quality = 0.82) {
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
    drawRoundedRect(ctx, x, y, w, h, 14, PALETTE.cardBg, PALETTE.cardBorder, 1.8);
    const pts = (analyzed && analyzed.points) || [];
    if (pts.length < 2) return;
    const minE = Math.floor(analyzed.stats.minEle || 0);
    const maxE = Math.ceil(Math.max(minE + 10, analyzed.stats.maxEle || 100));
    const totalKm = Math.max(0.1, analyzed.stats.distanceKm || 1);
    const padL = 72, padR = 24, padT = 44, padB = 42;
    const gw = w - padL - padR;
    const gh = h - padT - padB;

    ctx.fillStyle = PALETTE.forest;
    ctx.font = 'bold 20px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('Perfil de altitud (m)', x + 18, y + 12);

    ctx.strokeStyle = '#e5dcc8';
    ctx.lineWidth = 1.2;
    ctx.font = '15px sans-serif';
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
      ctx.fillText(`${val} m`, x + padL - 8, gy);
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
    ctx.lineWidth = 3.5;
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
    ctx.font = '15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    [0, 0.25, 0.5, 0.75, 1].forEach((r) => {
      const px = x + padL + gw * r;
      ctx.fillText(`${(totalKm * r).toFixed(1)} km`, px, y + padT + gh + 10);
    });
  }

  /* ========================================================================
     Field Notebook Canvas Document Builder (9:16 mobile + clickable PDF links)
     ======================================================================== */
  function drawNotebookPaper(ctx, isCover, headerTitle) {
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Subtle field-notebook dot grid
    ctx.fillStyle = PALETTE.paperDot;
    const dotStep = 34;
    for (let gx = SPINE_W + 24; gx < PAGE_W - 16; gx += dotStep) {
      for (let gy = 30; gy < PAGE_H - 36; gy += dotStep) {
        ctx.fillRect(gx, gy, 2, 2);
      }
    }

    // Left leather-green binding spine + ochre stitch line
    ctx.fillStyle = PALETTE.spine;
    ctx.fillRect(0, 0, SPINE_W, PAGE_H);
    ctx.strokeStyle = PALETTE.spineStitch;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(SPINE_W + 5, 14);
    ctx.lineTo(SPINE_W + 5, PAGE_H - 14);
    ctx.stroke();
    ctx.setLineDash([]);

    if (!isCover) {
      // Interior running notebook header
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('CUADERNO DE CAMPO', MARGIN_L, 22);
      ctx.textAlign = 'right';
      ctx.font = 'italic 15px Georgia, serif';
      ctx.fillText(String(headerTitle || 'Ruta').slice(0, 42), PAGE_W - MARGIN_R, 21);
      ctx.strokeStyle = PALETTE.forest;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(MARGIN_L, 45);
      ctx.lineTo(PAGE_W - MARGIN_R, 45);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.spineStitch;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN_L, 49);
      ctx.lineTo(PAGE_W - MARGIN_R, 49);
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
      drawNotebookPaper(ctx, isCover, docTitle);
      cur = { canvas, ctx, links: [], isCover };
      pages.push(cur);
      cursorY = isCover ? 34 : MARGIN_TOP + 6;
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
      ensureSpace(92);
      const ctx = cur.ctx;
      const y = cursorY;
      // Warm forest ribbon tab
      drawRoundedRect(ctx, MARGIN_L, y, CONTENT_W, 56, 12, PALETTE.forest, null);
      // Ochre numeral pill on left
      drawRoundedRect(ctx, MARGIN_L + 10, y + 10, 52, 36, 8, PALETTE.spineStitch, null);
      ctx.fillStyle = '#fffdf7';
      ctx.font = 'bold 20px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(numeral, MARGIN_L + 36, y + 29);

      ctx.fillStyle = '#fffdf7';
      ctx.font = 'bold 24px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const maxTitleW = CONTENT_W - (badgeText ? 210 : 86);
      ctx.fillText(title, MARGIN_L + 76, y + 29, maxTitleW);

      if (badgeText) {
        ctx.font = 'bold 15px sans-serif';
        const bw = Math.min(130, ctx.measureText(badgeText).width + 24);
        drawRoundedRect(ctx, MARGIN_L + CONTENT_W - bw - 12, y + 14, bw, 28, 14, 'rgba(255,253,247,0.18)', 'rgba(255,253,247,0.4)', 1);
        ctx.fillStyle = '#fef3c7';
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, MARGIN_L + CONTENT_W - bw / 2 - 12, y + 29);
      }
      cursorY += 72;
    };

    const finalizeToPdfPages = () => {
      const total = pages.length;
      return pages.map((pg, idx) => {
        const ctx = pg.ctx;
        // Draw folio footer on all pages (subtle on cover too)
        if (!pg.isCover) {
          ctx.strokeStyle = PALETTE.rule;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(MARGIN_L, PAGE_H - 50);
          ctx.lineTo(PAGE_W - MARGIN_R, PAGE_H - 50);
          ctx.stroke();
        }
        ctx.fillStyle = PALETTE.inkMuted;
        ctx.font = '15px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('geoData GPS · Cuaderno de Campo', MARGIN_L, PAGE_H - 28);
        ctx.textAlign = 'right';
        ctx.font = 'bold 15px Georgia, serif';
        ctx.fillStyle = PALETTE.forest;
        ctx.fillText(`pág. ${idx + 1} / ${total}`, PAGE_W - MARGIN_R, PAGE_H - 28);

        const dataUrl = pg.canvas.toDataURL('image/jpeg', 0.86);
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
    const pad = 10;
    const capH = caption ? 30 : 6;
    const ratio = Math.min((maxW - pad * 2) / img.width, (maxH - pad - capH) / img.height);
    const dw = Math.max(40, Math.round(img.width * ratio));
    const dh = Math.max(40, Math.round(img.height * ratio));
    const frameW = Math.min(maxW, Math.max(dw + pad * 2, Math.min(maxW, 240)));
    const frameH = dh + pad + capH + 8;
    const fx = x + Math.round((maxW - frameW) / 2);

    const ctx = doc.ctx;
    drawRoundedRect(ctx, fx, y, frameW, frameH, 10, '#ffffff', PALETTE.cardBorder, 1.5);
    const ix = fx + Math.round((frameW - dw) / 2);
    const iy = y + pad;
    ctx.drawImage(img, ix, iy, dw, dh);
    if (caption) {
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.font = 'italic 16px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(caption.slice(0, 68), fx + frameW / 2, iy + dh + 8, frameW - 20);
    }
    return frameH;
  }

  function drawPhotoGalleryGrid(doc, imgs, x, maxW) {
    const valid = (imgs || []).filter((im) => im && im.width && im.height);
    if (!valid.length) return;
    if (valid.length === 1) {
      const im = valid[0];
      const estH = Math.min(430, Math.round(((maxW - 20) / im.width) * im.height) + 28);
      doc.ensureSpace(estH + 14);
      const usedH = drawPolaroidPhoto(doc, im, x, doc.y, maxW, 430, '');
      doc.y += usedH + 14;
      return;
    }
    // 2-column gallery strip on mobile (crisp, balanced, large enough to inspect)
    const gap = 14;
    const cellW = Math.floor((maxW - gap) / 2);
    const cellH = 260;
    for (let i = 0; i < valid.length; i += 2) {
      doc.ensureSpace(cellH + 18);
      const rowY = doc.y;
      let maxRowH = 0;
      for (let j = 0; j < 2 && i + j < valid.length; j++) {
        const im = valid[i + j];
        const cx = x + j * (cellW + gap);
        const hUsed = drawPolaroidPhoto(doc, im, cx, rowY, cellW, cellH, '');
        if (hUsed > maxRowH) maxRowH = hUsed;
      }
      doc.y += maxRowH + 14;
    }
  }

  function drawLinkPills(doc, links, x, maxW) {
    const safe = (links || []).filter((l) => l && l.url && /^https?:\/\//i.test(l.url));
    if (!safe.length) return;
    const pillH = 34;
    const gap = 10;
    let cx = x;
    doc.ensureSpace(pillH + 12);
    for (const l of safe) {
      const ctx = doc.ctx;
      ctx.font = 'bold 16px sans-serif';
      const lbl = `🔗 ${String(l.label || l.url.replace(/^https?:\/\/(www\.)?/i, '')).slice(0, 34)}`;
      const pw = Math.min(maxW, Math.max(90, ctx.measureText(lbl).width + 26));
      if (cx > x && cx + pw > x + maxW) {
        doc.y += pillH + 8;
        doc.ensureSpace(pillH + 12);
        cx = x;
      }
      const c2 = doc.ctx;
      drawRoundedRect(c2, cx, doc.y, pw, pillH, 17, PALETTE.linkBg, '#94cbbd', 1.4);
      c2.fillStyle = PALETTE.link;
      c2.font = 'bold 16px sans-serif';
      c2.textAlign = 'left';
      c2.textBaseline = 'middle';
      c2.fillText(lbl, cx + 13, doc.y + pillH / 2, pw - 22);
      doc.addLinkRect(cx, doc.y, pw, pillH, l.url);
      cx += pw + gap;
    }
    doc.y += pillH + 14;
  }

  function renderMarkdownBlocks(doc, blocks, imgMap, x, maxW, opts = {}) {
    const baseSize = opts.baseSize || 22;
    const lineH = Math.round(baseSize * 1.42);

    for (const blk of blocks) {
      if (blk.type === 'hr') {
        doc.ensureSpace(22);
        const ctx = doc.ctx;
        ctx.strokeStyle = PALETTE.rule;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, doc.y + 8);
        ctx.lineTo(x + maxW, doc.y + 8);
        ctx.stroke();
        doc.y += 20;
        continue;
      }
      if (blk.type === 'heading') {
        const hSize = blk.level <= 2 ? 26 : 23;
        doc.ctx.font = `bold ${hSize}px Georgia, serif`;
        const hLines = wrapLines(doc.ctx, blk.text, maxW);
        const needH = hLines.length * (hSize + 8) + 18;
        doc.ensureSpace(needH);
        const ctx = doc.ctx;
        ctx.fillStyle = PALETTE.forest;
        ctx.font = `bold ${hSize}px Georgia, serif`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        doc.y += 6;
        hLines.forEach((ln) => {
          ctx.fillText(ln, x, doc.y);
          doc.y += hSize + 7;
        });
        if (blk.level <= 2) {
          ctx.strokeStyle = PALETTE.forestBorder;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x, doc.y);
          ctx.lineTo(x + Math.min(maxW, 240), doc.y);
          ctx.stroke();
          doc.y += 8;
        } else {
          doc.y += 4;
        }
        continue;
      }
      if (blk.type === 'quote') {
        const qLines = layoutRichParagraph(doc.ctx, blk.text, maxW - 36, baseSize - 1, 'Georgia, serif');
        const boxH = qLines.length * (lineH - 1) + 22;
        doc.ensureSpace(Math.min(boxH + 14, 240));
        const startY = doc.y;
        const ctx = doc.ctx;
        drawRoundedRect(ctx, x, startY, maxW, boxH, 10, PALETTE.ochreLight, PALETTE.ochreBorder, 1.4);
        ctx.fillStyle = PALETTE.ochre;
        ctx.fillRect(x, startY + 6, 6, boxH - 12);
        doc.y = startY + 11;
        for (const qLine of qLines) {
          if (doc.y + lineH > PAGE_H - MARGIN_BOTTOM) {
            doc.startPage(false);
          }
          drawRichLine(doc, qLine, x + 20, doc.y, baseSize - 1, PALETTE.inkSoft);
          doc.y += lineH - 1;
        }
        doc.y = Math.max(doc.y + 12, startY + boxH + 12);
        continue;
      }
      if (blk.type === 'table') {
        const rows = blk.rows || [];
        if (!rows.length) continue;
        const colCount = Math.max(1, rows[0].length);
        const colW = Math.floor(maxW / colCount);
        for (let ri = 0; ri < rows.length; ri++) {
          const row = rows[ri];
          doc.ctx.font = ri === 0 ? 'bold 17px sans-serif' : '17px sans-serif';
          const cellLines = row.map((cell) => wrapLines(doc.ctx, String(cell || '').replace(/\*\*/g, ''), colW - 14));
          const maxLn = Math.max(1, ...cellLines.map((cl) => cl.length));
          const rowH = maxLn * 22 + 14;
          doc.ensureSpace(rowH + 4);
          const ctx = doc.ctx;
          drawRoundedRect(
            ctx,
            x,
            doc.y,
            maxW,
            rowH,
            ri === 0 ? 8 : 4,
            ri === 0 ? PALETTE.forestLight : (ri % 2 === 1 ? '#fffdf7' : '#f4eee0'),
            PALETTE.cardBorder,
            1
          );
          ctx.fillStyle = ri === 0 ? PALETTE.forest : PALETTE.ink;
          ctx.font = ri === 0 ? 'bold 17px sans-serif' : '17px sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          cellLines.forEach((cl, ci) => {
            cl.forEach((ln, li) => {
              ctx.fillText(ln, x + ci * colW + 8, doc.y + 7 + li * 22, colW - 14);
            });
          });
          doc.y += rowH + 3;
        }
        doc.y += 10;
        continue;
      }
      if (blk.type === 'image') {
        const img = imgMap.get(blk.src);
        if (!img) continue;
        const estH = Math.min(440, Math.round(((maxW - 20) / img.width) * img.height) + (blk.caption ? 54 : 30));
        doc.ensureSpace(estH + 14);
        const usedH = drawPolaroidPhoto(doc, img, x, doc.y, maxW, 440, blk.caption || '');
        doc.y += usedH + 14;
        continue;
      }
      if (blk.type === 'bullet' || blk.type === 'ordered') {
        const indent = 28;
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
        doc.y += 6;
        continue;
      }
      // Standard paragraph
      const pLines = layoutRichParagraph(doc.ctx, blk.text, maxW, baseSize, 'sans-serif');
      for (const pLine of pLines) {
        doc.ensureSpace(lineH + 4);
        drawRichLine(doc, pLine, x, doc.y, baseSize, PALETTE.ink);
        doc.y += lineH;
      }
      doc.y += 10;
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
        const loaded = await loadCorsSafeImage(src, 820, 620, 0.82);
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

    // Outer stitched cover border
    drawRoundedRect(cctx, MARGIN_L - 10, 26, CONTENT_W + 20, PAGE_H - 80, 20, null, PALETTE.forest, 2.5);
    drawRoundedRect(cctx, MARGIN_L - 3, 33, CONTENT_W + 6, PAGE_H - 94, 16, null, PALETTE.spineStitch, 1.2);

    let cy = 50;
    // Top leather header banner
    drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, 62, 12, PALETTE.forest, null);
    cctx.fillStyle = '#fef3c7';
    cctx.font = 'bold 17px sans-serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'middle';
    cctx.fillText('CUADERNO DE CAMPO · GEODATA GPS', MARGIN_L + 26, cy + 31);
    const dateStamp = route.recordedAt
      ? new Date(route.recordedAt).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' })
      : new Date().toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
    cctx.textAlign = 'right';
    cctx.font = 'bold 15px sans-serif';
    cctx.fillStyle = '#d1fae5';
    cctx.fillText(dateStamp.toUpperCase(), MARGIN_L + CONTENT_W - 24, cy + 31);
    cy += 84;

    // Editorial Route Title
    cctx.fillStyle = PALETTE.ink;
    cctx.font = 'bold 42px Georgia, serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'top';
    const titleLines = wrapLines(cctx, route.name || 'Ruta geoData', CONTENT_W - 24).slice(0, 3);
    for (const tl of titleLines) {
      cctx.fillText(tl, MARGIN_L + 12, cy);
      cy += 50;
    }

    // Subtitle pills: Activity, Circular/Linear, Difficulty, Zone
    cy += 6;
    const pills = [
      { txt: `${actInfo.icon} ${actInfo.label}`, bg: PALETTE.forestLight, fg: PALETTE.forest, border: PALETTE.forestBorder },
      { txt: route.circular ? '🔄 Circular' : '➡ Lineal', bg: PALETTE.cardAlt, fg: PALETTE.inkSoft, border: PALETTE.cardBorder }
    ];
    if (route.difficulty) {
      pills.push({ txt: `⛰ ${route.difficulty}`, bg: PALETTE.ochreLight, fg: PALETTE.ochre, border: PALETTE.ochreBorder });
    }
    let px = MARGIN_L + 12;
    cctx.font = 'bold 17px sans-serif';
    for (const pill of pills) {
      const pw = Math.min(260, cctx.measureText(pill.txt).width + 26);
      if (px + pw > MARGIN_L + CONTENT_W - 12) {
        cy += 40;
        px = MARGIN_L + 12;
      }
      drawRoundedRect(cctx, px, cy, pw, 34, 17, pill.bg, pill.border, 1.4);
      cctx.fillStyle = pill.fg;
      cctx.textAlign = 'left';
      cctx.textBaseline = 'middle';
      cctx.fillText(pill.txt, px + 13, cy + 17);
      px += pw + 10;
    }
    cy += 46;

    const placeStr = route.placeLabel || route.zone || '';
    if (placeStr) {
      cctx.fillStyle = PALETTE.inkSoft;
      cctx.font = 'italic 20px Georgia, serif';
      cctx.textAlign = 'left';
      cctx.textBaseline = 'top';
      cctx.fillText(`📍 ${placeStr}`, MARGIN_L + 14, cy, CONTENT_W - 28);
      cy += 34;
    }

    // Large Full-Width Aligned Topographic Map on Cover
    const coverMapH = Math.max(430, Math.min(560, PAGE_H - cy - 495));
    await renderAlignedMapCard(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, coverMapH, route, analyzed, null, pois, {
      mapLayer: options.mapLayer || 'osm',
      dirPoints
    });
    cy += coverMapH + 22;

    // 4 Key Cover KPI Tiles (2x2 large legible mobile tiles)
    const coverKpis = [
      ['DISTANCIA', `${(s.distanceKm || 0).toFixed(2)} km`, PALETTE.forest],
      ['DESNIVEL', `+${Math.round(s.ascentM || 0)} / -${Math.round(s.descentM || 0)} m`, PALETTE.ochre],
      ['TIEMPO · VEL.', `${formatDurationMin(s.durationMin || 0)} · ${s.avgSpeedKmh || 0} km/h`, PALETTE.ink],
      ['COTAS MÍN / MÁX', `${Math.round(s.minEle || 0)} m – ${Math.round(s.maxEle || 0)} m`, PALETTE.ink]
    ];
    const kpiGap = 14;
    const kpiW = (CONTENT_W - 16 - kpiGap) / 2;
    const kpiH = 88;
    coverKpis.forEach(([lbl, val, accent], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = MARGIN_L + 8 + col * (kpiW + kpiGap);
      const by = cy + row * (kpiH + 12);
      drawRoundedRect(cctx, bx, by, kpiW, kpiH, 12, PALETTE.cardBg, PALETTE.cardBorder, 1.6);
      cctx.fillStyle = accent;
      cctx.fillRect(bx, by + 12, 5, kpiH - 24);
      cctx.fillStyle = PALETTE.inkMuted;
      cctx.font = 'bold 14px sans-serif';
      cctx.textAlign = 'left';
      cctx.textBaseline = 'top';
      cctx.fillText(lbl, bx + 18, by + 14);
      cctx.fillStyle = PALETTE.ink;
      cctx.font = 'bold 26px sans-serif';
      cctx.fillText(val, bx + 18, by + 40, kpiW - 28);
    });
    cy += kpiH * 2 + 28;

    // Cover Table of Contents ("Apartados del cuaderno")
    const tocBoxH = Math.max(120, Math.min(230, PAGE_H - cy - 72));
    drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, tocBoxH, 12, PALETTE.cardAlt, PALETTE.cardBorder, 1.5);
    cctx.fillStyle = PALETTE.forest;
    cctx.font = 'bold 16px sans-serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'top';
    cctx.fillText('ÍNDICE DEL CUADERNO', MARGIN_L + 26, cy + 14);
    cctx.fillStyle = PALETTE.inkSoft;
    cctx.font = '19px Georgia, serif';
    const tocRowH = tocItems.length > 4 ? 30 : 34;
    tocItems.forEach((item, idx) => {
      const ty = cy + 44 + idx * tocRowH;
      if (ty + 22 < cy + tocBoxH) {
        cctx.fillText(item, MARGIN_L + 26, ty, CONTENT_W - 52);
      }
    });

    /* ======================================================================
       APARTADO I: Perfil Altitudinal y Ficha Técnica (Page 2+)
       ====================================================================== */
    doc.startPage(false);
    doc.drawSectionBanner(secNums.profile, 'Perfil y Ficha Técnica');

    doc.ensureSpace(315);
    drawElevationChart(doc.ctx, MARGIN_L, doc.y, CONTENT_W, 295, analyzed);
    doc.y += 318;

    // Technical summary card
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

    const techBoxH = techRows.length * 46 + 24;
    doc.ensureSpace(techBoxH + 18);
    drawRoundedRect(doc.ctx, MARGIN_L, doc.y, CONTENT_W, techBoxH, 12, PALETTE.cardBg, PALETTE.cardBorder, 1.5);
    const tCtx = doc.ctx;
    techRows.forEach(([k, v], i) => {
      const ry = doc.y + 14 + i * 46;
      if (i > 0) {
        tCtx.strokeStyle = '#ece3d0';
        tCtx.lineWidth = 1;
        tCtx.beginPath();
        tCtx.moveTo(MARGIN_L + 16, ry - 6);
        tCtx.lineTo(MARGIN_L + CONTENT_W - 16, ry - 6);
        tCtx.stroke();
      }
      tCtx.fillStyle = PALETTE.inkMuted;
      tCtx.font = 'bold 17px sans-serif';
      tCtx.textAlign = 'left';
      tCtx.textBaseline = 'top';
      tCtx.fillText(k, MARGIN_L + 18, ry + 4);
      tCtx.fillStyle = PALETTE.ink;
      tCtx.font = '19px sans-serif';
      tCtx.fillText(v, MARGIN_L + 210, ry + 3, CONTENT_W - 228);
    });
    doc.y += techBoxH + 26;

    /* ======================================================================
       APARTADO II: Descripción y Consejos de Campo
       ====================================================================== */
    if (hasDescOrTips) {
      doc.drawSectionBanner(secNums.desc, 'Descripción y Notas');
      if (route.description && route.description.trim()) {
        const descParsed = parseMarkdownBlocks(route.description, () => '');
        renderMarkdownBlocks(doc, descParsed.blocks, imgMap, MARGIN_L + 6, CONTENT_W - 12, { baseSize: 22 });
        doc.y += 8;
      }
      if (route.tips && route.tips.trim()) {
        const tipLines = layoutRichParagraph(doc.ctx, route.tips, CONTENT_W - 44, 21, 'sans-serif');
        const tipH = tipLines.length * 30 + 54;
        doc.ensureSpace(Math.min(tipH + 16, 260));
        const sy = doc.y;
        drawRoundedRect(doc.ctx, MARGIN_L, sy, CONTENT_W, tipH, 12, PALETTE.ochreLight, PALETTE.ochreBorder, 1.8);
        doc.ctx.fillStyle = PALETTE.ochre;
        doc.ctx.font = 'bold 18px sans-serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText('💡 CONSEJO DE CAMPO', MARGIN_L + 20, sy + 14);
        doc.y = sy + 44;
        for (const tl of tipLines) {
          if (doc.y + 32 > PAGE_H - MARGIN_BOTTOM) doc.startPage(false);
          drawRichLine(doc, tl, MARGIN_L + 20, doc.y, 21, PALETTE.ink);
          doc.y += 30;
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
        doc.ensureSpace(110);

        // Comment notebook entry header bar
        const isAi = Boolean(c && c.isAiComment);
        const headBg = isAi ? '#e3f1ec' : PALETTE.cardAlt;
        const headBorder = isAi ? PALETTE.forestBorder : PALETTE.cardBorder;
        const headAccent = isAi ? PALETTE.forest : PALETTE.ochre;
        const hy = doc.y;
        drawRoundedRect(doc.ctx, MARGIN_L, hy, CONTENT_W, 52, 10, headBg, headBorder, 1.5);
        doc.ctx.fillStyle = headAccent;
        doc.ctx.fillRect(MARGIN_L, hy + 8, 6, 36);

        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 20px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'middle';
        const authorTxt = `${isAi ? '🤖 ' : '✍️ '}${c.author || 'Usuario'}`;
        doc.ctx.fillText(authorTxt, MARGIN_L + 18, hy + 26, CONTENT_W - 260);

        const rightMeta = [c.tag ? `[${c.tag}]` : '', c.date || ''].filter(Boolean).join(' · ');
        if (rightMeta) {
          doc.ctx.fillStyle = PALETTE.inkMuted;
          doc.ctx.font = 'bold 15px sans-serif';
          doc.ctx.textAlign = 'right';
          doc.ctx.fillText(rightMeta, MARGIN_L + CONTENT_W - 14, hy + 26, 250);
        }
        doc.y = hy + 66;

        // Render rich Markdown body (with inline headings, bold, italic, lists, quotes, tables, inline images & links!)
        if (blocks.length > 0) {
          renderMarkdownBlocks(doc, blocks, imgMap, MARGIN_L + 12, CONTENT_W - 24, { baseSize: 22 });
        }

        // Render ALL remaining attached photos (c.photo + c.photos[])
        const loadedExtra = extraPhotos.map((src) => imgMap.get(src)).filter(Boolean);
        if (loadedExtra.length > 0) {
          drawPhotoGalleryGrid(doc, loadedExtra, MARGIN_L + 12, CONTENT_W - 24);
        }

        // Render attached links as clickable pills
        if (extraLinks.length > 0) {
          drawLinkPills(doc, extraLinks, MARGIN_L + 12, CONTENT_W - 24);
        }

        // Render EXIF strip if present on comment
        if (c && c.exif) {
          const exLine = typeof c.exif === 'string'
            ? c.exif.trim()
            : (global.PhotoExifEngine && typeof global.PhotoExifEngine.formatExifLine === 'function'
                ? global.PhotoExifEngine.formatExifLine(c.exif)
                : '');
          if (exLine) {
            doc.ensureSpace(34);
            doc.ctx.fillStyle = PALETTE.inkMuted;
            doc.ctx.font = '15px monospace';
            doc.ctx.textAlign = 'left';
            doc.ctx.textBaseline = 'top';
            doc.ctx.fillText(`📷 ${exLine}`, MARGIN_L + 12, doc.y, CONTENT_W - 24);
            doc.y += 28;
          }
        }

        // Subtle separator between comments
        doc.y += 8;
        if (ci < parsedComments.length - 1) {
          doc.ensureSpace(20);
          doc.ctx.strokeStyle = PALETTE.rule;
          doc.ctx.lineWidth = 1.2;
          doc.ctx.setLineDash([5, 5]);
          doc.ctx.beginPath();
          doc.ctx.moveTo(MARGIN_L + 20, doc.y);
          doc.ctx.lineTo(MARGIN_L + CONTENT_W - 20, doc.y);
          doc.ctx.stroke();
          doc.ctx.setLineDash([]);
          doc.y += 18;
        }
      }
      doc.y += 12;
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

        doc.ensureSpace(130);
        const hy = doc.y;
        // POI header card
        drawRoundedRect(doc.ctx, MARGIN_L, hy, CONTENT_W, 74, 12, PALETTE.cardBg, PALETTE.cardBorder, 1.6);
        // Numbered color circle
        doc.ctx.beginPath();
        doc.ctx.arc(MARGIN_L + 30, hy + 37, 19, 0, Math.PI * 2);
        doc.ctx.fillStyle = cat.color || PALETTE.forest;
        doc.ctx.fill();
        doc.ctx.fillStyle = '#ffffff';
        doc.ctx.font = 'bold 18px sans-serif';
        doc.ctx.textAlign = 'center';
        doc.ctx.textBaseline = 'middle';
        doc.ctx.fillText(String(idx + 1), MARGIN_L + 30, hy + 38);

        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 23px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText(String(poi.name || `Punto ${idx + 1}`), MARGIN_L + 60, hy + 12, CONTENT_W - 76);

        const coordsTxt = Number.isFinite(Number(poi.lat)) && Number.isFinite(Number(poi.lon))
          ? `${Number(poi.lat).toFixed(5)}, ${Number(poi.lon).toFixed(5)}`
          : '';
        doc.ctx.fillStyle = PALETTE.inkMuted;
        doc.ctx.font = 'bold 15px sans-serif';
        doc.ctx.fillText(`${cat.icon || '📍'} ${cat.label || 'POI'}${coordsTxt ? ` · ${coordsTxt}` : ''}`, MARGIN_L + 60, hy + 44, CONTENT_W - 76);
        doc.y = hy + 86;

        // POI photo(s) large & crisp for mobile reading
        if (loadedPoiImgs.length > 0) {
          drawPhotoGalleryGrid(doc, loadedPoiImgs, MARGIN_L + 10, CONTENT_W - 20);
        }

        // POI description (rich Markdown + links)
        const poiDescClean = stripPlainUrls(poi.description || poi.desc || '');
        if (poiDescClean) {
          const pParsed = parseMarkdownBlocks(poiDescClean, () => '');
          renderMarkdownBlocks(doc, pParsed.blocks, imgMap, MARGIN_L + 12, CONTENT_W - 24, { baseSize: 21 });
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
          drawLinkPills(doc, poiLinkList, MARGIN_L + 12, CONTENT_W - 24);
        }

        // POI EXIF line
        if (poi.exif) {
          const ex = typeof poi.exif === 'string'
            ? poi.exif.trim()
            : (global.PhotoExifEngine && typeof global.PhotoExifEngine.formatExifLine === 'function'
                ? global.PhotoExifEngine.formatExifLine(poi.exif)
                : '');
          if (ex) {
            doc.ensureSpace(32);
            doc.ctx.fillStyle = PALETTE.inkMuted;
            doc.ctx.font = '15px monospace';
            doc.ctx.textAlign = 'left';
            doc.ctx.textBaseline = 'top';
            doc.ctx.fillText(`📷 ${ex}`, MARGIN_L + 12, doc.y, CONTENT_W - 24);
            doc.y += 28;
          }
        }

        // POI comments (with text & any photos)
        if (Array.isArray(poi.comments) && poi.comments.length > 0) {
          for (const pc of poi.comments.slice(0, 6)) {
            if (!pc) continue;
            const pcTxt = `${pc.author || 'Usuario'}${pc.date ? ` (${pc.date})` : ''}: ${pc.text || ''}`;
            const pcLines = layoutRichParagraph(doc.ctx, pcTxt, CONTENT_W - 44, 19, 'sans-serif');
            for (let li = 0; li < pcLines.length; li++) {
              doc.ensureSpace(28);
              if (li === 0) {
                doc.ctx.fillStyle = PALETTE.ochre;
                doc.ctx.font = 'bold 19px sans-serif';
                doc.ctx.textAlign = 'left';
                doc.ctx.textBaseline = 'top';
                doc.ctx.fillText('•', MARGIN_L + 14, doc.y);
              }
              drawRichLine(doc, pcLines[li], MARGIN_L + 30, doc.y, 19, PALETTE.inkSoft);
              doc.y += 27;
            }
            const pcImgs = collectUniquePhotos(pc).map((src) => imgMap.get(src)).filter(Boolean);
            if (pcImgs.length > 0) {
              doc.y += 4;
              drawPhotoGalleryGrid(doc, pcImgs, MARGIN_L + 24, CONTENT_W - 36);
            }
            doc.y += 4;
          }
        }

        doc.y += 16;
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
        doc.ctx.font = 'bold 20px sans-serif';
        const cLines = wrapLines(doc.ctx, commentTxt, CONTENT_W - 102);
        const cardH = Math.max(66, cLines.length * 26 + 38);
        doc.ensureSpace(cardH + 12);

        const cy2 = doc.y;
        drawRoundedRect(doc.ctx, MARGIN_L, cy2, CONTENT_W, cardH, 11, PALETTE.cardBg, PALETTE.ochreBorder, 1.5);
        // Arrow badge
        drawRoundedRect(doc.ctx, MARGIN_L + 12, cy2 + 11, 46, 44, 10, info.color, null);
        doc.ctx.fillStyle = '#ffffff';
        doc.ctx.font = 'bold 26px sans-serif';
        doc.ctx.textAlign = 'center';
        doc.ctx.textBaseline = 'middle';
        doc.ctx.fillText(info.arrow, MARGIN_L + 35, cy2 + 34);

        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 20px sans-serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        cLines.forEach((ln, li) => {
          doc.ctx.fillText(`${li === 0 ? `${i + 1}. ` : ''}${ln}`, MARGIN_L + 72, cy2 + 12 + li * 26);
        });

        doc.ctx.fillStyle = PALETTE.inkMuted;
        doc.ctx.font = '14px monospace';
        doc.ctx.fillText(
          `${info.label} · ${Number(dp.lat).toFixed(5)}, ${Number(dp.lon).toFixed(5)}`,
          MARGIN_L + 72,
          cy2 + cardH - 22
        );
        doc.y += cardH + 10;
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
        const loaded = await loadCorsSafeImage(src, 800, 600, 0.80);
        if (loaded) imgMap.set(src, loaded);
      })
    );

    const doc = createNotebookDocument(title);

    // Portada de Diario
    doc.startPage(true);
    const cctx = doc.ctx;
    drawRoundedRect(cctx, MARGIN_L - 10, 26, CONTENT_W + 20, PAGE_H - 80, 20, null, PALETTE.forest, 2.5);
    drawRoundedRect(cctx, MARGIN_L - 3, 33, CONTENT_W + 6, PAGE_H - 94, 16, null, PALETTE.spineStitch, 1.2);

    let cy = 50;
    drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, 60, 12, PALETTE.forest, null);
    cctx.fillStyle = '#fef3c7';
    cctx.font = 'bold 16px sans-serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'middle';
    cctx.fillText(subtitle.toUpperCase().slice(0, 48), MARGIN_L + 24, cy + 30);
    cy += 82;

    cctx.fillStyle = PALETTE.ink;
    cctx.font = 'bold 40px Georgia, serif';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'top';
    const tLines = wrapLines(cctx, title, CONTENT_W - 24).slice(0, 3);
    for (const tl of tLines) {
      cctx.fillText(tl, MARGIN_L + 12, cy);
      cy += 48;
    }
    if (summaryLine) {
      cy += 4;
      cctx.fillStyle = PALETTE.inkSoft;
      cctx.font = 'bold 20px sans-serif';
      cctx.fillText(summaryLine, MARGIN_L + 12, cy, CONTENT_W - 24);
      cy += 38;
    }

    const mapH = Math.max(460, Math.min(620, PAGE_H - cy - 280));
    await renderAlignedMapCard(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, mapH, { track, name: title, dirPoints: journalData.dirPoints || [] }, analyzed, null, pois, {
      mapLayer: options.mapLayer || journalData.mapLayer || 'osm',
      dirPoints: journalData.dirPoints || []
    });
    cy += mapH + 24;

    if (description) {
      const dLines = wrapLines(cctx, description, CONTENT_W - 44).slice(0, 5);
      const boxH = Math.max(84, dLines.length * 28 + 30);
      drawRoundedRect(cctx, MARGIN_L + 8, cy, CONTENT_W - 16, boxH, 12, PALETTE.cardBg, PALETTE.cardBorder, 1.5);
      cctx.fillStyle = PALETTE.inkSoft;
      cctx.font = '20px Georgia, serif';
      dLines.forEach((ln, li) => cctx.fillText(ln, MARGIN_L + 24, cy + 16 + li * 28));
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
        doc.ensureSpace(64);
        drawRoundedRect(doc.ctx, MARGIN_L, doc.y, CONTENT_W, 54, 10, PALETTE.cardBg, PALETTE.cardBorder, 1.4);
        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 18px sans-serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'middle';
        doc.ctx.fillText(line, MARGIN_L + 16, doc.y + 27, CONTENT_W - 32);
        doc.y += 64;
      });
      doc.y += 10;
    }

    if (stays.length > 0) {
      doc.drawSectionBanner(romans[secIdx++], 'Estancias y Paradas', `${stays.length}`);
      stays.forEach((st, idx) => {
        const titleTxt = `${idx + 1}. ⏸ ${st.label || 'Estancia'}`;
        const subTxt = `${fmtHm(st.startMs)} – ${fmtHm(st.endMs)} (${st.durMin || 0} min)${Number.isFinite(st.lat) ? ` · ${st.lat.toFixed(5)}, ${st.lon.toFixed(5)}` : ''}`;
        doc.ensureSpace(78);
        drawRoundedRect(doc.ctx, MARGIN_L, doc.y, CONTENT_W, 68, 10, PALETTE.ochreLight, PALETTE.ochreBorder, 1.4);
        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 19px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText(titleTxt, MARGIN_L + 16, doc.y + 12, CONTENT_W - 32);
        doc.ctx.fillStyle = PALETTE.ochre;
        doc.ctx.font = '16px sans-serif';
        doc.ctx.fillText(subTxt, MARGIN_L + 16, doc.y + 40, CONTENT_W - 32);
        doc.y += 78;
      });
      doc.y += 10;
    }

    if (pois.length > 0) {
      doc.drawSectionBanner(romans[secIdx++], 'Lugares y Fotografías', `${pois.length}`);
      pois.forEach((poi, idx) => {
        const cat = cats[poi.category] || { label: 'Lugar', icon: '📍', color: PALETTE.forest };
        const loadedImgs = (poiPhotoLists[idx] || []).map((src) => imgMap.get(src)).filter(Boolean);
        doc.ensureSpace(110);
        const hy = doc.y;
        drawRoundedRect(doc.ctx, MARGIN_L, hy, CONTENT_W, 68, 12, PALETTE.cardBg, PALETTE.cardBorder, 1.5);
        doc.ctx.fillStyle = PALETTE.ink;
        doc.ctx.font = 'bold 22px Georgia, serif';
        doc.ctx.textAlign = 'left';
        doc.ctx.textBaseline = 'top';
        doc.ctx.fillText(`${idx + 1}. ${cat.icon || '📍'} ${poi.name || `Lugar ${idx + 1}`}`, MARGIN_L + 16, hy + 12, CONTENT_W - 32);
        const coordsTxt = Number.isFinite(Number(poi.lat)) && Number.isFinite(Number(poi.lon)) ? `${Number(poi.lat).toFixed(5)}, ${Number(poi.lon).toFixed(5)}` : '';
        doc.ctx.fillStyle = PALETTE.inkMuted;
        doc.ctx.font = '15px sans-serif';
        doc.ctx.fillText(`${cat.label || ''}${coordsTxt ? ` · ${coordsTxt}` : ''}`, MARGIN_L + 16, hy + 42, CONTENT_W - 32);
        doc.y = hy + 80;

        if (loadedImgs.length > 0) {
          drawPhotoGalleryGrid(doc, loadedImgs, MARGIN_L + 10, CONTENT_W - 20);
        }
        const descClean = stripPlainUrls(poi.description || '');
        if (descClean) {
          const pParsed = parseMarkdownBlocks(descClean, () => '');
          renderMarkdownBlocks(doc, pParsed.blocks, imgMap, MARGIN_L + 12, CONTENT_W - 24, { baseSize: 21 });
        }
        doc.y += 14;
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
