import React, { useState, useEffect, useCallback, useRef } from 'react'
import { Link, useHistory, useLocation } from 'react-router-dom'

import InfoCard from '../components/Cards/InfoCard'
import PageTitle from '../components/Typography/PageTitle'
import { CartIcon, MoneyIcon, PeopleIcon, MailIcon, ChatIcon, HeartIcon, SearchIcon } from '../icons'
import RoundIcon from '../components/RoundIcon'
import StatusBadge from '../components/StatusBadge'
import {
  TableBody,
  TableContainer,
  Table,
  TableHeader,
  TableCell,
  TableRow,
  TableFooter,
  Pagination,
} from '@windmill/react-ui'
import { useAuth } from '../context/AuthContext'
import { apiRequest } from '../utils/api'
import { getProduceImage } from '../utils/produceImages'
import { useCart } from '../context/CartContext'
import FavoriteButton from '../components/FavoriteButton'
import farmMobile from '../assets/img/farm1.jpg'

function Dashboard() {
  const { user } = useAuth()
  const [metrics, setMetrics] = useState({})
  const [ordersPage, setOrdersPage] = useState(1)
  const [produceData, setProduceData] = useState([])
  const [ordersData, setOrdersData] = useState([])
  const [totalOrders, setTotalOrders] = useState(0)
  const [confirmingId, setConfirmingId] = useState('')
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
    try {
      const [reports, orderPage, produce] = await Promise.all([
        apiRequest('/reports/dashboard'),
        apiRequest(`/orders?limit=6&page=${ordersPage}`),
        apiRequest('/produce?limit=5&page=1'),
      ])
      setMetrics(reports)
      const normalizedOrders = (orderPage.items || []).map((order) => ({
        id: order.id,
        customer: order.customerName,
        produce: order.items?.map((item) => item.produceName).join(', ') || 'Multiple items',
        quantity: order.items?.map((item) => `${item.quantityKg} ${item.unit}`).join(', ') || '-',
        items: order.items || [],
        amount: `KES ${Number(order.totalAmount || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        status: String(order.status || 'PENDING').toLowerCase(),
        paymentStatus: order.paymentStatus || 'PENDING',
        paymentMethod: order.paymentMethod || 'CASH_ON_DELIVERY',
        receiptNumber: order.receiptNumber || '',
        phoneLast4: order.phoneLast4 || '',
        date: order.createdAt,
      }))
      setTotalOrders(orderPage.total || 0)
      setOrdersData(normalizedOrders)
      setProduceData(produce.map((item) => ({
        ...item,
        quantity: `${item.quantityAvailable} ${item.unit}`,
        price: `KES ${Number(item.sellingPrice).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/${item.unit}`,
        status: item.quantityAvailable <= item.lowStockThreshold ? 'Low Stock' : 'In Stock',
      })))
    } catch (requestError) {
      console.error('Unable to refresh admin dashboard:', requestError)
      setDashboardError(requestError.message)
    } finally {
      dashboardRequestActive.current = false
      if (dashboardRefreshQueued.current) {
        dashboardRefreshQueued.current = false
        window.setTimeout(loadAdminDashboard, 0)
      }
    }
  }, [ordersPage, userRole])

  const confirmOrder = async (id) => {
    setConfirmingId(id)
    setDashboardError('')
    setDashboardSuccess('')
    try {
      await apiRequest(`/orders/${id}/confirm`, { method: 'PATCH' })
      setOrdersData((rows) => rows.map((order) => order.id === id
        ? { ...order, status: 'confirmed', paymentStatus: 'PAID' }
        : order))
      setDashboardSuccess('Order confirmed and Total Sales updated.')
      await loadAdminDashboard()
    } catch (requestError) {
      console.error('Unable to confirm order:', requestError)
      setDashboardError(requestError.message)
    } finally {
      setConfirmingId('')
    }
  }

  const ordersPerPage = 6

  // pagination change control for orders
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

      {/* Summary Cards */}
      <div className="grid gap-6 mb-8 md:grid-cols-2 xl:grid-cols-3">
        {/* Total Customers Card */}
        <Link to="/app/customers" className="block rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500">
          <InfoCard title="Total Customers" value={metrics.totalCustomers || 0}>
            <RoundIcon icon={PeopleIcon} iconColorClass="text-orange-500 dark:text-orange-100" bgColorClass="bg-orange-100 dark:bg-orange-500" className="mr-4" />
          </InfoCard>
        </Link>

        {/* Total Sales Card */}
        <Link to="/app/sales" className="block rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500">
          <InfoCard title="Total Sales" value={`KES ${metrics.totalSales || 0}`}>
            <RoundIcon icon={MoneyIcon} iconColorClass="text-green-500 dark:text-green-100" bgColorClass="bg-green-100 dark:bg-green-500" className="mr-4" />
          </InfoCard>
        </Link>

        {/* Available Produce Card */}
        <Link to="/app/produce" className="block rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500">
          <InfoCard title="Available Produce" value={`${metrics.availableStock || 0}kg`}>
            <RoundIcon icon={CartIcon} iconColorClass="text-blue-500 dark:text-blue-100" bgColorClass="bg-blue-100 dark:bg-blue-500" className="mr-4" />
          </InfoCard>
        </Link>

        {/* Low Stock Items Card */}
        <Link to="/app/job-applications" className="block rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500">
          <InfoCard title="Pending Applications" value={metrics.pendingApplications || 0}>
            <RoundIcon icon={MailIcon} iconColorClass="text-teal-500 dark:text-teal-100" bgColorClass="bg-teal-100 dark:bg-teal-500" className="mr-4" />
          </InfoCard>
        </Link>

        {/* Pending Orders Card */}
        <Link to="/app/orders" className="block rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500">
          <InfoCard title="Pending Orders" value={metrics.pendingOrders || 0}>
            <RoundIcon icon={ChatIcon} iconColorClass="text-red-500 dark:text-red-100" bgColorClass="bg-red-100 dark:bg-red-500" className="mr-4" />
          </InfoCard>
        </Link>

        {/* Available Casual Jobs Card */}
        <Link to="/app/casual-jobs" className="block rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500">
          <InfoCard title="Available Casual Jobs" value={metrics.availableJobs || 0}>
            <RoundIcon icon={HeartIcon} iconColorClass="text-pink-500 dark:text-pink-100" bgColorClass="bg-pink-100 dark:bg-pink-500" className="mr-4" />
          </InfoCard>
        </Link>
      </div>

      {/* Recent Orders Table */}
      <PageTitle>Recent Orders</PageTitle>
      <TableContainer className="dkut-table">
        <Table>
          <TableHeader>
            <tr>
              <TableCell>Order ID</TableCell>
              <TableCell>Customer Name</TableCell>
              <TableCell>Produce</TableCell>
              <TableCell>Quantity</TableCell>
              <TableCell>Amount</TableCell>
              <TableCell>Payment</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Date</TableCell>
              <TableCell>Action</TableCell>
            </tr>
          </TableHeader>
          <TableBody>
            {ordersData.map((order, i) => (
              <TableRow key={i}>
                <TableCell>
                  <span className="text-sm font-semibold">{order.id}</span>
                </TableCell>
                <TableCell>
                  <span className="text-sm">{order.customer}</span>
                </TableCell>
                <TableCell>
                  <span className="text-sm">{order.produce}</span>
                </TableCell>
                <TableCell>
                  <span className="text-sm">{order.quantity}</span>
                </TableCell>
                <TableCell>
                  <span className="text-sm font-semibold">{order.amount}</span>
                </TableCell>
                <TableCell>
                      <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">{order.paymentMethod === 'MPESA' ? 'M-Pesa' : 'Cash on delivery'} · {order.paymentStatus}</span>
                      {order.receiptNumber && <span className="block text-xs text-gray-500">Receipt {order.receiptNumber}</span>}
                      {order.paymentMethod === 'MPESA' && order.phoneLast4 && <span className="block text-xs text-gray-500">Phone ending {order.phoneLast4}</span>}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={{
                    pending: 'Pending',
                    confirmed: 'Confirmed',
                    processing: 'Processing',
                    out_for_delivery: 'Out for Delivery',
                    delivered: 'Delivered',
                    cancelled: 'Cancelled',
                    success: 'Delivered',
                  }[order.status] || order.status} />
                </TableCell>
                <TableCell>
                  <span className="text-sm">{order.date}</span>
                </TableCell>
                <TableCell>
                  {String(order.status).toUpperCase() === 'CONFIRMED' ? (
                    <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800 dark:bg-green-900/30 dark:text-green-300">Confirmed</span>
                  ) : String(order.status).toUpperCase() === 'CANCELLED' ? null : order.paymentMethod === 'MPESA' && ['PAID', 'SUCCESS'].includes(String(order.paymentStatus).toUpperCase()) ? (
                    <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800 dark:bg-green-900/30 dark:text-green-300">Paid · auto-confirmed</span>
                  ) : String(order.status).toUpperCase() === 'PENDING' && order.paymentMethod === 'MPESA' ? (
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">{String(order.paymentStatus).toUpperCase() === 'FAILED' ? 'M-Pesa failed · retry available' : 'Awaiting M-Pesa payment'}</span>
                  ) : (
                    <button type="button" disabled={confirmingId === order.id} onClick={() => confirmOrder(order.id)} className="rounded-lg bg-primary-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">
                      {confirmingId === order.id ? 'Confirming...' : 'Confirm Order'}
                    </button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <TableFooter>
          <Pagination
            totalResults={totalOrders}
            resultsPerPage={ordersPerPage}
            label="Recent Orders navigation"
            onChange={onOrdersPageChange}
          />
        </TableFooter>
      </TableContainer>

      {/* Available Produce Table */}
      <PageTitle className="mt-8">Available Produce</PageTitle>
      <TableContainer className="dkut-table">
        <Table>
          <TableHeader>
            <tr>
              <TableCell>Produce Name</TableCell>
              <TableCell>Category</TableCell>
              <TableCell>Quantity Available</TableCell>
              <TableCell>Price</TableCell>
              <TableCell>Stock Status</TableCell>
            </tr>
          </TableHeader>
          <TableBody>
            {produceData.map((item, i) => (
              <TableRow key={i}>
                <TableCell>
                  <span className="text-sm font-semibold">{item.name}</span>
                </TableCell>
                <TableCell>
                  <span className="text-sm">{item.category}</span>
                </TableCell>
                <TableCell>
                  <span className="text-sm">{item.quantity}</span>
                </TableCell>
                <TableCell>
                  <span className="text-sm font-semibold">{item.price}</span>
                </TableCell>
                <TableCell>
                  <StatusBadge status={item.status} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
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
    const produceQuery = new URLSearchParams({ limit: search ? '50' : '8', page: '1' })
    const jobsQuery = new URLSearchParams({ limit: search ? '50' : '3', page: '1' })
    if (search) {
      produceQuery.set('search', search)
      jobsQuery.set('search', search)
    }
    const [produceResult, jobsResult] = await Promise.allSettled([
      apiRequest(`/produce?${produceQuery.toString()}`, { signal }),
      apiRequest(`/jobs?${jobsQuery.toString()}`, { signal }),
    ])
    if (produceResult.status === 'fulfilled') {
      if (!signal?.aborted) {
        setCustomerProduce(produceResult.value.map((item) => ({
          ...item,
          quantity: `${item.quantityAvailable} ${item.unit}`,
          price: `KES ${Number(item.sellingPrice || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/${item.unit}`,
          image: item.imageUrl || getProduceImage(item.name),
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

  const normalizedSearch = debouncedSearch.toLowerCase()
  const filteredProduce = customerProduce.filter((item) =>
    (!selectedCategory || item.category === selectedCategory) &&
    `${item.name || ''} ${item.category || ''} ${item.description || ''}`.toLowerCase().includes(normalizedSearch)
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
      Math.max(1, Number(cartQuantities[item.id] || 1))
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
                    {sample?.image
                      ? <img src={sample.image} alt="" loading="lazy" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = getProduceImage(sample.name) }} />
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
                  <img src={item.image} alt={item.name} width="420" height="280" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = getProduceImage(item.name) }} />
                  <span className={`storefront-stock${Number(item.quantityAvailable) > 0 ? '' : ' is-out'}`}>{Number(item.quantityAvailable) > 0 ? 'In stock' : 'Out of stock'}</span>
                  <FavoriteButton produceId={item.id} name={item.name} />
                </div>
                <div className="storefront-product-card__body">
                  <p className="storefront-product-category">{item.category || 'Farm fresh'}</p>
                  <h3>{item.name}</h3>
                  <p className="storefront-product-meta">{item.quantityAvailable} {item.unit} available</p>
                  <strong>{formatMoney(item.sellingPrice)} <small>/ {item.unit}</small></strong>
                  <div className="storefront-product-actions">
                    <label className="sr-only" htmlFor={`quantity-${item.id}`}>Quantity of {item.name}</label>
                    <input
                      id={`quantity-${item.id}`}
                      type="number"
                      min="1"
                      max={Math.max(1, Number(item.quantityAvailable || 0))}
                      step="1"
                      value={cartQuantities[item.id] || 1}
                      disabled={Number(item.quantityAvailable) < 1}
                      onChange={(event) => setCartQuantities((current) => ({
                        ...current,
                        [item.id]: Math.max(1, Math.min(Number(item.quantityAvailable || 1), Number(event.target.value) || 1)),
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
            <img src={selectedProduct.image} alt={selectedProduct.name} width="640" height="420" decoding="async" />
            <p className="storefront-product-category">{selectedProduct.category || 'Farm fresh'}</p>
            <h2 id="product-dialog-title">{selectedProduct.name}</h2>
            <p>{selectedProduct.description || 'Fresh produce supplied by the DKUT farm community.'}</p>
            <p><strong>{formatMoney(selectedProduct.sellingPrice)} / {selectedProduct.unit}</strong> · {selectedProduct.quantityAvailable} {selectedProduct.unit} available</p>
            <button type="button" className="storefront-button" onClick={() => { addProduceToCart(selectedProduct); setSelectedProduct(null) }}>Add to cart</button>
          </section>
        </div>
      )}
    </div>
  )
}

export default Dashboard
