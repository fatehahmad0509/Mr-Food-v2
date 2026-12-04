import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { useAuth } from '../context/AuthContext'
import api from '../api/client'
import RecipeCard from '../components/RecipeCard'
import { splitLastWord } from '../utils/format'

function greeting(t) {
  const h = new Date().getHours()
  if (h >= 5 && h < 12) return t('home.goodMorning')
  if (h >= 12 && h < 18) return t('home.goodAfternoon')
  if (h >= 18 && h < 22) return t('home.goodEvening')
  return t('home.goodNight')
}

export default function HomePage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [lastRecipe, setLastRecipe] = useState(null)
  const [limit, setLimit] = useState({ used: 0, limit: null })

  useEffect(() => {
    api.get('/recipe/history').then(r => setLastRecipe(r.data?.[0] || null)).catch(() => {})
    api.get('/recipe/limit').then(r => setLimit(r.data)).catch(() => {})
  }, [])

  // Daily limit as reported by the backend (null until loaded; the backend enforces it anyway)
  const dailyLimit = limit.limit
  // Highlight the last word of the question, whatever the language is
  const [questionHead, questionTail] = splitLastWord(t('home.question'))
  const pct = dailyLimit ? Math.min(100, (limit.used / dailyLimit) * 100) : 0

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
        <div style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 14, color: 'var(--text2)' }}>{greeting(t)}, {user?.full_name || user?.username} 👋</div>
          <h1 style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{questionHead} <span style={{ color: 'var(--primary)' }}>{questionTail}</span></h1>
        </div>

        <div className="stat-grid">
          {[
            { label: t('home.level'), value: `${t('common.levelShort')} ${user?.level || 1}`, color: 'var(--primary)' },
            { label: t('home.xp'), value: `${user?.xp || 0} XP`, color: 'var(--primary)' },
            { label: t('home.streak'), value: `${user?.streak || 0} 🔥`, color: '#ff6b35' },
          ].map((s, i) => (
            <motion.div key={i} className="stat-chip" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}>
              <div className="value" style={{ color: s.color }}>{s.value}</div>
              <div className="label">{s.label}</div>
            </motion.div>
          ))}
        </div>

        <div className="limit-card">
          <div className="limit-header">
            <span>{t('home.dailyLimit')}</span>
            <span className="count">{limit.used} / {dailyLimit ?? '–'}</span>
          </div>
          <div className="progress-bg"><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
        </div>

        <button className="btn" onClick={() => navigate('/create')} style={{ marginBottom: 24 }}>
          <i className="ph ph-chef-hat" style={{ fontSize: 20 }} />
          {t('home.newRecipe')}
        </button>

        <div className="section-title">
          <span>{t('home.recentRecipes')}</span>
          <span className="section-link" onClick={() => navigate('/history')}>{t('home.seeAll')}</span>
        </div>

        {lastRecipe ? (
          <RecipeCard recipe={lastRecipe} />
        ) : (
          <div style={{ textAlign: 'center', padding: 24, color: 'var(--text2)', fontSize: 14, border: '1px dashed var(--border)', borderRadius: 'var(--radius)' }}>
            {t('home.noRecipe')}
          </div>
        )}
      </motion.div>
    </div>
  )
}
