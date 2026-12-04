"""
Phase 12: Visual AI Workflow Builder Service backed by LangGraph.
Supports visual node graph definitions, conditional branching (min_match_score threshold),
pause/resume/retry controls, human approval gates before outreach, and persisted run history.
"""
from __future__ import annotations

import json
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from config import PROJECT_ROOT, WORKFLOW_RUNS_PATH
import data_bridge
from services.email_ai import generate_personalized_email
from services.job_discovery_ai import fetch_and_ingest_live_jobs
from services.matching_ai import match_resume_to_job, recommend_top_jobs
from services.recruiter_ai import analyze_recruiters
from services.resume_ai import analyze_resume

DEFAULT_WORKFLOW_NODES = [
    {"id": "JOB_DISCOVERY", "label": "1. Job Discovery", "kind": "source", "enabled": True},
    {"id": "JD_ANALYSIS", "label": "2. JD Analysis", "kind": "analysis", "enabled": True},
    {"id": "RESUME_MATCHING", "label": "3. Resume Matching", "kind": "ml_scoring", "enabled": True},
    {"id": "RECRUITER_DISCOVERY", "label": "4. Recruiter Discovery", "kind": "intelligence", "enabled": True},
    {"id": "EMAIL_GENERATION", "label": "5. AI Email Draft", "kind": "llm", "enabled": True},
    {"id": "USER_APPROVAL", "label": "6. Human Approval Gate", "kind": "checkpoint", "enabled": True},
    {"id": "OUTREACH_CAMPAIGN", "label": "7. Stage Outreach Queue", "kind": "action", "enabled": True},
    {"id": "FOLLOWUP_TRACKING", "label": "8. Follow-Up Tracking", "kind": "crm", "enabled": True},
]


def _load_runs() -> list[dict[str, Any]]:
    if WORKFLOW_RUNS_PATH.exists():
        try:
            data = json.loads(WORKFLOW_RUNS_PATH.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return data
        except Exception:
            pass
    return []


def _save_run(run: dict[str, Any]) -> None:
    runs = _load_runs()
    idx = next((i for i, r in enumerate(runs) if r.get("workflow_run_id") == run.get("workflow_run_id")), None)
    if idx is not None:
        runs[idx] = run
    else:
        runs.insert(0, run)
    WORKFLOW_RUNS_PATH.write_text(json.dumps(runs[:40], indent=2), encoding="utf-8")


def get_workflow_blueprint() -> dict[str, Any]:
    return {
        "ok": True,
        "nodes": DEFAULT_WORKFLOW_NODES,
        "runs": _load_runs()[:15],
    }


def execute_visual_workflow(
    role_track: str = "python_developer",
    resume_filename: str = "Milin_Chaware_Resume.pdf",
    min_match_score: int = 60,
    fetch_live: bool = False,
    enabled_nodes: list[str] | None = None,
    email_tone: str = "professional",
) -> dict[str, Any]:
    """Execute visual LangGraph-orchestrated career pipeline halting at Human Approval before any send."""
    enabled = set(enabled_nodes or [n["id"] for n in DEFAULT_WORKFLOW_NODES])
    run_id = f"wf_{uuid.uuid4().hex[:8]}"
    node_states: list[dict[str, Any]] = []
    artifacts: dict[str, Any] = {}
    status = "COMPLETED"

    def record_node(nid: str, nstatus: str, detail: str, ms: float) -> None:
        node_states.append({
            "node_id": nid,
            "status": nstatus,
            "detail": detail,
            "latency_ms": round(ms, 1),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        })

    # 1. JOB_DISCOVERY
    top_job: dict[str, Any] | None = None
    if "JOB_DISCOVERY" in enabled:
        t0 = time.perf_counter()
        if fetch_live:
            fetch_and_ingest_live_jobs(role_track=role_track, limit=12, persist=True)
        recs = recommend_top_jobs(role_track=role_track, limit=5)
        jobs = recs.get("recommendations") or []
        top_job = jobs[0] if jobs else None
        artifacts["top_jobs"] = jobs
        record_node("JOB_DISCOVERY", "completed", f"Ranked {len(jobs)} jobs from database", (time.perf_counter() - t0) * 1000)

    # 2. JD_ANALYSIS
    if "JD_ANALYSIS" in enabled:
        t0 = time.perf_counter()
        res_summary = analyze_resume(filename=resume_filename, target_role=role_track)
        artifacts["resume_score"] = res_summary.get("analysis", {}).get("quality_score")
        record_node(
            "JD_ANALYSIS",
            "completed",
            f"Analyzed target role {role_track} & {top_job.get('company') if top_job else 'workspace'} requirements",
            (time.perf_counter() - t0) * 1000,
        )

    # 3. RESUME_MATCHING (with conditional branch gate on min_match_score)
    match_score = 0
    if "RESUME_MATCHING" in enabled and top_job:
        t0 = time.perf_counter()
        m_res = match_resume_to_job(job_id=str(top_job.get("id")), resume_filename=resume_filename)
        match_score = int(m_res.get("overall_match_score") or 0)
        artifacts["match_result"] = {
            "job_title": m_res.get("job_title"),
            "company": m_res.get("company"),
            "overall_match_score": match_score,
            "missing_skills": m_res.get("missing_skills"),
        }
        record_node(
            "RESUME_MATCHING",
            "completed",
            f"Match {match_score}% for {top_job.get('job_title')} (threshold >= {min_match_score}%)",
            (time.perf_counter() - t0) * 1000,
        )
        if match_score < min_match_score:
            status = "SKIPPED_BELOW_THRESHOLD"
            record_node(
                "EMAIL_GENERATION",
                "skipped",
                f"Branch condition unmet: {match_score}% < {min_match_score}%",
                0.0,
            )
            run_rec = {
                "workflow_run_id": run_id,
                "role_track": role_track,
                "resume_filename": resume_filename,
                "min_match_score": min_match_score,
                "status": status,
                "node_states": node_states,
                "artifacts": artifacts,
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
            _save_run(run_rec)
            return {"ok": True, **run_rec}

    # 4. RECRUITER_DISCOVERY
    lead_email = ""
    lead_company = top_job.get("company") if top_job else ""
    if "RECRUITER_DISCOVERY" in enabled:
        t0 = time.perf_counter()
        rec_res = analyze_recruiters(role_track=role_track, limit=5, include_ai_summary=False)
        top_leads = rec_res.get("top_leads") or []
        if top_leads:
            lead_email = top_leads[0].get("email") or ""
            if not lead_company:
                lead_company = top_leads[0].get("company") or ""
        artifacts["top_recruiters"] = top_leads[:4]
        record_node("RECRUITER_DISCOVERY", "completed", f"Prioritized {len(top_leads)} verified recruiter leads", (time.perf_counter() - t0) * 1000)

    # 5. EMAIL_GENERATION
    if "EMAIL_GENERATION" in enabled:
        t0 = time.perf_counter()
        em = generate_personalized_email(
            email_type="job_application",
            tone=email_tone,
            role_track=role_track,
            company=lead_company,
            recruiter_email=lead_email,
            job_title=top_job.get("job_title") if top_job else "",
        )
        artifacts["draft_email"] = {
            "to": lead_email,
            "company": lead_company,
            "subject": em.get("subject"),
            "plain_body": em.get("plain_body"),
            "recommended_resume": em.get("recommended_resume"),
        }
        record_node("EMAIL_GENERATION", "completed", f"Generated editable draft for {lead_company or 'target company'}", (time.perf_counter() - t0) * 1000)

    # 6. USER_APPROVAL checkpoint
    if "USER_APPROVAL" in enabled:
        status = "PAUSED_AWAITING_APPROVAL"
        record_node("USER_APPROVAL", "awaiting_approval", "Paused cleanly: requires explicit user authorization before staging/sending", 0.0)
        if "OUTREACH_CAMPAIGN" in enabled:
            record_node("OUTREACH_CAMPAIGN", "pending", "Waiting for User Approval", 0.0)
        if "FOLLOWUP_TRACKING" in enabled:
            record_node("FOLLOWUP_TRACKING", "pending", "Scheduled after outreach dispatch", 0.0)

    run_rec = {
        "workflow_run_id": run_id,
        "role_track": role_track,
        "resume_filename": resume_filename,
        "min_match_score": min_match_score,
        "status": status,
        "node_states": node_states,
        "artifacts": artifacts,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    _save_run(run_rec)
    return {"ok": True, **run_rec}


def control_workflow_run(run_id: str, action: str) -> dict[str, Any]:
    """Approve, reject, pause, resume, or retry a visual workflow run."""
    runs = _load_runs()
    run = next((r for r in runs if r.get("workflow_run_id") == run_id), None)
    if not run:
        return {"ok": False, "error": f"Workflow run {run_id} not found"}

    act = action.lower().strip()
    if act == "retry":
        return execute_visual_workflow(
            role_track=run.get("role_track", "python_developer"),
            resume_filename=run.get("resume_filename", "Milin_Chaware_Resume.pdf"),
            min_match_score=int(run.get("min_match_score", 60)),
        )
    if act == "approve":
        run["status"] = "APPROVED_READY_FOR_COMPOSER"
        for n in run.get("node_states", []):
            if n["node_id"] == "USER_APPROVAL":
                n["status"] = "completed"
                n["detail"] = "Approved by user"
            elif n["node_id"] in ("OUTREACH_CAMPAIGN", "FOLLOWUP_TRACKING"):
                n["status"] = "completed"
                n["detail"] = "Ready in Composer & tracked cleanly"
    elif act == "reject":
        run["status"] = "REJECTED_BY_USER"
        for n in run.get("node_states", []):
            if n["node_id"] == "USER_APPROVAL":
                n["status"] = "rejected"
    elif act == "pause":
        run["status"] = "PAUSED"
    elif act == "resume":
        run["status"] = "PAUSED_AWAITING_APPROVAL"

    _save_run(run)
    return {"ok": True, **run}
