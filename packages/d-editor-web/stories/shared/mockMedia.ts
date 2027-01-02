import type { DEditorImageConfig } from '../../src/ui/index.js';

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function waitWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Upload canceled'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', handleAbort);
      resolve();
    }, ms);
    const handleAbort = (): void => {
      clearTimeout(timer);
      reject(new Error('Upload canceled'));
    };
    signal.addEventListener('abort', handleAbort, { once: true });
  });
}

export interface SimulatedImageConfigOptions {
  readonly delayMs?: number;
  readonly shouldFail?: boolean;
  readonly failMessage?: string;
  readonly maxSizeBytes?: number;
  readonly accept?: string;
  readonly onEvent?: (kind: string, detail: string) => void;
}

export function createSimulatedImageConfig(
  options?: SimulatedImageConfigOptions,
): DEditorImageConfig {
  const delayMs = options?.delayMs ?? 320;
  const shouldFail = options?.shouldFail ?? false;
  const failMessage =
    options?.failMessage ?? 'Simulated 500 server error while uploading image.';
  const maxSizeBytes = options?.maxSizeBytes ?? 15 * 1024 * 1024;
  const accept = options?.accept ?? 'image/*,.heic,.heif';

  return {
    accept,
    maxSizeBytes,
    onUpload: async (file, { blockId, signal, onProgress }) => {
      const sizeKb = Math.max(1, Math.round(file.size / 1024));
      options?.onEvent?.(
        'onUpload:start',
        `block=${blockId} file="${file.name}" (${sizeKb} KB, ${file.type || 'unknown'})`,
      );

      const stepDelay = Math.max(40, Math.round(delayMs / 3));
      onProgress?.(20);
      await waitWithAbort(stepDelay, signal);

      onProgress?.(55);
      await waitWithAbort(stepDelay, signal);

      if (shouldFail) {
        options?.onEvent?.('onUpload:error', `block=${blockId} ${failMessage}`);
        throw new Error(failMessage);
      }

      onProgress?.(85);
      const dataUrl = await readFileAsDataUrl(file);
      await waitWithAbort(stepDelay, signal);

      if (signal.aborted) {
        options?.onEvent?.('onUpload:abort', `block=${blockId} canceled`);
        throw new Error('Upload canceled');
      }

      onProgress?.(100);
      const defaultAlt = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      options?.onEvent?.(
        'onUpload:done',
        `block=${blockId} alt="${defaultAlt}" (${dataUrl.length} chars data URI)`,
      );
      return { src: dataUrl, alt: defaultAlt };
    },
  };
}

export const SAMPLE_LANDSCAPE_SVG_DATA_URI =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 420" width="900" height="420">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="55%" stop-color="#1d4ed8"/>
          <stop offset="100%" stop-color="#38bdf8"/>
        </linearGradient>
      </defs>
      <rect width="900" height="420" fill="url(#sky)"/>
      <circle cx="720" cy="110" r="46" fill="#fde68a" opacity="0.92"/>
      <path d="M0 320 L180 185 L340 285 L520 155 L710 275 L900 205 L900 420 L0 420 Z" fill="#1e293b"/>
      <path d="M0 355 L230 245 L420 330 L640 220 L900 325 L900 420 L0 420 Z" fill="#0f172a" opacity="0.9"/>
      <text x="48" y="382" fill="#e2e8f0" font-family="system-ui, sans-serif" font-size="22" font-weight="600">d-editor · Uploaded Media Preview</text>
    </svg>`,
  );

export const SAMPLE_SUNSET_BANNER_SVG_DATA_URI =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 440" width="1200" height="440">
      <defs>
        <linearGradient id="sunset" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#312e81"/>
          <stop offset="48%" stop-color="#7c3aed"/>
          <stop offset="82%" stop-color="#ec4899"/>
          <stop offset="100%" stop-color="#f59e0b"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="440" fill="url(#sunset)"/>
      <circle cx="910" cy="145" r="68" fill="#fef3c7" opacity="0.9"/>
      <path d="M0 325 L210 215 L430 300 L690 175 L950 285 L1200 220 L1200 440 L0 440 Z" fill="#1e1b4b" opacity="0.72"/>
      <path d="M0 365 L280 275 L560 350 L860 245 L1200 335 L1200 440 L0 440 Z" fill="#0f172a" opacity="0.92"/>
      <text x="56" y="398" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="24" font-weight="600">d-editor · Full-Bleed Feature Cover</text>
    </svg>`,
  );

// Valid 1x1 blue PNG data URI for testing data-URI HTML paste decoding
export const SAMPLE_TINY_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAADklEQVQI12Ng+M+ACgAAAGwA/15f9J4AAAAASUVORK5CYII=';
