"""
Live Authorized Public Job Discovery & Enrichment Service.
Fetches real job openings with descriptions from Remotive and Arbeitnow JSON APIs,
scores them against candidate_profile.json, deduplicates against jobs.json, and saves cleanly.
"""
from __future__ import annotations

import hashlib
import html
import json
import re
from datetime import datetime, timezone
from typing import Any

import httpx

from config import PROJECT_ROOT
import data_bridge
from services.resume_ai import KNOWN_SKILLS

_TAG_RE = re.compile(r"<[^>]+>")


def _clean_html(raw: str) -> str:
    txt = html.unescape(_TAG_RE.sub(" ", raw or ""))
    return re.sub(r"\s+", " ", txt).strip()


def _normalize_url(url: str) -> str:
    u = re.sub(r"^https?://", "", (url or "").strip().lower())
    u = re.sub(r"\?.*$", "", u)
    return u.rstrip("/")


def _score_job_against_profile(title: str, description: str, skills: list[str], location: str, prof: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    cand_skills = {s.lower() for s in (prof.get("core_skills") or []) + (prof.get("secondary_skills") or [])}
    blob = f"{title} {description} {' '.join(skills)}".lower()
    jd_skills = {s for s in KNOWN_SKILLS if re.search(rf"(?<!\w){re.escape(s)}(?!\w)", blob)}
    jd_skills |= {str(s).lower().strip() for s in skills if s}

    matched = sorted(cand_skills & jd_skills)
    missing = sorted(jd_skills - cand_skills)
    overlap_ratio = len(matched) / max(1, len(jd_skills))
    loc_bonus = 15 if any(k in (location or "").lower() for k in ("remote", "anywhere", "india", "worldwide")) else 6
    title_bonus = 18 if any(k in title.lower() for k in ("python", "backend", "ai", "full stack", "fullstack", "data", "software", "api")) else 6
    score = int(min(96, max(42, round(38 + (overlap_ratio * 35) + loc_bonus + title_bonus))))
    tier = "STRONG_MATCH" if score >= 75 else ("GOOD_MATCH" if score >= 58 else "PARTIAL_MATCH")
    return score, {
        "score": score,
        "tier": tier,
        "matched_skills": matched[:12],
        "missing_skills": missing[:10],
        "summary": f"Score: {score}% ({tier}) — {len(matched)} matching skills, {len(missing)} gap(s)",
    }


def fetch_and_ingest_live_jobs(role_track: str = "python_developer", limit: int = 20, persist: bool = True) -> dict[str, Any]:
    """Fetch real remote/tech job postings from Remotive & Arbeitnow, score, deduplicate, and persist."""
    prof = data_bridge.get_candidate_profile()
    rs = data_bridge.get_role_sections().get("sections", {})
    track_tags = [t.lower() for t in (rs.get(role_track, {}).get("tags") or ["python", "backend", "api", "ai", "data"])]
    candidates: list[dict[str, Any]] = []

    with httpx.Client(timeout=10.0) as client:
        # 1. Remotive Public Jobs API
        try:
            r1 = client.get("https://remotive.com/api/remote-jobs?category=software-dev&limit=30")
            if r1.status_code == 200:
                for item in r1.json().get("jobs", []):
                    title = str(item.get("title") or "").strip()
                    company = str(item.get("company_name") or "").strip()
                    desc = _clean_html(item.get("description") or "")
                    tags = [str(t).strip() for t in (item.get("tags") or []) if t]
                    url = str(item.get("url") or "").strip()
                    loc = str(item.get("candidate_required_location") or "Remote").strip()
                    if title and company and desc:
                        candidates.append({
                            "source": "Remotive_API",
                            "job_title": title,
                            "company": company,
                            "location": loc,
                            "work_mode": "Remote",
                            "experience_required": "2-5 years",
                            "salary": str(item.get("salary") or "Competitive"),
                            "skills": tags[:10],
                            "description": desc[:2500],
                            "job_url": url,
                            "posted_at": item.get("publication_date"),
                        })
        except Exception:
            pass

        # 2. Arbeitnow Public Job Board API
        try:
            r2 = client.get("https://www.arbeitnow.com/api/job-board-api")
            if r2.status_code == 200:
                for item in (r2.json().get("data") or [])[:60]:
                    title = str(item.get("title") or "").strip()
                    company = str(item.get("company_name") or "").strip()
                    desc = _clean_html(item.get("description") or "")
                    tags = [str(t).strip() for t in (item.get("tags") or []) if t]
                    url = str(item.get("url") or "").strip()
                    loc = str(item.get("location") or ("Remote" if item.get("remote") else "Hybrid")).strip()
                    if title and company and desc:
                        candidates.append({
                            "source": "Arbeitnow_API",
                            "job_title": title,
                            "company": company,
                            "location": loc,
                            "work_mode": "Remote" if item.get("remote") else "Hybrid/Onsite",
                            "experience_required": "2-5 years",
                            "salary": "Competitive",
                            "skills": tags[:10],
                            "description": desc[:2500],
                            "job_url": url,
                            "posted_at": None,
                        })
        except Exception:
            pass

    # Filter & rank relevance for candidate + track
    relevant: list[dict[str, Any]] = []
    now_iso = datetime.now(timezone.utc).isoformat()
    for c in candidates:
        blob = f"{c['job_title']} {c['description']} {' '.join(c['skills'])}".lower()
        track_hits = sum(1 for t in track_tags if t in blob)
        if track_hits == 0 and not any(k in blob for k in ("python", "backend", "api", "django", "fastapi", "ai", "full stack", "sql")):
            continue
        score, details = _score_job_against_profile(c["job_title"], c["description"], c["skills"], c["location"], prof)
        norm_url = _normalize_url(c["job_url"])
        dup_hash = hashlib.sha256(f"{c['company'].lower()}|{c['job_title'].lower()}|{norm_url}".encode("utf-8")).hexdigest()
        relevant.append({
            "id": f"live_{dup_hash[:12]}",
            "source": c["source"],
            "external_job_id": dup_hash[:12],
            "job_url": c["job_url"],
            "normalized_url": norm_url,
            "company": c["company"],
            "company_domain": norm_url.split("/")[0] if norm_url else "",
            "job_title": c["job_title"],
            "role": c["job_title"],
            "location": c["location"],
            "work_mode": c["work_mode"],
            "experience_required": c["experience_required"],
            "salary": c["salary"],
            "skills": sorted(set(c["skills"] + details["matched_skills"]))[:12],
            "description": c["description"],
            "posted_at": c["posted_at"],
            "scraped_at": now_iso,
            "job_status": "OPEN",
            "application_status": "MATCHED" if score >= 60 else "NEW",
            "match_score": score,
            "match_details": details,
            "duplicate_hash": dup_hash,
            "created_at": now_iso,
            "updated_at": now_iso,
        })

    relevant.sort(key=lambda x: x["match_score"], reverse=True)
    selected = relevant[:limit]

    added = 0
    if persist and selected:
        jobs_path = PROJECT_ROOT / "jobs.json"
        existing = data_bridge.get_jobs()
        existing_urls = {_normalize_url(j.get("job_url") or "") for j in existing if j.get("job_url")}
        existing_pairs = {(str(j.get("company") or "").lower().strip(), str(j.get("job_title") or "").lower().strip()) for j in existing}
        new_records = []
        for item in selected:
            pair = (item["company"].lower().strip(), item["job_title"].lower().strip())
            if (item["normalized_url"] and item["normalized_url"] in existing_urls) or pair in existing_pairs:
                continue
            existing_urls.add(item["normalized_url"])
            existing_pairs.add(pair)
            new_records.append(item)
        if new_records:
            combined = new_records + existing
            jobs_path.write_text(json.dumps(combined, indent=2), encoding="utf-8")
            added = len(new_records)

    return {
        "ok": True,
        "fetched_total": len(candidates),
        "relevant_found": len(selected),
        "newly_added": added,
        "jobs": selected[:12],
    }
