/* ==========================================================================
   Sports Performance Analytics Engine for geoData (100% Client-Side)
   Multi-session comparison for routes with 2+ followed/imported executions:
   1. Global metrics (total/moving time, avg/max speed, dist, HR, gain, cad, kcal)
   2. Segment-by-segment profiles (250m / 500m / 1000m speed & HR evolution)
   3. Effort vs performance (Efficiency, Cardiac Drift, Consistency σ, HR Recovery,
      Beats/km, Speed vs HR scatter plot)
   4. Spatial geographic comparison (Δ speed & Δ HR mapped on Leaflet)
   ========================================================================== */

(function (global) {
  'use strict';

  const SESSION_PALETTE = [
    '#38bdf8', // Cian
    '#f97316', // Naranja
    '#34d399', // Esmeralda
    '#f43f5e', // Rosa/Rojo
    '#a78bfa', // Violeta
    '#facc15', // Amarillo
    '#2dd4bf', // Turquesa
    '#fb7185'  // Coral
  ];

  function fmtNum(val, dec = 1) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '—';
    return n.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }

  function fmtDur(totalSec) {
    const s = Math.max(0, Math.round(Number(totalSec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
    return `${m}m ${String(r).padStart(2, '0')}s`;
  }

  function fmtDurShort(totalSec) {
    const s = Math.max(0, Math.round(Number(totalSec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (h > 0) return `${h}h${String(m).padStart(2, '0')}`;
    return `${m}m`;
  }

  function fmtPace(secPerKm) {
    if (!Number.isFinite(secPerKm) || secPerKm <= 0 || secPerKm > 7200) return '—';
    const total = Math.round(secPerKm);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}/km`;
  }

  function prepareExecutionTrack(exec) {
    const raw = Array.isArray(exec && exec.track) ? exec.track : [];
    const hrSeries = exec && exec.health && Array.isArray(exec.health.hrSeries) ? exec.health.hrSeries : null;
    const hasPtHr = raw.some((p) => p && Number.isFinite(Number(p.hr)) && Number(p.hr) > 25);
    return raw.map((pt, i) => {
      const out = { ...pt };
      if (!hasPtHr && hrSeries && hrSeries.length === raw.length && Number.isFinite(Number(hrSeries[i]))) {
        out.hr = Math.round(Number(hrSeries[i]));
      }
      return out;
    });
  }

  const _metricsCache = new Map();
  const METRICS_CACHE_MAX = 400;

  function clearMetricsCache() {
    _metricsCache.clear();
  }

  function buildMetricsCacheKey(exec, activity, segmentMeters, userProfile) {
    const raw = Array.isArray(exec && exec.track) ? exec.track : [];
    const n = raw.length;
    const lastT = n > 0 && raw[n - 1] ? raw[n - 1].time || '' : '';
    const firstT = n > 0 && raw[0] ? raw[0].time || '' : '';
    const id = (exec && (exec.id || exec.uid || exec.name)) || 'anon';
    const h = (exec && exec.health) || {};
    const p = userProfile || {};
    const hKey = `${h.avgHr || ''}|${h.maxHr || ''}|${h.calories || ''}|${h.rpe || ''}|${Array.isArray(h.zonesPct) ? h.zonesPct.join(',') : ''}|${Array.isArray(h.hrSeries) ? h.hrSeries.length : 0}`;
    const pKey = `${p.weightKg || ''}|${p.age || ''}|${p.gender || ''}|${p.restHr || ''}|${p.maxHrManual || ''}|${p.lthr || ''}|${p.gearWeightKg ?? ''}`;
    return `${id}|${activity}|${segmentMeters}|${n}|${firstT}|${lastT}|${hKey}|${pKey}`;
  }

  function analyzeExecutionMetrics(exec, activity = 'senderismo', segmentMeters = 500, colorIndex = 0, userProfile = null) {
    const cacheKey = buildMetricsCacheKey(exec, activity, segmentMeters, userProfile);
    if (_metricsCache.has(cacheKey)) {
      const cached = _metricsCache.get(cacheKey);
      // Touch LRU order and return shallow copy with requested colorIndex/color
      _metricsCache.delete(cacheKey);
      _metricsCache.set(cacheKey, cached);
      return {
        ...cached,
        color: SESSION_PALETTE[colorIndex % SESSION_PALETTE.length]
      };
    }

    const track = prepareExecutionTrack(exec);
    const analyzed = global.GPXEngine.analyzeTrack(track, activity || 'senderismo');
    const pts = analyzed.points || [];
    const st = analyzed.stats || {};
    const n = pts.length;

    const hasRealTimes =
      n >= 2 &&
      Number.isFinite(pts[0].time) &&
      Number.isFinite(pts[n - 1].time) &&
      pts[n - 1].time > pts[0].time;

    let movingSec = 0;
    let stoppedSec = 0;
    let maxSpeedKmh = st.maxSpeedKmh || 0;
    let cadSum = 0;
    let cadCount = 0;

    for (let i = 0; i < n; i++) {
      const p = pts[i];
      if (Number(p.speedKmh) > maxSpeedKmh) maxSpeedKmh = Number(p.speedKmh);
      if (Number.isFinite(Number(p.cad)) && Number(p.cad) > 0) {
        cadSum += Number(p.cad);
        cadCount++;
      }
      if (i === 0) continue;
      const prev = pts[i - 1];
      const segM = Math.max(0, ((p.distKm || 0) - (prev.distKm || 0)) * 1000);
      if (hasRealTimes && Number.isFinite(p.time) && Number.isFinite(prev.time)) {
        const dt = (p.time - prev.time) / 1000;
        if (dt > 0 && dt < 3600) {
          const spdKmh = (segM / dt) * 3.6;
          if (spdKmh >= 0.5) movingSec += dt;
          else stoppedSec += dt;
        }
      } else {
        const spdKmh = Math.max(0.5, Number(p.speedKmh) || 4);
        movingSec += segM / (spdKmh / 3.6);
      }
    }

    const totalDistKm = Math.max(0, st.distanceKm || 0);
    const totalSec = hasRealTimes
      ? Math.max(1, (pts[n - 1].time - pts[0].time) / 1000)
      : exec.stats && exec.stats.totalTimeSec > 0
        ? exec.stats.totalTimeSec
        : Math.max(1, movingSec || (st.durationMin || 1) * 60);

    if (!hasRealTimes || movingSec <= 0) {
      movingSec = totalSec;
      stoppedSec = 0;
    }

    const avgSpeedKmh = totalDistKm > 0.01 ? (totalDistKm / totalSec) * 3600 : st.avgSpeedKmh || 0;
    const avgMovingSpeedKmh = totalDistKm > 0.01 && movingSec > 0 ? (totalDistKm / movingSec) * 3600 : avgSpeedKmh;

    const health =
      global.HealthEngine && global.HealthEngine.computeHealthStats
        ? global.HealthEngine.computeHealthStats(pts, exec.health || null, userProfile)
        : exec.health || null;

    const avgHr = (health && health.avgHr) || (exec.stats && exec.stats.avgHr) || st.avgHr || null;
    const maxHr = (health && health.maxHr) || (exec.stats && exec.stats.maxHr) || st.maxHr || null;
    const minHr = (health && health.minHr) || (exec.stats && exec.stats.minHr) || st.minHr || null;
    const avgCadence = cadCount > 0 ? Math.round(cadSum / cadCount) : (health && health.avgCadence) || null;

    const bio =
      global.HealthEngine && global.HealthEngine.computeBiometricActivityMetrics
        ? global.HealthEngine.computeBiometricActivityMetrics(userProfile, {
            activity,
            durationSec: movingSec || totalSec,
            distanceKm: totalDistKm,
            ascentM: st.ascentM || 0,
            avgSpeedKmh: avgMovingSpeedKmh,
            avgHr,
            maxHr
          })
        : null;

    // Estimated calories: recorded calories -> Keytel/METs biometric estimate -> fallback
    const estCalories =
      (health && health.calories) ||
      (bio && bio.calories) ||
      Math.round(
        totalDistKm * (activity === 'bici' ? 32 : 58) +
          (st.ascentM || 0) * 0.45 +
          (avgHr ? Math.max(0, (avgHr - 100) * (totalSec / 60) * 0.08) : 0)
      );
    const trimp = bio ? bio.trimp : null;
    const pctMaxHr = bio ? bio.pctMaxHr : null;
    const userMaxHr = bio ? bio.userMaxHr : 185;
    const kcalPerKm = totalDistKm > 0.1 && estCalories ? Math.round(estCalories / totalDistKm) : null;

    // Divide track into automatic segments (fixed distance OR deterministic slope-change)
    const isSlopeMode = segmentMeters === 'slope';
    const segKm = isSlopeMode ? 0.5 : Math.max(0.1, (Number(segmentMeters) || 500) / 1000);
    const segments = [];
    if (isSlopeMode && global.GeoDataSegments && typeof global.GeoDataSegments.buildSlopeChangeSegments === 'function') {
      const slopeSegs = global.GeoDataSegments.buildSlopeChangeSegments(analyzed, { activity });
      slopeSegs.forEach((s) => segments.push({ ...s }));
    } else if (n >= 2 && totalDistKm > 0.05) {
      const segCount = Math.max(1, Math.ceil(totalDistKm / segKm));
      for (let sIdx = 0; sIdx < segCount; sIdx++) {
        const dStart = sIdx * segKm;
        const dEnd = Math.min(totalDistKm, (sIdx + 1) * segKm);
        if (dEnd - dStart < segKm * 0.15 && sIdx > 0) continue;

        let spdSum = 0;
        let spdW = 0;
        let hrSum = 0;
        let hrN = 0;
        let gainM = 0;
        let lossM = 0;
        let segTimeSec = 0;
        let midPt = null;
        const dMid = (dStart + dEnd) / 2;
        let bestMidDiff = Infinity;

        for (let i = 1; i < n; i++) {
          const p0 = pts[i - 1];
          const p1 = pts[i];
          const midD = ((p0.distKm || 0) + (p1.distKm || 0)) / 2;
          if (midD < dStart || midD > dEnd) continue;
          const dm = Math.max(0, ((p1.distKm || 0) - (p0.distKm || 0)) * 1000);
          const dEle = (Number(p1.ele) || 0) - (Number(p0.ele) || 0);
          if (dEle > 0) gainM += dEle;
          else lossM += Math.abs(dEle);

          let localSpd = Number(p1.speedKmh) || avgMovingSpeedKmh;
          if (hasRealTimes && Number.isFinite(p1.time) && Number.isFinite(p0.time) && p1.time > p0.time) {
            const dt = (p1.time - p0.time) / 1000;
            if (dt > 0 && dt < 1800) {
              segTimeSec += dt;
              const rawKmh = (dm / dt) * 3.6;
              if (rawKmh >= 0.3 && rawKmh < 120) localSpd = rawKmh;
            }
          } else {
            segTimeSec += dm / (Math.max(0.5, localSpd) / 3.6);
          }

          spdSum += localSpd * Math.max(1, dm);
          spdW += Math.max(1, dm);

          if (Number.isFinite(Number(p1.hr)) && Number(p1.hr) > 25) {
            hrSum += Number(p1.hr);
            hrN++;
          }
          const md = Math.abs(midD - dMid);
          if (md < bestMidDiff) {
            bestMidDiff = md;
            midPt = p1;
          }
        }

        if (!midPt) {
          midPt = pts[Math.min(n - 1, Math.round((dMid / Math.max(0.01, totalDistKm)) * (n - 1)))];
        }

        const segDistKm = Math.max(0.01, dEnd - dStart);
        const segSpeedKmh =
          segTimeSec > 2 && hasRealTimes
            ? Math.min(95, (segDistKm / segTimeSec) * 3600)
            : spdW > 0
              ? spdSum / spdW
              : avgMovingSpeedKmh;

        segments.push({
          index: sIdx,
          startKm: dStart,
          endKm: dEnd,
          midKm: dMid,
          label: `${dEnd.toFixed(1)} km`,
          distKm: segDistKm,
          timeSec: segTimeSec,
          speedKmh: Number(segSpeedKmh.toFixed(2)),
          avgHr: hrN > 0 ? Math.round(hrSum / hrN) : null,
          gainM: Math.round(gainM),
          lossM: Math.round(lossM),
          lat: midPt.lat,
          lon: midPt.lon,
          ele: Math.round(Number(midPt.ele) || 0)
        });
      }
    }

    // Advanced Indicator 1: Cardiovascular Efficiency (Speed / HR & EF m/min per bpm)
    const speedPer100Hr = avgHr && avgHr > 30 ? Number(((avgMovingSpeedKmh / avgHr) * 100).toFixed(2)) : null;
    const efficiencyFactor = avgHr && avgHr > 30 ? Number((((avgMovingSpeedKmh * 1000) / 60) / avgHr).toFixed(3)) : null;
    const timePerHrRatio = avgHr && avgHr > 30 ? Number(((totalSec / 60) / avgHr).toFixed(2)) : null;
    const beatsPerKm = avgHr && avgHr > 30 && totalDistKm > 0.05 ? Math.round((avgHr * (totalSec / 60)) / totalDistKm) : null;

    // Advanced Indicator 2: Cardiac Drift (Aerobic Decoupling — 1st half vs 2nd half EF)
    let cardiacDriftPct = null;
    let firstHalfHr = null;
    let secondHalfHr = null;
    let firstHalfSpd = null;
    let secondHalfSpd = null;
    const hrSegs = segments.filter((s) => Number.isFinite(s.avgHr) && s.speedKmh > 0.3);
    if (hrSegs.length >= 2) {
      const half = Math.floor(hrSegs.length / 2);
      const h1 = hrSegs.slice(0, half);
      const h2 = hrSegs.slice(half);
      firstHalfHr = h1.reduce((a, b) => a + b.avgHr, 0) / h1.length;
      secondHalfHr = h2.reduce((a, b) => a + b.avgHr, 0) / h2.length;
      firstHalfSpd = h1.reduce((a, b) => a + b.speedKmh, 0) / h1.length;
      secondHalfSpd = h2.reduce((a, b) => a + b.speedKmh, 0) / h2.length;
      const ef1 = firstHalfSpd / firstHalfHr;
      const ef2 = secondHalfSpd / secondHalfHr;
      if (ef1 > 0) {
        // Positive % means HR rose relative to speed in 2nd half (fatigue / drift)
        cardiacDriftPct = Number((((ef1 - ef2) / ef1) * 100).toFixed(1));
      }
    }

    // Heart Rate Recovery (drop from peak or last-effort segment to final HR)
    let hrRecoveryDrop = null;
    const hrPts = pts.filter((p) => Number.isFinite(Number(p.hr)) && Number(p.hr) > 25);
    if (hrPts.length >= 4) {
      let peakIdx = 0;
      for (let i = 1; i < hrPts.length; i++) {
        if (hrPts[i].hr > hrPts[peakIdx].hr) peakIdx = i;
      }
      // Look for post-peak drop (within last 2 min or after peak toward end of session)
      const endHr = hrPts[hrPts.length - 1].hr;
      const tailSlice = hrPts.slice(Math.max(0, hrPts.length - Math.max(4, Math.floor(hrPts.length * 0.15))));
      const tailMax = Math.max(...tailSlice.map((p) => p.hr));
      const dropFromTailPeak = Math.max(0, tailMax - endHr);
      const dropFromGlobalPeak = peakIdx < hrPts.length - 1 ? Math.max(0, hrPts[peakIdx].hr - endHr) : 0;
      hrRecoveryDrop = Math.round(dropFromTailPeak > 0 ? dropFromTailPeak : dropFromGlobalPeak);
    }

    // Advanced Indicator 3: Consistency (Standard Deviation σ & CV% of segment speeds)
    let speedStdDev = null;
    let speedCvPct = null;
    let splitPct = null;
    if (segments.length >= 2) {
      const meanSpd = segments.reduce((a, s) => a + s.speedKmh, 0) / segments.length;
      const variance = segments.reduce((a, s) => a + Math.pow(s.speedKmh - meanSpd, 2), 0) / segments.length;
      speedStdDev = Number(Math.sqrt(variance).toFixed(2));
      speedCvPct = meanSpd > 0.2 ? Number(((speedStdDev / meanSpd) * 100).toFixed(1)) : null;

      // Split 1st -> 2nd half speed delta % (positive = faster finish / negative split)
      const midSeg = Math.floor(segments.length / 2);
      const v1 = segments.slice(0, midSeg).reduce((a, s) => a + s.speedKmh, 0) / Math.max(1, midSeg);
      const v2 = segments.slice(midSeg).reduce((a, s) => a + s.speedKmh, 0) / Math.max(1, segments.length - midSeg);
      if (v1 > 0.3) {
        splitPct = Number((((v2 - v1) / v1) * 100).toFixed(1));
      }
    }

    // Advanced Indicator 4: VAM (m/h on climbs >= 3%), GAP (Minetti flat-eq pace), Power (W & W/kg), VO2max est.
    const weightKg = Math.max(30, Math.min(220, Number(userProfile && userProfile.weightKg) || 85));
    const restHr = Math.max(38, Math.min(110, Number(userProfile && userProfile.restHr) || 60));
    const isBike = activity === 'bici';
    const rawGearKg = userProfile && userProfile.gearWeightKg !== undefined && userProfile.gearWeightKg !== null && userProfile.gearWeightKg !== ''
      ? Number(userProfile.gearWeightKg)
      : NaN;
    const gearWeightKg = Number.isFinite(rawGearKg) && rawGearKg >= 0 && rawGearKg <= 40
      ? rawGearKg
      : (isBike ? 10 : 0);
    const totalMassKg = weightKg + gearWeightKg;

    let climbGainM = 0;
    let climbSec = 0;
    let eqFlatDistKm = 0;
    let powerWeightedSum = 0;
    let powerTimeSum = 0;

    segments.forEach((seg) => {
      const segM = Math.max(10, seg.distKm * 1000);
      const netGrade = Math.max(-0.35, Math.min(0.35, (seg.gainM - seg.lossM) / segM));
      const vMs = Math.max(0.1, seg.speedKmh / 3.6);
      const tSec = Math.max(1, seg.timeSec || segM / vMs);

      if (netGrade >= 0.03 && seg.gainM >= 3) {
        climbGainM += seg.gainM;
        climbSec += tSec;
      }

      // Minetti (2002) grade energy cost curve relative to flat (C(0) = 3.6 J/kg/m)
      const g = netGrade;
      const cGrade = 155.4 * Math.pow(g, 5) - 30.4 * Math.pow(g, 4) - 43.3 * Math.pow(g, 3) + 46.3 * Math.pow(g, 2) + 19.5 * g + 3.6;
      const gapFactor = Math.max(0.55, Math.min(3.4, cGrade / 3.6));
      const segEqFactor = isBike ? 1 + Math.max(0, g) * 4.5 : gapFactor;
      eqFlatDistKm += seg.distKm * segEqFactor;
      seg.gapKmh = Number(Math.min(95, seg.speedKmh * segEqFactor).toFixed(2));

      // Mechanical power estimate (gravity + rolling + aero for bike; climb + horizontal cost for foot)
      let segW = 0;
      if (isBike) {
        const pGrav = totalMassKg * 9.81 * g * vMs;
        const pRoll = 0.005 * totalMassKg * 9.81 * vMs;
        const pAero = 0.5 * 1.225 * 0.38 * Math.pow(vMs, 3);
        segW = Math.max(0, pGrav + pRoll + pAero);
      } else {
        const pClimb = totalMassKg * 9.81 * Math.max(0, g) * vMs;
        const pMove = totalMassKg * 0.98 * vMs;
        segW = Math.max(0, pClimb + pMove);
      }
      seg.estPowerW = Math.round(segW);
      powerWeightedSum += segW * tSec;
      powerTimeSum += tSec;
    });

    // Recompute Cardiac Drift using grade-adjusted metric (GAP:HR for foot, Power:HR for bike)
    if (hrSegs.length >= 2) {
      const half = Math.floor(hrSegs.length / 2);
      const h1 = hrSegs.slice(0, half);
      const h2 = hrSegs.slice(half);
      const hr1Avg = h1.reduce((a, b) => a + b.avgHr, 0) / h1.length;
      const hr2Avg = h2.reduce((a, b) => a + b.avgHr, 0) / h2.length;
      if (isBike) {
        const p1 = h1.reduce((a, b) => a + (b.estPowerW || 0), 0) / h1.length;
        const p2 = h2.reduce((a, b) => a + (b.estPowerW || 0), 0) / h2.length;
        if (p1 > 10 && hr1Avg > 30 && hr2Avg > 30) {
          const ef1 = p1 / hr1Avg;
          const ef2 = p2 / hr2Avg;
          if (ef1 > 0) cardiacDriftPct = Number((((ef1 - ef2) / ef1) * 100).toFixed(1));
        }
      } else {
        const g1 = h1.reduce((a, b) => a + (b.gapKmh || b.speedKmh), 0) / h1.length;
        const g2 = h2.reduce((a, b) => a + (b.gapKmh || b.speedKmh), 0) / h2.length;
        if (g1 > 0.3 && hr1Avg > 30 && hr2Avg > 30) {
          const ef1 = g1 / hr1Avg;
          const ef2 = g2 / hr2Avg;
          if (ef1 > 0) cardiacDriftPct = Number((((ef1 - ef2) / ef1) * 100).toFixed(1));
        }
      }
    }

    const vamMh = climbGainM >= 15 && climbSec >= 30 ? Math.round((climbGainM / climbSec) * 3600) : null;
    const gapSpeedKmh = eqFlatDistKm > 0.05 && movingSec > 10 ? Number(((eqFlatDistKm / movingSec) * 3600).toFixed(1)) : null;
    const gapSecPerKm = gapSpeedKmh && gapSpeedKmh > 0.5 ? Math.round(3600 / gapSpeedKmh) : null;
    const avgPowerW = powerTimeSum > 10 ? Math.round(powerWeightedSum / powerTimeSum) : null;
    const wPerKg = avgPowerW !== null ? Number((avgPowerW / weightKg).toFixed(2)) : null;

    // VO2max estimate (ACSM submaximal VO2 / %HRR) when HR + >= 5 min moving exist
    let estVo2Max = null;
    if (avgHr && avgHr > restHr + 15 && movingSec >= 300) {
      const hrr = Math.max(30, userMaxHr - restHr);
      const pctHrr = Math.max(0.38, Math.min(1.0, (avgHr - restHr) / hrr));
      let vo2Work = null;
      if (isBike && avgPowerW && avgPowerW >= 40) {
        vo2Work = 7 + (10.8 * avgPowerW) / weightKg;
      } else if (!isBike && gapSpeedKmh && gapSpeedKmh >= 3.5) {
        const vMMin = (gapSpeedKmh * 1000) / 60;
        vo2Work = 3.5 + vMMin * (gapSpeedKmh >= 7.2 ? 0.2 : 0.11);
      }
      if (vo2Work && vo2Work > 8) {
        estVo2Max = Math.round(Math.max(24, Math.min(82, vo2Work / pctHrr)));
      }
    }

    // Modern Effort Science: Intensity Factor (IF), Training Stress Score (hrTSS/rTSS),
    // Durability Index (final third vs first third speed/EF retention) & HR Zones in minutes
    let intensityFactor = null;
    let tss = null;
    if (avgHr && avgHr > restHr + 10) {
      const lthrHrr = Math.max(25, (userMaxHr - restHr) * 0.85);
      intensityFactor = Number(Math.max(0.35, Math.min(1.35, (avgHr - restHr) / lthrHrr)).toFixed(2));
      tss = Math.round((movingSec / 3600) * intensityFactor * intensityFactor * 100);
    } else if (movingSec >= 60) {
      const baseRefKmh = isBike ? 24 : activity === 'correr' ? 11.5 : 5.5;
      const spdRef = gapSpeedKmh || avgMovingSpeedKmh || 0;
      intensityFactor = Number(Math.max(0.4, Math.min(1.25, spdRef / baseRefKmh)).toFixed(2));
      tss = Math.round((movingSec / 3600) * intensityFactor * intensityFactor * 100);
    }

    let durabilityPct = null;
    if (segments.length >= 3) {
      const third = Math.max(1, Math.floor(segments.length / 3));
      const sFirst = segments.slice(0, third);
      const sLast = segments.slice(segments.length - third);
      const avgS1 = sFirst.reduce((a, s) => a + s.speedKmh, 0) / sFirst.length;
      const avgS3 = sLast.reduce((a, s) => a + s.speedKmh, 0) / sLast.length;
      const hr1Arr = sFirst.filter((s) => Number.isFinite(s.avgHr) && s.avgHr > 30);
      const hr3Arr = sLast.filter((s) => Number.isFinite(s.avgHr) && s.avgHr > 30);
      if (hr1Arr.length && hr3Arr.length && avgS1 > 0.3) {
        const efFirst = avgS1 / (hr1Arr.reduce((a, s) => a + s.avgHr, 0) / hr1Arr.length);
        const efLast = avgS3 / (hr3Arr.reduce((a, s) => a + s.avgHr, 0) / hr3Arr.length);
        if (efFirst > 0) durabilityPct = Number(Math.max(40, Math.min(130, (efLast / efFirst) * 100)).toFixed(1));
      } else if (avgS1 > 0.3) {
        durabilityPct = Number(Math.max(40, Math.min(130, (avgS3 / avgS1) * 100)).toFixed(1));
      }
    }

    const zonesPctArr = (health && Array.isArray(health.zonesPct) && health.zonesPct.length >= 5) ? health.zonesPct.slice(0, 5) : null;
    const zonesMin = zonesPctArr
      ? zonesPctArr.map((pct) => Number((((Number(pct) || 0) / 100) * (movingSec / 60)).toFixed(1)))
      : null;

    const dateLabel = exec.date
      ? new Date(exec.date).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' })
      : '';

    const result = {
      id: exec.id,
      name: exec.name || 'Recorrido',
      shortLabel: dateLabel ? `${(exec.name || 'Sesión').slice(0, 18)} (${dateLabel})` : (exec.name || 'Sesión').slice(0, 22),
      date: exec.date || '',
      dateLabel,
      color: SESSION_PALETTE[colorIndex % SESSION_PALETTE.length],
      track: pts,
      totalDistKm: Number(totalDistKm.toFixed(2)),
      totalSec: Math.round(totalSec),
      movingSec: Math.round(movingSec),
      stoppedSec: Math.round(stoppedSec),
      avgSpeedKmh: Number(avgSpeedKmh.toFixed(1)),
      avgMovingSpeedKmh: Number(avgMovingSpeedKmh.toFixed(1)),
      maxSpeedKmh: Number(maxSpeedKmh.toFixed(1)),
      paceSecPerKm: totalDistKm > 0.01 ? totalSec / totalDistKm : 0,
      ascentM: Math.round(st.ascentM || 0),
      descentM: Math.round(st.descentM || 0),
      avgHr,
      maxHr,
      minHr,
      hasHr: Boolean(avgHr && hrPts.length >= 2),
      zonesPct: zonesPctArr,
      zonesMin,
      avgCadence,
      calories: estCalories,
      trimp,
      tss,
      intensityFactor,
      durabilityPct,
      pctMaxHr,
      userMaxHr,
      kcalPerKm,
      vamMh,
      gapSpeedKmh,
      gapSecPerKm,
      avgPowerW,
      wPerKg,
      estVo2Max,
      splitPct,
      rpe: health && Number.isFinite(Number(health.rpe)) ? Number(health.rpe) : null,
      sRpe: health && Number.isFinite(Number(health.sRpe)) ? Number(health.sRpe) : null,
      activity: activity || 'senderismo',
      zone: exec.zone || '',
      segments,
      efficiency: {
        speedPer100Hr,
        efficiencyFactor,
        timePerHrRatio,
        beatsPerKm,
        cardiacDriftPct,
        firstHalfHr: firstHalfHr ? Math.round(firstHalfHr) : null,
        secondHalfHr: secondHalfHr ? Math.round(secondHalfHr) : null,
        hrRecoveryDrop,
        speedStdDev,
        speedCvPct,
        vamMh,
        gapSpeedKmh,
        gapSecPerKm,
        avgPowerW,
        wPerKg,
        estVo2Max,
        splitPct,
        intensityFactor,
        tss,
        durabilityPct
      }
    };
    if (_metricsCache.size >= METRICS_CACHE_MAX) {
      const oldestKey = _metricsCache.keys().next().value;
      _metricsCache.delete(oldestKey);
    }
    _metricsCache.set(cacheKey, result);
    return result;
  }

  function compareTwoExecutionsSpatially(sessA, sessB, segmentMeters = 500) {
    if (!sessA || !sessB || !sessA.track || !sessB.track || sessA.track.length < 2 || sessB.track.length < 2) {
      return { mapChunks: [], tableRows: [] };
    }

    const ptsA = sessA.track;
    const ptsB = sessB.track;
    const totalKmA = sessA.totalDistKm || 0.1;

    // Fine spatial chunks (~120-250m) for crisp colored map overlay
    const chunkCount = Math.max(8, Math.min(60, Math.round((totalKmA * 1000) / Math.min(200, Math.max(80, segmentMeters / 2)))));
    const mapChunks = [];
    for (let c = 0; c < chunkCount; c++) {
      const i0 = Math.floor((c * (ptsA.length - 1)) / chunkCount);
      const i1 = Math.min(ptsA.length - 1, Math.ceil(((c + 1) * (ptsA.length - 1)) / chunkCount));
      if (i1 <= i0) continue;

      const sliceA = ptsA.slice(i0, i1 + 1);
      const midA = sliceA[Math.floor(sliceA.length / 2)];
      const nearB = global.GPXEngine.findNearestTrackIndex(ptsB, midA.lat, midA.lon);
      const b0 = Math.max(0, nearB - 2);
      const b1 = Math.min(ptsB.length - 1, nearB + 2);
      const sliceB = ptsB.slice(b0, b1 + 1);

      const spdA = sliceA.reduce((acc, p) => acc + (Number(p.speedKmh) || 0), 0) / sliceA.length;
      const spdB = sliceB.reduce((acc, p) => acc + (Number(p.speedKmh) || 0), 0) / sliceB.length;
      const hrValsA = sliceA.map((p) => Number(p.hr)).filter((v) => Number.isFinite(v) && v > 25);
      const hrValsB = sliceB.map((p) => Number(p.hr)).filter((v) => Number.isFinite(v) && v > 25);
      const hrA = hrValsA.length ? Math.round(hrValsA.reduce((a, b) => a + b, 0) / hrValsA.length) : null;
      const hrB = hrValsB.length ? Math.round(hrValsB.reduce((a, b) => a + b, 0) / hrValsB.length) : null;

      mapChunks.push({
        coords: sliceA.map((p) => [p.lat, p.lon]),
        midKm: Number((midA.distKm || 0).toFixed(2)),
        spdA: Number(spdA.toFixed(1)),
        spdB: Number(spdB.toFixed(1)),
        deltaSpd: Number((spdB - spdA).toFixed(1)),
        hrA,
        hrB,
        deltaHr: hrA !== null && hrB !== null ? hrB - hrA : null
      });
    }

    // Segment table rows (matching 500 m segments)
    const maxSegs = Math.max(sessA.segments.length, sessB.segments.length);
    const tableRows = [];
    for (let i = 0; i < maxSegs; i++) {
      const sA = sessA.segments[i] || null;
      const sB = sessB.segments[i] || null;
      const label = (sA && sA.label) || (sB && sB.label) || `${((i + 1) * segmentMeters) / 1000} km`;
      tableRows.push({
        label,
        spdA: sA ? sA.speedKmh : null,
        spdB: sB ? sB.speedKmh : null,
        deltaSpd: sA && sB ? Number((sB.speedKmh - sA.speedKmh).toFixed(1)) : null,
        hrA: sA ? sA.avgHr : null,
        hrB: sB ? sB.avgHr : null,
        deltaHr: sA && sB && sA.avgHr && sB.avgHr ? sB.avgHr - sA.avgHr : null,
        gainM: sA ? sA.gainM : sB ? sB.gainM : 0
      });
    }

    return { mapChunks, tableRows };
  }

  function getDeltaSpeedColor(deltaKmh) {
    if (deltaKmh >= 1.5) return '#16a34a';
    if (deltaKmh >= 0.4) return '#4ade80';
    if (deltaKmh > -0.4) return '#eab308';
    if (deltaKmh > -1.5) return '#f97316';
    return '#dc2626';
  }

  function getDeltaHrColor(deltaHr) {
    if (deltaHr === null || deltaHr === undefined) return '#64748b';
    // Lower HR in B is greener (less effort); higher HR is redder
    if (deltaHr <= -8) return '#16a34a';
    if (deltaHr <= -3) return '#4ade80';
    if (deltaHr < 3) return '#eab308';
    if (deltaHr < 8) return '#f97316';
    return '#dc2626';
  }

  /* ========================================================================
     High-DPI Canvas Chart Renderers (A, B, C, D, E)
     ======================================================================== */

  function prepCanvas(canvas, heightPx = 195) {
    if (!canvas) return null;
    const parent = canvas.parentElement;
    const cssW = Math.max(240, Math.floor((parent ? parent.clientWidth : 460) - 4));
    const cssH = heightPx;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);
    return { ctx, w: cssW, h: cssH };
  }

  function drawEmptyMsg(ctx, w, h, msg) {
    ctx.fillStyle = '#9ca3af';
    ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(msg, w / 2, h / 2);
  }

  // Chart A: Total Time vs Moving Time per session
  function drawTimeComparisonChart(canvas, sessions) {
    const c = prepCanvas(canvas, 185);
    if (!c) return;
    const { ctx, w, h } = c;
    if (!sessions || sessions.length === 0) {
      drawEmptyMsg(ctx, w, h, 'Sin sesiones para comparar.');
      ctx.restore();
      return;
    }

    const pad = { top: 24, right: 16, bottom: 40, left: 48 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;
    const maxMin = Math.max(5, Math.ceil((Math.max(...sessions.map((s) => s.totalSec)) / 60) * 1.18));

    // Gridlines
    ctx.font = '500 10px "JetBrains Mono", monospace';
    for (let i = 0; i <= 4; i++) {
      const f = i / 4;
      const y = pad.top + plotH - f * plotH;
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#9ca3af';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(fmtDurShort(f * maxMin * 60), pad.left - 6, y);
    }

    // Legend
    ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(pad.left, 6, 10, 8);
    ctx.fillStyle = '#d1d5db';
    ctx.fillText('Tiempo total', pad.left + 14, 10);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(pad.left + 96, 6, 10, 8);
    ctx.fillStyle = '#d1d5db';
    ctx.fillText('En movimiento', pad.left + 110, 10);

    const groupW = plotW / sessions.length;
    const barW = Math.min(26, Math.max(8, groupW * 0.32));

    sessions.forEach((s, idx) => {
      const cx = pad.left + groupW * idx + groupW / 2;
      const hTot = ((s.totalSec / 60) / maxMin) * plotH;
      const hMov = ((s.movingSec / 60) / maxMin) * plotH;

      // Total bar
      ctx.fillStyle = s.color;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(cx - barW - 2, pad.top + plotH - hTot, barW, hTot);
      // Moving bar
      ctx.fillStyle = '#34d399';
      ctx.globalAlpha = 0.92;
      ctx.fillRect(cx + 2, pad.top + plotH - hMov, barW, hMov);
      ctx.globalAlpha = 1;

      // Value above bar
      ctx.fillStyle = '#f3f4f6';
      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(fmtDurShort(s.totalSec), cx, pad.top + plotH - Math.max(hTot, hMov) - 7);

      // X label
      ctx.fillStyle = '#d1d5db';
      ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
      const lbl = s.shortLabel.length > 15 ? s.shortLabel.slice(0, 14) + '…' : s.shortLabel;
      ctx.fillText(lbl, cx, pad.top + plotH + 14);
      ctx.fillStyle = '#9ca3af';
      ctx.font = '500 9px "JetBrains Mono", monospace';
      ctx.fillText(`${s.avgSpeedKmh} km/h`, cx, pad.top + plotH + 27);
    });
    ctx.restore();
  }

  // Chart B: Avg & Max Heart Rate per session
  function drawHrSummaryChart(canvas, sessions) {
    const c = prepCanvas(canvas, 185);
    if (!c) return;
    const { ctx, w, h } = c;
    const hrSessions = (sessions || []).filter((s) => Number.isFinite(s.avgHr));
    if (hrSessions.length === 0) {
      drawEmptyMsg(ctx, w, h, 'Ninguna sesión tiene datos de pulsaciones registrados.');
      ctx.restore();
      return;
    }

    const pad = { top: 24, right: 16, bottom: 38, left: 46 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;
    const minHr = 50;
    const maxHr = Math.min(220, Math.max(175, Math.ceil((Math.max(...hrSessions.map((s) => s.maxHr || s.avgHr)) + 12) / 10) * 10));
    const yOf = (v) => pad.top + plotH - ((v - minHr) / Math.max(10, maxHr - minHr)) * plotH;

    // Gridlines
    ctx.font = '500 10px "JetBrains Mono", monospace';
    for (let i = 0; i <= 4; i++) {
      const f = i / 4;
      const v = Math.round(minHr + f * (maxHr - minHr));
      const y = yOf(v);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#9ca3af';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${v}`, pad.left - 6, y);
    }

    // Legend
    ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fb7185';
    ctx.fillRect(pad.left, 6, 10, 8);
    ctx.fillStyle = '#d1d5db';
    ctx.fillText('FC media (lpm)', pad.left + 14, 10);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(pad.left + 108, 6, 10, 8);
    ctx.fillStyle = '#d1d5db';
    ctx.fillText('FC máxima (lpm)', pad.left + 122, 10);

    const groupW = plotW / hrSessions.length;
    const barW = Math.min(24, Math.max(8, groupW * 0.3));

    hrSessions.forEach((s, idx) => {
      const cx = pad.left + groupW * idx + groupW / 2;
      const yAvg = yOf(s.avgHr);
      const yMax = yOf(s.maxHr || s.avgHr);

      ctx.fillStyle = '#fb7185';
      ctx.fillRect(cx - barW - 2, yAvg, barW, pad.top + plotH - yAvg);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(cx + 2, yMax, barW, pad.top + plotH - yMax);

      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fda4af';
      ctx.fillText(String(s.avgHr), cx - barW / 2 - 2, yAvg - 7);
      ctx.fillStyle = '#fca5a5';
      ctx.fillText(String(s.maxHr || s.avgHr), cx + barW / 2 + 2, yMax - 7);

      ctx.fillStyle = '#d1d5db';
      ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
      const lbl = s.shortLabel.length > 15 ? s.shortLabel.slice(0, 14) + '…' : s.shortLabel;
      ctx.fillText(lbl, cx, pad.top + plotH + 14);
    });
    ctx.restore();
  }

  // Chart C & D: Multi-session segment evolution (speed or HR by distance)
  function drawSegmentSeriesChart(canvas, sessions, field, unit, emptyMsg) {
    const c = prepCanvas(canvas, 200);
    if (!c) return;
    const { ctx, w, h } = c;

    const valid = (sessions || []).filter((s) =>
      (s.segments || []).some((seg) => Number.isFinite(seg[field]))
    );
    if (valid.length === 0) {
      drawEmptyMsg(ctx, w, h, emptyMsg);
      ctx.restore();
      return;
    }

    const pad = { top: 22, right: 16, bottom: 28, left: 46 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;

    let maxDist = 0.5;
    let minY = Infinity;
    let maxY = -Infinity;
    valid.forEach((s) => {
      s.segments.forEach((seg) => {
        if (seg.endKm > maxDist) maxDist = seg.endKm;
        const v = seg[field];
        if (Number.isFinite(v)) {
          if (v < minY) minY = v;
          if (v > maxY) maxY = v;
        }
      });
    });

    if (field === 'avgHr') {
      minY = Math.max(40, Math.floor((minY - 10) / 10) * 10);
      maxY = Math.min(220, Math.ceil((maxY + 10) / 10) * 10);
    } else {
      minY = Math.max(0, Math.floor(minY * 0.85));
      maxY = Math.max(minY + 4, Math.ceil(maxY * 1.15));
    }

    const xOf = (km) => pad.left + (km / Math.max(0.1, maxDist)) * plotW;
    const yOf = (v) => pad.top + plotH - ((v - minY) / Math.max(1, maxY - minY)) * plotH;

    // Grid
    ctx.font = '500 10px "JetBrains Mono", monospace';
    for (let i = 0; i <= 4; i++) {
      const f = i / 4;
      const v = minY + f * (maxY - minY);
      const y = yOf(v);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#9ca3af';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${field === 'avgHr' ? Math.round(v) : v.toFixed(1)}`, pad.left - 6, y);
    }

    const xTicks = Math.min(6, Math.max(2, Math.floor(plotW / 80)));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i <= xTicks; i++) {
      const km = (i / xTicks) * maxDist;
      ctx.fillStyle = '#9ca3af';
      ctx.fillText(`${km.toFixed(1)} km`, xOf(km), pad.top + plotH + 7);
    }

    // Draw lines + dots for each session
    valid.forEach((s) => {
      const pts = s.segments.filter((seg) => Number.isFinite(seg[field]));
      if (pts.length === 0) return;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach((seg, idx) => {
        const x = xOf(seg.midKm);
        const y = yOf(seg[field]);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.fillStyle = s.color;
      pts.forEach((seg) => {
        ctx.beginPath();
        ctx.arc(xOf(seg.midKm), yOf(seg[field]), 3, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    // Unit label top-left
    ctx.fillStyle = '#9ca3af';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(unit, pad.left + 4, 4);

    ctx.restore();
  }

  // Chart E: Scatter Plot (Speed X vs Heart Rate Y) + Linear Trendline per session
  function drawSpeedVsHrScatterChart(canvas, sessions) {
    const c = prepCanvas(canvas, 210);
    if (!c) return;
    const { ctx, w, h } = c;

    const pairsBySess = (sessions || [])
      .map((s) => ({
        session: s,
        pts: (s.segments || []).filter((seg) => Number.isFinite(seg.avgHr) && seg.speedKmh > 0.3)
      }))
      .filter((x) => x.pts.length > 0);

    if (pairsBySess.length === 0) {
      drawEmptyMsg(ctx, w, h, 'Necesitas sesiones con pulsaciones para la dispersión Velocidad vs Pulso.');
      ctx.restore();
      return;
    }

    const pad = { top: 20, right: 18, bottom: 32, left: 48 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pairsBySess.forEach(({ pts }) => {
      pts.forEach((p) => {
        if (p.speedKmh < minX) minX = p.speedKmh;
        if (p.speedKmh > maxX) maxX = p.speedKmh;
        if (p.avgHr < minY) minY = p.avgHr;
        if (p.avgHr > maxY) maxY = p.avgHr;
      });
    });
    minX = Math.max(0, Math.floor(minX - 1));
    maxX = Math.max(minX + 3, Math.ceil(maxX + 1));
    minY = Math.max(40, Math.floor((minY - 8) / 10) * 10);
    maxY = Math.min(220, Math.ceil((maxY + 8) / 10) * 10);

    const xOf = (v) => pad.left + ((v - minX) / Math.max(1, maxX - minX)) * plotW;
    const yOf = (v) => pad.top + plotH - ((v - minY) / Math.max(1, maxY - minY)) * plotH;

    // Grid
    ctx.font = '500 10px "JetBrains Mono", monospace';
    for (let i = 0; i <= 4; i++) {
      const f = i / 4;
      const yv = Math.round(minY + f * (maxY - minY));
      const y = yOf(yv);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#9ca3af';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${yv}`, pad.left - 6, y);

      const xv = minX + f * (maxX - minX);
      const x = xOf(xv);
      ctx.beginPath();
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, pad.top + plotH);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`${xv.toFixed(1)}`, x, pad.top + plotH + 6);
    }

    // Axis titles
    ctx.fillStyle = '#5eead4';
    ctx.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Velocidad (km/h) →  [abajo-derecha = mayor eficiencia]', pad.left + plotW / 2, h - 12);
    ctx.textAlign = 'left';
    ctx.fillText('Pulso (lpm)', pad.left + 4, 4);

    // Scatter points & trendline per session
    pairsBySess.forEach(({ session, pts }) => {
      ctx.fillStyle = session.color;
      ctx.globalAlpha = 0.85;
      pts.forEach((p) => {
        ctx.beginPath();
        ctx.arc(xOf(p.speedKmh), yOf(p.avgHr), 4.2, 0, Math.PI * 2);
        ctx.fill();
      });

      // Simple OLS regression trendline when ≥ 3 points
      if (pts.length >= 3) {
        const mx = pts.reduce((a, p) => a + p.speedKmh, 0) / pts.length;
        const my = pts.reduce((a, p) => a + p.avgHr, 0) / pts.length;
        let num = 0, den = 0;
        pts.forEach((p) => {
          num += (p.speedKmh - mx) * (p.avgHr - my);
          den += Math.pow(p.speedKmh - mx, 2);
        });
        if (den > 0.05) {
          const slope = num / den;
          const intercept = my - slope * mx;
          const xs = pts.map((p) => p.speedKmh);
          const x0 = Math.min(...xs);
          const x1 = Math.max(...xs);
          const y0 = Math.max(minY, Math.min(maxY, slope * x0 + intercept));
          const y1 = Math.max(minY, Math.min(maxY, slope * x1 + intercept));
          ctx.save();
          ctx.strokeStyle = session.color;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(xOf(x0), yOf(y0));
          ctx.lineTo(xOf(x1), yOf(y1));
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
    });

    ctx.restore();
  }

  // Chart F: 10-Period Sports Progress Chart (Days / Weeks / Months)
  function drawActivityProgressChart(canvas, buckets, metric = 'km') {
    const c = prepCanvas(canvas, 148);
    if (!c) return;
    const { ctx, w, h } = c;
    const list = Array.isArray(buckets) ? buckets : [];
    if (list.length === 0) {
      drawEmptyMsg(ctx, w, h, 'Sin actividades en este periodo.');
      ctx.restore();
      return;
    }

    const metricMeta = {
      km: { key: 'km', unit: 'km', color: '#38bdf8', dec: 1 },
      time: { key: 'min', unit: 'min', color: '#34d399', dec: 0 },
      kcal: { key: 'kcal', unit: 'kcal', color: '#fb923c', dec: 0 },
      trimp: { key: 'trimp', unit: 'TRIMP', color: '#f43f5e', dec: 0 }
    };
    const meta = metricMeta[metric] || metricMeta.km;
    const vals = list.map((b) => Number(b[meta.key]) || 0);
    const maxVal = Math.max(meta.key === 'km' ? 2 : 10, Math.max(...vals) * 1.18);
    const avgVal = vals.reduce((a, b) => a + b, 0) / vals.length;

    const pad = { top: 18, right: 12, bottom: 26, left: 38 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;

    // Gridlines
    ctx.font = '500 9.5px "JetBrains Mono", monospace';
    for (let i = 0; i <= 3; i++) {
      const f = i / 3;
      const y = pad.top + plotH - f * plotH;
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText((f * maxVal).toFixed(meta.dec), pad.left - 5, y);
    }

    // Average dashed reference line
    if (avgVal > 0) {
      const avgY = pad.top + plotH - (avgVal / maxVal) * plotH;
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(pad.left, avgY);
      ctx.lineTo(pad.left + plotW, avgY);
      ctx.stroke();
      ctx.restore();
    }

    const slotW = plotW / list.length;
    const barW = Math.min(24, Math.max(8, slotW * 0.56));
    list.forEach((b, i) => {
      const v = vals[i];
      const cx = pad.left + slotW * i + slotW / 2;
      const bh = (v / maxVal) * plotH;
      const bx = cx - barW / 2;
      const by = pad.top + plotH - bh;

      ctx.fillStyle = v > 0 ? meta.color : 'rgba(255,255,255,0.08)';
      ctx.globalAlpha = v > 0 ? 0.88 : 0.4;
      ctx.fillRect(bx, by, barW, Math.max(2, bh));
      ctx.globalAlpha = 1;

      if (v > 0) {
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 8.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(v.toFixed(meta.dec), cx, Math.max(pad.top + 8, by - 2));
      }

      ctx.fillStyle = '#9ca3af';
      ctx.font = '600 8.5px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(b.label, cx, pad.top + plotH + 6);
    });

    ctx.restore();
  }

  /**
   * Performance Management Chart (Banister / Coggan EWMA):
   * - CTL (Forma / Chronic Training Load, 42-day EWMA of daily TRIMP)
   * - ATL (Fatiga / Acute Training Load, 7-day EWMA of daily TRIMP)
   * - TSB (Equilibrio / Frescura = CTL - ATL)
   * - ACWR (Acute:Chronic Workload Ratio = ATL / CTL)
   * Also extracts Personal Records (PRs) across all activities.
   */
  function computeTrainingLoadPMC(activities) {
    const list = Array.isArray(activities) ? activities : [];
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const DAY_MS = 86400000;
    const days = 56; // warm-up 14d + 42d chronic window
    const startMs = todayStart - (days - 1) * DAY_MS;

    const dailyTrimp = new Array(days).fill(0);
    const totalZonesMin = [0, 0, 0, 0, 0];
    let maxDist = null;
    let maxAscent = null;
    let maxSpeed = null;
    let maxTrimp = null;
    let bestVo2 = null;
    const prsBySport = {
      senderismo: { maxDist: null, maxAscent: null, maxSpeed: null, maxTrimp: null, bestVo2: null },
      correr: { maxDist: null, maxAscent: null, maxSpeed: null, maxTrimp: null, bestVo2: null },
      bici: { maxDist: null, maxAscent: null, maxSpeed: null, maxTrimp: null, bestVo2: null }
    };

    list.forEach((it) => {
      const m = it.metrics || {};
      const tr = Number(m.trimp) || 0;
      const dMs = Number(it.dateMs) || 0;
      if (dMs >= startMs && dMs < todayStart + DAY_MS) {
        const idx = Math.floor((dMs - startMs) / DAY_MS);
        if (idx >= 0 && idx < days) {
          dailyTrimp[idx] += tr > 0 ? tr : Math.round(((m.totalSec || 0) / 60) * 0.65);
        }
      }

      if (Array.isArray(m.zonesMin) && m.zonesMin.length >= 5) {
        for (let z = 0; z < 5; z++) totalZonesMin[z] += Number(m.zonesMin[z]) || 0;
      } else if (Array.isArray(m.zonesPct) && m.zonesPct.length >= 5 && m.movingSec > 0) {
        for (let z = 0; z < 5; z++) totalZonesMin[z] += ((Number(m.zonesPct[z]) || 0) / 100) * (m.movingSec / 60);
      }

      if (m.totalDistKm > 0 && (!maxDist || m.totalDistKm > maxDist.val)) {
        maxDist = { val: m.totalDistKm, name: it.name, uid: it.uid };
      }
      if (m.ascentM > 0 && (!maxAscent || m.ascentM > maxAscent.val)) {
        maxAscent = { val: m.ascentM, name: it.name, uid: it.uid };
      }
      if (m.totalDistKm >= 0.5 && m.avgSpeedKmh > 0 && (!maxSpeed || m.avgSpeedKmh > maxSpeed.val)) {
        maxSpeed = { val: m.avgSpeedKmh, name: it.name, uid: it.uid };
      }
      if (tr > 0 && (!maxTrimp || tr > maxTrimp.val)) {
        maxTrimp = { val: tr, name: it.name, uid: it.uid };
      }
      if (m.estVo2Max && (!bestVo2 || m.estVo2Max > bestVo2.val)) {
        bestVo2 = { val: m.estVo2Max, name: it.name, uid: it.uid };
      }

      const spKey = String(it.activity || m.activity || 'senderismo').toLowerCase();
      const spBucket = prsBySport[spKey];
      if (spBucket) {
        if (m.totalDistKm > 0 && (!spBucket.maxDist || m.totalDistKm > spBucket.maxDist.val)) {
          spBucket.maxDist = { val: m.totalDistKm, name: it.name, uid: it.uid };
        }
        if (m.ascentM > 0 && (!spBucket.maxAscent || m.ascentM > spBucket.maxAscent.val)) {
          spBucket.maxAscent = { val: m.ascentM, name: it.name, uid: it.uid };
        }
        if (m.totalDistKm >= 0.5 && m.avgSpeedKmh > 0 && (!spBucket.maxSpeed || m.avgSpeedKmh > spBucket.maxSpeed.val)) {
          spBucket.maxSpeed = { val: m.avgSpeedKmh, name: it.name, uid: it.uid };
        }
        if (tr > 0 && (!spBucket.maxTrimp || tr > spBucket.maxTrimp.val)) {
          spBucket.maxTrimp = { val: tr, name: it.name, uid: it.uid };
        }
        if (m.estVo2Max && (!spBucket.bestVo2 || m.estVo2Max > spBucket.bestVo2.val)) {
          spBucket.bestVo2 = { val: m.estVo2Max, name: it.name, uid: it.uid };
        }
      }
    });

    let ctl = 0;
    let atl = 0;
    const fullSeries = [];
    for (let i = 0; i < days; i++) {
      ctl = ctl + (dailyTrimp[i] - ctl) / 42;
      atl = atl + (dailyTrimp[i] - atl) / 7;
      const d = new Date(startMs + i * DAY_MS);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const dayTsb = ctl - atl;
      const dayAcwr = ctl >= 0.5 ? atl / ctl : atl > 0 ? 1.0 : 0;
      fullSeries.push({
        date: iso,
        trimp: Math.round(dailyTrimp[i]),
        ctl: Number(ctl.toFixed(1)),
        atl: Number(atl.toFixed(1)),
        tsb: Number(dayTsb.toFixed(1)),
        acwr: Number(dayAcwr.toFixed(2))
      });
    }
    const dailySeries = fullSeries.slice(days - 42); // Last 42 days

    // Foster Training Monotony & Strain (last 7 days)
    const last7 = dailyTrimp.slice(days - 7);
    const weeklyLoad = Math.round(last7.reduce((a, b) => a + b, 0));
    const mean7 = weeklyLoad / 7;
    const var7 = last7.reduce((a, x) => a + Math.pow(x - mean7, 2), 0) / 6; // sample variance
    const sd7 = Math.sqrt(Math.max(0, var7));
    const monotony = sd7 > 0.5 ? Number(Math.min(5, mean7 / sd7).toFixed(2)) : weeklyLoad > 0 ? 2.5 : 0;
    const strain = Math.round(weeklyLoad * monotony);

    // Seiler 80/20 Polarization Index across aggregated HR zones
    const totZMin = totalZonesMin.reduce((a, b) => a + b, 0);
    const zonesMinRounded = totalZonesMin.map((v) => Number(v.toFixed(1)));
    const zonesPctAgg = totZMin > 0.5 ? totalZonesMin.map((v) => Number(((v / totZMin) * 100).toFixed(1))) : [0, 0, 0, 0, 0];
    let polarizationIndex = null;
    let polarizationLabel = 'Sin pulso';
    if (totZMin > 1) {
      const zLow = zonesPctAgg[0] + zonesPctAgg[1]; // Z1 + Z2
      const zMid = zonesPctAgg[2]; // Z3 ("Grey zone")
      const zHigh = zonesPctAgg[3] + zonesPctAgg[4]; // Z4 + Z5
      const ratio = ((zLow / 100) / Math.max(0.01, zMid / 100)) * Math.max(0.01, zHigh / 100) * 100;
      polarizationIndex = Number(Math.max(0, Math.log10(Math.max(1, ratio))).toFixed(2));
      if (zLow >= 72 && zHigh >= 10 && polarizationIndex >= 1.8) polarizationLabel = 'Polarizado (80/20)';
      else if (zLow > zMid && zMid >= zHigh) polarizationLabel = 'Piramidal';
      else if (zMid >= 28) polarizationLabel = 'Zona Gris (Z3)';
      else if (zHigh >= 30) polarizationLabel = 'Alta Intensidad';
      else polarizationLabel = 'Base Aeróbica';
    }

    const tsb = ctl - atl;
    const acwr = ctl >= 0.5 ? atl / ctl : atl > 0 ? 1.0 : 0;

    let statusLabel = 'Sin carga';
    let statusClass = 'pmc-neu';
    if (ctl >= 0.5 || atl >= 0.5) {
      if (acwr > 1.5) {
        statusLabel = 'Sobrecarga';
        statusClass = 'pmc-danger';
      } else if (acwr > 1.3) {
        statusLabel = 'Carga alta';
        statusClass = 'pmc-warn';
      } else if (acwr >= 0.8) {
        statusLabel = 'Óptimo';
        statusClass = 'pmc-ok';
      } else {
        statusLabel = 'Fresco';
        statusClass = 'pmc-fresh';
      }
    }

    return {
      ctl: Number(ctl.toFixed(1)),
      atl: Number(atl.toFixed(1)),
      tsb: Number(tsb.toFixed(1)),
      acwr: Number(acwr.toFixed(2)),
      statusLabel,
      statusClass,
      weeklyLoad,
      monotony,
      strain,
      zonesMin: zonesMinRounded,
      zonesPct: zonesPctAgg,
      polarizationIndex,
      polarizationLabel,
      dailySeries,
      prs: { maxDist, maxAscent, maxSpeed, maxTrimp, bestVo2 },
      prsBySport
    };
  }

  /**
   * 42-day PMC Chart (CTL Forma, ATL Fatiga, TSB Frescura bars) on HiDPI Canvas.
   */
  function drawPmcChart(canvas, pmc, hoverIdx = null) {
    if (!canvas) return;
    const series = pmc && Array.isArray(pmc.dailySeries) ? pmc.dailySeries : [];
    const prep = prepCanvas(canvas, 148);
    if (!prep) return;
    const { ctx, w, h } = prep;
    ctx.clearRect(0, 0, w, h);

    if (series.length < 2) {
      ctx.fillStyle = '#9ca3af';
      ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Sin suficientes días de carga para PMC.', w / 2, h / 2);
      ctx.restore();
      return;
    }

    const pad = { top: 20, right: 32, bottom: 22, left: 30 };
    const plotW = Math.max(40, w - pad.left - pad.right);
    const plotH = Math.max(40, h - pad.top - pad.bottom);

    const maxLoad = Math.max(10, ...series.map((d) => Math.max(d.ctl || 0, d.atl || 0))) * 1.15;
    const maxAbsTsb = Math.max(10, ...series.map((d) => Math.abs(d.tsb || 0))) * 1.25;

    const xOf = (i) => pad.left + (i / Math.max(1, series.length - 1)) * plotW;
    const yLoad = (v) => pad.top + plotH - (Math.max(0, v) / maxLoad) * plotH;
    const yTsbZero = pad.top + plotH * 0.55;
    const yTsb = (v) => yTsbZero - (v / maxAbsTsb) * (plotH * 0.4);

    // Background grid
    ctx.strokeStyle = 'rgba(148,163,184,0.16)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 3; g++) {
      const gy = pad.top + (plotH * g) / 3;
      ctx.beginPath();
      ctx.moveTo(pad.left, gy);
      ctx.lineTo(pad.left + plotW, gy);
      ctx.stroke();
      const val = Math.round(maxLoad * (1 - g / 3));
      ctx.fillStyle = '#9ca3af';
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(val), pad.left - 4, gy);
    }

    // TSB Bars centered at yTsbZero
    const barW = Math.max(1.8, (plotW / series.length) * 0.56);
    series.forEach((d, i) => {
      const tsb = Number(d.tsb) || 0;
      const bx = xOf(i) - barW / 2;
      const by = yTsb(tsb);
      const topY = Math.min(yTsbZero, by);
      const bh = Math.max(1, Math.abs(by - yTsbZero));
      ctx.fillStyle = tsb >= 0 ? 'rgba(52,211,153,0.34)' : 'rgba(244,63,94,0.30)';
      ctx.fillRect(bx, topY, barW, bh);
    });

    // Zero TSB dashed reference line
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(148,163,184,0.35)';
    ctx.beginPath();
    ctx.moveTo(pad.left, yTsbZero);
    ctx.lineTo(pad.left + plotW, yTsbZero);
    ctx.stroke();
    ctx.restore();

    // Right Y-axis TSB labels
    ctx.fillStyle = '#6ee7b7';
    ctx.font = '600 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`+${Math.round(maxAbsTsb)}`, pad.left + plotW + 3, yTsb(maxAbsTsb));
    ctx.fillStyle = '#fca5a5';
    ctx.fillText(`-${Math.round(maxAbsTsb)}`, pad.left + plotW + 3, yTsb(-maxAbsTsb));

    // CTL Area + Line (Forma)
    ctx.beginPath();
    ctx.moveTo(xOf(0), pad.top + plotH);
    series.forEach((d, i) => ctx.lineTo(xOf(i), yLoad(d.ctl || 0)));
    ctx.lineTo(xOf(series.length - 1), pad.top + plotH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56,189,248,0.18)';
    ctx.fill();

    ctx.beginPath();
    series.forEach((d, i) => {
      if (i === 0) ctx.moveTo(xOf(i), yLoad(d.ctl || 0));
      else ctx.lineTo(xOf(i), yLoad(d.ctl || 0));
    });
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // ATL Line (Fatiga)
    ctx.beginPath();
    series.forEach((d, i) => {
      if (i === 0) ctx.moveTo(xOf(i), yLoad(d.atl || 0));
      else ctx.lineTo(xOf(i), yLoad(d.atl || 0));
    });
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 1.75;
    ctx.stroke();

    // Legend top-left
    ctx.font = '700 9px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('● CTL Forma', pad.left, 4);
    ctx.fillStyle = '#f97316';
    ctx.fillText('● ATL Fatiga', pad.left + 68, 4);
    ctx.fillStyle = '#34d399';
    ctx.fillText('▮ TSB Frescura', pad.left + 138, 4);

    // X-axis date ticks (start, mid, end)
    const tickIdxs = [0, Math.floor((series.length - 1) / 2), series.length - 1];
    ctx.fillStyle = '#9ca3af';
    ctx.font = '600 9px "JetBrains Mono", monospace';
    ctx.textBaseline = 'top';
    tickIdxs.forEach((ti, k) => {
      const iso = series[ti] && series[ti].date ? series[ti].date.slice(5) : '';
      const label = iso ? `${iso.slice(3, 5)}/${iso.slice(0, 2)}` : '';
      ctx.textAlign = k === 0 ? 'left' : k === 2 ? 'right' : 'center';
      ctx.fillText(label, xOf(ti), pad.top + plotH + 6);
    });

    // Optional hover indicator
    if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < series.length) {
      const d = series[hoverIdx];
      const hx = xOf(hoverIdx);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, pad.top);
      ctx.lineTo(hx, pad.top + plotH);
      ctx.stroke();

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(hx, yLoad(d.ctl || 0), 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(hx, yLoad(d.atl || 0), 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  global.SportsAnalytics = {
    SESSION_PALETTE,
    fmtNum,
    fmtDur,
    fmtPace,
    clearMetricsCache,
    analyzeExecutionMetrics,
    compareTwoExecutionsSpatially,
    computeTrainingLoadPMC,
    drawPmcChart,
    getDeltaSpeedColor,
    getDeltaHrColor,
    drawTimeComparisonChart,
    drawHrSummaryChart,
    drawSegmentSpeedChart: (canvas, sessions, segM) =>
      drawSegmentSeriesChart(
        canvas,
        sessions,
        'speedKmh',
        segM === 'slope' ? 'km/h · tramos por pendiente' : `km/h · tramos de ${segM} m`,
        'Sin datos de velocidad por tramos.'
      ),
    drawSegmentHrChart: (canvas, sessions, segM) =>
      drawSegmentSeriesChart(
        canvas,
        sessions,
        'avgHr',
        segM === 'slope' ? 'lpm · tramos por pendiente' : `lpm · tramos de ${segM} m`,
        'Sin datos de pulsaciones por tramos.'
      ),
    drawSpeedVsHrScatterChart,
    drawActivityProgressChart
  };
})(window);
