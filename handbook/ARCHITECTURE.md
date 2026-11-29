# Issue Warehouse architecture

```mermaid
flowchart LR
    Queries["GitHub label, keyword and comparison queries"] --> Raw["Committed data/raw pages"]
    Raw --> SQLite["Python loader and SQLite warehouse"]
    SQLite --> Checks["Schema and data-quality checks"]
    Checks --> Analysis["Analysis SQL and weak-label classifier"]
    Analysis --> Results["Committed results"]
    Checks --> Projection["Public projection in docs/data"]
    Results --> Projection
    Projection --> Explorer["Browser explorer and read-only SQL"]
```

## Collection and offline rebuild

[Extraction](../warehouse/extract.py) fetches public issue pages using [the configured queries](../config.json) and records their query provenance. Raw response envelopes include page metadata. People objects are dropped and contact addresses are redacted before writing. A regular rebuild starts with those committed pages and requires no GitHub request.

[The loader](../warehouse/load.py) normalizes repositories, issues, labels and selection sources into [SQLite tables](../warehouse/schema.sql). An issue can have several selection sources. The classification view includes records returned by the label query and keyword-query hits with a configured term in the title or body. The comparison subset uses separately sampled records. The load history records each completed load. Repeatability concerns the data and schema, with audit timestamps reviewed independently.

## Analysis and publishing

[Quality checks](../warehouse/checks.sql) validate the schema, relationships, counts and selection assumptions. [Analysis SQL](../analysis/) computes descriptive tables, and the [classifier](../analysis/classify.py) tests TF-IDF and logistic regression on held-out repositories using the selection labels. The [separate methods study](../reproduction/README.md) documents the comparison to Aljedaani et al. and has its own locked inputs and outputs. The [results gate](../.github/workflows/ci.yml) builds a fresh database and compares the generated tree to the committed directory. The [recorded index benchmark](benchmarks/index_benchmark.md) lives in the handbook because a new run measures wall time and query plans on the machine that runs it.

[The exporter](../warehouse/export_site.py) publishes the permitted record fields and an adjacent manifest with a SHA-256 digest. The browser verifies the snapshot before trusted export. The catalogue, taxonomy and exports reuse that verified snapshot. The SQL workspace starts the pinned DuckDB-Wasm worker on demand and restricts queries to one bounded, read-only statement over the public projection. The service worker serves scoped public assets after verifying their bytes. See the [offline design](OFFLINE.md) for cache updates.

## Runtime boundaries

The public deployment is a static site. Local optional [workspace persistence](../proposals/SERVER_WORKSPACES.md) uses a separate database and session boundary. Private imports never become rows in the published SQL projection. The proposed hosted explorer will expose the public browsing and export path and keep private-workspace features unlinked. The [existing architecture notes](SYSTEM_REFERENCE.md) describe optional services and paths at the audit baseline.

## Static deployment

The Git-connected Vercel project publishes the committed files in `docs/` from the production branch. It skips dependency installation and builds. The rewrite list serves the explorer document at recognized page URLs and lets missing assets and API paths return a 404. The main-branch catalogue, reports and settings keep their direct URLs. SQL and Methods on that branch use the legacy `/#/sql` and `/#/methods` links. Standalone SQL, Help and issue detail routes are part of the separate draft explorer. [Vercel configuration](../vercel.json)

After changing an explorer asset, run `node scripts/build-pwa.cjs`, then run `make site-check` and commit both generated offline files. The offline cache verifies file hashes and MIME, including the vendored Wasm assets. The deployed HTML carries its own content security policy. A change to its inline structured metadata requires recalculating the policy’s SHA-256 hash before rebuilding that cache. [Offline build](OFFLINE.md)
