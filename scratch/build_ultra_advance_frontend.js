const fs = require('fs');
const path = require('path');
const vm = require('vm');

const indexPath = path.join(__dirname, '..', 'index.html');
let indexHtml = fs.readFileSync(indexPath, 'utf8');

// 1. Upgrade the Mail Store HTML Panel in index.html
const PANEL_START = '  <!-- ══════════ ULTRA MAIL STORE & SENT ANALYSIS TAB ══════════ -->';
const PANEL_END = '<!-- ═══ v7.0: QUICK ACTIONS FAB ═══ -->';

const pStart = indexHtml.indexOf(PANEL_START);
const pEnd = indexHtml.indexOf(PANEL_END);

const NEW_MAILSTORE_PANEL = `  <!-- ══════════ ULTRA MAIL STORE & SENT ANALYSIS TAB ══════════ -->
  <div id="panel-mailstore" class="tab-panel">
    <div style="max-width:1140px;margin:0 auto">

      <!-- Hero Header -->
      <div style="background:linear-gradient(135deg,rgba(34,211,238,0.12),rgba(129,140,248,0.09));border:1px solid rgba(34,211,238,0.28);border-radius:20px;padding:26px 30px;margin-bottom:20px;position:relative;overflow:hidden">
        <div style="position:absolute;inset:0;background:radial-gradient(circle 380px at 85% 50%,rgba(129,140,248,0.14),transparent);pointer-events:none"></div>
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:16px;margin-bottom:18px">
          <div style="display:flex;align-items:center;gap:16px">
            <div style="width:54px;height:54px;border-radius:16px;background:linear-gradient(135deg,rgba(34,211,238,0.28),rgba(129,140,248,0.22));border:1px solid rgba(34,211,238,0.45);display:flex;align-items:center;justify-content:center;font-size:26px;box-shadow:0 0 24px rgba(34,211,238,0.25)">&#x1F50D;</div>
            <div>
              <div style="font-size:22px;font-weight:900;color:var(--text);letter-spacing:-0.3px">Ultra Mail Store &amp; Sent Intelligence</div>
              <div style="font-size:12px;color:var(--text-dim);margin-top:2px">Deep deliverability audit across sent logs, application tracker &amp; colleague history with 0ms in-memory indexing &amp; AI Pitch Studio.</div>
            </div>
          </div>
          <div style="display:flex;gap:10px;align-items:center">
            <span style="font-size:11px;padding:6px 14px;border-radius:20px;background:rgba(52,211,153,0.14);border:1px solid rgba(52,211,153,0.35);color:var(--green);font-weight:800">&#x1F6E1;&#xFE0F; Zero-Duplicate Shield ACTIVE</span>
            <button class="btn btn-ghost" onclick="loadMailStoreUI()" style="padding:6px 14px;font-size:12px">&#x1F504; Refresh</button>
          </div>
        </div>

        <!-- Metric Ribbon -->
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(180px, 1fr));gap:12px">
          <div style="background:rgba(0,0,0,0.35);border:1px solid rgba(255,255,255,0.07);border-radius:14px;padding:12px 16px">
            <div style="font-size:10px;color:var(--text-dim);text-transform:uppercase;letter-spacing:0.8px;margin-bottom:4px">&#x1F4EC; Total Sent Emails</div>
            <div style="font-size:24px;font-weight:900;color:var(--cyan);font-family:var(--mono)" id="ms-stat-sent">&#x2014;</div>
          </div>
          <div style="background:rgba(0,0,0,0.35);border:1px solid rgba(255,255,255,0.07);border-radius:14px;padding:12px 16px">
            <div style="font-size:10px;color:var(--text-dim);text-transform:uppercase;letter-spacing:0.8px;margin-bottom:4px">&#x1F465; Recruiter DB Leads</div>
            <div style="font-size:24px;font-weight:900;color:var(--accent);font-family:var(--mono)" id="ms-stat-recruiters">&#x2014;</div>
          </div>
          <div style="background:rgba(0,0,0,0.35);border:1px solid rgba(255,255,255,0.07);border-radius:14px;padding:12px 16px">
            <div style="font-size:10px;color:var(--text-dim);text-transform:uppercase;letter-spacing:0.8px;margin-bottom:4px">&#x1F4CB; Active Queue (emails.txt)</div>
            <div style="font-size:24px;font-weight:900;color:var(--yellow);font-family:var(--mono)" id="ms-stat-queue">&#x2014;</div>
          </div>
          <div style="background:rgba(0,0,0,0.35);border:1px solid rgba(255,255,255,0.07);border-radius:14px;padding:12px 16px">
            <div style="font-size:10px;color:var(--text-dim);text-transform:uppercase;letter-spacing:0.8px;margin-bottom:4px">&#x26A1; Engine Latency</div>
            <div style="font-size:18px;font-weight:800;color:var(--green);margin-top:4px">&#x26A1; &lt; 1ms In-Memory</div>
          </div>
        </div>
      </div>

      <!-- Sub-Navigation Pills -->
      <div style="display:flex;gap:8px;margin-bottom:18px;border-bottom:1px solid var(--border);padding-bottom:12px">
        <button class="btn btn-b" id="ms-subtab-single" onclick="mailStoreSwitchSubTab('single')" style="font-size:12px;border-radius:10px">&#x1F50D; Single Email Deep Audit &amp; Add</button>
        <button class="btn btn-ghost" id="ms-subtab-batch" onclick="mailStoreSwitchSubTab('batch')" style="font-size:12px;border-radius:10px">&#x26A1; Bulk Paste &amp; Batch Analyzer</button>
        <button class="btn btn-ghost" id="ms-subtab-history" onclick="mailStoreSwitchSubTab('history')" style="font-size:12px;border-radius:10px">&#x1F4DC; Full Sent History Archive</button>
      </div>

      <!-- ════════ VIEW 1: SINGLE EMAIL DEEP AUDIT & STORE ════════ -->
      <div id="ms-view-single">
        <!-- Search Box -->
        <div class="card" style="margin-bottom:18px;padding:20px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
            <div style="font-size:13px;font-weight:700;color:var(--text)">&#x1F50E; Instant Live Email Deliverability &amp; History Lookup</div>
            <div style="font-size:11px;color:var(--cyan);font-weight:600" id="ms-live-timing">⚡ 0ms Client Cache Active</div>
          </div>
          <div style="position:relative">
            <input id="ms-single-input" class="form-input"
              style="padding-left:44px;padding-right:120px;font-size:15px;height:50px;border-color:rgba(34,211,238,0.45);border-radius:12px;background:rgba(0,0,0,0.3)"
              placeholder="Type any email address (e.g. spruha.bhagde@zensar.com or recruiter@google.com)..."
              oninput="mailStoreDebounceSingle(this.value)"
              onkeydown="if(event.key==='Enter')mailStoreSingleLookup(this.value)"
            />
            <div style="position:absolute;left:14px;top:50%;transform:translateY(-50%);font-size:18px;pointer-events:none">&#x1F4E7;</div>
            <button class="btn btn-b" onclick="mailStoreSingleLookup(document.getElementById('ms-single-input').value)"
              style="position:absolute;right:8px;top:7px;height:36px;border-radius:8px">&#x26A1; Audit Now</button>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;font-size:11px;color:var(--text-dim)">
            <div>Checks sent_log.txt, jobs.json, recruiters.json, suppression lists, active queue &amp; domain colleagues.</div>
            <div style="display:flex;gap:8px">
              <span style="cursor:pointer;color:var(--cyan);text-decoration:underline" onclick="document.getElementById('ms-single-input').value='spruha.bhagde@zensar.com';mailStoreSingleLookup('spruha.bhagde@zensar.com')">Try Sent Email</span>
              <span>&bull;</span>
              <span style="cursor:pointer;color:var(--green);text-decoration:underline" onclick="document.getElementById('ms-single-input').value='fresh.recruiter@hypergrowth.ai';mailStoreSingleLookup('fresh.recruiter@hypergrowth.ai')">Try Fresh Email</span>
            </div>
          </div>
        </div>

        <!-- Verdict Banner -->
        <div id="ms-single-verdict" style="display:none;margin-bottom:18px"></div>

        <!-- Deep Details Grid -->
        <div id="ms-single-details" style="display:none;margin-bottom:18px">
          <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(320px, 1fr));gap:14px">
            <!-- Sent Records Card & Visual Timeline -->
            <div class="card" style="padding:16px">
              <div style="font-size:12px;font-weight:800;color:var(--accent);text-transform:uppercase;letter-spacing:0.8px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between">
                <span>&#x1F4C5; Sent History &amp; Timeline</span>
                <span id="ms-single-sent-count" style="font-size:11px;color:var(--text-dim)"></span>
              </div>
              <div id="ms-single-sent-body" style="font-size:12px"></div>
            </div>

            <!-- Colleague & Domain Intelligence Card -->
            <div class="card" style="padding:16px">
              <div style="font-size:12px;font-weight:800;color:var(--yellow);text-transform:uppercase;letter-spacing:0.8px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between">
                <span>&#x1F3E2; Company &amp; Colleague Touchpoints</span>
                <span id="ms-single-colleague-count" style="font-size:11px;color:var(--text-dim)"></span>
              </div>
              <div id="ms-single-colleague-body" style="font-size:12px"></div>
            </div>
          </div>
        </div>

        <!-- Quick Store & AI Pitch Card -->
        <div class="card" id="ms-single-store-card" style="display:none;padding:20px;border:1px solid rgba(99,102,241,0.28)">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;flex-wrap:wrap;gap:8px">
            <div>
              <div style="font-size:14px;font-weight:800;color:var(--text)">&#x1F4BE; Store in Mail Store &amp; Lead Directory</div>
              <div style="font-size:11px;color:var(--text-dim)">Save recruiter lead details or add directly to campaign queue.</div>
            </div>
            <button class="btn btn-p" onclick="mailStoreOpenPitchStudioUI()" style="font-size:11px;padding:6px 12px">&#x2728; AI Cold Outreach Pitch Studio</button>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(200px, 1fr));gap:12px;margin-bottom:12px">
            <div>
              <label class="form-label">Recruiter / Contact Name</label>
              <input id="ms-store-name" class="form-input" placeholder="e.g. Sarah Jenkins" />
            </div>
            <div>
              <label class="form-label">Company Name</label>
              <input id="ms-store-company" class="form-input" placeholder="e.g. Acme Corp" />
            </div>
            <div>
              <label class="form-label">Job Title / Role</label>
              <input id="ms-store-role" class="form-input" value="Technical Recruiter" />
            </div>
          </div>
          <div style="margin-bottom:14px">
            <label class="form-label">Notes / Source</label>
            <input id="ms-store-notes" class="form-input" placeholder="e.g. LinkedIn outreach lead, hiring for Python Senior Dev" />
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;border-top:1px solid var(--border);padding-top:14px">
            <label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;color:var(--text-dim)">
              <input type="checkbox" id="ms-store-strict" checked style="accent-color:var(--cyan)" />
              Strict Duplicate Shield (Block if already sent)
            </label>
            <div style="display:flex;gap:8px">
              <button class="btn btn-ghost" onclick="mailStoreSaveSingle('recruiters')">&#x1F4BE; Save to Recruiter DB</button>
              <button class="btn btn-b" onclick="mailStoreSaveSingle('both')">&#x1F680; Save &amp; Add to Queue</button>
            </div>
          </div>
        </div>
      </div>

      <!-- ════════ VIEW 2: BULK PASTE & BATCH ANALYZER ════════ -->
      <div id="ms-view-batch" style="display:none">
        <div class="card" style="padding:22px;margin-bottom:18px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
            <div>
              <div style="font-size:14px;font-weight:800;color:var(--text)">&#x26A1; Multi-Email Batch Analyzer &amp; Auto-Clean</div>
              <div style="font-size:11px;color:var(--text-dim);margin-top:2px">Paste raw email lists, CSV dumps, or drag-and-drop file. Extracts emails and runs parallel deliverability audits.</div>
            </div>
            <div style="display:flex;gap:8px">
              <button class="btn btn-ghost" onclick="mailStoreFillSampleBatch()" style="font-size:11px;padding:4px 10px">&#x1F4A1; Load Sample</button>
              <button class="btn btn-ghost" onclick="document.getElementById('ms-batch-text').value=''" style="font-size:11px;padding:4px 10px">&#x1F9F9; Clear</button>
            </div>
          </div>

          <!-- Drag and Drop Zone -->
          <div id="ms-drop-zone"
            style="border:2px dashed rgba(99,102,241,0.35);border-radius:12px;padding:16px;text-align:center;margin-bottom:12px;background:rgba(0,0,0,0.2);cursor:pointer;transition:all .2s"
            ondragover="event.preventDefault();this.style.borderColor='var(--cyan)';this.style.background='rgba(34,211,238,0.08)'"
            ondragleave="this.style.borderColor='rgba(99,102,241,0.35)';this.style.background='rgba(0,0,0,0.2)'"
            ondrop="mailStoreHandleDrop(event)"
            onclick="document.getElementById('ms-file-input').click()">
            <input type="file" id="ms-file-input" style="display:none" accept=".csv,.txt" onchange="mailStoreHandleFileSelect(event)" />
            <div style="font-size:24px;margin-bottom:4px">&#x1F4C2;</div>
            <div style="font-size:12px;font-weight:700;color:var(--text)">Drop CSV or TXT lead file here, or click to browse</div>
            <div style="font-size:11px;color:var(--text-dim);margin-top:2px">Automatically extracts and normalizes emails from spreadsheets &amp; documents</div>
          </div>

          <textarea id="ms-batch-text" class="form-textarea"
            style="height:140px;font-family:var(--mono);font-size:12px;line-height:1.5;margin-bottom:12px"
            placeholder="Paste emails here (one per line, comma separated, or raw text with emails)...&#10;Example:&#10;spruha.bhagde@zensar.com&#10;john.doe@google.com, Senior Recruiter&#10;talent@freshstartup2026.com&#10;alex@amazon.com"></textarea>
          
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
            <div style="font-size:11px;color:var(--text-dim)">Automatically detects and extracts all valid email formats.</div>
            <button class="btn btn-b" onclick="mailStoreRunBatchAudit()" style="padding:8px 20px;font-size:13px;font-weight:700">&#x26A1; Run Deep Batch Audit</button>
          </div>
        </div>

        <!-- Batch Summary Banner -->
        <div id="ms-batch-summary" style="display:none;margin-bottom:18px" class="card">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:14px">
            <div style="display:flex;gap:8px;flex-wrap:wrap" id="ms-batch-chips"></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn btn-g" onclick="mailStoreSaveBatchFresh()" style="font-size:12px;font-weight:700">&#x2728; Store &amp; Queue FRESH Only (Zero Duplicate)</button>
              <button class="btn btn-ghost" onclick="mailStoreCopyFresh()" style="font-size:12px">&#x1F4CB; Copy Fresh</button>
              <button class="btn btn-ghost" onclick="mailStoreExportBatchCSV()" style="font-size:12px">&#x1F4E5; Export CSV</button>
            </div>
          </div>
          <!-- Results Table -->
          <div style="overflow-x:auto">
            <table class="jobs-table" style="font-size:12px;margin:0">
              <thead>
                <tr>
                  <th>Recipient Email</th>
                  <th>Company / Domain</th>
                  <th>Quality Score</th>
                  <th>Audit Status</th>
                  <th>Sent History Details</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody id="ms-batch-table-body"></tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- ════════ VIEW 3: FULL SENT HISTORY ARCHIVE ════════ -->
      <div id="ms-view-history" style="display:none">
        <div class="card" style="padding:20px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;flex-wrap:wrap;gap:10px">
            <div>
              <div style="font-size:14px;font-weight:800;color:var(--text)">&#x1F4DC; Master Sent Email Archive (1,600+ Dispatches)</div>
              <div style="font-size:11px;color:var(--text-dim)">Complete chronological record with 0ms in-memory search and touchpoint inspection.</div>
            </div>
            <div style="display:flex;gap:8px;align-items:center">
              <input id="ms-history-search" class="form-input" placeholder="Search email, company, date..."
                style="width:240px;height:34px;font-size:12px" oninput="mailStoreDebounceHistory(this.value)" />
              <button class="btn btn-ghost" onclick="mailStoreLoadHistory(1)" style="padding:5px 12px;font-size:12px">&#x1F504; Refresh</button>
            </div>
          </div>

          <div style="overflow-x:auto;margin-bottom:14px">
            <table class="jobs-table" style="font-size:12px;margin:0">
              <thead>
                <tr>
                  <th>Recipient Email</th>
                  <th>Company</th>
                  <th>Date Sent</th>
                  <th>Dispatch Hour</th>
                  <th>Open / Click Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody id="ms-history-table-body">
                <tr><td colspan="6" style="text-align:center;padding:24px;color:var(--text-dim)">Loading sent history...</td></tr>
              </tbody>
            </table>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--text-dim)">
            <div id="ms-history-pagination-info">Showing page 1</div>
            <div style="display:flex;gap:6px" id="ms-history-pagination-btns"></div>
          </div>
        </div>
      </div>

    </div>
  </div>

  <!-- ══════════ AI COLD PITCH STUDIO MODAL ══════════ -->
  <div id="ms-pitch-modal" class="modal-overlay hidden">
    <div class="glass" style="max-width:620px;width:94%;background:var(--card-solid);border:1px solid var(--accent);border-radius:18px;padding:24px;box-shadow:var(--shadow-lg);max-height:90vh;overflow-y:auto">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
        <div style="font-size:16px;font-weight:900;color:var(--text);display:flex;align-items:center;gap:8px">
          <span>&#x2728;</span> AI Cold Outreach Pitch Studio
        </div>
        <button class="btn btn-ghost" onclick="document.getElementById('ms-pitch-modal').classList.add('hidden')" style="padding:4px 8px;font-size:12px">&#x2715;</button>
      </div>
      <div style="font-size:12px;color:var(--text-dim);margin-bottom:14px">
        Tailored outreach pitch generated for <strong id="ms-pitch-company-label" style="color:var(--cyan)">Company</strong> with candidate's high-impact backend metrics.
      </div>
      <div class="form-group" style="margin-bottom:12px">
        <label class="form-label">Subject Line</label>
        <input class="form-input" id="ms-pitch-subject" style="font-size:13px;font-weight:700" />
      </div>
      <div class="form-group" style="margin-bottom:14px">
        <label class="form-label">Outreach Message Body</label>
        <textarea class="form-textarea" id="ms-pitch-body" style="height:180px;font-size:12px;line-height:1.5"></textarea>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--border);padding-top:14px;flex-wrap:wrap;gap:8px">
        <button class="btn btn-ghost" onclick="mailStoreCopyCurrentPitch()">&#x1F4CB; Copy to Clipboard</button>
        <div style="display:flex;gap:8px">
          <button class="btn btn-b" onclick="mailStoreQueuePitchLead()">&#x1F4E5; Queue in emails.txt</button>
          <button class="btn btn-g" onclick="mailStoreOpenPitchInComposer()">&#x2709;&#xFE0F; Open in Composer</button>
        </div>
      </div>
    </div>
  </div>
</div>

<!-- ═══ v7.0: QUICK ACTIONS FAB ═══ -->`;

indexHtml = indexHtml.slice(0, pStart) + NEW_MAILSTORE_PANEL + indexHtml.slice(pEnd + PANEL_END.length);
fs.writeFileSync(indexPath, indexHtml, 'utf8');
console.log('Successfully updated HTML panel in index.html!');
