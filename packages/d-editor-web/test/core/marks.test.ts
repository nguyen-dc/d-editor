import { describe, expect, it } from 'vitest';
import {
  DocumentValidationError,
  applyImageCaptionEdit,
  applyTextBlockEdit,
  applyTextEditWithMarks,
  concatTextRuns,
  convertTextBlock,
  createEmptyDocument,
  createHeadingBlock,
  createImageBlock,
  createTextBlock,
  deserializeDocument,
  getActiveTextStylesAtSelection,
  insertBlock,
  normalizeTextMarks,
  pasteBlocksAtSelection,
  serializeDocument,
  setImageCaptionStyle,
  setStyleInRange,
  setTextBlockStyle,
  sliceTextMarks,
  splitTextWithMarks,
  toggleImageCaptionStyle,
  toggleStylesInRange,
  toggleTextBlockStyle,
  type ImageBlock,
  type TextBlock,
} from '../../src/core/index.js';

describe('d-editor-web inline text marks', () => {
  it('normalizes overlapping, unsorted, and adjacent marks into canonical style order', () => {
    const normalized = normalizeTextMarks(14, [
      { start: 6, end: 12, styles: ['strikethrough', 'italic'] },
      { start: 0, end: 8, styles: ['bold'] },
      { start: 8, end: 10, styles: ['bold'] },
    ]);

    expect(normalized).toEqual([
      { start: 0, end: 6, styles: ['bold'] },
      { start: 6, end: 10, styles: ['bold', 'italic', 'strikethrough'] },
      { start: 10, end: 12, styles: ['italic', 'strikethrough'] },
    ]);
  });

  it('coalesces adjacent identical-style marks and splits text into contiguous segments', () => {
    const normalized = normalizeTextMarks(10, [
      { start: 0, end: 4, styles: ['underline', 'bold'] },
      { start: 4, end: 7, styles: ['bold', 'underline'] },
    ]);
    expect(normalized).toEqual([
      { start: 0, end: 7, styles: ['bold', 'underline'] },
    ]);

    const segments = splitTextWithMarks('HelloWorld', normalized);
    expect(segments).toEqual([
      { text: 'HelloWo', start: 0, end: 7, styles: ['bold', 'underline'] },
      { text: 'rld', start: 7, end: 10, styles: [] },
    ]);
  });

  it('enforces strict cross-field mark bounds on parse and creation', () => {
    expect(() =>
      createTextBlock('blk_1', 'Hi', [{ start: 2, end: 2, styles: ['bold'] }]),
    ).toThrow(DocumentValidationError);

    expect(() =>
      createTextBlock('blk_1', 'Hi', [{ start: 0, end: 3, styles: ['bold'] }]),
    ).toThrow(DocumentValidationError);

    expect(() =>
      deserializeDocument(
        JSON.stringify({
          schemaVersion: 1,
          id: 'doc_bad',
          blocks: [
            {
              id: 'blk_1',
              type: 'text',
              text: 'Hi',
              marks: [{ start: 1, end: 5, styles: ['italic'] }],
            },
          ],
        }),
      ),
    ).toThrow(DocumentValidationError);
  });

  it('omits empty marks in canonical JSON serialization', () => {
    const doc = insertBlock(
      createEmptyDocument('doc_empty_marks'),
      createTextBlock('blk_1', 'Plain', []),
    );
    expect(serializeDocument(doc)).toBe(
      '{"schemaVersion":1,"id":"doc_empty_marks","blocks":[{"id":"blk_1","type":"text","text":"Plain"}]}',
    );
  });

  it('computes active styles at collapsed carets and ranges accurately', () => {
    const text = 'Hello bold italic world';
    const marks = normalizeTextMarks(text.length, [
      { start: 6, end: 17, styles: ['bold'] },
      { start: 11, end: 17, styles: ['italic'] },
    ]);

    // Collapsed caret inherits from preceding char
    expect(getActiveTextStylesAtSelection(text, marks, 0, 0)).toEqual([]);
    expect(getActiveTextStylesAtSelection(text, marks, 6, 6)).toEqual([]);
    expect(getActiveTextStylesAtSelection(text, marks, 7, 7)).toEqual(['bold']);
    expect(getActiveTextStylesAtSelection(text, marks, 17, 17)).toEqual([
      'bold',
      'italic',
    ]);

    // Range requires 100% coverage
    expect(getActiveTextStylesAtSelection(text, marks, 6, 17)).toEqual(['bold']);
    expect(getActiveTextStylesAtSelection(text, marks, 11, 17)).toEqual([
      'bold',
      'italic',
    ]);
    expect(getActiveTextStylesAtSelection(text, marks, 5, 17)).toEqual([]);
  });

  it('toggles and explicitly sets bold/italic/underline/strikethrough on ranges', () => {
    let doc = insertBlock(
      createEmptyDocument('doc_toggle'),
      createTextBlock('blk_1', 'Hello world'),
    );

    doc = toggleTextBlockStyle(doc, 'blk_1', 'bold', 6, 11);
    doc = toggleTextBlockStyle(doc, 'blk_1', 'underline', 6, 11);
    doc = toggleTextBlockStyle(doc, 'blk_1', 'strikethrough', 6, 11);
    expect((doc.blocks[0] as TextBlock).marks).toEqual([
      { start: 6, end: 11, styles: ['bold', 'underline', 'strikethrough'] },
    ]);

    // Partial overlap toggle adds style to entire range first
    doc = toggleTextBlockStyle(doc, 'blk_1', 'bold', 0, 11);
    expect((doc.blocks[0] as TextBlock).marks).toEqual([
      { start: 0, end: 6, styles: ['bold'] },
      { start: 6, end: 11, styles: ['bold', 'underline', 'strikethrough'] },
    ]);

    // Toggling bold across full range now removes bold everywhere
    doc = toggleTextBlockStyle(doc, 'blk_1', 'bold', 0, 11);
    expect((doc.blocks[0] as TextBlock).marks).toEqual([
      { start: 6, end: 11, styles: ['underline', 'strikethrough'] },
    ]);

    // Explicit setStyle clears remaining styles and omits marks field
    doc = setTextBlockStyle(doc, 'blk_1', 'underline', false, 0, 11);
    doc = setTextBlockStyle(doc, 'blk_1', 'strikethrough', false, 0, 11);
    expect((doc.blocks[0] as TextBlock).marks).toBeUndefined();

    // Collapsed range is a no-op
    expect(toggleStylesInRange(11, [], 'italic', 4, 4)).toEqual([]);
    expect(setStyleInRange(11, [], 'italic', true, 4, 4)).toEqual([]);

    // Rejects headings
    const headingDoc = insertBlock(
      createEmptyDocument('doc_h'),
      createHeadingBlock('blk_h', 1, 'Title'),
    );
    expect(() =>
      toggleTextBlockStyle(headingDoc, 'blk_h', 'bold', 0, 5),
    ).toThrow(DocumentValidationError);
  });

  it('shifts, clips, and extends marks cleanly across typing, deletion, repeated chars, and pending styles', () => {
    // 1. Typing at end of bold word inherits bold
    const res1 = applyTextEditWithMarks(
      'Hello bold',
      [{ start: 6, end: 10, styles: ['bold'] }],
      'Hello bold!',
      { caretAfter: 11 },
    );
    expect(res1.marks).toEqual([{ start: 6, end: 11, styles: ['bold'] }]);

    // 2. Typing with explicit pending typing styles overrides boundary inheritance
    const res2 = applyTextEditWithMarks(
      'Hello bold',
      [{ start: 6, end: 10, styles: ['bold'] }],
      'Hello bold!',
      { caretAfter: 11, activeStyles: ['italic'] },
    );
    expect(res2.marks).toEqual([
      { start: 6, end: 10, styles: ['bold'] },
      { start: 10, end: 11, styles: ['italic'] },
    ]);

    // 3. Repeated-character disambiguation using caretAfter
    const res3 = applyTextEditWithMarks(
      'aa',
      [{ start: 1, end: 2, styles: ['bold'] }],
      'aaa',
      { caretAfter: 1, activeStyles: [] },
    );
    expect(res3.marks).toEqual([{ start: 2, end: 3, styles: ['bold'] }]);

    // 4. Deleting across a mark shifts trailing marks cleanly
    const res4 = applyTextEditWithMarks(
      'ab bold end',
      [
        { start: 3, end: 7, styles: ['bold'] },
        { start: 8, end: 11, styles: ['underline'] },
      ],
      'ab end',
      { caretAfter: 3 },
    );
    expect(res4.marks).toEqual([{ start: 3, end: 6, styles: ['underline'] }]);

    // 5. Document-level applyTextBlockEdit with emoji surrogate pairs
    let doc = insertBlock(
      createEmptyDocument('doc_emoji'),
      createTextBlock('blk_1', 'Go 🚀 now', [
        { start: 6, end: 9, styles: ['italic'] },
      ]),
    );
    doc = applyTextBlockEdit(doc, 'blk_1', 'Go 🚀 right now', {
      caretAfter: 12,
      activeStyles: ['bold'],
    });
    expect((doc.blocks[0] as TextBlock).marks).toEqual([
      { start: 6, end: 12, styles: ['bold'] },
      { start: 12, end: 15, styles: ['italic'] },
    ]);
  });

  it('strips inline marks when converting Plain text to Heading and preserves marks across paste/slice', () => {
    let doc = insertBlock(
      createEmptyDocument('doc_conv'),
      createTextBlock('blk_1', 'Hello world', [
        { start: 6, end: 11, styles: ['bold', 'italic'] },
      ]),
    );

    const asHeading = convertTextBlock(doc, 'blk_1', 'heading2');
    expect(asHeading.blocks[0]).toEqual({
      id: 'blk_1',
      type: 'heading',
      level: 2,
      text: 'Hello world',
    });

    // Slicing and concatenating runs preserves marks accurately
    const sliced = sliceTextMarks((doc.blocks[0] as TextBlock).marks, 4, 11);
    expect(sliced).toEqual([{ start: 2, end: 7, styles: ['bold', 'italic'] }]);

    const merged = concatTextRuns([
      { text: 'Pre ', marks: [{ start: 0, end: 3, styles: ['underline'] }] },
      { text: 'Mid', marks: [{ start: 0, end: 3, styles: ['strikethrough'] }] },
    ]);
    expect(merged).toEqual({
      text: 'Pre Mid',
      marks: [
        { start: 0, end: 3, styles: ['underline'] },
        { start: 4, end: 7, styles: ['strikethrough'] },
      ],
    });

    // Inline paste preserves both target and pasted marks
    const pastedBlock = createTextBlock('p1', 'very ', [
      { start: 0, end: 4, styles: ['underline'] },
    ]);
    const pasted = pasteBlocksAtSelection(
      doc,
      { kind: 'text', blockId: 'blk_1', selectionStart: 6, selectionEnd: 6 },
      [pastedBlock],
    );
    expect(pasted.document.blocks[0]).toEqual({
      id: 'blk_1',
      type: 'text',
      text: 'Hello very world',
      marks: [
        { start: 6, end: 10, styles: ['underline'] },
        { start: 11, end: 16, styles: ['bold', 'italic'] },
      ],
    });
  });

  it('supports inline Bold/Italic/Underline/Strikethrough marks on image captions', () => {
    let doc = insertBlock(
      createEmptyDocument('doc_img_cap'),
      createImageBlock(
        'blk_img',
        'https://cdn.example.com/a.png',
        'Photo',
        'Sunset over ridge',
      ),
    );

    doc = toggleImageCaptionStyle(doc, 'blk_img', 'bold', 0, 6);
    doc = toggleImageCaptionStyle(doc, 'blk_img', 'italic', 0, 6);
    doc = setImageCaptionStyle(doc, 'blk_img', 'underline', true, 12, 17);
    doc = toggleImageCaptionStyle(doc, 'blk_img', 'strikethrough', 12, 17);
    expect((doc.blocks[0] as ImageBlock).captionMarks).toEqual([
      { start: 0, end: 6, styles: ['bold', 'italic'] },
      { start: 12, end: 17, styles: ['underline', 'strikethrough'] },
    ]);

    // Typing inside caption shifts marks and applies pending typing styles
    doc = applyImageCaptionEdit(doc, 'blk_img', 'Sunset glow over ridge', {
      caretAfter: 11,
      activeStyles: ['bold'],
    });
    expect((doc.blocks[0] as ImageBlock).captionMarks).toEqual([
      { start: 0, end: 6, styles: ['bold', 'italic'] },
      { start: 6, end: 11, styles: ['bold'] },
      { start: 17, end: 22, styles: ['underline', 'strikethrough'] },
    ]);

    // Clearing caption omits both caption and captionMarks in canonical JSON
    doc = applyImageCaptionEdit(doc, 'blk_img', '');
    expect(doc.blocks[0]).toEqual({
      id: 'blk_img',
      type: 'image',
      src: 'https://cdn.example.com/a.png',
      alt: 'Photo',
    });

    // Rejects captionMarks when caption is unset/empty
    expect(() =>
      createImageBlock('blk_bad', 'https://cdn.example.com/a.png', 'Alt', '', [
        { start: 0, end: 1, styles: ['bold'] },
      ]),
    ).toThrow(DocumentValidationError);
  });
});
