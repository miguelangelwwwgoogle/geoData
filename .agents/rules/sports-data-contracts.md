---
trigger: always_on
---

# Sports Data Contracts & Non-Regression Rules

- **Canonical Field Names:**
  - `GPXEngine.analyzeTrack(pts, ...)` returns `{ distanceKm, ascentM, descentM, points[] }` (NOT `distKm` or `ascent`).
  - `HealthEngine.computeHealthStats(track, existingHealth, userProfile)` returns `zonesPct` as a **5-element Array** `[z1, z2, z3, z4, z5]` (percentages summing to ~100), weighted by real elapsed time `dt` (clamped `1..30s`) when timestamps exist.
  - `SportsAnalytics.analyzeExecutionMetrics(track, opts)` exposes `{ distanceKm, movingSec, totalSec, avgSpeedKmh, gapKmh, vam, cardiacDriftPct, trimp, tss, ef, zonesPct, segments, ... }`.
  - `state.record.statsAcc` holds live incremental recording accumulators (`distM`, `ascentM`, `descentM`).
  - `computeFollowProgress(...)` exposes `offTrackMeters` and `nextPoi.poi.name`.
- **Single Source of Truth:** Put physiological calculations (HR zones, Tanaka/manual HRmax, LTHR, recovery score, TRIMP/calories) in `js/health.js`, deterministic automatic segmentation (fixed distance / slope changes) in `js/segments.js`, and performance analytics/charts (GAP:FC drift, PMC 42d, Foster, Seiler 80/20) in `js/analytics.js`.
- **Post-Activity Scope & Simple Mode Protection:**
  - Do NOT alter live GPS recording, `GpsRecordingService.kt`, live navigation, or live alerts when iterating on post-activity sports analysis.
  - Gate advanced training panels (PMC 42d, multi-metric overlays, Health Connect recovery HRV/sleep, RPE, detailed segments) out of `body.ui-mode-simple` so normal hiking remains clean and uncluttered.
