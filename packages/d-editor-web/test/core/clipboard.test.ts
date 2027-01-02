import { describe, expect, it } from 'vitest';
import {
  CLIPBOARD_FRAGMENT_VERSION,
  DOCUMENT_SCHEMA_VERSION,
  DocumentValidationError,
  blocksToHtml,
  blocksToPlainText,
  createClipboardFragment,
  createHeadingBlock,
  createImageBlock,
  createTextBlock,
  deserializeClipboardFragment,
  extractClipboardFragmentFromHtml,
  parseHtmlToBlocks,
  parsePlainTextToBlocks,
  serializeClipboardFragment,
  tryDeserializeClipboardFragment,
} from '../../src/core/index.js';

describe('d-editor-web core clipboard codec and parsers', () => {
  it('round-trips canonical ClipboardFragmentV1 JSON and HTML embedding', () => {
    const blocks = [
      createHeadingBlock('blk_001', 1, 'Hello <World>'),
      createTextBlock('blk_002', 'Line 1\nLine 2 & "quotes"'),
      createImageBlock(
        'blk_003',
        'https://cdn.example.com/photo.jpg',
        'Ridge',
        'Morning light',
      ),
    ];

    const fragment = createClipboardFragment(blocks);
    expect(fragment.clipboardVersion).toBe(CLIPBOARD_FRAGMENT_VERSION);
    expect(fragment.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);

    const json = serializeClipboardFragment(fragment);
    expect(deserializeClipboardFragment(json)).toEqual(fragment);

    const html = blocksToHtml(blocks);
    expect(html).toContain('<h1>Hello &lt;World&gt;</h1>');
    expect(html).toContain('<p>Line 1<br>Line 2 &amp; &quot;quotes&quot;</p>');
    expect(html).toContain('<figure><img src="https://cdn.example.com/photo.jpg" alt="Ridge"><figcaption>Morning light</figcaption></figure>');

    const extracted = extractClipboardFragmentFromHtml(html);
    expect(extracted).toEqual(fragment);

    expect(blocksToPlainText(blocks)).toBe(
      'Hello <World>\n\nLine 1\nLine 2 & "quotes"\n\nMorning light',
    );
  });

  it('rejects malformed or empty clipboard fragments', () => {
    expect(() => createClipboardFragment([])).toThrow(DocumentValidationError);
    expect(tryDeserializeClipboardFragment('not json')).toBeNull();
    expect(
      tryDeserializeClipboardFragment(
        JSON.stringify({ clipboardVersion: 2, schemaVersion: 1, blocks: [] }),
      ),
    ).toBeNull();
    expect(
      tryDeserializeClipboardFragment(
        JSON.stringify({
          clipboardVersion: 1,
          schemaVersion: 1,
          blocks: [{ id: 'blk_1', type: 'title', text: 'removed' }],
        }),
      ),
    ).toBeNull();
    expect(extractClipboardFragmentFromHtml('<p>No marker</p>')).toBeNull();
  });

  it('parses Markdown headings and paragraphs while keeping images strictly upload-only', () => {
    const markdown = [
      '# Main Heading',
      '',
      'First line.',
      'Second line in same paragraph.',
      '',
      '## Sub Heading ##',
      '',
      '##### Deep Heading',
      '',
      '```python',
      '# Not a heading inside fenced code',
      'print("ok")',
      '```',
      '',
      '![External](https://example.com/hotlink.png)',
    ].join('\r\n');

    const result = parsePlainTextToBlocks(markdown);
    expect(result.detectedMarkdown).toBe(true);
    expect(result.truncated).toBe(false);
    expect(
      result.blocks.map((b) => ({
        type: b.type,
        level: b.type === 'heading' ? b.level : undefined,
        text: b.type === 'heading' || b.type === 'text' ? b.text : undefined,
      })),
    ).toEqual([
      { type: 'heading', level: 1, text: 'Main Heading' },
      { type: 'text', level: undefined, text: 'First line.\nSecond line in same paragraph.' },
      { type: 'heading', level: 2, text: 'Sub Heading' },
      { type: 'heading', level: 3, text: 'Deep Heading' },
      {
        type: 'text',
        level: undefined,
        text: '```python\n# Not a heading inside fenced code\nprint("ok")\n```',
      },
      {
        type: 'text',
        level: undefined,
        text: '![External](https://example.com/hotlink.png)',
      },
    ]);
  });

  it('supports plain-text-only bypass (enableMarkdown: false) and maxBlocks truncation', () => {
    const raw = '# Literal Hash\n\nParagraph 2\n\nParagraph 3';
    const plain = parsePlainTextToBlocks(raw, { enableMarkdown: false, maxBlocks: 2 });
    expect(plain.detectedMarkdown).toBe(false);
    expect(plain.truncated).toBe(true);
    expect(plain.blocks).toEqual([
      { id: 'paste_1', type: 'text', text: '# Literal Hash' },
      { id: 'paste_2', type: 'text', text: 'Paragraph 2' },
    ]);
  });

  it('parses Google Docs, Word CF_HTML, lists, tables, and <pre> cleanly', () => {
    const googleDocsHtml =
      '<b style="font-weight:normal;"><h1><span>Title</span></h1><p><span>Hello <b>world</b>&nbsp;&mdash; ok</span></p><ul><li><p>First</p></li><li><p>Second</p></li></ul></b>';
    const docsRes = parseHtmlToBlocks(googleDocsHtml);
    expect(docsRes.hasStructuredHtml).toBe(true);
    expect(docsRes.fromEditorFragment).toBe(false);
    expect(docsRes.blocks).toEqual([
      { id: 'paste_1', type: 'heading', level: 1, text: 'Title' },
      {
        id: 'paste_2',
        type: 'text',
        text: 'Hello world \u2014 ok',
        marks: [{ start: 6, end: 11, styles: ['bold'] }],
      },
      { id: 'paste_3', type: 'text', text: '\u2022 First\n\u2022 Second' },
    ]);

    const wordHtml =
      '<html><head><style>.a{color:red}</style></head><body>Junk<!--StartFragment--><h4>Deep</h4><script>evil()</script><div hidden>Nope</div><p>Line 1<br>Line 2<o:p></o:p></p><pre>  code()\n    indent()</pre><!--EndFragment-->Tail</body></html>';
    const wordRes = parseHtmlToBlocks(wordHtml);
    expect(wordRes.blocks).toEqual([
      { id: 'paste_1', type: 'heading', level: 3, text: 'Deep' },
      { id: 'paste_2', type: 'text', text: 'Line 1\nLine 2' },
      { id: 'paste_3', type: 'text', text: '  code()\n    indent()' },
    ]);

    const tableHtml =
      '<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>';
    expect(parseHtmlToBlocks(tableHtml).blocks).toEqual([
      { id: 'paste_1', type: 'text', text: 'A | B\n1 | 2' },
    ]);
  });

  it('enforces strictly upload-only policy for pasted HTML images and rejects trackers/XSS', () => {
    const html = [
      '<p>Intro</p>',
      '<img src="https://pixel.example.com/t.gif" width="1" height="1">',
      '<img src="javascript:alert(1)" alt="bad">',
      '<img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" alt="svg">',
      '<img src="data:image/png;base64,iVBORw0KGgo=" alt="Data Shot">',
      '<figure><img src="https://cdn.example.com/pic.png" alt="Remote"><figcaption>Caption text</figcaption></figure>',
    ].join('');

    // Default (strictly upload-only, neither data-URI upload nor remote import enabled)
    const stripped = parseHtmlToBlocks(html);
    expect(stripped.blocks).toEqual([{ id: 'paste_1', type: 'text', text: 'Intro' }]);
    expect(stripped.pendingImages).toEqual([]);
    expect(stripped.skippedImageCount).toBe(2);

    // Data-URI upload enabled, remote import still disabled
    const dataOnly = parseHtmlToBlocks(html, {
      allowDataUriImageUpload: true,
      allowRemoteImageImport: false,
    });
    expect(dataOnly.blocks).toEqual([
      { id: 'paste_1', type: 'text', text: 'Intro' },
      { id: 'paste_2', type: 'image', src: '', alt: 'Data Shot' },
    ]);
    expect(dataOnly.pendingImages).toEqual([
      {
        blockIndex: 1,
        kind: 'data-uri',
        source: 'data:image/png;base64,iVBORw0KGgo=',
        alt: 'Data Shot',
      },
    ]);
    expect(dataOnly.skippedImageCount).toBe(1);

    // Both enabled: emits empty src placeholders + pendingImages metadata
    const both = parseHtmlToBlocks(html, {
      allowDataUriImageUpload: true,
      allowRemoteImageImport: true,
    });
    expect(both.blocks).toEqual([
      { id: 'paste_1', type: 'text', text: 'Intro' },
      { id: 'paste_2', type: 'image', src: '', alt: 'Data Shot' },
      {
        id: 'paste_3',
        type: 'image',
        src: '',
        alt: 'Remote',
        caption: 'Caption text',
      },
    ]);
    expect(both.pendingImages).toEqual([
      {
        blockIndex: 1,
        kind: 'data-uri',
        source: 'data:image/png;base64,iVBORw0KGgo=',
        alt: 'Data Shot',
      },
      {
        blockIndex: 2,
        kind: 'remote-url',
        source: 'https://cdn.example.com/pic.png',
        alt: 'Remote',
        caption: 'Caption text',
      },
    ]);
    expect(both.skippedImageCount).toBe(0);
  });

  it('prefers lossless embedded d-editor fragment inside parseHtmlToBlocks', () => {
    const blocks = [
      createImageBlock('blk_1', 'https://cdn.example.com/own.jpg', 'Own', 'Cap'),
    ];
    const html = blocksToHtml(blocks);
    const parsed = parseHtmlToBlocks(html);
    expect(parsed.fromEditorFragment).toBe(true);
    expect(parsed.blocks).toEqual(blocks);
    expect(parsed.pendingImages).toEqual([]);
    expect(parsed.skippedImageCount).toBe(0);
  });

  it('exports and imports bold, italic, underline, and strikethrough inline HTML marks', () => {
    const formatted = createTextBlock('blk_fmt', 'Bold italic under struck', [
      { start: 0, end: 4, styles: ['bold'] },
      { start: 5, end: 11, styles: ['bold', 'italic'] },
      { start: 12, end: 17, styles: ['underline'] },
      { start: 18, end: 24, styles: ['strikethrough'] },
    ]);
    const html = blocksToHtml([formatted]);
    expect(html).toContain(
      '<p><strong>Bold</strong> <strong><em>italic</em></strong> <u>under</u> <s>struck</s></p>',
    );

    const parsedExternal = parseHtmlToBlocks(
      '<h1><strong>Heading Stays Plain</strong></h1><p><strong>B</strong> <em>I</em> <u>U</u> <del>S</del> <span style="font-weight:700;font-style:italic;text-decoration:underline line-through;">ALL</span> <b style="font-weight:normal;">Plain</b></p>',
    );
    expect(parsedExternal.hasStructuredHtml).toBe(true);
    expect(parsedExternal.blocks).toEqual([
      { id: 'paste_1', type: 'heading', level: 1, text: 'Heading Stays Plain' },
      {
        id: 'paste_2',
        type: 'text',
        text: 'B I U S ALL Plain',
        marks: [
          { start: 0, end: 1, styles: ['bold'] },
          { start: 2, end: 3, styles: ['italic'] },
          { start: 4, end: 5, styles: ['underline'] },
          { start: 6, end: 7, styles: ['strikethrough'] },
          {
            start: 8,
            end: 11,
            styles: ['bold', 'italic', 'underline', 'strikethrough'],
          },
        ],
      },
    ]);
  });
});
