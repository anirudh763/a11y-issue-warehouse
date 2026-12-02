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
evidence. Each said what got in the way. The list is ranked by how often the problem blocks
the main task.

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

Items 1 to 5 are planned for `fix/explorer-usable`. Item 6 is not changed. Moving the share
control or reordering Overview changes the DESIGN.md layout, so the owner decides.
