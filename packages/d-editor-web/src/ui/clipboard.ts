import {
  D_EDITOR_CLIPBOARD_MIME,
  DEFAULT_MAX_PASTED_BLOCKS,
  blocksToHtml,
  blocksToPlainText,
  createClipboardFragment,
  extractClipboardFragmentFromHtml,
  parseHtmlToBlocks,
  parsePlainTextToBlocks,
  serializeClipboardFragment,
  tryDeserializeClipboardFragment,
  type ClipboardFragmentV1,
  type EditorBlock,
  type PendingPastedImage,
} from '../core/index.js';
import type { ImageUploadContext, ImageUploadResult } from './imageUpload.js';

export const DEFAULT_MAX_CONCURRENT_IMAGE_UPLOADS = 3 as const;

export type ImageUrlImportHandler = (
  url: string,
  context: ImageUploadContext,
) => Promise<ImageUploadResult>;

export interface DEditorClipboardConfig {
  /**
   * Automatically detect Markdown headings (`#`, `##`, `###`) and paragraphs
   * when pasting plain text. Defaults to `true`.
   * Users can always bypass Markdown parsing with `Cmd/Ctrl+Shift+V`.
   */
  readonly enableMarkdownPaste?: boolean;
  /**
   * Parse rich HTML payloads (`<h1>`–`<h6>`, `<p>`, lists, tables, figures)
   * when pasting from external apps or `DEditorViewer`. Defaults to `true`.
   */
  readonly enableHtmlPaste?: boolean;
  /**
   * Maximum number of blocks created from a single paste operation.
   * Defaults to `100`.
   */
  readonly maxPastedBlocks?: number;
  /**
   * Maximum concurrent image upload/import tasks when pasting multiple images.
   * Defaults to `3`.
   */
  readonly maxConcurrentImageUploads?: number;
  /**
   * Optional host-side URL re-upload hook for remote `http(s)://` images inside
   * pasted HTML. Because `d-editor` is strictly upload-only, remote image URLs
   * in pasted HTML are stripped unless this callback is provided to re-upload
   * them into the host's own storage.
   */
  readonly onImportImageUrl?: ImageUrlImportHandler;
  /**
   * Optional callback invoked with short accessible status messages after
   * copy, cut, duplicate, or paste actions.
   */
  readonly onPasteFeedback?: (message: string) => void;
}

export interface WebClipboardReadOptions {
  readonly plainTextOnly: boolean;
  readonly enableMarkdown: boolean;
  readonly enableHtml: boolean;
  readonly maxBlocks: number;
  readonly allowDataUriImageUpload: boolean;
  readonly allowRemoteImageImport: boolean;
}

export interface WebClipboardReadResult {
  readonly blocks: readonly EditorBlock[];
  readonly imageFiles: readonly File[];
  readonly pendingImages: readonly PendingPastedImage[];
  readonly skippedImageCount: number;
  readonly preserveSingleBlockType: boolean;
  readonly truncated: boolean;
  readonly detectedMarkdown: boolean;
  readonly fromHtml: boolean;
}

interface InMemoryClipboardSnapshot {
  readonly plainText: string;
  readonly fragment: ClipboardFragmentV1;
}

let lastCopiedSnapshot: InMemoryClipboardSnapshot | null = null;

const IMAGE_FILE_EXT_REGEX = /\.(png|jpe?g|gif|webp|avif|bmp|heic|heif)$/i;
const RASTER_DATA_URI_DECODE_REGEX =
  /^data:(image\/(png|jpeg|jpg|gif|webp|avif|bmp|heic|heif))(?:;[^,]*)?;base64,([\s\S]+)$/i;

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

/**
 * Clears the in-memory clipboard fallback snapshot (primarily useful for tests).
 */
export function resetWebClipboardCache(): void {
  lastCopiedSnapshot = null;
}

function isSupportedClipboardImageFile(file: File): boolean {
  const mime = file.type.trim().toLowerCase();
  if (mime === 'image/svg+xml') {
    return false;
  }
  if (mime.startsWith('image/')) {
    return true;
  }
  return IMAGE_FILE_EXT_REGEX.test(file.name.trim());
}

/**
 * Extracts binary image `File` entries (screenshots, copied image files) from
 * a browser `DataTransfer` payload.
 */
export function extractClipboardImageFiles(
  data: DataTransfer | null | undefined,
): File[] {
  if (!data) {
    return [];
  }
  const files: File[] = [];

  if (data.items && data.items.length > 0) {
    for (let i = 0; i < data.items.length; i += 1) {
      const item = data.items[i];
      if (!item || item.kind !== 'file') {
        continue;
      }
      const file = typeof item.getAsFile === 'function' ? item.getAsFile() : null;
      if (file && isSupportedClipboardImageFile(file)) {
        files.push(file);
      }
    }
  }

  if (files.length === 0 && data.files && data.files.length > 0) {
    for (let i = 0; i < data.files.length; i += 1) {
      const file = data.files[i];
      if (file && isSupportedClipboardImageFile(file)) {
        files.push(file);
      }
    }
  }

  return files;
}

function decodeBase64ToBytes(base64: string): Uint8Array | null {
  const compact = base64.replace(/\s+/g, '');
  if (compact.length === 0) {
    return null;
  }
  try {
    if (typeof atob === 'function') {
      const binary = atob(compact);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    }
    const maybeBuffer = (globalThis as { Buffer?: { from: (input: string, enc: string) => Uint8Array } }).Buffer;
    if (maybeBuffer && typeof maybeBuffer.from === 'function') {
      return new Uint8Array(maybeBuffer.from(compact, 'base64'));
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Decodes a raster `data:image/...;base64,...` URI into a browser `File` ready
 * to pass through `image.onUpload`. Returns `null` for invalid or non-raster URIs.
 */
export function decodeDataUriToImageFile(
  dataUri: string,
  fallbackBaseName = 'pasted-image',
): File | null {
  if (typeof File === 'undefined') {
    return null;
  }
  const match = RASTER_DATA_URI_DECODE_REGEX.exec(dataUri.trim());
  if (!match) {
    return null;
  }
  const rawMime = match[1]!.toLowerCase();
  const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const bytes = decodeBase64ToBytes(match[3]!);
  if (!bytes || bytes.length === 0) {
    return null;
  }
  const ext = MIME_TO_EXTENSION[normalizedMime] ?? '.png';
  const cleanBase = fallbackBaseName.trim().length > 0 ? fallbackBaseName.trim() : 'pasted-image';
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy.buffer], `${cleanBase}${ext}`, {
    type: normalizedMime,
  });
}

function legacyCopyText(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }
  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.insetBlockStart = '0';
  field.style.opacity = '0';
  field.style.pointerEvents = 'none';
  document.body.append(field);
  field.select();
  try {
    return typeof document.execCommand === 'function'
      ? document.execCommand('copy')
      : false;
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

/**
 * Writes `d-editor` blocks to the browser clipboard as canonical fragment JSON,
 * semantic HTML (with embedded `data-d-editor-fragment`), and clean plain text.
 */
export async function writeBlocksToWebClipboard(
  blocks: readonly EditorBlock[],
  nativeData?: DataTransfer | null,
): Promise<boolean> {
  if (blocks.length === 0) {
    return false;
  }

  const fragment = createClipboardFragment(blocks);
  const fragmentJson = serializeClipboardFragment(fragment);
  const html = blocksToHtml(fragment.blocks);
  const plainText = blocksToPlainText(fragment.blocks);
  lastCopiedSnapshot = { plainText, fragment };

  if (nativeData) {
    try {
      nativeData.setData(D_EDITOR_CLIPBOARD_MIME, fragmentJson);
    } catch {
      // Some browser environments reject custom MIME types; HTML attribute carries fallback.
    }
    try {
      nativeData.setData('text/html', html);
    } catch {
      // Ignore if HTML MIME write is blocked.
    }
    try {
      nativeData.setData('text/plain', plainText);
    } catch {
      return false;
    }
    return true;
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    if (
      typeof navigator.clipboard.write === 'function' &&
      typeof ClipboardItem !== 'undefined' &&
      typeof Blob !== 'undefined'
    ) {
      try {
        const item = new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plainText], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
        return true;
      } catch {
        // Fall through to writeText / legacy fallback.
      }
    }

    if (typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(plainText);
        return true;
      } catch {
        // Fall through to synchronous execCommand fallback.
      }
    }
  }

  return legacyCopyText(plainText);
}

/**
 * Reads `d-editor` blocks (and/or direct pasted image files) from a browser
 * `DataTransfer` paste payload in priority order:
 * 1. plain-text-only override (`Cmd/Ctrl+Shift+V`)
 * 2. custom MIME fragment (`application/x-d-editor-blocks+json`)
 * 3. embedded HTML fragment (`data-d-editor-fragment`)
 * 4. direct binary image files (screenshots / copied image files)
 * 5. rich HTML (`parseHtmlToBlocks`, with Markdown fallback when HTML is flat)
 * 6. in-memory clipboard fallback
 * 7. plain-text / Markdown parser
 */
export function readBlocksFromWebClipboardData(
  data: DataTransfer | null | undefined,
  options?: Partial<WebClipboardReadOptions>,
): WebClipboardReadResult | null {
  if (!data) {
    return null;
  }

  const plainTextOnly = options?.plainTextOnly ?? false;
  const enableMarkdown = options?.enableMarkdown ?? true;
  const enableHtml = options?.enableHtml ?? true;
  const maxBlocks = Math.max(1, options?.maxBlocks ?? DEFAULT_MAX_PASTED_BLOCKS);
  const allowDataUriImageUpload = options?.allowDataUriImageUpload ?? false;
  const allowRemoteImageImport = options?.allowRemoteImageImport ?? false;

  const safeGetData = (type: string): string => {
    try {
      return data.getData(type) ?? '';
    } catch {
      return '';
    }
  };

  if (plainTextOnly) {
    const rawPlain = safeGetData('text/plain');
    if (rawPlain.length === 0) {
      return null;
    }
    const parsed = parsePlainTextToBlocks(rawPlain, {
      enableMarkdown: false,
      maxBlocks,
    });
    return {
      blocks: parsed.blocks,
      imageFiles: [],
      pendingImages: [],
      skippedImageCount: 0,
      preserveSingleBlockType: false,
      truncated: parsed.truncated,
      detectedMarkdown: false,
      fromHtml: false,
    };
  }

  const customJson = safeGetData(D_EDITOR_CLIPBOARD_MIME);
  if (customJson.length > 0) {
    const fragment = tryDeserializeClipboardFragment(customJson);
    if (fragment) {
      const truncated = fragment.blocks.length > maxBlocks;
      return {
        blocks: truncated ? fragment.blocks.slice(0, maxBlocks) : fragment.blocks,
        imageFiles: [],
        pendingImages: [],
        skippedImageCount: 0,
        preserveSingleBlockType: true,
        truncated,
        detectedMarkdown: false,
        fromHtml: false,
      };
    }
  }

  const html = safeGetData('text/html');
  if (html.length > 0) {
    const fragment = extractClipboardFragmentFromHtml(html);
    if (fragment) {
      const truncated = fragment.blocks.length > maxBlocks;
      return {
        blocks: truncated ? fragment.blocks.slice(0, maxBlocks) : fragment.blocks,
        imageFiles: [],
        pendingImages: [],
        skippedImageCount: 0,
        preserveSingleBlockType: true,
        truncated,
        detectedMarkdown: false,
        fromHtml: true,
      };
    }
  }

  const rawPlain = safeGetData('text/plain');
  const imageFiles = extractClipboardImageFiles(data);
  if (imageFiles.length > 0) {
    // Prefer direct binary image paste when there is no rich multi-block HTML text.
    const htmlHasTextContent =
      enableHtml &&
      html.length > 0 &&
      parseHtmlToBlocks(html, { maxBlocks }).blocks.some(
        (block) => block.type !== 'image',
      );
    if (!htmlHasTextContent) {
      const truncated = imageFiles.length > maxBlocks;
      return {
        blocks: [],
        imageFiles: truncated ? imageFiles.slice(0, maxBlocks) : imageFiles,
        pendingImages: [],
        skippedImageCount: 0,
        preserveSingleBlockType: false,
        truncated,
        detectedMarkdown: false,
        fromHtml: false,
      };
    }
  }

  if (enableHtml && html.length > 0) {
    const htmlParsed = parseHtmlToBlocks(html, {
      maxBlocks,
      allowDataUriImageUpload,
      allowRemoteImageImport,
    });

    if (!htmlParsed.hasStructuredHtml && enableMarkdown && rawPlain.length > 0) {
      const plainParsed = parsePlainTextToBlocks(rawPlain, {
        enableMarkdown: true,
        maxBlocks,
      });
      if (plainParsed.detectedMarkdown) {
        return {
          blocks: plainParsed.blocks,
          imageFiles: [],
          pendingImages: [],
          skippedImageCount: 0,
          preserveSingleBlockType: false,
          truncated: plainParsed.truncated,
          detectedMarkdown: true,
          fromHtml: false,
        };
      }
    }

    if (htmlParsed.blocks.length > 0 || htmlParsed.skippedImageCount > 0) {
      return {
        blocks: htmlParsed.blocks,
        imageFiles: [],
        pendingImages: htmlParsed.pendingImages,
        skippedImageCount: htmlParsed.skippedImageCount,
        preserveSingleBlockType: htmlParsed.fromEditorFragment,
        truncated: htmlParsed.truncated,
        detectedMarkdown: false,
        fromHtml: true,
      };
    }
  }

  if (
    lastCopiedSnapshot !== null &&
    rawPlain === lastCopiedSnapshot.plainText &&
    (rawPlain.length > 0 || lastCopiedSnapshot.fragment.blocks.length > 0)
  ) {
    const fragment = lastCopiedSnapshot.fragment;
    const truncated = fragment.blocks.length > maxBlocks;
    return {
      blocks: truncated ? fragment.blocks.slice(0, maxBlocks) : fragment.blocks,
      imageFiles: [],
      pendingImages: [],
      skippedImageCount: 0,
      preserveSingleBlockType: true,
      truncated,
      detectedMarkdown: false,
      fromHtml: false,
    };
  }

  if (rawPlain.length === 0) {
    return null;
  }

  const parsed = parsePlainTextToBlocks(rawPlain, {
    enableMarkdown,
    maxBlocks,
  });
  return {
    blocks: parsed.blocks,
    imageFiles: [],
    pendingImages: [],
    skippedImageCount: 0,
    preserveSingleBlockType: false,
    truncated: parsed.truncated,
    detectedMarkdown: parsed.detectedMarkdown,
    fromHtml: false,
  };
}
