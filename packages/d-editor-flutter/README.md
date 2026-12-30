# d_editor (Flutter / Dart)

Strict Dart/Flutter editor library governed by the shared `d-editor` document contract. Produces byte-for-byte identical canonical JSON to `@nguyendc/d-editor` on the web.

- **Interactive Flutter Playground (Widgetbook)**: https://nguyen-dc.github.io/d-editor/flutter/

## Installation

Add `d_editor` as a Git dependency in your app's `pubspec.yaml` (pinned to a release tag):

```yaml
dependencies:
  d_editor:
    git:
      url: https://github.com/nguyen-dc/d-editor.git
      path: packages/d-editor-flutter
      ref: v0.1.1 # replace with the latest release tag
```

- Requires Dart `^3.13.0` and Flutter `>=3.47.0` (`material_ui: ^1.14.0`).

## Entrypoints

| Import | Contents |
| --- | --- |
| `package:d_editor/d_editor.dart` | Full exports (core + UI widgets) |
| `package:d_editor/core.dart` | Pure Dart document models, mutations, validation & canonical JSON serialization (zero Flutter dependencies) |
| `package:d_editor/ui.dart` | Flutter widgets (`DEditorView`, `DEditorViewer`) |

## Usage

### 1. Interactive Editor (`DEditorView`)

```dart
import 'package:d_editor/d_editor.dart';
import 'package:material_ui/material_ui.dart';

class PostEditorScreen extends StatefulWidget {
  const PostEditorScreen({super.key});

  @override
  State<PostEditorScreen> createState() => _PostEditorScreenState();
}

class _PostEditorScreenState extends State<PostEditorScreen> {
  final DEditorHistoryController _historyController =
      DEditorHistoryController();
  DocumentEnvelopeV1 _doc = createEmptyDocument('doc_1');

  @override
  void dispose() {
    _historyController.dispose();
    super.dispose();
  }

  void _save() {
    final canonicalJson = serializeDocument(_doc);
    // Send canonicalJson to your backend
    debugPrint(canonicalJson);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Editor'),
        actions: [
          ListenableBuilder(
            listenable: _historyController,
            builder: (context, _) => Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                IconButton(
                  onPressed: _historyController.canUndo
                      ? _historyController.undo
                      : null,
                  icon: const Icon(Icons.undo),
                ),
                IconButton(
                  onPressed: _historyController.canRedo
                      ? _historyController.redo
                      : null,
                  icon: const Icon(Icons.redo),
                ),
              ],
            ),
          ),
          IconButton(onPressed: _save, icon: const Icon(Icons.save)),
        ],
      ),
      body: SingleChildScrollView(
        child: DEditorView(
          document: _doc,
          historyController: _historyController,
          // Built-in container-width responsive padding is enabled by default
          // (<640: 16x32, 640+: 24x40, 960+: 32x64, 1300+: 40x112).
          // In edit mode, the 6-dot and delete buttons float over the
          // horizontal padding gutters so content aligns 1:1 with DEditorViewer.
          // Override with DEditorPadding.zero, DEditorPadding.all(...),
          // DEditorPadding.symmetric(...), or DEditorPadding.responsive(...).
          padding: DEditorPadding.defaults,
          onChanged: (nextDoc) => setState(() => _doc = nextDoc),
          imageConfig: DEditorImageConfig(
            maxSizeBytes: 5 * 1024 * 1024,
            onPickImage: (context) async {
              // Plug in image_picker, file_picker, etc.
              return null;
            },
            onUploadImage: (picked, {required blockId, onProgress}) async {
              // Upload `picked.bytes` to your backend endpoint and return the persisted URL.
              throw UnimplementedError('Upload to your backend URL');
            },
          ),
        ),
      ),
    );
  }
}
```

### 2. Read-Only Viewer (`DEditorViewer`)

`DEditorViewer` renders completed documents with zero editing controls and depends only on `package:flutter/widgets.dart`:

```dart
import 'package:d_editor/d_editor.dart';
import 'package:flutter/widgets.dart';

class PostReader extends StatelessWidget {
  const PostReader({required this.rawJson, super.key});

  final String rawJson;

  @override
  Widget build(BuildContext context) {
    final doc = deserializeDocument(rawJson);
    return DEditorViewer(
      document: doc,
      emptyMessage: 'Nothing here yet.',
    );
  }
}
```

### 3. Pure Dart Core Only (`package:d_editor/core.dart`)

Usable in pure Dart CLI tools, servers, or unit tests without Flutter:

```dart
import 'package:d_editor/core.dart';

void validatePayload(String rawJson) {
  final doc = deserializeDocument(rawJson);
  final normalized = serializeDocument(doc);
  print('Valid document ${doc.id}: $normalized');
}
```

## Support

If you find `d_editor` useful, consider sponsoring development via [GitHub Sponsors](https://github.com/sponsors/nguyen-dc).
