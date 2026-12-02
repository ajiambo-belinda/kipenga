// The one place that knows where the Kipenga API lives
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:4000'

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`)
  if (!res.ok) throw new Error(`Request failed: ${res.status}`)
  return res.json()
}