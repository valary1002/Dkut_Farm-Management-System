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
const PERSISTED_CACHE_PREFIX = 'dkut_api_cache:'
const CACHE_TTL_BY_PATH = {
  '/produce': 60_000,
  '/produce/categories': 60_000,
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

function removePersistedCache(key) {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(`${PERSISTED_CACHE_PREFIX}${key}`)
  } catch (error) {
    console.warn('Unable to clear the saved API cache:', error)
  }
}

function invalidateListCache(pathPrefix) {
  const matchesPath = (key) => {
    const path = key.slice(key.indexOf(':') + 1).split('?')[0]
    return path === pathPrefix || path.startsWith(`${pathPrefix}/`)
  }
  for (const key of requestCache.keys()) {
    if (key.startsWith('GET:') && matchesPath(key)) requestCache.delete(key)
  }
  if (typeof window === 'undefined') return
  try {
    for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
      const storageKey = window.sessionStorage.key(index)
      if (!storageKey || !storageKey.startsWith(PERSISTED_CACHE_PREFIX)) continue
      const cacheKey = storageKey.slice(PERSISTED_CACHE_PREFIX.length)
      if (cacheKey.startsWith('GET:') && matchesPath(cacheKey)) {
        window.sessionStorage.removeItem(storageKey)
      }
    }
  } catch (error) {
    console.warn('Unable to invalidate the saved API cache:', error)
  }
}

export function clearApiCache() {
  requestCache.clear()
  if (typeof window === 'undefined') return
  try {
    for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = window.sessionStorage.key(index)
      if (key && key.startsWith(PERSISTED_CACHE_PREFIX)) window.sessionStorage.removeItem(key)
    }
  } catch (error) {
    console.warn('Unable to clear the saved API cache:', error)
  }
}

function getPersistedCache(key) {
  if (typeof window === 'undefined') return null
  const storageKey = `${PERSISTED_CACHE_PREFIX}${key}`
  try {
    const serialized = window.sessionStorage.getItem(storageKey)
    if (!serialized) return null
    const entry = JSON.parse(serialized)
    if (!entry || entry.expiresAt <= Date.now()) {
      window.sessionStorage.removeItem(storageKey)
      return null
    }
    return entry
  } catch (error) {
    console.warn('Unable to read the saved API cache:', error)
    try {
      window.sessionStorage.removeItem(storageKey)
    } catch (removeError) {
      console.warn('Unable to remove the invalid saved API cache:', removeError)
    }
    return null
  }
}

function cacheResponse(key, value, ttl) {
  const now = Date.now()
  for (const [cacheKey, entry] of requestCache.entries()) {
    if (entry.expiresAt <= now) requestCache.delete(cacheKey)
  }
  if (requestCache.size >= 100) requestCache.delete(requestCache.keys().next().value)
  const entry = { value, expiresAt: now + ttl }
  requestCache.set(key, entry)
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(`${PERSISTED_CACHE_PREFIX}${key}`, JSON.stringify(entry))
  } catch (error) {
    console.warn('Unable to save the API response cache:', error)
  }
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

  const { noCache = false, ...requestOptions } = options
  const method = String(options.method || 'GET').toUpperCase()
  const requestKey = `${method}:${path}`
  const ttl = method === 'GET' && !noCache ? cacheDuration(path) : 0
  const cached = ttl > 0
    ? requestCache.get(requestKey) || getPersistedCache(requestKey)
    : null
  if (cached && !requestCache.has(requestKey)) requestCache.set(requestKey, cached)
  if (cached && cached.expiresAt > Date.now()) return cached.value
  if (cached) {
    requestCache.delete(requestKey)
    removePersistedCache(requestKey)
  }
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
        response = await fetch(`${API_BASE_URL}${path}`, { ...requestOptions, method, headers })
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
      if (method !== 'GET') {
        if (path.startsWith('/produce')) invalidateListCache('/produce')
        if (path.startsWith('/jobs')) invalidateListCache('/jobs')
      }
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

export function uploadFile(path, body, { signal, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    if (!configuredApiUrl && process.env.NODE_ENV === 'production') {
      reject(new Error('REACT_APP_API_URL is not configured for this production build.'))
      return
    }

    const xhr = new XMLHttpRequest()
    const token = getAuthToken()
    let settled = false
    const finish = (callback, value) => {
      if (settled) return
      settled = true
      if (signal) signal.removeEventListener('abort', abortRequest)
      callback(value)
    }
    const abortRequest = () => {
      xhr.abort()
      const error = new Error('Image upload cancelled.')
      error.isAborted = true
      finish(reject, error)
    }

    xhr.open('POST', `${API_BASE_URL}${path}`, true)
    xhr.setRequestHeader('Accept', 'application/json')
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.round((event.loaded / event.total) * 100))
      }
    }
    xhr.onerror = () => finish(reject, Object.assign(new Error('Unable to reach the upload service. Render may be waking; wait a minute and retry.'), { isNetworkError: true }))
    xhr.onabort = () => {
      const error = new Error('Image upload cancelled.')
      error.isAborted = true
      finish(reject, error)
    }
    xhr.onload = () => {
      let response = null
      try { response = JSON.parse(xhr.responseText || 'null') } catch (error) { response = null }
      if (xhr.status < 200 || xhr.status >= 300 || response?.success === false) {
        if (xhr.status === 401 && token) {
          setStoredAuthToken(null)
          window.dispatchEvent(new Event('dkut:auth-expired'))
        }
        const message = xhr.status === 401
          ? 'Your session expired. Sign in again and retry the upload.'
          : response?.message || `Image upload failed (${xhr.status || 'unknown status'}). Please retry.`
        finish(reject, Object.assign(new Error(message), { status: xhr.status }))
        return
      }
      if (!response || typeof response !== 'object') {
        finish(reject, new Error('The upload service returned an unreadable response. Retry the upload.'))
        return
      }
      if (typeof onProgress === 'function') onProgress(100)
      finish(resolve, response)
    }
    if (signal && signal.aborted) {
      abortRequest()
      return
    }
    if (signal) signal.addEventListener('abort', abortRequest, { once: true })
    xhr.send(body)
  })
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
