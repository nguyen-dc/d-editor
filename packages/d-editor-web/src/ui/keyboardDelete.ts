/**
 * Pure focus-resolution helpers for keyboard-triggered block deletion.
 * SSR-safe with zero DOM or framework dependencies.
 */

export type DeleteFocusDirection = 'previous' | 'next';
export type TextCaretPlacement = 'start' | 'end';

export type PostDeleteFocusTarget =
  | { readonly kind: 'empty-trigger' }
  | {
      readonly kind: 'block';
      readonly blockId: string;
      readonly caret: TextCaretPlacement;
    };

/**
 * Resolves which element should receive focus after deleting the block at
 * `deletedIndex` in `blocks`:
 * - When the document becomes empty, focuses the empty-state insert trigger.
 * - `previous` (Backspace / Mac ⌫): focuses the previous remaining block
 *   (clamped to index 0 when deleting the first item) with caret at the end.
 * - `next` (forward Delete / Mac fn+⌫): focuses the next remaining block
 *   (clamped to the last item when deleting the last item) with caret at start.
 */
export function resolvePostDeleteFocusTarget(
  blocks: readonly { readonly id: string }[],
  deletedIndex: number,
  direction: DeleteFocusDirection,
): PostDeleteFocusTarget {
  const remainingCount = blocks.length - 1;
  if (remainingCount <= 0) {
    return { kind: 'empty-trigger' };
  }

  const remainingIndex =
    direction === 'previous'
      ? Math.max(0, deletedIndex - 1)
      : Math.min(remainingCount - 1, deletedIndex);

  const originalIndex =
    remainingIndex >= deletedIndex ? remainingIndex + 1 : remainingIndex;
  const targetBlock = blocks[originalIndex]!;

  return {
    kind: 'block',
    blockId: targetBlock.id,
    caret: direction === 'previous' ? 'end' : 'start',
  };
}
