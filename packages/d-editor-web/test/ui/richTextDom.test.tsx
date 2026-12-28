import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  renderMarksToEditableHtml,
  renderReadOnlySegments,
  resolveInlineFormatBeforeInput,
  resolveInlineFormatShortcut,
} from '../../src/ui/index.js';

describe('richTextDom helpers', () => {
  it('renders canonical editable HTML including trailing newline sentinel', () => {
    expect(renderMarksToEditableHtml('', [])).toBe('');
    expect(
      renderMarksToEditableHtml('Bold & italic\n', [
        { start: 0, end: 4, styles: ['bold'] },
        { start: 7, end: 13, styles: ['italic', 'underline'] },
      ]),
    ).toBe(
      '<strong>Bold</strong> &amp; <em><u>italic</u></em><br><br data-d-editor-sentinel="true">',
    );
  });

  it('renders semantic read-only React spans with nested strong/em/u/s', () => {
    const html = renderToStaticMarkup(
      <p>
        {renderReadOnlySegments('A B C D', [
          { start: 0, end: 1, styles: ['bold'] },
          { start: 2, end: 3, styles: ['italic'] },
          { start: 4, end: 5, styles: ['underline'] },
          { start: 6, end: 7, styles: ['strikethrough'] },
        ])}
      </p>,
    );
    expect(html).toContain('<strong>A</strong>');
    expect(html).toContain('<em>B</em>');
    expect(html).toContain('<u>C</u>');
    expect(html).toContain('<s>D</s>');
  });

  it('resolves keyboard shortcuts and beforeinput formatting intents', () => {
    expect(
      resolveInlineFormatShortcut({
        key: 'b',
        metaKey: true,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
      }),
    ).toBe('bold');
    expect(
      resolveInlineFormatShortcut({
        key: 'I',
        metaKey: false,
        ctrlKey: true,
        shiftKey: false,
        altKey: false,
      }),
    ).toBe('italic');
    expect(
      resolveInlineFormatShortcut({
        key: 'u',
        metaKey: true,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
      }),
    ).toBe('underline');
    expect(
      resolveInlineFormatShortcut({
        key: 'x',
        metaKey: true,
        ctrlKey: false,
        shiftKey: true,
        altKey: false,
      }),
    ).toBe('strikethrough');
    expect(
      resolveInlineFormatShortcut({
        key: 'x',
        metaKey: true,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
      }),
    ).toBeNull();

    expect(resolveInlineFormatBeforeInput('formatBold')).toBe('bold');
    expect(resolveInlineFormatBeforeInput('formatItalic')).toBe('italic');
    expect(resolveInlineFormatBeforeInput('formatUnderline')).toBe('underline');
    expect(resolveInlineFormatBeforeInput('formatStrikeThrough')).toBe(
      'strikethrough',
    );
    expect(resolveInlineFormatBeforeInput('insertText')).toBeNull();
  });
});
