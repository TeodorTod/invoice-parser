import { requireSupportedCurrency } from "@/lib/currency";
import { convertInvoice } from "@/lib/currency-converter";
import { AppError, getAppErrorMessage, type AppErrorCode } from "@/lib/errors";
import { fetchExchangeRates } from "@/lib/server/exchange-rates";
import { extractInvoice } from "@/lib/server/extract-invoice";
import { readPdfUpload } from "@/lib/server/pdf-upload";
import type { InvoiceApiResponse } from "@/types/invoice-api";

export const runtime = "nodejs";

const errorStatus: Record<AppErrorCode, number> = {
  MALFORMED_REQUEST: 400,
  MISSING_FILE: 400,
  MULTIPLE_FILES: 400,
  EMPTY_FILE: 400,
  FILE_TOO_LARGE: 413,
  UNSUPPORTED_FILE_TYPE: 415,
  INVALID_INVOICE: 422,
  UNIDENTIFIED_CURRENCY: 422,
  UNSUPPORTED_CURRENCY: 422,
  INVALID_CONVERSION: 422,
  INVALID_MODEL_RESPONSE: 502,
  ANTHROPIC_API_FAILURE: 502,
  INVALID_EXCHANGE_RATES: 502,
  EXCHANGE_RATES_UNAVAILABLE: 503,
  MISSING_SERVER_CONFIGURATION: 500,
  INTERNAL_ERROR: 500,
};

export async function POST(request: Request): Promise<Response> {
  try {
    const pdf = await readPdfUpload(request);
    const invoice = await extractInvoice(pdf);
    const sourceCurrency = requireSupportedCurrency(invoice.sourceCurrency);
    const exchangeRates = await fetchExchangeRates(sourceCurrency);
    const data = convertInvoice(invoice, exchangeRates);
    const response: InvoiceApiResponse = { success: true, data };
    return Response.json(response);
  } catch (error) {
    const code = error instanceof AppError ? error.code : "INTERNAL_ERROR";
    const response: InvoiceApiResponse = {
      success: false,
      error: { code, message: getAppErrorMessage(code) },
    };
    return Response.json(response, { status: errorStatus[code] });
  }
}
