"""
AI Campaign & Recruitment Analytics Intelligence.
Computes deterministic statistics directly from sent_log.txt, jobs.json, recruiters.json,
activity_log.json, and RAG telemetry, then uses LLM strictly to explain and advise.
"""
from __future__ import annotations

from collections import Counter
from typing import Any

import data_bridge
from llm_service import llm_service


def compute_real_metrics() -> dict[str, Any]:
    sent = data_bridge.get_sent_log_summary()
    jobs = data_bridge.get_jobs()
    recs = data_bridge.get_recruiters()
    acts = data_bridge.get_activity_log(limit=250)
    suppressed = data_bridge.get_suppression_list()

    role_counts: Counter[str] = Counter()
    status_counts: Counter[str] = Counter()
    match_buckets = {"strong_75_plus": 0, "moderate_55_74": 0, "low_below_55": 0}
    scores: list[int] = []

    for j in jobs:
        role_counts[str(j.get("role") or j.get("job_title") or "Unknown")] += 1
        status_counts[str(j.get("application_status") or "NEW")] += 1
        sc = int(j.get("match_score") or 0)
        scores.append(sc)
        if sc >= 75:
            match_buckets["strong_75_plus"] += 1
        elif sc >= 55:
            match_buckets["moderate_55_74"] += 1
        else:
            match_buckets["low_below_55"] += 1

    rec_replies = Counter(str(r.get("reply_status") or "NO_REPLY") for r in recs)
    py_relevant = sum(1 for r in recs if any(k in f"{r.get('company','')} {r.get('designation','')} {r.get('notes','')}".lower() for k in ("python", "tech", "software", "engineering", "ai", "talent")))
    event_errors = sum(1 for a in acts if str(a.get("status") or "").lower() == "error")

    return {
        "outreach": sent,
        "jobs": {
            "total": len(jobs),
            "avg_match_score": round(sum(scores) / len(scores), 1) if scores else 0.0,
            "match_distribution": match_buckets,
            "by_status": dict(status_counts),
            "top_roles": [{"role": k, "count": v} for k, v in role_counts.most_common(6)],
        },
        "recruiters": {
            "total": len(recs),
            "suppressed": len(suppressed),
            "python_and_tech_relevant": py_relevant,
            "reply_status": dict(rec_replies),
        },
        "activity": {
            "recent_events_checked": len(acts),
            "recent_errors": event_errors,
        },
    }


def analyze_campaign_question(question: str = "") -> dict[str, Any]:
    """Answer campaign/outreach analytics question grounded in real computed metrics."""
    metrics = compute_real_metrics()
    q = (question or "Summarize outreach performance, recruiter relevance, job matching quality, and actionable next steps.").strip()

    sys_prompt = (
        "You are an AI Recruitment Analytics Advisor. Use ONLY the verified quantitative metrics supplied in JSON below. "
        "Do NOT invent any percentages, counts, or dates. Provide crisp diagnostic findings and 3 concrete optimization actions."
    )
    usr_p = f"Analytics Question: {q}\n\nVerified Application Metrics:\n{metrics}"
    llm_res = llm_service.chat(usr_p, system_prompt=sys_prompt, task="analytics_insights", temperature=0.2)

    answer = llm_res["text"] if llm_res.get("ok") and llm_res.get("text") else (
        f"Verified Summary: {metrics['outreach']['unique_recipients']} unique recipients contacted across {metrics['outreach']['total_sent']} sends; "
        f"{metrics['jobs']['total']} jobs tracked (avg match {metrics['jobs']['avg_match_score']}%, {metrics['jobs']['match_distribution']['strong_75_plus']} strong 75%+ matches); "
        f"{metrics['recruiters']['total']} verified recruiters ({metrics['recruiters']['python_and_tech_relevant']} tech/Python-relevant)."
    )

    return {
        "ok": True,
        "question": q,
        "metrics": metrics,
        "insight": answer,
        "llm_meta": {"provider": llm_res.get("provider"), "model": llm_res.get("model"), "usage": llm_res.get("usage")},
    }
