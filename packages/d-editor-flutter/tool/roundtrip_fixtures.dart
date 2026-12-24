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

  stdout.writeln(
    jsonEncode(<String, Object?>{
      'valid': validOutputs,
      'rejectedInvalid': rejectedInvalid,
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
