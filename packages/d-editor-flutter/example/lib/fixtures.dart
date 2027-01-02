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
    name: 'Text Blocks (v1)',
    fileName: 'text-blocks.v1.json',
    assetPath: 'assets/fixtures/text-blocks.v1.json',
  ),
  FixturePreset(
    name: 'Formatted Text Blocks (v1)',
    fileName: 'formatted-text-blocks.v1.json',
    assetPath: 'assets/fixtures/formatted-text-blocks.v1.json',
  ),
  FixturePreset(
    name: 'Image Blocks (v1)',
    fileName: 'image-blocks.v1.json',
    assetPath: 'assets/fixtures/image-blocks.v1.json',
  ),
  FixturePreset(
    name: 'Feature Block (v1)',
    fileName: 'feature-block.v1.json',
    assetPath: 'assets/fixtures/feature-block.v1.json',
  ),
];
