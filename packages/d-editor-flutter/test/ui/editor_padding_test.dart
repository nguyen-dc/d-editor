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

      final symmetric = DEditorPadding.symmetric(vertical: 20, horizontal: 12);
      expect(
        symmetric.resolveForWidth(800),
        equals(const EdgeInsets.symmetric(vertical: 20, horizontal: 12)),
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
        'DEditorView and DEditorViewer apply matching $label padding',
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

          final editorPadding = tester.widget<Padding>(
            find.byKey(const ValueKey<String>('d-editor-padding')),
          );
          final viewerPadding = tester.widget<Padding>(
            find.byKey(const ValueKey<String>('d-editor-viewer-padding')),
          );

          expect(editorPadding.padding, equals(expected));
          expect(viewerPadding.padding, equals(expected));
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
                  // Wide viewport (1440px) but narrow 420px container!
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

        expect(
          tester
              .widget<Padding>(
                find.byKey(const ValueKey<String>('d-editor-padding')),
              )
              .padding,
          equals(defaultEditorPaddingCompact),
        );
        expect(
          tester
              .widget<Padding>(
                find.byKey(const ValueKey<String>('d-editor-viewer-padding')),
              )
              .padding,
          equals(defaultEditorPaddingCompact),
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

      expect(
        tester
            .widget<Padding>(
              find.byKey(const ValueKey<String>('d-editor-padding')),
            )
            .padding,
        equals(defaultEditorPaddingExtraWide),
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
                padding: DEditorPadding.symmetric(vertical: 10, horizontal: 18),
              ),
            ],
          ),
        );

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
          equals(const EdgeInsets.symmetric(vertical: 10, horizontal: 18)),
        );

        const customResponsive = DEditorPadding.responsive(
          compact: EdgeInsets.all(8),
          medium: EdgeInsets.all(16),
          wide: EdgeInsets.all(32),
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

        expect(
          tester
              .widget<Padding>(
                find.byKey(const ValueKey<String>('d-editor-padding')),
              )
              .padding,
          equals(const EdgeInsets.all(64)),
        );
      },
    );
  });
}
