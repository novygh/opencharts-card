# Initial license audit

Original lockfile: 898 entries including development and optional dependencies; 2 without declared license metadata. Original engine and locale assets excluded. No upstream source port yet.

New lockfile from CI 47389953853: 30 package entries, including 3 runtime packages (echarts 6.0.0 Apache-2.0, zrender 6.0.0 BSD-3-Clause, tslib 2.3.0 0BSD). Dev dependencies: TypeScript 5.8.3 Apache-2.0, esbuild 0.25.5 MIT and platform-specific esbuild packages MIT. Every entry has declared license metadata, npm registry URL and integrity hash. Runtime source license and NOTICE files inspected; build appends installed runtime license files to JS. CI build succeeded. Full package-level security and bundled third-party attribution review still pending. npm reported 1 moderate vulnerability; no release clearance.

Sources: https://github.com/apache/echarts/tree/6.0.0 ; https://github.com/ecomfe/zrender/tree/6.0.0 ; https://github.com/microsoft/tslib/tree/2.3.0 ; https://github.com/RomRider/apexcharts-card/tree/83c226f56e5e284d92bab918cbab7879dc7f9809

## Engine update

ECharts 6.1.0 (Apache-2.0) and zrender 6.1.0 (BSD-3-Clause) verified at upstream tags, including LICENSE and ECharts NOTICE. CI 47390496690 reports zero known vulnerabilities after upgrade. GHSA-fgmj-fm8m-jvvx addressed. Full distribution review still pending.


## Verification audit — CI 47470683593

Verified code `7a276177595996f5b29acb85f57427ed712a611a`. ECharts 6.1.0 and its lockfile dependencies; 23 runtime license collections passed. All actual runtime package entries require approved SPDX metadata, npm registry URL, integrity and collected license text (documented pinned moment-range exception). The built-in MIT project and upstream card notices plus collected runtime license texts are embedded in JS and supplied separately. Build metafile verifies bundled inputs belong to audited package directories or verified first-party sources. No proprietary ApexCharts.js bundle input. npm audit 0 known vulnerabilities; not an absolute security certificate. Two builds in the same CI environment produce identical JS and notice SHA256 values. Full cross-platform, legal and independent security certification not claimed. No HACS listing/release. See FINAL-VERIFICATION-AUDIT.md.

## Pinned original renderer comparison — license boundary

The [license at the exact ApexCharts.js 5.3.3 reference commit](https://github.com/apexcharts/apexcharts.js/blob/4e9289cad269ac7a99a7615cb3790d0e15888e27/LICENSE) expressly excludes use in competing charting products under its Community and ordinary Commercial terms. The MIT license of ApexCharts Card does not grant rights to the separate renderer. This project is a substitute charting card; installing or running the pinned renderer in project CI for paired tests therefore remains blocked absent explicit applicable permission or a qualified legal review. No original renderer code, distribution or runtime is added. Existing exact MIT card comparisons and independently implemented native renderer tests remain permitted evidence, not equivalent to paired pixels. A future authorized comparison should isolate the reference environment, verify the exact version and permissions, and distribute only lawful results, not the renderer. An older MIT renderer may be studied under its own verified license but cannot certify parity with 5.3.3. This is a conservative engineering decision, not a legal opinion.
