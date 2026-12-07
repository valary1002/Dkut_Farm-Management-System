import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useHistory } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import { apiRequest } from '../utils/api'

const statusLabels = {
  PENDING: 'Pending', SELECTED: 'Selected', REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn',
  SHORTLISTED: 'Shortlisted', ACCEPTED: 'Accepted', REVIEWED: 'Reviewed',
}
const statusStyles = {
  PENDING: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  SELECTED: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  ACCEPTED: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  REJECTED: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
  WITHDRAWN: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  SHORTLISTED: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  REVIEWED: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
}
const labelForStatus = (status) => statusLabels[String(status || 'PENDING').toUpperCase()] || status || 'Pending'
const Badge = ({ status }) => <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${statusStyles[String(status || '').toUpperCase()] || statusStyles.PENDING}`}>{labelForStatus(status)}</span>

function JobApplications() {
  const { user } = useAuth()
  return user?.role === 'Customer' ? <CustomerApplications /> : <AdminJobApplications />
}

function AdminJobApplications() {
  const [applications, setApplications] = useState([])
  const [jobs, setJobs] = useState([])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('ALL')
  const [jobId, setJobId] = useState('ALL')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [actionId, setActionId] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const limit = 10

  useEffect(() => {
    apiRequest('/jobs/all?limit=100&page=1')
      .then((result) => setJobs(result.items || result || []))
      .catch(() => setJobs([]))
  }, [])

  useEffect(() => {
    let active = true
    const query = new URLSearchParams({ limit: String(limit), page: String(page), status, jobId, search: search.trim() })
    setLoading(true)
    apiRequest(`/applications?${query.toString()}`)
      .then((result) => {
        if (!active) return
        setApplications(result.items || result || [])
        setTotal(Number(result.total || (result.items || result || []).length))
        setError('')
      })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [page, status, jobId, search, reloadKey])

  const reviewLegacy = async (application, nextStatus) => {
    const label = labelForStatus(nextStatus)
    if (!window.confirm(`Change ${application.applicantName || 'this applicant'} to ${label}?`)) return
    setActionId(application.id)
    setError('')
    setMessage('')
    try {
      const result = await apiRequest(`/applications/${application.id}/review`, {
        method: 'PATCH', body: JSON.stringify({ status: nextStatus }),
      })
      setMessage(result.message || 'Application updated.')
      setReloadKey((value) => value + 1)
    } catch (requestError) { setError(requestError.message) } finally { setActionId('') }
  }

  const decide = async (application, decision) => {
    const label = labelForStatus(decision)
    if (!window.confirm(`${decision === 'SELECTED' ? 'Select' : 'Reject'} ${application.applicantName || 'this applicant'} for ${application.jobTitle || 'this job'}?`)) return
    let note = ''
    if (decision === 'REJECTED' && String(application.status).toUpperCase() === 'SELECTED') {
      note = window.prompt('A note is required when reversing a selection (at least 5 characters):') || ''
      if (note.trim().length < 5) return
    }
    const previous = application.status
    setApplications((items) => items.map((item) => item.id === application.id ? { ...item, status: decision } : item))
    setActionId(application.id)
    setError('')
    setMessage('')
    try {
      const result = await apiRequest(`/applications/${application.id}/decision`, {
        method: 'PATCH', body: JSON.stringify({ decision, note }),
      })
      const saved = result.application || {}
      setApplications((items) => items.map((item) => item.id === application.id ? { ...item, ...saved, status: saved.status || decision } : item))
      setMessage(result.message || `Application ${label.toLowerCase()}.`)
      setReloadKey((value) => value + 1)
    } catch (requestError) {
      setApplications((items) => items.map((item) => item.id === application.id ? { ...item, status: previous } : item))
      setError(requestError.message)
    } finally { setActionId('') }
  }

  const pageCount = Math.max(1, Math.ceil(total / limit))

  return (
    <>
      <PageTitle>Job Applications</PageTitle>
      {message && <div className="mb-4 rounded-lg bg-green-600 px-4 py-3 text-sm text-white" role="status">{message}</div>}
      {error && <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{error} <button type="button" className="ml-2 font-bold underline" onClick={() => setReloadKey((value) => value + 1)}>Retry</button></div>}
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <label className="sr-only" htmlFor="application-search">Search applicant, phone, note or job</label>
        <input id="application-search" className="dkut-field px-3 py-2 text-sm" value={search} placeholder="Search name, phone, note or job" onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
        <label className="sr-only" htmlFor="application-job-filter">Filter by job</label>
        <select id="application-job-filter" className="dkut-field px-3 py-2 text-sm" value={jobId} onChange={(event) => { setJobId(event.target.value); setPage(1) }}>
          <option value="ALL">All jobs</option>{jobs.map((job) => <option key={job.id} value={job.id}>{job.title}</option>)}
        </select>
        <label className="sr-only" htmlFor="application-status-filter">Filter by status</label>
        <select id="application-status-filter" className="dkut-field px-3 py-2 text-sm" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
          <option value="ALL">All statuses</option>
          {['PENDING', 'SELECTED', 'REJECTED', 'WITHDRAWN', 'SHORTLISTED', 'ACCEPTED'].map((value) => <option key={value} value={value}>{labelForStatus(value)}</option>)}
        </select>
      </div>
      {loading ? <div className="grid gap-3" role="status" aria-label="Loading applications">{[1, 2, 3].map((n) => <div key={n} className="h-28 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-700" />)}</div> : applications.length === 0 ? (
        <div className="dkut-empty"><p className="font-semibold">No applications found</p><p className="mt-1 text-sm">Applications submitted by customers will appear here.</p></div>
      ) : (
        <div className="space-y-3">
          {applications.map((application) => {
            const current = String(application.status || 'PENDING').toUpperCase()
            const busy = actionId === application.id
            return <article key={application.id} className="dkut-panel min-w-0 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0"><h2 className="break-words font-bold text-gray-900 dark:text-gray-100">{application.applicantName || application.fullName || 'Applicant'}</h2><p className="text-sm text-gray-600 dark:text-gray-300">{application.phone || application.applicantPhone || 'No phone provided'} · {application.jobTitle || 'Job'}</p><p className="mt-1 text-xs text-gray-500">Applied {application.appliedAt ? new Date(application.appliedAt).toLocaleString() : '—'}</p></div>
                <Badge status={current} />
              </div>
              {(application.applicationMessage || application.reviewNotes) && <p className="mt-3 whitespace-pre-wrap text-sm text-gray-700 dark:text-gray-300">{application.applicationMessage || application.reviewNotes}</p>}
              {(application.jobStartDate || application.jobLocation || application.jobContact) && <p className="mt-2 text-xs text-gray-500">{[application.jobStartDate && `Start: ${application.jobStartDate}`, application.jobLocation && `Location: ${application.jobLocation}`, application.jobContact && `Contact: ${application.jobContact}`].filter(Boolean).join(' · ')}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                {['PENDING', 'SHORTLISTED', 'ACCEPTED', 'REJECTED'].includes(current) && <button type="button" disabled={busy} onClick={() => decide(application, 'SELECTED')} className="rounded-lg bg-green-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Select'}</button>}
                {['PENDING', 'SHORTLISTED', 'ACCEPTED', 'SELECTED'].includes(current) && <button type="button" disabled={busy} onClick={() => decide(application, 'REJECTED')} className="rounded-lg border border-red-300 px-3 py-2 text-xs font-bold text-red-700 dark:border-red-800 dark:text-red-300 disabled:opacity-50">Reject</button>}
                {current === 'PENDING' && <button type="button" disabled={busy} onClick={() => reviewLegacy(application, 'SHORTLISTED')} className="rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50">Shortlist</button>}
                {current === 'SHORTLISTED' && <button type="button" disabled={busy} onClick={() => reviewLegacy(application, 'ACCEPTED')} className="rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50">Mark Accepted (legacy)</button>}
              </div>
            </article>
          })}
        </div>
      )}
      {!loading && total > limit && <div className="mt-5 flex items-center justify-between gap-3"><span className="text-sm text-gray-500">Page {page} of {pageCount} · {total} applications</span><div className="flex gap-2"><button type="button" className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><button type="button" className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</button></div></div>}
    </>
  )
}

function SelectionCard({ notification, markRead }) {
  const cardRef = useRef(null)
  const history = useHistory()
  const isUnread = !notification.read

  useEffect(() => {
    if (!isUnread || !cardRef.current || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        markRead(notification.id)
        observer.disconnect()
      }
    }, { threshold: 0.7 })
    observer.observe(cardRef.current)
    return () => observer.disconnect()
  }, [isUnread, markRead, notification.id])

  const openJob = async () => {
    if (isUnread) await markRead(notification.id)
    history.push(`/app/casual-jobs${notification.relatedJobId ? `?jobId=${notification.relatedJobId}` : ''}`)
  }

  return <article ref={cardRef} className={`rounded-xl border p-4 sm:p-5 ${isUnread ? 'border-green-400 bg-green-50 ring-1 ring-green-200 dark:border-green-700 dark:bg-green-900/20 dark:ring-green-800' : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800'}`}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-green-800 dark:text-green-300">{isUnread ? 'New selection' : 'You have been selected'}</p><h2 className="mt-1 font-bold text-gray-900 dark:text-gray-100">{notification.title}</h2></div>{isUnread && <span className="rounded-full bg-green-700 px-2.5 py-1 text-xs font-bold text-white">Unread</span>}</div>
    <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">{notification.message}</p>
    <button type="button" onClick={openJob} className="mt-3 rounded-lg bg-green-700 px-3 py-2 text-sm font-bold text-white hover:bg-green-800 focus:outline-none focus:ring-2 focus:ring-green-500">View job details</button>
  </article>
}

function CustomerApplications() {
  const { refreshUnreadCount } = useNotifications()
  const [applications, setApplications] = useState([])
  const [notifications, setNotifications] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const loadPage = useCallback(async () => {
    if (document.visibilityState === 'hidden') return
    try {
      const [applicationResult, notificationResult] = await Promise.all([
        apiRequest('/applications/my?limit=100&page=1'),
        apiRequest('/notifications?limit=100&page=1'),
      ])
      setApplications(applicationResult.items || applicationResult || [])
      setNotifications((notificationResult.items || []).filter((item) => item.type === 'application_selected'))
      setError('')
    } catch (requestError) { setError(requestError.message) } finally { setLoading(false) }
  }, [])

  useEffect(() => {
    loadPage()
    const interval = window.setInterval(loadPage, 45000)
    const onFocus = () => loadPage()
    const onVisibilityChange = () => { if (document.visibilityState === 'visible') loadPage() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [loadPage])

  const markRead = useCallback(async (id) => {
    setNotifications((items) => items.map((item) => item.id === id ? { ...item, read: true } : item))
    try {
      await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' })
      await refreshUnreadCount()
    } catch (requestError) { setError(requestError.message) }
  }, [refreshUnreadCount])

  return (
    <>
      <PageTitle>My Job Applications</PageTitle>
      {error && <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{error} <button type="button" className="ml-2 font-bold underline" onClick={() => { setLoading(true); loadPage() }}>Retry</button></div>}
      {notifications.length > 0 && <section className="mb-6 space-y-3" aria-label="Selection notifications"><h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">Application updates</h2>{notifications.map((notification) => <SelectionCard key={notification.id} notification={notification} markRead={markRead} />)}</section>}
      <div className="dkut-panel mb-6 p-5 sm:p-6">
        <h2 className="mb-2 text-lg font-semibold text-gray-800 dark:text-gray-100">Apply for casual farm work</h2>
        <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">Browse open opportunities and submit an application from the available jobs page.</p>
        <Link className="inline-flex rounded-lg bg-green-700 px-4 py-2 text-sm font-bold text-white hover:bg-green-800" to="/app/casual-jobs">Browse available jobs</Link>
      </div>
      <h2 className="mb-3 text-lg font-bold text-gray-900 dark:text-gray-100">Your applications</h2>
      {loading ? <div className="grid gap-3" role="status" aria-label="Loading your applications">{[1, 2].map((n) => <div key={n} className="h-24 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-700" />)}</div> : applications.length === 0 ? (
        <div className="dkut-empty"><p className="font-semibold">No applications submitted yet.</p><p className="mt-1 text-sm">Your application status will appear here after you apply.</p></div>
      ) : <div className="space-y-3">{applications.map((application) => <article key={application.id} className="dkut-panel flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5"><div><h3 className="font-bold text-gray-900 dark:text-gray-100">{application.jobTitle || 'Casual farm work'}</h3><p className="mt-1 text-xs text-gray-500">Applied {application.appliedAt ? new Date(application.appliedAt).toLocaleDateString() : '—'}</p>{application.status === 'SELECTED' && <p className="mt-2 text-sm font-semibold text-green-700 dark:text-green-300">You have been selected for this job.</p>}</div><Badge status={application.status} /></article>)}</div>}
    </>
  )
}

export default JobApplications
