# ResumeAuto V9 — New & Upgraded Features

This document catalogs every V9 capability added to **ResumeAuto** using the strict additive architecture (**0 legacy features removed**; see [EXISTING_FEATURES.md](file:///d:/Projects/ResumeAuto/EXISTING_FEATURES.md)).

## 1. Feature Flags & Modular Control (`engine/featureFlags.js`, `ai_service/config.py`)
- Persistent toggle store in `feature_flags.json` (defaults all flags to `true` when absent).
- Supported flags:
  - `AI_COPILOT_ENABLED`
  - `RAG_ENABLED`
  - `JOB_DISCOVERY_ENABLED`
  - `AI_RESUME_ENABLED`
  - `AI_MATCHING_ENABLED`
  - `AI_INTERVIEW_ENABLED`
  - `WORKFLOW_BUILDER_ENABLED`
  - `ADVANCED_ANALYTICS_ENABLED`
- Live toggles exposed via `GET /api/feature-flags`, `POST /api/feature-flags`, `GET /ai/feature-flags`, and in the UI under `#ai-sub-providers`.

## 2. 11-Stage CRM Pipeline Compatibility (`engine/jobModel.js`, `index.html`)
- Added `CRM_PIPELINE_STAGES` (`SAVED`, `APPLIED`, `ASSESSMENT`, `HR_INTERVIEW`, `TECHNICAL_INTERVIEW`, `MANAGER_ROUND`, `FINAL_ROUND`, `OFFER`, `REJECTED`, `SELECTED`, `WITHDRAWN`) alongside all legacy `APPLICATION_STATUSES` (`NEW`, `MATCHED`, `REVIEW`, `READY_TO_CONTACT`, `CONTACTED`, `APPLIED`, `REPLIED`, `INTERVIEW`, `REJECTED`, `CLOSED`, `SKIPPED`).
- Added `GET /api/crm/stages` and expanded `#jobs-status-filter`, the Jobs row inline status dropdown, and `#aj-status` without breaking existing filters or records.

## 3. Central AI Career Copilot & LangGraph Orchestrator (`ai_service/agents_graph.py`)
- Natural conversational answers grounded in live `jobs.json`, `recruiters.json`, `sent_log.txt`, `candidate_profile.json`, `role_sections.json`, `templates.json`, and workspace resumes.
- 7 LangChain `@tool` tools + LangGraph `StateGraph` (`MemorySaver` checkpointing, retry wrapper `_with_retry`, human approval checkpoints).
- Prompt injection detection (`detect_prompt_injection`) and query sanitization (`sanitize_user_input`).

## 4. Hybrid Persistent RAG Knowledge Engine (`ai_service/rag_engine.py`)
- Multi-format extraction (`.pdf`, `.docx`, `.txt`, `.md`, `.json`, `.csv`) with paragraph-aware overlapping chunking (`chunk_size=850`, `overlap=140`).
- Dual SQLite storage (`data/rag_store.db`): dense vector embeddings + FTS5 full-text search with cross-signal reranking and grounded citations.
- PostgreSQL + `pgvector` schema export (`GET /ai/rag/pgvector-schema`).

## 5. AI Resume Studio Upgrades (`ai_service/services/resume_ai.py`)
- Non-destructive resume parsing (`POST /ai/resume/analyze`) and saved parse history (`GET /ai/resume/saved`).
- **Job-Specific Tailoring (`POST /ai/resume/tailor`)**: Generates non-destructive tailored summary/section suggestions without modifying source PDFs or fabricating skills/experience.
- **Version History & Diff (`GET /ai/resume/versions`, `POST /ai/resume/compare`)**: Compare resume profiles/versions side by side.
- **DOCX Export (`GET /ai/resume/versions/{version_id}/export/docx`)**: Generates downloadable `.docx` bytes streamed cleanly through `/api/ai-engine` binary forwarding.

## 6. Smart Job Discovery & Weighted Matching (`ai_service/services/matching_ai.py`, `job_discovery_ai.py`)
- Configurable matching weights (`weights` parameter in `POST /ai/jobs/match`), transparent skill overlaps, missing skills, and `recommended_learning_topics`.
- Advanced multi-parameter filtering (`GET /ai/jobs/filter`) and job bookmarking (`POST /ai/jobs/{job_id}/bookmark`).
- Live job discovery ingestion (`POST /ai/jobs/discover-live`) via authorized public APIs.

## 7. AI Interview Studio (`ai_service/services/interview_ai.py`)
- Structured question generation (`POST /ai/interview/questions`) across domains (`python`, `django_fastapi`, `sql`, `genai_rag_llm`, `system_design`) and difficulty tiers (`beginner`, `intermediate`, `advanced`).
- Answer evaluation, gap feedback, and persistent practice history (`POST /ai/interview/evaluate`, `GET /ai/interview/history`), plus optional browser `SpeechRecognition` voice input in `#panel-ai` -> `ai-st-interview`.

## 8. Visual AI Workflow Builder (`ai_service/services/workflow_ai.py`)
- 8-node visual recruitment pipeline (`JOB_DISCOVERY` -> `JD_ANALYSIS` -> `RESUME_MATCHING` -> `RECRUITER_DISCOVERY` -> `EMAIL_GENERATION` -> `USER_APPROVAL` -> `OUTREACH_CAMPAIGN` -> `FOLLOWUP_TRACKING`).
- Configurable `min_match_score` conditional branching, explicit human approval gate before outreach, execution logs, and pause/resume/retry controls (`GET /ai/workflows`, `POST /ai/workflows/run`, `POST /ai/workflows/{run_id}/control`).

## 9. Multi-Provider LLM Router, Cost Telemetry & Rate Limiting (`ai_service/llm_service.py`, `ai_service/main.py`)
- Supports OpenAI, Google Gemini, Anthropic Claude, Azure OpenAI, and Ollama (local) with server-side `.env` keys (never exposed to clients).
- Sliding-window rate limiter (`AI_RATE_LIMITER = SimpleRateLimiter(max_requests=60, window_seconds=60)`) mounted on `/ai/*`.
- Automatic grounded fallback whenever external LLM APIs return quota/connectivity errors (e.g., `HTTP 429`).
