# Final verification / remediation audit — DEV checkpoint

**Latest verified result: see the ninth verification/remediation pass at the end of this report.** The original checkpoint below is retained for comparison.

**CONDITIONAL PASS for explicitly authorized, isolated HA testing only. Full parity, production replacement, main merge, public beta and stable release remain blocked.** This is a completed remediation pass, not a declaration that all requested parity work is finished.

Verified branch: `dev/graphentry-port`. Verified code and tests: `7a276177595996f5b29acb85f57427ed712a611a`. [CI 47470683593](https://github.com/novygh/opencharts-card/actions/runs/47470683593) completed successfully; publish-dev skipped. Resume at the documentation commit that adds this report.

## Reference and scope

ApexCharts Card v2.2.4 (MIT, commit 83c226f56e5e284d92bab918cbab7879dc7f9809); ApexCharts.js 5.3.3, commit 4e9289cad269ac7a99a7615cb3790d0e15888e27, pinned declaration and default object Git blob identities verified by CI. Independent Apache ECharts 6.1.0 renderer. No private HA dashboard used, no competing proprietary Apex engine copied, installed or bundled.

## Classification and evidence

| Metric | Baseline | This run |
|---|---:|---:|
| Total inventory paths | 1061 | 1061 |
| End/leaf paths | 871 | 871 |
| Mapped-subset leaves | 848 | 865 |
| Reviewed-limitation leaves | 23 | 6 |
| Pending leaves | 0 | 0 |
| Classified leaves | 871/871 | 871/871 |
| Containers | 190 | 190 |
| Mapped-subset containers | 3 | 3 |
| Unreviewed containers | 187 | 187 |

Mapped-subset coverage: 865/871 = 99.31% (previously 848/871 = 97.36%). Classified leaf coverage: 871/871 = 100%. Previous limitations remediated into mapped subsets: 17/23 = 73.91%. Independently traversed TypeScript semantic declaration paths equal syntactic paths exactly: 1053/1053, no paths present on only one side. Initial default-object traversal supplements declaration inventory by 8 distinct paths. Duplicate JSON object keys, invalid reasons, unknown paths, status overlap and nonexhaustive leaf status fail CI. The immutable public API inventory is bounded to these two reference files; documentation-only/runtime-generated fields and cross-option interactions are not exhaustively audited.

**0 individually certified full-parity leaves; 865 mapped-subset leaves.** This does not mean none of the mapped leaves work; full value-domain, default, interaction and comparative equivalence have not been independently proven for each. All mapped leaves have now been observed in a configuration that the translator accepted: 865/865 = 100%, versus 681/865 in the initial instrumented run, then 831/865. Instrumentation records option paths only, not values; successful translation is not a per-path behavioral assertion or browser pixel proof. See CI artifacts `upstream-compatibility` and `translation-test-evidence`. The latter contains exact observed/missing path sets. A zero missing count is not a parity gate. Container count and the historical separate 268 card-level option rows must not be added to the leaf denominator.

## Implemented corrections, with evidence

- Signed treemap data: actual signed tooltip, label and callback value; absolute rectangle area; signed range shading and dark-theme handling. Static reference review: pinned Treemap.js and charts/common/treemap/Helpers.js. Native SVG and data assertions. No arbitrary raw nested trees.
- Null point markers: isolated finite samples bordered by null/absent points, with correct source identity and marker geometry; gaps are not interpolated. Static reference review: Line.handleNullDataPoints, line/Helpers.calculatePoints and Markers.plotChartMarkers. Regression fixtures verify isolated and ordinary segments.
- Four stroke pattern properties: generated bounded tile geometry for pattern paint, per-series opacity and independent area fill. Real SSR and Chrome repeated-pixel/transparent-gap tests. No arbitrary SVG/CSS/network URLs.
- Eleven previously limited cssClass paths: safe owner-defined class token projection for axis labels/titles, heatmap X group, treemap title, annotation labels, point marker and safe point SVG root. Actual Chrome pixel assertions. No private Apex DOM replication, structural selectors or arbitrary transforms. Computed owner styles sampled in card scope.
- Hardened option normalization and translation against inherited/non-data prototypes, accessors, symbols and nonenumerable properties; getter nonexecution tests. Existing explicit trusted EVAL/transform/generator contract is not a sandbox.
- Grouped bar geometry: precompute per-timestamp active visible slots instead of filtering all series for each point. Preserve source points, offsets and goals; retained native SVG and Chrome paint/click checks.
- HA card lifecycle: language and server timezone changes now refresh interval-driven cards even when entity state identity is unchanged. Real Chrome regression covers en-US to pl-PL and server-zone change.
- Extended behavioral checks for annotation styling/events, axis/text/crosshairs, circular labels/shadows, stroke paints, exports, locale packs, brush and point hover, OHLC, bubble, parsing and signed heatmap/treemap options. Test evidence instrumentation detects unobserved accepted paths. Corrected intermediate failing fixtures and the first bundle allowlist (compiled first-party sources are checked against corresponding source files). No existing tests were disabled.

## Six remaining reviewed limitations

Authoritative reasons: `engine-option-status.json`.
| Path | Decision |
|---|---|
| chart.injectStyleSheet | Validated boolean accepted inert: no Apex stylesheet; native canvas and shadow-root implementation. No claim of global style injection. |
| chart.nonce | Bounded string accepted inert: no Apex stylesheet; no nonce propagation or CSP changes. |
| xaxis.sorted | Internal Apex data ordering state; false accepted, true rejected. HA pipeline owns chronological source ordering. |
| xaxis.convertedCatToNumeric | Internal conversion state, upstream Config resets it; false accepted, true rejected. Preserve original HA timestamps. |
| annotations.shapes | Empty default exists in Options.js, no typed public shape contract; empty list accepted, nonempty rejected. Typed annotations and safe point SVG available. |
| plotOptions.treemap.colorScale.ranges.name | Validated metadata accepted; reference TreemapHelpers does not consume name, while Legend uses named ranges for heatmap. No claim of treemap range-name rendering. |

The reasons are based on pinned reference code. They do not prove all combinations in the other mapped paths. CSS projection and all other bounded feature subsets retain explicit restrictions in APEX-CONFIG.md.

## Test and comparison results

- 173 legacy/integration + 9 core + 42 real engine tests = **224/224 PASS**; baseline 206. Separate Python offline migration tests **8/8 PASS**.
- 51/51 immutable upstream YAML constructor acceptance with type-only change; 51/51 synthetic HA REST/WS/state + real ECharts SVG SSR render. No original option edits. Chrome actual native chart, pixel, lifecycle, resize, interaction and source-click gates pass. Existing test suite includes GraphEntry data history/statistics, aggregation, transforms, units, spans, DST, retry, caching, header and actions. Scope is synthetic and tested forms only; no exhaustive real frontend, all combinations or long-running soak assurance.
- Original YAML fixture parity: acceptance and successful render only. Source-backed static comparison for the remediated families; **no paired execution of original ApexCharts renderer or systematic screenshot/pixel-by-pixel comparison**. No comparative performance claim. Full native/legacy equivalence remains unresolved.
- Build, npm audit, dependency license collection, audited bundle inputs, same-environment reproducibility, DEV package assembly passed. Publish-dev skipped.

## Performance

CI single-run synthetic Node/ECharts SVG SSR, milliseconds, not a benchmark of actual HA or Apex. No hardware generalization or memory leak certification.

| Series | Points | Translate ms | setOption ms | SVG ms | SVG bytes |
|---:|---:|---:|---:|---:|---:|
| 1 | 1000 | 4.77 | 54.91 | 6.14 | 17243 |
| 1 | 10000 | 7.09 | 28.96 | 18.37 | 113800 |
| 4 | 4000 | 3.20 | 23.42 | 5.29 | 54507 |
| 4 | 40000 | 16.83 | 57.57 | 34.97 | 442409 |

40,000 point case: combined 109.37 ms, measured post-dispose/GC heap delta +4,631,192 bytes. This is not a leak measurement; repeat workload, browser long-running dashboard and baseline comparison remain required. Raw measurements in CI `render-benchmark` artifact.

## Safety, licensing, migration and distribution

- npm audit reports 0 known vulnerabilities, not absence of all vulnerabilities; 23 runtime license texts collected with lockfile integrity, approved registry and permissive license checks, MIT upstream attribution retained. esbuild metafile checked against audited runtime package paths and first-party sources. No ApexCharts engine dependency. JS and notices identical across repeated builds in the same CI environment. Cross-machine reproducibility not tested. Security review does not certify third-party code or all possible trusted JS.
- JS artifact 4,531,494 bytes, SHA256 `61f4bf9b7a13c4898a2a24b694269c8e2dc5f83a5d5a083c5da602d62b94cb5f`; notices SHA256 `0760c6d233e182219f1c3e45b93007cf57491d0304bc35638dbf20b33875b67f`. Verified CI artifact `opencharts-card-dev`.
- Offline migration is type-only, dry run and exclusive output copy. Existing regression tests plus BOM/CRLF, SHA/integrity and symlink protection; preserves original. No live .storage edits. Configuration validity still separately checked by DataPipeline. No production migration authorized.
- HACS manifest filename and build asset align; manual gated prerelease workflow exists. Not HACS-listed; no HACS installation validation or release.
- The legacy code remains a separate non-strict TS project; the core is strict. No blanket refactor, no claim of full architectural verification.

## Readiness decision and remaining gates

**CONDITIONAL PASS** is restricted to testing trusted copied cards on a separate HA dashboard if the owner explicitly approves. Keep ApexCharts Card and existing resources/dashboard intact; use checksummed DEV asset and rollback instructions in INSTALL-DEV.md; avoid control actions until tested. No recorder/database changes needed. No installation was performed.

Full requested verification gate **not closed**: 187 containers unreviewed, full individual behavioral-equivalence matrix (all values/defaults/negative cases/interactions), versioned documentation reconciliation, historical 268 card-level inventory refresh, independent paired original/live HA visual and data comparisons, browser memory/long-running tests, comparative performance, broader independent security/code review and HACS integration validation remain. An unavailable comparison is not a PASS. The next verification run should start with these explicit unresolved gates rather than counting mapped leaves again. No production replacement, default-branch merge, release or HA installation without the owner's decision.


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

## Third pass — candidate action correction (CI not yet verified)

The pinned MIT card delegates actions to custom-card-helpers 1.9.0 (lockfile). Its [handle-action.ts](https://github.com/custom-cards/custom-card-helpers/blob/1.9.0/src/handle-action.ts) has no toggle-menu dispatch branch; confirmation occurs before dispatch. Accept the schema's toggle-menu as inert after confirmation, without dispatching a service or custom haptic. This is a compatibility correction, not implementation of a menu. Regression candidates cover constructor acceptance, invalid fields, typed haptic and actual custom-element click with confirmation and no command dispatch. The two former unsupported rows are provisionally partial until CI and HA verification. No change to the engine mapping inventory or earlier verified results.

### Candidate visibility/resize corrections

Use one visibility fallback rule when a native legend snapshot is partial: an explicit selection wins, otherwise retain hiddenInitially. Apply it consistently to dynamic axes, cursor synchronization, radial center, tracks, bar labels, stack/group layout and CSV. Initialize native legend from the same selection used for graphics and labels. Default circular charts use pixel centers, so resize must recompute them even when no explicit radial/pie options are supplied. Add real SVG filtering/CSV checks and native Chrome radial legend toggle, resize, state update and restoration assertions. Pending CI; no new mapped-leaf count or full parity claim.

### Candidate follow-up: source-backed radial defaults and action semantics

Native gauge default center is percentage-based; the pixel-positioned center overlays on multi-ring radial charts require recalculation on resize. The first Chrome fixture incorrectly subtracted native percentage strings; replace it with a check of the actual center graphic X coordinate. The real SVG selection/CSV test had passed. Pinned card apex-layouts.ts gives radial track background rgba(128,128,128,0.2); Radial.js consumes plotOptions.radialBar.dataLabels independently from the root dataLabels. Accept validated root label settings without changing radial inner labels. Restore exact state-dependent toggle service domain/action from custom-card-helpers 1.9.0 (lock, cover, group and ordinary domains), use safe missing-state error rather than uncontrolled fallback, and match default confirmation text/navigation event flags. All service tests are synthetic and never access physical entities. New regression candidates pending CI. Earlier successful CI 47513221874 verifies the inert toggle-menu correction; CI 47513475067 passed JS/TS and SVG gates but failed the flawed Chrome resize assertion. No final release readiness claim.


## Third verification/remediation pass — CI 47514104681

Verified implementation: `489ae05efb79f9904b53422d2011df73ff8bc124`. [Full CI](https://github.com/novygh/opencharts-card/actions/runs/47514104681) passed, publish-dev skipped. Resume at the documentation checkpoint. Prior intermediate implementation `b2665b3` also passed CI 47513738812. The intermediate `dc470a1` failed an incorrect Chrome assertion treating a percentage-based native center as a pixel coordinate; the corrected test measures the actual pixel-positioned center overlay. No regression gate was removed.

- 239/239 JS/TS tests (187 legacy, nine core, 43 native engine), eight migration tests, 51/51 immutable upstream YAML constructor and synthetic HA SVG fixtures, 51/51 actual Chrome custom elements/canvas. No mapping expansion: 865/871 mapped leaves, six reviewed limitations, all 190 containers and 865 mapped paths retain the previous negative/sensitivity gates. These are not exhaustive semantic equivalence.
- 268 card-level rows: 245 fixture-tested, 12 partial, zero unsupported, seven host-owned, two removed upstream, two nested inventory aliases, zero pending. Former toggle-menu and associated haptic rows now fixture-tested for intentional inert dispatch and confirmation, not menu rendering; the pinned helper does not implement a menu. Native radial legend interaction and mock call-service/navigation/URL actions promoted on direct browser evidence. Actual HA behavior is still unverified.
- Correct partial legend-selection fallback and propagate it consistently to all native visibility consumers, center graphics, stack/axis bounds and CSV; radial labels follow resize and preserve selection through state refresh. Match pinned radial track opacity and accept validated root dataLabels without overriding independent radial inner labels. Restore source-backed state-dependent toggle services (lock, cover, group and other domains), exact default confirmation text and navigation event flags; missing state is an explicit safe error. All service calls in tests are mocked.
- Reject functions, symbols and bigint in raw configuration/template data before cloning. Regression demonstrates a toJSON method is never invoked; trusted explicit EVAL/generator/transform string code is unchanged and remains unsandboxed.
- Actual Chrome repeated lifecycle: 13 cycles / 52 instances; detached heap delta +801,536 bytes after GC, unchanged nodes/listeners/documents. Additional sustained mounted workload: four charts with 1,000 synthetic history samples each, one-second refresh, 45.1 seconds measured after warmup. 51 fetches per chart including warmup (204 total); +546,684 bytes heap after GC, unchanged nodes/listeners/documents; fetch counts unchanged after detachment. Broad regression guard, not a long-term HA or device memory certification.
- GraphEntry combined synthetic 24,000-sample comparison against d9b7bbd: median 86.68 -> 12.81 ms (6.76x) with exact output equality, five alternating measured runs after warmup. This confirms pipeline improvement in CI, not comparable renderer/HA network speed. Build, dependency audit, license collection, same-environment reproducibility and DEV package gates passed.

**Remaining gates:** 12 partial card-level rows, six reviewed engine limitations, exhaustive value/domain/combination behavior of mapped leaves and containers, remaining documentation-only/runtime-generated fields, lawful paired original-renderer comparisons, live HA and HACS integration, long-duration browser/device testing, independent external security/architecture review. Full parity remains unproven. **CONDITIONAL PASS** for owner-approved isolated DEV testing only. No HA access, production installation, main merge, or release performed.


## Fourth verification/remediation pass — CI 47517561934

Verified code: `043f8d6406d4dbb720b443b0c0cf199947064336`; [CI 47517561934](https://github.com/novygh/opencharts-card/actions/runs/47517561934). Continuation from 04f27b3, with no repeat of the mapping audit. No change to the inventory denominator: 865/871 mapped-subset leaves, six reviewed limitations, zero pending leaves. All 190 container and 865 mapped-path evidence gates are preserved.

- Release-based long hold: timer arms the gesture, release dispatches it; cancel, move and leave invalidate it and suppress the stray click. No service is dispatched before release. Safe navigation path validation rejects control characters, backslashes and cross-origin normalized paths. Explicit none is inert. All action kinds now have direct synthetic browser evidence, not live HA execution.
- Inactive experimental options are accepted but inert: hidden_by_default without its flag, brush without its flag, and custom title actions under standard_format. Schema bypass retains known-value validation and explicit support guards, but accepts inherited entity after merge. The root legacy entities alias is recognized before template resolution; declaring both aliases is deliberately rejected instead of silently overriding series.
- Ordinary legacy data labels now use the source-backed enabledOnSeries union and formatter precedence. Pie/donut root custom formatter receives percentages; default per-series labels preserve the original modes. Stacked area totals, timeline inversion with explicit custom formatter, and independent radial labels have regression evidence. Extended chart combinations remain bounded.
- Immediate raw header refresh no longer waits for recorder or update_interval; source-index rows preserve action controls when visibility is unchanged, with tests for zero/null row visibility, reappearance and an in-flight recorder race. Lovelace editor mode bypasses history cache and restores it on exit. Missing-entity cards hide stale plot and actions, suspend requests, invalidate old asynchronous results and recover immediately without waiting for the configured interval.
- Independent upstream comparison: CI fetches pinned MIT GraphEntry, constants and original isolated utility functions with verified Git blob identities, compiles both implementations with the same locked dependencies and exercises 94 synthetic HA scenarios. 93 exact matches of history, last state, load result and REST/WS requests; one intentional nonfinite-history safety difference (Infinity/-Infinity -> null); zero unexpected mismatches. Covers raw/attribute fill, nine aggregations, start_with_last, six statistics types, periods/alignment, transformations, generators, current state, empty and unavailable history. No cache in this comparison and no Apex renderer copied, installed or bundled.
- Performance: precompute stack label sums by axis/group/timestamp and visible series; preserve first duplicate sample behavior; avoid unused round-end lookup. Bounded Intl caches (64 number, 96 explicit-zone date formatters); implicit time zones remain uncached. Actual baseline 07b8d5b vs 90fdd54, CI 47517238330, median of three alternating timed runs after warmup: 12,000 stack-total labels 306.70 -> 18.99 ms (16.15x), 12,000 numeric labels 195.28 -> 6.34 ms (30.79x), 1,000 explicit-zone date labels 113.13 -> 12.61 ms (8.97x). Exact output equality in all three. GraphEntry 24,000 combined benchmark 60.49 -> 8.62 ms (7.02x) versus d9b7bbd in the same CI. These are isolated synthetic CPU workloads, not HA dashboard or renderer comparisons.
- CI 47517238330 passed 246 JS/TS tests (193 legacy, nine core, 44 engine), eight migration tests, 51/51 immutable upstream constructors/runtime SVG fixtures and 51/51 Chrome custom element/canvas fixtures; reproducible build, dependency audit (zero reported vulnerabilities), license collection and DEV packaging. Browser soak: 13 cycles/52 instances, +820,580 bytes heap after GC, unchanged nodes/listeners/documents; four mounted charts, 45.1 seconds measured after warmup, 204 history fetches including warmup, +566,192 bytes heap after GC, no change in nodes/listeners/documents. Short regression evidence, not a long-duration device guarantee. An intermediate CI 47516761460 failed on a TypeScript NodeList iteration assumption, corrected by Array.from in 30f4c16; subsequent full CI passed.
- The follow-up recovery regression (keep old plot/header/actions hidden until successful fresh history) and explicit/default locale cache namespace separation passed the full CI 47517561934.
- Card-level matrix: 247 fixture-tested, ten partial, zero unsupported, seven host-owned, two removed upstream, two nested aliases (268 total). The two action rows were promoted on new direct evidence; partial label and schema-bypass rows remain conservative.

**Remaining gates:** full value/combination semantic equivalence, six reviewed engine limitations, ten partial card-level rows, documentation/runtime-only fields, lawful paired original renderer comparison, live HA and HACS integration, long-duration browser/device testing and independent external architecture/security review. **CONDITIONAL PASS** for owner-approved isolated DEV testing of a verified artifact only. No HA access, production installation, main merge or release. 


## Fifth verification/remediation pass

Verified code: `ae93b5996217da24ca50d23d5d89cfdc5301ab17`; full CI [47518539058](https://github.com/novygh/opencharts-card/actions/runs/47518539058) passed.

- Source-backed circular history shortcut now checks the pre-default group_by, matching the pinned MIT card. Fifteen chart/grouping combinations exercise actual mock history requests. A per-gesture action entity wins, otherwise the series entity takes precedence over an outer action entity. Full CI 47518034055 passed.
- Independent brush styles: restore 120px overview default, per-series stroke width, curve, dash, cap, color and fill opacity; separate main overrides from brush overrides and resolve theme variables on the brush stroke. Inactive brush settings retain translator validation but not active geometry restrictions. The native brush implementation directly applies validated per-series overrides; this is not a certification of exact upstream array-concatenation or mixed geometry semantics.
- Follow-up adds independent brush stack namespaces and a browser test of native brush style and selection persistence across data refresh. Full CI passed.
- Verified CI 47518125440: 248/248 JS/TS tests (195 legacy, nine core, 44 engine), eight migration tests, 51/51 original YAML constructor/runtime and Chrome fixtures, independent GraphEntry comparison 93 equal / one intentional safety difference / zero unexpected. Browser lifecycle and sustained refresh gates passed, with unchanged nodes/listeners/documents after GC. No new mapped-path count or card-level status promotion.
- Inventory remains 865/871 mapped leaves, six reviewed limitations, all 190 container and 865 mapped-path evidence gates; 247 fixture-tested, ten partial card-level rows, zero unsupported. Remaining gates as in fourth checkpoint. No live HA access, release or production installation.


## Sixth and seventh verification/remediation passes

Verified code: `72211bfbaabb690ffd05ef706d5552e9966337de`; full [CI 47520418760](https://github.com/novygh/opencharts-card/actions/runs/47520418760) passed. This supersedes the fifth checkpoint.

- Brush: independent threshold gradients use the overview axis, resolve theme colors and project on resize and SVG export; brush-only column thresholds and series validation added. End-anchored selection returns to configured width; historical selection preserves its width where possible. Non-pixel overview height is explicitly rejected rather than ignored. Brush translation is cached per pipeline. Full CI 47519298978 and 47519600101 passed.
- Template safety: reject nonfinite configuration numbers with the exact field path, reject invalid template shapes and hidden array properties, bound expansion and total configuration size. The exact pinned MIT mergeConfigTemplates and mergeDeepConfig bodies compare 40 effective authored nested template/inheritance configurations, with graph/brush membership; 40 equal, zero different. Earlier description of 80 scenarios was a counting error: 5 header modes × 2 chart flags × 2 brush membership flags × 2 experimental brush flags = 40.
- Numerical display: all six HA number_format preferences respect HA language independently of chart language. Header, tooltip, legend and native labels use a bounded number formatter cache; locale preference changes trigger refresh even on interval cards. Pinned MIT custom-card-helpers 1.9.0 exact formatNumber comparison: 960 finite inputs equal, zero unexpected differences. Invalid locale falls back to system. Nonfinite numeric samples remain N/A; extreme rounding overflow falls back to finite source value.
- Recorder cache: validate tuple shape, timestamp order, finiteness and requested window coverage; reject corrupt or future cache entries, refetch uncovered historical prefixes, avoid reversed REST requests at an already cached endpoint. Large incremental append no longer uses variadic arguments; test uses 150,000 new samples. No shared or original Apex cache deletion. Legacy entries without range metadata use conservative coverage checks.
- Trusted JS: cache compiled generator per immutable configuration, pass current HA arguments on each invocation, preserve errors when a generator throws a primitive or frozen object, and permit retry. Existing unsandboxed trusted-code policy remains. Duration formatting preserves original zero representation; direct pinned MIT prettyPrintTime comparison covers all eight units with null, zero, signed and fractional samples: 88 equal, zero different.
- Full CI 47520418760: 257/257 JS/TS (204 legacy, nine core, 44 engine), eight migration tests, 51/51 original YAML and native Chrome fixtures, GraphEntry comparison 93 equal / one intentional nonfinite safety difference / zero unexpected; 40 config, 960 number and 88 duration comparisons all equal. Total paired observations 1,182, of which 1,181 equal, one intentional difference. Build, dependency and reproducibility audits and DEV packaging passed. Publish skipped.
- Performance evidence in same run: GraphEntry combined 24,000 synthetic samples 50.81 -> 7.55 ms (6.73x); stack-total labels 283.15 -> 17.49 ms (16.19x), numeric labels 162.12 -> 7.56 ms (21.45x), date labels 92.43 -> 11.11 ms (8.32x), exact output equality. These are isolated synthetic CPU workloads, not a paired renderer or HA network benchmark. Browser sustained gate: 204 mocked history fetches, +576,344 bytes heap after GC, unchanged nodes/listeners/documents; 52-instance lifecycle +821,872 bytes heap, unchanged nodes/listeners/documents. Long-duration device stability not certified.
- Intermediate CI 47519471683/47519538206 failed due to field-path assertion after earlier nonfinite validation; cf5f808 corrected it. CI 47519922537/47519981307 failed on non-strict TypeScript union narrowing; d3a8f9f corrected it. All latest full gates green.

Inventory unchanged: 865/871 mapped-subset leaves, six reviewed limitations, zero pending leaves; all 190 container and 865 mapped-path evidence gates retained. Card matrix 247 fixture-tested, ten partial, zero unsupported, seven host-owned, two removed, two aliases. Remaining gates include full mapped value/combination semantic equivalence, exact overview array merges and engine visual behavior, lawful paired original renderer, live HA/HACS and extended browser/device soak, independent external review. **CONDITIONAL PASS** for isolated owner-approved DEV testing only. No HA access, release or production replacement.


## Eighth verification/remediation pass

Verified code: `f7269a4dee3983ebf200545dc62d6b5202053884`; full [CI 47521359893](https://github.com/novygh/opencharts-card/actions/runs/47521359893) passed. Follow-up `bb84e81` awaits completion of [CI 47521579930](https://github.com/novygh/opencharts-card/actions/runs/47521579930).

- Extrema use pinned GraphEntry singleton endpoints and first-on-tie behavior, omit null points, and render seconds with a date only when the interval crosses a local calendar day. Combined numeric/time labels remain native ECharts mark points, not pixel-identical upstream annotations.
- Native unstacked Y bounds use the original history window before visual time_delta/extension and grouped display-end shortening. Stacked bounds remain deliberately stack-aware; native bounds scans run only for native yaxis configurations. Invalid nonfinite soft/absolute bounds are rejected. Added regressions for shifted values and last grouped bucket.
- Paired data label comparison uses the exact pinned MIT getDataLabelsEnabled/getDataLabelsFormatter/myFormatNumber bodies and pinned MIT HA number helper. 204/204 equal across ordinary inverted/signed/zero values, aligned stack totals, pie/donut value/percent/disabled modes and precision/locales. Supplied stack totals and percentage inputs are synthetic, not evidence from an original renderer. Legacy signed zero behavior is preserved.
- Native pie/donut label and custom callback percent is computed from full-precision visible values, not the native rounded percentage field. Denominator is recomputed after legend selection, with a browser regression restoring the hidden series; missing source states retain zero geometry but do not fabricate value labels. Direct regression covers six decimal places and hidden series. Follow-up re-enables live main stack label and axis refresh when an independent brush is present; tests target unchanged overview data and zoom selection. Follow-up browser outcome not yet confirmed.
- Verified full CI 47521359893: 260/260 JS/TS (207 legacy, nine core, 44 engine), eight migration tests, 51/51 immutable reference YAML and native Chrome fixtures; full paired observations 1,386, of which 1,385 equal and one deliberate nonfinite normalization difference. Build, audit, reproducibility and DEV packaging passed. Sustained Chrome gate 204 mocked requests; +569,340 bytes heap after GC, unchanged nodes/listeners/documents. No long-duration device guarantee.
- Intermediate CI 47520956607 exposed an inappropriate native-bound scan of structured OHLC points; 47521104541 exposed a relative import error in the isolated reference label harness. Corrected in dcaee5f/886c65c and confirmed in subsequent green runs.

Inventory unchanged: 865/871 mapped leaves, six reviewed limitations, all 190 container and 865 mapped-path evidence gates retained; 247 fixture-tested, ten partial card-level rows, zero unsupported. Exact original renderer comparison and complete extended label/brush combination and array merge semantics remain open, as do live HA/HACS, extended device testing and independent external review. **CONDITIONAL PASS** for isolated owner-approved DEV testing only. No HA access, release or production replacement.


## Ninth verification/remediation pass

Last fully verified code: `bb84e81820cd43b74c2cd9526b33b48b476603d4`; CI [47521579930](https://github.com/novygh/opencharts-card/actions/runs/47521579930) passed. Current code `5e673947619058a40804e48be31bd343ef81c95e` passes tests and build; its final browser gate in [CI 47522603368](https://github.com/novygh/opencharts-card/actions/runs/47522603368) is still running at this checkpoint.

- Main stack labels now update with an active brush, preserving the independent overview and user-selected window (confirmed CI 47521579930).
- Main gradient, pattern, shadow and native bar-total options are independently applied to the main plot with a solid overview. Ordinary vertical column stacks only; 100% stacks, image-fill and other bounded combinations retain their restrictions. Missing circular sources are not fabricated as zero in the legend/tooltip; zero geometry remains for rendering. This is a deliberate missing-data display policy, not a claim about exact original renderer internals.
- Native signed bar-total annotation computation pre-aggregates per group/axis/time/sign, selecting the last visible contributing series. Sparse, negative and hidden series tested. Benchmark CI 47522224348: 16,000 input points, 2,390 identical annotation outputs, 62.89 -> 25.78 ms (2.44x). That run failed a separate browser assertion; benchmark itself passed.
- Interim native brush paint regression showed an unset HA theme color in the browser fixture; solid fallback added. An attempted explicit decal sentinel caused SSR disposal failure and was removed. Original SSR diagnostic now reports the failed fixture rather than waiting on orphaned timers. Main stroke theme variables are resolved.
- Sustained Chrome gate extended from 45 to 90 measured seconds across line, threshold-area, stacked-brush and donut cards; positive loaded-status checks, request progress, DOM/listener/heap checks and detach cleanup. Latest result pending. This remains synthetic, not device or long-duration production certification.
- Current JS/TS test count 263 (210 legacy, nine core, 44 engine). Direct paired comparisons remain 1,385/1,386, one intentional nonfinite difference. No inventory or compatibility-status promotion. 

Inventory unchanged: 865/871 mapped leaves, six reviewed limitations, all 190 container and 865 mapped-path evidence gates; 247 fixture-tested, ten partial card-level rows, zero unsupported. Exact original renderer comparison, remaining extended combinations, live HA/HACS and independent external review remain open. No release, main merge or production HA installation.
