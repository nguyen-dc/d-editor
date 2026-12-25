import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_SCHEMA_VERSION,
  DocumentValidationError,
  convertTextBlock,
  createBlockFromVariant,
  createEmptyDocument,
  createHeadingBlock,
  createImageBlock,
  createTextBlock,
  createTitleBlock,
  deserializeDocument,
  generateNextBlockId,
  getTextBlockVariant,
  insertBlock,
  isImageBlock,
  isTextBlock,
  moveBlock,
  parseDocument,
  removeBlock,
  serializeDocument,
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
        { text: 'Hello Title', type: 'title', id: 'blk_1' },
        { text: 'Section', level: 2, type: 'heading', id: 'blk_2' },
        { text: 'Body\nLine 2', type: 'text', id: 'blk_3' },
      ],
      id: 'doc_order',
      schemaVersion: 1,
    });

    const doc = deserializeDocument(input);
    const serialized = serializeDocument(doc);

    expect(serialized).toBe(
      '{"schemaVersion":1,"id":"doc_order","blocks":[{"id":"blk_1","type":"title","text":"Hello Title"},{"id":"blk_2","type":"heading","level":2,"text":"Section"},{"id":"blk_3","type":"text","text":"Body\\nLine 2"}]}',
    );
    expect(deserializeDocument(serialized)).toEqual(doc);
  });

  it('inserts blocks at top, bottom, and between existing items', () => {
    let doc = createEmptyDocument('doc_stack');
    doc = insertBlock(doc, createTextBlock('blk_002', 'Middle'));
    doc = insertBlock(doc, createTitleBlock('blk_001', 'Top'), 0);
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

  it('converts freely between Title, Heading (1,2,3), and Plain text while preserving text', () => {
    let doc = createEmptyDocument('doc_convert');
    doc = insertBlock(doc, createTitleBlock('blk_001', 'Editable copy'));

    doc = convertTextBlock(doc, 'blk_001', 'heading1');
    expect(doc.blocks[0]).toEqual({
      id: 'blk_001',
      type: 'heading',
      level: 1,
      text: 'Editable copy',
    });
    const firstBlock = doc.blocks[0]!;
    expect(isTextBlock(firstBlock)).toBe(true);
    if (isTextBlock(firstBlock)) {
      expect(getTextBlockVariant(firstBlock)).toBe('heading1');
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

    doc = convertTextBlock(doc, 'blk_001', 'title');
    expect(doc.blocks[0]).toEqual({
      id: 'blk_001',
      type: 'title',
      text: 'Editable copy',
    });
  });

  it('updates text content, moves blocks, and removes blocks', () => {
    let doc = createEmptyDocument('doc_ops');
    doc = insertBlock(doc, createBlockFromVariant('blk_001', 'title', 'One'));
    doc = insertBlock(doc, createBlockFromVariant('blk_002', 'heading2', 'Two'));
    doc = insertBlock(doc, createBlockFromVariant('blk_003', 'text', 'Three'));

    doc = updateTextBlockContent(doc, 'blk_002', 'Updated Two');
    expect(doc.blocks[1]).toEqual({
      id: 'blk_002',
      type: 'heading',
      level: 2,
      text: 'Updated Two',
    });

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
    expect(() => insertBlock(doc, createTitleBlock('blk_1', 'b'))).toThrow(
      DocumentValidationError,
    );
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
    expect(() => convertTextBlock(doc, 'blk_001', 'title')).toThrow(
      DocumentValidationError,
    );

    const textDoc = insertBlock(createEmptyDocument('doc_t'), createTextBlock('blk_t', 'hi'));
    expect(() => updateImageBlock(textDoc, 'blk_t', { src: 'https://a.com/x.png' })).toThrow(
      DocumentValidationError,
    );
  });
});
