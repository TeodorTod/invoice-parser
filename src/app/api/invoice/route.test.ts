import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError, type AppErrorCode } from "@/lib/errors";
import { fetchExchangeRates } from "@/lib/server/exchange-rates";
import { extractInvoice } from "@/lib/server/extract-invoice";
import { MAX_PDF_SIZE_BYTES } from "@/lib/upload-limits";
import type { ProcessedInvoice } from "@/types/processed-invoice";
import { POST } from "./route";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/extract-invoice", () => ({ extractInvoice: vi.fn() }));
vi.mock("@/lib/server/exchange-rates", () => ({ fetchExchangeRates: vi.fn() }));

const extract = vi.mocked(extractInvoice);
const rates = vi.mocked(fetchExchangeRates);
const url = "http://localhost/api/invoice";
const pdf = "%PDF-1.7\nSynthetic test bytes";
const invoice = {
  sourceCurrency: "EUR",
  lineItems: [{ description: "Consulting", amount: 100 }, { description: "Discount", amount: -10 }],
  total: 108.123,
};
const exchangeRates = {
  provider: "Frankfurter",
  date: "2026-02-27",
  rates: { USD: 1.2, EUR: 1, GBP: 0.8 },
} as const;

function requestWith(file: File = new File([pdf], "invoice.pdf", { type: "application/pdf" })) {
  const form = new FormData();
  form.append("file", file);
  return new Request(url, { method: "POST", body: form });
}

async function expectFailure(request: Request, status: number, code: AppErrorCode) {
  const response = await POST(request);
  expect(response.status).toBe(status);
  const body: unknown = await response.json();
  expect(body).toEqual({ success: false, error: { code, message: expect.any(String) } });
  return body;
}

beforeEach(() => {
  extract.mockReset().mockResolvedValue(invoice);
  rates.mockReset().mockResolvedValue(exchangeRates);
});

describe("POST /api/invoice", () => {
  it("extracts once, fetches rates once, and returns the processed invoice", async () => {
    const response = await POST(requestWith());
    const data: ProcessedInvoice = {
      sourceCurrency: "EUR",
      lineItems: [
        { description: "Consulting", amounts: { USD: 120, EUR: 100, GBP: 80 } },
        { description: "Discount", amounts: { USD: -12, EUR: -10, GBP: -8 } },
      ],
      total: { USD: 129.75, EUR: 108.123, GBP: 86.5 },
      exchangeRates,
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ success: true, data });
    expect(extract).toHaveBeenCalledExactlyOnceWith(new TextEncoder().encode(pdf));
    expect(rates).toHaveBeenCalledExactlyOnceWith("EUR");
    expect(extract).toHaveBeenCalledBefore(rates);
  });

  it("accepts an uppercase extension and a generic MIME type when the signature matches", async () => {
    const response = await POST(requestWith(new File([pdf], "invoice.PDF")));
    expect(response.status).toBe(200);
  });

  describe("upload validation", () => {
    it("rejects a missing file", async () => {
      const form = new FormData();
      form.append("file", "not a file");
      await expectFailure(new Request(url, { method: "POST", body: form }), 400, "MISSING_FILE");
      expect(extract).not.toHaveBeenCalled();
      expect(rates).not.toHaveBeenCalled();
    });

    it.each(["file", "extra"])("rejects a second file in the %s field", async (field) => {
      const form = new FormData();
      const file = new File([pdf], "invoice.pdf", { type: "application/pdf" });
      form.append("file", file);
      form.append(field, file);

      await expectFailure(new Request(url, { method: "POST", body: form }), 400, "MULTIPLE_FILES");
      expect(extract).not.toHaveBeenCalled();
    });

    it("rejects an empty file", async () => {
      const file = new File([], "invoice.pdf", { type: "application/pdf" });
      await expectFailure(requestWith(file), 400, "EMPTY_FILE");
      expect(extract).not.toHaveBeenCalled();
    });

    it.each([
      ["a wrong extension", pdf, "invoice.txt", "application/pdf"],
      ["a conflicting MIME type", pdf, "invoice.pdf", "text/plain"],
      ["a fake signature", "not a PDF", "invoice.pdf", "application/pdf"],
    ])("rejects %s", async (_label, contents, name, mimeType) => {
      await expectFailure(requestWith(new File([contents], name, { type: mimeType })), 415, "UNSUPPORTED_FILE_TYPE");
      expect(extract).not.toHaveBeenCalled();
    });

    it("rejects an oversized declared body before reading it", async () => {
      const request = requestWith();
      request.headers.set("content-length", String(20 * 1024 * 1024));

      await expectFailure(request, 413, "FILE_TOO_LARGE");
      expect(request.bodyUsed).toBe(false);
      expect(extract).not.toHaveBeenCalled();
    });

    it.each([1, 128 * 1024])("enforces upload limits with a misleading Content-Length (%i extra bytes)", async (extra) => {
      const file = new File([new Uint8Array(MAX_PDF_SIZE_BYTES + extra)], "invoice.pdf", { type: "application/pdf" });
      const request = requestWith(file);
      request.headers.set("content-length", "1");

      await expectFailure(request, 413, "FILE_TOO_LARGE");
      expect(extract).not.toHaveBeenCalled();
    });

    it("accepts a PDF at the exact size limit", async () => {
      const bytes = new Uint8Array(MAX_PDF_SIZE_BYTES);
      bytes.set(new TextEncoder().encode(pdf));

      const response = await POST(requestWith(new File([bytes], "invoice.pdf", { type: "application/pdf" })));
      expect(response.status).toBe(200);
    });

    it.each(["multipart/form-data; boundary=broken", "application/json"])(
      "rejects a malformed request with %s",
      async (contentType) => {
        const request = new Request(url, {
          method: "POST",
          headers: { "content-type": contentType },
          body: "invalid body",
        });

        await expectFailure(request, 400, "MALFORMED_REQUEST");
        expect(extract).not.toHaveBeenCalled();
      },
    );
  });

  it.each([
    ["INVALID_INVOICE", 422],
    ["INVALID_MODEL_RESPONSE", 502],
    ["ANTHROPIC_API_FAILURE", 502],
    ["MISSING_SERVER_CONFIGURATION", 500],
  ] as const)("stops after an extraction error (%s)", async (code, status) => {
    const error = new AppError(code);
    error.message = "Private provider detail from a PDF";
    extract.mockRejectedValueOnce(error);

    const body = await expectFailure(requestWith(), status, code);
    expect(JSON.stringify(body)).not.toContain(error.message);
    expect(rates).not.toHaveBeenCalled();
  });

  it.each([
    [null, "UNIDENTIFIED_CURRENCY"],
    ["JPY", "UNSUPPORTED_CURRENCY"],
  ] as const)("does not fetch rates for source currency %s", async (sourceCurrency, code) => {
    extract.mockResolvedValueOnce({ ...invoice, sourceCurrency });

    await expectFailure(requestWith(), 422, code);
    expect(rates).not.toHaveBeenCalled();
  });

  it.each([
    ["EXCHANGE_RATES_UNAVAILABLE", 503],
    ["INVALID_EXCHANGE_RATES", 502],
  ] as const)("maps a Frankfurter error (%s)", async (code, status) => {
    rates.mockRejectedValueOnce(new AppError(code));

    await expectFailure(requestWith(), status, code);
    expect(rates).toHaveBeenCalledExactlyOnceWith("EUR");
  });

  it("returns a generic error for an unexpected failure", async () => {
    extract.mockRejectedValueOnce(new Error("Unexpected private error at D:/private/invoice.pdf"));

    const body = await expectFailure(requestWith(), 500, "INTERNAL_ERROR");
    expect(body).toEqual({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "The invoice could not be processed. Please try again." },
    });
    expect(rates).not.toHaveBeenCalled();
  });
});
