import {
  getTextBlockVariant,
  isImageLikeBlock,
  type EditorBlock,
  type TextBlockVariant,
} from '../core/index.js';

export interface BlockVerticalPadding {
  readonly top: number;
  readonly bottom: number;
}

/**
 * Per-component vertical padding modeled on Notion's block spacing (16px base):
 * - Heading 1: margin-top 2em (32px) + 3px text padding = 35px; margin-bottom 4px + 3px = 7px
 * - Heading 2: margin-top 1.4em (~22px) + 3px text padding = 25px; margin-bottom 1px + 3px = 4px
 * - Heading 3: margin-top 1em (16px) + 3px text padding = 19px; margin-bottom 1px + 3px = 4px
 * - Plain text: margin-block 1px + 3px text padding = 4px top & bottom
 * - Image: 8px (0.5rem) top & bottom matching Notion media asset blocks
 */
export const TEXT_BLOCK_VERTICAL_PADDING: Readonly<
  Record<TextBlockVariant, BlockVerticalPadding>
> = {
  heading1: { top: 35, bottom: 7 },
  heading2: { top: 25, bottom: 4 },
  heading3: { top: 19, bottom: 4 },
  text: { top: 4, bottom: 4 },
};

export const IMAGE_BLOCK_VERTICAL_PADDING: BlockVerticalPadding = {
  top: 8,
  bottom: 8,
};

export function getBlockVerticalPadding(
  block: EditorBlock,
): BlockVerticalPadding {
  if (isImageLikeBlock(block)) {
    return IMAGE_BLOCK_VERTICAL_PADDING;
  }
  return TEXT_BLOCK_VERTICAL_PADDING[getTextBlockVariant(block)];
}
