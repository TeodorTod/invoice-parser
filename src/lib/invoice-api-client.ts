import { z } from "zod";
import type { InvoiceApiResponse } from "@/types/invoice-api";
import { SUPPORTED_CURRENCIES } from "./currency";
import { getAppErrorMessage, isAppErrorCode, type AppErrorCode } from "./errors";

const currency = z.enum(SUPPORTED_CURRENCIES);
const amounts = z.record(currency, z.number());
const responseSchema = z.discriminatedUnion("success", [
  z.object({
    success: z.literal(true),
    data: z.object({
      sourceCurrency: currency,
      lineItems: z.array(z.object({ description: z.string().min(1), amounts })).min(1),
      total: amounts,
      exchangeRates: z.object({
        provider: z.literal("Frankfurter"),
        date: z.iso.date(),
        rates: z.record(currency, z.number().positive()),
      }),
    }),
  }),
  z.object({
    success: z.literal(false),
    error: z.object({
      code: z.custom<AppErrorCode>((value) => typeof value === "string" && isAppErrorCode(value)),
      message: z.string(),
    }),
  }),
]) satisfies z.ZodType<InvoiceApiResponse>;

function failed(message: string): InvoiceApiResponse {
  return { success: false, error: { code: "INTERNAL_ERROR", message } };
}

export async function uploadInvoice(file: File): Promise<InvoiceApiResponse> {
  const form = new FormData();
  form.append("file", file);

  let response: Response;
  try {
    response = await fetch("/api/invoice", { method: "POST", body: form });
  } catch {
    return failed("Could not reach the server. Check your connection and try again.");
  }

  try {
    const body: unknown = await response.json();
    const parsed = responseSchema.safeParse(body);
    if (response.ok && parsed.success && parsed.data.success) {
      return parsed.data;
    }
    if (!response.ok && parsed.success && !parsed.data.success) {
      const { code } = parsed.data.error;
      return { success: false, error: { code, message: getAppErrorMessage(code) } };
    }
  } catch {
    // Framework and proxy failures can return non-JSON responses.
  }

  if (response.status === 413) return failed(getAppErrorMessage("FILE_TOO_LARGE"));
  return failed(response.ok
    ? "The server returned an unexpected response. Try processing the invoice again."
    : "The server could not process the invoice. Please try again.");
}
