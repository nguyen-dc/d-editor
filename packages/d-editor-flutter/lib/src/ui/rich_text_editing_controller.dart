import 'package:flutter/widgets.dart';

import '../core/marks.dart';

/// Builds a [TextStyle] by applying canonical inline [styles] on top of
/// [baseStyle], combining `underline` and `lineThrough` decorations when both
/// are active simultaneously.
TextStyle applyInlineTextStyles(
  TextStyle? baseStyle,
  List<InlineTextStyle> styles, {
  bool composing = false,
}) {
  if (styles.isEmpty && !composing) {
    return baseStyle ?? const TextStyle();
  }

  final hasBold = styles.contains(InlineTextStyle.bold);
  final hasItalic = styles.contains(InlineTextStyle.italic);
  final hasUnderline = styles.contains(InlineTextStyle.underline) || composing;
  final hasStrike = styles.contains(InlineTextStyle.strikethrough);

  final decorations = <TextDecoration>[
    if (hasUnderline) TextDecoration.underline,
    if (hasStrike) TextDecoration.lineThrough,
  ];
  final TextDecoration? decoration = decorations.isEmpty
      ? null
      : decorations.length == 1
      ? decorations.first
      : TextDecoration.combine(decorations);

  return (baseStyle ?? const TextStyle()).copyWith(
    fontWeight: hasBold ? FontWeight.bold : null,
    fontStyle: hasItalic ? FontStyle.italic : null,
    decoration: decoration,
  );
}

/// Builds a rich [TextSpan] tree from canonical `(text, marks)` for both the
/// read-only [DEditorViewer] and the interactive [DRichTextEditingController].
TextSpan buildFormattedTextSpan(
  String text,
  List<TextMark> marks, {
  TextStyle? baseStyle,
  TextRange? composingRange,
}) {
  final hasValidComposing =
      composingRange != null &&
      composingRange.isValid &&
      !composingRange.isCollapsed &&
      composingRange.start >= 0 &&
      composingRange.end <= text.length;

  if (marks.isEmpty && !hasValidComposing) {
    return TextSpan(style: baseStyle, text: text);
  }

  final segments = splitTextWithMarks(text, marks);
  final children = <InlineSpan>[];

  for (final segment in segments) {
    if (!hasValidComposing ||
        segment.end <= composingRange.start ||
        segment.start >= composingRange.end) {
      children.add(
        TextSpan(
          text: segment.text,
          style: segment.styles.isEmpty
              ? null
              : applyInlineTextStyles(baseStyle, segment.styles),
        ),
      );
      continue;
    }

    final compStart = segment.start > composingRange.start
        ? segment.start
        : composingRange.start;
    final compEnd = segment.end < composingRange.end
        ? segment.end
        : composingRange.end;

    if (segment.start < compStart) {
      children.add(
        TextSpan(
          text: text.substring(segment.start, compStart),
          style: segment.styles.isEmpty
              ? null
              : applyInlineTextStyles(baseStyle, segment.styles),
        ),
      );
    }

    children.add(
      TextSpan(
        text: text.substring(compStart, compEnd),
        style: applyInlineTextStyles(
          baseStyle,
          segment.styles,
          composing: true,
        ),
      ),
    );

    if (compEnd < segment.end) {
      children.add(
        TextSpan(
          text: text.substring(compEnd, segment.end),
          style: segment.styles.isEmpty
              ? null
              : applyInlineTextStyles(baseStyle, segment.styles),
        ),
      );
    }
  }

  return TextSpan(style: baseStyle, children: children);
}

/// [TextEditingController] subclass that renders canonical inline [TextMark]s
/// live inside Flutter's native [TextField] without sacrificing IME, selection,
/// or accessibility support.
class DRichTextEditingController extends TextEditingController {
  DRichTextEditingController({
    super.text,
    List<TextMark> marks = const <TextMark>[],
  }) : _marks = List<TextMark>.unmodifiable(marks);

  List<TextMark> _marks;

  List<TextMark> get marks => _marks;

  /// Updates the inline marks displayed by this controller, notifying listeners
  /// only when the marks structurally change.
  void setMarks(List<TextMark> nextMarks) {
    if (areTextMarksEqual(_marks, nextMarks)) {
      return;
    }
    _marks = List<TextMark>.unmodifiable(nextMarks);
    notifyListeners();
  }

  @override
  TextSpan buildTextSpan({
    required BuildContext context,
    TextStyle? style,
    required bool withComposing,
  }) {
    final composing = withComposing && value.isComposingRangeValid
        ? value.composing
        : null;
    return buildFormattedTextSpan(
      value.text,
      _marks,
      baseStyle: style,
      composingRange: composing,
    );
  }
}
