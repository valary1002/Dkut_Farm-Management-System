import React from 'react'

class ErrorBoundary extends React.Component {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error) {
    console.error('UI render failure:', error?.name || 'Error')
  }

  retry = () => {
    if (this.props.onReset) this.props.onReset()
    this.setState({ hasError: false })
  }

  render() {
    if (!this.state.hasError) return this.props.children
    const message = this.props.message || 'This part of the farm app had a problem. Try again.'
    return (
      <section className="dkut-panel my-4 p-5" role="alert" aria-live="assertive">
        <p className="font-semibold text-gray-900 dark:text-gray-100">{message}</p>
        <button type="button" className="mt-3 rounded-lg bg-primary-700 px-3 py-2 text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-primary-500" onClick={this.retry}>Retry</button>
      </section>
    )
  }
}

export default ErrorBoundary