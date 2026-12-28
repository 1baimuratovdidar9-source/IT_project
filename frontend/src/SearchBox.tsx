import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api } from './api'
import { useI18n } from './i18n'
import { Icon, apiErrorText } from './ui'
import type { SearchResults } from './types'

const MIN_LEN = 2
const DEBOUNCE_MS = 250

function ResultRow({ to, icon, title, sub }: { to: string; icon: string; title: string; sub?: string }) {
  return (
    <Link
      to={to}
      className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 transition hover:bg-panel-2 max-[900px]:min-h-[44px]"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-text">
        <Icon name={icon} size={15} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-semibold text-text">{title}</span>
        {sub && <span className="block truncate text-[11.5px] text-muted">{sub}</span>}
      </span>
      <Icon name="chevronRight" size={15} className="shrink-0 text-muted" />
    </Link>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <div className="px-2.5 pt-2 pb-1 text-[10.5px] font-bold tracking-[0.1em] text-muted uppercase">{label}</div>
      {children}
    </div>
  )
}

export default function SearchBox() {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResults | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const trimmed = query.trim()
  const active = trimmed.length >= MIN_LEN

  useEffect(() => {
    if (!active) {
      setResults(null)
      setLoading(false)
      setError('')
      return
    }
    let alive = true
    setLoading(true)
    const timer = window.setTimeout(() => {
      api<SearchResults>(`/search?q=${encodeURIComponent(trimmed)}`)
        .then((res) => {
          if (!alive) return
          setResults(res)
          setError('')
        })
        .catch((err) => {
          if (!alive) return
          setResults(null)
          setError(apiErrorText(err, t as never))
        })
        .finally(() => {
          if (alive) setLoading(false)
        })
    }, DEBOUNCE_MS)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [active, trimmed, t])

  const clear = () => {
    setQuery('')
    setResults(null)
    setError('')
    inputRef.current?.focus()
  }

  return (
    <div className="relative">
      <form role="search" className="relative" onSubmit={(e) => e.preventDefault()}>
        <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" aria-hidden="true">
          <Icon name="search" size={17} />
        </span>
        <input
          ref={inputRef}
          type="search"
          className="input pr-11 pl-10 max-[900px]:min-h-[44px] [&::-webkit-search-cancel-button]:hidden"
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchLabel')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') clear()
          }}
        />
        {query && (
          <button
            type="button"
            className="icon-btn absolute top-1/2 right-1.5 -translate-y-1/2"
            onClick={clear}
            aria-label={t('searchClear')}
          >
            <Icon name="x" size={16} />
          </button>
        )}
      </form>

      {active && (
        <div className="mt-2 rounded-2xl border border-border bg-panel p-1.5 shadow-card" aria-live="polite">
          {loading && !results ? (
            <div className="flex items-center gap-2 px-2.5 py-3 text-[13px] text-muted">
              <span className="spinner size-4" aria-hidden="true" />
              {t('searchLoading')}
            </div>
          ) : error ? (
            <div className="px-2.5 py-3 text-[13px] text-muted">{error}</div>
          ) : results && results.total === 0 ? (
            <div className="flex items-center gap-2 px-2.5 py-3 text-[13px] text-muted">
              <Icon name="info" size={15} />
              {t('searchEmpty')}
            </div>
          ) : results ? (
            <div className={`flex flex-col ${loading ? 'opacity-60' : ''}`}>
              {results.topics.length > 0 && (
                <Group label={t('searchTopics')}>
                  {results.topics.map((item) => (
                    <ResultRow
                      key={`topic-${item.id}`}
                      to={`/learn?theory=${item.id}`}
                      icon="book"
                      title={item.title}
                      sub={item.subject_title}
                    />
                  ))}
                </Group>
              )}
              {results.skills.length > 0 && (
                <Group label={t('searchSkills')}>
                  {results.skills.map((item) => (
                    <ResultRow
                      key={`skill-${item.id}`}
                      to={`/learn?skill=${item.id}`}
                      icon="learn"
                      title={item.title}
                      sub={item.topic_title}
                    />
                  ))}
                </Group>
              )}
              {results.theory.length > 0 && (
                <Group label={t('searchTheory')}>
                  {results.theory.map((item) => {
                    const to = item.topic_id
                      ? `/learn?theory=${item.topic_id}${item.skill_id ? `&theorySkill=${item.skill_id}` : ''}`
                      : `/learn?skill=${item.skill_id}`
                    return (
                      <ResultRow
                        key={`theory-${item.id}`}
                        to={to}
                        icon="book"
                        title={item.title}
                        sub={[item.topic_title, item.skill_title].filter(Boolean).join(' · ')}
                      />
                    )
                  })}
                </Group>
              )}
              {results.files.length > 0 && (
                <Group label={t('searchFiles')}>
                  {results.files.map((item) => (
                    <ResultRow
                      key={`file-${item.id}`}
                      to="/library"
                      icon="file"
                      title={item.name}
                      sub={[item.topic_title, item.skill_title].filter(Boolean).join(' · ')}
                    />
                  ))}
                </Group>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
