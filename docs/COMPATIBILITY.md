# Compatibility inventory

Source: 268 distinct scope/option pairs from the pinned ApexCharts Card v2.2.4 README tables and TypeScript interfaces. Some options appear in both documentation and interfaces; counts are inventory rows, not independent features or a percentage of parity.

Evidence baseline: [CI 47400798571](https://github.com/novygh/opencharts-card/actions/runs/47400798571), source commit 9841a2229f71e0bb08564da71c867cc19dd09036. 50 legacy/integration tests, 8 core tests, 1 real ECharts SSR test and Chrome synthetic-HA fixture passed; npm audit 0 reported vulnerabilities. No physical HA tests or upstream pixel comparison yet.

| Status | Rows |
|---|---:|
| Fixture-tested | 183 |
| Partial | 63 |
| Unsupported | 18 |
| Pending | 4 |

- **Fixture-tested:** a directly relevant passing synthetic test exists; not full parity.
- **Partial:** implemented in a limited form or not directly verified by a targeted fixture.
- **Pending:** no sufficient evidence to classify.
- **Unsupported:** missing or explicitly rejected, not a supported migration path.

The CSV records the evidence or remaining gap for each scope. See [APEX-CONFIG.md](APEX-CONFIG.md) for the subset translator. Arbitrary nested ApexCharts options, all original YAML fixtures and visual comparisons still need enumeration and verification. No HACS release.

## Immutable upstream YAML audit

The complete original fixture has 51 ApexCharts cards, including four whose type value was quoted. The Git blob SHA was verified, one duplicate group_by key is reported (last value wins). Initial audit: 43 accepted, 8 rejected. Current audit: **48 accepted, 3 rejected (94.1% constructor acceptance)**. No original option was changed except root card type. Constructor acceptance is not end-to-end migration, data or visual parity. The historical 48-card baseline is preserved; see the newer 51-card baseline below. [Latest audit JSON](../test/fixtures/upstream-v2.2.4/baseline.json), [initial audit](../test/fixtures/upstream-v2.2.4/baseline-initial.json).

## Constructor baseline 51/51

CI [47401448667](https://github.com/novygh/opencharts-card/actions/runs/47401448667) accepts all 51 original configurations with only the root card type changed. 62 tests plus Chrome passed, npm audit reports zero findings. Reviewed constructor baseline increased to 51. This does not certify full data or rendering compatibility. A separate runtime audit exercises synthetic HA state/history/statistics and ECharts SVG SSR; actual frontend integration and visual parity remain separate gates.

## Runtime baseline 51/51

CI [47401922760](https://github.com/novygh/opencharts-card/actions/runs/47401922760) recorded all 51 original configurations successfully processed using synthetic entity states, REST history and WS statistics and real ECharts SVG SSR. The report checks nonempty numeric series/scalars, SVG content and non-finite geometry. The runtime baseline is now a regression gate. The same run passed 62 automated tests and build, but Chrome failed before loading the test page because DevTools did not start within 10 seconds. Startup allowance increased to 30 seconds; actual browser assertions remain unchanged. No real HA, browser rendering of all 51 individual cards, cache verification in Node, or pixel parity is claimed. Node has no browser storage backend; cache fallback is expected in this audit. [Runtime baseline JSON](../test/fixtures/upstream-v2.2.4/runtime-baseline.json).


## Verification/remediation checkpoint — CI 47470683593

See [final verification audit](FINAL-VERIFICATION-AUDIT.md) and [engine option status](engine-option-status.json). Current verified gates: 51/51 unchanged original YAML configurations accepted and 51/51 synthetic HA + real SVG SSR; 224/224 JS/TS tests; Chrome and 8/8 migration tests. Separate pinned engine inventory: 865/871 mapped-subset leaves, 6 reviewed limitations, zero pending leaves. 865/865 mapped leaves observed in successful translation. None of these metrics certifies full parity. The 268-row table and CSV above are the historical card-level baseline, not a newly reviewed or reconciled final matrix; refreshing them remains explicitly open.

## Current card-level evidence — CI 47511652748

The historical 268-row baseline above is superseded by the refreshed [COMPATIBILITY.csv](COMPATIBILITY.csv), with conservative evidence scope:

| Status | Rows |
|---|---:|
| Fixture-tested | 239 |
| Partial | 16 |
| Host-owned | 7 |
| Unsupported | 2 |
| Removed upstream | 2 |
| Nested inventory alias | 2 |
| Pending | 0 |
| Total | 268 |

The two removed rows (`y_axis_precision`, `extend_to_end`) are absent from the pinned v2.2.4 schema; two old inventory aliases represent nested `now.color` and `now.label`. Host metadata is accepted without executing CSS or implementing external extensions: `style`, `card_mod`, `view_layout`, `visibility`, `grid_options`, `index`, `view_index`. Actual host semantics still require real HA. Toggle-menu remains explicitly unsupported, including its associated haptic row. Partial rows retain explicit restrictions. The current matrix is not a full per-value equivalence certification.

Evidence: 238 JS/TS tests, 8 migration tests, 51/51 unchanged original configurations through constructor, synthetic REST/WS and native SVG, plus 51/51 actual Chrome custom elements/canvas. The separate API inventory is unchanged at 865/871 mapped leaves; all 865 observed sensitivity/required contracts and all 190 observed container unknown-child contracts now have regression gates. See [final verification audit](FINAL-VERIFICATION-AUDIT.md) and [CI 47511652748](https://github.com/novygh/opencharts-card/actions/runs/47511652748).


## Current card-level evidence — CI 47514104681

This third checkpoint supersedes the previous table. [COMPATIBILITY.csv](COMPATIBILITY.csv) contains 245 fixture-tested, 12 partial, zero unsupported, seven host-owned, two removed upstream and two nested inventory aliases (268 total). Toggle-menu is accepted and intentionally inert after confirmation because the pinned helper has no dispatch implementation. Native radial legend interaction and synthetic action dispatch are now directly tested. Remaining partial rows and host-owned behavior are not certified. See [final verification audit](FINAL-VERIFICATION-AUDIT.md) and [CI 47514104681](https://github.com/novygh/opencharts-card/actions/runs/47514104681).


## Fourth card-level checkpoint — CI 47517561934

[CI 47517561934](https://github.com/novygh/opencharts-card/actions/runs/47517561934) and [COMPATIBILITY.csv](COMPATIBILITY.csv): 247 fixture-tested, 10 partial, 0 unsupported, 7 host-owned, 2 removed upstream, 2 nested aliases, total 268. Direct gesture and inert action evidence supports two promotions. Label and experimental/schema bypass behavior improved, but intentional restrictions and extended combinations keep those rows partial. The 94-case paired MIT GraphEntry comparison adds 93 exact matches and one intentional finite-value safety difference, not renderer parity. See [final verification audit](FINAL-VERIFICATION-AUDIT.md).

## Eleventh pass — native schema bypass

The two `disable_config_validation` rows are fixture-tested for the defined safe contract: inherited series entities and otherwise unknown inert native fields are accepted in bypass mode, while strict mode rejects them. Invalid known types, unknown engine paths and unsafe actions remain rejected. This deliberately does not reproduce unsafe arbitrary values accepted by upstream's complete schema bypass. The broader experimental and show/data-label rows remain partial pending functional combinations. Confirmed by full CI 47525898598.


## Eleventh-pass card-level checkpoint

[Full functional CI 47526584093](https://github.com/novygh/opencharts-card/actions/runs/47526584093) and [16-combination native switch test CI 47526982647](https://github.com/novygh/opencharts-card/actions/runs/47526982647) support the four row promotions described in [STATUS.md](STATUS.md). The latter legacy test suite has passed; check the full run conclusion separately. Matrix: 251 fixture-tested, six partial, zero unsupported, seven host-owned, two removed, two aliases. The six remaining rows are the duplicate apex_config, series show and datalabels entries. No denominator change. Specialized label geometry, raw-engine restrictions, exact brush layout/array precedence and real host/renderer evidence remain bounded; no full parity claim.


## Twelfth-pass card-level checkpoint

[COMPATIBILITY.csv](COMPATIBILITY.csv): 255 fixture-tested, two partial (both apex_config), zero unsupported, seven host-owned, two removed upstream, two aliases; total 268. Four native show/datalabel rows promoted after real specialized chart, label, geometry and interaction tests. Native modes have a defined tested contract in supported geometries; this is not full raw-engine tuple/visual equivalence. The two broad apex_config entries remain partial for explicitly incompatible combinations. No inventory expansion. [CI 47528702427](https://github.com/novygh/opencharts-card/actions/runs/47528702427) verified fully green with 279 JS/TS tests and 1,574/1,575 exact paired comparisons (one intentional nonfinite difference). Latest brush package [CI 47529149326](https://github.com/novygh/opencharts-card/actions/runs/47529149326): full conclusion pending at checkpoint. See [STATUS.md](STATUS.md) for precise evidence and limitations.


## Thirteenth-pass checkpoint

No row promotion: 255 fixture-tested, two partial apex_config rows, zero unsupported card rows, seven host-owned, two removed, two aliases. The remaining partial rows cannot be closed solely from additional successful combinations. Native horizontal/custom grouped paint, responsive specialized styles/bounds, independent overview padding/axis/marker controls, structured endpoint bounds and ordinary X zoom have new functional evidence. See [STATUS.md](STATUS.md), [HA test readiness](HA-TEST-READINESS.md) and [verified CI 47531803138](https://github.com/novygh/opencharts-card/actions/runs/47531803138). Canonical inventory is unchanged. The final geometry package CI 47531803138 is confirmed successful. No release parity claim.
