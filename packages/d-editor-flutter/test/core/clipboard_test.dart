import 'package:d_editor/core.dart';
import 'package:test/test.dart';

void main() {
  group('d-editor-flutter core clipboard codec and parsers', () {
    test(
      'round-trips canonical ClipboardFragmentV1 JSON and HTML embedding',
      () {
        final blocks = <EditorBlock>[
          createHeadingBlock('blk_001', 1, 'Hello <World>'),
          createTextBlock('blk_002', 'Line 1\nLine 2 & "quotes"'),
          createImageBlock(
            'blk_003',
            src: 'https://cdn.example.com/photo.jpg',
            alt: 'Ridge',
            caption: 'Morning light',
          ),
        ];

        final fragment = createClipboardFragment(blocks);
        expect(fragment.clipboardVersion, equals(clipboardFragmentVersion));
        expect(fragment.schemaVersion, equals(documentSchemaVersion));

        final json = serializeClipboardFragment(fragment);
        expect(deserializeClipboardFragment(json), equals(fragment));

        final html = blocksToHtml(blocks);
        expect(html, contains('<h1>Hello &lt;World&gt;</h1>'));
        expect(
          html,
          contains('<p>Line 1<br>Line 2 &amp; &quot;quotes&quot;</p>'),
        );
        expect(
          html,
          contains(
            '<figure><img src="https://cdn.example.com/photo.jpg" alt="Ridge"><figcaption>Morning light</figcaption></figure>',
          ),
        );

        final extracted = extractClipboardFragmentFromHtml(html);
        expect(extracted, equals(fragment));

        expect(
          blocksToPlainText(blocks),
          equals('Hello <World>\n\nLine 1\nLine 2 & "quotes"\n\nMorning light'),
        );
      },
    );

    test('rejects malformed or empty clipboard fragments', () {
      expect(
        () => createClipboardFragment(const <EditorBlock>[]),
        throwsA(isA<DocumentValidationException>()),
      );
      expect(tryDeserializeClipboardFragment('not json'), isNull);
      expect(
        tryDeserializeClipboardFragment(
          '{"clipboardVersion":2,"schemaVersion":1,"blocks":[]}',
        ),
        isNull,
      );
      expect(
        tryDeserializeClipboardFragment(
          '{"clipboardVersion":1,"schemaVersion":1,"blocks":[{"id":"blk_1","type":"title","text":"removed"}]}',
        ),
        isNull,
      );
      expect(extractClipboardFragmentFromHtml('<p>No marker</p>'), isNull);
    });

    test('parses Markdown headings and paragraphs while keeping images strictly upload-only', () {
      const markdown =
          '# Main Heading\r\n\r\nFirst line.\r\nSecond line in same paragraph.\r\n\r\n## Sub Heading ##\r\n\r\n##### Deep Heading\r\n\r\n```python\r\n# Not a heading inside fenced code\r\nprint("ok")\r\n```\r\n\r\n![External](https://example.com/hotlink.png)';

      final result = parsePlainTextToBlocks(markdown);
      expect(result.detectedMarkdown, isTrue);
      expect(result.truncated, isFalse);
      expect(
        result.blocks,
        equals(<EditorBlock>[
          HeadingBlock(id: 'paste_1', level: 1, text: 'Main Heading'),
          TextBlock(
            id: 'paste_2',
            text: 'First line.\nSecond line in same paragraph.',
          ),
          HeadingBlock(id: 'paste_3', level: 2, text: 'Sub Heading'),
          HeadingBlock(id: 'paste_4', level: 3, text: 'Deep Heading'),
          TextBlock(
            id: 'paste_5',
            text: '```python\n# Not a heading inside fenced code\nprint("ok")\n```',
          ),
          TextBlock(
            id: 'paste_6',
            text: '![External](https://example.com/hotlink.png)',
          ),
        ]),
      );
    });

    test('supports plain-text-only bypass and maxBlocks truncation', () {
      const raw = '# Literal Hash\n\nParagraph 2\n\nParagraph 3';
      final plain = parsePlainTextToBlocks(
        raw,
        enableMarkdown: false,
        maxBlocks: 2,
      );
      expect(plain.detectedMarkdown, isFalse);
      expect(plain.truncated, isTrue);
      expect(
        plain.blocks,
        equals(<EditorBlock>[
          TextBlock(id: 'paste_1', text: '# Literal Hash'),
          TextBlock(id: 'paste_2', text: 'Paragraph 2'),
        ]),
      );
    });

    test('parses Google Docs, Word CF_HTML, lists, tables, and <pre> cleanly', () {
      const googleDocsHtml =
          '<b style="font-weight:normal;"><h1><span>Title</span></h1><p><span>Hello <b>world</b>&nbsp;&mdash; ok</span></p><ul><li><p>First</p></li><li><p>Second</p></li></ul></b>';
      final docsRes = parseHtmlToBlocks(googleDocsHtml);
      expect(docsRes.hasStructuredHtml, isTrue);
      expect(docsRes.fromEditorFragment, isFalse);
      expect(
        docsRes.blocks,
        equals(<EditorBlock>[
          HeadingBlock(id: 'paste_1', level: 1, text: 'Title'),
          TextBlock(
            id: 'paste_2',
            text: 'Hello world \u2014 ok',
            marks: <TextMark>[
              TextMark(
                start: 6,
                end: 11,
                styles: const <InlineTextStyle>[InlineTextStyle.bold],
              ),
            ],
          ),
          TextBlock(id: 'paste_3', text: '\u2022 First\n\u2022 Second'),
        ]),
      );

      const wordHtml =
          '<html><head><style>.a{color:red}</style></head><body>Junk<!--StartFragment--><h4>Deep</h4><script>evil()</script><div hidden>Nope</div><p>Line 1<br>Line 2<o:p></o:p></p><pre>  code()\n    indent()</pre><!--EndFragment-->Tail</body></html>';
      final wordRes = parseHtmlToBlocks(wordHtml);
      expect(
        wordRes.blocks,
        equals(<EditorBlock>[
          HeadingBlock(id: 'paste_1', level: 3, text: 'Deep'),
          TextBlock(id: 'paste_2', text: 'Line 1\nLine 2'),
          TextBlock(id: 'paste_3', text: '  code()\n    indent()'),
        ]),
      );

      const tableHtml =
          '<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>';
      expect(
        parseHtmlToBlocks(tableHtml).blocks,
        equals(<EditorBlock>[TextBlock(id: 'paste_1', text: 'A | B\n1 | 2')]),
      );
    });

    test('enforces strictly upload-only policy for pasted HTML images and rejects trackers/XSS', () {
      const html =
          '<p>Intro</p>'
          '<img src="https://pixel.example.com/t.gif" width="1" height="1">'
          '<img src="javascript:alert(1)" alt="bad">'
          '<img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" alt="svg">'
          '<img src="data:image/png;base64,iVBORw0KGgo=" alt="Data Shot">'
          '<figure><img src="https://cdn.example.com/pic.png" alt="Remote"><figcaption>Caption text</figcaption></figure>';

      final stripped = parseHtmlToBlocks(html);
      expect(
        stripped.blocks,
        equals(<EditorBlock>[TextBlock(id: 'paste_1', text: 'Intro')]),
      );
      expect(stripped.pendingImages, isEmpty);
      expect(stripped.skippedImageCount, equals(2));

      final dataOnly = parseHtmlToBlocks(html, allowDataUriImageUpload: true);
      expect(
        dataOnly.blocks,
        equals(<EditorBlock>[
          TextBlock(id: 'paste_1', text: 'Intro'),
          ImageBlock(id: 'paste_2', alt: 'Data Shot'),
        ]),
      );
      expect(
        dataOnly.pendingImages,
        equals(<PendingPastedImage>[
          const PendingPastedImage(
            blockIndex: 1,
            kind: PendingPastedImageKind.dataUri,
            source: 'data:image/png;base64,iVBORw0KGgo=',
            alt: 'Data Shot',
          ),
        ]),
      );
      expect(dataOnly.skippedImageCount, equals(1));

      final both = parseHtmlToBlocks(
        html,
        allowDataUriImageUpload: true,
        allowRemoteImageImport: true,
      );
      expect(
        both.blocks,
        equals(<EditorBlock>[
          TextBlock(id: 'paste_1', text: 'Intro'),
          ImageBlock(id: 'paste_2', alt: 'Data Shot'),
          ImageBlock(id: 'paste_3', alt: 'Remote', caption: 'Caption text'),
        ]),
      );
      expect(
        both.pendingImages,
        equals(<PendingPastedImage>[
          const PendingPastedImage(
            blockIndex: 1,
            kind: PendingPastedImageKind.dataUri,
            source: 'data:image/png;base64,iVBORw0KGgo=',
            alt: 'Data Shot',
          ),
          const PendingPastedImage(
            blockIndex: 2,
            kind: PendingPastedImageKind.remoteUrl,
            source: 'https://cdn.example.com/pic.png',
            alt: 'Remote',
            caption: 'Caption text',
          ),
        ]),
      );
      expect(both.skippedImageCount, equals(0));
    });

    test(
      'prefers lossless embedded d-editor fragment inside parseHtmlToBlocks',
      () {
        final blocks = <EditorBlock>[
          createImageBlock(
            'blk_1',
            src: 'https://cdn.example.com/own.jpg',
            alt: 'Own',
            caption: 'Cap',
          ),
        ];
        final html = blocksToHtml(blocks);
        final parsed = parseHtmlToBlocks(html);
        expect(parsed.fromEditorFragment, isTrue);
        expect(parsed.blocks, equals(blocks));
        expect(parsed.pendingImages, isEmpty);
        expect(parsed.skippedImageCount, equals(0));
      },
    );

    test('parses Google Docs, Word CF_HTML, lists, tables, and <pre> cleanly', () {
      const googleDocsHtml =
          '<b style="font-weight:normal;"><h1><span>Title</span></h1><p><span>Hello <b>world</b>&nbsp;&mdash; ok</span></p><ul><li><p>First</p></li><li><p>Second</p></li></ul></b>';
      final docsRes = parseHtmlToBlocks(googleDocsHtml);
      expect(docsRes.hasStructuredHtml, isTrue);
      expect(docsRes.fromEditorFragment, isFalse);
      expect(
        docsRes.blocks,
        equals(<EditorBlock>[
          HeadingBlock(id: 'paste_1', level: 1, text: 'Title'),
          TextBlock(
            id: 'paste_2',
            text: 'Hello world \u2014 ok',
            marks: <TextMark>[
              TextMark(
                start: 6,
                end: 11,
                styles: const <InlineTextStyle>[InlineTextStyle.bold],
              ),
            ],
          ),
          TextBlock(id: 'paste_3', text: '\u2022 First\n\u2022 Second'),
        ]),
      );

      const wordHtml =
          '<html><head><style>.a{color:red}</style></head><body>Junk<!--StartFragment--><h4>Deep</h4><script>evil()</script><div hidden>Nope</div><p>Line 1<br>Line 2<o:p></o:p></p><pre>  code()\n    indent()</pre><!--EndFragment-->Tail</body></html>';
      final wordRes = parseHtmlToBlocks(wordHtml);
      expect(
        wordRes.blocks,
        equals(<EditorBlock>[
          HeadingBlock(id: 'paste_1', level: 3, text: 'Deep'),
          TextBlock(id: 'paste_2', text: 'Line 1\nLine 2'),
          TextBlock(id: 'paste_3', text: '  code()\n    indent()'),
        ]),
      );

      const tableHtml =
          '<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>';
      expect(
        parseHtmlToBlocks(tableHtml).blocks,
        equals(<EditorBlock>[TextBlock(id: 'paste_1', text: 'A | B\n1 | 2')]),
      );
    });

    test('enforces strictly upload-only policy for pasted HTML images and rejects trackers/XSS', () {
      const html =
          '<p>Intro</p>'
          '<img src="https://pixel.example.com/t.gif" width="1" height="1">'
          '<img src="javascript:alert(1)" alt="bad">'
          '<img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" alt="svg">'
          '<img src="data:image/png;base64,iVBORw0KGgo=" alt="Data Shot">'
          '<figure><img src="https://cdn.example.com/pic.png" alt="Remote"><figcaption>Caption text</figcaption></figure>';

      final stripped = parseHtmlToBlocks(html);
      expect(
        stripped.blocks,
        equals(<EditorBlock>[TextBlock(id: 'paste_1', text: 'Intro')]),
      );
      expect(stripped.pendingImages, isEmpty);
      expect(stripped.skippedImageCount, equals(2));

      final dataOnly = parseHtmlToBlocks(html, allowDataUriImageUpload: true);
      expect(
        dataOnly.blocks,
        equals(<EditorBlock>[
          TextBlock(id: 'paste_1', text: 'Intro'),
          ImageBlock(id: 'paste_2', alt: 'Data Shot'),
        ]),
      );
      expect(
        dataOnly.pendingImages,
        equals(<PendingPastedImage>[
          const PendingPastedImage(
            blockIndex: 1,
            kind: PendingPastedImageKind.dataUri,
            source: 'data:image/png;base64,iVBORw0KGgo=',
            alt: 'Data Shot',
          ),
        ]),
      );
      expect(dataOnly.skippedImageCount, equals(1));

      final both = parseHtmlToBlocks(
        html,
        allowDataUriImageUpload: true,
        allowRemoteImageImport: true,
      );
      expect(
        both.blocks,
        equals(<EditorBlock>[
          TextBlock(id: 'paste_1', text: 'Intro'),
          ImageBlock(id: 'paste_2', alt: 'Data Shot'),
          ImageBlock(id: 'paste_3', alt: 'Remote', caption: 'Caption text'),
        ]),
      );
      expect(
        both.pendingImages,
        equals(<PendingPastedImage>[
          const PendingPastedImage(
            blockIndex: 1,
            kind: PendingPastedImageKind.dataUri,
            source: 'data:image/png;base64,iVBORw0KGgo=',
            alt: 'Data Shot',
          ),
          const PendingPastedImage(
            blockIndex: 2,
            kind: PendingPastedImageKind.remoteUrl,
            source: 'https://cdn.example.com/pic.png',
            alt: 'Remote',
            caption: 'Caption text',
          ),
        ]),
      );
      expect(both.skippedImageCount, equals(0));
    });

    test(
      'prefers lossless embedded d-editor fragment inside parseHtmlToBlocks',
      () {
        final blocks = <EditorBlock>[
          createImageBlock(
            'blk_1',
            src: 'https://cdn.example.com/own.jpg',
            alt: 'Own',
            caption: 'Cap',
          ),
        ];
        final html = blocksToHtml(blocks);
        final parsed = parseHtmlToBlocks(html);
        expect(parsed.fromEditorFragment, isTrue);
        expect(parsed.blocks, equals(blocks));
        expect(parsed.pendingImages, isEmpty);
        expect(parsed.skippedImageCount, equals(0));
      },
    );
    test('exports and imports bold, italic, underline, and strikethrough inline HTML marks', () {
      final formatted = createTextBlock(
        'blk_fmt',
        'Bold italic under struck',
        <TextMark>[
          TextMark(
            start: 0,
            end: 4,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
          TextMark(
            start: 5,
            end: 11,
            styles: const <InlineTextStyle>[
              InlineTextStyle.bold,
              InlineTextStyle.italic,
            ],
          ),
          TextMark(
            start: 12,
            end: 17,
            styles: const <InlineTextStyle>[InlineTextStyle.underline],
          ),
          TextMark(
            start: 18,
            end: 24,
            styles: const <InlineTextStyle>[InlineTextStyle.strikethrough],
          ),
        ],
      );
      final html = blocksToHtml(<EditorBlock>[formatted]);
      expect(
        html,
        contains(
          '<p><strong>Bold</strong> <strong><em>italic</em></strong> <u>under</u> <s>struck</s></p>',
        ),
      );

      final parsedExternal = parseHtmlToBlocks(
        '<h1><strong>Heading Stays Plain</strong></h1><p><strong>B</strong> <em>I</em> <u>U</u> <del>S</del> <span style="font-weight:700;font-style:italic;text-decoration:underline line-through;">ALL</span> <b style="font-weight:normal;">Plain</b></p>',
      );
      expect(parsedExternal.hasStructuredHtml, isTrue);
      expect(
        parsedExternal.blocks,
        equals(<EditorBlock>[
          HeadingBlock(id: 'paste_1', level: 1, text: 'Heading Stays Plain'),
          TextBlock(
            id: 'paste_2',
            text: 'B I U S ALL Plain',
            marks: <TextMark>[
              TextMark(
                start: 0,
                end: 1,
                styles: const <InlineTextStyle>[InlineTextStyle.bold],
              ),
              TextMark(
                start: 2,
                end: 3,
                styles: const <InlineTextStyle>[InlineTextStyle.italic],
              ),
              TextMark(
                start: 4,
                end: 5,
                styles: const <InlineTextStyle>[InlineTextStyle.underline],
              ),
              TextMark(
                start: 6,
                end: 7,
                styles: const <InlineTextStyle>[InlineTextStyle.strikethrough],
              ),
              TextMark(
                start: 8,
                end: 11,
                styles: const <InlineTextStyle>[
                  InlineTextStyle.bold,
                  InlineTextStyle.italic,
                  InlineTextStyle.underline,
                  InlineTextStyle.strikethrough,
                ],
              ),
            ],
          ),
        ]),
      );
    });
    test('exports and imports bold, italic, underline, and strikethrough inline HTML marks', () {
      final formatted = createTextBlock(
        'blk_fmt',
        'Bold italic under struck',
        <TextMark>[
          TextMark(
            start: 0,
            end: 4,
            styles: const <InlineTextStyle>[InlineTextStyle.bold],
          ),
          TextMark(
            start: 5,
            end: 11,
            styles: const <InlineTextStyle>[
              InlineTextStyle.bold,
              InlineTextStyle.italic,
            ],
          ),
          TextMark(
            start: 12,
            end: 17,
            styles: const <InlineTextStyle>[InlineTextStyle.underline],
          ),
          TextMark(
            start: 18,
            end: 24,
            styles: const <InlineTextStyle>[InlineTextStyle.strikethrough],
          ),
        ],
      );
      final html = blocksToHtml(<EditorBlock>[formatted]);
      expect(
        html,
        contains(
          '<p><strong>Bold</strong> <strong><em>italic</em></strong> <u>under</u> <s>struck</s></p>',
        ),
      );

      final parsedExternal = parseHtmlToBlocks(
        '<h1><strong>Heading Stays Plain</strong></h1><p><strong>B</strong> <em>I</em> <u>U</u> <del>S</del> <span style="font-weight:700;font-style:italic;text-decoration:underline line-through;">ALL</span> <b style="font-weight:normal;">Plain</b></p>',
      );
      expect(parsedExternal.hasStructuredHtml, isTrue);
      expect(
        parsedExternal.blocks,
        equals(<EditorBlock>[
          HeadingBlock(id: 'paste_1', level: 1, text: 'Heading Stays Plain'),
          TextBlock(
            id: 'paste_2',
            text: 'B I U S ALL Plain',
            marks: <TextMark>[
              TextMark(
                start: 0,
                end: 1,
                styles: const <InlineTextStyle>[InlineTextStyle.bold],
              ),
              TextMark(
                start: 2,
                end: 3,
                styles: const <InlineTextStyle>[InlineTextStyle.italic],
              ),
              TextMark(
                start: 4,
                end: 5,
                styles: const <InlineTextStyle>[InlineTextStyle.underline],
              ),
              TextMark(
                start: 6,
                end: 7,
                styles: const <InlineTextStyle>[InlineTextStyle.strikethrough],
              ),
              TextMark(
                start: 8,
                end: 11,
                styles: const <InlineTextStyle>[
                  InlineTextStyle.bold,
                  InlineTextStyle.italic,
                  InlineTextStyle.underline,
                  InlineTextStyle.strikethrough,
                ],
              ),
            ],
          ),
        ]),
      );
    });
  });
}
