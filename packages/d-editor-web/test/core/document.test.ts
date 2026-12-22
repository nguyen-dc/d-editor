import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_SCHEMA_VERSION,
  DocumentValidationError,
  createEmptyDocument,
  deserializeDocument,
  parseDocument,
  serializeDocument,
} from '../../src/core/index.js';

describe('d-editor-web core document serialization', () => {
  it('creates an empty v1 document envelope', () => {
    const doc = createEmptyDocument('doc_123');
    expect(doc).toEqual({
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
      id: 'doc_123',
      blocks: [],
    });
  });

  it('rejects empty document id in createEmptyDocument', () => {
    expect(() => createEmptyDocument('')).toThrow(DocumentValidationError);
  });

  it('round-trips a document with canonical key ordering', () => {
    const input = JSON.stringify({
      blocks: [{ type: 'placeholder', id: 'blk_a' }],
      id: 'doc_order',
      schemaVersion: 1,
    });

    const doc = deserializeDocument(input);
    const serialized = serializeDocument(doc);

    expect(serialized).toBe(
      '{"schemaVersion":1,"id":"doc_order","blocks":[{"id":"blk_a","type":"placeholder"}]}',
    );
    expect(deserializeDocument(serialized)).toEqual(doc);
  });

  it('rejects malformed JSON strings', () => {
    expect(() => deserializeDocument('{not-valid-json')).toThrow(DocumentValidationError);
  });

  it('rejects non-integer schemaVersion values', () => {
    expect(() =>
      parseDocument({
        schemaVersion: 1.5,
        id: 'doc_float',
        blocks: [],
      }),
    ).toThrow(DocumentValidationError);
  });

  it('rejects unknown properties on placeholder blocks', () => {
    expect(() =>
      parseDocument({
        schemaVersion: 1,
        id: 'doc_extra_block_key',
        blocks: [{ id: 'blk_1', type: 'placeholder', extra: 123 }],
      }),
    ).toThrow(DocumentValidationError);
  });
});
