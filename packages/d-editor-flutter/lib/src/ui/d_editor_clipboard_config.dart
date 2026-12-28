import 'package:flutter/services.dart';

import '../core/clipboard.dart';
import '../core/document.dart';
import '../core/marks.dart';
import 'd_editor_image_config.dart';

/// Default concurrency cap when uploading multiple pasted images.
const int defaultMaxConcurrentImageUploads = 3;

/// Optional host-side URL re-upload hook for remote `http(s)://` images inside
/// pasted HTML. Because `d-editor` is strictly upload-only, remote image URLs
/// in pasted HTML are stripped unless this callback is provided.
typedef DEditorImageUrlImportCallback =
    Future<DEditorImageUploadResult> Function(
      String url, {
      required String blockId,
      void Function(double progress)? onProgress,
    });

/// Multi-format clipboard payload exchanged between [DEditorView] and an
/// optional host clipboard integration (such as `super_clipboard`).
final class DEditorClipboardPayload {
  const DEditorClipboardPayload({
    this.plainText,
    this.html,
    this.fragmentJson,
    this.images = const <DEditorPickedImage>[],
  });

  final String? plainText;
  final String? html;
  final String? fragmentJson;
  final List<DEditorPickedImage> images;
}

/// Optional host callback to read a rich clipboard payload.
typedef DEditorClipboardReadCallback =
    Future<DEditorClipboardPayload?> Function();

/// Optional host callback to write a rich clipboard payload.
typedef DEditorClipboardWriteCallback = Future<void> Function(
  DEditorClipboardPayload payload,
);

/// Configuration for copy, cut, duplicate, and paste behavior in [DEditorView].
final class DEditorClipboardConfig {
  const DEditorClipboardConfig({
    this.enableMarkdownPaste = true,
    this.enableHtmlPaste = true,
    this.maxPastedBlocks = defaultMaxPastedBlocks,
    this.maxConcurrentImageUploads = defaultMaxConcurrentImageUploads,
    this.onReadClipboard,
    this.onWriteClipboard,
    this.onImportImageUrl,
    this.onPasteFeedback,
  });

  /// Automatically convert Markdown headings (`#`, `##`, `###`) and paragraphs
  /// when pasting plain text. Defaults to `true`.
  final bool enableMarkdownPaste;

  /// Parse rich HTML payloads (`<h1>`–`<h6>`, `<p>`, lists, tables, figures)
  /// when pasting from external apps or `DEditorViewer`. Defaults to `true`.
  final bool enableHtmlPaste;

  /// Maximum number of blocks created from a single paste operation.
  final int maxPastedBlocks;

  /// Maximum concurrent image upload/import tasks when pasting multiple images.
  final int maxConcurrentImageUploads;

  /// Optional custom clipboard reader (for rich HTML, binary images, or custom MIME).
  final DEditorClipboardReadCallback? onReadClipboard;

  /// Optional custom clipboard writer (for rich HTML or custom MIME support).
  final DEditorClipboardWriteCallback? onWriteClipboard;

  /// Optional host-side URL re-upload hook for remote `http(s)://` images inside
  /// pasted HTML.
  final DEditorImageUrlImportCallback? onImportImageUrl;

  /// Optional callback invoked with short status feedback after clipboard actions.
  final ValueChanged<String>? onPasteFeedback;
}

/// Parsed blocks and/or direct pasted images resolved from a Flutter clipboard read.
final class FlutterClipboardReadResult {
  const FlutterClipboardReadResult({
    required this.blocks,
    this.images = const <DEditorPickedImage>[],
    this.pendingImages = const <PendingPastedImage>[],
    this.skippedImageCount = 0,
    required this.preserveSingleBlockType,
    required this.truncated,
    required this.detectedMarkdown,
    this.fromHtml = false,
  });

  final List<EditorBlock> blocks;
  final List<DEditorPickedImage> images;
  final List<PendingPastedImage> pendingImages;
  final int skippedImageCount;
  final bool preserveSingleBlockType;
  final bool truncated;
  final bool detectedMarkdown;
  final bool fromHtml;
}

final class _CachedClipboardSnapshot {
  const _CachedClipboardSnapshot({
    required this.plainText,
    required this.fragment,
    this.preserveSingleBlockType = true,
  });

  final String plainText;
  final ClipboardFragmentV1 fragment;
  final bool preserveSingleBlockType;
}

_CachedClipboardSnapshot? _lastCopiedSnapshot;

final RegExp _rasterDataUriMimePattern = RegExp(
  r'^data:(image\/(png|jpeg|jpg|gif|webp|avif|bmp|heic|heif))(?:;[^,]*)?;base64,',
  caseSensitive: false,
);

const Map<String, String> _mimeToExtension = <String, String>{
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

/// Clears the in-memory rich clipboard fallback cache (useful for tests or
/// when copying partial plain text).
void resetFlutterClipboardCache() {
  _lastCopiedSnapshot = null;
}

/// Decodes a raster `data:image/...;base64,...` URI into a [DEditorPickedImage]
/// ready to pass through [DEditorImageConfig.onUploadImage]. Returns `null`
/// for invalid or non-raster URIs (such as `image/svg+xml`).
DEditorPickedImage? decodeDataUriToPickedImage(
  String dataUri, {
  String fallbackBaseName = 'pasted-image',
}) {
  final trimmed = dataUri.trim();
  final match = _rasterDataUriMimePattern.firstMatch(trimmed);
  if (match == null) {
    return null;
  }
  final rawMime = match.group(1)!.toLowerCase();
  final normalizedMime = rawMime == 'image/jpg' ? 'image/jpeg' : rawMime;
  final bytes = tryDecodeBase64ImageDataUri(trimmed);
  if (bytes == null || bytes.isEmpty) {
    return null;
  }
  final ext = _mimeToExtension[normalizedMime] ?? '.png';
  final cleanBase = fallbackBaseName.trim().isNotEmpty
      ? fallbackBaseName.trim()
      : 'pasted-image';
  return DEditorPickedImage(
    bytes: bytes,
    fileName: '$cleanBase$ext',
    mimeType: normalizedMime,
  );
}

/// Writes `d-editor` [blocks] to the Flutter clipboard (plus an in-memory rich
/// fragment snapshot so internal same-app copy/paste stays lossless even when
/// using Flutter's plain-text `Clipboard`).
Future<bool> writeBlocksToFlutterClipboard(
  List<EditorBlock> blocks, {
  DEditorClipboardConfig? config,
}) async {
  if (blocks.isEmpty) {
    return false;
  }

  final fragment = createClipboardFragment(blocks);
  final fragmentJson = serializeClipboardFragment(fragment);
  final html = blocksToHtml(fragment.blocks);
  final plainText = blocksToPlainText(fragment.blocks);

  _lastCopiedSnapshot = _CachedClipboardSnapshot(
    plainText: plainText,
    fragment: fragment,
  );

  final payload = DEditorClipboardPayload(
    plainText: plainText,
    html: html,
    fragmentJson: fragmentJson,
  );

  try {
    if (config?.onWriteClipboard != null) {
      await config!.onWriteClipboard!(payload);
    } else {
      await Clipboard.setData(ClipboardData(text: plainText));
    }
    return true;
  } on Object {
    return false;
  }
}

/// Writes a partial inline text selection (with optional [marks]) to the
/// Flutter clipboard so pasting inline into another `Plain text` block
/// preserves formatting without replacing the entire target block.
Future<bool> writeInlineSelectionToFlutterClipboard(
  String text,
  List<TextMark> marks, {
  DEditorClipboardConfig? config,
}) async {
  if (text.isEmpty) {
    return false;
  }

  final block = createTextBlock('clip_inline', text, marks);
  final fragment = createClipboardFragment(<EditorBlock>[block]);
  final html = '<p>${renderInlineMarksHtml(text, marks)}</p>';

  _lastCopiedSnapshot = _CachedClipboardSnapshot(
    plainText: text,
    fragment: fragment,
    preserveSingleBlockType: false,
  );

  final payload = DEditorClipboardPayload(plainText: text, html: html);
  try {
    if (config?.onWriteClipboard != null) {
      await config!.onWriteClipboard!(payload);
    } else {
      await Clipboard.setData(ClipboardData(text: text));
    }
    return true;
  } on Object {
    return false;
  }
}

/// Reads `d-editor` blocks (and/or direct pasted images) from the Flutter
/// clipboard in priority order:
/// 1. plain-text-only override (`Cmd/Ctrl+Shift+V`)
/// 2. custom fragment JSON
/// 3. embedded HTML fragment (`data-d-editor-fragment`)
/// 4. direct binary images (`payload.images`)
/// 5. rich HTML (`parseHtmlToBlocks`, with Markdown fallback when HTML is flat)
/// 6. in-memory same-app cache
/// 7. plain-text / Markdown parser
Future<FlutterClipboardReadResult?> readBlocksFromFlutterClipboard({
  DEditorClipboardConfig? config,
  bool plainTextOnly = false,
  bool allowDataUriImageUpload = false,
  bool allowRemoteImageImport = false,
}) async {
  final enableMarkdown = config?.enableMarkdownPaste ?? true;
  final enableHtml = config?.enableHtmlPaste ?? true;
  final rawMax = config?.maxPastedBlocks ?? defaultMaxPastedBlocks;
  final maxBlocks = rawMax < 1 ? 1 : rawMax;

  DEditorClipboardPayload? payload;
  try {
    if (config?.onReadClipboard != null) {
      payload = await config!.onReadClipboard!();
    } else {
      final data = await Clipboard.getData(Clipboard.kTextPlain);
      payload = DEditorClipboardPayload(plainText: data?.text);
    }
  } on Object {
    return null;
  }

  if (payload == null) {
    return null;
  }

  final rawPlain = payload.plainText ?? '';

  if (plainTextOnly) {
    if (rawPlain.isEmpty) {
      return null;
    }
    final parsed = parsePlainTextToBlocks(
      rawPlain,
      enableMarkdown: false,
      maxBlocks: maxBlocks,
    );
    return FlutterClipboardReadResult(
      blocks: parsed.blocks,
      preserveSingleBlockType: false,
      truncated: parsed.truncated,
      detectedMarkdown: false,
    );
  }

  final fragmentJson = payload.fragmentJson;
  if (fragmentJson != null && fragmentJson.isNotEmpty) {
    final fragment = tryDeserializeClipboardFragment(fragmentJson);
    if (fragment != null) {
      final truncated = fragment.blocks.length > maxBlocks;
      return FlutterClipboardReadResult(
        blocks: truncated
            ? fragment.blocks.sublist(0, maxBlocks)
            : fragment.blocks,
        preserveSingleBlockType: true,
        truncated: truncated,
        detectedMarkdown: false,
      );
    }
  }

  final html = payload.html ?? '';
  if (html.isNotEmpty) {
    final fragment = extractClipboardFragmentFromHtml(html);
    if (fragment != null) {
      final truncated = fragment.blocks.length > maxBlocks;
      return FlutterClipboardReadResult(
        blocks: truncated
            ? fragment.blocks.sublist(0, maxBlocks)
            : fragment.blocks,
        preserveSingleBlockType: true,
        truncated: truncated,
        detectedMarkdown: false,
        fromHtml: true,
      );
    }
  }

  final directImages = payload.images
      .where((img) => img.bytes.isNotEmpty)
      .toList(growable: false);
  if (directImages.isNotEmpty) {
    final htmlHasTextContent =
        enableHtml &&
        html.isNotEmpty &&
        parseHtmlToBlocks(
          html,
          maxBlocks: maxBlocks,
        ).blocks.any((block) => block is! ImageBlock);
    if (!htmlHasTextContent) {
      final truncated = directImages.length > maxBlocks;
      return FlutterClipboardReadResult(
        blocks: const <EditorBlock>[],
        images: List<DEditorPickedImage>.unmodifiable(
          truncated ? directImages.sublist(0, maxBlocks) : directImages,
        ),
        preserveSingleBlockType: false,
        truncated: truncated,
        detectedMarkdown: false,
      );
    }
  }

  if (enableHtml && html.isNotEmpty) {
    final htmlParsed = parseHtmlToBlocks(
      html,
      maxBlocks: maxBlocks,
      allowDataUriImageUpload: allowDataUriImageUpload,
      allowRemoteImageImport: allowRemoteImageImport,
    );

    if (!htmlParsed.hasStructuredHtml &&
        enableMarkdown &&
        rawPlain.isNotEmpty) {
      final plainParsed = parsePlainTextToBlocks(
        rawPlain,
        maxBlocks: maxBlocks,
      );
      if (plainParsed.detectedMarkdown) {
        return FlutterClipboardReadResult(
          blocks: plainParsed.blocks,
          preserveSingleBlockType: false,
          truncated: plainParsed.truncated,
          detectedMarkdown: true,
        );
      }
    }

    if (htmlParsed.blocks.isNotEmpty || htmlParsed.skippedImageCount > 0) {
      return FlutterClipboardReadResult(
        blocks: htmlParsed.blocks,
        pendingImages: htmlParsed.pendingImages,
        skippedImageCount: htmlParsed.skippedImageCount,
        preserveSingleBlockType: htmlParsed.fromEditorFragment,
        truncated: htmlParsed.truncated,
        detectedMarkdown: false,
        fromHtml: true,
      );
    }
  }

  final cached = _lastCopiedSnapshot;
  if (cached != null && rawPlain == cached.plainText) {
    final fragment = cached.fragment;
    final truncated = fragment.blocks.length > maxBlocks;
    return FlutterClipboardReadResult(
      blocks: truncated
          ? fragment.blocks.sublist(0, maxBlocks)
          : fragment.blocks,
      preserveSingleBlockType: cached.preserveSingleBlockType,
      truncated: truncated,
      detectedMarkdown: false,
    );
  }

  if (rawPlain.isEmpty) {
    return null;
  }

  final parsed = parsePlainTextToBlocks(
    rawPlain,
    enableMarkdown: enableMarkdown,
    maxBlocks: maxBlocks,
  );
  return FlutterClipboardReadResult(
    blocks: parsed.blocks,
    preserveSingleBlockType: false,
    truncated: parsed.truncated,
    detectedMarkdown: parsed.detectedMarkdown,
  );
}
