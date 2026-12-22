import 'dart:convert';

/// Supported document envelope schema major version.
const int documentSchemaVersion = 1;

const Set<String> _envelopeAllowedKeys = <String>{
  'schemaVersion',
  'id',
  'blocks',
};

const Set<String> _blockAllowedKeys = <String>{
  'id',
  'type',
};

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

/// Minimal placeholder block envelope matching `spec/schema/document.v1.schema.json`.
final class BlockPlaceholder {
  const BlockPlaceholder({
    required this.id,
    required this.type,
  });

  factory BlockPlaceholder.fromJson(Object? input, {required int index}) {
    final context = 'blocks[$index]';
    if (input is! Map<String, Object?>) {
      throw DocumentValidationException('"$context" must be an object.');
    }
    _assertAllowedKeys(input, _blockAllowedKeys, context);

    final id = _assertNonEmptyString(input['id'], '$context.id');
    final type = _assertNonEmptyString(input['type'], '$context.type');

    return BlockPlaceholder(id: id, type: type);
  }

  final String id;
  final String type;

  Map<String, Object?> toJson() {
    _assertNonEmptyString(id, 'block.id');
    _assertNonEmptyString(type, 'block.type');
    return <String, Object?>{
      'id': id,
      'type': type,
    };
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) {
      return true;
    }
    return other is BlockPlaceholder && other.id == id && other.type == type;
  }

  @override
  int get hashCode => Object.hash(id, type);

  @override
  String toString() => 'BlockPlaceholder(id: $id, type: $type)';
}

/// Minimal versioned document envelope matching `spec/schema/document.v1.schema.json`.
final class DocumentEnvelopeV1 {
  DocumentEnvelopeV1({
    required this.id,
    required List<BlockPlaceholder> blocks,
    this.schemaVersion = documentSchemaVersion,
  }) : blocks = List<BlockPlaceholder>.unmodifiable(blocks) {
    if (schemaVersion != documentSchemaVersion) {
      throw const DocumentValidationException(
        '"schemaVersion" must be integer $documentSchemaVersion.',
      );
    }
    _assertNonEmptyString(id, 'id');
  }

  factory DocumentEnvelopeV1.empty(String id) {
    return DocumentEnvelopeV1(
      id: id,
      blocks: const <BlockPlaceholder>[],
    );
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

    final blocks = <BlockPlaceholder>[
      for (var i = 0; i < rawBlocks.length; i++)
        BlockPlaceholder.fromJson(rawBlocks[i], index: i),
    ];

    return DocumentEnvelopeV1(
      schemaVersion: schemaVersion,
      id: id,
      blocks: blocks,
    );
  }

  final int schemaVersion;
  final String id;
  final List<BlockPlaceholder> blocks;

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
  int get hashCode => Object.hash(
        schemaVersion,
        id,
        Object.hashAll(blocks),
      );

  @override
  String toString() =>
      'DocumentEnvelopeV1(schemaVersion: $schemaVersion, id: $id, blocks: $blocks)';
}

/// Creates an empty v1 document envelope.
DocumentEnvelopeV1 createEmptyDocument(String id) {
  return DocumentEnvelopeV1.empty(id);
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
