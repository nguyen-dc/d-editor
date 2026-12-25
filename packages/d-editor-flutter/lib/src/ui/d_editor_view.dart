import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/rendering.dart';
import 'package:material_ui/material_ui.dart';

import '../core/document.dart';
import 'd_editor_image_config.dart';
import 'text_block_meta.dart';

enum _InsertableComponent { title, heading1, heading2, heading3, text, image }

enum _InsertSlotVisibilityMode { scrollTriggered, hoverTriggered, alwaysVisible }

const double _kBlockStackGap = 14.0;
const double _kHalfBlockStackGap = _kBlockStackGap / 2.0;

String _labelForInsertable(_InsertableComponent kind) {
  return switch (kind) {
    _InsertableComponent.title => metaForTextVariant(
      TextBlockVariant.title,
    ).label,
    _InsertableComponent.heading1 => metaForTextVariant(
      TextBlockVariant.heading1,
    ).label,
    _InsertableComponent.heading2 => metaForTextVariant(
      TextBlockVariant.heading2,
    ).label,
    _InsertableComponent.heading3 => metaForTextVariant(
      TextBlockVariant.heading3,
    ).label,
    _InsertableComponent.text => metaForTextVariant(
      TextBlockVariant.text,
    ).label,
    _InsertableComponent.image => 'Image',
  };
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
/// Each component renders content only; all block controls live in a floating
/// menu bar anchored to the top-left of the component when it is focused.
class DEditorView extends StatefulWidget {
  const DEditorView({
    required this.document,
    this.onChanged,
    this.imageConfig,
    super.key,
  });

  final DocumentEnvelopeV1 document;
  final ValueChanged<DocumentEnvelopeV1>? onChanged;
  final DEditorImageConfig? imageConfig;

  @override
  State<DEditorView> createState() => _DEditorViewState();
}

class _DEditorViewState extends State<DEditorView> {
  final Map<String, TextEditingController> _controllers =
      <String, TextEditingController>{};
  final Map<String, TextEditingController> _altControllers =
      <String, TextEditingController>{};
  final Map<String, TextEditingController> _captionControllers =
      <String, TextEditingController>{};
  final Map<String, FocusNode> _focusNodes = <String, FocusNode>{};
  final Map<String, VoidCallback> _focusListeners = <String, VoidCallback>{};

  int? _openSlotIndex;
  String? _focusedBlockId;
  ScrollPosition? _scrollPosition;
  double? _lastScrollPixels;
  Timer? _hideScrollSlotsTimer;
  bool _isScrollSlotsVisible = false;

  @override
  void initState() {
    super.initState();
    _syncBlockResources(widget.document);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncScrollPosition();
  }

  @override
  void didUpdateWidget(covariant DEditorView oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncBlockResources(widget.document);
    if (_focusedBlockId != null &&
        !widget.document.blocks.any((block) => block.id == _focusedBlockId)) {
      _focusedBlockId = null;
    }
  }

  @override
  void dispose() {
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
    super.dispose();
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
    final node = FocusNode(debugLabel: 'd-editor-block-$blockId');
    void listener() {
      if (!mounted) {
        return;
      }
      if (node.hasFocus && _focusedBlockId != blockId) {
        setState(() {
          _focusedBlockId = blockId;
          _openSlotIndex = null;
        });
      }
    }

    node.addListener(listener);
    _focusNodes[blockId] = node;
    _focusListeners[blockId] = listener;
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

  void _syncBlockResources(DocumentEnvelopeV1 doc) {
    final activeTextIds = <String>{};
    final activeImageIds = <String>{};
    final activeAllIds = <String>{};

    for (final block in doc.blocks) {
      activeAllIds.add(block.id);
      _ensureFocusNode(block.id);

      if (block is TextLikeBlock) {
        activeTextIds.add(block.id);
        _syncController(_controllers, block.id, block.text);
      } else if (block is ImageBlock) {
        activeImageIds.add(block.id);
        _syncController(_altControllers, block.id, block.alt);
        _syncController(_captionControllers, block.id, block.caption ?? '');
      }
    }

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

  void _toggleSlot(int index) {
    setState(() {
      _openSlotIndex = _openSlotIndex == index ? null : index;
    });
  }

  void _handleInsert(int index, _InsertableComponent kind) {
    final callback = widget.onChanged;
    if (callback == null) {
      return;
    }
    final nextId = generateNextBlockId(widget.document);
    final EditorBlock nextBlock = switch (kind) {
      _InsertableComponent.title => createBlockFromVariant(
        nextId,
        TextBlockVariant.title,
      ),
      _InsertableComponent.heading1 => createBlockFromVariant(
        nextId,
        TextBlockVariant.heading1,
      ),
      _InsertableComponent.heading2 => createBlockFromVariant(
        nextId,
        TextBlockVariant.heading2,
      ),
      _InsertableComponent.heading3 => createBlockFromVariant(
        nextId,
        TextBlockVariant.heading3,
      ),
      _InsertableComponent.text => createBlockFromVariant(
        nextId,
        TextBlockVariant.text,
      ),
      _InsertableComponent.image => createImageBlock(nextId),
    };
    final nextDoc = insertBlock(widget.document, nextBlock, index: index);
    setState(() {
      _openSlotIndex = null;
      _focusedBlockId = nextId;
    });
    callback(nextDoc);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      _focusNodes[nextId]?.requestFocus();
    });
  }

  void _handleFocusBlock(String blockId) {
    if (_focusedBlockId != blockId || _openSlotIndex != null) {
      setState(() {
        _focusedBlockId = blockId;
        _openSlotIndex = null;
      });
    }
    _focusNodes[blockId]?.requestFocus();
  }

  void _handleDismissFocus(String blockId) {
    if (_focusedBlockId != blockId) {
      return;
    }
    _focusNodes[blockId]?.unfocus();
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _focusedBlockId = null;
    });
  }

  void _handleTextChanged(String blockId, String nextText) {
    final callback = widget.onChanged;
    if (callback == null) {
      return;
    }
    callback(updateTextBlockContent(widget.document, blockId, nextText));
  }

  void _handleVariantChanged(String blockId, TextBlockVariant nextVariant) {
    final callback = widget.onChanged;
    if (callback == null) {
      return;
    }
    callback(convertTextBlock(widget.document, blockId, nextVariant));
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
    String? caption,
  }) {
    final callback = widget.onChanged;
    if (callback == null) {
      return;
    }
    final exists = widget.document.blocks.any(
      (block) => block.id == blockId && block is ImageBlock,
    );
    if (!exists) {
      return;
    }
    callback(
      updateImageBlock(
        widget.document,
        blockId,
        src: src,
        alt: alt,
        caption: caption,
      ),
    );
  }

  void _handleMove(int fromIndex, int toIndex) {
    final callback = widget.onChanged;
    if (callback == null) {
      return;
    }
    callback(moveBlock(widget.document, fromIndex, toIndex));
  }

  void _handleRemove(String blockId) {
    final callback = widget.onChanged;
    if (callback == null) {
      return;
    }
    if (_focusedBlockId == blockId) {
      setState(() {
        _focusedBlockId = null;
      });
    }
    callback(removeBlock(widget.document, blockId));
  }

  @override
  Widget build(BuildContext context) {
    final doc = widget.document;
    final theme = Theme.of(context);
    final enabled = widget.onChanged != null;
    final visibilityMode = _resolveInsertSlotVisibilityMode(context);

    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: 'd-editor:${doc.id}',
      child: doc.blocks.isEmpty
          ? Column(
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
                        'Start your document by inserting a component.',
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 10),
                      _InsertSlot(
                        index: 0,
                        positionLabel: 'first component',
                        isOpen: _openSlotIndex == 0,
                        enabled: enabled,
                        onToggle: _toggleSlot,
                        onSelect: _handleInsert,
                      ),
                    ],
                  ),
                ),
              ],
            )
          : LayoutBuilder(
              builder: (BuildContext context, BoxConstraints constraints) {
                final slotWidth = constraints.hasBoundedWidth
                    ? constraints.maxWidth
                    : null;
                return _EditorStack(
                  key: ValueKey<String>('d-editor-${doc.id}'),
                  children: <Widget>[
                    _EditorOverlayChild(
                      verticalOffset: 0.5,
                      child: _CompactInsertSlotTrigger(
                        index: 0,
                        positionLabel: 'at top',
                        isOpen: _openSlotIndex == 0,
                        enabled: enabled,
                        visibilityMode: visibilityMode,
                        isScrollVisible: _isScrollSlotsVisible,
                        slotWidth: slotWidth,
                        onToggle: _toggleSlot,
                        onSelect: _handleInsert,
                      ),
                    ),
                    for (var i = 0; i < doc.blocks.length; i++) ...<Widget>[
                      if (i > 0) ...<Widget>[
                        const SizedBox(height: _kHalfBlockStackGap),
                        _EditorOverlayChild(
                          child: _CompactInsertSlotTrigger(
                            index: i,
                            positionLabel: 'between',
                            isOpen: _openSlotIndex == i,
                            enabled: enabled,
                            visibilityMode: visibilityMode,
                            isScrollVisible: _isScrollSlotsVisible,
                            slotWidth: slotWidth,
                            onToggle: _toggleSlot,
                            onSelect: _handleInsert,
                          ),
                        ),
                        const SizedBox(height: _kHalfBlockStackGap),
                      ],
                      _buildEditableBlock(
                        block: doc.blocks[i],
                        index: i,
                        total: doc.blocks.length,
                        enabled: enabled,
                      ),
                    ],
                    _EditorOverlayChild(
                      verticalOffset: -0.5,
                      child: _CompactInsertSlotTrigger(
                        index: doc.blocks.length,
                        positionLabel: 'at bottom',
                        isOpen: _openSlotIndex == doc.blocks.length,
                        enabled: enabled,
                        visibilityMode: visibilityMode,
                        isScrollVisible: _isScrollSlotsVisible,
                        slotWidth: slotWidth,
                        onToggle: _toggleSlot,
                        onSelect: _handleInsert,
                      ),
                    ),
                  ],
                );
              },
            ),
    );
  }

  Widget _buildEditableBlock({
    required EditorBlock block,
    required int index,
    required int total,
    required bool enabled,
  }) {
    if (block is ImageBlock) {
      return _EditableImageBlockItem(
        key: ValueKey<String>('d-editor-block-${block.id}'),
        block: block,
        altController: _altControllers[block.id]!,
        captionController: _captionControllers[block.id]!,
        focusNode: _focusNodes[block.id]!,
        index: index,
        total: total,
        isFocused: _focusedBlockId == block.id,
        enabled: enabled,
        imageConfig: widget.imageConfig,
        onFocus: () => _handleFocusBlock(block.id),
        onDismissFocus: () => _handleDismissFocus(block.id),
        onImageChanged: ({String? src, String? alt, String? caption}) =>
            _handleImageChanged(
              block.id,
              src: src,
              alt: alt,
              caption: caption,
            ),
        onMoveUp: () => _handleMove(index, index - 1),
        onMoveDown: () => _handleMove(index, index + 1),
        onRemove: () => _handleRemove(block.id),
      );
    }

    final textBlock = block as TextLikeBlock;
    return _EditableTextBlockItem(
      key: ValueKey<String>('d-editor-block-${textBlock.id}'),
      block: textBlock,
      controller: _controllers[textBlock.id]!,
      focusNode: _focusNodes[textBlock.id]!,
      index: index,
      total: total,
      isFocused: _focusedBlockId == textBlock.id,
      enabled: enabled,
      onDismissFocus: () => _handleDismissFocus(textBlock.id),
      onTextChanged: _handleTextChanged,
      onVariantChanged: _handleVariantChanged,
      onMoveUp: () => _handleMove(index, index - 1),
      onMoveDown: () => _handleMove(index, index + 1),
      onRemove: () => _handleRemove(textBlock.id),
    );
  }
}

class _InsertSlotPicker extends StatelessWidget {
  const _InsertSlotPicker({required this.index, required this.onSelect});

  final int index;
  final void Function(int index, _InsertableComponent kind) onSelect;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      key: ValueKey<String>('d-editor-picker-$index'),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(8),
        color: theme.colorScheme.surfaceContainerLow,
        border: Border.all(color: theme.colorScheme.outlineVariant),
      ),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        alignment: WrapAlignment.center,
        children: _InsertableComponent.values
            .map(
              (kind) => FilledButton.tonal(
                key: ValueKey<String>('d-editor-picker-$index-${kind.name}'),
                onPressed: () => onSelect(index, kind),
                child: Text(_labelForInsertable(kind)),
              ),
            )
            .toList(growable: false),
      ),
    );
  }
}

class _InsertSlot extends StatelessWidget {
  const _InsertSlot({
    required this.index,
    required this.positionLabel,
    required this.isOpen,
    required this.enabled,
    required this.onToggle,
    required this.onSelect,
  });

  final int index;
  final String positionLabel;
  final bool isOpen;
  final bool enabled;
  final ValueChanged<int> onToggle;
  final void Function(int index, _InsertableComponent kind) onSelect;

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
              onPressed: enabled ? () => onToggle(index) : null,
              icon: Icon(isOpen ? Icons.close : Icons.add, size: 16),
              label: Text(isOpen ? 'Close picker' : 'Insert $positionLabel'),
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
        if (isOpen) ...<Widget>[
          const SizedBox(height: 8),
          _InsertSlotPicker(index: index, onSelect: onSelect),
        ],
      ],
    );
  }
}

class _CompactInsertSlotTrigger extends StatefulWidget {
  const _CompactInsertSlotTrigger({
    required this.index,
    required this.positionLabel,
    required this.isOpen,
    required this.enabled,
    required this.visibilityMode,
    required this.isScrollVisible,
    required this.slotWidth,
    required this.onToggle,
    required this.onSelect,
  });

  final int index;
  final String positionLabel;
  final bool isOpen;
  final bool enabled;
  final _InsertSlotVisibilityMode visibilityMode;
  final bool isScrollVisible;
  final double? slotWidth;
  final ValueChanged<int> onToggle;
  final void Function(int index, _InsertableComponent kind) onSelect;

  @override
  State<_CompactInsertSlotTrigger> createState() =>
      _CompactInsertSlotTriggerState();
}

class _CompactInsertSlotTriggerState extends State<_CompactInsertSlotTrigger> {
  final LayerLink _pickerLink = LayerLink();
  final OverlayPortalController _pickerOverlayController =
      OverlayPortalController();
  bool _isHovered = false;

  @override
  void initState() {
    super.initState();
    _schedulePickerOverlaySync();
  }

  @override
  void didUpdateWidget(covariant _CompactInsertSlotTrigger oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isOpen != widget.isOpen) {
      _schedulePickerOverlaySync();
    }
  }

  void _schedulePickerOverlaySync() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      if (widget.isOpen && !_pickerOverlayController.isShowing) {
        _pickerOverlayController.show();
      } else if (!widget.isOpen && _pickerOverlayController.isShowing) {
        _pickerOverlayController.hide();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isVisible = switch (widget.visibilityMode) {
      _InsertSlotVisibilityMode.alwaysVisible => true,
      _InsertSlotVisibilityMode.hoverTriggered => widget.isOpen || _isHovered,
      _InsertSlotVisibilityMode.scrollTriggered =>
        widget.isOpen || widget.isScrollVisible,
    };

    Widget slotVisual = OverlayPortal(
      controller: _pickerOverlayController,
      overlayChildBuilder: (BuildContext overlayContext) {
        return Positioned(
          left: 0,
          top: 0,
          child: CompositedTransformFollower(
            link: _pickerLink,
            showWhenUnlinked: false,
            targetAnchor: Alignment.bottomCenter,
            followerAnchor: Alignment.topCenter,
            offset: const Offset(0, 6),
            child: SizedBox(
              width: widget.slotWidth,
              child: Material(
                elevation: 6,
                borderRadius: BorderRadius.circular(8),
                color: Colors.transparent,
                child: _InsertSlotPicker(
                  index: widget.index,
                  onSelect: widget.onSelect,
                ),
              ),
            ),
          ),
        );
      },
      child: CompositedTransformTarget(
        link: _pickerLink,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 22),
          child: Stack(
            alignment: Alignment.center,
            children: <Widget>[
              IgnorePointer(
                child: AnimatedOpacity(
                  key: ValueKey<String>(
                    'd-editor-insert-opacity-${widget.index}',
                  ),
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
                        ? () => widget.onToggle(widget.index)
                        : null,
                    icon: Icon(
                      widget.isOpen ? Icons.close : Icons.add,
                      size: 13,
                    ),
                    label: Text(
                      widget.isOpen
                          ? 'Close picker'
                          : 'Insert ${widget.positionLabel}',
                    ),
                    style: OutlinedButton.styleFrom(
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      minimumSize: Size.zero,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 3,
                      ),
                      backgroundColor: widget.isOpen
                          ? theme.colorScheme.onSurface
                          : theme.colorScheme.surface,
                      foregroundColor: widget.isOpen
                          ? theme.colorScheme.surface
                          : theme.colorScheme.onSurfaceVariant,
                      side: BorderSide(
                        color: widget.isOpen
                            ? theme.colorScheme.onSurface
                            : theme.colorScheme.outlineVariant,
                      ),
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
        ),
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
      child: slotVisual,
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
      context.paintChild(currentChild, offset + Offset(0, _childVerticalOffset));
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

class _EditorStackParentData extends ContainerBoxParentData<RenderBox> {
  bool isOverlayLayer = false;
  double verticalOffset = 0.0;
}

class _EditorOverlayChild extends ParentDataWidget<_EditorStackParentData> {
  const _EditorOverlayChild({required super.child, this.verticalOffset = 0.0});

  final double verticalOffset;

  @override
  void applyParentData(RenderObject renderObject) {
    final parentData = renderObject.parentData! as _EditorStackParentData;
    var needsLayout = false;
    if (!parentData.isOverlayLayer) {
      parentData.isOverlayLayer = true;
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
    var child = firstChild;
    while (child != null) {
      final childParentData = child.parentData! as _EditorStackParentData;
      if (!childParentData.isOverlayLayer) {
        context.paintChild(child, childParentData.offset + offset);
      }
      child = childParentData.nextSibling;
    }

    child = firstChild;
    while (child != null) {
      final childParentData = child.parentData! as _EditorStackParentData;
      if (childParentData.isOverlayLayer) {
        context.paintChild(child, childParentData.offset + offset);
      }
      child = childParentData.nextSibling;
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
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) {
    var child = lastChild;
    while (child != null) {
      final currentChild = child;
      final childParentData =
          currentChild.parentData! as _EditorStackParentData;
      if (childParentData.isOverlayLayer) {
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

    child = lastChild;
    while (child != null) {
      final currentChild = child;
      final childParentData =
          currentChild.parentData! as _EditorStackParentData;
      if (!childParentData.isOverlayLayer) {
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

    return false;
  }
}

class _EditableTextBlockItem extends StatefulWidget {
  const _EditableTextBlockItem({
    required this.block,
    required this.controller,
    required this.focusNode,
    required this.index,
    required this.total,
    required this.isFocused,
    required this.enabled,
    required this.onDismissFocus,
    required this.onTextChanged,
    required this.onVariantChanged,
    required this.onMoveUp,
    required this.onMoveDown,
    required this.onRemove,
    super.key,
  });

  final TextLikeBlock block;
  final TextEditingController controller;
  final FocusNode focusNode;
  final int index;
  final int total;
  final bool isFocused;
  final bool enabled;
  final VoidCallback onDismissFocus;
  final void Function(String blockId, String nextText) onTextChanged;
  final void Function(String blockId, TextBlockVariant nextVariant)
  onVariantChanged;
  final VoidCallback onMoveUp;
  final VoidCallback onMoveDown;
  final VoidCallback onRemove;

  @override
  State<_EditableTextBlockItem> createState() => _EditableTextBlockItemState();
}

class _EditableTextBlockItemState extends State<_EditableTextBlockItem> {
  final LayerLink _layerLink = LayerLink();
  final OverlayPortalController _overlayController = OverlayPortalController();
  bool _isTypeMenuOpen = false;

  Object get _tapGroupId => 'd-editor-block-group-${widget.block.id}';

  @override
  void initState() {
    super.initState();
    _scheduleOverlaySync();
  }

  @override
  void didUpdateWidget(covariant _EditableTextBlockItem oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isFocused != widget.isFocused) {
      _scheduleOverlaySync();
    }
  }

  void _scheduleOverlaySync() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      if (widget.isFocused && !_overlayController.isShowing) {
        _overlayController.show();
      } else if (!widget.isFocused && _overlayController.isShowing) {
        _overlayController.hide();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final variant = getTextBlockVariant(widget.block);
    final meta = metaForTextVariant(variant);

    return OverlayPortal(
      controller: _overlayController,
      overlayChildBuilder: (overlayContext) {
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
              child: _FloatingTextMenuBar(
                blockId: widget.block.id,
                variant: variant,
                label: meta.label,
                index: widget.index,
                total: widget.total,
                enabled: widget.enabled,
                onMenuOpenChanged: (isOpen) {
                  _isTypeMenuOpen = isOpen;
                },
                onVariantChanged: (nextVariant) {
                  _isTypeMenuOpen = false;
                  widget.onVariantChanged(widget.block.id, nextVariant);
                },
                onMoveUp: widget.onMoveUp,
                onMoveDown: widget.onMoveDown,
                onRemove: widget.onRemove,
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
            if (!_isTypeMenuOpen && widget.isFocused) {
              widget.onDismissFocus();
            }
          },
          child: Stack(
            clipBehavior: Clip.none,
            children: <Widget>[
              if (widget.isFocused)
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
                        border: Border.all(color: theme.colorScheme.outline),
                      ),
                    ),
                  ),
                ),
              TextField(
                key: ValueKey<String>('d-editor-input-${widget.block.id}'),
                controller: widget.controller,
                focusNode: widget.focusNode,
                enabled: widget.enabled,
                minLines: 1,
                maxLines: null,
                style: meta.textStyle,
                decoration: InputDecoration(
                  hintText: meta.placeholder,
                  border: InputBorder.none,
                  isDense: true,
                  isCollapsed: true,
                  contentPadding: EdgeInsets.zero,
                ),
                onChanged: (nextText) =>
                    widget.onTextChanged(widget.block.id, nextText),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _EditableImageBlockItem extends StatefulWidget {
  const _EditableImageBlockItem({
    required this.block,
    required this.altController,
    required this.captionController,
    required this.focusNode,
    required this.index,
    required this.total,
    required this.isFocused,
    required this.enabled,
    required this.imageConfig,
    required this.onFocus,
    required this.onDismissFocus,
    required this.onImageChanged,
    required this.onMoveUp,
    required this.onMoveDown,
    required this.onRemove,
    super.key,
  });

  final ImageBlock block;
  final TextEditingController altController;
  final TextEditingController captionController;
  final FocusNode focusNode;
  final int index;
  final int total;
  final bool isFocused;
  final bool enabled;
  final DEditorImageConfig? imageConfig;
  final VoidCallback onFocus;
  final VoidCallback onDismissFocus;
  final void Function({String? src, String? alt, String? caption})
  onImageChanged;
  final VoidCallback onMoveUp;
  final VoidCallback onMoveDown;
  final VoidCallback onRemove;

  @override
  State<_EditableImageBlockItem> createState() =>
      _EditableImageBlockItemState();
}

class _EditableImageBlockItemState extends State<_EditableImageBlockItem> {
  final LayerLink _layerLink = LayerLink();
  final OverlayPortalController _overlayController = OverlayPortalController();
  final FocusNode _captionFocusNode = FocusNode();

  int _uploadCounter = 0;
  bool _isUploading = false;
  double? _uploadProgress;
  Uint8List? _previewBytes;
  String? _errorMessage;
  DEditorPickedImage? _lastPickedImage;

  Object get _tapGroupId => 'd-editor-block-group-${widget.block.id}';

  @override
  void initState() {
    super.initState();
    _captionFocusNode.addListener(_handleCaptionFocusChanged);
    _scheduleOverlaySync();
  }

  @override
  void dispose() {
    _captionFocusNode.removeListener(_handleCaptionFocusChanged);
    _captionFocusNode.dispose();
    super.dispose();
  }

  void _handleCaptionFocusChanged() {
    if (_captionFocusNode.hasFocus && !widget.isFocused) {
      widget.onFocus();
    }
  }

  @override
  void didUpdateWidget(covariant _EditableImageBlockItem oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isFocused != widget.isFocused) {
      _scheduleOverlaySync();
    }
  }

  void _scheduleOverlaySync() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      if (widget.isFocused && !_overlayController.isShowing) {
        _overlayController.show();
      } else if (!widget.isFocused && _overlayController.isShowing) {
        _overlayController.hide();
      }
    });
  }

  void _cancelUpload() {
    _uploadCounter += 1;
    setState(() {
      _isUploading = false;
      _uploadProgress = null;
      _previewBytes = null;
    });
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

  Future<void> _uploadPickedImage(DEditorPickedImage picked) async {
    final config = widget.imageConfig;
    if (config == null || !widget.enabled) {
      return;
    }

    final runId = ++_uploadCounter;
    setState(() {
      _isUploading = true;
      _uploadProgress = null;
      _previewBytes = null;
      _errorMessage = null;
      _lastPickedImage = picked;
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
      widget.onImageChanged(src: result.src, alt: nextAlt);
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
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final hasUploadConfig = widget.imageConfig != null;
    final hasSafePersistedSrc = isSafeImageSrc(widget.block.src);
    final hasInvalidPersistedSrc =
        widget.block.src.trim().isNotEmpty && !hasSafePersistedSrc;
    final hasImage = _previewBytes != null || hasSafePersistedSrc;

    return OverlayPortal(
      controller: _overlayController,
      overlayChildBuilder: (overlayContext) {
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
              child: _FloatingImageMenuBar(
                blockId: widget.block.id,
                altController: widget.altController,
                hasImage: hasImage,
                isUploading: _isUploading,
                canUpload: widget.enabled && hasUploadConfig && !_isUploading,
                hasUploadConfig: hasUploadConfig,
                index: widget.index,
                total: widget.total,
                enabled: widget.enabled,
                onUploadPressed: _pickAndUpload,
                onAltChanged: (nextAlt) => widget.onImageChanged(alt: nextAlt),
                onMoveUp: widget.onMoveUp,
                onMoveDown: widget.onMoveDown,
                onRemove: () {
                  _cancelUpload();
                  widget.onRemove();
                },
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
            if (widget.isFocused) {
              widget.onDismissFocus();
            }
          },
          child: Focus(
            focusNode: widget.focusNode,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: widget.onFocus,
              child: Stack(
                clipBehavior: Clip.none,
                children: <Widget>[
                  if (widget.isFocused)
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
                          child: Opacity(
                            opacity: _isUploading ? 0.6 : 1,
                            child: Image.memory(
                              _previewBytes!,
                              key: ValueKey<String>(
                                'd-editor-image-preview-${widget.block.id}',
                              ),
                              fit: BoxFit.contain,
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
                          child: buildSafeEditorImage(
                            src: widget.block.src,
                            alt: widget.block.alt,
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
                              ? 'Choose an image to upload.'
                              : 'Image upload is not configured.',
                          showChooseButton: hasUploadConfig && widget.enabled,
                        ),
                      if (widget.isFocused) ...<Widget>[
                        const SizedBox(height: 6),
                        TextField(
                          key: ValueKey<String>(
                            'd-editor-image-caption-${widget.block.id}',
                          ),
                          controller: widget.captionController,
                          focusNode: _captionFocusNode,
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
                            border: InputBorder.none,
                            isDense: true,
                            isCollapsed: true,
                            contentPadding: EdgeInsets.zero,
                          ),
                          onChanged: (nextCaption) =>
                              widget.onImageChanged(caption: nextCaption),
                        ),
                      ] else if (widget.block.caption != null &&
                          widget.block.caption!.isNotEmpty) ...<Widget>[
                        const SizedBox(height: 6),
                        Text(
                          widget.block.caption!,
                          key: ValueKey<String>(
                            'd-editor-image-caption-text-${widget.block.id}',
                          ),
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 14,
                            height: 1.45,
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                      if (_errorMessage != null) ...<Widget>[
                        const SizedBox(height: 8),
                        Container(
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
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: theme.colorScheme.onErrorContainer,
                                  ),
                                ),
                              ),
                              if (_lastPickedImage != null &&
                                  widget.enabled &&
                                  hasUploadConfig)
                                TextButton(
                                  key: ValueKey<String>(
                                    'd-editor-image-retry-${widget.block.id}',
                                  ),
                                  onPressed: () {
                                    final last = _lastPickedImage;
                                    if (last != null) {
                                      _uploadPickedImage(last);
                                    }
                                  },
                                  child: const Text('Retry'),
                                ),
                            ],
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
    );
  }

  Widget _buildImageFrame({required ThemeData theme, required Widget child}) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(8),
      child: Stack(
        alignment: Alignment.center,
        children: <Widget>[
          child,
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
              onPressed: _isUploading ? null : _pickAndUpload,
              icon: const Icon(Icons.upload_outlined, size: 16),
              label: const Text('Choose image'),
            ),
          ],
        ],
      ),
    );
  }
}

class _FloatingTextMenuBar extends StatelessWidget {
  const _FloatingTextMenuBar({
    required this.blockId,
    required this.variant,
    required this.label,
    required this.index,
    required this.total,
    required this.enabled,
    required this.onMenuOpenChanged,
    required this.onVariantChanged,
    required this.onMoveUp,
    required this.onMoveDown,
    required this.onRemove,
  });

  final String blockId;
  final TextBlockVariant variant;
  final String label;
  final int index;
  final int total;
  final bool enabled;
  final ValueChanged<bool> onMenuOpenChanged;
  final ValueChanged<TextBlockVariant> onVariantChanged;
  final VoidCallback onMoveUp;
  final VoidCallback onMoveDown;
  final VoidCallback onRemove;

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
            _BlockOrderButtons(
              blockId: blockId,
              label: label,
              index: index,
              total: total,
              enabled: enabled,
              onMoveUp: onMoveUp,
              onMoveDown: onMoveDown,
              onRemove: onRemove,
            ),
          ],
        ),
      ),
    );
  }
}

class _FloatingImageMenuBar extends StatelessWidget {
  const _FloatingImageMenuBar({
    required this.blockId,
    required this.altController,
    required this.hasImage,
    required this.isUploading,
    required this.canUpload,
    required this.hasUploadConfig,
    required this.index,
    required this.total,
    required this.enabled,
    required this.onUploadPressed,
    required this.onAltChanged,
    required this.onMoveUp,
    required this.onMoveDown,
    required this.onRemove,
  });

  final String blockId;
  final TextEditingController altController;
  final bool hasImage;
  final bool isUploading;
  final bool canUpload;
  final bool hasUploadConfig;
  final int index;
  final int total;
  final bool enabled;
  final VoidCallback onUploadPressed;
  final ValueChanged<String> onAltChanged;
  final VoidCallback onMoveUp;
  final VoidCallback onMoveDown;
  final VoidCallback onRemove;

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
                enabled: enabled,
                style: theme.textTheme.bodySmall,
                decoration: const InputDecoration(
                  hintText: 'Alt text…',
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
            _BlockOrderButtons(
              blockId: blockId,
              label: 'Image',
              index: index,
              total: total,
              enabled: enabled,
              onMoveUp: onMoveUp,
              onMoveDown: onMoveDown,
              onRemove: onRemove,
            ),
          ],
        ),
      ),
    );
  }
}

class _BlockOrderButtons extends StatelessWidget {
  const _BlockOrderButtons({
    required this.blockId,
    required this.label,
    required this.index,
    required this.total,
    required this.enabled,
    required this.onMoveUp,
    required this.onMoveDown,
    required this.onRemove,
  });

  final String blockId;
  final String label;
  final int index;
  final int total;
  final bool enabled;
  final VoidCallback onMoveUp;
  final VoidCallback onMoveDown;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        IconButton(
          key: ValueKey<String>('d-editor-move-up-$blockId'),
          tooltip: 'Move $label up',
          visualDensity: VisualDensity.compact,
          icon: const Icon(Icons.arrow_upward, size: 16),
          onPressed: enabled && index > 0 ? onMoveUp : null,
        ),
        IconButton(
          key: ValueKey<String>('d-editor-move-down-$blockId'),
          tooltip: 'Move $label down',
          visualDensity: VisualDensity.compact,
          icon: const Icon(Icons.arrow_downward, size: 16),
          onPressed: enabled && index < total - 1 ? onMoveDown : null,
        ),
        IconButton(
          key: ValueKey<String>('d-editor-remove-$blockId'),
          tooltip: 'Remove $label',
          visualDensity: VisualDensity.compact,
          icon: Icon(
            Icons.delete_outline,
            size: 16,
            color: enabled ? theme.colorScheme.error : null,
          ),
          onPressed: enabled ? onRemove : null,
        ),
      ],
    );
  }
}
