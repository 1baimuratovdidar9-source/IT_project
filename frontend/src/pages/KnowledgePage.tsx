import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, apiDownload } from '../api'
import { NodeModal, type ModalState } from '../knowledge/NodeModal'
import { SkillRow } from '../knowledge/SkillRow'
import { SkillDetailPanel } from '../knowledge/SkillDetailPanel'
import { useIsWide, STATUS_ORDER, ENDPOINT, type NodeKind, chipClass } from '../knowledge/helpers'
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

import { useKnowledgePage } from '../knowledge/useKnowledgePage'

export default function KnowledgePage() {
  const {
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
  } = useKnowledgePage()

  if (!tree) {
    return (
      <div className="page">
        <PageHead eyebrow={t('kmEyebrow')} title={t('kmTitle')} />
        {error ? <ErrorBox onRetry={() => void reload()}>{error}</ErrorBox> : (
          <div className="grid gap-4">
            <Skeleton lines={3} />
            <Skeleton lines={6} />
          </div>
        )}
      </div>
    )
  }

  const actions = 'flex shrink-0 flex-wrap items-center gap-1.5 max-[900px]:min-w-0 max-[900px]:shrink'

  const mapFilters: { key: MapFilter; label: string; count: number }[] = [
    { key: 'all', label: t('kmFilterAll'), count: totalSkills },
    { key: 'gaps', label: t('kmFilterGaps'), count: gapsCount },
    { key: 'UNASSESSED', label: statusLabel('UNASSESSED', t as never), count: summary.UNASSESSED },
    { key: 'REQUIRES_REASSESSMENT', label: statusLabel('REQUIRES_REASSESSMENT', t as never), count: summary.REQUIRES_REASSESSMENT },
    { key: 'ESTABLISHED', label: statusLabel('ESTABLISHED', t as never), count: summary.ESTABLISHED },
  ]

  return (
    <div className="page">
      <PageHead eyebrow={t('kmEyebrow')} title={t('kmTitle')} sub={t('kmSub')} />

      {error && <ErrorBox onRetry={() => void reload()}>{error}</ErrorBox>}

      <div
        className="flex w-full max-w-sm gap-1 rounded-xl border border-border bg-panel-2 p-1 max-[900px]:max-w-none"
        role="tablist"
        aria-label={t('kmTitle')}
      >
        {(['map', 'tree'] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[13.5px] font-semibold transition max-[900px]:min-h-[44px] ${
              tab === key ? 'bg-panel text-text shadow-sm' : 'text-muted hover:text-text'
            }`}
            onClick={() => setTab(key)}
          >
            <Icon name={key === 'map' ? 'knowledge' : 'book'} size={15} />
            {t(key === 'map' ? 'kmTabMap' : 'kmTabTree')}
          </button>
        ))}
      </div>

      {tab === 'map' && (
        <div
          className={`grid grid-cols-1 items-start gap-4 ${
            selectedId !== null && isWide ? 'min-[901px]:grid-cols-[minmax(0,1fr)_420px]' : ''
          }`}
        >
          <div className="flex min-w-0 flex-col gap-4">
            <section className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display text-[15.5px] font-bold">{t('anStatuses')}</span>
                <span className="rec-meta">{t('anColSkills')}: {totalSkills}</span>
              </div>
              <div className="mt-3">
                <StatusBar
                  segments={STATUS_ORDER.map((status) => ({
                    key: status,
                    value: summary[status],
                    label: statusLabel(status, t as never),
                    color: STATUS_COLORS[status],
                  }))}
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {STATUS_ORDER.map((status) => (
                  <button
                    key={status}
                    type="button"
                    className={chipClass(filter === status)}
                    aria-pressed={filter === status}
                    onClick={() => setFilter((prev) => (prev === status ? 'all' : status))}
                  >
                    <span className="type-dot" style={{ background: STATUS_COLORS[status] }} />
                    {statusLabel(status, t as never)} <b>{summary[status]}</b>
                  </button>
                ))}
              </div>
              <div className="thinking mt-2.5">{t('kmStatusFilterHint')}</div>
            </section>

            <section className="card p-5">
              <div className="card-head">
                <div>
                  <h2 className="card-title">{t('kmGraphTitle')}</h2>
                  <div className="card-sub">{t('kmGraphSub')}</div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="chip chip-sm">{t('kmCheckedN', { n: checkedCount, total: totalSkills })}</span>
                  <span className="chip chip-sm">{t('kmGapsN', { n: gapsCount })}</span>
                </div>
              </div>

              {!isWide && mapHintOpen && (
                <div className="hint-box mt-4">
                  <Icon name="info" size={15} className="shrink-0" />
                  <span className="min-w-0 flex-1">{t('kmMapPhoneHint')}</span>
                  <button type="button" className="btn btn-soft btn-sm shrink-0 max-[900px]:min-h-[44px]" onClick={dismissMapHint}>
                    {t('gotIt')}
                  </button>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-panel-2 px-3.5 py-2.5 transition focus-within:border-accent-text focus-within:ring-[3px] focus-within:ring-accent-soft min-[560px]:max-w-md">
                  <Icon name="search" size={16} className="shrink-0 text-muted" />
                  <input
                    className="min-w-0 flex-1 border-0 bg-transparent text-sm text-text outline-none placeholder:text-muted"
                    value={mapSearch}
                    onChange={(e) => setMapSearch(e.target.value)}
                    placeholder={t('kmMapSearch')}
                    aria-label={t('kmMapSearch')}
                  />
                  {mapSearch && (
                    <button type="button" className="icon-btn size-7" onClick={() => setMapSearch('')} aria-label={t('close')}>
                      <Icon name="x" size={15} />
                    </button>
                  )}
                </div>
                {mapQuery && <span className="chip chip-sm">{t('kmShownN', { n: mapMatches.length, total: totalSkills })}</span>}
              </div>
              {mapQuery && mapMatches.length === 0 && (
                <div className="mini-empty mt-3">
                  <Icon name="search" size={16} /> {t('kmMapSearchEmpty')}
                </div>
              )}
              {mapQuery && mapMatches.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {mapMatches.slice(0, 6).map((match) => (
                    <button
                      key={match.id}
                      type="button"
                      className="chip chip-sm cursor-pointer transition hover:border-border-strong hover:text-text max-[900px]:min-h-[40px]"
                      onClick={() => openSkill(match.id)}
                    >
                      {match.title}
                    </button>
                  ))}
                  {mapMatches.length > 6 && <span className="text-[11.5px] text-muted">+{mapMatches.length - 6}</span>}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label={t('kmFilterLabel')}>
                {mapFilters.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={chipClass(filter === item.key)}
                    aria-pressed={filter === item.key}
                    onClick={() => setFilter(item.key)}
                  >
                    {item.label} <b>{item.count}</b>
                  </button>
                ))}
                {filter !== 'all' && (
                  <span className="text-[11.5px] text-muted">{t('kmShownN', { n: shownCount, total: totalSkills })}</span>
                )}
                <button
                  type="button"
                  className="btn btn-soft btn-sm ml-auto hidden max-[900px]:inline-flex max-[900px]:min-h-[44px]"
                  onClick={() => setMapFull(true)}
                >
                  <Icon name="expand" size={14} />
                  {t('kmMapFull')}
                </button>
              </div>

              <div className="mt-4">
                <KnowledgeGraph
                  tree={tree}
                  relations={relations}
                  selectedId={selectedId}
                  onSelect={openSkill}
                  filter={filter}
                  compact={selectedId !== null && isWide}
                  search={mapQuery}
                />
              </div>
            </section>
          </div>

          {selectedId !== null && isWide && (
            <aside
              className="sticky top-4 flex max-h-[calc(100vh-2rem)] min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-panel shadow-card"
              aria-label={detail?.skill.title || t('kmDetails')}
            >
              {<SkillDetailPanel detail={detail} detailLoading={detailLoading} closeDetail={closeDetail} t={t} locale={locale} skillFiles={skillFiles} setError={setError} openSkill={openSkill} />}
            </aside>
          )}
        </div>
      )}

      {mapFull && (
        <ModalPortal>
          <div className="fixed inset-0 z-[70] flex flex-col bg-bg text-text" role="dialog" aria-modal="true" aria-label={t('kmGraphTitle')}>
            <div className="flex items-center justify-between gap-2 border-b border-border bg-bg-soft px-4 py-2.5">
              <div className="min-w-0">
                <div className="font-display text-[15px] font-bold">{t('kmGraphTitle')}</div>
                <div className="text-[11.5px] text-muted">{t('kmMapFullHint')}</div>
              </div>
              <button
                type="button"
                className="icon-btn shrink-0 max-[900px]:size-[44px]"
                onClick={() => setMapFull(false)}
                aria-label={t('kmClose')}
              >
                <Icon name="x" size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-[#060a10] p-2">
              <KnowledgeGraph tree={tree} relations={relations} selectedId={selectedId} onSelect={openSkill} filter={filter} search={mapQuery} fullscreen />
            </div>
          </div>
        </ModalPortal>
      )}

      {selectedId !== null && !isWide && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[80] flex items-end justify-center bg-black/55 backdrop-blur-sm"
            role="presentation"
            onClick={closeDetail}
          >
            <div
              className="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl border border-border bg-panel shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-label={detail?.skill.title || t('kmDetails')}
              onClick={(e) => e.stopPropagation()}
            >
              {<SkillDetailPanel detail={detail} detailLoading={detailLoading} closeDetail={closeDetail} t={t} locale={locale} skillFiles={skillFiles} setError={setError} openSkill={openSkill} />}
            </div>
          </div>
        </ModalPortal>
      )}

      {tab === 'tree' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="thinking max-w-md">{t('kmBuiltinNote')}</div>
            <div className={actions}>
              <button
                type="button"
                className="btn btn-ghost btn-sm max-[900px]:min-h-[44px]"
                onClick={() => void recalc()}
                disabled={recalcBusy}
              >
                <Icon name="refresh" size={14} />
                {t('kmRecalc')}
              </button>
              <button type="button" className="btn btn-soft btn-sm max-[900px]:min-h-[44px]" onClick={addSubject}>
                <Icon name="plus" size={14} />
                {t('kmAddSubject')}
              </button>
            </div>
          </div>
        {tree.subjects.map((subject) => (
          <section className="card p-5" key={subject.id}>
            <div className="card-head">
              <div>
                <div className="eyebrow">{subject.is_builtin ? t('kmTitle') : t('kmOwnBadge')}</div>
                <h2 className="card-title">{subject.title}</h2>
                <div className="card-sub">{subject.description}</div>
              </div>
              {subject.editable && (
                <div className={actions}>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => addTopic(subject)}>
                    <Icon name="plus" size={14} />
                    {t('kmAddTopic')}
                  </button>
                  <button type="button" className="icon-btn" onClick={() => askRename('subject', subject.id, subject.title)} title={t('kmRename')} aria-label={t('kmRename')}>
                    <Icon name="edit" size={15} />
                  </button>
                  <button type="button" className="icon-btn" onClick={() => void askDelete('subject', subject.id, subject.title)} title={t('kmDelete')} aria-label={t('kmDelete')}>
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              )}
            </div>

            {subject.topics.length === 0 && <div className="mini-empty mt-3">{t('kmNoSkills')}</div>}

            <div className="mt-4 flex flex-col gap-3">
              {subject.topics.map((topic) => {
                const isOpen = openTopics.has(topic.id)
                const stats = topicStats(topic)
                return (
                  <div className="overflow-hidden rounded-xl border border-border bg-panel-2" key={topic.id}>
                    <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 cursor-pointer items-start justify-between gap-3 text-left"
                        aria-expanded={isOpen}
                        onClick={() => toggleTopic(topic.id)}
                      >
                        <span className="flex min-w-0 flex-col gap-1">
                          <span className="flex items-center gap-2">
                            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-text">
                              <Icon name={topicIcon(topic.title)} size={15} />
                            </span>
                            <span className="font-display text-[15px] font-bold">{topic.title}</span>
                          </span>
                          {topic.description && <span className="text-[13px] leading-relaxed text-text-2">{topic.description}</span>}
                          <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                            <span>{t('kmSolvedN', { n: stats.solved })}</span>
                            <span>{stats.avg === null ? t('kmAvgNoData') : t('kmAvgProgress', { pct: fmtPercent(stats.avg) })}</span>
                            <span>{t('topicSkillCount', { n: stats.count })}</span>
                          </span>
                          {stats.avg !== null && (
                            <div className="bar mt-1.5 h-1 w-full max-w-xs">
                              <span style={{ width: `${Math.round(stats.avg * 100)}%`, background: 'var(--accent)' }} />
                            </div>
                          )}
                        </span>
                        <span className="mt-0.5 shrink-0 text-muted">
                          <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={16} />
                        </span>
                      </button>
                      {subject.editable && (
                        <div className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5">
                          <button type="button" className="btn btn-soft btn-sm" onClick={() => addConcept(topic.id)}>
                            <Icon name="plus" size={13} />
                            {t('kmAddConcept')}
                          </button>
                          <button type="button" className="icon-btn" onClick={() => askRename('topic', topic.id, topic.title)} title={t('kmRename')} aria-label={t('kmRename')}>
                            <Icon name="edit" size={15} />
                          </button>
                          <button type="button" className="icon-btn" onClick={() => void askDelete('topic', topic.id, topic.title)} title={t('kmDelete')} aria-label={t('kmDelete')}>
                            <Icon name="trash" size={15} />
                          </button>
                        </div>
                      )}
                    </div>

                    {isOpen &&
                      topic.concepts.map((concept) => (
                        <div className="border-t border-border bg-panel px-4 py-4" key={concept.id}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{concept.title}</span>
                            {subject.editable && (
                              <div className={actions}>
                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => addGroup(concept.id)}>
                                  <Icon name="plus" size={13} />
                                  {t('kmAddGroup')}
                                </button>
                                <button type="button" className="icon-btn" onClick={() => askRename('concept', concept.id, concept.title)} title={t('kmRename')} aria-label={t('kmRename')}>
                                  <Icon name="edit" size={14} />
                                </button>
                                <button type="button" className="icon-btn" onClick={() => void askDelete('concept', concept.id, concept.title)} title={t('kmDelete')} aria-label={t('kmDelete')}>
                                  <Icon name="trash" size={14} />
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="mt-3 flex flex-col gap-4">
                            {concept.skill_groups.map((group) => (
                              <div key={group.id}>
                                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-sm font-semibold">{group.title}</span>
                                  {subject.editable && (
                                    <div className={actions}>
                                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => addSkill(group.id)}>
                                        <Icon name="plus" size={13} />
                                        {t('kmAddSkill')}
                                      </button>
                                      <button type="button" className="icon-btn" onClick={() => askRename('group', group.id, group.title)} title={t('kmRename')} aria-label={t('kmRename')}>
                                        <Icon name="edit" size={14} />
                                      </button>
                                      <button type="button" className="icon-btn" onClick={() => void askDelete('group', group.id, group.title)} title={t('kmDelete')} aria-label={t('kmDelete')}>
                                        <Icon name="trash" size={14} />
                                      </button>
                                    </div>
                                  )}
                                </div>
                                <div className="flex flex-col gap-2">{group.skills.map((skill) => <SkillRow key={skill.id} skill={skill} editable={subject.editable} t={t} openSkill={openSkill} askRename={askRename} askDelete={askDelete} />)}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                  </div>
                )
              })}
            </div>
          </section>
        ))}
        </div>
      )}

      {modal && (
        <NodeModal
          state={modal}
          error={modalError}
          busy={modalBusy}
          onClose={() => setModal(null)}
          onSubmit={(title, description) => void runModal(title, description)}
        />
      )}
    </div>
  )
}
