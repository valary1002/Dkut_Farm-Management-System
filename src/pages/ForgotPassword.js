import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../utils/api'
import AuthPage from '../components/AuthPage'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')
    setLoading(true)
    try {
      const response = await apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      })
      setMessage(response.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthPage>
      <div className="auth-card__content">
        <h1 className="auth-title">Reset your password</h1>
        <p className="auth-intro">We’ll email a secure reset link if there is an account for that address.</p>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {message && <p className="auth-session-message" role="status">{message}</p>}
        <form className="auth-form" onSubmit={submit}>
          <label className="auth-label" htmlFor="reset-email">Email address</label>
          <input id="reset-email" className="auth-input" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          <button className="auth-submit" disabled={loading}>{loading ? 'Sending link…' : 'Send reset link'}</button>
        </form>
        <p className="auth-switch"><Link className="auth-link" to="/login">Back to login</Link></p>
      </div>
    </AuthPage>
  )
}
