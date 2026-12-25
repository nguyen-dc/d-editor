import 'dart:convert';

/// Supported document envelope schema major version.
const int documentSchemaVersion = 1;

/// Supported heading levels in `document.v1.schema.json`.
const List<int> headingLevels = <int>[1, 2, 3];

/// Interchangeable text-type component variants supported in v1.
enum TextBlockVariant { title, heading1, heading2, heading3, text }

const Set<String> _envelopeAllowedKeys = <String>{
  'schemaVersion',
  'id',
  'blocks',
};

const Set<String> _titleAllowedKeys = <String>{'id', 'type', 'text'};

const Set<String> _headingAllowedKeys = <String>{'id', 'type', 'level', 'text'};

const Set<String> _textAllowedKeys = <String>{'id', 'type', 'text'};

const Set<String> _imageAllowedKeys = <String>{
  'id',
  'type',
  'src',
  'alt',
  'caption',
};

const Set<int> _validHeadingLevels = <int>{1, 2, 3};

/// Thrown when a document envelope fails v1 schema validation or JSON decoding.
final class DocumentValidationException implements FormatException {
  const DocumentValidationException(this.message);

  @override
  final String message;

  @override
  int? get offset => null;

  @override
  Object? get source => null;

  @override
  String toString() => 'DocumentValidationException: $message';
}

/// Discriminated union of v1 editor block components matching
/// `spec/schema/document.v1.schema.json`.
sealed class EditorBlock {
  const EditorBlock({required this.id});

  final String id;

  String get type;

  Map<String, Object?> toJson();

  static EditorBlock fromJson(Object? input, {required int index}) {
    final context = 'blocks[$index]';
    if (input is! Map<String, Object?>) {
      throw DocumentValidationException('"$context" must be an object.');
    }

    final rawType = _assertNonEmptyString(input['type'], '$context.type');
    final id = _assertNonEmptyString(input['id'], '$context.id');

    switch (rawType) {
      case 'title':
        _assertAllowedKeys(input, _titleAllowedKeys, context);
        final text = _assertString(input['text'], '$context.text');
        return TitleBlock(id: id, text: text);
      case 'heading':
        _assertAllowedKeys(input, _headingAllowedKeys, context);
        final level = _assertHeadingLevel(input['level'], '$context.level');
        final text = _assertString(input['text'], '$context.text');
        return HeadingBlock(id: id, level: level, text: text);
      case 'text':
        _assertAllowedKeys(input, _textAllowedKeys, context);
        final text = _assertString(input['text'], '$context.text');
        return TextBlock(id: id, text: text);
      case 'image':
        _assertAllowedKeys(input, _imageAllowedKeys, context);
        final src = _assertString(input['src'], '$context.src');
        final alt = _assertString(input['alt'], '$context.alt');
        final caption = input.containsKey('caption')
            ? _assertString(input['caption'], '$context.caption')
            : null;
        return ImageBlock(id: id, src: src, alt: alt, caption: caption);
      default:
        throw DocumentValidationException(
          'Unsupported block type "$rawType" in $context.',
        );
    }
  }
}

/// Shared base for interchangeable text-type blocks (`title`, `heading`, `text`).
sealed class TextLikeBlock extends EditorBlock {
  const TextLikeBlock({required super.id, required this.text});

  final String text;
}

/// Document or section title block.
final class TitleBlock extends TextLikeBlock {
  TitleBlock({required super.id, super.text = ''}) {
    _assertNonEmptyString(id, 'block.id');
  }

  @override
  String get type => 'title';

  @override
  Map<String, Object?> toJson() {
    _assertNonEmptyString(id, 'block.id');
    return <String, Object?>{'id': id, 'type': type, 'text': text};
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is TitleBlock && other.id == id && other.text == text;
  }

  @override
  int get hashCode => Object.hash(type, id, text);

  @override
  String toString() => 'TitleBlock(id: $id, text: $text)';
}

/// Section heading block supporting levels 1, 2, and 3.
final class HeadingBlock extends TextLikeBlock {
  HeadingBlock({required super.id, required this.level, super.text = ''}) {
    _assertNonEmptyString(id, 'block.id');
    _assertHeadingLevel(level, 'block.level');
  }

  final int level;

  @override
  String get type => 'heading';

  @override
  Map<String, Object?> toJson() {
    _assertNonEmptyString(id, 'block.id');
    _assertHeadingLevel(level, 'block.level');
    return <String, Object?>{
      'id': id,
      'type': type,
      'level': level,
      'text': text,
    };
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is HeadingBlock &&
        other.id == id &&
        other.level == level &&
        other.text == text;
  }

  @override
  int get hashCode => Object.hash(type, id, level, text);

  @override
  String toString() => 'HeadingBlock(id: $id, level: $level, text: $text)';
}

/// Plain text paragraph block (may include line breaks).
final class TextBlock extends TextLikeBlock {
  TextBlock({required super.id, super.text = ''}) {
    _assertNonEmptyString(id, 'block.id');
  }

  @override
  String get type => 'text';

  @override
  Map<String, Object?> toJson() {
    _assertNonEmptyString(id, 'block.id');
    return <String, Object?>{'id': id, 'type': type, 'text': text};
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is TextBlock && other.id == id && other.text == text;
  }

  @override
  int get hashCode => Object.hash(type, id, text);

  @override
  String toString() => 'TextBlock(id: $id, text: $text)';
}

/// Image block referencing an uploaded media URL with accessible alternative
/// text and an optional visible caption.
final class ImageBlock extends EditorBlock {
  ImageBlock({
    required super.id,
    this.src = '',
    this.alt = '',
    String? caption,
  }) : caption = (caption == null || caption.isEmpty) ? null : caption {
    _assertNonEmptyString(id, 'block.id');
  }

  final String src;
  final String alt;
  final String? caption;

  @override
  String get type => 'image';

  @override
  Map<String, Object?> toJson() {
    _assertNonEmptyString(id, 'block.id');
    return <String, Object?>{
      'id': id,
      'type': type,
      'src': src,
      'alt': alt,
      if (caption != null && caption!.isNotEmpty) 'caption': caption,
    };
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is ImageBlock &&
        other.id == id &&
        other.src == src &&
        other.alt == alt &&
        other.caption == caption;
  }

  @override
  int get hashCode => Object.hash(type, id, src, alt, caption);

  @override
  String toString() =>
      'ImageBlock(id: $id, src: $src, alt: $alt, caption: $caption)';
}

/// Versioned document envelope matching `spec/schema/document.v1.schema.json`.
final class DocumentEnvelopeV1 {
  DocumentEnvelopeV1({
    required this.id,
    required List<EditorBlock> blocks,
    this.schemaVersion = documentSchemaVersion,
  }) : blocks = List<EditorBlock>.unmodifiable(blocks) {
    if (schemaVersion != documentSchemaVersion) {
      throw const DocumentValidationException(
        '"schemaVersion" must be integer $documentSchemaVersion.',
      );
    }
    _assertNonEmptyString(id, 'id');
  }

  factory DocumentEnvelopeV1.empty(String id) {
    return DocumentEnvelopeV1(id: id, blocks: const <EditorBlock>[]);
  }

  factory DocumentEnvelopeV1.fromJson(Object? input) {
    if (input is! Map<String, Object?>) {
      throw const DocumentValidationException(
        'Document envelope must be a JSON object.',
      );
    }
    _assertAllowedKeys(input, _envelopeAllowedKeys, 'document envelope');

    final schemaVersion = input['schemaVersion'];
    if (schemaVersion is! int || schemaVersion != documentSchemaVersion) {
      throw const DocumentValidationException(
        '"schemaVersion" must be integer $documentSchemaVersion.',
      );
    }

    final id = _assertNonEmptyString(input['id'], 'id');

    final rawBlocks = input['blocks'];
    if (rawBlocks is! List<Object?>) {
      throw const DocumentValidationException('"blocks" must be an array.');
    }

    final blocks = <EditorBlock>[
      for (var i = 0; i < rawBlocks.length; i++)
        EditorBlock.fromJson(rawBlocks[i], index: i),
    ];

    return DocumentEnvelopeV1(
      schemaVersion: schemaVersion,
      id: id,
      blocks: blocks,
    );
  }

  final int schemaVersion;
  final String id;
  final List<EditorBlock> blocks;

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'schemaVersion': schemaVersion,
      'id': id,
      'blocks': blocks.map((block) => block.toJson()).toList(growable: false),
    };
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    if (other is! DocumentEnvelopeV1) {
      return false;
    }
    if (other.schemaVersion != schemaVersion ||
        other.id != id ||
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
  int get hashCode => Object.hash(schemaVersion, id, Object.hashAll(blocks));

  @override
  String toString() =>
      'DocumentEnvelopeV1(schemaVersion: $schemaVersion, id: $id, blocks: $blocks)';
}

/// Returns true when [block] is an interchangeable text-type block.
bool isTextBlock(EditorBlock block) => block is TextLikeBlock;

/// Returns true when [block] is an [ImageBlock].
bool isImageBlock(EditorBlock block) => block is ImageBlock;

/// Maps a [TextLikeBlock] to its [TextBlockVariant].
TextBlockVariant getTextBlockVariant(TextLikeBlock block) {
  return switch (block) {
    TitleBlock() => TextBlockVariant.title,
    HeadingBlock(level: 1) => TextBlockVariant.heading1,
    HeadingBlock(level: 2) => TextBlockVariant.heading2,
    HeadingBlock(level: 3) => TextBlockVariant.heading3,
    HeadingBlock() => throw const DocumentValidationException(
      '"block.level" must be integer 1, 2, or 3.',
    ),
    TextBlock() => TextBlockVariant.text,
  };
}

/// Creates a [TitleBlock].
TitleBlock createTitleBlock(String id, [String text = '']) {
  return TitleBlock(id: id, text: text);
}

/// Creates a [HeadingBlock] with [level] 1, 2, or 3.
HeadingBlock createHeadingBlock(String id, int level, [String text = '']) {
  return HeadingBlock(id: id, level: level, text: text);
}

/// Creates a [TextBlock].
TextBlock createTextBlock(String id, [String text = '']) {
  return TextBlock(id: id, text: text);
}

/// Creates an [ImageBlock].
ImageBlock createImageBlock(
  String id, {
  String src = '',
  String alt = '',
  String? caption,
}) {
  return ImageBlock(id: id, src: src, alt: alt, caption: caption);
}

/// Creates a text-type block from [variant].
TextLikeBlock createBlockFromVariant(
  String id,
  TextBlockVariant variant, [
  String text = '',
]) {
  return switch (variant) {
    TextBlockVariant.title => createTitleBlock(id, text),
    TextBlockVariant.heading1 => createHeadingBlock(id, 1, text),
    TextBlockVariant.heading2 => createHeadingBlock(id, 2, text),
    TextBlockVariant.heading3 => createHeadingBlock(id, 3, text),
    TextBlockVariant.text => createTextBlock(id, text),
  };
}

/// Converts a text-type [block] into [targetVariant], preserving its `id` and `text`.
TextLikeBlock convertTextBlockVariant(
  EditorBlock block,
  TextBlockVariant targetVariant,
) {
  if (block is! TextLikeBlock) {
    throw DocumentValidationException(
      'Block "${block.id}" is not a text-type block.',
    );
  }
  return createBlockFromVariant(block.id, targetVariant, block.text);
}

/// Creates an empty v1 document envelope.
DocumentEnvelopeV1 createEmptyDocument(String id) {
  return DocumentEnvelopeV1.empty(id);
}

/// Generates the next deterministic, non-colliding block identifier for [doc].
String generateNextBlockId(DocumentEnvelopeV1 doc) {
  final existingIds = doc.blocks.map((block) => block.id).toSet();
  var counter = doc.blocks.length + 1;
  while (true) {
    final candidate = 'blk_${counter.toString().padLeft(3, '0')}';
    if (!existingIds.contains(candidate)) {
      return candidate;
    }
    counter += 1;
  }
}

/// Inserts [block] into [doc] at [index] (defaults to bottom of the stack).
DocumentEnvelopeV1 insertBlock(
  DocumentEnvelopeV1 doc,
  EditorBlock block, {
  int? index,
}) {
  final targetIndex = index ?? doc.blocks.length;
  _assertIndexInRange(targetIndex, 0, doc.blocks.length, 'index');
  if (doc.blocks.any((item) => item.id == block.id)) {
    throw DocumentValidationException(
      'Duplicate block id "${block.id}" in document.',
    );
  }

  final nextBlocks = <EditorBlock>[
    ...doc.blocks.sublist(0, targetIndex),
    block,
    ...doc.blocks.sublist(targetIndex),
  ];

  return DocumentEnvelopeV1(
    schemaVersion: doc.schemaVersion,
    id: doc.id,
    blocks: nextBlocks,
  );
}

/// Replaces the block matching [blockId] in [doc] with [nextBlock].
DocumentEnvelopeV1 updateBlock(
  DocumentEnvelopeV1 doc,
  String blockId,
  EditorBlock nextBlock,
) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  if (nextBlock.id != blockId &&
      doc.blocks.any((item) => item.id == nextBlock.id)) {
    throw DocumentValidationException(
      'Duplicate block id "${nextBlock.id}" in document.',
    );
  }

  final nextBlocks = <EditorBlock>[
    for (var i = 0; i < doc.blocks.length; i++)
      i == targetIndex ? nextBlock : doc.blocks[i],
  ];

  return DocumentEnvelopeV1(
    schemaVersion: doc.schemaVersion,
    id: doc.id,
    blocks: nextBlocks,
  );
}

/// Updates only the text content of the text-type block matching [blockId].
DocumentEnvelopeV1 updateTextBlockContent(
  DocumentEnvelopeV1 doc,
  String blockId,
  String text,
) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  final existing = doc.blocks[targetIndex];
  if (existing is! TextLikeBlock) {
    throw DocumentValidationException(
      'Block "$blockId" is not a text-type block.',
    );
  }
  final updated = createBlockFromVariant(
    existing.id,
    getTextBlockVariant(existing),
    text,
  );
  return updateBlock(doc, blockId, updated);
}

/// Updates the `src`, `alt`, and/or `caption` fields of the [ImageBlock]
/// matching [blockId]. Passing an empty `caption` clears it.
DocumentEnvelopeV1 updateImageBlock(
  DocumentEnvelopeV1 doc,
  String blockId, {
  String? src,
  String? alt,
  String? caption,
}) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  final existing = doc.blocks[targetIndex];
  if (existing is! ImageBlock) {
    throw DocumentValidationException(
      'Block "$blockId" is not an image block.',
    );
  }
  final updated = ImageBlock(
    id: existing.id,
    src: src ?? existing.src,
    alt: alt ?? existing.alt,
    caption: caption ?? existing.caption,
  );
  return updateBlock(doc, blockId, updated);
}

/// Converts the text-type block matching [blockId] to [targetVariant] while
/// preserving its `id`, position, and `text`.
DocumentEnvelopeV1 convertTextBlock(
  DocumentEnvelopeV1 doc,
  String blockId,
  TextBlockVariant targetVariant,
) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  final converted = convertTextBlockVariant(
    doc.blocks[targetIndex],
    targetVariant,
  );
  return updateBlock(doc, blockId, converted);
}

/// Removes the block matching [blockId] from [doc].
DocumentEnvelopeV1 removeBlock(DocumentEnvelopeV1 doc, String blockId) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  final nextBlocks = doc.blocks.where((item) => item.id != blockId).toList();
  return DocumentEnvelopeV1(
    schemaVersion: doc.schemaVersion,
    id: doc.id,
    blocks: nextBlocks,
  );
}

/// Moves a block from [fromIndex] to [toIndex] within [doc].
DocumentEnvelopeV1 moveBlock(
  DocumentEnvelopeV1 doc,
  int fromIndex,
  int toIndex,
) {
  if (doc.blocks.isEmpty) {
    throw const DocumentValidationException(
      'Cannot move blocks in an empty document.',
    );
  }
  final maxIndex = doc.blocks.length - 1;
  _assertIndexInRange(fromIndex, 0, maxIndex, 'fromIndex');
  _assertIndexInRange(toIndex, 0, maxIndex, 'toIndex');

  if (fromIndex == toIndex) {
    return doc;
  }

  final nextBlocks = List<EditorBlock>.of(doc.blocks);
  final moved = nextBlocks.removeAt(fromIndex);
  nextBlocks.insert(toIndex, moved);

  return DocumentEnvelopeV1(
    schemaVersion: doc.schemaVersion,
    id: doc.id,
    blocks: nextBlocks,
  );
}

/// Parses and strictly validates a decoded JSON value as [DocumentEnvelopeV1].
DocumentEnvelopeV1 parseDocument(Object? input) {
  return DocumentEnvelopeV1.fromJson(input);
}

/// Decodes and strictly validates a JSON string as [DocumentEnvelopeV1].
DocumentEnvelopeV1 deserializeDocument(String json) {
  final Object? decoded;
  try {
    decoded = jsonDecode(json);
  } on FormatException catch (error) {
    throw DocumentValidationException('Invalid JSON: ${error.message}');
  }
  return parseDocument(decoded);
}

/// Serializes [doc] to canonical JSON matching `spec/schema/document.v1.schema.json`.
String serializeDocument(DocumentEnvelopeV1 doc, {bool pretty = false}) {
  final payload = doc.toJson();
  if (pretty) {
    return const JsonEncoder.withIndent('  ').convert(payload);
  }
  return jsonEncode(payload);
}

void _assertAllowedKeys(
  Map<String, Object?> record,
  Set<String> allowed,
  String context,
) {
  for (final key in record.keys) {
    if (!allowed.contains(key)) {
      throw DocumentValidationException(
        'Unexpected property "$key" in $context.',
      );
    }
  }
}

String _assertNonEmptyString(Object? value, String fieldPath) {
  if (value is! String || value.isEmpty) {
    throw DocumentValidationException(
      '"$fieldPath" must be a non-empty string.',
    );
  }
  return value;
}

String _assertString(Object? value, String fieldPath) {
  if (value is! String) {
    throw DocumentValidationException('"$fieldPath" must be a string.');
  }
  return value;
}

int _assertHeadingLevel(Object? value, String fieldPath) {
  if (value is! int || !_validHeadingLevels.contains(value)) {
    throw DocumentValidationException(
      '"$fieldPath" must be integer 1, 2, or 3.',
    );
  }
  return value;
}

void _assertIndexInRange(int index, int min, int max, String label) {
  if (index < min || index > max) {
    throw DocumentValidationException(
      '"$label" must be an integer between $min and $max.',
    );
  }
}
