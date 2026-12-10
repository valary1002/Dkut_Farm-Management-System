import React, { lazy, Suspense } from 'react'
import { BrowserRouter as Router, Switch, Route, Redirect } from 'react-router-dom'
import AccessibleNavigationAnnouncer from './components/AccessibleNavigationAnnouncer'
import { AuthProvider } from './context/AuthContext'
import { ProtectedRoute, PublicRoute, UnauthorizedPage } from './components/ProtectedRoute'
import { CartProvider } from './context/CartContext'
import { FavoritesProvider } from './context/FavoritesContext'
import { NotificationProvider } from './context/NotificationContext'
import { useAuth } from './context/AuthContext'
import Header from './components/Header'
import Main from './containers/Main'
import ErrorBoundary from './components/ErrorBoundary'
import DialogEnvironment from './components/DialogEnvironment'

const Layout = lazy(() => import('./containers/Layout'))
const Login = lazy(() => import('./pages/Login'))
const CreateAccount = lazy(() => import('./pages/CreateAccount'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Produce = lazy(() => import('./pages/Produce'))
const CasualJobs = lazy(() => import('./pages/CasualJobs'))
const InfoPage = lazy(() => import('./pages/Info'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))

// Loading fallback component
function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-50 dark:bg-gray-900" role="status" aria-live="polite">
      <div className="text-center">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-primary-200 border-t-primary-700">
        </div>
        <p className="mt-4 text-sm font-medium text-gray-600 dark:text-gray-400">Loading DKUT Farm Management System...</p>
      </div>
    </div>
  )
}

function PublicPageShell({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-gray-50 dark:bg-gray-900">
      <Header />
      <Main>{children}</Main>
    </div>
  )
}

function PublicHomeRoute() {
  const { isAuthenticated, user } = useAuth()
  if (isAuthenticated) return <Redirect to={user?.role === 'Staff' ? '/app/orders' : '/app/dashboard'} />
  return <PublicPageShell><Dashboard /></PublicPageShell>
}

function PublicBrowseRoute({ component: Component, authenticatedPath }) {
  const { isAuthenticated, user } = useAuth()
  if (isAuthenticated) return <Redirect to={user?.role === 'Staff' ? '/app/orders' : authenticatedPath} />
  return <PublicPageShell><Component /></PublicPageShell>
}

function App() {
  return (
    <Router>
      <AuthProvider>
        <NotificationProvider>
        <CartProvider>
          <FavoritesProvider>
        <AccessibleNavigationAnnouncer />
        <DialogEnvironment />
        <Suspense fallback={<LoadingSpinner />}>
          <ErrorBoundary message="This page had a problem. Your saved data is safe. Retry to continue.">
          <Switch>
            <Route exact path={['/', '/dashboard']} component={PublicHomeRoute} />
            <Route exact path="/shop" render={() => <PublicBrowseRoute component={Produce} authenticatedPath="/app/produce" />} />
            <Route exact path="/jobs" render={() => <PublicBrowseRoute component={CasualJobs} authenticatedPath="/app/casual-jobs" />} />
            <Route exact path={['/about', '/faqs', '/delivery-returns', '/contact', '/terms', '/privacy']} render={() => <PublicPageShell><InfoPage /></PublicPageShell>} />

            {/* Public Routes - redirect to dashboard if already authenticated */}
            <PublicRoute path="/login" component={Login} />
            <PublicRoute path="/create-account" component={CreateAccount} />
            <PublicRoute path="/forgot-password" component={ForgotPassword} />
            <Route path="/reset-password" component={ResetPassword} />
            {/* Unauthorized Page */}
            <Route path="/unauthorized" component={UnauthorizedPage} />

            {/* Protected Dashboard and Farm Management Routes */}
            {/* Wraps /app paths to require authentication */}
            <ProtectedRoute path="/app" component={Layout} />

            <Redirect to="/" />
          </Switch>
          </ErrorBoundary>
        </Suspense>
          </FavoritesProvider>
        </CartProvider>
        </NotificationProvider>
      </AuthProvider>
    </Router>
  )
}

export default App
