import { useMemo, useState } from 'react'
import { Icon, STATUS_COLORS, fmtPercent, statusLabel } from './ui'
import { useI18n } from './i18n'
import type { Status, TreeResponse } from './types'

export interface KnowledgeRelationItem {
  id: number
  skill_id: number
  skill_title: string
  related_skill_id: number
  related_skill_title: string
  type: string
}

interface SkillNode {
  id: number
  title: string
  x: number
  y: number
  r: number
  status: Status
  mastery: number | null
  topicId: number
  topicTitle: string
}

interface TopicNode {
  id: number
  title: string
  x: number
  y: number
  angle: number
  skills: SkillNode[]
  solved: number
  avg: number | null
}

interface RelationEdge {
  id: number
  fromId: number
  toId: number
  d: string
}

const STATUS_ORDER: Status[] = ['ESTABLISHED', 'DEVELOPING', 'PROVISIONAL', 'UNASSESSED', 'REQUIRES_REASSESSMENT']

const W = 1160
const C = W / 2
const R_TOPIC = 330
const TOPIC_R = 44
const SKILL_GAP = 34
const ROOT_R = 74

function nodeRadius(mastery: number | null): number {
  if (mastery === null) return 5.5
  return 5.5 + Math.max(0, Math.min(1, mastery)) * 4.5
}

function wrapTitle(title: string, maxChars = 14, maxLines = 4): string[] {
  const words = title.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (next.length <= maxChars) {
      current = next
      continue
    }
    if (current) lines.push(current)
    current = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word
  }
  if (current) lines.push(current)
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  const last = kept[maxLines - 1]
  kept[maxLines - 1] = `${last.slice(0, Math.max(1, maxChars - 1))}…`
  return kept
}

export default function KnowledgeGraph({
  tree,
  relations,
  selectedId,
  onSelect,
}: {
  tree: TreeResponse
  relations: KnowledgeRelationItem[]
  selectedId: number | null
  onSelect: (skillId: number) => void
}) {
  const { t } = useI18n()
  const [zoom, setZoom] = useState(1)
  const [hovered, setHovered] = useState<
    | { kind: 'skill'; id: number }
    | { kind: 'topic'; id: number }
    | { kind: 'root' }
    | null
  >(null)
  const [focusTopic, setFocusTopic] = useState<number | null>(null)

  const { rootTitle, topics, byId, edges, subjectCount } = useMemo(() => {
    const subjects = tree.subjects
    const activeSubjects = subjects.filter((subject) => subject.topics.length > 0)
    const rawTopics = activeSubjects.flatMap((subject) =>
      subject.topics.map((topic) => ({
        id: topic.id,
        title: topic.title,
        skills: topic.concepts.flatMap((concept) => concept.skill_groups.flatMap((group) => group.skills)),
      })),
    )
    const filled = rawTopics.filter((topic) => topic.skills.length > 0)
    const count = Math.max(1, filled.length)
    const list: TopicNode[] = []
    const skillList: SkillNode[] = []

    filled.forEach((topic, topicIndex) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * topicIndex) / count
      const tx = C + Math.cos(angle) * R_TOPIC
      const ty = C + Math.sin(angle) * R_TOPIC
      const dirX = Math.cos(angle)
      const dirY = Math.sin(angle)
      const skills: SkillNode[] = topic.skills.map((skill, skillIndex) => {
        const dist = TOPIC_R + 26 + skillIndex * SKILL_GAP
        const node: SkillNode = {
          id: skill.id,
          title: skill.title,
          x: tx + dirX * dist,
          y: ty + dirY * dist,
          r: nodeRadius(skill.state.mastery),
          status: skill.state.status,
          mastery: skill.state.mastery,
          topicId: topic.id,
          topicTitle: topic.title,
        }
        skillList.push(node)
        return node
      })
      const solved = topic.skills.reduce((sum, skill) => sum + skill.state.attempts_count, 0)
      const rated = topic.skills.filter((skill) => skill.state.mastery !== null)
      const avg =
        rated.length > 0
          ? rated.reduce((sum, skill) => sum + (skill.state.mastery as number), 0) / rated.length
          : null
      list.push({ id: topic.id, title: topic.title, x: tx, y: ty, angle, skills, solved, avg })
    })

    const map = new Map(skillList.map((node) => [node.id, node]))
    const edgeList: RelationEdge[] = relations
      .map((relation) => {
        const from = map.get(relation.skill_id)
        const to = map.get(relation.related_skill_id)
        if (!from || !to || from.id === to.id) return null
        const mx = (from.x + to.x) / 2
        const my = (from.y + to.y) / 2
        const dx = to.x - from.x
        const dy = to.y - from.y
        const dist = Math.hypot(dx, dy) || 1
        const bend = Math.min(46, dist * 0.16) * (from.id < to.id ? 1 : -1)
        const cx = mx + (-dy / dist) * bend
        const cy = my + (dx / dist) * bend
        return {
          id: relation.id,
          fromId: from.id,
          toId: to.id,
          d: `M${from.x.toFixed(1)} ${from.y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`,
        }
      })
      .filter((edge): edge is RelationEdge => edge !== null)

    return {
      rootTitle: activeSubjects.length === 1 ? activeSubjects[0].title : 'Astra',
      topics: list,
      byId: map,
      edges: edgeList,
      subjectCount: subjects.length,
    }
  }, [tree, relations])

  const zoomed = (value: number) => (value - C) * zoom + C
  const topicById = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics])

  if (topics.length === 0) {
    return <div className="mini-empty">{t('kmGraphEmpty')}</div>
  }

  const hoveredSkill =
    hovered?.kind === 'skill' ? (byId.get(hovered.id) ?? null) : selectedId !== null ? (byId.get(selectedId) ?? null) : null
  const hoveredTopic = hovered?.kind === 'topic' ? (topicById.get(hovered.id) ?? null) : null
  const activeSkills = new Set<number>()
  if (hovered?.kind === 'skill') activeSkills.add(hovered.id)
  if (selectedId !== null) activeSkills.add(selectedId)
  const activeRelationNode = hovered?.kind === 'skill' ? hovered.id : selectedId

  const topicDimmed = (topicId: number) => focusTopic !== null && topicId !== focusTopic
  const skillDimmed = (node: SkillNode) => focusTopic !== null && node.topicId !== focusTopic

  const tooltip = (() => {
    if (hoveredSkill) {
      return { x: zoomed(hoveredSkill.x), y: zoomed(hoveredSkill.y) }
    }
    if (hoveredTopic) return { x: zoomed(hoveredTopic.x), y: zoomed(hoveredTopic.y) }
    return null
  })()

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_290px]">
      <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-panel-2">
        <div className="relative">
          <div className="overflow-x-auto">
            <svg
              className="block h-auto w-full min-[720px]:min-w-0 max-[720px]:min-w-[720px]"
              viewBox={`0 0 ${W} ${W}`}
              role="img"
              aria-label={t('kmGraphTitle')}
            >
              <defs>
                <pattern id="kg-dots" width="28" height="28" patternUnits="userSpaceOnUse">
                  <circle cx="1.5" cy="1.5" r="1" fill="var(--border-strong)" opacity="0.4" />
                </pattern>
                <radialGradient id="kg-glow" cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="var(--accent)" style={{ stopOpacity: 'var(--graph-glow)' }} />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="kg-root" cx="35%" cy="30%" r="80%">
                  <stop offset="0%" stopColor="var(--accent-strong)" />
                  <stop offset="100%" stopColor="var(--accent)" />
                </radialGradient>
              </defs>
              <rect x="0" y="0" width={W} height={W} fill="url(#kg-dots)" />
              <rect x="0" y="0" width={W} height={W} fill="url(#kg-glow)" />

              <g transform={`translate(${C} ${C}) scale(${zoom}) translate(${-C} ${-C})`}>
                {/* subject -> topic lines */}
                {topics.map((topic) => (
                  <line
                    key={`root-${topic.id}`}
                    x1={C + Math.cos(topic.angle) * ROOT_R}
                    y1={C + Math.sin(topic.angle) * ROOT_R}
                    x2={topic.x}
                    y2={topic.y}
                    stroke={focusTopic === topic.id ? 'var(--accent-text)' : 'var(--graph-edge)'}
                    strokeWidth={focusTopic === topic.id ? 2 : 1.2}
                    opacity={topicDimmed(topic.id) ? 0.3 : 0.8}
                  />
                ))}

                {/* topic -> skill lines */}
                {topics.map((topic) =>
                  topic.skills.map((skill) => (
                    <line
                      key={`t-${skill.id}`}
                      x1={topic.x}
                      y1={topic.y}
                      x2={skill.x}
                      y2={skill.y}
                      stroke="var(--border-strong)"
                      strokeWidth={1.1}
                      opacity={skillDimmed(skill) ? 0.18 : 0.55}
                    />
                  )),
                )}

                {/* skill -> skill prerequisite links */}
                {edges.map((edge) => {
                  const active = activeRelationNode === edge.fromId || activeRelationNode === edge.toId
                  const dim = focusTopic !== null && (() => {
                    const from = byId.get(edge.fromId)
                    const to = byId.get(edge.toId)
                    return !!from && !!to && from.topicId !== focusTopic && to.topicId !== focusTopic
                  })()
                  return (
                    <path
                      key={edge.id}
                      d={edge.d}
                      fill="none"
                      stroke={active ? 'var(--accent-text)' : 'var(--graph-edge)'}
                      strokeWidth={active ? 2.2 : 1.25}
                      strokeLinecap="round"
                      opacity={dim ? 0.14 : active ? 1 : 0.75}
                    />
                  )
                })}

                {/* topic circles */}
                {topics.map((topic) => {
                  const dim = topicDimmed(topic.id)
                  const active = focusTopic === topic.id || hovered?.kind === 'topic' && hovered.id === topic.id
                  const lines = wrapTitle(topic.title)
                  const startY = -(lines.length - 1) * 4.8
                  return (
                    <g
                      key={`topic-${topic.id}`}
                      role="button"
                      tabIndex={0}
                      className="cursor-pointer"
                      opacity={dim ? 0.26 : 1}
                      onClick={() => setFocusTopic((prev) => (prev === topic.id ? null : topic.id))}
                      onMouseEnter={() => setHovered({ kind: 'topic', id: topic.id })}
                      onMouseLeave={() => setHovered((prev) => (prev?.kind === 'topic' && prev.id === topic.id ? null : prev))}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          setFocusTopic((prev) => (prev === topic.id ? null : topic.id))
                        }
                      }}
                      aria-label={`${topic.title}: ${t('topicSkillCount', { n: topic.skills.length })}`}
                    >
                      {active && <circle cx={topic.x} cy={topic.y} r={TOPIC_R + 7} fill="var(--accent)" opacity="0.14" />}
                      <circle
                        cx={topic.x}
                        cy={topic.y}
                        r={TOPIC_R}
                        fill="var(--panel)"
                        stroke={active ? 'var(--accent-text)' : 'var(--border-strong)'}
                        strokeWidth={active ? 2.4 : 1.5}
                      />
                      <text textAnchor="middle" className="pointer-events-none fill-text text-[8.8px] font-bold">
                        {lines.map((line, i) => (
                          <tspan key={i} x={topic.x} y={topic.y + startY + i * 9.6 + 3}>
                            {line}
                          </tspan>
                        ))}
                      </text>
                    </g>
                  )
                })}

                {/* root: subject */}
                <g
                  role="button"
                  tabIndex={0}
                  className="cursor-pointer"
                  onClick={() => setFocusTopic(null)}
                  onMouseEnter={() => setHovered({ kind: 'root' })}
                  onMouseLeave={() => setHovered((prev) => (prev?.kind === 'root' ? null : prev))}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setFocusTopic(null)
                    }
                  }}
                  aria-label={rootTitle}
                >
                  <circle cx={C} cy={C} r={ROOT_R + 12} fill="var(--accent)" opacity="0.12" />
                  <circle cx={C} cy={C} r={ROOT_R} fill="url(#kg-root)" stroke="var(--border-strong)" strokeWidth="1.5" />
                  <text
                    textAnchor="middle"
                    x={C}
                    y={C - 4}
                    className="pointer-events-none fill-[#10170a] font-display text-[15px] font-extrabold"
                  >
                    {rootTitle.length > 12 ? `${rootTitle.slice(0, 11)}…` : rootTitle}
                  </text>
                  <text
                    textAnchor="middle"
                    x={C}
                    y={C + 14}
                    className="pointer-events-none fill-[#10170a] text-[10px] font-semibold"
                    opacity="0.75"
                  >
                    {t('topicSkillCount', { n: byId.size })}
                  </text>
                </g>

                {/* skill circles */}
                {topics.map((topic) =>
                  topic.skills.map((skill) => {
                    const isSelected = selectedId === skill.id
                    const isHovered = hovered?.kind === 'skill' && hovered.id === skill.id
                    const color = STATUS_COLORS[skill.status]
                    const dim = skillDimmed(skill) && !isSelected
                    return (
                      <g
                        key={`skill-${skill.id}`}
                        className="cursor-pointer"
                        opacity={dim ? 0.22 : 1}
                        onClick={() => {
                          setFocusTopic(topic.id)
                          onSelect(skill.id)
                        }}
                        onMouseEnter={() => setHovered({ kind: 'skill', id: skill.id })}
                        onMouseLeave={() => setHovered((prev) => (prev?.kind === 'skill' && prev.id === skill.id ? null : prev))}
                        onFocus={() => setHovered({ kind: 'skill', id: skill.id })}
                        onBlur={() => setHovered((prev) => (prev?.kind === 'skill' && prev.id === skill.id ? null : prev))}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            setFocusTopic(topic.id)
                            onSelect(skill.id)
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        aria-label={`${skill.title}${skill.mastery !== null ? ` — ${fmtPercent(skill.mastery)}` : ''}`}
                      >
                        {(isSelected || isHovered) && (
                          <circle cx={skill.x} cy={skill.y} r={skill.r + 7} fill={color} opacity="0.2" />
                        )}
                        <circle
                          cx={skill.x}
                          cy={skill.y}
                          r={skill.r}
                          fill={color}
                          fillOpacity={skill.mastery === null ? 0.6 : 0.96}
                          stroke={isSelected ? 'var(--accent-text)' : 'var(--panel)'}
                          strokeWidth={isSelected ? 2.6 : 1.6}
                        />
                        <circle cx={skill.x} cy={skill.y} r={Math.max(skill.r + 9, 18)} fill="transparent" />
                      </g>
                    )
                  }),
                )}
              </g>
            </svg>
          </div>

          {/* hover tooltip */}
          {tooltip && hoveredSkill && (
            <div
              className="pointer-events-none absolute z-10 w-56 -translate-x-1/2 -translate-y-[calc(100%+16px)] rounded-xl border border-border bg-panel px-3 py-2.5 shadow-card"
              style={{
                left: `${Math.min(88, Math.max(12, (tooltip.x / W) * 100))}%`,
                top: `${Math.min(92, Math.max(16, (tooltip.y / W) * 100))}%`,
              }}
            >
              <div className="text-[13px] leading-snug font-semibold text-text">{hoveredSkill.title}</div>
              <div className="mt-0.5 text-[11px] text-muted">{hoveredSkill.topicTitle}</div>
              <div className="mt-1.5 flex items-center gap-1.5 text-xs">
                <span className="type-dot" style={{ background: STATUS_COLORS[hoveredSkill.status] }} />
                <span className="text-text-2">{statusLabel(hoveredSkill.status, t as never)}</span>
                <b className="ml-auto text-text">
                  {hoveredSkill.mastery === null ? t('kmGraphNoMastery') : fmtPercent(hoveredSkill.mastery)}
                </b>
              </div>
            </div>
          )}

          {tooltip && hoveredTopic && (
            <div
              className="pointer-events-none absolute z-10 w-60 -translate-x-1/2 -translate-y-[calc(100%+22px)] rounded-xl border border-border bg-panel px-3 py-2.5 shadow-card"
              style={{
                left: `${Math.min(88, Math.max(12, (tooltip.x / W) * 100))}%`,
                top: `${Math.min(92, Math.max(16, (tooltip.y / W) * 100))}%`,
              }}
            >
              <div className="text-[13px] leading-snug font-semibold text-text">{hoveredTopic.title}</div>
              <div className="mt-1 text-[11.5px] text-text-2">{t('topicSkillCount', { n: hoveredTopic.skills.length })}</div>
              <div className="mt-0.5 text-[11.5px] text-muted">
                {t('kmSolvedN', { n: hoveredTopic.solved })} ·{' '}
                {hoveredTopic.avg === null ? t('kmAvgNoData') : t('kmAvgProgress', { pct: fmtPercent(hoveredTopic.avg) })}
              </div>
              <div className="mt-1.5 text-[10.5px] text-muted">{t('kmGraphTopicHint')}</div>
            </div>
          )}

          {/* zoom controls */}
          <div className="absolute right-3 bottom-3 flex flex-col gap-1.5">
            <button
              type="button"
              className="icon-btn border border-border bg-panel shadow-card"
              onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.2) * 100) / 100))}
              aria-label={t('kmGraphZoomIn')}
              title={t('kmGraphZoomIn')}
            >
              <Icon name="plus" size={16} />
            </button>
            <button
              type="button"
              className="icon-btn border border-border bg-panel shadow-card"
              onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.2) * 100) / 100))}
              aria-label={t('kmGraphZoomOut')}
              title={t('kmGraphZoomOut')}
            >
              <span className="text-lg leading-none font-bold">−</span>
            </button>
            <button
              type="button"
              className="icon-btn border border-border bg-panel shadow-card"
              onClick={() => {
                setZoom(1)
                setFocusTopic(null)
              }}
              aria-label={t('kmGraphReset')}
              title={t('kmGraphReset')}
            >
              <Icon name="refresh" size={15} />
            </button>
          </div>
        </div>

        {/* legend */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border px-4 py-3 text-[11px] text-muted">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block size-5 rounded-full border border-border-strong bg-panel" />
              <span className="inline-block size-3.5 rounded-full border border-border-strong bg-panel" />
              <span className="inline-block size-2 rounded-full bg-muted" />
            </span>
            {t('kmGraphLevels')}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-flex items-end gap-1">
              <span className="size-1.5 rounded-full bg-muted" />
              <span className="size-2.5 rounded-full bg-muted" />
              <span className="size-3.5 rounded-full bg-muted" />
            </span>
            {t('kmGraphSize')}
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {t('kmGraphColor')}:
            {STATUS_ORDER.map((status) => (
              <span key={status} className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-full" style={{ background: STATUS_COLORS[status] }} />
                {statusLabel(status, t as never)}
              </span>
            ))}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-px w-6 rounded-full" style={{ background: 'var(--graph-edge)' }} />
            {t('kmGraphEdge')}
          </span>
        </div>
      </div>

      {/* side list grouped by topic */}
      <aside className="flex min-w-0 flex-col rounded-xl border border-border bg-panel-2">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{t('kmGraphList')}</span>
          <span className="chip chip-sm">{byId.size}</span>
        </div>
        <div className="flex max-h-[380px] flex-col gap-3 overflow-y-auto p-2 lg:max-h-[640px]">
          {topics.map((topic) => (
            <div key={topic.id} className="flex flex-col gap-1">
              <button
                type="button"
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-bold tracking-[0.05em] uppercase transition ${
                  focusTopic === topic.id ? 'bg-accent-soft text-accent-text' : 'text-muted hover:bg-panel hover:text-text'
                }`}
                onClick={() => setFocusTopic((prev) => (prev === topic.id ? null : topic.id))}
                aria-pressed={focusTopic === topic.id}
              >
                <span className="min-w-0 flex-1 truncate">{topic.title}</span>
                <span className="shrink-0 text-[10.5px] font-semibold normal-case">{topic.skills.length}</span>
              </button>
              {topic.skills.map((node) => {
                const isSelected = selectedId === node.id
                return (
                  <button
                    key={node.id}
                    type="button"
                    className={`flex cursor-pointer flex-col gap-1.5 rounded-lg border px-3 py-2 text-left transition ${
                      isSelected ? 'border-accent-text bg-accent-soft' : 'border-transparent hover:border-border hover:bg-panel'
                    }`}
                    onClick={() => {
                      setFocusTopic(topic.id)
                      onSelect(node.id)
                    }}
                    onMouseEnter={() => setHovered({ kind: 'skill', id: node.id })}
                    onMouseLeave={() => setHovered((prev) => (prev?.kind === 'skill' && prev.id === node.id ? null : prev))}
                  >
                    <span className="flex items-center gap-2">
                      <span className="type-dot" style={{ background: STATUS_COLORS[node.status] }} />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-text">{node.title}</span>
                      <span className="shrink-0 text-[11px] font-semibold text-text-2">
                        {node.mastery === null ? '—' : fmtPercent(node.mastery)}
                      </span>
                    </span>
                    <span className="bar h-1">
                      <span
                        style={{
                          width: `${node.mastery === null ? 0 : Math.round(node.mastery * 100)}%`,
                          background: STATUS_COLORS[node.status],
                        }}
                      />
                    </span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
        <p className="border-t border-border px-4 py-3 text-[11px] leading-relaxed text-muted">{t('kmGraphHint')}</p>
      </aside>
    </div>
  )
}
