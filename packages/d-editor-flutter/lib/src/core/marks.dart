import 'document.dart';

/// Supported inline formatting styles for `Plain text` (`type: "text"`) blocks.
enum InlineTextStyle { bold, italic, underline, strikethrough }

const Set<String> _markAllowedKeys = <String>{'start', 'end', 'styles'};

const Map<String, InlineTextStyle> _wireNameToStyle = <String, InlineTextStyle>{
  'bold': InlineTextStyle.bold,
  'italic': InlineTextStyle.italic,
  'underline': InlineTextStyle.underline,
  'strikethrough': InlineTextStyle.strikethrough,
};

/// Formatted UTF-16 code-unit range `[start, end)` within a [TextBlock].
final class TextMark {
  TextMark({
    required this.start,
    required this.end,
    required List<InlineTextStyle> styles,
  }) : styles = sortInlineTextStyles(styles) {
    if (start < 0) {
      throw const DocumentValidationException(
        '"mark.start" must be an integer >= 0.',
      );
    }
    if (end < 1 || end <= start) {
      throw DocumentValidationException(
        '"mark.end" ($end) must be greater than "start" ($start).',
      );
    }
    if (this.styles.isEmpty) {
      throw const DocumentValidationException(
        '"mark.styles" must be a non-empty list.',
      );
    }
  }

  final int start;
  final int end;
  final List<InlineTextStyle> styles;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'start': start,
      'end': end,
      'styles': styles.map((style) => style.name).toList(growable: false),
    };
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is TextMark &&
        other.start == start &&
        other.end == end &&
        areInlineStyleListsEqual(other.styles, styles);
  }

  @override
  int get hashCode => Object.hash(start, end, Object.hashAll(styles));

  @override
  String toString() => 'TextMark(start: $start, end: $end, styles: $styles)';
}

/// Contiguous slice of a [TextBlock]'s text with its active inline styles.
final class TextSegment {
  TextSegment({
    required this.text,
    required this.start,
    required this.end,
    required List<InlineTextStyle> styles,
  }) : styles = sortInlineTextStyles(styles);

  final String text;
  final int start;
  final int end;
  final List<InlineTextStyle> styles;

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is TextSegment &&
        other.text == text &&
        other.start == start &&
        other.end == end &&
        areInlineStyleListsEqual(other.styles, styles);
  }

  @override
  int get hashCode => Object.hash(text, start, end, Object.hashAll(styles));

  @override
  String toString() =>
      'TextSegment(text: $text, start: $start, end: $end, styles: $styles)';
}

/// Input pair for [concatTextRuns].
final class TextRunInput {
  const TextRunInput({required this.text, this.marks = const <TextMark>[]});

  final String text;
  final List<TextMark> marks;
}

/// Result returned by [applyTextEditWithMarks] and [concatTextRuns].
final class ApplyTextEditResult {
  ApplyTextEditResult({required this.text, required List<TextMark> marks})
    : marks = List<TextMark>.unmodifiable(marks);

  final String text;
  final List<TextMark> marks;

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is ApplyTextEditResult &&
        other.text == text &&
        areTextMarksEqual(other.marks, marks);
  }

  @override
  int get hashCode => Object.hash(text, Object.hashAll(marks));
}

int _clampOffset(int value, int min, int max) {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

/// Deduplicates and sorts [styles] into canonical wire order:
/// `bold`, `italic`, `underline`, `strikethrough`.
List<InlineTextStyle> sortInlineTextStyles(Iterable<InlineTextStyle> styles) {
  final present = styles.toSet();
  if (present.isEmpty) {
    return const <InlineTextStyle>[];
  }
  final ordered = <InlineTextStyle>[
    for (final canonical in InlineTextStyle.values)
      if (present.contains(canonical)) canonical,
  ];
  return List<InlineTextStyle>.unmodifiable(ordered);
}

/// Returns `true` when [a] and [b] contain identical styles in the same order.
bool areInlineStyleListsEqual(
  List<InlineTextStyle> a,
  List<InlineTextStyle> b,
) {
  if (identical(a, b)) {
    return true;
  }
  if (a.length != b.length) {
    return false;
  }
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) {
      return false;
    }
  }
  return true;
}

/// Returns `true` when [a] and [b] contain structurally identical marks.
bool areTextMarksEqual(List<TextMark> a, List<TextMark> b) {
  if (identical(a, b)) {
    return true;
  }
  if (a.length != b.length) {
    return false;
  }
  for (var i = 0; i < a.length; i++) {
    if (a[i] != b[i]) {
      return false;
    }
  }
  return true;
}

/// Normalizes [marks] against [textLength] into sorted, non-overlapping,
/// adjacent-coalesced canonical [TextMark] ranges.
List<TextMark> normalizeTextMarks(int textLength, Iterable<TextMark> marks) {
  if (textLength <= 0) {
    return const <TextMark>[];
  }

  final clipped = <({int start, int end, List<InlineTextStyle> styles})>[];
  final boundarySet = <int>{};

  for (final mark in marks) {
    final start = _clampOffset(mark.start, 0, textLength);
    final end = _clampOffset(mark.end, 0, textLength);
    if (end <= start) {
      continue;
    }
    final orderedStyles = sortInlineTextStyles(mark.styles);
    if (orderedStyles.isEmpty) {
      continue;
    }
    clipped.add((start: start, end: end, styles: orderedStyles));
    boundarySet.add(start);
    boundarySet.add(end);
  }

  if (clipped.isEmpty) {
    return const <TextMark>[];
  }

  final boundaries = boundarySet.toList()..sort();
  final result = <TextMark>[];

  for (var i = 0; i < boundaries.length - 1; i++) {
    final segStart = boundaries[i];
    final segEnd = boundaries[i + 1];
    if (segEnd <= segStart) {
      continue;
    }

    final activeSet = <InlineTextStyle>{};
    for (final item in clipped) {
      if (item.start <= segStart && item.end >= segEnd) {
        activeSet.addAll(item.styles);
      }
    }

    if (activeSet.isEmpty) {
      continue;
    }

    final orderedStyles = sortInlineTextStyles(activeSet);
    if (result.isNotEmpty &&
        result.last.end == segStart &&
        areInlineStyleListsEqual(result.last.styles, orderedStyles)) {
      result[result.length - 1] = TextMark(
        start: result.last.start,
        end: segEnd,
        styles: result.last.styles,
      );
    } else {
      result.add(TextMark(start: segStart, end: segEnd, styles: orderedStyles));
    }
  }

  return List<TextMark>.unmodifiable(result);
}

/// Strictly validates a raw JSON `marks` array against `document.v1.schema.json`
/// and [textLength], returning canonical normalized marks.
List<TextMark> validateAndNormalizeTextMarks(
  Object? rawMarks,
  int textLength,
  String context,
) {
  if (rawMarks is! List<Object?>) {
    throw DocumentValidationException('"$context" must be an array.');
  }

  final parsed = <TextMark>[];
  for (var i = 0; i < rawMarks.length; i++) {
    final entry = rawMarks[i];
    final markContext = '$context[$i]';
    if (entry is! Map<String, Object?>) {
      throw DocumentValidationException('"$markContext" must be an object.');
    }
    for (final key in entry.keys) {
      if (!_markAllowedKeys.contains(key)) {
        throw DocumentValidationException(
          'Unexpected property "$key" in $markContext.',
        );
      }
    }

    final start = entry['start'];
    if (start is! int || start < 0) {
      throw DocumentValidationException(
        '"$markContext.start" must be an integer >= 0.',
      );
    }

    final end = entry['end'];
    if (end is! int || end < 1) {
      throw DocumentValidationException(
        '"$markContext.end" must be an integer >= 1.',
      );
    }

    if (end <= start) {
      throw DocumentValidationException(
        '"$markContext.end" ($end) must be greater than "start" ($start).',
      );
    }

    if (end > textLength) {
      throw DocumentValidationException(
        '"$markContext.end" ($end) exceeds text length ($textLength).',
      );
    }

    final rawStyles = entry['styles'];
    if (rawStyles is! List<Object?> || rawStyles.isEmpty) {
      throw DocumentValidationException(
        '"$markContext.styles" must be a non-empty array.',
      );
    }

    final seen = <InlineTextStyle>{};
    final styles = <InlineTextStyle>[];
    for (var j = 0; j < rawStyles.length; j++) {
      final rawStyle = rawStyles[j];
      final style = rawStyle is String ? _wireNameToStyle[rawStyle] : null;
      if (style == null) {
        throw DocumentValidationException(
          '"$markContext.styles[$j]" must be one of bold, italic, underline, strikethrough.',
        );
      }
      if (!seen.add(style)) {
        throw DocumentValidationException(
          'Duplicate style "${style.name}" in $markContext.styles.',
        );
      }
      styles.add(style);
    }

    parsed.add(TextMark(start: start, end: end, styles: styles));
  }

  return normalizeTextMarks(textLength, parsed);
}

/// Validates programmatic [marks] against [textLength] and normalizes them.
List<TextMark> validateProgrammaticTextMarks(
  List<TextMark> marks,
  int textLength,
  String context,
) {
  for (var i = 0; i < marks.length; i++) {
    final mark = marks[i];
    if (mark.end > textLength) {
      throw DocumentValidationException(
        '"$context[$i].end" (${mark.end}) exceeds text length ($textLength).',
      );
    }
  }
  return normalizeTextMarks(textLength, marks);
}

/// Splits [text] into contiguous styled/unstyled [TextSegment] slices covering
/// `[0, text.length)`.
List<TextSegment> splitTextWithMarks(
  String text, [
  List<TextMark> marks = const <TextMark>[],
]) {
  if (text.isEmpty) {
    return const <TextSegment>[];
  }

  final normalized = normalizeTextMarks(text.length, marks);
  if (normalized.isEmpty) {
    return List<TextSegment>.unmodifiable(<TextSegment>[
      TextSegment(
        text: text,
        start: 0,
        end: text.length,
        styles: const <InlineTextStyle>[],
      ),
    ]);
  }

  final segments = <TextSegment>[];
  var cursor = 0;

  for (final mark in normalized) {
    if (mark.start > cursor) {
      segments.add(
        TextSegment(
          text: text.substring(cursor, mark.start),
          start: cursor,
          end: mark.start,
          styles: const <InlineTextStyle>[],
        ),
      );
    }
    segments.add(
      TextSegment(
        text: text.substring(mark.start, mark.end),
        start: mark.start,
        end: mark.end,
        styles: mark.styles,
      ),
    );
    cursor = mark.end;
  }

  if (cursor < text.length) {
    segments.add(
      TextSegment(
        text: text.substring(cursor),
        start: cursor,
        end: text.length,
        styles: const <InlineTextStyle>[],
      ),
    );
  }

  return List<TextSegment>.unmodifiable(segments);
}

List<InlineTextStyle> _getStylesAtCharIndex(
  List<TextMark> normalizedMarks,
  int charIndex,
) {
  for (final mark in normalizedMarks) {
    if (mark.start <= charIndex && charIndex < mark.end) {
      return mark.styles;
    }
    if (mark.start > charIndex) {
      break;
    }
  }
  return const <InlineTextStyle>[];
}

bool _isStyleCoveringRange(
  List<TextMark> normalizedMarks,
  InlineTextStyle style,
  int start,
  int end,
) {
  var cursor = start;
  for (final mark in normalizedMarks) {
    if (mark.end <= cursor) {
      continue;
    }
    if (mark.start > cursor) {
      return false;
    }
    if (!mark.styles.contains(style)) {
      return false;
    }
    cursor = mark.end;
    if (cursor >= end) {
      return true;
    }
  }
  return cursor >= end;
}

/// Returns the active [InlineTextStyle]s at `[selectionStart, selectionEnd)`.
///
/// For a non-collapsed range, a style is active iff every character in the
/// range carries it. For a collapsed caret at `pos`, inherits styles from
/// `pos - 1` when `pos > 0`.
List<InlineTextStyle> getActiveTextStylesAtSelection(
  String text,
  List<TextMark> marks,
  int selectionStart,
  int selectionEnd,
) {
  final normalized = normalizeTextMarks(text.length, marks);
  if (normalized.isEmpty) {
    return const <InlineTextStyle>[];
  }

  final rawStart = selectionStart < selectionEnd
      ? selectionStart
      : selectionEnd;
  final rawEnd = selectionStart < selectionEnd ? selectionEnd : selectionStart;
  final start = _clampOffset(rawStart, 0, text.length);
  final end = _clampOffset(rawEnd, 0, text.length);

  if (start == end) {
    if (start == 0) {
      return const <InlineTextStyle>[];
    }
    return _getStylesAtCharIndex(normalized, start - 1);
  }

  final active = <InlineTextStyle>[
    for (final style in InlineTextStyle.values)
      if (_isStyleCoveringRange(normalized, style, start, end)) style,
  ];
  return List<InlineTextStyle>.unmodifiable(active);
}

/// Adds or removes [style] across `[selectionStart, selectionEnd)`.
List<TextMark> setStyleInRange(
  int textLength,
  List<TextMark> marks,
  InlineTextStyle style, {
  required bool enabled,
  required int selectionStart,
  required int selectionEnd,
}) {
  final normalized = normalizeTextMarks(textLength, marks);
  final rawStart = selectionStart < selectionEnd
      ? selectionStart
      : selectionEnd;
  final rawEnd = selectionStart < selectionEnd ? selectionEnd : selectionStart;
  final start = _clampOffset(rawStart, 0, textLength);
  final end = _clampOffset(rawEnd, 0, textLength);

  if (end <= start) {
    return normalized;
  }

  if (enabled) {
    return normalizeTextMarks(textLength, <TextMark>[
      ...normalized,
      TextMark(start: start, end: end, styles: <InlineTextStyle>[style]),
    ]);
  }

  final nextMarks = <TextMark>[];
  for (final mark in normalized) {
    if (mark.end <= start || mark.start >= end) {
      nextMarks.add(mark);
      continue;
    }
    if (mark.start < start) {
      nextMarks.add(
        TextMark(start: mark.start, end: start, styles: mark.styles),
      );
    }
    final remainingStyles = mark.styles
        .where((item) => item != style)
        .toList(growable: false);
    if (remainingStyles.isNotEmpty) {
      final overlapStart = mark.start > start ? mark.start : start;
      final overlapEnd = mark.end < end ? mark.end : end;
      if (overlapEnd > overlapStart) {
        nextMarks.add(
          TextMark(
            start: overlapStart,
            end: overlapEnd,
            styles: remainingStyles,
          ),
        );
      }
    }
    if (mark.end > end) {
      nextMarks.add(TextMark(start: end, end: mark.end, styles: mark.styles));
    }
  }

  return normalizeTextMarks(textLength, nextMarks);
}

/// Toggles [style] across `[selectionStart, selectionEnd)`.
List<TextMark> toggleStylesInRange(
  int textLength,
  List<TextMark> marks,
  InlineTextStyle style,
  int selectionStart,
  int selectionEnd,
) {
  final normalized = normalizeTextMarks(textLength, marks);
  final rawStart = selectionStart < selectionEnd
      ? selectionStart
      : selectionEnd;
  final rawEnd = selectionStart < selectionEnd ? selectionEnd : selectionStart;
  final start = _clampOffset(rawStart, 0, textLength);
  final end = _clampOffset(rawEnd, 0, textLength);

  if (end <= start) {
    return normalized;
  }

  final alreadyActive = _isStyleCoveringRange(normalized, style, start, end);
  return setStyleInRange(
    textLength,
    normalized,
    style,
    enabled: !alreadyActive,
    selectionStart: start,
    selectionEnd: end,
  );
}

/// Extracts and rebases marks overlapping `[start, end)` to `[0, end - start)`.
List<TextMark> sliceTextMarks(List<TextMark> marks, int start, int end) {
  if (marks.isEmpty || end <= start) {
    return const <TextMark>[];
  }
  final sliced = <TextMark>[];
  for (final mark in marks) {
    final overlapStart = mark.start > start ? mark.start : start;
    final overlapEnd = mark.end < end ? mark.end : end;
    if (overlapEnd > overlapStart) {
      sliced.add(
        TextMark(
          start: overlapStart - start,
          end: overlapEnd - start,
          styles: mark.styles,
        ),
      );
    }
  }
  return normalizeTextMarks(end - start, sliced);
}

/// Concatenates [runs], shifting and normalizing all inline marks.
ApplyTextEditResult concatTextRuns(List<TextRunInput> runs) {
  final buffer = StringBuffer();
  final combinedMarks = <TextMark>[];
  var offset = 0;

  for (final run in runs) {
    buffer.write(run.text);
    if (run.marks.isNotEmpty && run.text.isNotEmpty) {
      final normalizedRun = normalizeTextMarks(run.text.length, run.marks);
      for (final mark in normalizedRun) {
        combinedMarks.add(
          TextMark(
            start: mark.start + offset,
            end: mark.end + offset,
            styles: mark.styles,
          ),
        );
      }
    }
    offset += run.text.length;
  }

  final combinedText = buffer.toString();
  return ApplyTextEditResult(
    text: combinedText,
    marks: normalizeTextMarks(combinedText.length, combinedMarks),
  );
}

/// Shifts, clips, and extends [prevMarks] when [prevText] changes to [nextText].
ApplyTextEditResult applyTextEditWithMarks(
  String prevText,
  List<TextMark> prevMarks,
  String nextText, {
  int? caretAfter,
  List<InlineTextStyle>? activeStyles,
}) {
  final normalizedPrev = normalizeTextMarks(prevText.length, prevMarks);
  if (prevText == nextText) {
    return ApplyTextEditResult(text: prevText, marks: normalizedPrev);
  }

  final prevLen = prevText.length;
  final nextLen = nextText.length;
  final minLen = prevLen < nextLen ? prevLen : nextLen;

  var maxPrefix = 0;
  while (maxPrefix < minLen &&
      prevText.codeUnitAt(maxPrefix) == nextText.codeUnitAt(maxPrefix)) {
    maxPrefix += 1;
  }

  final delta = nextLen - prevLen;
  var prefix = maxPrefix;
  if (caretAfter != null) {
    final clampedCaret = _clampOffset(caretAfter, 0, nextLen);
    final prefixLimit = delta > 0
        ? (clampedCaret - delta > 0 ? clampedCaret - delta : 0)
        : clampedCaret;
    if (prefixLimit < prefix) {
      prefix = prefixLimit;
    }
  }

  final remPrev = prevLen - prefix;
  final remNext = nextLen - prefix;
  final maxSuffix = remPrev < remNext ? remPrev : remNext;
  var suffix = 0;
  while (suffix < maxSuffix &&
      prevText.codeUnitAt(prevLen - 1 - suffix) ==
          nextText.codeUnitAt(nextLen - 1 - suffix)) {
    suffix += 1;
  }

  final editStart = prefix;
  final removedCount = prevLen - prefix - suffix;
  final insertedCount = nextLen - prefix - suffix;
  final editEndPrev = editStart + removedCount;

  final transformed = <TextMark>[];

  for (final mark in normalizedPrev) {
    if (mark.start < editStart) {
      final leftEnd = mark.end < editStart ? mark.end : editStart;
      if (leftEnd > mark.start) {
        transformed.add(
          TextMark(start: mark.start, end: leftEnd, styles: mark.styles),
        );
      }
    }
    if (mark.end > editEndPrev) {
      final rightStart = mark.start > editEndPrev ? mark.start : editEndPrev;
      if (mark.end > rightStart) {
        transformed.add(
          TextMark(
            start: rightStart + delta,
            end: mark.end + delta,
            styles: mark.styles,
          ),
        );
      }
    }
  }

  if (insertedCount > 0) {
    final List<InlineTextStyle> insertedStyles;
    if (activeStyles != null) {
      insertedStyles = sortInlineTextStyles(activeStyles);
    } else if (editStart > 0) {
      insertedStyles = _getStylesAtCharIndex(normalizedPrev, editStart - 1);
    } else if (removedCount > 0) {
      insertedStyles = _getStylesAtCharIndex(normalizedPrev, 0);
    } else {
      insertedStyles = const <InlineTextStyle>[];
    }

    if (insertedStyles.isNotEmpty) {
      transformed.add(
        TextMark(
          start: editStart,
          end: editStart + insertedCount,
          styles: insertedStyles,
        ),
      );
    }
  }

  return ApplyTextEditResult(
    text: nextText,
    marks: normalizeTextMarks(nextLen, transformed),
  );
}
