import type { CSSProperties, ReactElement } from 'react';
import {
  getTextBlockVariant,
  type DocumentEnvelopeV1,
  type EditorBlock,
} from '../core/index.js';
import { TEXT_BLOCK_VARIANT_META } from './textBlockMeta.js';

export interface DEditorViewerProps {
  readonly document: DocumentEnvelopeV1;
  readonly className?: string;
  readonly emptyMessage?: string;
}

function renderReadOnlyBlock(block: EditorBlock): ReactElement {
  const variant = getTextBlockVariant(block);
  const meta = TEXT_BLOCK_VARIANT_META[variant];
  const baseStyle: CSSProperties = {
    ...meta.typographyStyle,
    margin: 0,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    color: 'inherit',
  };

  switch (block.type) {
    case 'title':
      return (
        <h1
          key={block.id}
          data-d-editor-viewer-block=""
          data-block-id={block.id}
          data-block-type="title"
          style={baseStyle}
        >
          {block.text}
        </h1>
      );
    case 'heading': {
      const commonProps = {
        'data-d-editor-viewer-block': '',
        'data-block-id': block.id,
        'data-block-type': 'heading',
        'data-heading-level': String(block.level),
        style: baseStyle,
      };
      switch (block.level) {
        case 1:
          return (
            <h2 key={block.id} {...commonProps}>
              {block.text}
            </h2>
          );
        case 2:
          return (
            <h3 key={block.id} {...commonProps}>
              {block.text}
            </h3>
          );
        case 3:
          return (
            <h4 key={block.id} {...commonProps}>
              {block.text}
            </h4>
          );
      }
    }
    case 'text':
      return (
        <p
          key={block.id}
          data-d-editor-viewer-block=""
          data-block-id={block.id}
          data-block-type="text"
          style={baseStyle}
        >
          {block.text}
        </p>
      );
  }
}

/**
 * Separate SSR-safe read-only viewer component that renders a completed
 * `d-editor` document without any editing controls.
 */
export function DEditorViewer({
  document,
  className,
  emptyMessage,
}: DEditorViewerProps): ReactElement {
  return (
    <article
      data-d-editor-viewer=""
      data-document-id={document.id}
      data-schema-version={String(document.schemaVersion)}
      data-block-count={String(document.blocks.length)}
      className={className}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        color: '#0f172a',
      }}
    >
      {document.blocks.length === 0 ? (
        emptyMessage ? (
          <p
            data-d-editor-viewer-empty=""
            style={{ margin: 0, fontSize: '0.875rem', color: '#64748b' }}
          >
            {emptyMessage}
          </p>
        ) : null
      ) : (
        document.blocks.map(renderReadOnlyBlock)
      )}
    </article>
  );
}
