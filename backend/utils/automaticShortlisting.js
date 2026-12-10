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
  if (!jobStart || !jobEnd || !availableStart || !availableEnd || availableEnd < availableStart) return { score: 0, coversFullPeriod: false }
  const totalDays = Math.floor((jobEnd - jobStart) / 86400000) + 1
  const overlapStart = new Date(Math.max(jobStart.getTime(), availableStart.getTime()))
  const overlapEnd = new Date(Math.min(jobEnd.getTime(), availableEnd.getTime()))
  const overlapDays = overlapEnd < overlapStart ? 0 : Math.floor((overlapEnd - overlapStart) / 86400000) + 1
  return {
    score: totalDays > 0 ? Math.min(100, (overlapDays / totalDays) * 100) : 0,
    coversFullPeriod: overlapDays === totalDays,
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
  const score = Number((
    skillsScore * SCORE_WEIGHTS.skills +
    experienceScore * SCORE_WEIGHTS.experience +
    availability.score * SCORE_WEIGHTS.availability +
    reliabilityScore * SCORE_WEIGHTS.reliability
  ).toFixed(2) / 100)
  const skillsEligible = matchingSkills.length === requiredSkills.length
  const eligible = skillsEligible && availability.coversFullPeriod && score >= MINIMUM_SCORE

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
    },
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
