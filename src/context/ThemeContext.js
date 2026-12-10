import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react'

const ThemeContext = createContext({ theme: 'system', mode: 'light', setTheme: () => {}, toggleMode: () => {} })

function readPreference() {
  try {
    const saved = window.localStorage.getItem('theme')
    return ['light', 'dark', 'system'].includes(saved) ? saved : 'system'
  } catch (error) {
    return 'system'
  }
}

function systemMode() {
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readPreference)
  const [systemDark, setSystemDark] = useState(systemMode)
  const mode = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme

  const setTheme = useCallback((nextTheme) => {
    if (!['light', 'dark', 'system'].includes(nextTheme)) return
    setThemeState(nextTheme)
    try { window.localStorage.setItem('theme', nextTheme) } catch (error) { /* storage may be unavailable */ }
  }, [])

  const toggleMode = useCallback(() => setTheme(mode === 'dark' ? 'light' : 'dark'), [mode, setTheme])

  useEffect(() => {
    const media = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)')
    if (!media) return undefined
    const handleChange = (event) => setSystemDark(event.matches)
    if (media.addEventListener) media.addEventListener('change', handleChange)
    else media.addListener(handleChange)
    return () => {
      if (media.removeEventListener) media.removeEventListener('change', handleChange)
      else media.removeListener(handleChange)
    }
  }, [])

  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key === 'theme') setThemeState(['light', 'dark', 'system'].includes(event.newValue) ? event.newValue : 'system')
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', mode === 'dark')
    root.classList.remove('theme-light', 'theme-dark')
    root.classList.add(`theme-${mode}`)
    root.dataset.theme = mode
    root.style.colorScheme = mode
  }, [mode])

  const value = useMemo(() => ({ theme, mode, setTheme, toggleMode }), [theme, mode, setTheme, toggleMode])
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  return useContext(ThemeContext)
}
