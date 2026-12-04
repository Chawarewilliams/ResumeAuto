"""
Live Bridge to ResumeAuto's Real Application Data Store.
Reads existing JSON, TXT, and PDF records without duplicating them.
"""
from __future__ import annotations

import json
from collections import Counter
from pathlib import Path
from typing import Any

from pypdf import PdfReader

from config import PROJECT_ROOT

_CACHE: dict[str, tuple[float, Any]] = {}


def _read_json_cached(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        mtime = path.stat().st_mtime
        key = str(path)
        if key in _CACHE and _CACHE[key][0] == mtime:
            return _CACHE[key][1]
        data = json.loads(path.read_text(encoding="utf-8", errors="ignore"))
        _CACHE[key] = (mtime, data)
        return data
    except Exception:
        return default


def get_candidate_profile() -> dict[str, Any]:
    return _read_json_cached(PROJECT_ROOT / "candidate_profile.json", {})


def get_jobs() -> list[dict[str, Any]]:
    data = _read_json_cached(PROJECT_ROOT / "jobs.json", [])
    return data if isinstance(data, list) else []


def get_recruiters() -> list[dict[str, Any]]:
    data = _read_json_cached(PROJECT_ROOT / "recruiters.json", [])
    return data if isinstance(data, list) else []


def get_role_sections() -> dict[str, Any]:
    return _read_json_cached(PROJECT_ROOT / "role_sections.json", {})


def get_templates() -> Any:
    return _read_json_cached(PROJECT_ROOT / "templates.json", {})


def get_suppression_list() -> list[Any]:
    return _read_json_cached(PROJECT_ROOT / "suppression_list.json", [])


def get_activity_log(limit: int = 100) -> list[dict[str, Any]]:
    data = _read_json_cached(PROJECT_ROOT / "activity_log.json", [])
    if not isinstance(data, list):
        return []
    return data[:limit]


def get_sent_log_summary() -> dict[str, Any]:
    sent_path = PROJECT_ROOT / "sent_log.txt"
    if not sent_path.exists():
        return {"total_sent": 0, "unique_recipients": 0, "by_date": {}, "by_hour": {}}
    mtime = sent_path.stat().st_mtime
    key = f"sent_log_summary:{sent_path}"
    if key in _CACHE and _CACHE[key][0] == mtime:
        return _CACHE[key][1]

    by_date: Counter[str] = Counter()
    by_hour: Counter[str] = Counter()
    unique: set[str] = set()
    total = 0
    for raw in sent_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw.strip()
        if not line:
            continue
        parts = line.split("|")
        email = parts[0].strip().lower()
        if "@" not in email:
            continue
        total += 1
        unique.add(email)
        d = parts[1].strip() if len(parts) > 1 and parts[1].strip() else "earlier"
        h = parts[2].strip() if len(parts) > 2 and parts[2].strip() else "unknown"
        by_date[d] += 1
        by_hour[h] += 1

    res = {
        "total_sent": total,
        "unique_recipients": len(unique),
        "by_date": dict(sorted(by_date.items(), key=lambda x: x[0], reverse=True)[:30]),
        "by_hour": dict(by_hour.most_common(12)),
    }
    _CACHE[key] = (mtime, res)
    return res


def extract_pdf_text(pdf_path: Path) -> str:
    if not pdf_path.exists():
        return ""
    try:
        reader = PdfReader(str(pdf_path))
        pages = [(p.extract_text() or "").strip() for p in reader.pages]
        return "\n\n".join(p for p in pages if p)
    except Exception:
        return ""


def get_workspace_resumes() -> list[dict[str, Any]]:
    pdfs = sorted(PROJECT_ROOT.glob("*.pdf"))
    res = []
    for pdf in pdfs:
        mtime = pdf.stat().st_mtime
        key = f"pdf_text:{pdf}"
        if key in _CACHE and _CACHE[key][0] == mtime:
            txt = _CACHE[key][1]
        else:
            txt = extract_pdf_text(pdf)
            _CACHE[key] = (mtime, txt)
        res.append({
            "filename": pdf.name,
            "size_kb": round(pdf.stat().st_size / 1024, 1),
            "text": txt,
            "preview": txt[:400],
        })
    return res
