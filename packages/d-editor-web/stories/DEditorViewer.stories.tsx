import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import {
  createEmptyDocument,
  parseDocument,
  type DocumentEnvelopeV1,
} from '../src/core/index.js';
import { DEditorViewer, type DEditorPadding } from '../src/ui/index.js';
import { JsonInspector } from './shared/JsonInspector.js';
import { marksForSubstrings } from './shared/markHelpers.js';
import {
  SAMPLE_LANDSCAPE_SVG_DATA_URI,
  SAMPLE_SUNSET_BANNER_SVG_DATA_URI,
} from './shared/mockMedia.js';
import {
  Badge,
  Callout,
  CodeBlock,
  StoryPage,
  StoryTabs,
  SurfaceCard,
} from './shared/StoryPrimitives.js';
import { STORY_COLORS } from './shared/storyStyles.js';

const ARTICLE_INTRO_TEXT =
  'DEditorViewer is a separate read-only component that renders semantic HTML (<article>, <h1>–<h3>, <p>, <figure>/<figcaption>) with zero editing inputs.';
const ARTICLE_CAPTION_TEXT =
  'Figure 1 — Captions support bold, italic, underline, and strikethrough marks.';

const ARTICLE_DOC: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_viewer_article',
  blocks: [
    {
      id: 'blk_1',
      type: 'heading',
      level: 1,
      text: 'Shipping SSR-Safe Documents with DEditorViewer',
    },
    {
      id: 'blk_2',
      type: 'text',
      text: ARTICLE_INTRO_TEXT,
      marks: marksForSubstrings(ARTICLE_INTRO_TEXT, [
        ['DEditorViewer', ['bold']],
        ['read-only', ['italic']],
        ['zero editing inputs', ['underline']],
      ]),
    },
    {
      id: 'blk_3',
      type: 'heading',
      level: 2,
      text: 'Rich Media & Accessible Captions',
    },
    {
      id: 'blk_4',
      type: 'image',
      src: SAMPLE_LANDSCAPE_SVG_DATA_URI,
      alt: 'Stylized mountain ridge under a clear blue sky',
      caption: ARTICLE_CAPTION_TEXT,
      captionMarks: marksForSubstrings(ARTICLE_CAPTION_TEXT, [
        ['Figure 1', ['bold']],
        ['bold', ['bold']],
        ['italic', ['italic']],
        ['underline', ['underline']],
        ['strikethrough', ['strikethrough']],
      ]),
    },
    {
      id: 'blk_5',
      type: 'heading',
      level: 3,
      text: 'Preserved Line Breaks',
    },
    {
      id: 'blk_6',
      type: 'text',
      text: 'Line one stays intact.\nLine two renders cleanly via white-space: pre-wrap.',
    },
  ],
});

const FALLBACK_INTRO_TEXT =
  'DEditorViewer validates every image src through isSafeImageSrc(). Empty sources and unsafe schemes such as javascript: render safe fallback boxes instead of broken or dangerous <img> tags.';

const FALLBACK_IMAGES_DOC: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_viewer_fallbacks',
  blocks: [
    {
      id: 'blk_1',
      type: 'heading',
      level: 2,
      text: 'Graceful Fallbacks & URL Scheme Safety',
    },
    {
      id: 'blk_2',
      type: 'text',
      text: FALLBACK_INTRO_TEXT,
      marks: marksForSubstrings(FALLBACK_INTRO_TEXT, [
        ['isSafeImageSrc()', ['bold']],
      ]),
    },
    {
      id: 'blk_3',
      type: 'image',
      src: '',
      alt: 'Architecture diagram pending upload',
      caption: 'Empty src with descriptive alt fallback.',
    },
    {
      id: 'blk_4',
      type: 'image',
      src: 'javascript:alert(1)',
      alt: 'Blocked unsafe URI scheme',
      caption: 'Unsafe javascript: scheme is stripped automatically.',
    },
  ],
});

const FEATURE_COVER_VIEWER_DOC: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_viewer_feature_cover',
  blocks: [
    {
      id: 'blk_1',
      type: 'feature',
      src: SAMPLE_SUNSET_BANNER_SVG_DATA_URI,
      alt: 'Full-bleed twilight cover panorama',
      caption: 'Cover — Feature blocks default to full-bleed width with 0px radius.',
      captionMarks: [
        { start: 0, end: 5, styles: ['bold'] },
        { start: 34, end: 44, styles: ['italic'] },
      ],
    },
    {
      id: 'blk_2',
      type: 'heading',
      level: 1,
      text: 'Published Story with Full-Bleed Feature',
    },
    {
      id: 'blk_3',
      type: 'text',
      text: 'DEditorViewer has no enableFeature setting — it faithfully renders any populated Feature block as clean semantic HTML and automatically skips empty unfilled Feature slots.',
    },
    {
      id: 'blk_4',
      type: 'image',
      src: SAMPLE_LANDSCAPE_SVG_DATA_URI,
      alt: 'Standard inline landscape photo',
      caption: 'Regular Image block uses default padded width and 8px rounded corners.',
    },
  ],
});

const EMPTY_FEATURE_VIEWER_DOC: DocumentEnvelopeV1 = parseDocument({
  schemaVersion: 1,
  id: 'doc_viewer_empty_feature',
  blocks: [
    {
      id: 'blk_1',
      type: 'feature',
      src: '',
      alt: '',
    },
    {
      id: 'blk_2',
      type: 'heading',
      level: 1,
      text: 'Draft Published Without Uploading a Cover',
    },
    {
      id: 'blk_3',
      type: 'text',
      text: 'Notice there is no empty placeholder box above this heading — DEditorViewer skips unfilled Feature blocks cleanly while keeping the document schema intact.',
    },
  ],
});

type ViewerPaddingPreset = 'default' | 'none' | 'fixed' | 'custom-responsive';

function resolveViewerPadding(
  preset: ViewerPaddingPreset,
): DEditorPadding | undefined {
  switch (preset) {
    case 'default':
      return undefined;
    case 'none':
      return 0;
    case 'fixed':
      return { block: 20, inline: 36 };
    case 'custom-responsive':
      return {
        compact: { block: 12, inline: 28 },
        medium: { block: 20, inline: 36 },
        wide: { block: 32, inline: 56 },
        extraWide: { block: 48, inline: 120 },
      };
  }
}

interface DEditorViewerStoryArgs {
  readonly document: DocumentEnvelopeV1;
  readonly storyTitle: string;
  readonly storyDescription: string;
  readonly emptyMessage: string;
  readonly paddingPreset: ViewerPaddingPreset;
  readonly className: string;
  readonly showDomAudit: boolean;
}

interface DomAuditResult {
  readonly interactiveControls: number;
  readonly semanticHeadings: number;
  readonly paragraphs: number;
  readonly figures: number;
}

function DEditorViewerShowcase(args: DEditorViewerStoryArgs): ReactElement {
  const viewerContainerRef = useRef<HTMLDivElement | null>(null);
  const [audit, setAudit] = useState<DomAuditResult>({
    interactiveControls: 0,
    semanticHeadings: 0,
    paragraphs: 0,
    figures: 0,
  });

  useEffect(() => {
    const root = viewerContainerRef.current;
    if (!root) {
      return;
    }
    const interactiveControls = root.querySelectorAll(
      'input, textarea, select, button, [contenteditable="true"]',
    ).length;
    const semanticHeadings = root.querySelectorAll('h1, h2, h3').length;
    const paragraphs = root.querySelectorAll('p').length;
    const figures = root.querySelectorAll('figure').length;
    setAudit({ interactiveControls, semanticHeadings, paragraphs, figures });
  }, [args.document, args.emptyMessage, args.className]);

  const resolvedPadding = resolveViewerPadding(args.paddingPreset);
  const paddingSnippetLine =
    args.paddingPreset === 'none'
      ? '\n      padding={0}'
      : args.paddingPreset === 'fixed'
        ? '\n      padding={{ block: 20, inline: 36 }}'
        : args.paddingPreset === 'custom-responsive'
          ? '\n      padding={{ compact: { block: 12, inline: 28 }, medium: { block: 20, inline: 36 }, wide: { block: 32, inline: 56 }, extraWide: { block: 48, inline: 120 } }}'
          : '';

  const codeSnippet = `import { deserializeDocument } from '@nguyendc/d-editor/core';
import { DEditorViewer } from '@nguyendc/d-editor/ui';

export default async function PublishedPost({ rawJson }: { rawJson: string }) {
  const doc = deserializeDocument(rawJson);

  return (
    <DEditorViewer
      document={doc}${paddingSnippetLine}${args.emptyMessage ? `\n      emptyMessage=${JSON.stringify(args.emptyMessage)}` : ''}${args.className ? `\n      className=${JSON.stringify(args.className)}` : ''}
    />
  );
}`;

  const customCssSnippet = `.d-editorial-viewer {
  font-family: Georgia, "Times New Roman", serif;
  color: #1c1917;
  background: #fffdf9;
  border: 1px solid #e7dfd1;
  border-radius: 14px;
  --d-editor-padding-block: 32px;
  --d-editor-padding-inline: 36px;
  line-height: 1.7;
}`;

  return (
    <StoryPage
      eyebrow="Components · Read-Only Viewer"
      title={args.storyTitle}
      description={args.storyDescription}
      badges={[
        { label: "import { DEditorViewer } from '@nguyendc/d-editor/ui'", tone: 'accent' },
        { label: 'SSR & RSC Safe', tone: 'success' },
        ...(args.showDomAudit
          ? [
              {
                label: `Editing controls in DOM: ${audit.interactiveControls}`,
                tone: audit.interactiveControls === 0 ? ('success' as const) : ('danger' as const),
              },
            ]
          : []),
      ]}
    >
      <div className="d-story-split">
        <SurfaceCard
          title="Rendered DEditorViewer Output"
          subtitle="Dedicated read-only semantic HTML output — zero editing controls or browser globals during SSR."
          actions={
            args.showDomAudit ? (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <Badge tone="neutral">h1–h3: {audit.semanticHeadings}</Badge>
                <Badge tone="neutral">p: {audit.paragraphs}</Badge>
                <Badge tone="neutral">figure: {audit.figures}</Badge>
                <Badge tone={audit.interactiveControls === 0 ? 'success' : 'danger'}>
                  controls: {audit.interactiveControls}
                </Badge>
              </div>
            ) : null
          }
        >
          <div
            ref={viewerContainerRef}
            style={
              args.className
                ? undefined
                : {
                    borderRadius: '10px',
                    border: `1px solid ${STORY_COLORS.border}`,
                    backgroundColor: '#ffffff',
                  }
            }
          >
            <DEditorViewer
              document={args.document}
              {...(resolvedPadding !== undefined ? { padding: resolvedPadding } : {})}
              {...(args.emptyMessage.length > 0 ? { emptyMessage: args.emptyMessage } : {})}
              {...(args.className.length > 0 ? { className: args.className } : {})}
            />
          </div>
        </SurfaceCard>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 }}>
          <SurfaceCard title="Usage & Document Payload">
            <StoryTabs
              ariaLabel="Viewer code and JSON tabs"
              tabs={[
                {
                  id: 'rsc',
                  label: 'Next.js / React Code',
                  content: <CodeBlock label="PublishedPost.tsx" language="tsx" code={codeSnippet} />,
                },
                ...(args.className
                  ? [
                      {
                        id: 'css',
                        label: 'Custom CSS',
                        content: <CodeBlock label="editorial.css" language="css" code={customCssSnippet} />,
                      },
                    ]
                  : []),
                {
                  id: 'json',
                  label: 'Input JSON',
                  content: <JsonInspector document={args.document} />,
                },
              ]}
            />
          </SurfaceCard>

          <Callout tone="info" title="Why a separate DEditorViewer component?">
            Instead of passing a <code className="d-story-code-inline">readOnly</code> flag into a heavy editor bundle, <code className="d-story-code-inline">DEditorViewer</code> renders clean semantic tags (<code className="d-story-code-inline">&lt;article&gt;</code>, <code className="d-story-code-inline">&lt;h1&gt;</code>–<code className="d-story-code-inline">&lt;h3&gt;</code>, <code className="d-story-code-inline">&lt;p&gt;</code>, <code className="d-story-code-inline">&lt;figure&gt;</code>) and works seamlessly inside Server Components and SSR HTML responses.
          </Callout>
        </div>
      </div>
    </StoryPage>
  );
}

const meta: Meta<typeof DEditorViewerShowcase> = {
  title: 'Components/DEditorViewer',
  component: DEditorViewerShowcase,
  parameters: {
    layout: 'fullscreen',
  },
  argTypes: {
    document: { table: { disable: true } },
    storyTitle: { table: { disable: true } },
    storyDescription: { table: { disable: true } },
    emptyMessage: {
      control: 'text',
      description: 'Optional fallback text rendered when document.blocks is empty',
    },
    paddingPreset: {
      control: 'select',
      options: ['default', 'none', 'fixed', 'custom-responsive'],
      description:
        'padding — container-width responsive outer padding preset (default: compact <640px, medium 640px, wide 960px, extraWide 1300px)',
    },
    className: {
      control: 'select',
      options: ['', 'd-editorial-viewer', 'd-modern-viewer'],
      description: 'Optional CSS class applied to the <article> root element',
    },
    showDomAudit: {
      control: 'boolean',
      description: 'Display live DOM audit proving zero interactive editing controls are rendered',
    },
  },
  args: {
    document: ARTICLE_DOC,
    storyTitle: 'DEditorViewer — Read-Only Article Renderer',
    storyDescription:
      'Renders completed d-editor documents as clean, accessible semantic HTML with zero editing controls.',
    emptyMessage: 'Nothing published yet.',
    paddingPreset: 'default',
    className: '',
    showDomAudit: true,
  },
};

export default meta;

type Story = StoryObj<typeof DEditorViewerShowcase>;

export const ArticleView: Story = {};

export const EmptyState: Story = {
  args: {
    document: createEmptyDocument('doc_empty_viewer'),
    storyTitle: 'DEditorViewer — Empty Document Fallback',
    storyDescription:
      'Edit the emptyMessage Control below to customize what readers see when a document has zero blocks (clear it to render an empty <article>).',
    emptyMessage: 'No content has been added to this post yet.',
  },
};

export const SafeImageFallbacks: Story = {
  args: {
    document: FALLBACK_IMAGES_DOC,
    storyTitle: 'DEditorViewer — Empty & Unsafe Image Fallbacks',
    storyDescription:
      'Demonstrates how DEditorViewer guards against empty image URLs and unsafe URI schemes like javascript: using isSafeImageSrc().',
  },
};

export const CustomTypography: Story = {
  args: {
    document: ARTICLE_DOC,
    storyTitle: 'DEditorViewer — Custom Editorial Typography',
    storyDescription:
      'Pass a className to apply your own serif or design-system typography on top of DEditorViewer semantic HTML.',
    className: 'd-editorial-viewer',
  },
};

export const FeatureCoverView: Story = {
  args: {
    document: FEATURE_COVER_VIEWER_DOC,
    storyTitle: 'DEditorViewer — Full-Bleed Feature Cover',
    storyDescription:
      'Renders a populated Feature block edge-to-edge by default alongside standard padded blocks, with zero editing controls and zero dependency on enableFeature.',
  },
};

export const EmptyFeatureSkipped: Story = {
  args: {
    document: EMPTY_FEATURE_VIEWER_DOC,
    storyTitle: 'DEditorViewer — Empty Feature Block Skipped',
    storyDescription:
      'When an editor auto-seeds an empty Feature block and the author publishes without uploading a cover, DEditorViewer omits the empty slot cleanly (inspect Input JSON to see the empty feature block).',
  },
};
