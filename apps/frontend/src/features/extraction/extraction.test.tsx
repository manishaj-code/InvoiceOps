import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { json, renderApp, resetApp, stubApi } from "@/test-utils";
import type { ExtractedField, Extraction } from "@/types/extraction";
import type { InvoiceDetail } from "@/types/invoices";
import { confidenceBand, fieldLabel, scoreText } from "./presentation";

// The real viewer is used; only pdf.js, which needs a canvas, is replaced.
vi.mock("@/components/document-viewer/pdf", () => ({
  loadPdf: () => ({
    promise: Promise.resolve({
      numPages: 2,
      getPage: () =>
        Promise.resolve({
          getViewport: ({ scale }: { scale: number }) => ({
            width: 600 * scale,
            height: 800 * scale,
          }),
          render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
        }),
    }),
    destroy: vi.fn(),
  }),
}));

const box = { left: 0.5, top: 0.25, width: 0.25, height: 0.1 };

const field = (over: Partial<ExtractedField>): ExtractedField => ({
  id: "f-number",
  fieldKey: "invoice.number",
  group: "Invoice",
  rawText: "INV-7",
  extractedValue: "INV-7",
  normalizedValue: null,
  currentValue: "INV-7",
  source: "TEXTRACT",
  confidence: 99.2,
  page: 1,
  bbox: box,
  evidence: null,
  transformation: null,
  reviewRequired: false,
  correctedAt: null,
  correctedBy: null,
  reviewedAt: null,
  reviewedBy: null,
  corrections: [],
  ...over,
});

const extraction: Extraction = {
  providerMode: "DEMO",
  pagesComplete: true,
  pageCount: 2,
  warnings: [],
  normalize: {
    state: "UNAVAILABLE",
    modelId: null,
    region: null,
    promptVersion: null,
  },
  fields: [
    field({}),
    field({
      id: "f-total",
      fieldKey: "amount.total",
      group: "Financial",
      rawText: "1,180.00",
      extractedValue: "1180.00",
      currentValue: "1180.00",
      confidence: 41,
      page: 2,
      reviewRequired: true,
    }),
    field({
      id: "f-po",
      fieldKey: "invoice.poNumber",
      currentValue: "PO-1",
      confidence: null,
      page: null,
      bbox: null,
    }),
  ],
  lineItems: [
    {
      id: "l1",
      lineNo: 1,
      description: "Paper",
      quantity: "2",
      unit: null,
      unitPrice: "500",
      discount: null,
      taxRate: null,
      taxAmount: null,
      lineTotal: "1000.00",
      page: 2,
      bbox: box,
      confidence: 95,
      cells: [
        {
          ref: "c1",
          type: "ITEM",
          rawText: "Paper",
          page: 2,
          bbox: box,
          confidence: 95,
        },
      ],
      source: "TEXTRACT",
      reviewRequired: false,
    },
  ],
  summary: { totalFields: 3, fieldsNeedingReview: 1, fieldsWithoutLocation: 1 },
};

const invoice: InvoiceDetail = {
  id: "inv1",
  invoiceNumber: "INV-7",
  vendor: null,
  invoiceDate: null,
  dueDate: null,
  currency: "USD",
  totalAmount: "1180.00",
  processingStatus: "SUCCEEDED",
  reviewStatus: "NEEDS_REVIEW",
  approvalStatus: "PENDING",
  paymentStatus: "UNPAID",
  displayStatus: "NEEDS_REVIEW",
  fileName: "a.pdf",
  reconciliationStatus: 'NOT_RECONCILED',
  duplicates: { pending: 0, confirmed: 0, copies: 0 },
  isDemo: false,
  source: 'MANUAL',
  email: null,
  createdAt: "2026-12-16T10:00:00.000Z",
  validationStatus: null,
  providerMode: "DEMO",
  document: { fileName: "a.pdf", mimeType: "application/pdf", sizeBytes: 10 },
  counts: { fields: 3, lineItems: 1, approvals: 0 },
  version: 1,
  submittedById: null,
};

async function open() {
  stubApi({
    "/invoices/inv1/job": () =>
      json(200, {
        data: { processingStatus: "SUCCEEDED", latest: null, attempts: [] },
      }),
    "/invoices/inv1/activity": () => json(200, { data: [] }),
    "/invoices/inv1/document": () => new Response("%PDF-1.7"),
    "/invoices/inv1/extraction": () => json(200, { data: extraction }),
    "/invoices/inv1": () => json(200, { data: invoice }),
  });
  renderApp("/invoices/inv1", ["invoice.view"]);
  await screen.findByRole("button", { name: "Show source of Invoice number" });
  await screen.findByText("1 / 2");
}

const originalArrayBuffer = Object.getOwnPropertyDescriptor(
  Blob.prototype,
  "arrayBuffer",
);
beforeEach(() => {
  // jsdom's Blob lacks this standard method.
  Blob.prototype.arrayBuffer = () => Promise.resolve(new ArrayBuffer(8));
});
afterEach(() => {
  if (originalArrayBuffer)
    Object.defineProperty(Blob.prototype, "arrayBuffer", originalArrayBuffer);
  else Reflect.deleteProperty(Blob.prototype, "arrayBuffer");
  resetApp();
});

describe("presentation", () => {
  it("bands a score by the organization thresholds", () => {
    const thresholds = { confidenceHigh: 90, confidenceLow: 70 };
    expect(
      [90, 89.9, 70, 69.9, null].map((score) =>
        confidenceBand(score, thresholds),
      ),
    ).toEqual(["HIGH", "MEDIUM", "MEDIUM", "LOW", "NONE"]);
    expect(scoreText(89.99)).toBe("89.9%");
    expect(fieldLabel("tax.cgst.rate")).toBe("CGST rate");
  });
});

describe("extraction views", () => {
  it("shows values with real counts, confidence and labelled demo sources", async () => {
    await open();

    const summary = screen.getByRole("status", { name: "Extraction summary" });
    expect(summary.textContent).toBe(
      "1 field needs review · 2 of 3 fields have a source location · Validation: not run",
    );
    const financial = screen.getByRole("region", { name: "Financial" });
    expect(within(financial).getByText("$1,180.00")).toBeDefined();
    expect(within(financial).getByText("Low 41%")).toBeDefined();
    expect(within(financial).getByText("Textract (demo)")).toBeDefined();
    expect(
      screen.getByText(/Normalization unavailable: no model/),
    ).toBeDefined();
  });

  it("outlines a clicked field, turning to its page", async () => {
    await open();

    fireEvent.click(
      screen.getByRole("button", { name: "Show source of Total" }),
    );

    expect(await screen.findByText("2 / 2")).toBeDefined();
    const outline = await screen.findByRole("button", {
      name: "Source of Total",
    });
    expect(outline.getAttribute("aria-pressed")).toBe("true");

    // Choosing it again after paging away turns back.
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Show source of Total" }),
    );
    expect(screen.getByText("2 / 2")).toBeDefined();
  });

  it("says when a value has no source location", async () => {
    await open();
    expect(screen.getByText("Source location unavailable")).toBeDefined();
    expect(
      screen.queryByRole("button", { name: "Show source of PO number" }),
    ).toBeNull();
  });

  it("selects the field whose box is clicked", async () => {
    await open();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Confidence" }));

    fireEvent.click(
      await screen.findByRole("button", { name: "Source of Invoice number" }),
    );

    const row = await screen.findByRole("button", {
      name: "Show source of Invoice number",
    });
    expect(row.getAttribute("aria-pressed")).toBe("true");
  });

  it("traces line item cells", async () => {
    await open();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Line items" }));

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Show source of line 1 Description: Paper",
      }),
    );

    expect(await screen.findByText("2 / 2")).toBeDefined();
    const outline = await screen.findByRole("button", {
      name: "Source of Line 1 description",
    });
    expect(outline.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("cell", { name: "$1,000.00" })).toBeDefined();
  });

  it("lists low scores and says what the score is", async () => {
    await open();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Confidence" }));

    const below = await screen.findByRole("region", {
      name: "Below threshold",
    });
    expect(within(below).getByText("Total")).toBeDefined();
    expect(within(below).queryByText("Invoice number")).toBeNull();
    expect(screen.getByText(/not a\s+measure of accuracy/)).toBeDefined();
  });
});
