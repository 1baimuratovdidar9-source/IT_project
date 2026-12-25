import type { Viewport } from './model'

export interface GuidedSliderSeed {
  name: string
  min: number
  max: number
  step: number
  value: number
}

export interface GuidedStep {
  id: string
  text: string
  apply?: {
    input: string
    slider?: GuidedSliderSeed
    buttonLabel?: string
  }
  question?: {
    prompt: string
    options: { id: string; text: string }[]
    correct: string
    explain: string
  }
}

export interface GuidedScenario {
  id: string
  title: string
  topicTitle: string
  intro: string
  setup: {
    expressions: string[]
    sliders: GuidedSliderSeed[]
    viewport: Viewport
  }
  steps: GuidedStep[]
}

/**
 * Guided explorations use real Astra topics: "Функции и графики" and
 * "Квадратичная функция". Texts are static and do not depend on an AI model.
 */
export const GUIDED_SCENARIOS: GuidedScenario[] = [
  {
    id: 'quadratic',
    title: 'Квадратичная функция',
    topicTitle: 'Квадратичная функция',
    intro: 'Как коэффициенты a и c меняют параболу y = ax² + c.',
    setup: {
      expressions: ['a*x^2'],
      sliders: [{ name: 'a', min: -3, max: 3, step: 0.1, value: 1 }],
      viewport: { xMin: -6, xMax: 6, yMin: -5, yMax: 7 },
    },
    steps: [
      {
        id: 'plot',
        text: 'На поле построен график y = ax². Ползунок a уже внизу под графиком.',
      },
      {
        id: 'change',
        text: 'Двигайте ползунок a от −3 до 3. Следите за направлением ветвей и шириной параболы.',
      },
      {
        id: 'shift',
        text: 'Добавьте свободный член c: y = ax² + c.',
        apply: {
          input: 'a*x^2 + c',
          slider: { name: 'c', min: -5, max: 5, step: 0.5, value: 0 },
          buttonLabel: 'Добавить y = ax² + c',
        },
      },
      {
        id: 'move',
        text: 'Меняйте c и смотрите, как график сдвигается по вертикали.',
      },
      {
        id: 'question',
        text: 'Проверьте себя.',
        question: {
          prompt: 'Что произойдёт с графиком y = ax², если a < 0?',
          options: [
            { id: 'down', text: 'Ветви параболы направлены вниз' },
            { id: 'right', text: 'График сдвинется вправо' },
            { id: 'narrow', text: 'График станет прямой' },
          ],
          correct: 'down',
          explain: 'При a < 0 ветви направлены вниз. Чем больше |a|, тем уже парабола.',
        },
      },
    ],
  },
  {
    id: 'linear',
    title: 'Линейная функция',
    topicTitle: 'Функции и графики',
    intro: 'Как коэффициенты k и b меняют прямую y = kx + b.',
    setup: {
      expressions: ['k*x + b'],
      sliders: [
        { name: 'k', min: -5, max: 5, step: 0.5, value: 1 },
        { name: 'b', min: -5, max: 5, step: 1, value: 0 },
      ],
      viewport: { xMin: -10, xMax: 10, yMin: -6.5, yMax: 6.5 },
    },
    steps: [
      {
        id: 'plot',
        text: 'На поле построен график y = kx + b. Внизу два ползунка: k и b.',
      },
      {
        id: 'change-k',
        text: 'Меняйте k. Следите за наклоном прямой.',
      },
      {
        id: 'change-b',
        text: 'Меняйте b. Следите, где прямая пересекает ось y.',
      },
      {
        id: 'question',
        text: 'Проверьте себя.',
        question: {
          prompt: 'Как меняется прямая y = kx + b, когда k растёт?',
          options: [
            { id: 'steeper', text: 'Прямая становится круче' },
            { id: 'up', text: 'Прямая сдвигается вверх' },
            { id: 'flat', text: 'Прямая становится горизонтальной' },
          ],
          correct: 'steeper',
          explain: 'k отвечает за наклон: чем больше |k|, тем круче прямая. b сдвигает прямую по вертикали.',
        },
      },
    ],
  },
]

export function findScenario(id: string | null): GuidedScenario | null {
  if (!id) return null
  return GUIDED_SCENARIOS.find((scenario) => scenario.id === id) ?? null
}
