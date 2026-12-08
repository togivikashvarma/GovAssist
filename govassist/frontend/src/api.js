const BASE = import.meta.env.VITE_API_URL || '/api'

export function getAuth() {
  try {
    return JSON.parse(localStorage.getItem('govassist_auth')) || null
  } catch {
    return null
  }
}

export function setAuth(auth) {
  if (auth) localStorage.setItem('govassist_auth', JSON.stringify(auth))
  else localStorage.removeItem('govassist_auth')
}

export async function api(path, { method = 'GET', body, params } = {}) {
  const auth = getAuth()
  let url = BASE + path
  if (params) {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ).toString()
    if (qs) url += '?' + qs
  }
  const headers = { 'Content-Type': 'application/json' }
  if (auth?.token) headers.Authorization = `Bearer ${auth.token}`
  let res
  try {
    res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined })
  } catch {
    throw new Error('Cannot reach the server. Is the backend running on port 8000?')
  }
  let data = null
  try {
    data = await res.json()
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    if (res.status === 401 && auth) {
      setAuth(null)
      window.dispatchEvent(new Event('govassist-logout'))
    }
    const detail = data?.detail
    const msg = Array.isArray(detail) ? detail.map((d) => d.msg).join(', ') : detail
    throw new Error(msg || `Request failed (${res.status})`)
  }
  return data
}
