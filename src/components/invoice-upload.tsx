"use client";

import { useRef, useState } from "react";
import { getAppErrorMessage } from "@/lib/errors";
import { uploadInvoice } from "@/lib/invoice-api-client";
import { MAX_PDF_SIZE_BYTES } from "@/lib/upload-limits";
import type { ProcessedInvoice } from "@/types/processed-invoice";
import { InvoiceResults } from "./invoice-results";

const maxSizeMiB = MAX_PDF_SIZE_BYTES / (1024 * 1024);
const sizeFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${sizeFormat.format(bytes / 1024)} KiB`;
  return `${sizeFormat.format(bytes / (1024 * 1024))} MiB`;
}

export function InvoiceUpload() {
  const [selected, setSelected] = useState<{ name: string; size: number } | null>(null);
  const [result, setResult] = useState<ProcessedInvoice | null>(null);
  const [error, setError] = useState("");
  const [processing, setProcessing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inFlight = useRef(false);

  async function processFiles(files: FileList | null) {
    if (inFlight.current) return;

    setResult(null);
    setSelected(null);
    setError("");

    if (!files?.length) return setError(getAppErrorMessage("MISSING_FILE"));
    if (files.length > 1) return setError(getAppErrorMessage("MULTIPLE_FILES"));

    const file = files[0];
    setSelected({ name: file.name, size: file.size });
    const mime = file.type.split(";", 1)[0].trim().toLowerCase();
    if (!file.name.toLowerCase().endsWith(".pdf") ||
      (mime && mime !== "application/pdf" && mime !== "application/octet-stream")) {
      return setError(getAppErrorMessage("UNSUPPORTED_FILE_TYPE"));
    }
    if (file.size === 0) return setError(getAppErrorMessage("EMPTY_FILE"));
    if (file.size > MAX_PDF_SIZE_BYTES) return setError(getAppErrorMessage("FILE_TOO_LARGE"));

    inFlight.current = true;
    setProcessing(true);
    try {
      const response = await uploadInvoice(file);
      if (response.success) {
        setResult(response.data);
      } else {
        setError(response.error.message);
      }
    } catch {
      setError(getAppErrorMessage("INTERNAL_ERROR"));
    } finally {
      inFlight.current = false;
      setProcessing(false);
    }
  }

  return (
    <div className="mt-7 space-y-6">
      <section aria-label="PDF upload" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div
          className={`relative flex min-h-44 flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center ${dragging ? "border-slate-700 bg-slate-100" : "border-slate-400 bg-slate-50"}`}
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = inFlight.current ? "none" : "copy";
            if (!inFlight.current) setDragging(true);
          }}
          onDragLeave={(event) => {
            if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
              setDragging(false);
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void processFiles(event.dataTransfer.files);
          }}
        >
          <p className="mb-3 text-sm font-medium text-slate-700">Drag and drop a PDF here</p>
          <input
            id="invoice-file"
            className="peer sr-only"
            type="file"
            accept=".pdf,application/pdf"
            disabled={processing}
            aria-describedby="upload-limit"
            onChange={(event) => {
              const files = event.currentTarget.files;
              if (files?.length) void processFiles(files);
              event.currentTarget.value = "";
            }}
          />
          <label
            htmlFor="invoice-file"
            className="cursor-pointer rounded-md bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-slate-700 peer-disabled:cursor-not-allowed peer-disabled:bg-slate-600"
          >
            {processing ? "Processing PDF…" : selected ? "Choose another PDF" : "Choose PDF"}
          </label>
          <p id="upload-limit" className="mt-3 text-sm text-slate-600">One PDF, up to {maxSizeMiB} MiB</p>
        </div>

        {selected && (
          <p className="mt-4 flex min-w-0 flex-wrap items-baseline gap-x-3 text-sm">
            <span className="min-w-0 font-medium wrap-anywhere">{selected.name}</span>
            <span className="text-slate-600">{formatSize(selected.size)}</span>
          </p>
        )}
        <div role="status" aria-atomic="true">
          {processing ? <ProcessingState /> : result ? <span className="sr-only">Invoice processed.</span> : null}
        </div>
        {error && <ErrorMessage message={error} />}
      </section>
      {result && selected && <InvoiceResults invoice={result} filename={selected.name} />}
    </div>
  );
}

function ProcessingState() {
  return (
    <div className="mt-4 rounded-lg border border-slate-300 bg-slate-50 p-4 text-sm">
      <p className="font-semibold">Analyzing your invoice and retrieving exchange rates…</p>
      <p className="mt-1 text-slate-600">Complex invoices may take longer to process.</p>
    </div>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
      <p className="font-semibold">Invoice could not be processed</p>
      <p className="mt-1">{message}</p>
    </div>
  );
}
