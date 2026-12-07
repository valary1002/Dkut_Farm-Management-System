import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useAuth } from './AuthContext'
import { apiRequest } from '../utils/api'

const NotificationContext = createContext({ unreadCount: 0, refreshUnreadCount: () => Promise.resolve() })

export function NotificationProvider({ children }) {
  const { user } = useAuth()
  const isCustomer = user?.role === 'Customer'
  const [unreadCount, setUnreadCount] = useState(0)

  const refreshUnreadCount = useCallback(async () => {
    if (!isCustomer || document.visibilityState === 'hidden') return
    try {
      const result = await apiRequest('/notifications/unread-count')
      setUnreadCount(Number(result.count || 0))
    } catch (error) {
      if (!error.isAborted) setUnreadCount(0)
    }
  }, [isCustomer])

  useEffect(() => {
    if (!isCustomer) {
      setUnreadCount(0)
      return undefined
    }
    refreshUnreadCount()
    const interval = window.setInterval(refreshUnreadCount, 45000)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshUnreadCount()
    }
    window.addEventListener('focus', refreshUnreadCount)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshUnreadCount)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [isCustomer, refreshUnreadCount])

  return <NotificationContext.Provider value={{ unreadCount, refreshUnreadCount }}>{children}</NotificationContext.Provider>
}

export function useNotifications() {
  return useContext(NotificationContext)
}
