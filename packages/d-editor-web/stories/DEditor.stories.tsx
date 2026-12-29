import { useMemo, useRef, useState, type ReactElement } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import {
  createEmptyDocument,
  parseDocument,
  serializeDocument,
  type DocumentEnvelopeV1,
  type HistoryStatus,
} from '../src/core/index.js';
import {
  DEditor,
  DEditorViewer,
  type DEditorHandle,
} from '../src/ui/index.js';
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

const STARTER_INTRO_TEXT =
  'DEditor is a controlled React component. Pass document and onChange, then optionally plug in image upload, clipboard, and history hooks.';

const STARTER_DOC: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_editor_demo',
  blocks: [
    {
      id: 'blk_001',
      type: 'heading',
      level: 1,
      text: 'Product Release Notes',
    },
    {
      id: 'blk_002',
      type: 'text',
      text: STARTER_INTRO_TEXT,
      marks: marksForSubstrings(STARTER_INTRO_TEXT, [
        ['DEditor', ['bold']],
        ['document', ['italic']],
        ['onChange', ['italic']],
      ]),
    },
    {
      id: 'blk_003',
      type: 'heading',
      level: 2,
      text: 'Try Editing This Stack',
    },
    {
      id: 'blk_004',
      type: 'text',
      text: 'Hover between blocks to insert new headings, paragraphs, or images anywhere in the stack.',
    },
  ],
});

const RICH_TOOLBAR_DOC: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_toolbar_demo',
  blocks: [
    {
      id: 'blk_001',
      type: 'heading',
      level: 1,
      text: 'Editorial Draft with Host Toolbar',
    },
    {
      id: 'blk_002',
      type: 'text',
      text: 'Make edits below, then click Undo, Redo, Clear History, or Save in the host toolbar above.',
    },
    {
      id: 'blk_003',
      type: 'image',
      src: SAMPLE_LANDSCAPE_SVG_DATA_URI,
      alt: 'Stylized mountain ridge',
      caption: 'Figure 1 — Uploaded via host image.onUpload callback.',
      captionMarks: [{ start: 0, end: 8, styles: ['bold'] }],
    },
  ],
});

interface DEditorStoryArgs {
  readonly initialDocument: DocumentEnvelopeV1;
  readonly storyTitle: string;
  readonly storyDescription: string;
  readonly showHostToolbar: boolean;
  readonly disabled: boolean;
  readonly enableHistory: boolean;
  readonly historyMaxEntries: number;
  readonly historyCoalesceMs: number;
  readonly enableMarkdownPaste: boolean;
  readonly enableHtmlPaste: boolean;
  readonly maxPastedBlocks: number;
  readonly enableImageUpload: boolean;
  readonly imageMaxSizeMB: number;
  readonly className: string;
}

function buildLiveSnippet(args: DEditorStoryArgs): string {
  const lines: string[] = [
    "import { useRef, useState } from 'react';",
    "import { DEditor, type DEditorHandle, type DocumentEnvelopeV1 } from '@nguyendc/d-editor';",
    '',
    'export function MyEditor({ initialDoc }: { initialDoc: DocumentEnvelopeV1 }) {',
    '  const editorRef = useRef<DEditorHandle | null>(null);',
    '  const [doc, setDoc] = useState(initialDoc);',
    '',
    '  return (',
    '    <DEditor',
    '      ref={editorRef}',
    '      document={doc}',
  ];

  if (!args.disabled) {
    lines.push('      onChange={setDoc}');
  } else {
    lines.push('      // Omit onChange to render disabled inputs (use DEditorViewer for published content)');
  }

  if (args.enableImageUpload) {
    lines.push(
      `      image={{`,
      `        maxSizeBytes: ${args.imageMaxSizeMB} * 1024 * 1024,`,
      `        onUpload: async (file, { signal, onProgress }) => {`,
      `          // Upload file to your backend and return { src, alt? }`,
      `          const form = new FormData();`,
      `          form.append('file', file);`,
      `          const res = await fetch('/api/uploads', { method: 'POST', body: form, signal });`,
      `          onProgress?.(100);`,
      `          return res.json();`,
      `        },`,
      `      }}`,
    );
  }

  lines.push(
    '      clipboard={{',
    `        enableMarkdownPaste: ${String(args.enableMarkdownPaste)},`,
    `        enableHtmlPaste: ${String(args.enableHtmlPaste)},`,
    `        maxPastedBlocks: ${args.maxPastedBlocks},`,
    '        onPasteFeedback: (msg) => console.info(msg),',
    '      }}',
    '      history={{',
    `        enabled: ${String(args.enableHistory)},`,
    `        maxEntries: ${args.historyMaxEntries},`,
    `        coalesceMs: ${args.historyCoalesceMs},`,
    '      }}',
  );

  if (args.className.trim().length > 0) {
    lines.push(`      className="${args.className.trim()}"`);
  }

  lines.push('    />', '  );', '}');
  return lines.join('\n');
}

function DEditorPlayground(args: DEditorStoryArgs): ReactElement {
  const editorRef = useRef<DEditorHandle | null>(null);
  const nextLogIdRef = useRef(1);
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(args.initialDocument);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const [savedPayload, setSavedPayload] = useState<string | null>(null);
  const [historyState, setHistoryState] = useState<HistoryStatus>({
    canUndo: false,
    canRedo: false,
    undoDepth: 0,
    redoDepth: 0,
  });
  const [logs, setLogs] = useState<EventLogEntry[]>([]);

  const pushLog = (kind: string, detail: string, tone: EventLogEntry['tone'] = 'neutral'): void => {
    const id = nextLogIdRef.current++;
    setLogs((prev) => [{ id, time: formatEventTime(), kind, detail, tone }, ...prev].slice(0, 40));
  };

  const imageConfig = useMemo(() => {
    if (!args.enableImageUpload) {
      return undefined;
    }
    return createSimulatedImageConfig({
      maxSizeBytes: Math.max(1, args.imageMaxSizeMB) * 1024 * 1024,
      onEvent: (kind, detail) => pushLog(kind, detail, kind.includes('error') ? 'danger' : 'accent'),
    });
  }, [args.enableImageUpload, args.imageMaxSizeMB]);

  const handleChange = (nextDoc: DocumentEnvelopeV1): void => {
    setDoc(nextDoc);
    setSavedPayload(null);
    pushLog(
      'onChange',
      `id="${nextDoc.id}" blocks=${nextDoc.blocks.length} (${serializeDocument(nextDoc).length} chars)`,
      'success',
    );
  };

  const handleReset = (): void => {
    setDoc(args.initialDocument);
    setSavedPayload(null);
    pushLog('host:reset', `Restored initial document (${args.initialDocument.blocks.length} blocks)`, 'neutral');
  };

  const handleSave = (): void => {
    const payload = serializeDocument(doc);
    setSavedPayload(payload);
    pushLog('host:save', `Serialized ${payload.length} canonical bytes via serializeDocument(doc)`, 'accent');
  };

  const liveCode = buildLiveSnippet(args);

  return (
    <StoryPage
      eyebrow="Components · Interactive Editor"
      title={args.storyTitle}
      description={args.storyDescription}
      badges={[
        { label: "import { DEditor } from '@nguyendc/d-editor'", tone: 'accent' },
        ...(args.disabled ? [{ label: 'onChange omitted (Disabled)', tone: 'warning' as const }] : []),
        ...(args.className ? [{ label: `className="${args.className}"`, tone: 'neutral' as const }] : []),
      ]}
      actions={
        <button type="button" className="d-story-btn" onClick={handleReset}>
          Reset Document
        </button>
      }
    >
      {args.disabled ? (
        <Callout tone="warning" title="When to omit onChange vs. using DEditorViewer">
          Omitting <code className="d-story-code-inline">onChange</code> renders disabled editing inputs (useful inside locked forms). For published articles, previews, or Next.js Server Components, always use the dedicated <code className="d-story-code-inline">DEditorViewer</code> component instead — it outputs semantic HTML with zero input elements.
        </Callout>
      ) : null}

      <div className="d-story-split">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
          <SurfaceCard
            title="Live DEditor Surface"
            subtitle="Adjust Storybook Controls below to toggle history, clipboard, image upload, disabled state, or custom CSS classes."
            actions={
              args.showHostToolbar ? (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="d-story-btn"
                    disabled={!historyState.canUndo}
                    onClick={() => {
                      const changed = editorRef.current?.undo() ?? false;
                      pushLog('ref.undo()', `changed=${String(changed)}`, 'accent');
                    }}
                  >
                    Undo ({historyState.undoDepth})
                  </button>
                  <button
                    type="button"
                    className="d-story-btn"
                    disabled={!historyState.canRedo}
                    onClick={() => {
                      const changed = editorRef.current?.redo() ?? false;
                      pushLog('ref.redo()', `changed=${String(changed)}`, 'accent');
                    }}
                  >
                    Redo ({historyState.redoDepth})
                  </button>
                  <button
                    type="button"
                    className="d-story-btn"
                    disabled={!historyState.canUndo && !historyState.canRedo}
                    onClick={() => {
                      editorRef.current?.clearHistory();
                      pushLog('ref.clearHistory()', 'Cleared undo/redo stacks', 'warning');
                    }}
                  >
                    Clear History
                  </button>
                  <button
                    type="button"
                    className="d-story-btn d-story-btn-primary"
                    onClick={handleSave}
                  >
                    Save JSON
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  {pasteFeedback ? <Badge tone="accent">{pasteFeedback}</Badge> : null}
                  <Badge tone="neutral">{doc.blocks.length} blocks</Badge>
                </div>
              )
            }
          >
            {savedPayload ? (
              <div style={{ marginBottom: '12px' }}>
                <Callout tone="tip" title="Saved Canonical Payload">
                  Ready to POST to your backend ({savedPayload.length} bytes). Open the Canonical JSON tab on the right to inspect or copy it.
                </Callout>
              </div>
            ) : null}

            <DEditor
              ref={editorRef}
              document={doc}
              {...(!args.disabled ? { onChange: handleChange } : {})}
              {...(imageConfig ? { image: imageConfig } : {})}
              clipboard={{
                enableMarkdownPaste: args.enableMarkdownPaste,
                enableHtmlPaste: args.enableHtmlPaste,
                maxPastedBlocks: args.maxPastedBlocks,
                onPasteFeedback: (message) => {
                  setPasteFeedback(message);
                  pushLog('clipboard.onPasteFeedback', message, 'accent');
                },
              }}
              history={{
                enabled: args.enableHistory,
                maxEntries: args.historyMaxEntries,
                coalesceMs: args.historyCoalesceMs,
                onStateChange: (status) => {
                  setHistoryState(status);
                  pushLog(
                    'history.onStateChange',
                    `undo=${status.undoDepth} redo=${status.redoDepth}`,
                    'neutral',
                  );
                },
              }}
              {...(args.className.trim().length > 0 ? { className: args.className.trim() } : {})}
            />
          </SurfaceCard>

          <EventLogPanel entries={logs} onClear={() => setLogs([])} />
        </div>

        <SurfaceCard
          title="Code & State Inspector"
          subtitle="Live JSX matching your Controls, synced DEditorViewer preview, and canonical JSON."
        >
          <StoryTabs
            ariaLabel="Editor inspection tabs"
            tabs={[
              {
                id: 'code',
                label: 'Usage Code',
                content: <CodeBlock label="MyEditor.tsx" language="tsx" code={liveCode} />,
              },
              {
                id: 'viewer',
                label: 'Viewer Preview',
                badge: `${doc.blocks.length}`,
                content: (
                  <div
                    style={{
                      padding: '16px',
                      borderRadius: '10px',
                      border: `1px solid ${STORY_COLORS.border}`,
                      backgroundColor: STORY_COLORS.pageBg,
                    }}
                  >
                    <DEditorViewer
                      document={doc}
                      emptyMessage="Empty document — add a block in the editor."
                    />
                  </div>
                ),
              },
              {
                id: 'json',
                label: 'Canonical JSON',
                content: <JsonInspector document={doc} />,
              },
            ]}
          />
        </SurfaceCard>
      </div>
    </StoryPage>
  );
}

const meta: Meta<typeof DEditorPlayground> = {
  title: 'Components/DEditor',
  component: DEditorPlayground,
  parameters: {
    layout: 'fullscreen',
  },
  argTypes: {
    initialDocument: { table: { disable: true } },
    storyTitle: { table: { disable: true } },
    storyDescription: { table: { disable: true } },
    showHostToolbar: {
      control: 'boolean',
      description: 'Mount a sample host toolbar wired to DEditorHandle ref methods',
    },
    disabled: {
      control: 'boolean',
      description: 'Omit onChange to render disabled inputs',
    },
    enableHistory: {
      control: 'boolean',
      description: 'history.enabled — built-in Undo/Redo shortcuts and stack',
    },
    historyMaxEntries: {
      control: { type: 'number', min: 10, max: 500, step: 10 },
      description: 'history.maxEntries — max undo snapshots retained (default: 100)',
    },
    historyCoalesceMs: {
      control: { type: 'number', min: 0, max: 3000, step: 50 },
      description: 'history.coalesceMs — typing coalesce window in ms (default: 750)',
    },
    enableMarkdownPaste: {
      control: 'boolean',
      description: 'clipboard.enableMarkdownPaste — convert pasted Markdown headings & paragraphs',
    },
    enableHtmlPaste: {
      control: 'boolean',
      description: 'clipboard.enableHtmlPaste — parse pasted rich HTML & inline formatting',
    },
    maxPastedBlocks: {
      control: { type: 'number', min: 5, max: 200, step: 5 },
      description: 'clipboard.maxPastedBlocks — cap blocks created per paste (default: 100)',
    },
    enableImageUpload: {
      control: 'boolean',
      description: 'Provide image.onUpload callback for Image blocks & pasted screenshots',
    },
    imageMaxSizeMB: {
      control: { type: 'number', min: 1, max: 50, step: 1 },
      description: 'image.maxSizeBytes (in MB) validated before invoking onUpload',
    },
    className: {
      control: 'text',
      description: 'Optional CSS class applied to the DEditor root element',
    },
  },
  args: {
    initialDocument: STARTER_DOC,
    storyTitle: 'DEditor — Controlled Interactive Editor',
    storyDescription:
      'Pass a canonical DocumentEnvelopeV1 and an onChange handler. Use Storybook Controls below to configure history, clipboard, image upload, and styling props.',
    showHostToolbar: false,
    disabled: false,
    enableHistory: true,
    historyMaxEntries: 100,
    historyCoalesceMs: 750,
    enableMarkdownPaste: true,
    enableHtmlPaste: true,
    maxPastedBlocks: 100,
    enableImageUpload: true,
    imageMaxSizeMB: 15,
    className: '',
  },
};

export default meta;

type Story = StoryObj<typeof DEditorPlayground>;

export const BasicControlled: Story = {};

export const EmptyCanvas: Story = {
  args: {
    initialDocument: createEmptyDocument('doc_empty_canvas'),
    storyTitle: 'DEditor — Empty Document State',
    storyDescription:
      'Starting from createEmptyDocument("doc_empty_canvas") displays the inline empty-canvas prompt to insert the first component or paste content.',
  },
};

export const WithHostToolbar: Story = {
  args: {
    initialDocument: RICH_TOOLBAR_DOC,
    storyTitle: 'DEditor — Host Toolbar & Imperative Handle',
    storyDescription:
      'DEditor keeps its canvas content-only. Attach a React ref (DEditorHandle) and history.onStateChange to build your own Undo, Redo, Clear History, and Save toolbar.',
    showHostToolbar: true,
  },
};

export const DisabledWithoutOnChange: Story = {
  args: {
    initialDocument: STARTER_DOC,
    storyTitle: 'DEditor — Disabled Mode (No onChange)',
    storyDescription:
      'When onChange is omitted, DEditor renders non-editable disabled controls. For published read-only views, prefer DEditorViewer.',
    disabled: true,
  },
};

export const CustomStyling: Story = {
  args: {
    initialDocument: STARTER_DOC,
    storyTitle: 'DEditor — Custom Container Styling (className)',
    storyDescription:
      'Apply your own design system surface, padding, and borders by passing className to DEditor — no CSS reset or global stylesheet import is required.',
    className: 'd-editorial-editor',
  },
};
