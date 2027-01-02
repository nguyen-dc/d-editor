import {
  applyTextEditWithMarks,
  concatTextRuns,
  setStyleInRange,
  sliceTextMarks,
  toggleStylesInRange,
  validateAndNormalizeTextMarks,
  type ApplyTextEditOptions,
  type InlineTextStyle,
  type TextMark,
} from './marks.js';

export const DOCUMENT_SCHEMA_VERSION = 1 as const;

export const HEADING_LEVELS = [1, 2, 3] as const;
export type HeadingLevel = (typeof HEADING_LEVELS)[number];

export const TEXT_BLOCK_VARIANTS = [
  'heading1',
  'heading2',
  'heading3',
  'text',
] as const;
export type TextBlockVariant = (typeof TEXT_BLOCK_VARIANTS)[number];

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
  readonly marks?: readonly TextMark[];
}

export const IMAGE_WIDTHS = ['default', 'full'] as const;
export type ImageBlockWidth = (typeof IMAGE_WIDTHS)[number];

export interface ImageBlock {
  readonly id: string;
  readonly type: 'image';
  readonly src: string;
  readonly alt: string;
  readonly width?: ImageBlockWidth;
  readonly caption?: string;
  readonly captionMarks?: readonly TextMark[];
}

export interface FeatureBlock {
  readonly id: string;
  readonly type: 'feature';
  readonly src: string;
  readonly alt: string;
  readonly width?: ImageBlockWidth;
  readonly caption?: string;
  readonly captionMarks?: readonly TextMark[];
}

export interface UpdateImageBlockPatch {
  readonly src?: string;
  readonly alt?: string;
  readonly width?: ImageBlockWidth;
  readonly caption?: string;
  readonly captionMarks?: readonly TextMark[] | undefined;
}

export type TextLikeBlock = HeadingBlock | TextBlock;
export type ImageLikeBlock = ImageBlock | FeatureBlock;
export type EditorBlock = TextLikeBlock | ImageLikeBlock;

export interface DocumentEnvelopeV1 {
  readonly schemaVersion: typeof DOCUMENT_SCHEMA_VERSION;
  readonly id: string;
  readonly blocks: readonly EditorBlock[];
}

export interface SerializeDocumentOptions {
  readonly pretty?: boolean;
}

export interface InsertBlocksResult {
  readonly document: DocumentEnvelopeV1;
  readonly insertedBlockIds: readonly string[];
}

export interface DuplicateBlockResult {
  readonly document: DocumentEnvelopeV1;
  readonly duplicatedBlockId: string;
}

export type PasteTarget =
  | {
      readonly kind: 'empty';
      readonly index?: number;
    }
  | {
      readonly kind: 'block';
      readonly blockId: string;
    }
  | {
      readonly kind: 'text';
      readonly blockId: string;
      readonly selectionStart: number;
      readonly selectionEnd: number;
    };

export interface PasteBlocksOptions {
  readonly preserveSingleBlockType?: boolean;
}

export interface PasteBlocksResult {
  readonly document: DocumentEnvelopeV1;
  readonly focusBlockId: string | null;
  readonly caretOffset: number | null;
  readonly insertedBlockIds: readonly string[];
  readonly pastedBlockIds: readonly (string | null)[];
}

export class DocumentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocumentValidationError';
  }
}

const ENVELOPE_ALLOWED_KEYS = new Set(['schemaVersion', 'id', 'blocks']);
const HEADING_ALLOWED_KEYS = new Set(['id', 'type', 'level', 'text']);
const TEXT_ALLOWED_KEYS = new Set(['id', 'type', 'text', 'marks']);
const IMAGE_ALLOWED_KEYS = new Set([
  'id',
  'type',
  'src',
  'alt',
  'width',
  'caption',
  'captionMarks',
]);
const VALID_HEADING_LEVELS = new Set<number>(HEADING_LEVELS);
const VALID_IMAGE_WIDTHS = new Set<string>(IMAGE_WIDTHS);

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

function assertImageWidth(value: unknown, fieldPath: string): ImageBlockWidth {
  if (typeof value !== 'string' || !VALID_IMAGE_WIDTHS.has(value)) {
    throw new DocumentValidationError(
      `"${fieldPath}" must be "default" or "full".`,
    );
  }
  return value as ImageBlockWidth;
}

function assertIndexInRange(index: number, min: number, max: number, label: string): void {
  if (!Number.isInteger(index) || index < min || index > max) {
    throw new DocumentValidationError(
      `"${label}" must be an integer between ${min} and ${max}.`,
    );
  }
}

export function isTextBlock(block: EditorBlock): block is TextLikeBlock {
  return block.type === 'heading' || block.type === 'text';
}

export function isImageBlock(block: EditorBlock): block is ImageBlock {
  return block.type === 'image';
}

export function isFeatureBlock(block: EditorBlock): block is FeatureBlock {
  return block.type === 'feature';
}

export function isImageLikeBlock(block: EditorBlock): block is ImageLikeBlock {
  return block.type === 'image' || block.type === 'feature';
}

export function getEffectiveImageWidth(block: ImageLikeBlock): ImageBlockWidth {
  if (block.width !== undefined) {
    return block.width;
  }
  return block.type === 'feature' ? 'full' : 'default';
}

export function findFeatureBlock(
  doc: DocumentEnvelopeV1,
): FeatureBlock | undefined {
  for (const block of doc.blocks) {
    if (isFeatureBlock(block)) {
      return block;
    }
  }
  return undefined;
}

export function hasFeatureBlock(doc: DocumentEnvelopeV1): boolean {
  return findFeatureBlock(doc) !== undefined;
}

export function getTextBlockVariant(block: TextLikeBlock): TextBlockVariant {
  switch (block.type) {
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

export function createTextBlock(
  id: string,
  text = '',
  marks?: readonly TextMark[],
): TextBlock {
  const validId = assertNonEmptyString(id, 'block.id');
  const validText = assertString(text, 'block.text');
  const validMarks =
    marks === undefined
      ? undefined
      : validateAndNormalizeTextMarks(marks, validText.length, 'block.marks');
  if (validMarks !== undefined && validMarks.length > 0) {
    return Object.freeze({
      id: validId,
      type: 'text',
      text: validText,
      marks: validMarks,
    });
  }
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
  captionMarks?: readonly TextMark[],
  width?: ImageBlockWidth,
): ImageBlock {
  const validId = assertNonEmptyString(id, 'block.id');
  const validSrc = assertString(src, 'block.src');
  const validAlt = assertString(alt, 'block.alt');
  const validWidth =
    width === undefined ? undefined : assertImageWidth(width, 'block.width');
  const validCaption =
    caption === undefined ? undefined : assertString(caption, 'block.caption');
  const effectiveCaption = validCaption ?? '';
  const validCaptionMarks =
    captionMarks === undefined
      ? undefined
      : validateAndNormalizeTextMarks(
          captionMarks,
          effectiveCaption.length,
          'block.captionMarks',
        );
  const block: ImageBlock = {
    id: validId,
    type: 'image',
    src: validSrc,
    alt: validAlt,
    ...(validWidth === 'full' ? { width: 'full' as const } : {}),
    ...(effectiveCaption.length > 0 ? { caption: effectiveCaption } : {}),
    ...(effectiveCaption.length > 0 &&
    validCaptionMarks !== undefined &&
    validCaptionMarks.length > 0
      ? { captionMarks: validCaptionMarks }
      : {}),
  };
  return Object.freeze(block);
}

export function createFeatureBlock(
  id: string,
  src = '',
  alt = '',
  caption?: string,
  captionMarks?: readonly TextMark[],
  width?: ImageBlockWidth,
): FeatureBlock {
  const validId = assertNonEmptyString(id, 'block.id');
  const validSrc = assertString(src, 'block.src');
  const validAlt = assertString(alt, 'block.alt');
  const validWidth =
    width === undefined ? undefined : assertImageWidth(width, 'block.width');
  const validCaption =
    caption === undefined ? undefined : assertString(caption, 'block.caption');
  const effectiveCaption = validCaption ?? '';
  const validCaptionMarks =
    captionMarks === undefined
      ? undefined
      : validateAndNormalizeTextMarks(
          captionMarks,
          effectiveCaption.length,
          'block.captionMarks',
        );
  const block: FeatureBlock = {
    id: validId,
    type: 'feature',
    src: validSrc,
    alt: validAlt,
    ...(validWidth === 'default' ? { width: 'default' as const } : {}),
    ...(effectiveCaption.length > 0 ? { caption: effectiveCaption } : {}),
    ...(effectiveCaption.length > 0 &&
    validCaptionMarks !== undefined &&
    validCaptionMarks.length > 0
      ? { captionMarks: validCaptionMarks }
      : {}),
  };
  return Object.freeze(block);
}

export function createBlockFromVariant(
  id: string,
  variant: TextBlockVariant,
  text = '',
): TextLikeBlock {
  switch (variant) {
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
  if (targetVariant === 'text' && block.type === 'text') {
    return createTextBlock(block.id, block.text, block.marks);
  }
  return createBlockFromVariant(block.id, targetVariant, block.text);
}

export function parseBlock(value: unknown, index: number): EditorBlock {
  const context = `blocks[${index}]`;
  if (!isPlainObject(value)) {
    throw new DocumentValidationError(`"${context}" must be an object.`);
  }

  const rawType = assertNonEmptyString(value['type'], `${context}.type`);
  const id = assertNonEmptyString(value['id'], `${context}.id`);

  switch (rawType) {
    case 'heading': {
      assertAllowedKeys(value, HEADING_ALLOWED_KEYS, context);
      const level = assertHeadingLevel(value['level'], `${context}.level`);
      const text = assertString(value['text'], `${context}.text`);
      return Object.freeze({ id, type: 'heading', level, text });
    }
    case 'text': {
      assertAllowedKeys(value, TEXT_ALLOWED_KEYS, context);
      const text = assertString(value['text'], `${context}.text`);
      const hasMarks = Object.prototype.hasOwnProperty.call(value, 'marks');
      const marks = hasMarks
        ? validateAndNormalizeTextMarks(
            value['marks'],
            text.length,
            `${context}.marks`,
          )
        : undefined;
      if (marks !== undefined && marks.length > 0) {
        return Object.freeze({ id, type: 'text', text, marks });
      }
      return Object.freeze({ id, type: 'text', text });
    }
    case 'image':
    case 'feature': {
      assertAllowedKeys(value, IMAGE_ALLOWED_KEYS, context);
      const src = assertString(value['src'], `${context}.src`);
      const alt = assertString(value['alt'], `${context}.alt`);
      const hasWidth = Object.prototype.hasOwnProperty.call(value, 'width');
      const width = hasWidth
        ? assertImageWidth(value['width'], `${context}.width`)
        : undefined;
      const hasCaption = Object.prototype.hasOwnProperty.call(value, 'caption');
      const caption = hasCaption
        ? assertString(value['caption'], `${context}.caption`)
        : undefined;
      const effectiveCaption = caption ?? '';
      const hasCaptionMarks = Object.prototype.hasOwnProperty.call(
        value,
        'captionMarks',
      );
      const captionMarks = hasCaptionMarks
        ? validateAndNormalizeTextMarks(
            value['captionMarks'],
            effectiveCaption.length,
            `${context}.captionMarks`,
          )
        : undefined;
      if (rawType === 'feature') {
        return Object.freeze({
          id,
          type: 'feature',
          src,
          alt,
          ...(width === 'default' ? { width: 'default' as const } : {}),
          ...(effectiveCaption.length > 0 ? { caption: effectiveCaption } : {}),
          ...(effectiveCaption.length > 0 &&
          captionMarks !== undefined &&
          captionMarks.length > 0
            ? { captionMarks }
            : {}),
        });
      }
      return Object.freeze({
        id,
        type: 'image',
        src,
        alt,
        ...(width === 'full' ? { width: 'full' as const } : {}),
        ...(effectiveCaption.length > 0 ? { caption: effectiveCaption } : {}),
        ...(effectiveCaption.length > 0 &&
        captionMarks !== undefined &&
        captionMarks.length > 0
          ? { captionMarks }
          : {}),
      });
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

export function cloneBlockWithId(block: EditorBlock, nextId: string): EditorBlock {
  const validId = assertNonEmptyString(nextId, 'block.id');
  switch (block.type) {
    case 'heading':
      return createHeadingBlock(validId, block.level, block.text);
    case 'text':
      return createTextBlock(validId, block.text, block.marks);
    case 'image':
      return createImageBlock(
        validId,
        block.src,
        block.alt,
        block.caption,
        block.captionMarks,
        block.width,
      );
    case 'feature':
      return createFeatureBlock(
        validId,
        block.src,
        block.alt,
        block.caption,
        block.captionMarks,
        block.width,
      );
  }
}

function assertAtMostOneFeatureBlock(blocks: readonly EditorBlock[]): void {
  let featureCount = 0;
  for (const block of blocks) {
    if (isFeatureBlock(block)) {
      featureCount += 1;
      if (featureCount > 1) {
        throw new DocumentValidationError(
          'Document envelope can contain at most one "feature" block.',
        );
      }
    }
  }
}

function allocateNextBlockId(existingIds: Set<string>): string {
  let counter = existingIds.size + 1;
  while (true) {
    const candidate = `blk_${String(counter).padStart(3, '0')}`;
    if (!existingIds.has(candidate)) {
      existingIds.add(candidate);
      return candidate;
    }
    counter += 1;
  }
}

export function insertBlocks(
  doc: DocumentEnvelopeV1,
  blocks: readonly EditorBlock[],
  index?: number,
): InsertBlocksResult {
  const validatedDoc = parseDocument(doc);
  const targetIndex = index ?? validatedDoc.blocks.length;
  assertIndexInRange(targetIndex, 0, validatedDoc.blocks.length, 'index');

  if (blocks.length === 0) {
    return Object.freeze({
      document: validatedDoc,
      insertedBlockIds: Object.freeze([]),
    });
  }

  const existingIds = new Set(validatedDoc.blocks.map((item) => item.id));
  const assignedBlocks: EditorBlock[] = [];
  const insertedBlockIds: string[] = [];

  for (let i = 0; i < blocks.length; i += 1) {
    const validatedBlock = parseBlock(blocks[i], i);
    const freshId = allocateNextBlockId(existingIds);
    assignedBlocks.push(cloneBlockWithId(validatedBlock, freshId));
    insertedBlockIds.push(freshId);
  }

  const nextBlocks = [
    ...validatedDoc.blocks.slice(0, targetIndex),
    ...assignedBlocks,
    ...validatedDoc.blocks.slice(targetIndex),
  ];
  assertAtMostOneFeatureBlock(nextBlocks);

  const nextDoc = Object.freeze({
    schemaVersion: validatedDoc.schemaVersion,
    id: validatedDoc.id,
    blocks: Object.freeze(nextBlocks),
  });

  return Object.freeze({
    document: nextDoc,
    insertedBlockIds: Object.freeze(insertedBlockIds),
  });
}

export function duplicateBlock(
  doc: DocumentEnvelopeV1,
  blockId: string,
): DuplicateBlockResult {
  const validatedDoc = parseDocument(doc);
  const targetIndex = validatedDoc.blocks.findIndex((item) => item.id === blockId);
  if (targetIndex === -1) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  const source = validatedDoc.blocks[targetIndex]!;
  if (isFeatureBlock(source)) {
    throw new DocumentValidationError(
      `Feature block "${blockId}" cannot be duplicated.`,
    );
  }
  const inserted = insertBlocks(validatedDoc, [source], targetIndex + 1);
  return Object.freeze({
    document: inserted.document,
    duplicatedBlockId: inserted.insertedBlockIds[0]!,
  });
}

export function pasteBlocksAtSelection(
  doc: DocumentEnvelopeV1,
  target: PasteTarget,
  pastedBlocks: readonly EditorBlock[],
  options?: PasteBlocksOptions,
): PasteBlocksResult {
  const validatedDoc = parseDocument(doc);
  let docHasFeature = hasFeatureBlock(validatedDoc);
  const validatedPasted = pastedBlocks.map((item, idx) => {
    const parsed = parseBlock(item, idx);
    if (!isFeatureBlock(parsed)) {
      return parsed;
    }
    if (docHasFeature) {
      return createImageBlock(
        parsed.id,
        parsed.src,
        parsed.alt,
        parsed.caption,
        parsed.captionMarks,
        getEffectiveImageWidth(parsed),
      );
    }
    docHasFeature = true;
    return parsed;
  });
  const preserveSingleBlockType = options?.preserveSingleBlockType ?? false;

  if (validatedPasted.length === 0) {
    return Object.freeze({
      document: validatedDoc,
      focusBlockId: target.kind === 'empty' ? null : target.blockId,
      caretOffset: target.kind === 'text' ? target.selectionStart : null,
      insertedBlockIds: Object.freeze([]),
      pastedBlockIds: Object.freeze([]),
    });
  }

  if (target.kind === 'empty') {
    const targetIndex =
      target.index ?? (validatedDoc.blocks.length === 0 ? 0 : validatedDoc.blocks.length);
    const inserted = insertBlocks(validatedDoc, validatedPasted, targetIndex);
    const focusBlockId =
      inserted.insertedBlockIds[inserted.insertedBlockIds.length - 1] ?? null;
    const focusBlock = focusBlockId
      ? inserted.document.blocks.find((item) => item.id === focusBlockId)
      : undefined;
    return Object.freeze({
      document: inserted.document,
      focusBlockId,
      caretOffset:
        focusBlock && isTextBlock(focusBlock) ? focusBlock.text.length : null,
      insertedBlockIds: inserted.insertedBlockIds,
      pastedBlockIds: inserted.insertedBlockIds,
    });
  }

  if (target.kind === 'block') {
    const targetIndex = validatedDoc.blocks.findIndex((item) => item.id === target.blockId);
    if (targetIndex === -1) {
      throw new DocumentValidationError(`Block "${target.blockId}" not found.`);
    }
    const inserted = insertBlocks(validatedDoc, validatedPasted, targetIndex + 1);
    const focusBlockId =
      inserted.insertedBlockIds[inserted.insertedBlockIds.length - 1] ?? null;
    const focusBlock = focusBlockId
      ? inserted.document.blocks.find((item) => item.id === focusBlockId)
      : undefined;
    return Object.freeze({
      document: inserted.document,
      focusBlockId,
      caretOffset:
        focusBlock && isTextBlock(focusBlock) ? focusBlock.text.length : null,
      insertedBlockIds: inserted.insertedBlockIds,
      pastedBlockIds: inserted.insertedBlockIds,
    });
  }

  const targetIndex = validatedDoc.blocks.findIndex((item) => item.id === target.blockId);
  if (targetIndex === -1) {
    throw new DocumentValidationError(`Block "${target.blockId}" not found.`);
  }
  const existing = validatedDoc.blocks[targetIndex]!;
  if (!isTextBlock(existing)) {
    throw new DocumentValidationError(`Block "${target.blockId}" is not a text-type block.`);
  }

  const textLen = existing.text.length;
  const start = Math.max(0, Math.min(target.selectionStart, textLen));
  const end = Math.max(start, Math.min(target.selectionEnd, textLen));
  const before = existing.text.slice(0, start);
  const after = existing.text.slice(end);
  const existingMarks = existing.type === 'text' ? existing.marks : undefined;
  const beforeMarks =
    existingMarks !== undefined ? sliceTextMarks(existingMarks, 0, start) : undefined;
  const afterMarks =
    existingMarks !== undefined
      ? sliceTextMarks(existingMarks, end, textLen)
      : undefined;
  const firstPasted = validatedPasted[0]!;

  // Single plain-text block pasted inline (not a preserved structural block)
  if (
    validatedPasted.length === 1 &&
    firstPasted.type === 'text' &&
    !preserveSingleBlockType
  ) {
    if (existing.type === 'heading' && firstPasted.text.includes('\n')) {
      const newlineIndex = firstPasted.text.indexOf('\n');
      const firstLine = firstPasted.text.slice(0, newlineIndex);
      const rest = firstPasted.text.slice(newlineIndex + 1);
      const restMarks = sliceTextMarks(
        firstPasted.marks,
        newlineIndex + 1,
        firstPasted.text.length,
      );
      const updatedDoc = updateBlock(
        validatedDoc,
        existing.id,
        createHeadingBlock(existing.id, existing.level, `${before}${firstLine}`),
      );
      const inserted = insertBlocks(
        updatedDoc,
        [createTextBlock('paste_trailing', `${rest}${after}`, restMarks)],
        targetIndex + 1,
      );
      return Object.freeze({
        document: inserted.document,
        focusBlockId: inserted.insertedBlockIds[0]!,
        caretOffset: rest.length,
        insertedBlockIds: inserted.insertedBlockIds,
        pastedBlockIds: Object.freeze([existing.id]),
      });
    }

    if (existing.type === 'text') {
      const merged = concatTextRuns([
        { text: before, marks: beforeMarks },
        { text: firstPasted.text, marks: firstPasted.marks },
        { text: after, marks: afterMarks },
      ]);
      const updatedDoc = updateTextBlock(
        validatedDoc,
        existing.id,
        merged.text,
        merged.marks,
      );
      return Object.freeze({
        document: updatedDoc,
        focusBlockId: existing.id,
        caretOffset: before.length + firstPasted.text.length,
        insertedBlockIds: Object.freeze([]),
        pastedBlockIds: Object.freeze([existing.id]),
      });
    }

    const mergedText = `${before}${firstPasted.text}${after}`;
    const updatedDoc = updateBlock(
      validatedDoc,
      existing.id,
      createHeadingBlock(existing.id, existing.level, mergedText),
    );
    return Object.freeze({
      document: updatedDoc,
      focusBlockId: existing.id,
      caretOffset: before.length + firstPasted.text.length,
      insertedBlockIds: Object.freeze([]),
      pastedBlockIds: Object.freeze([existing.id]),
    });
  }

  // Replacing an empty (or fully selected) text block in place
  if (before.length === 0 && after.length === 0) {
    const withoutTarget = removeBlock(validatedDoc, existing.id);
    const inserted = insertBlocks(withoutTarget, validatedPasted, targetIndex);
    const focusBlockId =
      inserted.insertedBlockIds[inserted.insertedBlockIds.length - 1] ?? null;
    const focusBlock = focusBlockId
      ? inserted.document.blocks.find((item) => item.id === focusBlockId)
      : undefined;
    return Object.freeze({
      document: inserted.document,
      focusBlockId,
      caretOffset:
        focusBlock && isTextBlock(focusBlock) ? focusBlock.text.length : null,
      insertedBlockIds: inserted.insertedBlockIds,
      pastedBlockIds: inserted.insertedBlockIds,
    });
  }

  // Caret at start (before is empty, after is non-empty)
  if (before.length === 0) {
    const lastPasted = validatedPasted[validatedPasted.length - 1]!;
    if (
      !preserveSingleBlockType &&
      existing.type === 'text' &&
      lastPasted.type === 'text'
    ) {
      const mergedRun = concatTextRuns([
        { text: lastPasted.text, marks: lastPasted.marks },
        { text: after, marks: afterMarks },
      ]);
      const mergedLast = createTextBlock(
        lastPasted.id,
        mergedRun.text,
        mergedRun.marks,
      );
      const combined = [...validatedPasted.slice(0, -1), mergedLast];
      const withoutTarget = removeBlock(validatedDoc, existing.id);
      const inserted = insertBlocks(withoutTarget, combined, targetIndex);
      const focusBlockId =
        inserted.insertedBlockIds[inserted.insertedBlockIds.length - 1] ?? null;
      return Object.freeze({
        document: inserted.document,
        focusBlockId,
        caretOffset: lastPasted.text.length,
        insertedBlockIds: inserted.insertedBlockIds,
        pastedBlockIds: inserted.insertedBlockIds,
      });
    }

    const updatedDoc =
      existing.type === 'text'
        ? updateTextBlock(validatedDoc, existing.id, after, afterMarks)
        : updateBlock(
            validatedDoc,
            existing.id,
            createHeadingBlock(existing.id, existing.level, after),
          );
    const inserted = insertBlocks(updatedDoc, validatedPasted, targetIndex);
    const focusBlockId =
      inserted.insertedBlockIds[inserted.insertedBlockIds.length - 1] ?? null;
    const focusBlock = focusBlockId
      ? inserted.document.blocks.find((item) => item.id === focusBlockId)
      : undefined;
    return Object.freeze({
      document: inserted.document,
      focusBlockId,
      caretOffset:
        focusBlock && isTextBlock(focusBlock) ? focusBlock.text.length : null,
      insertedBlockIds: inserted.insertedBlockIds,
      pastedBlockIds: inserted.insertedBlockIds,
    });
  }

  // Caret at end (before is non-empty, after is empty)
  if (after.length === 0) {
    if (
      !preserveSingleBlockType &&
      existing.type === 'text' &&
      firstPasted.type === 'text'
    ) {
      const mergedRun = concatTextRuns([
        { text: before, marks: beforeMarks },
        { text: firstPasted.text, marks: firstPasted.marks },
      ]);
      const updatedDoc = updateTextBlock(
        validatedDoc,
        existing.id,
        mergedRun.text,
        mergedRun.marks,
      );
      const remaining = validatedPasted.slice(1);
      const inserted = insertBlocks(updatedDoc, remaining, targetIndex + 1);
      const focusBlockId =
        inserted.insertedBlockIds[inserted.insertedBlockIds.length - 1] ??
        existing.id;
      const focusBlock = inserted.document.blocks.find(
        (item) => item.id === focusBlockId,
      );
      return Object.freeze({
        document: inserted.document,
        focusBlockId,
        caretOffset:
          focusBlock && isTextBlock(focusBlock) ? focusBlock.text.length : null,
        insertedBlockIds: inserted.insertedBlockIds,
        pastedBlockIds: Object.freeze([existing.id, ...inserted.insertedBlockIds]),
      });
    }

    const updatedDoc =
      existing.type === 'text'
        ? updateTextBlock(validatedDoc, existing.id, before, beforeMarks)
        : updateBlock(
            validatedDoc,
            existing.id,
            createHeadingBlock(existing.id, existing.level, before),
          );
    const inserted = insertBlocks(updatedDoc, validatedPasted, targetIndex + 1);
    const focusBlockId =
      inserted.insertedBlockIds[inserted.insertedBlockIds.length - 1] ?? null;
    const focusBlock = focusBlockId
      ? inserted.document.blocks.find((item) => item.id === focusBlockId)
      : undefined;
    return Object.freeze({
      document: inserted.document,
      focusBlockId,
      caretOffset:
        focusBlock && isTextBlock(focusBlock) ? focusBlock.text.length : null,
      insertedBlockIds: inserted.insertedBlockIds,
      pastedBlockIds: inserted.insertedBlockIds,
    });
  }

  // Caret strictly in middle (both before and after are non-empty)
  if (
    !preserveSingleBlockType &&
    existing.type === 'text' &&
    firstPasted.type === 'text'
  ) {
    const mergedFirst = concatTextRuns([
      { text: before, marks: beforeMarks },
      { text: firstPasted.text, marks: firstPasted.marks },
    ]);
    const updatedDoc = updateTextBlock(
      validatedDoc,
      existing.id,
      mergedFirst.text,
      mergedFirst.marks,
    );
    const remaining = validatedPasted.slice(1);
    const lastRemaining = remaining[remaining.length - 1];
    if (lastRemaining && lastRemaining.type === 'text') {
      const mergedLastRun = concatTextRuns([
        { text: lastRemaining.text, marks: lastRemaining.marks },
        { text: after, marks: afterMarks },
      ]);
      const mergedLast = createTextBlock(
        lastRemaining.id,
        mergedLastRun.text,
        mergedLastRun.marks,
      );
      const toInsert = [...remaining.slice(0, -1), mergedLast];
      const inserted = insertBlocks(updatedDoc, toInsert, targetIndex + 1);
      const focusBlockId =
        inserted.insertedBlockIds[inserted.insertedBlockIds.length - 1] ??
        existing.id;
      return Object.freeze({
        document: inserted.document,
        focusBlockId,
        caretOffset: lastRemaining.text.length,
        insertedBlockIds: inserted.insertedBlockIds,
        pastedBlockIds: Object.freeze([existing.id, ...inserted.insertedBlockIds]),
      });
    }

    const toInsert: EditorBlock[] = [
      ...remaining,
      createTextBlock('paste_trailing', after, afterMarks),
    ];
    const inserted = insertBlocks(updatedDoc, toInsert, targetIndex + 1);
    const lastPastedInsertedIndex = remaining.length - 1;
    const focusBlockId =
      lastPastedInsertedIndex >= 0
        ? (inserted.insertedBlockIds[lastPastedInsertedIndex] ?? existing.id)
        : existing.id;
    const focusBlock = inserted.document.blocks.find(
      (item) => item.id === focusBlockId,
    );
    return Object.freeze({
      document: inserted.document,
      focusBlockId,
      caretOffset:
        focusBlock && isTextBlock(focusBlock) ? focusBlock.text.length : null,
      insertedBlockIds: inserted.insertedBlockIds,
      pastedBlockIds: Object.freeze([
        existing.id,
        ...inserted.insertedBlockIds.slice(0, remaining.length),
      ]),
    });
  }

  // Structural split mid-paragraph
  const updatedDoc =
    existing.type === 'text'
      ? updateTextBlock(validatedDoc, existing.id, before, beforeMarks)
      : updateBlock(
          validatedDoc,
          existing.id,
          createHeadingBlock(existing.id, existing.level, before),
        );
  const toInsert: EditorBlock[] = [
    ...validatedPasted,
    createTextBlock('paste_trailing', after, afterMarks),
  ];
  const inserted = insertBlocks(updatedDoc, toInsert, targetIndex + 1);
  const focusBlockId =
    inserted.insertedBlockIds[validatedPasted.length - 1] ?? existing.id;
  const focusBlock = inserted.document.blocks.find(
    (item) => item.id === focusBlockId,
  );
  return Object.freeze({
    document: inserted.document,
    focusBlockId,
    caretOffset:
      focusBlock && isTextBlock(focusBlock) ? focusBlock.text.length : null,
    insertedBlockIds: inserted.insertedBlockIds,
    pastedBlockIds: Object.freeze(
      inserted.insertedBlockIds.slice(0, validatedPasted.length),
    ),
  });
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
  assertAtMostOneFeatureBlock(nextBlocks);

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
  assertAtMostOneFeatureBlock(nextBlocks);

  return Object.freeze({
    schemaVersion: validatedDoc.schemaVersion,
    id: validatedDoc.id,
    blocks: Object.freeze(nextBlocks),
  });
}

export function updateTextBlock(
  doc: DocumentEnvelopeV1,
  blockId: string,
  text: string,
  marks?: readonly TextMark[],
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const existing = validatedDoc.blocks.find((item) => item.id === blockId);
  if (!existing) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  if (existing.type !== 'text') {
    throw new DocumentValidationError(`Block "${blockId}" is not a plain text block.`);
  }
  const validText = assertString(text, 'text');
  return updateBlock(validatedDoc, blockId, createTextBlock(existing.id, validText, marks));
}

export function applyTextBlockEdit(
  doc: DocumentEnvelopeV1,
  blockId: string,
  nextText: string,
  options?: ApplyTextEditOptions,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const existing = validatedDoc.blocks.find((item) => item.id === blockId);
  if (!existing) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  if (!isTextBlock(existing)) {
    throw new DocumentValidationError(`Block "${blockId}" is not a text-type block.`);
  }
  const validText = assertString(nextText, 'text');
  if (existing.type === 'heading') {
    return updateBlock(
      validatedDoc,
      blockId,
      createHeadingBlock(existing.id, existing.level, validText),
    );
  }
  const edited = applyTextEditWithMarks(
    existing.text,
    existing.marks,
    validText,
    options,
  );
  return updateBlock(
    validatedDoc,
    blockId,
    createTextBlock(existing.id, edited.text, edited.marks),
  );
}

export function updateTextBlockContent(
  doc: DocumentEnvelopeV1,
  blockId: string,
  text: string,
): DocumentEnvelopeV1 {
  return applyTextBlockEdit(doc, blockId, text);
}

export function toggleTextBlockStyle(
  doc: DocumentEnvelopeV1,
  blockId: string,
  style: InlineTextStyle,
  selectionStart: number,
  selectionEnd: number,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const existing = validatedDoc.blocks.find((item) => item.id === blockId);
  if (!existing) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  if (existing.type !== 'text') {
    throw new DocumentValidationError(
      `Inline styles are only supported on plain text blocks (got "${existing.type}").`,
    );
  }
  const nextMarks = toggleStylesInRange(
    existing.text.length,
    existing.marks,
    style,
    selectionStart,
    selectionEnd,
  );
  return updateBlock(
    validatedDoc,
    blockId,
    createTextBlock(existing.id, existing.text, nextMarks),
  );
}

export function setTextBlockStyle(
  doc: DocumentEnvelopeV1,
  blockId: string,
  style: InlineTextStyle,
  enabled: boolean,
  selectionStart: number,
  selectionEnd: number,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const existing = validatedDoc.blocks.find((item) => item.id === blockId);
  if (!existing) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  if (existing.type !== 'text') {
    throw new DocumentValidationError(
      `Inline styles are only supported on plain text blocks (got "${existing.type}").`,
    );
  }
  const nextMarks = setStyleInRange(
    existing.text.length,
    existing.marks,
    style,
    enabled,
    selectionStart,
    selectionEnd,
  );
  return updateBlock(
    validatedDoc,
    blockId,
    createTextBlock(existing.id, existing.text, nextMarks),
  );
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
  if (!isImageLikeBlock(existing)) {
    throw new DocumentValidationError(`Block "${blockId}" is not an image block.`);
  }
  const nextSrc =
    patch.src === undefined ? existing.src : assertString(patch.src, 'src');
  const nextAlt =
    patch.alt === undefined ? existing.alt : assertString(patch.alt, 'alt');
  const nextWidth =
    patch.width === undefined
      ? existing.width
      : assertImageWidth(patch.width, 'width');
  const nextCaption =
    patch.caption === undefined
      ? existing.caption
      : assertString(patch.caption, 'caption');
  const nextCaptionMarks =
    patch.captionMarks !== undefined
      ? patch.captionMarks
      : patch.caption !== undefined
        ? applyTextEditWithMarks(
            existing.caption ?? '',
            existing.captionMarks,
            nextCaption ?? '',
          ).marks
        : existing.captionMarks;
  return updateBlock(
    validatedDoc,
    blockId,
    isFeatureBlock(existing)
      ? createFeatureBlock(
          existing.id,
          nextSrc,
          nextAlt,
          nextCaption,
          nextCaptionMarks,
          nextWidth,
        )
      : createImageBlock(
          existing.id,
          nextSrc,
          nextAlt,
          nextCaption,
          nextCaptionMarks,
          nextWidth,
        ),
  );
}

export function applyImageCaptionEdit(
  doc: DocumentEnvelopeV1,
  blockId: string,
  nextCaption: string,
  options?: ApplyTextEditOptions,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const existing = validatedDoc.blocks.find((item) => item.id === blockId);
  if (!existing) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  if (!isImageLikeBlock(existing)) {
    throw new DocumentValidationError(`Block "${blockId}" is not an image block.`);
  }
  const validCaption = assertString(nextCaption, 'caption');
  const edited = applyTextEditWithMarks(
    existing.caption ?? '',
    existing.captionMarks,
    validCaption,
    options,
  );
  return updateBlock(
    validatedDoc,
    blockId,
    isFeatureBlock(existing)
      ? createFeatureBlock(
          existing.id,
          existing.src,
          existing.alt,
          edited.text,
          edited.marks,
          existing.width,
        )
      : createImageBlock(
          existing.id,
          existing.src,
          existing.alt,
          edited.text,
          edited.marks,
          existing.width,
        ),
  );
}

export function toggleImageCaptionStyle(
  doc: DocumentEnvelopeV1,
  blockId: string,
  style: InlineTextStyle,
  selectionStart: number,
  selectionEnd: number,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const existing = validatedDoc.blocks.find((item) => item.id === blockId);
  if (!existing) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  if (!isImageLikeBlock(existing)) {
    throw new DocumentValidationError(`Block "${blockId}" is not an image block.`);
  }
  const caption = existing.caption ?? '';
  const nextMarks = toggleStylesInRange(
    caption.length,
    existing.captionMarks,
    style,
    selectionStart,
    selectionEnd,
  );
  return updateBlock(
    validatedDoc,
    blockId,
    isFeatureBlock(existing)
      ? createFeatureBlock(
          existing.id,
          existing.src,
          existing.alt,
          existing.caption,
          nextMarks,
          existing.width,
        )
      : createImageBlock(
          existing.id,
          existing.src,
          existing.alt,
          existing.caption,
          nextMarks,
          existing.width,
        ),
  );
}

export function setImageCaptionStyle(
  doc: DocumentEnvelopeV1,
  blockId: string,
  style: InlineTextStyle,
  enabled: boolean,
  selectionStart: number,
  selectionEnd: number,
): DocumentEnvelopeV1 {
  const validatedDoc = parseDocument(doc);
  const existing = validatedDoc.blocks.find((item) => item.id === blockId);
  if (!existing) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  if (!isImageLikeBlock(existing)) {
    throw new DocumentValidationError(`Block "${blockId}" is not an image block.`);
  }
  const caption = existing.caption ?? '';
  const nextMarks = setStyleInRange(
    caption.length,
    existing.captionMarks,
    style,
    enabled,
    selectionStart,
    selectionEnd,
  );
  return updateBlock(
    validatedDoc,
    blockId,
    isFeatureBlock(existing)
      ? createFeatureBlock(
          existing.id,
          existing.src,
          existing.alt,
          existing.caption,
          nextMarks,
          existing.width,
        )
      : createImageBlock(
          existing.id,
          existing.src,
          existing.alt,
          existing.caption,
          nextMarks,
          existing.width,
        ),
  );
}

export interface SplitTextBlockResult {
  readonly document: DocumentEnvelopeV1;
  readonly insertedBlockId: string;
}

export function splitTextBlock(
  doc: DocumentEnvelopeV1,
  blockId: string,
  selectionStart: number,
  selectionEnd: number = selectionStart,
): SplitTextBlockResult {
  const validatedDoc = parseDocument(doc);
  const targetIndex = validatedDoc.blocks.findIndex((item) => item.id === blockId);
  if (targetIndex === -1) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  const existing = validatedDoc.blocks[targetIndex]!;
  if (!isTextBlock(existing)) {
    throw new DocumentValidationError(`Block "${blockId}" is not a text-type block.`);
  }
  if (!Number.isInteger(selectionStart) || !Number.isInteger(selectionEnd)) {
    throw new DocumentValidationError('Split selection offsets must be integers.');
  }

  const textLen = existing.text.length;
  const rawStart = Math.min(selectionStart, selectionEnd);
  const rawEnd = Math.max(selectionStart, selectionEnd);
  const start = Math.max(0, Math.min(rawStart, textLen));
  const end = Math.max(start, Math.min(rawEnd, textLen));

  const beforeText = existing.text.slice(0, start);
  const afterText = existing.text.slice(end);
  const existingMarks = existing.type === 'text' ? existing.marks : undefined;
  const beforeMarks =
    existingMarks !== undefined
      ? sliceTextMarks(existingMarks, 0, start)
      : undefined;
  const afterMarks =
    existingMarks !== undefined
      ? sliceTextMarks(existingMarks, end, textLen)
      : undefined;

  const updatedBlock: TextLikeBlock =
    existing.type === 'text'
      ? createTextBlock(existing.id, beforeText, beforeMarks)
      : createHeadingBlock(existing.id, existing.level, beforeText);

  const insertedBlockId = generateNextBlockId(validatedDoc);
  const insertedBlock = createTextBlock(insertedBlockId, afterText, afterMarks);

  const nextBlocks = [
    ...validatedDoc.blocks.slice(0, targetIndex),
    updatedBlock,
    insertedBlock,
    ...validatedDoc.blocks.slice(targetIndex + 1),
  ];

  return Object.freeze({
    document: Object.freeze({
      schemaVersion: validatedDoc.schemaVersion,
      id: validatedDoc.id,
      blocks: Object.freeze(nextBlocks),
    }),
    insertedBlockId,
  });
}

export interface MergeTextBlockResult {
  readonly document: DocumentEnvelopeV1;
  readonly targetBlockId: string;
  readonly caretOffset: number;
}

export function mergeTextBlockWithPrevious(
  doc: DocumentEnvelopeV1,
  blockId: string,
): MergeTextBlockResult {
  const validatedDoc = parseDocument(doc);
  const targetIndex = validatedDoc.blocks.findIndex((item) => item.id === blockId);
  if (targetIndex === -1) {
    throw new DocumentValidationError(`Block "${blockId}" not found.`);
  }
  const existing = validatedDoc.blocks[targetIndex]!;
  if (!isTextBlock(existing)) {
    throw new DocumentValidationError(`Block "${blockId}" is not a text-type block.`);
  }
  if (targetIndex === 0) {
    throw new DocumentValidationError(
      `Block "${blockId}" has no previous block to merge with.`,
    );
  }
  const previous = validatedDoc.blocks[targetIndex - 1]!;
  if (!isTextBlock(previous)) {
    throw new DocumentValidationError(
      `Previous block "${previous.id}" is not a text-type block.`,
    );
  }

  const caretOffset = previous.text.length;
  let mergedBlock: TextLikeBlock;
  if (previous.type === 'text') {
    const merged = concatTextRuns([
      { text: previous.text, marks: previous.marks },
      {
        text: existing.text,
        marks: existing.type === 'text' ? existing.marks : undefined,
      },
    ]);
    mergedBlock = createTextBlock(previous.id, merged.text, merged.marks);
  } else {
    mergedBlock = createHeadingBlock(
      previous.id,
      previous.level,
      `${previous.text}${existing.text}`,
    );
  }

  const nextBlocks = [
    ...validatedDoc.blocks.slice(0, targetIndex - 1),
    mergedBlock,
    ...validatedDoc.blocks.slice(targetIndex + 1),
  ];

  return Object.freeze({
    document: Object.freeze({
      schemaVersion: validatedDoc.schemaVersion,
      id: validatedDoc.id,
      blocks: Object.freeze(nextBlocks),
    }),
    targetBlockId: previous.id,
    caretOffset,
  });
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
  assertAtMostOneFeatureBlock(blocks);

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

export function toCanonicalBlockObject(block: EditorBlock): EditorBlock {
  switch (block.type) {
    case 'heading':
      return {
        id: block.id,
        type: 'heading',
        level: block.level,
        text: block.text,
      };
    case 'text':
      return block.marks !== undefined && block.marks.length > 0
        ? {
            id: block.id,
            type: 'text',
            text: block.text,
            marks: block.marks.map((mark) => ({
              start: mark.start,
              end: mark.end,
              styles: [...mark.styles],
            })),
          }
        : {
            id: block.id,
            type: 'text',
            text: block.text,
          };
    case 'image':
      return {
        id: block.id,
        type: 'image',
        src: block.src,
        alt: block.alt,
        ...(block.width === 'full' ? { width: 'full' as const } : {}),
        ...(block.caption !== undefined && block.caption.length > 0
          ? { caption: block.caption }
          : {}),
        ...(block.caption !== undefined &&
        block.caption.length > 0 &&
        block.captionMarks !== undefined &&
        block.captionMarks.length > 0
          ? {
              captionMarks: block.captionMarks.map((mark) => ({
                start: mark.start,
                end: mark.end,
                styles: [...mark.styles],
              })),
            }
          : {}),
      };
    case 'feature':
      return {
        id: block.id,
        type: 'feature',
        src: block.src,
        alt: block.alt,
        ...(block.width === 'default' ? { width: 'default' as const } : {}),
        ...(block.caption !== undefined && block.caption.length > 0
          ? { caption: block.caption }
          : {}),
        ...(block.caption !== undefined &&
        block.caption.length > 0 &&
        block.captionMarks !== undefined &&
        block.captionMarks.length > 0
          ? {
              captionMarks: block.captionMarks.map((mark) => ({
                start: mark.start,
                end: mark.end,
                styles: [...mark.styles],
              })),
            }
          : {}),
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
