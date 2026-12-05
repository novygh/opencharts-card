# Engine API parity plan

**Release blocker: full compatibility is not established.** Passing the 51 reference cards does not measure the public engine API. Personal dashboards are additional tests, not scope definitions.

Reference: ApexCharts Card v2.2.4 (MIT), ApexCharts.js 5.3.3, immutable engine reference commit 4e9289cad269ac7a99a7615cb3790d0e15888e27, Apache ECharts 6.1.0. Public option documentation: https://apexcharts.com/docs/options/ ; ECharts: https://echarts.apache.org/en/option.html . The declaration itself notes it is incomplete. Audit unions property names from the declaration and initial option object, follows named types and array items, records opaque types/callbacks, and explicitly does not claim that dynamically generated options or documentation-only properties are exhausted. A manual documentation reconciliation remains required. Do not copy or execute the proprietary engine, or add it as a dependency. Its license restricts use in competing products: https://apexcharts.com/license/ . Only independent compatibility code and API-name metadata are retained.

CI downloads the two pinned reference files for static syntax analysis, verifies exact Git blob hashes, emits a machine-readable and human-readable inventory in the upstream-compatibility artifact, then deletes the reference files. No API-source content or default values go into release artifacts. Unrecognized status paths fail the audit. Every path receives a status; unreviewed is not implemented. Counts include nested containers and shared option paths, not independent features.

## Work order

1. Reconcile declaration/default inventory against version-appropriate public documentation and card-level override precedence. Record field type, allowed values, default, chart applicability and expected behavior for each option. The current report contains paths and source evidence only.
2. Expand engine-neutral model and explicit translator by option family; start with axes, stroke, fill, legend, layout, tooltip, markers, animations, bar, pie and radial configuration. Require positive and rejection fixtures, then rendering/interaction tests. No blanket forwarding of arbitrary options.
3. Add compatibility adapters for public callback arguments and chart events where meaningful; explicitly record private engine internals that cannot be reproduced. Evaluate additional raw-engine chart types separately from the supported HA data shapes. No use of arbitrary upstream implementation code.
4. Verify card-level behavior against identical trusted configurations and data in the existing user's legal ApexCharts installation, not by bundling ApexCharts in OpenCharts. Include data equality, axis/time ranges, DST, null handling, interaction, visual and performance verification.
5. Require a reviewed completeness report with no unresolved scope before describing the product as a drop-in replacement. The audit's `--require-parity` intentionally fails until a genuine verified-parity gate is implemented. No stable release or public beta on the basis of fixture acceptance alone.

The initial statuses are deliberately conservative: mapped-subset means some accepted forms have concrete mappings, not all forms. Pending and container-unreviewed require investigation. Reviewed-limitation is a documented design conflict, not a waiver of user requirements. No user dashboard or secrets in this inventory.

## Supplemental accepted-path audit

CI now separately inventories successfully translated paths not present in the pinned declaration/default union. Responsive aliases resolve to their canonical path, arbitrary point metadata is user data, and the inert legacy `fill.gradient.fill` and runtime radial name formatter are explicitly classified. The baseline artifact contained 54 such observations (49 responsive aliases, three metadata paths and two explicit entries). Newly observed unclassified paths fail the gate. This preserves the canonical inventory and does not establish exhaustive coverage of documentation-only or dynamically generated options.
