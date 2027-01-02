import { useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import {
  DocumentValidationError,
  createEmptyDocument,
  deserializeDocument,
  findFeatureBlock,
  getEffectiveImageWidth,
  parseDocument,
  serializeDocument,
  updateImageBlock,
  type DocumentEnvelopeV1,
  type HistoryStatus,
} from '../src/core/index.js';
import {
  DEditor,
  DEditorViewer,
  isSafeImageSrc,
  type DEditorHandle,
} from '../src/ui/index.js';
import { JsonInspector } from './shared/JsonInspector.js';
import { marksForSubstrings } from './shared/markHelpers.js';
import {
  SAMPLE_LANDSCAPE_SVG_DATA_URI,
  SAMPLE_SUNSET_BANNER_SVG_DATA_URI,
  createSimulatedImageConfig,
} from './shared/mockMedia.js';
import {
  Badge,
  Callout,
  CodeBlock,
  EventLogPanel,
  StoryPage,
  StoryTabs,
  SurfaceCard,
  formatEventTime,
  type EventLogEntry,
} from './shared/StoryPrimitives.js';
import { STORY_COLORS } from './shared/storyStyles.js';

type ReviewScenarioKey = 'populated' | 'empty' | 'existing-no-feature';

interface SecondaryThemePreset {
  readonly id: string;
  readonly label: string;
  readonly color: string;
  readonly onColor: string;
}

const SECONDARY_THEME_PRESETS: readonly SecondaryThemePreset[] = [
  { id: 'indigo', label: 'Indigo (Default)', color: '#6366f1', onColor: '#ffffff' },
  { id: 'emerald', label: 'Emerald', color: '#059669', onColor: '#ffffff' },
  { id: 'rose', label: 'Rose', color: '#e11d48', onColor: '#ffffff' },
  { id: 'amber', label: 'Amber', color: '#d97706', onColor: '#ffffff' },
  { id: 'slate', label: 'Slate', color: '#334155', onColor: '#ffffff' },
];

const POPULATED_CAPTION =
  'Cover photo — Full-bleed by default; click to edit formatted caption or use top-right toggle.';

function buildPopulatedCoverDoc(): DocumentEnvelopeV1 {
  return parseDocument({
    schemaVersion: 1,
    id: 'doc_feature_review_populated',
    blocks: [
      {
        id: 'blk_001',
        type: 'feature',
        src: SAMPLE_SUNSET_BANNER_SVG_DATA_URI,
        alt: 'Twilight mountain panorama banner',
        caption: POPULATED_CAPTION,
        captionMarks: marksForSubstrings(POPULATED_CAPTION, [
          ['Cover photo', ['bold']],
          ['Full-bleed', ['italic']],
        ]),
      },
      {
        id: 'blk_002',
        type: 'heading',
        level: 1,
        text: 'Feature Component Review',
      },
      {
        id: 'blk_003',
        type: 'text',
        text: 'Hover the Feature cover above to inspect its secondary-color 6-dot handle (drag to rearrange below this paragraph, or click to open its menu). Notice there is no right-side Delete icon, and Cut/Duplicate are omitted.',
      },
      {
        id: 'blk_004',
        type: 'image',
        src: SAMPLE_LANDSCAPE_SVG_DATA_URI,
        alt: 'Regular inline mountain lake photo',
        caption: 'Regular Image block — neutral 6-dot handle, deletable, default width.',
      },
    ],
  });
}

function buildExistingPostWithoutFeatureDoc(): DocumentEnvelopeV1 {
  return parseDocument({
    schemaVersion: 1,
    id: 'doc_feature_review_existing',
    blocks: [
      {
        id: 'blk_001',
        type: 'heading',
        level: 1,
        text: 'Existing Post Without Feature',
      },
      {
        id: 'blk_002',
        type: 'text',
        text: 'Toggle "enableFeature: ON" above to watch a singleton Feature block auto-insert at index 0. Then toggle it back OFF to confirm the existing Feature block stays preserved in the document.',
      },
    ],
  });
}

const FEATURE_USAGE_CODE = `import { useState } from 'react';
import {
  DEditor,
  DEditorViewer,
  createEmptyDocument,
  type DocumentEnvelopeV1,
} from '@nguyendc/d-editor';

export function ArticleComposer() {
  const [enableFeature, setEnableFeature] = useState(true);
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(() =>
    createEmptyDocument('doc_article_1'),
  );

  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={enableFeature}
          onChange={(e) => setEnableFeature(e.target.checked)}
        />
        Enable Feature image
      </label>

      {/* Edit Mode: auto-seeds singleton Feature at index 0 when enabled */}
      <DEditor
        document={doc}
        enableFeature={enableFeature}
        onChange={setDoc}
        image={{ onUpload: uploadImageToServer }}
      />

      {/* Read-Only Mode: unaffected by enableFeature; skips empty Feature */}
      <DEditorViewer document={doc} />
    </>
  );
}`;

function buildThemeCssSnippet(preset: SecondaryThemePreset): string {
  return `/* Customize the Feature block's secondary-color 6-dot handle */
.my-editor-shell {
  --d-editor-secondary-color: ${preset.color};
  --d-editor-on-secondary-color: ${preset.onColor};
}`;
}

function FeatureReviewWorkbench(): ReactElement {
  const editorRef = useRef<DEditorHandle | null>(null);
  const nextLogIdRef = useRef(1);
  const [scenario, setScenario] = useState<ReviewScenarioKey>('populated');
  const [enableFeature, setEnableFeature] = useState<boolean>(true);
  const [autoCreateFirstBlock, setAutoCreateFirstBlock] = useState<boolean>(false);
  const [themeId, setThemeId] = useState<string>('indigo');
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(() => buildPopulatedCoverDoc());
  const [rawJson, setRawJson] = useState<string>(() =>
    serializeDocument(buildPopulatedCoverDoc(), { pretty: true }),
  );
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const [historyState, setHistoryState] = useState<HistoryStatus>({
    canUndo: false,
    canRedo: false,
    undoDepth: 0,
    redoDepth: 0,
  });
  const [logs, setLogs] = useState<EventLogEntry[]>([]);

  const activeTheme =
    SECONDARY_THEME_PRESETS.find((item) => item.id === themeId) ??
    SECONDARY_THEME_PRESETS[0]!;

  const pushLog = (
    kind: string,
    detail: string,
    tone: EventLogEntry['tone'] = 'neutral',
  ): void => {
    const id = nextLogIdRef.current++;
    setLogs((prev) =>
      [{ id, time: formatEventTime(), kind, detail, tone }, ...prev].slice(0, 30),
    );
  };

  const imageConfig = useMemo(
    () =>
      createSimulatedImageConfig({
        delayMs: 280,
        onEvent: (kind, detail) =>
          pushLog(kind, detail, kind.includes('error') ? 'danger' : 'accent'),
      }),
    [],
  );

  const syncDoc = (next: DocumentEnvelopeV1, logKind?: string, logDetail?: string): void => {
    setDoc(next);
    setRawJson(serializeDocument(next, { pretty: true }));
    setJsonError(null);
    if (logKind && logDetail) {
      pushLog(logKind, logDetail, 'success');
    }
  };

  const loadScenario = (nextScenario: ReviewScenarioKey): void => {
    setScenario(nextScenario);
    setPasteFeedback(null);
    if (nextScenario === 'populated') {
      const nextDoc = buildPopulatedCoverDoc();
      setEnableFeature(true);
      syncDoc(nextDoc, 'scenario:populated', 'Loaded populated cover story with enableFeature=true');
    } else if (nextScenario === 'empty') {
      const nextDoc = createEmptyDocument(`doc_feature_empty_${Date.now()}`);
      syncDoc(
        nextDoc,
        'scenario:empty',
        `Loaded empty doc (enableFeature=${String(enableFeature)}, autoCreateFirstBlock=${String(autoCreateFirstBlock)})`,
      );
    } else {
      const nextDoc = buildExistingPostWithoutFeatureDoc();
      setEnableFeature(false);
      syncDoc(
        nextDoc,
        'scenario:existing',
        'Loaded post without Feature and set enableFeature=false — toggle ON to test live seeding',
      );
    }
  };

  const handleSwapSampleCover = (): void => {
    const feature = findFeatureBlock(doc);
    if (!feature) {
      pushLog('action:swap', 'No Feature block present — enable Feature first', 'warning');
      return;
    }
    const nextIsSunset = feature.src !== SAMPLE_SUNSET_BANNER_SVG_DATA_URI;
    const nextSrc = nextIsSunset
      ? SAMPLE_SUNSET_BANNER_SVG_DATA_URI
      : SAMPLE_LANDSCAPE_SVG_DATA_URI;
    const nextAlt = nextIsSunset
      ? 'Twilight mountain panorama banner'
      : 'Alpine mountain ridge under clear blue sky';
    const nextDoc = updateImageBlock(doc, feature.id, { src: nextSrc, alt: nextAlt });
    syncDoc(nextDoc, 'action:swapCover', `Replaced Feature "${feature.id}" image (${nextAlt})`);
  };

  const handleRawJsonChange = (nextRaw: string): void => {
    setRawJson(nextRaw);
    try {
      const parsed = deserializeDocument(nextRaw);
      setDoc(parsed);
      setJsonError(null);
    } catch (error: unknown) {
      const message =
        error instanceof DocumentValidationError || error instanceof Error
          ? error.message
          : String(error);
      setJsonError(message);
    }
  };

  const featureBlock = findFeatureBlock(doc);
  const featureIndex = featureBlock
    ? doc.blocks.findIndex((b) => b.id === featureBlock.id)
    : -1;
  const featureEffectiveWidth = featureBlock
    ? getEffectiveImageWidth(featureBlock)
    : null;
  const viewerRendersFeature =
    featureBlock !== undefined &&
    (isSafeImageSrc(featureBlock.src) ||
      (featureBlock.caption !== undefined && featureBlock.caption.length > 0) ||
      featureBlock.alt.length > 0);

  const editorThemeVars = {
    '--d-editor-secondary-color': activeTheme.color,
    '--d-editor-on-secondary-color': activeTheme.onColor,
  } as CSSProperties;

  return (
    <StoryPage
      eyebrow="Guides · Feature Block Review Workbench"
      title="Feature Component — Interactive Review Lab"
      description="Review every Feature requirement side by side: off by default via enableFeature (Edit Mode only), full-bleed by default with width toggle, secondary-color 6-dot handle, drag-to-reorder, upload/replace, non-deletability, and clean DEditorViewer isolation."
      badges={[
        {
          label: featureBlock
            ? `Feature: index ${featureIndex} · width "${featureEffectiveWidth}"`
            : 'Feature: none in doc',
          tone: featureBlock ? 'success' : 'neutral',
        },
        {
          label: `enableFeature: ${enableFeature ? 'ON' : 'OFF'}`,
          tone: enableFeature ? 'accent' : 'neutral',
        },
        {
          label: featureBlock
            ? viewerRendersFeature
              ? 'Viewer: Renders Feature'
              : 'Viewer: Skips Empty Feature'
            : 'Viewer: Unaffected',
          tone: 'success',
        },
      ]}
      actions={
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`d-story-btn${scenario === 'populated' ? ' d-story-btn-primary' : ''}`}
            onClick={() => loadScenario('populated')}
          >
            Populated Cover Story
          </button>
          <button
            type="button"
            className={`d-story-btn${scenario === 'empty' ? ' d-story-btn-primary' : ''}`}
            onClick={() => loadScenario('empty')}
          >
            Empty Document
          </button>
          <button
            type="button"
            className={`d-story-btn${scenario === 'existing-no-feature' ? ' d-story-btn-primary' : ''}`}
            onClick={() => loadScenario('existing-no-feature')}
          >
            Existing Post (No Feature)
          </button>
        </div>
      }
    >
      <SurfaceCard
        title="Editor Settings & Review Controls"
        subtitle="Toggle DEditor props live, swap the sample cover image without picking a local file, or preview different --d-editor-secondary-color themes."
        actions={
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="d-story-btn"
              disabled={!historyState.canUndo}
              onClick={() => {
                const changed = editorRef.current?.undo() ?? false;
                pushLog('ref.undo()', `changed=${String(changed)}`, 'accent');
              }}
            >
              Undo ({historyState.undoDepth})
            </button>
            <button
              type="button"
              className="d-story-btn"
              disabled={!historyState.canRedo}
              onClick={() => {
                const changed = editorRef.current?.redo() ?? false;
                pushLog('ref.redo()', `changed=${String(changed)}`, 'accent');
              }}
            >
              Redo ({historyState.redoDepth})
            </button>
            <button
              type="button"
              className="d-story-btn d-story-btn-accent"
              disabled={!featureBlock}
              onClick={handleSwapSampleCover}
            >
              Swap Sample Cover
            </button>
          </div>
        }
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              className={`d-story-btn${enableFeature ? ' d-story-btn-primary' : ''}`}
              onClick={() => {
                const next = !enableFeature;
                setEnableFeature(next);
                pushLog(
                  'setting:enableFeature',
                  next
                    ? 'Turned ON — seeds Feature at index 0 if missing'
                    : 'Turned OFF — keeps any existing Feature block intact',
                  next ? 'accent' : 'neutral',
                );
              }}
            >
              enableFeature: {enableFeature ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              className={`d-story-btn${autoCreateFirstBlock ? ' d-story-btn-primary' : ''}`}
              onClick={() => {
                const next = !autoCreateFirstBlock;
                setAutoCreateFirstBlock(next);
                pushLog(
                  'setting:autoCreateFirstBlock',
                  `Set to ${String(next)} (composes with enableFeature on empty docs)`,
                  'neutral',
                );
              }}
            >
              autoCreateFirstBlock: {autoCreateFirstBlock ? 'ON' : 'OFF'}
            </button>
            {pasteFeedback ? <Badge tone="accent">{pasteFeedback}</Badge> : null}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                color: STORY_COLORS.textMuted,
              }}
            >
              6-dot secondary color:
            </span>
            {SECONDARY_THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`d-story-btn${themeId === preset.id ? ' d-story-btn-accent' : ''}`}
                onClick={() => setThemeId(preset.id)}
                style={{ padding: '4px 10px', minBlockSize: '28px', fontSize: '0.75rem' }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    inlineSize: '10px',
                    blockSize: '10px',
                    borderRadius: '999px',
                    backgroundColor: preset.color,
                    display: 'inline-block',
                  }}
                />
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </SurfaceCard>

      <div className="d-story-split-even">
        <SurfaceCard
          title="Edit Mode (DEditor)"
          subtitle="Hover the Feature image for its secondary-color 6-dot handle, top-right width toggle, and absence of a Delete button."
          padding="0"
          actions={
            <Badge tone={enableFeature ? 'success' : 'neutral'}>
              {enableFeature ? 'enableFeature: true' : 'enableFeature: false'}
            </Badge>
          }
        >
          <div style={editorThemeVars}>
            <DEditor
              ref={editorRef}
              document={doc}
              enableFeature={enableFeature}
              autoCreateFirstBlock={autoCreateFirstBlock}
              image={imageConfig}
              clipboard={{
                onPasteFeedback: (message) => {
                  setPasteFeedback(message);
                  pushLog('clipboard', message, 'accent');
                },
              }}
              history={{
                onStateChange: setHistoryState,
              }}
              onChange={(nextDoc) =>
                syncDoc(
                  nextDoc,
                  'onChange',
                  `blocks=${nextDoc.blocks.length} (${serializeDocument(nextDoc).length} chars)`,
                )
              }
            />
          </div>
        </SurfaceCard>

        <SurfaceCard
          title="Read-Only Mode (DEditorViewer)"
          subtitle="Never affected by enableFeature. Renders populated Feature blocks full-bleed by default and skips unfilled Feature placeholders."
          padding="0"
          actions={
            <Badge tone="success">
              {featureBlock
                ? viewerRendersFeature
                  ? `Showing Feature (${featureEffectiveWidth})`
                  : 'Empty Feature Skipped'
                : 'No Feature in Document'}
            </Badge>
          }
        >
          <DEditorViewer
            document={doc}
            emptyMessage="Empty document (0 blocks)."
          />
        </SurfaceCard>
      </div>

      <Callout tone="tip" title="Quick Feature Review Checklist">
        <strong>1.</strong> Hover the Feature block: left <strong>6-dot handle</strong> uses secondary color ({activeTheme.color}) and right gutter has <strong>no Delete icon</strong> (compare with the regular Image block below).{' '}
        <strong>2.</strong> Click the 6-dot handle → <code className="d-story-code-inline">⋯</code> menu shows <strong>Copy</strong> only (no Cut/Duplicate); pasting copies it as a regular full-width Image block.{' '}
        <strong>3.</strong> Focus Feature and press <code className="d-story-code-inline">Backspace</code>/<code className="d-story-code-inline">Delete</code> — blocked.{' '}
        <strong>4.</strong> Drag the 6-dot handle to rearrange anywhere in the stack, or click the top-right width button to switch between <code className="d-story-code-inline">full</code> (omitted in JSON) and <code className="d-story-code-inline">default</code>.{' '}
        <strong>5.</strong> Switch to <em>Empty Document</em> or <em>Existing Post</em> and toggle <code className="d-story-code-inline">enableFeature</code> to verify Edit-only auto-seeding and Viewer isolation.
      </Callout>

      <div className="d-story-split">
        <SurfaceCard title="Contract, Code & Theming Inspector">
          <StoryTabs
            ariaLabel="Feature inspection tabs"
            tabs={[
              {
                id: 'json',
                label: 'Canonical JSON',
                badge: `${doc.blocks.length} blocks`,
                content: (
                  <JsonInspector
                    title="Editable Canonical JSON (try adding a 2nd feature block to see schema rejection)"
                    document={doc}
                    rawInput={rawJson}
                    validationError={jsonError}
                    onRawInputChange={handleRawJsonChange}
                  />
                ),
              },
              {
                id: 'usage',
                label: 'React / Next.js Usage',
                content: (
                  <CodeBlock
                    label="ArticleComposer.tsx"
                    language="tsx"
                    code={FEATURE_USAGE_CODE}
                  />
                ),
              },
              {
                id: 'css',
                label: 'Secondary Color CSS',
                content: (
                  <CodeBlock
                    label="feature-theme.css"
                    language="css"
                    code={buildThemeCssSnippet(activeTheme)}
                  />
                ),
              },
            ]}
          />
        </SurfaceCard>

        <EventLogPanel entries={logs} onClear={() => setLogs([])} />
      </div>
    </StoryPage>
  );
}

function ThemePreviewCard({
  preset,
  initialDoc,
  imageConfig,
}: {
  readonly preset: SecondaryThemePreset;
  readonly initialDoc: DocumentEnvelopeV1;
  readonly imageConfig: ReturnType<typeof createSimulatedImageConfig>;
}): ReactElement {
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(initialDoc);

  return (
    <SurfaceCard
      title={preset.label}
      subtitle={`--d-editor-secondary-color: ${preset.color}`}
      padding="0"
      actions={
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '3px 9px',
            borderRadius: '999px',
            fontSize: '0.72rem',
            fontWeight: 600,
            backgroundColor: preset.color,
            color: preset.onColor,
          }}
        >
          {preset.color}
        </span>
      }
    >
      <div
        style={
          {
            '--d-editor-secondary-color': preset.color,
            '--d-editor-on-secondary-color': preset.onColor,
          } as CSSProperties
        }
      >
        <DEditor
          document={doc}
          enableFeature
          image={imageConfig}
          onChange={setDoc}
        />
      </div>
    </SurfaceCard>
  );
}

function SecondaryColorShowcase(): ReactElement {
  const sampleDoc = useMemo(() => buildPopulatedCoverDoc(), []);
  const imageConfig = useMemo(() => createSimulatedImageConfig({ delayMs: 240 }), []);

  return (
    <StoryPage
      eyebrow="Guides · Feature Theming"
      title="Feature 6-Dot Handle — Secondary Color Presets"
      description="The Feature block's 6-dot handle reads --d-editor-secondary-color and --d-editor-on-secondary-color (defaulting to #6366f1 / #ffffff). Hover any card's cover image to compare contrast over full-bleed media."
      badges={[
        { label: '--d-editor-secondary-color', tone: 'accent' },
        { label: '--d-editor-on-secondary-color', tone: 'neutral' },
      ]}
    >
      <div className="d-story-split-even">
        {SECONDARY_THEME_PRESETS.slice(0, 4).map((preset) => (
          <ThemePreviewCard
            key={preset.id}
            preset={preset}
            initialDoc={parseDocument({
              ...sampleDoc,
              id: `doc_theme_${preset.id}`,
              blocks: sampleDoc.blocks.slice(0, 2),
            })}
            imageConfig={imageConfig}
          />
        ))}
      </div>
    </StoryPage>
  );
}

const meta: Meta<typeof FeatureReviewWorkbench> = {
  title: 'Guides/Feature Block',
  component: FeatureReviewWorkbench,
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;

type Story = StoryObj<typeof FeatureReviewWorkbench>;

export const ReviewWorkbench: Story = {};

export const SecondaryColorThemes: Story = {
  render: () => <SecondaryColorShowcase />,
};
