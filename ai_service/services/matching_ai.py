"""
AI Semantic Job Matching Engine.
Combines dense vector embedding similarity with structured skill/experience evaluation
and grounded LLM explanation. Explicitly clarifies score != hiring probability.
"""
from __future__ import annotations

import json
import re
from typing import Any

import numpy as np

from config import PROJECT_ROOT
import data_bridge
from llm_service import llm_service

DISCLAIMER = "Alignment score reflects resume-to-job requirements similarity based on extracted skills and experience; it is not an objective probability of getting hired."


def _extract_tokens(text: str) -> set[str]:
    from services.resume_ai import KNOWN_SKILLS

    lower = (text or "").lower()
    found = {s for s in KNOWN_SKILLS if re.search(rf"(?<!\w){re.escape(s)}(?!\w)", lower)}
    return found


def match_resume_to_job(
    job_description: str = "",
    job_id: str | None = None,
    job_title: str = "",
    company: str = "",
    resume_filename: str | None = None,
    resume_text: str | None = None,
    weights: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Compare candidate resume and job description using embeddings + structured rubric + LLM."""
    chosen_resume = resume_filename or "Milin_Chaware_Resume.pdf"
    r_text = (resume_text or "").strip()
    if not r_text:
        p = PROJECT_ROOT / chosen_resume
        if p.exists():
            r_text = data_bridge.extract_pdf_text(p)

    prof = data_bridge.get_candidate_profile()
    if not r_text and prof:
        r_text = f"{prof.get('title', '')}\nSkills: {', '.join(prof.get('core_skills', []) + prof.get('secondary_skills', []))}\nExperience: {prof.get('years_experience')} years"

    job_record: dict[str, Any] | None = None
    if job_id:
        for j in data_bridge.get_jobs():
            if str(j.get("id")) == str(job_id):
                job_record = j
                break

    if job_record and not job_description:
        job_title = job_title or job_record.get("job_title") or job_record.get("role") or ""
        company = company or job_record.get("company") or ""
        job_description = (
            f"Title: {job_title}\nCompany: {company}\nLocation: {job_record.get('location')}\n"
            f"Experience: {job_record.get('experience_required')}\n"
            f"Skills: {', '.join(job_record.get('skills') or [])}\n"
            f"Description: {job_record.get('description') or ''}"
        )

    if not job_description.strip():
        return {"ok": False, "error": "Provide either job_description or a valid job_id from jobs.json"}

    # 1. Semantic Embedding Cosine Similarity
    vecs, embed_backend = llm_service.embed_texts([r_text[:5000], job_description[:5000]])
    semantic_sim = 0.0
    if len(vecs) == 2:
        a, b = np.asarray(vecs[0], dtype=np.float32), np.asarray(vecs[1], dtype=np.float32)
        denom = float(np.linalg.norm(a) * np.linalg.norm(b))
        if denom > 0:
            semantic_sim = max(0.0, min(1.0, float(np.dot(a, b) / denom)))

    # 2. Structured Skill Overlap & Experience Compatibility
    res_skills = _extract_tokens(r_text) | {s.lower() for s in (prof.get("core_skills") or []) + (prof.get("secondary_skills") or [])}
    jd_skills = _extract_tokens(job_description)
    if job_record and job_record.get("skills"):
        jd_skills |= {str(s).lower().strip() for s in job_record["skills"] if s}

    matching_skills = sorted(res_skills & jd_skills)
    missing_skills = sorted(jd_skills - res_skills)
    skills_pct = round((len(matching_skills) / max(1, len(jd_skills))) * 100) if jd_skills else round(semantic_sim * 100)

    cand_yrs = float(prof.get("years_experience") or 4)
    exp_nums = [int(x) for x in re.findall(r"(\d+)\s*(?:\+|-\s*\d+)?\s*(?:years?|yrs?)", job_description.lower())]
    req_min = min(exp_nums) if exp_nums else 2
    if cand_yrs >= req_min:
        exp_compat = f"Strong ({cand_yrs:g} yrs meets/exceeds {req_min}+ yr requirement)"
        exp_score = 92
    else:
        exp_compat = f"Partial ({cand_yrs:g} yrs vs {req_min}+ yrs requested)"
        exp_score = max(45, round((cand_yrs / max(1, req_min)) * 85))

    w = weights or {}
    w_skills = float(w.get("skills", 0.50))
    w_sem = float(w.get("semantic", 0.30))
    w_exp = float(w.get("experience", 0.20))
    w_sum = max(0.01, w_skills + w_sem + w_exp)
    w_skills, w_sem, w_exp = w_skills / w_sum, w_sem / w_sum, w_exp / w_sum

    overall_score = round(min(98, max(25, (w_skills * skills_pct) + (w_sem * (semantic_sim * 100)) + (w_exp * exp_score))))
    learning_topics = [
        f"{sk.upper()} production patterns, best practices & real test integration"
        for sk in missing_skills[:6]
    ]

    recommendation = (
        "Strong Fit — Prioritize Direct Application & Personalized Recruiter Outreach"
        if overall_score >= 75
        else ("Moderate Fit — Apply with Tailored Summary Highlighting Core Overlap" if overall_score >= 55 else "Stretch Role — Address Missing Skills Before Applying")
    )

    # 3. Grounded LLM Match Explanation
    explanation = (
        f"Matched {len(matching_skills)} required skills ({', '.join(matching_skills[:8]) or 'general backend profile'}) "
        f"with {round(semantic_sim * 100)}% semantic alignment. {exp_compat}."
    )
    sys_prompt = (
        "You are an objective Technical Recruitment Matching Analyst. Explain clearly in 3 concise bullet points why "
        "this resume matches or misses the job requirements based ONLY on the supplied facts. "
        "Never claim the score is a probability of hiring."
    )
    usr_prompt = (
        f"Job: {job_title or 'Target Role'} at {company or 'Company'}\n"
        f"Computed Overall Score: {overall_score}% | Skills Match: {skills_pct}% | Embedding Similarity: {round(semantic_sim * 100, 1)}%\n"
        f"Matching Skills: {', '.join(matching_skills)}\nMissing Skills: {', '.join(missing_skills)}\n"
        f"Experience Compatibility: {exp_compat}\n\nJob Excerpt:\n{job_description[:2500]}\n\nResume Excerpt:\n{r_text[:2500]}"
    )
    llm_res = llm_service.chat(usr_prompt, system_prompt=sys_prompt, task="job_matching", temperature=0.2)
    if llm_res.get("ok") and llm_res.get("text"):
        explanation = llm_res["text"]

    return {
        "ok": True,
        "resume_filename": chosen_resume,
        "job_id": job_id,
        "job_title": job_title,
        "company": company,
        "overall_match_score": overall_score,
        "skills_match_pct": skills_pct,
        "semantic_similarity_pct": round(semantic_sim * 100, 1),
        "embedding_backend": embed_backend,
        "experience_compatibility": exp_compat,
        "matching_skills": matching_skills,
        "missing_skills": missing_skills,
        "recommended_learning_topics": learning_topics,
        "weights_used": {"skills": round(w_skills, 2), "semantic": round(w_sem, 2), "experience": round(w_exp, 2)},
        "recommendation": recommendation,
        "explanation": explanation,
        "disclaimer": DISCLAIMER,
        "llm_meta": {"provider": llm_res.get("provider"), "model": llm_res.get("model"), "usage": llm_res.get("usage")},
    }


def recommend_top_jobs(role_track: str = "python_developer", limit: int = 8) -> dict[str, Any]:
    """Recommend top jobs from real jobs.json ranked by hybrid match score + role affinity."""
    jobs = data_bridge.get_jobs()
    rs = data_bridge.get_role_sections().get("sections", {})
    tags = [t.lower() for t in (rs.get(role_track, {}).get("tags") or [role_track.replace("_", " ")])]

    ranked = []
    for j in jobs:
        title = str(j.get("job_title") or j.get("role") or "")
        comp = str(j.get("company") or "")
        url = str(j.get("job_url") or "")
        if "integration test corp" in comp.lower() or "testcorp.com" in url.lower():
            continue
        desc = str(j.get("description") or "")
        combined = f"{title} {desc} {' '.join(j.get('skills') or [])}".lower()
        tag_hits = sum(1 for t in tags if t in combined)
        base_score = int(j.get("match_score") or 50)
        has_link = bool(url and url.startswith("http"))
        quality_bonus = (20 if (desc.strip() and comp.lower() != "your company") else 0) + (25 if has_link else 0)
        rank_score = base_score + min(25, tag_hits * 5) + quality_bonus
        ranked.append({
            "id": j.get("id"),
            "job_title": title,
            "company": comp,
            "location": j.get("location") or "Remote",
            "experience_required": j.get("experience_required") or "2-5 years",
            "salary": j.get("salary") or "",
            "match_score": base_score,
            "rank_score": rank_score,
            "has_description": bool(desc.strip()),
            "has_link": has_link,
            "description_preview": desc[:180],
            "application_status": j.get("application_status"),
            "job_url": url,
            "skills": (j.get("skills") or [])[:8],
        })

    ranked.sort(key=lambda x: x["rank_score"], reverse=True)
    # Deduplicate repetitive (job_title, company) entries so recommendations stay diverse
    diverse: list[dict[str, Any]] = []
    seen_pairs: set[tuple[str, str]] = set()
    for item in ranked:
        pair = (item["job_title"].lower().strip(), item["company"].lower().strip())
        if pair in seen_pairs:
            continue
        seen_pairs.add(pair)
        diverse.append(item)
        if len(diverse) >= limit:
            break
    return {"ok": True, "role_track": role_track, "total_jobs": len(jobs), "recommendations": diverse, "disclaimer": DISCLAIMER}


def filter_jobs_advanced(
    query: str = "",
    work_mode: str = "all",
    min_score: int = 0,
    skill: str = "",
    bookmarked_only: bool = False,
    limit: int = 30,
) -> dict[str, Any]:
    """Filter unified jobs.json database by keyword, work mode, minimum score, skill, or bookmark."""
    jobs = data_bridge.get_jobs()
    q_low = (query or "").lower().strip()
    wm_low = (work_mode or "all").lower().strip()
    sk_low = (skill or "").lower().strip()

    filtered: list[dict[str, Any]] = []
    seen_pairs: set[tuple[str, str]] = set()
    for j in jobs:
        comp = str(j.get("company") or "")
        url = str(j.get("job_url") or "")
        if "integration test corp" in comp.lower() or "testcorp.com" in url.lower():
            continue
        score = int(j.get("match_score") or 0)
        if score < min_score:
            continue
        if bookmarked_only and not j.get("bookmarked"):
            continue
        mode = str(j.get("work_mode") or j.get("location") or "").lower()
        if wm_low != "all" and wm_low not in mode:
            continue
        title = str(j.get("job_title") or j.get("role") or "")
        desc = str(j.get("description") or "")
        skills_list = [str(s) for s in (j.get("skills") or [])]
        blob = f"{title} {comp} {desc} {' '.join(skills_list)} {j.get('location') or ''}".lower()
        if q_low and q_low not in blob:
            continue
        if sk_low and sk_low not in blob:
            continue

        pair = (title.lower().strip(), comp.lower().strip())
        if pair in seen_pairs and comp.lower() == "your company":
            continue
        seen_pairs.add(pair)
        filtered.append({
            "id": j.get("id"),
            "job_title": title,
            "company": comp,
            "location": j.get("location") or "Remote",
            "work_mode": j.get("work_mode") or "Hybrid",
            "experience_required": j.get("experience_required") or "2-5 years",
            "salary": j.get("salary") or "",
            "match_score": score,
            "application_status": j.get("application_status") or "NEW",
            "bookmarked": bool(j.get("bookmarked")),
            "job_url": url,
            "skills": skills_list[:8],
            "description_preview": desc[:180],
        })

    filtered.sort(key=lambda x: (1 if x["job_url"].startswith("http") else 0, x["match_score"]), reverse=True)
    return {"ok": True, "total_matching": len(filtered), "jobs": filtered[:limit]}


def toggle_job_bookmark(job_id: str) -> dict[str, Any]:
    """Bookmark or unbookmark a job in jobs.json safely."""
    jobs_path = PROJECT_ROOT / "jobs.json"
    jobs = data_bridge.get_jobs()
    updated_val = None
    for j in jobs:
        if str(j.get("id")) == str(job_id):
            j["bookmarked"] = not bool(j.get("bookmarked"))
            updated_val = j["bookmarked"]
            break
    if updated_val is None:
        return {"ok": False, "error": f"Job {job_id} not found"}
    jobs_path.write_text(json.dumps(jobs, indent=2), encoding="utf-8")
    return {"ok": True, "job_id": job_id, "bookmarked": updated_val}
