import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/widgets.dart';

/// Image bytes and metadata returned by a host-provided picker callback.
final class DEditorPickedImage {
  const DEditorPickedImage({
    required this.bytes,
    required this.fileName,
    this.mimeType,
  });

  final Uint8List bytes;
  final String fileName;
  final String? mimeType;
}

/// Result returned by a host-provided image upload callback.
final class DEditorImageUploadResult {
  const DEditorImageUploadResult({required this.src, this.alt});

  final String src;
  final String? alt;
}

/// Callback invoked when the user asks to choose an image in [DEditorView].
typedef DEditorImagePickCallback = Future<DEditorPickedImage?> Function(
  BuildContext context,
);

/// Callback invoked to upload a chosen [DEditorPickedImage] to the host backend.
typedef DEditorImageUploadCallback = Future<DEditorImageUploadResult> Function(
  DEditorPickedImage image, {
  required String blockId,
  void Function(double progress)? onProgress,
});

/// Host-provided callbacks for choosing and uploading images in [DEditorView].
final class DEditorImageConfig {
  const DEditorImageConfig({
    required this.onPickImage,
    required this.onUploadImage,
    this.maxSizeBytes,
  });

  final DEditorImagePickCallback onPickImage;
  final DEditorImageUploadCallback onUploadImage;
  final int? maxSizeBytes;
}

/// Checks whether an image `src` uses a safe renderable scheme (`http:`, `https:`,
/// `data:image/`, or a relative path).
bool isSafeImageSrc(String src) {
  final trimmed = src.trim();
  if (trimmed.isEmpty) {
    return false;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  if (trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return true;
  }
  final lower = trimmed.toLowerCase();
  return lower.startsWith('https://') ||
      lower.startsWith('http://') ||
      lower.startsWith('data:image/');
}

/// Decodes a base64 `data:image/...;base64,...` URI into raw bytes, or returns
/// `null` when [src] is not a base64 image data URI or cannot be decoded.
Uint8List? tryDecodeBase64ImageDataUri(String src) {
  final trimmed = src.trim();
  if (!trimmed.toLowerCase().startsWith('data:image/')) {
    return null;
  }
  final commaIndex = trimmed.indexOf(',');
  if (commaIndex == -1) {
    return null;
  }
  final metadata = trimmed.substring(0, commaIndex).toLowerCase();
  if (!metadata.contains(';base64')) {
    return null;
  }
  try {
    return base64Decode(trimmed.substring(commaIndex + 1));
  } on FormatException {
    return null;
  }
}

/// Builds a Flutter [Widget] that safely renders a validated image `src`
/// (supporting both `http(s)` network URLs and base64 `data:image/` URIs).
Widget buildSafeEditorImage({
  required String src,
  required String alt,
  required Widget Function(BuildContext context) fallbackBuilder,
  Key? imageKey,
}) {
  final decodedBytes = tryDecodeBase64ImageDataUri(src);
  if (decodedBytes != null) {
    return Image.memory(
      decodedBytes,
      key: imageKey,
      fit: BoxFit.contain,
      semanticLabel: alt.isEmpty ? null : alt,
      errorBuilder: (context, _, _) => fallbackBuilder(context),
    );
  }
  return Image.network(
    src,
    key: imageKey,
    fit: BoxFit.contain,
    semanticLabel: alt.isEmpty ? null : alt,
    errorBuilder: (context, _, _) => fallbackBuilder(context),
  );
}
