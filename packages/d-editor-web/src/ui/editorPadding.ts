import type { CSSProperties } from 'react';

export type DEditorPaddingValue = number | string;

export interface DEditorPaddingSides {
  /** Shorthand vertical padding (maps to `padding-block`, overridden by `top`/`bottom`). */
  readonly block?: DEditorPaddingValue;
  /** Shorthand horizontal padding (maps to `padding-inline`, overridden by `left`/`right`). */
  readonly inline?: DEditorPaddingValue;
  /** Top padding (maps to `padding-block-start`). */
  readonly top?: DEditorPaddingValue;
  /** Bottom padding (maps to `padding-block-end`). */
  readonly bottom?: DEditorPaddingValue;
  /** Inline-start / left padding (maps to `padding-inline-start`). */
  readonly left?: DEditorPaddingValue;
  /** Inline-end / right padding (maps to `padding-inline-end`). */
  readonly right?: DEditorPaddingValue;
}

export type DEditorPaddingSpec = DEditorPaddingValue | DEditorPaddingSides;

export interface DEditorPaddingBreakpoints {
  /** Minimum container width (in px) for the medium padding tier. Defaults to `640`. */
  readonly medium?: number;
  /** Minimum container width (in px) for the wide padding tier. Defaults to `960`. */
  readonly wide?: number;
  /** Minimum container width (in px) for the extra-wide padding tier. Defaults to `1300`. */
  readonly extraWide?: number;
}

export interface DEditorResponsivePadding {
  /** Compact padding applied below the medium container threshold (`< 640px`). */
  readonly compact?: DEditorPaddingSpec;
  /** Medium padding applied at `@container d-editor (min-width: 640px)`. */
  readonly medium?: DEditorPaddingSpec;
  /** Wide padding applied at `@container d-editor (min-width: 960px)`. */
  readonly wide?: DEditorPaddingSpec;
  /** Extra-wide padding applied at `@container d-editor (min-width: 1300px)`. */
  readonly extraWide?: DEditorPaddingSpec;
  /**
   * Optional custom container breakpoints (in px).
   * Defaults to `{ medium: 640, wide: 960, extraWide: 1300 }`.
   */
  readonly breakpoints?: DEditorPaddingBreakpoints;
}

export type DEditorPadding = DEditorPaddingSpec | DEditorResponsivePadding;

export interface ResolvedEditorPadding {
  readonly cssVars: CSSProperties;
  readonly customBreakpointKey?: string;
  readonly extraStyleCss?: string;
}

export const DEFAULT_EDITOR_PADDING_BREAKPOINTS = {
  medium: 640,
  wide: 960,
  extraWide: 1300,
} as const;

export const DEFAULT_EDITOR_PADDING = {
  compact: { block: 16, inline: 32 },
  medium: { block: 24, inline: 40 },
  wide: { block: 32, inline: 64 },
  extraWide: { block: 40, inline: 112 },
} as const;

interface ResolvedSides {
  readonly top?: string;
  readonly bottom?: string;
  readonly left?: string;
  readonly right?: string;
}

type ResponsiveTierKey = 'medium' | 'wide' | 'extraWide';

const TIER_CSS_SUFFIX: Readonly<Record<ResponsiveTierKey, string>> = {
  medium: 'medium',
  wide: 'wide',
  extraWide: 'extra-wide',
};

function buildTierVariablesCss(tier: ResponsiveTierKey): string {
  const defaults = DEFAULT_EDITOR_PADDING[tier];
  const suffix = TIER_CSS_SUFFIX[tier];
  return [
    `--_d-pad-top: var(--d-editor-padding-top-${suffix}, var(--d-editor-padding-block-${suffix}, ${defaults.block}px));`,
    `--_d-pad-bottom: var(--d-editor-padding-bottom-${suffix}, var(--d-editor-padding-block-${suffix}, ${defaults.block}px));`,
    `--_d-pad-left: var(--d-editor-padding-left-${suffix}, var(--d-editor-padding-inline-${suffix}, ${defaults.inline}px));`,
    `--_d-pad-right: var(--d-editor-padding-right-${suffix}, var(--d-editor-padding-inline-${suffix}, ${defaults.inline}px));`,
  ].join('\n    ');
}

function buildBreakpointRulesCss(
  selector: string,
  mediumPx: number,
  widePx: number,
  extraWidePx: number,
): string {
  const mediumVars = buildTierVariablesCss('medium');
  const wideVars = buildTierVariablesCss('wide');
  const extraWideVars = buildTierVariablesCss('extraWide');

  return `
@container d-editor (min-width: ${mediumPx}px) {
  ${selector} {
    ${mediumVars}
  }
}

@container d-editor (min-width: ${widePx}px) {
  ${selector} {
    ${wideVars}
  }
}

@container d-editor (min-width: ${extraWidePx}px) {
  ${selector} {
    ${extraWideVars}
  }
}

@supports not (container-type: inline-size) {
  @media (min-width: ${mediumPx}px) {
    ${selector} {
      ${mediumVars}
    }
  }

  @media (min-width: ${widePx}px) {
    ${selector} {
      ${wideVars}
    }
  }

  @media (min-width: ${extraWidePx}px) {
    ${selector} {
      ${extraWideVars}
    }
  }
}`;
}

const DEFAULT_TIER_SELECTOR =
  ':where([data-d-editor]:not([data-d-editor-custom-bp]) > [data-d-editor-content], [data-d-editor-viewer]:not([data-d-editor-custom-bp]) > [data-d-editor-viewer-content])';

export const EDITOR_PADDING_BASE_STYLES = `
:where([data-d-editor], [data-d-editor-viewer]) {
  container-type: inline-size;
  container-name: d-editor;
  box-sizing: border-box;
  inline-size: 100%;
}

:where([data-d-editor] > [data-d-editor-content], [data-d-editor-viewer] > [data-d-editor-viewer-content]) {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  --_d-pad-top: var(--d-editor-padding-top-compact, var(--d-editor-padding-block-compact, ${DEFAULT_EDITOR_PADDING.compact.block}px));
  --_d-pad-bottom: var(--d-editor-padding-bottom-compact, var(--d-editor-padding-block-compact, ${DEFAULT_EDITOR_PADDING.compact.block}px));
  --_d-pad-left: var(--d-editor-padding-left-compact, var(--d-editor-padding-inline-compact, ${DEFAULT_EDITOR_PADDING.compact.inline}px));
  --_d-pad-right: var(--d-editor-padding-right-compact, var(--d-editor-padding-inline-compact, ${DEFAULT_EDITOR_PADDING.compact.inline}px));
  --_d-pad-inline-start: var(--d-editor-padding-left, var(--d-editor-padding-inline, var(--_d-pad-left)));
  --_d-pad-inline-end: var(--d-editor-padding-right, var(--d-editor-padding-inline, var(--_d-pad-right)));
  padding-block-start: var(--d-editor-padding-top, var(--d-editor-padding-block, var(--_d-pad-top)));
  padding-block-end: var(--d-editor-padding-bottom, var(--d-editor-padding-block, var(--_d-pad-bottom)));
  padding-inline-start: var(--_d-pad-inline-start);
  padding-inline-end: var(--_d-pad-inline-end);
}

:where([data-d-editor] [data-d-editor-image-frame][data-image-width="full"], [data-d-editor-viewer] [data-d-editor-image-frame][data-image-width="full"]) {
  margin-inline-start: calc(-1 * var(--_d-pad-inline-start, 0px));
  margin-inline-end: calc(-1 * var(--_d-pad-inline-end, 0px));
  inline-size: calc(100% + var(--_d-pad-inline-start, 0px) + var(--_d-pad-inline-end, 0px));
  max-inline-size: none;
  border-radius: 0;
}

:where([data-d-editor] > [data-d-editor-content][data-d-editor-flush-top="true"], [data-d-editor-viewer] > [data-d-editor-viewer-content][data-d-editor-flush-top="true"]) {
  padding-block-start: 0;
  border-start-start-radius: var(--d-editor-border-radius, inherit);
  border-start-end-radius: var(--d-editor-border-radius, inherit);
}

:where(
  [data-d-editor] [data-d-editor-flush-top-block="true"],
  [data-d-editor] [data-d-editor-flush-top-block="true"] > [data-d-editor-block-row],
  [data-d-editor] [data-d-editor-flush-top-block="true"] > [data-d-editor-block-row] > [data-d-editor-block-content],
  [data-d-editor] [data-d-editor-flush-top-block="true"] [data-d-editor-block],
  [data-d-editor] [data-d-editor-flush-top-block="true"] figure,
  [data-d-editor-viewer] [data-d-editor-flush-top-block="true"]
) {
  border-start-start-radius: inherit;
  border-start-end-radius: inherit;
}

:where(
  [data-d-editor] [data-d-editor-flush-top-block="true"] [data-d-editor-image-frame][data-image-width="full"],
  [data-d-editor] [data-d-editor-flush-top-block="true"] [data-d-editor-image-frame][data-image-width="full"] > img,
  [data-d-editor-viewer] [data-d-editor-flush-top-block="true"] [data-d-editor-image-frame][data-image-width="full"],
  [data-d-editor-viewer] [data-d-editor-flush-top-block="true"] [data-d-editor-image-frame][data-image-width="full"] > img
) {
  border-start-start-radius: inherit;
  border-start-end-radius: inherit;
  border-end-start-radius: 0;
  border-end-end-radius: 0;
}
${buildBreakpointRulesCss(
  DEFAULT_TIER_SELECTOR,
  DEFAULT_EDITOR_PADDING_BREAKPOINTS.medium,
  DEFAULT_EDITOR_PADDING_BREAKPOINTS.wide,
  DEFAULT_EDITOR_PADDING_BREAKPOINTS.extraWide,
)}
`;

function formatSinglePaddingValue(
  value: DEditorPaddingValue | undefined,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return undefined;
    }
    const clamped = Math.max(0, value);
    return `${clamped}px`;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Splits a CSS padding shorthand value into 1–4 top-level tokens while
 * preserving whitespace inside parenthesized functions like `clamp(...)` or
 * `calc(...)`.
 */
function splitCssShorthandTokens(input: string): string[] {
  const tokens: string[] = [];
  let depth = 0;
  let current = '';

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    if (ch === '(') {
      depth += 1;
      current += ch;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (depth === 0 && /\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }

  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

function resolvePaddingSpecToSides(spec: DEditorPaddingSpec): ResolvedSides {
  if (typeof spec === 'number') {
    const formatted = formatSinglePaddingValue(spec);
    if (!formatted) {
      return {};
    }
    return {
      top: formatted,
      right: formatted,
      bottom: formatted,
      left: formatted,
    };
  }

  if (typeof spec === 'string') {
    const trimmed = spec.trim();
    if (trimmed.length === 0) {
      return {};
    }
    const tokens = splitCssShorthandTokens(trimmed);
    if (tokens.length === 1) {
      const all = tokens[0]!;
      return { top: all, right: all, bottom: all, left: all };
    }
    if (tokens.length === 2) {
      const [vertical, horizontal] = tokens as [string, string];
      return {
        top: vertical,
        bottom: vertical,
        left: horizontal,
        right: horizontal,
      };
    }
    if (tokens.length === 3) {
      const [top, horizontal, bottom] = tokens as [string, string, string];
      return {
        top,
        left: horizontal,
        right: horizontal,
        bottom,
      };
    }
    if (tokens.length === 4) {
      const [top, right, bottom, left] = tokens as [
        string,
        string,
        string,
        string,
      ];
      return { top, right, bottom, left };
    }
    return {};
  }

  const block = formatSinglePaddingValue(spec.block);
  const inline = formatSinglePaddingValue(spec.inline);
  const top = formatSinglePaddingValue(spec.top) ?? block;
  const bottom = formatSinglePaddingValue(spec.bottom) ?? block;
  const left = formatSinglePaddingValue(spec.left) ?? inline;
  const right = formatSinglePaddingValue(spec.right) ?? inline;

  return {
    ...(top !== undefined ? { top } : {}),
    ...(bottom !== undefined ? { bottom } : {}),
    ...(left !== undefined ? { left } : {}),
    ...(right !== undefined ? { right } : {}),
  };
}

function isResponsivePadding(
  padding: DEditorPadding,
): padding is DEditorResponsivePadding {
  if (typeof padding !== 'object' || padding === null) {
    return false;
  }
  return (
    'compact' in padding ||
    'medium' in padding ||
    'wide' in padding ||
    'extraWide' in padding ||
    'breakpoints' in padding
  );
}

function assignSideVars(
  target: Record<string, string>,
  sides: ResolvedSides,
  suffix: '' | '-compact' | '-medium' | '-wide' | '-extra-wide',
): void {
  if (sides.top !== undefined) {
    target[`--d-editor-padding-top${suffix}`] = sides.top;
  }
  if (sides.bottom !== undefined) {
    target[`--d-editor-padding-bottom${suffix}`] = sides.bottom;
  }
  if (sides.left !== undefined) {
    target[`--d-editor-padding-left${suffix}`] = sides.left;
  }
  if (sides.right !== undefined) {
    target[`--d-editor-padding-right${suffix}`] = sides.right;
  }
}

function sanitizeBreakpoint(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return Math.max(1, Math.round(value));
}

export function resolveEditorPaddingPresentation(
  padding?: DEditorPadding,
): ResolvedEditorPadding {
  if (padding === undefined) {
    return { cssVars: {} };
  }

  const vars: Record<string, string> = {};

  if (!isResponsivePadding(padding)) {
    assignSideVars(vars, resolvePaddingSpecToSides(padding), '');
    return { cssVars: vars as CSSProperties };
  }

  if (padding.compact !== undefined) {
    assignSideVars(vars, resolvePaddingSpecToSides(padding.compact), '-compact');
  }
  if (padding.medium !== undefined) {
    assignSideVars(vars, resolvePaddingSpecToSides(padding.medium), '-medium');
  }
  if (padding.wide !== undefined) {
    assignSideVars(vars, resolvePaddingSpecToSides(padding.wide), '-wide');
  }
  if (padding.extraWide !== undefined) {
    assignSideVars(
      vars,
      resolvePaddingSpecToSides(padding.extraWide),
      '-extra-wide',
    );
  }

  if (padding.breakpoints) {
    const mediumPx = sanitizeBreakpoint(
      padding.breakpoints.medium,
      DEFAULT_EDITOR_PADDING_BREAKPOINTS.medium,
    );
    const widePx = Math.max(
      mediumPx,
      sanitizeBreakpoint(
        padding.breakpoints.wide,
        DEFAULT_EDITOR_PADDING_BREAKPOINTS.wide,
      ),
    );
    const extraWidePx = Math.max(
      widePx,
      sanitizeBreakpoint(
        padding.breakpoints.extraWide,
        DEFAULT_EDITOR_PADDING_BREAKPOINTS.extraWide,
      ),
    );
    if (
      mediumPx !== DEFAULT_EDITOR_PADDING_BREAKPOINTS.medium ||
      widePx !== DEFAULT_EDITOR_PADDING_BREAKPOINTS.wide ||
      extraWidePx !== DEFAULT_EDITOR_PADDING_BREAKPOINTS.extraWide
    ) {
      const customBreakpointKey = `${mediumPx}-${widePx}-${extraWidePx}`;
      const selector = `:where([data-d-editor-custom-bp="${customBreakpointKey}"] > [data-d-editor-content], [data-d-editor-custom-bp="${customBreakpointKey}"] > [data-d-editor-viewer-content])`;
      return {
        cssVars: vars as CSSProperties,
        customBreakpointKey,
        extraStyleCss: buildBreakpointRulesCss(
          selector,
          mediumPx,
          widePx,
          extraWidePx,
        ),
      };
    }
  }

  return { cssVars: vars as CSSProperties };
}
