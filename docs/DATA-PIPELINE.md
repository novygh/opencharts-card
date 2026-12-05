# Data pipeline integration (internal prototype)

Extracted upstream config defaults, indexed template merging, signed offsets and span calculations. GraphEntry now feeds the independent core model, tested through ECharts option mapping. Explicit unsupported options fail with a path. All integration fixtures use fake HA APIs; no private data.

CI 47392026832 passed 18 legacy/integration tests, 8 core tests, 1 real engine test, existing synthetic browser smoke and all 23 runtime license collections; npm audit reported zero known vulnerabilities.

The next development snapshot connects the real custom element to DataPipeline with config-driven initial loading, coalesced state changes, periodic updates, lifecycle cleanup, error reporting, theme text/color resolution and generation guards against stale async results. Browser smoke now exercises real chart rendering with synthetic HA REST responses. The bundle includes collected runtime licenses and upstream MIT attribution. The main branch is unchanged; no release.

Intentional changes: prevent prototype pollution and cyclic templates; reject nonpositive intervals; keep actual UTC timestamps rather than offsetting timestamps for Apex display (timezone formatting still pending). Missing entities return empty series; concurrent failed updates await all requests before releasing the lock. Numeric axis bounds only; dynamic bounds, header/legend customization, advanced rendering, full upstream fixture parity, edit mode caching and actual HA frontend/device tests remain pending. CSS color resolution currently supports simple CSS variables only. The development bundle is not a drop-in replacement; unsupported options fail explicitly.


## Fourth verification/remediation update — CI 47517561934

The earlier editor-mode/cache and missing-entity frontend gaps are superseded: editor mode bypasses history cache, raw headers refresh from live state independently of recorder cadence, and missing entities block stale card presentation and requests with async-generation guards and immediate recovery. The root entities alias is accepted unless series is also declared (intentional ambiguous-config rejection). Independent pinned MIT GraphEntry comparison executes 94 synthetic uncached REST/WS scenarios, yielding 93 exact matches and one intentional nonfinite-value safety difference. The comparison uses the same locked dependencies, no Apex renderer and no private HA data. See scripts/compare-upstream-history.mjs and its CI JSON artifact. Real HA/frontend integration remains unverified.
