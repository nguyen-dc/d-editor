import 'package:d_editor/d_editor.dart';
import 'package:flutter/material.dart';

import 'fixtures.dart';

/// Interactive Widgetbook sandbox shell displaying [DEditorView] alongside a
/// toggleable live serialized JSON output drawer.
class EditorSandboxShell extends StatefulWidget {
  const EditorSandboxShell({required this.preset, super.key});

  final FixturePreset preset;

  @override
  State<EditorSandboxShell> createState() => _EditorSandboxShellState();
}

class _EditorSandboxShellState extends State<EditorSandboxShell> {
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  final TextEditingController _idController = TextEditingController();

  DocumentEnvelopeV1? _baseline;
  DocumentEnvelopeV1? _document;
  String? _loadError;
  String? _validationError;

  @override
  void initState() {
    super.initState();
    _loadFixture();
  }

  @override
  void didUpdateWidget(covariant EditorSandboxShell oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.preset.assetPath != widget.preset.assetPath) {
      _loadFixture();
    }
  }

  @override
  void dispose() {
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

  void _addPlaceholderBlock() {
    final current = _document;
    if (current == null) {
      return;
    }
    final nextIndex = current.blocks.length + 1;
    final nextBlock = BlockPlaceholder(
      id: 'blk_${nextIndex.toString().padLeft(3, '0')}',
      type: 'placeholder',
    );
    setState(() {
      _document = DocumentEnvelopeV1(
        schemaVersion: current.schemaVersion,
        id: current.id,
        blocks: <BlockPlaceholder>[...current.blocks, nextBlock],
      );
      _validationError = null;
    });
  }

  void _removeLastBlock() {
    final current = _document;
    if (current == null || current.blocks.isEmpty) {
      return;
    }
    setState(() {
      _document = DocumentEnvelopeV1(
        schemaVersion: current.schemaVersion,
        id: current.id,
        blocks: current.blocks.sublist(0, current.blocks.length - 1),
      );
      _validationError = null;
    });
  }

  void _resetFixture() {
    final baseline = _baseline;
    if (baseline == null) {
      return;
    }
    setState(() {
      _document = baseline;
      _idController.text = baseline.id;
      _validationError = null;
    });
  }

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
              padding: const EdgeInsets.all(16),
              children: <Widget>[
                Text(
                  'SPEC FIXTURE: spec/fixtures/valid/${widget.preset.fileName}',
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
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
                  spacing: 8,
                  runSpacing: 8,
                  children: <Widget>[
                    FilledButton.icon(
                      onPressed: _addPlaceholderBlock,
                      icon: const Icon(Icons.add),
                      label: const Text('Placeholder Block'),
                    ),
                    OutlinedButton.icon(
                      onPressed: doc.blocks.isEmpty ? null : _removeLastBlock,
                      icon: const Icon(Icons.remove),
                      label: const Text('Remove Last'),
                    ),
                    TextButton(
                      onPressed: _resetFixture,
                      child: const Text('Reset Fixture'),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Wrap(
                          spacing: 16,
                          runSpacing: 8,
                          children: <Widget>[
                            Text('schemaVersion: ${doc.schemaVersion}'),
                            Text('id: ${doc.id}'),
                            Text('blocks: ${doc.blocks.length}'),
                          ],
                        ),
                        const SizedBox(height: 12),
                        DEditorView(document: doc),
                        if (doc.blocks.isEmpty)
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(
                                color: theme.colorScheme.outlineVariant,
                              ),
                            ),
                            child: Text(
                              'Empty document envelope (0 blocks)',
                              textAlign: TextAlign.center,
                              style: theme.textTheme.bodySmall,
                            ),
                          )
                        else
                          ...doc.blocks.map(
                            (block) => ListTile(
                              dense: true,
                              contentPadding: EdgeInsets.zero,
                              title: Text(block.id),
                              trailing: Chip(label: Text(block.type)),
                            ),
                          ),
                      ],
                    ),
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
