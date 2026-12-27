import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError, apiDownload } from '../api'
import { useI18n } from '../i18n'
import { ErrorBox, Icon, Loader, PageHead, apiErrorText, timeAgo } from '../ui'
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

export default function LibraryPage() {
  const { t } = useI18n()
  const [files, setFiles] = useState<LibraryFileItem[] | null>(null)
  const [skillOptions, setSkillOptions] = useState<{ id: number; label: string }[]>([])
  const [linkSkill, setLinkSkill] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const loadFiles = useCallback(async () => {
    try {
      const res = await api<{ files: LibraryFileItem[] }>('/library/files')
      setFiles(res.files)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }, [t])

  useEffect(() => {
    void loadFiles()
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
  }, [loadFiles])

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
    setNotice('')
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
      setNotice(t('libUploaded'))
      await loadFiles()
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
      setNotice(t('libSaved'))
      await loadFiles()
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
      setNotice(t('libSaved'))
      await loadFiles()
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }

  const remove = async (file: LibraryFileItem) => {
    if (!window.confirm(t('libDeleteConfirm', { name: file.name }))) return
    setError('')
    try {
      await api(`/library/files/${file.id}`, { method: 'DELETE' })
      setNotice(t('libDeleted'))
      await loadFiles()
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

      {error && <ErrorBox>{error}</ErrorBox>}
      {notice && (
        <div className="flex items-center gap-1.5 text-sm font-semibold text-green">
          <Icon name="check" size={16} />
          {notice}
        </div>
      )}

      <section className="card p-5">
        {!files ? (
          <Loader />
        ) : files.length === 0 ? (
          <div className="mini-empty">
            <Icon name="folder" size={16} /> {t('libEmpty')}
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
      </section>
    </div>
  )
}
