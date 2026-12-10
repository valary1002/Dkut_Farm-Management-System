import { useEffect } from 'react'

export default function DialogEnvironment() {
  useEffect(() => {
    const root = document.documentElement
    const body = document.body
    const previousRootOverflow = root.style.overflow
    const previousBodyOverflow = body.style.overflow

    const syncDialogState = () => {
      const isOpen = Boolean(body.querySelector('[role="dialog"]'))
      root.classList.toggle('app-dialog-open', isOpen)
      body.classList.toggle('app-dialog-open', isOpen)
      root.style.overflow = isOpen ? 'hidden' : previousRootOverflow
      body.style.overflow = isOpen ? 'hidden' : previousBodyOverflow
    }

    const observer = new MutationObserver(syncDialogState)
    observer.observe(body, { childList: true, subtree: true, attributes: true, attributeFilter: ['role', 'aria-hidden'] })
    syncDialogState()
    return () => {
      observer.disconnect()
      root.classList.remove('app-dialog-open')
      body.classList.remove('app-dialog-open')
      root.style.overflow = previousRootOverflow
      body.style.overflow = previousBodyOverflow
    }
  }, [])

  return null
}