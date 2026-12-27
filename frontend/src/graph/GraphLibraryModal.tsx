import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '../i18n'
import { Icon, apiErrorText } from '../ui'
import { deleteGraph, getGraph, listGraphs, setGraphShare, type GraphDetail, type GraphSummary } from './api'
import { loadShareLinks, saveShareLinks } from './storage'

interface Props {
  onClose: () => void
  onOpen: (graph: GraphDetail) => void
}

/** "My graphs" dialog: open, share with a read-only link, or delete a graph. */
export default function GraphLibraryModal({ onClose, onOpen }: Props) {
  const { t, locale } = useI18n()
  const [list, setList] = useState<GraphSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [links, setLinks] = useState<Record<number, string>>(() => loadShareLinks())
  const [copiedId, setCopiedId] = useState<number | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const graphs = await listGraphs()
      setList(graphs)
      setLinks((prev) => {
        const next: Record<number, string> = {}
        for (const graph of graphs) {
          if (graph.shared && prev[graph.id]) next[graph.id] = prev[graph.id]
        }
        saveShareLinks(next)
        return next
      })
    } catch (err) {
      setError(apiErrorText(err, t))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key)
    setActionError('')
    try {
      await action()
    } catch (err) {
      setActionError(apiErrorText(err, t))
    } finally {
      setBusy(null)
    }
  }

  const dropLink = (id: number) => {
    setLinks((prev) => {
      const next = { ...prev }
      delete next[id]
      saveShareLinks(next)
      return next
    })
  }

  const openEntry = (id: number) =>
    run(`open:${id}`, async () => {
      onOpen(await getGraph(id))
    })

  const toggleShare = (entry: GraphSummary) =>
    run(`share:${entry.id}`, async () => {
      const result = await setGraphShare(entry.id, !entry.shared)
      setList((prev) => prev.map((item) => (item.id === entry.id ? { ...item, shared: result.shared } : item)))
      if (result.shared && result.token) {
        const link = `${window.location.origin}/g/${result.token}`
        setLinks((prev) => {
          const next = { ...prev, [entry.id]: link }
          saveShareLinks(next)
          return next
        })
      } else {
        dropLink(entry.id)
      }
    })

  const removeEntry = (entry: GraphSummary) => {
    if (!window.confirm(t('graphSavedDeleteConfirm', { name: entry.name }))) return
    void run(`delete:${entry.id}`, async () => {
      await deleteGraph(entry.id)
      setList((prev) => prev.filter((item) => item.id !== entry.id))
      dropLink(entry.id)
    })
  }

  const copyLink = async (id: number, link: string) => {
    try {
      await navigator.clipboard.writeText(link)
      setCopiedId(id)
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800)
    } catch {
      setActionError(t('graphShareCopyFailed'))
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal max-w-2xl"
        role="dialog"
        aria-modal="true"
        aria-label={t('graphSavedTitle')}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="modal-title">{t('graphSavedTitle')}</div>
            <div className="card-sub">{t('graphSavedLocalNote')}</div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              className="icon-btn size-9"
              onClick={() => void refresh()}
              disabled={loading}
              title={t('graphSavedRefresh')}
              aria-label={t('graphSavedRefresh')}
            >
              <Icon name="refresh" size={16} />
            </button>
            <button type="button" className="icon-btn size-9" onClick={onClose} title={t('close')} aria-label={t('close')}>
              <Icon name="x" size={16} />
            </button>
          </div>
        </div>

        {actionError && (
          <div className="error-box" role="alert">
            <Icon name="info" size={18} />
            <span>{actionError}</span>
          </div>
        )}

        {error ? (
          <div className="error-box" role="alert">
            <Icon name="info" size={18} />
            <span className="flex-1">{error}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refresh()}>
              {t('retry')}
            </button>
          </div>
        ) : loading && list.length === 0 ? (
          <div className="loader">
            <span className="spinner" />
            <span>{t('loading')}</span>
          </div>
        ) : list.length === 0 ? (
          <div className="empty">
            <div className="empty-ico">
              <Icon name="book" size={22} />
            </div>
            <div className="empty-text">{t('graphSavedEmpty')}</div>
          </div>
        ) : (
          <div className="flex max-h-[62vh] flex-col gap-2.5 overflow-y-auto pr-0.5">
            {list.map((entry) => {
              const link = links[entry.id] ?? ''
              const isBusy = busy !== null && busy.endsWith(`:${entry.id}`)
              const isOpening = busy === `open:${entry.id}`
              return (
                <article key={entry.id} className="flex flex-col gap-3 rounded-xl border border-border bg-panel-2 p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-semibold text-text">{entry.name}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-muted">
                        <span>{entry.mode === 'geometry' ? t('graphModeGeometry') : t('graphModeGraph')}</span>
                        <span>·</span>
                        <span>
                          {new Date(entry.updated_at).toLocaleString(locale, {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      {(entry.topic_title || entry.skill_title) && (
                        <div className="mt-1 text-[11.5px] text-muted">
                          {t('graphSavedAssoc')}: {[entry.topic_title, entry.skill_title].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={isBusy}
                        onClick={() => void openEntry(entry.id)}
                      >
                        {isOpening ? <span className="spinner size-3.5" /> : <Icon name="arrowRight" size={14} />}
                        {t('graphSavedLoad')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        disabled={isBusy}
                        onClick={() => void toggleShare(entry)}
                      >
                        <Icon name={entry.shared ? 'eye' : 'link'} size={14} />
                        {entry.shared ? t('graphShareOff') : t('graphShareOn')}
                      </button>
                      <button
                        type="button"
                        className="icon-btn size-8"
                        disabled={isBusy}
                        onClick={() => removeEntry(entry)}
                        aria-label={t('graphSavedDelete')}
                        title={t('graphSavedDelete')}
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  </div>

                  {entry.shared && (
                    <div className="flex flex-col gap-2 rounded-lg border border-border bg-panel p-2.5">
                      {link ? (
                        <>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              className="input h-8 min-w-[180px] flex-1 px-2 py-1 font-mono text-[11.5px]"
                              value={link}
                              readOnly
                              onFocus={(event) => event.target.select()}
                              aria-label={t('graphShareOn')}
                            />
                            <button
                              type="button"
                              className="btn btn-soft btn-sm shrink-0"
                              onClick={() => void copyLink(entry.id, link)}
                            >
                              <Icon name={copiedId === entry.id ? 'check' : 'link'} size={14} />
                              {copiedId === entry.id ? t('graphShareCopied') : t('graphShareCopy')}
                            </button>
                            <a className="btn btn-soft btn-sm shrink-0" href={link} target="_blank" rel="noreferrer">
                              <Icon name="eye" size={14} />
                              {t('graphShareOpenLink')}
                            </a>
                          </div>
                          <span className="text-[11.5px] text-muted">{t('graphShareHint')}</span>
                        </>
                      ) : (
                        <span className="text-[11.5px] text-muted">
                          {t('graphShareHint')} {t('graphShareRotate')}
                        </span>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t('close')}
          </button>
        </div>
      </div>
    </div>
  )
}
