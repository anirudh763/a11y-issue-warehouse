# Issue Warehouse product requirements

Issue Warehouse lets a researcher inspect how a dated sample of public Android issue records was selected, compare closure patterns and download a documented subset. The public explorer serves a read-only projection of the snapshot. Researchers can reproduce the projection and analysis locally from the committed raw pages.

## Users and tasks

- A researcher opens the overview, checks the collection date and selection method, then browses and exports a filtered cohort.
- A maintainer follows a record to the original GitHub issue and inspects the basis for inclusion.
- A developer rebuilds the SQLite database, checks its quality and reproduces the analysis without fetching new issues.

## Evidence and boundaries

The [committed summary](../results/summary.md) reports a pooled median of 71.8 days to close among 1,061 closed records selected for accessibility and 24.0 days among 1,184 closed comparison records. The comparison describes the sampled closed records. Repository labels and keyword selection are weak labels. The classifier evaluates predictions against these labels, and the groups cannot establish causality or identify which records are verified bugs.

The proposed hosted explorer starts in a public guest workflow. It leaves private imports, accounts, server workspaces, cloud sync and encrypted backup unlinked. The published snapshot excludes issue bodies and identity fields. Every export retains its filter scope and the existing provenance and verification protections. See the [data card](../DATA.md) for redistribution and removal details.

## Acceptance

A fresh browser can browse, inspect and export a real record. Canonical paths survive refresh and historical hash links resolve to the corresponding public tool. Keyboard focus follows the workflow. The core task remains usable at the widths specified in the [phase plan](PHASES.md). A fresh clone can rebuild the same committed results and snapshot from saved inputs. CI checks the documented gates. The production URL is accepted only after a real browser completes search, export and SQL there.

## Relationship to CueReport

[CueReport’s data card](https://github.com/anirudh763/talkback-triage-pilot/blob/8c1dc75f5e71485af5216031d3508f4495add312/handbook/DATA.md) describes collecting its 75 study records directly from GitHub on November 9, 2026, and points to its own raw files. Joining repository and issue number finds all 75 in this warehouse’s [November 11 snapshot](../results/summary.md), but matching source issues do not establish that CueReport drew its study sample from the warehouse.
