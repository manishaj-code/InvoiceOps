# 05 – Design System

Direction: **"Calm financial control."** A confident navy-and-blue identity (kept from the current brand and docs/19), a very light canvas with white cards, restrained colour used only for meaning (status, risk, money direction), generous whitespace, tabular numerals, and clear hierarchy. Premium comes from consistency and detail, not from decoration. Light theme only; tokens are named semantically so a dark set can be added later without touching components.

Implementation lives in `apps/frontend/src/index.css` (`:root` + `@theme inline`) – the same mechanism used today; no new styling library.

## 1. Colour tokens

### Brand and surfaces
| Token | Value | Use |
|---|---|---|
| `--navy` (existing) | `#0B1F44` | Text, logo, sidebar base |
| `--sidebar` | `#0A1B3D` | Sidebar background |
| `--sidebar-foreground` | `#C9D4EA` | Sidebar text; hover `#FFFFFF` |
| `--sidebar-active` | `rgba(37,99,235,.22)` + accent bar `#60A5FA` | Active nav item |
| `--primary` (existing) | `#1D4ED8` | Primary button, links, active controls |
| `--primary-hover` | `#1E40AF` | Hover/pressed |
| `--primary-soft` | `#EFF6FF` | Selected rows, soft chips (`--accent` today) |
| `--surface` (new) | `#F6F8FB` | App canvas behind cards |
| `--card` (existing) | `#FFFFFF` | Cards, popovers |
| `--border` (existing) | `#E2E8F0` | Dividers, card borders |
| `--border-strong` | `#CBD5E1` | Inputs (`--input` today) |
| `--foreground` (existing) | `#0B1F44` | Body text |
| `--muted-foreground` (existing) | `#526077` | Secondary text (≥4.5:1 on white and on `--surface`) |
| `--ring` (existing) | `#2563EB` at 40 % | Focus ring, 3 px |

### Semantic (each has a solid, a soft background and a readable text colour)
| Meaning | Solid | Soft bg | Text on soft | Icon |
|---|---|---|---|---|
| Success | `#059669` | `#ECFDF5` | `#047857` | `CircleCheck` |
| Warning | `#D97706` | `#FFFBEB` | `#B45309` | `TriangleAlert` |
| Danger | `#DC2626` | `#FEF2F2` | `#B91C1C` | `CircleAlert` |
| Info / in-progress | `#2563EB` | `#EFF6FF` | `#1D4ED8` | `Loader` / `Info` |
| Neutral | `#64748B` | `#F1F5F9` | `#475569` | `Circle` |

Contrast pairs above are design targets; UI-0 adds a script test (`contrast.test.ts`) that computes WCAG ratios for every text/background pair and fails below 4.5:1 (3:1 for ≥18 px or bold ≥14 px). Status is **never colour-only**: every chip has text and an icon (docs/19 rule retained).

### Data-visualisation palette
Sequential single-series: `--chart-1 #2563EB`. Categorical (max 5, order fixed): `#2563EB`, `#0B1F44`, `#0EA5E9`, `#8B5CF6`, `#F59E0B`. **Meaning-bound series use semantic colours** (paid = success, outstanding = warning, exceptions = danger). Gridlines `--border`; axis text 12 px `--muted-foreground`. Every chart keeps its "Table" view for accessibility.

## 2. Typography
- Family: **Inter Variable**, self-hosted via `@fontsource-variable/inter` (imported once in `main.tsx`); fallback `ui-sans-serif, system-ui, 'Segoe UI', sans-serif`. This fixes G1.
- Base size 14 px / 20 px line. `font-feature-settings: 'cv11', 'ss01'` off by default; numbers use `tabular-nums` everywhere money, counts or dates align (class `.num`).

| Style | Size / line | Weight | Use |
|---|---|---|---|
| Display | 30 / 36 | 700 | Auth hero headline, empty-dashboard welcome |
| Page title | 24 / 32 | 600 | `PageHeader` h1 |
| Section | 16 / 24 | 600 | Card titles |
| Body | 14 / 20 | 400 | Default |
| Body strong | 14 / 20 | 500 | Table primary cell, labels |
| Small | 13 / 18 | 400 | Helper text, table secondary line |
| Caption | 12 / 16 | 500 | Table headers, chips, KPI captions |
| KPI value | 28 / 34 | 600 | `StatCard` |

Headings are real `h1/h2/h3` in order; one `h1` per page.

## 3. Spacing, radius, elevation, layout
- 4 px grid: 4, 8, 12, 16, 20, 24, 32, 48. Page padding 16 (mobile) / 24 (≥1024) / 32 (≥1536). Card padding 20; card gap 16; section gap 24.
- Radius: inputs/buttons 8 px (`--radius` stays 0.5 rem), cards 12 px, chips full, dialogs 16 px.
- Elevation: `shadow-xs` cards (plus 1 px border), `shadow-sm` popovers/menus, `shadow-lg` dialogs/sheets; sticky bars use a 1 px border + `shadow-xs` only when content scrolls under them.
- Max widths: list pages fluid to 1600 px; form pages 720 px; settings 768 px; auth card 400 px.

## 4. Components (visual rules; behaviour in doc 07)

**Buttons.** Heights 32 / 36 (default) / 40. Variants: *primary* (blue solid), *secondary* (white, border), *ghost*, *destructive* (red, reserved for irreversible actions: Reject, Void, Reverse), *link*. One primary per view region. Icon left, 16 px; loading state replaces the icon with a spinner and keeps width. Disabled = 50 % opacity **plus** a tooltip with the reason where the reason is known.

**Form controls.** Label above (13/500), control 36 px, helper text below (13 muted), error text below with `CircleAlert` icon in danger text; `aria-invalid`, `aria-describedby` wired. Required marked in the label text ("(optional)" is used instead of asterisks, as today). Money inputs right-aligned `.num`; currency shown as an inline adornment. Select = Radix `Select` for ≤ 12 static options, `Combobox` (popover + filter) for vendors/payments.

**Cards.** White, 1 px border, 12 px radius, header row (title + optional action) separated from body only when content is long. KPI `StatCard`: 40 px tinted icon tile, caption, value, optional caption line, optional link arrow (whole card is a link when it has a destination).

**Tables.** Header 12/500 `--muted-foreground` on `--surface`, 40 px; rows 52 px comfortable / 40 px compact (toggle persisted per table id); hover `--surface`; selected `--primary-soft`; numbers right-aligned `.num`; first column is the identifier and may be sticky; text truncates with `title`; zebra none; sticky header inside scroll containers; row action cluster appears right (visible on focus/hover and always on touch).

**Status chips (`StatusChip`).** 24 px high, 12/500, soft background + text colour from the tone, 14 px icon, dot-only variant for dense tables. One map decides tone/icon/label so nothing is coloured ad hoc:

| Enum | Value → tone, label |
|---|---|
| Processing | UPLOADED neutral "Uploaded" · QUEUED info "Queued" · PROCESSING info (spinner) "Processing" · SUCCEEDED success "Processed" · FAILED danger "Failed" |
| Review | NOT_REVIEWED neutral "Not reviewed" · NEEDS_REVIEW warning "Needs review" · REVIEWED success "Reviewed" |
| Approval | PENDING neutral "Pending" · APPROVED success "Approved" · REJECTED danger "Rejected" |
| Payment | UNPAID neutral "Unpaid" · PARTIALLY_PAID warning "Partly paid" · PAID success "Paid" · OVERPAID warning "Overpaid" · VOID neutral "Void" |
| Validation | VALID success · WARNING warning · INVALID danger · NEEDS_REVIEW warning |
| Job | PENDING neutral · RUNNING info · WAITING warning · SUCCEEDED success · FAILED danger · DEAD danger "Gave up" |
| Display (list) | UPLOADED neutral · PROCESSING info · FAILED danger · EXTRACTED info "Extracted" · NEEDS_REVIEW warning · APPROVED success · REJECTED danger |
| Duplicate | pending warning "Possible duplicate" · confirmed danger "Duplicate" · copies neutral "Has copies" |
| Provider | LIVE neutral "Live AI" · DEMO warning "Demo AI adapter" (always visible; never hidden to look better) |
| Confidence | ≥ `confidenceHigh` success "High" · between warning "Medium" · < `confidenceLow` danger "Low" · null neutral "Not available" |

**Invoice lifecycle indicator.** A 5-step stepper (Uploaded → Processed → Reviewed → Approved → Paid) derived only from existing enums (`processingStatus`, `reviewStatus`, `approvalStatus`, `paymentStatus`); a rejected invoice shows the Approved step in danger with "Rejected". It replaces three of the five badges.

**Dialogs and sheets.** Dialog 480 px (confirmations) / 640 px (forms); sheet 480 px right (transaction review, filters on mobile). Title 18/600, description muted, footer right-aligned with secondary then primary. Destructive confirmations name the object ("Reject INV-1042?").

**Toasts.** Bottom-right, 4 s (8 s for errors), include the entity ("Payment PAY-0007 recorded"), never the only record of a failure that needs action.

**Icons.** `lucide-react` only, 16 px inline / 18 px nav / 20 px stat tiles, stroke 1.75, `aria-hidden` unless standalone.

**Logo.** Existing inline SVG; on the sidebar uses a white wordmark variant (CSS class swap, no new asset).

**Avatars.** Initials on a deterministic soft colour (hash of user id into 6 neutral-tinted pairs); no external image service.

## 5. Motion
150 ms ease-out for hover/focus, 200 ms for popovers/sheets (already provided by `tw-animate-css`), 300 ms chart entry (currently `isAnimationActive={false}`; enable with `prefers-reduced-motion` guard). Skeleton shimmer is a 1.4 s opacity pulse. All animation disabled under `prefers-reduced-motion: reduce`.

## 6. Accessibility baseline
- Contrast ≥ 4.5:1 text, ≥ 3:1 UI boundaries and focus rings; ring is 3 px and visible on every interactive element.
- Targets ≥ 32 px (24 px minimum only in dense table icon actions with 8 px spacing); touch layout ≥ 44 px for primary actions.
- Keyboard: every action reachable; roving `tabindex` in the command palette and menus; skip link "Skip to main content" added to `AppLayout`.
- Landmarks: `header`, `nav aria-label="Main"`, `main`, `aside` for the sidebar.
- Live regions: `role=status` for async results, `role=alert` for errors (existing practice retained).

## 7. Content and tone
Plain accounting language: "Needs review", "Approve", "Record payment". No jargon without helper text ("Rounding tolerance: the largest difference treated as rounding"). Numbers: money via `formatMoney` only; dates via `formatDate`; missing = "—" in tables, "Not available" where a provider value is absent (existing rule). Never display fabricated percentages or counts.
