import { memo, useEffect, useMemo, useRef, useState } from 'react'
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
  status: Status
  mastery: number | null
  blindSpot: boolean
  topicId: number
  topicTitle: string
  icon: string
}

interface TopicNode {
  id: number
  title: string
  x: number
  y: number
  icon: string
  skills: SkillNode[]
  solved: number
  avg: number | null
  row: number
}

interface RelationEdge {
  id: number
  fromId: number
  toId: number
  d: string
}

interface BranchEdge {
  key: string
  d: string
  childId: number
}

/** Map filter: all skills, blind spots only, or one skill state. */
export type MapFilter = 'all' | 'gaps' | Status

const STATUS_ORDER: Status[] = ['ESTABLISHED', 'DEVELOPING', 'PROVISIONAL', 'UNASSESSED', 'REQUIRES_REASSESSMENT']

// The map canvas is always dark, like a game skill tree, in both themes.
const DARK_STATUS: Record<Status, string> = {
  ESTABLISHED: '#63e08d',
  DEVELOPING: '#6fb0ff',
  PROVISIONAL: '#f2b34d',
  UNASSESSED: '#7c8ea9',
  REQUIRES_REASSESSMENT: '#ff7f63',
}

const W = 1100
const H = 850
const ROOT = { x: 550, y: 64 }
const ROOT_R = 46
const ROOT_RING = 54
const TOPIC_R = 26
const TOPIC_RING = 31
const TOPIC_ARC = 34
const SKILL_R = 13.5
const SKILL_RING = 16.5

const ROW_GEOM = [
  { baseY: 195, depth: 24, rx: 135 },
  { baseY: 362, depth: 28, rx: 265 },
  { baseY: 532, depth: 28, rx: 370 },
  { baseY: 704, depth: 28, rx: 440 },
]

function splitRows(total: number): number[] {
  if (total <= 3) return [total]
  if (total <= 8) {
    const first = Math.ceil(total / 3)
    return [first, total - first]
  }
  if (total <= 14) {
    const second = Math.ceil((total - 3) / 2)
    return [3, second, total - 3 - second]
  }
  return [3, 5, 6, total - 14]
}

function iconFor(title: string, fallback = 'mathAlgebra'): string {
  const text = title.toLowerCase()
  if (/дроб|fraction/.test(text)) return 'mathFraction'
  if (/процент|percent/.test(text)) return 'mathPercent'
  if (/пропорц|подоби|proportion|similar/.test(text)) return 'mathProportion'
  if (/уравнен|систем|equation|system/.test(text)) return 'mathEquation'
  if (/скобк|выражен|bracket|expression/.test(text)) return 'mathExpression'
  if (/график|функц|линейн|graph|function|linear|parabola/.test(text)) return 'graph'
  if (/координат|точк|coordinate|point/.test(text)) return 'mathCoordinate'
  if (/треугольник|пифагор|геометр|фигур|triangle|pythagor|geometr|area|volume/.test(text)) return 'mathGeometry'
  if (/площад|объ[её]м|измер|measure|unit/.test(text)) return 'mathMeasure'
  if (/делени|делимост|натуральн|порядок|чисел|числа|десятичн|отрицательн|степен|корн|divisib|natural|order|number|decimal|negative|power|exponent|absolute|arithmetic/.test(text)) {
    return 'mathNumbers'
  }
  if (/формул|тождеств|formula|identit/.test(text)) return 'mathAlgebra'
  if (/средн|статистик|average|mean|chart|diagram|data/.test(text)) return 'analytics'
  if (/задач|word problem/.test(text)) return 'lightbulb'
  return fallback
}

function wrapTitle(title: string, maxChars = 16, maxLines = 2): string[] {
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
  kept[maxLines - 1] = `${kept[maxLines - 1].slice(0, Math.max(1, maxChars - 1))}…`
  return kept
}

// Memoized map parts: a hover or a selection re-renders only the changed node,
// not the whole SVG. Hover and click are handled by delegation on the layers below.

const SkillMedallion = memo(function SkillMedallion({
  skill,
  isSelected,
  isHovered,
  dim,
}: {
  skill: SkillNode
  isSelected: boolean
  isHovered: boolean
  dim: boolean
}) {
  const color = DARK_STATUS[skill.status]
  const inactive = skill.mastery === null
  const active = isSelected || isHovered
  return (
    <g
      data-skill-id={skill.id}
      className="cursor-pointer"
      opacity={dim ? 0.2 : 1}
      tabIndex={0}
      role="button"
      aria-label={`${skill.title}${skill.mastery !== null ? ` — ${fmtPercent(skill.mastery)}` : ''}`}
    >
      {active && (
        <>
          <circle cx={skill.x} cy={skill.y} r={SKILL_RING + 12} fill={color} opacity="0.13" />
          <circle cx={skill.x} cy={skill.y} r={SKILL_RING + 8} fill={color} opacity="0.22" />
        </>
      )}
      <circle
        cx={skill.x}
        cy={skill.y}
        r={SKILL_RING}
        fill="#0a1421"
        stroke={color}
        strokeWidth={isSelected ? 2.4 : 1.7}
        opacity={inactive ? 0.55 : 0.95}
      />
      <circle cx={skill.x} cy={skill.y} r={SKILL_R} fill="url(#kg-medal)" stroke="#31485f" strokeWidth="0.8" />
      <foreignObject x={skill.x - 10} y={skill.y - 10} width="20" height="20" className="pointer-events-none overflow-visible">
        <div
          className="flex h-full w-full items-center justify-center"
          style={{ color: inactive ? '#9fb2ca' : '#eef5ff', opacity: inactive ? 0.75 : 1 }}
        >
          <Icon name={skill.icon} size={13} strokeWidth={1.7} />
        </div>
      </foreignObject>
      <circle cx={skill.x} cy={skill.y} r={22} fill="transparent" />
    </g>
  )
})

const TopicMedallion = memo(function TopicMedallion({
  topic,
  active,
  dim,
}: {
  topic: TopicNode
  active: boolean
  dim: boolean
}) {
  const { t } = useI18n()
  const assessed = topic.skills.filter((skill) => skill.mastery !== null).length
  const lines = wrapTitle(topic.title, 22, 2)
  const labelWidth = Math.max(...lines.map((line) => line.length)) * 5.55 + 14
  const labelHeight = lines.length * 11.5 + 5
  const circumference = 2 * Math.PI * TOPIC_ARC
  return (
    <g
      data-topic-id={topic.id}
      role="button"
      tabIndex={0}
      className="cursor-pointer"
      opacity={dim ? 0.22 : 1}
      aria-label={`${topic.title}: ${t('topicSkillCount', { n: topic.skills.length })}`}
    >
      {active && (
        <>
          <circle cx={topic.x} cy={topic.y} r={TOPIC_ARC + 17} fill="#6fb0ff" opacity="0.1" />
          <circle cx={topic.x} cy={topic.y} r={TOPIC_ARC + 11} fill="#6fb0ff" opacity="0.16" />
        </>
      )}
      <circle
        cx={topic.x}
        cy={topic.y}
        r={TOPIC_RING}
        fill="#0a1421"
        stroke={active ? '#dbeaff' : '#56789f'}
        strokeWidth={active ? 2 : 1.4}
      />
      <circle cx={topic.x} cy={topic.y} r={TOPIC_R} fill="url(#kg-medal)" stroke="#3e5b7d" strokeWidth="1" />
      {topic.avg !== null && (
        <circle
          cx={topic.x}
          cy={topic.y}
          r={TOPIC_ARC}
          fill="none"
          stroke="#c6f36b"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray={`${Math.max(0.5, topic.avg * circumference)} ${circumference}`}
          transform={`rotate(-90 ${topic.x} ${topic.y})`}
          opacity={active ? 1 : 0.75}
        />
      )}
      <foreignObject x={topic.x - 12} y={topic.y - 12} width="24" height="24" className="pointer-events-none overflow-visible">
        <div className="flex h-full w-full items-center justify-center" style={{ color: active ? '#ffffff' : '#c3d8f4' }}>
          <Icon name={topic.icon} size={19} strokeWidth={1.7} />
        </div>
      </foreignObject>
      <text
        textAnchor="middle"
        x={topic.x}
        y={topic.y + TOPIC_RING + 15}
        className="pointer-events-none text-[9.5px] font-bold"
        fill={active ? '#f2f8ff' : '#9fb9d8'}
      >
        {assessed} / {topic.skills.length}
      </text>
      <rect
        x={topic.x - labelWidth / 2}
        y={topic.y - TOPIC_RING - 8 - labelHeight}
        width={labelWidth}
        height={labelHeight}
        rx="4"
        fill="#081220"
        opacity="0.86"
        stroke={active ? '#9cc2f2' : '#2c4564'}
        strokeWidth="0.8"
      />
      <text
        textAnchor="middle"
        className="pointer-events-none text-[9.6px] font-semibold"
        fill={active ? '#f2f8ff' : '#b3cae7'}
      >
        {lines.map((line, i) => (
          <tspan key={i} x={topic.x} y={topic.y - TOPIC_RING - 12.5 - (lines.length - 1 - i) * 11.5}>
            {line}
          </tspan>
        ))}
      </text>
    </g>
  )
})

const EdgePath = memo(function EdgePath({ d, active, dim }: { d: string; active: boolean; dim: boolean }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={active ? '#f1f7ff' : '#8fb3e0'}
      strokeWidth={active ? 2.4 : 1.3}
      strokeLinecap="round"
      opacity={dim ? 0.1 : active ? 1 : 0.6}
    />
  )
})

const Branches = memo(function Branches({
  branches,
  focusTopic,
  hoveredTopicId,
}: {
  branches: BranchEdge[]
  focusTopic: number | null
  hoveredTopicId: number | null
}) {
  return (
    <>
      {branches.map((branch) => {
        const active = focusTopic === branch.childId || hoveredTopicId === branch.childId
        return (
          <path
            key={branch.key}
            d={branch.d}
            fill="none"
            stroke={active ? '#bcd9ff' : '#5f83b3'}
            strokeWidth={active ? 2.2 : 1.4}
            strokeLinecap="round"
            opacity={active ? 0.95 : 0.42}
          />
        )
      })}
    </>
  )
})

const TopicSkillLines = memo(function TopicSkillLines({
  topics,
  focusTopic,
}: {
  topics: TopicNode[]
  focusTopic: number | null
}) {
  return (
    <>
      {topics.map((topic) => {
        const active = focusTopic === topic.id
        return topic.skills.map((skill) => (
          <line
            key={`t-${skill.id}`}
            x1={topic.x}
            y1={topic.y}
            x2={skill.x}
            y2={skill.y}
            stroke={active ? '#a5c8f5' : '#5f83b3'}
            strokeWidth={active ? 1.5 : 1}
            opacity={focusTopic !== null && skill.topicId !== focusTopic ? 0.12 : active ? 0.85 : 0.4}
          />
        ))
      })}
    </>
  )
})

export default function KnowledgeGraph({
  tree,
  relations,
  selectedId,
  onSelect,
  filter = 'all',
  search = '',
  fullscreen = false,
  compact = false,
}: {
  tree: TreeResponse
  relations: KnowledgeRelationItem[]
  selectedId: number | null
  onSelect: (skillId: number) => void
  filter?: MapFilter
  /** Lower-case text: skills whose title or topic title matches stay bright, others dim. */
  search?: string
  fullscreen?: boolean
  /** Narrow column (for example, when the detail panel is open): drop the side list. */
  compact?: boolean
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
  const scrollerRef = useRef<HTMLDivElement>(null)

  // A filter applies to the whole map, so leave any single-topic focus.
  useEffect(() => {
    setFocusTopic(null)
  }, [filter])

  // In full screen on a phone the map is wider than the screen: start centered on the subject.
  useEffect(() => {
    if (!fullscreen) return
    const el = scrollerRef.current
    if (!el) return
    el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2)
  }, [fullscreen])

  const { rootTitle, topics, byId, edges, branches } = useMemo(() => {
    const activeSubjects = tree.subjects.filter((subject) => subject.topics.length > 0)
    const rawTopics = activeSubjects.flatMap((subject) =>
      subject.topics.map((topic) => ({
        id: topic.id,
        title: topic.title,
        icon: iconFor(topic.title),
        skills: topic.concepts.flatMap((concept) => concept.skill_groups.flatMap((group) => group.skills)),
      })),
    )

    const rowCounts = splitRows(rawTopics.length)
    const list: TopicNode[] = []
    const skillList: SkillNode[] = []
    let cursor = 0

    rowCounts.forEach((count, row) => {
      const geom = ROW_GEOM[Math.min(row, ROW_GEOM.length - 1)]
      for (let k = 0; k < count; k += 1) {
        const raw = rawTopics[cursor]
        cursor += 1
        if (!raw) continue
        const pos = count === 1 ? 0 : (k / (count - 1)) * 2 - 1
        const x = ROOT.x + pos * geom.rx
        const y = geom.baseY + geom.depth * pos * pos
        const total = raw.skills.length
        const baseAngle = Math.atan2(y - ROOT.y, x - ROOT.x)
        const spread = total <= 1 ? 0 : Math.min(1.0, 0.34 * (total - 1))
        const distance = total <= 3 ? 58 : 68
        const skills: SkillNode[] = raw.skills.map((skill, index) => {
          const angle = total <= 1 ? baseAngle : baseAngle - spread + (2 * spread * index) / (total - 1)
          const node: SkillNode = {
            id: skill.id,
            title: skill.title,
            x: x + Math.cos(angle) * distance,
            y: y + Math.sin(angle) * distance,
            status: skill.state.status,
            mastery: skill.state.mastery,
            blindSpot: !!skill.is_blind_spot,
            topicId: raw.id,
            topicTitle: raw.title,
            icon: iconFor(skill.title, raw.icon),
          }
          skillList.push(node)
          return node
        })
        const solved = raw.skills.reduce((sum, skill) => sum + skill.state.attempts_count, 0)
        const rated = raw.skills.filter((skill) => skill.state.mastery !== null)
        const avg =
          rated.length > 0
            ? rated.reduce((sum, skill) => sum + (skill.state.mastery as number), 0) / rated.length
            : null
        list.push({ id: raw.id, title: raw.title, x, y, icon: raw.icon, skills, solved, avg, row })
      }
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
        const bend = Math.min(34, dist * 0.14) * (from.id < to.id ? 1 : -1)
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

    // Decorative tree branches: root -> first row, each next row -> nearest topic in the row above.
    const branchList: BranchEdge[] = list.map((topic) => {
      if (topic.row === 0) {
        const sy = ROOT.y + ROOT_RING
        const ey = topic.y - TOPIC_RING
        const my = (sy + ey) / 2
        return {
          key: `b-${topic.id}`,
          childId: topic.id,
          d: `M${ROOT.x} ${sy} C${ROOT.x} ${my} ${topic.x} ${my} ${topic.x} ${ey}`,
        }
      }
      const parents = list.filter((item) => item.row === topic.row - 1)
      let parent = parents[0] ?? list[0]
      for (const item of parents) {
        if (Math.abs(item.x - topic.x) < Math.abs(parent.x - topic.x)) parent = item
      }
      const sy = parent.y + TOPIC_RING
      const ey = topic.y - TOPIC_RING
      const my = (sy + ey) / 2
      return {
        key: `b-${topic.id}`,
        childId: topic.id,
        d: `M${parent.x} ${sy} C${parent.x} ${my} ${topic.x} ${my} ${topic.x} ${ey}`,
      }
    })

    return {
      rootTitle: activeSubjects.length === 1 ? activeSubjects[0].title : 'Astra',
      topics: list,
      byId: map,
      edges: edgeList,
      branches: branchList,
    }
  }, [tree, relations])

  const topicById = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics])
  const zoomed = (value: number) => (value - W / 2) * zoom + W / 2

  // A skill opened from search or the side list also focuses its topic on the map.
  useEffect(() => {
    if (selectedId === null) return
    const node = byId.get(selectedId)
    if (node) setFocusTopic(node.topicId)
  }, [selectedId, byId])

  // On a narrow screen the map scrolls sideways: bring the opened skill to the center.
  useEffect(() => {
    if (selectedId === null) return
    const node = byId.get(selectedId)
    const el = scrollerRef.current
    if (!node || !el || el.scrollWidth <= el.clientWidth + 4) return
    const x = ((node.x - W / 2) * zoom + W / 2) / W
    el.scrollTo({ left: Math.max(0, x * el.scrollWidth - el.clientWidth / 2), behavior: 'smooth' })
  }, [selectedId, byId, zoom])

  if (topics.length === 0) {
    return <div className="mini-empty">{t('kmGraphEmpty')}</div>
  }

  const hoveredSkill = hovered?.kind === 'skill' ? (byId.get(hovered.id) ?? null) : null
  const selectedSkill = selectedId !== null ? (byId.get(selectedId) ?? null) : null
  const tooltipSkill = hoveredSkill ?? selectedSkill
  const hoveredTopic = hovered?.kind === 'topic' ? (topicById.get(hovered.id) ?? null) : null
  const activeRelationNode = hovered?.kind === 'skill' ? hovered.id : selectedId
  const hoveredTopicId = hovered?.kind === 'topic' ? hovered.id : null

  const skillIdFrom = (target: EventTarget | null): number | null => {
    const el = (target as Element | null)?.closest?.('[data-skill-id]')
    if (!el) return null
    const id = Number(el.getAttribute('data-skill-id'))
    return Number.isFinite(id) ? id : null
  }
  const topicIdFrom = (target: EventTarget | null): number | null => {
    const el = (target as Element | null)?.closest?.('[data-topic-id]')
    if (!el) return null
    const id = Number(el.getAttribute('data-topic-id'))
    return Number.isFinite(id) ? id : null
  }
  const setHoveredSkill = (id: number | null) => {
    setHovered((prev) => {
      if (id === null) return prev?.kind === 'skill' ? null : prev
      return prev?.kind === 'skill' && prev.id === id ? prev : { kind: 'skill', id }
    })
  }
  const setHoveredTopic = (id: number | null) => {
    setHovered((prev) => {
      if (id === null) return prev?.kind === 'topic' ? null : prev
      return prev?.kind === 'topic' && prev.id === id ? prev : { kind: 'topic', id }
    })
  }
  const toggleTopic = (id: number) => setFocusTopic((prev) => (prev === id ? null : id))

  const skillLayerHandlers = {
    onMouseOver: (event: React.MouseEvent) => setHoveredSkill(skillIdFrom(event.target)),
    onMouseOut: (event: React.MouseEvent) => {
      const el = (event.target as Element | null)?.closest?.('[data-skill-id]')
      if (!el) return
      const next = (event.relatedTarget as Element | null)?.closest?.('[data-skill-id]')
      if (next === el) return
      setHoveredSkill(null)
    },
    onFocus: (event: React.FocusEvent) => setHoveredSkill(skillIdFrom(event.target)),
    onBlur: (event: React.FocusEvent) => {
      const id = skillIdFrom(event.target)
      if (id === null) return
      const next = (event.relatedTarget as Element | null)?.closest?.('[data-skill-id]')
      if (next) return
      setHoveredSkill(null)
    },
    onClick: (event: React.MouseEvent) => {
      const id = skillIdFrom(event.target)
      const node = id !== null ? byId.get(id) : undefined
      if (!node) return
      setFocusTopic(node.topicId)
      onSelect(node.id)
    },
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      const id = skillIdFrom(event.target)
      const node = id !== null ? byId.get(id) : undefined
      if (!node) return
      event.preventDefault()
      setFocusTopic(node.topicId)
      onSelect(node.id)
    },
  }

  const topicLayerHandlers = {
    onMouseOver: (event: React.MouseEvent) => setHoveredTopic(topicIdFrom(event.target)),
    onMouseOut: (event: React.MouseEvent) => {
      const el = (event.target as Element | null)?.closest?.('[data-topic-id]')
      if (!el) return
      const next = (event.relatedTarget as Element | null)?.closest?.('[data-topic-id]')
      if (next === el) return
      setHoveredTopic(null)
    },
    onFocus: (event: React.FocusEvent) => setHoveredTopic(topicIdFrom(event.target)),
    onBlur: (event: React.FocusEvent) => {
      const id = topicIdFrom(event.target)
      if (id === null) return
      const next = (event.relatedTarget as Element | null)?.closest?.('[data-topic-id]')
      if (next) return
      setHoveredTopic(null)
    },
    onClick: (event: React.MouseEvent) => {
      const id = topicIdFrom(event.target)
      if (id !== null) toggleTopic(id)
    },
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      const id = topicIdFrom(event.target)
      if (id === null) return
      event.preventDefault()
      toggleTopic(id)
    },
  }

  const query = search.trim().toLowerCase()
  const matchesFilter = (node: SkillNode) =>
    filter === 'all' || (filter === 'gaps' ? node.blindSpot : node.status === filter)
  const matchesSearch = (node: SkillNode) =>
    !query || node.title.toLowerCase().includes(query) || node.topicTitle.toLowerCase().includes(query)
  const topicDimmed = (topicId: number) =>
    (focusTopic !== null && topicId !== focusTopic) ||
    (filter !== 'all' && !(topicById.get(topicId)?.skills.some(matchesFilter) ?? false)) ||
    (!!query && !(topicById.get(topicId)?.skills.some(matchesSearch) ?? false))
  const skillDimmed = (node: SkillNode) =>
    (focusTopic !== null && node.topicId !== focusTopic) ||
    (filter !== 'all' && !matchesFilter(node)) ||
    !matchesSearch(node)

  const tooltipPos = tooltipSkill
    ? { x: zoomed(tooltipSkill.x), y: zoomed(tooltipSkill.y) }
    : hoveredTopic
      ? { x: zoomed(hoveredTopic.x), y: zoomed(hoveredTopic.y) }
      : null

  const corner = (
    <g fill="none" stroke="#7fa3d1" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 66 V2 H66" />
      <path d="M12 54 V12 H54" />
      <path d="M24 36 V24 H36" />
      <path d="M12 24 H24 M24 12 V24" opacity="0.7" />
      <circle cx="7" cy="7" r="2" fill="#7fa3d1" stroke="none" />
      <path d="M46 2 V10 M56 2 V14 M2 46 H10 M2 56 H14" opacity="0.6" />
    </g>
  )

  return (
    <div className={`grid grid-cols-1 gap-4 ${fullscreen || compact ? '' : 'lg:grid-cols-[minmax(0,1fr)_290px]'}`}>
      <div className="flex min-w-0 flex-col self-start overflow-hidden rounded-2xl border border-[#1e3048] bg-[#060a10] shadow-card">
        <div className="relative">
          <div className="overflow-x-auto" ref={scrollerRef}>
            <svg
              className={
                fullscreen
                  ? 'block h-auto w-full min-w-[1000px]'
                  : 'block h-auto w-full min-[720px]:min-w-0 max-[720px]:min-w-[720px]'
              }
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={t('kmGraphTitle')}
            >
              <defs>
                <radialGradient id="kg-bg" cx="50%" cy="8%" r="92%">
                  <stop offset="0%" stopColor="#152b44" />
                  <stop offset="45%" stopColor="#0b1521" />
                  <stop offset="100%" stopColor="#060a10" />
                </radialGradient>
                <radialGradient id="kg-halo" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#6fb0ff" stopOpacity="0.5" />
                  <stop offset="45%" stopColor="#4d8ee0" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#4d8ee0" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="kg-vignette" cx="50%" cy="42%" r="72%">
                  <stop offset="55%" stopColor="#02050a" stopOpacity="0" />
                  <stop offset="100%" stopColor="#02050a" stopOpacity="0.72" />
                </radialGradient>
                <linearGradient id="kg-medal" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#263e5c" />
                  <stop offset="100%" stopColor="#0d1826" />
                </linearGradient>
                <linearGradient id="kg-medal-root" x1="0.2" y1="0" x2="0.8" y2="1">
                  <stop offset="0%" stopColor="#3a608c" />
                  <stop offset="55%" stopColor="#1a3049" />
                  <stop offset="100%" stopColor="#0c1624" />
                </linearGradient>
                <linearGradient id="kg-beam" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#7fb6ff" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#7fb6ff" stopOpacity="0" />
                </linearGradient>
              </defs>

              {/* background */}
              <rect x="0" y="0" width={W} height={H} fill="url(#kg-bg)" />
              <polygon points={`${ROOT.x - 34},0 ${ROOT.x + 34},0 ${ROOT.x + 430},${H} ${ROOT.x - 430},${H}`} fill="url(#kg-beam)" opacity="0.55" />
              {[-3, -2, -1, 0, 1, 2, 3].map((i) => (
                <line
                  key={`ray-${i}`}
                  x1={ROOT.x + i * 34}
                  y1="0"
                  x2={ROOT.x + i * 160}
                  y2={H}
                  stroke="#8fb8ee"
                  strokeWidth="0.8"
                  opacity={i === 0 ? 0.1 : 0.05}
                />
              ))}
              {[150, 300, 470, 660, 860].map((r, i) => (
                <circle
                  key={`arc-${r}`}
                  cx={ROOT.x}
                  cy={ROOT.y}
                  r={r}
                  fill="none"
                  stroke="#8db1de"
                  strokeWidth="1"
                  strokeDasharray={i % 2 === 0 ? '2 8' : '1 12'}
                  opacity="0.22"
                />
              ))}
              <ellipse cx={ROOT.x} cy={ROOT.y} rx="300" ry="170" fill="url(#kg-halo)" />

              {/* ornaments and frame */}
              <g transform="translate(20 20)">{corner}</g>
              <g transform={`translate(${W - 20} 20) scale(-1 1)`}>{corner}</g>
              <g transform={`translate(20 ${H - 20}) scale(1 -1)`}>{corner}</g>
              <g transform={`translate(${W - 20} ${H - 20}) scale(-1 -1)`}>{corner}</g>
              <rect x="8" y="8" width={W - 16} height={H - 16} fill="none" stroke="#35557d" strokeWidth="1" opacity="0.45" rx="10" />
              <rect x="14" y="14" width={W - 28} height={H - 28} fill="none" stroke="#35557d" strokeWidth="0.8" opacity="0.25" rx="8" strokeDasharray="1 6" />

              <g transform={`translate(${W / 2} ${H / 2}) scale(${zoom}) translate(${-W / 2} ${-H / 2})`}>
                {/* decorative tree branches */}
                <Branches branches={branches} focusTopic={focusTopic} hoveredTopicId={hoveredTopicId} />

                {/* topic -> skill lines */}
                <TopicSkillLines topics={topics} focusTopic={focusTopic} />

                {/* skill -> skill prerequisite links */}
                {edges.map((edge) => {
                  const active = activeRelationNode === edge.fromId || activeRelationNode === edge.toId
                  const from = byId.get(edge.fromId)
                  const to = byId.get(edge.toId)
                  const dim =
                    focusTopic !== null && !!from && !!to && from.topicId !== focusTopic && to.topicId !== focusTopic
                  return <EdgePath key={edge.id} d={edge.d} active={active} dim={dim} />
                })}

                {/* topic medallions */}
                <g {...topicLayerHandlers}>
                  {topics.map((topic) => (
                    <TopicMedallion
                      key={`topic-${topic.id}`}
                      topic={topic}
                      dim={topicDimmed(topic.id)}
                      active={focusTopic === topic.id || (hovered?.kind === 'topic' && hovered.id === topic.id)}
                    />
                  ))}
                </g>

                {/* root medallion */}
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
                  <circle cx={ROOT.x} cy={ROOT.y} r={ROOT_RING + 28} fill="url(#kg-halo)" />
                  <circle
                    cx={ROOT.x}
                    cy={ROOT.y}
                    r={ROOT_RING + 8}
                    fill="none"
                    stroke="#6f9fd8"
                    strokeWidth="1.2"
                    strokeDasharray="3 6"
                    opacity="0.55"
                  />
                  <circle cx={ROOT.x} cy={ROOT.y} r={ROOT_RING + 5} fill="none" stroke="#6f9fd8" strokeWidth="5" opacity="0.18" />
                  <circle
                    cx={ROOT.x}
                    cy={ROOT.y}
                    r={ROOT_RING}
                    fill="#0b1624"
                    stroke="#a9c9f2"
                    strokeWidth="2"
                  />
                  <circle cx={ROOT.x} cy={ROOT.y} r={ROOT_R} fill="url(#kg-medal-root)" stroke="#7ea6d8" strokeWidth="1.2" />
                  <foreignObject x={ROOT.x - 20} y={ROOT.y - 20} width="40" height="40" className="pointer-events-none overflow-visible">
                    <div className="flex h-full w-full items-center justify-center" style={{ color: '#f2f8ff' }}>
                      <Icon name="sparkles" size={32} strokeWidth={1.5} />
                    </div>
                  </foreignObject>
                  <text
                    textAnchor="start"
                    x={ROOT.x + ROOT_RING + 18}
                    y={ROOT.y + 5}
                    className="pointer-events-none font-display text-[16px] font-extrabold"
                    fill="#eaf3ff"
                    letterSpacing="0.06em"
                  >
                    {rootTitle}
                  </text>
                </g>

                {/* skill medallions */}
                <g {...skillLayerHandlers}>
                  {topics.map((topic) =>
                    topic.skills.map((skill) => (
                      <SkillMedallion
                        key={`skill-${skill.id}`}
                        skill={skill}
                        isSelected={selectedId === skill.id}
                        isHovered={hovered?.kind === 'skill' && hovered.id === skill.id}
                        dim={skillDimmed(skill) && selectedId !== skill.id}
                      />
                    )),
                  )}
                </g>
              </g>

              <rect x="0" y="0" width={W} height={H} fill="url(#kg-vignette)" pointerEvents="none" />
            </svg>
          </div>

          {/* hover / selected tooltip */}
          {tooltipPos && tooltipSkill && (
            <div
              className="pointer-events-none absolute z-10 w-56 -translate-x-1/2 -translate-y-[calc(100%+20px)] rounded-xl border border-[#2c4564] bg-[#0b1522]/95 px-3 py-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.55)]"
              style={{
                left: `${Math.min(86, Math.max(14, (tooltipPos.x / W) * 100))}%`,
                top: `${Math.min(90, Math.max(18, (tooltipPos.y / H) * 100))}%`,
              }}
            >
              <div className="text-[13px] leading-snug font-semibold text-[#eef5ff]">{tooltipSkill.title}</div>
              <div className="mt-0.5 text-[11px] text-[#93aac8]">{tooltipSkill.topicTitle}</div>
              <div className="mt-1.5 flex items-center gap-1.5 text-xs">
                <span className="size-2 rounded-full" style={{ background: DARK_STATUS[tooltipSkill.status] }} />
                <span className="text-[#c2d4ea]">{statusLabel(tooltipSkill.status, t as never)}</span>
                <b className="ml-auto text-[#f2f8ff]">
                  {tooltipSkill.mastery === null ? t('kmGraphNoMastery') : fmtPercent(tooltipSkill.mastery)}
                </b>
              </div>
            </div>
          )}

          {tooltipPos && hoveredTopic && (
            <div
              className="pointer-events-none absolute z-10 w-60 -translate-x-1/2 -translate-y-[calc(100%+24px)] rounded-xl border border-[#2c4564] bg-[#0b1522]/95 px-3 py-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.55)]"
              style={{
                left: `${Math.min(86, Math.max(14, (tooltipPos.x / W) * 100))}%`,
                top: `${Math.min(90, Math.max(18, (tooltipPos.y / H) * 100))}%`,
              }}
            >
              <div className="text-[13px] leading-snug font-semibold text-[#eef5ff]">{hoveredTopic.title}</div>
              <div className="mt-1 text-[11.5px] text-[#c2d4ea]">{t('topicSkillCount', { n: hoveredTopic.skills.length })}</div>
              <div className="mt-0.5 text-[11.5px] text-[#93aac8]">
                {t('kmSolvedN', { n: hoveredTopic.solved })} ·{' '}
                {hoveredTopic.avg === null ? t('kmAvgNoData') : t('kmAvgProgress', { pct: fmtPercent(hoveredTopic.avg) })}
              </div>
              <div className="mt-1.5 text-[10.5px] text-[#93aac8]">{t('kmGraphTopicHint')}</div>
            </div>
          )}

          {/* zoom controls */}
          <div className="absolute right-3 bottom-3 flex flex-col gap-1.5">
            <button
              type="button"
              className="flex size-9 cursor-pointer items-center justify-center rounded-lg border border-[#2c4564] bg-[#0c1624]/90 text-[#dcebff] transition hover:border-[#6f9fd8] hover:bg-[#132238]"
              onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.2) * 100) / 100))}
              aria-label={t('kmGraphZoomIn')}
              title={t('kmGraphZoomIn')}
            >
              <Icon name="plus" size={16} />
            </button>
            <button
              type="button"
              className="flex size-9 cursor-pointer items-center justify-center rounded-lg border border-[#2c4564] bg-[#0c1624]/90 text-[#dcebff] transition hover:border-[#6f9fd8] hover:bg-[#132238]"
              onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.2) * 100) / 100))}
              aria-label={t('kmGraphZoomOut')}
              title={t('kmGraphZoomOut')}
            >
              <span className="text-lg leading-none font-bold">−</span>
            </button>
            <button
              type="button"
              className="flex size-9 cursor-pointer items-center justify-center rounded-lg border border-[#2c4564] bg-[#0c1624]/90 text-[#dcebff] transition hover:border-[#6f9fd8] hover:bg-[#132238]"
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
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#1b2c42] bg-[#070c14] px-4 py-3 text-[11px] text-[#93aac8]">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1">
              <span className="inline-block size-5 rounded-full border-2 border-[#a9c9f2] bg-[#14273c]" />
              <span className="inline-block size-3.5 rounded-full border border-[#8fb3e0] bg-[#14273c]" />
              <span className="inline-block size-2 rounded-full border border-[#63e08d] bg-[#14273c]" />
            </span>
            {t('kmGraphLevels')}
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {t('kmGraphColor')}:
            {STATUS_ORDER.map((status) => (
              <span key={status} className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-full" style={{ background: DARK_STATUS[status] }} />
                {statusLabel(status, t as never)}
              </span>
            ))}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-px w-6 rounded-full bg-[#bcd9ff]" />
            {t('kmGraphEdge')}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-6 rounded-full bg-[#c6f36b]" />
            {t('kmGraphProgress')}
          </span>
        </div>
      </div>

      {/* side list grouped by topic */}
      {!fullscreen && !compact && (
      <aside className="flex min-w-0 flex-col rounded-xl border border-border bg-panel-2">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{t('kmGraphList')}</span>
          <span className="chip chip-sm">{byId.size}</span>
        </div>
        <div className="flex max-h-[380px] flex-col gap-3 overflow-y-auto p-2 lg:max-h-[660px]">
          {topics.map((topic) => (
            <div key={topic.id} className="flex flex-col gap-1">
              <button
                type="button"
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-bold tracking-[0.05em] uppercase transition ${
                  focusTopic === topic.id ? 'bg-accent-soft text-accent-text' : 'text-muted hover:bg-panel hover:text-text'
                }`}
                onClick={() => setFocusTopic((prev) => (prev === topic.id ? null : topic.id))}
                onMouseEnter={() => setHovered({ kind: 'topic', id: topic.id })}
                onMouseLeave={() => setHovered((prev) => (prev?.kind === 'topic' && prev.id === topic.id ? null : prev))}
                aria-pressed={focusTopic === topic.id}
              >
                <span className="min-w-0 flex-1 truncate max-[900px]:whitespace-normal max-[900px]:overflow-visible">{topic.title}</span>
                <span className="shrink-0 text-[10.5px] font-semibold normal-case">{topic.skills.length}</span>
              </button>
              {topic.skills.map((node) => {
                const isSelected = selectedId === node.id
                return (
                  <button
                    key={node.id}
                    type="button"
                    className={`flex cursor-pointer flex-col gap-1.5 rounded-lg border px-3 py-2 text-left transition ${
                      (filter !== 'all' && !matchesFilter(node)) || !matchesSearch(node) ? 'opacity-40 ' : ''
                    }${isSelected ? 'border-accent-text bg-accent-soft' : 'border-transparent hover:border-border hover:bg-panel'}`}
                    onClick={() => {
                      setFocusTopic(topic.id)
                      onSelect(node.id)
                    }}
                    onMouseEnter={() => setHovered({ kind: 'skill', id: node.id })}
                    onMouseLeave={() => setHovered((prev) => (prev?.kind === 'skill' && prev.id === node.id ? null : prev))}
                  >
                    <span className="flex items-center gap-2 max-[900px]:grid max-[900px]:grid-cols-[auto_minmax(0,1fr)_auto] max-[900px]:items-start max-[900px]:gap-x-2 max-[900px]:gap-y-1">
                      <span className="type-dot max-[900px]:mt-[6px]" style={{ background: STATUS_COLORS[node.status] }} />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-text max-[900px]:whitespace-normal max-[900px]:overflow-visible max-[900px]:leading-5 max-[900px]:[overflow-wrap:anywhere]">{node.title}</span>
                      <span
                        className={
                          'flex shrink-0 items-center gap-1.5 max-[900px]:leading-5 ' +
                          (node.blindSpot ? 'max-[900px]:col-span-2 max-[900px]:col-start-2 max-[900px]:row-start-2' : '')
                        }
                      >
                        {node.blindSpot && (
                          <span className="chip chip-sm shrink-0" title={t('blindMapMark')}>
                            {t('blindMapMark')}
                          </span>
                        )}
                        <span className="shrink-0 text-[11px] font-semibold text-text-2 max-[900px]:leading-5">
                          {node.mastery === null ? '—' : fmtPercent(node.mastery)}
                        </span>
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
      )}
    </div>
  )
}
