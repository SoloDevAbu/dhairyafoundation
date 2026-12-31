import { AVATAR_UPLOAD } from "@workspace/shared/constants"

/** Where the cropped square sits on the original image, in source pixels. */
export type CropArea = { x: number; y: number; size: number }

const MB = 1024 * 1024

/** Returns an error message, or null when the file can be used. */
export function checkAvatarFile(file: File): string | null {
  const types: readonly string[] = AVATAR_UPLOAD.MIME_TYPES
  if (!types.includes(file.type)) {
    return /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
      ? "HEIC photos aren't supported. Choose a JPG or PNG, or take a screenshot of the photo."
      : "Choose a JPG, PNG or WebP photo."
  }
  if (file.size > AVATAR_UPLOAD.MAX_SOURCE_BYTES) {
    return `This photo is too large. Choose one under ${AVATAR_UPLOAD.MAX_SOURCE_BYTES / MB} MB.`
  }
  return null
}

/** Loads a picked file into an image element. Browsers apply EXIF rotation. */
export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = "async"
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error("This photo couldn't be opened."))
    image.src = url
  })
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, quality)
  )
}

/**
 * Draws the crop area into a square of AVATAR_UPLOAD.OUTPUT_SIZE pixels and
 * encodes it as WebP (JPEG where WebP encoding isn't supported), lowering the
 * quality until it fits the bucket limit.
 */
export async function cropToSquare(
  image: HTMLImageElement,
  crop: CropArea
): Promise<Blob> {
  const size = Math.min(AVATAR_UPLOAD.OUTPUT_SIZE, Math.round(crop.size))
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext("2d")
  if (!context) throw new Error("Your browser can't edit photos.")

  // White behind transparent PNGs, so they don't turn black as JPEG.
  context.fillStyle = "#ffffff"
  context.fillRect(0, 0, size, size)
  context.imageSmoothingQuality = "high"
  context.drawImage(
    image,
    crop.x,
    crop.y,
    crop.size,
    crop.size,
    0,
    0,
    size,
    size
  )

  for (const quality of [0.86, 0.76, 0.64, 0.5]) {
    let blob = await toBlob(canvas, "image/webp", quality)
    // Browsers that can't encode WebP fall back to PNG; use JPEG instead.
    if (!blob || blob.type !== "image/webp") {
      blob = await toBlob(canvas, "image/jpeg", quality)
    }
    if (blob && blob.size <= AVATAR_UPLOAD.MAX_BYTES) return blob
  }
  throw new Error("This photo couldn't be made small enough. Try another one.")
}

/**
 * Storage path for an avatar, matching the bucket policy (`{uid}/{uuid}.{ext}`).
 * TODO(auth): upload with
 *   supabase.storage.from(AVATAR_UPLOAD.BUCKET).upload(path, blob, { contentType: blob.type })
 * then PATCH profiles { avatar_url: path } and delete the previous file.
 */
export function avatarStoragePath(userId: string, blob: Blob) {
  const ext = blob.type === "image/webp" ? "webp" : "jpg"
  return `${userId}/${crypto.randomUUID()}.${ext}`
}
