// The one place that knows where the Kipenga API lives
const configuredApiUrl = import.meta.env.VITE_API_URL?.trim()
export const API_URL: string =
  configuredApiUrl?.replace(/\/+$/, '') ?? (import.meta.env.DEV ? 'http://localhost:4000' : '')

function apiUrl(path: string) {
  if (!API_URL) {
    throw new Error('VITE_API_URL is not configured. Set it to the deployed Kipenga API URL.')
  }
  return `${API_URL}${path}`
}

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(apiUrl(path))
  if (!res.ok) {
    const payload = await res.json().catch(() => null)
    throw new Error(payload?.error ?? `Request failed: ${res.status}`)
  }
  return res.json()
}

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(apiUrl(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const payload = await res.json().catch(() => null)
    throw new Error(payload?.error ?? `Request failed: ${res.status}`)
  }
  return res.json()
}