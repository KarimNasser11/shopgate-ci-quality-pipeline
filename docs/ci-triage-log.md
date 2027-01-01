# CI triage log

Every failed run gets the same five questions, in this order, before anything is changed. The point is
to classify the failure - product defect, test defect or environment problem - from evidence, not from
the first error message that looks familiar.

Checklist: (1) which step stopped, (2) the full error, (3) what changed since the last green run,
(4) the pattern, (5) what the trace and the log show.

---

## 2026-01-01 - API job, missing test-account secret

**Class: environment problem.**

1. **Which step stopped?** `api-tests`, step "Run the API tests". `npm ci`, `db:migrate` and `db:seed`
   had all passed, so the runner, the database and the schema were fine.
2. **Full error.** `Error: Missing required environment variable: TEST_USER_PASSWORD`, repeated once
   per test that needs the account, thrown from `tests/helpers/env.ts:7`.
3. **What changed since the last green run?** One thing only: the secret was not provided to the step
   (simulated locally by running the job with `TEST_USER_PASSWORD=` empty). No code, no workflow, no
   dependency change.
4. **Pattern.** Deterministic. Every test that reads the test account fails with the same message;
   every test that does not (health, catalogue, 404s, headers) passes. A rerun with the same empty
   value fails identically, so it is not flakiness.
5. **Trace and log.** No trace: the failure happens before a browser or a request is made, which is
   itself the diagnostic - a missing variable is caught by the helper before anything else runs. The
   message names the variable and never its value, which is why this log can quote it.

**Next action.** Restore the secret and rerun the same commit. The value is never pasted into a
ticket, a log or an AI chat.

---

## 2026-01-01 - k6 job, seeded impossible threshold (gate proof)

**Class: test defect (deliberate).**

1. **Which step stopped?** `k6-smoke`, step "Run the k6 smoke profile". The app was up (the readiness
   step passed) and the database was seeded, so nothing before it failed.
2. **Full error.** The summary shows the threshold crossed and the process exits with k6's threshold
   code:

   ```text
   ✗ http_req_duration..............: p(95)=3.99ms
   ✗ { endpoint:catalogue }.........: p(95)=3.74ms
   ✗ { endpoint:product }...........: p(95)=4.01ms
   thresholds on metrics 'http_req_duration' have been crossed
   exit code 99
   ```

3. **What changed since the last green run?** One line in a copy of `perf/smoke.js`:
   `p(95)<500` became `p(95)<1`. The app, the database and the workflow were untouched.
4. **Pattern.** Deterministic and impossible to pass: every request takes more than a millisecond
   (minimum 861 µs in this run), so `p(95)<1` can never be satisfied. A rerun fails the same way,
   which is exactly what a gate proof needs.
5. **Trace and log.** No trace (this is not Playwright). The evidence is the exported summary and the
   threshold lines above: the app met the real requirement (p(95) 3.99 ms against 500 ms) and only the
   seeded threshold failed, which proves the gate is wired to the threshold and not to a red test.

**Next action.** Restore the real threshold, rerun, confirm exit 0. The seeded line is never merged.

---

## 2026-01-01 - login form put the credentials in the URL

**Class: product defect.**

1. **Which step stopped?** Nothing stopped: this one was found by the ZAP baseline scan, which
   reported rule 10024 twice, on `/login.html?email=zaproxy%40example.com&password=ZAP`.
2. **Full error.** Not an error but an alert: "Information Disclosure - Sensitive Information in URL",
   with the credentials visible in the query string of the crawled URL.
3. **What changed since the last green run?** Nothing - the login form had never had a `method`
   attribute, so it defaulted to GET from the day it was written. The alert appeared because this was
   the first scan that crawled the form.
4. **Pattern.** Reproducible by hand: open the login page, submit the form with JavaScript disabled,
   and the browser navigates to `/login.html?email=...&password=...`. Deterministic, not a scan
   artefact.
5. **Trace and log.** The ZAP JSON report lists both instances; the page source showed
   `<form id="login" data-testid="login-form">` with no `method`. After adding `method="post"` and
   `action="/api/auth/login"`, the same scan reports no 10024 instance.

**Next action.** Fixed in the same branch, re-scanned, and the API login path is unchanged because the
page's JavaScript still posts JSON. If the app ever loses that script, the form degrades to a POST,
which is the safe default.

---

## CI runs after the first push

The three seeded-fault pull requests and their fixed green twins are linked from `evidence/README.md`
with the run URLs. Each one is classified here in the same five questions once the run exists; the
entries above are the local proofs that the same failures behave as described.

---

## 2026-01-01 - CI: the k6 summary never reached the artifact

**Class: product defect in the pipeline itself (a workflow defect).**

1. **Which step stopped?** Nothing went red, which was the problem: `k6-smoke` was green, but its
   `k6-summary` artifact was missing on the first run of the pipeline.
2. **Full error.** The upload step printed a warning rather than an error: no files were found with
   the provided path `reports/`. `k6 run --summary-export=reports/k6-smoke.json` fails to write the
   file when the directory does not exist, and the export is the only thing that would have filled it.
3. **What changed since the last green run?** First run of a new workflow - nothing to compare with,
   so the comparison is with the local run, where the directory happened to exist.
4. **Pattern.** Deterministic: every run, on every branch, the artifact was missing while the job was
   green. A green job with no evidence is worse than a red one, because nobody looks.
5. **Trace and log.** The job log shows the k6 summary in the console (the export failed silently) and
   the upload step's "no files found" warning. The same run's ZAP job had the neighbouring problem:
   the container wrote into `zap/out/` as a different user, so the directory permissions had to be set
   before the scan, not after.

**Next action.** Fixed in pull request #5 (merged as `db2ab75`): `mkdir -p reports` before k6 and the
permission step for `zap/out` before the scan. The decision that an upload step whose path is empty
warns and stays green is recorded in `docs/pipeline-plan.md`, together with the reason: an evidence
step must never be the thing that decides a merge.

---

## 2026-01-01 - The four seeded faults, as run in CI

These are the gate proofs, classified with the same five questions. Each one was merged green after
the fix, so the fault is gone from `main`; the open red pull request #6 keeps one of them visible.

| Fault | Failing step and first error | Class | Evidence |
|---|---|---|---|
| 1. Product card lost `data-testid` (PR #1) | `ui-tests`: `expect(locator).toBeVisible()` - element(s) not found | Product defect (deliberate) | red run 53082395403, green 53082830860 |
| 2. `p(95)<1` in `perf/smoke.js` (PR #2) | `k6-smoke`: `✗ 'p(95)<1' p(95)=2.81ms`, thresholds crossed, exit 99 | Test defect (deliberate) | red run 53082408009, green 53082833842 |
| 3. `nosniff` header removed (PR #3) | `zap-baseline`: `FAIL-NEW: X-Content-Type-Options Header Missing [10021] x 5`, zap exit 1; `api-tests` also red on the same header | Product defect (deliberate) | red run 53082413124, green 53082838183 |
| 4. `test.only` in a spec (PR #4) | `ui-tests`: `forbidOnly` - `test.only()` is not allowed in CI | Test defect (deliberate) | red run 53082418141, green 53082841696 |

In every case `quality-gate` went red with the failing job named, and the merge stayed blocked until
the fix commit made the same job green. That is the property the gates exist for: the red check and
the blocked merge, seen once per gate, on the real pipeline rather than on a laptop.
