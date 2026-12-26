/* ==========================================================================
   Automatic Deterministic Segment Engine for geoData (100% Client-Side)
   Splits any activity/route automatically without manual creation:
   1. Fixed distance intervals (250 / 500 / 1000 / 2000 / 5000 m)
   2. Deterministic slope-change regimes (Climb / Flat / Descent + Cat 1–4)
   3. Cross-session alignment over canonical [startKm, endKm] slices
   ========================================================================== */

(function (global) {
  'use strict';

  function minettiGapFactor(gradeRatio) {
    const g = Math.max(-0.35, Math.min(0.35, gradeRatio));
    const cGrade =
      155.4 * Math.pow(g, 5) -
      30.4 * Math.pow(g, 4) -
      43.3 * Math.pow(g, 3) +
      46.3 * Math.pow(g, 2) +
      19.5 * g +
      3.6;
    return Math.max(0.55, Math.min(3.4, cGrade / 3.6));
  }

  function formatPaceMinKm(speedKmh) {
    if (!Number.isFinite(speedKmh) || speedKmh <= 0.3) return '—';
    const secPerKm = Math.round(3600 / speedKmh);
    if (secPerKm > 7200) return '—';
    const m = Math.floor(secPerKm / 60);
    const s = secPerKm % 60;
    return `${m}:${String(s).padStart(2, '0')}/km`;
  }

  function ensureAnalyzed(analyzedOrTrack, activity = 'senderismo') {
    if (analyzedOrTrack && Array.isArray(analyzedOrTrack.points) && analyzedOrTrack.stats) {
      return analyzedOrTrack;
    }
    const raw = Array.isArray(analyzedOrTrack)
      ? analyzedOrTrack
      : analyzedOrTrack && Array.isArray(analyzedOrTrack.track)
        ? analyzedOrTrack.track
        : [];
    if (global.GPXEngine && typeof global.GPXEngine.analyzeTrack === 'function') {
      return global.GPXEngine.analyzeTrack(raw, activity || 'senderismo');
    }
    return { points: [], stats: { distanceKm: 0, ascentM: 0, descentM: 0 } };
  }

  function classifyClimbCategory(distKm, ascentM, avgGradePct) {
    if (distKm < 0.4 || ascentM < 30 || avgGradePct < 3.5) return null;
    // Simplified Fiets-like score adapted for amateur hiking/running/cycling
    const score = (ascentM * Math.max(1, avgGradePct)) / 100;
    if (score >= 45 || (ascentM >= 600 && avgGradePct >= 6)) return 'Cat. 1';
    if (score >= 24 || (ascentM >= 320 && avgGradePct >= 5)) return 'Cat. 2';
    if (score >= 11 || (ascentM >= 140 && avgGradePct >= 4)) return 'Cat. 3';
    if (score >= 4 || (ascentM >= 55 && avgGradePct >= 3.5)) return 'Cat. 4';
    return null;
  }

  function computeSliceMetrics(pts, hasRealTimes, startKm, endKm, activity, meta = {}) {
    const n = pts.length;
    if (n < 2 || endKm <= startKm + 0.005) return null;

    let startIdx = 0;
    let endIdx = n - 1;
    while (startIdx < n - 1 && (pts[startIdx].distKm || 0) < startKm) startIdx++;
    while (endIdx > startIdx && (pts[endIdx].distKm || 0) > endKm) endIdx--;

    let gainM = 0;
    let lossM = 0;
    let segTimeSec = 0;
    let movingSec = 0;
    let hrSum = 0;
    let hrW = 0;
    let maxHr = 0;
    let spdSum = 0;
    let spdW = 0;
    let eqFlatKm = 0;
    let midPt = null;
    const dMid = (startKm + endKm) / 2;
    let bestMidDiff = Infinity;

    const isBike = activity === 'bici';

    for (let i = 1; i < n; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const d0 = p0.distKm || 0;
      const d1 = p1.distKm || 0;
      if (d1 <= startKm || d0 >= endKm) continue;

      const segFullKm = Math.max(1e-6, d1 - d0);
      const ov0 = Math.max(d0, startKm);
      const ov1 = Math.min(d1, endKm);
      const frac = Math.max(0, Math.min(1, (ov1 - ov0) / segFullKm));
      if (frac <= 0) continue;

      const dm = segFullKm * frac * 1000;
      const dEle = ((Number(p1.ele) || 0) - (Number(p0.ele) || 0)) * frac;
      if (dEle > 0) gainM += dEle;
      else lossM += Math.abs(dEle);

      const g = dm > 1 ? Math.max(-0.35, Math.min(0.35, dEle / dm)) : 0;
      eqFlatKm += (dm / 1000) * (isBike ? 1 + Math.max(0, g) * 4.5 : minettiGapFactor(g));

      let localSpd = Number(p1.speedKmh) || 0;
      if (hasRealTimes && Number.isFinite(p1.time) && Number.isFinite(p0.time) && p1.time > p0.time) {
        const dt = ((p1.time - p0.time) / 1000) * frac;
        if (dt > 0 && dt < 3600) {
          segTimeSec += dt;
          const rawKmh = (dm / dt) * 3.6;
          if (rawKmh >= 0.4) movingSec += dt;
          if (rawKmh >= 0.3 && rawKmh < 120) localSpd = rawKmh;
          spdSum += localSpd * dt;
          spdW += dt;
        }
      } else {
        const fallbackSpd = Math.max(0.5, localSpd || (isBike ? 16 : activity === 'correr' ? 9 : 4.5));
        const estDt = dm / (fallbackSpd / 3.6);
        segTimeSec += estDt;
        movingSec += estDt;
        spdSum += fallbackSpd * estDt;
        spdW += estDt;
      }

      const hr1 = Number(p1.hr);
      if (Number.isFinite(hr1) && hr1 > 25 && hr1 < 245) {
        const w = hasRealTimes && Number.isFinite(p1.time) && Number.isFinite(p0.time) && p1.time > p0.time
          ? Math.min(30, Math.max(1, ((p1.time - p0.time) / 1000) * frac))
          : Math.max(1, dm);
        hrSum += hr1 * w;
        hrW += w;
        if (hr1 > maxHr) maxHr = Math.round(hr1);
      }

      const midD = (ov0 + ov1) / 2;
      const diff = Math.abs(midD - dMid);
      if (diff < bestMidDiff) {
        bestMidDiff = diff;
        midPt = p1;
      }
    }

    if (!midPt) {
      midPt = pts[Math.min(n - 1, Math.max(0, Math.round((startIdx + endIdx) / 2)))];
    }

    const distKm = Math.max(0.01, endKm - startKm);
    const effTime = movingSec > 1 ? movingSec : segTimeSec;
    const speedKmh =
      hasRealTimes && effTime > 1
        ? Math.min(95, (distKm / effTime) * 3600)
        : spdW > 0
          ? spdSum / spdW
          : 0;
    const gapKmh =
      eqFlatKm > 0.01 && effTime > 1
        ? Math.min(95, (eqFlatKm / effTime) * 3600)
        : speedKmh;
    const netEleM = gainM - lossM;
    const avgGradePct = distKm > 0.01 ? Number(((netEleM / (distKm * 1000)) * 100).toFixed(1)) : 0;
    const vam = gainM >= 10 && effTime >= 20 && avgGradePct >= 2.5 ? Math.round((gainM / effTime) * 3600) : null;
    const avgHr = hrW > 0 ? Math.round(hrSum / hrW) : null;
    const ef = avgHr && avgHr > 30 && gapKmh > 0.3 ? Number((((gapKmh * 1000) / 60) / avgHr).toFixed(3)) : null;

    return {
      index: meta.index || 0,
      label: meta.label || `${endKm.toFixed(1)} km`,
      kind: meta.kind || 'dist',
      regime: meta.regime || null,
      climbCat: meta.climbCat || null,
      startKm: Number(startKm.toFixed(3)),
      endKm: Number(endKm.toFixed(3)),
      midKm: Number(dMid.toFixed(3)),
      distKm: Number(distKm.toFixed(2)),
      timeSec: Math.round(segTimeSec),
      movingSec: Math.round(effTime),
      speedKmh: Number(speedKmh.toFixed(2)),
      paceMinKm: formatPaceMinKm(speedKmh),
      gapKmh: Number(gapKmh.toFixed(2)),
      gapPaceMinKm: formatPaceMinKm(gapKmh),
      ascentM: Math.round(gainM),
      descentM: Math.round(lossM),
      gainM: Math.round(gainM),
      lossM: Math.round(lossM),
      avgGradePct,
      vam,
      avgHr,
      maxHr: maxHr > 0 ? maxHr : null,
      ef,
      lat: midPt.lat,
      lon: midPt.lon,
      ele: Math.round(Number(midPt.ele) || 0),
      startIdx,
      endIdx
    };
  }

  /**
   * 1. Automatic fixed-distance segments (250 / 500 / 1000 / 2000 / 5000 m)
   */
  function buildDistanceSegments(analyzedOrTrack, stepMeters = 1000, activity = 'senderismo') {
    const analyzed = ensureAnalyzed(analyzedOrTrack, activity);
    const pts = analyzed.points || [];
    const totalDistKm = Math.max(0, (analyzed.stats && analyzed.stats.distanceKm) || 0);
    if (pts.length < 2 || totalDistKm < 0.05) return [];

    const hasRealTimes =
      Number.isFinite(pts[0].time) &&
      Number.isFinite(pts[pts.length - 1].time) &&
      pts[pts.length - 1].time > pts[0].time;

    const segKm = Math.max(0.1, (Number(stepMeters) || 1000) / 1000);
    const segCount = Math.max(1, Math.ceil(totalDistKm / segKm));
    const out = [];

    for (let i = 0; i < segCount; i++) {
      const startKm = i * segKm;
      const endKm = Math.min(totalDistKm, (i + 1) * segKm);
      if (endKm - startKm < segKm * 0.12 && i > 0) continue;
      const label =
        stepMeters >= 1000
          ? `Km ${i + 1}${endKm - startKm < segKm * 0.92 ? ` (${(endKm - startKm).toFixed(2)})` : ''}`
          : `${Math.round(endKm * 1000)} m`;
      const slice = computeSliceMetrics(pts, hasRealTimes, startKm, endKm, activity, {
        index: out.length,
        label,
        kind: 'dist'
      });
      if (slice) out.push(slice);
    }
    return out;
  }

  /**
   * Smooth elevation by distance window (default 120 m) to eliminate GPS vertical jitter.
   */
  function smoothElevationSeries(pts, windowM = 120) {
    const n = pts.length;
    const halfKm = Math.max(0.03, windowM / 2000);
    const out = new Array(n);
    let left = 0;
    let right = 0;
    let sum = 0;
    let count = 0;

    for (let i = 0; i < n; i++) {
      const d = pts[i].distKm || 0;
      while (right < n && (pts[right].distKm || 0) <= d + halfKm) {
        const e = Number(pts[right].ele);
        if (Number.isFinite(e)) {
          sum += e;
          count++;
        }
        right++;
      }
      while (left < right && (pts[left].distKm || 0) < d - halfKm) {
        const e = Number(pts[left].ele);
        if (Number.isFinite(e)) {
          sum -= e;
          count--;
        }
        left++;
      }
      out[i] = count > 0 ? sum / count : (Number(pts[i].ele) || 0);
    }
    return out;
  }

  /**
   * 2. Automatic deterministic slope-change segments (Subida / Llano / Bajada).
   * Always cuts the same route/activity in the same geometric places.
   */
  function buildSlopeChangeSegments(analyzedOrTrack, opts = {}) {
    const activity = opts.activity || 'senderismo';
    const analyzed = ensureAnalyzed(analyzedOrTrack, activity);
    const pts = analyzed.points || [];
    const totalDistKm = Math.max(0, (analyzed.stats && analyzed.stats.distanceKm) || 0);
    if (pts.length < 3 || totalDistKm < 0.1) return [];

    const hasRealTimes =
      Number.isFinite(pts[0].time) &&
      Number.isFinite(pts[pts.length - 1].time) &&
      pts[pts.length - 1].time > pts[0].time;

    const gradeThreshold = Number.isFinite(Number(opts.gradeThresholdPct)) ? Number(opts.gradeThresholdPct) : 3.0;
    const windowM = Number.isFinite(Number(opts.windowM)) ? Number(opts.windowM) : 120;
    const minSegKm = Number.isFinite(Number(opts.minSegKm)) ? Number(opts.minSegKm) : 0.25;
    const minEleDeltaM = Number.isFinite(Number(opts.minEleDeltaM)) ? Number(opts.minEleDeltaM) : 15;

    // Sample uniform distance grid every 50 m for deterministic slope detection
    const sampleStepKm = Math.max(0.03, Math.min(0.08, totalDistKm / 40));
    const smEle = smoothElevationSeries(pts, windowM);
    const samples = [];
    let ptr = 0;
    for (let d = 0; d <= totalDistKm + 1e-6; d += sampleStepKm) {
      const targetD = Math.min(totalDistKm, d);
      while (ptr < pts.length - 2 && (pts[ptr + 1].distKm || 0) < targetD) ptr++;
      const p0 = pts[ptr];
      const p1 = pts[Math.min(pts.length - 1, ptr + 1)];
      const span = Math.max(1e-6, (p1.distKm || 0) - (p0.distKm || 0));
      const t = Math.max(0, Math.min(1, (targetD - (p0.distKm || 0)) / span));
      const ele = smEle[ptr] + (smEle[Math.min(pts.length - 1, ptr + 1)] - smEle[ptr]) * t;
      samples.push({ distKm: targetD, ele });
    }
    if (samples.length < 3) {
      return buildDistanceSegments(analyzed, 1000, activity);
    }

    // Classify each interval into climb / flat / descent
    const rawRuns = [];
    for (let i = 1; i < samples.length; i++) {
      const dKm = Math.max(0.001, samples[i].distKm - samples[i - 1].distKm);
      const dEle = samples[i].ele - samples[i - 1].ele;
      const gradePct = (dEle / (dKm * 1000)) * 100;
      const regime =
        gradePct >= gradeThreshold
          ? 'climb'
          : gradePct <= -gradeThreshold
            ? 'descent'
            : 'flat';
      const last = rawRuns[rawRuns.length - 1];
      if (last && last.regime === regime) {
        last.endKm = samples[i].distKm;
        last.endEle = samples[i].ele;
      } else {
        rawRuns.push({
          regime,
          startKm: samples[i - 1].distKm,
          endKm: samples[i].distKm,
          startEle: samples[i - 1].ele,
          endEle: samples[i].ele
        });
      }
    }

    // Merge noisy micro-runs (< minSegKm AND |eleDelta| < minEleDeltaM) deterministically
    const merged = [];
    for (let i = 0; i < rawRuns.length; i++) {
      const run = { ...rawRuns[i] };
      const lenKm = run.endKm - run.startKm;
      const eleDelta = Math.abs(run.endEle - run.startEle);
      if (merged.length > 0 && lenKm < minSegKm && eleDelta < minEleDeltaM) {
        merged[merged.length - 1].endKm = run.endKm;
        merged[merged.length - 1].endEle = run.endEle;
      } else {
        merged.push(run);
      }
    }
    // Check if the very first run was tiny
    if (merged.length >= 2) {
      const f = merged[0];
      if (f.endKm - f.startKm < minSegKm && Math.abs(f.endEle - f.startEle) < minEleDeltaM) {
        merged[1].startKm = f.startKm;
        merged[1].startEle = f.startEle;
        merged.shift();
      }
    }
    // Merge adjacent identical regimes after absorption
    const cleanRuns = [];
    merged.forEach((r) => {
      const prev = cleanRuns[cleanRuns.length - 1];
      if (prev && prev.regime === r.regime) {
        prev.endKm = r.endKm;
        prev.endEle = r.endEle;
      } else {
        cleanRuns.push(r);
      }
    });

    const out = [];
    const counters = { climb: 0, flat: 0, descent: 0 };
    cleanRuns.forEach((r) => {
      counters[r.regime] = (counters[r.regime] || 0) + 1;
      const dKm = Math.max(0.01, r.endKm - r.startKm);
      const netEle = r.endEle - r.startEle;
      const approxGrade = (netEle / (dKm * 1000)) * 100;
      const icon = r.regime === 'climb' ? '↗' : r.regime === 'descent' ? '↘' : '➡';
      const name = r.regime === 'climb' ? 'Subida' : r.regime === 'descent' ? 'Bajada' : 'Llano';
      const cat = r.regime === 'climb' ? classifyClimbCategory(dKm, Math.max(0, netEle), approxGrade) : null;
      const slice = computeSliceMetrics(pts, hasRealTimes, r.startKm, r.endKm, activity, {
        index: out.length,
        label: `${icon} ${name} ${counters[r.regime]}${r.regime !== 'flat' ? ` (${approxGrade >= 0 ? '+' : ''}${approxGrade.toFixed(1)}%)` : ''}`,
        kind: 'slope',
        regime: r.regime,
        climbCat: cat
      });
      if (slice) {
        if (slice.regime === 'climb' && !slice.climbCat) {
          slice.climbCat = classifyClimbCategory(slice.distKm, slice.ascentM, slice.avgGradePct);
        }
        out.push(slice);
      }
    });

    return out;
  }

  /**
   * 3. Align multiple sessions over the same canonical [startKm, endKm] slices
   * and mark the fastest session (isBest) per segment.
   */
  function alignSegmentsAcrossSessions(sessions, mode = 'dist', stepMeters = 500, referenceTrack = null) {
    const list = Array.isArray(sessions) ? sessions : [];
    if (!list.length) return [];

    let canonicalSlices = [];
    if (mode === 'slope') {
      const refSrc = referenceTrack || (list[0] && (list[0]._analyzed || list[0].track));
      const refAct = (list[0] && list[0].activity) || 'senderismo';
      canonicalSlices = buildSlopeChangeSegments(refSrc, { activity: refAct }).map((s) => ({
        startKm: s.startKm,
        endKm: s.endKm,
        label: s.label,
        kind: 'slope',
        regime: s.regime,
        climbCat: s.climbCat
      }));
    }

    const aligned = list.map((sess) => {
      const act = sess.activity || 'senderismo';
      const analyzed = sess._analyzed || ensureAnalyzed(sess.track || [], act);
      const pts = analyzed.points || [];
      const hasRealTimes =
        pts.length >= 2 &&
        Number.isFinite(pts[0].time) &&
        Number.isFinite(pts[pts.length - 1].time) &&
        pts[pts.length - 1].time > pts[0].time;

      let segs;
      if (mode === 'slope' && canonicalSlices.length) {
        segs = canonicalSlices
          .map((c, idx) =>
            computeSliceMetrics(pts, hasRealTimes, c.startKm, c.endKm, act, {
              index: idx,
              label: c.label,
              kind: 'slope',
              regime: c.regime,
              climbCat: c.climbCat
            })
          )
          .filter(Boolean);
      } else {
        segs = buildDistanceSegments(analyzed, Number(stepMeters) || 500, act);
      }
      return { sessionId: sess.id, segments: segs };
    });

    // Mark best speed/time on each segment index when 2+ sessions share it
    if (aligned.length >= 2) {
      const maxLen = Math.max(...aligned.map((a) => a.segments.length));
      for (let i = 0; i < maxLen; i++) {
        let bestSpeed = -1;
        let bestOwner = null;
        aligned.forEach((a) => {
          const s = a.segments[i];
          if (s && s.speedKmh > bestSpeed) {
            bestSpeed = s.speedKmh;
            bestOwner = s;
          }
        });
        if (bestOwner && bestSpeed > 0.3) bestOwner.isBest = true;
      }
    }

    return aligned;
  }

  global.GeoDataSegments = {
    buildDistanceSegments,
    buildSlopeChangeSegments,
    alignSegmentsAcrossSessions,
    formatPaceMinKm,
    minettiGapFactor,
    classifyClimbCategory
  };
})(window);
