import 'package:d_editor/d_editor.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

DocumentEnvelopeV1 _buildSampleDoc() {
  var doc = createEmptyDocument('doc_padding_test');
  doc = insertBlock(doc, createHeadingBlock('blk_1', 1, 'Responsive Title'));
  doc = insertBlock(doc, createTextBlock('blk_2', 'Body paragraph.'));
  return doc;
}

void main() {
  group('DEditorPadding unit behavior', () {
    test('resolves built-in balanced defaults across all four width tiers', () {
      const padding = DEditorPadding.defaults;
      expect(padding.isResponsive, isTrue);

      expect(
        defaultEditorPaddingCompact,
        equals(const EdgeInsets.symmetric(vertical: 16, horizontal: 32)),
      );
      expect(
        defaultEditorPaddingMedium,
        equals(const EdgeInsets.symmetric(vertical: 24, horizontal: 40)),
      );
      expect(
        defaultEditorPaddingWide,
        equals(const EdgeInsets.symmetric(vertical: 32, horizontal: 64)),
      );
      expect(
        defaultEditorPaddingExtraWide,
        equals(const EdgeInsets.symmetric(vertical: 40, horizontal: 112)),
      );

      // Compact (< 640)
      expect(padding.resolveForWidth(320), equals(defaultEditorPaddingCompact));
      expect(
        padding.resolveForWidth(639.9),
        equals(defaultEditorPaddingCompact),
      );

      // Medium (640..959.9)
      expect(padding.resolveForWidth(640), equals(defaultEditorPaddingMedium));
      expect(
        padding.resolveForWidth(959.9),
        equals(defaultEditorPaddingMedium),
      );

      // Wide (960..1299.9)
      expect(padding.resolveForWidth(960), equals(defaultEditorPaddingWide));
      expect(padding.resolveForWidth(1299.9), equals(defaultEditorPaddingWide));

      // Extra-wide (>= 1300)
      expect(
        padding.resolveForWidth(1300),
        equals(defaultEditorPaddingExtraWide),
      );
      expect(
        padding.resolveForWidth(1600),
        equals(defaultEditorPaddingExtraWide),
      );
    });

    test('supports fixed constructors, zero, copyWith, and value equality', () {
      expect(DEditorPadding.zero.isResponsive, isFalse);
      expect(
        DEditorPadding.zero.resolveForWidth(1500),
        equals(EdgeInsets.zero),
      );

      final all16 = DEditorPadding.all(16);
      expect(all16.isResponsive, isFalse);
      expect(all16.resolveForWidth(400), equals(const EdgeInsets.all(16)));
      expect(all16.resolveForWidth(1400), equals(const EdgeInsets.all(16)));

      final symmetric = DEditorPadding.symmetric(vertical: 20, horizontal: 36);
      expect(
        symmetric.resolveForWidth(800),
        equals(const EdgeInsets.symmetric(vertical: 20, horizontal: 36)),
      );

      final only = DEditorPadding.only(left: 4, top: 8, right: 12, bottom: 16);
      expect(
        only.resolveForWidth(1000),
        equals(const EdgeInsets.only(left: 4, top: 8, right: 12, bottom: 16)),
      );

      final custom = DEditorPadding.defaults.copyWith(
        extraWide: const EdgeInsets.symmetric(vertical: 48, horizontal: 120),
        extraWideBreakpoint: 1400,
      );
      expect(custom.resolveForWidth(1300), equals(defaultEditorPaddingWide));
      expect(
        custom.resolveForWidth(1400),
        equals(const EdgeInsets.symmetric(vertical: 48, horizontal: 120)),
      );
      expect(
        custom,
        equals(
          const DEditorPadding.responsive(
            extraWide: EdgeInsets.symmetric(vertical: 48, horizontal: 120),
            extraWideBreakpoint: 1400,
          ),
        ),
      );
      expect(
        custom.hashCode,
        equals(
          const DEditorPadding.responsive(
            extraWide: EdgeInsets.symmetric(vertical: 48, horizontal: 120),
            extraWideBreakpoint: 1400,
          ).hashCode,
        ),
      );
    });
  });

  group('DEditorView & DEditorViewer responsive container padding', () {
    Future<void> pumpAtWidth(
      WidgetTester tester, {
      required double width,
      required Widget child,
    }) async {
      await tester.binding.setSurfaceSize(Size(width, 800));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: Align(
                alignment: Alignment.topLeft,
                child: SizedBox(width: width, child: child),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    for (final (label, width, expected) in <(String, double, EdgeInsets)>[
      ('compact (< 640px)', 400, defaultEditorPaddingCompact),
      ('medium (640–959px)', 720, defaultEditorPaddingMedium),
      ('wide (960–1299px)', 1100, defaultEditorPaddingWide),
      ('extraWide (>= 1300px)', 1400, defaultEditorPaddingExtraWide),
    ]) {
      testWidgets(
        'DEditorView and DEditorViewer align block content identically at $label while floating edit buttons over horizontal padding',
        (tester) async {
          final doc = _buildSampleDoc();

          await pumpAtWidth(
            tester,
            width: width,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                DEditorView(document: doc, onChanged: (_) {}),
                DEditorViewer(document: doc),
              ],
            ),
          );

          final editorRect = tester.getRect(find.byType(DEditorView));
          final viewerRect = tester.getRect(find.byType(DEditorViewer));
          final editBlockRect = tester.getRect(
            find.byKey(const ValueKey<String>('d-editor-block-blk_1')),
          );
          final viewerBlockRect = tester.getRect(
            find.byKey(const ValueKey<String>('d-editor-viewer-block-blk_1')),
          );
          final handleRect = tester.getRect(
            find.byKey(const ValueKey<String>('d-editor-drag-handle-blk_1')),
          );
          final deleteRect = tester.getRect(
            find.byKey(const ValueKey<String>('d-editor-remove-blk_1')),
          );

          final editorVerticalPadding = tester.widget<Padding>(
            find.byKey(const ValueKey<String>('d-editor-padding')),
          );
          final viewerVerticalPadding = tester.widget<Padding>(
            find.byKey(const ValueKey<String>('d-editor-viewer-padding')),
          );

          expect(
            editorVerticalPadding.padding,
            equals(EdgeInsets.only(top: expected.top, bottom: expected.bottom)),
          );
          expect(
            viewerVerticalPadding.padding,
            equals(EdgeInsets.only(top: expected.top, bottom: expected.bottom)),
          );

          // First block has zero own top padding, so it starts exactly at the editor's outer top padding
          expect(
            editBlockRect.top - editorRect.top,
            closeTo(expected.top, 0.1),
          );
          expect(
            viewerBlockRect.top - viewerRect.top,
            closeTo(expected.top, 0.1),
          );

          // Content fills the full padded width identically across Edit & Read-Only
          expect(
            editBlockRect.left - editorRect.left,
            closeTo(expected.left, 0.1),
          );
          expect(
            editorRect.right - editBlockRect.right,
            closeTo(expected.right, 0.1),
          );
          expect(
            viewerBlockRect.left - viewerRect.left,
            closeTo(expected.left, 0.1),
          );
          expect(
            viewerRect.right - viewerBlockRect.right,
            closeTo(expected.right, 0.1),
          );
          expect(editBlockRect.left, closeTo(viewerBlockRect.left, 0.1));
          expect(editBlockRect.right, closeTo(viewerBlockRect.right, 0.1));

          // 6-dot and Delete buttons float inside the horizontal padding gutters
          expect(handleRect.left, greaterThanOrEqualTo(editorRect.left));
          expect(handleRect.right, lessThanOrEqualTo(editBlockRect.left));
          expect(deleteRect.left, greaterThanOrEqualTo(editBlockRect.right));
          expect(deleteRect.right, lessThanOrEqualTo(editorRect.right));
        },
      );
    }

    testWidgets(
      'adapts to parent container width rather than viewport width alone',
      (tester) async {
        final doc = _buildSampleDoc();
        await tester.binding.setSurfaceSize(const Size(1440, 800));
        addTearDown(() => tester.binding.setSurfaceSize(null));

        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: SingleChildScrollView(
                child: Align(
                  alignment: Alignment.topLeft,
                  // Wide viewport (1440px) but narrow 420px container
                  child: SizedBox(
                    width: 420,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        DEditorView(document: doc, onChanged: (_) {}),
                        DEditorViewer(document: doc),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        final editorRect = tester.getRect(find.byType(DEditorView));
        final viewerRect = tester.getRect(find.byType(DEditorViewer));
        final editBlockRect = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_1')),
        );
        final viewerBlockRect = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-viewer-block-blk_1')),
        );
        expect(
          editBlockRect.left - editorRect.left,
          closeTo(defaultEditorPaddingCompact.left, 0.1),
        );
        expect(
          editorRect.right - editBlockRect.right,
          closeTo(defaultEditorPaddingCompact.right, 0.1),
        );
        expect(
          viewerBlockRect.left - viewerRect.left,
          closeTo(defaultEditorPaddingCompact.left, 0.1),
        );
        expect(
          viewerRect.right - viewerBlockRect.right,
          closeTo(defaultEditorPaddingCompact.right, 0.1),
        );
      },
    );

    testWidgets('applies responsive padding to empty DEditorView canvas too', (
      tester,
    ) async {
      final emptyDoc = createEmptyDocument('doc_empty_pad');

      await pumpAtWidth(
        tester,
        width: 1360,
        child: DEditorView(document: emptyDoc, onChanged: (_) {}),
      );

      final editorRect = tester.getRect(find.byType(DEditorView));
      final emptyRect = tester.getRect(
        find.byKey(const ValueKey<String>('d-editor-empty')),
      );
      expect(
        emptyRect.top - editorRect.top,
        closeTo(defaultEditorPaddingExtraWide.top, 0.1),
      );
      expect(
        emptyRect.left - editorRect.left,
        closeTo(defaultEditorPaddingExtraWide.left, 0.1),
      );
      expect(
        editorRect.right - emptyRect.right,
        closeTo(defaultEditorPaddingExtraWide.right, 0.1),
      );
    });

    testWidgets(
      'supports DEditorPadding.zero, fixed, and custom responsive overrides',
      (tester) async {
        final doc = _buildSampleDoc();

        await pumpAtWidth(
          tester,
          width: 1360,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              DEditorView(
                document: doc,
                padding: DEditorPadding.zero,
                onChanged: (_) {},
              ),
              DEditorViewer(
                document: doc,
                padding: DEditorPadding.symmetric(vertical: 10, horizontal: 36),
              ),
            ],
          ),
        );

        final editorRect = tester.getRect(find.byType(DEditorView));
        final viewerRect = tester.getRect(find.byType(DEditorViewer));
        final editBlockRect = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_1')),
        );
        final viewerBlockRect = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-viewer-block-blk_1')),
        );
        expect(editBlockRect.left - editorRect.left, closeTo(0.0, 0.1));
        expect(editorRect.right - editBlockRect.right, closeTo(0.0, 0.1));
        expect(viewerBlockRect.left - viewerRect.left, closeTo(36.0, 0.1));
        expect(viewerRect.right - viewerBlockRect.right, closeTo(36.0, 0.1));
        expect(
          tester
              .widget<Padding>(
                find.byKey(const ValueKey<String>('d-editor-padding')),
              )
              .padding,
          equals(EdgeInsets.zero),
        );
        expect(
          tester
              .widget<Padding>(
                find.byKey(const ValueKey<String>('d-editor-viewer-padding')),
              )
              .padding,
          equals(const EdgeInsets.only(top: 10, bottom: 10)),
        );

        const customResponsive = DEditorPadding.responsive(
          compact: EdgeInsets.all(28),
          medium: EdgeInsets.all(36),
          wide: EdgeInsets.all(48),
          extraWide: EdgeInsets.all(64),
          mediumBreakpoint: 500,
          wideBreakpoint: 800,
          extraWideBreakpoint: 1200,
        );

        await pumpAtWidth(
          tester,
          width: 1250,
          child: DEditorView(
            document: doc,
            padding: customResponsive,
            onChanged: (_) {},
          ),
        );

        final customEditorRect = tester.getRect(find.byType(DEditorView));
        final customBlockRect = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_1')),
        );
        expect(
          customBlockRect.left - customEditorRect.left,
          closeTo(64.0, 0.1),
        );
        expect(
          customEditorRect.right - customBlockRect.right,
          closeTo(64.0, 0.1),
        );
        expect(
          tester
              .widget<Padding>(
                find.byKey(const ValueKey<String>('d-editor-padding')),
              )
              .padding,
          equals(const EdgeInsets.only(top: 64, bottom: 64)),
        );
      },
    );
  });
}
