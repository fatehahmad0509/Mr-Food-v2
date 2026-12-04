import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'
import { useAuth } from '../context/AuthContext'
import { showToast } from '../components/Toast'
import api from '../api/client'
import { translateApiMessage } from '../utils/apiMessages'
import { getLang } from '../utils/format'

export default function CaloriePhotoPage() {
  const { t, i18n } = useTranslation()
  const { refreshUser } = useAuth()
  const [image, setImage] = useState(null)
  const [preview, setPreview] = useState(null)
  const [details, setDetails] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [limit, setLimit] = useState({ used: 0, limit: null })
  const fileRef = useRef()

  // Daily limit as reported by the backend (null until loaded; the backend enforces it anyway)
  const dailyLimit = limit.limit
  const atLimit = dailyLimit != null && limit.used >= dailyLimit

  useEffect(() => {
    api.get('/calorie-photo/limit').then(r => setLimit(r.data)).catch(() => {})
  }, [])

  const pct = dailyLimit ? Math.min(100, (limit.used / dailyLimit) * 100) : 0

  // Backend accepts at most 4 MB of base64 text. Phone photos are usually bigger, so the
  // image is scaled down and re-encoded as JPEG here before it is sent.
  const MAX_B64_LENGTH = 4 * 1024 * 1024 - 1024
  const MAX_SIDE = 1280

  const compressImage = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff' // PNG transparency -> white instead of black
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.85, 0.7, 0.55, 0.4]) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        if (dataUrl.length <= MAX_B64_LENGTH) return resolve(dataUrl)
      }
      reject(new Error('too-large'))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')) }
    img.src = url
  })

  const handleFile = async (file) => {
    if (!file) return
    try {
      const dataUrl = await compressImage(file)
      setPreview(dataUrl)
      setImage(dataUrl)
      setResult(null)
    } catch (err) {
      showToast(
        t(err.message === 'too-large' ? 'caloriePhoto.fileTooLarge' : 'caloriePhoto.imageReadError'),
        'error'
      )
    } finally {
      // allow choosing the same file again
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const handleAnalyze = async () => {
    if (!image) return
    setLoading(true)
    setResult(null)
    try {
      const { data } = await api.post('/calorie-photo/analyze', { image, details, language: getLang(i18n) })
      setResult(data)
      if (!data.error) refreshUser() // a successful analysis gives XP
      // The backend returns the real usage count (unchanged when the analysis failed)
      if (typeof data.used === 'number') {
        setLimit(l => ({ ...l, used: data.used }))
      }
    } catch (err) {
      showToast(translateApiMessage(err.response?.data?.detail, t) || t('common.error'), 'error')
    } finally {
      setLoading(false)
    }
  }

  const statItems = result ? [
    { label: t('caloriePhoto.totalCalories'), value: result.total_calories, icon: 'ph-fire', color: 'var(--error)' },
    { label: t('caloriePhoto.protein'), value: result.protein, icon: 'ph-barbell', color: '#2196F3' },
    { label: t('caloriePhoto.carbs'), value: result.carbs, icon: 'ph-bread', color: 'var(--warning)' },
    { label: t('caloriePhoto.fat'), value: result.fat, icon: 'ph-drop', color: 'var(--success)' },
  ] : []

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <div className="page-header">
          <h1>{t('caloriePhoto.title')}</h1>
          <p>{t('caloriePhoto.subtitle')}</p>
        </div>

        <div className="limit-card">
          <div className="limit-header">
            <span>{t('caloriePhoto.dailyLimit')}</span>
            <span className="count">{limit.used} / {dailyLimit ?? '–'}</span>
          </div>
          <div className="progress-bg"><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
        </div>

        <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => handleFile(e.target.files[0])} />

        {/* Upload area */}
        <motion.div onClick={() => fileRef.current?.click()} whileTap={{ scale: 0.98 }}
          style={{ border: `2px dashed ${preview ? 'var(--primary)' : 'var(--border)'}`, borderRadius: 'var(--radius-lg)', overflow: 'hidden', cursor: 'pointer', marginBottom: 16, minHeight: 180, display: 'flex', alignItems: 'center', justifyContent: 'center', background: preview ? 'transparent' : 'var(--surface)', position: 'relative' }}>
          {preview ? (
            <img src={preview} alt={t('caloriePhoto.previewAlt')} style={{ width: '100%', maxHeight: 240, objectFit: 'cover', display: 'block' }} />
          ) : (
            <div style={{ textAlign: 'center', padding: 32 }}>
              <i className="ph ph-camera-plus" style={{ fontSize: 48, color: 'var(--text3)', display: 'block', marginBottom: 10 }} />
              <div style={{ fontSize: 14, color: 'var(--text2)' }}>{t('caloriePhoto.upload')}</div>
              <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4 }}>{t('caloriePhoto.formats')}</div>
            </div>
          )}
        </motion.div>

        {preview && (
          <button className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()} style={{ marginBottom: 12, width: 'auto' }}>
            <i className="ph ph-arrows-clockwise" />{t('caloriePhoto.change')}
          </button>
        )}

        <div className="form-group">
          <label className="label">{t('caloriePhoto.details')}</label>
          <input className="input" value={details} onChange={e => setDetails(e.target.value)} placeholder={t('caloriePhoto.detailsPlaceholder')} maxLength={500} />
        </div>

        <button className="btn" onClick={handleAnalyze} disabled={loading || !image || atLimit}>
          {loading ? (
            <><span className="spinner" style={{ width: 18, height: 18 }} />{t('caloriePhoto.analyzing')}</>
          ) : (
            <><i className="ph ph-magnifying-glass" style={{ fontSize: 18 }} />{t('caloriePhoto.analyze')}</>
          )}
        </button>

        <AnimatePresence>
          {result && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} style={{ marginTop: 24 }}>
              {result.error ? (
                <div className="msg error">{translateApiMessage(result.error, t)}</div>
              ) : (
                <>
                  <div className="card" style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>{result.food_name}</div>
                    {result.portion_size && <div style={{ fontSize: 13, color: 'var(--text2)' }}>{result.portion_size}</div>}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                    {statItems.map((s, i) => (
                      <motion.div key={i} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.08 }}
                        className="card" style={{ textAlign: 'center' }}>
                        <i className={`ph ${s.icon}`} style={{ fontSize: 22, color: s.color, display: 'block', marginBottom: 4 }} />
                        <div style={{ fontSize: 16, fontWeight: 700, color: s.color }}>{s.value}</div>
                        <div style={{ fontSize: 11, color: 'var(--text2)' }}>{s.label}</div>
                      </motion.div>
                    ))}
                  </div>
                  {result.description && (
                    <div className="card">
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', marginBottom: 6, letterSpacing: 0.5 }}>{t('caloriePhoto.description')}</div>
                      <div style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.6 }}>{result.description}</div>
                    </div>
                  )}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}
