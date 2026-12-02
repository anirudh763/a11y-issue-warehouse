# Explorer usability fixes: design and plan

> **For agentic workers:** use superpowers:executing-plans. Steps use checkboxes.

**Goal:** A first-time reader can go from first load to an exported, checkable answer without
dead controls, broken table text, narrating copy or an empty error page.

**Architecture:** This governs [the spine](../ARCHITECTURE.md). Every change stays inside
`docs/`, the local server and the browser tests. The pipeline (AD-1) and the published
projection (AD-2) are unchanged.

**Tech stack:** vanilla JS and CSS, Python stdlib `http.server`, and Playwright 1.63 with
axe-core 4.14. No new dependencies.

## Design

**Why:** The owner wants the live explorer usable for its stated purpose, which is finding,
comparing and exporting weakly selected accessibility issue records. The audit (390 and
1440px, light and dark, keyboard) found the flow complete and axe clean. It also found six
defects a reader can see.

Every change maps to a defect from [the audit](../AUDIT.md), a ranked user-council item (C1–C6 there) and a spine rule.

| # | Defect, with evidence | Council | Spine rule |
| --- | --- | --- | --- |
| D1 | The filter panel says "Counts update with your selections." | C3 | AD-6 |
| D2 | At 1440px app names break mid-word ("organicmap/s", "thunderbird/-android"), and the "Days to close" and "Comments" headers sit 4px apart | C2 | AD-7 |
| D3 | In Taxonomy rows, the label cell is header-grey and the count is top-aligned against a centred label | C4 | AD-7 |
| D4 | SQL shows "Retry verification" after the hash already matched | C3 | AD-6, AD-3 |
| D5 | An unknown path gets an empty 404 locally and the host's bare 404 on Vercel, so no route back | C1 | AD-5 |
| D6 | No single test walks the use case end to end | C5 | AD-9 |

**Approaches considered for D5:**
1. A catch-all rewrite to `index.html`, so the app shows its own Not found screen.
   Rejected: missing data and asset files would return 200 HTML, which breaks AD-3's
   failure path and AD-5.
2. Generate `404.html` as a copy of `index.html`. Rejected: a second 500-line document has
   to stay in sync, and it would boot the whole app on an error.
3. **Chosen:** a small static `docs/404.html` built from the existing CSS, with a 404
   status. Vercel serves it automatically from the output directory, and `warehouse/serve.py`
   and the test server mirror it.

**Non-goals:** new features, palette or font changes, pipeline or data changes, edits to
`data/raw/` or `reproduction/`.
**Anti-goals:** loosening any existing assertion, hiding a failure state, and calling an
issue a verified bug.

## Global constraints

- Existing tokens only, with 44px targets and no overflow at 320, 390, 768 and 1440px (AD-7).
- After a `docs/` change, run `node scripts/build-pwa.cjs` and `make site-check`, then commit both generated files (AD-8).
- Browser suites run serially on 42xx ports or an ephemeral port, never 3003.

## Review focus

- Retry must still appear after a hash mismatch. `workbench.test.mjs` clicks it.
- A missing `/data/*.json` must stay a 404, not HTML 200. `tests/test_serve.py` checks this.
- The issue table must still fit without sideways scroll at 1000, 1250 and 1440px (`gate.test.mjs`).

## Tasks

### Task 1: Acceptance walk (D6)

**Files:**
- Create: `tests/web/use-case.test.mjs`
- Modify: `tests/web/helpers.mjs` (serve `docs/404.html` on a 404), `Makefile` `e2e`,
  `tests/web/package.json` `test`

- [x] The test walks Overview → Browse → search "TalkBack" → filter State: Open → copy the link → open the first issue → Export → CSV. At each screen it checks: no overflow, no narrating copy, no unnamed controls, no links without an href, one H1, zero axe violations and no console errors or 4xx responses. It also checks the counts and CSV IDs against `expected()` and `expectedIds()`. It runs at 1440 light, 390 light and 1440 dark.
- [x] A second case checks: taxonomy row backgrounds match and counts sit within 2px of the label line; `#sql-retry` is hidden after "Hash matches manifest"; `/no-such-page` returns 404 with an H1 "Page not found" and a link to `/workbench`.
- [x] Run it on unfixed code and confirm it fails. Commit.

### Task 2: D1, remove the narrating copy

- [x] Delete the `.facet-help` span from `docs/index.html` and its two rules from `docs/explorer.css`. Rerun Task 1 and confirm the narration assertion passes. Commit.

### Task 3: D2, make table text readable

- [x] `.c-app` gets `overflow-wrap:break-word`, which does not shrink the min-content width. Set the widths at ≥1200px in `docs/routes.css` to title 43%, repo 13%, created 10%, state 8%, days 7%, comments 8% and basis 11%. Header gaps must be ≥8px and there must be no mid-word breaks. Confirm `gate.test.mjs` still finds no sideways scroll. Commit.

### Task 4: D3, align taxonomy rows

- [x] `.taxonomy-grid tbody th` uses `background:none` and body text colour and size. Body cells use `vertical-align:middle`. Replace the "12-dimension" note with plain scope copy that keeps the AD-4 caveat. Commit.

### Task 5: D4, show Retry only when it can help

- [x] In `setTrust()` in `docs/sql-workbench.js`, set `$('sql-retry').hidden = verified`. Every manifest outcome passes through `setTrust`. Commit.

### Task 6: D5, add a not-found page

**Files:**
- Create: `docs/404.html`, `tests/test_serve.py`
- Modify: `warehouse/serve.py` (`ExplorerHandler.send_error`)

- [x] First write `test_unknown_path_gets_not_found_page_with_404`: `/no-such-page` → 404 with the page, `/workbench` → 200, and `/data/missing.json` → 404 with the page. Confirm it fails, then override `send_error` for GET 404s only. Commit.

### Task 7: Edge cases on the touched flows (C1, C5; AD-5, AD-9)

**Files:** Create `tests/web/edge-cases.test.mjs`; add it to `Makefile` `e2e` and `tests/web/package.json` `test`.

- [x] Search: an empty query shows every row of the sample. A 500-character `q` in the URL is capped at 200 characters and does not throw. A malformed percent escape, `<script>` and a stray `%` render as text and match the SQL oracle.
- [x] Unknown and old addresses: `/no-such-page`, `/issue/AntennaPod/AntennaPod/999999999`, `/export/extra` and `/#/explore?q=TalkBack`. The first and third return the 404 page. The second shows "Issue not found" with a Browse link. The fourth lands on `/workbench?q=TalkBack`.
- [x] Mid-flow history: filter, then open an issue, reload, go Back, go Forward and reload Export. Filters and counts survive every step.
- [x] Offline or a failing network: abort `data/issues.json`. Browse and Export say the data could not load and keep Download disabled. Throttle the data request by 1.5 s and check that the loading status shows, then that the result matches.
- [x] 320px dark mode with reduced motion, keyboard only: reach the first result with the skip link and Tab, then open it with Enter. The 404 page has 0 axe violations and fits at 320px.
- [x] The edge tests that cover D5 fail on `origin/main`.

### Task 8: Live smoke test of the deployment (C5; AD-5, AD-8)

**Files:** Create `tests/web/smoke_live.mjs`. It is not in the local gates and reads `WAREHOUSE_LIVE_URL`.

- [x] Each canonical route returns 200 with HTML on a cold load. Unknown paths and missing assets return 404, and unknown paths get the not-found page. `.wasm` is `application/wasm`, `.json` is JSON, and `nosniff` and `Referrer-Policy: no-referrer` are present. The main flow completes with no console errors.
- [x] Run it against production (the before state) and the PR preview, or a `vercel.json` mirror if the preview needs a login. Confirm that the `vercel.json` rewrites list exactly the AD-5 routes.

### Task 9: Offline files, changelog and gates

- [x] Run `node scripts/build-pwa.cjs` and `make site-check`, then commit `sw.js` and `offline-manifest.json`. Add a changelog entry.
- [x] Run the gates serially: `make test`, `python3 -m pytest -q reproduction/tests`, `make load && make check && make site-check`, `python3 -m pytest -q tests/http_server_regression.py` and `make e2e`.

## Left out

- Moving "Copy link to this view" out of the Browse toolbar on phones. It is a layout choice for the owner.
- The 2013 year button shows 0 accessibility issues but stays clickable. DESIGN keeps every year reachable.
- Source titles that end in "...". This is source data (AD-1).
