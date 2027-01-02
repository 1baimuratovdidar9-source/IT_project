import { Icon } from '../ui'
import { Katex } from './katex'
import { EXPR_COLORS, type ExpressionItem } from './model'

export interface ParsedExpr { id: string; parsed: { ok: boolean; tex?: string; error?: string } | undefined }

export function ExpressionPanel({
  expressions,
  selectedId,
  parsedList,
  colorOpen,
  setColorOpen,
  updateExpression,
  selectExpression,
  removeExpression,
  addExpression,
  examples,
  t,
}: {
  expressions: ExpressionItem[]
  selectedId: string | null
  parsedList: ParsedExpr[]
  colorOpen: string | null
  setColorOpen: (v: string | null | ((prev: string | null) => string | null)) => void
  updateExpression: (id: string, patch: Partial<ExpressionItem>) => void
  selectExpression: (id: string) => void
  removeExpression: (id: string) => void
  addExpression: (input?: string) => void
  examples: { label: string; expr: string }[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: (key: any) => string
}) {
  return (
<section className="card flex min-w-0 flex-col gap-3 p-4">
  <div className="flex items-center justify-between gap-2">
    <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{t('graphExprTitle')}</span>
    <span className="chip chip-sm">{expressions.filter((item) => item.input.trim() !== '').length}</span>
  </div>

  <div className="flex flex-col gap-2.5">
    {expressions.map((expression, index) => {
      const parsed = parsedList.find((item) => item.id === expression.id)?.parsed
      const selected = selectedId === expression.id
      const empty = expression.input.trim() === ''
      return (
        <div
          key={expression.id}
          className={`rounded-xl border p-3 transition ${selected ? 'border-accent-text bg-accent-soft/40' : 'border-border bg-panel-2'}`}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="relative grid size-6 shrink-0 cursor-pointer place-items-center rounded-full border border-border"
              style={{ background: expression.color }}
              aria-label={t('graphColor')}
              title={t('graphColor')}
              onClick={() => setColorOpen((prev: string | null) => (prev === expression.id ? null : expression.id))}
            >
              <span className="sr-only">{t('graphColor')}</span>
            </button>
            <span className="w-4 shrink-0 text-center font-mono text-[11px] text-muted">{index + 1}</span>
            <input
              className="min-w-0 flex-1 border-0 bg-transparent py-0.5 font-mono text-[13.5px] text-text outline-none placeholder:font-sans placeholder:text-muted"
              value={expression.input}
              onChange={(event) => updateExpression(expression.id, { input: event.target.value })}
              onFocus={() => selectExpression(expression.id)}
              placeholder={t('graphExprPlaceholder')}
              spellCheck={false}
              autoComplete="off"
              aria-label={t('graphExprPlaceholder')}
            />
            <button
              type="button"
              className="icon-btn size-8 shrink-0"
              onClick={() => updateExpression(expression.id, { visible: !expression.visible })}
              aria-label={expression.visible ? t('graphHide') : t('graphShow')}
              title={expression.visible ? t('graphHide') : t('graphShow')}
            >
              <Icon name={expression.visible ? 'eye' : 'eye'} size={15} className={expression.visible ? '' : 'opacity-35'} />
            </button>
            <button
              type="button"
              className="icon-btn size-8 shrink-0"
              onClick={() => removeExpression(expression.id)}
              aria-label={t('graphDeleteExpr')}
              title={t('graphDeleteExpr')}
            >
              <Icon name="trash" size={15} />
            </button>
          </div>

          {colorOpen === expression.id && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-panel p-2">
              {EXPR_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`size-6 cursor-pointer rounded-full border-2 transition ${
                    expression.color === color ? 'border-text' : 'border-transparent'
                  }`}
                  style={{ background: color }}
                  aria-label={t('graphColor')}
                  onClick={() => {
                    updateExpression(expression.id, { color })
                    setColorOpen(null)
                  }}
                />
              ))}
            </div>
          )}

          {!empty && parsed && (
            <div className="mt-2 min-h-6 border-t border-border/70 pt-2 text-[13px] leading-relaxed text-text-2">
              {parsed.ok ? (
                <Katex tex={parsed.tex ?? ''} />
              ) : (
                <span className="flex items-start gap-1.5 text-[12px] text-red">
                  <Icon name="info" size={13} className="mt-0.5 shrink-0" />
                  <span>{parsed.error || t('graphExprError')}</span>
                </span>
              )}
            </div>
          )}
        </div>
      )
    })}
  </div>

  <button type="button" className="btn btn-soft btn-sm" onClick={() => addExpression()}>
    <Icon name="plus" size={15} />
    {t('graphExprAdd')}
  </button>

  <div className="border-t border-border pt-3">
    <div className="mb-2 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{t('graphExamples')}</div>
    <div className="flex flex-wrap gap-1.5">
      {examples.map((example) => (
        <button
          key={example.expr}
          type="button"
          title={example.expr}
          className="cursor-pointer rounded-lg border border-border bg-panel-2 px-2.5 py-1 font-mono text-[11.5px] text-text-2 transition hover:border-border-strong hover:text-text"
          onClick={() => addExpression(example.expr)}
        >
          {example.label}
        </button>
      ))}
    </div>
    <p className="mt-3 text-[11.5px] leading-relaxed text-muted">{t('graphExprHelp')}</p>
  </div>
</section>
  )
}
