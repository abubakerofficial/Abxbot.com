"""
Vercel Python Serverless Function — AB Bot Quotex OTC Demo Webhook Backend
Route: POST /api/otc_trade

Uses Python's standard library (http.server.BaseHTTPRequestHandler) for fast,
zero-dependency cold starts on Vercel's Python Runtime.

Optional Vercel Environment Variables:
- API_SECRET_KEY: If set, incoming requests must send a matching `x-api-key` header.
"""

from http.server import BaseHTTPRequestHandler
import hashlib
import hmac
import json
import os

ALLOWED_DURATIONS = {"5s", "10s", "30s", "1m", "5m"}
MAX_BODY_BYTES = 16 * 1024  # 16 KB safety cap


def _normalize_amount(raw) -> float:
    try:
        val = float(raw)
    except (TypeError, ValueError):
        return 1.0
    if not (val > 0 and val == val):  # reject NaN / non-positive
        return 1.0
    clamped = max(1.0, min(1000.0, round(val, 2)))
    return int(clamped) if clamped == int(clamped) else clamped


def _normalize_duration(raw) -> str:
    dur = str(raw or "").strip().lower()
    return dur if dur in ALLOWED_DURATIONS else "1m"


def _verify_api_key(provided: str, expected: str) -> bool:
    """Constant-time verification of x-api-key against API_SECRET_KEY."""
    if not expected:
        return True
    if not provided:
        return False
    digest_a = hashlib.sha256(provided.encode("utf-8")).digest()
    digest_b = hashlib.sha256(expected.encode("utf-8")).digest()
    return hmac.compare_digest(digest_a, digest_b)


def process_otc_trade_request(method: str, headers: dict, raw_body: bytes):
    """
    Pure request processor for POST /api/otc_trade.
    Returns (status_code: int, payload: dict).
    """
    if str(method or "").upper() != "POST":
        return 405, {"ok": False, "error": "Method not allowed. Use POST."}

    # Case-insensitive lookup for optional x-api-key header
    provided_key = ""
    for k, v in (headers or {}).items():
        if str(k).lower() == "x-api-key":
            provided_key = str(v or "").strip()
            break

    expected_secret = str(os.environ.get("API_SECRET_KEY", "")).strip()
    if expected_secret and not _verify_api_key(provided_key, expected_secret):
        return 401, {
            "ok": False,
            "error": "Unauthorized: missing or invalid x-api-key header.",
        }

    if raw_body is None or len(raw_body) == 0:
        return 400, {"ok": False, "error": "Missing JSON request body."}
    if len(raw_body) > MAX_BODY_BYTES:
        return 413, {"ok": False, "error": "Request body too large."}

    try:
        parsed = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return 400, {"ok": False, "error": "Invalid JSON request body."}

    if not isinstance(parsed, dict):
        return 400, {"ok": False, "error": "Invalid JSON payload object."}

    # 1. Connection test PING
    if parsed.get("type") == "PING" and len(parsed) == 1:
        return 200, {
            "status": "connected",
            "message": "Vercel Python Backend is Live!",
        }

    # 2. Validate real Quotex OTC demo signal payload
    pair = parsed.get("pair")
    action = parsed.get("action")
    timestamp = parsed.get("timestamp")
    is_valid_signal = (
        parsed.get("source") == "AB_Bot"
        and parsed.get("mode") == "QUOTEX_OTC_DEMO"
        and isinstance(pair, str)
        and 3 <= len(pair.strip()) <= 40
        and action in ("CALL", "PUT")
        and isinstance(timestamp, str)
        and 1 <= len(timestamp.strip()) <= 64
    )

    if not is_valid_signal:
        return 400, {
            "ok": False,
            "error": "Unsupported payload format. Expected PING or QUOTEX_OTC_DEMO signal.",
        }

    raw_conf = parsed.get("confidence", 0)
    try:
        conf_val = float(raw_conf)
        confidence = max(0, min(100, round(conf_val))) if conf_val == conf_val else 0
    except (TypeError, ValueError):
        confidence = 0

    demo_signal = {
        "source": "AB_Bot",
        "mode": "QUOTEX_OTC_DEMO",
        "pair": pair.strip(),
        "action": action,
        "amount": _normalize_amount(parsed.get("amount")),
        "duration": _normalize_duration(parsed.get("duration")),
        "confidence": confidence,
        "timestamp": timestamp.strip(),
    }

    # Demo mode logging only (never logs API keys or headers)
    print("[AB Bot Python OTC Demo Webhook]", json.dumps(demo_signal), flush=True)

    # -------------------------------------------------------------------------
    # EXPERIMENTAL QUOTEX DEMO LOGIC PLACEHOLDER
    # -------------------------------------------------------------------------
    # Attach optional unofficial Quotex Demo execution logic here later.
    # Always verify against demo balance only, enforce strict risk caps, and
    # wrap broker/network calls in try/except so errors never crash this route.
    #
    # Example pattern:
    #   if os.environ.get("QUOTEX_DEMO_ENABLED") == "1":
    #       # Forward demo_signal to your unofficial Python Quotex demo client
    #       # using credentials stored strictly in Vercel Environment Variables.
    #       pass
    # -------------------------------------------------------------------------

    return 200, {
        "status": "demo_received",
        "pair": demo_signal["pair"],
        "action": demo_signal["action"],
        "amount": demo_signal["amount"],
        "duration": demo_signal["duration"],
        "confidence": demo_signal["confidence"],
        "timestamp": demo_signal["timestamp"],
        "backend": "python",
    }


class handler(BaseHTTPRequestHandler):
    def _send_json(self, status_code: int, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate, max-age=0")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"ok": False, "error": "Invalid Content-Length header."})
            return

        if content_length > MAX_BODY_BYTES:
            self._send_json(413, {"ok": False, "error": "Request body too large."})
            return

        raw_body = self.rfile.read(content_length) if content_length > 0 else b""
        status_code, payload = process_otc_trade_request(
            "POST", dict(self.headers.items()), raw_body
        )
        self._send_json(status_code, payload)

    def do_GET(self):
        self._send_json(405, {"ok": False, "error": "Method not allowed. Use POST."})

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Allow", "POST, OPTIONS")
        self.end_headers()

    def log_message(self, format, *args):  # noqa: A002
        # Suppress default noisy BaseHTTPRequestHandler stderr logs containing raw client lines
        return
