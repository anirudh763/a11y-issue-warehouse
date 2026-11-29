# Issue Warehouse

[![CI](https://github.com/anirudh763/a11y-issue-warehouse/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/anirudh763/a11y-issue-warehouse/actions/workflows/ci.yml)

Issue Warehouse lets you search, compare, and export a reproducible snapshot of public GitHub issues from open-source Android apps.

[Open the explorer](https://a11y-issue-warehouse.vercel.app/), or run `make serve` from a local checkout and open [the local explorer](http://localhost:8000/).

![Workbench with title search, collapsed filters, and issue rows showing their inclusion basis](handbook/screenshots/workbench-1440.png)

## Problem

Accessibility issue records are scattered across repositories, and projects label them inconsistently. Some use a dedicated label, while others mention a feature such as a screen reader in the title or description. Comparing labels alone misses those records. Searching for words alone can also return unrelated issues. Anyone using these records to compare projects needs to see how each issue was selected and what the comparison group represents.

## Idea

The warehouse keeps a dated snapshot together with its selection evidence. It saves the GitHub search pages and the query log, then loads the responses into SQLite. Each issue retains its repository, query sources and labels. The classification view applies the same rule on each rebuild. The browser receives a smaller projection of the records and checks it against the published manifest before enabling trusted downloads or SQL. The [data card](handbook/DATA.md) explains collection, selection and redaction.

```mermaid
flowchart LR
    A[GitHub queries] --> B[Saved data/raw pages]
    B --> C[SQLite warehouse]
    C --> D[Data-quality checks]
    D --> E[Analysis SQL and classifier]
    E --> F[Committed results/]
    D --> G[Public projection in docs/data]
    F --> G
    G --> H[Browser explorer]
```

## Try it

Search for a title term such as TalkBack, or enter an issue number. Use Filters to narrow the set by sample or issue state, and the App facet to choose a repository. [Workbench](https://a11y-issue-warehouse.vercel.app/workbench) Select an issue title to read the original labels and inclusion basis, then follow its source link to GitHub if you need the discussion. The published browser records include sources and titles. They omit issue bodies, author names and avatars.

Download a matching cohort as CSV or JSON. The export records its filters, snapshot date and file digest so someone else can identify the same input. [Export example](https://a11y-issue-warehouse.vercel.app/export?q=TalkBack)

Run `SELECT COUNT(*) FROM issues` to count rows in the published projection. The engine runs in the browser. [SQL workspace](https://a11y-issue-warehouse.vercel.app/#/sql)

The local rebuild uses the committed pages and needs no network after dependency installation. Setup and verification commands are in [Contributing](CONTRIBUTING.md).

## Evidence

The snapshot was collected on **2026-11-11**. Among issues that had closed by then, the pooled median time to close was **71.8 days** for **1,061 accessibility-sample issues** and **24.0 days** for **1,184 comparison issues**. Those medians describe these cohorts. Closing an issue can reflect a fix, a dismissal or an automated action. [Committed analysis](results/summary.md#days-from-open-to-close-all-repositories-pooled-closed-issues-only)

On the saved snapshot, **18 checks** passed. The known keyword check flagged records returned by GitHub search that lacked an exact configured term. The classification view handles those records using their other selection evidence, if any. [Committed check output](handbook/BASELINE.md#gates)

## Design decisions

- We chose saved response pages over a live API for analysis because they let someone rebuild the same tables. An explicit refresh is required to see later changes on GitHub.
- We chose date-matched comparison records over an unrestricted issue sample because repository activity changes over time. The sampling rule favors earlier records within each month and limits what the comparison can establish.
- We chose browser SQL over a hosted query API because readers can query the public projection locally. The browser must download the engine on first use and queries are limited to the supported read-only grammar. [SQL reference](handbook/SQL_WORKBENCH.md)

## Limits

The snapshot covers 15 repositories on one collection date. The accessibility cohort uses weak labels derived from repository labels or keywords. The comparison group can also contain accessibility issues. The classifier learns those same weak labels, so even repository-held-out scores measure agreement with selection rules. Repository mix and issue types can affect pooled closure times. [Repository coverage](results/summary.md#issues-per-repository)

The methods experiment applies parts of Aljedaani et al. (2022) to this dataset. Its results reflect this sample, its weak labels and its class balance. The paper’s reported results are outside the scope of this experiment. [Methods experiment](reproduction/README.md)

Every CueReport study issue matches a warehouse record by repository and number, and CueReport documents its own GitHub collection, so the overlap does not establish that CueReport drew from this warehouse. [Provenance comparison](handbook/PRD.md#relationship-to-cuereport)

## Next steps

Start with a human-labelled sample. Have reviewers use a shared rubric across repositories, compare their decisions, and estimate how often the selection rules miss relevant issues or include unrelated records.

Built with AI assistance (Claude). See the [architecture](handbook/ARCHITECTURE.md), [interview brief](handbook/INTERVIEW_BRIEF.md) and [MIT code licence](LICENSE) for more context. Issue text remains subject to its authors’ rights. [Data and removal policy](handbook/DATA.md)
