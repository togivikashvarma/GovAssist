import { useEffect, useState } from 'react'
import { api } from '../../api'
import { useAuth } from '../../AuthContext'

export default function Profile() {
  const { auth, updateUser } = useAuth()
  const [languages, setLanguages] = useState([])
  const [form, setForm] = useState({
    name: auth.user.name,
    preferred_language: auth.user.preferred_language || 'auto',
    current_password: '',
    new_password: '',
  })
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    api('/languages').then(setLanguages).catch(() => {})
  }, [])

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const save = async (e) => {
    e.preventDefault()
    setMsg(null)
    try {
      const body = { name: form.name, preferred_language: form.preferred_language }
      if (form.new_password) {
        body.new_password = form.new_password
        body.current_password = form.current_password
      }
      const res = await api('/user/profile', { method: 'PUT', body })
      updateUser(res.user)
      setForm({ ...form, current_password: '', new_password: '' })
      setMsg({ ok: true, text: 'Profile updated successfully.' })
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }

  return (
    <div className="page narrow">
      <h1>My Profile</h1>
      <p className="muted">Member since {auth.user.created_at?.slice(0, 10)} · {auth.user.email}</p>
      <form className="card form" onSubmit={save}>
        <label>
          Full name
          <input value={form.name} onChange={set('name')} required minLength={2} />
        </label>
        <label>
          Default chat language
          <select value={form.preferred_language} onChange={set('preferred_language')}>
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name} {l.code !== 'auto' && l.native !== l.name ? `– ${l.native}` : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="divider">Change password (optional)</div>
        <div className="grid-2">
          <label>
            Current password
            <input type="password" value={form.current_password} onChange={set('current_password')} autoComplete="current-password" />
          </label>
          <label>
            New password
            <input type="password" value={form.new_password} onChange={set('new_password')} minLength={6} autoComplete="new-password" />
          </label>
        </div>
        {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
        <button className="btn btn-primary">Save changes</button>
      </form>
    </div>
  )
}
