import type { HistoryStatus } from '../core/index.js';

export type HistoryShortcutAction = 'undo' | 'redo' | null;

export type HistoryCoalesceKind =
  | 'text'
  | 'slash'
  | 'image-alt'
  | 'image-caption'
  | 'paste-upload';

export interface HistoryShortcutEventLike {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly isComposing?: boolean;
}

export interface DEditorHistoryConfig {
  /**
   * Enable built-in Undo/Redo history and keyboard shortcuts (`Cmd/Ctrl+Z`,
   * `Cmd/Ctrl+Shift+Z`, `Ctrl+Y`). Defaults to `true`.
   */
  readonly enabled?: boolean;
  /**
   * Maximum number of undo steps retained. Defaults to `100`.
   */
  readonly maxEntries?: number;
  /**
   * Time window in milliseconds for coalescing consecutive edits to the same
   * block/field into one undo step. Defaults to `750`.
   */
  readonly coalesceMs?: number;
  /**
   * Called whenever `canUndo`, `canRedo`, `undoDepth`, or `redoDepth` changes.
   */
  readonly onStateChange?: (state: HistoryStatus) => void;
}

export interface DEditorHandle {
  /**
   * Undoes the most recent edit, returning `true` if the document changed.
   */
  undo(): boolean;
  /**
   * Redoes the most recently undone edit, returning `true` if the document changed.
   */
  redo(): boolean;
  /**
   * Clears both the undo and redo stacks while keeping the current document.
   */
  clearHistory(): void;
  /**
   * Returns the current undo/redo availability and stack depths.
   */
  getHistoryState(): HistoryStatus;
}

/**
 * Resolves a keyboard shortcut event into `'undo'`, `'redo'`, or `null`.
 * Ignores events while IME composition is active or when Alt is held.
 */
export function resolveHistoryShortcutAction(
  event: HistoryShortcutEventLike,
): HistoryShortcutAction {
  if (event.isComposing || event.altKey) {
    return null;
  }
  const key = event.key.toLowerCase();
  if ((event.metaKey || event.ctrlKey) && key === 'z') {
    return event.shiftKey ? 'redo' : 'undo';
  }
  if (event.ctrlKey && !event.metaKey && !event.shiftKey && key === 'y') {
    return 'redo';
  }
  return null;
}

/**
 * Resolves a browser `beforeinput` `inputType` into `'undo'`, `'redo'`, or `null`.
 */
export function resolveHistoryBeforeInputAction(
  inputType: string | null | undefined,
): HistoryShortcutAction {
  if (inputType === 'historyUndo') {
    return 'undo';
  }
  if (inputType === 'historyRedo') {
    return 'redo';
  }
  return null;
}

/**
 * Builds a deterministic coalescing key for a given edit kind and block ID.
 */
export function getHistoryCoalesceKey(
  kind: HistoryCoalesceKind,
  blockId: string,
): string {
  return `${kind}:${blockId}`;
}

/**
 * Returns `true` when two [HistoryStatus] snapshots have identical values.
 */
export function areHistoryStatusesEqual(
  a: HistoryStatus,
  b: HistoryStatus,
): boolean {
  return (
    a.canUndo === b.canUndo &&
    a.canRedo === b.canRedo &&
    a.undoDepth === b.undoDepth &&
    a.redoDepth === b.redoDepth
  );
}
