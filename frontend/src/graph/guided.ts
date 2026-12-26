import type { Viewport } from './model'
import type { Lang } from '../types'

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

type L = { ru: string; en: string }

function pick(text: L, lang: Lang): string {
  return lang === 'en' ? text.en : text.ru
}

/**
 * Guided explorations use real Astra topics: "Functions and graphs" and
 * "Quadratic function". Texts are static and do not depend on an AI model.
 */
interface GuidedScenarioSource {
  id: string
  title: L
  topicTitle: L
  intro: L
  setup: GuidedScenario['setup']
  steps: {
    id: string
    text: L
    apply?: { input: string; slider?: GuidedSliderSeed; buttonLabel?: L }
    question?: { prompt: L; options: { id: string; text: L }[]; correct: string; explain: L }
  }[]
}

const SOURCES: GuidedScenarioSource[] = [
  {
    id: 'quadratic',
    title: { ru: 'Квадратичная функция', en: 'Quadratic function' },
    topicTitle: { ru: 'Квадратичная функция', en: 'Quadratic function' },
    intro: {
      ru: 'Как коэффициенты a и c меняют параболу y = ax² + c.',
      en: 'How the coefficients a and c change the parabola y = ax² + c.',
    },
    setup: {
      expressions: ['a*x^2'],
      sliders: [{ name: 'a', min: -3, max: 3, step: 0.1, value: 1 }],
      viewport: { xMin: -6, xMax: 6, yMin: -5, yMax: 7 },
    },
    steps: [
      {
        id: 'plot',
        text: {
          ru: 'На поле построен график y = ax². Ползунок a уже внизу под графиком.',
          en: 'The graph of y = ax² is on the field. The slider a is below the graph.',
        },
      },
      {
        id: 'change',
        text: {
          ru: 'Двигайте ползунок a от −3 до 3. Следите за направлением ветвей и шириной параболы.',
          en: 'Move the slider a from −3 to 3. Watch the direction of the branches and the width of the parabola.',
        },
      },
      {
        id: 'shift',
        text: {
          ru: 'Добавьте свободный член c: y = ax² + c.',
          en: 'Add the constant term c: y = ax² + c.',
        },
        apply: {
          input: 'a*x^2 + c',
          slider: { name: 'c', min: -5, max: 5, step: 0.5, value: 0 },
          buttonLabel: { ru: 'Добавить y = ax² + c', en: 'Add y = ax² + c' },
        },
      },
      {
        id: 'move',
        text: {
          ru: 'Меняйте c и смотрите, как график сдвигается по вертикали.',
          en: 'Change c and watch the graph move vertically.',
        },
      },
      {
        id: 'question',
        text: { ru: 'Проверьте себя.', en: 'Check yourself.' },
        question: {
          prompt: {
            ru: 'Что произойдёт с графиком y = ax², если a < 0?',
            en: 'What happens to the graph of y = ax² if a < 0?',
          },
          options: [
            { id: 'down', text: { ru: 'Ветви параболы направлены вниз', en: 'The branches point down' } },
            { id: 'right', text: { ru: 'График сдвинется вправо', en: 'The graph moves to the right' } },
            { id: 'narrow', text: { ru: 'График станет прямой', en: 'The graph becomes a straight line' } },
          ],
          correct: 'down',
          explain: {
            ru: 'При a < 0 ветви направлены вниз. Чем больше |a|, тем уже парабола.',
            en: 'If a < 0, the branches point down. The larger |a|, the narrower the parabola.',
          },
        },
      },
    ],
  },
  {
    id: 'linear',
    title: { ru: 'Линейная функция', en: 'Linear function' },
    topicTitle: { ru: 'Функции и графики', en: 'Functions and graphs' },
    intro: {
      ru: 'Как коэффициенты k и b меняют прямую y = kx + b.',
      en: 'How the coefficients k and b change the line y = kx + b.',
    },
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
        text: {
          ru: 'На поле построен график y = kx + b. Внизу два ползунка: k и b.',
          en: 'The graph of y = kx + b is on the field. There are two sliders below: k and b.',
        },
      },
      {
        id: 'change-k',
        text: {
          ru: 'Меняйте k. Следите за наклоном прямой.',
          en: 'Change k. Watch the slope of the line.',
        },
      },
      {
        id: 'change-b',
        text: {
          ru: 'Меняйте b. Следите, где прямая пересекает ось y.',
          en: 'Change b. Watch where the line crosses the y-axis.',
        },
      },
      {
        id: 'question',
        text: { ru: 'Проверьте себя.', en: 'Check yourself.' },
        question: {
          prompt: {
            ru: 'Как меняется прямая y = kx + b, когда k растёт?',
            en: 'How does the line y = kx + b change when k grows?',
          },
          options: [
            { id: 'steeper', text: { ru: 'Прямая становится круче', en: 'The line becomes steeper' } },
            { id: 'up', text: { ru: 'Прямая сдвигается вверх', en: 'The line moves up' } },
            { id: 'flat', text: { ru: 'Прямая становится горизонтальной', en: 'The line becomes horizontal' } },
          ],
          correct: 'steeper',
          explain: {
            ru: 'k отвечает за наклон: чем больше |k|, тем круче прямая. b сдвигает прямую по вертикали.',
            en: 'k sets the slope: the larger |k|, the steeper the line. b moves the line vertically.',
          },
        },
      },
    ],
  },
]

function localize(source: GuidedScenarioSource, lang: Lang): GuidedScenario {
  return {
    id: source.id,
    title: pick(source.title, lang),
    topicTitle: pick(source.topicTitle, lang),
    intro: pick(source.intro, lang),
    setup: source.setup,
    steps: source.steps.map((step) => ({
      id: step.id,
      text: pick(step.text, lang),
      apply: step.apply
        ? {
            input: step.apply.input,
            slider: step.apply.slider,
            buttonLabel: step.apply.buttonLabel ? pick(step.apply.buttonLabel, lang) : undefined,
          }
        : undefined,
      question: step.question
        ? {
            prompt: pick(step.question.prompt, lang),
            options: step.question.options.map((option) => ({ id: option.id, text: pick(option.text, lang) })),
            correct: step.question.correct,
            explain: pick(step.question.explain, lang),
          }
        : undefined,
    })),
  }
}

export function guidedScenarios(lang: Lang): GuidedScenario[] {
  return SOURCES.map((source) => localize(source, lang))
}

export function findScenario(id: string | null, lang: Lang = 'ru'): GuidedScenario | null {
  if (!id) return null
  const source = SOURCES.find((scenario) => scenario.id === id)
  return source ? localize(source, lang) : null
}
