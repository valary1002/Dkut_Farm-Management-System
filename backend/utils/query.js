function paginationFromQuery(query, defaultLimit = 50) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1)
  const requestedLimit = Number.parseInt(query.limit, 10)
  const limit = Math.min(100, Math.max(1, requestedLimit || defaultLimit))
  return { page, limit, skip: (page - 1) * limit }
}

function escapedRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

module.exports = { paginationFromQuery, escapedRegex }
