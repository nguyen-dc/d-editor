import 'dart:convert';

import 'package:d_editor/d_editor.dart';
import 'package:material_ui/material_ui.dart';

import 'fixtures.dart';

// 1x1 PNG sample bytes for offline-safe sandbox upload previews.
const String _sandboxBluePngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const String _sandboxTealPngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==';

enum SandboxMode { edit, readOnly }

enum SandboxPaddingPreset { responsive, custom, zero }

const DEditorPadding _customSandboxPadding = DEditorPadding.responsive(
  compact: EdgeInsets.symmetric(vertical: 12, horizontal: 28),
  medium: EdgeInsets.symmetric(vertical: 20, horizontal: 36),
  wide: EdgeInsets.symmetric(vertical: 32, horizontal: 56),
  extraWide: EdgeInsets.symmetric(vertical: 48, horizontal: 120),
);

/// Interactive Widgetbook sandbox shell displaying [DEditorView] (edit mode)
/// and [DEditorViewer] (separate read-only mode) alongside a toggleable live
/// serialized JSON output drawer.
class EditorSandboxShell extends StatefulWidget {
  const EditorSandboxShell({
    required this.preset,
    this.initialMode = SandboxMode.edit,
    this.autoCreateFirstBlock = false,
    this.enableFeature = false,
    super.key,
  });

  final FixturePreset preset;
  final SandboxMode initialMode;
  final bool autoCreateFirstBlock;
  final bool enableFeature;

  @override
  State<EditorSandboxShell> createState() => _EditorSandboxShellState();
}

class _EditorSandboxShellState extends State<EditorSandboxShell> {
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  final TextEditingController _idController = TextEditingController();
  final DEditorHistoryController _historyController =
      DEditorHistoryController();

  int _resetVersion = 0;
  late SandboxMode _mode;
  late bool _enableFeature;
  SandboxPaddingPreset _paddingPreset = SandboxPaddingPreset.responsive;
  DocumentEnvelopeV1? _baseline;
  DocumentEnvelopeV1? _document;
  String? _loadError;
  String? _validationError;
  String? _clipboardFeedback;

  late final DEditorClipboardConfig _sandboxClipboardConfig =
      DEditorClipboardConfig(
        onPasteFeedback: (message) {
          if (!mounted) {
            return;
          }
          setState(() {
            _clipboardFeedback = message;
          });
        },
      );

  late final DEditorImageConfig _sandboxImageConfig = DEditorImageConfig(
    maxSizeBytes: 15 * 1024 * 1024,
    onPickImage: (dialogContext) async {
      final choice = await showDialog<({String name, String base64})>(
        context: dialogContext,
        builder: (context) => SimpleDialog(
          title: const Text('Choose sandbox sample image'),
          children: <Widget>[
            SimpleDialogOption(
              onPressed: () => Navigator.of(
                context,
              ).pop((name: 'mountain-lake.png', base64: _sandboxBluePngBase64)),
              child: const Text('Mountain Lake (sample PNG)'),
            ),
            SimpleDialogOption(
              onPressed: () => Navigator.of(
                context,
              ).pop((name: 'forest-trail.png', base64: _sandboxTealPngBase64)),
              child: const Text('Forest Trail (sample PNG)'),
            ),
          ],
        ),
      );
      if (choice == null) {
        return null;
      }
      return DEditorPickedImage(
        bytes: base64Decode(choice.base64),
        fileName: choice.name,
        mimeType: 'image/png',
      );
    },
    onUploadImage: (picked, {required blockId, onProgress}) async {
      onProgress?.call(0.35);
      await Future<void>.delayed(const Duration(milliseconds: 200));
      onProgress?.call(0.8);
      await Future<void>.delayed(const Duration(milliseconds: 150));
      onProgress?.call(1.0);
      final encoded = base64Encode(picked.bytes);
      final defaultAlt = picked.fileName
          .replaceFirst(RegExp(r'\.[^.]+$'), '')
          .replaceAll(RegExp(r'[-_]+'), ' ');
      return DEditorImageUploadResult(
        src: 'data:image/png;base64,$encoded',
        alt: defaultAlt,
      );
    },
  );

  @override
  void initState() {
    super.initState();
    _mode = widget.initialMode;
    _enableFeature = widget.enableFeature;
    _loadFixture();
  }

  @override
  void didUpdateWidget(covariant EditorSandboxShell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.preset.assetPath != widget.preset.assetPath) {
      _loadFixture();
    }
    if (oldWidget.initialMode != widget.initialMode) {
      _mode = widget.initialMode;
    }
    if (oldWidget.enableFeature != widget.enableFeature) {
      _enableFeature = widget.enableFeature;
    }
  }

  @override
  void dispose() {
    _historyController.dispose();
    _idController.dispose();
    super.dispose();
  }

  Future<void> _loadFixture() async {
    try {
      final loaded = await widget.preset.load();
      if (!mounted) {
        return;
      }
      setState(() {
        _baseline = loaded;
        _document = loaded;
        _loadError = null;
        _validationError = null;
        _idController.text = loaded.id;
      });
    } on Object catch (error) {
      if (!mounted) {
        return;
      }
      setState(() {
        _loadError = error.toString();
      });
    }
  }

  void _updateDocumentId(String nextId) {
    final current = _document;
    if (current == null) {
      return;
    }
    if (nextId.isEmpty) {
      setState(() {
        _validationError = '"id" must be a non-empty string.';
      });
      return;
    }
    setState(() {
      _document = DocumentEnvelopeV1(
        schemaVersion: current.schemaVersion,
        id: nextId,
        blocks: current.blocks,
      );
      _validationError = null;
    });
  }

  void _handleDocumentChanged(DocumentEnvelopeV1 nextDoc) {
    setState(() {
      _document = nextDoc;
      _validationError = null;
    });
  }

  void _resetFixture() {
    final baseline = _baseline;
    if (baseline == null) {
      return;
    }
    _historyController.clear();
    setState(() {
      _document = baseline;
      _resetVersion += 1;
      _idController.text = baseline.id;
      _validationError = null;
    });
  }

  DEditorPadding get _activePadding => switch (_paddingPreset) {
    SandboxPaddingPreset.responsive => DEditorPadding.defaults,
    SandboxPaddingPreset.custom => _customSandboxPadding,
    SandboxPaddingPreset.zero => DEditorPadding.zero,
  };

  void _toggleJsonDrawer() {
    final state = _scaffoldKey.currentState;
    if (state == null) {
      return;
    }
    if (state.isEndDrawerOpen) {
      Navigator.of(context).pop();
    } else {
      state.openEndDrawer();
    }
  }

  @override
  Widget build(BuildContext context) {
    final doc = _document;
    final theme = Theme.of(context);

    return Scaffold(
      key: _scaffoldKey,
      appBar: AppBar(
        title: Text(widget.preset.name),
        actions: <Widget>[
          TextButton.icon(
            key: const ValueKey<String>('toggle-json-drawer'),
            onPressed: _toggleJsonDrawer,
            icon: const Icon(Icons.data_object),
            label: const Text('JSON'),
          ),
        ],
      ),
      endDrawer: doc == null
          ? null
          : _SerializedJsonDrawer(
              fixtureFileName: widget.preset.fileName,
              document: doc,
              validationError: _validationError,
            ),
      body: _loadError != null
          ? Center(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Text(
                  'Failed to load fixture: $_loadError',
                  style: TextStyle(color: theme.colorScheme.error),
                ),
              ),
            )
          : doc == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16),
              children: <Widget>[
                Text(
                  'SPEC FIXTURE: spec/fixtures/valid/${widget.preset.fileName}',
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: <Widget>[
                    SegmentedButton<SandboxMode>(
                      key: const ValueKey<String>('sandbox-mode-toggle'),
                      segments: const <ButtonSegment<SandboxMode>>[
                        ButtonSegment<SandboxMode>(
                          value: SandboxMode.edit,
                          label: Text('Edit Mode'),
                          icon: Icon(Icons.edit_outlined),
                        ),
                        ButtonSegment<SandboxMode>(
                          value: SandboxMode.readOnly,
                          label: Text('Read-Only'),
                          icon: Icon(Icons.visibility_outlined),
                        ),
                      ],
                      selected: <SandboxMode>{_mode},
                      onSelectionChanged: (selection) {
                        setState(() {
                          _mode = selection.first;
                        });
                      },
                    ),
                    if (_mode == SandboxMode.edit)
                      ListenableBuilder(
                        listenable: _historyController,
                        builder: (context, _) {
                          return Wrap(
                            spacing: 6,
                            children: <Widget>[
                              OutlinedButton.icon(
                                key: const ValueKey<String>(
                                  'sandbox-undo-button',
                                ),
                                onPressed: _historyController.canUndo
                                    ? _historyController.undo
                                    : null,
                                icon: const Icon(Icons.undo, size: 16),
                                label: Text(
                                  _historyController.undoDepth > 0
                                      ? 'Undo (${_historyController.undoDepth})'
                                      : 'Undo',
                                ),
                              ),
                              OutlinedButton.icon(
                                key: const ValueKey<String>(
                                  'sandbox-redo-button',
                                ),
                                onPressed: _historyController.canRedo
                                    ? _historyController.redo
                                    : null,
                                icon: const Icon(Icons.redo, size: 16),
                                label: Text(
                                  _historyController.redoDepth > 0
                                      ? 'Redo (${_historyController.redoDepth})'
                                      : 'Redo',
                                ),
                              ),
                            ],
                          );
                        },
                      ),
                    SegmentedButton<SandboxPaddingPreset>(
                      key: const ValueKey<String>('sandbox-padding-toggle'),
                      segments: const <ButtonSegment<SandboxPaddingPreset>>[
                        ButtonSegment<SandboxPaddingPreset>(
                          value: SandboxPaddingPreset.responsive,
                          label: Text('Responsive Pad'),
                        ),
                        ButtonSegment<SandboxPaddingPreset>(
                          value: SandboxPaddingPreset.custom,
                          label: Text('Custom'),
                        ),
                        ButtonSegment<SandboxPaddingPreset>(
                          value: SandboxPaddingPreset.zero,
                          label: Text('Zero'),
                        ),
                      ],
                      selected: <SandboxPaddingPreset>{_paddingPreset},
                      onSelectionChanged: (selection) {
                        setState(() {
                          _paddingPreset = selection.first;
                        });
                      },
                    ),
                    if (_mode == SandboxMode.edit)
                      FilterChip(
                        key: const ValueKey<String>('sandbox-feature-toggle'),
                        label: const Text('Enable Feature'),
                        selected: _enableFeature,
                        onSelected: (selected) {
                          setState(() {
                            _enableFeature = selected;
                          });
                        },
                      ),
                    TextButton(
                      onPressed: _resetFixture,
                      child: const Text('Reset Fixture'),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _idController,
                  decoration: InputDecoration(
                    labelText: 'Document ID',
                    border: const OutlineInputBorder(),
                    errorText: _validationError,
                  ),
                  onChanged: _updateDocumentId,
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 16,
                  runSpacing: 8,
                  children: <Widget>[
                    Text('schemaVersion: ${doc.schemaVersion}'),
                    Text('id: ${doc.id}'),
                    Text('blocks: ${doc.blocks.length}'),
                    if (_clipboardFeedback != null)
                      Text(
                        'clipboard: $_clipboardFeedback',
                        style: TextStyle(color: theme.colorScheme.primary),
                      ),
                  ],
                ),
                const SizedBox(height: 16),
                Card(
                  clipBehavior: Clip.antiAlias,
                  child: _mode == SandboxMode.edit
                      ? DEditorView(
                          key: widget.autoCreateFirstBlock || _enableFeature
                              ? ValueKey<int>(_resetVersion)
                              : null,
                          document: doc,
                          autoCreateFirstBlock: widget.autoCreateFirstBlock,
                          enableFeature: _enableFeature,
                          imageConfig: _sandboxImageConfig,
                          clipboardConfig: _sandboxClipboardConfig,
                          historyController: _historyController,
                          padding: _activePadding,
                          onChanged: _handleDocumentChanged,
                        )
                      : DEditorViewer(
                          document: doc,
                          padding: _activePadding,
                          emptyMessage: 'Empty document (0 blocks).',
                        ),
                ),
              ],
            ),
    );
  }
}

class _SerializedJsonDrawer extends StatelessWidget {
  const _SerializedJsonDrawer({
    required this.fixtureFileName,
    required this.document,
    required this.validationError,
  });

  final String fixtureFileName;
  final DocumentEnvelopeV1 document;
  final String? validationError;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final compactJson = serializeDocument(document);
    final prettyJson = serializeDocument(document, pretty: true);
    final reparsed = deserializeDocument(compactJson);
    final parityOk =
        validationError == null &&
        reparsed == document &&
        serializeDocument(reparsed) == compactJson;

    return Drawer(
      width: 340,
      child: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: <Widget>[
            Wrap(
              spacing: 8,
              runSpacing: 8,
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: <Widget>[
                Text('Serialized JSON', style: theme.textTheme.titleMedium),
                Chip(
                  label: Text(parityOk ? 'Parity OK' : 'Invalid'),
                  backgroundColor: parityOk
                      ? Colors.green.shade100
                      : Colors.red.shade100,
                ),
              ],
            ),
            Text(
              'spec/fixtures/valid/$fixtureFileName',
              style: theme.textTheme.labelSmall,
            ),
            const SizedBox(height: 16),
            Text(
              'Canonical Output (serializeDocument)',
              style: theme.textTheme.labelMedium,
            ),
            const SizedBox(height: 6),
            SelectableText(
              compactJson,
              style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
            ),
            const SizedBox(height: 16),
            Text(
              'Formatted Round-trip Output',
              style: theme.textTheme.labelMedium,
            ),
            const SizedBox(height: 6),
            SelectableText(
              prettyJson,
              style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
            ),
          ],
        ),
      ),
    );
  }
}
