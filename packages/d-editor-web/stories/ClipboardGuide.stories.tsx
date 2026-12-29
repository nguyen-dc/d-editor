import { useMemo, useRef, useState, type ReactElement } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import {
  createEmptyDocument,
  type DocumentEnvelopeV1,
} from '../src/core/index.js';
import { DEditor } from '../src/ui/index.js';
import { JsonInspector } from './shared/JsonInspector.js';
import {
  SAMPLE_LANDSCAPE_SVG_DATA_URI,
  SAMPLE_TINY_PNG_DATA_URI,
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

const SAMPLE_MARKDOWN = `# Release 2.0 Highlights

A pasted Markdown document automatically converts ATX headings (# to ###) and paragraphs into canonical v1 blocks.

## What Changed

Press Cmd/Ctrl+Shift+V instead if you want to force plain-text-only paste without Markdown parsing.

### Next Steps

Try copying blocks inside the editor with the ⋯ menu or Cmd/Ctrl+C/X/D.`;

const SAMPLE_RICH_HTML = `<h1>Imported Rich HTML</h1>
<p>Supports <strong>bold</strong>, <em>italic</em>, <u>underline</u>, and <s>strikethrough</s> inline marks.</p>
<h2>Sanitized Automatically</h2>
<p>Scripts, styles, hidden nodes, and 1x1 tracking pixels are stripped cleanly.</p>
<ul><li>List items convert cleanly into paragraphs</li><li>Tables and blockquotes are preserved safely</li></ul>`;

const SAMPLE_HTML_WITH_REMOTE_IMG = `<h2>Remote Image Policy Demo</h2>
<p>By default, remote image URLs in pasted HTML are stripped unless clipboard.onImportImageUrl is configured.</p>
<figure><img src="https://example.com/imported-photo.jpg" alt="Remote landscape photo" /><figcaption>Re-uploaded through onImportImageUrl when enabled.</figcaption></figure>`;

const SAMPLE_HTML_WITH_DATA_URI = `<h2>Embedded Base64 Image Demo</h2>
<p>Raster data:image/png URIs inside pasted HTML are decoded into a File and routed through image.onUpload.</p>
<img src="${SAMPLE_TINY_PNG_DATA_URI}" alt="Decoded PNG swatch" />`;

const CLIPBOARD_CODE = `import { DEditor, type DEditorClipboardConfig } from '@nguyendc/d-editor';

const clipboardConfig: DEditorClipboardConfig = {
  enableMarkdownPaste: true,
  enableHtmlPaste: true,
  maxPastedBlocks: 100,
  maxConcurrentImageUploads: 3,
  // Optional: re-upload remote http(s):// images found in pasted HTML into your own storage
  onImportImageUrl: async (remoteUrl, { signal }) => {
    const res = await fetch('/api/uploads/import-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: remoteUrl }),
      signal,
    });
    if (!res.ok) throw new Error('Image import failed');
    const data = (await res.json()) as { url: string };
    return { src: data.url };
  },
  onPasteFeedback: (message) => {
    // Show a toast or announce via an aria-live region
    console.info('[d-editor clipboard]', message);
  },
};

// <DEditor document={doc} onChange={setDoc} image={imageConfig} clipboard={clipboardConfig} />`;

async function copySampleToClipboard(plainText: string, html?: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    return false;
  }
  if (
    html &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined' &&
    typeof Blob !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plainText], { type: 'text/plain' }),
        }),
      ]);
      return true;
    } catch {
      // Fall through to writeText
    }
  }
  if (typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(plainText);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function ClipboardPasteLab(): ReactElement {
  const nextLogIdRef = useRef(1);
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(() =>
    createEmptyDocument('doc_clipboard_lab'),
  );
  const [enableMarkdownPaste, setEnableMarkdownPaste] = useState(true);
  const [enableHtmlPaste, setEnableHtmlPaste] = useState(true);
  const [enableRemoteImageImport, setEnableRemoteImageImport] = useState(true);
  const [maxPastedBlocks, setMaxPastedBlocks] = useState(25);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [logs, setLogs] = useState<EventLogEntry[]>([]);

  const pushLog = (kind: string, detail: string, tone: EventLogEntry['tone'] = 'neutral'): void => {
    const id = nextLogIdRef.current++;
    setLogs((prev) => [{ id, time: formatEventTime(), kind, detail, tone }, ...prev].slice(0, 30));
  };

  const imageConfig = useMemo(
    () =>
      createSimulatedImageConfig({
        delayMs: 350,
        onEvent: (kind, detail) => pushLog(kind, detail, 'accent'),
      }),
    [],
  );

  const handleCopySample = (label: string, plainText: string, html?: string): void => {
    void copySampleToClipboard(plainText, html).then((ok) => {
      if (ok) {
        setCopiedLabel(label);
        pushLog('sample:copied', `Copied "${label}" — click inside DEditor and press Cmd/Ctrl+V`, 'success');
        setTimeout(() => setCopiedLabel(null), 2200);
      } else {
        pushLog('sample:copy-failed', 'Clipboard API unavailable in this frame — copy manually from the preview.', 'warning');
      }
    });
  };

  return (
    <StoryPage
      eyebrow="Guides · Clipboard & Paste"
      title="Markdown, Rich HTML & Upload-Only Image Paste Lab"
      description="Copy any sample payload below and press Cmd/Ctrl+V inside the editor (or Cmd/Ctrl+Shift+V for plain-text-only paste) to observe lossless parsing, XSS sanitization, and remote image import."
      badges={[
        { label: 'DEditorClipboardConfig', tone: 'accent' },
        { label: 'Zero-DOM HTML Parser', tone: 'neutral' },
        { label: 'No Hotlinking', tone: 'success' },
      ]}
      actions={
        <button
          type="button"
          className="d-story-btn"
          onClick={() => setDoc(createEmptyDocument('doc_clipboard_lab'))}
        >
          Clear Editor
        </button>
      }
    >
      {/* Sample Copy Cards */}
      <SurfaceCard
        title="1. Copy a Sample Payload, Then Paste Into DEditor"
        subtitle="Each button writes realistic clipboard MIME data (text/plain and/or text/html) so you can test real browser paste events."
        actions={copiedLabel ? <Badge tone="success">Copied: {copiedLabel} — now press Cmd/Ctrl+V!</Badge> : null}
      >
        <div className="d-story-card-grid">
          <div
            style={{
              padding: '12px',
              borderRadius: '10px',
              border: `1px solid ${STORY_COLORS.border}`,
              backgroundColor: STORY_COLORS.pageBg,
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '13px' }}>Markdown Document</div>
            <p style={{ margin: 0, fontSize: '12px', color: STORY_COLORS.textSecondary }}>
              ATX headings (<code className="d-story-code-inline">#</code>, <code className="d-story-code-inline">##</code>, <code className="d-story-code-inline">###</code>) + paragraphs.
            </p>
            <button
              type="button"
              className="d-story-btn d-story-btn-primary"
              onClick={() => handleCopySample('Markdown Document', SAMPLE_MARKDOWN)}
            >
              Copy Sample Markdown
            </button>
          </div>

          <div
            style={{
              padding: '12px',
              borderRadius: '10px',
              border: `1px solid ${STORY_COLORS.border}`,
              backgroundColor: STORY_COLORS.pageBg,
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '13px' }}>Formatted Rich HTML</div>
            <p style={{ margin: 0, fontSize: '12px', color: STORY_COLORS.textSecondary }}>
              Headings, inline bold/italic/underline/strike, and bullet lists.
            </p>
            <button
              type="button"
              className="d-story-btn d-story-btn-primary"
              onClick={() =>
                handleCopySample(
                  'Formatted Rich HTML',
                  'Imported Rich HTML\nSupports bold, italic, underline, and strikethrough.',
                  SAMPLE_RICH_HTML,
                )
              }
            >
              Copy Sample Rich HTML
            </button>
          </div>

          <div
            style={{
              padding: '12px',
              borderRadius: '10px',
              border: `1px solid ${STORY_COLORS.border}`,
              backgroundColor: STORY_COLORS.pageBg,
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '13px' }}>HTML + Remote Image URL</div>
            <p style={{ margin: 0, fontSize: '12px', color: STORY_COLORS.textSecondary }}>
              Toggle <code className="d-story-code-inline">onImportImageUrl</code> below to compare re-upload vs. stripped!
            </p>
            <button
              type="button"
              className="d-story-btn d-story-btn-primary"
              onClick={() =>
                handleCopySample(
                  'HTML + Remote Image',
                  'Remote Image Policy Demo',
                  SAMPLE_HTML_WITH_REMOTE_IMG,
                )
              }
            >
              Copy Remote Image HTML
            </button>
          </div>

          <div
            style={{
              padding: '12px',
              borderRadius: '10px',
              border: `1px solid ${STORY_COLORS.border}`,
              backgroundColor: STORY_COLORS.pageBg,
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '13px' }}>HTML + Base64 Data URI</div>
            <p style={{ margin: 0, fontSize: '12px', color: STORY_COLORS.textSecondary }}>
              Decodes <code className="d-story-code-inline">data:image/png;base64,…</code> into a File and calls <code className="d-story-code-inline">image.onUpload</code>.
            </p>
            <button
              type="button"
              className="d-story-btn d-story-btn-primary"
              onClick={() =>
                handleCopySample(
                  'HTML + Base64 Image',
                  'Embedded Base64 Image Demo',
                  SAMPLE_HTML_WITH_DATA_URI,
                )
              }
            >
              Copy Base64 Image HTML
            </button>
          </div>
        </div>
      </SurfaceCard>

      {/* Options bar */}
      <SurfaceCard title="2. Live Clipboard Config Toggles" padding="14px 18px">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <button
            type="button"
            aria-pressed={enableMarkdownPaste}
            className={`d-story-btn ${enableMarkdownPaste ? 'd-story-btn-accent' : ''}`}
            onClick={() => setEnableMarkdownPaste((prev) => !prev)}
          >
            enableMarkdownPaste: {String(enableMarkdownPaste)}
          </button>
          <button
            type="button"
            aria-pressed={enableHtmlPaste}
            className={`d-story-btn ${enableHtmlPaste ? 'd-story-btn-accent' : ''}`}
            onClick={() => setEnableHtmlPaste((prev) => !prev)}
          >
            enableHtmlPaste: {String(enableHtmlPaste)}
          </button>
          <button
            type="button"
            aria-pressed={enableRemoteImageImport}
            className={`d-story-btn ${enableRemoteImageImport ? 'd-story-btn-accent' : ''}`}
            onClick={() => setEnableRemoteImageImport((prev) => !prev)}
          >
            onImportImageUrl: {enableRemoteImageImport ? 'provided' : 'omitted'}
          </button>
          <span style={{ fontSize: '12px', color: STORY_COLORS.textMuted, marginLeft: '6px' }}>
            maxPastedBlocks:
          </span>
          {[3, 10, 25, 100].map((cap) => (
            <button
              key={cap}
              type="button"
              aria-pressed={maxPastedBlocks === cap}
              className={`d-story-btn ${maxPastedBlocks === cap ? 'd-story-btn-primary' : ''}`}
              style={{ minBlockSize: '28px', padding: '3px 9px' }}
              onClick={() => setMaxPastedBlocks(cap)}
            >
              {cap}
            </button>
          ))}
        </div>
      </SurfaceCard>

      <div className="d-story-split">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
          <SurfaceCard
            title="3. Paste Target (DEditor)"
            subtitle="Click into the canvas (or insert a text block) and press Cmd/Ctrl+V."
            actions={feedback ? <Badge tone="accent">{feedback}</Badge> : null}
          >
            <DEditor
              document={doc}
              onChange={setDoc}
              image={imageConfig}
              clipboard={{
                enableMarkdownPaste,
                enableHtmlPaste,
                maxPastedBlocks,
                ...(enableRemoteImageImport
                  ? {
                      onImportImageUrl: async (url, { blockId }) => {
                        pushLog('clipboard.onImportImageUrl', `block=${blockId} re-uploading ${url}`, 'accent');
                        await new Promise((resolve) => setTimeout(resolve, 350));
                        return {
                          src: SAMPLE_LANDSCAPE_SVG_DATA_URI,
                          alt: `Imported from ${url}`,
                        };
                      },
                    }
                  : {}),
                onPasteFeedback: (message) => {
                  setFeedback(message);
                  pushLog('clipboard.onPasteFeedback', message, 'success');
                },
              }}
            />
          </SurfaceCard>

          <EventLogPanel entries={logs} onClear={() => setLogs([])} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
          <SurfaceCard title="Clipboard Config Code & Resulting JSON">
            <StoryTabs
              ariaLabel="Clipboard code and JSON"
              tabs={[
                {
                  id: 'code',
                  label: 'Config Recipe',
                  content: <CodeBlock label="clipboardConfig.ts" language="tsx" code={CLIPBOARD_CODE} />,
                },
                {
                  id: 'json',
                  label: 'Canonical JSON',
                  badge: `${doc.blocks.length} blocks`,
                  content: <JsonInspector document={doc} />,
                },
              ]}
            />
          </SurfaceCard>

          <Callout tone="info" title="Lossless Internal Copy / Cut / Duplicate">
            Copying blocks from inside <code className="d-story-code-inline">DEditor</code> writes three formats simultaneously: canonical <code className="d-story-code-inline">application/x-d-editor-blocks+json</code>, semantic HTML with <code className="d-story-code-inline">data-d-editor-fragment</code>, and clean plain text for pasting into external apps.
          </Callout>
        </div>
      </div>
    </StoryPage>
  );
}

const meta: Meta = {
  title: 'Guides/Clipboard & Paste',
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
  },
};

export default meta;

export const MarkdownAndHtmlPasteLab: StoryObj = {
  render: () => <ClipboardPasteLab />,
};
