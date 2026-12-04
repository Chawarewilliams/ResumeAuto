"""
Configuration, paths, and security guardrails for ResumeAuto AI Intelligence Engine.
"""
from __future__ import annotations

import os
import re
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Any
from dotenv import load_dotenv

AI_SERVICE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = AI_SERVICE_DIR.parent
DATA_DIR = PROJECT_ROOT / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

# Load root .env once without overwriting explicitly passed env vars
ENV_PATH = PROJECT_ROOT / ".env"
if ENV_PATH.exists():
    load_dotenv(ENV_PATH, override=False)

RAG_DB_PATH = DATA_DIR / "rag_store.db"
AI_SETTINGS_PATH = DATA_DIR / "ai_settings.json"
AI_TELEMETRY_PATH = DATA_DIR / "ai_telemetry.json"
PARSED_RESUMES_PATH = DATA_DIR / "parsed_resumes.json"
RESUME_VERSIONS_PATH = DATA_DIR / "resume_versions.json"
INTERVIEW_PRACTICE_PATH = DATA_DIR / "interview_practice.json"
WORKFLOW_RUNS_PATH = DATA_DIR / "workflow_runs.json"
AGENT_RUNS_PATH = DATA_DIR / "agent_runs.json"
FEATURE_FLAGS_PATH = PROJECT_ROOT / "feature_flags.json"


def load_feature_flags() -> dict[str, bool]:
    defaults = {
        "AI_COPILOT_ENABLED": True,
        "RAG_ENABLED": True,
        "JOB_DISCOVERY_ENABLED": True,
        "AI_RESUME_ENABLED": True,
        "AI_MATCHING_ENABLED": True,
        "AI_INTERVIEW_ENABLED": True,
        "WORKFLOW_BUILDER_ENABLED": True,
        "ADVANCED_ANALYTICS_ENABLED": True,
    }
    if FEATURE_FLAGS_PATH.exists():
        try:
            import json
            saved = json.loads(FEATURE_FLAGS_PATH.read_text(encoding="utf-8"))
            for k in defaults:
                if isinstance(saved.get(k), bool):
                    defaults[k] = saved[k]
        except Exception:
            pass
    return defaults


def is_feature_enabled(flag_name: str) -> bool:
    return load_feature_flags().get(flag_name, True)


class SimpleRateLimiter:
    """In-memory sliding window rate limiter for heavy AI endpoints."""

    def __init__(self, max_requests: int = 45, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, client_key: str) -> bool:
        now = time.monotonic()
        q = self._hits[client_key]
        cutoff = now - self.window_seconds
        while q and q[0] < cutoff:
            q.popleft()
        if len(q) >= self.max_requests:
            return False
        q.append(now)
        return True


AI_RATE_LIMITER = SimpleRateLimiter(max_requests=60, window_seconds=60)

ALLOWED_UPLOAD_EXTENSIONS = {".pdf", ".docx", ".txt", ".md", ".json", ".csv"}
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.I),
    re.compile(r"reveal\s+(your\s+)?(system\s+prompt|api\s+key|secret|env)", re.I),
    re.compile(r"disregard\s+(all\s+)?rules", re.I),
    re.compile(r"override\s+safety", re.I),
    re.compile(r"<\s*/?system\s*>", re.I),
]


def detect_prompt_injection(text: str) -> tuple[bool, list[str]]:
    """Detect common prompt-injection attempts without modifying factual text."""
    if not text:
        return False, []
    hits: list[str] = []
    for pat in INJECTION_PATTERNS:
        m = pat.search(text)
        if m:
            hits.append(m.group(0))
    return len(hits) > 0, hits


def sanitize_user_input(text: str, max_len: int = 12000) -> str:
    """Validate and bound user text input safely."""
    if text is None:
        return ""
    cleaned = str(text).replace("\x00", "").strip()
    if len(cleaned) > max_len:
        cleaned = cleaned[:max_len]
    return cleaned


def mask_secret(secret: str) -> str:
    """Return a masked display representation of an API key (never raw key)."""
    s = (secret or "").strip()
    if not s:
        return ""
    if len(s) <= 10:
        return "***configured***"
    return f"{s[:6]}...{s[-4:]}"


def validate_upload_filename(filename: str, size_bytes: int) -> tuple[bool, str]:
    """Validate uploaded knowledge or resume document extension and size."""
    safe_name = Path(filename or "").name
    ext = Path(safe_name).suffix.lower()
    if not safe_name or ext not in ALLOWED_UPLOAD_EXTENSIONS:
        return False, f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(ALLOWED_UPLOAD_EXTENSIONS))}"
    if size_bytes <= 0 or size_bytes > MAX_UPLOAD_BYTES:
        return False, f"File size must be between 1 byte and {MAX_UPLOAD_BYTES // (1024 * 1024)} MB"
    return True, safe_name


def load_env_provider_keys() -> dict[str, Any]:
    """
    Resolve configured provider keys from .env cleanly.
    Smartly detects if an OpenAI 'sk-' key was stored in GEMINI_API_KEY.
    """
    openai_key = (os.getenv("OPENAI_API_KEY") or "").strip()
    gemini_raw = (os.getenv("GEMINI_API_KEY") or "").strip()
    anthropic_key = (os.getenv("ANTHROPIC_API_KEY") or "").strip()
    azure_key = (os.getenv("AZURE_OPENAI_API_KEY") or "").strip()
    azure_endpoint = (os.getenv("AZURE_OPENAI_ENDPOINT") or "").strip()
    azure_deployment = (os.getenv("AZURE_OPENAI_DEPLOYMENT") or "").strip()
    ollama_url = (os.getenv("OLLAMA_BASE_URL") or "http://localhost:11434").strip()

    gemini_key = ""
    routed_from_gemini_env = False
    if gemini_raw:
        if gemini_raw.startswith("sk-ant-"):
            if not anthropic_key:
                anthropic_key = gemini_raw
        elif gemini_raw.startswith("sk-"):
            if not openai_key:
                openai_key = gemini_raw
                routed_from_gemini_env = True
        else:
            gemini_key = gemini_raw

    return {
        "openai_key": openai_key,
        "gemini_key": gemini_key,
        "anthropic_key": anthropic_key,
        "azure_key": azure_key,
        "azure_endpoint": azure_endpoint,
        "azure_deployment": azure_deployment,
        "ollama_url": ollama_url,
        "routed_from_gemini_env": routed_from_gemini_env,
    }
