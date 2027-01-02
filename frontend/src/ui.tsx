import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { LANGS, useI18n } from './i18n'
import type { ActionCode, Lang, Status } from './types'

const ICONS: Record<string, ReactNode> = {
  home: (
    <>
      <path d="M4 10.5 12 4l8 6.5V20H4z" fill="currentColor" opacity="0.18" stroke="none" />
      <path d="M3 10.5 12 3l9 7.5M5 9v11h14V9M10 20v-5h4v5" />
    </>
  ),
  learn: (
    <>
      <path d="M12 6c-2-1.5-5-2-8-1.5V18c3-.5 6 0 8 1.5z" fill="currentColor" opacity="0.18" stroke="none" />
      <path d="M12 6c-2-1.5-5-2-8-1.5V18c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V4.5c-3-.5-6 0-8 1.5zv13.5" />
    </>
  ),
  knowledge: (
    <>
      <circle cx="6" cy="5" r="2.4" fill="currentColor" opacity="0.18" stroke="none" />
      <circle cx="18" cy="4" r="2.4" fill="currentColor" opacity="0.18" stroke="none" />
      <circle cx="12" cy="19" r="2.4" fill="currentColor" opacity="0.18" stroke="none" />
      <circle cx="6" cy="5" r="2.4" />
      <circle cx="18" cy="4" r="2.4" />
      <circle cx="12" cy="19" r="2.4" />
      <path d="M7.6 6.8 10.8 17M16.8 5.8 13.2 17M8.4 5h7.2" />
    </>
  ),
  planner: (
    <>
      <rect x="3" y="4.5" width="18" height="16" rx="3" fill="currentColor" opacity="0.18" stroke="none" />
      <rect x="3" y="4.5" width="18" height="16" rx="3" />
      <path d="M8 3v3.5M16 3v3.5M3 10h18M8.5 14.5l2.2 2.2 4.3-4.3" />
    </>
  ),
  analytics: (
    <>
      <path d="M12 3a9 9 0 1 0 9 9h-9z" fill="currentColor" opacity="0.18" stroke="none" />
      <path d="M12 3a9 9 0 1 0 9 9h-9zM15.5 2.8a7 7 0 0 1 5.7 5.7h-5.7z" />
    </>
  ),
  graph: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="4" fill="currentColor" opacity="0.18" stroke="none" />
      <path d="M12 4v16M4 12h16M6 6c1 8 3 12 6 12s5-4 6-12" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" fill="currentColor" opacity="0.18" stroke="none" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  check: <path d="m5 13 4 4L19 7" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  lightbulb: <path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  refresh: <path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16v-4M12 8h.01" />
    </>
  ),
  sparkles: (
    <>
      <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
    </>
  ),
  play: <path d="m7 4 13 8-13 8z" />,
  logout: <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />,
  mail: (
    <>
      <rect x="2" y="4" width="20" height="16" rx="3" />
      <path d="m3 6 9 7 9-7" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  edit: <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />,
  trash: <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" />,
  shield: <path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10z" />,
  link: <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />,
  download: <path d="M12 3v12M7 10l5 5 5-5M4 21h16" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </>
  ),
  chevronDown: <path d="m6 9 6 6 6-6" />,
  expand: <path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  flame: <path d="M12 22c4 0 7-2.7 7-6.6 0-2.8-1.7-4.7-3.6-6.3C14 7.8 13 6.2 13 3c-3 1.6-5 4.5-5 7.5 0 1.5.5 2.7 1.3 3.7-.8-.2-1.6-.7-2.2-1.4C6.4 14 6 15.8 6 17.2 6 20.1 8.6 22 12 22z" />,
  book: <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5V5a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v13H6.5A2.5 2.5 0 0 0 4 19.5z" />,
  folder: (
    <>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="currentColor" opacity="0.18" stroke="none" />
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </>
  ),
  file: <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" />,
  mathFraction: (
    <>
      <text x="7" y="11" textAnchor="middle" fontSize="9" fontWeight="700" fill="currentColor" stroke="none">a</text>
      <line x1="4" y1="13" x2="10" y2="13" stroke="currentColor" strokeWidth="1.4" />
      <text x="7" y="20" textAnchor="middle" fontSize="9" fontWeight="700" fill="currentColor" stroke="none">b</text>
      <path d="M14 6l6 12M20 6l-6 12" />
    </>
  ),
  mathPercent: (
    <>
      <circle cx="7" cy="7" r="2.4" />
      <circle cx="17" cy="17" r="2.4" />
      <path d="M19 5 5 19" />
    </>
  ),
  mathProportion: (
    <>
      <path d="M4 8h16M4 16h16" />
      <circle cx="7" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="17" cy="12" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  mathEquation: (
    <>
      <circle cx="7" cy="9" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="7" cy="15" r="1.6" fill="currentColor" stroke="none" />
      <path d="M11 12h9" />
    </>
  ),
  mathExpression: (
    <>
      <path d="M8 5 4 12l4 7M16 5l4 7-4 7" />
      <path d="M10 9h4M10 15h4" />
    </>
  ),
  mathGeometry: (
    <>
      <path d="M12 4 21 20H3z" />
      <path d="M12 4v16" strokeDasharray="2 2" />
    </>
  ),
  mathCoordinate: (
    <>
      <path d="M4 20V4M4 20h16" />
      <path d="M8 16 12 10l4 3 4-6" />
    </>
  ),
  mathMeasure: (
    <>
      <path d="M3 16h18v3H3z" />
      <path d="M6 16v-3M9 16v-2M12 16v-3M15 16v-2M18 16v-3" />
    </>
  ),
  mathNumbers: (
    <>
      <path d="M7 4 5 20M17 4 15 20M3 9h18M2 15h18" />
    </>
  ),
  mathAlgebra: (
    <>
      <path d="M5 18 12 6l7 12" />
      <path d="M9 13h6" />
      <path d="M17 6l3 3-3 3" />
    </>
  ),
  mathTrig: <path d="M2 12c2-5 4-5 6 0s4 5 6 0 4-5 6 0" />,
  mathCalculus: (
    <>
      <path d="M15 4c-2.4 0-3.4 1.6-3.9 4.4L9.4 18c-.5 2.6-1.6 3.8-3.9 3.6" />
      <path d="M7 11h8" />
    </>
  ),
  planReview: (
    <>
      <path d="M21 12a9 9 0 1 1-2.6-6.4" />
      <path d="M21 3v6h-6" />
      <path d="m9 12 2.2 2.2 4.3-4.3" />
    </>
  ),
  planRecs: (
    <>
      <path d="M12 2l2.4 5.6L20.5 8.4l-4.6 4.1 1.2 6.5L12 16l-5.1 3 1.2-6.5L3.5 8.4l6.1-.8z" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
    </>
  ),
  planGoal: (
    <>
      <path d="M5 21V4" />
      <path d="M5 5h11l-2 4 2 4H5" />
      <circle cx="5" cy="21" r="1.5" fill="currentColor" stroke="none" />
    </>
  ),
  planTime: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
      <path d="M12 3v1.5M12 21v-1.5" />
    </>
  ),
  planKnowledge: (
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" />
      <path d="M4 5.5v16M8 7h8M8 11h8M8 15h5" />
    </>
  ),
}

export function Icon({
  name,
  size = 20,
  className = '',
  strokeWidth = 1.8,
  style,
}: {
  name: string
  size?: number
  className?: string
  strokeWidth?: number
  style?: CSSProperties
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
    >
      {ICONS[name] || null}
    </svg>
  )
}

export function LangMenu({
  onChange,
  align = 'right',
}: {
  onChange?: (code: Lang) => void
  align?: 'left' | 'right'
}) {
  const { lang, setLang } = useI18n()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const current = LANGS.find((item) => item.code === lang) || LANGS[0]

  useEffect(() => {
    if (!open) return
    const onPointer = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const pick = (code: Lang) => {
    setLang(code)
    setOpen(false)
    onChange?.(code)
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className="btn btn-soft btn-sm"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Language"
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="globe" size={16} />
        <span>{current.label}</span>
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div
          className={`absolute top-[calc(100%+6px)] z-50 min-w-40 rounded-xl border border-border bg-panel p-1.5 shadow-xl ${align === 'left' ? 'left-0' : 'right-0'}`}
          role="listbox"
          aria-label="Language"
        >
          {LANGS.map((item) => (
            <button
              key={item.code}
              type="button"
              role="option"
              aria-selected={lang === item.code}
              className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-[13.5px] transition ${lang === item.code ? 'font-semibold text-accent-text' : 'text-text-2 hover:bg-panel-2 hover:text-text'}`}
              onClick={() => pick(item.code)}
            >
              <span>{item.label}</span>
              {lang === item.code && <Icon name="check" size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className="shrink-0" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--accent)" />
      <path
        d="M9 23 16 8l7 15M11.6 18.5h8.8"
        stroke="var(--accent-ink)"
        strokeWidth="2.5"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Ring({
  value,
  size = 140,
  stroke = 10,
  color = 'var(--accent)',
  track = 'var(--border-strong)',
  children,
}: {
  value: number
  size?: number
  stroke?: number
  color?: string
  track?: string
  children?: ReactNode
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(100, value || 0))
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 1s cubic-bezier(.22,1,.36,1)' }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  )
}

export function PageHead({
  eyebrow,
  title,
  sub,
  children,
}: {
  eyebrow?: string
  title: string
  sub?: string
  children?: ReactNode
}) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {children && <div className="page-head-actions">{children}</div>}
    </header>
  )
}

/** Renders a dialog at the top of the page, so the mobile bottom bar stays under it. */
export function ModalPortal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body)
}

export function Loader({ label }: { label?: string }) {
  const { t } = useI18n()
  return (
    <div className="loader">
      <span className="spinner" />
      <span>{label || t('loading')}</span>
    </div>
  )
}

export function Skeleton({ className = '', lines = 3 }: { className?: string; lines?: number }) {
  return (
    <div className={`skeleton-block ${className}`.trim()}>
      <div className="flex flex-col gap-3">
        {Array.from({ length: lines }).map((_, i) => (
          <div key={i} className="skeleton skeleton-line" style={{ width: i === lines - 1 ? '60%' : '100%' }} />
        ))}
      </div>
    </div>
  )
}

export function ErrorBox({
  children,
  onRetry,
  retryLabel,
}: {
  children: ReactNode
  onRetry?: () => void
  retryLabel?: string
}) {
  const { t } = useI18n()
  return (
    <div className="error-box" role="alert">
      <Icon name="info" size={18} className="mt-0.5 shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
      {onRetry && (
        <button type="button" className="btn btn-soft btn-sm shrink-0" onClick={onRetry}>
          <Icon name="refresh" size={14} />
          {retryLabel || t('retry')}
        </button>
      )}
    </div>
  )
}

const ToastContext = createContext<(text: string) => void>(() => {})

/** Show a short confirmation message for a few seconds. */
export function useToast(): (text: string) => void {
  return useContext(ToastContext)
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; text: string }[]>([])
  const timers = useRef<number[]>([])

  const show = useCallback((text: string) => {
    const id = Date.now() + Math.random()
    setItems((prev) => [...prev.slice(-2), { id, text }])
    timers.current.push(window.setTimeout(() => setItems((prev) => prev.filter((item) => item.id !== id)), 3200))
  }, [])

  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), [])

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-24 z-[100] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end sm:px-0"
        aria-live="polite"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className="toast pointer-events-auto flex max-w-sm items-center gap-2 rounded-xl border border-border bg-panel px-3.5 py-2.5 text-sm font-medium text-text shadow-xl"
          >
            <Icon name="check" size={16} className="shrink-0 text-green" />
            <span className="min-w-0">{item.text}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function EmptyState({ icon = 'sparkles', title, text, children }: { icon?: string; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-ico">
        <Icon name={icon} size={26} />
      </div>
      <div className="empty-title">{title}</div>
      {text && <div className="empty-text">{text}</div>}
      {children}
    </div>
  )
}

export function ArrowLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="text-link">
      {children}
      <Icon name="arrowRight" size={15} />
    </Link>
  )
}

export function StatusBar({
  segments,
}: {
  segments: { key: string; value: number; label: string; color: string }[]
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0)
  if (total === 0) return null
  return (
    <div
      className="flex h-2.5 w-full gap-1 [&>span]:block [&>span]:h-full [&>span]:rounded-full"
      role="img"
      aria-label={segments.map((segment) => `${segment.label}: ${segment.value}`).join(', ')}
    >
      {segments
        .filter((segment) => segment.value > 0)
        .map((segment) => (
          <span
            key={segment.key}
            style={{ width: `${(segment.value / total) * 100}%`, background: segment.color }}
            title={`${segment.label}: ${segment.value}`}
          />
        ))}
    </div>
  )
}

export const STATUS_COLORS: Record<Status, string> = {
  UNASSESSED: 'var(--muted)',
  PROVISIONAL: 'var(--amber)',
  DEVELOPING: 'var(--blue)',
  ESTABLISHED: 'var(--green)',
  REQUIRES_REASSESSMENT: 'var(--orange)',
}

export function statusLabel(status: Status, t: (key: never) => string): string {
  return t(`status_${status}` as never)
}

export const ACTION_ICONS: Record<ActionCode, string> = {
  review: 'refresh',
  practice: 'play',
  diagnostic: 'target',
  recheck: 'eye',
}

/** Icon for a built-in topic, keyed by its stable slug so every language matches. */
const TOPIC_ICONS: Record<string, string> = {
  fractions: 'mathFraction',
  percents: 'mathPercent',
  proportions: 'mathProportion',
  expressions: 'mathExpression',
  identities: 'mathAlgebra',
  linear: 'mathEquation',
  systems: 'mathEquation',
  quadratics: 'mathEquation',
  functions: 'graph',
  quadratic_functions: 'graph',
  triangles: 'mathGeometry',
  similarity: 'mathGeometry',
  word_problems: 'lightbulb',
  natural_numbers: 'mathNumbers',
  decimals: 'mathFraction',
  area_volume: 'mathMeasure',
  average: 'mathNumbers',
  powers: 'mathNumbers',
  divisibility: 'mathNumbers',
  negative_numbers: 'mathNumbers',
  equations_basic: 'mathEquation',
  coordinates: 'mathCoordinate',
  powers_roots: 'mathNumbers',
  logarithms: 'graph',
  trigonometry: 'mathTrig',
  derivative: 'mathCalculus',
  exp_log_equations: 'mathEquation',
  integrals: 'mathCalculus',
  probability_statistics: 'analytics',
}

export function topicIcon(title: string, slug?: string | null): string {
  const bySlug = slug ? TOPIC_ICONS[slug] : undefined
  if (bySlug) return bySlug
  const t = (title || '').toLowerCase()
  if (t.includes('дроб') || t.includes('fraction') || t.includes('decimal')) return 'mathFraction'
  if (t.includes('процент') || t.includes('percent')) return 'mathPercent'
  if (t.includes('пропорц') || t.includes('proportion')) return 'mathProportion'
  if (t.includes('уравнен') || t.includes('equation') || t.includes('system')) return 'mathEquation'
  if (t.includes('выражен') || t.includes('скоб') || t.includes('expression') || t.includes('bracket')) return 'mathExpression'
  if (t.includes('функц') || t.includes('график') || t.includes('function') || t.includes('graph') || t.includes('parabola')) return 'graph'
  if (t.includes('геометр') || t.includes('треуголь') || t.includes('triangle') || t.includes('geometr') || t.includes('area') || t.includes('подоби') || t.includes('similar')) return 'mathGeometry'
  if (t.includes('координат') || t.includes('точк') || t.includes('coordinate') || t.includes('point')) return 'mathCoordinate'
  if (t.includes('площад') || t.includes('объ') || t.includes('масштаб') || t.includes('volume') || t.includes('measure') || t.includes('unit')) return 'mathMeasure'
  if (t.includes('тригонометр') || t.includes('trigonometry') || t.includes('trig')) return 'mathTrig'
  if (t.includes('логарифм') || t.includes('logarithm')) return 'graph'
  if (t.includes('производн') || t.includes('интеграл') || t.includes('derivative') || t.includes('integral') || t.includes('calculus')) return 'mathCalculus'
  if (t.includes('вероятн') || t.includes('статистик') || t.includes('probability') || t.includes('statistic')) return 'analytics'
  if (t.includes('задач') || t.includes('word problem')) return 'lightbulb'
  if (t.includes('алгебр') || t.includes('перемен') || t.includes('algebra') || t.includes('formula') || t.includes('identit') || t.includes('формул') || t.includes('тождеств')) return 'mathAlgebra'
  if (t.includes('средн') || t.includes('арифмет') || t.includes('числ') || t.includes('действ') || t.includes('number') || t.includes('divisib') || t.includes('power') || t.includes('natural') || t.includes('negative') || t.includes('average') || t.includes('mean')) return 'mathNumbers'
  return 'book'
}

export function fmtPercent(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return `${Math.round(value * 100)}%`
}

export function fmtDecimal(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined) return '—'
  return value.toFixed(digits).replace(/\.?0+$/, '') || '0'
}

export function fmtDate(iso: string | null | undefined, locale: string): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long' })
}

export function fmtDateTime(iso: string | null | undefined, locale: string): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function todayLabel(locale: string): string {
  return new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })
}

export function timeAgo(
  iso: string | null | undefined,
  t: (key: never, params?: Record<string, string | number>) => string,
): string {
  if (!iso) return '—'
  const diff = (Date.now() - new Date(iso).getTime()) / 1000
  if (diff < 60) return t('timeJustNow' as never)
  if (diff < 3600) return t('timeMinutesAgo' as never, { n: Math.floor(diff / 60) })
  if (diff < 86400) return t('timeHoursAgo' as never, { n: Math.floor(diff / 3600) })
  const days = Math.floor(diff / 86400)
  if (days === 1) return t('timeYesterday' as never)
  if (days < 30) return t('timeDaysAgo' as never, { n: days })
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export function apiErrorText(err: unknown, t: (key: never, params?: Record<string, string | number>) => string): string {
  const code = (err as { code?: string } | null)?.code || ''
  if (code === 'network') return t('err_network' as never)
  if (code === 'validation') return t('err_validation' as never)
  if (code === 'bad_credentials') return t('err_bad_credentials' as never)
  if (code === 'email_taken') return t('err_email_taken' as never)
  if (code === 'invalid_email') return t('err_invalid_email' as never)
  if (code === 'wrong_password') return t('err_wrong_password' as never)
  if (code === 'reset_token_invalid') return t('err_reset_token_invalid' as never)
  if (code === 'verify_token_invalid') return t('err_verify_token_invalid' as never)
  if (code === 'email_not_configured') return t('err_email_not_configured' as never)
  if (code === 'email_failed') return t('err_email_failed' as never)
  if (code === 'rate_limited') return t('err_rate_limited' as never)
  if (code === 'invalid_answer_format') return t('err_invalid_answer_format' as never)
  if (code.startsWith('invalid_question')) {
    const reason = code.replace(/^invalid_question:\s*/, '')
    return t('err_invalid_question' as never, { reason: reason || '—' })
  }
  if (code === 'built_in_content_is_read_only' || code === 'only_own_questions_can_be_edited' || code === 'forbidden') {
    return t('err_forbidden' as never)
  }
  if (code === 'import_empty' || code === 'import_too_large') return t('intImportInvalid' as never)
  if (code === 'structure_has_questions') return t('err_has_questions' as never)
  if (code === 'question_has_attempts') return t('err_has_attempts' as never)
  if (code === 'not_authenticated' || code === 'invalid_token' || code === 'token_expired') {
    return t('err_auth' as never)
  }
  if (
    code === 'question_not_found' ||
    code === 'skill_not_found' ||
    code === 'not_found' ||
    code === 'goal_not_found' ||
    code.startsWith('unknown_or_unavailable')
  ) {
    return t('err_not_found' as never)
  }
  return t('err_generic' as never)
}
