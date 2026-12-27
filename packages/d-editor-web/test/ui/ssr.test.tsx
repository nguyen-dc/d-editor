import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  createEmptyDocument,
  createHeadingBlock,
  createImageBlock,
  createTextBlock,
  createTitleBlock,
  insertBlock,
} from '../../src/core/index.js';
import {
  DEditor,
  DEditorViewer,
  isHeicBytes,
  isHeicFile,
  isLikelyHeicSrc,
  isSafeImageSrc,
} from '../../src/ui/index.js';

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
    expect(html).toContain('data-d-editor-insert-compact="false"');
  });

  it('renders content-only text blocks with zero-space floating insert slots matching viewer gap and hides floating menus until focused', () => {
    const doc = buildSampleTextDocument();
    const html = renderToString(
      <DEditor document={doc} onChange={() => {}} className="editor-shell" />,
    );

    expect(html).toContain('data-block-count="5"');
    expect(html).toContain('gap:14px');
    expect(html).toContain('padding-block:24px');
    expect(html).toContain('data-d-editor-insert-slot="0"');
    expect(html).toContain('data-d-editor-insert-slot="3"');
    expect(html).toContain('data-d-editor-insert-slot="5"');
    expect(html).toContain('data-d-editor-insert-compact="true"');
    expect(html).toContain('position:absolute');
    expect(html).toContain('height:0');
    expect(html).toContain('data-d-editor-insert-line=""');
    expect(html).toContain('height:1px');
    expect(html).toContain('@media (hover: hover)');
    expect(html).toContain('@media (hover: none)');
    expect(html).toContain('data-d-editor-text-input="blk_001"');
    expect(html).toContain('enterKeyHint="next"');
    expect(html).toContain('outline:none');
    expect(html).toContain('data-d-editor-drag-handle="blk_001"');
    expect(html).toContain('data-d-editor-drag-handle="blk_005"');
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-drag-handle]:not(:disabled):focus-visible',
    );
    expect(html).not.toContain(
      '[data-d-editor-block-wrapper]:has([data-d-editor-drag-handle]:focus-visible)',
    );
    expect(html).toContain('data-d-editor-drag-dots=""');
    expect(html).toContain('aria-label="Drag to reorder Title"');
    expect(html).toContain('data-d-editor-remove="blk_001"');
    expect(html).toContain('data-d-editor-remove="blk_005"');
    expect(html).toContain('data-d-editor-remove-icon=""');
    expect(html).toContain('aria-label="Remove Title"');
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-block-wrapper]:hover [data-d-editor-drag-handle]:not(:disabled)',
    );
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-block-wrapper]:hover [data-d-editor-remove]:not(:disabled)',
    );
    expect(html).toContain('touch-action: none');
    expect(html).toContain('-webkit-user-select: none');
    expect(html).not.toContain('Move up');
    expect(html).not.toContain('Move down');
    expect(html).not.toContain('>Remove</button>');
    expect(html).toContain('Sample Title');
    expect(html).toContain('Heading One');
    expect(html).toContain('Heading Two');
    expect(html).toContain('Heading Three');
    expect(html).toContain('Plain line 1');

    // Floating menu bars must remain hidden while no block is focused
    expect(html).not.toContain('data-d-editor-floating-menu=');
    expect(html).not.toContain('data-d-editor-type-select=');
  });

  it('renders populated and empty image blocks cleanly in SSR without showing floating menus', () => {
    let doc = createEmptyDocument('doc_ssr_img');
    doc = insertBlock(
      doc,
      createImageBlock(
        'blk_img_1',
        'https://cdn.example.com/photo.jpg',
        'Mountain view',
        'Morning light over the ridge.',
      ),
    );
    doc = insertBlock(doc, createImageBlock('blk_img_2', '', ''));

    const html = renderToString(
      <DEditor
        document={doc}
        onChange={() => {}}
        image={{ onUpload: async () => ({ src: 'https://cdn.example.com/uploaded.jpg' }) }}
      />,
    );

    expect(html).toContain('data-block-type="image"');
    expect(html).toContain('data-d-editor-drag-handle="blk_img_1"');
    expect(html).toContain('data-d-editor-drag-handle="blk_img_2"');
    expect(html).toContain('aria-label="Drag to reorder Image"');
    expect(html).toContain('data-d-editor-remove="blk_img_1"');
    expect(html).toContain('data-d-editor-remove="blk_img_2"');
    expect(html).toContain('aria-label="Remove Image"');
    expect(html).toContain('data-d-editor-image-preview="blk_img_1"');
    expect(html).toContain('src="https://cdn.example.com/photo.jpg"');
    expect(html).toContain('alt="Mountain view"');
    expect(html).toContain('data-d-editor-image-caption-text="blk_img_1"');
    expect(html).toContain('Morning light over the ridge.');
    expect(html).toContain('data-d-editor-image-placeholder="blk_img_2"');
    expect(html).toContain('Choose image');
    expect(html).not.toContain('data-d-editor-floating-menu=');
    expect(html).not.toContain('data-d-editor-image-alt=');
    expect(html).not.toContain('data-d-editor-image-caption=');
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

    // Strictly read-only: zero interactive form/edit controls, drag handles, or delete icons
    expect(html).not.toContain('<textarea');
    expect(html).not.toContain('<select');
    expect(html).not.toContain('<input');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('data-d-editor-drag-handle');
    expect(html).not.toContain('data-d-editor-remove');
  });

  it('renders optional emptyMessage when document has zero blocks', () => {
    const doc = createEmptyDocument('doc_empty_viewer');
    const html = renderToString(
      <DEditorViewer document={doc} emptyMessage="Nothing here yet." />,
    );

    expect(html).toContain('data-d-editor-viewer-empty=""');
    expect(html).toContain('Nothing here yet.');
  });

  it('renders image blocks cleanly in read-only mode with zero editing controls and blocks unsafe URLs', () => {
    let doc = createEmptyDocument('doc_viewer_img');
    doc = insertBlock(
      doc,
      createImageBlock(
        'blk_img_1',
        'https://cdn.example.com/one.jpg',
        'First photo',
        'Sunrise over the peaks.',
      ),
    );
    doc = insertBlock(
      doc,
      createImageBlock('blk_img_2', 'https://cdn.example.com/two.jpg', 'Second photo'),
    );
    doc = insertBlock(
      doc,
      createImageBlock('blk_img_3', 'javascript:alert(1)', 'Unsafe link'),
    );

    const html = renderToString(<DEditorViewer document={doc} />);

    expect(html).toContain('<figure ');
    expect(html).toContain('data-block-type="image"');
    expect(html).toContain('src="https://cdn.example.com/one.jpg"');
    expect(html).toContain('alt="First photo"');
    expect(html).toContain('<figcaption data-d-editor-viewer-image-caption="blk_img_1"');
    expect(html).toContain('Sunrise over the peaks.</figcaption>');
    expect(html).not.toContain('data-d-editor-viewer-image-caption="blk_img_2"');
    expect(html).toContain('src="https://cdn.example.com/two.jpg"');
    expect(html).toContain('loading="lazy"');
    expect(html).not.toContain('javascript:alert(1)');
    expect(html).toContain('data-image-empty="true"');

    // Strictly read-only: zero editing controls
    expect(html).not.toContain('<textarea');
    expect(html).not.toContain('<select');
    expect(html).not.toContain('<input');
    expect(html).not.toContain('<button');
  });

  it('validates safe image URLs', () => {
    expect(isSafeImageSrc('https://cdn.example.com/a.png')).toBe(true);
    expect(isSafeImageSrc('http://localhost:3000/a.png')).toBe(true);
    expect(isSafeImageSrc('/uploads/a.png')).toBe(true);
    expect(isSafeImageSrc('data:image/png;base64,AAAA')).toBe(true);
    expect(isSafeImageSrc('blob:https://example.com/123')).toBe(true);
    expect(isSafeImageSrc('')).toBe(false);
    expect(isSafeImageSrc('javascript:alert(1)')).toBe(false);
    expect(isSafeImageSrc('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeImageSrc('//evil.example.com/x.png')).toBe(false);
  });

  it('detects iPhone HEIC/HEIF photos by magic bytes, MIME type, filename, and src URL', async () => {
    // Minimal ISO BMFF ftyp header with major brand "heic"
    const heicHeader = new Uint8Array([
      0x00, 0x00, 0x00, 0x18,
      0x66, 0x74, 0x79, 0x70, // "ftyp"
      0x68, 0x65, 0x69, 0x63, // "heic"
      0x00, 0x00, 0x00, 0x00,
      0x6d, 0x69, 0x66, 0x31, // "mif1"
      0x68, 0x65, 0x69, 0x63, // "heic"
    ]);
    // Minimal ISO BMFF ftyp header with compatible brand "heic" (major "mif1")
    const mif1HeicHeader = new Uint8Array([
      0x00, 0x00, 0x00, 0x14,
      0x66, 0x74, 0x79, 0x70, // "ftyp"
      0x6d, 0x69, 0x66, 0x31, // "mif1"
      0x00, 0x00, 0x00, 0x00,
      0x68, 0x65, 0x69, 0x63, // "heic"
    ]);
    // Standard JPEG SOI bytes
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);

    expect(isHeicBytes(heicHeader)).toBe(true);
    expect(isHeicBytes(mif1HeicHeader)).toBe(true);
    expect(isHeicBytes(jpegBytes)).toBe(false);

    expect(isLikelyHeicSrc('https://cdn.example.com/IMG_1024.HEIC?token=abc')).toBe(true);
    expect(isLikelyHeicSrc('data:image/heic;base64,AAAA')).toBe(true);
    expect(isLikelyHeicSrc('data:image/heif;base64,AAAA')).toBe(true);
    expect(isLikelyHeicSrc('https://cdn.example.com/photo.jpg')).toBe(false);

    const heicFileWithEmptyMime = new File([heicHeader], 'IMG_0001.JPG', { type: '' });
    const heicFileByExtension = new File([jpegBytes], 'IMG_0002.HEIC', { type: '' });
    const normalJpeg = new File([jpegBytes], 'photo.jpg', { type: 'image/jpeg' });

    expect(await isHeicFile(heicFileWithEmptyMime)).toBe(true);
    expect(await isHeicFile(heicFileByExtension)).toBe(true);
    expect(await isHeicFile(normalJpeg)).toBe(false);
  });
});
