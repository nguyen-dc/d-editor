import 'package:d_editor/d_editor.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

class _EditorTestHost extends StatefulWidget {
  const _EditorTestHost({required this.initialDocument});

  final DocumentEnvelopeV1 initialDocument;

  @override
  State<_EditorTestHost> createState() => _EditorTestHostState();
}

class _EditorTestHostState extends State<_EditorTestHost> {
  late DocumentEnvelopeV1 _doc;

  @override
  void initState() {
    super.initState();
    _doc = widget.initialDocument;
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(
          child: Column(
            children: <Widget>[
              GestureDetector(
                key: const ValueKey<String>('outside-tap-target'),
                behavior: HitTestBehavior.opaque,
                onTap: () {},
                child: const SizedBox(
                  height: 32,
                  width: double.infinity,
                ),
              ),
              DEditorView(
                document: _doc,
                onChanged: (next) => setState(() => _doc = next),
              ),
              const Divider(),
              DEditorViewer(document: _doc),
            ],
          ),
        ),
      ),
    );
  }
}

void main() {
  group('DEditorView widget (edit mode)', () {
    testWidgets('mounts with a valid empty document envelope', (tester) async {
      final doc = createEmptyDocument('doc_widget_001');

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: DEditorView(document: doc),
          ),
        ),
      );

      expect(
        find.byKey(const ValueKey<String>('d-editor-doc_widget_001')),
        findsOneWidget,
      );
      expect(
        find.bySemanticsLabel('d-editor:doc_widget_001'),
        findsOneWidget,
      );
      expect(
        find.byKey(const ValueKey<String>('d-editor-insert-trigger-0')),
        findsOneWidget,
      );
    });

    testWidgets(
      'shows only content when unfocused and floats top-left menu bar only while focused',
      (tester) async {
        var initial = createEmptyDocument('doc_focus_bar');
        initial = insertBlock(initial, createTitleBlock('blk_001', 'Hello'));

        await tester.pumpWidget(_EditorTestHost(initialDocument: initial));
        await tester.pumpAndSettle();

        // Unfocused: only content is shown, floating menu bar is hidden
        expect(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
          findsOneWidget,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_001')),
          findsNothing,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-type-blk_001')),
          findsNothing,
        );

        // Focus block: floating menu bar appears above top-left of the component
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
        );
        await tester.pumpAndSettle();

        final menuFinder = find.byKey(
          const ValueKey<String>('d-editor-floating-menu-blk_001'),
        );
        final blockFinder = find.byKey(
          const ValueKey<String>('d-editor-block-blk_001'),
        );
        expect(menuFinder, findsOneWidget);

        final menuRect = tester.getRect(menuFinder);
        final blockRect = tester.getRect(blockFinder);
        expect(menuRect.left, closeTo(blockRect.left, 1.0));
        expect(menuRect.bottom, lessThanOrEqualTo(blockRect.top));

        // Tap outside: floating menu bar hides again
        await tester.tap(
          find.byKey(const ValueKey<String>('outside-tap-target')),
        );
        await tester.pumpAndSettle();
        expect(menuFinder, findsNothing);
      },
    );

    testWidgets(
      'inserts components at top, between, and bottom, edits text, and switches variants from floating menu bar',
      (tester) async {
        final initial = createEmptyDocument('doc_interactive');

        await tester.pumpWidget(_EditorTestHost(initialDocument: initial));

        // 1. Insert first component (Title) at index 0
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-insert-trigger-0')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-picker-0-title')),
        );
        await tester.pumpAndSettle();

        await tester.enterText(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
          'My Document Title',
        );
        await tester.pumpAndSettle();

        // 2. Insert Plain text at bottom (index 1)
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-insert-trigger-1')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-picker-1-text')),
        );
        await tester.pumpAndSettle();

        await tester.enterText(
          find.byKey(const ValueKey<String>('d-editor-input-blk_002')),
          'Bottom body text',
        );
        await tester.pumpAndSettle();

        // 3. Insert Heading 2 between Title and Plain text (index 1)
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-insert-trigger-1')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-picker-1-heading2')),
        );
        await tester.pumpAndSettle();

        await tester.enterText(
          find.byKey(const ValueKey<String>('d-editor-input-blk_003')),
          'Middle Section',
        );
        await tester.pumpAndSettle();

        // Floating menu bar is visible on the focused block (blk_003)
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_003')),
          findsOneWidget,
        );

        // 4. Switch Middle Section from Heading 2 -> Heading 1 via floating menu bar
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-type-blk_003')),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('Heading 1').last);
        await tester.pumpAndSettle();

        // Confirm read-only viewer reflects all edited & converted blocks
        final viewerFinder = find.byType(DEditorViewer);
        expect(
          find.descendant(
            of: viewerFinder,
            matching: find.text('My Document Title'),
          ),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: viewerFinder,
            matching: find.text('Middle Section'),
          ),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: viewerFinder,
            matching: find.text('Bottom body text'),
          ),
          findsOneWidget,
        );
      },
    );
  });
}
