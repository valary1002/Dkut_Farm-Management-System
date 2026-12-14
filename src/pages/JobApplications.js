import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useHistory } from 'react-router-dom'
import PageTitle from '../components/Typography/PageTitle'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationContext'
import { apiRequest } from '../utils/api'

const statusLabels = {
  PENDING: 'Pending', SELECTED: 'Selected', REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn',
  SHORTLISTED: 'Shortlisted', ACCEPTED: 'Accepted', REVIEWED: 'Reviewed', WAITLISTED: 'Waitlisted', NOT_SHORTLISTED: 'Not shortlisted',
}
const statusStyles = {
  PENDING: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  SELECTED: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  ACCEPTED: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  REJECTED: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
  WITHDRAWN: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  SHORTLISTED: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  REVIEWED: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  WAITLISTED: 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100',
  NOT_SHORTLISTED: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-100',
}
const labelForStatus = (status) => statusLabels[String(status || 'PENDING').toUpperCase()] || status || 'Pending'
const Badge = ({ status }) => <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${statusStyles[String(status || '').toUpperCase()] || statusStyles.PENDING}`}>{labelForStatus(status)}</span>

function ScoreBreakdown({ breakdown }) {
  if (!breakdown) return <p className="mt-1 text-xs text-gray-500">Score breakdown unavailable.</p>
  return <div className="mt-1 space-y-0.5 text-xs text-gray-500 dark:text-gray-400">
    <p>Skills {breakdown.skills?.score ?? '—'} / 100 ({(breakdown.skills?.matched || []).join(', ') || 'no matches'} of {(breakdown.skills?.required || []).join(', ') || 'no required skills'})</p>
    <p>Experience {breakdown.experience?.score ?? '—'} / 100 ({breakdown.experience?.years ?? 0} years)</p>
    <p>Availability {breakdown.availability?.score ?? '—'} / 100 ({breakdown.availability?.coversFullPeriod ? 'covers job dates' : 'does not cover all job dates'})</p>
    <p>Reliability {breakdown.reliability?.score ?? '—'} / 100 ({breakdown.reliability?.completed ?? 0} completed, {breakdown.reliability?.noShows ?? 0} no-shows)</p>
  </div>
}

function JobApplications() {
  const { user } = useAuth()
  return user?.role === 'Customer' ? <CustomerApplications /> : <AdminJobApplications />
}

function AdminJobApplications() {
  const [applications, setApplications] = useState([])
  const [jobs, setJobs] = useState([])
  const [decisionSummary, setDecisionSummary] = useState(null)
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('ALL')
  const [jobId, setJobId] = useState('ALL')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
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

  useEffect(() => {
    if (jobId === 'ALL') { setDecisionSummary(null); return undefined }
    let active = true
    setSummaryLoading(true)
    apiRequest(`/applications/decision-summary?jobId=${encodeURIComponent(jobId)}`)
      .then((result) => { if (active) setDecisionSummary(result) })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setSummaryLoading(false) })
    return () => { active = false }
  }, [jobId, reloadKey])

  const pageCount = Math.max(1, Math.ceil(total / limit))

  return (
    <>
      <PageTitle>Job Applications</PageTitle>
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
          {['PENDING', 'SHORTLISTED', 'WAITLISTED', 'NOT_SHORTLISTED', 'SELECTED', 'REJECTED', 'WITHDRAWN', 'ACCEPTED'].map((value) => <option key={value} value={value}>{labelForStatus(value)}</option>)}
        </select>
      </div>
      {jobId === 'ALL' ? <p className="mb-5 text-sm text-gray-600 dark:text-gray-300">Select a job to view its automatic decisions.</p> : summaryLoading ? <p className="mb-5 text-sm text-gray-600 dark:text-gray-300" role="status">Loading decision summary…</p> : decisionSummary && <section className="mb-6 space-y-4" aria-label="Automatic decisions by job">
        <div className="dkut-panel p-4"><h2 className="font-bold text-gray-900 dark:text-gray-100">{decisionSummary.job.title}</h2><p className="mt-1 text-sm font-semibold text-primary-800 dark:text-primary-200">{decisionSummary.positionsFilled} of {decisionSummary.positionsRequired} positions filled</p><p className="mt-1 text-xs text-gray-500">{decisionSummary.pendingCount} pending · {decisionSummary.rejectedCount} rejected</p></div>
        <div className="grid gap-4 xl:grid-cols-3">
          <section className="dkut-panel min-w-0 p-4"><h3 className="font-bold">Shortlisted ({decisionSummary.shortlisted.length})</h3>{decisionSummary.shortlisted.length ? <ul className="mt-3 space-y-3">{decisionSummary.shortlisted.map((worker) => <li key={worker.id} className="border-t pt-3"><p className="font-semibold">{worker.applicantName || 'Applicant'} · {worker.phone || 'No phone'}</p><p className="text-sm">Score {Number(worker.score || 0).toFixed(2)} / 100 · {worker.confirmationStatus || 'Confirmation pending'}</p><p className="text-xs text-gray-500">Report {worker.reportingDate || decisionSummary.job.startDate || 'date pending'}{worker.reportingTime || decisionSummary.job.reportingTime ? ` at ${worker.reportingTime || decisionSummary.job.reportingTime}` : ''}{worker.reportingLocation || decisionSummary.job.location ? ` · ${worker.reportingLocation || decisionSummary.job.location}` : ''}</p><ScoreBreakdown breakdown={worker.scoreBreakdown} /></li>)}</ul> : <p className="mt-2 text-sm text-gray-500">No shortlisted workers.</p>}</section>
          <section className="dkut-panel min-w-0 p-4"><h3 className="font-bold">Waiting list ({decisionSummary.waitlisted.length})</h3>{decisionSummary.waitlisted.length ? <ul className="mt-3 space-y-3">{decisionSummary.waitlisted.map((worker) => <li key={worker.id} className="border-t pt-3"><p className="font-semibold">{worker.applicantName || 'Applicant'} · {worker.phone || 'No phone'}</p><p className="text-sm">Score {Number(worker.score || 0).toFixed(2)} / 100 · Position {worker.waitlistPosition || '—'}</p><ScoreBreakdown breakdown={worker.scoreBreakdown} /></li>)}</ul> : <p className="mt-2 text-sm text-gray-500">No reserve applicants.</p>}</section>
          <section className="dkut-panel min-w-0 p-4"><h3 className="font-bold">Rejected ({decisionSummary.rejectedCount})</h3>{decisionSummary.rejected.length ? <ul className="mt-3 space-y-3">{decisionSummary.rejected.map((applicant) => <li key={applicant.id} className="border-t pt-3"><p className="font-semibold">{applicant.applicantName || 'Applicant'} · {applicant.phone || 'No phone'}</p><p className="text-sm text-gray-600 dark:text-gray-300">{applicant.decisionReason || applicant.reviewNotes || 'Position filled'}</p><p className="text-sm">Score {Number(applicant.score || 0).toFixed(2)} / 100</p><ScoreBreakdown breakdown={applicant.scoreBreakdown} /></li>)}</ul> : <p className="mt-2 text-sm text-gray-500">No rejected applications.</p>}</section>
        </div>
      </section>}
      {loading ? <div className="grid gap-3" role="status" aria-label="Loading applications">{[1, 2, 3].map((n) => <div key={n} className="h-28 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-700" />)}</div> : applications.length === 0 ? (
        <div className="dkut-empty"><p className="font-semibold">No applications found</p><p className="mt-1 text-sm">Applications submitted by customers will appear here.</p></div>
      ) : (
        <div className="space-y-3">
          {applications.map((application) => {
            const current = String(application.status || 'PENDING').toUpperCase()
            return <article key={application.id} className="dkut-panel min-w-0 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0"><h2 className="break-words font-bold text-gray-900 dark:text-gray-100">{application.applicantName || application.fullName || 'Applicant'}</h2><p className="text-sm text-gray-600 dark:text-gray-300">{application.phone || application.applicantPhone || 'No phone provided'} · {application.jobTitle || 'Job'}</p><p className="mt-1 text-xs text-gray-500">Applied {application.appliedAt ? new Date(application.appliedAt).toLocaleString() : '—'}</p></div>
                <Badge status={current} />
              </div>
              {(application.applicationMessage || application.reviewNotes) && <p className="mt-3 whitespace-pre-wrap text-sm text-gray-700 dark:text-gray-300">{application.applicationMessage || application.reviewNotes}</p>}
              {application.automationVersion === 1 && <p className="mt-2 text-sm font-semibold text-primary-800 dark:text-primary-200">Automatic score: {Number(application.score || 0).toFixed(2)} / 100</p>}
              {(application.jobStartDate || application.jobLocation || application.jobContact) && <p className="mt-2 text-xs text-gray-500">{[application.jobStartDate && `Start: ${application.jobStartDate}`, application.jobLocation && `Location: ${application.jobLocation}`, application.jobContact && `Contact: ${application.jobContact}`].filter(Boolean).join(' · ')}</p>}
              {current === 'SHORTLISTED' && <p className="mt-3 text-sm text-gray-700 dark:text-gray-200">Report {application.reportingDate || application.jobStartDate || 'date pending'}{application.reportingTime ? ` at ${application.reportingTime}` : ''}{application.reportingLocation ? ` · ${application.reportingLocation}` : ''}</p>}
            </article>
          })}
        </div>
      )}
      {!loading && total > limit && <div className="mt-5 flex items-center justify-between gap-3"><span className="text-sm text-gray-500">Page {page} of {pageCount} · {total} applications</span><div className="flex gap-2"><button type="button" className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><button type="button" className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</button></div></div>}
    </>
  )
}

function SelectionCard({ notification, markRead, confirmAttendance, confirming }) {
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
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-green-800 dark:text-green-300">{isUnread ? 'New update' : notification.decisionStatus || (notification.type === 'application_shortlisted' ? 'Shortlisted' : 'Application update')}</p><h2 className="mt-1 font-bold text-gray-900 dark:text-gray-100">{notification.title}</h2></div>{isUnread && <span className="rounded-full bg-green-700 px-2.5 py-1 text-xs font-bold text-white">Unread</span>}</div>
    <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">{notification.message}</p>
    <div className="mt-3 flex flex-wrap gap-2">
      {(notification.type === 'application_shortlisted' || (notification.type === 'application_decision' && notification.decisionStatus === 'SHORTLISTED')) && notification.relatedApplicationId && <button type="button" disabled={confirming} onClick={() => confirmAttendance(notification.relatedApplicationId)} className="rounded-lg bg-green-700 px-3 py-2 text-sm font-bold text-white hover:bg-green-800 focus:outline-none focus:ring-2 focus:ring-green-500 disabled:opacity-60">{confirming ? 'Confirming…' : 'I will report'}</button>}
      <button type="button" onClick={openJob} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-bold text-gray-800 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-green-500 dark:border-gray-600 dark:text-gray-100 dark:hover:bg-gray-700">View job details</button>
    </div>
  </article>
}

function CustomerApplications() {
  const { refreshUnreadCount } = useNotifications()
  const [applications, setApplications] = useState([])
  const [notifications, setNotifications] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [confirmingId, setConfirmingId] = useState('')

  const loadPage = useCallback(async () => {
    if (document.visibilityState === 'hidden') return
    try {
      const [applicationResult, notificationResult] = await Promise.all([
        apiRequest('/applications/my?limit=100&page=1'),
        apiRequest('/notifications?limit=100&page=1'),
      ])
      setApplications(applicationResult.items || applicationResult || [])
      setNotifications((notificationResult.items || []).filter((item) => ['application_selected', 'application_shortlisted', 'application_decision'].includes(item.type)))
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

  const confirmAttendance = async (applicationId) => {
    setConfirmingId(applicationId)
    setError('')
    try {
      await apiRequest(`/applications/${applicationId}/confirm`, { method: 'POST', body: JSON.stringify({ decision: 'CONFIRM' }) })
      await loadPage()
      await refreshUnreadCount()
    } catch (requestError) { setError(requestError.message) } finally { setConfirmingId('') }
  }

  return (
    <>
      <PageTitle>My Job Applications</PageTitle>
      {error && <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{error} <button type="button" className="ml-2 font-bold underline" onClick={() => { setLoading(true); loadPage() }}>Retry</button></div>}
      {notifications.length > 0 && <section className="mb-6 space-y-3" aria-label="Application notifications"><h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">Application updates</h2>{notifications.map((notification) => <SelectionCard key={notification.id} notification={notification} markRead={markRead} confirmAttendance={confirmAttendance} confirming={confirmingId === notification.relatedApplicationId} />)}</section>}
      <div className="dkut-panel mb-6 p-5 sm:p-6">
        <h2 className="mb-2 text-lg font-semibold text-gray-800 dark:text-gray-100">Apply for casual farm work</h2>
        <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">Browse open opportunities and submit an application from the available jobs page.</p>
        <Link className="inline-flex rounded-lg bg-green-700 px-4 py-2 text-sm font-bold text-white hover:bg-green-800" to="/app/casual-jobs">Browse available jobs</Link>
      </div>
      <h2 className="mb-3 text-lg font-bold text-gray-900 dark:text-gray-100">Your applications</h2>
      {loading ? <div className="grid gap-3" role="status" aria-label="Loading your applications">{[1, 2].map((n) => <div key={n} className="h-24 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-700" />)}</div> : applications.length === 0 ? (
        <div className="dkut-empty"><p className="font-semibold">No applications submitted yet.</p><p className="mt-1 text-sm">Your application status will appear here after you apply.</p></div>
      ) : <div className="space-y-3">{applications.map((application) => {
        const applicationStatus = String(application.status || 'PENDING').toUpperCase()
        return <article key={application.id} className="dkut-panel flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5"><div className="min-w-0"><h3 className="break-words font-bold text-gray-900 dark:text-gray-100">{application.jobTitle || 'Casual farm work'}</h3><p className="mt-1 text-xs text-gray-500">Applied {application.appliedAt ? new Date(application.appliedAt).toLocaleDateString() : '—'}</p>{applicationStatus === 'SHORTLISTED' && <div className="mt-2 space-y-1 text-sm text-green-800 dark:text-green-200"><p className="font-semibold">You have been selected. Report {application.reportingDate || application.jobStartDate || 'date pending'}{application.reportingTime ? ` at ${application.reportingTime}` : ''}.</p>{application.reportingLocation && <p>Location: {application.reportingLocation}</p>}{application.reportingInstructions && <p>{application.reportingInstructions}</p>}{application.confirmationStatus === 'CONFIRMED' ? <p className="font-semibold">Attendance confirmed.</p> : application.confirmationStatus === 'PENDING' && <button type="button" disabled={confirmingId === application.id} onClick={() => confirmAttendance(application.id)} className="semantic-button semantic-button--primary mt-1">{confirmingId === application.id ? 'Confirming…' : 'I will report'}</button>}</div>}{applicationStatus === 'WAITLISTED' && <p className="mt-2 text-sm text-t-muted">You are on the waiting list. You will be notified if a place opens.</p>}{['NOT_SHORTLISTED', 'REJECTED'].includes(applicationStatus) && <p className="mt-2 text-sm text-t-muted">Your application was not successful this time.</p>}</div><Badge status={applicationStatus} /></article>
      })}</div>}
    </>
  )
}

export default JobApplications
