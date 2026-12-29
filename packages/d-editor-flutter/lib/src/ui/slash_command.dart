import '../core/document.dart';
import 'text_block_meta.dart';

/// Component kinds selectable from the `/` slash-command combobox.
enum SlashComponentKind { heading1, heading2, heading3, text, image }

/// Metadata for a single option in the `/` slash-command combobox.
final class SlashComponentOption {
  const SlashComponentOption({
    required this.kind,
    required this.label,
    required this.shortLabel,
    required this.keywords,
  });

  final SlashComponentKind kind;
  final String label;
  final String shortLabel;
  final List<String> keywords;
}

final List<SlashComponentOption> slashComponentOptions =
    List<SlashComponentOption>.unmodifiable(<SlashComponentOption>[
      SlashComponentOption(
        kind: SlashComponentKind.heading1,
        label: metaForTextVariant(TextBlockVariant.heading1).label,
        shortLabel: metaForTextVariant(TextBlockVariant.heading1).shortLabel,
        keywords: const <String>['heading 1', 'h1', 'heading', 'title'],
      ),
      SlashComponentOption(
        kind: SlashComponentKind.heading2,
        label: metaForTextVariant(TextBlockVariant.heading2).label,
        shortLabel: metaForTextVariant(TextBlockVariant.heading2).shortLabel,
        keywords: const <String>['heading 2', 'h2', 'heading', 'subtitle'],
      ),
      SlashComponentOption(
        kind: SlashComponentKind.heading3,
        label: metaForTextVariant(TextBlockVariant.heading3).label,
        shortLabel: metaForTextVariant(TextBlockVariant.heading3).shortLabel,
        keywords: const <String>['heading 3', 'h3', 'heading', 'subheading'],
      ),
      SlashComponentOption(
        kind: SlashComponentKind.text,
        label: metaForTextVariant(TextBlockVariant.text).label,
        shortLabel: metaForTextVariant(TextBlockVariant.text).shortLabel,
        keywords: const <String>['plain text', 'text', 'paragraph', 'p'],
      ),
      const SlashComponentOption(
        kind: SlashComponentKind.image,
        label: 'Image',
        shortLabel: 'Img',
        keywords: <String>['image', 'img', 'photo', 'picture', 'media'],
      ),
    ]);

final RegExp _whitespacePattern = RegExp(r'[\s\r\n]');

/// Parses an active slash-command query from a text block's current value.
///
/// Returns the lowercase filter query (everything after the leading `/`) when
/// [text] starts with `/` and contains no whitespace or newlines; otherwise
/// returns `null` so normal slash-prefixed prose/paths dismiss the combobox.
String? parseSlashQuery(String text) {
  if (!text.startsWith('/')) {
    return null;
  }
  final query = text.substring(1);
  if (_whitespacePattern.hasMatch(query)) {
    return null;
  }
  return query.toLowerCase();
}

/// Filters [slashComponentOptions] by a normalized slash query string.
List<SlashComponentOption> filterSlashOptions(String query) {
  final normalized = query.trim().toLowerCase();
  if (normalized.isEmpty) {
    return slashComponentOptions;
  }
  return slashComponentOptions
      .where((option) {
        if (option.label.toLowerCase().contains(normalized) ||
            option.shortLabel.toLowerCase().contains(normalized)) {
          return true;
        }
        return option.keywords.any((keyword) => keyword.contains(normalized));
      })
      .toList(growable: false);
}

/// Computes the next highlighted option index with wrap-around stepping.
int stepSlashHighlightIndex(
  int currentIndex,
  int optionCount, {
  required bool next,
}) {
  if (optionCount <= 0) {
    return 0;
  }
  final clamped = currentIndex < 0 || currentIndex >= optionCount
      ? 0
      : currentIndex;
  return next
      ? (clamped + 1) % optionCount
      : (clamped - 1 + optionCount) % optionCount;
}
