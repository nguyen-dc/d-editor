import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  createEmptyDocument,
  createHeadingBlock,
  createTextBlock,
  createTitleBlock,
  insertBlock,
} from '../../src/core/index.js';
import { DEditor, DEditorViewer } from '../../src/ui/index.js';

function buildSampleTextDocument() {
  let doc = createEmptyDocument('doc_ssr_text');
  doc = insertBlock(doc, createTitleBlock('blk_001', 'Sample Title'));
  doc = insertBlock(doc, createHeadingBlock('blk_002', 1, 'Heading One'));
  doc = insertBlock(doc, createHeadingBlock('blk_003', 2, 'Heading Two'));
  doc = insertBlock(doc, createHeadingBlock('blk_004', 3, 'Heading Three'));
  doc = insertBlock(doc, createTextBlock('blk_005', 'Plain line 1\nPlain line 2'));
  return doc;
}

describe('DEditor (edit mode) SSR safety', () => {
  it('renders an empty document cleanly in a pure Node environment with no DOM globals', () => {
    expect(typeof globalThis.window).toBe('undefined');

    const doc = createEmptyDocument('doc_ssr_001');
    const html = renderToString(<DEditor document={doc} className="editor-shell" />);

    expect(html).toContain('data-d-editor=""');
    expect(html).toContain('data-document-id="doc_ssr_001"');
    expect(html).toContain('data-schema-version="1"');
    expect(html).toContain('data-block-count="0"');
    expect(html).toContain('class="editor-shell"');
    expect(html).toContain('data-d-editor-insert-slot="0"');
  });

  it('renders content-only text blocks with insert slots and hides floating menus until focused', () => {
    const doc = buildSampleTextDocument();
    const html = renderToString(
      <DEditor document={doc} onChange={() => {}} className="editor-shell" />,
    );

    expect(html).toContain('data-block-count="5"');
    expect(html).toContain('data-d-editor-insert-slot="0"');
    expect(html).toContain('data-d-editor-insert-slot="3"');
    expect(html).toContain('data-d-editor-insert-slot="5"');
    expect(html).toContain('data-d-editor-text-input="blk_001"');
    expect(html).toContain('Sample Title');
    expect(html).toContain('Heading One');
    expect(html).toContain('Heading Two');
    expect(html).toContain('Heading Three');
    expect(html).toContain('Plain line 1');

    // Floating menu bars must remain hidden while no block is focused
    expect(html).not.toContain('data-d-editor-floating-menu=');
    expect(html).not.toContain('data-d-editor-type-select=');
  });
});

describe('DEditorViewer (read-only mode) SSR safety', () => {
  it('renders completed text blocks semantically without any editing controls', () => {
    expect(typeof globalThis.window).toBe('undefined');

    const doc = buildSampleTextDocument();
    const html = renderToString(
      <DEditorViewer document={doc} className="viewer-shell" />,
    );

    expect(html).toContain('data-d-editor-viewer=""');
    expect(html).toContain('data-document-id="doc_ssr_text"');
    expect(html).toContain('data-block-count="5"');
    expect(html).toContain('class="viewer-shell"');

    // Semantic read-only elements
    expect(html).toContain('<h1 ');
    expect(html).toContain('data-block-type="title"');
    expect(html).toContain('Sample Title</h1>');
    expect(html).toContain('<h2 ');
    expect(html).toContain('data-heading-level="1"');
    expect(html).toContain('Heading One</h2>');
    expect(html).toContain('<h3 ');
    expect(html).toContain('data-heading-level="2"');
    expect(html).toContain('Heading Two</h3>');
    expect(html).toContain('<h4 ');
    expect(html).toContain('data-heading-level="3"');
    expect(html).toContain('Heading Three</h4>');
    expect(html).toContain('<p ');
    expect(html).toContain('data-block-type="text"');
    expect(html).toContain('Plain line 1\nPlain line 2</p>');

    // Strictly read-only: zero interactive form/edit controls
    expect(html).not.toContain('<textarea');
    expect(html).not.toContain('<select');
    expect(html).not.toContain('<input');
    expect(html).not.toContain('<button');
  });

  it('renders optional emptyMessage when document has zero blocks', () => {
    const doc = createEmptyDocument('doc_empty_viewer');
    const html = renderToString(
      <DEditorViewer document={doc} emptyMessage="Nothing here yet." />,
    );

    expect(html).toContain('data-d-editor-viewer-empty=""');
    expect(html).toContain('Nothing here yet.');
  });
});
