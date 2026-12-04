# Pinned upstream migration fixtures

Source: RomRider/apexcharts-card, v2.2.4, commit 83c226f56e5e284d92bab918cbab7879dc7f9809, test/ui-lovelace.yaml, Git blob 020731ddf131ad41be86f07cbbefc8ec712edc71. Copyright (c) 2020 Jérôme Wiedemann, MIT; see docs/UPSTREAM-LICENSE.txt. Connector may omit terminal newline; extractor verifies original Git blob identity allowing that sole normalization. File otherwise unmodified.

The 51 ApexCharts cards are extracted recursively using PyYAML SafeLoader, preserving template mapping. Duplicate source keys are reported and last key wins. Only each card's root type is changed to custom:opencharts-card. Construction of the actual DataPipeline tests schema, normalization and support guards; this is not equivalent to rendering or data parity. No Home Assistant calls or data_generator/transform execution. EVAL label functions may be compiled as in normal configuration; fixture source is pinned and trusted. The CI test-only Python dependency is not shipped with the card. The initial audit records first rejection per card, not all unsupported options. Subsequent runs compare regressions against a reviewed baseline.

