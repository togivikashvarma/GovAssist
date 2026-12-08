import { Fragment, useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../api'

export default function History() {
  const [params, setParams] = useSearchParams()
  const [filters, setFilters] = useState({ q: '', language: '', category: '', user_id: params.get('user_id') || '' })
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ items: [], total: 0, page_size: 20 })
  const [languages, setLanguages] = useState([])
  const [categories, setCategories] = useState([])
  const [users, setUsers] = useState([])
  const [open, setOpen] = useState(null)

  useEffect(() => {
    api('/languages').then(setLanguages).catch(() => {})
    api('/schemes/categories').then(setCategories).catch(() => {})
    api('/admin/users').then(setUsers).catch(() => {})
  }, [])

  const load = () => api('/admin/history', { params: { ...filters, page } }).then(setData).catch(() => {})

  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [filters, page])

  const set = (k) => (e) => {
    setPage(1)
    setFilters({ ...filters, [k]: e.target.value })
    if (k === 'user_id') setParams(e.target.value ? { user_id: e.target.value } : {})
  }

  const remove = async (id) => {
    if (!confirm('Delete this history entry?')) return
    await api(`/admin/history/${id}`, { method: 'DELETE' })
    load()
  }

  const exportCsv = async () => {
    const all = await api('/admin/history', { params: { ...filters, page: 1, page_size: 100 } })
    let items = all.items
    const pages = Math.ceil(all.total / 100)
    for (let p = 2; p <= pages; p++) {
      const more = await api('/admin/history', { params: { ...filters, page: p, page_size: 100 } })
      items = items.concat(more.items)
    }
    const cols = ['id', 'created_at', 'user_name', 'user_email', 'query', 'detected_language', 'category', 'query_type', 'source', 'response_time_ms', 'response']
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const csv = [cols.join(','), ...items.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `govassist-history-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  const pages = Math.max(1, Math.ceil(data.total / data.page_size))
  const langName = (c) => languages.find((l) => l.code === c)?.name || c

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Query History</h1>
          <p className="muted">{data.total} citizen queries logged</p>
        </div>
        <button className="btn btn-outline" onClick={exportCsv}>⬇ Export CSV</button>
      </div>

      <div className="filters">
        <input className="search" placeholder="🔍 Search query or answer" value={filters.q} onChange={set('q')} />
        <select value={filters.user_id} onChange={set('user_id')}>
          <option value="">All users</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>{u.name}</option>
          ))}
        </select>
        <select value={filters.language} onChange={set('language')}>
          <option value="">All languages</option>
          {languages.filter((l) => l.code !== 'auto').map((l) => (
            <option key={l.code} value={l.code}>{l.name}</option>
          ))}
        </select>
        <select value={filters.category} onChange={set('category')}>
          <option value="">All sectors</option>
          {categories.map((c) => (
            <option key={c.category} value={c.category}>{c.category}</option>
          ))}
          <option value="General">General</option>
        </select>
      </div>

      <div className="card no-pad">
        <table className="table">
          <thead>
            <tr>
              <th>Time</th>
              <th>User</th>
              <th>Query</th>
              <th>Language</th>
              <th>Sector / intent</th>
              <th>Source</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.items.length === 0 && (
              <tr><td colSpan={7} className="center muted pad">No history found</td></tr>
            )}
            {data.items.map((r) => (
              <Fragment key={r.id}>
                <tr className="clickable" onClick={() => setOpen(open === r.id ? null : r.id)}>
                  <td className="tiny nowrap">{r.created_at?.replace('T', ' ').slice(0, 16)}</td>
                  <td>
                    <div className="strong small">{r.user_name || '—'}</div>
                    <div className="muted tiny">{r.user_email}</div>
                  </td>
                  <td className="q-cell">{r.query}</td>
                  <td>{langName(r.detected_language)}</td>
                  <td>
                    <div className="small">{r.category}</div>
                    <div className="muted tiny">{r.query_type?.replaceAll('_', ' ')}</div>
                  </td>
                  <td>
                    <span className={`badge ${r.source === 'gemini' ? 'badge-ok' : 'badge-warn'}`}>{r.source === 'gemini' ? 'Gemini' : 'KB'}</span>
                    <div className="muted tiny">{r.response_time_ms} ms</div>
                  </td>
                  <td className="right">
                    <button className="icon-btn" onClick={(e) => { e.stopPropagation(); remove(r.id) }} title="Delete">🗑</button>
                  </td>
                </tr>
                {open === r.id && (
                  <tr className="expanded">
                    <td colSpan={7}>
                      <div className="answer-preview">
                        <ReactMarkdown>{r.response}</ReactMarkdown>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <div className="pager">
        <button className="btn btn-sm btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Prev</button>
        <span className="small">Page {page} of {pages}</span>
        <button className="btn btn-sm btn-outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next →</button>
      </div>
    </div>
  )
}
