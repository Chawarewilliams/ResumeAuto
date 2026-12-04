# ResumeAuto V9 — Environment Setup Guide

## 1. Prerequisites
- **Node.js**: v20+ recommended (`npm` included).
- **Python**: Python 3.12+ (verified on Python 3.14.6 in `ai_service/.venv`).
- **uv** (Python package/venv manager): Recommended for managing `ai_service/.venv` cleanly.
- **OS**: Verified on Windows (PowerShell).

## 2. Node.js Dependencies Setup
From `d:\Projects\ResumeAuto`:
```powershell
npm install
```
Installed dependencies (`package.json`): `express`, `nodemailer`, `imap`, `mailparser`, `dotenv`, `jsdom` (with dev dependency `nodemon`).

## 3. Python AI Service Setup (`ai_service/`)
Using `uv` (recommended):
```powershell
cd d:\Projects\ResumeAuto\ai_service
uv sync
```
This installs `pyproject.toml` dependencies into `ai_service/.venv`, including `fastapi`, `uvicorn[standard]`, `httpx`, `pydantic`, `python-dotenv`, `python-multipart`, `numpy`, `pypdf`, `python-docx`, `langchain`, `langchain-core`, `langgraph`, and `pytest`.

## 4. Environment Variables (`.env`)
Copy `.env.example` to `.env` in `d:\Projects\ResumeAuto\` (`npm run setup`) and fill in your credentials locally (never commit `.env`):

### Core Email & Dashboard Settings
- `GMAIL_ADDRESS` / `GMAIL_APP_PASSWORD` (+ optional `_2` second sender account)
- `EMAIL_SPEED`, `MAX_RETRIES`, `RETRY_DELAY`, `DAILY_LIMIT`
- `ATTACHMENT_PATH`, `ATTACHMENT_ENABLED`
- `DASHBOARD_PORT` (default `3000`)
- `TRACKING_BASE_URL`, `AUTO_DRIP_FOLLOWUP`, `AUTO_IMAP_POLL`

### V9 AI Service & Provider Keys
- `AI_SERVICE_PORT` (optional, default `8001`)
- `OPENAI_API_KEY` (OpenAI chat/embeddings)
- `GEMINI_API_KEY` (Google Gemini — note: AI service loads both OpenAI/Gemini keys cleanly from `.env`)
- `ANTHROPIC_API_KEY` (Claude models)
- `AZURE_OPENAI_API_KEY` (+ optional Azure endpoint/deployment config)
- Ollama requires no API key when running locally on default port `11434`.

## 5. Running the Platform
### Option A — Unified Auto-Supervised Launch (Recommended)
```powershell
cd d:\Projects\ResumeAuto
npm start
```
Starts `send_emails.js` on `http://localhost:3000` and automatically spawns and supervises `ai_service` on `http://127.0.0.1:8001` via `ai_service/.venv`.

### Option B — Running AI Service Manually (for standalone debugging/testing)
```powershell
cd d:\Projects\ResumeAuto\ai_service
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8001 --reload
```

## 6. Running Tests
- **Node regression suite (all 9 suites)**:
  ```powershell
  cd d:\Projects\ResumeAuto
  npm test
  ```
- **Python AI Engine pytest suite**:
  ```powershell
  cd d:\Projects\ResumeAuto\ai_service
  .\.venv\Scripts\pytest.exe tests\test_ai_engine.py -v
  ```
