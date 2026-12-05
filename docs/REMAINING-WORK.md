# Remaining work — bounded audit register

Baseline: checkpoint `6317ee2cb457d37ea3486ac1053d07862d8323c7`; implementation `160eac631ff16116ccd50ab50ddc5b69385fbf8a`, [CI 47542271004](https://github.com/novygh/opencharts-card/actions/runs/47542271004) independently confirmed full PASS. This register supersedes open-ended pass counts as the laboratory completion metric. It enumerates currently recognized residual work from STATUS, FINAL-VERIFICATION-AUDIT, HA-TEST-READINESS, APEX-CONFIG and the existing explicit compatibility guards; it does not assert discovery of every possible untested cross-product.

**A remaining: 18/18. B: 5; C: 5; D: 3.** A completion requires source-backed acceptance criteria, new behavioral evidence and the full unchanged CI on the implementation SHA. OPEN, IN PROGRESS, VERIFYING, DONE, BLOCKED are explicit states. VERIFYING counts as remaining. P0 = gate, P1 = high, P2 = normal. A row is not closed for documentation, a partial implementation or mere reclassification. If a concrete new defect is discovered, append a new stable ID and cite its reproduction; do not split existing rows simply to improve the counter. Record partial evidence in the row's evidence log. For original-dependent parts, linked B rows are independently outstanding; an A row closes only after its laboratory portion is actually complete, with exact residual B scope recorded. No invalid/inapplicable option, unsafe payload or undocumented private state is to be enabled just to remove a guard. No repeated inventory audit. Original renderer not installed/executed/bundled. HA installation, main merge and publication withheld.

## A — Laboratory implementation

| ID | Priority | Scope | Completion criterion | Required evidence | Status |
|---|---|---|---|---|---|
| A-01 | P1 | Main datetime X tick/grid offsets with embedded HA brush | Independent main and overview tick projection through initial, selected and restored X domains; no change of raw data or overview bounds. | Pinned card brush refresh/axis offset contract; native coordinates, Chrome slider and SVG. | VERIFYING |
| A-02 | P1 | Linked structured positive logarithmic Y autoscale | Single log axis, raw/auto finite positive endpoints, each tuple kind, legend/zoom/refresh/disposal/export; incompatible callback, soft and nice bounds stay guarded. | Pinned Range.js endpoint contract; native log extents and actual Chrome/SVG. | OPEN |
| A-03 | P1 | Linked structured multi-axis linear autoscale | Resolve each axis from its bound visible series, retain fixed endpoints and independent empty-axis behavior; refresh, legend, release and SVG. | Pinned Range.js and axis-series mapping; unit and Chrome with distinct scales. | VERIFYING |
| A-04 | P1 | Structured X zoom autoscale without linked source | Full tuple geometry, inclusive reference window, reset/refresh/export; single compatible axis first, extend to verified independent axes. | Pinned Range.js/zoom callbacks, native chart and raw tuple checks. | VERIFYING |
| A-05 | P1 | Embedded structured overview | Independent typed tuple overview, membership, selection_span, refresh and slider; no scalar coercion. | Pinned MIT layout/data flow plus reference structured geometry; actual Chrome and SVG. | OPEN |
| A-06 | P1 | Horizontal brush and selection axis roles | Horizontal range/bar sources and targets, value vs ordinal/time coordinates and valid selection contracts. | Pinned horizontal coordinate and brush code; coordinate/gesture tests; B-03 for unresolved original pixels. | OPEN |
| A-07 | P1 | Scalar multi-axis autoscale and selection | Establish supported original axis mapping, fixed/auto/soft/aligned bounds, multi-axis selection/callback contract; explicitly separate unsupported source behavior. | Pinned Range/axis/gesture code, per-axis tests and actual Chrome; B-03 where original observations necessary. | OPEN |
| A-08 | P1 | Linked source/domain conflicts | Competing sources, target identity changes, refresh/domain intersections, explicit callbacks, range and selection_span conflicts; no stale bounds or loops. | Pinned brush wiring and card refresh plus deterministic lifecycle/domain tests; original ambiguities tracked B-03. | OPEN |
| A-09 | P1 | Signed percentage total/radius: aligned multi-series single axis | Raw ordinal totals and last visible member, mixed/same-sign endpoints, zero denominators/zero/null and hide/show; do not unlock unresolved corner semantics. | Pinned CoreUtils, BarStacked, Helpers, DataLabels; expected ordinal and native geometry tests; B-02 unresolved path fidelity. | OPEN |
| A-10 | P1 | Signed percentage multiple groups/axes and horizontal/reversed geometry | Preserve raw denominator and per-axis/group endpoint semantics, explicit ranges, legend and export; guard original-dependent corner/zero-height placement. | Pinned group/axis/coordinate code and native geometry evidence; B-02 original clipping/flip. | OPEN |
| A-11 | P1 | Threshold fill precedence: scalar and color/opacity arrays | Reference merge/refresh and fill resolution for conflicting scalar image/pattern/gradient, colors and opacity, main/brush; preserve security and authored input. | Pinned MIT merge and threshold refresh, Fill/Filters; actual paint/pixel and detached model tests; B-01 compositing. | OPEN |
| A-12 | P2 | Remaining compatible paint combinations | Distributed/ranged/forecast, stroke.fill, mixed series, radial state/pattern and specialized paint guards where reference contract is defined. | Pinned renderer paint selection and source branch, native Canvas/SVG/state tests; B-01 for unresolved visual fidelity. | OPEN |
| A-13 | P1 | Responsive row shape, parsing and explicit series types | Validated data shape and parser switches, explicit combo/series types, restoration and no stale series/axis state; no fabricated conversions. | Pinned Responsive and MIT series/data ownership, variant prevalidation and Chrome breakpoint/refresh tests. | OPEN |
| A-14 | P2 | Dynamic full-axis groups and multi-axis decorations | Datetime group labels/title/ticks, floating/multiple axes and independent grids where compatible; use actual native coordinates and safe layout limits. | Pinned axis offset contracts, coordinate/resize/zoom tests and SVG; B-04 tick/layout fidelity. | OPEN |
| A-15 | P2 | Structured axis bound variants | Soft/aligned/fixed-native mixed endpoints, callbacks/nice, responsive structured axes, standalone selection/zoom combinations not covered by A-02–04. | Pinned MIT bound resolution and Range.js, explicit positive and negative contracts with actual native chart. | OPEN |
| A-16 | P2 | Specialized chart combinations | Radar, heatmap, treemap, slope/funnel, radial, range/dumbbell, custom grouped bars: compatible axes, labels, events, legend, geometry and styling currently rejected; explicit scope by existing pipeline guards. | Pinned specialized source branches; representative actual geometry/event fixtures, no arbitrary raw trees or invalid options; B-04 exact visuals. | OPEN |
| A-17 | P2 | Remaining valid timeline interaction and layout combinations | Horizontal timeline annotations/markers/extrema, grouped zoom, sparkline, forecast, overview layout/axis options and class projection where source supports them; preserve genuinely inapplicable option rejection. | Pinned card/renderer contracts; actual callback/coordinate/lifecycle tests; B-03/B-04 for ambiguity. | OPEN |
| A-18 | P1 | Log Y/XY gesture implementation with source-defined linear mapping | Use raw ratio/axis domain and actual gesture geometry for selection/zoom, callbacks and reset; retain guard until evidence is sufficient. | Pinned CoreUtils/ZoomPanSelection; repeatable native gesture tests; B-03 for unresolved reference outputs. | OPEN |

## B — Additional original-renderer evidence or rights

| ID | Priority | Scope | Completion criterion | Required evidence | Status |
|---|---|---|---|---|---|
| B-01 | P2 | Original paint compositing | Exact post-composite filters, opacity, shadows, raster/decal and antialiasing comparisons (including SSR vs Canvas). | Lawful pinned original renderer and reproducible paired images/paint traces, documented tolerances. | BLOCKED |
| B-02 | P1 | Original signed bar path fidelity | Raw-sign corner flips, path clipping, zero-height labels and multi-group horizontal/reversed placement not inferable from numeric totals alone. | Lawful original renderer observations and paired path/coordinate cases. | BLOCKED |
| B-03 | P1 | Original gestures and linkage parity | Log Y/XY, raw vs nice extents, multi-axis/brush conflicting domains and callbacks where static inspection insufficient. | Lawful pinned renderer pointer/event traces and paired range/callback evidence. | BLOCKED |
| B-04 | P2 | Original layout/defaults and specialized visuals | Tick generation, axis offsets/label positions, radar intervals, range/dumbbell, circular geometry, responsive defaults and exact DOM/CSS behavior. | Lawful original renderer paired screenshots and semantic/layout checks; no private DOM replication claim. | BLOCKED |
| B-05 | P2 | Six reviewed leaf limitations | chart.injectStyleSheet, chart.nonce, xaxis.sorted, xaxis.convertedCatToNumeric, annotations.shapes, plotOptions.treemap.colorScale.ranges.name: preserve current inert/internal/rejected contracts; establish any missing public behavior only with concrete source/evidence. | Pinned option-status reasons and original evidence or authoritative public contract if change is justified; no fake implementation or mapping promotion. | BLOCKED |

## C — Actual Home Assistant

| ID | Priority | Scope | Completion criterion | Required evidence | Status |
|---|---|---|---|---|---|
| C-01 | P0 | Isolated installation and resource coexistence | Checksum-matched DEV resource, separate dashboard, no replacement of production resources; rollback verified. | Owner authorization, actual HA frontend resource/console evidence. | BLOCKED |
| C-02 | P1 | Live recorder/statistics and history/WS | Compare real entities, gaps, aggregation, cache, timezones and refresh with original trusted configs. | Sanitized actual HA REST/WS/recorder observations and expected vs actual data. | BLOCKED |
| C-03 | P1 | Actual dashboard presentation and actions | Theme, sections, resizing, touch/desktop interaction, trusted templates, safe actions and host extension behavior. | Real HA/browser/device screenshots, logs and action observations. | BLOCKED |
| C-04 | P1 | Physical-device lifecycle and soak | Cold/warm cache, navigation, background/resume, reconnection, memory/request trends on wall panel and desktop. | Measured sustained device evidence; no runaway polling/leaks, documented comparison. | BLOCKED |
| C-05 | P2 | HACS discovery/install and delivery | Test actual HACS metadata, install/update/rollback and commit-matched artifact delivery without public release until authorized. | Actual HA/HACS trial and checksums; owner authorization. | BLOCKED |

## D — Independent external audit

| ID | Priority | Scope | Completion criterion | Required evidence | Status |
|---|---|---|---|---|---|
| D-01 | P0 | Independent license and security audit | Review upstream licensing boundaries, attribution, bundled dependencies, CSP/trusted code, URL/input handling and distribution permissions. | Independent written findings, remediate blockers, documented permissions. | BLOCKED |
| D-02 | P1 | Independent compatibility and quality audit | Review remaining-work evidence, edge cases, paired comparisons, mapping limits, reproducibility and performance claims. | Independent code/test/artifact review with actionable findings closed or accepted explicitly. | BLOCKED |
| D-03 | P1 | Independent release readiness | Review package/manifest/discovery, cross-environment reproducibility, migration/rollback and public documentation; publication remains separately authorized. | Independent sign-off and verified artifacts; no publication by audit alone. | BLOCKED |

## Evidence log

- Baseline CI 47542271004: full PASS, publish-dev skipped. No A closure claimed at registration.

- A-01: pinned MIT card brush update preserves independent brush X domain and selected main range; existing native tick projection now enabled for main datetime tick/grid offsets with HA overview. Added explicit initial/selected/reset coordinate assertions and native Chrome/SVG fixture. Full CI required before closure.

- A-03: pinned Range.js per-series window extrema and Scales.js scaleMultipleYAxes nonstacked per-axis membership support independent linear tuple axes. All linked target render, legend, rezoom, restore and SVG paths now apply each axis's extrema; added actual range chart and mocked regression. Original exact nice ticks and native soft/callback bounds remain A-15/B-04. Full CI required.

- A-01: initial run 47543479563 failed the Chrome tick-position assertion; legacy suite passed. Isolate shifted vertical grid color from the ordinary horizontal grid in the fixture, preserving the exact tick coordinate/count checks. A-03 SVG assertion permits native thousands grouping in the numeric axis label. Await full CI.

- A-04: reuse the source-backed tuple window calculation for standalone X autoscale, including mapped independent linear axes, ordinary raw fixed bounds and all-auto native bounds. Keep filterMode none, recalculate axes on zoom/reset/legend/render, and use the same visible range for SVG. Do not unlock log Y/XY, responsive, nice, callback or soft/native mixed-bound configurations. Unit and Chrome fixtures added; full CI required.
