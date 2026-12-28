import 'dart:convert';
import 'dart:io';

import 'package:d_editor/core.dart';

/// CLI helper used by `scripts/verify-parity.mjs` to round-trip all valid
/// fixtures and assert rejection of all invalid fixtures using the pure Dart core.
void main(List<String> args) {
  final fixturesRoot = args.isNotEmpty
      ? Directory(args.first)
      : Directory('../../spec/fixtures');

  final validDir = Directory('${fixturesRoot.path}/valid');
  final invalidDir = Directory('${fixturesRoot.path}/invalid');

  final validFiles = _listJsonFiles(validDir);
  final invalidFiles = _listJsonFiles(invalidDir);

  final validOutputs = <String, String>{};
  for (final file in validFiles) {
    final name = file.uri.pathSegments.last;
    final raw = file.readAsStringSync();
    final doc = deserializeDocument(raw);
    validOutputs[name] = serializeDocument(doc);
  }

  final rejectedInvalid = <String>[];
  for (final file in invalidFiles) {
    final name = file.uri.pathSegments.last;
    final raw = file.readAsStringSync();
    var rejected = false;
    try {
      deserializeDocument(raw);
    } on DocumentValidationException {
      rejected = true;
    }
    if (!rejected) {
      stderr.writeln('Expected invalid fixture "$name" to be rejected.');
      exitCode = 1;
      return;
    }
    rejectedInvalid.add(name);
  }

  final clipboardFile = File('${fixturesRoot.path}/clipboard/cases.v1.json');
  final clipboardCases =
      jsonDecode(clipboardFile.readAsStringSync()) as Map<String, Object?>;
  final clipboardOutputs = <String, String>{};

  for (final rawItem in clipboardCases['fragmentCases']! as List<Object?>) {
    final item = rawItem! as Map<String, Object?>;
    final name = item['name']! as String;
    final rawBlocks = item['blocks']! as List<Object?>;
    final blocks = <EditorBlock>[
      for (var i = 0; i < rawBlocks.length; i++)
        EditorBlock.fromJson(rawBlocks[i], index: i),
    ];
    final fragment = createClipboardFragment(blocks);
    final serialized = serializeClipboardFragment(fragment);
    final html = blocksToHtml(fragment.blocks);
    final extracted = extractClipboardFragmentFromHtml(html);
    if (extracted == null) {
      stderr.writeln(
        'Failed to extract clipboard fragment from HTML for "$name".',
      );
      exitCode = 1;
      return;
    }
    clipboardOutputs['fragment:$name'] = jsonEncode(<String, Object?>{
      'serialized': serialized,
      'extracted': serializeClipboardFragment(extracted),
      'html': html,
      'plainText': blocksToPlainText(fragment.blocks),
    });
  }

  for (final rawItem in clipboardCases['plainTextCases']! as List<Object?>) {
    final item = rawItem! as Map<String, Object?>;
    final name = item['name']! as String;
    final enableMarkdown = item['enableMarkdown']! as bool;
    final input = item['input']! as String;
    final parsed = parsePlainTextToBlocks(
      input,
      enableMarkdown: enableMarkdown,
    );
    final doc = createEmptyDocument('doc_clip_parity');
    final pasted = pasteBlocksAtSelection(
      doc,
      const EmptyPasteTarget(index: 0),
      parsed.blocks,
    );
    clipboardOutputs['plainText:$name'] = jsonEncode(<String, Object?>{
      'detectedMarkdown': parsed.detectedMarkdown,
      'truncated': parsed.truncated,
      'doc': serializeDocument(pasted.document),
      'focusBlockId': pasted.focusBlockId,
      'caretOffset': pasted.caretOffset,
    });
  }

  final rawHtmlCases =
      clipboardCases['htmlCases'] as List<Object?>? ?? const <Object?>[];
  for (final rawItem in rawHtmlCases) {
    final item = rawItem! as Map<String, Object?>;
    final name = item['name']! as String;
    final html = item['html']! as String;
    final allowDataUri = item['allowDataUriImageUpload']! as bool;
    final allowRemote = item['allowRemoteImageImport']! as bool;
    final parsed = parseHtmlToBlocks(
      html,
      allowDataUriImageUpload: allowDataUri,
      allowRemoteImageImport: allowRemote,
    );
    final doc = createEmptyDocument('doc_html_parity');
    final pasted = pasteBlocksAtSelection(
      doc,
      const EmptyPasteTarget(index: 0),
      parsed.blocks,
    );
    clipboardOutputs['html:$name'] = jsonEncode(<String, Object?>{
      'fromEditorFragment': parsed.fromEditorFragment,
      'hasStructuredHtml': parsed.hasStructuredHtml,
      'skippedImageCount': parsed.skippedImageCount,
      'truncated': parsed.truncated,
      'pendingImages': parsed.pendingImages
          .map((entry) => entry.toJson())
          .toList(growable: false),
      'doc': serializeDocument(pasted.document),
      'pastedBlockIds': pasted.pastedBlockIds,
      'focusBlockId': pasted.focusBlockId,
      'caretOffset': pasted.caretOffset,
    });
  }

  stdout.writeln(
    jsonEncode(<String, Object?>{
      'valid': validOutputs,
      'rejectedInvalid': rejectedInvalid,
      'clipboard': clipboardOutputs,
    }),
  );
}

List<File> _listJsonFiles(Directory dir) {
  final files =
      dir
          .listSync()
          .whereType<File>()
          .where((file) => file.path.endsWith('.json'))
          .toList()
        ..sort((a, b) => a.path.compareTo(b.path));
  return files;
}
