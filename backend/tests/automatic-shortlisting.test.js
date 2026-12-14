const test = require('node:test')
const assert = require('node:assert/strict')
const { MINIMUM_SCORE, SCORE_WEIGHTS, rankApplications, reserveCountFor, scoreApplication } = require('../utils/automaticShortlisting')

test('scoring uses the agreed transparent weights and job-related eligibility gates', () => {
  const result = scoreApplication({
    fullName: 'Applicant One',
    phone: '+254712345678',
    skills: ['tractor operation', 'weeding'],
    experienceYears: 5,
    availabilityStart: '2026-12-10',
    availabilityEnd: '2026-12-12',
  }, {
    requiredSkills: ['Tractor Operation', 'Weeding'],
    status: 'OPEN',
    startDate: '2026-12-10',
    endDate: '2026-12-12',
  }, { completed: 3, noShows: 1 })

  assert.deepEqual(SCORE_WEIGHTS, { skills: 40, experience: 25, availability: 20, reliability: 15 })
  assert.equal(MINIMUM_SCORE, 65)
  assert.equal(result.eligible, true)
  assert.equal(result.score, 96.25)
  assert.deepEqual(result.scoreBreakdown.skills.matched, ['tractor operation', 'weeding'])
})

test('incomplete required skills or date availability makes an applicant ineligible', () => {
  const result = scoreApplication({ fullName: 'Applicant Two', phone: '0712345678', skills: ['weeding'], experienceYears: 5, availabilityStart: '2026-12-10', availabilityEnd: '2026-12-10' }, {
    requiredSkills: ['weeding', 'tractor operation'], status: 'OPEN', startDate: '2026-12-10', endDate: '2026-12-12',
  })
  assert.equal(result.eligible, false)
  assert.equal(result.scoreBreakdown.availability.coversFullPeriod, false)
})

test('availability is neutral when not collected and missing identity is an automatic rejection gate', () => {
  const job = { status: 'OPEN', startDate: '2026-12-10', endDate: '2026-12-12', requiredSkills: [] }
  const result = scoreApplication({ appliedAt: '2026-12-01', experienceYears: 5 }, job)
  assert.equal(result.scoreBreakdown.availability.score, 70)
  assert.equal(result.eligible, false)
  assert.match(result.decisionReason, /Missing applicant name/)
})

test('explicit availability dates must cover each job date and closed jobs are rejected', () => {
  const result = scoreApplication({ fullName: 'Applicant Three', phone: '0712345678', skills: [], experienceYears: 5, availabilityDates: ['2026-12-10', '2026-12-12'] }, {
    status: 'CLOSED', requiredSkills: [], startDate: '2026-12-10', endDate: '2026-12-12',
  })
  assert.equal(result.eligible, false)
  assert.equal(result.scoreBreakdown.availability.coversFullPeriod, false)
  assert.equal(result.decisionReason, 'Job already filled or closed')
})

test('rank ordering uses score then first-come then stable application id', () => {
  const ranked = rankApplications([
    { _id: 'c', score: 80, appliedAt: '2026-12-01T10:00:00Z' },
    { _id: 'b', score: 80, appliedAt: '2026-12-01T09:00:00Z' },
    { _id: 'a', score: 80, appliedAt: '2026-12-01T09:00:00Z' },
    { _id: 'd', score: 70, appliedAt: '2026-12-01T08:00:00Z' },
  ])
  assert.deepEqual(ranked.map((item) => item._id), ['a', 'b', 'c', 'd'])
})

test('reserve count is twenty percent of positions, with at least one reserve', () => {
  assert.equal(reserveCountFor(1), 1)
  assert.equal(reserveCountFor(5), 1)
  assert.equal(reserveCountFor(10), 2)
})
