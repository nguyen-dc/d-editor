import 'package:d_editor/d_editor.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  group('DEditorViewer widget (read-only mode)', () {
    testWidgets(
      'renders Heading (1, 2, 3) and Plain text without any editing controls',
      (tester) async {
        var doc = createEmptyDocument('doc_viewer_001');
        doc = insertBlock(doc, createHeadingBlock('blk_001', 1, 'Heading One'));
        doc = insertBlock(doc, createHeadingBlock('blk_002', 2, 'Heading Two'));
        doc = insertBlock(
          doc,
          createHeadingBlock('blk_003', 3, 'Heading Three'),
        );
        doc = insertBlock(
          doc,
          createTextBlock('blk_004', 'Line one\nLine two'),
        );

        await tester.pumpWidget(
          Directionality(
            textDirection: TextDirection.ltr,
            child: DEditorViewer(document: doc),
          ),
        );

        expect(
          find.byKey(const ValueKey<String>('d-editor-viewer-doc_viewer_001')),
          findsOneWidget,
        );
        expect(
          find.bySemanticsLabel('d-editor-viewer:doc_viewer_001'),
          findsOneWidget,
        );
        expect(find.text('Heading One'), findsOneWidget);
        expect(find.text('Heading Two'), findsOneWidget);
        expect(find.text('Heading Three'), findsOneWidget);
        expect(find.text('Line one\nLine two'), findsOneWidget);

        // Strictly read-only: no inputs, dropdowns, or action buttons
        expect(find.byType(TextField), findsNothing);
        expect(find.byType(EditableText), findsNothing);
        expect(find.byType(DropdownButton<TextBlockVariant>), findsNothing);
        expect(find.byType(IconButton), findsNothing);
      },
    );

    testWidgets('renders optional emptyMessage when document has no blocks', (
      tester,
    ) async {
      final doc = createEmptyDocument('doc_viewer_empty');

      await tester.pumpWidget(
        Directionality(
          textDirection: TextDirection.ltr,
          child: DEditorViewer(document: doc, emptyMessage: 'No content yet.'),
        ),
      );

      expect(
        find.byKey(const ValueKey<String>('d-editor-viewer-empty')),
        findsOneWidget,
      );
      expect(find.text('No content yet.'), findsOneWidget);
    });

    testWidgets(
      'renders image blocks in read-only mode with zero editing controls and blocks unsafe URLs',
      (tester) async {
        const pngDataUri =
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

        var doc = createEmptyDocument('doc_viewer_img');
        doc = insertBlock(
          doc,
          createImageBlock(
            'blk_001',
            src: pngDataUri,
            alt: 'Read-only image',
            caption: 'Morning light over the ridge.',
          ),
        );
        doc = insertBlock(
          doc,
          createImageBlock(
            'blk_002',
            src: 'javascript:alert(1)',
            alt: 'Unsafe URL fallback',
          ),
        );

        await tester.pumpWidget(
          Directionality(
            textDirection: TextDirection.ltr,
            child: DEditorViewer(document: doc),
          ),
        );
        await tester.pumpAndSettle();

        expect(
          find.byKey(const ValueKey<String>('d-editor-viewer-image-blk_001')),
          findsOneWidget,
        );
        expect(
          find.byKey(
            const ValueKey<String>('d-editor-viewer-image-caption-blk_001'),
          ),
          findsOneWidget,
        );
        expect(find.text('Morning light over the ridge.'), findsOneWidget);
        expect(
          find.byKey(
            const ValueKey<String>('d-editor-viewer-image-caption-blk_002'),
          ),
          findsNothing,
        );
        expect(
          find.byKey(
            const ValueKey<String>('d-editor-viewer-image-empty-blk_002'),
          ),
          findsOneWidget,
        );
        expect(find.text('Unsafe URL fallback'), findsOneWidget);

        // Strictly read-only: zero editing controls
        expect(find.byType(TextField), findsNothing);
        expect(find.byType(EditableText), findsNothing);
        expect(find.byType(IconButton), findsNothing);
        expect(find.byType(OutlinedButton), findsNothing);
      },
    );

    testWidgets(
      'renders formatted Plain text marks via Text.rich with bold, italic, underline, and strikethrough and zero editing controls',
      (tester) async {
        final doc = insertBlock(
          createEmptyDocument('doc_viewer_fmt'),
          createTextBlock(
            'blk_fmt',
            'Bold Italic Under Struck Both',
            <TextMark>[
              TextMark(
                start: 0,
                end: 4,
                styles: const <InlineTextStyle>[InlineTextStyle.bold],
              ),
              TextMark(
                start: 5,
                end: 11,
                styles: const <InlineTextStyle>[InlineTextStyle.italic],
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
              TextMark(
                start: 25,
                end: 29,
                styles: const <InlineTextStyle>[
                  InlineTextStyle.underline,
                  InlineTextStyle.strikethrough,
                ],
              ),
            ],
          ),
        );

        await tester.pumpWidget(
          Directionality(
            textDirection: TextDirection.ltr,
            child: DEditorViewer(document: doc),
          ),
        );

        final textWidget = tester.widget<Text>(
          find.descendant(
            of: find.byKey(
              const ValueKey<String>('d-editor-viewer-block-blk_fmt'),
            ),
            matching: find.byType(Text),
          ),
        );
        final rootSpan = textWidget.textSpan! as TextSpan;
        final children = rootSpan.children!.cast<TextSpan>();

        final boldSpan = children.firstWhere((s) => s.text == 'Bold');
        expect(boldSpan.style?.fontWeight, equals(FontWeight.bold));

        final italicSpan = children.firstWhere((s) => s.text == 'Italic');
        expect(italicSpan.style?.fontStyle, equals(FontStyle.italic));

        final underSpan = children.firstWhere((s) => s.text == 'Under');
        expect(underSpan.style?.decoration, equals(TextDecoration.underline));

        final struckSpan = children.firstWhere((s) => s.text == 'Struck');
        expect(
          struckSpan.style?.decoration,
          equals(TextDecoration.lineThrough),
        );

        final bothSpan = children.firstWhere((s) => s.text == 'Both');
        expect(
          bothSpan.style?.decoration,
          equals(
            TextDecoration.combine(<TextDecoration>[
              TextDecoration.underline,
              TextDecoration.lineThrough,
            ]),
          ),
        );

        // Strictly read-only
        expect(find.byType(TextField), findsNothing);
        expect(find.byType(EditableText), findsNothing);
        expect(find.byType(IconButton), findsNothing);
      },
    );

    testWidgets(
      'renders formatted image caption marks via Text.rich with zero editing controls',
      (tester) async {
        const pngDataUri =
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
        final doc = insertBlock(
          createEmptyDocument('doc_viewer_img_fmt'),
          createImageBlock(
            'blk_img_fmt',
            src: pngDataUri,
            alt: 'Photo',
            caption: 'Bold Struck',
            captionMarks: <TextMark>[
              TextMark(
                start: 0,
                end: 4,
                styles: const <InlineTextStyle>[InlineTextStyle.bold],
              ),
              TextMark(
                start: 5,
                end: 11,
                styles: const <InlineTextStyle>[
                  InlineTextStyle.underline,
                  InlineTextStyle.strikethrough,
                ],
              ),
            ],
          ),
        );

        await tester.pumpWidget(
          Directionality(
            textDirection: TextDirection.ltr,
            child: DEditorViewer(document: doc),
          ),
        );
        await tester.pumpAndSettle();

        final captionWidget = tester.widget<Text>(
          find.byKey(
            const ValueKey<String>('d-editor-viewer-image-caption-blk_img_fmt'),
          ),
        );
        final rootSpan = captionWidget.textSpan! as TextSpan;
        final children = rootSpan.children!.cast<TextSpan>();

        final boldSpan = children.firstWhere((s) => s.text == 'Bold');
        expect(boldSpan.style?.fontWeight, equals(FontWeight.bold));

        final struckSpan = children.firstWhere((s) => s.text == 'Struck');
        expect(
          struckSpan.style?.decoration,
          equals(
            TextDecoration.combine(<TextDecoration>[
              TextDecoration.underline,
              TextDecoration.lineThrough,
            ]),
          ),
        );

        expect(find.byType(TextField), findsNothing);
        expect(find.byType(EditableText), findsNothing);
      },
    );
  });
}
