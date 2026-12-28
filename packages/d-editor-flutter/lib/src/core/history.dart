import 'document.dart';

/// Default maximum number of undo entries retained in [DocumentHistoryState.past].
const int defaultHistoryMaxEntries = 100;

/// Default time window (in milliseconds) for coalescing consecutive edits to the
/// same block/field into a single undo entry.
const int defaultHistoryCoalesceMs = 750;

/// Editable focus target field captured in a [HistorySelection].
enum HistorySelectionField { text, alt, caption, block }

/// Focus and caret snapshot restored when stepping backward or forward through
/// document history.
final class HistorySelection {
  HistorySelection({
    required this.blockId,
    HistorySelectionField? field,
    int? caretOffset,
  }) : field = blockId == null ? null : field,
       caretOffset = blockId == null ? null : caretOffset {
    if (blockId != null && blockId!.isEmpty) {
      throw const DocumentValidationException(
        '"selection.blockId" must be null or a non-empty string.',
      );
    }
    if (this.caretOffset != null && this.caretOffset! < 0) {
      throw const DocumentValidationException(
        '"selection.caretOffset" must be null or a non-negative integer.',
      );
    }
  }

  final String? blockId;
  final HistorySelectionField? field;
  final int? caretOffset;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'blockId': blockId,
      'field': field?.name,
      'caretOffset': caretOffset,
    };
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is HistorySelection &&
        other.blockId == blockId &&
        other.field == field &&
        other.caretOffset == caretOffset;
  }

  @override
  int get hashCode => Object.hash(blockId, field, caretOffset);

  @override
  String toString() =>
      'HistorySelection(blockId: $blockId, field: $field, caretOffset: $caretOffset)';
}

/// Single immutable snapshot entry in the document undo/redo timeline.
final class HistoryEntry {
  const HistoryEntry({
    required this.document,
    this.selection,
    this.coalesceKey,
    this.timestampMs = 0,
  });

  final DocumentEnvelopeV1 document;
  final HistorySelection? selection;
  final String? coalesceKey;
  final int timestampMs;

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is HistoryEntry &&
        other.document == document &&
        other.selection == selection &&
        other.coalesceKey == coalesceKey &&
        other.timestampMs == timestampMs;
  }

  @override
  int get hashCode =>
      Object.hash(document, selection, coalesceKey, timestampMs);

  @override
  String toString() =>
      'HistoryEntry(document: ${document.id}, selection: $selection, coalesceKey: $coalesceKey, timestampMs: $timestampMs)';
}

/// Immutable value object holding the undo (`past`), active (`present`), and
/// redo (`future`) stacks for a `d-editor` document.
final class DocumentHistoryState {
  DocumentHistoryState({
    required List<HistoryEntry> past,
    required this.present,
    required List<HistoryEntry> future,
    required this.maxEntries,
    required this.coalesceMs,
  }) : past = List<HistoryEntry>.unmodifiable(past),
       future = List<HistoryEntry>.unmodifiable(future) {
    _assertMaxEntries(maxEntries);
    _assertCoalesceMs(coalesceMs);
  }

  final List<HistoryEntry> past;
  final HistoryEntry present;
  final List<HistoryEntry> future;
  final int maxEntries;
  final int coalesceMs;

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    if (other is! DocumentHistoryState ||
        other.present != present ||
        other.maxEntries != maxEntries ||
        other.coalesceMs != coalesceMs ||
        other.past.length != past.length ||
        other.future.length != future.length) {
      return false;
    }
    for (var i = 0; i < past.length; i++) {
      if (other.past[i] != past[i]) {
        return false;
      }
    }
    for (var i = 0; i < future.length; i++) {
      if (other.future[i] != future[i]) {
        return false;
      }
    }
    return true;
  }

  @override
  int get hashCode => Object.hash(
    Object.hashAll(past),
    present,
    Object.hashAll(future),
    maxEntries,
    coalesceMs,
  );
}

/// Result returned by [undoHistory] and [redoHistory].
final class HistoryTransitionResult {
  const HistoryTransitionResult({
    required this.state,
    required this.document,
    required this.selection,
    required this.changed,
  });

  final DocumentHistoryState state;
  final DocumentEnvelopeV1 document;
  final HistorySelection? selection;
  final bool changed;
}

/// Summary of the current undo/redo availability and stack depths.
final class HistoryStatus {
  const HistoryStatus({
    required this.canUndo,
    required this.canRedo,
    required this.undoDepth,
    required this.redoDepth,
  });

  final bool canUndo;
  final bool canRedo;
  final int undoDepth;
  final int redoDepth;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'canUndo': canUndo,
      'canRedo': canRedo,
      'undoDepth': undoDepth,
      'redoDepth': redoDepth,
    };
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is HistoryStatus &&
        other.canUndo == canUndo &&
        other.canRedo == canRedo &&
        other.undoDepth == undoDepth &&
        other.redoDepth == redoDepth;
  }

  @override
  int get hashCode => Object.hash(canUndo, canRedo, undoDepth, redoDepth);

  @override
  String toString() =>
      'HistoryStatus(canUndo: $canUndo, canRedo: $canRedo, undoDepth: $undoDepth, redoDepth: $redoDepth)';
}

/// Sentinel allowing optional nullable parameters to distinguish "omitted" from
/// an explicit `null` value.
const Object _unset = Object();

int _assertMaxEntries(int value) {
  if (value < 1) {
    throw const DocumentValidationException(
      '"maxEntries" must be an integer >= 1.',
    );
  }
  return value;
}

int _assertCoalesceMs(int value) {
  if (value < 0) {
    throw const DocumentValidationException(
      '"coalesceMs" must be an integer >= 0.',
    );
  }
  return value;
}

int _assertTimestampMs(int value) {
  if (value < 0) {
    throw const DocumentValidationException(
      '"timestampMs" must be an integer >= 0.',
    );
  }
  return value;
}

String? _normalizeCoalesceKey(String? value) {
  if (value == null || value.isEmpty) {
    return null;
  }
  return value;
}

/// Returns `true` when [a] and [b] are structurally identical v1 documents.
bool areDocumentsEqual(DocumentEnvelopeV1 a, DocumentEnvelopeV1 b) {
  return a == b;
}

/// Creates a fresh [DocumentHistoryState] rooted at [initialDoc].
DocumentHistoryState createDocumentHistory(
  DocumentEnvelopeV1 initialDoc, {
  int maxEntries = defaultHistoryMaxEntries,
  int coalesceMs = defaultHistoryCoalesceMs,
  HistorySelection? selection,
}) {
  final validMax = _assertMaxEntries(maxEntries);
  final validCoalesce = _assertCoalesceMs(coalesceMs);
  return DocumentHistoryState(
    past: const <HistoryEntry>[],
    present: HistoryEntry(document: initialDoc, selection: selection),
    future: const <HistoryEntry>[],
    maxEntries: validMax,
    coalesceMs: validCoalesce,
  );
}

/// Records a transition to [nextDoc], either coalescing into `state.present`
/// (within [DocumentHistoryState.coalesceMs] for matching [coalesceKey]) or
/// pushing a new entry onto `past` and clearing `future`.
///
/// No-op changes where `areDocumentsEqual(state.present.document, nextDoc)` is
/// `true` return [state] unchanged without clearing `future`.
DocumentHistoryState recordHistoryChange(
  DocumentHistoryState state,
  DocumentEnvelopeV1 nextDoc, {
  String? coalesceKey,
  int timestampMs = 0,
  Object? selectionBefore = _unset,
  Object? selectionAfter = _unset,
  bool forceNewEntry = false,
}) {
  if (areDocumentsEqual(state.present.document, nextDoc)) {
    return state;
  }

  final validTimestamp = _assertTimestampMs(timestampMs);
  final normalizedKey = _normalizeCoalesceKey(coalesceKey);
  final hasSelectionAfter = !identical(selectionAfter, _unset);
  final resolvedSelectionAfter = hasSelectionAfter
      ? selectionAfter as HistorySelection?
      : null;

  final canCoalesce =
      !forceNewEntry &&
      state.past.isNotEmpty &&
      state.future.isEmpty &&
      normalizedKey != null &&
      state.present.coalesceKey != null &&
      normalizedKey == state.present.coalesceKey &&
      state.coalesceMs > 0 &&
      validTimestamp >= state.present.timestampMs &&
      (validTimestamp - state.present.timestampMs) <= state.coalesceMs;

  if (canCoalesce) {
    final nextPresent = HistoryEntry(
      document: nextDoc,
      selection: hasSelectionAfter
          ? resolvedSelectionAfter
          : state.present.selection,
      coalesceKey: normalizedKey,
      timestampMs: validTimestamp,
    );
    return DocumentHistoryState(
      past: state.past,
      present: nextPresent,
      future: const <HistoryEntry>[],
      maxEntries: state.maxEntries,
      coalesceMs: state.coalesceMs,
    );
  }

  final hasSelectionBefore = !identical(selectionBefore, _unset);
  final previousEntry = HistoryEntry(
    document: state.present.document,
    selection: hasSelectionBefore
        ? selectionBefore as HistorySelection?
        : state.present.selection,
    timestampMs: state.present.timestampMs,
  );

  final combinedPast = <HistoryEntry>[...state.past, previousEntry];
  final trimmedPast = combinedPast.length > state.maxEntries
      ? combinedPast.sublist(combinedPast.length - state.maxEntries)
      : combinedPast;

  final nextPresent = HistoryEntry(
    document: nextDoc,
    selection: resolvedSelectionAfter,
    coalesceKey: normalizedKey,
    timestampMs: validTimestamp,
  );

  return DocumentHistoryState(
    past: trimmedPast,
    present: nextPresent,
    future: const <HistoryEntry>[],
    maxEntries: state.maxEntries,
    coalesceMs: state.coalesceMs,
  );
}

/// Replaces `state.present` in place without pushing onto `past` or clearing
/// `future` (used, for example, when an async pasted-image upload completes).
DocumentHistoryState replaceHistoryPresent(
  DocumentHistoryState state,
  DocumentEnvelopeV1 nextDoc, {
  Object? selection = _unset,
  Object? coalesceKey = _unset,
  int? timestampMs,
}) {
  final nextSelection = identical(selection, _unset)
      ? state.present.selection
      : selection as HistorySelection?;
  final nextCoalesceKey = identical(coalesceKey, _unset)
      ? state.present.coalesceKey
      : _normalizeCoalesceKey(coalesceKey as String?);
  final nextTimestamp = timestampMs != null
      ? _assertTimestampMs(timestampMs)
      : state.present.timestampMs;

  return DocumentHistoryState(
    past: state.past,
    present: HistoryEntry(
      document: nextDoc,
      selection: nextSelection,
      coalesceKey: nextCoalesceKey,
      timestampMs: nextTimestamp,
    ),
    future: state.future,
    maxEntries: state.maxEntries,
    coalesceMs: state.coalesceMs,
  );
}

/// Seals `state.present` so the next edit always starts a fresh undo entry.
DocumentHistoryState commitHistoryBarrier(DocumentHistoryState state) {
  if (state.present.coalesceKey == null) {
    return state;
  }
  return DocumentHistoryState(
    past: state.past,
    present: HistoryEntry(
      document: state.present.document,
      selection: state.present.selection,
      timestampMs: state.present.timestampMs,
    ),
    future: state.future,
    maxEntries: state.maxEntries,
    coalesceMs: state.coalesceMs,
  );
}

/// Steps backward one entry in history, restoring the prior document & selection.
HistoryTransitionResult undoHistory(DocumentHistoryState state) {
  if (state.past.isEmpty) {
    return HistoryTransitionResult(
      state: state,
      document: state.present.document,
      selection: state.present.selection,
      changed: false,
    );
  }

  final previous = state.past.last;
  final nextPast = state.past.sublist(0, state.past.length - 1);
  final pushedFuture = HistoryEntry(
    document: state.present.document,
    selection: state.present.selection,
    timestampMs: state.present.timestampMs,
  );
  final nextPresent = HistoryEntry(
    document: previous.document,
    selection: previous.selection,
    timestampMs: previous.timestampMs,
  );
  final nextFuture = <HistoryEntry>[pushedFuture, ...state.future];

  final nextState = DocumentHistoryState(
    past: nextPast,
    present: nextPresent,
    future: nextFuture,
    maxEntries: state.maxEntries,
    coalesceMs: state.coalesceMs,
  );

  return HistoryTransitionResult(
    state: nextState,
    document: nextPresent.document,
    selection: nextPresent.selection,
    changed: true,
  );
}

/// Steps forward one entry in history, restoring the undone document & selection.
HistoryTransitionResult redoHistory(DocumentHistoryState state) {
  if (state.future.isEmpty) {
    return HistoryTransitionResult(
      state: state,
      document: state.present.document,
      selection: state.present.selection,
      changed: false,
    );
  }

  final next = state.future.first;
  final nextFuture = state.future.sublist(1);
  final pushedPast = HistoryEntry(
    document: state.present.document,
    selection: state.present.selection,
    timestampMs: state.present.timestampMs,
  );
  final combinedPast = <HistoryEntry>[...state.past, pushedPast];
  final nextPast = combinedPast.length > state.maxEntries
      ? combinedPast.sublist(combinedPast.length - state.maxEntries)
      : combinedPast;
  final nextPresent = HistoryEntry(
    document: next.document,
    selection: next.selection,
    timestampMs: next.timestampMs,
  );

  final nextState = DocumentHistoryState(
    past: nextPast,
    present: nextPresent,
    future: nextFuture,
    maxEntries: state.maxEntries,
    coalesceMs: state.coalesceMs,
  );

  return HistoryTransitionResult(
    state: nextState,
    document: nextPresent.document,
    selection: nextPresent.selection,
    changed: true,
  );
}

/// Clears `past` and `future`, keeping `state.present.document` (or replacing it
/// with [document] if provided).
DocumentHistoryState clearDocumentHistory(
  DocumentHistoryState state, {
  DocumentEnvelopeV1? document,
  Object? selection = _unset,
  int? maxEntries,
  int? coalesceMs,
}) {
  final nextDoc = document ?? state.present.document;
  final nextSelection = identical(selection, _unset)
      ? state.present.selection
      : selection as HistorySelection?;
  final validMax = _assertMaxEntries(maxEntries ?? state.maxEntries);
  final validCoalesce = _assertCoalesceMs(coalesceMs ?? state.coalesceMs);

  return DocumentHistoryState(
    past: const <HistoryEntry>[],
    present: HistoryEntry(document: nextDoc, selection: nextSelection),
    future: const <HistoryEntry>[],
    maxEntries: validMax,
    coalesceMs: validCoalesce,
  );
}

/// Updates [maxEntries] and/or [coalesceMs], trimming oldest `past` entries if
/// [maxEntries] was reduced.
DocumentHistoryState updateHistoryConfig(
  DocumentHistoryState state, {
  int? maxEntries,
  int? coalesceMs,
}) {
  final validMax = _assertMaxEntries(maxEntries ?? state.maxEntries);
  final validCoalesce = _assertCoalesceMs(coalesceMs ?? state.coalesceMs);
  if (validMax == state.maxEntries && validCoalesce == state.coalesceMs) {
    return state;
  }
  final trimmedPast = state.past.length > validMax
      ? state.past.sublist(state.past.length - validMax)
      : state.past;
  return DocumentHistoryState(
    past: trimmedPast,
    present: state.present,
    future: state.future,
    maxEntries: validMax,
    coalesceMs: validCoalesce,
  );
}

/// Returns `true` when at least one undo step is available.
bool canUndoHistory(DocumentHistoryState state) => state.past.isNotEmpty;

/// Returns `true` when at least one redo step is available.
bool canRedoHistory(DocumentHistoryState state) => state.future.isNotEmpty;

/// Returns a [HistoryStatus] summary for [state].
HistoryStatus getHistoryStatus(DocumentHistoryState state) {
  return HistoryStatus(
    canUndo: state.past.isNotEmpty,
    canRedo: state.future.isNotEmpty,
    undoDepth: state.past.length,
    redoDepth: state.future.length,
  );
}
