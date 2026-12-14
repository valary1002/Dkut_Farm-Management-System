import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { Button, Input, Label, Select } from '@windmill/react-ui'
import AvatarUploader from '../components/AvatarUploader'
import { useAuth } from '../context/AuthContext'
import { apiRequest } from '../utils/api'
import { DELIVERY_LOCATIONS, UNIVERSITY_BUILDINGS, getDeliveryDestination, getSavedDeliverySelection } from '../constants/deliveryLocations'

export default function Profile() {
  const { user, updateUser, uploadAvatar, removeAvatar } = useAuth()
  const isCustomer = user?.role === 'Customer'
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState(() => ({ fullName: user?.name || '', email: user?.email || '', phone: user?.phone || '', deliveryAddress: user?.deliveryAddress || '', ...getSavedDeliverySelection(user) }))
  const [counts, setCounts] = useState({ orders: 0, favorites: 0, ordersToDeliver: 0, totalSales: 0 })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([
      isCustomer ? apiRequest('/orders/my?limit=1&page=1') : Promise.resolve(null),
      isCustomer ? apiRequest('/users/favorites') : Promise.resolve([]),
      !isCustomer ? apiRequest('/reports/dashboard') : Promise.resolve(null),
    ]).then(([orders, favorites, report]) => {
      if (active) setCounts({
        orders: Number(orders?.total || 0),
        favorites: favorites.length,
        ordersToDeliver: Number((report?.ordersToDeliver || 0) + (report?.outForDelivery || 0)),
        totalSales: Number(report?.totalSales || 0),
      })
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

  return (
    <>
      <PageTitle>{isCustomer ? 'My Profile' : 'Team Profile'}</PageTitle>
      <section className="farm-profile-card">
        <AvatarUploader compact avatarUrl={user?.avatarUrl} name={user?.name} onUpload={uploadAvatar} onRemove={removeAvatar} disabled={busy} />
        <div className="farm-profile-heading">
          <span className="farm-eyebrow">{user?.role || 'Customer account'}</span>
          <h2>{user?.name || 'Farm customer'}</h2>
          <p>{user?.email}</p>
        </div>
        <div className="farm-profile-counts">
          {isCustomer ? (
            <>
              <Link to="/app/orders"><strong>{counts.orders}</strong><span>Orders</span></Link>
              <Link to="/app/favorites"><strong>{counts.favorites}</strong><span>Saved</span></Link>
            </>
          ) : (
            <>
              <Link to="/app/orders?status=CONFIRMED"><strong>{counts.ordersToDeliver}</strong><span>Orders to deliver</span></Link>
              {user?.role === 'Administrator' && <Link to="/app/sales"><strong>KES {counts.totalSales.toLocaleString('en-KE')}</strong><span>Total sales</span></Link>}
            </>
          )}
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
            <Label className="farm-profile-form__wide"><span>Select Delivery Location</span><Select className="dkut-field mt-1 w-full p-3" value={form.deliveryLocation} onChange={(event) => setForm({ ...form, deliveryLocation: event.target.value, deliveryBuilding: '' })}><option value="">Select a location</option>{DELIVERY_LOCATIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></Label>
            {form.deliveryLocation === 'INSIDE_UNIVERSITY' && <Label className="farm-profile-form__wide"><span>Select Building / Delivery Point</span><Select className="dkut-field mt-1 w-full p-3" value={form.deliveryBuilding} onChange={(event) => setForm({ ...form, deliveryBuilding: event.target.value })} required><option value="">Select a building / delivery point</option>{UNIVERSITY_BUILDINGS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></Label>}
            <div className="farm-profile-form__wide farm-profile-actions">
              <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button>
              <Button type="button" layout="outline" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </form>
        ) : (
          <dl className="farm-profile-details">
            <div><dt>Phone</dt><dd>{user?.phone || 'Add a phone number'}</dd></div>
            <div><dt>Delivery address</dt><dd>{getDeliveryDestination(user) || 'Not added yet'}</dd></div>
          </dl>
        )}
      </section>
      <section className="farm-profile-section">
        <div className="farm-section-heading"><div><span className="farm-eyebrow">Read only</span><h2>University affiliation</h2></div></div>
        <dl className="farm-profile-details">
          <div><dt>Affiliation</dt><dd>{user?.universityAffiliation === 'MEMBER' ? 'Yes – University Member' : user?.universityAffiliation === 'EXTERNAL' ? 'No – External User' : 'Not provided'}</dd></div>
          {user?.universityAffiliation === 'MEMBER' && <div><dt>Category</dt><dd>{user?.userCategory === 'STAFF' ? `Staff${user.staffCategory ? ` · ${user.staffCategory === 'ACADEMIC' ? 'Academic Staff' : 'Non-Academic Staff'}` : ''}` : user?.userCategory === 'STUDENT' ? 'Student' : 'Not provided'}</dd></div>}
          {user?.universityAffiliation === 'MEMBER' && user?.universityIdNumber && <div><dt>University ID</dt><dd>{user.universityIdNumber}</dd></div>}
        </dl>
      </section>
      <section className="farm-quick-links" aria-label="Account shortcuts">
        <Link to="/app/orders"><span role="img" aria-label="Basket">🧺</span><strong>{isCustomer ? 'My orders' : 'Order management'}</strong><small>{isCustomer ? 'Track your purchases' : 'Review and deliver customer orders'}</small></Link>
        {!isCustomer && <Link to="/app/dashboard"><span role="img" aria-label="Dashboard">⌂</span><strong>Dashboard</strong><small>Delivery activity and farm overview</small></Link>}
        {isCustomer && <Link to="/app/favorites"><span role="img" aria-label="Saved favorite">♡</span><strong>Saved produce</strong><small>Your favorite farm goods</small></Link>}
        <Link to="/app/settings"><span role="img" aria-label="Settings">⚙</span><strong>Preferences</strong><small>Theme and notifications</small></Link>
      </section>
    </>
  )
}
