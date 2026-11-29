# FinOps and pricing assumptions

## Historical public demo

The earlier GitHub Pages demo used static hosting with no provisioned API or database, checkout, paid features or enterprise accounts. The direct hosting bill under that setup was $0. This figure describes the earlier Pages deployment. A future paid product would require its own cost estimate and suitable hosting under the applicable terms. [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) · [GitHub product terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features)

The explorer reads one static public snapshot. DuckDB-Wasm is optional and loads local same-origin assets only when the workbench is used. That first browser load can be substantially larger than the JSON snapshot. Each DuckDB database is capped at 256 MB and one thread. SQL is capped at 4,096 UTF-8 bytes, 256 AST nodes and depth 20; query results at 500 rows and 1 MB; split exports at 10,000 rows; all exports at 8 MB. Warm queries/splits have a 12-second deadline, exports a 60-second deadline and first initialization a 60-second startup deadline. These limits constrain client work but do not guarantee latency or device compatibility. Local CSV/JSON imports are bounded to 2 MiB and 2,000 rows and remain separate from the public SQL corpus. Encrypted backups and an unconfigured optional cloud reference connector are included without a paid gate. An owner-configured provider or form endpoint has its own usage and billing boundaries.

## Free product and demand validation

All implemented browsing, imports, analysis, SQL, exports, local profiles, encrypted backups and reference sync features remain free. There is no checkout or subscription. Optional team interest does not represent a hosted service or paid benchmark offer. Historical price suggestions are unvalidated and are not a revenue forecast.

Any future curated dataset would need documented sampling, provenance and rights review. The existing weak labels cannot be renamed verified ground truth.

## Cloud cost boundary

An S3 + Glue + Lake Formation + Athena deployment is only a possible future mapping. None of those resources is deployed here. There are no measured AWS bills or workload traces, so this repository makes no exact AWS cost-of-goods, revenue, margin, request-to-order or RPO guarantee. Any future estimate must state region, stored bytes, retention, request volume, scanned data, query profile, governance and support assumptions.
