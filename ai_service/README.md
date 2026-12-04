# ResumeAuto AI Intelligence Engine (`ai_service`)

Modular FastAPI + LangChain + LangGraph microservice integrated directly into ResumeAuto (`send_emails.js` & `index.html`) and its live workspace records (`jobs.json`, `recruiters.json`, `candidate_profile.json`, `role_sections.json`, `sent_log.txt`, and `.pdf` resumes).

## Architecture

- **LLM Service (`llm_service.py`)**: Centralized provider router supporting **OpenAI**, **Google Gemini**, **Anthropic Claude**, **Azure OpenAI**, and **Ollama**, with token budgets, latency telemetry, USD cost tracking, and API key masking.
- **Hybrid RAG Engine (`rag_engine.py`)**: Document extraction (`pypdf`, `python-docx`, text) → cleaning → overlapping sentence-aware chunking → dense embeddings (`text-embedding-3-small` / `text-embedding-004` / deterministic 384-d fallback) → SQLite Vector + FTS5 BM25 store (`data/rag_store.db`) → metadata filtering + hybrid reranking → source-grounded Q&A (`[Source N]` citations) + exportable PostgreSQL `pgvector` schema (`GET /ai/rag/pgvector-schema`).
- **Domain AI Services (`services/`)**:
  - `resume_ai.py`: Grounded structured resume extraction, ATS quality score, and skill-gap analysis.
  - `matching_ai.py`: Semantic embedding + structured skill/experience matching with non-probability disclaimer.
  - `recruiter_ai.py`: Categorization, domain intelligence, and ranking over verified `recruiters.json` leads.
  - `email_ai.py`: Multi-type (`cold_outreach`, `job_application`, `referral_request`, `follow_up`, `linkedin_note`, `recruiter_intro`), multi-tone editable email generator requiring human approval.
  - `analytics_ai.py`: Deterministic metrics computation paired with grounded LLM recommendations.
- **LangGraph 7-Agent Orchestrator (`agents_graph.py`)**: Coordinates `ResumeAgent`, `JobDiscoveryAgent`, `JobMatchingAgent`, `RecruiterAgent`, `EmailAgent`, `CampaignAnalyticsAgent`, and `ResearchAgent` with retries, audit logging (`data/agent_runs.json`), and human-approval checkpoints.

## Setup & Standalone Execution

```bash
cd ai_service
uv sync
.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8001
```

When starting ResumeAuto normally (`npm start`), `send_emails.js` automatically launches the FastAPI AI engine on port `8001` and proxies `/api/ai-engine/*`.

## Tests

```bash
d:\Projects\ResumeAuto\ai_service\.venv\Scripts\python.exe -m pytest d:\Projects\ResumeAuto\ai_service\tests\test_ai_engine.py -v
```
