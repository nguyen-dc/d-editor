import { createElement, type ReactNode } from 'react';
import {
  renderInlineMarksHtml,
  splitTextWithMarks,
  type InlineTextStyle,
  type TextMark,
} from '../core/index.js';
import {
  isOffsetOnFirstLogicalLine,
  isOffsetOnLastLogicalLine,
} from './keyboardNavigation.js';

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

export interface CaretVisualState {
  readonly isFirstLine: boolean;
  readonly isLastLine: boolean;
  readonly clientX: number | null;
}

interface SimpleRect {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly height: number;
}

function getComputedLineHeightPx(el: HTMLElement): number {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return 24;
  }
  const style = window.getComputedStyle(el);
  const parsedLine = Number.parseFloat(style.lineHeight);
  if (Number.isFinite(parsedLine) && parsedLine > 0) {
    return parsedLine;
  }
  const parsedFont = Number.parseFloat(style.fontSize);
  if (Number.isFinite(parsedFont) && parsedFont > 0) {
    return parsedFont * 1.4;
  }
  return 24;
}

function getRectFromCollapsedPoint(
  node: Node,
  offset: number,
): SimpleRect | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const range = window.document.createRange();
  try {
    range.setStart(node, offset);
    range.setEnd(node, offset);
  } catch {
    return null;
  }
  const rects = range.getClientRects();
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i]!;
    if (r.height > 0) {
      return { top: r.top, bottom: r.bottom, left: r.left, height: r.height };
    }
  }
  const bound = range.getBoundingClientRect();
  if (bound.height > 0) {
    return {
      top: bound.top,
      bottom: bound.bottom,
      left: bound.left,
      height: bound.height,
    };
  }
  return null;
}

function getCharRectInEditable(
  root: HTMLElement,
  charIndex: number,
): { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number; readonly height: number } | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const startPt = resolveDomPointForOffset(root, charIndex);
  const endPt = resolveDomPointForOffset(root, charIndex + 1);
  const range = window.document.createRange();
  try {
    range.setStart(startPt.node, startPt.offset);
    range.setEnd(endPt.node, endPt.offset);
  } catch {
    return null;
  }
  const rects = range.getClientRects();
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i]!;
    if (r.height > 0) {
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        height: r.height,
      };
    }
  }
  const bound = range.getBoundingClientRect();
  if (bound.height > 0) {
    return {
      top: bound.top,
      bottom: bound.bottom,
      left: bound.left,
      right: bound.right,
      height: bound.height,
    };
  }
  return null;
}

function getEditableCaretRect(
  root: HTMLElement,
  text: string,
  offset: number,
  lineHeight: number,
): SimpleRect | null {
  const clamped = Math.max(0, Math.min(offset, text.length));
  const rootRect = root.getBoundingClientRect();
  if (rootRect.height <= 0 || rootRect.width <= 0) {
    return null;
  }

  if (text.length === 0) {
    return {
      top: rootRect.top,
      bottom: rootRect.top + lineHeight,
      left: rootRect.left,
      height: lineHeight,
    };
  }

  if (clamped === text.length && text.endsWith('\n')) {
    return {
      top: rootRect.bottom - lineHeight,
      bottom: rootRect.bottom,
      left: rootRect.left,
      height: lineHeight,
    };
  }

  const pt = resolveDomPointForOffset(root, clamped);
  const direct = getRectFromCollapsedPoint(pt.node, pt.offset);
  if (direct !== null) {
    return direct;
  }

  if (clamped < text.length && text[clamped] !== '\n') {
    const nextChar = getCharRectInEditable(root, clamped);
    if (nextChar !== null) {
      return {
        top: nextChar.top,
        bottom: nextChar.bottom,
        left: nextChar.left,
        height: nextChar.height,
      };
    }
  }

  if (clamped > 0 && text[clamped - 1] !== '\n') {
    const prevChar = getCharRectInEditable(root, clamped - 1);
    if (prevChar !== null) {
      return {
        top: prevChar.top,
        bottom: prevChar.bottom,
        left: prevChar.right,
        height: prevChar.height,
      };
    }
  }

  return null;
}

/**
 * Determines whether the collapsed caret at `offset` inside a `contentEditable`
 * element is on the first and/or last visual line (including soft-wrapped lines)
 * and returns its horizontal viewport coordinate `clientX`.
 */
export function getEditableCaretVisualState(
  root: HTMLElement,
  text: string,
  offset: number,
): CaretVisualState {
  const clamped = Math.max(0, Math.min(offset, text.length));
  if (typeof window === 'undefined') {
    return {
      isFirstLine: isOffsetOnFirstLogicalLine(text, clamped),
      isLastLine: isOffsetOnLastLogicalLine(text, clamped),
      clientX: null,
    };
  }

  const rootRect = root.getBoundingClientRect();
  if (rootRect.height <= 0 || rootRect.width <= 0) {
    return {
      isFirstLine: isOffsetOnFirstLogicalLine(text, clamped),
      isLastLine: isOffsetOnLastLogicalLine(text, clamped),
      clientX: null,
    };
  }

  if (text.length === 0) {
    return {
      isFirstLine: true,
      isLastLine: true,
      clientX: rootRect.left,
    };
  }

  const lineHeight = getComputedLineHeightPx(root);
  const caretRect = getEditableCaretRect(root, text, clamped, lineHeight);
  const firstRect = getEditableCaretRect(root, text, 0, lineHeight);
  const lastRect = getEditableCaretRect(root, text, text.length, lineHeight);

  if (caretRect === null || firstRect === null || lastRect === null) {
    return {
      isFirstLine: isOffsetOnFirstLogicalLine(text, clamped),
      isLastLine: isOffsetOnLastLogicalLine(text, clamped),
      clientX: caretRect?.left ?? null,
    };
  }

  const tolerance = Math.max(2, lineHeight * 0.5);
  const isFirstLine = caretRect.top <= firstRect.top + tolerance;
  const isLastLine =
    text.endsWith('\n') && clamped < text.length
      ? false
      : caretRect.bottom >= lastRect.bottom - tolerance;

  return {
    isFirstLine,
    isLastLine,
    clientX: caretRect.left,
  };
}

interface CaretPositionLike {
  readonly offsetNode: Node;
  readonly offset: number;
}

type DocumentWithCaretApis = Document & {
  caretPositionFromPoint?: (x: number, y: number) => CaretPositionLike | null;
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
};

/**
 * Resolves the character offset on the `'first'` or `'last'` visual line of a
 * `contentEditable` element closest to `targetClientX`, falling back to `0` or
 * `text.length` when layout or hit-test APIs are unavailable.
 */
export function resolveEditableOffsetAtVisualLine(
  root: HTMLElement,
  text: string,
  edge: 'first' | 'last',
  targetClientX: number | null,
): number {
  const fallback = edge === 'first' ? 0 : text.length;
  if (text.length === 0 || targetClientX === null || typeof window === 'undefined') {
    return fallback;
  }

  const rootRect = root.getBoundingClientRect();
  if (rootRect.height <= 0 || rootRect.width <= 0) {
    return fallback;
  }

  if (edge === 'last' && text.endsWith('\n')) {
    return text.length;
  }

  const lineHeight = getComputedLineHeightPx(root);
  const lineRect = getEditableCaretRect(root, text, fallback, lineHeight);
  if (lineRect === null) {
    return fallback;
  }

  const sampleX = Math.max(
    rootRect.left + 1,
    Math.min(targetClientX, rootRect.right - 1),
  );
  const sampleY = lineRect.top + lineRect.height / 2;

  const doc = window.document as DocumentWithCaretApis;
  let hitNode: Node | null = null;
  let hitOffset = 0;

  if (typeof doc.caretPositionFromPoint === 'function') {
    const pos = doc.caretPositionFromPoint(sampleX, sampleY);
    if (pos && root.contains(pos.offsetNode)) {
      hitNode = pos.offsetNode;
      hitOffset = pos.offset;
    }
  } else if (typeof doc.caretRangeFromPoint === 'function') {
    const range = doc.caretRangeFromPoint(sampleX, sampleY);
    if (range && root.contains(range.startContainer)) {
      hitNode = range.startContainer;
      hitOffset = range.startOffset;
    }
  }

  if (hitNode === null) {
    return fallback;
  }

  const resolved = Math.max(
    0,
    Math.min(measureOffsetToBoundary(root, hitNode, hitOffset), text.length),
  );
  const visual = getEditableCaretVisualState(root, text, resolved);
  if (edge === 'first' ? visual.isFirstLine : visual.isLastLine) {
    return resolved;
  }
  return fallback;
}

function withTextareaMirror<T>(
  textarea: HTMLTextAreaElement,
  callback: (mirror: HTMLDivElement, textNode: Text, lineHeight: number) => T,
): T | null {
  if (typeof window === 'undefined' || !window.document.body) {
    return null;
  }
  const rect = textarea.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }

  const computed = window.getComputedStyle(textarea);
  const lineHeight = getComputedLineHeightPx(textarea);
  const mirror = window.document.createElement('div');
  mirror.setAttribute('aria-hidden', 'true');
  mirror.style.position = 'fixed';
  mirror.style.left = `${rect.left}px`;
  mirror.style.top = `${rect.top}px`;
  mirror.style.width = `${rect.width}px`;
  mirror.style.boxSizing = computed.boxSizing;
  mirror.style.padding = computed.padding;
  mirror.style.border = computed.border;
  mirror.style.fontFamily = computed.fontFamily;
  mirror.style.fontSize = computed.fontSize;
  mirror.style.fontWeight = computed.fontWeight;
  mirror.style.fontStyle = computed.fontStyle;
  mirror.style.letterSpacing = computed.letterSpacing;
  mirror.style.lineHeight = computed.lineHeight;
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.wordBreak = computed.wordBreak;
  mirror.style.overflowWrap = computed.overflowWrap;
  mirror.style.visibility = 'hidden';
  mirror.style.pointerEvents = 'none';
  mirror.style.zIndex = '-1';

  const text = textarea.value;
  const textNode = window.document.createTextNode(text);
  mirror.appendChild(textNode);
  if (text.endsWith('\n')) {
    const sentinel = window.document.createElement('br');
    sentinel.setAttribute('data-d-editor-sentinel', 'true');
    mirror.appendChild(sentinel);
  }

  window.document.body.appendChild(mirror);
  try {
    return callback(mirror, textNode, lineHeight);
  } finally {
    mirror.remove();
  }
}

/**
 * Determines whether the collapsed caret at `offset` inside a `<textarea>` is
 * on the first and/or last visual line (accounting for soft wrapping) and
 * returns its horizontal viewport coordinate `clientX`.
 */
export function getTextareaCaretVisualState(
  textarea: HTMLTextAreaElement,
  offset: number,
): CaretVisualState {
  const text = textarea.value;
  const clamped = Math.max(0, Math.min(offset, text.length));
  if (typeof window === 'undefined') {
    return {
      isFirstLine: isOffsetOnFirstLogicalLine(text, clamped),
      isLastLine: isOffsetOnLastLogicalLine(text, clamped),
      clientX: null,
    };
  }

  const rect = textarea.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return {
      isFirstLine: isOffsetOnFirstLogicalLine(text, clamped),
      isLastLine: isOffsetOnLastLogicalLine(text, clamped),
      clientX: null,
    };
  }

  if (text.length === 0) {
    return {
      isFirstLine: true,
      isLastLine: true,
      clientX: rect.left,
    };
  }

  const measured = withTextareaMirror(textarea, (mirror) =>
    getEditableCaretVisualState(mirror, text, clamped),
  );
  if (measured !== null) {
    return measured;
  }

  return {
    isFirstLine: isOffsetOnFirstLogicalLine(text, clamped),
    isLastLine: isOffsetOnLastLogicalLine(text, clamped),
    clientX: null,
  };
}

/**
 * Resolves the character offset on the `'first'` or `'last'` visual line of a
 * `<textarea>` closest to `targetClientX`.
 */
export function resolveTextareaOffsetAtVisualLine(
  textarea: HTMLTextAreaElement,
  edge: 'first' | 'last',
  targetClientX: number | null,
): number {
  const text = textarea.value;
  const fallback = edge === 'first' ? 0 : text.length;
  if (text.length === 0 || targetClientX === null || typeof window === 'undefined') {
    return fallback;
  }

  if (edge === 'last' && text.endsWith('\n')) {
    return text.length;
  }

  const measured = withTextareaMirror(textarea, (mirror, textNode, lineHeight) => {
    const targetRect = getEditableCaretRect(mirror, text, fallback, lineHeight);
    if (targetRect === null) {
      return fallback;
    }
    const tolerance = Math.max(2, lineHeight * 0.5);
    let bestOffset = fallback;
    let bestDistance = Number.POSITIVE_INFINITY;

    const range = window.document.createRange();
    for (let i = 0; i <= text.length; i += 1) {
      try {
        range.setStart(textNode, i);
        range.setEnd(textNode, i);
      } catch {
        continue;
      }
      const rects = range.getClientRects();
      const caretRect =
        rects.length > 0 && rects[0]!.height > 0
          ? rects[0]!
          : range.getBoundingClientRect();
      if (caretRect.height <= 0) {
        continue;
      }
      const onTargetLine =
        edge === 'first'
          ? caretRect.top <= targetRect.top + tolerance
          : caretRect.bottom >= targetRect.bottom - tolerance;
      if (!onTargetLine) {
        continue;
      }
      const distance = Math.abs(caretRect.left - targetClientX);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestOffset = i;
      }
    }
    return bestOffset;
  });

  return measured ?? fallback;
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
