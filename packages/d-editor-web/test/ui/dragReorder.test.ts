import { describe, expect, it } from 'vitest';
import {
  createEmptyDocument,
  createHeadingBlock,
  createImageBlock,
  createTextBlock,
  createTitleBlock,
  insertBlock,
  moveBlock,
} from '../../src/core/index.js';
import {
  computeInsertionIndexFromMidpoints,
  resolveDropTargetIndex,
} from '../../src/ui/dragReorder.js';

describe('drag-and-drop reorder helpers', () => {
  const midpoints = [20, 74, 128, 190];

  it('resolves insertion index from layout midpoints across top, middle, and bottom', () => {
    expect(computeInsertionIndexFromMidpoints(-10, midpoints)).toBe(0);
    expect(computeInsertionIndexFromMidpoints(19.9, midpoints)).toBe(0);
    expect(computeInsertionIndexFromMidpoints(20, midpoints)).toBe(1);
    expect(computeInsertionIndexFromMidpoints(73.9, midpoints)).toBe(1);
    expect(computeInsertionIndexFromMidpoints(74, midpoints)).toBe(2);
    expect(computeInsertionIndexFromMidpoints(128, midpoints)).toBe(3);
    expect(computeInsertionIndexFromMidpoints(190, midpoints)).toBe(4);
    expect(computeInsertionIndexFromMidpoints(500, midpoints)).toBe(4);
  });

  it('skips no-op drops on the dragged item own slots', () => {
    expect(resolveDropTargetIndex(0, 0)).toBeNull();
    expect(resolveDropTargetIndex(0, 1)).toBeNull();
    expect(resolveDropTargetIndex(2, 2)).toBeNull();
    expect(resolveDropTargetIndex(2, 3)).toBeNull();
  });

  it('maps downward and upward drops to exact moveBlock target indices', () => {
    let doc = createEmptyDocument('doc_drag_math');
    doc = insertBlock(doc, createTitleBlock('blk_001', 'Title'));
    doc = insertBlock(doc, createHeadingBlock('blk_002', 1, 'Heading'));
    doc = insertBlock(doc, createTextBlock('blk_003', 'Body'));
    doc = insertBlock(doc, createImageBlock('blk_004', 'https://example.com/a.png', 'Photo'));

    // Drag first item (0) below last item (insertionIndex = 4 -> targetIndex = 3)
    const downTarget = resolveDropTargetIndex(0, 4);
    expect(downTarget).toBe(3);
    const afterDown = moveBlock(doc, 0, downTarget!);
    expect(afterDown.blocks.map((b) => b.id)).toEqual([
      'blk_002',
      'blk_003',
      'blk_004',
      'blk_001',
    ]);

    // Drag last item (3) to top (insertionIndex = 0 -> targetIndex = 0)
    const upTarget = resolveDropTargetIndex(3, 0);
    expect(upTarget).toBe(0);
    const afterUp = moveBlock(afterDown, 3, upTarget!);
    expect(afterUp.blocks.map((b) => b.id)).toEqual([
      'blk_001',
      'blk_002',
      'blk_003',
      'blk_004',
    ]);

    // Drag item 2 between item 0 and item 1 (insertionIndex = 1 -> targetIndex = 1)
    const midTarget = resolveDropTargetIndex(2, 1);
    expect(midTarget).toBe(1);
    const afterMid = moveBlock(doc, 2, midTarget!);
    expect(afterMid.blocks.map((b) => b.id)).toEqual([
      'blk_001',
      'blk_003',
      'blk_002',
      'blk_004',
    ]);
  });
});
