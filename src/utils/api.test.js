function jsonResponse(body) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    json: async () => body,
  }
}

describe('API response cache', () => {
  beforeEach(() => {
    jest.resetModules()
    sessionStorage.clear()
    localStorage.clear()
    window.fetch = jest.fn().mockResolvedValue(jsonResponse([{ id: 'produce-1' }]))
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  test('reuses short-lived produce data after a page reload', async () => {
    const firstRequest = require('./api').apiRequest
    const firstResult = await firstRequest('/produce?limit=8&page=1')
    const fetchMock = window.fetch
    const initialCallCount = fetchMock.mock.calls.length

    jest.resetModules()
    const callsBeforeReloadRequest = fetchMock.mock.calls.length
    const requestAfterReload = require('./api').apiRequest
    const secondResult = await requestAfterReload('/produce?limit=8&page=1')

    expect(secondResult).toEqual(firstResult)
    expect(initialCallCount).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(callsBeforeReloadRequest)
  })

  test('invalidates cached produce data after a produce mutation', async () => {
    const { apiRequest } = require('./api')
    await apiRequest('/produce?limit=8&page=1')

    window.fetch.mockResolvedValueOnce(jsonResponse({ message: 'Produce updated' }))
    await apiRequest('/produce/produce-1', { method: 'PATCH', body: '{}' })

    expect(sessionStorage.getItem('dkut_api_cache:GET:/produce?limit=8&page=1')).toBeNull()
  })
})
