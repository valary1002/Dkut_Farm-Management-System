import React, { useState } from 'react'
import { Link, useHistory } from 'react-router-dom'

import { Label, Input, HelperText } from '@windmill/react-ui'
import AuthPage from '../components/AuthPage'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'

function Login() {
  const history = useHistory()
  const { login, isLoading } = useAuth()
  const { addItem } = useCart()

  const [formData, setFormData] = useState({
    email: '',
    password: ''
  })
  const [formErrors, setFormErrors] = useState({})
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)

  const validateForm = () => {
    const errors = {}

    if (!formData.email.trim()) {
      errors.email = 'Email is required'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.email = 'Please enter a valid email'
    }

    if (!formData.password) {
      errors.password = 'Password is required'
    } else if (formData.password.length < 6) {
      errors.password = 'Password must be at least 6 characters'
    }

    return errors
  }

  const handleLogin = async (e) => {
    e.preventDefault()
    const errors = validateForm()

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors)
      return
    }

    setFormErrors({})
    const loginState = history.location.state || {}
    const result = await login(formData.email, formData.password, rememberMe)

    if (result && result.success) {
      const requestedPath = loginState.from
      const roleHome = result.user?.role === 'Staff' ? '/app/orders' : '/app/dashboard'
      let loginActionError = ''
      if (loginState.pendingCartItem) {
        const cartResult = await addItem(
          { id: loginState.pendingCartItem.produceId },
          loginState.pendingCartItem.quantity
        )
        if (!cartResult.success) loginActionError = cartResult.error
      }
      history.replace(requestedPath && requestedPath.pathname
        ? {
          pathname: requestedPath.pathname,
          search: requestedPath.search,
          hash: requestedPath.hash,
          state: { ...(requestedPath.state || {}), ...(loginActionError ? { loginActionError } : {}) },
        }
        : roleHome)
    } else {
      const loginError = result?.error || 'Login failed'
      setFormErrors({
        submit: result?.isNetworkError
          ? 'We could not connect to the farm system. This may be a network or CORS issue. If the Render server is waking up, please wait up to a minute and retry.'
          : loginError,
      })
    }
  }

  const handleInputChange = (e) => {
    const { name, value } = e.target
    setFormData({ ...formData, [name]: value })
    if (formErrors[name]) setFormErrors({ ...formErrors, [name]: '' })
  }

  return (
    <AuthPage pageClassName="auth-page--login">
      <div className="auth-card__content">
        <h1 className="auth-title">Login</h1>
        <p className="auth-intro">Welcome back please login to your account</p>
        {history.location.state?.sessionMessage && <p className="auth-session-message" role="status">{history.location.state.sessionMessage}</p>}

        {formErrors.submit && (
          <div className="auth-error" role="alert">{formErrors.submit}</div>
        )}

        <form onSubmit={handleLogin} className="auth-form">
          <div>
            <Label>
              <span className="auth-label">Email address</span>
              <span className="auth-input-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4.5 20c.8-4 3.2-6 7.5-6s6.7 2 7.5 6" /></svg>
                <Input
                  className="auth-input"
                  type="email"
                  name="email"
                  autoComplete="username"
                  placeholder="Email address"
                  value={formData.email}
                  onChange={handleInputChange}
                  aria-invalid={Boolean(formErrors.email)}
                />
              </span>
            </Label>
            {formErrors.email && <HelperText valid={false}>{formErrors.email}</HelperText>}
          </div>

          <div>
            <Label>
              <span className="auth-label">Password</span>
              <div className="auth-password-wrap auth-input-icon">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
                  <Input
                  className="auth-input"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={formData.password}
                  onChange={handleInputChange}
                  aria-invalid={Boolean(formErrors.password)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="auth-eye"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </Label>
            {formErrors.password && <HelperText valid={false}>{formErrors.password}</HelperText>}
          </div>

          <div className="auth-form__options">
            <label className="auth-remember">
              <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
              <span>Remember me</span>
            </label>
            <Link className="auth-link auth-link--small" to="/forgot-password">Forgot password?</Link>
          </div>

          <button type="submit" className="auth-submit" disabled={isLoading} aria-busy={isLoading}>
            {isLoading ? 'Signing in…' : 'Login'}
          </button>
        </form>

        <p className="auth-switch">Don't have an account?{' '}
          <Link className="auth-link" to="/create-account">Signup</Link>
        </p>
      </div>
    </AuthPage>
  )
}

export default Login
