import 'dart:convert';

import 'package:d_editor/d_editor.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

const String _testPngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const String _testPngDataUri = 'data:image/png;base64,$_testPngBase64';

class _EditorTestHost extends StatefulWidget {
  const _EditorTestHost({
    required this.initialDocument,
    this.imageConfig,
    this.clipboardConfig,
    this.historyConfig,
    this.historyController,
    this.scrollController,
    this.platform,
    this.onDocChanged,
    super.key,
  });

  final DocumentEnvelopeV1 initialDocument;
  final DEditorImageConfig? imageConfig;
  final DEditorClipboardConfig? clipboardConfig;
  final DEditorHistoryConfig? historyConfig;
  final DEditorHistoryController? historyController;
  final ScrollController? scrollController;
  final TargetPlatform? platform;
  final ValueChanged<DocumentEnvelopeV1>? onDocChanged;

  @override
  State<_EditorTestHost> createState() => _EditorTestHostState();
}

class _EditorTestHostState extends State<_EditorTestHost> {
  late DocumentEnvelopeV1 _doc;

  void replaceDocumentExternally(DocumentEnvelopeV1 nextDoc) {
    setState(() => _doc = nextDoc);
  }

  @override
  void initState() {
    super.initState();
    _doc = widget.initialDocument;
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      theme: widget.platform == null
          ? null
          : ThemeData(platform: widget.platform),
      home: Scaffold(
        body: SingleChildScrollView(
          key: const ValueKey<String>('editor-scroll-view'),
          controller: widget.scrollController,
          physics: const AlwaysScrollableScrollPhysics(),
          child: Column(
            children: <Widget>[
              GestureDetector(
                key: const ValueKey<String>('outside-tap-target'),
                behavior: HitTestBehavior.opaque,
                onTap: () {},
                child: const SizedBox(height: 32, width: double.infinity),
              ),
              const SizedBox(height: 56),
              DEditorView(
                document: _doc,
                imageConfig: widget.imageConfig,
                clipboardConfig: widget.clipboardConfig,
                historyConfig: widget.historyConfig,
                historyController: widget.historyController,
                onChanged: (next) {
                  setState(() => _doc = next);
                  widget.onDocChanged?.call(next);
                },
              ),
              const Divider(),
              DEditorViewer(document: _doc),
              const SizedBox(height: 600),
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
          home: Scaffold(body: DEditorView(document: doc)),
        ),
      );

      expect(
        find.byKey(const ValueKey<String>('d-editor-doc_widget_001')),
        findsOneWidget,
      );
      expect(find.bySemanticsLabel('d-editor:doc_widget_001'), findsOneWidget);
      expect(
        find.byKey(const ValueKey<String>('d-editor-insert-trigger-0')),
        findsOneWidget,
      );
    });

    testWidgets(
      'shows only content when unfocused, reveals 6-dot button on focus, and toggles top-left floating menu via the 6-dot button',
      (tester) async {
        var initial = createEmptyDocument('doc_focus_bar');
        initial = insertBlock(
          initial,
          createHeadingBlock('blk_001', 1, 'Hello'),
        );
        initial = insertBlock(initial, createTextBlock('blk_002', 'Second'));

        await tester.pumpWidget(_EditorTestHost(initialDocument: initial));
        await tester.pumpAndSettle();

        final menuFinder1 = find.byKey(
          const ValueKey<String>('d-editor-floating-menu-blk_001'),
        );
        final menuFinder2 = find.byKey(
          const ValueKey<String>('d-editor-floating-menu-blk_002'),
        );
        final handleFinder1 = find.byKey(
          const ValueKey<String>('d-editor-drag-handle-blk_001'),
        );
        final handleFinder2 = find.byKey(
          const ValueKey<String>('d-editor-drag-handle-blk_002'),
        );
        final blockFinder1 = find.byKey(
          const ValueKey<String>('d-editor-block-blk_001'),
        );

        double handleOpacity(String blockId) {
          final widget = tester.widget<AnimatedOpacity>(
            find.byKey(
              ValueKey<String>('d-editor-drag-handle-opacity-$blockId'),
            ),
          );
          return widget.opacity;
        }

        // Unfocused: only content is shown, floating menu bar and 6-dot button are hidden
        expect(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
          findsOneWidget,
        );
        expect(menuFinder1, findsNothing);
        expect(
          find.byKey(const ValueKey<String>('d-editor-type-blk_001')),
          findsNothing,
        );
        expect(handleOpacity('blk_001'), equals(0.0));

        // Focusing block reveals 6-dot button without opening the main floating menu
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
        );
        await tester.pumpAndSettle();
        expect(handleOpacity('blk_001'), equals(1.0));
        expect(menuFinder1, findsNothing);

        // Tapping the 6-dot button opens the floating menu bar above top-left of the component
        await tester.tap(handleFinder1);
        await tester.pumpAndSettle();
        expect(menuFinder1, findsOneWidget);

        final menuRect = tester.getRect(menuFinder1);
        final blockRect = tester.getRect(blockFinder1);
        expect(menuRect.left, closeTo(blockRect.left, 1.0));
        expect(menuRect.bottom, lessThanOrEqualTo(blockRect.top));

        // Move up/down controls are removed and Delete lives on the right of the component (not in the floating menu)
        expect(
          find.byKey(const ValueKey<String>('d-editor-move-up-blk_001')),
          findsNothing,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-move-down-blk_001')),
          findsNothing,
        );
        expect(
          find.descendant(
            of: menuFinder1,
            matching: find.byKey(
              const ValueKey<String>('d-editor-remove-blk_001'),
            ),
          ),
          findsNothing,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-remove-blk_001')),
          findsOneWidget,
        );

        // Tapping the same 6-dot button again hides the floating menu bar
        await tester.tap(handleFinder1);
        await tester.pumpAndSettle();
        expect(menuFinder1, findsNothing);

        // Tapping block 1's 6-dot button opens it, then tapping block 2's 6-dot button switches menus
        await tester.tap(handleFinder1);
        await tester.pumpAndSettle();
        expect(menuFinder1, findsOneWidget);
        expect(menuFinder2, findsNothing);

        await tester.tap(handleFinder2);
        await tester.pumpAndSettle();
        expect(menuFinder1, findsNothing);
        expect(menuFinder2, findsOneWidget);

        // Tap outside: floating menu bar hides again
        await tester.tap(
          find.byKey(const ValueKey<String>('outside-tap-target')),
        );
        await tester.pumpAndSettle();
        expect(menuFinder2, findsNothing);
      },
    );

    testWidgets(
      'inserts components at top, between, and bottom, edits text, and switches variants from floating menu bar',
      (tester) async {
        final scrollController = ScrollController();
        addTearDown(scrollController.dispose);
        final initial = createEmptyDocument('doc_interactive');

        await tester.pumpWidget(
          _EditorTestHost(
            initialDocument: initial,
            scrollController: scrollController,
          ),
        );

        // 1. Insert first component (Heading 1) at index 0 (empty-state CTA is always visible)
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-insert-trigger-0')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-picker-0-heading1')),
        );
        await tester.pumpAndSettle();

        await tester.enterText(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
          'My Document Heading',
        );
        await tester.pumpAndSettle();

        // Scroll slightly on mobile to reveal top/bottom insert slots
        scrollController.jumpTo(12);
        await tester.pump(const Duration(milliseconds: 200));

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

        // Scroll slightly on mobile to reveal between insert slot
        scrollController.jumpTo(24);
        await tester.pump(const Duration(milliseconds: 200));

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

        // Floating menu bar stays hidden until opened via the 6-dot button
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_003')),
          findsNothing,
        );
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-drag-handle-blk_003')),
        );
        await tester.pumpAndSettle();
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
            matching: find.text('My Document Heading'),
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

        // Let any pending 1-second scroll-hide timer finish cleanly
        await tester.pump(const Duration(seconds: 2));
      },
    );

    testWidgets(
      'compact top/between/bottom insert slots take 0px in layout, match viewer block spacing, and on mobile show only while scrolling and hide 1s after scroll stops',
      (tester) async {
        final scrollController = ScrollController();
        addTearDown(scrollController.dispose);

        var initial = createEmptyDocument('doc_0px_mobile_scroll');
        initial = insertBlock(
          initial,
          createHeadingBlock('blk_001', 1, 'First'),
        );
        initial = insertBlock(initial, createTextBlock('blk_002', 'Second'));

        await tester.pumpWidget(
          _EditorTestHost(
            initialDocument: initial,
            scrollController: scrollController,
            platform: TargetPlatform.iOS,
          ),
        );
        await tester.pumpAndSettle();

        // Top (0), between (1), and bottom (2) slots occupy 0px in layout
        for (final slotIndex in <int>[0, 1, 2]) {
          final slotSize = tester.getSize(
            find.byKey(ValueKey<String>('d-editor-insert-slot-$slotIndex')),
          );
          expect(slotSize.height, equals(0.0));

          final slotRect = tester.getRect(
            find.byKey(ValueKey<String>('d-editor-insert-slot-$slotIndex')),
          );
          final triggerRect = tester.getRect(
            find.byKey(ValueKey<String>('d-editor-insert-trigger-$slotIndex')),
          );
          // Floating trigger pill is centered vertically on the zero-height anchor
          expect(triggerRect.height, greaterThan(0.0));
          expect(triggerRect.center.dy, closeTo(slotRect.center.dy, 0.5));
        }

        // Spacing between consecutive blocks in Edit mode matches Viewer mode exactly (14px)
        final editBlock1 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_001')),
        );
        final editBlock2 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_002')),
        );
        final viewerBlock1 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-viewer-block-blk_001')),
        );
        final viewerBlock2 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-viewer-block-blk_002')),
        );
        expect(
          editBlock2.top - editBlock1.bottom,
          closeTo(viewerBlock2.top - viewerBlock1.bottom, 0.1),
        );
        expect(editBlock2.top - editBlock1.bottom, closeTo(14.0, 0.1));

        double slotOpacity(int slotIndex) {
          final widget = tester.widget<AnimatedOpacity>(
            find.byKey(ValueKey<String>('d-editor-insert-opacity-$slotIndex')),
          );
          return widget.opacity;
        }

        // Hidden by default on mobile before scrolling
        expect(slotOpacity(0), equals(0.0));
        expect(slotOpacity(1), equals(0.0));
        expect(slotOpacity(2), equals(0.0));

        // Start dragging to scroll slowly so releasing stops without ballistic fling
        final gesture = await tester.startGesture(const Offset(200, 300));
        await gesture.moveBy(const Offset(0, -60));
        await tester.pump(const Duration(milliseconds: 200));
        expect(slotOpacity(0), equals(1.0));
        expect(slotOpacity(1), equals(1.0));
        expect(slotOpacity(2), equals(1.0));

        // Release finger so scrolling stops
        await gesture.up();
        await tester.pump();

        // Still visible before 1 full second has elapsed
        await tester.pump(const Duration(milliseconds: 700));
        expect(slotOpacity(1), equals(1.0));

        // Hidden 1 second after scrolling stops
        await tester.pump(const Duration(milliseconds: 400));
        expect(slotOpacity(0), equals(0.0));
        expect(slotOpacity(1), equals(0.0));
        expect(slotOpacity(2), equals(0.0));
        await tester.pumpAndSettle();
      },
    );

    testWidgets(
      'inserts an image block, chooses and uploads via callbacks, edits alt in floating menu, and reflects in read-only viewer',
      (tester) async {
        final pngBytes = base64Decode(_testPngBase64);
        var uploadCalls = 0;

        final imageConfig = DEditorImageConfig(
          onPickImage: (_) async => DEditorPickedImage(
            bytes: pngBytes,
            fileName: 'sample.png',
            mimeType: 'image/png',
          ),
          onUploadImage: (picked, {required blockId, onProgress}) async {
            uploadCalls += 1;
            onProgress?.call(0.5);
            onProgress?.call(1.0);
            return const DEditorImageUploadResult(
              src: _testPngDataUri,
              alt: 'Auto alt',
            );
          },
        );

        await tester.pumpWidget(
          _EditorTestHost(
            initialDocument: createEmptyDocument('doc_img_upload'),
            imageConfig: imageConfig,
          ),
        );

        // Insert Image block at index 0
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-insert-trigger-0')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-picker-0-image')),
        );
        await tester.pumpAndSettle();

        // Newly inserted image block keeps floating menu hidden until opened via 6-dot button
        final menuFinder = find.byKey(
          const ValueKey<String>('d-editor-floating-menu-blk_001'),
        );
        final blockFinder = find.byKey(
          const ValueKey<String>('d-editor-block-blk_001'),
        );
        expect(menuFinder, findsNothing);
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-drag-handle-blk_001')),
        );
        await tester.pumpAndSettle();
        expect(menuFinder, findsOneWidget);
        expect(
          find.byKey(
            const ValueKey<String>('d-editor-image-placeholder-blk_001'),
          ),
          findsOneWidget,
        );

        final menuRect = tester.getRect(menuFinder);
        final blockRect = tester.getRect(blockFinder);
        expect(menuRect.left, closeTo(blockRect.left, 1.0));
        expect(menuRect.bottom, lessThanOrEqualTo(blockRect.top));

        // Move up/down controls are removed and Delete lives on the right of the component (not in the floating menu)
        expect(
          find.byKey(const ValueKey<String>('d-editor-move-up-blk_001')),
          findsNothing,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-move-down-blk_001')),
          findsNothing,
        );
        expect(
          find.descendant(
            of: menuFinder,
            matching: find.byKey(
              const ValueKey<String>('d-editor-remove-blk_001'),
            ),
          ),
          findsNothing,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-remove-blk_001')),
          findsOneWidget,
        );

        // Upload image via floating menu bar button
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-image-upload-blk_001')),
        );
        await tester.pumpAndSettle();

        expect(uploadCalls, equals(1));
        expect(
          find.byKey(const ValueKey<String>('d-editor-image-preview-blk_001')),
          findsOneWidget,
        );

        // Edit alt text inside floating menu bar
        await tester.enterText(
          find.byKey(const ValueKey<String>('d-editor-image-alt-blk_001')),
          'Uploaded alpine photo',
        );
        await tester.pumpAndSettle();

        // Edit inline caption beneath the focused image
        await tester.enterText(
          find.byKey(const ValueKey<String>('d-editor-image-caption-blk_001')),
          'Sunrise over the ridge',
        );
        await tester.pumpAndSettle();

        // Read-only viewer displays the uploaded image and caption without editing controls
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

        // Tapping outside hides the floating menu bar and caption input while keeping caption text visible
        await tester.tap(
          find.byKey(const ValueKey<String>('outside-tap-target')),
        );
        await tester.pumpAndSettle();
        expect(menuFinder, findsNothing);
        expect(
          find.byKey(const ValueKey<String>('d-editor-image-caption-blk_001')),
          findsNothing,
        );
        expect(
          find.byKey(
            const ValueKey<String>('d-editor-image-caption-text-blk_001'),
          ),
          findsOneWidget,
        );
      },
    );

    testWidgets('shows upload error and allows retry', (tester) async {
      final pngBytes = base64Decode(_testPngBase64);
      var attempts = 0;

      final imageConfig = DEditorImageConfig(
        onPickImage: (_) async => DEditorPickedImage(
          bytes: pngBytes,
          fileName: 'retry.png',
          mimeType: 'image/png',
        ),
        onUploadImage: (picked, {required blockId, onProgress}) async {
          attempts += 1;
          if (attempts == 1) {
            throw Exception('Network error');
          }
          return const DEditorImageUploadResult(src: _testPngDataUri);
        },
      );

      var initial = createEmptyDocument('doc_img_retry');
      initial = insertBlock(initial, createImageBlock('blk_001'));

      await tester.pumpWidget(
        _EditorTestHost(initialDocument: initial, imageConfig: imageConfig),
      );
      await tester.pumpAndSettle();

      await tester.tap(
        find.byKey(const ValueKey<String>('d-editor-image-choose-blk_001')),
      );
      await tester.pumpAndSettle();

      expect(
        find.byKey(const ValueKey<String>('d-editor-image-error-blk_001')),
        findsOneWidget,
      );
      expect(find.textContaining('Network error'), findsOneWidget);

      await tester.tap(
        find.byKey(const ValueKey<String>('d-editor-image-retry-blk_001')),
      );
      await tester.pumpAndSettle();

      expect(attempts, equals(2));
      expect(
        find.byKey(const ValueKey<String>('d-editor-image-error-blk_001')),
        findsNothing,
      );
      expect(
        find.byKey(const ValueKey<String>('d-editor-image-preview-blk_001')),
        findsOneWidget,
      );
    });

    testWidgets(
      'inserts an image block, chooses and uploads via callbacks, edits alt in floating menu, and reflects in read-only viewer',
      (tester) async {
        final pngBytes = base64Decode(_testPngBase64);
        var uploadCalls = 0;

        final imageConfig = DEditorImageConfig(
          onPickImage: (_) async => DEditorPickedImage(
            bytes: pngBytes,
            fileName: 'sample.png',
            mimeType: 'image/png',
          ),
          onUploadImage: (picked, {required blockId, onProgress}) async {
            uploadCalls += 1;
            onProgress?.call(0.5);
            onProgress?.call(1.0);
            return const DEditorImageUploadResult(
              src: _testPngDataUri,
              alt: 'Auto alt',
            );
          },
        );

        await tester.pumpWidget(
          _EditorTestHost(
            initialDocument: createEmptyDocument('doc_img_upload'),
            imageConfig: imageConfig,
          ),
        );

        // Insert Image block at index 0
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-insert-trigger-0')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-picker-0-image')),
        );
        await tester.pumpAndSettle();

        // Newly inserted image block keeps floating menu hidden until opened via 6-dot button
        final menuFinder = find.byKey(
          const ValueKey<String>('d-editor-floating-menu-blk_001'),
        );
        final blockFinder = find.byKey(
          const ValueKey<String>('d-editor-block-blk_001'),
        );
        expect(menuFinder, findsNothing);
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-drag-handle-blk_001')),
        );
        await tester.pumpAndSettle();
        expect(menuFinder, findsOneWidget);
        expect(
          find.byKey(
            const ValueKey<String>('d-editor-image-placeholder-blk_001'),
          ),
          findsOneWidget,
        );

        final menuRect = tester.getRect(menuFinder);
        final blockRect = tester.getRect(blockFinder);
        expect(menuRect.left, closeTo(blockRect.left, 1.0));
        expect(menuRect.bottom, lessThanOrEqualTo(blockRect.top));

        // Move up/down controls are removed and Delete lives on the right of the component (not in the floating menu)
        expect(
          find.byKey(const ValueKey<String>('d-editor-move-up-blk_001')),
          findsNothing,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-move-down-blk_001')),
          findsNothing,
        );
        expect(
          find.descendant(
            of: menuFinder,
            matching: find.byKey(
              const ValueKey<String>('d-editor-remove-blk_001'),
            ),
          ),
          findsNothing,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-remove-blk_001')),
          findsOneWidget,
        );

        // Upload image via floating menu bar button
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-image-upload-blk_001')),
        );
        await tester.pumpAndSettle();

        expect(uploadCalls, equals(1));
        expect(
          find.byKey(const ValueKey<String>('d-editor-image-preview-blk_001')),
          findsOneWidget,
        );

        // Edit alt text inside floating menu bar
        await tester.enterText(
          find.byKey(const ValueKey<String>('d-editor-image-alt-blk_001')),
          'Uploaded alpine photo',
        );
        await tester.pumpAndSettle();

        // Edit inline caption beneath the focused image
        await tester.enterText(
          find.byKey(const ValueKey<String>('d-editor-image-caption-blk_001')),
          'Sunrise over the ridge',
        );
        await tester.pumpAndSettle();

        // Read-only viewer displays the uploaded image and caption without editing controls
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

        // Tapping outside hides the floating menu bar and caption input while keeping caption text visible
        await tester.tap(
          find.byKey(const ValueKey<String>('outside-tap-target')),
        );
        await tester.pumpAndSettle();
        expect(menuFinder, findsNothing);
        expect(
          find.byKey(const ValueKey<String>('d-editor-image-caption-blk_001')),
          findsNothing,
        );
        expect(
          find.byKey(
            const ValueKey<String>('d-editor-image-caption-text-blk_001'),
          ),
          findsOneWidget,
        );
      },
    );

    testWidgets('shows upload error and allows retry', (tester) async {
      final pngBytes = base64Decode(_testPngBase64);
      var attempts = 0;

      final imageConfig = DEditorImageConfig(
        onPickImage: (_) async => DEditorPickedImage(
          bytes: pngBytes,
          fileName: 'retry.png',
          mimeType: 'image/png',
        ),
        onUploadImage: (picked, {required blockId, onProgress}) async {
          attempts += 1;
          if (attempts == 1) {
            throw Exception('Network error');
          }
          return const DEditorImageUploadResult(src: _testPngDataUri);
        },
      );

      var initial = createEmptyDocument('doc_img_retry');
      initial = insertBlock(initial, createImageBlock('blk_001'));

      await tester.pumpWidget(
        _EditorTestHost(initialDocument: initial, imageConfig: imageConfig),
      );
      await tester.pumpAndSettle();

      await tester.tap(
        find.byKey(const ValueKey<String>('d-editor-image-choose-blk_001')),
      );
      await tester.pumpAndSettle();

      expect(
        find.byKey(const ValueKey<String>('d-editor-image-error-blk_001')),
        findsOneWidget,
      );
      expect(find.textContaining('Network error'), findsOneWidget);

      await tester.tap(
        find.byKey(const ValueKey<String>('d-editor-image-retry-blk_001')),
      );
      await tester.pumpAndSettle();

      expect(attempts, equals(2));
      expect(
        find.byKey(const ValueKey<String>('d-editor-image-error-blk_001')),
        findsNothing,
      );
      expect(
        find.byKey(const ValueKey<String>('d-editor-image-preview-blk_001')),
        findsOneWidget,
      );
    });

    testWidgets(
      'detects iPhone HEIC images and runs optional onPrepareImage before uploading',
      (tester) async {
        final heicHeader = Uint8List.fromList(<int>[
          0x00, 0x00, 0x00, 0x18,
          0x66, 0x74, 0x79, 0x70, // ftyp
          0x68, 0x65, 0x69, 0x63, // heic
          0x00, 0x00, 0x00, 0x00,
          0x6d, 0x69, 0x66, 0x31, // mif1
          0x68, 0x65, 0x69, 0x63, // heic
        ]);
        final pngBytes = base64Decode(_testPngBase64);

        expect(isHeicImageBytes(heicHeader), isTrue);
        expect(isHeicImageBytes(pngBytes), isFalse);
        expect(
          isLikelyHeicSrc('https://cdn.example.com/IMG_001.HEIC?v=1'),
          isTrue,
        );
        expect(isLikelyHeicSrc('data:image/heic;base64,AAAA'), isTrue);
        expect(isLikelyHeicSrc('https://cdn.example.com/photo.jpg'), isFalse);

        var prepareCalls = 0;
        String? uploadedFileName;

        final imageConfig = DEditorImageConfig(
          onPickImage: (_) async => DEditorPickedImage(
            bytes: heicHeader,
            fileName: 'IMG_1234.HEIC',
            mimeType: 'image/heic',
          ),
          onPrepareImage: (picked) async {
            prepareCalls += 1;
            expect(isHeicPickedImage(picked), isTrue);
            return DEditorPickedImage(
              bytes: pngBytes,
              fileName: 'IMG_1234.jpg',
              mimeType: 'image/jpeg',
            );
          },
          onUploadImage: (picked, {required blockId, onProgress}) async {
            uploadedFileName = picked.fileName;
            return const DEditorImageUploadResult(src: _testPngDataUri);
          },
        );

        var initial = createEmptyDocument('doc_heic_prepare');
        initial = insertBlock(initial, createImageBlock('blk_001'));

        await tester.pumpWidget(
          _EditorTestHost(initialDocument: initial, imageConfig: imageConfig),
        );
        await tester.pumpAndSettle();

        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-image-choose-blk_001')),
        );
        await tester.pumpAndSettle();

        expect(prepareCalls, equals(1));
        expect(uploadedFileName, equals('IMG_1234.jpg'));
        expect(
          find.byKey(const ValueKey<String>('d-editor-image-preview-blk_001')),
          findsOneWidget,
        );
      },
    );

    testWidgets(
      'shows 6-dot drag handle on left and delete icon on right only on component hover, reorders on drag, and deletes on tap',
      (tester) async {
        var initial = createEmptyDocument('doc_drag_reorder');
        initial = insertBlock(
          initial,
          createHeadingBlock('blk_001', 1, 'First'),
        );
        initial = insertBlock(
          initial,
          createHeadingBlock('blk_002', 2, 'Second'),
        );
        initial = insertBlock(initial, createTextBlock('blk_003', 'Third'));

        await tester.pumpWidget(_EditorTestHost(initialDocument: initial));
        await tester.pumpAndSettle();

        final handle1 = find.byKey(
          const ValueKey<String>('d-editor-drag-handle-blk_001'),
        );
        final handle2 = find.byKey(
          const ValueKey<String>('d-editor-drag-handle-blk_002'),
        );
        final handle3 = find.byKey(
          const ValueKey<String>('d-editor-drag-handle-blk_003'),
        );
        final delete1 = find.byKey(
          const ValueKey<String>('d-editor-remove-blk_001'),
        );
        final block1 = find.byKey(
          const ValueKey<String>('d-editor-block-blk_001'),
        );

        expect(handle1, findsOneWidget);
        expect(handle2, findsOneWidget);
        expect(handle3, findsOneWidget);
        expect(delete1, findsOneWidget);
        expect(find.byIcon(Icons.drag_indicator), findsNWidgets(3));
        expect(find.byIcon(Icons.delete_outline), findsNWidgets(3));

        double handleOpacity(String blockId) {
          final widget = tester.widget<AnimatedOpacity>(
            find.byKey(
              ValueKey<String>('d-editor-drag-handle-opacity-$blockId'),
            ),
          );
          return widget.opacity;
        }

        double deleteOpacity(String blockId) {
          final widget = tester.widget<AnimatedOpacity>(
            find.byKey(ValueKey<String>('d-editor-remove-opacity-$blockId')),
          );
          return widget.opacity;
        }

        // Hidden by default at rest (not hovered)
        expect(handleOpacity('blk_001'), equals(0.0));
        expect(handleOpacity('blk_002'), equals(0.0));
        expect(handleOpacity('blk_003'), equals(0.0));
        expect(deleteOpacity('blk_001'), equals(0.0));
        expect(deleteOpacity('blk_002'), equals(0.0));
        expect(deleteOpacity('blk_003'), equals(0.0));

        // 6-dot handle sits to the left and delete icon sits to the right of the component
        final handle1Rect = tester.getRect(handle1);
        final block1Rect = tester.getRect(block1);
        final delete1Rect = tester.getRect(delete1);
        expect(handle1Rect.right, lessThanOrEqualTo(block1Rect.left));
        expect(delete1Rect.left, greaterThanOrEqualTo(block1Rect.right));

        // Delete icon uses the same color as the 6-dot drag icon
        final handleIcon = tester.widget<Icon>(
          find.descendant(
            of: handle1,
            matching: find.byIcon(Icons.drag_indicator),
          ),
        );
        final deleteIcon = tester.widget<Icon>(
          find.descendant(
            of: delete1,
            matching: find.byIcon(Icons.delete_outline),
          ),
        );
        expect(deleteIcon.color, equals(handleIcon.color));

        // Hovering over blk_001 reveals only blk_001's 6-dot handle and delete icon
        final mouse = await tester.createGesture(kind: PointerDeviceKind.mouse);
        await mouse.addPointer(location: Offset.zero);
        addTearDown(mouse.removePointer);
        await tester.pump();
        await mouse.moveTo(block1Rect.center);
        await tester.pumpAndSettle();

        expect(handleOpacity('blk_001'), equals(1.0));
        expect(handleOpacity('blk_002'), equals(0.0));
        expect(handleOpacity('blk_003'), equals(0.0));
        expect(deleteOpacity('blk_001'), equals(1.0));
        expect(deleteOpacity('blk_002'), equals(0.0));
        expect(deleteOpacity('blk_003'), equals(0.0));

        // Moving pointer away hides both icons again
        await mouse.moveTo(const Offset(0, 0));
        await tester.pumpAndSettle();
        expect(handleOpacity('blk_001'), equals(0.0));
        expect(deleteOpacity('blk_001'), equals(0.0));

        // Read-only viewer has zero drag handles or delete icons
        expect(
          find.descendant(
            of: find.byType(DEditorViewer),
            matching: find.byIcon(Icons.drag_indicator),
          ),
          findsNothing,
        );
        expect(
          find.descendant(
            of: find.byType(DEditorViewer),
            matching: find.byIcon(Icons.delete_outline),
          ),
          findsNothing,
        );

        // Drag first block down past the third block
        MouseCursor handleCursor(Finder handleFinder) {
          final region = tester.widget<MouseRegion>(
            find
                .descendant(
                  of: handleFinder,
                  matching: find.byType(MouseRegion),
                )
                .last,
          );
          return region.cursor;
        }

        expect(handleCursor(handle1), equals(SystemMouseCursors.grab));
        final block3Rect = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_003')),
        );
        final dragDown = await tester.startGesture(handle1Rect.center);
        await tester.pump();
        expect(handleOpacity('blk_001'), equals(1.0));
        expect(handleCursor(handle1), equals(SystemMouseCursors.grabbing));
        await dragDown.moveTo(
          Offset(handle1Rect.center.dx, block3Rect.bottom + 8),
        );
        await tester.pump();

        expect(
          find.byKey(const ValueKey<String>('d-editor-drop-indicator-3')),
          findsOneWidget,
        );

        await dragDown.up();
        await tester.pumpAndSettle();

        // Confirm visual order is now blk_002 -> blk_003 -> blk_001
        final rectAfterDown2 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_002')),
        );
        final rectAfterDown3 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_003')),
        );
        final rectAfterDown1 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_001')),
        );
        expect(rectAfterDown2.top, lessThan(rectAfterDown3.top));
        expect(rectAfterDown3.top, lessThan(rectAfterDown1.top));

        // Confirm read-only viewer reflects the exact reordered sequence
        final viewerRect2 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-viewer-block-blk_002')),
        );
        final viewerRect3 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-viewer-block-blk_003')),
        );
        final viewerRect1 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-viewer-block-blk_001')),
        );
        expect(viewerRect2.top, lessThan(viewerRect3.top));
        expect(viewerRect3.top, lessThan(viewerRect1.top));

        // Drag blk_001 back up above blk_002 (index 0)
        final movedHandle1Rect = tester.getRect(handle1);
        final dragUp = await tester.startGesture(movedHandle1Rect.center);
        await tester.pump();
        await dragUp.moveTo(
          Offset(movedHandle1Rect.center.dx, rectAfterDown2.top - 4),
        );
        await tester.pump();

        expect(
          find.byKey(const ValueKey<String>('d-editor-drop-indicator-0')),
          findsOneWidget,
        );

        await dragUp.up();
        await tester.pumpAndSettle();

        final rectFinal1 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_001')),
        );
        final rectFinal2 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_002')),
        );
        final rectFinal3 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_003')),
        );
        expect(rectFinal1.top, lessThan(rectFinal2.top));
        expect(rectFinal2.top, lessThan(rectFinal3.top));

        // Hover blk_002 and tap its right-side delete icon to remove it
        await mouse.moveTo(rectFinal2.center);
        await tester.pumpAndSettle();
        expect(deleteOpacity('blk_002'), equals(1.0));

        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-remove-blk_002')),
        );
        await tester.pumpAndSettle();

        expect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_002')),
          findsNothing,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-viewer-block-blk_002')),
          findsNothing,
        );
      },
    );

    testWidgets(
      'pressing Enter in a text-type component inserts a Plain text component next to it and focuses it',
      (tester) async {
        var initial = createEmptyDocument('doc_enter_insert');
        initial = insertBlock(
          initial,
          createHeadingBlock('blk_001', 1, 'Heading One'),
        );
        initial = insertBlock(
          initial,
          createHeadingBlock('blk_002', 2, 'Existing Heading'),
        );

        await tester.pumpWidget(_EditorTestHost(initialDocument: initial));
        await tester.pumpAndSettle();

        // Focus Heading 1 (blk_001) and press hardware Enter
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
        );
        await tester.pumpAndSettle();

        await tester.sendKeyEvent(LogicalKeyboardKey.enter);
        await tester.pumpAndSettle();

        // New Plain text block (blk_003) is inserted between blk_001 and blk_002 and focused
        final newInputFinder = find.byKey(
          const ValueKey<String>('d-editor-input-blk_003'),
        );
        expect(newInputFinder, findsOneWidget);
        expect(
          tester.widget<TextField>(newInputFinder).focusNode?.hasFocus,
          isTrue,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_003')),
          findsNothing,
        );
        // Open blk_003's floating menu via 6-dot button to verify its type is Plain text
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-drag-handle-blk_003')),
        );
        await tester.pumpAndSettle();
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_003')),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: find.byKey(const ValueKey<String>('d-editor-type-blk_003')),
            matching: find.text('Plain text'),
          ),
          findsOneWidget,
        );
        // Close menu and refocus blk_003 before triggering soft keyboard next action
        await tester.tap(newInputFinder);
        await tester.pumpAndSettle();

        final rect1 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_001')),
        );
        final rect3 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_003')),
        );
        final rect2 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_002')),
        );
        expect(rect1.top, lessThan(rect3.top));
        expect(rect3.top, lessThan(rect2.top));

        // blk_001 did not gain a trailing newline
        final headingField = tester.widget<TextField>(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
        );
        expect(headingField.controller?.text, equals('Heading One'));

        // Soft keyboard action inside the focused Plain text block (blk_003) inserts blk_004 next to it and focuses it
        await tester.testTextInput.receiveAction(TextInputAction.next);
        await tester.pumpAndSettle();

        expect(
          find.byKey(const ValueKey<String>('d-editor-input-blk_004')),
          findsOneWidget,
        );
        expect(
          tester
              .widget<TextField>(
                find.byKey(const ValueKey<String>('d-editor-input-blk_004')),
              )
              .focusNode
              ?.hasFocus,
          isTrue,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_004')),
          findsNothing,
        );
        final rect4 = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_004')),
        );
        final rect2After = tester.getRect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_002')),
        );
        expect(rect3.top, lessThan(rect4.top));
        expect(rect4.top, lessThan(rect2After.top));
      },
    );

    testWidgets(
      'supports Backspace/Delete on focused Image and empty Text-type components with boundary and empty-document focus fallback',
      (tester) async {
        var initial = createEmptyDocument('doc_kbd_delete');
        initial = insertBlock(
          initial,
          createHeadingBlock('blk_001', 1, 'First'),
        );
        initial = insertBlock(initial, createImageBlock('blk_002'));
        initial = insertBlock(initial, createTextBlock('blk_003'));
        initial = insertBlock(initial, createTextBlock('blk_004', 'Last'));

        await tester.pumpWidget(_EditorTestHost(initialDocument: initial));
        await tester.pumpAndSettle();

        // 1. Editing an Image caption with Backspace does NOT delete the Image block
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-block-blk_002')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-image-caption-blk_002')),
        );
        await tester.pumpAndSettle();
        await tester.sendKeyEvent(LogicalKeyboardKey.backspace);
        await tester.pumpAndSettle();
        expect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_002')),
          findsOneWidget,
        );

        // 2. Focusing the Image container and pressing Delete removes it and focuses next block (blk_003)
        await tester.tap(
          find.byKey(
            const ValueKey<String>('d-editor-image-placeholder-blk_002'),
          ),
        );
        await tester.pumpAndSettle();
        await tester.sendKeyEvent(LogicalKeyboardKey.delete);
        await tester.pumpAndSettle();

        expect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_002')),
          findsNothing,
        );
        expect(
          tester
              .widget<TextField>(
                find.byKey(const ValueKey<String>('d-editor-input-blk_003')),
              )
              .focusNode
              ?.hasFocus,
          isTrue,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_003')),
          findsNothing,
        );

        // 3. Pressing Backspace in empty text block (blk_003) removes it and focuses previous block (blk_001) at end
        await tester.sendKeyEvent(LogicalKeyboardKey.backspace);
        await tester.pumpAndSettle();

        expect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_003')),
          findsNothing,
        );
        final firstField = tester.widget<TextField>(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
        );
        expect(firstField.focusNode?.hasFocus, isTrue);
        expect(firstField.controller?.selection.baseOffset, equals(5));
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_001')),
          findsNothing,
        );

        // 4. Non-empty text block (blk_001) is NOT deleted by Backspace
        await tester.sendKeyEvent(LogicalKeyboardKey.backspace);
        await tester.pumpAndSettle();
        expect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_001')),
          findsOneWidget,
        );

        // 5. Empty first block + Backspace deletes blk_001 and clamps focus to new first item (blk_004)
        await tester.enterText(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
          '',
        );
        await tester.pumpAndSettle();
        await tester.sendKeyEvent(LogicalKeyboardKey.backspace);
        await tester.pumpAndSettle();

        expect(
          find.byKey(const ValueKey<String>('d-editor-block-blk_001')),
          findsNothing,
        );
        expect(
          tester
              .widget<TextField>(
                find.byKey(const ValueKey<String>('d-editor-input-blk_004')),
              )
              .focusNode
              ?.hasFocus,
          isTrue,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_004')),
          findsNothing,
        );

        // 6. Empty last remaining block + Delete empties the document and focuses empty-state insert trigger
        await tester.enterText(
          find.byKey(const ValueKey<String>('d-editor-input-blk_004')),
          '',
        );
        await tester.pumpAndSettle();
        await tester.sendKeyEvent(LogicalKeyboardKey.delete);
        await tester.pumpAndSettle();

        expect(
          find.byKey(const ValueKey<String>('d-editor-empty')),
          findsOneWidget,
        );
        final triggerButton = tester.widget<OutlinedButton>(
          find.byKey(const ValueKey<String>('d-editor-insert-trigger-0')),
        );
        expect(triggerButton.focusNode?.hasFocus, isTrue);
      },
    );

    testWidgets(
      'supports overflow menu Copy, Duplicate, and Cut plus Markdown and internal fragment paste',
      (tester) async {
        resetFlutterClipboardCache();
        DEditorClipboardPayload? storedClipboard;
        final feedbackLog = <String>[];
        DocumentEnvelopeV1 latestDoc = insertBlock(
          createEmptyDocument('doc_clipboard_ui'),
          createHeadingBlock('blk_001', 2, 'Original Heading'),
        );

        final clipboardConfig = DEditorClipboardConfig(
          onWriteClipboard: (payload) async {
            storedClipboard = payload;
          },
          onReadClipboard: () async => storedClipboard,
          onPasteFeedback: feedbackLog.add,
        );

        await tester.pumpWidget(
          _EditorTestHost(
            initialDocument: latestDoc,
            clipboardConfig: clipboardConfig,
            onDocChanged: (next) => latestDoc = next,
          ),
        );
        await tester.pumpAndSettle();

        // Open blk_001's floating menu via 6-dot button and open compact ⋯ overflow menu -> Duplicate
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-drag-handle-blk_001')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-overflow-blk_001')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(
            const ValueKey<String>('d-editor-action-duplicate-blk_001'),
          ),
        );
        await tester.pumpAndSettle();

        expect(latestDoc.blocks.length, equals(2));
        expect(
          latestDoc.blocks[1],
          equals(
            HeadingBlock(id: 'blk_002', level: 2, text: 'Original Heading'),
          ),
        );
        expect(feedbackLog, contains('Duplicated block'));

        // Open blk_002's floating menu via 6-dot button and Copy via ⋯ overflow menu
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-drag-handle-blk_002')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-overflow-blk_002')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-action-copy-blk_002')),
        );
        await tester.pumpAndSettle();
        expect(storedClipboard?.fragmentJson, isNotNull);
        expect(storedClipboard?.html, contains('<h2>Original Heading</h2>'));

        // Copy closes the main floating menu; reopen blk_002's menu via 6-dot button and Cut
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_002')),
          findsNothing,
        );
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-drag-handle-blk_002')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-overflow-blk_002')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-action-cut-blk_002')),
        );
        await tester.pumpAndSettle();
        expect(latestDoc.blocks.length, equals(1));

        // Now simulate pasting external Markdown into blk_001 via PasteTextIntent
        storedClipboard = const DEditorClipboardPayload(
          plainText: '# Pasted H1\n\nPasted body paragraph',
        );
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
        );
        await tester.pumpAndSettle();

        await tester.sendKeyDownEvent(LogicalKeyboardKey.control);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyV);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.control);
        await tester.pumpAndSettle();

        expect(
          latestDoc.blocks.any(
            (b) => b is HeadingBlock && b.level == 1 && b.text == 'Pasted H1',
          ),
          isTrue,
        );
        expect(
          latestDoc.blocks.any(
            (b) => b is TextBlock && b.text == 'Pasted body paragraph',
          ),
          isTrue,
        );
      },
    );

    testWidgets(
      'supports Phase 2 rich HTML paste, strictly upload-only image stripping, data-URI upload, remote URL import, and binary image paste',
      (tester) async {
        resetFlutterClipboardCache();
        DEditorClipboardPayload? storedClipboard;
        final feedbackLog = <String>[];
        final uploadedFileNames = <String>[];
        final importedRemoteUrls = <String>[];

        DocumentEnvelopeV1 latestDoc = insertBlock(
          createEmptyDocument('doc_phase2_ui'),
          createTextBlock('blk_001', 'Start'),
        );

        final tinyPng = Uint8List.fromList(<int>[
          0x89,
          0x50,
          0x4e,
          0x47,
          0x0d,
          0x0a,
          0x1a,
          0x0a,
        ]);
        const tinyPngBase64 = 'iVBORw0KGgo=';

        final imageConfig = DEditorImageConfig(
          onPickImage: (_) async => null,
          onUploadImage: (picked, {required blockId, onProgress}) async {
            uploadedFileNames.add(picked.fileName);
            onProgress?.call(0.5);
            onProgress?.call(1.0);
            return DEditorImageUploadResult(
              src: 'https://uploads.example.com/$blockId-${picked.fileName}',
              alt: 'Uploaded alt',
            );
          },
        );

        // A. Paste HTML with data-URI image + remote URL when onImportImageUrl is NOT set:
        //    data-URI uploads via onUploadImage; remote URL is strictly stripped + reported.
        await tester.pumpWidget(
          _EditorTestHost(
            key: const ValueKey<String>('phase2-host-a'),
            initialDocument: latestDoc,
            imageConfig: imageConfig,
            clipboardConfig: DEditorClipboardConfig(
              onReadClipboard: () async => storedClipboard,
              onPasteFeedback: feedbackLog.add,
            ),
            onDocChanged: (next) => latestDoc = next,
          ),
        );
        await tester.pumpAndSettle();

        storedClipboard = const DEditorClipboardPayload(
          html:
              '<h2>Imported Section</h2>'
              '<img src="data:image/png;base64,$tinyPngBase64" alt="Inline shot">'
              '<figure><img src="https://external.example.com/hotlink.png" alt="Ext"><figcaption>Cap</figcaption></figure>',
        );

        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
        );
        await tester.pumpAndSettle();
        await tester.sendKeyDownEvent(LogicalKeyboardKey.control);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyV);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.control);
        await tester.pumpAndSettle();

        expect(
          latestDoc.blocks.any(
            (b) =>
                b is HeadingBlock &&
                b.level == 2 &&
                b.text == 'Imported Section',
          ),
          isTrue,
        );
        final uploadedDataImg = latestDoc.blocks
            .whereType<ImageBlock>()
            .toList();
        expect(uploadedDataImg.length, equals(1));
        expect(
          uploadedDataImg.first.src,
          startsWith('https://uploads.example.com/'),
        );
        expect(uploadedDataImg.first.alt, equals('Inline shot'));
        expect(uploadedFileNames, contains('pasted-image-2.png'));
        expect(
          feedbackLog.any((msg) => msg.contains('skipped 1 external image')),
          isTrue,
        );

        // B. Paste binary screenshot directly into an empty focused ImageBlock -> reuses it
        final emptyImgDoc = insertBlock(
          createEmptyDocument('doc_phase2_empty_img'),
          createImageBlock('blk_001'),
        );
        latestDoc = emptyImgDoc;
        uploadedFileNames.clear();
        feedbackLog.clear();

        await tester.pumpWidget(
          _EditorTestHost(
            key: const ValueKey<String>('phase2-host-b'),
            initialDocument: latestDoc,
            imageConfig: imageConfig,
            clipboardConfig: DEditorClipboardConfig(
              onReadClipboard: () async => storedClipboard,
              onImportImageUrl: (url, {required blockId, onProgress}) async {
                importedRemoteUrls.add(url);
                return DEditorImageUploadResult(
                  src: 'https://uploads.example.com/imported-$blockId.png',
                );
              },
              onPasteFeedback: feedbackLog.add,
            ),
            onDocChanged: (next) => latestDoc = next,
          ),
        );
        await tester.pumpAndSettle();

        storedClipboard = DEditorClipboardPayload(
          images: <DEditorPickedImage>[
            DEditorPickedImage(
              bytes: tinyPng,
              fileName: 'shot.png',
              mimeType: 'image/png',
            ),
          ],
        );

        await tester.tap(
          find.byKey(
            const ValueKey<String>('d-editor-image-placeholder-blk_001'),
          ),
        );
        await tester.pumpAndSettle();
        await tester.sendKeyDownEvent(LogicalKeyboardKey.control);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyV);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.control);
        await tester.pumpAndSettle();

        expect(latestDoc.blocks.length, equals(1));
        expect(
          (latestDoc.blocks.first as ImageBlock).src,
          equals('https://uploads.example.com/blk_001-shot.png'),
        );
        expect(feedbackLog, contains('Uploading pasted image…'));

        // C. Paste HTML with remote URL when onImportImageUrl IS provided -> imports & preserves caption
        storedClipboard = const DEditorClipboardPayload(
          html: '<figure><img src="https://external.example.com/arch.png" alt="Arch"><figcaption>Diagram</figcaption></figure>',
        );
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-block-blk_001')),
        );
        await tester.pumpAndSettle();
        await tester.sendKeyDownEvent(LogicalKeyboardKey.control);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyV);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.control);
        await tester.pumpAndSettle();

        expect(
          importedRemoteUrls,
          contains('https://external.example.com/arch.png'),
        );
        expect(latestDoc.blocks.length, equals(2));
        final importedBlock = latestDoc.blocks[1] as ImageBlock;
        expect(
          importedBlock.src,
          equals('https://uploads.example.com/imported-blk_002.png'),
        );
        expect(importedBlock.alt, equals('Arch'));
        expect(importedBlock.caption, equals('Diagram'));

        // D. Binary image paste without imageConfig -> announces unconfigured, does NOT insert broken block
        feedbackLog.clear();
        latestDoc = insertBlock(
          createEmptyDocument('doc_phase2_no_upload'),
          createTextBlock('blk_001', 'Only text'),
        );
        await tester.pumpWidget(
          _EditorTestHost(
            key: const ValueKey<String>('phase2-host-d'),
            initialDocument: latestDoc,
            clipboardConfig: DEditorClipboardConfig(
              onReadClipboard: () async => DEditorClipboardPayload(
                images: <DEditorPickedImage>[
                  DEditorPickedImage(
                    bytes: tinyPng,
                    fileName: 'blocked.png',
                    mimeType: 'image/png',
                  ),
                ],
              ),
              onPasteFeedback: feedbackLog.add,
            ),
            onDocChanged: (next) => latestDoc = next,
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
        );
        await tester.pumpAndSettle();
        await tester.sendKeyDownEvent(LogicalKeyboardKey.control);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyV);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.control);
        await tester.pumpAndSettle();

        expect(latestDoc.blocks.length, equals(1));
        expect(feedbackLog, contains('Image upload is not configured.'));
      },
    );

    testWidgets(
      'supports Undo/Redo across structural edits, typing coalescing, shortcuts, controller, and external resets',
      (tester) async {
        final hostKey = GlobalKey<_EditorTestHostState>();
        final controller = DEditorHistoryController();
        addTearDown(controller.dispose);
        final statusEvents = <HistoryStatus>[];

        var latestDoc = insertBlock(
          createEmptyDocument('doc_history_widget'),
          createTextBlock('blk_001', 'Hello'),
        );

        await tester.pumpWidget(
          _EditorTestHost(
            key: hostKey,
            initialDocument: latestDoc,
            historyController: controller,
            historyConfig: DEditorHistoryConfig(
              onStateChanged: statusEvents.add,
            ),
            onDocChanged: (next) => latestDoc = next,
          ),
        );
        await tester.pumpAndSettle();

        expect(controller.canUndo, isFalse);
        expect(controller.canRedo, isFalse);

        // 1. Focus text block and type two quick edits within coalesceMs -> coalesced into 1 undo step
        final inputFinder = find.byKey(
          const ValueKey<String>('d-editor-input-blk_001'),
        );
        await tester.tap(inputFinder);
        await tester.pumpAndSettle();

        await tester.enterText(inputFinder, 'Hello!');
        await tester.pump(const Duration(milliseconds: 100));
        await tester.enterText(inputFinder, 'Hello!!');
        await tester.pumpAndSettle();

        expect((latestDoc.blocks.first as TextBlock).text, equals('Hello!!'));
        expect(controller.canUndo, isTrue);
        expect(controller.undoDepth, equals(1));

        // 2. Press Enter to insert a second block (atomic step)
        await tester.sendKeyEvent(LogicalKeyboardKey.enter);
        await tester.pumpAndSettle();

        expect(latestDoc.blocks.length, equals(2));
        expect(controller.undoDepth, equals(2));

        // 3. Ctrl+Z inside focused TextField triggers document-level undo (removes inserted block)
        await tester.sendKeyDownEvent(LogicalKeyboardKey.control);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyZ);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.control);
        await tester.pumpAndSettle();

        expect(latestDoc.blocks.length, equals(1));
        expect((latestDoc.blocks.first as TextBlock).text, equals('Hello!!'));
        expect(controller.undoDepth, equals(1));
        expect(controller.redoDepth, equals(1));

        // 4. Cmd+Z undoes the coalesced typing burst back to 'Hello'
        await tester.sendKeyDownEvent(LogicalKeyboardKey.meta);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyZ);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.meta);
        await tester.pumpAndSettle();

        expect((latestDoc.blocks.first as TextBlock).text, equals('Hello'));
        expect(controller.canUndo, isFalse);
        expect(controller.redoDepth, equals(2));

        // 5. Ctrl+Y redoes typing burst; Cmd+Shift+Z redoes inserted block
        await tester.sendKeyDownEvent(LogicalKeyboardKey.control);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyY);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.control);
        await tester.pumpAndSettle();
        expect((latestDoc.blocks.first as TextBlock).text, equals('Hello!!'));

        await tester.sendKeyDownEvent(LogicalKeyboardKey.meta);
        await tester.sendKeyDownEvent(LogicalKeyboardKey.shift);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyZ);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.shift);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.meta);
        await tester.pumpAndSettle();
        expect(latestDoc.blocks.length, equals(2));
        expect(controller.canRedo, isFalse);

        // 6. Imperative controller undo/redo & clear
        expect(controller.undo(), isTrue);
        await tester.pumpAndSettle();
        expect(latestDoc.blocks.length, equals(1));
        expect(controller.redo(), isTrue);
        await tester.pumpAndSettle();
        expect(latestDoc.blocks.length, equals(2));

        controller.clear();
        await tester.pumpAndSettle();
        expect(controller.canUndo, isFalse);
        expect(controller.canRedo, isFalse);

        // 7. Duplicate block via controller undo check, then external replacement resets history
        await tester.tap(inputFinder);
        await tester.pumpAndSettle();
        await tester.sendKeyDownEvent(LogicalKeyboardKey.control);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyD);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.control);
        await tester.pumpAndSettle();
        expect(latestDoc.blocks.length, equals(3));
        expect(controller.undoDepth, equals(1));

        // External document replacement with SAME document.id resets history
        final externalSameId = insertBlock(
          createEmptyDocument('doc_history_widget'),
          createHeadingBlock('blk_ext', 1, 'Loaded Revision'),
        );
        hostKey.currentState!.replaceDocumentExternally(externalSameId);
        await tester.pumpAndSettle();

        expect(controller.canUndo, isFalse);
        expect(controller.canRedo, isFalse);
        expect(statusEvents.last.canUndo, isFalse);
      },
    );

    testWidgets(
      'supports Undo/Redo for image alt (in floating overlay) and caption edits, and respects enabled: false',
      (tester) async {
        final controller = DEditorHistoryController();
        addTearDown(controller.dispose);

        var latestDoc = insertBlock(
          createEmptyDocument('doc_history_img'),
          createImageBlock(
            'blk_img_1',
            src: _testPngDataUri,
            alt: 'Initial alt',
            caption: 'Initial cap',
          ),
        );

        await tester.pumpWidget(
          _EditorTestHost(
            initialDocument: latestDoc,
            historyController: controller,
            historyConfig: const DEditorHistoryConfig(coalesceMs: 0),
            onDocChanged: (next) => latestDoc = next,
          ),
        );
        await tester.pumpAndSettle();

        // Focus image block to reveal inline caption, and open floating menu via 6-dot button for Alt input
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-block-blk_img_1')),
        );
        await tester.pumpAndSettle();

        final altFinder = find.byKey(
          const ValueKey<String>('d-editor-image-alt-blk_img_1'),
        );
        expect(altFinder, findsNothing);

        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-drag-handle-blk_img_1')),
        );
        await tester.pumpAndSettle();
        expect(altFinder, findsOneWidget);

        await tester.tap(altFinder);
        await tester.pumpAndSettle();
        await tester.enterText(altFinder, 'Updated alt');
        await tester.pumpAndSettle();
        expect(
          (latestDoc.blocks.first as ImageBlock).alt,
          equals('Updated alt'),
        );

        // Ctrl+Z directly inside overlay Alt TextField triggers document undo and keeps Alt overlay accessible
        await tester.sendKeyDownEvent(LogicalKeyboardKey.control);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyZ);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.control);
        await tester.pumpAndSettle();
        expect(
          (latestDoc.blocks.first as ImageBlock).alt,
          equals('Initial alt'),
        );
        expect(altFinder, findsOneWidget);

        // Edit caption and undo via controller
        final captionFinder = find.byKey(
          const ValueKey<String>('d-editor-image-caption-blk_img_1'),
        );
        await tester.tap(captionFinder);
        await tester.pumpAndSettle();
        await tester.enterText(captionFinder, 'New caption');
        await tester.pumpAndSettle();
        expect(
          (latestDoc.blocks.first as ImageBlock).caption,
          equals('New caption'),
        );

        expect(controller.undo(), isTrue);
        await tester.pumpAndSettle();
        expect(
          (latestDoc.blocks.first as ImageBlock).caption,
          equals('Initial cap'),
        );

        // Disabled history does not record steps
        final disabledController = DEditorHistoryController();
        addTearDown(disabledController.dispose);
        var disabledDoc = insertBlock(
          createEmptyDocument('doc_history_disabled'),
          createTextBlock('blk_001', 'A'),
        );
        await tester.pumpWidget(
          _EditorTestHost(
            key: const ValueKey<String>('disabled-history-host'),
            initialDocument: disabledDoc,
            historyController: disabledController,
            historyConfig: const DEditorHistoryConfig(enabled: false),
            onDocChanged: (next) => disabledDoc = next,
          ),
        );
        await tester.pumpAndSettle();

        await tester.enterText(
          find.byKey(const ValueKey<String>('d-editor-input-blk_001')),
          'AB',
        );
        await tester.pumpAndSettle();
        expect((disabledDoc.blocks.first as TextBlock).text, equals('AB'));
        expect(disabledController.canUndo, isFalse);
        expect(disabledController.undo(), isFalse);
      },
    );

    testWidgets(
      'keeps focus inside editor after undoing to baseline (empty and non-empty) so keyboard Redo works immediately',
      (tester) async {
        // Case A: Non-empty document -> insert via + Insert slot (selectionBefore == null) -> Undo to baseline -> Redo via shortcut
        var docA = insertBlock(
          createEmptyDocument('doc_focus_retain_non_empty'),
          createTextBlock('blk_001', 'Baseline'),
        );
        await tester.pumpWidget(
          _EditorTestHost(
            key: const ValueKey<String>('focus-retain-a'),
            initialDocument: docA,
            platform: TargetPlatform.macOS,
            onDocChanged: (next) => docA = next,
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-insert-trigger-1')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-picker-1-text')),
        );
        await tester.pumpAndSettle();
        expect(docA.blocks.length, equals(2));

        // Undo the only edit (returns to baseline with selection == null)
        await tester.sendKeyDownEvent(LogicalKeyboardKey.control);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyZ);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.control);
        await tester.pumpAndSettle();
        expect(docA.blocks.length, equals(1));

        // Immediately Redo via keyboard shortcut without clicking the editor again
        await tester.sendKeyDownEvent(LogicalKeyboardKey.control);
        await tester.sendKeyDownEvent(LogicalKeyboardKey.shift);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyZ);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.shift);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.control);
        await tester.pumpAndSettle();
        expect(docA.blocks.length, equals(2));

        // Case B: Empty document -> insert first block -> Undo back to empty (0 blocks) -> Redo via shortcut
        var docB = createEmptyDocument('doc_focus_retain_empty');
        await tester.pumpWidget(
          _EditorTestHost(
            key: const ValueKey<String>('focus-retain-b'),
            initialDocument: docB,
            onDocChanged: (next) => docB = next,
          ),
        );
        await tester.pumpAndSettle();

        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-insert-trigger-0')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-picker-0-text')),
        );
        await tester.pumpAndSettle();
        expect(docB.blocks.length, equals(1));

        // Undo back to 0 blocks
        await tester.sendKeyDownEvent(LogicalKeyboardKey.meta);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyZ);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.meta);
        await tester.pumpAndSettle();
        expect(docB.blocks, isEmpty);

        // Immediately Redo via keyboard shortcut
        await tester.sendKeyDownEvent(LogicalKeyboardKey.meta);
        await tester.sendKeyDownEvent(LogicalKeyboardKey.shift);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyZ);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.shift);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.meta);
        await tester.pumpAndSettle();
        expect(docB.blocks.length, equals(1));
      },
    );

    testWidgets(
      'supports Bold/Italic/Underline/Strikethrough formatting on Plain text via floating bar, shortcuts, typing styles, undo/redo, and hides buttons on headings',
      (tester) async {
        final historyController = DEditorHistoryController();
        addTearDown(historyController.dispose);

        var latestDoc = createEmptyDocument('doc_inline_fmt_widget');
        latestDoc = insertBlock(
          latestDoc,
          createHeadingBlock('blk_h1', 1, 'Heading One'),
        );
        latestDoc = insertBlock(
          latestDoc,
          createTextBlock('blk_txt', 'Hello world'),
        );

        await tester.pumpWidget(
          _EditorTestHost(
            initialDocument: latestDoc,
            historyController: historyController,
            onDocChanged: (next) => latestDoc = next,
          ),
        );
        await tester.pumpAndSettle();

        // 1. Opening Heading's floating menu via 6-dot button shows menu WITHOUT B/I/U/S buttons
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-input-blk_h1')),
        );
        await tester.pumpAndSettle();
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_h1')),
          findsNothing,
        );
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-drag-handle-blk_h1')),
        );
        await tester.pumpAndSettle();
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_h1')),
          findsOneWidget,
        );
        expect(
          find.byKey(const ValueKey<String>('d-editor-format-bold-blk_h1')),
          findsNothing,
        );

        // 2. Focusing Plain text keeps both main floating menu and selection menu hidden at collapsed caret
        final textInputFinder = find.byKey(
          const ValueKey<String>('d-editor-input-blk_txt'),
        );
        await tester.tap(textInputFinder);
        await tester.pumpAndSettle();

        final selectionMenuFinder = find.byKey(
          const ValueKey<String>('d-editor-selection-menu-blk_txt'),
        );
        final boldBtn = find.byKey(
          const ValueKey<String>('d-editor-format-bold-blk_txt'),
        );
        final italicBtn = find.byKey(
          const ValueKey<String>('d-editor-format-italic-blk_txt'),
        );
        final underlineBtn = find.byKey(
          const ValueKey<String>('d-editor-format-underline-blk_txt'),
        );
        final strikeBtn = find.byKey(
          const ValueKey<String>('d-editor-format-strikethrough-blk_txt'),
        );
        // Collapsed caret: main floating menu and selection format menu are both hidden
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_txt')),
          findsNothing,
        );
        expect(selectionMenuFinder, findsNothing);
        expect(boldBtn, findsNothing);

        // 3. Select "world" [6, 11): floating selection bar appears directly above selected text
        final textField = tester.widget<TextField>(textInputFinder);
        final richController =
            textField.controller! as DRichTextEditingController;
        richController.selection = const TextSelection(
          baseOffset: 6,
          extentOffset: 11,
        );
        await tester.pumpAndSettle();

        expect(selectionMenuFinder, findsOneWidget);
        expect(boldBtn, findsOneWidget);
        expect(italicBtn, findsOneWidget);
        expect(underlineBtn, findsOneWidget);
        expect(strikeBtn, findsOneWidget);
        // Selection menu floats above the selected text
        expect(
          tester.getBottomLeft(selectionMenuFinder).dy,
          lessThanOrEqualTo(tester.getTopLeft(textInputFinder).dy),
        );

        await tester.tap(boldBtn);
        await tester.pumpAndSettle();
        await tester.tap(underlineBtn);
        await tester.pumpAndSettle();
        await tester.tap(strikeBtn);
        await tester.pumpAndSettle();

        expect(
          (latestDoc.blocks[1] as TextBlock).marks,
          equals(<TextMark>[
            TextMark(
              start: 6,
              end: 11,
              styles: const <InlineTextStyle>[
                InlineTextStyle.bold,
                InlineTextStyle.underline,
                InlineTextStyle.strikethrough,
              ],
            ),
          ]),
        );

        // 4. Toggle Italic via keyboard shortcut Cmd+I on preserved selection
        await tester.sendKeyDownEvent(LogicalKeyboardKey.meta);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyI);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.meta);
        await tester.pumpAndSettle();

        expect(
          (latestDoc.blocks[1] as TextBlock).marks,
          equals(<TextMark>[
            TextMark(
              start: 6,
              end: 11,
              styles: const <InlineTextStyle>[
                InlineTextStyle.bold,
                InlineTextStyle.italic,
                InlineTextStyle.underline,
                InlineTextStyle.strikethrough,
              ],
            ),
          ]),
        );

        // 5. Undo removes Italic; Redo restores Italic
        expect(historyController.undo(), isTrue);
        await tester.pumpAndSettle();
        expect(
          (latestDoc.blocks[1] as TextBlock).marks,
          equals(<TextMark>[
            TextMark(
              start: 6,
              end: 11,
              styles: const <InlineTextStyle>[
                InlineTextStyle.bold,
                InlineTextStyle.underline,
                InlineTextStyle.strikethrough,
              ],
            ),
          ]),
        );

        expect(historyController.redo(), isTrue);
        await tester.pumpAndSettle();
        expect(
          (latestDoc.blocks[1] as TextBlock).marks.first.styles,
          equals(const <InlineTextStyle>[
            InlineTextStyle.bold,
            InlineTextStyle.italic,
            InlineTextStyle.underline,
            InlineTextStyle.strikethrough,
          ]),
        );

        // 6. Toggle Strikethrough off via Cmd+Shift+X
        richController.selection = const TextSelection(
          baseOffset: 6,
          extentOffset: 11,
        );
        await tester.pumpAndSettle();
        await tester.sendKeyDownEvent(LogicalKeyboardKey.meta);
        await tester.sendKeyDownEvent(LogicalKeyboardKey.shift);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyX);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.shift);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.meta);
        await tester.pumpAndSettle();

        expect(
          (latestDoc.blocks[1] as TextBlock).marks.first.styles,
          equals(const <InlineTextStyle>[
            InlineTextStyle.bold,
            InlineTextStyle.italic,
            InlineTextStyle.underline,
          ]),
        );

        // 7. Collapsing selection hides selection menu (keeping main menu hidden) and Cmd+I toggles typing style
        richController.selection = const TextSelection.collapsed(offset: 0);
        await tester.pumpAndSettle();
        expect(selectionMenuFinder, findsNothing);
        expect(
          find.byKey(const ValueKey<String>('d-editor-floating-menu-blk_txt')),
          findsNothing,
        );

        await tester.sendKeyDownEvent(LogicalKeyboardKey.meta);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyI);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.meta);
        await tester.pumpAndSettle();

        // Simulate typing "!" then "?" at index 0..2 while Italic stays on
        await tester.enterText(textInputFinder, '!Hello world');
        await tester.pumpAndSettle();
        expect(
          (latestDoc.blocks[1] as TextBlock).marks.first,
          equals(
            TextMark(
              start: 0,
              end: 1,
              styles: const <InlineTextStyle>[InlineTextStyle.italic],
            ),
          ),
        );

        richController.value = const TextEditingValue(
          text: '!?Hello world',
          selection: TextSelection.collapsed(offset: 2),
        );
        tester
            .widget<TextField>(textInputFinder)
            .onChanged
            ?.call('!?Hello world');
        await tester.pumpAndSettle();
        expect(
          (latestDoc.blocks[1] as TextBlock).marks.first,
          equals(
            TextMark(
              start: 0,
              end: 2,
              styles: const <InlineTextStyle>[InlineTextStyle.italic],
            ),
          ),
        );

        // 8. Converting formatted Plain text to Heading strips inline marks
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-drag-handle-blk_txt')),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-type-blk_txt')),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('Heading 2').last);
        await tester.pumpAndSettle();
        expect(
          latestDoc.blocks[1],
          equals(HeadingBlock(id: 'blk_txt', level: 2, text: '!?Hello world')),
        );
      },
    );

    testWidgets(
      'supports Bold/Italic/Underline/Strikethrough shortcuts on Image caption without showing a floating selection menu',
      (tester) async {
        final historyController = DEditorHistoryController();
        addTearDown(historyController.dispose);

        var latestDoc = insertBlock(
          createEmptyDocument('doc_img_cap_fmt'),
          createImageBlock(
            'blk_img',
            src: _testPngDataUri,
            alt: 'Sunset',
            caption: 'Morning light',
          ),
        );

        await tester.pumpWidget(
          _EditorTestHost(
            initialDocument: latestDoc,
            historyController: historyController,
            onDocChanged: (next) => latestDoc = next,
          ),
        );
        await tester.pumpAndSettle();

        // Focus image block to reveal caption field
        await tester.tap(
          find.byKey(const ValueKey<String>('d-editor-block-blk_img')),
        );
        await tester.pumpAndSettle();

        final captionFinder = find.byKey(
          const ValueKey<String>('d-editor-image-caption-blk_img'),
        );
        expect(captionFinder, findsOneWidget);

        await tester.tap(captionFinder);
        await tester.pumpAndSettle();

        final captionController =
            tester.widget<TextField>(captionFinder).controller!
                as DRichTextEditingController;

        // Highlight "Morning" [0, 7): NO floating selection menu should appear for captions
        captionController.selection = const TextSelection(
          baseOffset: 0,
          extentOffset: 7,
        );
        await tester.pumpAndSettle();

        expect(
          find.byKey(
            const ValueKey<String>('d-editor-selection-menu-blk_img-caption'),
          ),
          findsNothing,
        );
        expect(
          find.byKey(
            const ValueKey<String>('d-editor-format-bold-blk_img-caption'),
          ),
          findsNothing,
        );

        // Toggle Bold via Cmd+B, Italic via Cmd+I, Underline via Cmd+U, Strikethrough via Cmd+Shift+X
        await tester.sendKeyDownEvent(LogicalKeyboardKey.meta);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyB);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.meta);
        await tester.pumpAndSettle();

        await tester.sendKeyDownEvent(LogicalKeyboardKey.meta);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyI);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.meta);
        await tester.pumpAndSettle();

        await tester.sendKeyDownEvent(LogicalKeyboardKey.meta);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyU);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.meta);
        await tester.pumpAndSettle();

        await tester.sendKeyDownEvent(LogicalKeyboardKey.meta);
        await tester.sendKeyDownEvent(LogicalKeyboardKey.shift);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyX);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.shift);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.meta);
        await tester.pumpAndSettle();

        expect(
          (latestDoc.blocks.first as ImageBlock).captionMarks,
          equals(<TextMark>[
            TextMark(
              start: 0,
              end: 7,
              styles: const <InlineTextStyle>[
                InlineTextStyle.bold,
                InlineTextStyle.italic,
                InlineTextStyle.underline,
                InlineTextStyle.strikethrough,
              ],
            ),
          ]),
        );

        // Undo removes strikethrough cleanly
        expect(historyController.undo(), isTrue);
        await tester.pumpAndSettle();
        expect(
          (latestDoc.blocks.first as ImageBlock).captionMarks.first.styles,
          equals(const <InlineTextStyle>[
            InlineTextStyle.bold,
            InlineTextStyle.italic,
            InlineTextStyle.underline,
          ]),
        );

        // Collapsed caret + Cmd+B applies bold to newly typed caption text
        captionController.selection = const TextSelection.collapsed(offset: 13);
        await tester.pumpAndSettle();

        await tester.sendKeyDownEvent(LogicalKeyboardKey.meta);
        await tester.sendKeyEvent(LogicalKeyboardKey.keyB);
        await tester.sendKeyUpEvent(LogicalKeyboardKey.meta);
        await tester.pumpAndSettle();

        await tester.enterText(captionFinder, 'Morning light!');
        await tester.pumpAndSettle();
        expect(
          (latestDoc.blocks.first as ImageBlock).captionMarks.last,
          equals(
            TextMark(
              start: 13,
              end: 14,
              styles: const <InlineTextStyle>[InlineTextStyle.bold],
            ),
          ),
        );
      },
    );
  });
}
