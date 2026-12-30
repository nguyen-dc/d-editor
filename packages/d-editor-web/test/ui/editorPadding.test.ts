import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EDITOR_PADDING,
  DEFAULT_EDITOR_PADDING_BREAKPOINTS,
  EDITOR_PADDING_BASE_STYLES,
  resolveEditorPaddingPresentation,
} from '../../src/ui/index.js';

describe('editorPadding (Web responsive padding)', () => {
  it('exposes balanced default tiers and container query rules', () => {
    expect(DEFAULT_EDITOR_PADDING_BREAKPOINTS).toEqual({
      medium: 640,
      wide: 960,
      extraWide: 1300,
    });
    expect(DEFAULT_EDITOR_PADDING).toEqual({
      compact: { block: 16, inline: 32 },
      medium: { block: 24, inline: 40 },
      wide: { block: 32, inline: 64 },
      extraWide: { block: 40, inline: 112 },
    });

    expect(EDITOR_PADDING_BASE_STYLES).toContain('container-type: inline-size;');
    expect(EDITOR_PADDING_BASE_STYLES).toContain('container-name: d-editor;');
    expect(EDITOR_PADDING_BASE_STYLES).toContain(
      '@container d-editor (min-width: 640px)',
    );
    expect(EDITOR_PADDING_BASE_STYLES).toContain(
      '@container d-editor (min-width: 960px)',
    );
    expect(EDITOR_PADDING_BASE_STYLES).toContain(
      '@container d-editor (min-width: 1300px)',
    );
    expect(EDITOR_PADDING_BASE_STYLES).toContain(
      '@supports not (container-type: inline-size)',
    );
  });

  it('returns empty CSS vars when padding is omitted so built-in responsive defaults apply', () => {
    const resolved = resolveEditorPaddingPresentation();
    expect(resolved).toEqual({ cssVars: {} });
  });

  it('resolves numeric values including 0 and clamps negative numbers', () => {
    expect(resolveEditorPaddingPresentation(0)).toEqual({
      cssVars: {
        '--d-editor-padding-top': '0px',
        '--d-editor-padding-bottom': '0px',
        '--d-editor-padding-left': '0px',
        '--d-editor-padding-right': '0px',
      },
    });

    expect(resolveEditorPaddingPresentation(20)).toEqual({
      cssVars: {
        '--d-editor-padding-top': '20px',
        '--d-editor-padding-bottom': '20px',
        '--d-editor-padding-left': '20px',
        '--d-editor-padding-right': '20px',
      },
    });

    expect(resolveEditorPaddingPresentation(-12)).toEqual({
      cssVars: {
        '--d-editor-padding-top': '0px',
        '--d-editor-padding-bottom': '0px',
        '--d-editor-padding-left': '0px',
        '--d-editor-padding-right': '0px',
      },
    });

    expect(resolveEditorPaddingPresentation(Number.NaN)).toEqual({
      cssVars: {},
    });
  });

  it('expands 1- to 4-token CSS shorthand strings while preserving clamp()/calc() parentheses', () => {
    expect(resolveEditorPaddingPresentation('1.5rem')).toEqual({
      cssVars: {
        '--d-editor-padding-top': '1.5rem',
        '--d-editor-padding-bottom': '1.5rem',
        '--d-editor-padding-left': '1.5rem',
        '--d-editor-padding-right': '1.5rem',
      },
    });

    expect(
      resolveEditorPaddingPresentation(
        'clamp(12px, 3cqi, 32px) clamp(16px, 5cqi, 64px)',
      ),
    ).toEqual({
      cssVars: {
        '--d-editor-padding-top': 'clamp(12px, 3cqi, 32px)',
        '--d-editor-padding-bottom': 'clamp(12px, 3cqi, 32px)',
        '--d-editor-padding-left': 'clamp(16px, 5cqi, 64px)',
        '--d-editor-padding-right': 'clamp(16px, 5cqi, 64px)',
      },
    });

    expect(resolveEditorPaddingPresentation('8px 16px 24px')).toEqual({
      cssVars: {
        '--d-editor-padding-top': '8px',
        '--d-editor-padding-bottom': '24px',
        '--d-editor-padding-left': '16px',
        '--d-editor-padding-right': '16px',
      },
    });

    expect(resolveEditorPaddingPresentation('4px 8px 12px 16px')).toEqual({
      cssVars: {
        '--d-editor-padding-top': '4px',
        '--d-editor-padding-right': '8px',
        '--d-editor-padding-bottom': '12px',
        '--d-editor-padding-left': '16px',
      },
    });
  });

  it('resolves per-axis and per-side padding objects with side precedence over axis', () => {
    expect(
      resolveEditorPaddingPresentation({
        block: 20,
        top: 36,
        inline: '2rem',
        right: 0,
      }),
    ).toEqual({
      cssVars: {
        '--d-editor-padding-top': '36px',
        '--d-editor-padding-bottom': '20px',
        '--d-editor-padding-left': '2rem',
        '--d-editor-padding-right': '0px',
      },
    });

    // Partial side override leaves omitted axes responsive
    expect(resolveEditorPaddingPresentation({ inline: 0 })).toEqual({
      cssVars: {
        '--d-editor-padding-left': '0px',
        '--d-editor-padding-right': '0px',
      },
    });
  });

  it('resolves responsive tier overrides and custom container breakpoints cleanly', () => {
    const partialResponsive = resolveEditorPaddingPresentation({
      compact: { block: 12, inline: 8 },
      wide: { inline: 72 },
      extraWide: { block: 48, inline: 120 },
    });

    expect(partialResponsive).toEqual({
      cssVars: {
        '--d-editor-padding-top-compact': '12px',
        '--d-editor-padding-bottom-compact': '12px',
        '--d-editor-padding-left-compact': '8px',
        '--d-editor-padding-right-compact': '8px',
        '--d-editor-padding-left-wide': '72px',
        '--d-editor-padding-right-wide': '72px',
        '--d-editor-padding-top-extra-wide': '48px',
        '--d-editor-padding-bottom-extra-wide': '48px',
        '--d-editor-padding-left-extra-wide': '120px',
        '--d-editor-padding-right-extra-wide': '120px',
      },
    });

    const customBreakpoints = resolveEditorPaddingPresentation({
      compact: 10,
      medium: 20,
      wide: 40,
      extraWide: 80,
      breakpoints: { medium: 500, wide: 840, extraWide: 1200 },
    });

    expect(customBreakpoints.customBreakpointKey).toBe('500-840-1200');
    expect(customBreakpoints.extraStyleCss).toContain(
      '@container d-editor (min-width: 500px)',
    );
    expect(customBreakpoints.extraStyleCss).toContain(
      '@container d-editor (min-width: 840px)',
    );
    expect(customBreakpoints.extraStyleCss).toContain(
      '@container d-editor (min-width: 1200px)',
    );
    expect(customBreakpoints.extraStyleCss).toContain(
      '[data-d-editor-custom-bp="500-840-1200"]',
    );
    expect(customBreakpoints.extraStyleCss).toContain(
      '@supports not (container-type: inline-size)',
    );
  });

  it('normalizes inverted or invalid custom breakpoints safely', () => {
    const inverted = resolveEditorPaddingPresentation({
      wide: 56,
      breakpoints: { medium: 800, wide: 500, extraWide: 700 },
    });
    expect(inverted.customBreakpointKey).toBe('800-800-800');

    const matchingDefaults = resolveEditorPaddingPresentation({
      wide: 56,
      breakpoints: { medium: 640, wide: 960, extraWide: 1300 },
    });
    expect(matchingDefaults.customBreakpointKey).toBeUndefined();
    expect(matchingDefaults.extraStyleCss).toBeUndefined();
  });
});
