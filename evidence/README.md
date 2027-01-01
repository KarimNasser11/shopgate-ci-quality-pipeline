# Evidence

## Local evidence (in this repository)

| File | What it shows |
|---|---|
| `zap-local-passive-scan.json` | The full ZAP 2.17.1 report from the local passive scan: 6 URLs, 8 alert instances over 4 rules |
| `zap-local-passive-scan-summary.json` | The same scan's counts by risk |
| `k6-local-smoke-summary.json` | The exported k6 summary of a local smoke run: 2 VUs, 30 s, 240 checks at 100 %, p(95) 3.37 ms, exit 0 |

Local runs are named as local on purpose: they were made on my own machine, against my own copy of
the app, and they are not CI evidence.

## CI evidence (added from the runs)

This section is filled from the runs themselves, with the links the runs produce. Nothing here is a
placeholder with an invented number.

| What | Link |
|---|---|
| Green run on `main` (api-tests, ui-tests, k6-smoke, zap-baseline, publish-report, quality-gate) | filled from the first green run on main |
| Published Playwright report (GitHub Pages) | https://karimnasser11.github.io/shopgate-ci-quality-pipeline/ |
| Branch protection settings on `main` | filled with a screenshot or the settings URL from the run that proves it |
| Seeded fault 1: UI or API test failure, red gate, blocked merge, then the fixed green pull request | filled from the pull request pair |
| Seeded fault 2: k6 threshold failure (exit 99), red gate, blocked merge, then the fixed green pull request | filled from the pull request pair |
| Seeded fault 3: ZAP FAIL rule (the `nosniff` header removed), red gate, blocked merge, then the fixed green pull request | filled from the pull request pair |

Each pair is also classified in `docs/ci-triage-log.md` with the five questions.
