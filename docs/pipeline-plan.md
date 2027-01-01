# ShopGate CI quality pipeline - plan

This plan was written before the workflow file, and the workflow implements it. If the two ever
disagree, the plan is wrong and gets fixed in the same pull request.

The e-shop is a small tea and kitchen shop: an Express app (`app/server.js`), a PostgreSQL database
with a synthetic catalogue and one synthetic test account, a four-page UI and a small REST API. The
tests that already existed are the Playwright API project (`tests/api`) and UI project (`tests/ui`).

## 1. Authorization and scope

- Only the ShopGate practice e-shop that this repository starts on the CI runner or on my own
  machine may be tested. k6 and ZAP are pointed at `localhost` / `host.docker.internal:3000` and
  nowhere else. No other URL appears in any script, and I do not own or have permission to test any
  other site.
- The ZAP scan is the **baseline (passive)** scan only: spider plus passive rules. No active attack
  rules, no authentication attacks, no fuzzing.
- k6 load is limited to what this project allows: 2 virtual users for 30 seconds on every pull
  request, and at most 10 virtual users for 60 seconds on main or a manual run.
- All data is synthetic: the catalogue, the test account and every order are invented for practice.
  No real customer data, no real credentials, no personal data of any kind.
- No secret value appears in code, git history, logs, artifacts or screenshots. Repository secrets
  are mapped to the single step that needs them; the README lists them by name only.

## 2. What runs at which event, and why

| Event | Jobs that run | Why |
|---|---|---|
| `pull_request` to `main` | `api-tests`, `ui-tests`, `k6-smoke` (smoke profile), `zap-baseline`, `quality-gate` | This is the merge decision. Everything that can reject a change runs here, at the cheapest size that still proves something. The load profile and the Pages publish do not: they are slower, they measure the runner rather than the change, and a pull request must never overwrite the report published from main. |
| `push` to `main` | `api-tests`, `ui-tests`, `k6-smoke` (smoke **and** load profile), `zap-baseline`, `publish-report`, `quality-gate` | Main is what the world sees. The load profile measures the merged result, and the Playwright report from the UI job is published to GitHub Pages. |
| `workflow_dispatch` | same as `push` to main | A manual run is how a person re-checks main, or proves a gate on demand, without inventing a commit. |

### Stage order (fail fast)

The four test jobs are independent, so they run **in parallel on separate runners**: a red UI job
never waits behind a ZAP scan, and the whole pull-request pipeline finishes in the time of its slowest
job rather than the sum. Within that parallel set the order of *expected* cost, and therefore the
order in which a person should read a red run, is:

1. `api-tests` - seconds of tests after a 40-second install. The most common failure (a broken
   endpoint, a missing secret) is caught here first.
2. `ui-tests` - adds a browser download and the UI suite.
3. `k6-smoke` - 30 seconds of load after the app is up; fails on thresholds, not on exceptions.
4. `zap-baseline` - the slowest job (image pull plus a one-minute spider and the passive scan).
5. `quality-gate` - runs only after all four, and is the only check branch protection requires.

Cheap and decisive first, slow and advisory-in-detail last, and one merge point at the end.

## 3. The three gates

| Gate | What it decides | How it fails | Where the evidence lands |
|---|---|---|---|
| 1. UI and API regression | Does the change still do what the e-shop promises, through the API and through the browser? | Any failing Playwright test; a `test.only` left in the code (`forbidOnly`); a missing required environment variable | `playwright-report-api` and `playwright-report-ui` artifacts (HTML report plus traces on first retry), retention 14 days |
| 2. Performance | Does the e-shop still answer inside the agreed latency and reliability budgets under the smoke profile? | A crossed k6 threshold, which makes k6 exit with code 99 | `k6-summary` artifact with `k6-smoke.json` (and `k6-load.json` on main) |
| 3. Security | Does the app still send the headers and expose the behaviour the ZAP rules file pins? | A rule set to FAIL in `zap/baseline.conf` matches: ZAP exits 1 and the step fails. Exit 3 (scan error) also fails the job | `zap-reports` artifact with the ZAP HTML, JSON and Markdown reports |

The three gates meet in one job, `quality-gate`. It needs all four test jobs, runs with
`if: always()`, prints each result by name, and fails unless every one of them is `success`. A
skipped or cancelled job is not a pass: if a check did not run, the merge is blocked.

Branch protection on `main` requires a pull request, requires the `quality-gate` status check,
requires the branch to be up to date before merging, and allows no bypass. The approval requirement
is not used because I work alone, and GitHub does not let an author approve their own pull request.

## 4. Performance requirements used as thresholds

These are the numbers this project agrees on, written here before any run, and copied into
`perf/smoke.js` and `perf/load.js` unchanged:

| Measurement | Threshold | Why this number |
|---|---|---|
| `http_req_failed` rate | < 1 % | One failed request in a hundred is already a reliability problem for a shop. |
| `checks` rate | > 99 % | The two read-only endpoints must answer correctly almost every time. |
| `http_req_duration` p(95) | < 500 ms | A catalogue page that takes half a second at p95 is the slow endpoint the team complained about. |
| `http_req_duration` p(99) | < 1000 ms | The tail is where a shop loses the sale. |
| `http_req_duration{endpoint:catalogue}` p(95) | < 500 ms | A per-endpoint budget, so a fast product endpoint cannot hide a slow catalogue. |
| `http_req_duration{endpoint:product}` p(95) | < 500 ms | Same, for the product endpoint. |

A threshold is not loosened to make a run pass. If a threshold has to change, the reason goes in this
file in the same pull request, and the number is measured again.

These numbers describe a small shared GitHub-hosted runner where k6 and the app compete for the same
CPU. They say nothing about production capacity, and I do not claim they do.

## 5. ZAP exit code decision

`zap-baseline.py` returns 0 (nothing to report), 1 (at least one FAIL rule), 2 (WARN alerts only) or
3 (the scan itself failed).

- **0** - pass.
- **1** - the job fails. A FAIL rule means a decision I verified earlier has regressed.
- **2** - **the job passes, and the run carries a warning annotation.** WARN alerts are triaged in
  `zap-triage.md` and tracked as defects. Failing on WARN would block every pull request on alerts
  that are already written down, decided and owned, and it would teach the team to ignore a red ZAP
  job. The alerts that must never come back are the ones I set to FAIL.
- **3** - the job fails. A scan that did not complete proves nothing, and treating it as a pass would
  turn the security gate into decoration.

This decision is also a YAML comment in the ZAP step, so the workflow and the plan agree.

## 6. Database decision

The e-shop uses PostgreSQL for the catalogue, the accounts and the orders, so the test jobs run a
service container:

- image `postgres:16.2`, pinned: a floating tag would move the database under the tests without a
  commit to point at;
- the password comes from the `CI_DB_PASSWORD` secret, never from the workflow file;
- the port is mapped `5432:5432` because the job runs directly on the runner, so the database is
  reached on `localhost:5432` (the service name only works for jobs that run inside a container);
- the container declares a `pg_isready` health check, so the first step does not race the database;
- `npm run db:migrate` then `npm run db:seed` run before the tests, so the schema and the synthetic
  rows exist;
- when a job fails, a step prints the container log, because "the tests failed" and "the database
  never came up" need different fixes.

## 7. Evidence and publishing

- The Playwright HTML report and `test-results/` (traces, screenshots) upload with
  `if: ${{ !cancelled() }}`, so a failing run keeps its evidence. Retention is 14 days, long enough
  for a review, short enough that the artifacts do not pile up.
- The k6 summary is exported with `--summary-export` and uploaded; the console summary alone dies
  with the log. k6 does not create the output directory, so the job creates `reports/` first.
- The ZAP HTML, JSON and Markdown reports upload even when the scan reports alerts. The scan runs in
  a container that does not share the runner's user, so `zap/out/` is made world-writable before the
  scan; otherwise the container cannot write its reports and the artifact step uploads nothing.
- Both directories were missing on the first CI runs and the pipeline stayed green while the
  `k6-summary` and `zap-reports` artifacts were silently absent: the upload step defaults to a
  warning when its path matches nothing. Creating the directories is what makes the evidence above
  actually exist.
- `publish-report` runs only on `push` to `main`, uses the `github-pages` environment and the official
  Pages actions, and takes the report the UI job produced. A pull request cannot publish.

## 8. Measured times (local machine, 2026-01-01)

| Step | Measured | Notes |
|---|---|---|
| `npm ci` | 3 s | 89 packages |
| `npx playwright test --project=api` | 3.3 s for 16 tests (both projects) | API project alone is under 1 s of test time |
| `npx playwright test --project=ui` | 3.4 s for 4 tests | 18.6 s for the same 4 tests at `--repeat-each=10` |
| `k6 run perf/smoke.js` | 30.1 s, 60 iterations, 240 checks, p(95) 3.37 ms | exit 0 |
| ZAP passive scan (local, ZAP 2.17.1) | 44 s including ZAP start | 8 alerts over 6 URLs |

The pull-request pipeline runs on a GitHub-hosted runner, where the install and the browser download
dominate. The measured pull-request time from the first green run is recorded in `README.md` with the
run link. If it exceeds the 15-minute budget, the recorded decision here is to keep the four gates and
move the load profile and the ZAP scan to `main`, in that order - not to drop a gate.

### Measured on a GitHub-hosted runner

| Job | Measured (run 53082011476) |
|---|---|
| api-tests | 34 s |
| ui-tests | 73 s |
| k6-smoke (smoke profile) | 126 s |
| zap-baseline | 93 s |
| publish-report | 15 s (main only) |
| quality-gate | 2 s |
| Total wall-clock | 2 m 18 s against the 15-minute budget |

On main the same pipeline plus the load profile and the Pages publish measured 4 m 26 s (run 53083421833) and the final green run measured 2 m 16 s (run 53084261986). No sharding, no extra workers and no gate moved to main was needed; the recorded decision is to keep all four gates on every pull request and revisit only if a future change pushes the total past 15 minutes.

## 9. Secrets and variables, by name only

| Name | Kind | Used by |
|---|---|---|
| `TEST_USER_EMAIL` | secret | the migrate/seed steps and the Playwright steps of `api-tests` and `ui-tests` |
| `TEST_USER_PASSWORD` | secret | the seed step and the Playwright steps |
| `CI_DB_PASSWORD` | secret | the PostgreSQL service container and every `DATABASE_URL` in the workflow |

No other secret is needed. `BASE_URL`, `PORT` and `NODE_VERSION` are plain values in the workflow,
because a URL and a port are not secrets. Nothing prints a secret: the helper that reads them fails
with the variable name only.

## 10. Known gaps and defects (open at the time of writing)

| ID | What | Decision |
|---|---|---|
| SHOP-102 | No `Content-Security-Policy` header (ZAP 10038, Medium) | True positive, open. A CSP has to be introduced in report-only mode first, or it breaks the inline-free pages in ways the UI tests would catch late. Tracked as WARN until then. |
| SHOP-103 | The Express 404 page sends `CSP: default-src 'none'` without `frame-ancestors`, `form-action` or `base-uri` (ZAP 10055, Medium) | True positive, low impact: it is the error page, not the shop. Fixing it means replacing Express's default 404 with our own handler, which is planned with SHOP-102. |
| SHOP-104 | No `Permissions-Policy` header | True positive, accepted for now: the app uses no browser features that a policy would restrict. ZAP's passive rules did not flag it in this version. |

Everything else the passive scan reported is decided in `zap-triage.md`.
