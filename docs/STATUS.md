# Development status — 2026-12-04

- Source reference pinned, upstream source port pending.
- CI 47389779976: 8 core tests and real ECharts SVG SSR passed; build failed on tslib exports.
- CI 47389953853: npm ci, 8 core tests, real ECharts SVG SSR, JS build, actual Chrome canvas smoke test (render, reconnect, coexistence and unsupported config rejection), and artifact upload all passed.
- Candidate lockfile from the second run parsed and checked for expected versions, npm registry sources, integrity hashes and declared licenses. The dependency list has 31 package entries, including 3 runtime entries; ApexCharts is absent. Lockfile is now committed. Full package-level security review pending: npm reported one moderate vulnerability. The next CI run records the detailed audit. No release or HA installation.
- Compatibility inventory is preliminary; no YAML parity claimed.
