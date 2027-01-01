import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import api from '../api/client'

const AuthContext = createContext()

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  const fetchUser = useCallback(async () => {
    try {
      const { data } = await api.get('/user/me')
      setUser(data)
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchUser()
    const handler = () => { setUser(null); setLoading(false) }
    window.addEventListener('auth:logout', handler)
    return () => window.removeEventListener('auth:logout', handler)
  }, [fetchUser])

  // Returns { twofa_required: true } when an emailed code is still needed (no session yet)
  const login = async (username, password, otp_code) => {
    const { data } = otp_code
      ? await api.post('/login/2fa', { username, password, otp_code })
      : await api.post('/login', { username, password })
    if (data?.twofa_required) return data
    await fetchUser()
    return data
  }

  const logout = async () => {
    try { await api.post('/logout') } catch {}
    setUser(null)
  }

  const refreshUser = fetchUser

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser, setUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
