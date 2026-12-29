import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  STORY_BASE_CSS,
  STORY_COLORS,
  STORY_FONT_MONO,
} from './storyStyles.js';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const BADGE_STYLES: Record<BadgeTone, CSSProperties> = {
  neutral: {
    backgroundColor: STORY_COLORS.surfaceMuted,
    borderColor: STORY_COLORS.border,
    color: STORY_COLORS.textSecondary,
  },
  accent: {
    backgroundColor: STORY_COLORS.accentSoft,
    borderColor: STORY_COLORS.accentBorder,
    color: STORY_COLORS.accentText,
  },
  success: {
    backgroundColor: STORY_COLORS.successBg,
    borderColor: STORY_COLORS.successBorder,
    color: STORY_COLORS.successText,
  },
  warning: {
    backgroundColor: STORY_COLORS.warningBg,
    borderColor: STORY_COLORS.warningBorder,
    color: STORY_COLORS.warningText,
  },
  danger: {
    backgroundColor: STORY_COLORS.dangerBg,
    borderColor: STORY_COLORS.dangerBorder,
    color: STORY_COLORS.dangerText,
  },
};

export function Badge({
  children,
  tone = 'neutral',
}: {
  readonly children: ReactNode;
  readonly tone?: BadgeTone;
}): ReactElement {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '2px 9px',
        borderRadius: '9999px',
        border: '1px solid',
        fontSize: '11.5px',
        fontWeight: 600,
        lineHeight: 1.4,
        whiteSpace: 'nowrap',
        ...BADGE_STYLES[tone],
      }}
    >
      {children}
    </span>
  );
}

export interface StoryPageProps {
  readonly eyebrow: string;
  readonly title: string;
  readonly description: string;
  readonly badges?: readonly { readonly label: string; readonly tone?: BadgeTone }[];
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}

export function StoryPage({
  eyebrow,
  title,
  description,
  badges,
  actions,
  children,
}: StoryPageProps): ReactElement {
  return (
    <main className="d-story-page">
      <style>{STORY_BASE_CSS}</style>
      <div className="d-story-container">
        <header
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '16px',
            paddingBottom: '16px',
            borderBottom: `1px solid ${STORY_COLORS.border}`,
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 420px' }}>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '8px',
                marginBottom: '6px',
              }}
            >
              <span
                style={{
                  fontSize: '11.5px',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: STORY_COLORS.accentText,
                }}
              >
                {eyebrow}
              </span>
              {badges?.map((item) => (
                <Badge key={item.label} tone={item.tone ?? 'neutral'}>
                  {item.label}
                </Badge>
              ))}
            </div>
            <h1
              style={{
                margin: 0,
                fontSize: 'clamp(22px, 2.4vw, 28px)',
                fontWeight: 800,
                letterSpacing: '-0.025em',
                color: STORY_COLORS.text,
                lineHeight: 1.2,
              }}
            >
              {title}
            </h1>
            <p
              style={{
                margin: '8px 0 0',
                fontSize: '14.5px',
                color: STORY_COLORS.textSecondary,
                maxWidth: '72ch',
              }}
            >
              {description}
            </p>
          </div>
          {actions ? (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '8px',
                alignItems: 'center',
              }}
            >
              {actions}
            </div>
          ) : null}
        </header>

        {children}
      </div>
    </main>
  );
}

export interface SurfaceCardProps {
  readonly title?: string;
  readonly subtitle?: string;
  readonly actions?: ReactNode;
  readonly padding?: string;
  readonly children: ReactNode;
  readonly style?: CSSProperties;
}

export function SurfaceCard({
  title,
  subtitle,
  actions,
  padding = '18px 20px',
  children,
  style,
}: SurfaceCardProps): ReactElement {
  return (
    <section
      style={{
        backgroundColor: STORY_COLORS.surface,
        border: `1px solid ${STORY_COLORS.border}`,
        borderRadius: '12px',
        boxShadow: '0 1px 2px rgb(15 23 42 / 0.04)',
        minWidth: 0,
        overflow: 'clip',
        ...style,
      }}
    >
      {title || actions ? (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 18px',
            borderBottom: `1px solid ${STORY_COLORS.border}`,
            backgroundColor: '#fcfdff',
          }}
        >
          <div style={{ minWidth: 0 }}>
            {title ? (
              <h2
                style={{
                  margin: 0,
                  fontSize: '14px',
                  fontWeight: 700,
                  color: STORY_COLORS.text,
                }}
              >
                {title}
              </h2>
            ) : null}
            {subtitle ? (
              <p
                style={{
                  margin: '2px 0 0',
                  fontSize: '12.5px',
                  color: STORY_COLORS.textMuted,
                }}
              >
                {subtitle}
              </p>
            ) : null}
          </div>
          {actions ? (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              {actions}
            </div>
          ) : null}
        </div>
      ) : null}
      <div style={{ padding, minWidth: 0 }}>{children}</div>
    </section>
  );
}

export interface CalloutProps {
  readonly tone?: 'info' | 'tip' | 'warning';
  readonly title: string;
  readonly children: ReactNode;
}

const CALLOUT_THEME: Record<
  NonNullable<CalloutProps['tone']>,
  { readonly bg: string; readonly border: string; readonly title: string }
> = {
  info: {
    bg: STORY_COLORS.accentSoft,
    border: STORY_COLORS.accentBorder,
    title: STORY_COLORS.accentText,
  },
  tip: {
    bg: STORY_COLORS.successBg,
    border: STORY_COLORS.successBorder,
    title: STORY_COLORS.successText,
  },
  warning: {
    bg: STORY_COLORS.warningBg,
    border: STORY_COLORS.warningBorder,
    title: STORY_COLORS.warningText,
  },
};

export function Callout({
  tone = 'info',
  title,
  children,
}: CalloutProps): ReactElement {
  const palette = CALLOUT_THEME[tone];
  return (
    <div
      style={{
        padding: '12px 14px',
        borderRadius: '10px',
        backgroundColor: palette.bg,
        border: `1px solid ${palette.border}`,
        fontSize: '13px',
        color: STORY_COLORS.text,
      }}
    >
      <div
        style={{
          fontWeight: 700,
          color: palette.title,
          marginBottom: '4px',
          fontSize: '12.5px',
        }}
      >
        {title}
      </div>
      <div style={{ color: STORY_COLORS.textSecondary }}>{children}</div>
    </div>
  );
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== 'undefined' && document.body) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.append(textarea);
    textarea.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      textarea.remove();
    }
  }
  return false;
}

export interface CodeBlockProps {
  readonly code: string;
  readonly label?: string;
  readonly language?: string;
  readonly maxHeight?: string;
}

export function CodeBlock({
  code,
  label,
  language = 'tsx',
  maxHeight,
}: CodeBlockProps): ReactElement {
  const [copied, setCopied] = useState(false);

  const handleCopy = (): void => {
    void copyTextToClipboard(code).then((ok) => {
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
    });
  };

  return (
    <div
      style={{
        borderRadius: '10px',
        border: `1px solid ${STORY_COLORS.codeBorder}`,
        backgroundColor: STORY_COLORS.codeBg,
        color: STORY_COLORS.codeText,
        overflow: 'clip',
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px',
          padding: '8px 12px',
          borderBottom: `1px solid ${STORY_COLORS.codeBorder}`,
          backgroundColor: STORY_COLORS.codeBgDeep,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '11.5px',
            fontWeight: 600,
            color: STORY_COLORS.codeMuted,
            fontFamily: STORY_FONT_MONO,
            minWidth: 0,
          }}
        >
          <span>{label ?? language}</span>
          {label ? (
            <span
              style={{
                padding: '1px 6px',
                borderRadius: '4px',
                backgroundColor: '#1e293b',
                color: '#cbd5e1',
                fontSize: '10.5px',
              }}
            >
              {language}
            </span>
          ) : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            aria-live="polite"
            style={{
              fontSize: '11px',
              color: '#86efac',
              minWidth: copied ? '44px' : '0px',
            }}
          >
            {copied ? 'Copied' : ''}
          </span>
          <button
            type="button"
            className="d-story-btn d-story-btn-dark"
            onClick={handleCopy}
            style={{ minBlockSize: '26px', padding: '3px 9px', fontSize: '11.5px' }}
          >
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
      </div>
      <pre
        style={{
          margin: 0,
          padding: '14px',
          overflowX: 'auto',
          overflowY: maxHeight ? 'auto' : 'visible',
          maxHeight,
          fontFamily: STORY_FONT_MONO,
          fontSize: '12px',
          lineHeight: 1.55,
          color: STORY_COLORS.codeText,
          scrollbarGutter: maxHeight ? 'stable' : undefined,
        }}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

export interface StoryTabItem {
  readonly id: string;
  readonly label: string;
  readonly badge?: string;
  readonly content: ReactNode;
}

export interface StoryTabsProps {
  readonly ariaLabel: string;
  readonly tabs: readonly StoryTabItem[];
  readonly defaultTabId?: string;
}

export function StoryTabs({
  ariaLabel,
  tabs,
  defaultTabId,
}: StoryTabsProps): ReactElement {
  const baseId = useId();
  const initialId = defaultTabId ?? tabs[0]?.id ?? '';
  const [activeId, setActiveId] = useState<string>(initialId);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === activeId),
  );
  const activeTab = tabs[activeIndex] ?? tabs[0];

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const target = tabs[nextIndex];
      if (target) {
        setActiveId(target.id);
        tabRefs.current[nextIndex]?.focus();
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        style={{
          display: 'flex',
          flexWrap: 'nowrap',
          overflowX: 'auto',
          gap: '4px',
          borderBottom: `1px solid ${STORY_COLORS.border}`,
        }}
      >
        {tabs.map((tab, index) => {
          const isSelected = tab.id === activeTab?.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`${baseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              className="d-story-tab"
              onClick={() => setActiveId(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              <span>{tab.label}</span>
              {tab.badge ? (
                <span
                  style={{
                    fontSize: '10.5px',
                    padding: '1px 6px',
                    borderRadius: '9999px',
                    backgroundColor: isSelected
                      ? STORY_COLORS.accentSoft
                      : STORY_COLORS.surfaceMuted,
                    color: isSelected
                      ? STORY_COLORS.accentText
                      : STORY_COLORS.textMuted,
                  }}
                >
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {activeTab ? (
        <div
          id={`${baseId}-panel-${activeTab.id}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeTab.id}`}
          style={{ minWidth: 0 }}
        >
          {activeTab.content}
        </div>
      ) : null}
    </div>
  );
}

export interface EventLogEntry {
  readonly id: number;
  readonly time: string;
  readonly kind: string;
  readonly detail: string;
  readonly tone?: BadgeTone;
}

export function formatEventTime(): string {
  const now = new Date();
  return now.toTimeString().slice(0, 8);
}

export function EventLogPanel({
  title = 'Live Callback & Event Log',
  entries,
  onClear,
  emptyText = 'Interact with the editor above to inspect live callbacks.',
}: {
  readonly title?: string;
  readonly entries: readonly EventLogEntry[];
  readonly onClear: () => void;
  readonly emptyText?: string;
}): ReactElement {
  return (
    <SurfaceCard
      title={title}
      actions={
        <button
          type="button"
          className="d-story-btn"
          onClick={onClear}
          disabled={entries.length === 0}
        >
          Clear ({entries.length})
        </button>
      }
      padding="0"
    >
      <div
        aria-live="polite"
        style={{
          maxBlockSize: '220px',
          overflowY: 'auto',
          scrollbarGutter: 'stable',
          overscrollBehavior: 'contain',
        }}
      >
        {entries.length === 0 ? (
          <p
            style={{
              margin: 0,
              padding: '16px 18px',
              fontSize: '12.5px',
              color: STORY_COLORS.textMuted,
            }}
          >
            {emptyText}
          </p>
        ) : (
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
            }}
          >
            {entries.map((entry) => (
              <li
                key={entry.id}
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: '10px',
                  padding: '8px 16px',
                  borderBottom: `1px solid ${STORY_COLORS.border}`,
                  fontSize: '12px',
                }}
              >
                <span
                  style={{
                    fontFamily: STORY_FONT_MONO,
                    fontSize: '11px',
                    color: STORY_COLORS.textMuted,
                    flexShrink: 0,
                  }}
                >
                  {entry.time}
                </span>
                <Badge tone={entry.tone ?? 'neutral'}>{entry.kind}</Badge>
                <span
                  style={{
                    color: STORY_COLORS.text,
                    fontFamily: STORY_FONT_MONO,
                    fontSize: '11.5px',
                    wordBreak: 'break-word',
                    minWidth: 0,
                  }}
                >
                  {entry.detail}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SurfaceCard>
  );
}
