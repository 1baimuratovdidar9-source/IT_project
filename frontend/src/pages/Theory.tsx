import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useI18n } from '../i18n'
import { ErrorBox, Icon, Loader, apiErrorText } from '../ui'
import TutorPanel, { useTutorStatus } from '../TutorPanel'

export interface TheoryExample {
  title?: string
  steps: string[]
}

export interface TheoryDiagram {
  type: string
  params: Record<string, unknown>
}

export interface TheoryCard {
  id: number
  topic_id: number | null
  skill_id: number | null
  title: string
  body: string
  formulas: string[]
  examples: TheoryExample[]
  diagrams: TheoryDiagram[]
  position: number
  editable: boolean
}

interface TheoryResponse {
  topic: { id: number; title: string; description: string; grade: number | null } | null
  skill: { id: number; title: string } | null
  editable: boolean
  cards: TheoryCard[]
}

const ACCENT = 'var(--accent)'
const INK = 'var(--text)'
const MUTED = 'var(--muted)'
const GRID = 'var(--border)'

function Diagram({ diagram }: { diagram: TheoryDiagram }) {
  const p = diagram.params || {}
  const num = (key: string, fallback: number) => {
    const value = Number(p[key])
    return Number.isFinite(value) ? value : fallback
  }
  const labelText = typeof p.label === 'string' ? p.label : ''

  if (diagram.type === 'number_line') {
    const min = num('min', 0)
    const max = num('max', 10)
    const step = num('step', 1)
    const points = Array.isArray(p.points) ? (p.points as { value: number; label?: string }[]) : []
    const x = (v: number) => 30 + ((v - min) / (max - min || 1)) * 300
    const ticks: number[] = []
    if ((max - min) / step <= 20) {
      for (let v = min; v <= max; v += step) ticks.push(v)
    }
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 150" role="img" aria-label={labelText || diagram.type}>
        <line x1="20" y1="100" x2="345" y2="100" stroke={MUTED} strokeWidth="2" />
        <path d="M345 100 l-10 -5 v10 z" fill={MUTED} />
        {ticks.map((v) => (
          <g key={v}>
            <line x1={x(v)} y1="94" x2={x(v)} y2="106" stroke={MUTED} strokeWidth="2" />
            <text x={x(v)} y="126" textAnchor="middle" fontSize="12" fill={MUTED}>{v}</text>
          </g>
        ))}
        {points.map((pt, i) => (
          <g key={i}>
            <circle cx={x(pt.value)} cy="100" r="5" fill={ACCENT} />
            <text x={x(pt.value)} y="80" textAnchor="middle" fontSize="13" fill={INK}>{pt.label ?? pt.value}</text>
          </g>
        ))}
      </svg>
    )
  }

  if (diagram.type === 'fraction_bar') {
    const parts = Math.max(1, num('parts', 4))
    const filled = Math.max(0, Math.min(parts, num('filled', 1)))
    const w = 300 / parts
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 140" role="img" aria-label={labelText || diagram.type}>
        {Array.from({ length: parts }, (_, i) => (
          <rect
            key={i}
            x={30 + i * w}
            y="40"
            width={w}
            height="50"
            fill={i < filled ? ACCENT : 'none'}
            fillOpacity={i < filled ? 0.85 : 1}
            stroke={INK}
            strokeWidth="1.2"
          />
        ))}
        <text x="180" y="120" textAnchor="middle" fontSize="14" fill={INK}>{labelText}</text>
      </svg>
    )
  }

  if (diagram.type === 'rectangle') {
    const width = num('width', 4)
    const height = num('height', 3)
    const scale = Math.min(260 / width, 100 / height)
    const w = width * scale
    const h = height * scale
    const x0 = (360 - w) / 2
    const y0 = 30 + (100 - h) / 2
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 160" role="img" aria-label={labelText || diagram.type}>
        <rect x={x0} y={y0} width={w} height={h} fill={ACCENT} fillOpacity="0.15" stroke={ACCENT} strokeWidth="2" />
        <text x={180} y="150" textAnchor="middle" fontSize="14" fill={INK}>{labelText}</text>
      </svg>
    )
  }

  if (diagram.type === 'right_triangle') {
    const a = num('a', 3)
    const b = num('b', 4)
    const scale = Math.min(230 / a, 100 / b)
    const aw = a * scale
    const bh = b * scale
    const x0 = 60
    const y0 = 125
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 160" role="img" aria-label={labelText || diagram.type}>
        <polygon
          points={`${x0},${y0} ${x0 + aw},${y0} ${x0},${y0 - bh}`}
          fill={ACCENT}
          fillOpacity="0.15"
          stroke={ACCENT}
          strokeWidth="2"
        />
        <rect x={x0} y={y0 - 12} width="12" height="12" fill="none" stroke={MUTED} strokeWidth="1.5" />
        <text x={x0 + aw / 2} y={y0 + 20} textAnchor="middle" fontSize="13" fill={INK}>{a}</text>
        <text x={x0 - 12} y={y0 - bh / 2} textAnchor="middle" fontSize="13" fill={INK}>{b}</text>
        <text x="180" y="152" textAnchor="middle" fontSize="14" fill={INK}>{labelText}</text>
      </svg>
    )
  }

  if (diagram.type === 'cuboid') {
    const a = num('a', 3)
    const b = num('b', 4)
    const c = num('c', 5)
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 180" role="img" aria-label={labelText || diagram.type}>
        <polygon points="80,70 220,70 250,40 110,40" fill={ACCENT} fillOpacity="0.12" stroke={ACCENT} strokeWidth="2" />
        <rect x="80" y="70" width="140" height="80" fill={ACCENT} fillOpacity="0.2" stroke={ACCENT} strokeWidth="2" />
        <polygon points="220,70 250,40 250,120 220,150" fill={ACCENT} fillOpacity="0.1" stroke={ACCENT} strokeWidth="2" />
        <line x1="110" y1="40" x2="110" y2="120" stroke={ACCENT} strokeWidth="1.5" strokeDasharray="4 4" />
        <line x1="110" y1="120" x2="250" y2="120" stroke={ACCENT} strokeWidth="1.5" strokeDasharray="4 4" />
        <line x1="110" y1="120" x2="80" y2="150" stroke={ACCENT} strokeWidth="1.5" strokeDasharray="4 4" />
        <text x="150" y="168" textAnchor="middle" fontSize="14" fill={INK}>{labelText || `${a} · ${b} · ${c}`}</text>
      </svg>
    )
  }

  if (diagram.type === 'bar_chart') {
    const bars = Array.isArray(p.bars) ? (p.bars as { label: string; value: number }[]) : []
    const maxValue = Math.max(1, ...bars.map((bar) => bar.value))
    const slot = 300 / Math.max(1, bars.length)
    const barW = Math.min(50, slot * 0.6)
    const unit = typeof p.unit === 'string' ? p.unit : ''
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 190" role="img" aria-label={unit || diagram.type}>
        <line x1="25" y1="150" x2="340" y2="150" stroke={MUTED} strokeWidth="2" />
        {bars.map((bar, i) => {
          const h = (bar.value / maxValue) * 110
          const x = 30 + i * slot + (slot - barW) / 2
          return (
            <g key={i}>
              <rect x={x} y={150 - h} width={barW} height={h} fill={ACCENT} fillOpacity="0.8" rx="3" />
              <text x={x + barW / 2} y={144 - h} textAnchor="middle" fontSize="13" fill={INK}>{bar.value}</text>
              <text x={x + barW / 2} y={170} textAnchor="middle" fontSize="13" fill={MUTED}>{bar.label}</text>
            </g>
          )
        })}
        {unit && <text x="340" y="24" textAnchor="end" fontSize="12" fill={MUTED}>{unit}</text>}
      </svg>
    )
  }

  if (diagram.type === 'balance') {
    const left = typeof p.left === 'string' ? p.left : ''
    const right = typeof p.right === 'string' ? p.right : ''
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 180" role="img" aria-label={labelText || diagram.type}>
        <line x1="180" y1="42" x2="180" y2="140" stroke={MUTED} strokeWidth="3" />
        <path d="M144 156 L180 132 L216 156 Z" fill={ACCENT} fillOpacity="0.22" stroke={ACCENT} strokeWidth="2" />
        <line x1="50" y1="42" x2="310" y2="42" stroke={ACCENT} strokeWidth="4" strokeLinecap="round" />
        <circle cx="180" cy="42" r="5.5" fill={ACCENT} />
        <line x1="66" y1="42" x2="66" y2="72" stroke={MUTED} strokeWidth="1.5" />
        <path d="M36 72 H96 L88 94 H44 Z" fill={ACCENT} fillOpacity="0.16" stroke={ACCENT} strokeWidth="2" />
        <text x="66" y="116" textAnchor="middle" fontSize="14" fill={INK}>{left}</text>
        <line x1="294" y1="42" x2="294" y2="72" stroke={MUTED} strokeWidth="1.5" />
        <path d="M264 72 H324 L316 94 H272 Z" fill={ACCENT} fillOpacity="0.16" stroke={ACCENT} strokeWidth="2" />
        <text x="294" y="116" textAnchor="middle" fontSize="14" fill={INK}>{right}</text>
        {labelText && <text x="180" y="174" textAnchor="middle" fontSize="12.5" fill={MUTED}>{labelText}</text>}
      </svg>
    )
  }

  if (diagram.type === 'square_area') {
    const al = typeof p.a === 'string' ? p.a : 'a'
    const bl = typeof p.b === 'string' ? p.b : 'b'
    const unit = 32
    const av = 3
    const bv = 2
    const side = (av + bv) * unit
    const x0 = (360 - side) / 2
    const y0 = 22
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 210" role="img" aria-label={labelText || diagram.type}>
        <rect x={x0} y={y0} width={av * unit} height={av * unit} fill={ACCENT} fillOpacity="0.75" />
        <rect x={x0 + av * unit} y={y0} width={bv * unit} height={av * unit} fill={ACCENT} fillOpacity="0.32" />
        <rect x={x0} y={y0 + av * unit} width={av * unit} height={bv * unit} fill={ACCENT} fillOpacity="0.32" />
        <rect x={x0 + av * unit} y={y0 + av * unit} width={bv * unit} height={bv * unit} fill={ACCENT} fillOpacity="0.14" />
        <rect x={x0} y={y0} width={side} height={side} fill="none" stroke={INK} strokeWidth="1.6" />
        <text x={x0 + (av * unit) / 2} y={y0 + (av * unit) / 2 + 5} textAnchor="middle" fontSize="17" fontWeight="600" fill="#fff">{al}²</text>
        <text x={x0 + av * unit + (bv * unit) / 2} y={y0 + (av * unit) / 2 + 5} textAnchor="middle" fontSize="15" fill={INK}>{al}{bl}</text>
        <text x={x0 + (av * unit) / 2} y={y0 + av * unit + (bv * unit) / 2 + 5} textAnchor="middle" fontSize="15" fill={INK}>{al}{bl}</text>
        <text x={x0 + av * unit + (bv * unit) / 2} y={y0 + av * unit + (bv * unit) / 2 + 5} textAnchor="middle" fontSize="15" fill={INK}>{bl}²</text>
        <text x={x0 + (av * unit) / 2} y={y0 + side + 18} textAnchor="middle" fontSize="13" fill={MUTED}>{al}</text>
        <text x={x0 + av * unit + (bv * unit) / 2} y={y0 + side + 18} textAnchor="middle" fontSize="13" fill={MUTED}>{bl}</text>
        <text x={x0 - 12} y={y0 + (av * unit) / 2 + 5} textAnchor="end" fontSize="13" fill={MUTED}>{al}</text>
        <text x={x0 - 12} y={y0 + av * unit + (bv * unit) / 2 + 5} textAnchor="end" fontSize="13" fill={MUTED}>{bl}</text>
        {labelText && <text x="180" y="204" textAnchor="middle" fontSize="12.5" fill={MUTED}>{labelText}</text>}
      </svg>
    )
  }

  if (diagram.type === 'area_model') {
    const al = typeof p.a === 'string' ? p.a : 'a'
    const bl = typeof p.b === 'string' ? p.b : 'b'
    const cl = typeof p.c === 'string' ? p.c : 'c'
    const h = 84
    const wb = 100
    const wc = 140
    const x0 = (360 - (wb + wc)) / 2
    const y0 = 40
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 180" role="img" aria-label={labelText || diagram.type}>
        <rect x={x0} y={y0} width={wb} height={h} fill={ACCENT} fillOpacity="0.62" />
        <rect x={x0 + wb} y={y0} width={wc} height={h} fill={ACCENT} fillOpacity="0.24" />
        <rect x={x0} y={y0} width={wb + wc} height={h} fill="none" stroke={INK} strokeWidth="1.6" />
        <line x1={x0 + wb} y1={y0} x2={x0 + wb} y2={y0 + h} stroke={INK} strokeWidth="1.2" />
        <text x={x0 + wb / 2} y={y0 + h / 2 + 5} textAnchor="middle" fontSize="16" fontWeight="600" fill="#fff">{al}{bl}</text>
        <text x={x0 + wb + wc / 2} y={y0 + h / 2 + 5} textAnchor="middle" fontSize="16" fill={INK}>{al}{cl}</text>
        <text x={x0 + wb / 2} y={y0 - 10} textAnchor="middle" fontSize="14" fill={MUTED}>{bl}</text>
        <text x={x0 + wb + wc / 2} y={y0 - 10} textAnchor="middle" fontSize="14" fill={MUTED}>{cl}</text>
        <text x={x0 - 12} y={y0 + h / 2 + 5} textAnchor="end" fontSize="15" fill={ACCENT}>{al}</text>
        {labelText && <text x="180" y="164" textAnchor="middle" fontSize="12.5" fill={MUTED}>{labelText}</text>}
      </svg>
    )
  }

  if (diagram.type === 'route') {
    const left = typeof p.left === 'string' ? p.left : ''
    const right = typeof p.right === 'string' ? p.right : ''
    const distance = typeof p.distance === 'string' ? p.distance : ''
    return (
      <svg className="block h-auto w-full" viewBox="0 0 360 170" role="img" aria-label={labelText || diagram.type}>
        <line x1="40" y1="86" x2="320" y2="86" stroke={MUTED} strokeWidth="2.5" strokeDasharray="2 6" strokeLinecap="round" />
        <circle cx="40" cy="86" r="7" fill={ACCENT} />
        <circle cx="320" cy="86" r="7" fill={ACCENT} />
        <path d="M100 78 L128 86 L100 94 Z" fill={ACCENT} />
        <path d="M260 78 L232 86 L260 94 Z" fill={ACCENT} />
        <text x="40" y="64" textAnchor="middle" fontSize="13" fill={INK}>{left}</text>
        <text x="320" y="64" textAnchor="middle" fontSize="13" fill={INK}>{right}</text>
        <line x1="40" y1="124" x2="320" y2="124" stroke={INK} strokeWidth="1.4" />
        <line x1="40" y1="116" x2="40" y2="132" stroke={INK} strokeWidth="1.4" />
        <line x1="320" y1="116" x2="320" y2="132" stroke={INK} strokeWidth="1.4" />
        <text x="180" y="118" textAnchor="middle" fontSize="14" fill={INK}>{distance}</text>
        {labelText && <text x="180" y="156" textAnchor="middle" fontSize="12" fill={MUTED}>{labelText}</text>}
      </svg>
    )
  }

  if (diagram.type === 'coordinate_plane') {
    const size = Math.max(1, num('size', 5))
    const points = Array.isArray(p.points) ? (p.points as { x: number; y: number; label?: string }[]) : []
    const scale = 130 / size
    const cx = 170
    const cy = 160
    const mapX = (v: number) => cx + v * scale
    const mapY = (v: number) => cy - v * scale
    const grid: number[] = []
    for (let v = -size; v <= size; v += 1) grid.push(v)
    return (
      <svg className="block h-auto w-full" viewBox="0 0 340 320" role="img" aria-label={diagram.type}>
        {grid.map((v) => (
          <g key={v}>
            <line x1={mapX(v)} y1={mapY(-size)} x2={mapX(v)} y2={mapY(size)} stroke={GRID} strokeWidth="1" />
            <line x1={mapX(-size)} y1={mapY(v)} x2={mapX(size)} y2={mapY(v)} stroke={GRID} strokeWidth="1" />
          </g>
        ))}
        <line x1={mapX(-size)} y1={cy} x2={mapX(size)} y2={cy} stroke={MUTED} strokeWidth="2" />
        <line x1={cx} y1={mapY(-size)} x2={cx} y2={mapY(size)} stroke={MUTED} strokeWidth="2" />
        <text x={mapX(size) - 4} y={cy + 18} textAnchor="end" fontSize="12" fill={MUTED}>x</text>
        <text x={cx + 10} y={mapY(size) + 12} fontSize="12" fill={MUTED}>y</text>
        {(Array.isArray(p.lines) ? (p.lines as { k: number; b: number; label?: string }[]) : []).map((line, idx) => {
          const k = Number(line.k)
          const b = Number(line.b)
          const ends: [number, number][] = []
          const consider = (x: number, y: number) => {
            if (Math.abs(y) <= size + 1e-6 && x >= -size - 1e-6 && x <= size + 1e-6) ends.push([x, y])
          }
          consider(-size, k * -size + b)
          consider(size, k * size + b)
          if (k !== 0) {
            for (const y of [-size, size]) consider((y - b) / k, y)
          }
          const unique = ends.filter((pt, i) => ends.findIndex((q) => Math.abs(q[0] - pt[0]) < 1e-6 && Math.abs(q[1] - pt[1]) < 1e-6) === i)
          if (unique.length < 2) return null
          const [p1, p2] = unique
          const color = idx % 2 === 0 ? ACCENT : 'var(--blue)'
          return (
            <g key={`line-${idx}`}>
              <line x1={mapX(p1[0])} y1={mapY(p1[1])} x2={mapX(p2[0])} y2={mapY(p2[1])} stroke={color} strokeWidth="2.2" strokeLinecap="round" />
              {line.label && (
                <text x={mapX(p2[0]) - 6} y={mapY(p2[1]) - 6} textAnchor="end" fontSize="11" fill={color}>{line.label}</text>
              )}
            </g>
          )
        })}
        {grid
          .filter((v) => v !== 0 && v % Math.max(1, Math.round(size / 5)) === 0)
          .map((v) => (
            <g key={`t${v}`}>
              <text x={mapX(v)} y={cy + 15} textAnchor="middle" fontSize="10" fill={MUTED}>{v}</text>
              <text x={cx - 8} y={mapY(v) + 4} textAnchor="end" fontSize="10" fill={MUTED}>{v}</text>
            </g>
          ))}
        {points.map((pt, i) => (
          <g key={i}>
            <circle cx={mapX(pt.x)} cy={mapY(pt.y)} r="5" fill={ACCENT} />
            <text
              x={mapX(pt.x) + (pt.x < 0 ? -8 : 8)}
              y={mapY(pt.y) + (pt.y < 0 ? 16 : -8)}
              textAnchor={pt.x < 0 ? 'end' : 'start'}
              fontSize="12"
              fill={INK}
            >
              {pt.label ?? `(${pt.x}; ${pt.y})`}
            </text>
          </g>
        ))}
      </svg>
    )
  }

  return null
}

interface EditState {
  id: number | null
  title: string
  body: string
  formulas: string
}

export default function TheoryView({
  topicId,
  skillId,
  onBack,
}: {
  topicId: number
  skillId: number | null
  onBack: () => void
}) {
  const { t } = useI18n()
  const [data, setData] = useState<TheoryResponse | null>(null)
  const [error, setError] = useState('')
  const [edit, setEdit] = useState<EditState | null>(null)
  const [actionError, setActionError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [tutorOpen, setTutorOpen] = useState(false)
  const tutorStatus = useTutorStatus()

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

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">{t('theoryEyebrow')}</div>
          <h1 className="page-title">
            {data?.topic ? t('theoryTitle', { topic: data.topic.title }) : t('theory')}
          </h1>
          {data?.topic?.grade ? (
            <p className="page-sub">
              {t('gradeN', { n: data.topic.grade })}
              {data.skill ? ` · ${data.skill.title}` : ''}
            </p>
          ) : null}
        </div>
        <div className="page-head-actions">
          {tutorStatus?.enabled && (
            <button
              type="button"
              className="btn btn-soft"
              aria-expanded={tutorOpen}
              onClick={() => setTutorOpen((v) => !v)}
            >
              <Icon name="sparkles" size={16} />
              {t('tutor')}
            </button>
          )}
          <button type="button" className="btn btn-soft" onClick={onBack}>
            <Icon name="arrowLeft" size={16} />
            {t('backToSkills')}
          </button>
        </div>
      </header>

      {tutorOpen && tutorStatus?.enabled && (
        <div className="mb-4">
          <TutorPanel
            key={`${topicId}-${skillId ?? 'topic'}`}
            topicId={topicId}
            skillId={skillId}
            allowMistake={false}
            onClose={() => setTutorOpen(false)}
          />
        </div>
      )}

      {error && <ErrorBox>{error}</ErrorBox>}
      {!data && !error && <Loader />}

      {data && (
        <div className="flex flex-col gap-4">
          {note && (
            <div className="hint-box">
              <Icon name="check" size={15} /> {note}
            </div>
          )}
          {actionError && <ErrorBox>{actionError}</ErrorBox>}

          {data.cards.length === 0 && !edit && (
            <div className="card p-5">
              <div className="mini-empty">
                <Icon name="info" size={16} /> {t('theoryEmpty')}
              </div>
            </div>
          )}

          {data.cards.map((card) => (
            <section className="card overflow-hidden" key={card.id}>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border bg-gradient-to-br from-accent/12 via-panel to-panel p-5 sm:p-6">
                <div className="min-w-0 flex-1">
                  <div className="eyebrow">{t('theoryEyebrow')}</div>
                  <h2 className="font-display text-[clamp(calc(var(--num-scale)*22px),2.6vw,calc(var(--num-scale)*30px))] leading-tight font-extrabold tracking-[-0.02em]">{card.title}</h2>
                  {card.skill_id !== null && <div className="card-sub">{t('theorySkillBadge')}</div>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="chip chip-sm">
                      {t('theoryStats', { f: card.formulas.length, e: card.examples.length, d: card.diagrams.length })}
                    </span>
                  </div>
                </div>
                {card.editable && !edit && (
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => startEdit(card)}>
                      <Icon name="edit" size={14} /> {t('theoryEdit')}
                    </button>
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => void remove(card)} disabled={busy}>
                      <Icon name="trash" size={14} /> {t('theoryDelete')}
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-3 p-5 sm:p-6">
                {card.body.split('\n\n').map((paragraph, i) => (
                  <p className={i === 0 ? 'text-[16.5px] leading-[1.7] text-text' : 'text-[15px] leading-[1.75] text-text-2'} key={i}>{paragraph}</p>
                ))}
              </div>

              {card.diagrams.length > 0 && (
                <div className="flex flex-col gap-2.5 border-t border-border px-5 py-5 sm:px-6">
                  <div className="text-[11px] font-bold tracking-[0.1em] text-muted uppercase">{t('theoryDiagrams')}</div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {card.diagrams.map((diagram, i) => (
                      <div className="flex items-center justify-center rounded-xl border border-border bg-panel-2 p-3" key={i}>
                        <Diagram diagram={diagram} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {card.formulas.length > 0 && (
                <div className="flex flex-col gap-2.5 border-t border-border px-5 py-5 sm:px-6">
                  <div className="text-[11px] font-bold tracking-[0.1em] text-muted uppercase">{t('theoryFormulas')}</div>
                  <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
                    {card.formulas.map((formula, i) => (
                      <div className="rounded-xl border border-border bg-panel-2 px-4 py-3 text-center font-display text-[16px] font-bold text-text" key={i}>{formula}</div>
                    ))}
                  </div>
                </div>
              )}

              {card.examples.length > 0 && (
                <div className="flex flex-col gap-2.5 border-t border-border px-5 py-5 sm:px-6">
                  <div className="text-[11px] font-bold tracking-[0.1em] text-muted uppercase">{t('theoryExamples')}</div>
                  <div className="flex flex-col gap-3">
                    {card.examples.map((example, i) => (
                      <div className="rounded-xl border border-border bg-panel-2 p-4" key={i}>
                        {example.title && <div className="mb-2 text-sm font-semibold">{example.title}</div>}
                        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[13.5px] leading-relaxed text-text-2 marker:text-muted">
                          {(example.steps || []).map((step, j) => (
                            <li key={j}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          ))}

          {data.editable && !edit && (
            <div>
              <button type="button" className="btn btn-primary" onClick={startCreate}>
                <Icon name="plus" size={16} /> {t('theoryAdd')}
              </button>
            </div>
          )}

          {edit && (
            <section className="card p-5">
              <h2 className="card-title">
                {edit.id === null ? t('theoryAdd') : t('theoryEdit')}
              </h2>
              <div className="form mt-4">
                <label className="field">
                  <span>{t('theoryCardTitle')}</span>
                  <input
                    className="input"
                    value={edit.title}
                    maxLength={200}
                    onChange={(e) => setEdit({ ...edit, title: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>{t('theoryCardBody')}</span>
                  <textarea
                    className="input textarea min-h-36"
                    rows={6}
                    value={edit.body}
                    onChange={(e) => setEdit({ ...edit, body: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>{t('theoryCardFormulas')}</span>
                  <textarea
                    className="input textarea min-h-24"
                    rows={3}
                    value={edit.formulas}
                    onChange={(e) => setEdit({ ...edit, formulas: e.target.value })}
                  />
                </label>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={busy}>
                  {t('save')}
                </button>
                <button type="button" className="btn btn-soft" onClick={() => setEdit(null)} disabled={busy}>
                  {t('cancel')}
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
