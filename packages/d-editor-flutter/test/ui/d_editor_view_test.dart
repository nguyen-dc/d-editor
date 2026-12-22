import 'package:d_editor/d_editor.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('DEditorView widget', () {
    testWidgets('mounts with a valid document envelope', (tester) async {
      final doc = createEmptyDocument('doc_widget_001');

      await tester.pumpWidget(
        Directionality(
          textDirection: TextDirection.ltr,
          child: DEditorView(document: doc),
        ),
      );

      expect(find.byKey(const ValueKey<String>('d-editor-doc_widget_001')),
          findsOneWidget);
      expect(
        find.bySemanticsLabel('d-editor:doc_widget_001'),
        findsOneWidget,
      );
    });
  });
}
