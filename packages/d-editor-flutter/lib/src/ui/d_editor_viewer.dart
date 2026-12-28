import 'package:flutter/widgets.dart';

import '../core/document.dart';
import '../core/marks.dart';
import 'd_editor_image_config.dart';
import 'rich_text_editing_controller.dart';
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
      HeadingBlock() => _ReadOnlyTextBlock(
        key: ValueKey<String>('d-editor-viewer-block-${block.id}'),
        text: block.text,
        isHeader: true,
        style: metaForTextVariant(getTextBlockVariant(block)).textStyle
            .copyWith(color: defaultColor),
      ),
      TextBlock() => _ReadOnlyTextBlock(
        key: ValueKey<String>('d-editor-viewer-block-${block.id}'),
        text: block.text,
        marks: block.marks,
        isHeader: false,
        style: metaForTextVariant(TextBlockVariant.text).textStyle
            .copyWith(color: defaultColor),
      ),
      ImageBlock() => _ReadOnlyImageBlock(
        key: ValueKey<String>('d-editor-viewer-block-${block.id}'),
        block: block,
        defaultColor: defaultColor,
      ),
    };
  }
}

class _ReadOnlyTextBlock extends StatelessWidget {
  const _ReadOnlyTextBlock({
    required this.text,
    this.marks = const <TextMark>[],
    required this.isHeader,
    required this.style,
    super.key,
  });

  final String text;
  final List<TextMark> marks;
  final bool isHeader;
  final TextStyle style;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      header: isHeader,
      child: marks.isEmpty
          ? Text(text, style: style)
          : Text.rich(buildFormattedTextSpan(text, marks, baseStyle: style)),
    );
  }
}

class _ReadOnlyImageBlock extends StatelessWidget {
  const _ReadOnlyImageBlock({
    required this.block,
    required this.defaultColor,
    super.key,
  });

  final ImageBlock block;
  final Color? defaultColor;

  @override
  Widget build(BuildContext context) {
    final safeSrc = isSafeImageSrc(block.src) ? block.src : null;
    final caption = block.caption;
    final subtleColor =
        defaultColor?.withValues(alpha: 0.65) ?? const Color(0xFF64748B);

    final imageWidget = Semantics(
      image: true,
      label: block.alt.isEmpty ? null : block.alt,
      child: safeSrc != null
          ? ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: buildSafeEditorImage(
                src: safeSrc,
                alt: block.alt,
                imageKey: ValueKey<String>('d-editor-viewer-image-${block.id}'),
                fallbackBuilder: (_) => _buildEmptyFallback(),
              ),
            )
          : _buildEmptyFallback(),
    );

    if (caption == null || caption.isEmpty) {
      return imageWidget;
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        imageWidget,
        const SizedBox(height: 6),
        if (block.captionMarks.isEmpty)
          Text(
            caption,
            key: ValueKey<String>('d-editor-viewer-image-caption-${block.id}'),
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 14, height: 1.45, color: subtleColor),
          )
        else
          Text.rich(
            buildFormattedTextSpan(
              caption,
              block.captionMarks,
              baseStyle: TextStyle(
                fontSize: 14,
                height: 1.45,
                color: subtleColor,
              ),
            ),
            key: ValueKey<String>('d-editor-viewer-image-caption-${block.id}'),
            textAlign: TextAlign.center,
          ),
      ],
    );
  }

  Widget _buildEmptyFallback() {
    final subtleColor =
        defaultColor?.withValues(alpha: 0.65) ?? const Color(0xFF64748B);
    return Container(
      key: ValueKey<String>('d-editor-viewer-image-empty-${block.id}'),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: const Color(0xFFCBD5E1)),
        color: const Color(0xFFF8FAFC),
      ),
      child: Text(
        block.alt.isNotEmpty ? block.alt : 'No image available.',
        textAlign: TextAlign.center,
        style: TextStyle(fontSize: 14, color: subtleColor),
      ),
    );
  }
}
