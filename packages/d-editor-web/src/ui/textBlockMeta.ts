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
    title: {
      variant: 'title',
      label: 'Title',
      shortLabel: 'Title',
      placeholder: 'Document title…',
      typographyStyle: {
        fontSize: '2rem',
        fontWeight: 800,
        lineHeight: 1.2,
        letterSpacing: '-0.02em',
      },
    },
    heading1: {
      variant: 'heading1',
      label: 'Heading 1',
      shortLabel: 'H1',
      placeholder: 'Heading 1…',
      typographyStyle: {
        fontSize: '1.5rem',
        fontWeight: 700,
        lineHeight: 1.25,
        letterSpacing: '-0.015em',
      },
    },
    heading2: {
      variant: 'heading2',
      label: 'Heading 2',
      shortLabel: 'H2',
      placeholder: 'Heading 2…',
      typographyStyle: {
        fontSize: '1.25rem',
        fontWeight: 700,
        lineHeight: 1.3,
        letterSpacing: '-0.01em',
      },
    },
    heading3: {
      variant: 'heading3',
      label: 'Heading 3',
      shortLabel: 'H3',
      placeholder: 'Heading 3…',
      typographyStyle: {
        fontSize: '1.0625rem',
        fontWeight: 600,
        lineHeight: 1.35,
      },
    },
    text: {
      variant: 'text',
      label: 'Plain text',
      shortLabel: 'Text',
      placeholder: 'Write plain text…',
      typographyStyle: {
        fontSize: '1rem',
        fontWeight: 400,
        lineHeight: 1.6,
      },
    },
  };

export const TEXT_BLOCK_PICKER_OPTIONS: readonly TextBlockVariantMeta[] =
  TEXT_BLOCK_VARIANTS.map((variant) => TEXT_BLOCK_VARIANT_META[variant]);
