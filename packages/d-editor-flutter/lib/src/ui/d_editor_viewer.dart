import 'package:flutter/widgets.dart';

import '../core/document.dart';
import '../core/marks.dart';
import 'block_spacing.dart';
import 'd_editor_image_config.dart';
import 'editor_padding.dart';
import 'rich_text_editing_controller.dart';
import 'text_block_meta.dart';

/// Separate read-only Flutter widget that renders a completed `d-editor`
/// document without any editing controls.
class DEditorViewer extends StatelessWidget {
  const DEditorViewer({
    required this.document,
    this.emptyMessage,
    this.padding = DEditorPadding.defaults,
    this.borderRadius,
    super.key,
  });

  final DocumentEnvelopeV1 document;
  final String? emptyMessage;

  /// Outer padding configuration for the read-only viewer.
  ///
  /// Defaults to [DEditorPadding.defaults], matching [DEditorView] across
  /// container widths (`16×32` compact → `24×40` medium at `640px` → `32×64`
  /// wide at `960px` → `40×112` extra-wide at `1300px`). Pass
  /// [DEditorPadding.zero] to disable built-in padding.
  final DEditorPadding padding;

  /// Optional corner radius matching a rounded viewer container. When set and
  /// a populated full-bleed [FeatureBlock] sits flush at index `0`, its top-left
  /// and top-right corners automatically match [borderRadius] while keeping
  /// bottom corners square.
  final BorderRadius? borderRadius;

  @override
  Widget build(BuildContext context) {
    final defaultColor = DefaultTextStyle.of(context).style.color;

    Widget buildWithPadding(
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

      final hasFlushTopFeature =
          document.blocks.isNotEmpty &&
          document.blocks.first is FeatureBlock &&
          getEffectiveImageWidth(document.blocks.first as FeatureBlock) ==
              ImageBlockWidth.full &&
          isSafeImageSrc((document.blocks.first as FeatureBlock).src);

      return Padding(
        key: const ValueKey<String>('d-editor-viewer-padding'),
        padding: EdgeInsets.only(
          top: hasFlushTopFeature ? 0.0 : resolvedInsets.top,
          bottom: resolvedInsets.bottom,
        ),
        child: Column(
          key: ValueKey<String>('d-editor-viewer-${document.id}'),
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            if (document.blocks.isEmpty)
              if (emptyMessage != null)
                Padding(
                  padding: horizontalPadding,
                  child: Text(
                    emptyMessage!,
                    key: const ValueKey<String>('d-editor-viewer-empty'),
                    style: TextStyle(
                      fontSize: 14,
                      color: defaultColor?.withValues(alpha: 0.65),
                    ),
                  ),
                )
              else
                const SizedBox.shrink()
            else
              for (var i = 0; i < document.blocks.length; i++)
                _buildReadOnlyBlock(
                  document.blocks[i],
                  defaultColor,
                  horizontalPadding,
                  isFirstBlock: i == 0,
                  isFlushTopFeature: i == 0 && hasFlushTopFeature,
                ),
          ],
        ),
      );
    }

    final Widget paddedContent = padding.isResponsive
        ? LayoutBuilder(
            builder: (BuildContext context, BoxConstraints constraints) {
              final availableWidth = constraints.maxWidth.isFinite
                  ? constraints.maxWidth
                  : (MediaQuery.maybeSizeOf(context)?.width ?? 0.0);
              return buildWithPadding(
                context,
                padding.resolveForWidth(availableWidth),
              );
            },
          )
        : buildWithPadding(context, padding.compact);

    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: 'd-editor-viewer:${document.id}',
      child: paddedContent,
    );
  }

  Widget _buildReadOnlyBlock(
    EditorBlock block,
    Color? defaultColor,
    EdgeInsets horizontalPadding, {
    bool isFirstBlock = false,
    bool isFlushTopFeature = false,
  }) {
    if (block is FeatureBlock &&
        !isSafeImageSrc(block.src) &&
        (block.caption == null || block.caption!.isEmpty) &&
        block.alt.isEmpty) {
      return const SizedBox.shrink();
    }
    final isFullWidthImage =
        block is ImageLikeBlock &&
        getEffectiveImageWidth(block) == ImageBlockWidth.full &&
        isSafeImageSrc(block.src);
    final Widget content = switch (block) {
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
      ImageLikeBlock() => _ReadOnlyImageBlock(
        key: ValueKey<String>('d-editor-viewer-block-${block.id}'),
        block: block,
        defaultColor: defaultColor,
        captionHorizontalPadding: isFullWidthImage
            ? horizontalPadding
            : EdgeInsets.zero,
        fullWidthBorderRadius: isFlushTopFeature && borderRadius != null
            ? BorderRadius.only(
                topLeft: borderRadius!.topLeft,
                topRight: borderRadius!.topRight,
              )
            : null,
      ),
    };
    final verticalPadding = isFirstBlock
        ? EdgeInsets.only(bottom: blockVerticalPadding(block).bottom)
        : blockVerticalPadding(block);
    return Padding(
      key: ValueKey<String>('d-editor-viewer-row-${block.id}'),
      padding: verticalPadding,
      child: Padding(
        padding: isFullWidthImage ? EdgeInsets.zero : horizontalPadding,
        child: content,
      ),
    );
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
    required this.captionHorizontalPadding,
    this.fullWidthBorderRadius,
    super.key,
  });

  final ImageLikeBlock block;
  final Color? defaultColor;
  final EdgeInsets captionHorizontalPadding;
  final BorderRadius? fullWidthBorderRadius;

  @override
  Widget build(BuildContext context) {
    final safeSrc = isSafeImageSrc(block.src) ? block.src : null;
    final isFullWidth =
        safeSrc != null &&
        getEffectiveImageWidth(block) == ImageBlockWidth.full;
    final caption = block.caption;
    final subtleColor =
        defaultColor?.withValues(alpha: 0.65) ?? const Color(0xFF64748B);

    final Widget? framedImage = safeSrc != null
        ? ClipRRect(
            key: ValueKey<String>('d-editor-viewer-image-frame-${block.id}'),
            borderRadius: isFullWidth
                ? (fullWidthBorderRadius ?? BorderRadius.zero)
                : BorderRadius.circular(8),
            child: buildSafeEditorImage(
              src: safeSrc,
              alt: block.alt,
              width: isFullWidth ? double.infinity : null,
              fit: isFullWidth ? BoxFit.fitWidth : BoxFit.contain,
              imageKey: ValueKey<String>('d-editor-viewer-image-${block.id}'),
              fallbackBuilder: (_) => _buildEmptyFallback(),
            ),
          )
        : null;

    final imageWidget = Semantics(
      image: true,
      label: block.alt.isEmpty ? null : block.alt,
      child: framedImage != null
          ? (isFullWidth
                ? framedImage
                : Align(alignment: Alignment.centerLeft, child: framedImage))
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
        Padding(
          padding: captionHorizontalPadding,
          child: block.captionMarks.isEmpty
              ? Text(
                  caption,
                  key: ValueKey<String>(
                    'd-editor-viewer-image-caption-${block.id}',
                  ),
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 14,
                    height: 1.45,
                    color: subtleColor,
                  ),
                )
              : Text.rich(
                  buildFormattedTextSpan(
                    caption,
                    block.captionMarks,
                    baseStyle: TextStyle(
                      fontSize: 14,
                      height: 1.45,
                      color: subtleColor,
                    ),
                  ),
                  key: ValueKey<String>(
                    'd-editor-viewer-image-caption-${block.id}',
                  ),
                  textAlign: TextAlign.center,
                ),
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
