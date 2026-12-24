import 'package:d_editor/d_editor.dart';
import 'package:d_editor_example/editor_sandbox_shell.dart';
import 'package:d_editor_example/fixtures.dart';
import 'package:d_editor_example/main.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets(
    'EditorSandboxShell loads text-blocks fixture, switches to Read-Only mode, and opens JSON drawer',
    (tester) async {
      await tester.pumpWidget(
        MaterialApp(home: EditorSandboxShell(preset: validFixturePresets.last)),
      );
      await tester.pumpAndSettle();

      expect(find.text('id: doc_text_stack_001'), findsOneWidget);
      expect(find.text('blocks: 7'), findsOneWidget);
      expect(find.byType(DEditorView), findsOneWidget);

      // Switch to separate Read-Only viewer mode and verify rendered content
      await tester.tap(find.text('Read-Only'));
      await tester.pumpAndSettle();

      expect(find.byType(DEditorViewer), findsOneWidget);
      expect(find.text('Getting Started with d-editor'), findsOneWidget);
      expect(find.text('Overview'), findsOneWidget);

      // Verify JSON drawer parity indicator
      await tester.tap(
        find.byKey(const ValueKey<String>('toggle-json-drawer')),
      );
      await tester.pumpAndSettle();

      expect(find.text('Serialized JSON'), findsOneWidget);
      expect(find.text('Parity OK'), findsOneWidget);
    },
  );

  testWidgets('DEditorWidgetbookApp mounts cleanly', (tester) async {
    await tester.pumpWidget(const DEditorWidgetbookApp());
    await tester.pumpAndSettle();

    expect(find.byType(DEditorWidgetbookApp), findsOneWidget);
  });
}
