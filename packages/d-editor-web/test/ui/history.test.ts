import { describe, expect, it } from 'vitest';
import {
  areHistoryStatusesEqual,
  getHistoryCoalesceKey,
  resolveHistoryBeforeInputAction,
  resolveHistoryShortcutAction,
} from '../../src/ui/index.js';

describe('Web UI history helpers', () => {
  it('resolves macOS and Windows/Linux undo & redo keyboard shortcuts', () => {
    expect(
      resolveHistoryShortcutAction({
        key: 'z',
        metaKey: true,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
      }),
    ).toBe('undo');

    expect(
      resolveHistoryShortcutAction({
        key: 'Z',
        metaKey: false,
        ctrlKey: true,
        shiftKey: false,
        altKey: false,
      }),
    ).toBe('undo');

    expect(
      resolveHistoryShortcutAction({
        key: 'z',
        metaKey: true,
        ctrlKey: false,
        shiftKey: true,
        altKey: false,
      }),
    ).toBe('redo');

    expect(
      resolveHistoryShortcutAction({
        key: 'Z',
        metaKey: false,
        ctrlKey: true,
        shiftKey: true,
        altKey: false,
      }),
    ).toBe('redo');

    expect(
      resolveHistoryShortcutAction({
        key: 'y',
        metaKey: false,
        ctrlKey: true,
        shiftKey: false,
        altKey: false,
      }),
    ).toBe('redo');

    // Cmd+Y on macOS (non-Ctrl) is not redo
    expect(
      resolveHistoryShortcutAction({
        key: 'y',
        metaKey: true,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
      }),
    ).toBeNull();

    // Ignored when IME composing or Alt is pressed
    expect(
      resolveHistoryShortcutAction({
        key: 'z',
        metaKey: true,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
        isComposing: true,
      }),
    ).toBeNull();

    expect(
      resolveHistoryShortcutAction({
        key: 'z',
        metaKey: true,
        ctrlKey: false,
        shiftKey: false,
        altKey: true,
      }),
    ).toBeNull();
  });

  it('resolves native browser beforeinput history events', () => {
    expect(resolveHistoryBeforeInputAction('historyUndo')).toBe('undo');
    expect(resolveHistoryBeforeInputAction('historyRedo')).toBe('redo');
    expect(resolveHistoryBeforeInputAction('insertText')).toBeNull();
    expect(resolveHistoryBeforeInputAction(null)).toBeNull();
  });

  it('formats coalesce keys and compares history status snapshots', () => {
    expect(getHistoryCoalesceKey('text', 'blk_001')).toBe('text:blk_001');
    expect(getHistoryCoalesceKey('image-alt', 'blk_002')).toBe(
      'image-alt:blk_002',
    );
    expect(getHistoryCoalesceKey('image-caption', 'blk_002')).toBe(
      'image-caption:blk_002',
    );
    expect(getHistoryCoalesceKey('paste-upload', 'blk_003')).toBe(
      'paste-upload:blk_003',
    );

    expect(
      areHistoryStatusesEqual(
        { canUndo: true, canRedo: false, undoDepth: 2, redoDepth: 0 },
        { canUndo: true, canRedo: false, undoDepth: 2, redoDepth: 0 },
      ),
    ).toBe(true);
    expect(
      areHistoryStatusesEqual(
        { canUndo: true, canRedo: false, undoDepth: 2, redoDepth: 0 },
        { canUndo: true, canRedo: true, undoDepth: 2, redoDepth: 1 },
      ),
    ).toBe(false);
  });
});
