import type { AppErrorCode } from "../lib/errors";
import type { ProcessedInvoice } from "./processed-invoice";

export type InvoiceApiResponse =
  | { success: true; data: ProcessedInvoice }
  | { success: false; error: { code: AppErrorCode; message: string } };
