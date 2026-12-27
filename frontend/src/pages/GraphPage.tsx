import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import katex from 'katex'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { Icon, PageHead, apiErrorText } from '../ui'
import GraphCanvas, { type PlotExpression } from '../graph/GraphCanvas'
import GeometryCanvas from '../graph/GeometryCanvas'
import { analyzeExpression, fmtNum, parseExpression } from '../graph/engine'
import {
  EXPR_COLORS,
  createDefaultState,
  newId,
  sliderScope,
  type ExpressionItem,
  type GraphState,
  type SliderDef,
  type Viewport,
} from '../graph/model'
import { saveCurrentState } from '../graph/storage'
import { createGraph, deleteGraph, getGraph, listGraphs, setGraphShare, type GraphSummary } from '../graph/api'
import { findScenario, guidedScenarios, type GuidedStep } from '../graph/guided'
import type { Lang } from '../types'

function Katex({ tex, block = false }: { tex: string; block?: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, { throwOnError: false, displayMode: block })
    } catch {
      return tex
    }
  }, [tex, block])
  return <span className={block ? 'block' : 'inline-block'} dangerouslySetInnerHTML={{ __html: html }} />
}

function nextColor(existing: ExpressionItem[]): string {
  const used = existing.map((item) => item.color)
  return EXPR_COLORS.find((color) => !used.includes(color)) ?? EXPR_COLORS[existing.length % EXPR_COLORS.length]
}

/** Returns the value only after it stops changing for `delay` ms. */
function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

interface InitialData {
  state: GraphState
  returnTo: string | null
}

function buildInitialState(search: URLSearchParams, lang: Lang = 'ru'): InitialData {
  // Always start with a clean graph. Saved graphs open from "My graphs".
  let state: GraphState = createDefaultState()
  const returnParam = search.get('return')
  const returnTo = returnParam && returnParam.startsWith('/') && !returnParam.startsWith('//') ? returnParam : null

  const exprParams = search
    .getAll('expr')
    .flatMap((value) => value.split('||'))
    .map((value) => value.trim())
    .filter(Boolean)

  const skillParam = search.get('skill')
  const skillId = skillParam && Number.isFinite(Number(skillParam)) ? Number(skillParam) : null
  const skillTitle = search.get('skillTitle')
  const topicTitle = search.get('topic')

  if (exprParams.length > 0) {
    let expressions: ExpressionItem[] = []
    for (const input of exprParams) {
      if (expressions.some((item) => item.input.trim().toLowerCase() === input.toLowerCase())) continue
      expressions = [...expressions, { id: newId('expr'), input, color: nextColor(expressions), visible: true }]
    }
    if (expressions.length === 0) {
      expressions = [{ id: newId('expr'), input: exprParams[0], color: EXPR_COLORS[0], visible: true }]
    }
    state = {
      ...state,
      mode: 'graph',
      expressions,
      selectedId: expressions[expressions.length - 1]?.id ?? null,
      guided: { scenarioId: null, completed: [], answers: {} },
      skillId: skillId ?? state.skillId,
      skillTitle: skillTitle ?? state.skillTitle,
      topicTitle: topicTitle ?? state.topicTitle,
    }
  } else {
    if (skillId !== null) state = { ...state, skillId, skillTitle: skillTitle ?? state.skillTitle, topicTitle: topicTitle ?? state.topicTitle }
    const modeParam = search.get('mode')
    if (modeParam === 'geometry' || modeParam === 'graph') state = { ...state, mode: modeParam }
  }

  const guidedParam = search.get('guided')
  const scenario = findScenario(guidedParam, lang)
  if (scenario) {
    state = applyScenario(state, scenario.id, lang)
  }

  return { state, returnTo }
}

function applyScenario(base: GraphState, scenarioId: string, lang: Lang = 'ru'): GraphState {
  const scenario = findScenario(scenarioId, lang)
  if (!scenario) return base
  const { setup } = scenario
  const expressions: ExpressionItem[] = setup.expressions.map((input, index) => ({
    id: newId('expr'),
    input,
    color: EXPR_COLORS[index % EXPR_COLORS.length],
    visible: true,
  }))
  const sliders: SliderDef[] = setup.sliders.map((seed) => ({
    ...seed,
    initial: seed.value,
    playing: false,
  }))
  return {
    ...base,
    mode: 'graph',
    expressions,
    sliders,
    viewport: { ...setup.viewport },
    selectedId: expressions[0]?.id ?? null,
    guided: { scenarioId: scenario.id, completed: [], answers: {} },
    topicTitle: scenario.topicTitle,
  }
}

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
  const [savedList, setSavedList] = useState<GraphSummary[]>([])
  const [savedLoading, setSavedLoading] = useState(false)
  const [shareLinks, setShareLinks] = useState<Record<number, string>>({})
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

  const refreshSaved = async () => {
    setSavedLoading(true)
    try {
      setSavedList(await listGraphs())
    } catch (err) {
      flash(apiErrorText(err, t))
    } finally {
      setSavedLoading(false)
    }
  }

  const openSavedModal = () => {
    setModal('saved')
    void refreshSaved()
  }

  const confirmSave = async () => {
    try {
      await createGraph(saveName, state)
      setSavedList(await listGraphs())
      setModal(null)
      flash(t('graphSavedOk'))
    } catch (err) {
      flash(apiErrorText(err, t))
    }
  }

  const openSaved = async (id: number) => {
    try {
      const entry = await getGraph(id)
      setState({ ...entry.state, sliders: entry.state.sliders.map((s) => ({ ...s, playing: false })), updatedAt: new Date().toISOString() })
      setPicked(null)
      setGuidedOpen(entry.state.guided.scenarioId !== null)
      setModal(null)
    } catch (err) {
      flash(apiErrorText(err, t))
    }
  }

  const removeSaved = async (id: number) => {
    try {
      await deleteGraph(id)
      setShareLinks((prev) => {
        const next = { ...prev }
        delete next[id]
        return next
      })
      await refreshSaved()
    } catch (err) {
      flash(apiErrorText(err, t))
    }
  }

  const toggleShare = async (id: number) => {
    const entry = savedList.find((item) => item.id === id)
    if (!entry) return
    try {
      const result = await setGraphShare(id, !entry.shared)
      setSavedList((prev) => prev.map((item) => (item.id === id ? { ...item, shared: result.shared } : item)))
      if (result.shared && result.token) {
        setShareLinks((prev) => ({ ...prev, [id]: `${window.location.origin}/g/${result.token}` }))
      } else {
        setShareLinks((prev) => {
          const next = { ...prev }
          delete next[id]
          return next
        })
      }
    } catch (err) {
      flash(apiErrorText(err, t))
    }
  }

  const copyShareLink = async (id: number) => {
    const link = shareLinks[id]
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      flash(t('graphShareCopied'))
    } catch {
      flash(t('graphShareHint'))
    }
  }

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
          {/* ------------------------------------------------ expression panel */}
          <section className="card flex min-w-0 flex-col gap-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-bold tracking-[0.08em] text-muted uppercase">{t('graphExprTitle')}</span>
              <span className="chip chip-sm">{state.expressions.filter((item) => item.input.trim() !== '').length}</span>
            </div>

            <div className="flex flex-col gap-2.5">
              {state.expressions.map((expression, index) => {
                const parsed = parsedList.find((item) => item.id === expression.id)?.parsed
                const selected = state.selectedId === expression.id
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
                        onClick={() => setColorOpen((prev) => (prev === expression.id ? null : expression.id))}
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
                          <Katex tex={parsed.tex} />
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

          {/* ------------------------------------------- guided + analysis panel */}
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
                    {guidedScenarios(lang).map((item) => (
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
                      {scenario.steps.map((step, stepIndex) => {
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
                                      {step.question.options.map((option) => {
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
                        {analysis.roots.slice(0, 8).map((root) => (
                          <span key={root} className="chip chip-sm font-mono">x ≈ {fmtNum(root, 3)}</span>
                        ))}
                      </div>
                    )}
                  </div>

                  {analysis.extrema.length > 0 && (
                    <div>
                      <div className="rec-meta">{t('graphExtrema')}</div>
                      <div className="mt-1.5 flex flex-col gap-1 text-[12px] text-text-2">
                        {analysis.extrema.slice(0, 6).map((point) => (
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
                        {analysis.intersections.map((info) => (
                          <div key={info.withId} className="flex flex-col gap-1">
                            <span className="flex items-center gap-1.5 font-mono text-[11.5px] text-text-2">
                              <span className="size-2 rounded-full" style={{ background: info.color }} />
                              {info.withInput}
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {info.points.map((point) => (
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
                          {analysis.domain.map((part) => `[${fmtNum(part.a, 2)}; ${fmtNum(part.b, 2)}]`).join(' ∪ ')}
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
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_304px]">
          <section className="card h-[560px] overflow-hidden p-0 xl:h-[660px]">
            <GeometryCanvas
              viewport={state.viewport}
              onViewport={setViewport}
              objects={state.geometry.objects}
              onChange={(objects) => setState((prev) => ({ ...prev, geometry: { objects } }))}
              theme={theme}
            />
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
                  {t('graphSavedAssoc')}: {[state.topicTitle, state.skillTitle].filter(Boolean).join(' · ')}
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
      )}

      {modal === 'saved' && (
        <div className="modal-backdrop" role="presentation" onClick={() => setModal(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={t('graphSavedTitle')} onClick={(event) => event.stopPropagation()}>
            <div className="modal-title">{t('graphSavedTitle')}</div>
            {savedLoading && savedList.length === 0 ? (
              <div className="mini-empty">…</div>
            ) : savedList.length === 0 ? (
              <div className="mini-empty">{t('graphSavedEmpty')}</div>
            ) : (
              <div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
                {savedList.map((entry) => (
                  <div key={entry.id} className="flex flex-col gap-2 rounded-xl border border-border bg-panel-2 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-[13.5px] font-semibold text-text">{entry.name}</div>
                        <div className="mt-0.5 text-[11.5px] text-muted">
                          {entry.mode === 'geometry' ? t('graphModeGeometry') : t('graphModeGraph')} ·{' '}
                          {new Date(entry.updated_at).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </div>
                        {(entry.topic_title || entry.skill_title) && (
                          <div className="mt-0.5 text-[11.5px] text-muted">
                            {t('graphSavedAssoc')}: {[entry.topic_title, entry.skill_title].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => openSaved(entry.id)}>
                          {t('graphSavedLoad')}
                        </button>
                        <button type="button" className="btn btn-soft btn-sm" onClick={() => toggleShare(entry.id)}>
                          {entry.shared ? t('graphShareOff') : t('graphShareOn')}
                        </button>
                        <button
                          type="button"
                          className="icon-btn size-8"
                          onClick={() => removeSaved(entry.id)}
                          aria-label={t('graphSavedDelete')}
                          title={t('graphSavedDelete')}
                        >
                          <Icon name="trash" size={15} />
                        </button>
                      </div>
                    </div>
                    {entry.shared && (
                      <div className="flex flex-col gap-1.5 border-t border-border pt-2">
                        <span className="text-[11.5px] text-muted">{t('graphShareHint')}</span>
                        {shareLinks[entry.id] ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              className="input h-8 min-w-0 flex-1 px-2 py-1 font-mono text-[11.5px]"
                              value={shareLinks[entry.id]}
                              readOnly
                              onFocus={(event) => event.target.select()}
                              aria-label={t('graphShareOn')}
                            />
                            <button type="button" className="btn btn-soft btn-sm shrink-0" onClick={() => copyShareLink(entry.id)}>
                              {t('graphShareCopy')}
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11.5px] text-muted">{t('graphShareRotate')}</span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setModal(null)}>
                {t('close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
