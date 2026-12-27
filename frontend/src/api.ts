const TOKEN_KEY = 'astra_mvp_token'

export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY)
export const setToken = (token: string | null): void => {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

export interface ApiFieldError {
  index: number
  message: string
}

export class ApiError extends Error {
  status: number
  code: string
  errors: ApiFieldError[]
  constructor(message: string, status = 0, code = '', errors: ApiFieldError[] = []) {
    super(message)
    this.status = status
    this.code = code
    this.errors = errors
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  auth?: boolean
}

export async function api<T>(path: string, { method = 'GET', body, auth = true }: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const token = getToken()
  if (auth && token) headers.Authorization = `Bearer ${token}`
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('network', 0, 'network')
  }
  let data: unknown = null
  const text = await res.text()
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
  }
  if (!res.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail
    const errors = (data as { errors?: ApiFieldError[] } | null)?.errors
    let code = 'generic'
    if (typeof detail === 'string') code = detail
    else if (Array.isArray(detail) && detail.length > 0) code = 'validation'
    throw new ApiError(code, res.status, code, Array.isArray(errors) ? errors : [])
  }
  return data as T
}

interface StreamOptions {
  body?: unknown
  signal?: AbortSignal
  onText: (piece: string) => void
}

/** POST a JSON body and pass answer pieces to onText as they arrive. */
export async function apiStream(path: string, { body, signal, onText }: StreamOptions): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method: 'POST',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError('network', 0, 'network')
  }
  if (!res.ok) {
    const detail = (await res.json().catch(() => null)) as { detail?: unknown } | null
    const code = typeof detail?.detail === 'string' ? detail.detail : 'generic'
    throw new ApiError(code, res.status, code)
  }
  const reader = res.body?.getReader()
  if (!reader) {
    onText(await res.text())
    return
  }
  const decoder = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) onText(decoder.decode(value, { stream: true }))
  }
  const tail = decoder.decode()
  if (tail) onText(tail)
}

/** Download a private file with the auth header and save it under the given name. */
export async function apiDownload(path: string, filename: string): Promise<void> {
  const headers: Record<string, string> = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  let res: Response
  try {
    res = await fetch(`/api${path}`, { headers })
  } catch {
    throw new ApiError('network', 0, 'network')
  }
  if (!res.ok) {
    let code = 'generic'
    try {
      const detail = ((await res.json()) as { detail?: unknown } | null)?.detail
      if (typeof detail === 'string') code = detail
    } catch {
      // keep the generic code
    }
    throw new ApiError(code, res.status, code)
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
