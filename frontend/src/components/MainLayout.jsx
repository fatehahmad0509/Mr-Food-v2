import { useState } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import AdminLayout from './AdminLayout'
import WelcomeTour, { TOUR_FLAG } from './WelcomeTour'

const NAV = [
  { path: '/',              icon: 'ph-house',                   key: 'home' },
  { path: '/create',        icon: 'ph-chef-hat',                key: 'create' },
  { path: '/history',       icon: 'ph-clock-counter-clockwise', key: 'history' },
  { path: '/calorie',       icon: 'ph-fire',                    key: 'calorie' },
  { path: '/chefbot',       icon: 'ph-robot',                   key: 'chefbot' },
  { path: '/suggest',       icon: 'ph-shuffle',                 key: 'suggest' },
  { path: '/calorie-photo', icon: 'ph-camera',                  key: 'caloriePhoto' },
  { path: '/leaderboard',   icon: 'ph-trophy',                  key: 'leaderboard' },
  { path: '/profile',       icon: 'ph-user',                    key: 'profile' },
]

export default function MainLayout() {
  const { user } = useAuth()

  // Admin users only see the admin panel
  if (user?.role === 'admin') {
    return <AdminLayout />
  }

  return <UserLayout />
}

function UserLayout() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const isActive = (path) => pathname === path
  const [showTour, setShowTour] = useState(() => localStorage.getItem(TOUR_FLAG) === '1')

  const closeTour = () => {
    localStorage.removeItem(TOUR_FLAG)
    setShowTour(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100dvh', overflow: 'hidden' }}>
      <div className="scroll-area" style={{ flex: 1 }}>
        <Outlet />
      </div>
      <nav className="bottom-nav">
        {NAV.map(item => (
          <div
            key={item.path}
            className={`nav-item ${isActive(item.path) ? 'active' : ''}`}
            onClick={() => navigate(item.path)}
          >
            <i className={`ph ${item.icon}`} />
            <span>{t(`nav.${item.key}`)}</span>
          </div>
        ))}
      </nav>
      <AnimatePresence>
        {showTour && <WelcomeTour onClose={closeTour} />}
      </AnimatePresence>
    </div>
  )
}
