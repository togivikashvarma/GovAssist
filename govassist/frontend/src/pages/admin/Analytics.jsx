import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api'
import { Columns, HBars, StatCard } from '../../components/Charts'

export default function Analytics() {
  const [days, setDays] = useState(14)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    setError('')
    api('/admin/analytics', { params: { days } }).then(setData).catch((e) => setError(e.message))
  }, [days])

  if (error) return <div className="page"><div className="alert alert-error">{error}</div></div>
  if (!data) return <div className="page muted">Loading analytics…</div>

  const t = data.totals
  const aiPct = t.queries ? Math.round((t.ai_answers / t.queries) * 100) : 0
  const resolvedPct = t.queries ? Math.round((t.resolved / t.queries) * 100) : 0
  const fmtDate = (d) => {
    const dt = new Date(d + 'T00:00:00')
    return `${dt.getDate()}/${dt.getMonth() + 1}`
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>History Analytics</h1>
          <p className="muted">How citizens are using the assistant — languages, sectors, intents and volumes.</p>
        </div>
        <select className="select-sm" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      </div>

      <div className="stats">
        <StatCard label="Total queries" value={t.queries} sub={`${t.queries_today} today · ${t.queries_period} in period`} accent="s-navy" />
        <StatCard label="Registered users" value={t.users} sub={`${t.active_users} active · ${t.new_users_7d} new this week`} accent="s-saffron" />
        <StatCard label="Conversations" value={t.conversations} sub={`${t.engaged_users} users chatted`} accent="s-green" />
        <StatCard label="Avg. response time" value={`${(t.avg_response_ms / 1000).toFixed(2)}s`} sub={`${aiPct}% answered by Gemini AI`} accent="s-blue" />
        <StatCard label="Scheme match rate" value={`${resolvedPct}%`} sub={`${t.resolved} queries matched to ${t.schemes} schemes`} accent="s-purple" />
      </div>

      <div className="card">
        <div className="card-head">
          <h3>Daily query volume</h3>
        </div>
        <Columns data={data.daily} labelKey="date" formatLabel={fmtDate} every={Math.ceil(data.daily.length / 14)} />
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head"><h3>Queries by language</h3></div>
          <HBars data={data.by_language} labelKey="name" color="var(--navy)" />
        </div>
        <div className="card">
          <div className="card-head"><h3>Queries by sector</h3></div>
          <HBars data={data.by_category} color="var(--saffron)" />
        </div>
        <div className="card">
          <div className="card-head"><h3>Query intent</h3></div>
          <HBars data={data.by_query_type.map((d) => ({ ...d, label: d.label.replaceAll('_', ' ') }))} color="var(--green)" />
        </div>
        <div className="card">
          <div className="card-head"><h3>Most requested schemes</h3></div>
          <HBars data={data.top_schemes} labelKey="title" color="#6b5bd6" />
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h3>Activity by hour of day</h3></div>
        <Columns data={data.hourly} labelKey="hour" formatLabel={(h) => `${h}h`} every={3} height={120} color="var(--navy)" />
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <h3>Most active users</h3>
            <Link to="/admin/users" className="link small">Manage →</Link>
          </div>
          {data.top_users.length === 0 && <div className="muted small pad">No activity yet</div>}
          <table className="table compact">
            <tbody>
              {data.top_users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="strong">{u.name}</div>
                    <div className="muted tiny">{u.email}</div>
                  </td>
                  <td className="right">
                    <Link to={`/admin/history?user_id=${u.id}`} className="tag tag-link">{u.count} queries</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <div className="card-head">
            <h3>Latest queries</h3>
            <Link to="/admin/history" className="link small">All history →</Link>
          </div>
          {data.recent.length === 0 && <div className="muted small pad">No queries yet</div>}
          <ul className="recent">
            {data.recent.map((r) => (
              <li key={r.id}>
                <div className="recent-q">{r.query}</div>
                <div className="muted tiny">
                  {r.user_name} · {r.detected_language} · {r.category} · {r.created_at?.replace('T', ' ').slice(0, 16)}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
