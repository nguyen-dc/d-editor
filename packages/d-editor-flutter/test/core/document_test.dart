import 'package:d_editor/core.dart';
import 'package:test/test.dart';

void main() {
  group('d-editor-flutter core document serialization and stack operations', () {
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

    test('round-trips text-type blocks with canonical key ordering', () {
      const input =
          '{"blocks":[{"text":"Hello Title","type":"title","id":"blk_1"},{"text":"Section","level":2,"type":"heading","id":"blk_2"},{"text":"Body\\nLine 2","type":"text","id":"blk_3"}],"id":"doc_order","schemaVersion":1}';

      final doc = deserializeDocument(input);
      final serialized = serializeDocument(doc);

      expect(
        serialized,
        equals(
          '{"schemaVersion":1,"id":"doc_order","blocks":[{"id":"blk_1","type":"title","text":"Hello Title"},{"id":"blk_2","type":"heading","level":2,"text":"Section"},{"id":"blk_3","type":"text","text":"Body\\nLine 2"}]}',
        ),
      );
      expect(deserializeDocument(serialized), equals(doc));
    });

    test('inserts blocks at top, bottom, and between existing items', () {
      var doc = createEmptyDocument('doc_stack');
      doc = insertBlock(doc, createTextBlock('blk_002', 'Middle'));
      doc = insertBlock(doc, createTitleBlock('blk_001', 'Top'), index: 0);
      doc = insertBlock(
        doc,
        createHeadingBlock('blk_003', 2, 'Between'),
        index: 1,
      );
      doc = insertBlock(
        doc,
        createTextBlock('blk_004', 'Bottom'),
        index: doc.blocks.length,
      );

      expect(
        doc.blocks.map((block) => block.id).toList(),
        equals(<String>['blk_001', 'blk_003', 'blk_002', 'blk_004']),
      );
      expect(generateNextBlockId(doc), equals('blk_005'));
    });

    test('converts freely between Title, Heading (1,2,3), and Plain text while preserving text', () {
      var doc = createEmptyDocument('doc_convert');
      doc = insertBlock(doc, createTitleBlock('blk_001', 'Editable copy'));

      doc = convertTextBlock(doc, 'blk_001', TextBlockVariant.heading1);
      expect(
        doc.blocks.first,
        equals(HeadingBlock(id: 'blk_001', level: 1, text: 'Editable copy')),
      );
      expect(
        getTextBlockVariant(doc.blocks.first as TextLikeBlock),
        equals(TextBlockVariant.heading1),
      );

      doc = convertTextBlock(doc, 'blk_001', TextBlockVariant.heading3);
      expect(
        doc.blocks.first,
        equals(HeadingBlock(id: 'blk_001', level: 3, text: 'Editable copy')),
      );

      doc = convertTextBlock(doc, 'blk_001', TextBlockVariant.text);
      expect(
        doc.blocks.first,
        equals(TextBlock(id: 'blk_001', text: 'Editable copy')),
      );

      doc = convertTextBlock(doc, 'blk_001', TextBlockVariant.title);
      expect(
        doc.blocks.first,
        equals(TitleBlock(id: 'blk_001', text: 'Editable copy')),
      );
    });

    test('updates text content, moves blocks, and removes blocks', () {
      var doc = createEmptyDocument('doc_ops');
      doc = insertBlock(
        doc,
        createBlockFromVariant('blk_001', TextBlockVariant.title, 'One'),
      );
      doc = insertBlock(
        doc,
        createBlockFromVariant('blk_002', TextBlockVariant.heading2, 'Two'),
      );
      doc = insertBlock(
        doc,
        createBlockFromVariant('blk_003', TextBlockVariant.text, 'Three'),
      );

      doc = updateTextBlockContent(doc, 'blk_002', 'Updated Two');
      expect(
        doc.blocks[1],
        equals(HeadingBlock(id: 'blk_002', level: 2, text: 'Updated Two')),
      );

      doc = moveBlock(doc, 2, 0);
      expect(
        doc.blocks.map((block) => block.id).toList(),
        equals(<String>['blk_003', 'blk_001', 'blk_002']),
      );

      doc = removeBlock(doc, 'blk_001');
      expect(
        doc.blocks.map((block) => block.id).toList(),
        equals(<String>['blk_003', 'blk_002']),
      );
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

    test('rejects unknown properties, invalid heading levels, and duplicate block IDs', () {
      expect(
        () => parseDocument(<String, Object?>{
          'schemaVersion': 1,
          'id': 'doc_extra_block_key',
          'blocks': <Object?>[
            <String, Object?>{
              'id': 'blk_1',
              'type': 'text',
              'text': 'hi',
              'extra': 123,
            },
          ],
        }),
        throwsA(isA<DocumentValidationException>()),
      );

      expect(
        () => parseDocument(<String, Object?>{
          'schemaVersion': 1,
          'id': 'doc_bad_heading',
          'blocks': <Object?>[
            <String, Object?>{
              'id': 'blk_1',
              'type': 'heading',
              'level': 0,
              'text': 'hi',
            },
          ],
        }),
        throwsA(isA<DocumentValidationException>()),
      );

      final doc = insertBlock(
        createEmptyDocument('doc_dup'),
        createTextBlock('blk_1', 'a'),
      );
      expect(
        () => insertBlock(doc, createTitleBlock('blk_1', 'b')),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test('creates, updates, round-trips, and guards image blocks with canonical key ordering', () {
      const raw =
          '{"blocks":[{"alt":"Alpine lake","src":"https://example.com/lake.jpg","type":"image","id":"blk_img_1"}],"id":"doc_img","schemaVersion":1}';

      final parsed = deserializeDocument(raw);
      expect(
        serializeDocument(parsed),
        equals(
          '{"schemaVersion":1,"id":"doc_img","blocks":[{"id":"blk_img_1","type":"image","src":"https://example.com/lake.jpg","alt":"Alpine lake"}]}',
        ),
      );
      expect(isImageBlock(parsed.blocks.first), isTrue);
      expect(isTextBlock(parsed.blocks.first), isFalse);

      var doc = createEmptyDocument('doc_img_ops');
      doc = insertBlock(doc, createImageBlock('blk_001'));
      expect(doc.blocks.first, equals(ImageBlock(id: 'blk_001')));

      doc = updateImageBlock(
        doc,
        'blk_001',
        src: 'https://cdn.example.com/photo.png',
      );
      expect(
        doc.blocks.first,
        equals(
          ImageBlock(id: 'blk_001', src: 'https://cdn.example.com/photo.png'),
        ),
      );

      doc = updateImageBlock(doc, 'blk_001', alt: 'Uploaded photo');
      expect(
        doc.blocks.first,
        equals(
          ImageBlock(
            id: 'blk_001',
            src: 'https://cdn.example.com/photo.png',
            alt: 'Uploaded photo',
          ),
        ),
      );

      doc = updateImageBlock(doc, 'blk_001', caption: 'Golden hour at camp');
      expect(
        doc.blocks.first,
        equals(
          ImageBlock(
            id: 'blk_001',
            src: 'https://cdn.example.com/photo.png',
            alt: 'Uploaded photo',
            caption: 'Golden hour at camp',
          ),
        ),
      );
      expect(
        serializeDocument(doc),
        equals(
          '{"schemaVersion":1,"id":"doc_img_ops","blocks":[{"id":"blk_001","type":"image","src":"https://cdn.example.com/photo.png","alt":"Uploaded photo","caption":"Golden hour at camp"}]}',
        ),
      );

      // Clearing caption omits it from canonical JSON
      doc = updateImageBlock(doc, 'blk_001', caption: '');
      expect(
        doc.blocks.first,
        equals(
          ImageBlock(
            id: 'blk_001',
            src: 'https://cdn.example.com/photo.png',
            alt: 'Uploaded photo',
          ),
        ),
      );
      expect(serializeDocument(doc), isNot(contains('"caption"')));

      expect(
        () => updateTextBlockContent(doc, 'blk_001', 'nope'),
        throwsA(isA<DocumentValidationException>()),
      );
      expect(
        () => convertTextBlock(doc, 'blk_001', TextBlockVariant.title),
        throwsA(isA<DocumentValidationException>()),
      );

      final textDoc = insertBlock(
        createEmptyDocument('doc_t'),
        createTextBlock('blk_t', 'hi'),
      );
      expect(
        () => updateImageBlock(
          textDoc,
          'blk_t',
          src: 'https://example.com/x.png',
        ),
        throwsA(isA<DocumentValidationException>()),
      );
    });
  });
}
