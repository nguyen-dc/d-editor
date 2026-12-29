import 'package:d_editor/src/ui/slash_command.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('slash command helpers', () {
    test('exposes all supported components in canonical order', () {
      expect(
        slashComponentOptions.map((option) => option.kind).toList(),
        equals(const <SlashComponentKind>[
          SlashComponentKind.heading1,
          SlashComponentKind.heading2,
          SlashComponentKind.heading3,
          SlashComponentKind.text,
          SlashComponentKind.image,
        ]),
      );
    });

    test('parses slash queries and rejects non-slash or whitespace text', () {
      expect(parseSlashQuery('/'), equals(''));
      expect(parseSlashQuery('/h'), equals('h'));
      expect(parseSlashQuery('/H2'), equals('h2'));
      expect(parseSlashQuery('/img'), equals('img'));

      expect(parseSlashQuery(''), isNull);
      expect(parseSlashQuery('hello'), isNull);
      expect(parseSlashQuery('a/b'), isNull);
      expect(parseSlashQuery('/ '), isNull);
      expect(parseSlashQuery('/heading 1'), isNull);
      expect(parseSlashQuery('/h\n'), isNull);
    });

    test('filters component options by label, short label, and keywords', () {
      expect(
        filterSlashOptions('').map((o) => o.kind).toList(),
        equals(const <SlashComponentKind>[
          SlashComponentKind.heading1,
          SlashComponentKind.heading2,
          SlashComponentKind.heading3,
          SlashComponentKind.text,
          SlashComponentKind.image,
        ]),
      );
      expect(
        filterSlashOptions('head').map((o) => o.kind).toList(),
        equals(const <SlashComponentKind>[
          SlashComponentKind.heading1,
          SlashComponentKind.heading2,
          SlashComponentKind.heading3,
        ]),
      );
      expect(
        filterSlashOptions('h2').map((o) => o.kind).toList(),
        equals(const <SlashComponentKind>[SlashComponentKind.heading2]),
      );
      expect(
        filterSlashOptions('img').map((o) => o.kind).toList(),
        equals(const <SlashComponentKind>[SlashComponentKind.image]),
      );
      expect(
        filterSlashOptions('photo').map((o) => o.kind).toList(),
        equals(const <SlashComponentKind>[SlashComponentKind.image]),
      );
      expect(
        filterSlashOptions('plain').map((o) => o.kind).toList(),
        equals(const <SlashComponentKind>[SlashComponentKind.text]),
      );
      expect(
        filterSlashOptions('paragraph').map((o) => o.kind).toList(),
        equals(const <SlashComponentKind>[SlashComponentKind.text]),
      );
      expect(filterSlashOptions('zzz'), isEmpty);
    });

    test('wraps highlight index forward and backward cleanly', () {
      expect(stepSlashHighlightIndex(0, 5, next: true), equals(1));
      expect(stepSlashHighlightIndex(4, 5, next: true), equals(0));
      expect(stepSlashHighlightIndex(0, 5, next: false), equals(4));
      expect(stepSlashHighlightIndex(2, 5, next: false), equals(1));
      expect(stepSlashHighlightIndex(0, 1, next: true), equals(0));
      expect(stepSlashHighlightIndex(0, 1, next: false), equals(0));
      expect(stepSlashHighlightIndex(99, 3, next: true), equals(1));
      expect(stepSlashHighlightIndex(0, 0, next: true), equals(0));
    });
  });
}
