import React, { useCallback, useEffect, useState } from 'react'
import PageTitle from '../components/Typography/PageTitle'
import { 
  Button, 
  Table, 
  TableHeader, 
  TableBody, 
  TableRow, 
  TableCell, 
  TableFooter, 
  Modal,
  ModalHeader,
  ModalBody,
  ModalFooter,
  Input,
  Label,
  Select,
  Pagination
} from '@windmill/react-ui'
import { SearchIcon } from '../icons'
import { apiRequest } from '../utils/api'

function ShortlistedWorkers() {
  const [applications, setApplications] = useState([])
  const [jobs, setJobs] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedJob, setSelectedJob] = useState('All')
  const [currentPage, setCurrentPage] = useState(1)
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false)
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false)
  const [selectedWorker, setSelectedWorker] = useState(null)
  const [interviewDate, setInterviewDate] = useState('')
  const [interviewTime, setInterviewTime] = useState('')
  const [interviewLocation, setInterviewLocation] = useState('')
  const [interviewNotes, setInterviewNotes] = useState('')
  const [actionError, setActionError] = useState('')

  const loadApplications = useCallback(async () => {
    setLoading(true)
    try {
      const [result, jobResult] = await Promise.all([
        apiRequest('/applications/shortlisted?limit=100&page=1', { noCache: true }),
        apiRequest('/jobs/all?limit=100&page=1', { noCache: true }),
      ])
      const items = result.items || result || []
      setJobs(jobResult.items || jobResult || [])
      setApplications(items.map((item) => ({
        ...item,
        applicantName: item.applicantName || item.fullName || 'Applicant',
        applicantPhone: item.phone || 'No phone provided',
        experience: item.applicationMessage || 'Not provided',
        status: item.status === 'SHORTLISTED' ? 'Shortlisted' : item.status,
        notes: item.reviewNotes || '',
        reviewedDate: item.shortlistedAt ? new Date(item.shortlistedAt).toLocaleDateString() : '—',
        dateApplied: item.appliedAt ? new Date(item.appliedAt).toLocaleDateString() : '—',
      })))
      setLoadError('')
    } catch (requestError) {
      setLoadError(requestError.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadApplications() }, [loadApplications])

  const ITEMS_PER_PAGE = 8

  // Get shortlisted applicants only
  const shortlistedApplications = applications.filter((app) => app.status === 'Shortlisted')

  // Get unique shortlisted jobs
  const uniqueJobs = ['All', ...new Set(shortlistedApplications.map((app) => app.jobTitle))]

  // Filter shortlisted applications
  const filteredApplications = shortlistedApplications.filter((app) => {
    const matchesSearch = 
      app.applicantName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      app.jobTitle.toLowerCase().includes(searchQuery.toLowerCase()) ||
      app.applicantPhone.includes(searchQuery)
    const matchesJob = selectedJob === 'All' || app.jobTitle === selectedJob
    return matchesSearch && matchesJob
  })

  const paginatedWorkers = filteredApplications.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  )

  // Summary statistics
  const totalShortlisted = shortlistedApplications.length
  const jobsWithShortlisted = [...new Set(shortlistedApplications.map((app) => app.jobId))].length

  // Open details modal
  const openDetailsModal = (application) => {
    setSelectedWorker(application)
    setIsDetailsModalOpen(true)
  }

  // Open schedule interview modal
  const openScheduleModal = (application) => {
    setSelectedWorker(application)
    setInterviewDate('')
    setInterviewTime('')
    setInterviewLocation('')
    setInterviewNotes('')
    setIsScheduleModalOpen(true)
  }

  // Schedule interview (frontend simulation)
  const handleScheduleInterview = () => {
    // In future backend, this would create an interview record
    alert(`Interview scheduled for ${selectedWorker.applicantName}\nDate: ${interviewDate}\nTime: ${interviewTime}\nLocation: ${interviewLocation}`)
    setIsScheduleModalOpen(false)
    setSelectedWorker(null)
  }

  // Remove from shortlist
  const handleRemoveFromShortlist = async (applicationId) => {
    const reason = window.prompt('Document the reason for removing this worker. The next reserve will be promoted:') || ''
    if (reason.trim().length < 5) {
      setActionError('Enter a written reason of at least 5 characters.')
      return
    }
    try {
      setActionError('')
      await apiRequest(`/applications/${applicationId}/remove-shortlist`, { method: 'PATCH', body: JSON.stringify({ reason }) })
      await loadApplications()
    } catch (requestError) {
      setActionError(requestError.message)
      return
    }
    if (paginatedWorkers.length === 1 && currentPage > 1) {
      setCurrentPage(currentPage - 1)
    }
  }

  const markAttendance = async (worker, status) => {
    const note = status === 'PRESENT' ? '' : window.prompt(`Document why attendance is marked ${status.toLowerCase().replace('_', ' ')}:`) || ''
    if (status !== 'PRESENT' && note.trim().length < 5) {
      setActionError('A written attendance reason of at least 5 characters is required.')
      return
    }
    try {
      setActionError('')
      await apiRequest(`/applications/${worker.id}/attendance`, { method: 'PATCH', body: JSON.stringify({ status, note }) })
      await loadApplications()
    } catch (requestError) { setActionError(requestError.message) }
  }

  return (
    <>
      <PageTitle>Shortlisted Workers</PageTitle>
      {loadError && <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{loadError} <button type="button" className="ml-2 font-bold underline" onClick={loadApplications}>Retry</button></div>}
      {actionError && <div className="mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-900/30 dark:text-red-200" role="alert">{actionError}</div>}

      {/* Summary Cards */}
      <div className="grid gap-6 mb-8 md:grid-cols-3">
        <div className="flex items-center p-6 bg-white rounded-lg shadow-md dark:bg-gray-800">
          <div className="mr-4 text-2xl"><span role="img" aria-label="workers">👥</span></div>
          <div>
            <p className="mb-2 text-sm font-medium text-gray-600 dark:text-gray-400">Total Shortlisted</p>
            <p className="text-lg font-semibold text-gray-700 dark:text-gray-200">{totalShortlisted}</p>
          </div>
        </div>

        <div className="flex items-center p-6 bg-white rounded-lg shadow-md dark:bg-gray-800">
          <div className="mr-4 text-2xl"><span role="img" aria-label="jobs">💼</span></div>
          <div>
            <p className="mb-2 text-sm font-medium text-gray-600 dark:text-gray-400">Active Jobs</p>
            <p className="text-lg font-semibold text-blue-600 dark:text-blue-400">{jobsWithShortlisted}</p>
          </div>
        </div>

        <div className="flex items-center p-6 bg-white rounded-lg shadow-md dark:bg-gray-800">
          <div className="mr-4 text-2xl"><span role="img" aria-label="ready to hire">⭐</span></div>
          <div>
            <p className="mb-2 text-sm font-medium text-gray-600 dark:text-gray-400">Ready to Hire</p>
            <p className="text-lg font-semibold text-green-600 dark:text-green-400">{totalShortlisted}</p>
          </div>
        </div>
      </div>

      <section className="mb-6" aria-labelledby="automatic-roster-title">
        <div className="mb-3"><h2 id="automatic-roster-title" className="text-lg font-bold text-t-text">Automatic shortlist by job</h2><p className="text-sm text-t-muted">Ranked by the system. Admins can record attendance or remove a worker only with a written reason.</p></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {jobs.filter((job) => job.status === 'OPEN' || Number(job.shortlistedWorkers || 0) > 0).map((job) => <article key={job.id} className="dkut-panel min-w-0 p-4">
            <h3 className="break-words font-bold text-t-text">{job.title}</h3>
            <p className="mt-1 text-sm font-semibold text-t-primary">{Number(job.shortlistedWorkers || 0)} / {Number(job.workersRequired || 0)} positions shortlisted</p>
            <p className="mt-1 text-xs text-t-muted">Report {job.startDate || 'date pending'}{job.reportingTime ? ` · ${job.reportingTime}` : ''}{job.location ? ` · ${job.location}` : ''}</p>
          </article>)}
        </div>
      </section>

      {/* Search and Filter */}
      <div className="grid gap-4 mb-6 md:grid-cols-2">
        <div className="flex items-center border rounded-lg dark:border-gray-600">
          <SearchIcon className="w-5 h-5 ml-3 text-gray-400" />
          <input
            type="text"
            placeholder="Search by name, phone, or job..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              setCurrentPage(1)
            }}
            className="w-full px-4 py-2 text-gray-700 bg-transparent dark:text-gray-200 focus:outline-none"
          />
        </div>

        <Select
          value={selectedJob}
          onChange={(e) => {
            setSelectedJob(e.target.value)
            setCurrentPage(1)
          }}
          className="dark:bg-gray-700 dark:text-gray-200"
        >
          {uniqueJobs.map((job) => (
            <option key={job} value={job}>
              {job === 'All' ? 'All Jobs' : job}
            </option>
          ))}
        </Select>
      </div>

      {/* Shortlisted Workers Table */}
      <div className="w-full overflow-x-auto rounded-lg shadow-xs">
        <Table>
          <TableHeader>
            <tr className="bg-gray-100 dark:bg-gray-700">
              <TableCell className="text-gray-700 dark:text-gray-200 font-semibold">Worker Name</TableCell>
              <TableCell className="text-gray-700 dark:text-gray-200 font-semibold">Contact Info</TableCell>
              <TableCell className="text-gray-700 dark:text-gray-200 font-semibold">Job Position</TableCell>
              <TableCell className="text-gray-700 dark:text-gray-200 font-semibold">Score</TableCell>
              <TableCell className="text-gray-700 dark:text-gray-200 font-semibold">Reporting</TableCell>
              <TableCell className="text-gray-700 dark:text-gray-200 font-semibold">Confirmation</TableCell>
              <TableCell className="text-gray-700 dark:text-gray-200 font-semibold">Attendance / exception</TableCell>
            </tr>
          </TableHeader>
          <TableBody>
            {loading ? <TableRow><TableCell colSpan="7" className="text-center py-8">Loading shortlisted workers...</TableCell></TableRow> : paginatedWorkers.length > 0 ? (
              paginatedWorkers.map((worker) => (
                <TableRow key={worker.id} className="border-b dark:border-gray-600">
                  <TableCell className="text-gray-700 dark:text-gray-200 font-semibold">{worker.applicantName}</TableCell>
                  <TableCell className="text-gray-700 dark:text-gray-200">{worker.applicantPhone}</TableCell>
                  <TableCell className="text-gray-700 dark:text-gray-200">{worker.jobTitle}</TableCell>
                  <TableCell>
                    <span className="font-bold">{Number(worker.score || 0).toFixed(2)} / 100</span>
                    {worker.scoreBreakdown && <button type="button" className="ml-2 text-xs underline" onClick={() => openDetailsModal(worker)}>Score details</button>}
                  </TableCell>
                  <TableCell className="text-sm text-gray-700 dark:text-gray-200">{worker.reportingDate || '—'}{worker.reportingTime ? ` · ${worker.reportingTime}` : ''}<span className="block text-xs text-gray-500">{worker.reportingLocation || 'Location pending'}</span></TableCell>
                  <TableCell className="text-sm text-gray-700 dark:text-gray-200">{worker.confirmationStatus || 'Pending'}</TableCell>
                  <TableCell>
                    {worker.attendanceStatus ? <span className="mr-2 text-sm font-semibold">{worker.attendanceStatus}</span> : <div className="flex flex-wrap gap-1"><button type="button" disabled={worker.confirmationStatus !== 'CONFIRMED'} className="rounded border px-2 py-1 text-xs disabled:opacity-50" onClick={() => markAttendance(worker, 'PRESENT')}>Present</button><button type="button" disabled={worker.confirmationStatus !== 'CONFIRMED'} className="rounded border px-2 py-1 text-xs disabled:opacity-50" onClick={() => markAttendance(worker, 'NO_SHOW')}>No show</button></div>}
                    <button type="button" className="mt-1 block text-xs font-semibold text-red-700 underline dark:text-red-300" onClick={() => handleRemoveFromShortlist(worker.id)}>Remove with reason</button>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan="7" className="text-center text-gray-500 dark:text-gray-400 py-8">
                  No shortlisted workers found. Applications will appear here once shortlisted.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      <TableFooter>
        <Pagination
          totalResults={filteredApplications.length}
          resultsPerPage={ITEMS_PER_PAGE}
          onChange={setCurrentPage}
          label={`Showing ${(currentPage - 1) * ITEMS_PER_PAGE + 1} to ${Math.min(
            currentPage * ITEMS_PER_PAGE,
            filteredApplications.length
          )} of ${filteredApplications.length} shortlisted workers`}
        />
      </TableFooter>

      {/* Info Section */}
      <div className="mt-8 p-6 bg-green-50 dark:bg-green-900 rounded-lg border border-green-200 dark:border-green-700">
        <h3 className="mb-2 font-semibold text-green-900 dark:text-green-100">✓ Shortlisted Workers Management</h3>
        <ul className="text-sm text-green-800 dark:text-green-200 space-y-1">
          <li>• <strong>View:</strong> See full worker details and application information.</li>
          <li>• <strong>Interview:</strong> Schedule an interview with the worker (date, time, location).</li>
          <li>• <strong>Remove:</strong> Remove worker from shortlist if not suitable.</li>
          <li>• Workers shortlisted here are your top candidates ready for hiring decision.</li>
          <li>• Schedule interviews to learn more about applicants before final hiring.</li>
        </ul>
      </div>

      {/* Worker Details Modal */}
      <Modal isOpen={isDetailsModalOpen} onClose={() => setIsDetailsModalOpen(false)}>
        <ModalHeader>Shortlisted Worker Details</ModalHeader>
        <ModalBody>
          {selectedWorker && (
            <div className="space-y-4">
              <div className="bg-green-50 dark:bg-green-900 p-3 rounded border border-green-200 dark:border-green-700">
                <p className="text-sm font-semibold text-green-900 dark:text-green-100">✓ Shortlisted</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Application ID</p>
                  <p className="font-semibold text-gray-700 dark:text-gray-200">{selectedWorker.id}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Shortlisted Date</p>
                  <p className="text-gray-700 dark:text-gray-200">{selectedWorker.reviewedDate}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Full Name</p>
                  <p className="font-semibold text-gray-700 dark:text-gray-200">{selectedWorker.applicantName}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Phone</p>
                  <p className="text-gray-700 dark:text-gray-200">{selectedWorker.applicantPhone}</p>
                </div>
              </div>

              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400">Job Position Applied For</p>
                <p className="font-semibold text-gray-700 dark:text-gray-200">{selectedWorker.jobTitle}</p>
              </div>

              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400">Experience</p>
                <p className="text-gray-700 dark:text-gray-200">{selectedWorker.experience}</p>
              </div>

              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400">Education</p>
                <p className="text-gray-700 dark:text-gray-200">{selectedWorker.education}</p>
              </div>

              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400">Application Date</p>
                <p className="text-gray-700 dark:text-gray-200">{selectedWorker.dateApplied}</p>
              </div>

              {selectedWorker.notes && (
                <div>
                  <p className="text-sm text-gray-600 dark:text-gray-400">Selection Feedback</p>
                  <p className="text-gray-700 dark:text-gray-200 bg-gray-100 dark:bg-gray-700 p-3 rounded">
                    {selectedWorker.notes}
                  </p>
                </div>
              )}
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <Button
            onClick={() => setIsDetailsModalOpen(false)}
            className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300"
          >
            Close
          </Button>
        </ModalFooter>
      </Modal>

      {/* Schedule Interview Modal */}
      <Modal isOpen={isScheduleModalOpen} onClose={() => setIsScheduleModalOpen(false)}>
        <ModalHeader>Schedule Interview</ModalHeader>
        <ModalBody>
          {selectedWorker && (
            <div className="space-y-4">
              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">Worker Name</p>
                <p className="font-semibold text-gray-700 dark:text-gray-200">{selectedWorker.applicantName}</p>
              </div>

              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">Contact Phone</p>
                <p className="text-gray-700 dark:text-gray-200">{selectedWorker.applicantPhone}</p>
              </div>

              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">Position</p>
                <p className="text-gray-700 dark:text-gray-200">{selectedWorker.jobTitle}</p>
              </div>

              <hr className="dark:border-gray-600" />

              <div>
                <Label>
                  <span className="text-gray-700 dark:text-gray-200">Interview Date *</span>
                </Label>
                <Input
                  type="date"
                  value={interviewDate}
                  onChange={(e) => setInterviewDate(e.target.value)}
                  className="dark:bg-gray-700 dark:text-gray-200"
                />
              </div>

              <div>
                <Label>
                  <span className="text-gray-700 dark:text-gray-200">Interview Time *</span>
                </Label>
                <Input
                  type="time"
                  value={interviewTime}
                  onChange={(e) => setInterviewTime(e.target.value)}
                  className="dark:bg-gray-700 dark:text-gray-200"
                />
              </div>

              <div>
                <Label>
                  <span className="text-gray-700 dark:text-gray-200">Interview Location *</span>
                </Label>
                <Input
                  type="text"
                  placeholder="e.g., Farm Office, Zoom Meeting Link"
                  value={interviewLocation}
                  onChange={(e) => setInterviewLocation(e.target.value)}
                  className="dark:bg-gray-700 dark:text-gray-200"
                />
              </div>

              <div>
                <Label>
                  <span className="text-gray-700 dark:text-gray-200">Additional Notes</span>
                </Label>
                <textarea
                  value={interviewNotes}
                  onChange={(e) => setInterviewNotes(e.target.value)}
                  placeholder="Preparation notes, interview focus areas, etc."
                  rows="3"
                  className="w-full px-3 py-2 border rounded-md dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600 focus:outline-none"
                />
              </div>
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <Button
            onClick={() => setIsScheduleModalOpen(false)}
            className="px-4 py-2 mr-2 text-sm font-medium text-gray-700 dark:text-gray-200 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300"
          >
            Cancel
          </Button>
          <Button
            onClick={handleScheduleInterview}
            className="px-4 py-2 text-sm font-medium bg-green-600 hover:bg-green-700"
          >
            Schedule Interview
          </Button>
        </ModalFooter>
      </Modal>
    </>
  )
}

export default ShortlistedWorkers
