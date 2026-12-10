import React, { useEffect, useState } from 'react'
import { Link, useHistory } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { Button } from '@windmill/react-ui'
import AvatarUploader from '../components/AvatarUploader'
import { useAuth } from '../context/AuthContext'
import { apiRequest } from '../utils/api'
import { useTheme } from '../context/ThemeContext'

export default function Settings() {
  const { logout, user, updateUser, uploadAvatar, removeAvatar } = useAuth()
  const { theme, setTheme } = useTheme()
  const history = useHistory()
  const [preferences, setPreferences] = useState({ emailNotifications: user?.preferences?.emailNotifications !== false })
  const [farm, setFarm] = useState({ name: 'DKUT Farm', contactEmail: '', contactPhone: '', deliveryFee: 0 })
  const [feedback, setFeedback] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [password, setPassword] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [busy, setBusy] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const isAdmin = user?.role === 'Administrator'

  useEffect(() => {
    if (!isAdmin) return
    apiRequest('/users/farm-settings')
      .then((result) => setFarm({ name: result.name || 'DKUT Farm', contactEmail: result.contactEmail || '', contactPhone: result.contactPhone || '', deliveryFee: result.deliveryFee || 0 }))
      .catch((requestError) => setError(requestError.message))
  }, [isAdmin])

  const runAction = async (action, successMessage) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      setNotice(successMessage)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  const savePreferences = (event) => {
    event.preventDefault()
    return runAction(() => updateUser({ preferences }), 'Your preferences have been saved.')
  }

  const saveFarm = (event) => {
    event.preventDefault()
    return runAction(async () => {
      const saved = await apiRequest('/users/farm-settings', { method: 'PATCH', body: JSON.stringify(farm) })
      setFarm((current) => ({ ...current, ...saved }))
    }, 'Farm settings updated.')
  }

  const sendPasswordReset = () => runAction(
    () => apiRequest('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: user.email }) }),
    'If this account is active, a password reset email has been sent.'
  )

  const changePassword = async (event) => {
    event.preventDefault()
    if (password.newPassword !== password.confirmPassword) {
      setError('New passwords do not match')
      return
    }
    setBusy(true)
    setError('')
    try {
      await apiRequest('/users/me/password', { method: 'PATCH', body: JSON.stringify(password) })
      setPassword({ currentPassword: '', newPassword: '', confirmPassword: '' })
      logout()
      history.replace('/login', { sessionMessage: 'Password updated. Please sign in with your new password.' })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  const sendFeedback = (event) => {
    event.preventDefault()
    return runAction(async () => {
      const result = await apiRequest('/users/feedback', { method: 'POST', body: JSON.stringify({ category: 'Suggestion', message: feedback }) })
      setFeedback('')
      setNotice(result.message)
    }, 'Thank you for your feedback.')
  }

  const handleLogout = () => {
    logout()
    history.push('/login')
  }

  return (
    <>
      <PageTitle>Settings</PageTitle>
      {notice && <p className="farm-form-success" role="status">{notice}</p>}
      {error && <p className="farm-form-error" role="alert">{error}</p>}
      <section className="farm-settings-hero">
        <div><span className="farm-eyebrow">Your account</span><h2>Make the farm app feel like yours</h2><p>Manage your profile, notifications, security and help preferences.</p></div>
        <Link to="/app/profile">View profile <span aria-hidden="true">→</span></Link>
      </section>

      <div className="farm-settings-layout">
        <section className="farm-settings-panel">
          <div className="farm-section-heading"><div><span className="farm-eyebrow">Your account</span><h2>Profile photo</h2></div><span className="farm-settings-icon" aria-hidden="true">◉</span></div>
          <AvatarUploader avatarUrl={user?.avatarUrl} name={user?.name} onUpload={uploadAvatar} onRemove={removeAvatar} />
        </section>

        <section className="farm-settings-panel">
          <div className="farm-section-heading"><div><span className="farm-eyebrow">Display</span><h2>Appearance</h2></div><span className="farm-settings-icon">◐</span></div>
          <div className="farm-setting-row">
            <div><strong>Color theme</strong><small>Choose the display that feels comfortable.</small></div>
            <select className="dkut-field" value={theme} onChange={(event) => setTheme(event.target.value)} aria-label="Color theme">
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System</option>
            </select>
          </div>
        </section>

        <section className="farm-settings-panel">
          <div className="farm-section-heading"><div><span className="farm-eyebrow">Updates</span><h2>Notifications</h2></div><span className="farm-settings-icon">♧</span></div>
          <form onSubmit={savePreferences}>
            <label className="farm-setting-row"><span><strong>Email updates</strong><small>Order and account updates by email.</small></span><input type="checkbox" checked={preferences.emailNotifications} onChange={(event) => setPreferences({ ...preferences, emailNotifications: event.target.checked })} /></label>
            <Button type="submit" disabled={busy}>Save preferences</Button>
          </form>
        </section>

        <section className="farm-settings-panel">
          <div className="farm-section-heading"><div><span className="farm-eyebrow">Security</span><h2>Password & sign-in</h2></div><span className="farm-settings-icon">⌑</span></div>
          <p className="farm-settings-note">Signed in as <strong>{user?.email}</strong>. Email a secure password reset link, or change your password now.</p>
          <Button layout="outline" onClick={sendPasswordReset} disabled={busy}>Email me a reset link</Button>
          <details className="farm-settings-details">
            <summary>Change password now</summary>
            <form className="farm-settings-form" onSubmit={changePassword}>
              <label>Current password<input type="password" autoComplete="current-password" required value={password.currentPassword} onChange={(event) => setPassword({ ...password, currentPassword: event.target.value })} /></label>
              <label>New password<input type="password" autoComplete="new-password" minLength="8" required value={password.newPassword} onChange={(event) => setPassword({ ...password, newPassword: event.target.value })} /></label>
              <label>Confirm new password<input type="password" autoComplete="new-password" minLength="8" required value={password.confirmPassword} onChange={(event) => setPassword({ ...password, confirmPassword: event.target.value })} /></label>
              <Button type="submit" disabled={busy}>Update password</Button>
            </form>
          </details>
        </section>

        {isAdmin && <section className="farm-settings-panel farm-settings-panel--wide">
          <div className="farm-section-heading"><div><span className="farm-eyebrow">Administrator</span><h2>Farm details</h2></div><span className="farm-settings-icon">⌂</span></div>
          <form className="farm-settings-form farm-settings-form--grid" onSubmit={saveFarm}>
            <label>Farm name<input value={farm.name} onChange={(event) => setFarm({ ...farm, name: event.target.value })} required /></label>
            <label>Contact email<input type="email" value={farm.contactEmail} onChange={(event) => setFarm({ ...farm, contactEmail: event.target.value })} /></label>
            <label>Contact phone<input value={farm.contactPhone} onChange={(event) => setFarm({ ...farm, contactPhone: event.target.value })} /></label>
            <label>Delivery fee (KES)<input type="number" min="0" step="0.01" value={farm.deliveryFee} onChange={(event) => setFarm({ ...farm, deliveryFee: event.target.value })} /></label>
            <Button type="submit" disabled={busy}>Save farm details</Button>
          </form>
        </section>}

        <section className="farm-settings-panel">
          <div className="farm-section-heading"><div><span className="farm-eyebrow">Support</span><h2>We’re here to help</h2></div><span className="farm-settings-icon">♡</span></div>
          <nav className="farm-settings-links" aria-label="Support and information">
            <Link to="/app/faqs">Frequently asked questions <span>›</span></Link>
            <Link to="/app/contact">Contact the farm <span>›</span></Link>
            <Link to="/app/delivery-returns">Delivery & returns <span>›</span></Link>
            <Link to="/app/privacy">Privacy policy <span>›</span></Link>
            <Link to="/app/terms">Terms of service <span>›</span></Link>
          </nav>
          <form className="farm-feedback-form" onSubmit={sendFeedback}>
            <label htmlFor="farm-feedback">Share an idea or report a problem</label>
            <textarea id="farm-feedback" rows="3" maxLength="2000" minLength="5" required value={feedback} onChange={(event) => setFeedback(event.target.value)} placeholder="How can we improve?" />
            <Button type="submit" disabled={busy}>Send feedback</Button>
          </form>
        </section>
      </div>

      <button className="farm-logout-button" type="button" onClick={() => setConfirmLogout(true)}>Log out of this account</button>
      {confirmLogout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/60 p-4" role="presentation">
          <section className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-800" role="dialog" aria-modal="true" aria-labelledby="logout-confirm-title">
            <h2 id="logout-confirm-title" className="text-xl font-bold text-gray-900 dark:text-gray-100">Log out?</h2>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">You will need to sign in again to access your account.</p>
            <div className="mt-6 flex justify-end gap-3">
              <Button layout="outline" type="button" onClick={() => setConfirmLogout(false)}>Stay signed in</Button>
              <Button type="button" onClick={handleLogout}>Log out</Button>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
