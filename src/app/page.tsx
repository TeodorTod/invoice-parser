import { InvoiceUpload } from "@/components/invoice-upload";

export default function Home() {
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-950">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-5 py-5 text-lg font-semibold tracking-tight sm:px-8">
          Invoice Parser
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 pt-9 pb-16 sm:px-8 sm:pt-12">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Upload an invoice</h1>
        <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600 sm:text-base">
          Extract line items from a PDF and see the printed total in USD, EUR, and GBP.
        </p>
        <InvoiceUpload />
      </main>
    </div>
  );
}
