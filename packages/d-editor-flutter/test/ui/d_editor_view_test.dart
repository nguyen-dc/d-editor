import 'dart:convert';
import 'dart:typed_data';

import 'package:d_editor/d_editor.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

const String _testPngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
const String _testPngDataUri = 'data:image/png;base64,$_testPngBase64';

class _EditorTestHost extends StatefulWidget {
  const _EditorTestHost({
    required this.initialDocument,
    this.imageConfig,
    this.scrollController,
    this.platform,
  });

  final DocumentEnvelopeV1 initialDocument;
  final DEditorImageConfig? imageConfig;
  final ScrollController? scrollController;
  final TargetPlatform? platform;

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
                onChanged: (next) => setState(() => _doc = next),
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
        final scrollController = ScrollController();
        addTearDown(scrollController.dispose);
        final initial = createEmptyDocument('doc_interactive');

        await tester.pumpWidget(
          _EditorTestHost(
            initialDocument: initial,
            scrollController: scrollController,
          ),
        );

        // 1. Insert first component (Title) at index 0 (empty-state CTA is always visible)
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
        initial = insertBlock(initial, createTitleBlock('blk_001', 'First'));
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

        // Focused newly inserted image block displays top-left floating menu bar
        final menuFinder = find.byKey(
          const ValueKey<String>('d-editor-floating-menu-blk_001'),
        );
        final blockFinder = find.byKey(
          const ValueKey<String>('d-editor-block-blk_001'),
        );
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

        // Focused newly inserted image block displays top-left floating menu bar
        final menuFinder = find.byKey(
          const ValueKey<String>('d-editor-floating-menu-blk_001'),
        );
        final blockFinder = find.byKey(
          const ValueKey<String>('d-editor-block-blk_001'),
        );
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
  });
}
