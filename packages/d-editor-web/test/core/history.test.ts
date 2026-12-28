import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HISTORY_COALESCE_MS,
  DEFAULT_HISTORY_MAX_ENTRIES,
  DocumentValidationError,
  areDocumentsEqual,
  canRedoHistory,
  canUndoHistory,
  clearDocumentHistory,
  commitHistoryBarrier,
  convertTextBlock,
  createDocumentHistory,
  createEmptyDocument,
  createHeadingBlock,
  createImageBlock,
  createTextBlock,
  getHistoryStatus,
  insertBlock,
  parseDocument,
  recordHistoryChange,
  redoHistory,
  removeBlock,
  replaceHistoryPresent,
  serializeDocument,
  undoHistory,
  updateHistoryConfig,
  updateTextBlockContent,
} from '../../src/core/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const historyFixturesPath = path.resolve(
  __dirname,
  '../../../../spec/fixtures/history/cases.v1.json',
);

describe('pure core document history', () => {
  it('initializes with empty stacks, defaults, and validates config', () => {
    const doc = insertBlock(
      createEmptyDocument('doc_h1'),
      createTextBlock('blk_001', 'Start'),
    );
    const state = createDocumentHistory(doc);

    expect(state.maxEntries).toBe(DEFAULT_HISTORY_MAX_ENTRIES);
    expect(state.coalesceMs).toBe(DEFAULT_HISTORY_COALESCE_MS);
    expect(canUndoHistory(state)).toBe(false);
    expect(canRedoHistory(state)).toBe(false);
    expect(getHistoryStatus(state)).toEqual({
      canUndo: false,
      canRedo: false,
      undoDepth: 0,
      redoDepth: 0,
    });

    expect(() => createDocumentHistory(doc, { maxEntries: 0 })).toThrow(
      DocumentValidationError,
    );
    expect(() => createDocumentHistory(doc, { coalesceMs: -1 })).toThrow(
      DocumentValidationError,
    );
    expect(() =>
      createDocumentHistory(doc, {
        selection: { blockId: '', field: 'text', caretOffset: 0 },
      }),
    ).toThrow(DocumentValidationError);
    expect(() =>
      createDocumentHistory(doc, {
        selection: { blockId: 'blk_001', field: 'text', caretOffset: -1 },
      }),
    ).toThrow(DocumentValidationError);
  });

  it('compares documents structurally including optional image caption normalization', () => {
    const a = insertBlock(
      createEmptyDocument('doc_eq'),
      createImageBlock('blk_001', 'https://cdn.example.com/a.png', 'Alt', ''),
    );
    const b = insertBlock(
      createEmptyDocument('doc_eq'),
      createImageBlock('blk_001', 'https://cdn.example.com/a.png', 'Alt'),
    );
    const c = insertBlock(
      createEmptyDocument('doc_eq'),
      createImageBlock('blk_001', 'https://cdn.example.com/a.png', 'Alt', 'Cap'),
    );

    expect(areDocumentsEqual(a, b)).toBe(true);
    expect(areDocumentsEqual(a, c)).toBe(false);
  });

  it('records changes, ignores no-ops without clearing redo, and truncates redo on new edits', () => {
    const doc0 = insertBlock(
      createEmptyDocument('doc_branch'),
      createTextBlock('blk_001', 'One'),
    );
    const doc1 = updateTextBlockContent(doc0, 'blk_001', 'Two');
    const doc2 = convertTextBlock(doc1, 'blk_001', 'heading1');
    const doc3 = updateTextBlockContent(doc1, 'blk_001', 'Branch');

    let state = createDocumentHistory(doc0);
    state = recordHistoryChange(state, doc1, { timestampMs: 100 });
    state = recordHistoryChange(state, doc2, { timestampMs: 200 });
    expect(getHistoryStatus(state)).toEqual({
      canUndo: true,
      canRedo: false,
      undoDepth: 2,
      redoDepth: 0,
    });

    const undone = undoHistory(state);
    expect(undone.changed).toBe(true);
    expect(areDocumentsEqual(undone.document, doc1)).toBe(true);
    expect(getHistoryStatus(undone.state)).toEqual({
      canUndo: true,
      canRedo: true,
      undoDepth: 1,
      redoDepth: 1,
    });

    // Recording identical doc1 must be a no-op and preserve redo stack
    const afterNoop = recordHistoryChange(undone.state, parseDocument(doc1), {
      timestampMs: 250,
    });
    expect(afterNoop).toBe(undone.state);
    expect(canRedoHistory(afterNoop)).toBe(true);

    // Diverging edit truncates redo stack
    const branched = recordHistoryChange(afterNoop, doc3, { timestampMs: 300 });
    expect(canRedoHistory(branched)).toBe(false);
    expect(getHistoryStatus(branched).undoDepth).toBe(2);
    expect(areDocumentsEqual(branched.present.document, doc3)).toBe(true);
  });

  it('coalesces typing within coalesceMs without overwriting baseline and splits on barrier or key change', () => {
    const doc0 = insertBlock(
      createEmptyDocument('doc_coal'),
      createTextBlock('blk_001', ''),
    );
    const docA = updateTextBlockContent(doc0, 'blk_001', 'a');
    const docAb = updateTextBlockContent(doc0, 'blk_001', 'ab');
    const docAbc = updateTextBlockContent(doc0, 'blk_001', 'abc');
    const docAbcd = updateTextBlockContent(doc0, 'blk_001', 'abcd');
    const docAbcde = updateTextBlockContent(doc0, 'blk_001', 'abcde');

    let state = createDocumentHistory(doc0, { coalesceMs: 500 });
    // First edit always pushes baseline onto past
    state = recordHistoryChange(state, docA, {
      coalesceKey: 'text:blk_001',
      timestampMs: 1000,
      selectionBefore: { blockId: 'blk_001', field: 'text', caretOffset: 0 },
      selectionAfter: { blockId: 'blk_001', field: 'text', caretOffset: 1 },
    });
    expect(state.past.length).toBe(1);

    // Within 500ms window: coalesces into present
    state = recordHistoryChange(state, docAb, {
      coalesceKey: 'text:blk_001',
      timestampMs: 1300,
      selectionBefore: { blockId: 'blk_001', field: 'text', caretOffset: 1 },
      selectionAfter: { blockId: 'blk_001', field: 'text', caretOffset: 2 },
    });
    expect(state.past.length).toBe(1);

    // Barrier seals present -> next edit starts a new entry even within 500ms
    state = commitHistoryBarrier(state);
    state = recordHistoryChange(state, docAbc, {
      coalesceKey: 'text:blk_001',
      timestampMs: 1400,
      selectionBefore: { blockId: 'blk_001', field: 'text', caretOffset: 2 },
      selectionAfter: { blockId: 'blk_001', field: 'text', caretOffset: 3 },
    });
    expect(state.past.length).toBe(2);

    // Beyond 500ms window -> starts a new entry
    state = recordHistoryChange(state, docAbcd, {
      coalesceKey: 'text:blk_001',
      timestampMs: 1901,
      selectionBefore: { blockId: 'blk_001', field: 'text', caretOffset: 3 },
      selectionAfter: { blockId: 'blk_001', field: 'text', caretOffset: 4 },
    });
    expect(state.past.length).toBe(3);

    // forceNewEntry -> starts a new entry even within window
    state = recordHistoryChange(state, docAbcde, {
      coalesceKey: 'text:blk_001',
      timestampMs: 1950,
      forceNewEntry: true,
      selectionBefore: { blockId: 'blk_001', field: 'text', caretOffset: 4 },
      selectionAfter: { blockId: 'blk_001', field: 'text', caretOffset: 5 },
    });
    expect(state.past.length).toBe(4);

    // Undo all the way back restores original pre-burst caret (0) on baseline
    let current = state;
    while (canUndoHistory(current)) {
      current = undoHistory(current).state;
    }
    expect(areDocumentsEqual(current.present.document, doc0)).toBe(true);
    expect(current.present.selection).toEqual({
      blockId: 'blk_001',
      field: 'text',
      caretOffset: 0,
    });
  });

  it('caps past entries at maxEntries and supports updateHistoryConfig, replaceHistoryPresent, and clearDocumentHistory', () => {
    const base = insertBlock(
      createEmptyDocument('doc_cap'),
      createHeadingBlock('blk_001', 1, 'v0'),
    );
    let state = createDocumentHistory(base, { maxEntries: 2, coalesceMs: 0 });
    state = recordHistoryChange(
      state,
      updateTextBlockContent(base, 'blk_001', 'v1'),
      { timestampMs: 1 },
    );
    state = recordHistoryChange(
      state,
      updateTextBlockContent(base, 'blk_001', 'v2'),
      { timestampMs: 2 },
    );
    state = recordHistoryChange(
      state,
      updateTextBlockContent(base, 'blk_001', 'v3'),
      { timestampMs: 3 },
    );

    expect(state.past.length).toBe(2);
    expect((state.past[0]!.document.blocks[0] as { text: string }).text).toBe('v1');

    // Amending present keeps past intact
    state = replaceHistoryPresent(
      state,
      updateTextBlockContent(base, 'blk_001', 'v3-amended'),
      { coalesceKey: null },
    );
    expect(state.past.length).toBe(2);
    expect((state.present.document.blocks[0] as { text: string }).text).toBe(
      'v3-amended',
    );

    // Shrinking maxEntries trims oldest past entry
    state = updateHistoryConfig(state, { maxEntries: 1 });
    expect(state.past.length).toBe(1);
    expect((state.past[0]!.document.blocks[0] as { text: string }).text).toBe('v2');

    // Undo & redo boundary checks
    const u1 = undoHistory(state);
    expect(u1.changed).toBe(true);
    const u2 = undoHistory(u1.state);
    expect(u2.changed).toBe(false);
    const r1 = redoHistory(u2.state);
    expect(r1.changed).toBe(true);
    const r2 = redoHistory(r1.state);
    expect(r2.changed).toBe(false);

    // Clear resets past & future
    const cleared = clearDocumentHistory(r1.state, {
      document: removeBlock(r1.document, 'blk_001'),
    });
    expect(canUndoHistory(cleared)).toBe(false);
    expect(canRedoHistory(cleared)).toBe(false);
    expect(cleared.present.document.blocks).toHaveLength(0);
  });

  it('executes every shared spec/fixtures/history/cases.v1.json case cleanly', () => {
    const raw = JSON.parse(readFileSync(historyFixturesPath, 'utf8')) as {
      cases: Array<{
        name: string;
        initialDocument: unknown;
        maxEntries?: number;
        coalesceMs?: number;
        initialSelection?: {
          blockId: string | null;
          field: 'text' | 'alt' | 'caption' | 'block' | null;
          caretOffset: number | null;
        } | null;
        steps: Array<Record<string, unknown>>;
      }>;
    };

    expect(raw.cases.length).toBeGreaterThanOrEqual(5);
    for (const item of raw.cases) {
      let state = createDocumentHistory(parseDocument(item.initialDocument), {
        ...(item.maxEntries !== undefined ? { maxEntries: item.maxEntries } : {}),
        ...(item.coalesceMs !== undefined ? { coalesceMs: item.coalesceMs } : {}),
        selection: item.initialSelection ?? null,
      });

      for (const step of item.steps) {
        switch (step['op']) {
          case 'record':
            state = recordHistoryChange(state, parseDocument(step['document']), {
              coalesceKey: (step['coalesceKey'] as string | null | undefined) ?? null,
              timestampMs: (step['timestampMs'] as number | undefined) ?? 0,
              forceNewEntry: (step['forceNewEntry'] as boolean | undefined) ?? false,
            });
            break;
          case 'replacePresent':
            state = replaceHistoryPresent(state, parseDocument(step['document']));
            break;
          case 'barrier':
            state = commitHistoryBarrier(state);
            break;
          case 'undo':
            state = undoHistory(state).state;
            break;
          case 'redo':
            state = redoHistory(state).state;
            break;
          case 'clear':
            state = clearDocumentHistory(state);
            break;
          case 'updateConfig':
            state = updateHistoryConfig(state, {
              ...(step['maxEntries'] !== undefined
                ? { maxEntries: step['maxEntries'] as number }
                : {}),
              ...(step['coalesceMs'] !== undefined
                ? { coalesceMs: step['coalesceMs'] as number }
                : {}),
            });
            break;
        }
        expect(() => serializeDocument(state.present.document)).not.toThrow();
      }
    }
  });
});
