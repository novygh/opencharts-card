# GraphEntry source port — isolated development branch

Source: RomRider/apexcharts-card v2.2.4, commit 83c226f56e5e284d92bab918cbab7879dc7f9809. MIT copyright Jérôme Wiedemann, retained upstream LICENSE. Port retains original history API, statistics, transform/generator, bucket and aggregation code. External config interfaces and generated checker are copied with only the new card tag; original type references are decoupled from ApexOptions. Utility subset only (compression and logging).

Changes: structural HA types, distinct localforage database/store, no broad cache clear on write error, finally resets busy flag after failed async call, corrected historical response array type, version manifest path. Original data semantics otherwise retained. Legacy TypeScript checking uses a separate non-strict project during port; core remains strict. Test fixtures cover raw history, attributes, fills, JS context, stats alignment, all nine non-raw aggregators, retry and checker. No real HA requests; all fixtures are synthetic. JS is explicitly trusted dashboard code, not sandboxed. The legacy module is not yet imported by the public card bundle; it is tested independently.

Dependency candidates from original lockfile: localforage Apache-2.0, lz-string MIT, moment/timezone/duration-format MIT, moment-range Unlicense, parse-duration MIT, spark-md5 MIT option, ts-interface-checker Apache-2.0. Transitive original metadata (lie/immediate MIT, es6-symbol ISC and related permissive entries) reviewed preliminarily. New resolution, actual license texts and security audit must pass before integrating/redistributing the legacy module. No release authorized. No private configurations included.

Pending: exact upstream fixture/golden comparison, DST, cache backend tests, config normalization/defaults, time spans and offsets, mapping GraphEntry to chart model, full notice inventory, strict type cleanup.

## Validation

CI 47391287613: 10 legacy tests, 8 core tests, 1 real engine test, browser smoke and JS build passed. npm audit reports 0 vulnerabilities after Moment upgrade to 2.31.0 (MIT, upstream license inspected; GHSA-4p3w-j4w9-5jqw). Candidate lockfile validated: 50 dependency entries, 23 runtime; declared licenses allowlisted, integrity and registry URLs present. Lockfile committed. License-text collection added to CI; review of actual texts and bundled notices still required. Branch deliberately not merged; legacy code is not yet rendered or shipped.

## Second verification/remediation update — CI 47511652748

History allocation uses binary search over ordered bucket boundaries rather than a linear scan for each history point, preserving half-open intervals and source order. A pathological grouping request above 200,000 buckets is rejected before allocation; reduce graph span or increase group duration. Empty future-only previous buckets do not fabricate numeric carry values or dereference missing samples. Nonfinite raw readings follow the configured fill policy; min/max avoid spread argument limits and return undefined for all-null history. Trusted transforms are compiled once per GraphEntry and called with the current hass/entity/value each time. This is not a sandbox.

The CI `history-benchmark` artifact compares the actual pinned pre-audit implementation d9b7bbd with this implementation on the same runner, using the same dependency lockfile, 24,000 synthetic REST samples, one warmup plus five alternating measured runs, and exact deep equality of outputs. Grouped median 54.28 -> 9.80 ms, transformed 23.62 -> 5.94 ms, combined 68.54 -> 9.48 ms. These are workload-specific measurements; neither real HA network throughput nor full card rendering performance.


## Sixth/seventh verification update

The historical 'not imported' statements above describe the initial prototype, not current DEV: GraphEntry is integrated and exercised through native browser fixtures. CI 47520418760 verifies 94 paired upstream history scenarios (93 equal, one deliberate nonfinite normalization difference), cache coverage and malformed tuple checks, 150000-sample incremental append, compiled generator reuse and retry after failures. Cache remains isolated in opencharts-card/history_v1. No live HA I/O was exercised. See FINAL-VERIFICATION-AUDIT.md for evidence and outstanding gates.
