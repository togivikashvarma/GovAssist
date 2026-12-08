import { createContext, useContext, useEffect, useState } from 'react'
import { api, getAuth, setAuth } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [auth, setAuthState] = useState(getAuth())

  useEffect(() => {
    const onLogout = () => setAuthState(null)
    window.addEventListener('govassist-logout', onLogout)
    return () => window.removeEventListener('govassist-logout', onLogout)
  }, [])

  const login = (data) => {
    setAuth(data)
    setAuthState(data)
  }

  const updateUser = (user) => {
    const next = { ...auth, user }
    setAuth(next)
    setAuthState(next)
  }

  const logout = async () => {
    try {
      await api('/auth/logout', { method: 'POST' })
    } catch {
      /* ignore */
    }
    setAuth(null)
    setAuthState(null)
  }

  return (
    <AuthContext.Provider value={{ auth, login, logout, updateUser }}>{children}</AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
