import 'package:flutter/widgets.dart';

import '../core/document.dart';

/// Minimal Flutter UI shell for the d-editor widget layer.
/// Intentionally contains no rich editor features yet.
class DEditorView extends StatelessWidget {
  const DEditorView({
    required this.document,
    super.key,
  });

  final DocumentEnvelopeV1 document;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      label: 'd-editor:${document.id}',
      child: SizedBox.shrink(
        key: ValueKey<String>('d-editor-${document.id}'),
      ),
    );
  }
}
