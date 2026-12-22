import 'package:d_editor/core.dart';
import 'package:test/test.dart';

void main() {
  group('d-editor-flutter core document serialization', () {
    test('creates an empty v1 document envelope', () {
      final doc = createEmptyDocument('doc_123');
      expect(doc.schemaVersion, equals(documentSchemaVersion));
      expect(doc.id, equals('doc_123'));
      expect(doc.blocks, isEmpty);
    });

    test('rejects empty document id in createEmptyDocument', () {
      expect(
        () => createEmptyDocument(''),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test('round-trips a document with canonical key ordering', () {
      const input =
          '{"blocks":[{"type":"placeholder","id":"blk_a"}],"id":"doc_order","schemaVersion":1}';

      final doc = deserializeDocument(input);
      final serialized = serializeDocument(doc);

      expect(
        serialized,
        equals(
          '{"schemaVersion":1,"id":"doc_order","blocks":[{"id":"blk_a","type":"placeholder"}]}',
        ),
      );
      expect(deserializeDocument(serialized), equals(doc));
    });

    test('rejects malformed JSON strings', () {
      expect(
        () => deserializeDocument('{not-valid-json'),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test('rejects non-integer schemaVersion values', () {
      expect(
        () => parseDocument(<String, Object?>{
          'schemaVersion': 1.5,
          'id': 'doc_float',
          'blocks': <Object?>[],
        }),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test('rejects unknown properties on placeholder blocks', () {
      expect(
        () => parseDocument(<String, Object?>{
          'schemaVersion': 1,
          'id': 'doc_extra_block_key',
          'blocks': <Object?>[
            <String, Object?>{
              'id': 'blk_1',
              'type': 'placeholder',
              'extra': 123,
            },
          ],
        }),
        throwsA(isA<DocumentValidationException>()),
      );
    });
  });
}
