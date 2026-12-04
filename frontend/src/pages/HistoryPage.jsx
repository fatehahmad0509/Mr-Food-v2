import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import api from '../api/client'
import RecipeCard from '../components/RecipeCard'

export default function HistoryPage() {
  const { t } = useTranslation()
  const [recipes, setRecipes] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get('/recipe/history')
      .then(r => setRecipes(r.data || []))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <div className="page-header">
          <h1>{t('history.title')}</h1>
          <p>{t('history.subtitle')}</p>
        </div>

        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><div className="spinner" /></div>
        ) : recipes.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text2)', border: '1px dashed var(--border)', borderRadius: 'var(--radius)' }}>
            <i className="ph ph-clock-counter-clockwise" style={{ fontSize: 48, display: 'block', marginBottom: 12, opacity: 0.4 }} />
            {t('history.empty')}
          </div>
        ) : (
          recipes.map((r, i) => (
            <motion.div key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
              <RecipeCard recipe={r} />
            </motion.div>
          ))
        )}
      </motion.div>
    </div>
  )
}
