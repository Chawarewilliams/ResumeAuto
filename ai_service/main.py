"""
ResumeAuto AI Intelligence Engine — FastAPI Service.
"""
from __future__ import annotations

import os
import threading
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from agents_graph import list_agent_runs, resolve_human_approval, run_multi_agent_workflow
from config import (
    AI_RATE_LIMITER,
    is_feature_enabled,
    load_feature_flags,
    sanitize_user_input,
    validate_upload_filename,
)
import data_bridge
from llm_service import llm_service
from rag_engine import PGVECTOR_SCHEMA_SQL, extract_document_text, rag_engine
from services.analytics_ai import analyze_campaign_question
from services.email_ai import generate_personalized_email
from services.interview_ai import evaluate_interview_answer, generate_interview_questions, get_interview_history
from services.job_discovery_ai import fetch_and_ingest_live_jobs
from services.matching_ai import filter_jobs_advanced, match_resume_to_job, recommend_top_jobs, toggle_job_bookmark
from services.recruiter_ai import analyze_recruiters
from services.resume_ai import (
    analyze_resume,
    compare_resumes,
    export_resume_docx,
    get_saved_resume_analyses,
    list_resume_versions,
    tailor_resume_to_job,
)
from services.workflow_ai import control_workflow_run, execute_visual_workflow, get_workflow_blueprint


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Sync workspace knowledge in background so /health is ready immediately (<1s)
    if os.getenv("AI_SKIP_STARTUP_SYNC", "").lower() != "true":
        def _bg_sync():
            try:
                if len(rag_engine.list_documents()) < 8:
                    rag_engine.sync_workspace_knowledge()
            except Exception:
                pass
        threading.Thread(target=_bg_sync, daemon=True).start()
    yield


app = FastAPI(
    title="ResumeAuto AI Intelligence Engine",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def ai_security_middleware(request: Request, call_next):
    if request.url.path.startswith("/ai/"):
        client_host = request.client.host if request.client else "local"
        if not AI_RATE_LIMITER.allow(client_host):
            from fastapi.responses import JSONResponse
            return JSONResponse(status_code=429, content={"ok": False, "detail": "Rate limit exceeded; retry shortly."})
    return await call_next(request)


def _require_flag(flag_name: str) -> None:
    if not is_feature_enabled(flag_name):
        raise HTTPException(status_code=503, detail=f"Module disabled by feature flag: {flag_name}")


class AssistantChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=8000)
    role_track: str = "python_developer"
    resume_filename: str | None = None
    history: list[dict[str, str]] = Field(default_factory=list)


class RagQueryRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=4000)
    top_k: int = 6
    source_type: str | None = None
    role_track: str | None = None
    doc_id: str | None = None


class RagTextRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    text: str = Field(..., min_length=5, max_length=120000)
    source_type: str = "knowledge_doc"
    role_track: str = "general"


class ProviderUpdateRequest(BaseModel):
    active_provider: str | None = None
    model: str | None = None
    embedding_provider: str | None = None
    embedding_model: str | None = None
    temperature: float | None = None
    max_tokens: int | None = None
    context_window_chars: int | None = None
    api_keys: dict[str, str] | None = None


class JobMatchRequest(BaseModel):
    job_description: str = ""
    job_id: str | None = None
    job_title: str = ""
    company: str = ""
    resume_filename: str | None = None
    resume_text: str | None = None
    weights: dict[str, float] | None = None


class ResumeTailorRequest(BaseModel):
    resume_filename: str = "Milin_Chaware_Resume.pdf"
    job_description: str = Field(..., min_length=10, max_length=15000)
    job_title: str = ""
    company: str = ""
    target_role: str = "python_developer"


class ResumeCompareRequest(BaseModel):
    resume_a: str = "Milin_Chaware_Resume.pdf"
    resume_b: str = "Milin_Chaware_AI_Resume.pdf"
    target_role: str = "python_developer"


class InterviewQuestionsRequest(BaseModel):
    topic: str = "django_fastapi"
    difficulty: str = "intermediate"
    job_description: str = ""
    count: int = 3


class InterviewEvaluateRequest(BaseModel):
    question: str = Field(..., min_length=5)
    user_answer: str = Field(..., min_length=2)
    topic: str = "django_fastapi"
    difficulty: str = "intermediate"
    expected_points: list[str] = Field(default_factory=list)


class WorkflowRunRequest(BaseModel):
    role_track: str = "python_developer"
    resume_filename: str = "Milin_Chaware_Resume.pdf"
    min_match_score: int = 60
    fetch_live: bool = False
    enabled_nodes: list[str] | None = None
    email_tone: str = "professional"


class WorkflowControlRequest(BaseModel):
    action: str = "approve"


class EmailGenerateRequest(BaseModel):
    email_type: str = "cold_outreach"
    tone: str = "professional"
    role_track: str = "python_developer"
    recruiter_name: str = ""
    recruiter_email: str = ""
    company: str = ""
    job_title: str = ""
    job_description: str = ""
    extra_instructions: str = ""


class AnalyticsInsightRequest(BaseModel):
    question: str = "Summarize campaign performance, top role opportunities, and key bottlenecks."


class AgentRunRequest(BaseModel):
    goal: str = Field(..., min_length=2, max_length=4000)
    role_track: str = "python_developer"
    resume_filename: str | None = None


class ApprovalDecisionRequest(BaseModel):
    decision: str = "approved"


@app.get("/")
def root() -> dict[str, Any]:
    return {
        "ok": True,
        "service": "ResumeAuto AI Intelligence Engine",
        "dashboard_url": "http://localhost:3000/ai",
        "docs_url": "http://127.0.0.1:8001/docs",
        "health_url": "http://127.0.0.1:8001/health",
    }


@app.get("/health")
def health() -> dict[str, Any]:
    cfg = llm_service.get_public_config()
    tel = llm_service.get_telemetry()
    recent = (tel.get("recent_calls") or [{}])[0]
    last_status = str(recent.get("status") or "ok")
    llm_issue = last_status if last_status.startswith("error:") else ""
    return {
        "ok": True,
        "service": "ResumeAuto AI Intelligence Engine",
        "active_provider": cfg["active_provider"],
        "model": cfg["model"],
        "llm_issue": llm_issue.split("{")[0].strip(),
        "rag_documents": len(rag_engine.list_documents()),
        "resumes_available": [r["filename"] for r in data_bridge.get_workspace_resumes()],
    }


@app.post("/ai/assistant/chat")
def assistant_chat(req: AssistantChatRequest) -> dict[str, Any]:
    return run_multi_agent_workflow(
        goal=req.message,
        role_track=req.role_track,
        resume_filename=req.resume_filename,
        history=req.history,
    )


@app.get("/ai/rag/documents")
def rag_list_docs() -> dict[str, Any]:
    return {"ok": True, "documents": rag_engine.list_documents()}


@app.post("/ai/rag/sync")
def rag_sync(force: bool = False) -> dict[str, Any]:
    return rag_engine.sync_workspace_knowledge(force=force)


@app.post("/ai/rag/upload")
async def rag_upload(
    file: UploadFile = File(...),
    source_type: str = Form("knowledge_doc"),
    role_track: str = Form("general"),
) -> dict[str, Any]:
    raw = await file.read()
    valid, safe_or_err = validate_upload_filename(file.filename or "", len(raw))
    if not valid:
        raise HTTPException(status_code=400, detail=safe_or_err)
    text = extract_document_text(safe_or_err, raw)
    if not text:
        raise HTTPException(status_code=400, detail="Could not extract readable text from file")
    doc_id = f"upload::{safe_or_err}"
    return rag_engine.ingest_document(
        doc_id=doc_id,
        title=safe_or_err,
        text=text,
        source_type=sanitize_user_input(source_type, 40) or "knowledge_doc",
        role_track=sanitize_user_input(role_track, 40) or "general",
        metadata={"bytes": len(raw)},
        force=True,
    )


@app.post("/ai/rag/text")
def rag_ingest_text(req: RagTextRequest) -> dict[str, Any]:
    safe_title = sanitize_user_input(req.title, 180)
    doc_id = f"doc::{safe_title.lower().replace(' ', '_')[:48]}"
    return rag_engine.ingest_document(
        doc_id=doc_id,
        title=safe_title,
        text=req.text,
        source_type=req.source_type,
        role_track=req.role_track,
        force=True,
    )


@app.delete("/ai/rag/documents/{doc_id:path}")
def rag_delete_doc(doc_id: str) -> dict[str, Any]:
    return rag_engine.delete_document(doc_id)


@app.post("/ai/rag/query")
def rag_query(req: RagQueryRequest) -> dict[str, Any]:
    return rag_engine.answer_with_rag(
        query=sanitize_user_input(req.query, 4000),
        top_k=max(1, min(15, req.top_k)),
        source_type=req.source_type,
        role_track=req.role_track,
        doc_id=req.doc_id,
    )


@app.get("/ai/rag/logs")
def rag_logs(limit: int = 25) -> dict[str, Any]:
    return {"ok": True, "logs": rag_engine.get_retrieval_logs(limit=limit)}


@app.get("/ai/rag/pgvector-schema")
def rag_pgvector_schema() -> dict[str, Any]:
    return {"ok": True, "sql": PGVECTOR_SCHEMA_SQL}


@app.get("/ai/providers")
def get_providers() -> dict[str, Any]:
    return {"ok": True, **llm_service.get_public_config()}


@app.post("/ai/providers")
def update_providers(req: ProviderUpdateRequest) -> dict[str, Any]:
    updated = llm_service.update_config(req.model_dump(exclude_none=True))
    return {"ok": True, **updated}


@app.get("/ai/telemetry")
def get_telemetry() -> dict[str, Any]:
    return {"ok": True, "telemetry": llm_service.get_telemetry()}


@app.post("/ai/resume/analyze")
async def resume_analyze(
    file: UploadFile | None = File(None),
    resume_filename: str | None = Form(None),
    target_role: str = Form("python_developer"),
) -> dict[str, Any]:
    if file is not None and file.filename:
        raw = await file.read()
        valid, safe_or_err = validate_upload_filename(file.filename, len(raw))
        if not valid:
            raise HTTPException(status_code=400, detail=safe_or_err)
        return analyze_resume(filename=safe_or_err, file_bytes=raw, target_role=target_role)
    return analyze_resume(filename=resume_filename or "Milin_Chaware_Resume.pdf", target_role=target_role)


@app.get("/ai/resume/saved")
def resume_saved() -> dict[str, Any]:
    return {"ok": True, "resumes": data_bridge.get_workspace_resumes(), "analyses": get_saved_resume_analyses(), "versions": list_resume_versions()}


@app.post("/ai/resume/tailor")
def resume_tailor(req: ResumeTailorRequest) -> dict[str, Any]:
    _require_flag("AI_RESUME_ENABLED")
    return tailor_resume_to_job(
        resume_filename=req.resume_filename,
        job_description=sanitize_user_input(req.job_description, 15000),
        job_title=sanitize_user_input(req.job_title, 200),
        company=sanitize_user_input(req.company, 200),
        target_role=req.target_role,
    )


@app.get("/ai/resume/versions")
def resume_versions() -> dict[str, Any]:
    return {"ok": True, "versions": list_resume_versions()}


@app.post("/ai/resume/compare")
def resume_compare(req: ResumeCompareRequest) -> dict[str, Any]:
    _require_flag("AI_RESUME_ENABLED")
    return compare_resumes(req.resume_a, req.resume_b, target_role=req.target_role)


@app.get("/ai/resume/versions/{version_id}/export/docx")
def resume_export_docx(version_id: str):
    exported = export_resume_docx(version_id)
    if not exported:
        raise HTTPException(status_code=404, detail="Resume version not found")
    fname, raw_bytes = exported
    return Response(
        content=raw_bytes,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@app.post("/ai/jobs/match")
def jobs_match(req: JobMatchRequest) -> dict[str, Any]:
    _require_flag("AI_MATCHING_ENABLED")
    return match_resume_to_job(
        job_description=sanitize_user_input(req.job_description, 12000),
        job_id=req.job_id,
        job_title=sanitize_user_input(req.job_title, 200),
        company=sanitize_user_input(req.company, 200),
        resume_filename=req.resume_filename,
        resume_text=req.resume_text,
        weights=req.weights,
    )


@app.get("/ai/jobs/filter")
def jobs_filter(
    query: str = "",
    work_mode: str = "all",
    min_score: int = 0,
    skill: str = "",
    bookmarked_only: bool = False,
    limit: int = 25,
) -> dict[str, Any]:
    _require_flag("JOB_DISCOVERY_ENABLED")
    return filter_jobs_advanced(query=query, work_mode=work_mode, min_score=min_score, skill=skill, bookmarked_only=bookmarked_only, limit=limit)


@app.post("/ai/jobs/{job_id}/bookmark")
def jobs_bookmark(job_id: str) -> dict[str, Any]:
    res = toggle_job_bookmark(job_id)
    if not res.get("ok"):
        raise HTTPException(status_code=404, detail=res.get("error"))
    return res


@app.get("/ai/jobs/recommend")
def jobs_recommend(role_track: str = "python_developer", limit: int = 8) -> dict[str, Any]:
    return recommend_top_jobs(role_track=role_track, limit=limit)


@app.post("/ai/jobs/discover-live")
def jobs_discover_live(role_track: str = "python_developer", limit: int = 20, persist: bool = True) -> dict[str, Any]:
    res = fetch_and_ingest_live_jobs(role_track=role_track, limit=limit, persist=persist)
    if res.get("newly_added", 0) > 0:
        try:
            rag_engine.sync_workspace_knowledge(force=False)
        except Exception:
            pass
    return res


@app.get("/ai/recruiters/intelligence")
def recruiters_intelligence(role_track: str = "python_developer", limit: int = 20, ai_summary: bool = True) -> dict[str, Any]:
    return analyze_recruiters(role_track=role_track, limit=limit, include_ai_summary=ai_summary)


@app.post("/ai/email/generate")
def email_generate(req: EmailGenerateRequest) -> dict[str, Any]:
    return generate_personalized_email(
        email_type=req.email_type,
        tone=req.tone,
        role_track=req.role_track,
        recruiter_name=sanitize_user_input(req.recruiter_name, 120),
        recruiter_email=sanitize_user_input(req.recruiter_email, 160),
        company=sanitize_user_input(req.company, 160),
        job_title=sanitize_user_input(req.job_title, 160),
        job_description=sanitize_user_input(req.job_description, 6000),
        extra_instructions=sanitize_user_input(req.extra_instructions, 800),
    )


@app.post("/ai/analytics/insights")
def analytics_insights(req: AnalyticsInsightRequest) -> dict[str, Any]:
    return analyze_campaign_question(sanitize_user_input(req.question, 1000))


@app.get("/ai/agents/status")
def agents_status() -> dict[str, Any]:
    agents = [
        {"id": "ResumeAgent", "role": "Extracts skills, experience & ATS gaps without fabrication"},
        {"id": "JobDiscoveryAgent", "role": "Searches & ranks openings from live jobs database"},
        {"id": "JobMatchingAgent", "role": "Computes semantic + structured job compatibility"},
        {"id": "RecruiterAgent", "role": "Categorizes domains & ranks verified recruiter leads"},
        {"id": "EmailAgent", "role": "Generates editable multi-tone outreach with approval gate"},
        {"id": "CampaignAnalyticsAgent", "role": "Audits outreach metrics, delivery & replies"},
        {"id": "ResearchAgent", "role": "Runs hybrid RAG search with source citations"},
    ]
    return {"ok": True, "agents": agents, "runs": list_agent_runs()}


@app.post("/ai/agents/run")
def agents_run(req: AgentRunRequest) -> dict[str, Any]:
    return run_multi_agent_workflow(
        goal=req.goal,
        role_track=req.role_track,
        resume_filename=req.resume_filename,
    )


@app.post("/ai/agents/{run_id}/decision")
def agents_decision(run_id: str, req: ApprovalDecisionRequest) -> dict[str, Any]:
    res = resolve_human_approval(run_id, req.decision)
    if not res.get("ok"):
        raise HTTPException(status_code=404, detail=res.get("error"))
    return res


@app.post("/ai/interview/questions")
def interview_questions(req: InterviewQuestionsRequest) -> dict[str, Any]:
    _require_flag("AI_INTERVIEW_ENABLED")
    return generate_interview_questions(
        topic=req.topic,
        difficulty=req.difficulty,
        job_description=sanitize_user_input(req.job_description, 5000),
        count=req.count,
    )


@app.post("/ai/interview/evaluate")
def interview_evaluate(req: InterviewEvaluateRequest) -> dict[str, Any]:
    _require_flag("AI_INTERVIEW_ENABLED")
    return evaluate_interview_answer(
        question=sanitize_user_input(req.question, 1000),
        user_answer=sanitize_user_input(req.user_answer, 6000),
        topic=req.topic,
        difficulty=req.difficulty,
        expected_points=req.expected_points,
    )


@app.get("/ai/interview/history")
def interview_history() -> dict[str, Any]:
    return get_interview_history()


@app.get("/ai/workflows")
def workflows_list() -> dict[str, Any]:
    _require_flag("WORKFLOW_BUILDER_ENABLED")
    return get_workflow_blueprint()


@app.post("/ai/workflows/run")
def workflows_run(req: WorkflowRunRequest) -> dict[str, Any]:
    _require_flag("WORKFLOW_BUILDER_ENABLED")
    return execute_visual_workflow(
        role_track=req.role_track,
        resume_filename=req.resume_filename,
        min_match_score=req.min_match_score,
        fetch_live=req.fetch_live,
        enabled_nodes=req.enabled_nodes,
        email_tone=req.email_tone,
    )


@app.post("/ai/workflows/{run_id}/control")
def workflows_control(run_id: str, req: WorkflowControlRequest) -> dict[str, Any]:
    res = control_workflow_run(run_id, req.action)
    if not res.get("ok"):
        raise HTTPException(status_code=404, detail=res.get("error"))
    return res


@app.get("/ai/feature-flags")
def ai_feature_flags() -> dict[str, Any]:
    return {"ok": True, "flags": load_feature_flags()}
