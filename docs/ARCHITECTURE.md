# Architecture decision record 001

Reference: RomRider/apexcharts-card@83c226f56e5e284d92bab918cbab7879dc7f9809.

- Preserve GraphEntry history/cache, statistics, transformation, generator and bucket logic. Import after auditing dependencies and adding golden fixtures; no upstream code has been ported in this snapshot.
- Preserve the external config interfaces and generated checker, change only the card tag; keep legacy template key. Record every README/TypeScript difference.
- Extract time ranges, axis autoscaling, offsets, header, colors and actions from the 1716-line card. Convert at the boundary, not inside the data pipeline.
- Replace apex-layouts.ts with an Apex option compatibility translator and normalized model. Keep apex_config precedence and track consumed leaf paths. Unsupported keys must report the complete path; never pass arbitrary objects into ECharts.
- Implement callback compatibility for documented EVAL contexts with explicit supported fields and diagnostics; arbitrary Apex internals and arbitrary JS cannot be guaranteed equivalent. Treat dashboard-supplied JS as trusted executable configuration, never evaluate remote input. Do not claim a sandbox.
- Remove ApexCharts global, constructor, render/updateOptions/destroy/hideSeries, internal axes.w.globals, ApexOptions, all locale imports; replace with renderer lifecycle, explicit viewport state and Intl localization. Preserve chart/brush independent instances and disposal.
- Cache namespace must be distinct from upstream; never mutate HA recorder. Keep UTC milliseconds in model; test HA server timezone, browser timezone and DST before migrating legacy behavior.
- Use synthetic golden fixtures from upstream test dashboard; compare identical data arrays and time bounds before pixel comparisons. No private config in public repository.
- Alias custom:apexcharts-card: an optional separate exclusive resource, only after removing the old resource and reloading browser. An alias cannot safely claim that name if legacy card will register later; main bundle never registers it.
- HACS: publish opencharts-card.js as release asset only after build, license bundle and validation. No stable release until compatibility inventory passes.

Milestone 0.1 gate: pinned source, actual engine smoke and browser rendering, reproducible build and initial license audit. This snapshot meets only model/adapter mock tests and source inspection.
