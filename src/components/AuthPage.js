import React from 'react'
import { Link } from 'react-router-dom'
import schoolLogo from '../assets/img/school-logo.jpg'
import mobileFarm from '../assets/img/farm1.jpg'

function AuthPage({ children, pageClassName = '' }) {
  return (
    <main className={`auth-page ${pageClassName}`}>
      <picture className="auth-page__background">
        <source media="(max-width: 640px)" srcSet={mobileFarm} />
        <img src="/images/farm-hero.jpg" alt="" fetchpriority="high" />
      </picture>
      <div className="auth-page__shade" aria-hidden="true" />
      <section className="auth-card" aria-label="DKUT Farm account">
        <div className="auth-card__brand">
          <img src={schoolLogo} alt="Dedan Kimathi University of Technology" />
          <div>
            <p className="auth-card__brand-name">DKUT FARM</p>
            <p className="auth-card__brand-subtitle">Farm Management System</p>
          </div>
        </div>
        {children}
        <nav className="auth-card__footer" aria-label="Public links">
          <Link to="/">Back to home</Link>
          <span aria-hidden="true">·</span>
          <Link to="/terms">Terms</Link>
          <span aria-hidden="true">·</span>
          <Link to="/privacy">Privacy</Link>
        </nav>
      </section>
    </main>
  )
}

export default AuthPage
