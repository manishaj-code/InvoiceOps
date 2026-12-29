import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Extraction } from "@/types/extraction";
import { ExtractionSummary } from "./ExtractionSummary";
import { lineOrigin, providerLabel, sourceLabel } from "./presentation";

describe("labels for the local (AWS_LIVE=no) pipeline", () => {
  it('names the processing, never "Live AI" for a local result', () => {
    expect(providerLabel("LOCAL")).toBe("Local processing (no AWS)");
    expect(providerLabel("DEMO")).toBe("Demo AI adapter");
    expect(providerLabel("LIVE")).toBe("Live AI (AWS)");
  });

  it("tells exact PDF text from recognised text, and never says Textract", () => {
    expect(sourceLabel("LOCAL_OCR", "LOCAL", "TEXT_LAYER")).toBe(
      "PDF text (local)",
    );
    expect(sourceLabel("LOCAL_OCR", "LOCAL", "OCR")).toBe("Local OCR");
    expect(sourceLabel("LOCAL_OCR", "LOCAL")).toBe("Local extraction");
    for (const origin of ["TEXT_LAYER", "OCR", undefined] as const) {
      expect(sourceLabel("LOCAL_OCR", "LOCAL", origin)).not.toMatch(
        /textract/i,
      );
    }
  });

  it("keeps the existing labels for AWS, demo and manual values", () => {
    expect(sourceLabel("TEXTRACT", "LIVE")).toBe("Textract");
    expect(sourceLabel("BEDROCK", "DEMO")).toBe("Bedrock (demo)");
    expect(sourceLabel("MANUAL", "LOCAL")).toBe("Manual");
    expect(sourceLabel("TEXTRACT", null)).toBe("Demo seed record");
  });

  it("calls a line OCR as soon as one cell was recognised", () => {
    expect(lineOrigin(null)).toBeNull();
    expect(lineOrigin([])).toBeNull();
    expect(lineOrigin([{ origin: "TEXT_LAYER" }, { origin: "OCR" }])).toBe(
      "OCR",
    );
    expect(lineOrigin([{ origin: "TEXT_LAYER" }])).toBe("TEXT_LAYER");
  });
});

const local: Extraction = {
  providerMode: "LOCAL",
  pagesComplete: true,
  pageCount: 1,
  warnings: [
    "Page(s) 1 were read by OCR; check amounts, dates and identifiers against the document",
  ],
  normalize: {
    state: "UNAVAILABLE",
    modelId: null,
    region: null,
    promptVersion: null,
  },
  fields: [],
  lineItems: [],
  summary: { totalFields: 0, fieldsNeedingReview: 0, fieldsWithoutLocation: 0 },
};

describe("the extraction summary of a local result", () => {
  it("says it was read locally, that no model is used, and shows the OCR warning", () => {
    render(<ExtractionSummary extraction={local} validationStatus={null} />);

    expect(screen.getByText(/Local processing \(no AWS\)/)).toBeTruthy();
    expect(screen.getByText(/No model is used/)).toBeTruthy();
    expect(
      screen.getByText(/every recognised amount, date, code and identifier/),
    ).toBeTruthy();
    expect(screen.getByLabelText("Extraction warnings").textContent).toContain(
      "read by OCR",
    );
    expect(screen.queryByText(/no model is configured/i)).toBeNull();
  });

  it("still describes an AWS extraction as before", () => {
    const aws = { ...local, providerMode: "LIVE" as const, warnings: [] };
    render(<ExtractionSummary extraction={aws} validationStatus={null} />);

    expect(screen.getByText(/Extraction details/)).toBeTruthy();
    expect(screen.getByText(/no model is configured/)).toBeTruthy();
  });
});
