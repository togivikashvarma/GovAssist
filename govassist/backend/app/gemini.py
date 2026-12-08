"""Thin client for the Google Gemini (AI Studio) REST API."""
import httpx

API_BASE = "https://generativelanguage.googleapis.com/v1beta"


class GeminiError(Exception):
    pass


def generate(api_key: str, model: str, system_prompt: str, history: list, message: str,
             temperature: float = 0.4, timeout: float = 60.0) -> str:
    """history: list of {"role": "user"|"model", "text": str}"""
    if not api_key:
        raise GeminiError("Gemini API key is not configured")
    contents = [{"role": h["role"], "parts": [{"text": h["text"]}]} for h in history if h.get("text")]
    contents.append({"role": "user", "parts": [{"text": message}]})
    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {"temperature": temperature, "maxOutputTokens": 2048},
    }
    url = f"{API_BASE}/models/{model}:generateContent"
    try:
        resp = httpx.post(url, json=payload, headers={"x-goog-api-key": api_key}, timeout=timeout)
    except httpx.HTTPError as exc:
        raise GeminiError(f"Could not reach Gemini API: {exc}") from exc
    if resp.status_code != 200:
        try:
            msg = resp.json().get("error", {}).get("message", resp.text)
        except Exception:
            msg = resp.text
        raise GeminiError(f"Gemini API error ({resp.status_code}): {msg[:300]}")
    data = resp.json()
    try:
        parts = data["candidates"][0]["content"]["parts"]
        text = "".join(p.get("text", "") for p in parts).strip()
    except (KeyError, IndexError):
        reason = (data.get("promptFeedback") or {}).get("blockReason") or "empty response"
        raise GeminiError(f"Gemini returned no answer ({reason})")
    if not text:
        raise GeminiError("Gemini returned an empty answer")
    return text


def test_connection(api_key: str, model: str) -> str:
    return generate(api_key, model, "You are a connectivity test. Reply with exactly: OK",
                    [], "ping", temperature=0.0, timeout=30.0)
