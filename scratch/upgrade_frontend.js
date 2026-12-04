const fs = require('fs');
const path = require('path');
const vm = require('vm');

console.log('--- UPGRADING RESUMEAUTO FRONTEND & BACKEND FOR MAXIMUM SPEED & ADVANCED CAPABILITIES ---');

let indexHtml = fs.readFileSync('index.html', 'utf8');

// 1. Polyfill requestAnimationFrame and guard matchMedia in init3DTiltEngine
if (!indexHtml.includes('window.requestAnimationFrame = window.requestAnimationFrame ||')) {
  indexHtml = indexHtml.replace(
    '// ══════════ ZERO-LAG 3D TILT ENGINE ══════════\nfunction init3DTiltEngine(){',
    `// ══════════ ZERO-LAG RAF & MEDIA QUERY GUARDS ══════════
window.requestAnimationFrame = window.requestAnimationFrame || function(cb) { return setTimeout(cb, 16); };
window.cancelAnimationFrame = window.cancelAnimationFrame || function(id) { clearTimeout(id); };

// ══════════ ZERO-LAG 3D TILT ENGINE ══════════
function init3DTiltEngine(){
  if(typeof window.matchMedia !== 'function' || window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches || window.innerWidth < 768){
    return;
  }`
  );
}

// 2. Add Command Palette Button in Navigation
if (!indexHtml.includes('btn-cmd-palette')) {
  indexHtml = indexHtml.replace(
    '<button class="tab-btn" onclick="switchTab(\'mailstore\',this)" id="tab-mailstore"',
    `<button class="btn btn-ghost" onclick="toggleCommandPalette()" id="btn-cmd-palette" style="font-size:11px;padding:6px 12px;border:1px solid rgba(129,140,248,0.45);background:rgba(129,140,248,0.12);color:var(--accent);display:inline-flex;align-items:center;gap:6px;border-radius:10px;font-weight:700;cursor:pointer;margin-right:8px" title="Quick Action Spotlight (Ctrl+K)">⚡ ⌘K Quick Actions</button>\n    <button class="tab-btn" onclick="switchTab('mailstore',this)" id="tab-mailstore"`
  );
}

// 3. Add Subtab button for Smart Extractor in Mail Store
if (!indexHtml.includes('ms-subtab-extractor')) {
  indexHtml = indexHtml.replace(
    '<button class="btn btn-ghost" id="ms-subtab-history" onclick="mailStoreSwitchSubTab(\'history\')" style="font-size:12px;border-radius:10px">&#x1F4DC; Full Sent History Archive</button>',
    `<button class="btn btn-ghost" id="ms-subtab-extractor" onclick="mailStoreSwitchSubTab('extractor')" style="font-size:12px;border-radius:10px">&#x26A1; Smart Lead Extractor &amp; Deduplicator</button>\n        <button class="btn btn-ghost" id="ms-subtab-history" onclick="mailStoreSwitchSubTab('history')" style="font-size:12px;border-radius:10px">&#x1F4DC; Full Sent History Archive</button>`
  );
}

// 4. Add View 4: Smart Lead Extractor HTML markup
const extractorViewHtml = `
      <!-- ════════ VIEW 4: SMART LEAD EXTRACTOR & DEDUPLICATOR ════════ -->
      <div id="ms-view-extractor" style="display:none">
        <div class="card" style="padding:22px;margin-bottom:18px">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:14px">
            <div>
              <div style="font-size:16px;font-weight:900;color:var(--text);letter-spacing:0.2px">&#x26A1; High-Velocity Lead Extractor &amp; Live Deduplication Matrix</div>
              <div style="font-size:12px;color:var(--text-dim);margin-top:3px">
                Paste raw unstructured text (LinkedIn comments, recruiter threads, resumes, HTML, or CSV lists). The engine auto-parses candidate details, cross-checks against 1,600+ sent records, and isolates fresh corporate leads instantly.
              </div>
            </div>
            <div style="display:flex;gap:8px">
              <button class="btn btn-ghost" style="font-size:11px" onclick="mailStoreLoadExtractorSample()">&#x1F4C4; Load Recruiter Sample</button>
              <button class="btn btn-ghost" style="font-size:11px" onclick="document.getElementById('ms-extractor-input').value=''; mailStoreRunExtractor()">&#x1F9F9; Clear</button>
            </div>
          </div>

          <textarea id="ms-extractor-input" rows="6" style="width:100%;font-family:var(--mono);font-size:12px;padding:14px;border-radius:12px;background:rgba(10,15,30,0.7);border:1px solid var(--border);color:var(--text);resize:vertical" placeholder="Paste unstructured recruiter text, email dumps, LinkedIn posts, or messy spreadsheets here..." oninput="mailStoreDebounceExtractor()"></textarea>

          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-top:14px">
            <div style="display:flex;gap:10px;align-items:center">
              <button class="btn btn-b" onclick="mailStoreRunExtractor()" style="font-size:12px;padding:8px 18px">&#x26A1; Parse &amp; Audit Leads</button>
              <span id="ms-extractor-loading" style="display:none;font-size:12px;color:var(--cyan);font-weight:700">&#x23F3; Analyzing...</span>
            </div>
            <!-- Live Counter Badges -->
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <span class="badge" style="background:rgba(255,255,255,0.06);color:var(--text);border:1px solid var(--border)">Total: <strong id="ms-ext-stat-total" style="color:var(--text)">0</strong></span>
              <span class="badge" style="background:rgba(52,211,153,0.15);color:var(--green);border:1px solid rgba(52,211,153,0.3)">&#x2705; Fresh: <strong id="ms-ext-stat-fresh">0</strong></span>
              <span class="badge" style="background:rgba(248,113,113,0.15);color:var(--red);border:1px solid rgba(248,113,113,0.3)">&#x1F6AB; Sent: <strong id="ms-ext-stat-sent">0</strong></span>
              <span class="badge" style="background:rgba(96,165,250,0.15);color:var(--blue);border:1px solid rgba(96,165,250,0.3)">&#x1F4EC; Queued: <strong id="ms-ext-stat-queued">0</strong></span>
              <span class="badge" style="background:rgba(251,191,36,0.15);color:var(--yellow);border:1px solid rgba(251,191,36,0.3)">&#x26A0;&#xFE0F; Collision: <strong id="ms-ext-stat-collision">0</strong></span>
            </div>
          </div>
        </div>

        <!-- Extractor Action Toolbar & Results Table -->
        <div class="card" id="ms-extractor-results-card" style="padding:20px;display:none">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:14px;border-bottom:1px solid var(--border);padding-bottom:12px">
            <div style="font-size:13px;font-weight:800;color:var(--text)">
              &#x1F3AF; Extracted Leads (<span id="ms-extractor-count-header">0</span> Identified)
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn btn-g" style="font-size:11px" onclick="mailStorePushExtractorToQueue()">&#x26A1; 1-Click Push Fresh to Active Queue</button>
              <button class="btn btn-b" style="font-size:11px" onclick="mailStoreSaveExtractorRecruiters()">&#x1F4BE; Save to Recruiter CRM</button>
              <button class="btn btn-ghost" style="font-size:11px" onclick="mailStoreCopyExtractorFresh()">&#x1F4CB; Copy Fresh Only</button>
              <button class="btn btn-ghost" style="font-size:11px" onclick="mailStoreExportExtractorCSV()">&#x1F4E5; Export Clean CSV</button>
            </div>
          </div>

          <div style="overflow-x:auto">
            <table class="table" style="font-size:12px;width:100%">
              <thead>
                <tr>
                  <th>Lead / Contact</th>
                  <th>Company</th>
                  <th>Inferred Role</th>
                  <th>Deliverability Status</th>
                  <th>Quality Score</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody id="ms-extractor-table-body">
                <tr><td colspan="6" style="text-align:center;color:var(--text-dim);padding:18px">No leads extracted yet. Paste text above to begin.</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
`;

if (!indexHtml.includes('ms-view-extractor')) {
  indexHtml = indexHtml.replace(
    '<!-- ════════ VIEW 3: FULL SENT HISTORY ARCHIVE',
    `${extractorViewHtml}\n\n      <!-- ════════ VIEW 3: FULL SENT HISTORY ARCHIVE`
  );
}

// 5. Add AI Cold Pitch Persona Selector to #ms-pitch-modal
const personaSelectorHtml = `
        <!-- Outreach Persona Switcher -->
        <div style="margin-bottom:14px;background:rgba(255,255,255,0.03);border:1px solid var(--border);border-radius:12px;padding:10px 14px">
          <div style="font-size:11px;font-weight:800;color:var(--text-dim);text-transform:uppercase;margin-bottom:8px;letter-spacing:0.5px">Select Outreach Persona &amp; Seniority Level:</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap" id="ms-pitch-persona-btns">
            <button class="btn btn-b" id="ms-persona-vp" onclick="mailStoreSwitchPitchPersona('vp')" style="font-size:11px;padding:4px 10px">&#x1F454; VP / Director (High Leverage)</button>
            <button class="btn btn-ghost" id="ms-persona-lead" onclick="mailStoreSwitchPitchPersona('lead')" style="font-size:11px;padding:4px 10px">&#x1F4BB; Tech Lead / Eng Manager</button>
            <button class="btn btn-ghost" id="ms-persona-recruiter" onclick="mailStoreSwitchPitchPersona('recruiter')" style="font-size:11px;padding:4px 10px">&#x1F91D; Talent Acquisition / HR</button>
            <button class="btn btn-ghost" id="ms-persona-founder" onclick="mailStoreSwitchPitchPersona('founder')" style="font-size:11px;padding:4px 10px">&#x1F680; Startup Founder (Rapid Builder)</button>
          </div>
        </div>
`;

if (!indexHtml.includes('ms-pitch-persona-btns')) {
  indexHtml = indexHtml.replace(
    '<div style="margin-bottom:12px">\n          <label style="display:block;font-size:12px;font-weight:700;color:var(--text-dim);margin-bottom:4px">Subject Line:</label>',
    `${personaSelectorHtml}\n        <div style="margin-bottom:12px">\n          <label style="display:block;font-size:12px;font-weight:700;color:var(--text-dim);margin-bottom:4px">Subject Line:</label>`
  );
}

// 6. Add Global Command Palette Spotlight Modal HTML
const commandPaletteHtml = `
<!-- ════════ GLOBAL COMMAND PALETTE (CTRL+K SPOTLIGHT) ════════ -->
<div id="global-command-palette" class="modal-overlay hidden" style="backdrop-filter:blur(18px);background:rgba(4,7,18,0.82);z-index:999999" onclick="if(event.target===this) toggleCommandPalette()">
  <div style="width:100%;max-width:580px;background:var(--card-bg);border:1px solid rgba(129,140,248,0.35);border-radius:18px;box-shadow:0 25px 60px rgba(0,0,0,0.7), 0 0 40px rgba(129,140,248,0.15);overflow:hidden;margin:60px auto 0;animation:modalIn 0.18s cubic-bezier(0.16,1,0.3,1)">
    <div style="padding:14px 18px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:12px;background:rgba(255,255,255,0.02)">
      <span style="font-size:18px;color:var(--cyan)">&#x1F50D;</span>
      <input id="cmd-palette-input" type="text" placeholder="Type a command or email to search... (Esc to close)" style="flex:1;background:transparent;border:none;outline:none;font-size:14px;color:var(--text);font-family:var(--font)" oninput="filterCommandPalette(this.value)" onkeydown="handleCommandPaletteKey(event)">
      <span style="font-size:10px;padding:3px 7px;border-radius:6px;background:rgba(255,255,255,0.06);color:var(--text-dim);font-family:var(--mono)">ESC</span>
    </div>
    <div id="cmd-palette-list" style="max-height:360px;overflow-y:auto;padding:8px">
      <!-- Items generated dynamically -->
    </div>
    <div style="padding:8px 16px;background:rgba(0,0,0,0.3);border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;font-size:10px;color:var(--text-dim)">
      <span>Navigate: <kbd style="padding:1px 4px;border:1px solid var(--border);border-radius:3px">&#x2191;&#x2193;</kbd> Select: <kbd style="padding:1px 4px;border:1px solid var(--border);border-radius:3px">&#x23CE; Enter</kbd> Close: <kbd style="padding:1px 4px;border:1px solid var(--border);border-radius:3px">Esc</kbd></span>
      <span style="color:var(--accent);font-weight:700">ResumeAuto TITAN v9.0</span>
    </div>
  </div>
</div>
`;

if (!indexHtml.includes('global-command-palette')) {
  indexHtml = indexHtml.replace('</body>', `${commandPaletteHtml}\n</body>`);
}

fs.writeFileSync('index.html', indexHtml, 'utf8');
console.log('✅ index.html structure updated successfully!');
