import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type RefObject,
} from 'react';
import {
  DEFAULT_HISTORY_COALESCE_MS,
  DEFAULT_HISTORY_MAX_ENTRIES,
  DEFAULT_MAX_PASTED_BLOCKS,
  applyImageCaptionEdit,
  applyTextBlockEdit,
  areDocumentsEqual,
  clearDocumentHistory,
  commitHistoryBarrier,
  convertTextBlock,
  createBlockFromVariant,
  createDocumentHistory,
  createFeatureBlock,
  createImageBlock,
  duplicateBlock,
  generateNextBlockId,
  getActiveTextStylesAtSelection,
  getEffectiveImageWidth,
  getHistoryStatus,
  getTextBlockVariant,
  hasFeatureBlock,
  insertBlock,
  isFeatureBlock,
  isImageLikeBlock,
  mergeTextBlockWithPrevious,
  moveBlock,
  pasteBlocksAtSelection,
  recordHistoryChange,
  redoHistory,
  removeBlock,
  renderInlineMarksHtml,
  replaceHistoryPresent,
  sliceTextMarks,
  sortInlineTextStyles,
  splitTextBlock,
  toggleImageCaptionStyle,
  toggleTextBlockStyle,
  undoHistory,
  updateBlock,
  updateHistoryConfig,
  updateImageBlock,
  type DocumentEnvelopeV1,
  type DocumentHistoryState,
  type EditorBlock,
  type HistorySelection,
  type HistorySelectionField,
  type HistoryStatus,
  type ImageLikeBlock,
  type InlineTextStyle,
  type PasteTarget,
  type TextBlockVariant,
  type TextLikeBlock,
  type TextMark,
  type UpdateImageBlockPatch,
} from '../core/index.js';
import {
  DEFAULT_MAX_CONCURRENT_IMAGE_UPLOADS,
  decodeDataUriToImageFile,
  readBlocksFromWebClipboardData,
  writeBlocksToWebClipboard,
  type DEditorClipboardConfig,
  type ImageUrlImportHandler,
  type WebClipboardReadResult,
} from './clipboard.js';
import {
  areHistoryStatusesEqual,
  getHistoryCoalesceKey,
  resolveHistoryBeforeInputAction,
  resolveHistoryShortcutAction,
  type DEditorHandle,
  type DEditorHistoryConfig,
} from './history.js';
import {
  computeInsertionIndexFromMidpoints,
  hasExceededDragThreshold,
  resolveDropTargetIndex,
} from './dragReorder.js';
import {
  resolvePostDeleteFocusTarget,
  type DeleteFocusDirection,
  type TextCaretPlacement,
} from './keyboardDelete.js';
import {
  resolveAdjacentBlockNavigation,
  type ArrowNavigationDirection,
  type ArrowNavigationSourceField,
} from './keyboardNavigation.js';
import {
  isHeicFile,
  isSafeImageSrc,
  normalizeImageFileForUpload,
  tryDecodeHeicSrcToObjectUrl,
  type DEditorImageConfig,
} from './imageUpload.js';
import {
  TEXT_BLOCK_PICKER_OPTIONS,
  TEXT_BLOCK_VARIANT_META,
} from './textBlockMeta.js';
import {
  filterSlashOptions,
  parseSlashQuery,
  stepSlashHighlightIndex,
  type SlashComponentKind,
  type SlashComponentOption,
} from './slashCommand.js';
import { getBlockVerticalPadding } from './blockSpacing.js';
import {
  EDITOR_PADDING_BASE_STYLES,
  resolveEditorPaddingPresentation,
  type DEditorPadding,
} from './editorPadding.js';
import {
  extractPlainTextFromEditable,
  getDomSelectionAnchorRect,
  getDomSelectionOffsets,
  getEditableCaretVisualState,
  getTextareaCaretVisualState,
  renderMarksToEditableHtml,
  renderReadOnlySegments,
  resolveEditableOffsetAtVisualLine,
  resolveInlineFormatBeforeInput,
  resolveInlineFormatShortcut,
  resolveTextareaOffsetAtVisualLine,
  setDomSelectionOffsets,
  type DomSelectionOffsets,
  type SelectionAnchorRect,
} from './richTextDom.js';

export interface DEditorProps {
  readonly document: DocumentEnvelopeV1;
  readonly onChange?: (nextDocument: DocumentEnvelopeV1) => void;
  /**
   * When `true` and the editor initializes with an empty document
   * (`document.blocks.length === 0`), automatically inserts an initial empty
   * `Plain text` block as the baseline without adding an Undo entry.
   * Defaults to `false`.
   */
  readonly autoCreateFirstBlock?: boolean;
  /**
   * When `true`, ensures the document contains a singleton `Feature` image
   * block (auto-inserted at index `0` as a baseline when absent, without
   * adding an Undo entry). Applies strictly to Edit Mode (`DEditor`) and has
   * no effect on `DEditorViewer`. Defaults to `false`.
   */
  readonly enableFeature?: boolean;
  readonly image?: DEditorImageConfig;
  readonly clipboard?: DEditorClipboardConfig;
  readonly history?: DEditorHistoryConfig;
  /**
   * Optional outer padding configuration for the editor canvas.
   * Defaults to container-width responsive tiers:
   * - `< 640px`: `16px` vertical × `32px` horizontal
   * - `640px–959px`: `24px` vertical × `40px` horizontal
   * - `960px–1299px`: `32px` vertical × `64px` horizontal
   * - `>= 1300px`: `40px` vertical × `112px` horizontal
   *
   * Pass `0` to disable built-in padding, a fixed/per-side value, or custom
   * responsive tiers/breakpoints.
   */
  readonly padding?: DEditorPadding;
  readonly className?: string;
}

const INSERT_SLOT_HOVER_HALF_HEIGHT_PX = 4;

const AUTO_SIZING_TEXTAREA_STYLE = {
  fieldSizing: 'content',
} as CSSProperties;

const FOCUSED_BLOCK_STYLE: CSSProperties = {
  borderRadius: '4px',
  backgroundColor: '#f8fafc',
  boxShadow: '0 0 0 4px #f8fafc, 0 0 0 5px #94a3b8',
};

const INSERT_SLOT_STYLES = `
[data-d-editor] [data-d-editor-insert-compact="true"] [data-d-editor-insert-rule],
[data-d-editor] [data-d-editor-insert-compact="true"] [data-d-editor-insert-trigger] {
  opacity: 0;
  pointer-events: none;
}

@media (prefers-reduced-motion: no-preference) {
  [data-d-editor] [data-d-editor-insert-compact="true"] [data-d-editor-insert-rule],
  [data-d-editor] [data-d-editor-insert-compact="true"] [data-d-editor-insert-trigger] {
    transition: opacity 150ms ease-out, box-shadow 150ms ease-out, scale 150ms ease-out;
  }
}

[data-d-editor] [data-d-editor-insert-compact="true"]:focus-within [data-d-editor-insert-rule] {
  opacity: 1;
}

[data-d-editor] [data-d-editor-insert-compact="true"]:focus-within [data-d-editor-insert-trigger] {
  opacity: 1;
  pointer-events: auto;
}

@media (hover: hover) {
  [data-d-editor] [data-d-editor-insert-compact="true"]:hover [data-d-editor-insert-rule] {
    opacity: 1;
  }

  [data-d-editor] [data-d-editor-insert-compact="true"]:hover [data-d-editor-insert-trigger] {
    opacity: 1;
    pointer-events: auto;
  }
}

@media (hover: none) {
  [data-d-editor] [data-d-editor-insert-compact="true"] [data-d-editor-insert-hover-zone] {
    pointer-events: none;
  }

  [data-d-editor][data-d-editor-scrolling="true"] [data-d-editor-insert-compact="true"] [data-d-editor-insert-rule] {
    opacity: 1;
  }

  [data-d-editor][data-d-editor-scrolling="true"] [data-d-editor-insert-compact="true"] [data-d-editor-insert-trigger] {
    opacity: 1;
    pointer-events: auto;
  }
}

[data-d-editor] [data-d-editor-insert-compact="true"] [data-d-editor-insert-trigger]:hover:not(:disabled) {
  box-shadow: 0 2px 8px rgb(15 23 42 / 0.14);
}

[data-d-editor] [data-d-editor-insert-compact="true"] [data-d-editor-insert-trigger]:active:not(:disabled) {
  scale: 0.97;
}

[data-d-editor] [data-d-editor-insert-compact="true"] [data-d-editor-insert-trigger]:focus-visible {
  outline: 2px solid CanvasText;
  outline-offset: 2px;
}

[data-d-editor] [data-d-editor-gutter-left],
[data-d-editor] [data-d-editor-gutter-right] {
  position: absolute;
  inset-block: 0;
  inline-size: 26px;
  display: flex;
  align-items: flex-start;
  z-index: 5;
}

[data-d-editor] [data-d-editor-gutter-left] {
  inset-inline-start: -26px;
  justify-content: flex-start;
}

[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-focused="true"] [data-d-editor-gutter-left],
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-menu-open="true"] [data-d-editor-gutter-left] {
  z-index: 6;
}

[data-d-editor] [data-d-editor-block-wrapper]:hover [data-d-editor-gutter-left],
[data-d-editor] [data-d-editor-gutter-left]:focus-within {
  z-index: 8;
}

[data-d-editor] [data-d-editor-gutter-left-stack] {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  inline-size: 100%;
  pointer-events: none;
}

[data-d-editor] [data-d-editor-block-wrapper]:hover [data-d-editor-gutter-left-stack],
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-focused="true"] [data-d-editor-gutter-left-stack],
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-menu-open="true"] [data-d-editor-gutter-left-stack],
[data-d-editor] [data-d-editor-gutter-left-stack]:focus-within {
  pointer-events: auto;
}

[data-d-editor] [data-d-editor-gutter-right] {
  inset-inline-end: -26px;
  justify-content: flex-end;
}

[data-d-editor] [data-d-editor-drag-handle],
[data-d-editor] [data-d-editor-insert-after],
[data-d-editor] [data-d-editor-remove] {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 22px;
  block-size: 22px;
  padding: 0;
  margin: 0;
  border: none;
  border-radius: 6px;
  background-color: transparent;
  color: #64748b;
  opacity: 0;
  flex-shrink: 0;
}

[data-d-editor] [data-d-editor-drag-handle] {
  cursor: grab;
  pointer-events: auto;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
}

[data-d-editor] [data-d-editor-drag-handle]:not(:disabled):is(:active, [data-d-editor-drag-pressed="true"]) {
  cursor: grabbing;
}

[data-d-editor] [data-d-editor-insert-after],
[data-d-editor] [data-d-editor-remove] {
  cursor: pointer;
  pointer-events: none;
}

[data-d-editor]:not([data-d-editor-dragging="true"]) [data-d-editor-block-wrapper]:last-child [data-d-editor-insert-after]:not(:disabled) {
  pointer-events: auto;
}

@media (prefers-reduced-motion: no-preference) {
  [data-d-editor] [data-d-editor-drag-handle],
  [data-d-editor] [data-d-editor-insert-after],
  [data-d-editor] [data-d-editor-remove],
  [data-d-editor] [data-d-editor-image-width-toggle] {
    transition: opacity 150ms ease-out, background-color 150ms ease-out, color 150ms ease-out;
  }
}

[data-d-editor] [data-d-editor-image-width-toggle] {
  position: absolute;
  inset-block-start: 8px;
  inset-inline-end: 8px;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 28px;
  block-size: 28px;
  padding: 0;
  margin: 0;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 6px;
  background-color: rgba(15, 23, 42, 0.72);
  color: #ffffff;
  backdrop-filter: blur(4px);
  cursor: pointer;
  opacity: 0;
  pointer-events: none;
}

[data-d-editor] [data-d-editor-image-frame][data-image-width="full"] [data-d-editor-image-width-toggle] {
  inset-inline-end: calc(var(--_d-pad-inline-end, 0px) + 8px);
}

[data-d-editor] [data-d-editor-block-wrapper]:hover [data-d-editor-image-width-toggle]:not(:disabled),
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-focused="true"] [data-d-editor-image-width-toggle]:not(:disabled),
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-menu-open="true"] [data-d-editor-image-width-toggle]:not(:disabled),
[data-d-editor] [data-d-editor-image-width-toggle]:not(:disabled):focus-visible {
  opacity: 1;
  pointer-events: auto;
}

[data-d-editor] [data-d-editor-image-width-toggle]:not(:disabled):is(:hover, :focus-visible) {
  background-color: rgba(15, 23, 42, 0.9);
}

[data-d-editor] [data-d-editor-image-width-toggle]:focus-visible {
  outline: 2px solid var(--drop-marker-color, #2563eb);
  outline-offset: 2px;
}

[data-d-editor] [data-d-editor-image-width-toggle]:disabled {
  cursor: not-allowed;
  opacity: 0;
  pointer-events: none;
}

[data-d-editor] [data-d-editor-block-wrapper][data-image-width="full"] [data-d-editor-drag-handle]:not(:disabled),
[data-d-editor] [data-d-editor-block-wrapper][data-image-width="full"] [data-d-editor-insert-after]:not(:disabled),
[data-d-editor] [data-d-editor-block-wrapper][data-image-width="full"] [data-d-editor-remove]:not(:disabled) {
  background-color: rgba(255, 255, 255, 0.88);
  color: #0f172a;
  box-shadow: 0 1px 4px rgb(15 23 42 / 0.18);
  backdrop-filter: blur(4px);
}

[data-d-editor] [data-d-editor-block-wrapper][data-image-width="full"] [data-d-editor-drag-handle]:not(:disabled):is(:hover, :focus-visible),
[data-d-editor] [data-d-editor-block-wrapper][data-image-width="full"] [data-d-editor-insert-after]:not(:disabled):is(:hover, :focus-visible),
[data-d-editor] [data-d-editor-block-wrapper][data-image-width="full"] [data-d-editor-remove]:not(:disabled):is(:hover, :focus-visible) {
  background-color: #ffffff;
}

[data-d-editor] [data-d-editor-block-wrapper]:hover [data-d-editor-drag-handle]:not(:disabled),
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-focused="true"] [data-d-editor-drag-handle]:not(:disabled),
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-menu-open="true"] [data-d-editor-drag-handle]:not(:disabled),
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-dragging="true"] [data-d-editor-drag-handle]:not(:disabled),
[data-d-editor] [data-d-editor-drag-handle]:not(:disabled):focus-visible {
  opacity: 1;
}

[data-d-editor] [data-d-editor-block-wrapper]:hover [data-d-editor-insert-after]:not(:disabled),
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-focused="true"] [data-d-editor-insert-after]:not(:disabled),
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-menu-open="true"] [data-d-editor-insert-after]:not(:disabled),
[data-d-editor] [data-d-editor-insert-after]:not(:disabled):focus-visible {
  opacity: 1;
  pointer-events: auto;
}

[data-d-editor] [data-d-editor-block-wrapper]:hover [data-d-editor-remove]:not(:disabled),
[data-d-editor] [data-d-editor-remove]:not(:disabled):focus-visible {
  opacity: 1;
  pointer-events: auto;
}

[data-d-editor] [data-d-editor-drag-handle]:not(:disabled):is(:hover, :focus-visible),
[data-d-editor] [data-d-editor-insert-after]:not(:disabled):is(:hover, :focus-visible),
[data-d-editor] [data-d-editor-remove]:not(:disabled):is(:hover, :focus-visible),
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-dragging="true"] [data-d-editor-drag-handle]:not(:disabled) {
  color: #0f172a;
  background-color: #f1f5f9;
}

[data-d-editor] [data-d-editor-drag-handle]:focus-visible,
[data-d-editor] [data-d-editor-insert-after]:focus-visible,
[data-d-editor] [data-d-editor-remove]:focus-visible {
  outline: 2px solid var(--drop-marker-color, #2563eb);
  outline-offset: 2px;
}

[data-d-editor] [data-d-editor-drag-handle]:not(:disabled)[aria-expanded="true"] {
  opacity: 1;
  color: #0f172a;
  background-color: #e2e8f0;
}

[data-d-editor] [data-d-editor-drag-handle]:not(:disabled)[aria-pressed="true"] {
  opacity: 1;
  color: #ffffff;
  background-color: #0f172a;
}

[data-d-editor] [data-d-editor-block-wrapper][data-block-type="feature"] [data-d-editor-drag-handle]:not(:disabled) {
  background-color: var(--d-editor-secondary-color, #6366f1);
  color: var(--d-editor-on-secondary-color, #ffffff);
  box-shadow: 0 1px 4px rgb(15 23 42 / 0.18);
}

[data-d-editor] [data-d-editor-block-wrapper][data-block-type="feature"] [data-d-editor-drag-handle]:not(:disabled):is(:hover, :focus-visible, [aria-expanded="true"], [aria-pressed="true"]),
[data-d-editor] [data-d-editor-block-wrapper][data-block-type="feature"][data-d-editor-block-dragging="true"] [data-d-editor-drag-handle]:not(:disabled) {
  background-color: var(--d-editor-secondary-color, #6366f1);
  color: var(--d-editor-on-secondary-color, #ffffff);
  filter: brightness(0.92);
}

[data-d-editor] [data-d-editor-drag-handle]:disabled,
[data-d-editor] [data-d-editor-insert-after]:disabled,
[data-d-editor] [data-d-editor-remove]:disabled {
  cursor: not-allowed;
  opacity: 0;
  pointer-events: none;
}

[data-d-editor][data-d-editor-dragging="true"],
[data-d-editor][data-d-editor-dragging="true"] * {
  cursor: grabbing !important;
}

[data-d-editor][data-d-editor-dragging="true"] [data-d-editor-gutter-left-stack] {
  pointer-events: none;
}

[data-d-editor][data-d-editor-dragging="true"] [data-d-editor-insert-compact="true"],
[data-d-editor][data-d-editor-dragging="true"] [data-d-editor-insert-after],
[data-d-editor][data-d-editor-dragging="true"] [data-d-editor-remove],
[data-d-editor][data-d-editor-dragging="true"] [data-d-editor-image-width-toggle] {
  opacity: 0;
  pointer-events: none;
}

[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-dragging="true"],
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-grabbed="true"] {
  position: relative;
  z-index: 30;
}

[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-dragging="true"] > [data-d-editor-block-row],
[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-grabbed="true"] > [data-d-editor-block-row] {
  border-radius: 8px;
  background-color: #ffffff;
  box-shadow: var(--drag-lifted-shadow, 0 10px 28px rgb(15 23 42 / 0.16));
  scale: 1.01;
}

[data-d-editor] [data-d-editor-block-wrapper][data-d-editor-block-dragging="true"] {
  pointer-events: none;
  opacity: var(--drag-lifted-opacity, 0.96);
}

[data-d-editor][data-drop="true"]::before {
  content: "";
  position: fixed;
  pointer-events: none;
  z-index: 35;
  left: var(--drop-x, 0px);
  top: var(--drop-y, 0px);
  width: var(--drop-ring-size, 8px);
  height: var(--drop-ring-size, 8px);
  border-radius: 9999px;
  border: 2px solid var(--drop-marker-color, #2563eb);
  background-color: #ffffff;
  box-sizing: border-box;
  transform: translate(-50%, -50%);
}

[data-d-editor][data-drop="true"]::after {
  content: "";
  position: fixed;
  pointer-events: none;
  z-index: 35;
  left: calc(var(--drop-x, 0px) + var(--drop-ring-size, 8px) / 2);
  top: var(--drop-y, 0px);
  width: max(0px, calc(var(--drop-w, 0px) - var(--drop-ring-size, 8px) / 2));
  height: var(--drop-line-size, 2px);
  border-radius: 9999px;
  background-color: var(--drop-marker-color, #2563eb);
  transform: translateY(-50%);
}

@media (forced-colors: active) {
  [data-d-editor][data-drop="true"]::before {
    border-color: Highlight;
    background-color: Canvas;
  }

  [data-d-editor][data-drop="true"]::after {
    background-color: Highlight;
  }
}

[data-d-editor] [data-d-editor-sr-live] {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

[data-d-editor] [data-d-editor-rich-input][data-empty="true"]:not([data-composing-text="true"])::before {
  content: attr(data-placeholder);
  color: #94a3b8;
  pointer-events: none;
}

[data-d-editor] input::placeholder,
[data-d-editor] textarea::placeholder {
  color: #94a3b8;
  opacity: 1;
}
`;

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function getBlockDisplayLabel(block: EditorBlock): string {
  if (isFeatureBlock(block)) {
    return 'Feature';
  }
  if (isImageLikeBlock(block)) {
    return 'Image';
  }
  return TEXT_BLOCK_VARIANT_META[getTextBlockVariant(block)].label;
}

function getDragHandleTopOffsetPx(block: EditorBlock): number {
  if (isImageLikeBlock(block)) {
    return 2;
  }
  switch (getTextBlockVariant(block)) {
    case 'heading1':
      return 6;
    case 'heading2':
      return 2;
    case 'heading3':
      return 0;
    case 'text':
      return 2;
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function findVerticalScrollContainer(element: HTMLElement): HTMLElement | Window {
  let parent = element.parentElement;
  while (parent) {
    const style = window.getComputedStyle(parent);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      parent.scrollHeight > parent.clientHeight
    ) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return window;
}

function SixDotGripIcon(): ReactElement {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      data-d-editor-drag-dots=""
      style={{ display: 'block', pointerEvents: 'none' }}
    >
      <circle cx="4.5" cy="3" r="1.25" />
      <circle cx="9.5" cy="3" r="1.25" />
      <circle cx="4.5" cy="7" r="1.25" />
      <circle cx="9.5" cy="7" r="1.25" />
      <circle cx="4.5" cy="11" r="1.25" />
      <circle cx="9.5" cy="11" r="1.25" />
    </svg>
  );
}

function PlusIcon(): ReactElement {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
      data-d-editor-insert-after-icon=""
      style={{ display: 'block', pointerEvents: 'none' }}
    >
      <path d="M7 2.75v8.5M2.75 7h8.5" />
    </svg>
  );
}

interface DragHandleButtonProps {
  readonly blockId: string;
  readonly label: string;
  readonly disabled: boolean;
  readonly isMenuOpen: boolean;
  readonly menuId: string;
  readonly isKeyboardGrabbed: boolean;
  readonly buttonRef: (node: HTMLButtonElement | null) => void;
  readonly onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  readonly onClick: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  readonly onBlur: () => void;
}

function DragHandleButton({
  blockId,
  label,
  disabled,
  isMenuOpen,
  menuId,
  isKeyboardGrabbed,
  buttonRef,
  onPointerDown,
  onClick,
  onKeyDown,
  onBlur,
}: DragHandleButtonProps): ReactElement {
  return (
    <button
      ref={buttonRef}
      type="button"
      disabled={disabled}
      aria-label={`Toggle ${label} menu or drag to reorder`}
      aria-expanded={isMenuOpen}
      aria-controls={isMenuOpen ? menuId : undefined}
      aria-pressed={isKeyboardGrabbed ? true : undefined}
      title="Click to show or hide menu, or drag to reorder"
      data-d-editor-drag-handle={blockId}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <SixDotGripIcon />
    </button>
  );
}

interface InsertAfterBlockButtonProps {
  readonly blockId: string;
  readonly label: string;
  readonly disabled: boolean;
  readonly onInsertAfter: () => void;
}

function InsertAfterBlockButton({
  blockId,
  label,
  disabled,
  onInsertAfter,
}: InsertAfterBlockButtonProps): ReactElement {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={`Insert Plain text below ${label}`}
      title="Add Plain text below"
      data-d-editor-insert-after={blockId}
      onClick={() => {
        if (!disabled) {
          onInsertAfter();
        }
      }}
    >
      <PlusIcon />
    </button>
  );
}

function formatMaxSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

function handleToolbarKeyNavigation(
  event: KeyboardEvent<HTMLDivElement>,
  toolbar: HTMLDivElement | null,
): void {
  const target = event.target as HTMLElement | null;
  if (target?.tagName === 'INPUT' || target?.closest('[data-d-editor-overflow-menu]')) {
    return;
  }
  if (
    typeof HTMLElement !== 'undefined' &&
    'focusGroup' in HTMLElement.prototype
  ) {
    return;
  }
  if (!toolbar) {
    return;
  }
  const items = Array.from(
    toolbar.querySelectorAll<HTMLElement>('select, button, input[type="text"]'),
  ).filter((item) => !item.closest('[data-d-editor-overflow-menu]'));
  const activeIndex = target ? items.indexOf(target) : -1;
  if (activeIndex === -1 || items.length === 0) {
    return;
  }

  const rtl =
    typeof getComputedStyle === 'function' &&
    getComputedStyle(toolbar).direction === 'rtl';

  let nextIndex: number | null = null;
  if (event.key === 'ArrowRight') {
    nextIndex = (activeIndex + (rtl ? -1 : 1) + items.length) % items.length;
  } else if (event.key === 'ArrowLeft') {
    nextIndex = (activeIndex + (rtl ? 1 : -1) + items.length) % items.length;
  } else if (event.key === 'Home') {
    nextIndex = 0;
  } else if (event.key === 'End') {
    nextIndex = items.length - 1;
  }

  if (nextIndex !== null) {
    event.preventDefault();
    items[nextIndex]?.focus();
  }
}

interface InsertSlotProps {
  readonly index: number;
  readonly positionLabel: string;
  readonly compact: boolean;
  readonly placement?: 'top' | 'bottom';
  readonly flushTop?: boolean;
  readonly disabled: boolean;
  readonly triggerRef?: (node: HTMLButtonElement | null) => void;
  readonly onInsert: (index: number) => void;
}

function InsertSlot({
  index,
  positionLabel,
  compact,
  placement = 'bottom',
  flushTop = false,
  disabled,
  triggerRef,
  onInsert,
}: InsertSlotProps): ReactElement {
  const triggerButton = (
    <button
      ref={triggerRef}
      type="button"
      disabled={disabled}
      aria-label={`Insert component ${positionLabel}`}
      data-d-editor-insert-trigger={String(index)}
      onClick={() => onInsert(index)}
      style={{
        position: compact ? 'relative' : undefined,
        zIndex: compact ? 1 : undefined,
        padding: '2px 10px',
        borderRadius: '9999px',
        border: '1px solid #cbd5e1',
        backgroundColor: '#ffffff',
        color: '#475569',
        fontSize: '0.75rem',
        fontWeight: 600,
        cursor: disabled ? 'not-allowed' : 'pointer',
        lineHeight: 1.4,
        whiteSpace: 'nowrap',
        boxShadow: compact ? '0 1px 3px rgba(15, 23, 42, 0.08)' : undefined,
      }}
    >
      {`+ Insert ${positionLabel}`}
    </button>
  );

  if (compact) {
    const isFlushTopSlot = placement === 'top' && flushTop;
    return (
      <div
        data-d-editor-insert-slot={String(index)}
        data-d-editor-insert-compact="true"
        data-d-editor-insert-flush-top={isFlushTopSlot ? 'true' : undefined}
        style={{
          position: 'absolute',
          insetInline: 0,
          ...(placement === 'top' ? { top: 0 } : { bottom: 0 }),
          height: 0,
          zIndex: 10,
        }}
      >
        <div
          data-d-editor-insert-line=""
          style={{
            position: 'relative',
            height: '1px',
            width: '100%',
            transform: isFlushTopSlot ? undefined : 'translateY(-0.5px)',
          }}
        >
          <div
            data-d-editor-insert-hover-zone=""
            style={
              isFlushTopSlot
                ? {
                    position: 'absolute',
                    insetInline: 0,
                    top: 0,
                    height: '28px',
                    paddingTop: '4px',
                    boxSizing: 'border-box',
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'center',
                  }
                : {
                    position: 'absolute',
                    insetInline: 0,
                    top: `-${INSERT_SLOT_HOVER_HALF_HEIGHT_PX}px`,
                    bottom: `-${INSERT_SLOT_HOVER_HALF_HEIGHT_PX}px`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }
            }
          >
            <span
              aria-hidden="true"
              data-d-editor-insert-rule=""
              style={{
                position: 'absolute',
                insetInline: 0,
                top: isFlushTopSlot ? '0px' : '50%',
                height: '1px',
                transform: isFlushTopSlot ? undefined : 'translateY(-50%)',
                backgroundColor: '#cbd5e1',
                pointerEvents: 'none',
              }}
            />
            {triggerButton}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-d-editor-insert-slot={String(index)}
      data-d-editor-insert-compact="false"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        alignItems: 'stretch',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            flex: 1,
            height: '1px',
            backgroundColor: '#e2e8f0',
          }}
        />
        {triggerButton}
        <span
          aria-hidden="true"
          style={{
            flex: 1,
            height: '1px',
            backgroundColor: '#e2e8f0',
          }}
        />
      </div>
    </div>
  );
}

function ImageWidthToggleIcon({
  isFullWidth,
}: {
  readonly isFullWidth: boolean;
}): ReactElement {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', pointerEvents: 'none' }}
    >
      {isFullWidth ? (
        <>
          <path d="M6.5 2.5v4h-4" />
          <path d="M2 2l4.5 4.5" />
          <path d="M9.5 13.5v-4h4" />
          <path d="M14 14l-4.5-4.5" />
        </>
      ) : (
        <>
          <path d="M10 2h4v4" />
          <path d="M14 2l-4.5 4.5" />
          <path d="M6 14H2v-4" />
          <path d="M2 14l4.5-4.5" />
        </>
      )}
    </svg>
  );
}

function TrashIcon(): ReactElement {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-d-editor-remove-icon=""
      style={{ display: 'block', pointerEvents: 'none' }}
    >
      <path d="M2.5 4h11" />
      <path d="M6 4V2.75A.75.75 0 0 1 6.75 2h2.5a.75.75 0 0 1 .75.75V4" />
      <path d="M4 4l.65 9.1a1 1 0 0 0 1 .9h4.7a1 1 0 0 0 1-.9L12 4" />
      <path d="M6.5 7v4" />
      <path d="M9.5 7v4" />
    </svg>
  );
}

interface DeleteBlockButtonProps {
  readonly blockId: string;
  readonly label: string;
  readonly topOffsetPx: number;
  readonly disabled: boolean;
  readonly onRemove: (blockId: string) => void;
}

function DeleteBlockButton({
  blockId,
  label,
  topOffsetPx,
  disabled,
  onRemove,
}: DeleteBlockButtonProps): ReactElement {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={`Remove ${label}`}
      title={`Remove ${label}`}
      data-d-editor-remove={blockId}
      onClick={() => {
        if (!disabled) {
          onRemove(blockId);
        }
      }}
      style={{
        marginTop: `${topOffsetPx}px`,
      }}
    >
      <TrashIcon />
    </button>
  );
}

const OVERFLOW_MENU_ITEM_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '12px',
  width: '100%',
  minBlockSize: '28px',
  padding: '4px 10px',
  border: 'none',
  borderRadius: '5px',
  backgroundColor: 'transparent',
  color: '#0f172a',
  fontSize: '0.8125rem',
  fontWeight: 500,
  textAlign: 'left',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

function BlockOverflowMenu({
  blockId,
  label,
  disabled,
  allowCut = true,
  allowDuplicate = true,
  onCopy,
  onCut,
  onDuplicate,
}: {
  readonly blockId: string;
  readonly label: string;
  readonly disabled: boolean;
  readonly allowCut?: boolean;
  readonly allowDuplicate?: boolean;
  readonly onCopy: (blockId: string) => void;
  readonly onCut?: ((blockId: string) => void) | undefined;
  readonly onDuplicate?: ((blockId: string) => void) | undefined;
}): ReactElement {
  const menuId = useId();
  const triggerId = `${menuId}-trigger`;
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [enterOnOpen, setEnterOnOpen] = useState<boolean>(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const supportsFocusGroup =
    typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype;

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (enterOnOpen) {
      const firstItem = menuRef.current?.querySelector<HTMLButtonElement>(
        'button:not(:disabled)',
      );
      firstItem?.focus({ preventScroll: true });
      setEnterOnOpen(false);
    }

    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target as Node | null;
      if (wrapperRef.current && target && !wrapperRef.current.contains(target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isOpen, enterOnOpen]);

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      if (!isOpen) {
        setEnterOnOpen(true);
        setIsOpen(true);
      } else {
        const firstItem = menuRef.current?.querySelector<HTMLButtonElement>(
          'button:not(:disabled)',
        );
        firstItem?.focus({ preventScroll: true });
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      if (!isOpen) {
        setEnterOnOpen(true);
      }
    } else if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
    }
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
      return;
    }
    if (event.key === 'Tab') {
      setIsOpen(false);
      return;
    }
    if (supportsFocusGroup) {
      return;
    }
    if (
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
    );
    if (items.length === 0) {
      return;
    }
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : current < 0
            ? 0
            : (current + (event.key === 'ArrowUp' ? -1 : 1) + items.length) %
              items.length;
    event.preventDefault();
    event.stopPropagation();
    items[next]?.focus({ preventScroll: true });
  };

  const runAction = (action: () => void): void => {
    setIsOpen(false);
    action();
  };

  return (
    <div
      ref={wrapperRef}
      style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}
    >
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-label={`More actions for ${label}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        title="More actions"
        data-d-editor-overflow-trigger={blockId}
        onClick={() => setIsOpen((current) => !current)}
        onKeyDown={handleTriggerKeyDown}
        style={{
          minInlineSize: '28px',
          minBlockSize: '28px',
          padding: '2px 6px',
          borderRadius: '6px',
          border: '1px solid #cbd5e1',
          backgroundColor: isOpen ? '#0f172a' : '#ffffff',
          color: isOpen ? '#ffffff' : '#0f172a',
          fontSize: '0.875rem',
          fontWeight: 700,
          lineHeight: 1,
          cursor: 'pointer',
        }}
      >
        <span aria-hidden="true">⋯</span>
      </button>

      {isOpen ? (
        <div
          ref={menuRef}
          id={menuId}
          role={supportsFocusGroup ? undefined : 'menu'}
          aria-labelledby={triggerId}
          data-d-editor-overflow-menu={blockId}
          onKeyDown={handleMenuKeyDown}
          {...({ focusgroup: 'menu nomemory' } as Record<string, string>)}
          style={{
            position: 'absolute',
            insetBlockStart: 'calc(100% + 4px)',
            insetInlineEnd: 0,
            zIndex: 30,
            minInlineSize: '132px',
            padding: '4px',
            borderRadius: '8px',
            backgroundColor: '#ffffff',
            border: '1px solid #cbd5e1',
            boxShadow: '0 8px 20px rgba(15, 23, 42, 0.14)',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
          }}
        >
          <button
            type="button"
            role={supportsFocusGroup ? undefined : 'menuitem'}
            data-d-editor-action-copy={blockId}
            onClick={() => runAction(() => onCopy(blockId))}
            style={OVERFLOW_MENU_ITEM_STYLE}
          >
            <span>Copy</span>
          </button>
          {allowCut && onCut ? (
            <button
              type="button"
              role={supportsFocusGroup ? undefined : 'menuitem'}
              disabled={disabled}
              data-d-editor-action-cut={blockId}
              onClick={() => {
                if (!disabled) {
                  runAction(() => onCut(blockId));
                }
              }}
              style={{
                ...OVERFLOW_MENU_ITEM_STYLE,
                color: disabled ? '#94a3b8' : '#0f172a',
                cursor: disabled ? 'not-allowed' : 'pointer',
              }}
            >
              <span>Cut</span>
            </button>
          ) : null}
          {allowDuplicate && onDuplicate ? (
            <button
              type="button"
              role={supportsFocusGroup ? undefined : 'menuitem'}
              disabled={disabled}
              data-d-editor-action-duplicate={blockId}
              onClick={() => {
                if (!disabled) {
                  runAction(() => onDuplicate(blockId));
                }
              }}
              style={{
                ...OVERFLOW_MENU_ITEM_STYLE,
                color: disabled ? '#94a3b8' : '#0f172a',
                cursor: disabled ? 'not-allowed' : 'pointer',
              }}
            >
              <span>Duplicate</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const FLOATING_BAR_STYLE: CSSProperties = {
  position: 'absolute',
  bottom: 'calc(100% + 10px)',
  left: 0,
  zIndex: 20,
  display: 'inline-flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: '6px',
  padding: '4px 6px',
  borderRadius: '8px',
  backgroundColor: '#ffffff',
  border: '1px solid #cbd5e1',
  boxShadow: '0 6px 16px rgba(15, 23, 42, 0.12)',
  maxWidth: '100%',
  boxSizing: 'border-box',
};

const SEPARATOR_STYLE: CSSProperties = {
  inlineSize: '0',
  blockSize: '18px',
  borderInlineStart: '1px solid #cbd5e1',
};

interface InlineFormatButtonConfig {
  readonly style: InlineTextStyle;
  readonly label: string;
  readonly shortLabel: string;
  readonly shortcutHint: string;
  readonly dataAttr: string;
  readonly textStyle: CSSProperties;
}

const INLINE_FORMAT_BUTTONS: readonly InlineFormatButtonConfig[] = [
  {
    style: 'bold',
    label: 'Bold',
    shortLabel: 'B',
    shortcutHint: 'Bold (Cmd/Ctrl+B)',
    dataAttr: 'data-d-editor-format-bold',
    textStyle: { fontWeight: 700 },
  },
  {
    style: 'italic',
    label: 'Italic',
    shortLabel: 'I',
    shortcutHint: 'Italic (Cmd/Ctrl+I)',
    dataAttr: 'data-d-editor-format-italic',
    textStyle: { fontStyle: 'italic', fontFamily: 'Georgia, serif' },
  },
  {
    style: 'underline',
    label: 'Underline',
    shortLabel: 'U',
    shortcutHint: 'Underline (Cmd/Ctrl+U)',
    dataAttr: 'data-d-editor-format-underline',
    textStyle: { textDecoration: 'underline' },
  },
  {
    style: 'strikethrough',
    label: 'Strikethrough',
    shortLabel: 'S',
    shortcutHint: 'Strikethrough (Cmd/Ctrl+Shift+X)',
    dataAttr: 'data-d-editor-format-strikethrough',
    textStyle: { textDecoration: 'line-through' },
  },
];

interface FloatingSelectionFormatBarProps {
  readonly blockId: string;
  readonly inputId: string;
  readonly anchor: SelectionAnchorRect;
  readonly disabled: boolean;
  readonly activeStyles: readonly InlineTextStyle[];
  readonly onToggleStyle: (style: InlineTextStyle) => void;
}

const SELECTION_FORMAT_BAR_HALF_WIDTH_PX = 68;

function FloatingSelectionFormatBar({
  blockId,
  inputId,
  anchor,
  disabled,
  activeStyles,
  onToggleStyle,
}: FloatingSelectionFormatBarProps): ReactElement {
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const clampedCenterX =
    anchor.containerWidth > SELECTION_FORMAT_BAR_HALF_WIDTH_PX * 2
      ? Math.max(
          SELECTION_FORMAT_BAR_HALF_WIDTH_PX,
          Math.min(
            anchor.centerX,
            anchor.containerWidth - SELECTION_FORMAT_BAR_HALF_WIDTH_PX,
          ),
        )
      : anchor.centerX;

  return (
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label="Text formatting"
      aria-controls={inputId}
      data-d-editor-selection-menu={blockId}
      onKeyDown={(event) => handleToolbarKeyNavigation(event, toolbarRef.current)}
      {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
      style={{
        position: 'absolute',
        left: `${clampedCenterX}px`,
        top: `${anchor.top - 8}px`,
        transform: 'translate(-50%, -100%)',
        zIndex: 35,
        display: 'inline-flex',
        alignItems: 'center',
        gap: '2px',
        padding: '4px 6px',
        borderRadius: '8px',
        border: '1px solid #cbd5e1',
        backgroundColor: '#ffffff',
        boxShadow: '0 6px 18px rgb(15 23 42 / 0.14)',
        whiteSpace: 'nowrap',
      }}
    >
      {INLINE_FORMAT_BUTTONS.map((btn) => {
        const isActive = activeStyles.includes(btn.style);
        return (
          <button
            key={btn.style}
            type="button"
            disabled={disabled}
            aria-label={btn.label}
            aria-pressed={isActive}
            title={btn.shortcutHint}
            {...{ [btn.dataAttr]: blockId }}
            onMouseDown={(event) => {
              // Keep DOM focus & text selection inside the contentEditable
              event.preventDefault();
            }}
            onClick={() => onToggleStyle(btn.style)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minInlineSize: '28px',
              minBlockSize: '28px',
              padding: '0 6px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: isActive ? '#0f172a' : 'transparent',
              color: disabled ? '#94a3b8' : isActive ? '#ffffff' : '#334155',
              fontSize: '0.8125rem',
              lineHeight: 1,
              cursor: disabled ? 'not-allowed' : 'pointer',
              ...btn.textStyle,
            }}
          >
            {btn.shortLabel}
          </button>
        );
      })}
    </div>
  );
}

interface SlashCommandMenuProps {
  readonly blockId: string;
  readonly listboxId: string;
  readonly options: readonly SlashComponentOption[];
  readonly highlightedIndex: number;
  readonly disabled: boolean;
  readonly onHighlightChange: (index: number) => void;
  readonly onSelect: (kind: SlashComponentKind) => void;
}

function SlashCommandMenu({
  blockId,
  listboxId,
  options,
  highlightedIndex,
  disabled,
  onHighlightChange,
  onSelect,
}: SlashCommandMenuProps): ReactElement {
  return (
    <div
      id={listboxId}
      role="listbox"
      aria-label="Select component type"
      data-d-editor-slash-menu={blockId}
      style={{
        position: 'absolute',
        top: 'calc(100% + 6px)',
        left: 0,
        zIndex: 35,
        minWidth: '220px',
        maxWidth: '280px',
        padding: '4px',
        borderRadius: '8px',
        border: '1px solid #cbd5e1',
        backgroundColor: '#ffffff',
        boxShadow: '0 8px 24px rgb(15 23 42 / 0.14)',
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
        boxSizing: 'border-box',
      }}
    >
      {options.length === 0 ? (
        <div
          data-d-editor-slash-empty=""
          style={{
            padding: '8px 10px',
            fontSize: '0.8125rem',
            color: '#64748b',
          }}
        >
          No matching components
        </div>
      ) : (
        options.map((option, index) => {
          const isHighlighted = index === highlightedIndex;
          return (
            <button
              key={option.kind}
              id={`${listboxId}-option-${option.kind}`}
              type="button"
              role="option"
              aria-selected={isHighlighted}
              disabled={disabled}
              data-d-editor-slash-option={option.kind}
              data-highlighted={isHighlighted ? 'true' : 'false'}
              onMouseDown={(event) => {
                // Keep focus inside the text block so blur does not race selection
                event.preventDefault();
              }}
              onMouseEnter={() => onHighlightChange(index)}
              onClick={() => {
                if (!disabled) {
                  onSelect(option.kind);
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                width: '100%',
                minBlockSize: '32px',
                padding: '6px 8px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: isHighlighted ? '#f1f5f9' : 'transparent',
                color: disabled ? '#94a3b8' : '#0f172a',
                fontSize: '0.8125rem',
                fontWeight: isHighlighted ? 600 : 500,
                textAlign: 'left',
                cursor: disabled ? 'not-allowed' : 'pointer',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minInlineSize: '34px',
                  padding: '2px 5px',
                  borderRadius: '4px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: isHighlighted ? '#0f172a' : '#f8fafc',
                  color: isHighlighted ? '#ffffff' : '#475569',
                  fontSize: '0.6875rem',
                  fontWeight: 700,
                  lineHeight: 1.2,
                }}
              >
                {option.shortLabel}
              </span>
              <span>{option.label}</span>
            </button>
          );
        })
      )}
    </div>
  );
}

interface FloatingTextMenuBarProps {
  readonly blockId: string;
  readonly menuId: string;
  readonly inputId: string;
  readonly variant: TextBlockVariant;
  readonly label: string;
  readonly disabled: boolean;
  readonly onVariantChange: (blockId: string, nextVariant: TextBlockVariant) => void;
  readonly onCopy: (blockId: string) => void;
  readonly onCut: (blockId: string) => void;
  readonly onDuplicate: (blockId: string) => void;
}

function FloatingTextMenuBar({
  blockId,
  menuId,
  inputId,
  variant,
  label,
  disabled,
  onVariantChange,
  onCopy,
  onCut,
  onDuplicate,
}: FloatingTextMenuBarProps): ReactElement {
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  return (
    <div
      ref={toolbarRef}
      id={menuId}
      role="toolbar"
      aria-label={`${label} controls`}
      aria-controls={inputId}
      data-d-editor-floating-menu={blockId}
      onKeyDown={(event) => handleToolbarKeyNavigation(event, toolbarRef.current)}
      {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
      style={FLOATING_BAR_STYLE}
    >
      <div
        role="group"
        aria-label="Component type"
        style={{ display: 'inline-flex', alignItems: 'center' }}
      >
        <select
          aria-label="Component type"
          value={variant}
          disabled={disabled}
          data-d-editor-type-select={blockId}
          onChange={(event) =>
            onVariantChange(blockId, event.target.value as TextBlockVariant)
          }
          style={{
            minBlockSize: '28px',
            padding: '2px 8px',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            backgroundColor: '#f8fafc',
            color: '#0f172a',
            fontSize: '0.8125rem',
            fontWeight: 600,
            cursor: disabled ? 'not-allowed' : 'pointer',
          }}
        >
          {TEXT_BLOCK_PICKER_OPTIONS.map((option) => (
            <option key={option.variant} value={option.variant}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <span role="separator" aria-orientation="vertical" style={SEPARATOR_STYLE} />

      <BlockOverflowMenu
        blockId={blockId}
        label={label}
        disabled={disabled}
        onCopy={onCopy}
        onCut={onCut}
        onDuplicate={onDuplicate}
      />
    </div>
  );
}

interface FloatingImageMenuBarProps {
  readonly blockId: string;
  readonly menuId: string;
  readonly altInputId: string;
  readonly isFeature: boolean;
  readonly anchorInsideTop?: boolean;
  readonly altInputRef: RefObject<HTMLInputElement | null>;
  readonly alt: string;
  readonly hasImage: boolean;
  readonly isUploading: boolean;
  readonly canUpload: boolean;
  readonly hasUploadHandler: boolean;
  readonly disabled: boolean;
  readonly onTriggerUpload: () => void;
  readonly onAltChange: (nextAlt: string, caretOffset: number | null) => void;
  readonly onCopy: (blockId: string) => void;
  readonly onCut: (blockId: string) => void;
  readonly onDuplicate: (blockId: string) => void;
}

function FloatingImageMenuBar({
  blockId,
  menuId,
  altInputId,
  isFeature,
  anchorInsideTop = false,
  altInputRef,
  alt,
  hasImage,
  isUploading,
  canUpload,
  hasUploadHandler,
  disabled,
  onTriggerUpload,
  onAltChange,
  onCopy,
  onCut,
  onDuplicate,
}: FloatingImageMenuBarProps): ReactElement {
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const uploadButtonLabel = isUploading
    ? 'Uploading…'
    : hasImage
      ? 'Replace image'
      : 'Upload image';

  const barStyle: CSSProperties = anchorInsideTop
    ? {
        ...FLOATING_BAR_STYLE,
        bottom: undefined,
        top: '8px',
        left: 0,
      }
    : FLOATING_BAR_STYLE;

  return (
    <div
      ref={toolbarRef}
      id={menuId}
      role="toolbar"
      aria-label={isFeature ? 'Feature controls' : 'Image controls'}
      data-d-editor-floating-menu={blockId}
      onKeyDown={(event) => handleToolbarKeyNavigation(event, toolbarRef.current)}
      {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
      style={barStyle}
    >
      <div
        role="group"
        aria-label="Image upload"
        style={{ display: 'inline-flex', alignItems: 'center' }}
      >
        <button
          type="button"
          data-d-editor-image-upload={blockId}
          aria-disabled={!canUpload}
          title={
            hasUploadHandler
              ? uploadButtonLabel
              : 'Provide image.onUpload to enable image uploads'
          }
          onClick={() => {
            if (canUpload) {
              onTriggerUpload();
            }
          }}
          style={{
            minBlockSize: '28px',
            padding: '2px 10px',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            backgroundColor: canUpload ? '#0f172a' : '#f1f5f9',
            color: canUpload ? '#ffffff' : '#94a3b8',
            fontSize: '0.8125rem',
            fontWeight: 600,
            cursor: canUpload ? 'pointer' : 'not-allowed',
          }}
        >
          {uploadButtonLabel}
        </button>
      </div>

      <span role="separator" aria-orientation="vertical" style={SEPARATOR_STYLE} />

      <div
        role="group"
        aria-label="Image alternative text"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
      >
        <label
          htmlFor={altInputId}
          style={{
            fontSize: '0.75rem',
            fontWeight: 600,
            color: '#475569',
          }}
        >
          Alt
        </label>
        <input
          ref={altInputRef}
          id={altInputId}
          type="text"
          value={alt}
          disabled={disabled}
          placeholder="Describe image…"
          data-d-editor-image-alt={blockId}
          onChange={(event) =>
            onAltChange(event.target.value, event.target.selectionStart)
          }
          style={{
            minBlockSize: '28px',
            inlineSize: '150px',
            padding: '2px 8px',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            backgroundColor: '#f8fafc',
            color: '#0f172a',
            fontSize: '0.8125rem',
            boxSizing: 'border-box',
          }}
        />
      </div>
      <span role="separator" aria-orientation="vertical" style={SEPARATOR_STYLE} />

      <BlockOverflowMenu
        blockId={blockId}
        label={isFeature ? 'Feature' : 'Image'}
        disabled={disabled}
        allowCut={!isFeature}
        allowDuplicate={!isFeature}
        onCopy={onCopy}
        onCut={isFeature ? undefined : onCut}
        onDuplicate={isFeature ? undefined : onDuplicate}
      />
    </div>
  );
}

interface TextChangeMeta {
  readonly caretOffset?: number | null;
  readonly forceNewEntry?: boolean;
  readonly activeStyles?: readonly InlineTextStyle[] | null;
}

interface ImageChangeMeta {
  readonly field?: 'alt' | 'caption';
  readonly caretOffset?: number | null;
  readonly fromUpload?: boolean;
  readonly activeStyles?: readonly InlineTextStyle[] | null;
  readonly forceNewEntry?: boolean;
}

interface EditableTextBlockItemProps {
  readonly block: TextLikeBlock;
  readonly idPrefix: string;
  readonly menuId: string;
  readonly isFocused: boolean;
  readonly isMenuOpen: boolean;
  readonly isSlashMenuOpen: boolean;
  readonly slashHighlightIndex: number;
  readonly shouldAutoFocus: boolean;
  readonly autoFocusCaret: TextCaretPlacement | number | null | undefined;
  readonly autoFocusVisualLine?: 'first' | 'last' | null | undefined;
  readonly autoFocusPreferredClientX?: number | null | undefined;
  readonly disabled: boolean;
  readonly onFocusBlock: (blockId: string) => void;
  readonly onBlurBlock: (blockId: string) => void;
  readonly onCloseMenu: (blockId: string) => void;
  readonly onSlashHighlightChange: (index: number) => void;
  readonly onSelectSlashComponent: (
    blockId: string,
    kind: SlashComponentKind,
  ) => void;
  readonly onDismissSlashMenu: (blockId: string) => void;
  readonly onAutoFocusHandled: () => void;
  readonly onTextChange: (
    blockId: string,
    nextText: string,
    meta?: TextChangeMeta,
  ) => void;
  readonly onToggleTextStyle: (
    blockId: string,
    style: InlineTextStyle,
    selectionStart: number,
    selectionEnd: number,
  ) => void;
  readonly onVariantChange: (blockId: string, nextVariant: TextBlockVariant) => void;
  readonly onEnterInsertTextBlock: (
    blockId: string,
    selectionStart?: number,
    selectionEnd?: number,
  ) => void;
  readonly onBackspaceMergePrevious: (blockId: string) => boolean;
  readonly onArrowNavigate: (
    blockId: string,
    direction: ArrowNavigationDirection,
    caretClientX: number | null,
  ) => boolean;
  readonly onResetPreferredCaretX: () => void;
  readonly onKeyboardDelete: (
    blockId: string,
    direction: DeleteFocusDirection,
  ) => void;
  readonly onCopyBlock: (blockId: string, nativeData?: DataTransfer | null) => void;
  readonly onCutBlock: (blockId: string, nativeData?: DataTransfer | null) => void;
  readonly onDuplicateBlock: (blockId: string) => void;
  readonly onPasteInText: (
    block: TextLikeBlock,
    event: ClipboardEvent<HTMLElement>,
    selectionRange?: DomSelectionOffsets,
  ) => void;
}

function EditableTextBlockItem({
  block,
  idPrefix,
  menuId,
  isFocused,
  isMenuOpen,
  isSlashMenuOpen,
  slashHighlightIndex,
  shouldAutoFocus,
  autoFocusCaret,
  autoFocusVisualLine,
  autoFocusPreferredClientX,
  disabled,
  onFocusBlock,
  onBlurBlock,
  onCloseMenu,
  onSlashHighlightChange,
  onSelectSlashComponent,
  onDismissSlashMenu,
  onAutoFocusHandled,
  onTextChange,
  onToggleTextStyle,
  onVariantChange,
  onEnterInsertTextBlock,
  onBackspaceMergePrevious,
  onArrowNavigate,
  onResetPreferredCaretX,
  onKeyboardDelete,
  onCopyBlock,
  onCutBlock,
  onDuplicateBlock,
  onPasteInText,
}: EditableTextBlockItemProps): ReactElement {
  const blockContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const richInputRef = useRef<HTMLDivElement | null>(null);
  const isRichText = block.type === 'text';
  const blockMarks = isRichText ? block.marks : undefined;

  const initialRichHtmlRef = useRef<string | null>(null);
  if (isRichText && initialRichHtmlRef.current === null) {
    initialRichHtmlRef.current = renderMarksToEditableHtml(block.text, blockMarks);
  }
  if (!isRichText && initialRichHtmlRef.current !== null) {
    initialRichHtmlRef.current = null;
  }

  const isComposingRef = useRef<boolean>(false);
  const latestBlockTextRef = useRef<string>(block.text);
  latestBlockTextRef.current = block.text;
  const lastSelectionRef = useRef<DomSelectionOffsets>({
    start: block.text.length,
    end: block.text.length,
  });
  const pendingSelectionRef = useRef<DomSelectionOffsets | null>(null);
  const [selectionOffsets, setSelectionOffsets] = useState<DomSelectionOffsets>({
    start: block.text.length,
    end: block.text.length,
  });
  const [selectionAnchorRect, setSelectionAnchorRect] =
    useState<SelectionAnchorRect | null>(null);
  const [pendingTypingStyles, setPendingTypingStyles] = useState<
    readonly InlineTextStyle[] | null
  >(null);
  const pendingTypingStylesRef = useRef<readonly InlineTextStyle[] | null>(null);

  const setPendingStylesSync = useCallback(
    (next: readonly InlineTextStyle[] | null): void => {
      pendingTypingStylesRef.current = next;
      setPendingTypingStyles(next);
    },
    [],
  );

  const syncSelectionAnchorFromDom = useCallback((): void => {
    const el = richInputRef.current;
    const container = blockContainerRef.current;
    if (!el || !container) {
      setSelectionAnchorRect(null);
      return;
    }
    setSelectionAnchorRect(getDomSelectionAnchorRect(el, container));
  }, []);

  const variant = getTextBlockVariant(block);
  const meta = TEXT_BLOCK_VARIANT_META[variant];
  const inputId = `${idPrefix}-input-${block.id}`;
  const slashListboxId = `${idPrefix}-slash-menu-${block.id}`;
  const slashQuery =
    isSlashMenuOpen && !disabled ? parseSlashQuery(block.text) : null;
  const showSlashMenu = isSlashMenuOpen && !disabled && slashQuery !== null;
  const slashOptions = showSlashMenu ? filterSlashOptions(slashQuery) : [];
  const clampedSlashIndex =
    slashOptions.length > 0
      ? Math.max(0, Math.min(slashHighlightIndex, slashOptions.length - 1))
      : 0;
  const activeSlashOption =
    showSlashMenu && slashOptions.length > 0
      ? (slashOptions[clampedSlashIndex] ?? null)
      : null;
  const activeSlashOptionId = activeSlashOption
    ? `${slashListboxId}-option-${activeSlashOption.kind}`
    : undefined;

  const rows = Math.max(1, block.text.split('\n').length);

  const effectiveActiveStyles: readonly InlineTextStyle[] = isRichText
    ? selectionOffsets.start === selectionOffsets.end &&
      pendingTypingStyles !== null
      ? pendingTypingStyles
      : getActiveTextStylesAtSelection(
          block.text,
          blockMarks,
          selectionOffsets.start,
          selectionOffsets.end,
        )
    : [];

  // Reconcile controlled contentEditable DOM with canonical (text, marks)
  useIsomorphicLayoutEffect(() => {
    if (!isRichText) {
      return;
    }
    const el = richInputRef.current;
    if (!el || isComposingRef.current) {
      return;
    }
    const expectedHtml = renderMarksToEditableHtml(block.text, blockMarks);
    const isActive =
      typeof window !== 'undefined' && window.document.activeElement === el;

    if (el.innerHTML !== expectedHtml) {
      const restore =
        pendingSelectionRef.current ??
        (isActive ? getDomSelectionOffsets(el) : null);
      el.innerHTML = expectedHtml;
      if (isActive && restore !== null) {
        const start = Math.max(0, Math.min(restore.start, block.text.length));
        const end = Math.max(start, Math.min(restore.end, block.text.length));
        setDomSelectionOffsets(el, start, end);
        const clamped = { start, end };
        lastSelectionRef.current = clamped;
        setSelectionOffsets(clamped);
        syncSelectionAnchorFromDom();
      }
    } else if (isActive && pendingSelectionRef.current !== null) {
      const start = Math.max(
        0,
        Math.min(pendingSelectionRef.current.start, block.text.length),
      );
      const end = Math.max(
        start,
        Math.min(pendingSelectionRef.current.end, block.text.length),
      );
      setDomSelectionOffsets(el, start, end);
      const clamped = { start, end };
      lastSelectionRef.current = clamped;
      setSelectionOffsets(clamped);
      syncSelectionAnchorFromDom();
    }

    pendingSelectionRef.current = null;
  }, [isRichText, block.text, blockMarks, syncSelectionAnchorFromDom]);

  useEffect(() => {
    if (!shouldAutoFocus) {
      return;
    }
    if (!isRichText && inputRef.current) {
      const input = inputRef.current;
      input.focus();
      if (autoFocusVisualLine === 'first' || autoFocusVisualLine === 'last') {
        const offset = resolveTextareaOffsetAtVisualLine(
          input,
          autoFocusVisualLine,
          autoFocusPreferredClientX ?? null,
        );
        input.setSelectionRange(offset, offset);
      } else if (autoFocusCaret === 'start') {
        input.setSelectionRange(0, 0);
      } else if (autoFocusCaret === 'end') {
        const len = input.value.length;
        input.setSelectionRange(len, len);
      } else if (typeof autoFocusCaret === 'number') {
        const clamped = Math.max(0, Math.min(autoFocusCaret, input.value.length));
        input.setSelectionRange(clamped, clamped);
      }
      if (typeof input.scrollIntoView === 'function') {
        input.scrollIntoView({ block: 'nearest' });
      }
      onAutoFocusHandled();
      return;
    }
    if (isRichText && richInputRef.current) {
      const el = richInputRef.current;
      el.focus();
      let targetOffset = block.text.length;
      if (autoFocusVisualLine === 'first' || autoFocusVisualLine === 'last') {
        targetOffset = resolveEditableOffsetAtVisualLine(
          el,
          block.text,
          autoFocusVisualLine,
          autoFocusPreferredClientX ?? null,
        );
      } else if (autoFocusCaret === 'start') {
        targetOffset = 0;
      } else if (autoFocusCaret === 'end') {
        targetOffset = block.text.length;
      } else if (typeof autoFocusCaret === 'number') {
        targetOffset = Math.max(0, Math.min(autoFocusCaret, block.text.length));
      }
      setDomSelectionOffsets(el, targetOffset, targetOffset);
      const nextSel = { start: targetOffset, end: targetOffset };
      lastSelectionRef.current = nextSel;
      setSelectionOffsets(nextSel);
      setPendingStylesSync(null);
      if (typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'nearest' });
      }
      onAutoFocusHandled();
    }
  }, [
    isRichText,
    block.text,
    shouldAutoFocus,
    autoFocusCaret,
    autoFocusVisualLine,
    autoFocusPreferredClientX,
    onAutoFocusHandled,
    setPendingStylesSync,
  ]);

  // Track live selection changes inside focused rich-text block
  useEffect(() => {
    if (!isRichText || !isFocused || typeof window === 'undefined') {
      setSelectionAnchorRect(null);
      return;
    }
    const handleSelectionChange = (): void => {
      const el = richInputRef.current;
      if (!el || isComposingRef.current || window.document.activeElement !== el) {
        return;
      }
      // Do not clear pending typing styles when the browser fires selectionchange
      // in response to a DOM text mutation right before React's onInput commits.
      if (extractPlainTextFromEditable(el) !== latestBlockTextRef.current) {
        return;
      }
      const next = getDomSelectionOffsets(el);
      const prev = lastSelectionRef.current;
      if (next.start !== prev.start || next.end !== prev.end) {
        lastSelectionRef.current = next;
        setSelectionOffsets(next);
        setPendingStylesSync(null);
      }
      syncSelectionAnchorFromDom();
    };
    window.document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      window.document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [isRichText, isFocused, setPendingStylesSync, syncSelectionAnchorFromDom]);

  const handleToggleStyle = useCallback(
    (style: InlineTextStyle): void => {
      if (disabled || !isRichText) {
        return;
      }
      const el = richInputRef.current;
      const rawSel =
        el && typeof window !== 'undefined' && window.document.activeElement === el
          ? getDomSelectionOffsets(el)
          : lastSelectionRef.current;
      const start = Math.max(0, Math.min(rawSel.start, block.text.length));
      const end = Math.max(start, Math.min(rawSel.end, block.text.length));

      if (start < end) {
        setPendingStylesSync(null);
        const preserved = { start, end };
        lastSelectionRef.current = preserved;
        pendingSelectionRef.current = preserved;
        setSelectionOffsets(preserved);
        onToggleTextStyle(block.id, style, start, end);
        if (el && typeof window !== 'undefined' && window.document.activeElement !== el) {
          el.focus();
          setDomSelectionOffsets(el, start, end);
        }
        return;
      }

      const currentBase =
        pendingTypingStylesRef.current ??
        getActiveTextStylesAtSelection(block.text, blockMarks, start, start);
      const nextPending = currentBase.includes(style)
        ? currentBase.filter((item) => item !== style)
        : sortInlineTextStyles([...currentBase, style]);
      setPendingStylesSync(nextPending);
      if (el && typeof window !== 'undefined' && window.document.activeElement !== el) {
        el.focus();
        setDomSelectionOffsets(el, start, start);
      }
    },
    [
      disabled,
      isRichText,
      block.id,
      block.text,
      blockMarks,
      onToggleTextStyle,
      setPendingStylesSync,
    ],
  );

  // Intercept browser beforeinput formatting commands on rich text
  useEffect(() => {
    if (!isRichText || disabled) {
      return;
    }
    const el = richInputRef.current;
    if (!el) {
      return;
    }
    const handleNativeBeforeInput = (event: Event): void => {
      const inputEvent = event as InputEvent;
      const style = resolveInlineFormatBeforeInput(inputEvent.inputType);
      if (style !== null) {
        event.preventDefault();
        handleToggleStyle(style);
      }
    };
    el.addEventListener('beforeinput', handleNativeBeforeInput);
    return () => {
      el.removeEventListener('beforeinput', handleNativeBeforeInput);
    };
  }, [isRichText, disabled, handleToggleStyle]);

  const handleBlur = (event: FocusEvent<HTMLDivElement>): void => {
    const nextTarget = event.relatedTarget as Node | null;
    if (!event.currentTarget.contains(nextTarget)) {
      setPendingStylesSync(null);
      setSelectionAnchorRect(null);
      onBlurBlock(block.id);
    }
  };

  const handleTextareaCopy = (event: ClipboardEvent<HTMLTextAreaElement>): void => {
    const el = event.currentTarget;
    if (
      block.text.length > 0 &&
      el.selectionStart === 0 &&
      el.selectionEnd === block.text.length
    ) {
      event.preventDefault();
      onCopyBlock(block.id, event.clipboardData);
    }
  };

  const handleTextareaCut = (event: ClipboardEvent<HTMLTextAreaElement>): void => {
    if (disabled) {
      return;
    }
    const el = event.currentTarget;
    if (
      block.text.length > 0 &&
      el.selectionStart === 0 &&
      el.selectionEnd === block.text.length
    ) {
      event.preventDefault();
      onCopyBlock(block.id, event.clipboardData);
      onTextChange(block.id, '', { caretOffset: 0, forceNewEntry: true });
    }
  };

  const handleSlashMenuKeyDown = (
    event: KeyboardEvent<HTMLElement>,
  ): boolean => {
    if (!showSlashMenu) {
      return false;
    }
    if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
      return false;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      onDismissSlashMenu(block.id);
      return true;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (slashOptions.length > 0) {
        onSlashHighlightChange(
          stepSlashHighlightIndex(clampedSlashIndex, slashOptions.length, 'next'),
        );
      }
      return true;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (slashOptions.length > 0) {
        onSlashHighlightChange(
          stepSlashHighlightIndex(
            clampedSlashIndex,
            slashOptions.length,
            'previous',
          ),
        );
      }
      return true;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      if (activeSlashOption !== null) {
        event.preventDefault();
        if (!event.repeat) {
          onSelectSlashComponent(block.id, activeSlashOption.kind);
        }
        return true;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        onDismissSlashMenu(block.id);
        return true;
      }
    }
    return false;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (disabled || event.nativeEvent.isComposing) {
      return;
    }

    if (handleSlashMenuKeyDown(event)) {
      return;
    }

    if (
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === 'd'
    ) {
      event.preventDefault();
      if (!isFeatureBlock(block)) {
        onDuplicateBlock(block.id);
      }
      return;
    }

    if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    if (
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight' ||
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown'
    ) {
      const input = event.currentTarget;
      const start = input.selectionStart ?? 0;
      const end = input.selectionEnd ?? start;
      if (start !== end) {
        onResetPreferredCaretX();
        return;
      }
      if (event.key === 'ArrowLeft') {
        if (start === 0 && onArrowNavigate(block.id, 'left', null)) {
          event.preventDefault();
          return;
        }
        onResetPreferredCaretX();
        return;
      }
      if (event.key === 'ArrowRight') {
        if (
          start === input.value.length &&
          onArrowNavigate(block.id, 'right', null)
        ) {
          event.preventDefault();
          return;
        }
        onResetPreferredCaretX();
        return;
      }
      const visual = getTextareaCaretVisualState(input, start);
      if (event.key === 'ArrowUp') {
        if (
          visual.isFirstLine &&
          onArrowNavigate(block.id, 'up', visual.clientX)
        ) {
          event.preventDefault();
        }
        return;
      }
      if (
        visual.isLastLine &&
        onArrowNavigate(block.id, 'down', visual.clientX)
      ) {
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) {
        const start = event.currentTarget.selectionStart ?? block.text.length;
        const end = event.currentTarget.selectionEnd ?? start;
        onEnterInsertTextBlock(block.id, start, end);
      }
      return;
    }

    if (
      (event.key === 'Backspace' || event.key === 'Delete') &&
      !event.repeat &&
      block.text.length === 0 &&
      event.currentTarget.value.length === 0
    ) {
      event.preventDefault();
      onKeyboardDelete(
        block.id,
        event.key === 'Backspace' ? 'previous' : 'next',
      );
      return;
    }

    if (
      event.key === 'Backspace' &&
      !event.repeat &&
      event.currentTarget.selectionStart === 0 &&
      event.currentTarget.selectionEnd === 0
    ) {
      if (onBackspaceMergePrevious(block.id)) {
        event.preventDefault();
      }
    }
  };

  const commitRichInputFromDom = (): void => {
    const el = richInputRef.current;
    if (!el || disabled) {
      return;
    }
    if (isComposingRef.current) {
      if (extractPlainTextFromEditable(el).length > 0) {
        el.setAttribute('data-composing-text', 'true');
      } else {
        el.removeAttribute('data-composing-text');
      }
      return;
    }
    el.removeAttribute('data-composing-text');
    const nextText = extractPlainTextFromEditable(el);
    const sel = getDomSelectionOffsets(el);
    latestBlockTextRef.current = nextText;
    lastSelectionRef.current = sel;
    pendingSelectionRef.current = sel;
    setSelectionOffsets(sel);
    onTextChange(block.id, nextText, {
      caretOffset: sel.end,
      activeStyles: pendingTypingStylesRef.current,
    });
  };

  const handleRichCopy = (event: ClipboardEvent<HTMLDivElement>): void => {
    const el = richInputRef.current;
    if (!el || block.text.length === 0) {
      return;
    }
    const sel = getDomSelectionOffsets(el);
    if (sel.start === 0 && sel.end === block.text.length) {
      event.preventDefault();
      onCopyBlock(block.id, event.clipboardData);
      return;
    }
    if (sel.start < sel.end) {
      event.preventDefault();
      const selectedText = block.text.slice(sel.start, sel.end);
      const selectedMarks = sliceTextMarks(blockMarks, sel.start, sel.end);
      event.clipboardData.setData('text/plain', selectedText);
      event.clipboardData.setData(
        'text/html',
        `<p>${renderInlineMarksHtml(selectedText, selectedMarks)}</p>`,
      );
    }
  };

  const handleRichCut = (event: ClipboardEvent<HTMLDivElement>): void => {
    if (disabled) {
      return;
    }
    const el = richInputRef.current;
    if (!el || block.text.length === 0) {
      return;
    }
    const sel = getDomSelectionOffsets(el);
    if (sel.start === 0 && sel.end === block.text.length) {
      event.preventDefault();
      onCopyBlock(block.id, event.clipboardData);
      pendingSelectionRef.current = { start: 0, end: 0 };
      onTextChange(block.id, '', { caretOffset: 0, forceNewEntry: true });
      return;
    }
    if (sel.start < sel.end) {
      event.preventDefault();
      const selectedText = block.text.slice(sel.start, sel.end);
      const selectedMarks = sliceTextMarks(blockMarks, sel.start, sel.end);
      event.clipboardData.setData('text/plain', selectedText);
      event.clipboardData.setData(
        'text/html',
        `<p>${renderInlineMarksHtml(selectedText, selectedMarks)}</p>`,
      );
      const nextText = `${block.text.slice(0, sel.start)}${block.text.slice(sel.end)}`;
      pendingSelectionRef.current = { start: sel.start, end: sel.start };
      onTextChange(block.id, nextText, {
        caretOffset: sel.start,
        forceNewEntry: true,
      });
    }
  };

  const handleRichKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (disabled || event.nativeEvent.isComposing || isComposingRef.current) {
      return;
    }

    if (handleSlashMenuKeyDown(event)) {
      return;
    }

    const formatStyle = resolveInlineFormatShortcut(event);
    if (formatStyle !== null) {
      event.preventDefault();
      handleToggleStyle(formatStyle);
      return;
    }

    if (
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === 'd'
    ) {
      event.preventDefault();
      if (!isFeatureBlock(block)) {
        onDuplicateBlock(block.id);
      }
      return;
    }

    if (
      event.key === 'Enter' &&
      event.shiftKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      const el = richInputRef.current;
      const sel = el ? getDomSelectionOffsets(el) : lastSelectionRef.current;
      const start = Math.max(0, Math.min(sel.start, block.text.length));
      const end = Math.max(start, Math.min(sel.end, block.text.length));
      const nextText = `${block.text.slice(0, start)}\n${block.text.slice(end)}`;
      const nextCaret = start + 1;
      pendingSelectionRef.current = { start: nextCaret, end: nextCaret };
      onTextChange(block.id, nextText, {
        caretOffset: nextCaret,
        activeStyles: pendingTypingStylesRef.current,
      });
      return;
    }

    if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    if (
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight' ||
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown'
    ) {
      const el = richInputRef.current;
      if (!el) {
        return;
      }
      const sel = getDomSelectionOffsets(el);
      if (sel.start !== sel.end) {
        onResetPreferredCaretX();
        return;
      }
      if (event.key === 'ArrowLeft') {
        if (sel.start === 0 && onArrowNavigate(block.id, 'left', null)) {
          event.preventDefault();
          return;
        }
        onResetPreferredCaretX();
        return;
      }
      if (event.key === 'ArrowRight') {
        if (
          sel.start === block.text.length &&
          onArrowNavigate(block.id, 'right', null)
        ) {
          event.preventDefault();
          return;
        }
        onResetPreferredCaretX();
        return;
      }
      const visual = getEditableCaretVisualState(el, block.text, sel.start);
      if (event.key === 'ArrowUp') {
        if (
          visual.isFirstLine &&
          onArrowNavigate(block.id, 'up', visual.clientX)
        ) {
          event.preventDefault();
        }
        return;
      }
      if (
        visual.isLastLine &&
        onArrowNavigate(block.id, 'down', visual.clientX)
      ) {
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) {
        const el = richInputRef.current;
        const sel = el ? getDomSelectionOffsets(el) : lastSelectionRef.current;
        onEnterInsertTextBlock(block.id, sel.start, sel.end);
      }
      return;
    }

    if (
      (event.key === 'Backspace' || event.key === 'Delete') &&
      !event.repeat &&
      block.text.length === 0 &&
      richInputRef.current &&
      extractPlainTextFromEditable(richInputRef.current).length === 0
    ) {
      event.preventDefault();
      onKeyboardDelete(
        block.id,
        event.key === 'Backspace' ? 'previous' : 'next',
      );
      return;
    }

    if (event.key === 'Backspace' && !event.repeat && richInputRef.current) {
      const sel = getDomSelectionOffsets(richInputRef.current);
      if (sel.start === 0 && sel.end === 0 && onBackspaceMergePrevious(block.id)) {
        event.preventDefault();
      }
    }
  };

  const showSelectionFormatBar =
    isRichText &&
    isFocused &&
    !disabled &&
    selectionOffsets.start < selectionOffsets.end &&
    selectionAnchorRect !== null;

  return (
    <div
      ref={blockContainerRef}
      data-d-editor-block=""
      data-block-id={block.id}
      data-block-type={block.type}
      data-block-variant={variant}
      data-block-focused={isFocused ? 'true' : 'false'}
      data-heading-level={block.type === 'heading' ? String(block.level) : undefined}
      onFocus={() => onFocusBlock(block.id)}
      onBlur={handleBlur}
      style={{
        position: 'relative',
      }}
    >
      {isMenuOpen && !showSelectionFormatBar ? (
        <FloatingTextMenuBar
          blockId={block.id}
          menuId={menuId}
          inputId={inputId}
          variant={variant}
          label={meta.label}
          disabled={disabled}
          onVariantChange={onVariantChange}
          onCopy={(id) => {
            onCloseMenu(id);
            onCopyBlock(id);
          }}
          onCut={(id) => onCutBlock(id)}
          onDuplicate={onDuplicateBlock}
        />
      ) : null}

      {showSelectionFormatBar ? (
        <FloatingSelectionFormatBar
          blockId={block.id}
          inputId={inputId}
          anchor={selectionAnchorRect}
          disabled={disabled}
          activeStyles={effectiveActiveStyles}
          onToggleStyle={handleToggleStyle}
        />
      ) : null}

      {showSlashMenu ? (
        <SlashCommandMenu
          blockId={block.id}
          listboxId={slashListboxId}
          options={slashOptions}
          highlightedIndex={clampedSlashIndex}
          disabled={disabled}
          onHighlightChange={onSlashHighlightChange}
          onSelect={(kind) => onSelectSlashComponent(block.id, kind)}
        />
      ) : null}

      {isRichText ? (
        <div
          ref={richInputRef}
          id={inputId}
          role={showSlashMenu ? 'combobox' : 'textbox'}
          aria-multiline="true"
          aria-label={`${meta.label} content`}
          aria-disabled={disabled ? 'true' : undefined}
          aria-expanded={showSlashMenu ? true : undefined}
          aria-haspopup={showSlashMenu ? 'listbox' : undefined}
          aria-autocomplete={showSlashMenu ? 'list' : undefined}
          aria-controls={showSlashMenu ? slashListboxId : undefined}
          aria-activedescendant={showSlashMenu ? activeSlashOptionId : undefined}
          contentEditable={!disabled}
          suppressContentEditableWarning
          enterKeyHint="next"
          data-d-editor-text-input={block.id}
          data-d-editor-rich-input=""
          data-empty={block.text.length === 0 ? 'true' : 'false'}
          data-placeholder={meta.placeholder}
          dangerouslySetInnerHTML={{ __html: initialRichHtmlRef.current ?? '' }}
          onInput={() => {
            onResetPreferredCaretX();
            commitRichInputFromDom();
          }}
          onMouseDown={onResetPreferredCaretX}
          onFocus={() => {
            if (richInputRef.current) {
              const sel = getDomSelectionOffsets(richInputRef.current);
              lastSelectionRef.current = sel;
              setSelectionOffsets(sel);
              syncSelectionAnchorFromDom();
            }
          }}
          onCompositionStart={(event) => {
            isComposingRef.current = true;
            event.currentTarget.setAttribute('data-composing-text', 'true');
          }}
          onCompositionUpdate={(event) => {
            if (extractPlainTextFromEditable(event.currentTarget).length > 0) {
              event.currentTarget.setAttribute('data-composing-text', 'true');
            } else {
              event.currentTarget.removeAttribute('data-composing-text');
            }
          }}
          onCompositionEnd={(event) => {
            isComposingRef.current = false;
            event.currentTarget.removeAttribute('data-composing-text');
            commitRichInputFromDom();
          }}
          onKeyDown={handleRichKeyDown}
          onKeyUp={() => {
            if (richInputRef.current) {
              const sel = getDomSelectionOffsets(richInputRef.current);
              lastSelectionRef.current = sel;
              setSelectionOffsets(sel);
              syncSelectionAnchorFromDom();
            }
          }}
          onMouseUp={() => {
            if (richInputRef.current) {
              const sel = getDomSelectionOffsets(richInputRef.current);
              lastSelectionRef.current = sel;
              setSelectionOffsets(sel);
              syncSelectionAnchorFromDom();
            }
          }}
          onCopy={handleRichCopy}
          onCut={handleRichCut}
          onPaste={(event) => {
            const sel = richInputRef.current
              ? getDomSelectionOffsets(richInputRef.current)
              : lastSelectionRef.current;
            onPasteInText(block, event, sel);
          }}
          style={{
            ...meta.typographyStyle,
            display: 'block',
            width: '100%',
            minHeight: '1.65em',
            boxSizing: 'border-box',
            margin: 0,
            padding: 0,
            border: 'none',
            outline: 'none',
            backgroundColor: 'transparent',
            color: 'inherit',
            fontFamily: 'inherit',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        />
      ) : (
        <textarea
          ref={inputRef}
          id={inputId}
          role={showSlashMenu ? 'combobox' : undefined}
          aria-label={`${meta.label} content`}
          aria-expanded={showSlashMenu ? true : undefined}
          aria-haspopup={showSlashMenu ? 'listbox' : undefined}
          aria-autocomplete={showSlashMenu ? 'list' : undefined}
          aria-controls={showSlashMenu ? slashListboxId : undefined}
          aria-activedescendant={showSlashMenu ? activeSlashOptionId : undefined}
          value={block.text}
          rows={rows}
          disabled={disabled}
          enterKeyHint="next"
          placeholder={meta.placeholder}
          data-d-editor-text-input={block.id}
          onChange={(event) => {
            onResetPreferredCaretX();
            onTextChange(block.id, event.target.value, {
              caretOffset: event.target.selectionStart,
            });
          }}
          onMouseDown={onResetPreferredCaretX}
          onCopy={handleTextareaCopy}
          onCut={handleTextareaCut}
          onPaste={(event) => onPasteInText(block, event)}
          onKeyDown={handleKeyDown}
          style={{
            ...AUTO_SIZING_TEXTAREA_STYLE,
            ...meta.typographyStyle,
            display: 'block',
            width: '100%',
            height: 'auto',
            boxSizing: 'border-box',
            margin: 0,
            padding: 0,
            border: 'none',
            outline: 'none',
            backgroundColor: 'transparent',
            color: 'inherit',
            fontFamily: 'inherit',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            overflow: 'hidden',
            resize: 'none',
          }}
        />
      )}
    </div>
  );
}

type ImageRetrySource =
  | { readonly kind: 'file'; readonly file: File }
  | { readonly kind: 'remote-url'; readonly url: string };

type PendingImageUploadTask =
  | { readonly id: number; readonly kind: 'file'; readonly file: File }
  | { readonly id: number; readonly kind: 'remote-url'; readonly url: string };

type ImageUploadState =
  | { readonly status: 'idle' }
  | {
    readonly status: 'uploading';
    readonly previewUrl: string | null;
    readonly progress: number | null;
  }
  | {
    readonly status: 'error';
    readonly message: string;
    readonly retrySource: ImageRetrySource | null;
  };

interface EditableImageBlockItemProps {
  readonly block: ImageLikeBlock;
  readonly idPrefix: string;
  readonly menuId: string;
  readonly anchorMenuInsideTop?: boolean;
  readonly isFocused: boolean;
  readonly isMenuOpen: boolean;
  readonly shouldAutoFocus: boolean;
  readonly autoFocusField?:
    | HistorySelectionField
    | 'choose-image'
    | null
    | undefined;
  readonly autoFocusCaret?: TextCaretPlacement | number | null | undefined;
  readonly autoFocusVisualLine?: 'first' | 'last' | null | undefined;
  readonly autoFocusPreferredClientX?: number | null | undefined;
  readonly disabled: boolean;
  readonly imageConfig: DEditorImageConfig | undefined;
  readonly onImportImageUrl: ImageUrlImportHandler | undefined;
  readonly pendingUploadTask: PendingImageUploadTask | undefined;
  readonly onPendingUploadSettled: (blockId: string, taskId: number) => void;
  readonly onFocusBlock: (blockId: string) => void;
  readonly onBlurBlock: (blockId: string) => void;
  readonly onCloseMenu: (blockId: string) => void;
  readonly onAutoFocusHandled: () => void;
  readonly onImageChange: (
    blockId: string,
    patch: UpdateImageBlockPatch,
    meta?: ImageChangeMeta,
  ) => void;
  readonly onToggleCaptionStyle: (
    blockId: string,
    style: InlineTextStyle,
    selectionStart: number,
    selectionEnd: number,
  ) => void;
  readonly onArrowNavigate: (
    blockId: string,
    field: 'block' | 'caption',
    direction: ArrowNavigationDirection,
    caretClientX: number | null,
  ) => boolean;
  readonly onResetPreferredCaretX: () => void;
  readonly onEnterInsertTextBlock: (blockId: string) => void;
  readonly onKeyboardDelete: (
    blockId: string,
    direction: DeleteFocusDirection,
  ) => void;
  readonly onCopyBlock: (blockId: string, nativeData?: DataTransfer | null) => void;
  readonly onCutBlock: (blockId: string, nativeData?: DataTransfer | null) => void;
  readonly onDuplicateBlock: (blockId: string) => void;
  readonly onPasteAfterBlock: (
    blockId: string,
    event: ClipboardEvent<HTMLDivElement>,
  ) => void;
}

function revokePreviewUrl(url: string | null): void {
  if (
    url &&
    typeof URL !== 'undefined' &&
    typeof URL.revokeObjectURL === 'function'
  ) {
    URL.revokeObjectURL(url);
  }
}

interface RichImageCaptionEditorProps {
  readonly blockId: string;
  readonly inputId: string;
  readonly caption: string;
  readonly captionMarks: readonly TextMark[] | undefined;
  readonly inputRef: RefObject<HTMLDivElement | null>;
  readonly disabled: boolean;
  readonly onCaptionChange: (
    nextCaption: string,
    meta?: {
      readonly caretOffset?: number | null;
      readonly activeStyles?: readonly InlineTextStyle[] | null;
      readonly forceNewEntry?: boolean;
    },
  ) => void;
  readonly onToggleCaptionStyle: (
    style: InlineTextStyle,
    selectionStart: number,
    selectionEnd: number,
  ) => void;
  readonly onArrowNavigate: (
    direction: ArrowNavigationDirection,
    caretClientX: number | null,
  ) => boolean;
  readonly onResetPreferredCaretX: () => void;
}

function RichImageCaptionEditor({
  blockId,
  inputId,
  caption,
  captionMarks,
  inputRef,
  disabled,
  onCaptionChange,
  onToggleCaptionStyle,
  onArrowNavigate,
  onResetPreferredCaretX,
}: RichImageCaptionEditorProps): ReactElement {
  const initialHtmlRef = useRef<string | null>(null);
  if (initialHtmlRef.current === null) {
    initialHtmlRef.current = renderMarksToEditableHtml(caption, captionMarks);
  }
  const isComposingRef = useRef<boolean>(false);
  const latestCaptionRef = useRef<string>(caption);
  latestCaptionRef.current = caption;
  const lastSelectionRef = useRef<DomSelectionOffsets>({
    start: caption.length,
    end: caption.length,
  });
  const pendingSelectionRef = useRef<DomSelectionOffsets | null>(null);
  const pendingTypingStylesRef = useRef<readonly InlineTextStyle[] | null>(null);

  useIsomorphicLayoutEffect(() => {
    const el = inputRef.current;
    if (!el || isComposingRef.current) {
      return;
    }
    const expectedHtml = renderMarksToEditableHtml(caption, captionMarks);
    const isActive =
      typeof window !== 'undefined' && window.document.activeElement === el;

    if (el.innerHTML !== expectedHtml) {
      const restore =
        pendingSelectionRef.current ??
        (isActive ? getDomSelectionOffsets(el) : null);
      el.innerHTML = expectedHtml;
      if (isActive && restore !== null) {
        const start = Math.max(0, Math.min(restore.start, caption.length));
        const end = Math.max(start, Math.min(restore.end, caption.length));
        setDomSelectionOffsets(el, start, end);
        lastSelectionRef.current = { start, end };
      }
    } else if (isActive && pendingSelectionRef.current !== null) {
      const start = Math.max(
        0,
        Math.min(pendingSelectionRef.current.start, caption.length),
      );
      const end = Math.max(
        start,
        Math.min(pendingSelectionRef.current.end, caption.length),
      );
      setDomSelectionOffsets(el, start, end);
      lastSelectionRef.current = { start, end };
    }

    pendingSelectionRef.current = null;
  }, [caption, captionMarks, inputRef]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleSelectionChange = (): void => {
      const el = inputRef.current;
      if (!el || isComposingRef.current || window.document.activeElement !== el) {
        return;
      }
      if (extractPlainTextFromEditable(el) !== latestCaptionRef.current) {
        return;
      }
      const next = getDomSelectionOffsets(el);
      const prev = lastSelectionRef.current;
      if (next.start !== prev.start || next.end !== prev.end) {
        lastSelectionRef.current = next;
        pendingTypingStylesRef.current = null;
      }
    };
    window.document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      window.document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [inputRef]);

  const handleToggleStyle = useCallback(
    (style: InlineTextStyle): void => {
      if (disabled) {
        return;
      }
      const el = inputRef.current;
      const rawSel =
        el && typeof window !== 'undefined' && window.document.activeElement === el
          ? getDomSelectionOffsets(el)
          : lastSelectionRef.current;
      const start = Math.max(0, Math.min(rawSel.start, caption.length));
      const end = Math.max(start, Math.min(rawSel.end, caption.length));

      if (start < end) {
        pendingTypingStylesRef.current = null;
        const preserved = { start, end };
        lastSelectionRef.current = preserved;
        pendingSelectionRef.current = preserved;
        onToggleCaptionStyle(style, start, end);
        return;
      }

      const currentBase =
        pendingTypingStylesRef.current ??
        getActiveTextStylesAtSelection(caption, captionMarks, start, start);
      const nextPending = currentBase.includes(style)
        ? currentBase.filter((item) => item !== style)
        : sortInlineTextStyles([...currentBase, style]);
      pendingTypingStylesRef.current = nextPending;
    },
    [disabled, inputRef, caption, captionMarks, onToggleCaptionStyle],
  );

  useEffect(() => {
    if (disabled) {
      return;
    }
    const el = inputRef.current;
    if (!el) {
      return;
    }
    const handleNativeBeforeInput = (event: Event): void => {
      const inputEvent = event as InputEvent;
      const style = resolveInlineFormatBeforeInput(inputEvent.inputType);
      if (style !== null) {
        event.preventDefault();
        handleToggleStyle(style);
      }
    };
    el.addEventListener('beforeinput', handleNativeBeforeInput);
    return () => {
      el.removeEventListener('beforeinput', handleNativeBeforeInput);
    };
  }, [disabled, inputRef, handleToggleStyle]);

  const commitFromDom = (): void => {
    const el = inputRef.current;
    if (!el || disabled) {
      return;
    }
    if (isComposingRef.current) {
      if (extractPlainTextFromEditable(el).length > 0) {
        el.setAttribute('data-composing-text', 'true');
      } else {
        el.removeAttribute('data-composing-text');
      }
      return;
    }
    el.removeAttribute('data-composing-text');
    const nextText = extractPlainTextFromEditable(el);
    const sel = getDomSelectionOffsets(el);
    latestCaptionRef.current = nextText;
    lastSelectionRef.current = sel;
    pendingSelectionRef.current = sel;
    onCaptionChange(nextText, {
      caretOffset: sel.end,
      activeStyles: pendingTypingStylesRef.current,
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (disabled || event.nativeEvent.isComposing || isComposingRef.current) {
      return;
    }
    const formatStyle = resolveInlineFormatShortcut(event);
    if (formatStyle !== null) {
      event.preventDefault();
      event.stopPropagation();
      handleToggleStyle(formatStyle);
      return;
    }
    if (
      event.key === 'Enter' &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      event.stopPropagation();
      const el = inputRef.current;
      const sel = el ? getDomSelectionOffsets(el) : lastSelectionRef.current;
      const start = Math.max(0, Math.min(sel.start, caption.length));
      const end = Math.max(start, Math.min(sel.end, caption.length));
      const nextText = `${caption.slice(0, start)}\n${caption.slice(end)}`;
      const nextCaret = start + 1;
      latestCaptionRef.current = nextText;
      pendingSelectionRef.current = { start: nextCaret, end: nextCaret };
      onCaptionChange(nextText, {
        caretOffset: nextCaret,
        activeStyles: pendingTypingStylesRef.current,
      });
      return;
    }

    if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    if (
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight' ||
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown'
    ) {
      const el = inputRef.current;
      if (!el) {
        return;
      }
      const sel = getDomSelectionOffsets(el);
      if (sel.start !== sel.end) {
        onResetPreferredCaretX();
        return;
      }
      if (event.key === 'ArrowLeft') {
        if (sel.start === 0 && onArrowNavigate('left', null)) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onResetPreferredCaretX();
        return;
      }
      if (event.key === 'ArrowRight') {
        if (sel.start === caption.length && onArrowNavigate('right', null)) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onResetPreferredCaretX();
        return;
      }
      const visual = getEditableCaretVisualState(el, caption, sel.start);
      if (event.key === 'ArrowUp') {
        if (visual.isFirstLine && onArrowNavigate('up', visual.clientX)) {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }
      if (visual.isLastLine && onArrowNavigate('down', visual.clientX)) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
  };

  const handleCopy = (event: ClipboardEvent<HTMLDivElement>): void => {
    const el = inputRef.current;
    if (!el || caption.length === 0) {
      return;
    }
    const sel = getDomSelectionOffsets(el);
    if (sel.start < sel.end) {
      event.preventDefault();
      event.stopPropagation();
      const selectedText = caption.slice(sel.start, sel.end);
      const selectedMarks = sliceTextMarks(captionMarks, sel.start, sel.end);
      event.clipboardData.setData('text/plain', selectedText);
      event.clipboardData.setData(
        'text/html',
        `<p>${renderInlineMarksHtml(selectedText, selectedMarks)}</p>`,
      );
    }
  };

  const handleCut = (event: ClipboardEvent<HTMLDivElement>): void => {
    if (disabled) {
      return;
    }
    const el = inputRef.current;
    if (!el || caption.length === 0) {
      return;
    }
    const sel = getDomSelectionOffsets(el);
    if (sel.start < sel.end) {
      event.preventDefault();
      event.stopPropagation();
      const selectedText = caption.slice(sel.start, sel.end);
      const selectedMarks = sliceTextMarks(captionMarks, sel.start, sel.end);
      event.clipboardData.setData('text/plain', selectedText);
      event.clipboardData.setData(
        'text/html',
        `<p>${renderInlineMarksHtml(selectedText, selectedMarks)}</p>`,
      );
      const nextText = `${caption.slice(0, sel.start)}${caption.slice(sel.end)}`;
      latestCaptionRef.current = nextText;
      pendingSelectionRef.current = { start: sel.start, end: sel.start };
      onCaptionChange(nextText, {
        caretOffset: sel.start,
        forceNewEntry: true,
      });
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>): void => {
    if (disabled) {
      return;
    }
    const plain = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
    if (plain.length === 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const el = inputRef.current;
    const sel = el ? getDomSelectionOffsets(el) : lastSelectionRef.current;
    const start = Math.max(0, Math.min(sel.start, caption.length));
    const end = Math.max(start, Math.min(sel.end, caption.length));
    const nextText = `${caption.slice(0, start)}${plain}${caption.slice(end)}`;
    const nextCaret = start + plain.length;
    latestCaptionRef.current = nextText;
    pendingSelectionRef.current = { start: nextCaret, end: nextCaret };
    onCaptionChange(nextText, {
      caretOffset: nextCaret,
      activeStyles: pendingTypingStylesRef.current,
      forceNewEntry: true,
    });
  };

  return (
    <figcaption style={{ marginTop: '6px' }}>
      <div
        ref={inputRef}
        id={inputId}
        role="textbox"
        aria-multiline="true"
        aria-label="Image caption"
        aria-disabled={disabled ? 'true' : undefined}
        contentEditable={!disabled}
        suppressContentEditableWarning
        data-d-editor-image-caption={blockId}
        data-d-editor-rich-input=""
        data-empty={caption.length === 0 ? 'true' : 'false'}
        data-placeholder="Add a caption…"
        dangerouslySetInnerHTML={{ __html: initialHtmlRef.current ?? '' }}
        onInput={() => {
          onResetPreferredCaretX();
          commitFromDom();
        }}
        onMouseDown={onResetPreferredCaretX}
        onFocus={() => {
          if (inputRef.current) {
            lastSelectionRef.current = getDomSelectionOffsets(inputRef.current);
          }
        }}
        onBlur={() => {
          pendingTypingStylesRef.current = null;
        }}
        onCompositionStart={(event) => {
          isComposingRef.current = true;
          event.currentTarget.setAttribute('data-composing-text', 'true');
        }}
        onCompositionUpdate={(event) => {
          if (extractPlainTextFromEditable(event.currentTarget).length > 0) {
            event.currentTarget.setAttribute('data-composing-text', 'true');
          } else {
            event.currentTarget.removeAttribute('data-composing-text');
          }
        }}
        onCompositionEnd={(event) => {
          isComposingRef.current = false;
          event.currentTarget.removeAttribute('data-composing-text');
          commitFromDom();
        }}
        onKeyDown={handleKeyDown}
        onKeyUp={() => {
          if (inputRef.current) {
            lastSelectionRef.current = getDomSelectionOffsets(inputRef.current);
          }
        }}
        onMouseUp={() => {
          if (inputRef.current) {
            lastSelectionRef.current = getDomSelectionOffsets(inputRef.current);
          }
        }}
        onCopy={handleCopy}
        onCut={handleCut}
        onPaste={handlePaste}
        style={{
          display: 'block',
          width: '100%',
          minHeight: '1.45em',
          boxSizing: 'border-box',
          margin: 0,
          padding: 0,
          border: 'none',
          outline: 'none',
          backgroundColor: 'transparent',
          color: '#64748b',
          fontFamily: 'inherit',
          fontSize: '0.875rem',
          lineHeight: 1.45,
          textAlign: 'center',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}
      />
    </figcaption>
  );
}

function EditableImageBlockItem({
  block,
  idPrefix,
  menuId,
  anchorMenuInsideTop = false,
  isFocused,
  isMenuOpen,
  shouldAutoFocus,
  autoFocusField,
  autoFocusCaret,
  autoFocusVisualLine,
  autoFocusPreferredClientX,
  disabled,
  imageConfig,
  onImportImageUrl,
  pendingUploadTask,
  onPendingUploadSettled,
  onFocusBlock,
  onBlurBlock,
  onCloseMenu,
  onAutoFocusHandled,
  onImageChange,
  onToggleCaptionStyle,
  onArrowNavigate,
  onResetPreferredCaretX,
  onEnterInsertTextBlock,
  onKeyboardDelete,
  onCopyBlock,
  onCutBlock,
  onDuplicateBlock,
  onPasteAfterBlock,
}: EditableImageBlockItemProps): ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chooseImageButtonRef = useRef<HTMLButtonElement | null>(null);
  const altInputRef = useRef<HTMLInputElement | null>(null);
  const captionInputRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activePreviewUrlRef = useRef<string | null>(null);
  const activeTaskIdRef = useRef<number | null>(null);
  const lastStartedTaskIdRef = useRef<number | null>(null);
  const decodedFallbackAbortRef = useRef<AbortController | null>(null);
  const decodedFallbackUrlRef = useRef<string | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const onPendingUploadSettledRef = useRef(onPendingUploadSettled);
  onPendingUploadSettledRef.current = onPendingUploadSettled;

  const [uploadState, setUploadState] = useState<ImageUploadState>({ status: 'idle' });
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [decodedFallback, setDecodedFallback] = useState<{
    readonly sourceSrc: string;
    readonly objectUrl: string;
  } | null>(null);

  const altInputId = `${idPrefix}-image-alt-${block.id}`;
  const accept = imageConfig?.accept ?? 'image/*,.heic,.heif';
  const hasUploadHandler = Boolean(imageConfig?.onUpload);
  const isUploading = uploadState.status === 'uploading';
  const canUpload = !disabled && hasUploadHandler && !isUploading;

  const settleTaskIfActive = (taskId: number | undefined): void => {
    if (taskId === undefined) {
      return;
    }
    if (activeTaskIdRef.current === taskId) {
      activeTaskIdRef.current = null;
    }
    onPendingUploadSettledRef.current(block.id, taskId);
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      const pendingTaskId = activeTaskIdRef.current;
      activeTaskIdRef.current = null;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      revokePreviewUrl(activePreviewUrlRef.current);
      activePreviewUrlRef.current = null;
      decodedFallbackAbortRef.current?.abort();
      decodedFallbackAbortRef.current = null;
      revokePreviewUrl(decodedFallbackUrlRef.current);
      decodedFallbackUrlRef.current = null;
      if (pendingTaskId !== null) {
        onPendingUploadSettledRef.current(block.id, pendingTaskId);
      }
    };
  }, [block.id]);

  useEffect(() => {
    decodedFallbackAbortRef.current?.abort();
    decodedFallbackAbortRef.current = null;
    if (decodedFallbackUrlRef.current !== null) {
      revokePreviewUrl(decodedFallbackUrlRef.current);
      decodedFallbackUrlRef.current = null;
    }
    setDecodedFallback(null);
  }, [block.src]);

  useEffect(() => {
    if (!shouldAutoFocus) {
      return;
    }
    if (autoFocusField === 'alt' && altInputRef.current) {
      const input = altInputRef.current;
      input.focus();
      if (typeof autoFocusCaret === 'number') {
        const clamped = Math.max(0, Math.min(autoFocusCaret, input.value.length));
        input.setSelectionRange(clamped, clamped);
      }
      onAutoFocusHandled();
      return;
    }
    if (autoFocusField === 'caption' && captionInputRef.current) {
      const el = captionInputRef.current;
      const caption = block.caption ?? '';
      el.focus();
      let target = caption.length;
      if (autoFocusVisualLine === 'first' || autoFocusVisualLine === 'last') {
        target = resolveEditableOffsetAtVisualLine(
          el,
          caption,
          autoFocusVisualLine,
          autoFocusPreferredClientX ?? null,
        );
      } else if (autoFocusCaret === 'start') {
        target = 0;
      } else if (autoFocusCaret === 'end') {
        target = caption.length;
      } else if (typeof autoFocusCaret === 'number') {
        target = Math.max(0, Math.min(autoFocusCaret, caption.length));
      }
      setDomSelectionOffsets(el, target, target);
      if (typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'nearest' });
      }
      onAutoFocusHandled();
      return;
    }
    if (autoFocusField === 'choose-image') {
      const target = chooseImageButtonRef.current ?? containerRef.current;
      if (target) {
        target.focus();
        if (typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ block: 'nearest' });
        }
        onAutoFocusHandled();
      }
      return;
    }
    if (containerRef.current) {
      containerRef.current.focus();
      if (typeof containerRef.current.scrollIntoView === 'function') {
        containerRef.current.scrollIntoView({ block: 'nearest' });
      }
      onAutoFocusHandled();
    }
  }, [
    shouldAutoFocus,
    autoFocusField,
    autoFocusCaret,
    autoFocusVisualLine,
    autoFocusPreferredClientX,
    block.caption,
    onAutoFocusHandled,
  ]);

  const handleBlur = (event: FocusEvent<HTMLDivElement>): void => {
    const nextTarget = event.relatedTarget as Node | null;
    if (!event.currentTarget.contains(nextTarget)) {
      onBlurBlock(block.id);
    }
  };

  const triggerFilePicker = (): void => {
    if (!canUpload) {
      return;
    }
    fileInputRef.current?.click();
  };

  const cancelUpload = (): void => {
    const pendingTaskId = activeTaskIdRef.current;
    activeTaskIdRef.current = null;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    revokePreviewUrl(activePreviewUrlRef.current);
    activePreviewUrlRef.current = null;
    setUploadState({ status: 'idle' });
    if (pendingTaskId !== null) {
      onPendingUploadSettledRef.current(block.id, pendingTaskId);
    }
  };

  const startUpload = async (file: File, taskId?: number): Promise<void> => {
    const uploadHandler = imageConfig?.onUpload;
    if (!uploadHandler || disabled) {
      settleTaskIfActive(taskId);
      return;
    }

    abortControllerRef.current?.abort();
    revokePreviewUrl(activePreviewUrlRef.current);
    activePreviewUrlRef.current = null;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    if (taskId !== undefined) {
      activeTaskIdRef.current = taskId;
    }

    let previewUrl: string | null = null;

    setFailedSrc(null);
    setUploadState({
      status: 'uploading',
      previewUrl: null,
      progress: null,
    });

    try {
      const needsHeicConversion = await isHeicFile(file);
      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }

      const preparedFile = needsHeicConversion
        ? await normalizeImageFileForUpload(file)
        : file;
      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }

      if (
        imageConfig.maxSizeBytes !== undefined &&
        preparedFile.size > imageConfig.maxSizeBytes
      ) {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setUploadState({
          status: 'error',
          message: `Image exceeds maximum size (${formatMaxSize(imageConfig.maxSizeBytes)}).`,
          retrySource: null,
        });
        return;
      }

      previewUrl =
        typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
          ? URL.createObjectURL(preparedFile)
          : null;
      activePreviewUrlRef.current = previewUrl;
      setUploadState({
        status: 'uploading',
        previewUrl,
        progress: null,
      });

      const result = await uploadHandler(preparedFile, {
        blockId: block.id,
        signal: controller.signal,
        onProgress: (rawProgress) => {
          if (!isMountedRef.current || controller.signal.aborted) {
            return;
          }
          const clamped = Math.max(0, Math.min(100, Math.round(rawProgress)));
          setUploadState((current) =>
            current.status === 'uploading'
              ? { ...current, progress: clamped }
              : current,
          );
        },
      });

      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }

      if (!result || typeof result.src !== 'string' || !isSafeImageSrc(result.src)) {
        throw new Error('Upload handler must return a valid http(s), relative, or data:image URL.');
      }

      const patch: UpdateImageBlockPatch =
        block.alt.length === 0 && typeof result.alt === 'string'
          ? { src: result.src, alt: result.alt }
          : { src: result.src };

      revokePreviewUrl(previewUrl);
      if (activePreviewUrlRef.current === previewUrl) {
        activePreviewUrlRef.current = null;
      }
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }

      setUploadState({ status: 'idle' });
      onImageChange(block.id, patch, { fromUpload: true });
    } catch (error: unknown) {
      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }
      revokePreviewUrl(previewUrl);
      if (activePreviewUrlRef.current === previewUrl) {
        activePreviewUrlRef.current = null;
      }
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      const message =
        error instanceof Error && error.message.length > 0
          ? error.message
          : 'Failed to upload image.';
      setUploadState({
        status: 'error',
        message,
        retrySource: { kind: 'file', file },
      });
    } finally {
      settleTaskIfActive(taskId);
    }
  };

  const startRemoteUrlImport = async (
    url: string,
    taskId?: number,
  ): Promise<void> => {
    if (!onImportImageUrl || disabled) {
      settleTaskIfActive(taskId);
      return;
    }

    abortControllerRef.current?.abort();
    revokePreviewUrl(activePreviewUrlRef.current);
    activePreviewUrlRef.current = null;

    const controller = new AbortController();
    abortControllerRef.current = controller;
    if (taskId !== undefined) {
      activeTaskIdRef.current = taskId;
    }

    setFailedSrc(null);
    setUploadState({
      status: 'uploading',
      previewUrl: null,
      progress: null,
    });

    try {
      const result = await onImportImageUrl(url, {
        blockId: block.id,
        signal: controller.signal,
        onProgress: (rawProgress) => {
          if (!isMountedRef.current || controller.signal.aborted) {
            return;
          }
          const clamped = Math.max(0, Math.min(100, Math.round(rawProgress)));
          setUploadState((current) =>
            current.status === 'uploading'
              ? { ...current, progress: clamped }
              : current,
          );
        },
      });

      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }

      if (!result || typeof result.src !== 'string' || !isSafeImageSrc(result.src)) {
        throw new Error('Image import handler must return a valid http(s), relative, or data:image URL.');
      }

      const patch: UpdateImageBlockPatch =
        block.alt.length === 0 && typeof result.alt === 'string'
          ? { src: result.src, alt: result.alt }
          : { src: result.src };

      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setUploadState({ status: 'idle' });
      onImageChange(block.id, patch, { fromUpload: true });
    } catch (error: unknown) {
      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      const message =
        error instanceof Error && error.message.length > 0
          ? error.message
          : 'Failed to import image.';
      setUploadState({
        status: 'error',
        message,
        retrySource: { kind: 'remote-url', url },
      });
    } finally {
      settleTaskIfActive(taskId);
    }
  };

  useEffect(() => {
    if (!pendingUploadTask) {
      return;
    }
    if (lastStartedTaskIdRef.current === pendingUploadTask.id) {
      return;
    }
    lastStartedTaskIdRef.current = pendingUploadTask.id;
    if (pendingUploadTask.kind === 'file') {
      void startUpload(pendingUploadTask.file, pendingUploadTask.id);
    } else {
      void startRemoteUrlImport(pendingUploadTask.url, pendingUploadTask.id);
    }
  });

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    containerRef.current?.focus();
    void startUpload(file);
  };

  const previewSrc =
    uploadState.status === 'uploading' ? uploadState.previewUrl : null;
  const hasPersistedSafeSrc = isSafeImageSrc(block.src);
  const displaySrc = previewSrc ?? (hasPersistedSafeSrc ? block.src : null);
  const effectiveDisplaySrc =
    displaySrc !== null && decodedFallback?.sourceSrc === displaySrc
      ? decodedFallback.objectUrl
      : displaySrc;
  const hasInvalidPersistedSrc = block.src.trim().length > 0 && !hasPersistedSafeSrc;
  const imageLoadFailed = displaySrc !== null && failedSrc === displaySrc;
  const captionText = block.caption ?? '';

  const handleImageElementError = (): void => {
    if (displaySrc === null) {
      return;
    }
    if (decodedFallback?.sourceSrc === displaySrc) {
      setFailedSrc(displaySrc);
      return;
    }

    decodedFallbackAbortRef.current?.abort();
    const controller = new AbortController();
    decodedFallbackAbortRef.current = controller;

    void tryDecodeHeicSrcToObjectUrl(displaySrc, controller.signal).then(
      (decodedUrl) => {
        if (!isMountedRef.current || controller.signal.aborted) {
          revokePreviewUrl(decodedUrl);
          return;
        }
        if (decodedUrl !== null) {
          revokePreviewUrl(decodedFallbackUrlRef.current);
          decodedFallbackUrlRef.current = decodedUrl;
          setDecodedFallback({ sourceSrc: displaySrc, objectUrl: decodedUrl });
          setFailedSrc(null);
        } else {
          setFailedSrc(displaySrc);
        }
      },
    );
  };

  const isNestedTextInput = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) {
      return false;
    }
    return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
  };

  const handleContainerKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (disabled || isNestedTextInput(event.target) || event.nativeEvent.isComposing) {
      return;
    }

    if (
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === 'd'
    ) {
      event.preventDefault();
      if (!isFeatureBlock(block)) {
        onDuplicateBlock(block.id);
      }
      return;
    }

    if (
      event.target !== event.currentTarget ||
      event.shiftKey ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    ) {
      return;
    }

    if (
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown' ||
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight'
    ) {
      const direction: ArrowNavigationDirection =
        event.key === 'ArrowUp'
          ? 'up'
          : event.key === 'ArrowDown'
            ? 'down'
            : event.key === 'ArrowLeft'
              ? 'left'
              : 'right';
      if (onArrowNavigate(block.id, 'block', direction, null)) {
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) {
        onEnterInsertTextBlock(block.id);
      }
      return;
    }

    if (!event.repeat && (event.key === 'Backspace' || event.key === 'Delete')) {
      event.preventDefault();
      if (isFeatureBlock(block)) {
        return;
      }
      cancelUpload();
      onKeyboardDelete(
        block.id,
        event.key === 'Backspace' ? 'previous' : 'next',
      );
    }
  };

  const handleImageBlockCopy = (event: ClipboardEvent<HTMLDivElement>): void => {
    if (isNestedTextInput(event.target)) {
      return;
    }
    event.preventDefault();
    onCopyBlock(block.id, event.clipboardData);
  };

  const handleImageBlockCut = (event: ClipboardEvent<HTMLDivElement>): void => {
    if (disabled || isNestedTextInput(event.target)) {
      return;
    }
    event.preventDefault();
    if (isFeatureBlock(block)) {
      return;
    }
    cancelUpload();
    onCutBlock(block.id, event.clipboardData);
  };

  const handleImageBlockPaste = (event: ClipboardEvent<HTMLDivElement>): void => {
    if (disabled || isNestedTextInput(event.target)) {
      return;
    }
    onPasteAfterBlock(block.id, event);
  };

  const isFeature = isFeatureBlock(block);
  const isFullWidth = getEffectiveImageWidth(block) === 'full';

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="group"
      aria-label={
        block.alt.length > 0
          ? `${isFeature ? 'Feature' : 'Image'} block: ${block.alt}`
          : isFeature
            ? 'Feature block'
            : 'Image block'
      }
      data-d-editor-block=""
      data-block-id={block.id}
      data-block-type={block.type}
      data-image-width={isFullWidth ? 'full' : 'default'}
      data-block-focused={isFocused ? 'true' : 'false'}
      onFocus={() => onFocusBlock(block.id)}
      onBlur={handleBlur}
      onKeyDown={handleContainerKeyDown}
      onCopy={handleImageBlockCopy}
      onCut={handleImageBlockCut}
      onPaste={handleImageBlockPaste}
      style={{
        position: 'relative',
        ...(isFocused && !isFullWidth ? FOCUSED_BLOCK_STYLE : {}),
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={accept}
        tabIndex={-1}
        aria-hidden="true"
        data-d-editor-image-file-input={block.id}
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />

      {isMenuOpen ? (
        <FloatingImageMenuBar
          blockId={block.id}
          menuId={menuId}
          altInputId={altInputId}
          isFeature={isFeature}
          anchorInsideTop={anchorMenuInsideTop}
          altInputRef={altInputRef}
          alt={block.alt}
          hasImage={displaySrc !== null}
          isUploading={isUploading}
          canUpload={canUpload}
          hasUploadHandler={hasUploadHandler}
          disabled={disabled}
          onTriggerUpload={triggerFilePicker}
          onAltChange={(nextAlt, caretOffset) =>
            onImageChange(
              block.id,
              { alt: nextAlt },
              { field: 'alt', caretOffset },
            )
          }
          onCopy={(id) => {
            onCloseMenu(id);
            onCopyBlock(id);
          }}
          onCut={(id) => {
            cancelUpload();
            onCutBlock(id);
          }}
          onDuplicate={onDuplicateBlock}
        />
      ) : null}

      <figure style={{ margin: 0 }}>
        {displaySrc !== null && !imageLoadFailed ? (
          <div
            data-d-editor-image-frame={block.id}
            data-image-width={isFullWidth ? 'full' : 'default'}
            style={{
              position: 'relative',
              ...(isFullWidth
                ? {}
                : { width: 'fit-content', maxWidth: '100%' }),
              ...(isFullWidth && anchorMenuInsideTop
                ? {}
                : { borderRadius: isFullWidth ? 0 : '8px' }),
              overflow: 'hidden',
              ...(isFocused && isFullWidth
                ? { outline: '2px solid #94a3b8', outlineOffset: '-2px' }
                : {}),
            }}
          >
            <img
              src={effectiveDisplaySrc ?? displaySrc}
              alt={block.alt}
              data-d-editor-image-preview={block.id}
              onError={handleImageElementError}
              style={{
                display: 'block',
                width: isFullWidth ? '100%' : undefined,
                maxWidth: '100%',
                height: 'auto',
                ...(isFullWidth && anchorMenuInsideTop
                  ? {}
                  : { borderRadius: isFullWidth ? 0 : '8px' }),
                opacity: isUploading ? 0.6 : 1,
              }}
            />

            <button
              type="button"
              disabled={disabled}
              aria-label={
                isFullWidth
                  ? 'Reset image width'
                  : 'Expand image to full width'
              }
              aria-pressed={isFullWidth}
              title={
                isFullWidth
                  ? 'Reset image width'
                  : 'Expand image to full width'
              }
              data-d-editor-image-width-toggle={block.id}
              onClick={(event) => {
                event.stopPropagation();
                if (!disabled) {
                  onImageChange(block.id, {
                    width: isFullWidth ? 'default' : 'full',
                  });
                }
              }}
            >
              <ImageWidthToggleIcon isFullWidth={isFullWidth} />
            </button>

            {uploadState.status === 'uploading' ? (
              <div
                data-d-editor-image-uploading={block.id}
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  backgroundColor: 'rgba(15, 23, 42, 0.45)',
                  color: '#ffffff',
                  padding: '16px',
                }}
              >
                <progress
                  aria-label="Uploading image"
                  value={uploadState.progress ?? undefined}
                  max={100}
                  style={{ inlineSize: '180px', maxWidth: '100%' }}
                />
                <button
                  type="button"
                  onClick={cancelUpload}
                  style={{
                    minBlockSize: '28px',
                    padding: '2px 10px',
                    borderRadius: '6px',
                    border: '1px solid rgba(255, 255, 255, 0.6)',
                    backgroundColor: 'rgba(15, 23, 42, 0.75)',
                    color: '#ffffff',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <div
            data-d-editor-image-placeholder={block.id}
            style={{
              padding: '24px 16px',
              borderRadius: '8px',
              border: '1px dashed #cbd5e1',
              backgroundColor: '#f8fafc',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              textAlign: 'center',
              color: '#475569',
            }}
          >
            {uploadState.status === 'uploading' ? (
              <>
                <progress
                  aria-label="Uploading image"
                  value={uploadState.progress ?? undefined}
                  max={100}
                  style={{ inlineSize: '180px', maxWidth: '100%' }}
                />
                <button
                  type="button"
                  onClick={cancelUpload}
                  style={{
                    minBlockSize: '28px',
                    padding: '2px 10px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <span style={{ fontSize: '0.875rem', fontWeight: 500 }}>
                  {hasInvalidPersistedSrc
                    ? 'Unsupported image URL.'
                    : imageLoadFailed
                      ? 'Image could not be loaded.'
                      : hasUploadHandler
                        ? isFeature
                          ? 'Choose a feature image to upload.'
                          : 'Choose an image to upload.'
                        : 'Image upload is not configured.'}
                </span>
                {hasUploadHandler && !disabled ? (
                  <button
                    ref={chooseImageButtonRef}
                    type="button"
                    data-d-editor-image-choose={block.id}
                    onClick={triggerFilePicker}
                    style={{
                      minBlockSize: '32px',
                      padding: '4px 14px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      backgroundColor: '#ffffff',
                      color: '#0f172a',
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {isFeature ? 'Choose feature image' : 'Choose image'}
                  </button>
                ) : null}
              </>
            )}
          </div>
        )}

        {isFocused ? (
          <RichImageCaptionEditor
            blockId={block.id}
            inputId={`${idPrefix}-image-caption-${block.id}`}
            caption={captionText}
            captionMarks={block.captionMarks}
            inputRef={captionInputRef}
            disabled={disabled}
            onCaptionChange={(nextCaption, meta) =>
              onImageChange(
                block.id,
                { caption: nextCaption },
                {
                  field: 'caption',
                  caretOffset: meta?.caretOffset ?? null,
                  activeStyles: meta?.activeStyles ?? null,
                  forceNewEntry: meta?.forceNewEntry ?? false,
                },
              )
            }
            onToggleCaptionStyle={(style, selectionStart, selectionEnd) =>
              onToggleCaptionStyle(block.id, style, selectionStart, selectionEnd)
            }
            onArrowNavigate={(direction, caretClientX) =>
              onArrowNavigate(block.id, 'caption', direction, caretClientX)
            }
            onResetPreferredCaretX={onResetPreferredCaretX}
          />
        ) : captionText.length > 0 ? (
          <figcaption
            data-d-editor-image-caption-text={block.id}
            style={{
              marginTop: '6px',
              fontSize: '0.875rem',
              lineHeight: 1.45,
              color: '#64748b',
              textAlign: 'center',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {renderReadOnlySegments(captionText, block.captionMarks)}
          </figcaption>
        ) : null}
      </figure>

      {uploadState.status === 'error' ? (
        <div
          role="alert"
          data-d-editor-image-error={block.id}
          style={{
            marginTop: '8px',
            padding: '8px 12px',
            borderRadius: '6px',
            backgroundColor: '#fff1f2',
            border: '1px solid #fecaca',
            color: '#9f1239',
            fontSize: '0.8125rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <span>{uploadState.message}</span>
          {uploadState.retrySource &&
          !disabled &&
          ((uploadState.retrySource.kind === 'file' && hasUploadHandler) ||
            (uploadState.retrySource.kind === 'remote-url' &&
              Boolean(onImportImageUrl))) ? (
            <button
              type="button"
              onClick={() => {
                const retry = uploadState.retrySource;
                if (!retry) {
                  return;
                }
                if (retry.kind === 'file') {
                  void startUpload(retry.file);
                } else {
                  void startRemoteUrlImport(retry.url);
                }
              }}
              style={{
                minBlockSize: '28px',
                padding: '2px 10px',
                borderRadius: '6px',
                border: '1px solid #fecaca',
                backgroundColor: '#ffffff',
                color: '#9f1239',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface PointerDragSession {
  readonly pointerId: number;
  readonly blockId: string;
  readonly fromIndex: number;
  readonly label: string;
  readonly handleElement: HTMLButtonElement;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly startEditorTop: number;
  readonly draggedHeight: number;
  isDragging: boolean;
  lastClientY: number;
  insertionIndex: number;
  rafId: number | null;
  lastFrameTime: number | null;
  cleanupListeners: (() => void) | null;
}

interface KeyboardGrabSession {
  readonly blockId: string;
  readonly originIndex: number;
}

interface PendingFocusBlock {
  readonly blockId: string;
  readonly field?: HistorySelectionField | 'choose-image' | null;
  readonly caret?: TextCaretPlacement | number | null;
  readonly visualLine?: 'first' | 'last' | null;
  readonly preferredClientX?: number | null;
}

interface SlashMenuState {
  readonly blockId: string;
  readonly highlightedIndex: number;
}

/**
 * Interactive SSR-safe React stack editor for `d-editor`.
 * Each component renders content only; controls live in a floating menu bar
 * anchored to the component's top-left when focused, and a 6-dot handle on the
 * left lets users drag and drop components to reorder them.
 */
export const DEditor = forwardRef<DEditorHandle, DEditorProps>(function DEditor(
  {
    document,
    onChange,
    autoCreateFirstBlock = false,
    enableFeature = false,
    image,
    clipboard,
    history,
    padding,
    className,
  },
  ref,
): ReactElement {
  const idPrefix = useId();
  const editorRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const emptyInsertTriggerRef = useRef<HTMLButtonElement | null>(null);
  const blockWrapperRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const dragHandleRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pointerDragRef = useRef<PointerDragSession | null>(null);
  const pendingFlipRectsRef = useRef<Map<string, DOMRect> | null>(null);
  const pendingRefocusHandleIdRef = useRef<string | null>(null);
  const ignoringHandleBlurRef = useRef<boolean>(false);
  const preferredCaretXRef = useRef<number | null>(null);
  const announceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const documentRef = useRef<DocumentEnvelopeV1>(document);
  documentRef.current = document;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const historyEnabled = history?.enabled ?? true;
  const historyMaxEntries = Math.max(
    1,
    Math.trunc(history?.maxEntries ?? DEFAULT_HISTORY_MAX_ENTRIES),
  );
  const historyCoalesceMs = Math.max(
    0,
    Math.trunc(history?.coalesceMs ?? DEFAULT_HISTORY_COALESCE_MS),
  );
  const historyEnabledRef = useRef<boolean>(historyEnabled);
  historyEnabledRef.current = historyEnabled;
  const onHistoryStateChangeRef = useRef(history?.onStateChange);
  onHistoryStateChangeRef.current = history?.onStateChange;

  const historyRef = useRef<DocumentHistoryState | null>(null);
  if (historyRef.current === null) {
    historyRef.current = createDocumentHistory(document, {
      maxEntries: historyMaxEntries,
      coalesceMs: historyCoalesceMs,
    });
  }
  const lastNotifiedHistoryStatusRef = useRef<HistoryStatus>(
    getHistoryStatus(historyRef.current),
  );
  const pastedUploadBlockIdsRef = useRef<Set<string>>(new Set());
  const preGrabHistoryRef = useRef<DocumentHistoryState | null>(null);
  const slashPreHistoryRef = useRef<DocumentHistoryState | null>(null);
  const liveGrabPreviewDocRef = useRef<DocumentEnvelopeV1 | null>(null);
  const initializedDocumentIdRef = useRef<string | null>(
    document.blocks.length > 0 ? document.id : null,
  );
  const seededFeatureDocIdRef = useRef<string | null>(null);

  // Reconcile history synchronously when host replaces `document` externally or changes config.
  if (
    !historyEnabled ||
    (liveGrabPreviewDocRef.current !== null &&
      areDocumentsEqual(liveGrabPreviewDocRef.current, document))
  ) {
    if (!historyEnabled) {
      if (
        historyRef.current.past.length > 0 ||
        historyRef.current.future.length > 0 ||
        !areDocumentsEqual(historyRef.current.present.document, document)
      ) {
        historyRef.current = createDocumentHistory(document, {
          maxEntries: historyMaxEntries,
          coalesceMs: historyCoalesceMs,
        });
        pastedUploadBlockIdsRef.current.clear();
        slashPreHistoryRef.current = null;
      }
    }
  } else if (
    historyRef.current.present.document.id !== document.id ||
    !areDocumentsEqual(historyRef.current.present.document, document)
  ) {
    historyRef.current = createDocumentHistory(document, {
      maxEntries: historyMaxEntries,
      coalesceMs: historyCoalesceMs,
    });
    pastedUploadBlockIdsRef.current.clear();
    preGrabHistoryRef.current = null;
    slashPreHistoryRef.current = null;
    liveGrabPreviewDocRef.current = null;
  } else if (
    historyRef.current.maxEntries !== historyMaxEntries ||
    historyRef.current.coalesceMs !== historyCoalesceMs
  ) {
    historyRef.current = updateHistoryConfig(historyRef.current, {
      maxEntries: historyMaxEntries,
      coalesceMs: historyCoalesceMs,
    });
  }

  const notifyHistoryStatusIfChanged = useCallback((): void => {
    const current = historyRef.current;
    if (!current) {
      return;
    }
    const nextStatus = getHistoryStatus(current);
    if (!areHistoryStatusesEqual(lastNotifiedHistoryStatusRef.current, nextStatus)) {
      lastNotifiedHistoryStatusRef.current = nextStatus;
      onHistoryStateChangeRef.current?.(nextStatus);
    }
  }, []);

  useEffect(() => {
    notifyHistoryStatusIfChanged();
  }, [document, historyEnabled, historyMaxEntries, historyCoalesceMs, notifyHistoryStatusIfChanged]);

  useEffect(() => {
    if (!enableFeature) {
      seededFeatureDocIdRef.current = null;
    } else if (hasFeatureBlock(document)) {
      seededFeatureDocIdRef.current = document.id;
    }

    const needsFeature =
      enableFeature &&
      !hasFeatureBlock(document) &&
      seededFeatureDocIdRef.current !== document.id;
    const needsFirstText =
      autoCreateFirstBlock &&
      document.blocks.length === 0 &&
      initializedDocumentIdRef.current !== document.id;

    if (document.blocks.length > 0) {
      initializedDocumentIdRef.current = document.id;
    }

    if ((!needsFeature && !needsFirstText) || !onChangeRef.current) {
      return;
    }

    let seededDoc = document;
    if (needsFeature) {
      seededFeatureDocIdRef.current = document.id;
      const featureId = generateNextBlockId(seededDoc);
      seededDoc = insertBlock(seededDoc, createFeatureBlock(featureId), 0);
    }
    if (needsFirstText) {
      initializedDocumentIdRef.current = document.id;
      const textId = generateNextBlockId(seededDoc);
      const insertIdx = needsFeature ? 1 : 0;
      seededDoc = insertBlock(
        seededDoc,
        createBlockFromVariant(textId, 'text', ''),
        insertIdx,
      );
    }

    historyRef.current = createDocumentHistory(seededDoc, {
      maxEntries: historyMaxEntries,
      coalesceMs: historyCoalesceMs,
    });
    notifyHistoryStatusIfChanged();
    onChangeRef.current(seededDoc);
  }, [
    autoCreateFirstBlock,
    enableFeature,
    document,
    historyCoalesceMs,
    historyMaxEntries,
    notifyHistoryStatusIfChanged,
  ]);

  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [openMenuBlockId, setOpenMenuBlockId] = useState<string | null>(null);
  const [slashMenu, setSlashMenu] = useState<SlashMenuState | null>(null);
  const suppressNextHandleClickRef = useRef<string | null>(null);
  const suppressHandleClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const [pendingFocusBlock, setPendingFocusBlock] =
    useState<PendingFocusBlock | null>(null);
  const [pendingFocusEmptyTrigger, setPendingFocusEmptyTrigger] =
    useState<number>(0);
  const [pendingFocusEditorRoot, setPendingFocusEditorRoot] =
    useState<number>(0);
  const [isMobileScrolling, setIsMobileScrolling] = useState<boolean>(false);
  const [draggingBlockId, setDraggingBlockId] = useState<string | null>(null);
  const [keyboardGrab, setKeyboardGrab] = useState<KeyboardGrabSession | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [activeUploadTasks, setActiveUploadTasks] = useState<
    Record<string, PendingImageUploadTask>
  >({});
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const plainTextPasteArmedRef = useRef<boolean>(false);
  const plainTextPasteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextUploadTaskIdRef = useRef<number>(1);
  const queuedImageTasksRef = useRef<
    Array<{ readonly blockId: string; readonly task: PendingImageUploadTask }>
  >([]);
  const disabled = !onChange;

  const enableMarkdownPaste = clipboard?.enableMarkdownPaste ?? true;
  const enableHtmlPaste = clipboard?.enableHtmlPaste ?? true;
  const maxPastedBlocks = Math.max(
    1,
    clipboard?.maxPastedBlocks ?? DEFAULT_MAX_PASTED_BLOCKS,
  );
  const maxConcurrentImageUploads = Math.max(
    1,
    clipboard?.maxConcurrentImageUploads ?? DEFAULT_MAX_CONCURRENT_IMAGE_UPLOADS,
  );
  const allowDataUriImageUpload = Boolean(image?.onUpload);
  const allowRemoteImageImport = Boolean(clipboard?.onImportImageUrl);

  const pumpImageUploadQueue = useCallback(
    (
      currentActive: Record<string, PendingImageUploadTask>,
    ): Record<string, PendingImageUploadTask> => {
      if (queuedImageTasksRef.current.length === 0) {
        return currentActive;
      }
      const next = { ...currentActive };
      let changed = false;
      while (
        Object.keys(next).length < maxConcurrentImageUploads &&
        queuedImageTasksRef.current.length > 0
      ) {
        const idx = queuedImageTasksRef.current.findIndex(
          (entry) => !(entry.blockId in next),
        );
        if (idx === -1) {
          break;
        }
        const [entry] = queuedImageTasksRef.current.splice(idx, 1);
        if (entry) {
          next[entry.blockId] = entry.task;
          changed = true;
        }
      }
      return changed ? next : currentActive;
    },
    [maxConcurrentImageUploads],
  );

  const enqueueImageUploadTasks = useCallback(
    (
      entries: ReadonlyArray<{
        readonly blockId: string;
        readonly task: PendingImageUploadTask;
      }>,
    ): void => {
      if (entries.length === 0) {
        return;
      }
      queuedImageTasksRef.current.push(...entries);
      setActiveUploadTasks((current) => pumpImageUploadQueue(current));
    },
    [pumpImageUploadQueue],
  );

  const handlePendingUploadSettled = useCallback(
    (blockId: string, taskId: number): void => {
      setActiveUploadTasks((current) => {
        const active = current[blockId];
        if (!active || active.id !== taskId) {
          return pumpImageUploadQueue(current);
        }
        const rest = { ...current };
        delete rest[blockId];
        return pumpImageUploadQueue(rest);
      });
    },
    [pumpImageUploadQueue],
  );

  const dropQueuedUploadsForBlock = useCallback((blockId: string): void => {
    queuedImageTasksRef.current = queuedImageTasksRef.current.filter(
      (entry) => entry.blockId !== blockId,
    );
    setActiveUploadTasks((current) => {
      if (!(blockId in current)) {
        return current;
      }
      const rest = { ...current };
      delete rest[blockId];
      return pumpImageUploadQueue(rest);
    });
  }, [pumpImageUploadQueue]);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        clearTimeout(statusTimerRef.current);
      }
      if (plainTextPasteTimerRef.current !== null) {
        clearTimeout(plainTextPasteTimerRef.current);
      }
    };
  }, []);

  const announceStatus = (message: string): void => {
    if (statusTimerRef.current !== null) {
      clearTimeout(statusTimerRef.current);
    }
    setStatusMessage(message);
    clipboard?.onPasteFeedback?.(message);
    statusTimerRef.current = setTimeout(() => {
      statusTimerRef.current = null;
      setStatusMessage('');
    }, 2000);
  };

  const consumePlainTextPasteFlag = (): boolean => {
    const armed = plainTextPasteArmedRef.current;
    plainTextPasteArmedRef.current = false;
    if (plainTextPasteTimerRef.current !== null) {
      clearTimeout(plainTextPasteTimerRef.current);
      plainTextPasteTimerRef.current = null;
    }
    return armed;
  };

  const announce = useCallback((message: string): void => {
    if (announceTimerRef.current !== null) {
      clearTimeout(announceTimerRef.current);
      announceTimerRef.current = null;
    }
    setLiveAnnouncement('');
    announceTimerRef.current = setTimeout(() => {
      announceTimerRef.current = null;
      setLiveAnnouncement(message);
    }, 50);
  }, []);

  const readActiveDomSelection = useCallback((): HistorySelection | null => {
    if (typeof window === 'undefined') {
      return null;
    }
    const active = window.document.activeElement;
    if (!(active instanceof HTMLElement)) {
      return null;
    }
    const editorEl = editorRef.current;
    if (!editorEl || !editorEl.contains(active)) {
      return null;
    }
    const textBlockId = active.getAttribute('data-d-editor-text-input');
    if (textBlockId) {
      if (active instanceof HTMLTextAreaElement) {
        return {
          blockId: textBlockId,
          field: 'text',
          caretOffset: active.selectionStart ?? active.value.length,
        };
      }
      if (active.hasAttribute('data-d-editor-rich-input')) {
        const sel = getDomSelectionOffsets(active);
        return {
          blockId: textBlockId,
          field: 'text',
          caretOffset: sel.end,
        };
      }
    }
    const altBlockId = active.getAttribute('data-d-editor-image-alt');
    if (altBlockId && active instanceof HTMLInputElement) {
      return {
        blockId: altBlockId,
        field: 'alt',
        caretOffset: active.selectionStart ?? active.value.length,
      };
    }
    const captionBlockId = active.getAttribute('data-d-editor-image-caption');
    if (captionBlockId) {
      if (active instanceof HTMLTextAreaElement) {
        return {
          blockId: captionBlockId,
          field: 'caption',
          caretOffset: active.selectionStart ?? active.value.length,
        };
      }
      if (active.hasAttribute('data-d-editor-rich-input')) {
        const sel = getDomSelectionOffsets(active);
        return {
          blockId: captionBlockId,
          field: 'caption',
          caretOffset: sel.end,
        };
      }
    }
    const blockEl = active.closest<HTMLElement>('[data-d-editor-block]');
    const blockId = blockEl?.getAttribute('data-block-id') ?? null;
    if (blockId) {
      return {
        blockId,
        field: 'block',
        caretOffset: null,
      };
    }
    return null;
  }, []);

  const commitDocumentChange = useCallback(
    (
      nextDoc: DocumentEnvelopeV1,
      options?: {
        readonly coalesceKey?: string | null;
        readonly selectionBefore?: HistorySelection | null;
        readonly selectionAfter?: HistorySelection | null;
        readonly forceNewEntry?: boolean;
        readonly amendPresent?: boolean;
        readonly amendCoalesceKey?: string | null;
      },
    ): void => {
      const changeCallback = onChangeRef.current;
      if (!changeCallback) {
        return;
      }
      if (historyEnabledRef.current && historyRef.current) {
        const hasSelectionAfter =
          options !== undefined &&
          Object.prototype.hasOwnProperty.call(options, 'selectionAfter');
        if (options?.amendPresent) {
          historyRef.current = replaceHistoryPresent(historyRef.current, nextDoc, {
            coalesceKey: options.amendCoalesceKey ?? null,
            ...(hasSelectionAfter
              ? { selection: options.selectionAfter ?? null }
              : {}),
          });
        } else {
          const selectionBefore: HistorySelection | null =
            options && Object.prototype.hasOwnProperty.call(options, 'selectionBefore')
              ? (options.selectionBefore ?? null)
              : readActiveDomSelection();
          historyRef.current = recordHistoryChange(historyRef.current, nextDoc, {
            coalesceKey: options?.coalesceKey ?? null,
            timestampMs: Date.now(),
            selectionBefore,
            ...(hasSelectionAfter
              ? { selectionAfter: options.selectionAfter ?? null }
              : {}),
            forceNewEntry: options?.forceNewEntry ?? false,
          });
        }
        notifyHistoryStatusIfChanged();
      }
      changeCallback(nextDoc);
    },
    [notifyHistoryStatusIfChanged, readActiveDomSelection],
  );

  const dropUploadsRemovedByTransition = useCallback(
    (prevDoc: DocumentEnvelopeV1, nextDoc: DocumentEnvelopeV1): void => {
      const nextIds = new Set(nextDoc.blocks.map((item) => item.id));
      for (const block of prevDoc.blocks) {
        if (!nextIds.has(block.id)) {
          dropQueuedUploadsForBlock(block.id);
        }
      }
    },
    [dropQueuedUploadsForBlock],
  );

  const applyHistoryTransition = useCallback(
    (direction: 'undo' | 'redo'): boolean => {
      const changeCallback = onChangeRef.current;
      if (
        !changeCallback ||
        !historyEnabledRef.current ||
        !historyRef.current ||
        pointerDragRef.current !== null
      ) {
        return false;
      }

      if (preGrabHistoryRef.current !== null) {
        historyRef.current = preGrabHistoryRef.current;
        preGrabHistoryRef.current = null;
        liveGrabPreviewDocRef.current = null;
        setKeyboardGrab(null);
      }

      const prevDoc = documentRef.current;
      const result =
        direction === 'undo'
          ? undoHistory(historyRef.current)
          : redoHistory(historyRef.current);
      if (!result.changed) {
        return false;
      }

      historyRef.current = result.state;
      slashPreHistoryRef.current = null;
      pastedUploadBlockIdsRef.current.clear();
      dropUploadsRemovedByTransition(prevDoc, result.document);
      setSlashMenu(null);
      setKeyboardGrab(null);

      const sel = result.selection;
      const restoredBlock =
        sel?.blockId !== null && sel?.blockId !== undefined
          ? result.document.blocks.find((item) => item.id === sel.blockId)
          : undefined;

      if (restoredBlock && sel) {
        setPendingFocusEmptyTrigger(0);
        setPendingFocusEditorRoot(0);
        setFocusedBlockId(restoredBlock.id);
        setOpenMenuBlockId(sel.field === 'alt' ? restoredBlock.id : null);
        setPendingFocusBlock({
          blockId: restoredBlock.id,
          field: sel.field,
          caret: sel.caretOffset,
        });
      } else if (result.document.blocks.length === 0) {
        setFocusedBlockId(null);
        setOpenMenuBlockId(null);
        setPendingFocusBlock(null);
        setPendingFocusEditorRoot(0);
        setPendingFocusEmptyTrigger((count) => count + 1);
      } else {
        setPendingFocusEmptyTrigger(0);
        setPendingFocusBlock(null);
        setOpenMenuBlockId(null);
        const keepFocused =
          focusedBlockId !== null &&
          result.document.blocks.some((b) => b.id === focusedBlockId);
        if (!keepFocused) {
          setFocusedBlockId(null);
          setPendingFocusEditorRoot((count) => count + 1);
        }
      }

      notifyHistoryStatusIfChanged();
      changeCallback(result.document);
      announce(direction === 'undo' ? 'Undid last change.' : 'Redid change.');
      return true;
    },
    [
      announce,
      dropUploadsRemovedByTransition,
      focusedBlockId,
      notifyHistoryStatusIfChanged,
    ],
  );

  const handleClearHistory = useCallback((): void => {
    if (!historyRef.current) {
      return;
    }
    historyRef.current = clearDocumentHistory(historyRef.current, {
      document: documentRef.current,
    });
    slashPreHistoryRef.current = null;
    pastedUploadBlockIdsRef.current.clear();
    notifyHistoryStatusIfChanged();
  }, [notifyHistoryStatusIfChanged]);

  useImperativeHandle(
    ref,
    () => ({
      undo: () => applyHistoryTransition('undo'),
      redo: () => applyHistoryTransition('redo'),
      clearHistory: () => handleClearHistory(),
      getHistoryState: () =>
        historyRef.current
          ? getHistoryStatus(historyRef.current)
          : { canUndo: false, canRedo: false, undoDepth: 0, redoDepth: 0 },
    }),
    [applyHistoryTransition, handleClearHistory],
  );

  useEffect(() => {
    const editorEl = editorRef.current;
    if (!editorEl) {
      return;
    }
    const handleBeforeInput = (event: Event): void => {
      if (!historyEnabledRef.current || !onChangeRef.current) {
        return;
      }
      const inputEvent = event as InputEvent;
      const action = resolveHistoryBeforeInputAction(inputEvent.inputType);
      if (!action) {
        return;
      }
      inputEvent.preventDefault();
      applyHistoryTransition(action);
    };
    editorEl.addEventListener('beforeinput', handleBeforeInput);
    return () => {
      editorEl.removeEventListener('beforeinput', handleBeforeInput);
    };
  }, [applyHistoryTransition]);

  const handleRootKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!disabled && historyEnabled) {
      const historyAction = resolveHistoryShortcutAction({
        key: event.key,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        isComposing: event.nativeEvent.isComposing,
      });
      if (historyAction !== null) {
        event.preventDefault();
        applyHistoryTransition(historyAction);
        return;
      }
    }

    if (
      (event.metaKey || event.ctrlKey) &&
      event.shiftKey &&
      !event.altKey &&
      event.key.toLowerCase() === 'v'
    ) {
      plainTextPasteArmedRef.current = true;
      if (plainTextPasteTimerRef.current !== null) {
        clearTimeout(plainTextPasteTimerRef.current);
      }
      plainTextPasteTimerRef.current = setTimeout(() => {
        plainTextPasteArmedRef.current = false;
        plainTextPasteTimerRef.current = null;
      }, 500);
    }
  };

  useEffect(() => {
    if (pendingFocusEmptyTrigger > 0 && document.blocks.length === 0) {
      const target = emptyInsertTriggerRef.current ?? editorRef.current;
      target?.focus({ preventScroll: true });
      setPendingFocusEmptyTrigger(0);
    }
  }, [pendingFocusEmptyTrigger, document.blocks.length]);

  useEffect(() => {
    if (pendingFocusEditorRoot > 0) {
      editorRef.current?.focus({ preventScroll: true });
      setPendingFocusEditorRoot(0);
    }
  }, [pendingFocusEditorRoot]);

  const clearDropMarker = useCallback((): void => {
    const editorEl = editorRef.current;
    if (!editorEl) {
      return;
    }
    editorEl.removeAttribute('data-drop');
    editorEl.style.removeProperty('--drop-x');
    editorEl.style.removeProperty('--drop-y');
    editorEl.style.removeProperty('--drop-w');
  }, []);

  const snapshotBlockRects = useCallback((): Map<string, DOMRect> => {
    const snapshot = new Map<string, DOMRect>();
    for (const [id, el] of blockWrapperRefs.current.entries()) {
      if (typeof el.getAnimations === 'function') {
        for (const anim of el.getAnimations()) {
          anim.finish();
        }
      }
      snapshot.set(id, el.getBoundingClientRect());
    }
    return snapshot;
  }, []);

  const updatePointerDragVisuals = useCallback(
    (clientY: number): void => {
      const session = pointerDragRef.current;
      const editorEl = editorRef.current;
      if (!session || !editorEl) {
        return;
      }

      session.lastClientY = clientY;
      const editorRect = editorEl.getBoundingClientRect();
      const blocks = documentRef.current.blocks;

      // Keep the lifted item glued under the pointer even while ancestors scroll
      const draggedEl = blockWrapperRefs.current.get(session.blockId);
      if (draggedEl) {
        const dy = clientY - session.startClientY - (editorRect.top - session.startEditorTop);
        draggedEl.style.translate = `0px ${dy}px`;
      }

      // Compute layout midpoints from untransformed offsetTop/offsetHeight
      const pointerYInEditor =
        Math.max(editorRect.top, Math.min(editorRect.bottom, clientY)) -
        editorRect.top -
        editorEl.clientTop +
        editorEl.scrollTop;

      const midpoints: number[] = [];
      for (const block of blocks) {
        const wrapper = blockWrapperRefs.current.get(block.id);
        if (wrapper) {
          midpoints.push(wrapper.offsetTop + wrapper.offsetHeight / 2);
        } else {
          midpoints.push(0);
        }
      }

      const insertionIndex = computeInsertionIndexFromMidpoints(
        pointerYInEditor,
        midpoints,
      );
      session.insertionIndex = insertionIndex;

      const targetIndex = resolveDropTargetIndex(session.fromIndex, insertionIndex);
      if (targetIndex === null) {
        clearDropMarker();
        return;
      }

      let markerY: number | null = null;
      if (insertionIndex === 0) {
        const firstBlock = blocks[0];
        const firstEl = firstBlock ? blockWrapperRefs.current.get(firstBlock.id) : null;
        if (firstEl) {
          markerY = firstEl.getBoundingClientRect().top;
        }
      } else if (insertionIndex >= blocks.length) {
        const lastBlock = blocks[blocks.length - 1];
        const lastEl = lastBlock ? blockWrapperRefs.current.get(lastBlock.id) : null;
        if (lastEl) {
          markerY = lastEl.getBoundingClientRect().bottom;
        }
      } else {
        const prevBlock = blocks[insertionIndex - 1];
        const nextBlock = blocks[insertionIndex];
        const prevEl = prevBlock ? blockWrapperRefs.current.get(prevBlock.id) : null;
        const nextEl = nextBlock ? blockWrapperRefs.current.get(nextBlock.id) : null;
        if (prevEl && nextEl) {
          markerY =
            (prevEl.getBoundingClientRect().bottom +
              nextEl.getBoundingClientRect().top) /
            2;
        }
      }

      if (markerY !== null) {
        let dropX = editorRect.left;
        let dropW = editorRect.width;
        const contentEl = contentRef.current;
        if (contentEl) {
          const contentRect = contentEl.getBoundingClientRect();
          const computedStyle =
            typeof window !== 'undefined' &&
            typeof window.getComputedStyle === 'function'
              ? window.getComputedStyle(contentEl)
              : null;
          const paddingLeft = computedStyle
            ? Number.parseFloat(computedStyle.paddingLeft) || 0
            : 0;
          const paddingRight = computedStyle
            ? Number.parseFloat(computedStyle.paddingRight) || 0
            : 0;
          dropX = contentRect.left + paddingLeft;
          dropW = Math.max(0, contentRect.width - paddingLeft - paddingRight);
        }
        editorEl.setAttribute('data-drop', 'true');
        editorEl.style.setProperty('--drop-x', `${dropX}px`);
        editorEl.style.setProperty('--drop-y', `${markerY}px`);
        editorEl.style.setProperty('--drop-w', `${dropW}px`);
      } else {
        clearDropMarker();
      }
    },
    [clearDropMarker],
  );

  const finishPointerDrag = useCallback(
    (mode: 'commit' | 'cancel'): void => {
      const session = pointerDragRef.current;
      if (!session) {
        return;
      }
      pointerDragRef.current = null;

      if (session.rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(session.rafId);
      }
      session.cleanupListeners?.();
      session.cleanupListeners = null;

      try {
        if (
          typeof session.handleElement.hasPointerCapture === 'function' &&
          session.handleElement.hasPointerCapture(session.pointerId)
        ) {
          session.handleElement.releasePointerCapture(session.pointerId);
        }
      } catch {
        // Ignore if pointer capture was already released.
      }

      clearDropMarker();

      const draggedEl = blockWrapperRefs.current.get(session.blockId);
      const releasedRect = draggedEl?.getBoundingClientRect() ?? null;
      const targetIndex =
        mode === 'commit'
          ? resolveDropTargetIndex(session.fromIndex, session.insertionIndex)
          : null;

      if (targetIndex !== null && onChangeRef.current) {
        const snapshot = snapshotBlockRects();
        if (releasedRect) {
          snapshot.set(session.blockId, releasedRect);
        }
        if (draggedEl) {
          draggedEl.style.translate = '';
        }
        pendingFlipRectsRef.current = snapshot;
        setDraggingBlockId(null);
        const currentDoc = documentRef.current;
        if (
          session.fromIndex >= 0 &&
          session.fromIndex < currentDoc.blocks.length &&
          targetIndex >= 0 &&
          targetIndex < currentDoc.blocks.length
        ) {
          const movedDoc = moveBlock(currentDoc, session.fromIndex, targetIndex);
          commitDocumentChange(movedDoc, {
            coalesceKey: null,
            selectionBefore: {
              blockId: session.blockId,
              field: 'block',
              caretOffset: null,
            },
            selectionAfter: {
              blockId: session.blockId,
              field: 'block',
              caretOffset: null,
            },
          });
          announce(
            `Moved ${session.label} to position ${targetIndex + 1} of ${currentDoc.blocks.length}.`,
          );
        }
        return;
      }

      if (draggedEl) {
        draggedEl.style.translate = '';
      }
      setDraggingBlockId(null);

      if (mode === 'cancel' && draggedEl && releasedRect) {
        if (typeof draggedEl.scrollIntoView === 'function') {
          draggedEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
        if (!prefersReducedMotion() && typeof draggedEl.animate === 'function') {
          const finalRect = draggedEl.getBoundingClientRect();
          const dx = releasedRect.left - finalRect.left;
          const dy = releasedRect.top - finalRect.top;
          if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
            draggedEl.animate(
              [{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }],
              { duration: 200, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
            );
          }
        }
        announce(`Cancelled moving ${session.label}.`);
      }
    },
    [announce, clearDropMarker, commitDocumentChange, snapshotBlockRects],
  );

  // Cleanup any in-flight drag or announcement timer on unmount
  useEffect(() => {
    return () => {
      const session = pointerDragRef.current;
      if (session) {
        if (session.rafId !== null && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(session.rafId);
        }
        session.cleanupListeners?.();
        session.cleanupListeners = null;
      }
      pointerDragRef.current = null;
      if (announceTimerRef.current !== null) {
        clearTimeout(announceTimerRef.current);
        announceTimerRef.current = null;
      }
      if (suppressHandleClickTimerRef.current !== null) {
        clearTimeout(suppressHandleClickTimerRef.current);
        suppressHandleClickTimerRef.current = null;
      }
    };
  }, []);

  // FLIP animation + focus restoration after block reordering
  useIsomorphicLayoutEffect(() => {
    const prevRects = pendingFlipRectsRef.current;
    pendingFlipRectsRef.current = null;

    const refocusId = pendingRefocusHandleIdRef.current;
    pendingRefocusHandleIdRef.current = null;
    if (refocusId) {
      const wrapperEl = blockWrapperRefs.current.get(refocusId);
      if (wrapperEl && typeof wrapperEl.scrollIntoView === 'function') {
        wrapperEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      const handleEl = dragHandleRefs.current.get(refocusId);
      if (handleEl) {
        ignoringHandleBlurRef.current = true;
        handleEl.focus({ preventScroll: true });
        ignoringHandleBlurRef.current = false;
      }
    }

    if (!prevRects || prefersReducedMotion()) {
      return;
    }

    for (const [id, prevRect] of prevRects.entries()) {
      const el = blockWrapperRefs.current.get(id);
      if (!el || typeof el.animate !== 'function') {
        continue;
      }
      const nextRect = el.getBoundingClientRect();
      const dx = prevRect.left - nextRect.left;
      const dy = prevRect.top - nextRect.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        el.animate(
          [{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }],
          { duration: 200, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
        );
      }
    }
  }, [document.blocks]);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }

    const mobileQuery = window.matchMedia('(hover: none)');
    let hideTimer: ReturnType<typeof setTimeout> | null = null;

    const clearHideTimer = (): void => {
      if (hideTimer !== null) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
    };

    const handleScroll = (): void => {
      if (!mobileQuery.matches) {
        return;
      }
      setIsMobileScrolling(true);
      clearHideTimer();
      hideTimer = setTimeout(() => {
        hideTimer = null;
        setIsMobileScrolling(false);
      }, 1000);
    };

    const handleMediaChange = (): void => {
      if (!mobileQuery.matches) {
        clearHideTimer();
        setIsMobileScrolling(false);
      }
    };

    window.addEventListener('scroll', handleScroll, {
      capture: true,
      passive: true,
    });
    if (typeof mobileQuery.addEventListener === 'function') {
      mobileQuery.addEventListener('change', handleMediaChange);
    }

    return () => {
      clearHideTimer();
      window.removeEventListener('scroll', handleScroll, { capture: true });
      if (typeof mobileQuery.removeEventListener === 'function') {
        mobileQuery.removeEventListener('change', handleMediaChange);
      }
    };
  }, []);

  const activeFocusedId =
    focusedBlockId && document.blocks.some((block) => block.id === focusedBlockId)
      ? focusedBlockId
      : null;

  const activeOpenMenuId =
    openMenuBlockId && document.blocks.some((block) => block.id === openMenuBlockId)
      ? openMenuBlockId
      : null;

  const dismissSlashMenu = useCallback(
    (blockId?: string, options?: { readonly commitBarrier?: boolean }): void => {
      setSlashMenu((current) => {
        if (current === null) {
          return null;
        }
        if (blockId !== undefined && current.blockId !== blockId) {
          return current;
        }
        return null;
      });
      if (
        blockId === undefined ||
        slashMenu === null ||
        slashMenu.blockId === blockId
      ) {
        slashPreHistoryRef.current = null;
        if (
          options?.commitBarrier &&
          historyEnabledRef.current &&
          historyRef.current
        ) {
          historyRef.current = commitHistoryBarrier(historyRef.current);
        }
      }
    },
    [slashMenu],
  );

  const toggleBlockMenu = useCallback(
    (blockId: string, label?: string): void => {
      if (disabled) {
        return;
      }
      dismissSlashMenu(undefined, { commitBarrier: true });
      setKeyboardGrab(null);
      setOpenMenuBlockId((current) => {
        const next = current === blockId ? null : blockId;
        if (label) {
          announce(next ? `Opened ${label} menu.` : `Closed ${label} menu.`);
        }
        return next;
      });
    },
    [announce, disabled],
  );

  const closeBlockMenu = useCallback((blockId?: string): void => {
    setOpenMenuBlockId((current) =>
      blockId === undefined || current === blockId ? null : current,
    );
  }, []);

  const suppressNextHandleClick = useCallback((blockId: string): void => {
    suppressNextHandleClickRef.current = blockId;
    if (suppressHandleClickTimerRef.current !== null) {
      clearTimeout(suppressHandleClickTimerRef.current);
    }
    suppressHandleClickTimerRef.current = setTimeout(() => {
      suppressHandleClickTimerRef.current = null;
      if (suppressNextHandleClickRef.current === blockId) {
        suppressNextHandleClickRef.current = null;
      }
    }, 0);
  }, []);

  useEffect(() => {
    if (activeOpenMenuId === null || typeof window === 'undefined') {
      return;
    }

    const handleDocumentPointerDown = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null;
      if (!target) {
        setOpenMenuBlockId(null);
        return;
      }
      if (
        target.closest(`[data-d-editor-floating-menu="${activeOpenMenuId}"]`) ||
        target.closest(`[data-d-editor-drag-handle="${activeOpenMenuId}"]`)
      ) {
        return;
      }
      setOpenMenuBlockId(null);
    };

    const handleDocumentKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') {
        return;
      }
      const editorEl = editorRef.current;
      if (
        editorEl?.querySelector(
          `[data-d-editor-overflow-menu="${activeOpenMenuId}"]`,
        )
      ) {
        return;
      }
      event.preventDefault();
      setOpenMenuBlockId(null);
      dragHandleRefs.current.get(activeOpenMenuId)?.focus();
    };

    window.document.addEventListener('pointerdown', handleDocumentPointerDown);
    window.document.addEventListener('keydown', handleDocumentKeyDown);
    return () => {
      window.document.removeEventListener('pointerdown', handleDocumentPointerDown);
      window.document.removeEventListener('keydown', handleDocumentKeyDown);
    };
  }, [activeOpenMenuId]);

  const activeSlashMenuBlockId =
    slashMenu !== null &&
    document.blocks.some(
      (block) =>
        block.id === slashMenu.blockId &&
        !isImageLikeBlock(block) &&
        parseSlashQuery(block.text) !== null,
    )
      ? slashMenu.blockId
      : null;

  useEffect(() => {
    if (activeSlashMenuBlockId === null || typeof window === 'undefined') {
      return;
    }
    const handleDocumentPointerDown = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null;
      if (!target) {
        dismissSlashMenu(activeSlashMenuBlockId, { commitBarrier: true });
        return;
      }
      if (
        target.closest(
          `[data-d-editor-slash-menu="${activeSlashMenuBlockId}"]`,
        ) ||
        target.closest(
          `[data-d-editor-text-input="${activeSlashMenuBlockId}"]`,
        )
      ) {
        return;
      }
      dismissSlashMenu(activeSlashMenuBlockId, { commitBarrier: true });
    };
    window.document.addEventListener('pointerdown', handleDocumentPointerDown);
    return () => {
      window.document.removeEventListener(
        'pointerdown',
        handleDocumentPointerDown,
      );
    };
  }, [activeSlashMenuBlockId, dismissSlashMenu]);

  const handleInsert = (index: number): void => {
    if (!onChange) {
      return;
    }
    const selectionBefore = readActiveDomSelection();
    const currentDoc = documentRef.current;
    const nextId = generateNextBlockId(currentDoc);
    const nextBlock = createBlockFromVariant(nextId, 'text', '');
    const nextDoc = insertBlock(currentDoc, nextBlock, index);
    setOpenMenuBlockId(null);
    dismissSlashMenu();
    setPendingFocusEmptyTrigger(0);
    setPendingFocusEditorRoot(0);
    setFocusedBlockId(nextId);
    setPendingFocusBlock({
      blockId: nextId,
      field: 'text',
      caret: 0,
    });
    commitDocumentChange(nextDoc, {
      coalesceKey: null,
      selectionBefore,
      selectionAfter: {
        blockId: nextId,
        field: 'text',
        caretOffset: 0,
      },
    });
  };

  const handleInsertTextAfterBlock = (
    blockId: string,
    selectionStart?: number,
    selectionEnd?: number,
  ): void => {
    if (!onChange) {
      return;
    }
    const currentDoc = documentRef.current;
    const blockIndex = currentDoc.blocks.findIndex(
      (block) => block.id === blockId,
    );
    if (blockIndex === -1) {
      return;
    }
    const existing = currentDoc.blocks[blockIndex]!;

    if (isImageLikeBlock(existing)) {
      const nextId = generateNextBlockId(currentDoc);
      const nextBlock = createBlockFromVariant(nextId, 'text', '');
      const nextDoc = insertBlock(currentDoc, nextBlock, blockIndex + 1);
      const selectionBefore: HistorySelection = {
        blockId,
        field: 'block',
        caretOffset: null,
      };

      setOpenMenuBlockId(null);
      dismissSlashMenu();
      setPendingFocusEmptyTrigger(0);
      setPendingFocusEditorRoot(0);
      setFocusedBlockId(nextId);
      setPendingFocusBlock({
        blockId: nextId,
        field: 'text',
        caret: 0,
      });
      commitDocumentChange(nextDoc, {
        coalesceKey: null,
        selectionBefore,
        selectionAfter: {
          blockId: nextId,
          field: 'text',
          caretOffset: 0,
        },
      });
      return;
    }

    const textLen = existing.text.length;
    const start =
      selectionStart !== undefined
        ? Math.max(0, Math.min(selectionStart, textLen))
        : textLen;
    const end =
      selectionEnd !== undefined
        ? Math.max(start, Math.min(selectionEnd, textLen))
        : start;

    const splitResult = splitTextBlock(currentDoc, blockId, start, end);
    const nextId = splitResult.insertedBlockId;
    const selectionBefore: HistorySelection = {
      blockId,
      field: 'text',
      caretOffset: start,
    };

    setOpenMenuBlockId(null);
    dismissSlashMenu();
    setPendingFocusEmptyTrigger(0);
    setPendingFocusEditorRoot(0);
    setFocusedBlockId(nextId);
    setPendingFocusBlock({
      blockId: nextId,
      field: 'text',
      caret: 0,
    });
    commitDocumentChange(splitResult.document, {
      coalesceKey: null,
      selectionBefore,
      selectionAfter: {
        blockId: nextId,
        field: 'text',
        caretOffset: 0,
      },
    });
  };

  const handleMergeWithPreviousTextBlock = (blockId: string): boolean => {
    if (!onChange) {
      return false;
    }
    const currentDoc = documentRef.current;
    const currentIndex = currentDoc.blocks.findIndex(
      (block) => block.id === blockId,
    );
    if (currentIndex <= 0) {
      return false;
    }
    const existing = currentDoc.blocks[currentIndex];
    const previous = currentDoc.blocks[currentIndex - 1];
    if (
      !existing ||
      !previous ||
      isImageLikeBlock(existing) ||
      isImageLikeBlock(previous)
    ) {
      return false;
    }

    const mergeResult = mergeTextBlockWithPrevious(currentDoc, blockId);
    setOpenMenuBlockId(null);
    dismissSlashMenu();
    setPendingFocusEmptyTrigger(0);
    setPendingFocusEditorRoot(0);
    setFocusedBlockId(mergeResult.targetBlockId);
    setPendingFocusBlock({
      blockId: mergeResult.targetBlockId,
      field: 'text',
      caret: mergeResult.caretOffset,
    });
    commitDocumentChange(mergeResult.document, {
      coalesceKey: null,
      selectionBefore: {
        blockId,
        field: 'text',
        caretOffset: 0,
      },
      selectionAfter: {
        blockId: mergeResult.targetBlockId,
        field: 'text',
        caretOffset: mergeResult.caretOffset,
      },
    });
    return true;
  };

  const resetPreferredCaretX = useCallback((): void => {
    preferredCaretXRef.current = null;
  }, []);

  const handleArrowNavigate = (
    blockId: string,
    sourceField: ArrowNavigationSourceField,
    direction: ArrowNavigationDirection,
    caretClientX: number | null,
  ): boolean => {
    if (disabled) {
      return false;
    }
    const target = resolveAdjacentBlockNavigation(
      documentRef.current.blocks,
      blockId,
      sourceField,
      direction,
    );
    if (!target) {
      return false;
    }

    const isVertical = direction === 'up' || direction === 'down';
    if (!isVertical) {
      preferredCaretXRef.current = null;
    } else if (preferredCaretXRef.current === null && caretClientX !== null) {
      preferredCaretXRef.current = caretClientX;
    }

    if (historyEnabled && historyRef.current) {
      historyRef.current = commitHistoryBarrier(historyRef.current);
    }
    setOpenMenuBlockId(null);
    setPendingFocusEmptyTrigger(0);
    setPendingFocusEditorRoot(0);
    setFocusedBlockId(target.blockId);

    const visualLine: 'first' | 'last' | null =
      target.placement === 'first-line'
        ? 'first'
        : target.placement === 'last-line'
          ? 'last'
          : null;
    const caret: TextCaretPlacement | null =
      target.field === 'block'
        ? null
        : target.placement === 'start'
          ? 'start'
          : target.placement === 'end'
            ? 'end'
            : null;

    setPendingFocusBlock({
      blockId: target.blockId,
      field: target.field,
      caret,
      visualLine,
      preferredClientX: visualLine !== null ? preferredCaretXRef.current : null,
    });
    return true;
  };

  const handleFocusBlock = (blockId: string): void => {
    setFocusedBlockId(blockId);
    setOpenMenuBlockId((current) => (current === blockId ? current : null));
    if (slashMenu !== null && slashMenu.blockId !== blockId) {
      dismissSlashMenu(undefined, { commitBarrier: true });
    }
  };

  const handleBlurBlock = (blockId: string): void => {
    setFocusedBlockId((current) => (current === blockId ? null : current));
    if (slashMenu?.blockId === blockId) {
      dismissSlashMenu(blockId, { commitBarrier: true });
    }
    if (historyEnabled && historyRef.current) {
      historyRef.current = commitHistoryBarrier(historyRef.current);
    }
  };

  const handleTextChange = (
    blockId: string,
    nextText: string,
    meta?: TextChangeMeta,
  ): void => {
    if (!onChange) {
      return;
    }
    const currentDoc = documentRef.current;
    const existing = currentDoc.blocks.find((block) => block.id === blockId);
    const prevLength =
      existing && !isImageLikeBlock(existing) ? existing.text.length : 0;
    const nextCaret =
      meta?.caretOffset !== undefined && meta.caretOffset !== null
        ? meta.caretOffset
        : nextText.length;
    const nextDoc = applyTextBlockEdit(currentDoc, blockId, nextText, {
      caretAfter: nextCaret,
      activeStyles: meta?.activeStyles,
    });

    const isSlashActiveForBlock = activeSlashMenuBlockId === blockId;
    if (
      !isSlashActiveForBlock &&
      existing &&
      !isImageLikeBlock(existing) &&
      existing.text.length === 0 &&
      nextText === '/' &&
      !meta?.forceNewEntry
    ) {
      slashPreHistoryRef.current = historyEnabledRef.current
        ? historyRef.current
        : null;
      setOpenMenuBlockId(null);
      setSlashMenu({ blockId, highlightedIndex: 0 });
      commitDocumentChange(nextDoc, {
        coalesceKey: getHistoryCoalesceKey('slash', blockId),
        selectionBefore: {
          blockId,
          field: 'text',
          caretOffset: 0,
        },
        selectionAfter: {
          blockId,
          field: 'text',
          caretOffset: nextCaret,
        },
      });
      return;
    }

    if (isSlashActiveForBlock) {
      const nextSlashQuery = parseSlashQuery(nextText);
      if (nextSlashQuery !== null) {
        setSlashMenu({ blockId, highlightedIndex: 0 });
        commitDocumentChange(nextDoc, {
          amendPresent: true,
          amendCoalesceKey: getHistoryCoalesceKey('slash', blockId),
          selectionAfter: {
            blockId,
            field: 'text',
            caretOffset: nextCaret,
          },
        });
        return;
      }

      const preHistory = slashPreHistoryRef.current;
      slashPreHistoryRef.current = null;
      setSlashMenu(null);
      if (
        nextText.length === 0 &&
        preHistory !== null &&
        historyEnabledRef.current &&
        areDocumentsEqual(preHistory.present.document, nextDoc)
      ) {
        historyRef.current = preHistory;
        notifyHistoryStatusIfChanged();
        onChange(nextDoc);
        return;
      }
      commitDocumentChange(nextDoc, {
        coalesceKey: null,
        selectionBefore: {
          blockId,
          field: 'text',
          caretOffset: prevLength,
        },
        selectionAfter: {
          blockId,
          field: 'text',
          caretOffset: nextCaret,
        },
      });
      return;
    }

    commitDocumentChange(nextDoc, {
      coalesceKey: getHistoryCoalesceKey('text', blockId),
      forceNewEntry: meta?.forceNewEntry ?? false,
      selectionBefore: {
        blockId,
        field: 'text',
        caretOffset: prevLength,
      },
      selectionAfter: {
        blockId,
        field: 'text',
        caretOffset: nextCaret,
      },
    });
  };

  const handleSelectSlashComponent = (
    blockId: string,
    kind: SlashComponentKind,
  ): void => {
    if (!onChange) {
      return;
    }
    const currentDoc = documentRef.current;
    const existing = currentDoc.blocks.find((block) => block.id === blockId);
    if (!existing || isImageLikeBlock(existing)) {
      dismissSlashMenu(blockId);
      return;
    }
    const nextBlock =
      kind === 'image'
        ? createImageBlock(blockId)
        : createBlockFromVariant(blockId, kind, '');
    const nextDoc = updateBlock(currentDoc, blockId, nextBlock);
    const preHistory = slashPreHistoryRef.current;
    slashPreHistoryRef.current = null;
    setSlashMenu(null);
    setOpenMenuBlockId(null);
    setPendingFocusEmptyTrigger(0);
    setPendingFocusEditorRoot(0);
    setFocusedBlockId(blockId);
    setPendingFocusBlock(
      kind === 'image'
        ? {
            blockId,
            field: 'choose-image',
            caret: null,
          }
        : {
            blockId,
            field: 'text',
            caret: 0,
          },
    );

    const selectionAfter: HistorySelection = {
      blockId,
      field: kind === 'image' ? 'block' : 'text',
      caretOffset: kind === 'image' ? null : 0,
    };

    if (historyEnabledRef.current && historyRef.current) {
      if (
        preHistory !== null &&
        areDocumentsEqual(preHistory.present.document, nextDoc)
      ) {
        historyRef.current = preHistory;
        notifyHistoryStatusIfChanged();
        onChange(nextDoc);
        return;
      }
      if (
        historyRef.current.present.coalesceKey ===
          getHistoryCoalesceKey('slash', blockId) &&
        historyRef.current.past.length > 0
      ) {
        commitDocumentChange(nextDoc, {
          amendPresent: true,
          amendCoalesceKey: null,
          selectionAfter,
        });
        return;
      }
    }

    commitDocumentChange(nextDoc, {
      coalesceKey: null,
      selectionBefore: {
        blockId,
        field: 'text',
        caretOffset: existing.text.length,
      },
      selectionAfter,
    });
  };

  const handleToggleTextStyle = (
    blockId: string,
    style: InlineTextStyle,
    selectionStart: number,
    selectionEnd: number,
  ): void => {
    if (!onChange) {
      return;
    }
    const currentDoc = documentRef.current;
    const nextDoc = toggleTextBlockStyle(
      currentDoc,
      blockId,
      style,
      selectionStart,
      selectionEnd,
    );
    const sel: HistorySelection = {
      blockId,
      field: 'text',
      caretOffset: selectionEnd,
    };
    commitDocumentChange(nextDoc, {
      coalesceKey: null,
      forceNewEntry: true,
      selectionBefore: sel,
      selectionAfter: sel,
    });
  };

  const handleVariantChange = (blockId: string, nextVariant: TextBlockVariant): void => {
    if (!onChange) {
      return;
    }
    const currentDoc = documentRef.current;
    const existing = currentDoc.blocks.find((block) => block.id === blockId);
    const caret = existing && !isImageLikeBlock(existing) ? existing.text.length : null;
    const sel: HistorySelection = {
      blockId,
      field: 'text',
      caretOffset: caret,
    };
    commitDocumentChange(convertTextBlock(currentDoc, blockId, nextVariant), {
      coalesceKey: null,
      selectionBefore: sel,
      selectionAfter: sel,
    });
  };

  const handleImageChange = (
    blockId: string,
    patch: UpdateImageBlockPatch,
    meta?: ImageChangeMeta,
  ): void => {
    if (!onChange) {
      return;
    }
    const currentDoc = documentRef.current;
    const existing = currentDoc.blocks.find(
      (block): block is ImageLikeBlock =>
        block.id === blockId && isImageLikeBlock(block),
    );
    if (!existing) {
      return;
    }
    const nextDoc =
      meta?.field === 'caption' && patch.caption !== undefined && patch.captionMarks === undefined
        ? applyImageCaptionEdit(currentDoc, blockId, patch.caption, {
            caretAfter: meta.caretOffset,
            activeStyles: meta.activeStyles,
          })
        : updateImageBlock(currentDoc, blockId, patch);

    if (meta?.fromUpload && pastedUploadBlockIdsRef.current.has(blockId)) {
      pastedUploadBlockIdsRef.current.delete(blockId);
      const pasteUploadKey = getHistoryCoalesceKey('paste-upload', blockId);
      if (
        historyRef.current &&
        historyRef.current.present.coalesceKey === pasteUploadKey &&
        historyRef.current.past.length > 0
      ) {
        commitDocumentChange(nextDoc, {
          amendPresent: true,
          amendCoalesceKey: null,
        });
        return;
      }
    }

    if (meta?.field === 'alt') {
      const nextAlt = patch.alt ?? existing.alt;
      commitDocumentChange(nextDoc, {
        coalesceKey: getHistoryCoalesceKey('image-alt', blockId),
        selectionBefore: {
          blockId,
          field: 'alt',
          caretOffset: existing.alt.length,
        },
        selectionAfter: {
          blockId,
          field: 'alt',
          caretOffset: meta.caretOffset ?? nextAlt.length,
        },
      });
      return;
    }

    if (meta?.field === 'caption') {
      const prevCaption = existing.caption ?? '';
      const nextCaption = patch.caption ?? prevCaption;
      commitDocumentChange(nextDoc, {
        coalesceKey: getHistoryCoalesceKey('image-caption', blockId),
        forceNewEntry: meta.forceNewEntry ?? false,
        selectionBefore: {
          blockId,
          field: 'caption',
          caretOffset: prevCaption.length,
        },
        selectionAfter: {
          blockId,
          field: 'caption',
          caretOffset: meta.caretOffset ?? nextCaption.length,
        },
      });
      return;
    }

    const blockSel: HistorySelection = {
      blockId,
      field: 'block',
      caretOffset: null,
    };
    commitDocumentChange(nextDoc, {
      coalesceKey: null,
      selectionBefore: blockSel,
      selectionAfter: blockSel,
    });
  };

  const handleToggleImageCaptionStyle = (
    blockId: string,
    style: InlineTextStyle,
    selectionStart: number,
    selectionEnd: number,
  ): void => {
    if (!onChange) {
      return;
    }
    const currentDoc = documentRef.current;
    const nextDoc = toggleImageCaptionStyle(
      currentDoc,
      blockId,
      style,
      selectionStart,
      selectionEnd,
    );
    const sel: HistorySelection = {
      blockId,
      field: 'caption',
      caretOffset: selectionEnd,
    };
    commitDocumentChange(nextDoc, {
      coalesceKey: null,
      forceNewEntry: true,
      selectionBefore: sel,
      selectionAfter: sel,
    });
  };

  const handleDragHandlePointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    block: EditorBlock,
    index: number,
  ): void => {
    if (disabled || pointerDragRef.current !== null) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    const editorEl = editorRef.current;
    const wrapperEl = blockWrapperRefs.current.get(block.id);
    if (!editorEl || !wrapperEl) {
      return;
    }

    event.preventDefault();

    const handleElement = event.currentTarget;
    handleElement.setAttribute('data-d-editor-drag-pressed', 'true');
    try {
      if (typeof handleElement.setPointerCapture === 'function') {
        handleElement.setPointerCapture(event.pointerId);
      }
    } catch {
      // Ignore pointer capture errors in synthetic test environments.
    }

    const editorRect = editorEl.getBoundingClientRect();
    const wrapperRect = wrapperEl.getBoundingClientRect();

    const session: PointerDragSession = {
      pointerId: event.pointerId,
      blockId: block.id,
      fromIndex: index,
      label: getBlockDisplayLabel(block),
      handleElement,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startEditorTop: editorRect.top,
      draggedHeight: wrapperRect.height,
      isDragging: false,
      lastClientY: event.clientY,
      insertionIndex: index,
      rafId: null,
      lastFrameTime: null,
      cleanupListeners: null,
    };

    const cleanupPendingPress = (): void => {
      if (pointerDragRef.current === session) {
        pointerDragRef.current = null;
      }
      session.cleanupListeners?.();
      session.cleanupListeners = null;
      try {
        if (
          typeof session.handleElement.hasPointerCapture === 'function' &&
          session.handleElement.hasPointerCapture(session.pointerId)
        ) {
          session.handleElement.releasePointerCapture(session.pointerId);
        }
      } catch {
        // Ignore if pointer capture was already released.
      }
    };

    const startAutoScrollLoop = (): void => {
      if (typeof requestAnimationFrame !== 'function') {
        return;
      }
      const scrollContainer = findVerticalScrollContainer(editorEl);
      const tick = (now: number): void => {
        const active = pointerDragRef.current;
        if (!active || active !== session || !active.isDragging) {
          return;
        }
        const dt =
          active.lastFrameTime === null
            ? 16
            : Math.min(64, Math.max(1, now - active.lastFrameTime));
        active.lastFrameTime = now;

        const isWindow = scrollContainer === window;
        const containerTop = isWindow
          ? 0
          : (scrollContainer as HTMLElement).getBoundingClientRect().top;
        const containerBottom = isWindow
          ? window.innerHeight
          : (scrollContainer as HTMLElement).getBoundingClientRect().bottom;
        const containerHeight = Math.max(1, containerBottom - containerTop);
        const edgeZone = Math.max(
          48,
          Math.min(active.draggedHeight, containerHeight / 3),
        );

        let velocityPxPerSec = 0;
        if (active.lastClientY < containerTop + edgeZone) {
          const depth = Math.min(
            2,
            (containerTop + edgeZone - active.lastClientY) / edgeZone,
          );
          velocityPxPerSec = -depth * 480;
        } else if (active.lastClientY > containerBottom - edgeZone) {
          const depth = Math.min(
            2,
            (active.lastClientY - (containerBottom - edgeZone)) / edgeZone,
          );
          velocityPxPerSec = depth * 480;
        }

        if (velocityPxPerSec !== 0) {
          const step = (velocityPxPerSec * dt) / 1000;
          if (isWindow) {
            const beforeY = window.scrollY;
            window.scrollBy(0, step);
            if (window.scrollY !== beforeY) {
              updatePointerDragVisuals(active.lastClientY);
            }
          } else {
            const scroller = scrollContainer as HTMLElement;
            const beforeTop = scroller.scrollTop;
            scroller.scrollTop += step;
            if (scroller.scrollTop !== beforeTop) {
              updatePointerDragVisuals(active.lastClientY);
            }
          }
        }

        active.rafId = requestAnimationFrame(tick);
      };
      session.rafId = requestAnimationFrame(tick);
    };

    const promoteToDrag = (clientY: number): void => {
      if (session.isDragging) {
        return;
      }
      session.isDragging = true;
      setOpenMenuBlockId(null);
      dismissSlashMenu(undefined, { commitBarrier: true });
      setFocusedBlockId(null);
      setKeyboardGrab(null);
      setDraggingBlockId(block.id);
      updatePointerDragVisuals(clientY);
      startAutoScrollLoop();
    };

    if (typeof window !== 'undefined') {
      const handlePointerMove = (moveEvent: PointerEvent): void => {
        const active = pointerDragRef.current;
        if (!active || active !== session || moveEvent.pointerId !== active.pointerId) {
          return;
        }
        if (!active.isDragging) {
          if (
            !hasExceededDragThreshold(
              active.startClientX,
              active.startClientY,
              moveEvent.clientX,
              moveEvent.clientY,
            )
          ) {
            return;
          }
          promoteToDrag(moveEvent.clientY);
          return;
        }
        updatePointerDragVisuals(moveEvent.clientY);
      };

      const handlePointerUp = (upEvent: PointerEvent): void => {
        const active = pointerDragRef.current;
        if (!active || active !== session || upEvent.pointerId !== active.pointerId) {
          return;
        }
        suppressNextHandleClick(active.blockId);
        if (!active.isDragging) {
          cleanupPendingPress();
          toggleBlockMenu(active.blockId, active.label);
          return;
        }
        updatePointerDragVisuals(upEvent.clientY);
        finishPointerDrag('commit');
      };

      const handlePointerCancel = (cancelEvent: PointerEvent): void => {
        const active = pointerDragRef.current;
        if (!active || active !== session || cancelEvent.pointerId !== active.pointerId) {
          return;
        }
        if (!active.isDragging) {
          cleanupPendingPress();
          return;
        }
        finishPointerDrag('cancel');
      };

      const handleLostPointerCapture = (lostEvent: PointerEvent): void => {
        const active = pointerDragRef.current;
        if (!active || active !== session || lostEvent.pointerId !== active.pointerId) {
          return;
        }
        if (!active.isDragging) {
          cleanupPendingPress();
          return;
        }
        finishPointerDrag('commit');
      };

      const handleKeyDown = (keyEvent: globalThis.KeyboardEvent): void => {
        if (keyEvent.key === 'Escape' && pointerDragRef.current === session) {
          keyEvent.preventDefault();
          if (!session.isDragging) {
            cleanupPendingPress();
            return;
          }
          finishPointerDrag('cancel');
        }
      };

      window.document.addEventListener('pointermove', handlePointerMove);
      window.document.addEventListener('pointerup', handlePointerUp);
      window.document.addEventListener('pointercancel', handlePointerCancel);
      window.document.addEventListener('keydown', handleKeyDown);
      handleElement.addEventListener('lostpointercapture', handleLostPointerCapture);

      session.cleanupListeners = () => {
        handleElement.removeAttribute('data-d-editor-drag-pressed');
        window.document.removeEventListener('pointermove', handlePointerMove);
        window.document.removeEventListener('pointerup', handlePointerUp);
        window.document.removeEventListener('pointercancel', handlePointerCancel);
        window.document.removeEventListener('keydown', handleKeyDown);
        handleElement.removeEventListener(
          'lostpointercapture',
          handleLostPointerCapture,
        );
      };
    }

    pointerDragRef.current = session;
  };

  const handleDragHandleClick = (block: EditorBlock): void => {
    if (disabled) {
      return;
    }
    if (suppressNextHandleClickRef.current === block.id) {
      suppressNextHandleClickRef.current = null;
      return;
    }
    toggleBlockMenu(block.id, getBlockDisplayLabel(block));
  };

  const handleDragHandleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    block: EditorBlock,
    index: number,
  ): void => {
    if (disabled || !onChange) {
      return;
    }
    const label = getBlockDisplayLabel(block);
    const total = document.blocks.length;
    const isGrabbed = keyboardGrab?.blockId === block.id;

    if (
      !isGrabbed &&
      event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      (event.key === 'ArrowUp' || event.key === 'ArrowDown')
    ) {
      event.preventDefault();
      const nextIndex = event.key === 'ArrowUp' ? index - 1 : index + 1;
      if (nextIndex < 0 || nextIndex >= total) {
        return;
      }
      setOpenMenuBlockId(null);
      pendingFlipRectsRef.current = snapshotBlockRects();
      pendingRefocusHandleIdRef.current = block.id;
      ignoringHandleBlurRef.current = true;
      const movedDoc = moveBlock(documentRef.current, index, nextIndex);
      commitDocumentChange(movedDoc, {
        coalesceKey: null,
        selectionBefore: { blockId: block.id, field: 'block', caretOffset: null },
        selectionAfter: { blockId: block.id, field: 'block', caretOffset: null },
      });
      announce(`Moved ${label} to position ${nextIndex + 1} of ${total}.`);
      return;
    }

    if (event.key === ' ' && event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      if (event.repeat) {
        return;
      }
      if (!isGrabbed) {
        setOpenMenuBlockId(null);
        setFocusedBlockId(null);
        preGrabHistoryRef.current = historyRef.current;
        liveGrabPreviewDocRef.current = documentRef.current;
        setKeyboardGrab({ blockId: block.id, originIndex: index });
        announce(
          `Grabbed ${label}, position ${index + 1} of ${total}. Use Up and Down arrow keys to move, Space or Enter to drop, Escape to cancel.`,
        );
      }
      return;
    }

    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (event.repeat) {
        return;
      }
      if (isGrabbed) {
        const baseHistory = preGrabHistoryRef.current;
        preGrabHistoryRef.current = null;
        liveGrabPreviewDocRef.current = null;
        setKeyboardGrab(null);
        if (historyEnabled && baseHistory && historyRef.current) {
          const finalDoc = documentRef.current;
          if (!areDocumentsEqual(baseHistory.present.document, finalDoc)) {
            historyRef.current = recordHistoryChange(baseHistory, finalDoc, {
              coalesceKey: null,
              timestampMs: Date.now(),
              selectionBefore: {
                blockId: block.id,
                field: 'block',
                caretOffset: null,
              },
              selectionAfter: {
                blockId: block.id,
                field: 'block',
                caretOffset: null,
              },
            });
            notifyHistoryStatusIfChanged();
          } else {
            historyRef.current = baseHistory;
          }
        }
        announce(`Dropped ${label} at position ${index + 1} of ${total}.`);
      } else {
        suppressNextHandleClick(block.id);
        toggleBlockMenu(block.id, label);
      }
      return;
    }

    if (!isGrabbed) {
      if (event.key === 'Escape' && activeOpenMenuId === block.id) {
        event.preventDefault();
        setOpenMenuBlockId(null);
        announce(`Closed ${label} menu.`);
      }
      return;
    }

    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = event.key === 'ArrowUp' ? index - 1 : index + 1;
      if (nextIndex < 0 || nextIndex >= total) {
        return;
      }
      pendingFlipRectsRef.current = snapshotBlockRects();
      pendingRefocusHandleIdRef.current = block.id;
      ignoringHandleBlurRef.current = true;
      const previewDoc = moveBlock(documentRef.current, index, nextIndex);
      liveGrabPreviewDocRef.current = previewDoc;
      onChange(previewDoc);
      announce(`Moved ${label} to position ${nextIndex + 1} of ${total}.`);
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      const originIndex = keyboardGrab.originIndex;
      const baseHistory = preGrabHistoryRef.current;
      preGrabHistoryRef.current = null;
      liveGrabPreviewDocRef.current = null;
      if (baseHistory) {
        historyRef.current = baseHistory;
      }
      setKeyboardGrab(null);
      if (originIndex !== index && originIndex >= 0 && originIndex < total) {
        pendingFlipRectsRef.current = snapshotBlockRects();
        pendingRefocusHandleIdRef.current = block.id;
        ignoringHandleBlurRef.current = true;
        onChange(moveBlock(documentRef.current, index, originIndex));
      }
      announce(`Cancelled moving ${label}.`);
    }
  };

  const handleDragHandleBlur = (blockId: string): void => {
    if (ignoringHandleBlurRef.current) {
      return;
    }
    if (keyboardGrab?.blockId === blockId) {
      const baseHistory = preGrabHistoryRef.current;
      preGrabHistoryRef.current = null;
      liveGrabPreviewDocRef.current = null;
      if (historyEnabled && baseHistory && historyRef.current) {
        const finalDoc = documentRef.current;
        if (!areDocumentsEqual(baseHistory.present.document, finalDoc)) {
          historyRef.current = recordHistoryChange(baseHistory, finalDoc, {
            coalesceKey: null,
            timestampMs: Date.now(),
            selectionBefore: { blockId, field: 'block', caretOffset: null },
            selectionAfter: { blockId, field: 'block', caretOffset: null },
          });
          notifyHistoryStatusIfChanged();
        } else {
          historyRef.current = baseHistory;
        }
      }
    }
    setKeyboardGrab((current) => (current?.blockId === blockId ? null : current));
  };

  const handleRemove = (blockId: string): void => {
    if (!onChange) {
      return;
    }
    const currentDoc = documentRef.current;
    const removedBlock = currentDoc.blocks.find((b) => b.id === blockId);
    if (!removedBlock || isFeatureBlock(removedBlock)) {
      return;
    }
    dropQueuedUploadsForBlock(blockId);
    const nextDoc = removeBlock(currentDoc, blockId);
    setFocusedBlockId((current) => (current === blockId ? null : current));
    setOpenMenuBlockId((current) => (current === blockId ? null : current));
    dismissSlashMenu(blockId);
    setKeyboardGrab((current) => (current?.blockId === blockId ? null : current));
    if (nextDoc.blocks.length === 0) {
      setPendingFocusBlock(null);
      setPendingFocusEditorRoot(0);
      setPendingFocusEmptyTrigger((count) => count + 1);
    } else {
      setPendingFocusBlock(null);
      setPendingFocusEditorRoot((count) => count + 1);
    }
    commitDocumentChange(nextDoc, {
      coalesceKey: null,
      selectionBefore: {
        blockId,
        field: isImageLikeBlock(removedBlock) ? 'block' : 'text',
        caretOffset: isImageLikeBlock(removedBlock)
          ? null
          : removedBlock.text.length,
      },
      selectionAfter: null,
    });
  };

  const handleKeyboardDelete = (
    blockId: string,
    direction: DeleteFocusDirection,
  ): void => {
    if (!onChange) {
      return;
    }
    const currentDoc = documentRef.current;
    const deletedIndex = currentDoc.blocks.findIndex((b) => b.id === blockId);
    if (deletedIndex === -1) {
      return;
    }
    const deletedBlock = currentDoc.blocks[deletedIndex]!;
    if (isFeatureBlock(deletedBlock)) {
      return;
    }
    dropQueuedUploadsForBlock(blockId);
    const focusTarget = resolvePostDeleteFocusTarget(
      currentDoc.blocks,
      deletedIndex,
      direction,
    );
    const nextDoc = removeBlock(currentDoc, blockId);
    setOpenMenuBlockId((current) => (current === blockId ? null : current));
    dismissSlashMenu(blockId);
    setKeyboardGrab((current) => (current?.blockId === blockId ? null : current));

    let selectionAfter: HistorySelection | null = null;
    if (focusTarget.kind === 'empty-trigger') {
      setFocusedBlockId(null);
      setPendingFocusBlock(null);
      setPendingFocusEditorRoot(0);
      setPendingFocusEmptyTrigger((count) => count + 1);
    } else {
      setPendingFocusEmptyTrigger(0);
      setPendingFocusEditorRoot(0);
      setFocusedBlockId(focusTarget.blockId);
      const targetBlock = nextDoc.blocks.find((b) => b.id === focusTarget.blockId);
      const targetCaret =
        targetBlock && !isImageLikeBlock(targetBlock)
          ? focusTarget.caret === 'end'
            ? targetBlock.text.length
            : 0
          : null;
      setPendingFocusBlock({
        blockId: focusTarget.blockId,
        field: targetBlock && !isImageLikeBlock(targetBlock) ? 'text' : 'block',
        caret: focusTarget.caret,
      });
      selectionAfter = {
        blockId: focusTarget.blockId,
        field: targetBlock && !isImageLikeBlock(targetBlock) ? 'text' : 'block',
        caretOffset: targetCaret,
      };
    }

    commitDocumentChange(nextDoc, {
      coalesceKey: null,
      selectionBefore: {
        blockId,
        field: isImageLikeBlock(deletedBlock) ? 'block' : 'text',
        caretOffset: isImageLikeBlock(deletedBlock) ? null : 0,
      },
      selectionAfter,
    });
  };

  const handleCopyBlock = (
    blockId: string,
    nativeData?: DataTransfer | null,
  ): void => {
    const block = documentRef.current.blocks.find((item) => item.id === blockId);
    if (!block) {
      return;
    }
    const blockToCopy: EditorBlock = isFeatureBlock(block)
      ? createImageBlock(
          block.id,
          block.src,
          block.alt,
          block.caption,
          block.captionMarks,
          getEffectiveImageWidth(block),
        )
      : block;
    void writeBlocksToWebClipboard([blockToCopy], nativeData).then((ok) => {
      announceStatus(ok ? 'Copied block' : 'Copy failed');
    });
  };

  const handleCutBlock = (
    blockId: string,
    nativeData?: DataTransfer | null,
  ): void => {
    if (!onChange) {
      return;
    }
    const currentDoc = documentRef.current;
    const block = currentDoc.blocks.find((item) => item.id === blockId);
    if (!block || isFeatureBlock(block)) {
      return;
    }
    dropQueuedUploadsForBlock(blockId);
    void writeBlocksToWebClipboard([block], nativeData);
    const nextDoc = removeBlock(currentDoc, blockId);
    setFocusedBlockId((current) => (current === blockId ? null : current));
    setOpenMenuBlockId((current) => (current === blockId ? null : current));
    dismissSlashMenu(blockId);
    setKeyboardGrab((current) => (current?.blockId === blockId ? null : current));
    if (nextDoc.blocks.length === 0) {
      setPendingFocusBlock(null);
      setPendingFocusEditorRoot(0);
      setPendingFocusEmptyTrigger((count) => count + 1);
    } else {
      setPendingFocusBlock(null);
      setPendingFocusEditorRoot((count) => count + 1);
    }
    commitDocumentChange(nextDoc, {
      coalesceKey: null,
      selectionBefore: {
        blockId,
        field: isImageLikeBlock(block) ? 'block' : 'text',
        caretOffset: isImageLikeBlock(block) ? null : block.text.length,
      },
      selectionAfter: null,
    });
    announceStatus('Cut block');
  };

  const handleDuplicateBlock = (blockId: string): void => {
    if (!onChange) {
      return;
    }
    const sourceBlock = documentRef.current.blocks.find(
      (item) => item.id === blockId,
    );
    if (!sourceBlock || isFeatureBlock(sourceBlock)) {
      return;
    }
    const selectionBefore = readActiveDomSelection();
    const result = duplicateBlock(documentRef.current, blockId);
    const cloned = result.document.blocks.find(
      (item) => item.id === result.duplicatedBlockId,
    );
    const nextField: HistorySelectionField =
      cloned && !isImageLikeBlock(cloned) ? 'text' : 'block';
    const nextCaret =
      cloned && !isImageLikeBlock(cloned) ? cloned.text.length : null;
    setOpenMenuBlockId(null);
    dismissSlashMenu();
    setPendingFocusEmptyTrigger(0);
    setPendingFocusEditorRoot(0);
    setFocusedBlockId(result.duplicatedBlockId);
    setPendingFocusBlock({
      blockId: result.duplicatedBlockId,
      field: nextField,
      caret: nextCaret,
    });
    commitDocumentChange(result.document, {
      coalesceKey: null,
      selectionBefore,
      selectionAfter: {
        blockId: result.duplicatedBlockId,
        field: nextField,
        caretOffset: nextCaret,
      },
    });
    announceStatus('Duplicated block');
  };

  const applyClipboardPasteResult = (
    target: PasteTarget,
    parsed: WebClipboardReadResult,
  ): void => {
    if (!onChange) {
      return;
    }

    // 1. Direct binary image files (screenshots / copied image files)
    if (parsed.imageFiles.length > 0) {
      if (!image?.onUpload) {
        announceStatus('Image upload is not configured.');
        return;
      }

      // If focused on an empty ImageBlock and pasting a single image, upload into it directly.
      if (target.kind === 'block' && parsed.imageFiles.length === 1) {
        const targetBlock = documentRef.current.blocks.find(
          (item) => item.id === target.blockId,
        );
        if (
          targetBlock &&
          isImageLikeBlock(targetBlock) &&
          targetBlock.src.trim().length === 0
        ) {
          const taskId = nextUploadTaskIdRef.current++;
          enqueueImageUploadTasks([
            {
              blockId: targetBlock.id,
              task: { id: taskId, kind: 'file', file: parsed.imageFiles[0]! },
            },
          ]);
          announceStatus('Uploading pasted image…');
          return;
        }
      }

      const placeholders = parsed.imageFiles.map((_, index) =>
        createImageBlock(`paste_img_${index + 1}`, '', ''),
      );
      const selectionBefore = readActiveDomSelection();
      const result = pasteBlocksAtSelection(
        documentRef.current,
        target,
        placeholders,
        { preserveSingleBlockType: true },
      );
      setPendingFocusEmptyTrigger(0);
      setPendingFocusEditorRoot(0);
      if (result.focusBlockId !== null) {
        setFocusedBlockId(result.focusBlockId);
        setPendingFocusBlock({
          blockId: result.focusBlockId,
          field: 'block',
          caret: result.caretOffset,
        });
      }
      const singlePastedId =
        parsed.imageFiles.length === 1 ? (result.pastedBlockIds[0] ?? null) : null;
      if (singlePastedId !== null) {
        pastedUploadBlockIdsRef.current.add(singlePastedId);
      }
      commitDocumentChange(result.document, {
        coalesceKey:
          singlePastedId !== null
            ? getHistoryCoalesceKey('paste-upload', singlePastedId)
            : null,
        selectionBefore,
        selectionAfter:
          result.focusBlockId !== null
            ? {
                blockId: result.focusBlockId,
                field: 'block',
                caretOffset: null,
              }
            : null,
      });

      const tasks: Array<{
        readonly blockId: string;
        readonly task: PendingImageUploadTask;
      }> = [];
      parsed.imageFiles.forEach((file, index) => {
        const blockId = result.pastedBlockIds[index];
        if (blockId) {
          const taskId = nextUploadTaskIdRef.current++;
          tasks.push({ blockId, task: { id: taskId, kind: 'file', file } });
        }
      });
      enqueueImageUploadTasks(tasks);

      const count = tasks.length;
      const baseMsg =
        count === 1
          ? 'Uploading pasted image…'
          : `Uploading ${count} pasted images…`;
      announceStatus(
        parsed.truncated ? `${baseMsg} (limit reached)` : baseMsg,
      );
      return;
    }

    // 2. HTML / fragment / Markdown / plain-text blocks
    if (parsed.blocks.length === 0) {
      if (parsed.skippedImageCount > 0) {
        announceStatus(
          parsed.skippedImageCount === 1
            ? 'Skipped 1 external image (upload required)'
            : `Skipped ${parsed.skippedImageCount} external images (upload required)`,
        );
      }
      return;
    }

    const selectionBefore = readActiveDomSelection();
    const result = pasteBlocksAtSelection(
      documentRef.current,
      target,
      parsed.blocks,
      { preserveSingleBlockType: parsed.preserveSingleBlockType },
    );
    setPendingFocusEmptyTrigger(0);
    setPendingFocusEditorRoot(0);
    const focusBlock =
      result.focusBlockId !== null
        ? result.document.blocks.find((item) => item.id === result.focusBlockId)
        : undefined;
    const focusField: HistorySelectionField | null =
      focusBlock === undefined
        ? null
        : isImageLikeBlock(focusBlock)
          ? 'block'
          : 'text';
    if (result.focusBlockId !== null) {
      dismissSlashMenu();
      setFocusedBlockId(result.focusBlockId);
      setPendingFocusBlock({
        blockId: result.focusBlockId,
        field: focusField,
        caret: result.caretOffset,
      });
    }
    const singlePendingImageBlockId =
      parsed.blocks.length === 1 && parsed.pendingImages.length === 1
        ? (result.pastedBlockIds[parsed.pendingImages[0]!.blockIndex] ?? null)
        : null;
    if (singlePendingImageBlockId !== null) {
      pastedUploadBlockIdsRef.current.add(singlePendingImageBlockId);
    }
    commitDocumentChange(result.document, {
      coalesceKey:
        singlePendingImageBlockId !== null
          ? getHistoryCoalesceKey('paste-upload', singlePendingImageBlockId)
          : null,
      selectionBefore,
      selectionAfter:
        result.focusBlockId !== null
          ? {
              blockId: result.focusBlockId,
              field: focusField,
              caretOffset: result.caretOffset,
            }
          : null,
    });

    const tasks: Array<{
      readonly blockId: string;
      readonly task: PendingImageUploadTask;
    }> = [];
    let extraSkipped = 0;

    for (const pending of parsed.pendingImages) {
      const allocatedId = result.pastedBlockIds[pending.blockIndex];
      if (!allocatedId) {
        continue;
      }
      if (pending.kind === 'data-uri') {
        const file = decodeDataUriToImageFile(
          pending.source,
          `pasted-image-${pending.blockIndex + 1}`,
        );
        if (file && image?.onUpload) {
          const taskId = nextUploadTaskIdRef.current++;
          tasks.push({ blockId: allocatedId, task: { id: taskId, kind: 'file', file } });
        } else {
          extraSkipped += 1;
        }
      } else if (pending.kind === 'remote-url' && clipboard?.onImportImageUrl) {
        const taskId = nextUploadTaskIdRef.current++;
        tasks.push({
          blockId: allocatedId,
          task: { id: taskId, kind: 'remote-url', url: pending.source },
        });
      }
    }

    enqueueImageUploadTasks(tasks);

    const totalSkipped = parsed.skippedImageCount + extraSkipped;
    const summaryParts: string[] = [];
    if (parsed.truncated) {
      summaryParts.push(`Pasted first ${parsed.blocks.length} blocks (limit reached)`);
    } else if (parsed.blocks.length > 1) {
      summaryParts.push(`Pasted ${parsed.blocks.length} blocks`);
    } else {
      summaryParts.push('Pasted');
    }
    if (tasks.length > 0) {
      summaryParts.push(
        tasks.length === 1
          ? 'uploading 1 image…'
          : `uploading ${tasks.length} images…`,
      );
    }
    if (totalSkipped > 0) {
      summaryParts.push(
        totalSkipped === 1
          ? 'skipped 1 external image'
          : `skipped ${totalSkipped} external images`,
      );
    }
    announceStatus(summaryParts.join('; '));
  };

  const readWebPastePayload = (
    data: DataTransfer | null | undefined,
    plainTextOnly: boolean,
  ): WebClipboardReadResult | null => {
    return readBlocksFromWebClipboardData(data, {
      plainTextOnly,
      enableMarkdown: enableMarkdownPaste,
      enableHtml: enableHtmlPaste,
      maxBlocks: maxPastedBlocks,
      allowDataUriImageUpload,
      allowRemoteImageImport,
    });
  };

  const handlePasteInText = (
    block: TextLikeBlock,
    event: ClipboardEvent<HTMLElement>,
    selectionRange?: DomSelectionOffsets,
  ): void => {
    if (!onChange) {
      return;
    }
    const plainTextOnly = consumePlainTextPasteFlag();
    const parsed = readWebPastePayload(event.clipboardData, plainTextOnly);
    if (
      !parsed ||
      (parsed.blocks.length === 0 &&
        parsed.imageFiles.length === 0 &&
        parsed.skippedImageCount === 0)
    ) {
      return;
    }

    const first = parsed.blocks[0];
    const shouldIntercept =
      block.type === 'text' ||
      plainTextOnly ||
      parsed.imageFiles.length > 0 ||
      parsed.pendingImages.length > 0 ||
      parsed.skippedImageCount > 0 ||
      parsed.preserveSingleBlockType ||
      parsed.blocks.length > 1 ||
      (first !== undefined && first.type !== 'text') ||
      (first !== undefined &&
        block.type === 'heading' &&
        first.text.includes('\n'));

    if (!shouldIntercept) {
      return;
    }

    event.preventDefault();
    const el = event.currentTarget;
    const selStart =
      selectionRange !== undefined
        ? selectionRange.start
        : el instanceof HTMLTextAreaElement
          ? (el.selectionStart ?? block.text.length)
          : block.text.length;
    const selEnd =
      selectionRange !== undefined
        ? selectionRange.end
        : el instanceof HTMLTextAreaElement
          ? (el.selectionEnd ?? block.text.length)
          : block.text.length;
    applyClipboardPasteResult(
      {
        kind: 'text',
        blockId: block.id,
        selectionStart: selStart,
        selectionEnd: selEnd,
      },
      parsed,
    );
  };

  const handlePasteAfterBlock = (
    blockId: string,
    event: ClipboardEvent<HTMLDivElement>,
  ): void => {
    if (!onChange) {
      return;
    }
    const plainTextOnly = consumePlainTextPasteFlag();
    const parsed = readWebPastePayload(event.clipboardData, plainTextOnly);
    if (
      !parsed ||
      (parsed.blocks.length === 0 &&
        parsed.imageFiles.length === 0 &&
        parsed.skippedImageCount === 0)
    ) {
      return;
    }
    event.preventDefault();
    applyClipboardPasteResult({ kind: 'block', blockId }, parsed);
  };

  const handlePasteAtEmptyOrSlot = (
    event: ClipboardEvent<HTMLDivElement>,
    slotIndex?: number,
  ): void => {
    if (!onChange) {
      return;
    }
    const targetEl = event.target as HTMLElement | null;
    if (
      targetEl &&
      (targetEl.tagName === 'INPUT' || targetEl.tagName === 'TEXTAREA')
    ) {
      return;
    }
    const resolvedIndex =
      slotIndex ?? (documentRef.current.blocks.length === 0 ? 0 : null);
    if (resolvedIndex === null) {
      return;
    }
    const plainTextOnly = consumePlainTextPasteFlag();
    const parsed = readWebPastePayload(event.clipboardData, plainTextOnly);
    if (
      !parsed ||
      (parsed.blocks.length === 0 &&
        parsed.imageFiles.length === 0 &&
        parsed.skippedImageCount === 0)
    ) {
      return;
    }
    event.preventDefault();
    applyClipboardPasteResult({ kind: 'empty', index: resolvedIndex }, parsed);
  };

  const paddingPresentation = resolveEditorPaddingPresentation(padding);
  const editorStyles = paddingPresentation.extraStyleCss
    ? `${EDITOR_PADDING_BASE_STYLES}\n${paddingPresentation.extraStyleCss}\n${INSERT_SLOT_STYLES}`
    : `${EDITOR_PADDING_BASE_STYLES}\n${INSERT_SLOT_STYLES}`;

  return (
    <div
      ref={editorRef}
      tabIndex={disabled ? undefined : -1}
      data-d-editor=""
      data-document-id={document.id}
      data-schema-version={String(document.schemaVersion)}
      data-block-count={String(document.blocks.length)}
      data-d-editor-scrolling={isMobileScrolling ? 'true' : 'false'}
      data-d-editor-dragging={draggingBlockId !== null ? 'true' : 'false'}
      data-d-editor-custom-bp={paddingPresentation.customBreakpointKey}
      className={className}
      onKeyDown={handleRootKeyDown}
      onPaste={(event) => handlePasteAtEmptyOrSlot(event)}
      style={{
        ...paddingPresentation.cssVars,
        position: 'relative',
        color: '#0f172a',
        overflow: 'visible',
        outline: 'none',
      }}
    >
      <style>{editorStyles}</style>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-d-editor-sr-live=""
        data-d-editor-status=""
      >
        {liveAnnouncement || statusMessage}
      </div>
      <div
        ref={contentRef}
        data-d-editor-content=""
        data-d-editor-flush-top={
          document.blocks.length > 0 &&
          isFeatureBlock(document.blocks[0]!) &&
          getEffectiveImageWidth(document.blocks[0]!) === 'full' &&
          isSafeImageSrc(document.blocks[0]!.src)
            ? 'true'
            : undefined
        }
      >
        {document.blocks.length === 0 ? (
        <div
          tabIndex={disabled ? undefined : 0}
          data-d-editor-empty=""
          onPaste={(event) => handlePasteAtEmptyOrSlot(event, 0)}
          style={{
            padding: '16px',
            borderRadius: '10px',
            border: '1px dashed #cbd5e1',
            backgroundColor: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            textAlign: 'center',
          }}
        >
          <p style={{ margin: 0, fontSize: '0.875rem', color: '#475569' }}>
            Start your document by inserting a component or pasting content.
          </p>
          <InsertSlot
            index={0}
            positionLabel="first component"
            compact={false}
            disabled={disabled}
            triggerRef={(node) => {
              emptyInsertTriggerRef.current = node;
            }}
            onInsert={handleInsert}
          />
        </div>
      ) : (
        document.blocks.map((block, index) => {
          const nextIndex = index + 1;
          const isDraggingThis = draggingBlockId === block.id;
          const isKeyboardGrabbed = keyboardGrab?.blockId === block.id;
          const isFocusedThis = activeFocusedId === block.id;
          const isMenuOpenThis = activeOpenMenuId === block.id;
          const menuId = `${idPrefix}-floating-menu-${block.id}`;
          const blockLabel = getBlockDisplayLabel(block);
          const blockPadding = getBlockVerticalPadding(block);
          const isFlushTopFeature =
            index === 0 &&
            isFeatureBlock(block) &&
            getEffectiveImageWidth(block) === 'full' &&
            isSafeImageSrc(block.src);

          return (
            <div
              key={block.id}
              ref={(node) => {
                if (node) {
                  blockWrapperRefs.current.set(block.id, node);
                } else {
                  blockWrapperRefs.current.delete(block.id);
                }
              }}
              data-d-editor-block-wrapper={block.id}
              data-block-type={block.type}
              data-image-width={
                isImageLikeBlock(block)
                  ? getEffectiveImageWidth(block)
                  : undefined
              }
              data-d-editor-flush-top-block={
                isFlushTopFeature ? 'true' : undefined
              }
              data-d-editor-block-focused={isFocusedThis ? 'true' : undefined}
              data-d-editor-block-menu-open={isMenuOpenThis ? 'true' : undefined}
              data-d-editor-block-dragging={isDraggingThis ? 'true' : undefined}
              data-d-editor-block-grabbed={isKeyboardGrabbed ? 'true' : undefined}
              style={{
                position: 'relative',
                paddingBlockStart: index === 0 ? 0 : `${blockPadding.top}px`,
                paddingBlockEnd: `${blockPadding.bottom}px`,
              }}
            >
              {index === 0 ? (
                <InsertSlot
                  index={0}
                  positionLabel="at top"
                  compact
                  placement="top"
                  flushTop={isFlushTopFeature}
                  disabled={disabled}
                  onInsert={handleInsert}
                />
              ) : null}

              <div
                data-d-editor-block-row={block.id}
                style={{
                  position: 'relative',
                }}
              >
                <div data-d-editor-gutter-left={block.id}>
                  <div
                    data-d-editor-gutter-left-stack={block.id}
                    style={{
                      marginTop: `${isFlushTopFeature ? 8 : getDragHandleTopOffsetPx(block)}px`,
                    }}
                  >
                    <DragHandleButton
                      blockId={block.id}
                      label={blockLabel}
                      disabled={disabled}
                      isMenuOpen={isMenuOpenThis}
                      menuId={menuId}
                      isKeyboardGrabbed={isKeyboardGrabbed}
                      buttonRef={(node) => {
                        if (node) {
                          dragHandleRefs.current.set(block.id, node);
                        } else {
                          dragHandleRefs.current.delete(block.id);
                        }
                      }}
                      onPointerDown={(event) =>
                        handleDragHandlePointerDown(event, block, index)
                      }
                      onClick={() => handleDragHandleClick(block)}
                      onKeyDown={(event) =>
                        handleDragHandleKeyDown(event, block, index)
                      }
                      onBlur={() => handleDragHandleBlur(block.id)}
                    />
                    <InsertAfterBlockButton
                      blockId={block.id}
                      label={blockLabel}
                      disabled={disabled}
                      onInsertAfter={() => handleInsert(nextIndex)}
                    />
                  </div>
                </div>

                <div data-d-editor-block-content="" style={{ minWidth: 0 }}>
                  {isImageLikeBlock(block) ? (
                    <EditableImageBlockItem
                      block={block}
                      idPrefix={idPrefix}
                      menuId={menuId}
                      anchorMenuInsideTop={isFlushTopFeature}
                      isFocused={isFocusedThis}
                      isMenuOpen={isMenuOpenThis}
                      shouldAutoFocus={pendingFocusBlock?.blockId === block.id}
                      autoFocusField={
                        pendingFocusBlock?.blockId === block.id
                          ? pendingFocusBlock.field
                          : undefined
                      }
                      autoFocusCaret={
                        pendingFocusBlock?.blockId === block.id
                          ? pendingFocusBlock.caret
                          : undefined
                      }
                      autoFocusVisualLine={
                        pendingFocusBlock?.blockId === block.id
                          ? pendingFocusBlock.visualLine
                          : undefined
                      }
                      autoFocusPreferredClientX={
                        pendingFocusBlock?.blockId === block.id
                          ? pendingFocusBlock.preferredClientX
                          : undefined
                      }
                      disabled={disabled}
                      imageConfig={image}
                      onImportImageUrl={clipboard?.onImportImageUrl}
                      pendingUploadTask={activeUploadTasks[block.id]}
                      onPendingUploadSettled={handlePendingUploadSettled}
                      onFocusBlock={handleFocusBlock}
                      onBlurBlock={handleBlurBlock}
                      onCloseMenu={closeBlockMenu}
                      onAutoFocusHandled={() => setPendingFocusBlock(null)}
                      onImageChange={handleImageChange}
                      onToggleCaptionStyle={handleToggleImageCaptionStyle}
                      onArrowNavigate={handleArrowNavigate}
                      onResetPreferredCaretX={resetPreferredCaretX}
                      onEnterInsertTextBlock={handleInsertTextAfterBlock}
                      onKeyboardDelete={handleKeyboardDelete}
                      onCopyBlock={handleCopyBlock}
                      onCutBlock={handleCutBlock}
                      onDuplicateBlock={handleDuplicateBlock}
                      onPasteAfterBlock={handlePasteAfterBlock}
                    />
                  ) : (
                    <EditableTextBlockItem
                      block={block}
                      idPrefix={idPrefix}
                      menuId={menuId}
                      isFocused={isFocusedThis}
                      isMenuOpen={isMenuOpenThis}
                      isSlashMenuOpen={activeSlashMenuBlockId === block.id}
                      slashHighlightIndex={
                        activeSlashMenuBlockId === block.id && slashMenu !== null
                          ? slashMenu.highlightedIndex
                          : 0
                      }
                      shouldAutoFocus={pendingFocusBlock?.blockId === block.id}
                      autoFocusCaret={
                        pendingFocusBlock?.blockId === block.id
                          ? pendingFocusBlock.caret
                          : undefined
                      }
                      autoFocusVisualLine={
                        pendingFocusBlock?.blockId === block.id
                          ? pendingFocusBlock.visualLine
                          : undefined
                      }
                      autoFocusPreferredClientX={
                        pendingFocusBlock?.blockId === block.id
                          ? pendingFocusBlock.preferredClientX
                          : undefined
                      }
                      disabled={disabled}
                      onFocusBlock={handleFocusBlock}
                      onBlurBlock={handleBlurBlock}
                      onCloseMenu={closeBlockMenu}
                      onSlashHighlightChange={(nextIndex) =>
                        setSlashMenu((current) =>
                          current && current.blockId === block.id
                            ? { blockId: block.id, highlightedIndex: nextIndex }
                            : current,
                        )
                      }
                      onSelectSlashComponent={handleSelectSlashComponent}
                      onDismissSlashMenu={(id) =>
                        dismissSlashMenu(id, { commitBarrier: true })
                      }
                      onAutoFocusHandled={() => setPendingFocusBlock(null)}
                      onTextChange={handleTextChange}
                      onToggleTextStyle={handleToggleTextStyle}
                      onVariantChange={handleVariantChange}
                      onEnterInsertTextBlock={handleInsertTextAfterBlock}
                      onBackspaceMergePrevious={handleMergeWithPreviousTextBlock}
                      onArrowNavigate={(id, direction, caretClientX) =>
                        handleArrowNavigate(id, 'text', direction, caretClientX)
                      }
                      onResetPreferredCaretX={resetPreferredCaretX}
                      onKeyboardDelete={handleKeyboardDelete}
                      onCopyBlock={handleCopyBlock}
                      onCutBlock={handleCutBlock}
                      onDuplicateBlock={handleDuplicateBlock}
                      onPasteInText={handlePasteInText}
                    />
                  )}
                </div>

                {!isFeatureBlock(block) ? (
                  <div data-d-editor-gutter-right={block.id}>
                    <DeleteBlockButton
                      blockId={block.id}
                      label={blockLabel}
                      topOffsetPx={getDragHandleTopOffsetPx(block)}
                      disabled={disabled}
                      onRemove={handleRemove}
                    />
                  </div>
                ) : null}
              </div>
            </div>
          );
        })
      )}
      </div>
    </div>
  );
});

DEditor.displayName = 'DEditor';
