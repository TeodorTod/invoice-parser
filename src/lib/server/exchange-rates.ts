import "server-only";

import { z } from "zod";
import type { ExchangeRates } from "../../types/processed-invoice";
import { SUPPORTED_CURRENCIES, type SupportedCurrency } from "../currency";
import { AppError } from "../errors";

const currency = z.enum(SUPPORTED_CURRENCIES);
const frankfurterResponse = z.object({
  base: currency,
  date: z.iso.date(),
  rates: z.record(z.string(), z.unknown()),
});
const normalizedRates = z.record(currency, z.number().positive());

export async function fetchExchangeRates(base: SupportedCurrency): Promise<ExchangeRates> {
  const targets = SUPPORTED_CURRENCIES.filter((currency) => currency !== base);
  const url = new URL("https://api.frankfurter.dev/v1/latest");
  url.searchParams.set("base", base);
  url.searchParams.set("symbols", targets.join(","));

  const signal = AbortSignal.timeout(10_000);
  let response: Response;
  try {
    response = await fetch(url, { signal, cache: "no-store" });
  } catch {
    throw new AppError("EXCHANGE_RATES_UNAVAILABLE");
  }
  if (!response.ok) {
    throw new AppError("EXCHANGE_RATES_UNAVAILABLE");
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    throw new AppError(
      error instanceof SyntaxError ? "INVALID_EXCHANGE_RATES" : "EXCHANGE_RATES_UNAVAILABLE",
    );
  }
  const result = frankfurterResponse.safeParse(body);
  if (!result.success || result.data.base !== base) {
    throw new AppError("INVALID_EXCHANGE_RATES");
  }

  const { date, rates } = result.data;
  const normalized = normalizedRates.safeParse({ ...rates, [base]: 1 });
  if (!normalized.success) {
    throw new AppError("INVALID_EXCHANGE_RATES");
  }

  return { provider: "Frankfurter", date, rates: normalized.data };
}
