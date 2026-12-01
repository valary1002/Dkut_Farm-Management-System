import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { apiRequest } from '../utils/api'
import { useAuth } from './AuthContext'

export const CartContext = createContext()

export function CartProvider({ children }) {
  const { user, isAuthenticated } = useAuth()
  const [items, setItems] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const mutationVersionRef = useRef(0)
  const userId = user?.id
  const userRole = user?.role

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      setItems([])
      return
    }
    let active = true
    const requestVersion = mutationVersionRef.current
    setIsLoading(true)
    apiRequest('/cart')
      .then((cart) => {
        if (active && mutationVersionRef.current === requestVersion) setItems(cart.items || [])
      })
      .catch((error) => {
        if (active) console.error('Unable to load cart:', error)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => { active = false }
  }, [isAuthenticated, userId, userRole])

  const addItem = async (produce, quantity = 1) => {
    setIsLoading(true)
    try {
      const cart = await apiRequest('/cart/items', {
        method: 'POST',
        body: JSON.stringify({ produceId: produce.id, quantity }),
      })
      mutationVersionRef.current += 1
      setItems(cart.items || [])
      return { success: true }
    } catch (error) {
      console.error('Unable to add item to cart:', error)
      return { success: false, error: error.message }
    } finally {
      setIsLoading(false)
    }
  }

  const updateQuantity = async (produceId, quantity) => {
    try {
      const cart = await apiRequest(`/cart/items/${produceId}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity }),
      })
      mutationVersionRef.current += 1
      setItems(cart.items || [])
      return { success: true }
    } catch (error) {
      console.error('Unable to update cart quantity:', error)
      return { success: false, error: error.message }
    }
  }

  const removeItem = async (produceId) => {
    const cart = await apiRequest(`/cart/items/${produceId}`, { method: 'DELETE' })
    mutationVersionRef.current += 1
    setItems(cart.items || [])
  }

  const clearCart = useCallback(async () => {
    const cart = await apiRequest('/cart', { method: 'DELETE' })
    mutationVersionRef.current += 1
    setItems(cart.items || [])
  }, [])

  const itemCount = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0)

  return (
    <CartContext.Provider value={{ items, itemCount, isLoading, addItem, updateQuantity, removeItem, clearCart }}>
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  return useContext(CartContext)
}
