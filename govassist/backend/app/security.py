"""Password hashing, session tokens and auth dependencies."""
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Header, HTTPException

from .database import db, now_iso

# Fixed, constant admin credentials (as per requirements)
ADMIN_USERNAME = "Admin"
ADMIN_PASSWORD = "admin123"

SESSION_DAYS = 7
_ITERATIONS = 200_000


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), _ITERATIONS).hex()
    return f"pbkdf2${_ITERATIONS}${salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, iterations, salt, digest = stored.split("$")
        check = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), int(iterations)).hex()
        return hmac.compare_digest(check, digest)
    except Exception:
        return False


def create_session(conn, role: str, user_id: Optional[int] = None) -> str:
    token = secrets.token_urlsafe(32)
    expires = (datetime.now() + timedelta(days=SESSION_DAYS)).isoformat(timespec="seconds")
    conn.execute(
        "INSERT INTO sessions(token, user_id, role, created_at, expires_at) VALUES (?,?,?,?,?)",
        (token, user_id, role, now_iso(), expires),
    )
    return token


def _token_from_header(authorization: Optional[str]) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated")
    return authorization.split(" ", 1)[1].strip()


def _load_session(token: str) -> dict:
    with db() as conn:
        row = conn.execute("SELECT * FROM sessions WHERE token = ?", (token,)).fetchone()
        if not row or row["expires_at"] < now_iso():
            raise HTTPException(status_code=401, detail="Session expired. Please log in again.")
        return dict(row)


def get_current_user(authorization: Optional[str] = Header(None)) -> dict:
    session = _load_session(_token_from_header(authorization))
    if session["role"] != "user":
        raise HTTPException(status_code=403, detail="Citizen account required")
    with db() as conn:
        user = conn.execute("SELECT * FROM users WHERE id = ?", (session["user_id"],)).fetchone()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    if not user["is_active"]:
        raise HTTPException(status_code=403, detail="Your account has been deactivated by the administrator")
    return dict(user)


def get_admin(authorization: Optional[str] = Header(None)) -> dict:
    session = _load_session(_token_from_header(authorization))
    if session["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return {"username": ADMIN_USERNAME, "role": "admin"}


def get_session_any(authorization: Optional[str] = Header(None)) -> dict:
    return _load_session(_token_from_header(authorization))
