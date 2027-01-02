import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/gestures.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../core/clipboard.dart';
import '../core/document.dart';
import '../core/history.dart';
import '../core/marks.dart';
import 'block_spacing.dart';
import 'd_editor_clipboard_config.dart';
import 'd_editor_history_config.dart';
import 'd_editor_image_config.dart';
import 'editor_padding.dart';
import 'rich_text_editing_controller.dart';
import 'slash_command.dart';
import 'text_block_meta.dart';

sealed class _PendingImageUploadTask {
  const _PendingImageUploadTask({required this.id});

  final int id;
}

final class _PendingPickedImageTask extends _PendingImageUploadTask {
  const _PendingPickedImageTask({required super.id, required this.image});

  final DEditorPickedImage image;
}

final class _PendingRemoteUrlImageTask extends _PendingImageUploadTask {
  const _PendingRemoteUrlImageTask({required super.id, required this.url});

  final String url;
}

enum _BlockOverflowAction { copy, cut, duplicate }

class _DuplicateBlockIntent extends Intent {
  const _DuplicateBlockIntent();
}

class _PastePlainTextIntent extends Intent {
  const _PastePlainTextIntent();
}

class _CopyBlockIntent extends Intent {
  const _CopyBlockIntent();
}

class _CutBlockIntent extends Intent {
  const _CutBlockIntent();
}

class _PasteBlockIntent extends Intent {
  const _PasteBlockIntent();
}

class _UndoDocumentIntent extends Intent {
  const _UndoDocumentIntent();
}

class _RedoDocumentIntent extends Intent {
  const _RedoDocumentIntent();
}

class _ToggleInlineStyleIntent extends Intent {
  const _ToggleInlineStyleIntent(this.style);

  final InlineTextStyle style;
}

class _EditorHistoryShortcuts extends StatelessWidget {
  const _EditorHistoryShortcuts({
    required this.enabled,
    required this.onUndo,
    required this.onRedo,
    required this.child,
  });

  final bool enabled;
  final VoidCallback onUndo;
  final VoidCallback onRedo;
  final Widget child;

  static const Map<ShortcutActivator, Intent> _historyShortcuts =
      <ShortcutActivator, Intent>{
        SingleActivator(LogicalKeyboardKey.keyZ, meta: true):
            _UndoDocumentIntent(),
        SingleActivator(LogicalKeyboardKey.keyZ, control: true):
            _UndoDocumentIntent(),
        SingleActivator(LogicalKeyboardKey.keyZ, meta: true, shift: true):
            _RedoDocumentIntent(),
        SingleActivator(LogicalKeyboardKey.keyZ, control: true, shift: true):
            _RedoDocumentIntent(),
        SingleActivator(LogicalKeyboardKey.keyY, control: true):
            _RedoDocumentIntent(),
      };

  @override
  Widget build(BuildContext context) {
    if (!enabled) {
      return child;
    }
    return Shortcuts(
      shortcuts: _historyShortcuts,
      child: Actions(
        actions: <Type, Action<Intent>>{
          _UndoDocumentIntent: CallbackAction<_UndoDocumentIntent>(
            onInvoke: (_) {
              onUndo();
              return null;
            },
          ),
          _RedoDocumentIntent: CallbackAction<_RedoDocumentIntent>(
            onInvoke: (_) {
              onRedo();
              return null;
            },
          ),
          UndoTextIntent: CallbackAction<UndoTextIntent>(
            onInvoke: (_) {
              onUndo();
              return null;
            },
          ),
          RedoTextIntent: CallbackAction<RedoTextIntent>(
            onInvoke: (_) {
              onRedo();
              return null;
            },
          ),
        },
        child: child,
      ),
    );
  }
}

enum _InsertSlotVisibilityMode {
  scrollTriggered,
  hoverTriggered,
  alwaysVisible,
}

enum _DeleteFocusDirection { previous, next }

enum _ArrowNavDirection { up, down, left, right }

enum _ArrowNavField { text, block, caption }

enum _ArrowNavPlacement { start, end, firstLine, lastLine }

final class _ArrowNavTarget {
  const _ArrowNavTarget({
    required this.blockId,
    required this.field,
    required this.placement,
  });

  final String blockId;
  final _ArrowNavField field;
  final _ArrowNavPlacement placement;
}

const double _kDragStartThreshold = 6.0;
const double _kAutoScrollEdgeExtent = 56.0;
const double _kAutoScrollMaxStep = 12.0;
const double _kFloatingControlSize = 22.0;
const double _kFloatingControlGap = 4.0;
const double _kFloatingControlGutterOffset =
    _kFloatingControlSize + _kFloatingControlGap;
const Color _kEditorPlaceholderColor = Color(0xFF94A3B8);

String _labelForBlock(EditorBlock block) {
  if (block is FeatureBlock) {
    return 'Feature';
  }
  if (block is ImageLikeBlock) {
    return 'Image';
  }
  return metaForTextVariant(getTextBlockVariant(block as TextLikeBlock)).label;
}

double _dragHandleTopOffset(EditorBlock block) {
  if (block is ImageLikeBlock) {
    return 2.0;
  }
  return switch (getTextBlockVariant(block as TextLikeBlock)) {
    TextBlockVariant.heading1 => 6.0,
    TextBlockVariant.heading2 => 2.0,
    TextBlockVariant.heading3 => 0.0,
    TextBlockVariant.text => 2.0,
  };
}

int _computeInsertionIndexFromMidpoints(double localY, List<double> midpoints) {
  for (var i = 0; i < midpoints.length; i++) {
    if (localY < midpoints[i]) {
      return i;
    }
  }
  return midpoints.length;
}

int? _resolveDropTargetIndex(int fromIndex, int insertionIndex) {
  if (insertionIndex == fromIndex || insertionIndex == fromIndex + 1) {
    return null;
  }
  return insertionIndex > fromIndex ? insertionIndex - 1 : insertionIndex;
}

String _formatMaxSize(int bytes) {
  if (bytes >= 1024 * 1024) {
    final mb = bytes / (1024 * 1024);
    final formatted = mb.toStringAsFixed(1);
    return '${formatted.endsWith('.0') ? formatted.substring(0, formatted.length - 2) : formatted} MB';
  }
  if (bytes >= 1024) {
    return '${(bytes / 1024).round()} KB';
  }
  return '$bytes B';
}

/// Interactive Flutter stack editor for `d-editor`.
///
/// Each component renders content only; block controls live in a floating
/// menu bar anchored to the top-left of the component, shown/hidden via the
/// left 6-dot button (which also handles drag-to-reorder).
class DEditorView extends StatefulWidget {
  const DEditorView({
    required this.document,
    this.onChanged,
    this.autoCreateFirstBlock = false,
    this.enableFeature = false,
    this.imageConfig,
    this.clipboardConfig,
    this.historyConfig,
    this.historyController,
    this.padding = DEditorPadding.defaults,
    this.borderRadius,
    super.key,
  });

  final DocumentEnvelopeV1 document;
  final ValueChanged<DocumentEnvelopeV1>? onChanged;

  /// When `true` and the editor initializes with an empty document
  /// (`document.blocks.isEmpty`), automatically inserts an initial empty
  /// `Plain text` block as the baseline without adding an Undo entry.
  /// Defaults to `false`.
  final bool autoCreateFirstBlock;

  /// When `true`, ensures the document contains a singleton [FeatureBlock]
  /// (auto-inserted at index `0` as a baseline when absent, without adding an
  /// Undo entry). Applies strictly to Edit Mode ([DEditorView]) and has no
  /// effect on [DEditorViewer]. Defaults to `false`.
  final bool enableFeature;
  final DEditorImageConfig? imageConfig;
  final DEditorClipboardConfig? clipboardConfig;
  final DEditorHistoryConfig? historyConfig;
  final DEditorHistoryController? historyController;

  /// Outer padding configuration for the editor canvas.
  ///
  /// Defaults to [DEditorPadding.defaults], which adapts to the editor's
  /// available container width (`16×32` compact → `24×40` medium at `640px` →
  /// `32×64` wide at `960px` → `40×112` extra-wide at `1300px`). Pass
  /// [DEditorPadding.zero] to disable built-in padding, or use
  /// [DEditorPadding.all], [DEditorPadding.symmetric], [DEditorPadding.only],
  /// [DEditorPadding.fixed], or [DEditorPadding.responsive].
  final DEditorPadding padding;

  /// Optional corner radius matching a rounded editor container. When set and
  /// a populated full-bleed [FeatureBlock] sits flush at index `0`, its top-left
  /// and top-right corners automatically match [borderRadius] while keeping
  /// bottom corners square.
  final BorderRadius? borderRadius;

  @override
  State<DEditorView> createState() => _DEditorViewState();
}

class _DEditorViewState extends State<DEditorView> {
  final GlobalKey _editorStackKey = GlobalKey();
  final FocusNode _editorRootFocusNode = FocusNode(debugLabel: 'd-editor-root');
  final FocusNode _emptyInsertTriggerFocusNode = FocusNode(
    debugLabel: 'd-editor-empty-insert-trigger',
  );
  final Map<String, GlobalKey> _blockRowKeys = <String, GlobalKey>{};
  final Map<String, DRichTextEditingController> _controllers =
      <String, DRichTextEditingController>{};
  final Map<String, TextEditingController> _altControllers =
      <String, TextEditingController>{};
  final Map<String, DRichTextEditingController> _captionControllers =
      <String, DRichTextEditingController>{};
  final Map<String, FocusNode> _focusNodes = <String, FocusNode>{};
  final Map<String, VoidCallback> _focusListeners = <String, VoidCallback>{};
  final Map<String, FocusNode> _altFocusNodes = <String, FocusNode>{};
  final Map<String, VoidCallback> _altFocusListeners = <String, VoidCallback>{};
  final Map<String, FocusNode> _captionFocusNodes = <String, FocusNode>{};
  final Map<String, VoidCallback> _captionFocusListeners =
      <String, VoidCallback>{};
  final Map<String, FocusNode> _chooseImageFocusNodes = <String, FocusNode>{};
  final Map<String, VoidCallback> _chooseImageFocusListeners =
      <String, VoidCallback>{};
  final FocusNode _emptyFocusNode = FocusNode(
    debugLabel: 'd-editor-empty-canvas',
  );

  late DocumentHistoryState _historyState;
  late HistoryStatus _lastNotifiedHistoryStatus;
  final Set<String> _pastedUploadBlockIds = <String>{};
  String? _initializedDocumentId;
  String? _seededFeatureDocumentId;
  bool _autoCreateScheduled = false;

  bool get _historyEnabled => widget.historyConfig?.enabled ?? true;

  int get _historyMaxEntries {
    final raw = widget.historyConfig?.maxEntries ?? defaultHistoryMaxEntries;
    return raw < 1 ? 1 : raw;
  }

  int get _historyCoalesceMs {
    final raw = widget.historyConfig?.coalesceMs ?? defaultHistoryCoalesceMs;
    return raw < 0 ? 0 : raw;
  }

  String? _focusedBlockId;
  String? _openMenuBlockId;
  String? _slashMenuBlockId;
  int _slashHighlightIndex = 0;
  DocumentHistoryState? _slashPreHistory;
  String? _hoveredBlockId;
  String? _hoveredGutterBlockId;
  double? _preferredCaretGlobalX;
  bool _isVerticalArrowNavigating = false;
  ScrollPosition? _scrollPosition;
  double? _lastScrollPixels;
  Timer? _hideScrollSlotsTimer;
  bool _isScrollSlotsVisible = false;

  String? _pressedHandleBlockId;
  int? _pendingDragFromIndex;
  Offset _pendingDragStartGlobalPosition = Offset.zero;
  bool _hasPromotedDrag = false;
  String? _draggingBlockId;
  int? _dragFromIndex;
  double _dragStartLocalY = 0.0;
  double _dragCurrentLocalY = 0.0;
  Offset _dragLastGlobalPosition = Offset.zero;
  List<double> _dragBlockMidpoints = const <double>[];
  int? _dropInsertionIndex;
  Timer? _autoScrollTimer;
  _BlockHandleDrag? _activeDragSession;

  int _nextUploadTaskId = 1;
  final List<({String blockId, _PendingImageUploadTask task})>
  _queuedImageTasks = <({String blockId, _PendingImageUploadTask task})>[];
  final Map<String, _PendingImageUploadTask> _activeUploadTasks =
      <String, _PendingImageUploadTask>{};

  int get _maxConcurrentImageUploads {
    final raw =
        widget.clipboardConfig?.maxConcurrentImageUploads ??
        defaultMaxConcurrentImageUploads;
    return raw < 1 ? 1 : raw;
  }

  bool _pumpImageUploadQueueLocked() {
    var changed = false;
    while (_activeUploadTasks.length < _maxConcurrentImageUploads &&
        _queuedImageTasks.isNotEmpty) {
      final idx = _queuedImageTasks.indexWhere(
        (entry) => !_activeUploadTasks.containsKey(entry.blockId),
      );
      if (idx == -1) {
        break;
      }
      final entry = _queuedImageTasks.removeAt(idx);
      _activeUploadTasks[entry.blockId] = entry.task;
      changed = true;
    }
    return changed;
  }

  void _enqueueImageUploadTasks(
    List<({String blockId, _PendingImageUploadTask task})> entries,
  ) {
    if (entries.isEmpty) {
      return;
    }
    _queuedImageTasks.addAll(entries);
    if (mounted) {
      setState(_pumpImageUploadQueueLocked);
    }
  }

  void _handlePendingUploadSettled(String blockId, int taskId) {
    if (!mounted) {
      return;
    }
    final active = _activeUploadTasks[blockId];
    if (active != null && active.id == taskId) {
      setState(() {
        _activeUploadTasks.remove(blockId);
        _pumpImageUploadQueueLocked();
      });
    } else if (_queuedImageTasks.isNotEmpty) {
      setState(_pumpImageUploadQueueLocked);
    }
  }

  void _dropQueuedUploadsForBlock(String blockId) {
    _queuedImageTasks.removeWhere((entry) => entry.blockId == blockId);
    if (_activeUploadTasks.containsKey(blockId)) {
      _activeUploadTasks.remove(blockId);
      _pumpImageUploadQueueLocked();
    }
  }

  @override
  void initState() {
    super.initState();
    _historyState = createDocumentHistory(
      widget.document,
      maxEntries: _historyMaxEntries,
      coalesceMs: _historyCoalesceMs,
    );
    _lastNotifiedHistoryStatus = getHistoryStatus(_historyState);
    widget.historyController?.attach(
      onUndo: _performUndo,
      onRedo: _performRedo,
      onClear: _clearHistory,
      initialStatus: _lastNotifiedHistoryStatus,
    );
    _syncBlockResources(widget.document);
    _scheduleAutoCreateFirstBlockIfNeeded();
  }

  void _scheduleAutoCreateFirstBlockIfNeeded() {
    if (!widget.enableFeature) {
      _seededFeatureDocumentId = null;
    } else if (hasFeatureBlock(widget.document)) {
      _seededFeatureDocumentId = widget.document.id;
    }
    if (widget.document.blocks.isNotEmpty) {
      _initializedDocumentId = widget.document.id;
    }

    final needsFeature =
        widget.enableFeature &&
        !hasFeatureBlock(widget.document) &&
        _seededFeatureDocumentId != widget.document.id;
    final needsFirstText =
        widget.autoCreateFirstBlock &&
        widget.document.blocks.isEmpty &&
        _initializedDocumentId != widget.document.id;

    if ((!needsFeature && !needsFirstText) ||
        widget.onChanged == null ||
        _autoCreateScheduled) {
      return;
    }
    _autoCreateScheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _autoCreateScheduled = false;
      if (!mounted) {
        return;
      }
      final callback = widget.onChanged;
      final doc = widget.document;
      if (callback == null) {
        return;
      }

      final shouldSeedFeature =
          widget.enableFeature &&
          !hasFeatureBlock(doc) &&
          _seededFeatureDocumentId != doc.id;
      final shouldSeedFirstText =
          widget.autoCreateFirstBlock &&
          doc.blocks.isEmpty &&
          _initializedDocumentId != doc.id;

      if (!shouldSeedFeature && !shouldSeedFirstText) {
        return;
      }

      var seededDoc = doc;
      if (shouldSeedFeature) {
        _seededFeatureDocumentId = doc.id;
        final featureId = generateNextBlockId(seededDoc);
        seededDoc = insertBlock(
          seededDoc,
          createFeatureBlock(featureId),
          index: 0,
        );
      }
      if (shouldSeedFirstText) {
        _initializedDocumentId = doc.id;
        final nextId = generateNextBlockId(seededDoc);
        final insertIdx = shouldSeedFeature ? 1 : 0;
        seededDoc = insertBlock(
          seededDoc,
          createBlockFromVariant(nextId, TextBlockVariant.text),
          index: insertIdx,
        );
      }

      _historyState = createDocumentHistory(
        seededDoc,
        maxEntries: _historyMaxEntries,
        coalesceMs: _historyCoalesceMs,
      );
      _publishHistoryStatus();
      callback(seededDoc);
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncScrollPosition();
  }

  @override
  void didUpdateWidget(covariant DEditorView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!identical(oldWidget.historyController, widget.historyController)) {
      oldWidget.historyController?.detach(expectedOnUndo: _performUndo);
      widget.historyController?.attach(
        onUndo: _performUndo,
        onRedo: _performRedo,
        onClear: _clearHistory,
        initialStatus: getHistoryStatus(_historyState),
      );
    }

    var historyResetOrUpdated = false;
    if (!_historyEnabled) {
      if (_historyState.past.isNotEmpty ||
          _historyState.future.isNotEmpty ||
          !areDocumentsEqual(_historyState.present.document, widget.document)) {
        _historyState = createDocumentHistory(
          widget.document,
          maxEntries: _historyMaxEntries,
          coalesceMs: _historyCoalesceMs,
        );
        _pastedUploadBlockIds.clear();
        _slashPreHistory = null;
        historyResetOrUpdated = true;
      }
    } else if (_historyState.present.document.id != widget.document.id ||
        !areDocumentsEqual(_historyState.present.document, widget.document)) {
      _historyState = createDocumentHistory(
        widget.document,
        maxEntries: _historyMaxEntries,
        coalesceMs: _historyCoalesceMs,
      );
      _pastedUploadBlockIds.clear();
      _slashPreHistory = null;
      _slashMenuBlockId = null;
      _slashHighlightIndex = 0;
      historyResetOrUpdated = true;
    } else if (_historyState.maxEntries != _historyMaxEntries ||
        _historyState.coalesceMs != _historyCoalesceMs) {
      _historyState = updateHistoryConfig(
        _historyState,
        maxEntries: _historyMaxEntries,
        coalesceMs: _historyCoalesceMs,
      );
      historyResetOrUpdated = true;
    }

    if (historyResetOrUpdated ||
        !identical(oldWidget.historyController, widget.historyController)) {
      _publishHistoryStatus(deferNotifications: true);
    }

    _syncBlockResources(widget.document);
    _scheduleAutoCreateFirstBlockIfNeeded();
    if (_focusedBlockId != null &&
        !widget.document.blocks.any((block) => block.id == _focusedBlockId)) {
      _focusedBlockId = null;
    }
    if (_openMenuBlockId != null &&
        !widget.document.blocks.any((block) => block.id == _openMenuBlockId)) {
      _openMenuBlockId = null;
    }
    if (_slashMenuBlockId != null &&
        !widget.document.blocks.any(
          (block) =>
              block.id == _slashMenuBlockId &&
              block is TextLikeBlock &&
              parseSlashQuery(block.text) != null,
        )) {
      _slashMenuBlockId = null;
      _slashHighlightIndex = 0;
      _slashPreHistory = null;
    }
    if (_hoveredBlockId != null &&
        !widget.document.blocks.any((block) => block.id == _hoveredBlockId)) {
      _hoveredBlockId = null;
    }
    if (_hoveredGutterBlockId != null &&
        !widget.document.blocks.any(
          (block) => block.id == _hoveredGutterBlockId,
        )) {
      _hoveredGutterBlockId = null;
    }
    if ((_draggingBlockId != null &&
            !widget.document.blocks.any(
              (block) => block.id == _draggingBlockId,
            )) ||
        (_pressedHandleBlockId != null &&
            !widget.document.blocks.any(
              (block) => block.id == _pressedHandleBlockId,
            ))) {
      _clearDragState(notify: false);
    }
  }

  @override
  void dispose() {
    widget.historyController?.detach(expectedOnUndo: _performUndo);
    _stopAutoScroll();
    _activeDragSession = null;
    _hideScrollSlotsTimer?.cancel();
    _hideScrollSlotsTimer = null;
    _detachScrollPosition();
    for (final entry in _focusListeners.entries) {
      _focusNodes[entry.key]?.removeListener(entry.value);
    }
    _focusListeners.clear();
    for (final node in _focusNodes.values) {
      node.dispose();
    }
    _focusNodes.clear();
    for (final entry in _altFocusListeners.entries) {
      _altFocusNodes[entry.key]?.removeListener(entry.value);
    }
    _altFocusListeners.clear();
    for (final node in _altFocusNodes.values) {
      node.dispose();
    }
    _altFocusNodes.clear();
    for (final entry in _captionFocusListeners.entries) {
      _captionFocusNodes[entry.key]?.removeListener(entry.value);
    }
    _captionFocusListeners.clear();
    for (final node in _captionFocusNodes.values) {
      node.dispose();
    }
    _captionFocusNodes.clear();
    for (final entry in _chooseImageFocusListeners.entries) {
      _chooseImageFocusNodes[entry.key]?.removeListener(entry.value);
    }
    _chooseImageFocusListeners.clear();
    for (final node in _chooseImageFocusNodes.values) {
      node.dispose();
    }
    _chooseImageFocusNodes.clear();
    for (final controller in _controllers.values) {
      controller.dispose();
    }
    _controllers.clear();
    for (final controller in _altControllers.values) {
      controller.dispose();
    }
    _altControllers.clear();
    for (final controller in _captionControllers.values) {
      controller.dispose();
    }
    _captionControllers.clear();
    _blockRowKeys.clear();
    _editorRootFocusNode.dispose();
    _emptyInsertTriggerFocusNode.dispose();
    _emptyFocusNode.dispose();
    super.dispose();
  }

  void _publishHistoryStatus({bool deferNotifications = false}) {
    final nextStatus = getHistoryStatus(_historyState);
    final controllerChanged =
        widget.historyController?.updateStatus(
          nextStatus,
          notify: !deferNotifications,
        ) ??
        false;
    final callbackChanged = _lastNotifiedHistoryStatus != nextStatus;
    _lastNotifiedHistoryStatus = nextStatus;

    if (!callbackChanged && !controllerChanged) {
      return;
    }

    if (deferNotifications) {
      final controller = widget.historyController;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) {
          return;
        }
        if (controllerChanged &&
            identical(controller, widget.historyController)) {
          controller?.notifyStatusListeners();
        }
        if (callbackChanged) {
          widget.historyConfig?.onStateChanged?.call(nextStatus);
        }
      });
    } else if (callbackChanged) {
      widget.historyConfig?.onStateChanged?.call(nextStatus);
    }
  }

  HistorySelection? _captureCurrentSelection() {
    for (final entry in _controllers.entries) {
      final node = _focusNodes[entry.key];
      if (node != null && node.hasPrimaryFocus) {
        final sel = entry.value.selection;
        final caret = sel.isValid
            ? sel.baseOffset.clamp(0, entry.value.text.length)
            : entry.value.text.length;
        return HistorySelection(
          blockId: entry.key,
          field: HistorySelectionField.text,
          caretOffset: caret,
        );
      }
    }
    for (final entry in _altControllers.entries) {
      final node = _altFocusNodes[entry.key];
      if (node != null && node.hasPrimaryFocus) {
        final sel = entry.value.selection;
        final caret = sel.isValid
            ? sel.baseOffset.clamp(0, entry.value.text.length)
            : entry.value.text.length;
        return HistorySelection(
          blockId: entry.key,
          field: HistorySelectionField.alt,
          caretOffset: caret,
        );
      }
    }
    for (final entry in _captionControllers.entries) {
      final node = _captionFocusNodes[entry.key];
      if (node != null && node.hasPrimaryFocus) {
        final sel = entry.value.selection;
        final caret = sel.isValid
            ? sel.baseOffset.clamp(0, entry.value.text.length)
            : entry.value.text.length;
        return HistorySelection(
          blockId: entry.key,
          field: HistorySelectionField.caption,
          caretOffset: caret,
        );
      }
    }
    final focusedId = _focusedBlockId;
    if (focusedId != null &&
        widget.document.blocks.any((block) => block.id == focusedId)) {
      final block = widget.document.blocks.firstWhere(
        (item) => item.id == focusedId,
      );
      if (block is TextLikeBlock) {
        final controller = _controllers[focusedId];
        final caret = controller != null && controller.selection.isValid
            ? controller.selection.baseOffset.clamp(0, controller.text.length)
            : block.text.length;
        return HistorySelection(
          blockId: focusedId,
          field: HistorySelectionField.text,
          caretOffset: caret,
        );
      }
      return HistorySelection(
        blockId: focusedId,
        field: HistorySelectionField.block,
      );
    }
    return null;
  }

  bool _hasActiveImeComposing() {
    for (final entry in _controllers.entries) {
      final node = _focusNodes[entry.key];
      if (node != null && node.hasPrimaryFocus) {
        final composing = entry.value.value.composing;
        return composing.isValid && !composing.isCollapsed;
      }
    }
    for (final entry in _altControllers.entries) {
      final node = _altFocusNodes[entry.key];
      if (node != null && node.hasPrimaryFocus) {
        final composing = entry.value.value.composing;
        return composing.isValid && !composing.isCollapsed;
      }
    }
    for (final entry in _captionControllers.entries) {
      final node = _captionFocusNodes[entry.key];
      if (node != null && node.hasPrimaryFocus) {
        final composing = entry.value.value.composing;
        return composing.isValid && !composing.isCollapsed;
      }
    }
    return false;
  }

  void _commitDocumentChange(
    DocumentEnvelopeV1 nextDoc, {
    String? coalesceKey,
    HistorySelection? selectionBefore,
    bool hasSelectionBefore = false,
    HistorySelection? selectionAfter,
    bool hasSelectionAfter = false,
    bool forceNewEntry = false,
    bool amendPresent = false,
    String? amendCoalesceKey,
  }) {
    final callback = widget.onChanged;
    if (callback == null) {
      return;
    }
    if (_historyEnabled) {
      if (amendPresent) {
        _historyState = hasSelectionAfter
            ? replaceHistoryPresent(
                _historyState,
                nextDoc,
                coalesceKey: amendCoalesceKey,
                selection: selectionAfter,
              )
            : replaceHistoryPresent(
                _historyState,
                nextDoc,
                coalesceKey: amendCoalesceKey,
              );
      } else {
        final resolvedBefore = hasSelectionBefore
            ? selectionBefore
            : _captureCurrentSelection();
        final timestampMs = DateTime.now().millisecondsSinceEpoch;
        if (hasSelectionAfter) {
          _historyState = recordHistoryChange(
            _historyState,
            nextDoc,
            coalesceKey: coalesceKey,
            timestampMs: timestampMs,
            selectionBefore: resolvedBefore,
            selectionAfter: selectionAfter,
            forceNewEntry: forceNewEntry,
          );
        } else {
          _historyState = recordHistoryChange(
            _historyState,
            nextDoc,
            coalesceKey: coalesceKey,
            timestampMs: timestampMs,
            selectionBefore: resolvedBefore,
            forceNewEntry: forceNewEntry,
          );
        }
      }
      _publishHistoryStatus();
    }
    callback(nextDoc);
  }

  void _restoreHistorySelection(
    DocumentEnvelopeV1 nextDoc,
    HistorySelection? selection,
  ) {
    final blockId = selection?.blockId;
    EditorBlock? restoredBlock;
    if (blockId != null) {
      for (final block in nextDoc.blocks) {
        if (block.id == blockId) {
          restoredBlock = block;
          break;
        }
      }
    }

    if (restoredBlock == null) {
      setState(() {
        _focusedBlockId = null;
        _openMenuBlockId = null;
      });
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) {
          return;
        }
        if (nextDoc.blocks.isEmpty &&
            _emptyInsertTriggerFocusNode.context != null) {
          _emptyInsertTriggerFocusNode.requestFocus();
        } else {
          _editorRootFocusNode.requestFocus();
        }
      });
      return;
    }

    final targetId = restoredBlock.id;
    final field = selection?.field;
    final caret = selection?.caretOffset;
    setState(() {
      _focusedBlockId = targetId;
      _openMenuBlockId = field == HistorySelectionField.alt ? targetId : null;
    });

    void focusFieldNode(
      FocusNode? node,
      TextEditingController? controller, {
      bool allowRetry = false,
    }) {
      if (node != null && node.context != null) {
        node.requestFocus();
        if (controller != null && caret != null) {
          final clamped = caret.clamp(0, controller.text.length);
          controller.selection = TextSelection.collapsed(offset: clamped);
        }
        return;
      }
      if (allowRetry) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted) {
            return;
          }
          focusFieldNode(node, controller);
        });
        return;
      }
      if (_focusNodes[targetId]?.context != null) {
        _focusNodes[targetId]!.requestFocus();
      } else {
        _editorRootFocusNode.requestFocus();
      }
    }

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      switch (field) {
        case HistorySelectionField.text:
          focusFieldNode(_focusNodes[targetId], _controllers[targetId]);
        case HistorySelectionField.alt:
          focusFieldNode(
            _altFocusNodes[targetId],
            _altControllers[targetId],
            allowRetry: true,
          );
        case HistorySelectionField.caption:
          focusFieldNode(
            _captionFocusNodes[targetId],
            _captionControllers[targetId],
            allowRetry: true,
          );
        case HistorySelectionField.block:
        case null:
          focusFieldNode(_focusNodes[targetId], null);
      }
    });
  }

  bool _applyHistoryTransition({
    required bool isUndo,
    bool ignoreWhenComposing = false,
  }) {
    final callback = widget.onChanged;
    if (callback == null || !_historyEnabled || _draggingBlockId != null) {
      return false;
    }
    if (ignoreWhenComposing && _hasActiveImeComposing()) {
      return false;
    }
    final prevDoc = widget.document;
    final result = isUndo
        ? undoHistory(_historyState)
        : redoHistory(_historyState);
    if (!result.changed) {
      return false;
    }

    _historyState = result.state;
    _pastedUploadBlockIds.clear();
    _slashPreHistory = null;
    _slashMenuBlockId = null;
    _slashHighlightIndex = 0;

    final nextIds = result.document.blocks.map((block) => block.id).toSet();
    for (final block in prevDoc.blocks) {
      if (!nextIds.contains(block.id)) {
        _dropQueuedUploadsForBlock(block.id);
      }
    }

    _publishHistoryStatus();
    callback(result.document);
    _restoreHistorySelection(result.document, result.selection);
    return true;
  }

  bool _performUndo() => _applyHistoryTransition(isUndo: true);

  bool _performRedo() => _applyHistoryTransition(isUndo: false);

  void _performShortcutUndo() {
    _applyHistoryTransition(isUndo: true, ignoreWhenComposing: true);
  }

  void _performShortcutRedo() {
    _applyHistoryTransition(isUndo: false, ignoreWhenComposing: true);
  }

  void _clearHistory() {
    _historyState = clearDocumentHistory(
      _historyState,
      document: widget.document,
    );
    _pastedUploadBlockIds.clear();
    _slashPreHistory = null;
    _publishHistoryStatus();
  }

  String? get _activeSlashMenuBlockId {
    final targetId = _slashMenuBlockId;
    if (targetId == null || widget.onChanged == null) {
      return null;
    }
    for (final block in widget.document.blocks) {
      if (block.id == targetId &&
          block is TextLikeBlock &&
          parseSlashQuery(block.text) != null) {
        return targetId;
      }
    }
    return null;
  }

  void _dismissSlashMenu({String? blockId, bool commitBarrier = false}) {
    if (_slashMenuBlockId == null) {
      return;
    }
    if (blockId != null && _slashMenuBlockId != blockId) {
      return;
    }
    _slashPreHistory = null;
    if (commitBarrier && _historyEnabled) {
      _historyState = commitHistoryBarrier(_historyState);
    }
    if (mounted) {
      setState(() {
        _slashMenuBlockId = null;
        _slashHighlightIndex = 0;
      });
    } else {
      _slashMenuBlockId = null;
      _slashHighlightIndex = 0;
    }
  }

  void _syncScrollPosition() {
    final nextPosition = Scrollable.maybeOf(context)?.position;
    if (identical(_scrollPosition, nextPosition)) {
      return;
    }
    _detachScrollPosition();
    _scrollPosition = nextPosition;
    if (nextPosition != null) {
      _lastScrollPixels = nextPosition.hasPixels ? nextPosition.pixels : null;
      nextPosition.addListener(_handleScrollTick);
      nextPosition.isScrollingNotifier.addListener(_handleIsScrollingChanged);
    }
  }

  void _detachScrollPosition() {
    final position = _scrollPosition;
    if (position != null) {
      position.removeListener(_handleScrollTick);
      position.isScrollingNotifier.removeListener(_handleIsScrollingChanged);
      _scrollPosition = null;
      _lastScrollPixels = null;
    }
  }

  void _revealScrollSlots({required bool scheduleHideImmediately}) {
    _hideScrollSlotsTimer?.cancel();
    _hideScrollSlotsTimer = null;
    if (!_isScrollSlotsVisible && mounted) {
      setState(() {
        _isScrollSlotsVisible = true;
      });
    }
    if (scheduleHideImmediately) {
      _scheduleHideScrollSlots();
    }
  }

  void _scheduleHideScrollSlots() {
    _hideScrollSlotsTimer?.cancel();
    _hideScrollSlotsTimer = Timer(const Duration(seconds: 1), () {
      _hideScrollSlotsTimer = null;
      if (!mounted) {
        return;
      }
      if (_isScrollSlotsVisible) {
        setState(() {
          _isScrollSlotsVisible = false;
        });
      }
    });
  }

  void _handleIsScrollingChanged() {
    final position = _scrollPosition;
    if (position == null) {
      return;
    }
    if (position.isScrollingNotifier.value) {
      _revealScrollSlots(scheduleHideImmediately: false);
    } else if (_isScrollSlotsVisible) {
      _scheduleHideScrollSlots();
    }
  }

  void _handleScrollTick() {
    final position = _scrollPosition;
    if (position == null || !position.hasPixels) {
      return;
    }
    final pixels = position.pixels;
    if (_lastScrollPixels == pixels) {
      return;
    }
    _lastScrollPixels = pixels;
    _revealScrollSlots(
      scheduleHideImmediately: !position.isScrollingNotifier.value,
    );
  }

  _InsertSlotVisibilityMode _resolveInsertSlotVisibilityMode(
    BuildContext context,
  ) {
    final platform = Theme.of(context).platform;
    final isMobile =
        platform == TargetPlatform.iOS || platform == TargetPlatform.android;
    if (isMobile) {
      return _InsertSlotVisibilityMode.scrollTriggered;
    }
    if (kIsWeb) {
      return _InsertSlotVisibilityMode.hoverTriggered;
    }
    return _InsertSlotVisibilityMode.alwaysVisible;
  }

  void _ensureFocusNode(String blockId) {
    if (_focusNodes.containsKey(blockId)) {
      return;
    }
    final node = FocusNode(
      debugLabel: 'd-editor-block-$blockId',
      onKeyEvent: (FocusNode focusNode, KeyEvent event) =>
          _handleBlockKeyEvent(blockId, focusNode, event),
    );
    void listener() {
      if (!mounted) {
        return;
      }
      if (node.hasFocus && _focusedBlockId != blockId) {
        if (!_isVerticalArrowNavigating) {
          _preferredCaretGlobalX = null;
        }
        _historyState = commitHistoryBarrier(_historyState);
        if (_slashMenuBlockId != null && _slashMenuBlockId != blockId) {
          _slashPreHistory = null;
        }
        setState(() {
          _focusedBlockId = blockId;
          if (_openMenuBlockId != blockId) {
            _openMenuBlockId = null;
          }
          if (_slashMenuBlockId != null && _slashMenuBlockId != blockId) {
            _slashMenuBlockId = null;
            _slashHighlightIndex = 0;
          }
        });
      } else if (!node.hasFocus) {
        if (_slashMenuBlockId == blockId) {
          _dismissSlashMenu(blockId: blockId, commitBarrier: true);
        }
        _historyState = commitHistoryBarrier(_historyState);
      }
    }

    node.addListener(listener);
    _focusNodes[blockId] = node;
    _focusListeners[blockId] = listener;
  }

  void _ensureImageFieldFocusNodes(String blockId) {
    if (!_altFocusNodes.containsKey(blockId)) {
      final altNode = FocusNode(debugLabel: 'd-editor-image-alt-$blockId');
      void altListener() {
        if (!mounted) {
          return;
        }
        if (altNode.hasFocus && _focusedBlockId != blockId) {
          _historyState = commitHistoryBarrier(_historyState);
          setState(() {
            _focusedBlockId = blockId;
            if (_openMenuBlockId != blockId) {
              _openMenuBlockId = null;
            }
          });
        } else if (!altNode.hasFocus) {
          _historyState = commitHistoryBarrier(_historyState);
        }
      }

      altNode.addListener(altListener);
      _altFocusNodes[blockId] = altNode;
      _altFocusListeners[blockId] = altListener;
    }

    if (!_captionFocusNodes.containsKey(blockId)) {
      final captionNode = FocusNode(
        debugLabel: 'd-editor-image-caption-$blockId',
        onKeyEvent: (FocusNode focusNode, KeyEvent event) =>
            _handleImageCaptionKeyEvent(blockId, focusNode, event),
      );
      void captionListener() {
        if (!mounted) {
          return;
        }
        if (captionNode.hasFocus && _focusedBlockId != blockId) {
          if (!_isVerticalArrowNavigating) {
            _preferredCaretGlobalX = null;
          }
          _historyState = commitHistoryBarrier(_historyState);
          setState(() {
            _focusedBlockId = blockId;
            if (_openMenuBlockId != blockId) {
              _openMenuBlockId = null;
            }
          });
        } else if (!captionNode.hasFocus) {
          _historyState = commitHistoryBarrier(_historyState);
        }
      }

      captionNode.addListener(captionListener);
      _captionFocusNodes[blockId] = captionNode;
      _captionFocusListeners[blockId] = captionListener;
    }

    if (!_chooseImageFocusNodes.containsKey(blockId)) {
      final chooseNode = FocusNode(
        debugLabel: 'd-editor-image-choose-$blockId',
      );
      void chooseListener() {
        if (!mounted) {
          return;
        }
        if (chooseNode.hasFocus && _focusedBlockId != blockId) {
          _historyState = commitHistoryBarrier(_historyState);
          if (_slashMenuBlockId != null && _slashMenuBlockId != blockId) {
            _slashPreHistory = null;
          }
          setState(() {
            _focusedBlockId = blockId;
            if (_openMenuBlockId != blockId) {
              _openMenuBlockId = null;
            }
            if (_slashMenuBlockId != null && _slashMenuBlockId != blockId) {
              _slashMenuBlockId = null;
              _slashHighlightIndex = 0;
            }
          });
        }
      }

      chooseNode.addListener(chooseListener);
      _chooseImageFocusNodes[blockId] = chooseNode;
      _chooseImageFocusListeners[blockId] = chooseListener;
    }

    if (!_chooseImageFocusNodes.containsKey(blockId)) {
      final chooseNode = FocusNode(
        debugLabel: 'd-editor-image-choose-$blockId',
      );
      void chooseListener() {
        if (!mounted) {
          return;
        }
        if (chooseNode.hasFocus && _focusedBlockId != blockId) {
          _historyState = commitHistoryBarrier(_historyState);
          if (_slashMenuBlockId != null && _slashMenuBlockId != blockId) {
            _slashPreHistory = null;
          }
          setState(() {
            _focusedBlockId = blockId;
            if (_openMenuBlockId != blockId) {
              _openMenuBlockId = null;
            }
            if (_slashMenuBlockId != null && _slashMenuBlockId != blockId) {
              _slashMenuBlockId = null;
              _slashHighlightIndex = 0;
            }
          });
        }
      }

      chooseNode.addListener(chooseListener);
      _chooseImageFocusNodes[blockId] = chooseNode;
      _chooseImageFocusListeners[blockId] = chooseListener;
    }
  }

  _ArrowNavDirection? _arrowDirectionForKey(LogicalKeyboardKey key) {
    if (key == LogicalKeyboardKey.arrowUp) {
      return _ArrowNavDirection.up;
    }
    if (key == LogicalKeyboardKey.arrowDown) {
      return _ArrowNavDirection.down;
    }
    if (key == LogicalKeyboardKey.arrowLeft) {
      return _ArrowNavDirection.left;
    }
    if (key == LogicalKeyboardKey.arrowRight) {
      return _ArrowNavDirection.right;
    }
    return null;
  }

  _ArrowNavTarget? _resolveAdjacentBlockNavigation(
    String currentBlockId,
    _ArrowNavField currentField,
    _ArrowNavDirection direction,
  ) {
    final blocks = widget.document.blocks;
    final currentIndex = blocks.indexWhere((b) => b.id == currentBlockId);
    if (currentIndex == -1) {
      return null;
    }
    final currentBlock = blocks[currentIndex];
    final isBackward =
        direction == _ArrowNavDirection.up ||
        direction == _ArrowNavDirection.left;
    final isVertical =
        direction == _ArrowNavDirection.up ||
        direction == _ArrowNavDirection.down;

    if (currentBlock is ImageLikeBlock) {
      if (currentField == _ArrowNavField.block && !isBackward) {
        return _ArrowNavTarget(
          blockId: currentBlock.id,
          field: _ArrowNavField.caption,
          placement: isVertical
              ? _ArrowNavPlacement.firstLine
              : _ArrowNavPlacement.start,
        );
      }
      if (currentField == _ArrowNavField.caption && isBackward) {
        return _ArrowNavTarget(
          blockId: currentBlock.id,
          field: _ArrowNavField.block,
          placement: _ArrowNavPlacement.start,
        );
      }
    }

    final adjacentIndex = isBackward ? currentIndex - 1 : currentIndex + 1;
    if (adjacentIndex < 0 || adjacentIndex >= blocks.length) {
      return null;
    }
    final targetBlock = blocks[adjacentIndex];
    if (targetBlock is ImageLikeBlock) {
      if (isBackward) {
        return _ArrowNavTarget(
          blockId: targetBlock.id,
          field: _ArrowNavField.caption,
          placement: isVertical
              ? _ArrowNavPlacement.lastLine
              : _ArrowNavPlacement.end,
        );
      }
      return _ArrowNavTarget(
        blockId: targetBlock.id,
        field: _ArrowNavField.block,
        placement: _ArrowNavPlacement.start,
      );
    }

    return _ArrowNavTarget(
      blockId: targetBlock.id,
      field: _ArrowNavField.text,
      placement: isBackward
          ? (isVertical ? _ArrowNavPlacement.lastLine : _ArrowNavPlacement.end)
          : (isVertical
                ? _ArrowNavPlacement.firstLine
                : _ArrowNavPlacement.start),
    );
  }

  ({bool isFirstLine, bool isLastLine, double? caretGlobalX})
  _inspectTextCaretVisualState(FocusNode? node, String text, int offset) {
    final clamped = offset.clamp(0, text.length);
    final editableState = node?.context
        ?.findAncestorStateOfType<EditableTextState>();
    final renderEditable = editableState?.renderEditable;
    if (renderEditable == null || !renderEditable.hasSize) {
      return (
        isFirstLine: !text.substring(0, clamped).contains('\n'),
        isLastLine: !text.substring(clamped).contains('\n'),
        caretGlobalX: null,
      );
    }
    if (text.isEmpty) {
      final rect = renderEditable.getLocalRectForCaret(
        const TextPosition(offset: 0),
      );
      final globalX = renderEditable.localToGlobal(Offset(rect.left, 0)).dx;
      return (isFirstLine: true, isLastLine: true, caretGlobalX: globalX);
    }
    final caretRect = renderEditable.getLocalRectForCaret(
      TextPosition(offset: clamped),
    );
    final firstRect = renderEditable.getLocalRectForCaret(
      const TextPosition(offset: 0),
    );
    final lastRect = renderEditable.getLocalRectForCaret(
      TextPosition(offset: text.length),
    );
    final tolerance = (caretRect.height > 0 ? caretRect.height * 0.5 : 4.0)
        .clamp(2.0, double.infinity);
    final isFirstLine = (caretRect.top - firstRect.top).abs() < tolerance;
    final isLastLine = text.endsWith('\n') && clamped < text.length
        ? false
        : (lastRect.top - caretRect.top).abs() < tolerance;
    final globalX = renderEditable.localToGlobal(Offset(caretRect.left, 0)).dx;
    return (
      isFirstLine: isFirstLine,
      isLastLine: isLastLine,
      caretGlobalX: globalX,
    );
  }

  int _resolveVisualLineCaretOffset(
    FocusNode? node,
    String text, {
    required bool isFirstLine,
    required double? preferredGlobalX,
  }) {
    final fallback = isFirstLine ? 0 : text.length;
    if (text.isEmpty || preferredGlobalX == null) {
      return fallback;
    }
    if (!isFirstLine && text.endsWith('\n')) {
      return text.length;
    }
    final editableState = node?.context
        ?.findAncestorStateOfType<EditableTextState>();
    final renderEditable = editableState?.renderEditable;
    if (renderEditable == null || !renderEditable.hasSize) {
      return fallback;
    }
    final edgeRect = renderEditable.getLocalRectForCaret(
      TextPosition(offset: fallback),
    );
    final localX = renderEditable
        .globalToLocal(Offset(preferredGlobalX, 0))
        .dx
        .clamp(0.0, renderEditable.size.width);
    final globalPoint = renderEditable.localToGlobal(
      Offset(localX, edgeRect.center.dy),
    );
    final pos = renderEditable.getPositionForPoint(globalPoint);
    return pos.offset.clamp(0, text.length);
  }

  bool _performArrowNavigation(
    String blockId,
    _ArrowNavField sourceField,
    _ArrowNavDirection direction,
    double? caretGlobalX,
  ) {
    final target = _resolveAdjacentBlockNavigation(
      blockId,
      sourceField,
      direction,
    );
    if (target == null) {
      return false;
    }

    final isVertical =
        direction == _ArrowNavDirection.up ||
        direction == _ArrowNavDirection.down;
    if (!isVertical) {
      _preferredCaretGlobalX = null;
    } else if (_preferredCaretGlobalX == null && caretGlobalX != null) {
      _preferredCaretGlobalX = caretGlobalX;
    }

    final capturedPreferredX = isVertical ? _preferredCaretGlobalX : null;
    _historyState = commitHistoryBarrier(_historyState);
    _isVerticalArrowNavigating = isVertical;
    setState(() {
      _openMenuBlockId = null;
      _focusedBlockId = target.blockId;
    });

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      _isVerticalArrowNavigating = false;
      final FocusNode? targetNode;
      final TextEditingController? targetController;
      switch (target.field) {
        case _ArrowNavField.block:
          targetNode = _focusNodes[target.blockId];
          targetController = null;
        case _ArrowNavField.text:
          targetNode = _focusNodes[target.blockId];
          targetController = _controllers[target.blockId];
        case _ArrowNavField.caption:
          targetNode = _captionFocusNodes[target.blockId];
          targetController = _captionControllers[target.blockId];
      }

      targetNode?.requestFocus();
      if (targetController != null) {
        final targetText = targetController.text;
        final int nextOffset;
        switch (target.placement) {
          case _ArrowNavPlacement.start:
            nextOffset = 0;
          case _ArrowNavPlacement.end:
            nextOffset = targetText.length;
          case _ArrowNavPlacement.firstLine:
            nextOffset = _resolveVisualLineCaretOffset(
              targetNode,
              targetText,
              isFirstLine: true,
              preferredGlobalX: capturedPreferredX,
            );
          case _ArrowNavPlacement.lastLine:
            nextOffset = _resolveVisualLineCaretOffset(
              targetNode,
              targetText,
              isFirstLine: false,
              preferredGlobalX: capturedPreferredX,
            );
        }
        targetController.selection = TextSelection.collapsed(
          offset: nextOffset.clamp(0, targetText.length),
        );
      } else {
        final targetContext = _blockRowKeys[target.blockId]?.currentContext;
        if (targetContext != null && targetContext.mounted) {
          Scrollable.ensureVisible(
            targetContext,
            alignmentPolicy: isVertical && direction == _ArrowNavDirection.up
                ? ScrollPositionAlignmentPolicy.keepVisibleAtStart
                : ScrollPositionAlignmentPolicy.keepVisibleAtEnd,
          );
        }
      }
    });

    return true;
  }

  KeyEventResult _handleImageCaptionKeyEvent(
    String blockId,
    FocusNode node,
    KeyEvent event,
  ) {
    if (widget.onChanged == null) {
      return KeyEventResult.ignored;
    }
    if (event is! KeyDownEvent && event is! KeyRepeatEvent) {
      return KeyEventResult.ignored;
    }
    final hardware = HardwareKeyboard.instance;
    if (hardware.isShiftPressed ||
        hardware.isControlPressed ||
        hardware.isMetaPressed ||
        hardware.isAltPressed) {
      return KeyEventResult.ignored;
    }

    final arrowDirection = _arrowDirectionForKey(event.logicalKey);
    if (arrowDirection == null) {
      return KeyEventResult.ignored;
    }

    final controller = _captionControllers[blockId];
    if (controller == null) {
      return KeyEventResult.ignored;
    }
    if (controller.value.composing.isValid &&
        !controller.value.composing.isCollapsed) {
      return KeyEventResult.ignored;
    }
    final selection = controller.selection;
    if (!selection.isValid || !selection.isCollapsed) {
      _preferredCaretGlobalX = null;
      return KeyEventResult.ignored;
    }

    final text = controller.text;
    final offset = selection.baseOffset.clamp(0, text.length);

    switch (arrowDirection) {
      case _ArrowNavDirection.left:
        if (offset == 0 &&
            _performArrowNavigation(
              blockId,
              _ArrowNavField.caption,
              _ArrowNavDirection.left,
              null,
            )) {
          return KeyEventResult.handled;
        }
        _preferredCaretGlobalX = null;
        return KeyEventResult.ignored;
      case _ArrowNavDirection.right:
        if (offset == text.length &&
            _performArrowNavigation(
              blockId,
              _ArrowNavField.caption,
              _ArrowNavDirection.right,
              null,
            )) {
          return KeyEventResult.handled;
        }
        _preferredCaretGlobalX = null;
        return KeyEventResult.ignored;
      case _ArrowNavDirection.up:
        final visual = _inspectTextCaretVisualState(node, text, offset);
        if (visual.isFirstLine &&
            _performArrowNavigation(
              blockId,
              _ArrowNavField.caption,
              _ArrowNavDirection.up,
              visual.caretGlobalX,
            )) {
          return KeyEventResult.handled;
        }
        return KeyEventResult.ignored;
      case _ArrowNavDirection.down:
        final visual = _inspectTextCaretVisualState(node, text, offset);
        if (visual.isLastLine &&
            _performArrowNavigation(
              blockId,
              _ArrowNavField.caption,
              _ArrowNavDirection.down,
              visual.caretGlobalX,
            )) {
          return KeyEventResult.handled;
        }
        return KeyEventResult.ignored;
    }
  }

  KeyEventResult _handleBlockKeyEvent(
    String blockId,
    FocusNode node,
    KeyEvent event,
  ) {
    if (widget.onChanged == null) {
      return KeyEventResult.ignored;
    }
    final hardware = HardwareKeyboard.instance;
    if (hardware.isShiftPressed ||
        hardware.isControlPressed ||
        hardware.isMetaPressed ||
        hardware.isAltPressed) {
      return KeyEventResult.ignored;
    }

    final key = event.logicalKey;

    if (_activeSlashMenuBlockId == blockId) {
      final controller = _controllers[blockId];
      final isComposing =
          controller != null &&
          controller.value.composing.isValid &&
          !controller.value.composing.isCollapsed;
      if (!isComposing) {
        TextLikeBlock? slashBlock;
        for (final item in widget.document.blocks) {
          if (item.id == blockId && item is TextLikeBlock) {
            slashBlock = item;
            break;
          }
        }
        final slashQuery = slashBlock != null
            ? parseSlashQuery(slashBlock.text)
            : null;
        if (slashQuery != null) {
          final slashOptions = filterSlashOptions(slashQuery);
          final clampedIndex = slashOptions.isEmpty
              ? 0
              : _slashHighlightIndex.clamp(0, slashOptions.length - 1);

          if (key == LogicalKeyboardKey.escape) {
            if (event is KeyDownEvent) {
              _dismissSlashMenu(blockId: blockId, commitBarrier: true);
            }
            return KeyEventResult.handled;
          }
          if (key == LogicalKeyboardKey.arrowDown ||
              key == LogicalKeyboardKey.arrowUp) {
            if ((event is KeyDownEvent || event is KeyRepeatEvent) &&
                slashOptions.isNotEmpty) {
              setState(() {
                _slashHighlightIndex = stepSlashHighlightIndex(
                  clampedIndex,
                  slashOptions.length,
                  next: key == LogicalKeyboardKey.arrowDown,
                );
              });
            }
            return KeyEventResult.handled;
          }
          if (key == LogicalKeyboardKey.enter ||
              key == LogicalKeyboardKey.numpadEnter ||
              key == LogicalKeyboardKey.tab) {
            if (slashOptions.isNotEmpty) {
              if (event is KeyDownEvent) {
                _handleSelectSlashComponent(
                  blockId,
                  slashOptions[clampedIndex].kind,
                );
              }
              return KeyEventResult.handled;
            }
            if (key == LogicalKeyboardKey.enter ||
                key == LogicalKeyboardKey.numpadEnter) {
              if (event is KeyDownEvent) {
                _dismissSlashMenu(blockId: blockId, commitBarrier: true);
              }
              return KeyEventResult.handled;
            }
          }
        }
      }
    }

    if (key == LogicalKeyboardKey.escape &&
        event is KeyDownEvent &&
        _openMenuBlockId != null) {
      _closeBlockMenu();
      return KeyEventResult.handled;
    }

    final arrowDirection = _arrowDirectionForKey(key);
    if (arrowDirection != null) {
      if (event is! KeyDownEvent && event is! KeyRepeatEvent) {
        return KeyEventResult.ignored;
      }
      if (!node.hasPrimaryFocus) {
        return KeyEventResult.ignored;
      }
      final blockIndex = widget.document.blocks.indexWhere(
        (block) => block.id == blockId,
      );
      if (blockIndex == -1) {
        return KeyEventResult.ignored;
      }
      final block = widget.document.blocks[blockIndex];

      if (block is ImageLikeBlock) {
        return _performArrowNavigation(
              blockId,
              _ArrowNavField.block,
              arrowDirection,
              null,
            )
            ? KeyEventResult.handled
            : KeyEventResult.ignored;
      }

      if (block is TextLikeBlock) {
        final controller = _controllers[blockId];
        if (controller == null) {
          return KeyEventResult.ignored;
        }
        if (controller.value.composing.isValid &&
            !controller.value.composing.isCollapsed) {
          return KeyEventResult.ignored;
        }
        final selection = controller.selection;
        if (!selection.isValid || !selection.isCollapsed) {
          _preferredCaretGlobalX = null;
          return KeyEventResult.ignored;
        }
        final text = controller.text;
        final offset = selection.baseOffset.clamp(0, text.length);

        switch (arrowDirection) {
          case _ArrowNavDirection.left:
            if (offset == 0 &&
                _performArrowNavigation(
                  blockId,
                  _ArrowNavField.text,
                  _ArrowNavDirection.left,
                  null,
                )) {
              return KeyEventResult.handled;
            }
            _preferredCaretGlobalX = null;
            return KeyEventResult.ignored;
          case _ArrowNavDirection.right:
            if (offset == text.length &&
                _performArrowNavigation(
                  blockId,
                  _ArrowNavField.text,
                  _ArrowNavDirection.right,
                  null,
                )) {
              return KeyEventResult.handled;
            }
            _preferredCaretGlobalX = null;
            return KeyEventResult.ignored;
          case _ArrowNavDirection.up:
            final visual = _inspectTextCaretVisualState(node, text, offset);
            if (visual.isFirstLine &&
                _performArrowNavigation(
                  blockId,
                  _ArrowNavField.text,
                  _ArrowNavDirection.up,
                  visual.caretGlobalX,
                )) {
              return KeyEventResult.handled;
            }
            return KeyEventResult.ignored;
          case _ArrowNavDirection.down:
            final visual = _inspectTextCaretVisualState(node, text, offset);
            if (visual.isLastLine &&
                _performArrowNavigation(
                  blockId,
                  _ArrowNavField.text,
                  _ArrowNavDirection.down,
                  visual.caretGlobalX,
                )) {
              return KeyEventResult.handled;
            }
            return KeyEventResult.ignored;
        }
      }
    }

    if (key == LogicalKeyboardKey.enter ||
        key == LogicalKeyboardKey.numpadEnter) {
      if (event is! KeyDownEvent && event is! KeyRepeatEvent) {
        return KeyEventResult.ignored;
      }
      final blockIndex = widget.document.blocks.indexWhere(
        (block) => block.id == blockId,
      );
      if (blockIndex == -1) {
        return KeyEventResult.ignored;
      }
      final block = widget.document.blocks[blockIndex];
      if (block is ImageLikeBlock) {
        if (!node.hasPrimaryFocus) {
          return KeyEventResult.ignored;
        }
        if (event is KeyDownEvent) {
          _handleInsertTextAfterBlock(blockId);
        }
        return KeyEventResult.handled;
      }
      if (block is! TextLikeBlock) {
        return KeyEventResult.ignored;
      }
      final controller = _controllers[blockId];
      if (controller != null &&
          controller.value.composing.isValid &&
          !controller.value.composing.isCollapsed) {
        return KeyEventResult.ignored;
      }
      if (event is KeyDownEvent) {
        _handleInsertTextAfterBlock(blockId);
      }
      return KeyEventResult.handled;
    }

    if (key == LogicalKeyboardKey.backspace ||
        key == LogicalKeyboardKey.delete) {
      if (event is! KeyDownEvent || !node.hasPrimaryFocus) {
        return KeyEventResult.ignored;
      }
      final blockIndex = widget.document.blocks.indexWhere(
        (block) => block.id == blockId,
      );
      if (blockIndex == -1) {
        return KeyEventResult.ignored;
      }
      final block = widget.document.blocks[blockIndex];
      final direction = key == LogicalKeyboardKey.backspace
          ? _DeleteFocusDirection.previous
          : _DeleteFocusDirection.next;

      if (block is FeatureBlock) {
        return KeyEventResult.handled;
      }

      if (block is ImageBlock) {
        _handleRemoveBlockWithFocus(blockId, direction: direction);
        return KeyEventResult.handled;
      }

      if (block is TextLikeBlock) {
        final controller = _controllers[blockId];
        final isComposing =
            controller != null &&
            controller.value.composing.isValid &&
            !controller.value.composing.isCollapsed;
        final isEmpty =
            block.text.isEmpty &&
            (controller == null || controller.text.isEmpty);
        if (!isComposing && isEmpty) {
          _handleRemoveBlockWithFocus(blockId, direction: direction);
          return KeyEventResult.handled;
        }
        if (!isComposing &&
            key == LogicalKeyboardKey.backspace &&
            blockIndex > 0 &&
            widget.document.blocks[blockIndex - 1] is TextLikeBlock &&
            controller != null &&
            controller.selection.isValid &&
            controller.selection.isCollapsed &&
            controller.selection.baseOffset == 0) {
          _handleMergeWithPreviousTextBlock(blockId);
          return KeyEventResult.handled;
        }
      }
    }

    return KeyEventResult.ignored;
  }

  void _handleMergeWithPreviousTextBlock(String blockId) {
    if (widget.onChanged == null) {
      return;
    }
    final blockIndex = widget.document.blocks.indexWhere(
      (block) => block.id == blockId,
    );
    if (blockIndex <= 0) {
      return;
    }
    final existing = widget.document.blocks[blockIndex];
    final previous = widget.document.blocks[blockIndex - 1];
    if (existing is! TextLikeBlock || previous is! TextLikeBlock) {
      return;
    }

    final mergeResult = mergeTextBlockWithPrevious(widget.document, blockId);
    final targetId = mergeResult.targetBlockId;
    final targetCaret = mergeResult.caretOffset;

    setState(() {
      _openMenuBlockId = null;
      _focusedBlockId = targetId;
    });
    _commitDocumentChange(
      mergeResult.document,
      selectionBefore: HistorySelection(
        blockId: blockId,
        field: HistorySelectionField.text,
        caretOffset: 0,
      ),
      hasSelectionBefore: true,
      selectionAfter: HistorySelection(
        blockId: targetId,
        field: HistorySelectionField.text,
        caretOffset: targetCaret,
      ),
      hasSelectionAfter: true,
    );
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      _focusNodes[targetId]?.requestFocus();
      final targetController = _controllers[targetId];
      if (targetController != null) {
        final clamped = targetCaret.clamp(0, targetController.text.length);
        targetController.selection = TextSelection.collapsed(offset: clamped);
      }
    });
  }

  void _handleInsertTextAfterBlock(String blockId) {
    if (widget.onChanged == null) {
      return;
    }
    if (_activeSlashMenuBlockId == blockId) {
      TextLikeBlock? slashBlock;
      for (final item in widget.document.blocks) {
        if (item.id == blockId && item is TextLikeBlock) {
          slashBlock = item;
          break;
        }
      }
      final query = slashBlock != null
          ? parseSlashQuery(slashBlock.text)
          : null;
      if (query != null) {
        final options = filterSlashOptions(query);
        if (options.isNotEmpty) {
          final clamped = _slashHighlightIndex.clamp(0, options.length - 1);
          _handleSelectSlashComponent(blockId, options[clamped].kind);
        } else {
          _dismissSlashMenu(blockId: blockId, commitBarrier: true);
        }
        return;
      }
    }
    final blockIndex = widget.document.blocks.indexWhere(
      (block) => block.id == blockId,
    );
    if (blockIndex == -1) {
      return;
    }
    final existingBlock = widget.document.blocks[blockIndex];
    if (existingBlock is ImageLikeBlock) {
      final nextId = generateNextBlockId(widget.document);
      final nextBlock = createBlockFromVariant(nextId, TextBlockVariant.text);
      final nextDoc = insertBlock(
        widget.document,
        nextBlock,
        index: blockIndex + 1,
      );
      final selectionBefore = HistorySelection(
        blockId: blockId,
        field: HistorySelectionField.block,
      );

      _slashPreHistory = null;
      setState(() {
        _openMenuBlockId = null;
        _slashMenuBlockId = null;
        _slashHighlightIndex = 0;
        _focusedBlockId = nextId;
      });
      _commitDocumentChange(
        nextDoc,
        selectionBefore: selectionBefore,
        hasSelectionBefore: true,
        selectionAfter: HistorySelection(
          blockId: nextId,
          field: HistorySelectionField.text,
          caretOffset: 0,
        ),
        hasSelectionAfter: true,
      );
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) {
          return;
        }
        _focusNodes[nextId]?.requestFocus();
        final nextController = _controllers[nextId];
        if (nextController != null) {
          nextController.selection = const TextSelection.collapsed(offset: 0);
        }
      });
      return;
    }
    if (existingBlock is! TextLikeBlock) {
      return;
    }
    final existing = existingBlock;

    final controller = _controllers[blockId];
    final selection = controller?.selection;
    final textLen = existing.text.length;
    final int selectionStart;
    final int selectionEnd;
    if (selection != null && selection.isValid) {
      selectionStart = selection.start.clamp(0, textLen);
      selectionEnd = selection.end.clamp(selectionStart, textLen);
    } else {
      selectionStart = textLen;
      selectionEnd = textLen;
    }

    final splitResult = splitTextBlock(
      widget.document,
      blockId,
      selectionStart,
      selectionEnd,
    );
    final nextId = splitResult.insertedBlockId;
    final selectionBefore = HistorySelection(
      blockId: blockId,
      field: HistorySelectionField.text,
      caretOffset: selectionStart,
    );

    setState(() {
      _openMenuBlockId = null;
      _focusedBlockId = nextId;
    });
    _commitDocumentChange(
      splitResult.document,
      selectionBefore: selectionBefore,
      hasSelectionBefore: true,
      selectionAfter: HistorySelection(
        blockId: nextId,
        field: HistorySelectionField.text,
        caretOffset: 0,
      ),
      hasSelectionAfter: true,
    );
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      _focusNodes[nextId]?.requestFocus();
      final nextController = _controllers[nextId];
      if (nextController != null) {
        nextController.selection = const TextSelection.collapsed(offset: 0);
      }
    });
  }

  void _syncController(
    Map<String, TextEditingController> map,
    String blockId,
    String text,
  ) {
    final existing = map[blockId];
    if (existing == null) {
      map[blockId] = TextEditingController(text: text);
    } else if (existing.text != text) {
      existing.value = existing.value.copyWith(
        text: text,
        selection: TextSelection.collapsed(offset: text.length),
        composing: TextRange.empty,
      );
    }
  }

  void _syncRichControllerInMap(
    Map<String, DRichTextEditingController> map,
    String blockId,
    String text,
    List<TextMark> marks,
  ) {
    final existing = map[blockId];
    if (existing == null) {
      map[blockId] = DRichTextEditingController(text: text, marks: marks);
    } else {
      existing.setMarks(marks);
      if (existing.text != text) {
        existing.value = existing.value.copyWith(
          text: text,
          selection: TextSelection.collapsed(offset: text.length),
          composing: TextRange.empty,
        );
      }
    }
  }

  void _syncBlockResources(DocumentEnvelopeV1 doc) {
    final activeTextIds = <String>{};
    final activeImageIds = <String>{};
    final activeAllIds = <String>{};

    for (final block in doc.blocks) {
      activeAllIds.add(block.id);
      _blockRowKeys.putIfAbsent(block.id, GlobalKey.new);
      _ensureFocusNode(block.id);

      if (block is TextLikeBlock) {
        activeTextIds.add(block.id);
        _syncRichControllerInMap(
          _controllers,
          block.id,
          block.text,
          block is TextBlock ? block.marks : const <TextMark>[],
        );
      } else if (block is ImageLikeBlock) {
        activeImageIds.add(block.id);
        _ensureImageFieldFocusNodes(block.id);
        _syncController(_altControllers, block.id, block.alt);
        _syncRichControllerInMap(
          _captionControllers,
          block.id,
          block.caption ?? '',
          block.captionMarks,
        );
      }
    }

    _blockRowKeys.removeWhere((id, _) => !activeAllIds.contains(id));

    final staleTextIds = _controllers.keys
        .where((id) => !activeTextIds.contains(id))
        .toList();
    for (final id in staleTextIds) {
      _controllers.remove(id)?.dispose();
    }

    final staleImageIds = _altControllers.keys
        .where((id) => !activeImageIds.contains(id))
        .toList();
    for (final id in staleImageIds) {
      _altControllers.remove(id)?.dispose();
      _captionControllers.remove(id)?.dispose();
      final altListener = _altFocusListeners.remove(id);
      final altNode = _altFocusNodes.remove(id);
      if (altNode != null) {
        if (altListener != null) {
          altNode.removeListener(altListener);
        }
        altNode.dispose();
      }
      final captionListener = _captionFocusListeners.remove(id);
      final captionNode = _captionFocusNodes.remove(id);
      if (captionNode != null) {
        if (captionListener != null) {
          captionNode.removeListener(captionListener);
        }
        captionNode.dispose();
      }
      final chooseListener = _chooseImageFocusListeners.remove(id);
      final chooseNode = _chooseImageFocusNodes.remove(id);
      if (chooseNode != null) {
        if (chooseListener != null) {
          chooseNode.removeListener(chooseListener);
        }
        chooseNode.dispose();
      }
    }

    final staleFocusIds = _focusNodes.keys
        .where((id) => !activeAllIds.contains(id))
        .toList();
    for (final id in staleFocusIds) {
      final listener = _focusListeners.remove(id);
      final node = _focusNodes.remove(id);
      if (node != null) {
        if (listener != null) {
          node.removeListener(listener);
        }
        node.dispose();
      }
    }
  }

  void _toggleBlockMenu(String blockId) {
    if (widget.onChanged == null) {
      return;
    }
    _dismissSlashMenu(commitBarrier: true);
    setState(() {
      _openMenuBlockId = _openMenuBlockId == blockId ? null : blockId;
    });
  }

  void _closeBlockMenu([String? blockId]) {
    if (_openMenuBlockId == null) {
      return;
    }
    if (blockId != null && _openMenuBlockId != blockId) {
      return;
    }
    setState(() {
      _openMenuBlockId = null;
    });
  }

  void _handleInsert(int index) {
    final callback = widget.onChanged;
    if (callback == null) {
      return;
    }
    final nextId = generateNextBlockId(widget.document);
    final nextBlock = createBlockFromVariant(nextId, TextBlockVariant.text);
    final selectionBefore = _captureCurrentSelection();
    final nextDoc = insertBlock(widget.document, nextBlock, index: index);
    _slashPreHistory = null;
    setState(() {
      _openMenuBlockId = null;
      _slashMenuBlockId = null;
      _slashHighlightIndex = 0;
      _focusedBlockId = nextId;
    });
    _commitDocumentChange(
      nextDoc,
      selectionBefore: selectionBefore,
      hasSelectionBefore: true,
      selectionAfter: HistorySelection(
        blockId: nextId,
        field: HistorySelectionField.text,
        caretOffset: 0,
      ),
      hasSelectionAfter: true,
    );
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      _focusNodes[nextId]?.requestFocus();
      final controller = _controllers[nextId];
      if (controller != null) {
        controller.selection = const TextSelection.collapsed(offset: 0);
      }
    });
  }

  void _handleFocusBlock(String blockId) {
    if (_focusedBlockId != blockId ||
        (_openMenuBlockId != null && _openMenuBlockId != blockId)) {
      _historyState = commitHistoryBarrier(_historyState);
      setState(() {
        _focusedBlockId = blockId;
        if (_openMenuBlockId != blockId) {
          _openMenuBlockId = null;
        }
      });
    }
    _focusNodes[blockId]?.requestFocus();
  }

  void _handleDismissFocus(String blockId) {
    if (_focusedBlockId != blockId) {
      return;
    }
    if (_slashMenuBlockId == blockId) {
      _slashPreHistory = null;
    }
    _historyState = commitHistoryBarrier(_historyState);
    _focusNodes[blockId]?.unfocus();
    _altFocusNodes[blockId]?.unfocus();
    _captionFocusNodes[blockId]?.unfocus();
    _chooseImageFocusNodes[blockId]?.unfocus();
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _focusedBlockId = null;
      if (_slashMenuBlockId == blockId) {
        _slashMenuBlockId = null;
        _slashHighlightIndex = 0;
      }
    });
  }

  void _handleTextChanged(
    String blockId,
    String nextText, {
    bool forceNewEntry = false,
    List<InlineTextStyle>? activeStyles,
  }) {
    if (widget.onChanged == null) {
      return;
    }
    _preferredCaretGlobalX = null;
    TextLikeBlock? existing;
    for (final block in widget.document.blocks) {
      if (block.id == blockId && block is TextLikeBlock) {
        existing = block;
        break;
      }
    }
    final prevLen = existing?.text.length ?? 0;
    final controller = _controllers[blockId];
    final isComposing =
        controller != null &&
        controller.value.composing.isValid &&
        !controller.value.composing.isCollapsed;
    final nextCaret = controller != null && controller.selection.isValid
        ? controller.selection.baseOffset.clamp(0, nextText.length)
        : nextText.length;
    final nextDoc = applyTextBlockEdit(
      widget.document,
      blockId,
      nextText,
      caretAfter: nextCaret,
      activeStyles: activeStyles,
    );

    final isSlashActiveForBlock = _activeSlashMenuBlockId == blockId;
    if (!isSlashActiveForBlock &&
        existing != null &&
        existing.text.isEmpty &&
        nextText == '/' &&
        !forceNewEntry &&
        !isComposing) {
      _slashPreHistory = _historyEnabled ? _historyState : null;
      setState(() {
        _openMenuBlockId = null;
        _slashMenuBlockId = blockId;
        _slashHighlightIndex = 0;
      });
      _commitDocumentChange(
        nextDoc,
        coalesceKey: 'slash:$blockId',
        selectionBefore: HistorySelection(
          blockId: blockId,
          field: HistorySelectionField.text,
          caretOffset: 0,
        ),
        hasSelectionBefore: true,
        selectionAfter: HistorySelection(
          blockId: blockId,
          field: HistorySelectionField.text,
          caretOffset: nextCaret,
        ),
        hasSelectionAfter: true,
      );
      return;
    }

    if (isSlashActiveForBlock) {
      final nextSlashQuery = parseSlashQuery(nextText);
      if (nextSlashQuery != null) {
        setState(() {
          _slashHighlightIndex = 0;
        });
        _commitDocumentChange(
          nextDoc,
          amendPresent: true,
          amendCoalesceKey: 'slash:$blockId',
          selectionAfter: HistorySelection(
            blockId: blockId,
            field: HistorySelectionField.text,
            caretOffset: nextCaret,
          ),
          hasSelectionAfter: true,
        );
        return;
      }

      final preHistory = _slashPreHistory;
      _slashPreHistory = null;
      setState(() {
        _slashMenuBlockId = null;
        _slashHighlightIndex = 0;
      });
      if (nextText.isEmpty &&
          preHistory != null &&
          _historyEnabled &&
          areDocumentsEqual(preHistory.present.document, nextDoc)) {
        _historyState = preHistory;
        _publishHistoryStatus();
        widget.onChanged?.call(nextDoc);
        return;
      }
      _commitDocumentChange(
        nextDoc,
        selectionBefore: HistorySelection(
          blockId: blockId,
          field: HistorySelectionField.text,
          caretOffset: prevLen,
        ),
        hasSelectionBefore: true,
        selectionAfter: HistorySelection(
          blockId: blockId,
          field: HistorySelectionField.text,
          caretOffset: nextCaret,
        ),
        hasSelectionAfter: true,
      );
      return;
    }

    _commitDocumentChange(
      nextDoc,
      coalesceKey: 'text:$blockId',
      forceNewEntry: forceNewEntry,
      selectionBefore: HistorySelection(
        blockId: blockId,
        field: HistorySelectionField.text,
        caretOffset: prevLen,
      ),
      hasSelectionBefore: true,
      selectionAfter: HistorySelection(
        blockId: blockId,
        field: HistorySelectionField.text,
        caretOffset: nextCaret,
      ),
      hasSelectionAfter: true,
    );
  }

  void _handleSelectSlashComponent(String blockId, SlashComponentKind kind) {
    final callback = widget.onChanged;
    if (callback == null) {
      return;
    }
    TextLikeBlock? existing;
    for (final block in widget.document.blocks) {
      if (block.id == blockId && block is TextLikeBlock) {
        existing = block;
        break;
      }
    }
    if (existing == null) {
      _dismissSlashMenu(blockId: blockId);
      return;
    }
    final EditorBlock nextBlock = switch (kind) {
      SlashComponentKind.heading1 => createBlockFromVariant(
        blockId,
        TextBlockVariant.heading1,
      ),
      SlashComponentKind.heading2 => createBlockFromVariant(
        blockId,
        TextBlockVariant.heading2,
      ),
      SlashComponentKind.heading3 => createBlockFromVariant(
        blockId,
        TextBlockVariant.heading3,
      ),
      SlashComponentKind.text => createBlockFromVariant(
        blockId,
        TextBlockVariant.text,
      ),
      SlashComponentKind.image => createImageBlock(blockId),
    };
    final nextDoc = updateBlock(widget.document, blockId, nextBlock);
    final isImage = kind == SlashComponentKind.image;
    if (isImage) {
      _ensureImageFieldFocusNodes(blockId);
    }

    final preHistory = _slashPreHistory;
    _slashPreHistory = null;
    setState(() {
      _slashMenuBlockId = null;
      _slashHighlightIndex = 0;
      _openMenuBlockId = null;
      _focusedBlockId = blockId;
    });

    final selectionAfter = HistorySelection(
      blockId: blockId,
      field: isImage ? HistorySelectionField.block : HistorySelectionField.text,
      caretOffset: isImage ? null : 0,
    );

    if (_historyEnabled &&
        preHistory != null &&
        areDocumentsEqual(preHistory.present.document, nextDoc)) {
      _historyState = preHistory;
      _publishHistoryStatus();
      callback(nextDoc);
    } else if (_historyEnabled &&
        _historyState.present.coalesceKey == 'slash:$blockId' &&
        _historyState.past.isNotEmpty) {
      _commitDocumentChange(
        nextDoc,
        amendPresent: true,
        selectionAfter: selectionAfter,
        hasSelectionAfter: true,
      );
    } else {
      _commitDocumentChange(
        nextDoc,
        selectionBefore: HistorySelection(
          blockId: blockId,
          field: HistorySelectionField.text,
          caretOffset: existing.text.length,
        ),
        hasSelectionBefore: true,
        selectionAfter: selectionAfter,
        hasSelectionAfter: true,
      );
    }

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      if (isImage) {
        final chooseNode = _chooseImageFocusNodes[blockId];
        if (chooseNode != null && chooseNode.context != null) {
          chooseNode.requestFocus();
        } else {
          _focusNodes[blockId]?.requestFocus();
        }
        return;
      }
      _focusNodes[blockId]?.requestFocus();
      final controller = _controllers[blockId];
      if (controller != null) {
        controller.selection = const TextSelection.collapsed(offset: 0);
      }
    });
  }

  void _handleToggleTextStyle(
    String blockId,
    InlineTextStyle style,
    int selectionStart,
    int selectionEnd,
  ) {
    if (widget.onChanged == null) {
      return;
    }
    final nextDoc = toggleTextBlockStyle(
      widget.document,
      blockId,
      style,
      selectionStart,
      selectionEnd,
    );
    final sel = HistorySelection(
      blockId: blockId,
      field: HistorySelectionField.text,
      caretOffset: selectionEnd,
    );
    _commitDocumentChange(
      nextDoc,
      forceNewEntry: true,
      selectionBefore: sel,
      hasSelectionBefore: true,
      selectionAfter: sel,
      hasSelectionAfter: true,
    );
    final controller = _controllers[blockId];
    if (controller != null) {
      final len = controller.text.length;
      final start = selectionStart.clamp(0, len);
      final end = selectionEnd.clamp(start, len);
      controller.selection = TextSelection(
        baseOffset: start,
        extentOffset: end,
      );
    }
  }

  void _handleVariantChanged(String blockId, TextBlockVariant nextVariant) {
    if (widget.onChanged == null) {
      return;
    }
    TextLikeBlock? existing;
    for (final block in widget.document.blocks) {
      if (block.id == blockId && block is TextLikeBlock) {
        existing = block;
        break;
      }
    }
    final sel = HistorySelection(
      blockId: blockId,
      field: HistorySelectionField.text,
      caretOffset: existing?.text.length,
    );
    _commitDocumentChange(
      convertTextBlock(widget.document, blockId, nextVariant),
      selectionBefore: sel,
      hasSelectionBefore: true,
      selectionAfter: sel,
      hasSelectionAfter: true,
    );
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      _focusNodes[blockId]?.requestFocus();
    });
  }

  void _handleImageChanged(
    String blockId, {
    String? src,
    String? alt,
    ImageBlockWidth? width,
    String? caption,
    List<InlineTextStyle>? captionActiveStyles,
    bool fromUpload = false,
  }) {
    if (widget.onChanged == null) {
      return;
    }
    ImageLikeBlock? existing;
    for (final block in widget.document.blocks) {
      if (block.id == blockId && block is ImageLikeBlock) {
        existing = block;
        break;
      }
    }
    if (existing == null) {
      return;
    }
    final isCaptionOnlyEdit =
        !fromUpload &&
        caption != null &&
        src == null &&
        alt == null &&
        width == null;
    final captionController = _captionControllers[blockId];
    final nextCaptionCaret =
        caption != null &&
            captionController != null &&
            captionController.selection.isValid
        ? captionController.selection.baseOffset.clamp(0, caption.length)
        : (caption?.length ?? 0);
    final nextDoc = isCaptionOnlyEdit
        ? applyImageCaptionEdit(
            widget.document,
            blockId,
            caption,
            caretAfter: nextCaptionCaret,
            activeStyles: captionActiveStyles,
          )
        : updateImageBlock(
            widget.document,
            blockId,
            src: src,
            alt: alt,
            width: width,
            caption: caption,
          );

    if (fromUpload && _pastedUploadBlockIds.remove(blockId)) {
      final pasteKey = 'paste-upload:$blockId';
      if (_historyState.present.coalesceKey == pasteKey &&
          _historyState.past.isNotEmpty) {
        _commitDocumentChange(nextDoc, amendPresent: true);
        return;
      }
    }

    if (!fromUpload &&
        alt != null &&
        src == null &&
        width == null &&
        caption == null) {
      final controller = _altControllers[blockId];
      final nextCaret = controller != null && controller.selection.isValid
          ? controller.selection.baseOffset.clamp(0, alt.length)
          : alt.length;
      _commitDocumentChange(
        nextDoc,
        coalesceKey: 'image-alt:$blockId',
        selectionBefore: HistorySelection(
          blockId: blockId,
          field: HistorySelectionField.alt,
          caretOffset: existing.alt.length,
        ),
        hasSelectionBefore: true,
        selectionAfter: HistorySelection(
          blockId: blockId,
          field: HistorySelectionField.alt,
          caretOffset: nextCaret,
        ),
        hasSelectionAfter: true,
      );
      return;
    }

    if (isCaptionOnlyEdit) {
      final prevCaption = existing.caption ?? '';
      _commitDocumentChange(
        nextDoc,
        coalesceKey: 'image-caption:$blockId',
        selectionBefore: HistorySelection(
          blockId: blockId,
          field: HistorySelectionField.caption,
          caretOffset: prevCaption.length,
        ),
        hasSelectionBefore: true,
        selectionAfter: HistorySelection(
          blockId: blockId,
          field: HistorySelectionField.caption,
          caretOffset: nextCaptionCaret,
        ),
        hasSelectionAfter: true,
      );
      return;
    }

    final blockSel = HistorySelection(
      blockId: blockId,
      field: HistorySelectionField.block,
    );
    _commitDocumentChange(
      nextDoc,
      selectionBefore: blockSel,
      hasSelectionBefore: true,
      selectionAfter: blockSel,
      hasSelectionAfter: true,
    );
  }

  void _handleToggleImageCaptionStyle(
    String blockId,
    InlineTextStyle style,
    int selectionStart,
    int selectionEnd,
  ) {
    if (widget.onChanged == null) {
      return;
    }
    final nextDoc = toggleImageCaptionStyle(
      widget.document,
      blockId,
      style,
      selectionStart,
      selectionEnd,
    );
    final sel = HistorySelection(
      blockId: blockId,
      field: HistorySelectionField.caption,
      caretOffset: selectionEnd,
    );
    _commitDocumentChange(
      nextDoc,
      forceNewEntry: true,
      selectionBefore: sel,
      hasSelectionBefore: true,
      selectionAfter: sel,
      hasSelectionAfter: true,
    );
    final controller = _captionControllers[blockId];
    if (controller != null) {
      final len = controller.text.length;
      final start = selectionStart.clamp(0, len);
      final end = selectionEnd.clamp(start, len);
      controller.selection = TextSelection(
        baseOffset: start,
        extentOffset: end,
      );
    }
  }

  void _stopAutoScroll() {
    _autoScrollTimer?.cancel();
    _autoScrollTimer = null;
  }

  void _clearDragState({bool notify = true}) {
    _stopAutoScroll();
    _activeDragSession = null;
    void reset() {
      _pressedHandleBlockId = null;
      _pendingDragFromIndex = null;
      _pendingDragStartGlobalPosition = Offset.zero;
      _hasPromotedDrag = false;
      _draggingBlockId = null;
      _dragFromIndex = null;
      _dragStartLocalY = 0.0;
      _dragCurrentLocalY = 0.0;
      _dragBlockMidpoints = const <double>[];
      _dropInsertionIndex = null;
    }

    if (notify && mounted) {
      setState(reset);
    } else {
      reset();
    }
  }

  void _promotePendingBlockDrag(Offset currentGlobalPosition) {
    final fromIndex = _pendingDragFromIndex;
    final blockId = _pressedHandleBlockId;
    if (fromIndex == null || blockId == null || _hasPromotedDrag) {
      return;
    }
    final stackBox =
        _editorStackKey.currentContext?.findRenderObject() as RenderBox?;
    if (stackBox == null || !stackBox.hasSize) {
      return;
    }

    final startLocalY = stackBox
        .globalToLocal(_pendingDragStartGlobalPosition)
        .dy;
    final midpoints = <double>[];
    for (final block in widget.document.blocks) {
      final rowBox =
          _blockRowKeys[block.id]?.currentContext?.findRenderObject()
              as RenderBox?;
      if (rowBox != null && rowBox.hasSize) {
        final topLeft = stackBox.globalToLocal(
          rowBox.localToGlobal(Offset.zero),
        );
        midpoints.add(topLeft.dy + rowBox.size.height / 2.0);
      } else {
        midpoints.add(0.0);
      }
    }

    FocusManager.instance.primaryFocus?.unfocus();

    _slashPreHistory = null;
    setState(() {
      _hasPromotedDrag = true;
      _focusedBlockId = null;
      _openMenuBlockId = null;
      _slashMenuBlockId = null;
      _slashHighlightIndex = 0;
      _draggingBlockId = blockId;
      _dragFromIndex = fromIndex;
      _dragStartLocalY = startLocalY;
      _dragCurrentLocalY = startLocalY;
      _dragLastGlobalPosition = currentGlobalPosition;
      _dragBlockMidpoints = midpoints;
      _dropInsertionIndex = null;
    });

    _updateBlockDrag(currentGlobalPosition);
  }

  Drag? _startBlockDrag(int fromIndex, String blockId, Offset globalPosition) {
    if (widget.onChanged == null ||
        _draggingBlockId != null ||
        _activeDragSession != null) {
      return null;
    }
    final stackBox =
        _editorStackKey.currentContext?.findRenderObject() as RenderBox?;
    if (stackBox == null || !stackBox.hasSize) {
      return null;
    }

    late final _BlockHandleDrag session;
    session = _BlockHandleDrag(
      onUpdate: (Offset nextGlobalPosition) {
        if (!identical(_activeDragSession, session)) {
          return;
        }
        if (!_hasPromotedDrag) {
          if ((nextGlobalPosition - _pendingDragStartGlobalPosition).distance <
              _kDragStartThreshold) {
            return;
          }
          _promotePendingBlockDrag(nextGlobalPosition);
          return;
        }
        _updateBlockDrag(nextGlobalPosition);
      },
      onEnd: () {
        if (!identical(_activeDragSession, session)) {
          return;
        }
        if (!_hasPromotedDrag) {
          _clearDragState();
          _toggleBlockMenu(blockId);
          return;
        }
        _finishBlockDrag();
      },
      onCancel: () {
        if (!identical(_activeDragSession, session)) {
          return;
        }
        _clearDragState();
      },
    );

    _activeDragSession = session;
    setState(() {
      _pressedHandleBlockId = blockId;
      _pendingDragFromIndex = fromIndex;
      _pendingDragStartGlobalPosition = globalPosition;
      _hasPromotedDrag = false;
    });

    return session;
  }

  void _updateBlockDrag(Offset globalPosition) {
    final fromIndex = _dragFromIndex;
    if (fromIndex == null || _draggingBlockId == null) {
      return;
    }
    final stackBox =
        _editorStackKey.currentContext?.findRenderObject() as RenderBox?;
    if (stackBox == null || !stackBox.hasSize) {
      return;
    }

    _dragLastGlobalPosition = globalPosition;
    final localY = stackBox.globalToLocal(globalPosition).dy;
    final insertionIndex = _computeInsertionIndexFromMidpoints(
      localY,
      _dragBlockMidpoints,
    );
    final targetIndex = _resolveDropTargetIndex(fromIndex, insertionIndex);
    final nextDropInsertion = targetIndex == null ? null : insertionIndex;

    if (localY != _dragCurrentLocalY ||
        nextDropInsertion != _dropInsertionIndex) {
      setState(() {
        _dragCurrentLocalY = localY;
        _dropInsertionIndex = nextDropInsertion;
      });
    }

    _syncAutoScroll(globalPosition);
  }

  void _syncAutoScroll(Offset globalPosition) {
    final position = _scrollPosition;
    final scrollableState = Scrollable.maybeOf(context);
    final viewportBox =
        scrollableState?.context.findRenderObject() as RenderBox?;
    if (position == null ||
        !position.hasPixels ||
        viewportBox == null ||
        !viewportBox.hasSize) {
      _stopAutoScroll();
      return;
    }

    final viewportTop = viewportBox.localToGlobal(Offset.zero).dy;
    final viewportBottom = viewportTop + viewportBox.size.height;
    final inTopEdge = globalPosition.dy < viewportTop + _kAutoScrollEdgeExtent;
    final inBottomEdge =
        globalPosition.dy > viewportBottom - _kAutoScrollEdgeExtent;

    if (!inTopEdge && !inBottomEdge) {
      _stopAutoScroll();
      return;
    }

    _autoScrollTimer ??= Timer.periodic(const Duration(milliseconds: 16), (_) {
      if (!mounted || _draggingBlockId == null) {
        _stopAutoScroll();
        return;
      }
      final currentPosition = _scrollPosition;
      final currentScrollable = Scrollable.maybeOf(context);
      final currentViewport =
          currentScrollable?.context.findRenderObject() as RenderBox?;
      if (currentPosition == null ||
          !currentPosition.hasPixels ||
          currentViewport == null ||
          !currentViewport.hasSize) {
        _stopAutoScroll();
        return;
      }

      final top = currentViewport.localToGlobal(Offset.zero).dy;
      final bottom = top + currentViewport.size.height;
      final pointerY = _dragLastGlobalPosition.dy;

      var delta = 0.0;
      if (pointerY < top + _kAutoScrollEdgeExtent) {
        final factor =
            ((top + _kAutoScrollEdgeExtent - pointerY) / _kAutoScrollEdgeExtent)
                .clamp(0.0, 2.0);
        delta = -factor * _kAutoScrollMaxStep;
      } else if (pointerY > bottom - _kAutoScrollEdgeExtent) {
        final factor =
            ((pointerY - (bottom - _kAutoScrollEdgeExtent)) /
                    _kAutoScrollEdgeExtent)
                .clamp(0.0, 2.0);
        delta = factor * _kAutoScrollMaxStep;
      } else {
        _stopAutoScroll();
        return;
      }

      final nextPixels = (currentPosition.pixels + delta).clamp(
        currentPosition.minScrollExtent,
        currentPosition.maxScrollExtent,
      );
      if (nextPixels != currentPosition.pixels) {
        currentPosition.jumpTo(nextPixels);
        _updateBlockDrag(_dragLastGlobalPosition);
      }
    });
  }

  void _finishBlockDrag() {
    final fromIndex = _dragFromIndex;
    final insertionIndex = _dropInsertionIndex;
    final movedBlockId = _draggingBlockId;
    final callback = widget.onChanged;

    _clearDragState();

    if (fromIndex == null || insertionIndex == null || callback == null) {
      return;
    }
    final targetIndex = _resolveDropTargetIndex(fromIndex, insertionIndex);
    if (targetIndex == null) {
      return;
    }
    if (fromIndex >= 0 &&
        fromIndex < widget.document.blocks.length &&
        targetIndex >= 0 &&
        targetIndex < widget.document.blocks.length) {
      final sel = movedBlockId != null
          ? HistorySelection(
              blockId: movedBlockId,
              field: HistorySelectionField.block,
            )
          : null;
      _commitDocumentChange(
        moveBlock(widget.document, fromIndex, targetIndex),
        selectionBefore: sel,
        hasSelectionBefore: true,
        selectionAfter: sel,
        hasSelectionAfter: true,
      );
    }
  }

  void _handleRemove(String blockId) {
    if (widget.onChanged == null) {
      return;
    }
    EditorBlock? removed;
    for (final block in widget.document.blocks) {
      if (block.id == blockId) {
        removed = block;
        break;
      }
    }
    if (removed == null || removed is FeatureBlock) {
      return;
    }
    _dropQueuedUploadsForBlock(blockId);
    final nextDoc = removeBlock(widget.document, blockId);
    if (_slashMenuBlockId == blockId) {
      _slashPreHistory = null;
    }
    if (_focusedBlockId == blockId ||
        _openMenuBlockId == blockId ||
        _slashMenuBlockId == blockId ||
        _hoveredBlockId == blockId ||
        _hoveredGutterBlockId == blockId) {
      setState(() {
        if (_focusedBlockId == blockId) {
          _focusedBlockId = null;
        }
        if (_openMenuBlockId == blockId) {
          _openMenuBlockId = null;
        }
        if (_slashMenuBlockId == blockId) {
          _slashMenuBlockId = null;
          _slashHighlightIndex = 0;
        }
        if (_hoveredBlockId == blockId) {
          _hoveredBlockId = null;
        }
        if (_hoveredGutterBlockId == blockId) {
          _hoveredGutterBlockId = null;
        }
      });
    }
    _commitDocumentChange(
      nextDoc,
      selectionBefore: HistorySelection(
        blockId: blockId,
        field: removed is TextLikeBlock
            ? HistorySelectionField.text
            : HistorySelectionField.block,
        caretOffset: removed is TextLikeBlock ? removed.text.length : null,
      ),
      hasSelectionBefore: true,
      hasSelectionAfter: true,
    );
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      if (nextDoc.blocks.isEmpty) {
        _emptyInsertTriggerFocusNode.requestFocus();
      } else {
        _editorRootFocusNode.requestFocus();
      }
    });
  }

  void _handleRemoveBlockWithFocus(
    String blockId, {
    required _DeleteFocusDirection direction,
  }) {
    if (widget.onChanged == null) {
      return;
    }
    final deletedIndex = widget.document.blocks.indexWhere(
      (block) => block.id == blockId,
    );
    if (deletedIndex == -1) {
      return;
    }
    final deletedBlock = widget.document.blocks[deletedIndex];
    if (deletedBlock is FeatureBlock) {
      return;
    }
    final selectionBefore = HistorySelection(
      blockId: blockId,
      field: deletedBlock is TextLikeBlock
          ? HistorySelectionField.text
          : HistorySelectionField.block,
      caretOffset: deletedBlock is TextLikeBlock ? 0 : null,
    );
    _dropQueuedUploadsForBlock(blockId);
    final nextDoc = removeBlock(widget.document, blockId);
    _focusNodes[blockId]?.unfocus();
    if (nextDoc.blocks.isEmpty) {
      if (_slashMenuBlockId == blockId) {
        _slashPreHistory = null;
      }
      setState(() {
        _focusedBlockId = null;
        if (_openMenuBlockId == blockId) {
          _openMenuBlockId = null;
        }
        if (_slashMenuBlockId == blockId) {
          _slashMenuBlockId = null;
          _slashHighlightIndex = 0;
        }
        if (_hoveredBlockId == blockId) {
          _hoveredBlockId = null;
        }
        if (_hoveredGutterBlockId == blockId) {
          _hoveredGutterBlockId = null;
        }
      });
      _commitDocumentChange(
        nextDoc,
        selectionBefore: selectionBefore,
        hasSelectionBefore: true,
        hasSelectionAfter: true,
      );
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) {
          return;
        }
        _emptyInsertTriggerFocusNode.requestFocus();
      });
      return;
    }

    final targetIndex = direction == _DeleteFocusDirection.previous
        ? (deletedIndex > 0 ? deletedIndex - 1 : 0)
        : (deletedIndex < nextDoc.blocks.length
              ? deletedIndex
              : nextDoc.blocks.length - 1);
    final targetBlock = nextDoc.blocks[targetIndex];
    final targetCaret = targetBlock is TextLikeBlock
        ? (direction == _DeleteFocusDirection.previous
              ? targetBlock.text.length
              : 0)
        : null;

    if (_slashMenuBlockId == blockId) {
      _slashPreHistory = null;
    }
    setState(() {
      _focusedBlockId = targetBlock.id;
      if (_openMenuBlockId == blockId) {
        _openMenuBlockId = null;
      }
      if (_slashMenuBlockId == blockId) {
        _slashMenuBlockId = null;
        _slashHighlightIndex = 0;
      }
      if (_hoveredBlockId == blockId) {
        _hoveredBlockId = null;
      }
      if (_hoveredGutterBlockId == blockId) {
        _hoveredGutterBlockId = null;
      }
    });
    _commitDocumentChange(
      nextDoc,
      selectionBefore: selectionBefore,
      hasSelectionBefore: true,
      selectionAfter: HistorySelection(
        blockId: targetBlock.id,
        field: targetBlock is TextLikeBlock
            ? HistorySelectionField.text
            : HistorySelectionField.block,
        caretOffset: targetCaret,
      ),
      hasSelectionAfter: true,
    );
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      if (targetBlock is TextLikeBlock) {
        final controller = _controllers[targetBlock.id];
        if (controller != null) {
          final offset = direction == _DeleteFocusDirection.previous
              ? controller.text.length
              : 0;
          controller.selection = TextSelection.collapsed(offset: offset);
        }
      }
      _focusNodes[targetBlock.id]?.requestFocus();
    });
  }

  void _emitFeedback(String message) {
    widget.clipboardConfig?.onPasteFeedback?.call(message);
  }

  Future<void> _handleCopyBlock(String blockId) async {
    EditorBlock? target;
    for (final item in widget.document.blocks) {
      if (item.id == blockId) {
        target = item;
        break;
      }
    }
    if (target == null) {
      return;
    }
    final EditorBlock blockToCopy = target is FeatureBlock
        ? createImageBlock(
            target.id,
            src: target.src,
            alt: target.alt,
            width: getEffectiveImageWidth(target),
            caption: target.caption,
            captionMarks: target.captionMarks,
          )
        : target;
    final ok = await writeBlocksToFlutterClipboard(<EditorBlock>[
      blockToCopy,
    ], config: widget.clipboardConfig);
    if (!mounted) {
      return;
    }
    _emitFeedback(ok ? 'Copied block' : 'Copy failed');
  }

  Future<void> _handleCutBlock(String blockId) async {
    final callback = widget.onChanged;
    if (callback == null) {
      return;
    }
    EditorBlock? target;
    for (final item in widget.document.blocks) {
      if (item.id == blockId) {
        target = item;
        break;
      }
    }
    if (target == null || target is FeatureBlock) {
      return;
    }
    await writeBlocksToFlutterClipboard(<EditorBlock>[
      target,
    ], config: widget.clipboardConfig);
    if (!mounted) {
      return;
    }
    if (!widget.document.blocks.any((item) => item.id == blockId)) {
      return;
    }
    _dropQueuedUploadsForBlock(blockId);
    if (_slashMenuBlockId == blockId) {
      _slashPreHistory = null;
    }
    if (_focusedBlockId == blockId ||
        _openMenuBlockId == blockId ||
        _slashMenuBlockId == blockId) {
      setState(() {
        if (_focusedBlockId == blockId) {
          _focusedBlockId = null;
        }
        if (_openMenuBlockId == blockId) {
          _openMenuBlockId = null;
        }
        if (_slashMenuBlockId == blockId) {
          _slashMenuBlockId = null;
          _slashHighlightIndex = 0;
        }
      });
    }
    _commitDocumentChange(
      removeBlock(widget.document, blockId),
      selectionBefore: HistorySelection(
        blockId: blockId,
        field: target is TextLikeBlock
            ? HistorySelectionField.text
            : HistorySelectionField.block,
        caretOffset: target is TextLikeBlock ? target.text.length : null,
      ),
      hasSelectionBefore: true,
      hasSelectionAfter: true,
    );
    _emitFeedback('Cut block');
  }

  void _handleDuplicateBlock(String blockId) {
    if (widget.onChanged == null) {
      return;
    }
    EditorBlock? source;
    for (final item in widget.document.blocks) {
      if (item.id == blockId) {
        source = item;
        break;
      }
    }
    if (source == null || source is FeatureBlock) {
      return;
    }
    final selectionBefore = _captureCurrentSelection();
    final result = duplicateBlock(widget.document, blockId);
    final duplicatedId = result.duplicatedBlockId;
    EditorBlock? cloned;
    for (final item in result.document.blocks) {
      if (item.id == duplicatedId) {
        cloned = item;
        break;
      }
    }
    final caretOffset = cloned is TextLikeBlock ? cloned.text.length : null;
    _slashPreHistory = null;
    setState(() {
      _openMenuBlockId = null;
      _slashMenuBlockId = null;
      _slashHighlightIndex = 0;
      _focusedBlockId = duplicatedId;
    });
    _commitDocumentChange(
      result.document,
      selectionBefore: selectionBefore,
      hasSelectionBefore: true,
      selectionAfter: HistorySelection(
        blockId: duplicatedId,
        field: cloned is TextLikeBlock
            ? HistorySelectionField.text
            : HistorySelectionField.block,
        caretOffset: caretOffset,
      ),
      hasSelectionAfter: true,
    );
    _focusBlockWithCaret(duplicatedId, caretOffset);
    _emitFeedback('Duplicated block');
  }

  void _focusBlockWithCaret(String blockId, int? caretOffset) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      _focusNodes[blockId]?.requestFocus();
      if (caretOffset != null) {
        final controller = _controllers[blockId];
        if (controller != null) {
          final clamped = caretOffset.clamp(0, controller.text.length);
          controller.selection = TextSelection.collapsed(offset: clamped);
        }
      }
    });
  }

  void _applyPastedImages(
    PasteTarget target,
    List<DEditorPickedImage> images, {
    required bool truncated,
  }) {
    if (widget.onChanged == null || images.isEmpty) {
      return;
    }
    if (widget.imageConfig == null) {
      _emitFeedback('Image upload is not configured.');
      return;
    }

    // If focused on an empty ImageLikeBlock and pasting a single image, upload into it directly.
    if (target is BlockPasteTarget && images.length == 1) {
      ImageLikeBlock? emptyImageTarget;
      for (final item in widget.document.blocks) {
        if (item.id == target.blockId &&
            item is ImageLikeBlock &&
            item.src.trim().isEmpty) {
          emptyImageTarget = item;
          break;
        }
      }
      if (emptyImageTarget != null) {
        final taskId = _nextUploadTaskId++;
        _enqueueImageUploadTasks(
          <({String blockId, _PendingImageUploadTask task})>[
            (
              blockId: emptyImageTarget.id,
              task: _PendingPickedImageTask(id: taskId, image: images.first),
            ),
          ],
        );
        _emitFeedback('Uploading pasted image…');
        return;
      }
    }

    final selectionBefore = _captureCurrentSelection();
    final placeholders = <EditorBlock>[
      for (var i = 0; i < images.length; i++)
        createImageBlock('paste_img_${i + 1}'),
    ];
    final result = pasteBlocksAtSelection(
      widget.document,
      target,
      placeholders,
      preserveSingleBlockType: true,
    );

    final focusBlockId = result.focusBlockId;
    _slashPreHistory = null;
    setState(() {
      _openMenuBlockId = null;
      _slashMenuBlockId = null;
      _slashHighlightIndex = 0;
      if (focusBlockId != null) {
        _focusedBlockId = focusBlockId;
      }
    });
    final singlePastedId =
        images.length == 1 && result.pastedBlockIds.isNotEmpty
        ? result.pastedBlockIds.first
        : null;
    if (singlePastedId != null) {
      _pastedUploadBlockIds.add(singlePastedId);
    }
    _commitDocumentChange(
      result.document,
      coalesceKey: singlePastedId != null
          ? 'paste-upload:$singlePastedId'
          : null,
      selectionBefore: selectionBefore,
      hasSelectionBefore: true,
      selectionAfter: focusBlockId != null
          ? HistorySelection(
              blockId: focusBlockId,
              field: HistorySelectionField.block,
            )
          : null,
      hasSelectionAfter: true,
    );
    if (focusBlockId != null) {
      _focusBlockWithCaret(focusBlockId, result.caretOffset);
    }

    final tasks = <({String blockId, _PendingImageUploadTask task})>[];
    for (var i = 0; i < images.length; i++) {
      final blockId = i < result.pastedBlockIds.length
          ? result.pastedBlockIds[i]
          : null;
      if (blockId != null) {
        final taskId = _nextUploadTaskId++;
        tasks.add((
          blockId: blockId,
          task: _PendingPickedImageTask(id: taskId, image: images[i]),
        ));
      }
    }
    _enqueueImageUploadTasks(tasks);

    final count = tasks.length;
    final baseMsg = count == 1
        ? 'Uploading pasted image…'
        : 'Uploading $count pasted images…';
    _emitFeedback(truncated ? '$baseMsg (limit reached)' : baseMsg);
  }

  void _handleInsertedKeyboardContent(
    String blockId,
    KeyboardInsertedContent content,
  ) {
    final bytes = content.data;
    if (!content.hasData || bytes == null || bytes.isEmpty) {
      return;
    }
    if (!widget.document.blocks.any((item) => item.id == blockId)) {
      return;
    }
    final rawMime = content.mimeType.trim().toLowerCase();
    final mime = rawMime.startsWith('image/') ? rawMime : 'image/png';
    if (mime == 'image/svg+xml') {
      return;
    }
    final ext = switch (mime) {
      'image/jpeg' || 'image/jpg' => '.jpg',
      'image/gif' => '.gif',
      'image/webp' => '.webp',
      'image/heic' => '.heic',
      'image/heif' => '.heif',
      _ => '.png',
    };
    final picked = DEditorPickedImage(
      bytes: bytes,
      fileName: 'pasted-image$ext',
      mimeType: mime,
    );
    _applyPastedImages(BlockPasteTarget(blockId: blockId), <DEditorPickedImage>[
      picked,
    ], truncated: false);
  }

  Future<void> _handlePasteAtTarget(
    PasteTarget target, {
    bool plainTextOnly = false,
  }) async {
    final callback = widget.onChanged;
    if (callback == null) {
      return;
    }
    final readResult = await readBlocksFromFlutterClipboard(
      config: widget.clipboardConfig,
      plainTextOnly: plainTextOnly,
      allowDataUriImageUpload: widget.imageConfig != null,
      allowRemoteImageImport: widget.clipboardConfig?.onImportImageUrl != null,
    );
    if (!mounted || readResult == null) {
      return;
    }
    if (readResult.blocks.isEmpty &&
        readResult.images.isEmpty &&
        readResult.skippedImageCount == 0) {
      return;
    }

    final PasteTarget effectiveTarget;
    switch (target) {
      case EmptyPasteTarget(:final index):
        effectiveTarget = EmptyPasteTarget(index: index);
      case BlockPasteTarget(:final blockId):
        if (!widget.document.blocks.any((item) => item.id == blockId)) {
          return;
        }
        effectiveTarget = target;
      case TextPasteTarget(:final blockId):
        if (!widget.document.blocks.any((item) => item.id == blockId)) {
          return;
        }
        effectiveTarget = target;
    }

    // 1. Direct binary image paste
    if (readResult.images.isNotEmpty) {
      _applyPastedImages(
        effectiveTarget,
        readResult.images,
        truncated: readResult.truncated,
      );
      return;
    }

    // 2. HTML / fragment / Markdown / plain-text blocks
    if (readResult.blocks.isEmpty) {
      if (readResult.skippedImageCount > 0) {
        _emitFeedback(
          readResult.skippedImageCount == 1
              ? 'Skipped 1 external image (upload required)'
              : 'Skipped ${readResult.skippedImageCount} external images (upload required)',
        );
      }
      return;
    }

    final selectionBefore = _captureCurrentSelection();
    final result = pasteBlocksAtSelection(
      widget.document,
      effectiveTarget,
      readResult.blocks,
      preserveSingleBlockType: readResult.preserveSingleBlockType,
    );

    final focusBlockId = result.focusBlockId;
    EditorBlock? focusBlock;
    if (focusBlockId != null) {
      for (final item in result.document.blocks) {
        if (item.id == focusBlockId) {
          focusBlock = item;
          break;
        }
      }
    }
    _slashPreHistory = null;
    setState(() {
      _openMenuBlockId = null;
      _slashMenuBlockId = null;
      _slashHighlightIndex = 0;
      if (focusBlockId != null) {
        _focusedBlockId = focusBlockId;
      }
    });
    final singlePendingImageBlockId =
        readResult.blocks.length == 1 && readResult.pendingImages.length == 1
        ? (readResult.pendingImages.first.blockIndex <
                  result.pastedBlockIds.length
              ? result.pastedBlockIds[readResult.pendingImages.first.blockIndex]
              : null)
        : null;
    if (singlePendingImageBlockId != null) {
      _pastedUploadBlockIds.add(singlePendingImageBlockId);
    }
    _commitDocumentChange(
      result.document,
      coalesceKey: singlePendingImageBlockId != null
          ? 'paste-upload:$singlePendingImageBlockId'
          : null,
      selectionBefore: selectionBefore,
      hasSelectionBefore: true,
      selectionAfter: focusBlockId != null
          ? HistorySelection(
              blockId: focusBlockId,
              field: focusBlock is TextLikeBlock
                  ? HistorySelectionField.text
                  : HistorySelectionField.block,
              caretOffset: result.caretOffset,
            )
          : null,
      hasSelectionAfter: true,
    );
    if (focusBlockId != null) {
      _focusBlockWithCaret(focusBlockId, result.caretOffset);
    }

    final tasks = <({String blockId, _PendingImageUploadTask task})>[];
    var extraSkipped = 0;

    for (final pending in readResult.pendingImages) {
      final allocatedId = pending.blockIndex < result.pastedBlockIds.length
          ? result.pastedBlockIds[pending.blockIndex]
          : null;
      if (allocatedId == null) {
        continue;
      }
      if (pending.kind == PendingPastedImageKind.dataUri) {
        final decoded = decodeDataUriToPickedImage(
          pending.source,
          fallbackBaseName: 'pasted-image-${pending.blockIndex + 1}',
        );
        if (decoded != null && widget.imageConfig != null) {
          final taskId = _nextUploadTaskId++;
          tasks.add((
            blockId: allocatedId,
            task: _PendingPickedImageTask(id: taskId, image: decoded),
          ));
        } else {
          extraSkipped += 1;
        }
      } else if (pending.kind == PendingPastedImageKind.remoteUrl &&
          widget.clipboardConfig?.onImportImageUrl != null) {
        final taskId = _nextUploadTaskId++;
        tasks.add((
          blockId: allocatedId,
          task: _PendingRemoteUrlImageTask(id: taskId, url: pending.source),
        ));
      }
    }

    _enqueueImageUploadTasks(tasks);

    final totalSkipped = readResult.skippedImageCount + extraSkipped;
    final summaryParts = <String>[];
    if (readResult.truncated) {
      summaryParts.add(
        'Pasted first ${readResult.blocks.length} blocks (limit reached)',
      );
    } else if (readResult.blocks.length > 1) {
      summaryParts.add('Pasted ${readResult.blocks.length} blocks');
    } else {
      summaryParts.add('Pasted');
    }
    if (tasks.isNotEmpty) {
      summaryParts.add(
        tasks.length == 1
            ? 'uploading 1 image…'
            : 'uploading ${tasks.length} images…',
      );
    }
    if (totalSkipped > 0) {
      summaryParts.add(
        totalSkipped == 1
            ? 'skipped 1 external image'
            : 'skipped $totalSkipped external images',
      );
    }
    _emitFeedback(summaryParts.join('; '));
  }

  @override
  Widget build(BuildContext context) {
    final doc = widget.document;
    final theme = Theme.of(context);
    final enabled = widget.onChanged != null;
    final visibilityMode = _resolveInsertSlotVisibilityMode(context);

    Widget buildEditorWithPadding(
      BuildContext context,
      EdgeInsetsGeometry resolvedPadding,
    ) {
      final resolvedInsets = resolvedPadding.resolve(
        Directionality.of(context),
      );
      final horizontalPadding = EdgeInsets.only(
        left: resolvedInsets.left,
        right: resolvedInsets.right,
      );

      final Widget editorBody = doc.blocks.isEmpty
          ? Padding(
              padding: horizontalPadding,
              child: Shortcuts(
                shortcuts: const <ShortcutActivator, Intent>{
                  SingleActivator(LogicalKeyboardKey.keyV, meta: true):
                      _PasteBlockIntent(),
                  SingleActivator(LogicalKeyboardKey.keyV, control: true):
                      _PasteBlockIntent(),
                  SingleActivator(
                    LogicalKeyboardKey.keyV,
                    meta: true,
                    shift: true,
                  ): _PastePlainTextIntent(),
                  SingleActivator(
                    LogicalKeyboardKey.keyV,
                    control: true,
                    shift: true,
                  ): _PastePlainTextIntent(),
                },
                child: Actions(
                  actions: <Type, Action<Intent>>{
                    _PasteBlockIntent: CallbackAction<_PasteBlockIntent>(
                      onInvoke: (_) {
                        if (enabled) {
                          unawaited(
                            _handlePasteAtTarget(
                              const EmptyPasteTarget(index: 0),
                            ),
                          );
                        }
                        return null;
                      },
                    ),
                    _PastePlainTextIntent:
                        CallbackAction<_PastePlainTextIntent>(
                          onInvoke: (_) {
                            if (enabled) {
                              unawaited(
                                _handlePasteAtTarget(
                                  const EmptyPasteTarget(index: 0),
                                  plainTextOnly: true,
                                ),
                              );
                            }
                            return null;
                          },
                        ),
                  },
                  child: Focus(
                    focusNode: _emptyFocusNode,
                    child: GestureDetector(
                      behavior: HitTestBehavior.translucent,
                      onTap: enabled ? _emptyFocusNode.requestFocus : null,
                      child: Column(
                        key: ValueKey<String>('d-editor-${doc.id}'),
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: <Widget>[
                          Container(
                            key: const ValueKey<String>('d-editor-empty'),
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: theme.colorScheme.outlineVariant,
                              ),
                              color: theme.colorScheme.surfaceContainerLowest,
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: <Widget>[
                                Text(
                                  'Start your document by inserting a component or pasting content.',
                                  textAlign: TextAlign.center,
                                  style: theme.textTheme.bodyMedium?.copyWith(
                                    color: theme.colorScheme.onSurfaceVariant,
                                  ),
                                ),
                                const SizedBox(height: 10),
                                _InsertSlot(
                                  index: 0,
                                  positionLabel: 'first component',
                                  enabled: enabled,
                                  triggerFocusNode:
                                      _emptyInsertTriggerFocusNode,
                                  onInsert: _handleInsert,
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            )
          : Builder(
              builder: (BuildContext context) {
                final isDraggingAnyBlock = _draggingBlockId != null;

                Widget buildTopSlotOverlay() {
                  if (isDraggingAnyBlock && _dropInsertionIndex == 0) {
                    return _EditorOverlayChild(
                      paintOrder: 4,
                      verticalOffset: 0.5,
                      child: _DropIndicatorSlot(
                        key: const ValueKey<String>(
                          'd-editor-drop-indicator-0',
                        ),
                        horizontalPadding: horizontalPadding,
                      ),
                    );
                  }
                  return _EditorOverlayChild(
                    paintOrder: 2,
                    verticalOffset: 0.5,
                    child: _CompactInsertSlotTrigger(
                      index: 0,
                      positionLabel: 'at top',
                      enabled: enabled && !isDraggingAnyBlock,
                      forceHidden: isDraggingAnyBlock,
                      visibilityMode: visibilityMode,
                      isScrollVisible: _isScrollSlotsVisible,
                      horizontalPadding: horizontalPadding,
                      onInsert: _handleInsert,
                    ),
                  );
                }

                Widget? buildDropIndicatorOverlay(
                  int slotIndex, {
                  double verticalOffset = 0.0,
                }) {
                  if (!isDraggingAnyBlock || _dropInsertionIndex != slotIndex) {
                    return null;
                  }
                  return _EditorOverlayChild(
                    paintOrder: 4,
                    verticalOffset: verticalOffset,
                    child: _DropIndicatorSlot(
                      key: ValueKey<String>(
                        'd-editor-drop-indicator-$slotIndex',
                      ),
                      horizontalPadding: horizontalPadding,
                    ),
                  );
                }

                final bottomDropIndicator = buildDropIndicatorOverlay(
                  doc.blocks.length,
                  verticalOffset: -0.5,
                );

                return KeyedSubtree(
                  key: ValueKey<String>('d-editor-${doc.id}'),
                  child: _EditorStack(
                    key: _editorStackKey,
                    children: <Widget>[
                      buildTopSlotOverlay(),
                      for (var i = 0; i < doc.blocks.length; i++) ...<Widget>[
                        if (i > 0)
                          if (buildDropIndicatorOverlay(i)
                              case final Widget indicator)
                            indicator,
                        _buildBlockLeftGutterOverlay(
                          block: doc.blocks[i],
                          index: i,
                          enabled: enabled,
                          horizontalPadding: horizontalPadding,
                        ),
                        _buildDraggableBlockRow(
                          block: doc.blocks[i],
                          index: i,
                          enabled: enabled,
                          horizontalPadding: horizontalPadding,
                        ),
                      ],
                      if (bottomDropIndicator != null) bottomDropIndicator,
                    ],
                  ),
                );
              },
            );

      final hasFlushTopFeature =
          doc.blocks.isNotEmpty &&
          doc.blocks.first is FeatureBlock &&
          getEffectiveImageWidth(doc.blocks.first as FeatureBlock) ==
              ImageBlockWidth.full &&
          isSafeImageSrc((doc.blocks.first as FeatureBlock).src);

      return Padding(
        key: const ValueKey<String>('d-editor-padding'),
        padding: EdgeInsets.only(
          top: hasFlushTopFeature ? 0.0 : resolvedInsets.top,
          bottom: resolvedInsets.bottom,
        ),
        child: editorBody,
      );
    }

    final Widget paddedBody = widget.padding.isResponsive
        ? LayoutBuilder(
            builder: (BuildContext context, BoxConstraints constraints) {
              final availableWidth = constraints.maxWidth.isFinite
                  ? constraints.maxWidth
                  : (MediaQuery.maybeSizeOf(context)?.width ?? 0.0);
              return buildEditorWithPadding(
                context,
                widget.padding.resolveForWidth(availableWidth),
              );
            },
          )
        : buildEditorWithPadding(context, widget.padding.compact);

    return _EditorHistoryShortcuts(
      enabled: enabled && _historyEnabled,
      onUndo: _performShortcutUndo,
      onRedo: _performShortcutRedo,
      child: Focus(
        focusNode: _editorRootFocusNode,
        skipTraversal: true,
        child: Semantics(
          container: true,
          explicitChildNodes: true,
          label: 'd-editor:${doc.id}',
          child: paddedBody,
        ),
      ),
    );
  }

  Widget _buildBlockLeftGutterOverlay({
    required EditorBlock block,
    required int index,
    required bool enabled,
    required EdgeInsets horizontalPadding,
  }) {
    final isDraggingThis = _draggingBlockId == block.id;
    final isHoveredThis =
        _hoveredBlockId == block.id || _hoveredGutterBlockId == block.id;
    final isFocusedThis = _focusedBlockId == block.id;
    final isMenuOpenThis = _openMenuBlockId == block.id;
    final isPressedThis = _pressedHandleBlockId == block.id;
    final isFullWidthImage =
        block is ImageLikeBlock &&
        getEffectiveImageWidth(block) == ImageBlockWidth.full &&
        isSafeImageSrc(block.src);
    final isFlushTopFeature =
        index == 0 && block is FeatureBlock && isFullWidthImage;

    final isHandleVisible =
        enabled &&
        (isHoveredThis ||
            isFocusedThis ||
            isMenuOpenThis ||
            isDraggingThis ||
            isPressedThis);
    final isInsertAfterVisible =
        enabled &&
        _draggingBlockId == null &&
        (isHoveredThis || isFocusedThis || isMenuOpenThis);
    final blockTopPadding = index == 0 ? 0.0 : blockVerticalPadding(block).top;
    final topOffset =
        (isFlushTopFeature
            ? 8.0
            : (blockTopPadding + _dragHandleTopOffset(block))) +
        (isDraggingThis ? (_dragCurrentLocalY - _dragStartLocalY) : 0.0);
    final paintOrder = isDraggingThis
        ? 3
        : isHoveredThis
        ? 2
        : (isFocusedThis || isMenuOpenThis ? 1 : 0);

    void handleGutterEnter() {
      if (_hoveredGutterBlockId != block.id) {
        setState(() => _hoveredGutterBlockId = block.id);
      }
    }

    void handleGutterExit() {
      if (_hoveredGutterBlockId == block.id) {
        setState(() => _hoveredGutterBlockId = null);
      }
    }

    final isLastBlock = index == widget.document.blocks.length - 1;
    final canHoverInsertRegion =
        enabled &&
        _draggingBlockId == null &&
        (isInsertAfterVisible || isLastBlock);

    return _EditorOverlayChild(
      key: ValueKey<String>('d-editor-left-gutter-${block.id}'),
      paintOrder: paintOrder,
      child: _FloatingLeftGutterSlot(
        left: horizontalPadding.left - _kFloatingControlGutterOffset,
        top: topOffset,
        child: TapRegion(
          groupId: 'd-editor-menu-group-${block.id}',
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              MouseRegion(
                onEnter: (_) => handleGutterEnter(),
                onExit: (_) => handleGutterExit(),
                child: Padding(
                  padding: const EdgeInsets.only(right: _kFloatingControlGap),
                  child: _BlockDragHandle(
                    key: ValueKey<String>('d-editor-drag-handle-${block.id}'),
                    blockId: block.id,
                    label: _labelForBlock(block),
                    topPadding: 0.0,
                    enabled: enabled,
                    isVisible: isHandleVisible,
                    isMenuOpen: isMenuOpenThis,
                    isPressed: isPressedThis,
                    isDragging: isDraggingThis,
                    useOverlayBackdrop: isFullWidthImage,
                    isFeature: block is FeatureBlock,
                    onDragStart: enabled
                        ? (Offset globalPosition) =>
                              _startBlockDrag(index, block.id, globalPosition)
                        : null,
                  ),
                ),
              ),
              IgnorePointer(
                ignoring: !canHoverInsertRegion,
                child: MouseRegion(
                  onEnter: (_) => handleGutterEnter(),
                  onExit: (_) => handleGutterExit(),
                  child: Padding(
                    padding: const EdgeInsets.only(right: _kFloatingControlGap),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        const SizedBox(width: _kFloatingControlSize, height: 2),
                        _BlockInsertAfterButton(
                          key: ValueKey<String>(
                            'd-editor-insert-after-${block.id}',
                          ),
                          blockId: block.id,
                          label: _labelForBlock(block),
                          enabled: enabled,
                          isVisible: isInsertAfterVisible,
                          useOverlayBackdrop: isFullWidthImage,
                          onInsertAfter: () => _handleInsert(index + 1),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildDraggableBlockRow({
    required EditorBlock block,
    required int index,
    required bool enabled,
    required EdgeInsets horizontalPadding,
  }) {
    final theme = Theme.of(context);
    final isDraggingThis = _draggingBlockId == block.id;
    final isHoveredThis =
        _hoveredBlockId == block.id || _hoveredGutterBlockId == block.id;
    final rowKey = _blockRowKeys.putIfAbsent(block.id, GlobalKey.new);

    final isFullWidthImage =
        block is ImageLikeBlock &&
        getEffectiveImageWidth(block) == ImageBlockWidth.full &&
        isSafeImageSrc(block.src);
    final isFlushTopFeature =
        index == 0 && block is FeatureBlock && isFullWidthImage;
    final rowVerticalPadding = index == 0
        ? EdgeInsets.only(bottom: blockVerticalPadding(block).bottom)
        : blockVerticalPadding(block);

    final Widget row = MouseRegion(
      opaque: false,
      onEnter: (_) {
        if (_hoveredBlockId != block.id) {
          setState(() => _hoveredBlockId = block.id);
        }
      },
      onExit: (_) {
        if (_hoveredBlockId == block.id) {
          setState(() => _hoveredBlockId = null);
        }
      },
      child: Padding(
        key: rowKey,
        padding: rowVerticalPadding,
        child: Stack(
          clipBehavior: Clip.none,
          children: <Widget>[
            Padding(
              padding: isFullWidthImage ? EdgeInsets.zero : horizontalPadding,
              child: Container(
                decoration: isDraggingThis
                    ? BoxDecoration(
                        borderRadius: BorderRadius.circular(8),
                        color: theme.colorScheme.surface,
                        border: Border.all(
                          color: theme.colorScheme.outlineVariant,
                        ),
                        boxShadow: <BoxShadow>[
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.14),
                            blurRadius: 16,
                            offset: const Offset(0, 6),
                          ),
                        ],
                      )
                    : const BoxDecoration(),
                child: _buildEditableBlock(
                  block: block,
                  enabled: enabled,
                  isHovered: isHoveredThis,
                  horizontalPadding: horizontalPadding,
                  anchorMenuInsideTop: isFlushTopFeature,
                  isFlushTopFeature: isFlushTopFeature,
                ),
              ),
            ),
            if (block is! FeatureBlock)
              Positioned(
                top: 0,
                right: horizontalPadding.right - _kFloatingControlGutterOffset,
                child: _BlockDeleteButton(
                  key: ValueKey<String>('d-editor-remove-${block.id}'),
                  blockId: block.id,
                  label: _labelForBlock(block),
                  topPadding: _dragHandleTopOffset(block),
                  enabled: enabled,
                  isVisible:
                      enabled && isHoveredThis && _draggingBlockId == null,
                  useOverlayBackdrop: isFullWidthImage,
                  onRemove: () => _handleRemove(block.id),
                ),
              ),
          ],
        ),
      ),
    );

    return _EditorOverlayChild(
      key: ValueKey<String>('d-editor-row-${block.id}'),
      paintOrder: isDraggingThis ? 2 : 0,
      child: Transform.translate(
        offset: isDraggingThis
            ? Offset(0, _dragCurrentLocalY - _dragStartLocalY)
            : Offset.zero,
        child: Opacity(opacity: isDraggingThis ? 0.96 : 1.0, child: row),
      ),
    );
  }

  Widget _buildEditableBlock({
    required EditorBlock block,
    required bool enabled,
    required bool isHovered,
    required EdgeInsets horizontalPadding,
    bool anchorMenuInsideTop = false,
    bool isFlushTopFeature = false,
  }) {
    final BorderRadius? flushTopRadius =
        isFlushTopFeature && widget.borderRadius != null
        ? BorderRadius.only(
            topLeft: widget.borderRadius!.topLeft,
            topRight: widget.borderRadius!.topRight,
          )
        : null;
    if (block is ImageLikeBlock) {
      return _EditableImageBlockItem(
        key: ValueKey<String>('d-editor-block-${block.id}'),
        block: block,
        anchorMenuInsideTop: anchorMenuInsideTop,
        fullWidthBorderRadius: flushTopRadius,
        altController: _altControllers[block.id]!,
        altFocusNode: _altFocusNodes[block.id]!,
        captionController: _captionControllers[block.id]!,
        captionFocusNode: _captionFocusNodes[block.id]!,
        chooseImageFocusNode: _chooseImageFocusNodes[block.id]!,
        focusNode: _focusNodes[block.id]!,
        isHovered: isHovered,
        isFocused: _focusedBlockId == block.id,
        isMenuOpen: _openMenuBlockId == block.id,
        isDraggingAnyBlock: _draggingBlockId != null,
        horizontalPadding: horizontalPadding,
        enabled: enabled,
        historyShortcutsEnabled: enabled && _historyEnabled,
        onUndo: _performShortcutUndo,
        onRedo: _performShortcutRedo,
        imageConfig: widget.imageConfig,
        onImportImageUrl: widget.clipboardConfig?.onImportImageUrl,
        pendingUploadTask: _activeUploadTasks[block.id],
        onPendingUploadSettled: _handlePendingUploadSettled,
        onFocus: () => _handleFocusBlock(block.id),
        onDismissFocus: () => _handleDismissFocus(block.id),
        onCloseMenu: () => _closeBlockMenu(block.id),
        onImageChanged:
            ({
              String? src,
              String? alt,
              ImageBlockWidth? width,
              String? caption,
              List<InlineTextStyle>? captionActiveStyles,
              bool fromUpload = false,
            }) => _handleImageChanged(
              block.id,
              src: src,
              alt: alt,
              width: width,
              caption: caption,
              captionActiveStyles: captionActiveStyles,
              fromUpload: fromUpload,
            ),
        onToggleCaptionStyle: _handleToggleImageCaptionStyle,
        onCopy: () => unawaited(_handleCopyBlock(block.id)),
        onCut: () => unawaited(_handleCutBlock(block.id)),
        onDuplicate: () => _handleDuplicateBlock(block.id),
        onPasteAfter: ({required bool plainTextOnly}) => unawaited(
          _handlePasteAtTarget(
            BlockPasteTarget(blockId: block.id),
            plainTextOnly: plainTextOnly,
          ),
        ),
      );
    }

    final textBlock = block as TextLikeBlock;
    final isSlashOpenThis = _activeSlashMenuBlockId == textBlock.id;
    return _EditableTextBlockItem(
      key: ValueKey<String>('d-editor-block-${textBlock.id}'),
      block: textBlock,
      controller: _controllers[textBlock.id]!,
      focusNode: _focusNodes[textBlock.id]!,
      isFocused: _focusedBlockId == textBlock.id,
      isMenuOpen: _openMenuBlockId == textBlock.id,
      isSlashMenuOpen: isSlashOpenThis,
      slashHighlightIndex: isSlashOpenThis ? _slashHighlightIndex : 0,
      enabled: enabled,
      historyShortcutsEnabled: enabled && _historyEnabled,
      onUndo: _performShortcutUndo,
      onRedo: _performShortcutRedo,
      onDismissFocus: () => _handleDismissFocus(textBlock.id),
      onCloseMenu: () => _closeBlockMenu(textBlock.id),
      onSlashHighlightChanged: (nextIndex) {
        if (_slashMenuBlockId == textBlock.id &&
            _slashHighlightIndex != nextIndex) {
          setState(() => _slashHighlightIndex = nextIndex);
        }
      },
      onSelectSlashComponent: (kind) =>
          _handleSelectSlashComponent(textBlock.id, kind),
      onTextChanged: _handleTextChanged,
      onToggleTextStyle: _handleToggleTextStyle,
      onVariantChanged: _handleVariantChanged,
      clipboardConfig: widget.clipboardConfig,
      onEnterPressed: () => _handleInsertTextAfterBlock(textBlock.id),
      onCopy: () => unawaited(_handleCopyBlock(textBlock.id)),
      onCut: () => unawaited(_handleCutBlock(textBlock.id)),
      onDuplicate: () => _handleDuplicateBlock(textBlock.id),
      onInsertKeyboardContent: (content) =>
          _handleInsertedKeyboardContent(textBlock.id, content),
      onPasteAtSelection:
          ({
            required int selectionStart,
            required int selectionEnd,
            required bool plainTextOnly,
          }) => unawaited(
            _handlePasteAtTarget(
              TextPasteTarget(
                blockId: textBlock.id,
                selectionStart: selectionStart,
                selectionEnd: selectionEnd,
              ),
              plainTextOnly: plainTextOnly,
            ),
          ),
    );
  }
}

class _InsertSlot extends StatelessWidget {
  const _InsertSlot({
    required this.index,
    required this.positionLabel,
    required this.enabled,
    this.triggerFocusNode,
    required this.onInsert,
  });

  final int index;
  final String positionLabel;
  final bool enabled;
  final FocusNode? triggerFocusNode;
  final ValueChanged<int> onInsert;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      key: ValueKey<String>('d-editor-insert-slot-$index'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Row(
          children: <Widget>[
            Expanded(
              child: Divider(
                height: 1,
                color: theme.colorScheme.outlineVariant,
              ),
            ),
            const SizedBox(width: 8),
            OutlinedButton.icon(
              key: ValueKey<String>('d-editor-insert-trigger-$index'),
              focusNode: triggerFocusNode,
              onPressed: enabled ? () => onInsert(index) : null,
              icon: const Icon(Icons.add, size: 16),
              label: Text('Insert $positionLabel'),
              style: OutlinedButton.styleFrom(
                visualDensity: VisualDensity.compact,
                textStyle: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Divider(
                height: 1,
                color: theme.colorScheme.outlineVariant,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _CompactInsertSlotTrigger extends StatefulWidget {
  const _CompactInsertSlotTrigger({
    required this.index,
    required this.positionLabel,
    required this.enabled,
    this.forceHidden = false,
    required this.visibilityMode,
    required this.isScrollVisible,
    this.horizontalPadding = EdgeInsets.zero,
    required this.onInsert,
  });

  final int index;
  final String positionLabel;
  final bool enabled;
  final bool forceHidden;
  final _InsertSlotVisibilityMode visibilityMode;
  final bool isScrollVisible;
  final EdgeInsets horizontalPadding;
  final ValueChanged<int> onInsert;

  @override
  State<_CompactInsertSlotTrigger> createState() =>
      _CompactInsertSlotTriggerState();
}

class _CompactInsertSlotTriggerState extends State<_CompactInsertSlotTrigger> {
  bool _isHovered = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isVisible = widget.forceHidden
        ? false
        : switch (widget.visibilityMode) {
            _InsertSlotVisibilityMode.alwaysVisible => true,
            _InsertSlotVisibilityMode.hoverTriggered => _isHovered,
            _InsertSlotVisibilityMode.scrollTriggered => widget.isScrollVisible,
          };

    Widget slotVisual = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 22),
      child: Stack(
        alignment: Alignment.center,
        children: <Widget>[
          IgnorePointer(
            child: AnimatedOpacity(
              key: ValueKey<String>('d-editor-insert-opacity-${widget.index}'),
              opacity: isVisible ? 1.0 : 0.0,
              duration: const Duration(milliseconds: 150),
              child: Divider(
                height: 1,
                thickness: 1,
                color: theme.colorScheme.outlineVariant,
              ),
            ),
          ),
          IgnorePointer(
            ignoring: !isVisible,
            child: AnimatedOpacity(
              opacity: isVisible ? 1.0 : 0.0,
              duration: const Duration(milliseconds: 150),
              child: OutlinedButton.icon(
                key: ValueKey<String>(
                  'd-editor-insert-trigger-${widget.index}',
                ),
                onPressed: widget.enabled
                    ? () => widget.onInsert(widget.index)
                    : null,
                icon: const Icon(Icons.add, size: 13),
                label: Text('Insert ${widget.positionLabel}'),
                style: OutlinedButton.styleFrom(
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  minimumSize: Size.zero,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 3,
                  ),
                  backgroundColor: theme.colorScheme.surface,
                  foregroundColor: theme.colorScheme.onSurfaceVariant,
                  side: BorderSide(color: theme.colorScheme.outlineVariant),
                  shape: const StadiumBorder(),
                  textStyle: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    height: 1.2,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );

    if (widget.visibilityMode == _InsertSlotVisibilityMode.hoverTriggered) {
      slotVisual = MouseRegion(
        opaque: false,
        onEnter: (_) {
          if (!_isHovered) {
            setState(() => _isHovered = true);
          }
        },
        onExit: (_) {
          if (_isHovered) {
            setState(() => _isHovered = false);
          }
        },
        child: slotVisual,
      );
    }

    return _ZeroHeightFloatingSlot(
      key: ValueKey<String>('d-editor-insert-slot-${widget.index}'),
      child: Padding(padding: widget.horizontalPadding, child: slotVisual),
    );
  }
}

/// A layout wrapper that occupies 0 logical pixels in height while painting
/// and hit-testing its left-gutter child at an explicit (left, top) offset.
class _FloatingLeftGutterSlot extends SingleChildRenderObjectWidget {
  const _FloatingLeftGutterSlot({
    required this.left,
    required this.top,
    required super.child,
  });

  final double left;
  final double top;

  @override
  _RenderFloatingLeftGutterSlot createRenderObject(BuildContext context) {
    return _RenderFloatingLeftGutterSlot(left, top);
  }

  @override
  void updateRenderObject(
    BuildContext context,
    _RenderFloatingLeftGutterSlot renderObject,
  ) {
    renderObject
      ..left = left
      ..top = top;
  }
}

class _RenderFloatingLeftGutterSlot extends RenderProxyBox {
  _RenderFloatingLeftGutterSlot(this._left, this._top);

  double _left;
  double get left => _left;
  set left(double value) {
    if (_left != value) {
      _left = value;
      markNeedsPaint();
    }
  }

  double _top;
  double get top => _top;
  set top(double value) {
    if (_top != value) {
      _top = value;
      markNeedsPaint();
    }
  }

  @override
  double computeMinIntrinsicHeight(double width) => 0.0;

  @override
  double computeMaxIntrinsicHeight(double width) => 0.0;

  @override
  Size computeDryLayout(BoxConstraints constraints) {
    final width = constraints.hasBoundedWidth ? constraints.maxWidth : 0.0;
    return constraints.constrain(Size(width, 0.0));
  }

  @override
  void performLayout() {
    final currentChild = child;
    final width = constraints.hasBoundedWidth ? constraints.maxWidth : 0.0;
    if (currentChild != null) {
      currentChild.layout(
        BoxConstraints.loose(Size(width, double.infinity)),
        parentUsesSize: true,
      );
    }
    size = constraints.constrain(Size(width, 0.0));
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    final currentChild = child;
    if (currentChild != null) {
      context.paintChild(currentChild, offset + Offset(_left, _top));
    }
  }

  @override
  void applyPaintTransform(RenderBox child, Matrix4 transform) {
    transform.translateByDouble(_left, _top, 0.0, 1.0);
  }

  @override
  bool hitTest(BoxHitTestResult result, {required Offset position}) {
    final currentChild = child;
    if (currentChild == null) {
      return false;
    }
    return result.addWithPaintOffset(
      offset: Offset(_left, _top),
      position: position,
      hitTest: (BoxHitTestResult result, Offset transformed) {
        return currentChild.hitTest(result, position: transformed);
      },
    );
  }
}

/// A layout wrapper that occupies 0 logical pixels in height while painting
/// and hit-testing its overflowing child centered vertically on its anchor.
class _ZeroHeightFloatingSlot extends SingleChildRenderObjectWidget {
  const _ZeroHeightFloatingSlot({required super.child, super.key});

  @override
  _RenderZeroHeightFloatingSlot createRenderObject(BuildContext context) {
    return _RenderZeroHeightFloatingSlot();
  }
}

class _RenderZeroHeightFloatingSlot extends RenderProxyBox {
  double get _childVerticalOffset {
    final currentChild = child;
    if (currentChild == null) {
      return 0.0;
    }
    return -currentChild.size.height / 2.0;
  }

  @override
  double computeMinIntrinsicHeight(double width) => 0.0;

  @override
  double computeMaxIntrinsicHeight(double width) => 0.0;

  @override
  Size computeDryLayout(BoxConstraints constraints) {
    final width = constraints.hasBoundedWidth ? constraints.maxWidth : 0.0;
    return constraints.constrain(Size(width, 0.0));
  }

  @override
  void performLayout() {
    final currentChild = child;
    final width = constraints.hasBoundedWidth ? constraints.maxWidth : 0.0;
    if (currentChild != null) {
      currentChild.layout(
        BoxConstraints(minWidth: width, maxWidth: width),
        parentUsesSize: true,
      );
    }
    size = constraints.constrain(Size(width, 0.0));
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    final currentChild = child;
    if (currentChild != null) {
      context.paintChild(
        currentChild,
        offset + Offset(0, _childVerticalOffset),
      );
    }
  }

  @override
  void applyPaintTransform(RenderBox child, Matrix4 transform) {
    transform.translateByDouble(0.0, _childVerticalOffset, 0.0, 1.0);
  }

  @override
  bool hitTest(BoxHitTestResult result, {required Offset position}) {
    final currentChild = child;
    if (currentChild == null) {
      return false;
    }
    return result.addWithPaintOffset(
      offset: Offset(0, _childVerticalOffset),
      position: position,
      hitTest: (BoxHitTestResult result, Offset transformed) {
        return currentChild.hitTest(result, position: transformed);
      },
    );
  }
}

class _ImmediateHandleDragState extends MultiDragPointerState {
  _ImmediateHandleDragState(
    super.initialPosition,
    super.kind,
    super.gestureSettings,
  );

  void acceptImmediately() {
    resolve(GestureDisposition.accepted);
  }

  @override
  void accepted(GestureMultiDragStartCallback starter) {
    starter(initialPosition);
  }
}

class _ImmediateHandleDragGestureRecognizer extends MultiDragGestureRecognizer {
  _ImmediateHandleDragGestureRecognizer({super.debugOwner});

  _ImmediateHandleDragState? _pendingState;

  @override
  MultiDragPointerState createNewPointerState(PointerDownEvent event) {
    final state = _ImmediateHandleDragState(
      event.position,
      event.kind,
      gestureSettings,
    );
    _pendingState = state;
    return state;
  }

  @override
  void addAllowedPointer(PointerDownEvent event) {
    super.addAllowedPointer(event);
    final state = _pendingState;
    _pendingState = null;
    state?.acceptImmediately();
  }

  @override
  String get debugDescription => 'immediate handle drag';
}

class _BlockHandleDrag extends Drag {
  _BlockHandleDrag({
    required this.onUpdate,
    required this.onEnd,
    required this.onCancel,
  });

  final ValueChanged<Offset> onUpdate;
  final VoidCallback onEnd;
  final VoidCallback onCancel;

  @override
  void update(DragUpdateDetails details) {
    onUpdate(details.globalPosition);
  }

  @override
  void end(DragEndDetails details) {
    onEnd();
  }

  @override
  void cancel() {
    onCancel();
  }
}

class _BlockDragHandle extends StatefulWidget {
  const _BlockDragHandle({
    required this.blockId,
    required this.label,
    required this.topPadding,
    required this.enabled,
    required this.isVisible,
    required this.isMenuOpen,
    required this.isPressed,
    required this.isDragging,
    this.useOverlayBackdrop = false,
    this.isFeature = false,
    required this.onDragStart,
    super.key,
  });

  final String blockId;
  final String label;
  final double topPadding;
  final bool enabled;
  final bool isVisible;
  final bool isMenuOpen;
  final bool isPressed;
  final bool isDragging;
  final bool useOverlayBackdrop;
  final bool isFeature;
  final GestureMultiDragStartCallback? onDragStart;

  @override
  State<_BlockDragHandle> createState() => _BlockDragHandleState();
}

class _BlockDragHandleState extends State<_BlockDragHandle> {
  bool _isHovered = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isHighlighted =
        widget.enabled &&
        (_isHovered ||
            widget.isDragging ||
            widget.isMenuOpen ||
            widget.isPressed);

    final iconColor = widget.isFeature
        ? theme.colorScheme.onSecondary
        : (isHighlighted || widget.useOverlayBackdrop)
        ? theme.colorScheme.onSurface
        : theme.colorScheme.onSurfaceVariant;

    final backgroundColor = widget.isFeature
        ? theme.colorScheme.secondary
        : widget.isDragging || widget.isMenuOpen
        ? theme.colorScheme.surfaceContainerHighest
        : isHighlighted
        ? (widget.useOverlayBackdrop
              ? theme.colorScheme.surface
              : theme.colorScheme.surfaceContainerHigh)
        : widget.useOverlayBackdrop
        ? theme.colorScheme.surface.withValues(alpha: 0.88)
        : Colors.transparent;

    Widget handleVisual = AnimatedOpacity(
      key: ValueKey<String>('d-editor-drag-handle-opacity-${widget.blockId}'),
      opacity: widget.isVisible ? 1.0 : 0.0,
      duration: const Duration(milliseconds: 150),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 120),
        width: 22,
        height: 22,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(6),
          color: backgroundColor,
          boxShadow: (widget.useOverlayBackdrop || widget.isFeature)
              ? <BoxShadow>[
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.16),
                    blurRadius: 4,
                    offset: const Offset(0, 1),
                  ),
                ]
              : null,
        ),
        child: Icon(Icons.drag_indicator, size: 16, color: iconColor),
      ),
    );

    if (widget.enabled && widget.onDragStart != null) {
      handleVisual = RawGestureDetector(
        behavior: HitTestBehavior.opaque,
        gestures: <Type, GestureRecognizerFactory>{
          _ImmediateHandleDragGestureRecognizer:
              GestureRecognizerFactoryWithHandlers<
                _ImmediateHandleDragGestureRecognizer
              >(_ImmediateHandleDragGestureRecognizer.new, (
                _ImmediateHandleDragGestureRecognizer instance,
              ) {
                instance.onStart = widget.onDragStart;
              }),
        },
        child: handleVisual,
      );
    }

    return Padding(
      padding: EdgeInsets.only(top: widget.topPadding),
      child: Semantics(
        button: true,
        enabled: widget.enabled,
        toggled: widget.isMenuOpen,
        label: 'Toggle ${widget.label} menu or drag to reorder',
        child: Tooltip(
          message: 'Click to show or hide menu, or drag to reorder',
          child: MouseRegion(
            cursor: !widget.enabled
                ? SystemMouseCursors.forbidden
                : widget.isDragging || widget.isPressed
                ? SystemMouseCursors.grabbing
                : SystemMouseCursors.grab,
            onEnter: (_) {
              if (!_isHovered) {
                setState(() => _isHovered = true);
              }
            },
            onExit: (_) {
              if (_isHovered) {
                setState(() => _isHovered = false);
              }
            },
            child: handleVisual,
          ),
        ),
      ),
    );
  }
}

class _BlockInsertAfterButton extends StatefulWidget {
  const _BlockInsertAfterButton({
    required this.blockId,
    required this.label,
    required this.enabled,
    required this.isVisible,
    this.useOverlayBackdrop = false,
    required this.onInsertAfter,
    super.key,
  });

  final String blockId;
  final String label;
  final bool enabled;
  final bool isVisible;
  final bool useOverlayBackdrop;
  final VoidCallback onInsertAfter;

  @override
  State<_BlockInsertAfterButton> createState() =>
      _BlockInsertAfterButtonState();
}

class _BlockInsertAfterButtonState extends State<_BlockInsertAfterButton> {
  bool _isHovered = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isHighlighted = widget.enabled && _isHovered;

    final iconColor = (isHighlighted || widget.useOverlayBackdrop)
        ? theme.colorScheme.onSurface
        : theme.colorScheme.onSurfaceVariant;

    final backgroundColor = isHighlighted
        ? (widget.useOverlayBackdrop
              ? theme.colorScheme.surface
              : theme.colorScheme.surfaceContainerHigh)
        : widget.useOverlayBackdrop
        ? theme.colorScheme.surface.withValues(alpha: 0.88)
        : Colors.transparent;

    return IgnorePointer(
      ignoring: !widget.isVisible,
      child: AnimatedOpacity(
        key: ValueKey<String>(
          'd-editor-insert-after-opacity-${widget.blockId}',
        ),
        opacity: widget.isVisible ? 1.0 : 0.0,
        duration: const Duration(milliseconds: 150),
        child: Semantics(
          button: true,
          enabled: widget.enabled,
          label: 'Insert Plain text below ${widget.label}',
          child: Tooltip(
            message: 'Add Plain text below',
            child: MouseRegion(
              cursor: widget.enabled
                  ? SystemMouseCursors.click
                  : SystemMouseCursors.forbidden,
              onEnter: (_) {
                if (!_isHovered) {
                  setState(() => _isHovered = true);
                }
              },
              onExit: (_) {
                if (_isHovered) {
                  setState(() => _isHovered = false);
                }
              },
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: widget.enabled ? widget.onInsertAfter : null,
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 120),
                  width: 22,
                  height: 22,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(6),
                    color: backgroundColor,
                    boxShadow: widget.useOverlayBackdrop
                        ? <BoxShadow>[
                            BoxShadow(
                              color: Colors.black.withValues(alpha: 0.16),
                              blurRadius: 4,
                              offset: const Offset(0, 1),
                            ),
                          ]
                        : null,
                  ),
                  child: Icon(Icons.add, size: 16, color: iconColor),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _BlockDeleteButton extends StatefulWidget {
  const _BlockDeleteButton({
    required this.blockId,
    required this.label,
    required this.topPadding,
    required this.enabled,
    required this.isVisible,
    this.useOverlayBackdrop = false,
    required this.onRemove,
    super.key,
  });

  final String blockId;
  final String label;
  final double topPadding;
  final bool enabled;
  final bool isVisible;
  final bool useOverlayBackdrop;
  final VoidCallback onRemove;

  @override
  State<_BlockDeleteButton> createState() => _BlockDeleteButtonState();
}

class _BlockDeleteButtonState extends State<_BlockDeleteButton> {
  bool _isHovered = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isHighlighted = widget.enabled && _isHovered;

    final iconColor = (isHighlighted || widget.useOverlayBackdrop)
        ? theme.colorScheme.onSurface
        : theme.colorScheme.onSurfaceVariant;

    final backgroundColor = isHighlighted
        ? (widget.useOverlayBackdrop
              ? theme.colorScheme.surface
              : theme.colorScheme.surfaceContainerHigh)
        : widget.useOverlayBackdrop
        ? theme.colorScheme.surface.withValues(alpha: 0.88)
        : Colors.transparent;

    return Padding(
      padding: EdgeInsets.only(top: widget.topPadding),
      child: IgnorePointer(
        ignoring: !widget.isVisible,
        child: AnimatedOpacity(
          key: ValueKey<String>('d-editor-remove-opacity-${widget.blockId}'),
          opacity: widget.isVisible ? 1.0 : 0.0,
          duration: const Duration(milliseconds: 150),
          child: Semantics(
            button: true,
            enabled: widget.enabled,
            label: 'Remove ${widget.label}',
            child: Tooltip(
              message: 'Remove ${widget.label}',
              child: MouseRegion(
                cursor: widget.enabled
                    ? SystemMouseCursors.click
                    : SystemMouseCursors.forbidden,
                onEnter: (_) {
                  if (!_isHovered) {
                    setState(() => _isHovered = true);
                  }
                },
                onExit: (_) {
                  if (_isHovered) {
                    setState(() => _isHovered = false);
                  }
                },
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: widget.enabled ? widget.onRemove : null,
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 120),
                    width: 22,
                    height: 22,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(6),
                      color: backgroundColor,
                      boxShadow: widget.useOverlayBackdrop
                          ? <BoxShadow>[
                              BoxShadow(
                                color: Colors.black.withValues(alpha: 0.16),
                                blurRadius: 4,
                                offset: const Offset(0, 1),
                              ),
                            ]
                          : null,
                    ),
                    child: Icon(
                      Icons.delete_outline,
                      size: 16,
                      color: iconColor,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _DropIndicatorSlot extends StatelessWidget {
  const _DropIndicatorSlot({
    this.horizontalPadding = EdgeInsets.zero,
    super.key,
  });

  final EdgeInsets horizontalPadding;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final accent = theme.colorScheme.primary;

    return _ZeroHeightFloatingSlot(
      child: Padding(
        padding: horizontalPadding,
        child: IgnorePointer(
          child: SizedBox(
            height: 8,
            child: Row(
              children: <Widget>[
                Container(
                  width: 8,
                  height: 8,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: theme.colorScheme.surface,
                    border: Border.all(color: accent, width: 2),
                  ),
                ),
                Expanded(
                  child: Container(
                    height: 2,
                    decoration: BoxDecoration(
                      color: accent,
                      borderRadius: BorderRadius.circular(999),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _EditorStackParentData extends ContainerBoxParentData<RenderBox> {
  int paintOrder = 0;
  double verticalOffset = 0.0;
}

class _EditorOverlayChild extends ParentDataWidget<_EditorStackParentData> {
  const _EditorOverlayChild({
    required super.child,
    this.paintOrder = 1,
    this.verticalOffset = 0.0,
    super.key,
  });

  final int paintOrder;
  final double verticalOffset;

  @override
  void applyParentData(RenderObject renderObject) {
    final parentData = renderObject.parentData! as _EditorStackParentData;
    var needsLayout = false;
    if (parentData.paintOrder != paintOrder) {
      parentData.paintOrder = paintOrder;
      needsLayout = true;
    }
    if (parentData.verticalOffset != verticalOffset) {
      parentData.verticalOffset = verticalOffset;
      needsLayout = true;
    }
    if (needsLayout) {
      renderObject.parent?.markNeedsLayout();
    }
  }

  @override
  Type get debugTypicalAncestorWidgetClass => _EditorStack;
}

/// Vertical stack that lays out children sequentially while painting and
/// hit-testing [_EditorOverlayChild] slots above normal block children so
/// 1px floating insert triggers are never occluded by adjacent blocks.
class _EditorStack extends MultiChildRenderObjectWidget {
  const _EditorStack({required super.children, super.key});

  @override
  _RenderEditorStack createRenderObject(BuildContext context) {
    return _RenderEditorStack();
  }
}

class _RenderEditorStack extends RenderBox
    with
        ContainerRenderObjectMixin<RenderBox, _EditorStackParentData>,
        RenderBoxContainerDefaultsMixin<RenderBox, _EditorStackParentData> {
  @override
  void setupParentData(RenderBox child) {
    if (child.parentData is! _EditorStackParentData) {
      child.parentData = _EditorStackParentData();
    }
  }

  @override
  double computeMinIntrinsicWidth(double height) {
    var maxWidth = 0.0;
    var child = firstChild;
    while (child != null) {
      final w = child.getMinIntrinsicWidth(height);
      if (w > maxWidth) {
        maxWidth = w;
      }
      child = childAfter(child);
    }
    return maxWidth;
  }

  @override
  double computeMaxIntrinsicWidth(double height) {
    var maxWidth = 0.0;
    var child = firstChild;
    while (child != null) {
      final w = child.getMaxIntrinsicWidth(height);
      if (w > maxWidth) {
        maxWidth = w;
      }
      child = childAfter(child);
    }
    return maxWidth;
  }

  @override
  double computeMinIntrinsicHeight(double width) {
    var totalHeight = 0.0;
    var child = firstChild;
    while (child != null) {
      totalHeight += child.getMinIntrinsicHeight(width);
      child = childAfter(child);
    }
    return totalHeight;
  }

  @override
  double computeMaxIntrinsicHeight(double width) {
    var totalHeight = 0.0;
    var child = firstChild;
    while (child != null) {
      totalHeight += child.getMaxIntrinsicHeight(width);
      child = childAfter(child);
    }
    return totalHeight;
  }

  @override
  Size computeDryLayout(BoxConstraints constraints) {
    final width = constraints.hasBoundedWidth
        ? constraints.maxWidth
        : computeMaxIntrinsicWidth(double.infinity);
    final childConstraints = BoxConstraints(minWidth: width, maxWidth: width);

    var y = 0.0;
    var child = firstChild;
    while (child != null) {
      y += child.getDryLayout(childConstraints).height;
      child = childAfter(child);
    }
    return constraints.constrain(Size(width, y));
  }

  @override
  void performLayout() {
    final width = constraints.hasBoundedWidth
        ? constraints.maxWidth
        : computeMaxIntrinsicWidth(double.infinity);
    final childConstraints = BoxConstraints(minWidth: width, maxWidth: width);

    var y = 0.0;
    var child = firstChild;
    while (child != null) {
      child.layout(childConstraints, parentUsesSize: true);
      final childParentData = child.parentData! as _EditorStackParentData;
      childParentData.offset = Offset(0, y + childParentData.verticalOffset);
      y += child.size.height;
      child = childParentData.nextSibling;
    }

    size = constraints.constrain(Size(width, y));
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    for (final layer in const <int>[0, 1, 2, 3, 4]) {
      var child = firstChild;
      while (child != null) {
        final childParentData = child.parentData! as _EditorStackParentData;
        if (childParentData.paintOrder == layer) {
          context.paintChild(child, childParentData.offset + offset);
        }
        child = childParentData.nextSibling;
      }
    }
  }

  @override
  void applyPaintTransform(RenderBox child, Matrix4 transform) {
    final childParentData = child.parentData! as _EditorStackParentData;
    transform.translateByDouble(
      childParentData.offset.dx,
      childParentData.offset.dy,
      0.0,
      1.0,
    );
  }

  @override
  bool hitTest(BoxHitTestResult result, {required Offset position}) {
    if (hitTestChildren(result, position: position)) {
      result.add(BoxHitTestEntry(this, position));
      return true;
    }
    if (size.contains(position)) {
      if (hitTestSelf(position)) {
        result.add(BoxHitTestEntry(this, position));
        return true;
      }
    }
    return false;
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) {
    for (final layer in const <int>[4, 3, 2, 1, 0]) {
      var child = lastChild;
      while (child != null) {
        final currentChild = child;
        final childParentData =
            currentChild.parentData! as _EditorStackParentData;
        if (childParentData.paintOrder == layer) {
          final isHit = result.addWithPaintOffset(
            offset: childParentData.offset,
            position: position,
            hitTest: (BoxHitTestResult result, Offset transformed) {
              return currentChild.hitTest(result, position: transformed);
            },
          );
          if (isHit) {
            return true;
          }
        }
        child = childParentData.previousSibling;
      }
    }

    return false;
  }
}

class _EditableTextBlockItem extends StatefulWidget {
  const _EditableTextBlockItem({
    required this.block,
    required this.controller,
    required this.focusNode,
    required this.isFocused,
    required this.isMenuOpen,
    required this.isSlashMenuOpen,
    required this.slashHighlightIndex,
    required this.enabled,
    required this.historyShortcutsEnabled,
    required this.onUndo,
    required this.onRedo,
    required this.onDismissFocus,
    required this.onCloseMenu,
    required this.onSlashHighlightChanged,
    required this.onSelectSlashComponent,
    required this.onTextChanged,
    required this.onToggleTextStyle,
    required this.onVariantChanged,
    required this.onEnterPressed,
    required this.onCopy,
    required this.onCut,
    required this.onDuplicate,
    required this.onInsertKeyboardContent,
    required this.onPasteAtSelection,
    this.clipboardConfig,
    super.key,
  });

  final TextLikeBlock block;
  final DRichTextEditingController controller;
  final FocusNode focusNode;
  final bool isFocused;
  final bool isMenuOpen;
  final bool isSlashMenuOpen;
  final int slashHighlightIndex;
  final bool enabled;
  final bool historyShortcutsEnabled;
  final VoidCallback onUndo;
  final VoidCallback onRedo;
  final VoidCallback onDismissFocus;
  final VoidCallback onCloseMenu;
  final ValueChanged<int> onSlashHighlightChanged;
  final ValueChanged<SlashComponentKind> onSelectSlashComponent;
  final void Function(
    String blockId,
    String nextText, {
    bool forceNewEntry,
    List<InlineTextStyle>? activeStyles,
  })
  onTextChanged;
  final void Function(
    String blockId,
    InlineTextStyle style,
    int selectionStart,
    int selectionEnd,
  )
  onToggleTextStyle;
  final void Function(String blockId, TextBlockVariant nextVariant)
  onVariantChanged;
  final VoidCallback onEnterPressed;
  final VoidCallback onCopy;
  final VoidCallback onCut;
  final VoidCallback onDuplicate;
  final ValueChanged<KeyboardInsertedContent> onInsertKeyboardContent;
  final void Function({
    required int selectionStart,
    required int selectionEnd,
    required bool plainTextOnly,
  })
  onPasteAtSelection;
  final DEditorClipboardConfig? clipboardConfig;

  @override
  State<_EditableTextBlockItem> createState() => _EditableTextBlockItemState();
}

class _EditableTextBlockItemState extends State<_EditableTextBlockItem> {
  final LayerLink _layerLink = LayerLink();
  final OverlayPortalController _menuOverlayController =
      OverlayPortalController();
  final OverlayPortalController _selectionOverlayController =
      OverlayPortalController();
  final OverlayPortalController _slashOverlayController =
      OverlayPortalController();
  final ValueNotifier<List<InlineTextStyle>?> _pendingTypingStyles =
      ValueNotifier<List<InlineTextStyle>?>(null);
  bool _isMenuOpen = false;
  double _textFieldMaxWidth = 0.0;
  late String _lastObservedText;
  late TextSelection _lastObservedSelection;

  Object get _tapGroupId => 'd-editor-block-group-${widget.block.id}';
  Object get _menuTapGroupId => 'd-editor-menu-group-${widget.block.id}';

  @override
  void initState() {
    super.initState();
    _lastObservedText = widget.controller.text;
    _lastObservedSelection = widget.controller.selection;
    widget.controller.addListener(_handleControllerChanged);
    _scheduleOverlaySync();
  }

  @override
  void didUpdateWidget(covariant _EditableTextBlockItem oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!identical(oldWidget.controller, widget.controller)) {
      oldWidget.controller.removeListener(_handleControllerChanged);
      _lastObservedText = widget.controller.text;
      _lastObservedSelection = widget.controller.selection;
      widget.controller.addListener(_handleControllerChanged);
    }
    if (oldWidget.isFocused != widget.isFocused ||
        oldWidget.isMenuOpen != widget.isMenuOpen ||
        oldWidget.isSlashMenuOpen != widget.isSlashMenuOpen ||
        oldWidget.block.type != widget.block.type) {
      if (!widget.isFocused || oldWidget.block.type != widget.block.type) {
        _pendingTypingStyles.value = null;
      }
      _scheduleOverlaySync();
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_handleControllerChanged);
    _pendingTypingStyles.dispose();
    super.dispose();
  }

  void _handleControllerChanged() {
    final nextText = widget.controller.text;
    final nextSelection = widget.controller.selection;
    if (nextText == _lastObservedText &&
        _lastObservedSelection.isValid &&
        nextSelection.isValid &&
        nextSelection != _lastObservedSelection) {
      _pendingTypingStyles.value = null;
    }
    _lastObservedText = nextText;
    _lastObservedSelection = nextSelection;
  }

  void _handleToggleStyle(InlineTextStyle style) {
    if (!widget.enabled || widget.block is! TextBlock) {
      return;
    }
    final textBlock = widget.block as TextBlock;
    final selection = widget.controller.selection;
    final textLen = textBlock.text.length;

    if (selection.isValid && !selection.isCollapsed) {
      final rawStart = selection.start < selection.end
          ? selection.start
          : selection.end;
      final rawEnd = selection.start < selection.end
          ? selection.end
          : selection.start;
      final start = rawStart.clamp(0, textLen);
      final end = rawEnd.clamp(start, textLen);
      if (start < end) {
        _pendingTypingStyles.value = null;
        widget.onToggleTextStyle(textBlock.id, style, start, end);
        widget.focusNode.requestFocus();
        return;
      }
    }

    final caretPos = selection.isValid
        ? selection.baseOffset.clamp(0, textLen)
        : textLen;
    final currentBase =
        _pendingTypingStyles.value ??
        getActiveTextStylesAtSelection(
          textBlock.text,
          textBlock.marks,
          caretPos,
          caretPos,
        );
    final nextPending = currentBase.contains(style)
        ? currentBase.where((item) => item != style).toList(growable: false)
        : sortInlineTextStyles(<InlineTextStyle>[...currentBase, style]);
    _pendingTypingStyles.value = nextPending;
    widget.focusNode.requestFocus();
  }

  void _scheduleOverlaySync() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      if (widget.isMenuOpen && !_menuOverlayController.isShowing) {
        _menuOverlayController.show();
      } else if (!widget.isMenuOpen && _menuOverlayController.isShowing) {
        _menuOverlayController.hide();
      }

      final shouldShowSelectionOverlay =
          widget.isFocused && widget.block is TextBlock;
      if (shouldShowSelectionOverlay &&
          !_selectionOverlayController.isShowing) {
        _selectionOverlayController.show();
      } else if (!shouldShowSelectionOverlay &&
          _selectionOverlayController.isShowing) {
        _selectionOverlayController.hide();
      }

      final shouldShowSlashOverlay = widget.isSlashMenuOpen && widget.enabled;
      if (shouldShowSlashOverlay && !_slashOverlayController.isShowing) {
        _slashOverlayController.show();
      } else if (!shouldShowSlashOverlay && _slashOverlayController.isShowing) {
        _slashOverlayController.hide();
      }
    });
  }

  void _triggerPaste({required bool plainTextOnly}) {
    if (!widget.enabled) {
      return;
    }
    final selection = widget.controller.selection;
    final textLen = widget.controller.text.length;
    final start = selection.isValid
        ? selection.start.clamp(0, textLen)
        : textLen;
    final end = selection.isValid
        ? selection.end.clamp(start, textLen)
        : textLen;
    widget.onPasteAtSelection(
      selectionStart: start,
      selectionEnd: end,
      plainTextOnly: plainTextOnly,
    );
  }

  void _handleSelectionCopyOrCut({required bool isCut}) {
    final selection = widget.controller.selection;
    final text = widget.controller.text;
    if (!selection.isValid || selection.isCollapsed) {
      return;
    }
    final start = selection.start.clamp(0, text.length);
    final end = selection.end.clamp(start, text.length);
    if (start == end) {
      return;
    }
    if (start == 0 && end == text.length && text.isNotEmpty) {
      widget.onCopy();
      if (isCut && widget.enabled) {
        widget.onTextChanged(widget.block.id, '', forceNewEntry: true);
      }
      return;
    }

    final selected = text.substring(start, end);
    if (widget.block is TextBlock) {
      final slicedMarks = sliceTextMarks(
        (widget.block as TextBlock).marks,
        start,
        end,
      );
      unawaited(
        writeInlineSelectionToFlutterClipboard(
          selected,
          slicedMarks,
          config: widget.clipboardConfig,
        ),
      );
    } else {
      resetFlutterClipboardCache();
      unawaited(Clipboard.setData(ClipboardData(text: selected)));
    }
    if (isCut && widget.enabled) {
      final nextText = '${text.substring(0, start)}${text.substring(end)}';
      widget.onTextChanged(widget.block.id, nextText, forceNewEntry: true);
      widget.controller.value = widget.controller.value.copyWith(
        text: nextText,
        selection: TextSelection.collapsed(offset: start),
        composing: TextRange.empty,
      );
    }
  }

  Offset _computeSelectionAnchorOffset(
    BuildContext context,
    TextStyle baseStyle,
    int start,
    int end,
  ) {
    final text = widget.controller.text;
    final clampedStart = start.clamp(0, text.length);
    final clampedEnd = end.clamp(clampedStart, text.length);
    final maxWidth = _textFieldMaxWidth > 0
        ? _textFieldMaxWidth
        : double.infinity;

    final span = buildFormattedTextSpan(
      text,
      widget.controller.marks,
      baseStyle: DefaultTextStyle.of(context).style.merge(baseStyle),
    );
    final painter = TextPainter(
      text: span,
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
    )..layout(maxWidth: maxWidth);

    final boxes = painter.getBoxesForSelection(
      TextSelection(baseOffset: clampedStart, extentOffset: clampedEnd),
    );
    painter.dispose();

    const barHalfWidth = 68.0;
    if (boxes.isEmpty) {
      return const Offset(barHalfWidth, -8.0);
    }

    var minTop = boxes.first.top;
    for (final box in boxes) {
      if (box.top < minTop) {
        minTop = box.top;
      }
    }

    var minLeft = double.infinity;
    var maxRight = double.negativeInfinity;
    for (final box in boxes) {
      if ((box.top - minTop).abs() <= 4.0) {
        if (box.left < minLeft) {
          minLeft = box.left;
        }
        if (box.right > maxRight) {
          maxRight = box.right;
        }
      }
    }

    var centerX = (minLeft + maxRight) / 2.0;
    if (maxWidth.isFinite && maxWidth > barHalfWidth * 2) {
      centerX = centerX.clamp(barHalfWidth, maxWidth - barHalfWidth);
    }
    return Offset(centerX, minTop - 8.0);
  }

  @override
  Widget build(BuildContext context) {
    final variant = getTextBlockVariant(widget.block);
    final meta = metaForTextVariant(variant);
    final isRichText = widget.block is TextBlock;

    return OverlayPortal(
      controller: _menuOverlayController,
      overlayChildBuilder: (overlayContext) {
        return ListenableBuilder(
          listenable: widget.controller,
          builder: (context, _) {
            final selection = widget.controller.selection;
            final textLen = widget.controller.text.length;
            final rawStart = selection.isValid ? selection.start : 0;
            final rawEnd = selection.isValid ? selection.end : 0;
            final selStart = (rawStart < rawEnd ? rawStart : rawEnd).clamp(
              0,
              textLen,
            );
            final selEnd = (rawStart < rawEnd ? rawEnd : rawStart).clamp(
              selStart,
              textLen,
            );
            final showSelectionFormatBar =
                isRichText &&
                widget.isFocused &&
                widget.enabled &&
                selStart < selEnd;
            if (!widget.isMenuOpen || showSelectionFormatBar) {
              return const SizedBox.shrink();
            }

            return Positioned(
              left: 0,
              top: 0,
              child: CompositedTransformFollower(
                link: _layerLink,
                showWhenUnlinked: false,
                followerAnchor: Alignment.bottomLeft,
                offset: const Offset(0, -10),
                child: TapRegion(
                  groupId: _tapGroupId,
                  child: TapRegion(
                    groupId: _menuTapGroupId,
                    onTapOutside: (_) {
                      if (!_isMenuOpen && widget.isMenuOpen) {
                        widget.onCloseMenu();
                      }
                    },
                    child: CallbackShortcuts(
                      bindings: <ShortcutActivator, VoidCallback>{
                        const SingleActivator(LogicalKeyboardKey.escape):
                            widget.onCloseMenu,
                      },
                      child: _EditorHistoryShortcuts(
                        enabled: widget.historyShortcutsEnabled,
                        onUndo: widget.onUndo,
                        onRedo: widget.onRedo,
                        child: _FloatingTextMenuBar(
                          blockId: widget.block.id,
                          variant: variant,
                          label: meta.label,
                          enabled: widget.enabled,
                          onMenuOpenChanged: (isOpen) {
                            _isMenuOpen = isOpen;
                          },
                          onVariantChanged: (nextVariant) {
                            _isMenuOpen = false;
                            widget.onVariantChanged(
                              widget.block.id,
                              nextVariant,
                            );
                          },
                          onCopy: () {
                            widget.onCloseMenu();
                            widget.onCopy();
                          },
                          onCut: widget.onCut,
                          onDuplicate: widget.onDuplicate,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            );
          },
        );
      },
      child: OverlayPortal(
        controller: _selectionOverlayController,
        overlayChildBuilder: (overlayContext) {
          return ListenableBuilder(
            listenable: widget.controller,
            builder: (context, _) {
              final selection = widget.controller.selection;
              final textLen = widget.controller.text.length;
              final rawStart = selection.isValid ? selection.start : 0;
              final rawEnd = selection.isValid ? selection.end : 0;
              final selStart = (rawStart < rawEnd ? rawStart : rawEnd).clamp(
                0,
                textLen,
              );
              final selEnd = (rawStart < rawEnd ? rawEnd : rawStart).clamp(
                selStart,
                textLen,
              );
              final showSelectionFormatBar =
                  isRichText &&
                  widget.isFocused &&
                  widget.enabled &&
                  selStart < selEnd;
              if (!showSelectionFormatBar) {
                return const SizedBox.shrink();
              }

              final anchorOffset = _computeSelectionAnchorOffset(
                context,
                meta.textStyle,
                selStart,
                selEnd,
              );
              final activeStyles = getActiveTextStylesAtSelection(
                widget.controller.text,
                widget.controller.marks,
                selStart,
                selEnd,
              );
              return Positioned(
                left: 0,
                top: 0,
                child: CompositedTransformFollower(
                  link: _layerLink,
                  showWhenUnlinked: false,
                  followerAnchor: Alignment.bottomCenter,
                  offset: anchorOffset,
                  child: TapRegion(
                    groupId: _tapGroupId,
                    child: _EditorHistoryShortcuts(
                      enabled: widget.historyShortcutsEnabled,
                      onUndo: widget.onUndo,
                      onRedo: widget.onRedo,
                      child: _FloatingSelectionFormatBar(
                        blockId: widget.block.id,
                        enabled: widget.enabled,
                        activeStyles: activeStyles,
                        onToggleStyle: _handleToggleStyle,
                      ),
                    ),
                  ),
                ),
              );
            },
          );
        },
        child: OverlayPortal(
          controller: _slashOverlayController,
          overlayChildBuilder: (overlayContext) {
            if (!widget.isSlashMenuOpen || !widget.enabled) {
              return const SizedBox.shrink();
            }
            final query = parseSlashQuery(widget.block.text);
            if (query == null) {
              return const SizedBox.shrink();
            }
            final options = filterSlashOptions(query);
            final clampedIndex = options.isEmpty
                ? 0
                : widget.slashHighlightIndex.clamp(0, options.length - 1);
            return Positioned(
              left: 0,
              top: 0,
              child: CompositedTransformFollower(
                link: _layerLink,
                showWhenUnlinked: false,
                targetAnchor: Alignment.bottomLeft,
                offset: const Offset(0, 6),
                child: TapRegion(
                  groupId: _tapGroupId,
                  child: _SlashCommandMenu(
                    blockId: widget.block.id,
                    options: options,
                    highlightedIndex: clampedIndex,
                    onHighlightChanged: widget.onSlashHighlightChanged,
                    onSelect: widget.onSelectSlashComponent,
                  ),
                ),
              ),
            );
          },
          child: CompositedTransformTarget(
            link: _layerLink,
            child: LayoutBuilder(
              builder: (context, constraints) {
                _textFieldMaxWidth = constraints.maxWidth;
                return TapRegion(
                  groupId: _tapGroupId,
                  onTapOutside: (_) {
                    if (!_isMenuOpen && widget.isFocused) {
                      widget.onDismissFocus();
                    }
                  },
                  child: Shortcuts(
                    shortcuts: <ShortcutActivator, Intent>{
                      const SingleActivator(
                        LogicalKeyboardKey.keyD,
                        meta: true,
                      ): const _DuplicateBlockIntent(),
                      const SingleActivator(
                        LogicalKeyboardKey.keyD,
                        control: true,
                      ): const _DuplicateBlockIntent(),
                      const SingleActivator(
                        LogicalKeyboardKey.keyV,
                        meta: true,
                        shift: true,
                      ): const _PastePlainTextIntent(),
                      const SingleActivator(
                        LogicalKeyboardKey.keyV,
                        control: true,
                        shift: true,
                      ): const _PastePlainTextIntent(),
                      if (isRichText) ...const <ShortcutActivator, Intent>{
                        SingleActivator(LogicalKeyboardKey.keyB, meta: true):
                            _ToggleInlineStyleIntent(InlineTextStyle.bold),
                        SingleActivator(LogicalKeyboardKey.keyB, control: true):
                            _ToggleInlineStyleIntent(InlineTextStyle.bold),
                        SingleActivator(LogicalKeyboardKey.keyI, meta: true):
                            _ToggleInlineStyleIntent(InlineTextStyle.italic),
                        SingleActivator(LogicalKeyboardKey.keyI, control: true):
                            _ToggleInlineStyleIntent(InlineTextStyle.italic),
                        SingleActivator(LogicalKeyboardKey.keyU, meta: true):
                            _ToggleInlineStyleIntent(InlineTextStyle.underline),
                        SingleActivator(LogicalKeyboardKey.keyU, control: true):
                            _ToggleInlineStyleIntent(InlineTextStyle.underline),
                        SingleActivator(
                          LogicalKeyboardKey.keyX,
                          meta: true,
                          shift: true,
                        ): _ToggleInlineStyleIntent(
                          InlineTextStyle.strikethrough,
                        ),
                        SingleActivator(
                          LogicalKeyboardKey.keyX,
                          control: true,
                          shift: true,
                        ): _ToggleInlineStyleIntent(
                          InlineTextStyle.strikethrough,
                        ),
                      },
                    },
                    child: Actions(
                      actions: <Type, Action<Intent>>{
                        _DuplicateBlockIntent:
                            CallbackAction<_DuplicateBlockIntent>(
                              onInvoke: (_) {
                                if (widget.enabled) {
                                  widget.onDuplicate();
                                }
                                return null;
                              },
                            ),
                        _ToggleInlineStyleIntent:
                            CallbackAction<_ToggleInlineStyleIntent>(
                              onInvoke: (intent) {
                                _handleToggleStyle(intent.style);
                                return null;
                              },
                            ),
                        _PastePlainTextIntent:
                            CallbackAction<_PastePlainTextIntent>(
                              onInvoke: (_) {
                                _triggerPaste(plainTextOnly: true);
                                return null;
                              },
                            ),
                        PasteTextIntent: CallbackAction<PasteTextIntent>(
                          onInvoke: (_) {
                            _triggerPaste(plainTextOnly: false);
                            return null;
                          },
                        ),
                        CopySelectionTextIntent:
                            CallbackAction<CopySelectionTextIntent>(
                              onInvoke: (intent) {
                                _handleSelectionCopyOrCut(
                                  isCut: intent.collapseSelection,
                                );
                                return null;
                              },
                            ),
                      },
                      child: TextField(
                        key: ValueKey<String>(
                          'd-editor-input-${widget.block.id}',
                        ),
                        controller: widget.controller,
                        focusNode: widget.focusNode,
                        enabled: widget.enabled,
                        keyboardType: TextInputType.text,
                        textInputAction: TextInputAction.next,
                        minLines: 1,
                        maxLines: null,
                        contentInsertionConfiguration: widget.enabled
                            ? ContentInsertionConfiguration(
                                allowedMimeTypes: const <String>[
                                  'image/png',
                                  'image/jpeg',
                                  'image/gif',
                                  'image/webp',
                                  'image/heic',
                                  'image/heif',
                                ],
                                onContentInserted:
                                    widget.onInsertKeyboardContent,
                              )
                            : null,
                        style: meta.textStyle,
                        decoration: InputDecoration(
                          hintText: meta.placeholder,
                          hintStyle: const TextStyle(
                            color: _kEditorPlaceholderColor,
                          ),
                          border: InputBorder.none,
                          isDense: true,
                          isCollapsed: true,
                          contentPadding: EdgeInsets.zero,
                        ),
                        onEditingComplete: () {},
                        onSubmitted: (_) => widget.onEnterPressed(),
                        onChanged: (nextText) => widget.onTextChanged(
                          widget.block.id,
                          nextText,
                          activeStyles: _pendingTypingStyles.value,
                        ),
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

class _SlashCommandMenu extends StatelessWidget {
  const _SlashCommandMenu({
    required this.blockId,
    required this.options,
    required this.highlightedIndex,
    required this.onHighlightChanged,
    required this.onSelect,
  });

  final String blockId;
  final List<SlashComponentOption> options;
  final int highlightedIndex;
  final ValueChanged<int> onHighlightChanged;
  final ValueChanged<SlashComponentKind> onSelect;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Material(
      key: ValueKey<String>('d-editor-slash-menu-$blockId'),
      elevation: 4,
      color: theme.colorScheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(8),
        side: BorderSide(color: theme.colorScheme.outlineVariant),
      ),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minWidth: 220, maxWidth: 280),
        child: Padding(
          padding: const EdgeInsets.all(4),
          child: options.isEmpty
              ? Padding(
                  key: ValueKey<String>('d-editor-slash-empty-$blockId'),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 8,
                  ),
                  child: Text(
                    'No matching components',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                )
              : Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    for (var i = 0; i < options.length; i++)
                      _SlashCommandMenuItem(
                        option: options[i],
                        isHighlighted: i == highlightedIndex,
                        onHover: () => onHighlightChanged(i),
                        onTap: () => onSelect(options[i].kind),
                      ),
                  ],
                ),
        ),
      ),
    );
  }
}

class _SlashCommandMenuItem extends StatelessWidget {
  const _SlashCommandMenuItem({
    required this.option,
    required this.isHighlighted,
    required this.onHover,
    required this.onTap,
  });

  final SlashComponentOption option;
  final bool isHighlighted;
  final VoidCallback onHover;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      button: true,
      selected: isHighlighted,
      label: option.label,
      child: MouseRegion(
        onEnter: (_) => onHover(),
        cursor: SystemMouseCursors.click,
        child: InkWell(
          key: ValueKey<String>('d-editor-slash-option-${option.kind.name}'),
          borderRadius: BorderRadius.circular(6),
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(6),
              color: isHighlighted
                  ? theme.colorScheme.surfaceContainerHighest
                  : Colors.transparent,
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Container(
                  constraints: const BoxConstraints(minWidth: 34),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 5,
                    vertical: 2,
                  ),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(4),
                    color: isHighlighted
                        ? theme.colorScheme.onSurface
                        : theme.colorScheme.surfaceContainerLowest,
                    border: Border.all(color: theme.colorScheme.outlineVariant),
                  ),
                  child: Text(
                    option.shortLabel,
                    style: theme.textTheme.labelSmall?.copyWith(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: isHighlighted
                          ? theme.colorScheme.surface
                          : theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Text(
                  option.label,
                  style: theme.textTheme.bodySmall?.copyWith(
                    fontSize: 13,
                    fontWeight: isHighlighted
                        ? FontWeight.w600
                        : FontWeight.w500,
                    color: theme.colorScheme.onSurface,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _EditableImageBlockItem extends StatefulWidget {
  const _EditableImageBlockItem({
    required this.block,
    this.anchorMenuInsideTop = false,
    this.fullWidthBorderRadius,
    required this.altController,
    required this.altFocusNode,
    required this.captionController,
    required this.captionFocusNode,
    required this.chooseImageFocusNode,
    required this.focusNode,
    required this.isHovered,
    required this.isFocused,
    required this.isMenuOpen,
    required this.isDraggingAnyBlock,
    required this.horizontalPadding,
    required this.enabled,
    required this.historyShortcutsEnabled,
    required this.onUndo,
    required this.onRedo,
    required this.imageConfig,
    required this.onImportImageUrl,
    required this.pendingUploadTask,
    required this.onPendingUploadSettled,
    required this.onFocus,
    required this.onDismissFocus,
    required this.onCloseMenu,
    required this.onImageChanged,
    required this.onToggleCaptionStyle,
    required this.onCopy,
    required this.onCut,
    required this.onDuplicate,
    required this.onPasteAfter,
    super.key,
  });

  final ImageLikeBlock block;
  final bool anchorMenuInsideTop;
  final BorderRadius? fullWidthBorderRadius;
  final TextEditingController altController;
  final FocusNode altFocusNode;
  final DRichTextEditingController captionController;
  final FocusNode captionFocusNode;
  final FocusNode chooseImageFocusNode;
  final FocusNode focusNode;
  final bool isHovered;
  final bool isFocused;
  final bool isMenuOpen;
  final bool isDraggingAnyBlock;
  final EdgeInsets horizontalPadding;
  final bool enabled;
  final bool historyShortcutsEnabled;
  final VoidCallback onUndo;
  final VoidCallback onRedo;
  final DEditorImageConfig? imageConfig;
  final DEditorImageUrlImportCallback? onImportImageUrl;
  final _PendingImageUploadTask? pendingUploadTask;
  final void Function(String blockId, int taskId) onPendingUploadSettled;
  final VoidCallback onFocus;
  final VoidCallback onDismissFocus;
  final VoidCallback onCloseMenu;
  final void Function({
    String? src,
    String? alt,
    ImageBlockWidth? width,
    String? caption,
    List<InlineTextStyle>? captionActiveStyles,
    bool fromUpload,
  })
  onImageChanged;
  final void Function(
    String blockId,
    InlineTextStyle style,
    int selectionStart,
    int selectionEnd,
  )
  onToggleCaptionStyle;
  final VoidCallback onCopy;
  final VoidCallback onCut;
  final VoidCallback onDuplicate;
  final void Function({required bool plainTextOnly}) onPasteAfter;

  @override
  State<_EditableImageBlockItem> createState() =>
      _EditableImageBlockItemState();
}

class _EditableImageBlockItemState extends State<_EditableImageBlockItem> {
  final LayerLink _layerLink = LayerLink();
  final OverlayPortalController _overlayController = OverlayPortalController();
  final ValueNotifier<List<InlineTextStyle>?> _pendingCaptionTypingStyles =
      ValueNotifier<List<InlineTextStyle>?>(null);
  late String _lastObservedCaptionText;
  late TextSelection _lastObservedCaptionSelection;

  bool _isMenuOpen = false;
  int _uploadCounter = 0;
  bool _isUploading = false;
  double? _uploadProgress;
  Uint8List? _previewBytes;
  String? _errorMessage;
  DEditorPickedImage? _lastPickedImage;
  String? _lastRemoteUrl;
  int? _activeTaskId;
  int? _lastStartedTaskId;

  Object get _tapGroupId => 'd-editor-block-group-${widget.block.id}';
  Object get _menuTapGroupId => 'd-editor-menu-group-${widget.block.id}';

  @override
  void initState() {
    super.initState();
    _lastObservedCaptionText = widget.captionController.text;
    _lastObservedCaptionSelection = widget.captionController.selection;
    widget.captionController.addListener(_handleCaptionControllerChanged);
    _scheduleOverlaySync();
    _maybeStartPendingTask();
  }

  @override
  void dispose() {
    widget.captionController.removeListener(_handleCaptionControllerChanged);
    _pendingCaptionTypingStyles.dispose();
    final pendingTaskId = _activeTaskId;
    _activeTaskId = null;
    if (pendingTaskId != null) {
      final blockId = widget.block.id;
      final onSettled = widget.onPendingUploadSettled;
      scheduleMicrotask(() => onSettled(blockId, pendingTaskId));
    }
    super.dispose();
  }

  void _handleCaptionControllerChanged() {
    final nextText = widget.captionController.text;
    final nextSelection = widget.captionController.selection;
    if (nextText == _lastObservedCaptionText &&
        _lastObservedCaptionSelection.isValid &&
        nextSelection.isValid &&
        nextSelection != _lastObservedCaptionSelection) {
      _pendingCaptionTypingStyles.value = null;
    }
    _lastObservedCaptionText = nextText;
    _lastObservedCaptionSelection = nextSelection;
  }

  void _handleToggleCaptionStyle(InlineTextStyle style) {
    if (!widget.enabled) {
      return;
    }
    final caption = widget.block.caption ?? '';
    final selection = widget.captionController.selection;
    final captionLen = caption.length;

    if (selection.isValid && !selection.isCollapsed) {
      final rawStart = selection.start < selection.end
          ? selection.start
          : selection.end;
      final rawEnd = selection.start < selection.end
          ? selection.end
          : selection.start;
      final start = rawStart.clamp(0, captionLen);
      final end = rawEnd.clamp(start, captionLen);
      if (start < end) {
        _pendingCaptionTypingStyles.value = null;
        widget.onToggleCaptionStyle(widget.block.id, style, start, end);
        widget.captionFocusNode.requestFocus();
        return;
      }
    }

    final caretPos = selection.isValid
        ? selection.baseOffset.clamp(0, captionLen)
        : captionLen;
    final currentBase =
        _pendingCaptionTypingStyles.value ??
        getActiveTextStylesAtSelection(
          caption,
          widget.block.captionMarks,
          caretPos,
          caretPos,
        );
    final nextPending = currentBase.contains(style)
        ? currentBase.where((item) => item != style).toList(growable: false)
        : sortInlineTextStyles(<InlineTextStyle>[...currentBase, style]);
    _pendingCaptionTypingStyles.value = nextPending;
    widget.captionFocusNode.requestFocus();
  }

  @override
  void didUpdateWidget(covariant _EditableImageBlockItem oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isFocused != widget.isFocused && !widget.isFocused) {
      _pendingCaptionTypingStyles.value = null;
    }
    if (oldWidget.isMenuOpen != widget.isMenuOpen) {
      _scheduleOverlaySync();
    }
    if (!identical(oldWidget.captionController, widget.captionController)) {
      oldWidget.captionController.removeListener(
        _handleCaptionControllerChanged,
      );
      _lastObservedCaptionText = widget.captionController.text;
      _lastObservedCaptionSelection = widget.captionController.selection;
      widget.captionController.addListener(_handleCaptionControllerChanged);
    }
    if (oldWidget.pendingUploadTask?.id != widget.pendingUploadTask?.id) {
      _maybeStartPendingTask();
    }
  }

  void _maybeStartPendingTask() {
    final task = widget.pendingUploadTask;
    if (task == null || _lastStartedTaskId == task.id) {
      return;
    }
    _lastStartedTaskId = task.id;
    scheduleMicrotask(() {
      if (!mounted) {
        widget.onPendingUploadSettled(widget.block.id, task.id);
        return;
      }
      switch (task) {
        case _PendingPickedImageTask(:final image):
          unawaited(_uploadPickedImage(image, taskId: task.id));
        case _PendingRemoteUrlImageTask(:final url):
          unawaited(_importRemoteImageUrl(url, taskId: task.id));
      }
    });
  }

  void _settleTaskIfActive(int? taskId) {
    if (taskId == null) {
      return;
    }
    if (_activeTaskId == taskId) {
      _activeTaskId = null;
    }
    widget.onPendingUploadSettled(widget.block.id, taskId);
  }

  void _scheduleOverlaySync() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      if (widget.isMenuOpen && !_overlayController.isShowing) {
        _overlayController.show();
      } else if (!widget.isMenuOpen && _overlayController.isShowing) {
        _overlayController.hide();
      }
    });
  }

  void _cancelUpload() {
    final pendingTaskId = _activeTaskId;
    _activeTaskId = null;
    _uploadCounter += 1;
    setState(() {
      _isUploading = false;
      _uploadProgress = null;
      _previewBytes = null;
    });
    if (pendingTaskId != null) {
      widget.onPendingUploadSettled(widget.block.id, pendingTaskId);
    }
  }

  Future<void> _pickAndUpload() async {
    final config = widget.imageConfig;
    if (config == null || !widget.enabled || _isUploading) {
      return;
    }
    widget.onFocus();
    final picked = await config.onPickImage(context);
    if (!mounted || picked == null) {
      return;
    }
    await _uploadPickedImage(picked);
  }

  Future<void> _uploadPickedImage(
    DEditorPickedImage picked, {
    int? taskId,
  }) async {
    final config = widget.imageConfig;
    if (config == null || !widget.enabled) {
      _settleTaskIfActive(taskId);
      return;
    }

    final runId = ++_uploadCounter;
    if (taskId != null) {
      _activeTaskId = taskId;
    }
    setState(() {
      _isUploading = true;
      _uploadProgress = null;
      _previewBytes = null;
      _errorMessage = null;
      _lastPickedImage = picked;
      _lastRemoteUrl = null;
    });

    try {
      final prepared = config.onPrepareImage != null
          ? await config.onPrepareImage!(picked)
          : picked;
      if (!mounted || runId != _uploadCounter) {
        return;
      }

      final maxBytes = config.maxSizeBytes;
      if (maxBytes != null && prepared.bytes.lengthInBytes > maxBytes) {
        setState(() {
          _isUploading = false;
          _uploadProgress = null;
          _previewBytes = null;
          _lastPickedImage = null;
          _errorMessage =
              'Image exceeds maximum size (${_formatMaxSize(maxBytes)}).';
        });
        return;
      }

      setState(() {
        _previewBytes = isHeicPickedImage(prepared) ? null : prepared.bytes;
        _lastPickedImage = prepared;
      });

      final result = await config.onUploadImage(
        prepared,
        blockId: widget.block.id,
        onProgress: (progress) {
          if (!mounted || runId != _uploadCounter) {
            return;
          }
          setState(() {
            _uploadProgress = progress.clamp(0.0, 1.0);
          });
        },
      );

      if (!mounted || runId != _uploadCounter) {
        return;
      }

      if (!isSafeImageSrc(result.src)) {
        throw const FormatException(
          'Upload callback must return a valid http(s), relative, or data:image URL.',
        );
      }

      final nextAlt = widget.block.alt.isEmpty ? result.alt : null;
      setState(() {
        _isUploading = false;
        _uploadProgress = null;
        _previewBytes = null;
        _errorMessage = null;
        _lastPickedImage = null;
      });
      widget.onImageChanged(src: result.src, alt: nextAlt, fromUpload: true);
    } on Object catch (error) {
      if (!mounted || runId != _uploadCounter) {
        return;
      }
      setState(() {
        _isUploading = false;
        _uploadProgress = null;
        _previewBytes = null;
        _errorMessage = error.toString();
      });
    } finally {
      _settleTaskIfActive(taskId);
    }
  }

  Future<void> _importRemoteImageUrl(String url, {int? taskId}) async {
    final importer = widget.onImportImageUrl;
    if (importer == null || !widget.enabled) {
      _settleTaskIfActive(taskId);
      return;
    }

    final runId = ++_uploadCounter;
    if (taskId != null) {
      _activeTaskId = taskId;
    }
    setState(() {
      _isUploading = true;
      _uploadProgress = null;
      _previewBytes = null;
      _errorMessage = null;
      _lastPickedImage = null;
      _lastRemoteUrl = url;
    });

    try {
      final result = await importer(
        url,
        blockId: widget.block.id,
        onProgress: (progress) {
          if (!mounted || runId != _uploadCounter) {
            return;
          }
          setState(() {
            _uploadProgress = progress.clamp(0.0, 1.0);
          });
        },
      );

      if (!mounted || runId != _uploadCounter) {
        return;
      }

      if (!isSafeImageSrc(result.src)) {
        throw const FormatException(
          'Image import callback must return a valid http(s), relative, or data:image URL.',
        );
      }

      final nextAlt = widget.block.alt.isEmpty ? result.alt : null;
      setState(() {
        _isUploading = false;
        _uploadProgress = null;
        _previewBytes = null;
        _errorMessage = null;
        _lastRemoteUrl = null;
      });
      widget.onImageChanged(src: result.src, alt: nextAlt, fromUpload: true);
    } on Object catch (error) {
      if (!mounted || runId != _uploadCounter) {
        return;
      }
      setState(() {
        _isUploading = false;
        _uploadProgress = null;
        _previewBytes = null;
        _errorMessage = error.toString();
      });
    } finally {
      _settleTaskIfActive(taskId);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final hasUploadConfig = widget.imageConfig != null;
    final hasSafePersistedSrc = isSafeImageSrc(widget.block.src);
    final hasInvalidPersistedSrc =
        widget.block.src.trim().isNotEmpty && !hasSafePersistedSrc;
    final isFeature = widget.block is FeatureBlock;
    final hasImage = _previewBytes != null || hasSafePersistedSrc;
    final isFullWidth =
        getEffectiveImageWidth(widget.block) == ImageBlockWidth.full &&
        hasImage;
    final EdgeInsets contentInset = isFullWidth
        ? widget.horizontalPadding
        : EdgeInsets.zero;

    return OverlayPortal(
      controller: _overlayController,
      overlayChildBuilder: (overlayContext) {
        return Positioned(
          left: 0,
          top: 0,
          child: CompositedTransformFollower(
            link: _layerLink,
            showWhenUnlinked: false,
            followerAnchor: widget.anchorMenuInsideTop
                ? Alignment.topLeft
                : Alignment.bottomLeft,
            offset: Offset(
              isFullWidth ? widget.horizontalPadding.left : 0,
              widget.anchorMenuInsideTop ? 8 : -10,
            ),
            child: TapRegion(
              groupId: _tapGroupId,
              child: TapRegion(
                groupId: _menuTapGroupId,
                onTapOutside: (_) {
                  if (!_isMenuOpen && widget.isMenuOpen) {
                    widget.onCloseMenu();
                  }
                },
                child: CallbackShortcuts(
                  bindings: <ShortcutActivator, VoidCallback>{
                    const SingleActivator(LogicalKeyboardKey.escape):
                        widget.onCloseMenu,
                  },
                  child: _EditorHistoryShortcuts(
                    enabled: widget.historyShortcutsEnabled,
                    onUndo: widget.onUndo,
                    onRedo: widget.onRedo,
                    child: _FloatingImageMenuBar(
                      blockId: widget.block.id,
                      isFeature: isFeature,
                      altController: widget.altController,
                      altFocusNode: widget.altFocusNode,
                      hasImage: hasImage,
                      isUploading: _isUploading,
                      canUpload:
                          widget.enabled && hasUploadConfig && !_isUploading,
                      hasUploadConfig: hasUploadConfig,
                      enabled: widget.enabled,
                      onMenuOpenChanged: (isOpen) {
                        _isMenuOpen = isOpen;
                      },
                      onUploadPressed: _pickAndUpload,
                      onAltChanged: (nextAlt) =>
                          widget.onImageChanged(alt: nextAlt),
                      onCopy: () {
                        widget.onCloseMenu();
                        widget.onCopy();
                      },
                      onCut: () {
                        _cancelUpload();
                        widget.onCut();
                      },
                      onDuplicate: widget.onDuplicate,
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
      },
      child: CompositedTransformTarget(
        link: _layerLink,
        child: TapRegion(
          groupId: _tapGroupId,
          onTapOutside: (_) {
            if (!_isMenuOpen && widget.isFocused) {
              widget.onDismissFocus();
            }
          },
          child: Shortcuts(
            shortcuts: const <ShortcutActivator, Intent>{
              SingleActivator(LogicalKeyboardKey.keyC, meta: true):
                  _CopyBlockIntent(),
              SingleActivator(LogicalKeyboardKey.keyC, control: true):
                  _CopyBlockIntent(),
              SingleActivator(LogicalKeyboardKey.keyX, meta: true):
                  _CutBlockIntent(),
              SingleActivator(LogicalKeyboardKey.keyX, control: true):
                  _CutBlockIntent(),
              SingleActivator(LogicalKeyboardKey.keyD, meta: true):
                  _DuplicateBlockIntent(),
              SingleActivator(LogicalKeyboardKey.keyD, control: true):
                  _DuplicateBlockIntent(),
              SingleActivator(LogicalKeyboardKey.keyV, meta: true):
                  _PasteBlockIntent(),
              SingleActivator(LogicalKeyboardKey.keyV, control: true):
                  _PasteBlockIntent(),
              SingleActivator(LogicalKeyboardKey.keyV, meta: true, shift: true):
                  _PastePlainTextIntent(),
              SingleActivator(
                LogicalKeyboardKey.keyV,
                control: true,
                shift: true,
              ): _PastePlainTextIntent(),
            },
            child: Actions(
              actions: <Type, Action<Intent>>{
                _CopyBlockIntent: CallbackAction<_CopyBlockIntent>(
                  onInvoke: (_) {
                    if (widget.focusNode.hasPrimaryFocus) {
                      widget.onCopy();
                    }
                    return null;
                  },
                ),
                _CutBlockIntent: CallbackAction<_CutBlockIntent>(
                  onInvoke: (_) {
                    if (!isFeature &&
                        widget.enabled &&
                        widget.focusNode.hasPrimaryFocus) {
                      _cancelUpload();
                      widget.onCut();
                    }
                    return null;
                  },
                ),
                _DuplicateBlockIntent: CallbackAction<_DuplicateBlockIntent>(
                  onInvoke: (_) {
                    if (!isFeature &&
                        widget.enabled &&
                        widget.focusNode.hasPrimaryFocus) {
                      widget.onDuplicate();
                    }
                    return null;
                  },
                ),
                _PasteBlockIntent: CallbackAction<_PasteBlockIntent>(
                  onInvoke: (_) {
                    if (widget.enabled && widget.focusNode.hasPrimaryFocus) {
                      widget.onPasteAfter(plainTextOnly: false);
                    }
                    return null;
                  },
                ),
                _PastePlainTextIntent: CallbackAction<_PastePlainTextIntent>(
                  onInvoke: (_) {
                    if (widget.enabled && widget.focusNode.hasPrimaryFocus) {
                      widget.onPasteAfter(plainTextOnly: true);
                    }
                    return null;
                  },
                ),
              },
              child: Focus(
                focusNode: widget.focusNode,
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: widget.onFocus,
                  child: Stack(
                    clipBehavior: Clip.none,
                    children: <Widget>[
                      if (widget.isFocused && !isFullWidth)
                        Positioned(
                          left: -6,
                          right: -6,
                          top: -4,
                          bottom: -4,
                          child: IgnorePointer(
                            child: DecoratedBox(
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(8),
                                color: theme.colorScheme.surfaceContainerLowest,
                                border: Border.all(
                                  color: theme.colorScheme.outline,
                                ),
                              ),
                            ),
                          ),
                        ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: <Widget>[
                          if (_previewBytes != null)
                            _buildImageFrame(
                              theme: theme,
                              isFullWidth: isFullWidth,
                              child: Opacity(
                                opacity: _isUploading ? 0.6 : 1,
                                child: Image.memory(
                                  _previewBytes!,
                                  key: ValueKey<String>(
                                    'd-editor-image-preview-${widget.block.id}',
                                  ),
                                  width: isFullWidth ? double.infinity : null,
                                  fit: isFullWidth
                                      ? BoxFit.fitWidth
                                      : BoxFit.contain,
                                  errorBuilder: (context, _, _) =>
                                      _buildPlaceholder(
                                        theme: theme,
                                        message: 'Uploading image…',
                                        showChooseButton: false,
                                      ),
                                ),
                              ),
                            )
                          else if (hasSafePersistedSrc)
                            _buildImageFrame(
                              theme: theme,
                              isFullWidth: isFullWidth,
                              child: buildSafeEditorImage(
                                src: widget.block.src,
                                alt: widget.block.alt,
                                width: isFullWidth ? double.infinity : null,
                                fit: isFullWidth
                                    ? BoxFit.fitWidth
                                    : BoxFit.contain,
                                imageKey: ValueKey<String>(
                                  'd-editor-image-preview-${widget.block.id}',
                                ),
                                fallbackBuilder: (context) => _buildPlaceholder(
                                  theme: theme,
                                  message: isLikelyHeicSrc(widget.block.src)
                                      ? 'HEIC/HEIF image could not be decoded on this platform.'
                                      : 'Image could not be loaded.',
                                  showChooseButton:
                                      hasUploadConfig && widget.enabled,
                                ),
                              ),
                            )
                          else
                            _buildPlaceholder(
                              theme: theme,
                              message: hasInvalidPersistedSrc
                                  ? 'Unsupported image URL.'
                                  : hasUploadConfig
                                  ? (isFeature
                                        ? 'Choose a feature image to upload.'
                                        : 'Choose an image to upload.')
                                  : 'Image upload is not configured.',
                              showChooseButton:
                                  hasUploadConfig && widget.enabled,
                            ),
                          if (widget.isFocused) ...<Widget>[
                            const SizedBox(height: 6),
                            Padding(
                              padding: contentInset,
                              child: Shortcuts(
                                shortcuts: const <ShortcutActivator, Intent>{
                                  SingleActivator(
                                    LogicalKeyboardKey.keyB,
                                    meta: true,
                                  ): _ToggleInlineStyleIntent(
                                    InlineTextStyle.bold,
                                  ),
                                  SingleActivator(
                                    LogicalKeyboardKey.keyB,
                                    control: true,
                                  ): _ToggleInlineStyleIntent(
                                    InlineTextStyle.bold,
                                  ),
                                  SingleActivator(
                                    LogicalKeyboardKey.keyI,
                                    meta: true,
                                  ): _ToggleInlineStyleIntent(
                                    InlineTextStyle.italic,
                                  ),
                                  SingleActivator(
                                    LogicalKeyboardKey.keyI,
                                    control: true,
                                  ): _ToggleInlineStyleIntent(
                                    InlineTextStyle.italic,
                                  ),
                                  SingleActivator(
                                    LogicalKeyboardKey.keyU,
                                    meta: true,
                                  ): _ToggleInlineStyleIntent(
                                    InlineTextStyle.underline,
                                  ),
                                  SingleActivator(
                                    LogicalKeyboardKey.keyU,
                                    control: true,
                                  ): _ToggleInlineStyleIntent(
                                    InlineTextStyle.underline,
                                  ),
                                  SingleActivator(
                                    LogicalKeyboardKey.keyX,
                                    meta: true,
                                    shift: true,
                                  ): _ToggleInlineStyleIntent(
                                    InlineTextStyle.strikethrough,
                                  ),
                                  SingleActivator(
                                    LogicalKeyboardKey.keyX,
                                    control: true,
                                    shift: true,
                                  ): _ToggleInlineStyleIntent(
                                    InlineTextStyle.strikethrough,
                                  ),
                                },
                                child: Actions(
                                  actions: <Type, Action<Intent>>{
                                    _ToggleInlineStyleIntent:
                                        CallbackAction<
                                          _ToggleInlineStyleIntent
                                        >(
                                          onInvoke: (intent) {
                                            _handleToggleCaptionStyle(
                                              intent.style,
                                            );
                                            return null;
                                          },
                                        ),
                                  },
                                  child: TextField(
                                    key: ValueKey<String>(
                                      'd-editor-image-caption-${widget.block.id}',
                                    ),
                                    controller: widget.captionController,
                                    focusNode: widget.captionFocusNode,
                                    enabled: widget.enabled,
                                    minLines: 1,
                                    maxLines: null,
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontSize: 14,
                                      height: 1.45,
                                      color: theme.colorScheme.onSurfaceVariant,
                                    ),
                                    decoration: const InputDecoration(
                                      hintText: 'Add a caption…',
                                      hintStyle: TextStyle(
                                        color: _kEditorPlaceholderColor,
                                      ),
                                      border: InputBorder.none,
                                      isDense: true,
                                      isCollapsed: true,
                                      contentPadding: EdgeInsets.zero,
                                    ),
                                    onChanged: (nextCaption) =>
                                        widget.onImageChanged(
                                          caption: nextCaption,
                                          captionActiveStyles:
                                              _pendingCaptionTypingStyles.value,
                                        ),
                                  ),
                                ),
                              ),
                            ),
                          ] else if (widget.block.caption != null &&
                              widget.block.caption!.isNotEmpty) ...<Widget>[
                            const SizedBox(height: 6),
                            Padding(
                              padding: contentInset,
                              child: widget.block.captionMarks.isEmpty
                                  ? Text(
                                      widget.block.caption!,
                                      key: ValueKey<String>(
                                        'd-editor-image-caption-text-${widget.block.id}',
                                      ),
                                      textAlign: TextAlign.center,
                                      style: TextStyle(
                                        fontSize: 14,
                                        height: 1.45,
                                        color:
                                            theme.colorScheme.onSurfaceVariant,
                                      ),
                                    )
                                  : Text.rich(
                                      buildFormattedTextSpan(
                                        widget.block.caption!,
                                        widget.block.captionMarks,
                                        baseStyle: TextStyle(
                                          fontSize: 14,
                                          height: 1.45,
                                          color: theme
                                              .colorScheme
                                              .onSurfaceVariant,
                                        ),
                                      ),
                                      key: ValueKey<String>(
                                        'd-editor-image-caption-text-${widget.block.id}',
                                      ),
                                      textAlign: TextAlign.center,
                                    ),
                            ),
                          ],
                          if (_errorMessage != null) ...<Widget>[
                            const SizedBox(height: 8),
                            Padding(
                              padding: contentInset,
                              child: Container(
                                key: ValueKey<String>(
                                  'd-editor-image-error-${widget.block.id}',
                                ),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 8,
                                ),
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(6),
                                  color: theme.colorScheme.errorContainer,
                                ),
                                child: Row(
                                  children: <Widget>[
                                    Expanded(
                                      child: Text(
                                        _errorMessage!,
                                        style: theme.textTheme.bodySmall
                                            ?.copyWith(
                                              color: theme
                                                  .colorScheme
                                                  .onErrorContainer,
                                            ),
                                      ),
                                    ),
                                    if (widget.enabled &&
                                        ((_lastPickedImage != null &&
                                                hasUploadConfig) ||
                                            (_lastRemoteUrl != null &&
                                                widget.onImportImageUrl !=
                                                    null)))
                                      TextButton(
                                        key: ValueKey<String>(
                                          'd-editor-image-retry-${widget.block.id}',
                                        ),
                                        onPressed: () {
                                          final last = _lastPickedImage;
                                          if (last != null) {
                                            unawaited(_uploadPickedImage(last));
                                            return;
                                          }
                                          final lastUrl = _lastRemoteUrl;
                                          if (lastUrl != null) {
                                            unawaited(
                                              _importRemoteImageUrl(lastUrl),
                                            );
                                          }
                                        },
                                        child: const Text('Retry'),
                                      ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildImageFrame({
    required ThemeData theme,
    required bool isFullWidth,
    required Widget child,
  }) {
    final isToggleVisible =
        widget.enabled &&
        !widget.isDraggingAnyBlock &&
        (widget.isHovered || widget.isFocused || widget.isMenuOpen);

    final frameRadius = isFullWidth
        ? (widget.fullWidthBorderRadius ?? BorderRadius.zero)
        : BorderRadius.circular(8);

    final Widget frame = ClipRRect(
      key: ValueKey<String>('d-editor-image-frame-${widget.block.id}'),
      borderRadius: frameRadius,
      child: Stack(
        alignment: Alignment.center,
        children: <Widget>[
          child,
          if (widget.isFocused && isFullWidth)
            Positioned.fill(
              child: IgnorePointer(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    borderRadius: frameRadius,
                    border: Border.all(
                      color: theme.colorScheme.outline,
                      width: 2,
                    ),
                  ),
                ),
              ),
            ),
          Positioned(
            top: 8,
            right: isFullWidth ? widget.horizontalPadding.right + 8 : 8,
            child: _ImageWidthToggleButton(
              key: ValueKey<String>(
                'd-editor-image-width-toggle-${widget.block.id}',
              ),
              blockId: widget.block.id,
              isFullWidth: isFullWidth,
              enabled: widget.enabled,
              isVisible: isToggleVisible,
              onToggle: () => widget.onImageChanged(
                width: isFullWidth
                    ? ImageBlockWidth.standard
                    : ImageBlockWidth.full,
              ),
            ),
          ),
          if (_isUploading)
            Positioned.fill(
              child: Container(
                key: ValueKey<String>(
                  'd-editor-image-uploading-${widget.block.id}',
                ),
                color: Colors.black.withValues(alpha: 0.45),
                padding: const EdgeInsets.all(16),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: <Widget>[
                    SizedBox(
                      width: 180,
                      child: LinearProgressIndicator(value: _uploadProgress),
                    ),
                    const SizedBox(height: 8),
                    OutlinedButton(
                      onPressed: _cancelUpload,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.white,
                        side: const BorderSide(color: Colors.white70),
                        visualDensity: VisualDensity.compact,
                      ),
                      child: const Text('Cancel'),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
    return isFullWidth
        ? frame
        : Align(alignment: Alignment.centerLeft, child: frame);
  }

  Widget _buildPlaceholder({
    required ThemeData theme,
    required String message,
    required bool showChooseButton,
  }) {
    return Container(
      key: ValueKey<String>('d-editor-image-placeholder-${widget.block.id}'),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: theme.colorScheme.outlineVariant),
        color: theme.colorScheme.surfaceContainerLowest,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(
            Icons.image_outlined,
            size: 28,
            color: theme.colorScheme.onSurfaceVariant,
          ),
          const SizedBox(height: 6),
          Text(
            message,
            textAlign: TextAlign.center,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          if (showChooseButton) ...<Widget>[
            const SizedBox(height: 10),
            OutlinedButton.icon(
              key: ValueKey<String>('d-editor-image-choose-${widget.block.id}'),
              focusNode: widget.chooseImageFocusNode,
              onPressed: _isUploading ? null : _pickAndUpload,
              icon: const Icon(Icons.upload_outlined, size: 16),
              label: Text(
                widget.block is FeatureBlock
                    ? 'Choose feature image'
                    : 'Choose image',
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _FloatingSelectionFormatBar extends StatelessWidget {
  const _FloatingSelectionFormatBar({
    required this.blockId,
    required this.enabled,
    required this.activeStyles,
    required this.onToggleStyle,
  });

  final String blockId;
  final bool enabled;
  final List<InlineTextStyle> activeStyles;
  final ValueChanged<InlineTextStyle> onToggleStyle;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Focus(
      canRequestFocus: false,
      descendantsAreFocusable: false,
      child: Material(
        key: ValueKey<String>('d-editor-selection-menu-$blockId'),
        elevation: 6,
        color: theme.colorScheme.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(8),
          side: BorderSide(color: theme.colorScheme.outlineVariant),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              _InlineFormatButton(
                key: ValueKey<String>('d-editor-format-bold-$blockId'),
                label: 'B',
                semanticLabel: 'Bold',
                tooltip: 'Bold (Cmd/Ctrl+B)',
                isActive: activeStyles.contains(InlineTextStyle.bold),
                enabled: enabled,
                textStyle: const TextStyle(fontWeight: FontWeight.w700),
                onPressed: () => onToggleStyle(InlineTextStyle.bold),
              ),
              const SizedBox(width: 2),
              _InlineFormatButton(
                key: ValueKey<String>('d-editor-format-italic-$blockId'),
                label: 'I',
                semanticLabel: 'Italic',
                tooltip: 'Italic (Cmd/Ctrl+I)',
                isActive: activeStyles.contains(InlineTextStyle.italic),
                enabled: enabled,
                textStyle: const TextStyle(
                  fontStyle: FontStyle.italic,
                  fontWeight: FontWeight.w600,
                ),
                onPressed: () => onToggleStyle(InlineTextStyle.italic),
              ),
              const SizedBox(width: 2),
              _InlineFormatButton(
                key: ValueKey<String>('d-editor-format-underline-$blockId'),
                label: 'U',
                semanticLabel: 'Underline',
                tooltip: 'Underline (Cmd/Ctrl+U)',
                isActive: activeStyles.contains(InlineTextStyle.underline),
                enabled: enabled,
                textStyle: const TextStyle(
                  decoration: TextDecoration.underline,
                  fontWeight: FontWeight.w600,
                ),
                onPressed: () => onToggleStyle(InlineTextStyle.underline),
              ),
              const SizedBox(width: 2),
              _InlineFormatButton(
                key: ValueKey<String>('d-editor-format-strikethrough-$blockId'),
                label: 'S',
                semanticLabel: 'Strikethrough',
                tooltip: 'Strikethrough (Cmd/Ctrl+Shift+X)',
                isActive: activeStyles.contains(InlineTextStyle.strikethrough),
                enabled: enabled,
                textStyle: const TextStyle(
                  decoration: TextDecoration.lineThrough,
                  fontWeight: FontWeight.w600,
                ),
                onPressed: () => onToggleStyle(InlineTextStyle.strikethrough),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _FloatingTextMenuBar extends StatelessWidget {
  const _FloatingTextMenuBar({
    required this.blockId,
    required this.variant,
    required this.label,
    required this.enabled,
    required this.onMenuOpenChanged,
    required this.onVariantChanged,
    required this.onCopy,
    required this.onCut,
    required this.onDuplicate,
  });

  final String blockId;
  final TextBlockVariant variant;
  final String label;
  final bool enabled;
  final ValueChanged<bool> onMenuOpenChanged;
  final ValueChanged<TextBlockVariant> onVariantChanged;
  final VoidCallback onCopy;
  final VoidCallback onCut;
  final VoidCallback onDuplicate;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Material(
      key: ValueKey<String>('d-editor-floating-menu-$blockId'),
      elevation: 4,
      color: theme.colorScheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(8),
        side: BorderSide(color: theme.colorScheme.outlineVariant),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            PopupMenuButton<TextBlockVariant>(
              key: ValueKey<String>('d-editor-type-$blockId'),
              enabled: enabled,
              initialValue: variant,
              tooltip: 'Change component type',
              onOpened: () => onMenuOpenChanged(true),
              onCanceled: () => onMenuOpenChanged(false),
              onSelected: onVariantChanged,
              itemBuilder: (context) => TextBlockVariant.values
                  .map(
                    (option) => PopupMenuItem<TextBlockVariant>(
                      value: option,
                      child: Text(metaForTextVariant(option).label),
                    ),
                  )
                  .toList(growable: false),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      label,
                      style: theme.textTheme.labelMedium?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(width: 2),
                    const Icon(Icons.arrow_drop_down, size: 18),
                  ],
                ),
              ),
            ),
            SizedBox(
              height: 18,
              child: VerticalDivider(
                width: 8,
                color: theme.colorScheme.outlineVariant,
              ),
            ),
            _BlockOverflowMenuButton(
              blockId: blockId,
              enabled: enabled,
              onMenuOpenChanged: onMenuOpenChanged,
              onCopy: onCopy,
              onCut: onCut,
              onDuplicate: onDuplicate,
            ),
          ],
        ),
      ),
    );
  }
}

class _InlineFormatButton extends StatelessWidget {
  const _InlineFormatButton({
    required this.label,
    required this.semanticLabel,
    required this.tooltip,
    required this.isActive,
    required this.enabled,
    required this.textStyle,
    required this.onPressed,
    super.key,
  });

  final String label;
  final String semanticLabel;
  final String tooltip;
  final bool isActive;
  final bool enabled;
  final TextStyle textStyle;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final bgColor = isActive
        ? theme.colorScheme.onSurface
        : const Color(0x00000000);
    final fgColor = !enabled
        ? theme.colorScheme.onSurface.withValues(alpha: 0.38)
        : isActive
        ? theme.colorScheme.surface
        : theme.colorScheme.onSurfaceVariant;

    return Semantics(
      button: true,
      toggled: isActive,
      label: semanticLabel,
      child: Tooltip(
        message: tooltip,
        child: Material(
          color: bgColor,
          borderRadius: BorderRadius.circular(6),
          child: InkWell(
            canRequestFocus: false,
            borderRadius: BorderRadius.circular(6),
            onTap: enabled ? onPressed : null,
            child: SizedBox(
              width: 28,
              height: 28,
              child: Center(
                child: Text(
                  label,
                  style: textStyle.copyWith(fontSize: 13, color: fgColor),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _FloatingImageMenuBar extends StatelessWidget {
  const _FloatingImageMenuBar({
    required this.blockId,
    required this.isFeature,
    required this.altController,
    required this.altFocusNode,
    required this.hasImage,
    required this.isUploading,
    required this.canUpload,
    required this.hasUploadConfig,
    required this.enabled,
    required this.onMenuOpenChanged,
    required this.onUploadPressed,
    required this.onAltChanged,
    required this.onCopy,
    required this.onCut,
    required this.onDuplicate,
  });

  final String blockId;
  final bool isFeature;
  final TextEditingController altController;
  final FocusNode altFocusNode;
  final bool hasImage;
  final bool isUploading;
  final bool canUpload;
  final bool hasUploadConfig;
  final bool enabled;
  final ValueChanged<bool> onMenuOpenChanged;
  final VoidCallback onUploadPressed;
  final ValueChanged<String> onAltChanged;
  final VoidCallback onCopy;
  final VoidCallback onCut;
  final VoidCallback onDuplicate;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final uploadLabel = isUploading
        ? 'Uploading…'
        : hasImage
        ? 'Replace'
        : 'Upload';

    return Material(
      key: ValueKey<String>('d-editor-floating-menu-$blockId'),
      elevation: 4,
      color: theme.colorScheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(8),
        side: BorderSide(color: theme.colorScheme.outlineVariant),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Tooltip(
              message: hasUploadConfig
                  ? '$uploadLabel image'
                  : 'Provide imageConfig to enable image uploads',
              child: FilledButton.tonalIcon(
                key: ValueKey<String>('d-editor-image-upload-$blockId'),
                onPressed: canUpload ? onUploadPressed : null,
                icon: const Icon(Icons.upload_outlined, size: 15),
                label: Text(uploadLabel),
                style: FilledButton.styleFrom(
                  visualDensity: VisualDensity.compact,
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  textStyle: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ),
            SizedBox(
              height: 18,
              child: VerticalDivider(
                width: 10,
                color: theme.colorScheme.outlineVariant,
              ),
            ),
            SizedBox(
              width: 140,
              child: TextField(
                key: ValueKey<String>('d-editor-image-alt-$blockId'),
                controller: altController,
                focusNode: altFocusNode,
                enabled: enabled,
                style: theme.textTheme.bodySmall,
                decoration: const InputDecoration(
                  hintText: 'Alt text…',
                  hintStyle: TextStyle(color: _kEditorPlaceholderColor),
                  isDense: true,
                  contentPadding: EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 6,
                  ),
                  border: OutlineInputBorder(),
                ),
                onTapOutside: (_) {},
                onChanged: onAltChanged,
              ),
            ),
            SizedBox(
              height: 18,
              child: VerticalDivider(
                width: 10,
                color: theme.colorScheme.outlineVariant,
              ),
            ),
            _BlockOverflowMenuButton(
              blockId: blockId,
              enabled: enabled,
              allowCut: !isFeature,
              allowDuplicate: !isFeature,
              onMenuOpenChanged: onMenuOpenChanged,
              onCopy: onCopy,
              onCut: onCut,
              onDuplicate: onDuplicate,
            ),
          ],
        ),
      ),
    );
  }
}

class _BlockOverflowMenuButton extends StatelessWidget {
  const _BlockOverflowMenuButton({
    required this.blockId,
    required this.enabled,
    this.allowCut = true,
    this.allowDuplicate = true,
    required this.onMenuOpenChanged,
    required this.onCopy,
    required this.onCut,
    required this.onDuplicate,
  });

  final String blockId;
  final bool enabled;
  final bool allowCut;
  final bool allowDuplicate;
  final ValueChanged<bool> onMenuOpenChanged;
  final VoidCallback onCopy;
  final VoidCallback onCut;
  final VoidCallback onDuplicate;

  @override
  Widget build(BuildContext context) {
    return PopupMenuButton<_BlockOverflowAction>(
      key: ValueKey<String>('d-editor-overflow-$blockId'),
      tooltip: 'More actions',
      padding: EdgeInsets.zero,
      iconSize: 16,
      icon: const Icon(Icons.more_horiz, size: 16),
      onOpened: () => onMenuOpenChanged(true),
      onCanceled: () => onMenuOpenChanged(false),
      onSelected: (action) {
        onMenuOpenChanged(false);
        switch (action) {
          case _BlockOverflowAction.copy:
            onCopy();
          case _BlockOverflowAction.cut:
            if (enabled && allowCut) {
              onCut();
            }
          case _BlockOverflowAction.duplicate:
            if (enabled && allowDuplicate) {
              onDuplicate();
            }
        }
      },
      itemBuilder: (context) => <PopupMenuEntry<_BlockOverflowAction>>[
        PopupMenuItem<_BlockOverflowAction>(
          key: ValueKey<String>('d-editor-action-copy-$blockId'),
          value: _BlockOverflowAction.copy,
          child: const Text('Copy'),
        ),
        if (allowCut)
          PopupMenuItem<_BlockOverflowAction>(
            key: ValueKey<String>('d-editor-action-cut-$blockId'),
            value: _BlockOverflowAction.cut,
            enabled: enabled,
            child: const Text('Cut'),
          ),
        if (allowDuplicate)
          PopupMenuItem<_BlockOverflowAction>(
            key: ValueKey<String>('d-editor-action-duplicate-$blockId'),
            value: _BlockOverflowAction.duplicate,
            enabled: enabled,
            child: const Text('Duplicate'),
          ),
      ],
    );
  }
}

class _ImageWidthToggleButton extends StatefulWidget {
  const _ImageWidthToggleButton({
    required this.blockId,
    required this.isFullWidth,
    required this.enabled,
    required this.isVisible,
    required this.onToggle,
    super.key,
  });

  final String blockId;
  final bool isFullWidth;
  final bool enabled;
  final bool isVisible;
  final VoidCallback onToggle;

  @override
  State<_ImageWidthToggleButton> createState() =>
      _ImageWidthToggleButtonState();
}

class _ImageWidthToggleButtonState extends State<_ImageWidthToggleButton> {
  bool _isHovered = false;

  @override
  Widget build(BuildContext context) {
    final label = widget.isFullWidth
        ? 'Reset image width'
        : 'Expand image to full width';

    return IgnorePointer(
      ignoring: !widget.isVisible,
      child: AnimatedOpacity(
        key: ValueKey<String>(
          'd-editor-image-width-toggle-opacity-${widget.blockId}',
        ),
        opacity: widget.isVisible ? 1.0 : 0.0,
        duration: const Duration(milliseconds: 150),
        child: Semantics(
          button: true,
          enabled: widget.enabled,
          toggled: widget.isFullWidth,
          label: label,
          child: Tooltip(
            message: label,
            child: MouseRegion(
              cursor: widget.enabled
                  ? SystemMouseCursors.click
                  : SystemMouseCursors.forbidden,
              onEnter: (_) {
                if (!_isHovered) {
                  setState(() => _isHovered = true);
                }
              },
              onExit: (_) {
                if (_isHovered) {
                  setState(() => _isHovered = false);
                }
              },
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: widget.enabled ? widget.onToggle : null,
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 120),
                  width: 28,
                  height: 28,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(6),
                    color: _isHovered
                        ? const Color(0xE60F172A)
                        : const Color(0xB80F172A),
                    border: Border.all(
                      color: Colors.white.withValues(alpha: 0.22),
                    ),
                  ),
                  child: Icon(
                    widget.isFullWidth
                        ? Icons.close_fullscreen
                        : Icons.open_in_full,
                    size: 15,
                    color: Colors.white,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
