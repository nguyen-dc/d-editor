# @nguyendc/d-editor

SSR-safe TypeScript / React / Next.js editor library governed by the shared `d-editor` document contract.

- **Interactive Docs & Live Playgrounds (Storybook)**: https://nguyen-dc.github.io/d-editor/

## Installation

```bash
pnpm add @nguyendc/d-editor
# or
npm install @nguyendc/d-editor
```

- Peer dependency: `react >= 18.0.0` (optional if importing only `@nguyendc/d-editor/core`)
- No separate CSS import is required.

## Entrypoints

| Import path | Contents | Environment |
| --- | --- | --- |
| `@nguyendc/d-editor` | Core + UI (`DEditor`, `DEditorViewer`) | React / Next.js |
| `@nguyendc/d-editor/core` | Pure TypeScript document types, mutations, validation & canonical JSON serialization | Any JS/TS runtime (Node.js, Edge, Server Components, Browser) |
| `@nguyendc/d-editor/ui` | React UI components (`DEditor`, `DEditorViewer`) | React / Next.js |

## Usage

### 1. Interactive Editor (`DEditor`)

`DEditor` is a controlled React component (`document` + `onChange`). In **Next.js App Router**, render it inside a `'use client'` file because it uses React hooks:

```tsx
'use client';

import { useState } from 'react';
import {
  DEditor,
  createEmptyDocument,
  serializeDocument,
  type DocumentEnvelopeV1,
} from '@nguyendc/d-editor';

export function PostEditor({ initialDoc }: { initialDoc?: DocumentEnvelopeV1 }) {
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(
    () => initialDoc ?? createEmptyDocument('doc_1'),
  );

  async function handleSave() {
    const json = serializeDocument(doc);
    await fetch('/api/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: json,
    });
  }

  return (
    <div>
      <DEditor
        document={doc}
        onChange={setDoc}
        image={{
          maxSizeBytes: 5 * 1024 * 1024,
          onUpload: async (file, { signal }) => {
            const body = new FormData();
            body.append('file', file);
            const res = await fetch('/api/uploads/images', {
              method: 'POST',
              body,
              signal,
            });
            if (!res.ok) throw new Error('Upload failed');
            const data = (await res.json()) as { url: string };
            return { src: data.url };
          },
        }}
        className="my-editor"
      />
      <button type="button" onClick={handleSave}>
        Save
      </button>
    </div>
  );
}
```

### 2. Read-Only Viewer (`DEditorViewer` — SSR / Server Component Safe)

`DEditorViewer` renders completed documents with zero editing controls, zero React hooks, and zero browser globals, so it works directly inside **Next.js Server Components**:

```tsx
import { deserializeDocument } from '@nguyendc/d-editor/core';
import { DEditorViewer } from '@nguyendc/d-editor/ui';

export default async function PostPage({ rawJson }: { rawJson: string }) {
  const doc = deserializeDocument(rawJson);

  return (
    <article>
      <DEditorViewer
        document={doc}
        className="prose"
        emptyMessage="Nothing here yet."
      />
    </article>
  );
}
```

### 3. Backend / API Validation Only (`@nguyendc/d-editor/core`)

Use the pure core subpath in Node.js backends, Next.js Route Handlers, or Server Actions without pulling in React:

```ts
import {
  DocumentValidationError,
  parseDocument,
  serializeDocument,
} from '@nguyendc/d-editor/core';

export async function POST(req: Request) {
  try {
    const doc = parseDocument(await req.json());
    const canonicalJson = serializeDocument(doc); // byte-for-byte compatible with Flutter
    return Response.json({ ok: true, id: doc.id, payload: canonicalJson });
  } catch (err) {
    if (err instanceof DocumentValidationError) {
      return Response.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
```

## Component Props

### `DEditorProps`
- `document: DocumentEnvelopeV1` — Current document state (required).
- `onChange?: (nextDocument: DocumentEnvelopeV1) => void` — Called whenever blocks are inserted, edited, converted, moved, removed, or restored via undo/redo. Omit to render disabled inputs.
- `image?: DEditorImageConfig` — Optional callback config (`onUpload`, `accept`, `maxSizeBytes`) for choosing and uploading images in `Image` blocks.
- `clipboard?: DEditorClipboardConfig` — Optional config for Markdown/HTML paste, block caps, image URL re-upload (`onImportImageUrl`), and feedback (`onPasteFeedback`).
- `history?: DEditorHistoryConfig` — Optional Undo/Redo config (`enabled`, `maxEntries`, `coalesceMs`, `onStateChange`). Attach a React `ref` (`DEditorHandle`) to trigger `undo()`, `redo()`, `clearHistory()`, or read `getHistoryState()` from host toolbar buttons.
- `padding?: DEditorPadding` — Optional outer padding override (defaults to container-width responsive tiers: `16px 32px` `<640px`, `24px 40px` `640–959px`, `32px 64px` `960–1299px`, `40px 112px` `>=1300px`, with edit-mode 6-dot and delete buttons floating over the horizontal padding gutters so block content aligns 1:1 with `DEditorViewer`). Pass `0` to disable, a fixed number/CSS string, a per-axis/side object (`{ block, inline, top, bottom, left, right }`), or responsive tiers (`{ compact, medium, wide, extraWide, breakpoints }`). Also customizable via `--d-editor-padding-*` CSS custom properties.
- `className?: string` — Optional CSS class applied to the root container.

### `DEditorViewerProps`
- `document: DocumentEnvelopeV1` — Document to render in read-only mode (required).
- `padding?: DEditorPadding` — Optional outer padding override (defaults to the same container-width responsive tiers as `DEditor`).
- `className?: string` — Optional CSS class applied to the root container.
- `emptyMessage?: string` — Optional fallback text shown when `document.blocks` is empty.

## Support

If you find `@nguyendc/d-editor` useful, consider sponsoring development via [GitHub Sponsors](https://github.com/sponsors/nguyen-dc).

## License

Apache-2.0 — see [LICENSE](./LICENSE).
