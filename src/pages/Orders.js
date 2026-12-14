import React, { useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useHistory, useLocation } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { apiRequest } from '../utils/api'
import StatusBadge from '../components/StatusBadge'
import ProduceImage from '../components/ProduceImage'
import { getDeliveryDestination } from '../constants/deliveryLocations'

const orderStatuses = [
  ['PENDING', 'Pending'],
  ['CONFIRMED', 'Confirmed'],
  ['PROCESSING', 'Processing'],
  ['OUT_FOR_DELIVERY', 'Out for Delivery'],
  ['DELIVERED', 'Delivered'],
  ['CANCELLED', 'Cancelled'],
]

const orderStatusLabels = orderStatuses.reduce((labels, [value, label]) => ({ ...labels, [value]: label }), {})

function Orders() {
  const { user } = useAuth()
  return user?.role === 'Customer' ? <CustomerOrders /> : <AdminOrders />
}

function AdminOrders() {
  const { user } = useAuth()
  const history = useHistory()
  const location = useLocation()
  const query = new URLSearchParams(location.search)
  const [orders, setOrders] = useState([])
  const [statusFilter, setStatusFilter] = useState(query.get('status') || 'ALL')
  const [paymentFilter, setPaymentFilter] = useState(query.get('paymentStatus') || 'ALL')
  const [search, setSearch] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [dateOnlyFilter, setDateOnlyFilter] = useState(query.get('date') || '')
  const [attention, setAttention] = useState([])
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [success, setSuccess] = useState('')
  const [updatingId, setUpdatingId] = useState('')
  const [totalOrders, setTotalOrders] = useState(0)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [page, setPage] = useState(1)
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const loadOrders = async (page = 1, append = false) => {
    if (append) setIsLoadingMore(true)
    else setIsLoading(true)
    try {
      const requests = [apiRequest(`/orders?limit=100&page=${page}`)]
      if (page === 1) requests.push(apiRequest('/orders/attention/list'))
      const [orderPage, attentionRows] = await Promise.all(requests)
      setOrders((rows) => append ? [...rows, ...orderPage.items] : orderPage.items)
      setTotalOrders(orderPage.total)
      if (page === 1) setAttention(attentionRows)
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsLoading(false)
      setIsLoadingMore(false)
    }
  }

  useEffect(() => { loadOrders() }, [])

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const status = params.get('status') || 'ALL'
    const paymentStatus = params.get('paymentStatus') || 'ALL'
    setStatusFilter(status)
    setPaymentFilter(paymentStatus)
    setDateOnlyFilter(params.get('date') || '')
    const orderId = params.get('orderId')
    if (!orderId) {
      setSelectedOrder(null)
      return
    }
    let active = true
    setDetailLoading(true)
    apiRequest(`/orders/${orderId}`)
      .then((order) => { if (active) setSelectedOrder(order) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setDetailLoading(false) })
    return () => { active = false }
  }, [location.search])

  const updateDelivery = async (order, status) => {
    const actionLabel = status === 'OUT_FOR_DELIVERY' ? 'out for delivery' : 'delivered'
    if (!window.confirm(`Mark order #${order.orderNumber || order.id} ${actionLabel}?`)) return
    const cashOnDelivery = order.paymentMethod === 'CASH_ON_DELIVERY'
    const cashCollected = status === 'DELIVERED' && cashOnDelivery
      ? window.confirm('Confirm that cash was collected for this order.')
      : false
    if (status === 'DELIVERED' && cashOnDelivery && !cashCollected) return
    const note = window.prompt('Optional delivery note:') || ''
    setUpdatingId(order.id)
    setError('')
    setSuccess('')
    try {
      const result = await apiRequest(`/orders/${order.id}/delivery`, {
        method: 'PATCH',
        body: JSON.stringify({ status, cashCollected, note }),
      })
      setSuccess(result.message)
      await loadOrders(1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setUpdatingId('')
    }
  }

  const cancelOrder = async (order) => {
    if (!window.confirm(`Cancel order #${order.orderNumber || order.id}?`)) return
    const note = window.prompt('Optional cancellation note:') || ''
    setUpdatingId(order.id)
    setError('')
    setSuccess('')
    try {
      const result = await apiRequest(`/orders/${order.id}/admin-cancel`, { method: 'PATCH', body: JSON.stringify({ note }) })
      setSuccess(result.message)
      await loadOrders(1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setUpdatingId('')
    }
  }

  const recheckPayment = async (order) => {
    setUpdatingId(order.id)
    setError('')
    setSuccess('')
    try {
      const result = await apiRequest(`/payments/admin/orders/${order.id}/recheck`, { method: 'POST' })
      setSuccess(result.message || `Payment check returned ${result.status}.`)
      await loadOrders(1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setUpdatingId('')
    }
  }

  const overridePayment = async (order) => {
    const reason = window.prompt('Reason for manually verifying this payment (required):')
    if (!reason || reason.trim().length < 5) return
    setUpdatingId(order.id)
    setError('')
    setSuccess('')
    try {
      const result = await apiRequest(`/payments/admin/orders/${order.id}/payment-override`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      })
      setSuccess(result.message)
      await loadOrders(1)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setUpdatingId('')
    }
  }

  const filteredOrders = orders.filter((order) => {
    const status = String(order.status || '').toUpperCase()
    const paymentStatus = String(order.paymentStatus || order.paymentRecordStatus || 'PENDING').toUpperCase()
    const statusMatches = statusFilter === 'ALL' || status === statusFilter
    const paymentMatches = paymentFilter === 'ALL' || (paymentFilter === 'PENDING' ? !['PAID', 'SUCCESS'].includes(paymentStatus) : ['PAID', 'SUCCESS'].includes(paymentStatus))
    const queryText = `${order.orderNumber || order.id} ${order.customerName || ''}`.toLowerCase()
    const searchMatches = !search.trim() || queryText.includes(search.trim().toLowerCase())
    const created = new Date(order.createdAt)
    const fromMatches = !fromDate || created >= new Date(`${fromDate}T00:00:00`)
    const toMatches = !toDate || created < new Date(`${toDate}T23:59:59.999`)
    const onlyTodayMatches = dateOnlyFilter !== 'today' || created >= new Date(new Date().setHours(0, 0, 0, 0))
    return statusMatches && paymentMatches && searchMatches && fromMatches && toMatches && onlyTodayMatches
  })
  const pageSize = 10
  const pageCount = Math.max(1, Math.ceil(filteredOrders.length / pageSize))
  const visibleOrders = filteredOrders.slice((page - 1) * pageSize, page * pageSize)

  const closeDetails = () => history.push(`/app/orders${location.search.replace(/([?&])orderId=[^&]*/g, '$1').replace(/[?&]$/, '')}`)

  const actionsFor = (order) => {
    const status = String(order.status || '').toUpperCase()
    const paid = ['PAID', 'SUCCESS'].includes(String(order.paymentStatus || order.paymentRecordStatus).toUpperCase())
    const canDeliver = ['CONFIRMED', 'PROCESSING'].includes(status) && (paid || order.paymentMethod === 'CASH_ON_DELIVERY')
    return (
      <>
        {canDeliver && <button type="button" disabled={updatingId === order.id} onClick={() => updateDelivery(order, 'OUT_FOR_DELIVERY')} className="rounded-lg bg-primary-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Mark Out for Delivery</button>}
        {status === 'OUT_FOR_DELIVERY' && <button type="button" disabled={updatingId === order.id} onClick={() => updateDelivery(order, 'DELIVERED')} className="rounded-lg bg-green-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">Mark Delivered</button>}
        {user?.role === 'Administrator' && status !== 'CANCELLED' && status !== 'DELIVERED' && <button type="button" disabled={updatingId === order.id} onClick={() => cancelOrder(order)} className="rounded-lg border border-red-300 px-3 py-2 text-xs font-bold text-red-700 dark:border-red-800 dark:text-red-300">Cancel</button>}
        {user?.role === 'Administrator' && !paid && !['FAILED', 'REFUND_PENDING', 'REFUNDED'].includes(String(order.paymentStatus || order.paymentRecordStatus).toUpperCase()) && order.hasCheckoutRequestId && <button type="button" disabled={updatingId === order.id} onClick={() => recheckPayment(order)} className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-bold text-amber-800 dark:border-amber-700 dark:text-amber-200">Re-check payment</button>}
        {user?.role === 'Administrator' && !paid && status !== 'CANCELLED' && <button type="button" disabled={updatingId === order.id} onClick={() => overridePayment(order)} className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-bold text-gray-700 dark:border-gray-600 dark:text-gray-200">Payment exception</button>}
      </>
    )
  }

  return (
    <>
      <PageTitle>Orders & Delivery</PageTitle>
      {error && <div className="dkut-alert mb-5 border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{error}</div>}
      {success && <div className="mb-5 rounded-lg bg-green-600 px-4 py-3 text-sm text-white" role="status">{success}</div>}
      {attention.length > 0 && (
        <div className="mb-5 rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800 dark:border-orange-800 dark:bg-orange-900/20 dark:text-orange-200">
          {attention.length} order(s) need attention: disputes, refund_pending, or stuck out-for-delivery.
        </div>
      )}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <label className="sr-only" htmlFor="orders-search">Search order number or customer</label>
        <input id="orders-search" className="dkut-field px-3 py-2 text-sm" placeholder="Search order or customer" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
        <label className="sr-only" htmlFor="orders-status-filter">Filter by delivery status</label>
        <select id="orders-status-filter" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1) }} className="dkut-field px-3 py-2 text-sm">
          <option value="ALL">All delivery statuses</option>
          {orderStatuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <label className="sr-only" htmlFor="orders-payment-filter">Filter by payment status</label>
        <select id="orders-payment-filter" value={paymentFilter} onChange={(event) => { setPaymentFilter(event.target.value); setPage(1) }} className="dkut-field px-3 py-2 text-sm"><option value="ALL">All payments</option><option value="PENDING">Awaiting payment</option><option value="PAID">Paid</option></select>
        <label className="sr-only" htmlFor="orders-from">From date</label><input id="orders-from" type="date" className="dkut-field px-3 py-2 text-sm" value={fromDate} onChange={(event) => { setFromDate(event.target.value); setPage(1) }} />
        <label className="sr-only" htmlFor="orders-to">To date</label><input id="orders-to" type="date" className="dkut-field px-3 py-2 text-sm" value={toDate} onChange={(event) => { setToDate(event.target.value); setPage(1) }} />
      </div>
      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2" role="status">{[1, 2, 3, 4].map((item) => <div key={item} className="h-28 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-700" />)}</div>
      ) : filteredOrders.length === 0 ? (
        <div className="dkut-empty">
          <p className="font-semibold text-gray-800 dark:text-gray-100">{orders.length ? 'No matching orders' : 'No orders yet'}</p>
          <p className="mt-1 text-sm text-gray-500">{orders.length ? 'Adjust the search or filters to see other orders.' : 'Orders will appear here when customers place them.'}</p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-primary-100 bg-white dark:border-gray-700 dark:bg-gray-800 md:block">
            <table className="w-full table-fixed text-left">
              <thead className="bg-primary-50 text-xs uppercase tracking-wide text-gray-600 dark:bg-gray-700 dark:text-gray-200"><tr><th className="px-3 py-3">Order / customer</th><th className="px-3 py-3">Total</th><th className="px-3 py-3">Payment</th><th className="px-3 py-3">Delivery</th><th className="px-3 py-3">Actions</th></tr></thead>
              <tbody>{visibleOrders.map((order) => {
                const paid = ['PAID', 'SUCCESS'].includes(String(order.paymentStatus || order.paymentRecordStatus).toUpperCase())
                return <tr key={order.id} className="border-t border-gray-100 align-top dark:border-gray-700">
                  <td className="break-words px-3 py-4"><button type="button" className="font-bold text-primary-800 hover:underline dark:text-primary-200" onClick={() => history.push(`/app/orders?orderId=${order.id}`)}>#{order.orderNumber || order.id.slice(-8).toUpperCase()}</button><span className="block text-sm text-gray-600 dark:text-gray-300">{order.customerName || 'Customer'}</span><span className="text-xs text-gray-500">{new Date(order.createdAt).toLocaleDateString()}</span><span className="mt-1 block text-xs text-gray-600 dark:text-gray-300">{getDeliveryDestination(order)}</span></td>
                  <td className="px-3 py-4 text-sm font-bold">KES {Number(order.totalAmount || 0).toLocaleString('en-KE')}</td>
                  <td className="break-words px-3 py-4 text-xs">{paid ? <span className="font-bold text-green-700 dark:text-green-300">Paid ({order.paymentMethod === 'MPESA' ? 'M-Pesa' : 'cash'})</span> : <span className="font-bold text-amber-700 dark:text-amber-300">{String(order.paymentStatus).toUpperCase() === 'FAILED' ? 'Payment failed · retryable' : 'Awaiting payment'}</span>}{order.paymentReceiptNumber && <span className="block text-gray-500">Receipt {order.paymentReceiptNumber}</span>}{order.paymentMethod === 'MPESA' && order.paymentPhoneLast4 && <span className="block text-gray-500">····{order.paymentPhoneLast4}</span>}</td>
                  <td className="px-3 py-4"><StatusBadge status={orderStatusLabels[order.status] || order.status} /></td>
                  <td className="px-3 py-4"><div className="flex flex-wrap gap-2">{actionsFor(order)}</div></td>
                </tr>
              })}</tbody>
            </table>
          </div>
          <div className="grid gap-3 md:hidden">{visibleOrders.map((order) => {
            const paid = ['PAID', 'SUCCESS'].includes(String(order.paymentStatus || order.paymentRecordStatus).toUpperCase())
            return <article key={order.id} className="dkut-panel min-w-0 p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><button type="button" className="font-bold text-primary-800 hover:underline dark:text-primary-200" onClick={() => history.push(`/app/orders?orderId=${order.id}`)}>#{order.orderNumber || order.id.slice(-8).toUpperCase()}</button><p className="truncate text-sm text-gray-600 dark:text-gray-300">{order.customerName || 'Customer'}</p><p className="mt-1 text-xs text-gray-600 dark:text-gray-300">{getDeliveryDestination(order)}</p></div><strong className="shrink-0 text-sm">KES {Number(order.totalAmount || 0).toLocaleString('en-KE')}</strong></div>
              <div className="mt-3 flex flex-wrap gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${paid ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'}`}>{paid ? `Paid (${order.paymentMethod === 'MPESA' ? 'M-Pesa' : 'cash'})` : 'Awaiting payment'}</span><StatusBadge status={orderStatusLabels[order.status] || order.status} /></div>
              {order.paymentReceiptNumber && <p className="mt-2 text-xs text-gray-500">Receipt {order.paymentReceiptNumber}</p>}
              {order.paymentMethod === 'MPESA' && order.paymentPhoneLast4 && <p className="text-xs text-gray-500">Phone ····{order.paymentPhoneLast4}</p>}
              <div className="mt-3 flex flex-wrap gap-2">{actionsFor(order)}</div>
            </article>
          })}</div>
        </>
      )}
      {!isLoading && filteredOrders.length > 0 && <div className="mt-5 flex items-center justify-between gap-3">
        <p className="text-xs text-gray-500">Page {page} of {pageCount} · {filteredOrders.length} loaded result(s)</p>
        <div className="flex gap-2">
          <button type="button" disabled={page <= 1} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
          <button type="button" disabled={page >= pageCount} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</button>
          {orders.length < totalOrders && <button type="button" disabled={isLoadingMore} className="rounded-lg border px-3 py-2 text-sm font-semibold" onClick={() => loadOrders(Math.floor(orders.length / 100) + 1, true)}>{isLoadingMore ? 'Loading…' : 'Load more'}</button>}
        </div>
      </div>}
      {(selectedOrder || detailLoading) && <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/60 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDetails() }}>
        <section className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-gray-800 sm:p-7" role="dialog" aria-modal="true" aria-labelledby="order-detail-title">
          <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-primary-700 dark:text-primary-300">Order details</p><h2 id="order-detail-title" className="mt-1 text-xl font-bold">#{selectedOrder?.orderNumber || selectedOrder?.id?.slice(-8).toUpperCase() || query.get('orderId')?.slice(-8).toUpperCase()}</h2></div><button type="button" className="rounded-lg border px-3 py-1.5 text-sm" onClick={closeDetails} aria-label="Close order details">Close</button></div>
          {detailLoading ? <p className="py-8 text-sm text-gray-500" role="status">Loading order details…</p> : <>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div><p className="text-xs font-bold uppercase text-gray-500">Customer</p><p className="mt-1 font-semibold">{selectedOrder.customerName || 'Customer'}</p><p className="text-sm text-gray-600 dark:text-gray-300">{getDeliveryDestination(selectedOrder) || 'No delivery address provided'}</p></div>
              <div><p className="text-xs font-bold uppercase text-gray-500">Payment</p><p className="mt-1 font-semibold">{selectedOrder.paymentMethod === 'MPESA' ? 'M-Pesa' : 'Cash on delivery'} · {selectedOrder.paymentStatus}</p>{selectedOrder.payment?.receiptNumber && <p className="text-sm">Receipt {selectedOrder.payment.receiptNumber}</p>}{selectedOrder.payment?.phoneLast4 && <p className="text-sm text-gray-500">Phone ····{selectedOrder.payment.phoneLast4}</p>}</div>
            </div>
            <h3 className="mt-5 font-bold">Items</h3><ul className="mt-2 divide-y divide-gray-100 dark:divide-gray-700">{(selectedOrder.items || []).map((item, index) => <li key={`${selectedOrder.id}-${index}`} className="flex items-center justify-between gap-3 py-2 text-sm"><span className="flex min-w-0 items-center gap-3"><ProduceImage produce={item} alt={item.produceName} className="h-12 w-16 shrink-0 rounded" aspectRatio="4 / 3" /><span className="min-w-0">{item.produceName} × {item.quantityKg} {item.unit}</span></span><span className="shrink-0 font-semibold">KES {Number(item.subtotal || 0).toLocaleString('en-KE')}</span></li>)}</ul>
            <h3 className="mt-5 font-bold">Order timeline</h3><ol className="mt-2 space-y-3">{(selectedOrder.statusHistory || []).map((entry, index) => <li key={`${entry.status}-${index}`} className="border-l-2 border-primary-300 pl-3"><p className="text-sm font-semibold">{orderStatusLabels[entry.status] || entry.status}</p><p className="text-xs text-gray-500">{new Date(entry.changedAt).toLocaleString()} · {entry.changedBy || 'system'}</p>{entry.note && <p className="text-xs text-gray-600 dark:text-gray-300">{entry.note}</p>}</li>)}</ol>
            <div className="mt-5 flex flex-wrap gap-2">{actionsFor(selectedOrder)}</div>
          </>}
        </section>
      </div>}
    </>
  )
}

function CustomerOrders() {
  const location = useLocation()
  const [orders, setOrders] = useState([])
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [actionId, setActionId] = useState('')
  const [actionSuccess, setActionSuccess] = useState('')
  const [totalOrders, setTotalOrders] = useState(0)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const refreshActive = useRef(false)
  const confirmation = location.state?.confirmation

  useEffect(() => {
    const loadOrders = async () => {
      if (refreshActive.current || document.visibilityState === 'hidden') return
      refreshActive.current = true
      try {
        const page = await apiRequest('/orders/my?limit=50&page=1')
        setOrders((current) => {
          const currentById = new Map(current.map((order) => [order.id, order]))
          return page.items.map((order) => ({ ...currentById.get(order.id), ...order }))
        })
        setTotalOrders(page.total)
      } catch (requestError) {
        setError(requestError.message)
      } finally {
        refreshActive.current = false
        setIsLoading(false)
      }
    }
    loadOrders()
    const interval = window.setInterval(loadOrders, 30000)
    const refreshOnFocus = () => {
      if (document.visibilityState === 'visible') loadOrders()
    }
    document.addEventListener('visibilitychange', refreshOnFocus)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshOnFocus)
    }
  }, [])

  const loadMoreOrders = async () => {
    setIsLoadingMore(true)
    setError('')
    try {
      const pageNumber = Math.floor(orders.length / 50) + 1
      const page = await apiRequest(`/orders/my?limit=50&page=${pageNumber}`)
      setOrders((current) => [...current, ...page.items])
      setTotalOrders(page.total)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsLoadingMore(false)
    }
  }

  const runOrderAction = async (orderId, action) => {
    setActionId(orderId)
    setError('')
    setActionSuccess('')
    try {
      const result = await apiRequest(`/orders/${orderId}/${action}`, { method: 'PATCH', body: action === 'problem' ? JSON.stringify({ note: 'Customer reported a problem' }) : undefined })
      setActionSuccess(result.message)
      if (action === 'cancel') setOrders((rows) => rows.map((order) => order.id === orderId ? { ...order, status: 'CANCELLED', paymentStatus: result.order?.paymentStatus || order.paymentStatus } : order))
      if (action === 'received') setOrders((rows) => rows.map((order) => order.id === orderId ? { ...order, status: 'DELIVERED' } : order))
      if (action === 'problem') setOrders((rows) => rows.map((order) => order.id === orderId ? { ...order, problemReported: true } : order))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setActionId('')
    }
  }

  return (
    <>
      <PageTitle>My Orders</PageTitle>
      {confirmation && (
        <div className="mb-6 rounded-lg bg-green-600 px-5 py-4 text-sm text-white shadow-md" role="status">
          <p className="font-semibold">Your order has been received successfully!</p>
          <p className="mt-1 text-gray-200">{confirmation}</p>
        </div>
      )}
      {!isLoading && orders.length < totalOrders && (
        <button type="button" className="mt-5 rounded-lg border px-4 py-2 text-sm font-semibold text-primary-700 dark:text-primary-300" disabled={isLoadingMore} onClick={loadMoreOrders}>
          {isLoadingMore ? 'Loading…' : 'Load more orders'}
        </button>
      )}
      {actionSuccess && <div className="mb-5 rounded-lg bg-green-600 px-4 py-3 text-sm text-white" role="status">{actionSuccess}</div>}
      {error && <div className="dkut-alert mb-5 border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{error}</div>}
      {isLoading ? (
        <div className="dkut-empty" role="status">Loading your orders...</div>
      ) : orders.length === 0 ? (
        <div className="dkut-empty">
          <p className="font-semibold text-gray-800 dark:text-gray-100">You have no orders yet</p>
          <p className="mt-1 text-sm text-gray-500">Browse fresh produce to place your first order.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => (
            <article key={order.id} className="dkut-panel p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-gray-100 pb-4 dark:border-gray-700">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Order</p>
                  <h2 className="mt-1 text-lg font-bold text-gray-900 dark:text-gray-100">#{order.id}</h2>
                  <p className="mt-1 text-xs text-gray-500">{new Date(order.createdAt).toLocaleString()}</p>
                </div>
                <div className="text-right">
                  <StatusBadge status={orderStatusLabels[order.status] || order.status} />
                  <p className="mt-2 text-lg font-bold text-primary-700 dark:text-primary-300">KES {order.totalAmount}</p>
                </div>
              </div>
              <div className="grid gap-4 pt-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="font-semibold text-gray-700 dark:text-gray-200">Delivery address</p>
                  <p className="mt-1 text-gray-500 dark:text-gray-400">{getDeliveryDestination(order)}</p>
                </div>
                <div>
                  <p className="font-semibold text-gray-700 dark:text-gray-200">Payment</p>
                  <p className="mt-1 text-gray-500 dark:text-gray-400">{order.paymentMethod === 'CASH_ON_DELIVERY' ? 'Cash on delivery' : order.paymentMethod}</p>
                  <p className="mt-1 text-gray-500 dark:text-gray-400">Status: {order.paymentStatus || order.payment?.paymentStatus || 'PENDING'}</p>
                  {(order.payment?.receiptNumber || order.paymentReceiptNumber) && <p className="mt-1 text-gray-500 dark:text-gray-400">M-Pesa receipt: {order.payment?.receiptNumber || order.paymentReceiptNumber}</p>}
                  {(order.payment?.phoneLast4 || order.paymentPhoneLast4) && <p className="mt-1 text-gray-500 dark:text-gray-400">Phone ending {order.payment?.phoneLast4 || order.paymentPhoneLast4}</p>}
                </div>
              </div>
              <div className="mt-4 border-t border-gray-100 pt-4 dark:border-gray-700">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Items</p>
                <ul className="space-y-2">
                  {(order.items || []).map((item, index) => (
                    <li key={`${order.id}-${index}`} className="flex justify-between gap-4 text-sm">
                      <span className="flex min-w-0 items-center gap-2 text-gray-700 dark:text-gray-200"><ProduceImage produce={item} alt={item.produceName} className="h-10 w-14 shrink-0 rounded" aspectRatio="4 / 3" />{item.produceName} × {item.quantityKg} {item.unit}</span>
                      <span className="font-semibold text-gray-800 dark:text-gray-100">KES {item.subtotal}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {Array.isArray(order.statusHistory) && order.statusHistory.length > 0 && (
                <div className="mt-5 border-t border-gray-100 pt-4 dark:border-gray-700">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500">Status timeline</p>
                  <ol className="space-y-2">
                    {order.statusHistory.map((entry, index) => (
                      <li key={`${entry.status}-${index}`} className="flex items-center justify-between gap-3 text-sm">
                        <span className="font-medium text-gray-700 dark:text-gray-200">{orderStatusLabels[entry.status] || entry.status}</span>
                        <span className="text-xs text-gray-500">{new Date(entry.changedAt).toLocaleString()}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              <div className="mt-5 flex flex-wrap gap-3">
                {['PENDING', 'CONFIRMED'].includes(String(order.status).toUpperCase()) && (
                  <button type="button" disabled={actionId === order.id} onClick={() => runOrderAction(order.id, 'cancel')} className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-900/20">
                    {actionId === order.id ? 'Cancelling...' : 'Cancel Order'}
                  </button>
                )}
                {String(order.status).toUpperCase() === 'OUT_FOR_DELIVERY' && (
                  <>
                    <button type="button" disabled={actionId === order.id} onClick={() => runOrderAction(order.id, 'received')} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-60">
                      I Received My Order
                    </button>
                    <button type="button" disabled={actionId === order.id || order.problemReported} onClick={() => runOrderAction(order.id, 'problem')} className="rounded-lg border border-orange-300 px-4 py-2 text-sm font-semibold text-orange-700 hover:bg-orange-50 dark:border-orange-800 dark:text-orange-300 disabled:opacity-60">
                      {order.problemReported ? 'Problem Reported' : 'Report a Problem'}
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  )
}

export default Orders
