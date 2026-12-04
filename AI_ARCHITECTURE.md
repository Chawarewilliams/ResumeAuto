# ResumeAuto V9 — AI Architecture

## 1. Multi-Provider LLM Router (`ai_service/llm_service.py`)

`LLMService` abstracts chat completion and vector embedding generation across five providers defined in `PROVIDER_CATALOG`:

| Provider ID | Default Chat Model | Default Embedding Model | Key Source (`.env`) |
|---|---|---|---|
| `openai` | `gpt-4o-mini` | `text-embedding-3-small` | `OPENAI_API_KEY` (or `sk-*` key fallback) |
| `gemini` | `gemini-2.0-flash` | `text-embedding-004` | `GEMINI_API_KEY` |
| `anthropic` | `claude-3-5-haiku-latest` | `local_hash` fallback | `ANTHROPIC_API_KEY` |
| `azure_openai` | `gpt-4o-mini` | `text-embedding-3-small` | `AZURE_OPENAI_API_KEY` |
| `ollama` | `llama3.1:8b` | `nomic-embed-text` | Local Ollama endpoint |

### Resilient Fallback Strategy
If an active provider returns HTTP errors (for example, `HTTP 429` quota exhaustion), `401`/`403`, or network timeouts, every AI capability degrades gracefully to **deterministic grounded synthesis** backed by local RAG retrieval and live workspace metrics — explicitly informing the user rather than failing or fabricating data.

## 2. LangGraph Multi-Agent Orchestrator (`ai_service/agents_graph.py`)

Stateful agent orchestration built with `langgraph.graph.StateGraph`, `MemorySaver` checkpoints, and 7 LangChain `@tool` bindings:
- `tool_analyze_resume`
- `tool_discover_jobs`
- `tool_match_job`
- `tool_analyze_recruiters`
- `tool_draft_email`
- `tool_campaign_analytics`
- `tool_research_rag`

### `RecruitmentAgentState`
Tracks `run_id`, `goal`, `history`, `role_track`, `resume_filename`, `selected_agents`, `agent_outputs`, `logs`, `sources`, `pending_approval`, `approval_status`, and `final_response`. Tool execution runs through `_with_retry(..., retries=2)` for resilience.

## 3. Domain AI Services (`ai_service/services/`)

1. **`resume_ai.py` (Resume Studio)**:
   - Parses PDF/DOCX/text resumes, stores parsed records (`data/parsed_resumes.json`), generates tailored suggestions (`tailor_resume_to_job`) without inventing history or overwriting source PDFs, saves snapshots (`data/resume_versions.json`), compares versions (`compare_resumes`), and exports Word documents (`export_resume_docx` via `python-docx`).
2. **`matching_ai.py` (Configurable Job Matching)**:
   - Blends semantic similarity + structured skill overlap using configurable `weights` (skill, experience, semantic/role alignment) and emits missing-skill alerts plus `recommended_learning_topics` without presenting scores as hiring guarantees.
3. **`job_discovery_ai.py` (Smart Discovery)**:
   - Fetches permitted public job feeds, normalizes records into `jobs.json`, detects duplicates, and supports advanced filtering (`GET /ai/jobs/filter`) and bookmarks.
4. **`recruiter_ai.py` & `email_ai.py` (Outreach Intelligence)**:
   - Categorizes verified recruiters (never synthesizing unverified emails) and generates editable role/tone-aware drafts requiring explicit human approval.
5. **`interview_ai.py` (Interview Studio)**:
   - Generates topic-tagged questions (`python`, `django_fastapi`, `sql`, `genai_rag_llm`, `system_design`) across `beginner`, `intermediate`, and `advanced` levels, evaluates candidate answers with gap feedback, and persists practice history in `data/interview_practice.json`.
6. **`workflow_ai.py` (Visual Workflow Engine)**:
   - Implements the 8-node workflow pipeline (`DEFAULT_WORKFLOW_NODES`) with conditional `min_match_score` gating, `USER_APPROVAL` human pause state, execution logs, and pause/resume/retry controls (`data/workflow_runs.json`).
7. **`analytics_ai.py`**:
   - Computes real pipeline metrics from live files (`jobs.json`, `recruiters.json`, `sent_log.txt`) and pairs them with AI-generated recommendations.

## 4. Telemetry & Cost Governance
Every chat/embedding request updates `data/ai_telemetry.json` with token counts, per-model cost estimation (`pricing_per_1k`), latency, and error diagnostics (`GET /ai/telemetry`).
