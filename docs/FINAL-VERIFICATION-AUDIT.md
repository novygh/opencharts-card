# Final verification / remediation audit — DEV checkpoint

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
