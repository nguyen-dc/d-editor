import 'dart:convert';
import 'dart:io';

import 'package:d_editor/core.dart';
import 'package:test/test.dart';

void main() {
  group('pure Dart core document history', () {
    test('initializes with empty stacks, defaults, and validates config', () {
      final doc = insertBlock(
        createEmptyDocument('doc_h1'),
        createTextBlock('blk_001', 'Start'),
      );
      final state = createDocumentHistory(doc);

      expect(state.maxEntries, equals(defaultHistoryMaxEntries));
      expect(state.coalesceMs, equals(defaultHistoryCoalesceMs));
      expect(canUndoHistory(state), isFalse);
      expect(canRedoHistory(state), isFalse);
      expect(
        getHistoryStatus(state),
        equals(
          const HistoryStatus(
            canUndo: false,
            canRedo: false,
            undoDepth: 0,
            redoDepth: 0,
          ),
        ),
      );

      expect(
        () => createDocumentHistory(doc, maxEntries: 0),
        throwsA(isA<DocumentValidationException>()),
      );
      expect(
        () => createDocumentHistory(doc, coalesceMs: -1),
        throwsA(isA<DocumentValidationException>()),
      );
      expect(
        () => HistorySelection(
          blockId: '',
          field: HistorySelectionField.text,
          caretOffset: 0,
        ),
        throwsA(isA<DocumentValidationException>()),
      );
      expect(
        () => HistorySelection(
          blockId: 'blk_001',
          field: HistorySelectionField.text,
          caretOffset: -1,
        ),
        throwsA(isA<DocumentValidationException>()),
      );
    });

    test('records changes, ignores no-ops, and truncates future on branch', () {
      final doc0 = insertBlock(
        createEmptyDocument('doc_branch'),
        createTextBlock('blk_001', 'One'),
      );
      final doc1 = updateTextBlockContent(doc0, 'blk_001', 'Two');
      final doc2 = convertTextBlock(doc1, 'blk_001', TextBlockVariant.heading1);
      final doc3 = updateTextBlockContent(doc1, 'blk_001', 'Branch');

      var state = createDocumentHistory(doc0);
      state = recordHistoryChange(state, doc1, timestampMs: 100);
      state = recordHistoryChange(state, doc2, timestampMs: 200);
      expect(getHistoryStatus(state).undoDepth, equals(2));

      final undone = undoHistory(state);
      expect(undone.changed, isTrue);
      expect(areDocumentsEqual(undone.document, doc1), isTrue);
      expect(canRedoHistory(undone.state), isTrue);

      // No-op preserves redo stack
      final afterNoop = recordHistoryChange(
        undone.state,
        deserializeDocument(serializeDocument(doc1)),
        timestampMs: 250,
      );
      expect(identical(afterNoop, undone.state), isTrue);
      expect(canRedoHistory(afterNoop), isTrue);

      // Diverging edit clears redo stack
      final branched = recordHistoryChange(afterNoop, doc3, timestampMs: 300);
      expect(canRedoHistory(branched), isFalse);
      expect(getHistoryStatus(branched).undoDepth, equals(2));
      expect(areDocumentsEqual(branched.present.document, doc3), isTrue);
    });

    test('coalesces typing within window and breaks on barrier, timeout, or forceNewEntry', () {
      final doc0 = insertBlock(
        createEmptyDocument('doc_coal'),
        createTextBlock('blk_001'),
      );
      final docA = updateTextBlockContent(doc0, 'blk_001', 'a');
      final docAb = updateTextBlockContent(doc0, 'blk_001', 'ab');
      final docAbc = updateTextBlockContent(doc0, 'blk_001', 'abc');
      final docAbcd = updateTextBlockContent(doc0, 'blk_001', 'abcd');
      final docAbcde = updateTextBlockContent(doc0, 'blk_001', 'abcde');

      var state = createDocumentHistory(doc0, coalesceMs: 500);
      state = recordHistoryChange(
        state,
        docA,
        coalesceKey: 'text:blk_001',
        timestampMs: 1000,
        selectionBefore: HistorySelection(
          blockId: 'blk_001',
          field: HistorySelectionField.text,
          caretOffset: 0,
        ),
        selectionAfter: HistorySelection(
          blockId: 'blk_001',
          field: HistorySelectionField.text,
          caretOffset: 1,
        ),
      );
      expect(state.past.length, equals(1));

      state = recordHistoryChange(
        state,
        docAb,
        coalesceKey: 'text:blk_001',
        timestampMs: 1300,
        selectionBefore: HistorySelection(
          blockId: 'blk_001',
          field: HistorySelectionField.text,
          caretOffset: 1,
        ),
        selectionAfter: HistorySelection(
          blockId: 'blk_001',
          field: HistorySelectionField.text,
          caretOffset: 2,
        ),
      );
      expect(state.past.length, equals(1));

      state = commitHistoryBarrier(state);
      state = recordHistoryChange(
        state,
        docAbc,
        coalesceKey: 'text:blk_001',
        timestampMs: 1400,
        selectionBefore: HistorySelection(
          blockId: 'blk_001',
          field: HistorySelectionField.text,
          caretOffset: 2,
        ),
        selectionAfter: HistorySelection(
          blockId: 'blk_001',
          field: HistorySelectionField.text,
          caretOffset: 3,
        ),
      );
      expect(state.past.length, equals(2));

      state = recordHistoryChange(
        state,
        docAbcd,
        coalesceKey: 'text:blk_001',
        timestampMs: 1901,
      );
      expect(state.past.length, equals(3));

      state = recordHistoryChange(
        state,
        docAbcde,
        coalesceKey: 'text:blk_001',
        timestampMs: 1950,
        forceNewEntry: true,
      );
      expect(state.past.length, equals(4));

      var current = state;
      while (canUndoHistory(current)) {
        current = undoHistory(current).state;
      }
      expect(areDocumentsEqual(current.present.document, doc0), isTrue);
      expect(
        current.present.selection,
        equals(
          HistorySelection(
            blockId: 'blk_001',
            field: HistorySelectionField.text,
            caretOffset: 0,
          ),
        ),
      );
    });

    test(
      'evicts oldest past entries at maxEntries and supports amend & clear',
      () {
        final base = insertBlock(
          createEmptyDocument('doc_cap'),
          createHeadingBlock('blk_001', 1, 'v0'),
        );
        var state = createDocumentHistory(base, maxEntries: 2, coalesceMs: 0);
        state = recordHistoryChange(
          state,
          updateTextBlockContent(base, 'blk_001', 'v1'),
          timestampMs: 1,
        );
        state = recordHistoryChange(
          state,
          updateTextBlockContent(base, 'blk_001', 'v2'),
          timestampMs: 2,
        );
        state = recordHistoryChange(
          state,
          updateTextBlockContent(base, 'blk_001', 'v3'),
          timestampMs: 3,
        );

        expect(state.past.length, equals(2));
        expect(
          (state.past.first.document.blocks.first as HeadingBlock).text,
          'v1',
        );

        state = replaceHistoryPresent(
          state,
          updateTextBlockContent(base, 'blk_001', 'v3-amended'),
          coalesceKey: null,
        );
        expect(state.past.length, equals(2));
        expect(
          (state.present.document.blocks.first as HeadingBlock).text,
          'v3-amended',
        );

        state = updateHistoryConfig(state, maxEntries: 1);
        expect(state.past.length, equals(1));
        expect(
          (state.past.first.document.blocks.first as HeadingBlock).text,
          'v2',
        );

        final cleared = clearDocumentHistory(
          state,
          document: removeBlock(state.present.document, 'blk_001'),
        );
        expect(canUndoHistory(cleared), isFalse);
        expect(canRedoHistory(cleared), isFalse);
        expect(cleared.present.document.blocks, isEmpty);
      },
    );

    test('executes all shared spec/fixtures/history/cases.v1.json cases', () {
      final file = File('../../spec/fixtures/history/cases.v1.json');
      final decoded =
          jsonDecode(file.readAsStringSync()) as Map<String, Object?>;
      final cases = decoded['cases']! as List<Object?>;
      expect(cases.length, greaterThanOrEqualTo(5));

      for (final rawCase in cases) {
        final item = rawCase! as Map<String, Object?>;
        var state = createDocumentHistory(
          DocumentEnvelopeV1.fromJson(item['initialDocument']),
          maxEntries: (item['maxEntries'] as int?) ?? defaultHistoryMaxEntries,
          coalesceMs: (item['coalesceMs'] as int?) ?? defaultHistoryCoalesceMs,
        );
        for (final rawStep in item['steps']! as List<Object?>) {
          final step = rawStep! as Map<String, Object?>;
          switch (step['op']) {
            case 'record':
              state = recordHistoryChange(
                state,
                DocumentEnvelopeV1.fromJson(step['document']),
                coalesceKey: step['coalesceKey'] as String?,
                timestampMs: (step['timestampMs'] as int?) ?? 0,
                forceNewEntry: (step['forceNewEntry'] as bool?) ?? false,
              );
            case 'replacePresent':
              state = replaceHistoryPresent(
                state,
                DocumentEnvelopeV1.fromJson(step['document']),
              );
            case 'barrier':
              state = commitHistoryBarrier(state);
            case 'undo':
              state = undoHistory(state).state;
            case 'redo':
              state = redoHistory(state).state;
            case 'clear':
              state = clearDocumentHistory(state);
            case 'updateConfig':
              state = updateHistoryConfig(
                state,
                maxEntries: step['maxEntries'] as int?,
                coalesceMs: step['coalesceMs'] as int?,
              );
          }
          expect(serializeDocument(state.present.document), isNotEmpty);
        }
      }
    });
  });
}
