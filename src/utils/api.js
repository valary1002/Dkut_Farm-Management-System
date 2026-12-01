const configuredApiUrl = String(process.env.REACT_APP_API_URL || '').trim()
const rawApiUrl = configuredApiUrl ||
  (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5000/api')

const normalizedApiUrl = rawApiUrl.replace(/\/+$/, '')
  .replace(/\/api\/health$/, '/api')
  .replace(/\/health$/, '/api')
  .replace(/\/api\/api$/, '/api')
const API_BASE_URL = normalizedApiUrl && !normalizedApiUrl.endsWith('/api')
  ? `${normalizedApiUrl}/api`
  : normalizedApiUrl

const requestCache = new Map()
const inFlightRequests = new Map()
const CACHE_TTL_BY_PATH = {
  '/produce': 60_000,
  '/jobs': 30_000,
}

function cacheDuration(path) {
  const endpoint = path.split('?')[0]
  return CACHE_TTL_BY_PATH[endpoint] || 0
}

function invalidateOrderCaches() {
  for (const key of requestCache.keys()) {
    if (key.startsWith('GET:/reports/dashboard') || key.startsWith('GET:/orders')) {
      requestCache.delete(key)
    }
  }
}

export function clearApiCache() {
  requestCache.clear()
}

function cacheResponse(key, value, ttl) {
  const now = Date.now()
  for (const [cacheKey, entry] of requestCache.entries()) {
    if (entry.expiresAt <= now) requestCache.delete(cacheKey)
  }
  if (requestCache.size >= 100) requestCache.delete(requestCache.keys().next().value)
  requestCache.set(key, { value, expiresAt: now + ttl })
}

function wait(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds))
}

export async function apiRequest(path, options = {}) {
  if (!configuredApiUrl && process.env.NODE_ENV === 'production') {
    const error = new Error('REACT_APP_API_URL is not configured for this production build.')
    console.error('API configuration error:', error)
    throw error
  }

  const method = String(options.method || 'GET').toUpperCase()
  const requestKey = `${method}:${path}`
  const ttl = method === 'GET' ? cacheDuration(path) : 0
  const cached = ttl > 0 ? requestCache.get(requestKey) : null
  if (cached && cached.expiresAt > Date.now()) return cached.value
  if (cached) requestCache.delete(requestKey)
  if (method === 'GET' && inFlightRequests.has(requestKey)) {
    return inFlightRequests.get(requestKey)
  }

  const token = getAuthToken()
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData
  const headers = {
    Accept: 'application/json',
    ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
  }

  if (token) headers.Authorization = `Bearer ${token}`

  const requestPromise = (async () => {
    let response
    let attempt = 0
    while (true) {
      try {
        response = await fetch(`${API_BASE_URL}${path}`, { ...options, method, headers })
      } catch (requestError) {
        if (requestError.name === 'AbortError' || options.signal?.aborted) {
          const error = new Error('Request was cancelled.')
          error.isAborted = true
          throw error
        }
        const retryableRequest = method === 'GET' || (method === 'POST' && path === '/auth/login')
        if (retryableRequest && attempt < 1) {
          attempt += 1
          await wait(1200)
          continue
        }
        console.error('Network or CORS error while calling', `${API_BASE_URL}${path}`, requestError)
        const error = new Error('Unable to reach the farm service. The server may be waking up; please wait up to a minute and try again.')
        error.isNetworkError = true
        error.cause = requestError
        throw error
      }

      const retryableRequest = method === 'GET' || (method === 'POST' && path === '/auth/login')
      if (retryableRequest && [502, 503, 504].includes(response.status) && attempt < 1) {
        attempt += 1
        await wait(1200)
        continue
      }

      const contentType = response.headers.get('content-type') || ''
      let body = null
      try {
        body = contentType.includes('application/json') ? await response.json() : null
      } catch (parseError) {
        console.error('Failed to parse API response:', parseError)
      }

      if (!response.ok) {
        const serverMessage = body?.message || `The server returned HTTP ${response.status}`
        console.error('API server error:', {
          url: `${API_BASE_URL}${path}`,
          status: response.status,
          response: body,
        })
        if (response.status === 401 && token) {
          setStoredAuthToken(null)
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('dkut:auth-expired'))
          }
        }
        const error = new Error(response.status === 401
          ? serverMessage
          : response.status >= 500
            ? `Server error (${response.status}): ${serverMessage}`
            : `Request failed (${response.status}): ${serverMessage}`)
        error.status = response.status
        error.isNetworkError = false
        throw error
      }

      if (ttl > 0) cacheResponse(requestKey, body, ttl)
      if (method !== 'GET' && path.startsWith('/orders')) invalidateOrderCaches()
      return body
    }
  })()

  if (method === 'GET') inFlightRequests.set(requestKey, requestPromise)
  try {
    return await requestPromise
  } finally {
    if (inFlightRequests.get(requestKey) === requestPromise) inFlightRequests.delete(requestKey)
  }
}

export function setAuthToken(token) {
  setStoredAuthToken(token, true)
}

export function getAuthToken() {
  return localStorage.getItem('dkut_farm_token') || sessionStorage.getItem('dkut_farm_token')
}

export function setStoredAuthToken(token, rememberMe) {
  clearApiCache()
  localStorage.removeItem('dkut_farm_token')
  sessionStorage.removeItem('dkut_farm_token')
  if (!token) return

  const storage = rememberMe ? localStorage : sessionStorage
  storage.setItem('dkut_farm_token', token)
}
