import React, { useState } from 'react'
import { Link, useHistory, useLocation } from 'react-router-dom'
import AuthPage from '../components/AuthPage'
import { apiRequest } from '../utils/api'

export default function ResetPassword() {
  const history = useHistory()
  const location = useLocation()
  const token = new URLSearchParams(location.search).get('token') || ''
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!token) return setError('The reset link is incomplete. Request a new one.')
    if (password !== confirmPassword) return setError('Passwords do not match')
    setLoading(true)
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword: password }),
      })
      history.replace('/login', { sessionMessage: 'Password reset. Please sign in with your new password.' })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthPage>
      <div className="auth-card__content">
        <h1 className="auth-title">Choose a new password</h1>
        <p className="auth-intro">Use at least 8 characters.</p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <form className="auth-form" onSubmit={submit}>
          <label className="auth-label" htmlFor="new-password">New password</label>
          <input id="new-password" className="auth-input" type="password" autoComplete="new-password" minLength="8" required value={password} onChange={(event) => setPassword(event.target.value)} />
          <label className="auth-label" htmlFor="confirm-password">Confirm password</label>
          <input id="confirm-password" className="auth-input" type="password" autoComplete="new-password" minLength="8" required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          <button className="auth-submit" disabled={loading}>{loading ? 'Updating…' : 'Update password'}</button>
        </form>
        <p className="auth-switch"><Link className="auth-link" to="/forgot-password">Request another link</Link></p>
      </div>
    </AuthPage>
  )
}
