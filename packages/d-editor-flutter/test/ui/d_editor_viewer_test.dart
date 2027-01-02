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

    testWidgets(
      'stacks blocks with zero inter-component gaps and per-component vertical padding',
      (tester) async {
        var doc = createEmptyDocument('doc_viewer_padding');
        doc = insertBlock(doc, createHeadingBlock('blk_h1', 1, 'Title'));
        doc = insertBlock(doc, createTextBlock('blk_t1', 'First paragraph'));
        doc = insertBlock(doc, createTextBlock('blk_t2', 'Second paragraph'));
        doc = insertBlock(doc, createHeadingBlock('blk_h2', 2, 'Section'));
        doc = insertBlock(doc, createHeadingBlock('blk_h3', 3, 'Subsection'));
        doc = insertBlock(
          doc,
          createImageBlock('blk_img', alt: 'Placeholder image'),
        );
        doc = insertBlock(
          doc,
          createHeadingBlock('blk_h1_second', 1, 'Second H1'),
        );

        await tester.pumpWidget(
          Directionality(
            textDirection: TextDirection.ltr,
            child: SingleChildScrollView(child: DEditorViewer(document: doc)),
          ),
        );
        await tester.pumpAndSettle();

        final column = tester.widget<Column>(
          find.byKey(
            const ValueKey<String>('d-editor-viewer-doc_viewer_padding'),
          ),
        );
        expect(column.children.length, equals(7));
        expect(column.children.whereType<SizedBox>(), isEmpty);

        // Index 0 omits its own top padding so it blends cleanly with the outer editor padding
        const expectedPadding = <String, EdgeInsets>{
          'blk_h1': EdgeInsets.only(bottom: 7),
          'blk_t1': EdgeInsets.only(top: 4, bottom: 4),
          'blk_t2': EdgeInsets.only(top: 4, bottom: 4),
          'blk_h2': EdgeInsets.only(top: 25, bottom: 4),
          'blk_h3': EdgeInsets.only(top: 19, bottom: 4),
          'blk_img': EdgeInsets.only(top: 8, bottom: 8),
          'blk_h1_second': EdgeInsets.only(top: 35, bottom: 7),
        };

        final ids = expectedPadding.keys.toList();
        for (final id in ids) {
          final rowPadding = tester.widget<Padding>(
            find.byKey(ValueKey<String>('d-editor-viewer-row-$id')),
          );
          expect(rowPadding.padding, equals(expectedPadding[id]));
        }

        // Consecutive padded rows touch edge-to-edge (0px stack gap)
        for (var i = 0; i < ids.length - 1; i++) {
          final prevRow = tester.getRect(
            find.byKey(ValueKey<String>('d-editor-viewer-row-${ids[i]}')),
          );
          final nextRow = tester.getRect(
            find.byKey(ValueKey<String>('d-editor-viewer-row-${ids[i + 1]}')),
          );
          expect(nextRow.top - prevRow.bottom, closeTo(0.0, 0.1));
        }

        // Content-to-content spacing equals prev.bottom + next.top
        double contentGap(String a, String b) {
          final rectA = tester.getRect(
            find.byKey(ValueKey<String>('d-editor-viewer-block-$a')),
          );
          final rectB = tester.getRect(
            find.byKey(ValueKey<String>('d-editor-viewer-block-$b')),
          );
          return rectB.top - rectA.bottom;
        }

        expect(contentGap('blk_h1', 'blk_t1'), closeTo(11.0, 0.1)); // 7 + 4
        expect(contentGap('blk_t1', 'blk_t2'), closeTo(8.0, 0.1)); // 4 + 4
        expect(contentGap('blk_t2', 'blk_h2'), closeTo(29.0, 0.1)); // 4 + 25
        expect(contentGap('blk_h2', 'blk_h3'), closeTo(23.0, 0.1)); // 4 + 19
        expect(contentGap('blk_h3', 'blk_img'), closeTo(12.0, 0.1)); // 4 + 8
      },
    );

    testWidgets(
      'renders full-width images edge-to-edge with zero border radius, padded captions, and zero editing controls',
      (tester) async {
        const pngDataUri =
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

        var doc = createEmptyDocument('doc_viewer_full_img');
        doc = insertBlock(
          doc,
          createImageBlock('blk_normal', src: pngDataUri, alt: 'Normal image'),
        );
        doc = insertBlock(
          doc,
          createImageBlock(
            'blk_full',
            src: pngDataUri,
            alt: 'Full width image',
            width: ImageBlockWidth.full,
            caption: 'Padded caption beneath full-bleed photo',
          ),
        );

        await tester.pumpWidget(
          Directionality(
            textDirection: TextDirection.ltr,
            child: SingleChildScrollView(child: DEditorViewer(document: doc)),
          ),
        );
        await tester.pumpAndSettle();

        final viewerRect = tester.getRect(find.byType(DEditorViewer));
        final normalFrame = find.byKey(
          const ValueKey<String>('d-editor-viewer-image-frame-blk_normal'),
        );
        final fullFrame = find.byKey(
          const ValueKey<String>('d-editor-viewer-image-frame-blk_full'),
        );
        final captionFinder = find.byKey(
          const ValueKey<String>('d-editor-viewer-image-caption-blk_full'),
        );

        expect(
          tester.widget<ClipRRect>(normalFrame).borderRadius,
          equals(BorderRadius.circular(8)),
        );
        expect(
          tester.widget<ClipRRect>(fullFrame).borderRadius,
          equals(BorderRadius.zero),
        );

        final fullRect = tester.getRect(fullFrame);
        expect(fullRect.left, closeTo(viewerRect.left, 0.1));
        expect(fullRect.right, closeTo(viewerRect.right, 0.1));

        // Caption remains inset by horizontal padding
        final captionRect = tester.getRect(captionFinder);
        expect(captionRect.left, greaterThan(viewerRect.left));
        expect(captionRect.right, lessThan(viewerRect.right));

        // Zero editing controls
        expect(find.byType(TextField), findsNothing);
        expect(find.byType(IconButton), findsNothing);
      },
    );

    testWidgets(
      'renders FeatureBlock full-bleed by default, supports narrowed width, skips empty Feature blocks, and renders zero editing controls',
      (tester) async {
        const pngDataUri =
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

        // 1. Populated FeatureBlock defaults to full-bleed (0px radius)
        var doc = createEmptyDocument('doc_viewer_feature');
        doc = insertBlock(
          doc,
          createFeatureBlock(
            'blk_feat',
            src: pngDataUri,
            alt: 'Hero banner',
            caption: 'Hero caption',
          ),
        );

        await tester.pumpWidget(
          Directionality(
            textDirection: TextDirection.ltr,
            child: SingleChildScrollView(child: DEditorViewer(document: doc)),
          ),
        );
        await tester.pumpAndSettle();

        final viewerRect = tester.getRect(find.byType(DEditorViewer));
        final featFrame = find.byKey(
          const ValueKey<String>('d-editor-viewer-image-frame-blk_feat'),
        );
        expect(
          tester.widget<ClipRRect>(featFrame).borderRadius,
          equals(BorderRadius.zero),
        );
        final featRect = tester.getRect(featFrame);
        expect(featRect.top, closeTo(viewerRect.top, 0.1));
        expect(featRect.left, closeTo(viewerRect.left, 0.1));
        expect(featRect.right, closeTo(viewerRect.right, 0.1));
        expect(find.text('Hero caption'), findsOneWidget);
        expect(find.byType(TextField), findsNothing);
        expect(find.byType(IconButton), findsNothing);

        // 1b. Optional borderRadius rounds only top corners of flush-top Feature
        await tester.pumpWidget(
          Directionality(
            textDirection: TextDirection.ltr,
            child: SingleChildScrollView(
              child: DEditorViewer(
                document: doc,
                borderRadius: BorderRadius.circular(16),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(
          tester.widget<ClipRRect>(featFrame).borderRadius,
          equals(
            const BorderRadius.only(
              topLeft: Radius.circular(16),
              topRight: Radius.circular(16),
            ),
          ),
        );

        // 2. Narrowed FeatureBlock uses rounded corners inside horizontal padding
        final narrowedDoc = updateImageBlock(
          doc,
          'blk_feat',
          width: ImageBlockWidth.standard,
        );
        await tester.pumpWidget(
          Directionality(
            textDirection: TextDirection.ltr,
            child: SingleChildScrollView(
              child: DEditorViewer(document: narrowedDoc),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(
          tester.widget<ClipRRect>(featFrame).borderRadius,
          equals(BorderRadius.circular(8)),
        );
        expect(tester.getRect(featFrame).top, greaterThan(viewerRect.top));
        expect(tester.getRect(featFrame).top, greaterThan(viewerRect.top));

        // 3. Empty FeatureBlock (src/alt/caption empty) is skipped cleanly in Viewer mode
        final emptyFeatDoc = insertBlock(
          createEmptyDocument('doc_viewer_empty_feat'),
          createFeatureBlock('blk_empty_feat'),
        );
        await tester.pumpWidget(
          Directionality(
            textDirection: TextDirection.ltr,
            child: SingleChildScrollView(
              child: DEditorViewer(document: emptyFeatDoc),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(
          find.byKey(
            const ValueKey<String>('d-editor-viewer-block-blk_empty_feat'),
          ),
          findsNothing,
        );
        expect(find.text('No image available.'), findsNothing);
      },
    );
  });
}
