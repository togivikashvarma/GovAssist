import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api'

const empty = { name: '', email: '', password: '', preferred_language: 'auto' }

export default function Users() {
  const [users, setUsers] = useState([])
  const [q, setQ] = useState('')
  const [modal, setModal] = useState(null) // {mode:'create'|'edit', data}
  const [languages, setLanguages] = useState([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = () => api('/admin/users', { params: { q } }).then(setUsers).catch((e) => setError(e.message))

  useEffect(() => {
    api('/languages').then(setLanguages).catch(() => {})
  }, [])
  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [q])

  const flash = (m) => {
    setNotice(m)
    setTimeout(() => setNotice(''), 2500)
  }

  const toggle = async (u) => {
    await api(`/admin/users/${u.id}`, { method: 'PUT', body: { is_active: !u.is_active } })
    flash(`${u.name} ${u.is_active ? 'deactivated' : 'activated'}`)
    load()
  }

  const remove = async (u) => {
    if (!confirm(`Delete ${u.name} and all of their chat history? This cannot be undone.`)) return
    await api(`/admin/users/${u.id}`, { method: 'DELETE' })
    flash(`${u.name} deleted`)
    load()
  }

  const save = async (e) => {
    e.preventDefault()
    setError('')
    try {
      if (modal.mode === 'create') {
        await api('/admin/users', { method: 'POST', body: modal.data })
        flash('User created')
      } else {
        const { id, name, email, password, preferred_language } = modal.data
        const body = { name, email, preferred_language }
        if (password) body.password = password
        await api(`/admin/users/${id}`, { method: 'PUT', body })
        flash('User updated')
      }
      setModal(null)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  const set = (k) => (e) => setModal({ ...modal, data: { ...modal.data, [k]: e.target.value } })
  const langName = (c) => languages.find((l) => l.code === c)?.name || c

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>User Management</h1>
          <p className="muted">
            {users.length} citizen accounts · {users.filter((u) => u.is_active).length} active
          </p>
        </div>
        <div className="row">
          <input className="search" placeholder="🔍 Search name or email" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn btn-primary" onClick={() => { setError(''); setModal({ mode: 'create', data: { ...empty } }) }}>
            + Add user
          </button>
        </div>
      </div>

      {notice && <div className="alert alert-ok">{notice}</div>}
      {error && !modal && <div className="alert alert-error">{error}</div>}

      <div className="card no-pad">
        <table className="table">
          <thead>
            <tr>
              <th>User</th>
              <th>Language</th>
              <th>Queries</th>
              <th>Joined</th>
              <th>Last login</th>
              <th>Status</th>
              <th className="right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 && (
              <tr>
                <td colSpan={7} className="center muted pad">No users found</td>
              </tr>
            )}
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  <div className="user-cell">
                    <div className="avatar sm">{u.name[0]?.toUpperCase()}</div>
                    <div>
                      <div className="strong">{u.name}</div>
                      <div className="muted tiny">{u.email}</div>
                    </div>
                  </div>
                </td>
                <td>{langName(u.preferred_language)}</td>
                <td>
                  <Link to={`/admin/history?user_id=${u.id}`} className="link">{u.query_count}</Link>
                </td>
                <td className="tiny">{u.created_at?.slice(0, 10)}</td>
                <td className="tiny">{u.last_login ? u.last_login.replace('T', ' ').slice(0, 16) : '—'}</td>
                <td>
                  <span className={`badge ${u.is_active ? 'badge-ok' : 'badge-off'}`}>{u.is_active ? 'Active' : 'Inactive'}</span>
                </td>
                <td className="right nowrap">
                  <button className="btn btn-sm btn-outline" onClick={() => { setError(''); setModal({ mode: 'edit', data: { ...u, password: '' } }) }}>Edit</button>{' '}
                  <button className="btn btn-sm btn-outline" onClick={() => toggle(u)}>{u.is_active ? 'Deactivate' : 'Activate'}</button>{' '}
                  <button className="btn btn-sm btn-danger" onClick={() => remove(u)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <form className="modal form" onClick={(e) => e.stopPropagation()} onSubmit={save}>
            <button type="button" className="modal-close" onClick={() => setModal(null)}>✕</button>
            <h2>{modal.mode === 'create' ? 'Add new user' : 'Edit user'}</h2>
            <label>
              Full name
              <input value={modal.data.name} onChange={set('name')} required minLength={2} />
            </label>
            <label>
              Email
              <input type="email" value={modal.data.email} onChange={set('email')} required />
            </label>
            <label>
              {modal.mode === 'create' ? 'Password' : 'Reset password (leave blank to keep)'}
              <input type="password" value={modal.data.password} onChange={set('password')} minLength={6} required={modal.mode === 'create'} autoComplete="new-password" />
            </label>
            <label>
              Preferred language
              <select value={modal.data.preferred_language} onChange={set('preferred_language')}>
                {languages.map((l) => (
                  <option key={l.code} value={l.code}>{l.name}</option>
                ))}
              </select>
            </label>
            {error && <div className="alert alert-error">{error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn btn-primary">{modal.mode === 'create' ? 'Create user' : 'Save changes'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
