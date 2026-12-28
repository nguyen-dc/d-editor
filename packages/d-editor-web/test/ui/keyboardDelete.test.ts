import { describe, expect, it } from 'vitest';
import {
  createEmptyDocument,
  createHeadingBlock,
  createImageBlock,
  createTextBlock,
  insertBlock,
} from '../../src/core/index.js';
import { resolvePostDeleteFocusTarget } from '../../src/ui/keyboardDelete.js';

describe('keyboard delete focus resolution', () => {
  it('focuses previous block (caret end) on Backspace and next block (caret start) on Delete', () => {
    let doc = createEmptyDocument('doc_kbd_delete');
    doc = insertBlock(doc, createHeadingBlock('blk_001', 1, 'Heading'));
    doc = insertBlock(doc, createImageBlock('blk_002', 'https://example.com/a.png', 'A'));
    doc = insertBlock(doc, createTextBlock('blk_003', 'Body'));

    expect(resolvePostDeleteFocusTarget(doc.blocks, 1, 'previous')).toEqual({
      kind: 'block',
      blockId: 'blk_001',
      caret: 'end',
    });

    expect(resolvePostDeleteFocusTarget(doc.blocks, 1, 'next')).toEqual({
      kind: 'block',
      blockId: 'blk_003',
      caret: 'start',
    });
  });

  it('clamps to first remaining item when going back from index 0', () => {
    let doc = createEmptyDocument('doc_kbd_delete_first');
    doc = insertBlock(doc, createTextBlock('blk_001', ''));
    doc = insertBlock(doc, createTextBlock('blk_002', 'Second'));
    doc = insertBlock(doc, createTextBlock('blk_003', 'Third'));

    expect(resolvePostDeleteFocusTarget(doc.blocks, 0, 'previous')).toEqual({
      kind: 'block',
      blockId: 'blk_002',
      caret: 'end',
    });
  });

  it('clamps to last remaining item when going next from the last block', () => {
    let doc = createEmptyDocument('doc_kbd_delete_last');
    doc = insertBlock(doc, createTextBlock('blk_001', 'First'));
    doc = insertBlock(doc, createTextBlock('blk_002', 'Second'));
    doc = insertBlock(doc, createTextBlock('blk_003', ''));

    expect(resolvePostDeleteFocusTarget(doc.blocks, 2, 'next')).toEqual({
      kind: 'block',
      blockId: 'blk_002',
      caret: 'start',
    });
  });

  it('focuses empty-state insert trigger when deleting the only remaining component', () => {
    let doc = createEmptyDocument('doc_kbd_delete_empty');
    doc = insertBlock(doc, createTextBlock('blk_001', ''));

    expect(resolvePostDeleteFocusTarget(doc.blocks, 0, 'previous')).toEqual({
      kind: 'empty-trigger',
    });
    expect(resolvePostDeleteFocusTarget(doc.blocks, 0, 'next')).toEqual({
      kind: 'empty-trigger',
    });
  });
});
