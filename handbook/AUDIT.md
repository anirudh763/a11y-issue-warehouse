# Explorer audit, 2026-12-02

Baseline: `origin/main` at `5946e95`, served locally with `python3 -m warehouse.serve`, plus
<https://a11y-issue-warehouse.vercel.app/> for host behaviour. Playwright 1.63 Chromium and
axe-core 4.14. Rules cited as AD-n are from [the architecture spine](ARCHITECTURE.md).

## What already worked

- Every route at 390 and 1440px, light and dark, had 0 axe violations, no console errors and
  no page overflow.
- Find, filter, open, export and share completed. Counts and exported IDs matched the SQL oracle.
  For example, `q=TalkBack&state=open` gave 23 rows in both the UI and the CSV.
- Deep links, reload on an issue, Back/Forward and legacy hashes (`/#/explore?q=TalkBack`)
  all restored the view.
- Keyboard: the skip link works, the Menu dialog wraps focus, Escape returns focus to Menu,
  and no motion runs under reduced motion.

## Defects found

| # | Evidence | Rule |
| --- | --- | --- |
| D1 | The open filter panel reads "Counts update with your selections." | AD-6 |
| D2 | At 1440px app names break mid-word ("organicmap\|s", "thunderbird\|-android"). The "Days to close" and "Comments" labels are 4px apart. | AD-7 |
| D3 | Taxonomy row labels sit on a header-grey cell, and their counts are top-aligned against centred labels. The note mentions an unrelated "12-dimension violation taxonomy". | AD-7, AD-4 |
| D4 | SQL keeps "Retry verification" on screen after "Hash matches manifest". | AD-6 |
| D5 | `/no-such-page` returns Python's default error page locally and a plain-text "NOT_FOUND" on Vercel. Neither leads back to the app. | AD-5 |
| D6 | No single test walks first load to export. | AD-9 |

## User council

Four personas walked the real app on `origin/main`, using the scripted walks in the PR
evidence. Each said what got in the way. The list is ranked by severity when the problem occurs: a
dead end first and a cosmetic cost last. C6 affects every phone visit, but it costs one
scroll and blocks nothing. At 740px viewport height, the Overview button starts at 713px
(320px wide) and the first issue row at 826px (320) and 802px (390).

Order of work: the defect fixes were written right after the audit, before this spine and
council existed. Each was then checked against the spine and the council, and all of them
were kept because each maps to an item below and an AD.

**First-time visitor on a phone (320 and 390px).** "At 320px the only button on Overview
starts at 713px, so I scroll to find it. On Browse the first issue starts around 800px,
below the search, sort and a full-width Copy link button. The app names in the table don't
matter to me on a phone, because rows stack."

**Daily expert user (1440px).** "Deep links, reload, Back and Forward all keep my filters.
At desktop width the app column chops `organicmaps` into `organicmap / s`, so I misread it.
The headers run into each other. SQL shows Retry when nothing failed, and I wonder whether
it did."

**Keyboard or screen-reader user (1280px, reduced motion).** "Twenty-two Tabs reach the
first result, and the skip link cuts that. The result count is a polite live region. Each
row has two links, one to GitHub and one to the detail page, and both are named. A mistyped
URL gives me a page with no heading, no landmarks and no link back, and axe fails it
(`landmark-one-main`, `region`)."

**Maintainer or reviewer.** "Nothing proves the whole flow in one test. Locally, unknown
paths and missing data files both get Python's default error page. Vercel answers in plain
text: 'The page could not be found', 'NOT_FOUND'. Local and hosted behaviour differ, and no
test checks the deployed site."

### How users can use this conveniently (ranked)

1. **C1 · A wrong address should lead back.** Serve a real not-found page with a 404 status and a
   Browse link, the same locally and on Vercel. (D5, AD-5)
2. **C2 · Table text must read cleanly at desktop width.** No mid-word breaks and no touching
   headers. (D2, AD-7)
3. **C3 · Show only controls that can act now.** Hide Retry after a pass, and drop text that
   explains the UI. (D4, D1, AD-6)
4. **C4 · Line up the numbers that people compare.** Taxonomy counts should sit on their label's
   line. (D3, AD-7)
5. **C5 · Prove the whole task, locally and on the host.** Add an end-to-end walk plus a live smoke
   test of the deployment. (D6, AD-9)
6. **C6 · Get to results sooner on a phone.** The Overview button and the first issue sit below
   the fold at 320 and 390px. This is a layout decision, so it is left to the owner. See the
   open item below.

Items C1 to C5 are addressed in `fix/explorer-usable`. C6 is not changed. Moving the share
control or reordering Overview changes the DESIGN.md layout, so the owner decides.

## Council review of the finished branch

The same scripted walks ran again on the branch head, plus the edge-case and live smoke tests.

- **Keyboard user.** "`/no-such-page` has an H1 'Page not found', a main landmark, a home
  link and a Browse issues button. axe passes at 320px in dark mode with reduced motion. The
  second Tab reaches Browse, and Enter opens it. After the skip link, Tab reaches a result,
  and Enter focuses the record heading."
- **Maintainer.** "Unknown paths and missing data both return 404, and only page paths get
  the not-found page. `/data/issues.json` is still 200 JSON. The use-case walk and the edge
  tests fail on `origin/main` and pass here. The smoke test fails on production only at the
  not-found check."
- **Expert.** "App names stay whole at 1250, 1440 and 1920px. At 1250px they wrap after a
  hyphen. The headers no longer touch, and the table has no sideways scroll at 1000, 1250 or
  1440px. Odd queries (`%`, a broken escape, `<script>`) render as text and match the oracle."
- **Phone visitor.** "Still the same. The first issue starts at about 800px at 320 and 390px.
  That is C6, left to the owner."

## Second pass, `fix/explorer-findability`

The owner reopened C6 and added five findings from review. Each change has a failing-first
test. The same scripted walks ran on the branch head (served by `tests/web/vercel-mirror.mjs`).
Before and after captures are in `handbook/assets/explorer-findability/`.

| Item | Finding | Change | Serves |
| --- | --- | --- | --- |
| (a) | On phones, Sort and Copy link stacked, so the first issue started at 802px (390) and 826px (320). | Sort and Copy link share one row. The button reads "Copy link". The copy status gets its own line under them. First issue now starts at 730px (390) and 754px (320). | C6, AD-7 |
| (b) | Export said "1 issues ready to download" and "(1 issues)". Taxonomy said "1 issues". | Counts of one say "1 issue". | AD-6 |
| (c) | Three apps showed as "android" in the App column. | Where repository names clash, the column shows the owner (`nextcloud`, `home-assistant`, `duckduckgo`). The full name stays in the facet list and the tooltip. Browse height at 1440px is unchanged (1911px). | C2, AD-7 |
| (d) | The issue page's main button, "Export results", exported the whole list, not the issue. | "Open on GitHub" is the main action. The export button is secondary and reads "Export the list". | AD-6 |
| (e) | Open facet lists were 132px scroll boxes showing about 2.5 of 15 apps. | Below 1000px every option shows in full and the lists are not tab stops. The desktop band shows four apps in a named, scrollable region. With filters open at 1440px, the first issue ends at 807px, inside the 900px budget. | C6, C3, AD-7 |
| (f) | Keep filters beside results on wide screens. | Not done. `gate.test.mjs` and DESIGN.md pin the filters as a band above full-width results. At 1250px the content is about 954px wide, so a 280px filter column would leave the results under the 820px table width and rows would stack. Left to the owner. | — |

Not changed: the phone sort-header strip (93px). DESIGN.md pins "Sort headers become wrapping
buttons". Hiding it with `display:none` drops the column headers, and visually hiding it leaves
focusable buttons nobody can see.

- **Phone visitor.** "Sort and Copy link sit side by side, both 44px tall. The first issue
  starts at 730px at 390 and 754px at 320, with a 740px viewport. It is just under the fold
  at 320. Opening Filters shows all 15 apps with no box to scroll inside."
- **Expert.** "The App column tells the three Android repositories apart. Deep links,
  reload, Back and Forward, a 500-character query and malformed parameters behave as
  before."
- **Keyboard user.** "22 Tab presses still reach the first result. On a phone, an open
  filter list is no longer a tab stop that claims to scroll. On desktop, the App list is
  still a named region that scrolls with End. Reduced motion leaves no animated elements."
- **Maintainer.** "Each item has a test that failed on `origin/main`. The only changed test
  string is the Copy link name in the unused `tests/web/workbench-layout.cjs`. Item (f) is a
  layout decision for the owner."

### Review fixes (Fable, FIX FIRST on e84476e)

| Finding | Change | Serves |
| --- | --- | --- |
| At 1440px, typing in the label find box raised "ResizeObserver loop completed with undelivered notifications". Marking a list as scrollable added a border, which resized the list inside its own observer. The harness only listened for `pageerror` and console errors, so tests missed it. | `helpers.mjs` now also records window `error` events. The three lists always have a 1px border, and it is transparent until the list scrolls, so their size never changes. | AD-9, AD-7 |
| The phone sort-header strip cost 93px and 6 of 16 Tab stops, and the Sort menu already covers all six. | At 640px and below the strip is visually hidden and its buttons leave the Tab order. The column headers stay for screen readers. The first issue now starts at 661px at 320 and 637px at 390. DESIGN.md is updated. | C6, AD-6 |
| `#copy-status:empty{display:none}` removed the live region until it had text, so the first announcement could be lost. | While it is empty, the status is taken out of the layout (`position:absolute`) but stays rendered. | AD-7 |
| The 200px list cap was in px, so only 2 apps showed at 200% text, and the 5-option Inclusion basis list scrolled. | The caps are now in rem (15rem for App, 5.5rem for labels), which shows four apps at 100% and at 200% text. Inclusion basis has no cap. With filters open at 1440, the first issue ends at 833 to 847px (833 in Fable's run, 847 locally). | C6, AD-7 |

Item (f) stays declined, and Fable agrees, for the reasons given in the table above.

### Second review round (Fable, FIX FIRST on f333e73)

| Finding | Change | Serves |
| --- | --- | --- |
| The selector `:is(#facet-app,…) .facet-options` outranked `.facet-options[tabindex]`, so a scrolling list's border stayed transparent and nothing showed the list held 10 more apps. | The coloured-border rule has the same id scope. A test checks the computed colour in light and dark. | AD-7 |
| On phones, the visually hidden header buttons were still reachable as buttons by swipe navigation. | At 640px and below, the headers are plain text. `aria-sort` stays on the `th`, and the buttons return above 640px. | AD-6 |
| At 1440px, sorted by Comments, "Days to close" and "Comments ↓" touched. At 1250px, "Comments" overflowed its column even without the arrow. | Column widths are now App 12% and Comments 9%. In right-aligned headers, an arrow that does not fit drops under the label. A test checks for at least an 8px gap between header labels in every sort state at 1250, 1440 and 1920px. Browse at 1440px is 1915px, against a 2000px budget. | C2, AD-7 |

### Third review round (Fable, FIX FIRST on a17eb19)

| Finding | Change | Serves |
| --- | --- | --- |
| Narrowing App to 12% broke names inside words. At 1250px: `organicmap\|s`, `thunderbird\|-android`, `woocommer\|ce-android`. At 1440px: `woocommerce\|-android`. The guard only checked one filtered page at 1440px. | App is 13% (Issue 42%) from 1400px, and 16% (Issue 39%) from 1200 to 1399px. The guard now renders every one of the 15 apps at 1200, 1250, 1366, 1399, 1400, 1440 and 1920px. Browse at 1440px is 1931px, against a 2000px budget. | C2, AD-7 |

**Follow-up for the next PR:** if the viewport narrows from 700px to 600px while a header sort button has focus, the button is swapped for text and focus drops to `<body>`.

## Follow-up, `fix/explorer-table-widths`

Fable checked main at 8318cf9 and found three issues. Each fix has a test that fails on main.

| Finding | Change | Serves |
| --- | --- | --- |
| From 1116 to 1199px the rows are a table (the results are at least 820px), but App was 11%, so names broke mid-word (`AntennaP\|od`, `woocomm\|erce-android`). "Comparison" in Inclusion basis also broke. | Rows now stack below a 1200px window. A first attempt widened App and basis in that band instead, but it squeezed titles: Fable found 38% of titles over 4 lines at 1116px, up to 19 lines. Stacking also covers 952 to 999px, where there is no side menu and the table had the same breaks. The App-name guard, header-gap and cell-gap tests assert stacked rows below 1200px and a table from 1200px. A new test checks that rows are stacked, no title runs over 4 lines and nothing scrolls sideways at 960, 999, 1116, 1160 and 1199px. | C2, AD-7 |
| At 1200 to 1250px, "Closed" touched the Opened date, and "Days to close" and "Comments" were only 5px apart. | From 1200 to 1399px the widths are Issue 34%, App 16%, Opened 11%, State 10%, Days 8%, Comments 10% and basis 11%. The header-gap test covers 10 widths from 1116 to 1920px, and a new cell-gap test checks every row at the same widths. Widths from 1400px are unchanged, so Browse at 1440px is still 1931px. | C2, AD-7 |
| If the window narrowed from 700 to 600px while a header button had focus, focus dropped to `<body>`. | When a focused header button becomes text, focus moves to the Sort menu, which offers the same sort. | AD-6, AD-7 |

## Follow-up, `fix/explorer-stacked-density`

Fable reviewed main at 6bf1f40 and found two polish issues. Each fix has a test that fails on main.

| Finding | Change | Serves |
| --- | --- | --- |
| Stacked rows from 821 to 1199px were 134px tall, so only 3 fit on a 900px screen. | Inclusion basis joins the meta line. Row padding is 8px 12px and the gap is 2px 12px. Rows are now about 95px (122px where the meta line wraps, at 821px), and 4 to 5 fit. | C6, AD-7 |
| Title lines held up to 128 characters at 999px. | In the stacked layout titles are capped at 60ch, which is about 80 characters in this face. No title runs over 4 lines. | AD-7 |
