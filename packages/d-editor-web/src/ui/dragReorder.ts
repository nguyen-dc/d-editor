/**
 * Pure vertical drag-and-drop reorder math helpers.
 * SSR-safe with zero DOM or framework dependencies.
 */

/**
 * Given the pointer Y coordinate in container space and each item's vertical
 * layout midpoint, returns the insertion slot index in `[0, midpoints.length]`.
 */
export function computeInsertionIndexFromMidpoints(
  pointerY: number,
  midpoints: readonly number[],
): number {
  for (let i = 0; i < midpoints.length; i += 1) {
    if (pointerY < midpoints[i]!) {
      return i;
    }
  }
  return midpoints.length;
}

/**
 * Converts a drag source index and insertion slot index into the final target
 * index for `moveBlock(doc, fromIndex, toIndex)`, or returns `null` when the
 * drop is a no-op (dropping into the item's own slot).
 */
export function resolveDropTargetIndex(
  fromIndex: number,
  insertionIndex: number,
): number | null {
  if (insertionIndex === fromIndex || insertionIndex === fromIndex + 1) {
    return null;
  }
  return insertionIndex > fromIndex ? insertionIndex - 1 : insertionIndex;
}
