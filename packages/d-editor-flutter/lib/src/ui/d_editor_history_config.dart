import 'package:flutter/foundation.dart';

import '../core/history.dart';

/// Configuration for built-in Undo/Redo history in [DEditorView].
final class DEditorHistoryConfig {
  const DEditorHistoryConfig({
    this.enabled = true,
    this.maxEntries = defaultHistoryMaxEntries,
    this.coalesceMs = defaultHistoryCoalesceMs,
    this.onStateChanged,
  });

  /// Enable built-in Undo/Redo history and keyboard shortcuts (`Cmd/Ctrl+Z`,
  /// `Cmd/Ctrl+Shift+Z`, `Ctrl+Y`). Defaults to `true`.
  final bool enabled;

  /// Maximum number of undo steps retained. Defaults to `100`.
  final int maxEntries;

  /// Time window in milliseconds for coalescing consecutive edits to the same
  /// block/field into one undo step. Defaults to `750`.
  final int coalesceMs;

  /// Called whenever `canUndo`, `canRedo`, `undoDepth`, or `redoDepth` changes.
  final ValueChanged<HistoryStatus>? onStateChanged;
}

/// Controller allowing host Flutter apps to inspect Undo/Redo availability and
/// trigger [undo], [redo], or [clear] imperatively (e.g., from an `AppBar` or
/// toolbar) while keeping [DEditorView] strictly content-only.
class DEditorHistoryController extends ChangeNotifier {
  HistoryStatus _status = const HistoryStatus(
    canUndo: false,
    canRedo: false,
    undoDepth: 0,
    redoDepth: 0,
  );

  bool Function()? _onUndo;
  bool Function()? _onRedo;
  VoidCallback? _onClear;

  /// Current availability and stack depths.
  HistoryStatus get status => _status;

  /// Whether at least one undo step is available.
  bool get canUndo => _status.canUndo;

  /// Whether at least one redo step is available.
  bool get canRedo => _status.canRedo;

  /// Number of entries currently in the undo stack.
  int get undoDepth => _status.undoDepth;

  /// Number of entries currently in the redo stack.
  int get redoDepth => _status.redoDepth;

  /// Undoes the most recent edit, returning `true` if the document changed.
  bool undo() => _onUndo?.call() ?? false;

  /// Redoes the most recently undone edit, returning `true` if the document changed.
  bool redo() => _onRedo?.call() ?? false;

  /// Clears both the undo and redo stacks while keeping the current document.
  void clear() => _onClear?.call();

  /// Internal hook used by `DEditorView` to attach its state handlers.
  @internal
  void attach({
    required bool Function() onUndo,
    required bool Function() onRedo,
    required VoidCallback onClear,
    required HistoryStatus initialStatus,
  }) {
    _onUndo = onUndo;
    _onRedo = onRedo;
    _onClear = onClear;
    updateStatus(initialStatus, notify: false);
  }

  /// Internal hook used by `DEditorView` to detach when disposed or swapped.
  @internal
  void detach({required bool Function() expectedOnUndo}) {
    if (!identical(_onUndo, expectedOnUndo)) {
      return;
    }
    _onUndo = null;
    _onRedo = null;
    _onClear = null;
  }

  /// Internal hook used by `DEditorView` to publish updated [HistoryStatus].
  @internal
  bool updateStatus(HistoryStatus nextStatus, {bool notify = true}) {
    if (_status == nextStatus) {
      return false;
    }
    _status = nextStatus;
    if (notify) {
      notifyListeners();
    }
    return true;
  }

  /// Internal hook used by `DEditorView` to notify listeners after a build frame.
  @internal
  void notifyStatusListeners() {
    notifyListeners();
  }
}
