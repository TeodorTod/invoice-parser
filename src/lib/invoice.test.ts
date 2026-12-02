import { describe, expect, it } from "vitest";
import { requireSupportedCurrency } from "./currency";
import { AppError } from "./errors";
import { invoiceSchema } from "./invoice";

const invoice = {
  sourceCurrency: "USD",
  lineItems: [{ description: "Consulting", amount: 10 }],
  total: 12,
};

describe("invoice contract", () => {
  it.each(["USD", "EUR", "GBP"])("accepts a %s invoice", (sourceCurrency) => {
    const extracted = invoiceSchema.parse({ ...invoice, sourceCurrency });
    expect(requireSupportedCurrency(extracted.sourceCurrency)).toBe(sourceCurrency);
  });

  it("preserves an identifiable unsupported currency", () => {
    const extracted = invoiceSchema.parse({ ...invoice, sourceCurrency: "JPY" });
    expect(extracted.sourceCurrency).toBe("JPY");
    expect(() => requireSupportedCurrency(extracted.sourceCurrency)).toThrow(
      new AppError("UNSUPPORTED_CURRENCY"),
    );
  });

  it("preserves unidentified currency as null", () => {
    const extracted = invoiceSchema.parse({ ...invoice, sourceCurrency: null });
    expect(extracted.sourceCurrency).toBeNull();
    expect(() => requireSupportedCurrency(extracted.sourceCurrency)).toThrow(
      new AppError("UNIDENTIFIED_CURRENCY"),
    );
  });

  it.each([
    ["a malformed currency", { ...invoice, sourceCurrency: "$" }],
    ["a blank description", { ...invoice, lineItems: [{ description: " ", amount: 10 }] }],
    ["a missing amount", { ...invoice, lineItems: [{ description: "Consulting" }] }],
    ["a missing total", { sourceCurrency: "USD", lineItems: invoice.lineItems }],
    ["a string total", { ...invoice, total: "12" }],
    ["an infinite total", { ...invoice, total: Infinity }],
    ["a NaN amount", { ...invoice, lineItems: [{ description: "Consulting", amount: NaN }] }],
  ])("rejects %s", (_label, data) => {
    expect(invoiceSchema.safeParse(data).success).toBe(false);
  });
});
