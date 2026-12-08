import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../../api'

const ICONS = {
  Agriculture: '🌾',
  Health: '🏥',
  Housing: '🏠',
  Education: '🎓',
  'Employment & Skills': '🛠️',
  'Banking & Finance': '🏦',
  'Women & Child': '👩‍👧',
  'Social Security & Pension': '🧓',
  'Business & Entrepreneurship': '💼',
  'Citizen Services': '🪪',
  'Energy & Utilities': '⚡',
}

export default function Schemes() {
  const [schemes, setSchemes] = useState([])
  const [categories, setCategories] = useState([])
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(true)
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()

  useEffect(() => {
    Promise.all([api('/schemes'), api('/schemes/categories')])
      .then(([s, c]) => {
        setSchemes(s)
        setCategories(c)
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const id = params.get('id')
    if (id && schemes.length) {
      const s = schemes.find((x) => String(x.id) === id)
      if (s) setSelected(s)
    }
  }, [params, schemes])

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    return schemes.filter(
      (s) =>
        (!cat || s.category === cat) &&
        (!term ||
          s.title.toLowerCase().includes(term) ||
          s.description.toLowerCase().includes(term) ||
          (s.keywords || '').toLowerCase().includes(term) ||
          (s.ministry || '').toLowerCase().includes(term))
    )
  }, [schemes, q, cat])

  const grouped = useMemo(() => {
    const g = {}
    filtered.forEach((s) => (g[s.category] = g[s.category] || []).push(s))
    Object.values(g).forEach((arr) => arr.sort((a, b) => a.title.localeCompare(b.title)))
    return g
  }, [filtered])

  const close = () => {
    setSelected(null)
    if (params.get('id')) setParams({})
  }

  const ask = (s) => navigate('/app', { state: { prefill: `Tell me about ${s.title} – eligibility and how to apply` } })

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Government Schemes & Services</h1>
          <p className="muted">
            {schemes.length} central government schemes and citizen services across {categories.length} sectors, arranged by title.
          </p>
        </div>
        <input className="search" placeholder="🔍 Search by title, ministry or keyword…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="chips cat-chips">
        <button className={`chip ${!cat ? 'chip-active' : ''}`} onClick={() => setCat('')}>
          All ({schemes.length})
        </button>
        {categories.map((c) => (
          <button key={c.category} className={`chip ${cat === c.category ? 'chip-active' : ''}`} onClick={() => setCat(c.category)}>
            {ICONS[c.category] || '📁'} {c.category} ({c.count})
          </button>
        ))}
      </div>

      {loading && <div className="muted pad">Loading schemes…</div>}
      {!loading && filtered.length === 0 && <div className="empty">No schemes match “{q}”.</div>}

      {Object.entries(grouped).map(([category, list]) => (
        <section key={category} className="scheme-group">
          <h3 className="group-title">
            <span>{ICONS[category] || '📁'}</span> {category} <span className="count">{list.length}</span>
          </h3>
          <div className="scheme-grid">
            {list.map((s) => (
              <article key={s.id} className="scheme-card" onClick={() => setSelected(s)}>
                <div className="scheme-ministry">{s.ministry}</div>
                <h4>{s.title}</h4>
                <p>{s.description}</p>
                <div className="scheme-actions">
                  <span className="link">View details →</span>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}

      {selected && (
        <div className="modal-backdrop" onClick={close}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={close}>
              ✕
            </button>
            <div className="tag">
              {ICONS[selected.category]} {selected.category}
            </div>
            <h2>{selected.title}</h2>
            <div className="muted small">{selected.ministry}</div>
            <p className="lead">{selected.description}</p>
            <dl className="details">
              <dt>✅ Eligibility</dt>
              <dd>{selected.eligibility}</dd>
              <dt>🎁 Benefits</dt>
              <dd>{selected.benefits}</dd>
              <dt>📝 How to apply</dt>
              <dd>{selected.how_to_apply}</dd>
              <dt>📄 Documents required</dt>
              <dd>{selected.documents}</dd>
            </dl>
            <div className="modal-actions">
              <a className="btn btn-outline" href={selected.website} target="_blank" rel="noreferrer">
                Official website ↗
              </a>
              <button className="btn btn-primary" onClick={() => ask(selected)}>
                💬 Ask the assistant
              </button>
            </div>
            <p className="tiny muted">Scheme rules change from time to time — the official website is the final authority.</p>
          </div>
        </div>
      )}
    </div>
  )
}
