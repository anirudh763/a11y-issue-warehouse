# Four-role delivery plan

Each engineering phase starts at the current remote main. Run the gates serially. Each phase gets a GitHub issue and one branch. The PR links the issue, records test counts and uses a conventional squash title. Close issues when their changes merge. The explorer PR remains a draft for owner review. After any change under `docs/`, run `node scripts/build-pwa.cjs` and `make site-check` and include the updated offline files with the change.

## Phase 0 · audit and planning

Branch `docs/prd-arch-phases`. Record the baseline gates, research relationship, pipeline and navigation findings, and the acceptance checks below. The planning documents live in the handbook outside the static publish directory. Merge after current-head CI succeeds.

## Agent 1 · System Engineer

Branch `feat/sys-reproducible-results`.

- Pin root dependencies to their versions in the methods lock. Rebuild a fresh database and all deterministic results under CI. Compare the complete output tree and fail on an added, missing, or different file.
- Demonstrate equivalent schema, records and classification on fresh builds and after a repeated load. Preserve run history.
- Preserve the observed benchmark and isolate new timing output from deterministic results. Reuse the existing quality checks, snapshot digest and freshness check. Merge after local gates and CI succeed.

## Agent 2 · Back-end and Pipeline Engineer

Branch `feat/api-pipeline-fresh-shell`.

- Prove the documented install in a clean clone and virtual environment. Prove the existing load, check, analyze and site steps offline using committed inputs. Add `make all` if no target runs the whole sequence.
- Diagnose the no-credential and no-network extraction paths without changing committed raw pages. Return actionable errors. Back every fix with a failing-first regression.
- Use the Playwright browser or explicit overrides for standalone scripts and keep paths portable. Merge after local gates and CI succeed.

## Agent 3 · Front-end and UX Engineer

Branch `feat/ui-linear-explorer`.

- Canonical paths support Overview, Browse, Issue detail, Export, Taxonomy and SQL with one address per screen. Existing hashes go to the corresponding public path. Each destination has useful content in a fresh browser, each primary action moves the task forward, and Help owns the offline guidance. Remove hosted links to accounts, workspace storage, cloud sync, backups, private backlog, system status and other products. Preserve the underlying code and tests and list the hidden features in the PR.
- Show committed closure medians and denominators and the weak-label caveat on Overview. Use a single Browse action. Browse keeps search, collapses filters, pages results in groups of 25 and fits under 2,000 px at 1440 px. Export preserves filter context, has one download action, starts with preview collapsed and fits under 1,500 px.
- Exercise fresh addresses and legacy links, deep linking, keyboard order, focus, axe in light and dark and widths 320, 768 and 1440. Publish before/after captures at 390 and 1440 px, list updated assertions and provide the Vercel preview when available. Leave the draft unmerged.

## Agent 4 · DevOps and Docs Engineer

Branch `chore/ci-vercel-readme`.

- Start from merged main without pulling in the draft. Add `.vercelignore` and `vercel.json` for Git-connected Vercel static serving, route rewrites, Wasm MIME and response headers. Point canonical and share-card metadata to Vercel. Configure the proposed explorer paths to work after the owner merges that draft. Verify the production build and obtain a separate Git-connected preview for the explorer branch.
- Rewrite README and the interview brief with linked measured evidence. Move current reference material to the handbook and optional service proposals out of the front door. Fix moved links in files, including policy and workflow documentation.
- Verify live search, a download, real browser SQL and responsive widths. Set the GitHub homepage to the verified production URL. Merge after CI succeeds and verify production on the merged commit.

## Baseline audit

Baseline `f59c18c34a93a3d62f4609cec1ed3afa6fb6cf6d`, macOS arm64. The complete results and known gaps are recorded in [the baseline audit](BASELINE.md).
