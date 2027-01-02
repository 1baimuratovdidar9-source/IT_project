import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { buildInitialState, applyScenario, nextColor, type InitialData } from '../graph/state'
import { ExpressionPanel } from '../graph/ExpressionPanel'
import { RightPanel } from '../graph/RightPanel'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { Icon, ModalPortal, PageHead, apiErrorText } from '../ui'
import GraphCanvas, { type PlotExpression } from '../graph/GraphCanvas'
const GeometryCanvas = lazy(() => import('../graph/GeometryCanvas'))
import { analyzeExpression, fmtNum, parseExpression } from '../graph/engine'
import {
  EXPR_COLORS,
  newId,
  sliderScope,
  type ExpressionItem,
  type GraphState,
  type SliderDef,
  type Viewport,
} from '../graph/model'
import { saveCurrentState } from '../graph/storage'
import { createGraph, type GraphDetail } from '../graph/api'
import GraphLibraryModal from '../graph/GraphLibraryModal'
import { findScenario, type GuidedStep } from '../graph/guided'


export default function GraphPage() {
  const { theme } = useAuth()
  const { t, locale, lang } = useI18n()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [initial] = useState<InitialData>(() => buildInitialState(searchParams, lang))
  const returnTo = initial.returnTo

  const [state, setState] = useState<GraphState>(initial.state)
  const [guidedOpen, setGuidedOpen] = useState(initial.state.guided.scenarioId !== null)
  const [picked, setPicked] = useState<{ exprId: string; x: number; y: number } | null>(null)
  const [colorOpen, setColorOpen] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [modal, setModal] = useState<'save' | 'saved' | null>(null)
  const [saveName, setSaveName] = useState('')
  const [analysisOpen, setAnalysisOpen] = useState(true)
  const dirsRef = useRef<Record<string, number>>({})
  const noticeTimer = useRef<number | null>(null)

  const flash = useCallback((text: string) => {
    setNotice(text)
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 3200)
  }, [])

  /* ------------------------------------------------------------- persistence */
  useEffect(() => {
    const timer = window.setTimeout(() => saveCurrentState(state), 250)
    return () => window.clearTimeout(timer)
  }, [state])

  /* --------------------------------------------------------- parsed expressions */
  const parsedList: PlotExpression[] = useMemo(
    () => state.expressions.map((item) => ({ ...item, parsed: parseExpression(item.input) })),
    [state.expressions],
  )
  const validList = useMemo(() => parsedList.filter((item) => item.parsed.ok), [parsedList])
  const visibleList = useMemo(() => validList.filter((item) => item.visible), [validList])
  const scope = useMemo(() => sliderScope(state.sliders), [state.sliders])
  // Analysis waits for the slider animation to settle, so it is not recomputed on every tick.
  const analysisScope = useDebouncedValue(scope, 140)

  /* ------------------------------------------------------ automatic sliders */
  const paramsSignature = useMemo(
    () => parsedList.map((item) => `${item.id}:${item.parsed.ok ? item.parsed.params.join(',') : ''}`).join('|'),
    [parsedList],
  )

  useEffect(() => {
    const used = new Set<string>()
    for (const item of parsedList) {
      if (item.parsed.ok) for (const name of item.parsed.params) used.add(name)
    }
    setState((prev) => {
      const kept = prev.sliders.filter((slider) => used.has(slider.name))
      const added = [...used]
        .filter((name) => !kept.some((slider) => slider.name === name))
        .map((name) => ({ name, min: -5, max: 5, step: 0.5, value: 1, initial: 1, playing: false }))
      if (kept.length === prev.sliders.length && added.length === 0) return prev
      return { ...prev, sliders: [...kept, ...added] }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsSignature])

  /* ---------------------------------------------------------- slider animation */
  const anyPlaying = state.sliders.some((slider) => slider.playing)
  useEffect(() => {
    if (!anyPlaying) return
    const timer = window.setInterval(() => {
      setState((prev) => ({
        ...prev,
        sliders: prev.sliders.map((slider) => {
          if (!slider.playing) return slider
          const range = slider.max - slider.min
          const dir = dirsRef.current[slider.name] ?? 1
          const delta = Math.max(slider.step, range / 120)
          let next = slider.value + dir * delta
          if (next >= slider.max) {
            next = slider.max
            dirsRef.current[slider.name] = -1
          } else if (next <= slider.min) {
            next = slider.min
            dirsRef.current[slider.name] = 1
          }
          const snapped = slider.min + Math.round((next - slider.min) / slider.step) * slider.step
          const value = Math.min(slider.max, Math.max(slider.min, Number(snapped.toFixed(6))))
          return { ...slider, value }
        }),
      }))
    }, 60)
    return () => window.clearInterval(timer)
  }, [anyPlaying])

  /* ------------------------------------------------------------- expressions */
  const addExpression = (input = '') => {
    // A non-empty input fills the first empty row instead of adding a new row next to it.
    const empty = input.trim() !== '' ? state.expressions.find((item) => item.input.trim() === '') : undefined
    if (empty) {
      setState((prev) => ({
        ...prev,
        expressions: prev.expressions.map((item) =>
          item.id === empty.id
            ? { ...item, input, color: nextColor(prev.expressions.filter((other) => other.input.trim() !== '')) }
            : item,
        ),
        selectedId: empty.id,
      }))
      return
    }
    const expression: ExpressionItem = {
      id: newId('expr'),
      input,
      color: nextColor(state.expressions.filter((item) => item.input.trim() !== '')),
      visible: true,
    }
    setState((prev) => ({ ...prev, expressions: [...prev.expressions, expression], selectedId: expression.id }))
  }

  const updateExpression = (id: string, patch: Partial<ExpressionItem>) => {
    setPicked((prev) => (prev && prev.exprId === id && patch.input !== undefined ? null : prev))
    setState((prev) => ({ ...prev, expressions: prev.expressions.map((item) => (item.id === id ? { ...item, ...patch } : item)) }))
  }

  const removeExpression = (id: string) => {
    setPicked((prev) => (prev && prev.exprId === id ? null : prev))
    setState((prev) => {
      const rest = prev.expressions.filter((item) => item.id !== id)
      const expressions = rest.length > 0 ? rest : [{ id: newId('expr'), input: '', color: EXPR_COLORS[0], visible: true }]
      return {
        ...prev,
        expressions,
        selectedId: prev.selectedId === id ? null : prev.selectedId,
      }
    })
  }

  const selectExpression = (id: string) => {
    setState((prev) => ({ ...prev, selectedId: id }))
  }

  /* ---------------------------------------------------------------- sliders */
  const updateSlider = (name: string, patch: Partial<SliderDef>) => {
    setState((prev) => ({ ...prev, sliders: prev.sliders.map((slider) => (slider.name === name ? { ...slider, ...patch } : slider)) }))
  }

  const togglePlay = (name: string) => {
    dirsRef.current[name] = 1
    setState((prev) => ({
      ...prev,
      sliders: prev.sliders.map((slider) => (slider.name === name ? { ...slider, playing: !slider.playing } : slider)),
    }))
  }

  const resetSlider = (name: string) => {
    dirsRef.current[name] = 1
    setState((prev) => ({
      ...prev,
      sliders: prev.sliders.map((slider) => (slider.name === name ? { ...slider, value: slider.initial, playing: false } : slider)),
    }))
  }

  /* --------------------------------------------------------------- analysis */
  const analysisTarget = useMemo(() => {
    const selected = validList.find((item) => item.id === state.selectedId)
    if (selected) return selected
    return visibleList[0] ?? null
  }, [validList, visibleList, state.selectedId])

  const analysis = useMemo(() => {
    if (!analysisTarget) return null
    const others = visibleList
      .filter((item) => item.id !== analysisTarget.id)
      .map((item) => ({ id: item.id, input: item.input, color: item.color, evaluator: item.parsed.evaluator!, node: item.parsed.node }))
    return analyzeExpression(
      {
        id: analysisTarget.id,
        input: analysisTarget.input,
        color: analysisTarget.color,
        evaluator: analysisTarget.parsed.evaluator!,
        node: analysisTarget.parsed.node,
      },
      others,
      state.viewport,
      analysisScope,
    )
  }, [analysisTarget, visibleList, state.viewport, analysisScope])

  /* ---------------------------------------------------------------- guided */
  const scenario = findScenario(state.guided.scenarioId, lang)
  const startScenario = (id: string) => {
    setPicked(null)
    setGuidedOpen(true)
    setAnalysisOpen(true)
    setState((prev) => applyScenario(prev, id, lang))
  }

  const exitScenario = () => {
    setGuidedOpen(false)
    setState((prev) => ({ ...prev, guided: { scenarioId: null, completed: [], answers: {} } }))
  }

  const markStep = (stepId: string, done: boolean) => {
    setState((prev) => ({
      ...prev,
      guided: {
        ...prev.guided,
        completed: done
          ? prev.guided.completed.includes(stepId)
            ? prev.guided.completed
            : [...prev.guided.completed, stepId]
          : prev.guided.completed.filter((id) => id !== stepId),
      },
    }))
  }

  const applyGuidedStep = (step: GuidedStep) => {
    if (!step.apply) return
    const apply = step.apply
    setPicked(null)
    setState((prev) => {
      const target = apply.input.trim().toLowerCase()
      const exists = prev.expressions.find((item) => item.input.trim().toLowerCase() === target)
      let expressions = prev.expressions
      if (!exists) {
        expressions = [
          ...prev.expressions.filter((item) => item.input.trim() !== ''),
          { id: newId('expr'), input: apply.input, color: nextColor(prev.expressions.filter((item) => item.input.trim() !== '')), visible: true },
        ]
      }
      let sliders = prev.sliders
      if (apply.slider && !sliders.some((slider) => slider.name === apply.slider!.name)) {
        sliders = [...sliders, { ...apply.slider, initial: apply.slider.value, playing: false }]
      }
      return {
        ...prev,
        mode: 'graph',
        expressions,
        sliders,
        selectedId: expressions.find((item) => item.input.trim().toLowerCase() === target)?.id ?? prev.selectedId,
        guided: {
          ...prev.guided,
          completed: prev.guided.completed.includes(step.id) ? prev.guided.completed : [...prev.guided.completed, step.id],
        },
      }
    })
  }

  const answerQuestion = (step: GuidedStep, optionId: string) => {
    if (!step.question) return
    setState((prev) => ({
      ...prev,
      guided: {
        ...prev.guided,
        answers: { ...prev.guided.answers, [step.id]: optionId },
        completed:
          optionId === step.question!.correct && !prev.guided.completed.includes(step.id)
            ? [...prev.guided.completed, step.id]
            : prev.guided.completed,
      },
    }))
  }

  /* ----------------------------------------------------------------- saved */
  const openSaveModal = () => {
    const suggested = scenario
      ? scenario.title
      : state.skillTitle || state.topicTitle || `${t('graphSaveDefaultName')} ${new Date().toLocaleDateString(locale)}`
    setSaveName(suggested)
    setModal('save')
  }

  const openSavedModal = () => setModal('saved')

  const confirmSave = async () => {
    try {
      await createGraph(saveName, state)
      setModal(null)
      flash(t('graphSavedOk'))
    } catch (err) {
      flash(apiErrorText(err, t))
    }
  }

  const applyOpenedGraph = useCallback((entry: GraphDetail) => {
    setState({ ...entry.state, sliders: entry.state.sliders.map((s) => ({ ...s, playing: false })), updatedAt: new Date().toISOString() })
    setPicked(null)
    setGuidedOpen(entry.state.guided.scenarioId !== null)
    setModal(null)
  }, [])

  /* ------------------------------------------------------------------ view */
  const setMode = (mode: GraphState['mode']) => setState((prev) => ({ ...prev, mode }))
  const setViewport = useCallback((viewport: Viewport) => setState((prev) => ({ ...prev, viewport })), [])

  const hasVisible = visibleList.length > 0
  const examples: { label: string; expr: string }[] = [
    { label: 'y = x', expr: 'x' },
    { label: 'y = 2x + 1', expr: '2*x + 1' },
    { label: 'y = x²', expr: 'x^2' },
    { label: 'y = x² − 4', expr: 'x^2 - 4' },
    { label: 'y = x³ − 3x', expr: 'x^3 - 3*x' },
    { label: 'y = √x', expr: 'sqrt(x)' },
    { label: 'y = 1/x', expr: '1/x' },
    { label: 'y = |x|', expr: 'abs(x)' },
    { label: 'y = sin(x)', expr: 'sin(x)' },
    { label: 'y = cos(x)', expr: 'cos(x)' },
    { label: 'y = 2^x', expr: '2^x' },
    { label: 'y = ln(x)', expr: 'ln(x)' },
    { label: 'y = ax² + bx + c', expr: 'a*x^2 + b*x + c' },
    { label: 'y = a·sin(bx)', expr: 'a*sin(b*x)' },
  ]
  const guidedDone = scenario ? scenario.steps.filter((step) => state.guided.completed.includes(step.id)).length : 0

  return (
    <div className="page">
      <PageHead eyebrow={t('graphEyebrow')} title={t('graphTitle')} sub={t('graphSub')}>
        <div className="inline-flex rounded-xl border border-border bg-panel-2 p-1" role="tablist" aria-label={t('graphTitle')}>
          {(['graph', 'geometry'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={state.mode === mode}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-[13px] font-semibold transition ${
                state.mode === mode ? 'bg-panel text-text shadow-card' : 'text-muted hover:text-text'
              }`}
              onClick={() => setMode(mode)}
            >
              {mode === 'graph' ? t('graphModeGraph') : t('graphModeGeometry')}
            </button>
          ))}
        </div>
        {state.mode === 'graph' && (
          <button
            type="button"
            className={`btn btn-sm ${guidedOpen ? 'btn-primary' : 'btn-soft'}`}
            onClick={() => setGuidedOpen((v) => !v)}
            aria-pressed={guidedOpen}
          >
            <Icon name="lightbulb" size={15} />
            {t('graphGuided')}
          </button>
        )}
        <button type="button" className="btn btn-soft btn-sm" onClick={openSavedModal}>
          <Icon name="book" size={15} />
          {t('graphMyGraphs')}
        </button>
        <button type="button" className="btn btn-soft btn-sm" onClick={openSaveModal}>
          <Icon name="check" size={15} />
          {t('graphSave')}
        </button>
        {returnTo && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate(returnTo)}>
            <Icon name="arrowLeft" size={15} />
            {t('graphBackToQuestion')}
          </button>
        )}
      </PageHead>

      {notice && (
        <div className="hint-box">
          <Icon name="check" size={15} /> {notice}
        </div>
      )}

      {state.skillTitle && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="chip chip-sm">
            <Icon name="target" size={13} />
            {t('graphActiveSkill')}: {state.skillTitle}
          </span>
          {state.topicTitle && <span className="chip chip-sm">{state.topicTitle}</span>}
        </div>
      )}

      {state.mode === 'graph' ? (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[300px_minmax(0,1fr)_304px]">
          <ExpressionPanel
            expressions={state.expressions}
            selectedId={state.selectedId}
            parsedList={parsedList}
            colorOpen={colorOpen}
            setColorOpen={setColorOpen}
            updateExpression={updateExpression}
            selectExpression={selectExpression}
            removeExpression={removeExpression}
            addExpression={addExpression}
            examples={examples}
            t={t}
          />

          {/* ------------------------------------------------------ graph canvas */}
          <div className="flex min-w-0 flex-col gap-4">
            <section className="card relative h-[440px] overflow-hidden p-0 sm:h-[520px] xl:h-[600px]">
              <GraphCanvas
                viewport={state.viewport}
                onViewport={setViewport}
                expressions={parsedList}
                scope={scope}
                picked={picked}
                onPick={(point) => {
                  setPicked(point)
                  if (point) selectExpression(point.exprId)
                }}
                selectedId={state.selectedId}
                theme={theme}
              />
              {!hasVisible && (
                <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
                  <div className="max-w-xs rounded-xl border border-border bg-panel/92 px-4 py-3 text-center text-[13px] leading-relaxed text-text-2 shadow-card backdrop-blur">
                    {t('graphCanvasEmpty')}
                  </div>
                </div>
              )}
            </section>

            {state.sliders.length > 0 && (
              <section className="card flex min-w-0 flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{t('graphSlidersTitle')}</span>
                  <span className="text-[11.5px] text-muted">{t('graphSlidersHint')}</span>
                </div>
                <div className="flex flex-col gap-3">
                  {state.sliders.map((slider) => (
                    <div key={slider.name} className="flex flex-col gap-2.5 rounded-xl border border-border bg-panel-2 p-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="w-5 text-center font-display text-[17px] leading-none font-extrabold text-accent-text italic">{slider.name}</span>
                        <input
                          type="range"
                          className="g-slider min-w-0 flex-1"
                          min={slider.min}
                          max={slider.max}
                          step={slider.step}
                          value={slider.value}
                          onChange={(event) => updateSlider(slider.name, { value: Number(event.target.value) })}
                          aria-label={`${slider.name} = ${slider.value}`}
                        />
                        <span className="w-14 shrink-0 text-right font-mono text-[13px] font-semibold text-text">{fmtNum(slider.value, 2)}</span>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            className="icon-btn size-8"
                            onClick={() => togglePlay(slider.name)}
                            aria-label={slider.playing ? t('graphPause') : t('graphPlay')}
                            title={slider.playing ? t('graphPause') : t('graphPlay')}
                          >
                            <Icon name={slider.playing ? 'x' : 'play'} size={14} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn size-8"
                            onClick={() => resetSlider(slider.name)}
                            aria-label={t('graphSliderReset')}
                            title={t('graphSliderReset')}
                          >
                            <Icon name="refresh" size={14} />
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {(
                          [
                            ['min', 'graphSliderMin'],
                            ['max', 'graphSliderMax'],
                            ['step', 'graphSliderStep'],
                          ] as const
                        ).map(([field, labelKey]) => (
                          <label key={field} className="flex items-center gap-1.5 text-[11px] text-muted">
                            <span>{t(labelKey)}</span>
                            <input
                              type="number"
                              className="input h-8 w-20 px-2 py-1 font-mono text-xs"
                              value={slider[field]}
                              step={field === 'step' ? 'any' : undefined}
                              onChange={(event) => {
                                const raw = Number(event.target.value)
                                if (!Number.isFinite(raw)) return
                                if (field === 'min') {
                                  const min = Math.min(raw, slider.max - slider.step)
                                  updateSlider(slider.name, { min, value: Math.max(min, Math.min(slider.max, slider.value)) })
                                } else if (field === 'max') {
                                  const max = Math.max(raw, slider.min + slider.step)
                                  updateSlider(slider.name, { max, value: Math.max(slider.min, Math.min(max, slider.value)) })
                                } else {
                                  const step = Math.abs(raw) || 0.1
                                  updateSlider(slider.name, { step })
                                }
                              }}
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <RightPanel
            state={state}
            t={t}
            lang={lang}
            guidedOpen={guidedOpen}
            scenario={scenario}
            guidedDone={guidedDone}
            exitScenario={exitScenario}
            startScenario={startScenario}
            applyGuidedStep={applyGuidedStep}
            markStep={markStep}
            answerQuestion={answerQuestion}
            analysis={analysis}
            analysisTarget={analysisTarget}
            analysisOpen={analysisOpen}
            setAnalysisOpen={setAnalysisOpen}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_304px]">
          <section className="card h-[560px] overflow-hidden p-0 xl:h-[660px]">
            <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted">Loading…</div>}>
              <GeometryCanvas
                viewport={state.viewport}
                onViewport={setViewport}
                objects={state.geometry.objects}
                onChange={(objects) => setState((prev) => ({ ...prev, geometry: { objects } }))}
                theme={theme}
              />
            </Suspense>
          </section>
          <section className="card flex min-w-0 flex-col gap-2 p-4">
            <div className="eyebrow">{t('graphModeGeometry')}</div>
            <h2 className="card-title">{t('geoHelpTitle')}</h2>
            <p className="text-[12.5px] leading-relaxed text-text-2">{t('geoHelpText')}</p>
            <p className="text-[11.5px] leading-relaxed text-muted">{t('geoHelpMeasure')}</p>
          </section>
        </div>
      )}

      {/* ------------------------------------------------------------- modals */}
      {modal === 'save' && (
        <ModalPortal>
        <div className="modal-backdrop" role="presentation" onClick={() => setModal(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={t('graphSaveTitle')} onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">{t('graphSaveTitle')}</div>
            <div className="form">
              <label className="field">
                <span>{t('graphSaveName')}</span>
                <input
                  className="input"
                  value={saveName}
                  onChange={(event) => setSaveName(event.target.value)}
                  autoFocus
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') confirmSave()
                  }}
                />
              </label>
              {(state.skillTitle || state.topicTitle) && (
                <div className="text-[12px] text-muted">
                  {`${t('graphSavedAssoc')}: ${[state.topicTitle, state.skillTitle].filter(Boolean).join(' · ')}`}
                </div>
              )}
              <div className="text-[12px] text-muted">{t('graphSavedLocalNote')}</div>
              <div className="modal-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setModal(null)}>
                  {t('cancel')}
                </button>
                <button type="button" className="btn btn-primary" onClick={confirmSave}>
                  <Icon name="check" size={16} />
                  {t('save')}
                </button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {modal === 'saved' && <GraphLibraryModal onClose={() => setModal(null)} onOpen={applyOpenedGraph} />}
    </div>
  )
}
