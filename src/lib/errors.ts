const messages = {
  MALFORMED_REQUEST: "Send the PDF in a valid multipart form.",
  MISSING_FILE: "Choose a PDF file to upload.",
  MULTIPLE_FILES: "Upload one PDF file at a time.",
  EMPTY_FILE: "The uploaded file is empty.",
  UNSUPPORTED_FILE_TYPE: "Upload a valid PDF file.",
  FILE_TOO_LARGE: "Upload a PDF no larger than 10 MiB.",
  UNIDENTIFIED_CURRENCY: "The invoice currency could not be identified.",
  UNSUPPORTED_CURRENCY: "The invoice currency is unsupported. Use USD, EUR, or GBP.",
  INVALID_INVOICE: "The document is unreadable or is missing required invoice details.",
  INVALID_MODEL_RESPONSE: "The invoice extraction service returned an invalid result.",
  ANTHROPIC_API_FAILURE: "The invoice extraction service could not complete the request.",
  MISSING_SERVER_CONFIGURATION: "Invoice extraction is not configured on the server.",
  EXCHANGE_RATES_UNAVAILABLE: "Exchange rates are unavailable right now. Please try again.",
  INVALID_EXCHANGE_RATES: "The exchange rate service returned invalid or incomplete rates.",
  INVALID_CONVERSION: "An invoice amount could not be converted.",
  INTERNAL_ERROR: "The invoice could not be processed. Please try again.",
} as const;

export type AppErrorCode = keyof typeof messages;

export function isAppErrorCode(code: string): code is AppErrorCode {
  return Object.hasOwn(messages, code);
}

export function getAppErrorMessage(code: AppErrorCode): string {
  return messages[code];
}

export class AppError extends Error {
  constructor(public readonly code: AppErrorCode) {
    super(getAppErrorMessage(code));
    this.name = "AppError";
  }
}
