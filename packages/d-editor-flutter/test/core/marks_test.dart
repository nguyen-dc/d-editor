import 'dart:convert';

import 'package:d_editor/core.dart';
import 'package:test/test.dart';

void main() {
  group('d-editor-flutter inline text marks', () {
    test('normalizes overlapping, unsorted, and adjacent marks into canonical style order', () {
      final normalized = normalizeTextMarks(14, <TextMark>[
        TextMark(
          start: 6,
          end: 12,
          styles: const <InlineTextStyle>[
            InlineTextStyle.strikethrough,
            InlineTextStyle.italic,
          ],
        ),
        TextMark(
          start: 0,
          end: 8,
          styles: const <InlineTextStyle>[InlineTextStyle.bold],
        ),
        TextMark(
          start: 8,
          end: 10,
          styles: const <InlineTextStyle>[InlineTextStyle.bold],
        ),
      ]);

      expect(
        normalized,
        equals(<TextMark>[
          TextMark(
            start: 0,
            end: 6,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
          TextMark(
            start: 6,
            end: 10,
            styles: const <InlineTextStyle>[
              InlineTextStyle.bold,
              InlineTextStyle.italic,
              InlineTextStyle.strikethrough,
            ],
          ),
          TextMark(
            start: 10,
            end: 12,
            styles: const <InlineTextStyle>[
              InlineTextStyle.italic,
              InlineTextStyle.strikethrough,
            ],
          ),
        ]),
      );
    });

    test('coalesces adjacent identical marks and splits text into contiguous segments', () {
      final normalized = normalizeTextMarks(10, <TextMark>[
        TextMark(
          start: 0,
          end: 4,
          styles: const <InlineTextStyle>[
            InlineTextStyle.underline,
            InlineTextStyle.bold,
          ],
        ),
        TextMark(
          start: 4,
          end: 7,
          styles: const <InlineTextStyle>[
            InlineTextStyle.bold,
            InlineTextStyle.underline,
          ],
        ),
      ]);

      expect(
        normalized,
        equals(<TextMark>[
          TextMark(
            start: 0,
            end: 7,
            styles: const <InlineTextStyle>[
              InlineTextStyle.bold,
              InlineTextStyle.underline,
            ],
          ),
        ]),
      );

      final segments = splitTextWithMarks('HelloWorld', normalized);
      expect(
        segments,
        equals(<TextSegment>[
          TextSegment(
            text: 'HelloWo',
            start: 0,
            end: 7,
            styles: const <InlineTextStyle>[
              InlineTextStyle.bold,
              InlineTextStyle.underline,
            ],
          ),
          TextSegment(
            text: 'rld',
            start: 7,
            end: 10,
            styles: const <InlineTextStyle>[],
          ),
        ]),
      );
    });

    test('enforces strict cross-field mark bounds on parse and creation', () {
      expect(
        () => TextMark(
          start: 2,
          end: 2,
          styles: const <InlineTextStyle>[InlineTextStyle.bold],
        ),
        throwsA(isA<DocumentValidationException>()),
      );

      expect(
        () => createTextBlock('blk_1', 'Hi', <TextMark>[
          TextMark(
            start: 0,
            end: 3,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
        ]),
        throwsA(isA<DocumentValidationException>()),
      );

      expect(
        () => deserializeDocument(
          jsonEncode(<String, Object?>{
            'schemaVersion': 1,
            'id': 'doc_bad',
            'blocks': <Object?>[
              <String, Object?>{
                'id': 'blk_1',
                'type': 'text',
                'text': 'Hi',
                'marks': <Object?>[
                  <String, Object?>{
                    'start': 1,
                    'end': 5,
                    'styles': <String>['italic'],
                  },
                ],
              },
            ],
          }),
        ),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test('omits empty marks in canonical JSON serialization', () {
      final doc = insertBlock(
        createEmptyDocument('doc_empty_marks'),
        createTextBlock('blk_1', 'Plain'),
      );
      expect(
        serializeDocument(doc),
        equals(
          '{"schemaVersion":1,"id":"doc_empty_marks","blocks":[{"id":"blk_1","type":"text","text":"Plain"}]}',
        ),
      );
    });

    test(
      'computes active styles at collapsed carets and ranges accurately',
      () {
        const text = 'Hello bold italic world';
        final marks = normalizeTextMarks(text.length, <TextMark>[
          TextMark(
            start: 6,
            end: 17,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
          TextMark(
            start: 11,
            end: 17,
            styles: const <InlineTextStyle>[InlineTextStyle.italic],
          ),
        ]);

        expect(getActiveTextStylesAtSelection(text, marks, 0, 0), isEmpty);
        expect(getActiveTextStylesAtSelection(text, marks, 6, 6), isEmpty);
        expect(
          getActiveTextStylesAtSelection(text, marks, 7, 7),
          equals(const <InlineTextStyle>[InlineTextStyle.bold]),
        );
        expect(
          getActiveTextStylesAtSelection(text, marks, 17, 17),
          equals(const <InlineTextStyle>[
            InlineTextStyle.bold,
            InlineTextStyle.italic,
          ]),
        );

        expect(
          getActiveTextStylesAtSelection(text, marks, 6, 17),
          equals(const <InlineTextStyle>[InlineTextStyle.bold]),
        );
        expect(
          getActiveTextStylesAtSelection(text, marks, 11, 17),
          equals(const <InlineTextStyle>[
            InlineTextStyle.bold,
            InlineTextStyle.italic,
          ]),
        );
        expect(getActiveTextStylesAtSelection(text, marks, 5, 17), isEmpty);
      },
    );

    test('toggles and explicitly sets bold/italic/underline/strikethrough on ranges', () {
      var doc = insertBlock(
        createEmptyDocument('doc_toggle'),
        createTextBlock('blk_1', 'Hello world'),
      );

      doc = toggleTextBlockStyle(doc, 'blk_1', InlineTextStyle.bold, 6, 11);
      doc = toggleTextBlockStyle(
        doc,
        'blk_1',
        InlineTextStyle.underline,
        6,
        11,
      );
      doc = toggleTextBlockStyle(
        doc,
        'blk_1',
        InlineTextStyle.strikethrough,
        6,
        11,
      );
      expect(
        (doc.blocks.first as TextBlock).marks,
        equals(<TextMark>[
          TextMark(
            start: 6,
            end: 11,
            styles: const <InlineTextStyle>[
              InlineTextStyle.bold,
              InlineTextStyle.underline,
              InlineTextStyle.strikethrough,
            ],
          ),
        ]),
      );

      doc = toggleTextBlockStyle(doc, 'blk_1', InlineTextStyle.bold, 0, 11);
      expect(
        (doc.blocks.first as TextBlock).marks,
        equals(<TextMark>[
          TextMark(
            start: 0,
            end: 6,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
          TextMark(
            start: 6,
            end: 11,
            styles: const <InlineTextStyle>[
              InlineTextStyle.bold,
              InlineTextStyle.underline,
              InlineTextStyle.strikethrough,
            ],
          ),
        ]),
      );

      doc = toggleTextBlockStyle(doc, 'blk_1', InlineTextStyle.bold, 0, 11);
      expect(
        (doc.blocks.first as TextBlock).marks,
        equals(<TextMark>[
          TextMark(
            start: 6,
            end: 11,
            styles: const <InlineTextStyle>[
              InlineTextStyle.underline,
              InlineTextStyle.strikethrough,
            ],
          ),
        ]),
      );

      doc = setTextBlockStyle(
        doc,
        'blk_1',
        InlineTextStyle.underline,
        enabled: false,
        selectionStart: 0,
        selectionEnd: 11,
      );
      doc = setTextBlockStyle(
        doc,
        'blk_1',
        InlineTextStyle.strikethrough,
        enabled: false,
        selectionStart: 0,
        selectionEnd: 11,
      );
      expect((doc.blocks.first as TextBlock).marks, isEmpty);

      final headingDoc = insertBlock(
        createEmptyDocument('doc_h'),
        createHeadingBlock('blk_h', 1, 'Title'),
      );
      expect(
        () => toggleTextBlockStyle(
          headingDoc,
          'blk_h',
          InlineTextStyle.bold,
          0,
          5,
        ),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test('shifts, clips, and extends marks cleanly across typing, deletion, repeated chars, and pending styles', () {
      final res1 = applyTextEditWithMarks(
        'Hello bold',
        <TextMark>[
          TextMark(
            start: 6,
            end: 10,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
        ],
        'Hello bold!',
        caretAfter: 11,
      );
      expect(
        res1.marks,
        equals(<TextMark>[
          TextMark(
            start: 6,
            end: 11,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
        ]),
      );

      final res2 = applyTextEditWithMarks(
        'Hello bold',
        <TextMark>[
          TextMark(
            start: 6,
            end: 10,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
        ],
        'Hello bold!',
        caretAfter: 11,
        activeStyles: const <InlineTextStyle>[InlineTextStyle.italic],
      );
      expect(
        res2.marks,
        equals(<TextMark>[
          TextMark(
            start: 6,
            end: 10,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
          TextMark(
            start: 10,
            end: 11,
            styles: const <InlineTextStyle>[InlineTextStyle.italic],
          ),
        ]),
      );

      final res3 = applyTextEditWithMarks(
        'aa',
        <TextMark>[
          TextMark(
            start: 1,
            end: 2,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
        ],
        'aaa',
        caretAfter: 1,
        activeStyles: const <InlineTextStyle>[],
      );
      expect(
        res3.marks,
        equals(<TextMark>[
          TextMark(
            start: 2,
            end: 3,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
        ]),
      );

      var doc = insertBlock(
        createEmptyDocument('doc_emoji'),
        createTextBlock('blk_1', 'Go 🚀 now', <TextMark>[
          TextMark(
            start: 6,
            end: 9,
            styles: const <InlineTextStyle>[InlineTextStyle.italic],
          ),
        ]),
      );
      doc = applyTextBlockEdit(
        doc,
        'blk_1',
        'Go 🚀 right now',
        caretAfter: 12,
        activeStyles: const <InlineTextStyle>[InlineTextStyle.bold],
      );
      expect(
        (doc.blocks.first as TextBlock).marks,
        equals(<TextMark>[
          TextMark(
            start: 6,
            end: 12,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
          TextMark(
            start: 12,
            end: 15,
            styles: const <InlineTextStyle>[InlineTextStyle.italic],
          ),
        ]),
      );
    });

    test('strips inline marks when converting Plain text to Heading and preserves marks across paste/slice', () {
      final doc = insertBlock(
        createEmptyDocument('doc_conv'),
        createTextBlock('blk_1', 'Hello world', <TextMark>[
          TextMark(
            start: 6,
            end: 11,
            styles: const <InlineTextStyle>[
              InlineTextStyle.bold,
              InlineTextStyle.italic,
            ],
          ),
        ]),
      );

      final asHeading = convertTextBlock(
        doc,
        'blk_1',
        TextBlockVariant.heading2,
      );
      expect(
        asHeading.blocks.first,
        equals(HeadingBlock(id: 'blk_1', level: 2, text: 'Hello world')),
      );

      final pastedBlock = createTextBlock('p1', 'very ', <TextMark>[
        TextMark(
          start: 0,
          end: 4,
          styles: const <InlineTextStyle>[InlineTextStyle.underline],
        ),
      ]);
      final pasted = pasteBlocksAtSelection(
        doc,
        const TextPasteTarget(
          blockId: 'blk_1',
          selectionStart: 6,
          selectionEnd: 6,
        ),
        <EditorBlock>[pastedBlock],
      );
      expect(
        pasted.document.blocks.first,
        equals(
          TextBlock(
            id: 'blk_1',
            text: 'Hello very world',
            marks: <TextMark>[
              TextMark(
                start: 6,
                end: 10,
                styles: const <InlineTextStyle>[InlineTextStyle.underline],
              ),
              TextMark(
                start: 11,
                end: 16,
                styles: const <InlineTextStyle>[
                  InlineTextStyle.bold,
                  InlineTextStyle.italic,
                ],
              ),
            ],
          ),
        ),
      );
    });

    test('supports inline Bold/Italic/Underline/Strikethrough marks on image captions', () {
      var doc = insertBlock(
        createEmptyDocument('doc_img_cap'),
        createImageBlock(
          'blk_img',
          src: 'https://cdn.example.com/a.png',
          alt: 'Photo',
          caption: 'Sunset over ridge',
        ),
      );

      doc = toggleImageCaptionStyle(doc, 'blk_img', InlineTextStyle.bold, 0, 6);
      doc = toggleImageCaptionStyle(
        doc,
        'blk_img',
        InlineTextStyle.italic,
        0,
        6,
      );
      doc = setImageCaptionStyle(
        doc,
        'blk_img',
        InlineTextStyle.underline,
        enabled: true,
        selectionStart: 12,
        selectionEnd: 17,
      );
      doc = toggleImageCaptionStyle(
        doc,
        'blk_img',
        InlineTextStyle.strikethrough,
        12,
        17,
      );

      expect(
        (doc.blocks.first as ImageBlock).captionMarks,
        equals(<TextMark>[
          TextMark(
            start: 0,
            end: 6,
            styles: const <InlineTextStyle>[
              InlineTextStyle.bold,
              InlineTextStyle.italic,
            ],
          ),
          TextMark(
            start: 12,
            end: 17,
            styles: const <InlineTextStyle>[
              InlineTextStyle.underline,
              InlineTextStyle.strikethrough,
            ],
          ),
        ]),
      );

      doc = applyImageCaptionEdit(
        doc,
        'blk_img',
        'Sunset glow over ridge',
        caretAfter: 11,
        activeStyles: const <InlineTextStyle>[InlineTextStyle.bold],
      );
      expect(
        (doc.blocks.first as ImageBlock).captionMarks,
        equals(<TextMark>[
          TextMark(
            start: 0,
            end: 6,
            styles: const <InlineTextStyle>[
              InlineTextStyle.bold,
              InlineTextStyle.italic,
            ],
          ),
          TextMark(
            start: 6,
            end: 11,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
          TextMark(
            start: 17,
            end: 22,
            styles: const <InlineTextStyle>[
              InlineTextStyle.underline,
              InlineTextStyle.strikethrough,
            ],
          ),
        ]),
      );

      doc = applyImageCaptionEdit(doc, 'blk_img', '');
      expect((doc.blocks.first as ImageBlock).caption, isNull);
      expect((doc.blocks.first as ImageBlock).captionMarks, isEmpty);

      expect(
        () => createImageBlock(
          'blk_bad',
          src: 'https://cdn.example.com/a.png',
          alt: 'Alt',
          caption: '',
          captionMarks: <TextMark>[
            TextMark(
              start: 0,
              end: 1,
              styles: const <InlineTextStyle>[InlineTextStyle.bold],
            ),
          ],
        ),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test(
      'supports inline Bold/Italic/Underline/Strikethrough marks on image captions',
      () {
        var doc = insertBlock(
          createEmptyDocument('doc_img_cap'),
          createImageBlock(
            'blk_img',
            src: 'https://cdn.example.com/a.png',
            alt: 'Photo',
            caption: 'Sunset over ridge',
          ),
        );

        doc = toggleImageCaptionStyle(
          doc,
          'blk_img',
          InlineTextStyle.bold,
          0,
          6,
        );
        doc = toggleImageCaptionStyle(
          doc,
          'blk_img',
          InlineTextStyle.italic,
          0,
          6,
        );
        doc = setImageCaptionStyle(
          doc,
          'blk_img',
          InlineTextStyle.underline,
          enabled: true,
          selectionStart: 12,
          selectionEnd: 17,
        );
        doc = toggleImageCaptionStyle(
          doc,
          'blk_img',
          InlineTextStyle.strikethrough,
          12,
          17,
        );

        expect(
          (doc.blocks.first as ImageBlock).captionMarks,
          equals(<TextMark>[
            TextMark(
              start: 0,
              end: 6,
              styles: const <InlineTextStyle>[
                InlineTextStyle.bold,
                InlineTextStyle.italic,
              ],
            ),
            TextMark(
              start: 12,
              end: 17,
              styles: const <InlineTextStyle>[
                InlineTextStyle.underline,
                InlineTextStyle.strikethrough,
              ],
            ),
          ]),
        );

        doc = applyImageCaptionEdit(
          doc,
          'blk_img',
          'Sunset glow over ridge',
          caretAfter: 11,
          activeStyles: const <InlineTextStyle>[InlineTextStyle.bold],
        );
        expect(
          (doc.blocks.first as ImageBlock).captionMarks,
          equals(<TextMark>[
            TextMark(
              start: 0,
              end: 6,
              styles: const <InlineTextStyle>[
                InlineTextStyle.bold,
                InlineTextStyle.italic,
              ],
            ),
            TextMark(
              start: 6,
              end: 11,
              styles: const <InlineTextStyle>[InlineTextStyle.bold],
            ),
            TextMark(
              start: 17,
              end: 22,
              styles: const <InlineTextStyle>[
                InlineTextStyle.underline,
                InlineTextStyle.strikethrough,
              ],
            ),
          ]),
        );

        doc = applyImageCaptionEdit(doc, 'blk_img', '');
        expect((doc.blocks.first as ImageBlock).caption, isNull);
        expect((doc.blocks.first as ImageBlock).captionMarks, isEmpty);

        expect(
          () => createImageBlock(
            'blk_bad',
            src: 'https://cdn.example.com/a.png',
            alt: 'Alt',
            caption: '',
            captionMarks: <TextMark>[
              TextMark(
                start: 0,
                end: 1,
                styles: const <InlineTextStyle>[InlineTextStyle.bold],
              ),
            ],
          ),
          throwsA(isA<DocumentValidationException>()),
        );
      },
    );
  });
}
