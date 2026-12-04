"""
AI Recruiter Intelligence Service.
Analyzes real verified recruiters in recruiters.json, domain distribution, role relevance,
and contact readiness without ever fabricating contact info.
"""
from __future__ import annotations

from collections import Counter
from typing import Any

import data_bridge
from llm_service import llm_service


def _categorize_recruiter(rec: dict[str, Any]) -> str:
    txt = f"{rec.get('company', '')} {rec.get('designation', '')} {rec.get('email', '')} {rec.get('notes', '')}".lower()
    if any(k in txt for k in ("ai", "ml", "data", "analytics", "deep", "nlp", "llm")):
        return "AI / Data Engineering"
    if any(k in txt for k in ("tech", "engineering", "talent", "technical", "software", "sde", "dev")):
        return "Technical Recruiting"
    if any(k in txt for k in ("staff", "consult", "agency", "solutions", "manpower", "search")):
        return "Staffing & Executive Search"
    return "Corporate HR & Talent Acquisition"


def analyze_recruiters(role_track: str = "python_developer", limit: int = 20, include_ai_summary: bool = True) -> dict[str, Any]:
    """Analyze, categorize, and rank verified recruiters from recruiters.json."""
    recs = data_bridge.get_recruiters()
    suppressed_raw = data_bridge.get_suppression_list()
    suppressed_emails = {
        (s.get("email", s) if isinstance(s, dict) else str(s)).lower().strip()
        for s in suppressed_raw
    }

    rs = data_bridge.get_role_sections().get("sections", {})
    role_tags = [t.lower() for t in (rs.get(role_track, {}).get("tags") or [role_track.replace("_", " ")])]

    domain_counts: Counter[str] = Counter()
    category_counts: Counter[str] = Counter()
    reply_counts: Counter[str] = Counter()
    ranked: list[dict[str, Any]] = []

    for r in recs:
        email = str(r.get("email") or "").strip().lower()
        if "@" not in email or email in suppressed_emails:
            continue
        domain = email.split("@", 1)[1]
        domain_counts[domain] += 1
        cat = _categorize_recruiter(r)
        category_counts[cat] += 1
        r_status = str(r.get("reply_status") or "NO_REPLY")
        reply_counts[r_status] += 1

        # Priority scoring: uncontacted verified corporate domains + role relevance score higher
        contact_count = int(r.get("contact_count") or 0)
        blob = f"{r.get('company', '')} {r.get('designation', '')} {r.get('notes', '')} {domain}".lower()
        tag_hits = sum(1 for t in role_tags if t in blob)
        score = 50 + min(25, tag_hits * 8)
        if contact_count == 0:
            score += 20
        elif contact_count >= 2:
            score -= 15
        if str(r.get("verified_status") or "").upper() == "VERIFIED":
            score += 10
        if domain not in ("gmail.com", "yahoo.com", "outlook.com", "hotmail.com"):
            score += 8

        ranked.append({
            "id": r.get("id"),
            "name": r.get("name") or "Hiring Contact",
            "email": email,
            "company": r.get("company") or domain,
            "domain": domain,
            "designation": r.get("designation") or "Recruiter",
            "category": cat,
            "contact_count": contact_count,
            "reply_status": r_status,
            "verified_status": r.get("verified_status") or "PENDING",
            "priority_score": max(1, min(99, score)),
        })

    ranked.sort(key=lambda x: (x["priority_score"], -x["contact_count"]), reverse=True)
    top_leads = ranked[:limit]
    top_domains = [{"domain": d, "count": c} for d, c in domain_counts.most_common(12)]
    categories = [{"category": k, "count": v} for k, v in category_counts.most_common()]

    summary = (
        f"Indexed {len(ranked)} active non-suppressed recruiters across {len(domain_counts)} domains. "
        f"Top categories: {', '.join(f'{c['category']} ({c['count']})' for c in categories[:3])}."
    )

    if include_ai_summary and top_leads:
        sys_p = "You are a Recruiting Operations Analyst. Summarize ONLY the provided verified recruiter metrics concisely in 3 bullet points. Do not invent names or emails."
        usr_p = (
            f"Target Role Track: {role_track}\n"
            f"Total Active Recruiters: {len(ranked)} | Unique Domains: {len(domain_counts)}\n"
            f"Category Breakdown: {categories}\n"
            f"Reply Statuses: {dict(reply_counts)}\n"
            f"Top 8 Prioritized Verified Leads: {[{k: x[k] for k in ('company', 'domain', 'category', 'priority_score', 'contact_count')} for x in top_leads[:8]]}"
        )
        llm_res = llm_service.chat(usr_p, system_prompt=sys_p, task="recruiter_intelligence", temperature=0.2)
        if llm_res.get("ok") and llm_res.get("text"):
            summary = llm_res["text"]

    return {
        "ok": True,
        "role_track": role_track,
        "total_verified_recruiters": len(recs),
        "active_non_suppressed": len(ranked),
        "unique_domains": len(domain_counts),
        "categories": categories,
        "reply_breakdown": dict(reply_counts),
        "top_domains": top_domains,
        "top_leads": top_leads,
        "ai_summary": summary,
    }
