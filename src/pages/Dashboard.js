import React, { useState, useEffect, useCallback, useRef } from 'react'
import { Link, useHistory, useLocation } from 'react-router-dom'

import PageTitle from '../components/Typography/PageTitle'
import { SearchIcon } from '../icons'
import StatusBadge from '../components/StatusBadge'
import { useAuth } from '../context/AuthContext'
import { apiRequest } from '../utils/api'
import { useCart } from '../context/CartContext'
import FavoriteButton from '../components/FavoriteButton'
import farmMobile from '../assets/img/farm1.jpg'
import { getQuantityStep, normalizeQuantity } from '../utils/quantity'

function Dashboard() {
  const { user } = useAuth()
  const [metrics, setMetrics] = useState({})
  const [ordersPage, setOrdersPage] = useState(1)
  const [ordersData, setOrdersData] = useState([])
  const [totalOrders, setTotalOrders] = useState(0)
  const [dashboardLoading, setDashboardLoading] = useState(true)
  const [deliveryActionId, setDeliveryActionId] = useState('')
  const [recentStatusFilter, setRecentStatusFilter] = useState('ALL')
  const [recentDateFilter, setRecentDateFilter] = useState('ALL')
  const [dashboardSuccess, setDashboardSuccess] = useState('')
  const [dashboardError, setDashboardError] = useState('')
  const userRole = user?.role
  const dashboardRequestActive = useRef(false)
  const dashboardRefreshQueued = useRef(false)

  const loadAdminDashboard = useCallback(async () => {
    if (!userRole || userRole === 'Customer' || document.visibilityState === 'hidden') return
    if (dashboardRequestActive.current) {
      dashboardRefreshQueued.current = true
      return
    }
    dashboardRequestActive.current = true
    setDashboardLoading(true)
    try {
      const [reports, orderPage] = await Promise.all([
        apiRequest('/reports/dashboard'),
        apiRequest(`/orders?limit=6&page=${ordersPage}`),
      ])
      setMetrics(reports)
      const normalizedOrders = (orderPage.items || []).map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber || '',
        customer: order.customerName,
        produce: order.items?.map((item) => item.produceName).join(', ') || 'Multiple items',
        quantity: order.items?.map((item) => `${item.quantityKg} ${item.unit}`).join(', ') || '-',
        items: order.items || [],
        amount: `KES ${Number(order.totalAmount || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        status: String(order.status || 'PENDING').toLowerCase(),
        paymentStatus: order.paymentStatus || 'PENDING',
        paymentMethod: order.paymentMethod || 'CASH_ON_DELIVERY',
        receiptNumber: order.paymentReceiptNumber || order.receiptNumber || '',
        phoneLast4: order.paymentPhoneLast4 || order.phoneLast4 || '',
        date: order.createdAt,
      }))
      setTotalOrders(orderPage.total || 0)
      setOrdersData((current) => ordersPage === 1 ? normalizedOrders : [...current, ...normalizedOrders])
      setDashboardError('')
    } catch (requestError) {
      console.error('Unable to refresh admin dashboard:', requestError)
      setDashboardError(requestError.message)
    } finally {
      setDashboardLoading(false)
      dashboardRequestActive.current = false
      if (dashboardRefreshQueued.current) {
        dashboardRefreshQueued.current = false
        window.setTimeout(loadAdminDashboard, 0)
      }
    }
  }, [ordersPage, userRole])

  const updateDeliveryStatus = async (order, status) => {
    if (!window.confirm(`Mark order #${order.orderNumber || order.id} ${status === 'OUT_FOR_DELIVERY' ? 'out for delivery' : 'delivered'}?`)) return
    const isCod = order.paymentMethod === 'CASH_ON_DELIVERY'
    const cashCollected = status === 'DELIVERED' && isCod
      ? window.confirm('Confirm that the full cash amount was collected from the customer.')
      : false
    if (status === 'DELIVERED' && isCod && !cashCollected) return
    const note = window.prompt('Optional delivery note:') || ''
    setDeliveryActionId(order.id)
    setDashboardError('')
    setDashboardSuccess('')
    try {
      await apiRequest(`/orders/${order.id}/delivery`, {
        method: 'PATCH',
        body: JSON.stringify({ status, cashCollected, note }),
      })
      setDashboardSuccess(status === 'DELIVERED' && isCod ? 'Cash collection recorded and order delivered.' : 'Delivery status updated.')
      await loadAdminDashboard()
    } catch (requestError) {
      setDashboardError(requestError.message)
    } finally {
      setDeliveryActionId('')
    }
  }

  function onOrdersPageChange(p) {
    setOrdersPage(p)
  }

  useEffect(() => {
    if (!user || user.role === 'Customer') return
    loadAdminDashboard()
    const interval = window.setInterval(loadAdminDashboard, 30000)
    const refreshOnFocus = () => {
      if (document.visibilityState === 'visible') loadAdminDashboard()
    }
    document.addEventListener('visibilitychange', refreshOnFocus)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshOnFocus)
    }
  }, [ordersPage, user, loadAdminDashboard])

  if (!user || user?.role === 'Customer') return <CustomerDashboard />

  return (
    <>
      <PageTitle>Farm Management Dashboard</PageTitle>
      <p className="mb-6 text-gray-600 dark:text-gray-400">Welcome back, {user?.name || 'Administrator'}.</p>
      {dashboardError && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{dashboardError}</p>}
      {dashboardSuccess && <p className="mb-4 rounded-lg bg-green-600 px-4 py-3 text-sm text-white" role="status">{dashboardSuccess}</p>}

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {userRole === 'Administrator' && <Link to="/app/sales" className="dkut-panel p-4 transition hover:-translate-y-0.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">Total Sales</span>
          <strong className="mt-2 block text-xl text-primary-800 dark:text-primary-200">KES {Number(metrics.totalSales || 0).toLocaleString('en-KE')}</strong>
        </Link>}
        {[
          ['Orders today', metrics.ordersToday || 0, '/app/orders?date=today'],
          ['Awaiting payment', metrics.awaitingPayment || 0, '/app/orders?paymentStatus=PENDING'],
          ['Paid & awaiting delivery', metrics.paidAwaitingDelivery || 0, '/app/orders?status=CONFIRMED&paymentStatus=PAID'],
          ['Out for delivery', metrics.outForDelivery || 0, '/app/orders?status=OUT_FOR_DELIVERY'],
          ['Delivered', metrics.delivered || 0, '/app/orders?status=DELIVERED'],
          ...(userRole === 'Administrator' ? [['Low stock', metrics.lowStockItems || 0, '/app/produce?filter=low-stock']] : []),
        ].map(([label, value, href]) => (
          <Link key={label} to={href} className="dkut-panel p-4 transition hover:-translate-y-0.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</span>
            <strong className="mt-2 block text-2xl text-gray-900 dark:text-gray-100">{Number(value).toLocaleString('en-KE')}</strong>
          </Link>
        ))}
      </div>

      <section className="dkut-panel mb-6 p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-widest text-primary-700 dark:text-primary-300">Last 7 days</p><h2 className="mt-1 text-lg font-bold text-gray-900 dark:text-gray-100">Sales activity</h2></div>
          {userRole === 'Administrator' && <span className="text-sm font-semibold text-gray-600 dark:text-gray-300">This week: KES {Number(metrics.salesThisWeek || 0).toLocaleString('en-KE')}</span>}
        </div>
        {dashboardLoading && !metrics.salesByDay ? <div className="h-28 animate-pulse rounded-lg bg-gray-100 dark:bg-gray-700" /> : userRole === 'Staff' ? (
          <p className="text-sm text-gray-600 dark:text-gray-300">Sales totals are available to administrators only.</p>
        ) : (
          <div className="flex h-32 items-end gap-2" aria-label="Sales totals over the last seven days">
            {Array.from({ length: 7 }, (_, index) => {
              const date = new Date()
              date.setDate(date.getDate() - (6 - index))
              const key = date.toISOString().slice(0, 10)
              const value = Number(metrics.salesByDay?.find((day) => day.date === key)?.total || 0)
              const max = Math.max(1, ...(metrics.salesByDay || []).map((day) => Number(day.total || 0)))
              return <div key={key} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[10px] text-gray-500">{value ? `${Math.round(value / 1000)}k` : ''}</span>
                <div className="w-full rounded-t-md bg-primary-600" style={{ height: `${Math.max(4, value / max * 100)}%` }} title={`KES ${value.toLocaleString('en-KE')}`} />
                <span className="text-[10px] text-gray-500">{date.toLocaleDateString('en-KE', { weekday: 'short' })}</span>
              </div>
            })}
          </div>
        )}
      </section>

      <section className="dkut-panel p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-widest text-primary-700 dark:text-primary-300">Latest activity</p><h2 className="mt-1 text-xl font-bold text-gray-900 dark:text-gray-100">Recent Orders</h2></div>
          <div className="flex flex-wrap gap-2">
            <label className="sr-only" htmlFor="recent-status-filter">Filter recent orders by status</label>
            <select id="recent-status-filter" className="dkut-field px-3 py-2 text-sm" value={recentStatusFilter} onChange={(event) => setRecentStatusFilter(event.target.value)}>
              <option value="ALL">All statuses</option><option value="PENDING">Awaiting payment</option><option value="CONFIRMED">Awaiting delivery</option><option value="PROCESSING">Processing</option><option value="OUT_FOR_DELIVERY">Out for delivery</option><option value="DELIVERED">Delivered</option>
            </select>
            <label className="sr-only" htmlFor="recent-date-filter">Filter recent orders by date</label>
            <select id="recent-date-filter" className="dkut-field px-3 py-2 text-sm" value={recentDateFilter} onChange={(event) => setRecentDateFilter(event.target.value)}>
              <option value="ALL">Any date</option><option value="TODAY">Today</option><option value="WEEK">Last 7 days</option>
            </select>
          </div>
        </div>
        {dashboardError && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{dashboardError} <button type="button" className="ml-2 font-bold underline" onClick={loadAdminDashboard}>Retry</button></div>}
        {dashboardLoading && ordersData.length === 0 ? <div className="space-y-3" role="status">{[1, 2, 3].map((item) => <div key={item} className="h-24 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-700" />)}</div> : (() => {
          const today = new Date()
          today.setHours(0, 0, 0, 0)
          const week = new Date(today)
          week.setDate(week.getDate() - 6)
          const filteredOrders = ordersData.filter((order) => {
            const date = new Date(order.date)
            const statusMatches = recentStatusFilter === 'ALL' || order.status.toUpperCase() === recentStatusFilter
            const dateMatches = recentDateFilter === 'ALL' || (recentDateFilter === 'TODAY' ? date >= today : date >= week)
            return statusMatches && dateMatches
          })
          return filteredOrders.length ? <div className="grid gap-3 lg:grid-cols-2">
            {filteredOrders.map((order) => {
              const status = order.status.toUpperCase()
              const paid = ['PAID', 'SUCCESS'].includes(String(order.paymentStatus).toUpperCase())
              const canDeliver = ['CONFIRMED', 'PROCESSING'].includes(status) && (paid || order.paymentMethod === 'CASH_ON_DELIVERY')
              const canFinish = status === 'OUT_FOR_DELIVERY'
              return <article key={order.id} className="rounded-xl border border-primary-100 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0"><Link to={`/app/orders?orderId=${order.id}`} className="font-bold text-gray-900 hover:underline dark:text-gray-100">Order #{order.id.slice(-8).toUpperCase()}</Link><p className="mt-1 truncate text-sm text-gray-600 dark:text-gray-300">{order.customer || 'Customer'} · {order.produce}</p></div>
                  <strong className="text-sm text-primary-800 dark:text-primary-200">{order.amount}</strong>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full px-2.5 py-1 font-bold ${paid ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'}`}>{paid ? `Paid${order.receiptNumber ? ` · ${order.receiptNumber}` : ''}` : 'Awaiting payment'}</span>
                  <StatusBadge status={status.replaceAll('_', ' ')} />
                  {order.paymentMethod === 'MPESA' && order.phoneLast4 && <span className="text-gray-500">Phone ····{order.phoneLast4}</span>}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {canDeliver && <button type="button" disabled={deliveryActionId === order.id} onClick={() => updateDeliveryStatus(order, 'OUT_FOR_DELIVERY')} className="rounded-lg bg-primary-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Mark Out for Delivery</button>}
                  {canFinish && <button type="button" disabled={deliveryActionId === order.id} onClick={() => updateDeliveryStatus(order, 'DELIVERED')} className="rounded-lg bg-green-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Mark Delivered</button>}
                  <Link to={`/app/orders?orderId=${order.id}`} className="rounded-lg border border-primary-200 px-3 py-2 text-xs font-bold text-primary-800 dark:border-gray-600 dark:text-primary-200">Details</Link>
                </div>
              </article>
            })}
          </div> : <div className="rounded-xl border border-dashed border-gray-300 p-7 text-center text-sm text-gray-500 dark:border-gray-600">No recent orders match these filters.</div>
        })()}
        {totalOrders > ordersData.length && <button type="button" className="mt-4 text-sm font-bold text-primary-700 underline dark:text-primary-300" onClick={() => onOrdersPageChange(ordersPage + 1)}>Load more orders</button>}
      </section>
    </>
  )
}

function CustomerDashboard() {
  const history = useHistory()
  const location = useLocation()
  const { user } = useAuth()
  const { addItem } = useCart()
  const [customerProduce, setCustomerProduce] = useState([])
  const [cartQuantities, setCartQuantities] = useState({})
  const [cartMessage, setCartMessage] = useState('')
  const [jobs, setJobs] = useState([])
  const [produceLoading, setProduceLoading] = useState(true)
  const [jobsLoading, setJobsLoading] = useState(true)
  const [produceError, setProduceError] = useState('')
  const [jobsError, setJobsError] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')
  const [selectedProduct, setSelectedProduct] = useState(null)
  const searchQuery = new URLSearchParams(location.search).get('q') || ''
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery)
  const [isSearching, setIsSearching] = useState(false)

  const loadCustomerData = useCallback(async (search = '', signal) => {
    setProduceLoading(true)
    setJobsLoading(true)
    setProduceError('')
    setJobsError('')
    const produceQuery = new URLSearchParams({ limit: '50', page: '1' })
    const jobsQuery = new URLSearchParams({ limit: search ? '50' : '3', page: '1' })
    if (search) {
      produceQuery.set('search', search)
      jobsQuery.set('search', search)
    }
    const [produceResult, jobsResult] = await Promise.allSettled([
      apiRequest(`/produce?${produceQuery.toString()}`, { signal, noCache: true }),
      apiRequest(`/jobs?${jobsQuery.toString()}`, { signal }),
    ])
    if (produceResult.status === 'fulfilled') {
      if (!signal?.aborted) {
        setCustomerProduce(produceResult.value.map((item) => ({
          ...item,
          quantity: `${item.quantityAvailable} ${item.unit}`,
          price: `KES ${Number(item.sellingPrice || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/${item.unit}`,
        })))
      }
    } else if (!signal?.aborted) {
      console.error('Unable to load produce:', produceResult.reason)
      setProduceError(produceResult.reason.message || 'Unable to load produce.')
    }

    if (jobsResult.status === 'fulfilled') {
      if (!signal?.aborted) {
        setJobs(jobsResult.value.map((job) => ({
          ...job,
          wage: `KES ${Number(job.dailyWage || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/day`,
        })))
      }
    } else if (!signal?.aborted) {
      console.error('Unable to load casual jobs:', jobsResult.reason)
      setJobsError(jobsResult.reason.message || 'Unable to load casual jobs.')
    }
    if (!signal?.aborted) {
      setDebouncedSearch(search)
      setIsSearching(false)
      setProduceLoading(false)
      setJobsLoading(false)
    }
  }, [])

  useEffect(() => {
    setIsSearching(true)
    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      loadCustomerData(searchQuery.trim(), controller.signal)
    }, searchQuery ? 300 : 0)
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [loadCustomerData, searchQuery])

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') loadCustomerData(searchQuery.trim()) }
    const interval = window.setInterval(refresh, 45000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [loadCustomerData, searchQuery])

  const normalizedSearch = debouncedSearch.toLowerCase()
  const filteredProduce = customerProduce.filter((item) =>
    (!selectedCategory || item.category === selectedCategory) &&
    `${item.name || ''} ${item.category || ''} ${item.description || ''} ${item.specifications || ''}`.toLowerCase().includes(normalizedSearch)
  )
  const filteredJobs = jobs.filter((job) =>
    `${job.title || ''} ${job.activity || ''} ${job.description || ''} ${job.location || ''}`.toLowerCase().includes(normalizedSearch)
  )
  const categories = [...new Set(customerProduce.map((item) => item.category).filter(Boolean))]
  const featuredProducts = customerProduce
    .filter((item) => Number(item.quantityAvailable) > 0)
    .slice()
    .sort((first, second) => new Date(second.createdAt || 0) - new Date(first.createdAt || 0))
    .slice(0, 6)
  const displayedProduce = normalizedSearch || selectedCategory ? filteredProduce : featuredProducts
  const displayedJobs = normalizedSearch ? filteredJobs : filteredJobs.slice(0, 3)

  function updateSearch(value) {
    const params = new URLSearchParams(location.search)
    if (value) params.set('q', value)
    else params.delete('q')
    history.replace({
      pathname: location.pathname,
      search: params.toString() ? `?${params.toString()}` : '',
    })
  }

  function clearSearch() {
    updateSearch('')
  }

  function formatMoney(value) {
    return `KES ${Number(value || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }

  async function addProduceToCart(item) {
    const quantity = Math.min(
      Number(item.quantityAvailable || 0),
      normalizeQuantity(cartQuantities[item.id] || Math.min(1, Number(item.quantityAvailable || 0)), item.unit, Number(item.quantityAvailable || 0))
    )
    if (!quantity) {
      setCartMessage(`${item.name} is currently out of stock.`)
      return
    }
    if (!user) {
      history.push('/login', {
        from: { pathname: '/app/cart' },
        pendingCartItem: { produceId: item.id, quantity },
      })
      return
    }
    const result = await addItem(item, quantity)
    setCartMessage(result.success ? `${item.name} added to your cart.` : result.error)
  }

  return (
    <div className="storefront">
      <section className="storefront-hero" aria-label="Welcome to DKUT Farm">
        <picture className="storefront-hero__picture">
          <source media="(max-width: 640px)" srcSet={farmMobile} />
          <img src="/images/farm-hero.jpg" alt="Fresh crops growing at a DKUT farm" className="storefront-hero__image" width="1600" height="700" decoding="async" />
        </picture>
        <div className="storefront-hero__content">
          <p className="storefront-eyebrow">Fresh from the farm</p>
          <h1>{user ? `Welcome back, ${user.name || 'Customer'}.` : 'Welcome to DKUT Farm'}</h1>
          <p>{user ? 'Discover fresh produce and new opportunities from the DKUT farming community.' : 'Explore fresh farm produce and local work opportunities from the DKUT farming community.'}</p>
          <Link className="storefront-button" to={user ? '/app/produce' : '/shop'}>Shop produce <span aria-hidden="true">→</span></Link>
        </div>
      </section>

      <div className="storefront-search-wrap">
        <div className="storefront-search">
          <SearchIcon className="h-5 w-5" aria-hidden="true" />
          <input
            id="customer-search"
            type="search"
            value={searchQuery}
            onChange={(event) => updateSearch(event.target.value)}
            placeholder="Search produce, categories or jobs"
            aria-label="Search produce, categories or jobs"
          />
          {searchQuery && <button type="button" onClick={clearSearch} aria-label="Clear search">×</button>}
        </div>
        {isSearching && <span className="storefront-search-status" role="status">Searching…</span>}
      </div>
      {cartMessage && <p className="storefront-notice" role="status">{cartMessage}</p>}
      {!isSearching && debouncedSearch && filteredProduce.length === 0 && filteredJobs.length === 0 && (
        <p className="storefront-empty" role="status">No produce or jobs found for “{debouncedSearch}”.</p>
      )}

      {categories.length > 0 && (
        <section className="storefront-section" aria-labelledby="category-title">
          <div className="storefront-section-heading">
            <div><p className="storefront-eyebrow">Find your favourites</p><h2 id="category-title">Shop by category</h2></div>
            <Link to={user ? '/app/produce' : '/shop'} className="storefront-text-link">All produce <span aria-hidden="true">→</span></Link>
          </div>
          <div className="storefront-categories">
            {categories.map((category) => {
              const sample = customerProduce.find((item) => item.category === category)
              return (
                <button
                  type="button"
                  key={category}
                  className={`storefront-category${selectedCategory === category ? ' is-selected' : ''}`}
                  onClick={() => setSelectedCategory(selectedCategory === category ? '' : category)}
                  aria-pressed={selectedCategory === category}
                >
                  <span className="storefront-category__image">
                    {sample?.imageUrl
                      ? <img src={sample.imageUrl} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true }} />
                      : <span aria-hidden="true">✦</span>}
                  </span>
                  <span>{category}</span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      <section className="storefront-section" aria-labelledby="produce-title">
        <div className="storefront-section-heading">
          <div><p className="storefront-eyebrow">{normalizedSearch ? 'Search results' : 'Picked fresh for you'}</p><h2 id="produce-title">{selectedCategory || 'Available farm produce'}</h2></div>
          <Link to={user ? '/app/produce' : '/shop'} className="storefront-text-link">View all <span aria-hidden="true">→</span></Link>
        </div>
        {produceLoading && <div className="storefront-product-row" aria-label="Loading produce">{[1, 2, 3].map((key) => <div key={key} className="storefront-skeleton" />)}</div>}
        {produceError && <div className="storefront-error" role="alert"><span>{produceError}</span><button type="button" onClick={loadCustomerData}>Retry</button></div>}
        {!produceLoading && !produceError && displayedProduce.length === 0 && (
          <div className="storefront-empty">{normalizedSearch ? 'No produce matches this search.' : 'No produce available yet.'}</div>
        )}
        {!produceLoading && !produceError && displayedProduce.length > 0 && (
          <div className="storefront-product-row">
            {displayedProduce.map((item) => (
              <article key={item.id || item.name} className="storefront-product-card">
                <div className="storefront-product-card__image">
                  {item.imageUrl ? <img src={item.imageUrl} alt={item.name} width="420" height="280" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.hidden = true }} /> : <span className="storefront-image-placeholder">Image unavailable</span>}
                  <span className={`storefront-stock${Number(item.quantityAvailable) <= 0 ? ' is-out' : Number(item.quantityAvailable) <= Number(item.lowStockThreshold || 10) ? ' is-low' : ''}`}>{Number(item.quantityAvailable) <= 0 ? 'Out of stock' : Number(item.quantityAvailable) <= Number(item.lowStockThreshold || 10) ? 'Low stock' : 'In stock'}</span>
                  <FavoriteButton produceId={item.id} name={item.name} />
                </div>
                <div className="storefront-product-card__body">
                  <p className="storefront-product-category">{item.category || 'Farm fresh'}</p>
                  <h3>{item.name}</h3>
                  {(item.specifications || item.description) && <p className="storefront-product-meta">{(item.specifications || item.description).slice(0, 100)}{(item.specifications || item.description).length > 100 ? '…' : ''}</p>}
                  <p className="storefront-product-meta">{item.quantityAvailable} {item.unit} available</p>
                  <strong>{formatMoney(item.sellingPrice)} <small>/ {item.unit}</small></strong>
                  <div className="storefront-product-actions">
                    <label className="sr-only" htmlFor={`quantity-${item.id}`}>Quantity of {item.name}</label>
                    <input
                      id={`quantity-${item.id}`}
                      type="number"
                      min={getQuantityStep(item.unit)}
                      max={Math.max(1, Number(item.quantityAvailable || 0))}
                      step={getQuantityStep(item.unit)}
                      value={cartQuantities[item.id] || Math.min(1, Number(item.quantityAvailable || 0)) || 1}
                      disabled={Number(item.quantityAvailable) < 1}
                      onChange={(event) => setCartQuantities((current) => ({
                        ...current,
                        [item.id]: normalizeQuantity(event.target.value, item.unit, Number(item.quantityAvailable || 1)),
                      }))}
                    />
                    <button type="button" disabled={Number(item.quantityAvailable) < 1} onClick={() => addProduceToCart(item)} aria-label={`Add ${item.name} to cart`}>Add to cart</button>
                  </div>
                  <button type="button" className="storefront-details-link" onClick={() => setSelectedProduct(item)}>View details</button>
                </div>
              </article>
            ))}
          </div>
        )}
        {!normalizedSearch && <p className="storefront-featured-note">Featured items are the newest in-stock produce listings.</p>}
      </section>

      <section className="storefront-promo">
        <div><p className="storefront-eyebrow">A little more goodness</p><h2>Build your own harvest box</h2><p>Choose the farm-fresh produce you need and add each item to your cart.</p></div>
        <Link to={user ? '/app/produce' : '/shop'} className="storefront-button storefront-button--light">Explore the shop <span aria-hidden="true">→</span></Link>
      </section>

      <section className="storefront-section storefront-jobs" aria-labelledby="jobs-title">
        <div className="storefront-section-heading">
          <div><p className="storefront-eyebrow">Work with us</p><h2 id="jobs-title">Casual farm jobs</h2></div>
          <Link to={user ? '/app/casual-jobs' : '/jobs'} className="storefront-text-link">Explore all jobs <span aria-hidden="true">→</span></Link>
        </div>
        {jobsLoading && <div className="storefront-job-grid" aria-label="Loading jobs">{[1, 2, 3].map((key) => <div key={key} className="storefront-skeleton storefront-skeleton--job" />)}</div>}
        {jobsError && <div className="storefront-error" role="alert"><span>{jobsError}</span><button type="button" onClick={loadCustomerData}>Retry</button></div>}
        {!jobsLoading && !jobsError && displayedJobs.length === 0 && <div className="storefront-empty">{normalizedSearch ? 'No jobs match this search.' : 'No casual jobs available yet.'}</div>}
        {!jobsLoading && !jobsError && displayedJobs.length > 0 && (
          <div className="storefront-job-grid">
            {displayedJobs.map((job) => (
              <article key={job.id || job.title} className="storefront-job-card">
                <span className="storefront-job-card__icon" aria-hidden="true">✦</span>
                <p className="storefront-product-category">{job.activity || 'Farm opportunity'}</p>
                <h3>{job.title}</h3>
                <p className="storefront-job-description">{job.description}</p>
                <p className="storefront-job-meta">{job.location || 'DKUT Farm'}{job.startDate ? ` · Starts ${job.startDate}` : ''}</p>
                <div className="storefront-job-card__footer"><strong>{job.wage}</strong><Link to={{ pathname: `/app/job-application/${job.id}`, state: { job } }}>Apply</Link></div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="storefront-values" aria-label="Our values">
        {[
          ['Peak freshness', 'Harvested with care'],
          ['Support local', 'Grow with our community'],
          ['Sustainable choices', 'Thoughtful farm practices'],
          ['Fast & reliable', 'A simpler way to shop'],
        ].map(([title, detail]) => <div key={title}><span aria-hidden="true">✳</span><strong>{title}</strong><small>{detail}</small></div>)}
      </section>

      <footer className="storefront-footer">
        <div className="storefront-footer__brand"><strong>DKUT Farm</strong><p>Fresh produce and farm opportunities from the DKUT community.</p><span>Payment options: M-Pesa · Pay on delivery</span></div>
        <div><h3>Shop</h3><Link to={user ? '/app/produce' : '/shop'}>All produce</Link>{user && <><Link to="/app/cart">Cart</Link><Link to="/app/orders">Orders</Link></>}</div>
        <div><h3>Discover</h3><Link to="/about">About us</Link><Link to="/faqs">FAQs</Link><Link to="/delivery-returns">Delivery &amp; returns</Link><Link to="/contact">Contact</Link><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link></div>
        <div><h3>Account</h3>{user ? <><Link to="/app/profile">Profile</Link><Link to="/app/settings">Settings</Link><Link to="/app/job-applications">Applications</Link></> : <><Link to="/login">Login</Link><Link to="/create-account">Sign up</Link></>}</div>
        <p className="storefront-footer__copyright">© {new Date().getFullYear()} DKUT Farm Management System</p>
      </footer>

      {selectedProduct && (
        <div className="storefront-modal-backdrop" role="presentation" onClick={() => setSelectedProduct(null)}>
          <section className="storefront-modal" role="dialog" aria-modal="true" aria-labelledby="product-dialog-title" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="storefront-modal__close" onClick={() => setSelectedProduct(null)} aria-label="Close product details">×</button>
            {selectedProduct.imageUrl && <img src={selectedProduct.imageUrl} alt={selectedProduct.name} width="640" height="420" decoding="async" onError={(event) => { event.currentTarget.hidden = true }} />}
            <p className="storefront-product-category">{selectedProduct.category || 'Farm fresh'}</p>
            <h2 id="product-dialog-title">{selectedProduct.name}</h2>
            <p>{selectedProduct.description || 'Fresh produce supplied by the DKUT farm community.'}</p>
            {selectedProduct.specifications && <p className="whitespace-pre-wrap">{selectedProduct.specifications}</p>}
            <p><strong>{formatMoney(selectedProduct.sellingPrice)} / {selectedProduct.unit}</strong> · {selectedProduct.quantityAvailable} {selectedProduct.unit} available</p>
            <button type="button" className="storefront-button" onClick={() => { addProduceToCart(selectedProduct); setSelectedProduct(null) }}>Add to cart</button>
          </section>
        </div>
      )}
    </div>
  )
}

export default Dashboard
