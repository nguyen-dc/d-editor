import { useId, useState, type ReactElement } from 'react';
import {
  DocumentValidationError,
  deserializeDocument,
  serializeDocument,
  type DocumentEnvelopeV1,
} from '../../src/core/index.js';
import { STORY_COLORS, STORY_FONT_MONO } from './storyStyles.js';

export interface JsonInspectorProps {
  readonly document: DocumentEnvelopeV1;
  readonly rawInput?: string;
  readonly validationError?: string | null;
  readonly onRawInputChange?: (nextRaw: string) => void;
  readonly title?: string;
  readonly compactOnly?: boolean;
}

export function JsonInspector({
  document,
  rawInput,
  validationError,
  onRawInputChange,
  title = 'Canonical Document JSON',
  compactOnly = false,
}: JsonInspectorProps): ReactElement {
  const textareaId = useId();
  const [copiedKey, setCopiedKey] = useState<'compact' | 'pretty' | null>(null);
  const [viewMode, setViewMode] = useState<'editable' | 'compact' | 'pretty'>(
    onRawInputChange ? 'editable' : 'pretty',
  );

  const compactJson = serializeDocument(document);
  const prettyJson = serializeDocument(document, { pretty: true });

  let roundTripOk = false;
  let roundTripError: string | null = null;
  try {
    const reparsed = deserializeDocument(compactJson);
    roundTripOk = serializeDocument(reparsed) === compactJson;
  } catch (error: unknown) {
    roundTripError =
      error instanceof DocumentValidationError || error instanceof Error
        ? error.message
        : String(error);
  }

  const handleCopy = (value: string, key: 'compact' | 'pretty'): void => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).then(() => {
        setCopiedKey(key);
        setTimeout(() => setCopiedKey(null), 1600);
      });
    }
  };

  const hasError = Boolean(validationError) || !roundTripOk;

  return (
    <aside
      aria-label={title}
      style={{
        borderRadius: '12px',
        backgroundColor: STORY_COLORS.codeBg,
        border: `1px solid ${STORY_COLORS.codeBorder}`,
        color: STORY_COLORS.codeText,
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: '#f8fafc' }}>
            {title}
          </h2>
          <div
            style={{
              marginTop: '3px',
              fontSize: '11.5px',
              color: STORY_COLORS.codeMuted,
              fontFamily: STORY_FONT_MONO,
            }}
          >
            v{document.schemaVersion} · {document.blocks.length}{' '}
            {document.blocks.length === 1 ? 'block' : 'blocks'} · {compactJson.length} chars
          </div>
        </div>
        <span
          style={{
            padding: '3px 9px',
            borderRadius: '9999px',
            fontSize: '11.5px',
            fontWeight: 700,
            backgroundColor: hasError ? '#7f1d1d' : '#14532d',
            color: hasError ? '#fecaca' : '#86efac',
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
            borderRadius: '8px',
            backgroundColor: '#450a0a',
            border: '1px solid #dc2626',
            color: '#fecaca',
            fontSize: '12px',
            fontFamily: STORY_FONT_MONO,
            wordBreak: 'break-word',
          }}
        >
          {validationError}
        </div>
      ) : null}

      {!compactOnly ? (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {(
              [
                ...(onRawInputChange ? ([['editable', 'Live JSON Editor']] as const) : []),
                ['pretty', 'Pretty Output'],
                ['compact', 'Compact Canonical'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={viewMode === key}
                className="d-story-btn d-story-btn-dark"
                onClick={() => setViewMode(key)}
                style={{
                  minBlockSize: '28px',
                  padding: '4px 10px',
                  fontSize: '11.5px',
                  backgroundColor: viewMode === key ? '#2563eb' : '#1e293b',
                  borderColor: viewMode === key ? '#3b82f6' : '#334155',
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="d-story-btn d-story-btn-dark"
            onClick={() =>
              handleCopy(
                viewMode === 'compact' ? compactJson : prettyJson,
                viewMode === 'compact' ? 'compact' : 'pretty',
              )
            }
            style={{ minBlockSize: '28px', padding: '4px 10px', fontSize: '11.5px' }}
          >
            {copiedKey ? 'Copied!' : 'Copy JSON'}
          </button>
        </div>
      ) : null}

      {viewMode === 'editable' && onRawInputChange ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label
            htmlFor={textareaId}
            style={{ fontSize: '11.5px', fontWeight: 600, color: STORY_COLORS.codeMuted }}
          >
            Edit JSON directly — parsed live with <code>deserializeDocument()</code>
          </label>
          <textarea
            id={textareaId}
            value={rawInput ?? prettyJson}
            onChange={(event) => onRawInputChange(event.target.value)}
            rows={14}
            spellCheck={false}
            style={{
              width: '100%',
              padding: '12px',
              borderRadius: '8px',
              border: '1px solid #334155',
              backgroundColor: STORY_COLORS.codeBgDeep,
              color: '#f8fafc',
              fontFamily: STORY_FONT_MONO,
              fontSize: '12px',
              lineHeight: 1.55,
              resize: 'vertical',
            }}
          />
        </div>
      ) : null}

      {viewMode === 'compact' || compactOnly ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: STORY_COLORS.codeMuted }}>
            Canonical output via <code>serializeDocument(doc)</code>
          </div>
          <pre
            style={{
              margin: 0,
              padding: '12px',
              borderRadius: '8px',
              backgroundColor: STORY_COLORS.codeBgDeep,
              border: `1px solid ${STORY_COLORS.codeBorder}`,
              overflowX: 'auto',
              fontFamily: STORY_FONT_MONO,
              fontSize: '12px',
              lineHeight: 1.5,
              color: '#38bdf8',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
            }}
          >
            {compactJson}
          </pre>
        </div>
      ) : null}

      {viewMode === 'pretty' && !compactOnly ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 600, color: STORY_COLORS.codeMuted }}>
            Formatted output via <code>serializeDocument(doc, &#123; pretty: true &#125;)</code>
          </div>
          <pre
            style={{
              margin: 0,
              padding: '12px',
              borderRadius: '8px',
              backgroundColor: STORY_COLORS.codeBgDeep,
              border: `1px solid ${STORY_COLORS.codeBorder}`,
              overflowX: 'auto',
              maxBlockSize: '420px',
              overflowY: 'auto',
              fontFamily: STORY_FONT_MONO,
              fontSize: '12px',
              lineHeight: 1.55,
              color: '#a7f3d0',
            }}
          >
            {prettyJson}
          </pre>
        </div>
      ) : null}
    </aside>
  );
}
