import { z } from "zod";
import { AppError } from "./errors";

export const SUPPORTED_CURRENCIES = ["USD", "EUR", "GBP"] as const;

const supportedCurrencySchema = z.enum(SUPPORTED_CURRENCIES);
export type SupportedCurrency = z.infer<typeof supportedCurrencySchema>;

export function requireSupportedCurrency(sourceCurrency: string | null): SupportedCurrency {
  if (sourceCurrency === null) {
    throw new AppError("UNIDENTIFIED_CURRENCY");
  }

  const currency = supportedCurrencySchema.safeParse(sourceCurrency);
  if (!currency.success) {
    throw new AppError("UNSUPPORTED_CURRENCY");
  }

  return currency.data;
}
