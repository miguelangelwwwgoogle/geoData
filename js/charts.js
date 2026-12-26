/* ==========================================================================
   High-DPI Interactive Telemetry Chart Engine (Elevation, Speed, Slope)
   Supports live "Recorrido vs Alturas que quedan" split & Map Hover Sync
   ========================================================================== */

(function (global) {
  'use strict';

  const ZOOM_STEPS = [1, 1.5, 2, 3, 4, 6, 8, 12, 16];

  class TelemetryChart {
    constructor(canvas, tooltipEl, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.tooltipEl = tooltipEl;
      this.onHover = options.onHover || null;
      this.onLeave = options.onLeave || null;
      this.onClickPoint = options.onClickPoint || null;
      this.onZoomChange = options.onZoomChange || null;

      this.mode = 'elevation'; // 'elevation' | 'speed' | 'hr' (legacy 'both' still supported)
      this.activity = 'senderismo';
      this.overlays = { speed: false, gap: false, hr: false };
      this.analyzed = null;
      this.poiMarkers = []; // [{ distKm, ele, icon, name, color }]
      this.progressIndex = null; // integer index while following
      this.hoverIndex = null;
      this._tooltipPinned = false;
      this._themeCache = null;
      this._themeKey = '';
      this._resizeRaf = null;
      this._pinchStartDist = null;
      this._pinchStartZoom = 1;
      this._pinchAnchorKm = 0;

      // Zoom & Pan state
      this.zoomLevel = 1;
      this.viewStartKm = 0;
      this.viewEndKm = 0;
      this.lastCursorDistKm = null;
      this._isDragging = false;
      this._lastClientX = null;
      this._edgePanDir = 0;
      this._edgePanSpeed = 0;
      this._edgePanRaf = null;
      this._edgePanLastTs = 0;

      // Dynamic padding updated inside render() for mobile 360x800 width efficiency
      this.pad = { top: 20, right: 12, bottom: 32, left: 48 };
      this._bindEvents();
      this._observeResize();
    }

    setMode(mode) {
      this.mode = mode;
      this.render();
    }

    setActivity(activity) {
      this.activity = String(activity || 'senderismo').toLowerCase();
      this.render();
    }

    setOverlays(next = {}) {
      this.overlays = {
        speed: Boolean(next.speed),
        gap: Boolean(next.gap),
        hr: Boolean(next.hr)
      };
      this.render();
    }

    invalidateThemeCache() {
      this._themeCache = null;
      this._themeKey = '';
    }

    _usePaceUnits() {
      return this.activity === 'correr' || this.activity === 'senderismo';
    }

    _fmtRate(speedKmh) {
      if (!Number.isFinite(speedKmh) || speedKmh <= 0.3) return '—';
      if (this._usePaceUnits()) {
        const secKm = Math.round(3600 / speedKmh);
        if (secKm > 7200) return '—';
        return `${Math.floor(secKm / 60)}:${String(secKm % 60).padStart(2, '0')}/km`;
      }
      return `${speedKmh.toFixed(1)} km/h`;
    }

    _getMaxDist() {
      return Math.max(0.05, (this.analyzed && this.analyzed.stats && this.analyzed.stats.distanceKm) || 0.05);
    }

    _getViewBounds() {
      const maxDist = this._getMaxDist();
      if (this.zoomLevel <= 1 || this.viewEndKm <= this.viewStartKm) {
        return { startKm: 0, endKm: maxDist, spanKm: maxDist };
      }
      const span = Math.max(maxDist / 16, Math.min(maxDist, this.viewEndKm - this.viewStartKm));
      const start = Math.max(0, Math.min(maxDist - span, this.viewStartKm));
      return { startKm: start, endKm: start + span, spanKm: span };
    }

    _notifyZoomChange() {
      if (this.onZoomChange) this.onZoomChange(this.zoomLevel);
    }

    getZoomLevel() {
      return this.zoomLevel;
    }

    _getZoomAnchorKm() {
      const pts = (this.analyzed && this.analyzed.points) || [];
      if (this.hoverIndex !== null && pts[this.hoverIndex]) {
        return pts[this.hoverIndex].distKm;
      }
      if (Number.isFinite(this.lastCursorDistKm)) {
        return Math.max(0, Math.min(this._getMaxDist(), this.lastCursorDistKm));
      }
      if (this.progressIndex !== null && pts[this.progressIndex]) {
        return pts[this.progressIndex].distKm;
      }
      const vb = this._getViewBounds();
      return (vb.startKm + vb.endKm) / 2;
    }

    _applyZoomAround(nextZoom, anchorKm) {
      const maxDist = this._getMaxDist();
      const clampedZoom = Math.max(1, Math.min(16, nextZoom));
      this.zoomLevel = clampedZoom;
      if (clampedZoom <= 1) {
        this.viewStartKm = 0;
        this.viewEndKm = maxDist;
      } else {
        const vb = this._getViewBounds();
        const rel = vb.spanKm > 0 && anchorKm >= vb.startKm && anchorKm <= vb.endKm
          ? (anchorKm - vb.startKm) / vb.spanKm
          : 0.5;
        const newSpan = maxDist / clampedZoom;
        let start = anchorKm - rel * newSpan;
        start = Math.max(0, Math.min(maxDist - newSpan, start));
        this.viewStartKm = start;
        this.viewEndKm = start + newSpan;
      }
      this.lastCursorDistKm = anchorKm;
      this.render();
      this._notifyZoomChange();
    }

    zoomIn() {
      if (!this.analyzed || !this.analyzed.points || this.analyzed.points.length < 2) return;
      const anchor = this._getZoomAnchorKm();
      const next = ZOOM_STEPS.find((z) => z > this.zoomLevel + 0.01) || ZOOM_STEPS[ZOOM_STEPS.length - 1];
      this._applyZoomAround(next, anchor);
    }

    zoomOut() {
      if (!this.analyzed || !this.analyzed.points || this.analyzed.points.length < 2) return;
      const anchor = this._getZoomAnchorKm();
      let prev = 1;
      for (let i = ZOOM_STEPS.length - 1; i >= 0; i--) {
        if (ZOOM_STEPS[i] < this.zoomLevel - 0.01) {
          prev = ZOOM_STEPS[i];
          break;
        }
      }
      this._applyZoomAround(prev, anchor);
    }

    resetZoom() {
      this._stopEdgePan();
      this.zoomLevel = 1;
      const maxDist = this._getMaxDist();
      this.viewStartKm = 0;
      this.viewEndKm = maxDist;
      this.render();
      this._notifyZoomChange();
    }

    setData(analyzed, pois = [], progressIndex = null) {
      this._stopEdgePan();
      this.analyzed = analyzed;
      this.progressIndex = progressIndex;
      this.hoverIndex = null;
      this.lastCursorDistKm = null;
      this.zoomLevel = 1;
      this.viewStartKm = 0;
      this.viewEndKm = this._getMaxDist();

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
      this._notifyZoomChange();
    }

    setProgressIndex(idx) {
      if (this.progressIndex === idx) return;
      this.progressIndex = idx;
      if (document.hidden || this._progressRaf) return;
      this._progressRaf = requestAnimationFrame(() => {
        this._progressRaf = null;
        if (!document.hidden) this.render();
      });
    }

    _observeResize() {
      const schedule = () => {
        if (this._resizeRaf !== null) return;
        this._resizeRaf = requestAnimationFrame(() => {
          this._resizeRaf = null;
          this.render();
        });
      };
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(schedule);
        ro.observe(this.canvas.parentElement);
      } else {
        window.addEventListener('resize', schedule);
      }
    }

    _findIndexByDist(targetDist) {
      const pts = (this.analyzed && this.analyzed.points) || [];
      if (pts.length < 2) return 0;
      let lo = 0;
      let hi = pts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (pts[mid].distKm < targetDist) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    }

    _updateCursorFromClientX(clientX, allowEdgePan = false) {
      if (!this.analyzed || !this.analyzed.points || this.analyzed.points.length < 2) return;
      const rect = this.canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const plotW = rect.width - this.pad.left - this.pad.right;
      if (plotW <= 10) return;

      const rawRatio = (x - this.pad.left) / plotW;
      const ratio = Math.max(0, Math.min(1, rawRatio));
      const vb = this._getViewBounds();
      const targetDist = vb.startKm + ratio * vb.spanKm;

      const idx = this._findIndexByDist(targetDist);
      this.hoverIndex = idx;
      const pt = this.analyzed.points[idx];
      this.lastCursorDistKm = pt.distKm;
      this._updateTooltip(pt);
      this.render();
      if (this.onHover) this.onHover(pt);

      // Edge auto-pan while dragging in zoom mode so user can smoothly advance/rewind past viewport edges
      if (allowEdgePan && this.zoomLevel > 1) {
        const EDGE_ZONE = 0.15;
        if (rawRatio <= EDGE_ZONE) {
          const intensity = Math.min(1.5, Math.max(0.25, (EDGE_ZONE - rawRatio) / EDGE_ZONE));
          this._edgePanDir = -1;
          this._edgePanSpeed = intensity;
          this._ensureEdgePanLoop();
        } else if (rawRatio >= 1 - EDGE_ZONE) {
          const intensity = Math.min(1.5, Math.max(0.25, (rawRatio - (1 - EDGE_ZONE)) / EDGE_ZONE));
          this._edgePanDir = 1;
          this._edgePanSpeed = intensity;
          this._ensureEdgePanLoop();
        } else {
          this._stopEdgePan();
        }
      } else {
        this._stopEdgePan();
      }
    }

    _ensureEdgePanLoop() {
      if (this._edgePanRaf !== null) return;
      this._edgePanLastTs = performance.now();
      const step = (now) => {
        if (!this._isDragging || this._edgePanDir === 0 || this.zoomLevel <= 1) {
          this._stopEdgePan();
          return;
        }
        const dt = Math.min(0.06, Math.max(0.008, (now - this._edgePanLastTs) / 1000));
        this._edgePanLastTs = now;
        const maxDist = this._getMaxDist();
        const vb = this._getViewBounds();
        const deltaKm = this._edgePanDir * vb.spanKm * (0.65 * this._edgePanSpeed) * dt;
        const nextStart = Math.max(0, Math.min(maxDist - vb.spanKm, vb.startKm + deltaKm));
        if (Math.abs(nextStart - vb.startKm) > 1e-6) {
          this.viewStartKm = nextStart;
          this.viewEndKm = nextStart + vb.spanKm;
          if (this._lastClientX !== null) {
            // Re-sample cursor at current finger position without recursively re-starting loop
            const rect = this.canvas.getBoundingClientRect();
            const plotW = rect.width - this.pad.left - this.pad.right;
            const ratio = Math.max(0, Math.min(1, (this._lastClientX - rect.left - this.pad.left) / Math.max(10, plotW)));
            const targetDist = this.viewStartKm + ratio * vb.spanKm;
            const idx = this._findIndexByDist(targetDist);
            this.hoverIndex = idx;
            const pt = this.analyzed.points[idx];
            this.lastCursorDistKm = pt.distKm;
            this._updateTooltip(pt);
            if (this.onHover) this.onHover(pt);
          }
          this.render();
        }
        this._edgePanRaf = requestAnimationFrame(step);
      };
      this._edgePanRaf = requestAnimationFrame(step);
    }

    _stopEdgePan() {
      this._edgePanDir = 0;
      this._edgePanSpeed = 0;
      if (this._edgePanRaf !== null) {
        cancelAnimationFrame(this._edgePanRaf);
        this._edgePanRaf = null;
      }
    }

    _bindEvents() {
      this.canvas.addEventListener('mousedown', (e) => {
        this._isDragging = true;
        this._lastClientX = e.clientX;
        this._updateCursorFromClientX(e.clientX, true);
      });

      this.canvas.addEventListener('mousemove', (e) => {
        this._lastClientX = e.clientX;
        const pressed = (e.buttons & 1) !== 0;
        if (!pressed) this._isDragging = false;
        this._updateCursorFromClientX(e.clientX, pressed || this.zoomLevel > 1);
      });

      window.addEventListener('mouseup', () => {
        if (this._isDragging) {
          this._isDragging = false;
          this._stopEdgePan();
        }
      });

      const touchDist = (t0, t1) => Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

      this.canvas.addEventListener(
        'touchstart',
        (e) => {
          if (e.touches.length === 2 && this.analyzed && this.analyzed.points && this.analyzed.points.length >= 2) {
            this._isDragging = false;
            this._stopEdgePan();
            this._pinchStartDist = Math.max(12, touchDist(e.touches[0], e.touches[1]));
            this._pinchStartZoom = this.zoomLevel;
            const rect = this.canvas.getBoundingClientRect();
            const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
            const plotW = Math.max(10, rect.width - this.pad.left - this.pad.right);
            const ratio = Math.max(0, Math.min(1, (midX - rect.left - this.pad.left) / plotW));
            const vb = this._getViewBounds();
            this._pinchAnchorKm = vb.startKm + ratio * vb.spanKm;
          } else if (e.touches.length === 1) {
            this._pinchStartDist = null;
            this._isDragging = true;
            this._tooltipPinned = true;
            this._lastClientX = e.touches[0].clientX;
            this._updateCursorFromClientX(e.touches[0].clientX, true);
          }
        },
        { passive: true }
      );

      this.canvas.addEventListener(
        'touchmove',
        (e) => {
          if (e.touches.length === 2 && this._pinchStartDist) {
            if (e.cancelable) e.preventDefault();
            const d = Math.max(12, touchDist(e.touches[0], e.touches[1]));
            const scale = d / this._pinchStartDist;
            this._applyZoomAround(this._pinchStartZoom * scale, this._pinchAnchorKm);
            return;
          }
          if (e.touches.length === 1) {
            if (this.zoomLevel > 1 && e.cancelable) e.preventDefault();
            this._isDragging = true;
            this._tooltipPinned = true;
            this._lastClientX = e.touches[0].clientX;
            this._updateCursorFromClientX(e.touches[0].clientX, true);
          }
        },
        { passive: false }
      );

      const clearHover = (force = false) => {
        this._isDragging = false;
        this._lastClientX = null;
        this._pinchStartDist = null;
        this._stopEdgePan();
        if (!force && this._tooltipPinned) {
          // Keep cursor & tooltip visible after lifting finger on mobile
          return;
        }
        this._tooltipPinned = false;
        // Keep lastCursorDistKm so tapping + zooms right where the cursor was!
        this.hoverIndex = null;
        if (this.tooltipEl) this.tooltipEl.classList.remove('visible');
        this.render();
        if (this.onLeave) this.onLeave();
      };

      this.canvas.addEventListener('mouseleave', () => clearHover(true));
      this.canvas.addEventListener('touchend', (e) => {
        if (e.touches && e.touches.length > 0) return;
        clearHover(false);
      });
      this.canvas.addEventListener('touchcancel', () => clearHover(false));
      document.addEventListener('pointerdown', (e) => {
        if (!this._tooltipPinned) return;
        if (e.target === this.canvas || (this.tooltipEl && this.tooltipEl.contains(e.target))) return;
        clearHover(true);
      });
      if (this.tooltipEl) {
        this.tooltipEl.addEventListener('click', () => clearHover(true));
      }
      this.canvas.addEventListener('click', () => {
        if (this.hoverIndex !== null && this.analyzed && this.onClickPoint) {
          this.onClickPoint(this.analyzed.points[this.hoverIndex]);
        }
      });
    }

    _computeGapSpeedAt(pt) {
      if (!pt) return 0;
      const spd = Number(pt.speedKmh) || 0;
      if (spd <= 0.3) return 0;
      const g = Math.max(-0.35, Math.min(0.35, (Number(pt.grade) || 0) / 100));
      if (this.activity === 'bici') return Math.min(95, spd * (1 + Math.max(0, g) * 4.5));
      if (global.GeoDataSegments && typeof global.GeoDataSegments.minettiGapFactor === 'function') {
        return Math.min(95, spd * global.GeoDataSegments.minettiGapFactor(g));
      }
      const cGrade = 155.4 * Math.pow(g, 5) - 30.4 * Math.pow(g, 4) - 43.3 * Math.pow(g, 3) + 46.3 * Math.pow(g, 2) + 19.5 * g + 3.6;
      return Math.min(95, spd * Math.max(0.55, Math.min(3.4, cGrade / 3.6)));
    }

    _updateTooltip(pt) {
      if (!this.tooltipEl || !pt) return;
      const gradeSign = pt.grade > 0 ? '+' : '';
      const hrChip = Number.isFinite(pt.hr)
        ? `<span class="mono" style="color:#e11d48;font-weight:700">❤️ ${pt.hr} lpm</span>`
        : '';
      const gapSpd = this._computeGapSpeedAt(pt);
      const gapChip = (this.overlays.gap && gapSpd > 0.3)
        ? `<span class="mono" style="color:#a855f7;font-weight:700">GAP ${this._fmtRate(gapSpd)}</span>`
        : '';
      this.tooltipEl.innerHTML = `
        <span class="mono"><strong>${pt.distKm.toFixed(2)} km</strong></span>
        <span class="mono">⛰ ${pt.ele.toFixed(0)} m (${gradeSign}${pt.grade.toFixed(1)}%)</span>
        <span class="mono">⚡ ${this._fmtRate(pt.speedKmh)}</span>
        ${gapChip}
        ${hrChip}
        <span class="mono" style="color:var(--accent-ochre)">Queda: +${pt.remAscentM} m</span>
      `;
      this.tooltipEl.classList.add('visible');
    }

    _getThemeColors() {
      const theme = document.documentElement.getAttribute('data-theme') || 'light';
      if (this._themeCache && this._themeKey === theme) return this._themeCache;
      const style = getComputedStyle(document.documentElement);
      const isDark = theme === 'dark';
      this._themeKey = theme;
      this._themeCache = {
        isDark,
        ink: style.getPropertyValue('--ink-primary').trim() || '#18231f',
        muted: style.getPropertyValue('--ink-muted').trim() || '#76857f',
        grid: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(24,35,31,0.08)',
        pine: style.getPropertyValue('--accent-pine').trim() || '#1b5e4b',
        teal: style.getPropertyValue('--accent-teal').trim() || '#0e7490',
        ochre: style.getPropertyValue('--accent-ochre').trim() || '#c85a32',
        amber: style.getPropertyValue('--accent-amber').trim() || '#b45309',
        gap: '#a855f7',
        heart: '#e11d48',
        surface: style.getPropertyValue('--bg-surface').trim() || '#ffffff'
      };
      return this._themeCache;
    }

    _downsampleMinMax(pts, viewStart, viewEnd, maxBuckets, valKey) {
      let lo = 0;
      let hi = pts.length - 1;
      while (lo < hi && pts[lo].distKm < viewStart) lo++;
      if (lo > 0) lo--;
      while (hi > lo && pts[hi].distKm > viewEnd) hi--;
      if (hi < pts.length - 1) hi++;
      const count = hi - lo + 1;
      if (count <= maxBuckets * 2) return pts.slice(lo, hi + 1);
      const bucketSize = count / maxBuckets;
      const out = [];
      for (let b = 0; b < maxBuckets; b++) {
        const start = lo + Math.floor(b * bucketSize);
        const end = Math.min(hi + 1, lo + Math.floor((b + 1) * bucketSize));
        if (start >= end) continue;
        let minP = pts[start];
        let maxP = pts[start];
        let minV = Number(minP[valKey]) || 0;
        let maxV = minV;
        let minIdx = start;
        let maxIdx = start;
        for (let i = start + 1; i < end; i++) {
          const p = pts[i];
          const v = Number(p[valKey]) || 0;
          if (v < minV) { minV = v; minP = p; minIdx = i; }
          if (v > maxV) { maxV = v; maxP = p; maxIdx = i; }
        }
        if (minIdx <= maxIdx) {
          out.push(minP);
          if (maxIdx !== minIdx) out.push(maxP);
        } else {
          out.push(maxP);
          out.push(minP);
        }
      }
      if (out[out.length - 1] !== pts[hi]) out.push(pts[hi]);
      return out;
    }

    render() {
      if (document.hidden) return;
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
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
      const hasAnyStats = Boolean(this.analyzed && this.analyzed.points && this.analyzed.points.length >= 2);
      const preStats = hasAnyStats ? this.analyzed.stats : {};
      const showOvSpeed = Boolean(this.mode === 'elevation' && this.overlays.speed);
      const showOvGap = Boolean(this.mode === 'elevation' && this.overlays.gap);
      const showOvHr = Boolean(this.mode === 'elevation' && this.overlays.hr && preStats.hasHr);
      const hasRightAxis = Boolean(this.mode === 'both' || this.mode === 'hr' || showOvSpeed || showOvGap || showOvHr);
      const isNarrow = cssW < 430;
      const pad = {
        top: 20,
        right: hasRightAxis ? (isNarrow ? 34 : 44) : (isNarrow ? 10 : 14),
        bottom: 30,
        left: isNarrow ? 42 : 58
      };
      this.pad = pad;
      const plotW = Math.max(40, cssW - pad.left - pad.right);
      const plotH = Math.max(40, cssH - pad.top - pad.bottom);

      if (!hasAnyStats) {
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
      const vb = this._getViewBounds();
      const viewStart = vb.startKm;
      const viewEnd = vb.endKm;
      const viewSpan = Math.max(0.01, vb.spanKm);

      if (this.mode === 'hr' && !stats.hasHr) {
        ctx.fillStyle = colors.muted;
        ctx.font = '600 12.5px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Esta ruta aún no tiene pulsaciones. Conecta tu sensor BLE o fusiona datos en «Ruta → ❤️ Salud».', cssW / 2, cssH / 2);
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

      const xOf = (distKm) => pad.left + ((distKm - viewStart) / viewSpan) * plotW;
      const yEle = (ele) => pad.top + plotH - ((ele - minEle) / Math.max(1, maxEle - minEle)) * plotH;
      const ySpd = (spd) => pad.top + plotH - (Math.min(maxSpd, Math.max(0, spd)) / maxSpd) * plotH;
      const yHr = (hr) => pad.top + plotH - ((hr - minHr) / Math.max(10, maxHr - minHr)) * plotH;

      // 1. Horizontal Gridlines + Axis Labels
      const yTicks = 4;
      ctx.font = '500 9.5px "JetBrains Mono", monospace';
      for (let i = 0; i <= yTicks; i++) {
        const frac = i / yTicks;
        const y = pad.top + plotH - frac * plotH;
        ctx.strokeStyle = colors.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(pad.left + plotW, y);
        ctx.stroke();

        // Left axis (Elevation, Speed/Pace or HR)
        ctx.fillStyle = this.mode === 'hr' ? colors.heart : colors.muted;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        if (this.mode === 'speed') {
          const v = frac * maxSpd;
          const lbl = this._usePaceUnits() && v > 0.5 ? this._fmtRate(v).replace('/km', '') : `${Math.round(v)}${isNarrow ? '' : ' km/h'}`;
          ctx.fillText(lbl, pad.left - 5, y);
        } else if (this.mode === 'hr') {
          const v = Math.round(minHr + frac * (maxHr - minHr));
          ctx.fillText(isNarrow ? String(v) : `${v} lpm`, pad.left - 5, y);
        } else {
          const v = Math.round(minEle + frac * (maxEle - minEle));
          ctx.fillText(isNarrow ? `${v}m` : `${v} m`, pad.left - 5, y);
        }

        // Right axis (Overlay metric, Speed when mode === 'both', Elevation when mode === 'hr')
        if (this.mode === 'both' || showOvSpeed || showOvGap) {
          if (showOvHr && !showOvSpeed && !showOvGap) {
            const hv = Math.round(minHr + frac * (maxHr - minHr));
            ctx.fillStyle = colors.heart;
            ctx.textAlign = 'left';
            ctx.fillText(String(hv), pad.left + plotW + 4, y);
          } else {
            const sv = frac * maxSpd;
            ctx.fillStyle = showOvGap && !showOvSpeed ? colors.gap : colors.teal;
            ctx.textAlign = 'left';
            const lbl = this._usePaceUnits() && sv > 0.5 ? this._fmtRate(sv).replace('/km', '') : `${Math.round(sv)}`;
            ctx.fillText(lbl, pad.left + plotW + 4, y);
          }
        } else if (showOvHr) {
          const hv = Math.round(minHr + frac * (maxHr - minHr));
          ctx.fillStyle = colors.heart;
          ctx.textAlign = 'left';
          ctx.fillText(String(hv), pad.left + plotW + 4, y);
        } else if (this.mode === 'hr') {
          const ev = Math.round(minEle + frac * (maxEle - minEle));
          ctx.fillStyle = colors.muted;
          ctx.textAlign = 'left';
          ctx.fillText(`${ev}m`, pad.left + plotW + 4, y);
        }
      }

      // X-axis distance ticks (reflect zoomed window!)
      const xTicks = Math.min(8, Math.max(3, Math.floor(plotW / 72)));
      const dec = viewSpan < 2 ? 2 : 1;
      ctx.fillStyle = colors.muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i <= xTicks; i++) {
        const d = viewStart + (i / xTicks) * viewSpan;
        const x = xOf(d);
        ctx.fillText(d.toFixed(dec) + (isNarrow ? '' : ' km'), x, pad.top + plotH + 4);
      }

      // Subtle zoom viewport indicator bar at top of X-axis when zoomed > 1x
      if (this.zoomLevel > 1) {
        const barY = pad.top + plotH + 1;
        ctx.fillStyle = colors.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(24,35,31,0.08)';
        ctx.fillRect(pad.left, barY, plotW, 2.5);
        const segX = pad.left + (viewStart / maxDist) * plotW;
        const segW = Math.max(10, (viewSpan / maxDist) * plotW);
        ctx.fillStyle = colors.pine;
        ctx.fillRect(segX, barY, segW, 2.5);
      }

      // Clip plotted curves, POIs & markers strictly inside the plot box
      ctx.save();
      ctx.beginPath();
      ctx.rect(pad.left, pad.top - 2, plotW, plotH + 4);
      ctx.clip();

      // 2. Draw Primary & Overlay Series (downsampled preserving min/max peaks on dense tracks)
      const maxBuckets = Math.max(120, Math.round(plotW));
      if (this.mode === 'both' || this.mode === 'elevation') {
        const eleDrawPts = this._downsampleMinMax(pts, viewStart, viewEnd, maxBuckets, 'ele');
        this._drawElevationArea(ctx, eleDrawPts, xOf, yEle, pad, plotH, colors);
      }

      if (this.mode === 'both' || this.mode === 'speed' || showOvSpeed) {
        const spdDrawPts = this._downsampleMinMax(pts, viewStart, viewEnd, maxBuckets, 'speedKmh');
        this._drawSpeedLine(ctx, spdDrawPts, xOf, ySpd, pad, plotH, colors, stats);
      }

      if (showOvGap) {
        const gapDrawPts = this._downsampleMinMax(pts, viewStart, viewEnd, maxBuckets, 'speedKmh');
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < gapDrawPts.length; i++) {
          const gp = gapDrawPts[i];
          const gs = this._computeGapSpeedAt(gp);
          if (gs <= 0.3) continue;
          const x = xOf(gp.distKm);
          const y = ySpd(gs);
          if (!started) { ctx.moveTo(x, y); started = true; }
          else ctx.lineTo(x, y);
        }
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = colors.gap;
        ctx.lineWidth = 1.9;
        ctx.stroke();
        ctx.restore();
      }

      if (this.mode === 'hr' || showOvHr) {
        const hrDrawPts = this._downsampleMinMax(pts, viewStart, viewEnd, maxBuckets, 'hr');
        if (this.mode === 'hr') {
          const eleDrawPts = this._downsampleMinMax(pts, viewStart, viewEnd, maxBuckets, 'ele');
          this._drawElevationArea(ctx, eleDrawPts, xOf, yEle, pad, plotH, { ...colors, pine: colors.muted });
        }
        this._drawHrLine(ctx, hrDrawPts, xOf, yHr, pad, plotH, colors, stats, showOvHr && this.mode === 'elevation');
      }

      // 3. Draw POI markers on the elevation profile
      if (this.mode !== 'speed' && this.mode !== 'hr' && this.poiMarkers.length > 0) {
        for (const pm of this.poiMarkers) {
          if (pm.distKm < viewStart || pm.distKm > viewEnd) continue;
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
        if (cur.distKm >= viewStart && cur.distKm <= viewEnd) {
          const cx = xOf(cur.distKm);
          const cy =
            this.mode === 'speed'
              ? ySpd(cur.speedKmh)
              : this.mode === 'hr' && Number.isFinite(cur.hr)
                ? yHr(cur.hr)
                : yEle(cur.ele);

          ctx.save();
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = colors.ochre;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cx, pad.top);
          ctx.lineTo(cx, pad.top + plotH);
          ctx.stroke();
          ctx.restore();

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

          const tagText =
            this.mode === 'hr' && Number.isFinite(cur.hr)
              ? `❤️ ${cur.hr} lpm · ${(maxDist - cur.distKm).toFixed(1)} km`
              : `Quedan +${cur.remAscentM}m · ${(maxDist - cur.distKm).toFixed(1)} km`;
          ctx.font = '700 10px "JetBrains Mono", monospace';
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
      }

      // 5. Hover / Active Cursor Crosshair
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
        if (this.mode === 'both' || this.mode === 'speed' || showOvSpeed) {
          ctx.beginPath();
          ctx.arc(hx, ySpd(hp.speedKmh), 4, 0, Math.PI * 2);
          ctx.fillStyle = colors.teal;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        if ((this.mode === 'hr' || showOvHr) && Number.isFinite(hp.hr)) {
          ctx.beginPath();
          ctx.arc(hx, yHr(hp.hr), 4.8, 0, Math.PI * 2);
          ctx.fillStyle = colors.heart;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
      }

      ctx.restore(); // End plot area clip

      // 6. Compact top-left legend
      ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      let lx = pad.left + 4;
      const ly = 4;
      if (this.mode === 'both' || this.mode === 'elevation') {
        ctx.fillStyle = colors.pine;
        ctx.fillRect(lx, ly + 2, 8, 8);
        ctx.fillStyle = colors.muted;
        const lbl = isNarrow ? 'Alt' : (this.progressIndex !== null ? 'Altitud (restante resaltada)' : 'Altitud (m)');
        ctx.fillText(lbl, lx + 11, ly);
        lx += ctx.measureText(lbl).width + 18;
      }
      if (this.mode === 'both' || this.mode === 'speed' || showOvSpeed) {
        ctx.fillStyle = colors.teal;
        ctx.fillRect(lx, ly + 4, 10, 3);
        ctx.fillStyle = colors.muted;
        const lbl = this._usePaceUnits() ? (isNarrow ? 'Ritmo' : 'Ritmo (min/km)') : (isNarrow ? 'Vel' : 'Velocidad (km/h)');
        ctx.fillText(lbl, lx + 13, ly);
        lx += ctx.measureText(lbl).width + 18;
      }
      if (showOvGap) {
        ctx.fillStyle = colors.gap;
        ctx.fillRect(lx, ly + 4, 10, 3);
        ctx.fillText('GAP', lx + 13, ly);
        lx += 40;
      }
      if (showOvHr) {
        ctx.fillStyle = colors.heart;
        ctx.fillRect(lx, ly + 4, 10, 3);
        ctx.fillText('FC', lx + 13, ly);
      }
      if (this.mode === 'hr') {
        ctx.fillStyle = colors.heart;
        ctx.fillRect(lx, ly + 4, 12, 3.5);
        ctx.fillStyle = colors.heart;
        ctx.fillText(
          isNarrow
            ? `❤️ ${stats.avgHr} / ${stats.maxHr} lpm`
            : `❤️ Pulsaciones · Media ${stats.avgHr} lpm · Máx ${stats.maxHr} lpm`,
          lx + 15,
          ly
        );
      }

      ctx.restore();
    }

    _drawHrLine(ctx, pts, xOf, yHr, pad, plotH, colors, stats, isOverlay = false) {
      const hrPts = pts.filter((p) => Number.isFinite(p.hr));
      if (hrPts.length < 2) return;
      const bottomY = pad.top + plotH;

      if (!isOverlay) {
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
      ctx.lineWidth = isOverlay ? 1.8 : 2.4;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    _drawElevationArea(ctx, pts, xOf, yEle, pad, plotH, colors) {
      if (!pts || pts.length < 2) return;
      const bottomY = pad.top + plotH;

      // Resolve progress split by distance (NOT raw original index, which breaks with zoom/downsampling)
      let splitIdx = null;
      if (
        this.progressIndex !== null &&
        this.analyzed &&
        Array.isArray(this.analyzed.points) &&
        this.analyzed.points[this.progressIndex]
      ) {
        const targetDistKm = this.analyzed.points[this.progressIndex].distKm;
        let idx = 0;
        for (let i = 0; i < pts.length; i++) {
          if (pts[i].distKm <= targetDistKm) idx = i;
          else break;
        }
        splitIdx = idx;
      }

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
          // Batched color-coded slope strokes (one stroke() per contiguous color run)
          let runColor = null;
          ctx.lineWidth = 2.4;
          for (let i = 1; i < pts.length; i++) {
            const g = pts[i].grade;
            const c = g > 5 ? colors.ochre : g > 2 ? colors.amber : colors.pine;
            const x0 = xOf(pts[i - 1].distKm);
            const y0 = yEle(pts[i - 1].ele);
            const x1 = xOf(pts[i].distKm);
            const y1 = yEle(pts[i].ele);
            if (c !== runColor) {
              if (runColor !== null) ctx.stroke();
              runColor = c;
              ctx.strokeStyle = c;
              ctx.beginPath();
              ctx.moveTo(x0, y0);
            }
            ctx.lineTo(x1, y1);
          }
          if (runColor !== null) ctx.stroke();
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
