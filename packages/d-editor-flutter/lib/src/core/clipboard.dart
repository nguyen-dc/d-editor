import 'dart:convert';

import 'document.dart';
import 'marks.dart';

/// Supported clipboard fragment wire version.
const int clipboardFragmentVersion = 1;

/// Custom MIME type written on platforms supporting multi-MIME clipboards.
const String dEditorClipboardMime = 'application/x-d-editor-blocks+json';

/// HTML data attribute carrying the canonical clipboard fragment JSON.
const String dEditorClipboardHtmlAttr = 'data-d-editor-fragment';

/// Default safety cap on the number of blocks created from a single paste.
const int defaultMaxPastedBlocks = 100;

const Set<String> _fragmentAllowedKeys = <String>{
  'clipboardVersion',
  'schemaVersion',
  'blocks',
};

final RegExp _htmlEntityPattern = RegExp(
  r'&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos|#39|nbsp|ndash|mdash|lsquo|rsquo|ldquo|rdquo|hellip|bull|copy);',
);

final RegExp _doubleQuotedFragmentPattern = RegExp(
  '$dEditorClipboardHtmlAttr\\s*=\\s*"([^"]*)"',
);

final RegExp _singleQuotedFragmentPattern = RegExp(
  "$dEditorClipboardHtmlAttr\\s*=\\s*'([^']*)'",
);

final RegExp _blankLineSplitPattern = RegExp(r'\n[ \t]*\n+');
final RegExp _atxHeadingPattern = RegExp(
  r'^(#{1,6})[ \t]+(.+?)(?:[ \t]+#+[ \t]*)?$',
);
final RegExp _fenceLinePattern = RegExp(r'^[ \t]{0,3}(`{3,}|~{3,})');
final RegExp _horizontalRulePattern = RegExp(
  r'^[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$',
);

/// Canonical versioned clipboard payload shared across Web and Flutter.
final class ClipboardFragmentV1 {
  ClipboardFragmentV1({
    required List<EditorBlock> blocks,
    this.clipboardVersion = clipboardFragmentVersion,
    this.schemaVersion = documentSchemaVersion,
  }) : blocks = List<EditorBlock>.unmodifiable(blocks) {
    if (clipboardVersion != clipboardFragmentVersion) {
      throw const DocumentValidationException(
        '"clipboardVersion" must be integer $clipboardFragmentVersion.',
      );
    }
    if (schemaVersion != documentSchemaVersion) {
      throw const DocumentValidationException(
        '"schemaVersion" must be integer $documentSchemaVersion.',
      );
    }
    if (this.blocks.isEmpty) {
      throw const DocumentValidationException(
        'Clipboard fragment "blocks" must be a non-empty array.',
      );
    }
  }

  factory ClipboardFragmentV1.fromJson(Object? input) {
    if (input is! Map<String, Object?>) {
      throw const DocumentValidationException(
        'Clipboard fragment must be a JSON object.',
      );
    }
    for (final key in input.keys) {
      if (!_fragmentAllowedKeys.contains(key)) {
        throw DocumentValidationException(
          'Unexpected property "$key" in clipboard fragment.',
        );
      }
    }

    final rawClipboardVersion = input['clipboardVersion'];
    if (rawClipboardVersion is! int ||
        rawClipboardVersion != clipboardFragmentVersion) {
      throw const DocumentValidationException(
        '"clipboardVersion" must be integer $clipboardFragmentVersion.',
      );
    }

    final rawSchemaVersion = input['schemaVersion'];
    if (rawSchemaVersion is! int || rawSchemaVersion != documentSchemaVersion) {
      throw const DocumentValidationException(
        '"schemaVersion" must be integer $documentSchemaVersion.',
      );
    }

    final rawBlocks = input['blocks'];
    if (rawBlocks is! List<Object?> || rawBlocks.isEmpty) {
      throw const DocumentValidationException(
        'Clipboard fragment "blocks" must be a non-empty array.',
      );
    }

    final blocks = <EditorBlock>[
      for (var i = 0; i < rawBlocks.length; i++)
        EditorBlock.fromJson(rawBlocks[i], index: i),
    ];

    return ClipboardFragmentV1(
      clipboardVersion: rawClipboardVersion,
      schemaVersion: rawSchemaVersion,
      blocks: blocks,
    );
  }

  final int clipboardVersion;
  final int schemaVersion;
  final List<EditorBlock> blocks;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'clipboardVersion': clipboardVersion,
      'schemaVersion': schemaVersion,
      'blocks': blocks.map((block) => block.toJson()).toList(growable: false),
    };
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    if (other is! ClipboardFragmentV1 ||
        other.clipboardVersion != clipboardVersion ||
        other.schemaVersion != schemaVersion ||
        other.blocks.length != blocks.length) {
      return false;
    }
    for (var i = 0; i < blocks.length; i++) {
      if (other.blocks[i] != blocks[i]) {
        return false;
      }
    }
    return true;
  }

  @override
  int get hashCode =>
      Object.hash(clipboardVersion, schemaVersion, Object.hashAll(blocks));
}

/// Result returned by [parsePlainTextToBlocks].
final class ParsePlainTextResult {
  const ParsePlainTextResult({
    required this.blocks,
    required this.truncated,
    required this.detectedMarkdown,
  });

  final List<EditorBlock> blocks;
  final bool truncated;
  final bool detectedMarkdown;
}

/// Kind of image source discovered inside pasted HTML awaiting upload/import.
enum PendingPastedImageKind {
  dataUri('data-uri'),
  remoteUrl('remote-url');

  const PendingPastedImageKind(this.wireValue);

  final String wireValue;
}

/// Metadata linking an emitted placeholder [ImageBlock] (`src: ''`) to its
/// source URI/URL so the UI layer can upload or import it.
final class PendingPastedImage {
  const PendingPastedImage({
    required this.blockIndex,
    required this.kind,
    required this.source,
    required this.alt,
    this.caption,
  });

  final int blockIndex;
  final PendingPastedImageKind kind;
  final String source;
  final String alt;
  final String? caption;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'blockIndex': blockIndex,
      'kind': kind.wireValue,
      'source': source,
      'alt': alt,
      if (caption != null) 'caption': caption,
    };
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is PendingPastedImage &&
        other.blockIndex == blockIndex &&
        other.kind == kind &&
        other.source == source &&
        other.alt == alt &&
        other.caption == caption;
  }

  @override
  int get hashCode => Object.hash(blockIndex, kind, source, alt, caption);
}

/// Result returned by [parseHtmlToBlocks].
final class ParseHtmlResult {
  const ParseHtmlResult({
    required this.blocks,
    required this.pendingImages,
    required this.skippedImageCount,
    required this.truncated,
    required this.fromEditorFragment,
    required this.hasStructuredHtml,
  });

  final List<EditorBlock> blocks;
  final List<PendingPastedImage> pendingImages;
  final int skippedImageCount;
  final bool truncated;
  final bool fromEditorFragment;
  final bool hasStructuredHtml;
}

bool _isSafeExportImageUrl(String src) {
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

/// Escapes special HTML characters for safe attribute and text serialization.
String escapeHtml(String value) {
  return value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
}

/// Decodes basic named and numeric HTML entities.
String unescapeHtml(String value) {
  return value.replaceAllMapped(_htmlEntityPattern, (match) {
    final entity = match.group(1)!;
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
      case '#39':
        return "'";
      case 'nbsp':
        return '\u00A0';
      case 'ndash':
        return '\u2013';
      case 'mdash':
        return '\u2014';
      case 'lsquo':
        return '\u2018';
      case 'rsquo':
        return '\u2019';
      case 'ldquo':
        return '\u201C';
      case 'rdquo':
        return '\u201D';
      case 'hellip':
        return '\u2026';
      case 'bull':
        return '\u2022';
      case 'copy':
        return '\u00A9';
      default:
        if (entity.startsWith('#x') || entity.startsWith('#X')) {
          final codePoint = int.tryParse(entity.substring(2), radix: 16);
          if (codePoint != null && codePoint >= 0 && codePoint <= 0x10ffff) {
            return String.fromCharCode(codePoint);
          }
          return match.group(0)!;
        }
        if (entity.startsWith('#')) {
          final codePoint = int.tryParse(entity.substring(1), radix: 10);
          if (codePoint != null && codePoint >= 0 && codePoint <= 0x10ffff) {
            return String.fromCharCode(codePoint);
          }
          return match.group(0)!;
        }
        return match.group(0)!;
    }
  });
}

/// Creates a validated [ClipboardFragmentV1].
ClipboardFragmentV1 createClipboardFragment(List<EditorBlock> blocks) {
  return ClipboardFragmentV1(blocks: blocks);
}

/// Parses and validates a decoded JSON value as [ClipboardFragmentV1].
ClipboardFragmentV1 parseClipboardFragment(Object? input) {
  return ClipboardFragmentV1.fromJson(input);
}

/// Serializes [fragment] to canonical JSON.
String serializeClipboardFragment(ClipboardFragmentV1 fragment) {
  return jsonEncode(fragment.toJson());
}

/// Decodes and validates a canonical JSON clipboard fragment string.
ClipboardFragmentV1 deserializeClipboardFragment(String json) {
  final Object? decoded;
  try {
    decoded = jsonDecode(json);
  } on FormatException catch (error) {
    throw DocumentValidationException(
      'Invalid clipboard fragment JSON: ${error.message}',
    );
  }
  return parseClipboardFragment(decoded);
}

/// Attempts to decode [json] as [ClipboardFragmentV1], returning `null` on failure.
ClipboardFragmentV1? tryDeserializeClipboardFragment(String json) {
  try {
    return deserializeClipboardFragment(json);
  } on DocumentValidationException {
    return null;
  }
}

/// Renders [text] and its inline [marks] to canonical nested semantic HTML
/// (`<strong>`, `<em>`, `<u>`, `<s>`, with `\n` encoded as `<br>`).
String renderInlineMarksHtml(
  String text, [
  List<TextMark> marks = const <TextMark>[],
]) {
  if (text.isEmpty) {
    return '';
  }
  final segments = splitTextWithMarks(text, marks);
  final buffer = StringBuffer();
  for (final segment in segments) {
    var html = escapeHtml(segment.text).replaceAll('\n', '<br>');
    if (segment.styles.contains(InlineTextStyle.strikethrough)) {
      html = '<s>$html</s>';
    }
    if (segment.styles.contains(InlineTextStyle.underline)) {
      html = '<u>$html</u>';
    }
    if (segment.styles.contains(InlineTextStyle.italic)) {
      html = '<em>$html</em>';
    }
    if (segment.styles.contains(InlineTextStyle.bold)) {
      html = '<strong>$html</strong>';
    }
    buffer.write(html);
  }
  return buffer.toString();
}

/// Exports [blocks] as semantic HTML carrying the canonical `data-d-editor-fragment`.
String blocksToHtml(List<EditorBlock> blocks) {
  final fragment = createClipboardFragment(blocks);
  final serialized = serializeClipboardFragment(fragment);
  final parts = <String>[];

  for (final block in fragment.blocks) {
    switch (block) {
      case HeadingBlock():
        final tag = 'h${block.level}';
        final htmlText = escapeHtml(block.text).replaceAll('\n', '<br>');
        parts.add('<$tag>$htmlText</$tag>');
      case TextBlock():
        final htmlText = renderInlineMarksHtml(block.text, block.marks);
        parts.add('<p>$htmlText</p>');
      case ImageLikeBlock():
        final imgTag = _isSafeExportImageUrl(block.src)
            ? '<img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt)}">'
            : '';
        final caption = block.caption;
        final captionTag = caption != null && caption.isNotEmpty
            ? '<figcaption>${renderInlineMarksHtml(caption, block.captionMarks)}</figcaption>'
            : '';
        parts.add('<figure>$imgTag$captionTag</figure>');
    }
  }

  return '<div $dEditorClipboardHtmlAttr="${escapeHtml(serialized)}">${parts.join()}</div>';
}

/// Extracts an embedded [ClipboardFragmentV1] from an HTML string without DOM access.
ClipboardFragmentV1? extractClipboardFragmentFromHtml(String html) {
  if (html.isEmpty) {
    return null;
  }
  final doubleQuoted = _doubleQuotedFragmentPattern.firstMatch(html);
  final singleQuoted = doubleQuoted == null
      ? _singleQuotedFragmentPattern.firstMatch(html)
      : null;
  final rawAttr = doubleQuoted?.group(1) ?? singleQuoted?.group(1);
  if (rawAttr == null || rawAttr.isEmpty) {
    return null;
  }
  return tryDeserializeClipboardFragment(unescapeHtml(rawAttr));
}

/// Exports [blocks] to clean, readable plain text separated by blank lines.
String blocksToPlainText(List<EditorBlock> blocks) {
  final parts = <String>[];
  for (final block in blocks) {
    switch (block) {
      case TextLikeBlock():
        parts.add(block.text);
      case ImageLikeBlock():
        final caption = block.caption;
        if (caption != null && caption.isNotEmpty) {
          parts.add(caption);
        } else if (block.alt.isNotEmpty) {
          parts.add(block.alt);
        } else if (block.src.isNotEmpty) {
          parts.add(block.src);
        } else {
          parts.add('');
        }
    }
  }
  return parts.join('\n\n');
}

/// Normalizes line endings and strips BOM/NUL control characters.
String normalizeClipboardText(String rawText) {
  return rawText
      .replaceAll('\uFEFF', '')
      .replaceAll('\u0000', '')
      .replaceAll('\r\n', '\n')
      .replaceAll('\r', '\n');
}

/// Parses plain text (with optional Markdown heading/paragraph detection)
/// into canonical v1 blocks.
ParsePlainTextResult parsePlainTextToBlocks(
  String rawText, {
  bool enableMarkdown = true,
  int maxBlocks = defaultMaxPastedBlocks,
}) {
  final effectiveMaxBlocks = maxBlocks < 1 ? 1 : maxBlocks;
  final normalized = normalizeClipboardText(rawText);

  if (normalized.isEmpty) {
    return const ParsePlainTextResult(
      blocks: <EditorBlock>[],
      truncated: false,
      detectedMarkdown: false,
    );
  }

  final allBlocks = <EditorBlock>[];
  var detectedMarkdown = false;

  void pushText(String text) {
    allBlocks.add(createTextBlock('paste_${allBlocks.length + 1}', text));
  }

  void pushHeading(int level, String text) {
    allBlocks.add(
      createHeadingBlock('paste_${allBlocks.length + 1}', level, text),
    );
  }

  if (!enableMarkdown) {
    final paragraphs = normalized.split(_blankLineSplitPattern);
    final nonEmpty = paragraphs.where((chunk) => chunk.isNotEmpty).toList();
    if (nonEmpty.isEmpty) {
      pushText(normalized);
    } else {
      for (final chunk in nonEmpty) {
        pushText(chunk);
      }
    }
  } else {
    final lines = normalized.split('\n');
    final paragraphBuffer = <String>[];
    String? activeFenceChar;
    var activeFenceLength = 0;

    void flushParagraph() {
      if (paragraphBuffer.isNotEmpty) {
        pushText(paragraphBuffer.join('\n'));
        paragraphBuffer.clear();
      }
    }

    for (final line in lines) {
      final fenceMatch = _fenceLinePattern.firstMatch(line);
      if (activeFenceChar != null) {
        paragraphBuffer.add(line);
        if (fenceMatch != null) {
          final fence = fenceMatch.group(1)!;
          if (fence[0] == activeFenceChar &&
              fence.length >= activeFenceLength &&
              line.trim().length == fence.length) {
            activeFenceChar = null;
            activeFenceLength = 0;
          }
        }
        continue;
      }

      if (fenceMatch != null) {
        flushParagraph();
        final fence = fenceMatch.group(1)!;
        activeFenceChar = fence[0];
        activeFenceLength = fence.length;
        paragraphBuffer.add(line);
        continue;
      }

      if (line.trim().isEmpty) {
        flushParagraph();
        continue;
      }

      final headingMatch = _atxHeadingPattern.firstMatch(line);
      if (headingMatch != null) {
        flushParagraph();
        final rawLevel = headingMatch.group(1)!.length;
        final clampedLevel = rawLevel <= 1
            ? 1
            : rawLevel == 2
            ? 2
            : 3;
        pushHeading(clampedLevel, headingMatch.group(2)!.trim());
        detectedMarkdown = true;
        continue;
      }

      if (_horizontalRulePattern.hasMatch(line)) {
        flushParagraph();
        detectedMarkdown = true;
        continue;
      }

      paragraphBuffer.add(line);
    }

    flushParagraph();

    if (allBlocks.isEmpty) {
      pushText(normalized);
    }
  }

  final truncated = allBlocks.length > effectiveMaxBlocks;
  final finalBlocks = truncated
      ? allBlocks.sublist(0, effectiveMaxBlocks)
      : allBlocks;

  return ParsePlainTextResult(
    blocks: List<EditorBlock>.unmodifiable(finalBlocks),
    truncated: truncated,
    detectedMarkdown: detectedMarkdown,
  );
}

sealed class _HtmlToken {
  const _HtmlToken();
}

final class _HtmlTextToken extends _HtmlToken {
  const _HtmlTextToken(this.text);
  final String text;
}

final class _HtmlOpenTagToken extends _HtmlToken {
  const _HtmlOpenTagToken({
    required this.tag,
    required this.attrs,
    required this.selfClosing,
  });
  final String tag;
  final Map<String, String> attrs;
  final bool selfClosing;
}

final class _HtmlCloseTagToken extends _HtmlToken {
  const _HtmlCloseTagToken(this.tag);
  final String tag;
}

final class _ListFrame {
  _ListFrame({required this.ordered, required this.counter});
  final bool ordered;
  int counter;
}

final class _FigureImage {
  const _FigureImage({
    required this.kind,
    required this.source,
    required this.alt,
  });
  final PendingPastedImageKind kind;
  final String source;
  final String alt;
}

enum _PastedImageClassification {
  ignore,
  unsafe,
  dataUri,
  remoteUrl,
  unsupported,
}

const Set<String> _voidHtmlTags = <String>{
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
};

const Set<String> _blockContainerTags = <String>{
  'address',
  'article',
  'aside',
  'blockquote',
  'dd',
  'div',
  'dl',
  'dt',
  'footer',
  'header',
  'main',
  'nav',
  'p',
  'pre',
  'section',
};

const Map<String, int> _headingTags = <String, int>{
  'h1': 1,
  'h2': 2,
  'h3': 3,
  'h4': 3,
  'h5': 3,
  'h6': 3,
};

const String _startFragmentMarker = '<!--StartFragment-->';
const String _endFragmentMarker = '<!--EndFragment-->';

final RegExp _ignoredSubtreePattern = RegExp(
  r'<(script|style|noscript|head|svg|template|iframe|object|embed|title|xml)\b[^>]*>[\s\S]*?<\/\1>',
  caseSensitive: false,
);
final RegExp _htmlCommentPattern = RegExp(r'<!--[\s\S]*?-->');
final RegExp _rasterDataUriPattern = RegExp(
  r'^data:image\/(png|jpeg|jpg|gif|webp|avif|bmp|heic|heif)\s*(?:;[^,]*)?,',
  caseSensitive: false,
);
final RegExp _hiddenStylePattern = RegExp(
  r'(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)(?:\s|;|$)',
  caseSensitive: false,
);
final RegExp _styleWidthPattern = RegExp(
  r'(?:^|;)\s*width\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*px(?:\s|;|$)',
  caseSensitive: false,
);
final RegExp _styleHeightPattern = RegExp(
  r'(?:^|;)\s*height\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*px(?:\s|;|$)',
  caseSensitive: false,
);
final RegExp _numericAttrPattern = RegExp(
  r'^\s*([0-9]+(?:\.[0-9]+)?)(?:\s*px)?\s*$',
  caseSensitive: false,
);
final RegExp _collapseInlineWsPattern = RegExp(r'[ \t\f\v]+');
final RegExp _collapseHtmlSourceWsPattern = RegExp(r'[\r\n\t\f ]+');
final RegExp _edgeNewlinesPattern = RegExp(r'^\n+|\n+$');
final RegExp _multiSpacePattern = RegExp(r' +');

String _sliceHtmlFragmentMarkers(String html) {
  final startIdx = html.indexOf(_startFragmentMarker);
  if (startIdx == -1) {
    return html;
  }
  final contentStart = startIdx + _startFragmentMarker.length;
  final endIdx = html.lastIndexOf(_endFragmentMarker);
  if (endIdx != -1 && endIdx >= contentStart) {
    return html.substring(contentStart, endIdx);
  }
  return html.substring(contentStart);
}

bool _isTagNameChar(int code) {
  return (code >= 97 && code <= 122) || // a-z
      (code >= 65 && code <= 90) || // A-Z
      (code >= 48 && code <= 57) || // 0-9
      code == 45 || // -
      code == 95 || // _
      code == 58; // :
}

bool _isHtmlWhitespace(int code) {
  return code == 32 || code == 9 || code == 10 || code == 13 || code == 12;
}

List<_HtmlToken> _tokenizeHtml(String html) {
  final tokens = <_HtmlToken>[];
  final len = html.length;
  var pos = 0;

  while (pos < len) {
    final ch = html.codeUnitAt(pos);
    if (ch != 60) {
      // '<'
      final nextLt = html.indexOf('<', pos);
      final end = nextLt == -1 ? len : nextLt;
      tokens.add(_HtmlTextToken(html.substring(pos, end)));
      pos = end;
      continue;
    }

    if (pos + 1 >= len) {
      tokens.add(const _HtmlTextToken('<'));
      pos += 1;
      continue;
    }

    final nextCode = html.codeUnitAt(pos + 1);
    if (nextCode == 33 || nextCode == 63) {
      // '!' or '?'
      final closeIdx = html.indexOf('>', pos + 2);
      pos = closeIdx == -1 ? len : closeIdx + 1;
      continue;
    }

    if (nextCode == 47) {
      // '/'
      var cursor = pos + 2;
      while (cursor < len && _isHtmlWhitespace(html.codeUnitAt(cursor))) {
        cursor += 1;
      }
      final nameStart = cursor;
      while (cursor < len && _isTagNameChar(html.codeUnitAt(cursor))) {
        cursor += 1;
      }
      final tagName = html.substring(nameStart, cursor).toLowerCase();
      final closeIdx = html.indexOf('>', cursor);
      pos = closeIdx == -1 ? len : closeIdx + 1;
      if (tagName.isNotEmpty) {
        tokens.add(_HtmlCloseTagToken(tagName));
      }
      continue;
    }

    var cursor = pos + 1;
    final nameStart = cursor;
    while (cursor < len && _isTagNameChar(html.codeUnitAt(cursor))) {
      cursor += 1;
    }
    if (cursor == nameStart) {
      tokens.add(const _HtmlTextToken('<'));
      pos += 1;
      continue;
    }

    final tagName = html.substring(nameStart, cursor).toLowerCase();
    final attrs = <String, String>{};
    var selfClosing = false;

    while (cursor < len) {
      while (cursor < len && _isHtmlWhitespace(html.codeUnitAt(cursor))) {
        cursor += 1;
      }
      if (cursor >= len) {
        break;
      }
      final code = html.codeUnitAt(cursor);
      if (code == 62) {
        // '>'
        cursor += 1;
        break;
      }
      if (code == 47) {
        // '/'
        if (cursor + 1 < len && html.codeUnitAt(cursor + 1) == 62) {
          selfClosing = true;
          cursor += 2;
          break;
        }
        cursor += 1;
        continue;
      }

      final attrNameStart = cursor;
      while (cursor < len &&
          !_isHtmlWhitespace(html.codeUnitAt(cursor)) &&
          html.codeUnitAt(cursor) != 61 &&
          html.codeUnitAt(cursor) != 62 &&
          html.codeUnitAt(cursor) != 47) {
        cursor += 1;
      }
      final attrName = html.substring(attrNameStart, cursor).toLowerCase();

      while (cursor < len && _isHtmlWhitespace(html.codeUnitAt(cursor))) {
        cursor += 1;
      }

      var attrValue = '';
      if (cursor < len && html.codeUnitAt(cursor) == 61) {
        // '='
        cursor += 1;
        while (cursor < len && _isHtmlWhitespace(html.codeUnitAt(cursor))) {
          cursor += 1;
        }
        if (cursor < len) {
          final quote = html.codeUnitAt(cursor);
          if (quote == 34 || quote == 39) {
            cursor += 1;
            final valStart = cursor;
            while (cursor < len && html.codeUnitAt(cursor) != quote) {
              cursor += 1;
            }
            attrValue = unescapeHtml(html.substring(valStart, cursor));
            if (cursor < len) {
              cursor += 1;
            }
          } else {
            final valStart = cursor;
            while (cursor < len &&
                !_isHtmlWhitespace(html.codeUnitAt(cursor)) &&
                html.codeUnitAt(cursor) != 62) {
              cursor += 1;
            }
            attrValue = unescapeHtml(html.substring(valStart, cursor));
          }
        }
      }

      if (attrName.isNotEmpty && !attrs.containsKey(attrName)) {
        attrs[attrName] = attrValue;
      }
    }

    if (_voidHtmlTags.contains(tagName)) {
      selfClosing = true;
    }

    tokens.add(
      _HtmlOpenTagToken(tag: tagName, attrs: attrs, selfClosing: selfClosing),
    );
    pos = cursor;
  }

  return tokens;
}

bool _isHiddenHtmlElement(Map<String, String> attrs) {
  if (attrs.containsKey('hidden')) {
    return true;
  }
  final style = attrs['style'];
  if (style != null && _hiddenStylePattern.hasMatch(style)) {
    return true;
  }
  return false;
}

double? _parsePixelDimension(
  String? attrValue,
  String? styleValue,
  RegExp stylePattern,
) {
  if (attrValue != null) {
    final match = _numericAttrPattern.firstMatch(attrValue);
    if (match != null) {
      return double.tryParse(match.group(1)!);
    }
  }
  if (styleValue != null) {
    final styleMatch = stylePattern.firstMatch(styleValue);
    if (styleMatch != null) {
      return double.tryParse(styleMatch.group(1)!);
    }
  }
  return null;
}

bool _isTrackingPixelImage(Map<String, String> attrs) {
  final style = attrs['style'];
  final width = _parsePixelDimension(attrs['width'], style, _styleWidthPattern);
  final height = _parsePixelDimension(
    attrs['height'],
    style,
    _styleHeightPattern,
  );
  return (width != null && width <= 1) || (height != null && height <= 1);
}

_PastedImageClassification _classifyPastedImageSrc(String src) {
  final trimmed = src.trim();
  if (trimmed.isEmpty) {
    return _PastedImageClassification.ignore;
  }
  final lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:')) {
    return _PastedImageClassification.unsafe;
  }
  if (lower.startsWith('data:')) {
    return _rasterDataUriPattern.hasMatch(trimmed)
        ? _PastedImageClassification.dataUri
        : _PastedImageClassification.unsafe;
  }
  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return _PastedImageClassification.remoteUrl;
  }
  return _PastedImageClassification.unsupported;
}

String _normalizeHtmlInlineText(
  String raw, {
  required bool preformatted,
  required bool singleLine,
}) {
  final replaced = raw.replaceAll('\u00A0', ' ');
  if (preformatted) {
    final trimmedEdges = replaced.replaceAll(_edgeNewlinesPattern, '');
    return trimmedEdges.trim().isEmpty ? '' : trimmedEdges;
  }

  final lines = replaced
      .split('\n')
      .map((line) => line.replaceAll(_collapseInlineWsPattern, ' ').trim())
      .toList(growable: false);

  var start = 0;
  while (start < lines.length && lines[start].isEmpty) {
    start += 1;
  }
  var end = lines.length - 1;
  while (end >= start && lines[end].isEmpty) {
    end -= 1;
  }
  if (start > end) {
    return '';
  }

  final sliced = lines.sublist(start, end + 1);
  if (singleLine) {
    return sliced
        .where((line) => line.isNotEmpty)
        .join(' ')
        .replaceAll(_multiSpacePattern, ' ')
        .trim();
  }
  return sliced.join('\n');
}

/// Parses pasted HTML (including internal fragments, viewer selections,
/// Google Docs, Microsoft Word, and general web pages) into canonical v1
/// blocks without requiring a DOM or platform HTML parser.
///
/// Images follow the strictly upload-only policy: placeholder [ImageBlock]s
/// (`src: ''`) and [PendingPastedImage] descriptors are emitted only when the
/// caller explicitly enables [allowDataUriImageUpload] or
/// [allowRemoteImageImport]. Otherwise non-tracking images are skipped and
/// counted in [ParseHtmlResult.skippedImageCount].
final class _HtmlStyleState {
  const _HtmlStyleState({
    this.bold = false,
    this.italic = false,
    this.underline = false,
    this.strikethrough = false,
  });

  final bool bold;
  final bool italic;
  final bool underline;
  final bool strikethrough;

  List<InlineTextStyle> toStyles() {
    if (!bold && !italic && !underline && !strikethrough) {
      return const <InlineTextStyle>[];
    }
    return List<InlineTextStyle>.unmodifiable(<InlineTextStyle>[
      if (bold) InlineTextStyle.bold,
      if (italic) InlineTextStyle.italic,
      if (underline) InlineTextStyle.underline,
      if (strikethrough) InlineTextStyle.strikethrough,
    ]);
  }
}

final class _HtmlStyleFrame {
  const _HtmlStyleFrame({required this.tag, required this.state});

  final String tag;
  final _HtmlStyleState state;
}

final class _StyledHtmlRun {
  const _StyledHtmlRun({required this.text, required this.styles});

  final String text;
  final List<InlineTextStyle> styles;
}

final class _NormalizedHtmlLine {
  const _NormalizedHtmlLine({
    required this.chars,
    required this.styles,
    required this.newlineStyle,
  });

  final List<int> chars;
  final List<List<InlineTextStyle>> styles;
  final List<InlineTextStyle> newlineStyle;
}

final RegExp _cssImportantPattern = RegExp(
  r'!important\b',
  caseSensitive: false,
);
final RegExp _cssWhitespaceSplitPattern = RegExp(r'\s+');

_HtmlStyleState _computeNextHtmlStyleState(
  _HtmlStyleState parent,
  String tag,
  Map<String, String> attrs,
) {
  var bold = parent.bold;
  var italic = parent.italic;
  var underline = parent.underline;
  var strikethrough = parent.strikethrough;

  switch (tag) {
    case 'b':
    case 'strong':
      bold = true;
    case 'i':
    case 'em':
      italic = true;
    case 'u':
    case 'ins':
      underline = true;
    case 's':
    case 'del':
    case 'strike':
      strikethrough = true;
    default:
      break;
  }

  final rawStyle = attrs['style'];
  if (rawStyle != null && rawStyle.isNotEmpty) {
    for (final declaration in rawStyle.split(';')) {
      final colonIdx = declaration.indexOf(':');
      if (colonIdx == -1) {
        continue;
      }
      final prop = declaration.substring(0, colonIdx).trim().toLowerCase();
      final rawVal = declaration
          .substring(colonIdx + 1)
          .replaceAll(_cssImportantPattern, '')
          .trim()
          .toLowerCase();
      if (rawVal.isEmpty) {
        continue;
      }

      if (prop == 'font-weight') {
        if (rawVal == 'bold' || rawVal == 'bolder') {
          bold = true;
        } else if (rawVal == 'normal' || rawVal == 'lighter') {
          bold = false;
        } else {
          final weight = int.tryParse(rawVal);
          if (weight != null) {
            if (weight >= 600) {
              bold = true;
            } else if (weight > 0 && weight <= 500) {
              bold = false;
            }
          }
        }
      } else if (prop == 'font-style') {
        if (rawVal == 'italic' ||
            rawVal == 'oblique' ||
            rawVal.startsWith('oblique ')) {
          italic = true;
        } else if (rawVal == 'normal') {
          italic = false;
        }
      } else if (prop == 'text-decoration' || prop == 'text-decoration-line') {
        final tokens = rawVal.split(_cssWhitespaceSplitPattern);
        if (tokens.contains('none')) {
          underline = false;
          strikethrough = false;
        } else {
          if (tokens.contains('underline')) {
            underline = true;
          }
          if (tokens.contains('line-through')) {
            strikethrough = true;
          }
        }
      }
    }
  }

  return _HtmlStyleState(
    bold: bold,
    italic: italic,
    underline: underline,
    strikethrough: strikethrough,
  );
}

bool _isCollapsibleInlineSpace(int codeUnit) {
  return codeUnit == 32 || codeUnit == 9 || codeUnit == 12 || codeUnit == 11;
}

({String text, List<TextMark> marks}) _normalizeHtmlInlineRuns(
  List<_StyledHtmlRun> runs, {
  required bool preformatted,
}) {
  if (runs.isEmpty) {
    return (text: '', marks: const <TextMark>[]);
  }

  final chars = <int>[];
  final charStyles = <List<InlineTextStyle>>[];

  for (final run in runs) {
    for (var i = 0; i < run.text.length; i++) {
      final code = run.text.codeUnitAt(i);
      chars.add(code == 0x00A0 ? 32 : code);
      charStyles.add(run.styles);
    }
  }

  if (chars.isEmpty) {
    return (text: '', marks: const <TextMark>[]);
  }

  ({String text, List<TextMark> marks}) buildResult(
    List<int> outChars,
    List<List<InlineTextStyle>> outStyles,
  ) {
    final text = String.fromCharCodes(outChars);
    final rawMarks = <TextMark>[];
    for (var i = 0; i < outStyles.length; i++) {
      final styles = outStyles[i];
      if (styles.isNotEmpty) {
        rawMarks.add(TextMark(start: i, end: i + 1, styles: styles));
      }
    }
    return (text: text, marks: normalizeTextMarks(text.length, rawMarks));
  }

  if (preformatted) {
    var start = 0;
    while (start < chars.length && chars[start] == 10) {
      start += 1;
    }
    var end = chars.length;
    while (end > start && chars[end - 1] == 10) {
      end -= 1;
    }
    final slicedChars = chars.sublist(start, end);
    if (String.fromCharCodes(slicedChars).trim().isEmpty) {
      return (text: '', marks: const <TextMark>[]);
    }
    return buildResult(slicedChars, charStyles.sublist(start, end));
  }

  final lines = <_NormalizedHtmlLine>[];
  var lineChars = <int>[];
  var lineStyles = <List<InlineTextStyle>>[];

  void finalizeLine(List<InlineTextStyle> newlineStyle) {
    final collapsedChars = <int>[];
    final collapsedStyles = <List<InlineTextStyle>>[];
    var inSpace = false;

    for (var i = 0; i < lineChars.length; i++) {
      final code = lineChars[i];
      final st = lineStyles[i];
      if (_isCollapsibleInlineSpace(code)) {
        if (!inSpace) {
          collapsedChars.add(32);
          collapsedStyles.add(st);
          inSpace = true;
        }
      } else {
        collapsedChars.add(code);
        collapsedStyles.add(st);
        inSpace = false;
      }
    }

    var trimStart = 0;
    while (trimStart < collapsedChars.length &&
        collapsedChars[trimStart] == 32) {
      trimStart += 1;
    }
    var trimEnd = collapsedChars.length;
    while (trimEnd > trimStart && collapsedChars[trimEnd - 1] == 32) {
      trimEnd -= 1;
    }

    lines.add(
      _NormalizedHtmlLine(
        chars: collapsedChars.sublist(trimStart, trimEnd),
        styles: collapsedStyles.sublist(trimStart, trimEnd),
        newlineStyle: newlineStyle,
      ),
    );
    lineChars = <int>[];
    lineStyles = <List<InlineTextStyle>>[];
  }

  for (var i = 0; i < chars.length; i++) {
    final code = chars[i];
    if (code == 10) {
      finalizeLine(charStyles[i]);
    } else {
      lineChars.add(code);
      lineStyles.add(charStyles[i]);
    }
  }
  finalizeLine(const <InlineTextStyle>[]);

  var firstNonEmpty = 0;
  while (firstNonEmpty < lines.length && lines[firstNonEmpty].chars.isEmpty) {
    firstNonEmpty += 1;
  }
  var lastNonEmpty = lines.length - 1;
  while (lastNonEmpty >= firstNonEmpty && lines[lastNonEmpty].chars.isEmpty) {
    lastNonEmpty -= 1;
  }
  if (firstNonEmpty > lastNonEmpty) {
    return (text: '', marks: const <TextMark>[]);
  }

  final outChars = <int>[];
  final outStyles = <List<InlineTextStyle>>[];
  for (var i = firstNonEmpty; i <= lastNonEmpty; i++) {
    final line = lines[i];
    if (i > firstNonEmpty) {
      outChars.add(10);
      outStyles.add(lines[i - 1].newlineStyle);
    }
    outChars.addAll(line.chars);
    outStyles.addAll(line.styles);
  }

  return buildResult(outChars, outStyles);
}

ParseHtmlResult parseHtmlToBlocks(
  String rawHtml, {
  int maxBlocks = defaultMaxPastedBlocks,
  bool allowDataUriImageUpload = false,
  bool allowRemoteImageImport = false,
}) {
  final effectiveMaxBlocks = maxBlocks < 1 ? 1 : maxBlocks;
  if (rawHtml.isEmpty) {
    return const ParseHtmlResult(
      blocks: <EditorBlock>[],
      pendingImages: <PendingPastedImage>[],
      skippedImageCount: 0,
      truncated: false,
      fromEditorFragment: false,
      hasStructuredHtml: false,
    );
  }

  // Priority 1: Lossless d-editor clipboard fragment embedded in HTML
  final fragment = extractClipboardFragmentFromHtml(rawHtml);
  if (fragment != null) {
    final truncated = fragment.blocks.length > effectiveMaxBlocks;
    final finalBlocks = truncated
        ? fragment.blocks.sublist(0, effectiveMaxBlocks)
        : fragment.blocks;
    return ParseHtmlResult(
      blocks: List<EditorBlock>.unmodifiable(finalBlocks),
      pendingImages: const <PendingPastedImage>[],
      skippedImageCount: 0,
      truncated: truncated,
      fromEditorFragment: true,
      hasStructuredHtml: true,
    );
  }

  final normalizedHtml = normalizeClipboardText(rawHtml);
  final fragmentSliced = _sliceHtmlFragmentMarkers(normalizedHtml);
  final cleaned = fragmentSliced
      .replaceAll(_ignoredSubtreePattern, '')
      .replaceAll(_htmlCommentPattern, '');
  final tokens = _tokenizeHtml(cleaned);

  final allBlocks = <EditorBlock>[];
  final pendingImages = <PendingPastedImage>[];
  var skippedImageCount = 0;
  var hasStructuredHtml = false;

  final hiddenStack = <String>[];
  final styleStack = <_HtmlStyleFrame>[];
  var preDepth = 0;
  int? activeHeadingLevel;
  var headingBuffer = '';
  var inlineRuns = <_StyledHtmlRun>[];
  var inlinePreformatted = false;

  _HtmlStyleState currentStyleState() =>
      styleStack.isNotEmpty ? styleStack.last.state : const _HtmlStyleState();

  List<InlineTextStyle> currentInlineStyles() => currentStyleState().toStyles();

  final listStack = <_ListFrame>[];
  var listLines = <String>[];
  var inListItem = false;
  var listItemPrefix = '';
  var listItemBuffer = '';

  var tableDepth = 0;
  var tableRows = <List<String>>[];
  var inTableRow = false;
  var currentTableRow = <String>[];
  var inTableCell = false;
  var tableCellBuffer = '';

  var inFigure = false;
  _FigureImage? figureImage;
  var figureImageSkipped = false;
  var inFigcaption = false;
  var figcaptionRuns = <_StyledHtmlRun>[];

  void pushTextBlock(String text, [List<TextMark> marks = const <TextMark>[]]) {
    if (text.isEmpty) {
      return;
    }
    if (marks.isNotEmpty) {
      hasStructuredHtml = true;
    }
    allBlocks.add(
      createTextBlock('paste_${allBlocks.length + 1}', text, marks),
    );
  }

  void pushHeadingBlock(int level, String text) {
    if (text.isEmpty) {
      return;
    }
    allBlocks.add(
      createHeadingBlock('paste_${allBlocks.length + 1}', level, text),
    );
  }

  void pushPendingImageBlock(
    PendingPastedImageKind kind,
    String source,
    String alt, {
    String? caption,
    List<TextMark> captionMarks = const <TextMark>[],
  }) {
    final blockIndex = allBlocks.length;
    final normalizedCaption = (caption != null && caption.isNotEmpty)
        ? caption
        : null;
    allBlocks.add(
      createImageBlock(
        'paste_${blockIndex + 1}',
        alt: alt,
        caption: normalizedCaption,
        captionMarks: normalizedCaption != null
            ? captionMarks
            : const <TextMark>[],
      ),
    );
    pendingImages.add(
      PendingPastedImage(
        blockIndex: blockIndex,
        kind: kind,
        source: source,
        alt: alt,
        caption: normalizedCaption,
      ),
    );
  }

  void flushInlineBuffer() {
    final normalized = _normalizeHtmlInlineRuns(
      inlineRuns,
      preformatted: inlinePreformatted,
    );
    inlineRuns = <_StyledHtmlRun>[];
    inlinePreformatted = preDepth > 0;
    pushTextBlock(normalized.text, normalized.marks);
  }

  void flushHeading() {
    final level = activeHeadingLevel;
    if (level == null) {
      return;
    }
    final text = _normalizeHtmlInlineText(
      headingBuffer,
      preformatted: false,
      singleLine: true,
    );
    headingBuffer = '';
    activeHeadingLevel = null;
    pushHeadingBlock(level, text);
  }

  void flushListItem() {
    if (!inListItem) {
      return;
    }
    final text = _normalizeHtmlInlineText(
      listItemBuffer,
      preformatted: false,
      singleLine: false,
    );
    listItemBuffer = '';
    if (text.isNotEmpty) {
      listLines.add('$listItemPrefix$text');
    }
  }

  void flushListLines() {
    flushListItem();
    if (listLines.isNotEmpty) {
      pushTextBlock(listLines.join('\n'));
      listLines = <String>[];
    }
  }

  void flushTableCell() {
    if (!inTableCell) {
      return;
    }
    final text = _normalizeHtmlInlineText(
      tableCellBuffer,
      preformatted: false,
      singleLine: true,
    );
    tableCellBuffer = '';
    inTableCell = false;
    currentTableRow.add(text);
  }

  void flushTableRow() {
    flushTableCell();
    if (!inTableRow) {
      return;
    }
    inTableRow = false;
    if (currentTableRow.any((cell) => cell.isNotEmpty)) {
      tableRows.add(currentTableRow);
    }
    currentTableRow = <String>[];
  }

  void flushTable() {
    flushTableRow();
    if (tableRows.isNotEmpty) {
      final formatted = tableRows.map((row) => row.join(' | ')).join('\n');
      pushTextBlock(formatted);
      tableRows = <List<String>>[];
    }
  }

  void flushFigure() {
    if (!inFigure) {
      return;
    }
    final normalizedCaption = _normalizeHtmlInlineRuns(
      figcaptionRuns,
      preformatted: false,
    );
    final currentFigureImage = figureImage;
    if (currentFigureImage != null) {
      pushPendingImageBlock(
        currentFigureImage.kind,
        currentFigureImage.source,
        currentFigureImage.alt,
        caption: normalizedCaption.text.isNotEmpty
            ? normalizedCaption.text
            : null,
        captionMarks: normalizedCaption.text.isNotEmpty
            ? normalizedCaption.marks
            : const <TextMark>[],
      );
    } else if (!figureImageSkipped && normalizedCaption.text.isNotEmpty) {
      pushTextBlock(normalizedCaption.text, normalizedCaption.marks);
    }
    inFigure = false;
    figureImage = null;
    figureImageSkipped = false;
    inFigcaption = false;
    figcaptionRuns = <_StyledHtmlRun>[];
  }

  void handleImageTag(Map<String, String> attrs) {
    if (_isTrackingPixelImage(attrs)) {
      return;
    }
    hasStructuredHtml = true;
    final rawSrc = attrs['src'] ?? '';
    final classification = _classifyPastedImageSrc(rawSrc);
    if (classification == _PastedImageClassification.ignore ||
        classification == _PastedImageClassification.unsafe) {
      return;
    }

    final PendingPastedImageKind? allowedKind = switch (classification) {
      _PastedImageClassification.dataUri =>
        allowDataUriImageUpload ? PendingPastedImageKind.dataUri : null,
      _PastedImageClassification.remoteUrl =>
        allowRemoteImageImport ? PendingPastedImageKind.remoteUrl : null,
      _ => null,
    };

    final alt = _normalizeHtmlInlineText(
      attrs['alt'] ?? '',
      preformatted: false,
      singleLine: true,
    );
    final trimmedSrc = rawSrc.trim();

    if (inFigure) {
      if (allowedKind != null) {
        final existing = figureImage;
        if (existing != null) {
          pushPendingImageBlock(existing.kind, existing.source, existing.alt);
        }
        figureImage = _FigureImage(
          kind: allowedKind,
          source: trimmedSrc,
          alt: alt,
        );
      } else {
        skippedImageCount += 1;
        figureImageSkipped = true;
      }
      return;
    }

    if (allowedKind == null) {
      skippedImageCount += 1;
      return;
    }

    if (tableDepth > 0) {
      flushTable();
    } else if (listStack.isNotEmpty) {
      flushListLines();
      inListItem = false;
    } else if (activeHeadingLevel != null) {
      flushHeading();
    } else {
      flushInlineBuffer();
    }
    pushPendingImageBlock(allowedKind, trimmedSrc, alt);
  }

  for (final token in tokens) {
    if (hiddenStack.isNotEmpty) {
      switch (token) {
        case _HtmlOpenTagToken(:final tag, :final selfClosing):
          if (!selfClosing) {
            hiddenStack.add(tag);
          }
        case _HtmlCloseTagToken(:final tag):
          for (var i = styleStack.length - 1; i >= 0; i--) {
            if (styleStack[i].tag == tag) {
              styleStack.removeRange(i, styleStack.length);
              break;
            }
          }
          final idx = hiddenStack.lastIndexOf(tag);
          if (idx != -1) {
            hiddenStack.removeRange(idx, hiddenStack.length);
          }
        case _HtmlTextToken():
          break;
      }
      continue;
    }

    switch (token) {
      case _HtmlTextToken(:final text):
        final decoded = unescapeHtml(text);
        final chunk = preDepth > 0
            ? decoded
            : decoded.replaceAll(_collapseHtmlSourceWsPattern, ' ');
        if (inFigcaption) {
          figcaptionRuns.add(
            _StyledHtmlRun(text: chunk, styles: currentInlineStyles()),
          );
        } else if (inFigure) {
          // Ignore raw whitespace between <img> and <figcaption> inside <figure>
        } else if (inTableCell) {
          tableCellBuffer += chunk;
        } else if (tableDepth > 0) {
          // Ignore inter-cell whitespace inside <table>
        } else if (activeHeadingLevel != null) {
          headingBuffer += chunk;
        } else if (inListItem) {
          listItemBuffer += chunk;
        } else if (listStack.isNotEmpty) {
          // Ignore inter-<li> whitespace inside <ul>/<ol>
        } else {
          if (inlineRuns.isEmpty) {
            inlinePreformatted = preDepth > 0;
          }
          inlineRuns.add(
            _StyledHtmlRun(text: chunk, styles: currentInlineStyles()),
          );
        }

      case _HtmlOpenTagToken(:final tag, :final attrs, :final selfClosing):
        if (_isHiddenHtmlElement(attrs)) {
          if (!selfClosing) {
            hiddenStack.add(tag);
          }
          continue;
        }

        if (!selfClosing) {
          styleStack.add(
            _HtmlStyleFrame(
              tag: tag,
              state: _computeNextHtmlStyleState(
                currentStyleState(),
                tag,
                attrs,
              ),
            ),
          );
        }

        if (attrs.containsKey('data-d-editor-viewer-block')) {
          hasStructuredHtml = true;
        }

        if (tag == 'br') {
          if (inFigcaption) {
            figcaptionRuns.add(
              _StyledHtmlRun(text: '\n', styles: currentInlineStyles()),
            );
          } else if (inTableCell) {
            tableCellBuffer += ' ';
          } else if (activeHeadingLevel != null) {
            headingBuffer += ' ';
          } else if (inListItem) {
            listItemBuffer += '\n';
          } else {
            inlineRuns.add(
              _StyledHtmlRun(text: '\n', styles: currentInlineStyles()),
            );
          }
          continue;
        }

        if (tag == 'hr') {
          flushHeading();
          flushInlineBuffer();
          continue;
        }

        if (tag == 'img') {
          handleImageTag(attrs);
          continue;
        }

        if (tag == 'figure') {
          hasStructuredHtml = true;
          flushHeading();
          flushInlineBuffer();
          flushListLines();
          if (inFigure) {
            flushFigure();
          }
          inFigure = true;
          figureImage = null;
          figureImageSkipped = false;
          inFigcaption = false;
          figcaptionRuns = <_StyledHtmlRun>[];
          continue;
        }

        if (tag == 'figcaption') {
          if (inFigure) {
            inFigcaption = true;
          } else {
            flushInlineBuffer();
          }
          continue;
        }

        if (tag == 'table') {
          hasStructuredHtml = true;
          if (tableDepth == 0) {
            flushHeading();
            flushInlineBuffer();
            flushListLines();
            tableRows = <List<String>>[];
          }
          tableDepth += 1;
          continue;
        }

        if (tag == 'tr' && tableDepth > 0) {
          flushTableRow();
          inTableRow = true;
          currentTableRow = <String>[];
          continue;
        }

        if ((tag == 'td' || tag == 'th') && tableDepth > 0) {
          if (!inTableRow) {
            inTableRow = true;
            currentTableRow = <String>[];
          }
          flushTableCell();
          inTableCell = true;
          tableCellBuffer = '';
          continue;
        }

        if (tag == 'ul' || tag == 'ol') {
          hasStructuredHtml = true;
          if (listStack.isEmpty) {
            flushHeading();
            flushInlineBuffer();
            listLines = <String>[];
          } else if (inListItem) {
            flushListItem();
            inListItem = false;
          }
          final startAttr = attrs['start'];
          final parsedStart = (tag == 'ol' && startAttr != null)
              ? int.tryParse(startAttr)
              : null;
          final initialCounter = (parsedStart != null && parsedStart > 0)
              ? parsedStart - 1
              : 0;
          listStack.add(
            _ListFrame(ordered: tag == 'ol', counter: initialCounter),
          );
          continue;
        }

        if (tag == 'li') {
          hasStructuredHtml = true;
          if (listStack.isEmpty) {
            flushHeading();
            flushInlineBuffer();
            listStack.add(_ListFrame(ordered: false, counter: 0));
            listLines = <String>[];
          } else if (inListItem) {
            flushListItem();
          }
          final top = listStack.last;
          top.counter += 1;
          final indent = '  ' * (listStack.length - 1);
          listItemPrefix = top.ordered
              ? '$indent${top.counter}. '
              : '$indent\u2022 ';
          inListItem = true;
          listItemBuffer = '';
          continue;
        }

        final headingLevel = _headingTags[tag];
        if (headingLevel != null && tableDepth == 0 && !inFigure) {
          hasStructuredHtml = true;
          flushListLines();
          inListItem = false;
          flushHeading();
          flushInlineBuffer();
          activeHeadingLevel = headingLevel;
          headingBuffer = '';
          continue;
        }

        if (tag == 'pre') {
          if (inTableCell || inListItem || inFigcaption) {
            preDepth += 1;
            continue;
          }
          flushHeading();
          flushInlineBuffer();
          preDepth += 1;
          inlinePreformatted = true;
          continue;
        }

        if (tag == 'blockquote') {
          hasStructuredHtml = true;
        }

        if (_blockContainerTags.contains(tag)) {
          if (inTableCell) {
            if (tableCellBuffer.trim().isNotEmpty) {
              tableCellBuffer += ' ';
            }
            continue;
          }
          if (inListItem) {
            if (listItemBuffer.trim().isNotEmpty) {
              listItemBuffer += '\n';
            }
            continue;
          }
          if (inFigcaption) {
            if (figcaptionRuns.any((run) => run.text.trim().isNotEmpty)) {
              figcaptionRuns.add(
                _StyledHtmlRun(text: '\n', styles: currentInlineStyles()),
              );
            }
            continue;
          }
          if (inFigure) {
            continue;
          }
          flushHeading();
          flushInlineBuffer();
        }

      case _HtmlCloseTagToken(:final tag):
        for (var i = styleStack.length - 1; i >= 0; i--) {
          if (styleStack[i].tag == tag) {
            styleStack.removeRange(i, styleStack.length);
            break;
          }
        }
        if (tag == 'figure') {
          flushFigure();
          continue;
        }

        if (tag == 'figcaption') {
          inFigcaption = false;
          continue;
        }

        if (tag == 'table' && tableDepth > 0) {
          tableDepth -= 1;
          if (tableDepth == 0) {
            flushTable();
          }
          continue;
        }

        if (tag == 'tr' && tableDepth > 0) {
          flushTableRow();
          continue;
        }

        if ((tag == 'td' || tag == 'th') && tableDepth > 0) {
          flushTableCell();
          continue;
        }

        if (tag == 'li') {
          flushListItem();
          inListItem = false;
          continue;
        }

        if ((tag == 'ul' || tag == 'ol') && listStack.isNotEmpty) {
          flushListItem();
          inListItem = false;
          listStack.removeLast();
          if (listStack.isEmpty) {
            flushListLines();
          }
          continue;
        }

        if (_headingTags.containsKey(tag) && activeHeadingLevel != null) {
          flushHeading();
          continue;
        }

        if (tag == 'pre' && preDepth > 0) {
          if (!inTableCell && !inListItem && !inFigcaption) {
            flushInlineBuffer();
          }
          preDepth -= 1;
          inlinePreformatted = preDepth > 0;
          continue;
        }

        if (_blockContainerTags.contains(tag)) {
          if (!inTableCell && !inListItem && !inFigcaption && !inFigure) {
            flushInlineBuffer();
          }
        }
    }
  }

  flushFigure();
  flushTable();
  flushListLines();
  flushHeading();
  flushInlineBuffer();

  final truncated = allBlocks.length > effectiveMaxBlocks;
  final finalBlocks = truncated
      ? allBlocks.sublist(0, effectiveMaxBlocks)
      : allBlocks;
  final finalPending = pendingImages
      .where((entry) => entry.blockIndex < finalBlocks.length)
      .toList(growable: false);

  return ParseHtmlResult(
    blocks: List<EditorBlock>.unmodifiable(finalBlocks),
    pendingImages: List<PendingPastedImage>.unmodifiable(finalPending),
    skippedImageCount: skippedImageCount,
    truncated: truncated,
    fromEditorFragment: false,
    hasStructuredHtml: hasStructuredHtml,
  );
}
