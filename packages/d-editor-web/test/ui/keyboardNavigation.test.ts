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
  isOffsetOnFirstLogicalLine,
  isOffsetOnLastLogicalLine,
  resolveAdjacentBlockNavigation,
} from '../../src/ui/keyboardNavigation.js';

describe('keyboard arrow navigation helpers', () => {
  const doc = (() => {
    let d = createEmptyDocument('doc_arrow_nav');
    d = insertBlock(d, createHeadingBlock('blk_h1', 1, 'Title'));
    d = insertBlock(d, createTextBlock('blk_t1', 'First\nSecond'));
    d = insertBlock(
      d,
      createImageBlock('blk_img', 'https://cdn.example.com/a.jpg', 'Photo', 'Cap'),
    );
    d = insertBlock(d, createTextBlock('blk_t2', 'After image'));
    return d;
  })();

  it('resolves symmetric forward and backward traversal across text, image container, and image caption', () => {
    // Forward with ArrowDown: H1 -> Text 1 -> Image container -> Image caption -> Text 2 -> null
    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_h1', 'text', 'down'),
    ).toEqual({ blockId: 'blk_t1', field: 'text', placement: 'first-line' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_t1', 'text', 'down'),
    ).toEqual({ blockId: 'blk_img', field: 'block', placement: 'start' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_img', 'block', 'down'),
    ).toEqual({ blockId: 'blk_img', field: 'caption', placement: 'first-line' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_img', 'caption', 'down'),
    ).toEqual({ blockId: 'blk_t2', field: 'text', placement: 'first-line' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_t2', 'text', 'down'),
    ).toBeNull();

    // Backward with ArrowUp: Text 2 -> Image caption -> Image container -> Text 1 -> H1 -> null
    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_t2', 'text', 'up'),
    ).toEqual({ blockId: 'blk_img', field: 'caption', placement: 'last-line' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_img', 'caption', 'up'),
    ).toEqual({ blockId: 'blk_img', field: 'block', placement: 'start' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_img', 'block', 'up'),
    ).toEqual({ blockId: 'blk_t1', field: 'text', placement: 'last-line' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_t1', 'text', 'up'),
    ).toEqual({ blockId: 'blk_h1', field: 'text', placement: 'last-line' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_h1', 'text', 'up'),
    ).toBeNull();
  });

  it('uses start/end placements for ArrowRight and ArrowLeft across text, image, and caption', () => {
    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_h1', 'text', 'right'),
    ).toEqual({ blockId: 'blk_t1', field: 'text', placement: 'start' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_img', 'block', 'right'),
    ).toEqual({ blockId: 'blk_img', field: 'caption', placement: 'start' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_img', 'caption', 'right'),
    ).toEqual({ blockId: 'blk_t2', field: 'text', placement: 'start' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_t2', 'text', 'left'),
    ).toEqual({ blockId: 'blk_img', field: 'caption', placement: 'end' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_img', 'caption', 'left'),
    ).toEqual({ blockId: 'blk_img', field: 'block', placement: 'start' });

    expect(
      resolveAdjacentBlockNavigation(doc.blocks, 'blk_img', 'block', 'left'),
    ).toEqual({ blockId: 'blk_t1', field: 'text', placement: 'end' });
  });

  it('handles consecutive image blocks and last-block image container stepping cleanly', () => {
    let imgDoc = createEmptyDocument('doc_two_imgs');
    imgDoc = insertBlock(imgDoc, createImageBlock('img_1', '', 'One'));
    imgDoc = insertBlock(imgDoc, createImageBlock('img_2', '', 'Two'));

    expect(
      resolveAdjacentBlockNavigation(imgDoc.blocks, 'img_1', 'caption', 'down'),
    ).toEqual({ blockId: 'img_2', field: 'block', placement: 'start' });
    expect(
      resolveAdjacentBlockNavigation(imgDoc.blocks, 'img_2', 'block', 'up'),
    ).toEqual({ blockId: 'img_1', field: 'caption', placement: 'last-line' });
    // Even on the last image block, ArrowDown from container still enters its caption
    expect(
      resolveAdjacentBlockNavigation(imgDoc.blocks, 'img_2', 'block', 'down'),
    ).toEqual({ blockId: 'img_2', field: 'caption', placement: 'first-line' });
    expect(
      resolveAdjacentBlockNavigation(imgDoc.blocks, 'img_2', 'caption', 'down'),
    ).toBeNull();
  });

  it('evaluates logical first-line and last-line boundaries including trailing newlines', () => {
    expect(isOffsetOnFirstLogicalLine('', 0)).toBe(true);
    expect(isOffsetOnLastLogicalLine('', 0)).toBe(true);

    expect(isOffsetOnFirstLogicalLine('Alpha\nBeta\nGamma', 0)).toBe(true);
    expect(isOffsetOnFirstLogicalLine('Alpha\nBeta\nGamma', 5)).toBe(true);
    expect(isOffsetOnFirstLogicalLine('Alpha\nBeta\nGamma', 6)).toBe(false);

    expect(isOffsetOnLastLogicalLine('Alpha\nBeta\nGamma', 5)).toBe(false);
    expect(isOffsetOnLastLogicalLine('Alpha\nBeta\nGamma', 10)).toBe(false);
    expect(isOffsetOnLastLogicalLine('Alpha\nBeta\nGamma', 11)).toBe(true);
    expect(isOffsetOnLastLogicalLine('Alpha\nBeta\nGamma', 16)).toBe(true);

    expect(isOffsetOnLastLogicalLine('Line\n', 4)).toBe(false);
    expect(isOffsetOnLastLogicalLine('Line\n', 5)).toBe(true);
  });

  it('steps symmetrically through Feature blocks and their captions just like Image blocks', () => {
    let featDoc = createEmptyDocument('doc_feat_nav');
    featDoc = insertBlock(
      featDoc,
      createFeatureBlock('blk_feat', 'https://cdn.example.com/hero.jpg', 'Hero', 'Cap'),
    );
    featDoc = insertBlock(featDoc, createTextBlock('blk_t1', 'Intro'));

    expect(
      resolveAdjacentBlockNavigation(featDoc.blocks, 'blk_feat', 'block', 'down'),
    ).toEqual({ blockId: 'blk_feat', field: 'caption', placement: 'first-line' });
    expect(
      resolveAdjacentBlockNavigation(featDoc.blocks, 'blk_feat', 'caption', 'down'),
    ).toEqual({ blockId: 'blk_t1', field: 'text', placement: 'first-line' });
    expect(
      resolveAdjacentBlockNavigation(featDoc.blocks, 'blk_t1', 'text', 'up'),
    ).toEqual({ blockId: 'blk_feat', field: 'caption', placement: 'last-line' });
    expect(
      resolveAdjacentBlockNavigation(featDoc.blocks, 'blk_feat', 'caption', 'up'),
    ).toEqual({ blockId: 'blk_feat', field: 'block', placement: 'start' });
  });
});
