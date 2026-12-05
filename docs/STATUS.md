# Development status — 2026-12-04

- Source reference pinned, upstream source port pending.
- CI 47389779976: 8 core tests and real ECharts SVG SSR passed; build failed on tslib exports.
- CI 47389953853: npm ci, 8 core tests, real ECharts SVG SSR, JS build, actual Chrome canvas smoke test (render, reconnect, coexistence and unsupported config rejection), and artifact upload all passed.
- Candidate lockfile from the second run parsed and checked for expected versions, npm registry sources, integrity hashes and declared licenses. The dependency list has 30 package entries, including 3 runtime entries; ApexCharts is absent. Lockfile is now committed. Full package-level security review pending: npm reported one moderate vulnerability. The next CI run records the detailed audit. No release or HA installation.
- Compatibility inventory is preliminary; no YAML parity claimed.

- CI 47390496690: ECharts 6.1.0 and zrender 6.1.0 upgrade passed all smoke tests; npm audit reports zero known vulnerabilities. Updated lockfile committed; CI now fails on moderate or higher audit findings. No release or HA installation.

## DEV branch — 2026-12-04

The main branch remains the initial synthetic prototype. Development branch dev/graphentry-port now integrates the pinned GraphEntry data layer, normalization, real ECharts bundle, cache isolation, timeline and circular types, header state/gestures, brush, initial responsive/EVAL/tooltip compatibility and legend selection. CI 47398930082 passed 51 automated tests plus Chrome fixture and license collection (23 runtime dependencies), npm audit zero reported vulnerabilities. See COMPATIBILITY.csv for conservative evidence classifications. No production installation or release; live HA and complete legacy fixture parity remain pending.

- CI 47400422789: full pinned YAML audit 43/51 accepted and 55 automated tests plus Chrome passed. CI 47400798571: 48/51 accepted, 59 tests plus Chrome passed, no regressions from initial baseline, zero npm audit findings. Reviewed baseline raised to 48. Remaining rejected configurations documented; accepted fixtures have not all been rendered or run through actual data pipeline.

- CI 47401448667: 51/51 constructor acceptance, 62 tests, Chrome PASS, zero npm audit findings. Added runtime audit, no release.

- CI 47401922760: 51/51 constructor and 51/51 synthetic-data/real-SVG runtime audit; 62 tests and build passed; Chrome DevTools startup timeout before fixture. Added runtime gate and extended Chrome launch timeout, browser assertions unchanged.

- CI 47402246840 completed successfully, including both 51-card regression gates and Chrome. Added offline dry-run/copy migration, HACS manifest, checksummed CI DEV artifact, test installation/rollback docs and explicit opt-in prerelease workflow. No public release or default branch promotion performed.

## Compatibility expansion checkpoint — CI 47446992189

Verified code HEAD: b560d94830650401f63a4d72bb9c2df05e43cd80. Full CI successful: https://github.com/novygh/opencharts-card/actions/runs/47446992189

- Implemented grouped extensions for axis label palettes, multiline callbacks, crosshair, detached tooltip callback context and series-colored rows, zoom range callbacks, chart geometry/resize behavior, locale packs, line/area thresholds and fill baseline, chart lifecycle/pointer/brush events, and safe custom toolbar graphics and actions.
- 1061 API paths: 617 mapped-subset, 254 pending, 188 container-unreviewed, 2 reviewed limitations. Of 871 leaf paths: 616 mapped-subset, 254 pending, 1 reviewed limitation. These are conservative mapping counts, not full parity claims.
- Legacy 123/123, core 8/8, real-engine 17/17; upstream acceptance 51/51; real SVG rendering 51/51; actual Chrome fixture PASS; build PASS; npm audit zero vulnerabilities reported.
- Intermediate CI failures (strict type checks, fixture configuration, duplicate browser test binding and inventory path mismatch) corrected. Browser runner now records uncaught runtime exceptions on failure.
- Next grouped scope: advanced custom tooltip content, safe HTML rendering and layout; then remaining annotation and chart-shape gaps. Preserve existing gates and conservative matrix. Full ApexCharts parity and real Home Assistant validation remain pending. No production installation or release; default branch unchanged.

## Compatibility expansion checkpoint — CI 47448765782

Verified code: `94642077b95f0895ba4864d64aa2bd618d151da4`.

- Custom HTML tooltip callbacks, per-series callback arrays, sanitized HTML, class and layout support.
- Native annotation overlays, offsets and partial widths, local/embedded raster images, IDs, label and point event routing.
- Contextual and multiline data/legend label formatters, marker click/double click, pie label offsets, radial hollow image clipping and bar-label clicks.
- Inventory: 660 mapped-subset, 211 pending, 188 container-unreviewed, 2 reviewed limitations; 659/871 leaf paths mapped-subset. This is coverage, not full parity.
- CI: 129 legacy + 9 core + 19 engine tests passed; all 51 accepted upstream configurations remain accepted and rendered; browser and build gates passed; npm audit zero vulnerabilities.
- Limits: bounded tooltip HTML allowlist; local HA or bounded embedded raster images; cross-card linked brush and additional data shapes remain pending. No live HA deployment or production release. Publish-dev job skipped in this run.

## Compatibility expansion checkpoint — CI 47455252889

Verified code: `3a4f6b52e2c90c4f200f2c41e9dc6a9bdbe6ff48`. Full CI successful: https://github.com/novygh/opencharts-card/actions/runs/47455252889

- Linked cross-card brush: named single/multiple targets, late mounting, bounded absolute ranges, autoscaling, clearing, reverse synchronization and feedback-loop protection.
- Native image fills (bounded local/embedded raster), independent stroke paint, circular patterns, cumulative responsive visual overrides with source data preservation, foreground/background grid, duplicate axis labels and gradient crosshair.
- Custom legend marker graphics using safe self-contained native SVG or bounded text, independent marker offsets, trusted EVAL callbacks and native legend click context.
- Inventory: 1061 paths; 694 mapped-subset, 178 pending, 187 container-unreviewed, 2 reviewed limitations. Leaf paths: 692 mapped-subset, 178 pending, 1 reviewed limitation, total 871. Coverage is not full API parity.
- CI: 134 legacy + 9 core + 22 engine tests passed (165 total); all 51 pinned fixtures accepted and rendered; build and real Chrome browser gate passed, including linked brush and custom artwork; npm audit zero vulnerabilities reported. Verified DEV package assembled; publish-dev skipped.
- Intermediate failures corrected: image validation fixture path, native brush event verification rather than inspecting internal state, and legend EVAL validation before literal string validation. No existing regression gate removed.
- Remaining scope: root labels and series presentation metadata with HA history precedence, additional chart data shapes, remaining styling and callback options, and expanded live HA validation. Arbitrary external images/HTML and raw engine data are not supported. No production installation, main branch promotion or public release.

## Compatibility expansion checkpoint — CI 47458229606

Verified code: `b3f1de5d7d2bf1b8ccba68471e72555b61fb8293`. Full CI successful: https://github.com/novygh/opencharts-card/actions/runs/47458229606

- HA-owned timeline series metadata: names, colors, initial visibility, stack groups, z-index and empty data placeholders. Root circular labels and matching chart.type declarations. Raw data replacement and incompatible shapes are rejected.
- Native polar area, heatmap and radar renderers. Heatmap retains real time columns and source values, supports distributed/inverse/negative shading, range paint and foreground; real canvas color and source click tests passed. Radar requires aligned non-null history (3–60 vertices), independent ring and spoke styles. Numeric X coordinates and category display labels preserve original timestamps.
- Inventory: 724 mapped-subset, 150 pending, 187 unreviewed containers; 721/871 leaf paths mapped-subset. Former series and chart.type limitations moved into partial mappings, not eliminated as behavioral restrictions.
- CI: 138 legacy + 9 core + 25 engine tests passed; all 51 pinned fixtures accepted and rendered, Chrome and security gates passed. No public release or live HA installation.
- Follow-up code `260ad6b71c65e0b014eb547e5867b6c0631c0658`: named heatmap ranges and circular sector borders, with additional tests; CI 47458592093 completed successfully: 139 legacy + 9 core + 26 engine tests (174 total), both 51-fixture gates, Chrome, build and zero npm audit findings. Final inventory: 725 mapped-subset, 149 pending, 187 unreviewed containers; 722/871 leaf paths mapped-subset. https://github.com/novygh/opencharts-card/actions/runs/47458592093
- Resume with remaining data-shape compatibility (treemap, range/candle/box/bubble require explicit HA source contracts), grouped legend and remaining axis/marker/annotation styles. Preserve existing gates and conservative matrix; do not treat mapped-subset as verified parity.

## DEV checkpoint — CI 47462815045

Verified code: `f9f74adbffee58091e2646fd55c111f165128fb9`. Full CI successful: https://github.com/novygh/opencharts-card/actions/runs/47462815045

- Since the previous checkpoint: scalar and grouped history treemap, grouped legends and heatmap categories; structured generator charts (candlestick/OHLC, boxPlot, bubble, rangeBar, dumbbell, rangeArea); root/per-series object parsing; slope and 2D/3D funnel; independent X/Y border, tick and grid-line offsets. Existing source contracts and explicit rejection of incompatible combinations remain in place.
- 150 legacy + 9 core + 34 engine tests passed (193 total); 51 reference configurations accepted and 51 rendered; Chrome (including actual heatmap, treemap, structured box, funnel source clicks and shifted border rendering), build and npm security gates passed.
- Pinned inventory: 1061 paths, 871 leaves; 797 mapped-subset paths, including 794 leaves; 77 pending, 187 unreviewed containers. Mapping is not full parity.
- Next: use the CI inventory artifact to distinguish already implemented but unclassified nested paths (series metadata and gradient stops) from actual gaps. Continue axis border span/axis offsets, null markers and grouped zero bars, annotation styling and per-point metadata/paint/goal contracts; treat raw engine data replacement, internal options, CSP and arbitrary markup as distinct design/security questions. Add behavior and runtime tests rather than count-only changes. No stable release or HA installation.

## DEV checkpoint — public engine leaf inventory complete — CI 47465456239

Verified implementation commit: `5f157683f65aca4dc26186a77952b363b2ad4d89`. Full CI successful: https://github.com/novygh/opencharts-card/actions/runs/47465456239

- Branch: `dev/graphentry-port`. Resumed from `83baaf8`, previously verified implementation `f9f74ad`. Nine implementation/fix commits in this continuation before this documentation checkpoint.
- Pinned ApexCharts.js 5.3.3 API inventory: 1,061 paths, 871 leaf paths. 851 mapped-subset paths (848 leaves), 23 reviewed limitations (all leaves), 187 unreviewed container paths, **0 pending leaf paths**. Mapped leaf coverage **848/871 = 97.36%**; classified leaf coverage 871/871 = 100%. These are different metrics. Neither is functional parity. The authoritative classification is `docs/engine-option-status.json` and the CI audit artifact.
- Added/verified nested HA series metadata and gradient stops, independent X-axis border spans, allowlisted SVG point annotations and events, HA-source-matched point metadata and per-point solid/gradient/pattern/local-image paint, complete numeric X-axis group translation, grouped zero-bar compaction, pixel point width/height overrides, and goal marker geometry/style/tooltips in both orientations.
- Explicit limitations: engine-specific DOM CSS classes, stylesheet/CSP settings, internal sorting/conversion flags, null marker placement, negative-range-specific treemap shading, stroke decals, undocumented nonempty annotation shapes, and nonvisual treemap range names. Empty shape defaults and validated treemap name metadata are accepted; limitations are not mapped support. Point data objects do not replace HA-owned history. Numeric axis and custom bar geometry have deliberately bounded supported combinations; see APEX-CONFIG.md.
- Full CI: **158 legacy + 9 core + 39 engine = 206/206** automated tests; unchanged upstream YAML constructor acceptance **51/51**, synthetic HA pipeline and real ECharts SVG render **51/51**; offline migration, build, actual Chrome canvas fixtures (including safe SVG annotations, compact bar/goal pixel paint and real source click), security gate and DEV artifact assembly passed; npm audit zero vulnerabilities reported. All regression gates retained.
- Intermediate failures repaired rather than bypassed: SVG fixture Y bounds, TypeScript null narrowing, empty series.data placeholders and source-history anchor overlay matching. Final run fully green.
- Next stage is the separate verification/remediation audit using the user's prepared prompt. Review all mapped subsets, 23 limitations, 187 unreviewed containers, conflicting combinations, actual HA behavior and upstream visual equivalence; do not treat leaf inventory completion as product parity. Do not start installation on real HA, merge to main, or release until explicitly authorized. Publish-dev skipped. Resume at current branch HEAD (this documentation checkpoint), with the implementation SHA above as verified code base.


## DEV checkpoint — verification/remediation pass — CI 47470683593

Verified code/test commit: `7a276177595996f5b29acb85f57427ed712a611a`. [Full CI](https://github.com/novygh/opencharts-card/actions/runs/47470683593) successful. Resume at current documentation HEAD. See [FINAL-VERIFICATION-AUDIT.md](FINAL-VERIFICATION-AUDIT.md) for precise evidence, remaining gates and disposition.

- 865/871 mapped-subset leaves (99.31%); 6 reviewed limitations; 0 pending leaves. 871/871 classified. Total paths 1061; 190 containers, of which 187 unreviewed. Independent declaration checker agrees 1053/1053 paths; default union adds 8 paths.
- All 865 mapped leaves observed in successful translation (865/865); not per-leaf functional or visual parity. Zero individually certified complete-parity leaves.
- 224/224 JS/TS tests (173 legacy, 9 core, 42 engine); 8/8 migration tests; 51/51 original YAML constructor and 51/51 synthetic HA + ECharts SVG SSR; actual Chrome, security, license and repeated build, package checks PASS.
- 17 former limitations remediated; signed treemap, isolated null markers, stroke patterns, safe CSS projection; input safety, grouped-bar precomputation, HA language/timezone refresh; stronger tests, inventory and distribution gates.
- **CONDITIONAL PASS for owner-authorized isolated HA test only. Full parity not certified.** 187 containers and explicit comparison/verification gaps remain. No actual HA installation, main merge or release; publish-dev skipped. Use exact CI artifact and rollback guidance only after explicit owner authorization.


## Second verification/remediation pass — CI 47511652748

Verified implementation: `15dfa94a009268feb8149ec5374fb33ce9173333`. [Full CI](https://github.com/novygh/opencharts-card/actions/runs/47511652748) passed; publish-dev skipped. Resume at the documentation commit that adds this checkpoint. The prior audit and numerical mapping inventory are retained as historical evidence.

- No increase in mapping denominator or mapped-subset count: 865/871, six reviewed limitations. All 190 containers, including the 187 previously unreviewed, were observed rejecting an injected unknown child; 189 reject the invalid scalar mutation, with the intentional typed string shorthand `yaxis.title`. All 865 mapped leaves were challenged with invalid object input; 864 rejected it, and `series.data.meta` intentionally accepts bounded JSON metadata. This is negative-contract evidence, not exhaustive container semantics.
- Positive sensitivity: 857/865 leaf paths changed translated output on removal or valid alternative; eight additional paths rejected removal as required. Zero unresolved sensitivity paths. The CI gate preserves these results and the two intentional negative-contract exceptions; six previously insensitive paths now have additional explicit native engine option assertions. No assertion of full value-domain, default, combination or pixel equivalence. Detailed per-path evidence is in CI artifact `translation-test-evidence`.
- 238/238 JS/TS tests (187 legacy, nine core, 42 engine); eight offline migration tests; 51/51 immutable upstream YAML constructor and SVG runtime fixtures. New independent actual custom-element Chrome canvas gate: 51/51 original configurations with root tag only changed, using synthetic states/REST/WS and a mocked Lovelace template hierarchy. All rendered and painted pixels; no original engine comparison.
- 268 card-level scope/option rows refreshed: 239 fixture-tested, 16 partial, two unsupported (`toggle-menu` action and associated haptic scope), seven HA/extension-host-owned, two removed in pinned upstream, two nested inventory aliases. No pending classification. These are rows, not independent features or a product parity percentage.
- Functional fixes: history bucket search, bounded pathological bucket counts, future-only empty previous bucket handling, nonfinite history readings, per-entry transform compilation, callback isolation, explicit HA 12/24-hour preference and refresh, negative delay validation, host-owned config metadata, exact HA sections sizing contract, gesture disposal and haptic feedback, array stroke_dash, source-backed radial percentage/name/hover defaults and radial name formatter outside the pinned declaration inventory. No weakening of existing gates.
- History comparison: actual pre-audit `d9b7bbd` and current GraphEntry, identical locked dependencies, identical 24,000 synthetic samples, five alternating measured runs after warmup and exact output equality. Final run median grouping 54.28 -> 9.80 ms (5.54x); transform 23.62 -> 5.94 ms (3.97x); combined 68.54 -> 9.48 ms (7.23x). An earlier independent runner (CI 47511173588) observed 5.24x, 4.06x, 6.66x respectively. No comparative renderer or HA network performance claim.
- Actual Chrome repeated lifecycle: 13 cycles / 52 instances, repeated 1,000-point periodic updates, resize, detachment, reconnect and coalescing. After forced GC, heap delta +794,204 bytes; DOM nodes, listeners, documents all unchanged relative to warmed baseline. Broad short-run guards only; not a multi-day memory guarantee.
- Build, same-environment reproducibility, npm audit (0 known vulnerabilities), runtime license collection, distribution inputs and offline package contract passed. Package audit verifies seven expected files and both JS/notice checksums, manifest and DEV metadata; not real HACS integration.
- Remaining explicit blockers: full semantic equivalence of all mapped forms, the 16 partial card-level rows and two unsupported action rows, six earlier engine limitations, exhaustive reconciliation of documentation-only/runtime-generated fields, paired original renderer and real HA testing, long-duration browser/device testing, independent external security/architecture review and actual HACS installation/listing. No HA installation, main merge or release. **CONDITIONAL PASS** for owner-approved isolated HA test only; use verified CI artifact with rollback instructions, keep ApexCharts and production configuration intact.


## Third verification/remediation pass — CI 47514104681

Verified implementation: `489ae05efb79f9904b53422d2011df73ff8bc124`. [Full CI](https://github.com/novygh/opencharts-card/actions/runs/47514104681) passed, publish-dev skipped. Resume at the documentation checkpoint. Prior intermediate implementation `b2665b3` also passed CI 47513738812. The intermediate `dc470a1` failed an incorrect Chrome assertion treating a percentage-based native center as a pixel coordinate; the corrected test measures the actual pixel-positioned center overlay. No regression gate was removed.

- 239/239 JS/TS tests (187 legacy, nine core, 43 native engine), eight migration tests, 51/51 immutable upstream YAML constructor and synthetic HA SVG fixtures, 51/51 actual Chrome custom elements/canvas. No mapping expansion: 865/871 mapped leaves, six reviewed limitations, all 190 containers and 865 mapped paths retain the previous negative/sensitivity gates. These are not exhaustive semantic equivalence.
- 268 card-level rows: 245 fixture-tested, 12 partial, zero unsupported, seven host-owned, two removed upstream, two nested inventory aliases, zero pending. Former toggle-menu and associated haptic rows now fixture-tested for intentional inert dispatch and confirmation, not menu rendering; the pinned helper does not implement a menu. Native radial legend interaction and mock call-service/navigation/URL actions promoted on direct browser evidence. Actual HA behavior is still unverified.
- Correct partial legend-selection fallback and propagate it consistently to all native visibility consumers, center graphics, stack/axis bounds and CSV; radial labels follow resize and preserve selection through state refresh. Match pinned radial track opacity and accept validated root dataLabels without overriding independent radial inner labels. Restore source-backed state-dependent toggle services (lock, cover, group and other domains), exact default confirmation text and navigation event flags; missing state is an explicit safe error. All service calls in tests are mocked.
- Reject functions, symbols and bigint in raw configuration/template data before cloning. Regression demonstrates a toJSON method is never invoked; trusted explicit EVAL/generator/transform string code is unchanged and remains unsandboxed.
- Actual Chrome repeated lifecycle: 13 cycles / 52 instances; detached heap delta +801,536 bytes after GC, unchanged nodes/listeners/documents. Additional sustained mounted workload: four charts with 1,000 synthetic history samples each, one-second refresh, 45.1 seconds measured after warmup. 51 fetches per chart including warmup (204 total); +546,684 bytes heap after GC, unchanged nodes/listeners/documents; fetch counts unchanged after detachment. Broad regression guard, not a long-term HA or device memory certification.
- GraphEntry combined synthetic 24,000-sample comparison against d9b7bbd: median 86.68 -> 12.81 ms (6.76x) with exact output equality, five alternating measured runs after warmup. This confirms pipeline improvement in CI, not comparable renderer/HA network speed. Build, dependency audit, license collection, same-environment reproducibility and DEV package gates passed.

**Remaining gates:** 12 partial card-level rows, six reviewed engine limitations, exhaustive value/domain/combination behavior of mapped leaves and containers, remaining documentation-only/runtime-generated fields, lawful paired original-renderer comparisons, live HA and HACS integration, long-duration browser/device testing, independent external security/architecture review. Full parity remains unproven. **CONDITIONAL PASS** for owner-approved isolated DEV testing only. No HA access, production installation, main merge, or release performed.
