import { useState, type ReactElement } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import emptyDocumentFixture from '../../../spec/fixtures/valid/empty-document.v1.json';
import placeholderBlocksFixture from '../../../spec/fixtures/valid/placeholder-blocks.v1.json';
import {
  DocumentValidationError,
  deserializeDocument,
  parseDocument,
  serializeDocument,
  type BlockPlaceholder,
  type DocumentEnvelopeV1,
} from '../src/core/index.js';
import { DEditor } from '../src/ui/index.js';

interface EditorSandboxProps {
  readonly fixtureName: string;
  readonly initialFixture: unknown;
}

function EditorSandbox({ fixtureName, initialFixture }: EditorSandboxProps): ReactElement {
  const baselineDoc = parseDocument(initialFixture);
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(baselineDoc);
  const [rawInput, setRawInput] = useState<string>(() =>
    serializeDocument(baselineDoc, { pretty: true }),
  );
  const [validationError, setValidationError] = useState<string | null>(null);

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

  const handleAddPlaceholderBlock = (): void => {
    const nextIndex = doc.blocks.length + 1;
    const nextBlock: BlockPlaceholder = {
      id: `blk_${String(nextIndex).padStart(3, '0')}`,
      type: 'placeholder',
    };
    applyDocument({
      ...doc,
      blocks: [...doc.blocks, nextBlock],
    });
  };

  const handleRemoveLastBlock = (): void => {
    if (doc.blocks.length === 0) {
      return;
    }
    applyDocument({
      ...doc,
      blocks: doc.blocks.slice(0, -1),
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
        gridTemplateColumns: 'minmax(320px, 1fr) minmax(360px, 1fr)',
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
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b' }}>
              SPEC FIXTURE: spec/fixtures/valid/{fixtureName}
            </div>
            <h1 style={{ margin: '4px 0 0', fontSize: '20px', fontWeight: 700 }}>
              DEditor Preview
            </h1>
          </div>
          <button
            type="button"
            onClick={handleReset}
            style={{
              padding: '6px 12px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              cursor: 'pointer',
              fontSize: '13px',
            }}
          >
            Reset Fixture
          </button>
        </header>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            alignItems: 'center',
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
          <button
            type="button"
            onClick={handleAddPlaceholderBlock}
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid #0f172a',
              backgroundColor: '#0f172a',
              color: '#ffffff',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            + Placeholder Block
          </button>
          <button
            type="button"
            onClick={handleRemoveLastBlock}
            disabled={doc.blocks.length === 0}
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              backgroundColor: '#ffffff',
              color: doc.blocks.length === 0 ? '#94a3b8' : '#0f172a',
              cursor: doc.blocks.length === 0 ? 'not-allowed' : 'pointer',
              fontSize: '12px',
            }}
          >
            - Remove Last Block
          </button>
        </div>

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
          <div style={{ display: 'flex', gap: '16px', fontSize: '12px', color: '#475569' }}>
            <span>
              <strong>schemaVersion:</strong> {doc.schemaVersion}
            </span>
            <span>
              <strong>id:</strong> {doc.id}
            </span>
            <span>
              <strong>blocks:</strong> {doc.blocks.length}
            </span>
          </div>

          <DEditor document={doc} className="d-editor-sandbox-root" />

          {doc.blocks.length === 0 ? (
            <div
              style={{
                padding: '20px',
                borderRadius: '8px',
                border: '1px dashed #cbd5e1',
                color: '#64748b',
                fontSize: '13px',
                textAlign: 'center',
              }}
            >
              Empty document envelope (0 blocks)
            </div>
          ) : (
            <ul
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              {doc.blocks.map((block, index) => (
                <li
                  key={`${block.id}-${index}`}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '6px',
                    backgroundColor: '#f1f5f9',
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: '12px',
                  }}
                >
                  <span>{block.id}</span>
                  <span style={{ color: '#475569' }}>{block.type}</span>
                </li>
              ))}
            </ul>
          )}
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
            rows={12}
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
  },
};

export const PlaceholderBlocksV1: Story = {
  args: {
    fixtureName: 'placeholder-blocks.v1.json',
    initialFixture: placeholderBlocksFixture,
  },
};
