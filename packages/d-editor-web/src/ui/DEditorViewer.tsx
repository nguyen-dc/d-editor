import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
} from 'react';
import {
  getTextBlockVariant,
  isImageBlock,
  type DocumentEnvelopeV1,
  type EditorBlock,
} from '../core/index.js';
import {
  isSafeImageSrc,
  tryDecodeHeicSrcToObjectUrl,
} from './imageUpload.js';
import { renderReadOnlySegments } from './richTextDom.js';
import { TEXT_BLOCK_VARIANT_META } from './textBlockMeta.js';
import { getBlockVerticalPadding } from './blockSpacing.js';
import {
  EDITOR_PADDING_BASE_STYLES,
  resolveEditorPaddingPresentation,
  type DEditorPadding,
} from './editorPadding.js';

export interface DEditorViewerProps {
  readonly document: DocumentEnvelopeV1;
  /**
   * Optional outer padding configuration for the read-only viewer.
   * Defaults to the same container-width responsive tiers as `DEditor`:
   * - `< 640px`: `16px` vertical × `32px` horizontal
   * - `640px–959px`: `24px` vertical × `40px` horizontal
   * - `960px–1299px`: `32px` vertical × `64px` horizontal
   * - `>= 1300px`: `40px` vertical × `112px` horizontal
   *
   * Pass `0` to disable built-in padding, a fixed/per-side value, or custom
   * responsive tiers/breakpoints.
   */
  readonly padding?: DEditorPadding;
  readonly className?: string;
  readonly emptyMessage?: string;
}

interface SafeViewerImageProps {
  readonly src: string;
  readonly alt: string;
  readonly isFirstImage: boolean;
  readonly isFullWidth: boolean;
}

function SafeViewerImage({
  src,
  alt,
  isFirstImage,
  isFullWidth,
}: SafeViewerImageProps): ReactElement {
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const attemptedRef = useRef<boolean>(false);

  useEffect(() => {
    attemptedRef.current = false;
    abortRef.current?.abort();
    abortRef.current = null;
    if (
      objectUrlRef.current !== null &&
      typeof URL !== 'undefined' &&
      typeof URL.revokeObjectURL === 'function'
    ) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setFallbackUrl(null);
  }, [src]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      if (
        objectUrlRef.current !== null &&
        typeof URL !== 'undefined' &&
        typeof URL.revokeObjectURL === 'function'
      ) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const handleError = (): void => {
    if (attemptedRef.current) {
      return;
    }
    attemptedRef.current = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    void tryDecodeHeicSrcToObjectUrl(src, controller.signal).then(
      (decodedUrl) => {
        if (controller.signal.aborted) {
          if (
            decodedUrl !== null &&
            typeof URL !== 'undefined' &&
            typeof URL.revokeObjectURL === 'function'
          ) {
            URL.revokeObjectURL(decodedUrl);
          }
          return;
        }
        if (decodedUrl !== null) {
          objectUrlRef.current = decodedUrl;
          setFallbackUrl(decodedUrl);
        }
      },
    );
  };

  return (
    <img
      src={fallbackUrl ?? src}
      alt={alt}
      loading={isFirstImage ? undefined : 'lazy'}
      decoding="async"
      onError={handleError}
      style={{
        display: 'block',
        width: isFullWidth ? '100%' : undefined,
        maxWidth: '100%',
        height: 'auto',
        borderRadius: isFullWidth ? 0 : '8px',
      }}
    />
  );
}

function renderReadOnlyBlock(
  block: EditorBlock,
  isFirstImage: boolean,
): ReactElement {
  const blockPadding = getBlockVerticalPadding(block);

  if (isImageBlock(block)) {
    const safeSrc = isSafeImageSrc(block.src) ? block.src : null;
    const isFullWidth = block.width === 'full';
    return (
      <figure
        key={block.id}
        data-d-editor-viewer-block=""
        data-block-id={block.id}
        data-block-type="image"
        data-image-width={isFullWidth ? 'full' : 'default'}
        data-image-empty={safeSrc === null ? 'true' : undefined}
        style={{
          margin: 0,
          paddingBlockStart: `${blockPadding.top}px`,
          paddingBlockEnd: `${blockPadding.bottom}px`,
        }}
      >
        {safeSrc !== null ? (
          <div
            data-d-editor-image-frame={block.id}
            data-image-width={isFullWidth ? 'full' : 'default'}
            style={{
              ...(isFullWidth
                ? {}
                : { width: 'fit-content', maxWidth: '100%' }),
              borderRadius: isFullWidth ? 0 : '8px',
              overflow: 'hidden',
            }}
          >
            <SafeViewerImage
              src={safeSrc}
              alt={block.alt}
              isFirstImage={isFirstImage}
              isFullWidth={isFullWidth}
            />
          </div>
        ) : (
          <div
            style={{
              padding: '20px 16px',
              borderRadius: '8px',
              border: '1px dashed #cbd5e1',
              backgroundColor: '#f8fafc',
              color: '#64748b',
              fontSize: '0.875rem',
              textAlign: 'center',
            }}
          >
            {block.alt.length > 0 ? block.alt : 'No image available.'}
          </div>
        )}
        {block.caption && block.caption.length > 0 ? (
          <figcaption
            data-d-editor-viewer-image-caption={block.id}
            style={{
              marginTop: '6px',
              fontSize: '0.875rem',
              lineHeight: 1.45,
              color: '#64748b',
              textAlign: 'center',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {renderReadOnlySegments(block.caption, block.captionMarks)}
          </figcaption>
        ) : null}
      </figure>
    );
  }

  const variant = getTextBlockVariant(block);
  const meta = TEXT_BLOCK_VARIANT_META[variant];
  const baseStyle: CSSProperties = {
    ...meta.typographyStyle,
    margin: 0,
    paddingBlockStart: `${blockPadding.top}px`,
    paddingBlockEnd: `${blockPadding.bottom}px`,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    color: 'inherit',
  };

  switch (block.type) {
    case 'heading': {
      const commonProps = {
        'data-d-editor-viewer-block': '',
        'data-block-id': block.id,
        'data-block-type': 'heading',
        'data-heading-level': String(block.level),
        style: baseStyle,
      };
      switch (block.level) {
        case 1:
          return (
            <h1 key={block.id} {...commonProps}>
              {block.text}
            </h1>
          );
        case 2:
          return (
            <h2 key={block.id} {...commonProps}>
              {block.text}
            </h2>
          );
        case 3:
          return (
            <h3 key={block.id} {...commonProps}>
              {block.text}
            </h3>
          );
      }
    }
    case 'text':
      return (
        <p
          key={block.id}
          data-d-editor-viewer-block=""
          data-block-id={block.id}
          data-block-type="text"
          style={baseStyle}
        >
          {renderReadOnlySegments(block.text, block.marks)}
        </p>
      );
  }
}

/**
 * Separate SSR-safe read-only viewer component that renders a completed
 * `d-editor` document without any editing controls.
 */
export function DEditorViewer({
  document,
  padding,
  className,
  emptyMessage,
}: DEditorViewerProps): ReactElement {
  let seenFirstImage = false;
  const paddingPresentation = resolveEditorPaddingPresentation(padding);
  const viewerStyles = paddingPresentation.extraStyleCss
    ? `${EDITOR_PADDING_BASE_STYLES}\n${paddingPresentation.extraStyleCss}`
    : EDITOR_PADDING_BASE_STYLES;

  return (
    <article
      data-d-editor-viewer=""
      data-document-id={document.id}
      data-schema-version={String(document.schemaVersion)}
      data-block-count={String(document.blocks.length)}
      data-d-editor-custom-bp={paddingPresentation.customBreakpointKey}
      className={className}
      style={{
        ...paddingPresentation.cssVars,
        color: '#0f172a',
      }}
    >
      <style>{viewerStyles}</style>
      <div data-d-editor-viewer-content="">
        {document.blocks.length === 0 ? (
          emptyMessage ? (
            <p
              data-d-editor-viewer-empty=""
              style={{ margin: 0, fontSize: '0.875rem', color: '#64748b' }}
            >
              {emptyMessage}
            </p>
          ) : null
        ) : (
          document.blocks.map((block) => {
            const isFirstImage = isImageBlock(block) && !seenFirstImage;
            if (isFirstImage) {
              seenFirstImage = true;
            }
            return renderReadOnlyBlock(block, isFirstImage);
          })
        )}
      </div>
    </article>
  );
}
