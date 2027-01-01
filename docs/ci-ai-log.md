# AI-assisted review log

How AI was used in this project: as a suggester that produces a claim, never as a judge. I classified
each failure myself first, pasted no secret and no internal data, and verified every suggestion with a
rerun, a log line or the official documentation. Minutes are counted, not estimated afterwards.

Two interactions are recorded here; the second one is a suggestion I rejected.

---

## Interaction 1 - "let the k6 step fail softly so the pipeline stays green"

- **The claim.** When the k6 job went red on a threshold, the suggestion was to add
  `continue-on-error: true` to the k6 step, so the workflow keeps running and the quality gate can
  still be green while the performance problem is fixed later.
- **How I verified it.** I read what `continue-on-error` does to `needs.<job>.result` in the GitHub
  Actions documentation (a step that continues on error marks the job as successful), then ran the
  seeded threshold locally with and without the flag. With the flag, k6 still exits 99 but the job
  reports success, so `quality-gate` - which only looks at job results - sees `success` and the merge
  is allowed.
- **Result: rejected.** It hides exactly the failure the gate exists to catch. The gate's rule is that
  `success` is the only accepted result, and a performance regression is a real failure. What I did
  instead: keep the step failing, and write the ZAP WARN decision in `docs/pipeline-plan.md` for the
  one case where a non-zero exit is deliberately allowed (ZAP exit 2), because there the exit code
  means "alerts to triage", not "a pinned rule matched".
- **Minutes:** about 12 with the AI, about 6 without it (the documentation page was one search away).
  **Reruns:** 2 (seeded threshold with the flag, seeded threshold without it).

---

## Interaction 2 - "pin the ZAP action and the PostgreSQL image to `latest`"

- **The claim.** To avoid version drift, use `postgres:latest` and `ghcr.io/zaproxy/zaproxy:latest`,
  so the pipeline always gets the newest fixes.
- **How I verified it.** I checked the image tags that actually exist and what `latest` resolves to
  today, and re-read the requirement in the brief: the database image must be a pinned version, not
  `latest`. I also ran the app against PostgreSQL 16.2 locally, which is the version the schema and
  the seed script are verified on.
- **Result: rejected.** `latest` moves the database and the scanner under the pipeline without a
  commit to point at, so a red run could not be reproduced tomorrow. The workflow pins
  `postgres:16.2`, and the ZAP image is `ghcr.io/zaproxy/zaproxy:stable`, the tag the ZAP project
  documents for the baseline scan, not a floating `latest`.
- **Minutes:** about 8 with the AI, about 4 without it. **Reruns:** 1 (the full suite against the
  pinned local database, to confirm the version is the one the schema was written for).

---

## What was not given to the AI

No secret value, no `DATABASE_URL` with a password, no test-account credentials and no full CI log
without redaction. Where a log excerpt was used, the host, the port and the variable values were
replaced with placeholders first.
