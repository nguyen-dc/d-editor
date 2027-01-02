import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_SCHEMA_VERSION,
  DocumentValidationError,
  applyImageCaptionEdit,
  areDocumentsEqual,
  convertTextBlock,
  createBlockFromVariant,
  createEmptyDocument,
  createFeatureBlock,
  createHeadingBlock,
  createImageBlock,
  createTextBlock,
  deserializeDocument,
  duplicateBlock,
  findFeatureBlock,
  generateNextBlockId,
  getEffectiveImageWidth,
  getTextBlockVariant,
  hasFeatureBlock,
  insertBlock,
  insertBlocks,
  isFeatureBlock,
  isImageBlock,
  isImageLikeBlock,
  isTextBlock,
  mergeTextBlockWithPrevious,
  moveBlock,
  parseDocument,
  pasteBlocksAtSelection,
  removeBlock,
  serializeDocument,
  splitTextBlock,
  toggleImageCaptionStyle,
  updateImageBlock,
  updateTextBlockContent,
} from '../../src/core/index.js';

describe('d-editor-web core document serialization and stack operations', () => {
  it('creates an empty v1 document envelope', () => {
    const doc = createEmptyDocument('doc_123');
    expect(doc).toEqual({
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
      id: 'doc_123',
      blocks: [],
    });
  });

  it('rejects empty document id in createEmptyDocument', () => {
    expect(() => createEmptyDocument('')).toThrow(DocumentValidationError);
  });

  it('round-trips text-type blocks with canonical key ordering', () => {
    const input = JSON.stringify({
      blocks: [
        { text: 'Hello Heading', level: 1, type: 'heading', id: 'blk_1' },
        { text: 'Section', level: 2, type: 'heading', id: 'blk_2' },
        { text: 'Body\nLine 2', type: 'text', id: 'blk_3' },
      ],
      id: 'doc_order',
      schemaVersion: 1,
    });

    const doc = deserializeDocument(input);
    const serialized = serializeDocument(doc);

    expect(serialized).toBe(
      '{"schemaVersion":1,"id":"doc_order","blocks":[{"id":"blk_1","type":"heading","level":1,"text":"Hello Heading"},{"id":"blk_2","type":"heading","level":2,"text":"Section"},{"id":"blk_3","type":"text","text":"Body\\nLine 2"}]}',
    );
    expect(deserializeDocument(serialized)).toEqual(doc);
  });

  it('inserts blocks at top, bottom, and between existing items', () => {
    let doc = createEmptyDocument('doc_stack');
    doc = insertBlock(doc, createTextBlock('blk_002', 'Middle'));
    doc = insertBlock(doc, createHeadingBlock('blk_001', 1, 'Top'), 0);
    doc = insertBlock(doc, createHeadingBlock('blk_003', 2, 'Between'), 1);
    doc = insertBlock(doc, createTextBlock('blk_004', 'Bottom'), doc.blocks.length);

    expect(doc.blocks.map((block) => block.id)).toEqual([
      'blk_001',
      'blk_003',
      'blk_002',
      'blk_004',
    ]);
    expect(generateNextBlockId(doc)).toBe('blk_005');
  });

  it('converts freely between Heading (1,2,3) and Plain text while preserving text', () => {
    let doc = createEmptyDocument('doc_convert');
    doc = insertBlock(doc, createHeadingBlock('blk_001', 1, 'Editable copy'));

    doc = convertTextBlock(doc, 'blk_001', 'heading2');
    expect(doc.blocks[0]).toEqual({
      id: 'blk_001',
      type: 'heading',
      level: 2,
      text: 'Editable copy',
    });
    const firstBlock = doc.blocks[0]!;
    expect(isTextBlock(firstBlock)).toBe(true);
    if (isTextBlock(firstBlock)) {
      expect(getTextBlockVariant(firstBlock)).toBe('heading2');
    }

    doc = convertTextBlock(doc, 'blk_001', 'heading3');
    expect(doc.blocks[0]).toEqual({
      id: 'blk_001',
      type: 'heading',
      level: 3,
      text: 'Editable copy',
    });

    doc = convertTextBlock(doc, 'blk_001', 'text');
    expect(doc.blocks[0]).toEqual({
      id: 'blk_001',
      type: 'text',
      text: 'Editable copy',
    });

    doc = convertTextBlock(doc, 'blk_001', 'heading1');
    expect(doc.blocks[0]).toEqual({
      id: 'blk_001',
      type: 'heading',
      level: 1,
      text: 'Editable copy',
    });
  });

  it('updates text content, moves blocks, duplicates blocks, and removes blocks', () => {
    let doc = createEmptyDocument('doc_ops');
    doc = insertBlock(doc, createBlockFromVariant('blk_001', 'heading1', 'One'));
    doc = insertBlock(doc, createBlockFromVariant('blk_002', 'heading2', 'Two'));
    doc = insertBlock(doc, createBlockFromVariant('blk_003', 'text', 'Three'));

    doc = updateTextBlockContent(doc, 'blk_002', 'Updated Two');
    expect(doc.blocks[1]).toEqual({
      id: 'blk_002',
      type: 'heading',
      level: 2,
      text: 'Updated Two',
    });

    const dup = duplicateBlock(doc, 'blk_002');
    expect(dup.duplicatedBlockId).toBe('blk_004');
    expect(dup.document.blocks[2]).toEqual({
      id: 'blk_004',
      type: 'heading',
      level: 2,
      text: 'Updated Two',
    });
    doc = removeBlock(dup.document, 'blk_004');

    doc = moveBlock(doc, 2, 0);
    expect(doc.blocks.map((block) => block.id)).toEqual(['blk_003', 'blk_001', 'blk_002']);

    doc = removeBlock(doc, 'blk_001');
    expect(doc.blocks.map((block) => block.id)).toEqual(['blk_003', 'blk_002']);
  });

  it('rejects malformed JSON strings', () => {
    expect(() => deserializeDocument('{not-valid-json')).toThrow(DocumentValidationError);
  });

  it('rejects non-integer schemaVersion values', () => {
    expect(() =>
      parseDocument({
        schemaVersion: 1.5,
        id: 'doc_float',
        blocks: [],
      }),
    ).toThrow(DocumentValidationError);
  });

  it('rejects unknown properties, invalid heading levels, and duplicate block IDs', () => {
    expect(() =>
      parseDocument({
        schemaVersion: 1,
        id: 'doc_extra_block_key',
        blocks: [{ id: 'blk_1', type: 'text', text: 'hi', extra: 123 }],
      }),
    ).toThrow(DocumentValidationError);

    expect(() =>
      parseDocument({
        schemaVersion: 1,
        id: 'doc_bad_heading',
        blocks: [{ id: 'blk_1', type: 'heading', level: 0, text: 'hi' }],
      }),
    ).toThrow(DocumentValidationError);

    const doc = insertBlock(createEmptyDocument('doc_dup'), createTextBlock('blk_1', 'a'));
    expect(() => insertBlock(doc, createHeadingBlock('blk_1', 1, 'b'))).toThrow(
      DocumentValidationError,
    );

    expect(() =>
      parseDocument({
        schemaVersion: 1,
        id: 'doc_legacy_title',
        blocks: [{ id: 'blk_1', type: 'title', text: 'removed' }],
      }),
    ).toThrow(DocumentValidationError);
  });

  it('creates, updates, round-trips, and guards image blocks with canonical key ordering', () => {
    const raw = JSON.stringify({
      blocks: [
        {
          alt: 'Alpine lake',
          src: 'https://example.com/lake.jpg',
          type: 'image',
          id: 'blk_img_1',
        },
      ],
      id: 'doc_img',
      schemaVersion: 1,
    });

    const parsed = deserializeDocument(raw);
    expect(serializeDocument(parsed)).toBe(
      '{"schemaVersion":1,"id":"doc_img","blocks":[{"id":"blk_img_1","type":"image","src":"https://example.com/lake.jpg","alt":"Alpine lake"}]}',
    );
    expect(isImageBlock(parsed.blocks[0]!)).toBe(true);
    expect(isTextBlock(parsed.blocks[0]!)).toBe(false);

    let doc = createEmptyDocument('doc_img_ops');
    doc = insertBlock(doc, createImageBlock('blk_001'));
    expect(doc.blocks[0]).toEqual({
      id: 'blk_001',
      type: 'image',
      src: '',
      alt: '',
    });

    doc = updateImageBlock(doc, 'blk_001', {
      src: 'https://cdn.example.com/photo.png',
    });
    expect(doc.blocks[0]).toEqual({
      id: 'blk_001',
      type: 'image',
      src: 'https://cdn.example.com/photo.png',
      alt: '',
    });

    doc = updateImageBlock(doc, 'blk_001', { alt: 'Uploaded photo' });
    expect(doc.blocks[0]).toEqual({
      id: 'blk_001',
      type: 'image',
      src: 'https://cdn.example.com/photo.png',
      alt: 'Uploaded photo',
    });

    doc = updateImageBlock(doc, 'blk_001', { caption: 'Golden hour at camp' });
    expect(doc.blocks[0]).toEqual({
      id: 'blk_001',
      type: 'image',
      src: 'https://cdn.example.com/photo.png',
      alt: 'Uploaded photo',
      caption: 'Golden hour at camp',
    });
    expect(serializeDocument(doc)).toBe(
      '{"schemaVersion":1,"id":"doc_img_ops","blocks":[{"id":"blk_001","type":"image","src":"https://cdn.example.com/photo.png","alt":"Uploaded photo","caption":"Golden hour at camp"}]}',
    );

    // Clearing caption omits it from canonical JSON
    doc = updateImageBlock(doc, 'blk_001', { caption: '' });
    expect(doc.blocks[0]).toEqual({
      id: 'blk_001',
      type: 'image',
      src: 'https://cdn.example.com/photo.png',
      alt: 'Uploaded photo',
    });
    expect(serializeDocument(doc)).not.toContain('"caption"');

    expect(() => updateTextBlockContent(doc, 'blk_001', 'nope')).toThrow(
      DocumentValidationError,
    );
    expect(() => convertTextBlock(doc, 'blk_001', 'heading1')).toThrow(
      DocumentValidationError,
    );

    const textDoc = insertBlock(createEmptyDocument('doc_t'), createTextBlock('blk_t', 'hi'));
    expect(() => updateImageBlock(textDoc, 'blk_t', { src: 'https://a.com/x.png' })).toThrow(
      DocumentValidationError,
    );
  });

  it('batch-inserts blocks with fresh IDs and splices pasted blocks cleanly across targets', () => {
    const batch = insertBlocks(
      createEmptyDocument('doc_batch'),
      [
        createHeadingBlock('blk_001', 1, 'Intro'),
        createTextBlock('blk_001', 'Body'),
      ],
      0,
    );
    expect(batch.insertedBlockIds).toEqual(['blk_001', 'blk_002']);
    expect(batch.document.blocks.map((b) => b.id)).toEqual(['blk_001', 'blk_002']);

    // Mid-paragraph multi-paragraph splice
    let doc = insertBlock(createEmptyDocument('doc_splice'), createTextBlock('blk_001', 'Hello world'));
    const mid = pasteBlocksAtSelection(
      doc,
      { kind: 'text', blockId: 'blk_001', selectionStart: 6, selectionEnd: 6 },
      [createTextBlock('p1', 'beautiful'), createTextBlock('p2', 'next ')],
    );
    expect(mid.document.blocks).toEqual([
      { id: 'blk_001', type: 'text', text: 'Hello beautiful' },
      { id: 'blk_002', type: 'text', text: 'next world' },
    ]);
    expect(mid.focusBlockId).toBe('blk_002');
    expect(mid.caretOffset).toBe(5);

    // Heading newline guard splits trailing lines into a text block
    doc = insertBlock(createEmptyDocument('doc_heading_nl'), createHeadingBlock('blk_001', 1, 'Head'));
    const headingNl = pasteBlocksAtSelection(
      doc,
      { kind: 'text', blockId: 'blk_001', selectionStart: 4, selectionEnd: 4 },
      [createTextBlock('p1', 'ing\nBody line')],
    );
    expect(headingNl.document.blocks).toEqual([
      { id: 'blk_001', type: 'heading', level: 1, text: 'Heading' },
      { id: 'blk_002', type: 'text', text: 'Body line' },
    ]);
    expect(headingNl.focusBlockId).toBe('blk_002');
    expect(headingNl.caretOffset).toBe(9);

    // Pasting structural heading into an empty text block replaces it in place
    doc = insertBlock(createEmptyDocument('doc_replace_empty'), createTextBlock('blk_001', ''));
    const replaced = pasteBlocksAtSelection(
      doc,
      { kind: 'text', blockId: 'blk_001', selectionStart: 0, selectionEnd: 0 },
      [createHeadingBlock('old', 2, 'Section')],
      { preserveSingleBlockType: true },
    );
    expect(replaced.document.blocks).toEqual([
      { id: 'blk_001', type: 'heading', level: 2, text: 'Section' },
    ]);

    // Pasting after focused image block inserts immediately after it
    doc = insertBlock(createEmptyDocument('doc_after_img'), createImageBlock('blk_001', 'https://cdn.example.com/a.jpg', 'A'));
    const afterImg = pasteBlocksAtSelection(
      doc,
      { kind: 'block', blockId: 'blk_001' },
      [createTextBlock('p1', 'Caption note')],
    );
    expect(afterImg.document.blocks.map((b) => b.type)).toEqual(['image', 'text']);
    expect(afterImg.focusBlockId).toBe('blk_002');
  });

  it('splits headings and formatted plain text blocks at caret or selection range while preserving marks', () => {
    // 1. Mid-heading split creates a trailing Plain text block while keeping heading level
    let doc = insertBlock(
      createEmptyDocument('doc_split'),
      createHeadingBlock('blk_001', 2, 'Hello World'),
    );
    const headingSplit = splitTextBlock(doc, 'blk_001', 5);
    expect(headingSplit.insertedBlockId).toBe('blk_002');
    expect(headingSplit.document.blocks).toEqual([
      { id: 'blk_001', type: 'heading', level: 2, text: 'Hello' },
      { id: 'blk_002', type: 'text', text: ' World' },
    ]);

    // 2. Mid-word split inside formatted Plain text slices and shifts inline marks accurately
    doc = insertBlock(
      createEmptyDocument('doc_split_marks'),
      createTextBlock('blk_001', 'Hello bold world', [
        { start: 6, end: 10, styles: ['bold', 'italic'] },
        { start: 11, end: 16, styles: ['underline'] },
      ]),
    );
    const markSplit = splitTextBlock(doc, 'blk_001', 8);
    expect(markSplit.insertedBlockId).toBe('blk_002');
    expect(markSplit.document.blocks).toEqual([
      {
        id: 'blk_001',
        type: 'text',
        text: 'Hello bo',
        marks: [{ start: 6, end: 8, styles: ['bold', 'italic'] }],
      },
      {
        id: 'blk_002',
        type: 'text',
        text: 'ld world',
        marks: [
          { start: 0, end: 2, styles: ['bold', 'italic'] },
          { start: 3, end: 8, styles: ['underline'] },
        ],
      },
    ]);

    // 3. Selection range split deletes the highlighted range and splits remaining text/marks
    const rangeSplit = splitTextBlock(doc, 'blk_001', 5, 11);
    expect(rangeSplit.document.blocks).toEqual([
      { id: 'blk_001', type: 'text', text: 'Hello' },
      {
        id: 'blk_002',
        type: 'text',
        text: 'world',
        marks: [{ start: 0, end: 5, styles: ['underline'] }],
      },
    ]);

    // 4. Split at start (0) moves all text & marks into new Plain text block; split at end inserts empty block
    const startSplit = splitTextBlock(doc, 'blk_001', 0);
    expect(startSplit.document.blocks).toEqual([
      { id: 'blk_001', type: 'text', text: '' },
      {
        id: 'blk_002',
        type: 'text',
        text: 'Hello bold world',
        marks: [
          { start: 6, end: 10, styles: ['bold', 'italic'] },
          { start: 11, end: 16, styles: ['underline'] },
        ],
      },
    ]);

    const endSplit = splitTextBlock(doc, 'blk_001', 16);
    expect(endSplit.document.blocks).toEqual([
      doc.blocks[0],
      { id: 'blk_002', type: 'text', text: '' },
    ]);

    // 5. Validation guards reject non-text and missing blocks
    const imgDoc = insertBlock(
      createEmptyDocument('doc_split_img'),
      createImageBlock('blk_img', 'https://cdn.example.com/a.jpg', 'A'),
    );
    expect(() => splitTextBlock(imgDoc, 'blk_img', 0)).toThrow(
      DocumentValidationError,
    );
    expect(() => splitTextBlock(imgDoc, 'blk_missing', 0)).toThrow(
      DocumentValidationError,
    );
  });

  it('merges a text-type block into its previous text-type block while preserving marks and caret seam', () => {
    // 1. Plain text merged into Heading keeps Heading level and returns join caret offset
    let doc = insertBlock(
      createEmptyDocument('doc_merge_heading'),
      createHeadingBlock('blk_001', 1, 'Hello'),
    );
    doc = insertBlock(doc, createTextBlock('blk_002', ' World'));
    const headingMerge = mergeTextBlockWithPrevious(doc, 'blk_002');
    expect(headingMerge.targetBlockId).toBe('blk_001');
    expect(headingMerge.caretOffset).toBe(5);
    expect(headingMerge.document.blocks).toEqual([
      { id: 'blk_001', type: 'heading', level: 1, text: 'Hello World' },
    ]);

    // 2. Two formatted Plain text blocks merge and coalesce adjacent identical marks
    let richDoc = insertBlock(
      createEmptyDocument('doc_merge_marks'),
      createTextBlock('blk_001', 'Alpha bo', [
        { start: 6, end: 8, styles: ['bold'] },
      ]),
    );
    richDoc = insertBlock(
      richDoc,
      createTextBlock('blk_002', 'ld omega', [
        { start: 0, end: 2, styles: ['bold'] },
        { start: 3, end: 8, styles: ['italic'] },
      ]),
    );
    const richMerge = mergeTextBlockWithPrevious(richDoc, 'blk_002');
    expect(richMerge.targetBlockId).toBe('blk_001');
    expect(richMerge.caretOffset).toBe(8);
    expect(richMerge.document.blocks).toEqual([
      {
        id: 'blk_001',
        type: 'text',
        text: 'Alpha bold omega',
        marks: [
          { start: 6, end: 10, styles: ['bold'] },
          { start: 11, end: 16, styles: ['italic'] },
        ],
      },
    ]);

    // 3. Heading merged into Plain text preserves Plain text type and existing marks
    let textHeadingDoc = insertBlock(
      createEmptyDocument('doc_merge_text_heading'),
      createTextBlock('blk_001', 'Intro ', [
        { start: 0, end: 5, styles: ['underline'] },
      ]),
    );
    textHeadingDoc = insertBlock(
      textHeadingDoc,
      createHeadingBlock('blk_002', 2, 'Title'),
    );
    const textHeadingMerge = mergeTextBlockWithPrevious(
      textHeadingDoc,
      'blk_002',
    );
    expect(textHeadingMerge.targetBlockId).toBe('blk_001');
    expect(textHeadingMerge.caretOffset).toBe(6);
    expect(textHeadingMerge.document.blocks).toEqual([
      {
        id: 'blk_001',
        type: 'text',
        text: 'Intro Title',
        marks: [{ start: 0, end: 5, styles: ['underline'] }],
      },
    ]);

    // 4. Rejects first block, non-text block, and block preceded by Image
    expect(() => mergeTextBlockWithPrevious(doc, 'blk_001')).toThrow(
      DocumentValidationError,
    );
    let imgDoc = insertBlock(
      createEmptyDocument('doc_merge_img'),
      createImageBlock('blk_img', 'https://cdn.example.com/a.jpg', 'A'),
    );
    imgDoc = insertBlock(imgDoc, createTextBlock('blk_txt', 'After image'));
    expect(() => mergeTextBlockWithPrevious(imgDoc, 'blk_txt')).toThrow(
      DocumentValidationError,
    );
    expect(() => mergeTextBlockWithPrevious(imgDoc, 'blk_img')).toThrow(
      DocumentValidationError,
    );
  });

  it('supports optional image width ("default" | "full"), omits "default" in canonical JSON, and preserves width across edits & duplication', () => {
    const defaultImg = createImageBlock(
      'blk_img_1',
      'https://cdn.example.com/a.jpg',
      'Default',
      undefined,
      undefined,
      'default',
    );
    expect(defaultImg).toEqual({
      id: 'blk_img_1',
      type: 'image',
      src: 'https://cdn.example.com/a.jpg',
      alt: 'Default',
    });

    const fullImg = createImageBlock(
      'blk_img_2',
      'https://cdn.example.com/b.jpg',
      'Wide',
      'Panorama',
      undefined,
      'full',
    );
    expect(fullImg.width).toBe('full');

    let doc = insertBlock(createEmptyDocument('doc_img_width'), defaultImg);
    doc = insertBlock(doc, fullImg);
    const json = serializeDocument(doc);
    expect(json).not.toContain('"width":"default"');
    expect(json).toContain(
      '"src":"https://cdn.example.com/b.jpg","alt":"Wide","width":"full","caption":"Panorama"',
    );
    expect(deserializeDocument(json)).toEqual(doc);

    // Updating alt, caption, or duplicating preserves width: "full"
    const editedAlt = updateImageBlock(doc, 'blk_img_2', { alt: 'Updated' });
    expect(editedAlt.blocks[1]).toMatchObject({ width: 'full', alt: 'Updated' });

    const editedCaption = applyImageCaptionEdit(
      editedAlt,
      'blk_img_2',
      'New caption',
    );
    expect(editedCaption.blocks[1]).toMatchObject({
      width: 'full',
      caption: 'New caption',
    });

    const styledCaption = toggleImageCaptionStyle(
      editedCaption,
      'blk_img_2',
      'bold',
      0,
      3,
    );
    expect(styledCaption.blocks[1]).toMatchObject({ width: 'full' });

    const dup = duplicateBlock(styledCaption, 'blk_img_2');
    expect(dup.document.blocks[2]).toMatchObject({ width: 'full' });

    // Toggling back to "default" omits width in canonical JSON
    const resetDoc = updateImageBlock(doc, 'blk_img_2', { width: 'default' });
    expect(serializeDocument(resetDoc)).not.toContain('"width"');
    expect(areDocumentsEqual(doc, resetDoc)).toBe(false);

    // Invalid width values are rejected
    expect(() =>
      parseDocument({
        schemaVersion: 1,
        id: 'doc_bad_width',
        blocks: [
          {
            id: 'blk_1',
            type: 'image',
            src: 'https://cdn.example.com/a.jpg',
            alt: 'Bad',
            width: 'wide',
          },
        ],
      }),
    ).toThrow(DocumentValidationError);
  });

  it('supports singleton FeatureBlock defaulting to full width, enforces max-1 invariant, blocks duplication, and downgrades pasted duplicates to ImageBlock', () => {
    const feature = createFeatureBlock(
      'blk_feat',
      'https://cdn.example.com/hero.jpg',
      'Hero cover',
      'Cover caption',
    );
    expect(isFeatureBlock(feature)).toBe(true);
    expect(isImageBlock(feature)).toBe(false);
    expect(isImageLikeBlock(feature)).toBe(true);
    expect(getEffectiveImageWidth(feature)).toBe('full');
    expect(feature).toEqual({
      id: 'blk_feat',
      type: 'feature',
      src: 'https://cdn.example.com/hero.jpg',
      alt: 'Hero cover',
      caption: 'Cover caption',
    });

    let doc = insertBlock(createEmptyDocument('doc_feature_core'), feature);
    doc = insertBlock(doc, createHeadingBlock('blk_h1', 1, 'Headline'));
    expect(hasFeatureBlock(doc)).toBe(true);
    expect(findFeatureBlock(doc)).toEqual(feature);

    // Canonical JSON omits "width" when "full" (the default for feature)
    const fullJson = serializeDocument(doc);
    expect(fullJson).not.toContain('"width"');
    expect(deserializeDocument(fullJson)).toEqual(doc);

    // Narrowing to "default" emits "width":"default" and round-trips cleanly
    const narrowed = updateImageBlock(doc, 'blk_feat', { width: 'default' });
    expect(getEffectiveImageWidth(findFeatureBlock(narrowed)!)).toBe('default');
    const narrowedJson = serializeDocument(narrowed);
    expect(narrowedJson).toContain('"width":"default"');
    expect(deserializeDocument(narrowedJson)).toEqual(narrowed);
    expect(areDocumentsEqual(doc, narrowed)).toBe(false);

    // Caption edits, marks, and rearranging preserve FeatureBlock type
    const captioned = applyImageCaptionEdit(narrowed, 'blk_feat', 'Bold cover');
    const styled = toggleImageCaptionStyle(captioned, 'blk_feat', 'bold', 0, 4);
    expect(styled.blocks[0]?.type).toBe('feature');
    const moved = moveBlock(styled, 0, 1);
    expect(moved.blocks.map((b) => b.id)).toEqual(['blk_h1', 'blk_feat']);

    // Singleton invariant enforced on insertBlock, insertBlocks, parseDocument, and duplicateBlock
    expect(() =>
      insertBlock(doc, createFeatureBlock('blk_feat_2', '', 'Second')),
    ).toThrow(DocumentValidationError);
    expect(() =>
      insertBlocks(doc, [createFeatureBlock('blk_feat_2', '', 'Second')]),
    ).toThrow(DocumentValidationError);
    expect(() => duplicateBlock(doc, 'blk_feat')).toThrow(DocumentValidationError);
    expect(() =>
      parseDocument({
        schemaVersion: 1,
        id: 'doc_dup_feat',
        blocks: [
          { id: 'blk_1', type: 'feature', src: '', alt: '' },
          { id: 'blk_2', type: 'feature', src: '', alt: '' },
        ],
      }),
    ).toThrow(DocumentValidationError);

    // Pasting a FeatureBlock into a document that already has one downgrades it to a full-width ImageBlock
    const pasted = pasteBlocksAtSelection(
      doc,
      { kind: 'block', blockId: 'blk_h1' },
      [createFeatureBlock('paste_feat', 'https://cdn.example.com/other.jpg', 'Other')],
      { preserveSingleBlockType: true },
    );
    expect(pasted.document.blocks).toHaveLength(3);
    expect(pasted.document.blocks[0]?.type).toBe('feature');
    expect(pasted.document.blocks[2]).toMatchObject({
      type: 'image',
      src: 'https://cdn.example.com/other.jpg',
      alt: 'Other',
      width: 'full',
    });
  });
});
