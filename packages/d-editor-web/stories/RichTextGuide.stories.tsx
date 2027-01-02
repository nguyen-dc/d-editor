import { useState, type ReactElement } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import {
  convertTextBlock,
  parseDocument,
  type DocumentEnvelopeV1,
  type TextBlock,
} from '../src/core/index.js';
import { DEditor, DEditorViewer } from '../src/ui/index.js';
import { JsonInspector } from './shared/JsonInspector.js';
import { marksForSubstrings } from './shared/markHelpers.js';
import {
  Badge,
  Callout,
  CodeBlock,
  StoryPage,
  StoryTabs,
  SurfaceCard,
} from './shared/StoryPrimitives.js';
import { STORY_COLORS, STORY_FONT_MONO } from './shared/storyStyles.js';

const FORMATTING_P1 =
  'Highlight any word in this paragraph to open the floating toolbar, or press Cmd/Ctrl+B, I, U, and Shift+X.';
const FORMATTING_P2 =
  'Emoji surrogate pairs like 🚀 launch use UTF-16 code-unit offsets so Web and Flutter match byte-for-byte.';
const CONVERSION_P1 =
  'Plain text block with bold formatting. Converting this block to a heading keeps its id, stack order, and text while stripping inline marks.';

const FORMATTING_DOC: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_rich_text_guide',
  blocks: [
    {
      id: 'blk_1',
      type: 'heading',
      level: 1,
      text: 'Inline Marks & Rich Plain Text',
    },
    {
      id: 'blk_2',
      type: 'text',
      text: FORMATTING_P1,
      marks: marksForSubstrings(FORMATTING_P1, [
        ['Highlight any word', ['bold']],
        ['floating toolbar', ['italic', 'underline']],
        ['Cmd/Ctrl+B, I, U, and Shift+X', ['bold']],
      ]),
    },
    {
      id: 'blk_3',
      type: 'text',
      text: FORMATTING_P2,
      marks: marksForSubstrings(FORMATTING_P2, [
        ['🚀 launch', ['bold', 'italic']],
        ['Web and Flutter match byte-for-byte', ['underline']],
      ]),
    },
  ],
});

const CONVERSION_DOC: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_conversion_guide',
  blocks: [
    {
      id: 'blk_h1',
      type: 'heading',
      level: 1,
      text: 'Heading Level 1 — Click my 6-dot handle to switch types',
    },
    {
      id: 'blk_h2',
      type: 'heading',
      level: 2,
      text: 'Heading Level 2 — Or drag my 6-dot handle up and down',
    },
    {
      id: 'blk_p1',
      type: 'text',
      text: CONVERSION_P1,
      marks: marksForSubstrings(CONVERSION_P1, [['bold formatting', ['bold']]]),
    },
    {
      id: 'blk_h3',
      type: 'heading',
      level: 3,
      text: 'Heading Level 3 — Click the "+" button under the left 6-dot handle to insert a new block below',
    },
  ],
});

const MARKS_CODE = `import {
  createEmptyDocument,
  createTextBlock,
  insertBlock,
  toggleTextBlockStyle,
} from '@nguyendc/d-editor/core';

// Marks are normalized UTF-16 ranges [start, end) with canonical style ordering:
// ['bold', 'italic', 'underline', 'strikethrough']
let doc = createEmptyDocument('doc_1');
doc = insertBlock(doc, createTextBlock('blk_1', 'Hello formatted world'), 0);
doc = toggleTextBlockStyle(doc, 'blk_1', 'bold', 6, 15);
doc = toggleTextBlockStyle(doc, 'blk_1', 'italic', 6, 15);
// blk_1.marks -> [{ start: 6, end: 15, styles: ['bold', 'italic'] }]`;

function FormattingAndMarksGuide(): ReactElement {
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(FORMATTING_DOC);
  const textBlocks: readonly TextBlock[] = doc.blocks.filter(
    (block): block is TextBlock => block.type === 'text',
  );

  return (
    <StoryPage
      eyebrow="Guides · Rich Text & Blocks"
      title="Inline Formatting & UTF-16 Marks"
      description="Plain text blocks support bold, italic, underline, and strikethrough via normalized UTF-16 code-unit mark ranges — edit below and watch the marks table update in real time."
      badges={[
        { label: 'bold · italic · underline · strikethrough', tone: 'accent' },
        { label: 'UTF-16 Offsets', tone: 'neutral' },
      ]}
      actions={
        <button
          type="button"
          className="d-story-btn"
          onClick={() => setDoc(FORMATTING_DOC)}
        >
          Reset Sample
        </button>
      }
    >
      <div className="d-story-split">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
          <SurfaceCard
            title="Interactive Editor — Select Text to Format"
            subtitle="Highlight a range to reveal the floating B / I / U / S menu, or use Cmd/Ctrl+B, I, U, Shift+X."
          >
            <DEditor document={doc} onChange={setDoc} />
          </SurfaceCard>

          <SurfaceCard
            title="Live UTF-16 Marks Visualizer"
            subtitle="Inspect the exact normalized marks array stored on each Plain text block."
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {textBlocks.length === 0 ? (
                <p style={{ margin: 0, fontSize: '13px', color: STORY_COLORS.textMuted }}>
                  No Plain text blocks in the current document.
                </p>
              ) : (
                textBlocks.map((block) => (
                  <div
                    key={block.id}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '8px',
                      border: `1px solid ${STORY_COLORS.border}`,
                      backgroundColor: STORY_COLORS.pageBg,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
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
                      <code className="d-story-code-inline">{block.id}</code>
                      <span style={{ fontSize: '11.5px', color: STORY_COLORS.textMuted }}>
                        UTF-16 length: {block.text.length} · marks: {block.marks?.length ?? 0}
                      </span>
                    </div>
                    {block.marks && block.marks.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {block.marks.map((mark, idx) => (
                          <div
                            key={`${mark.start}-${mark.end}-${idx}`}
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              gap: '8px',
                              fontSize: '12px',
                              padding: '6px 10px',
                              borderRadius: '6px',
                              backgroundColor: '#ffffff',
                              border: `1px solid ${STORY_COLORS.border}`,
                            }}
                          >
                            <span
                              style={{
                                fontFamily: STORY_FONT_MONO,
                                fontWeight: 700,
                                color: STORY_COLORS.accentText,
                              }}
                            >
                              [{mark.start}, {mark.end})
                            </span>
                            <code
                              style={{
                                fontFamily: STORY_FONT_MONO,
                                backgroundColor: STORY_COLORS.surfaceMuted,
                                padding: '1px 6px',
                                borderRadius: '4px',
                              }}
                            >
                              {JSON.stringify(block.text.slice(mark.start, mark.end))}
                            </code>
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                              {mark.styles.map((style) => (
                                <Badge key={style} tone="accent">
                                  {style}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ fontSize: '12px', color: STORY_COLORS.textMuted }}>
                        No marks — <code className="d-story-code-inline">marks</code> key is omitted in canonical JSON.
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </SurfaceCard>
        </div>

        <SurfaceCard title="Read-Only Output & Core Marks API">
          <StoryTabs
            ariaLabel="Formatting guide tabs"
            tabs={[
              {
                id: 'viewer',
                label: 'DEditorViewer',
                content: (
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
                ),
              },
              {
                id: 'code',
                label: 'Core Marks API',
                content: <CodeBlock label="marks-example.ts" language="ts" code={MARKS_CODE} />,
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

function BlockConversionAndStackGuide(): ReactElement {
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(CONVERSION_DOC);

  const handleConvertThirdBlock = (): void => {
    const target = doc.blocks[2];
    if (!target || target.type === 'image') {
      return;
    }
    const nextVariant = target.type === 'text' ? 'heading2' : 'text';
    setDoc(convertTextBlock(doc, target.id, nextVariant));
  };

  return (
    <StoryPage
      eyebrow="Guides · Rich Text & Blocks"
      title="In-Family Block Conversion & Drag Reordering"
      description="All Text Family blocks (H1, H2, H3, Plain text) share id and text and convert in place via the 6-dot floating menu or convertTextBlock()."
      badges={[
        { label: 'H1 · H2 · H3 · Plain text', tone: 'accent' },
        { label: '6-dot Drag Handle', tone: 'neutral' },
      ]}
      actions={
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="d-story-btn d-story-btn-accent"
            onClick={handleConvertThirdBlock}
          >
            Toggle 3rd Block (Text ↔ H2)
          </button>
          <button
            type="button"
            className="d-story-btn"
            onClick={() => setDoc(CONVERSION_DOC)}
          >
            Reset
          </button>
        </div>
      }
    >
      <Callout tone="info" title="Content-Only Canvas Design">
        Unfocused blocks show zero card borders or persistent toolbars. Hover or focus a block to reveal its left <strong>6-dot handle</strong> (click to open the top-left floating menu, drag to reorder), the <strong>+ button</strong> directly underneath it (insert and focus a new Plain text block below), and the hover-revealed right <strong>delete icon</strong>. Hover the top edge for <strong>+ Insert at top</strong>.
      </Callout>

      <div className="d-story-split">
        <SurfaceCard
          title="Interactive Block Stack"
          subtitle="Click a 6-dot handle to convert H1/H2/H3/Plain text, open the ⋯ Copy/Cut/Duplicate menu, or drag vertically to reorder."
        >
          <DEditor document={doc} onChange={setDoc} />
        </SurfaceCard>

        <SurfaceCard title="Block Stack Outline & JSON">
          <StoryTabs
            ariaLabel="Stack outline and JSON"
            tabs={[
              {
                id: 'outline',
                label: 'Stack Order',
                badge: `${doc.blocks.length}`,
                content: (
                  <ol
                    style={{
                      margin: 0,
                      padding: 0,
                      listStyle: 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    {doc.blocks.map((block, index) => (
                      <li
                        key={block.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '10px 12px',
                          borderRadius: '8px',
                          border: `1px solid ${STORY_COLORS.border}`,
                          backgroundColor: STORY_COLORS.pageBg,
                          fontSize: '12.5px',
                        }}
                      >
                        <span
                          style={{
                            fontFamily: STORY_FONT_MONO,
                            fontWeight: 700,
                            color: STORY_COLORS.textMuted,
                            minWidth: '22px',
                          }}
                        >
                          #{index}
                        </span>
                        <Badge tone={block.type === 'heading' ? 'accent' : 'neutral'}>
                          {block.type === 'heading' ? `H${block.level}` : block.type}
                        </Badge>
                        <code className="d-story-code-inline">{block.id}</code>
                        <span
                          style={{
                            color: STORY_COLORS.text,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            minWidth: 0,
                          }}
                        >
                          {block.type === 'image' || block.type === 'feature'
                            ? block.alt || '(empty image)'
                            : block.text || '(empty)'}
                        </span>
                      </li>
                    ))}
                  </ol>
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

const meta: Meta = {
  title: 'Guides/Rich Text & Blocks',
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
  },
};

export default meta;

export const FormattingAndMarks: StoryObj = {
  render: () => <FormattingAndMarksGuide />,
};

export const BlockConversionAndReordering: StoryObj = {
  render: () => <BlockConversionAndStackGuide />,
};
