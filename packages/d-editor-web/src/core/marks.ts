import { DocumentValidationError } from './document.js';

export const INLINE_TEXT_STYLES = [
  'bold',
  'italic',
  'underline',
  'strikethrough',
] as const;

export type InlineTextStyle = (typeof INLINE_TEXT_STYLES)[number];

export interface TextMark {
  readonly start: number;
  readonly end: number;
  readonly styles: readonly InlineTextStyle[];
}

export interface TextSegment {
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly styles: readonly InlineTextStyle[];
}

export interface TextRunInput {
  readonly text: string;
  readonly marks?: readonly TextMark[] | undefined;
}

export interface ApplyTextEditOptions {
  readonly caretAfter?: number | null | undefined;
  readonly activeStyles?: readonly InlineTextStyle[] | null | undefined;
}

export interface ApplyTextEditResult {
  readonly text: string;
  readonly marks: readonly TextMark[];
}

const VALID_INLINE_STYLES = new Set<string>(INLINE_TEXT_STYLES);
const MARK_ALLOWED_KEYS = new Set<string>(['start', 'end', 'styles']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clampOffset(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

export function isInlineTextStyle(value: unknown): value is InlineTextStyle {
  return typeof value === 'string' && VALID_INLINE_STYLES.has(value);
}

export function sortInlineTextStyles(
  styles: readonly InlineTextStyle[],
): readonly InlineTextStyle[] {
  if (styles.length === 0) {
    return Object.freeze([]);
  }
  const present = new Set<InlineTextStyle>();
  for (const style of styles) {
    if (!VALID_INLINE_STYLES.has(style)) {
      throw new DocumentValidationError(
        `Unsupported inline text style "${String(style)}".`,
      );
    }
    present.add(style);
  }
  const ordered: InlineTextStyle[] = [];
  for (const canonical of INLINE_TEXT_STYLES) {
    if (present.has(canonical)) {
      ordered.push(canonical);
    }
  }
  return Object.freeze(ordered);
}

export function areInlineStyleListsEqual(
  a: readonly InlineTextStyle[],
  b: readonly InlineTextStyle[],
): boolean {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

export function areTextMarksEqual(
  a: readonly TextMark[] | undefined,
  b: readonly TextMark[] | undefined,
): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA === listB) {
    return true;
  }
  if (listA.length !== listB.length) {
    return false;
  }
  for (let i = 0; i < listA.length; i += 1) {
    const markA = listA[i]!;
    const markB = listB[i]!;
    if (
      markA.start !== markB.start ||
      markA.end !== markB.end ||
      !areInlineStyleListsEqual(markA.styles, markB.styles)
    ) {
      return false;
    }
  }
  return true;
}

export function normalizeTextMarks(
  textLength: number,
  marks: readonly TextMark[] | undefined,
): readonly TextMark[] {
  if (!marks || marks.length === 0 || textLength <= 0) {
    return Object.freeze([]);
  }

  const clipped: Array<{
    readonly start: number;
    readonly end: number;
    readonly styles: readonly InlineTextStyle[];
  }> = [];
  const boundarySet = new Set<number>();

  for (const mark of marks) {
    const start = clampOffset(mark.start, 0, textLength);
    const end = clampOffset(mark.end, 0, textLength);
    if (end <= start) {
      continue;
    }
    const orderedStyles = sortInlineTextStyles(mark.styles);
    if (orderedStyles.length === 0) {
      continue;
    }
    clipped.push({ start, end, styles: orderedStyles });
    boundarySet.add(start);
    boundarySet.add(end);
  }

  if (clipped.length === 0) {
    return Object.freeze([]);
  }

  const boundaries = Array.from(boundarySet).sort((a, b) => a - b);
  const result: TextMark[] = [];

  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const segStart = boundaries[i]!;
    const segEnd = boundaries[i + 1]!;
    if (segEnd <= segStart) {
      continue;
    }

    const activeSet = new Set<InlineTextStyle>();
    for (const item of clipped) {
      if (item.start <= segStart && item.end >= segEnd) {
        for (const style of item.styles) {
          activeSet.add(style);
        }
      }
    }

    if (activeSet.size === 0) {
      continue;
    }

    const orderedStyles: InlineTextStyle[] = [];
    for (const canonical of INLINE_TEXT_STYLES) {
      if (activeSet.has(canonical)) {
        orderedStyles.push(canonical);
      }
    }
    const frozenStyles = Object.freeze(orderedStyles);

    const prev = result[result.length - 1];
    if (
      prev !== undefined &&
      prev.end === segStart &&
      areInlineStyleListsEqual(prev.styles, frozenStyles)
    ) {
      result[result.length - 1] = Object.freeze({
        start: prev.start,
        end: segEnd,
        styles: prev.styles,
      });
    } else {
      result.push(
        Object.freeze({
          start: segStart,
          end: segEnd,
          styles: frozenStyles,
        }),
      );
    }
  }

  return Object.freeze(result);
}

export function validateAndNormalizeTextMarks(
  rawMarks: unknown,
  textLength: number,
  context: string,
): readonly TextMark[] {
  if (!Array.isArray(rawMarks)) {
    throw new DocumentValidationError(`"${context}" must be an array.`);
  }

  const parsed: TextMark[] = [];
  for (let i = 0; i < rawMarks.length; i += 1) {
    const entry = rawMarks[i];
    const markContext = `${context}[${i}]`;
    if (!isPlainObject(entry)) {
      throw new DocumentValidationError(`"${markContext}" must be an object.`);
    }
    for (const key of Object.keys(entry)) {
      if (!MARK_ALLOWED_KEYS.has(key)) {
        throw new DocumentValidationError(
          `Unexpected property "${key}" in ${markContext}.`,
        );
      }
    }

    const start = entry['start'];
    if (typeof start !== 'number' || !Number.isInteger(start) || start < 0) {
      throw new DocumentValidationError(
        `"${markContext}.start" must be an integer >= 0.`,
      );
    }

    const end = entry['end'];
    if (typeof end !== 'number' || !Number.isInteger(end) || end < 1) {
      throw new DocumentValidationError(
        `"${markContext}.end" must be an integer >= 1.`,
      );
    }

    if (end <= start) {
      throw new DocumentValidationError(
        `"${markContext}.end" (${end}) must be greater than "start" (${start}).`,
      );
    }

    if (end > textLength) {
      throw new DocumentValidationError(
        `"${markContext}.end" (${end}) exceeds text length (${textLength}).`,
      );
    }

    const rawStyles = entry['styles'];
    if (!Array.isArray(rawStyles) || rawStyles.length === 0) {
      throw new DocumentValidationError(
        `"${markContext}.styles" must be a non-empty array.`,
      );
    }

    const seen = new Set<string>();
    const styles: InlineTextStyle[] = [];
    for (let j = 0; j < rawStyles.length; j += 1) {
      const style = rawStyles[j];
      if (!isInlineTextStyle(style)) {
        throw new DocumentValidationError(
          `"${markContext}.styles[${j}]" must be one of ${INLINE_TEXT_STYLES.join(', ')}.`,
        );
      }
      if (seen.has(style)) {
        throw new DocumentValidationError(
          `Duplicate style "${style}" in ${markContext}.styles.`,
        );
      }
      seen.add(style);
      styles.push(style);
    }

    parsed.push({
      start,
      end,
      styles: sortInlineTextStyles(styles),
    });
  }

  return normalizeTextMarks(textLength, parsed);
}

export function splitTextWithMarks(
  text: string,
  marks?: readonly TextMark[],
): readonly TextSegment[] {
  if (text.length === 0) {
    return Object.freeze([]);
  }

  const normalized = normalizeTextMarks(text.length, marks);
  if (normalized.length === 0) {
    return Object.freeze([
      Object.freeze({
        text,
        start: 0,
        end: text.length,
        styles: Object.freeze([]),
      }),
    ]);
  }

  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const mark of normalized) {
    if (mark.start > cursor) {
      segments.push(
        Object.freeze({
          text: text.slice(cursor, mark.start),
          start: cursor,
          end: mark.start,
          styles: Object.freeze([]),
        }),
      );
    }
    segments.push(
      Object.freeze({
        text: text.slice(mark.start, mark.end),
        start: mark.start,
        end: mark.end,
        styles: mark.styles,
      }),
    );
    cursor = mark.end;
  }

  if (cursor < text.length) {
    segments.push(
      Object.freeze({
        text: text.slice(cursor),
        start: cursor,
        end: text.length,
        styles: Object.freeze([]),
      }),
    );
  }

  return Object.freeze(segments);
}

function getStylesAtCharIndex(
  normalizedMarks: readonly TextMark[],
  charIndex: number,
): readonly InlineTextStyle[] {
  for (const mark of normalizedMarks) {
    if (mark.start <= charIndex && charIndex < mark.end) {
      return mark.styles;
    }
    if (mark.start > charIndex) {
      break;
    }
  }
  return Object.freeze([]);
}

function isStyleCoveringRange(
  normalizedMarks: readonly TextMark[],
  style: InlineTextStyle,
  start: number,
  end: number,
): boolean {
  let cursor = start;
  for (const mark of normalizedMarks) {
    if (mark.end <= cursor) {
      continue;
    }
    if (mark.start > cursor) {
      return false;
    }
    if (!mark.styles.includes(style)) {
      return false;
    }
    cursor = mark.end;
    if (cursor >= end) {
      return true;
    }
  }
  return cursor >= end;
}

export function getActiveTextStylesAtSelection(
  text: string,
  marks: readonly TextMark[] | undefined,
  selectionStart: number,
  selectionEnd: number,
): readonly InlineTextStyle[] {
  const normalized = normalizeTextMarks(text.length, marks);
  if (normalized.length === 0) {
    return Object.freeze([]);
  }

  const rawStart = Math.min(selectionStart, selectionEnd);
  const rawEnd = Math.max(selectionStart, selectionEnd);
  const start = clampOffset(rawStart, 0, text.length);
  const end = clampOffset(rawEnd, 0, text.length);

  if (start === end) {
    if (start === 0) {
      return Object.freeze([]);
    }
    return getStylesAtCharIndex(normalized, start - 1);
  }

  const active: InlineTextStyle[] = [];
  for (const style of INLINE_TEXT_STYLES) {
    if (isStyleCoveringRange(normalized, style, start, end)) {
      active.push(style);
    }
  }
  return Object.freeze(active);
}

export function setStyleInRange(
  textLength: number,
  marks: readonly TextMark[] | undefined,
  style: InlineTextStyle,
  enabled: boolean,
  selectionStart: number,
  selectionEnd: number,
): readonly TextMark[] {
  if (!isInlineTextStyle(style)) {
    throw new DocumentValidationError(
      `Unsupported inline text style "${String(style)}".`,
    );
  }
  const normalized = normalizeTextMarks(textLength, marks);
  const rawStart = Math.min(selectionStart, selectionEnd);
  const rawEnd = Math.max(selectionStart, selectionEnd);
  const start = clampOffset(rawStart, 0, textLength);
  const end = clampOffset(rawEnd, 0, textLength);

  if (end <= start) {
    return normalized;
  }

  if (enabled) {
    return normalizeTextMarks(textLength, [
      ...normalized,
      { start, end, styles: [style] },
    ]);
  }

  const nextMarks: TextMark[] = [];
  for (const mark of normalized) {
    if (mark.end <= start || mark.start >= end) {
      nextMarks.push(mark);
      continue;
    }
    if (mark.start < start) {
      nextMarks.push({
        start: mark.start,
        end: start,
        styles: mark.styles,
      });
    }
    const remainingStyles = mark.styles.filter((item) => item !== style);
    if (remainingStyles.length > 0) {
      nextMarks.push({
        start: Math.max(mark.start, start),
        end: Math.min(mark.end, end),
        styles: remainingStyles,
      });
    }
    if (mark.end > end) {
      nextMarks.push({
        start: end,
        end: mark.end,
        styles: mark.styles,
      });
    }
  }

  return normalizeTextMarks(textLength, nextMarks);
}

export function toggleStylesInRange(
  textLength: number,
  marks: readonly TextMark[] | undefined,
  style: InlineTextStyle,
  selectionStart: number,
  selectionEnd: number,
): readonly TextMark[] {
  if (!isInlineTextStyle(style)) {
    throw new DocumentValidationError(
      `Unsupported inline text style "${String(style)}".`,
    );
  }
  const normalized = normalizeTextMarks(textLength, marks);
  const rawStart = Math.min(selectionStart, selectionEnd);
  const rawEnd = Math.max(selectionStart, selectionEnd);
  const start = clampOffset(rawStart, 0, textLength);
  const end = clampOffset(rawEnd, 0, textLength);

  if (end <= start) {
    return normalized;
  }

  const alreadyActive = isStyleCoveringRange(normalized, style, start, end);
  return setStyleInRange(textLength, normalized, style, !alreadyActive, start, end);
}

export function sliceTextMarks(
  marks: readonly TextMark[] | undefined,
  start: number,
  end: number,
): readonly TextMark[] {
  if (!marks || marks.length === 0 || end <= start) {
    return Object.freeze([]);
  }
  const sliced: TextMark[] = [];
  for (const mark of marks) {
    const overlapStart = Math.max(mark.start, start);
    const overlapEnd = Math.min(mark.end, end);
    if (overlapEnd > overlapStart) {
      sliced.push({
        start: overlapStart - start,
        end: overlapEnd - start,
        styles: mark.styles,
      });
    }
  }
  return normalizeTextMarks(end - start, sliced);
}

export function concatTextRuns(
  runs: readonly TextRunInput[],
): ApplyTextEditResult {
  let combinedText = '';
  const combinedMarks: TextMark[] = [];

  for (const run of runs) {
    const offset = combinedText.length;
    combinedText += run.text;
    if (run.marks && run.marks.length > 0 && run.text.length > 0) {
      const normalizedRun = normalizeTextMarks(run.text.length, run.marks);
      for (const mark of normalizedRun) {
        combinedMarks.push({
          start: mark.start + offset,
          end: mark.end + offset,
          styles: mark.styles,
        });
      }
    }
  }

  return Object.freeze({
    text: combinedText,
    marks: normalizeTextMarks(combinedText.length, combinedMarks),
  });
}

export function applyTextEditWithMarks(
  prevText: string,
  prevMarks: readonly TextMark[] | undefined,
  nextText: string,
  options?: ApplyTextEditOptions,
): ApplyTextEditResult {
  const normalizedPrev = normalizeTextMarks(prevText.length, prevMarks);
  if (prevText === nextText) {
    return Object.freeze({
      text: prevText,
      marks: normalizedPrev,
    });
  }

  const prevLen = prevText.length;
  const nextLen = nextText.length;
  const minLen = Math.min(prevLen, nextLen);

  let maxPrefix = 0;
  while (
    maxPrefix < minLen &&
    prevText.charCodeAt(maxPrefix) === nextText.charCodeAt(maxPrefix)
  ) {
    maxPrefix += 1;
  }

  const delta = nextLen - prevLen;
  let prefix = maxPrefix;
  if (
    options?.caretAfter !== undefined &&
    options.caretAfter !== null &&
    Number.isInteger(options.caretAfter)
  ) {
    const clampedCaret = clampOffset(options.caretAfter, 0, nextLen);
    const prefixLimit = delta > 0 ? Math.max(0, clampedCaret - delta) : clampedCaret;
    prefix = Math.min(maxPrefix, prefixLimit);
  }

  const maxSuffix = Math.min(prevLen - prefix, nextLen - prefix);
  let suffix = 0;
  while (
    suffix < maxSuffix &&
    prevText.charCodeAt(prevLen - 1 - suffix) ===
      nextText.charCodeAt(nextLen - 1 - suffix)
  ) {
    suffix += 1;
  }

  const editStart = prefix;
  const removedCount = prevLen - prefix - suffix;
  const insertedCount = nextLen - prefix - suffix;
  const editEndPrev = editStart + removedCount;

  const transformed: TextMark[] = [];

  for (const mark of normalizedPrev) {
    if (mark.start < editStart) {
      const leftEnd = Math.min(mark.end, editStart);
      if (leftEnd > mark.start) {
        transformed.push({
          start: mark.start,
          end: leftEnd,
          styles: mark.styles,
        });
      }
    }
    if (mark.end > editEndPrev) {
      const rightStart = Math.max(mark.start, editEndPrev);
      if (mark.end > rightStart) {
        transformed.push({
          start: rightStart + delta,
          end: mark.end + delta,
          styles: mark.styles,
        });
      }
    }
  }

  if (insertedCount > 0) {
    let insertedStyles: readonly InlineTextStyle[];
    if (options?.activeStyles !== undefined && options.activeStyles !== null) {
      insertedStyles = sortInlineTextStyles(options.activeStyles);
    } else if (editStart > 0) {
      insertedStyles = getStylesAtCharIndex(normalizedPrev, editStart - 1);
    } else if (removedCount > 0) {
      insertedStyles = getStylesAtCharIndex(normalizedPrev, 0);
    } else {
      insertedStyles = Object.freeze([]);
    }

    if (insertedStyles.length > 0) {
      transformed.push({
        start: editStart,
        end: editStart + insertedCount,
        styles: insertedStyles,
      });
    }
  }

  return Object.freeze({
    text: nextText,
    marks: normalizeTextMarks(nextLen, transformed),
  });
}
