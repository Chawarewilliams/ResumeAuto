# ResumeAuto V9 — API Documentation

## 1. Node.js Core & V9 Bridge Endpoints (`send_emails.js`, Port `3000`)

All legacy 175 Express routes documented in [EXISTING_FEATURES.md](file:///d:/Projects/ResumeAuto/EXISTING_FEATURES.md) remain 100% intact. V9 adds:

| Method | Endpoint | Purpose | Response Highlights |
|---|---|---|---|
| `GET` | `/api/feature-flags` | Read active V9 feature flags (`feature_flags.json` or defaults) | `{ ok: true, flags: { ... } }` |
| `POST` | `/api/feature-flags` | Update one or more feature flags atomically | `{ ok: true, flags: { ... } }` |
| `GET` | `/api/crm/stages` | Retrieve V9 11-stage CRM pipeline + legacy statuses | `{ ok: true, crmStages: [...], allStatuses: [...] }` |
| `ANY` | `/api/ai-engine/*` | Supervised proxy to FastAPI AI service (supports JSON & binary DOCX download streams) | Proxied upstream payload |

---

## 2. FastAPI AI Intelligence Endpoints (`ai_service/main.py`, Port `8001`)

All `/ai/*` endpoints are protected by sliding-window rate limiting (`60 req / 60s` per client) and feature-flag checks (`_require_flag`). Accessed directly on `:8001` or via `/api/ai-engine/*` on `:3000`.

### Health & Feature Flags
- `GET /` — Service identity and active status.
- `GET /health` — Health check used by the Node process supervisor.
- `GET /ai/feature-flags` — Returns server-side flag map synced with root `feature_flags.json`.

### AI Copilot & Multi-Agent Assistant
- `POST /ai/assistant/chat` — Body: `{ message, role_track, resume_filename, session_id, approval_decision? }`. Runs LangGraph orchestrator + RAG grounding.

### Hybrid RAG Knowledge Engine
- `GET /ai/rag/documents` — Lists indexed RAG documents and chunk counts.
- `POST /ai/rag/sync` — Re-indexes workspace resumes, jobs, recruiters, profiles, and templates.
- `POST /ai/rag/upload` — Multipart upload (`.pdf`, `.docx`, `.txt`, `.md`, `.json`, `.csv`, max `10MB`).
- `POST /ai/rag/text` — Ingests raw knowledge text (`{ title, text, source_type, role_track }`).
- `DELETE /ai/rag/documents/{doc_id}` — Removes a document and its chunks/vectors.
- `POST /ai/rag/query` — Body: `{ query, top_k, role_track? }`. Returns ranked citations.
- `GET /ai/rag/logs` — Returns recent retrieval logs.
- `GET /ai/rag/pgvector-schema` — Exports `PGVECTOR_SCHEMA_SQL`.

### LLM Providers & Telemetry
- `GET /ai/providers` — Lists supported providers, models, and masked key status (`sk-...`).
- `POST /ai/providers` — Updates active provider, chat/embedding model, temperature, and budgets.
- `GET /ai/telemetry` — Token usage, latency, estimated costs, and provider error counters.

### AI Resume Studio
- `POST /ai/resume/analyze` — Extracts skills, ATS compatibility, gaps, and summary for a workspace resume or uploaded text.
- `GET /ai/resume/saved` — Lists previously parsed resume analyses (`data/parsed_resumes.json`).
- `POST /ai/resume/tailor` — Non-destructive tailoring for a specific job/JD; creates a versioned record (`data/resume_versions.json`).
- `GET /ai/resume/versions` — Lists saved resume versions.
- `POST /ai/resume/compare` — Body: `{ version_a, version_b }`. Returns skill/keyword diffs.
- `GET /ai/resume/versions/{version_id}/export/docx` — Streams generated `.docx` file bytes.

### Smart Job Discovery & Weighted Matching
- `POST /ai/jobs/match` — Body: `{ job_id?, job_description?, resume_filename, weights? }`. Returns match score breakdown, missing skills, and `recommended_learning_topics`.
- `GET /ai/jobs/filter` — Multi-criteria filtering (`q`, `location`, `work_mode`, `min_exp`, `max_exp`, `tech`, `company`, `min_score`, `bookmarked_only`, `limit`).
- `POST /ai/jobs/{job_id}/bookmark` — Toggles bookmark state on a job record.
- `GET /ai/jobs/recommend` — Recommends top-ranked jobs for a `role_track`.
- `POST /ai/jobs/discover-live` — Fetches permitted public job listings and ingests unique opportunities.

### Recruiter Intelligence, Email AI & Analytics
- `GET /ai/recruiters/intelligence` — Categorizes and scores existing verified recruiter leads.
- `POST /ai/email/generate` — Generates editable personalized email drafts (never auto-sends).
- `POST /ai/analytics/insights` — Generates data-backed pipeline insights from live metrics.

### LangGraph Agents, Interview Studio & Visual Workflows
- `GET /ai/agents/status` — Agent states and recent execution runs.
- `POST /ai/agents/run` — Triggers targeted agent pipeline run.
- `POST /ai/agents/{run_id}/decision` — Approves or rejects a pending human approval checkpoint.
- `POST /ai/interview/questions` — Body: `{ topic, difficulty, job_id?, count? }`.
- `POST /ai/interview/evaluate` — Evaluates candidate text/voice transcript answer and logs performance.
- `GET /ai/interview/history` — Returns historical interview practice sessions.
- `GET /ai/workflows` — Returns 8-node visual workflow blueprint + recent runs.
- `POST /ai/workflows/run` — Executes visual workflow with optional `min_match_score` threshold; pauses at `USER_APPROVAL`.
- `POST /ai/workflows/{run_id}/control` — Controls a run (`action`: `approve`, `reject`, `pause`, `resume`, `retry`).
