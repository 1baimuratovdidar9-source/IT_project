import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { I18nProvider } from '../../i18n'
import { ToastProvider } from '../../ui'
import { api } from '../../api'

vi.mock('../../api', () => ({
  api: vi.fn(),
  apiDownload: vi.fn(),
}))

const state = {
  skill_id: 7,
  mastery: 0.5,
  evidence_mass: 1.2,
  sufficiency: 'partial',
  uncertainty: 0.4,
  status: 'DEVELOPING',
  attempts_count: 4,
  correct_count: 2,
  independent_attempts: 2,
  last_attempt_at: null,
  last_independent_at: null,
  model_version: '1',
}

const tree = {
  subjects: [
    {
      id: 1,
      title: 'Математика',
      description: 'Базовый курс',
      language: 'ru',
      is_builtin: true,
      editable: false,
      topics: [
        {
          id: 2,
          title: 'Обыкновенные дроби',
          description: 'Дроби',
          grade: 5,
          concepts: [
            {
              id: 3,
              title: 'Сложение дробей',
              description: '',
              skill_groups: [
                { id: 4, title: 'Основы', skills: [{ id: 7, title: 'Сложение дробей', description: '', parent_skill_id: null, verified_questions: 1, own_questions: 0, state }] },
              ],
            },
          ],
        },
      ],
    },
  ],
  model_version: '1',
  generated_at: '2027-01-02T00:00:00Z',
}

const detail = {
  skill: { id: 7, title: 'Сложение дробей', description: 'Описание навыка', parent_skill_id: null },
  path: {
    subject: { id: 1, title: 'Математика', is_builtin: true },
    topic: { id: 2, title: 'Обыкновенные дроби' },
    concept: { id: 3, title: 'Сложение дробей' },
    skill_group: { id: 4, title: 'Основы' },
  },
  state,
  review: null,
  prerequisites: [],
  unlocks: [],
  verified_questions: 1,
  own_questions: 0,
  questions: [],
  model_version: '1',
}

function stubMatchMedia() {
  if (typeof window.matchMedia === 'function') return
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

function renderPage() {
  return render(
    <MemoryRouter>
      <I18nProvider>
        <ToastProvider>
          <KnowledgePageLazy />
        </ToastProvider>
      </I18nProvider>
    </MemoryRouter>,
  )
}

let KnowledgePageLazy: React.ComponentType
async function loadPage() {
  const mod = await import('../KnowledgePage')
  KnowledgePageLazy = mod.default
  return mod.default
}

function mockApi(overrides?: (path: string) => unknown) {
  vi.mocked(api).mockImplementation(async (path: string) => {
    if (overrides) {
      const custom = overrides(path)
      if (custom !== undefined) return custom
    }
    if (path === '/knowledge/tree') return tree
    if (path === '/knowledge/relations') return { relations: [] }
    if (path === '/knowledge/skills/7') return detail
    if (path.startsWith('/library/files')) return { files: [] }
    return {}
  })
}

describe('KnowledgePage', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    stubMatchMedia()
    await loadPage()
  })

  it('shows the tree tab with subject, topic and skill', async () => {
    mockApi()
    renderPage()
    const treeTab = await screen.findByRole('tab', { name: /Дерево/ })
    fireEvent.click(treeTab)
    expect((await screen.findAllByText('Математика')).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /Обыкновенные дроби/ }))
    expect((await screen.findAllByText('Сложение дробей')).length).toBeGreaterThan(0)
  })

  it('opens skill details from the map list', async () => {
    mockApi()
    renderPage()
    const skillButtons = await screen.findAllByRole('button', { name: /Сложение дробей/ })
    fireEvent.click(skillButtons[skillButtons.length - 1])
    expect(await screen.findByText('Описание навыка')).toBeInTheDocument()
  })

  it('shows an error and retries on reload', async () => {
    let failed = false
    mockApi((path) => {
      if (path === '/knowledge/tree' && !failed) {
        failed = true
        throw new Error('boom')
      }
      return undefined
    })
    renderPage()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Повторить/ }))
    expect(await screen.findAllByText('Математика')).not.toHaveLength(0)
  })
})
