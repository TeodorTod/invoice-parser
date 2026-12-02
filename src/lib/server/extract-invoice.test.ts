import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractInvoice } from "./extract-invoice";

vi.mock("server-only", () => ({}));

const pdf = Buffer.from("%PDF-1.7\nSynthetic test bytes");
const invoice = {
  sourceCurrency: "USD",
  lineItems: [
    { description: "Consulting", amount: 100 },
    { description: "Discount", amount: -10 },
  ],
  total: 108,
};

const fetchMock = vi.fn<typeof fetch>();

function modelResponse(text: string, stopReason = "end_turn") {
  return Response.json({
    stop_reason: stopReason,
    content: [{ type: "text", text }],
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("ANTHROPIC_API_KEY", "test-api-key");
  vi.stubEnv("ANTHROPIC_MODEL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("extractInvoice", () => {
  it("sends a structured PDF request and preserves the discount and printed total", async () => {
    fetchMock.mockResolvedValueOnce(modelResponse(JSON.stringify({ invoice })));

    await expect(extractInvoice(pdf)).resolves.toEqual(invoice);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://api.anthropic.com/v1/messages");
    expect(JSON.parse(String(options?.body))).toMatchObject({
      model: "claude-haiku-5-5",
      messages: [
        {
          role: "user",
          content: expect.arrayContaining([
            {
              type: "document",
              source: { type: "base64", media_type: "application/pdf", data: pdf.toString("base64") },
            },
          ]),
        },
      ],
      output_config: {
        format: {
          type: "json_schema",
          schema: { required: ["invoice"], additionalProperties: false },
        },
      },
    });
  });

  it("honors a model override", async () => {
    vi.stubEnv("ANTHROPIC_MODEL", "claude-sonnet-5-5");
    fetchMock.mockResolvedValueOnce(modelResponse(JSON.stringify({ invoice })));

    await extractInvoice(pdf);

    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      model: "claude-sonnet-5-5",
    });
  });

  it.each(["JPY", null])("returns source currency %s for separate validation", async (sourceCurrency) => {
    fetchMock.mockResolvedValueOnce(modelResponse(JSON.stringify({ invoice: { ...invoice, sourceCurrency } })));

    await expect(extractInvoice(pdf)).resolves.toMatchObject({ sourceCurrency });
  });

  it("handles an explicitly unreadable or incomplete invoice", async () => {
    fetchMock.mockResolvedValueOnce(modelResponse('{"invoice":null}'));

    await expect(extractInvoice(pdf)).rejects.toMatchObject({ code: "INVALID_INVOICE" });
  });

  it.each([
    ["malformed JSON", '{"invoice":'],
    ["a missing total", '{"invoice":{"sourceCurrency":"USD","lineItems":[{"description":"Fee","amount":12}]}}'],
    ["a missing line amount", '{"invoice":{"sourceCurrency":"USD","lineItems":[{"description":"Fee"}],"total":12}}'],
  ])("rejects %s", async (_label, output) => {
    fetchMock.mockResolvedValueOnce(modelResponse(output));

    await expect(extractInvoice(pdf)).rejects.toMatchObject({ code: "INVALID_MODEL_RESPONSE" });
  });

  it("rejects a response cut off at the token limit", async () => {
    fetchMock.mockResolvedValueOnce(modelResponse(JSON.stringify({ invoice }), "max_tokens"));

    await expect(extractInvoice(pdf)).rejects.toMatchObject({ code: "INVALID_MODEL_RESPONSE" });
  });

  it("bounds retries and sanitizes Anthropic API errors", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json(
        { error: { type: "overloaded_error", message: "private provider details" } },
        { status: 529, headers: { "retry-after-ms": "1" } },
      ),
    );

    await expect(extractInvoice(pdf)).rejects.toMatchObject({
      code: "ANTHROPIC_API_FAILURE",
      message: "The invoice extraction service could not complete the request.",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects obvious non-PDF bytes before calling Anthropic", async () => {
    await expect(extractInvoice(Buffer.from("not a PDF"))).rejects.toMatchObject({
      code: "INVALID_INVOICE",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports missing configuration without calling Anthropic", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", undefined);

    await expect(extractInvoice(pdf)).rejects.toMatchObject({ code: "MISSING_SERVER_CONFIGURATION" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
