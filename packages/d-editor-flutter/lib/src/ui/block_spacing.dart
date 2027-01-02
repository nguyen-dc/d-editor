import 'package:flutter/widgets.dart';

import '../core/document.dart';

/// Per-component vertical padding modeled on Notion's block spacing (16px base)
/// and shared by [DEditorView] and [DEditorViewer] so blocks stack with zero
/// inter-component gaps:
/// - Heading 1: 2em (32) + 3 = 35 top, 4 + 3 = 7 bottom
/// - Heading 2: 1.4em (~22) + 3 = 25 top, 1 + 3 = 4 bottom
/// - Heading 3: 1em (16) + 3 = 19 top, 1 + 3 = 4 bottom
/// - Plain text: 1 + 3 = 4 top & bottom
/// - Image: 8 (0.5rem) top & bottom
const Map<TextBlockVariant, EdgeInsets> textBlockVerticalPaddingMap =
    <TextBlockVariant, EdgeInsets>{
      TextBlockVariant.heading1: EdgeInsets.only(top: 35, bottom: 7),
      TextBlockVariant.heading2: EdgeInsets.only(top: 25, bottom: 4),
      TextBlockVariant.heading3: EdgeInsets.only(top: 19, bottom: 4),
      TextBlockVariant.text: EdgeInsets.only(top: 4, bottom: 4),
    };

const EdgeInsets imageBlockVerticalPadding = EdgeInsets.only(top: 8, bottom: 8);

EdgeInsets blockVerticalPadding(EditorBlock block) {
  if (block is ImageLikeBlock) {
    return imageBlockVerticalPadding;
  }
  return textBlockVerticalPaddingMap[getTextBlockVariant(
    block as TextLikeBlock,
  )]!;
}
