import { useEffect, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../AuthContext'
import { Brand } from '../components/Layout'

const GREETINGS = ['Namaste', 'नमस्ते', 'নমস্কার', 'வணக்கம்', 'నమస్కారం', 'ನಮಸ್ಕಾರ', 'നമസ്കാരം', 'નમસ્તે', 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ', 'ନମସ୍କାର', 'آداب']

export default function Login() {
  const { login } = useAuth()
  const [tab, setTab] = useState('login')
  const [form, setForm] = useState({ name: '', email: '', password: '', username: '', preferred_language: 'auto' })
  const [languages, setLanguages] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [g, setG] = useState(0)

  useEffect(() => {
    api('/languages').then(setLanguages).catch(() => {})
    const t = setInterval(() => setG((x) => (x + 1) % GREETINGS.length), 1800)
    return () => clearInterval(t)
  }, [])

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      let data
      if (tab === 'login') data = await api('/auth/login', { method: 'POST', body: { email: form.email, password: form.password } })
      else if (tab === 'register')
        data = await api('/auth/register', {
          method: 'POST',
          body: { name: form.name, email: form.email, password: form.password, preferred_language: form.preferred_language },
        })
      else data = await api('/auth/admin/login', { method: 'POST', body: { username: form.username, password: form.password } })
      login(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <div className="tricolor" />
      <section className="login-hero">
        <Brand light />
        <div className="hero-body">
          <div className="hero-greet" key={g}>
            {GREETINGS[g]}
          </div>
          <h1>Government services, answered in your language.</h1>
          <p>
            Ask about welfare schemes, documents, eligibility and application steps in English, हिन्दी, Hinglish and 10+
            Indian languages. Powered by a multilingual NLP pipeline and Google Gemini.
          </p>
          <div className="hero-points">
            <div>🗣️ 13 languages with auto-detection & voice input</div>
            <div>🏛️ 40+ central schemes and citizen services</div>
            <div>🔒 Never asks for your Aadhaar, OTP or bank details</div>
          </div>
        </div>
        <div className="hero-foot">Information assistant · Always verify on the official portal</div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="tabs">
            {[
              ['login', 'Citizen Login'],
              ['register', 'Register'],
              ['admin', 'Admin'],
            ].map(([k, l]) => (
              <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => { setTab(k); setError('') }}>
                {l}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="form">
            <h2>{tab === 'login' ? 'Welcome back' : tab === 'register' ? 'Create your account' : 'Administrator sign in'}</h2>
            <p className="muted small">
              {tab === 'admin'
                ? 'Manage the Gemini API key, users and history analytics.'
                : 'Chat with the assistant and explore government schemes.'}
            </p>

            {tab === 'register' && (
              <label>
                Full name
                <input value={form.name} onChange={set('name')} required minLength={2} placeholder="e.g. Priya Sharma" />
              </label>
            )}
            {tab === 'admin' ? (
              <label>
                Username
                <input value={form.username} onChange={set('username')} required placeholder="Admin" autoComplete="username" />
              </label>
            ) : (
              <label>
                Email
                <input type="email" value={form.email} onChange={set('email')} required placeholder="you@example.com" autoComplete="email" />
              </label>
            )}
            <label>
              Password
              <input
                type="password"
                value={form.password}
                onChange={set('password')}
                required
                minLength={tab === 'register' ? 6 : 1}
                placeholder={tab === 'register' ? 'At least 6 characters' : '••••••••'}
                autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
              />
            </label>
            {tab === 'register' && (
              <label>
                Preferred language
                <select value={form.preferred_language} onChange={set('preferred_language')}>
                  {languages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name} {l.native !== l.name && l.code !== 'auto' ? `– ${l.native}` : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {error && <div className="alert alert-error">{error}</div>}
            <button className="btn btn-primary w-full" disabled={busy}>
              {busy ? 'Please wait…' : tab === 'register' ? 'Create account' : 'Sign in'}
            </button>
            {tab === 'login' && (
              <p className="small muted center">
                New here?{' '}
                <a href="#" onClick={(e) => { e.preventDefault(); setTab('register') }}>
                  Create an account
                </a>
              </p>
            )}
          </form>
        </div>
      </section>
    </div>
  )
}
