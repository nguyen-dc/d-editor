import { addons } from 'storybook/manager-api';
import { create } from 'storybook/theming/create';

const dEditorTheme = create({
  base: 'light',
  brandTitle: '@nguyendc/d-editor',
  brandTarget: '_self',

  colorPrimary: '#0f172a',
  colorSecondary: '#2563eb',

  appBg: '#f8fafc',
  appContentBg: '#ffffff',
  appPreviewBg: '#f8fafc',
  appBorderColor: '#e2e8f0',
  appBorderRadius: 8,

  fontBase:
    'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  fontCode:
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',

  textColor: '#0f172a',
  textInverseColor: '#ffffff',
  textMutedColor: '#475569',

  barTextColor: '#475569',
  barSelectedColor: '#2563eb',
  barHoverColor: '#0f172a',
  barBg: '#ffffff',

  inputBg: '#ffffff',
  inputBorder: '#cbd5e1',
  inputTextColor: '#0f172a',
  inputBorderRadius: 6,
});

addons.setConfig({
  theme: dEditorTheme,
  sidebar: {
    showRoots: true,
  },
});
