# Baseline audit

Audited main at `f59c18c34a93a3d62f4609cec1ed3afa6fb6cf6d` with macOS 26.5.2 arm64, Node 24.21.0, and the existing project virtual environment running Python 3.11.5 and SQLite 3.42.0. The working tree was clean at that revision.

## Gates

| Command | Passed | Failed | Skipped | Observation |
| --- | ---: | ---: | ---: | --- |
| `make load && make check && make site-check` | 18 | 0 | 0 | One documented finding among 19 checks, detailed below. The export and manifest matched. |
| `make test` | 104 | 0 | 1 | The live PostgreSQL policy check requires its designated disposable environment. |
| `python3 -m pytest -q reproduction/tests` | 39 | 0 | 0 | Method checks ran against committed inputs. |
| `make e2e` | 90 | 0 | 0 | The browser found, filtered and exported real snapshot data. |
| `npm --prefix tests/web test` | 99 browser, 18 launch, 38 sync checks | 0 | 0 | This is the broader browser command from CI. |
| `python3 -m pytest -q tests/http_server_regression.py` | 25, plus 9 subtests | 0 | 0 | Local runtime gate. |

The loader processed 496 raw pages with 2,643 distinct issues. The known check found 180 records returned by keyword search without an exact configured term. The view keeps those out of the accessibility group unless a repository label also qualifies them. The excluded cohort in [the analysis summary](../results/summary.md) has a different definition and denominator. The current manifest and graph retain those distinctions.

## Findings by role

| Area | Baseline finding | Evidence |
| --- | --- | --- |
| System | Root analytical and test packages have minimum versions only. The recorded index benchmark includes machine-specific time and query-plan output, so a results directory comparison needs deterministic outputs separated from fresh timings. | [Root requirements](../requirements.txt), [method lock](../reproduction/requirements.lock), [benchmark](../results/index_benchmark.md), [CI](../.github/workflows/ci.yml) |
| Pipeline | The rebuild targets exist separately. Extraction can bubble up network errors without a command-specific explanation. Fifteen standalone browser scripts contain a macOS Chrome path. | [Makefile](../Makefile), [extractor](../warehouse/extract.py), [browser scripts](../tests/web/) |
| Explorer | Direct and hash addresses can show the same tool with different navigation. SQL is both standalone and embedded. Reports puts current output, exports and provenance together, even when a visitor has no query. Settings includes server diagnostics. | [Canonical controller](../docs/canonical.js), [page markup](../docs/index.html) |
| Explorer | Legacy account and profile wording, private imports, cloud and backup entry points, and cross-app links appear in public assets. Some first-visit states depend on advanced context. | [Page markup](../docs/index.html), [product links](../docs/ecosystem.js) |
| Release | The README mixes a front door, older verification runs, operator notes and deployment proposals. Historical design sections describe several superseded page structures. Shared rule and skill-map references are unavailable in this checkout. The public metadata points to the Pages address and the GitHub homepage field is empty. | [README](../README.md), [Design](../DESIGN.md), [Agent instructions](../AGENTS.md), [share metadata](../scripts/ecosystem-metadata.html) |

A fresh Chromium context at 1440 × 900 measured 10,170 px on Workbench with 100 visible table rows and 13,110 px on Export. The legacy login and signup hashes opened distinct account screens. Reports opened with no query or private analysis.

The [PRD](PRD.md#relationship-to-cuereport) records the CueReport provenance finding. The overlap calculation joined all 51 WordPress and 24 AntennaPod IDs in CueReport’s committed parsed corpus to `repos.full_name` and `issues.number` in a rebuilt warehouse. All records matched.
