# Controlled HA trial — readiness assessment

## Decision and evidence boundary

**GO for a separate, owner-approved DEV test dashboard using the fully green artifact from CI 47537117414, implementation `90e769f95b9c543fa487c71f90148a695434303f`. NO-GO for production replacement, main merge, stable release or HACS publication.**

The candidate has laboratory evidence, not live HA evidence. Use the commit-matched artifact, not an arbitrary branch tip. The verified candidate includes fifteenth-pass responsive native/raw Y axis replacement, alternate overview domain, signed/mixed percentage geometry, threshold gradient/state paint precedence, independent log overview and fixed orthogonal shifted decorations. The final mixed fill-type array patch is not yet a trial candidate until full CI 47537408219 is verified. Check the current checkpoint before selecting a newer artifact; unconfirmed branch tips are not trial candidates. Review [STATUS.md](STATUS.md), [APEX-CONFIG.md](APEX-CONFIG.md) and [INSTALL-DEV.md](INSTALL-DEV.md). No HA changes have been performed.

## Test order and acceptance

| Stage | Controlled check | Acceptance evidence |
|---|---|---|
| 1. Resource | Verify SHA256SUMS, add separate DEV JS resource with commit token, preserve ApexCharts | No module or duplicate-element error, original cards still render |
| 2. One read-only card | Duplicate trusted existing timeline YAML; change root type only | Correct entity values, timestamps, axis units, range and update cadence |
| 3. Recorder | Compare history across unavailable/missing values, long intervals and statistics; do not change recorder configuration | No fabricated samples, expected grouping and raw values, no abnormal API errors |
| 4. Existing configurations | Progressively copy actual dashboard cards and template mapping, including energy, multi-axis, stacked, circular and brush charts | Same intended data, valid geometry, explicit unsupported-combination errors instead of silent corruption |
| 5. Presentation and gestures | Test themes, sections, resizing, browser and touch zoom, pan, brush, legend toggles, labels, tooltips and download | No stale selection or bounds, no console exceptions; exports match visible scope and documented raw-data behavior |
| 6. Lifecycle | Reload, navigate, background/resume, reconnect, cold and warm cache; include wall panel and desktop | Stable update counts and memory trend, no runaway polling or retained cards |
| 7. Actions | Test only deliberately selected non-destructive actions; inspect trusted EVAL/transforms/generators before copying | Expected event/context/action only, no uncontrolled device calls |

Do not alter active production dashboards, recorder retention, DB settings or original ApexCharts resources. Keep a backup/export of original configuration. Start with one card and add others only after checking data and browser console. Use the rollback procedure in INSTALL-DEV.md if a wrong reading, unexpected device operation, repeated request loop, resource conflict or persistent frontend error occurs.

Record the exact artifact SHA/CI, actual HA frontend and HACS versions (when relevant), browser/device, sanitized configuration, expected vs actual values and timestamps, screenshot/console/network evidence, and reproduction steps for each failure. Do not include access tokens, private URLs or unrelated personal history in public issues. Longer-duration panel testing must measure actual elapsed time and request/memory trends; synthetic 90-second tests cannot substitute for it.

## Outstanding limitations

- Both apex_config rows remain partial; the 865/871 leaf mapping and six reviewed limitations are not complete cross-product parity.
- Explicit combination guards remain for signed percentage total annotations and last-only radii, exact signed clipping, competing paint/threshold/state settings, structured/horizontal/linked/overview/selection and autoscale combinations, conflicting brush domains and selection spans, log Y/XY gestures or callbacks, responsive data/engine shape changes, and dynamic tick-axis decoration offsets.
- Radar explicit compatible intervals, radial labels and range/dumbbell geometry have additional bounded evidence. Incompatible intervals, exact special geometry/label placement, raster/visual parity, responsive structure and some defaults/combinations still require further evidence. Linked log autoscaling and disposal, grouped zoom and overview class projection are recorded separately in the fourteenth-pass checkpoint; only fully verified commits qualify for a trial.
- Original ApexCharts.js execution is not licensed for competing-product development under the pinned terms without separate permission. Static source and MIT card comparisons are evidence of bounded behavior, not an original renderer parity run.
- Live HA history/WS/statistics, frontend themes/actions, device performance and long-duration stability remain unverified. HACS discovery/install, actual release packaging delivery and independent review remain separate gates.

This decision is not a declaration that all laboratory possibilities have been exhausted. It authorizes no installation or release; the owner decides whether to start the controlled trial.
