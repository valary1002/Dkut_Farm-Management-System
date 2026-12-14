import React, { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { apiRequest } from '../utils/api'

function Payments() {
  const [payments, setPayments] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const pageSize = 50
  const loadPayments = useCallback(async () => {
    setLoading(true)
    try {
      const result = await apiRequest(`/payments?page=${page}&limit=${pageSize}`, { noCache: true })
      setPayments(result.items || [])
      setTotal(Number(result.total || 0))
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [page, pageSize])
  useEffect(() => { loadPayments() }, [loadPayments])

  return (
    <>
      <PageTitle>Payments Management</PageTitle>
      {error && <p className="mb-4 text-red-600" role="alert">{error} <button type="button" className="font-bold underline" onClick={loadPayments}>Retry</button></p>}
      {loading ? <div className="grid gap-3 sm:grid-cols-2" role="status">{[1, 2, 3].map((item) => <div key={item} className="h-24 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-700" />)}</div> : payments.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {payments.map((payment) => <article key={payment.id} className="dkut-panel min-w-0 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="truncate text-xs text-gray-500">Payment #{payment.id.slice(-8)}</p><Link to={`/app/orders?orderId=${payment.orderId}`} className="mt-1 inline-block font-bold text-primary-800 hover:underline dark:text-primary-200">Order #{String(payment.orderId).slice(-8)}</Link></div>
              <span className="rounded-full bg-primary-50 px-2.5 py-1 text-xs font-bold text-primary-800 dark:bg-gray-700 dark:text-primary-200">{payment.status}</span>
            </div>
            <p className="mt-3 text-lg font-bold">KES {Number(payment.amount || 0).toLocaleString('en-KE')}</p>
            <p className="text-sm text-gray-600 dark:text-gray-300">{payment.paymentMethod === 'CASH_ON_DELIVERY' ? 'Cash on delivery' : 'M-Pesa'}</p>
            {payment.receiptNumber && <p className="mt-2 text-xs text-gray-500">Receipt {payment.receiptNumber}</p>}
            {payment.phoneLast4 && <p className="text-xs text-gray-500">Phone ····{payment.phoneLast4}</p>}
            {payment.providerResultDescription && <p className="mt-2 text-xs text-gray-500">{payment.providerResultDescription}</p>}
          </article>)}
        </div>
      ) : <div className="dkut-empty">No payment records yet.</div>}
      {!loading && total > pageSize && <nav className="mt-5 flex items-center justify-between gap-3" aria-label="Payment pages"><button type="button" className="semantic-button semantic-button--outline" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><span className="text-sm text-t-muted">Page {page} of {Math.ceil(total / pageSize)} · {total} payments</span><button type="button" className="semantic-button semantic-button--outline" disabled={page >= Math.ceil(total / pageSize)} onClick={() => setPage((value) => value + 1)}>Next</button></nav>}
    </>
  )
}

export default Payments
