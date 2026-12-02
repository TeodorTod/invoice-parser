import type { SupportedCurrency } from "../lib/currency";

export type CurrencyAmounts = Record<SupportedCurrency, number>;

export type ExchangeRates = {
  provider: "Frankfurter";
  date: string;
  rates: CurrencyAmounts;
};

export type ProcessedInvoice = {
  sourceCurrency: SupportedCurrency;
  lineItems: { description: string; amounts: CurrencyAmounts }[];
  total: CurrencyAmounts;
  exchangeRates: ExchangeRates;
};
