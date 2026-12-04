# Initial license audit

Original package-lock: 898 package entries including development and optional dependencies; 2 without declared license metadata. Metadata is not legal clearance. Do not reuse the original lockfile. ApexCharts 5.3.3 and locale assets excluded. Review each retained package and its transitive dependencies before importing original code.

Candidate runtime dependency tree, checked at upstream tags: echarts 6.0.0 Apache-2.0, zrender 6.0.0 BSD-3-Clause, tslib 2.3.0 0BSD; zrender also uses tslib 2.3.0. Source LICENSE files and ECharts NOTICE checked. Exact npm package contents and integrity, dev tree, third-party notice completeness and vulnerabilities still require review after registry access. No production distribution approved.

Sources: https://github.com/apache/echarts/tree/6.0.0 ; https://github.com/ecomfe/zrender/tree/6.0.0 ; https://github.com/microsoft/tslib/tree/2.3.0 ; https://github.com/RomRider/apexcharts-card/tree/83c226f56e5e284d92bab918cbab7879dc7f9809
