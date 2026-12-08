"""GovAssist – Multilingual NLP framework for government service query resolution."""
import os
import time
import uuid
from collections import Counter
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import gemini
from .database import db, get_setting, init_db, now_iso, set_setting
from .nlp import LANGUAGES, SchemeIndex, analyze
from .security import (ADMIN_PASSWORD, ADMIN_USERNAME, create_session, get_admin, get_current_user,
                       get_session_any, hash_password, verify_password)

app = FastAPI(title="GovAssist API", version="1.0.0",
              description="Multilingual NLP framework for automated government service query resolution")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

INDEX = SchemeIndex()


def _scheme_rows(conn):
    return [dict(r) for r in conn.execute("SELECT * FROM schemes ORDER BY category, title").fetchall()]


@app.on_event("startup")
def startup():
    init_db()
    with db() as conn:
        INDEX.build(_scheme_rows(conn))


# ----------------------------------------------------------------- models
class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=6, max_length=128)
    preferred_language: str = "auto"


class LoginIn(BaseModel):
    email: str
    password: str


class AdminLoginIn(BaseModel):
    username: str
    password: str


class ProfileIn(BaseModel):
    name: Optional[str] = None
    preferred_language: Optional[str] = None
    current_password: Optional[str] = None
    new_password: Optional[str] = None


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    conversation_id: Optional[str] = None
    language: str = "auto"


class SettingsIn(BaseModel):
    gemini_api_key: Optional[str] = None
    gemini_model: Optional[str] = None


class AdminUserIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=5, max_length=120)
    password: str = Field(min_length=6, max_length=128)
    preferred_language: str = "auto"


class AdminUserUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    is_active: Optional[bool] = None
    password: Optional[str] = None
    preferred_language: Optional[str] = None


def _public_user(u) -> dict:
    u = dict(u)
    u.pop("password_hash", None)
    u["is_active"] = bool(u.get("is_active"))
    return u


def _valid_email(email: str) -> str:
    email = email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(400, "Please enter a valid email address")
    return email


# ----------------------------------------------------------------- auth
@app.post("/api/auth/register")
def register(body: RegisterIn):
    email = _valid_email(body.email)
    lang = body.preferred_language if body.preferred_language in LANGUAGES or body.preferred_language == "auto" else "auto"
    with db() as conn:
        if conn.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
            raise HTTPException(400, "An account with this email already exists")
        cur = conn.execute(
            "INSERT INTO users(name, email, password_hash, preferred_language, is_active, created_at, last_login) "
            "VALUES (?,?,?,?,1,?,?)",
            (body.name.strip(), email, hash_password(body.password), lang, now_iso(), now_iso()),
        )
        token = create_session(conn, "user", cur.lastrowid)
        user = conn.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone()
    return {"token": token, "role": "user", "user": _public_user(user)}


@app.post("/api/auth/login")
def login(body: LoginIn):
    email = body.email.strip().lower()
    with db() as conn:
        user = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if not user or not verify_password(body.password, user["password_hash"]):
            raise HTTPException(401, "Invalid email or password")
        if not user["is_active"]:
            raise HTTPException(403, "Your account has been deactivated. Please contact the administrator.")
        conn.execute("UPDATE users SET last_login = ? WHERE id = ?", (now_iso(), user["id"]))
        token = create_session(conn, "user", user["id"])
    return {"token": token, "role": "user", "user": _public_user(user)}


@app.post("/api/auth/admin/login")
def admin_login(body: AdminLoginIn):
    if body.username != ADMIN_USERNAME or body.password != ADMIN_PASSWORD:
        raise HTTPException(401, "Invalid admin credentials")
    with db() as conn:
        token = create_session(conn, "admin")
    return {"token": token, "role": "admin", "user": {"name": ADMIN_USERNAME, "username": ADMIN_USERNAME}}


@app.post("/api/auth/logout")
def logout(session: dict = Depends(get_session_any)):
    with db() as conn:
        conn.execute("DELETE FROM sessions WHERE token = ?", (session["token"],))
    return {"ok": True}


@app.get("/api/auth/me")
def me(session: dict = Depends(get_session_any)):
    if session["role"] == "admin":
        return {"role": "admin", "user": {"name": ADMIN_USERNAME, "username": ADMIN_USERNAME}}
    user = get_current_user(f"Bearer {session['token']}")
    return {"role": "user", "user": _public_user(user)}


@app.put("/api/user/profile")
def update_profile(body: ProfileIn, user: dict = Depends(get_current_user)):
    with db() as conn:
        if body.name:
            conn.execute("UPDATE users SET name = ? WHERE id = ?", (body.name.strip(), user["id"]))
        if body.preferred_language and (body.preferred_language in LANGUAGES or body.preferred_language == "auto"):
            conn.execute("UPDATE users SET preferred_language = ? WHERE id = ?", (body.preferred_language, user["id"]))
        if body.new_password:
            if len(body.new_password) < 6:
                raise HTTPException(400, "New password must be at least 6 characters")
            if not verify_password(body.current_password or "", user["password_hash"]):
                raise HTTPException(400, "Current password is incorrect")
            conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(body.new_password), user["id"]))
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    return {"user": _public_user(updated)}


# ----------------------------------------------------------------- public catalogue
@app.get("/api/languages")
def languages():
    return [{"code": "auto", "name": "Auto-detect", "native": "Auto", "speech": "en-IN"}] + [
        {"code": k, **v} for k, v in LANGUAGES.items()
    ]


@app.get("/api/schemes")
def list_schemes(q: str = "", category: str = ""):
    sql, params = "SELECT * FROM schemes WHERE 1=1", []
    if q:
        sql += " AND (title LIKE ? OR description LIKE ? OR keywords LIKE ? OR ministry LIKE ?)"
        like = f"%{q.strip()}%"
        params += [like, like, like, like]
    if category:
        sql += " AND category = ?"
        params.append(category)
    sql += " ORDER BY category, title"
    with db() as conn:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]


@app.get("/api/schemes/categories")
def categories():
    with db() as conn:
        rows = conn.execute("SELECT category, COUNT(*) AS count FROM schemes GROUP BY category ORDER BY category").fetchall()
    return [dict(r) for r in rows]


@app.get("/api/schemes/{scheme_id}")
def get_scheme(scheme_id: int):
    with db() as conn:
        row = conn.execute("SELECT * FROM schemes WHERE id = ?", (scheme_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Scheme not found")
    return dict(row)


# ----------------------------------------------------------------- chatbot
def _scheme_block(s: dict) -> str:
    return (
        f"### {s['title']} [{s['category']}]\n"
        f"Ministry: {s['ministry']}\nAbout: {s['description']}\nEligibility: {s['eligibility']}\n"
        f"Benefits: {s['benefits']}\nHow to apply: {s['how_to_apply']}\nDocuments: {s['documents']}\n"
        f"Official website: {s['website']}"
    )


def _build_system_prompt(lang_code: str, nlp: dict, catalog: list) -> str:
    lang = LANGUAGES.get(lang_code, LANGUAGES["en"])
    matched = "\n\n".join(_scheme_block(m["scheme"]) for m in nlp["matches"]) or "(no direct match found)"
    catalogue = "\n".join(f"- {s['title']} ({s['category']}) – {s['website']}" for s in catalog)
    if lang_code == "hinglish":
        lang_rule = "Reply in Hinglish (Hindi written in Latin/Roman script), matching the user's style."
    else:
        lang_rule = (f"Reply ONLY in {lang['name']} ({lang['native']}) using its native script. "
                     "Keep scheme names, numbers and URLs as they are.")
    return f"""You are GovAssist, a friendly multilingual virtual assistant that helps Indian citizens
understand and access Government of India services and welfare schemes.

LANGUAGE: {lang_rule}

NLP ANALYSIS OF THE CURRENT QUERY
- Detected sector: {nlp['category']}
- Query intent: {nlp['query_type']}

RULES
1. Ground your answer in the KNOWLEDGE BASE below. Prefer the "Most relevant schemes" section.
2. If the knowledge base does not cover the question, give careful general guidance and direct the citizen
   to the official portal / nearest Common Service Centre (CSC). Never invent amounts, dates or URLs.
3. Structure answers with short markdown headings or bullet points: what it is, eligibility, benefits,
   how to apply, documents – focusing on what the user asked (intent: {nlp['query_type']}).
4. Be concise (under ~250 words unless the user asks for more), polite and easy to understand.
5. Mention that rules can change and the official website is the final authority.
6. Never ask for Aadhaar numbers, bank details, OTPs or passwords. Warn users not to share them.
7. Politely decline topics unrelated to government services and citizen assistance.

KNOWLEDGE BASE – Most relevant schemes
{matched}

KNOWLEDGE BASE – Full catalogue (title, sector, website)
{catalogue}
"""


FALLBACK_TEXT = {
    "en": ("Here is what I found for your query", "I could not find a matching scheme. Try keywords like *farmer*, *health insurance*, *pension*, *scholarship* or *business loan*, or browse the **Schemes** page."),
    "hi": ("आपके प्रश्न के लिए यह जानकारी मिली", "कोई मेल खाती योजना नहीं मिली। कृपया *किसान*, *स्वास्थ्य बीमा*, *पेंशन*, *छात्रवृत्ति* जैसे शब्दों का प्रयोग करें या **योजनाएँ** पेज देखें।"),
    "hinglish": ("Aapke sawal ke liye yeh jaankari mili", "Koi matching yojana nahi mili. *kisan*, *health insurance*, *pension*, *scholarship* jaise keywords try karein."),
}


def _fallback_answer(nlp: dict, lang_code: str, reason: str) -> str:
    head, none = FALLBACK_TEXT.get(lang_code, FALLBACK_TEXT["en"])
    if nlp["query_type"] == "greeting":
        return ("🙏 Namaste! I am **GovAssist**. Ask me about any government scheme or citizen service – "
                "for example *\"Which schemes are there for farmers?\"* or *\"आयुष्मान कार्ड कैसे बनवाएं?\"*")
    if not nlp["matches"]:
        body = none
    else:
        parts = [f"**{head}:**\n"]
        for m in nlp["matches"]:
            s = m["scheme"]
            parts.append(
                f"#### {s['title']}\n{s['description']}\n\n"
                f"- **Eligibility:** {s['eligibility']}\n- **Benefits:** {s['benefits']}\n"
                f"- **How to apply:** {s['how_to_apply']}\n- **Documents:** {s['documents']}\n"
                f"- **Official website:** {s['website']}\n"
            )
        body = "\n".join(parts)
    note = f"\n\n> ℹ️ {reason}" if reason else ""
    return body + note


@app.post("/api/chat")
def chat(body: ChatIn, user: dict = Depends(get_current_user)):
    started = time.perf_counter()
    message = body.message.strip()
    conversation_id = body.conversation_id or uuid.uuid4().hex
    lang_pref = body.language if body.language else (user.get("preferred_language") or "auto")
    nlp = analyze(message, INDEX, lang_pref)
    lang_code = nlp["language"]["code"]

    with db() as conn:
        api_key = get_setting(conn, "gemini_api_key")
        model = get_setting(conn, "gemini_model") or "gemini-2.5-flash"
        catalog = _scheme_rows(conn)
        prev = conn.execute(
            "SELECT query, response FROM chats WHERE user_id = ? AND conversation_id = ? ORDER BY id DESC LIMIT 6",
            (user["id"], conversation_id),
        ).fetchall()

    history = []
    for r in reversed(prev):
        history.append({"role": "user", "text": r["query"]})
        history.append({"role": "model", "text": r["response"]})

    source, reason = "gemini", ""
    if api_key:
        try:
            answer = gemini.generate(api_key, model, _build_system_prompt(lang_code, nlp, catalog), history, message)
        except gemini.GeminiError as exc:
            source, reason = "fallback", "AI service is temporarily unavailable, showing results from the scheme knowledge base."
            print(f"[GovAssist] Gemini error: {exc}")
            answer = _fallback_answer(nlp, lang_code, reason)
    else:
        source = "fallback"
        reason = "AI responses are not enabled yet (the administrator has not configured a Gemini API key). Showing results from the scheme knowledge base."
        answer = _fallback_answer(nlp, lang_code, reason)

    elapsed = int((time.perf_counter() - started) * 1000)
    matched_ids = ",".join(str(m["scheme"]["id"]) for m in nlp["matches"])
    with db() as conn:
        cur = conn.execute(
            "INSERT INTO chats(user_id, conversation_id, query, detected_language, category, query_type, "
            "matched_scheme_ids, response, source, response_time_ms, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (user["id"], conversation_id, message, lang_code, nlp["category"], nlp["query_type"],
             matched_ids, answer, source, elapsed, now_iso()),
        )
        chat_id = cur.lastrowid
    return {
        "id": chat_id,
        "conversation_id": conversation_id,
        "response": answer,
        "source": source,
        "response_time_ms": elapsed,
        "nlp": {
            "language": nlp["language"],
            "language_name": LANGUAGES.get(lang_code, {}).get("name", lang_code),
            "category": nlp["category"],
            "query_type": nlp["query_type"],
            "tokens": nlp["tokens"],
        },
        "schemes": [{"id": m["scheme"]["id"], "title": m["scheme"]["title"], "score": m["score"],
                     "website": m["scheme"]["website"]} for m in nlp["matches"]],
    }


@app.get("/api/chat/conversations")
def conversations(user: dict = Depends(get_current_user)):
    with db() as conn:
        rows = conn.execute(
            "SELECT conversation_id, MIN(id) AS first_id, COUNT(*) AS messages, MAX(created_at) AS updated_at "
            "FROM chats WHERE user_id = ? GROUP BY conversation_id ORDER BY updated_at DESC",
            (user["id"],),
        ).fetchall()
        out = []
        for r in rows:
            first = conn.execute("SELECT query FROM chats WHERE id = ?", (r["first_id"],)).fetchone()
            out.append({"conversation_id": r["conversation_id"], "title": first["query"][:60],
                        "messages": r["messages"], "updated_at": r["updated_at"]})
    return out


@app.get("/api/chat/history/{conversation_id}")
def conversation_history(conversation_id: str, user: dict = Depends(get_current_user)):
    with db() as conn:
        rows = conn.execute(
            "SELECT * FROM chats WHERE user_id = ? AND conversation_id = ? ORDER BY id",
            (user["id"], conversation_id),
        ).fetchall()
        result = []
        for r in rows:
            ids = [int(i) for i in (r["matched_scheme_ids"] or "").split(",") if i]
            schemes = []
            if ids:
                q = f"SELECT id, title, website FROM schemes WHERE id IN ({','.join('?' * len(ids))})"
                schemes = [dict(s) for s in conn.execute(q, ids).fetchall()]
            result.append({**dict(r), "schemes": schemes})
    return result


@app.delete("/api/chat/conversations/{conversation_id}")
def delete_conversation(conversation_id: str, user: dict = Depends(get_current_user)):
    with db() as conn:
        conn.execute("DELETE FROM chats WHERE user_id = ? AND conversation_id = ?", (user["id"], conversation_id))
    return {"ok": True}


# ----------------------------------------------------------------- admin: settings
def _mask(key: str) -> str:
    if not key:
        return ""
    return key[:4] + "•" * max(4, len(key) - 8) + key[-4:] if len(key) > 8 else "•" * len(key)


@app.get("/api/admin/settings")
def admin_get_settings(_: dict = Depends(get_admin)):
    with db() as conn:
        key = get_setting(conn, "gemini_api_key")
        model = get_setting(conn, "gemini_model")
        updated = conn.execute("SELECT updated_at FROM settings WHERE key='gemini_api_key'").fetchone()
    return {"gemini_api_key_masked": _mask(key), "has_api_key": bool(key), "gemini_model": model,
            "updated_at": updated["updated_at"] if updated else None,
            "available_models": ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro", "gemini-2.0-flash"]}


@app.put("/api/admin/settings")
def admin_update_settings(body: SettingsIn, _: dict = Depends(get_admin)):
    with db() as conn:
        if body.gemini_api_key is not None:
            set_setting(conn, "gemini_api_key", body.gemini_api_key.strip())
        if body.gemini_model:
            set_setting(conn, "gemini_model", body.gemini_model.strip())
    return admin_get_settings(_)


@app.post("/api/admin/settings/test")
def admin_test_settings(body: SettingsIn, _: dict = Depends(get_admin)):
    with db() as conn:
        key = (body.gemini_api_key or "").strip() or get_setting(conn, "gemini_api_key")
        model = (body.gemini_model or "").strip() or get_setting(conn, "gemini_model")
    if not key:
        raise HTTPException(400, "No API key provided or saved")
    started = time.perf_counter()
    try:
        reply = gemini.test_connection(key, model)
    except gemini.GeminiError as exc:
        return {"ok": False, "message": str(exc)}
    return {"ok": True, "message": f"Connected to {model} successfully", "reply": reply[:100],
            "latency_ms": int((time.perf_counter() - started) * 1000)}


# ----------------------------------------------------------------- admin: users
@app.get("/api/admin/users")
def admin_users(q: str = "", _: dict = Depends(get_admin)):
    sql = ("SELECT u.*, COUNT(c.id) AS query_count, MAX(c.created_at) AS last_query "
           "FROM users u LEFT JOIN chats c ON c.user_id = u.id")
    params = []
    if q:
        sql += " WHERE u.name LIKE ? OR u.email LIKE ?"
        params = [f"%{q}%", f"%{q}%"]
    sql += " GROUP BY u.id ORDER BY u.created_at DESC"
    with db() as conn:
        return [_public_user(r) for r in conn.execute(sql, params).fetchall()]


@app.post("/api/admin/users")
def admin_create_user(body: AdminUserIn, _: dict = Depends(get_admin)):
    email = _valid_email(body.email)
    with db() as conn:
        if conn.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
            raise HTTPException(400, "An account with this email already exists")
        cur = conn.execute(
            "INSERT INTO users(name, email, password_hash, preferred_language, is_active, created_at) VALUES (?,?,?,?,1,?)",
            (body.name.strip(), email, hash_password(body.password), body.preferred_language, now_iso()),
        )
        row = conn.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone()
    return _public_user(row)


@app.put("/api/admin/users/{user_id}")
def admin_update_user(user_id: int, body: AdminUserUpdate, _: dict = Depends(get_admin)):
    with db() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row:
            raise HTTPException(404, "User not found")
        if body.name:
            conn.execute("UPDATE users SET name = ? WHERE id = ?", (body.name.strip(), user_id))
        if body.email:
            email = _valid_email(body.email)
            clash = conn.execute("SELECT 1 FROM users WHERE email = ? AND id != ?", (email, user_id)).fetchone()
            if clash:
                raise HTTPException(400, "Email already in use")
            conn.execute("UPDATE users SET email = ? WHERE id = ?", (email, user_id))
        if body.preferred_language:
            conn.execute("UPDATE users SET preferred_language = ? WHERE id = ?", (body.preferred_language, user_id))
        if body.is_active is not None:
            conn.execute("UPDATE users SET is_active = ? WHERE id = ?", (1 if body.is_active else 0, user_id))
            if not body.is_active:
                conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        if body.password:
            if len(body.password) < 6:
                raise HTTPException(400, "Password must be at least 6 characters")
            conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hash_password(body.password), user_id))
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return _public_user(row)


@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(user_id: int, _: dict = Depends(get_admin)):
    with db() as conn:
        conn.execute("DELETE FROM chats WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
    return {"ok": True}


# ----------------------------------------------------------------- admin: history & analytics
@app.get("/api/admin/history")
def admin_history(q: str = "", user_id: Optional[int] = None, language: str = "", category: str = "",
                  page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                  _: dict = Depends(get_admin)):
    where, params = ["1=1"], []
    if q:
        where.append("(c.query LIKE ? OR c.response LIKE ?)")
        params += [f"%{q}%", f"%{q}%"]
    if user_id:
        where.append("c.user_id = ?")
        params.append(user_id)
    if language:
        where.append("c.detected_language = ?")
        params.append(language)
    if category:
        where.append("c.category = ?")
        params.append(category)
    w = " AND ".join(where)
    with db() as conn:
        total = conn.execute(f"SELECT COUNT(*) FROM chats c WHERE {w}", params).fetchone()[0]
        rows = conn.execute(
            f"SELECT c.*, u.name AS user_name, u.email AS user_email FROM chats c "
            f"LEFT JOIN users u ON u.id = c.user_id WHERE {w} ORDER BY c.id DESC LIMIT ? OFFSET ?",
            params + [page_size, (page - 1) * page_size],
        ).fetchall()
    return {"total": total, "page": page, "page_size": page_size, "items": [dict(r) for r in rows]}


@app.delete("/api/admin/history/{chat_id}")
def admin_delete_history(chat_id: int, _: dict = Depends(get_admin)):
    with db() as conn:
        conn.execute("DELETE FROM chats WHERE id = ?", (chat_id,))
    return {"ok": True}


@app.get("/api/admin/analytics")
def admin_analytics(days: int = Query(14, ge=1, le=365), _: dict = Depends(get_admin)):
    today = datetime.now().date()
    since = (today - timedelta(days=days - 1)).isoformat()
    week_ago = (datetime.now() - timedelta(days=7)).isoformat(timespec="seconds")
    with db() as conn:
        one = lambda sql, p=(): conn.execute(sql, p).fetchone()[0]
        totals = {
            "users": one("SELECT COUNT(*) FROM users"),
            "active_users": one("SELECT COUNT(*) FROM users WHERE is_active = 1"),
            "new_users_7d": one("SELECT COUNT(*) FROM users WHERE created_at >= ?", (week_ago,)),
            "queries": one("SELECT COUNT(*) FROM chats"),
            "queries_today": one("SELECT COUNT(*) FROM chats WHERE substr(created_at,1,10) = ?", (today.isoformat(),)),
            "queries_period": one("SELECT COUNT(*) FROM chats WHERE substr(created_at,1,10) >= ?", (since,)),
            "conversations": one("SELECT COUNT(DISTINCT conversation_id) FROM chats"),
            "engaged_users": one("SELECT COUNT(DISTINCT user_id) FROM chats"),
            "avg_response_ms": int(one("SELECT COALESCE(AVG(response_time_ms),0) FROM chats") or 0),
            "ai_answers": one("SELECT COUNT(*) FROM chats WHERE source = 'gemini'"),
            "kb_answers": one("SELECT COUNT(*) FROM chats WHERE source = 'fallback'"),
            "schemes": one("SELECT COUNT(*) FROM schemes"),
            "resolved": one("SELECT COUNT(*) FROM chats WHERE matched_scheme_ids IS NOT NULL AND matched_scheme_ids != ''"),
        }
        grp = lambda col: [
            {"label": r[0] or "unknown", "count": r[1]}
            for r in conn.execute(
                f"SELECT {col}, COUNT(*) FROM chats WHERE substr(created_at,1,10) >= ? GROUP BY {col} ORDER BY 2 DESC",
                (since,),
            ).fetchall()
        ]
        by_language = grp("detected_language")
        for item in by_language:
            item["name"] = LANGUAGES.get(item["label"], {}).get("name", item["label"])
        by_category = grp("category")
        by_type = grp("query_type")

        daily_rows = dict(conn.execute(
            "SELECT substr(created_at,1,10), COUNT(*) FROM chats WHERE substr(created_at,1,10) >= ? GROUP BY 1",
            (since,),
        ).fetchall())
        daily = [{"date": (today - timedelta(days=i)).isoformat(),
                  "count": daily_rows.get((today - timedelta(days=i)).isoformat(), 0)} for i in range(days - 1, -1, -1)]

        hourly_rows = dict(conn.execute(
            "SELECT CAST(substr(created_at,12,2) AS INTEGER), COUNT(*) FROM chats WHERE substr(created_at,1,10) >= ? GROUP BY 1",
            (since,),
        ).fetchall())
        hourly = [{"hour": h, "count": hourly_rows.get(h, 0)} for h in range(24)]

        scheme_counter = Counter()
        for (ids,) in conn.execute(
            "SELECT matched_scheme_ids FROM chats WHERE substr(created_at,1,10) >= ?", (since,)
        ).fetchall():
            for i in (ids or "").split(","):
                if i:
                    scheme_counter[int(i)] += 1
        titles = {r["id"]: r["title"] for r in conn.execute("SELECT id, title FROM schemes").fetchall()}
        top_schemes = [{"id": i, "title": titles.get(i, f"#{i}"), "count": c} for i, c in scheme_counter.most_common(8)]

        top_users = [dict(r) for r in conn.execute(
            "SELECT u.id, u.name, u.email, COUNT(c.id) AS count FROM chats c JOIN users u ON u.id = c.user_id "
            "WHERE substr(c.created_at,1,10) >= ? GROUP BY u.id ORDER BY count DESC LIMIT 5", (since,)
        ).fetchall()]
        recent = [dict(r) for r in conn.execute(
            "SELECT c.id, c.query, c.detected_language, c.category, c.source, c.created_at, u.name AS user_name "
            "FROM chats c LEFT JOIN users u ON u.id = c.user_id ORDER BY c.id DESC LIMIT 8"
        ).fetchall()]

    return {"days": days, "totals": totals, "by_language": by_language, "by_category": by_category,
            "by_query_type": by_type, "daily": daily, "hourly": hourly, "top_schemes": top_schemes,
            "top_users": top_users, "recent": recent}


@app.get("/api/health")
def health():
    return {"status": "ok", "time": now_iso()}


# ----------------------------------------------------------------- serve built frontend (optional)
DIST = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist"))
if os.path.isdir(DIST):
    app.mount("/assets", StaticFiles(directory=os.path.join(DIST, "assets")), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(404, "Not found")
        target = os.path.join(DIST, full_path)
        if full_path and os.path.isfile(target):
            return FileResponse(target)
        return FileResponse(os.path.join(DIST, "index.html"))
