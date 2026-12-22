import 'dart:io';

import 'package:test/test.dart';

List<File> _collectCoreDartFiles() {
  final files = <File>[];
  final coreBarrel = File('lib/core.dart');
  if (coreBarrel.existsSync()) {
    files.add(coreBarrel);
  }
  final coreDir = Directory('lib/src/core');
  if (coreDir.existsSync()) {
    for (final entity in coreDir.listSync(recursive: true)) {
      if (entity is File && entity.path.endsWith('.dart')) {
        files.add(entity);
      }
    }
  }
  files.sort((a, b) => a.path.compareTo(b.path));
  return files;
}

void main() {
  final coreFiles = _collectCoreDartFiles();
  final forbiddenPatterns = <(String, RegExp)>[
    ('package:flutter import', RegExp(r'''import\s+['"]package:flutter/''')),
    ('dart:ui import', RegExp(r'''import\s+['"]dart:ui['"]''')),
    ('ui layer import', RegExp(r'''import\s+['"][^'"]*ui[/.]''')),
  ];

  group('lib/src/core architectural boundaries', () {
    test('finds pure Dart core files', () {
      expect(coreFiles, isNotEmpty);
    });

    for (final file in coreFiles) {
      test('${file.path} has no Flutter or UI dependencies', () {
        final source = file.readAsStringSync();
        for (final (label, pattern) in forbiddenPatterns) {
          expect(
            pattern.hasMatch(source),
            isFalse,
            reason: 'Forbidden $label found in ${file.path}',
          );
        }
      });
    }
  });
}
