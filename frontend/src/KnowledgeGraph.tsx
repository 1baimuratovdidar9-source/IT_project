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

interface GraphNode {
  id: number
  title: string
  topicTitle: string
  x: number
  y: number
  r: number
  status: Status
  mastery: number | null
}

const STATUS_ORDER: Status[] = ['ESTABLISHED', 'DEVELOPING', 'PROVISIONAL', 'UNASSESSED', 'REQUIRES_REASSESSMENT']

const W = 960
const CELL_W = 192
const CELL_H = 132
const COLS = 5

function nodeRadius(mastery: number | null): number {
  if (mastery === null) return 4.5
  return 5.5 + Math.max(0, Math.min(1, mastery)) * 8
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
  const [hovered, setHovered] = useState<number | null>(null)

  const { nodes, edges, byId, H } = useMemo(() => {
    const topics = tree.subjects.flatMap((subject) =>
      subject.topics.map((topic) => ({
        id: topic.id,
        title: topic.title,
        skills: topic.concepts.flatMap((concept) => concept.skill_groups.flatMap((group) => group.skills)),
      })),
    )
    const filled = topics.filter((topic) => topic.skills.length > 0)
    const cols = Math.min(COLS, Math.max(1, filled.length))
    const rows = Math.max(1, Math.ceil(filled.length / cols))
    const height = Math.max(360, rows * CELL_H)
    const list: GraphNode[] = []
    filled.forEach((topic, topicIndex) => {
      const col = topicIndex % cols
      const row = Math.floor(topicIndex / cols)
      const cx = col * CELL_W + CELL_W / 2
      const cy = row * CELL_H + CELL_H / 2 + 10
      const count = topic.skills.length
      const ring = count <= 1 ? 0 : Math.min(38, 16 + count * 5)
      topic.skills.forEach((skill, skillIndex) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * skillIndex) / Math.max(1, count)
        list.push({
          id: skill.id,
          title: skill.title,
          topicTitle: topic.title,
          x: cx + Math.cos(angle) * ring,
          y: cy + Math.sin(angle) * ring,
          r: nodeRadius(skill.state.mastery),
          status: skill.state.status,
          mastery: skill.state.mastery,
        })
      })
    })
    const map = new Map(list.map((node) => [node.id, node]))
    const edgeList = relations
      .map((relation) => {
        const from = map.get(relation.skill_id)
        const to = map.get(relation.related_skill_id)
        if (!from || !to || from.id === to.id) return null
        const dx = to.x - from.x
        const dy = to.y - from.y
        const dist = Math.hypot(dx, dy) || 1
        const bend = Math.min(32, dist * 0.14) * (from.id < to.id ? 1 : -1)
        const mx = (from.x + to.x) / 2
        const my = (from.y + to.y) / 2
        const cx = mx + (-dy / dist) * bend
        const cy = my + (dx / dist) * bend
        return { id: relation.id, from, to, d: `M${from.x.toFixed(1)} ${from.y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}` }
      })
      .filter((edge): edge is NonNullable<typeof edge> => edge !== null)
    return { nodes: list, edges: edgeList, byId: map, H: height }
  }, [tree, relations])

  const hoveredNode = hovered !== null ? byId.get(hovered) ?? null : null
  const zoomed = (value: number) => (value - W / 2) * zoom + W / 2
  const zoomedY = (value: number) => (value - H / 2) * zoom + H / 2

  if (nodes.length === 0) {
    return <div className="mini-empty">{t('kmGraphEmpty')}</div>
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_290px]">
      <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-panel-2">
        <div className="relative">
          <div className="overflow-x-auto">
            <svg
              className="block h-auto w-full min-[720px]:min-w-0 max-[720px]:min-w-[720px]"
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={t('kmGraphTitle')}
            >
              <defs>
                <pattern id="kg-dots" width="26" height="26" patternUnits="userSpaceOnUse">
                  <circle cx="1.5" cy="1.5" r="1" fill="var(--border-strong)" opacity="0.45" />
                </pattern>
                <radialGradient id="kg-glow" cx="20%" cy="10%" r="75%">
                  <stop offset="0%" stopColor="var(--accent)" style={{ stopOpacity: 'var(--graph-glow)' }} />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect x="0" y="0" width={W} height={H} fill="url(#kg-dots)" />
              <rect x="0" y="0" width={W} height={H} fill="url(#kg-glow)" />

              <g transform={`translate(${W / 2} ${H / 2}) scale(${zoom}) translate(${-W / 2} ${-H / 2})`}>
                {/* topic captions */}
                {Array.from(new Set(nodes.map((node) => node.topicTitle))).map((topicTitle) => {
                  const first = nodes.find((node) => node.topicTitle === topicTitle)
                  if (!first) return null
                  const cellX = Math.floor((first.x - CELL_W / 2) / CELL_W) * CELL_W
                  const cellY = Math.floor((first.y - 10) / CELL_H) * CELL_H
                  return (
                    <text
                      key={`topic-${topicTitle}`}
                      x={cellX + CELL_W / 2}
                      y={cellY + CELL_H - 14}
                      textAnchor="middle"
                      className="fill-muted text-[10px] font-semibold"
                    >
                      {topicTitle.length > 26 ? `${topicTitle.slice(0, 25)}…` : topicTitle}
                    </text>
                  )
                })}

                {/* edges */}
                {edges.map((edge) => {
                  const active = hovered === edge.from.id || hovered === edge.to.id || selectedId === edge.from.id || selectedId === edge.to.id
                  return (
                    <path
                      key={edge.id}
                      d={edge.d}
                      fill="none"
                      stroke={active ? 'var(--accent-text)' : 'var(--graph-edge)'}
                      strokeWidth={active ? 2 : 1.2}
                      strokeLinecap="round"
                      opacity={active ? 1 : 0.9}
                    />
                  )
                })}

                {/* nodes */}
                {nodes.map((node) => {
                  const isSelected = selectedId === node.id
                  const isHovered = hovered === node.id
                  const color = STATUS_COLORS[node.status]
                  return (
                    <g
                      key={node.id}
                      className="cursor-pointer"
                      onClick={() => onSelect(node.id)}
                      onMouseEnter={() => setHovered(node.id)}
                      onMouseLeave={() => setHovered((prev) => (prev === node.id ? null : prev))}
                      onFocus={() => setHovered(node.id)}
                      onBlur={() => setHovered((prev) => (prev === node.id ? null : prev))}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          onSelect(node.id)
                        }
                      }}
                      tabIndex={0}
                      role="button"
                      aria-label={`${node.title}${node.mastery !== null ? ` — ${fmtPercent(node.mastery)}` : ''}`}
                    >
                      {(isSelected || isHovered) && (
                        <circle cx={node.x} cy={node.y} r={node.r + 6} fill={color} opacity="0.18" />
                      )}
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={node.r}
                        fill={color}
                        fillOpacity={node.mastery === null ? 0.55 : 0.95}
                        stroke={isSelected ? 'var(--accent-text)' : 'var(--panel)'}
                        strokeWidth={isSelected ? 2.5 : 1.5}
                      />
                      <circle cx={node.x} cy={node.y} r={Math.max(node.r + 8, 18)} fill="transparent" />
                    </g>
                  )
                })}
              </g>
            </svg>
          </div>

          {/* hover tooltip */}
          {hoveredNode && (
            <div
              className="pointer-events-none absolute z-10 w-56 -translate-x-1/2 -translate-y-[calc(100%+14px)] rounded-xl border border-border bg-panel px-3 py-2.5 shadow-card"
              style={{
                left: `${Math.min(88, Math.max(12, (zoomed(hoveredNode.x) / W) * 100))}%`,
                top: `${Math.min(92, Math.max(14, (zoomedY(hoveredNode.y) / H) * 100))}%`,
              }}
            >
              <div className="text-[13px] leading-snug font-semibold text-text">{hoveredNode.title}</div>
              <div className="mt-0.5 text-[11px] text-muted">{hoveredNode.topicTitle}</div>
              <div className="mt-1.5 flex items-center gap-1.5 text-xs">
                <span className="type-dot" style={{ background: STATUS_COLORS[hoveredNode.status] }} />
                <span className="text-text-2">{statusLabel(hoveredNode.status, t as never)}</span>
                <b className="ml-auto text-text">
                  {hoveredNode.mastery === null ? t('kmGraphNoMastery') : fmtPercent(hoveredNode.mastery)}
                </b>
              </div>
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
              onClick={() => setZoom(1)}
              aria-label={t('kmGraphReset')}
              title={t('kmGraphReset')}
            >
              <Icon name="refresh" size={15} />
            </button>
          </div>
        </div>

        {/* legend */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border px-4 py-3 text-[11px] text-muted">
          <span className="flex items-center gap-1.5">
            <span className="inline-flex items-end gap-1">
              <span className="size-2 rounded-full bg-muted" />
              <span className="size-3 rounded-full bg-muted" />
              <span className="size-4 rounded-full bg-muted" />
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

      {/* side list */}
      <aside className="flex min-w-0 flex-col rounded-xl border border-border bg-panel-2">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{t('kmGraphList')}</span>
          <span className="chip chip-sm">{nodes.length}</span>
        </div>
        <div className="flex max-h-[320px] flex-col gap-1 overflow-y-auto p-2 lg:max-h-[520px]">
          {nodes.map((node) => {
            const isSelected = selectedId === node.id
            return (
              <button
                key={node.id}
                type="button"
                className={`flex cursor-pointer flex-col gap-1.5 rounded-lg border px-3 py-2 text-left transition ${
                  isSelected ? 'border-accent-text bg-accent-soft' : 'border-transparent hover:border-border hover:bg-panel'
                }`}
                onClick={() => onSelect(node.id)}
                onMouseEnter={() => setHovered(node.id)}
                onMouseLeave={() => setHovered((prev) => (prev === node.id ? null : prev))}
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
        <p className="border-t border-border px-4 py-3 text-[11px] leading-relaxed text-muted">{t('kmGraphHint')}</p>
      </aside>
    </div>
  )
}
