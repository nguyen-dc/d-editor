import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import {
  convertTextBlock,
  createBlockFromVariant,
  createImageBlock,
  generateNextBlockId,
  getTextBlockVariant,
  insertBlock,
  isImageBlock,
  moveBlock,
  removeBlock,
  updateImageBlock,
  updateTextBlockContent,
  type DocumentEnvelopeV1,
  type ImageBlock,
  type TextBlockVariant,
  type TextLikeBlock,
  type UpdateImageBlockPatch,
} from '../core/index.js';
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

export interface DEditorProps {
  readonly document: DocumentEnvelopeV1;
  readonly onChange?: (nextDocument: DocumentEnvelopeV1) => void;
  readonly image?: DEditorImageConfig;
  readonly className?: string;
}

type InsertableComponent = TextBlockVariant | 'image';

interface InsertPickerOption {
  readonly kind: InsertableComponent;
  readonly label: string;
}

const INSERT_PICKER_OPTIONS: readonly InsertPickerOption[] = [
  ...TEXT_BLOCK_PICKER_OPTIONS.map((option) => ({
    kind: option.variant as InsertableComponent,
    label: option.label,
  })),
  { kind: 'image', label: 'Image' },
];

const BLOCK_STACK_GAP_PX = 14;
const HALF_BLOCK_STACK_GAP_PX = BLOCK_STACK_GAP_PX / 2;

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

[data-d-editor] [data-d-editor-insert-compact="true"]:focus-within [data-d-editor-insert-rule],
[data-d-editor] [data-d-editor-insert-compact="true"][data-d-editor-insert-open="true"] [data-d-editor-insert-rule] {
  opacity: 1;
}

[data-d-editor] [data-d-editor-insert-compact="true"]:focus-within [data-d-editor-insert-trigger],
[data-d-editor] [data-d-editor-insert-compact="true"][data-d-editor-insert-open="true"] [data-d-editor-insert-trigger] {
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
`;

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
  if (target?.tagName === 'INPUT') {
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
  );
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
  readonly isOpen: boolean;
  readonly pickerId: string;
  readonly disabled: boolean;
  readonly onToggle: (index: number) => void;
  readonly onSelect: (index: number, kind: InsertableComponent) => void;
}

function InsertSlot({
  index,
  positionLabel,
  compact,
  placement = 'bottom',
  isOpen,
  pickerId,
  disabled,
  onToggle,
  onSelect,
}: InsertSlotProps): ReactElement {
  const triggerButton = (
    <button
      type="button"
      disabled={disabled}
      aria-expanded={isOpen}
      aria-controls={pickerId}
      aria-label={`Insert component ${positionLabel}`}
      data-d-editor-insert-trigger={String(index)}
      onClick={() => onToggle(index)}
      style={{
        position: compact ? 'relative' : undefined,
        zIndex: compact ? 1 : undefined,
        padding: '2px 10px',
        borderRadius: '9999px',
        border: '1px solid #cbd5e1',
        backgroundColor: isOpen ? '#0f172a' : '#ffffff',
        color: isOpen ? '#ffffff' : '#475569',
        fontSize: '0.75rem',
        fontWeight: 600,
        cursor: disabled ? 'not-allowed' : 'pointer',
        lineHeight: 1.4,
        whiteSpace: 'nowrap',
        boxShadow: compact ? '0 1px 3px rgba(15, 23, 42, 0.08)' : undefined,
      }}
    >
      {isOpen ? 'Close picker' : `+ Insert ${positionLabel}`}
    </button>
  );

  const pickerPanel = isOpen ? (
    <div
      id={pickerId}
      role="group"
      aria-label={`Choose component to insert ${positionLabel}`}
      data-d-editor-picker={String(index)}
      style={{
        ...(compact
          ? {
              position: 'absolute',
              insetInline: 0,
              top: '14px',
              zIndex: 25,
              boxShadow: '0 8px 24px rgba(15, 23, 42, 0.14)',
            }
          : {}),
        display: 'flex',
        flexWrap: 'wrap',
        gap: '6px',
        padding: '10px',
        borderRadius: '8px',
        backgroundColor: '#f8fafc',
        border: '1px solid #cbd5e1',
        justifyContent: 'center',
      }}
    >
      {INSERT_PICKER_OPTIONS.map((option) => (
        <button
          key={option.kind}
          type="button"
          data-d-editor-picker-option={option.kind}
          onClick={() => onSelect(index, option.kind)}
          style={{
            padding: '6px 12px',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            backgroundColor: '#ffffff',
            color: '#0f172a',
            fontSize: '0.8125rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  ) : null;

  if (compact) {
    return (
      <div
        data-d-editor-insert-slot={String(index)}
        data-d-editor-insert-compact="true"
        data-d-editor-insert-open={isOpen ? 'true' : 'false'}
        style={{
          position: 'absolute',
          insetInline: 0,
          ...(placement === 'top'
            ? { top: `-${HALF_BLOCK_STACK_GAP_PX}px` }
            : { bottom: `-${HALF_BLOCK_STACK_GAP_PX}px` }),
          height: 0,
          zIndex: isOpen ? 25 : 10,
        }}
      >
        <div
          data-d-editor-insert-line=""
          style={{
            position: 'relative',
            height: '1px',
            width: '100%',
            transform: 'translateY(-0.5px)',
          }}
        >
          <div
            data-d-editor-insert-hover-zone=""
            style={{
              position: 'absolute',
              insetInline: 0,
              top: `-${HALF_BLOCK_STACK_GAP_PX}px`,
              bottom: `-${HALF_BLOCK_STACK_GAP_PX}px`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span
              aria-hidden="true"
              data-d-editor-insert-rule=""
              style={{
                position: 'absolute',
                insetInline: 0,
                top: '50%',
                height: '1px',
                transform: 'translateY(-50%)',
                backgroundColor: '#cbd5e1',
                pointerEvents: 'none',
              }}
            />
            {triggerButton}
          </div>
        </div>
        {pickerPanel}
      </div>
    );
  }

  return (
    <div
      data-d-editor-insert-slot={String(index)}
      data-d-editor-insert-compact="false"
      data-d-editor-insert-open={isOpen ? 'true' : 'false'}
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

      {pickerPanel}
    </div>
  );
}

interface BlockOrderActionsProps {
  readonly blockId: string;
  readonly label: string;
  readonly index: number;
  readonly total: number;
  readonly disabled: boolean;
  readonly onMoveUp: (index: number) => void;
  readonly onMoveDown: (index: number) => void;
  readonly onRemove: (blockId: string) => void;
}

function BlockOrderActions({
  blockId,
  label,
  index,
  total,
  disabled,
  onMoveUp,
  onMoveDown,
  onRemove,
}: BlockOrderActionsProps): ReactElement {
  const canMoveUp = !disabled && index > 0;
  const canMoveDown = !disabled && index < total - 1;

  return (
    <div
      role="group"
      aria-label="Block actions"
      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
    >
      <button
        type="button"
        aria-label={`Move ${label} up`}
        title="Move up"
        aria-disabled={!canMoveUp}
        onClick={() => {
          if (canMoveUp) {
            onMoveUp(index);
          }
        }}
        style={{
          minInlineSize: '28px',
          minBlockSize: '28px',
          padding: '2px 6px',
          borderRadius: '6px',
          border: '1px solid #cbd5e1',
          backgroundColor: '#ffffff',
          color: canMoveUp ? '#0f172a' : '#94a3b8',
          fontSize: '0.75rem',
          fontWeight: 600,
          cursor: canMoveUp ? 'pointer' : 'not-allowed',
        }}
      >
        ↑
      </button>
      <button
        type="button"
        aria-label={`Move ${label} down`}
        title="Move down"
        aria-disabled={!canMoveDown}
        onClick={() => {
          if (canMoveDown) {
            onMoveDown(index);
          }
        }}
        style={{
          minInlineSize: '28px',
          minBlockSize: '28px',
          padding: '2px 6px',
          borderRadius: '6px',
          border: '1px solid #cbd5e1',
          backgroundColor: '#ffffff',
          color: canMoveDown ? '#0f172a' : '#94a3b8',
          fontSize: '0.75rem',
          fontWeight: 600,
          cursor: canMoveDown ? 'pointer' : 'not-allowed',
        }}
      >
        ↓
      </button>
      <button
        type="button"
        aria-label={`Remove ${label}`}
        title="Remove"
        aria-disabled={disabled}
        onClick={() => {
          if (!disabled) {
            onRemove(blockId);
          }
        }}
        style={{
          minInlineSize: '28px',
          minBlockSize: '28px',
          padding: '2px 8px',
          borderRadius: '6px',
          border: '1px solid #fecaca',
          backgroundColor: '#fff1f2',
          color: disabled ? '#fda4af' : '#be123c',
          fontSize: '0.75rem',
          fontWeight: 600,
          cursor: disabled ? 'not-allowed' : 'pointer',
        }}
      >
        Remove
      </button>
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

interface FloatingTextMenuBarProps {
  readonly blockId: string;
  readonly inputId: string;
  readonly variant: TextBlockVariant;
  readonly label: string;
  readonly index: number;
  readonly total: number;
  readonly disabled: boolean;
  readonly onVariantChange: (blockId: string, nextVariant: TextBlockVariant) => void;
  readonly onMoveUp: (index: number) => void;
  readonly onMoveDown: (index: number) => void;
  readonly onRemove: (blockId: string) => void;
}

function FloatingTextMenuBar({
  blockId,
  inputId,
  variant,
  label,
  index,
  total,
  disabled,
  onVariantChange,
  onMoveUp,
  onMoveDown,
  onRemove,
}: FloatingTextMenuBarProps): ReactElement {
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  return (
    <div
      ref={toolbarRef}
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

      <BlockOrderActions
        blockId={blockId}
        label={label}
        index={index}
        total={total}
        disabled={disabled}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        onRemove={onRemove}
      />
    </div>
  );
}

interface FloatingImageMenuBarProps {
  readonly blockId: string;
  readonly altInputId: string;
  readonly alt: string;
  readonly hasImage: boolean;
  readonly isUploading: boolean;
  readonly canUpload: boolean;
  readonly hasUploadHandler: boolean;
  readonly index: number;
  readonly total: number;
  readonly disabled: boolean;
  readonly onTriggerUpload: () => void;
  readonly onAltChange: (nextAlt: string) => void;
  readonly onMoveUp: (index: number) => void;
  readonly onMoveDown: (index: number) => void;
  readonly onRemove: (blockId: string) => void;
}

function FloatingImageMenuBar({
  blockId,
  altInputId,
  alt,
  hasImage,
  isUploading,
  canUpload,
  hasUploadHandler,
  index,
  total,
  disabled,
  onTriggerUpload,
  onAltChange,
  onMoveUp,
  onMoveDown,
  onRemove,
}: FloatingImageMenuBarProps): ReactElement {
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const uploadButtonLabel = isUploading
    ? 'Uploading…'
    : hasImage
      ? 'Replace image'
      : 'Upload image';

  return (
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label="Image controls"
      data-d-editor-floating-menu={blockId}
      onKeyDown={(event) => handleToolbarKeyNavigation(event, toolbarRef.current)}
      {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
      style={FLOATING_BAR_STYLE}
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
          id={altInputId}
          type="text"
          value={alt}
          disabled={disabled}
          placeholder="Describe image…"
          data-d-editor-image-alt={blockId}
          onChange={(event) => onAltChange(event.target.value)}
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

      <BlockOrderActions
        blockId={blockId}
        label="Image"
        index={index}
        total={total}
        disabled={disabled}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        onRemove={onRemove}
      />
    </div>
  );
}

interface EditableTextBlockItemProps {
  readonly block: TextLikeBlock;
  readonly index: number;
  readonly total: number;
  readonly idPrefix: string;
  readonly isFocused: boolean;
  readonly shouldAutoFocus: boolean;
  readonly disabled: boolean;
  readonly onFocusBlock: (blockId: string) => void;
  readonly onBlurBlock: (blockId: string) => void;
  readonly onAutoFocusHandled: () => void;
  readonly onTextChange: (blockId: string, nextText: string) => void;
  readonly onVariantChange: (blockId: string, nextVariant: TextBlockVariant) => void;
  readonly onMoveUp: (index: number) => void;
  readonly onMoveDown: (index: number) => void;
  readonly onRemove: (blockId: string) => void;
}

function EditableTextBlockItem({
  block,
  index,
  total,
  idPrefix,
  isFocused,
  shouldAutoFocus,
  disabled,
  onFocusBlock,
  onBlurBlock,
  onAutoFocusHandled,
  onTextChange,
  onVariantChange,
  onMoveUp,
  onMoveDown,
  onRemove,
}: EditableTextBlockItemProps): ReactElement {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const variant = getTextBlockVariant(block);
  const meta = TEXT_BLOCK_VARIANT_META[variant];
  const inputId = `${idPrefix}-input-${block.id}`;

  const rows = Math.max(1, block.text.split('\n').length);

  useEffect(() => {
    if (shouldAutoFocus && inputRef.current) {
      inputRef.current.focus();
      onAutoFocusHandled();
    }
  }, [shouldAutoFocus, onAutoFocusHandled]);

  const handleBlur = (event: FocusEvent<HTMLDivElement>): void => {
    const nextTarget = event.relatedTarget as Node | null;
    if (!event.currentTarget.contains(nextTarget)) {
      onBlurBlock(block.id);
    }
  };

  return (
    <div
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
        ...(isFocused ? FOCUSED_BLOCK_STYLE : {}),
      }}
    >
      {isFocused ? (
        <FloatingTextMenuBar
          blockId={block.id}
          inputId={inputId}
          variant={variant}
          label={meta.label}
          index={index}
          total={total}
          disabled={disabled}
          onVariantChange={onVariantChange}
          onMoveUp={onMoveUp}
          onMoveDown={onMoveDown}
          onRemove={onRemove}
        />
      ) : null}

      <textarea
        ref={inputRef}
        id={inputId}
        aria-label={`${meta.label} content`}
        value={block.text}
        rows={rows}
        disabled={disabled}
        placeholder={meta.placeholder}
        data-d-editor-text-input={block.id}
        onChange={(event) => onTextChange(block.id, event.target.value)}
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
          backgroundColor: 'transparent',
          color: 'inherit',
          fontFamily: 'inherit',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          overflow: 'hidden',
          resize: 'none',
        }}
      />
    </div>
  );
}

type ImageUploadState =
  | { readonly status: 'idle' }
  | {
      readonly status: 'uploading';
      readonly previewUrl: string | null;
      readonly progress: number | null;
      readonly file: File;
    }
  | {
      readonly status: 'error';
      readonly message: string;
      readonly file: File | null;
    };

interface EditableImageBlockItemProps {
  readonly block: ImageBlock;
  readonly index: number;
  readonly total: number;
  readonly idPrefix: string;
  readonly isFocused: boolean;
  readonly shouldAutoFocus: boolean;
  readonly disabled: boolean;
  readonly imageConfig: DEditorImageConfig | undefined;
  readonly onFocusBlock: (blockId: string) => void;
  readonly onBlurBlock: (blockId: string) => void;
  readonly onAutoFocusHandled: () => void;
  readonly onImageChange: (blockId: string, patch: UpdateImageBlockPatch) => void;
  readonly onMoveUp: (index: number) => void;
  readonly onMoveDown: (index: number) => void;
  readonly onRemove: (blockId: string) => void;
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

function EditableImageBlockItem({
  block,
  index,
  total,
  idPrefix,
  isFocused,
  shouldAutoFocus,
  disabled,
  imageConfig,
  onFocusBlock,
  onBlurBlock,
  onAutoFocusHandled,
  onImageChange,
  onMoveUp,
  onMoveDown,
  onRemove,
}: EditableImageBlockItemProps): ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activePreviewUrlRef = useRef<string | null>(null);
  const decodedFallbackAbortRef = useRef<AbortController | null>(null);
  const decodedFallbackUrlRef = useRef<string | null>(null);
  const isMountedRef = useRef<boolean>(true);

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

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      revokePreviewUrl(activePreviewUrlRef.current);
      activePreviewUrlRef.current = null;
      decodedFallbackAbortRef.current?.abort();
      decodedFallbackAbortRef.current = null;
      revokePreviewUrl(decodedFallbackUrlRef.current);
      decodedFallbackUrlRef.current = null;
    };
  }, []);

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
    if (shouldAutoFocus && containerRef.current) {
      containerRef.current.focus();
      onAutoFocusHandled();
    }
  }, [shouldAutoFocus, onAutoFocusHandled]);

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
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    revokePreviewUrl(activePreviewUrlRef.current);
    activePreviewUrlRef.current = null;
    setUploadState({ status: 'idle' });
  };

  const startUpload = async (file: File): Promise<void> => {
    const uploadHandler = imageConfig?.onUpload;
    if (!uploadHandler || disabled) {
      return;
    }

    abortControllerRef.current?.abort();
    revokePreviewUrl(activePreviewUrlRef.current);
    activePreviewUrlRef.current = null;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let previewUrl: string | null = null;

    setFailedSrc(null);
    setUploadState({
      status: 'uploading',
      previewUrl: null,
      progress: null,
      file,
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
          file: null,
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
        file: preparedFile,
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
      onImageChange(block.id, patch);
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
      setUploadState({ status: 'error', message, file });
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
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

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      role="group"
      aria-label={block.alt.length > 0 ? `Image block: ${block.alt}` : 'Image block'}
      data-d-editor-block=""
      data-block-id={block.id}
      data-block-type="image"
      data-block-focused={isFocused ? 'true' : 'false'}
      onFocus={() => onFocusBlock(block.id)}
      onBlur={handleBlur}
      style={{
        position: 'relative',
        ...(isFocused ? FOCUSED_BLOCK_STYLE : {}),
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

      {isFocused ? (
        <FloatingImageMenuBar
          blockId={block.id}
          altInputId={altInputId}
          alt={block.alt}
          hasImage={displaySrc !== null}
          isUploading={isUploading}
          canUpload={canUpload}
          hasUploadHandler={hasUploadHandler}
          index={index}
          total={total}
          disabled={disabled}
          onTriggerUpload={triggerFilePicker}
          onAltChange={(nextAlt) => onImageChange(block.id, { alt: nextAlt })}
          onMoveUp={onMoveUp}
          onMoveDown={onMoveDown}
          onRemove={(id) => {
            cancelUpload();
            onRemove(id);
          }}
        />
      ) : null}

      <figure style={{ margin: 0 }}>
        {displaySrc !== null && !imageLoadFailed ? (
          <div
            style={{
              position: 'relative',
              borderRadius: '8px',
              overflow: 'hidden',
            }}
          >
            <img
              src={effectiveDisplaySrc ?? displaySrc}
              alt={block.alt}
              data-d-editor-image-preview={block.id}
              onError={handleImageElementError}
              style={{
                display: 'block',
                maxWidth: '100%',
                height: 'auto',
                borderRadius: '8px',
                opacity: isUploading ? 0.6 : 1,
              }}
            />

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
                        ? 'Choose an image to upload.'
                        : 'Image upload is not configured.'}
                </span>
                {hasUploadHandler && !disabled ? (
                  <button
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
                    Choose image
                  </button>
                ) : null}
              </>
            )}
          </div>
        )}

        {isFocused ? (
          <figcaption style={{ marginTop: '6px' }}>
            <textarea
              aria-label="Image caption"
              value={captionText}
              rows={Math.max(1, captionText.split('\n').length)}
              disabled={disabled}
              placeholder="Add a caption…"
              data-d-editor-image-caption={block.id}
              onChange={(event) =>
                onImageChange(block.id, { caption: event.target.value })
              }
              style={{
                ...AUTO_SIZING_TEXTAREA_STYLE,
                display: 'block',
                width: '100%',
                height: 'auto',
                boxSizing: 'border-box',
                margin: 0,
                padding: 0,
                border: 'none',
                backgroundColor: 'transparent',
                color: '#64748b',
                fontFamily: 'inherit',
                fontSize: '0.875rem',
                lineHeight: 1.45,
                textAlign: 'center',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                overflow: 'hidden',
                resize: 'none',
              }}
            />
          </figcaption>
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
            {captionText}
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
          {uploadState.file && !disabled && hasUploadHandler ? (
            <button
              type="button"
              onClick={() => {
                if (uploadState.file) {
                  void startUpload(uploadState.file);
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

/**
 * Interactive SSR-safe React stack editor for `d-editor`.
 * Each component renders content only; controls live in a floating menu bar
 * anchored to the component's top-left when focused.
 */
export function DEditor({
  document,
  onChange,
  image,
  className,
}: DEditorProps): ReactElement {
  const idPrefix = useId();
  const documentRef = useRef<DocumentEnvelopeV1>(document);
  documentRef.current = document;

  const [openSlotIndex, setOpenSlotIndex] = useState<number | null>(null);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [pendingFocusBlockId, setPendingFocusBlockId] = useState<string | null>(null);
  const [isMobileScrolling, setIsMobileScrolling] = useState<boolean>(false);
  const disabled = !onChange;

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

  const handleToggleSlot = (index: number): void => {
    setOpenSlotIndex((current) => (current === index ? null : index));
  };

  const handleInsert = (index: number, kind: InsertableComponent): void => {
    if (!onChange) {
      return;
    }
    const currentDoc = documentRef.current;
    const nextId = generateNextBlockId(currentDoc);
    const nextBlock =
      kind === 'image'
        ? createImageBlock(nextId)
        : createBlockFromVariant(nextId, kind, '');
    const nextDoc = insertBlock(currentDoc, nextBlock, index);
    setOpenSlotIndex(null);
    setFocusedBlockId(nextId);
    setPendingFocusBlockId(nextId);
    onChange(nextDoc);
  };

  const handleFocusBlock = (blockId: string): void => {
    setFocusedBlockId(blockId);
    setOpenSlotIndex(null);
  };

  const handleBlurBlock = (blockId: string): void => {
    setFocusedBlockId((current) => (current === blockId ? null : current));
  };

  const handleTextChange = (blockId: string, nextText: string): void => {
    if (!onChange) {
      return;
    }
    onChange(updateTextBlockContent(documentRef.current, blockId, nextText));
  };

  const handleVariantChange = (blockId: string, nextVariant: TextBlockVariant): void => {
    if (!onChange) {
      return;
    }
    onChange(convertTextBlock(documentRef.current, blockId, nextVariant));
  };

  const handleImageChange = (blockId: string, patch: UpdateImageBlockPatch): void => {
    if (!onChange) {
      return;
    }
    const currentDoc = documentRef.current;
    if (!currentDoc.blocks.some((block) => block.id === blockId && isImageBlock(block))) {
      return;
    }
    onChange(updateImageBlock(currentDoc, blockId, patch));
  };

  const handleMove = (fromIndex: number, toIndex: number): void => {
    if (!onChange) {
      return;
    }
    onChange(moveBlock(documentRef.current, fromIndex, toIndex));
  };

  const handleRemove = (blockId: string): void => {
    if (!onChange) {
      return;
    }
    setFocusedBlockId((current) => (current === blockId ? null : current));
    onChange(removeBlock(documentRef.current, blockId));
  };

  return (
    <div
      data-d-editor=""
      data-document-id={document.id}
      data-schema-version={String(document.schemaVersion)}
      data-block-count={String(document.blocks.length)}
      data-d-editor-scrolling={isMobileScrolling ? 'true' : 'false'}
      className={className}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: `${BLOCK_STACK_GAP_PX}px`,
        color: '#0f172a',
        overflow: 'visible',
      }}
    >
      <style>{INSERT_SLOT_STYLES}</style>
      {document.blocks.length === 0 ? (
        <div
          data-d-editor-empty=""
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
            Start your document by inserting a component.
          </p>
          <InsertSlot
            index={0}
            positionLabel="first component"
            compact={false}
            isOpen={openSlotIndex === 0}
            pickerId={`${idPrefix}-picker-0`}
            disabled={disabled}
            onToggle={handleToggleSlot}
            onSelect={handleInsert}
          />
        </div>
      ) : (
        document.blocks.map((block, index) => {
          const nextIndex = index + 1;
          const isBottom = nextIndex === document.blocks.length;
          return (
            <div
              key={block.id}
              data-d-editor-block-wrapper={block.id}
              style={{ position: 'relative' }}
            >
              {index === 0 ? (
                <InsertSlot
                  index={0}
                  positionLabel="at top"
                  compact
                  placement="top"
                  isOpen={openSlotIndex === 0}
                  pickerId={`${idPrefix}-picker-0`}
                  disabled={disabled}
                  onToggle={handleToggleSlot}
                  onSelect={handleInsert}
                />
              ) : null}

              {isImageBlock(block) ? (
                <EditableImageBlockItem
                  block={block}
                  index={index}
                  total={document.blocks.length}
                  idPrefix={idPrefix}
                  isFocused={activeFocusedId === block.id}
                  shouldAutoFocus={pendingFocusBlockId === block.id}
                  disabled={disabled}
                  imageConfig={image}
                  onFocusBlock={handleFocusBlock}
                  onBlurBlock={handleBlurBlock}
                  onAutoFocusHandled={() => setPendingFocusBlockId(null)}
                  onImageChange={handleImageChange}
                  onMoveUp={(idx) => handleMove(idx, idx - 1)}
                  onMoveDown={(idx) => handleMove(idx, idx + 1)}
                  onRemove={handleRemove}
                />
              ) : (
                <EditableTextBlockItem
                  block={block}
                  index={index}
                  total={document.blocks.length}
                  idPrefix={idPrefix}
                  isFocused={activeFocusedId === block.id}
                  shouldAutoFocus={pendingFocusBlockId === block.id}
                  disabled={disabled}
                  onFocusBlock={handleFocusBlock}
                  onBlurBlock={handleBlurBlock}
                  onAutoFocusHandled={() => setPendingFocusBlockId(null)}
                  onTextChange={handleTextChange}
                  onVariantChange={handleVariantChange}
                  onMoveUp={(idx) => handleMove(idx, idx - 1)}
                  onMoveDown={(idx) => handleMove(idx, idx + 1)}
                  onRemove={handleRemove}
                />
              )}

              <InsertSlot
                index={nextIndex}
                positionLabel={isBottom ? 'at bottom' : 'between'}
                compact
                placement="bottom"
                isOpen={openSlotIndex === nextIndex}
                pickerId={`${idPrefix}-picker-${nextIndex}`}
                disabled={disabled}
                onToggle={handleToggleSlot}
                onSelect={handleInsert}
              />
            </div>
          );
        })
      )}
    </div>
  );
}
