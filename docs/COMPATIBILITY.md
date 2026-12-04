# Compatibility inventory

Source: 268 distinct scope/option pairs from the pinned ApexCharts Card v2.2.4 README tables and TypeScript interfaces. Some options appear in both documentation and interfaces; counts are inventory rows, not independent features or a percentage of parity.

Evidence baseline: [CI 47398930082](https://github.com/novygh/opencharts-card/actions/runs/47398930082), source commit 9edfb658938b194fefeadbaade5dc57eb54664eb. 42 legacy/integration tests, 8 core tests, 1 real ECharts SSR test and Chrome synthetic-HA fixture passed; npm audit 0 reported vulnerabilities. No physical HA tests or upstream pixel comparison yet.

| Status | Rows |
|---|---:|
| Fixture-tested | 169 |
| Unsupported | 34 |
| Partial | 59 |
| Pending | 6 |

- **Fixture-tested:** a directly relevant passing synthetic test exists; not full parity.
- **Partial:** implemented in a limited form or not directly verified by a targeted fixture.
- **Pending:** no sufficient evidence to classify.
- **Unsupported:** missing or explicitly rejected, not a supported migration path.

The CSV records the evidence or remaining gap for each scope. See [APEX-CONFIG.md](APEX-CONFIG.md) for the subset translator. Arbitrary nested ApexCharts options, all original YAML fixtures and visual comparisons still need enumeration and verification. No HACS release.
