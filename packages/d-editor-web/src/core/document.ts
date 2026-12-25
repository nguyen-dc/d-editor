export const DOCUMENT_SCHEMA_VERSION = 1 as const;

export const HEADING_LEVELS = [1, 2, 3] as const;
export type HeadingLevel = (typeof HEADING_LEVELS)[number];

export const TEXT_BLOCK_VARIANTS = [
  'title',
  'heading1',
  'heading2',
  'heading3',
  'text',
] as const;
export type TextBlockVariant = (typeof TEXT_BLOCK_VARIANTS)[number];

export interface TitleBlock {
  readonly id: string;
  readonly type: 'title';
  readonly text: string;
}

export interface HeadingBlock {
  readonly id: string;
  readonly type: 'heading';
  readonly level: HeadingLevel;
  readonly text: string;
}

export interface TextBlock {
  readonly id: string;
  readonly type: 'text';
  readonly text: string;
}

export interface ImageBlock {
  readonly id: string;
  readonly type: 'image';
  readonly src: string;
  readonly alt: string;
  readonly caption?: string;
}

export interface UpdateImageBlockPatch {
  readonly src?: string;
  readonly alt?: string;
  readonly caption?: string;
}

export type TextLikeBlock = TitleBlock | HeadingBlock | TextBlock;
export type EditorBlock = TextLikeBlock | ImageBlock;

export interface DocumentEnvelopeV1 {
  readonly schemaVersion: typeof DOCUMENT_SCHEMA_VERSION;
  readonly id: string;
  readonly blocks: readonly EditorBlock[];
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
const TITLE_ALLOWED_KEYS = new Set(['id', 'type', 'text']);
const HEADING_ALLOWED_KEYS = new Set(['id', 'type', 'level', 'text']);
const TEXT_ALLOWED_KEYS = new Set(['id', 'type', 'text']);
const IMAGE_ALLOWED_KEYS = new Set(['id', 'type', 'src', 'alt', 'caption']);
const VALID_HEADING_LEVELS = new Set<number>(HEADING_LEVELS);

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

function assertString(value: unknown, fieldPath: string): string {
  if (typeof value !== 'string') {
    throw new DocumentValidationError(`"${fieldPath}" must be a string.`);
  }
  return value;
}

function assertHeadingLevel(value: unknown, fieldPath: string): HeadingLevel {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    !VALID_HEADING_LEVELS.has(value)
  ) {
    throw new DocumentValidationError(`"${fieldPath}" must be integer 1, 2, or 3.`);
  }
  return value as HeadingLevel;
}

function assertIndexInRange(index: number, min: number, max: number, label: string): void {
  if (!Number.isInteger(index) || index < min || index > max) {
    throw new DocumentValidationError(
      `"${label}" must be an integer between ${min} and ${max}.`,
    );
  }
}

export function isTextBlock(block: EditorBlock): block is TextLikeBlock {
  return block.type === 'title' || block.type === 'heading' || block.type === 'text';
}

export function isImageBlock(block: EditorBlock): block is ImageBlock {
  return block.type === 'image';
}

export function getTextBlockVariant(block: TextLikeBlock): TextBlockVariant {
  switch (block.type) {
    case 'title':
      return 'title';
    case 'heading':
      switch (block.level) {
        case 1:
          return 'heading1';
        case 2:
          return 'heading2';
        case 3:
          return 'heading3';
      }
    case 'text':
      return 'text';
  }
}

export function createTitleBlock(id: string, text = ''): TitleBlock {
  const validId = assertNonEmptyString(id, 'block.id');
  const validText = assertString(text, 'block.text');
  return Object.freeze({
    id: validId,
    type: 'title',
    text: validText,
  });
}

export function createHeadingBlock(
  id: string,
  level: HeadingLevel,
  text = '',
): HeadingBlock {
  const validId = assertNonEmptyString(id, 'block.id');
  const validLevel = assertHeadingLevel(level, 'block.level');
  const validText = assertString(text, 'block.text');
  return Object.freeze({
    id: validId,
    type: 'heading',
    level: validLevel,
    text: validText,
  });
}

export function createTextBlock(id: string, text = ''): TextBlock {
  const validId = assertNonEmptyString(id, 'block.id');
  const validText = assertString(text, 'block.text');
  return Object.freeze({
    id: validId,
    type: 'text',
    text: validText,
  });
}

export function createImageBlock(
  id: string,
  src = '',
  alt = '',
  caption?: string,
): ImageBlock {
  const validId = assertNonEmptyString(id, 'block.id');
  const validSrc = assertString(src, 'block.src');
  const validAlt = assertString(alt, 'block.alt');
  const validCaption =
    caption === undefined ? undefined : assertString(caption, 'block.caption');
  if (validCaption !== undefined && validCaption.length > 0) {
    return Object.freeze({
      id: validId,
      type: 'image',
      src: validSrc,
      alt: validAlt,
      caption: validCaption,
    });
  }
  return Object.freeze({
    id: validId,
    type: 'image',
    src: validSrc,
    alt: validAlt,
  });
}

export function createBlockFromVariant(
  id: string,
  variant: TextBlockVariant,
  text = '',
): TextLikeBlock {
  switch (variant) {
    case 'title':
      return createTitleBlock(id, text);
    case 'heading1':
      return createHeadingBlock(id, 1, text);
    case 'heading2':
      return createHeadingBlock(id, 2, text);
    case 'heading3':
      return createHeadingBlock(id, 3, text);
    case 'text':
      return createTextBlock(id, text);
  }
}

export function convertTextBlockVariant(
  block: EditorBlock,
  targetVariant: TextBlockVariant,
): TextLikeBlock {
  if (!isTextBlock(block)) {
    throw new DocumentValidationError(
      `Block "${(block as { id?: string }).id ?? 'unknown'}" is not a text-type block.`,
    );
  }
  return createBlockFromVariant(block.id, targetVariant, block.text);
}

function parseBlock(value: unknown, index: number): EditorBlock {
  const context = `blocks[${index}]`;
  if (!isPlainObject(value)) {
    throw new DocumentValidationError(`"${context}" must be an object.`);
  }

  const rawType = assertNonEmptyString(value['type'], `${context}.type`);
  const id = assertNonEmptyString(value['id'], `${context}.id`);

  switch (rawType) {
    case 'title': {
      assertAllowedKeys(value, TITLE_ALLOWED_KEYS, context);
      const text = assertString(value['text'], `${context}.text`);
      return Object.freeze({ id, type: 'title', text });
    }
    case 'heading': {
      assertAllowedKeys(value, HEADING_ALLOWED_KEYS, context);
      const level = assertHeadingLevel(value['level'], `${context}.level`);
      const text = assertString(value['text'], `${context}.text`);
      return Object.freeze({ id, type: 'heading', level, text });
    }
    case 'text': {
      assertAllowedKeys(value, TEXT_ALLOWED_KEYS, context);
      const text = assertString(value['text'], `${context}.text`);
      return Object.freeze({ id, type: 'text', text });
    }
    case 'image': {
      assertAllowedKeys(value, IMAGE_ALLOWED_KEYS, context);
      const src = assertString(value['src'], `${context}.src`);
      const alt = assertString(value['alt'], `${context}.alt`);
      const hasCaption = Object.prototype.hasOwnProperty.call(value, 'caption');
      const caption = hasCaption
        ? assertString(value['caption'], `${context}.caption`)
        : undefined;
      if (caption !== undefined && caption.length > 0) {
        return Object.freeze({ id, type: 'image', src, alt, caption });
      }
      return Object.freeze({ id, type: 'image', src, alt });
    }
    default:
      throw new DocumentValidationError(
        `Unsupported block type "${rawType}" in ${context}.`,
      );
  }
}

export function createEmptyDocument(id: string): DocumentEnvelopeV1 {
  const validId = assertNonEmptyString(id, 'id');
  return Object.freeze({
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    id: validId,
    blocks: Object.freeze([]),
  });
}

export function generateNextBlockId(doc: DocumentEnvelopeV1): string {
  const validated = parseDocument(doc);
  const existingIds = new Set(validated.blocks.map((block) => block.id));
  let counter = validated.blocks.length + 1;
  while (true) {
    const candidate = `blk_${String(counter).padStart(3, '0')}`;
    if (!existingIds.has(candidate)) {
      return candidate;
    }
    counter += 1;
  }
}

export function insertBlock(
  doc: DocumentEnvelopeV1,
  block: EditorBlock,
  index?: number,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const validatedBlock = parseBlock(block, validatedDoc.blocks.length);
  const targetIndex = index ?? validatedDoc.blocks.length;
  assertIndexInRange(targetIndex, 0, validatedDoc.blocks.length, 'index');

  if (validatedDoc.blocks.some((item) => item.id === validatedBlock.id)) {
    throw new DocumentValidationError(
      `Duplicate block id "${validatedBlock.id}" in document envelope.`,
    );
  }

  const nextBlocks = [
    ...validatedDoc.blocks.slice(0, targetIndex),
    validatedBlock,
    ...validatedDoc.blocks.slice(targetIndex),
  ];

  return Object.freeze({
    schemaVersion: validatedDoc.schemaVersion,
    id: validatedDoc.id,
    blocks: Object.freeze(nextBlocks),
  });
}

export function updateBlock(
  doc: DocumentEnvelopeV1,
  blockId: string,
  nextBlock: EditorBlock,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const targetIndex = validatedDoc.blocks.findIndex((item) => item.id === blockId);
  if (targetIndex === -1) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }

  const validatedNext = parseBlock(nextBlock, targetIndex);
  if (
    validatedNext.id !== blockId &&
    validatedDoc.blocks.some((item) => item.id === validatedNext.id)
  ) {
    throw new DocumentValidationError(
      `Duplicate block id "${validatedNext.id}" in document envelope.`,
    );
  }

  const nextBlocks = validatedDoc.blocks.map((item, idx) =>
    idx === targetIndex ? validatedNext : item,
  );

  return Object.freeze({
    schemaVersion: validatedDoc.schemaVersion,
    id: validatedDoc.id,
    blocks: Object.freeze(nextBlocks),
  });
}

export function updateTextBlockContent(
  doc: DocumentEnvelopeV1,
  blockId: string,
  text: string,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const existing = validatedDoc.blocks.find((item) => item.id === blockId);
  if (!existing) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  if (!isTextBlock(existing)) {
    throw new DocumentValidationError(`Block "${blockId}" is not a text-type block.`);
  }
  const validText = assertString(text, 'text');
  const nextBlock = createBlockFromVariant(
    existing.id,
    getTextBlockVariant(existing),
    validText,
  );
  return updateBlock(validatedDoc, blockId, nextBlock);
}

export function updateImageBlock(
  doc: DocumentEnvelopeV1,
  blockId: string,
  patch: UpdateImageBlockPatch,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const existing = validatedDoc.blocks.find((item) => item.id === blockId);
  if (!existing) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  if (!isImageBlock(existing)) {
    throw new DocumentValidationError(`Block "${blockId}" is not an image block.`);
  }
  const nextSrc =
    patch.src === undefined ? existing.src : assertString(patch.src, 'src');
  const nextAlt =
    patch.alt === undefined ? existing.alt : assertString(patch.alt, 'alt');
  const nextCaption =
    patch.caption === undefined
      ? existing.caption
      : assertString(patch.caption, 'caption');
  return updateBlock(
    validatedDoc,
    blockId,
    createImageBlock(existing.id, nextSrc, nextAlt, nextCaption),
  );
}

export function convertTextBlock(
  doc: DocumentEnvelopeV1,
  blockId: string,
  targetVariant: TextBlockVariant,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const existing = validatedDoc.blocks.find((item) => item.id === blockId);
  if (!existing) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  const converted = convertTextBlockVariant(existing, targetVariant);
  return updateBlock(validatedDoc, blockId, converted);
}

export function removeBlock(
  doc: DocumentEnvelopeV1,
  blockId: string,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const targetIndex = validatedDoc.blocks.findIndex((item) => item.id === blockId);
  if (targetIndex === -1) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }

  const nextBlocks = validatedDoc.blocks.filter((item) => item.id !== blockId);
  return Object.freeze({
    schemaVersion: validatedDoc.schemaVersion,
    id: validatedDoc.id,
    blocks: Object.freeze(nextBlocks),
  });
}

export function moveBlock(
  doc: DocumentEnvelopeV1,
  fromIndex: number,
  toIndex: number,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  if (validatedDoc.blocks.length === 0) {
    throw new DocumentValidationError('Cannot move blocks in an empty document envelope.');
  }
  const maxIndex = validatedDoc.blocks.length - 1;
  assertIndexInRange(fromIndex, 0, maxIndex, 'fromIndex');
  assertIndexInRange(toIndex, 0, maxIndex, 'toIndex');

  if (fromIndex === toIndex) {
    return validatedDoc;
  }

  const nextBlocks = [...validatedDoc.blocks];
  const [moved] = nextBlocks.splice(fromIndex, 1);
  if (!moved) {
    throw new DocumentValidationError(`No block found at index ${fromIndex}.`);
  }
  nextBlocks.splice(toIndex, 0, moved);

  return Object.freeze({
    schemaVersion: validatedDoc.schemaVersion,
    id: validatedDoc.id,
    blocks: Object.freeze(nextBlocks),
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

  const blocks = Object.freeze(rawBlocks.map((item, index) => parseBlock(item, index)));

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

function toCanonicalBlockObject(block: EditorBlock): EditorBlock {
  switch (block.type) {
    case 'title':
      return {
        id: block.id,
        type: 'title',
        text: block.text,
      };
    case 'heading':
      return {
        id: block.id,
        type: 'heading',
        level: block.level,
        text: block.text,
      };
    case 'text':
      return {
        id: block.id,
        type: 'text',
        text: block.text,
      };
    case 'image':
      return block.caption !== undefined && block.caption.length > 0
        ? {
            id: block.id,
            type: 'image',
            src: block.src,
            alt: block.alt,
            caption: block.caption,
          }
        : {
            id: block.id,
            type: 'image',
            src: block.src,
            alt: block.alt,
          };
  }
}

export function toDocumentJsonObject(doc: DocumentEnvelopeV1): DocumentEnvelopeV1 {
  const validated = parseDocument(doc);
  return {
    schemaVersion: validated.schemaVersion,
    id: validated.id,
    blocks: validated.blocks.map(toCanonicalBlockObject),
  };
}

export function serializeDocument(
  doc: DocumentEnvelopeV1,
  options?: SerializeDocumentOptions,
): string {
  const canonical = toDocumentJsonObject(doc);
  return options?.pretty ? JSON.stringify(canonical, null, 2) : JSON.stringify(canonical);
}
