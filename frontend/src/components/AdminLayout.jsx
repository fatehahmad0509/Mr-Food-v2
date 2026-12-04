import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { showToast } from './Toast'
import api from '../api/client'
import { translateApiMessage } from '../utils/apiMessages'
import { formatDate, getLang } from '../utils/format'

// Language names are intentionally written in their own language
const LANGS = [
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'tr', label: 'Türkçe', flag: '🇹🇷' },
  { code: 'ru', label: 'Русский', flag: '🇷🇺' },
  { code: 'az', label: 'Azərbaycan', flag: '🇦🇿' },
]

export default function AdminLayout() {
  const { t, i18n } = useTranslation()
  const lang = getLang(i18n)
  const { user, logout } = useAuth()
  const { theme, toggle } = useTheme()
  const [tab, setTab] = useState('stats')
  const [stats, setStats] = useState(null)
  const [users, setUsers] = useState([])
  const [sessions, setSessions] = useState([])
  const [promo, setPromo] = useState({ code: '', reward_type: 'xp', reward_value: 100, remaining_uses: 1 })
  const [loading, setLoading] = useState(false)
  const [page, setPage] = useState(1)
  const [langOpen, setLangOpen] = useState(false)
  const currentLang = LANGS.find(l => l.code === i18n.resolvedLanguage) || LANGS[0]

  const changeLang = (code) => {
    i18n.changeLanguage(code)
    localStorage.setItem('mrfood_lang', code)
    setLangOpen(false)
  }

  useEffect(() => {
    if (tab === 'stats') loadStats()
    if (tab === 'users') loadUsers()
    if (tab === 'sessions') loadSessions()
  }, [tab, page])

  const showError = (err) =>
    showToast(translateApiMessage(err.response?.data?.detail, t) || t('toasts.genericError'), 'error')

  const loadStats = async () => {
    try { const { data } = await api.get('/admin/stats'); setStats(data) } catch {}
  }
  const loadUsers = async () => {
    setLoading(true)
    try { const { data } = await api.get(`/admin/users?page=${page}&limit=20`); setUsers(data) }
    catch {} finally { setLoading(false) }
  }
  const loadSessions = async () => {
    try { const { data } = await api.get('/admin/sessions'); setSessions(data) } catch {}
  }

  const changeRole = async (userId, role) => {
    try {
      await api.put(`/admin/users/${userId}/role`, { role })
      showToast(t('toasts.roleUpdated'))
      loadUsers()
    } catch (err) { showError(err) }
  }

  const deleteUser = async (userId, username) => {
    if (!window.confirm(t('admin.users.confirmDelete', { username }))) return
    try {
      await api.delete(`/admin/users/${userId}`)
      showToast(t('toasts.userDeleted'))
      loadUsers()
    } catch (err) { showError(err) }
  }

  const banUser = async (userId, isBanned) => {
    try {
      await api.put(`/admin/users/${userId}/${isBanned ? 'unban' : 'ban'}`)
      showToast(isBanned ? t('toasts.userUnbanned') : t('toasts.userBanned'))
      loadUsers()
    } catch (err) { showError(err) }
  }

  const terminateSession = async (sessionId) => {
    try {
      await api.delete(`/admin/sessions/${sessionId}`)
      showToast(t('toasts.sessionTerminated'))
      loadSessions()
    } catch (err) { showError(err) }
  }

  const createPromo = async () => {
    try {
      await api.post('/admin/promo', promo)
      showToast(t('toasts.promoCreated'))
      setPromo({ code: '', reward_type: 'xp', reward_value: 100, remaining_uses: 1 })
    } catch (err) { showError(err) }
  }

  const TABS = [
    { key: 'stats', label: t('admin.tabs.stats'), icon: 'ph-chart-bar' },
    { key: 'users', label: t('admin.tabs.users'), icon: 'ph-users' },
    { key: 'sessions', label: t('admin.tabs.sessions'), icon: 'ph-devices' },
    { key: 'promo', label: t('admin.tabs.promo'), icon: 'ph-ticket' },
  ]

  const thStyle = { padding: '10px 12px', textAlign: 'left', color: 'var(--text2)', fontWeight: 600 }

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', overflowY: 'auto' }}>
      {/* Header */}
      <div style={{ background: 'var(--surface)', borderBottom: '1px solid var(--border)', padding: '14px 20px', position: 'sticky', top: 0, zIndex: 10 }}>
        <div style={{ maxWidth: 900, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>🛡️ {t('admin.title')}</div>
            <div style={{ fontSize: 12, color: 'var(--text2)' }}>@{user?.username}</div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {/* Language switcher */}
            <div style={{ position: 'relative' }}>
              {langOpen && (
                <div style={{ position: 'fixed', inset: 0, zIndex: 1 }} onClick={() => setLangOpen(false)} />
              )}
              <button onClick={() => setLangOpen(o => !o)} aria-haspopup="listbox" aria-expanded={langOpen}
                style={{ position: 'relative', zIndex: 2, height: '100%', display: 'flex', alignItems: 'center', gap: 6, background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 10, padding: '8px 10px', cursor: 'pointer', color: 'var(--text)', fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>
                <span style={{ fontSize: 16, lineHeight: 1 }}>{currentLang.flag}</span>
                <span>{currentLang.code.toUpperCase()}</span>
                <i className={`ph ph-caret-${langOpen ? 'up' : 'down'}`} style={{ fontSize: 12, opacity: 0.6 }} />
              </button>
              <AnimatePresence>
                {langOpen && (
                  <motion.div role="listbox"
                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                    transition={{ duration: 0.15 }}
                    style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, zIndex: 2, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden', boxShadow: '0 8px 24px rgba(0,0,0,.18)', minWidth: 160 }}>
                    {LANGS.map(l => {
                      const active = l.code === currentLang.code
                      return (
                        <button key={l.code} role="option" aria-selected={active} onClick={() => changeLang(l.code)}
                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '11px 16px', border: 'none', cursor: 'pointer', background: active ? 'var(--primary-dim)' : 'transparent', color: active ? 'var(--primary)' : 'var(--text)', fontWeight: active ? 700 : 400, fontSize: 14, fontFamily: 'inherit', textAlign: 'left' }}>
                          <span style={{ fontSize: 18 }}>{l.flag}</span>
                          <span>{l.label}</span>
                          {active && <i className="ph ph-check" style={{ marginLeft: 'auto', fontSize: 15 }} />}
                        </button>
                      )
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <button onClick={toggle} style={{ background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 10, padding: '8px 12px', cursor: 'pointer', color: 'var(--text)' }}>
              <i className={`ph ${theme === 'dark' ? 'ph-sun' : 'ph-moon'}`} style={{ fontSize: 16 }} />
            </button>
            <button onClick={logout} style={{ background: 'var(--error)', border: 'none', borderRadius: 10, padding: '8px 14px', cursor: 'pointer', color: '#fff', fontSize: 13, fontWeight: 600, fontFamily: 'inherit' }}>
              {t('auth.logout')}
            </button>
          </div>
        </div>
      </div>

      {/* Tab navigation */}
      <div style={{ background: 'var(--surface)', borderBottom: '1px solid var(--border)', overflowX: 'auto' }}>
        <div style={{ maxWidth: 900, margin: '0 auto', display: 'flex' }}>
          {TABS.map(item => (
            <button key={item.key} onClick={() => setTab(item.key)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '12px 20px', border: 'none', background: 'none', color: tab === item.key ? 'var(--primary)' : 'var(--text2)', fontWeight: tab === item.key ? 700 : 400, fontSize: 13, cursor: 'pointer', borderBottom: `2px solid ${tab === item.key ? 'var(--primary)' : 'transparent'}`, whiteSpace: 'nowrap', fontFamily: 'inherit' }}>
              <i className={`ph ${item.icon}`} style={{ fontSize: 16 }} />{item.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ maxWidth: 900, margin: '0 auto', padding: '24px 20px' }}>

        {/* Stats */}
        {tab === 'stats' && stats && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
              {[
                { label: t('admin.stats.totalUsers'), value: stats.total_users, icon: 'ph-users', color: 'var(--primary)' },
                { label: t('admin.stats.plusUsers'), value: stats.plus_users, icon: 'ph-star', color: '#FFD700' },
                { label: t('admin.stats.admins'), value: stats.admin_users, icon: 'ph-shield', color: 'var(--error)' },
                { label: t('admin.stats.totalRecipes'), value: stats.total_recipes, icon: 'ph-chef-hat', color: 'var(--success)' },
                { label: t('admin.stats.calorieLogs'), value: stats.total_calorie_logs, icon: 'ph-fire', color: 'var(--warning)' },
                { label: t('admin.stats.activeSessions'), value: stats.active_sessions, icon: 'ph-devices', color: 'var(--info)' },
                { label: t('admin.stats.activePromos'), value: stats.active_promo_codes, icon: 'ph-ticket', color: 'var(--primary)' },
              ].map((s, i) => (
                <div key={i} className="card" style={{ textAlign: 'center', padding: 16 }}>
                  <i className={`ph ${s.icon}`} style={{ fontSize: 28, color: s.color, display: 'block', marginBottom: 8 }} />
                  <div style={{ fontSize: 24, fontWeight: 800, color: s.color }}>{s.value}</div>
                  <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>{s.label}</div>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {/* Users */}
        {tab === 'users' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700 }}>{t('admin.users.title')}</h2>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                  style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer', fontFamily: 'inherit' }}>←</button>
                <span style={{ padding: '6px 12px', fontSize: 13, color: 'var(--text2)' }}>{t('admin.users.page', { page })}</span>
                <button onClick={() => setPage(p => p + 1)} disabled={users.length < 20}
                  style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer', fontFamily: 'inherit' }}>→</button>
              </div>
            </div>
            {loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><div className="spinner" /></div> : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid var(--border)' }}>
                      {['colId', 'colUser', 'colEmail', 'colRole', 'colXp', 'colActions'].map(key => (
                        <th key={key} style={thStyle}>{t(`admin.users.${key}`)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {users.map(u => (
                      <tr key={u.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '10px 12px', color: 'var(--text3)' }}>#{u.id}</td>
                        <td style={{ padding: '10px 12px', fontWeight: 600 }}>{u.username}</td>
                        <td style={{ padding: '10px 12px', color: 'var(--text2)' }}>{u.email || '-'}</td>
                        <td style={{ padding: '10px 12px' }}>
                          {/* Own role and other admins' roles can't be changed (backend rule) */}
                          <select value={u.role} onChange={e => changeRole(u.id, e.target.value)}
                            disabled={u.username === user?.username || u.role === 'admin'}
                            style={{ background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 6, padding: '4px 8px', color: 'var(--text)', fontSize: 12, fontFamily: 'inherit', opacity: (u.username === user?.username || u.role === 'admin') ? 0.6 : 1 }}>
                            {['user', 'plus', 'admin'].map(role => (
                              <option key={role} value={role}>{t(`admin.roles.${role}`)}</option>
                            ))}
                          </select>
                        </td>
                        <td style={{ padding: '10px 12px', color: 'var(--primary)', fontWeight: 700 }}>{u.xp}</td>
                        <td style={{ padding: '10px 12px' }}>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button onClick={() => banUser(u.id, u.is_banned)}
                              style={{ padding: '4px 8px', borderRadius: 6, border: 'none', background: u.is_banned ? 'var(--success)' : 'var(--warning)', color: '#fff', fontSize: 11, cursor: 'pointer', fontFamily: 'inherit' }}>
                              {u.is_banned ? t('admin.users.unban') : t('admin.users.ban')}
                            </button>
                            <button onClick={() => deleteUser(u.id, u.username)}
                              style={{ padding: '4px 8px', borderRadius: 6, border: 'none', background: 'var(--error)', color: '#fff', fontSize: 11, cursor: 'pointer', fontFamily: 'inherit' }}>
                              {t('admin.users.delete')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </motion.div>
        )}

        {/* Sessions */}
        {tab === 'sessions' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>{t('admin.sessions.title', { total: sessions.length })}</h2>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--border)' }}>
                    {['colUser', 'colIp', 'colUserAgent', 'colExpires', 'colAction'].map(key => (
                      <th key={key} style={thStyle}>{t(`admin.sessions.${key}`)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sessions.map(s => (
                    <tr key={s.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 600 }}>{s.username}</td>
                      <td style={{ padding: '10px 12px', color: 'var(--text2)', fontFamily: 'monospace' }}>{s.ip_address || '-'}</td>
                      <td style={{ padding: '10px 12px', color: 'var(--text3)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.user_agent || '-'}</td>
                      <td style={{ padding: '10px 12px', color: 'var(--text2)' }}>{s.expires_at ? formatDate(s.expires_at, lang, { day: 'numeric', month: 'short', year: 'numeric' }) : '-'}</td>
                      <td style={{ padding: '10px 12px' }}>
                        <button onClick={() => terminateSession(s.id)}
                          style={{ padding: '4px 10px', borderRadius: 6, border: 'none', background: 'var(--error)', color: '#fff', fontSize: 11, cursor: 'pointer', fontFamily: 'inherit' }}>
                          {t('admin.sessions.terminate')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}

        {/* Promo */}
        {tab === 'promo' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>{t('admin.promo.title')}</h2>
            <div className="card" style={{ maxWidth: 480 }}>
              <div className="form-group">
                <label className="label">{t('admin.promo.code')}</label>
                <input className="input" value={promo.code} onChange={e => setPromo(p => ({ ...p, code: e.target.value.toUpperCase() }))}
                  placeholder="MRFOOD2024" style={{ letterSpacing: 2 }} maxLength={10} />
              </div>
              <div className="form-group">
                <label className="label">{t('admin.promo.rewardType')}</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  {['xp', 'limit_reset'].map(rt => (
                    <button key={rt} type="button" onClick={() => setPromo(p => ({ ...p, reward_type: rt }))}
                      style={{ flex: 1, padding: '10px', borderRadius: 10, border: `2px solid ${promo.reward_type === rt ? 'var(--primary)' : 'var(--border)'}`, background: promo.reward_type === rt ? 'var(--primary-dim)' : 'var(--bg)', color: promo.reward_type === rt ? 'var(--primary)' : 'var(--text2)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                      {rt === 'xp' ? t('admin.promo.rewardXp') : t('admin.promo.rewardLimitReset')}
                    </button>
                  ))}
                </div>
              </div>
              {promo.reward_type === 'xp' && (
                <div className="form-group">
                  <label className="label">{t('admin.promo.xpAmount')}</label>
                  <input className="input" type="number" value={promo.reward_value} onChange={e => setPromo(p => ({ ...p, reward_value: parseInt(e.target.value) }))} min="0" />
                </div>
              )}
              <div className="form-group">
                <label className="label">{t('admin.promo.usageCount')}</label>
                <input className="input" type="number" value={promo.remaining_uses} onChange={e => setPromo(p => ({ ...p, remaining_uses: parseInt(e.target.value) }))} min="1" />
              </div>
              <button className="btn" onClick={createPromo} disabled={!promo.code}>
                <i className="ph ph-plus" style={{ fontSize: 18 }} />{t('admin.promo.create')}
              </button>
            </div>
          </motion.div>
        )}
      </div>
    </div>
  )
}
