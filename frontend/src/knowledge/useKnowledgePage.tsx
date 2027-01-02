import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, apiDownload } from '../api'
import { NodeModal, type ModalState } from './NodeModal'
import { SkillRow } from './SkillRow'
import { SkillDetailPanel } from './SkillDetailPanel'
import { useIsWide, STATUS_ORDER, ENDPOINT, type NodeKind, chipClass } from './helpers'
import { useI18n } from '../i18n'
import {
  ErrorBox,
  Icon,
  Loader,
  ModalPortal,
  PageHead,
  Skeleton,
  STATUS_COLORS,
  topicIcon,
  StatusBar,
  apiErrorText,
  fmtDate,
  fmtDecimal,
  fmtPercent,
  statusLabel,
  useToast,
} from '../ui'
import KnowledgeGraph, { type KnowledgeRelationItem, type MapFilter } from '../KnowledgeGraph'
import type { LibraryFileItem, SkillDetail, Status, TreeResponse, TreeSkill, TreeSubject } from '../types'


export function useKnowledgePage() {
  const { t, locale } = useI18n()
  const toast = useToast()
  const navigate = useNavigate()

  const [tree, setTree] = useState<TreeResponse | null>(null)
  const [relations, setRelations] = useState<KnowledgeRelationItem[]>([])
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [detail, setDetail] = useState<SkillDetail | null>(null)
  const [skillFiles, setSkillFiles] = useState<LibraryFileItem[]>([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [modal, setModal] = useState<ModalState | null>(null)
  const [modalError, setModalError] = useState('')
  const [modalBusy, setModalBusy] = useState(false)
  const [recalcBusy, setRecalcBusy] = useState(false)
  const [openTopics, setOpenTopics] = useState<Set<number>>(() => new Set())
  const [tab, setTab] = useState<'map' | 'tree'>('map')
  const [filter, setFilter] = useState<MapFilter>('all')
  const [mapSearch, setMapSearch] = useState('')
  const [mapFull, setMapFull] = useState(false)
  const [mapHintOpen, setMapHintOpen] = useState(() => {
    try {
      return localStorage.getItem('astra_map_hint_v1') !== '1'
    } catch {
      return true
    }
  })
  const isWide = useIsWide()

  const dismissMapHint = () => {
    setMapHintOpen(false)
    try {
      localStorage.setItem('astra_map_hint_v1', '1')
    } catch {
      /* ignore */
    }
  }

  const loadDetail = useCallback(
    async (skillId: number) => {
      setDetailLoading(true)
      try {
        const [skillDetail, files] = await Promise.all([
          api<SkillDetail>(`/knowledge/skills/${skillId}`),
          api<{ files: LibraryFileItem[] }>(`/library/files?skill_id=${skillId}`),
        ])
        setDetail(skillDetail)
        setSkillFiles(files.files)
      } catch (err) {
        setError(apiErrorText(err, t as never))
      } finally {
        setDetailLoading(false)
      }
    },
    [t],
  )

  const reload = useCallback(async () => {
    try {
      const [data, rel] = await Promise.all([
        api<TreeResponse>('/knowledge/tree'),
        api<{ relations: KnowledgeRelationItem[] }>('/knowledge/relations'),
      ])
      setTree(data)
      setRelations(rel.relations)
      setError('')
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }, [t])

  useEffect(() => {
    void reload()
  }, [reload])

  const openSkill = (skillId: number) => {
    setSelectedId(skillId)
    setDetail(null)
    setSkillFiles([])
    void loadDetail(skillId)
  }

  const summary = useMemo(() => {
    const counts: Record<Status, number> = {
      UNASSESSED: 0,
      PROVISIONAL: 0,
      DEVELOPING: 0,
      ESTABLISHED: 0,
      REQUIRES_REASSESSMENT: 0,
    }
    if (!tree) return counts
    for (const subject of tree.subjects) {
      for (const topic of subject.topics) {
        for (const concept of topic.concepts) {
          for (const group of concept.skill_groups) {
            for (const skill of group.skills) counts[skill.state.status] += 1
          }
        }
      }
    }
    return counts
  }, [tree])

  const totalSkills = Object.values(summary).reduce((s, n) => s + n, 0)

  const flatSkills = useMemo(
    () =>
      tree
        ? tree.subjects.flatMap((subject) =>
            subject.topics.flatMap((topic) =>
              topic.concepts.flatMap((concept) => concept.skill_groups.flatMap((group) => group.skills)),
            ),
          )
        : [],
    [tree],
  )
  const gapsCount = useMemo(() => flatSkills.filter((skill) => skill.is_blind_spot).length, [flatSkills])
  const checkedCount = totalSkills - summary.UNASSESSED
  const matchesFilter = useCallback(
    (skill: TreeSkill) =>
      filter === 'all' || (filter === 'gaps' ? !!skill.is_blind_spot : skill.state.status === filter),
    [filter],
  )
  const shownCount = filter === 'all' ? totalSkills : flatSkills.filter(matchesFilter).length
  const mapQuery = mapSearch.trim().toLowerCase()
  const mapMatches = useMemo(() => {
    const list: { id: number; title: string }[] = []
    if (!tree || !mapQuery) return list
    for (const subject of tree.subjects) {
      for (const topic of subject.topics) {
        const topicHit = topic.title.toLowerCase().includes(mapQuery)
        for (const concept of topic.concepts) {
          for (const group of concept.skill_groups) {
            for (const skill of group.skills) {
              if (!matchesFilter(skill)) continue
              if (!topicHit && !skill.title.toLowerCase().includes(mapQuery)) continue
              list.push({ id: skill.id, title: skill.title })
            }
          }
        }
      }
    }
    return list
  }, [tree, mapQuery, matchesFilter])

  const closeDetail = useCallback(() => {
    setSelectedId(null)
    setDetail(null)
  }, [])

  useEffect(() => {
    if (selectedId === null && !mapFull) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (selectedId !== null) closeDetail()
      else setMapFull(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedId, mapFull, closeDetail])

  const toggleTopic = (topicId: number) => {
    setOpenTopics((prev) => {
      const next = new Set(prev)
      if (next.has(topicId)) next.delete(topicId)
      else next.add(topicId)
      return next
    })
  }

  const topicStats = (topic: TreeSubject['topics'][number]) => {
    const skills = topic.concepts.flatMap((concept) => concept.skill_groups.flatMap((group) => group.skills))
    const solved = skills.reduce((sum, skill) => sum + skill.state.attempts_count, 0)
    const rated = skills.filter((skill) => skill.state.mastery !== null)
    const avg =
      rated.length > 0
        ? rated.reduce((sum, skill) => sum + (skill.state.mastery as number), 0) / rated.length
        : null
    return { solved, avg, count: skills.length }
  }

  const openModal = (state: ModalState) => {
    setModalError('')
    setModal(state)
  }

  const runModal = async (title: string, description: string) => {
    if (!modal) return
    setModalBusy(true)
    setModalError('')
    try {
      await modal.submit(title, description)
      setModal(null)
      toast(t('toastSaved'))
      await reload()
      if (selectedId) await loadDetail(selectedId)
    } catch (err) {
      setModalError(apiErrorText(err, t as never))
    } finally {
      setModalBusy(false)
    }
  }

  const askDelete = async (kind: NodeKind, id: number, title: string) => {
    if (!window.confirm(t('kmDeleteConfirm', { title }))) return
    setError('')
    try {
      await api(`/knowledge/${ENDPOINT[kind]}/${id}`, { method: 'DELETE' })
      if (selectedId === id) {
        setSelectedId(null)
        setDetail(null)
      }
      toast(t('toastDeleted'))
      await reload()
    } catch (err) {
      setError(apiErrorText(err, t as never))
    }
  }

  const askRename = (kind: NodeKind, id: number, title: string, description = '') =>
    openModal({
      title: t('kmRenameTitle'),
      withDescription: false,
      initialTitle: title,
      initialDescription: description,
      submit: async (nextTitle) => {
        await api(`/knowledge/${ENDPOINT[kind]}/${id}`, { method: 'PATCH', body: { title: nextTitle } })
      },
    })

  const addSubject = () =>
    openModal({
      title: t('kmAddSubject'),
      withDescription: true,
      initialTitle: '',
      initialDescription: '',
      submit: async (title, description) => {
        await api('/knowledge/subjects', { method: 'POST', body: { title, description, language: 'ru' } })
      },
    })

  const addTopic = (subject: TreeSubject) =>
    openModal({
      title: t('kmAddTopic'),
      withDescription: true,
      initialTitle: '',
      initialDescription: '',
      submit: async (title, description) => {
        await api('/knowledge/topics', { method: 'POST', body: { subject_id: subject.id, title, description } })
      },
    })

  const addConcept = (topicId: number) =>
    openModal({
      title: t('kmAddConcept'),
      withDescription: true,
      initialTitle: '',
      initialDescription: '',
      submit: async (title, description) => {
        await api('/knowledge/concepts', { method: 'POST', body: { topic_id: topicId, title, description } })
      },
    })

  const addGroup = (conceptId: number) =>
    openModal({
      title: t('kmAddGroup'),
      withDescription: false,
      initialTitle: '',
      initialDescription: '',
      submit: async (title) => {
        await api('/knowledge/skill-groups', { method: 'POST', body: { concept_id: conceptId, title } })
      },
    })

  const addSkill = (groupId: number) =>
    openModal({
      title: t('kmAddSkill'),
      withDescription: true,
      initialTitle: '',
      initialDescription: '',
      submit: async (title, description) => {
        await api('/knowledge/skills', { method: 'POST', body: { skill_group_id: groupId, title, description } })
      },
    })

  const recalc = async () => {
    setRecalcBusy(true)
    setError('')
    try {
      await api('/knowledge/recalculate', { method: 'POST' })
      toast(t('kmRecalcDone'))
      await reload()
      if (selectedId) await loadDetail(selectedId)
    } catch (err) {
      setError(apiErrorText(err, t as never))
    } finally {
      setRecalcBusy(false)
    }
  }



  return {
    addConcept,
    addGroup,
    addSkill,
    addSubject,
    addTopic,
    askDelete,
    askRename,
    checkedCount,
    closeDetail,
    detail,
    detailLoading,
    dismissMapHint,
    error,
    filter,
    flatSkills,
    gapsCount,
    isWide,
    loadDetail,
    locale,
    mapFull,
    mapHintOpen,
    mapMatches,
    mapQuery,
    mapSearch,
    matchesFilter,
    modal,
    modalBusy,
    modalError,
    navigate,
    openModal,
    openSkill,
    openTopics,
    recalc,
    recalcBusy,
    relations,
    reload,
    runModal,
    selectedId,
    setDetail,
    setDetailLoading,
    setError,
    setFilter,
    setMapFull,
    setMapHintOpen,
    setMapSearch,
    setModal,
    setModalBusy,
    setModalError,
    setOpenTopics,
    setRecalcBusy,
    setRelations,
    setSelectedId,
    setSkillFiles,
    setTab,
    setTree,
    shownCount,
    skillFiles,
    summary,
    t,
    tab,
    toast,
    toggleTopic,
    topicStats,
    totalSkills,
    tree,
  }
}
