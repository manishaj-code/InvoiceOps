# 20 – Security Design

## Authentication
- **Self-registration** (`POST /auth/signup`) is open to anyone who can reach the API. It always creates a new organization, so it never grants access to existing data; role and organization id are not accepted from the client. It is rate limited, but there is no email verification, and a used email is reported (409), so registration reveals whether an address has an account. Before a public deployment with live AWS credentials, restrict or disable this route: every new account can spend OCR/AI calls.
argon2id password hashes; JWT (HS256, secret ≥32 bytes from env, `JWT_EXPIRES_IN` default 1h, claims: sub, orgId, role, jti). Login throttled; generic error messages; account lockout after repeated failures (5 within 15 min of each other, tracked by `User.failedLogins/lastFailedLoginAt`, 15 min cooldown; a locked account gets the same generic error). Changing a password does not revoke tokens already issued (POC limitation). Logout is client-side token discard + audit; the web app keeps the access token in `sessionStorage` (survives reload, ends with the tab; readable by script, so no untrusted HTML is ever rendered); no refresh tokens in POC (documented limitation; tokens short-lived).

## Authorization
`JwtAuthGuard` → `RolesGuard` (decorator `@Roles(...)`) → `OrgContext` (from token, re-verified against `OrganizationMember` row, so deactivated users/role changes take effect within one request cycle by DB check at guard). Every service method requires `orgId` and every Prisma query includes it (via `TenantPrisma`); cross-org ids return 404. Lint/test asserts no controller reads `organizationId` from body/query.

## Document security
- Private Supabase bucket; no public URLs. Access via NestJS streaming endpoint (preferred) or signed URL (TTL ≤ 60 s) issued only after org-ownership check; signed URLs never logged.
- Upload: size limit, extension + MIME + **magic-byte** verification (PDF `%PDF-`, JPEG `FFD8FF`, PNG `89504E47`), reject encrypted/JS-containing PDFs where detectable, filename sanitised, storage key server-generated (no user path).
- S3 staging: private, SSE, block public access, lifecycle expiry, scoped IAM; deleted after success.
- Supabase service-role key only in backend env; never in browser, never logged.

## Internal service
`X-Internal-Secret` (≥32 random bytes, constant-time comparison), rotation procedure documented (dual-secret acceptance window), network-internal only, request timeouts, request size cap, no CORS. AWS credentials only in AI service env (IAM role in deployment).

## LLM / prompt injection
See 12: fixed instruction, untrusted data framing, schema + grounding checks, no tool use, no network access for the model, outputs never executed.

## Input & transport
DTO validation (whitelist, forbid unknown), parameterised queries via Prisma, CSV formula-injection neutralisation on exports (prefix `'` for cells starting `= + - @`), helmet headers, CORS allow-list, HTTPS required in deployed environments, `Content-Security-Policy` for SPA.

## Rate limiting
Global 300 req/min/IP, login 5/min, own-password change 10/min, upload 20/min/user (keyed by access token). Counters are in memory, per instance.

## Audit & logging
Append-only AuditLog; structured logs with requestId; redaction of `Authorization`, secrets, signed URLs; no raw invoice contents in logs.

## Email intake
- Off unless `ALLOW_EMAIL_INTAKE=yes`: the routes answer 404, nothing is polled and no role is given `email.manage`.
- Mailbox passwords are the one secret stored in the database: AES-256-GCM with the organisation id as additional data, key `EMAIL_INTAKE_ENCRYPTION_KEY` from `.env`. Write-only in the API; never logged or audited.
- The server connects to a host an administrator types, and anyone can sign up as one, so only public addresses are accepted (checked, then connected by that address), ports 993 and 143 only, TLS certificates always verified, and errors are fixed text.
- Email content is untrusted: the body is never read, subject, sender and file names are stored as text, attachments pass the same checks as uploads. The From address can be forged, so the allowed-sender list only reduces noise; unknown senders and DMARC failures are held, and approval stays manual.

## Secrets
`.env` git-ignored; `.env.example` placeholders only; startup validation fails fast on missing/weak secrets (production mode).

## Database
Server-side role: least privilege where practical (separate migration role via `DIRECT_URL`); document that Prisma bypasses Supabase RLS when using privileged credentials; RLS is enabled with no policies on every table so Supabase's REST roles are denied; tenant isolation remains an application-layer control (policy-based RLS would require tested session claims).

## Verification and accepted findings (session 9A)
- `test/security.int-spec.ts` lists every route with its capability and fails when the API serves a route that is not listed.
- `node scripts/secret-scan.mjs` looks for `.env` secret values in the frontend bundle, tracked files and logs.
- `pip-audit`: no known vulnerabilities (runtime requirements). `npm audit`: 6 high, 24 moderate; every fix needs a major version change, so none was applied. High: `prisma`/`@prisma/config`/`deepmerge-ts`/`effect` (configuration loading in the Prisma tooling, no request input), `exceljs`/`unzipper` (ZIP extraction is used only to read workbooks; the app only writes them). Re-check before any public deployment.
- Uploads are never unpacked or rendered on the server, so a compressed "bomb" inside a PDF is bounded by the size limit; page parsing happens in Textract and the browser.
- Encrypted or scripted PDF detection is a byte scan and cannot see inside compressed object streams.
## Data handling & retention (assumptions)
Invoice contents are sent to AWS Textract/Bedrock in the configured region (AWS states it does not use Textract/Bedrock customer content to train models per service terms—**verify current terms before client commitments**). Staging objects removed after processing; originals retained until org deletion; audit logs retained ≥ 7 years suggested, POC indefinite.

## Threat table (abridged)
IDOR across orgs → org-scoped queries + tests · Malicious upload → magic bytes, size, no execution, Textract only parses · Prompt injection → above · Replay of approve → idempotency/version · Double allocation → row locks + checks · CSV injection → neutralised exports · SSRF → no user-supplied URLs fetched; the one user-supplied server name (mailbox host) is limited to public addresses and mail ports.
