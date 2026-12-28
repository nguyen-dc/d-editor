import { createElement, type ReactNode } from 'react';
import {
  renderInlineMarksHtml,
  splitTextWithMarks,
  type InlineTextStyle,
  type TextMark,
} from '../core/index.js';

export interface DomSelectionOffsets {
  readonly start: number;
  readonly end: number;
}

export interface SelectionAnchorRect {
  readonly centerX: number;
  readonly top: number;
  readonly containerWidth: number;
}

export interface InlineFormatShortcutEventLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

const BLOCK_WRAPPER_TAGS = new Set(['DIV', 'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);

/**
 * Renders canonical `(text, marks)` to deterministic innerHTML for a
 * `contentEditable` Plain text block. Appends a non-semantic sentinel `<br>`
 * when `text` ends with `\n` so browsers render the trailing empty line.
 */
export function renderMarksToEditableHtml(
  text: string,
  marks?: readonly TextMark[],
): string {
  if (text.length === 0) {
    return '';
  }
  const baseHtml = renderInlineMarksHtml(text, marks);
  return text.endsWith('\n')
    ? `${baseHtml}<br data-d-editor-sentinel="true">`
    : baseHtml;
}

/**
 * Renders formatted Plain text segments as semantic React elements
 * (`<strong>`, `<em>`, `<u>`, `<s>`) for the SSR-safe read-only viewer.
 */
export function renderReadOnlySegments(
  text: string,
  marks?: readonly TextMark[],
): ReactNode {
  if (!marks || marks.length === 0 || text.length === 0) {
    return text;
  }
  const segments = splitTextWithMarks(text, marks);
  return segments.map((segment) => {
    let node: ReactNode = segment.text;
    if (segment.styles.includes('strikethrough')) {
      node = createElement('s', { key: `s-${segment.start}` }, node);
    }
    if (segment.styles.includes('underline')) {
      node = createElement('u', { key: `u-${segment.start}` }, node);
    }
    if (segment.styles.includes('italic')) {
      node = createElement('em', { key: `em-${segment.start}` }, node);
    }
    if (segment.styles.includes('bold')) {
      node = createElement('strong', { key: `strong-${segment.start}` }, node);
    }
    return segment.styles.length === 0
      ? segment.text
      : createElement('span', { key: `seg-${segment.start}-${segment.end}` }, node);
  });
}

function isSentinelBr(node: Node): boolean {
  return (
    node.nodeType === 1 &&
    (node as Element).tagName === 'BR' &&
    (node as Element).hasAttribute('data-d-editor-sentinel')
  );
}

/**
 * Extracts canonical `\n`-delimited plain text from a `contentEditable`
 * Plain text root, normalizing browser-inserted `<br>` and NBSP characters.
 */
export function extractPlainTextFromEditable(root: HTMLElement): string {
  // Browsers frequently leave a single empty <br> inside an empty contentEditable.
  if (
    root.childNodes.length === 1 &&
    root.firstChild?.nodeType === 1 &&
    (root.firstChild as Element).tagName === 'BR'
  ) {
    return '';
  }

  let out = '';

  const walk = (parent: Node): void => {
    const children = parent.childNodes;
    for (let i = 0; i < children.length; i += 1) {
      const child = children[i]!;
      if (child.nodeType === 3) {
        const raw = (child.nodeValue ?? '')
          .replace(/\r\n?/g, '\n')
          .replace(/\u00A0/g, ' ');
        out += raw;
      } else if (child.nodeType === 1) {
        const el = child as Element;
        const tag = el.tagName;
        if (tag === 'BR') {
          if (!isSentinelBr(el)) {
            out += '\n';
          }
          continue;
        }
        if (BLOCK_WRAPPER_TAGS.has(tag)) {
          if (out.length > 0 && !out.endsWith('\n')) {
            out += '\n';
          }
          // Skip a single empty placeholder <br> inside a browser-created block div
          if (
            el.childNodes.length === 1 &&
            el.firstChild?.nodeType === 1 &&
            (el.firstChild as Element).tagName === 'BR'
          ) {
            out += '\n';
            continue;
          }
          walk(el);
          continue;
        }
        walk(el);
      }
    }
  };

  walk(root);
  return out;
}

function measureOffsetToBoundary(
  root: HTMLElement,
  targetNode: Node,
  targetOffset: number,
): number {
  if (
    root.childNodes.length === 1 &&
    root.firstChild?.nodeType === 1 &&
    (root.firstChild as Element).tagName === 'BR'
  ) {
    return 0;
  }

  let total = 0;
  let found = false;

  const walk = (node: Node): void => {
    if (found) {
      return;
    }

    if (node === targetNode) {
      if (node.nodeType === 3) {
        const textVal = (node.nodeValue ?? '').replace(/\r\n?/g, '\n');
        total += Math.min(targetOffset, textVal.length);
        found = true;
        return;
      }
      const children = node.childNodes;
      const limit = Math.min(targetOffset, children.length);
      for (let i = 0; i < limit; i += 1) {
        walkSubtreeCount(children[i]!);
      }
      found = true;
      return;
    }

    if (node.nodeType === 3) {
      const textVal = (node.nodeValue ?? '').replace(/\r\n?/g, '\n');
      total += textVal.length;
      return;
    }

    if (node.nodeType === 1) {
      const el = node as Element;
      const tag = el.tagName;
      if (tag === 'BR') {
        if (!isSentinelBr(el)) {
          total += 1;
        }
        return;
      }
      if (el !== root && BLOCK_WRAPPER_TAGS.has(tag) && total > 0) {
        total += 1;
      }
      const children = el.childNodes;
      for (let i = 0; i < children.length; i += 1) {
        walk(children[i]!);
        if (found) {
          return;
        }
      }
    }
  };

  const walkSubtreeCount = (node: Node): void => {
    if (node.nodeType === 3) {
      const textVal = (node.nodeValue ?? '').replace(/\r\n?/g, '\n');
      total += textVal.length;
      return;
    }
    if (node.nodeType === 1) {
      const el = node as Element;
      const tag = el.tagName;
      if (tag === 'BR') {
        if (!isSentinelBr(el)) {
          total += 1;
        }
        return;
      }
      if (el !== root && BLOCK_WRAPPER_TAGS.has(tag) && total > 0) {
        total += 1;
      }
      for (let i = 0; i < el.childNodes.length; i += 1) {
        walkSubtreeCount(el.childNodes[i]!);
      }
    }
  };

  walk(root);
  return total;
}

/**
 * Reads the current browser `Selection` inside `root` as canonical UTF-16
 * `[start, end]` offsets (always ordered `start <= end`).
 */
export function getDomSelectionOffsets(root: HTMLElement): DomSelectionOffsets {
  if (typeof window === 'undefined') {
    return { start: 0, end: 0 };
  }
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    const len = extractPlainTextFromEditable(root).length;
    return { start: len, end: len };
  }

  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
    const len = extractPlainTextFromEditable(root).length;
    return { start: len, end: len };
  }

  const start = measureOffsetToBoundary(
    root,
    range.startContainer,
    range.startOffset,
  );
  const end = range.collapsed
    ? start
    : measureOffsetToBoundary(root, range.endContainer, range.endOffset);

  return start <= end ? { start, end } : { start: end, end: start };
}

/**
 * Computes the anchor coordinates for a floating formatting bar positioned
 * centered directly above the top line of a non-collapsed DOM text selection,
 * relative to `container`. Returns `null` when selection is collapsed or
 * outside `root`.
 */
export function getDomSelectionAnchorRect(
  root: HTMLElement,
  container: HTMLElement,
): SelectionAnchorRect | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return null;
  }
  const range = selection.getRangeAt(0);
  if (
    range.collapsed ||
    !root.contains(range.startContainer) ||
    !root.contains(range.endContainer)
  ) {
    return null;
  }

  const containerRect = container.getBoundingClientRect();
  const rawRects = Array.from(range.getClientRects()).filter(
    (rect) => rect.width > 0 || rect.height > 0,
  );

  if (rawRects.length === 0) {
    const fallback = range.getBoundingClientRect();
    if (fallback.width === 0 && fallback.height === 0) {
      return null;
    }
    return {
      centerX: (fallback.left + fallback.right) / 2 - containerRect.left,
      top: fallback.top - containerRect.top,
      containerWidth: containerRect.width,
    };
  }

  let minTop = rawRects[0]!.top;
  for (const rect of rawRects) {
    if (rect.top < minTop) {
      minTop = rect.top;
    }
  }

  let minLeft = Number.POSITIVE_INFINITY;
  let maxRight = Number.NEGATIVE_INFINITY;
  for (const rect of rawRects) {
    if (Math.abs(rect.top - minTop) <= 4) {
      if (rect.left < minLeft) {
        minLeft = rect.left;
      }
      if (rect.right > maxRight) {
        maxRight = rect.right;
      }
    }
  }

  return {
    centerX: (minLeft + maxRight) / 2 - containerRect.left,
    top: minTop - containerRect.top,
    containerWidth: containerRect.width,
  };
}

function resolveDomPointForOffset(
  root: HTMLElement,
  targetOffset: number,
): { readonly node: Node; readonly offset: number } {
  const clamped = Math.max(0, targetOffset);
  let pos = 0;
  let resolved: { readonly node: Node; readonly offset: number } | null = null;

  const walk = (parent: Node): void => {
    const children = parent.childNodes;
    for (let i = 0; i < children.length; i += 1) {
      if (resolved !== null) {
        return;
      }
      const child = children[i]!;
      if (child.nodeType === 3) {
        const len = (child.nodeValue ?? '').length;
        if (clamped <= pos + len) {
          resolved = { node: child, offset: clamped - pos };
          return;
        }
        pos += len;
      } else if (child.nodeType === 1) {
        const el = child as Element;
        if (el.tagName === 'BR') {
          if (isSentinelBr(el)) {
            if (clamped <= pos) {
              resolved = { node: parent, offset: i };
              return;
            }
            continue;
          }
          if (clamped === pos) {
            resolved = { node: parent, offset: i };
            return;
          }
          pos += 1;
          if (clamped === pos) {
            resolved = { node: parent, offset: i + 1 };
            return;
          }
          continue;
        }
        walk(el);
      }
    }
  };

  walk(root);

  if (resolved !== null) {
    return resolved;
  }

  // Fallback: place at the end of root (before trailing sentinel <br> if present)
  const last = root.lastChild;
  if (last && isSentinelBr(last)) {
    return { node: root, offset: root.childNodes.length - 1 };
  }
  return { node: root, offset: root.childNodes.length };
}

/**
 * Restores the browser `Selection` inside `root` to UTF-16 offsets `[start, end]`.
 */
export function setDomSelectionOffsets(
  root: HTMLElement,
  start: number,
  end: number = start,
): void {
  if (typeof window === 'undefined') {
    return;
  }
  const selection = window.getSelection();
  if (!selection) {
    return;
  }
  const orderedStart = Math.min(start, end);
  const orderedEnd = Math.max(start, end);
  const startPoint = resolveDomPointForOffset(root, orderedStart);
  const endPoint =
    orderedStart === orderedEnd
      ? startPoint
      : resolveDomPointForOffset(root, orderedEnd);

  const range = window.document.createRange();
  range.setStart(startPoint.node, startPoint.offset);
  range.setEnd(endPoint.node, endPoint.offset);
  selection.removeAllRanges();
  selection.addRange(range);
}

/**
 * Resolves standard inline formatting keyboard shortcuts:
 * - `Cmd/Ctrl+B` -> `'bold'`
 * - `Cmd/Ctrl+I` -> `'italic'`
 * - `Cmd/Ctrl+U` -> `'underline'`
 * - `Cmd/Ctrl+Shift+X` -> `'strikethrough'`
 */
export function resolveInlineFormatShortcut(
  event: InlineFormatShortcutEventLike,
): InlineTextStyle | null {
  if (event.altKey || !(event.metaKey || event.ctrlKey)) {
    return null;
  }
  const lowerKey = event.key.toLowerCase();
  if (!event.shiftKey) {
    switch (lowerKey) {
      case 'b':
        return 'bold';
      case 'i':
        return 'italic';
      case 'u':
        return 'underline';
      default:
        return null;
    }
  }
  if (lowerKey === 'x') {
    return 'strikethrough';
  }
  return null;
}

/**
 * Resolves browser `beforeinput` `inputType` formatting actions so native
 * browser mutations are intercepted and routed through pure core operations.
 */
export function resolveInlineFormatBeforeInput(
  inputType: string,
): InlineTextStyle | null {
  switch (inputType) {
    case 'formatBold':
      return 'bold';
    case 'formatItalic':
      return 'italic';
    case 'formatUnderline':
      return 'underline';
    case 'formatStrikeThrough':
      return 'strikethrough';
    default:
      return null;
  }
}
