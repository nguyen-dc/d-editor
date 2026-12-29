import type { TextBlockVariant } from '../core/index.js';
import { TEXT_BLOCK_PICKER_OPTIONS } from './textBlockMeta.js';

export type SlashComponentKind = TextBlockVariant | 'image';

export interface SlashComponentOption {
  readonly kind: SlashComponentKind;
  readonly label: string;
  readonly shortLabel: string;
  readonly keywords: readonly string[];
}

const SLASH_KEYWORDS_BY_KIND: Readonly<Record<SlashComponentKind, readonly string[]>> = {
  heading1: ['heading 1', 'h1', 'heading', 'title'],
  heading2: ['heading 2', 'h2', 'heading', 'subtitle'],
  heading3: ['heading 3', 'h3', 'heading', 'subheading'],
  text: ['plain text', 'text', 'paragraph', 'p'],
  image: ['image', 'img', 'photo', 'picture', 'media'],
};

export const SLASH_COMPONENT_OPTIONS: readonly SlashComponentOption[] = [
  ...TEXT_BLOCK_PICKER_OPTIONS.map((meta) => ({
    kind: meta.variant as SlashComponentKind,
    label: meta.label,
    shortLabel: meta.shortLabel,
    keywords: SLASH_KEYWORDS_BY_KIND[meta.variant],
  })),
  {
    kind: 'image',
    label: 'Image',
    shortLabel: 'Img',
    keywords: SLASH_KEYWORDS_BY_KIND.image,
  },
];

/**
 * Parses an active slash-command query from a text block's current value.
 *
 * Returns the lowercase filter query (everything after the leading `/`) when
 * `text` starts with `/` and contains no whitespace or newlines; otherwise
 * returns `null` so normal slash-prefixed prose/paths dismiss the combobox.
 */
export function parseSlashQuery(text: string): string | null {
  if (!text.startsWith('/')) {
    return null;
  }
  const query = text.slice(1);
  if (/[\s\r\n]/.test(query)) {
    return null;
  }
  return query.toLowerCase();
}

/**
 * Filters [SLASH_COMPONENT_OPTIONS] by a normalized slash query string.
 */
export function filterSlashOptions(
  query: string,
): readonly SlashComponentOption[] {
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) {
    return SLASH_COMPONENT_OPTIONS;
  }
  return SLASH_COMPONENT_OPTIONS.filter((option) => {
    if (
      option.label.toLowerCase().includes(normalized) ||
      option.shortLabel.toLowerCase().includes(normalized)
    ) {
      return true;
    }
    return option.keywords.some((keyword) => keyword.includes(normalized));
  });
}

/**
 * Computes the next highlighted option index with wrap-around stepping.
 */
export function stepSlashHighlightIndex(
  currentIndex: number,
  optionCount: number,
  direction: 'next' | 'previous',
): number {
  if (optionCount <= 0) {
    return 0;
  }
  const clamped =
    currentIndex < 0 || currentIndex >= optionCount ? 0 : currentIndex;
  return direction === 'next'
    ? (clamped + 1) % optionCount
    : (clamped - 1 + optionCount) % optionCount;
}
