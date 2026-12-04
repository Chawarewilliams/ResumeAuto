# ResumeAuto V9 — Deployment Guide

## 1. Production Readiness Checklist
Before deploying ResumeAuto V9 to a persistent workstation, VM, or container host:
1. Verify Node syntax (`node --check send_emails.js`) and full regression test suite (`npm test` + `pytest`).
2. Ensure `.env` has valid SMTP credentials, desired sending limits (`DAILY_LIMIT`, `HUMAN_JITTER`), and valid LLM provider API keys with active billing/quota (or an active local Ollama server).
3. Restrict `.env`, `sent_log.txt`, and `data/` permissions so private candidate resumes and API keys are never publicly served.
4. Set `NODE_ENV=production` and `NO_BROWSER=true` for headless server execution.

## 2. Deployment Modes

### Mode A: Single-Host Supervised Deployment (VM / Always-On Desktop)
Run `node send_emails.js` under a process manager (such as PM2 on Linux/Windows or a Windows Service / scheduled task):
```powershell
$env:NODE_ENV="production"
$env:NO_BROWSER="true"
$env:DASHBOARD_PORT="3000"
$env:AI_SERVICE_PORT="8001"
node send_emails.js
```
`send_emails.js` automatically detects `ai_service/.venv` and supervises the Uvicorn FastAPI service on `127.0.0.1:8001`, proxying `/api/ai-engine/*` seamlessly through port `3000`.

### Mode B: Decoupled Multi-Worker Deployment
1. **Python AI Service**:
   ```powershell
   cd ai_service
   .\.venv\Scripts\uvicorn.exe main:app --host 127.0.0.1 --port 8001 --workers 2
   ```
   When `:8001` already responds on `/health`, `send_emails.js` skips spawning a duplicate child process and proxies directly to `:8001`.
2. **PostgreSQL + pgvector (Optional Scale-Out)**:
   Execute `PGVECTOR_SCHEMA_SQL` (`GET /ai/rag/pgvector-schema`) on PostgreSQL 15+ to store `rag_documents` and `rag_chunks` with HNSW vector + GIN FTS indexing.

## 3. Reverse Proxy & HTTPS (Recommended for Remote Access)
When exposing port `3000` beyond `localhost`:
- Place Nginx or Caddy in front of `127.0.0.1:3000` with TLS termination.
- Proxy WebSocket upgrade headers (`Upgrade`, `Connection`) for real-time campaign logs.
- Configure firewall rules so port `8001` (FastAPI) remains bound strictly to `127.0.0.1`.
- Set `TRACKING_BASE_URL` to your HTTPS public domain.

## 4. Feature Flag Safe Rollout & Rollback
To disable any V9 subsystem in production without code changes or restarts:
- Update `feature_flags.json` directly or send `POST /api/feature-flags` with `{"WORKFLOW_BUILDER_ENABLED": false}` (or any of the 8 flags).
- Setting all V9 AI flags to `false` leaves 100% of core email outreach, IMAP polling, drip follow-ups, duplicate shield, and CRM tracking running uninterrupted.
