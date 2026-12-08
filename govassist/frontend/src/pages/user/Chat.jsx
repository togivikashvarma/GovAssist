import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../../api'
import { useAuth } from '../../AuthContext'

const SUGGESTIONS = [
  'Which schemes are available for farmers?',
  'आयुष्मान कार्ड कैसे बनवाएं?',
  'Mujhe business ke liye loan chahiye',
  'What documents do I need for a passport?',
  'வயதானவர்களுக்கு ஓய்வூதியத் திட்டம் உள்ளதா?',
  'How can a street vendor get a loan?',
]

const newId = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : String(Date.now()))

export default function Chat() {
  const { auth } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [languages, setLanguages] = useState([])
  const [language, setLanguage] = useState(auth?.user?.preferred_language || 'auto')
  const [convs, setConvs] = useState([])
  const [convId, setConvId] = useState(newId())
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const endRef = useRef(null)
  const recRef = useRef(null)
  const inputRef = useRef(null)

  const loadConvs = () => api('/chat/conversations').then(setConvs).catch(() => {})

  useEffect(() => {
    api('/languages').then(setLanguages).catch(() => {})
    loadConvs()
  }, [])

  useEffect(() => {
    if (location.state?.prefill) {
      setInput(location.state.prefill)
      navigate(location.pathname, { replace: true, state: null })
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [location.state])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, busy])

  const openConv = async (id) => {
    setError('')
    setConvId(id)
    try {
      const rows = await api(`/chat/history/${id}`)
      const msgs = []
      rows.forEach((r) => {
        msgs.push({ role: 'user', text: r.query, time: r.created_at })
        msgs.push({
          role: 'bot',
          text: r.response,
          time: r.created_at,
          meta: { language: r.detected_language, category: r.category, query_type: r.query_type, source: r.source, ms: r.response_time_ms },
          schemes: r.schemes,
        })
      })
      setMessages(msgs)
    } catch (e) {
      setError(e.message)
    }
  }

  const newChat = () => {
    setConvId(newId())
    setMessages([])
    setError('')
    inputRef.current?.focus()
  }

  const removeConv = async (id, e) => {
    e.stopPropagation()
    if (!confirm('Delete this conversation?')) return
    await api(`/chat/conversations/${id}`, { method: 'DELETE' })
    if (id === convId) newChat()
    loadConvs()
  }

  const send = async (text) => {
    const msg = (text ?? input).trim()
    if (!msg || busy) return
    setInput('')
    setError('')
    setMessages((m) => [...m, { role: 'user', text: msg, time: new Date().toISOString() }])
    setBusy(true)
    try {
      const res = await api('/chat', { method: 'POST', body: { message: msg, conversation_id: convId, language } })
      setMessages((m) => [
        ...m,
        {
          role: 'bot',
          text: res.response,
          time: new Date().toISOString(),
          meta: {
            language: res.nlp.language.code,
            languageName: res.nlp.language_name,
            category: res.nlp.category,
            query_type: res.nlp.query_type,
            source: res.source,
            ms: res.response_time_ms,
          },
          schemes: res.schemes,
        },
      ])
      loadConvs()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const speechLang = () => {
    const l = languages.find((x) => x.code === language)
    return l?.speech || 'en-IN'
  }

  const toggleMic = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) {
      setError('Voice input is not supported in this browser. Try Google Chrome or Microsoft Edge.')
      return
    }
    if (listening) {
      recRef.current?.stop()
      return
    }
    const rec = new SR()
    rec.lang = speechLang()
    rec.interimResults = true
    rec.onresult = (e) => setInput(Array.from(e.results).map((r) => r[0].transcript).join(''))
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    recRef.current = rec
    setListening(true)
    rec.start()
  }

  const speak = (text, langCode) => {
    if (!window.speechSynthesis) return
    window.speechSynthesis.cancel()
    const clean = text.replace(/[#*_>`[\]()]/g, '').replace(/https?:\/\/\S+/g, '')
    const u = new SpeechSynthesisUtterance(clean)
    const l = languages.find((x) => x.code === langCode)
    u.lang = l?.speech || 'en-IN'
    window.speechSynthesis.speak(u)
  }

  const langLabel = (code) => languages.find((l) => l.code === code)?.name || code

  return (
    <div className="chat-page">
      <aside className="conv-panel">
        <button className="btn btn-primary w-full" onClick={newChat}>
          + New conversation
        </button>
        <div className="conv-head">Recent conversations</div>
        <div className="conv-list">
          {convs.length === 0 && <div className="muted small pad">No conversations yet.</div>}
          {convs.map((c) => (
            <div key={c.conversation_id} className={`conv ${c.conversation_id === convId ? 'active' : ''}`} onClick={() => openConv(c.conversation_id)}>
              <div className="conv-title">{c.title}</div>
              <div className="conv-meta">
                {c.messages} msg · {c.updated_at?.slice(0, 10)}
                <button className="icon-btn" title="Delete" onClick={(e) => removeConv(c.conversation_id, e)}>
                  🗑
                </button>
              </div>
            </div>
          ))}
        </div>
      </aside>

      <section className="chat-main">
        <header className="chat-header">
          <div>
            <h2>Citizen Assistant</h2>
            <div className="muted small">Ask in any language — I detect it automatically.</div>
          </div>
          <label className="lang-select">
            <span>🌐</span>
            <select value={language} onChange={(e) => setLanguage(e.target.value)}>
              {languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.code === 'auto' ? 'Auto-detect language' : `${l.name}${l.native !== l.name ? ' · ' + l.native : ''}`}
                </option>
              ))}
            </select>
          </label>
        </header>

        <div className="messages">
          {messages.length === 0 && (
            <div className="welcome">
              <div className="welcome-icon">🙏</div>
              <h3>Namaste, {auth?.user?.name?.split(' ')[0]}!</h3>
              <p className="muted">
                I can help you find government schemes, check eligibility, list required documents and explain how to apply.
              </p>
              <div className="chips">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="chip" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <div key={i} className={`msg ${m.role}`}>
              {m.role === 'bot' && <div className="bot-avatar">G</div>}
              <div className="bubble">
                {m.role === 'bot' ? <ReactMarkdown components={{ a: (p) => <a {...p} target="_blank" rel="noreferrer" /> }}>{m.text}</ReactMarkdown> : m.text}
                {m.role === 'bot' && (
                  <>
                    {m.schemes?.length > 0 && (
                      <div className="related">
                        <span className="muted small">Related:</span>
                        {m.schemes.map((s) => (
                          <Link key={s.id} to={`/app/schemes?id=${s.id}`} className="tag tag-link">
                            {s.title.length > 38 ? s.title.slice(0, 38) + '…' : s.title}
                          </Link>
                        ))}
                      </div>
                    )}
                    <div className="msg-meta">
                      <span className="tag">🌐 {m.meta?.languageName || langLabel(m.meta?.language)}</span>
                      <span className="tag">🏷️ {m.meta?.category}</span>
                      <span className="tag">🎯 {m.meta?.query_type?.replaceAll('_', ' ')}</span>
                      <span className={`tag ${m.meta?.source === 'gemini' ? 'tag-green' : 'tag-amber'}`}>
                        {m.meta?.source === 'gemini' ? '✨ Gemini AI' : '📚 Knowledge base'}
                      </span>
                      <button className="icon-btn" title="Read aloud" onClick={() => speak(m.text, m.meta?.language)}>
                        🔊
                      </button>
                      <button className="icon-btn" title="Copy" onClick={() => navigator.clipboard?.writeText(m.text)}>
                        📋
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          ))}
          {busy && (
            <div className="msg bot">
              <div className="bot-avatar">G</div>
              <div className="bubble typing">
                <span />
                <span />
                <span />
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {error && <div className="alert alert-error mx">{error}</div>}

        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          <button type="button" className={`mic ${listening ? 'on' : ''}`} onClick={toggleMic} title="Voice input">
            🎤
          </button>
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            placeholder={listening ? 'Listening…' : 'Type your question… e.g. "पेंशन योजना के बारे में बताइए"'}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
          />
          <button className="btn btn-primary" disabled={busy || !input.trim()}>
            Send ➤
          </button>
        </form>
        <div className="disclaimer">Never share your Aadhaar number, OTP, passwords or bank details in chat.</div>
      </section>
    </div>
  )
}
