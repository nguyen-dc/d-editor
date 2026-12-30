import 'package:d_editor/d_editor.dart';
import 'package:d_editor_example/editor_sandbox_shell.dart';
import 'package:d_editor_example/fixtures.dart';
import 'package:d_editor_example/main.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

FixturePreset _presetByFile(String fileName) {
  return validFixturePresets.firstWhere(
    (preset) => preset.fileName == fileName,
  );
}

void main() {
  testWidgets(
    'EditorSandboxShell loads text-blocks fixture, switches to Read-Only mode, and opens JSON drawer',
    (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: EditorSandboxShell(
            preset: _presetByFile('text-blocks.v1.json'),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('id: doc_text_stack_001'), findsOneWidget);
      expect(find.text('blocks: 7'), findsOneWidget);
      expect(find.byType(DEditorView), findsOneWidget);

      // Verify sandbox Undo/Redo controls respond to edits and reset cleanly
      final undoFinder = find.byKey(
        const ValueKey<String>('sandbox-undo-button'),
      );
      final redoFinder = find.byKey(
        const ValueKey<String>('sandbox-redo-button'),
      );
      expect(undoFinder, findsOneWidget);
      expect(redoFinder, findsOneWidget);
      expect(tester.widget<OutlinedButton>(undoFinder).onPressed, isNull);
      expect(tester.widget<OutlinedButton>(redoFinder).onPressed, isNull);

      final firstBlockInput = find.byKey(
        const ValueKey<String>('d-editor-input-blk_001'),
      );
      await tester.enterText(firstBlockInput, 'Edited Heading');
      await tester.pumpAndSettle();
      expect(tester.widget<OutlinedButton>(undoFinder).onPressed, isNotNull);

      await tester.tap(undoFinder);
      await tester.pumpAndSettle();
      expect(tester.widget<OutlinedButton>(undoFinder).onPressed, isNull);
      expect(tester.widget<OutlinedButton>(redoFinder).onPressed, isNotNull);

      await tester.tap(redoFinder);
      await tester.pumpAndSettle();
      expect(tester.widget<OutlinedButton>(undoFinder).onPressed, isNotNull);

      await tester.tap(find.text('Reset Fixture'));
      await tester.pumpAndSettle();
      expect(tester.widget<OutlinedButton>(undoFinder).onPressed, isNull);
      expect(tester.widget<OutlinedButton>(redoFinder).onPressed, isNull);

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

  testWidgets(
    'EditorSandboxShell loads image-blocks fixture, switches to Read-Only mode, and verifies JSON drawer parity',
    (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: EditorSandboxShell(
            preset: _presetByFile('image-blocks.v1.json'),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('id: doc_image_stack_001'), findsOneWidget);
      expect(find.text('blocks: 6'), findsOneWidget);
      expect(find.byType(DEditorView), findsOneWidget);

      // Switch to separate Read-Only viewer mode
      await tester.tap(find.text('Read-Only'));
      await tester.pumpAndSettle();

      expect(find.byType(DEditorViewer), findsOneWidget);
      expect(find.text('Visual Field Notes'), findsOneWidget);
      expect(find.text('Draft Image Placeholder'), findsOneWidget);

      // Verify JSON drawer parity indicator
      await tester.tap(
        find.byKey(const ValueKey<String>('toggle-json-drawer')),
      );
      await tester.pumpAndSettle();

      expect(find.text('Serialized JSON'), findsOneWidget);
      expect(find.text('Parity OK'), findsOneWidget);
    },
  );

  testWidgets(
    'EditorSandboxShell loads formatted-text-blocks fixture, switches to Read-Only mode, and verifies JSON drawer parity',
    (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: EditorSandboxShell(
            preset: _presetByFile('formatted-text-blocks.v1.json'),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('id: doc_formatted_text_001'), findsOneWidget);
      expect(find.text('blocks: 5'), findsOneWidget);
      expect(find.byType(DEditorView), findsOneWidget);

      await tester.tap(find.text('Read-Only'));
      await tester.pumpAndSettle();

      expect(find.byType(DEditorViewer), findsOneWidget);
      expect(find.text('Formatted Plain Text'), findsOneWidget);
      expect(
        find.textContaining('Use Bold, Italic, Underline, and Strikethrough'),
        findsOneWidget,
      );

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
