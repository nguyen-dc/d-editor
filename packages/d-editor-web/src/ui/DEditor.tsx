import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import {
  convertTextBlock,
  createBlockFromVariant,
  generateNextBlockId,
  getTextBlockVariant,
  insertBlock,
  moveBlock,
  removeBlock,
  updateTextBlockContent,
  type DocumentEnvelopeV1,
  type EditorBlock,
  type TextBlockVariant,
} from '../core/index.js';
import {
  TEXT_BLOCK_PICKER_OPTIONS,
  TEXT_BLOCK_VARIANT_META,
} from './textBlockMeta.js';

export interface DEditorProps {
  readonly document: DocumentEnvelopeV1;
  readonly onChange?: (nextDocument: DocumentEnvelopeV1) => void;
  readonly className?: string;
}

const AUTO_SIZING_TEXTAREA_STYLE = {
  fieldSizing: 'content',
} as CSSProperties;

interface InsertSlotProps {
  readonly index: number;
  readonly positionLabel: string;
  readonly isOpen: boolean;
  readonly pickerId: string;
  readonly disabled: boolean;
  readonly onToggle: (index: number) => void;
  readonly onSelect: (index: number, variant: TextBlockVariant) => void;
}

function InsertSlot({
  index,
  positionLabel,
  isOpen,
  pickerId,
  disabled,
  onToggle,
  onSelect,
}: InsertSlotProps): ReactElement {
  return (
    <div
      data-d-editor-insert-slot={String(index)}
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
        <button
          type="button"
          disabled={disabled}
          aria-expanded={isOpen}
          aria-controls={pickerId}
          aria-label={`Insert component ${positionLabel}`}
          onClick={() => onToggle(index)}
          style={{
            padding: '2px 10px',
            borderRadius: '9999px',
            border: '1px solid #cbd5e1',
            backgroundColor: isOpen ? '#0f172a' : '#ffffff',
            color: isOpen ? '#ffffff' : '#475569',
            fontSize: '0.75rem',
            fontWeight: 600,
            cursor: disabled ? 'not-allowed' : 'pointer',
            lineHeight: 1.4,
          }}
        >
          {isOpen ? 'Close picker' : `+ Insert ${positionLabel}`}
        </button>
        <span
          aria-hidden="true"
          style={{
            flex: 1,
            height: '1px',
            backgroundColor: '#e2e8f0',
          }}
        />
      </div>

      {isOpen ? (
        <div
          id={pickerId}
          role="group"
          aria-label={`Choose component to insert ${positionLabel}`}
          data-d-editor-picker={String(index)}
          style={{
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
          {TEXT_BLOCK_PICKER_OPTIONS.map((option) => (
            <button
              key={option.variant}
              type="button"
              data-d-editor-picker-option={option.variant}
              onClick={() => onSelect(index, option.variant)}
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
      ) : null}
    </div>
  );
}

interface FloatingBlockMenuBarProps {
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

function FloatingBlockMenuBar({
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
}: FloatingBlockMenuBarProps): ReactElement {
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const canMoveUp = !disabled && index > 0;
  const canMoveDown = !disabled && index < total - 1;

  const handleToolbarKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (
      typeof HTMLElement !== 'undefined' &&
      'focusGroup' in HTMLElement.prototype
    ) {
      return;
    }
    const bar = toolbarRef.current;
    if (!bar) {
      return;
    }
    const items = Array.from(
      bar.querySelectorAll<HTMLElement>('select, button'),
    );
    const activeIndex = items.indexOf(event.target as HTMLElement);
    if (activeIndex === -1 || items.length === 0) {
      return;
    }

    const rtl =
      typeof getComputedStyle === 'function' &&
      getComputedStyle(bar).direction === 'rtl';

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
  };

  return (
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label={`${label} controls`}
      aria-controls={inputId}
      data-d-editor-floating-menu={blockId}
      onKeyDown={handleToolbarKeyDown}
      {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
      style={{
        position: 'absolute',
        bottom: 'calc(100% + 6px)',
        left: 0,
        zIndex: 20,
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '4px 6px',
        borderRadius: '8px',
        backgroundColor: '#ffffff',
        border: '1px solid #cbd5e1',
        boxShadow: '0 6px 16px rgba(15, 23, 42, 0.12)',
      }}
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

      <span
        role="separator"
        aria-orientation="vertical"
        style={{
          inlineSize: '0',
          blockSize: '18px',
          borderInlineStart: '1px solid #cbd5e1',
        }}
      />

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
    </div>
  );
}

interface EditableBlockItemProps {
  readonly block: EditorBlock;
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

function EditableBlockItem({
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
}: EditableBlockItemProps): ReactElement {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const variant = getTextBlockVariant(block);
  const meta = TEXT_BLOCK_VARIANT_META[variant];
  const inputId = `${idPrefix}-input-${block.id}`;

  const rows = block.type === 'text' ? Math.max(2, block.text.split('\n').length) : 1;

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
        borderRadius: '8px',
        border: isFocused ? '1px solid #94a3b8' : '1px solid transparent',
        backgroundColor: isFocused ? '#f8fafc' : 'transparent',
        padding: '4px 6px',
      }}
    >
      {isFocused ? (
        <FloatingBlockMenuBar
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
          padding: '4px',
          border: 'none',
          backgroundColor: 'transparent',
          color: '#0f172a',
          fontFamily: 'inherit',
          resize: 'none',
          minBlockSize: block.type === 'text' ? '2.5rem' : '1.75rem',
        }}
      />
    </div>
  );
}

/**
 * Interactive SSR-safe React stack editor for `d-editor`.
 * Each component renders content only; controls live in a floating menu bar
 * anchored to the component's top-left when focused.
 */
export function DEditor({ document, onChange, className }: DEditorProps): ReactElement {
  const idPrefix = useId();
  const [openSlotIndex, setOpenSlotIndex] = useState<number | null>(null);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [pendingFocusBlockId, setPendingFocusBlockId] = useState<string | null>(null);
  const disabled = !onChange;

  const activeFocusedId =
    focusedBlockId && document.blocks.some((block) => block.id === focusedBlockId)
      ? focusedBlockId
      : null;

  const handleToggleSlot = (index: number): void => {
    setOpenSlotIndex((current) => (current === index ? null : index));
  };

  const handleInsert = (index: number, variant: TextBlockVariant): void => {
    if (!onChange) {
      return;
    }
    const nextId = generateNextBlockId(document);
    const nextBlock = createBlockFromVariant(nextId, variant, '');
    const nextDoc = insertBlock(document, nextBlock, index);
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
    onChange(updateTextBlockContent(document, blockId, nextText));
  };

  const handleVariantChange = (blockId: string, nextVariant: TextBlockVariant): void => {
    if (!onChange) {
      return;
    }
    onChange(convertTextBlock(document, blockId, nextVariant));
  };

  const handleMove = (fromIndex: number, toIndex: number): void => {
    if (!onChange) {
      return;
    }
    onChange(moveBlock(document, fromIndex, toIndex));
  };

  const handleRemove = (blockId: string): void => {
    if (!onChange) {
      return;
    }
    setFocusedBlockId((current) => (current === blockId ? null : current));
    onChange(removeBlock(document, blockId));
  };

  return (
    <div
      data-d-editor=""
      data-document-id={document.id}
      data-schema-version={String(document.schemaVersion)}
      data-block-count={String(document.blocks.length)}
      className={className}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        paddingTop: '36px',
        overflow: 'visible',
      }}
    >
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
            isOpen={openSlotIndex === 0}
            pickerId={`${idPrefix}-picker-0`}
            disabled={disabled}
            onToggle={handleToggleSlot}
            onSelect={handleInsert}
          />
        </div>
      ) : (
        <>
          <InsertSlot
            index={0}
            positionLabel="at top"
            isOpen={openSlotIndex === 0}
            pickerId={`${idPrefix}-picker-0`}
            disabled={disabled}
            onToggle={handleToggleSlot}
            onSelect={handleInsert}
          />
          {document.blocks.map((block, index) => {
            const nextIndex = index + 1;
            const isBottom = nextIndex === document.blocks.length;
            return (
              <div
                key={block.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <EditableBlockItem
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
                <InsertSlot
                  index={nextIndex}
                  positionLabel={isBottom ? 'at bottom' : 'between'}
                  isOpen={openSlotIndex === nextIndex}
                  pickerId={`${idPrefix}-picker-${nextIndex}`}
                  disabled={disabled}
                  onToggle={handleToggleSlot}
                  onSelect={handleInsert}
                />
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
