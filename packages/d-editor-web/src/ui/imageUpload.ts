export interface ImageUploadResult {
  readonly src: string;
  readonly alt?: string;
}

export interface ImageUploadContext {
  readonly blockId: string;
  readonly signal: AbortSignal;
  readonly onProgress?: (progress: number) => void;
}

export type ImageUploadHandler = (
  file: File,
  context: ImageUploadContext,
) => Promise<ImageUploadResult>;

export interface DEditorImageConfig {
  /**
   * Host-provided async upload callback invoked after the user selects a file.
   * Must resolve with the persisted image URL (`src`) and optional default `alt`.
   */
  readonly onUpload: ImageUploadHandler;
  /**
   * Accepted MIME types or extensions for the file chooser.
   * Defaults to `'image/*,.heic,.heif'`.
   */
  readonly accept?: string;
  /**
   * Optional maximum file size in bytes validated before calling `onUpload`.
   */
  readonly maxSizeBytes?: number;
}

const HEIC_MIME_TYPES = new Set([
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
]);

const HEIC_FTYP_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'msf1',
]);

/**
 * Checks whether an image `src` uses a safe renderable scheme (`http:`, `https:`,
 * `blob:`, `data:image/`, or a relative path). Rejects unsafe schemes like
 * `javascript:` or `data:text/html`.
 */
export function isSafeImageSrc(src: string): boolean {
  const trimmed = src.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  if (trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return true;
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('blob:') ||
    lower.startsWith('data:image/')
  ) {
    return true;
  }
  return false;
}

function readAsciiFourCC(bytes: Uint8Array, offset: number): string {
  if (offset + 4 > bytes.length) {
    return '';
  }
  return String.fromCharCode(
    bytes[offset]!,
    bytes[offset + 1]!,
    bytes[offset + 2]!,
    bytes[offset + 3]!,
  );
}

/**
 * Inspects ISO Base Media File Format (`ftyp` box) header bytes to detect
 * iPhone/Apple HEIC and HEIF images even when MIME metadata or extensions are missing.
 */
export function isHeicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 12) {
    return false;
  }
  if (readAsciiFourCC(bytes, 4) !== 'ftyp') {
    return false;
  }
  const boxSize =
    ((bytes[0]! << 24) >>> 0) |
    (bytes[1]! << 16) |
    (bytes[2]! << 8) |
    bytes[3]!;
  const scanEnd = Math.min(
    bytes.length,
    boxSize >= 12 ? boxSize : bytes.length,
  );

  // Major brand at bytes 8..11
  if (HEIC_FTYP_BRANDS.has(readAsciiFourCC(bytes, 8).toLowerCase())) {
    return true;
  }
  // Compatible brands start at byte 16 in 4-byte steps
  for (let offset = 16; offset + 4 <= scanEnd; offset += 4) {
    if (HEIC_FTYP_BRANDS.has(readAsciiFourCC(bytes, offset).toLowerCase())) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether an image URL or data URI appears to reference a HEIC/HEIF photo.
 */
export function isLikelyHeicSrc(src: string): boolean {
  const trimmed = src.trim().toLowerCase();
  if (
    trimmed.startsWith('data:image/heic') ||
    trimmed.startsWith('data:image/heif')
  ) {
    return true;
  }
  const withoutQuery = trimmed.split(/[?#]/, 1)[0] ?? '';
  return withoutQuery.endsWith('.heic') || withoutQuery.endsWith('.heif');
}

/**
 * Detects whether a browser `File` is a HEIC/HEIF image (by MIME type, filename
 * extension, or ISO BMFF `ftyp` magic bytes).
 */
export async function isHeicFile(file: File): Promise<boolean> {
  const mime = file.type.trim().toLowerCase();
  if (HEIC_MIME_TYPES.has(mime)) {
    return true;
  }
  const name = file.name.trim().toLowerCase();
  if (name.endsWith('.heic') || name.endsWith('.heif')) {
    return true;
  }
  try {
    const header = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    return isHeicBytes(header);
  } catch {
    return false;
  }
}

async function tryNativeBlobToJpeg(
  blob: Blob,
  quality: number,
): Promise<Blob | null> {
  if (
    typeof createImageBitmap !== 'function' ||
    typeof document === 'undefined'
  ) {
    return null;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }
    ctx.drawImage(bitmap, 0, 0);
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/jpeg', quality);
    });
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}

/**
 * Converts a HEIC/HEIF `Blob` to a universally renderable JPEG `Blob`.
 * Uses native browser decoding first (Safari on macOS/iOS) and lazily loads
 * `heic-to/csp` only when native decoding is unavailable (Chrome/Firefox/Edge).
 */
export async function convertHeicBlobToJpeg(
  blob: Blob,
  quality = 0.9,
): Promise<Blob> {
  const nativeConverted = await tryNativeBlobToJpeg(blob, quality);
  if (nativeConverted) {
    return nativeConverted;
  }

  const { heicTo } = await import('heic-to/csp');
  return heicTo({
    blob,
    type: 'image/jpeg',
    quality,
  });
}

function replaceHeicExtensionWithJpg(fileName: string): string {
  const trimmed = fileName.trim();
  if (trimmed.length === 0) {
    return 'photo.jpg';
  }
  if (/\.hei[cf]$/i.test(trimmed)) {
    return trimmed.replace(/\.hei[cf]$/i, '.jpg');
  }
  if (/\.[^.]+$/.test(trimmed)) {
    return trimmed.replace(/\.[^.]+$/, '.jpg');
  }
  return `${trimmed}.jpg`;
}

/**
 * Normalizes a selected browser `File` before preview & upload.
 * iPhone HEIC/HEIF photos are converted to standard JPEG so they render cleanly
 * across all browsers and Flutter platforms; all other image formats pass through unchanged.
 */
export async function normalizeImageFileForUpload(file: File): Promise<File> {
  if (!(await isHeicFile(file))) {
    return file;
  }
  const jpegBlob = await convertHeicBlobToJpeg(file, 0.9);
  const nextName = replaceHeicExtensionWithJpg(file.name);
  return new File([jpegBlob], nextName, {
    type: 'image/jpeg',
    lastModified: file.lastModified,
  });
}

/**
 * Client-side fallback for rendering an existing HEIC/HEIF `src` (such as a
 * `data:image/heic` URI or `.heic` URL) when the browser's native `<img>`
 * element fails to decode it. Returns a `blob:` JPEG URL (caller must revoke)
 * or `null` if the source is not HEIC or cannot be fetched/decoded.
 */
export async function tryDecodeHeicSrcToObjectUrl(
  src: string,
  signal?: AbortSignal,
): Promise<string | null> {
  if (
    typeof fetch !== 'function' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return null;
  }

  try {
    const response = await fetch(
      src,
      signal !== undefined ? { signal } : undefined,
    );
    if (!response.ok) {
      return null;
    }
    const blob = await response.blob();
    if (signal?.aborted) {
      return null;
    }

    const mime = blob.type.trim().toLowerCase();
    let isHeic = isLikelyHeicSrc(src) || HEIC_MIME_TYPES.has(mime);
    if (!isHeic) {
      const header = new Uint8Array(await blob.slice(0, 64).arrayBuffer());
      isHeic = isHeicBytes(header);
    }
    if (!isHeic || signal?.aborted) {
      return null;
    }

    const jpegBlob = await convertHeicBlobToJpeg(blob, 0.9);
    if (signal?.aborted) {
      return null;
    }
    return URL.createObjectURL(jpegBlob);
  } catch {
    return null;
  }
}
