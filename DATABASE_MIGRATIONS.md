# ResumeAuto V9 — Data Store & Backward-Compatible Migrations

ResumeAuto preserves 100% compatibility with existing JSON/TXT storage while storing V9 AI artifacts in additive files inside `data/` and root `feature_flags.json`. **No existing field or record structure was removed or destructively rewritten.**

## 1. Existing Root Data Stores (Unchanged / Additive Only)
- `candidate_profile.json` — Candidate identity, skills, target tracks.
- `jobs.json` — Job tracker records. Legacy `status` / `application_status` values (`NEW`, `MATCHED`, `REVIEW`, `READY_TO_CONTACT`, `CONTACTED`, `APPLIED`, `REPLIED`, `INTERVIEW`, `REJECTED`, `CLOSED`, `SKIPPED`) remain fully valid; V9 adds optional compatibility with `CRM_PIPELINE_STAGES` (`SAVED`, `ASSESSMENT`, `HR_INTERVIEW`, `TECHNICAL_INTERVIEW`, `MANAGER_ROUND`, `FINAL_ROUND`, `OFFER`, `SELECTED`, `WITHDRAWN`) and optional `bookmarked` boolean.
- `recruiters.json` — Recruiter directory; untouched schema.
- `role_sections.json`, `templates.json`, `sent_log.txt`, `progress.json`, `activity_log.json`, `suppression_list.json`, `blocked_domains.json`, `interviews.json`, `settings.json` — Completely preserved.
- `feature_flags.json` *(new, optional)* — Stores the 8 V9 boolean toggles. Defaults all flags to `true` when absent.

## 2. Additive AI Persistence Store (`data/`)

All V9 Python AI persistence files live strictly under `d:\Projects\ResumeAuto\data\`:

| File | Schema Summary | Purpose |
|---|---|---|
| `data/rag_store.db` | SQLite tables + FTS5 index + dense float vector storage | Persistent hybrid RAG document chunks & embeddings |
| `data/ai_settings.json` | `{ active_provider, model, embedding_provider, embedding_model, temperature, max_tokens, ... }` | Runtime LLM configuration |
| `data/ai_telemetry.json` | Request counts, token counters, latency, cost estimates | Observability & cost tracking |
| `data/parsed_resumes.json` | Parsed resume JSON snapshots keyed by filename | Resume Studio analysis cache |
| `data/resume_versions.json` | List of tailored non-destructive snapshots (`version_id`, `role_track`, `job_id`, tailored summary & bullet diffs) | Resume Studio version history & DOCX export |
| `data/interview_practice.json` | Session list (`topic`, `difficulty`, `question`, `answer`, `score`, `feedback`, `gaps`) | Interview Studio progress tracking |
| `data/workflow_runs.json` | Run list (`run_id`, `status`, `current_node`, `logs`, `approval_pending`, `config`) | Visual Workflow Builder execution & pause/resume history |
| `data/agent_runs.json` | LangGraph agent trace records | AI Copilot execution logs |

## 3. PostgreSQL + pgvector Migration Script

For production scaling beyond local SQLite (`data/rag_store.db`), `ai_service/rag_engine.py` includes `PGVECTOR_SCHEMA_SQL` (`GET /ai/rag/pgvector-schema`):
```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS rag_documents (...);
CREATE TABLE IF NOT EXISTS rag_chunks (
    ...,
    embedding vector(1536),
    tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED
);
CREATE INDEX IF NOT EXISTS idx_rag_chunks_vec ON rag_chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_rag_chunks_tsv ON rag_chunks USING gin (tsv);
```
Migration strategy: apply the SQL schema against a PostgreSQL 15+ database with `pgvector`, then replay workspace indexing (`POST /ai/rag/sync`) against the target store.
