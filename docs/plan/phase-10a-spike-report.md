# Phase 10A - Feasibility spike report (non-AWS mode)

Date 2026-12-22. Design: `docs/31-non-aws-processing-mode.md`. **Result: library checks pass; recommendation is GO for pdfplumber + pypdfium2, CONDITIONAL GO for RapidOCR, final decision at checkpoint G1.** Nothing in the repository was changed by the spike except documentation; no project dependency file, no migration, no commit.

## How it was run
- Throw-away virtual environment at `%TEMP%\claude\...\scratchpad\spike\venv` (outside the repo), Python 3.13.5, Windows 11, Intel i5-8265U (8 logical CPUs), 7.9 GB RAM. This is a modest laptop, so timings are conservative.
- Samples: the 7 generated demo PDFs in `demo/invoices` (read only). Scans and photos were **simulated in memory** (render, rotate, blur, noise). Nothing was written to the repository. Scripts live only in the scratchpad.
- Every no-disk claim was checked with a Python audit hook (`sys.addaudithook`) armed **before** the libraries were imported. A positive control (a real `tempfile.mkstemp`) proved the hook fires.

## Resolved packages (candidate `requirements-local.txt`)
| Package | Version | Role |
|---|---|---|
| pdfplumber | 0.11.11 | text layer, word boxes |
| pdfminer.six | 20260107 | pdfplumber dependency (pulls `cryptography` 51.0.1, `cffi`) |
| pypdfium2 | 5.16.0 | render pages from bytes |
| Pillow | 13.0.0 | image decode / header size |
| rapidocr-onnxruntime | 1.2.3 | OCR; models bundled in the wheel |
| onnxruntime | 1.32.0 | OCR runtime |
| numpy | 2.5.5 | arrays |
| opencv-python | 5.1.0.95 | required by rapidocr-onnxruntime (see risk 3) |
| shapely 2.2.0, pyclipper 1.4.0, PyYAML 6.0.5, protobuf 7.37.1, flatbuffers, six | | OCR dependencies |
Installed size 313 MB including pip (largest: `cv2` 126 MB, `onnxruntime` 52 MB, `numpy` 31 MB + 20 MB libs, `PIL` 15 MB, `rapidocr_onnxruntime` 13 MB of which the three ONNX models are 2.3 + 10.2 + 0.6 MB). Licences were **not** checked in the spike; confirm before adoption.
Rejected during resolution: `rapidocr` 3.x pulls `requests`, i.e. it fetches models at runtime, which is not acceptable.

## Results by check
| # | Check | Result |
|---|---|---|
| S1 | pdfplumber from `BytesIO` | PASS: pages, words and boxes read (73 words on a one-page invoice, 0.02 s); no file opened |
| S2 | pypdfium2 render from bytes | PASS: 200 DPI A4 = 2339x1653x3 = 11.6 MB array in 0.01 s; 150 DPI = 6.5 MB |
| S3 | RapidOCR from a numpy array | PASS: line boxes and scores 0.8-0.93 on clean pages; about 3-4 s per page at 200 DPI; init 0.55 s, imports 2.5 s |
| S4 | No runtime download | PASS: ran with `socket.connect` and `getaddrinfo` blocked; models loaded from the wheel; audit hook saw 0 network events |
| S5 | No disk writes | PASS: 0 write-mode opens, 0 `tempfile.*` events during import, model load, PDF read, render and OCR (parent and child) |
| S6 | Starlette upload spool | CONFIRMED: multipart uploads of 500 KB create no temp file, **2 MB and 9 MB create one** (`tempfile.mkstemp` + write). The raw-body route created none at 500 KB, 2 MB or 9 MB. Decision stands: local route uses the raw body |
| S7 | Child process, pipe, kill | PASS under real uvicorn: OCR in a spawned child over `multiprocessing.Pipe` returned 30 lines (5.2 s total, about 1-2 s spawn and import overhead over 4.0 s warm), child audit hook 0 events; a hung child was killed at the 3 s budget (3.16 s) and was not alive afterwards; when the client gave up after 2 s the server detected the disconnect and killed the child (no live child left) |
| S8 | Wheels for Python 3.13 | PASS: all packages resolve as binary wheels on Windows (`win_amd64`) and `manylinux2014_x86_64` (dry-run). Docker was not run (no daemon) |
| S9 | Speed and memory | see below |
| S10 | Robustness | see below |

### S9 measurements (this laptop)
| Case | Time | Peak RSS |
|---|---|---|
| 10 pages at 150 DPI | 15.1 s (1.5 s/page) | 539 MB |
| 10 pages at 200 DPI | 21.7 s (2.2 s/page) | 856 MB |
| 9.0 MB image-only PDF, 1 page, 200 DPI | 3.9 s (pdfplumber found 0 words, so OCR is needed) | 941 MB |
| 12-megapixel photo (4000x3000) | 11.4 s | **1994 MB** |
Memory grows with page count in one process and is released only when the process exits, which is a second reason to run each extraction in a child process.

OCR word recall against each PDF's own text layer (7 demo PDFs, 499 tokens, exact match, multiset; indicative only because the pages are clean and synthetic):
| Render DPI | All tokens | Numeric tokens | Time |
|---|---|---|---|
| 100 | 96.6% | 93.2% | 17.4 s |
| 150 | 80.8% | 76.3% | 20.5 s |
| 200 | **98.0%** | **93.2%** | 28.9 s |
The 150 DPI drop is unexplained and shows accuracy is not monotonic in DPI. Even on clean pages about 7% of numeric tokens were not read exactly, so OCR-derived amounts must always be reviewed.

### S10 results
- **Rotated page (`/Rotate 90`):** pdfplumber reports the rotated page size (842x595) and word coordinates in that frame; on the one sample the vertical position matched the OCR box (0.672 vs 0.672) and the horizontal span was consistent. pdfplumber splits vertically printed text into single characters. One sample only; photographed rotation is untested.
- **Truncated, random and header-only files:** clean exceptions (`PdfminerException`, `PdfiumError`), mappable to `LOCAL_UNREADABLE_DOCUMENT`.
- **Encrypted PDF:** `PDFPasswordIncorrect` (pdfplumber) and "Incorrect password" (pdfium): a distinct, user-actionable message is possible.
- **Decompression bomb:** a 12000x12000 PNG is 168 KB on the wire but 144 MP; Pillow reads the size from the header without decoding, so a pixel cap can reject it before any decode (Pillow's own limit only warns at 89 MP).

## Recommended defaults (for approval at G1)
| Setting | Proposed | Evidence |
|---|---|---|
| `LOCAL_MAX_PAGES` | 10 (keep) | 22 s on a slow laptop |
| `LOCAL_EXTRACT_TIMEOUT_SECONDS` | 120 (keep) | about 5x headroom here; includes 1-2 s child start-up |
| `LOCAL_MAX_CONCURRENCY` | **1** (not 2) | about 0.9 GB per 10-page extraction; raise only with about 1 GB per slot |
| `LOCAL_RENDER_DPI` | 200, to be re-tested in 10E on a larger set | best recall; memory cost noted |
| `LOCAL_MAX_IMAGE_PIXELS` | reject above 40 MP by header; the 12 MP photo needs a downscale to a bounded long side (about 2500 px; normalised boxes are unaffected) before OCR | the 12 MP case reached about 2 GB; the downscale effect on accuracy is **untested** and must be measured in 10E |

## Design amendments required by the findings (applied in docs/31)
1. **Busy and in-progress are not errors.** The runner counts every retryable failure against `maxAttempts` (then DEAD), while a `wait` outcome resets the count. The start stage therefore maps `LOCAL_BUSY` and `LOCAL_IN_PROGRESS` to `{type:'wait'}`, not to a thrown error.
2. **Per-page text-layer decision:** a page with no extractable words (the image-only PDF returned 0) goes to OCR; pages with a text layer do not.
3. Image input is size-checked from its header and downscaled before OCR; a hard pixel cap rejects bombs.
4. Default concurrency 1.

## Entry audit of existing behaviour (read in code; tests arrive in 10C)
1. **Retry:** `invoice-processing.service.ts` accepts `retry` only for FAILED invoices, creates attempt n+1 with a new job (new `jobToken`); `StartTextractStage` re-reads the original from Supabase Storage on every run. Confirmed in code, not yet executed for local mode.
2. **PERSIST idempotency:** fields, lines and taxes are deleted and recreated inside one transaction per run, so a rerun leaves one set of rows (`extraction-persistence.service.ts` lines 59-104).
3. **Null confidence (decision needed at G4):** `field-builder.ts` does not treat a null confidence as uncertain (only a null value, an ambiguous parse, or a score below `confidenceLow`). But validation rule **R001** (`validation/rules/review.ts`) raises a WARNING "no confidence was reported" for every **mandatory** field whose confidence is null. Digital-PDF text has no confidence by design, so every locally extracted digital PDF would raise R001 warnings for all its mandatory fields. Options: (a) accept the noise; (b) add an optional provenance attribute on `ExpenseField` (for example `origin: TEXT_LAYER | OCR`, backward-compatible) so R001 treats exact text-layer values as reported and still flags OCR values and ambiguous mappings. Recommendation: (b), decided at G4.

## Limits of this spike (not proven)
- Only 7 clean synthetic PDFs. The "faded scan" demo PDF has a text layer (70 words), so it is not a true scan. Scans and photos were simulated; no real photographs, skewed pages, stamps, handwriting, other scripts or low-resolution faxes were tested. The bundled OCR models are the Chinese-and-English PP-OCRv3 set; other scripts are untested.
- Linux/Docker was not run: wheels resolve, but the image build and runtime (including the OpenCV GUI-library question below) are unverified.
- Per-field extraction accuracy was not measured (that is 10D-10F); recall above is token-level OCR only.
- Memory was sampled at 50 ms; spikes between samples are possible.

## Risks recorded
1. Memory per extraction (0.5-2 GB) limits concurrency and container sizing.
2. About 7% of numeric tokens misread on clean pages: OCR values need review; digital PDFs avoid this through the text layer.
3. `rapidocr-onnxruntime` depends on full `opencv-python` (126 MB). On slim Linux images it may need `libGL`; the alternative is `opencv-python-headless` installed without the OCR package's metadata dependency. Verify in a container build before adoption.
4. `rapidocr-onnxruntime` 1.2.3 is an older release with PP-OCRv3 models; no alternative engine was compared.
5. Licences not verified.

## Decision requested (G1)
1. Approve adding `pdfplumber` + `pypdfium2` and the RapidOCR ONNX package (or tell me to compare another engine first).
2. Approve the defaults above (concurrency 1; DPI 200 pending 10E; pixel cap and downscale).
3. Approve the design amendments (busy => `wait`; per-page text-layer decision).
4. Confirm the null-confidence option for G4 (recommendation b), or defer it.
