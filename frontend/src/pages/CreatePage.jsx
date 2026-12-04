import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'
import { useAuth } from '../context/AuthContext'
import { showToast } from '../components/Toast'
import api from '../api/client'
import { translateApiMessage } from '../utils/apiMessages'
import RecipeCard from '../components/RecipeCard'
import { getLang, splitLastWord } from '../utils/format'

export default function CreatePage() {
  const { t, i18n } = useTranslation()
  const { refreshUser } = useAuth()
  const [foodName, setFoodName] = useState('')
  const [isDiet, setIsDiet] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [recipe, setRecipe] = useState(null)
  const [limit, setLimit] = useState({ used: 0, limit: null })

  // Daily limit as reported by the backend (null until loaded; the backend enforces it anyway)
  const dailyLimit = limit.limit
  const atLimit = dailyLimit != null && limit.used >= dailyLimit

  useEffect(() => {
    api.get('/recipe/limit').then(r => setLimit(r.data)).catch(() => {})
  }, [])

  const pct = dailyLimit ? Math.min(100, (limit.used / dailyLimit) * 100) : 0
  // Highlight the last word of the title, whatever the language is
  const [titleHead, titleTail] = splitLastWord(t('create.title'))

  const handleGenerate = async () => {
    if (!foodName.trim()) return
    setError('')
    setLoading(true)
    setRecipe(null)
    try {
      const { data } = await api.post('/recipe/generate', { food_name: foodName, is_diet: isDiet, language: getLang(i18n) })
      setRecipe(data)
      setLimit(l => ({ ...l, used: l.used + 1 }))
      refreshUser()
      showToast(t('toasts.recipeReady'))
    } catch (err) {
      setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <div className="page-header">
          <h1>{titleHead} <span style={{ color: 'var(--primary)' }}>{titleTail}</span></h1>
          <p>{t('create.subtitle')}</p>
        </div>

        <div className="limit-card">
          <div className="limit-header">
            <span>{t('create.dailyUsage')}</span>
            <span className="count">{limit.used} / {dailyLimit ?? '–'}</span>
          </div>
          <div className="progress-bg"><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
        </div>

        <div className="form-group">
          <label className="label">{t('create.foodName')}</label>
          <div className="input-wrap">
            <i className="ph ph-chef-hat icon-left" />
            <input className="input has-left" value={foodName} onChange={e => setFoodName(e.target.value)}
              placeholder={t('create.placeholder')}
              onKeyDown={e => e.key === 'Enter' && handleGenerate()}
              maxLength={150} />
          </div>
        </div>

        <div className="switch-card">
          <div>
            <div className="switch-info">
              <div className="title"><i className="ph ph-leaf" style={{ marginRight: 6, color: 'var(--success)' }} />{t('create.dietMode')}</div>
              <div className="sub">{t('create.dietSubtitle')}</div>
            </div>
          </div>
          <label className="toggle">
            <input type="checkbox" checked={isDiet} onChange={e => setIsDiet(e.target.checked)} />
            <span className="toggle-slider" />
          </label>
        </div>

        {error && <div className="msg error">{error}</div>}

        <button className="btn" onClick={handleGenerate} disabled={loading || !foodName.trim() || atLimit}>
          {loading ? (
            <><span className="spinner" style={{ width: 18, height: 18 }} />{t('create.generating')}</>
          ) : (
            <><i className="ph ph-sparkle" style={{ fontSize: 20 }} />{t('create.generate')}</>
          )}
        </button>

        <AnimatePresence>
          {recipe && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} style={{ marginTop: 20 }}>
              <RecipeCard recipe={{ ...recipe, created_at: new Date().toISOString() }} />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}
