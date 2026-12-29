import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/nextjs-vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const monorepoRoot = path.resolve(__dirname, '../../..');

const config: StorybookConfig = {
  stories: ['../stories/**/*.stories.@(ts|tsx)'],
  storySorts: [
    {
      order: [
        'Start Here',
        ['Overview & Quick Start'],
        'Components',
        ['DEditor', 'DEditorViewer'],
        'Guides',
        [
          'Rich Text & Blocks',
          'Image Upload',
          'Undo & Redo',
          'Clipboard & Paste',
          'Core API & Validation',
        ],
        'Spec Fixtures',
        ['Contract Sandbox'],
        'Flutter',
        ['Widgetbook Playground'],
      ],
    },
  ],
  framework: {
    name: '@storybook/nextjs-vite',
    options: {},
  },
  async viteFinal(viteConfig) {
    const existingAllow = viteConfig.server?.fs?.allow ?? [];
    return {
      ...viteConfig,
      server: {
        ...viteConfig.server,
        fs: {
          ...viteConfig.server?.fs,
          allow: [...existingAllow, monorepoRoot],
        },
      },
    };
  },
};

export default config;
