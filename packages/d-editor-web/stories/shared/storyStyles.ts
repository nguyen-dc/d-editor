import type { CSSProperties } from 'react';

export const STORY_FONT_SANS =
  'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

export const STORY_FONT_MONO =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';

export const STORY_COLORS = {
  pageBg: '#f8fafc',
  surface: '#ffffff',
  surfaceMuted: '#f1f5f9',
  border: '#e2e8f0',
  borderStrong: '#cbd5e1',
  text: '#0f172a',
  textSecondary: '#475569',
  textMuted: '#64748b',
  accent: '#2563eb',
  accentSoft: '#eff6ff',
  accentBorder: '#bfdbfe',
  accentText: '#1d4ed8',
  successBg: '#ecfdf5',
  successBorder: '#a7f3d0',
  successText: '#065f46',
  warningBg: '#fffbeb',
  warningBorder: '#fde68a',
  warningText: '#92400e',
  dangerBg: '#fef2f2',
  dangerBorder: '#fecaca',
  dangerText: '#991b1b',
  codeBg: '#0f172a',
  codeBgDeep: '#020617',
  codeBorder: '#1e293b',
  codeText: '#e2e8f0',
  codeMuted: '#94a3b8',
} as const;

export const STORY_BASE_CSS = `
.d-story-page {
  min-block-size: 100dvh;
  background: ${STORY_COLORS.pageBg};
  color: ${STORY_COLORS.text};
  font-family: ${STORY_FONT_SANS};
  line-height: 1.5;
  box-sizing: border-box;
}

.d-story-page *,
.d-story-page *::before,
.d-story-page *::after {
  box-sizing: border-box;
}

.d-story-container {
  max-inline-size: 1320px;
  margin-inline: auto;
  padding: clamp(16px, 2.5vw, 28px);
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.d-story-split {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(320px, 0.9fr);
  gap: 20px;
  align-items: start;
}

.d-story-split-even {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
  align-items: start;
}

.d-story-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 14px;
}

@media (max-width: 960px) {
  .d-story-split,
  .d-story-split-even {
    grid-template-columns: minmax(0, 1fr);
  }
}

.d-story-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-block-size: 32px;
  padding: 6px 12px;
  border-radius: 7px;
  border: 1px solid ${STORY_COLORS.borderStrong};
  background: ${STORY_COLORS.surface};
  color: ${STORY_COLORS.text};
  font-family: ${STORY_FONT_SANS};
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.2;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
}

.d-story-btn:hover:not(:disabled) {
  background: ${STORY_COLORS.surfaceMuted};
  border-color: #94a3b8;
}

.d-story-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.d-story-btn:focus-visible,
.d-story-tab:focus-visible,
.d-story-input:focus-visible {
  outline: 2px solid ${STORY_COLORS.accent};
  outline-offset: 2px;
}

.d-story-btn-primary {
  background: ${STORY_COLORS.text};
  border-color: ${STORY_COLORS.text};
  color: #ffffff;
}

.d-story-btn-primary:hover:not(:disabled) {
  background: #1e293b;
  border-color: #1e293b;
}

.d-story-btn-accent {
  background: ${STORY_COLORS.accent};
  border-color: ${STORY_COLORS.accent};
  color: #ffffff;
}

.d-story-btn-accent:hover:not(:disabled) {
  background: #1d4ed8;
  border-color: #1d4ed8;
}

.d-story-btn-dark {
  background: #1e293b;
  border-color: #334155;
  color: #f8fafc;
}

.d-story-btn-dark:hover:not(:disabled) {
  background: #334155;
  border-color: #475569;
}

.d-story-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-block-size: 34px;
  padding: 6px 12px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: ${STORY_COLORS.textSecondary};
  font-family: ${STORY_FONT_SANS};
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.d-story-tab[aria-selected="true"] {
  color: ${STORY_COLORS.accentText};
  border-bottom-color: ${STORY_COLORS.accent};
}

.d-story-tab:hover:not([aria-selected="true"]) {
  color: ${STORY_COLORS.text};
}

.d-story-kbd {
  display: inline-block;
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid ${STORY_COLORS.borderStrong};
  border-bottom-width: 2px;
  background: ${STORY_COLORS.surface};
  color: ${STORY_COLORS.text};
  font-family: ${STORY_FONT_MONO};
  font-size: 11px;
  font-weight: 600;
  line-height: 1.3;
}

.d-story-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.d-story-table th,
.d-story-table td {
  padding: 10px 12px;
  text-align: left;
  border-bottom: 1px solid ${STORY_COLORS.border};
  vertical-align: top;
}

.d-story-table th {
  font-size: 11.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: ${STORY_COLORS.textMuted};
  background: ${STORY_COLORS.pageBg};
}

.d-story-table tbody tr:last-child td {
  border-bottom: none;
}

.d-story-code-inline {
  padding: 1px 6px;
  border-radius: 4px;
  background: ${STORY_COLORS.surfaceMuted};
  border: 1px solid ${STORY_COLORS.border};
  font-family: ${STORY_FONT_MONO};
  font-size: 0.88em;
  color: #0f172a;
  white-space: nowrap;
}

/* Custom styling demo classes for DEditor & DEditorViewer */
.d-editorial-editor {
  background: #fffdf9;
  border: 1px solid #e7dfd1;
  border-radius: 14px;
  --d-editor-padding-block: 28px;
  --d-editor-padding-inline: 36px;
  box-shadow: 0 1px 3px rgb(15 23 42 / 0.05);
}

.d-editorial-viewer {
  font-family: Georgia, "Times New Roman", serif;
  color: #1c1917;
  background: #fffdf9;
  border: 1px solid #e7dfd1;
  border-radius: 14px;
  --d-editor-padding-block: 32px;
  --d-editor-padding-inline: 36px;
  line-height: 1.7;
}

.d-editorial-viewer h1,
.d-editorial-viewer h2,
.d-editorial-viewer h3 {
  letter-spacing: -0.02em;
  color: #0c0a09;
}

.d-modern-viewer {
  font-family: ${STORY_FONT_SANS};
  background: #ffffff;
  border: 1px solid ${STORY_COLORS.border};
  border-radius: 14px;
  --d-editor-padding-block: 28px;
  --d-editor-padding-inline: 32px;
}
`;

export const EDITOR_CANVAS_STYLE: CSSProperties = {
  padding: '20px 24px',
  borderRadius: '10px',
  backgroundColor: STORY_COLORS.surface,
  border: `1px solid ${STORY_COLORS.border}`,
  minWidth: 0,
};
