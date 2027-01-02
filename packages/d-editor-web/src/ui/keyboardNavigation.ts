import { isImageLikeBlock, type EditorBlock } from '../core/index.js';

export type ArrowNavigationDirection = 'up' | 'down' | 'left' | 'right';
export type ArrowNavigationSourceField = 'text' | 'block' | 'caption';
export type ArrowNavigationPlacement =
  | 'start'
  | 'end'
  | 'first-line'
  | 'last-line';

export interface ArrowNavigationTarget {
  readonly blockId: string;
  readonly field: ArrowNavigationSourceField;
  readonly placement: ArrowNavigationPlacement;
}

/**
 * Pure logical-line fallback for checking whether `offset` is before the first
 * explicit `\n` character.
 */
export function isOffsetOnFirstLogicalLine(
  text: string,
  offset: number,
): boolean {
  const clamped = Math.max(0, Math.min(offset, text.length));
  return !text.slice(0, clamped).includes('\n');
}

/**
 * Pure logical-line fallback for checking whether `offset` is after the last
 * explicit `\n` character.
 */
export function isOffsetOnLastLogicalLine(
  text: string,
  offset: number,
): boolean {
  const clamped = Math.max(0, Math.min(offset, text.length));
  return !text.slice(clamped).includes('\n');
}

/**
 * Resolves the next focus target when navigating across components via arrow
 * keys, including symmetric stepping through `Image` containers and their
 * inline `caption` fields:
 * - Forward (`down` / `right`): `Prev → Image container → Image caption → Next`
 * - Backward (`up` / `left`): `Next → Image caption → Image container → Prev`
 */
export function resolveAdjacentBlockNavigation(
  blocks: readonly EditorBlock[],
  currentBlockId: string,
  currentField: ArrowNavigationSourceField,
  direction: ArrowNavigationDirection,
): ArrowNavigationTarget | null {
  const currentIndex = blocks.findIndex((block) => block.id === currentBlockId);
  if (currentIndex === -1) {
    return null;
  }

  const currentBlock = blocks[currentIndex]!;
  const isBackward = direction === 'up' || direction === 'left';
  const isVertical = direction === 'up' || direction === 'down';

  if (isImageLikeBlock(currentBlock)) {
    if (currentField === 'block' && !isBackward) {
      return {
        blockId: currentBlock.id,
        field: 'caption',
        placement: isVertical ? 'first-line' : 'start',
      };
    }
    if (currentField === 'caption' && isBackward) {
      return {
        blockId: currentBlock.id,
        field: 'block',
        placement: 'start',
      };
    }
  }

  const adjacentIndex = isBackward ? currentIndex - 1 : currentIndex + 1;
  if (adjacentIndex < 0 || adjacentIndex >= blocks.length) {
    return null;
  }

  const targetBlock = blocks[adjacentIndex]!;
  if (isImageLikeBlock(targetBlock)) {
    if (isBackward) {
      return {
        blockId: targetBlock.id,
        field: 'caption',
        placement: isVertical ? 'last-line' : 'end',
      };
    }
    return {
      blockId: targetBlock.id,
      field: 'block',
      placement: 'start',
    };
  }

  return {
    blockId: targetBlock.id,
    field: 'text',
    placement: isBackward
      ? isVertical
        ? 'last-line'
        : 'end'
      : isVertical
        ? 'first-line'
        : 'start',
  };
}
