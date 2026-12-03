import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { motion, AnimatePresence } from 'framer-motion'
import { showToast } from '../components/Toast'
import { useAuth } from '../context/AuthContext'
import api from '../api/client'
import { translateApiMessage } from '../utils/apiMessages'
import { getLang } from '../utils/format'

// Small helper so the greeting and the real messages share the same bubble markup
function BotAvatar() {
  return (
    <div style={{ width: 32, height: 32, borderRadius: 10, background: 'var(--primary-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginRight: 8, flexShrink: 0, alignSelf: 'flex-end' }}>
      <i className="ph ph-robot" style={{ fontSize: 16, color: 'var(--primary)' }} />
    </div>
  )
}

function Bubble({ role, content }) {
  const isUser = role === 'user'
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}
      style={{ display: 'flex', justifyContent: isUser ? 'flex-end' : 'flex-start', marginBottom: 10 }}>
      {!isUser && <BotAvatar />}
      <div style={{
        maxWidth: '78%', padding: '10px 14px',
        borderRadius: isUser ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
        background: isUser ? 'var(--primary)' : 'var(--surface)',
        color: isUser ? '#111' : 'var(--text)',
        border: !isUser ? '1px solid var(--border)' : 'none',
        fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word'
      }}>
        {content}
      </div>
    </motion.div>
  )
}

export default function ChefBotPage() {
  const { t, i18n } = useTranslation()
  const { user, refreshUser } = useAuth()
  // Only real conversation messages live in state. The greeting is rendered from
  // the translation file, so it follows the selected language and is never sent to the AI.
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [limit, setLimit] = useState({ used: 0, limit: null })
  const bottomRef = useRef()
  const inputRef = useRef()

  // Daily limit as reported by the backend (null until loaded; the backend enforces it anyway)
  const dailyLimit = limit.limit
  const atLimit = dailyLimit != null && limit.used >= dailyLimit

  useEffect(() => {
    api.get('/chefbot/limit').then(r => setLimit(r.data)).catch(() => {})
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  const send = async () => {
    const text = input.trim()
    if (!text || loading) return
    if (atLimit) { showToast(t('chefbot.limitReached'), 'error'); return }

    const newMessages = [...messages, { role: 'user', content: text }]
    setMessages(newMessages)
    setInput('')
    setLoading(true)
    inputRef.current?.focus()

    try {
      const { data } = await api.post('/chefbot', { messages: newMessages, language: getLang(i18n) })
      setMessages(m => [...m, { role: 'assistant', content: data.reply }])
      setLimit(l => ({ ...l, used: l.used + 1 }))
      refreshUser() // each answered message gives XP
    } catch (err) {
      showToast(translateApiMessage(err.response?.data?.detail, t) || t('common.error'), 'error')
    } finally {
      setLoading(false)
    }
  }

  const pct = dailyLimit ? Math.min(100, (limit.used / dailyLimit) * 100) : 0

  return (
    /* The bottom navigation bar (~64px) is subtracted so the input stays visible */
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: 'calc(100dvh - 64px)',
      overflow: 'hidden',
      position: 'relative'
    }}>
      {/* Header */}
      <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--border)', background: 'var(--surface)', flexShrink: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 style={{ fontSize: 17, fontWeight: 700 }}>{t('chefbot.title')}</h1>
            <p style={{ fontSize: 11, color: 'var(--text2)' }}>{t('chefbot.subtitle')}</p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 4 }}>{limit.used}/{dailyLimit ?? '–'}</div>
            <div className="progress-bg" style={{ width: 80 }}><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
          </div>
        </div>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '16px 16px 8px', overscrollBehavior: 'contain' }}>
        <Bubble role="assistant" content={t('chefbot.greeting')} />

        <AnimatePresence initial={false}>
          {messages.map((msg, i) => (
            <Bubble key={i} role={msg.role} content={msg.content} />
          ))}
        </AnimatePresence>

        {loading && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 10, background: 'var(--primary-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <i className="ph ph-robot" style={{ fontSize: 16, color: 'var(--primary)' }} />
            </div>
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '16px 16px 16px 4px', padding: '12px 16px' }}>
              <div style={{ display: 'flex', gap: 4 }}>
                {[0, 1, 2].map(i => (
                  <motion.div key={i} style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--primary)' }}
                    animate={{ y: [0, -6, 0] }} transition={{ duration: 0.6, delay: i * 0.15, repeat: Infinity }} />
                ))}
              </div>
            </div>
          </motion.div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input: pinned right above the bottom navigation */}
      <div style={{
        padding: '10px 12px',
        paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
        borderTop: '1px solid var(--border)',
        background: 'var(--surface)',
        flexShrink: 0,
        zIndex: 10
      }}>
        {atLimit && (
          <div style={{ fontSize: 12, color: 'var(--error)', textAlign: 'center', marginBottom: 8 }}>
            {t('chefbot.limitReached')}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', maxWidth: 600, margin: '0 auto' }}>
          <input
            ref={inputRef}
            className="input"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
            placeholder={atLimit ? t('chefbot.limitReached') : t('chefbot.placeholder')}
            disabled={loading || atLimit}
            style={{ flex: 1, fontSize: 14, padding: '12px 14px' }}
            maxLength={2000}
          />
          <button
            onClick={send}
            disabled={loading || !input.trim() || atLimit}
            style={{
              width: 44, height: 44, borderRadius: 12, border: 'none',
              background: loading || !input.trim() || atLimit ? 'var(--surface3)' : 'var(--primary)',
              color: loading || !input.trim() || atLimit ? 'var(--text3)' : '#111',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: loading || !input.trim() || atLimit ? 'not-allowed' : 'pointer',
              flexShrink: 0, transition: 'all 0.2s',
            }}
          >
            {loading
              ? <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
              : <i className="ph ph-paper-plane-tilt" style={{ fontSize: 18 }} />
            }
          </button>
        </div>
      </div>
    </div>
  )
}
