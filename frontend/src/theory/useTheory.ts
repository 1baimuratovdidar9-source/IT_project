import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { apiErrorText } from '../ui'
import { useI18n } from '../i18n'
import type { EditState, TheoryCard, TheoryResponse } from './types'

export function useTheory(topicId: number, skillId: number | null) {
  const { t } = useI18n()
  const [data, setData] = useState<TheoryResponse | null>(null)
  const [error, setError] = useState('')
  const [edit, setEdit] = useState<EditState | null>(null)
  const [actionError, setActionError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams({ topic_id: String(topicId) })
      if (skillId !== null) query.set('skill_id', String(skillId))
      const res = await api<TheoryResponse>(`/knowledge/theory?${query.toString()}`)
      setData(res)
      setError('')
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }, [topicId, skillId, t])

  useEffect(() => {
    void load()
  }, [load])

  const startCreate = () => {
    setActionError('')
    setNote('')
    setEdit({ id: null, title: '', body: '', formulas: '' })
  }

  const startEdit = (card: TheoryCard) => {
    setActionError('')
    setNote('')
    setEdit({ id: card.id, title: card.title, body: card.body, formulas: card.formulas.join('\n') })
  }

  const save = async () => {
    if (!edit) return
    if (!edit.title.trim() || !edit.body.trim()) {
      setActionError(t('err_validation'))
      return
    }
    setBusy(true)
    setActionError('')
    try {
      const payload = {
        title: edit.title.trim(),
        body: edit.body.trim(),
        formulas: edit.formulas.split('\n').map((line) => line.trim()).filter(Boolean),
      }
      if (edit.id === null) {
        await api('/knowledge/theory', {
          method: 'POST',
          body: { ...payload, topic_id: skillId === null ? topicId : null, skill_id: skillId },
        })
      } else {
        await api(`/knowledge/theory/${edit.id}`, { method: 'PATCH', body: payload })
      }
      setEdit(null)
      setNote(t('theorySaved'))
      await load()
    } catch (err) {
      setActionError(apiErrorText(err, t as never))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (card: TheoryCard) => {
    if (!window.confirm(t('theoryDeleteConfirm'))) return
    setBusy(true)
    setActionError('')
    try {
      await api(`/knowledge/theory/${card.id}`, { method: 'DELETE' })
      await load()
    } catch (err) {
      setActionError(apiErrorText(err, t as never))
    } finally {
      setBusy(false)
    }
  }

  return { data, error, edit, setEdit, actionError, note, busy, startCreate, startEdit, save, remove, t }
}
