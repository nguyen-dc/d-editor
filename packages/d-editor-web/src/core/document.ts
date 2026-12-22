export const DOCUMENT_SCHEMA_VERSION = 1 as const;

export interface BlockPlaceholder {
  readonly id: string;
  readonly type: string;
}

export interface DocumentEnvelopeV1 {
  readonly schemaVersion: typeof DOCUMENT_SCHEMA_VERSION;
  readonly id: string;
  readonly blocks: readonly BlockPlaceholder[];
}

export interface SerializeDocumentOptions {
  readonly pretty?: boolean;
}

export class DocumentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocumentValidationError';
  }
}

const ENVELOPE_ALLOWED_KEYS = new Set(['schemaVersion', 'id', 'blocks']);
const BLOCK_ALLOWED_KEYS = new Set(['id', 'type']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertAllowedKeys(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  context: string,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      throw new DocumentValidationError(`Unexpected property "${key}" in ${context}.`);
    }
  }
}

function assertNonEmptyString(value: unknown, fieldPath: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new DocumentValidationError(`"${fieldPath}" must be a non-empty string.`);
  }
  return value;
}

function parseBlockPlaceholder(value: unknown, index: number): BlockPlaceholder {
  const context = `blocks[${index}]`;
  if (!isPlainObject(value)) {
    throw new DocumentValidationError(`"${context}" must be an object.`);
  }
  assertAllowedKeys(value, BLOCK_ALLOWED_KEYS, context);

  const id = assertNonEmptyString(value['id'], `${context}.id`);
  const type = assertNonEmptyString(value['type'], `${context}.type`);

  return Object.freeze({ id, type });
}

export function createEmptyDocument(id: string): DocumentEnvelopeV1 {
  const validId = assertNonEmptyString(id, 'id');
  return Object.freeze({
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    id: validId,
    blocks: Object.freeze([]),
  });
}

export function parseDocument(input: unknown): DocumentEnvelopeV1 {
  if (!isPlainObject(input)) {
    throw new DocumentValidationError('Document envelope must be a JSON object.');
  }
  assertAllowedKeys(input, ENVELOPE_ALLOWED_KEYS, 'document envelope');

  const schemaVersion = input['schemaVersion'];
  if (
    typeof schemaVersion !== 'number' ||
    !Number.isInteger(schemaVersion) ||
    schemaVersion !== DOCUMENT_SCHEMA_VERSION
  ) {
    throw new DocumentValidationError(
      `"schemaVersion" must be integer ${DOCUMENT_SCHEMA_VERSION}.`,
    );
  }

  const id = assertNonEmptyString(input['id'], 'id');

  const rawBlocks = input['blocks'];
  if (!Array.isArray(rawBlocks)) {
    throw new DocumentValidationError('"blocks" must be an array.');
  }

  const blocks = Object.freeze(
    rawBlocks.map((item, index) => parseBlockPlaceholder(item, index)),
  );

  return Object.freeze({
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    id,
    blocks,
  });
}

export function deserializeDocument(json: string): DocumentEnvelopeV1 {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new DocumentValidationError(`Invalid JSON: ${detail}`);
  }
  return parseDocument(parsed);
}

export function toDocumentJsonObject(doc: DocumentEnvelopeV1): DocumentEnvelopeV1 {
  const validated = parseDocument(doc);
  return {
    schemaVersion: validated.schemaVersion,
    id: validated.id,
    blocks: validated.blocks.map((block) => ({
      id: block.id,
      type: block.type,
    })),
  };
}

export function serializeDocument(
  doc: DocumentEnvelopeV1,
  options?: SerializeDocumentOptions,
): string {
  const canonical = toDocumentJsonObject(doc);
  return options?.pretty ? JSON.stringify(canonical, null, 2) : JSON.stringify(canonical);
}
