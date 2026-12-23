# d-editor Components Catalog & Roadmap

This document tracks every block component currently built in `d-editor` and the components planned next.

All components follow the stack-based editor model and UX standards defined in [AGENT_SOURCE.md](../AGENT_SOURCE.md):
- Inserted at the **top**, **bottom**, or **between** existing stack items via the component picker.
- Render **content only** when unfocused in edit mode, with all controls in a **top-left floating menu bar** shown only while focused.
- Implemented in lockstep across `spec/schema/document.v1.schema.json`, Web (`d-editor-web`), and Flutter (`d-editor-flutter`) in both **Edit Mode** (`DEditor` / `DEditorView`) and **Read-Only Mode** (`DEditorViewer`).
- Built **simple first** and upgraded incrementally via backwards-compatible schema additions.

---

## Built Components (`v1`)

### Text Family (Interchangeable)

All blocks in the Text Family share `id` and `text` and can be freely converted between one another in place via `convertTextBlock` (preserving `id`, stack position, and `text`).

| Component | Wire `type` | Canonical JSON Shape | Edit Mode (`DEditor` / `DEditorView`) | Read-Only Mode (`DEditorViewer`) | Status |
| --- | --- | --- | --- | --- | --- |
| **Title** | `"title"` | `{ "id", "type": "title", "text" }` | Content-only bold title input; floating top-left menu bar with type switcher, Up/Down, Remove | Semantic `<h1>` (Web) / header `Text` (Flutter), title typography, zero controls | Built (`v1`) |
| **Heading (1, 2, 3)** | `"heading"` | `{ "id", "type": "heading", "level": 1 \| 2 \| 3, "text" }` | Content-only heading input styled by level (`H1`/`H2`/`H3`); floating top-left menu bar switches between `Title`, `H1`, `H2`, `H3`, `Plain text`, plus Up/Down, Remove | Semantic `<h2>` / `<h3>` / `<h4>` (Web) / header `Text` (Flutter) scaled by level, zero controls | Built (`v1`) |
| **Plain text** | `"text"` | `{ "id", "type": "text", "text" }` | Content-only multi-line plain text input (auto-sizing on Web, multi-line `TextField` on Flutter); floating top-left menu bar with type switcher, Up/Down, Remove | Semantic `<p>` preserving `\n` (`white-space: pre-wrap`) / `Text` (Flutter), zero controls | Built (`v1`) |

**Shared valid fixtures**:
- `spec/fixtures/valid/empty-document.v1.json`
- `spec/fixtures/valid/text-blocks.v1.json`

**Planned future upgrades for the Text Family** (backwards-compatible optional fields):
- Text alignment (`left`, `center`, `right`).
- Inline rich-text marks (bold, italic, underline, inline code, links).
- Keyboard shortcuts (e.g., Markdown-style prefix conversion or Enter/Backspace block splitting & merging).

---

## Planned Components (Roadmap)

Components are scheduled to be built **one at a time**, starting minimal and upgrading later.

### 1. Image (`image`) — Next
- **Simple v1 scope**:
  - Wire shape (draft): `{ "id", "type": "image", "src": "<url>", "alt": "" }` (strict `additionalProperties: false`, validated in both cores).
  - **Edit Mode**: Displays only the rendered image (or clean empty-image drop/placeholder state when `src` is empty). Focusing the component opens the top-left floating menu bar with image source (`src`) / alt text controls, Move Up/Down, and Remove.
  - **Read-Only Mode (`DEditorViewer`)**: Renders the image cleanly with `alt` accessibility text and zero editing chrome.
- **Later upgrades**:
  - Optional caption, width/alignment presets, aspect ratio, rounded corners, and host-provided upload adapter callback.

### 2. Image Carousel (`image_carousel`)
- **Simple v1 scope**:
  - Wire shape (draft): `{ "id", "type": "image_carousel", "items": [{ "id", "src", "alt" }] }`.
  - **Edit Mode**: Displays the carousel preview content; focusing opens the top-left floating menu bar to add/remove/reorder slides and edit slide `src`/`alt`, plus Move Up/Down and Remove block actions.
  - **Read-Only Mode (`DEditorViewer`)**: Interactive read-only slide navigation (next/previous/indicators/swipe) without any editing controls.
- **Later upgrades**:
  - Per-slide captions, aspect ratio presets, layout variants (strip / grid / slider), and upload integration.

### 3. Future Exploratory Components (Post-Media)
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
3. Implement Edit Mode (`DEditor` / `DEditorView`) with content-only default appearance and focused top-left floating menu bar.
4. Implement and verify the separate Read-Only Mode (`DEditorViewer`) on both Web and Flutter.
5. Add fixture-backed Storybook and Widgetbook coverage, update this file, and pass the full Rule 4 verification suite.
