import React, { useCallback, useEffect, useState } from 'react'
import PageTitle from '../components/Typography/PageTitle'
import { apiRequest } from '../utils/api'

function Customers() {
  const [customers, setCustomers] = useState([])
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [retryKey, setRetryKey] = useState(0)
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const pageSize = 50

  const loadCustomers = useCallback(async () => {
    setLoading(true)
    try {
      const query = new URLSearchParams({ page: String(page), limit: String(pageSize), search: search.trim() })
      const result = await apiRequest(`/users?${query}`, { noCache: true })
      const users = Array.isArray(result) ? result : result.items || []
      setCustomers(users)
      setTotal(Number(result.total || users.length))
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [page, search])

  useEffect(() => { loadCustomers() }, [loadCustomers, retryKey])

  const updateStatus = async (id, status) => {
    try {
      await apiRequest(`/users/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) })
      setCustomers((items) => items.map((customer) => customer.id === id ? { ...customer, status } : customer))
    } catch (requestError) { setError(requestError.message) }
  }

  const filteredCustomers = customers.filter((customer) => `${customer.fullName || ''} ${customer.email || ''} ${customer.phone || ''}`.toLowerCase().includes(search.toLowerCase()))

  const statusLabel = (customer) => {
    const status = String(customer.status || 'ACTIVE').toUpperCase()
    return status === 'ACTIVE' ? 'Active' : status.charAt(0) + status.slice(1).toLowerCase()
  }

  const statusBadgeClass = (customer) => String(customer.status || 'ACTIVE').toUpperCase() === 'ACTIVE'
    ? 'semantic-badge semantic-badge--success'
    : 'semantic-badge semantic-badge--danger'

  const universityDetails = (customer) => {
    if (customer.universityAffiliation === 'EXTERNAL') return 'External user'
    if (customer.universityAffiliation !== 'MEMBER') return 'Not provided'
    const category = customer.userCategory === 'STAFF'
      ? `Staff · ${customer.staffCategory === 'ACADEMIC' ? 'Academic Staff' : customer.staffCategory === 'NON_ACADEMIC' ? 'Non-Academic Staff' : 'Category not provided'}`
      : customer.userCategory === 'STUDENT' ? 'Student' : 'Category not provided'
    return `${category}${customer.universityIdNumber ? ` · ID ${customer.universityIdNumber}` : ''}`
  }

  const statusControl = (customer) => {
    const status = String(customer.status || 'ACTIVE').toUpperCase()
    return <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className={statusBadgeClass(customer)}>{statusLabel(customer)}</span>
      <select className="dkut-field min-h-9 px-2 py-1 text-xs" value={status === 'ACTIVE' ? 'ACTIVE' : 'DISABLED'} onChange={(event) => updateStatus(customer.id, event.target.value)} aria-label={`Change ${customer.fullName || 'customer'} status`}>
        <option value="ACTIVE">Active</option>
        <option value="DISABLED">Disabled</option>
      </select>
    </div>
  }

  return (
    <>
      <PageTitle>Customer Management</PageTitle>
      {error && <div className="semantic-alert semantic-alert--danger mb-4" role="alert">{error}<button type="button" className="ml-2 underline" onClick={() => setRetryKey((value) => value + 1)}>Retry</button></div>}
      <label className="sr-only" htmlFor="customer-search">Search customers</label>
      <input id="customer-search" className="dkut-field mb-4 w-full px-3 py-2" placeholder="Search customers by name, email or phone" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
      {loading ? <div className="space-y-3" role="status" aria-label="Loading customers">{[1, 2, 3].map((key) => <div key={key} className="h-16 animate-pulse rounded-lg bg-t-surface-2" />)}</div> : filteredCustomers.length === 0 ? <div className="dkut-empty">{customers.length ? 'No customers match your search.' : 'No customers found.'}</div> : <>
        <div className="space-y-3 md:hidden">
          {filteredCustomers.map((customer) => <article key={customer.id} className="dkut-panel min-w-0 p-4">
            <h2 className="break-words font-bold text-t-text">{customer.fullName || 'Customer'}</h2>
            <p className="mt-1 break-all text-sm text-t-muted">{customer.email || 'No email provided'}</p>
            <p className="mt-1 break-all text-sm text-t-muted">{customer.phone || 'No phone provided'}</p>
            <p className="mt-1 text-sm text-t-muted">{universityDetails(customer)}</p>
            <div className="mt-3">{statusControl(customer)}</div>
          </article>)}
        </div>
        <div className="dkut-table hidden md:block">
          <table className="customer-table w-full table-fixed">
            <thead><tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Phone</th><th className="px-4 py-3">University affiliation</th><th className="px-4 py-3">Status</th></tr></thead>
            <tbody>
              {filteredCustomers.map((customer) => <tr key={customer.id}>
                <td className="px-4 py-3 text-sm font-semibold text-t-text">{customer.fullName || 'Customer'}</td>
                <td className="break-all px-4 py-3 text-sm text-t-text">{customer.email || 'No email provided'}</td>
                <td className="break-all px-4 py-3 text-sm text-t-text">{customer.phone || 'No phone provided'}</td>
                <td className="break-words px-4 py-3 text-sm text-t-text">{universityDetails(customer)}</td>
                <td className="px-4 py-3 text-sm">{statusControl(customer)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </>}
      {!loading && total > pageSize && <nav className="mt-4 flex items-center justify-between gap-3" aria-label="Customer pages">
        <button type="button" className="semantic-button semantic-button--outline" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
        <span className="text-sm text-t-muted">Page {page} of {Math.max(1, Math.ceil(total / pageSize))} · {total} customers</span>
        <button type="button" className="semantic-button semantic-button--outline" disabled={page >= Math.ceil(total / pageSize)} onClick={() => setPage((value) => value + 1)}>Next</button>
      </nav>}
    </>
  )
}

export default Customers
