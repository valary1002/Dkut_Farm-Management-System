import React, { useState } from 'react'
import { useFavorites } from '../context/FavoritesContext'

export default function FavoriteButton({ produceId, name }) {
  const { favoriteIds, toggleFavorite } = useFavorites()
  const [error, setError] = useState('')
  const isSaved = favoriteIds.includes(produceId)
  const toggle = async (event) => {
    event.stopPropagation()
    const result = await toggleFavorite(produceId)
    setError(result.success ? '' : result.error || '')
  }
  return (
    <>
      <button
        type="button"
        className={`farm-favorite-toggle${isSaved ? ' is-saved' : ''}`}
        onClick={toggle}
        aria-pressed={isSaved}
        aria-label={`${isSaved ? 'Remove' : 'Save'} ${name} ${isSaved ? 'from' : 'to'} favorites`}
        title={isSaved ? 'Remove from favorites' : 'Save to favorites'}
      >
        {isSaved ? '♥' : '♡'}
      </button>
      {error && <span className="farm-favorite-error" role="alert">{error}</span>}
    </>
  )
}
