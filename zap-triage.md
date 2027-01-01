# ZAP triage

One row per alert the scan reported, with the decision that is encoded in `zap/baseline.conf`. The
evidence is what I reproduced myself with `curl -I` or the page source, not the wording of the report.

- Scan: ZAP baseline, **passive only** (spider plus passive rules). No active scanning, no
  authentication attacks.
- Target: `http://host.docker.internal:3000`, the ShopGate e-shop the pipeline starts on its own
  runner. That is the only target this project is authorized to scan.
- CI run: green run on `main`,
  https://github.com/KarimNasser11/shopgate-ci-quality-pipeline/actions/runs/53084261986, artifact
  `zap-reports` (`zap-report.json`, `zap-report.html`, `zap-report.md`).
  Console summary of that run:

  ```text
  FAIL-NEW: 0   FAIL-INPROG: 0   WARN-NEW: 5   WARN-INPROG: 0   INFO: 0   IGNORE: 2   PASS: 61
  exit code 2
  ```

  11 alert entries, 31 instances. Exit code 2 means "WARN only", which the decision in
  `docs/pipeline-plan.md` treats as a pass; a FAIL would have failed the job.
- Local run, for comparison: ZAP 2.17.1, 2026-01-01, 6 URLs, 8 instances over 4 rules
  (`evidence/zap-local-passive-scan.json`).

| Rule ID | Alert | Risk | Evidence I reproduced | Decision | Reason and next action |
|---|---|---|---|---|---|
| 10021 | X-Content-Type-Options Header Missing | - | `curl -I http://localhost:3000/` shows `X-Content-Type-Options: nosniff`. On the seeded-fault pull request (#3) where the header was removed, the scan printed `FAIL-NEW: X-Content-Type-Options Header Missing [10021] x 5` and exited 1 | **FAIL** | Verified true positive when the header is absent: without it a browser may sniff a content type and execute what it should not. It is present in `app/server.js`, so the rule is pinned to FAIL: a regression blocks the merge instead of quietly warning. Proven both ways - red on #3, PASS on main. |
| 10038 | Content Security Policy (CSP) Header Not Set | Medium (High) | `curl -I http://localhost:3000/` lists `X-Frame-Options`, `Referrer-Policy` and `X-Content-Type-Options` and no `Content-Security-Policy` line. 4 instances in the CI report | WARN - true positive, open defect SHOP-102 | The header really is missing on the four pages. It is not a quick edit: the pages are served by Express with an external script, so a CSP has to go in report-only first, be read, then enforced. Next action: SHOP-102, report-only phase. |
| 10055 | CSP: Failure to Define Directive with No Fallback | Medium (High) | `curl -I http://localhost:3000/robots.txt` returns 404 with `Content-Security-Policy: default-src 'none'`, which has no `frame-ancestors`, `form-action` or `base-uri`. 2 instances in the CI report, both on the 404 paths | WARN - true positive, open defect SHOP-103 | Express's default 404 handler sets that header itself. Low impact (an error page, not the shop) but real. Next action: SHOP-103, replace the default 404 with our own handler that sets the same headers as the rest of the app, together with SHOP-102. |
| 10202 | Absence of Anti-CSRF Tokens | Medium (Low) | The login form has no hidden token. `curl -i -X POST http://localhost:3000/api/orders -H 'content-type: application/json' -d '{"items":[]}'` returns 401 `authentication required` | **IGNORE** - false positive in this design | There is no cookie session to ride: the API authenticates with a Bearer token the page keeps in `localStorage` and sends explicitly, so a cross-site form post carries no credential, and the form posts JSON, which a plain cross-site HTML form cannot send. If the app ever moves to cookie sessions this decision must be reversed - written in the reason line in `baseline.conf`. |
| 10063 | Permissions Policy Header Not Set | Low (Medium) | `curl -I http://localhost:3000/` shows no `Permissions-Policy` line. 5 instances | WARN - true positive, accepted for now (SHOP-104) | The app uses no browser feature a policy would restrict (no camera, microphone, geolocation), so the risk today is small; it is still a missing header and it is recorded as a defect with an owner rather than ignored. Next action: add `Permissions-Policy` in the same change as SHOP-102. |
| 90004 | Cross-Origin-Embedder-Policy / Cross-Origin-Opener-Policy / Cross-Origin-Resource-Policy Header Missing or Invalid | Low (Medium) | `curl -I http://localhost:3000/` shows none of the three headers. 3, 3 and 4 instances | WARN - true positive, accepted for now | The three Cross-Origin-* headers matter when a page embeds untrusted cross-origin resources or needs `SharedArrayBuffer`; this shop does neither. They are recorded as one decision: revisit if the shop ever embeds third-party content. |
| 10049 | Storable and Cacheable / Storable but Non-Cacheable / Non-Storable Content | Informational | The three variants cover `/`, `/styles.css`, `/shop.js`, the HTML pages and the API responses; `curl -I` shows `Cache-Control: public, max-age=0` on the static files | **IGNORE** - informational | Nothing to fix: the static assets are meant to be cacheable, the API responses are not cached, and the report is describing Express's default behaviour. Revisit only if a CDN is added. |
| 10111 | Authentication Request Identified | Informational (High) | The report points at the login form and `POST /api/auth/login`; `curl -i -X POST .../api/auth/login` with the test account returns a token | **IGNORE** - informational | ZAP is telling us the app has a login. That is the feature. |

## What the first scan found that is already fixed

The first local scan reported **10024, Information Disclosure - Sensitive Information in URL**, twice,
against `/login.html?email=zaproxy%40example.com&password=ZAP`. It was a true positive: the login form
had no `method`, so it defaulted to GET and the spider submitted the credentials in the query string -
in the browser history, the access log and any proxy in between. The form now has `method="post"` with
`action="/api/auth/login"`, and neither the local re-scan nor the CI run reports 10024. That is the
kind of finding triage exists for: found, verified, fixed, re-scanned.

## Decisions that are not mine to make alone

Nothing in this file is an "accepted risk" that needs the owner's approval. SHOP-102, SHOP-103 and
SHOP-104 are open defects with a next action, and the two IGNORE rows are a false positive in the
current design and an informational fingerprint, not a risk someone chose to carry.

## Rerun recipe

```bash
# local, Docker installed
docker run --rm -v "$PWD/zap:/zap/wrk/:rw" --add-host=host.docker.internal:host-gateway \
  ghcr.io/zaproxy/zaproxy:stable zap-baseline.py \
  -t http://host.docker.internal:3000 -c baseline.conf -J out/zap-report.json -r out/zap-report.html
```
