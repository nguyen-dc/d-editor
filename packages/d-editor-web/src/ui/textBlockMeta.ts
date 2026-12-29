import type { CSSProperties } from 'react';
import {
  TEXT_BLOCK_VARIANTS,
  type TextBlockVariant,
} from '../core/index.js';

export interface TextBlockVariantMeta {
  readonly variant: TextBlockVariant;
  readonly label: string;
  readonly shortLabel: string;
  readonly placeholder: string;
  readonly typographyStyle: CSSProperties;
}

export const TEXT_BLOCK_VARIANT_META: Readonly<Record<TextBlockVariant, TextBlockVariantMeta>> =
  {
    heading1: {
      variant: 'heading1',
      label: 'Heading 1',
      shortLabel: 'H1',
      placeholder: 'Heading 1…',
      typographyStyle: {
        fontSize: '1.875rem',
        fontWeight: 800,
        lineHeight: 1.2,
        letterSpacing: '-0.02em',
      },
    },
    heading2: {
      variant: 'heading2',
      label: 'Heading 2',
      shortLabel: 'H2',
      placeholder: 'Heading 2…',
      typographyStyle: {
        fontSize: '1.375rem',
        fontWeight: 700,
        lineHeight: 1.28,
        letterSpacing: '-0.015em',
      },
    },
    heading3: {
      variant: 'heading3',
      label: 'Heading 3',
      shortLabel: 'H3',
      placeholder: 'Heading 3…',
      typographyStyle: {
        fontSize: '1.125rem',
        fontWeight: 600,
        lineHeight: 1.35,
        letterSpacing: '-0.01em',
      },
    },
    text: {
      variant: 'text',
      label: 'Plain text',
      shortLabel: 'Text',
      placeholder: 'Press / or plain text',
      typographyStyle: {
        fontSize: '1rem',
        fontWeight: 400,
        lineHeight: 1.6,
      },
    },
  };

export const TEXT_BLOCK_PICKER_OPTIONS: readonly TextBlockVariantMeta[] =
  TEXT_BLOCK_VARIANTS.map((variant) => TEXT_BLOCK_VARIANT_META[variant]);
