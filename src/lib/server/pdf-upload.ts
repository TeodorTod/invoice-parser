import "server-only";

import { AppError } from "../errors";
import { MAX_PDF_SIZE_BYTES } from "../upload-limits";

// Allow room for the multipart boundary and form headers.
const MAX_MULTIPART_SIZE_BYTES = MAX_PDF_SIZE_BYTES + 64 * 1024;
const PDF_SIGNATURE = Buffer.from("%PDF-");

export function hasPdfSignature(bytes: Uint8Array): boolean {
  return PDF_SIGNATURE.every((byte, index) => bytes[index] === byte);
}

async function readMultipartForm(request: Request): Promise<FormData> {
  const contentType = request.headers.get("content-type");
  if (contentType?.split(";", 1)[0].trim().toLowerCase() !== "multipart/form-data" || !request.body) {
    throw new AppError("MALFORMED_REQUEST");
  }
  if (Number(request.headers.get("content-length")) > MAX_MULTIPART_SIZE_BYTES) {
    throw new AppError("FILE_TOO_LARGE");
  }

  let bytesRead = 0;
  const body = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytesRead += chunk.byteLength;
      if (bytesRead > MAX_MULTIPART_SIZE_BYTES) {
        throw new AppError("FILE_TOO_LARGE");
      }
      controller.enqueue(chunk);
    },
  }));

  try {
    return await new Response(body, { headers: { "content-type": contentType } }).formData();
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("MALFORMED_REQUEST");
  }
}

export async function readPdfUpload(request: Request): Promise<Uint8Array> {
  const form = await readMultipartForm(request);
  const files = [...form.values()].filter((value) => typeof value !== "string");
  const fileEntries = form.getAll("file");
  if (files.length > 1 || fileEntries.length > 1) {
    throw new AppError("MULTIPLE_FILES");
  }

  const [file] = fileEntries;
  if (!file || typeof file === "string") {
    throw new AppError("MISSING_FILE");
  }
  if (file.size === 0) {
    throw new AppError("EMPTY_FILE");
  }
  if (file.size > MAX_PDF_SIZE_BYTES) {
    throw new AppError("FILE_TOO_LARGE");
  }

  const mimeType = file.type.split(";", 1)[0].trim().toLowerCase();
  const hasPdfExtension = file.name.toLowerCase().endsWith(".pdf");
  const hasCompatibleMimeType = !mimeType || mimeType === "application/pdf" || mimeType === "application/octet-stream";
  if (!hasPdfExtension || !hasCompatibleMimeType) {
    throw new AppError("UNSUPPORTED_FILE_TYPE");
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasPdfSignature(bytes)) {
    throw new AppError("UNSUPPORTED_FILE_TYPE");
  }
  return bytes;
}
