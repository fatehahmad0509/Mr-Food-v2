import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'

// Shown once, right after a new account is verified (see OnboardingPage).
export const TOUR_FLAG = 'mrfood_show_tour'

// `nav` points at the bottom-nav entry the slide is about, so the user learns
// where to find it. Icons match the ones used in MainLayout.
const SLIDES = [
  { key: 'welcome',      icon: 'ph-hand-waving' },
  { key: 'create',       icon: 'ph-chef-hat',                nav: 'create' },
  { key: 'history',      icon: 'ph-clock-counter-clockwise', nav: 'history' },
  { key: 'calorie',      icon: 'ph-fire',                    nav: 'calorie' },
  { key: 'caloriePhoto', icon: 'ph-camera',                  nav: 'caloriePhoto' },
  { key: 'chefbot',      icon: 'ph-robot',                   nav: 'chefbot' },
  { key: 'suggest',      icon: 'ph-shuffle',                 nav: 'suggest' },
  { key: 'leaderboard',  icon: 'ph-trophy',                  nav: 'leaderboard' },
  { key: 'profile',      icon: 'ph-user',                    nav: 'profile' },
  { key: 'ready',        icon: 'ph-rocket-launch' },
]

const variants = {
  enter: (dir) => ({ opacity: 0, x: dir > 0 ? 80 : -80 }),
  center: { opacity: 1, x: 0 },
  exit: (dir) => ({ opacity: 0, x: dir > 0 ? -80 : 80 }),
}

export default function WelcomeTour({ onClose }) {
  const { t } = useTranslation()
  const [[index, dir], setState] = useState([0, 1])
  const slide = SLIDES[index]
  const isLast = index === SLIDES.length - 1

  const go = (n) => {
    const next = index + n
    if (next < 0) return
    if (next >= SLIDES.length) return onClose()
    setState([next, n])
  }

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <motion.div
      role="dialog" aria-modal="true" aria-label={t('tour.ariaLabel')}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, zIndex: 5000, background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}
    >
      {/* Header: progress dots + skip */}
      <div style={{ display: 'flex', alignItems: 'center', padding: '16px 20px 0', paddingTop: 'calc(env(safe-area-inset-top,0px) + 16px)', minHeight: 48 }}>
        <div className="ob-dots" style={{ marginBottom: 0, flex: 1, justifyContent: 'flex-start', flexWrap: 'wrap' }}>
          {SLIDES.map((s, i) => (
            <div key={s.key} className={`ob-dot ${i === index ? 'active' : ''}`} />
          ))}
        </div>
        {!isLast && (
          <button onClick={onClose}
            style={{ background: 'none', border: 'none', color: 'var(--text2)', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', padding: '6px 0 6px 12px' }}>
            {t('tour.skip')}
          </button>
        )}
      </div>

      {/* Slide */}
      <div className="ob-content" style={{ overflow: 'hidden' }}>
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div
            key={slide.key} custom={dir} variants={variants}
            initial="enter" animate="center" exit="exit"
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.4}
            onDragEnd={(_, info) => {
              if (info.offset.x < -60 || info.velocity.x < -400) go(1)
              else if (info.offset.x > 60 || info.velocity.x > 400) go(-1)
            }}
            style={{ width: '100%', maxWidth: 420, textAlign: 'center', touchAction: 'pan-y', cursor: 'grab' }}
          >
            <div style={{ width: 112, height: 112, borderRadius: 32, background: 'var(--primary-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 28px' }}>
              <i className={`ph ${slide.icon}`} style={{ fontSize: 56, color: 'var(--primary)' }} />
            </div>
            <div className="ob-title">{t(`tour.slides.${slide.key}.title`)}</div>
            <div className="ob-desc">{t(`tour.slides.${slide.key}.desc`)}</div>

            {slide.nav && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 24, padding: '8px 14px', borderRadius: 999, background: 'var(--surface)', border: '1px solid var(--border)', fontSize: 13, color: 'var(--text2)' }}>
                {t('tour.findIn')}
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--primary)', fontWeight: 700 }}>
                  <i className={`ph ${slide.icon}`} style={{ fontSize: 16 }} />
                  {t(`nav.${slide.nav}`)}
                </span>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Footer buttons */}
      <div className="ob-footer">
        {index > 0 && (
          <button className="btn" onClick={() => go(-1)}
            style={{ flex: '0 0 auto', width: 'auto', padding: '0 20px', background: 'var(--surface2)', color: 'var(--text)' }}
            aria-label={t('tour.back')}>
            <i className="ph ph-arrow-left" style={{ fontSize: 18 }} />
          </button>
        )}
        <button className="btn" onClick={() => go(1)} style={{ flex: 1 }}>
          {isLast ? t('tour.start') : t('tour.next')}
          {!isLast && <i className="ph ph-arrow-right" style={{ fontSize: 18 }} />}
        </button>
      </div>
    </motion.div>
  )
}
