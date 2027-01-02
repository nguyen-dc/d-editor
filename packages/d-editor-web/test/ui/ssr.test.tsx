import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  createEmptyDocument,
  createFeatureBlock,
  createHeadingBlock,
  createImageBlock,
  createTextBlock,
  insertBlock,
} from '../../src/core/index.js';
import {
  DEditor,
  DEditorViewer,
  decodeDataUriToImageFile,
  isHeicBytes,
  isHeicFile,
  isLikelyHeicSrc,
  isSafeImageSrc,
  readBlocksFromWebClipboardData,
  resetWebClipboardCache,
  writeBlocksToWebClipboard,
} from '../../src/ui/index.js';

function buildSampleTextDocument() {
  let doc = createEmptyDocument('doc_ssr_text');
  doc = insertBlock(doc, createHeadingBlock('blk_001', 1, 'Heading One'));
  doc = insertBlock(doc, createHeadingBlock('blk_002', 2, 'Heading Two'));
  doc = insertBlock(doc, createHeadingBlock('blk_003', 3, 'Heading Three'));
  doc = insertBlock(doc, createTextBlock('blk_004', 'Plain line 1\nPlain line 2'));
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
    expect(html).toContain('+ Insert first component');
    expect(html).not.toContain('data-d-editor-picker=');
    expect(html).not.toContain('data-d-editor-insert-open=');
  });

  it('renders content-only text blocks with zero-space floating insert slots, zero stack gap, per-component padding, and hidden floating menus until focused', () => {
    const doc = buildSampleTextDocument();
    const html = renderToString(
      <DEditor document={doc} onChange={() => {}} className="editor-shell" />,
    );

    expect(html).toContain('data-block-count="4"');
    expect(html).not.toContain('gap:14px');
    expect(html).toContain('container-type: inline-size');
    expect(html).toContain('@container d-editor (min-width: 640px)');
    expect(html).toContain('@container d-editor (min-width: 960px)');
    expect(html).toContain('@container d-editor (min-width: 1300px)');
    expect(html).toContain('data-d-editor-content=""');
    expect(html).toContain('padding-block-start:0;padding-block-end:7px');
    expect(html).toContain('padding-block-start:25px;padding-block-end:4px');
    expect(html).toContain('padding-block-start:19px;padding-block-end:4px');
    expect(html).toContain('padding-block-start:4px;padding-block-end:4px');
    // Heading 1 placed below index 0 keeps its full 35px top spacing
    const secondH1Doc = insertBlock(doc, createHeadingBlock('blk_005', 1, 'Second H1'));
    expect(
      renderToString(<DEditor document={secondH1Doc} onChange={() => {}} />),
    ).toContain('padding-block-start:35px;padding-block-end:7px');
    expect(html).toContain('data-d-editor-block-row="blk_001"');
    expect(html).toContain('data-d-editor-gutter-left="blk_001"');
    expect(html).toContain('data-d-editor-gutter-left-stack="blk_001"');
    expect(html).toContain('inline-size: 100%;');
    expect(html).toContain(
      '[data-d-editor]:not([data-d-editor-dragging="true"]) [data-d-editor-block-wrapper]:last-child [data-d-editor-insert-after]:not(:disabled)',
    );
    expect(html).toContain('data-d-editor-gutter-right="blk_001"');
    expect(html).toContain('inset-inline-start: -26px');
    expect(html).toContain('inset-inline-end: -26px');
    expect(html).not.toContain('grid-template-columns:auto minmax(0, 1fr) auto');
    expect(html).toContain('data-d-editor-insert-slot="0"');
    expect(html).not.toContain('data-d-editor-insert-slot="1"');
    expect(html).not.toContain('data-d-editor-insert-slot="2"');
    expect(html).not.toContain('data-d-editor-insert-slot="4"');
    expect(html).not.toContain('Insert between');
    expect(html).not.toContain('Insert at bottom');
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
    expect(html).toContain('data-d-editor-drag-handle="blk_004"');
    expect(html).toContain('data-d-editor-insert-after="blk_001"');
    expect(html).toContain('data-d-editor-insert-after="blk_004"');
    expect(html).toContain('data-d-editor-insert-after-icon=""');
    expect(html).toContain('aria-label="Insert Plain text below Heading 1"');
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-drag-handle]:not(:disabled):focus-visible',
    );
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-insert-after]:not(:disabled):focus-visible',
    );
    expect(html).not.toContain(
      '[data-d-editor-block-wrapper]:has([data-d-editor-drag-handle]:focus-visible)',
    );
    expect(html).toContain('data-d-editor-drag-dots=""');
    expect(html).toContain('aria-label="Toggle Heading 1 menu or drag to reorder"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('data-d-editor-remove="blk_001"');
    expect(html).toContain('data-d-editor-remove="blk_004"');
    expect(html).toContain('data-d-editor-remove-icon=""');
    expect(html).toContain('aria-label="Remove Heading 1"');
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-block-wrapper]:hover [data-d-editor-drag-handle]:not(:disabled)',
    );
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-focused="true"] [data-d-editor-drag-handle]:not(:disabled)',
    );
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-menu-open="true"] [data-d-editor-drag-handle]:not(:disabled)',
    );
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-block-wrapper]:hover [data-d-editor-insert-after]:not(:disabled)',
    );
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-focused="true"] [data-d-editor-insert-after]:not(:disabled)',
    );
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-menu-open="true"] [data-d-editor-insert-after]:not(:disabled)',
    );
    expect(html).toContain(
      '[data-d-editor][data-d-editor-dragging="true"] [data-d-editor-insert-after]',
    );
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-block-wrapper]:hover [data-d-editor-remove]:not(:disabled)',
    );
    expect(html).toContain(
      '[data-d-editor] [data-d-editor-drag-handle]:not(:disabled):is(:active, [data-d-editor-drag-pressed="true"])',
    );
    expect(html).toContain('touch-action: none');
    expect(html).toContain('-webkit-user-select: none');
    expect(html).not.toContain('Move up');
    expect(html).not.toContain('Move down');
    expect(html).not.toContain('>Remove</button>');
    expect(html).toContain('data-d-editor-status=""');
    expect(html).toContain('Heading One');
    expect(html).toContain('Heading Two');
    expect(html).toContain('Heading Three');
    expect(html).toContain('Plain line 1');

    // Floating menu bars and overflow menus must remain hidden while no block is focused
    expect(html).not.toContain('data-d-editor-floating-menu=');
    expect(html).not.toContain('data-d-editor-type-select=');
    expect(html).not.toContain('data-d-editor-overflow-trigger=');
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
    expect(html).not.toContain('gap:14px');
    expect(html).toContain('padding-block-start:8px;padding-block-end:8px');
    expect(html).toContain('data-d-editor-drag-handle="blk_img_1"');
    expect(html).toContain('data-d-editor-drag-handle="blk_img_2"');
    expect(html).toContain('data-d-editor-insert-after="blk_img_1"');
    expect(html).toContain('data-d-editor-insert-after="blk_img_2"');
    expect(html).toContain('aria-label="Insert Plain text below Image"');
    expect(html).toContain('aria-label="Toggle Image menu or drag to reorder"');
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
    expect(html).toContain('data-block-count="4"');
    expect(html).toContain('class="viewer-shell"');
    expect(html).toContain('container-type: inline-size');
    expect(html).toContain('@container d-editor (min-width: 640px)');
    expect(html).toContain('@container d-editor (min-width: 960px)');
    expect(html).toContain('@container d-editor (min-width: 1300px)');
    expect(html).toContain('data-d-editor-viewer-content=""');
    expect(html).not.toContain('gap:14px');
    expect(html).toContain('padding-block-start:0;padding-block-end:7px');
    expect(html).toContain('padding-block-start:25px;padding-block-end:4px');
    expect(html).toContain('padding-block-start:19px;padding-block-end:4px');
    expect(html).toContain('padding-block-start:4px;padding-block-end:4px');
    const secondH1ViewerDoc = insertBlock(
      doc,
      createHeadingBlock('blk_005', 1, 'Second H1'),
    );
    expect(
      renderToString(<DEditorViewer document={secondH1ViewerDoc} />),
    ).toContain('padding-block-start:35px;padding-block-end:7px');

    // Semantic read-only elements: Heading 1 -> h1, Heading 2 -> h2, Heading 3 -> h3
    expect(html).toContain('<h1 ');
    expect(html).toContain('data-heading-level="1"');
    expect(html).toContain('Heading One</h1>');
    expect(html).toContain('<h2 ');
    expect(html).toContain('data-heading-level="2"');
    expect(html).toContain('Heading Two</h2>');
    expect(html).toContain('<h3 ');
    expect(html).toContain('data-heading-level="3"');
    expect(html).toContain('Heading Three</h3>');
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
    expect(html).not.toContain('gap:14px');
    expect(html).toContain('padding-block-start:8px;padding-block-end:8px');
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

  it('writes and reads web clipboard payloads cleanly in headless Node', async () => {
    resetWebClipboardCache();
    const store = new Map<string, string>();
    const fakeDataTransfer = {
      setData: (type: string, value: string) => {
        store.set(type, value);
      },
      getData: (type: string) => store.get(type) ?? '',
    } as unknown as DataTransfer;

    const heading = createHeadingBlock('blk_001', 2, 'Copied Section');
    const ok = await writeBlocksToWebClipboard([heading], fakeDataTransfer);
    expect(ok).toBe(true);

    const parsed = readBlocksFromWebClipboardData(fakeDataTransfer);
    expect(parsed?.preserveSingleBlockType).toBe(true);
    expect(parsed?.blocks).toEqual([heading]);

    // Plain-text-only bypass ignores the embedded fragment and Markdown
    const plainOnly = readBlocksFromWebClipboardData(fakeDataTransfer, {
      plainTextOnly: true,
    });
    expect(plainOnly?.preserveSingleBlockType).toBe(false);
    expect(plainOnly?.blocks).toEqual([
      { id: 'paste_1', type: 'text', text: 'Copied Section' },
    ]);

    // External Markdown paste via text/plain
    resetWebClipboardCache();
    const externalStore = new Map<string, string>([
      ['text/plain', '# Hello\n\nBody text'],
    ]);
    const externalTransfer = {
      getData: (type: string) => externalStore.get(type) ?? '',
    } as unknown as DataTransfer;
    const extParsed = readBlocksFromWebClipboardData(externalTransfer);
    expect(extParsed?.detectedMarkdown).toBe(true);
    expect(extParsed?.blocks).toEqual([
      { id: 'paste_1', type: 'heading', level: 1, text: 'Hello' },
      { id: 'paste_2', type: 'text', text: 'Body text' },
    ]);
  });

  it('handles Phase 2 rich HTML paste, binary image paste, Markdown fallback, and data-URI decoding', () => {
    resetWebClipboardCache();

    // 1. Direct binary screenshot paste via DataTransfer.items
    const screenshotBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const screenshotFile = new File([screenshotBytes], 'screenshot.png', {
      type: 'image/png',
    });
    const imageTransfer = {
      getData: (type: string) => (type === 'text/plain' ? 'screenshot.png' : ''),
      items: [
        {
          kind: 'file',
          type: 'image/png',
          getAsFile: () => screenshotFile,
        },
      ],
      files: [screenshotFile],
    } as unknown as DataTransfer;

    const imageParsed = readBlocksFromWebClipboardData(imageTransfer, {
      allowDataUriImageUpload: true,
    });
    expect(imageParsed?.imageFiles).toEqual([screenshotFile]);
    expect(imageParsed?.blocks).toEqual([]);

    // 2. Rich HTML paste with strictly upload-only image stripping vs opt-in upload/import
    const richHtml =
      '<h2>Summary</h2><p>First note</p><img src="data:image/png;base64,iVBORw0KGgo=" alt="Inline"><figure><img src="https://cdn.example.com/pic.png" alt="Remote"><figcaption>Cap</figcaption></figure>';
    const htmlTransfer = {
      getData: (type: string) => (type === 'text/html' ? richHtml : 'Summary\nFirst note'),
      items: [],
      files: [],
    } as unknown as DataTransfer;

    const stripped = readBlocksFromWebClipboardData(htmlTransfer, {
      allowDataUriImageUpload: false,
      allowRemoteImageImport: false,
    });
    expect(stripped?.fromHtml).toBe(true);
    expect(stripped?.blocks).toEqual([
      { id: 'paste_1', type: 'heading', level: 2, text: 'Summary' },
      { id: 'paste_2', type: 'text', text: 'First note' },
    ]);
    expect(stripped?.pendingImages).toEqual([]);
    expect(stripped?.skippedImageCount).toBe(2);

    const enabled = readBlocksFromWebClipboardData(htmlTransfer, {
      allowDataUriImageUpload: true,
      allowRemoteImageImport: true,
    });
    expect(enabled?.blocks.length).toBe(4);
    expect(enabled?.blocks[2]).toEqual({
      id: 'paste_3',
      type: 'image',
      src: '',
      alt: 'Inline',
    });
    expect(enabled?.blocks[3]).toEqual({
      id: 'paste_4',
      type: 'image',
      src: '',
      alt: 'Remote',
      caption: 'Cap',
    });
    expect(enabled?.pendingImages.length).toBe(2);
    expect(enabled?.skippedImageCount).toBe(0);

    // 3. Flat HTML wrapper (e.g. VS Code copy of Markdown) falls back to Markdown parser
    const vsCodeTransfer = {
      getData: (type: string) =>
        type === 'text/html'
          ? '<div style="color:#ccc"><div># Heading From Code</div><div>Body</div></div>'
          : '# Heading From Code\n\nBody',
      items: [],
      files: [],
    } as unknown as DataTransfer;
    const mdFallback = readBlocksFromWebClipboardData(vsCodeTransfer);
    expect(mdFallback?.detectedMarkdown).toBe(true);
    expect(mdFallback?.blocks).toEqual([
      { id: 'paste_1', type: 'heading', level: 1, text: 'Heading From Code' },
      { id: 'paste_2', type: 'text', text: 'Body' },
    ]);

    // 4. Data URI decoding into File (rejects SVG)
    const decodedFile = decodeDataUriToImageFile(
      'data:image/png;base64,iVBORw0KGgo=',
      'clip',
    );
    expect(decodedFile).not.toBeNull();
    expect(decodedFile?.name).toBe('clip.png');
    expect(decodedFile?.type).toBe('image/png');
    expect(decodedFile?.size).toBeGreaterThan(0);
    expect(
      decodeDataUriToImageFile('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='),
    ).toBeNull();
  });

  it('renders DEditor with history config cleanly in SSR and keeps canvas free of undo/redo buttons', () => {
    expect(typeof globalThis.window).toBe('undefined');
    const doc = buildSampleTextDocument();
    const html = renderToString(
      <DEditor
        document={doc}
        onChange={() => {}}
        history={{ maxEntries: 50, coalesceMs: 500, onStateChange: () => {} }}
      />,
    );

    expect(html).toContain('data-d-editor=""');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('data-block-count="4"');
    expect(html).not.toContain('>Undo<');
    expect(html).not.toContain('>Redo<');

    const disabledHtml = renderToString(<DEditor document={doc} />);
    expect(disabledHtml).not.toContain('tabindex="-1"');
  });

  it('renders formatted Plain text blocks cleanly in SSR for both DEditor and DEditorViewer', () => {
    expect(typeof globalThis.window).toBe('undefined');
    let doc = createEmptyDocument('doc_ssr_formatted');
    doc = insertBlock(
      doc,
      createTextBlock('blk_fmt', 'Bold Italic Under Struck All', [
        { start: 0, end: 4, styles: ['bold'] },
        { start: 5, end: 11, styles: ['italic'] },
        { start: 12, end: 17, styles: ['underline'] },
        { start: 18, end: 24, styles: ['strikethrough'] },
        {
          start: 25,
          end: 28,
          styles: ['bold', 'italic', 'underline', 'strikethrough'],
        },
      ]),
    );

    const editHtml = renderToString(<DEditor document={doc} onChange={() => {}} />);
    expect(editHtml).toContain('data-d-editor-rich-input=""');
    expect(editHtml).toContain('role="textbox"');
    expect(editHtml).toContain('<strong>Bold</strong>');
    expect(editHtml).toContain('<em>Italic</em>');
    expect(editHtml).toContain('<u>Under</u>');
    expect(editHtml).toContain('<s>Struck</s>');
    expect(editHtml).toContain('<strong><em><u><s>All</s></u></em></strong>');
    // Unfocused: formatting buttons & selection menu stay hidden
    expect(editHtml).not.toContain('data-d-editor-selection-menu=');
    expect(editHtml).not.toContain('data-d-editor-format-bold=');

    const viewerHtml = renderToString(<DEditorViewer document={doc} />);
    expect(viewerHtml).toContain('<strong>Bold</strong>');
    expect(viewerHtml).toContain('<em>Italic</em>');
    expect(viewerHtml).toContain('<u>Under</u>');
    expect(viewerHtml).toContain('<s>Struck</s>');
    expect(viewerHtml).toContain('<strong><em><u><s>All</s></u></em></strong>');
    // Strictly read-only: zero interactive controls
    expect(viewerHtml).not.toContain('<textarea');
    expect(viewerHtml).not.toContain('<button');
    expect(viewerHtml).not.toContain('<input');
    expect(viewerHtml).not.toContain('contenteditable');
  });

  it('renders formatted image captions cleanly in SSR for both DEditor and DEditorViewer', () => {
    const doc = insertBlock(
      createEmptyDocument('doc_ssr_img_cap'),
      createImageBlock(
        'blk_img_fmt',
        'https://cdn.example.com/pic.png',
        'Peak',
        'Bold & Italic',
        [
          { start: 0, end: 4, styles: ['bold'] },
          { start: 7, end: 13, styles: ['italic', 'underline'] },
        ],
      ),
    );

    const editHtml = renderToString(<DEditor document={doc} onChange={() => {}} />);
    expect(editHtml).toContain('data-d-editor-image-caption-text="blk_img_fmt"');
    expect(editHtml).toContain('<strong>Bold</strong>');
    expect(editHtml).toContain('<em><u>Italic</u></em>');

    const viewerHtml = renderToString(<DEditorViewer document={doc} />);
    expect(viewerHtml).toContain('data-d-editor-viewer-image-caption="blk_img_fmt"');
    expect(viewerHtml).toContain('<strong>Bold</strong>');
    expect(viewerHtml).toContain('<em><u>Italic</u></em>');
    expect(viewerHtml).not.toContain('contenteditable');
  });

  it('renders slash placeholder hint on empty Plain text without opening the slash combobox during SSR', () => {
    let doc = createEmptyDocument('doc_ssr_slash');
    doc = insertBlock(doc, createTextBlock('blk_empty_text', ''));
    doc = insertBlock(doc, createHeadingBlock('blk_empty_h1', 1, ''));

    const editHtml = renderToString(<DEditor document={doc} onChange={() => {}} />);
    expect(editHtml).toContain('data-placeholder="Press / or plain text"');
    expect(editHtml).toContain('placeholder="Heading 1…"');
    expect(editHtml).toContain('[data-d-editor] input::placeholder,');
    expect(editHtml).toContain('[data-d-editor] textarea::placeholder {');
    expect(editHtml).not.toContain('data-d-editor-slash-menu=');
    expect(editHtml).not.toContain('role="combobox"');

    const viewerHtml = renderToString(<DEditorViewer document={doc} />);
    expect(viewerHtml).not.toContain('data-d-editor-slash-menu=');
    expect(viewerHtml).not.toContain('Press / or plain text');
  });

  it('remains SSR-safe when autoCreateFirstBlock is enabled on an empty document', () => {
    const emptyDoc = createEmptyDocument('doc_ssr_auto_first');
    let changeCount = 0;
    const html = renderToString(
      <DEditor
        document={emptyDoc}
        autoCreateFirstBlock
        onChange={() => {
          changeCount += 1;
        }}
      />,
    );

    expect(changeCount).toBe(0);
    expect(html).toContain('data-document-id="doc_ssr_auto_first"');
    expect(html).toContain('data-d-editor-empty=""');
  });

  it('supports fixed, zero, side, and custom-breakpoint responsive padding props in SSR for both DEditor and DEditorViewer', () => {
    const doc = buildSampleTextDocument();

    const zeroEditHtml = renderToString(
      <DEditor document={doc} onChange={() => {}} padding={0} />,
    );
    expect(zeroEditHtml).toContain('--d-editor-padding-top:0px');
    expect(zeroEditHtml).toContain('--d-editor-padding-bottom:0px');
    expect(zeroEditHtml).toContain('--d-editor-padding-left:0px');
    expect(zeroEditHtml).toContain('--d-editor-padding-right:0px');

    const customResponsiveEditHtml = renderToString(
      <DEditor
        document={doc}
        onChange={() => {}}
        padding={{
          compact: { block: 12, inline: 8 },
          medium: 20,
          wide: { block: 40, inline: 64 },
          extraWide: { block: 48, inline: 112 },
          breakpoints: { medium: 520, wide: 880, extraWide: 1240 },
        }}
      />,
    );
    expect(customResponsiveEditHtml).toContain(
      'data-d-editor-custom-bp="520-880-1240"',
    );
    expect(customResponsiveEditHtml).toContain(
      '@container d-editor (min-width: 520px)',
    );
    expect(customResponsiveEditHtml).toContain(
      '@container d-editor (min-width: 880px)',
    );
    expect(customResponsiveEditHtml).toContain(
      '@container d-editor (min-width: 1240px)',
    );
    expect(customResponsiveEditHtml).toContain(
      '--d-editor-padding-left-wide:64px',
    );
    expect(customResponsiveEditHtml).toContain(
      '--d-editor-padding-left-extra-wide:112px',
    );

    const customViewerHtml = renderToString(
      <DEditorViewer
        document={doc}
        padding={{
          compact: '10px 12px',
          wide: { inline: 56 },
          extraWide: { inline: 104 },
          breakpoints: { medium: 540, wide: 900, extraWide: 1320 },
        }}
      />,
    );
    expect(customViewerHtml).toContain(
      'data-d-editor-custom-bp="540-900-1320"',
    );
    expect(customViewerHtml).toContain(
      '@container d-editor (min-width: 540px)',
    );
    expect(customViewerHtml).toContain(
      '@container d-editor (min-width: 900px)',
    );
    expect(customViewerHtml).toContain(
      '@container d-editor (min-width: 1320px)',
    );
    expect(customViewerHtml).toContain('--d-editor-padding-top-compact:10px');
    expect(customViewerHtml).toContain('--d-editor-padding-left-compact:12px');
    expect(customViewerHtml).toContain('--d-editor-padding-left-wide:56px');
    expect(customViewerHtml).toContain(
      '--d-editor-padding-left-extra-wide:104px',
    );
    expect(customViewerHtml).not.toContain('<button');
    expect(customViewerHtml).not.toContain('<input');
  });

  it('renders full-width images cleanly in SSR for both DEditor and DEditorViewer with top-right toggle only in edit mode', () => {
    let doc = createEmptyDocument('doc_ssr_img_full');
    doc = insertBlock(
      doc,
      createImageBlock(
        'blk_img_default',
        'https://cdn.example.com/normal.jpg',
        'Normal photo',
      ),
    );
    doc = insertBlock(
      doc,
      createImageBlock(
        'blk_img_full',
        'https://cdn.example.com/wide.jpg',
        'Wide panorama',
        'Edge-to-edge view',
        undefined,
        'full',
      ),
    );
    doc = insertBlock(doc, createImageBlock('blk_img_empty', '', ''));

    const editHtml = renderToString(<DEditor document={doc} onChange={() => {}} />);
    expect(editHtml).toContain('data-d-editor-image-frame="blk_img_default"');
    expect(editHtml).toContain('data-d-editor-image-frame="blk_img_full"');
    expect(editHtml).toContain(
      '[data-d-editor] [data-d-editor-block-wrapper][data-image-width="full"] [data-d-editor-insert-after]:not(:disabled)',
    );
    expect(editHtml).toContain('data-image-width="full"');
    expect(editHtml).toContain('data-d-editor-image-width-toggle="blk_img_default"');
    expect(editHtml).toContain('data-d-editor-image-width-toggle="blk_img_full"');
    expect(editHtml).toContain('aria-label="Expand image to full width"');
    expect(editHtml).toContain('aria-label="Reset image width"');
    expect(editHtml).toContain('border-radius:0');
    // Empty placeholder does not render the width toggle button
    expect(editHtml).not.toContain('data-d-editor-image-width-toggle="blk_img_empty"');

    const viewerHtml = renderToString(<DEditorViewer document={doc} />);
    expect(viewerHtml).toContain('data-d-editor-image-frame="blk_img_full"');
    expect(viewerHtml).toContain('data-image-width="full"');
    expect(viewerHtml).toContain('border-radius:0');
    expect(viewerHtml).not.toContain('data-d-editor-image-width-toggle');
    expect(viewerHtml).not.toContain('data-d-editor-insert-after');
    expect(viewerHtml).not.toContain('data-d-editor-insert-slot');
    expect(viewerHtml).not.toContain('<button');
  });

  it('renders Feature blocks cleanly in SSR for DEditor (secondary-color handle, no delete button) and DEditorViewer (full-bleed default, empty feature skipped)', () => {
    let doc = createEmptyDocument('doc_ssr_feature');
    doc = insertBlock(
      doc,
      createFeatureBlock(
        'blk_feat',
        'https://cdn.example.com/hero.jpg',
        'Hero photo',
        'Full-bleed feature caption',
      ),
    );
    doc = insertBlock(doc, createHeadingBlock('blk_h1', 1, 'Story'));

    const editHtml = renderToString(
      <DEditor document={doc} enableFeature onChange={() => {}} />,
    );
    expect(editHtml).toContain('data-block-type="feature"');
    expect(editHtml).toContain('data-d-editor-content="" data-d-editor-flush-top="true"');
    expect(editHtml).toContain('data-d-editor-flush-top-block="true"');
    expect(editHtml).toContain('data-d-editor-insert-flush-top="true"');
    expect(editHtml).toContain('border-start-start-radius: var(--d-editor-border-radius, inherit)');
    expect(editHtml).toContain('data-d-editor-image-frame="blk_feat"');
    expect(editHtml).toContain('data-image-width="full"');
    expect(editHtml).toContain('data-d-editor-drag-handle="blk_feat"');
    expect(editHtml).toContain('--d-editor-secondary-color');
    expect(editHtml).toContain('data-d-editor-image-width-toggle="blk_feat"');
    // Feature block must NOT render a delete button, while normal blocks do
    expect(editHtml).not.toContain('data-d-editor-remove="blk_feat"');
    expect(editHtml).toContain('data-d-editor-remove="blk_h1"');

    const viewerHtml = renderToString(<DEditorViewer document={doc} />);
    expect(viewerHtml).toContain('data-block-type="feature"');
    expect(viewerHtml).toContain('data-d-editor-viewer-content="" data-d-editor-flush-top="true"');
    expect(viewerHtml).toContain('data-d-editor-flush-top-block="true"');
    expect(viewerHtml).toContain('border-start-start-radius: var(--d-editor-border-radius, inherit)');
    expect(viewerHtml).toContain('data-d-editor-image-frame="blk_feat"');
    expect(viewerHtml).toContain('data-image-width="full"');
    expect(viewerHtml).toContain('Full-bleed feature caption');
    expect(viewerHtml).not.toContain('<button');
    expect(viewerHtml).not.toContain('data-d-editor-remove');

    // Narrowed or non-index-0 Feature does NOT collapse top padding
    const narrowedFeatureDoc = insertBlock(
      createEmptyDocument('doc_ssr_narrow_feature'),
      createFeatureBlock(
        'blk_feat_narrow',
        'https://cdn.example.com/hero.jpg',
        'Narrow cover',
        undefined,
        undefined,
        'default',
      ),
    );
    expect(
      renderToString(<DEditor document={narrowedFeatureDoc} onChange={() => {}} />),
    ).not.toContain('data-d-editor-content="" data-d-editor-flush-top="true"');
    expect(
      renderToString(<DEditorViewer document={narrowedFeatureDoc} />),
    ).not.toContain('data-d-editor-viewer-content="" data-d-editor-flush-top="true"');

    // Empty feature placeholder is rendered in DEditor, but skipped in DEditorViewer
    const emptyFeatureDoc = insertBlock(
      createEmptyDocument('doc_ssr_empty_feature'),
      createFeatureBlock('blk_empty_feat'),
    );
    const emptyEditHtml = renderToString(
      <DEditor document={emptyFeatureDoc} enableFeature onChange={() => {}} />,
    );
    expect(emptyEditHtml).toContain('data-d-editor-image-placeholder="blk_empty_feat"');
    expect(emptyEditHtml).not.toContain('data-d-editor-content="" data-d-editor-flush-top="true"');
    expect(emptyEditHtml).not.toContain('data-d-editor-remove="blk_empty_feat"');

    const emptyViewerHtml = renderToString(
      <DEditorViewer document={emptyFeatureDoc} />,
    );
    expect(emptyViewerHtml).not.toContain('blk_empty_feat');
    expect(emptyViewerHtml).not.toContain('No image available.');
  });
});
