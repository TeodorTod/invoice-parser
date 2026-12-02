import type { CurrencyAmounts, ExchangeRates, ProcessedInvoice } from "../types/processed-invoice";
import { requireSupportedCurrency, type SupportedCurrency } from "./currency";
import { AppError } from "./errors";
import type { Invoice } from "./invoice";

export function convertAmount(
  amount: number,
  sourceCurrency: SupportedCurrency,
  rates: CurrencyAmounts,
): CurrencyAmounts {
  if (!Number.isFinite(amount) || rates[sourceCurrency] !== 1) {
    throw new AppError("INVALID_CONVERSION");
  }

  function amountIn(target: SupportedCurrency): number {
    if (target === sourceCurrency) return amount;

    const rate = rates[target];
    const cents = Math.abs(amount * rate) * 100;
    if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(cents)) {
      throw new AppError("INVALID_CONVERSION");
    }

    // Correct small binary errors near half a cent without adding a full cent at large magnitudes.
    const rounded = Math.round(cents + Math.min(cents * Number.EPSILON, 0.000001));
    if (!Number.isSafeInteger(rounded)) {
      throw new AppError("INVALID_CONVERSION");
    }
    return rounded === 0 ? 0 : (Math.sign(amount) * rounded) / 100;
  }

  return { USD: amountIn("USD"), EUR: amountIn("EUR"), GBP: amountIn("GBP") };
}

export function convertInvoice(invoice: Invoice, exchangeRates: ExchangeRates): ProcessedInvoice {
  const sourceCurrency = requireSupportedCurrency(invoice.sourceCurrency);
  const { rates } = exchangeRates;

  return {
    sourceCurrency,
    lineItems: invoice.lineItems.map(({ description, amount }) => ({
      description,
      amounts: convertAmount(amount, sourceCurrency, rates),
    })),
    total: convertAmount(invoice.total, sourceCurrency, rates),
    exchangeRates: { ...exchangeRates, rates: { ...rates } },
  };
}
