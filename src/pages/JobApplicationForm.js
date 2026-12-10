import React, { useEffect, useState } from 'react'
import { useHistory, useLocation, useParams } from 'react-router-dom'
import { Button, Input, Label } from '@windmill/react-ui'
import PageTitle from '../components/Typography/PageTitle'
import { useAuth } from '../context/AuthContext'
import { apiRequest } from '../utils/api'

function JobApplicationForm() {
  const { user } = useAuth()
  const history = useHistory()
  const location = useLocation()
  const { jobId } = useParams()
  const [job, setJob] = useState(location.state?.job || null)
  const [form, setForm] = useState({ fullName: user?.name || '', email: user?.email || '', phone: user?.phone || '', address: '', skills: '', experienceYears: '', availabilityStart: '', availabilityEnd: '', applicationMessage: '' })
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    if (!job) apiRequest('/jobs')
      .then((jobs) => setJob(jobs.find((item) => item.id === jobId)))
      .catch((requestError) => {
        console.error('Unable to load the selected casual job:', requestError)
        setError(requestError.message)
      })
  }, [job, jobId])

  const updateField = (event) => setForm({ ...form, [event.target.name]: event.target.value })

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!form.fullName || !form.email || !form.phone || !form.address || form.applicationMessage.trim().length < 20) {
      setError('Complete your personal details and write at least 20 characters explaining why you need this job.')
      return
    }
    if (!form.skills.split(',').map((skill) => skill.trim()).filter(Boolean).length || !Number.isFinite(Number(form.experienceYears)) || Number(form.experienceYears) < 0 || !form.availabilityStart || !form.availabilityEnd || form.availabilityEnd < form.availabilityStart) {
      setError('Add your skills, years of relevant experience, and the dates you are available for this job.')
      return
    }
    try {
      await apiRequest(`/applications/jobs/${jobId}`, { method: 'POST', body: JSON.stringify({ ...form, skills: form.skills.split(',').map((skill) => skill.trim()).filter(Boolean), experienceYears: Number(form.experienceYears) }) })
      setSubmitted(true)
    } catch (requestError) { setError(requestError.message) }
  }

  if (submitted) return <div className="p-6 bg-white rounded-lg shadow-md dark:bg-gray-800"><PageTitle>Application submitted</PageTitle><p className="mb-6 text-gray-600 dark:text-gray-400">Your application for {job?.title} has been sent for review.</p><Button onClick={() => history.push('/app/casual-jobs')}>Back to jobs</Button></div>

  return (
    <>
      <PageTitle>Apply for {job?.title || 'Casual Job'}</PageTitle>
      <form className="max-w-2xl p-6 bg-white rounded-lg shadow-md dark:bg-gray-800" onSubmit={handleSubmit}>
        <p className="mb-6 text-gray-600 dark:text-gray-400">Tell us about yourself and why you need this opportunity.</p>
        {['fullName', 'email', 'phone', 'address'].map((field) => <Label className="mb-5" key={field}><span className="text-gray-700 capitalize dark:text-gray-300">{field === 'fullName' ? 'Full name' : field}</span><Input name={field} value={form[field]} onChange={updateField} type={field === 'email' ? 'email' : field === 'phone' ? 'tel' : 'text'} /></Label>)}
        <Label className="mb-5"><span className="text-gray-700 dark:text-gray-300">Relevant skills (comma separated)</span><Input name="skills" value={form.skills} onChange={updateField} placeholder="e.g. weeding, irrigation" /></Label>
        <Label className="mb-5"><span className="text-gray-700 dark:text-gray-300">Years of relevant experience</span><Input name="experienceYears" type="number" min="0" max="60" step="0.5" value={form.experienceYears} onChange={updateField} /></Label>
        <div className="mb-5 grid gap-4 sm:grid-cols-2">
          <Label><span className="text-gray-700 dark:text-gray-300">Available from</span><Input name="availabilityStart" type="date" min={job?.startDate || undefined} value={form.availabilityStart} onChange={updateField} /></Label>
          <Label><span className="text-gray-700 dark:text-gray-300">Available through</span><Input name="availabilityEnd" type="date" min={form.availabilityStart || job?.startDate || undefined} value={form.availabilityEnd} onChange={updateField} /></Label>
        </div>
        <Label className="mb-5"><span className="text-gray-700 dark:text-gray-300">Why do you need this job?</span><textarea name="applicationMessage" value={form.applicationMessage} onChange={updateField} rows="6" className="block w-full mt-1 border-gray-300 rounded-md dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200" placeholder="Write your essay here..." /></Label>
        {error && <p className="mb-4 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex gap-3"><Button type="submit">Submit application</Button><Button type="button" layout="outline" onClick={() => history.goBack()}>Cancel</Button></div>
      </form>
    </>
  )
}

export default JobApplicationForm