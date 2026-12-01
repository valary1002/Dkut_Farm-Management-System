let dashboardCache = null

function getDashboardCache() {
  if (!dashboardCache || dashboardCache.expiresAt <= Date.now()) return null
  return dashboardCache.value
}

function setDashboardCache(value) {
  dashboardCache = { value, expiresAt: Date.now() + 15_000 }
}

function invalidateDashboardCache() {
  dashboardCache = null
}

module.exports = { getDashboardCache, setDashboardCache, invalidateDashboardCache }
