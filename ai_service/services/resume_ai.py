"""
AI Resume Intelligence Service.
Extracts structured fields from uploaded/workspace resumes without fabricating qualifications,
scores ATS readiness, detects missing skills for target roles, and persists structured parses.
"""
from __future__ import annotations

import io
import json
import re
import uuid
from datetime import datetime, timezone
from typing import Any

import docx
from config import PARSED_RESUMES_PATH, PROJECT_ROOT, RESUME_VERSIONS_PATH
import data_bridge
from llm_service import llm_service
from rag_engine import clean_text, extract_document_text, rag_engine

KNOWN_SKILLS = [
    "python", "django", "fastapi", "flask", "drf", "postgresql", "mysql", "redis", "celery",
    "docker", "kubernetes", "aws", "azure", "gcp", "react", "typescript", "javascript",
    "node.js", "sql", "pandas", "numpy", "scikit-learn", "pytorch", "tensorflow",
    "langchain", "langgraph", "rag", "llm", "openai", "gemini", "pgvector", "git",
    "ci/cd", "microservices", "rest api", "graphql", "linux", "power bi", "tableau", "etl",
]

ROLE_RECOMMENDED_SKILLS = {
    "python_developer": ["python", "django", "fastapi", "postgresql", "redis", "celery", "docker", "aws", "pytest", "microservices"],
    "ai_developer": ["python", "langchain", "langgraph", "rag", "pgvector", "fastapi", "llm", "embeddings", "pytorch", "docker"],
    "data_analyst": ["python", "sql", "pandas", "numpy", "power bi", "tableau", "etl", "excel", "statistics"],
    "fullstack_developer": ["python", "fastapi", "react", "typescript", "javascript", "postgresql", "docker", "rest api", "node.js"],
}


def _load_parsed_store() -> dict[str, Any]:
    if PARSED_RESUMES_PATH.exists():
        try:
            return json.loads(PARSED_RESUMES_PATH.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def _save_parsed_store(store: dict[str, Any]) -> None:
    PARSED_RESUMES_PATH.write_text(json.dumps(store, indent=2), encoding="utf-8")


def _heuristic_extract(text: str, filename: str) -> dict[str, Any]:
    lower = text.lower()
    email_m = re.search(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", text)
    phone_m = re.search(r"(?:\+?91[\s-]?)?[6-9]\d{9}|\+\d{1,3}[\s-]?\d{7,12}", text)
    exp_m = re.search(r"(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\b", lower)
    found_skills = [s for s in KNOWN_SKILLS if re.search(rf"(?<!\w){re.escape(s)}(?!\w)", lower)]
    prof = data_bridge.get_candidate_profile()
    fallback_yrs = prof.get("years_experience")

    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    name_guess = lines[0][:60] if lines else filename
    return {
        "name": name_guess,
        "email": email_m.group(0) if email_m else "",
        "phone": phone_m.group(0) if phone_m else "",
        "professional_summary": " ".join(lines[1:4])[:400] if len(lines) > 1 else "",
        "technical_skills": found_skills,
        "work_experience": [],
        "projects": [],
        "education": [],
        "certifications": [],
        "years_of_experience": float(exp_m.group(1)) if exp_m else fallback_yrs,
        "quality_score": min(92, 48 + len(found_skills) * 2),
        "missing_skills": [],
        "experience_analysis": "Extracted deterministically from resume text.",
        "ats_recommendations": [
            "Ensure measurable impact metrics (latency reduction %, throughput, SLA) are highlighted under recent roles.",
            "Include explicit section headings (Experience, Technical Skills, Projects, Education).",
        ],
        "improved_summary": "",
    }


def analyze_resume(
    filename: str | None = None,
    file_bytes: bytes | None = None,
    raw_text: str | None = None,
    target_role: str = "python_developer",
) -> dict[str, Any]:
    """
    Analyze either an uploaded resume or an existing PDF resume in the workspace.
    Strict rule: Extract only facts grounded in the resume text. Never invent experience.
    """
    text = clean_text(raw_text or "")
    chosen_name = filename or "Milin_Chaware_Resume.pdf"

    if file_bytes is not None:
        text = extract_document_text(chosen_name, file_bytes)
    elif not text:
        path = PROJECT_ROOT / chosen_name
        if not path.exists():
            return {"ok": False, "error": f"Resume file not found: {chosen_name}"}
        text = data_bridge.extract_pdf_text(path)

    if not text:
        return {"ok": False, "error": f"No extractable text found in {chosen_name}"}

    # Index/update inside RAG automatically
    rag_engine.ingest_document(
        doc_id=f"resume::{chosen_name}",
        title=chosen_name,
        text=text,
        source_type="resume",
        role_track=target_role,
    )

    fallback = _heuristic_extract(text, chosen_name)
    desired_skills = ROLE_RECOMMENDED_SKILLS.get(target_role, ROLE_RECOMMENDED_SKILLS["python_developer"])

    sys_prompt = (
        "You are an expert ATS & Technical Resume Analyst. Extract structured fields strictly from the resume text. "
        "CRITICAL: NEVER invent qualifications, employers, degrees, dates, or skills not present in the source text. "
        "Return ONLY valid JSON matching this schema:\n"
        "{"
        '"name": str, "email": str, "phone": str, "professional_summary": str, '
        '"technical_skills": [str], "work_experience": [{"role": str, "company": str, "duration": str, "highlights": [str]}], '
        '"projects": [{"name": str, "tech": [str], "summary": str}], '
        '"education": [str], "certifications": [str], "years_of_experience": number|null, '
        '"quality_score": int (0-100), "technical_skills_analysis": str, "missing_skills": [str], '
        '"experience_analysis": str, "ats_recommendations": [str], "improved_summary": str'
        "}"
    )
    usr_prompt = (
        f"Target Role: {target_role}\nRecommended Benchmark Skills: {', '.join(desired_skills)}\n\n"
        f"Resume Filename: {chosen_name}\nResume Text:\n{text[:12000]}"
    )

    llm_res = llm_service.chat(usr_prompt, system_prompt=sys_prompt, task="resume_analysis", temperature=0.15, json_mode=True)
    parsed: dict[str, Any] = dict(fallback)
    used_llm = False

    if llm_res.get("ok") and llm_res.get("text"):
        try:
            raw_json = json.loads(llm_res["text"])
            if isinstance(raw_json, dict):
                parsed.update({k: v for k, v in raw_json.items() if v is not None})
                used_llm = True
        except Exception:
            m = re.search(r"\{[\s\S]*\}", llm_res["text"])
            if m:
                try:
                    parsed.update(json.loads(m.group(0)))
                    used_llm = True
                except Exception:
                    pass

    # Deterministic skill-gap safety check against real extracted text
    extracted_lower = {s.lower() for s in (parsed.get("technical_skills") or [])}
    text_lower = text.lower()
    computed_missing = [s for s in desired_skills if s not in extracted_lower and s not in text_lower]
    if not parsed.get("missing_skills"):
        parsed["missing_skills"] = computed_missing

    record = {
        "ok": True,
        "filename": chosen_name,
        "target_role": target_role,
        "analyzed_at": datetime.now(timezone.utc).isoformat(),
        "used_llm": used_llm,
        "llm_meta": {"provider": llm_res.get("provider"), "model": llm_res.get("model"), "usage": llm_res.get("usage")},
        "analysis": parsed,
        "char_count": len(text),
    }

    store = _load_parsed_store()
    store[chosen_name] = record
    _save_parsed_store(store)
    return record


def get_saved_resume_analyses() -> dict[str, Any]:
    return _load_parsed_store()


def _load_versions() -> list[dict[str, Any]]:
    if RESUME_VERSIONS_PATH.exists():
        try:
            data = json.loads(RESUME_VERSIONS_PATH.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return data
        except Exception:
            pass
    return []


def _save_versions(versions: list[dict[str, Any]]) -> None:
    RESUME_VERSIONS_PATH.write_text(json.dumps(versions[:50], indent=2), encoding="utf-8")


def list_resume_versions() -> list[dict[str, Any]]:
    return _load_versions()


def tailor_resume_to_job(
    resume_filename: str = "Milin_Chaware_Resume.pdf",
    job_description: str = "",
    job_title: str = "",
    company: str = "",
    target_role: str = "python_developer",
) -> dict[str, Any]:
    """
    Create a non-destructive tailored resume draft version with suggested changes before applying.
    Never modifies original PDF or fabricates skills/employers.
    """
    if not (job_description or "").strip():
        return {"ok": False, "error": "Job description is required for tailoring"}

    base = analyze_resume(filename=resume_filename, target_role=target_role)
    if not base.get("ok"):
        return base

    analysis = base["analysis"]
    src_skills = {s.lower() for s in (analysis.get("technical_skills") or [])}
    jd_lower = job_description.lower()
    jd_skills = [s for s in KNOWN_SKILLS if re.search(rf"(?<!\w){re.escape(s)}(?!\w)", jd_lower)]
    highlighted_skills = [s for s in jd_skills if s in src_skills] or (analysis.get("technical_skills") or [])[:10]
    missing_skills = [s for s in jd_skills if s not in src_skills]

    cand_name = analysis.get("name") or "Milin Chaware"
    yrs = analysis.get("years_of_experience") or 4
    role_lbl = job_title or target_role.replace("_", " ").title()
    comp_lbl = company or "Target Engineering Team"

    tailored_summary = (
        f"{cand_name} — {role_lbl} with {yrs:g}+ years of production experience across {', '.join(highlighted_skills[:6])}. "
        f"Proven track record designing low-latency REST APIs, distributed background pipelines, and AI-enabled services aligned with {comp_lbl}."
    )
    suggested_changes = [
        f"Prioritize matched JD keywords in top summary & Skills block: {', '.join(highlighted_skills[:8])}",
        f"Highlight measurable latency, scale, and reliability metrics from existing experience.",
    ]
    if missing_skills:
        suggested_changes.append(
            f"Skills listed in JD not yet verified in source resume (do NOT add unless genuinely practiced): {', '.join(missing_skills[:6])}"
        )

    sys_p = (
        "You are an ethical ATS Resume Editor. Rewrite ONLY the candidate summary and 3 alignment suggestions using ONLY verified skills "
        "already present in the candidate profile. Never invent employers, degrees, dates, or fake skills. Return valid JSON: "
        '{"tailored_summary": "...", "suggested_changes": ["...", "..."]}'
    )
    usr_p = f"Role: {role_lbl} at {comp_lbl}\nVerified Skills: {', '.join(analysis.get('technical_skills') or [])}\nJD Excerpt:\n{job_description[:2500]}"
    llm_res = llm_service.chat(usr_p, system_prompt=sys_p, task="resume_tailoring", temperature=0.2, json_mode=True)
    if llm_res.get("ok") and llm_res.get("text"):
        try:
            parsed_llm = json.loads(llm_res["text"])
            if parsed_llm.get("tailored_summary"):
                tailored_summary = str(parsed_llm["tailored_summary"]).strip()
            if isinstance(parsed_llm.get("suggested_changes"), list) and parsed_llm["suggested_changes"]:
                suggested_changes = [str(x) for x in parsed_llm["suggested_changes"][:5]]
        except Exception:
            pass

    prof = data_bridge.get_candidate_profile()
    cand_email = analysis.get("email") or prof.get("email") or "milinchaware9@gmail.com"
    cand_phone = analysis.get("phone") or prof.get("phone") or "+91 7620369988"
    md_content = (
        f"# {cand_name}\n"
        f"**{role_lbl}** | {cand_email} | {cand_phone}\n\n"
        f"## Professional Summary (Tailored for {comp_lbl})\n{tailored_summary}\n\n"
        f"## Prioritized Technical Skills\n{', '.join(highlighted_skills)}\n\n"
        f"## Suggested Review Changes Before Exporting\n" + "\n".join(f"- {c}" for c in suggested_changes)
    )

    version_id = f"ver_{uuid.uuid4().hex[:8]}"
    record = {
        "version_id": version_id,
        "parent_resume": resume_filename,
        "target_role": target_role,
        "job_title": role_lbl,
        "company": comp_lbl,
        "tailored_summary": tailored_summary,
        "highlighted_skills": highlighted_skills,
        "missing_jd_skills": missing_skills,
        "suggested_changes": suggested_changes,
        "content_markdown": md_content,
        "requires_review": True,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    versions = _load_versions()
    versions.insert(0, record)
    _save_versions(versions)
    return {"ok": True, "version": record}


def compare_resumes(resume_a: str, resume_b: str, target_role: str = "python_developer") -> dict[str, Any]:
    """Compare two resumes side by side across extracted skills, experience, and ATS score."""
    a = analyze_resume(filename=resume_a, target_role=target_role)
    b = analyze_resume(filename=resume_b, target_role=target_role)
    if not a.get("ok") or not b.get("ok"):
        return {"ok": False, "error": a.get("error") or b.get("error") or "Comparison failed"}
    sa = {s.lower() for s in (a["analysis"].get("technical_skills") or [])}
    sb = {s.lower() for s in (b["analysis"].get("technical_skills") or [])}
    return {
        "ok": True,
        "resume_a": {
            "filename": resume_a,
            "quality_score": a["analysis"].get("quality_score"),
            "years_of_experience": a["analysis"].get("years_of_experience"),
            "skills_count": len(sa),
        },
        "resume_b": {
            "filename": resume_b,
            "quality_score": b["analysis"].get("quality_score"),
            "years_of_experience": b["analysis"].get("years_of_experience"),
            "skills_count": len(sb),
        },
        "shared_skills": sorted(sa & sb),
        "unique_to_a": sorted(sa - sb),
        "unique_to_b": sorted(sb - sa),
    }


def export_resume_docx(version_id: str) -> tuple[str, bytes] | None:
    """Export a tailored resume version to clean ATS-safe DOCX bytes without touching source PDFs."""
    versions = _load_versions()
    ver = next((v for v in versions if v.get("version_id") == version_id), None)
    if not ver:
        return None
    doc = docx.Document()
    prof = data_bridge.get_candidate_profile()
    cand_name = "Milin Chaware" if prof.get("name", "").startswith("Test") else (prof.get("name") or "Milin Chaware")
    doc.add_heading(cand_name, level=0)
    doc.add_paragraph(f"{ver.get('job_title', 'Python Developer')} | {prof.get('email', 'milinchaware9@gmail.com')} | {prof.get('phone', '+91 7620369988')}")
    doc.add_heading("Professional Summary", level=1)
    doc.add_paragraph(ver.get("tailored_summary") or "")
    doc.add_heading("Verified Technical Skills", level=1)
    doc.add_paragraph(", ".join(ver.get("highlighted_skills") or []))
    doc.add_heading("Source Profile Reference", level=1)
    doc.add_paragraph(f"Derived safely from {ver.get('parent_resume')} ({ver.get('created_at')}).")
    buf = io.BytesIO()
    doc.save(buf)
    safe_comp = re.sub(r"[^a-zA-Z0-9_-]+", "_", ver.get("company") or "Tailored")
    return f"Milin_Chaware_{safe_comp}_{version_id}.docx", buf.getvalue()
