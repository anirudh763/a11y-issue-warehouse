---
name: Issue Warehouse
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: pipes-and-filters batch pipeline feeding a static, client-only explorer
scope: warehouse/ and analysis/ (pipeline), docs/ (public explorer), the data contract between them, and hosting
status: final
updated: 2026-12-02
sources: [README.md, DESIGN.md, AGENTS.md, handbook/PHASES.md, handbook/DATA.md, handbook/OFFLINE.md, vercel.json, Makefile]
---

# Issue Warehouse architecture

This spine records the rules that keep the pipeline, the explorer and the hosting in step.
The code owns the detail. Each rule below names what it binds, the drift it prevents and
the rule itself. `[ADOPTED]` marks a rule the owner documents (AGENTS.md, DESIGN.md, PHASES.md) or the code at
`5946e95` had already decided. The audit lists where the code fell short of one.
`[EXTENDED]` marks a rule this revision adds to, and names the addition.

## Design paradigm

**Pipes and filters, offline and deterministic.** Each stage reads only the committed
output of the stage before it and writes a file that is committed or rebuilt byte for byte.
**The explorer is a static, client-only reader** of the last stage's published projection.
It has no server logic, account or write path.

| Stage | Lives in | Reads | Writes |
| --- | --- | --- | --- |
| Extract (network, manual) | `warehouse/extract.py`, `warehouse/redact.py` | GitHub Search API, `config.json` | `data/raw/`, `data/queries_run.json` |
| Load | `warehouse/load.py`, `warehouse/schema.sql` | `data/raw/` | `data/warehouse.db` (not committed) |
| Check | `warehouse/checks.py`, `warehouse/checks.sql` | `data/warehouse.db` | pass/fail report |
| Analyze | `analysis/` | `data/warehouse.db` | `results/` |
| Publish | `warehouse/export_site.py` | `data/warehouse.db`, `results/` | `docs/data/issues.json`, `manifest.json`, `overview.json` |
| Explore | `docs/` (vanilla JS, no build step) | `docs/data/*` | local downloads only |
| Offline shell | `scripts/build-pwa.cjs` | listed `docs/` files | `docs/sw.js`, `docs/offline-manifest.json` |

```mermaid
flowchart LR
    GH["GitHub Search API"] -->|make data, manual| Raw["data/raw pages (committed)"]
    Raw -->|make load| DB[("data/warehouse.db")]
    DB -->|make check| Checks["Quality checks"]
    DB -->|make analyze| Results["results/ (committed)"]
    DB -->|make site| Proj["docs/data: issues.json + manifest.json + overview.json"]
    Results --> Proj
    Proj -->|SHA-256 verified in browser| UI["docs/ explorer: Browse, Issue, Export, Taxonomy, SQL, Help"]
    UI -->|CSV / JSON / JSONL / Parquet| User["Reader's machine"]
    Docs["docs/ static files"] -->|Git-connected deploy of main| Vercel["Vercel static hosting"]
    Vercel --> UI
    subgraph Trust["Untrusted input boundary"]
      GH
      Raw
    end
```

## Trust boundaries

1. **GitHub to raw pages.** Issue text is third-party data. Extraction drops people objects
   and redacts contact addresses before anything is written.
2. **Warehouse to public projection.** Only the fields listed in `manifest.json` leave the
   pipeline. Bodies, author names, emails and avatars never do.
3. **Projection to browser.** The explorer trusts the data file only after its bytes match
   the manifest digest. Issue titles and labels are rendered as text, never as HTML.
4. **Browser to the reader's machine.** Exports are built locally. Nothing is sent to a server.

## Invariants and rules

### AD-1 — The committed raw pages are the only analysis input `[ADOPTED]`

- **Binds:** `warehouse/load.py`, `analysis/`, CI results gate
- **Prevents:** results that depend on the live API or on when someone ran them
- **Rule:** Everything after Extract runs offline from `data/raw/`. A refresh is an explicit
  `make data` and a new commit. `data/raw/` and `reproduction/` change only in work about them.

### AD-2 — The published projection is the only contract between pipeline and explorer `[ADOPTED]`

- **Binds:** `warehouse/export_site.py`, `docs/model.js`, `docs/explorer.js`, `docs/sql-workbench.js`
- **Prevents:** the explorer reading fields or files the pipeline did not publish, or the two
  disagreeing on field order
- **Rule:** The explorer reads only `docs/data/`. A new field is added in `export_site.py`
  together with `fields` and `manifest.json` `schema`. `make site-check` must pass, so the
  committed projection is always a fresh export of the database.

### AD-3 — Trusted features require a verified snapshot `[ADOPTED]`

- **Binds:** Export, SQL, Taxonomy and any new feature that emits data
- **Prevents:** downloads or query results built from a partial, altered or stale file
- **Rule:** Downloads and SQL stay disabled until the data file's SHA-256 matches the
  manifest. A mismatch says so and offers a retry. Every export carries the filter,
  snapshot date and data-file digest.

### AD-4 — Labels are weak selection evidence `[ADOPTED]`

- **Binds:** all UI copy, README, exports, analysis text
- **Prevents:** presenting a keyword or label hit as a confirmed accessibility defect
- **Rule:** Copy never calls an issue a verified bug or a comparison issue a checked negative.
  The weak-label caveat stays visible on Overview, Browse and Export.

### AD-5 — The explorer is one static document with canonical paths `[EXTENDED: 404 page]`

- **Binds:** `docs/index.html`, `docs/canonical.js`, `vercel.json`, `warehouse/serve.py`,
  `tests/web/helpers.mjs`
- **Prevents:** a page that works on one host and not another, and duplicate addresses per screen
- **Rule:** Each screen has one path (`/`, `/workbench`, `/issue/:owner/:repo/:number`,
  `/export`, `/taxonomy`, `/sql`, `/help`). Filters and page live in the query string and
  carry between screens. Legacy hashes and paths redirect to the canonical path. The route
  list is mirrored in `vercel.json`, `warehouse/serve.py` and the test server. Any other path
  returns HTTP 404 with the static `docs/404.html` page. There is no catch-all rewrite, so a
  missing data file or asset stays a real 404.

### AD-6 — One primary action per screen, no narrating copy `[ADOPTED]`

- **Binds:** every screen in `docs/`
- **Prevents:** competing calls to action, inert controls and text that explains the interface
- **Rule:** The flow is Overview → Browse → Issue → Export. Each screen has at most one
  primary button. A recovery control, such as Retry, appears only after the failure it
  recovers from. A control that waits on a prerequisite, such as Cancel during a query or an
  export before a result, stays visible but disabled. Labels name domain things, and copy
  does not explain the interface. Help holds methods and offline detail.
  Known gap: the conditional "table scrolls sideways" hint, which `gate.test.mjs` pins.

### AD-7 — The existing design tokens are the only visual vocabulary `[ADOPTED]`

- **Binds:** `docs/ui.css`, `docs/explorer.css`, `docs/routes.css`, `DESIGN.md`
- **Prevents:** new colours, fonts or frameworks creeping in per fix
- **Rule:** Use the CSS custom properties and bundled DM Sans already defined. There are no
  new dependencies, CDNs or build steps. Targets are at least 44px. No page overflows at
  320, 390, 768 or 1440px. Table text wraps at spaces or hyphens, never inside a word. `[EXTENDED: wrapping rule]`

### AD-8 — The offline shell is regenerated, never hand-edited `[ADOPTED]`

- **Binds:** `docs/sw.js`, `docs/offline-manifest.json`, `scripts/build-pwa.cjs`
- **Prevents:** a service worker serving bytes that no longer match the deployed files
- **Rule:** After any change to a listed `docs/` file, run `node scripts/build-pwa.cjs` and
  `make site-check`, then commit both generated files with the change. A change to the
  inline JSON-LD also requires updating the CSP hash in `index.html`.

### AD-9 — Behaviour is proven in a real browser against the SQL oracle `[EXTENDED: use-case walk]`

- **Binds:** `tests/web/`, `tests/web/expected_count.py`
- **Prevents:** UI counts, filters or exports that drift from the warehouse
- **Rule:** Browser tests compare counts and exported IDs with `expected_count.py` against
  `data/warehouse.db`. They run axe in light and dark, and they run serially.
  `tests/web/use-case.test.mjs` walks the main task from first load to an exported file.
  A bug fix lands with a test that fails before it.

## Consistency conventions

| Concern | Convention |
| --- | --- |
| Issue identity | `owner/repo#number` in data and exports, `/issue/owner/repo/number` in the UI |
| Dates | ISO 8601 UTC from GitHub; the UI shows the date only |
| Samples | `a11y`, `comparison` and `excluded`, with fixed display names |
| Errors | One status line per screen (`role="status"`) states the failure and the next action |
| Commits | Conventional titles (`fix:`, `test:`, `docs:`, `chore:`), one concern each |

## Static deployment

Vercel serves `docs/` from `main` as static files with no install or build step. The build
command only checks that `index.html`, the data file and the Wasm engine exist. `vercel.json`
holds the rewrites, the Wasm MIME type and security headers. Every pull request gets a
preview, and a merge to `main` deploys production. A path that matches no rewrite and no file
gets `docs/404.html` with a 404 status. `tests/web/smoke_live.mjs` checks a deployed copy.
For offline caching, see [OFFLINE.md](OFFLINE.md). The optional server workspace and other
baseline paths are in [SYSTEM_REFERENCE.md](SYSTEM_REFERENCE.md). Private imports never
become rows in the published projection.

## Deferred

- **Hosted accounts, sync and private backlogs.** The code exists in `docs/` and
  `tools/http_server.py`, but it is unlinked from the public site. See `handbook/proposals/`.
- **A refreshed snapshot.** This needs a deliberate `make data` run and review of the changed counts.
- **Human-labelled ground truth.** This is the README's next step. Until then AD-4 holds.
- **A custom domain and analytics.** Neither is configured, and AD-3 forbids sending payloads.
