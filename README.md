# ShopGate CI quality pipeline

[![ShopGate quality gate](https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/actions/workflows/ci.yml)

A continuous-testing pipeline for **ShopGate**, a small tea and kitchen e-shop: an Express app with a
PostgreSQL database, a four-page UI and a small REST API. On every pull request the pipeline runs the
Playwright API and UI regression suites, a k6 smoke test judged by thresholds, and an authorized
passive OWASP ZAP baseline scan. It keeps the evidence even when a job fails, publishes the Playwright
report to GitHub Pages from `main` only, and combines all four results into one `quality-gate` check
that branch protection requires before a merge.

- Published Playwright report: https://karimnasser11.github.io/shopgate-ci-quality-pipeline/
- Latest green run on `main`: https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/actions/runs/53084261986 (2 m 16 s, every job green)
- Evidence index (green run, Pages, branch protection, four seeded-fault pull requests): [evidence/README.md](evidence/README.md)
- Latest runs: https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/actions/workflows/ci.yml
- Pipeline plan (read this first): [`docs/pipeline-plan.md`](docs/pipeline-plan.md)

## The pipeline at a glance

```text
pull_request / push to main / manual
        |
        +-- api-tests ............ Playwright API project + PostgreSQL service container
        +-- ui-tests ............. Playwright UI project + PostgreSQL service container
        +-- k6-smoke ............. 2 VUs / 30 s smoke on every PR, 10 VUs / 60 s load on main
        +-- zap-baseline ......... passive ZAP scan, rules from zap/baseline.conf
        |
        +-- publish-report ....... GitHub Pages, main only, needs api-tests and ui-tests
        |
        +-- quality-gate ......... needs all four, if: always(), fails unless every result is success
                                   branch protection on main requires this check
```

| Job | What it proves | Gate | Evidence it uploads | Timeout |
|---|---|---|---|---|
| `api-tests` | The REST API still behaves: catalogue, filter, login, orders, stock, headers | UI and API regression | `playwright-report-api` (HTML report, traces) | 15 min |
| `ui-tests` | A customer can still browse, open a product, sign in and place an order | UI and API regression | `playwright-report-ui` (HTML report, traces) | 20 min |
| `k6-smoke` | Latency and reliability stay inside the agreed thresholds, at 2 VUs for 30 s (10 VUs / 60 s on main) | Performance | `k6-summary` (exported JSON) | 15 min |
| `zap-baseline` | No regressions against the triaged alerts; the header pinned to FAIL is still sent | Security | `zap-reports` (HTML, JSON, Markdown) | 20 min |
| `publish-report` | The Playwright report is published, from `main` only | - | GitHub Pages site | 10 min |
| `quality-gate` | All four gates passed, so the merge is allowed | Merge | the printed results of all four jobs | 5 min |

Measured on a GitHub-hosted runner: the whole pull-request pipeline runs in 2 m 18 s (api-tests 34 s, ui-tests 73 s, k6-smoke 126 s, zap-baseline 93 s, quality-gate 2 s), well inside the 15-minute budget. `main` adds the load profile and the Pages publish: 4 m 26 s on the first green run.

Every job uses `npm ci`, declares `timeout-minutes`, and the workflow asks for `contents: read` only.
The only wider permission is on `publish-report` (`pages: write`, `id-token: write`) and it is
justified in a comment in the workflow.

## Repository secrets and variables (names only)

| Name | Kind | Where it is used |
|---|---|---|
| `TEST_USER_EMAIL` | secret | seed step and Playwright steps |
| `TEST_USER_PASSWORD` | secret | seed step and Playwright steps |
| `CI_DB_PASSWORD` | secret | PostgreSQL service container and `DATABASE_URL` |

`BASE_URL`, `PORT` and `NODE_VERSION` are plain values in the workflow. No value is written anywhere
in the repository, and no step prints one.

To run the pipeline on a fork: create the three secrets above (any synthetic values work, for example
`qa@shopgate.test` and a password of your choice), enable Actions with read-only workflow
permissions, set Pages to "GitHub Actions", and push to `main` once.

## Run it locally

Prerequisites: Node.js 22 or newer, Docker (for ZAP), k6, and a PostgreSQL you can reach.

```bash
git clone https://github.com/KarimNasser11/shopgate-ci-quality-pipeline.git
cd shopgate-ci-quality-pipeline
npm ci
cp .env.example .env          # then edit the values; .env is git-ignored
npm run db:migrate            # creates the schema
npm run db:seed               # synthetic catalogue and one test account
npm run start                 # http://localhost:3000
```

Then, in a second terminal:

```bash
npx playwright install chromium
npx playwright test --project=api
npx playwright test --project=ui
npx playwright show-report
```

### Windows (PowerShell)

```powershell
npm ci
Copy-Item .env.example .env
npm run db:migrate; npm run db:seed
Start-Process -NoNewWindow npm -ArgumentList 'run','start'
npx playwright install chromium
npx playwright test --project=api
npx playwright test --project=ui
# k6: winget install k6 --source winget
k6 run perf/smoke.js
# ZAP: Docker Desktop, then
docker run --rm -v "$PWD/zap:/zap/wrk/:rw" --add-host=host.docker.internal:host-gateway `
  ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t http://host.docker.internal:3000 -c baseline.conf
```

### macOS

```bash
brew install k6
brew install --cask docker      # or Docker Desktop from docker.com
docker run --rm -v "$PWD/zap:/zap/wrk/:rw" --add-host=host.docker.internal:host-gateway \
  ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t http://host.docker.internal:3000 -c baseline.conf
```

### Linux

```bash
sudo gpg -k && sudo apt-get install -y k6    # or the official grafana apt repository
docker run --rm -v "$PWD/zap:/zap/wrk/:rw" --add-host=host.docker.internal:host-gateway \
  ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t http://host.docker.internal:3000 -c baseline.conf
```

On a Linux host, `host.docker.internal` only resolves because of `--add-host
host.docker.internal:host-gateway`; without it ZAP inside the container cannot see the app on the
host. If the app runs in the same Docker network instead, use the service name.

## Where everything lives

| Path | What it is |
|---|---|
| `docs/pipeline-plan.md` | Events, stage order, the three gates, authorization and scope, thresholds, the ZAP exit-code decision, measured times |
| `docs/ci-triage-log.md` | Three failed runs classified with the five-question checklist |
| `docs/ci-ai-log.md` | Two verified AI interactions, one of them a rejected suggestion |
| `FLAKY_TESTS.md` | The flakiness policy and the `--repeat-each=10` result |
| `zap-triage.md` | Every ZAP alert, the evidence I reproduced, the decision and the next action |
| `zap/baseline.conf` | The rules file the scan uses: one FAIL, two IGNORE with reasons, the rest WARN |
| `perf/smoke.js`, `perf/load.js` | k6 smoke (2 VUs / 30 s) and the capped load profile (10 VUs / 60 s) |
| `playwright.config.ts` | CI-aware config: `forbidOnly`, retries, workers, list + HTML reporter, trace on first retry, `webServer` |
| `tests/helpers/env.ts` | `requireEnv`: fails with the variable name and never with the value |
| `evidence/` | Local evidence and the CI run links |

## What this pipeline does not prove

- The ZAP scan is passive: it crawls what it can reach, does not log in, and does not attack the app.
  A clean report is not proof that the shop is secure.
- The k6 numbers come from a small shared runner where k6 and the app compete for the same CPU. They
  describe this setup, not production capacity.
- The test account and every order are synthetic. There is no real customer data in this repository,
  and the published report contains only synthetic data.
- Open defects SHOP-102 (no CSP header) and SHOP-103 (the default 404 page's CSP) are real and
  tracked in `docs/pipeline-plan.md`; the scan reports them as WARN, and they are not hidden.
