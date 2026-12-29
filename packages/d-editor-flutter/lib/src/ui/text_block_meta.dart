import 'package:flutter/widgets.dart';

import '../core/document.dart';

/// UI metadata and typography scale for interchangeable text-type variants.
final class TextBlockVariantMeta {
  const TextBlockVariantMeta({
    required this.variant,
    required this.label,
    required this.shortLabel,
    required this.placeholder,
    required this.textStyle,
  });

  final TextBlockVariant variant;
  final String label;
  final String shortLabel;
  final String placeholder;
  final TextStyle textStyle;
}

const Map<TextBlockVariant, TextBlockVariantMeta> textBlockVariantMetaMap =
    <TextBlockVariant, TextBlockVariantMeta>{
      TextBlockVariant.heading1: TextBlockVariantMeta(
        variant: TextBlockVariant.heading1,
        label: 'Heading 1',
        shortLabel: 'H1',
        placeholder: 'Heading 1…',
        textStyle: TextStyle(
          fontSize: 30,
          fontWeight: FontWeight.w800,
          height: 1.2,
          letterSpacing: -0.45,
        ),
      ),
      TextBlockVariant.heading2: TextBlockVariantMeta(
        variant: TextBlockVariant.heading2,
        label: 'Heading 2',
        shortLabel: 'H2',
        placeholder: 'Heading 2…',
        textStyle: TextStyle(
          fontSize: 22,
          fontWeight: FontWeight.w700,
          height: 1.28,
          letterSpacing: -0.25,
        ),
      ),
      TextBlockVariant.heading3: TextBlockVariantMeta(
        variant: TextBlockVariant.heading3,
        label: 'Heading 3',
        shortLabel: 'H3',
        placeholder: 'Heading 3…',
        textStyle: TextStyle(
          fontSize: 18,
          fontWeight: FontWeight.w600,
          height: 1.35,
          letterSpacing: -0.15,
        ),
      ),
      TextBlockVariant.text: TextBlockVariantMeta(
        variant: TextBlockVariant.text,
        label: 'Plain text',
        shortLabel: 'Text',
        placeholder: 'Press / or plain text',
        textStyle: TextStyle(
          fontSize: 16,
          fontWeight: FontWeight.w400,
          height: 1.6,
        ),
      ),
    };

TextBlockVariantMeta metaForTextVariant(TextBlockVariant variant) {
  return textBlockVariantMetaMap[variant]!;
}
