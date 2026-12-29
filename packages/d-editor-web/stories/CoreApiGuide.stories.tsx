import { useId, useState, type ReactElement } from 'react';
import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import invalidHeadingLevelFixture from '../../../spec/fixtures/invalid/invalid-heading-level.json';
import invalidTextMarkStyleFixture from '../../../spec/fixtures/invalid/invalid-text-mark-style.json';
import unexpectedMarksOnHeadingFixture from '../../../spec/fixtures/invalid/unexpected-marks-on-heading.json';
import unknownBlockTypeFixture from '../../../spec/fixtures/invalid/unknown-block-type.json';
import unsupportedVersionFixture from '../../../spec/fixtures/invalid/unsupported-version.json';
import formattedTextFixture from '../../../spec/fixtures/valid/formatted-text-blocks.v1.json';
import {
  DocumentValidationError,
  convertTextBlock,
  createEmptyDocument,
  createHeadingBlock,
  createImageBlock,
  createTextBlock,
  deserializeDocument,
  duplicateBlock,
  generateNextBlockId,
  insertBlock,
  moveBlock,
  removeBlock,
  serializeDocument,
  toggleTextBlockStyle,
  type DocumentEnvelopeV1,
  type TextBlock,
} from '../src/core/index.js';
import { DEditorViewer } from '../src/ui/index.js';
import { JsonInspector } from './shared/JsonInspector.js';
import { SAMPLE_LANDSCAPE_SVG_DATA_URI } from './shared/mockMedia.js';
import {
  Badge,
  Callout,
  CodeBlock,
  StoryPage,
  StoryTabs,
  SurfaceCard,
} from './shared/StoryPrimitives.js';
import { STORY_COLORS, STORY_FONT_MONO } from './shared/storyStyles.js';

const INITIAL_MUTATION_DOC: DocumentEnvelopeV1 = (() => {
  let doc = createEmptyDocument('doc_core_playground');
  doc = insertBlock(doc, createHeadingBlock('blk_1', 1, 'Pure Core API Mutations'), 0);
  doc = insertBlock(
    doc,
    createTextBlock('blk_2', 'Every operation in @nguyendc/d-editor/core is immutable, pure, and zero-DOM.'),
    1,
  );
  return doc;
})();

const BACKEND_ROUTE_SNIPPET = `import {
  DocumentValidationError,
  deserializeDocument,
  parseDocument,
  serializeDocument,
} from '@nguyendc/d-editor/core';

// Example Next.js Route Handler or Express endpoint
export async function POST(req: Request) {
  try {
    // Use parseDocument(obj) for parsed JSON or deserializeDocument(str) for raw strings
    const doc = parseDocument(await req.json());
    const canonical = serializeDocument(doc);
    return Response.json({ id: doc.id, blocks: doc.blocks.length, canonical });
  } catch (err) {
    if (err instanceof DocumentValidationError) {
      return Response.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}`;

function DocumentMutationsPlaygroundGuide(): ReactElement {
  const [doc, setDoc] = useState<DocumentEnvelopeV1>(INITIAL_MUTATION_DOC);
  const [lastCode, setLastCode] = useState<string>(
    `let doc = createEmptyDocument('doc_core_playground');
doc = insertBlock(doc, createHeadingBlock('blk_1', 1, 'Pure Core API Mutations'), 0);
doc = insertBlock(doc, createTextBlock('blk_2', 'Every operation in @nguyendc/d-editor/core is immutable, pure, and zero-DOM.'), 1);`,
  );

  const runAddHeading = (): void => {
    const id = generateNextBlockId(doc);
    const next = insertBlock(
      doc,
      createHeadingBlock(id, 2, `Section Heading (${id})`),
      doc.blocks.length,
    );
    setDoc(next);
    setLastCode(
      `const id = generateNextBlockId(doc); // "${id}"\ndoc = insertBlock(doc, createHeadingBlock(id, 2, 'Section Heading (${id})'), doc.blocks.length);`,
    );
  };

  const runAddParagraph = (): void => {
    const id = generateNextBlockId(doc);
    const next = insertBlock(
      doc,
      createTextBlock(id, 'Programmatically inserted paragraph block.'),
      doc.blocks.length,
    );
    setDoc(next);
    setLastCode(
      `const id = generateNextBlockId(doc); // "${id}"\ndoc = insertBlock(doc, createTextBlock(id, 'Programmatically inserted paragraph block.'), doc.blocks.length);`,
    );
  };

  const runAddImage = (): void => {
    const id = generateNextBlockId(doc);
    const next = insertBlock(
      doc,
      createImageBlock(
        id,
        SAMPLE_LANDSCAPE_SVG_DATA_URI,
        'Programmatically created image',
        'Inserted via createImageBlock()',
      ),
      doc.blocks.length,
    );
    setDoc(next);
    setLastCode(
      `const id = generateNextBlockId(doc); // "${id}"\ndoc = insertBlock(doc, createImageBlock(id, src, 'Programmatically created image', 'Inserted via createImageBlock()'), doc.blocks.length);`,
    );
  };

  const firstPlainTextBlock = doc.blocks.find(
    (block): block is TextBlock => block.type === 'text',
  );

  const runToggleBoldOnFirstText = (): void => {
    if (!firstPlainTextBlock || firstPlainTextBlock.text.length === 0) {
      return;
    }
    const end = Math.min(firstPlainTextBlock.text.length, 16);
    const next = toggleTextBlockStyle(doc, firstPlainTextBlock.id, 'bold', 0, end);
    setDoc(next);
    setLastCode(
      `doc = toggleTextBlockStyle(doc, '${firstPlainTextBlock.id}', 'bold', 0, ${end});`,
    );
  };

  const runConvertFirstBlock = (): void => {
    const first = doc.blocks[0];
    if (!first || first.type === 'image') {
      return;
    }
    const nextVariant = first.type === 'heading' ? 'text' : 'heading1';
    const next = convertTextBlock(doc, first.id, nextVariant);
    setDoc(next);
    setLastCode(`doc = convertTextBlock(doc, '${first.id}', '${nextVariant}');`);
  };

  const runMoveLastToTop = (): void => {
    if (doc.blocks.length < 2) {
      return;
    }
    const lastIndex = doc.blocks.length - 1;
    const next = moveBlock(doc, lastIndex, 0);
    setDoc(next);
    setLastCode(`doc = moveBlock(doc, ${lastIndex}, 0);`);
  };

  const runDuplicateLast = (): void => {
    const last = doc.blocks[doc.blocks.length - 1];
    if (!last) {
      return;
    }
    const result = duplicateBlock(doc, last.id);
    setDoc(result.document);
    setLastCode(
      `const { document, duplicatedBlockId } = duplicateBlock(doc, '${last.id}');\n// Created "${result.duplicatedBlockId}" right after "${last.id}"`,
    );
  };

  const runRemoveLast = (): void => {
    const last = doc.blocks[doc.blocks.length - 1];
    if (!last) {
      return;
    }
    setDoc(removeBlock(doc, last.id));
    setLastCode(`doc = removeBlock(doc, '${last.id}');`);
  };

  const runReset = (): void => {
    setDoc(INITIAL_MUTATION_DOC);
    setLastCode(`doc = createEmptyDocument('doc_core_playground'); // Reset to starter blocks`);
  };

  return (
    <StoryPage
      eyebrow="Guides · Pure TypeScript Core"
      title="Programmatic Document Mutations (@nguyendc/d-editor/core)"
      description="Transform documents in Node.js scripts, migrations, AI agents, or server actions using immutable pure functions — with zero React or browser DOM dependencies."
      badges={[
        { label: "import { ... } from '@nguyendc/d-editor/core'", tone: 'accent' },
        { label: 'Immutable & Pure', tone: 'success' },
      ]}
      actions={
        <button type="button" className="d-story-btn" onClick={runReset}>
          Reset Document
        </button>
      }
    >
      <SurfaceCard
        title="1. Execute Pure Core Operations"
        subtitle="Click any operation below to run the real @nguyendc/d-editor/core function and inspect the resulting code, rendered preview, and canonical JSON."
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button type="button" className="d-story-btn d-story-btn-primary" onClick={runAddHeading}>
            + insertBlock (H2)
          </button>
          <button type="button" className="d-story-btn d-story-btn-primary" onClick={runAddParagraph}>
            + insertBlock (Text)
          </button>
          <button type="button" className="d-story-btn d-story-btn-primary" onClick={runAddImage}>
            + insertBlock (Image)
          </button>
          <button
            type="button"
            className="d-story-btn d-story-btn-accent"
            disabled={!firstPlainTextBlock}
            onClick={runToggleBoldOnFirstText}
          >
            toggleTextBlockStyle (bold 0..16)
          </button>
          <button
            type="button"
            className="d-story-btn"
            disabled={doc.blocks.length === 0 || doc.blocks[0]?.type === 'image'}
            onClick={runConvertFirstBlock}
          >
            convertTextBlock (First Block)
          </button>
          <button
            type="button"
            className="d-story-btn"
            disabled={doc.blocks.length < 2}
            onClick={runMoveLastToTop}
          >
            moveBlock (Last → Index 0)
          </button>
          <button
            type="button"
            className="d-story-btn"
            disabled={doc.blocks.length === 0}
            onClick={runDuplicateLast}
          >
            duplicateBlock (Last)
          </button>
          <button
            type="button"
            className="d-story-btn"
            disabled={doc.blocks.length === 0}
            onClick={runRemoveLast}
          >
            removeBlock (Last)
          </button>
        </div>
      </SurfaceCard>

      <CodeBlock label="Last Executed Core Call" language="ts" code={lastCode} />

      <div className="d-story-split-even">
        <SurfaceCard
          title="Rendered Output (DEditorViewer)"
          actions={<Badge tone="neutral">{doc.blocks.length} blocks</Badge>}
        >
          <div
            style={{
              padding: '16px',
              borderRadius: '10px',
              border: `1px solid ${STORY_COLORS.border}`,
              backgroundColor: STORY_COLORS.pageBg,
            }}
          >
            <DEditorViewer document={doc} emptyMessage="Document is empty (0 blocks)." />
          </div>
        </SurfaceCard>

        <JsonInspector document={doc} title="Canonical Wire Output" />
      </div>
    </StoryPage>
  );
}

interface ValidationSample {
  readonly id: string;
  readonly label: string;
  readonly valid: boolean;
  readonly payload: unknown;
}

const VALIDATION_SAMPLES: readonly ValidationSample[] = [
  {
    id: 'valid-formatted',
    label: 'Valid: formatted-text-blocks.v1.json',
    valid: true,
    payload: formattedTextFixture,
  },
  {
    id: 'invalid-version',
    label: 'Invalid: unsupported-version.json',
    valid: false,
    payload: unsupportedVersionFixture,
  },
  {
    id: 'invalid-heading',
    label: 'Invalid: invalid-heading-level.json',
    valid: false,
    payload: invalidHeadingLevelFixture,
  },
  {
    id: 'invalid-block-type',
    label: 'Invalid: unknown-block-type.json',
    valid: false,
    payload: unknownBlockTypeFixture,
  },
  {
    id: 'invalid-heading-marks',
    label: 'Invalid: unexpected-marks-on-heading.json',
    valid: false,
    payload: unexpectedMarksOnHeadingFixture,
  },
  {
    id: 'invalid-mark-style',
    label: 'Invalid: invalid-text-mark-style.json',
    valid: false,
    payload: invalidTextMarkStyleFixture,
  },
];

function SchemaValidationTesterGuide(): ReactElement {
  const inputId = useId();
  const [selectedSampleId, setSelectedSampleId] = useState<string>('valid-formatted');
  const [rawJson, setRawJson] = useState<string>(() =>
    JSON.stringify(formattedTextFixture, null, 2),
  );

  let parsedDoc: DocumentEnvelopeV1 | null = null;
  let errorMessage: string | null = null;
  let isValidationError = false;

  try {
    parsedDoc = deserializeDocument(rawJson);
  } catch (error: unknown) {
    isValidationError = error instanceof DocumentValidationError;
    errorMessage = error instanceof Error ? error.message : String(error);
  }

  return (
    <StoryPage
      eyebrow="Guides · Pure TypeScript Core"
      title="Strict Schema Validation & DocumentValidationError"
      description="Test real valid and invalid spec fixtures against deserializeDocument(). Unknown properties, bad heading levels, out-of-range marks, and unsupported versions are rejected strictly."
      badges={[
        { label: 'deserializeDocument()', tone: 'accent' },
        { label: 'DocumentValidationError', tone: 'warning' },
      ]}
    >
      <SurfaceCard
        title="1. Load a Real Spec Fixture"
        subtitle="Click any valid or invalid fixture from spec/fixtures/ to test strict contract enforcement."
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {VALIDATION_SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              aria-pressed={selectedSampleId === sample.id}
              className={`d-story-btn ${selectedSampleId === sample.id ? 'd-story-btn-primary' : ''}`}
              onClick={() => {
                setSelectedSampleId(sample.id);
                setRawJson(JSON.stringify(sample.payload, null, 2));
              }}
            >
              {sample.label}
            </button>
          ))}
        </div>
      </SurfaceCard>

      <div className="d-story-split">
        <SurfaceCard
          title="2. Raw JSON Payload"
          actions={
            parsedDoc ? (
              <Badge tone="success">Valid v{parsedDoc.schemaVersion} Document</Badge>
            ) : (
              <Badge tone="danger">
                {isValidationError ? 'DocumentValidationError' : 'Parse Error'}
              </Badge>
            )
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <label
              htmlFor={inputId}
              style={{ fontSize: '12.5px', fontWeight: 600, color: STORY_COLORS.textSecondary }}
            >
              Edit JSON below to test validation live
            </label>
            <textarea
              id={inputId}
              value={rawJson}
              onChange={(event) => setRawJson(event.target.value)}
              rows={15}
              spellCheck={false}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '8px',
                border: `1px solid ${parsedDoc ? STORY_COLORS.borderStrong : '#dc2626'}`,
                backgroundColor: STORY_COLORS.codeBgDeep,
                color: '#f8fafc',
                fontFamily: STORY_FONT_MONO,
                fontSize: '12px',
                lineHeight: 1.55,
                resize: 'vertical',
              }}
            />

            {errorMessage ? (
              <div
                role="alert"
                style={{
                  padding: '12px 14px',
                  borderRadius: '8px',
                  backgroundColor: STORY_COLORS.dangerBg,
                  border: `1px solid ${STORY_COLORS.dangerBorder}`,
                  color: STORY_COLORS.dangerText,
                  fontFamily: STORY_FONT_MONO,
                  fontSize: '12px',
                }}
              >
                <strong>{isValidationError ? 'DocumentValidationError: ' : 'Error: '}</strong>
                {errorMessage}
              </div>
            ) : parsedDoc ? (
              <Callout tone="tip" title="Canonical Serialization Succeeded">
                Validated <strong>{parsedDoc.blocks.length}</strong> blocks for{' '}
                <code className="d-story-code-inline">{parsedDoc.id}</code> (
                {serializeDocument(parsedDoc).length} canonical bytes).
              </Callout>
            ) : null}
          </div>
        </SurfaceCard>

        <SurfaceCard title="Result & Backend API Snippet">
          <StoryTabs
            ariaLabel="Validation result and API snippet"
            tabs={[
              {
                id: 'api',
                label: 'Backend Route Handler',
                content: <CodeBlock label="route.ts" language="ts" code={BACKEND_ROUTE_SNIPPET} />,
              },
              {
                id: 'preview',
                label: 'Parsed Viewer Preview',
                content: parsedDoc ? (
                  <div
                    style={{
                      padding: '16px',
                      borderRadius: '10px',
                      border: `1px solid ${STORY_COLORS.border}`,
                      backgroundColor: STORY_COLORS.pageBg,
                    }}
                  >
                    <DEditorViewer document={parsedDoc} emptyMessage="Empty valid document." />
                  </div>
                ) : (
                  <Callout tone="warning" title="Payload Rejected">
                    Fix the validation error on the left to preview the parsed document.
                  </Callout>
                ),
              },
            ]}
          />
        </SurfaceCard>
      </div>
    </StoryPage>
  );
}

const meta: Meta = {
  title: 'Guides/Core API & Validation',
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
  },
};

export default meta;

export const DocumentMutationsPlayground: StoryObj = {
  render: () => <DocumentMutationsPlaygroundGuide />,
};

export const SchemaValidationTester: StoryObj = {
  render: () => <SchemaValidationTesterGuide />,
};
