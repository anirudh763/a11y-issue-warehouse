# a11y-issue-warehouse

Public accessibility issue records are scattered across repositories and use inconsistent labels. Issue Warehouse lets researchers search a dated snapshot, inspect its selection evidence, and export an identified subset. Its labels remain weak selection metadata, so these counts do not establish verified defects or severity.

## Direct local application routes

The local serving process exposes these routes at `http://127.0.0.1:3005`:

| Route | Working capability |
| --- | --- |
| `/` | Existing dataset search, facets, sorting and source issue details |
| `/taxonomy` | Actual inclusion-basis and original GitHub-label counts for the selected subset |
| `/export` | Filtered CSV/JSON manifest with original source links, labels, selection basis and snapshot SHA-256 |
| `/system` | Actual `/healthz`, `/readyz`, `/api/system`, and `/metrics` responses |

Navigation retains URL filters, for example `/taxonomy?category=talkback` and `/export?app=mozilla-mobile%2Ffenix`. The existing Pages landing, hash routes, bounded DuckDB SQL, seeded splits and SQL exports remain available. Taxonomy is limited to the snapshot's documented inclusion bases and repository labels; it has no verified WCAG violation/severity classification. A failed snapshot/manifest verification blocks trusted catalogue exports and taxonomy counts; SQL provides the existing recheck action.

On `/`, choose **Focus keyword candidates** and **Run Interactive Demo**. This runs the existing search against the public snapshot: 34 title matches in the accessibility sample. The **No matching records** scenario runs a deliberately absent keyword and returns zero; **Reset view** restores all 1,187 accessibility candidates. The sample preview is computed from the same snapshot. The workflow guide opens on demand and can be dismissed. These are local views of public records, with no seeding, login or external provider request.

The quick chips use the five actual inclusion bases. Search highlighting treats titles as text. Category selections are OR within that facet and AND with other facets, matching the existing explorer. Taxonomy bars and their table share the exact filtered issue set. The existing year strip is a filter facet: its choices count all other active filters, before applying the year choice. No severity, WCAG mapping or 12-dimension violation classification is fabricated.

**Download CSV** and **Download JSON** on Dataset or Export include every filtered record, beyond the 100 visible results (or 200-row manifest preview). CSV retains spreadsheet formula protection. JSON uses the existing explicit public-field projection with selection evidence and snapshot provenance; bodies and author details are excluded. Empty selections disable downloads. Unknown URL filter/sample/scenario values produce a recovery notice; missing snapshots provide a retry. Failed snapshot verification blocks scenarios and trusted downloads until the SQL recheck succeeds. Legacy hash research screens retain their compact layout, SQL, splits, JSONL and Parquet capabilities.

Run the product-flow regression with `cd tests/web && npm run test:repair`. Set `WAREHOUSE_BASE_URL=http://127.0.0.1:3005` to target the running production service and `EVIDENCE_DIR=/absolute/evidence/path` to save screenshots and its JSON report. Without a base URL, it serves the source locally. It checks CSV via Python's independent CSV parser and record IDs via SQLite, both scenarios, full-selection exports, empty/error recovery, copied links, three tabs, routes/history/keyboard and 24 axe scans across light/dark at 320/768/1440. The production mode also verifies the current offline build and offline filtered export. Automated checks are not a human screen-reader study.

Repair domain verification on 2026-11-16: `make test` **105 passed, 0 skipped** with the isolated policy-test environment; `python -m pytest -q reproduction/tests` **39 passed**; `make load check site-check` completed, with zero changed issue rows and the pre-existing 180 keyword-hit finding documented below. Raw data, research reproduction, model/export contracts and source rights remain unchanged. Frontend verification: `npm test` passed **99 browser tests + 17 launch/unit tests**, with **38 sync checks**; the focused repair driver passed both scenarios, independent CSV/JSON readbacks and **24 axe scans**. The PWA regression passed actual offline reload/export, update, cache eviction, and failed-update recovery; native installation/share tests are explicitly component-only where mocked.

Frontend verification used `make e2e` and `node tests/web/direct-routes.test.mjs` with a `CHROME_PATH` override. Set `WAREHOUSE_BASE_URL=http://127.0.0.1:3005` for the direct suite against the running service. Python verification used Python 3.11 with the requirements at the time: `make test PY=.venv/bin/python` and `.venv/bin/python -m pytest -q reproduction/tests`. See the [runtime verification summary](docs/verification/runtime.md) for focused server checks and portable setup; local run artifacts are not published. DM Sans is bundled locally with its OFL licence; existing Atkinson assets are preserved.


[CI](https://github.com/anirudh763/a11y-issue-warehouse/actions)

**What it is:** a reproducible dataset pipeline with a static explorer. It collects
accessibility-related GitHub issues from 15 open-source Android apps into a tested SQLite
warehouse, answers a few questions about them with SQL, and publishes a browsable copy.
The "accessibility" labels are **weak labels** (picked by repository labels and keywords,
not checked by hand). The data is one snapshot, collected from the GitHub search API on
11 Nov 2026 (newest issue opened 9 Nov 2026); it is not kept up to date.

Try it locally in one command (Python 3 and `make`, no network):

```
make serve       # builds data/warehouse.db and the explorer data, then serves http://localhost:8000/
```

**Status:** public beta (0.1.0), maintained by one student, best effort. Security reports:
see [SECURITY.md](SECURITY.md) (GitHub private report or a detail-free issue; no email). Contributing:
[CONTRIBUTING.md](CONTRIBUTING.md). Changes: [CHANGELOG.md](CHANGELOG.md).

It exists because my earlier accessibility work was done by hand (a lab
study of Play Store reviews, and `talkback-triage-pilot`, which hand-studied 75 reports
from two apps); this project is the data side of the same question at a larger size:
extract, load, check, analyse, with every step re-runnable offline from saved pages.

```
GitHub search API --extract.py--> data/raw/*.json.gz --load.py--> data/warehouse.db
                                                                   |-- checks.sql   (19 checks)
                                                                   |-- analysis/*.sql -> results/*.csv
                                                                   |-- classify.py   -> results/classifier_*.csv
                                                                   `-- export_site.py -> docs/ (explorer)
```

## Explorer

**Browse the issues:** https://anirudh763.github.io/a11y-issue-warehouse/ (GitHub Pages,
served from `docs/` on `main`)

![Explore screen: facets with live counts above full-width issue rows, an issues-per-year strip above them, the 1,187-issue accessibility-issue sample](docs/screenshots/explorer.png)

A static page intended for accessibility researchers and Android maintainers; it has not
been tried with either group (see below). It has three screens (hash routes, so links work
on GitHub Pages):

- **Explore** (`#/explore`, the default) opens on the accessibility-issue sample (1,187
  issues from 15 apps), newest first. Each row shows the issue number, app, title, state,
  opened date, days to close, comments, why it was included (inclusion basis: label or
  search words) and a GitHub link; rows stack when the column is narrow. Facets with live counts
  filter by sample, app, inclusion basis, state and GitHub label; a strip of issues opened per
  year (one button per year, with a table alternative; year granularity only) filters by
  year. Search titles or
  `#number`. Filters are kept in the address, for example
  `?app=signalapp/Signal-Android&state=open#/explore`. Choosing a title opens a panel with
  its labels, dates, which queries returned it and which search words it contains.
- **Sample manifest** (`#/manifest`) takes the current Explore filters and downloads the set
  as CSV or JSON, built in the browser: issue ids, GitHub source URLs, inclusion basis, the
  filter definition and query, the snapshot date, the SHA-256 of `data/issues.json` and the
  weak-label caveat. Spreadsheet formulas at the start of a title are neutralised in the CSV.
- **Methods** (`#/methods`) explains how the samples are built, what the data can and cannot
  show, the keyword-leakage result (chart plus table) and the pipeline checks.

The page is light by default, including when the system prefers dark; a "Dark theme" button
switches it and is remembered in the browser. Links to the old single page (`#about`,
`#leakage`, `?app=...`) still open the right screen.

![Sample manifest for AntennaPod: filter definition, provenance with the data file's SHA-256, the weak-label caveat and the download buttons](docs/screenshots/manifest.png)

The "accessibility" class is an accessibility-issue sample, not a set of bugs: weak labels
selected by labels and keywords, not hand-verified and not human ground truth. It includes
feature requests (for example AntennaPod#8145 carries both "Area: Accessibility" and
"Type: Feature request"); 504 of the 1,187 accessibility-sample issues carry a
feature-request or enhancement label. Some entries (release notes, test failures that
mention a11y) are only loosely about accessibility. The page says so above the table and
again in a one-line note next to the results. No users were interviewed;
the explorer has not been validated with researchers or maintainers.

The page shows titles, labels, dates and links only: no author names, avatars or issue
bodies. The saved raw pages no longer store logins, avatars or profile URLs (dropped as
unused on 2026-11-13), and real contact email addresses in titles and bodies are replaced
with "[email redacted]" (11 addresses in 8 issues; placeholder, role, no-reply, non-free-mail code and
add-on-ID strings are kept; rules and counts in `DATA.md`). Anything still shaped like an
email address in a title or label is replaced with "[email removed]" in the export. Other
issue text is kept as written; the git history still holds the earlier pages. This repository
does not grant a license to third-party issue text. Authors retain rights in their
contributions; the repository's MIT code license does not grant those rights, and this
project makes no CC-BY claim. Every displayed record links to its source issue. To request a
removal, open a public repository issue without including private data, personal information,
email addresses or credentials. Details: `DATA.md`.

Its data, `docs/data/issues.json` (426 KB, 127 KB gzipped), is written from the warehouse
by `make site`; CI rebuilds the warehouse and fails if the file is not a fresh export.

```
make serve                       # make load && make site, then serve docs/ on http://localhost:8000/
make serve PORT=8080             # another port
make site-check                  # fails if docs/data/issues.json is stale

# browser test (Playwright, axe-core); one-time setup first:
cd tests/web && npm ci && npx playwright install chromium && cd ../..
make e2e
```

### How to cite

> Boosa, A. Y. (2026). *a11y-issue-warehouse: accessibility-related GitHub issues from 15
> open-source Android apps* (version 0.1.0; data collected 2026-11-11) [Software and
> dataset]. https://github.com/anirudh763/a11y-issue-warehouse

Please cite the version and the collection date: issue states and labels change on GitHub
after the snapshot. Issue text belongs to its authors (see `DATA.md`).

### Known label noise

The labels are not human ground truth. Known kinds of noise, all visible in the explorer:

- **Release notes** in the accessibility sample, because the release issue's text contains a
  search word (for example TeamNewPipe/NewPipe#13993 "Release 0.29.2 (please test!)", which
  mentions a11y).
- **Feature requests**, not bugs: 504 of the 1,187 accessibility-sample issues carry a
  feature-request or enhancement label.
- **Test failures and logs** that mention a11y or `AccessibilityService` only in passing.
- **Unrelated keyword hits**: 180 issues matched "screen" and "reader" separately (mostly
  the Reader feature in WordPress and WooCommerce); they are excluded by the `issue_class`
  view, not by hand (see the data-quality finding below).
- **Comparison issues are not checked negatives**; a few mention a search word inside a
  longer token.

To report a wrong label, use the "Wrong label or removal request" issue template. Labels are
not hand-corrected in the data, so every number stays reproducible from `data/raw/`.

### Free public research tools

Browse, SQL, deterministic splits, provenance and CSV/JSONL/Parquet exports are available without signup or payment. Query text is recovered within the same browser tab after reload, up to 4,096 UTF-8 bytes; restored queries never run automatically. The dated snapshot and weak-label limitations remain visible. Full third-party reuse and ownership details are in Methods.

## Quick start

Use Python 3.12 or 3.13 and `make`. After installing dependencies, analysis uses the committed raw pages offline.

```
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
make all       # offline: load the committed pages, check, analyze and export
make serve     # build everything the explorer needs and serve it on http://localhost:8000/
make test      # unit tests, no network
make load      # data/raw/ -> data/warehouse.db
make check     # data-quality checks
make analyze   # analysis SQL and classifier -> results/
make benchmark # optional: measure index timing on this machine
make data      # optional refresh: needs network and authenticated gh or GITHUB_TOKEN
```

## Results

Every number below was produced in a shared cloud container on 2026-11-11 by the command
shown above it. Timings vary from machine to machine; counts do not, as long as
`data/raw/` is unchanged.

### Collection: `make data`

484 queries, 496 response pages, 3.7 MB gzipped at collection (`du -sh data/raw`; 3.4 MB
after the unused people objects were dropped on 2026-11-13). The run took about
21 minutes at one request every 2.1 seconds. Queries per repository are in `DATA.md` and
`data/queries_run.json`.

No query in the real run had more than 1,000 results (the largest was 549), so date
splitting was not needed for this data. To see it work on a real query I ran `search_all`
once on `repo:AntennaPod/AntennaPod is:issue` (a one-off script, not in the repository):
61 requests, 8 date ranges, 4,934 issues returned, 4,934 distinct, equal to the
`total_count` GitHub reported.

### Load: `make load` (run twice)

```
first run:   pages_read 496   raw_items 3312   raw_distinct_issues 2643   rows_changed 12990   issues_total 2643
second run:  rows_changed 0
```

The first load took 1.5 s (`time make load`). 2,643 issues, 530 labels and 6,490
issue-label links; 2,392 issues are closed and 251 open; created between 2013-10-07 and
2026-11-09.

Incremental path, run once against copies of the data: `python3 -m warehouse.extract --since 2026-10-01`
ran 28 queries and returned 31 items; `python3 -m warehouse.load --incremental` skipped
all 3,343 items as not newer than the watermark and changed 0 rows, as expected a few
minutes after a full collection. The case where rows do change is covered by tests only.

### Checks: `make check`

```
19 checks run, 18 passed, 1 failed with a documented finding, 0 failed
```

**Data-quality finding.** The check `keyword_source_has_keyword_in_text` fails for 180
issues. They were returned by the keyword search
(`talkback OR "screen reader" OR accessibility OR a11y in:title,body`) but contain none of
those words. All 180 contain "screen" and "reader" as separate words, so GitHub did not
treat the quoted phrase as a phrase in this query; 109 are from WordPress-Android and 56
from woocommerce-android, which both have a feature called "Reader". The check is kept
as written and still reports the count on every run. The handling is explicit: the
`issue_class` view counts a keyword hit as an accessibility issue only if a search word is
really in its title or body. 166 of the 180 are therefore in no analysis; the other 14
were also drawn by the comparison sample and count as ordinary comparison issues. Without
this check about 13% of the "accessibility" class (180 of 1,367) would have been issues
about a blog reader.

### Analysis: `make analyze` (first step, `python3 analysis/run_analysis.py`)

2,477 classified issues: 1,187 accessibility (697 carry the repository's accessibility
label, 1,068 are confirmed keyword hits, 578 are both) and 1,290 comparison issues.
Full tables are in `results/`; `results/summary.md` has the per-repository counts.

| Question | Accessibility | Other | Source |
|---|---|---|---|
| Median days to close (closed issues, pooled) | 71.8 (n = 1,061) | 24.0 (n = 1,184) | `results/02_days_to_close.csv` |
| 90th-percentile days to close (pooled) | 598.3 | 476.5 | same |
| Still open one year after opening (pooled) | 32.0% (351 of 1,098) | 23.0% (277 of 1,206) | `results/03_open_after_one_year.csv` |

Per repository, the accessibility median is longer in 13 of 15 repositories and the
one-year-open share is higher in 12 of 15. The pooled rows are dominated by
mozilla-mobile/fenix (583 of the 1,187 accessibility-sample issues), so read the per-repository
rows rather than the pooled ones. Issues opened per year with running totals are in
`results/01_opened_per_year.csv`. The label seen most often with the accessibility label
is a bug or defect label in 5 of the 13 repositories that have such a label
(`results/04_label_cooccurrence.csv`, also in `results/summary.md`).

### Index: `make benchmark`

The query is `analysis/05_comparison_date_match.sql`: for each accessibility issue, count
the comparison issues from the same repository created within 45 days of it. Median of 21
runs on a copy of the database, 2,643 rows in `issues`, SQLite 3.53.1.
The [recorded benchmark](handbook/benchmarks/index_benchmark.md) is kept in the handbook.
New measurements go to `artifacts/local-benchmarks/index_benchmark.md`.

Without `idx_issues_repo_created`: **3207.8 ms**

```
SEARCH o USING INDEX sqlite_autoindex_issues_1 (repo_id=?)
```

With `CREATE INDEX idx_issues_repo_created ON issues (repo_id, created_at)`: **61.3 ms** (52.3x faster)

```
SEARCH o USING COVERING INDEX idx_issues_repo_created (repo_id=? AND created_at>? AND created_at<?)
```

Before, SQLite could only use the `UNIQUE (repo_id, number)` index to narrow to the
repository and then read every issue row of that repository for each accessibility
issue. After, the date range is part of the index seek and the index covers the query.
The plan lines shown are the ones for the inner lookup; `bench_index.py` prints them.

### Classifier: `python3 analysis/classify.py` (second step of `make analyze`)

Task: predict accessibility issue or not from title and body. TF-IDF (1- and 2-grams) and
logistic regression, seed 0, leave-one-repository-out: each repository is scored by a model
trained on the other 14. Labels are never in the text. "Masked" removes `accessib*`,
`a11y`, `talkback`/`talk back` and `screen reader(s)` from the text before training and
scoring. 2,477 issues, 1,187 positive. F1 interval: 2,000 bootstrap resamples of issues, seed 0.

| System | Precision | Recall | F1 | F1 95% interval | Recall on the 114 positives with no search word |
|---|---|---|---|---|---|
| Keyword rule, raw text | 0.997 | 0.904 | 0.948 | 0.939 to 0.957 | 0.000 |
| Keyword rule, masked text | 0.000 | 0.000 | 0.000 | 0.000 to 0.000 | 0.000 |
| TF-IDF + logistic regression, raw text | 0.894 | 0.809 | 0.849 | 0.833 to 0.866 | 0.500 |
| TF-IDF + logistic regression, masked text | 0.783 | 0.731 | 0.756 | 0.736 to 0.776 | 0.711 |

Per held-out repository (`results/classifier_per_repo.csv`) the masked model's F1 ranges
from 0.400 (nextcloud/android, 76 issues) to 0.914 (thunderbird/thunderbird-android, 69 issues).

What this shows and does not show:

- The keyword rule's 0.948 is not an achievement. 1,068 of the 1,187 positives are
  positive *because* they contain one of those words, so the rule is being scored against
  its own definition. Its recall is below 1 only because of the label-only positives.
- The trained model does worse than the keyword rule on raw text. For this definition of
  the class, a model is not needed to reproduce it.
- The masked row is the informative one: with the defining words removed, a model trained
  on other repositories still reaches F1 0.756 on an unseen repository, so accessibility
  reports differ from other reports in more than those four words. It also finds 71.1% of
  the 114 issues that maintainers labelled as accessibility but that contain no search
  word, which a keyword search cannot find at all.
- It does not show that the model detects accessibility problems in general. The
  positives are whatever a label or four English words selected, the negatives are a
  date-matched sample that was not hand-checked, and nobody verified the labels.
- The interval treats issues as independent. Issues from one repository are not, and one
  repository supplies 1,149 of the 2,477 classified issues (46.4%), so the interval is narrower than it should be.

### Tests: `make test` and `make e2e`

```
make test   ->  79 passed
make e2e    ->  76 passed (+1 screenshot test that runs only with SCREENSHOTS=1)
```

`make test` counted 79 when this section was first written; it is 103 now (`python3 -m pytest -q tests`).

`tests/test_export_site.py` checks that the explorer export has the same number of issues
per app and per sample as the database (2,643 total; 1,187 / 1,290 / 166), that the
committed `docs/data/issues.json` equals a fresh export of `data/raw/`, and that no body,
login, avatar URL or email address reaches it. `tests/web/explorer.test.mjs` opens the page
in Chromium and checks:

- for 8 filters set through the address (including a `#number` search), the count on screen
  equals a count from separate SQL (`tests/web/expected_count.py`);
- keyboard-only use of the search box, a filter, its chip and the issue panel;
- 375 px and 320 px widths and 200% zoom without page-level sideways scrolling; at 375 px
  every cell of a row is on screen (stacked rows, no sideways scrolling of the table either);
- filter checkboxes and radios are at least 24 x 24 CSS px, at 1280 px and 375 px;
- the weak-label note sits under the candidate summary, above the table, and links to Methods;
- with JavaScript disabled, a message says so and links to the data file; the favicon is a
  local SVG;
- a clear message, not a blank page, when the data file is missing, not JSON, in the wrong
  format, or the network fails; and a "no issues match" state with a working Clear button;
- markup in titles and in the address stays text.

`tests/web/gate.test.mjs` checks the screens: no page-level sideways scroll on any screen at
320, 768 and 1440 px (wide tables scroll in their own labelled region); the Menu sheet opens,
keeps focus inside, closes with Escape and returns focus; a route change moves focus to the
H1 and updates the title and `aria-current`; Back/Forward and deep links restore the screen
and its filters; old links and unknown routes; light by default under an OS dark preference
and dark only by choice (also when storage is blocked); the CSP is unchanged; the year strip's
counts equal SQL, it works from the keyboard and its table has the same numbers; in-app
Back/Forward revert and reapply a filter; every control on Explore and Sample manifest is at
least 44 x 44 px at 320 and 1440 px; and the issues table does not scroll sideways at 1000,
1250 or 1440 px (rows stack instead).
`tests/web/manifest.test.mjs` downloads the manifest for 5 filter sets and checks that its ids
equal the ids SQL selects (`expected_count.py --ids`), that the label basis matches the
warehouse's `issue_sources`, that the hash equals the SHA-256 of the served file, and that an
empty set or a failed data load disables the downloads.

Accessibility: the explorer passes automated axe-core checks (WCAG 2.0, 2.1 and 2.2 A and AA
rules plus best practices) with 0 violations on every screen (Explore, Sample manifest,
Methods, Not found) in light and dark themes at 1280 and 320 px, with the Menu sheet and the
issue panel open, at 375 px (filters open) and 200% zoom, and on the error page. It has no
single-key shortcuts. Manual screen-reader check not run.

### Applying the method of Aljedaani et al. (2022)

[`reproduction/`](reproduction/README.md) applies the W4A 2022 pipeline (description text,
preprocessing, feature hashing, four of its five classifiers, 10-fold CV) to this dataset.
It is not a reproduction of the paper's results: data, weak labels and class ratio differ.
On 2,452 issue bodies, 10-fold F1 is 0.736 to 0.865, below a rule that only checks for the
search words (0.907). With those words masked and each app held out, F1 is 0.555 to 0.659;
a shuffled-label control stays at AUC 0.478 to 0.523. Run with
`python3 reproduction/src/run_all.py`; tests with `python3 -m pytest -q reproduction/tests`.

### Security

Scanned with bandit, pip-audit, npm audit and semgrep (the semgrep registry was not
reachable from the build machine, so semgrep ran with a small local rule set for HTML
sinks, SQL built from strings, `shell=True` and workflow script injection); no
high-severity findings in the code. Changes made: the explorer writes all issue text with
`textContent` and sets a Content-Security-Policy without inline scripts; the CI workflow
has read-only token permissions, pins actions to commit SHAs and does not keep checkout
credentials; `hashlib.sha1` in `extract.py`, used only to name raw files, is marked
`usedforsecurity=False`, with a test that file names did not change.

## Design decisions

1. **Save raw pages, then load from disk.** Rejected: writing API responses straight into
   SQLite. With the pages saved, the load, the checks and CI run offline, the loader can
   be changed without spending rate limit again, and the 180-issue finding above could be
   investigated after the fact against exactly what GitHub returned.
2. **Upsert only when `updated_at` is newer.** Rejected: `INSERT OR REPLACE`. The same
   issue arrives in several pages (label query, keyword query, comparison sample). With
   REPLACE every reload rewrites every row and the last page read wins. With the guard,
   the newest copy wins in any page order and a reload changes zero rows, which makes
   `rows_changed` in `load_runs` a real signal.
3. **Class membership is derived in a view, not stored in a column.** Rejected: an
   `is_a11y` column written by the loader. The `issue_sources` table records only which
   query returned an issue. When the keyword results turned out to include unrelated
   issues, the fix was one view definition and no reload.
4. **Checks are plain SQL that return a count of bad rows.** Rejected: a data-quality
   framework. Nineteen SELECT statements and a 42-line runner are readable in a few
   minutes, and each one has a test that breaks a database and sees the check fire.
5. **Comparison issues are sampled per calendar month.** Rejected: one random-looking
   sample per repository. Time-to-close depends heavily on when an issue was filed
   (projects speed up, slow down, get archived), so each accessibility issue should have
   comparison issues from about the same time. `results/05_comparison_date_match.csv`
   measures this: 1,177 of 1,187 accessibility issues have a comparison issue within 45 days.
6. **Percentiles by nearest rank with window functions.** Rejected: SQLite's `median()`
   and `percentile()` functions, which are missing from the SQLite builds shipped with
   many Python installations. `ROW_NUMBER()` and integer arithmetic run everywhere.

## Limitations

- **The search index is not the issue tracker.** Only the search endpoint was reachable.
  It matches whole words, so "accessible" or "screen-reader" alone does not match, and it
  returned unrelated issues for the phrase (see the finding above). The counts are
  "issues this search found", not "all accessibility issues".
- **Label names were found by looking at the labels on keyword hits.** A repository whose
  accessibility label never appears on a keyword hit would be listed as having no label.
  duckduckgo/Android and home-assistant/android have none by this method.
- **One repository dominates.** mozilla-mobile/fenix contributes 583 of the 1,187 accessibility-sample issues (49.1%), 1,149 of the 2,477 classified issues (46.4%) and 1,159 of the 2,643 loaded issues (43.9%).
  It is archived (all of its issues are closed), which affects every pooled number.
- **Label-only positives.** 114 of the 1,187 accessibility-sample issues are labelled accessibility but have no search word in title or body;
  119 are labelled accessibility but are not a confirmed keyword hit (no search word, or the
  keyword query did not return them). A keyword search cannot find the 114. Numbers in this and the previous item come from
  `python3 analysis/label_shares.py`; `tests/test_label_shares.py` checks them.
- **The comparison sample is the oldest issues of each month**, not a random draw, and
  its size was set from the keyword results before the 180 unrelated hits were removed,
  so WordPress-Android and woocommerce-android have more comparison issues than
  accessibility issues (212 vs 129 and 122 vs 70).
- **Comparison issues are not verified negatives.** A few contain a search word inside a
  longer token (for example `AccessibilityService` in a stack trace); that is why the
  keyword rule's precision is 0.997 and not 1.
- **Days-to-close covers closed issues only**, and "closed" includes not-planned,
  duplicate and stale-bot closures. A short median can mean fast fixes or fast dismissal.
- **Issue state is a snapshot from 2026-11-11.** Reopen history is not available from
  the search endpoint.
- **The incremental path refreshes accessibility issues only**, and the watermark skip is
  only safe for pages fetched with `--since`. A full `make data && make load` is the
  fallback. The urllib transport was tried with one manual request, not a full run; the
  full run used `gh`.
- **Nothing was hand-labelled.** This project does not repeat the manual coding done in
  `talkback-triage-pilot`; it only prepares data on which that could be done.

## Repository layout

```
config.json            repositories, labels and the keyword query
warehouse/extract.py   transports, rate-limit retry, pagination, date splitting, raw pages
warehouse/load.py      idempotent upserts, incremental watermark, load_runs
warehouse/schema.sql   tables, index, issue_class view
warehouse/checks.sql   19 checks; warehouse/checks.py runs them
analysis/              five SQL analyses, run_analysis.py, bench_index.py, classify.py, label_shares.py
tests/                 79 tests: 13 recorded pages, hand-built databases, data/raw, minimisation, version, make serve
data/raw/              496 saved response pages; data/queries_run.json lists the queries
results/               reproducible CSV output and summary.md
warehouse/export_site.py  warehouse -> docs/data/issues.json for the explorer
docs/                  the explorer (static HTML, CSS, JS) served by GitHub Pages; docs/model.js builds the manifest
tests/web/             Playwright and axe-core browser tests of the explorer (explore, screens gate, manifest)
DESIGN.md              tokens, frame, routes and the faceted-catalogue pattern of the explorer
AGENTS.md              notes for coding agents (scope, test gates); CLAUDE.md points to it
```

`warehouse/` is 700 lines including SQL and the explorer export (`wc -l warehouse/*.py warehouse/*.sql`).

## How this was built

Built with AI assistance (Claude). Every number above comes from the commands shown.

Issue text belongs to its GitHub authors; see `DATA.md`. Code is MIT licensed. The
explorer uses the Atkinson Hyperlegible font (Braille Institute of America), licensed
under the SIL Open Font License 1.1; the licence text is in
`docs/atkinson-hyperlegible-OFL-1.1.txt`.

## Flagship local build

The current working branch adds bounded local imports, an editable guest front door, optional browser-local profiles, encrypted saved-work backup/restore, and an unconfigured Supabase reference connector. All implemented features remain free. This branch has not automatically deployed a cloud service. Local password verification is not cloud authorization, and app namespaces do not provide same-origin isolation.

See [ENCRYPTED_BACKUP.md](ENCRYPTED_BACKUP.md), [CLOUD_SYNC.md](CLOUD_SYNC.md), and [ARCHITECTURE.md](ARCHITECTURE.md) for limits and configuration. Native store distribution, physical-device installation and live hosted cloud sync are separate unverified steps.

Additional reproducible browser checks (after building the canonical source):

```sh
node tests/web/flagship-ui.cjs
node tests/web/backup-browser.cjs
node tests/web/ecosystem.e2e.cjs
node tests/web/pwa-launch.cjs
```

These tests use installed Chrome on macOS or Playwright’s installed browser elsewhere; `CHROME_PATH` overrides the executable. Receiver fixtures exercise owned local protocols, not a deployed cloud service. Print checks verify the app's print document and Chromium PDF generation; they do not automate an operating-system print dialog.

Local verification: [2026-11-15 checks and limits](docs/verification/release-2026-11-15.md).

Server deployments also provide four persistent workspace pages: Overview, Workbench, Reports, and Settings. Parsing and SQL run locally. Explicit **Save current run** uploads selected query/filter/split metadata and original private backlog bytes to the current owned server workspace; reconnecting never uploads drafts. Browser profiles and encrypted files remain separate and are retained on logout. See [SQL workbench and recovery](docs/SQL_WORKBENCH.md#server-workspaces-and-recovery) for limits, provenance, and explicit migration.

Standalone optional-server launch, security boundaries, quotas and recovery: [Server workspaces](SERVER_WORKSPACES.md).
