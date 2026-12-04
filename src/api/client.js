import axios from 'axios'

// Set VITE_BACKEND_URL at build time. If it is empty, requests go to /api on the
// same origin (served by a hosting rewrite in production, or the Vite dev proxy).
const BACKEND_URL = (import.meta.env.VITE_BACKEND_URL || '').replace(/\/+$/, '')

const api = axios.create({
  baseURL: `${BACKEND_URL}/api`,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

// The API always answers with JSON. An HTML page means the request never reached
// the backend: usually the hosting has no /api/* rewrite and served index.html
// instead. Treat it as an error so the app does not use the page as data
// (for example, AuthContext would take it for a logged-in user).
function isHtmlResponse(res) {
  const type = res.headers?.['content-type'] || ''
  return type.includes('text/html')
}

// Auto-redirect on 401
api.interceptors.response.use(
  res => {
    if (isHtmlResponse(res)) {
      console.error(`API call to ${res.config?.url} returned HTML instead of JSON. Check the /api/* rewrite to the backend.`)
      return Promise.reject(new Error('API returned HTML instead of JSON'))
    }
    return res
  },
  err => {
    if (err.response?.status === 401) {
      window.dispatchEvent(new Event('auth:logout'))
    }
    return Promise.reject(err)
  }
)

export default api
