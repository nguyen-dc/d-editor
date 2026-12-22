import 'package:d_editor/core.dart';
import 'package:flutter/services.dart';

/// Descriptor for a fixture JSON file from `spec/fixtures/valid/`.
final class FixturePreset {
  const FixturePreset({
    required this.name,
    required this.fileName,
    required this.assetPath,
  });

  final String name;
  final String fileName;
  final String assetPath;

  Future<DocumentEnvelopeV1> load({AssetBundle? bundle}) async {
    final rawJson = await (bundle ?? rootBundle).loadString(assetPath);
    return deserializeDocument(rawJson);
  }
}

/// Shared fixture presets backed by `spec/fixtures/valid/` via `assets/fixtures/`.
const List<FixturePreset> validFixturePresets = <FixturePreset>[
  FixturePreset(
    name: 'Empty Document (v1)',
    fileName: 'empty-document.v1.json',
    assetPath: 'assets/fixtures/empty-document.v1.json',
  ),
  FixturePreset(
    name: 'Placeholder Blocks (v1)',
    fileName: 'placeholder-blocks.v1.json',
    assetPath: 'assets/fixtures/placeholder-blocks.v1.json',
  ),
];
