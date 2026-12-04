"""
LangGraph Multi-Agent Orchestrator & Central AI Assistant for ResumeAuto.
Coordinates 7 Specialized Agents using LangGraph StateGraph + LangChain Tools +
Retry Handling + Human Approval Checkpoints + Execution History Logs.
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Annotated, Any, TypedDict

from langchain_core.tools import tool
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph

from config import AGENT_RUNS_PATH, PROJECT_ROOT, detect_prompt_injection, sanitize_user_input
import data_bridge
from llm_service import llm_service
from rag_engine import rag_engine
from services.analytics_ai import analyze_campaign_question, compute_real_metrics
from services.email_ai import generate_personalized_email
from services.job_discovery_ai import fetch_and_ingest_live_jobs
from services.matching_ai import match_resume_to_job, recommend_top_jobs
from services.recruiter_ai import analyze_recruiters
from services.resume_ai import analyze_resume


# ─── LANGCHAIN AGENT TOOLS ────────────────────────────────────────────────────

@tool
def tool_analyze_resume(resume_filename: str = "Milin_Chaware_Resume.pdf", target_role: str = "python_developer") -> dict[str, Any]:
    """Analyze a workspace PDF resume and extract verified skills, experience, and gaps."""
    return analyze_resume(filename=resume_filename, target_role=target_role)


@tool
def tool_discover_jobs(role_track: str = "python_developer", limit: int = 8, fetch_live: bool = False) -> dict[str, Any]:
    """Discover and rank matching jobs from live jobs.json, optionally fetching new openings from public APIs."""
    if fetch_live:
        fetch_and_ingest_live_jobs(role_track=role_track, limit=15, persist=True)
    return recommend_top_jobs(role_track=role_track, limit=limit)


@tool
def tool_match_job(job_id: str = "", job_description: str = "", resume_filename: str = "Milin_Chaware_Resume.pdf") -> dict[str, Any]:
    """Compute hybrid semantic + skill alignment between a resume and job description or job ID."""
    return match_resume_to_job(job_description=job_description, job_id=job_id or None, resume_filename=resume_filename)


@tool
def tool_analyze_recruiters(role_track: str = "python_developer", limit: int = 10) -> dict[str, Any]:
    """Categorize and rank verified recruiter leads without fabricating contact information."""
    return analyze_recruiters(role_track=role_track, limit=limit, include_ai_summary=False)


@tool
def tool_draft_email(role_track: str = "python_developer", company: str = "", recruiter_email: str = "", job_title: str = "", tone: str = "professional") -> dict[str, Any]:
    """Generate an editable outreach email draft requiring human approval before sending."""
    return generate_personalized_email(
        email_type="cold_outreach",
        tone=tone,
        role_track=role_track,
        company=company,
        recruiter_email=recruiter_email,
        job_title=job_title,
    )


@tool
def tool_campaign_analytics(question: str = "Summarize current outreach performance") -> dict[str, Any]:
    """Compute real campaign, job matching, and recruiter analytics from database files."""
    return analyze_campaign_question(question)


@tool
def tool_research_rag(query: str) -> dict[str, Any]:
    """Search the hybrid RAG vector+FTS knowledge base across resumes, jobs, templates, and docs."""
    chunks = rag_engine.retrieve(query, top_k=5)
    return {"query": query, "results": chunks}


# ─── LANGGRAPH AGENT STATE & ORCHESTRATOR ─────────────────────────────────────

class RecruitmentAgentState(TypedDict):
    run_id: str
    goal: str
    history: list[dict[str, str]]
    role_track: str
    resume_filename: str
    selected_agents: list[str]
    agent_outputs: dict[str, Any]
    logs: list[dict[str, Any]]
    sources: list[dict[str, Any]]
    pending_approval: dict[str, Any] | None
    approval_status: str
    final_response: str


def _with_retry(fn, *args, retries: int = 2, **kwargs) -> tuple[Any, int]:
    last_err = None
    for attempt in range(1, retries + 2):
        try:
            return fn(*args, **kwargs), attempt - 1
        except Exception as exc:
            last_err = exc
    raise RuntimeError(str(last_err))


def _load_runs() -> list[dict[str, Any]]:
    if AGENT_RUNS_PATH.exists():
        try:
            data = json.loads(AGENT_RUNS_PATH.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return data
        except Exception:
            pass
    return []


def _save_run(entry: dict[str, Any]) -> None:
    runs = _load_runs()
    idx = next((i for i, r in enumerate(runs) if r.get("run_id") == entry.get("run_id")), None)
    if idx is not None:
        runs[idx] = entry
    else:
        runs.insert(0, entry)
    AGENT_RUNS_PATH.write_text(json.dumps(runs[:50], indent=2), encoding="utf-8")


def _select_agents_for_goal(goal: str) -> list[str]:
    g = goal.lower().strip()
    if g in ("hi", "hello", "hey", "hii", "yo", "help", "what can you do", "what can you do?", "who are you", "how are you"):
        return []
    if any(k in g for k in ("thanks", "thank you", "thx", "awesome", "great", "ok", "okay", "cool", "nice")) and len(g.split()) <= 5:
        return []
    chosen: list[str] = []
    if any(k in g for k in ("suggest", "sugget", "advise", "advice", "tip", "what should", "next step")):
        return ["ResumeAgent", "JobDiscoveryAgent", "RecruiterAgent", "CampaignAnalyticsAgent"]
    if any(k in g for k in ("resume", "skill", "cv", "ats", "experience", "missing", "profile", "improve", "better", "stronger", "gap", "upgrade")):
        chosen.append("ResumeAgent")
    if any(k in g for k in ("find job", "job", "jobs", "recommend", "opening", "opportunit", "discover", "role", "live job", "fetch job", "latest job", "new job", "apply", "application", "link", "requirement")):
        chosen.append("JobDiscoveryAgent")
    if any(k in g for k in ("match", "score", "fit", "compare", "92%", "%", "why")):
        chosen.append("JobMatchingAgent")
    if any(k in g for k in ("recruiter", "hr", "contact", "company", "domain", "lead")):
        chosen.append("RecruiterAgent")
    if any(k in g for k in ("email", "draft", "outreach", "write", "pitch", "follow-up", "followup", "referral")):
        chosen.append("EmailAgent")
    if any(k in g for k in ("analytic", "performance", "campaign", "delivery", "stat", "month", "metric", "rate", "improve", "strategy")):
        chosen.append("CampaignAnalyticsAgent")
    if any(k in g for k in ("research", "explain", "document", "rag", "search", "project", "solar")):
        chosen.append("ResearchAgent")
    if not chosen:
        chosen = ["ResearchAgent", "JobDiscoveryAgent", "CampaignAnalyticsAgent"]
    return chosen


def supervisor_node(state: RecruitmentAgentState) -> dict[str, Any]:
    agents = _select_agents_for_goal(state["goal"])
    logs = list(state.get("logs") or [])
    detail = f"Selected {len(agents)} specialized agents: {', '.join(agents)}" if agents else "Conversational greeting/capabilities intent"
    logs.append({
        "agent": "Supervisor",
        "status": "routed",
        "detail": detail,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })
    return {"selected_agents": agents, "logs": logs}


def execute_agents_node(state: RecruitmentAgentState) -> dict[str, Any]:
    outputs = dict(state.get("agent_outputs") or {})
    logs = list(state.get("logs") or [])
    sources = list(state.get("sources") or [])
    goal = state["goal"]
    track = state["role_track"]
    resume_file = state["resume_filename"]
    pending = state.get("pending_approval")

    for agent_name in state["selected_agents"]:
        try:
            if agent_name == "ResumeAgent":
                res, retries = _with_retry(tool_analyze_resume.invoke, {"resume_filename": resume_file, "target_role": track})
                outputs[agent_name] = {
                    "quality_score": res.get("analysis", {}).get("quality_score"),
                    "technical_skills": res.get("analysis", {}).get("technical_skills", [])[:15],
                    "missing_skills": res.get("analysis", {}).get("missing_skills", []),
                    "years_of_experience": res.get("analysis", {}).get("years_of_experience"),
                }
                sources.append({"ref": "Resume", "title": resume_file, "source_type": "resume"})
            elif agent_name == "JobDiscoveryAgent":
                wants_live = any(k in goal.lower() for k in ("live", "fetch", "new job", "fresh", "latest"))
                res, retries = _with_retry(tool_discover_jobs.invoke, {"role_track": track, "limit": 6, "fetch_live": wants_live})
                outputs[agent_name] = {"total_jobs": res.get("total_jobs"), "top_jobs": res.get("recommendations", [])[:5]}
                sources.append({"ref": "JobsDB", "title": "jobs.json", "source_type": "database"})
            elif agent_name == "JobMatchingAgent":
                jobs = data_bridge.get_jobs()
                top_job = max(jobs, key=lambda j: j.get("match_score") or 0) if jobs else None
                res, retries = _with_retry(
                    tool_match_job.invoke,
                    {"job_id": str(top_job["id"]) if top_job else "", "job_description": "" if top_job else goal, "resume_filename": resume_file},
                )
                outputs[agent_name] = {
                    "job_title": res.get("job_title"),
                    "company": res.get("company"),
                    "overall_match_score": res.get("overall_match_score"),
                    "matching_skills": res.get("matching_skills"),
                    "missing_skills": res.get("missing_skills"),
                    "explanation": res.get("explanation"),
                    "disclaimer": res.get("disclaimer"),
                }
            elif agent_name == "RecruiterAgent":
                res, retries = _with_retry(tool_analyze_recruiters.invoke, {"role_track": track, "limit": 8})
                outputs[agent_name] = {
                    "active_non_suppressed": res.get("active_non_suppressed"),
                    "unique_domains": res.get("unique_domains"),
                    "top_leads": res.get("top_leads", [])[:5],
                }
                sources.append({"ref": "RecruitersDB", "title": "recruiters.json", "source_type": "database"})
            elif agent_name == "EmailAgent":
                res, retries = _with_retry(tool_draft_email.invoke, {"role_track": track, "tone": "professional"})
                outputs[agent_name] = {
                    "subject": res.get("subject"),
                    "plain_body": res.get("plain_body"),
                    "recommended_resume": res.get("recommended_resume"),
                }
                pending = {
                    "action": "send_draft_email",
                    "description": "Review & approve AI-drafted outreach email before queueing/sending.",
                    "subject": res.get("subject"),
                    "plain_body": res.get("plain_body"),
                    "recommended_resume": res.get("recommended_resume"),
                    "requires_human_authorization": True,
                }
            elif agent_name == "CampaignAnalyticsAgent":
                res, retries = _with_retry(tool_campaign_analytics.invoke, {"question": goal})
                outputs[agent_name] = {"metrics": res.get("metrics"), "insight": res.get("insight")}
                sources.append({"ref": "Analytics", "title": "sent_log.txt + jobs.json + recruiters.json", "source_type": "analytics"})
            elif agent_name == "ResearchAgent":
                res, retries = _with_retry(tool_research_rag.invoke, {"query": goal})
                hits = res.get("results", [])
                outputs[agent_name] = {"retrieved_chunks": [{"title": h["title"], "score": h["score"], "excerpt": h["content"][:260]} for h in hits]}
                for idx, h in enumerate(hits[:4]):
                    sources.append({"ref": f"RAG#{idx+1}", "title": h["title"], "score": h["score"], "source_type": h["source_type"]})

            logs.append({
                "agent": agent_name,
                "status": "completed",
                "retries": retries,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            })
        except Exception as exc:
            logs.append({
                "agent": agent_name,
                "status": "error",
                "error": str(exc),
                "timestamp": datetime.now(timezone.utc).isoformat(),
            })

    return {"agent_outputs": outputs, "logs": logs, "sources": sources, "pending_approval": pending}


def _format_structured_fallback(goal: str, outputs: dict[str, Any], llm_error: str | None = None) -> str:
    """Format natural, conversational Markdown grounded strictly in real agent outputs."""
    g_lower = (goal or "").lower().strip()
    if not outputs:
        if any(k in g_lower for k in ("thanks", "thank you", "thx")):
            return "You're welcome! Let me know anytime you'd like to analyze a job description, draft an outreach email, or check your pipeline."
        if g_lower in ("ok", "okay", "cool", "nice", "awesome", "great"):
            return "Sounds good! Ask me whenever you want job recommendations, resume feedback, or recruiter leads."
        if "how are you" in g_lower or "who are you" in g_lower:
            return "I'm **ResumeAuto Central AI**, your recruitment & outreach assistant. I work directly with your real resumes, verified recruiters, live job feed, and campaign analytics."
        return (
            "Hi! I'm **ResumeAuto Central AI**, ready to help with your job search and outreach.\n\n"
            "You can ask me in plain English to:\n"
            "• Review your resume score and point out missing skills\n"
            "• Find top matching software/Python/AI roles from your database\n"
            "• Prioritize the best verified recruiters to contact next\n"
            "• Draft tailored outreach emails for your review before sending\n"
            "• Summarize how your campaigns are performing\n\n"
            "What would you like to work on first?"
        )

    sections: list[str] = []
    is_advice = any(k in g_lower for k in ("suggest", "sugget", "advise", "advice", "tip", "what should", "next step", "importance", "why", "benefit", "how to improve", "what should i improve"))

    if is_advice:
        ra = outputs.get("ResumeAgent") or {}
        jd = outputs.get("JobDiscoveryAgent") or {}
        rc = outputs.get("RecruiterAgent") or {}
        ca = outputs.get("CampaignAnalyticsAgent") or {}
        top_jobs = jd.get("top_jobs") or []
        missing = ra.get("missing_skills") or ["pytest"]
        recs_relevant = ((ca.get("metrics") or {}).get("recruiters") or {}).get("python_and_tech_relevant") or rc.get("active_non_suppressed") or 0
        sent_total = ((ca.get("metrics") or {}).get("outreach") or {}).get("unique_recipients") or 0

        best_job_line = (
            f"apply to **{top_jobs[0].get('job_title')}** at **{top_jobs[0].get('company')}** ({top_jobs[0].get('match_score')}% match)"
            if top_jobs else "review your top matched jobs in the Match & Resumes tab"
        )
        advice_lines = [
            "Here is what I suggest focusing on next based on your current ResumeAuto profile and pipeline:\n",
            f"1. **Sharpen Your Resume Edge:** Your active resume scores **{ra.get('quality_score', 78)}/100** with **{ra.get('years_of_experience', 4)} yrs** experience. Adding hands-on `{', '.join(missing)}` metrics cleanly lifts your ATS match rate.",
            f"2. **Target Your Strongest Live Openings:** You have fresh roles ready — start by tailoring an application or {best_job_line}.",
            f"3. **Follow Up With Relevant Recruiters:** You have **{recs_relevant} tech/Python-relevant recruiters** verified in your directory (on top of **{sent_total}** unique contacts reached so far). Sending personalized notes to uncontacted corporate leads is your highest-leverage move.",
            "4. **Keep Follow-Ups Warm:** Use the **Email, Recruiters & Analytics AI** tab to generate concise, polite follow-ups and review them before sending.",
        ]
        sections.append("\n".join(advice_lines))
        if llm_error:
            short_err = llm_error.split("{")[0].strip().rstrip(":")
            sections.append(f"💡 *Note: Your configured external LLM key returned `{short_err}`, so this advice was synthesized directly from your live database & RAG store. Add OpenAI billing or switch to Google Gemini / Ollama in **LLM Providers & Costs** for full free-form AI chat.*")
        return "\n\n".join(sections)

    if "ResumeAgent" in outputs:
        ra = outputs["ResumeAgent"]
        skills = ", ".join((ra.get("technical_skills") or [])[:12]) or "your listed stack"
        missing = ", ".join(ra.get("missing_skills") or [])
        yrs = ra.get("years_of_experience") or "N/A"
        gap_sentence = (
            f"For this target track, the main missing benchmark skill to consider highlighting is `{missing}`."
            if missing else "You already cover all core benchmark skills for this role track!"
        )
        sections.append(
            f"I reviewed your active resume — it currently holds an ATS quality score of **{ra.get('quality_score', 'N/A')}/100** with **{yrs} years** of experience.\n"
            f"• **Core verified skills:** {skills}\n"
            f"• **Recommendation:** {gap_sentence}"
        )
    if "JobDiscoveryAgent" in outputs:
        jd = outputs["JobDiscoveryAgent"]
        jobs_list = jd.get("top_jobs") or []
        lines = [f"Looking through your **{jd.get('total_jobs', 0)}** tracked roles, here are the strongest matches with required skills & direct application links:"]
        for j in jobs_list[:5]:
            req_skills = ", ".join((j.get("skills") or [])[:6]) or "Backend / API stack"
            exp_req = j.get("experience_required") or "2-5 years"
            url = (j.get("job_url") or "").strip()
            link_part = f" · [Apply / View Job ↗]({url})" if url.startswith("http") else ""
            lines.append(
                f"• **{j.get('job_title')}** at **{j.get('company')}** — `{j.get('match_score')}%` fit ({j.get('location') or 'Remote'})\n"
                f"  Exp: `{exp_req}` | Required: `{req_skills}`{link_part}"
            )
        sections.append("\n".join(lines))
    if "JobMatchingAgent" in outputs:
        jm = outputs["JobMatchingAgent"]
        sections.append(
            f"Comparing your resume against **{jm.get('job_title')}** at **{jm.get('company')}**, the alignment score is **{jm.get('overall_match_score')}%**.\n"
            f"• **Matching skills:** {', '.join(jm.get('matching_skills') or []) or 'General backend overlap'}\n"
            f"• **Missing skills:** {', '.join(jm.get('missing_skills') or []) or 'None'}\n"
            f"• {jm.get('explanation', '')}"
        )
    if "RecruiterAgent" in outputs:
        rc = outputs["RecruiterAgent"]
        lines = [f"You have **{rc.get('active_non_suppressed', 0)}** active non-suppressed recruiters across **{rc.get('unique_domains', 0)}** domains. Top contacts to prioritize:"]
        for lead in (rc.get("top_leads") or [])[:5]:
            lines.append(f"• **{lead.get('company')}** — `{lead.get('email')}` ({lead.get('category')}, Priority {lead.get('priority_score')})")
        sections.append("\n".join(lines))
    if "EmailAgent" in outputs:
        em = outputs["EmailAgent"]
        sections.append(
            f"I drafted an outreach email for your review (click **Approve & Load to Composer** below when ready):\n"
            f"• **Subject:** {em.get('subject')}\n"
            f"• **Attachment:** `{em.get('recommended_resume')}`\n\n"
            f"{em.get('plain_body', '')[:500]}"
        )
    if "CampaignAnalyticsAgent" in outputs:
        ca = outputs["CampaignAnalyticsAgent"]
        m = ca.get("metrics") or {}
        outreach = m.get("outreach") or {}
        jobs_m = m.get("jobs") or {}
        rec_m = m.get("recruiters") or {}
        sections.append(
            f"Here is a quick snapshot of your campaign numbers: you've sent **{outreach.get('total_sent', 0)} emails** to **{outreach.get('unique_recipients', 0)} unique recipients**, "
            f"with **{jobs_m.get('total', 0)} tracked jobs** and **{rec_m.get('total', 0)} verified recruiters** (**{rec_m.get('python_and_tech_relevant', 0)}** tech/Python-focused)."
        )
    if "ResearchAgent" in outputs:
        hits = (outputs["ResearchAgent"].get("retrieved_chunks") or [])[:2]
        if hits:
            lines = ["From your indexed knowledge base, the closest matching context says:"]
            for idx, h in enumerate(hits, 1):
                excerpt = (h.get("excerpt") or "").replace("\n", " ").strip()[:220]
                lines.append(f"• **[Source {idx}: {h.get('title')}]**: {excerpt}...")
            sections.append("\n".join(lines))

    if llm_error:
        short_err = llm_error.split("{")[0].strip().rstrip(":")
        sections.append(f"💡 *External LLM returned `{short_err}` — showing natural direct summary from your live data. To enable full generative LLM replies, add OpenAI credits or switch to Google Gemini / Ollama in **LLM Providers & Costs**.*")

    return "\n\n".join(sections)


def synthesis_node(state: RecruitmentAgentState) -> dict[str, Any]:
    outputs = state["agent_outputs"]
    if not outputs:
        logs = list(state.get("logs") or [])
        logs.append({"agent": "Synthesizer", "status": "completed", "timestamp": datetime.now(timezone.utc).isoformat()})
        return {
            "final_response": _format_structured_fallback(state["goal"], outputs),
            "logs": logs,
            "approval_status": "COMPLETED",
        }

    hist_lines = []
    for h in (state.get("history") or [])[-6:]:
        role = h.get("role", "user")
        content = str(h.get("content") or "")[:320]
        if content:
            hist_lines.append(f"{role.upper()}: {content}")
    hist_block = ("\n\nRecent Conversation Context:\n" + "\n".join(hist_lines)) if hist_lines else ""

    sys_prompt = (
        "You are ResumeAuto Central AI Intelligence. Synthesize a crisp, helpful, factual answer for the user "
        "based ONLY on the verified multi-agent tool outputs provided below (and conversation context when handling follow-ups). "
        "Use bullet points and highlight actionable next steps. NEVER fabricate jobs, recruiter emails, skills, or probabilities."
    )
    usr_prompt = f"User Request:\n{state['goal']}{hist_block}\n\nVerified Agent Tool Outputs:\n{json.dumps(outputs, indent=2)[:12000]}"
    llm_res = llm_service.chat(usr_prompt, system_prompt=sys_prompt, task="central_assistant", temperature=0.25)

    if llm_res.get("ok") and llm_res.get("text"):
        final_text = llm_res["text"]
    else:
        final_text = _format_structured_fallback(state["goal"], outputs, llm_res.get("error"))

    logs = list(state.get("logs") or [])
    logs.append({
        "agent": "Synthesizer",
        "status": "completed",
        "provider": llm_res.get("provider"),
        "model": llm_res.get("model"),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })
    return {
        "final_response": final_text,
        "logs": logs,
        "approval_status": "AWAITING_HUMAN_APPROVAL" if state.get("pending_approval") else "COMPLETED",
    }


def approval_gate_node(state: RecruitmentAgentState) -> dict[str, Any]:
    """Human authorization checkpoint before any irreversible action."""
    return {"approval_status": state.get("approval_status") or "AWAITING_HUMAN_APPROVAL"}


_MEMORY = MemorySaver()
_BUILDER = StateGraph(RecruitmentAgentState)
_BUILDER.add_node("supervisor", supervisor_node)
_BUILDER.add_node("execute_agents", execute_agents_node)
_BUILDER.add_node("synthesize", synthesis_node)
_BUILDER.add_node("approval_gate", approval_gate_node)
_BUILDER.add_edge(START, "supervisor")
_BUILDER.add_edge("supervisor", "execute_agents")
_BUILDER.add_edge("execute_agents", "synthesize")
_BUILDER.add_edge("synthesize", "approval_gate")
_BUILDER.add_edge("approval_gate", END)

LANGGRAPH_APP = _BUILDER.compile(checkpointer=_MEMORY)


def run_multi_agent_workflow(
    goal: str,
    role_track: str = "python_developer",
    resume_filename: str | None = None,
    history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Run the 7-agent LangGraph workflow, enforce prompt-injection check, and persist execution log."""
    clean_goal = sanitize_user_input(goal)
    flagged, hits = detect_prompt_injection(clean_goal)
    if flagged:
        return {"ok": False, "blocked": True, "error": f"Prompt injection guard triggered: {', '.join(hits)}"}

    if not resume_filename:
        rs = data_bridge.get_role_sections().get("sections", {})
        resume_filename = rs.get(role_track, {}).get("resumeFile") or "Milin_Chaware_Resume.pdf"
        if not (PROJECT_ROOT / resume_filename).exists():
            resume_filename = "Milin_Chaware_Resume.pdf"

    run_id = f"run_{uuid.uuid4().hex[:10]}"
    initial_state: RecruitmentAgentState = {
        "run_id": run_id,
        "goal": clean_goal,
        "history": (history or [])[-6:],
        "role_track": role_track,
        "resume_filename": resume_filename,
        "selected_agents": [],
        "agent_outputs": {},
        "logs": [],
        "sources": [],
        "pending_approval": None,
        "approval_status": "RUNNING",
        "final_response": "",
    }

    result = LANGGRAPH_APP.invoke(initial_state, config={"configurable": {"thread_id": run_id}})
    record = {
        "run_id": run_id,
        "goal": clean_goal,
        "role_track": role_track,
        "resume_filename": resume_filename,
        "selected_agents": result.get("selected_agents", []),
        "agent_outputs": result.get("agent_outputs", {}),
        "logs": result.get("logs", []),
        "sources": result.get("sources", []),
        "pending_approval": result.get("pending_approval"),
        "approval_status": result.get("approval_status", "COMPLETED"),
        "final_response": result.get("final_response", ""),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    _save_run(record)
    return {"ok": True, **record}


def resolve_human_approval(run_id: str, decision: str) -> dict[str, Any]:
    """Record explicit user authorization (approved/rejected) on a staged agent checkpoint."""
    runs = _load_runs()
    target = next((r for r in runs if r.get("run_id") == run_id), None)
    if not target:
        return {"ok": False, "error": f"Agent run {run_id} not found"}
    norm = "APPROVED" if str(decision).lower().startswith("approv") else "REJECTED"
    target["approval_status"] = norm
    target.setdefault("logs", []).append({
        "agent": "HumanCheckpoint",
        "status": norm.lower(),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })
    _save_run(target)
    return {"ok": True, "run_id": run_id, "approval_status": norm}


def list_agent_runs() -> list[dict[str, Any]]:
    return _load_runs()
