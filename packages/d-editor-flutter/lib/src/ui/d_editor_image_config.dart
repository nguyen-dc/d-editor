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

/// Optional callback invoked before preview and upload to normalize or
/// transcode picked image bytes (for example converting iPhone HEIC/HEIF photos
/// to JPEG via platform or compressor plugins).
typedef DEditorImagePrepareCallback = Future<DEditorPickedImage> Function(
  DEditorPickedImage image,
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
    this.onPrepareImage,
    this.maxSizeBytes,
  });

  final DEditorImagePickCallback onPickImage;
  final DEditorImageUploadCallback onUploadImage;
  final DEditorImagePrepareCallback? onPrepareImage;
  final int? maxSizeBytes;
}

const Set<String> _heicMimeTypes = <String>{
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
};

const Set<String> _heicFtypBrands = <String>{
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'msf1',
};

String _readAsciiFourCC(Uint8List bytes, int offset) {
  if (offset + 4 > bytes.length) {
    return '';
  }
  return String.fromCharCodes(bytes.sublist(offset, offset + 4));
}

/// Inspects ISO Base Media File Format (`ftyp` box) header bytes to detect
/// iPhone/Apple HEIC and HEIF images even when MIME metadata or extensions are missing.
bool isHeicImageBytes(Uint8List bytes) {
  if (bytes.length < 12) {
    return false;
  }
  if (_readAsciiFourCC(bytes, 4) != 'ftyp') {
    return false;
  }
  final boxSize =
      (bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3];
  final scanEnd = boxSize >= 12 && boxSize < bytes.length
      ? boxSize
      : bytes.length;

  if (_heicFtypBrands.contains(_readAsciiFourCC(bytes, 8).toLowerCase())) {
    return true;
  }
  for (var offset = 16; offset + 4 <= scanEnd; offset += 4) {
    if (_heicFtypBrands.contains(
      _readAsciiFourCC(bytes, offset).toLowerCase(),
    )) {
      return true;
    }
  }
  return false;
}

/// Checks whether a picked image is in HEIC/HEIF format (by MIME type, filename
/// extension, or ISO BMFF `ftyp` magic bytes).
bool isHeicPickedImage(DEditorPickedImage image) {
  final mime = image.mimeType?.trim().toLowerCase() ?? '';
  if (_heicMimeTypes.contains(mime)) {
    return true;
  }
  final name = image.fileName.trim().toLowerCase();
  if (name.endsWith('.heic') || name.endsWith('.heif')) {
    return true;
  }
  return isHeicImageBytes(image.bytes);
}

/// Checks whether an image `src` URL or data URI appears to reference a HEIC/HEIF photo.
bool isLikelyHeicSrc(String src) {
  final trimmed = src.trim().toLowerCase();
  if (trimmed.startsWith('data:image/heic') ||
      trimmed.startsWith('data:image/heif')) {
    return true;
  }
  final withoutQuery = trimmed.split(RegExp('[?#]')).first;
  return withoutQuery.endsWith('.heic') || withoutQuery.endsWith('.heif');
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

const int _kMaxDecodedDataUriCacheEntries = 32;
final Map<String, Uint8List> _decodedDataUriCache = <String, Uint8List>{};

/// Decodes a base64 `data:image/...;base64,...` URI into raw bytes, or returns
/// `null` when [src] is not a base64 image data URI or cannot be decoded.
///
/// Decoded byte buffers are cached by [src] so repeated widget rebuilds (such
/// as hover or focus transitions) preserve [Uint8List] identity for
/// [MemoryImage] cache hits without flickering.
Uint8List? tryDecodeBase64ImageDataUri(String src) {
  final trimmed = src.trim();
  if (!trimmed.toLowerCase().startsWith('data:image/')) {
    return null;
  }
  final cached = _decodedDataUriCache[trimmed];
  if (cached != null) {
    return cached;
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
    final cleaned = trimmed
        .substring(commaIndex + 1)
        .replaceAll(RegExp(r'\s+'), '');
    final decoded = base64Decode(base64.normalize(cleaned));
    if (_decodedDataUriCache.length >= _kMaxDecodedDataUriCacheEntries) {
      _decodedDataUriCache.remove(_decodedDataUriCache.keys.first);
    }
    _decodedDataUriCache[trimmed] = decoded;
    return decoded;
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
  BoxFit fit = BoxFit.contain,
  double? width,
}) {
  final decodedBytes = tryDecodeBase64ImageDataUri(src);
  if (decodedBytes != null) {
    return Image.memory(
      decodedBytes,
      key: imageKey,
      width: width,
      fit: fit,
      semanticLabel: alt.isEmpty ? null : alt,
      errorBuilder: (context, _, _) => fallbackBuilder(context),
    );
  }
  return Image.network(
    src,
    key: imageKey,
    width: width,
    fit: fit,
    semanticLabel: alt.isEmpty ? null : alt,
    errorBuilder: (context, _, _) => fallbackBuilder(context),
  );
}
