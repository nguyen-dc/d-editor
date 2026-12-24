import 'package:material_ui/material_ui.dart';

import '../core/document.dart';
import 'text_block_meta.dart';

/// Interactive Flutter stack editor for `d-editor`.
///
/// Each component renders content only; all block controls live in a floating
/// menu bar anchored to the top-left of the component when it is focused.
class DEditorView extends StatefulWidget {
  const DEditorView({required this.document, this.onChanged, super.key});

  final DocumentEnvelopeV1 document;
  final ValueChanged<DocumentEnvelopeV1>? onChanged;

  @override
  State<DEditorView> createState() => _DEditorViewState();
}

class _DEditorViewState extends State<DEditorView> {
  final Map<String, TextEditingController> _controllers =
      <String, TextEditingController>{};
  final Map<String, FocusNode> _focusNodes = <String, FocusNode>{};
  final Map<String, VoidCallback> _focusListeners = <String, VoidCallback>{};

  int? _openSlotIndex;
  String? _focusedBlockId;

  @override
  void initState() {
    super.initState();
    _syncBlockResources(widget.document);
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
    super.dispose();
  }

  void _syncBlockResources(DocumentEnvelopeV1 doc) {
    final activeIds = <String>{};
    for (final block in doc.blocks) {
      if (block is TextLikeBlock) {
        activeIds.add(block.id);

        final existingController = _controllers[block.id];
        if (existingController == null) {
          _controllers[block.id] = TextEditingController(text: block.text);
        } else if (existingController.text != block.text) {
          existingController.value = existingController.value.copyWith(
            text: block.text,
            selection: TextSelection.collapsed(offset: block.text.length),
            composing: TextRange.empty,
          );
        }

        if (!_focusNodes.containsKey(block.id)) {
          final node = FocusNode(debugLabel: 'd-editor-block-${block.id}');
          void listener() {
            if (!mounted) {
              return;
            }
            if (node.hasFocus && _focusedBlockId != block.id) {
              setState(() {
                _focusedBlockId = block.id;
                _openSlotIndex = null;
              });
            }
          }

          node.addListener(listener);
          _focusNodes[block.id] = node;
          _focusListeners[block.id] = listener;
        }
      }
    }

    final staleIds = _controllers.keys
        .where((id) => !activeIds.contains(id))
        .toList();
    for (final id in staleIds) {
      _controllers.remove(id)?.dispose();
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

  void _handleInsert(int index, TextBlockVariant variant) {
    final callback = widget.onChanged;
    if (callback == null) {
      return;
    }
    final nextId = generateNextBlockId(widget.document);
    final nextBlock = createBlockFromVariant(nextId, variant);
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

  void _handleDismissFocus(String blockId) {
    if (_focusedBlockId != blockId) {
      return;
    }
    _focusNodes[blockId]?.unfocus();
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

    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: 'd-editor:${doc.id}',
      child: Padding(
        padding: const EdgeInsets.only(top: 40),
        child: Column(
          key: ValueKey<String>('d-editor-${doc.id}'),
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            if (doc.blocks.isEmpty)
              Container(
                key: const ValueKey<String>('d-editor-empty'),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: theme.colorScheme.outlineVariant),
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
              )
            else ...<Widget>[
              _InsertSlot(
                index: 0,
                positionLabel: 'at top',
                isOpen: _openSlotIndex == 0,
                enabled: enabled,
                onToggle: _toggleSlot,
                onSelect: _handleInsert,
              ),
              for (var i = 0; i < doc.blocks.length; i++) ...<Widget>[
                const SizedBox(height: 6),
                _EditableBlockItem(
                  key: ValueKey<String>('d-editor-block-${doc.blocks[i].id}'),
                  block: doc.blocks[i] as TextLikeBlock,
                  controller: _controllers[doc.blocks[i].id]!,
                  focusNode: _focusNodes[doc.blocks[i].id]!,
                  index: i,
                  total: doc.blocks.length,
                  isFocused: _focusedBlockId == doc.blocks[i].id,
                  enabled: enabled,
                  onDismissFocus: () => _handleDismissFocus(doc.blocks[i].id),
                  onTextChanged: _handleTextChanged,
                  onVariantChanged: _handleVariantChanged,
                  onMoveUp: () => _handleMove(i, i - 1),
                  onMoveDown: () => _handleMove(i, i + 1),
                  onRemove: () => _handleRemove(doc.blocks[i].id),
                ),
                const SizedBox(height: 6),
                _InsertSlot(
                  index: i + 1,
                  positionLabel: i + 1 == doc.blocks.length
                      ? 'at bottom'
                      : 'between',
                  isOpen: _openSlotIndex == i + 1,
                  enabled: enabled,
                  onToggle: _toggleSlot,
                  onSelect: _handleInsert,
                ),
              ],
            ],
          ],
        ),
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
  final void Function(int index, TextBlockVariant variant) onSelect;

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
          Container(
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
              children: TextBlockVariant.values
                  .map(
                    (variant) => FilledButton.tonal(
                      key: ValueKey<String>(
                        'd-editor-picker-$index-${variant.name}',
                      ),
                      onPressed: () => onSelect(index, variant),
                      child: Text(metaForTextVariant(variant).label),
                    ),
                  )
                  .toList(growable: false),
            ),
          ),
        ],
      ],
    );
  }
}

class _EditableBlockItem extends StatefulWidget {
  const _EditableBlockItem({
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
  State<_EditableBlockItem> createState() => _EditableBlockItemState();
}

class _EditableBlockItemState extends State<_EditableBlockItem> {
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
  void didUpdateWidget(covariant _EditableBlockItem oldWidget) {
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
            offset: const Offset(0, -6),
            child: TapRegion(
              groupId: _tapGroupId,
              child: _FloatingBlockMenuBar(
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
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(8),
              color: widget.isFocused
                  ? theme.colorScheme.surfaceContainerLowest
                  : Colors.transparent,
              border: Border.all(
                color: widget.isFocused
                    ? theme.colorScheme.outline
                    : Colors.transparent,
              ),
            ),
            child: TextField(
              key: ValueKey<String>('d-editor-input-${widget.block.id}'),
              controller: widget.controller,
              focusNode: widget.focusNode,
              enabled: widget.enabled,
              minLines: widget.block is TextBlock ? 2 : 1,
              maxLines: null,
              style: meta.textStyle,
              decoration: InputDecoration(
                hintText: meta.placeholder,
                border: InputBorder.none,
                isDense: true,
                contentPadding: const EdgeInsets.all(4),
              ),
              onChanged: (nextText) =>
                  widget.onTextChanged(widget.block.id, nextText),
            ),
          ),
        ),
      ),
    );
  }
}

class _FloatingBlockMenuBar extends StatelessWidget {
  const _FloatingBlockMenuBar({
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
        ),
      ),
    );
  }
}
