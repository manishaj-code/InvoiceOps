# 11 – UI Testing and Acceptance Criteria

Existing safety net (tracker): frontend Vitest 128 tests (Testing Library, jsdom), Playwright demo script (`e2e/demo-script.e2e.ts`, 25 steps), backend unit/e2e/integration, AI service tests; gate = `npm run verify`. The redesign adds tests; it never removes or weakens existing ones (CLAUDE.md §10). Claims of success require executed commands with real output.

## 1. Test layers

| Layer | Tool | What it proves | When |
|---|---|---|---|
| Unit (pure) | Vitest | selectors/mappers: `StatusChip` tone map covers every generated enum; `LifecycleStepper` derivation; `AttentionList` selector; `approvalBlockers`; `useDateRangePresets`; `useUrlState`; contrast ratios | R0, R3, R5 |
| Component | Vitest + Testing Library | roles, names, keyboard, states of each new component (`DataTable`, `FilterBar`, `FileDropZone`, `Combobox`, `CommandPalette`, `ConfirmDialog`) | with each component |
| Feature | Vitest + MSW-style `fetch` mocks (as in existing `test-utils.tsx`) | page behaviour against mocked envelopes: URL params, mutations send the right payloads/headers, permission variants | each phase |
| End-to-end | Playwright (`e2e/`) | real browser, real backend with demo adapter: the 25-step demo + new responsive/a11y specs | R4, R5, R8, R10 |
| Visual | Playwright screenshots | no unintended layout regressions; before/after evidence for reviewers (not pixel-diff gating at first; gating after R10 with a tolerance) | R0 baseline, every phase |
| Accessibility | `@axe-core/playwright` (if D2 approved) + manual keyboard/screen-reader checklist | WCAG 2.2 AA for the covered rules | R10, spot-checks earlier |
| Performance | `vite build` size report, Lighthouse-style manual check on dashboard + detail | no large regressions | R0 baseline, R10 |

## 2. Cross-cutting acceptance criteria (apply to every phase)

**Functional**
- F1 Every route in doc 01 §2 still loads for the roles that may open it, and shows the 403 screen for those that may not.
- F2 Every button/menu item calls a real endpoint or navigates; none are decorative (docs/19).
- F3 Mutations send identical request bodies, `Idempotency-Key` and `version` as before (asserted against the mocked `fetch` in the existing feature tests).
- F4 Money is shown only through `formatMoney`/`Money`; no `parseFloat`, `Number()` of amounts for arithmetic, or `toFixed` appear in changed files (grep gate in R10 and per phase).
- F5 URL-backed state round-trips (reload and back/forward restore filters, sort, page).
- F6 Permissions: UI hides/disables per capability; Approver, Accountant, Admin fixtures each tested on the pages whose content differs.
- F7 Demo/seed and demo-AI labelling present wherever `isDemo` / `providerMode==='DEMO'` is true.

**Visual**
- V1 Only design tokens are used for colour (no raw hex or Tailwind palette colours in feature code; lint rule or grep gate allows `StatusChip`/tokens only).
- V2 Typography follows doc 05; Inter loads from the bundle (no external request in the network log).
- V3 Every list/detail page uses the shared `PageHeader`, `EmptyState`, `PageSkeleton`, `ErrorState`.
- V4 No clipped text, overlapping elements or horizontal page scroll at the five viewports (doc 09 §6).

**Interaction**
- I1 Every async view has loading, empty, error states (doc 08 §1) covered by a test per page.
- I2 Confirmation dialogs exist for every action in doc 08 §3; required reasons block submission when empty.
- I3 Disabled actions explain why (tooltip + inline) when the reason is known.

**Accessibility**
- A1 All interactive elements keyboard reachable with visible focus; no keyboard traps; dialogs/sheets/palette trap and restore focus.
- A2 Every control has an accessible name; icon-only buttons have tooltips; tables have captions or `aria-label`; chips are text+icon.
- A3 Contrast ≥ 4.5:1 text / 3:1 UI (script-verified for tokens, axe for rendered pages).
- A4 `prefers-reduced-motion` disables non-essential animation.
- A5 Status/progress/results announced via `role=status`/`alert`/`aria-live` as today.

**Performance**
- P1 Initial JS for the login route does not grow by more than 10 % vs the R0 baseline; chart and PDF chunks stay lazy.
- P2 No request storms: palette and search abort superseded requests; list polling only while rows are in progress; intervals cleared on unmount (fake-timer tests).

## 3. Phase acceptance (measurable), summarised from doc 10

| Phase | Must pass |
|---|---|
| R0 | build; 128 existing tests green; new component tests; contrast test; enum coverage test; baseline screenshots for 19 routes at 1366×768 |
| R1 | shell tests per role (nav items match capability sets exactly); palette tests; `ai-mode-banner` + `routes` tests; keyboard walk (Tab order: skip link → sidebar → top bar → content) |
| R2 | `signup`, `permission` tests; login/signup keyboard-only; error alerts exposed to AT |
| R3 | `dashboard` tests (+ link targets, error isolation, first-run); chart table parity; Playwright: KPI link → list count equals KPI |
| R4 | `invoice-list`, `upload` tests; polling start/stop test; Playwright: upload 2 PDFs → summary → list shows processing chips → detail |
| R5 | all invoice-detail/extraction/review/approval/document-viewer tests; table-driven primary-action test; Playwright: viewer remains visible while scrolling fields, highlight click switches tab, segregation block message shown |
| R6 | queue tests incl. quick actions and blockers; header badge decrements |
| R7 | `payments`, `allocation-math`, `vendors` tests; sticky summary equals `allocation-math` for a property-style set of inputs |
| R8 | `reconciliation` tests; Playwright: transaction panel visible without scroll; confirm-exact flow; import guard |
| R9 | `reports`, `settings` tests; export request parameters; unsaved-changes guard |
| R10 | `npm run verify` exit 0 with real counts reported; demo script passes; axe: 0 serious/critical on 19 routes; viewport matrix passes |

## 4. Test cases per workflow (new or extended)

| ID | Case | Expected |
|---|---|---|
| T-DASH-1 | Click "Possible duplicates" KPI | URL contains the duplicate filter; list count equals KPI (fixture) |
| T-DASH-2 | Summary fails, trends succeeds | KPI area shows `ErrorState` with retry; charts still render |
| T-DASH-3 | Two currencies | segmented control appears; amounts for each currency are never summed |
| T-LIST-1 | `displayStatus=NEEDS_REVIEW` tab | request has `displayStatus` param; tab `aria-selected` |
| T-LIST-2 | Rows with `QUEUED` | list refetches every 5 s; after all `SUCCEEDED` timer stops |
| T-LIST-3 | Select failed rows → Retry | existing retry request; banner shows `retried`/`failures` |
| T-UP-1 | 3 files: ok, duplicate warning, rejected | per-file chips; summary "1 uploaded · 1 possible duplicate · 1 rejected" (counts are from API results) |
| T-DET-1 | State matrix (processing×review×approval×payment×role×segregation) | primary action and disabled reason equal the doc 06 table |
| T-DET-2 | Click highlight in viewer | tab switches to owning tab, row selected, `aria-current` |
| T-DET-3 | Stale `version` response | stale-write callout; reload action invalidates the detail query |
| T-DET-4 | Approver opens invoice | decision layout; no edit controls; Approve/Reject dialogs as before |
| T-Q-1 | Quick approve | one `POST /invoices/:id/approve` with `Idempotency-Key`, `version`; row removed |
| T-Q-2 | Own submission + segregation on (Accountant/Approver) | Approve disabled with exact reason; Admin sees override note |
| T-PAY-1 | Allocate more than available | blocker shown; summary shows Remaining/Overpayment; no request until fixed |
| T-PAY-2 | Same form submitted twice quickly | one logical request (same idempotency key) |
| T-REC-1 | Select transaction row | panel visible in viewport (E2E bounding box) |
| T-REC-2 | Change mapping after "Check rows" | Import disabled until re-checked (existing guard) |
| T-REC-3 | Confirm suggestion with partial amount | payload contains `amount`; score text equals API |
| T-A11Y-1 | Palette | opens with shortcut, labelled dialog, focus restored on close |
| T-A11Y-2 | Tab through list row | row anchor reachable, Enter opens detail |
| T-RESP-1 | 390 px invoice detail | Document/Data switch; primary action visible without scrolling |
| T-ENV-1 | `isDemo` org | environment strip visible and not permanently dismissible |

## 5. Manual review checklist (each phase, by the reviewer)
1. Compare before/after screenshots at 1366×768 and 390×844.
2. Walk the phase's journeys from doc 02 with the three roles.
3. Keyboard only: reach and operate every control; check focus rings.
4. Zoom 200 % and 400 %: content reflows, nothing lost.
5. Disable network (devtools) and trigger an error: message is understandable and recoverable.
6. Confirm no console errors/warnings.

## 6. Reporting
Each phase handoff lists: commands run with exit codes and counts (e.g. "vitest: N passed"), Playwright runs (spec names, pass/fail), screenshot paths, bundle-size delta, deferred items (also added to the later phase in `docs/plan`). If something was not run it is stated as not run.
