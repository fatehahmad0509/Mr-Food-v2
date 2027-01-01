import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'
import { useAuth } from '../context/AuthContext'
import api from '../api/client'
import { translateApiMessage } from '../utils/apiMessages'

const LANGS = [
  { code: 'en', label: 'English',      flag: '🇬🇧' },
  { code: 'tr', label: 'Türkçe',       flag: '🇹🇷' },
  { code: 'ru', label: 'Русский',      flag: '🇷🇺' },
  { code: 'az', label: 'Azərbaycan',   flag: '🇦🇿' },
]

const fade = {
  initial: { opacity: 0, scale: 0.97 },
  animate: { opacity: 1, scale: 1 },
  exit:    { opacity: 0, scale: 0.97 },
  transition: { duration: 0.2 },
}

export default function LoginPage() {
  const { t, i18n } = useTranslation()
  const { login }   = useAuth()
  const navigate    = useNavigate()

  const currentLang = LANGS.find(l => l.code === i18n.resolvedLanguage) || LANGS[0]

  // language dropdown
  const [langOpen, setLangOpen] = useState(false)

  const changeLang = (code) => {
    i18n.changeLanguage(code)
    localStorage.setItem('mrfood_lang', code)
    setLangOpen(false)
  }

  // login
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState('')

  // forgot
  const [forgotMode,  setForgotMode]  = useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotSent,  setForgotSent]  = useState(false)
  const [resetCode,   setResetCode]   = useState('')
  const [newPass,     setNewPass]     = useState('')
  const [resetDone,   setResetDone]   = useState(false)

  // 2FA (emailed login code)
  const [twofaStep, setTwofaStep] = useState(false)
  const [twofaCode, setTwofaCode] = useState('')

  // verify (unverified account)
  const [verifyFlow,    setVerifyFlow]    = useState('idle') // 'idle'|'prompt'|'verify'
  const [verifyEmail,   setVerifyEmail]   = useState('')
  const [verifyCode,    setVerifyCode]    = useState('')
  const [verifyLoading, setVerifyLoading] = useState(false)
  const [verifyDone,    setVerifyDone]    = useState(false)

  // ── handlers ──────────────────────────────────────────────────────────────
  const handleLogin = async (e) => {
    e.preventDefault()
    setError(''); setLoading(true)
    try {
      const res = await login(username, password)
      if (res?.twofa_required) { setTwofaStep(true); setTwofaCode('') }
      else navigate('/')
    } catch (err) {
      const detail = err.response?.data?.detail || ''
      const isUnverified =
        detail.includes("hasn't been verified") ||
        detail.includes("not been verified") ||
        detail.includes("doğrulanmamış")
      if (isUnverified) {
        setVerifyFlow('prompt'); setError('')
      } else {
        setError(translateApiMessage(detail, t) || t('common.error'))
      }
    } finally { setLoading(false) }
  }

  const handleTwofa = async (e) => {
    e.preventDefault()
    setError(''); setLoading(true)
    try {
      await login(username, password, twofaCode.trim())
      navigate('/')
    } catch (err) {
      setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error'))
    } finally { setLoading(false) }
  }

  const handleResendOtp = async () => {
    if (!verifyEmail.trim()) return
    setVerifyLoading(true); setError('')
    try {
      await api.post('/register/resend-otp', { email: verifyEmail.trim() })
      setVerifyFlow('verify')
    } catch (err) {
      setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error'))
    } finally { setVerifyLoading(false) }
  }

  const handleVerifyAccount = async (e) => {
    e.preventDefault()
    setVerifyLoading(true); setError('')
    try {
      await api.post('/register/verify', { email: verifyEmail.trim(), otp_code: verifyCode.trim() })
      setVerifyDone(true)
      setTimeout(async () => {
        try { await login(username, password); navigate('/') }
        catch { setVerifyFlow('idle'); setVerifyDone(false) }
      }, 1500)
    } catch (err) {
      setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error'))
    } finally { setVerifyLoading(false) }
  }

  const handleForgotRequest = async (e) => {
    e.preventDefault()
    setError(''); setLoading(true)
    try {
      await api.post('/auth/forgot-password', { email: forgotEmail })
      setForgotSent(true)
    } catch (err) {
      setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error'))
    } finally { setLoading(false) }
  }

  const handleResetPassword = async (e) => {
    e.preventDefault()
    setError(''); setLoading(true)
    try {
      await api.post('/auth/reset-password', { email: forgotEmail, otp_code: resetCode, new_password: newPass })
      setResetDone(true)
      setTimeout(() => { setForgotMode(false); setForgotSent(false); setResetDone(false) }, 2000)
    } catch (err) {
      setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error'))
    } finally { setLoading(false) }
  }

  // ── render ─────────────────────────────────────────────────────────────────
  return (
    <div className="scroll-area" style={{ minHeight: '100dvh', background: 'var(--bg)', position: 'relative' }}>

      {/* ── Language button — top right, always visible ── */}
      <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 1000 }}>
        <button
          onClick={() => setLangOpen(o => !o)}
          style={{
            display: 'flex', alignItems: 'center', gap: 6,
            background: 'var(--surface)', border: '1.5px solid var(--border)',
            borderRadius: 999, padding: '6px 12px',
            fontSize: 13, fontWeight: 600, color: 'var(--text)',
            cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,.12)',
            fontFamily: 'inherit',
          }}
        >
          <span style={{ fontSize: 18, lineHeight: 1 }}>{currentLang.flag}</span>
          <span>{currentLang.label}</span>
          <i className={`ph ph-caret-${langOpen ? 'up' : 'down'}`} style={{ fontSize: 12, opacity: 0.6 }} />
        </button>

        <AnimatePresence>
          {langOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0,  scale: 1 }}
              exit={{   opacity: 0, y: -6, scale: 0.96 }}
              transition={{ duration: 0.15 }}
              style={{
                position: 'absolute', top: 'calc(100% + 8px)', right: 0,
                background: 'var(--surface)', border: '1.5px solid var(--border)',
                borderRadius: 14, overflow: 'hidden',
                boxShadow: '0 8px 24px rgba(0,0,0,.18)', minWidth: 160,
              }}
            >
              {LANGS.map(l => (
                <div
                  key={l.code}
                  onClick={() => changeLang(l.code)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '11px 16px', cursor: 'pointer',
                    background: l.code === currentLang.code ? 'var(--primary-dim)' : 'transparent',
                    color: l.code === currentLang.code ? 'var(--primary)' : 'var(--text)',
                    fontWeight: l.code === currentLang.code ? 700 : 400,
                    fontSize: 14, transition: 'background .15s',
                  }}
                  onMouseEnter={e => { if (l.code !== currentLang.code) e.currentTarget.style.background = 'var(--surface2)' }}
                  onMouseLeave={e => { if (l.code !== currentLang.code) e.currentTarget.style.background = 'transparent' }}
                >
                  <span style={{ fontSize: 20 }}>{l.flag}</span>
                  <span>{l.label}</span>
                  {l.code === currentLang.code && (
                    <i className="ph ph-check" style={{ marginLeft: 'auto', fontSize: 15 }} />
                  )}
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Close when clicking outside */}
        {langOpen && (
          <div
            style={{ position: 'fixed', inset: 0, zIndex: -1 }}
            onClick={() => setLangOpen(false)}
          />
        )}
      </div>

      <div style={{ maxWidth: 420, margin: '0 auto', padding: '48px 24px 40px' }}>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>

          {/* Logo */}
          <div style={{ textAlign: 'center', marginBottom: 36 }}>
            <div className="logo-icon" style={{ width: 80, height: 80, borderRadius: 22 }}>
              <img src="/logo.png" alt="Mr.Food" />
            </div>
            <div className="logo-text">mr.<span>food</span></div>
            <div style={{ fontSize: 14, color: 'var(--text2)', marginTop: 6 }}>{t('app.tagline')}</div>
          </div>

          <AnimatePresence mode="wait">

            {/* ── VERIFY: prompt ─────────────────────────────────────────── */}
            {verifyFlow === 'prompt' && (
              <motion.div key="verify-prompt" {...fade}>
                <div className="card" style={{ padding: 24 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
                    <button onClick={() => { setVerifyFlow('idle'); setError('') }}
                      style={{ background: 'none', border: 'none', color: 'var(--text2)', cursor: 'pointer', padding: 0 }}>
                      <i className="ph ph-arrow-left" style={{ fontSize: 20 }} />
                    </button>
                    <h2 style={{ fontSize: 18, fontWeight: 700 }}>{t('auth.verifyAccount')}</h2>
                  </div>
                  <div className="msg error" style={{ marginBottom: 16 }}>{t('auth.emailNotVerifiedBanner')}</div>
                  {error && <div className="msg error">{error}</div>}
                  <p style={{ fontSize: 14, color: 'var(--text2)', marginBottom: 20 }}>{t('auth.verifyAccountDesc')}</p>
                  <div className="form-group">
                    <label className="label">{t('auth.email')}</label>
                    <div className="input-wrap">
                      <i className="ph ph-envelope icon-left" />
                      <input className="input has-left" type="email" value={verifyEmail}
                        onChange={e => setVerifyEmail(e.target.value)} placeholder={t('auth.placeholderEmail')} autoFocus />
                    </div>
                  </div>
                  <button className="btn" onClick={handleResendOtp} disabled={verifyLoading || !verifyEmail.trim()}>
                    {verifyLoading ? <span className="spinner" style={{ width: 18, height: 18 }} /> : t('auth.sendVerificationCode')}
                  </button>
                </div>
              </motion.div>
            )}

            {/* ── VERIFY: code entry ─────────────────────────────────────── */}
            {verifyFlow === 'verify' && (
              <motion.div key="verify-code" {...fade}>
                <div className="card" style={{ padding: 24 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
                    <button onClick={() => { setVerifyFlow('prompt'); setVerifyCode(''); setError('') }}
                      style={{ background: 'none', border: 'none', color: 'var(--text2)', cursor: 'pointer', padding: 0 }}>
                      <i className="ph ph-arrow-left" style={{ fontSize: 20 }} />
                    </button>
                    <h2 style={{ fontSize: 18, fontWeight: 700 }}>{t('auth.verifyAccount')}</h2>
                  </div>
                  {error && <div className="msg error">{error}</div>}
                  {verifyDone ? (
                    <div className="msg success">{t('auth.verifySuccess')}</div>
                  ) : (
                    <form onSubmit={handleVerifyAccount}>
                      <div className="msg success" style={{ marginBottom: 16 }}>{t('auth.otpSent')}</div>
                      <div className="form-group">
                        <label className="label">{t('auth.otpCode')}</label>
                        <div className="input-wrap">
                          <i className="ph ph-key icon-left" />
                          <input className="input has-left" value={verifyCode}
                            onChange={e => setVerifyCode(e.target.value)}
                            placeholder="123456" maxLength={6}
                            style={{ letterSpacing: 4, textAlign: 'center' }} required autoFocus />
                        </div>
                      </div>
                      <button className="btn" type="submit" disabled={verifyLoading}>
                        {verifyLoading ? <span className="spinner" style={{ width: 18, height: 18 }} /> : t('auth.verify')}
                      </button>
                      <div style={{ textAlign: 'center', marginTop: 14 }}>
                        <button type="button" onClick={handleResendOtp} disabled={verifyLoading}
                          style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: 13, cursor: 'pointer', padding: 0 }}>
                          {t('auth.resendOtp')}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </motion.div>
            )}

            {/* ── LOGIN: 2FA code ────────────────────────────────────────── */}
            {verifyFlow === 'idle' && !forgotMode && twofaStep && (
              <motion.div key="twofa" {...fade}>
                <div className="card" style={{ padding: 24 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
                    <button onClick={() => { setTwofaStep(false); setTwofaCode(''); setError('') }}
                      style={{ background: 'none', border: 'none', color: 'var(--text2)', cursor: 'pointer', padding: 0 }}>
                      <i className="ph ph-arrow-left" style={{ fontSize: 20 }} />
                    </button>
                    <h2 style={{ fontSize: 18, fontWeight: 700 }}>{t('auth.verify')}</h2>
                  </div>
                  {error && <div className="msg error">{error}</div>}
                  <form onSubmit={handleTwofa}>
                    <div className="msg success" style={{ marginBottom: 16 }}>{t('auth.otpSent')}</div>
                    <div className="form-group">
                      <label className="label">{t('auth.otpCode')}</label>
                      <div className="input-wrap">
                        <i className="ph ph-key icon-left" />
                        <input className="input has-left" value={twofaCode}
                          onChange={e => setTwofaCode(e.target.value)}
                          placeholder="123456" maxLength={6} inputMode="numeric" autoComplete="one-time-code"
                          style={{ letterSpacing: 4, textAlign: 'center' }} required autoFocus />
                      </div>
                    </div>
                    <button className="btn" type="submit" disabled={loading}>
                      {loading ? <span className="spinner" style={{ width: 18, height: 18 }} /> : t('auth.verify')}
                    </button>
                    <div style={{ textAlign: 'center', marginTop: 14 }}>
                      <button type="button" onClick={handleLogin} disabled={loading}
                        style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: 13, cursor: 'pointer', padding: 0 }}>
                        {t('auth.resendOtp')}
                      </button>
                    </div>
                  </form>
                </div>
              </motion.div>
            )}

            {/* ── LOGIN ──────────────────────────────────────────────────── */}
            {verifyFlow === 'idle' && !forgotMode && !twofaStep && (
              <motion.div key="login" {...fade}>
                <div className="card" style={{ padding: 24 }}>
                  <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 20 }}>{t('auth.login')}</h2>
                  {error && <div className="msg error">{error}</div>}
                  <form onSubmit={handleLogin}>
                    <div className="form-group">
                      <label className="label">{t('auth.username')}</label>
                      <div className="input-wrap">
                        <i className="ph ph-at icon-left" />
                        <input className="input has-left" value={username}
                          onChange={e => setUsername(e.target.value)}
                          placeholder={t('auth.placeholderUsername')} autoComplete="username" required maxLength={50} />
                      </div>
                    </div>
                    <div className="form-group">
                      <label className="label">{t('auth.password')}</label>
                      <div className="input-wrap">
                        <i className="ph ph-lock icon-left" />
                        <input className="input has-left has-right"
                          type={showPass ? 'text' : 'password'} value={password}
                          onChange={e => setPassword(e.target.value)}
                          placeholder={t('auth.placeholderPassword')} autoComplete="current-password" required maxLength={50} />
                        <i className={`ph ${showPass ? 'ph-eye-slash' : 'ph-eye'} icon-right`}
                          onClick={() => setShowPass(s => !s)} />
                      </div>
                    </div>
                    <button type="button" onClick={() => { setForgotMode(true); setError('') }}
                      style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: 13, cursor: 'pointer', marginBottom: 16, padding: 0 }}>
                      {t('auth.forgotPassword')}
                    </button>
                    <button className="btn" type="submit" disabled={loading}>
                      {loading ? <span className="spinner" style={{ width: 18, height: 18 }} /> : t('auth.login')}
                    </button>
                  </form>
                </div>
                <div style={{ textAlign: 'center', marginTop: 20, fontSize: 14, color: 'var(--text2)' }}>
                  {t('auth.noAccount')}{' '}
                  <Link to="/register" style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'none' }}>
                    {t('auth.createAccount')}
                  </Link>
                </div>
              </motion.div>
            )}

            {/* ── FORGOT PASSWORD ────────────────────────────────────────── */}
            {verifyFlow === 'idle' && forgotMode && (
              <motion.div key="forgot" {...fade}>
                <div className="card" style={{ padding: 24 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
                    <button onClick={() => { setForgotMode(false); setForgotSent(false); setError('') }}
                      style={{ background: 'none', border: 'none', color: 'var(--text2)', cursor: 'pointer', padding: 0 }}>
                      <i className="ph ph-arrow-left" style={{ fontSize: 20 }} />
                    </button>
                    <h2 style={{ fontSize: 18, fontWeight: 700 }}>{t('auth.forgotPassword')}</h2>
                  </div>
                  {error && <div className="msg error">{error}</div>}
                  {resetDone ? (
                    <div className="msg success">{t('auth.resetSuccess')}</div>
                  ) : !forgotSent ? (
                    <form onSubmit={handleForgotRequest}>
                      <div className="form-group">
                        <label className="label">{t('auth.email')}</label>
                        <div className="input-wrap">
                          <i className="ph ph-envelope icon-left" />
                          <input className="input has-left" type="email" value={forgotEmail}
                            onChange={e => setForgotEmail(e.target.value)} placeholder={t('auth.placeholderEmail')} required />
                        </div>
                      </div>
                      <button className="btn" type="submit" disabled={loading}>
                        {loading ? <span className="spinner" style={{ width: 18, height: 18 }} /> : t('auth.sendCode')}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleResetPassword}>
                      <div className="msg success" style={{ marginBottom: 16 }}>{t('auth.otpSent')}</div>
                      <div className="form-group">
                        <label className="label">{t('auth.otpCode')}</label>
                        <div className="input-wrap">
                          <i className="ph ph-key icon-left" />
                          <input className="input has-left" value={resetCode}
                            onChange={e => setResetCode(e.target.value)}
                            placeholder="123456" maxLength={6}
                            style={{ letterSpacing: 4, textAlign: 'center' }} required />
                        </div>
                      </div>
                      <div className="form-group">
                        <label className="label">{t('auth.newPassword')}</label>
                        <div className="input-wrap">
                          <i className="ph ph-lock icon-left" />
                          <input className="input has-left" type="password" value={newPass}
                            onChange={e => setNewPass(e.target.value)} placeholder={t('auth.placeholderPassword')} required maxLength={50} />
                        </div>
                      </div>
                      <button className="btn" type="submit" disabled={loading}>
                        {loading ? <span className="spinner" style={{ width: 18, height: 18 }} /> : t('auth.resetPasswordBtn')}
                      </button>
                    </form>
                  )}
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  )
}
