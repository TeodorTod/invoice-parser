import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchExchangeRates } from "./exchange-rates";

vi.mock("server-only", () => ({}));

const fetchMock = vi.fn<typeof fetch>();
const eurResponse = { base: "EUR", date: "2026-02-27", rates: { USD: 1.15, GBP: 0.85 }, amount: 1 };

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fetchExchangeRates", () => {
  it.each([
    ["USD", { EUR: 0.87, GBP: 0.74 }, "EUR,GBP"],
    ["EUR", { USD: 1.15, GBP: 0.85 }, "USD,GBP"],
    ["GBP", { USD: 1.35, EUR: 1.18 }, "USD,EUR"],
  ] as const)("fetches only the two targets for %s", async (base, rates, symbols) => {
    fetchMock.mockResolvedValueOnce(Response.json({ ...eurResponse, base, rates }));

    await expect(fetchExchangeRates(base)).resolves.toEqual({
      provider: "Frankfurter",
      date: eurResponse.date,
      rates: { ...rates, [base]: 1 },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [input, options] = fetchMock.mock.calls[0];
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe("https://api.frankfurter.dev/v1/latest");
    expect([...url.searchParams]).toEqual([["base", base], ["symbols", symbols]]);
    expect(options).toMatchObject({ cache: "no-store", signal: expect.any(AbortSignal) });
  });

  it.each([
    ["missing target", { ...eurResponse, rates: { USD: 1.15 } }],
    ["wrong base", { ...eurResponse, base: "GBP" }],
    ["invalid calendar date", { ...eurResponse, date: "2026-02-29" }],
    ["string rate", { ...eurResponse, rates: { USD: "1.15", GBP: 0.85 } }],
    ["zero rate", { ...eurResponse, rates: { USD: 0, GBP: 0.85 } }],
    ["negative rate", { ...eurResponse, rates: { USD: 1.15, GBP: -0.85 } }],
    ["malformed payload", []],
  ])("rejects a response with %s", async (_label, payload) => {
    fetchMock.mockResolvedValueOnce(Response.json(payload));
    await expect(fetchExchangeRates("EUR")).rejects.toMatchObject({ code: "INVALID_EXCHANGE_RATES" });
  });

  it.each([
    ["invalid JSON", "{"],
    ["a non-finite rate", '{"base":"EUR","date":"2026-02-27","rates":{"USD":1e309,"GBP":0.85}}'],
  ])("rejects %s", async (_label, body) => {
    fetchMock.mockResolvedValueOnce(new Response(body));
    await expect(fetchExchangeRates("EUR")).rejects.toMatchObject({ code: "INVALID_EXCHANGE_RATES" });
  });

  it("reports HTTP failure with a safe message", async () => {
    fetchMock.mockResolvedValueOnce(new Response("internal details", { status: 503 }));
    await expect(fetchExchangeRates("EUR")).rejects.toMatchObject({
      code: "EXCHANGE_RATES_UNAVAILABLE",
      message: "Exchange rates are unavailable right now. Please try again.",
    });
  });

  it("reports a network failure", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(fetchExchangeRates("EUR")).rejects.toMatchObject({ code: "EXCHANGE_RATES_UNAVAILABLE" });
  });

  it("uses a ten-second timeout and handles its abort", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    fetchMock.mockImplementationOnce((_input, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener("abort", () => reject(options.signal?.reason), { once: true });
    }));

    const request = fetchExchangeRates("EUR");
    expect(timeout).toHaveBeenCalledWith(10_000);
    controller.abort(new DOMException("Test timeout", "TimeoutError"));
    await expect(request).rejects.toMatchObject({ code: "EXCHANGE_RATES_UNAVAILABLE" });
  });
});
