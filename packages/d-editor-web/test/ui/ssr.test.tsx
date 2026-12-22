import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createEmptyDocument } from '../../src/core/index.js';
import { DEditor } from '../../src/ui/index.js';

describe('DEditor SSR safety', () => {
  it('renders cleanly in a pure Node environment with no DOM globals', () => {
    expect(typeof globalThis.window).toBe('undefined');

    const doc = createEmptyDocument('doc_ssr_001');
    const html = renderToString(<DEditor document={doc} className="editor-shell" />);

    expect(html).toContain('data-d-editor=""');
    expect(html).toContain('data-document-id="doc_ssr_001"');
    expect(html).toContain('data-schema-version="1"');
    expect(html).toContain('data-block-count="0"');
    expect(html).toContain('class="editor-shell"');
  });
});
