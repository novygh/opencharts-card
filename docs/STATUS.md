# Development status — 2026-12-04

- Pinned source commit inspected; upstream source port pending.
- GitHub Actions run 47389779976: npm install, TypeScript, 8 core tests and real ECharts SVG SSR test passed. Build failed because tslib package exports hides package.json; package root resolution fix staged in this commit. Browser test was skipped.
- Candidate lockfile requires review and commit. No release or HA installation. Compatibility inventory pending parity verification.
