import { SUPPORTED_CURRENCIES, type SupportedCurrency } from "@/lib/currency";
import type { CurrencyAmounts, ProcessedInvoice } from "@/types/processed-invoice";

const publicationDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
const referenceRate = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 21 });
const convertedFormats = {
  USD: currencyFormat("USD", 2),
  EUR: currencyFormat("EUR", 2),
  GBP: currencyFormat("GBP", 2),
};

function currencyFormat(currency: SupportedCurrency, fractionDigits: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: fractionDigits,
  });
}

function formatAmount(amount: number, currency: SupportedCurrency, original: boolean): string {
  if (!original) return convertedFormats[currency].format(amount);

  const [mantissa, exponent = "0"] = amount.toString().split("e");
  const fractionDigits = Math.max(2, (mantissa.split(".")[1]?.length ?? 0) - Number(exponent));
  // Use the original number's scientific notation if the formatter cannot show all its digits.
  if (fractionDigits > 20) return `${amount} ${currency}`;
  return currencyFormat(currency, fractionDigits).format(amount);
}

function AmountCells({ amounts, source }: { amounts: CurrencyAmounts; source: SupportedCurrency }) {
  return SUPPORTED_CURRENCIES.map((currency) => (
    <td
      key={currency}
      className={`px-4 py-3 text-right whitespace-nowrap tabular-nums ${currency === source ? "bg-slate-100 font-semibold" : ""}`}
    >
      {formatAmount(amounts[currency], currency, currency === source)}
    </td>
  ));
}

export function InvoiceResults({ invoice, filename }: { invoice: ProcessedInvoice; filename: string }) {
  const { sourceCurrency, exchangeRates } = invoice;

  return (
    <section aria-labelledby="invoice-results-title" className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-4 px-4 py-5 sm:px-6">
        <div className="min-w-0">
          <h2 id="invoice-results-title" className="text-xl font-semibold tracking-tight">Invoice results</h2>
          <p className="mt-1 text-sm text-slate-600 wrap-anywhere">{filename}</p>
        </div>
        <dl className="text-sm">
          <dt className="text-slate-600">Source currency</dt>
          <dd className="mt-1 font-semibold">{sourceCurrency}</dd>
        </dl>
      </div>

      <div
        role="region"
        aria-label="Invoice amounts, scroll horizontally if needed"
        tabIndex={0}
        className="overflow-x-auto border-y border-slate-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-slate-700"
      >
        <table className="w-full min-w-xl border-collapse text-sm">
          <caption className="sr-only">Invoice line items and printed total by currency</caption>
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
            <tr>
              <th scope="col" className="w-2/5 px-4 py-3 text-left">Description</th>
              {SUPPORTED_CURRENCIES.map((currency) => (
                <th scope="col" key={currency} className={`px-4 py-3 text-right ${currency === sourceCurrency ? "bg-slate-100 text-slate-950" : ""}`}>
                  {currency}
                  {currency === sourceCurrency && <span className="mt-0.5 block text-xs font-medium text-slate-600">Original</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {invoice.lineItems.map(({ description, amounts }, index) => (
              <tr key={index}>
                <th scope="row" className="px-4 py-3 text-left font-normal wrap-anywhere">{description}</th>
                <AmountCells amounts={amounts} source={sourceCurrency} />
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-semibold">
            <tr>
              <th scope="row" className="px-4 py-3.5 text-left">Printed invoice total</th>
              <AmountCells amounts={invoice.total} source={sourceCurrency} />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="px-4 py-5 text-sm sm:px-6">
        <h3 className="font-semibold">Latest published reference rates</h3>
        <p className="mt-1 text-slate-600">
          {exchangeRates.provider} · Published <time dateTime={exchangeRates.date}>
            {publicationDate.format(new Date(`${exchangeRates.date}T00:00:00Z`))}
          </time>
        </p>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 font-medium tabular-nums">
          {SUPPORTED_CURRENCIES.filter((currency) => currency !== sourceCurrency).map((currency) => (
            <li key={currency}>1 {sourceCurrency} = {referenceRate.format(exchangeRates.rates[currency])} {currency}</li>
          ))}
        </ul>
        <p className="mt-2 text-slate-600">Rates may reflect the most recent working day.</p>
      </div>
    </section>
  );
}
