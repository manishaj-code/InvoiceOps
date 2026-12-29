# Phase 3 – Invoice management (sessions 3A, 3B, 3C)

## Session 3A – Backend upload, storage, invoices, jobs
**Read:** contracts §5,7,10; docs/03 (FR-INV), 05 (durable worker), 07 (ProcessingJob/Document), 14 (EXACT_DOCUMENT at upload), 17 (state), 20 (document security).
**Entry check:** 2C green; seeded invoices visible via DB.
**Deliverables**
1. `storage` module: `StorageService` interface (`put`, `get stream`, `signedUrl(ttl≤60s)`, `delete`) with `SupabaseStorageDriver` (service-role/secret key, server-side, private bucket, org-prefixed keys `org/{orgId}/invoices/{invoiceId}/{sha256}`) — verify bucket exists/private at boot health; never log signed URLs.
2. `POST /invoices/upload` (multipart `files[]`, ≤MAX_UPLOAD_MB, ≤20 files): magic-byte + size + extension validation, SHA-256, sanitised filename, store, **transaction**: Invoice(UPLOADED→QUEUED), InvoiceDocument, ProcessingJob(PENDING, jobToken), audit `invoice.upload` + `invoice.process_queued`; EXACT_DOCUMENT duplicate check at upload (creates DuplicateDetection PENDING + response warning; file still stored). Per-file result array (partial success allowed).
3. `GET /invoices` (search `q` on number/vendor/filename, filters: display status, processing/review/approval/paymentStatus, vendorId, dates, amount range; sort; pagination), `GET /invoices/:id` (all four status fields + derived `displayStatus`, document meta, latest job, counts), `GET /invoices/:id/document` (stream, org check, audit `invoice.document_accessed`), `/document/signed-url`, `GET /invoices/:id/activity` (AuditLog + Approval merged, newest first), `POST /invoices/:id/process` & `/retry` (idempotent: only when FAILED/UPLOADED; creates next attempt job), `invoiceDisplayStatus()` (already in `invoices/display-status.ts` since 2C – reuse) + `InvoiceStateService` (transition table from docs/17 for processing/review/approval; throws INVALID_STATE_TRANSITION).
   Seeded demo invoices have no `InvoiceDocument` (including the UPLOADED and FAILED ones): detail shows "Demo seed record – no document", and document, signed-url, process and retry return a clear 4xx for them. `seed:reset` deletes document rows but not storage objects: extend it to remove the demo organization's objects.
4. Job engine skeleton `extraction/worker`: scheduler loop (`WORKER_ENABLED`), `claimJobs()` using `UPDATE … FOR UPDATE SKIP LOCKED` raw SQL, lease/heartbeat, backoff helper, stage dispatcher with **handlers registered per stage** (this session registers no-op handlers that mark job `WAITING` with `lastError='PIPELINE_NOT_IMPLEMENTED'`; 4B replaces them). Tests for claim exclusivity (two concurrent claimers), lease expiry reclaim, backoff math.
5. Tests: upload validation matrix (bad magic, oversize, wrong ext, empty), duplicate checksum, org isolation on list/detail/document/process, state transitions, audit entries.
**Verification:** `npm run test:backend`; manual upload of `demo/invoices/*.pdf` via curl; object visible in Supabase bucket via a check script (private: unauthenticated URL → denied); paste results.

## Session 3B – Frontend invoice list + upload
**Read:** docs/19 (screens 3,4), contracts §7.
**From 3A:** API shapes are in docs/09. Upload field name is `files[]`; the response is 200 with a per-file result array. `invoice.upload` gates the upload page and bulk retry needs `invoice.process`.
**Deliverables:** Invoice List page (table, search, filter chips/popover, sort, pagination, status badges using the four fields + derived status, row click → detail, bulk retry of FAILED), Upload page (drag-drop, multi-file, client-side type/size checks, real upload progress via XHR/fetch streams, per-file result incl. duplicate warning, link to invoice), TanStack Query hooks (`features/invoices/api.ts`), Zod schemas, empty/error/loading states, a11y.
Also delivered: `GET /invoices/upload-limits` (the browser check follows the server's `MAX_UPLOAD_MB`); one upload request per file, sequential, over XHR for progress.
**Verification:** component tests (filters → query params, upload validation), `npm run build`, manual upload through UI against real backend (record).

## Session 3C – Invoice detail shell, PDF viewer, processing status
**Read:** docs/18, 19 (screen 6/7/5).
**Deliverables**
1. Invoice Details layout per screenshot: header (back, filename, chips for processing/review/validation/approval/payment/duplicate/provider mode, action buttons rendered **only if backend endpoint exists** – Approve/Submit/Record payment appear in later sessions), split panel responsive, tabs **Extracted fields / Line items / Activity / Confidence** (Activity fully wired now; others show proper empty state "Not extracted yet" until 4D).
2. `DocumentViewer` component: pdf.js render of authorized stream (fetch blob with token), page nav, zoom −/+/fit, download, image support, **overlay layer API** `<HighlightLayer boxes={[{page,bbox,label,active}]}>` with the coordinate conversion util `bboxToPixels()` (+ unit tests at zoom 0.5/1/2, rotation) – used by 4D.
3. Processing Status panel/page: stage timeline from job (`GET /invoices/:id` latest job + `GET /invoices/:id/job`—add this endpoint in this session if missing, backend change allowed and tested), retry button (permission + state aware), live/demo indicator, error text, polling while PROCESSING (TanStack refetchInterval).
4. Lazy-load route pages so the main frontend chunk is under 500 kB (it was 625 kB at 1B; pdf.js and Recharts must stay out of it).
**Verification:** component tests for viewer util and status timeline; manual: upload → open detail → see PDF render and activity; `npm run build`.
