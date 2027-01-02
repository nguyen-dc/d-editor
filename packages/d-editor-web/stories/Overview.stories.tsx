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
  SAMPLE_SUNSET_BANNER_SVG_DATA_URI,
  createSimulatedImageConfig,
} from './shared/mockMedia.js';
import {
  Badge,
  Callout,
  CodeBlock,
  StoryPage,
  StoryTabs,
  SurfaceCard,
} from './shared/StoryPrimitives.js';
import { STORY_COLORS, STORY_FONT_MONO } from './shared/storyStyles.js';

const WELCOME_FEATURE_CAPTION_TEXT =
  'Feature cover — full-bleed by default with a secondary-color 6-dot handle (rearrangeable & replaceable, never deletable).';
const WELCOME_INTRO_TEXT =
  'Click anywhere to edit, highlight text to format Bold, Italic, Underline, or Strikethrough, or hover the left edge for the 6-dot drag & block menu.';
const WELCOME_CAPTION_TEXT =
  'Click this image to edit its formatted caption or replace it via the 6-dot menu.';

const WELCOME_DOC: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_quickstart_001',
  blocks: [
    {
      id: 'blk_0',
      type: 'feature',
      src: SAMPLE_SUNSET_BANNER_SVG_DATA_URI,
      alt: 'Full-bleed twilight mountain panorama cover',
      caption: WELCOME_FEATURE_CAPTION_TEXT,
      captionMarks: marksForSubstrings(WELCOME_FEATURE_CAPTION_TEXT, [
        ['Feature cover', ['bold']],
        ['full-bleed', ['italic']],
      ]),
    },
    {
      id: 'blk_1',
      type: 'heading',
      level: 1,
      text: 'Welcome to @nguyendc/d-editor',
    },
    {
      id: 'blk_2',
      type: 'text',
      text: WELCOME_INTRO_TEXT,
      marks: marksForSubstrings(WELCOME_INTRO_TEXT, [
        ['Bold', ['bold']],
        ['Italic', ['italic']],
        ['Underline', ['underline']],
        ['Strikethrough', ['strikethrough']],
      ]),
    },
    {
      id: 'blk_3',
      type: 'heading',
      level: 2,
      text: 'Contract-First, Cross-Platform JSON',
    },
    {
      id: 'blk_4',
      type: 'text',
      text: 'Every edit produces canonical v1 JSON that validates identically in Node.js, React, Next.js, and Flutter.',
    },
    {
      id: 'blk_5',
      type: 'image',
      src: SAMPLE_LANDSCAPE_SVG_DATA_URI,
      alt: 'Stylized mountain ridge under a deep blue sky',
      caption: WELCOME_CAPTION_TEXT,
      captionMarks: marksForSubstrings(WELCOME_CAPTION_TEXT, [
        ['formatted caption', ['bold']],
      ]),
    },
  ],
});

const REACT_QUICKSTART_CODE = `import { useState } from 'react';
import {
  DEditor,
  createEmptyDocument,
  serializeDocument,
  type DocumentEnvelopeV1,
} from '@nguyendc/d-editor';

export function PostEditor() {
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(() =>
    createEmptyDocument('doc_post_1'),
  );

  async function handleSave() {
    await fetch('/api/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: serializeDocument(doc),
    });
  }

  return (
    <div>
      <DEditor document={doc} onChange={setDoc} autoCreateFirstBlock />
      <button type="button" onClick={handleSave}>Save</button>
    </div>
  );
}`;

const NEXTJS_APP_ROUTER_CODE = `// 1. Interactive Editor — Client Component ('use client')
'use client';
import { useState } from 'react';
import { DEditor, type DocumentEnvelopeV1 } from '@nguyendc/d-editor/ui';

export function ClientEditor({ initialDoc }: { initialDoc: DocumentEnvelopeV1 }) {
  const [doc, setDoc] = useState(initialDoc);
  return <DEditor document={doc} onChange={setDoc} />;
}

// 2. Published Read-Only View — Server Component (zero client JS needed)
import { deserializeDocument } from '@nguyendc/d-editor/core';
import { DEditorViewer } from '@nguyendc/d-editor/ui';

export default async function PostPage({ rawJson }: { rawJson: string }) {
  const doc = deserializeDocument(rawJson);
  return <DEditorViewer document={doc} emptyMessage="Nothing published yet." />;
}`;

const BACKEND_VALIDATION_CODE = `// Pure TypeScript core — zero React / DOM imports (Node, Edge, Route Handlers)
import {
  DocumentValidationError,
  parseDocument,
  serializeDocument,
} from '@nguyendc/d-editor/core';

export async function POST(req: Request) {
  try {
    const doc = parseDocument(await req.json());
    const canonicalJson = serializeDocument(doc); // byte-for-byte Flutter parity
    return Response.json({ ok: true, id: doc.id, payload: canonicalJson });
  } catch (err) {
    if (err instanceof DocumentValidationError) {
      return Response.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}`;

function OverviewWorkbench(): ReactElement {
  const editorRef = useRef<DEditorHandle | null>(null);
  const [enableFeature, setEnableFeature] = useState<boolean>(true);
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(WELCOME_DOC);
  const [rawJson, setRawJson] = useState<string>(() =>
    serializeDocument(WELCOME_DOC, { pretty: true }),
  );
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryStatus>({
    canUndo: false,
    canRedo: false,
    undoDepth: 0,
    redoDepth: 0,
  });

  const imageConfig = useMemo(() => createSimulatedImageConfig(), []);

  const syncDoc = (next: DocumentEnvelopeV1): void => {
    setDoc(next);
    setRawJson(serializeDocument(next, { pretty: true }));
    setJsonError(null);
  };

  const handleRawJsonChange = (nextRaw: string): void => {
    setRawJson(nextRaw);
    try {
      const parsed = parseDocument(JSON.parse(nextRaw) as unknown);
      setDoc(parsed);
      setJsonError(null);
    } catch (error: unknown) {
      setJsonError(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <StoryPage
      eyebrow="Start Here · Developer Documentation"
      title="@nguyendc/d-editor"
      description="An SSR-safe, contract-first block editor for React and Next.js with a pure TypeScript core and byte-for-byte canonical JSON parity with Flutter."
      badges={[
        { label: 'Schema v1', tone: 'accent' },
        { label: 'SSR & RSC Safe', tone: 'success' },
        { label: 'No CSS Import Needed', tone: 'neutral' },
        { label: 'React >= 18', tone: 'neutral' },
      ]}
      actions={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="d-story-btn"
            onClick={() => syncDoc(createEmptyDocument('doc_blank_001'))}
          >
            Start Blank
          </button>
          <button
            type="button"
            className="d-story-btn d-story-btn-primary"
            onClick={() => syncDoc(WELCOME_DOC)}
          >
            Reset Sample
          </button>
        </div>
      }
    >
      {/* Install & Architecture strip */}
      <div className="d-story-split">
        <SurfaceCard
          title="1. Install & Entrypoints"
          subtitle="Pick the subpath that matches your runtime — no separate CSS import is required."
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <CodeBlock
              label="Terminal"
              language="bash"
              code="pnpm add @nguyendc/d-editor"
            />
            <div style={{ overflowX: 'auto' }}>
              <table className="d-story-table">
                <thead>
                  <tr>
                    <th scope="col">Import Path</th>
                    <th scope="col">Exports</th>
                    <th scope="col">Runtime</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <code className="d-story-code-inline">@nguyendc/d-editor</code>
                    </td>
                    <td>Full core + React UI components</td>
                    <td>React / Next.js Client</td>
                  </tr>
                  <tr>
                    <td>
                      <code className="d-story-code-inline">@nguyendc/d-editor/core</code>
                    </td>
                    <td>Document types, mutations, validation, serialization, clipboard & history</td>
                    <td>Node.js, Edge, RSC, Browser (zero React/DOM)</td>
                  </tr>
                  <tr>
                    <td>
                      <code className="d-story-code-inline">@nguyendc/d-editor/ui</code>
                    </td>
                    <td>
                      <code className="d-story-code-inline">DEditor</code>,{' '}
                      <code className="d-story-code-inline">DEditorViewer</code>, hooks & upload helpers
                    </td>
                    <td>React / Next.js (Viewer is RSC-safe)</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </SurfaceCard>

        <SurfaceCard
          title="2. Copy-Paste Integration Recipes"
          subtitle="Switch tabs for Client Editor, Next.js Server Component viewer, or API validation."
        >
          <StoryTabs
            ariaLabel="Integration recipes"
            tabs={[
              {
                id: 'react',
                label: 'React Editor',
                content: <CodeBlock label="PostEditor.tsx" language="tsx" code={REACT_QUICKSTART_CODE} maxHeight="285px" />,
              },
              {
                id: 'nextjs',
                label: 'Next.js App Router',
                content: <CodeBlock label="app/posts/page.tsx" language="tsx" code={NEXTJS_APP_ROUTER_CODE} maxHeight="285px" />,
              },
              {
                id: 'core',
                label: 'API Validation',
                content: <CodeBlock label="app/api/posts/route.ts" language="ts" code={BACKEND_VALIDATION_CODE} maxHeight="285px" />,
              },
            ]}
          />
        </SurfaceCard>
      </div>

      {/* Interactive Live Playground */}
      <div className="d-story-split">
        <SurfaceCard
          title="3. Live Interactive Workbench (DEditor)"
          subtitle="Try hovering or focusing a block for the left 6-dot handle and + button, selecting text to format, or pasting Markdown."
          padding="0"
          actions={
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              {pasteFeedback ? <Badge tone="accent">{pasteFeedback}</Badge> : null}
              <button
                type="button"
                className={`d-story-btn${enableFeature ? ' d-story-btn-primary' : ''}`}
                onClick={() => setEnableFeature((current) => !current)}
              >
                Feature: {enableFeature ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                className="d-story-btn"
                disabled={!history.canUndo}
                onClick={() => editorRef.current?.undo()}
              >
                Undo{history.undoDepth > 0 ? ` (${history.undoDepth})` : ''}
              </button>
              <button
                type="button"
                className="d-story-btn"
                disabled={!history.canRedo}
                onClick={() => editorRef.current?.redo()}
              >
                Redo{history.redoDepth > 0 ? ` (${history.redoDepth})` : ''}
              </button>
            </div>
          }
        >
          <DEditor
            ref={editorRef}
            document={doc}
            enableFeature={enableFeature}
            onChange={syncDoc}
            image={imageConfig}
            clipboard={{ onPasteFeedback: setPasteFeedback }}
            history={{ onStateChange: setHistory }}
          />
        </SurfaceCard>

        <SurfaceCard
          title="Live Output: Viewer & Canonical JSON"
          subtitle="Every change above updates the read-only viewer and canonical wire JSON simultaneously."
        >
          <StoryTabs
            ariaLabel="Live output views"
            tabs={[
              {
                id: 'viewer',
                label: 'Read-Only Viewer',
                badge: `${doc.blocks.length} blocks`,
                content: (
                  <div
                    style={{
                      borderRadius: '10px',
                      border: `1px solid ${STORY_COLORS.border}`,
                      backgroundColor: STORY_COLORS.pageBg,
                    }}
                  >
                    <DEditorViewer
                      document={doc}
                      emptyMessage="Document has 0 blocks."
                    />
                  </div>
                ),
              },
              {
                id: 'json',
                label: 'Canonical JSON',
                badge: `v${doc.schemaVersion}`,
                content: (
                  <JsonInspector
                    document={doc}
                    rawInput={rawJson}
                    validationError={jsonError}
                    onRawInputChange={handleRawJsonChange}
                  />
                ),
              },
            ]}
          />
        </SurfaceCard>
      </div>

      {/* Shortcuts & Learning Path */}
      <div className="d-story-split">
        <SurfaceCard
          title="Built-in Keyboard Shortcuts & Interactions"
          subtitle="Zero extra wiring required — works automatically inside DEditor."
        >
          <div style={{ overflowX: 'auto' }}>
            <table className="d-story-table">
              <thead>
                <tr>
                  <th scope="col">Action</th>
                  <th scope="col">Shortcut / Control</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Insert component via slash combobox</td>
                  <td>
                    Type <kbd className="d-story-kbd">/</kbd> in any empty Plain text or Heading block, filter, then{' '}
                    <kbd className="d-story-kbd">↑</kbd>/<kbd className="d-story-kbd">↓</kbd> +{' '}
                    <kbd className="d-story-kbd">Enter</kbd> or <kbd className="d-story-kbd">Tab</kbd>
                  </td>
                </tr>
                <tr>
                  <td>Insert Plain text at top or below any block</td>
                  <td>
                    Click <strong>+ Insert at top</strong> or the left-gutter{' '}
                    <strong>+</strong> button under any block’s 6-dot handle
                  </td>
                </tr>
                <tr>
                  <td>Open block menu / Drag to reorder</td>
                  <td>Click or drag the left <strong>6-dot handle</strong></td>
                </tr>
                <tr>
                  <td>Bold / Italic / Underline / Strikethrough</td>
                  <td>
                    <kbd className="d-story-kbd">Cmd/Ctrl+B</kbd>{' '}
                    <kbd className="d-story-kbd">I</kbd>{' '}
                    <kbd className="d-story-kbd">U</kbd>{' '}
                    <kbd className="d-story-kbd">Shift+X</kbd>
                  </td>
                </tr>
                <tr>
                  <td>Undo / Redo</td>
                  <td>
                    <kbd className="d-story-kbd">Cmd/Ctrl+Z</kbd> /{' '}
                    <kbd className="d-story-kbd">Cmd/Ctrl+Shift+Z</kbd> (or{' '}
                    <kbd className="d-story-kbd">Ctrl+Y</kbd>)
                  </td>
                </tr>
                <tr>
                  <td>Copy / Cut / Duplicate active block</td>
                  <td>
                    <kbd className="d-story-kbd">Cmd/Ctrl+C</kbd>{' '}
                    <kbd className="d-story-kbd">X</kbd>{' '}
                    <kbd className="d-story-kbd">D</kbd> or <code className="d-story-code-inline">⋯</code> menu
                  </td>
                </tr>
                <tr>
                  <td>Plain-text paste (bypass Markdown/HTML)</td>
                  <td>
                    <kbd className="d-story-kbd">Cmd/Ctrl+Shift+V</kbd>
                  </td>
                </tr>
                <tr>
                  <td>Dismiss floating menu</td>
                  <td>
                    <kbd className="d-story-kbd">Esc</kbd> or click outside
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </SurfaceCard>

        <SurfaceCard
          title="Explore This Storybook"
          subtitle="Use the sidebar to jump straight to any component or deep-dive recipe."
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13.5px' }}>
            <Callout tone="info" title="Components (DEditor & DEditorViewer)">
              Interactive prop playgrounds wired to Storybook Controls, live JSX code generation, and SSR zero-control verification.
            </Callout>
            <Callout tone="tip" title="Guides (Feature Deep-Dives)">
              Hands-on labs for Rich Text marks, Image Upload lifecycles (progress, cancel, retry, size caps), the singleton <strong>Feature Block</strong> review workbench, Undo/Redo <code style={{ fontFamily: STORY_FONT_MONO }}>DEditorHandle</code>, Markdown/HTML paste, and pure <code style={{ fontFamily: STORY_FONT_MONO }}>/core</code> API mutations & validation.
            </Callout>
            <Callout tone="warning" title="Spec Fixtures (Contract Parity)">
              Every official <code style={{ fontFamily: STORY_FONT_MONO }}>spec/fixtures/valid/*.json</code> fixture rendered side-by-side with live round-trip parity verification.
            </Callout>
            <Callout tone="info" title="Flutter (Widgetbook Playground)">
              Try the live compiled Dart/Flutter <code style={{ fontFamily: STORY_FONT_MONO }}>DEditorView</code> &amp; <code style={{ fontFamily: STORY_FONT_MONO }}>DEditorViewer</code> sandbox directly in your browser under <strong>Flutter → Widgetbook Playground</strong>.
            </Callout>
          </div>
        </SurfaceCard>
      </div>
    </StoryPage>
  );
}

const meta: Meta<typeof OverviewWorkbench> = {
  title: 'Start Here/Overview & Quick Start',
  component: OverviewWorkbench,
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
  },
};

export default meta;

type Story = StoryObj<typeof OverviewWorkbench>;

export const Welcome: Story = {};
