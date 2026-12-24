import 'dart:convert';
import 'dart:io';

import 'package:d_editor/core.dart';
import 'package:test/test.dart';

Directory _resolveSpecFixturesDir() {
  final candidate = Directory('../../spec/fixtures');
  if (candidate.existsSync()) {
    return candidate;
  }
  final fromRepoRoot = Directory('spec/fixtures');
  if (fromRepoRoot.existsSync()) {
    return fromRepoRoot;
  }
  throw StateError(
    'Unable to locate spec/fixtures from ${Directory.current.path}',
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

void main() {
  final fixturesRoot = _resolveSpecFixturesDir();
  final validDir = Directory('${fixturesRoot.path}/valid');
  final invalidDir = Directory('${fixturesRoot.path}/invalid');

  final validFiles = _listJsonFiles(validDir);
  final invalidFiles = _listJsonFiles(invalidDir);

  group('spec/fixtures parity (pure Dart core)', () {
    test('discovers valid and invalid fixtures', () {
      expect(validFiles, isNotEmpty);
      expect(invalidFiles, isNotEmpty);
    });

    for (final file in validFiles) {
      final name = file.uri.pathSegments.last;
      test('accepts and round-trips valid fixture: $name', () {
        final rawJson = file.readAsStringSync();
        final expectedMap = jsonDecode(rawJson);

        final doc = deserializeDocument(rawJson);
        final serialized = serializeDocument(doc);
        final actualMap = jsonDecode(serialized);

        expect(actualMap, equals(expectedMap));
        expect(deserializeDocument(serialized), equals(doc));
      });
    }

    for (final file in invalidFiles) {
      final name = file.uri.pathSegments.last;
      test('rejects invalid fixture: $name', () {
        final rawJson = file.readAsStringSync();
        expect(
          () => deserializeDocument(rawJson),
          throwsA(isA<DocumentValidationException>()),
        );
      });
    }
  });
}
