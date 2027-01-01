import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { showToast } from '../components/Toast'
import api from '../api/client'
import { translateApiMessage } from '../utils/apiMessages'
import { getLang } from '../utils/format'

// Language names are intentionally written in their own language
const LANGS = [
  { code: 'tr', label: 'Türkçe', flag: '🇹🇷' },
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'ru', label: 'Русский', flag: '🇷🇺' },
  { code: 'az', label: 'Azərbaycan', flag: '🇦🇿' },
]

// Value sent to the backend + translation key of its label
const GOALS = [
  { value: 'weight_loss', labelKey: 'auth.weightLoss' },
  { value: 'weight_gain', labelKey: 'auth.weightGain' },
  { value: 'maintain', labelKey: 'auth.maintain' },
]

function Modal({ open, onClose, title, children }) {
  if (!open) return null
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={e => e.target === e.currentTarget && onClose()}>
          <motion.div className="modal-sheet" initial={{ y: 100 }} animate={{ y: 0 }} exit={{ y: 100 }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}>
            <div className="modal-handle" />
            <div className="modal-title">{title}</div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function Spinner() {
  return <span className="spinner" style={{ width: 18, height: 18 }} />
}

function OtpInput({ value, onChange, label }) {
  return (
    <div className="form-group">
      <label className="label">{label}</label>
      <input className="input" value={value} onChange={e => onChange(e.target.value)} placeholder="123456" maxLength={6}
        style={{ fontSize: 20, letterSpacing: 6, textAlign: 'center' }} />
    </div>
  )
}

function TwoFAModal({ enabled, onClose, refreshUser }) {
  const { t } = useTranslation()
  const [pw, setPw] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    setError(''); setLoading(true)
    try {
      await api.post('/user/2fa', { enabled: !enabled, password: pw })
      await refreshUser(); showToast(t('common.success')); onClose()
    } catch (err) {
      setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error'))
    } finally { setLoading(false) }
  }

  return (
    <>
      {error && <div className="msg error">{error}</div>}
      <p style={{ fontSize: 14, color: 'var(--text2)', marginBottom: 12 }}>{t('profile.twofaDesc')}</p>
      <div className="form-group">
        <label className="label">{t('profile.currentPassword')}</label>
        <input className="input" type="password" value={pw} onChange={e => setPw(e.target.value)}
          placeholder={t('auth.placeholderPassword')} maxLength={50} autoComplete="current-password" />
      </div>
      <button className="btn" onClick={submit} disabled={loading || !pw}>
        {loading ? <Spinner /> : t('common.save')}
      </button>
    </>
  )
}

function ChangePasswordModal() {
  const { t } = useTranslation()
  const { logout } = useAuth()
  const navigate = useNavigate()
  const [phase, setPhase] = useState('request')
  const [cur, setCur] = useState('')
  const [np, setNp] = useState('')
  const [otp, setOtp] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const request = async () => {
    setError(''); setLoading(true)
    try {
      await api.post('/user/change-password/request', { current_password: cur })
      setPhase('verify')
    } catch (err) { setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error')) }
    finally { setLoading(false) }
  }
  const verify = async () => {
    setError(''); setLoading(true)
    try {
      await api.post('/user/change-password/verify', { otp_code: otp, new_password: np })
      // The backend ended every session of this account (this one too), so log out
      // locally right away and send the user to the login page with the new password.
      await logout()
      showToast(t('api.success.passwordUpdatedLogin'))
      navigate('/login', { replace: true })
    } catch (err) { setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error')) }
    finally { setLoading(false) }
  }

  return (
    <div>
      {error && <div className="msg error">{error}</div>}
      {phase === 'request' ? (
        <>
          <div className="form-group">
            <label className="label">{t('profile.currentPassword')}</label>
            <input className="input" type="password" value={cur} onChange={e => setCur(e.target.value)} placeholder={t('auth.placeholderPassword')} maxLength={50} />
          </div>
          <div className="form-group">
            <label className="label">{t('auth.newPassword')}</label>
            <input className="input" type="password" value={np} onChange={e => setNp(e.target.value)} placeholder={t('auth.placeholderPassword')} maxLength={50} />
          </div>
          <button className="btn" onClick={request} disabled={loading || !cur || !np}>
            {loading ? <Spinner /> : t('auth.sendCode')}
          </button>
        </>
      ) : (
        <>
          <div className="msg success" style={{ marginBottom: 16 }}>{t('auth.otpSent')}</div>
          <OtpInput value={otp} onChange={setOtp} label={t('auth.otpCode')} />
          <button className="btn" onClick={verify} disabled={loading || otp.length !== 6}>
            {loading ? <Spinner /> : t('auth.verify')}
          </button>
        </>
      )}
    </div>
  )
}

function ChangeEmailModal({ onClose, refreshUser }) {
  const { t } = useTranslation()
  const [phase, setPhase] = useState('request')
  const [ne, setNe] = useState('')
  const [pw, setPw] = useState('')
  const [otp, setOtp] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const request = async () => {
    setError(''); setLoading(true)
    try {
      await api.post('/user/change-email/request', { new_email: ne, password: pw })
      setPhase('verify')
    } catch (err) { setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error')) }
    finally { setLoading(false) }
  }
  const verify = async () => {
    setError(''); setLoading(true)
    try {
      await api.post('/user/change-email/verify', { otp_code: otp })
      await refreshUser(); showToast(t('common.success')); onClose()
    } catch (err) { setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error')) }
    finally { setLoading(false) }
  }

  return (
    <div>
      {error && <div className="msg error">{error}</div>}
      {phase === 'request' ? (
        <>
          <div className="form-group">
            <label className="label">{t('profile.newEmail')}</label>
            <input className="input" type="email" value={ne} onChange={e => setNe(e.target.value)} placeholder={t('auth.placeholderEmail')} />
          </div>
          <div className="form-group">
            <label className="label">{t('profile.currentPassword')}</label>
            <input className="input" type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder={t('auth.placeholderPassword')} maxLength={50} autoComplete="current-password" />
          </div>
          <button className="btn" onClick={request} disabled={loading || !ne || !pw}>
            {loading ? <Spinner /> : t('auth.sendCode')}
          </button>
        </>
      ) : (
        <>
          <div className="msg success" style={{ marginBottom: 16 }}>{t('profile.otpSentNewEmail', { email: ne.trim() })}</div>
          <OtpInput value={otp} onChange={setOtp} label={t('auth.otpCode')} />
          <button className="btn" onClick={verify} disabled={loading || otp.length !== 6}>
            {loading ? <Spinner /> : t('auth.verify')}
          </button>
        </>
      )}
    </div>
  )
}

function ChangeUsernameModal({ onClose, refreshUser }) {
  const { t } = useTranslation()
  const [nu, setNu] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const save = async () => {
    setError(''); setLoading(true)
    try {
      await api.put('/user/change-username', { new_username: nu })
      await refreshUser(); showToast(t('common.success')); onClose()
    } catch (err) { setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error')) }
    finally { setLoading(false) }
  }

  return (
    <div>
      {error && <div className="msg error">{error}</div>}
      <div className="form-group">
        <label className="label">{t('profile.newUsername')}</label>
        <input className="input" value={nu} onChange={e => setNu(e.target.value)} placeholder={t('auth.placeholderUsername')} autoCapitalize="none" maxLength={50} />
      </div>
      <button className="btn" onClick={save} disabled={loading || nu.length < 3}>
        {loading ? <Spinner /> : t('common.save')}
      </button>
    </div>
  )
}

function DeleteAccountModal({ logout, navigate }) {
  const { t } = useTranslation()
  const [phase, setPhase] = useState('request')
  const [pw, setPw] = useState('')
  const [otp, setOtp] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const request = async () => {
    setError(''); setLoading(true)
    try {
      await api.post('/user/delete-account/request', { password: pw })
      setPhase('verify')
    } catch (err) { setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error')) }
    finally { setLoading(false) }
  }
  const verify = async () => {
    setError(''); setLoading(true)
    try {
      await api.delete('/user/me', { data: { password: pw, otp_code: otp } })
      await logout(); navigate('/login')
    } catch (err) { setError(translateApiMessage(err.response?.data?.detail, t) || t('common.error')) }
    finally { setLoading(false) }
  }

  return (
    <div>
      <div className="msg error" style={{ marginBottom: 16 }}>{t('profile.deleteWarning')}</div>
      {error && <div className="msg error">{error}</div>}
      {phase === 'request' ? (
        <>
          <div className="form-group">
            <label className="label">{t('profile.enterPassword')}</label>
            <input className="input" type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder={t('auth.placeholderPassword')} maxLength={50} />
          </div>
          <button className="btn btn-danger" onClick={request} disabled={loading || !pw}>
            {loading ? <Spinner /> : t('profile.continue')}
          </button>
        </>
      ) : (
        <>
          <div className="msg success" style={{ marginBottom: 16 }}>{t('auth.otpSent')}</div>
          <OtpInput value={otp} onChange={setOtp} label={t('auth.otpCode')} />
          <button className="btn btn-danger" onClick={verify} disabled={loading || otp.length !== 6}>
            {loading ? <Spinner /> : t('profile.deleteForever')}
          </button>
        </>
      )}
    </div>
  )
}

export default function ProfilePage() {
  const { t, i18n } = useTranslation()
  const { user, logout, refreshUser } = useAuth()
  const { theme, toggle } = useTheme()
  const navigate = useNavigate()
  const currentLang = getLang(i18n)

  const [modal, setModal] = useState(null)
  const [promoCode, setPromoCode] = useState('')
  const [promoLoading, setPromoLoading] = useState(false)

  const [fullName, setFullName] = useState(user?.full_name || '')
  const [goal, setGoal] = useState(user?.goal || 'weight_loss')
  const [dailyCalorie, setDailyCalorie] = useState(user?.daily_calorie_goal || '')
  const [profileLoading, setProfileLoading] = useState(false)

  const close = () => setModal(null)

  const handleLogout = async () => { await logout(); navigate('/login') }

  const handleProfileSave = async () => {
    setProfileLoading(true)
    try {
      await api.put('/user/profile', { full_name: fullName, goal, daily_calorie_goal: parseInt(dailyCalorie) })
      await refreshUser(); showToast(t('common.success')); close()
    } catch (err) {
      showToast(translateApiMessage(err.response?.data?.detail, t) || t('common.error'), 'error')
    } finally { setProfileLoading(false) }
  }

  const handlePromo = async () => {
    if (!promoCode.trim()) return
    setPromoLoading(true)
    try {
      const { data } = await api.post('/promo/redeem', { code: promoCode })
      showToast(translateApiMessage(data.message, t), data.ok ? 'success' : 'error')
      if (data.ok) { refreshUser(); setPromoCode('') }
    } catch (err) {
      showToast(translateApiMessage(err.response?.data?.detail, t) || t('common.error'), 'error')
    } finally { setPromoLoading(false) }
  }

  const changeLang = (code) => {
    i18n.changeLanguage(code)
    localStorage.setItem('mrfood_lang', code)
    close()
  }

  const sectionTitleStyle = { fontSize: 12, fontWeight: 700, color: 'var(--text3)', letterSpacing: 0.5, marginBottom: 8 }

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>

        {/* User card */}
        <div className="card" style={{ marginBottom: 20, textAlign: 'center', padding: '24px 20px' }}>
          <div style={{ width: 72, height: 72, borderRadius: 20, background: 'var(--primary-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
            <i className="ph ph-user" style={{ fontSize: 36, color: 'var(--primary)' }} />
          </div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{user?.full_name || user?.username}</div>
          <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 2 }}>@{user?.username}</div>
          {user?.email && (
            <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              <i className="ph ph-envelope" style={{ fontSize: 13 }} />
              {user.email}
            </div>
          )}
          {user?.role === 'plus' && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'linear-gradient(135deg,#FFB300,#FF6B35)', color: '#fff', borderRadius: 999, padding: '3px 12px', fontSize: 12, fontWeight: 700, marginTop: 8 }}>
              ⭐ Plus
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'center', gap: 24, marginTop: 16 }}>
            {[{ v: user?.level || 1, l: t('common.levelShort') }, { v: user?.xp || 0, l: 'XP' }, { v: user?.streak || 0, l: '🔥' }].map((s, i) => (
              <div key={i} style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--primary)' }}>{s.v}</div>
                <div style={{ fontSize: 11, color: 'var(--text2)' }}>{s.l}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Promo code */}
        <div className="card" style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text2)', marginBottom: 10 }}>{t('profile.promoCode')}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="input" value={promoCode} onChange={e => setPromoCode(e.target.value.toUpperCase())}
              placeholder="MRFOOD2024" style={{ flex: 1, letterSpacing: 2 }} maxLength={10} />
            <button className="btn btn-sm" onClick={handlePromo} disabled={promoLoading || !promoCode.trim()}>
              {promoLoading ? <span className="spinner" style={{ width: 14, height: 14 }} /> : t('profile.redeem')}
            </button>
          </div>
        </div>

        {/* Account */}
        <div style={{ ...sectionTitleStyle, marginTop: 20 }}>{t('profile.sectionAccount')}</div>
        <div className="profile-list" style={{ marginBottom: 16 }}>
          {[
            { icon: 'ph-pencil', label: t('profile.editProfile'), onClick: () => setModal('profile') },
            { icon: 'ph-lock', label: t('profile.changePassword'), onClick: () => setModal('password') },
            { icon: 'ph-envelope', label: t('profile.changeEmail'), onClick: () => setModal('email') },
            { icon: 'ph-at', label: t('profile.changeUsername'), onClick: () => setModal('username') },
          ].map((item, i) => (
            <div key={i} className="profile-item" onClick={item.onClick}>
              <div className="item-icon"><i className={`ph ${item.icon}`} /></div>
              <div className="item-label">{item.label}</div>
              <i className="ph ph-caret-right item-arrow" />
            </div>
          ))}
        </div>

        {/* Preferences */}
        <div style={sectionTitleStyle}>{t('profile.sectionPreferences')}</div>
        <div className="profile-list" style={{ marginBottom: 16 }}>
          <div className="profile-item" onClick={() => setModal('twofa')}>
            <div className="item-icon"><i className="ph ph-shield-check" /></div>
            <div className="item-label">{t('profile.twofa')}</div>
            <span role="switch" aria-checked={!!user?.is_twofa_active} aria-label={t('profile.twofa')}
              style={{ width: 40, height: 22, borderRadius: 999, padding: 2, display: 'flex', alignItems: 'center',
                background: user?.is_twofa_active ? 'var(--primary)' : 'var(--border)',
                justifyContent: user?.is_twofa_active ? 'flex-end' : 'flex-start', transition: 'background .2s' }}>
              <span style={{ width: 18, height: 18, borderRadius: '50%', background: '#fff' }} />
            </span>
          </div>
          <div className="profile-item" onClick={toggle}>
            <div className="item-icon"><i className="ph ph-moon" /></div>
            <div className="item-label">{t('profile.theme')}</div>
            <div className="item-value">{theme === 'dark' ? t('profile.dark') : t('profile.light')}</div>
          </div>
          <div className="profile-item" onClick={() => setModal('language')}>
            <div className="item-icon"><i className="ph ph-translate" /></div>
            <div className="item-label">{t('profile.language')}</div>
            <div className="item-value">{LANGS.find(l => l.code === currentLang)?.flag || '🌐'}</div>
            <i className="ph ph-caret-right item-arrow" />
          </div>
        </div>

        {/* Other */}
        <div style={sectionTitleStyle}>{t('profile.sectionOther')}</div>
        <div className="profile-list" style={{ marginBottom: 24 }}>
          <div className="profile-item danger" onClick={() => setModal('delete')}>
            <div className="item-icon"><i className="ph ph-trash" /></div>
            <div className="item-label">{t('profile.deleteAccount')}</div>
          </div>
          <div className="profile-item danger" onClick={handleLogout}>
            <div className="item-icon"><i className="ph ph-sign-out" /></div>
            <div className="item-label">{t('profile.logout')}</div>
          </div>
        </div>

        {/* ── Modals ── */}
        <Modal open={modal === 'profile'} onClose={close} title={t('profile.editProfile')}>
          <div className="form-group">
            <label className="label">{t('auth.fullName')}</label>
            <input className="input" value={fullName} onChange={e => setFullName(e.target.value)} placeholder={t('auth.placeholderFullName')} maxLength={60} />
          </div>
          <div className="form-group">
            <label className="label">{t('auth.goal')}</label>
            <div style={{ display: 'flex', gap: 8 }}>
              {GOALS.map(g => (
                <button key={g.value} type="button" onClick={() => setGoal(g.value)}
                  style={{ flex: 1, padding: '10px 4px', borderRadius: 10, border: `2px solid ${goal === g.value ? 'var(--primary)' : 'var(--border)'}`, background: goal === g.value ? 'var(--primary-dim)' : 'var(--bg)', color: goal === g.value ? 'var(--primary)' : 'var(--text2)', fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                  {t(g.labelKey)}
                </button>
              ))}
            </div>
          </div>
          <div className="form-group">
            <label className="label">{t('profile.dailyCalorie')}</label>
            <input className="input" type="number" value={dailyCalorie} onChange={e => setDailyCalorie(e.target.value)} placeholder={t('auth.placeholderCalorie')} min="1" max="4000" />
          </div>
          <button className="btn" onClick={handleProfileSave} disabled={profileLoading}>
            {profileLoading ? <Spinner /> : t('common.save')}
          </button>
        </Modal>

        <Modal open={modal === 'twofa'} onClose={close} title={t('profile.twofa')}>
          <TwoFAModal enabled={!!user?.is_twofa_active} onClose={close} refreshUser={refreshUser} />
        </Modal>

        <Modal open={modal === 'password'} onClose={close} title={t('profile.changePassword')}>
          <ChangePasswordModal />
        </Modal>

        <Modal open={modal === 'email'} onClose={close} title={t('profile.changeEmail')}>
          <ChangeEmailModal onClose={close} refreshUser={refreshUser} />
        </Modal>

        <Modal open={modal === 'username'} onClose={close} title={t('profile.changeUsername')}>
          <ChangeUsernameModal onClose={close} refreshUser={refreshUser} />
        </Modal>

        <Modal open={modal === 'language'} onClose={close} title={t('profile.language')}>
          <div className="profile-list">
            {LANGS.map(l => (
              <div key={l.code} className="profile-item" onClick={() => changeLang(l.code)}>
                <div style={{ fontSize: 24 }}>{l.flag}</div>
                <div className="item-label">{l.label}</div>
                {currentLang === l.code && <i className="ph ph-check" style={{ color: 'var(--primary)', fontSize: 18 }} />}
              </div>
            ))}
          </div>
        </Modal>

        <Modal open={modal === 'delete'} onClose={close} title={t('profile.deleteAccount')}>
          <DeleteAccountModal logout={logout} navigate={navigate} />
        </Modal>
      </motion.div>
    </div>
  )
}
