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
