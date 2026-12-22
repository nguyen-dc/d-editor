import 'package:d_editor_example/editor_sandbox_shell.dart';
import 'package:d_editor_example/fixtures.dart';
import 'package:d_editor_example/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('EditorSandboxShell loads spec fixture and opens JSON drawer', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(home: EditorSandboxShell(preset: validFixturePresets.last)),
    );
    await tester.pumpAndSettle();

    expect(find.text('id: doc_placeholder_001'), findsOneWidget);
    expect(find.text('blocks: 2'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey<String>('toggle-json-drawer')));
    await tester.pumpAndSettle();

    expect(find.text('Serialized JSON'), findsOneWidget);
    expect(find.text('Parity OK'), findsOneWidget);
  });

  testWidgets('DEditorWidgetbookApp mounts cleanly', (tester) async {
    await tester.pumpWidget(const DEditorWidgetbookApp());
    await tester.pumpAndSettle();

    expect(find.byType(DEditorWidgetbookApp), findsOneWidget);
  });
}
