import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'
import { showToast } from '../components/Toast'
import api from '../api/client'
import { translateApiMessage } from '../utils/apiMessages'

// Lazy-load food photos from the public foods.json
let foodsData = null
async function getFoodsData() {
  if (foodsData) return foodsData
  try {
    const r = await fetch('/foods.json')
    foodsData = await r.json()
  } catch {
    foodsData = { foods: [] }
  }
  return foodsData
}

export default function SuggestPage() {
  const { t } = useTranslation()
  const [isDiet, setIsDiet] = useState(false)
  const [loading, setLoading] = useState(false)
  const [food, setFood] = useState(null)
  const [foodImage, setFoodImage] = useState(null)
  const [limit, setLimit] = useState({ used: 0, limit: null })

  // Daily limit as reported by the backend (null until loaded; the backend enforces it anyway)
  const dailyLimit = limit.limit
  const atLimit = dailyLimit != null && limit.used >= dailyLimit

  useEffect(() => {
    api.get('/food-suggest/limit').then(r => setLimit(r.data)).catch(() => {})
  }, [])

  const pct = dailyLimit ? Math.min(100, (limit.used / dailyLimit) * 100) : 0

  const handleSuggest = async () => {
    if (atLimit) { showToast(t('toasts.dailyLimitReached'), 'error'); return }
    setLoading(true)
    setFood(null)
    setFoodImage(null)
    try {
      const { data } = await api.get(`/food-suggest?is_diet=${isDiet}`)
      setFood(data)
      setLimit(l => ({ ...l, used: l.used + 1 }))

      // Look up the photo in foods.json by id
      const db = await getFoodsData()
      const match = db.foods?.find(f => f.id === data.id)
      if (match?.image) setFoodImage(match.image)
    } catch (err) {
      showToast(translateApiMessage(err.response?.data?.detail, t) || t('common.error'), 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <div className="page-header">
          <h1>{t('suggest.title')}</h1>
          <p>{t('suggest.subtitle')}</p>
        </div>

        <div className="limit-card">
          <div className="limit-header">
            <span>{t('suggest.dailyLimit')}</span>
            <span className="count">{limit.used} / {dailyLimit ?? '–'}</span>
          </div>
          <div className="progress-bg"><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
        </div>

        <div className="switch-card" style={{ marginBottom: 16 }}>
          <div className="switch-info">
            <div className="title"><i className="ph ph-leaf" style={{ marginRight: 6, color: 'var(--success)' }} />{t('suggest.dietMode')}</div>
            <div className="sub">{t('suggest.dietSubtitle')}</div>
          </div>
          <label className="toggle">
            <input type="checkbox" checked={isDiet} onChange={e => setIsDiet(e.target.checked)} />
            <span className="toggle-slider" />
          </label>
        </div>

        <button className="btn" onClick={handleSuggest} disabled={loading || atLimit}>
          {loading ? (
            <><span className="spinner" style={{ width: 18, height: 18 }} />{t('suggest.searching')}</>
          ) : (
            <><i className="ph ph-shuffle" style={{ fontSize: 20 }} />{t('suggest.button')}</>
          )}
        </button>

        <AnimatePresence mode="wait">
          {food ? (
            <motion.div key={food.id} initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 300, damping: 25 }}
              className="card" style={{ marginTop: 24, overflow: 'hidden', padding: 0 }}>
              {/* Food image */}
              {foodImage ? (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ width: '100%', height: 200, overflow: 'hidden', background: 'var(--surface2)' }}>
                  <img src={foodImage} alt={food.food_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </motion.div>
              ) : (
                <div style={{ width: '100%', height: 160, background: 'linear-gradient(135deg, var(--primary-dim), var(--surface2))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <i className="ph ph-fork-knife" style={{ fontSize: 64, color: 'var(--primary)', opacity: 0.5 }} />
                </div>
              )}

              <div style={{ padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.2 }}>{food.food_name}</div>
                    {food.is_diet && (
                      <div className="diet-badge" style={{ marginTop: 8 }}>
                        <i className="ph ph-leaf" />{t('common.diet')}
                      </div>
                    )}
                  </div>
                  <motion.div animate={{ rotate: [0, 10, -10, 0] }} transition={{ duration: 0.5, delay: 0.3 }}
                    style={{ fontSize: 48 }}>
                    {food.is_diet ? '🥗' : '🍽️'}
                  </motion.div>
                </div>
              </div>
            </motion.div>
          ) : !loading && (
            <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
              style={{ textAlign: 'center', padding: '32px 20px', color: 'var(--text2)', fontSize: 14, border: '1px dashed var(--border)', borderRadius: 'var(--radius)', marginTop: 24 }}>
              <i className="ph ph-shuffle" style={{ fontSize: 48, display: 'block', marginBottom: 10, opacity: 0.3 }} />
              {t('suggest.empty')}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}
