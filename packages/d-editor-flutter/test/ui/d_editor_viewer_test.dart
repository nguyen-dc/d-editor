import 'package:d_editor/d_editor.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  group('DEditorViewer widget (read-only mode)', () {
    testWidgets(
      'renders Title, Heading (1, 2, 3), and Plain text without any editing controls',
      (tester) async {
        var doc = createEmptyDocument('doc_viewer_001');
        doc = insertBlock(doc, createTitleBlock('blk_001', 'Viewer Title'));
        doc = insertBlock(doc, createHeadingBlock('blk_002', 1, 'Heading One'));
        doc = insertBlock(doc, createHeadingBlock('blk_003', 2, 'Heading Two'));
        doc = insertBlock(
          doc,
          createHeadingBlock('blk_004', 3, 'Heading Three'),
        );
        doc = insertBlock(
          doc,
          createTextBlock('blk_005', 'Line one\nLine two'),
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
        expect(find.text('Viewer Title'), findsOneWidget);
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
  });
}
