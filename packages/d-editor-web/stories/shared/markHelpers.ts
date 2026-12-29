import {
  normalizeTextMarks,
  type InlineTextStyle,
  type TextMark,
} from '../../src/core/index.js';

/**
 * Computes exact UTF-16 code-unit TextMark ranges for substring phrases within `text`.
 * Prevents manual off-by-one mark offsets in sample documentation stories.
 */
export function marksForSubstrings(
  text: string,
  entries: readonly (readonly [phrase: string, styles: readonly InlineTextStyle[]])[],
): readonly TextMark[] {
  const raw: TextMark[] = [];
  let cursor = 0;

  for (const [phrase, styles] of entries) {
    let start = text.indexOf(phrase, cursor);
    if (start === -1) {
      start = text.indexOf(phrase);
    }
    if (start === -1) {
      continue;
    }
    const end = start + phrase.length;
    raw.push({ start, end, styles });
    cursor = end;
  }

  return normalizeTextMarks(text.length, raw);
}
