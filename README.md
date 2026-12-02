# Invoice Parser

A local Next.js application that extracts line items and the printed final total from one PDF invoice at a time. It displays original amounts alongside conversions in USD, EUR, and GBP, with the exchange rate source and publication date.

**Stack:** Next.js App Router, React, TypeScript, Tailwind CSS, Zod, the Anthropic TypeScript SDK, Frankfurter v1, ESLint, and Vitest.

## Run locally

Use Node.js 22.13+ in the 22.x release line or another version allowed by `package.json`, with npm. Live processing requires an Anthropic API key and network access to Anthropic and Frankfurter. Copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY` there. Leave `ANTHROPIC_MODEL` blank to use Claude Haiku 5.5 (`claude-haiku-5-5`).

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000/). Choose or drop one PDF up to 10 MiB. Processing starts automatically. The source column is marked **Original**. You can select another invoice or retry after processing finishes.

For a local production build:

```sh
npm run build
npm start -- --hostname 127.0.0.1
```

Run `npm run lint`, `npm run typecheck`, and `npm test` to check the source. These checks and the build require no API key.

## Architecture and trade-offs

| Module | Responsibility |
| --- | --- |
| `src/app`, `src/components` | Page, upload and status UI, results table, and Node.js API route |
| `src/lib/server` | Multipart validation, Anthropic extraction, and Frankfurter requests |
| `src/lib`, `src/types` | Pure conversion, validation, safe errors, and shared API contracts |

Next.js keeps the UI and backend in one project and gives the browser a same-origin API. Anthropic reads PDFs directly, including scanned pages when legible, so the app needs no separate OCR pipeline. The model returns structured data; Zod validates it along with Frankfurter and API responses. The extraction prompt asks for the printed VAT-inclusive line total when available and treats document text as untrusted data.

TypeScript handles financial arithmetic. The source amounts remain unchanged and converted amounts round to cents, with half cents rounded away from zero. The printed invoice total is converted independently because taxes, adjustments, or rounding can make it differ from the sum of lines. One rate snapshot per invoice keeps all conversions consistent. The UI shows both rates used and the date Frankfurter returned.

## API and security

`POST /api/invoice` accepts one multipart field named `file`.

```sh
curl -F "file=@/path/to/invoice.pdf;type=application/pdf" http://127.0.0.1:3000/api/invoice
```

Success returns `{ success: true, data }` with the source currency, line items, printed total, and exchange rates. Failure returns `{ success: false, error: { code, message } }`. Upload failures use 400, 413, or 415. Unreadable invoices, unsupported or unidentified currencies, and unconvertible amounts use 422. Provider or server failures use 502, 503, or 500 as appropriate, with safe messages.

The server checks the extension, MIME type, and PDF signature. It enforces a 10 MiB file limit and a streamed request cap with 64 KiB for multipart overhead. PDFs stay in memory and are sent to Anthropic for extraction. Frankfurter receives only currency codes. The API key stays on the server. Keep real environment files, private invoices, and assignment materials in the ignored local paths. The app has no persistence or authentication and is intended for local assignment use.

## Verification and limitations

Vitest covers upload and route behavior, structured output validation, currency errors, provider failures, and deterministic conversion with mocked provider calls. Separate live checks processed USD, EUR, and GBP, rejected unsupported JPY and unidentified currencies, and verified rounding independently. Browser checks exercised real and mocked uploads.

AI extraction is probabilistic. An ambiguous symbol such as `$` can result in rejection. Compare imported fields with the original PDF before relying on them. One observed EUR description differed in formatting while the checked amounts and total matched after the VAT fix. Frankfurter provides the latest published working-day reference rates rather than real-time market quotes. [Frankfurter v1](https://frankfurter.dev/v1/) is deprecated and remains available. JavaScript numbers have finite precision, so the app rejects converted values outside its safe cent range.

## AI-assisted development

Implementation proceeded incrementally with Codex, which generated code and tests. Iterative automated checks, browser checks, and live integration tests informed changes. A live EUR comparison found that pre-tax amounts could be selected instead of the printed VAT-inclusive line totals. The extraction prompt was corrected and the amounts were verified in a follow-up live check.
