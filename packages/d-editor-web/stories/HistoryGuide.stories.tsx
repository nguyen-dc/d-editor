import { useRef, useState, type ReactElement } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import {
  parseDocument,
  type DocumentEnvelopeV1,
  type HistoryStatus,
} from '../src/core/index.js';
import { DEditor, type DEditorHandle } from '../src/ui/index.js';
import { JsonInspector } from './shared/JsonInspector.js';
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
import { STORY_COLORS, STORY_FONT_MONO } from './shared/storyStyles.js';

const HISTORY_DOC: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_history_lab',
  blocks: [
    {
      id: 'blk_1',
      type: 'heading',
      level: 1,
      text: 'Undo / Redo & History Coalescing',
    },
    {
      id: 'blk_2',
      type: 'text',
      text: 'Type quickly in this paragraph to see rapid keystrokes coalesce into a single undo entry. Pause longer than coalesceMs (or switch blocks) to start a new history step.',
    },
  ],
});

const REVISION_A: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_revision_shared',
  blocks: [
    {
      id: 'blk_1',
      type: 'heading',
      level: 1,
      text: 'Revision A — Initial Draft',
    },
    {
      id: 'blk_2',
      type: 'text',
      text: 'Edit this draft to build up an undo stack, then click "Load Revision B" or "Switch Document ID" to verify history resets cleanly.',
    },
  ],
});

const REVISION_B: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_revision_shared',
  blocks: [
    {
      id: 'blk_1',
      type: 'heading',
      level: 1,
      text: 'Revision B — Server Update',
    },
    {
      id: 'blk_2',
      type: 'text',
      text: 'Loaded a newer revision for the same document ID. History automatically reset because the incoming document did not match the previous present snapshot.',
    },
  ],
});

const OTHER_DOC_ID: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_completely_different_id',
  blocks: [
    {
      id: 'blk_1',
      type: 'heading',
      level: 1,
      text: 'Different Document (doc_completely_different_id)',
    },
    {
      id: 'blk_2',
      type: 'text',
      text: 'Switching document.id always clears undo and redo stacks immediately.',
    },
  ],
});

const HISTORY_CODE = `import { useRef, useState } from 'react';
import {
  DEditor,
  createEmptyDocument,
  type DEditorHandle,
  type DocumentEnvelopeV1,
  type HistoryStatus,
} from '@nguyendc/d-editor';

export function EditorWithUndoToolbar() {
  const editorRef = useRef<DEditorHandle | null>(null);
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(() =>
    createEmptyDocument('doc_1'),
  );
  const [history, setHistory] = useState<HistoryStatus>({
    canUndo: false,
    canRedo: false,
    undoDepth: 0,
    redoDepth: 0,
  });

  return (
    <div>
      <div>
        <button
          type="button"
          disabled={!history.canUndo}
          onClick={() => editorRef.current?.undo()}
        >
          Undo ({history.undoDepth})
        </button>
        <button
          type="button"
          disabled={!history.canRedo}
          onClick={() => editorRef.current?.redo()}
        >
          Redo ({history.redoDepth})
        </button>
        <button
          type="button"
          onClick={() => editorRef.current?.clearHistory()}
        >
          Clear
        </button>
      </div>

      <DEditor
        ref={editorRef}
        document={doc}
        onChange={setDoc}
        history={{
          enabled: true,
          maxEntries: 100,
          coalesceMs: 750,
          onStateChange: setHistory,
        }}
      />
    </div>
  );
}`;

function CustomHistoryToolbarGuide(): ReactElement {
  const editorRef = useRef<DEditorHandle | null>(null);
  const nextLogIdRef = useRef(1);
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(HISTORY_DOC);
  const [enabled, setEnabled] = useState(true);
  const [maxEntries, setMaxEntries] = useState(50);
  const [coalesceMs, setCoalesceMs] = useState(750);
  const [status, setStatus] = useState<HistoryStatus>({
    canUndo: false,
    canRedo: false,
    undoDepth: 0,
    redoDepth: 0,
  });
  const [logs, setLogs] = useState<EventLogEntry[]>([]);

  const pushLog = (kind: string, detail: string, tone: EventLogEntry['tone'] = 'neutral'): void => {
    const id = nextLogIdRef.current++;
    setLogs((prev) => [{ id, time: formatEventTime(), kind, detail, tone }, ...prev].slice(0, 35));
  };

  return (
    <StoryPage
      eyebrow="Guides · Undo & Redo"
      title="DEditorHandle & History Configuration"
      description="Built-in Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z work out of the box with zero persistent canvas chrome. Wire a ref (DEditorHandle) and history.onStateChange to connect your own toolbar."
      badges={[
        { label: 'DEditorHandle', tone: 'accent' },
        { label: 'DEditorHistoryConfig', tone: 'neutral' },
        { label: 'Caret Restoration', tone: 'success' },
      ]}
      actions={
        <button
          type="button"
          className="d-story-btn"
          onClick={() => setDoc(HISTORY_DOC)}
        >
          Reset Document
        </button>
      }
    >
      {/* Live metrics + config bar */}
      <div className="d-story-card-grid">
        <SurfaceCard padding="14px 16px">
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: STORY_COLORS.textMuted }}>
            UNDO STACK
          </div>
          <div
            style={{
              marginTop: '4px',
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
            }}
          >
            <span style={{ fontSize: '26px', fontWeight: 800, fontFamily: STORY_FONT_MONO }}>
              {status.undoDepth}
            </span>
            <Badge tone={status.canUndo ? 'success' : 'neutral'}>
              canUndo: {String(status.canUndo)}
            </Badge>
          </div>
        </SurfaceCard>

        <SurfaceCard padding="14px 16px">
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: STORY_COLORS.textMuted }}>
            REDO STACK
          </div>
          <div
            style={{
              marginTop: '4px',
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
            }}
          >
            <span style={{ fontSize: '26px', fontWeight: 800, fontFamily: STORY_FONT_MONO }}>
              {status.redoDepth}
            </span>
            <Badge tone={status.canRedo ? 'accent' : 'neutral'}>
              canRedo: {String(status.canRedo)}
            </Badge>
          </div>
        </SurfaceCard>

        <SurfaceCard padding="14px 16px">
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: STORY_COLORS.textMuted }}>
            COALESCE WINDOW
          </div>
          <div style={{ marginTop: '8px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {[0, 300, 750, 2000].map((ms) => (
              <button
                key={ms}
                type="button"
                aria-pressed={coalesceMs === ms}
                className={`d-story-btn ${coalesceMs === ms ? 'd-story-btn-primary' : ''}`}
                style={{ minBlockSize: '26px', padding: '2px 8px', fontSize: '11.5px' }}
                onClick={() => setCoalesceMs(ms)}
              >
                {ms}ms
              </button>
            ))}
          </div>
        </SurfaceCard>

        <SurfaceCard padding="14px 16px">
          <div style={{ fontSize: '11.5px', fontWeight: 700, color: STORY_COLORS.textMuted }}>
            MAX ENTRIES & ENABLED
          </div>
          <div style={{ marginTop: '8px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {[3, 10, 50].map((limit) => (
              <button
                key={limit}
                type="button"
                aria-pressed={maxEntries === limit}
                className={`d-story-btn ${maxEntries === limit ? 'd-story-btn-primary' : ''}`}
                style={{ minBlockSize: '26px', padding: '2px 8px', fontSize: '11.5px' }}
                onClick={() => setMaxEntries(limit)}
              >
                {limit}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={enabled}
              className={`d-story-btn ${enabled ? 'd-story-btn-accent' : ''}`}
              style={{ minBlockSize: '26px', padding: '2px 8px', fontSize: '11.5px' }}
              onClick={() => setEnabled((prev) => !prev)}
            >
              {enabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>
        </SurfaceCard>
      </div>

      <div className="d-story-split">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
          <SurfaceCard
            title="Host Toolbar + DEditor"
            subtitle="Test keyboard shortcuts (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z) or click the imperative ref buttons."
            actions={
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="d-story-btn"
                  disabled={!status.canUndo}
                  onClick={() => {
                    const ok = editorRef.current?.undo() ?? false;
                    pushLog('ref.undo()', `returned ${String(ok)}`, 'accent');
                  }}
                >
                  Undo
                </button>
                <button
                  type="button"
                  className="d-story-btn"
                  disabled={!status.canRedo}
                  onClick={() => {
                    const ok = editorRef.current?.redo() ?? false;
                    pushLog('ref.redo()', `returned ${String(ok)}`, 'accent');
                  }}
                >
                  Redo
                </button>
                <button
                  type="button"
                  className="d-story-btn"
                  onClick={() => {
                    editorRef.current?.clearHistory();
                    pushLog('ref.clearHistory()', 'Stacks cleared', 'warning');
                  }}
                >
                  Clear History
                </button>
                <button
                  type="button"
                  className="d-story-btn"
                  onClick={() => {
                    const snapshot = editorRef.current?.getHistoryState();
                    pushLog('ref.getHistoryState()', JSON.stringify(snapshot), 'neutral');
                  }}
                >
                  Inspect State
                </button>
              </div>
            }
          >
            <DEditor
              ref={editorRef}
              document={doc}
              onChange={setDoc}
              history={{
                enabled,
                maxEntries,
                coalesceMs,
                onStateChange: (next) => {
                  setStatus(next);
                  pushLog(
                    'history.onStateChange',
                    `canUndo=${String(next.canUndo)} (${next.undoDepth}) · canRedo=${String(next.canRedo)} (${next.redoDepth})`,
                    'success',
                  );
                },
              }}
            />
          </SurfaceCard>

          <EventLogPanel entries={logs} onClear={() => setLogs([])} />
        </div>

        <SurfaceCard title="React Integration Code & JSON">
          <StoryTabs
            ariaLabel="History recipe and JSON"
            tabs={[
              {
                id: 'code',
                label: 'Ref + Toolbar Recipe',
                content: <CodeBlock label="EditorWithUndoToolbar.tsx" language="tsx" code={HISTORY_CODE} />,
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

function ExternalDocumentSyncGuide(): ReactElement {
  const editorRef = useRef<DEditorHandle | null>(null);
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(REVISION_A);
  const [status, setStatus] = useState<HistoryStatus>({
    canUndo: false,
    canRedo: false,
    undoDepth: 0,
    redoDepth: 0,
  });

  return (
    <StoryPage
      eyebrow="Guides · Undo & Redo"
      title="External Document Sync & History Reset"
      description="Whenever your app loads a different document.id or replaces the document prop with an external revision from a server, DEditor automatically resets its history stack so stale undo entries never corrupt the new revision."
      badges={[
        { label: `doc.id: ${doc.id}`, tone: 'accent' },
        { label: `undoDepth: ${status.undoDepth}`, tone: status.undoDepth > 0 ? 'success' : 'neutral' },
      ]}
    >
      <Callout tone="info" title="Try It Out">
        1. Type a few edits inside the editor below until <strong>undoDepth</strong> is greater than 0.
        2. Click <strong>Load Revision B</strong> or <strong>Switch Document ID</strong> — notice how <strong>undoDepth</strong> automatically resets to 0!
      </Callout>

      <SurfaceCard
        title="Simulate External Document Updates"
        actions={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="d-story-btn"
              onClick={() => setDoc(REVISION_A)}
            >
              Load Revision A
            </button>
            <button
              type="button"
              className="d-story-btn d-story-btn-accent"
              onClick={() => setDoc(REVISION_B)}
            >
              Load Revision B (Same ID)
            </button>
            <button
              type="button"
              className="d-story-btn d-story-btn-primary"
              onClick={() => setDoc(OTHER_DOC_ID)}
            >
              Switch Document ID
            </button>
            <button
              type="button"
              className="d-story-btn"
              disabled={!status.canUndo}
              onClick={() => editorRef.current?.undo()}
            >
              Undo ({status.undoDepth})
            </button>
          </div>
        }
      >
        <DEditor
          ref={editorRef}
          document={doc}
          onChange={setDoc}
          history={{ onStateChange: setStatus }}
        />
      </SurfaceCard>
    </StoryPage>
  );
}

const meta: Meta = {
  title: 'Guides/Undo & Redo',
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
  },
};

export default meta;

export const CustomHistoryToolbar: StoryObj = {
  render: () => <CustomHistoryToolbarGuide />,
};

export const ExternalDocumentSync: StoryObj = {
  render: () => <ExternalDocumentSyncGuide />,
};
