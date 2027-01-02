import { EXPR_COLORS, createDefaultState, newId, type ExpressionItem, type GraphState, type SliderDef, type Viewport } from './model'
import { findScenario, type GuidedStep } from './guided'
import type { Lang } from '../types'

export function nextColor(existing: ExpressionItem[]): string {
  const used = existing.map((item) => item.color)
  return EXPR_COLORS.find((color) => !used.includes(color)) ?? EXPR_COLORS[existing.length % EXPR_COLORS.length]
}

export interface InitialData {
  state: GraphState
  returnTo: string | null
}

export function buildInitialState(search: URLSearchParams, lang: Lang = 'ru'): InitialData {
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

export function applyScenario(base: GraphState, scenarioId: string, lang: Lang = 'ru'): GraphState {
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
    viewport: { ...setup.viewport } as Viewport,
    selectedId: expressions[0]?.id ?? null,
    guided: { scenarioId: scenario.id, completed: [], answers: {} },
    topicTitle: scenario.topicTitle,
  }
}
