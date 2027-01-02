import type { Preview } from '@storybook/nextjs-vite';

const preview: Preview = {
  parameters: {
    layout: 'fullscreen',
    options: {
      storySort: {
        order: [
          'Start Here',
          ['Overview & Quick Start'],
          'Components',
          ['DEditor', 'DEditorViewer'],
          'Guides',
          [
            'Rich Text & Blocks',
            'Image Upload',
            'Feature Block',
            'Undo & Redo',
            'Clipboard & Paste',
            'Core API & Validation',
          ],
          'Spec Fixtures',
          ['Contract Sandbox'],
        ],
      },
    },
    controls: {
      expanded: true,
      sort: 'requiredFirst',
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
};

export default preview;
