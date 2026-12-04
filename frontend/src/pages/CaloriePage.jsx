import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'
import { showToast } from '../components/Toast'
import api from '../api/client'
import { translateApiMessage } from '../utils/apiMessages'
import { formatDate, getLang } from '../utils/format'
import { useAuth } from '../context/AuthContext'

// ─── local meal tracker helpers ─────────────────────────────────────────────
// Today's meals are kept in localStorage, one key per user, so switching
// accounts on the same device never shows another account's meals.
// Keyed by username: /api/user/me does not return the user id, and usernames
// are unique (after a username change, that day's list starts empty).
const STORAGE_PREFIX = 'mrfood_daily_meals_'
const LEGACY_STORAGE_KEY = 'mrfood_daily_meals'   // old shared key (all users)

function getTodayKey() {
  // YYYY-MM-DD in local time
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const storageKey = (username) => `${STORAGE_PREFIX}${username.toLowerCase()}`

// Drop the old shared key (its owner is unknown) and any user's list from a
// previous day, so stale entries do not pile up on shared devices.
function cleanupStoredMeals() {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY)
    const today = getTodayKey()
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i)
      if (!key?.startsWith(STORAGE_PREFIX)) continue
      let date
      try { date = JSON.parse(localStorage.getItem(key))?.date } catch {}
      if (date !== today) localStorage.removeItem(key)
    }
  } catch {}
}

function loadMeals(username) {
  cleanupStoredMeals()
  if (!username) return []
  try {
    const raw = localStorage.getItem(storageKey(username))
    if (!raw) return []
    const { meals } = JSON.parse(raw)   // other days were removed above
    return meals || []
  } catch { return [] }
}

function saveMeals(username, meals) {
  if (!username) return
  localStorage.setItem(storageKey(username), JSON.stringify({ date: getTodayKey(), meals }))
}

// ─── component ───────────────────────────────────────────────────────────────
export default function CaloriePage() {
  const { t, i18n } = useTranslation()
  const lang = getLang(i18n)
  const { user } = useAuth()

  // daily goal from user profile (fallback 2000)
  const dailyGoal = user?.daily_calorie_goal || 2000

  // ── local meal state ──
  const [meals, setMeals]       = useState(() => loadMeals(user?.username))
  const [kcalInput, setKcal]    = useState('')
  const [nameInput, setName]    = useState('')
  const kcalRef = useRef(null)

  const totalIntake = meals.reduce((s, m) => s + m.kcal, 0)
  const overGoal    = totalIntake > dailyGoal
  const progress    = Math.min(totalIntake / dailyGoal, 1)

  const addMeal = () => {
    const k = parseFloat(kcalInput)
    if (!k || k <= 0) return
    const now = new Date()
    const time = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`
    const updated = [...meals, { id: Date.now(), kcal: k, name: nameInput.trim() || '—', time }]
    setMeals(updated)
    saveMeals(user?.username, updated)
    setKcal(''); setName('')
    kcalRef.current?.focus()
  }

  const deleteMeal = (id) => {
    const updated = meals.filter(m => m.id !== id)
    setMeals(updated)
    saveMeals(user?.username, updated)
  }

  // ── backend log state ──
  const [bmr,     setBmr]     = useState('')
  const [active,  setActive]  = useState('')
  const [intake,  setIntake]  = useState('')
  const [saving,  setSaving]  = useState(false)
  const [logs,    setLogs]    = useState([])
  const [loadingLogs, setLoadingLogs] = useState(true)

  useEffect(() => {
    api.get('/calorie/log')
      .then(r => {
        const list = r.data || []
        const uniqueByDate = Array.from(new Map(list.map(i => [i.date, i])).values())
        setLogs(uniqueByDate)
      })
      .catch(() => {})
      .finally(() => setLoadingLogs(false))
  }, [])

  const handleSave = async () => {
    if (!bmr || !active || !intake) return
    setSaving(true)
    try {
      const { data } = await api.post('/calorie/log', {
        bmr: parseFloat(bmr),
        active_calories: parseFloat(active),
        intake_calories: parseFloat(intake),
      })
      setLogs(prev => {
        const filtered = prev.filter(i => i.date !== data.date)
        return [data, ...filtered]
      })
      showToast(t('toasts.calorieSaved'))
      setBmr(''); setActive(''); setIntake('')
    } catch (err) {
      showToast(translateApiMessage(err.response?.data?.detail, t) || t('common.error'), 'error')
    } finally { setSaving(false) }
  }

  const deficit = bmr && active && intake
    ? ((parseFloat(bmr) + parseFloat(active)) - parseFloat(intake)).toFixed(0)
    : null

  // progress bar color
  const barColor = overGoal ? 'var(--error)' : 'var(--primary)'

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <div className="page-header">
          <h1>{t('calorie.title')}</h1>
          <p>{t('calorie.subtitle')}</p>
        </div>

        {/* ── DAILY MEAL TRACKER (local) ──────────────────────────────── */}
        <div className="card" style={{ marginBottom: 16 }}>

          {/* header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <i className="ph ph-bowl-food" style={{ fontSize: 20, color: 'var(--primary)' }} />
            <span style={{ fontWeight: 700, fontSize: 15 }}>{t('calorie.todayConsumed')}</span>
          </div>

          {/* progress */}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
            <span style={{ fontWeight: 700, color: overGoal ? 'var(--error)' : 'var(--text)', fontSize: 15 }}>
              {totalIntake} {t('common.kcal')}
            </span>
            <span style={{ color: 'var(--text2)' }}>
              {t('calorie.goal')}: {dailyGoal} {t('common.kcal')}
            </span>
          </div>
          <div style={{ height: 8, background: 'var(--border)', borderRadius: 999, marginBottom: 16, overflow: 'hidden' }}>
            <motion.div
              animate={{ width: `${progress * 100}%` }}
              transition={{ type: 'spring', stiffness: 120, damping: 20 }}
              style={{ height: '100%', background: barColor, borderRadius: 999 }}
            />
          </div>

          {/* input row */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input
              ref={kcalRef}
              className="input"
              type="number"
              value={kcalInput}
              onChange={e => setKcal(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addMeal()}
              placeholder={t('calorie.kcalPlaceholder')}
              style={{ width: 110, flexShrink: 0 }}
              min="1"
              max="10000"
            />
            <input
              className="input"
              value={nameInput}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addMeal()}
              placeholder={t('calorie.mealNamePlaceholder')}
              style={{ flex: 1 }}
            />
            <button
              onClick={addMeal}
              disabled={!kcalInput || parseFloat(kcalInput) <= 0}
              style={{
                width: 46, height: 46, borderRadius: 12, flexShrink: 0,
                background: (!kcalInput || parseFloat(kcalInput) <= 0) ? 'var(--border)' : 'var(--primary)',
                color: '#fff', border: 'none', cursor: (!kcalInput || parseFloat(kcalInput) <= 0) ? 'default' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 22, transition: 'background .2s',
              }}
            >
              <i className="ph ph-plus" />
            </button>
          </div>

          {/* over-goal warning */}
          <AnimatePresence>
            {overGoal && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                style={{ overflow: 'hidden', marginBottom: 10 }}
              >
                <div style={{ background: 'rgba(255,82,82,.12)', border: '1px solid var(--error)', borderRadius: 10, padding: '8px 12px', fontSize: 13, color: 'var(--error)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <i className="ph ph-warning" style={{ fontSize: 16 }} />
                  {t('calorie.overGoal', { amount: totalIntake - dailyGoal })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* meal list */}
          <AnimatePresence initial={false}>
            {meals.map((meal) => (
              <motion.div
                key={meal.id}
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 40, height: 0, marginBottom: 0 }}
                transition={{ duration: 0.2 }}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  background: 'var(--bg)', borderRadius: 10, padding: '10px 12px',
                  marginBottom: 8, border: '1px solid var(--border)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--primary)', fontSize: 15 }}>
                    {meal.kcal} {t('common.kcal')}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>{meal.name}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontSize: 12, color: 'var(--text3)' }}>{meal.time}</span>
                  <button
                    onClick={() => deleteMeal(meal.id)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--error)', padding: 4, lineHeight: 1 }}
                  >
                    <i className="ph ph-trash" style={{ fontSize: 18 }} />
                  </button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {meals.length === 0 && (
            <div style={{ textAlign: 'center', padding: '12px 0 4px', color: 'var(--text3)', fontSize: 13 }}>
              {t('calorie.noMealsYet')}
            </div>
          )}
        </div>

        {/* ChefBot tip */}
        <div className="card" style={{ marginBottom: 16, border: '1.5px solid var(--primary)', background: 'var(--primary-dim)', padding: '14px 16px' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <i className="ph ph-robot" style={{ fontSize: 24, color: 'var(--primary)', flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--text)' }}>
              <strong>{t('calorie.chefbotHint')}</strong>
              {' '}{t('calorie.chefbotHintDesc')}
            </div>
          </div>
        </div>

        {/* ── DAILY VALUES (saved to backend) ─────────────────────────── */}
        <div className="card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <i className="ph ph-calculator" style={{ fontSize: 20, color: 'var(--primary)' }} />
            <span style={{ fontWeight: 700, fontSize: 15 }}>{t('calorie.todayValues')}</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
            {[
              { label: t('calorie.bmr'),    icon: 'ph-heartbeat',         value: bmr,    set: setBmr,    ph: '1800' },
              { label: t('calorie.active'), icon: 'ph-person-simple-run', value: active, set: setActive, ph: '300'  },
            ].map(f => (
              /* Bottom-aligned column: if one label wraps to two lines (e.g. long
                 translations), both inputs still sit on the same line */
              <div key={f.label} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
                <label className="label" style={{ fontSize: 12 }}>{f.label} ({t('common.kcal')})</label>
                <div className="input-wrap">
                  <i className={`ph ${f.icon} icon-left`} />
                  <input className="input has-left" type="number" value={f.value}
                    onChange={e => f.set(e.target.value)} placeholder={f.ph} min="0" max="10000" />
                </div>
              </div>
            ))}
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="label">{t('calorie.intake')} ({t('common.kcal')})</label>
            <div className="input-wrap">
              <i className="ph ph-fork-knife icon-left" />
              <input className="input has-left" type="number" value={intake}
                onChange={e => setIntake(e.target.value)} placeholder="1500" min="0" max="10000" />
            </div>
          </div>

          {deficit !== null && (
            <div style={{ marginTop: 12, padding: '12px 14px', background: parseFloat(deficit) >= 0 ? 'rgba(76,175,80,0.1)' : 'rgba(255,82,82,0.1)', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, color: 'var(--text2)' }}>{t('calorie.deficit')}</span>
              <span style={{ fontWeight: 700, color: parseFloat(deficit) >= 0 ? 'var(--success)' : 'var(--error)', fontSize: 16 }}>
                {parseFloat(deficit) >= 0 ? '+' : ''}{deficit} {t('common.kcal')}
              </span>
            </div>
          )}
        </div>

        <button className="btn" onClick={handleSave} disabled={saving || !bmr || !active || !intake}>
          {saving
            ? <span className="spinner" style={{ width: 18, height: 18 }} />
            : <><i className="ph ph-floppy-disk" style={{ fontSize: 18 }} />{t('calorie.save')}</>}
        </button>

        {/* ── HISTORY ─────────────────────────────────────────────────── */}
        <div style={{ marginTop: 24 }}>
          <div className="section-title"><span>{t('calorie.log')}</span></div>
          {loadingLogs ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}>
              <div className="spinner" />
            </div>
          ) : logs.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 24, color: 'var(--text2)', fontSize: 14, border: '1px dashed var(--border)', borderRadius: 'var(--radius)' }}>
              {t('calorie.empty')}
            </div>
          ) : (
            logs.slice(0, 30).map((log, i) => (
              <motion.div key={`${log.id}-${log.date}`}
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.04 }}
                className="card" style={{ marginBottom: 10, padding: '12px 14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    {formatDate(log.date, lang, { day: 'numeric', month: 'long', year: 'numeric' })}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: log.deficit >= 0 ? 'var(--success)' : 'var(--error)' }}>
                    {log.deficit >= 0 ? '+' : ''}{log.deficit?.toFixed(0)} {t('common.kcal')}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 12, fontSize: 12, color: 'var(--text2)' }}>
                  <span>{t('calorie.bmrShort')}: {log.bmr}</span>
                  <span>{t('calorie.activeShort')}: {log.active_calories}</span>
                  <span>{t('calorie.intakeShort')}: {log.intake_calories}</span>
                </div>
              </motion.div>
            ))
          )}
        </div>

      </motion.div>
    </div>
  )
}
