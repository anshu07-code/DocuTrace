import { extname } from "node:path";

import { AppError } from "./errors";

const PDF_MIME = "application/pdf";
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type DetectedDocumentFile = {
  extension: "pdf" | "docx";
  mimeType: string;
};

/**
 * Client ke MIME/type par bharosa nahi karte.
 * File ke actual bytes (magic bytes) se verify karte hain.
 */
export function validateDocumentBuffer(
  buffer: Buffer,
  originalFilename: string
): DetectedDocumentFile {
  if (buffer.length === 0) {
    throw new AppError(
      400,
      "EMPTY_FILE",
      "Uploaded file is empty"
    );
  }

  const ext = extname(originalFilename).toLowerCase();

  const isPdfMagic =
    buffer.subarray(0, 5).toString("ascii") === "%PDF-";

  const isZipMagic =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;

  // DOCX ek ZIP container hota hai jisme word/document.xml hota hai.
  const isDocxMagic =
    isZipMagic &&
    buffer.includes(Buffer.from("word/document.xml"));

  if (ext === ".pdf" && isPdfMagic) {
    return {
      extension: "pdf",
      mimeType: PDF_MIME,
    };
  }

  if (ext === ".docx" && isDocxMagic) {
    return {
      extension: "docx",
      mimeType: DOCX_MIME,
    };
  }

  throw new AppError(
    415,
    "UNSUPPORTED_FILE_TYPE",
    "Only valid PDF and DOCX files are allowed"
  );
}

/**
 * Original filename untrusted input hai.
 * Path traversal / weird characters remove karke safe name banate hain.
 */
export function sanitizeDocumentFilename(
  originalFilename: string,
  extension: "pdf" | "docx"
): string {
  const base =
    originalFilename.split(/[\\/]/).pop() ?? "document";

  const existingExt = extname(base);
  const stem =
    existingExt.length > 0
      ? base.slice(0, base.length - existingExt.length)
      : base;

  const safeStem =
    stem
      .replace(/[^A-Za-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 120) || "document";

  return `${safeStem}.${extension}`;
}