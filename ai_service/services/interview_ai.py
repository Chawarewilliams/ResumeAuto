"""
Phase 11: AI Interview Studio Service.
Generates tailored technical questions across Python, Django/FastAPI, SQL, Data Analytics,
ML, GenAI/RAG/LLM, System Design, or custom Job Descriptions across 3 difficulty tiers,
evaluates candidate answers, and tracks performance history.
"""
from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timezone
from typing import Any

from config import INTERVIEW_PRACTICE_PATH
from llm_service import llm_service

CURATED_BANK: dict[str, dict[str, list[dict[str, Any]]]] = {
    "python": {
        "beginner": [
            {
                "question": "Explain the difference between a Python list, tuple, and set, including time complexity for membership checks.",
                "key_points": ["mutable vs immutable", "hash table O(1) lookup in set", "O(n) scan in list"],
                "sample_answer": "A list is an ordered, mutable dynamic array good for indexing and ordered sequences, while a tuple is ordered and immutable—making it hashable if its elements are immutable and safe for fixed records or dict keys. A set is an unordered collection of unique hashable elements backed by a hash table. Membership checks (`x in container`) take O(n) linear scan on lists and tuples, whereas sets provide average O(1) lookup due to hashing.",
            },
            {
                "question": "How do decorators work in Python and when would you use @functools.wraps?",
                "key_points": ["higher-order wrapper function", "preserves __name__ and docstring", "auth/logging/caching"],
                "sample_answer": "A decorator is a higher-order function that takes a callable and returns a wrapped callable to add cross-cutting behavior such as authentication, logging, timing, or caching without changing the target function's body. `@functools.wraps(func)` copies metadata (`__name__`, `__doc__`, `__annotations__`, and `__wrapped__`) from the original function to the wrapper, which prevents FastAPI/Pytest/introspection tools from breaking.",
            },
        ],
        "intermediate": [
            {
                "question": "Explain Python's GIL, when multiprocessing outperforms threading, and how asyncio fits I/O-bound APIs.",
                "key_points": ["single bytecode thread lock", "CPU-bound -> multiprocessing", "I/O-bound -> asyncio event loop"],
                "sample_answer": "The Global Interpreter Lock (GIL) ensures only one OS thread executes CPython bytecode at a time per process, protecting reference counts. For CPU-bound workloads (heavy math, parsing, ML preprocessing), `multiprocessing` bypasses the GIL using separate memory processes across CPU cores. For I/O-bound APIs waiting on Postgres, Redis, or external HTTP calls, `asyncio` yields control on `await` inside a single lightweight event loop to handle thousands of concurrent sockets with minimal overhead.",
            },
            {
                "question": "How do generators and yield save memory in large data pipelines compared to returning lists?",
                "key_points": ["lazy evaluation", "O(1) iterator state", "streaming chunks"],
                "sample_answer": "Returning a list materializes every item in RAM before the caller processes the first record, causing O(n) peak memory usage. A generator function using `yield` computes items lazily one at a time and suspends its stack frame between iterations, holding O(1) memory overhead regardless of dataset size—ideal for streaming CSV/JSON logs or batched ETL records.",
            },
        ],
        "advanced": [
            {
                "question": "Design a thread-safe rate limiter or connection pool in Python handling burst traffic without memory leaks.",
                "key_points": ["token bucket or sliding window", "threading.Lock / asyncio.Semaphore", "TTL cleanup"],
                "sample_answer": "Use a sliding-window timestamp deque or token bucket per client key guarded by `threading.Lock` (or `asyncio.Lock` for async loops) so quota checks and increments are atomic. Bound concurrency with `asyncio.Semaphore`, cap per-key state with an LRU/TTL eviction sweep so inactive client keys do not leak memory over time, and in multi-worker deployments back the bucket with Redis Lua scripts for cluster-wide atomicity.",
            },
        ],
    },
    "django_fastapi": {
        "beginner": [
            {
                "question": "Compare Django ORM vs raw SQL and explain what select_related vs prefetch_related prevents.",
                "key_points": ["N+1 query problem", "SQL JOIN vs separate IN query", "queryset evaluation"],
                "sample_answer": "Django ORM provides safe parameterized query construction, migrations, and model mapping, while raw SQL excels for complex analytical window queries or custom tuning. Both `select_related` and `prefetch_related` prevent the N+1 query problem when accessing related objects in loops: `select_related` executes a single SQL `INNER/LEFT JOIN` for ForeignKey/OneToOne relationships, while `prefetch_related` runs a second `WHERE id IN (...)` query for ManyToMany/reverse relations and joins in Python.",
            },
        ],
        "intermediate": [
            {
                "question": "Compare FastAPI async endpoints with Pydantic validation against Django REST Framework serializers under high concurrency.",
                "key_points": ["ASGI non-blocking I/O", "type-hint validation", "DRF batteries-included ORM/admin"],
                "sample_answer": "FastAPI runs natively on ASGI (`uvicorn`) with async endpoints (`async def`), letting a single worker multiplex thousands of concurrent I/O-bound DB/HTTP calls without blocking threads, while Pydantic v2 validates payloads in Rust at much lower per-request CPU cost than DRF serializers. Django REST Framework runs primarily sync-first (though Django adds partial async views) and excels when you want tightly integrated Django ORM, Admin, Permissions, and ModelViewSet CRUD rapidly; under high I/O concurrency microservices, FastAPI yields higher throughput and lower p95 latency.",
            },
            {
                "question": "How do you safely execute long-running background jobs triggered by an API request using Celery and Redis?",
                "key_points": ["broker + worker decoupling", "idempotency & retries", "dead-letter / status polling"],
                "sample_answer": "Accept the HTTP request quickly, persist an initial job record (`PENDING`) with an idempotency key in the database, enqueue the task ID onto Redis (`task.delay(...)`), and immediately return HTTP `202 Accepted` with a status endpoint. Configure Celery workers with exponential backoff retries for transient network errors, `acks_late=True` so crashes don't drop uncompleted tasks, idempotent database writes so duplicate retries stay safe, and dead-letter alerting for permanent failures.",
            },
        ],
        "advanced": [
            {
                "question": "How would you debug and eliminate p99 API latency spikes caused by PostgreSQL lock contention and uncached N+1 endpoints?",
                "key_points": ["EXPLAIN ANALYZE", "connection pooling / pgBouncer", "Redis read-through invalidation", "index design"],
                "sample_answer": "First inspect slow query logs, `pg_stat_activity`, and `EXPLAIN (ANALYZE, BUFFERS)` to identify blocking row locks and full table scans, plus enable ORM query profiling in staging to catch N+1 loops (`select_related` / batched `IN`). Reduce connection churn with PgBouncer transaction pooling, shorten transaction boundaries so long HTTP calls never hold DB locks, add selective composite indexes (`CONCURRENTLY`), and cache hot read-heavy aggregates in Redis with explicit key invalidation on writes.",
            },
        ],
    },
    "sql": {
        "beginner": [
            {
                "question": "Explain INNER JOIN vs LEFT JOIN vs FULL OUTER JOIN with a practical example involving candidates and applications.",
                "key_points": ["matching rows only vs preserving left table", "NULL handling"],
                "sample_answer": "`INNER JOIN` returns only rows where `candidate_id` matches in both `candidates` and `applications`. `LEFT JOIN` returns every candidate—even those who haven't submitted an application yet—filling application columns with `NULL` (useful to find unapplied candidates via `WHERE a.id IS NULL`). `FULL OUTER JOIN` preserves unmatched rows from both sides.",
            },
        ],
        "intermediate": [
            {
                "question": "Write or explain how to find the top 3 highest-scoring matched jobs per company using window functions.",
                "key_points": ["ROW_NUMBER() or DENSE_RANK()", "PARTITION BY company ORDER BY score DESC"],
                "sample_answer": "Wrap a window function inside a CTE: `WITH ranked AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY company ORDER BY match_score DESC, created_at DESC) AS rn FROM jobs) SELECT * FROM ranked WHERE rn <= 3;`. `PARTITION BY company` restarts numbering for each company, `ROW_NUMBER()` guarantees strictly up to 3 rows per company (whereas `DENSE_RANK()` keeps all tied scores within top 3).",
            },
        ],
        "advanced": [
            {
                "question": "When does a composite B-tree index help a WHERE + ORDER BY query vs fail due to leading-column selectivity?",
                "key_points": ["leftmost prefix rule", "covering index / INCLUDE", "cardinality"],
                "sample_answer": "A composite B-tree index `(status, match_score DESC)` follows the leftmost prefix rule: filtering on `status = 'APPLIED'` aligns rows physically sorted by `match_score`, satisfying both filter and `ORDER BY` without a separate sort step. It fails or degrades when queries omit the leading column `status`, use a range predicate before the sort column (`status != 'SKIPPED'`), or when `status` has very low selectivity while returning most of the table so Postgres chooses a Sequential Scan instead.",
            },
        ],
    },
    "genai_rag_llm": {
        "beginner": [
            {
                "question": "What problem does Retrieval-Augmented Generation (RAG) solve compared to relying solely on an LLM's parametric memory?",
                "key_points": ["freshness", "private data grounding", "hallucination reduction with citations"],
                "sample_answer": "An LLM's weights freeze at training cutoff and contain no private workspace data like your current resume, recruiter notes, or newly posted jobs. RAG retrieves relevant snippets from live external documents at query time and injects them into the prompt context, delivering up-to-date answers, private domain accuracy, verifiable source citations, and sharply fewer hallucinations.",
            },
        ],
        "intermediate": [
            {
                "question": "Why is hybrid retrieval (vector similarity + BM25 keyword search) followed by reranking superior to naive cosine similarity alone?",
                "key_points": ["exact technical acronyms/IDs via BM25", "semantic synonyms via embeddings", "precision rerank"],
                "sample_answer": "Dense vector embeddings capture semantic synonyms (e.g., 'backend APIs' matching 'FastAPI services') but often miss exact identifiers like error codes, job IDs, or niche tool names. BM25/FTS5 excels at exact lexical matches; combining both via Reciprocal Rank Fusion or weighted score blending recovers high recall, and a final reranking pass promotes the most contextually exact chunks into the LLM's tight token window.",
            },
            {
                "question": "How does LangGraph differ from linear LangChain chains when building multi-agent workflows?",
                "key_points": ["cyclic state graphs", "conditional branching", "checkpoint persistence & human-in-the-loop"],
                "sample_answer": "Linear chains execute steps sequentially from start to finish with limited branching. LangGraph models workflows as stateful cyclic graphs (`StateGraph`) where agents read/update shared typed state, loop conditionally for retries or tool reflection, persist checkpoints (`MemorySaver`/Postgres) across turns, and pause cleanly at Human-in-the-Loop approval nodes before resuming side-effect actions like sending emails.",
            },
        ],
        "advanced": [
            {
                "question": "Design a production RAG pipeline with prompt-injection defense, chunking strategy, latency budget, and groundedness evaluation.",
                "key_points": ["context isolation & sanitization", "chunk overlap", "faithfulness/recall metrics", "caching"],
                "sample_answer": "Split documents with sentence/paragraph-aware overlapping chunking (e.g., 850 chars with 140-char overlap) plus metadata tags (`doc_id`, `role_track`). Defend against indirect prompt injection by scanning/quarantining untrusted uploads, wrapping retrieved text in strict data-only delimiters, and never trusting instructions inside retrieved chunks over system rules. Enforce p95 latency via embedding caching and two-stage hybrid retrieval + fast rerank, and continuously evaluate context recall and answer faithfulness against golden Q&A pairs.",
            },
        ],
    },
    "system_design": {
        "beginner": [
            {
                "question": "Explain horizontal scaling behind a load balancer and why stateless API servers make scaling easier.",
                "key_points": ["externalize session/cache to Redis", "health checks"],
                "sample_answer": "Horizontal scaling adds more server instances behind a load balancer rather than upgrading a single machine's CPU/RAM. Keeping API servers stateless—storing sessions, caches, and queues in shared external stores like Redis and PostgreSQL—lets the load balancer route any user request to any healthy instance seamlessly during traffic spikes or zero-downtime rolling deploys.",
            },
        ],
        "intermediate": [
            {
                "question": "Design a scalable bulk email outreach scheduler handling 50k leads/day with duplicate prevention, cooldown windows, and DNS MX checks.",
                "key_points": ["idempotency keys", "distributed queues", "rate limiting per SMTP domain", "audit log"],
                "sample_answer": "Partition leads into durable queue jobs keyed by normalized `(recipient_email)` idempotency locks so concurrent workers can never double-send. Before enqueueing, verify DNS MX records, suppression lists, and a 14-day domain cooldown index; dispatch through per-sender token buckets respecting SMTP daily quotas and human-like jitter, and write every send/bounce/unsubscribe event atomically to an append-only audit log.",
            },
        ],
        "advanced": [
            {
                "question": "Architect a multi-tenant AI career platform separating Postgres + pgvector storage, async Celery ingestion workers, and provider failover.",
                "key_points": ["tenant isolation / RLS", "circuit breaker across LLM providers", "dead-letter retries", "observability"],
                "sample_answer": "Use FastAPI stateless web workers with tenant-scoped auth enforcing PostgreSQL Row-Level Security (`RLS`) across relational records and `pgvector` HNSW indexes. Offload PDF/DOCX parsing and batch embedding generation to Celery workers backed by Redis with dead-letter queues. Wrap multi-provider LLM calls (OpenAI/Gemini/Claude/Ollama) in a circuit breaker that fails over automatically on `HTTP 429`/5xx or falls back to local deterministic RAG synthesis while recording latency, token usage, and per-tenant cost telemetry.",
            },
        ],
    },
    "pandas_numpy": {
        "beginner": [
            {
                "question": "Explain how NumPy ndarrays achieve faster computation than Python lists and what broadcasting means.",
                "key_points": ["contiguous C memory buffer", "homogeneous fixed dtype", "vectorized ufuncs", "shape broadcasting"],
                "sample_answer": "Python lists store arrays of pointers to scattered heap `PyObject` structs and perform dynamic type checks on every loop iteration. A NumPy `ndarray` stores homogeneous typed primitives in a contiguous C memory block so vectorized ufuncs execute tight SIMD/C loops without Python bytecode dispatch. Broadcasting automatically expands smaller compatible array shapes (aligning trailing dimensions of size 1 or matching size) during arithmetic without copying data in memory.",
            },
            {
                "question": "In Pandas, compare loc vs iloc and explain how merge, join, and concat differ.",
                "key_points": ["label vs integer positional indexing", "SQL-style key join vs index join vs axis stacking"],
                "sample_answer": "`loc` selects rows and columns by explicit labels/boolean masks (inclusive slice endpoints), whereas `iloc` uses zero-based integer positions (exclusive end). `pd.merge()` joins DataFrames SQL-style on arbitrary key columns or indexes; `df.join()` is a convenience wrapper defaulting to index-on-index joins; `pd.concat()` stacks DataFrames along axis 0 (rows) or axis 1 (columns) aligning indexes.",
            },
        ],
        "intermediate": [
            {
                "question": "Why should you avoid DataFrame.iterrows() on large datasets, and what are the fastest alternatives in Pandas/NumPy?",
                "key_points": ["Seriesboxing overhead per row", "vectorized operations", "np.where / np.select", "itertuples / Polars"],
                "sample_answer": "`iterrows()` constructs a brand-new `pd.Series` object for every single row without preserving column dtypes cleanly, making it orders of magnitude slower than vectorized NumPy/Pandas column arithmetic. Replace loops with direct vectorized Series operations, `np.where()` / `np.select()` for conditional branching, `.map()` for dictionary lookups, or compiled string/datetime `.str`/`.dt` accessors (falling back to `.itertuples(index=False)` only when custom Python logic is unavoidable).",
            },
            {
                "question": "How do you shrink a 4GB CSV dataset's RAM footprint in Pandas cleanly during ETL ingestion?",
                "key_points": ["explicit dtype downcasting", "category dtype for low-cardinality strings", "usecols & chunksize", "Parquet columnar format"],
                "sample_answer": "First restrict columns with `usecols`, cast low-cardinality strings (`country`, `status`) to `category`, downcast `int64`/`float64` to `int32`/`float32` where precision permits, and process files iteratively with `chunksize=...` rather than reading all rows at once. For repeated analytics workflows, convert raw CSVs once into Apache Parquet with PyArrow so downstream pipelines load only projected columns at 5–10x lower memory and disk size.",
            },
        ],
        "advanced": [
            {
                "question": "Explain Pandas SettingWithCopyWarning / Copy-on-Write semantics and how to write bug-free chained transformations.",
                "key_points": ["view vs copy ambiguity", "single .loc[rows, cols] assignment", "Copy-on-Write / .assign()"],
                "sample_answer": "Chained indexing like `df[df['score'] > 80]['tier'] = 'A'` first slices `df` (which may return a copy or a view depending on block layout) and mutates an anonymous temporary object rather than `df`, triggering `SettingWithCopyWarning`. Always mutate with a single `df.loc[mask, 'tier'] = 'A'` operation, use explicit `.copy()` when branching a filtered subset, or build immutable functional chains with `.assign()` / Pandas Copy-on-Write (`pd.options.mode.copy_on_write = True`).",
            },
        ],
    },
    "data_analytics": {
        "beginner": [
            {
                "question": "How do you diagnose and handle missing values, duplicates, and extreme outliers before building KPI dashboards?",
                "key_points": ["MCAR/MAR missingness", "drop vs median/group imputation", "IQR/z-score clipping vs investigation"],
                "sample_answer": "First inspect whether missing values reflect system bugs or valid business states (e.g., `NULL` reply date means no reply yet). Deduplicate on deterministic business keys (`email + job_id`), check skewness—preferring median or group-conditional imputation over mean on skewed distributions—and verify outliers via domain bounds and IQR/percentile checks so real whale events aren't blindly deleted.",
            },
        ],
        "intermediate": [
            {
                "question": "Design a recruitment outreach funnel & cohort metric suite, and explain how you avoid Simpson's Paradox when comparing A/B templates.",
                "key_points": ["conversion stages sent->open->reply->interview", "stratified breakdown", "weighted vs unweighted segment mix"],
                "sample_answer": "Track step-by-step funnel conversion (`Eligible -> Sent -> Delivered -> Opened -> Replied -> Interview -> Offer`) segmented by role track and week cohort. Simpson's Paradox occurs when Variant A appears stronger overall solely because it received easier corporate leads while Variant B got harder roles; prevent it by stratified randomization across segments and evaluating weighted within-stratum lifts alongside p-values and sample-ratio mismatch checks.",
            },
        ],
        "advanced": [
            {
                "question": "How do you determine sample size, handle peaking/early-stopping risk, and measure practical significance in A/B outreach tests?",
                "key_points": ["MDE & statistical power (80%)", "alpha spending / fixed horizon", "confidence intervals over bare p-value"],
                "sample_answer": "Compute required sample size upfront using baseline conversion rate, Minimum Detectable Effect (MDE), `alpha=0.05`, and 80% statistical power—never declare a winner early just because `p < 0.05` on day 1 (peeking inflates false positives). Report 95% confidence intervals around absolute lift and check guardrail metrics (bounce/spam/unsubscribe rates) before promoting a template winner.",
            },
        ],
    },
    "machine_learning": {
        "beginner": [
            {
                "question": "Explain the bias-variance trade-off and how regularization (L1 Lasso vs L2 Ridge) controls overfitting.",
                "key_points": ["underfitting vs variance sensitivity", "L1 sparse weights vs L2 shrinkage"],
                "sample_answer": "High bias comes from overly rigid models underfitting true signal, while high variance comes from overly flexible models memorizing training noise. Ridge (`L2`) adds a squared-magnitude penalty shrinking correlated weights smoothly toward zero to reduce variance, whereas Lasso (`L1`) adds an absolute-value penalty driving weak feature weights strictly to zero for built-in feature selection.",
            },
        ],
        "intermediate": [
            {
                "question": "Why is accuracy misleading on imbalanced datasets (e.g., 2% reply/fraud rate), and which metrics and cross-validation strategies should you use?",
                "key_points": ["Precision-Recall AUC / F1", "StratifiedKFold", "target/scaler inside Pipeline to prevent leakage"],
                "sample_answer": "A dummy classifier predicting negative everywhere achieves 98% accuracy on a 2% positive class while catching zero real positives. Evaluate using Precision-Recall AUC (PR-AUC), F-beta score, and calibrated log-loss aligned with false-positive/false-negative business cost. Use `StratifiedKFold` (or `TimeSeriesSplit` for temporal ordering) and wrap scaling/encoding inside `sklearn.pipeline.Pipeline` fit strictly on training folds so test leakage never inflates validation metrics.",
            },
            {
                "question": "Compare gradient boosted trees (XGBoost / LightGBM) against linear models and neural networks on tabular job-matching data.",
                "key_points": ["non-linear interactions & missing handling", "regularized trees vs linear speed", "SHAP explainability"],
                "sample_answer": "On heterogeneous structured tabular features (years of experience, skill overlap counts, salary bands, categorical roles), XGBoost and LightGBM usually outperform linear models and vanilla MLPs with minimal scaling overhead, native missing-value branching, and strong regularization (`max_depth`, `subsample`, `colsample_bytree`). Pair them with SHAP values to explain individual predictions transparently—while using linear/logistic baselines when latency budgets or linear additive interpretability dominate.",
            },
        ],
        "advanced": [
            {
                "question": "Design a hybrid ML + semantic-embedding ranking pipeline with offline evaluation (NDCG@K) and production drift monitoring.",
                "key_points": ["two-stage retrieval + cross-encoder/GBDT ranker", "NDCG@K & MRR", "PSI / feature drift & feedback loops"],
                "sample_answer": "Separate candidate generation (fast bi-encoder vector + BM25 retrieval narrowing thousands of jobs to top 200) from precision re-ranking (a LightGBM/LambdaMART ranker combining embedding cosine similarity, structured skill gaps, recency, and role-track features). Evaluate ranking quality offline using `NDCG@10` and `MRR`, log feature snapshots at prediction time to avoid training-serving skew, and monitor Population Stability Index (PSI) plus delayed reply-label calibration in production.",
            },
        ],
    },
    "genai_stack": {
        "beginner": [
            {
                "question": "Compare Prompt Engineering, RAG, and Fine-Tuning (LoRA/QLoRA)—when should you reach for each?",
                "key_points": ["format/behavior -> prompting", "dynamic private facts -> RAG", "domain tone/latency/skill -> fine-tuning"],
                "sample_answer": "Start with structured prompting + few-shot examples when steering reasoning style or JSON output schemas. Use RAG whenever the model needs fresh, citeable, permission-scoped, or private data (resumes, jobs, internal docs) without retraining weights. Use LoRA/QLoRA fine-tuning only when you need consistent specialized formatting, domain jargon/behavior internalization, or distilling a large prompt into a cheaper/faster small model—fine-tuning is poor for volatile factual lookup.",
            },
        ],
        "intermediate": [
            {
                "question": "Compare HNSW vs IVFFlat vector indexes (e.g., in pgvector/Qdrant/FAISS) and explain metadata pre-filtering vs post-filtering.",
                "key_points": ["graph recall/speed vs quantized RAM clusters", "pre-filtering starvation bug vs index-aware filtering"],
                "sample_answer": "`HNSW` builds a multi-layer proximity graph giving high recall and low sub-10ms query latency at higher RAM usage, while `IVFFlat` partitions vectors into coarse k-means clusters (`nlist`/`nprobe`), trading a bit of recall for smaller memory footprints and faster index builds. Naive post-filtering (`SELECT TOP 5 WHERE tenant_id = X` after ANN lookup) can return fewer than 5 results if other tenants dominate top distances; use index-aware pre-filtering or over-fetch (`ef_search`) cleanly scoped by tenant/track.",
            },
            {
                "question": "How do function/tool calling, structured outputs (Pydantic/JSON Schema), and MCP servers work together in agentic apps?",
                "key_points": ["constrained decoding / JSON validation", "deterministic tool boundary", "MCP standardized tool discovery"],
                "sample_answer": "Structured outputs constrain or schema-validate model responses into typed Pydantic models so downstream code never breaks on malformed prose. Tool/function calling emits typed tool arguments executed deterministically on your backend (with retries and auth checks) rather than letting the LLM hallucinate results. Model Context Protocol (MCP) standardizes how agents discover and invoke external tools, resources, and prompts across decoupled servers cleanly.",
            },
        ],
        "advanced": [
            {
                "question": "Explain LoRA/QLoRA fine-tuning, KV-cache bottlenecks during LLM inference, and how vLLM/quantization optimizes serving cost.",
                "key_points": ["low-rank adapter matrices + 4-bit NF4 base", "KV cache VRAM scaling with context", "PagedAttention + continuous batching"],
                "sample_answer": "LoRA freezes base weights and trains tiny rank-`r` `A*B` adapter matrices in attention projections (`Q/K/V`), cutting trainable parameters by >95%; QLoRA loads the frozen backbone in 4-bit NF4 quantized form with paged optimizers so 7B–70B models fit single GPUs. In production serving, long-context memory is dominated by growing KV caches; engines like vLLM use PagedAttention (eliminating contiguous VRAM fragmentation) plus continuous batching and AWQ/FP8 weight quantization to multiply token throughput.",
            },
        ],
    },
    "docker_redis_celery": {
        "beginner": [
            {
                "question": "Explain why multi-stage Docker builds matter for Python/Node apps and the difference between CMD and ENTRYPOINT.",
                "key_points": ["strip compilers/build deps from final image", "layer caching order", "ENTRYPOINT executable vs CMD default args"],
                "sample_answer": "A multi-stage Dockerfile compiles wheels/assets (`gcc`, `uv`, `npm build`) in a fat builder stage and copies only the virtualenv/`dist` artifacts into a minimal `-slim` or `distroless` final image—cutting image size, attack surface, and CI pull times dramatically. Always copy `pyproject.toml`/`package.json` before source code to preserve layer cache, and use `ENTRYPOINT` for the fixed container binary paired with `CMD` for overridable default flags.",
            },
        ],
        "intermediate": [
            {
                "question": "What patterns do you build with Redis besides simple key-value caching (rate limiting, distributed locks, Celery broker)?",
                "key_points": ["sliding-window ZSET/Lua rate limit", "SET NX PX idempotency lock", "LRU eviction vs persistent broker caveat"],
                "sample_answer": "Beyond cache-aside reads, Redis powers atomic sliding-window rate limiters (via `ZSET` or Lua scripts), short-lived duplicate send locks (`SET key token NX EX ttl`), pub/sub WebSocket fan-out, and Celery task queues. Crucially, never mix cache eviction (`allkeys-lru`) on the same Redis instance used for Celery queues or locks—use dedicated logical DB/instances with AOF persistence so active tasks are never silently evicted under memory pressure.",
            },
        ],
        "advanced": [
            {
                "question": "How do you prevent duplicate Celery task execution under visibility timeouts, worker crashes, and long-running LLM calls?",
                "key_points": ["acks_late + visibility_timeout > task runtime", "idempotency keys in DB", "short lock heartbeats"],
                "sample_answer": "With Redis as broker, if a task runs longer than `visibility_timeout` (default 1 hour), Redis redelivers the unacked message to a second worker causing duplicate execution. Set `visibility_timeout` safely above worst-case `soft_time_limit`, enable `acks_late=True` with `reject_on_worker_lost=True`, and enforce idempotent state transitions in Postgres (e.g., `INSERT ... ON CONFLICT DO NOTHING` or unique send keys) so even a rare redelivery never double-sends an email or corrupts state.",
            },
        ],
    },
}


def _load_history() -> list[dict[str, Any]]:
    if INTERVIEW_PRACTICE_PATH.exists():
        try:
            data = json.loads(INTERVIEW_PRACTICE_PATH.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return data
        except Exception:
            pass
    return []


def _save_history(items: list[dict[str, Any]]) -> None:
    INTERVIEW_PRACTICE_PATH.write_text(json.dumps(items[:80], indent=2), encoding="utf-8")


def generate_interview_questions(
    topic: str = "django_fastapi",
    difficulty: str = "intermediate",
    job_description: str = "",
    count: int = 3,
) -> dict[str, Any]:
    """Generate role- or JD-specific mock interview questions via LLM with curated fallback."""
    t_key = topic if topic in CURATED_BANK else ("genai_rag_llm" if "rag" in topic.lower() or "ai" in topic.lower() else "python")
    diff = difficulty if difficulty in ("beginner", "intermediate", "advanced") else "intermediate"
    cnt = max(1, min(6, int(count)))

    questions: list[dict[str, Any]] = []
    used_llm = False

    sys_p = (
        "You are a Senior Engineering Interviewer. Generate realistic interview questions matching the requested topic, difficulty, "
        "and optional job description, including a concise strong sample answer for each. Return ONLY valid JSON: "
        '{"questions": [{"id": "q1", "question": "...", "key_points": ["...", "..."], "sample_answer": "..."}]}'
    )
    usr_p = f"Topic: {topic}\nDifficulty: {diff}\nCount: {cnt}\nJob Description Context:\n{(job_description or '')[:2500]}"
    llm_res = llm_service.chat(usr_p, system_prompt=sys_p, task="interview_questions", temperature=0.35, json_mode=True)
    if llm_res.get("ok") and llm_res.get("text"):
        try:
            parsed = json.loads(llm_res["text"])
            if isinstance(parsed.get("questions"), list) and parsed["questions"]:
                for idx, q in enumerate(parsed["questions"][:cnt], 1):
                    kps = [str(k) for k in (q.get("key_points") or [])[:5]]
                    sample = str(q.get("sample_answer") or "").strip()
                    if not sample and kps:
                        sample = "Key architecture/implementation approach: " + "; ".join(kps) + ". Connect each point to concrete production metrics and trade-offs."
                    questions.append({
                        "id": f"q_{idx}_{uuid.uuid4().hex[:6]}",
                        "question": str(q.get("question") or "").strip(),
                        "key_points": kps,
                        "sample_answer": sample,
                        "topic": topic,
                        "difficulty": diff,
                    })
                used_llm = True
        except Exception:
            pass

    if not questions:
        bank_slice = CURATED_BANK.get(t_key, CURATED_BANK["python"])
        pool = list(bank_slice.get(diff) or bank_slice.get("intermediate") or [])
        for alt_d in ("intermediate", "beginner", "advanced"):
            if len(pool) < cnt and bank_slice.get(alt_d):
                pool.extend(x for x in bank_slice[alt_d] if x not in pool)
        for idx, q in enumerate(pool[:cnt], 1):
            questions.append({
                "id": f"q_{idx}_{uuid.uuid4().hex[:6]}",
                "question": q["question"],
                "key_points": q["key_points"],
                "sample_answer": q.get("sample_answer") or ("Key points: " + ", ".join(q["key_points"])),
                "topic": topic,
                "difficulty": diff,
            })

    return {
        "ok": True,
        "topic": topic,
        "difficulty": diff,
        "used_llm": used_llm,
        "questions": questions,
    }


def evaluate_interview_answer(
    question: str,
    user_answer: str,
    topic: str = "django_fastapi",
    difficulty: str = "intermediate",
    expected_points: list[str] | None = None,
) -> dict[str, Any]:
    """Evaluate a candidate's mock interview answer and store attempt in performance history."""
    ans = (user_answer or "").strip()
    if len(ans) < 5:
        return {"ok": False, "error": "Please enter a detailed answer (at least 5 characters) for evaluation."}

    pts = [p for p in (expected_points or []) if p]
    ans_low = ans.lower()
    word_count = len(ans.split())

    # Deterministic fallback rubric
    covered = [p for p in pts if any(tok in ans_low for tok in re.findall(r"[a-z0-9+#/]{3,}", p.lower()))]
    gaps = [p for p in pts if p not in covered]
    pt_ratio = len(covered) / max(1, len(pts)) if pts else min(1.0, word_count / 45.0)
    length_bonus = min(20, word_count // 3)
    score = int(min(96, max(28, round(35 + (pt_ratio * 45) + length_bonus))))
    feedback = (
        f"Clear response covering {len(covered)}/{max(1, len(pts))} core technical points ({word_count} words). "
        + (f"Strong emphasis on {', '.join(covered[:3])}." if covered else "Expand with concrete production metrics and trade-offs.")
    )
    improved_sample = "Structure your answer as: Core Concept -> Real Production Example (latency/scale numbers) -> Trade-offs & Edge Cases."
    used_llm = False

    sys_p = (
        "You are a Principal Engineering Interviewer. Evaluate the candidate's answer objectively. "
        "Return ONLY valid JSON: "
        '{"score": int (0-100), "strengths": [str], "knowledge_gaps": [str], "feedback": str, "improved_answer_tip": str}'
    )
    usr_p = f"Topic: {topic} ({difficulty})\nQuestion: {question}\nExpected Key Points: {pts}\nCandidate Answer:\n{ans[:3000]}"
    llm_res = llm_service.chat(usr_p, system_prompt=sys_p, task="interview_evaluation", temperature=0.2, json_mode=True)
    strengths = [f"Covered: {c}" for c in covered] or (["Clear attempt"] if word_count > 12 else [])
    if llm_res.get("ok") and llm_res.get("text"):
        try:
            ev = json.loads(llm_res["text"])
            score = max(0, min(100, int(ev.get("score", score))))
            strengths = [str(s) for s in (ev.get("strengths") or strengths)]
            gaps = [str(g) for g in (ev.get("knowledge_gaps") or gaps)]
            feedback = str(ev.get("feedback") or feedback)
            improved_sample = str(ev.get("improved_answer_tip") or improved_sample)
            used_llm = True
        except Exception:
            pass

    attempt = {
        "id": f"iv_{uuid.uuid4().hex[:8]}",
        "topic": topic,
        "difficulty": difficulty,
        "question": question[:300],
        "answer_preview": ans[:300],
        "score": score,
        "strengths": strengths,
        "knowledge_gaps": gaps,
        "feedback": feedback,
        "improved_answer_tip": improved_sample,
        "used_llm": used_llm,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    hist = _load_history()
    hist.insert(0, attempt)
    _save_history(hist)
    return {"ok": True, **attempt}


def get_interview_history() -> dict[str, Any]:
    hist = _load_history()
    avg_score = round(sum(int(h.get("score") or 0) for h in hist) / len(hist), 1) if hist else 0.0
    return {"ok": True, "total_attempts": len(hist), "avg_score": avg_score, "history": hist[:30]}
