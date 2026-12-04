# ResumeAuto — Complete Audit of Existing Features (Baseline Inventory)

> Audited directly from `send_emails.js`, `index.html`, `engine/*.js`, `ai_service/`, and workspace data stores. All existing routes, UI panels, modals, engines, and test suites listed here MUST remain 100% intact during additive upgrades.

## 1. Architecture Overview
- **Primary Web & Outreach Backend:** Node.js + Express v5 (`send_emails.js`, default port `3000`) serving compressed `index.html` and 175 HTTP endpoints + WebSocket live telemetry.
- **Modular Core Engines (`engine/`):** 25 independent CommonJS modules for duplicate prevention, 6-month cooldown, SMTP rotation, warmup, A/B testing, multi-touch drip follow-ups, safety verification, resume selection, job matching, interview tracking, and multi-track role switching.
- **AI Microservice (`ai_service/`):** FastAPI + LangChain + LangGraph microservice (port `8001`, proxied via `/api/ai-engine/*`) with SQLite Vector + FTS5 RAG (`data/rag_store.db`), Remotive/Arbeitnow job discovery, and multi-provider LLM router.
- **Data Stores:** File-backed atomic JSON & TXT persistence (`jobs.json`, `recruiters.json`, `candidate_profile.json`, `role_sections.json`, `templates.json`, `template_slots.json`, `settings.json`, `sent_log.txt`, `suppression_list.json`, `blocked_domains.json`, `ab_testing.json`, `drip_sequences.json`, `interviews.json`, `activity_log.json`, `warmup_state.json`, `funnel_data.json`, `all_hr_mails.txt`, `emails*.txt`, 5 `.pdf` resumes).

## 2. Frontend UI Pages, Panels & Modals (`index.html`)
- **14 Navigation Panels:**
  1. `panel-dashboard` — AI Outreach Command Center, 8 KPI cards, progress bar, milestone timeline, Multi-Role Profile Hub (`Data Analyst`, `Python Developer`, `Full Stack Developer`, `AI Developer`), Quick Campaign Paste, Six-Month Cooldown Guard, Autopilot orb & controls, Live Engine Stream.
  2. `panel-ai` — AI Intelligence Center (Central Assistant + 7 LangGraph Agents, RAG & Doc Chat, Resume & Job Match AI, Email/Recruiter/Analytics AI, LLM Providers & Costs).
  3. `panel-analytics` — Delivery trends, hourly heatmap, domain reputation, A/B split testing, conversion funnel.
  4. `panel-activity` — Campaign & SMTP health, worker telemetry, event audit logs.
  5. `panel-emails` — Queue `.txt` file editor, email records table, compose trigger.
  6. `panel-template` — Template Studio, 6 slots, AI subject rotation, A/B test editor, preview.
  7. `panel-inbox` — IMAP recruiter reply classification, calendar scheduling (`.ics` & Google Calendar link).
  8. `panel-mailstore` — Mail Store & Lead Intelligence, unstructured text extractor, pitch studio.
  9. `panel-matching` — Candidate profile settings, multi-resume profiles, job match preview.
  10. `panel-recruiters` — Verified Recruiter Directory, suppression & opt-out list, blocked domains management.
  11. `panel-jobs` — Jobs pipeline, CSV/API ingestion, match scores, follow-up triggers.
  12. `panel-interviews` — Interview pipeline tracking & scheduling.
  13. `panel-settings` — SMTP accounts, daily limits, speed presets, business hours, webhook/Telegram alerts, backup/restore.
  14. `panel-campaigns` — Campaign Hub & Multi-Role Outreach route.
- **Interactive Modals:** `home-leads-editor-modal`, `ms-pitch-modal`, `completion-modal`, `verify-queue-modal`, `instant-lock-modal`, `direct-send-modal`, `schedule-modal`, `followup-modal`, `import-csv-modal`, `job-match-modal`, `email-composer-modal`, `add-job-modal`, and `global-command-palette` (`Ctrl+K`).
- **317 inline click handlers** preserving full UI interactivity.

## 3. Core Engine Modules (`engine/*.js`)
- `duplicateShield.js` — Strict zero-duplicate lock & historical `sent_log.txt` shield.
- `safetyEngine.js` — Syntax, personal/disposable domain blocking, suppression check, concurrent in-flight send mutex, batch import evaluation.
- `roleSections.js` — 4 role tracks with isolated templates, sender identities, PDF resumes, and `.txt` queues (mtime-cached).
- `abTesting.js` — Traffic splitting (`A`/`B`), open/reply attribution, confidence winner detection, auto-promotion.
- `dripEngine.js` — 4-step follow-up sequences and offset scheduling.
- `matchingEngine.js` & `resumeManager.js` — Weighted job scoring + resume profile selection.
- `recruiterModel.js`, `jobModel.js`, `interviewModel.js`, `suppression.js`, `activityLogger.js`, `storage.js`.
- `spintaxEngine.js`, `spamScorer.js`, `multiSmtp.js`, `warmupEngine.js`, `bounceHandler.js`, `replyClassifier.js`, `sendTimeOptimizer.js`, `campaignScheduler.js`, `funnelAnalytics.js`, `reportExporter.js`, `wsManager.js`.

## 4. Backend API Surface
- **175 Express Endpoints (`send_emails.js`)**: Covers campaign controls (`/api/control`, `/api/autopilot/*`, `/api/emergency-stop`), queues (`/api/emails*`, `/api/campaign/*`, `/api/cooldown/*`), safety (`/api/safety/*`, `/api/suppression`, `/api/verifier/*`), role tracks (`/api/sections*`), templates (`/api/template*`, `/api/ab-test*`, `/api/drip/*`), CRM (`/api/jobs*`, `/api/recruiters`, `/api/interviews*`), analytics (`/api/analytics*`, `/api/v10/*`, `/api/funnel/stats`, `/api/milestones`), inbox/tracking (`/api/inbox/*`, `/api/track/*`), settings/backups (`/api/settings`, `/api/backup/*`), and AI proxy (`/api/ai-engine`).
- **25 FastAPI Endpoints (`ai_service/main.py`)**: Covers health, LangGraph assistant/agents (`/ai/assistant/chat`, `/ai/agents/*`), Hybrid RAG (`/ai/rag/*`), multi-provider LLM & telemetry (`/ai/providers`, `/ai/telemetry`), Resume AI (`/ai/resume/*`), Matching & Live Jobs (`/ai/jobs/*`), Recruiter Intelligence, Email Generation, and Analytics Insights.

## 5. Baseline Test Suites
- **Node.js (`npm test`):** 9 chained suites (`test_role_sections.js`, `test_sections_api.js`, `test_apex_v10.js`, `test_apex_api.js`, `test_duplicate_shield.js`, `test_safety_engine.js`, `test_engine.js`, `test_server_e2e.js`, `test_ab_and_drip.js`).
- **Python AI (`ai_service/tests/test_ai_engine.py`):** 4 suites covering security, Hybrid RAG, domain AI services, LangGraph orchestrator, and FastAPI endpoints.
