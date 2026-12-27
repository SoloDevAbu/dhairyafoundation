import { assertEquals } from "jsr:@std/assert@1";
import {
  hasValidImageMagicBytes,
  isAllowedDisplayImageMimeType,
} from "../../functions/_shared/media.ts";

Deno.test("Display image MIME & magic byte validation", () => {
  assertEquals(isAllowedDisplayImageMimeType("image/jpeg"), true);
  assertEquals(isAllowedDisplayImageMimeType("image/png"), true);
  assertEquals(isAllowedDisplayImageMimeType("image/webp"), true);
  assertEquals(isAllowedDisplayImageMimeType("application/pdf"), false);
  assertEquals(isAllowedDisplayImageMimeType("image/svg+xml"), false);

  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const pngBytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
  ]);
  const webpBytes = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
  ]);
  const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);

  assertEquals(hasValidImageMagicBytes(jpegBytes, "image/jpeg"), true);
  assertEquals(hasValidImageMagicBytes(pngBytes, "image/png"), true);
  assertEquals(hasValidImageMagicBytes(webpBytes, "image/webp"), true);

  // Spoofed Content-Type checks must fail
  assertEquals(hasValidImageMagicBytes(pdfBytes, "image/jpeg"), false);
  assertEquals(hasValidImageMagicBytes(jpegBytes, "image/png"), false);
  assertEquals(hasValidImageMagicBytes(pngBytes, "image/webp"), false);
});
