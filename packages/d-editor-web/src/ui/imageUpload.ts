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
   * Accepted MIME types or extensions for the file chooser. Defaults to `'image/*'`.
   */
  readonly accept?: string;
  /**
   * Optional maximum file size in bytes validated before calling `onUpload`.
   */
  readonly maxSizeBytes?: number;
}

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
  if (
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//')
  ) {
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
