# Evidence

Every link below is a real run, a real pull request or a real settings page. Nothing here is a
placeholder.

## The pipeline on main

| What | Link |
|---|---|
| Final green run on `main` (api-tests, ui-tests, k6-smoke with the load profile, zap-baseline, publish-report, quality-gate) | https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/actions/runs/53084261986 - success, 2m16s, artifacts: `k6-summary`, `zap-reports`, `playwright-report-api`, `playwright-report-ui`, `github-pages` |
| First green run on main (after the seeded faults were fixed) | https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/actions/runs/53083421833 - 4m26s |
| Timing run used for the 15-minute budget | https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/actions/runs/53082011476 - 2m18s: api-tests 34s, ui-tests 73s, k6-smoke 126s, zap-baseline 93s, publish-report 15s, quality-gate 2s |
| Published Playwright report (GitHub Pages) | https://karimnasser11.github.io/shopgate-ci-quality-pipeline/ |

## Branch protection on main

Read back from the settings after the runs:

- pull request required before merging;
- required approvals: 0 (a solo learner cannot approve their own pull request);
- required status check: `quality-gate`;
- branches must be up to date before merging (strict);
- `enforce_admins: true` - no bypass, including for the owner;
- force pushes and deletions disabled.

## Seeded faults: red gate, blocked merge, fixed and merged green

Each pull request was opened with the fault, left red long enough to capture the blocked merge, then
fixed on the same branch and merged only when green. Every fault is removed from `main`.

| # | Fault | Red run | Green run |
|---|---|---|---|
| 1 | UI: the product card lost its `data-testid`, so `ui-tests` failed with `expect(locator).toBeVisible()` and the gate went red | https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/pull/1 - run 53082395403 | run 53082830860 |
| 2 | k6: `p(95)<500` changed to `p(95)<1` - `✗ 'p(95)<1' p(95)=2.81ms`, thresholds crossed, **exit 99** | https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/pull/2 - run 53082408009 | run 53082833842 |
| 3 | ZAP: the `X-Content-Type-Options: nosniff` line removed - `FAIL-NEW: X-Content-Type-Options Header Missing [10021] x 5`, **zap exit 1**; `api-tests` red too, on the same header | https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/pull/3 - run 53082413124 | run 53082838183 |
| 4 | `test.only` left in a spec - `forbidOnly` failed the Playwright job | https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/pull/4 - run 53082418141 | run 53082841696 |

## Blocked merge, shown live

https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/pull/6 is deliberately left open and red
with the same UI fault, against a `main` that requires `quality-gate`. It exists so the blocked merge
can be seen at any time, not only in a screenshot. It is not merged and it is not a fix; it is the
proof that the gate stops a bad change.

## A real workflow defect found by the pipeline itself

Pull request #5 (merged as `db2ab75`) fixed two evidence steps: the k6 summary was not uploaded
because `reports/` did not exist when the export wrote into it, and the ZAP report folder needed its
permissions set before the container wrote into it. Both are now handled, and the plan records the
decision that an upload step whose path is empty warns and stays green instead of failing the job.
The triage log has the entry.

## Local evidence

| File | What it shows |
|---|---|
| `zap-local-passive-scan.json` | The ZAP 2.17.1 report from the local passive scan: 6 URLs, 8 instances over 4 rules - the run that found the credentials-in-URL defect |
| `zap-local-passive-scan-summary.json` | The same scan's counts by risk |
| `k6-local-smoke-summary.json` | The exported k6 summary of a local smoke run: 2 VUs, 30 s, 240 checks at 100 %, p(95) 3.37 ms, exit 0 |

Local runs are named as local on purpose: they were made on my own machine, against my own copy of the
app. The CI artifacts above are the CI evidence.
