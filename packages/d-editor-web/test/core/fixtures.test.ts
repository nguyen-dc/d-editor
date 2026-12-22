import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import {
  DocumentValidationError,
  deserializeDocument,
  serializeDocument,
} from '../../src/core/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../../../..');
const schemaPath = path.join(repoRoot, 'spec/schema/document.v1.schema.json');
const validFixturesDir = path.join(repoRoot, 'spec/fixtures/valid');
const invalidFixturesDir = path.join(repoRoot, 'spec/fixtures/invalid');

const schema = JSON.parse(readFileSync(schemaPath, 'utf8')) as Record<string, unknown>;
const ajv = new Ajv2020({ strict: true, allErrors: true });
const validateSchema = ajv.compile(schema);

function listJsonFiles(dirPath: string): string[] {
  return readdirSync(dirPath)
    .filter((entry) => entry.endsWith('.json'))
    .sort()
    .map((entry) => path.join(dirPath, entry));
}

describe('spec/schema/document.v1.schema.json fixture parity', () => {
  const validFiles = listJsonFiles(validFixturesDir);
  const invalidFiles = listJsonFiles(invalidFixturesDir);

  it('discovers valid and invalid fixtures', () => {
    expect(validFiles.length).toBeGreaterThan(0);
    expect(invalidFiles.length).toBeGreaterThan(0);
  });

  for (const filePath of validFiles) {
    const fixtureName = path.basename(filePath);
    it(`accepts and round-trips valid fixture: ${fixtureName}`, () => {
      const rawJson = readFileSync(filePath, 'utf8');
      const parsedRaw: unknown = JSON.parse(rawJson);

      expect(validateSchema(parsedRaw)).toBe(true);

      const doc = deserializeDocument(rawJson);
      const serialized = serializeDocument(doc);
      const reparsed: unknown = JSON.parse(serialized);

      expect(validateSchema(reparsed)).toBe(true);
      expect(reparsed).toEqual(parsedRaw);
      expect(deserializeDocument(serialized)).toEqual(doc);
    });
  }

  for (const filePath of invalidFiles) {
    const fixtureName = path.basename(filePath);
    it(`rejects invalid fixture: ${fixtureName}`, () => {
      const rawJson = readFileSync(filePath, 'utf8');
      const parsedRaw: unknown = JSON.parse(rawJson);

      expect(validateSchema(parsedRaw)).toBe(false);
      expect(() => deserializeDocument(rawJson)).toThrow(DocumentValidationError);
    });
  }
});
