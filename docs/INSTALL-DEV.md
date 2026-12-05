# OpenCharts Card — isolated DEV installation

**Experimental build. Not a stable or drop-in replacement.** Do not remove ApexCharts Card or edit the active production dashboard. This artifact is not a HACS release and is not yet listed in HACS. Use a separate test dashboard.

## Manual test installation

1. Download the `opencharts-card-dev` artifact from the successful GitHub Actions run matching the desired commit. Unpack it. Verify every delivered file against SHA256SUMS, e.g. `sha256sum -c SHA256SUMS` from the extracted directory.
2. Copy only `opencharts-card.js` to a new directory under the HA config directory, `www/opencharts-dev/`. Keep the original ApexCharts resource. Keep THIRD-PARTY-NOTICES.txt beside the JS or in your local archive; license notices are also embedded in the bundle.
3. In HA dashboard Resources, add a **JavaScript module** at `/local/opencharts-dev/opencharts-card.js?v=0.1.0-dev.0`. Use the verified implementation commit as the query token when updating the DEV build (the development version may be unchanged). Do not register the same custom element from two different builds in one page.
4. Create a separate test dashboard. Copy one existing trusted card configuration into a manual card and change only its root `type: custom:opencharts-card`. If it relies on `apexcharts_card_templates`, copy that template mapping into the test dashboard's root configuration. Keep existing entities and existing recorder settings.
5. Compare time range, latest values, axes, legends, tooltips, rendering, theme and load/reload behavior side by side. Disable control actions in a copied test card if you do not want to trigger actual devices. Never import untrusted EVAL, transforms, generators or actions.

## Offline migration

Python 3 and PyYAML are required only for the optional migration utility, not for the card or HA.

```sh
python3 -m venv .opencharts-migrate
.opencharts-migrate/bin/pip install PyYAML==6.0.2
.opencharts-migrate/bin/python migrate.py dashboard.yaml
.opencharts-migrate/bin/python migrate.py dashboard.yaml --output dashboard-opencharts.yaml
```

Dry-run prints a JSON report. Copy mode exclusively creates a separate file; it does not overwrite existing files, including the input. Works with exported YAML and JSON dashboards, not direct live .storage editing. Comments, formatting, scripts and all other literal text are preserved. Includes, merges and dynamic types require review; ambiguous aliases and duplicate type keys block migration. The utility does not validate all chart options; CI uses the separate DataPipeline audits. Keep the original export as rollback.

## Rollback

Delete only the test dashboard/cards and the new OpenCharts DEV resource, then remove its test JS directory. Reload the frontend. No Home Assistant restart or database migration is required for this procedure. Original ApexCharts charts remain unchanged. The separate OpenCharts browser history cache is not shared with ApexCharts.

## HACS readiness

The project uses the expected HACS dashboard JS filename and a root manifest. No `zip_release` flag is used for a dashboard plugin. A manual CI prerelease workflow can publish the JS release asset only after all gates pass. Default branch promotion and live HA verification are separate decisions. The default HACS store submission is explicitly out of scope for DEV.

HACS preflight against [the official dashboard requirements](https://www.hacs.xyz/docs/publish/plugin/) and [general requirements](https://www.hacs.xyz/docs/publish/start/): the public repository, description, DEV manifest and exact `opencharts-card.js` asset name are present. Repository topics are currently empty; add appropriate topics before submission. The default branch remains `main` and no release exists, by owner instruction; HACS will therefore not find a released DEV asset from this branch. The current offline artifact includes checksums for all six payload/metadata files and validates its copied source files and commit identity. This is not HACS install validation. Do not set speculative minimum HA/HACS versions before device tests.
