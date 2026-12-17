import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'

// Wake the (free-tier) backend while the visitor is still on the landing/login screen
fetch(String(import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/(api)?\/?$/, '') + '/api/auth/config').catch(() => {})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)