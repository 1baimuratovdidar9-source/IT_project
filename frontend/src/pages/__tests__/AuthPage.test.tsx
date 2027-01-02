import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { I18nProvider } from '../../i18n'
import { AuthProvider } from '../../auth'
import { api } from '../../api'

vi.mock('../../api', () => ({
  api: vi.fn(),
  apiDownload: vi.fn(),
}))

const user = {
  id: 1,
  name: 'Тест',
  email: 'test@example.com',
  ui_language: 'ru',
  theme: 'light',
}

function mockApi(handlers: Record<string, unknown | ((path: string) => unknown)> = {}) {
  vi.mocked(api).mockImplementation(async (...args: [string]) => {
    const path = args[0]
    const handler = handlers[path]
    if (typeof handler === 'function') return (handler as (p: string) => unknown)(path)
    if (handler !== undefined) return handler
    if (path === '/auth/me') throw new Error('unauth')
    if (path === '/auth/login') return { user }
    if (path === '/auth/register') return { user }
    if (path === '/graphs') return []
    return {}
  })
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/auth']}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/" element={<div>Главная</div>} />
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>,
  )
}

let AuthPage: React.ComponentType
beforeEach(async () => {
  vi.clearAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  AuthPage = (await import('../AuthPage')).default
})

describe('AuthPage', () => {
  it('shows validation when email or password is empty', async () => {
    mockApi()
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /Войти/ }))
    expect(await screen.findByText('Заполни email и пароль.')).toBeInTheDocument()
    expect(api).not.toHaveBeenCalledWith('/auth/login', expect.anything())
  })

  it('logs in and goes to the home page', async () => {
    mockApi()
    renderPage()
    fireEvent.change(screen.getByPlaceholderText(/example|@|почт/i), { target: { value: 'test@example.com' } })
    fireEvent.change(screen.getByPlaceholderText(/пароль/i), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: /Войти/ }))
    expect(await screen.findByText('Главная')).toBeInTheDocument()
    expect(api).toHaveBeenCalledWith('/auth/login', expect.objectContaining({ method: 'POST' }))
  })

  it('validates the register form before sending', async () => {
    mockApi()
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'Регистрация' }))
    fireEvent.click(screen.getByRole('button', { name: /Создать профиль/ }))
    expect(await screen.findByText('Заполни email и пароль.')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/имя|как/i), { target: { value: 'Аня' } })
    fireEvent.change(screen.getByPlaceholderText(/@/), { target: { value: 'anya@example.com' } })
    fireEvent.change(screen.getByPlaceholderText(/8 символов/i), { target: { value: 'short' } })
    fireEvent.click(screen.getByRole('button', { name: /Создать профиль/ }))
    expect(await screen.findByText('Пароль должен быть не короче 8 символов.')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText(/8 символов/i), { target: { value: 'longpassword' } })
    fireEvent.click(screen.getByRole('button', { name: /Создать профиль/ }))
    expect(await screen.findByText('Нужно согласие на обработку данных.')).toBeInTheDocument()
    expect(api).not.toHaveBeenCalledWith('/auth/register', expect.anything())
  })

  it('registers and calls the register endpoint', async () => {
    mockApi()
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'Регистрация' }))
    fireEvent.change(screen.getByPlaceholderText(/имя|как/i), { target: { value: 'Аня' } })
    fireEvent.change(screen.getByPlaceholderText(/@/), { target: { value: 'anya@example.com' } })
    fireEvent.change(screen.getByPlaceholderText(/8 символов/i), { target: { value: 'longpassword' } })
    const agree = document.querySelector('input[type="checkbox"]') as HTMLInputElement
    fireEvent.click(agree)
    fireEvent.click(screen.getByRole('button', { name: /Создать профиль/ }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/auth/register',
        expect.objectContaining({ method: 'POST', body: expect.objectContaining({ email: 'anya@example.com' }) }),
      )
    })
  })

  it('shows the server error text on failed login', async () => {
    mockApi({
      '/auth/login': () => {
        throw Object.assign(new Error('wrong'), { status: 401, code: 'wrong_password' })
      },
    })
    renderPage()
    fireEvent.change(screen.getByPlaceholderText(/@/), { target: { value: 'test@example.com' } })
    fireEvent.change(screen.getByPlaceholderText(/пароль/i), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: /Войти/ }))
    expect(await screen.findByText(/Неверный пароль/)).toBeInTheDocument()
  })

  it('logs in with the demo account', async () => {
    mockApi()
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /Открыть демо-профиль/ }))
    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        '/auth/login',
        expect.objectContaining({ body: { email: 'demo@astra.app', password: 'astra123' } }),
      )
    })
  })
})
