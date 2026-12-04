"""
Centralized Multi-Provider LLM & Embeddings Service with Telemetry and Cost Tracking.
Supports: OpenAI, Google Gemini, Anthropic Claude, Azure OpenAI, and Ollama.
API keys are never returned to clients.
"""
from __future__ import annotations

import hashlib
import json
import math
import time
from datetime import datetime, timezone
from typing import Any

import httpx
import numpy as np

from config import (
    AI_SETTINGS_PATH,
    AI_TELEMETRY_PATH,
    load_env_provider_keys,
    mask_secret,
)

PROVIDER_CATALOG: dict[str, dict[str, Any]] = {
    "openai": {
        "label": "OpenAI",
        "chat_models": ["gpt-4o-mini", "gpt-4o", "gpt-5-nano", "gpt-4.1-mini"],
        "embedding_models": ["text-embedding-3-small", "text-embedding-3-large"],
        "default_chat_model": "gpt-4o-mini",
        "default_embedding_model": "text-embedding-3-small",
        "pricing_per_1k": {"gpt-4o-mini": (0.00015, 0.0006), "gpt-4o": (0.0025, 0.01), "gpt-5-nano": (0.0001, 0.0004), "gpt-4.1-mini": (0.0004, 0.0016)},
    },
    "gemini": {
        "label": "Google Gemini",
        "chat_models": ["gemini-2.0-flash", "gemini-1.5-flash", "gemini-1.5-pro"],
        "embedding_models": ["text-embedding-004"],
        "default_chat_model": "gemini-2.0-flash",
        "default_embedding_model": "text-embedding-004",
        "pricing_per_1k": {"gemini-2.0-flash": (0.0001, 0.0004), "gemini-1.5-flash": (0.000075, 0.0003), "gemini-1.5-pro": (0.00125, 0.005)},
    },
    "anthropic": {
        "label": "Anthropic Claude",
        "chat_models": ["claude-3-5-haiku-latest", "claude-3-7-sonnet-latest"],
        "embedding_models": [],
        "default_chat_model": "claude-3-5-haiku-latest",
        "default_embedding_model": "",
        "pricing_per_1k": {"claude-3-5-haiku-latest": (0.0008, 0.004), "claude-3-7-sonnet-latest": (0.003, 0.015)},
    },
    "azure_openai": {
        "label": "Azure OpenAI",
        "chat_models": ["gpt-4o-mini", "gpt-4o"],
        "embedding_models": ["text-embedding-3-small"],
        "default_chat_model": "gpt-4o-mini",
        "default_embedding_model": "text-embedding-3-small",
        "pricing_per_1k": {"gpt-4o-mini": (0.00015, 0.0006), "gpt-4o": (0.0025, 0.01)},
    },
    "ollama": {
        "label": "Ollama (Local)",
        "chat_models": ["llama3.1:8b", "qwen2.5:7b", "mistral:7b"],
        "embedding_models": ["nomic-embed-text", "mxbai-embed-large"],
        "default_chat_model": "llama3.1:8b",
        "default_embedding_model": "nomic-embed-text",
        "pricing_per_1k": {"llama3.1:8b": (0.0, 0.0), "qwen2.5:7b": (0.0, 0.0), "mistral:7b": (0.0, 0.0)},
    },
}


class LLMService:
    """Centralized LLM + embedding orchestrator with fallback, budgets, and usage accounting."""

    def __init__(self) -> None:
        self._keys = load_env_provider_keys()
        self._settings = self._load_settings()
        self._telemetry = self._load_telemetry()
        self._http = httpx.Client(timeout=45.0)
        self._embed_cache: dict[str, list[float]] = {}

    def _default_provider(self) -> str:
        if self._keys["openai_key"]:
            return "openai"
        if self._keys["gemini_key"]:
            return "gemini"
        if self._keys["anthropic_key"]:
            return "anthropic"
        if self._keys["azure_key"]:
            return "azure_openai"
        return "openai"

    def _load_settings(self) -> dict[str, Any]:
        default_provider = self._default_provider()
        cat = PROVIDER_CATALOG[default_provider]
        defaults: dict[str, Any] = {
            "active_provider": default_provider,
            "model": cat["default_chat_model"],
            "embedding_provider": default_provider if cat["default_embedding_model"] else "local_hash",
            "embedding_model": cat["default_embedding_model"] or "hashed-384",
            "temperature": 0.35,
            "max_tokens": 1100,
            "context_window_chars": 18000,
            "daily_token_limit": 250000,
            "runtime_keys": {},
        }
        if AI_SETTINGS_PATH.exists():
            try:
                saved = json.loads(AI_SETTINGS_PATH.read_text(encoding="utf-8"))
                defaults.update({k: v for k, v in saved.items() if v is not None})
            except Exception:
                pass
        return defaults

    def _save_settings(self) -> None:
        AI_SETTINGS_PATH.write_text(json.dumps(self._settings, indent=2), encoding="utf-8")

    def _load_telemetry(self) -> dict[str, Any]:
        base = {
            "total_requests": 0,
            "total_prompt_tokens": 0,
            "total_completion_tokens": 0,
            "total_embedding_tokens": 0,
            "total_cost_usd": 0.0,
            "avg_latency_ms": 0.0,
            "by_provider": {},
            "recent_calls": [],
        }
        if AI_TELEMETRY_PATH.exists():
            try:
                loaded = json.loads(AI_TELEMETRY_PATH.read_text(encoding="utf-8"))
                base.update(loaded)
            except Exception:
                pass
        return base

    def _save_telemetry(self) -> None:
        try:
            AI_TELEMETRY_PATH.write_text(json.dumps(self._telemetry, indent=2), encoding="utf-8")
        except Exception:
            pass

    def _get_api_key(self, provider: str) -> str:
        rt = (self._settings.get("runtime_keys") or {}).get(provider, "")
        if rt:
            return str(rt).strip()
        key_map = {
            "openai": self._keys["openai_key"],
            "gemini": self._keys["gemini_key"],
            "anthropic": self._keys["anthropic_key"],
            "azure_openai": self._keys["azure_key"],
            "ollama": "local",
        }
        return key_map.get(provider, "")

    def get_public_config(self) -> dict[str, Any]:
        """Return safe configuration & masked provider key status (never raw keys)."""
        providers_status = {}
        for pid, meta in PROVIDER_CATALOG.items():
            raw = self._get_api_key(pid)
            configured = bool(raw) if pid != "ollama" else True
            providers_status[pid] = {
                "label": meta["label"],
                "configured": configured,
                "masked_key": mask_secret(raw) if pid != "ollama" else self._keys["ollama_url"],
                "chat_models": meta["chat_models"],
                "embedding_models": meta["embedding_models"],
            }
        return {
            "active_provider": self._settings["active_provider"],
            "model": self._settings["model"],
            "embedding_provider": self._settings["embedding_provider"],
            "embedding_model": self._settings["embedding_model"],
            "temperature": self._settings["temperature"],
            "max_tokens": self._settings["max_tokens"],
            "context_window_chars": self._settings["context_window_chars"],
            "daily_token_limit": self._settings["daily_token_limit"],
            "routed_openai_from_gemini_env": bool(self._keys.get("routed_from_gemini_env")),
            "providers": providers_status,
        }

    def update_config(self, updates: dict[str, Any]) -> dict[str, Any]:
        """Safely update active provider, model, hyperparameters, or server-side keys."""
        provider = updates.get("active_provider")
        if provider and provider in PROVIDER_CATALOG:
            self._settings["active_provider"] = provider
            if not updates.get("model"):
                self._settings["model"] = PROVIDER_CATALOG[provider]["default_chat_model"]
            if PROVIDER_CATALOG[provider]["default_embedding_model"] and not updates.get("embedding_model"):
                self._settings["embedding_provider"] = provider
                self._settings["embedding_model"] = PROVIDER_CATALOG[provider]["default_embedding_model"]

        for field in ("model", "embedding_provider", "embedding_model"):
            if updates.get(field):
                self._settings[field] = str(updates[field]).strip()
        if updates.get("temperature") is not None:
            self._settings["temperature"] = max(0.0, min(1.5, float(updates["temperature"])))
        if updates.get("max_tokens") is not None:
            self._settings["max_tokens"] = max(64, min(4096, int(updates["max_tokens"])))
        if updates.get("context_window_chars") is not None:
            self._settings["context_window_chars"] = max(2000, min(80000, int(updates["context_window_chars"])))

        api_keys = updates.get("api_keys")
        if isinstance(api_keys, dict):
            rt = dict(self._settings.get("runtime_keys") or {})
            for p, val in api_keys.items():
                if p in PROVIDER_CATALOG and isinstance(val, str) and val.strip() and "..." not in val:
                    rt[p] = val.strip()
            self._settings["runtime_keys"] = rt

        self._save_settings()
        return self.get_public_config()

    def _estimate_cost(self, provider: str, model: str, in_tok: int, out_tok: int) -> float:
        pricing = PROVIDER_CATALOG.get(provider, {}).get("pricing_per_1k", {})
        in_rate, out_rate = pricing.get(model, (0.0002, 0.0008))
        return round((in_tok / 1000.0) * in_rate + (out_tok / 1000.0) * out_rate, 6)

    def _record_usage(
        self,
        provider: str,
        model: str,
        prompt_tokens: int,
        completion_tokens: int,
        latency_ms: float,
        task: str,
        cost_usd: float | None = None,
        status: str = "ok",
    ) -> None:
        t = self._telemetry
        total_req = t["total_requests"]
        t["avg_latency_ms"] = round(((t["avg_latency_ms"] * total_req) + latency_ms) / max(1, total_req + 1), 1)
        t["total_requests"] = total_req + 1
        t["total_prompt_tokens"] += int(prompt_tokens)
        t["total_completion_tokens"] += int(completion_tokens)
        c = cost_usd if cost_usd is not None else self._estimate_cost(provider, model, prompt_tokens, completion_tokens)
        t["total_cost_usd"] = round(t["total_cost_usd"] + c, 6)

        bp = t["by_provider"].setdefault(provider, {"requests": 0, "tokens": 0, "cost_usd": 0.0})
        bp["requests"] += 1
        bp["tokens"] += int(prompt_tokens + completion_tokens)
        bp["cost_usd"] = round(bp["cost_usd"] + c, 6)

        t["recent_calls"].insert(0, {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "task": task,
            "provider": provider,
            "model": model,
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
            "latency_ms": round(latency_ms, 1),
            "cost_usd": c,
            "status": status,
        })
        t["recent_calls"] = t["recent_calls"][:40]
        self._save_telemetry()

    def get_telemetry(self) -> dict[str, Any]:
        return self._telemetry

    def _truncate_context(self, system_prompt: str, user_prompt: str) -> tuple[str, str]:
        budget = int(self._settings.get("context_window_chars", 18000))
        if len(system_prompt) + len(user_prompt) <= budget:
            return system_prompt, user_prompt
        keep_sys = min(len(system_prompt), max(1200, budget // 3))
        keep_usr = max(800, budget - keep_sys)
        return system_prompt[:keep_sys], user_prompt[:keep_usr]

    def chat(
        self,
        user_prompt: str,
        system_prompt: str = "You are ResumeAuto AI, an accurate recruitment engineering assistant.",
        task: str = "general",
        temperature: float | None = None,
        max_tokens: int | None = None,
        json_mode: bool = False,
    ) -> dict[str, Any]:
        """Execute LLM completion against active provider with telemetry & token guard."""
        provider = self._settings["active_provider"]
        model = self._settings["model"]
        temp = self._settings["temperature"] if temperature is None else float(temperature)
        max_tok = self._settings["max_tokens"] if max_tokens is None else int(max_tokens)
        sys_p, usr_p = self._truncate_context(system_prompt, user_prompt)

        total_used = self._telemetry["total_prompt_tokens"] + self._telemetry["total_completion_tokens"]
        if total_used >= int(self._settings.get("daily_token_limit", 250000)):
            return {
                "ok": False,
                "error": "Configured token budget reached. Increase daily_token_limit in AI Settings.",
                "text": "",
                "provider": provider,
                "model": model,
                "usage": {"prompt_tokens": 0, "completion_tokens": 0, "cost_usd": 0.0},
            }

        key = self._get_api_key(provider)
        start = time.perf_counter()

        try:
            if not key and provider != "ollama":
                raise RuntimeError(f"No API key configured for provider '{provider}'")

            if provider in ("openai", "azure_openai"):
                text, in_tok, out_tok = self._call_openai_compat(provider, model, key, sys_p, usr_p, temp, max_tok, json_mode)
            elif provider == "gemini":
                text, in_tok, out_tok = self._call_gemini(model, key, sys_p, usr_p, temp, max_tok, json_mode)
            elif provider == "anthropic":
                text, in_tok, out_tok = self._call_anthropic(model, key, sys_p, usr_p, temp, max_tok)
            elif provider == "ollama":
                text, in_tok, out_tok = self._call_ollama(model, sys_p, usr_p, temp, max_tok, json_mode)
            else:
                raise RuntimeError(f"Unsupported provider: {provider}")

            latency = (time.perf_counter() - start) * 1000.0
            cost = self._estimate_cost(provider, model, in_tok, out_tok)
            self._record_usage(provider, model, in_tok, out_tok, latency, task, cost_usd=cost, status="ok")
            return {
                "ok": True,
                "text": text,
                "provider": provider,
                "model": model,
                "latency_ms": round(latency, 1),
                "usage": {"prompt_tokens": in_tok, "completion_tokens": out_tok, "cost_usd": cost},
            }
        except Exception as exc:
            latency = (time.perf_counter() - start) * 1000.0
            self._record_usage(provider, model, 0, 0, latency, task, cost_usd=0.0, status=f"error: {str(exc)[:80]}")
            return {
                "ok": False,
                "error": str(exc),
                "text": "",
                "provider": provider,
                "model": model,
                "latency_ms": round(latency, 1),
                "usage": {"prompt_tokens": 0, "completion_tokens": 0, "cost_usd": 0.0},
            }

    def _call_openai_compat(
        self, provider: str, model: str, key: str, sys_p: str, usr_p: str, temp: float, max_tok: int, json_mode: bool
    ) -> tuple[str, int, int]:
        if provider == "azure_openai":
            ep = self._keys["azure_endpoint"].rstrip("/")
            dep = self._keys["azure_deployment"] or model
            if not ep:
                raise RuntimeError("AZURE_OPENAI_ENDPOINT not configured")
            url = f"{ep}/openai/deployments/{dep}/chat/completions?api-version=2024-08-01-preview"
            headers = {"api-key": key, "Content-Type": "application/json"}
        else:
            url = "https://api.openai.com/v1/chat/completions"
            headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}

        payload: dict[str, Any] = {
            "model": model,
            "messages": [
                {"role": "system", "content": sys_p},
                {"role": "user", "content": usr_p},
            ],
            "temperature": temp,
            "max_tokens": max_tok,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        resp = self._http.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            raise RuntimeError(f"{provider} HTTP {resp.status_code}: {resp.text[:220]}")
        data = resp.json()
        content = data["choices"][0]["message"]["content"].strip()
        usage = data.get("usage") or {}
        in_tok = int(usage.get("prompt_tokens") or len(sys_p + usr_p) // 4)
        out_tok = int(usage.get("completion_tokens") or len(content) // 4)
        return content, in_tok, out_tok

    def _call_gemini(
        self, model: str, key: str, sys_p: str, usr_p: str, temp: float, max_tok: int, json_mode: bool
    ) -> tuple[str, int, int]:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}"
        gen_cfg: dict[str, Any] = {"temperature": temp, "maxOutputTokens": max_tok}
        if json_mode:
            gen_cfg["responseMimeType"] = "application/json"
        payload = {
            "systemInstruction": {"parts": [{"text": sys_p}]},
            "contents": [{"parts": [{"text": usr_p}]}],
            "generationConfig": gen_cfg,
        }
        resp = self._http.post(url, json=payload)
        if resp.status_code >= 400:
            raise RuntimeError(f"Gemini HTTP {resp.status_code}: {resp.text[:220]}")
        data = resp.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
        meta = data.get("usageMetadata") or {}
        in_tok = int(meta.get("promptTokenCount") or len(sys_p + usr_p) // 4)
        out_tok = int(meta.get("candidatesTokenCount") or len(text) // 4)
        return text, in_tok, out_tok

    def _call_anthropic(self, model: str, key: str, sys_p: str, usr_p: str, temp: float, max_tok: int) -> tuple[str, int, int]:
        url = "https://api.anthropic.com/v1/messages"
        headers = {"x-api-key": key, "anthropic-version": "2023-06-01", "Content-Type": "application/json"}
        payload = {
            "model": model,
            "max_tokens": max_tok,
            "temperature": temp,
            "system": sys_p,
            "messages": [{"role": "user", "content": usr_p}],
        }
        resp = self._http.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            raise RuntimeError(f"Anthropic HTTP {resp.status_code}: {resp.text[:220]}")
        data = resp.json()
        text = "".join(b.get("text", "") for b in data.get("content", [])).strip()
        usage = data.get("usage") or {}
        return text, int(usage.get("input_tokens") or 0), int(usage.get("output_tokens") or 0)

    def _call_ollama(self, model: str, sys_p: str, usr_p: str, temp: float, max_tok: int, json_mode: bool) -> tuple[str, int, int]:
        base = self._keys["ollama_url"].rstrip("/")
        url = f"{base}/api/chat"
        payload: dict[str, Any] = {
            "model": model,
            "stream": False,
            "messages": [{"role": "system", "content": sys_p}, {"role": "user", "content": usr_p}],
            "options": {"temperature": temp, "num_predict": max_tok},
        }
        if json_mode:
            payload["format"] = "json"
        resp = self._http.post(url, json=payload)
        if resp.status_code >= 400:
            raise RuntimeError(f"Ollama HTTP {resp.status_code}: {resp.text[:220]}")
        data = resp.json()
        text = (data.get("message") or {}).get("content", "").strip()
        return text, int(data.get("prompt_eval_count") or 0), int(data.get("eval_count") or 0)

    @staticmethod
    def _local_hash_embedding(text: str, dim: int = 384) -> list[float]:
        """Deterministic L2-normalized semantic projection when external embedding API is offline."""
        vec = np.zeros(dim, dtype=np.float32)
        lower = (text or "").lower()
        tokens = [t for t in lower.replace(",", " ").replace("\n", " ").split() if len(t) >= 2]
        features = list(tokens)
        for tok in tokens:
            if len(tok) >= 4:
                for i in range(len(tok) - 2):
                    features.append(tok[i : i + 3])
        if not features:
            return vec.tolist()
        for feat in features:
            h = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            idx = int.from_bytes(h[:4], "little") % dim
            sign = 1.0 if (h[4] & 1) == 0 else -1.0
            weight = 1.4 if len(feat) > 3 else 0.7
            vec[idx] += sign * weight
        norm = float(np.linalg.norm(vec))
        if norm > 0:
            vec /= norm
        return vec.tolist()

    def embed_texts(self, texts: list[str]) -> tuple[list[list[float]], str]:
        """
        Generate dense vector embeddings via OpenAI / Gemini / Ollama, with deterministic fallback.
        Returns (vectors, backend_label).
        """
        if not texts:
            return [], "none"
        provider = self._settings.get("embedding_provider") or self._settings["active_provider"]
        model = self._settings.get("embedding_model") or "text-embedding-3-small"

        # Check cache for all inputs
        results: list[list[float] | None] = [None] * len(texts)
        missing_indices: list[int] = []
        for idx, t in enumerate(texts):
            cache_key = hashlib.sha1(f"{provider}:{model}:{t}".encode("utf-8")).hexdigest()
            if cache_key in self._embed_cache:
                results[idx] = self._embed_cache[cache_key]
            else:
                missing_indices.append(idx)

        if not missing_indices:
            return [r for r in results if r is not None], f"{provider}:{model}:cached"

        missing_texts = [texts[i][:6000] for i in missing_indices]
        key = self._get_api_key(provider) if provider in ("openai", "gemini", "azure_openai") else ""

        try:
            vecs: list[list[float]] = []
            if provider == "openai" and key:
                resp = self._http.post(
                    "https://api.openai.com/v1/embeddings",
                    headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                    json={"model": model, "input": missing_texts},
                )
                if resp.status_code < 400:
                    data = resp.json()
                    vecs = [item["embedding"] for item in sorted(data["data"], key=lambda x: x["index"])]
                    tok = int((data.get("usage") or {}).get("total_tokens") or 0)
                    self._telemetry["total_embedding_tokens"] += tok
                    self._save_telemetry()
            elif provider == "gemini" and key:
                for chunk_text in missing_texts:
                    resp = self._http.post(
                        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:embedContent?key={key}",
                        json={"content": {"parts": [{"text": chunk_text}]}},
                    )
                    if resp.status_code < 400:
                        vecs.append(resp.json()["embedding"]["values"])
            elif provider == "ollama":
                base = self._keys["ollama_url"].rstrip("/")
                resp = self._http.post(f"{base}/api/embed", json={"model": model, "input": missing_texts})
                if resp.status_code < 400:
                    vecs = resp.json().get("embeddings", [])

            if len(vecs) == len(missing_indices):
                for pos, orig_idx in enumerate(missing_indices):
                    norm = math.sqrt(sum(v * v for v in vecs[pos])) or 1.0
                    unit = [v / norm for v in vecs[pos]]
                    results[orig_idx] = unit
                    ck = hashlib.sha1(f"{provider}:{model}:{texts[orig_idx]}".encode("utf-8")).hexdigest()
                    self._embed_cache[ck] = unit
                return [r for r in results if r is not None], f"{provider}:{model}"
        except Exception:
            pass

        # Fallback to deterministic local L2 vector embeddings (dim=384)
        for orig_idx in missing_indices:
            results[orig_idx] = self._local_hash_embedding(texts[orig_idx])
        return [r for r in results if r is not None], "local_hash:384"


llm_service = LLMService()
