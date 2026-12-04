"""
AI Personalized Email Generation Engine.
Uses real candidate resume/profile + target job description + recruiter/company details + role track.
Supports multiple types and tones; returns editable drafts (never sends autonomously).
"""
from __future__ import annotations

import json
import re
from typing import Any

from config import PROJECT_ROOT
import data_bridge
from llm_service import llm_service

EMAIL_TYPES = {
    "cold_outreach": "Cold Recruiter Outreach Email",
    "job_application": "Direct Job Application Email",
    "referral_request": "Internal Referral Request Email",
    "follow_up": "Polite Follow-Up Email",
    "linkedin_note": "LinkedIn Connection / InMail Message (<= 300 chars if connection note)",
    "recruiter_intro": "Short Recruiter Introduction Pitch",
}

TONE_GUIDANCE = {
    "professional": "Confident, structured, executive-ready, crisp technical clarity.",
    "friendly": "Warm, conversational, approachable yet technically credible.",
    "concise": "Ultra-brief (< 120 words), punchy scannable bullets, zero fluff.",
    "formal": "Polished corporate register suitable for enterprise HR leadership.",
}


def generate_personalized_email(
    email_type: str = "cold_outreach",
    tone: str = "professional",
    role_track: str = "python_developer",
    recruiter_name: str = "",
    recruiter_email: str = "",
    company: str = "",
    job_title: str = "",
    job_description: str = "",
    extra_instructions: str = "",
) -> dict[str, Any]:
    """Generate editable subject, plain body, and clean HTML draft grounded in real resume data."""
    etype = email_type if email_type in EMAIL_TYPES else "cold_outreach"
    chosen_tone = tone if tone in TONE_GUIDANCE else "professional"

    prof = data_bridge.get_candidate_profile()
    rs = data_bridge.get_role_sections().get("sections", {})
    sec = rs.get(role_track) or next(iter(rs.values()), {})
    resume_file = sec.get("resumeFile") or "Milin_Chaware_Resume.pdf"
    resume_text = data_bridge.extract_pdf_text(PROJECT_ROOT / resume_file)[:3500]

    cand_name = "Milin Chaware" if prof.get("name", "").startswith("Test") else (prof.get("name") or "Milin Chaware")
    cand_phone = prof.get("phone") or "+91 7620369988"
    cand_linkedin = prof.get("linkedin") or "https://www.linkedin.com/in/milin-chaware-9a1b4b1a7/"
    sender_email = sec.get("senderEmail") or prof.get("email") or "milinchaware9@gmail.com"
    role_name = job_title or sec.get("name") or "Python Developer"

    sys_prompt = (
        "You are an expert Technical Career Copywriter. Write a high-converting outreach draft grounded strictly in the candidate's real background. "
        "NEVER invent companies, degrees, or metrics not in the resume/profile. Return ONLY valid JSON:\n"
        '{"subject": "...", "plain_body": "..."}'
    )
    usr_prompt = (
        f"Draft Type: {EMAIL_TYPES[etype]}\n"
        f"Tone: {chosen_tone} ({TONE_GUIDANCE[chosen_tone]})\n"
        f"Candidate: {cand_name} | Role Track: {role_name} | Email: {sender_email} | Phone: {cand_phone} | LinkedIn: {cand_linkedin}\n"
        f"Core Skills: {', '.join(prof.get('core_skills') or [])}\n"
        f"Target Recruiter: {recruiter_name or 'Hiring Team'} <{recruiter_email or 'not specified'}>\n"
        f"Target Company: {company or 'Target Engineering Team'}\n"
        f"Job Description Context:\n{job_description[:2000] if job_description else sec.get('textBody', '')[:1200]}\n\n"
        f"Resume Excerpt ({resume_file}):\n{resume_text}\n\n"
        f"Extra Guidance: {extra_instructions or 'Keep clear CTA and highlight immediate availability.'}"
    )

    llm_res = llm_service.chat(usr_prompt, system_prompt=sys_prompt, task="email_generation", temperature=0.5, json_mode=True)
    subject = f"Application for {role_name} — {cand_name}" + (f" ({company})" if company else "")
    plain_body = (
        f"Hi {recruiter_name or 'Hiring Team'},\n\n"
        f"I am reaching out regarding {role_name} opportunities" + (f" at {company}" if company else "") + ". "
        f"With {prof.get('years_experience', 4)}+ years of production experience across {', '.join((prof.get('core_skills') or ['Python', 'Django', 'FastAPI'])[:6])}, "
        f"I have built and scaled high-throughput backend systems and AI-powered automation workflows.\n\n"
        f"I have attached my resume ({resume_file}) and would welcome a brief conversation.\n\n"
        f"Best regards,\n{cand_name}\n{cand_phone} | {sender_email}"
    )

    used_llm = False
    if llm_res.get("ok") and llm_res.get("text"):
        try:
            data = json.loads(llm_res["text"])
            subject = (data.get("subject") or subject).strip()
            plain_body = (data.get("plain_body") or plain_body).strip()
            used_llm = True
        except Exception:
            m = re.search(r"\{[\s\S]*\}", llm_res["text"])
            if m:
                try:
                    data = json.loads(m.group(0))
                    subject = (data.get("subject") or subject).strip()
                    plain_body = (data.get("plain_body") or plain_body).strip()
                    used_llm = True
                except Exception:
                    pass

    escaped_paras = "".join(
        f"<p style='margin:0 0 12px 0;'>{para.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')}</p>"
        for para in plain_body.split("\n\n") if para.strip()
    )
    html_body = (
        "<div style=\"font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;"
        "font-size:14.5px;line-height:1.65;color:#1e293b;max-width:640px;\">"
        f"{escaped_paras}</div>"
    )

    return {
        "ok": True,
        "email_type": etype,
        "tone": chosen_tone,
        "role_track": role_track,
        "recommended_resume": resume_file,
        "recommended_sender": sender_email,
        "subject": subject,
        "plain_body": plain_body,
        "html_body": html_body,
        "requires_human_approval": True,
        "used_llm": used_llm,
        "llm_meta": {"provider": llm_res.get("provider"), "model": llm_res.get("model"), "usage": llm_res.get("usage")},
    }
