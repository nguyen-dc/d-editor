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
          '{"blocks":[{"text":"Hello Heading","level":1,"type":"heading","id":"blk_1"},{"text":"Section","level":2,"type":"heading","id":"blk_2"},{"text":"Body\\nLine 2","type":"text","id":"blk_3"}],"id":"doc_order","schemaVersion":1}';

      final doc = deserializeDocument(input);
      final serialized = serializeDocument(doc);

      expect(
        serialized,
        equals(
          '{"schemaVersion":1,"id":"doc_order","blocks":[{"id":"blk_1","type":"heading","level":1,"text":"Hello Heading"},{"id":"blk_2","type":"heading","level":2,"text":"Section"},{"id":"blk_3","type":"text","text":"Body\\nLine 2"}]}',
        ),
      );
      expect(deserializeDocument(serialized), equals(doc));
    });

    test('inserts blocks at top, bottom, and between existing items', () {
      var doc = createEmptyDocument('doc_stack');
      doc = insertBlock(doc, createTextBlock('blk_002', 'Middle'));
      doc = insertBlock(doc, createHeadingBlock('blk_001', 1, 'Top'), index: 0);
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

    test('converts freely between Heading (1,2,3) and Plain text while preserving text', () {
      var doc = createEmptyDocument('doc_convert');
      doc = insertBlock(doc, createHeadingBlock('blk_001', 1, 'Editable copy'));

      doc = convertTextBlock(doc, 'blk_001', TextBlockVariant.heading2);
      expect(
        doc.blocks.first,
        equals(HeadingBlock(id: 'blk_001', level: 2, text: 'Editable copy')),
      );
      expect(
        getTextBlockVariant(doc.blocks.first as TextLikeBlock),
        equals(TextBlockVariant.heading2),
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

      doc = convertTextBlock(doc, 'blk_001', TextBlockVariant.heading1);
      expect(
        doc.blocks.first,
        equals(HeadingBlock(id: 'blk_001', level: 1, text: 'Editable copy')),
      );
    });

    test('updates text content, moves, duplicates, and removes blocks', () {
      var doc = createEmptyDocument('doc_ops');
      doc = insertBlock(
        doc,
        createBlockFromVariant('blk_001', TextBlockVariant.heading1, 'One'),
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

      final dup = duplicateBlock(doc, 'blk_002');
      expect(dup.duplicatedBlockId, equals('blk_004'));
      expect(
        dup.document.blocks[2],
        equals(HeadingBlock(id: 'blk_004', level: 2, text: 'Updated Two')),
      );
      doc = removeBlock(dup.document, 'blk_004');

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
        () => insertBlock(doc, createHeadingBlock('blk_1', 1, 'b')),
        throwsA(isA<DocumentValidationException>()),
      );

      expect(
        () => parseDocument(<String, Object?>{
          'schemaVersion': 1,
          'id': 'doc_legacy_title',
          'blocks': <Object?>[
            <String, Object?>{'id': 'blk_1', 'type': 'title', 'text': 'legacy'},
          ],
        }),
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
        () => convertTextBlock(doc, 'blk_001', TextBlockVariant.heading1),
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

    test('batch-inserts blocks with fresh IDs and splices pasted blocks across targets', () {
      final batch = insertBlocks(
        createEmptyDocument('doc_batch'),
        <EditorBlock>[
          createHeadingBlock('blk_001', 1, 'Intro'),
          createTextBlock('blk_001', 'Body'),
        ],
        index: 0,
      );
      expect(batch.insertedBlockIds, equals(<String>['blk_001', 'blk_002']));
      expect(
        batch.document.blocks.map((b) => b.id).toList(),
        equals(<String>['blk_001', 'blk_002']),
      );

      var doc = insertBlock(
        createEmptyDocument('doc_splice'),
        createTextBlock('blk_001', 'Hello world'),
      );
      final mid = pasteBlocksAtSelection(
        doc,
        const TextPasteTarget(
          blockId: 'blk_001',
          selectionStart: 6,
          selectionEnd: 6,
        ),
        <EditorBlock>[
          createTextBlock('p1', 'beautiful'),
          createTextBlock('p2', 'next '),
        ],
      );
      expect(
        mid.document.blocks,
        equals(<EditorBlock>[
          TextBlock(id: 'blk_001', text: 'Hello beautiful'),
          TextBlock(id: 'blk_002', text: 'next world'),
        ]),
      );
      expect(mid.focusBlockId, equals('blk_002'));
      expect(mid.caretOffset, equals(5));

      doc = insertBlock(
        createEmptyDocument('doc_heading_nl'),
        createHeadingBlock('blk_001', 1, 'Head'),
      );
      final headingNl = pasteBlocksAtSelection(
        doc,
        const TextPasteTarget(
          blockId: 'blk_001',
          selectionStart: 4,
          selectionEnd: 4,
        ),
        <EditorBlock>[createTextBlock('p1', 'ing\nBody line')],
      );
      expect(
        headingNl.document.blocks,
        equals(<EditorBlock>[
          HeadingBlock(id: 'blk_001', level: 1, text: 'Heading'),
          TextBlock(id: 'blk_002', text: 'Body line'),
        ]),
      );
      expect(headingNl.focusBlockId, equals('blk_002'));
      expect(headingNl.caretOffset, equals(9));

      doc = insertBlock(
        createEmptyDocument('doc_after_img'),
        createImageBlock(
          'blk_001',
          src: 'https://cdn.example.com/a.jpg',
          alt: 'A',
        ),
      );
      final afterImg = pasteBlocksAtSelection(
        doc,
        const BlockPasteTarget(blockId: 'blk_001'),
        <EditorBlock>[createTextBlock('p1', 'Caption note')],
      );
      expect(
        afterImg.document.blocks.map((b) => b.type).toList(),
        equals(<String>['image', 'text']),
      );
      expect(afterImg.focusBlockId, equals('blk_002'));
    });
  });
}
