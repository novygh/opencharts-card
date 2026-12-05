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

## DEV security and distribution review — tenth pass

- The historical ADR above describes the initial snapshot, not the current implementation. GraphEntry and the typed legacy normalization port are now active. ECharts owns both grids and chart interaction; the native overview has a distinct stack namespace, geometry and paint configuration within the same ECharts instance. Source series and HA history remain authoritative.
- Build workflow references exact verified commits of the existing v4 GitHub Actions, rather than mutable major tags. Checkout does not persist credentials; the public baseline fetches remain read-only. Publication requires an explicit dispatch on the DEV branch after the full build gate; no publication is triggered by normal pushes. Re-evaluate action pins for future security updates.
- All six delivered non-checksum files are covered by SHA256SUMS, and all five source payloads by build-info. The package audit compares bytes to their build inputs and checks commit identity. Checksums are integrity evidence, not signatures or an independent authentication mechanism.
- No HACS listing, default branch modification, live device installation or original renderer runtime authorized. See INSTALL-DEV.md and LICENSE-AUDIT.md.
