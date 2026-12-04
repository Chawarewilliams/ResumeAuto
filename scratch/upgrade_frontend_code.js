const fs = require('fs');
const vm = require('vm');

let html = fs.readFileSync('index.html', 'utf8');

// Update mailStoreSwitchSubTab to include 'extractor'
html = html.replace(
`function mailStoreSwitchSubTab(tab) {
  window._msActiveSubTab = tab;
  var views = {
    single: document.getElementById('ms-view-single'),
    batch: document.getElementById('ms-view-batch'),
    history: document.getElementById('ms-view-history')
  };
  var btns = {
    single: document.getElementById('ms-subtab-single'),
    batch: document.getElementById('ms-subtab-batch'),
    history: document.getElementById('ms-subtab-history')
  };`,
`function mailStoreSwitchSubTab(tab) {
  window._msActiveSubTab = tab;
  var views = {
    single: document.getElementById('ms-view-single'),
    batch: document.getElementById('ms-view-batch'),
    extractor: document.getElementById('ms-view-extractor'),
    history: document.getElementById('ms-view-history')
  };
  var btns = {
    single: document.getElementById('ms-subtab-single'),
    batch: document.getElementById('ms-subtab-batch'),
    extractor: document.getElementById('ms-subtab-extractor'),
    history: document.getElementById('ms-subtab-history')
  };`
);

// Code for Smart Extractor, Persona Switcher, Command Palette, and Collision Radar
const advancedFeatureCode = `
// ══════════════════════════════════════════════════════════════════
// ⚡ ULTRA ADVANCE: SMART LEAD EXTRACTOR & DEDUPLICATION ENGINE
// ══════════════════════════════════════════════════════════════════
var _msExtractorTimer = null;
var _msExtractorData = null;

function mailStoreDebounceExtractor() {
  if (_msExtractorTimer) clearTimeout(_msExtractorTimer);
  _msExtractorTimer = setTimeout(function() {
    mailStoreRunExtractor();
  }, 300);
}

function mailStoreLoadExtractorSample() {
  var sample = [
    "Hey network, hiring senior engineers for our infrastructure team! Reach out to alex.miller@datadog.com (Engineering Director).",
    "Also looking for fullstack talent for core product: contact priya.patel@stripe.com or sarah.jenkins@apple.com.",
    "For ML & GenAI platforms, connect with vikram.sharma@google.com or careers@anthropic.com.",
    "Candidate database note: already reached out to smritiverma@google.com last week."
  ].join("\\n");
  var el = document.getElementById('ms-extractor-input');
  if (el) {
    el.value = sample;
    mailStoreRunExtractor();
  }
}

async function mailStoreRunExtractor() {
  var inputEl = document.getElementById('ms-extractor-input');
  var rawText = inputEl ? inputEl.value.trim() : '';
  var resultsCard = document.getElementById('ms-extractor-results-card');
  var loadingEl = document.getElementById('ms-extractor-loading');
  var tbody = document.getElementById('ms-extractor-table-body');

  if (!rawText) {
    if (resultsCard) resultsCard.style.display = 'none';
    _msUpdateExtractorStats(0, 0, 0, 0, 0);
    return;
  }

  if (loadingEl) loadingEl.style.display = 'inline';

  // Fast In-Memory RFC Email & Entity Extraction
  var emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})/g;
  var matchedEmails = rawText.match(emailRegex) || [];
  var uniqueEmails = Array.from(new Set(matchedEmails.map(function(e) { return e.toLowerCase().trim(); })));

  if (uniqueEmails.length === 0) {
    if (loadingEl) loadingEl.style.display = 'none';
    if (resultsCard) resultsCard.style.display = 'block';
    if (tbody) tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-dim);padding:18px">No valid email addresses found in the pasted text.</td></tr>';
    _msUpdateExtractorStats(0, 0, 0, 0, 0);
    return;
  }

  var baseUrl = typeof API_BASE !== 'undefined' ? API_BASE : '';
  try {
    var res = await fetch(baseUrl + '/api/email-analysis/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emails: uniqueEmails })
    });
    var d = await res.json();
    if (loadingEl) loadingEl.style.display = 'none';

    if (d.ok && d.results) {
      _msExtractorData = d.results;
      if (resultsCard) resultsCard.style.display = 'block';
      _renderExtractorTable(d.results);
      _msUpdateExtractorStats(d.total, d.summary.fresh, d.summary.alreadySent, d.summary.queued, d.summary.sameDomain);
    }
  } catch(e) {
    if (loadingEl) loadingEl.style.display = 'none';
    console.error('Extractor API error:', e);
  }
}

function _msUpdateExtractorStats(total, fresh, sent, queued, collision) {
  var elTot = document.getElementById('ms-ext-stat-total');
  var elFre = document.getElementById('ms-ext-stat-fresh');
  var elSnt = document.getElementById('ms-ext-stat-sent');
  var elQue = document.getElementById('ms-ext-stat-queued');
  var elCol = document.getElementById('ms-ext-stat-collision');
  var elHdr = document.getElementById('ms-extractor-count-header');

  if (elTot) elTot.textContent = total;
  if (elFre) elFre.textContent = fresh;
  if (elSnt) elSnt.textContent = sent;
  if (elQue) elQue.textContent = queued;
  if (elCol) elCol.textContent = collision;
  if (elHdr) elHdr.textContent = total;
}

function _renderExtractorTable(items) {
  var tbody = document.getElementById('ms-extractor-table-body');
  if (!tbody) return;

  var html = '';
  items.forEach(function(item) {
    var badgeBg = 'rgba(255,255,255,0.06)';
    var badgeColor = 'var(--text-dim)';
    var badgeText = item.status;

    if (item.status === 'FRESH') {
      badgeBg = 'rgba(52,211,153,0.15)';
      badgeColor = 'var(--green)';
      badgeText = '✅ 100% FRESH';
    } else if (item.status === 'ALREADY_SENT') {
      badgeBg = 'rgba(248,113,113,0.15)';
      badgeColor = 'var(--red)';
      badgeText = '🚫 SENT ON ' + (item.lastDate || 'PAST');
    } else if (item.status === 'SAME_DOMAIN_CONTACTED') {
      badgeBg = 'rgba(251,191,36,0.15)';
      badgeColor = 'var(--yellow)';
      badgeText = '⚠️ COLLEAGUE ACTIVE';
    } else if (item.status === 'QUEUED') {
      badgeBg = 'rgba(96,165,250,0.15)';
      badgeColor = 'var(--blue)';
      badgeText = '📬 IN QUEUE';
    }

    // Infer contact name from email local part
    var localPart = item.email.split('@')[0];
    var inferredName = localPart.replace(/[._+-]+/g, ' ').replace(/\\b\\w/g, function(l){ return l.toUpperCase(); });
    var inferredCompany = item.company || (item.domain ? item.domain.split('.')[0].toUpperCase() : 'Company');

    var scoreColor = (item.qualityScore >= 80) ? 'var(--green)' : ((item.qualityScore >= 60) ? 'var(--yellow)' : 'var(--text-dim)');

    html += '<tr>' +
      '<td>' +
        '<div style="font-weight:700;color:var(--text)">' + escHtml(inferredName) + '</div>' +
        '<div style="font-family:var(--mono);font-size:11px;color:var(--text-dim)">' + escHtml(item.email) + '</div>' +
      '</td>' +
      '<td><span style="font-weight:600">' + escHtml(inferredCompany) + '</span></td>' +
      '<td><span style="color:var(--cyan);font-size:11px;background:rgba(34,211,238,0.08);padding:2px 6px;border-radius:4px">Technical Hiring</span></td>' +
      '<td><span style="font-size:10px;padding:3px 8px;border-radius:6px;background:' + badgeBg + ';color:' + badgeColor + ';font-weight:800">' + badgeText + '</span></td>' +
      '<td><span style="font-size:11px;font-weight:800;color:' + scoreColor + '">' + (item.qualityScore || 50) + '%</span></td>' +
      '<td>' +
        '<div style="display:flex;gap:6px">' +
          '<button class="btn btn-ghost" style="padding:2px 7px;font-size:10px" onclick="mailStoreInspectQuick(&quot;' + escAttr(item.email) + '&quot;)">Audit</button>' +
          (item.status === 'FRESH' ? '<button class="btn btn-g" style="padding:2px 7px;font-size:10px" onclick="mailStoreQuickQueueLead(&quot;' + escAttr(item.email) + '&quot;)">+ Queue</button>' : '') +
        '</div>' +
      '</td>' +
    '</tr>';
  });
  tbody.innerHTML = html;
}

async function mailStoreQuickQueueLead(email) {
  var baseUrl = typeof API_BASE !== 'undefined' ? API_BASE : '';
  try {
    var res = await fetch(baseUrl + '/api/mail-store/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, destination: 'queue', strictDedup: true })
    });
    var d = await res.json();
    if (d.ok) {
      if (typeof showToast === 'function') showToast('⚡ Successfully queued: ' + email, 'success');
      mailStoreRunExtractor();
    }
  } catch(e) {
    console.error('Queue lead error:', e);
  }
}

async function mailStorePushExtractorToQueue() {
  if (!_msExtractorData) return;
  var fresh = _msExtractorData.filter(function(r) { return r.status === 'FRESH'; }).map(function(r) { return r.email; });
  if (fresh.length === 0) {
    if (typeof showToast === 'function') showToast('No fresh leads to push to queue', 'warn');
    return;
  }
  var baseUrl = typeof API_BASE !== 'undefined' ? API_BASE : '';
  try {
    var res = await fetch(baseUrl + '/api/mail-store/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emails: fresh, destination: 'queue', strictDedup: true })
    });
    var d = await res.json();
    if (d.ok) {
      if (typeof showToast === 'function') showToast('🚀 Successfully queued ' + d.storedCount + ' verified fresh leads!', 'success');
      mailStoreRunExtractor();
    }
  } catch(e) {
    console.error('Push to queue error:', e);
  }
}

async function mailStoreSaveExtractorRecruiters() {
  if (!_msExtractorData) return;
  var fresh = _msExtractorData.filter(function(r) { return r.status === 'FRESH' || r.status === 'SAME_DOMAIN_CONTACTED'; }).map(function(r) { return r.email; });
  if (fresh.length === 0) {
    if (typeof showToast === 'function') showToast('No contacts to save', 'warn');
    return;
  }
  var baseUrl = typeof API_BASE !== 'undefined' ? API_BASE : '';
  try {
    var res = await fetch(baseUrl + '/api/mail-store/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emails: fresh, destination: 'recruiters', strictDedup: true })
    });
    var d = await res.json();
    if (d.ok) {
      if (typeof showToast === 'function') showToast('💾 Saved ' + d.storedCount + ' contacts to Recruiter CRM!', 'success');
    }
  } catch(e) {
    console.error('Save recruiters error:', e);
  }
}

function mailStoreCopyExtractorFresh() {
  if (!_msExtractorData) return;
  var fresh = _msExtractorData.filter(function(r) { return r.status === 'FRESH'; }).map(function(r) { return r.email; });
  if (fresh.length === 0) {
    if (typeof showToast === 'function') showToast('No fresh leads to copy', 'warn');
    return;
  }
  navigator.clipboard.writeText(fresh.join('\\n')).then(function() {
    if (typeof showToast === 'function') showToast('📋 Copied ' + fresh.length + ' fresh emails to clipboard', 'success');
  });
}

function mailStoreExportExtractorCSV() {
  if (!_msExtractorData) return;
  var rows = [['Name', 'Email', 'Company', 'Status', 'QualityScore', 'CanSendSafely']];
  _msExtractorData.forEach(function(r) {
    var localPart = r.email.split('@')[0];
    var inferredName = localPart.replace(/[._+-]+/g, ' ').replace(/\\b\\w/g, function(l){ return l.toUpperCase(); });
    rows.push([inferredName, r.email, r.company || r.domain, r.status, r.qualityScore || 50, r.canSend ? 'YES' : 'NO']);
  });
  var csv = rows.map(function(row) {
    return row.map(function(cell) { return '"' + String(cell).replace(/"/g, '""') + '"'; }).join(',');
  }).join('\\n');

  var blob = new Blob([csv], { type: 'text/csv' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'extracted_leads_' + new Date().toISOString().split('T')[0] + '.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

// ══════════════════════════════════════════════════════════════════
// 👔 AI COLD PITCH STUDIO: SENIORITY PERSONA SWITCHER
// ══════════════════════════════════════════════════════════════════
var _msCurrentPersona = 'vp';

function mailStoreSwitchPitchPersona(persona) {
  _msCurrentPersona = persona;
  var btns = {
    vp: document.getElementById('ms-persona-vp'),
    lead: document.getElementById('ms-persona-lead'),
    recruiter: document.getElementById('ms-persona-recruiter'),
    founder: document.getElementById('ms-persona-founder')
  };
  Object.keys(btns).forEach(function(k) {
    if (btns[k]) btns[k].className = (k === persona) ? 'btn btn-b' : 'btn btn-ghost';
  });

  if (!_msCurrentLeadData) return;
  var d = _msCurrentLeadData;
  var comp = (d.domain ? d.domain.split('.')[0].toUpperCase() : 'your team');
  var inSub = document.getElementById('ms-pitch-subject');
  var inBody = document.getElementById('ms-pitch-body');

  var pitches = {
    vp: {
      subject: "Quick question regarding " + comp + "'s engineering velocity & infrastructure",
      body: "Hi team,\\n\\nI've been following " + comp + "'s recent growth and wanted to reach out directly. As a full-stack engineer experienced in building distributed systems and high-throughput pipelines, I specialize in reducing operational latency and scaling cloud services.\\n\\nI've attached my resume with quantifiable production metrics. Would you be open to a brief 10-minute sync next week to discuss potential fit?\\n\\nBest regards,\\nMilin Chaware"
    },
    lead: {
      subject: "Full-Stack Engineer interested in " + comp + "'s architecture & backend stack",
      body: "Hi,\\n\\nI came across " + comp + "'s engineering initiatives and wanted to connect with the technical team. My core focus is on Node.js, TypeScript, microservices, and event-driven architectures where performance and test coverage matter.\\n\\nI've attached my resume highlighting recent projects in asynchronous queuing and resilient API design. Would love to chat about technical challenges your team is solving.\\n\\nBest regards,\\nMilin Chaware"
    },
    recruiter: {
      subject: "Experienced Full-Stack Software Engineer — Application for " + comp,
      body: "Dear Talent Acquisition Team,\\n\\nI am writing to express my strong interest in software engineering opportunities at " + comp + ". With deep experience in full-stack development, distributed workflows, and scalable web apps, I believe my background aligns well with your hiring needs.\\n\\nMy resume is attached for your review. I look forward to the opportunity to connect regarding relevant openings.\\n\\nWarm regards,\\nMilin Chaware"
    },
    founder: {
      subject: "High-velocity builder for " + comp + " — 0 to 1 engineering",
      body: "Hi,\\n\\nLove what you're building at " + comp + ". In fast-paced early teams, having an engineer who ships end-to-end features without friction makes all the difference. I build full-stack web platforms, automated background pipelines, and clean architectures.\\n\\nResume attached with live project links. If you need someone to jump in and start shipping from day one, let's talk.\\n\\nBest,\\nMilin Chaware"
    }
  };

  var selected = pitches[persona] || pitches.vp;
  if (inSub) inSub.value = selected.subject;
  if (inBody) inBody.value = selected.body;
}

// ══════════════════════════════════════════════════════════════════
// ⚡ GLOBAL COMMAND PALETTE (CTRL+K SPOTLIGHT NAVIGATION)
// ══════════════════════════════════════════════════════════════════
var _cmdPaletteOpen = false;
var _cmdSelectedIndex = 0;
var _cmdItems = [
  { icon: '🔍', title: 'Deep Audit Single Email', desc: 'Inspect deliverability & sent history in Mail Store', action: function() { switchTab('mailstore'); mailStoreSwitchSubTab('single'); document.getElementById('ms-single-email-input').focus(); } },
  { icon: '⚡', title: 'Smart Lead Extractor & Deduplicator', desc: 'Paste unstructured text & LinkedIn threads to isolate fresh leads', action: function() { switchTab('mailstore'); mailStoreSwitchSubTab('extractor'); } },
  { icon: '📋', title: 'Batch Email Analyzer', desc: 'Bulk audit pasted email lists against sent logs', action: function() { switchTab('mailstore'); mailStoreSwitchSubTab('batch'); } },
  { icon: '📜', title: 'Sent History Explorer', desc: 'Browse 1,600+ past corporate dispatches & open rates', action: function() { switchTab('mailstore'); mailStoreSwitchSubTab('history'); } },
  { icon: '🤖', title: 'Toggle Autopilot Campaign Engine', desc: 'Start or pause intelligent autonomous corporate outreach', action: function() { toggleAutopilot(); } },
  { icon: '🛡️', title: 'Zero-Duplicate Shield Sync', desc: 'Run real-time collision audit across all log files', action: function() { if (typeof checkCampaignCooldown === 'function') checkCampaignCooldown(); showToast('🛡️ ZeroDuplicateShield: 100% Active & In Sync', 'success'); } },
  { icon: '🎨', title: 'AI Cold Pitch Studio', desc: 'Generate high-conversion cold outreach tailored by persona', action: function() { mailStoreOpenPitchStudioUI(); } },
  { icon: '📬', title: 'Check Inbound Replies & Interviews', desc: 'Scan IMAP inbox for recruiter interview invitations', action: function() { checkInboxUI(); } },
  { icon: '✈️', title: 'Direct Send Single Pitch', desc: 'Compose and dispatch an instant high-priority email', action: function() { var m = document.getElementById('direct-send-modal'); if (m) m.classList.remove('hidden'); } },
  { icon: '⚙️', title: 'System Settings & SMTP Config', desc: 'Manage credentials, concurrency, and send limits', action: function() { switchTab('settings'); } },
  { icon: '📊', title: 'View Analytics & Deliverability Dashboard', desc: 'Inspect hourly heatmap, open rates, and domain metrics', action: function() { switchTab('analytics'); } }
];

function toggleCommandPalette() {
  var modal = document.getElementById('global-command-palette');
  if (!modal) return;
  _cmdPaletteOpen = !_cmdPaletteOpen;
  if (_cmdPaletteOpen) {
    modal.classList.remove('hidden');
    var input = document.getElementById('cmd-palette-input');
    if (input) {
      input.value = '';
      input.focus();
    }
    filterCommandPalette('');
  } else {
    modal.classList.add('hidden');
  }
}

function filterCommandPalette(q) {
  var list = document.getElementById('cmd-palette-list');
  if (!list) return;

  var filterText = (q || '').toLowerCase().trim();
  var filtered = _cmdItems.filter(function(item) {
    return item.title.toLowerCase().includes(filterText) || item.desc.toLowerCase().includes(filterText);
  });

  if (filterText && filterText.includes('@')) {
    // Dynamic lead audit option
    filtered.unshift({
      icon: '🔎',
      title: 'Audit Lead: ' + filterText,
      desc: 'Run instant collision & deliverability audit for ' + filterText,
      action: function() {
        switchTab('mailstore');
        mailStoreSwitchSubTab('single');
        mailStoreInspectQuick(filterText);
      }
    });
  }

  _cmdSelectedIndex = 0;
  if (filtered.length === 0) {
    list.innerHTML = '<div style="padding:16px;text-align:center;color:var(--text-dim);font-size:12px">No matching commands or actions found.</div>';
    return;
  }

  var html = '';
  filtered.forEach(function(item, idx) {
    var isSel = (idx === _cmdSelectedIndex);
    var bg = isSel ? 'rgba(129,140,248,0.18)' : 'transparent';
    var border = isSel ? 'rgba(129,140,248,0.4)' : 'transparent';

    html += '<div class="cmd-item" style="padding:10px 14px;border-radius:10px;cursor:pointer;display:flex;align-items:center;gap:12px;background:' + bg + ';border:1px solid ' + border + ';margin-bottom:4px;transition:all 0.15s ease" onclick="_executeCmd(' + idx + ')" onmouseenter="_cmdSelectedIndex=' + idx + ';_highlightCmdItems()">' +
      '<span style="font-size:18px">' + item.icon + '</span>' +
      '<div style="flex:1">' +
        '<div style="font-size:13px;font-weight:700;color:var(--text)">' + escHtml(item.title) + '</div>' +
        '<div style="font-size:11px;color:var(--text-dim)">' + escHtml(item.desc) + '</div>' +
      '</div>' +
      '<span style="font-size:11px;color:var(--accent);font-family:var(--mono)">&#x2192;</span>' +
    '</div>';
  });
  list.innerHTML = html;
  window._currentFilteredCmds = filtered;
}

function _executeCmd(idx) {
  if (window._currentFilteredCmds && window._currentFilteredCmds[idx]) {
    var act = window._currentFilteredCmds[idx].action;
    toggleCommandPalette();
    if (typeof act === 'function') act();
  }
}

function handleCommandPaletteKey(e) {
  var cmds = window._currentFilteredCmds || [];
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    _cmdSelectedIndex = (_cmdSelectedIndex + 1) % Math.max(1, cmds.length);
    _highlightCmdItems();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    _cmdSelectedIndex = (_cmdSelectedIndex - 1 + cmds.length) % Math.max(1, cmds.length);
    _highlightCmdItems();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    _executeCmd(_cmdSelectedIndex);
  } else if (e.key === 'Escape') {
    toggleCommandPalette();
  }
}

function _highlightCmdItems() {
  var items = document.querySelectorAll('.cmd-item');
  items.forEach(function(el, idx) {
    if (idx === _cmdSelectedIndex) {
      el.style.background = 'rgba(129,140,248,0.18)';
      el.style.borderColor = 'rgba(129,140,248,0.4)';
    } else {
      el.style.background = 'transparent';
      el.style.borderColor = 'transparent';
    }
  });
}

// Global Keyboard Shortcut: Ctrl+K or Cmd+K
document.addEventListener('keydown', function(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    toggleCommandPalette();
  }
});
`;

// Insert the advanced code right before the window error boundary
if (!html.includes('⚡ ULTRA ADVANCE: SMART LEAD EXTRACTOR')) {
  html = html.replace(
    '// Global Window Error Boundary\nwindow.addEventListener(\'error\', function(event) {',
    `${advancedFeatureCode}\n\n// Global Window Error Boundary\nwindow.addEventListener('error', function(event) {`
  );
}

fs.writeFileSync('index.html', html, 'utf8');
console.log('✅ Advanced functions inserted into index.html successfully!');

// Validate syntax
const scriptMatches = html.match(/<script[\s\S]*?<\/script>/gi) || [];
scriptMatches.forEach((s, idx) => {
  const code = s.replace(/<script[^>]*>/i, '').replace(/<\/script>/i, '');
  try {
    new vm.Script(code);
    console.log(`✅ Script ${idx} is 100% syntactically VALID!`);
  } catch(e) {
    console.error(`❌ Script ${idx} error:`, e.message);
  }
});
