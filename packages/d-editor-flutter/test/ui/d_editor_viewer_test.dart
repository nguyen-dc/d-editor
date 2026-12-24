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
  });
}
