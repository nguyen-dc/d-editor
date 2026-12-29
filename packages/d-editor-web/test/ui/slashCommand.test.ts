import { describe, expect, it } from 'vitest';
import {
  SLASH_COMPONENT_OPTIONS,
  filterSlashOptions,
  parseSlashQuery,
  stepSlashHighlightIndex,
} from '../../src/ui/slashCommand.js';

describe('slash command helpers', () => {
  it('exposes all supported components in canonical order', () => {
    expect(SLASH_COMPONENT_OPTIONS.map((option) => option.kind)).toEqual([
      'heading1',
      'heading2',
      'heading3',
      'text',
      'image',
    ]);
  });

  it('parses slash queries and rejects non-slash or whitespace-containing text', () => {
    expect(parseSlashQuery('/')).toBe('');
    expect(parseSlashQuery('/h')).toBe('h');
    expect(parseSlashQuery('/H2')).toBe('h2');
    expect(parseSlashQuery('/img')).toBe('img');

    expect(parseSlashQuery('')).toBeNull();
    expect(parseSlashQuery('hello')).toBeNull();
    expect(parseSlashQuery('a/b')).toBeNull();
    expect(parseSlashQuery('/ ')).toBeNull();
    expect(parseSlashQuery('/heading 1')).toBeNull();
    expect(parseSlashQuery('/h\n')).toBeNull();
  });

  it('filters component options by label, short label, and keywords', () => {
    expect(filterSlashOptions('').map((o) => o.kind)).toEqual([
      'heading1',
      'heading2',
      'heading3',
      'text',
      'image',
    ]);
    expect(filterSlashOptions('h').map((o) => o.kind)).toEqual([
      'heading1',
      'heading2',
      'heading3',
      'text',
      'image',
    ]);
    expect(filterSlashOptions('head').map((o) => o.kind)).toEqual([
      'heading1',
      'heading2',
      'heading3',
    ]);
    expect(filterSlashOptions('h2').map((o) => o.kind)).toEqual(['heading2']);
    expect(filterSlashOptions('img').map((o) => o.kind)).toEqual(['image']);
    expect(filterSlashOptions('photo').map((o) => o.kind)).toEqual(['image']);
    expect(filterSlashOptions('plain').map((o) => o.kind)).toEqual(['text']);
    expect(filterSlashOptions('paragraph').map((o) => o.kind)).toEqual(['text']);
    expect(filterSlashOptions('zzz')).toEqual([]);
  });

  it('wraps highlight index forward and backward cleanly', () => {
    expect(stepSlashHighlightIndex(0, 5, 'next')).toBe(1);
    expect(stepSlashHighlightIndex(4, 5, 'next')).toBe(0);
    expect(stepSlashHighlightIndex(0, 5, 'previous')).toBe(4);
    expect(stepSlashHighlightIndex(2, 5, 'previous')).toBe(1);
    expect(stepSlashHighlightIndex(0, 1, 'next')).toBe(0);
    expect(stepSlashHighlightIndex(0, 1, 'previous')).toBe(0);
    expect(stepSlashHighlightIndex(99, 3, 'next')).toBe(1);
    expect(stepSlashHighlightIndex(0, 0, 'next')).toBe(0);
  });
});
