PY ?= python3
DB ?= data/warehouse.db
PORT ?= 8000
ANALYSIS_OUT ?= results

.PHONY: data all load check analyze benchmark test site serve site-check e2e clean

data:            ## fetch every query in config.json from GitHub into data/raw/ (network, slow)
	$(PY) -m warehouse.extract --config config.json --raw data/raw --log data/queries_run.json

all:             ## rebuild and check all snapshot outputs offline
	$(MAKE) load
	$(MAKE) check
	$(MAKE) analyze
	$(MAKE) site

load:            ## build the SQLite warehouse from data/raw/ (offline, idempotent)
	$(PY) -m warehouse.load --db "$(DB)" --raw data/raw

check:           ## run the data-quality and schema-contract checks
	$(PY) -m warehouse.checks --db "$(DB)"

analyze:         ## run the analysis SQL and classifier
	$(PY) analysis/run_analysis.py --db "$(DB)" --out "$(ANALYSIS_OUT)"
	$(PY) analysis/classify.py --db "$(DB)" --out "$(ANALYSIS_OUT)"

benchmark:       ## time the index on this machine (writes to artifacts/local-benchmarks/)
	$(PY) analysis/bench_index.py --db "$(DB)"

test:            ## unit tests (no network)
	$(PY) -m pytest -q tests

site:            ## export the warehouse to docs/data/issues.json for the explorer site
	$(PY) -m warehouse.export_site --db "$(DB)" --out docs/data --results "$(ANALYSIS_OUT)"

serve: load site  ## build the warehouse and the explorer data, then serve docs/ on http://localhost:$(PORT)/
	@echo "Explorer: http://localhost:$(PORT)/  (Ctrl+C to stop)"
	$(PY) -m warehouse.serve --port $(PORT)

site-check:      ## fail if docs/data/issues.json is not a fresh export of $(DB)
	$(PY) -m warehouse.export_site --db "$(DB)" --out docs/data --results "$(ANALYSIS_OUT)" --check

e2e:             ## browser test of the explorer (needs `npm ci` in tests/web and $(DB))
	WAREHOUSE_DB="$(DB)" node --test --test-concurrency=1 tests/web/explorer.test.mjs tests/web/gate.test.mjs tests/web/manifest.test.mjs tests/web/workbench.test.mjs tests/web/linear-explorer.test.mjs tests/web/use-case.test.mjs tests/web/edge-cases.test.mjs tests/web/council.test.mjs tests/web/pages.test.mjs

clean:
	rm -f -- "$(DB)"
