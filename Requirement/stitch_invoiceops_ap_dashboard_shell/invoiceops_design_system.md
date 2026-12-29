---
name: "InvoiceOps"
description: "Calm financial control for B2B accounts-payable teams: dense, airy, light-only clarity inspired by Stripe Dashboard and Linear."
---

## Overview

InvoiceOps is a desktop-first (1440px) B2B web application for accounts-payable teams managing AI invoice extraction, human review, approvals, payments, and bank reconciliation. The design embodies **calm financial control**: trustworthy, dense yet airy, and strictly light-mode for main operational surfaces anchored by a deep navy navigation rail. There are no gradients, no decorative illustrations, and no ornamental imagery—every pixel serves financial legibility, auditability, and speed.

## Colors

The palette pairs a deep authoritative navy sidebar (`#0A1B3D`) with a crisp light-gray canvas (`#F6F8FB`) and pure white cards (`#FFFFFF`) bounded by subtle 1px hairline borders (`#E2E8F0`). Primary actions use a confident cobalt blue (`#1D4ED8`), while semantic colors are reserved strictly for status meaning—never decoration—and are always paired with an icon and text label.

```yaml
colors:
  primary: "#1D4ED8"
  on-primary: "#FFFFFF"
  primary-hover: "#1E40AF"
  sidebar: "#0A1B3D"
  on-sidebar: "#C9D4EA"
  sidebar-accent: "#60A5FA"
  sidebar-active: "#163168"
  surface-canvas: "#F6F8FB"
  surface: "#FFFFFF"
  on-surface: "#0B1F44"
  on-surface-muted: "#526077"
  surface-container: "#F1F5F9"
  border: "#E2E8F0"
  input-border: "#CBD5E1"
  outline: "#CBD5E1"
  outline-variant: "#E2E8F0"
  success: "#05825C"
  success-bg: "#ECFDF5"
  warning: "#B36205"
  warning-bg: "#FFFBEB"
  warning-text: "#B45309"
  danger: "#D82525"
  on-danger: "#FFFFFF"
  danger-bg: "#FEF2F2"
  info: "#2563EB"
  info-bg: "#EFF6FF"
  neutral: "#617087"
  neutral-bg: "#F1F5F9"
```

## Typography

**Inter** is used exclusively across the entire application for clean geometric precision. All monetary amounts, counts, invoice numbers, and dates (`DD MMM YYYY`) use `tabular-nums` (`font-variant-numeric: tabular-nums`) and are right-aligned in data tables. Icons use **Lucide** with a uniform `1.75` stroke weight.

Icons: Lucide

```yaml
typography:
  kpi-value:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.02em
  page-title:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.015em
  card-title:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.01em
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
  body-medium:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
  table-header:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.06em
```

## Layout & Spacing

InvoiceOps is desktop-first at `1440px` width. The persistent application shell consists of a fixed-width `256px` left sidebar (collapsible to a `72px` icon rail), a `56px` white top bar, and a slim amber environment strip directly beneath the top bar when running against demo data or the demo AI adapter. Main content sits on the `#F6F8FB` canvas with `24px`–`32px` page padding and a `4px` / `8px` spacing grid.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  page-margin: 32px
  sidebar-expanded: 256px
  sidebar-collapsed: 72px
  topbar-height: 56px
  input-height: 36px
```

## Elevation & Depth

Depth is communicated through **low-contrast hairline borders** (`1px solid #E2E8F0`) and clean surface contrast between the `#F6F8FB` canvas and `#FFFFFF` cards. Heavy drop shadows, glassmorphism, and gradients are strictly avoided.

## Shapes

Cards use a `12px` border radius, inputs and buttons use an `8px` radius, and status chips use a full pill radius (`9999px`) at `24px` height.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 8px
  lg: 12px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and immediate (`100ms`–`150ms` ease-out) for hover states, sidebar rail collapse, and dropdown menus. Nothing bounces, loops, or animates purely for decoration.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

Copy is direct, concise, and domain-accurate for accounts-payable professionals. Headings and button labels use **sentence case** (e.g., `Upload invoices`, `Review queue`). Actions use clear verb-noun pairs. Monetary values use `INR (₹)` with Indian grouping (`₹1,24,500.00`) or `USD ($)` (`$12,450.00`), dates use `DD MMM YYYY`, and identifiers follow `INV-1042` and `PAY-0007`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Avatar** → `@components/avatar.html` — `avatar-image`, `avatar-editable`
- **Breadcrumb** → `@components/breadcrumb.html` — `breadcrumb-standard`, `breadcrumb-with-icon`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`

## Do's and Don'ts

- **Do** use `tabular-nums` on all monetary values, counts, dates, and invoice/payment IDs.
- **Do** pair every status chip with a `14px` Lucide icon (`stroke-width="1.75"`) and `12px` medium text inside a `24px` high pill.
- **Do** keep one primary blue button (`#1D4ED8`) per region; use secondary white-with-border buttons for supporting actions, and destructive red (`#DC2626`) exclusively for Reject / Void / Reverse.
- **Do** render disabled buttons at 50% opacity with a tooltip explaining why they are disabled.
- **Don't** use gradients, heavy shadows, decorative illustrations, or dark-mode main content areas.
- **Don't** hide the amber Environment strip ("Demo data · Demo AI adapter — extracted values are simulated") when demo data or the demo AI adapter is active.
- **Don't** render navigation items that the user's role cannot access; if a group has no permitted items, omit the group entirely.
