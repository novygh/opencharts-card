# OpenCharts Card

**Same YAML. New engine. Open source.**

Development branch — **not a drop-in replacement**. Do not install on production HA. The goal is to preserve ApexCharts Card v2.2.4's documented configuration while replacing its chart engine with Apache ECharts.

This branch connects the original YAML to the ported GraphEntry history processor and ECharts. All 51 pinned upstream fixture cards pass constructor and synthetic-data SVG audits; this is not complete option, visual or real HA parity. All HA API tests use synthetic fixtures. A live HA installation is not validated. Unsupported options fail explicitly. Full engine API compatibility remains an explicit release blocker; see [engine parity plan](docs/ENGINE-PARITY.md). An offline type-only migration utility and a checksummed DEV package are available through CI; no HACS release or live HA validation yet. See [isolated DEV installation](docs/INSTALL-DEV.md) and the [verification/remediation audit](docs/FINAL-VERIFICATION-AUDIT.md).

Developer build: `npm ci`, `npm run test:legacy`, `npm test`, `npm run test:engine`, `npm run build`, `bash scripts/test-browser.sh`.

For isolated testing only, the basic YAML form is:

```yaml
type: custom:opencharts-card
cache: false
graph_span: 1h
series:
  - entity: sensor.synthetic
    type: line
    extend_to: false
```

See [data pipeline](docs/DATA-PIPELINE.md), [GraphEntry port](docs/GRAPHENTRY-PORT.md) and [compatibility inventory](docs/COMPATIBILITY.md).

## Upstream attribution

Portions derived from [ApexCharts Card v2.2.4](https://github.com/RomRider/apexcharts-card/tree/83c226f56e5e284d92bab918cbab7879dc7f9809), copyright Jérôme Wiedemann, MIT. See docs/UPSTREAM-LICENSE.txt. No affiliation or endorsement is claimed. Apache ECharts and other dependencies retain their respective licenses; build includes the collected license texts.
