import React, { useContext, useState } from 'react'
import { Link, useHistory } from 'react-router-dom'
import { SidebarContext } from '../context/SidebarContext'
import {
  MoonIcon,
  SunIcon,
  MenuIcon,
  OutlinePersonIcon,
  OutlineCogIcon,
  OutlineLogoutIcon,
} from '../icons'
import { Dropdown, DropdownItem, WindmillContext } from '@windmill/react-ui'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import schoolLogo from '../assets/img/school-logo.jpg'

function Header() {
  const { mode, toggleMode } = useContext(WindmillContext)
  const { toggleSidebar } = useContext(SidebarContext)
  const { logout, user } = useAuth()
  const { itemCount } = useCart()
  const history = useHistory()
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false)

  function handleProfileClick() {
    setIsProfileMenuOpen(!isProfileMenuOpen)
  }

  function handleLogout() {
    logout()
    history.push('/login')
  }

  const navigation = user?.role === 'Customer'
    ? [
      { to: '/app/produce', label: 'Shop' },
      { to: '/app/casual-jobs', label: 'Jobs' },
      { to: '/app/about', label: 'About' },
    ]
    : user ? [
      { to: '/app/dashboard', label: 'Dashboard' },
      { to: '/app/produce', label: 'Produce' },
      { to: '/app/orders', label: 'Orders' },
    ] : [
      { to: '/', label: 'Home' },
      { to: '/shop', label: 'Shop' },
      { to: '/jobs', label: 'Jobs' },
    ]

  const initials = (user?.name || user?.email || 'DK')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')

  return (
    <header className={`site-header${user ? ' site-header--authenticated' : ' site-header--guest'}`} role="banner">
      <div className="site-header__inner">
        <div className="site-brand-wrap">
          {user && <button
            className="site-menu-button"
            onClick={toggleSidebar}
            aria-label="Menu"
          >
            <MenuIcon className="h-5 w-5" aria-hidden="true" />
          </button>}
          <Link to={user ? '/app/dashboard' : '/'} className="site-brand" aria-label="DKUT Farm Management System home">
            <img
              src={schoolLogo}
              alt="Dedan Kimathi University of Technology"
              className="site-brand__logo"
            />
          </Link>
        </div>
        <nav className="site-header__nav" aria-label="Main navigation">
          {navigation.map((item) => (
            <Link key={item.to} to={item.to}>{item.label}</Link>
          ))}
        </nav>
        <div className="site-header__actions">
          {user?.role === 'Customer' && (
            <Link to="/app/cart" className="site-icon-button site-cart-button" aria-label={`Cart with ${itemCount} items`}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 4h2l2.4 10h9.8l2-7H6" />
                <circle cx="9" cy="19" r="1.5" /><circle cx="17" cy="19" r="1.5" />
              </svg>
              {itemCount > 0 && <span className="site-cart-count">{itemCount}</span>}
            </Link>
          )}
          <button
            className="site-icon-button site-theme-button"
            onClick={toggleMode}
            aria-label="Toggle color mode"
          >
            {mode === 'dark' ? (
              <SunIcon className="h-5 w-5" aria-hidden="true" />
            ) : (
              <MoonIcon className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
          {!user ? (
            <div className="site-guest-actions">
              <Link to="/login" className="site-login-link">Login</Link>
              <Link to="/create-account" className="site-signup-link">Sign up</Link>
            </div>
          ) : <div className="relative">
            <button
              className="site-avatar"
              onClick={handleProfileClick}
              aria-label={`Account menu for ${user?.name || 'user'}`}
              aria-haspopup="true"
              aria-expanded={isProfileMenuOpen}
            >
              {user?.avatarUrl ? <img src={user.avatarUrl} alt="" className="site-avatar__image" /> : initials}
            </button>
            <Dropdown
              align="right"
              isOpen={isProfileMenuOpen}
              onClose={() => setIsProfileMenuOpen(false)}
            >
              <DropdownItem tag={Link} to="/app/profile">
                <OutlinePersonIcon className="w-4 h-4 mr-3" aria-hidden="true" />
                <span>Profile</span>
              </DropdownItem>
              {user?.role === 'Customer' && (
                <>
                  <DropdownItem tag={Link} to="/app/favorites">
                    <span>Favorites</span>
                  </DropdownItem>
                  <DropdownItem tag={Link} to="/app/orders">
                    <span>My orders</span>
                  </DropdownItem>
                  <DropdownItem tag={Link} to="/app/job-applications">
                    <span>My applications</span>
                  </DropdownItem>
                </>
              )}
              <DropdownItem tag={Link} to="/app/settings">
                <OutlineCogIcon className="w-4 h-4 mr-3" aria-hidden="true" />
                <span>Settings</span>
              </DropdownItem>
              <DropdownItem onClick={handleLogout}>
                <OutlineLogoutIcon className="w-4 h-4 mr-3" aria-hidden="true" />
                <span>Log out</span>
              </DropdownItem>
            </Dropdown>
          </div>}
        </div>
      </div>
    </header>
  )
}

export default Header
