import { useMemo, useRef, useState, type ReactElement } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import {
  parseDocument,
  type DocumentEnvelopeV1,
} from '../src/core/index.js';
import { DEditor, DEditorViewer } from '../src/ui/index.js';
import { JsonInspector } from './shared/JsonInspector.js';
import { marksForSubstrings } from './shared/markHelpers.js';
import {
  SAMPLE_LANDSCAPE_SVG_DATA_URI,
  createSimulatedImageConfig,
} from './shared/mockMedia.js';
import {
  Badge,
  Callout,
  CodeBlock,
  EventLogPanel,
  StoryPage,
  StoryTabs,
  SurfaceCard,
  formatEventTime,
  type EventLogEntry,
} from './shared/StoryPrimitives.js';
import { STORY_COLORS } from './shared/storyStyles.js';

type UploadScenario = 'fast' | 'slow-cancel' | 'fail-retry' | 'strict-size';

const SCENARIO_META: Record<
  UploadScenario,
  {
    readonly label: string;
    readonly summary: string;
    readonly delayMs: number;
    readonly shouldFail: boolean;
    readonly maxSizeBytes: number;
  }
> = {
  fast: {
    label: 'Fast Success (450ms)',
    summary: 'Simulates a normal upload with smooth progress updates (20% → 55% → 85% → 100%).',
    delayMs: 450,
    shouldFail: false,
    maxSizeBytes: 15 * 1024 * 1024,
  },
  'slow-cancel': {
    label: 'Slow Upload (4s — Test Cancel)',
    summary: 'Upload takes 4 seconds so you can click Cancel and observe AbortSignal firing in the event log.',
    delayMs: 4000,
    shouldFail: false,
    maxSizeBytes: 15 * 1024 * 1024,
  },
  'fail-retry': {
    label: 'Simulated Error (Test Retry)',
    summary: 'Rejects onUpload with a simulated 500 error so you can inspect the error banner and Retry flow.',
    delayMs: 650,
    shouldFail: true,
    maxSizeBytes: 15 * 1024 * 1024,
  },
  'strict-size': {
    label: 'Strict 150 KB Limit',
    summary: 'Sets maxSizeBytes to 150 KB to demonstrate client-side file size validation before onUpload runs.',
    delayMs: 450,
    shouldFail: false,
    maxSizeBytes: 150 * 1024,
  },
};

const UPLOAD_DOC: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_image_upload_lab',
  blocks: [
    {
      id: 'blk_1',
      type: 'heading',
      level: 2,
      text: 'Upload-Only Image Pipeline',
    },
    {
      id: 'blk_2',
      type: 'text',
      text: 'Pick a simulated backend mode above, then click the empty image placeholder below (or replace the uploaded image via its 6-dot menu) to test local previews, progress, cancel, retry, and file-size validation.',
    },
    {
      id: 'blk_3',
      type: 'image',
      src: '',
      alt: '',
    },
  ],
});

const CAPTION_GUIDE_TEXT =
  'Click this caption to edit it inline — press Cmd/Ctrl+B, I, U, or Shift+X to format.';

const CAPTIONS_DOC: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_image_captions_guide',
  blocks: [
    {
      id: 'blk_1',
      type: 'heading',
      level: 1,
      text: 'Accessible Alt Text & Formatted Captions',
    },
    {
      id: 'blk_2',
      type: 'image',
      src: SAMPLE_LANDSCAPE_SVG_DATA_URI,
      alt: 'Stylized mountain ridge overlooking a twilight horizon',
      caption: CAPTION_GUIDE_TEXT,
      captionMarks: marksForSubstrings(CAPTION_GUIDE_TEXT, [
        ['inline', ['italic']],
        ['Cmd/Ctrl+B, I, U, or Shift+X', ['bold']],
      ]),
    },
  ],
});

const UPLOAD_RECIPE_CODE = `import { DEditor, type DEditorImageConfig } from '@nguyendc/d-editor';

const imageConfig: DEditorImageConfig = {
  accept: 'image/*,.heic,.heif',
  maxSizeBytes: 5 * 1024 * 1024, // 5 MB
  onUpload: async (file, { blockId, signal, onProgress }) => {
    // Note: iPhone HEIC/HEIF files are normalized to JPEG automatically before onUpload runs.
    const form = new FormData();
    form.append('file', file);
    form.append('blockId', blockId);

    onProgress?.(25);
    const response = await fetch('/api/uploads/images', {
      method: 'POST',
      body: form,
      signal, // Aborted automatically if the user clicks Cancel
    });
    if (!response.ok) {
      throw new Error(\`Upload failed (\${response.status})\`);
    }

    onProgress?.(100);
    const data = (await response.json()) as { url: string; alt?: string };
    return {
      src: data.url,
      alt: data.alt ?? file.name.replace(/\\.[^.]+$/, ''),
    };
  },
};

// <DEditor document={doc} onChange={setDoc} image={imageConfig} />`;

function UploadLifecycleSimulatorGuide(): ReactElement {
  const nextLogIdRef = useRef(1);
  const [scenario, setScenario] = useState<UploadScenario>('fast');
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(UPLOAD_DOC);
  const [logs, setLogs] = useState<EventLogEntry[]>([]);

  const pushLog = (kind: string, detail: string, tone: EventLogEntry['tone'] = 'neutral'): void => {
    const id = nextLogIdRef.current++;
    setLogs((prev) => [{ id, time: formatEventTime(), kind, detail, tone }, ...prev].slice(0, 30));
  };

  const activeScenario = SCENARIO_META[scenario];

  const imageConfig = useMemo(
    () =>
      createSimulatedImageConfig({
        delayMs: activeScenario.delayMs,
        shouldFail: activeScenario.shouldFail,
        maxSizeBytes: activeScenario.maxSizeBytes,
        onEvent: (kind, detail) => {
          const tone: EventLogEntry['tone'] = kind.includes('error')
            ? 'danger'
            : kind.includes('abort')
              ? 'warning'
              : kind.includes('done')
                ? 'success'
                : 'accent';
          pushLog(kind, detail, tone);
        },
      }),
    [activeScenario.delayMs, activeScenario.maxSizeBytes, activeScenario.shouldFail],
  );

  return (
    <StoryPage
      eyebrow="Guides · Media & Upload"
      title="Image Upload Lifecycle Simulator"
      description="d-editor is strictly upload-only: images are never hotlinked by default. Supply image.onUpload to integrate S3, GCS, Cloudinary, or your own API with built-in preview, progress, cancel, retry, and HEIC-to-JPEG conversion."
      badges={[
        { label: 'DEditorImageConfig', tone: 'accent' },
        { label: 'AbortSignal Cancel', tone: 'neutral' },
        { label: 'HEIC → JPEG Built-In', tone: 'success' },
      ]}
      actions={
        <button
          type="button"
          className="d-story-btn"
          onClick={() => setDoc(UPLOAD_DOC)}
        >
          Reset Document
        </button>
      }
    >
      <SurfaceCard
        title="1. Choose Simulated Backend Behavior"
        subtitle={activeScenario.summary}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {(Object.keys(SCENARIO_META) as UploadScenario[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={scenario === key}
              className={`d-story-btn ${scenario === key ? 'd-story-btn-primary' : ''}`}
              onClick={() => {
                setScenario(key);
                pushLog('simulator', `Switched mode to "${SCENARIO_META[key].label}"`, 'neutral');
              }}
            >
              {SCENARIO_META[key].label}
            </button>
          ))}
        </div>
      </SurfaceCard>

      <div className="d-story-split">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
          <SurfaceCard
            title="2. Interactive Editor"
            subtitle="Choose any image file from your computer (or paste a screenshot) to watch the upload lifecycle."
            actions={
              <Badge tone="neutral">
                maxSizeBytes: {Math.round(activeScenario.maxSizeBytes / 1024)} KB
              </Badge>
            }
          >
            <DEditor
              document={doc}
              onChange={setDoc}
              image={imageConfig}
            />
          </SurfaceCard>

          <EventLogPanel
            title="Upload Callback Log (onUpload)"
            entries={logs}
            onClear={() => setLogs([])}
            emptyText="Select an image file in the editor above to trace onUpload(file, { blockId, signal, onProgress })."
          />
        </div>

        <SurfaceCard title="Implementation Recipe & JSON">
          <StoryTabs
            ariaLabel="Upload code and JSON"
            tabs={[
              {
                id: 'code',
                label: 'onUpload Recipe',
                content: <CodeBlock label="imageConfig.ts" language="tsx" code={UPLOAD_RECIPE_CODE} />,
              },
              {
                id: 'json',
                label: 'Document JSON',
                content: <JsonInspector document={doc} />,
              },
            ]}
          />
        </SurfaceCard>
      </div>
    </StoryPage>
  );
}

function ImageCaptionsAndAltGuide(): ReactElement {
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(CAPTIONS_DOC);
  const imageConfig = useMemo(() => createSimulatedImageConfig(), []);

  return (
    <StoryPage
      eyebrow="Guides · Media & Upload"
      title="Image Alt Text, Formatted Captions & HEIC Support"
      description="Edit alt text inside the 6-dot top-left floating menu, format captions inline with keyboard shortcuts, and inspect how DEditorViewer renders <figure> and <figcaption>."
      badges={[
        { label: '<figure> / <figcaption>', tone: 'accent' },
        { label: 'captionMarks', tone: 'neutral' },
      ]}
      actions={
        <button
          type="button"
          className="d-story-btn"
          onClick={() => setDoc(CAPTIONS_DOC)}
        >
          Reset Sample
        </button>
      }
    >
      <Callout tone="tip" title="Automatic iPhone HEIC / HEIF Normalization">
        When users select or paste <code className="d-story-code-inline">.heic</code> / <code className="d-story-code-inline">.heif</code> photos, <code className="d-story-code-inline">DEditor</code> automatically detects them via MIME, extension, or ISO BMFF magic bytes and converts them to standard JPEG before invoking <code className="d-story-code-inline">image.onUpload</code>, so every browser and Flutter client renders them seamlessly.
      </Callout>

      <div className="d-story-split-even">
        <SurfaceCard
          title="Edit Mode (DEditor)"
          subtitle="Click the image to reveal its inline rich caption, or click the left 6-dot handle to edit Alt text or replace the image."
        >
          <DEditor document={doc} onChange={setDoc} image={imageConfig} />
        </SurfaceCard>

        <SurfaceCard
          title="Read-Only Mode (DEditorViewer)"
          subtitle="Semantic <figure> + <figcaption> synced live with your edits."
        >
          <div
            style={{
              padding: '16px',
              borderRadius: '10px',
              border: `1px solid ${STORY_COLORS.border}`,
              backgroundColor: STORY_COLORS.pageBg,
            }}
          >
            <DEditorViewer document={doc} />
          </div>
        </SurfaceCard>
      </div>

      <JsonInspector document={doc} title="Image Block Schema Output" />
    </StoryPage>
  );
}

const meta: Meta = {
  title: 'Guides/Image Upload',
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
  },
};

export default meta;

export const UploadLifecycleSimulator: StoryObj = {
  render: () => <UploadLifecycleSimulatorGuide />,
};

export const ImageCaptionsAndAlt: StoryObj = {
  render: () => <ImageCaptionsAndAltGuide />,
};
