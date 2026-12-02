import { describe, expect, it } from "vitest";
import type { ExchangeRates } from "../types/processed-invoice";
import { convertAmount, convertInvoice } from "./currency-converter";
import type { Invoice } from "./invoice";

describe("convertAmount", () => {
  it.each([
    ["USD", { USD: 1, EUR: 0.8, GBP: 0.7 }, { USD: 10, EUR: 8, GBP: 7 }],
    ["EUR", { USD: 1.2, EUR: 1, GBP: 0.9 }, { USD: 12, EUR: 10, GBP: 9 }],
    ["GBP", { USD: 1.4, EUR: 1.1, GBP: 1 }, { USD: 14, EUR: 11, GBP: 10 }],
  ] as const)("converts from %s", (source, rates, expected) => {
    expect(convertAmount(10, source, rates)).toEqual(expected);
  });

  it.each([
    [0, 0],
    [1.005, 1.01],
    [2.675, 2.68],
    [-1.005, -1.01],
    [-0.001, 0],
    [1.0049, 1],
  ])("preserves %s at source and rounds converted amounts to %s", (amount, rounded) => {
    expect(convertAmount(amount, "USD", { USD: 1, EUR: 1, GBP: 1 })).toEqual({
      USD: amount, EUR: rounded, GBP: rounded,
    });
  });

  it("rounds a half cent introduced by rate multiplication", () => {
    expect(convertAmount(10.075, "USD", { USD: 1, EUR: 0.2, GBP: 1 }).EUR).toBe(2.02);
  });

  it("rejects overflowing and unsafe cent results", () => {
    expect(() => convertAmount(Number.MAX_VALUE, "USD", { USD: 1, EUR: 2, GBP: 1 }))
      .toThrow(expect.objectContaining({ code: "INVALID_CONVERSION" }));
    expect(() => convertAmount(1e14, "USD", { USD: 1, EUR: 1, GBP: 1 }))
      .toThrow(expect.objectContaining({ code: "INVALID_CONVERSION" }));
  });
});

describe("convertInvoice", () => {
  it("converts line items and the printed total independently without mutating input", () => {
    const invoice: Invoice = {
      sourceCurrency: "EUR",
      lineItems: [{ description: "Consulting", amount: 100 }, { description: "Discount", amount: -10 }],
      total: 108.123,
    };
    const exchangeRates: ExchangeRates = {
      provider: "Frankfurter",
      date: "2026-02-27",
      rates: { USD: 1.2, EUR: 1, GBP: 0.8 },
    };
    const originalInvoice = structuredClone(invoice);
    const originalRates = structuredClone(exchangeRates);
    invoice.lineItems.forEach(Object.freeze);
    Object.freeze(invoice.lineItems);
    Object.freeze(invoice);
    Object.freeze(exchangeRates.rates);
    Object.freeze(exchangeRates);

    const result = convertInvoice(invoice, exchangeRates);
    expect(result).toEqual({
      sourceCurrency: "EUR",
      lineItems: [
        { description: "Consulting", amounts: { USD: 120, EUR: 100, GBP: 80 } },
        { description: "Discount", amounts: { USD: -12, EUR: -10, GBP: -8 } },
      ],
      total: { USD: 129.75, EUR: 108.123, GBP: 86.5 },
      exchangeRates: originalRates,
    });
    expect(invoice).toEqual(originalInvoice);
    expect(exchangeRates).toEqual(originalRates);
    expect(result.exchangeRates.rates).not.toBe(exchangeRates.rates);
  });
});
