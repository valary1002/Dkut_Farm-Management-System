import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { Button, Input, Label } from '@windmill/react-ui'
import { useAuth } from '../context/AuthContext'
import { apiRequest } from '../utils/api'

function initials(user) {
  return String(user?.name || user?.email || 'DK').split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

export default function Profile() {
  const { user, updateUser, uploadAvatar, removeAvatar } = useAuth()
  const isCustomer = user?.role === 'Customer'
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ fullName: user?.name || '', email: user?.email || '', phone: user?.phone || '', deliveryAddress: user?.deliveryAddress || '' })
  const [counts, setCounts] = useState({ orders: 0, favorites: 0 })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    let active = true
    Promise.all([
      isCustomer ? apiRequest('/orders/my?limit=1&page=1') : Promise.resolve([]),
      isCustomer ? apiRequest('/users/favorites') : Promise.resolve([]),
    ]).then(([orders, favorites]) => {
      if (active) setCounts({ orders: Array.isArray(orders) ? orders.length : Number(orders?.total || orders?.items?.length || 0), favorites: favorites.length })
    }).catch((requestError) => {
      if (active) console.error('Unable to load profile summary:', requestError)
    })
    return () => { active = false }
  }, [isCustomer])

  const saveProfile = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')
    setBusy(true)
    try {
      await updateUser(form)
      setEditing(false)
      setMessage('Your profile has been updated.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  const onPhoto = async (event) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    setError('')
    setMessage('')
    setBusy(true)
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
        throw new Error('Choose a JPEG, PNG or WebP image smaller than 5 MB.')
      }
      await uploadAvatar(file)
      setMessage('Profile photo updated.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
      input.value = ''
    }
  }

  const onRemovePhoto = async () => {
    setBusy(true)
    setError('')
    try {
      await removeAvatar()
      setMessage('Profile photo removed.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageTitle>My Profile</PageTitle>
      <section className="farm-profile-card">
        <div className="farm-profile-avatar">
          {user?.avatarUrl ? <img src={user.avatarUrl} alt={`${user.name}'s profile`} /> : <span>{initials(user)}</span>}
          <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} aria-label="Change profile photo">＋</button>
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onPhoto} />
        </div>
        <div className="farm-profile-heading">
          <span className="farm-eyebrow">{user?.role || 'Customer account'}</span>
          <h2>{user?.name || 'Farm customer'}</h2>
          <p>{user?.email}</p>
        </div>
        <div className="farm-profile-counts">
          <Link to="/app/orders"><strong>{counts.orders}</strong><span>Orders</span></Link>
          {isCustomer && <Link to="/app/favorites"><strong>{counts.favorites}</strong><span>Saved</span></Link>}
        </div>
      </section>

      {message && <p className="farm-form-success" role="status">{message}</p>}
      {error && <p className="farm-form-error" role="alert">{error}</p>}
      <section className="farm-profile-section">
        <div className="farm-section-heading">
          <div><span className="farm-eyebrow">Account details</span><h2>Personal information</h2></div>
          {!editing && <Button onClick={() => setEditing(true)}>Edit profile</Button>}
        </div>
        {editing ? (
          <form className="farm-profile-form" onSubmit={saveProfile}>
            <Label><span>Full name</span><Input value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} required /></Label>
            <Label><span>Email address</span><Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /></Label>
            <Label><span>Phone number</span><Input type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} required /></Label>
            <Label className="farm-profile-form__wide"><span>Delivery address</span><textarea className="dkut-field mt-1 w-full p-3" rows="3" value={form.deliveryAddress} onChange={(event) => setForm({ ...form, deliveryAddress: event.target.value })} placeholder="Add a convenient delivery address" /></Label>
            <div className="farm-profile-form__wide farm-profile-actions">
              <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button>
              <Button type="button" layout="outline" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </form>
        ) : (
          <dl className="farm-profile-details">
            <div><dt>Phone</dt><dd>{user?.phone || 'Add a phone number'}</dd></div>
            <div><dt>Delivery address</dt><dd>{user?.deliveryAddress || 'Not added yet'}</dd></div>
            {user?.avatarUrl && <div><dt>Profile photo</dt><dd><button type="button" className="farm-text-button" disabled={busy} onClick={onRemovePhoto}>Remove photo</button></dd></div>}
          </dl>
        )}
      </section>
      <section className="farm-quick-links" aria-label="Account shortcuts">
        <Link to="/app/orders"><span role="img" aria-label="Basket">🧺</span><strong>My orders</strong><small>Track your purchases</small></Link>
        {isCustomer && <Link to="/app/favorites"><span role="img" aria-label="Saved favorite">♡</span><strong>Saved produce</strong><small>Your favorite farm goods</small></Link>}
        <Link to="/app/settings"><span role="img" aria-label="Settings">⚙</span><strong>Preferences</strong><small>Theme and notifications</small></Link>
      </section>
    </>
  )
}
