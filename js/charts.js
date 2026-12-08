/* ==========================================================================
   High-DPI Interactive Telemetry Chart Engine (Elevation, Speed, Slope)
   Supports live "Recorrido vs Alturas que quedan" split & Map Hover Sync
   ========================================================================== */

(function (global) {
  'use strict';

  class TelemetryChart {
    constructor(canvas, tooltipEl, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.tooltipEl = tooltipEl;
      this.onHover = options.onHover || null;
      this.onLeave = options.onLeave || null;
      this.onClickPoint = options.onClickPoint || null;

      this.mode = 'both'; // 'both' | 'elevation' | 'speed'
      this.analyzed = null;
      this.poiMarkers = []; // [{ distKm, ele, icon, name, color }]
      this.progressIndex = null; // integer index while following
      this.hoverIndex = null;

      this.pad = { top: 20, right: 48, bottom: 26, left: 46 };
      this._bindEvents();
      this._observeResize();
    }

    setMode(mode) {
      this.mode = mode;
      this.render();
    }

    setData(analyzed, pois = [], progressIndex = null) {
      this.analyzed = analyzed;
      this.progressIndex = progressIndex;
      this.hoverIndex = null;

      // Map POIs onto track distance so they show right on the elevation curve
      this.poiMarkers = [];
      if (analyzed && analyzed.points && analyzed.points.length > 1 && pois) {
        const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};
        for (const poi of pois) {
          const idx = global.GPXEngine.findNearestTrackIndex(analyzed.points, poi.lat, poi.lon);
          const pt = analyzed.points[idx];
          const cat = cats[poi.category] || { icon: '📍', color: '#1b5e4b' };
          this.poiMarkers.push({
            idx,
            distKm: pt.distKm,
            ele: pt.ele,
            icon: cat.icon,
            color: cat.color,
            name: poi.name
          });
        }
      }
      this.render();
    }

    setProgressIndex(idx) {
      this.progressIndex = idx;
      this.render();
    }

    _observeResize() {
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => this.render());
        ro.observe(this.canvas.parentElement);
      } else {
        window.addEventListener('resize', () => this.render());
      }
    }

    _bindEvents() {
      const handlePointer = (clientX) => {
        if (!this.analyzed || !this.analyzed.points || this.analyzed.points.length < 2) return;
        const rect = this.canvas.getBoundingClientRect();
        const x = clientX - rect.left;
        const plotW = rect.width - this.pad.left - this.pad.right;
        if (plotW <= 10) return;

        const ratio = Math.max(0, Math.min(1, (x - this.pad.left) / plotW));
        const totalDist = this.analyzed.stats.distanceKm || 0.001;
        const targetDist = ratio * totalDist;

        // Binary search closest point by distKm
        const pts = this.analyzed.points;
        let lo = 0, hi = pts.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (pts[mid].distKm < targetDist) lo = mid + 1;
          else hi = mid;
        }
        this.hoverIndex = lo;
        const pt = pts[lo];
        this._updateTooltip(pt);
        this.render();
        if (this.onHover) this.onHover(pt);
      };

      this.canvas.addEventListener('mousemove', (e) => handlePointer(e.clientX));
      this.canvas.addEventListener('touchmove', (e) => {
        if (e.touches.length > 0) handlePointer(e.touches[0].clientX);
      }, { passive: true });

      const clearHover = () => {
        this.hoverIndex = null;
        if (this.tooltipEl) this.tooltipEl.classList.remove('visible');
        this.render();
        if (this.onLeave) this.onLeave();
      };

      this.canvas.addEventListener('mouseleave', clearHover);
      this.canvas.addEventListener('touchend', clearHover);
      this.canvas.addEventListener('click', () => {
        if (this.hoverIndex !== null && this.analyzed && this.onClickPoint) {
          this.onClickPoint(this.analyzed.points[this.hoverIndex]);
        }
      });
    }

    _updateTooltip(pt) {
      if (!this.tooltipEl || !pt) return;
      const gradeSign = pt.grade > 0 ? '+' : '';
      const hrChip = Number.isFinite(pt.hr)
        ? `<span class="mono" style="color:#e11d48;font-weight:700">❤️ ${pt.hr} lpm</span>`
        : '';
      this.tooltipEl.innerHTML = `
        <span class="mono"><strong>${pt.distKm.toFixed(2)} km</strong></span>
        <span class="mono">⛰ ${pt.ele.toFixed(0)} m (${gradeSign}${pt.grade.toFixed(1)}%)</span>
        <span class="mono">⚡ ${pt.speedKmh.toFixed(1)} km/h</span>
        ${hrChip}
        <span class="mono" style="color:var(--accent-ochre)">Queda: +${pt.remAscentM} m</span>
      `;
      this.tooltipEl.classList.add('visible');
    }

    _getThemeColors() {
      const style = getComputedStyle(document.documentElement);
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      return {
        isDark,
        ink: style.getPropertyValue('--ink-primary').trim() || '#18231f',
        muted: style.getPropertyValue('--ink-muted').trim() || '#76857f',
        grid: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(24,35,31,0.08)',
        pine: style.getPropertyValue('--accent-pine').trim() || '#1b5e4b',
        teal: style.getPropertyValue('--accent-teal').trim() || '#0e7490',
        ochre: style.getPropertyValue('--accent-ochre').trim() || '#c85a32',
        amber: style.getPropertyValue('--accent-amber').trim() || '#b45309',
        heart: '#e11d48',
        surface: style.getPropertyValue('--bg-surface').trim() || '#ffffff'
      };
    }

    render() {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const cssW = Math.max(100, Math.floor(rect.width - 24));
      const cssH = Math.max(80, Math.floor(rect.height - 14));
      const dpr = window.devicePixelRatio || 1;

      if (this.canvas.width !== Math.round(cssW * dpr) || this.canvas.height !== Math.round(cssH * dpr)) {
        this.canvas.width = Math.round(cssW * dpr);
        this.canvas.height = Math.round(cssH * dpr);
        this.canvas.style.width = cssW + 'px';
        this.canvas.style.height = cssH + 'px';
      }

      const ctx = this.ctx;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const colors = this._getThemeColors();
      const pad = this.pad;
      const plotW = cssW - pad.left - pad.right;
      const plotH = cssH - pad.top - pad.bottom;

      if (!this.analyzed || !this.analyzed.points || this.analyzed.points.length < 2) {
        ctx.fillStyle = colors.muted;
        ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Selecciona una ruta, importa un GPX o inicia una grabación para ver las gráficas', cssW / 2, cssH / 2);
        ctx.restore();
        return;
      }

      const pts = this.analyzed.points;
      const stats = this.analyzed.stats;
      const maxDist = Math.max(0.05, stats.distanceKm);

      if (this.mode === 'hr' && !stats.hasHr) {
        ctx.fillStyle = colors.muted;
        ctx.font = '600 12.5px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Esta ruta aún no tiene pulsaciones. Conecta tu Band por BLE al grabar o fusiona datos en «Ruta activa → ❤️ Salud».', cssW / 2, cssH / 2);
        ctx.restore();
        return;
      }

      // Compute Y bounds for elevation, speed & heart rate
      const rawMinEle = stats.minEle;
      const rawMaxEle = stats.maxEle;
      const eleSpan = Math.max(12, rawMaxEle - rawMinEle);
      const minEle = Math.max(0, Math.floor((rawMinEle - eleSpan * 0.12) / 5) * 5);
      const maxEle = Math.ceil((rawMaxEle + eleSpan * 0.18) / 5) * 5;

      const maxSpd = Math.max(8, Math.ceil((stats.maxSpeedKmh * 1.18) / 5) * 5);

      const minHr = stats.hasHr ? Math.max(40, Math.floor((stats.minHr - 12) / 10) * 10) : 60;
      const maxHr = stats.hasHr ? Math.min(220, Math.ceil((stats.maxHr + 15) / 10) * 10) : 180;

      const xOf = (distKm) => pad.left + (distKm / maxDist) * plotW;
      const yEle = (ele) => pad.top + plotH - ((ele - minEle) / Math.max(1, maxEle - minEle)) * plotH;
      const ySpd = (spd) => pad.top + plotH - (spd / maxSpd) * plotH;
      const yHr = (hr) => pad.top + plotH - ((hr - minHr) / Math.max(10, maxHr - minHr)) * plotH;

      // 1. Horizontal Gridlines + Axis Labels
      const yTicks = 4;
      ctx.font = '500 10px "JetBrains Mono", monospace';
      for (let i = 0; i <= yTicks; i++) {
        const frac = i / yTicks;
        const y = pad.top + plotH - frac * plotH;
        ctx.strokeStyle = colors.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(pad.left + plotW, y);
        ctx.stroke();

        // Left axis (Elevation, Speed or HR)
        ctx.fillStyle = this.mode === 'hr' ? colors.heart : colors.muted;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        if (this.mode === 'speed') {
          const v = Math.round(frac * maxSpd);
          ctx.fillText(v + ' km/h', pad.left - 6, y);
        } else if (this.mode === 'hr') {
          const v = Math.round(minHr + frac * (maxHr - minHr));
          ctx.fillText(v + ' lpm', pad.left - 6, y);
        } else {
          const v = Math.round(minEle + frac * (maxEle - minEle));
          ctx.fillText(v + ' m', pad.left - 6, y);
        }

        // Right axis (Speed when mode === 'both', Elevation when mode === 'hr')
        if (this.mode === 'both') {
          const sv = Math.round(frac * maxSpd);
          ctx.fillStyle = colors.teal;
          ctx.textAlign = 'left';
          ctx.fillText(sv + ' km/h', pad.left + plotW + 6, y);
        } else if (this.mode === 'hr') {
          const ev = Math.round(minEle + frac * (maxEle - minEle));
          ctx.fillStyle = colors.muted;
          ctx.textAlign = 'left';
          ctx.fillText(ev + ' m', pad.left + plotW + 6, y);
        }
      }

      // X-axis distance ticks
      const xTicks = Math.min(8, Math.max(3, Math.floor(plotW / 95)));
      ctx.fillStyle = colors.muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i <= xTicks; i++) {
        const d = (i / xTicks) * maxDist;
        const x = xOf(d);
        ctx.fillText(d.toFixed(1) + ' km', x, pad.top + plotH + 7);
      }

      // 2. Draw Primary Series
      if (this.mode === 'both' || this.mode === 'elevation') {
        this._drawElevationArea(ctx, pts, xOf, yEle, pad, plotH, colors);
      }

      if (this.mode === 'both' || this.mode === 'speed') {
        this._drawSpeedLine(ctx, pts, xOf, ySpd, pad, plotH, colors, stats);
      }

      if (this.mode === 'hr') {
        // Subtle elevation silhouette in background + vivid Heart Rate curve on top
        this._drawElevationArea(ctx, pts, xOf, yEle, pad, plotH, { ...colors, pine: colors.muted });
        this._drawHrLine(ctx, pts, xOf, yHr, pad, plotH, colors, stats);
      }

      // 3. Draw POI markers on the elevation profile
      if (this.mode !== 'speed' && this.mode !== 'hr' && this.poiMarkers.length > 0) {
        for (const pm of this.poiMarkers) {
          const px = xOf(pm.distKm);
          const py = yEle(pm.ele);
          ctx.beginPath();
          ctx.arc(px, py, 4.2, 0, Math.PI * 2);
          ctx.fillStyle = pm.color;
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      }

      // 4. Draw Live GPS Progress Marker ("Dónde vamos" & "Alturas que quedan")
      if (this.progressIndex !== null && pts[this.progressIndex]) {
        const cur = pts[this.progressIndex];
        const cx = xOf(cur.distKm);
        const cy =
          this.mode === 'speed'
            ? ySpd(cur.speedKmh)
            : this.mode === 'hr' && Number.isFinite(cur.hr)
              ? yHr(cur.hr)
              : yEle(cur.ele);

        // Vertical split line
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = colors.ochre;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, pad.top);
        ctx.lineTo(cx, pad.top + plotH);
        ctx.stroke();
        ctx.restore();

        // Outer halo + dot
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(200, 90, 50, 0.25)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = this.mode === 'hr' ? colors.heart : colors.ochre;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        // Remaining ascent tag on chart
        const tagText =
          this.mode === 'hr' && Number.isFinite(cur.hr)
            ? `❤️ ${cur.hr} lpm · ${(maxDist - cur.distKm).toFixed(1)} km`
            : `Quedan +${cur.remAscentM}m · ${(maxDist - cur.distKm).toFixed(1)} km`;
        ctx.font = '700 10.5px "JetBrains Mono", monospace';
        const tw = ctx.measureText(tagText).width + 12;
        const bx = Math.min(pad.left + plotW - tw - 4, Math.max(pad.left + 4, cx + 8));
        const by = pad.top + 2;
        ctx.fillStyle = this.mode === 'hr' ? colors.heart : colors.ochre;
        this._roundRect(ctx, bx, by, tw, 18, 4);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tagText, bx + 6, by + 9.5);
      }

      // 5. Hover Crosshair
      if (this.hoverIndex !== null && pts[this.hoverIndex]) {
        const hp = pts[this.hoverIndex];
        const hx = xOf(hp.distKm);

        ctx.strokeStyle = colors.ink;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx, pad.top);
        ctx.lineTo(hx, pad.top + plotH);
        ctx.stroke();
        ctx.globalAlpha = 1;

        if (this.mode === 'both' || this.mode === 'elevation') {
          ctx.beginPath();
          ctx.arc(hx, yEle(hp.ele), 4.5, 0, Math.PI * 2);
          ctx.fillStyle = colors.pine;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
        if (this.mode === 'both' || this.mode === 'speed') {
          ctx.beginPath();
          ctx.arc(hx, ySpd(hp.speedKmh), 4, 0, Math.PI * 2);
          ctx.fillStyle = colors.teal;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        if (this.mode === 'hr' && Number.isFinite(hp.hr)) {
          ctx.beginPath();
          ctx.arc(hx, yHr(hp.hr), 4.8, 0, Math.PI * 2);
          ctx.fillStyle = colors.heart;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
      }

      // 6. Compact top-left legend
      ctx.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      let lx = pad.left + 6;
      const ly = 4;
      if (this.mode === 'both' || this.mode === 'elevation') {
        ctx.fillStyle = colors.pine;
        ctx.fillRect(lx, ly + 2, 9, 9);
        ctx.fillStyle = colors.muted;
        const lbl = this.progressIndex !== null ? 'Altitud (restante resaltada)' : 'Altitud (m)';
        ctx.fillText(lbl, lx + 13, ly);
        lx += ctx.measureText(lbl).width + 24;
      }
      if (this.mode === 'both' || this.mode === 'speed') {
        ctx.fillStyle = colors.teal;
        ctx.fillRect(lx, ly + 5, 11, 3);
        ctx.fillStyle = colors.muted;
        ctx.fillText('Velocidad (km/h)', lx + 15, ly);
      }
      if (this.mode === 'hr') {
        ctx.fillStyle = colors.heart;
        ctx.fillRect(lx, ly + 4, 12, 3.5);
        ctx.fillStyle = colors.heart;
        ctx.fillText(`❤️ Pulsaciones · Media ${stats.avgHr} lpm · Máx ${stats.maxHr} lpm`, lx + 16, ly);
      }

      ctx.restore();
    }

    _drawHrLine(ctx, pts, xOf, yHr, pad, plotH, colors, stats) {
      const hrPts = pts.filter((p) => Number.isFinite(p.hr));
      if (hrPts.length < 2) return;
      const bottomY = pad.top + plotH;

      // Soft crimson gradient area under HR curve
      ctx.beginPath();
      ctx.moveTo(xOf(hrPts[0].distKm), bottomY);
      for (let i = 0; i < hrPts.length; i++) {
        ctx.lineTo(xOf(hrPts[i].distKm), yHr(hrPts[i].hr));
      }
      ctx.lineTo(xOf(hrPts[hrPts.length - 1].distKm), bottomY);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, pad.top, 0, bottomY);
      grad.addColorStop(0, 'rgba(225, 29, 72, 0.28)');
      grad.addColorStop(1, 'rgba(225, 29, 72, 0.02)');
      ctx.fillStyle = grad;
      ctx.fill();

      // Avg HR dashed reference line
      if (stats && Number.isFinite(stats.avgHr)) {
        const yAvg = yHr(stats.avgHr);
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(225, 29, 72, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(pad.left, yAvg);
        ctx.lineTo(pad.left + (xOf(hrPts[hrPts.length - 1].distKm) - pad.left), yAvg);
        ctx.stroke();
        ctx.restore();
      }

      // Main HR stroke
      ctx.beginPath();
      for (let i = 0; i < hrPts.length; i++) {
        const x = xOf(hrPts[i].distKm);
        const y = yHr(hrPts[i].hr);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = colors.heart;
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    _drawElevationArea(ctx, pts, xOf, yEle, pad, plotH, colors) {
      const bottomY = pad.top + plotH;
      const splitIdx = this.progressIndex;

      const buildAreaPath = (startI, endI) => {
        ctx.beginPath();
        ctx.moveTo(xOf(pts[startI].distKm), bottomY);
        for (let i = startI; i <= endI; i++) {
          ctx.lineTo(xOf(pts[i].distKm), yEle(pts[i].ele));
        }
        ctx.lineTo(xOf(pts[endI].distKm), bottomY);
        ctx.closePath();
      };

      const buildStrokePath = (startI, endI) => {
        ctx.beginPath();
        for (let i = startI; i <= endI; i++) {
          const x = xOf(pts[i].distKm);
          const y = yEle(pts[i].ele);
          if (i === startI) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      };

      if (splitIdx !== null && splitIdx > 0 && splitIdx < pts.length - 1) {
        // Completed portion (muted)
        buildAreaPath(0, splitIdx);
        ctx.fillStyle = colors.isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.14)';
        ctx.fill();
        buildStrokePath(0, splitIdx);
        ctx.strokeStyle = colors.muted;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Remaining portion ("Alturas que quedan" — prominent terracotta/pine)
        buildAreaPath(splitIdx, pts.length - 1);
        const gradRem = ctx.createLinearGradient(0, pad.top, 0, bottomY);
        gradRem.addColorStop(0, colors.isDark ? 'rgba(234, 123, 82, 0.42)' : 'rgba(200, 90, 50, 0.34)');
        gradRem.addColorStop(1, 'rgba(200, 90, 50, 0.03)');
        ctx.fillStyle = gradRem;
        ctx.fill();

        buildStrokePath(splitIdx, pts.length - 1);
        ctx.strokeStyle = colors.ochre;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else {
        // Full elevation profile
        buildAreaPath(0, pts.length - 1);
        const grad = ctx.createLinearGradient(0, pad.top, 0, bottomY);
        grad.addColorStop(0, colors.isDark ? 'rgba(52, 168, 133, 0.38)' : 'rgba(27, 94, 75, 0.28)');
        grad.addColorStop(1, 'rgba(27, 94, 75, 0.02)');
        ctx.fillStyle = grad;
        ctx.fill();

        if (this.mode === 'elevation') {
          // Color-coded slope segments
          for (let i = 1; i < pts.length; i++) {
            const g = pts[i].grade;
            ctx.beginPath();
            ctx.moveTo(xOf(pts[i - 1].distKm), yEle(pts[i - 1].ele));
            ctx.lineTo(xOf(pts[i].distKm), yEle(pts[i].ele));
            ctx.strokeStyle = g > 5 ? colors.ochre : g > 2 ? colors.amber : colors.pine;
            ctx.lineWidth = 2.4;
            ctx.stroke();
          }
        } else {
          buildStrokePath(0, pts.length - 1);
          ctx.strokeStyle = colors.pine;
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }
      }
    }

    _drawSpeedLine(ctx, pts, xOf, ySpd, pad, plotH, colors, stats) {
      const bottomY = pad.top + plotH;

      if (this.mode === 'speed') {
        ctx.beginPath();
        ctx.moveTo(xOf(pts[0].distKm), bottomY);
        for (let i = 0; i < pts.length; i++) {
          ctx.lineTo(xOf(pts[i].distKm), ySpd(pts[i].speedKmh));
        }
        ctx.lineTo(xOf(pts[pts.length - 1].distKm), bottomY);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, pad.top, 0, bottomY);
        grad.addColorStop(0, colors.isDark ? 'rgba(56, 189, 248, 0.35)' : 'rgba(14, 116, 144, 0.25)');
        grad.addColorStop(1, 'rgba(14, 116, 144, 0.02)');
        ctx.fillStyle = grad;
        ctx.fill();

        // Average speed reference line
        const avgY = ySpd(stats.avgSpeedKmh);
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = colors.amber;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(pad.left, avgY);
        ctx.lineTo(pad.left + (xOf(stats.distanceKm) - pad.left), avgY);
        ctx.stroke();
        ctx.restore();
      }

      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const x = xOf(pts[i].distKm);
        const y = ySpd(pts[i].speedKmh);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = colors.teal;
      ctx.lineWidth = this.mode === 'speed' ? 2.2 : 1.7;
      ctx.stroke();
    }

    _roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  global.TelemetryChart = TelemetryChart;
})(window);
