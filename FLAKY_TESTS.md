# Flaky tests: policy and results

A flaky test is a test that gives different results on the same code. Rerunning until it goes green
is not a fix, and a green rerun is not evidence.

## Policy

| Item | Rule |
|---|---|
| Owner | The person who last changed the test file. For this repository: Kareem Nasser, QA automation. |
| Issue | Every quarantined test gets an issue with the failure log, the trace and the first failing run. No issue, no quarantine. |
| Review date | A quarantined test is reviewed every 14 days. After two reviews without a fix it is deleted or rewritten, not left in quarantine. |
| Quarantine by tag | Quarantine is applied with the Playwright tag `@quarantine` and excluded from the blocking jobs with `--grep-invert @quarantine`. It is never applied by deleting the test, commenting it out, or adding `test.skip` in the pipeline. |
| Never delete | A test is never deleted to make a pipeline green. Deleting a test is a product decision recorded in a pull request. |
| Reruns | The two CI retries exist to absorb a cold start, not to hide a flake. A test that only passes on retry is quarantined and logged here in the same week. |

## Repeat-each result

Command (local, 2026-01-01, against the seeded database):

```bash
npx playwright test --project=ui --repeat-each=10 --reporter=line
```

Result:

```text
40 passed (18.6s)
```

Four UI tests, each run ten times, 40 runs, 0 failures, 0 flaky. The same command on the API project:

```bash
npx playwright test --project=api --repeat-each=10
```

Result: 120 passed (8.0s), 0 failures. Nothing is quarantined, and no test needed a retry.

## The k6 side of flakiness

A k6 threshold that fails on one run and passes on the next is treated the same way: the summary of
both runs is compared, and if the difference is the runner rather than the app, the threshold is
discussed in `docs/pipeline-plan.md` before it is touched. Three reruns of the same pull request are
the check (see `docs/ci-triage-log.md`).
