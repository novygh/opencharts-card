# Initial license audit

Original lockfile: 898 entries including development and optional dependencies; 2 without declared license metadata. Original engine and locale assets excluded. No upstream source port yet.

New lockfile from CI 47389953853: 30 package entries, including 3 runtime packages (echarts 6.0.0 Apache-2.0, zrender 6.0.0 BSD-3-Clause, tslib 2.3.0 0BSD). Dev dependencies: TypeScript 5.8.3 Apache-2.0, esbuild 0.25.5 MIT and platform-specific esbuild packages MIT. Every entry has declared license metadata, npm registry URL and integrity hash. Runtime source license and NOTICE files inspected; build appends installed runtime license files to JS. CI build succeeded. Full package-level security and bundled third-party attribution review still pending. npm reported 1 moderate vulnerability; no release clearance.

Sources: https://github.com/apache/echarts/tree/6.0.0 ; https://github.com/ecomfe/zrender/tree/6.0.0 ; https://github.com/microsoft/tslib/tree/2.3.0 ; https://github.com/RomRider/apexcharts-card/tree/83c226f56e5e284d92bab918cbab7879dc7f9809

## Engine update

ECharts 6.1.0 (Apache-2.0) and zrender 6.1.0 (BSD-3-Clause) verified at upstream tags, including LICENSE and ECharts NOTICE. CI 47390496690 reports zero known vulnerabilities after upgrade. GHSA-fgmj-fm8m-jvvx addressed. Full distribution review still pending.
