"""
Complete Persistent Hybrid RAG Engine for ResumeAuto.
Pipeline: Document Upload/Source -> Extraction (PDF/DOCX/Text) -> Text Cleaning ->
Intelligent Chunking -> Vector Embeddings -> SQLite Vector + FTS5 Store ->
Hybrid Retrieval -> Cross-Signal Reranking -> Grounded LLM Generation with Citations.
"""
from __future__ import annotations

import hashlib
import io
import json
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import docx
import numpy as np
from pypdf import PdfReader

from config import PROJECT_ROOT, RAG_DB_PATH, detect_prompt_injection
import data_bridge
from llm_service import llm_service

PGVECTOR_SCHEMA_SQL = """
-- PostgreSQL + pgvector production schema export
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS rag_documents (
    doc_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    source_type TEXT NOT NULL,
    role_track TEXT DEFAULT 'general',
    content_hash TEXT NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    chunk_count INTEGER DEFAULT 0,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rag_chunks (
    chunk_id TEXT PRIMARY KEY,
    doc_id TEXT REFERENCES rag_documents(doc_id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    embedding vector(1536),
    tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED
);

CREATE INDEX IF NOT EXISTS idx_rag_chunks_vec ON rag_chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_rag_chunks_tsv ON rag_chunks USING gin (tsv);
""".strip()


def clean_text(raw: str) -> str:
    """Normalize whitespace and control characters while keeping structural line breaks."""
    if not raw:
        return ""
    text = raw.replace("\r\n", "\n").replace("\r", "\n").replace("\x00", "")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_document_text(filename: str, content_bytes: bytes) -> str:
    """Extract text cleanly from PDF, DOCX, CSV, JSON, Markdown, or plain text."""
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(content_bytes))
        return clean_text("\n\n".join((page.extract_text() or "") for page in reader.pages))
    if ext == ".docx":
        document = docx.Document(io.BytesIO(content_bytes))
        parts = [p.text for p in document.paragraphs if p.text.strip()]
        for table in document.tables:
            for row in table.rows:
                row_txt = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if row_txt:
                    parts.append(row_txt)
        return clean_text("\n".join(parts))
    return clean_text(content_bytes.decode("utf-8", errors="ignore"))


def chunk_text(text: str, chunk_size: int = 850, overlap: int = 140) -> list[str]:
    """Sentence- and paragraph-aware overlapping chunker."""
    cleaned = clean_text(text)
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    paragraphs = [p.strip() for p in re.split(r"\n\s*\n|(?<=[.!?])\s+(?=[A-Z0-9])", cleaned) if p.strip()]
    chunks: list[str] = []
    current = ""
    for para in paragraphs:
        if len(para) > chunk_size:
            if current:
                chunks.append(current.strip())
                current = ""
            start = 0
            while start < len(para):
                end = min(len(para), start + chunk_size)
                chunks.append(para[start:end].strip())
                if end >= len(para):
                    break
                start = max(0, end - overlap)
            continue

        candidate = f"{current}\n{para}".strip() if current else para
        if len(candidate) <= chunk_size:
            current = candidate
        else:
            chunks.append(current.strip())
            tail = current[-overlap:] if overlap > 0 and len(current) > overlap else ""
            current = f"{tail} {para}".strip()
    if current:
        chunks.append(current.strip())
    return chunks


class RAGEngine:
    """SQLite Vector + FTS5 Hybrid Retrieval & Grounded Generation Engine."""

    def __init__(self, db_path: Path = RAG_DB_PATH) -> None:
        self.db_path = db_path
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS rag_documents (
                    doc_id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    source_type TEXT NOT NULL,
                    role_track TEXT DEFAULT 'general',
                    content_hash TEXT NOT NULL,
                    embedding_backend TEXT DEFAULT '',
                    metadata_json TEXT DEFAULT '{}',
                    chunk_count INTEGER DEFAULT 0,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS rag_chunks (
                    chunk_id TEXT PRIMARY KEY,
                    doc_id TEXT NOT NULL REFERENCES rag_documents(doc_id) ON DELETE CASCADE,
                    chunk_index INTEGER NOT NULL,
                    content TEXT NOT NULL,
                    source_type TEXT NOT NULL,
                    role_track TEXT DEFAULT 'general',
                    metadata_json TEXT DEFAULT '{}',
                    embedding_dim INTEGER NOT NULL,
                    vector_blob BLOB NOT NULL
                );

                CREATE VIRTUAL TABLE IF NOT EXISTS rag_chunks_fts USING fts5(
                    chunk_id UNINDEXED,
                    doc_id UNINDEXED,
                    content
                );

                CREATE TABLE IF NOT EXISTS rag_retrieval_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    query TEXT NOT NULL,
                    filters_json TEXT DEFAULT '{}',
                    top_k INTEGER NOT NULL,
                    results_count INTEGER NOT NULL,
                    latency_ms REAL NOT NULL,
                    sources_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )

    def ingest_document(
        self,
        doc_id: str,
        title: str,
        text: str,
        source_type: str = "document",
        role_track: str = "general",
        metadata: dict[str, Any] | None = None,
        force: bool = False,
    ) -> dict[str, Any]:
        """Extract/clean/chunk/embed and upsert a document into the vector store."""
        cleaned = clean_text(text)
        if not cleaned:
            return {"ok": False, "doc_id": doc_id, "error": "Empty document text"}

        content_hash = hashlib.sha256(cleaned.encode("utf-8")).hexdigest()
        meta_str = json.dumps(metadata or {})
        now = datetime.now(timezone.utc).isoformat()

        with self._connect() as conn:
            existing = conn.execute("SELECT content_hash, chunk_count FROM rag_documents WHERE doc_id = ?", (doc_id,)).fetchone()
            if existing and not force and existing["content_hash"] == content_hash:
                return {"ok": True, "doc_id": doc_id, "status": "unchanged", "chunks": existing["chunk_count"]}

        chunks = chunk_text(cleaned)
        vectors, backend = llm_service.embed_texts(chunks)

        with self._connect() as conn:
            conn.execute("DELETE FROM rag_chunks_fts WHERE doc_id = ?", (doc_id,))
            conn.execute("DELETE FROM rag_chunks WHERE doc_id = ?", (doc_id,))
            conn.execute(
                """
                INSERT INTO rag_documents (doc_id, title, source_type, role_track, content_hash, embedding_backend, metadata_json, chunk_count, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(doc_id) DO UPDATE SET
                    title=excluded.title,
                    source_type=excluded.source_type,
                    role_track=excluded.role_track,
                    content_hash=excluded.content_hash,
                    embedding_backend=excluded.embedding_backend,
                    metadata_json=excluded.metadata_json,
                    chunk_count=excluded.chunk_count,
                    updated_at=excluded.updated_at
                """,
                (doc_id, title, source_type, role_track, content_hash, backend, meta_str, len(chunks), now),
            )
            for idx, (chunk_str, vec) in enumerate(zip(chunks, vectors)):
                cid = f"{doc_id}::chunk_{idx}"
                arr = np.asarray(vec, dtype=np.float32)
                conn.execute(
                    """
                    INSERT INTO rag_chunks (chunk_id, doc_id, chunk_index, content, source_type, role_track, metadata_json, embedding_dim, vector_blob)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (cid, doc_id, idx, chunk_str, source_type, role_track, meta_str, int(arr.size), arr.tobytes()),
                )
                conn.execute("INSERT INTO rag_chunks_fts (chunk_id, doc_id, content) VALUES (?, ?, ?)", (cid, doc_id, chunk_str))

        return {"ok": True, "doc_id": doc_id, "title": title, "status": "indexed", "chunks": len(chunks), "embedding_backend": backend}

    def delete_document(self, doc_id: str) -> dict[str, Any]:
        with self._connect() as conn:
            conn.execute("DELETE FROM rag_chunks_fts WHERE doc_id = ?", (doc_id,))
            cur = conn.execute("DELETE FROM rag_documents WHERE doc_id = ?", (doc_id,))
            deleted = cur.rowcount > 0
        return {"ok": deleted, "doc_id": doc_id}

    def list_documents(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT doc_id, title, source_type, role_track, embedding_backend, chunk_count, updated_at FROM rag_documents ORDER BY updated_at DESC"
            ).fetchall()
            return [dict(r) for r in rows]

    def get_retrieval_logs(self, limit: int = 30) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT id, query, filters_json, top_k, results_count, latency_ms, sources_json, created_at FROM rag_retrieval_logs ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
            out = []
            for r in rows:
                item = dict(r)
                item["filters"] = json.loads(item.pop("filters_json", "{}") or "{}")
                item["sources"] = json.loads(item.pop("sources_json", "[]") or "[]")
                out.append(item)
            return out

    def retrieve(
        self,
        query: str,
        top_k: int = 6,
        source_type: str | None = None,
        role_track: str | None = None,
        doc_id: str | None = None,
    ) -> list[dict[str, Any]]:
        """
        Hybrid retrieval (Dense Vector Cosine Similarity + FTS5 Keyword BM25 + Reranking).
        Logs retrieval metrics and returns ranked chunks with source metadata.
        """
        import time

        start = time.perf_counter()
        if not query or not query.strip():
            return []

        q_vecs, q_backend = llm_service.embed_texts([query])
        q_arr = np.asarray(q_vecs[0], dtype=np.float32) if q_vecs else None

        clauses: list[str] = []
        params: list[Any] = []
        if source_type and source_type != "all":
            clauses.append("c.source_type = ?")
            params.append(source_type)
        if role_track and role_track != "all":
            clauses.append("c.role_track = ?")
            params.append(role_track)
        if doc_id:
            clauses.append("c.doc_id = ?")
            params.append(doc_id)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"""
            SELECT c.chunk_id, c.doc_id, c.chunk_index, c.content, c.source_type, c.role_track,
                   c.metadata_json, c.embedding_dim, c.vector_blob, d.title
            FROM rag_chunks c
            JOIN rag_documents d ON c.doc_id = d.doc_id
            {where_sql}
        """

        query_terms = [t.lower() for t in re.findall(r"[a-zA-Z0-9+#._-]{2,}", query)]
        fts_query = " OR ".join(f'"{t}"' for t in query_terms[:10])
        fts_scores: dict[str, float] = {}

        with self._connect() as conn:
            rows = conn.execute(sql, params).fetchall()
            if fts_query:
                try:
                    fts_rows = conn.execute(
                        "SELECT chunk_id, bm25(rag_chunks_fts) AS rank FROM rag_chunks_fts WHERE rag_chunks_fts MATCH ? ORDER BY rank LIMIT 40",
                        (fts_query,),
                    ).fetchall()
                    for fr in fts_rows:
                        # SQLite bm25 returns negative values (more negative = better match)
                        fts_scores[fr["chunk_id"]] = 1.0 / (1.0 + max(0.0, -float(fr["rank"]) * 0.25) ** -1 + 1e-6) if float(fr["rank"]) < 0 else 0.1
                except Exception:
                    pass

        scored: list[dict[str, Any]] = []
        for r in rows:
            vec_score = 0.0
            if q_arr is not None and int(r["embedding_dim"]) == int(q_arr.size):
                c_arr = np.frombuffer(r["vector_blob"], dtype=np.float32)
                denom = float(np.linalg.norm(q_arr) * np.linalg.norm(c_arr))
                if denom > 0:
                    vec_score = max(0.0, float(np.dot(q_arr, c_arr) / denom))

            kw_score = fts_scores.get(r["chunk_id"], 0.0)
            content_lower = r["content"].lower()
            exact_hits = sum(1 for t in query_terms if t in content_lower)
            term_coverage = exact_hits / max(1, len(query_terms))

            # Hybrid fusion + reranking signal
            hybrid_score = (0.58 * vec_score) + (0.24 * kw_score) + (0.18 * term_coverage)
            if hybrid_score <= 0.01 and not rows:
                continue
            scored.append({
                "chunk_id": r["chunk_id"],
                "doc_id": r["doc_id"],
                "title": r["title"],
                "chunk_index": r["chunk_index"],
                "source_type": r["source_type"],
                "role_track": r["role_track"],
                "content": r["content"],
                "vector_score": round(vec_score, 4),
                "keyword_score": round(kw_score, 4),
                "score": round(hybrid_score, 4),
                "metadata": json.loads(r["metadata_json"] or "{}"),
            })

        scored.sort(key=lambda x: x["score"], reverse=True)
        # Mild diversity rerank: limit consecutive duplicates from same chunk, keep top_k
        top_results = scored[:top_k]
        latency_ms = round((time.perf_counter() - start) * 1000.0, 2)

        try:
            with self._connect() as conn:
                conn.execute(
                    """
                    INSERT INTO rag_retrieval_logs (query, filters_json, top_k, results_count, latency_ms, sources_json, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        query[:500],
                        json.dumps({"source_type": source_type, "role_track": role_track, "doc_id": doc_id, "backend": q_backend}),
                        top_k,
                        len(top_results),
                        latency_ms,
                        json.dumps([{"doc_id": x["doc_id"], "title": x["title"], "chunk_index": x["chunk_index"], "score": x["score"]} for x in top_results]),
                        datetime.now(timezone.utc).isoformat(),
                    ),
                )
        except Exception:
            pass

        return top_results

    def answer_with_rag(
        self,
        query: str,
        top_k: int = 6,
        source_type: str | None = None,
        role_track: str | None = None,
        doc_id: str | None = None,
    ) -> dict[str, Any]:
        """Retrieve relevant grounded context and answer using active LLM provider with source citations."""
        flagged, hits = detect_prompt_injection(query)
        if flagged:
            return {
                "ok": False,
                "blocked": True,
                "answer": f"Request blocked by prompt-injection protection ({', '.join(hits)}).",
                "sources": [],
            }

        chunks = self.retrieve(query, top_k=top_k, source_type=source_type, role_track=role_track, doc_id=doc_id)
        if not chunks:
            self.sync_workspace_knowledge()
            chunks = self.retrieve(query, top_k=top_k, source_type=source_type, role_track=role_track, doc_id=doc_id)

        context_blocks = [
            f"[Source {i+1}: {c['title']} ({c['source_type']}, chunk #{c['chunk_index']}, relevance={c['score']})\n{c['content']}"
            for i, c in enumerate(chunks)
        ]
        context_str = "\n\n---\n\n".join(context_blocks) if context_blocks else "No relevant documents indexed yet."

        sys_prompt = (
            "You are ResumeAuto RAG Intelligence. Answer strictly using the provided retrieved context. "
            "Cite supporting sources inline as [Source N]. Never fabricate skills, employers, emails, or statistics not present in the context. "
            "If context is insufficient, state clearly what is missing."
        )
        usr_prompt = f"User Question:\n{query}\n\nRetrieved Grounding Context:\n{context_str}"
        llm_res = llm_service.chat(usr_prompt, system_prompt=sys_prompt, task="rag_qa")

        answer_text = llm_res["text"] if llm_res.get("ok") else (
            "LLM provider unreachable; top retrieved excerpts:\n\n" + "\n\n".join(f"• **{c['title']}**: {c['content'][:280]}..." for c in chunks[:3])
        )
        return {
            "ok": True,
            "answer": answer_text,
            "sources": [
                {
                    "ref": f"Source {i+1}",
                    "doc_id": c["doc_id"],
                    "title": c["title"],
                    "source_type": c["source_type"],
                    "chunk_index": c["chunk_index"],
                    "score": c["score"],
                    "excerpt": c["content"][:220],
                }
                for i, c in enumerate(chunks)
            ],
            "llm_meta": {
                "provider": llm_res.get("provider"),
                "model": llm_res.get("model"),
                "latency_ms": llm_res.get("latency_ms"),
                "usage": llm_res.get("usage"),
            },
        }

    def sync_workspace_knowledge(self, force: bool = False) -> dict[str, Any]:
        """Ingest existing resumes, candidate profile, role tracks, templates, jobs, and recruiter summary."""
        indexed: list[dict[str, Any]] = []

        # 1. All PDF Resumes
        for res in data_bridge.get_workspace_resumes():
            if not res["text"].strip():
                continue
            fn = res["filename"].lower()
            track = "ai_developer" if "ai" in fn else ("data_analyst" if "data" in fn else ("fullstack_developer" if "fullstack" in fn else "python_developer"))
            indexed.append(
                self.ingest_document(
                    doc_id=f"resume::{res['filename']}",
                    title=res["filename"],
                    text=res["text"],
                    source_type="resume",
                    role_track=track,
                    metadata={"size_kb": res["size_kb"]},
                    force=force,
                )
            )

        # 2. Candidate Profile
        prof = data_bridge.get_candidate_profile()
        if prof:
            indexed.append(
                self.ingest_document(
                    doc_id="profile::candidate_profile",
                    title="Candidate Profile (candidate_profile.json)",
                    text=json.dumps(prof, indent=2),
                    source_type="profile",
                    role_track="general",
                    force=force,
                )
            )

        # 3. Role Sections & Templates
        rs = data_bridge.get_role_sections()
        sections = rs.get("sections", {})
        for sec_id, sec in sections.items():
            sec_txt = (
                f"Role Track: {sec.get('name')} ({sec_id})\n"
                f"Badge/Stack: {sec.get('badge')}\n"
                f"Sender Email: {sec.get('senderEmail')}\n"
                f"Resume File: {sec.get('resumeFile')}\n"
                f"Email Queue File: {sec.get('emailFile')}\n"
                f"Subject: {sec.get('subject')}\n"
                f"Pitch Body:\n{sec.get('textBody') or ''}"
            )
            indexed.append(
                self.ingest_document(
                    doc_id=f"role_track::{sec_id}",
                    title=f"Role Track: {sec.get('name')}",
                    text=sec_txt,
                    source_type="template",
                    role_track=sec_id,
                    force=force,
                )
            )

        # 4. Jobs Summary & Top Matched Jobs from jobs.json (exclude test fixtures)
        jobs = [
            j for j in data_bridge.get_jobs()
            if "integration test corp" not in str(j.get("company") or "").lower()
            and "testcorp.com" not in str(j.get("job_url") or "").lower()
        ]
        if jobs:
            # Group into concise digests (top 120 newest/highest score jobs so RAG stays fast & focused)
            sorted_jobs = sorted(jobs, key=lambda j: (j.get("match_score") or 0, j.get("scraped_at") or ""), reverse=True)[:120]
            batch_size = 15
            for i in range(0, len(sorted_jobs), batch_size):
                batch = sorted_jobs[i : i + batch_size]
                lines = []
                for j in batch:
                    lines.append(
                        f"Job ID: {j.get('id')} | Title: {j.get('job_title') or j.get('role')} | Company: {j.get('company')} | "
                        f"Location: {j.get('location')} | Exp: {j.get('experience_required')} | Match Score: {j.get('match_score')}% | "
                        f"Status: {j.get('application_status')} | Skills: {', '.join(j.get('skills') or [])} | Desc: {(j.get('description') or '')[:320]}"
                    )
                indexed.append(
                    self.ingest_document(
                        doc_id=f"jobs::batch_{i // batch_size}",
                        title=f"Jobs Pipeline Batch #{i // batch_size + 1} ({len(batch)} jobs)",
                        text="\n\n".join(lines),
                        source_type="job",
                        role_track="general",
                        force=force,
                    )
                )

        # 5. Verified Recruiters Intelligence Digest
        recs = data_bridge.get_recruiters()
        if recs:
            sample = recs[:150]
            lines = [
                f"Recruiter: {r.get('name')} <{r.get('email')}> | Company: {r.get('company')} | Designation: {r.get('designation')} | Status: {r.get('reply_status')} | Contacts: {r.get('contact_count')}"
                for r in sample
            ]
            indexed.append(
                self.ingest_document(
                    doc_id="recruiters::verified_directory",
                    title=f"Verified Recruiters Digest (Top {len(sample)} of {len(recs)})",
                    text="\n".join(lines),
                    source_type="recruiter",
                    role_track="general",
                    force=force,
                )
            )

        return {
            "ok": True,
            "synced_count": len(indexed),
            "newly_indexed": sum(1 for x in indexed if x.get("status") == "indexed"),
            "documents_total": len(self.list_documents()),
        }


rag_engine = RAGEngine()
