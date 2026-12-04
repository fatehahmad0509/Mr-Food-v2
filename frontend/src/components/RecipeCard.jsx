import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'
import { formatDate, getLang } from '../utils/format'

export default function RecipeCard({ recipe }) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const lang = getLang(i18n)

  return (
    <div className="recipe-card anim-fade-up">
      <div className="recipe-card-header" onClick={() => setOpen(o => !o)}>
        <div>
          <div className="recipe-card-title">{recipe.name}</div>
          <div className="recipe-card-meta">
            {recipe.calories && <span><i className="ph ph-fire" style={{ marginRight: 3 }} />{recipe.calories}</span>}
            {recipe.created_at && <span>{formatDate(recipe.created_at, lang)}</span>}
            {recipe.is_diet && <span className="diet-badge"><i className="ph ph-leaf" />{t('common.diet')}</span>}
          </div>
        </div>
        <i className={`ph ${open ? 'ph-caret-up' : 'ph-caret-down'}`} style={{ fontSize: 18, color: 'var(--text3)', flexShrink: 0 }} />
      </div>

      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} style={{ overflow: 'hidden' }}>
            <div className="recipe-card-body">
              {recipe.ingredients?.length > 0 && (
                <>
                  <div className="recipe-section-label">{t('create.ingredients')}</div>
                  <ul className="recipe-list">
                    {recipe.ingredients.map((ing, i) => <li key={i}>{ing}</li>)}
                  </ul>
                </>
              )}
              {recipe.steps?.length > 0 && (
                <>
                  <div className="recipe-section-label">{t('create.steps')}</div>
                  <ol style={{ paddingLeft: 18 }}>
                    {recipe.steps.map((step, i) => (
                      <li key={i} style={{ fontSize: 14, color: 'var(--text2)', marginBottom: 6, lineHeight: 1.5 }}>{step}</li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
