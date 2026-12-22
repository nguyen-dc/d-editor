# AGENT_SOURCE.md

Authoritative engineering contract for AI agents and human contributors working in the `d-editor` monorepo.

## Repository Topology

```text
d-editor/
├── spec/
│   ├── schema/
│   │   └── document.v1.schema.json     # Canonical JSON Schema (source of truth)
│   └── fixtures/
│       ├── valid/                      # Must round-trip identically in Web & Flutter
│       └── invalid/                    # Must be rejected in Web & Flutter
├── packages/
│   ├── d-editor-web/                   # Next.js / React / TypeScript library (d-editor)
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
3. **Implement in both cores in lockstep**:
   - Update `packages/d-editor-web/src/core/` and `packages/d-editor-flutter/lib/src/core/` together.
   - Maintain identical canonical JSON key ordering and strict unknown-property rejection in both implementations.
4. **Add matching visual sandbox coverage in both Storybook and Widgetbook (mandatory)**:
   - Every new block type, inline mark, or document feature added to `spec/` MUST include:
     - A fixture-backed story in `packages/d-editor-web/stories/` loading the corresponding `spec/fixtures/valid/*.json` file directly with the live serialized JSON inspector.
     - A matching fixture-backed Widgetbook use-case in `packages/d-editor-flutter/example/` loading the exact same `spec/fixtures/valid/*.json` preset with the toggleable JSON output drawer.
   - Sandbox harness code MUST remain isolated inside `packages/d-editor-web/stories/` and `packages/d-editor-flutter/example/` and MUST NOT leak into `src/core/`, `lib/src/core/`, or library runtime exports.
5. **Verify parity and sandboxes before finishing**:
   - All valid fixtures MUST validate against `spec/schema/document.v1.schema.json` and produce byte-for-byte identical canonical JSON across Web and Flutter round-trips.
   - All invalid fixtures MUST be rejected by the JSON Schema, `d-editor-web`, and `d-editor-flutter`.
   - Both `pnpm --filter d-editor build-storybook` and the Flutter `example/` sandbox (`flutter analyze --fatal-infos`, `flutter test`, `flutter build web`) MUST compile cleanly without errors.

---

## Rule 3: Verification Checklist

Before declaring any change complete, run the full verification suite:

```bash
# 1. Web: typecheck, dual ESM/CJS build, core + boundary + SSR + fixture tests
pnpm --filter d-editor run typecheck
pnpm --filter d-editor run build
pnpm --filter d-editor run test

# 2. Flutter: formatting, strict static analysis, pure Dart core + widget tests
(cd packages/d-editor-flutter && dart format --output=none --set-exit-if-changed . && flutter analyze --fatal-infos && flutter test)

# 3. Cross-package canonical fixture parity
pnpm run verify:parity

# 4. Visual sandboxes (Storybook + Flutter Widgetbook example)
pnpm run sandbox:check
```
