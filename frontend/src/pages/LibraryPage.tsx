import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError, apiDownload } from '../api'
import { useI18n } from '../i18n'
import { ErrorBox, Icon, Loader, PageHead, apiErrorText, timeAgo, useToast } from '../ui'
import type { LibraryFileItem, TreeResponse } from '../types'

const MAX_BYTES = 5 * 1024 * 1024

function bytesToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function formatSize(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))}`
}

function highlightSnippet(text: string, query: string) {
  const needle = query.trim()
  if (!needle) return text
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'))
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <mark key={index} className="rounded bg-accent-soft px-0.5 text-text">
        {part}
      </mark>
    ) : (
      part
    ),
  )
}

export default function LibraryPage() {
  const { t } = useI18n()
  const toast = useToast()
  const [files, setFiles] = useState<LibraryFileItem[] | null>(null)
  const [skillOptions, setSkillOptions] = useState<{ id: number; label: string }[]>([])
  const [linkSkill, setLinkSkill] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const loadFiles = useCallback(
    async (search = '') => {
      try {
        const trimmed = search.trim()
        const url = trimmed ? `/library/files?q=${encodeURIComponent(trimmed)}` : '/library/files'
        const res = await api<{ files: LibraryFileItem[] }>(url)
        setFiles(res.files)
      } catch (err) {
        setError(apiErrorText(err, t as never))
      }
    },
    [t],
  )

  useEffect(() => {
    const timer = setTimeout(() => void loadFiles(query), query.trim() ? 300 : 0)
    return () => clearTimeout(timer)
  }, [query, loadFiles])

  useEffect(() => {
    api<TreeResponse>('/knowledge/tree')
      .then((tree) => {
        const options: { id: number; label: string }[] = []
        for (const subject of tree.subjects) {
          for (const topic of subject.topics) {
            for (const concept of topic.concepts) {
              for (const group of concept.skill_groups) {
                for (const skill of group.skills) {
                  options.push({ id: skill.id, label: `${topic.title} · ${skill.title}` })
                }
              }
            }
          }
        }
        setSkillOptions(options)
      })
      .catch(() => setSkillOptions([]))
  }, [])

  const linkedLabel = useMemo(() => {
    const map = new Map<number, string>()
    for (const option of skillOptions) map.set(option.id, option.label)
    return map
  }, [skillOptions])

  const uploadError = (err: unknown): string => {
    if (err instanceof ApiError) {
      if (err.code === 'unsupported_file_type') return t('libUnsupported')
      if (err.code === 'file_too_large') return t('libTooLarge')
      if (err.code === 'library_limit') return t('libLimit')
      return apiErrorText(err, t as never)
    }
    return apiErrorText(err, t as never)
  }

  const upload = async (file: File) => {
    setError('')
    if (file.size > MAX_BYTES) {
      setError(t('libTooLarge'))
      return
    }
    setBusy(true)
    try {
      const dataBase64 = bytesToBase64(await file.arrayBuffer())
      await api('/library/files', {
        method: 'POST',
        body: {
          name: file.name,
          content_type: file.type || 'application/octet-stream',
          data_base64: dataBase64,
          skill_id: linkSkill ? Number(linkSkill) : null,
        },
      })
      toast(t('libUploaded'))
      await loadFiles(query)
    } catch (err) {
      setError(uploadError(err))
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const download = async (file: LibraryFileItem) => {
    setError('')
    try {
      await apiDownload(`/library/files/${file.id}/download`, file.name)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }

  const rename = async (file: LibraryFileItem) => {
    const name = window.prompt(t('libRenamePrompt'), file.name)?.trim()
    if (!name || name === file.name) return
    setError('')
    try {
      await api(`/library/files/${file.id}`, { method: 'PATCH', body: { name } })
      toast(t('libSaved'))
      await loadFiles(query)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }

  const relink = async (file: LibraryFileItem, value: string) => {
    setError('')
    try {
      await api(`/library/files/${file.id}`, {
        method: 'PATCH',
        body: { skill_id: value ? Number(value) : null },
      })
      toast(t('libSaved'))
      await loadFiles(query)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }

  const remove = async (file: LibraryFileItem) => {
    if (!window.confirm(t('libDeleteConfirm', { name: file.name }))) return
    setError('')
    try {
      await api(`/library/files/${file.id}`, { method: 'DELETE' })
      toast(t('libDeleted'))
      await loadFiles(query)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }

  return (
    <div className="page">
      <PageHead eyebrow={t('library')} title={t('libTitle')} sub={t('libSub')} />

      <section className="card p-5">
        <div className="card-head">
          <div>
            <h2 className="card-title">{t('libUpload')}</h2>
            <div className="card-sub">{t('libUploadHint')}</div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted sm:max-w-md">
            <span>{t('libLinkSkill')}</span>
            <select className="input w-full" value={linkSkill} onChange={(e) => setLinkSkill(e.target.value)}>
              <option value="">{t('libNoLink')}</option>
              {skillOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            accept=".pdf,.docx,.png,.jpg,.jpeg,.txt,.md"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void upload(file)
            }}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <Icon name="plus" size={16} />
            {t('libUpload')}
          </button>
        </div>
      </section>

      {error && (
        <ErrorBox
          onRetry={() => {
            setError('')
            void loadFiles(query)
          }}
        >
          {error}
        </ErrorBox>
      )}

      <section className="card p-5">
        <label className="flex flex-col gap-1 text-xs text-muted">
          <span>{t('libSearch')}</span>
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">
              <Icon name="search" size={16} />
            </span>
            <input
              type="text"
              inputMode="search"
              className="input w-full pr-10 pl-9"
              value={query}
              maxLength={80}
              placeholder={t('libSearchPlaceholder')}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md px-2 py-1 text-xs text-muted hover:text-text"
                aria-label={t('searchClear')}
                title={t('searchClear')}
                onClick={() => setQuery('')}
              >
                ×
              </button>
            )}
          </div>
        </label>
        <div className="mt-1.5 text-xs text-muted">{t('libSearchHint')}</div>
        {query.trim() && files && files.length > 0 && (
          <div className="mt-2 text-xs text-muted">{t('libSearchFound', { count: files.length })}</div>
        )}

        <div className="mt-4">
        {!files ? (
          <Loader />
        ) : files.length === 0 ? (
          <div className="mini-empty">
            <Icon name={query.trim() ? 'search' : 'folder'} size={16} />{' '}
            {query.trim() ? t('libSearchNothing') : t('libEmpty')}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {files.map((file) => (
              <div
                key={file.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-panel-2 p-4 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="mt-0.5 text-accent-text">
                    <Icon name="file" size={20} />
                  </span>
                  <div className="min-w-0">
                    <div className="break-words text-sm font-semibold">{file.name}</div>
                    <div className="mt-0.5 text-xs text-muted">
                      {t('libSize', { size: formatSize(file.size_bytes) })} · {timeAgo(file.created_at, t as never)}
                    </div>
                    {file.snippet && (
                      <div className="mt-2 rounded-lg bg-panel px-3 py-2 text-xs leading-relaxed break-words text-text-2 whitespace-pre-wrap">
                        {highlightSnippet(file.snippet, query)}
                      </div>
                    )}
                    <label className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span>{t('libChangeLink')}</span>
                      <select
                        className="input w-auto max-w-full py-1 text-xs"
                        value={file.skill_id ? String(file.skill_id) : ''}
                        onChange={(e) => void relink(file, e.target.value)}
                      >
                        <option value="">{t('libNoLink')}</option>
                        {skillOptions.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      {file.skill_id !== null && !linkedLabel.has(file.skill_id) && file.skill_title && (
                        <span>{file.skill_title}</span>
                      )}
                    </label>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => void download(file)}>
                    <Icon name="download" size={15} />
                    {t('libDownload')}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title={t('libRename')}
                    aria-label={t('libRename')}
                    onClick={() => void rename(file)}
                  >
                    <Icon name="edit" size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title={t('delete')}
                    aria-label={t('delete')}
                    onClick={() => void remove(file)}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
        </div>
      </section>
    </div>
  )
}
