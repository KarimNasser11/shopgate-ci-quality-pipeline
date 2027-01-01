# ZAP triage

One row per rule decided in `zap/baseline.conf`. The evidence is what I reproduced myself, with
`curl -I` or the page source, not the wording of the ZAP report.

- Scan: ZAP baseline, passive only (spider plus passive rules). No active scanning.
- Target: `http://localhost:3000`, the ShopGate e-shop this repository starts. That is the only
  target this project is authorized to scan.
- Local run: ZAP 2.17.1, 2026-01-01, 6 URLs crawled, 8 alert instances over 4 rules
  (`evidence/zap-local-passive-scan.json`). The CI run adds its own reports as artifacts; the
  numbers below are the local ones unless a row says otherwise.

| Rule ID | Alert | Risk | Evidence I reproduced | Decision | Reason and next action |
|---|---|---|---|---|---|
| 10021 | X-Content-Type-Options Header Missing | - (listed under PASS) | `curl -I http://localhost:3000/` shows `X-Content-Type-Options: nosniff` | FAIL | Verified true positive when the header is absent: the header is what stops a browser guessing a content type. It is present in `app/server.js`, so the rule is pinned to FAIL and a regression blocks the merge instead of quietly warning. |
| 10038 | Content Security Policy (CSP) Header Not Set | Medium | `curl -I http://localhost:3000/` shows `X-Frame-Options`, `Referrer-Policy` and `X-Content-Type-Options`, and no `Content-Security-Policy` line | WARN - true positive, open defect SHOP-102 | The header really is missing on the four pages. It is not a quick edit: the pages are served by Express with an external script, so a CSP has to be introduced in report-only mode, read, then enforced. Next action: SHOP-102, report-only first. |
| 10055 | CSP: Failure to Define Directive with No Fallback | Medium | `curl -I http://localhost:3000/robots.txt` returns 404 with `Content-Security-Policy: default-src 'none'`, which has no `frame-ancestors`, `form-action` or `base-uri` | WARN - true positive, open defect SHOP-103 | Express's default 404 handler sets that header itself. Low impact (an error page, not the shop) but real. Next action: SHOP-103, replace the default 404 with our own handler that sets the same headers as the rest of the app, together with SHOP-102. |
| 10202 | Absence of Anti-CSRF Tokens | Medium (confidence Low) | The login form has no hidden token. `curl -i -X POST http://localhost:3000/api/orders -H 'content-type: application/json' -d '{"items":[]}'` returns 401 `authentication required` | IGNORE - false positive in this design | There is no cookie session to ride: the API authenticates with a Bearer token that the page keeps in `localStorage` and sends explicitly, so a cross-site form post carries no credential. The form also posts JSON, which a plain cross-site HTML form cannot send. If the app ever moves to cookie sessions, this decision must be reversed - that is written in the reason line in `baseline.conf`. |
| 10111 | Authentication Request Identified | Informational | `curl -i -X POST http://localhost:3000/api/auth/login` with the test account returns a token; the report points at the login form and the login endpoint | IGNORE - informational | ZAP is telling us the app has a login. That is the feature. Nothing to fix, nothing to accept as risk. |

## What the first scan found that is already fixed

The first local scan also reported **10024, Information Disclosure - Sensitive Information in URL**,
twice, against
`/login.html?email=zaproxy%40example.com&password=ZAP`. It was a true positive: the login form had no
`method`, so it defaulted to GET, and the spider submitted it with the credentials in the query
string - in the browser history, in the access log and in any proxy in between. The form now has
`method="post"` and the same scan no longer reports 10024. That is the kind of finding the triage is
for: found, verified, fixed, re-scanned.

## Decisions that are not mine to make alone

Nothing in this file is an "accepted risk" that needs the owner's approval. SHOP-102 and SHOP-103 are
open defects with an owner and a next action, and the two IGNORE rows are a false positive in the
current design and an informational fingerprint, not a risk someone chose to carry.

## Rerun recipe

```bash
# local, Docker installed
docker run --rm -v "$PWD/zap:/zap/wrk/:rw" --add-host=host.docker.internal:host-gateway \
  ghcr.io/zaproxy/zaproxy:stable zap-baseline.py \
  -t http://host.docker.internal:3000 -c baseline.conf -J out/zap-report.json -r out/zap-report.html
```
