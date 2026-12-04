import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import Splash from './components/Splash'
import LoginPage from './pages/LoginPage'
import OnboardingPage from './pages/OnboardingPage'
import MainLayout from './components/MainLayout'
import HomePage from './pages/HomePage'
import CreatePage from './pages/CreatePage'
import HistoryPage from './pages/HistoryPage'
import CaloriePage from './pages/CaloriePage'
import ChefBotPage from './pages/ChefBotPage'
import SuggestPage from './pages/SuggestPage'
import CaloriePhotoPage from './pages/CaloriePhotoPage'
import LeaderboardPage from './pages/LeaderboardPage'
import ProfilePage from './pages/ProfilePage'
import Toast from './components/Toast'

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <Splash />
  if (!user) return <Navigate to="/login" replace />
  return children
}

function PublicRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <Splash />
  if (user) return <Navigate to="/" replace />
  return children
}

export default function App() {
  const { loading } = useAuth()
  if (loading) return <Splash />

  return (
    <>
      <Toast />
      <Routes>
        <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
        <Route path="/register" element={<PublicRoute><OnboardingPage /></PublicRoute>} />
        <Route path="/" element={<ProtectedRoute><MainLayout /></ProtectedRoute>}>
          <Route index element={<HomePage />} />
          <Route path="create" element={<CreatePage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="calorie" element={<CaloriePage />} />
          <Route path="chefbot" element={<ChefBotPage />} />
          <Route path="suggest" element={<SuggestPage />} />
          <Route path="calorie-photo" element={<CaloriePhotoPage />} />
          <Route path="leaderboard" element={<LeaderboardPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}
