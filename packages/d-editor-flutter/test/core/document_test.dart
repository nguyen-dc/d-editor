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

    test('splits headings and formatted plain text blocks at caret or selection range while preserving marks', () {
      // 1. Mid-heading split creates a trailing Plain text block while keeping heading level
      var doc = insertBlock(
        createEmptyDocument('doc_split'),
        createHeadingBlock('blk_001', 2, 'Hello World'),
      );
      final headingSplit = splitTextBlock(doc, 'blk_001', 5);
      expect(headingSplit.insertedBlockId, equals('blk_002'));
      expect(
        headingSplit.document.blocks,
        equals(<EditorBlock>[
          HeadingBlock(id: 'blk_001', level: 2, text: 'Hello'),
          TextBlock(id: 'blk_002', text: ' World'),
        ]),
      );

      // 2. Mid-word split inside formatted Plain text slices and shifts inline marks accurately
      doc = insertBlock(
        createEmptyDocument('doc_split_marks'),
        createTextBlock('blk_001', 'Hello bold world', <TextMark>[
          TextMark(
            start: 6,
            end: 10,
            styles: const <InlineTextStyle>[
              InlineTextStyle.bold,
              InlineTextStyle.italic,
            ],
          ),
          TextMark(
            start: 11,
            end: 16,
            styles: const <InlineTextStyle>[InlineTextStyle.underline],
          ),
        ]),
      );
      final markSplit = splitTextBlock(doc, 'blk_001', 8);
      expect(markSplit.insertedBlockId, equals('blk_002'));
      expect(
        markSplit.document.blocks,
        equals(<EditorBlock>[
          TextBlock(
            id: 'blk_001',
            text: 'Hello bo',
            marks: <TextMark>[
              TextMark(
                start: 6,
                end: 8,
                styles: const <InlineTextStyle>[
                  InlineTextStyle.bold,
                  InlineTextStyle.italic,
                ],
              ),
            ],
          ),
          TextBlock(
            id: 'blk_002',
            text: 'ld world',
            marks: <TextMark>[
              TextMark(
                start: 0,
                end: 2,
                styles: const <InlineTextStyle>[
                  InlineTextStyle.bold,
                  InlineTextStyle.italic,
                ],
              ),
              TextMark(
                start: 3,
                end: 8,
                styles: const <InlineTextStyle>[InlineTextStyle.underline],
              ),
            ],
          ),
        ]),
      );

      // 3. Selection range split deletes the highlighted range and splits remaining text/marks
      final rangeSplit = splitTextBlock(doc, 'blk_001', 5, 11);
      expect(
        rangeSplit.document.blocks,
        equals(<EditorBlock>[
          TextBlock(id: 'blk_001', text: 'Hello'),
          TextBlock(
            id: 'blk_002',
            text: 'world',
            marks: <TextMark>[
              TextMark(
                start: 0,
                end: 5,
                styles: const <InlineTextStyle>[InlineTextStyle.underline],
              ),
            ],
          ),
        ]),
      );

      // 4. Split at start (0) moves all text & marks; split at end inserts empty block
      final startSplit = splitTextBlock(doc, 'blk_001', 0);
      expect(
        startSplit.document.blocks,
        equals(<EditorBlock>[
          TextBlock(id: 'blk_001'),
          TextBlock(
            id: 'blk_002',
            text: 'Hello bold world',
            marks: <TextMark>[
              TextMark(
                start: 6,
                end: 10,
                styles: const <InlineTextStyle>[
                  InlineTextStyle.bold,
                  InlineTextStyle.italic,
                ],
              ),
              TextMark(
                start: 11,
                end: 16,
                styles: const <InlineTextStyle>[InlineTextStyle.underline],
              ),
            ],
          ),
        ]),
      );

      final endSplit = splitTextBlock(doc, 'blk_001', 16);
      expect(
        endSplit.document.blocks,
        equals(<EditorBlock>[doc.blocks.first, TextBlock(id: 'blk_002')]),
      );

      // 5. Validation guards reject non-text and missing blocks
      final imgDoc = insertBlock(
        createEmptyDocument('doc_split_img'),
        createImageBlock(
          'blk_img',
          src: 'https://cdn.example.com/a.jpg',
          alt: 'A',
        ),
      );
      expect(
        () => splitTextBlock(imgDoc, 'blk_img', 0),
        throwsA(isA<DocumentValidationException>()),
      );
      expect(
        () => splitTextBlock(imgDoc, 'blk_missing', 0),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test('splits headings and formatted plain text blocks at caret or selection range while preserving marks', () {
      // 1. Mid-heading split creates a trailing Plain text block while keeping heading level
      var doc = insertBlock(
        createEmptyDocument('doc_split'),
        createHeadingBlock('blk_001', 2, 'Hello World'),
      );
      final headingSplit = splitTextBlock(doc, 'blk_001', 5);
      expect(headingSplit.insertedBlockId, equals('blk_002'));
      expect(
        headingSplit.document.blocks,
        equals(<EditorBlock>[
          HeadingBlock(id: 'blk_001', level: 2, text: 'Hello'),
          TextBlock(id: 'blk_002', text: ' World'),
        ]),
      );

      // 2. Mid-word split inside formatted Plain text slices and shifts inline marks accurately
      doc = insertBlock(
        createEmptyDocument('doc_split_marks'),
        createTextBlock('blk_001', 'Hello bold world', <TextMark>[
          TextMark(
            start: 6,
            end: 10,
            styles: const <InlineTextStyle>[
              InlineTextStyle.bold,
              InlineTextStyle.italic,
            ],
          ),
          TextMark(
            start: 11,
            end: 16,
            styles: const <InlineTextStyle>[InlineTextStyle.underline],
          ),
        ]),
      );
      final markSplit = splitTextBlock(doc, 'blk_001', 8);
      expect(markSplit.insertedBlockId, equals('blk_002'));
      expect(
        markSplit.document.blocks,
        equals(<EditorBlock>[
          TextBlock(
            id: 'blk_001',
            text: 'Hello bo',
            marks: <TextMark>[
              TextMark(
                start: 6,
                end: 8,
                styles: const <InlineTextStyle>[
                  InlineTextStyle.bold,
                  InlineTextStyle.italic,
                ],
              ),
            ],
          ),
          TextBlock(
            id: 'blk_002',
            text: 'ld world',
            marks: <TextMark>[
              TextMark(
                start: 0,
                end: 2,
                styles: const <InlineTextStyle>[
                  InlineTextStyle.bold,
                  InlineTextStyle.italic,
                ],
              ),
              TextMark(
                start: 3,
                end: 8,
                styles: const <InlineTextStyle>[InlineTextStyle.underline],
              ),
            ],
          ),
        ]),
      );

      // 3. Selection range split deletes the highlighted range and splits remaining text/marks
      final rangeSplit = splitTextBlock(doc, 'blk_001', 5, 11);
      expect(
        rangeSplit.document.blocks,
        equals(<EditorBlock>[
          TextBlock(id: 'blk_001', text: 'Hello'),
          TextBlock(
            id: 'blk_002',
            text: 'world',
            marks: <TextMark>[
              TextMark(
                start: 0,
                end: 5,
                styles: const <InlineTextStyle>[InlineTextStyle.underline],
              ),
            ],
          ),
        ]),
      );

      // 4. Split at start (0) moves all text & marks; split at end inserts empty block
      final startSplit = splitTextBlock(doc, 'blk_001', 0);
      expect(
        startSplit.document.blocks,
        equals(<EditorBlock>[
          TextBlock(id: 'blk_001'),
          TextBlock(
            id: 'blk_002',
            text: 'Hello bold world',
            marks: <TextMark>[
              TextMark(
                start: 6,
                end: 10,
                styles: const <InlineTextStyle>[
                  InlineTextStyle.bold,
                  InlineTextStyle.italic,
                ],
              ),
              TextMark(
                start: 11,
                end: 16,
                styles: const <InlineTextStyle>[InlineTextStyle.underline],
              ),
            ],
          ),
        ]),
      );

      final endSplit = splitTextBlock(doc, 'blk_001', 16);
      expect(
        endSplit.document.blocks,
        equals(<EditorBlock>[doc.blocks.first, TextBlock(id: 'blk_002')]),
      );

      // 5. Validation guards reject non-text and missing blocks
      final imgDoc = insertBlock(
        createEmptyDocument('doc_split_img'),
        createImageBlock(
          'blk_img',
          src: 'https://cdn.example.com/a.jpg',
          alt: 'A',
        ),
      );
      expect(
        () => splitTextBlock(imgDoc, 'blk_img', 0),
        throwsA(isA<DocumentValidationException>()),
      );
      expect(
        () => splitTextBlock(imgDoc, 'blk_missing', 0),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test('merges a text-type block into its previous text-type block while preserving marks and caret seam', () {
      // 1. Plain text merged into Heading keeps Heading level and returns join caret offset
      var doc = insertBlock(
        createEmptyDocument('doc_merge_heading'),
        createHeadingBlock('blk_001', 1, 'Hello'),
      );
      doc = insertBlock(doc, createTextBlock('blk_002', ' World'));
      final headingMerge = mergeTextBlockWithPrevious(doc, 'blk_002');
      expect(headingMerge.targetBlockId, equals('blk_001'));
      expect(headingMerge.caretOffset, equals(5));
      expect(
        headingMerge.document.blocks,
        equals(<EditorBlock>[
          HeadingBlock(id: 'blk_001', level: 1, text: 'Hello World'),
        ]),
      );

      // 2. Two formatted Plain text blocks merge and coalesce adjacent identical marks
      var richDoc = insertBlock(
        createEmptyDocument('doc_merge_marks'),
        createTextBlock('blk_001', 'Alpha bo', <TextMark>[
          TextMark(
            start: 6,
            end: 8,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
        ]),
      );
      richDoc = insertBlock(
        richDoc,
        createTextBlock('blk_002', 'ld omega', <TextMark>[
          TextMark(
            start: 0,
            end: 2,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
          TextMark(
            start: 3,
            end: 8,
            styles: const <InlineTextStyle>[InlineTextStyle.italic],
          ),
        ]),
      );
      final richMerge = mergeTextBlockWithPrevious(richDoc, 'blk_002');
      expect(richMerge.targetBlockId, equals('blk_001'));
      expect(richMerge.caretOffset, equals(8));
      expect(
        richMerge.document.blocks,
        equals(<EditorBlock>[
          TextBlock(
            id: 'blk_001',
            text: 'Alpha bold omega',
            marks: <TextMark>[
              TextMark(
                start: 6,
                end: 10,
                styles: const <InlineTextStyle>[InlineTextStyle.bold],
              ),
              TextMark(
                start: 11,
                end: 16,
                styles: const <InlineTextStyle>[InlineTextStyle.italic],
              ),
            ],
          ),
        ]),
      );

      // 3. Heading merged into Plain text preserves Plain text type and marks
      var textHeadingDoc = insertBlock(
        createEmptyDocument('doc_merge_text_heading'),
        createTextBlock('blk_001', 'Intro ', <TextMark>[
          TextMark(
            start: 0,
            end: 5,
            styles: const <InlineTextStyle>[InlineTextStyle.underline],
          ),
        ]),
      );
      textHeadingDoc = insertBlock(
        textHeadingDoc,
        createHeadingBlock('blk_002', 2, 'Title'),
      );
      final textHeadingMerge = mergeTextBlockWithPrevious(
        textHeadingDoc,
        'blk_002',
      );
      expect(textHeadingMerge.targetBlockId, equals('blk_001'));
      expect(textHeadingMerge.caretOffset, equals(6));
      expect(
        textHeadingMerge.document.blocks,
        equals(<EditorBlock>[
          TextBlock(
            id: 'blk_001',
            text: 'Intro Title',
            marks: <TextMark>[
              TextMark(
                start: 0,
                end: 5,
                styles: const <InlineTextStyle>[InlineTextStyle.underline],
              ),
            ],
          ),
        ]),
      );

      // 4. Rejects first block, non-text block, and block preceded by Image
      expect(
        () => mergeTextBlockWithPrevious(doc, 'blk_001'),
        throwsA(isA<DocumentValidationException>()),
      );
      var imgDoc = insertBlock(
        createEmptyDocument('doc_merge_img'),
        createImageBlock(
          'blk_img',
          src: 'https://cdn.example.com/a.jpg',
          alt: 'A',
        ),
      );
      imgDoc = insertBlock(imgDoc, createTextBlock('blk_txt', 'After image'));
      expect(
        () => mergeTextBlockWithPrevious(imgDoc, 'blk_txt'),
        throwsA(isA<DocumentValidationException>()),
      );
      expect(
        () => mergeTextBlockWithPrevious(imgDoc, 'blk_img'),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test('merges a text-type block into its previous text-type block while preserving marks and caret seam', () {
      // 1. Plain text merged into Heading keeps Heading level and returns join caret offset
      var doc = insertBlock(
        createEmptyDocument('doc_merge_heading'),
        createHeadingBlock('blk_001', 1, 'Hello'),
      );
      doc = insertBlock(doc, createTextBlock('blk_002', ' World'));
      final headingMerge = mergeTextBlockWithPrevious(doc, 'blk_002');
      expect(headingMerge.targetBlockId, equals('blk_001'));
      expect(headingMerge.caretOffset, equals(5));
      expect(
        headingMerge.document.blocks,
        equals(<EditorBlock>[
          HeadingBlock(id: 'blk_001', level: 1, text: 'Hello World'),
        ]),
      );

      // 2. Two formatted Plain text blocks merge and coalesce adjacent identical marks
      var richDoc = insertBlock(
        createEmptyDocument('doc_merge_marks'),
        createTextBlock('blk_001', 'Alpha bo', <TextMark>[
          TextMark(
            start: 6,
            end: 8,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
        ]),
      );
      richDoc = insertBlock(
        richDoc,
        createTextBlock('blk_002', 'ld omega', <TextMark>[
          TextMark(
            start: 0,
            end: 2,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
          TextMark(
            start: 3,
            end: 8,
            styles: const <InlineTextStyle>[InlineTextStyle.italic],
          ),
        ]),
      );
      final richMerge = mergeTextBlockWithPrevious(richDoc, 'blk_002');
      expect(richMerge.targetBlockId, equals('blk_001'));
      expect(richMerge.caretOffset, equals(8));
      expect(
        richMerge.document.blocks,
        equals(<EditorBlock>[
          TextBlock(
            id: 'blk_001',
            text: 'Alpha bold omega',
            marks: <TextMark>[
              TextMark(
                start: 6,
                end: 10,
                styles: const <InlineTextStyle>[InlineTextStyle.bold],
              ),
              TextMark(
                start: 11,
                end: 16,
                styles: const <InlineTextStyle>[InlineTextStyle.italic],
              ),
            ],
          ),
        ]),
      );

      // 3. Heading merged into Plain text preserves Plain text type and marks
      var textHeadingDoc = insertBlock(
        createEmptyDocument('doc_merge_text_heading'),
        createTextBlock('blk_001', 'Intro ', <TextMark>[
          TextMark(
            start: 0,
            end: 5,
            styles: const <InlineTextStyle>[InlineTextStyle.underline],
          ),
        ]),
      );
      textHeadingDoc = insertBlock(
        textHeadingDoc,
        createHeadingBlock('blk_002', 2, 'Title'),
      );
      final textHeadingMerge = mergeTextBlockWithPrevious(
        textHeadingDoc,
        'blk_002',
      );
      expect(textHeadingMerge.targetBlockId, equals('blk_001'));
      expect(textHeadingMerge.caretOffset, equals(6));
      expect(
        textHeadingMerge.document.blocks,
        equals(<EditorBlock>[
          TextBlock(
            id: 'blk_001',
            text: 'Intro Title',
            marks: <TextMark>[
              TextMark(
                start: 0,
                end: 5,
                styles: const <InlineTextStyle>[InlineTextStyle.underline],
              ),
            ],
          ),
        ]),
      );

      // 4. Rejects first block, non-text block, and block preceded by Image
      expect(
        () => mergeTextBlockWithPrevious(doc, 'blk_001'),
        throwsA(isA<DocumentValidationException>()),
      );
      var imgDoc = insertBlock(
        createEmptyDocument('doc_merge_img'),
        createImageBlock(
          'blk_img',
          src: 'https://cdn.example.com/a.jpg',
          alt: 'A',
        ),
      );
      imgDoc = insertBlock(imgDoc, createTextBlock('blk_txt', 'After image'));
      expect(
        () => mergeTextBlockWithPrevious(imgDoc, 'blk_txt'),
        throwsA(isA<DocumentValidationException>()),
      );
      expect(
        () => mergeTextBlockWithPrevious(imgDoc, 'blk_img'),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test('supports optional image width ("default" | "full"), omits "default" in canonical JSON, and preserves width across edits & duplication', () {
      final defaultImg = createImageBlock(
        'blk_img_1',
        src: 'https://cdn.example.com/a.jpg',
        alt: 'Default',
      );
      final fullImg = createImageBlock(
        'blk_img_2',
        src: 'https://cdn.example.com/b.jpg',
        alt: 'Wide',
        width: ImageBlockWidth.full,
        caption: 'Panorama',
      );

      var doc = insertBlock(createEmptyDocument('doc_img_width'), defaultImg);
      doc = insertBlock(doc, fullImg);
      final json = serializeDocument(doc);
      expect(json, isNot(contains('"width":"default"')));
      expect(
        json,
        contains(
          '"src":"https://cdn.example.com/b.jpg","alt":"Wide","width":"full","caption":"Panorama"',
        ),
      );
      expect(deserializeDocument(json), equals(doc));

      // Preserves width across alt update, caption edit/style, and duplication
      final editedAlt = updateImageBlock(doc, 'blk_img_2', alt: 'Updated');
      expect(
        (editedAlt.blocks[1] as ImageBlock).width,
        equals(ImageBlockWidth.full),
      );

      final editedCaption = applyImageCaptionEdit(
        editedAlt,
        'blk_img_2',
        'New caption',
      );
      expect(
        (editedCaption.blocks[1] as ImageBlock).width,
        equals(ImageBlockWidth.full),
      );

      final styledCaption = toggleImageCaptionStyle(
        editedCaption,
        'blk_img_2',
        InlineTextStyle.bold,
        0,
        3,
      );
      expect(
        (styledCaption.blocks[1] as ImageBlock).width,
        equals(ImageBlockWidth.full),
      );

      final dup = duplicateBlock(styledCaption, 'blk_img_2');
      expect(
        (dup.document.blocks[2] as ImageBlock).width,
        equals(ImageBlockWidth.full),
      );

      // Toggling back to standard omits width in canonical JSON and changes equality
      final resetDoc = updateImageBlock(
        doc,
        'blk_img_2',
        width: ImageBlockWidth.standard,
      );
      expect(serializeDocument(resetDoc), isNot(contains('"width"')));
      expect(doc == resetDoc, isFalse);

      // Rejects invalid width values
      expect(
        () => DocumentEnvelopeV1.fromJson(<String, Object?>{
          'schemaVersion': 1,
          'id': 'doc_bad_width',
          'blocks': <Object?>[
            <String, Object?>{
              'id': 'blk_1',
              'type': 'image',
              'src': 'https://cdn.example.com/a.jpg',
              'alt': 'Bad',
              'width': 'wide',
            },
          ],
        }),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test('supports singleton FeatureBlock defaulting to full width, enforces max-1 invariant, blocks duplication, and downgrades pasted duplicates', () {
      final feature = createFeatureBlock(
        'blk_feat',
        src: 'https://cdn.example.com/hero.jpg',
        alt: 'Hero cover',
        caption: 'Cover caption',
      );
      expect(isFeatureBlock(feature), isTrue);
      expect(isImageBlock(feature), isFalse);
      expect(isImageLikeBlock(feature), isTrue);
      expect(getEffectiveImageWidth(feature), equals(ImageBlockWidth.full));

      var doc = insertBlock(createEmptyDocument('doc_feature_core'), feature);
      doc = insertBlock(doc, createHeadingBlock('blk_h1', 1, 'Headline'));
      expect(hasFeatureBlock(doc), isTrue);
      expect(findFeatureBlock(doc), equals(feature));

      // Canonical JSON omits width when full (default for FeatureBlock)
      final fullJson = serializeDocument(doc);
      expect(fullJson, isNot(contains('"width"')));
      expect(deserializeDocument(fullJson), equals(doc));

      // Narrowing to standard emits "width":"default"
      final narrowed = updateImageBlock(
        doc,
        'blk_feat',
        width: ImageBlockWidth.standard,
      );
      expect(
        getEffectiveImageWidth(findFeatureBlock(narrowed)!),
        equals(ImageBlockWidth.standard),
      );
      final narrowedJson = serializeDocument(narrowed);
      expect(narrowedJson, contains('"width":"default"'));
      expect(deserializeDocument(narrowedJson), equals(narrowed));
      expect(doc == narrowed, isFalse);

      // Caption edits, marks, and moveBlock preserve FeatureBlock type
      final captioned = applyImageCaptionEdit(
        narrowed,
        'blk_feat',
        'Bold cover',
      );
      final styled = toggleImageCaptionStyle(
        captioned,
        'blk_feat',
        InlineTextStyle.bold,
        0,
        4,
      );
      expect(styled.blocks.first, isA<FeatureBlock>());
      final moved = moveBlock(styled, 0, 1);
      expect(
        moved.blocks.map((b) => b.id).toList(),
        equals(<String>['blk_h1', 'blk_feat']),
      );

      // Singleton enforcement & duplicate rejection
      expect(
        () => insertBlock(doc, createFeatureBlock('blk_feat_2')),
        throwsA(isA<DocumentValidationException>()),
      );
      expect(
        () =>
            insertBlocks(doc, <EditorBlock>[createFeatureBlock('blk_feat_2')]),
        throwsA(isA<DocumentValidationException>()),
      );
      expect(
        () => duplicateBlock(doc, 'blk_feat'),
        throwsA(isA<DocumentValidationException>()),
      );
      expect(
        () => DocumentEnvelopeV1.fromJson(<String, Object?>{
          'schemaVersion': 1,
          'id': 'doc_dup_feat',
          'blocks': <Object?>[
            <String, Object?>{
              'id': 'blk_1',
              'type': 'feature',
              'src': '',
              'alt': '',
            },
            <String, Object?>{
              'id': 'blk_2',
              'type': 'feature',
              'src': '',
              'alt': '',
            },
          ],
        }),
        throwsA(isA<DocumentValidationException>()),
      );

      // Pasting a FeatureBlock when one already exists downgrades it to a full-width ImageBlock
      final pasted = pasteBlocksAtSelection(
        doc,
        const BlockPasteTarget(blockId: 'blk_h1'),
        <EditorBlock>[
          createFeatureBlock(
            'paste_feat',
            src: 'https://cdn.example.com/other.jpg',
            alt: 'Other',
          ),
        ],
        preserveSingleBlockType: true,
      );
      expect(pasted.document.blocks.length, equals(3));
      expect(pasted.document.blocks.first, isA<FeatureBlock>());
      expect(pasted.document.blocks[2], isA<ImageBlock>());
      final pastedImg = pasted.document.blocks[2] as ImageBlock;
      expect(pastedImg.src, equals('https://cdn.example.com/other.jpg'));
      expect(pastedImg.width, equals(ImageBlockWidth.full));
    });
  });
}
