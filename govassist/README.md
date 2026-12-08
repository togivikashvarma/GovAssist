# GovAssist – Multilingual NLP Framework for Automated Government Service Query Resolution and Citizen Assistance

A full-stack web application where citizens ask questions about Government of India schemes and services
in their own language, and an NLP pipeline plus Google Gemini resolves them using a curated scheme knowledge base.

| Layer    | Technology                          |
|----------|-------------------------------------|
| Frontend | React 18 + Vite 5 (React Router, react-markdown) |
| Backend  | Python 3.10+ + FastAPI + Uvicorn     |
| Database | SQLite3 (`backend/govassist.db`, created automatically) |
| AI       | Google Gemini (AI Studio API key, set by the admin) |

---

## Modules

### 👤 User (Citizen) module
- Register / log in (email + password, PBKDF2-hashed).
- **Chatbot** – ask in English, Hindi, Hinglish, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Odia or Urdu.
  - Automatic language detection (or choose a language manually).
  - 🎤 Voice input and 🔊 read-aloud (browser Web Speech API – best in Chrome / Edge).
  - Each answer shows detected language, sector, intent, source (Gemini / knowledge base) and links to related schemes.
  - Conversation history with multi-turn context; delete conversations.
- **Schemes & Services** – all 41 seeded schemes/services grouped by sector and sorted by title, with search,
  category filters, a details view (eligibility, benefits, how to apply, documents, official website) and an
  "Ask the assistant" shortcut.
- **Profile** – change name, default language, password.

### 🛡️ Admin module
Fixed credentials (constant, defined in `backend/app/security.py`):

```
Username: Admin
Password: admin123
```

- **Gemini API Key** – save / replace / remove the Google AI Studio API key, choose the model, and test the connection.
  The key is stored in SQLite and only shown masked.
- **User Management** – search, add, edit, reset password, activate / deactivate and delete citizens.
- **History Analytics** – totals, daily volume, queries by language, sector, intent, most requested schemes,
  hourly activity, most active users, latest queries (7 / 14 / 30 / 90 day ranges).
- **Query History** – full log with filters (user, language, sector, text search), expandable answers,
  pagination, delete and CSV export.

---

## NLP pipeline (`backend/app/nlp.py`)

1. **Language identification** – Unicode script analysis across 10 Indic/Perso-Arabic scripts, Marathi vs Hindi
   disambiguation with lexical markers, and Hinglish (Romanised Hindi) detection.
2. **Normalisation & tokenisation** – Indic-script aware tokeniser, multilingual stop-word removal, light stemming.
3. **Sector (intent) classification** – multilingual keyword lexicon over 11 sectors.
4. **Query-type detection** – eligibility, documents, how-to-apply, benefits, status, greeting.
5. **Retrieval** – TF-IDF vector space index with cosine similarity, sector boosting, native-script keyword
   matching and a sector-level fallback.
6. **Generation** – the top schemes + full catalogue are passed as grounded context to Gemini, which answers in the
   user's language. If no key is configured (or Gemini is unreachable), a structured answer is built directly from
   the knowledge base so the chatbot still works.

---

## Setup & run (development)

### Prerequisites
- Python 3.10 or newer
- Node.js 18 or newer

### 1. Backend (terminal 1)

```bash
cd backend
python -m venv venv
# Windows:      venv\Scripts\activate
# macOS/Linux:  source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

The database is created and seeded on first start. API docs: http://127.0.0.1:8000/docs

### 2. Frontend (terminal 2)

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** – Vite proxies `/api` to the backend on port 8000.

### 3. Enable AI answers
1. Get a key at https://aistudio.google.com/apikey
2. Log in as **Admin / admin123** → **Gemini API Key** → paste the key → **Test connection** → **Save settings**.

### Single-server mode (optional)
```bash
cd frontend && npm run build
cd ../backend && uvicorn app.main:app --port 8000
```
FastAPI then also serves the built React app at http://127.0.0.1:8000.

---

## Project structure

```
govassist/
├── backend/
│   ├── requirements.txt
│   └── app/
│       ├── main.py        # FastAPI app & all REST endpoints
│       ├── database.py    # SQLite schema, connection, settings helpers
│       ├── security.py    # admin constants, password hashing, session tokens
│       ├── nlp.py         # multilingual NLP pipeline + TF-IDF retrieval
│       ├── gemini.py      # Google Gemini REST client
│       └── seed_data.py   # 41 schemes & citizen services
└── frontend/
    ├── package.json, vite.config.js, index.html
    └── src/
        ├── App.jsx, main.jsx, api.js, AuthContext.jsx, styles.css
        ├── components/   Layout.jsx, Charts.jsx
        └── pages/
            ├── Login.jsx
            ├── user/     Chat.jsx, Schemes.jsx, Profile.jsx
            └── admin/    Analytics.jsx, Users.jsx, History.jsx, Settings.jsx
```

## Main API endpoints

| Method | Path | Role |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | public |
| POST | `/api/auth/admin/login` | public |
| GET  | `/api/schemes`, `/api/schemes/categories`, `/api/schemes/{id}` | public |
| POST | `/api/chat` | user |
| GET/DELETE | `/api/chat/conversations`, `/api/chat/history/{id}` | user |
| GET/PUT/POST | `/api/admin/settings`, `/api/admin/settings/test` | admin |
| GET/POST/PUT/DELETE | `/api/admin/users[/{id}]` | admin |
| GET | `/api/admin/analytics`, `/api/admin/history` | admin |

## Notes
- To reset all data, stop the backend and delete `backend/govassist.db`.
- Scheme details are a seeded snapshot of publicly announced rules; always confirm on the official portal.
- For production, put the app behind HTTPS and move the admin credentials to environment variables.
