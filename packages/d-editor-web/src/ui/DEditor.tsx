import type { ReactElement } from 'react';
import type { DocumentEnvelopeV1 } from '../core/index.js';

export interface DEditorProps {
  readonly document: DocumentEnvelopeV1;
  readonly className?: string;
}

/**
 * Minimal SSR-safe React shell for the d-editor UI layer.
 * Intentionally contains no rich editor features yet.
 */
export function DEditor({ document, className }: DEditorProps): ReactElement {
  return (
    <div
      data-d-editor=""
      data-document-id={document.id}
      data-schema-version={String(document.schemaVersion)}
      data-block-count={String(document.blocks.length)}
      className={className}
    />
  );
}
