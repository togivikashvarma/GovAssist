import { useEffect, useState } from 'react'
import { api } from '../../api'

export default function Settings() {
  const [settings, setSettings] = useState(null)
  const [key, setKey] = useState('')
  const [show, setShow] = useState(false)
  const [model, setModel] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState('')

  const load = () =>
    api('/admin/settings').then((s) => {
      setSettings(s)
      setModel(s.gemini_model)
    })

  useEffect(() => {
    load()
  }, [])

  const save = async (e) => {
    e.preventDefault()
    setBusy('save')
    setMsg(null)
    try {
      const body = { gemini_model: model }
      if (key.trim()) body.gemini_api_key = key.trim()
      const s = await api('/admin/settings', { method: 'PUT', body })
      setSettings(s)
      setKey('')
      setMsg({ ok: true, text: 'Settings saved. The chatbot will use them immediately.' })
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    } finally {
      setBusy('')
    }
  }

  const test = async () => {
    setBusy('test')
    setMsg(null)
    try {
      const r = await api('/admin/settings/test', { method: 'POST', body: { gemini_api_key: key.trim() || null, gemini_model: model } })
      setMsg({ ok: r.ok, text: r.ok ? `✅ ${r.message} (${r.latency_ms} ms)` : `❌ ${r.message}` })
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    } finally {
      setBusy('')
    }
  }

  const clearKey = async () => {
    if (!confirm('Remove the saved Gemini API key? The chatbot will fall back to knowledge-base answers.')) return
    const s = await api('/admin/settings', { method: 'PUT', body: { gemini_api_key: '' } })
    setSettings(s)
    setMsg({ ok: true, text: 'API key removed.' })
  }

  if (!settings) return <div className="page muted">Loading…</div>

  return (
    <div className="page narrow">
      <h1>Google Gemini AI Studio API Key</h1>
      <p className="muted">The chatbot uses Gemini to generate grounded, multilingual answers from the scheme knowledge base.</p>

      <div className={`status-banner ${settings.has_api_key ? 'ok' : 'warn'}`}>
        <div className="status-dot" />
        <div>
          <div className="strong">{settings.has_api_key ? 'AI responses are enabled' : 'No API key configured'}</div>
          <div className="small">
            {settings.has_api_key
              ? `Key ${settings.gemini_api_key_masked} · model ${settings.gemini_model} · updated ${settings.updated_at?.replace('T', ' ') || ''}`
              : 'Citizens currently receive answers from the built-in knowledge base only.'}
          </div>
        </div>
      </div>

      <form className="card form" onSubmit={save}>
        <label>
          {settings.has_api_key ? 'Replace API key' : 'API key'}
          <div className="input-group">
            <input
              type={show ? 'text' : 'password'}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={settings.has_api_key ? 'Leave blank to keep the current key' : 'Paste your key, e.g. AIza…'}
              autoComplete="off"
            />
            <button type="button" className="btn btn-outline" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
          </div>
        </label>
        <label>
          Model
          <input list="models" value={model} onChange={(e) => setModel(e.target.value)} required />
          <datalist id="models">
            {settings.available_models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <span className="tiny muted">Pick a suggestion or type any model ID available to your key.</span>
        </label>
        {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
        <div className="row">
          <button className="btn btn-primary" disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save settings'}</button>
          <button type="button" className="btn btn-outline" onClick={test} disabled={!!busy}>
            {busy === 'test' ? 'Testing…' : 'Test connection'}
          </button>
          {settings.has_api_key && (
            <button type="button" className="btn btn-danger" onClick={clearKey}>Remove key</button>
          )}
        </div>
      </form>

      <div className="card help">
        <h3>How to get a key</h3>
        <ol>
          <li>Open <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio → API keys</a> and sign in.</li>
          <li>Click <b>Create API key</b> and copy it.</li>
          <li>Paste it above, click <b>Test connection</b>, then <b>Save settings</b>.</li>
        </ol>
        <p className="tiny muted">The key is stored in the server's SQLite database and is never sent to the browser in full.</p>
      </div>
    </div>
  )
}
