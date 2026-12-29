import { useEffect, useState, type ReactElement } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import {
  Callout,
  CodeBlock,
  StoryPage,
  SurfaceCard,
} from './shared/StoryPrimitives.js';
import { STORY_COLORS, STORY_FONT_MONO } from './shared/storyStyles.js';

const LIVE_WIDGETBOOK_URL = 'https://nguyen-dc.github.io/d-editor/flutter/';
const BUNDLED_WIDGETBOOK_PATH = './flutter/';
const BUNDLED_BOOTSTRAP_CHECK_PATH = './flutter/flutter_bootstrap.js';

const LOCAL_RUN_SNIPPET = `# Run the interactive Flutter Widgetbook locally in Chrome
cd packages/d-editor-flutter/example
flutter run -d chrome`;

const PUBSPEC_INSTALL_SNIPPET = `dependencies:
  d_editor:
    git:
      url: https://github.com/nguyen-dc/d-editor.git
      path: packages/d-editor-flutter
      ref: v0.1.1`;

type EmbedAvailability = 'checking' | 'available' | 'unavailable';

function FlutterWidgetbookWorkbench(): ReactElement {
  const [availability, setAvailability] =
    useState<EmbedAvailability>('checking');
  const [forceEmbed, setForceEmbed] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function checkBundledBuild(): Promise<void> {
      try {
        const response = await fetch(BUNDLED_BOOTSTRAP_CHECK_PATH, {
          method: 'HEAD',
          signal: controller.signal,
        });
        const contentType = (
          response.headers.get('content-type') ?? ''
        ).toLowerCase();
        if (response.ok && contentType.includes('javascript')) {
          setAvailability('available');
        } else {
          setAvailability('unavailable');
        }
      } catch {
        if (!controller.signal.aborted) {
          setAvailability('unavailable');
        }
      }
    }

    void checkBundledBuild();
    return () => {
      controller.abort();
    };
  }, []);

  const showIframe = availability === 'available' || forceEmbed;
  const openUrl =
    availability === 'available' ? BUNDLED_WIDGETBOOK_PATH : LIVE_WIDGETBOOK_URL;

  return (
    <StoryPage
      eyebrow="Cross-Platform · Flutter / Dart"
      title="Flutter Widgetbook Playground"
      description="Test the real Dart/Flutter d_editor widgets (DEditorView & DEditorViewer) directly in the browser, compiled to Flutter Web and backed by the same spec/fixtures/valid JSON contract."
      badges={[
        { label: 'Widgetbook 3', tone: 'accent' },
        { label: 'Flutter Web', tone: 'success' },
        { label: 'Byte-for-Byte JSON Parity', tone: 'neutral' },
      ]}
      actions={
        <>
          {showIframe ? (
            <button
              type="button"
              className="d-story-btn"
              onClick={() => setIframeKey((current) => current + 1)}
            >
              Reload Sandbox
            </button>
          ) : null}
          <a
            href={openUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="d-story-btn"
            style={{
              textDecoration: 'none',
              backgroundColor: STORY_COLORS.accent,
              borderColor: STORY_COLORS.accent,
              color: '#ffffff',
            }}
          >
            Open Fullscreen ↗
          </a>
        </>
      }
    >
      {showIframe ? (
        <SurfaceCard
          title="Live Flutter Widgetbook"
          subtitle="Use the left Widgetbook navigation tree to switch between DEditorView (Edit Mode) and DEditorViewer (Read-Only), toggle Light/Dark themes, test viewports, and inspect live canonical JSON."
          padding="0"
        >
          <iframe
            key={iframeKey}
            title="d_editor Flutter Widgetbook"
            src={BUNDLED_WIDGETBOOK_PATH}
            style={{
              display: 'block',
              width: '100%',
              height: '78vh',
              minHeight: '680px',
              border: 0,
              backgroundColor: '#ffffff',
            }}
            allow="clipboard-read; clipboard-write"
          />
        </SurfaceCard>
      ) : (
        <SurfaceCard
          title={
            availability === 'checking'
              ? 'Checking for bundled Flutter Widgetbook build…'
              : 'Flutter Widgetbook is not bundled in local Storybook dev mode'
          }
          subtitle={
            availability === 'checking'
              ? 'Looking for ./flutter/flutter_bootstrap.js alongside Storybook.'
              : 'On GitHub Pages, CI bundles the Flutter Web Widgetbook automatically at /d-editor/flutter/. When developing locally, run Flutter Widgetbook directly or open the hosted version.'
          }
        >
          {availability === 'checking' ? (
            <p
              style={{
                margin: 0,
                fontSize: '13.5px',
                color: STORY_COLORS.textSecondary,
              }}
            >
              Detecting static Flutter Web assets…
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <Callout tone="info" title="Live Hosted Flutter Widgetbook">
                Try the published Flutter Web playground immediately at{' '}
                <a
                  href={LIVE_WIDGETBOOK_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    color: STORY_COLORS.accentText,
                    fontWeight: 600,
                    fontFamily: STORY_FONT_MONO,
                  }}
                >
                  {LIVE_WIDGETBOOK_URL}
                </a>
                .
              </Callout>

              <div className="d-story-split-even">
                <CodeBlock
                  label="Run Locally in Chrome"
                  language="bash"
                  code={LOCAL_RUN_SNIPPET}
                />
                <CodeBlock
                  label="Add d_editor to pubspec.yaml"
                  language="yaml"
                  code={PUBSPEC_INSTALL_SNIPPET}
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="d-story-btn"
                  onClick={() => setForceEmbed(true)}
                >
                  Load ./flutter/ iframe anyway
                </button>
              </div>
            </div>
          )}
        </SurfaceCard>
      )}
    </StoryPage>
  );
}

const meta: Meta<typeof FlutterWidgetbookWorkbench> = {
  title: 'Flutter/Widgetbook Playground',
  component: FlutterWidgetbookWorkbench,
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
  },
};

export default meta;

type Story = StoryObj<typeof FlutterWidgetbookWorkbench>;

export const InteractiveSandbox: Story = {};
