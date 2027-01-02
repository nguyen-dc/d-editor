import {
  DocumentValidationError,
  parseDocument,
  type DocumentEnvelopeV1,
  type EditorBlock,
} from './document.js';
import { areTextMarksEqual } from './marks.js';

export const DEFAULT_HISTORY_MAX_ENTRIES = 100 as const;
export const DEFAULT_HISTORY_COALESCE_MS = 750 as const;

export const HISTORY_SELECTION_FIELDS = ['text', 'alt', 'caption', 'block'] as const;
export type HistorySelectionField = (typeof HISTORY_SELECTION_FIELDS)[number];

const VALID_SELECTION_FIELDS = new Set<string>(HISTORY_SELECTION_FIELDS);

export interface HistorySelection {
  readonly blockId: string | null;
  readonly field: HistorySelectionField | null;
  readonly caretOffset: number | null;
}

export interface HistoryEntry {
  readonly document: DocumentEnvelopeV1;
  readonly selection: HistorySelection | null;
  readonly coalesceKey: string | null;
  readonly timestampMs: number;
}

export interface DocumentHistoryState {
  readonly past: readonly HistoryEntry[];
  readonly present: HistoryEntry;
  readonly future: readonly HistoryEntry[];
  readonly maxEntries: number;
  readonly coalesceMs: number;
}

export interface CreateDocumentHistoryOptions {
  readonly maxEntries?: number;
  readonly coalesceMs?: number;
  readonly selection?: HistorySelection | null;
}

export interface RecordHistoryChangeOptions {
  readonly coalesceKey?: string | null;
  readonly timestampMs?: number;
  readonly selectionBefore?: HistorySelection | null;
  readonly selectionAfter?: HistorySelection | null;
  readonly forceNewEntry?: boolean;
}

export interface ReplaceHistoryPresentOptions {
  readonly selection?: HistorySelection | null;
  readonly coalesceKey?: string | null;
  readonly timestampMs?: number;
}

export interface ClearDocumentHistoryOptions {
  readonly document?: DocumentEnvelopeV1;
  readonly selection?: HistorySelection | null;
  readonly maxEntries?: number;
  readonly coalesceMs?: number;
}

export interface UpdateHistoryConfigOptions {
  readonly maxEntries?: number;
  readonly coalesceMs?: number;
}

export interface HistoryTransitionResult {
  readonly state: DocumentHistoryState;
  readonly document: DocumentEnvelopeV1;
  readonly selection: HistorySelection | null;
  readonly changed: boolean;
}

export interface HistoryStatus {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undoDepth: number;
  readonly redoDepth: number;
}

function assertMaxEntries(value: number): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new DocumentValidationError('"maxEntries" must be an integer >= 1.');
  }
  return value;
}

function assertCoalesceMs(value: number): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new DocumentValidationError('"coalesceMs" must be an integer >= 0.');
  }
  return value;
}

function assertTimestampMs(value: number): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new DocumentValidationError('"timestampMs" must be an integer >= 0.');
  }
  return value;
}

function normalizeCoalesceKey(value: string | null | undefined): string | null {
  if (value === undefined || value === null || value.length === 0) {
    return null;
  }
  return value;
}

export function normalizeHistorySelection(
  selection: HistorySelection | null | undefined,
): HistorySelection | null {
  if (selection === undefined || selection === null) {
    return null;
  }
  const blockId = selection.blockId;
  if (blockId === null) {
    return Object.freeze({
      blockId: null,
      field: null,
      caretOffset: null,
    });
  }
  if (typeof blockId !== 'string' || blockId.length === 0) {
    throw new DocumentValidationError(
      '"selection.blockId" must be null or a non-empty string.',
    );
  }
  const field = selection.field;
  if (field !== null && !VALID_SELECTION_FIELDS.has(field)) {
    throw new DocumentValidationError(
      `"selection.field" must be null or one of ${HISTORY_SELECTION_FIELDS.join(', ')}.`,
    );
  }
  const caretOffset = selection.caretOffset;
  if (
    caretOffset !== null &&
    (!Number.isInteger(caretOffset) || caretOffset < 0)
  ) {
    throw new DocumentValidationError(
      '"selection.caretOffset" must be null or a non-negative integer.',
    );
  }
  return Object.freeze({
    blockId,
    field,
    caretOffset,
  });
}

function areBlocksEqual(a: EditorBlock, b: EditorBlock): boolean {
  if (a === b) {
    return true;
  }
  if (a.id !== b.id || a.type !== b.type) {
    return false;
  }
  switch (a.type) {
    case 'heading':
      return b.type === 'heading' && a.level === b.level && a.text === b.text;
    case 'text':
      return (
        b.type === 'text' &&
        a.text === b.text &&
        areTextMarksEqual(a.marks, b.marks)
      );
    case 'image':
      return (
        b.type === 'image' &&
        a.src === b.src &&
        a.alt === b.alt &&
        (a.width ?? 'default') === (b.width ?? 'default') &&
        (a.caption ?? '') === (b.caption ?? '') &&
        areTextMarksEqual(a.captionMarks, b.captionMarks)
      );
    case 'feature':
      return (
        b.type === 'feature' &&
        a.src === b.src &&
        a.alt === b.alt &&
        (a.width ?? 'full') === (b.width ?? 'full') &&
        (a.caption ?? '') === (b.caption ?? '') &&
        areTextMarksEqual(a.captionMarks, b.captionMarks)
      );
  }
}

export function areDocumentsEqual(
  a: DocumentEnvelopeV1,
  b: DocumentEnvelopeV1,
): boolean {
  if (a === b) {
    return true;
  }
  if (
    a.schemaVersion !== b.schemaVersion ||
    a.id !== b.id ||
    a.blocks.length !== b.blocks.length
  ) {
    return false;
  }
  for (let i = 0; i < a.blocks.length; i += 1) {
    if (!areBlocksEqual(a.blocks[i]!, b.blocks[i]!)) {
      return false;
    }
  }
  return true;
}

function freezeEntry(entry: HistoryEntry): HistoryEntry {
  return Object.freeze({
    document: entry.document,
    selection: entry.selection,
    coalesceKey: entry.coalesceKey,
    timestampMs: entry.timestampMs,
  });
}

export function createDocumentHistory(
  initialDoc: DocumentEnvelopeV1,
  options?: CreateDocumentHistoryOptions,
): DocumentHistoryState {
  const validatedDoc = parseDocument(initialDoc);
  const maxEntries = assertMaxEntries(
    options?.maxEntries ?? DEFAULT_HISTORY_MAX_ENTRIES,
  );
  const coalesceMs = assertCoalesceMs(
    options?.coalesceMs ?? DEFAULT_HISTORY_COALESCE_MS,
  );
  const selection = normalizeHistorySelection(options?.selection);

  return Object.freeze({
    past: Object.freeze([]),
    present: freezeEntry({
      document: validatedDoc,
      selection,
      coalesceKey: null,
      timestampMs: 0,
    }),
    future: Object.freeze([]),
    maxEntries,
    coalesceMs,
  });
}

export function recordHistoryChange(
  state: DocumentHistoryState,
  nextDoc: DocumentEnvelopeV1,
  options?: RecordHistoryChangeOptions,
): DocumentHistoryState {
  const validatedNext = parseDocument(nextDoc);
  if (areDocumentsEqual(state.present.document, validatedNext)) {
    return state;
  }

  const timestampMs = assertTimestampMs(options?.timestampMs ?? 0);
  const coalesceKey = normalizeCoalesceKey(options?.coalesceKey);
  const forceNewEntry = options?.forceNewEntry ?? false;
  const hasSelectionAfter =
    options !== undefined &&
    Object.prototype.hasOwnProperty.call(options, 'selectionAfter');
  const selectionAfter = hasSelectionAfter
    ? normalizeHistorySelection(options.selectionAfter)
    : null;

  const canCoalesce =
    !forceNewEntry &&
    state.past.length > 0 &&
    state.future.length === 0 &&
    coalesceKey !== null &&
    state.present.coalesceKey !== null &&
    coalesceKey === state.present.coalesceKey &&
    state.coalesceMs > 0 &&
    timestampMs >= state.present.timestampMs &&
    timestampMs - state.present.timestampMs <= state.coalesceMs;

  if (canCoalesce) {
    const nextPresent = freezeEntry({
      document: validatedNext,
      selection: hasSelectionAfter ? selectionAfter : state.present.selection,
      coalesceKey,
      timestampMs,
    });
    return Object.freeze({
      past: state.past,
      present: nextPresent,
      future: Object.freeze([]),
      maxEntries: state.maxEntries,
      coalesceMs: state.coalesceMs,
    });
  }

  const hasSelectionBefore =
    options !== undefined &&
    Object.prototype.hasOwnProperty.call(options, 'selectionBefore');
  const previousEntry = freezeEntry({
    document: state.present.document,
    selection: hasSelectionBefore
      ? normalizeHistorySelection(options.selectionBefore)
      : state.present.selection,
    coalesceKey: null,
    timestampMs: state.present.timestampMs,
  });

  const combinedPast = [...state.past, previousEntry];
  const trimmedPast =
    combinedPast.length > state.maxEntries
      ? combinedPast.slice(combinedPast.length - state.maxEntries)
      : combinedPast;

  const nextPresent = freezeEntry({
    document: validatedNext,
    selection: selectionAfter,
    coalesceKey,
    timestampMs,
  });

  return Object.freeze({
    past: Object.freeze(trimmedPast),
    present: nextPresent,
    future: Object.freeze([]),
    maxEntries: state.maxEntries,
    coalesceMs: state.coalesceMs,
  });
}

export function replaceHistoryPresent(
  state: DocumentHistoryState,
  nextDoc: DocumentEnvelopeV1,
  options?: ReplaceHistoryPresentOptions,
): DocumentHistoryState {
  const validatedNext = parseDocument(nextDoc);
  const hasSelection =
    options !== undefined &&
    Object.prototype.hasOwnProperty.call(options, 'selection');
  const hasCoalesceKey =
    options !== undefined &&
    Object.prototype.hasOwnProperty.call(options, 'coalesceKey');
  const hasTimestamp =
    options !== undefined && options.timestampMs !== undefined;

  const nextSelection = hasSelection
    ? normalizeHistorySelection(options.selection)
    : state.present.selection;
  const nextCoalesceKey = hasCoalesceKey
    ? normalizeCoalesceKey(options.coalesceKey)
    : state.present.coalesceKey;
  const nextTimestampMs = hasTimestamp
    ? assertTimestampMs(options.timestampMs!)
    : state.present.timestampMs;

  return Object.freeze({
    past: state.past,
    present: freezeEntry({
      document: validatedNext,
      selection: nextSelection,
      coalesceKey: nextCoalesceKey,
      timestampMs: nextTimestampMs,
    }),
    future: state.future,
    maxEntries: state.maxEntries,
    coalesceMs: state.coalesceMs,
  });
}

export function commitHistoryBarrier(
  state: DocumentHistoryState,
): DocumentHistoryState {
  if (state.present.coalesceKey === null) {
    return state;
  }
  return Object.freeze({
    past: state.past,
    present: freezeEntry({
      document: state.present.document,
      selection: state.present.selection,
      coalesceKey: null,
      timestampMs: state.present.timestampMs,
    }),
    future: state.future,
    maxEntries: state.maxEntries,
    coalesceMs: state.coalesceMs,
  });
}

export function undoHistory(
  state: DocumentHistoryState,
): HistoryTransitionResult {
  if (state.past.length === 0) {
    return Object.freeze({
      state,
      document: state.present.document,
      selection: state.present.selection,
      changed: false,
    });
  }

  const previous = state.past[state.past.length - 1]!;
  const nextPast = Object.freeze(state.past.slice(0, state.past.length - 1));
  const pushedFuture = freezeEntry({
    document: state.present.document,
    selection: state.present.selection,
    coalesceKey: null,
    timestampMs: state.present.timestampMs,
  });
  const nextPresent = freezeEntry({
    document: previous.document,
    selection: previous.selection,
    coalesceKey: null,
    timestampMs: previous.timestampMs,
  });
  const nextFuture = Object.freeze([pushedFuture, ...state.future]);

  const nextState = Object.freeze({
    past: nextPast,
    present: nextPresent,
    future: nextFuture,
    maxEntries: state.maxEntries,
    coalesceMs: state.coalesceMs,
  });

  return Object.freeze({
    state: nextState,
    document: nextPresent.document,
    selection: nextPresent.selection,
    changed: true,
  });
}

export function redoHistory(
  state: DocumentHistoryState,
): HistoryTransitionResult {
  if (state.future.length === 0) {
    return Object.freeze({
      state,
      document: state.present.document,
      selection: state.present.selection,
      changed: false,
    });
  }

  const next = state.future[0]!;
  const nextFuture = Object.freeze(state.future.slice(1));
  const pushedPast = freezeEntry({
    document: state.present.document,
    selection: state.present.selection,
    coalesceKey: null,
    timestampMs: state.present.timestampMs,
  });
  const combinedPast = [...state.past, pushedPast];
  const nextPast = Object.freeze(
    combinedPast.length > state.maxEntries
      ? combinedPast.slice(combinedPast.length - state.maxEntries)
      : combinedPast,
  );
  const nextPresent = freezeEntry({
    document: next.document,
    selection: next.selection,
    coalesceKey: null,
    timestampMs: next.timestampMs,
  });

  const nextState = Object.freeze({
    past: nextPast,
    present: nextPresent,
    future: nextFuture,
    maxEntries: state.maxEntries,
    coalesceMs: state.coalesceMs,
  });

  return Object.freeze({
    state: nextState,
    document: nextPresent.document,
    selection: nextPresent.selection,
    changed: true,
  });
}

export function clearDocumentHistory(
  state: DocumentHistoryState,
  options?: ClearDocumentHistoryOptions,
): DocumentHistoryState {
  const nextDoc =
    options?.document !== undefined
      ? parseDocument(options.document)
      : state.present.document;
  const hasSelection =
    options !== undefined &&
    Object.prototype.hasOwnProperty.call(options, 'selection');
  const nextSelection = hasSelection
    ? normalizeHistorySelection(options.selection)
    : state.present.selection;
  const maxEntries = assertMaxEntries(options?.maxEntries ?? state.maxEntries);
  const coalesceMs = assertCoalesceMs(options?.coalesceMs ?? state.coalesceMs);

  return Object.freeze({
    past: Object.freeze([]),
    present: freezeEntry({
      document: nextDoc,
      selection: nextSelection,
      coalesceKey: null,
      timestampMs: 0,
    }),
    future: Object.freeze([]),
    maxEntries,
    coalesceMs,
  });
}

export function updateHistoryConfig(
  state: DocumentHistoryState,
  options: UpdateHistoryConfigOptions,
): DocumentHistoryState {
  const maxEntries = assertMaxEntries(options.maxEntries ?? state.maxEntries);
  const coalesceMs = assertCoalesceMs(options.coalesceMs ?? state.coalesceMs);
  if (maxEntries === state.maxEntries && coalesceMs === state.coalesceMs) {
    return state;
  }
  const trimmedPast =
    state.past.length > maxEntries
      ? Object.freeze(state.past.slice(state.past.length - maxEntries))
      : state.past;
  return Object.freeze({
    past: trimmedPast,
    present: state.present,
    future: state.future,
    maxEntries,
    coalesceMs,
  });
}

export function canUndoHistory(state: DocumentHistoryState): boolean {
  return state.past.length > 0;
}

export function canRedoHistory(state: DocumentHistoryState): boolean {
  return state.future.length > 0;
}

export function getHistoryStatus(state: DocumentHistoryState): HistoryStatus {
  return Object.freeze({
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    undoDepth: state.past.length,
    redoDepth: state.future.length,
  });
}
