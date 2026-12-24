# d-editor

Cross-platform editor monorepo for Next.js/TypeScript (`packages/d-editor-web`) and Dart/Flutter (`packages/d-editor-flutter`), governed by a shared contract in `spec/`.

See [AGENT_SOURCE.md](./AGENT_SOURCE.md) for architecture boundaries, UX standards, and contract-first rules, and [docs/COMPONENTS.md](./docs/COMPONENTS.md) for the implemented component catalog and roadmap.

## Packages

- [`packages/d-editor-web`](./packages/d-editor-web) — Strict TypeScript, SSR-safe React/Next.js package (`@nguyen-dc/d-editor`), dual ESM/CJS output, Vitest suite.
- [`packages/d-editor-flutter`](./packages/d-editor-flutter) — Strict Dart/Flutter package (`d_editor`), pure Dart core + Flutter widget layer.
- [`spec`](./spec) — Canonical versioned JSON Schema (`spec/schema/document.v1.schema.json`) and shared parity fixtures (`spec/fixtures/`).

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
pnpm --filter @nguyen-dc/d-editor storybook
(cd packages/d-editor-flutter/example && flutter run)

# Compile & verify both visual sandboxes (Storybook + Flutter Widgetbook)
pnpm run sandbox:check
```

## Branching & Automated Releases

- Develop on `dev` (or feature branches targeting `dev`) using [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `feat!:`).
- Merge `dev` into `main` to trigger [Release Please](./release-please-config.json):
  1. Release Please opens/updates a Release PR bumping `package.json`, `packages/d-editor-web/package.json`, `packages/d-editor-flutter/pubspec.yaml`, and `CHANGELOG.md` in lockstep.
  2. Merging the Release PR automatically creates a GitHub Release + Git tag (`vX.Y.Z`) for Flutter consumers and publishes `@nguyen-dc/d-editor` to npmjs.org.
