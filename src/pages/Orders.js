import React, { useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useLocation } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { apiRequest } from '../utils/api'
import StatusBadge from '../components/StatusBadge'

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
  const [orders, setOrders] = useState([])
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [attention, setAttention] = useState([])
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [confirmingId, setConfirmingId] = useState('')
  const [success, setSuccess] = useState('')
  const [staffUpdatingId, setStaffUpdatingId] = useState('')
  const [totalOrders, setTotalOrders] = useState(0)
  const [isLoadingMore, setIsLoadingMore] = useState(false)

  const loadOrders = async (page = 1, append = false) => {
    if (append) setIsLoadingMore(true)
    else setIsLoading(true)
    try {
      const requests = [apiRequest(`/orders?limit=50&page=${page}`)]
      if (page === 1) requests.push(apiRequest('/orders/attention/list'))
      const [orderPage, attentionRows] = await Promise.all(requests)
      setOrders((rows) => append ? [...rows, ...orderPage.items] : orderPage.items)
      setTotalOrders(orderPage.total)
      if (page === 1) setAttention(attentionRows)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsLoading(false)
      setIsLoadingMore(false)
    }
  }

  useEffect(() => { loadOrders() }, [])

  const confirmOrder = async (id) => {
    setConfirmingId(id)
    setError('')
    setSuccess('')
    try {
      await apiRequest(`/orders/${id}/confirm`, { method: 'PATCH' })
      setOrders((rows) => rows.map((order) => order.id === id
        ? { ...order, status: 'CONFIRMED', paymentStatus: 'PAID', confirmedAt: new Date().toISOString() }
        : order))
      setSuccess('Order confirmed and added to Total Sales.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setConfirmingId('')
    }
  }

  const markStatus = async (id, status) => {
    setStaffUpdatingId(id)
    setError('')
    setSuccess('')
    try {
      await apiRequest(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, note: 'Updated by staff dashboard' }) })
      setOrders((rows) => rows.map((order) => order.id === id ? { ...order, status } : order))
      setSuccess(`Order status changed to ${status}.`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setStaffUpdatingId('')
    }
  }
  return (
    <>
      <PageTitle>Orders Management</PageTitle>
      {error && <div className="dkut-alert mb-5 border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{error}</div>}
      {success && <div className="mb-5 rounded-lg bg-green-600 px-4 py-3 text-sm text-white" role="status">{success}</div>}
      {attention.length > 0 && (
        <div className="mb-5 rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800 dark:border-orange-800 dark:bg-orange-900/20 dark:text-orange-200">
          {attention.length} order(s) need attention: disputes, refund_pending, or stuck out-for-delivery.
        </div>
      )}
      <div className="mb-4 flex items-center gap-3">
        <label className="text-sm font-semibold">Filter status</label>
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="dkut-field px-3 py-2 text-sm">
          <option value="ALL">All</option>
          {orderStatuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {isLoading ? (
        <div className="dkut-empty" role="status">Loading orders...</div>
      ) : orders.length === 0 ? (
        <div className="dkut-empty">
          <p className="font-semibold text-gray-800 dark:text-gray-100">No orders yet</p>
          <p className="mt-1 text-sm text-gray-500">Orders will appear here when customers place them.</p>
        </div>
      ) : (
        <>
          <div className="dkut-table">
            <table className="w-full min-w-[680px]">
              <thead><tr className="text-left"><th className="px-5 py-4">Order</th><th className="px-5 py-4">Customer</th><th className="px-5 py-4">Total</th><th className="px-5 py-4">Payment</th><th className="px-5 py-4">Status</th><th className="px-5 py-4">Action</th></tr></thead>
              <tbody>{orders.filter((order) => statusFilter === 'ALL' || String(order.status).toUpperCase() === statusFilter).map((order) => <tr key={order.id}>
                <td className="px-5 py-4 text-sm font-semibold text-gray-800 dark:text-gray-100">#{order.id}</td>
                <td className="px-5 py-4 text-sm">{order.customerName}</td>
                <td className="px-5 py-4 text-sm font-semibold">KES {Number(order.totalAmount).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td className="px-5 py-4 text-sm">
                  <span>{order.paymentMethod === 'MPESA' ? 'M-Pesa' : 'Cash on delivery'} · {order.paymentStatus || order.paymentRecordStatus || 'PENDING'}</span>
                  {order.paymentReceiptNumber && <small className="block text-gray-500">Receipt {order.paymentReceiptNumber}</small>}
                  {order.paymentMethod === 'MPESA' && order.paymentPhoneLast4 && <small className="block text-gray-500">Phone ending {order.paymentPhoneLast4}</small>}
                </td>
                <td className="px-5 py-4"><StatusBadge status={orderStatusLabels[order.status] || order.status} /></td>
                <td className="px-5 py-4">
                {String(order.status).toUpperCase() === 'CONFIRMED' ? (
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full bg-green-100 px-3 py-2 text-xs font-bold text-green-800 dark:bg-green-900/30 dark:text-green-300">Confirmed</span>
                    <button type="button" disabled={staffUpdatingId === order.id} onClick={() => markStatus(order.id, 'PROCESSING')} className="rounded-lg bg-purple-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">
                      Mark Processing
                    </button>
                  </div>
                ) : String(order.status).toUpperCase() === 'PROCESSING' ? (
                  <button type="button" disabled={staffUpdatingId === order.id} onClick={() => markStatus(order.id, 'OUT_FOR_DELIVERY')} className="rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">
                    Mark Out for Delivery
                  </button>
                ) : String(order.status).toUpperCase() === 'OUT_FOR_DELIVERY' ? (
                  <button type="button" disabled={staffUpdatingId === order.id} onClick={() => markStatus(order.id, 'DELIVERED')} className="rounded-lg bg-green-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">
                    Mark Delivered
                  </button>
                ) : String(order.status).toUpperCase() === 'PENDING' && order.paymentMethod === 'MPESA' && ['PAID', 'SUCCESS'].includes(String(order.paymentStatus).toUpperCase()) ? (
                  <span className="rounded-full bg-green-100 px-3 py-2 text-xs font-bold text-green-800 dark:bg-green-900/30 dark:text-green-300">Paid · auto-confirmed</span>
                ) : String(order.status).toUpperCase() === 'PENDING' && order.paymentMethod === 'MPESA' ? (
                  <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">{String(order.paymentStatus).toUpperCase() === 'FAILED' ? 'M-Pesa payment failed · customer can retry' : 'Awaiting M-Pesa payment'}</span>
                ) : String(order.status).toUpperCase() === 'PENDING' ? (
                  <button type="button" disabled={confirmingId === order.id} onClick={() => confirmOrder(order.id)} className="rounded-lg bg-primary-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">
                    {confirmingId === order.id ? 'Confirming...' : 'Confirm Order'}
                  </button>
                ) : null}
                {success && <div className="mb-5 rounded-lg bg-green-600 px-4 py-3 text-sm text-white" role="status">{success}</div>}
                </td>
              </tr>)}</tbody>
            </table>
          </div>
          {orders.length < totalOrders && (
            <button type="button" className="mt-4 rounded-lg border px-4 py-2 text-sm font-semibold" disabled={isLoadingMore} onClick={() => loadOrders(Math.floor(orders.length / 50) + 1, true)}>
              {isLoadingMore ? 'Loading…' : 'Load more orders'}
            </button>
          )}
        </>
      )}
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
                  <p className="mt-1 text-gray-500 dark:text-gray-400">{order.deliveryAddress}</p>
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
                      <span className="text-gray-700 dark:text-gray-200">{item.produceName} × {item.quantityKg} {item.unit}</span>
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
