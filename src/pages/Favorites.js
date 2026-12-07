import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { apiRequest } from '../utils/api'
import { useCart } from '../context/CartContext'

function money(value) {
  return `KES ${Number(value || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export default function Favorites() {
  const [items, setItems] = useState([])
  const [error, setError] = useState('')
  const { addItem } = useCart()

  useEffect(() => {
    apiRequest('/users/favorites')
      .then(setItems)
      .catch((requestError) => setError(requestError.message))
  }, [])

  const remove = async (id) => {
    try {
      await apiRequest(`/users/favorites/${id}`, { method: 'DELETE' })
      setItems((current) => current.filter((item) => item.id !== id))
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  return (
    <>
      <PageTitle>My Favorites</PageTitle>
      {error && <p className="mb-4 text-sm text-red-600" role="alert">{error}</p>}
      {!items.length ? (
        <section className="farm-panel text-center">
          <h2 className="font-semibold">Your saved produce will appear here</h2>
          <Link className="mt-4 inline-block text-primary-700 hover:underline" to="/app/produce">Explore the shop</Link>
        </section>
      ) : (
        <div className="farm-favorites-grid">
          {items.map((item) => (
            <article key={item.id} className="farm-favorite-card">
              {item.imageUrl ? <img src={item.imageUrl} alt={item.name} width="480" height="320" loading="lazy" decoding="async" /> : <div className="farm-favorite-image-placeholder" role="img" aria-label={`${item.name}: image unavailable`}>Image unavailable</div>}
              <div>
                <h2>{item.name}</h2>
                <p>{money(item.sellingPrice)} / {item.unit}</p>
                <div className="farm-favorite-actions">
                  <button type="button" onClick={async () => { const result = await addItem(item, 1); if (!result.success) setError(result.error) }}>Add to cart</button>
                  <button type="button" className="farm-text-button" onClick={() => remove(item.id)}>Remove</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  )
}
