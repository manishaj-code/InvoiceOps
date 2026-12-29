# Phase 9 – Testing, demo, final verification (sessions 9A, 9B, 9C)

## Session 9A – Test completion & security
**Read:** docs/22, 23, 20, 21.
**Deliverables**
1. Gap audit: map every TC-* in docs/23 to an automated test; implement missing ones. Coverage report (backend, ai, frontend) — report actual numbers.
2. Security suite: RBAC matrix test generated from `permissions.ts` (every endpoint × role), cross-org isolation for **invoice, vendor, payment, document, bank transaction, report endpoints** (criterion 15), JWT tampering/expiry, upload attacks (EXE renamed, oversize, zip bomb-ish PDF header), private storage (direct URL denied), internal AI endpoint without secret, rate limits, CSV injection, secret-leak grep (`SUPABASE`, `AWS_SECRET`, `JWT_SECRET` not in frontend bundle or logs), dependency audit (`npm audit`, `pip-audit` if available) with findings recorded.
3. Fix defects found (write regression tests). `npm run verify` green.
4. Carried from 3B: one `verify` run got a 500 from `GET /dashboard/summary` in `dashboard.int-spec.ts` (passed on re-run, cause not logged). Make integration tests print server errors, then find the cause or show it does not recur.
5. Carried from 3B: in the deployed setup, measure invoice list and upload request times (3-7 s locally against the remote database).
6. Carried from the signup work: `POST /auth/signup` is open (rate limited only, no email verification, a used email is reported). Before any public deployment, decide with the client whether to disable or restrict it (docs/20).
7. Carried from 8B: the invoice page and review queue label the original of a confirmed duplicate pair "Duplicate" too, although it can be approved. Label only the newer copy, or word it so the two differ (`invoice.duplicates` counts both directions).
**Verification:** paste summary counts of tests run/passed/failed.

## Session 9B – E2E, live smoke, docs sync
**Read:** docs/14-step script in docs/27, docs/24.
**Deliverables**
0. Carried from 9A: there was no deployed setup, so measure invoice list and upload request times here (3-7 s locally against the remote database). Ask the client whether to disable or restrict open signup before any public deployment (still undecided; docs/20). Playwright E2E (TC-E2E-01) is the only TC case without an automated test.
1. Playwright E2E for the 25-step demo on the demo adapter (Accountant → Approver flows), deterministic reset via `seed:reset`. Record pass/fail honestly.
2. `scripts/live_smoke.py`: STS identity, S3 put/delete, Textract start/get on a sample, Bedrock invoke on a tiny text prompt, DB + Storage check. If AWS creds present in `.env`, run it, then run the pipeline live with real sample PDFs and (small) labelled set → per-field exact-match numbers with set size and limitations (docs/04 accuracy reporting). If absent, record "not live-verified" — never simulate.
3. Update docs to actual implementation: 05, 06 (pinned versions), 09 (real routes), 12, 24, 25, 26 (user guide with screenshots optional), 27 (honesty panel with real statuses), 29 (traceability statuses), 30.
   Carried from 4D: with live credentials, run Textract on a rotated PDF page (and a rotated scan) and check in the viewer that highlights land on the text (docs/18).
   Carried from 5A: the two fictional GSTINs in `database/seed/dataset.ts` (also printed on the demo PDFs and in the Textract fixtures) have wrong check characters, so every demo GST invoice shows a T003 warning. Either correct them everywhere (29AAAAA0000A1ZY, 27BBBBB1111B1ZN, then `gen:demo-assets` and the fixtures) or keep them and say so in the demo script.
4. `docker compose up --build`: all three images build, health endpoints respond, frontend loads (not yet run as of 1B: no Docker daemon). In the nginx container also open a PDF invoice: the `.mjs` MIME type and `/pdfjs/` assets added in 3C have only been checked on `vite preview`.
**Verification:** E2E run output; live smoke output or explicit "not run (no credentials)".

## Session 9C – Final verification report
**Deliverables:** `docs/final-verification-report.md`: P0/P1/P2 table (each item with status: Implemented & Tested / Implemented but Not Live-Verified / Demo-Only / Planned / Not Implemented), 17 acceptance criteria (master §18) each with evidence (test name/command/output) or honest gap, test totals, coverage, security findings, performance observations, accuracy measurement or "not measured", known limitations, deviations from master prompt (e.g. none/with reasons), demo readiness checklist. Requirements audit against `progress-tracker.md` coverage table; any gap → fix now or list. Final `git tag v0.1-poc`.
**Rule:** do not claim production readiness; do not claim untested items.
**Carried from 9B (list as open items in the report unless done):**
- `docker compose up --build` still not run (no Docker daemon): images, container health, nginx `.mjs`/`/pdfjs/` serving unverified.
- Live run covered only the 7 generated PDFs. Rotated-page and scanned-document highlight check (carried from 4D) not done; TC-E2E-02 (25 steps against live AWS) not done.
- Request times were measured only against the remote database from the development machine; no deployed setup exists.
- Open sign-up: client decision still pending (docs/20, docs/30 item 14).
- The corrected demo GSTINs are in the seed code, but `npm run seed` was not re-run on the `public` schema, so vendors there still carry the old values until it is (idempotent; `seed:reset` removes the walkthrough data too).
- The walkthroughs left extra demo uploads in `public` (7 from `live:accuracy`, 3 NFC copies from the timing check); `npm run seed:reset` removes them.
- `npm run test:e2e` is not part of `npm run verify` (needs a build, Chrome/Edge and about 4 minutes); report its last result separately.
