import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { useAuth } from '../context/AuthContext'
import api from '../api/client'

const RANK_COLORS = { 1: 'gold', 2: 'silver', 3: 'bronze' }
const RANK_EMOJIS = { 1: '🥇', 2: '🥈', 3: '🥉' }

export default function LeaderboardPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get('/leaderboard').then(r => setData(r.data)).catch(() => {}).finally(() => setLoading(false))
  }, [])

  return (
    <div className="page">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <div className="page-header">
          <h1>🏆 {t('leaderboard.title')}</h1>
          <p>{t('leaderboard.subtitle')}</p>
        </div>

        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><div className="spinner" /></div>
        ) : !data ? null : (
          <>
            {/* Current user card */}
            {!data.in_top_30 && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="lb-row lb-me" style={{ marginBottom: 16 }}>
                <div className="lb-rank">#{data.current_user.rank}</div>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--primary-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <i className="ph ph-user" style={{ fontSize: 18, color: 'var(--primary)' }} />
                </div>
                <div className="lb-username">{data.current_user.username} <span style={{ fontSize: 11, color: 'var(--text2)' }}>({t('leaderboard.yourRank')})</span></div>
                <div className="lb-xp">{data.current_user.xp} XP</div>
              </motion.div>
            )}

            {/* Top 30 */}
            {data.top_30.map((u, i) => {
              const isMe = u.username === user?.username
              const rank = u.rank
              return (
                <motion.div key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }}
                  className={`lb-row ${isMe ? 'lb-me' : ''}`}>
                  <div className={`lb-rank ${RANK_COLORS[rank] || ''}`}>
                    {RANK_EMOJIS[rank] || `#${rank}`}
                  </div>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: isMe ? 'var(--primary-dim)' : 'var(--surface2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <i className="ph ph-user" style={{ fontSize: 18, color: isMe ? 'var(--primary)' : 'var(--text3)' }} />
                  </div>
                  <div className="lb-username">
                    {u.username}
                    {isMe && <span style={{ fontSize: 11, color: 'var(--primary)', marginLeft: 6 }}>({t('leaderboard.yourRank')})</span>}
                  </div>
                  <div>
                    <div className="lb-xp">{u.xp} XP</div>
                    <div style={{ fontSize: 11, color: 'var(--text2)', textAlign: 'right' }}>{t('common.levelShort')} {u.level}</div>
                  </div>
                </motion.div>
              )
            })}

            <div style={{ textAlign: 'center', marginTop: 16, fontSize: 13, color: 'var(--text3)' }}>
              {t('leaderboard.totalUsers', { count: data.total_users })}
            </div>
          </>
        )}
      </motion.div>
    </div>
  )
}
