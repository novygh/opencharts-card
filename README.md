# OpenCharts Card

**Same YAML. New engine. Open source.**

Development snapshot `0.1.0-dev.0` — NOT a drop-in replacement yet. No production HA installation is recommended. The goal is to preserve ApexCharts Card v2.2.4's documented configuration while replacing its chart engine with Apache ECharts.

This snapshot includes an independent chart model, an initial ECharts adapter, a synthetic-only Lovelace element and tests. No HA requests are made. Existing cards, history, stats, configuration migration and apex_config are not implemented. Unsupported configuration is rejected explicitly. Only custom:opencharts-card is registered.

## Developer build
```sh
npm install --package-lock-only --ignore-scripts
npm ci
npm test
npm run test:engine
npm run build
```
The initial CI generates a candidate lockfile for review, not a reproducible release. Commit the reviewed lockfile before releasing. The only supported configuration is a synthetic demonstration:

```yaml
type: custom:opencharts-card
demo: true
```

## Upstream attribution

Based on the documented interface and architecture of [ApexCharts Card](https://github.com/RomRider/apexcharts-card/tree/83c226f56e5e284d92bab918cbab7879dc7f9809), v2.2.4, by Jérôme Wiedemann. The initial prototype contains new code; the upstream MIT license is retained for future source reuse. Do not copy upstream engine assets or install its dependency tree for distribution. No affiliation or endorsement is claimed.
