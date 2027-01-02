import { useId, useMemo, useRef, useState, type ReactElement } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import emptyDocumentFixture from '../../../spec/fixtures/valid/empty-document.v1.json';
import featureBlockFixture from '../../../spec/fixtures/valid/feature-block.v1.json';
import formattedTextBlocksFixture from '../../../spec/fixtures/valid/formatted-text-blocks.v1.json';
import imageBlocksFixture from '../../../spec/fixtures/valid/image-blocks.v1.json';
import textBlocksFixture from '../../../spec/fixtures/valid/text-blocks.v1.json';
import {
  DocumentValidationError,
  deserializeDocument,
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
import { createSimulatedImageConfig } from './shared/mockMedia.js';
import {
  Badge,
  StoryPage,
  SurfaceCard,
} from './shared/StoryPrimitives.js';
import { STORY_COLORS, STORY_FONT_MONO } from './shared/storyStyles.js';

type SandboxMode = 'edit' | 'readonly' | 'split';

interface ContractSandboxProps {
  readonly fixtureName: string;
  readonly initialFixture: unknown;
  readonly initialMode?: SandboxMode;
  readonly summary: string;
}

function ContractSandbox({
  fixtureName,
  initialFixture,
  initialMode = 'split',
  summary,
}: ContractSandboxProps): ReactElement {
  const docIdInputId = useId();
  const baselineDoc = useMemo(() => parseDocument(initialFixture), [initialFixture]);
  const editorRef = useRef<DEditorHandle | null>(null);
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(baselineDoc);
  const [mode, setMode] = useState<SandboxMode>(initialMode);
  const [rawInput, setRawInput] = useState<string>(() =>
    serializeDocument(baselineDoc, { pretty: true }),
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [clipboardFeedback, setClipboardFeedback] = useState<string | null>(null);
  const [historyStatus, setHistoryStatus] = useState<HistoryStatus>({
    canUndo: false,
    canRedo: false,
    undoDepth: 0,
    redoDepth: 0,
  });

  const imageConfig = useMemo(() => createSimulatedImageConfig({ delayMs: 260 }), []);

  const applyDocument = (next: DocumentEnvelopeV1): void => {
    const validated = parseDocument(next);
    setDoc(validated);
    setRawInput(serializeDocument(validated, { pretty: true }));
    setValidationError(null);
  };

  const handleDocumentIdChange = (nextId: string): void => {
    if (nextId.length === 0) {
      setValidationError('"id" must be a non-empty string.');
      return;
    }
    applyDocument({
      ...doc,
      id: nextId,
    });
  };

  const handleRawJsonChange = (nextRaw: string): void => {
    setRawInput(nextRaw);
    try {
      const parsed = deserializeDocument(nextRaw);
      setDoc(parsed);
      setValidationError(null);
    } catch (error: unknown) {
      const message =
        error instanceof DocumentValidationError || error instanceof Error
          ? error.message
          : String(error);
      setValidationError(message);
    }
  };

  const handleReset = (): void => {
    applyDocument(baselineDoc);
    setClipboardFeedback(null);
  };

  return (
    <StoryPage
      eyebrow={`Spec Fixture · spec/fixtures/valid/${fixtureName}`}
      title={fixtureName}
      description={summary}
      badges={[
        { label: `schemaVersion: ${doc.schemaVersion}`, tone: 'accent' },
        { label: `${doc.blocks.length} blocks`, tone: 'neutral' },
      ]}
      actions={
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
          {(
            [
              ['edit', 'Edit Mode'],
              ['readonly', 'Read-Only Viewer'],
              ['split', 'Side-by-Side'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              className={`d-story-btn ${mode === value ? 'd-story-btn-primary' : ''}`}
              onClick={() => setMode(value)}
            >
              {label}
            </button>
          ))}
          <button type="button" className="d-story-btn" onClick={handleReset}>
            Reset Fixture
          </button>
        </div>
      }
    >
      {/* Document metadata bar */}
      <SurfaceCard padding="12px 16px">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <label
              htmlFor={docIdInputId}
              style={{ fontSize: '12.5px', fontWeight: 700, color: STORY_COLORS.textSecondary }}
            >
              Document ID
            </label>
            <input
              id={docIdInputId}
              type="text"
              className="d-story-input"
              value={doc.id}
              onChange={(event) => handleDocumentIdChange(event.target.value)}
              style={{
                minWidth: '240px',
                padding: '5px 10px',
                borderRadius: '6px',
                border: `1px solid ${STORY_COLORS.borderStrong}`,
                fontFamily: STORY_FONT_MONO,
                fontSize: '12.5px',
                color: STORY_COLORS.text,
              }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            {clipboardFeedback ? <Badge tone="accent">{clipboardFeedback}</Badge> : null}
            <span style={{ fontSize: '12px', color: STORY_COLORS.textMuted }}>
              Verified byte-for-byte with Flutter Widgetbook & <code className="d-story-code-inline">verify:parity</code>
            </span>
          </div>
        </div>
      </SurfaceCard>

      <div className="d-story-split">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: mode === 'split' ? 'repeat(auto-fit, minmax(300px, 1fr))' : '1fr',
            gap: '16px',
            alignItems: 'start',
            minWidth: 0,
          }}
        >
          {mode === 'edit' || mode === 'split' ? (
            <SurfaceCard
              title="Edit Mode (DEditor)"
              actions={
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    className="d-story-btn"
                    disabled={!historyStatus.canUndo}
                    title="Undo (Cmd/Ctrl+Z)"
                    onClick={() => editorRef.current?.undo()}
                    style={{ minBlockSize: '28px', padding: '3px 9px', fontSize: '11.5px' }}
                  >
                    Undo{historyStatus.undoDepth > 0 ? ` (${historyStatus.undoDepth})` : ''}
                  </button>
                  <button
                    type="button"
                    className="d-story-btn"
                    disabled={!historyStatus.canRedo}
                    title="Redo (Cmd/Ctrl+Shift+Z)"
                    onClick={() => editorRef.current?.redo()}
                    style={{ minBlockSize: '28px', padding: '3px 9px', fontSize: '11.5px' }}
                  >
                    Redo{historyStatus.redoDepth > 0 ? ` (${historyStatus.redoDepth})` : ''}
                  </button>
                </div>
              }
            >
              <DEditor
                ref={editorRef}
                document={doc}
                onChange={applyDocument}
                image={imageConfig}
                clipboard={{ onPasteFeedback: setClipboardFeedback }}
                history={{ onStateChange: setHistoryStatus }}
                className="d-editor-sandbox-root"
              />
            </SurfaceCard>
          ) : null}

          {mode === 'readonly' || mode === 'split' ? (
            <SurfaceCard title="Read-Only Mode (DEditorViewer)">
              <DEditorViewer
                document={doc}
                emptyMessage="Empty document (0 blocks)."
                className="d-editor-viewer-sandbox-root"
              />
            </SurfaceCard>
          ) : null}
        </div>

        <JsonInspector
          title="Serialized JSON Inspector"
          document={doc}
          rawInput={rawInput}
          validationError={validationError}
          onRawInputChange={handleRawJsonChange}
        />
      </div>
    </StoryPage>
  );
}

const meta: Meta<typeof ContractSandbox> = {
  title: 'Spec Fixtures/Contract Sandbox',
  component: ContractSandbox,
  parameters: {
    layout: 'fullscreen',
  },
  argTypes: {
    fixtureName: {
      control: 'text',
      description: 'Filename under spec/fixtures/valid/',
    },
    initialFixture: {
      control: 'object',
      description: 'Canonical JSON fixture loaded directly from spec/fixtures/valid/',
    },
    initialMode: {
      control: 'inline-radio',
      options: ['edit', 'readonly', 'split'],
      description: 'Initial view mode (Edit Mode, Read-Only Viewer, or Side-by-Side)',
    },
    summary: { table: { disable: true } },
  },
};

export default meta;

type Story = StoryObj<typeof ContractSandbox>;

export const EmptyDocumentV1: Story = {
  args: {
    fixtureName: 'empty-document.v1.json',
    initialFixture: emptyDocumentFixture,
    initialMode: 'split',
    summary:
      'Canonical empty v1 document envelope (0 blocks). Tests empty canvas insertion and DEditorViewer emptyMessage fallback.',
  },
};

export const TextBlocksV1: Story = {
  args: {
    fixtureName: 'text-blocks.v1.json',
    initialFixture: textBlocksFixture,
    initialMode: 'split',
    summary:
      'Full Text Family fixture covering Heading levels 1–3, multi-line Plain text, empty paragraphs, and in-place block conversion.',
  },
};

export const FormattedTextBlocksV1: Story = {
  args: {
    fixtureName: 'formatted-text-blocks.v1.json',
    initialFixture: formattedTextBlocksFixture,
    initialMode: 'split',
    summary:
      'Inline formatting marks fixture verifying bold, italic, underline, strikethrough, overlapping combinations, and UTF-16 emoji offsets.',
  },
};

export const ImageBlocksV1: Story = {
  args: {
    fixtureName: 'image-blocks.v1.json',
    initialFixture: imageBlocksFixture,
    initialMode: 'split',
    summary:
      'Image block fixture covering uploaded media with formatted captionMarks alongside an empty draft image placeholder.',
  },
};

export const FeatureBlockV1: Story = {
  args: {
    fixtureName: 'feature-block.v1.json',
    initialFixture: featureBlockFixture,
    initialMode: 'split',
    summary:
      'Singleton Feature image block fixture (full-bleed by default, secondary-color 6-dot handle, rearrangeable, replaceable, and non-deletable) alongside heading, plain text, and regular image blocks.',
  },
};
