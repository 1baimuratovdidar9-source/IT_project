import { Diagram } from './Diagram'
import { TheoryBody } from './TheoryBody'
import type { TFunction, TheoryCard } from './types'
import { Icon } from '../ui'

const WIDE_DIAGRAMS = new Set(['function_graph', 'tangent_line', 'area_under_curve', 'unit_circle', 'tree_diagram', 'coordinate_plane'])

export function TheoryCardView({
  card,
  editOpen,
  busy,
  t,
  onEdit,
  onRemove,
}: {
  card: TheoryCard
  editOpen: boolean
  busy: boolean
  t: TFunction
  onEdit: () => void
  onRemove: () => void
}) {
  return (
    <section className="card overflow-hidden">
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
        {card.editable && !editOpen && (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <button type="button" className="btn btn-soft btn-sm" onClick={onEdit}>
              <Icon name="edit" size={14} /> {t('theoryEdit')}
            </button>
            <button type="button" className="btn btn-soft btn-sm" onClick={onRemove} disabled={busy}>
              <Icon name="trash" size={14} /> {t('theoryDelete')}
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 p-5 sm:p-6">
        <TheoryBody body={card.body} />
      </div>

      {card.diagrams.length > 0 && (
        <div className="flex flex-col gap-2.5 border-t border-border px-5 py-5 sm:px-6">
          <div className="text-[11px] font-bold tracking-[0.1em] text-muted uppercase">{t('theoryDiagrams')}</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {card.diagrams.map((diagram, i) => (
              <div
                className={`flex items-center justify-center rounded-xl border border-border bg-panel-2 p-3 ${
                  WIDE_DIAGRAMS.has(diagram.type) ? 'sm:col-span-2' : ''
                }`}
                key={i}
              >
                <div className="w-full max-w-[420px]">
                  <Diagram diagram={diagram} />
                </div>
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
  )
}
