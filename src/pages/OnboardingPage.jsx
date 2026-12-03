import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'
import { useAuth } from '../context/AuthContext'
import api from '../api/client'
import { translateApiMessage } from '../utils/apiMessages'
import { TOUR_FLAG } from '../components/WelcomeTour'

// Quick client-side shape check (name@domain.tld); the backend does the full validation.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const GOALS = ['weight_loss', 'weight_gain', 'maintain']

const variants = {
  enter: (dir) => ({ opacity: 0, x: dir > 0 ? 60 : -60 }),
  center: { opacity: 1, x: 0 },
  exit: (dir) => ({ opacity: 0, x: dir > 0 ? -60 : 60 }),
}

export default function OnboardingPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { refreshUser } = useAuth()
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [verifyMode, setVerifyMode] = useState(false)
  const [otp, setOtp] = useState('')
  const [regEmail, setRegEmail] = useState('')

  // Form state
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [goal, setGoal] = useState('weight_loss')
  const [dailyCalorie, setDailyCalorie] = useState('')

  const TOTAL = 6

  const go = (n) => {
    setDir(n)
    setStep(s => s + n)
    setError('')
  }

  const handleSubmitRegister = async () => {
    setError('')
    setLoading(true)
    try {
      await api.post('/register', {
        full_name: fullName,
        username,
        email,
        password,
        goal,
        daily_calorie_goal: parseInt(dailyCalorie),
      })
      setRegEmail(email)
      setVerifyMode(true)
    } catch (err) {
      setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error'))
    } finally {
      setLoading(false)
    }
  }

  const handleVerify = async () => {
    setError('')
    setLoading(true)
    try {
      await api.post('/register/verify', { email: regEmail, otp_code: otp })
      // Brand-new account: show the app tour once on the home screen
      localStorage.setItem(TOUR_FLAG, '1')
      await refreshUser()
      navigate('/')
    } catch (err) {
      setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error'))
    } finally {
      setLoading(false)
    }
  }

  const handleResend = async () => {
    try {
      await api.post('/register/resend-otp', { email: regEmail })
    } catch {}
  }

  if (verifyMode) {
    return (
      <div className="ob-container">
        <div className="ob-content">
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} style={{ width: '100%', maxWidth: 400 }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>📧</div>
            <div className="ob-title">{t('onboarding.verifyTitle')}</div>
            <div className="ob-desc" style={{ marginBottom: 24 }}>{t('auth.otpSent')}</div>
            {error && <div className="msg error">{error}</div>}
            <div className="form-group">
              <label className="label">{t('auth.otpCode')}</label>
              <div className="input-wrap">
                <i className="ph ph-key icon-left" />
                <input className="input has-left" value={otp} onChange={e => setOtp(e.target.value)} placeholder="123456" maxLength={6} style={{ fontSize: 20, letterSpacing: 6, textAlign: 'center' }} />
              </div>
            </div>
            <button className="btn" onClick={handleVerify} disabled={loading || otp.length !== 6}>
              {loading ? <span className="spinner" style={{ width: 18, height: 18 }} /> : t('auth.verify')}
            </button>
            <button onClick={handleResend} style={{ background: 'none', border: 'none', color: 'var(--text2)', fontSize: 13, cursor: 'pointer', marginTop: 16, width: '100%' }}>
              {t('auth.resendOtp')}
            </button>
          </motion.div>
        </div>
      </div>
    )
  }

  return (
    <div className="ob-container">
      {/* Header */}
      <div style={{ padding: '16px 20px 0', display: 'flex', alignItems: 'center', paddingTop: 'calc(env(safe-area-inset-top,0px) + 16px)' }}>
        {step > 0 && (
          <button onClick={() => go(-1)} style={{ background: 'none', border: 'none', color: 'var(--text2)', cursor: 'pointer', padding: 0, marginRight: 'auto' }}>
            <i className="ph ph-arrow-left" style={{ fontSize: 22 }} />
          </button>
        )}
        <div className="ob-dots" style={{ marginBottom: 0, marginLeft: step === 0 ? 'auto' : 0, marginRight: 'auto' }}>
          {Array.from({ length: TOTAL }).map((_, i) => (
            <div key={i} className={`ob-dot ${i === step ? 'active' : ''}`} />
          ))}
        </div>
        {step > 0 && <div style={{ width: 24, marginLeft: 'auto' }} />}
      </div>

      {/* Content */}
      <div className="ob-content" style={{ overflow: 'hidden' }}>
        <AnimatePresence mode="wait" custom={dir}>
          <motion.div key={step} custom={dir} variants={variants} initial="enter" animate="center" exit="exit"
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            style={{ width: '100%', maxWidth: 420 }}>

            {/* Step 0 — Intro */}
            {step === 0 && (
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 72, marginBottom: 16 }}>🍽️</div>
                <div className="ob-title">{t('onboarding.step1Title')}</div>
                <div className="ob-desc">{t('onboarding.step1Desc')}</div>
              </div>
            )}

            {/* Step 1 — Features */}
            {step === 1 && (
              <div style={{ width: '100%' }}>
                <div className="ob-title">{t('onboarding.step2Title')}</div>
                <div style={{ marginTop: 16 }}>
                  {t('onboarding.step2Features', { returnObjects: true }).map((f, i) => (
                    <motion.div key={i} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08 }}
                      className="ob-feature">
                      <i className="ph ph-check-circle" style={{ fontSize: 22, color: 'var(--success)' }} />
                      <span style={{ fontSize: 14, fontWeight: 500 }}>{f}</span>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}

            {/* Step 2 — Personal info */}
            {step === 2 && (
              <div style={{ width: '100%' }}>
                <div className="ob-title" style={{ textAlign: 'left' }}>{t('onboarding.step3Title')}</div>
                <div style={{ fontSize: 14, color: 'var(--text2)', marginBottom: 20, textAlign: 'left' }}>{t('onboarding.step3Subtitle')}</div>
                {error && <div className="msg error">{error}</div>}
                <div className="form-group">
                  <label className="label">{t('auth.fullName')}</label>
                  <div className="input-wrap">
                    <i className="ph ph-user icon-left" />
                    <input className="input has-left" value={fullName} onChange={e => setFullName(e.target.value)} placeholder={t('auth.placeholderFullName')} maxLength={60} />
                  </div>
                </div>
                <div className="form-group">
                  <label className="label">{t('auth.username')}</label>
                  <div className="input-wrap">
                    <i className="ph ph-at icon-left" />
                    <input className="input has-left" value={username} onChange={e => setUsername(e.target.value)} placeholder={t('auth.placeholderUsername')} autoCapitalize="none" maxLength={50} />
                  </div>
                </div>
                <div className="form-group">
                  <label className="label">{t('auth.email')}</label>
                  <div className="input-wrap">
                    <i className="ph ph-envelope icon-left" />
                    <input className="input has-left" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={t('auth.placeholderEmail')} maxLength={50} autoCapitalize="none" autoComplete="email" />
                  </div>
                </div>
              </div>
            )}

            {/* Step 3 — Password + goal + calorie */}
            {step === 3 && (
              <div style={{ width: '100%' }}>
                <div className="ob-title" style={{ textAlign: 'left' }}>{t('onboarding.step4Title')}</div>
                <div style={{ fontSize: 14, color: 'var(--text2)', marginBottom: 20, textAlign: 'left' }}>{t('onboarding.step4Subtitle')}</div>
                {error && <div className="msg error">{error}</div>}
                <div className="form-group">
                  <label className="label">{t('auth.password')}</label>
                  <div className="input-wrap">
                    <i className="ph ph-lock icon-left" />
                    <input className="input has-left has-right" type={showPass ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder={t('auth.placeholderPassword')} maxLength={50} />
                    <i className={`ph ${showPass ? 'ph-eye-slash' : 'ph-eye'} icon-right`} onClick={() => setShowPass(s => !s)} />
                  </div>
                </div>
                <div className="form-group">
                  <label className="label">{t('auth.goal')}</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {GOALS.map(g => (
                      <button key={g} type="button"
                        onClick={() => setGoal(g)}
                        style={{ flex: 1, padding: '10px 8px', borderRadius: 10, border: `2px solid ${goal === g ? 'var(--primary)' : 'var(--border)'}`, background: goal === g ? 'var(--primary-dim)' : 'var(--bg)', color: goal === g ? 'var(--primary)' : 'var(--text2)', fontSize: 12, fontWeight: 600, cursor: 'pointer', transition: 'all 0.2s', fontFamily: 'inherit' }}>
                        {t(`auth.${g === 'weight_loss' ? 'weightLoss' : g === 'weight_gain' ? 'weightGain' : 'maintain'}`)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="form-group">
                  <label className="label">{t('auth.dailyCalorie')}</label>
                  <div className="input-wrap">
                    <i className="ph ph-fire icon-left" />
                    <input className="input has-left" type="number" value={dailyCalorie} onChange={e => setDailyCalorie(e.target.value)} placeholder={t('auth.placeholderCalorie')} min="1" max="4000" />
                  </div>
                </div>
              </div>
            )}

            {/* Step 4 — How to use */}
            {step === 4 && (
              <div style={{ width: '100%' }}>
                <div className="ob-title">{t('onboarding.step5Title')}</div>
                <div style={{ marginTop: 16 }}>
                  {t('onboarding.step5Features', { returnObjects: true }).map((f, i) => (
                    <motion.div key={i} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }}
                      className="ob-feature">
                      <div style={{ width: 42, height: 42, borderRadius: 12, background: 'var(--primary-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <i className={`ph ${f.icon}`} style={{ fontSize: 22, color: 'var(--primary)' }} />
                      </div>
                      <div>
                        <div className="feat-title">{f.title}</div>
                        <div className="feat-desc">{f.desc}</div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}

            {/* Step 5 — Plus features */}
            {step === 5 && (
              <div style={{ width: '100%', textAlign: 'center' }}>
                <div style={{ fontSize: 48, marginBottom: 12 }}>⭐</div>
                <div className="ob-title">{t('onboarding.step6Title')}</div>
                <div style={{ background: 'linear-gradient(135deg, #FFB300, #FF6B35)', borderRadius: 16, padding: '20px 20px', marginTop: 20, marginBottom: 8 }}>
                  {t('onboarding.step6Features', { returnObjects: true }).map((f, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: i < 4 ? '1px solid rgba(255,255,255,0.15)' : 'none', color: '#fff' }}>
                      <i className="ph ph-star-fill" style={{ fontSize: 16, flexShrink: 0 }} />
                      <span style={{ fontSize: 14, fontWeight: 500, textAlign: 'left' }}>{f}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Footer buttons */}
      <div className="ob-footer">
        {step === 2 && (
          <button className="btn" onClick={() => {
            if (!fullName.trim() || !username.trim() || !email.trim()) { setError(t('onboarding.allFieldsRequired')); return }
            if (!EMAIL_RE.test(email.trim())) { setError(t('api.errors.invalidEmail')); return }
            setError(''); go(1)
          }}>
            {t('onboarding.next')}
          </button>
        )}
        {step === 3 && (
          <button className="btn" onClick={async () => {
            if (!password || !dailyCalorie) { setError(t('onboarding.allFieldsRequired')); return }
            await handleSubmitRegister()
          }} disabled={loading}>
            {loading ? <span className="spinner" style={{ width: 18, height: 18 }} /> : t('onboarding.start')}
          </button>
        )}
        {(step === 0 || step === 1 || step === 4) && (
          <button className="btn" onClick={() => go(1)}>{t('onboarding.next')}</button>
        )}
        {step === 5 && (
          <button className="btn" onClick={() => navigate('/login')}>{t('onboarding.finish')}</button>
        )}
      </div>

      {step === 0 && (
        <div style={{ textAlign: 'center', paddingBottom: 'calc(16px + env(safe-area-inset-bottom,0px))', fontSize: 14, color: 'var(--text2)' }}>
          {t('auth.hasAccount')}{' '}
          <Link to="/login" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'none' }}>{t('auth.login')}</Link>
        </div>
      )}
    </div>
  )
}
