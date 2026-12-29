import { describe, expect, it } from "vitest";
import { fieldGroup, FIELD_GROUPS, moneyText } from "./presentation";

describe("moneyText", () => {
  it("shows the currency symbol and keeps every printed decimal of a unit price", () => {
    expect(moneyText("125", "USD", "en-US", true)).toBe("$125.00");
    expect(moneyText("0.0045", "USD", "en-US", true)).toBe("$0.0045");
  });

  it("rounds to the currency digits unless asked to keep decimals", () => {
    expect(moneyText("1600", "USD", "en-US")).toBe("$1,600.00");
  });

  it("leaves the text alone when the invoice currency is unknown", () => {
    expect(moneyText("125", null, "en-US", true)).toBe("125");
  });
});

describe("fieldGroup", () => {
  it("lists a tax rate with the other financial values, whatever group it was stored under", () => {
    expect(fieldGroup("tax.other.rate")).toBe("Financial");
    expect(fieldGroup("amount.taxTotal")).toBe("Financial");
    expect(FIELD_GROUPS).not.toContain("Tax");
  });
});
