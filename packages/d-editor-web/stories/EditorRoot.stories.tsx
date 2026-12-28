import { useRef, useState, type ReactElement } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import emptyDocumentFixture from '../../../spec/fixtures/valid/empty-document.v1.json';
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
  type DEditorImageConfig,
} from '../src/ui/index.js';

function readFileAsDataUrl(file: File): Promise<string> {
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

const SANDBOX_IMAGE_CONFIG: DEditorImageConfig = {
  accept: 'image/*,.heic,.heif',
  maxSizeBytes: 15 * 1024 * 1024,
  onUpload: async (file, { signal, onProgress }) => {
    onProgress?.(25);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, 250);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new Error('Upload canceled'));
        },
        { once: true },
      );
    });
    onProgress?.(70);
    const dataUrl = await readFileAsDataUrl(file);
    if (signal.aborted) {
      throw new Error('Upload canceled');
    }
    onProgress?.(100);
    const defaultAlt = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
    return { src: dataUrl, alt: defaultAlt };
  },
};

type SandboxMode = 'edit' | 'readonly' | 'split';

interface EditorSandboxProps {
  readonly fixtureName: string;
  readonly initialFixture: unknown;
  readonly initialMode?: SandboxMode;
}

function EditorSandbox({
  fixtureName,
  initialFixture,
  initialMode = 'edit',
}: EditorSandboxProps): ReactElement {
  const baselineDoc = parseDocument(initialFixture);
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

  const compactJson = serializeDocument(doc);
  const prettyJson = serializeDocument(doc, { pretty: true });

  let roundTripOk = false;
  let roundTripError: string | null = null;
  try {
    const reparsed = deserializeDocument(compactJson);
    roundTripOk = serializeDocument(reparsed) === compactJson;
  } catch (error: unknown) {
    roundTripError = error instanceof Error ? error.message : String(error);
  }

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
  };

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(360px, 1.2fr) minmax(320px, 0.8fr)',
        minHeight: '100vh',
        fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
        color: '#0f172a',
        backgroundColor: '#f8fafc',
      }}
    >
      <section
        style={{
          padding: '24px',
          borderRight: '1px solid #e2e8f0',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <header
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>
              SPEC FIXTURE: spec/fixtures/valid/{fixtureName}
            </div>
            <h1 style={{ margin: '4px 0 0', fontSize: '20px', fontWeight: 700 }}>
              d-editor Sandbox
            </h1>
          </div>

          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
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
                onClick={() => setMode(value)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: mode === value ? '#0f172a' : '#ffffff',
                  color: mode === value ? '#ffffff' : '#0f172a',
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                {label}
              </button>
            ))}

            <button
              type="button"
              onClick={handleReset}
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                cursor: 'pointer',
                fontSize: '12px',
              }}
            >
              Reset
            </button>
          </div>
        </header>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '12px',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px',
            borderRadius: '8px',
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
          }}
        >
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13px',
              fontWeight: 600,
            }}
          >
            Document ID
            <input
              type="text"
              value={doc.id}
              onChange={(event) => handleDocumentIdChange(event.target.value)}
              style={{
                padding: '4px 8px',
                borderRadius: '4px',
                border: '1px solid #cbd5e1',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: '13px',
              }}
            />
          </label>
          <div style={{ display: 'flex', gap: '14px', fontSize: '12px', color: '#475569' }}>
            <span>
              <strong>schemaVersion:</strong> {doc.schemaVersion}
            </span>
            <span>
              <strong>blocks:</strong> {doc.blocks.length}
            </span>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: mode === 'split' ? '1fr 1fr' : '1fr',
            gap: '16px',
            alignItems: 'start',
          }}
        >
          {mode === 'edit' || mode === 'split' ? (
            <div
              style={{
                padding: '16px',
                borderRadius: '10px',
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#475569' }}>
                    EDIT MODE (DEditor)
                  </div>
                  <div style={{ display: 'inline-flex', gap: '4px' }}>
                    <button
                      type="button"
                      disabled={!historyStatus.canUndo}
                      title="Undo (Cmd/Ctrl+Z)"
                      onClick={() => editorRef.current?.undo()}
                      style={{
                        padding: '2px 8px',
                        borderRadius: '5px',
                        border: '1px solid #cbd5e1',
                        backgroundColor: historyStatus.canUndo ? '#ffffff' : '#f1f5f9',
                        color: historyStatus.canUndo ? '#0f172a' : '#94a3b8',
                        cursor: historyStatus.canUndo ? 'pointer' : 'not-allowed',
                        fontSize: '11px',
                        fontWeight: 600,
                      }}
                    >
                      Undo{historyStatus.undoDepth > 0 ? ` (${historyStatus.undoDepth})` : ''}
                    </button>
                    <button
                      type="button"
                      disabled={!historyStatus.canRedo}
                      title="Redo (Cmd/Ctrl+Shift+Z)"
                      onClick={() => editorRef.current?.redo()}
                      style={{
                        padding: '2px 8px',
                        borderRadius: '5px',
                        border: '1px solid #cbd5e1',
                        backgroundColor: historyStatus.canRedo ? '#ffffff' : '#f1f5f9',
                        color: historyStatus.canRedo ? '#0f172a' : '#94a3b8',
                        cursor: historyStatus.canRedo ? 'pointer' : 'not-allowed',
                        fontSize: '11px',
                        fontWeight: 600,
                      }}
                    >
                      Redo{historyStatus.redoDepth > 0 ? ` (${historyStatus.redoDepth})` : ''}
                    </button>
                  </div>
                </div>
                {clipboardFeedback ? (
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      color: '#0369a1',
                      backgroundColor: '#e0f2fe',
                      padding: '2px 8px',
                      borderRadius: '9999px',
                    }}
                  >
                    {clipboardFeedback}
                  </span>
                ) : null}
              </div>
              <DEditor
                ref={editorRef}
                document={doc}
                onChange={applyDocument}
                image={SANDBOX_IMAGE_CONFIG}
                clipboard={{
                  onPasteFeedback: (message) => setClipboardFeedback(message),
                }}
                history={{
                  onStateChange: setHistoryStatus,
                }}
                className="d-editor-sandbox-root"
              />
            </div>
          ) : null}

          {mode === 'readonly' || mode === 'split' ? (
            <div
              style={{
                padding: '20px',
                borderRadius: '10px',
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#0369a1' }}>
                READ-ONLY MODE (DEditorViewer)
              </div>
              <DEditorViewer
                document={doc}
                emptyMessage="Empty document (0 blocks)."
                className="d-editor-viewer-sandbox-root"
              />
            </div>
          ) : null}
        </div>
      </section>

      <aside
        style={{
          padding: '24px',
          backgroundColor: '#0f172a',
          color: '#e2e8f0',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 600 }}>
            Serialized JSON Inspector
          </h2>
          <span
            style={{
              padding: '3px 8px',
              borderRadius: '9999px',
              fontSize: '12px',
              fontWeight: 600,
              backgroundColor: roundTripOk && !validationError ? '#14532d' : '#7f1d1d',
              color: roundTripOk && !validationError ? '#86efac' : '#fecaca',
            }}
          >
            {validationError
              ? 'Validation Error'
              : roundTripOk
                ? 'Round-trip Parity OK'
                : `Round-trip Failed${roundTripError ? `: ${roundTripError}` : ''}`}
          </span>
        </div>

        {validationError ? (
          <div
            role="alert"
            style={{
              padding: '10px 12px',
              borderRadius: '6px',
              backgroundColor: '#450a0a',
              border: '1px solid #dc2626',
              color: '#fecaca',
              fontSize: '12px',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            }}
          >
            {validationError}
          </div>
        ) : null}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label
            htmlFor="raw-json-editor"
            style={{ fontSize: '12px', fontWeight: 600, color: '#94a3b8' }}
          >
            Editable Document JSON (parsed live via deserializeDocument)
          </label>
          <textarea
            id="raw-json-editor"
            value={rawInput}
            onChange={(event) => handleRawJsonChange(event.target.value)}
            rows={14}
            spellCheck={false}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '12px',
              borderRadius: '8px',
              border: '1px solid #334155',
              backgroundColor: '#020617',
              color: '#f8fafc',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: '12px',
              lineHeight: 1.5,
              resize: 'vertical',
            }}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: '#94a3b8' }}>
            Canonical Output (serializeDocument)
          </div>
          <pre
            style={{
              margin: 0,
              padding: '12px',
              borderRadius: '8px',
              backgroundColor: '#020617',
              border: '1px solid #1e293b',
              overflowX: 'auto',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: '12px',
              color: '#38bdf8',
            }}
          >
            {compactJson}
          </pre>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: '#94a3b8' }}>
            Formatted Round-trip Output
          </div>
          <pre
            style={{
              margin: 0,
              padding: '12px',
              borderRadius: '8px',
              backgroundColor: '#020617',
              border: '1px solid #1e293b',
              overflowX: 'auto',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: '12px',
              color: '#a7f3d0',
            }}
          >
            {prettyJson}
          </pre>
        </div>
      </aside>
    </div>
  );
}

const meta: Meta<typeof EditorSandbox> = {
  title: 'Editor/EditorRoot',
  component: EditorSandbox,
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;

type Story = StoryObj<typeof EditorSandbox>;

export const EmptyDocumentV1: Story = {
  args: {
    fixtureName: 'empty-document.v1.json',
    initialFixture: emptyDocumentFixture,
    initialMode: 'edit',
  },
};

export const TextBlocksEditV1: Story = {
  args: {
    fixtureName: 'text-blocks.v1.json',
    initialFixture: textBlocksFixture,
    initialMode: 'edit',
  },
};

export const TextBlocksReadOnlyV1: Story = {
  args: {
    fixtureName: 'text-blocks.v1.json',
    initialFixture: textBlocksFixture,
    initialMode: 'readonly',
  },
};

export const TextBlocksSplitV1: Story = {
  args: {
    fixtureName: 'text-blocks.v1.json',
    initialFixture: textBlocksFixture,
    initialMode: 'split',
  },
};

export const FormattedTextBlocksEditV1: Story = {
  args: {
    fixtureName: 'formatted-text-blocks.v1.json',
    initialFixture: formattedTextBlocksFixture,
    initialMode: 'edit',
  },
};

export const FormattedTextBlocksReadOnlyV1: Story = {
  args: {
    fixtureName: 'formatted-text-blocks.v1.json',
    initialFixture: formattedTextBlocksFixture,
    initialMode: 'readonly',
  },
};

export const FormattedTextBlocksSplitV1: Story = {
  args: {
    fixtureName: 'formatted-text-blocks.v1.json',
    initialFixture: formattedTextBlocksFixture,
    initialMode: 'split',
  },
};

export const ImageBlocksEditV1: Story = {
  args: {
    fixtureName: 'image-blocks.v1.json',
    initialFixture: imageBlocksFixture,
    initialMode: 'edit',
  },
};

export const ImageBlocksReadOnlyV1: Story = {
  args: {
    fixtureName: 'image-blocks.v1.json',
    initialFixture: imageBlocksFixture,
    initialMode: 'readonly',
  },
};

export const ImageBlocksSplitV1: Story = {
  args: {
    fixtureName: 'image-blocks.v1.json',
    initialFixture: imageBlocksFixture,
    initialMode: 'split',
  },
};
