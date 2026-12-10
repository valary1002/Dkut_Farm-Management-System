import React, { Suspense } from 'react'
import ReactDOM from 'react-dom'
import './assets/css/tailwind.output.css'
import App from './App'
import { SidebarProvider } from './context/SidebarContext'
import ThemedSuspense from './components/ThemedSuspense'
import { Windmill } from '@windmill/react-ui'
import * as serviceWorker from './serviceWorker'
import ErrorBoundary from './components/ErrorBoundary'
import { ThemeProvider } from './context/ThemeContext'



ReactDOM.render(
  <ErrorBoundary message="The farm app ran into a problem. Your saved data is safe. Retry to continue.">
    <SidebarProvider>
      <Suspense fallback={<ThemedSuspense />}>
        <Windmill usePreferences>
          <ThemeProvider>
            <App />
          </ThemeProvider>
        </Windmill>
      </Suspense>
    </SidebarProvider>
  </ErrorBoundary>,
  document.getElementById('root')
)

serviceWorker.unregister()
