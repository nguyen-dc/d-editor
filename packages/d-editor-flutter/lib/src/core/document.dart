import 'dart:convert';

import 'marks.dart';

/// Supported document envelope schema major version.
const int documentSchemaVersion = 1;

/// Supported heading levels in `document.v1.schema.json`.
const List<int> headingLevels = <int>[1, 2, 3];

/// Interchangeable text-type component variants supported in v1.
enum TextBlockVariant { heading1, heading2, heading3, text }

/// Display width presets for [ImageBlock] matching `document.v1.schema.json`.
enum ImageBlockWidth {
  /// Default width inside the editor's padded content column (omitted in canonical JSON).
  standard('default'),

  /// Full-bleed width spanning 100% of the editor width with no border radius.
  full('full');

  const ImageBlockWidth(this.wireValue);

  final String wireValue;
}

ImageBlockWidth _assertImageWidth(Object? value, String fieldPath) {
  if (value is! String) {
    throw DocumentValidationException(
      '"$fieldPath" must be "default" or "full".',
    );
  }
  switch (value) {
    case 'default':
      return ImageBlockWidth.standard;
    case 'full':
      return ImageBlockWidth.full;
    default:
      throw DocumentValidationException(
        '"$fieldPath" must be "default" or "full".',
      );
  }
}

const Set<String> _envelopeAllowedKeys = <String>{
  'schemaVersion',
  'id',
  'blocks',
};

const Set<String> _headingAllowedKeys = <String>{'id', 'type', 'level', 'text'};

const Set<String> _textAllowedKeys = <String>{'id', 'type', 'text', 'marks'};

const Set<String> _imageAllowedKeys = <String>{
  'id',
  'type',
  'src',
  'alt',
  'width',
  'caption',
  'captionMarks',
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
      case 'heading':
        _assertAllowedKeys(input, _headingAllowedKeys, context);
        final level = _assertHeadingLevel(input['level'], '$context.level');
        final text = _assertString(input['text'], '$context.text');
        return HeadingBlock(id: id, level: level, text: text);
      case 'text':
        _assertAllowedKeys(input, _textAllowedKeys, context);
        final text = _assertString(input['text'], '$context.text');
        final marks = input.containsKey('marks')
            ? validateAndNormalizeTextMarks(
                input['marks'],
                text.length,
                '$context.marks',
              )
            : const <TextMark>[];
        return TextBlock(id: id, text: text, marks: marks);
      case 'image':
      case 'feature':
        _assertAllowedKeys(input, _imageAllowedKeys, context);
        final src = _assertString(input['src'], '$context.src');
        final alt = _assertString(input['alt'], '$context.alt');
        final defaultWidth = rawType == 'feature'
            ? ImageBlockWidth.full
            : ImageBlockWidth.standard;
        final width = input.containsKey('width')
            ? _assertImageWidth(input['width'], '$context.width')
            : defaultWidth;
        final caption = input.containsKey('caption')
            ? _assertString(input['caption'], '$context.caption')
            : null;
        final captionMarks = input.containsKey('captionMarks')
            ? validateAndNormalizeTextMarks(
                input['captionMarks'],
                (caption ?? '').length,
                '$context.captionMarks',
              )
            : const <TextMark>[];
        if (rawType == 'feature') {
          return FeatureBlock(
            id: id,
            src: src,
            alt: alt,
            width: width,
            caption: caption,
            captionMarks: captionMarks,
          );
        }
        return ImageBlock(
          id: id,
          src: src,
          alt: alt,
          width: width,
          caption: caption,
          captionMarks: captionMarks,
        );
      default:
        throw DocumentValidationException(
          'Unsupported block type "$rawType" in $context.',
        );
    }
  }
}

/// Shared base for interchangeable text-type blocks (`heading`, `text`).
sealed class TextLikeBlock extends EditorBlock {
  const TextLikeBlock({required super.id, required this.text});

  final String text;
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

/// Plain text paragraph block (may include line breaks and optional inline
/// formatting marks).
final class TextBlock extends TextLikeBlock {
  TextBlock({
    required super.id,
    super.text = '',
    List<TextMark> marks = const <TextMark>[],
  }) : marks = validateProgrammaticTextMarks(
         marks,
         text.length,
         'block.marks',
       ) {
    _assertNonEmptyString(id, 'block.id');
  }

  final List<TextMark> marks;

  @override
  String get type => 'text';

  @override
  Map<String, Object?> toJson() {
    _assertNonEmptyString(id, 'block.id');
    return <String, Object?>{
      'id': id,
      'type': type,
      'text': text,
      if (marks.isNotEmpty)
        'marks': marks.map((mark) => mark.toJson()).toList(growable: false),
    };
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is TextBlock &&
        other.id == id &&
        other.text == text &&
        areTextMarksEqual(other.marks, marks);
  }

  @override
  int get hashCode => Object.hash(type, id, text, Object.hashAll(marks));

  @override
  String toString() => 'TextBlock(id: $id, text: $text, marks: $marks)';
}

/// Shared base for image-media blocks (`image`, `feature`).
sealed class ImageLikeBlock extends EditorBlock {
  ImageLikeBlock({
    required super.id,
    this.src = '',
    this.alt = '',
    required this.width,
    String? caption,
    List<TextMark> captionMarks = const <TextMark>[],
  }) : caption = (caption == null || caption.isEmpty) ? null : caption,
       captionMarks = validateProgrammaticTextMarks(
         captionMarks,
         (caption == null || caption.isEmpty) ? 0 : caption.length,
         'block.captionMarks',
       ) {
    _assertNonEmptyString(id, 'block.id');
  }

  final String src;
  final String alt;
  final ImageBlockWidth width;
  final String? caption;
  final List<TextMark> captionMarks;
}

/// Image block referencing an uploaded media URL with accessible alternative
/// text, an optional visible caption, and optional inline caption formatting.
final class ImageBlock extends ImageLikeBlock {
  ImageBlock({
    required super.id,
    super.src = '',
    super.alt = '',
    super.width = ImageBlockWidth.standard,
    super.caption,
    super.captionMarks = const <TextMark>[],
  });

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
      if (width == ImageBlockWidth.full) 'width': width.wireValue,
      if (caption != null && caption!.isNotEmpty) 'caption': caption,
      if (caption != null && caption!.isNotEmpty && captionMarks.isNotEmpty)
        'captionMarks': captionMarks
            .map((mark) => mark.toJson())
            .toList(growable: false),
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
        other.width == width &&
        other.caption == caption &&
        areTextMarksEqual(other.captionMarks, captionMarks);
  }

  @override
  int get hashCode => Object.hash(
    type,
    id,
    src,
    alt,
    width,
    caption,
    Object.hashAll(captionMarks),
  );

  @override
  String toString() =>
      'ImageBlock(id: $id, src: $src, alt: $alt, width: ${width.wireValue}, caption: $caption, captionMarks: $captionMarks)';
}

/// Singleton full-bleed-by-default feature image block.
final class FeatureBlock extends ImageLikeBlock {
  FeatureBlock({
    required super.id,
    super.src = '',
    super.alt = '',
    super.width = ImageBlockWidth.full,
    super.caption,
    super.captionMarks = const <TextMark>[],
  });

  @override
  String get type => 'feature';

  @override
  Map<String, Object?> toJson() {
    _assertNonEmptyString(id, 'block.id');
    return <String, Object?>{
      'id': id,
      'type': type,
      'src': src,
      'alt': alt,
      if (width == ImageBlockWidth.standard) 'width': width.wireValue,
      if (caption != null && caption!.isNotEmpty) 'caption': caption,
      if (caption != null && caption!.isNotEmpty && captionMarks.isNotEmpty)
        'captionMarks': captionMarks
            .map((mark) => mark.toJson())
            .toList(growable: false),
    };
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is FeatureBlock &&
        other.id == id &&
        other.src == src &&
        other.alt == alt &&
        other.width == width &&
        other.caption == caption &&
        areTextMarksEqual(other.captionMarks, captionMarks);
  }

  @override
  int get hashCode => Object.hash(
    type,
    id,
    src,
    alt,
    width,
    caption,
    Object.hashAll(captionMarks),
  );

  @override
  String toString() =>
      'FeatureBlock(id: $id, src: $src, alt: $alt, width: ${width.wireValue}, caption: $caption, captionMarks: $captionMarks)';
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
    _assertAtMostOneFeatureBlock(this.blocks);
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

/// Returns true when [block] is a [FeatureBlock].
bool isFeatureBlock(EditorBlock block) => block is FeatureBlock;

/// Returns true when [block] is an [ImageBlock] or [FeatureBlock].
bool isImageLikeBlock(EditorBlock block) => block is ImageLikeBlock;

/// Returns the effective display width for an [ImageLikeBlock].
ImageBlockWidth getEffectiveImageWidth(ImageLikeBlock block) => block.width;

/// Returns the singleton [FeatureBlock] in [doc], or `null` when absent.
FeatureBlock? findFeatureBlock(DocumentEnvelopeV1 doc) {
  for (final block in doc.blocks) {
    if (block is FeatureBlock) {
      return block;
    }
  }
  return null;
}

/// Returns true when [doc] contains a [FeatureBlock].
bool hasFeatureBlock(DocumentEnvelopeV1 doc) => findFeatureBlock(doc) != null;

/// Maps a [TextLikeBlock] to its [TextBlockVariant].
TextBlockVariant getTextBlockVariant(TextLikeBlock block) {
  return switch (block) {
    HeadingBlock(level: 1) => TextBlockVariant.heading1,
    HeadingBlock(level: 2) => TextBlockVariant.heading2,
    HeadingBlock(level: 3) => TextBlockVariant.heading3,
    HeadingBlock() => throw const DocumentValidationException(
      '"block.level" must be integer 1, 2, or 3.',
    ),
    TextBlock() => TextBlockVariant.text,
  };
}

/// Creates a [HeadingBlock] with [level] 1, 2, or 3.
HeadingBlock createHeadingBlock(String id, int level, [String text = '']) {
  return HeadingBlock(id: id, level: level, text: text);
}

/// Creates a [TextBlock] with optional normalized inline [marks].
TextBlock createTextBlock(
  String id, [
  String text = '',
  List<TextMark> marks = const <TextMark>[],
]) {
  return TextBlock(id: id, text: text, marks: marks);
}

/// Creates an [ImageBlock].
ImageBlock createImageBlock(
  String id, {
  String src = '',
  String alt = '',
  ImageBlockWidth width = ImageBlockWidth.standard,
  String? caption,
  List<TextMark> captionMarks = const <TextMark>[],
}) {
  return ImageBlock(
    id: id,
    src: src,
    alt: alt,
    width: width,
    caption: caption,
    captionMarks: captionMarks,
  );
}

/// Creates a [FeatureBlock] (defaults to [ImageBlockWidth.full]).
FeatureBlock createFeatureBlock(
  String id, {
  String src = '',
  String alt = '',
  ImageBlockWidth width = ImageBlockWidth.full,
  String? caption,
  List<TextMark> captionMarks = const <TextMark>[],
}) {
  return FeatureBlock(
    id: id,
    src: src,
    alt: alt,
    width: width,
    caption: caption,
    captionMarks: captionMarks,
  );
}

/// Creates a text-type block from [variant].
TextLikeBlock createBlockFromVariant(
  String id,
  TextBlockVariant variant, [
  String text = '',
]) {
  return switch (variant) {
    TextBlockVariant.heading1 => createHeadingBlock(id, 1, text),
    TextBlockVariant.heading2 => createHeadingBlock(id, 2, text),
    TextBlockVariant.heading3 => createHeadingBlock(id, 3, text),
    TextBlockVariant.text => createTextBlock(id, text),
  };
}

/// Converts a text-type [block] into [targetVariant], preserving its `id` and `text`.
/// Inline marks are preserved only when staying on `TextBlockVariant.text`.
TextLikeBlock convertTextBlockVariant(
  EditorBlock block,
  TextBlockVariant targetVariant,
) {
  if (block is! TextLikeBlock) {
    throw DocumentValidationException(
      'Block "${block.id}" is not a text-type block.',
    );
  }
  if (targetVariant == TextBlockVariant.text && block is TextBlock) {
    return createTextBlock(block.id, block.text, block.marks);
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

/// Result returned by [insertBlocks].
final class InsertBlocksResult {
  const InsertBlocksResult({
    required this.document,
    required this.insertedBlockIds,
  });

  final DocumentEnvelopeV1 document;
  final List<String> insertedBlockIds;
}

/// Result returned by [duplicateBlock].
final class DuplicateBlockResult {
  const DuplicateBlockResult({
    required this.document,
    required this.duplicatedBlockId,
  });

  final DocumentEnvelopeV1 document;
  final String duplicatedBlockId;
}

/// Target location inside a document for [pasteBlocksAtSelection].
sealed class PasteTarget {
  const PasteTarget();
}

/// Paste into an empty document or at an explicit stack [index].
final class EmptyPasteTarget extends PasteTarget {
  const EmptyPasteTarget({this.index});

  final int? index;
}

/// Paste immediately after the non-text block matching [blockId].
final class BlockPasteTarget extends PasteTarget {
  const BlockPasteTarget({required this.blockId});

  final String blockId;
}

/// Paste into the text-type block matching [blockId] at `[selectionStart, selectionEnd]`.
final class TextPasteTarget extends PasteTarget {
  const TextPasteTarget({
    required this.blockId,
    required this.selectionStart,
    required this.selectionEnd,
  });

  final String blockId;
  final int selectionStart;
  final int selectionEnd;
}

/// Result returned by [pasteBlocksAtSelection].
final class PasteBlocksResult {
  const PasteBlocksResult({
    required this.document,
    required this.focusBlockId,
    required this.caretOffset,
    required this.insertedBlockIds,
    required this.pastedBlockIds,
  });

  final DocumentEnvelopeV1 document;
  final String? focusBlockId;
  final int? caretOffset;
  final List<String> insertedBlockIds;

  /// One entry per block in the input `pastedBlocks` list, mapping each
  /// pasted block to its resulting block ID in [document] (either freshly
  /// allocated or the existing block it merged into).
  final List<String?> pastedBlockIds;
}

/// Clones [block] with a new [nextId].
EditorBlock cloneBlockWithId(EditorBlock block, String nextId) {
  final validId = _assertNonEmptyString(nextId, 'block.id');
  return switch (block) {
    HeadingBlock() => createHeadingBlock(validId, block.level, block.text),
    TextBlock() => createTextBlock(validId, block.text, block.marks),
    ImageBlock() => createImageBlock(
      validId,
      src: block.src,
      alt: block.alt,
      width: block.width,
      caption: block.caption,
      captionMarks: block.captionMarks,
    ),
    FeatureBlock() => createFeatureBlock(
      validId,
      src: block.src,
      alt: block.alt,
      width: block.width,
      caption: block.caption,
      captionMarks: block.captionMarks,
    ),
  };
}

String _allocateNextBlockId(Set<String> existingIds) {
  var counter = existingIds.length + 1;
  while (true) {
    final candidate = 'blk_${counter.toString().padLeft(3, '0')}';
    if (existingIds.add(candidate)) {
      return candidate;
    }
    counter += 1;
  }
}

/// Inserts [blocks] into [doc] starting at [index] (defaults to bottom),
/// assigning fresh unique IDs to every inserted block.
InsertBlocksResult insertBlocks(
  DocumentEnvelopeV1 doc,
  List<EditorBlock> blocks, {
  int? index,
}) {
  final targetIndex = index ?? doc.blocks.length;
  _assertIndexInRange(targetIndex, 0, doc.blocks.length, 'index');

  if (blocks.isEmpty) {
    return InsertBlocksResult(
      document: doc,
      insertedBlockIds: const <String>[],
    );
  }

  final existingIds = doc.blocks.map((item) => item.id).toSet();
  final assignedBlocks = <EditorBlock>[];
  final insertedBlockIds = <String>[];

  for (final block in blocks) {
    final freshId = _allocateNextBlockId(existingIds);
    assignedBlocks.add(cloneBlockWithId(block, freshId));
    insertedBlockIds.add(freshId);
  }

  final nextBlocks = <EditorBlock>[
    ...doc.blocks.sublist(0, targetIndex),
    ...assignedBlocks,
    ...doc.blocks.sublist(targetIndex),
  ];

  return InsertBlocksResult(
    document: DocumentEnvelopeV1(
      schemaVersion: doc.schemaVersion,
      id: doc.id,
      blocks: nextBlocks,
    ),
    insertedBlockIds: List<String>.unmodifiable(insertedBlockIds),
  );
}

/// Clones the block matching [blockId] immediately below it with a fresh ID.
DuplicateBlockResult duplicateBlock(DocumentEnvelopeV1 doc, String blockId) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  final source = doc.blocks[targetIndex];
  if (source is FeatureBlock) {
    throw DocumentValidationException(
      'Feature block "$blockId" cannot be duplicated.',
    );
  }
  final inserted = insertBlocks(doc, <EditorBlock>[
    source,
  ], index: targetIndex + 1);
  return DuplicateBlockResult(
    document: inserted.document,
    duplicatedBlockId: inserted.insertedBlockIds.first,
  );
}

/// Atomically splices [pastedBlocks] into [doc] at [target], returning the
/// next document plus focus and caret placement metadata.
PasteBlocksResult pasteBlocksAtSelection(
  DocumentEnvelopeV1 doc,
  PasteTarget target,
  List<EditorBlock> pastedBlocks, {
  bool preserveSingleBlockType = false,
}) {
  if (pastedBlocks.isEmpty) {
    return PasteBlocksResult(
      document: doc,
      focusBlockId: switch (target) {
        EmptyPasteTarget() => null,
        BlockPasteTarget(:final blockId) => blockId,
        TextPasteTarget(:final blockId) => blockId,
      },
      caretOffset: switch (target) {
        TextPasteTarget(:final selectionStart) => selectionStart,
        _ => null,
      },
      insertedBlockIds: const <String>[],
      pastedBlockIds: const <String?>[],
    );
  }

  var docHasFeature = hasFeatureBlock(doc);
  final normalizedPasted = <EditorBlock>[
    for (final item in pastedBlocks)
      if (item is FeatureBlock)
        if (docHasFeature)
          createImageBlock(
            item.id,
            src: item.src,
            alt: item.alt,
            width: getEffectiveImageWidth(item),
            caption: item.caption,
            captionMarks: item.captionMarks,
          )
        else
          (() {
            docHasFeature = true;
            return item;
          })()
      else
        item,
  ];
  return _pasteNormalizedBlocksAtSelection(
    doc,
    target,
    normalizedPasted,
    preserveSingleBlockType: preserveSingleBlockType,
  );
}

PasteBlocksResult _pasteNormalizedBlocksAtSelection(
  DocumentEnvelopeV1 doc,
  PasteTarget target,
  List<EditorBlock> pastedBlocks, {
  bool preserveSingleBlockType = false,
}) {
  int? endCaretFor(DocumentEnvelopeV1 targetDoc, String? blockId) {
    if (blockId == null) {
      return null;
    }
    for (final item in targetDoc.blocks) {
      if (item.id == blockId) {
        return item is TextLikeBlock ? item.text.length : null;
      }
    }
    return null;
  }

  switch (target) {
    case EmptyPasteTarget(:final index):
      final targetIndex = index ?? (doc.blocks.isEmpty ? 0 : doc.blocks.length);
      final inserted = insertBlocks(doc, pastedBlocks, index: targetIndex);
      final focusBlockId = inserted.insertedBlockIds.last;
      return PasteBlocksResult(
        document: inserted.document,
        focusBlockId: focusBlockId,
        caretOffset: endCaretFor(inserted.document, focusBlockId),
        insertedBlockIds: inserted.insertedBlockIds,
        pastedBlockIds: List<String?>.unmodifiable(inserted.insertedBlockIds),
      );

    case BlockPasteTarget(:final blockId):
      final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
      if (targetIndex == -1) {
        throw DocumentValidationException('Block "$blockId" not found.');
      }
      final inserted = insertBlocks(doc, pastedBlocks, index: targetIndex + 1);
      final focusBlockId = inserted.insertedBlockIds.last;
      return PasteBlocksResult(
        document: inserted.document,
        focusBlockId: focusBlockId,
        caretOffset: endCaretFor(inserted.document, focusBlockId),
        insertedBlockIds: inserted.insertedBlockIds,
        pastedBlockIds: List<String?>.unmodifiable(inserted.insertedBlockIds),
      );

    case TextPasteTarget(
      :final blockId,
      :final selectionStart,
      :final selectionEnd,
    ):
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

      final textLen = existing.text.length;
      final start = selectionStart.clamp(0, textLen);
      final end = selectionEnd.clamp(start, textLen);
      final before = existing.text.substring(0, start);
      final after = existing.text.substring(end);
      final existingMarks = existing is TextBlock
          ? existing.marks
          : const <TextMark>[];
      final beforeMarks = existing is TextBlock
          ? sliceTextMarks(existingMarks, 0, start)
          : const <TextMark>[];
      final afterMarks = existing is TextBlock
          ? sliceTextMarks(existingMarks, end, textLen)
          : const <TextMark>[];
      final firstPasted = pastedBlocks.first;

      // Single plain-text block pasted inline
      if (pastedBlocks.length == 1 &&
          firstPasted is TextBlock &&
          !preserveSingleBlockType) {
        if (existing is HeadingBlock && firstPasted.text.contains('\n')) {
          final newlineIndex = firstPasted.text.indexOf('\n');
          final firstLine = firstPasted.text.substring(0, newlineIndex);
          final rest = firstPasted.text.substring(newlineIndex + 1);
          final restMarks = sliceTextMarks(
            firstPasted.marks,
            newlineIndex + 1,
            firstPasted.text.length,
          );
          final updatedDoc = updateBlock(
            doc,
            existing.id,
            createHeadingBlock(
              existing.id,
              existing.level,
              '$before$firstLine',
            ),
          );
          final inserted = insertBlocks(updatedDoc, <EditorBlock>[
            createTextBlock('paste_trailing', '$rest$after', restMarks),
          ], index: targetIndex + 1);
          return PasteBlocksResult(
            document: inserted.document,
            focusBlockId: inserted.insertedBlockIds.first,
            caretOffset: rest.length,
            insertedBlockIds: inserted.insertedBlockIds,
            pastedBlockIds: List<String?>.unmodifiable(<String?>[existing.id]),
          );
        }

        if (existing is TextBlock) {
          final merged = concatTextRuns(<TextRunInput>[
            TextRunInput(text: before, marks: beforeMarks),
            TextRunInput(text: firstPasted.text, marks: firstPasted.marks),
            TextRunInput(text: after, marks: afterMarks),
          ]);
          final updatedDoc = updateTextBlock(
            doc,
            existing.id,
            merged.text,
            marks: merged.marks,
          );
          return PasteBlocksResult(
            document: updatedDoc,
            focusBlockId: existing.id,
            caretOffset: before.length + firstPasted.text.length,
            insertedBlockIds: const <String>[],
            pastedBlockIds: List<String?>.unmodifiable(<String?>[existing.id]),
          );
        }

        final heading = existing as HeadingBlock;
        final mergedText = '$before${firstPasted.text}$after';
        final updatedDoc = updateBlock(
          doc,
          existing.id,
          createHeadingBlock(heading.id, heading.level, mergedText),
        );
        return PasteBlocksResult(
          document: updatedDoc,
          focusBlockId: existing.id,
          caretOffset: before.length + firstPasted.text.length,
          insertedBlockIds: const <String>[],
          pastedBlockIds: List<String?>.unmodifiable(<String?>[existing.id]),
        );
      }

      // Replacing an empty (or fully selected) text block in place
      if (before.isEmpty && after.isEmpty) {
        final withoutTarget = removeBlock(doc, existing.id);
        final inserted = insertBlocks(
          withoutTarget,
          pastedBlocks,
          index: targetIndex,
        );
        final focusBlockId = inserted.insertedBlockIds.last;
        return PasteBlocksResult(
          document: inserted.document,
          focusBlockId: focusBlockId,
          caretOffset: endCaretFor(inserted.document, focusBlockId),
          insertedBlockIds: inserted.insertedBlockIds,
          pastedBlockIds: List<String?>.unmodifiable(inserted.insertedBlockIds),
        );
      }

      // Caret at start (before empty, after non-empty)
      if (before.isEmpty) {
        final lastPasted = pastedBlocks.last;
        if (!preserveSingleBlockType &&
            existing is TextBlock &&
            lastPasted is TextBlock) {
          final mergedRun = concatTextRuns(<TextRunInput>[
            TextRunInput(text: lastPasted.text, marks: lastPasted.marks),
            TextRunInput(text: after, marks: afterMarks),
          ]);
          final mergedLast = createTextBlock(
            lastPasted.id,
            mergedRun.text,
            mergedRun.marks,
          );
          final combined = <EditorBlock>[
            ...pastedBlocks.sublist(0, pastedBlocks.length - 1),
            mergedLast,
          ];
          final withoutTarget = removeBlock(doc, existing.id);
          final inserted = insertBlocks(
            withoutTarget,
            combined,
            index: targetIndex,
          );
          return PasteBlocksResult(
            document: inserted.document,
            focusBlockId: inserted.insertedBlockIds.last,
            caretOffset: lastPasted.text.length,
            insertedBlockIds: inserted.insertedBlockIds,
            pastedBlockIds: List<String?>.unmodifiable(
              inserted.insertedBlockIds,
            ),
          );
        }

        final updatedDoc = existing is TextBlock
            ? updateTextBlock(doc, existing.id, after, marks: afterMarks)
            : updateBlock(
                doc,
                existing.id,
                createHeadingBlock(
                  existing.id,
                  (existing as HeadingBlock).level,
                  after,
                ),
              );
        final inserted = insertBlocks(
          updatedDoc,
          pastedBlocks,
          index: targetIndex,
        );
        final focusBlockId = inserted.insertedBlockIds.last;
        return PasteBlocksResult(
          document: inserted.document,
          focusBlockId: focusBlockId,
          caretOffset: endCaretFor(inserted.document, focusBlockId),
          insertedBlockIds: inserted.insertedBlockIds,
          pastedBlockIds: List<String?>.unmodifiable(inserted.insertedBlockIds),
        );
      }

      // Caret at end (before non-empty, after empty)
      if (after.isEmpty) {
        if (!preserveSingleBlockType &&
            existing is TextBlock &&
            firstPasted is TextBlock) {
          final mergedRun = concatTextRuns(<TextRunInput>[
            TextRunInput(text: before, marks: beforeMarks),
            TextRunInput(text: firstPasted.text, marks: firstPasted.marks),
          ]);
          final updatedDoc = updateTextBlock(
            doc,
            existing.id,
            mergedRun.text,
            marks: mergedRun.marks,
          );
          final remaining = pastedBlocks.sublist(1);
          final inserted = insertBlocks(
            updatedDoc,
            remaining,
            index: targetIndex + 1,
          );
          final focusBlockId = inserted.insertedBlockIds.isNotEmpty
              ? inserted.insertedBlockIds.last
              : existing.id;
          return PasteBlocksResult(
            document: inserted.document,
            focusBlockId: focusBlockId,
            caretOffset: endCaretFor(inserted.document, focusBlockId),
            insertedBlockIds: inserted.insertedBlockIds,
            pastedBlockIds: List<String?>.unmodifiable(<String?>[
              existing.id,
              ...inserted.insertedBlockIds,
            ]),
          );
        }

        final updatedDoc = existing is TextBlock
            ? updateTextBlock(doc, existing.id, before, marks: beforeMarks)
            : updateBlock(
                doc,
                existing.id,
                createHeadingBlock(
                  existing.id,
                  (existing as HeadingBlock).level,
                  before,
                ),
              );
        final inserted = insertBlocks(
          updatedDoc,
          pastedBlocks,
          index: targetIndex + 1,
        );
        final focusBlockId = inserted.insertedBlockIds.last;
        return PasteBlocksResult(
          document: inserted.document,
          focusBlockId: focusBlockId,
          caretOffset: endCaretFor(inserted.document, focusBlockId),
          insertedBlockIds: inserted.insertedBlockIds,
          pastedBlockIds: List<String?>.unmodifiable(inserted.insertedBlockIds),
        );
      }

      // Caret strictly in middle (both before and after non-empty)
      if (!preserveSingleBlockType &&
          existing is TextBlock &&
          firstPasted is TextBlock) {
        final mergedFirst = concatTextRuns(<TextRunInput>[
          TextRunInput(text: before, marks: beforeMarks),
          TextRunInput(text: firstPasted.text, marks: firstPasted.marks),
        ]);
        final updatedDoc = updateTextBlock(
          doc,
          existing.id,
          mergedFirst.text,
          marks: mergedFirst.marks,
        );
        final remaining = pastedBlocks.sublist(1);
        final lastRemaining = remaining.isNotEmpty ? remaining.last : null;
        if (lastRemaining is TextBlock) {
          final mergedLastRun = concatTextRuns(<TextRunInput>[
            TextRunInput(text: lastRemaining.text, marks: lastRemaining.marks),
            TextRunInput(text: after, marks: afterMarks),
          ]);
          final mergedLast = createTextBlock(
            lastRemaining.id,
            mergedLastRun.text,
            mergedLastRun.marks,
          );
          final toInsert = <EditorBlock>[
            ...remaining.sublist(0, remaining.length - 1),
            mergedLast,
          ];
          final inserted = insertBlocks(
            updatedDoc,
            toInsert,
            index: targetIndex + 1,
          );
          final focusBlockId = inserted.insertedBlockIds.isNotEmpty
              ? inserted.insertedBlockIds.last
              : existing.id;
          return PasteBlocksResult(
            document: inserted.document,
            focusBlockId: focusBlockId,
            caretOffset: lastRemaining.text.length,
            insertedBlockIds: inserted.insertedBlockIds,
            pastedBlockIds: List<String?>.unmodifiable(<String?>[
              existing.id,
              ...inserted.insertedBlockIds,
            ]),
          );
        }

        final toInsert = <EditorBlock>[
          ...remaining,
          createTextBlock('paste_trailing', after, afterMarks),
        ];
        final inserted = insertBlocks(
          updatedDoc,
          toInsert,
          index: targetIndex + 1,
        );
        final lastPastedInsertedIndex = remaining.length - 1;
        final focusBlockId = lastPastedInsertedIndex >= 0
            ? inserted.insertedBlockIds[lastPastedInsertedIndex]
            : existing.id;
        return PasteBlocksResult(
          document: inserted.document,
          focusBlockId: focusBlockId,
          caretOffset: endCaretFor(inserted.document, focusBlockId),
          insertedBlockIds: inserted.insertedBlockIds,
          pastedBlockIds: List<String?>.unmodifiable(<String?>[
            existing.id,
            ...inserted.insertedBlockIds.sublist(0, remaining.length),
          ]),
        );
      }

      // Structural split mid-paragraph
      final updatedDoc = existing is TextBlock
          ? updateTextBlock(doc, existing.id, before, marks: beforeMarks)
          : updateBlock(
              doc,
              existing.id,
              createHeadingBlock(
                existing.id,
                (existing as HeadingBlock).level,
                before,
              ),
            );
      final toInsert = <EditorBlock>[
        ...pastedBlocks,
        createTextBlock('paste_trailing', after, afterMarks),
      ];
      final inserted = insertBlocks(
        updatedDoc,
        toInsert,
        index: targetIndex + 1,
      );
      final focusBlockId = inserted.insertedBlockIds[pastedBlocks.length - 1];
      return PasteBlocksResult(
        document: inserted.document,
        focusBlockId: focusBlockId,
        caretOffset: endCaretFor(inserted.document, focusBlockId),
        insertedBlockIds: inserted.insertedBlockIds,
        pastedBlockIds: List<String?>.unmodifiable(
          inserted.insertedBlockIds.sublist(0, pastedBlocks.length),
        ),
      );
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

/// Updates the text and inline [marks] of a [TextBlock] matching [blockId].
DocumentEnvelopeV1 updateTextBlock(
  DocumentEnvelopeV1 doc,
  String blockId,
  String text, {
  List<TextMark> marks = const <TextMark>[],
}) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  final existing = doc.blocks[targetIndex];
  if (existing is! TextBlock) {
    throw DocumentValidationException(
      'Block "$blockId" is not a plain text block.',
    );
  }
  return updateBlock(doc, blockId, createTextBlock(existing.id, text, marks));
}

/// Applies a text edit to the text-type block matching [blockId], shifting and
/// preserving inline marks for [TextBlock]s.
DocumentEnvelopeV1 applyTextBlockEdit(
  DocumentEnvelopeV1 doc,
  String blockId,
  String nextText, {
  int? caretAfter,
  List<InlineTextStyle>? activeStyles,
}) {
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
  if (existing is HeadingBlock) {
    return updateBlock(
      doc,
      blockId,
      createHeadingBlock(existing.id, existing.level, nextText),
    );
  }
  final textBlock = existing as TextBlock;
  final edited = applyTextEditWithMarks(
    textBlock.text,
    textBlock.marks,
    nextText,
    caretAfter: caretAfter,
    activeStyles: activeStyles,
  );
  return updateBlock(
    doc,
    blockId,
    createTextBlock(textBlock.id, edited.text, edited.marks),
  );
}

/// Updates the text content of the text-type block matching [blockId],
/// shifting existing inline marks when the block is a [TextBlock].
DocumentEnvelopeV1 updateTextBlockContent(
  DocumentEnvelopeV1 doc,
  String blockId,
  String text,
) {
  return applyTextBlockEdit(doc, blockId, text);
}

/// Toggles [style] across `[selectionStart, selectionEnd)` on the [TextBlock]
/// matching [blockId].
DocumentEnvelopeV1 toggleTextBlockStyle(
  DocumentEnvelopeV1 doc,
  String blockId,
  InlineTextStyle style,
  int selectionStart,
  int selectionEnd,
) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  final existing = doc.blocks[targetIndex];
  if (existing is! TextBlock) {
    throw DocumentValidationException(
      'Inline styles are only supported on plain text blocks (got "${existing.type}").',
    );
  }
  final nextMarks = toggleStylesInRange(
    existing.text.length,
    existing.marks,
    style,
    selectionStart,
    selectionEnd,
  );
  return updateBlock(
    doc,
    blockId,
    createTextBlock(existing.id, existing.text, nextMarks),
  );
}

/// Explicitly enables or disables [style] across `[selectionStart, selectionEnd)`
/// on the [TextBlock] matching [blockId].
DocumentEnvelopeV1 setTextBlockStyle(
  DocumentEnvelopeV1 doc,
  String blockId,
  InlineTextStyle style, {
  required bool enabled,
  required int selectionStart,
  required int selectionEnd,
}) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  final existing = doc.blocks[targetIndex];
  if (existing is! TextBlock) {
    throw DocumentValidationException(
      'Inline styles are only supported on plain text blocks (got "${existing.type}").',
    );
  }
  final nextMarks = setStyleInRange(
    existing.text.length,
    existing.marks,
    style,
    enabled: enabled,
    selectionStart: selectionStart,
    selectionEnd: selectionEnd,
  );
  return updateBlock(
    doc,
    blockId,
    createTextBlock(existing.id, existing.text, nextMarks),
  );
}

/// Updates the `src`, `alt`, `width`, `caption`, and/or `captionMarks` fields
/// of the [ImageLikeBlock] (`image` or `feature`) matching [blockId]. Passing
/// an empty `caption` clears both caption and marks.
DocumentEnvelopeV1 updateImageBlock(
  DocumentEnvelopeV1 doc,
  String blockId, {
  String? src,
  String? alt,
  ImageBlockWidth? width,
  String? caption,
  List<TextMark>? captionMarks,
}) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  final existing = doc.blocks[targetIndex];
  if (existing is! ImageLikeBlock) {
    throw DocumentValidationException(
      'Block "$blockId" is not an image block.',
    );
  }
  final nextCaption = caption ?? existing.caption;
  final nextCaptionMarks =
      captionMarks ??
      (caption != null
          ? applyTextEditWithMarks(
              existing.caption ?? '',
              existing.captionMarks,
              caption,
            ).marks
          : existing.captionMarks);
  final ImageLikeBlock updated = existing is FeatureBlock
      ? FeatureBlock(
          id: existing.id,
          src: src ?? existing.src,
          alt: alt ?? existing.alt,
          width: width ?? existing.width,
          caption: nextCaption,
          captionMarks: nextCaptionMarks,
        )
      : ImageBlock(
          id: existing.id,
          src: src ?? existing.src,
          alt: alt ?? existing.alt,
          width: width ?? existing.width,
          caption: nextCaption,
          captionMarks: nextCaptionMarks,
        );
  return updateBlock(doc, blockId, updated);
}

/// Applies an inline caption edit on the [ImageLikeBlock] matching [blockId],
/// shifting/preserving `captionMarks` and applying optional [activeStyles].
DocumentEnvelopeV1 applyImageCaptionEdit(
  DocumentEnvelopeV1 doc,
  String blockId,
  String nextCaption, {
  int? caretAfter,
  List<InlineTextStyle>? activeStyles,
}) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  final existing = doc.blocks[targetIndex];
  if (existing is! ImageLikeBlock) {
    throw DocumentValidationException(
      'Block "$blockId" is not an image block.',
    );
  }
  final edited = applyTextEditWithMarks(
    existing.caption ?? '',
    existing.captionMarks,
    nextCaption,
    caretAfter: caretAfter,
    activeStyles: activeStyles,
  );
  return updateBlock(
    doc,
    blockId,
    existing is FeatureBlock
        ? FeatureBlock(
            id: existing.id,
            src: existing.src,
            alt: existing.alt,
            width: existing.width,
            caption: edited.text,
            captionMarks: edited.marks,
          )
        : ImageBlock(
            id: existing.id,
            src: existing.src,
            alt: existing.alt,
            width: existing.width,
            caption: edited.text,
            captionMarks: edited.marks,
          ),
  );
}

/// Toggles [style] across `[selectionStart, selectionEnd)` on the caption of
/// the [ImageLikeBlock] matching [blockId].
DocumentEnvelopeV1 toggleImageCaptionStyle(
  DocumentEnvelopeV1 doc,
  String blockId,
  InlineTextStyle style,
  int selectionStart,
  int selectionEnd,
) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  final existing = doc.blocks[targetIndex];
  if (existing is! ImageLikeBlock) {
    throw DocumentValidationException(
      'Block "$blockId" is not an image block.',
    );
  }
  final caption = existing.caption ?? '';
  final nextMarks = toggleStylesInRange(
    caption.length,
    existing.captionMarks,
    style,
    selectionStart,
    selectionEnd,
  );
  return updateBlock(
    doc,
    blockId,
    existing is FeatureBlock
        ? FeatureBlock(
            id: existing.id,
            src: existing.src,
            alt: existing.alt,
            width: existing.width,
            caption: existing.caption,
            captionMarks: nextMarks,
          )
        : ImageBlock(
            id: existing.id,
            src: existing.src,
            alt: existing.alt,
            width: existing.width,
            caption: existing.caption,
            captionMarks: nextMarks,
          ),
  );
}

/// Explicitly enables or disables [style] across `[selectionStart, selectionEnd)`
/// on the caption of the [ImageLikeBlock] matching [blockId].
DocumentEnvelopeV1 setImageCaptionStyle(
  DocumentEnvelopeV1 doc,
  String blockId,
  InlineTextStyle style, {
  required bool enabled,
  required int selectionStart,
  required int selectionEnd,
}) {
  final targetIndex = doc.blocks.indexWhere((item) => item.id == blockId);
  if (targetIndex == -1) {
    throw DocumentValidationException('Block "$blockId" not found.');
  }
  final existing = doc.blocks[targetIndex];
  if (existing is! ImageLikeBlock) {
    throw DocumentValidationException(
      'Block "$blockId" is not an image block.',
    );
  }
  final caption = existing.caption ?? '';
  final nextMarks = setStyleInRange(
    caption.length,
    existing.captionMarks,
    style,
    enabled: enabled,
    selectionStart: selectionStart,
    selectionEnd: selectionEnd,
  );
  return updateBlock(
    doc,
    blockId,
    existing is FeatureBlock
        ? FeatureBlock(
            id: existing.id,
            src: existing.src,
            alt: existing.alt,
            width: existing.width,
            caption: existing.caption,
            captionMarks: nextMarks,
          )
        : ImageBlock(
            id: existing.id,
            src: existing.src,
            alt: existing.alt,
            width: existing.width,
            caption: existing.caption,
            captionMarks: nextMarks,
          ),
  );
}

/// Result returned by [splitTextBlock] containing the updated document and the
/// ID of the newly inserted trailing [TextBlock].
final class SplitTextBlockResult {
  const SplitTextBlockResult({
    required this.document,
    required this.insertedBlockId,
  });

  final DocumentEnvelopeV1 document;
  final String insertedBlockId;
}

/// Splits the text-type block matching [blockId] at `[selectionStart,
/// selectionEnd]`, keeping the leading text (and marks, for [TextBlock]) in the
/// original block and moving the trailing text (and shifted marks) into a new
/// [TextBlock] inserted immediately below it.
SplitTextBlockResult splitTextBlock(
  DocumentEnvelopeV1 doc,
  String blockId,
  int selectionStart, [
  int? selectionEnd,
]) {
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

  final effectiveEnd = selectionEnd ?? selectionStart;
  final textLen = existing.text.length;
  final rawStart = selectionStart < effectiveEnd
      ? selectionStart
      : effectiveEnd;
  final rawEnd = selectionStart < effectiveEnd ? effectiveEnd : selectionStart;
  final start = rawStart.clamp(0, textLen);
  final end = rawEnd.clamp(start, textLen);

  final beforeText = existing.text.substring(0, start);
  final afterText = existing.text.substring(end);
  final existingMarks = existing is TextBlock ? existing.marks : null;
  final beforeMarks = existingMarks != null
      ? sliceTextMarks(existingMarks, 0, start)
      : const <TextMark>[];
  final afterMarks = existingMarks != null
      ? sliceTextMarks(existingMarks, end, textLen)
      : const <TextMark>[];

  final TextLikeBlock updatedBlock = switch (existing) {
    HeadingBlock() => createHeadingBlock(
      existing.id,
      existing.level,
      beforeText,
    ),
    TextBlock() => createTextBlock(existing.id, beforeText, beforeMarks),
  };

  final insertedBlockId = generateNextBlockId(doc);
  final insertedBlock = createTextBlock(insertedBlockId, afterText, afterMarks);

  final nextBlocks = <EditorBlock>[
    ...doc.blocks.sublist(0, targetIndex),
    updatedBlock,
    insertedBlock,
    ...doc.blocks.sublist(targetIndex + 1),
  ];

  return SplitTextBlockResult(
    document: DocumentEnvelopeV1(
      schemaVersion: doc.schemaVersion,
      id: doc.id,
      blocks: nextBlocks,
    ),
    insertedBlockId: insertedBlockId,
  );
}

/// Result returned by [mergeTextBlockWithPrevious] containing the updated
/// document, the surviving previous block ID, and the caret offset at the join
/// boundary.
final class MergeTextBlockResult {
  const MergeTextBlockResult({
    required this.document,
    required this.targetBlockId,
    required this.caretOffset,
  });

  final DocumentEnvelopeV1 document;
  final String targetBlockId;
  final int caretOffset;
}

/// Appends the text-type block matching [blockId] onto the end of its
/// immediately preceding text-type block, preserving the previous block's ID
/// and type (and combining inline marks when the previous block is a
/// [TextBlock]) and removing the merged block.
MergeTextBlockResult mergeTextBlockWithPrevious(
  DocumentEnvelopeV1 doc,
  String blockId,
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
  if (targetIndex == 0) {
    throw DocumentValidationException(
      'Block "$blockId" has no previous block to merge with.',
    );
  }
  final previous = doc.blocks[targetIndex - 1];
  if (previous is! TextLikeBlock) {
    throw DocumentValidationException(
      'Previous block "${previous.id}" is not a text-type block.',
    );
  }

  final caretOffset = previous.text.length;
  final TextLikeBlock mergedBlock;
  if (previous is TextBlock) {
    final merged = concatTextRuns(<TextRunInput>[
      TextRunInput(text: previous.text, marks: previous.marks),
      TextRunInput(
        text: existing.text,
        marks: existing is TextBlock ? existing.marks : const <TextMark>[],
      ),
    ]);
    mergedBlock = createTextBlock(previous.id, merged.text, merged.marks);
  } else {
    final prevHeading = previous as HeadingBlock;
    mergedBlock = createHeadingBlock(
      prevHeading.id,
      prevHeading.level,
      '${prevHeading.text}${existing.text}',
    );
  }

  final nextBlocks = <EditorBlock>[
    ...doc.blocks.sublist(0, targetIndex - 1),
    mergedBlock,
    ...doc.blocks.sublist(targetIndex + 1),
  ];

  return MergeTextBlockResult(
    document: DocumentEnvelopeV1(
      schemaVersion: doc.schemaVersion,
      id: doc.id,
      blocks: nextBlocks,
    ),
    targetBlockId: previous.id,
    caretOffset: caretOffset,
  );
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

void _assertAtMostOneFeatureBlock(List<EditorBlock> blocks) {
  var featureCount = 0;
  for (final block in blocks) {
    if (block is FeatureBlock) {
      featureCount += 1;
      if (featureCount > 1) {
        throw const DocumentValidationException(
          'Document envelope can contain at most one "feature" block.',
        );
      }
    }
  }
}
