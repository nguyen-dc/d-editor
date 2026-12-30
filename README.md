# d-editor

[![Sponsor on GitHub](https://img.shields.io/badge/Sponsor-nguyen--dc-ea4aaa?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/nguyen-dc)

Cross-platform editor monorepo for Next.js/TypeScript (`packages/d-editor-web`) and Dart/Flutter (`packages/d-editor-flutter`), governed by a shared contract in `spec/`.

- **Interactive Web Docs (Storybook)**: https://nguyen-dc.github.io/d-editor/
- **Interactive Flutter Playground (Widgetbook)**: https://nguyen-dc.github.io/d-editor/flutter/
- **Architecture & Contracts**: [AGENT_SOURCE.md](./AGENT_SOURCE.md) · [docs/COMPONENTS.md](./docs/COMPONENTS.md)

## Packages

- [`packages/d-editor-web`](./packages/d-editor-web) — Strict TypeScript, SSR-safe React/Next.js package (`@nguyendc/d-editor`), dual ESM/CJS output, Vitest suite. See the [Web Usage Guide](./packages/d-editor-web/README.md).
- [`packages/d-editor-flutter`](./packages/d-editor-flutter) — Strict Dart/Flutter package (`d_editor`), pure Dart core + Flutter widget layer. See the [Flutter Usage Guide](./packages/d-editor-flutter/README.md).
- [`spec`](./spec) — Canonical versioned JSON Schema (`spec/schema/document.v1.schema.json`) and shared parity fixtures (`spec/fixtures/`).

## Using in Your Project

### Web (React / Next.js / TypeScript)

```bash
pnpm add @nguyendc/d-editor
```

```tsx
// Interactive editor (Client Component in Next.js App Router)
'use client';
import { useState } from 'react';
import { DEditor, createEmptyDocument } from '@nguyendc/d-editor';

export function MyEditor() {
  const [doc, setDoc] = useState(() => createEmptyDocument('doc_1'));
  return <DEditor document={doc} onChange={setDoc} />;
}
```

```tsx
// Read-only viewer (works in Next.js Server Components / SSR)
import { deserializeDocument } from '@nguyendc/d-editor/core';
import { DEditorViewer } from '@nguyendc/d-editor/ui';

export function MyReader({ rawJson }: { rawJson: string }) {
  return <DEditorViewer document={deserializeDocument(rawJson)} />;
}
```

See the [Interactive Storybook Docs](https://nguyen-dc.github.io/d-editor/) for live playgrounds and recipes, or [packages/d-editor-web/README.md](./packages/d-editor-web/README.md) for backend validation, props, and entrypoints.

### Flutter / Dart

```yaml
dependencies:
  d_editor:
    git:
      url: https://github.com/nguyen-dc/d-editor.git
      path: packages/d-editor-flutter
      ref: v0.1.1 # replace with the latest release tag
```

See [packages/d-editor-flutter/README.md](./packages/d-editor-flutter/README.md) for `DEditorView`, `DEditorViewer`, and pure Dart core usage.

## Quick Verification

```bash
# Install JS workspace dependencies
pnpm install

# Build & test web package
pnpm run web:typecheck
pnpm run web:build
pnpm run web:test

# Get Flutter dependencies, analyze & test
(cd packages/d-editor-flutter && flutter pub get && flutter analyze --fatal-infos && flutter test)

# Verify canonical serialization parity across Web and Flutter
pnpm run verify:parity

# Run isolated visual sandboxes
pnpm --filter @nguyendc/d-editor storybook
(cd packages/d-editor-flutter/example && flutter run)

# Compile & verify both visual sandboxes (Storybook + Flutter Widgetbook)
pnpm run sandbox:check
```

## Branching & Automated Releases

- Develop on `dev` (or feature branches targeting `dev`) using [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `feat!:`).
- Merge `dev` into `main` to trigger [Release Please](./release-please-config.json):
  1. Release Please opens/updates a Release PR bumping `package.json`, `packages/d-editor-web/package.json`, `packages/d-editor-flutter/pubspec.yaml`, and `CHANGELOG.md` in lockstep.
  2. Merging the Release PR automatically creates a GitHub Release + Git tag (`vX.Y.Z`) for Flutter consumers and publishes `@nguyendc/d-editor` to npmjs.org.

## Support

If you find `d-editor` useful, consider sponsoring development via [GitHub Sponsors](https://github.com/sponsors/nguyen-dc).
