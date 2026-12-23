import 'package:flutter/widgets.dart';

import '../core/document.dart';
import 'text_block_meta.dart';

/// Separate read-only Flutter widget that renders a completed `d-editor`
/// document without any editing controls.
class DEditorViewer extends StatelessWidget {
  const DEditorViewer({required this.document, this.emptyMessage, super.key});

  final DocumentEnvelopeV1 document;
  final String? emptyMessage;

  @override
  Widget build(BuildContext context) {
    final defaultColor = DefaultTextStyle.of(context).style.color;

    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: 'd-editor-viewer:${document.id}',
      child: Column(
        key: ValueKey<String>('d-editor-viewer-${document.id}'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          if (document.blocks.isEmpty)
            if (emptyMessage != null)
              Text(
                emptyMessage!,
                key: const ValueKey<String>('d-editor-viewer-empty'),
                style: TextStyle(
                  fontSize: 14,
                  color: defaultColor?.withValues(alpha: 0.65),
                ),
              )
            else
              const SizedBox.shrink()
          else
            for (var i = 0; i < document.blocks.length; i++) ...<Widget>[
              if (i > 0) const SizedBox(height: 14),
              _buildReadOnlyBlock(document.blocks[i], defaultColor),
            ],
        ],
      ),
    );
  }

  Widget _buildReadOnlyBlock(EditorBlock block, Color? defaultColor) {
    return switch (block) {
      TitleBlock() => _ReadOnlyTextBlock(
          key: ValueKey<String>('d-editor-viewer-block-${block.id}'),
          text: block.text,
          isHeader: true,
          style: metaForTextVariant(
            TextBlockVariant.title,
          ).textStyle.copyWith(color: defaultColor),
        ),
      HeadingBlock() => _ReadOnlyTextBlock(
          key: ValueKey<String>('d-editor-viewer-block-${block.id}'),
          text: block.text,
          isHeader: true,
          style: metaForTextVariant(
            getTextBlockVariant(block),
          ).textStyle.copyWith(color: defaultColor),
        ),
      TextBlock() => _ReadOnlyTextBlock(
          key: ValueKey<String>('d-editor-viewer-block-${block.id}'),
          text: block.text,
          isHeader: false,
          style: metaForTextVariant(
            TextBlockVariant.text,
          ).textStyle.copyWith(color: defaultColor),
        ),
    };
  }
}

class _ReadOnlyTextBlock extends StatelessWidget {
  const _ReadOnlyTextBlock({
    required this.text,
    required this.isHeader,
    required this.style,
    super.key,
  });

  final String text;
  final bool isHeader;
  final TextStyle style;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      header: isHeader,
      child: Text(text, style: style),
    );
  }
}
