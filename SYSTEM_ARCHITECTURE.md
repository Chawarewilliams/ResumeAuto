# ResumeAuto V9 — System Architecture

## 1. High-Level Topology

ResumeAuto uses a dual-service local/cloud architecture paired with a single-page command dashboard (`index.html`), preserving legacy zero-database portability while adding Python AI orchestration:

```
┌──────────────────────────────────────────────────────────────────────┐
│                   Browser UI (index.html, React-free SPA)            │
│  Dashboard | Jobs CRM | Inbox | Campaigns | AI Copilot/Studio | ... │
└─────────────────────────────────┬────────────────────────────────────┘
                                  │ HTTP + WebSocket (Port 3000)
┌─────────────────────────────────▼────────────────────────────────────┐
│               Node.js / Express 5 Core Server (send_emails.js)       │
│  • Auth / Safety / Duplicate Shield (engine/*)                       │
│  • SMTP Multi-Account Sender & Drip Engine (nodemailer)              │
│  • IMAP Live Recruiter Reply Listener (imap + mailparser)            │
│  • Feature Flags & 11-Stage CRM Contracts (/api/feature-flags, etc.) │
│  • Supervisor + Reverse Proxy (/api/ai-engine -> 127.0.0.1:8001)     │
└──────┬───────────────────────────────────────────────┬───────────────┘
       │ JSON/TXT/PDF File Store                       │ HTTP Proxy (binary + JSON)
┌──────▼──────────────────────────┐    ┌───────────────▼────────────────────┐
│   Workspace Data Files          │    │ FastAPI AI Intelligence Service    │
│ • jobs.json, recruiters.json    │    │ (ai_service/main.py, Port 8001)    │
│ • candidate_profile.json        │◄───┤ • data_bridge.py (mtime cached)    │
│ • role_sections.json            │    │ • rag_engine.py (SQLite+FTS5/Vec)  │
│ • templates.json, sent_log.txt  │    │ • agents_graph.py (LangGraph)      │
│ • feature_flags.json            │    │ • llm_service.py (5 providers)     │
└─────────────────────────────────┘    │ • services/* (Resume/Match/Int/WF) │
                                       └───────────────┬────────────────────┘
                                                       │
                                       ┌───────────────▼────────────────────┐
                                       │ External / Local LLM Providers     │
                                       │ OpenAI | Gemini | Claude | Azure   │
                                       │ | Ollama (local) | Grounded Fallback│
                                       └────────────────────────────────────┘
```

## 2. Process Supervision
- `send_emails.js` launches and supervises the Python FastAPI process via `ensureAiServiceRunning()` (`d:\Projects\ResumeAuto\ai_service\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8001`) whenever `NODE_ENV !== "test"`.
- `/api/ai-engine/*` forwards JSON requests and streams binary `.docx` exports (`Content-Disposition` / `wordprocessingml`) directly to the browser without buffering corruption.

## 3. Core Directory Layout
- Root Node application: `send_emails.js`, `package.json` (`resumeauto@10.0.0`)
- Modular Node engines (`engine/`): safety, duplicate shield, job CRM (`jobModel.js`), feature flags (`featureFlags.js`), email warmup, spintax, drip sequences, IMAP sync, role sections.
- Python AI service (`ai_service/`): managed via `uv` + `pyproject.toml`, Python 3.14 `.venv`.
- Persistent AI & RAG artifacts (`data/`): `rag_store.db`, `ai_settings.json`, `ai_telemetry.json`, `parsed_resumes.json`, `resume_versions.json`, `interview_practice.json`, `workflow_runs.json`, `agent_runs.json`.

## 4. Security & Reliability Guardrails
- **Rate Limiting**: `SimpleRateLimiter(max_requests=60, window_seconds=60)` enforced by FastAPI middleware on `/ai/*`.
- **Upload Validation**: Extension whitelist (`ALLOWED_UPLOAD_EXTENSIONS`) and `MAX_UPLOAD_BYTES = 10MB`.
- **Prompt Injection Defense**: Pattern scanning (`INJECTION_PATTERNS` in `ai_service/config.py`) across uploaded RAG documents and chat inputs.
- **No Unapproved Automated Sending**: AI email drafts and visual workflows pause at an explicit `USER_APPROVAL` checkpoint before loading or triggering outreach.
- **No Secret Leakage**: `.env` provider keys remain strictly server-side; `mask_secret()` redacts keys in API responses.
