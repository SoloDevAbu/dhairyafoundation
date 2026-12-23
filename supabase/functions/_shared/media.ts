import { ERROR_CODES } from "./error-codes.ts";
import { AppError } from "./errors.ts";

export const DISPLAY_MEDIA_BUCKET = "driver-display-media" as const;
export const MAX_DISPLAY_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MiB

export const ALLOWED_DISPLAY_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type DisplayImageMimeType =
  (typeof ALLOWED_DISPLAY_IMAGE_MIME_TYPES)[number];

const MIME_TO_EXTENSION: Record<DisplayImageMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function isAllowedDisplayImageMimeType(
  value: string,
): value is DisplayImageMimeType {
  return (ALLOWED_DISPLAY_IMAGE_MIME_TYPES as readonly string[]).includes(
    value,
  );
}

/**
 * Verifies the leading file signature (magic bytes) matches the declared image MIME type
 * so spoofed Content-Type headers or non-image payloads (PDF, text, executables) are rejected.
 */
export function hasValidImageMagicBytes(
  bytes: Uint8Array,
  mimeType: DisplayImageMimeType,
): boolean {
  if (mimeType === "image/jpeg") {
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }

  if (mimeType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (mimeType === "image/webp") {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 && // R
      bytes[1] === 0x49 && // I
      bytes[2] === 0x46 && // F
      bytes[3] === 0x46 && // F
      bytes[8] === 0x57 && // W
      bytes[9] === 0x45 && // E
      bytes[10] === 0x42 && // B
      bytes[11] === 0x50 // P
    );
  }

  return false;
}

export interface ParsedDisplayImageUpload {
  bytes: Uint8Array;
  mimeType: DisplayImageMimeType;
  extension: string;
  fileSizeBytes: number;
  formData: FormData;
}

/**
 * Parses a `multipart/form-data` request containing an image `file` field,
 * enforcing MIME allowlist, 5 MB size cap, and magic-byte verification.
 */
export async function parseDisplayImageFormData(
  req: Request,
): Promise<ParsedDisplayImageUpload> {
  const contentType = req.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("multipart/form-data")) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Image upload requests must use multipart/form-data.",
      400,
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch (err) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Invalid multipart/form-data payload.",
      400,
      undefined,
      err,
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof Blob)) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "A non-empty image file in the 'file' form field is required.",
      400,
    );
  }

  const declaredMime =
    fileEntry.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!isAllowedDisplayImageMimeType(declaredMime)) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Unsupported image MIME type. Allowed types: image/jpeg, image/png, image/webp.",
      400,
      { mime_type: declaredMime || null },
    );
  }

  if (fileEntry.size <= 0 || fileEntry.size > MAX_DISPLAY_IMAGE_BYTES) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      `Image file size must be between 1 byte and ${MAX_DISPLAY_IMAGE_BYTES} bytes (5 MB).`,
      400,
      { file_size_bytes: fileEntry.size },
    );
  }

  const bytes = new Uint8Array(await fileEntry.arrayBuffer());
  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_DISPLAY_IMAGE_BYTES) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      `Image file size must be between 1 byte and ${MAX_DISPLAY_IMAGE_BYTES} bytes (5 MB).`,
      400,
      { file_size_bytes: bytes.byteLength },
    );
  }

  if (!hasValidImageMagicBytes(bytes, declaredMime)) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Uploaded file contents do not match the declared image format.",
      400,
      { mime_type: declaredMime },
    );
  }

  return {
    bytes,
    mimeType: declaredMime,
    extension: MIME_TO_EXTENSION[declaredMime],
    fileSizeBytes: bytes.byteLength,
    formData,
  };
}
