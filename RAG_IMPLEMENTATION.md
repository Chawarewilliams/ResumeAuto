# ResumeAuto V9 — RAG Implementation

The Hybrid RAG engine lives in `ai_service/rag_engine.py` and powers document ingestion, search, grounding for the Central AI Copilot, and citation assembly.

## 1. Ingestion & Preprocessing Pipeline
```
Upload / Workspace Sync
  -> Security Scan (ALLOWED_UPLOAD_EXTENSIONS, MAX_UPLOAD_BYTES=10MB, detect_prompt_injection)
  -> Text Extraction (extract_document_text):
       • .pdf  -> pypdf.PdfReader
       • .docx -> python-docx paragraphs + tables
       • .txt/.md/.json/.csv -> UTF-8 decode
  -> Text Cleaning (clean_text: normalize newlines, strip null bytes, collapse excess whitespace)
  -> Sentence/Paragraph Chunking (chunk_text: chunk_size=850 chars, overlap=140 chars)
  -> Content Hashing + Embedding Generation (LLMService or hashed-384 local fallback)
  -> Dual SQLite Persistence (data/rag_store.db)
```

## 2. Storage & Hybrid Retrieval (`data/rag_store.db`)
- **Vector Index**: Stores dense float vectors serialized alongside chunk metadata and role tracks.
- **Full-Text Search**: SQLite `FTS5` virtual table indexing chunk text for exact keyword matching (job IDs, framework names, company names, skills).
- **Hybrid Scoring & Reranking**: `rag_engine.retrieve()` merges lexical FTS5 matches and cosine vector similarity scores, applies metadata/track filtering (`role_track`, `source_type`), reranks candidates, and returns top chunks with relevance scores and source attribution.
- **Prompt Injection Mitigation**: Uploaded documents and queries pass through `detect_prompt_injection()` (`config.py`) matching patterns such as attempts to override instructions or exfiltrate system prompts/keys.

## 3. Workspace Sync & Lifecycle API
- **`POST /ai/rag/sync`**: Indexes workspace resumes (`*.pdf`), `jobs.json`, `recruiters.json`, `candidate_profile.json`, `role_sections.json`, and `templates.json`.
- **`POST /ai/rag/upload` & `POST /ai/rag/text`**: Ingests user files or pasted knowledge snippets with custom titles, source types, and role tracks.
- **`GET /ai/rag/documents` & `DELETE /ai/rag/documents/{doc_id}`**: Inspect, re-sync, or delete indexed knowledge sources cleanly.
- **`POST /ai/rag/query`**: Direct hybrid retrieval endpoint returning matched excerpts and source citations.
- **`GET /ai/rag/logs`**: Recent retrieval audit logs.

## 4. PostgreSQL + pgvector Migration Schema
`rag_engine.py` ships `PGVECTOR_SCHEMA_SQL` (accessible via `GET /ai/rag/pgvector-schema`), defining `rag_documents` and `rag_chunks` with `vector(1536)` + `HNSW` cosine index (`idx_rag_chunks_vec`) and `tsvector` + `GIN` index (`idx_rag_chunks_tsv`) for PostgreSQL deployment.
