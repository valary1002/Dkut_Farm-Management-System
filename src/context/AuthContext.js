import React, { createContext, useEffect, useRef, useState } from 'react'
import { useHistory } from 'react-router-dom'
import { apiRequest, clearApiCache, getAuthToken, setStoredAuthToken } from '../utils/api'

// Create Auth Context
export const AuthContext = createContext()

function normalizeUser(user) {
  if (!user) return null
  return {
    ...user,
    name: user.name || user.fullName,
    avatarUrl: user.avatarUrl || '',
    role: user.role === 'ADMIN' ? 'Administrator' : user.role === 'STAFF' ? 'Staff' : 'Customer',
  }
}

function getTokenExpiry(token) {
  try {
    const payload = JSON.parse(window.atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return Number(payload.exp) * 1000
  } catch (error) {
    return 0
  }
}

// Auth Provider Component
export function AuthProvider({ children }) {
  const history = useHistory()
  const [user, setUser] = useState(null)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState(null)
  const [idleWarning, setIdleWarning] = useState(false)
  const [idleSecondsRemaining, setIdleSecondsRemaining] = useState(60)
  const lastActivityRef = useRef(Number(localStorage.getItem('dkut_last_activity')) || Date.now())
  const lastActivityWriteRef = useRef(0)

  useEffect(() => {
    const handleAuthExpired = () => {
      setStoredAuthToken(null)
      clearApiCache()
      localStorage.setItem('dkut_farm_logout', String(Date.now()))
      localStorage.removeItem('dkut_last_activity')
      setUser(null)
      setIsAuthenticated(false)
      setIdleWarning(false)
      history.replace('/login', { sessionMessage: 'Your session expired. Please sign in again.' })
    }
    const handleStorage = (event) => {
      if (event.key === 'dkut_farm_logout' && event.newValue) {
        setStoredAuthToken(null)
        clearApiCache()
        localStorage.removeItem('dkut_last_activity')
        setUser(null)
        setIsAuthenticated(false)
        setIdleWarning(false)
        history.replace('/login', { sessionMessage: 'You were signed out in another browser tab.' })
      }
      if (event.key === 'dkut_last_activity' && event.newValue) {
        lastActivityRef.current = Number(event.newValue) || Date.now()
        window.dispatchEvent(new Event('dkut:activity-sync'))
      }
    }
    window.addEventListener('dkut:auth-expired', handleAuthExpired)
    window.addEventListener('storage', handleStorage)

    const token = getAuthToken()
    if (!token) {
      setIsLoading(false)
      return () => {
        window.removeEventListener('dkut:auth-expired', handleAuthExpired)
        window.removeEventListener('storage', handleStorage)
      }
    }

    apiRequest('/auth/me')
      .then((currentUser) => {
        setUser(normalizeUser(currentUser))
        setIsAuthenticated(true)
      })
      .catch((requestError) => {
        if (requestError.status === 401) {
          setStoredAuthToken(null)
          setUser(null)
          setIsAuthenticated(false)
        } else {
          console.error('Unable to verify the existing session:', requestError)
        }
      })
      .finally(() => setIsLoading(false))

    return () => {
      window.removeEventListener('dkut:auth-expired', handleAuthExpired)
      window.removeEventListener('storage', handleStorage)
    }
  }, [history])

  useEffect(() => {
    if (!isAuthenticated) return undefined

    const configuredMinutes = Number(process.env.REACT_APP_IDLE_TIMEOUT_MINUTES || 15)
    const idleTimeout = Math.max(2, configuredMinutes) * 60 * 1000
    const warningDuration = 60 * 1000
    const token = getAuthToken()
    const tokenExpiry = getTokenExpiry(token)
    let warningTimer
    let logoutTimer
    let countdownTimer
    let expiryTimer

    const endSession = (message) => {
      setStoredAuthToken(null)
      clearApiCache()
      localStorage.setItem('dkut_farm_logout', String(Date.now()))
      localStorage.removeItem('dkut_last_activity')
      setUser(null)
      setIsAuthenticated(false)
      setIdleWarning(false)
      history.replace('/login', { sessionMessage: message })
    }

    const updateTimers = () => {
      window.clearTimeout(warningTimer)
      window.clearTimeout(logoutTimer)
      window.clearInterval(countdownTimer)
      const remaining = idleTimeout - (Date.now() - lastActivityRef.current)
      if (remaining <= 0) {
        endSession('You were logged out due to inactivity.')
        return
      }
      if (remaining <= warningDuration) {
        setIdleWarning(true)
        setIdleSecondsRemaining(Math.max(1, Math.ceil(remaining / 1000)))
        logoutTimer = window.setTimeout(() => endSession('You were logged out due to inactivity.'), remaining)
        countdownTimer = window.setInterval(() => {
          const seconds = Math.ceil((idleTimeout - (Date.now() - lastActivityRef.current)) / 1000)
          setIdleSecondsRemaining(Math.max(0, seconds))
        }, 1000)
      } else {
        setIdleWarning(false)
        warningTimer = window.setTimeout(() => {
          setIdleWarning(true)
          updateTimers()
        }, remaining - warningDuration)
      }
    }

    const recordActivity = () => {
      const now = Date.now()
      if (now - lastActivityRef.current >= idleTimeout) {
        endSession('You were logged out due to inactivity.')
        return
      }
      lastActivityRef.current = now
      setIdleWarning(false)
      if (now - lastActivityWriteRef.current >= 5000) {
        lastActivityWriteRef.current = now
        localStorage.setItem('dkut_last_activity', String(now))
      }
      updateTimers()
    }

    const activityEvents = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart']
    activityEvents.forEach((eventName) => window.addEventListener(eventName, recordActivity, { passive: true }))
    window.addEventListener('dkut:activity-sync', recordActivity)
    updateTimers()

    if (tokenExpiry) {
      const expiryDelay = tokenExpiry - Date.now()
      if (expiryDelay <= 0) {
        endSession('Your session expired. Please sign in again.')
      } else {
        expiryTimer = window.setTimeout(() => endSession('Your session expired. Please sign in again.'), expiryDelay)
      }
    }

    return () => {
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, recordActivity))
      window.removeEventListener('dkut:activity-sync', recordActivity)
      window.clearTimeout(warningTimer)
      window.clearTimeout(logoutTimer)
      window.clearTimeout(expiryTimer)
      window.clearInterval(countdownTimer)
    }
  }, [history, isAuthenticated])

  const login = async (email, password, rememberMe = true) => {
    setIsLoading(true)
    setError(null)

    try {
      const response = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, rememberMe }),
      })
      const currentUser = normalizeUser(response.user)
      setStoredAuthToken(response.token, rememberMe)
      lastActivityRef.current = Date.now()
      localStorage.setItem('dkut_last_activity', String(lastActivityRef.current))
      setUser(currentUser)
      setIsAuthenticated(true)
      return { success: true, user: currentUser }
    } catch (requestError) {
      setError(requestError.message)
      setIsAuthenticated(false)
      return { success: false, error: requestError.message, isNetworkError: requestError.isNetworkError }
    } finally {
      setIsLoading(false)
    }
  }

  const register = async (formData) => {
    setIsLoading(true)
    setError(null)

    try {
      const response = await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: formData.fullName,
          email: formData.email,
          phone: formData.phone,
          password: formData.password,
          universityAffiliation: formData.universityAffiliation,
          userCategory: formData.userCategory,
          staffCategory: formData.staffCategory,
          universityIdNumber: formData.universityIdNumber,
          termsAccepted: formData.agreeToTerms === true,
        }),
      })
      const currentUser = normalizeUser(response.user)
      setStoredAuthToken(response.token, true)
      lastActivityRef.current = Date.now()
      localStorage.setItem('dkut_last_activity', String(lastActivityRef.current))
      setUser(currentUser)
      setIsAuthenticated(true)
      return { success: true, user: currentUser }
    } catch (requestError) {
      setError(requestError.message)
      return { success: false, error: requestError.message, isNetworkError: requestError.isNetworkError }
    } finally {
      setIsLoading(false)
    }
  }

  /**
   * Logout Function
   */
  const logout = () => {
    setStoredAuthToken(null)
    clearApiCache()
    localStorage.setItem('dkut_farm_logout', String(Date.now()))
    localStorage.removeItem('dkut_last_activity')
    setUser(null)
    setIsAuthenticated(false)
    setIdleWarning(false)
    setError(null)
  }

  const staySignedIn = () => {
    const now = Date.now()
    lastActivityRef.current = now
    lastActivityWriteRef.current = now
    localStorage.setItem('dkut_last_activity', String(now))
    setIdleWarning(false)
    window.dispatchEvent(new Event('dkut:activity-sync'))
  }

  const updateUser = async (changes) => {
    const updatedUser = await apiRequest('/users/me', { method: 'PATCH', body: JSON.stringify(changes) })
    setUser((currentUser) => normalizeUser({ ...currentUser, ...(updatedUser || changes) }))
  }

  const uploadAvatar = async (file) => {
    const formData = new FormData()
    formData.append('avatar', file)
    const response = await apiRequest('/users/me/avatar', { method: 'POST', body: formData })
    setUser((currentUser) => normalizeUser({ ...currentUser, ...response }))
    return response.avatarUrl
  }

  const removeAvatar = async () => {
    const response = await apiRequest('/users/me/avatar', { method: 'DELETE' })
    setUser((currentUser) => normalizeUser({ ...currentUser, ...response, avatarUrl: '' }))
  }

  /**
   * Check if user has specific role
   */
  const hasRole = (role) => {
    if (!user) return false
    return user.role === role
  }

  /**
   * Check if user has any of the specified roles
   */
  const hasAnyRole = (roles) => {
    if (!user) return false
    return roles.includes(user.role)
  }

  const value = {
    user,
    isAuthenticated,
    isLoading,
    error,
    login,
    register,
    logout,
    updateUser,
    uploadAvatar,
    removeAvatar,
    hasRole,
    hasAnyRole,
    idleWarning,
    idleSecondsRemaining,
    staySignedIn,
  }

  if (isLoading && getAuthToken()) {
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
      {idleWarning && isAuthenticated && (
        <div className="session-modal-backdrop" role="presentation">
          <section className="session-modal" role="alertdialog" aria-modal="true" aria-labelledby="session-warning-title">
            <h2 id="session-warning-title">Still there?</h2>
            <p>You will be logged out in {idleSecondsRemaining} seconds. Stay signed in?</p>
            <button type="button" className="auth-submit" onClick={staySignedIn}>Stay signed in</button>
          </section>
        </div>
      )}
    </AuthContext.Provider>
  )
}

/**
 * Custom Hook to use Auth Context
 * Usage: const { user, login, logout } = useAuth()
 */
export function useAuth() {
  const context = React.useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}
