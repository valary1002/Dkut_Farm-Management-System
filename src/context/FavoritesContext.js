import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useHistory } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { apiRequest } from '../utils/api'

const FavoritesContext = createContext(null)

export function FavoritesProvider({ children }) {
  const { isAuthenticated, user } = useAuth()
  const userId = user?.id
  const userRole = user?.role
  const [favoriteIds, setFavoriteIds] = useState([])
  const history = useHistory()

  useEffect(() => {
    if (!isAuthenticated || userRole !== 'Customer') {
      setFavoriteIds([])
      return
    }
    let active = true
    apiRequest('/users/favorites')
      .then((items) => { if (active) setFavoriteIds(items.map((item) => item.id)) })
      .catch((error) => console.error('Unable to load saved produce:', error))
    return () => { active = false }
  }, [isAuthenticated, userId, userRole])

  const toggleFavorite = useCallback(async (produceId) => {
    if (!isAuthenticated) {
      history.push('/login', { from: { pathname: '/app/favorites' } })
      return { success: false }
    }
    const isSaved = favoriteIds.includes(produceId)
    try {
      if (isSaved) {
        await apiRequest(`/users/favorites/${produceId}`, { method: 'DELETE' })
        setFavoriteIds((current) => current.filter((id) => id !== produceId))
      } else {
        await apiRequest(`/users/favorites/${produceId}`, { method: 'POST' })
        setFavoriteIds((current) => current.includes(produceId) ? current : [...current, produceId])
      }
      return { success: true, isSaved: !isSaved }
    } catch (error) {
      console.error('Unable to update saved produce:', error)
      return { success: false, error: error.message }
    }
  }, [favoriteIds, history, isAuthenticated])

  const value = useMemo(() => ({ favoriteIds, toggleFavorite }), [favoriteIds, toggleFavorite])
  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>
}

export function useFavorites() {
  const context = useContext(FavoritesContext)
  if (!context) throw new Error('useFavorites must be used within FavoritesProvider')
  return context
}
