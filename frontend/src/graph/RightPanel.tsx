/* eslint-disable @typescript-eslint/no-explicit-any */
import { Icon } from '../ui'
import { Katex } from './katex'
import { guidedScenarios } from './guided'
import { fmtNum } from './engine'
import type { GraphState } from './model'

export function RightPanel({
  state,
  t,
  lang,
  guidedOpen,
  scenario,
  guidedDone,
  exitScenario,
  startScenario,
  applyGuidedStep,
  markStep,
  answerQuestion,
  analysis,
  analysisTarget,
  analysisOpen,
  setAnalysisOpen,
}: {
  state: GraphState
  t: (key: any, params?: any) => string
  lang: string
  guidedOpen: boolean
  scenario: any
  guidedDone: number
  exitScenario: () => void
  startScenario: (id: string) => void
  applyGuidedStep: (step: any) => void
  markStep: (stepId: string, done: boolean) => void
  answerQuestion: (step: any, optionId: string) => void
  analysis: any
  analysisTarget: any
  analysisOpen: boolean
  setAnalysisOpen: (v: boolean | ((p: boolean) => boolean)) => void
}) {
  return (
<div className="flex min-w-0 flex-col gap-4">
  {guidedOpen && (
    <section className="card flex min-w-0 flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="eyebrow">{t('graphGuided')}</div>
          <h2 className="card-title">{scenario ? scenario.title : t('graphGuidedTitle')}</h2>
          {scenario && <div className="card-sub">{scenario.intro}</div>}
        </div>
        {scenario && (
          <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={exitScenario}>
            {t('graphGuidedExit')}
          </button>
        )}
      </div>

      {!scenario && (
        <div className="flex flex-col gap-2">
          <p className="text-[12.5px] leading-relaxed text-text-2">{t('graphGuidedChoose')}</p>
          {guidedScenarios(lang as any).map((item) => (
            <button
              key={item.id}
              type="button"
              className="flex cursor-pointer flex-col gap-1 rounded-xl border border-border bg-panel-2 px-3 py-2.5 text-left transition hover:border-accent-text"
              onClick={() => startScenario(item.id)}
            >
              <span className="flex items-center justify-between gap-2 text-[13.5px] font-semibold text-text">
                {item.title}
                <Icon name="arrowRight" size={14} className="shrink-0 text-muted" />
              </span>
              <span className="text-[11.5px] text-muted">{item.topicTitle}</span>
            </button>
          ))}
        </div>
      )}

      {scenario && (
        <>
          <div className="flex items-center justify-between gap-2 text-[11.5px] text-muted">
            <span className="flex items-center gap-1.5">
              <Icon name="book" size={13} />
              {scenario.topicTitle}
            </span>
            <span>
              {guidedDone} / {scenario.steps.length}
            </span>
          </div>
          <div className="bar h-1">
            <span style={{ width: `${Math.round((guidedDone / Math.max(1, scenario.steps.length)) * 100)}%`, background: 'var(--accent)' }} />
          </div>
          <ol className="flex flex-col gap-3">
            {scenario.steps.map((step: any, stepIndex: number) => {
              const done = state.guided.completed.includes(step.id)
              const answer = state.guided.answers[step.id]
              return (
                <li key={step.id} className={`rounded-xl border p-3 ${done ? 'border-green/35 bg-green/6' : 'border-border bg-panel-2'}`}>
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-bold ${
                        done ? 'border-green/50 bg-green/15 text-green' : 'border-border text-muted'
                      }`}
                    >
                      {done ? <Icon name="check" size={13} /> : stepIndex + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] leading-relaxed text-text-2">{step.text}</div>

                      {step.apply && (
                        <button
                          type="button"
                          className="btn btn-soft btn-sm mt-2"
                          onClick={() => applyGuidedStep(step)}
                          disabled={done}
                        >
                          <Icon name="plus" size={13} />
                          {step.apply.buttonLabel ?? t('graphGuidedApply')}
                        </button>
                      )}

                      {!step.apply && !step.question && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm mt-2"
                          onClick={() => markStep(step.id, !done)}
                        >
                          <Icon name="check" size={13} />
                          {done ? t('graphGuidedStepUndone') : t('graphGuidedStepDone')}
                        </button>
                      )}

                      {step.question && (
                        <div className="mt-2 flex flex-col gap-2">
                          <div className="text-[13px] font-semibold text-text">{step.question.prompt}</div>
                          <div className="flex flex-col gap-1.5">
                            {step.question.options.map((option: any) => {
                              const chosen = answer === option.id
                              const correct = option.id === step.question!.correct
                              const showState = !!answer && (chosen || (correct && answer !== step.question!.correct))
                              return (
                                <button
                                  key={option.id}
                                  type="button"
                                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[12.5px] transition ${
                                    chosen && correct
                                      ? 'border-green/50 bg-green/10 text-green'
                                      : chosen && !correct
                                        ? 'border-red/50 bg-red/10 text-red'
                                        : showState
                                          ? 'border-green/40 bg-green/6 text-green'
                                          : 'border-border bg-panel text-text-2 hover:border-border-strong hover:text-text'
                                  }`}
                                  onClick={() => answerQuestion(step, option.id)}
                                >
                                  {showState && <Icon name={option.id === step.question!.correct ? 'check' : 'x'} size={13} className="shrink-0" />}
                                  <span>{option.text}</span>
                                </button>
                              )
                            })}
                          </div>
                          {answer && (
                            <div
                              className={`rounded-lg px-2.5 py-2 text-[12px] leading-relaxed ${
                                answer === step.question.correct ? 'bg-green/8 text-text-2' : 'bg-red/8 text-text-2'
                              }`}
                            >
                              <b className={answer === step.question.correct ? 'text-green' : 'text-red'}>
                                {answer === step.question.correct ? t('graphGuidedCorrect') : t('graphGuidedWrong')}
                              </b>{' '}
                              {step.question.explain}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        </>
      )}
    </section>
  )}

  <section className="card flex min-w-0 flex-col gap-3 p-4">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{t('graphAnalysisTitle')}</span>
      <button
        type="button"
        className="icon-btn size-8"
        onClick={() => setAnalysisOpen((v) => !v)}
        aria-label={t('graphAnalysisTitle')}
        aria-expanded={analysisOpen}
      >
        <Icon name={analysisOpen ? 'chevronDown' : 'chevronRight'} size={15} />
      </button>
    </div>

    {analysisOpen && (!analysis || !analysisTarget || !analysisTarget.parsed.node) && (
      <div className="mini-empty">{t('graphAnalysisEmpty')}</div>
    )}

    {analysisOpen && analysis && analysisTarget && (
      <>
        <div className="flex items-center gap-2 rounded-lg border border-border bg-panel-2 px-2.5 py-2 text-[12px] text-text-2">
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: analysisTarget.color }} />
          <span className="min-w-0 flex-1 truncate font-mono">{analysisTarget.input}</span>
        </div>

        {analysis.vertex && (
          <div>
            <div className="rec-meta">{t('graphVertex')}</div>
            <div className="mt-1 font-mono text-[13px] text-text">
              ({fmtNum(analysis.vertex.x, 3)}; {fmtNum(analysis.vertex.y, 3)})
            </div>
          </div>
        )}

        <div>
          <div className="rec-meta">{t('graphRoots')}</div>
          {analysis.roots.length === 0 ? (
            <div className="mt-1 text-[12px] text-muted">{t('graphNoRoots')}</div>
          ) : (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {analysis.roots.slice(0, 8).map((root: any) => (
                <span key={root} className="chip chip-sm font-mono">x ≈ {fmtNum(root, 3)}</span>
              ))}
            </div>
          )}
        </div>

        {analysis.extrema.length > 0 && (
          <div>
            <div className="rec-meta">{t('graphExtrema')}</div>
            <div className="mt-1.5 flex flex-col gap-1 text-[12px] text-text-2">
              {analysis.extrema.slice(0, 6).map((point: any) => (
                <div key={`${point.kind}-${point.x}`} className="flex items-center justify-between gap-2">
                  <span>
                    {point.kind === 'min' ? t('graphExtremumMin') : t('graphExtremumMax')}
                  </span>
                  <span className="font-mono text-text">
                    ({fmtNum(point.x, 3)}; {fmtNum(point.y, 3)})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="rec-meta">{t('graphIntersections')}</div>
          {analysis.intersections.length === 0 ? (
            <div className="mt-1 text-[12px] text-muted">{t('graphNoIntersections')}</div>
          ) : (
            <div className="mt-1.5 flex flex-col gap-2">
              {analysis.intersections.map((info: any) => (
                <div key={info.withId} className="flex flex-col gap-1">
                  <span className="flex items-center gap-1.5 font-mono text-[11.5px] text-text-2">
                    <span className="size-2 rounded-full" style={{ background: info.color }} />
                    {info.withInput}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {info.points.map((point: any) => (
                      <span key={point.x} className="chip chip-sm font-mono">
                        ({fmtNum(point.x, 3)}; {fmtNum(point.y, 3)})
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="rec-meta">{t('graphDerivative')}</div>
          {analysis.derivativeTex ? (
            <div className="mt-1.5 overflow-x-auto text-[13px] text-text">
              <Katex tex={`f'(x) = ${analysis.derivativeTex}`} />
            </div>
          ) : (
            <div className="mt-1 text-[12px] text-muted">{t('graphDerivativeNA')}</div>
          )}
        </div>

        {analysis.integral && (
          <div>
            <div className="rec-meta">{t('graphIntegral')}</div>
            <div className="mt-1 font-mono text-[12.5px] text-text">
              {t('graphIntegralOn', {
                from: fmtNum(analysis.integral.from, 2),
                to: fmtNum(analysis.integral.to, 2),
                value: fmtNum(analysis.integral.value, 4),
              })}
            </div>
          </div>
        )}

        <div>
          <div className="rec-meta">{t('graphDomain')}</div>
          <div className="mt-1 text-[12px] text-text-2">
            {analysis.domain.length === 1 &&
            analysis.domain[0].a <= state.viewport.xMin + 1e-6 &&
            analysis.domain[0].b >= state.viewport.xMax - 1e-6 ? (
              t('graphDomainAll')
            ) : (
              <span className="font-mono">
                {analysis.domain.map((part: any) => `[${fmtNum(part.a, 2)}; ${fmtNum(part.b, 2)}]`).join(' ∪ ')}
              </span>
            )}
          </div>
        </div>

        <div>
          <div className="rec-meta">{t('graphRange')}</div>
          <div className="mt-1 font-mono text-[12px] text-text-2">
            {analysis.range ? `[${fmtNum(analysis.range.min, 3)}; ${fmtNum(analysis.range.max, 3)}]` : '—'}
          </div>
        </div>

        <p className="border-t border-border pt-3 text-[11px] leading-relaxed text-muted">{t('graphAnalysisNote')}</p>
      </>
    )}
  </section>
</div>
  )
}
