# d-editor Components Catalog & Roadmap

This document tracks every block component currently built in `d-editor` and the components planned next.

All components follow the stack-based editor model and UX standards defined in [AGENT_SOURCE.md](../AGENT_SOURCE.md):
- Inserted at the **top** (index `0`) via the inline top insert slot or immediately **below** any block via the left-gutter `+` icon button directly under its floating 6-dot button (directly adding and focusing an empty **Plain text** component; type `/` in any empty text or heading component to convert via the slash-command combobox). Editors can also pass `autoCreateFirstBlock` (`DEditor` / `DEditorView`, default `false`) to automatically seed an initial empty **Plain text** block when initialized with an empty document.
- Render **content only** when unfocused in edit mode, with block controls in a **top-left main floating menu bar** toggled via the left **6-dot button** (which also handles drag-to-reorder) and a `+` icon button directly underneath it to insert a new **Plain text** block below.
- Implemented in lockstep across `spec/schema/document.v1.schema.json`, Web (`d-editor-web`), and Flutter (`d-editor-flutter`) in both **Edit Mode** (`DEditor` / `DEditorView`) and **Read-Only Mode** (`DEditorViewer`).
- Built **simple first** and upgraded incrementally via backwards-compatible schema additions.

---

## Built Components (`v1`)

### Text Family (Interchangeable)

All blocks in the Text Family share `id` and `text` and can be freely converted between one another in place via `convertTextBlock` (preserving `id`, stack position, and `text`).

| Component | Wire `type` | Canonical JSON Shape | Edit Mode (`DEditor` / `DEditorView`) | Read-Only Mode (`DEditorViewer`) | Status |
| --- | --- | --- | --- | --- | --- |
| **Heading (1, 2, 3)** | `"heading"` | `{ "id", "type": "heading", "level": 1 \| 2 \| 3, "text" }` | Content-only heading input styled by level (`H1`/`H2`/`H3`); typing `/` when empty opens the inline slash-command component combobox (`Heading 1–3`, `Plain text`, `Image`) with live filtering, keyboard navigation (`↑`/`↓`/`Enter`/`Tab`/`Escape`), in-place replacement, and atomic Undo/Redo; left 6-dot button (revealed on hover/focus/menu-open) drags to reorder and clicks/taps to show/hide the top-left main floating menu (`H1`, `H2`, `H3`, `Plain text`, plus compact `⋯` menu: `Copy`, `Cut`, `Duplicate`), plus hover-revealed right delete icon | Semantic `<h1>` / `<h2>` / `<h3>` (Web) / header `Text` (Flutter) scaled by level, zero controls | Built (`v1`) |
| **Plain text** | `"text"` | `{ "id", "type": "text", "text", "marks"?: [{ "start", "end", "styles": ("bold" \| "italic" \| "underline" \| "strikethrough")[] }] }` | Content-only multi-line rich text editor (SSR-safe controlled `contentEditable` on Web, `DRichTextEditingController`-backed `TextField` on Flutter) with empty placeholder hint (`Press / or plain text`). Typing `/` when empty opens the inline slash-command component combobox (`Heading 1–3`, `Plain text`, `Image`) with live filtering, keyboard navigation (`↑`/`↓`/`Enter`/`Tab`/`Escape`), in-place replacement (focusing the `Choose image` button without auto-opening the picker when `Image` is selected), and atomic Undo/Redo; left 6-dot button (revealed on hover/focus/menu-open) drags to reorder and clicks/taps to show/hide the top-left main floating menu (type switcher and compact `⋯` menu: `Copy`, `Cut`, `Duplicate`), plus hover-revealed right delete icon; dedicated **floating selection formatting menu** (`B` / `I` / `U` / `S`) anchored directly above highlighted text (plus `Cmd/Ctrl+B`, `Cmd/Ctrl+I`, `Cmd/Ctrl+U`, `Cmd/Ctrl+Shift+X` shortcuts at both selections and collapsed carets). Converting to `heading` strips inline marks while preserving `id` and `text`. | Semantic `<p>` with nested `<strong>`, `<em>`, `<u>`, `<s>` preserving `\n` (`white-space: pre-wrap`) on Web / `Text.rich` (`TextSpan` with `TextDecoration.combine`) on Flutter, zero controls | Built (`v1`) |

**Shared valid fixtures**:
- `spec/fixtures/valid/empty-document.v1.json`
- `spec/fixtures/valid/text-blocks.v1.json`
- `spec/fixtures/valid/formatted-text-blocks.v1.json`

**Planned future upgrades for the Text Family** (backwards-compatible optional fields):
- Text alignment (`left`, `center`, `right`).
- Additional inline marks (inline code, links).
- Keyboard shortcuts (e.g., Markdown-style prefix conversion or Enter/Backspace block splitting & merging).

---

### Media Family

| Component | Wire `type` | Canonical JSON Shape | Edit Mode (`DEditor` / `DEditorView`) | Read-Only Mode (`DEditorViewer`) | Status |
| --- | --- | --- | --- | --- | --- |
| **Image** | `"image"` | `{ "id", "type": "image", "src", "alt", "width"?: "default" \| "full", "caption"?, "captionMarks"? }` | Upload-only via host-provided callbacks (`image.onUpload` on Web; `imageConfig.onPickImage` + `onUploadImage` on Flutter). Renders content-only image (`8px` border radius by default, or full-bleed 100% editor width with `0px` border radius when `"width": "full"`, plus formatted padded caption when set) when unfocused, or a clean empty upload placeholder when `src` is empty, with floating left 6-dot and right delete controls over the horizontal padding gutters. Populated images expose a hover/focus-revealed top-right expand/collapse button to toggle `"width": "full"` (atomically undoable, offset clear of Delete when full-width). Focusing reveals an inline borderless rich caption field beneath the image supporting `Cmd/Ctrl+B`, `Cmd/Ctrl+I`, `Cmd/Ctrl+U`, and `Cmd/Ctrl+Shift+X` formatting shortcuts (shortcut-only, no floating selection menu); pressing `Enter` while focused on the Image block inserts and focuses a new empty **Plain text** block immediately below it (atomically undoable); clicking/tapping the 6-dot button shows/hides the top-left main floating menu bar with Upload/Replace, Alt text input, and compact `⋯` menu (`Copy`, `Cut`, `Duplicate`); shows local preview, progress, cancel, and error/retry strictly in transient UI state. | Semantic `<figure><img alt="..." /><figcaption>…</figcaption></figure>` with nested `<strong>`/`<em>`/`<u>`/`<s>` (Web) / `Semantics(image: true)` + safe image widget + optional formatted `Text.rich` caption (Flutter) with full-bleed 100% width & zero border radius when `"width": "full"`, URL scheme validation, graceful empty fallback, and zero editing controls | Built (`v1`) |
| **Feature** | `"feature"` | `{ "id", "type": "feature", "src", "alt", "width"?: "default" \| "full", "caption"?, "captionMarks"? }` (singleton; max 1 per document; defaults to `"width": "full"`, omitted when `"full"`) | Off by default (`enableFeature = false` on `DEditor` / `DEditorView`; strictly Edit Mode only — does not affect `DEditorViewer`). When enabled and absent from the document, automatically inserts an empty Feature block at index `0` as baseline without adding an Undo entry (composes with `autoCreateFirstBlock`). Full-bleed by default (covering the editor's top padding edge-to-edge when populated and full-width at index `0`, automatically matching rounded top corners via inherited `border-radius` / `--d-editor-border-radius` on Web or `borderRadius` on Flutter, with its floating menu anchored inside the top edge and the top insert slot inset cleanly) with the same expand/collapse toggle (`"full"` ↔ `"default"`), upload/replace, alt text, and formatted rich caption as **Image**. Left 6-dot button is styled in the secondary color (`--d-editor-secondary-color` / `colorScheme.secondary`) and supports drag-to-reorder and toggling the top-left floating menu (`Copy` only — exports as a regular `image` block). Right Delete button, keyboard `Backspace`/`Delete`, `Cut`, and `Duplicate` are disabled/omitted so the Feature block can be changed and rearranged but never deleted. Not listed in the `/` slash menu; turning `enableFeature` off preserves any existing Feature block in the document. | Semantic `<figure><img alt="..." /><figcaption>…</figcaption></figure>` (Web) / `Semantics(image: true)` + safe image widget (Flutter) using effective width (`"full"` by default, flush to the top edge covering viewer top padding when populated and full-width at index `0`; `"default"` when narrowed), formatted caption, zero editing controls; skips rendering when empty (`src`, `alt`, and `caption` all empty). Unaffected by `enableFeature`. | Built (`v1`) |

**Shared valid fixtures**:
- `spec/fixtures/valid/image-blocks.v1.json`
- `spec/fixtures/valid/feature-block.v1.json`

**Planned future upgrades for Image** (backwards-compatible optional fields):
- Width/alignment presets, aspect ratio, and rounded-corner styling.

---

### Clipboard & Paste Behavior (Edit Mode)

Both `DEditor` (Web) and `DEditorView` (Flutter) support lossless internal and external copy/paste through the pure-core clipboard codec (`parsePlainTextToBlocks`, `parseHtmlToBlocks`, `pasteBlocksAtSelection`):
- **Internal Copy / Cut / Duplicate**: Compact `⋯` overflow menu inside each block's 6-dot-toggled top-left main floating menu bar plus keyboard shortcuts (`Cmd/Ctrl+C`, `Cmd/Ctrl+X`, `Cmd/Ctrl+D`). Writes canonical `ClipboardFragmentV1` JSON, semantic HTML (`data-d-editor-fragment`), and clean plain text.
- **Plain-Text & Markdown Paste**: Automatically detects Markdown ATX headings (`#`–`######`, clamped to H1–H3) and paragraphs by default; `Cmd/Ctrl+Shift+V` forces plain-text-only paste.
- **Rich HTML Paste**: Zero-DOM parser maps `<h1>`–`<h6>`, `<p>`, `<ul>`/`<ol>`, `<table>`, `<pre>`, `<blockquote>`, `<figure>/<figcaption>`, inline formatting tags (`<b>`/`<strong>`, `<i>`/`<em>`, `<u>`, `<s>`/`<del>`/`<strike>`), Google Docs wrappers (including `font-weight: normal` overrides and inline CSS `font-weight`/`font-style`/`text-decoration`), Microsoft Word `CF_HTML`, and `DEditorViewer` selections into canonical v1 blocks while stripping `<script>`, `<style>`, hidden nodes, XSS schemes, and 1×1 tracking pixels. Inline marks are preserved on `Plain text` (`type: "text"`) blocks and stripped on headings.
- **Strictly Upload-Only Pasted Images**:
  - Direct pasted screenshots / binary images (and Android/iOS keyboard `ContentInsertionConfiguration` images on Flutter) route through the host's existing upload callback (`image.onUpload` / `imageConfig.onUploadImage`) with concurrency limiting (`maxConcurrentImageUploads`, default `3`), local preview, progress, cancel, and retry UI.
  - `data:image/...` URIs inside pasted HTML are decoded and uploaded through `onUpload` / `onUploadImage` (or skipped if upload is not configured).
  - Remote `http(s)://` URLs inside pasted HTML are never hotlinked; they are re-uploaded only if the host supplies optional `clipboard.onImportImageUrl` / `clipboardConfig.onImportImageUrl`, and are otherwise stripped with status feedback.

---

### Undo/Redo History (Edit Mode)

Both `DEditor` (Web) and `DEditorView` (Flutter) include deterministic document-level Undo/Redo powered by the pure-core history engine (`createDocumentHistory`, `recordHistoryChange`, `replaceHistoryPresent`, `commitHistoryBarrier`, `undoHistory`, `redoHistory`, `clearDocumentHistory`):
- **Content-Only Canvas + Host Controls**: Undo/Redo adds zero persistent UI inside the editor canvas. Keyboard shortcuts (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`, `Ctrl+Y`, plus browser `beforeinput` `historyUndo`/`historyRedo` on Web) work out of the box across text inputs, image `alt`/`caption` fields (including inside floating overlays), focused blocks, and the empty canvas. Hosts can mount their own Undo/Redo buttons via `ref` (`DEditorHandle`) + `history.onStateChange` on Web or `DEditorHistoryController` (`ChangeNotifier`) + `historyConfig` on Flutter.
- **Coalescing & Atomicity**: Consecutive typing in the same block or image `alt`/`caption` field coalesces within a configurable window (`coalesceMs`, default `750ms`) and seals on block blur, block/field switches, structural edits (insert, remove, convert, reorder, duplicate, cut, paste, upload), and after Undo/Redo. Single pasted image placeholders amend in place when their upload completes so a single Undo removes the pasted image cleanly.
- **Selection & Caret Restoration**: Stepping backward or forward restores the focused block, active field (`text`, `alt`, `caption`, or `block`), and caret offset.
- **External Document Sync**: History resets automatically whenever `document.id` changes or when the host passes an external `document` that does not structurally match the editor's current present snapshot (e.g., resetting a document or loading another revision).
- **Read-Only Guarantee**: `DEditorViewer` has zero history state and zero editing controls.

---

## Planned Components (Roadmap)

Components are scheduled to be built **one at a time**, starting minimal and upgrading later.

### 1. Image Carousel (`image_carousel`) — Next
- **Simple v1 scope**:
  - Wire shape (draft): `{ "id", "type": "image_carousel", "items": [{ "id", "src", "alt" }] }`.
  - **Edit Mode**: Displays the carousel preview content with a left 6-dot button (drag to reorder, click/tap to show/hide the top-left main floating menu bar to add/remove/reorder slides and edit slide `src`/`alt`) and a hover-revealed right delete icon.
  - **Read-Only Mode (`DEditorViewer`)**: Interactive read-only slide navigation (next/previous/indicators/swipe) without any editing controls.
- **Later upgrades**:
  - Per-slide captions, aspect ratio presets, layout variants (strip / grid / slider), and upload integration.

### 2. Future Exploratory Components (Post-Media)
Candidate components to evaluate once Text, Image, and Image Carousel are solid:
- **List** (bulleted / numbered / checklist)
- **Quote / Callout**
- **Divider / Spacer**
- **Code Block**
- **Video / Embed**

---

## Adding or Upgrading a Component

Before starting a new component or upgrading an existing one, follow the full contract-first sequence in [AGENT_SOURCE.md](../AGENT_SOURCE.md):
1. Update `spec/schema/document.v1.schema.json` and add valid + invalid fixtures in `spec/fixtures/`.
2. Implement pure models, validation, and operations in both `packages/d-editor-web/src/core/` and `packages/d-editor-flutter/lib/src/core/`.
3. Implement Edit Mode (`DEditor` / `DEditorView`) with content-only default appearance and a 6-dot-toggled top-left main floating menu bar.
4. Implement and verify the separate Read-Only Mode (`DEditorViewer`) on both Web and Flutter.
5. Add fixture-backed Storybook and Widgetbook coverage, update this file, and pass the full Rule 4 verification suite.
