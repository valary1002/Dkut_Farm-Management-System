const SCORE_WEIGHTS = { skills: 40, experience: 25, availability: 20, reliability: 15 }
const MINIMUM_SCORE = 65
const AUTOMATION_VERSION = 1

function parseDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

function normalizeSkill(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

function availabilityScore(application, job) {
  const jobStart = parseDay(job.startDate)
  const jobEnd = parseDay(job.endDate || job.startDate)
  const availableStart = parseDay(application.availabilityStart)
  const availableEnd = parseDay(application.availabilityEnd)
  const availableDates = new Set((application.availabilityDates || []).map(parseDay).filter(Boolean).map((date) => date.toISOString().slice(0, 10)))
  const collected = availableDates.size > 0 || Boolean(application.availabilityStart || application.availabilityEnd)
  if (!collected) return { score: 70, coversFullPeriod: true, collected: false }
  if (!jobStart || !jobEnd) return { score: 70, coversFullPeriod: true, collected: true }
  if (availableDates.size) {
    const totalDays = Math.floor((jobEnd - jobStart) / 86400000) + 1
    let availableDayCount = 0
    for (let day = jobStart.getTime(); day <= jobEnd.getTime(); day += 86400000) {
      if (availableDates.has(new Date(day).toISOString().slice(0, 10))) availableDayCount++
    }
    return { score: totalDays > 0 ? (availableDayCount / totalDays) * 100 : 0, coversFullPeriod: availableDayCount === totalDays, collected: true }
  }
  if (!availableStart || !availableEnd || availableEnd < availableStart) return { score: 0, coversFullPeriod: false, collected: true }
  const totalDays = Math.floor((jobEnd - jobStart) / 86400000) + 1
  const overlapStart = new Date(Math.max(jobStart.getTime(), availableStart.getTime()))
  const overlapEnd = new Date(Math.min(jobEnd.getTime(), availableEnd.getTime()))
  const overlapDays = overlapEnd < overlapStart ? 0 : Math.floor((overlapEnd - overlapStart) / 86400000) + 1
  return {
    score: totalDays > 0 ? Math.min(100, (overlapDays / totalDays) * 100) : 0,
    coversFullPeriod: overlapDays === totalDays,
    collected: true,
  }
}

function scoreApplication(application, job, history = { completed: 0, noShows: 0 }) {
  const requiredSkills = (job.requiredSkills || []).map(normalizeSkill).filter(Boolean)
  const applicantSkills = new Set((application.skills || []).map(normalizeSkill).filter(Boolean))
  const matchingSkills = requiredSkills.filter((skill) => applicantSkills.has(skill))
  const skillsScore = requiredSkills.length ? (matchingSkills.length / requiredSkills.length) * 100 : 100
  const years = Number(application.experienceYears)
  const experienceScore = Number.isFinite(years) && years > 0 ? Math.min(100, (years / 5) * 100) : 0
  const availability = availabilityScore(application, job)
  const completed = Math.max(0, Number(history.completed) || 0)
  const noShows = Math.max(0, Number(history.noShows) || 0)
  const reliabilityScore = completed + noShows ? (completed / (completed + noShows)) * 100 : 70
  const skillsEligible = matchingSkills.length === requiredSkills.length
  const eligibilityReasons = []
  if (!String(application.fullName || '').trim()) eligibilityReasons.push('Missing applicant name')
  if (!String(application.phone || '').trim()) eligibilityReasons.push('Missing phone number')
  if (job.isFilled || job.autoShortlistingComplete || String(job.status || '').toUpperCase() !== 'OPEN') eligibilityReasons.push('Job already filled or closed')
  const deadline = job.deadline && new Date(`${job.deadline}T23:59:59.999Z`)
  if (deadline && !Number.isNaN(deadline.getTime()) && new Date(application.appliedAt || 0) > deadline) eligibilityReasons.push('Application received after the deadline')
  if (!skillsEligible) eligibilityReasons.push('Required skills not matched')
  if (availability.collected && !availability.coversFullPeriod) eligibilityReasons.push('Not available for the job dates')
  const score = Number((
    skillsScore * SCORE_WEIGHTS.skills +
    experienceScore * SCORE_WEIGHTS.experience +
    availability.score * SCORE_WEIGHTS.availability +
    reliabilityScore * SCORE_WEIGHTS.reliability
  ).toFixed(2) / 100)
  const eligible = eligibilityReasons.length === 0 && score >= MINIMUM_SCORE
  if (score < MINIMUM_SCORE && eligibilityReasons.length === 0) eligibilityReasons.push('Did not meet the minimum score')

  return {
    score,
    eligible,
    scoreBreakdown: {
      weights: SCORE_WEIGHTS,
      skills: { score: Number(skillsScore.toFixed(2)), matched: matchingSkills, required: requiredSkills },
      experience: { score: Number(experienceScore.toFixed(2)), years: Number.isFinite(years) ? years : 0 },
      availability: { score: Number(availability.score.toFixed(2)), coversFullPeriod: availability.coversFullPeriod },
      reliability: { score: Number(reliabilityScore.toFixed(2)), completed, noShows, neutralDefault: completed + noShows === 0 },
      minimumScore: MINIMUM_SCORE,
      eligible,
      eligibilityReasons,
    },
    eligibilityReasons,
    decisionReason: eligibilityReasons[0] || '',
  }
}

function rankApplications(applications) {
  return [...applications].sort((first, second) => {
    const scoreDifference = Number(second.score || 0) - Number(first.score || 0)
    if (scoreDifference) return scoreDifference
    const dateDifference = new Date(first.appliedAt || 0).getTime() - new Date(second.appliedAt || 0).getTime()
    if (dateDifference) return dateDifference
    return String(first._id || first.id).localeCompare(String(second._id || second.id))
  })
}

function reserveCountFor(positions) {
  return Math.max(1, Math.ceil(Math.max(0, Number(positions) || 0) * 0.2))
}

module.exports = { AUTOMATION_VERSION, MINIMUM_SCORE, SCORE_WEIGHTS, availabilityScore, rankApplications, reserveCountFor, scoreApplication }
