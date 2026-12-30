# AGENT_SOURCE.md

Authoritative engineering contract for AI agents and human contributors working in the `d-editor` monorepo.

## Repository Topology

```text
d-editor/
├── docs/
│   └── COMPONENTS.md                   # Implemented component catalog & component roadmap
├── spec/
│   ├── schema/
│   │   └── document.v1.schema.json     # Canonical JSON Schema (source of truth)
│   └── fixtures/
│       ├── valid/                      # Must round-trip identically in Web & Flutter
│       └── invalid/                    # Must be rejected in Web & Flutter
├── packages/
│   ├── d-editor-web/                   # Next.js / React / TypeScript library (@nguyendc/d-editor)
│   │   ├── .storybook/                 # Isolated Storybook sandbox config
│   │   ├── stories/                    # Fixture-backed Storybook stories + JSON inspector
│   │   ├── src/core/                   # Pure TypeScript core (zero framework/DOM imports)
│   │   └── src/ui/                     # SSR-safe React/Next.js UI adapter layer
│   └── d-editor-flutter/               # Dart / Flutter library (d_editor)
│       ├── example/                    # Runnable Flutter Widgetbook sandbox + JSON drawer
│       ├── lib/src/core/               # Pure Dart core (zero Flutter/dart:ui imports)
│       └── lib/src/ui/                 # Flutter widget UI adapter layer
└── scripts/
    └── verify-parity.mjs               # Cross-package canonical JSON parity verifier
```

---

## Rule 1: Strict Core vs. UI Separation

Business logic, document models, validation, serialization, transformations, and state operations MUST live exclusively in the pure core layer and MUST NEVER depend on any UI framework or platform runtime.

### Web (`packages/d-editor-web`)
- **Pure Core (`src/core/**`)**:
  - MUST be pure, strict TypeScript with zero runtime dependencies on `react`, `react-dom`, `next`, or any third-party UI library.
  - MUST NOT reference browser/DOM globals (`window`, `document`, `navigator`, `HTMLElement`, `localStorage`, etc.).
  - MUST NOT import from `src/ui/**`.
  - MUST be 100% SSR-safe (safe to import and execute in Node.js / Next.js Server Components and Route Handlers).
- **UI Layer (`src/ui/**`)**:
  - MAY import from `src/core/**`.
  - MUST remain SSR-safe during module evaluation and initial server render (never access `window` or `document` outside browser lifecycle hooks).
  - MUST NOT duplicate validation or serialization logic that belongs in `src/core/**`.

### Flutter (`packages/d-editor-flutter`)
- **Pure Core (`lib/core.dart` and `lib/src/core/**`)**:
  - MUST be pure Dart using only standard Dart SDK libraries (e.g., `dart:convert`).
  - MUST NOT import `package:flutter/*` or `dart:ui`.
  - MUST NOT import from `lib/src/ui/**` or `lib/ui.dart`.
  - MUST be testable via pure Dart unit tests (`package:test/test.dart`) with no widget tree or Flutter engine binding required.
- **UI Layer (`lib/ui.dart` and `lib/src/ui/**`)**:
  - MAY import from `lib/core.dart` / `lib/src/core/**` and `package:flutter/*`.
  - MUST be tested via Flutter widget tests (`package:flutter_test/flutter_test.dart`).
  - MUST NOT duplicate validation or serialization logic that belongs in `lib/src/core/**`.

Both packages enforce these boundaries with automated architectural tests (`boundary.test.ts` and `boundary_test.dart`). Do not bypass or weaken them.

---

## Rule 2: Contract-First Development (`spec/schema/document.v1.schema.json`)

`spec/schema/document.v1.schema.json` is the single source of truth for the `d-editor` document wire format. Neither `packages/d-editor-web` nor `packages/d-editor-flutter` may invent ad-hoc fields, relaxed validation rules, or diverging serialization formats.

### Required Change Sequence
Whenever a document model, block definition, or serialization behavior changes:

1. **Update the contract first**:
   - For backwards-compatible additions within v1, update `spec/schema/document.v1.schema.json`.
   - For breaking wire-format changes, introduce a new versioned schema file (e.g., `spec/schema/document.v2.schema.json`) and keep v1 intact for migration compatibility.
2. **Update fixtures**:
   - Add or update representative valid fixtures in `spec/fixtures/valid/`.
   - Add negative test cases in `spec/fixtures/invalid/` covering every new constraint.
3. **Implement in both cores and UI layers in lockstep (Edit + Read-Only)**:
   - Update `packages/d-editor-web/src/core/` and `packages/d-editor-flutter/lib/src/core/` together.
   - Maintain identical canonical JSON key ordering and strict unknown-property rejection in both implementations.
   - Implement every new block component in **both** the interactive editor (`DEditor` / `DEditorView`) and the **separate read-only viewer** (`DEditorViewer` in Web and Flutter).
   - **Always verify read-only mode after implementing edit mode** (unit/SSR/widget tests + Storybook & Widgetbook visual inspection).
4. **Update component documentation**:
   - Record every newly built or upgraded component in `docs/COMPONENTS.md` (status, schema shape, floating menu controls, read-only behavior, and next upgrades).
5. **Add matching visual sandbox coverage in both Storybook and Widgetbook (mandatory)**:
   - Every new block type, inline mark, or document feature added to `spec/` MUST include:
     - A fixture-backed story in `packages/d-editor-web/stories/` loading the corresponding `spec/fixtures/valid/*.json` file directly with Edit Mode, Read-Only Mode (`DEditorViewer`), and the live serialized JSON inspector.
     - A matching fixture-backed Widgetbook use-case in `packages/d-editor-flutter/example/` loading the exact same `spec/fixtures/valid/*.json` preset with Edit Mode, Read-Only Mode (`DEditorViewer`), and the toggleable JSON output drawer.
   - Sandbox harness code MUST remain isolated inside `packages/d-editor-web/stories/` and `packages/d-editor-flutter/example/` and MUST NOT leak into `src/core/`, `lib/src/core/`, or library runtime exports.
6. **Verify parity and sandboxes before finishing**:
   - All valid fixtures MUST validate against `spec/schema/document.v1.schema.json` and produce byte-for-byte identical canonical JSON across Web and Flutter round-trips.
   - All invalid fixtures MUST be rejected by the JSON Schema, `d-editor-web`, and `d-editor-flutter`.
   - Both `pnpm --filter @nguyendc/d-editor build-storybook` and the Flutter `example/` sandbox (`flutter analyze --fatal-infos`, `flutter test`, `flutter build web`) MUST compile cleanly without errors.

---

## Rule 3: Editor UX & Component Design Standards

Every component built in `d-editor` MUST follow these interaction and architecture standards consistently across Web and Flutter:

1. **Stack-of-Components & Positional Insertion**:
   - A document is an ordered vertical stack of independent typed components (`blocks`).
   - Edit mode MUST allow inserting a new **Plain text** component at the **top** (index `0`, via the top inline insert slot) or immediately **below** any existing block (index `i + 1`, covering between any two items and at the bottom, via the left-gutter `+` icon button directly under the 6-dot handle — as well as pressing `Enter` on any focused block), with immediate inline editing and `/` slash-command conversion inside the stack.
2. **Incremental, Simple-First Component Evolution**:
   - Build one component (or closely related family) at a time with a minimal, clean schema and UI first.
   - Upgrade components over time using backwards-compatible optional fields in `spec/schema/document.v1.schema.json` rather than over-engineering up front.
3. **Content-Only Canvas & 6-Dot-Toggled Top-Left Floating Menu Bar**:
   - Unfocused components in edit mode MUST display **only their content** (no persistent card headers, visible field labels, borders, or toolbars).
   - Component-specific controls (type switching, image upload/alt, carousel settings, and compact `⋯` block actions) MUST live inside a **main floating menu bar anchored to the top-left of the component**, shown and hidden by clicking/tapping the component's left **6-dot button** (which also handles drag-to-reorder once dragged past the movement threshold); a `+` icon button directly under the 6-dot button inserts and focuses a new **Plain text** block immediately below, and component deletion uses the hover-revealed **delete icon on the right**.
   - Interacting with controls inside the main floating menu bar MUST NOT dismiss it prematurely; clicking/tapping the 6-dot button again, clicking/tapping outside, pressing `Escape`, or starting a drag MUST hide it cleanly.
4. **In-Family Component Conversion**:
   - Compatible components within the same family (e.g., text-type components: `heading` levels 1/2/3 and `text`) MUST be convertible into one another via pure core operations while preserving `id`, stack position, and shared content.
5. **Separate Read-Only Viewer Guarantee (`DEditorViewer`)**:
   - Completed document content MUST be rendered by the dedicated read-only component (`DEditorViewer` on both Web and Flutter), never by merely disabling the edit view.
   - `DEditorViewer` MUST render zero editing controls (`<input>`, `<textarea>`, `<select>`, `<button>`, `TextField`, `PopupMenuButton`, etc.).
   - Always test and verify read-only mode immediately after implementing or updating edit mode.

---

## Rule 4: Verification Checklist

Before declaring any change complete, run the full verification suite:

```bash
# 1. Web: typecheck, dual ESM/CJS build, core + boundary + SSR + fixture tests
pnpm --filter @nguyendc/d-editor run typecheck
pnpm --filter @nguyendc/d-editor run build
pnpm --filter @nguyendc/d-editor run test

# 2. Flutter: formatting, strict static analysis, pure Dart core + widget tests
(cd packages/d-editor-flutter && dart format --output=none --set-exit-if-changed . && flutter analyze --fatal-infos && flutter test)

# 3. Cross-package canonical fixture parity
pnpm run verify:parity

# 4. Visual sandboxes (Storybook + Flutter Widgetbook example)
pnpm run sandbox:check
```
