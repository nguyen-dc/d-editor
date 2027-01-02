import {
  DOCUMENT_SCHEMA_VERSION,
  DocumentValidationError,
  createHeadingBlock,
  createImageBlock,
  createTextBlock,
  parseBlock,
  toCanonicalBlockObject,
  type EditorBlock,
  type HeadingLevel,
} from './document.js';
import {
  normalizeTextMarks,
  splitTextWithMarks,
  type InlineTextStyle,
  type TextMark,
} from './marks.js';

export const CLIPBOARD_FRAGMENT_VERSION = 1 as const;
export const D_EDITOR_CLIPBOARD_MIME = 'application/x-d-editor-blocks+json' as const;
export const D_EDITOR_CLIPBOARD_HTML_ATTR = 'data-d-editor-fragment' as const;
export const DEFAULT_MAX_PASTED_BLOCKS = 100 as const;

export interface ClipboardFragmentV1 {
  readonly clipboardVersion: typeof CLIPBOARD_FRAGMENT_VERSION;
  readonly schemaVersion: typeof DOCUMENT_SCHEMA_VERSION;
  readonly blocks: readonly EditorBlock[];
}

export interface ParsePlainTextOptions {
  readonly enableMarkdown?: boolean;
  readonly maxBlocks?: number;
}

export interface ParsePlainTextResult {
  readonly blocks: readonly EditorBlock[];
  readonly truncated: boolean;
  readonly detectedMarkdown: boolean;
}

export type PendingPastedImageKind = 'data-uri' | 'remote-url';

export interface PendingPastedImage {
  readonly blockIndex: number;
  readonly kind: PendingPastedImageKind;
  readonly source: string;
  readonly alt: string;
  readonly caption?: string;
}

export interface ParseHtmlOptions {
  readonly maxBlocks?: number;
  readonly allowDataUriImageUpload?: boolean;
  readonly allowRemoteImageImport?: boolean;
}

export interface ParseHtmlResult {
  readonly blocks: readonly EditorBlock[];
  readonly pendingImages: readonly PendingPastedImage[];
  readonly skippedImageCount: number;
  readonly truncated: boolean;
  readonly fromEditorFragment: boolean;
  readonly hasStructuredHtml: boolean;
}

const FRAGMENT_ALLOWED_KEYS = new Set([
  'clipboardVersion',
  'schemaVersion',
  'blocks',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeExportImageUrl(src: string): boolean {
  const trimmed = src.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  if (trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return true;
  }
  const lower = trimmed.toLowerCase();
  return (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('data:image/')
  );
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function unescapeHtml(value: string): string {
  return value.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos|#39|nbsp|ndash|mdash|lsquo|rsquo|ldquo|rdquo|hellip|bull|copy);/g,
    (match, entity: string) => {
      switch (entity) {
        case 'amp':
          return '&';
        case 'lt':
          return '<';
        case 'gt':
          return '>';
        case 'quot':
          return '"';
        case 'apos':
        case '#39':
          return "'";
        case 'nbsp':
          return '\u00A0';
        case 'ndash':
          return '\u2013';
        case 'mdash':
          return '\u2014';
        case 'lsquo':
          return '\u2018';
        case 'rsquo':
          return '\u2019';
        case 'ldquo':
          return '\u201C';
        case 'rdquo':
          return '\u201D';
        case 'hellip':
          return '\u2026';
        case 'bull':
          return '\u2022';
        case 'copy':
          return '\u00A9';
        default: {
          if (entity.startsWith('#x') || entity.startsWith('#X')) {
            const codePoint = Number.parseInt(entity.slice(2), 16);
            if (!Number.isNaN(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff) {
              return String.fromCodePoint(codePoint);
            }
            return match;
          }
          if (entity.startsWith('#')) {
            const codePoint = Number.parseInt(entity.slice(1), 10);
            if (!Number.isNaN(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff) {
              return String.fromCodePoint(codePoint);
            }
            return match;
          }
          return match;
        }
      }
    },
  );
}

export function createClipboardFragment(
  blocks: readonly EditorBlock[],
): ClipboardFragmentV1 {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    throw new DocumentValidationError(
      'Clipboard fragment "blocks" must be a non-empty array.',
    );
  }
  const validatedBlocks = Object.freeze(
    blocks.map((block, index) => parseBlock(block, index)),
  );
  return Object.freeze({
    clipboardVersion: CLIPBOARD_FRAGMENT_VERSION,
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    blocks: validatedBlocks,
  });
}

export function parseClipboardFragment(input: unknown): ClipboardFragmentV1 {
  if (!isPlainObject(input)) {
    throw new DocumentValidationError('Clipboard fragment must be a JSON object.');
  }
  for (const key of Object.keys(input)) {
    if (!FRAGMENT_ALLOWED_KEYS.has(key)) {
      throw new DocumentValidationError(
        `Unexpected property "${key}" in clipboard fragment.`,
      );
    }
  }

  const clipboardVersion = input['clipboardVersion'];
  if (
    typeof clipboardVersion !== 'number' ||
    !Number.isInteger(clipboardVersion) ||
    clipboardVersion !== CLIPBOARD_FRAGMENT_VERSION
  ) {
    throw new DocumentValidationError(
      `"clipboardVersion" must be integer ${CLIPBOARD_FRAGMENT_VERSION}.`,
    );
  }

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

  const rawBlocks = input['blocks'];
  if (!Array.isArray(rawBlocks) || rawBlocks.length === 0) {
    throw new DocumentValidationError(
      'Clipboard fragment "blocks" must be a non-empty array.',
    );
  }

  const blocks = Object.freeze(
    rawBlocks.map((item, index) => parseBlock(item, index)),
  );

  return Object.freeze({
    clipboardVersion: CLIPBOARD_FRAGMENT_VERSION,
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    blocks,
  });
}

export function serializeClipboardFragment(fragment: ClipboardFragmentV1): string {
  const validated = parseClipboardFragment(fragment);
  return JSON.stringify({
    clipboardVersion: validated.clipboardVersion,
    schemaVersion: validated.schemaVersion,
    blocks: validated.blocks.map(toCanonicalBlockObject),
  });
}

export function deserializeClipboardFragment(json: string): ClipboardFragmentV1 {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new DocumentValidationError(`Invalid clipboard fragment JSON: ${detail}`);
  }
  return parseClipboardFragment(parsed);
}

export function tryDeserializeClipboardFragment(
  json: string,
): ClipboardFragmentV1 | null {
  try {
    return deserializeClipboardFragment(json);
  } catch {
    return null;
  }
}

export function renderInlineMarksHtml(
  text: string,
  marks?: readonly TextMark[],
): string {
  if (text.length === 0) {
    return '';
  }
  const segments = splitTextWithMarks(text, marks);
  return segments
    .map((segment) => {
      let html = escapeHtml(segment.text).replace(/\n/g, '<br>');
      if (segment.styles.includes('strikethrough')) {
        html = `<s>${html}</s>`;
      }
      if (segment.styles.includes('underline')) {
        html = `<u>${html}</u>`;
      }
      if (segment.styles.includes('italic')) {
        html = `<em>${html}</em>`;
      }
      if (segment.styles.includes('bold')) {
        html = `<strong>${html}</strong>`;
      }
      return html;
    })
    .join('');
}

export function blocksToHtml(blocks: readonly EditorBlock[]): string {
  const fragment = createClipboardFragment(blocks);
  const serialized = serializeClipboardFragment(fragment);
  const parts = fragment.blocks.map((block) => {
    switch (block.type) {
      case 'heading': {
        const tag = `h${block.level}`;
        const htmlText = escapeHtml(block.text).replace(/\n/g, '<br>');
        return `<${tag}>${htmlText}</${tag}>`;
      }
      case 'text': {
        const htmlText = renderInlineMarksHtml(block.text, block.marks);
        return `<p>${htmlText}</p>`;
      }
      case 'image':
      case 'feature': {
        const imgTag = isSafeExportImageUrl(block.src)
          ? `<img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt)}">`
          : '';
        const captionTag =
          block.caption !== undefined && block.caption.length > 0
            ? `<figcaption>${renderInlineMarksHtml(block.caption, block.captionMarks)}</figcaption>`
            : '';
        return `<figure>${imgTag}${captionTag}</figure>`;
      }
    }
  });

  return `<div ${D_EDITOR_CLIPBOARD_HTML_ATTR}="${escapeHtml(serialized)}">${parts.join('')}</div>`;
}

export function extractClipboardFragmentFromHtml(
  html: string,
): ClipboardFragmentV1 | null {
  if (typeof html !== 'string' || html.length === 0) {
    return null;
  }
  const doubleQuoted = new RegExp(
    `${D_EDITOR_CLIPBOARD_HTML_ATTR}\\s*=\\s*"([^"]*)"`,
  ).exec(html);
  const singleQuoted =
    doubleQuoted === null
      ? new RegExp(`${D_EDITOR_CLIPBOARD_HTML_ATTR}\\s*=\\s*'([^']*)'`).exec(html)
      : null;
  const rawAttr = doubleQuoted?.[1] ?? singleQuoted?.[1];
  if (rawAttr === undefined || rawAttr.length === 0) {
    return null;
  }
  const decoded = unescapeHtml(rawAttr);
  return tryDeserializeClipboardFragment(decoded);
}

export function blocksToPlainText(blocks: readonly EditorBlock[]): string {
  const validated = blocks.map((block, index) => parseBlock(block, index));
  const parts: string[] = [];

  for (const block of validated) {
    switch (block.type) {
      case 'heading':
      case 'text':
        parts.push(block.text);
        break;
      case 'image':
      case 'feature': {
        if (block.caption !== undefined && block.caption.length > 0) {
          parts.push(block.caption);
        } else if (block.alt.length > 0) {
          parts.push(block.alt);
        } else if (block.src.length > 0) {
          parts.push(block.src);
        } else {
          parts.push('');
        }
        break;
      }
    }
  }

  return parts.join('\n\n');
}

const ATX_HEADING_REGEX = /^(#{1,6})[ \t]+(.+?)(?:[ \t]+#+[ \t]*)?$/;
const FENCE_LINE_REGEX = /^[ \t]{0,3}(`{3,}|~{3,})/;
const HORIZONTAL_RULE_REGEX = /^[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;

export function normalizeClipboardText(rawText: string): string {
  return rawText
    .replace(/\uFEFF/g, '')
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n');
}

export function parsePlainTextToBlocks(
  rawText: string,
  options?: ParsePlainTextOptions,
): ParsePlainTextResult {
  const enableMarkdown = options?.enableMarkdown ?? true;
  const maxBlocks = Math.max(1, options?.maxBlocks ?? DEFAULT_MAX_PASTED_BLOCKS);
  const normalized = normalizeClipboardText(rawText);

  if (normalized.length === 0) {
    return Object.freeze({
      blocks: Object.freeze([]),
      truncated: false,
      detectedMarkdown: false,
    });
  }

  const allBlocks: EditorBlock[] = [];
  let detectedMarkdown = false;

  const pushText = (text: string): void => {
    allBlocks.push(createTextBlock(`paste_${allBlocks.length + 1}`, text));
  };

  const pushHeading = (level: HeadingLevel, text: string): void => {
    allBlocks.push(
      createHeadingBlock(`paste_${allBlocks.length + 1}`, level, text),
    );
  };

  if (!enableMarkdown) {
    const paragraphs = normalized.split(/\n[ \t]*\n+/);
    const nonEmpty = paragraphs.filter((chunk) => chunk.length > 0);
    if (nonEmpty.length === 0) {
      pushText(normalized);
    } else {
      for (const chunk of nonEmpty) {
        pushText(chunk);
      }
    }
  } else {
    const lines = normalized.split('\n');
    let paragraphBuffer: string[] = [];
    let activeFenceChar: string | null = null;
    let activeFenceLength = 0;

    const flushParagraph = (): void => {
      if (paragraphBuffer.length > 0) {
        pushText(paragraphBuffer.join('\n'));
        paragraphBuffer = [];
      }
    };

    for (const line of lines) {
      const fenceMatch = FENCE_LINE_REGEX.exec(line);
      if (activeFenceChar !== null) {
        paragraphBuffer.push(line);
        if (
          fenceMatch &&
          fenceMatch[1]![0] === activeFenceChar &&
          fenceMatch[1]!.length >= activeFenceLength &&
          line.trim().length === fenceMatch[1]!.length
        ) {
          activeFenceChar = null;
          activeFenceLength = 0;
        }
        continue;
      }

      if (fenceMatch) {
        flushParagraph();
        activeFenceChar = fenceMatch[1]![0]!;
        activeFenceLength = fenceMatch[1]!.length;
        paragraphBuffer.push(line);
        continue;
      }

      if (line.trim().length === 0) {
        flushParagraph();
        continue;
      }

      const headingMatch = ATX_HEADING_REGEX.exec(line);
      if (headingMatch) {
        flushParagraph();
        const rawLevel = headingMatch[1]!.length;
        const clampedLevel: HeadingLevel =
          rawLevel <= 1 ? 1 : rawLevel === 2 ? 2 : 3;
        pushHeading(clampedLevel, headingMatch[2]!.trim());
        detectedMarkdown = true;
        continue;
      }

      if (HORIZONTAL_RULE_REGEX.test(line)) {
        flushParagraph();
        detectedMarkdown = true;
        continue;
      }

      paragraphBuffer.push(line);
    }

    flushParagraph();

    if (allBlocks.length === 0) {
      pushText(normalized);
    }
  }

  const truncated = allBlocks.length > maxBlocks;
  const finalBlocks = truncated ? allBlocks.slice(0, maxBlocks) : allBlocks;

  return Object.freeze({
    blocks: Object.freeze(finalBlocks),
    truncated,
    detectedMarkdown,
  });
}

type HtmlToken =
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'open';
      readonly tag: string;
      readonly attrs: Record<string, string>;
      readonly selfClosing: boolean;
    }
  | { readonly kind: 'close'; readonly tag: string };

const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const BLOCK_CONTAINER_TAGS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'dd',
  'div',
  'dl',
  'dt',
  'footer',
  'header',
  'main',
  'nav',
  'p',
  'pre',
  'section',
]);

const HEADING_TAGS: Record<string, HeadingLevel> = {
  h1: 1,
  h2: 2,
  h3: 3,
  h4: 3,
  h5: 3,
  h6: 3,
};

const START_FRAGMENT_MARKER = '<!--StartFragment-->';
const END_FRAGMENT_MARKER = '<!--EndFragment-->';
const IGNORED_SUBTREE_REGEX =
  /<(script|style|noscript|head|svg|template|iframe|object|embed|title|xml)\b[^>]*>[\s\S]*?<\/\1>/gi;
const HTML_COMMENT_REGEX = /<!--[\s\S]*?-->/g;
const RASTER_DATA_URI_REGEX =
  /^data:image\/(png|jpeg|jpg|gif|webp|avif|bmp|heic|heif)\s*(?:;[^,]*)?,/i;
const HIDDEN_STYLE_REGEX =
  /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)(?:\s|;|$)/i;
const STYLE_WIDTH_REGEX = /(?:^|;)\s*width\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*px(?:\s|;|$)/i;
const STYLE_HEIGHT_REGEX = /(?:^|;)\s*height\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*px(?:\s|;|$)/i;
const NUMERIC_ATTR_REGEX = /^\s*([0-9]+(?:\.[0-9]+)?)(?:\s*px)?\s*$/i;

function sliceHtmlFragmentMarkers(html: string): string {
  const startIdx = html.indexOf(START_FRAGMENT_MARKER);
  if (startIdx === -1) {
    return html;
  }
  const contentStart = startIdx + START_FRAGMENT_MARKER.length;
  const endIdx = html.lastIndexOf(END_FRAGMENT_MARKER);
  if (endIdx !== -1 && endIdx >= contentStart) {
    return html.slice(contentStart, endIdx);
  }
  return html.slice(contentStart);
}

function isTagNameChar(code: number): boolean {
  return (
    (code >= 97 && code <= 122) || // a-z
    (code >= 65 && code <= 90) || // A-Z
    (code >= 48 && code <= 57) || // 0-9
    code === 45 || // -
    code === 95 || // _
    code === 58 // :
  );
}

function isHtmlWhitespace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12;
}

function tokenizeHtml(html: string): HtmlToken[] {
  const tokens: HtmlToken[] = [];
  const len = html.length;
  let pos = 0;

  while (pos < len) {
    const ch = html.charCodeAt(pos);
    if (ch !== 60) {
      // '<'
      const nextLt = html.indexOf('<', pos);
      const end = nextLt === -1 ? len : nextLt;
      tokens.push({ kind: 'text', text: html.slice(pos, end) });
      pos = end;
      continue;
    }

    if (pos + 1 >= len) {
      tokens.push({ kind: 'text', text: '<' });
      pos += 1;
      continue;
    }

    const nextCode = html.charCodeAt(pos + 1);
    // Declaration / doctype / CDATA: <! ... >
    if (nextCode === 33 || nextCode === 63) {
      // '!' or '?'
      const closeIdx = html.indexOf('>', pos + 2);
      if (closeIdx === -1) {
        pos = len;
      } else {
        pos = closeIdx + 1;
      }
      continue;
    }

    // Closing tag: </tag>
    if (nextCode === 47) {
      // '/'
      let cursor = pos + 2;
      while (cursor < len && isHtmlWhitespace(html.charCodeAt(cursor))) {
        cursor += 1;
      }
      const nameStart = cursor;
      while (cursor < len && isTagNameChar(html.charCodeAt(cursor))) {
        cursor += 1;
      }
      const tagName = html.slice(nameStart, cursor).toLowerCase();
      const closeIdx = html.indexOf('>', cursor);
      pos = closeIdx === -1 ? len : closeIdx + 1;
      if (tagName.length > 0) {
        tokens.push({ kind: 'close', tag: tagName });
      }
      continue;
    }

    // Opening tag: <tag ...>
    let cursor = pos + 1;
    const nameStart = cursor;
    while (cursor < len && isTagNameChar(html.charCodeAt(cursor))) {
      cursor += 1;
    }
    if (cursor === nameStart) {
      tokens.push({ kind: 'text', text: '<' });
      pos += 1;
      continue;
    }

    const tagName = html.slice(nameStart, cursor).toLowerCase();
    const attrs: Record<string, string> = {};
    let selfClosing = false;

    while (cursor < len) {
      while (cursor < len && isHtmlWhitespace(html.charCodeAt(cursor))) {
        cursor += 1;
      }
      if (cursor >= len) {
        break;
      }
      const code = html.charCodeAt(cursor);
      if (code === 62) {
        // '>'
        cursor += 1;
        break;
      }
      if (code === 47) {
        // '/'
        if (cursor + 1 < len && html.charCodeAt(cursor + 1) === 62) {
          selfClosing = true;
          cursor += 2;
          break;
        }
        cursor += 1;
        continue;
      }

      const attrNameStart = cursor;
      while (
        cursor < len &&
        !isHtmlWhitespace(html.charCodeAt(cursor)) &&
        html.charCodeAt(cursor) !== 61 && // '='
        html.charCodeAt(cursor) !== 62 && // '>'
        html.charCodeAt(cursor) !== 47 // '/'
      ) {
        cursor += 1;
      }
      const attrName = html.slice(attrNameStart, cursor).toLowerCase();

      while (cursor < len && isHtmlWhitespace(html.charCodeAt(cursor))) {
        cursor += 1;
      }

      let attrValue = '';
      if (cursor < len && html.charCodeAt(cursor) === 61) {
        // '='
        cursor += 1;
        while (cursor < len && isHtmlWhitespace(html.charCodeAt(cursor))) {
          cursor += 1;
        }
        if (cursor < len) {
          const quote = html.charCodeAt(cursor);
          if (quote === 34 || quote === 39) {
            // '"' or "'"
            cursor += 1;
            const valStart = cursor;
            while (cursor < len && html.charCodeAt(cursor) !== quote) {
              cursor += 1;
            }
            attrValue = unescapeHtml(html.slice(valStart, cursor));
            if (cursor < len) {
              cursor += 1;
            }
          } else {
            const valStart = cursor;
            while (
              cursor < len &&
              !isHtmlWhitespace(html.charCodeAt(cursor)) &&
              html.charCodeAt(cursor) !== 62
            ) {
              cursor += 1;
            }
            attrValue = unescapeHtml(html.slice(valStart, cursor));
          }
        }
      }

      if (attrName.length > 0 && !(attrName in attrs)) {
        attrs[attrName] = attrValue;
      }
    }

    if (VOID_HTML_TAGS.has(tagName)) {
      selfClosing = true;
    }

    tokens.push({ kind: 'open', tag: tagName, attrs, selfClosing });
    pos = cursor;
  }

  return tokens;
}

function isHiddenHtmlElement(attrs: Record<string, string>): boolean {
  if ('hidden' in attrs) {
    return true;
  }
  const style = attrs['style'];
  if (style !== undefined && HIDDEN_STYLE_REGEX.test(style)) {
    return true;
  }
  return false;
}

function parsePixelDimension(
  attrValue: string | undefined,
  styleValue: string | undefined,
  stylePattern: RegExp,
): number | null {
  if (attrValue !== undefined) {
    const match = NUMERIC_ATTR_REGEX.exec(attrValue);
    if (match) {
      return Number.parseFloat(match[1]!);
    }
  }
  if (styleValue !== undefined) {
    const styleMatch = stylePattern.exec(styleValue);
    if (styleMatch) {
      return Number.parseFloat(styleMatch[1]!);
    }
  }
  return null;
}

function isTrackingPixelImage(attrs: Record<string, string>): boolean {
  const style = attrs['style'];
  const width = parsePixelDimension(attrs['width'], style, STYLE_WIDTH_REGEX);
  const height = parsePixelDimension(attrs['height'], style, STYLE_HEIGHT_REGEX);
  return (width !== null && width <= 1) || (height !== null && height <= 1);
}

type PastedImageClassification =
  | 'ignore'
  | 'unsafe'
  | 'data-uri'
  | 'remote-url'
  | 'unsupported';

function classifyPastedImageSrc(src: string): PastedImageClassification {
  const trimmed = src.trim();
  if (trimmed.length === 0) {
    return 'ignore';
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:')) {
    return 'unsafe';
  }
  if (lower.startsWith('data:')) {
    return RASTER_DATA_URI_REGEX.test(trimmed) ? 'data-uri' : 'unsafe';
  }
  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return 'remote-url';
  }
  return 'unsupported';
}

function normalizeHtmlInlineText(
  raw: string,
  preformatted: boolean,
  singleLine: boolean,
): string {
  const replaced = raw.replace(/\u00A0/g, ' ');
  if (preformatted) {
    const trimmedEdges = replaced.replace(/^\n+|\n+$/g, '');
    return trimmedEdges.trim().length === 0 ? '' : trimmedEdges;
  }

  const lines = replaced
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim());

  let start = 0;
  while (start < lines.length && lines[start]!.length === 0) {
    start += 1;
  }
  let end = lines.length - 1;
  while (end >= start && lines[end]!.length === 0) {
    end -= 1;
  }
  if (start > end) {
    return '';
  }

  const sliced = lines.slice(start, end + 1);
  if (singleLine) {
    return sliced
      .filter((line) => line.length > 0)
      .join(' ')
      .replace(/[ ]+/g, ' ')
      .trim();
  }
  return sliced.join('\n');
}

interface HtmlStyleState {
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly strikethrough: boolean;
}

const EMPTY_HTML_STYLE_STATE: HtmlStyleState = Object.freeze({
  bold: false,
  italic: false,
  underline: false,
  strikethrough: false,
});

interface StyledHtmlRun {
  readonly text: string;
  readonly styles: readonly InlineTextStyle[];
}

function htmlStyleStateToList(state: HtmlStyleState): readonly InlineTextStyle[] {
  if (!state.bold && !state.italic && !state.underline && !state.strikethrough) {
    return Object.freeze([]);
  }
  const styles: InlineTextStyle[] = [];
  if (state.bold) {
    styles.push('bold');
  }
  if (state.italic) {
    styles.push('italic');
  }
  if (state.underline) {
    styles.push('underline');
  }
  if (state.strikethrough) {
    styles.push('strikethrough');
  }
  return Object.freeze(styles);
}

function computeNextHtmlStyleState(
  parent: HtmlStyleState,
  tag: string,
  attrs: Record<string, string>,
): HtmlStyleState {
  let bold = parent.bold;
  let italic = parent.italic;
  let underline = parent.underline;
  let strikethrough = parent.strikethrough;

  switch (tag) {
    case 'b':
    case 'strong':
      bold = true;
      break;
    case 'i':
    case 'em':
      italic = true;
      break;
    case 'u':
    case 'ins':
      underline = true;
      break;
    case 's':
    case 'del':
    case 'strike':
      strikethrough = true;
      break;
    default:
      break;
  }

  const rawStyle = attrs['style'];
  if (rawStyle !== undefined && rawStyle.length > 0) {
    for (const declaration of rawStyle.split(';')) {
      const colonIdx = declaration.indexOf(':');
      if (colonIdx === -1) {
        continue;
      }
      const prop = declaration.slice(0, colonIdx).trim().toLowerCase();
      const rawVal = declaration
        .slice(colonIdx + 1)
        .replace(/!important\b/gi, '')
        .trim()
        .toLowerCase();
      if (rawVal.length === 0) {
        continue;
      }

      if (prop === 'font-weight') {
        if (rawVal === 'bold' || rawVal === 'bolder') {
          bold = true;
        } else if (rawVal === 'normal' || rawVal === 'lighter') {
          bold = false;
        } else {
          const weight = Number.parseInt(rawVal, 10);
          if (!Number.isNaN(weight)) {
            if (weight >= 600) {
              bold = true;
            } else if (weight > 0 && weight <= 500) {
              bold = false;
            }
          }
        }
      } else if (prop === 'font-style') {
        if (rawVal === 'italic' || rawVal === 'oblique' || rawVal.startsWith('oblique ')) {
          italic = true;
        } else if (rawVal === 'normal') {
          italic = false;
        }
      } else if (prop === 'text-decoration' || prop === 'text-decoration-line') {
        const tokens = rawVal.split(/\s+/);
        if (tokens.includes('none')) {
          underline = false;
          strikethrough = false;
        } else {
          if (tokens.includes('underline')) {
            underline = true;
          }
          if (tokens.includes('line-through')) {
            strikethrough = true;
          }
        }
      }
    }
  }

  return Object.freeze({ bold, italic, underline, strikethrough });
}

function isCollapsibleInlineSpace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v';
}

function normalizeHtmlInlineRuns(
  runs: readonly StyledHtmlRun[],
  preformatted: boolean,
): { readonly text: string; readonly marks: readonly TextMark[] } {
  if (runs.length === 0) {
    return { text: '', marks: Object.freeze([]) };
  }

  const chars: string[] = [];
  const charStyles: Array<readonly InlineTextStyle[]> = [];

  for (const run of runs) {
    for (let i = 0; i < run.text.length; i += 1) {
      const ch = run.text[i]!;
      chars.push(ch === '\u00A0' ? ' ' : ch);
      charStyles.push(run.styles);
    }
  }

  if (chars.length === 0) {
    return { text: '', marks: Object.freeze([]) };
  }

  const buildResultFromSlice = (
    outChars: string[],
    outStyles: Array<readonly InlineTextStyle[]>,
  ): { readonly text: string; readonly marks: readonly TextMark[] } => {
    const text = outChars.join('');
    const rawMarks: TextMark[] = [];
    for (let i = 0; i < outStyles.length; i += 1) {
      const styles = outStyles[i]!;
      if (styles.length > 0) {
        rawMarks.push({ start: i, end: i + 1, styles });
      }
    }
    return {
      text,
      marks: normalizeTextMarks(text.length, rawMarks),
    };
  };

  if (preformatted) {
    let start = 0;
    while (start < chars.length && chars[start] === '\n') {
      start += 1;
    }
    let end = chars.length;
    while (end > start && chars[end - 1] === '\n') {
      end -= 1;
    }
    const slicedChars = chars.slice(start, end);
    if (slicedChars.join('').trim().length === 0) {
      return { text: '', marks: Object.freeze([]) };
    }
    return buildResultFromSlice(slicedChars, charStyles.slice(start, end));
  }

  interface NormalizedLine {
    readonly chars: string[];
    readonly styles: Array<readonly InlineTextStyle[]>;
    readonly newlineStyle: readonly InlineTextStyle[];
  }

  const lines: NormalizedLine[] = [];
  let lineChars: string[] = [];
  let lineStyles: Array<readonly InlineTextStyle[]> = [];

  const finalizeLine = (newlineStyle: readonly InlineTextStyle[]): void => {
    const collapsedChars: string[] = [];
    const collapsedStyles: Array<readonly InlineTextStyle[]> = [];
    let inSpace = false;

    for (let i = 0; i < lineChars.length; i += 1) {
      const ch = lineChars[i]!;
      const st = lineStyles[i]!;
      if (isCollapsibleInlineSpace(ch)) {
        if (!inSpace) {
          collapsedChars.push(' ');
          collapsedStyles.push(st);
          inSpace = true;
        }
      } else {
        collapsedChars.push(ch);
        collapsedStyles.push(st);
        inSpace = false;
      }
    }

    let trimStart = 0;
    while (
      trimStart < collapsedChars.length &&
      collapsedChars[trimStart] === ' '
    ) {
      trimStart += 1;
    }
    let trimEnd = collapsedChars.length;
    while (trimEnd > trimStart && collapsedChars[trimEnd - 1] === ' ') {
      trimEnd -= 1;
    }

    lines.push({
      chars: collapsedChars.slice(trimStart, trimEnd),
      styles: collapsedStyles.slice(trimStart, trimEnd),
      newlineStyle,
    });
    lineChars = [];
    lineStyles = [];
  };

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i]!;
    if (ch === '\n') {
      finalizeLine(charStyles[i]!);
    } else {
      lineChars.push(ch);
      lineStyles.push(charStyles[i]!);
    }
  }
  finalizeLine(Object.freeze([]));

  let firstNonEmpty = 0;
  while (
    firstNonEmpty < lines.length &&
    lines[firstNonEmpty]!.chars.length === 0
  ) {
    firstNonEmpty += 1;
  }
  let lastNonEmpty = lines.length - 1;
  while (
    lastNonEmpty >= firstNonEmpty &&
    lines[lastNonEmpty]!.chars.length === 0
  ) {
    lastNonEmpty -= 1;
  }
  if (firstNonEmpty > lastNonEmpty) {
    return { text: '', marks: Object.freeze([]) };
  }

  const outChars: string[] = [];
  const outStyles: Array<readonly InlineTextStyle[]> = [];
  for (let i = firstNonEmpty; i <= lastNonEmpty; i += 1) {
    const line = lines[i]!;
    if (i > firstNonEmpty) {
      outChars.push('\n');
      outStyles.push(lines[i - 1]!.newlineStyle);
    }
    for (let j = 0; j < line.chars.length; j += 1) {
      outChars.push(line.chars[j]!);
      outStyles.push(line.styles[j]!);
    }
  }

  return buildResultFromSlice(outChars, outStyles);
}

export function parseHtmlToBlocks(
  rawHtml: string,
  options?: ParseHtmlOptions,
): ParseHtmlResult {
  const maxBlocks = Math.max(1, options?.maxBlocks ?? DEFAULT_MAX_PASTED_BLOCKS);
  const allowDataUriImageUpload = options?.allowDataUriImageUpload ?? false;
  const allowRemoteImageImport = options?.allowRemoteImageImport ?? false;

  if (typeof rawHtml !== 'string' || rawHtml.length === 0) {
    return Object.freeze({
      blocks: Object.freeze([]),
      pendingImages: Object.freeze([]),
      skippedImageCount: 0,
      truncated: false,
      fromEditorFragment: false,
      hasStructuredHtml: false,
    });
  }

  // Priority 1: Lossless d-editor clipboard fragment embedded in HTML
  const fragment = extractClipboardFragmentFromHtml(rawHtml);
  if (fragment !== null) {
    const truncated = fragment.blocks.length > maxBlocks;
    const finalBlocks = truncated
      ? fragment.blocks.slice(0, maxBlocks)
      : fragment.blocks;
    return Object.freeze({
      blocks: Object.freeze(finalBlocks),
      pendingImages: Object.freeze([]),
      skippedImageCount: 0,
      truncated,
      fromEditorFragment: true,
      hasStructuredHtml: true,
    });
  }

  const normalizedHtml = normalizeClipboardText(rawHtml);
  const fragmentSliced = sliceHtmlFragmentMarkers(normalizedHtml);
  const cleaned = fragmentSliced
    .replace(IGNORED_SUBTREE_REGEX, '')
    .replace(HTML_COMMENT_REGEX, '');
  const tokens = tokenizeHtml(cleaned);

  const allBlocks: EditorBlock[] = [];
  const pendingImages: PendingPastedImage[] = [];
  let skippedImageCount = 0;
  let hasStructuredHtml = false;

  const hiddenStack: string[] = [];
  const styleStack: Array<{ readonly tag: string; readonly state: HtmlStyleState }> = [];
  let preDepth = 0;
  let activeHeadingLevel: HeadingLevel | null = null;
  let headingBuffer = '';
  let inlineRuns: StyledHtmlRun[] = [];
  let inlinePreformatted = false;

  const currentStyleState = (): HtmlStyleState =>
    styleStack.length > 0
      ? styleStack[styleStack.length - 1]!.state
      : EMPTY_HTML_STYLE_STATE;

  const currentInlineStyles = (): readonly InlineTextStyle[] =>
    htmlStyleStateToList(currentStyleState());

  const listStack: Array<{ ordered: boolean; counter: number }> = [];
  let listLines: string[] = [];
  let inListItem = false;
  let listItemPrefix = '';
  let listItemBuffer = '';

  let tableDepth = 0;
  let tableRows: string[][] = [];
  let inTableRow = false;
  let currentTableRow: string[] = [];
  let inTableCell = false;
  let tableCellBuffer = '';

  let inFigure = false;
  let figureImage: {
    kind: PendingPastedImageKind;
    source: string;
    alt: string;
  } | null = null;
  let figureImageSkipped = false;
  let inFigcaption = false;
  let figcaptionRuns: StyledHtmlRun[] = [];

  const pushTextBlock = (text: string, marks?: readonly TextMark[]): void => {
    if (text.length === 0) {
      return;
    }
    if (marks && marks.length > 0) {
      hasStructuredHtml = true;
    }
    allBlocks.push(createTextBlock(`paste_${allBlocks.length + 1}`, text, marks));
  };

  const pushHeadingBlock = (level: HeadingLevel, text: string): void => {
    if (text.length === 0) {
      return;
    }
    allBlocks.push(
      createHeadingBlock(`paste_${allBlocks.length + 1}`, level, text),
    );
  };

  const pushPendingImageBlock = (
    kind: PendingPastedImageKind,
    source: string,
    alt: string,
    caption?: string,
    captionMarks?: readonly TextMark[],
  ): void => {
    const blockIndex = allBlocks.length;
    const normalizedCaption =
      caption !== undefined && caption.length > 0 ? caption : undefined;
    allBlocks.push(
      createImageBlock(
        `paste_${blockIndex + 1}`,
        '',
        alt,
        normalizedCaption,
        normalizedCaption !== undefined ? captionMarks : undefined,
      ),
    );
    pendingImages.push(
      Object.freeze(
        normalizedCaption !== undefined
          ? { blockIndex, kind, source, alt, caption: normalizedCaption }
          : { blockIndex, kind, source, alt },
      ),
    );
  };

  const flushInlineBuffer = (): void => {
    const normalized = normalizeHtmlInlineRuns(inlineRuns, inlinePreformatted);
    inlineRuns = [];
    inlinePreformatted = preDepth > 0;
    pushTextBlock(normalized.text, normalized.marks);
  };

  const flushHeading = (): void => {
    if (activeHeadingLevel === null) {
      return;
    }
    const text = normalizeHtmlInlineText(headingBuffer, false, true);
    const level = activeHeadingLevel;
    headingBuffer = '';
    activeHeadingLevel = null;
    pushHeadingBlock(level, text);
  };

  const flushListItem = (): void => {
    if (!inListItem) {
      return;
    }
    const text = normalizeHtmlInlineText(listItemBuffer, false, false);
    listItemBuffer = '';
    if (text.length > 0) {
      listLines.push(`${listItemPrefix}${text}`);
    }
  };

  const flushListLines = (): void => {
    flushListItem();
    if (listLines.length > 0) {
      pushTextBlock(listLines.join('\n'));
      listLines = [];
    }
  };

  const flushTableCell = (): void => {
    if (!inTableCell) {
      return;
    }
    const text = normalizeHtmlInlineText(tableCellBuffer, false, true);
    tableCellBuffer = '';
    inTableCell = false;
    currentTableRow.push(text);
  };

  const flushTableRow = (): void => {
    flushTableCell();
    if (!inTableRow) {
      return;
    }
    inTableRow = false;
    if (currentTableRow.some((cell) => cell.length > 0)) {
      tableRows.push(currentTableRow);
    }
    currentTableRow = [];
  };

  const flushTable = (): void => {
    flushTableRow();
    if (tableRows.length > 0) {
      const formatted = tableRows.map((row) => row.join(' | ')).join('\n');
      pushTextBlock(formatted);
      tableRows = [];
    }
  };

  const flushFigure = (): void => {
    if (!inFigure) {
      return;
    }
    const normalizedCaption = normalizeHtmlInlineRuns(figcaptionRuns, false);
    if (figureImage !== null) {
      pushPendingImageBlock(
        figureImage.kind,
        figureImage.source,
        figureImage.alt,
        normalizedCaption.text.length > 0 ? normalizedCaption.text : undefined,
        normalizedCaption.text.length > 0 ? normalizedCaption.marks : undefined,
      );
    } else if (!figureImageSkipped && normalizedCaption.text.length > 0) {
      pushTextBlock(normalizedCaption.text, normalizedCaption.marks);
    }
    inFigure = false;
    figureImage = null;
    figureImageSkipped = false;
    inFigcaption = false;
    figcaptionRuns = [];
  };

  const handleImageTag = (attrs: Record<string, string>): void => {
    if (isTrackingPixelImage(attrs)) {
      return;
    }
    hasStructuredHtml = true;
    const rawSrc = attrs['src'] ?? '';
    const classification = classifyPastedImageSrc(rawSrc);
    if (classification === 'ignore' || classification === 'unsafe') {
      return;
    }

    const allowedKind: PendingPastedImageKind | null =
      classification === 'data-uri'
        ? allowDataUriImageUpload
          ? 'data-uri'
          : null
        : classification === 'remote-url'
          ? allowRemoteImageImport
            ? 'remote-url'
            : null
          : null;

    const alt = normalizeHtmlInlineText(attrs['alt'] ?? '', false, true);
    const trimmedSrc = rawSrc.trim();

    if (inFigure) {
      if (allowedKind !== null) {
        if (figureImage !== null) {
          pushPendingImageBlock(
            figureImage.kind,
            figureImage.source,
            figureImage.alt,
          );
        }
        figureImage = { kind: allowedKind, source: trimmedSrc, alt };
      } else {
        skippedImageCount += 1;
        figureImageSkipped = true;
      }
      return;
    }

    if (allowedKind === null) {
      skippedImageCount += 1;
      return;
    }

    if (tableDepth > 0) {
      flushTable();
    } else if (listStack.length > 0) {
      flushListLines();
      inListItem = false;
    } else if (activeHeadingLevel !== null) {
      flushHeading();
    } else {
      flushInlineBuffer();
    }
    pushPendingImageBlock(allowedKind, trimmedSrc, alt);
  };

  for (const token of tokens) {
    if (hiddenStack.length > 0) {
      if (token.kind === 'open' && !token.selfClosing) {
        hiddenStack.push(token.tag);
      } else if (token.kind === 'close') {
        const idx = hiddenStack.lastIndexOf(token.tag);
        if (idx !== -1) {
          hiddenStack.splice(idx);
        }
      }
      continue;
    }

    if (token.kind === 'text') {
      const decoded = unescapeHtml(token.text);
      const chunk =
        preDepth > 0 ? decoded : decoded.replace(/[\r\n\t\f ]+/g, ' ');
      if (inFigcaption) {
        figcaptionRuns.push({ text: chunk, styles: currentInlineStyles() });
      } else if (inFigure) {
        // Ignore raw whitespace between <img> and <figcaption> inside <figure>
      } else if (inTableCell) {
        tableCellBuffer += chunk;
      } else if (tableDepth > 0) {
        // Ignore inter-cell whitespace inside <table>
      } else if (activeHeadingLevel !== null) {
        headingBuffer += chunk;
      } else if (inListItem) {
        listItemBuffer += chunk;
      } else if (listStack.length > 0) {
        // Ignore inter-<li> whitespace inside <ul>/<ol>
      } else {
        if (inlineRuns.length === 0) {
          inlinePreformatted = preDepth > 0;
        }
        inlineRuns.push({ text: chunk, styles: currentInlineStyles() });
      }
      continue;
    }

    if (token.kind === 'open') {
      const { tag, attrs, selfClosing } = token;

      if (isHiddenHtmlElement(attrs)) {
        if (!selfClosing) {
          hiddenStack.push(tag);
        }
        continue;
      }

      if (!selfClosing) {
        styleStack.push({
          tag,
          state: computeNextHtmlStyleState(currentStyleState(), tag, attrs),
        });
      }

      if ('data-d-editor-viewer-block' in attrs) {
        hasStructuredHtml = true;
      }

      if (tag === 'br') {
        if (inFigcaption) {
          figcaptionRuns.push({ text: '\n', styles: currentInlineStyles() });
        } else if (inTableCell) {
          tableCellBuffer += ' ';
        } else if (activeHeadingLevel !== null) {
          headingBuffer += ' ';
        } else if (inListItem) {
          listItemBuffer += '\n';
        } else {
          inlineRuns.push({ text: '\n', styles: currentInlineStyles() });
        }
        continue;
      }

      if (tag === 'hr') {
        flushHeading();
        flushInlineBuffer();
        continue;
      }

      if (tag === 'img') {
        handleImageTag(attrs);
        continue;
      }

      if (tag === 'figure') {
        hasStructuredHtml = true;
        flushHeading();
        flushInlineBuffer();
        flushListLines();
        if (inFigure) {
          flushFigure();
        }
        inFigure = true;
        figureImage = null;
        figureImageSkipped = false;
        inFigcaption = false;
        figcaptionRuns = [];
        continue;
      }

      if (tag === 'figcaption') {
        if (inFigure) {
          inFigcaption = true;
        } else {
          flushInlineBuffer();
        }
        continue;
      }

      if (tag === 'table') {
        hasStructuredHtml = true;
        if (tableDepth === 0) {
          flushHeading();
          flushInlineBuffer();
          flushListLines();
          tableRows = [];
        }
        tableDepth += 1;
        continue;
      }

      if (tag === 'tr' && tableDepth > 0) {
        flushTableRow();
        inTableRow = true;
        currentTableRow = [];
        continue;
      }

      if ((tag === 'td' || tag === 'th') && tableDepth > 0) {
        if (!inTableRow) {
          inTableRow = true;
          currentTableRow = [];
        }
        flushTableCell();
        inTableCell = true;
        tableCellBuffer = '';
        continue;
      }

      if (tag === 'ul' || tag === 'ol') {
        hasStructuredHtml = true;
        if (listStack.length === 0) {
          flushHeading();
          flushInlineBuffer();
          listLines = [];
        } else if (inListItem) {
          flushListItem();
          inListItem = false;
        }
        const startAttr = attrs['start'];
        const parsedStart =
          tag === 'ol' && startAttr !== undefined
            ? Number.parseInt(startAttr, 10)
            : Number.NaN;
        const initialCounter =
          !Number.isNaN(parsedStart) && parsedStart > 0 ? parsedStart - 1 : 0;
        listStack.push({ ordered: tag === 'ol', counter: initialCounter });
        continue;
      }

      if (tag === 'li') {
        hasStructuredHtml = true;
        if (listStack.length === 0) {
          flushHeading();
          flushInlineBuffer();
          listStack.push({ ordered: false, counter: 0 });
          listLines = [];
        } else if (inListItem) {
          flushListItem();
        }
        const top = listStack[listStack.length - 1]!;
        top.counter += 1;
        const indent = '  '.repeat(listStack.length - 1);
        listItemPrefix = top.ordered ? `${indent}${top.counter}. ` : `${indent}\u2022 `;
        inListItem = true;
        listItemBuffer = '';
        continue;
      }

      const headingLevel = HEADING_TAGS[tag];
      if (headingLevel !== undefined && tableDepth === 0 && !inFigure) {
        hasStructuredHtml = true;
        flushListLines();
        inListItem = false;
        flushHeading();
        flushInlineBuffer();
        activeHeadingLevel = headingLevel;
        headingBuffer = '';
        continue;
      }

      if (tag === 'pre') {
        if (inTableCell || inListItem || inFigcaption) {
          preDepth += 1;
          continue;
        }
        flushHeading();
        flushInlineBuffer();
        preDepth += 1;
        inlinePreformatted = true;
        continue;
      }

      if (tag === 'blockquote') {
        hasStructuredHtml = true;
      }

      if (BLOCK_CONTAINER_TAGS.has(tag)) {
        if (inTableCell) {
          if (tableCellBuffer.trim().length > 0) {
            tableCellBuffer += ' ';
          }
          continue;
        }
        if (inListItem) {
          if (listItemBuffer.trim().length > 0) {
            listItemBuffer += '\n';
          }
          continue;
        }
        if (inFigcaption) {
          if (figcaptionRuns.some((run) => run.text.trim().length > 0)) {
            figcaptionRuns.push({ text: '\n', styles: currentInlineStyles() });
          }
          continue;
        }
        if (inFigure) {
          continue;
        }
        flushHeading();
        flushInlineBuffer();
      }
      continue;
    }

    // Closing tag
    const { tag } = token;

    for (let i = styleStack.length - 1; i >= 0; i -= 1) {
      if (styleStack[i]!.tag === tag) {
        styleStack.splice(i);
        break;
      }
    }

    if (tag === 'figure') {
      flushFigure();
      continue;
    }

    if (tag === 'figcaption') {
      inFigcaption = false;
      continue;
    }

    if (tag === 'table' && tableDepth > 0) {
      tableDepth -= 1;
      if (tableDepth === 0) {
        flushTable();
      }
      continue;
    }

    if (tag === 'tr' && tableDepth > 0) {
      flushTableRow();
      continue;
    }

    if ((tag === 'td' || tag === 'th') && tableDepth > 0) {
      flushTableCell();
      continue;
    }

    if (tag === 'li') {
      flushListItem();
      inListItem = false;
      continue;
    }

    if ((tag === 'ul' || tag === 'ol') && listStack.length > 0) {
      flushListItem();
      inListItem = false;
      listStack.pop();
      if (listStack.length === 0) {
        flushListLines();
      }
      continue;
    }

    if (HEADING_TAGS[tag] !== undefined && activeHeadingLevel !== null) {
      flushHeading();
      continue;
    }

    if (tag === 'pre' && preDepth > 0) {
      if (!inTableCell && !inListItem && !inFigcaption) {
        flushInlineBuffer();
      }
      preDepth -= 1;
      inlinePreformatted = preDepth > 0;
      continue;
    }

    if (BLOCK_CONTAINER_TAGS.has(tag)) {
      if (!inTableCell && !inListItem && !inFigcaption && !inFigure) {
        flushInlineBuffer();
      }
    }
  }

  flushFigure();
  flushTable();
  flushListLines();
  flushHeading();
  flushInlineBuffer();

  const truncated = allBlocks.length > maxBlocks;
  const finalBlocks = truncated ? allBlocks.slice(0, maxBlocks) : allBlocks;
  const finalPending = pendingImages.filter(
    (entry) => entry.blockIndex < finalBlocks.length,
  );

  return Object.freeze({
    blocks: Object.freeze(finalBlocks),
    pendingImages: Object.freeze(finalPending),
    skippedImageCount,
    truncated,
    fromEditorFragment: false,
    hasStructuredHtml,
  });
}
