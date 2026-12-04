const fs = require('fs');
const path = require('path');
const vm = require('vm');

const indexPath = path.join(__dirname, '..', 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');

const JS_START = '// ══════════════ ULTRA MAIL STORE & SENT INTELLIGENCE ENGINE ══════════════';
const JS_END = '// Global Window Error Boundary';

const startIdx = html.indexOf(JS_START);
const endIdx = html.indexOf(JS_END);

if (startIdx === -1 || endIdx === -1) {
  console.error('Could not find JS insertion markers');
  process.exit(1);
}

const ULTRA_JS = `// ══════════════ ULTRA MAIL STORE & SENT INTELLIGENCE ENGINE ══════════════
var _msLookupTimer = null;
var _msHistoryTimer = null;
var _msHistoryPage = 1;
var _msBatchResults = null;
var _msBatchFilter = 'all';
var _msLookupCache = new Map();
var _msAbortController = null;
var _msCurrentLeadData = null;

function loadMailStoreUI() {
  var baseUrl = typeof API_BASE !== 'undefined' ? API_BASE : '';
  fetch(baseUrl + '/api/email-check?email=')
    .then(function(r) { return r.json(); })
    .then(function(d) {
      if (!d.ok) return;
      var elSent = document.getElementById('ms-stat-sent');
      var elRec = document.getElementById('ms-stat-recruiters');
      var elQueue = document.getElementById('ms-stat-queue');
      if (elSent) elSent.textContent = (d.totalSent || 0).toLocaleString();
      if (elRec) elRec.textContent = (d.totalRecruiters || 0).toLocaleString();
      if (elQueue) elQueue.textContent = (d.totalQueue || 0).toLocaleString();
    })
    .catch(function(err) {
      console.warn('Mail store stats error:', err);
    });

  var curSubTab = window._msActiveSubTab || 'single';
  if (curSubTab === 'history') {
    mailStoreLoadHistory(1);
  }
}

function mailStoreSwitchSubTab(tab) {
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
  };

  Object.keys(views).forEach(function(k) {
    if (views[k]) views[k].style.display = (k === tab) ? 'block' : 'none';
    if (btns[k]) {
      btns[k].className = (k === tab) ? 'btn btn-b' : 'btn btn-ghost';
    }
  });

  if (tab === 'history') {
    mailStoreLoadHistory(1);
  }
}

function mailStoreInspectQuick(email) {
  mailStoreSwitchSubTab('single');
  var inp = document.getElementById('ms-single-input');
  if (inp) inp.value = email;
  mailStoreSingleLookup(email);
}

function mailStoreDebounceSingle(val) {
  var query = (val || '').trim().toLowerCase();
  var timingEl = document.getElementById('ms-live-timing');

  // Check 0ms client-side cache immediately
  if (_msLookupCache.has(query)) {
    if (timingEl) timingEl.textContent = '⚡ 0ms Instant Cache Hit';
    mailStoreRenderSingleVerdict(_msLookupCache.get(query));
    return;
  }

  if (timingEl) timingEl.textContent = '⏳ Querying in-memory index...';
  if (_msLookupTimer) clearTimeout(_msLookupTimer);
  _msLookupTimer = setTimeout(function() {
    mailStoreSingleLookup(val);
  }, 180);
}

async function mailStoreSingleLookup(query) {
  query = (query || '').trim();
  var verdictBox = document.getElementById('ms-single-verdict');
  var detailsBox = document.getElementById('ms-single-details');
  var storeCard = document.getElementById('ms-single-store-card');
  var timingEl = document.getElementById('ms-live-timing');

  if (!query) {
    if (verdictBox) verdictBox.style.display = 'none';
    if (detailsBox) detailsBox.style.display = 'none';
    if (storeCard) storeCard.style.display = 'none';
    if (timingEl) timingEl.textContent = '⚡ 0ms Client Cache Active';
    _msCurrentLeadData = null;
    return;
  }

  var lower = query.toLowerCase();
  if (_msLookupCache.has(lower)) {
    if (timingEl) timingEl.textContent = '⚡ 0ms Instant Cache Hit';
    mailStoreRenderSingleVerdict(_msLookupCache.get(lower));
    return;
  }

  // Abort previous in-flight request if user is typing fast
  if (_msAbortController) {
    try { _msAbortController.abort(); } catch(e){}
  }
  _msAbortController = new AbortController();

  var baseUrl = typeof API_BASE !== 'undefined' ? API_BASE : '';
  var t0 = performance.now();
  try {
    var res = await fetch(baseUrl + '/api/email-check?email=' + encodeURIComponent(query), {
      signal: _msAbortController.signal
    });
    var d = await res.json();
    var elapsed = Math.round(performance.now() - t0);
    if (timingEl) timingEl.textContent = '⚡ ' + elapsed + 'ms In-Memory Latency';

    if (!d.ok) return;

    // Cache result
    _msLookupCache.set(lower, d);
    if (_msLookupCache.size > 200) {
      var firstKey = _msLookupCache.keys().next().value;
      _msLookupCache.delete(firstKey);
    }

    mailStoreRenderSingleVerdict(d);
  } catch(e) {
    if (e.name !== 'AbortError') {
      console.error('Mail store lookup error:', e);
    }
  }
}

function mailStoreRenderSingleVerdict(d) {
  _msCurrentLeadData = d;
  var verdictBox = document.getElementById('ms-single-verdict');
  var detailsBox = document.getElementById('ms-single-details');
  var storeCard = document.getElementById('ms-single-store-card');

  if (verdictBox) {
    verdictBox.style.display = 'block';
    var bg = 'rgba(13,19,36,0.85)';
    var borderColor = 'var(--border)';
    var icon = '🔍';
    var titleColor = 'var(--text)';
    var verdictTitle = 'AUDIT RESULT';

    if (d.verdict === 'ALREADY_SENT') {
      bg = 'linear-gradient(135deg, rgba(248,113,113,0.15), rgba(220,38,38,0.08))';
      borderColor = 'rgba(248,113,113,0.45)';
      icon = '🚫';
      titleColor = 'var(--red)';
      verdictTitle = 'ALREADY SENT TO THIS EMAIL!';
    } else if (d.verdict === 'FRESH') {
      bg = 'linear-gradient(135deg, rgba(52,211,153,0.15), rgba(5,150,105,0.08))';
      borderColor = 'rgba(52,211,153,0.45)';
      icon = '✅';
      titleColor = 'var(--green)';
      verdictTitle = '100% FRESH LEAD — SAFE TO CONTACT!';
    } else if (d.verdict === 'SAME_DOMAIN_CONTACTED') {
      bg = 'linear-gradient(135deg, rgba(251,191,36,0.15), rgba(217,119,6,0.08))';
      borderColor = 'rgba(251,191,36,0.45)';
      icon = '⚠️';
      titleColor = 'var(--yellow)';
      verdictTitle = 'SAME COMPANY CONTACTED (COLLEAGUE ACTIVE)';
    } else if (d.verdict === 'QUEUED') {
      bg = 'linear-gradient(135deg, rgba(96,165,250,0.15), rgba(37,99,235,0.08))';
      borderColor = 'rgba(96,165,250,0.45)';
      icon = '📬';
      titleColor = 'var(--blue)';
      verdictTitle = 'ALREADY IN SENDING QUEUE';
    } else if (d.verdict === 'BLOCKED') {
      bg = 'linear-gradient(135deg, rgba(248,113,113,0.2), rgba(153,27,27,0.14))';
      borderColor = 'rgba(248,113,113,0.55)';
      icon = '⛔';
      titleColor = 'var(--red)';
      verdictTitle = 'BLOCKED / SUPPRESSED EMAIL';
    }

    var scoreColor = (d.qualityScore >= 80) ? 'var(--green)' : ((d.qualityScore >= 60) ? 'var(--yellow)' : 'var(--red)');

    verdictBox.innerHTML =
      '<div style="background:' + bg + ';border:1px solid ' + borderColor + ';border-radius:16px;padding:22px;display:flex;align-items:flex-start;gap:18px;box-shadow:0 10px 30px rgba(0,0,0,0.3)">' +
        '<div style="font-size:38px;line-height:1">' + icon + '</div>' +
        '<div style="flex:1">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">' +
            '<div style="font-size:16px;font-weight:900;color:' + titleColor + ';letter-spacing:0.3px">' + verdictTitle + '</div>' +
            '<div style="display:flex;align-items:center;gap:8px">' +
              '<span style="font-size:11px;padding:3px 10px;border-radius:12px;background:rgba(255,255,255,0.08);color:' + scoreColor + ';font-weight:800;border:1px solid ' + scoreColor + '">Score: ' + (d.qualityScore || 0) + '/100 (' + (d.qualityGrade || 'B') + ')</span>' +
              '<span style="font-size:10px;padding:3px 8px;border-radius:6px;background:rgba(34,211,238,0.12);color:var(--cyan);font-weight:700">' + escHtml(d.mxProvider || 'Corporate Mail') + '</span>' +
            '</div>' +
          '</div>' +
          '<div style="font-size:13px;color:var(--text);margin-top:6px;line-height:1.4">' + d.verdictText + '</div>' +
          '<div style="display:flex;gap:14px;margin-top:12px;font-size:11px;color:var(--text-dim);flex-wrap:wrap">' +
            '<span><strong>Recipient:</strong> <code style="color:var(--cyan)">' + escHtml(d.query) + '</code></span>' +
            '<span><strong>Domain:</strong> ' + (d.domain ? '@' + escHtml(d.domain) : '—') + '</span>' +
            '<span><strong>Total Sends:</strong> ' + d.records.length + '</span>' +
            '<span><strong>Deliverability:</strong> ' + (d.canSendSafely ? '🟢 Safe to Send' : '🔴 Protected') + '</span>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  // Details Grid
  if (detailsBox) {
    detailsBox.style.display = 'block';
    var sentBody = document.getElementById('ms-single-sent-body');
    var sentCountEl = document.getElementById('ms-single-sent-count');
    if (sentCountEl) sentCountEl.textContent = d.records.length ? d.records.length + ' record(s)' : 'None';

    if (sentBody) {
      if (d.records.length === 0 && d.jobMatches.length === 0) {
        sentBody.innerHTML =
          '<div style="padding:14px;border-radius:10px;background:rgba(52,211,153,0.08);border:1px solid rgba(52,211,153,0.2);color:var(--text);font-size:12px">' +
            '<div style="font-weight:700;color:var(--green);margin-bottom:4px">✨ 100% Clean Dispatch History</div>' +
            '<div>Zero previous outreach found in sent_log.txt or application tracker. Fresh lead ready for outreach!</div>' +
          '</div>';
      } else {
        var htmlSent = '<div style="display:flex;flex-direction:column;gap:10px">';
        d.records.forEach(function(r) {
          var cooldownRatio = r.daysAgo != null ? Math.min(100, Math.round((r.daysAgo / 14) * 100)) : 100;
          var cooldownColor = (cooldownRatio >= 100) ? 'var(--green)' : 'var(--yellow)';
          var cooldownText = (cooldownRatio >= 100)
            ? 'Safe to send polite follow-up (14+ days elapsed)'
            : (14 - r.daysAgo) + ' days remaining in recommended cooldown';

          htmlSent += '<div style="padding:10px 12px;background:rgba(0,0,0,0.3);border-radius:10px;border:1px solid rgba(255,255,255,0.06)">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">' +
              '<div><span style="color:var(--accent);font-family:var(--mono);font-weight:700">' + escHtml(r.date) + '</span> ' +
              '<span style="color:var(--text-dim);font-size:11px">at ' + escHtml(r.hour) + '</span></div>' +
              '<span style="font-size:10px;padding:2px 8px;border-radius:4px;background:rgba(248,113,113,0.18);color:var(--red);font-weight:800">SENT' + (r.daysAgo!=null ? ' (' + r.daysAgo + 'd ago)' : '') + '</span>' +
            '</div>' +
            '<div style="font-size:11px;color:var(--text-dim);margin-bottom:4px">Cooldown Progress: ' + cooldownText + '</div>' +
            '<div style="width:100%;height:4px;background:rgba(255,255,255,0.08);border-radius:2px;overflow:hidden">' +
              '<div style="width:' + cooldownRatio + '%;height:100%;background:' + cooldownColor + ';border-radius:2px"></div>' +
            '</div>' +
          '</div>';
        });

        d.jobMatches.forEach(function(j) {
          htmlSent += '<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:rgba(99,102,241,0.09);border-radius:10px;border:1px solid rgba(99,102,241,0.22)">' +
            '<div><strong>' + escHtml(j.company) + '</strong> &bull; ' + escHtml(j.role) + '</div>' +
            '<div style="display:flex;gap:6px">' +
              (j.opened ? '<span style="font-size:10px;padding:2px 6px;border-radius:4px;background:rgba(52,211,153,0.15);color:var(--green)">👁️ Opened</span>' : '<span style="font-size:10px;color:var(--text-dim)">Unopened</span>') +
              (j.resumeClicked ? '<span style="font-size:10px;padding:2px 6px;border-radius:4px;background:rgba(129,140,248,0.15);color:var(--accent)">📄 Resume Clicked</span>' : '') +
            '</div>' +
          '</div>';
        });

        htmlSent += '</div>';
        sentBody.innerHTML = htmlSent;
      }
    }

    // Colleague Body
    var colBody = document.getElementById('ms-single-colleague-body');
    var colCountEl = document.getElementById('ms-single-colleague-count');
    if (colCountEl) colCountEl.textContent = d.domainColleaguesCount ? d.domainColleaguesCount + ' contacted' : '0 contacts';

    if (colBody) {
      if (!d.domainColleagues || d.domainColleagues.length === 0) {
        colBody.innerHTML = '<div style="padding:12px;border-radius:10px;background:rgba(255,255,255,0.03);color:var(--text-dim)">&#x2705; Zero company colleague collisions. No other contacts at @' + escHtml(d.domain || 'domain') + ' were emailed recently.</div>';
      } else {
        var htmlCol = '<div style="display:flex;flex-direction:column;gap:6px">';
        d.domainColleagues.forEach(function(c) {
          htmlCol += '<div style="display:flex;align-items:center;justify-content:space-between;padding:7px 10px;background:rgba(0,0,0,0.25);border-radius:8px;border:1px solid rgba(255,255,255,0.05)">' +
            '<div style="font-family:var(--mono);color:var(--text)">' + escHtml(c.email) + '</div>' +
            '<div style="font-size:11px;color:var(--text-dim)">' + escHtml(c.date) + '</div>' +
          '</div>';
        });
        if (d.domainColleaguesCount > d.domainColleagues.length) {
          htmlCol += '<div style="font-size:11px;color:var(--yellow);text-align:right">+' + (d.domainColleaguesCount - d.domainColleagues.length) + ' more colleagues at @' + escHtml(d.domain) + '</div>';
        }
        htmlCol += '</div>';
        colBody.innerHTML = htmlCol;
      }
    }
  }

  // Quick Store Form Pre-fill
  if (storeCard) {
    storeCard.style.display = 'block';
    var emailParts = d.query.split('@');
    var localName = emailParts[0].replace(/[._-]/g, ' ').replace(/\\b\\w/g, function(l){ return l.toUpperCase(); });
    var domainName = emailParts[1] ? emailParts[1].split('.')[0].replace(/\\b\\w/g, function(l){ return l.toUpperCase(); }) : '';

    var inName = document.getElementById('ms-store-name');
    var inComp = document.getElementById('ms-store-company');
    var inRole = document.getElementById('ms-store-role');
    var inNotes = document.getElementById('ms-store-notes');

    if (inName && !inName.value) inName.value = localName;
    if (inComp && !inComp.value) inComp.value = domainName;
    if (inNotes) inNotes.value = 'Inspected via Mail Store — Verdict: ' + d.verdict;
  }
}

function mailStoreOpenPitchStudioUI() {
  if (!_msCurrentLeadData) return;
  var d = _msCurrentLeadData;
  var modal = document.getElementById('ms-pitch-modal');
  if (!modal) return;

  var compLabel = document.getElementById('ms-pitch-company-label');
  var inSub = document.getElementById('ms-pitch-subject');
  var inBody = document.getElementById('ms-pitch-body');

  var companyName = (d.domain ? d.domain.split('.')[0].toUpperCase() : 'Company');
  if (compLabel) compLabel.textContent = companyName;

  if (d.suggestedPitch) {
    if (inSub) inSub.value = d.suggestedPitch.subject;
    if (inBody) inBody.value = d.suggestedPitch.body;
  }

  modal.classList.remove('hidden');
}

function mailStoreCopyCurrentPitch() {
  var inSub = document.getElementById('ms-pitch-subject');
  var inBody = document.getElementById('ms-pitch-body');
  var text = "Subject: " + (inSub ? inSub.value : "") + "\\n\\n" + (inBody ? inBody.value : "");
  navigator.clipboard.writeText(text).then(function() {
    if (typeof showToast === 'function') showToast('📋 Pitch copied to clipboard!', 'success');
  });
}

function mailStoreQueuePitchLead() {
  if (!_msCurrentLeadData) return;
  mailStoreSaveSingle('both');
  var modal = document.getElementById('ms-pitch-modal');
  if (modal) modal.classList.add('hidden');
}

function mailStoreOpenPitchInComposer() {
  if (!_msCurrentLeadData) return;
  var inSub = document.getElementById('ms-pitch-subject');
  var inBody = document.getElementById('ms-pitch-body');

  var modal = document.getElementById('ms-pitch-modal');
  if (modal) modal.classList.add('hidden');

  var compModal = document.getElementById('email-composer-modal');
  if (compModal) {
    compModal.classList.remove('hidden');
    var cEmail = document.getElementById('comp-email');
    var cSub = document.getElementById('comp-subject');
    var cBody = document.getElementById('comp-body');
    if (cEmail) cEmail.value = _msCurrentLeadData.query;
    if (cSub && inSub) cSub.value = inSub.value;
    if (cBody && inBody) cBody.value = inBody.value;
  }
}

async function mailStoreSaveSingle(dest) {
  var inEmail = document.getElementById('ms-single-input');
  var inName = document.getElementById('ms-store-name');
  var inComp = document.getElementById('ms-store-company');
  var inRole = document.getElementById('ms-store-role');
  var inNotes = document.getElementById('ms-store-notes');
  var inStrict = document.getElementById('ms-store-strict');

  var email = (inEmail ? inEmail.value : '').trim();
  if (!email || !email.includes('@')) {
    if (typeof showToast === 'function') showToast('Please enter a valid email address first', 'warn');
    return;
  }

  var lead = {
    email: email,
    name: inName ? inName.value.trim() : '',
    company: inComp ? inComp.value.trim() : '',
    role: inRole ? inRole.value.trim() : 'Recruiter',
    notes: inNotes ? inNotes.value.trim() : ''
  };

  var strict = inStrict ? inStrict.checked : true;
  var baseUrl = typeof API_BASE !== 'undefined' ? API_BASE : '';

  try {
    var res = await fetch(baseUrl + '/api/mail-store/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leads: [lead],
        destination: dest || 'both',
        strictDedup: strict
      })
    });
    var d = await res.json();
    if (d.ok) {
      if (d.storedCount > 0) {
        if (typeof showToast === 'function') {
          showToast('✅ Saved lead to Mail Store (' + (dest === 'queue' ? 'Queue' : (dest === 'both' ? 'DB + Queue' : 'Recruiter DB')) + ')', 'success');
        }
      } else {
        if (typeof showToast === 'function') {
          showToast('🛡️ Duplicate Shield: Email already exists in sent history. Skipped!', 'warn');
        }
      }
      loadMailStoreUI();
    } else {
      if (typeof showToast === 'function') showToast('Error: ' + (d.error || 'Failed to save'), 'error');
    }
  } catch(e) {
    console.error('Mail store save error:', e);
    if (typeof showToast === 'function') showToast('Error saving lead: ' + e.message, 'error');
  }
}

function mailStoreFillSampleBatch() {
  var sample = "spruha.bhagde@zensar.com, Senior Tech Recruiter\\n" +
    "najain@deqode.com, Hiring Manager\\n" +
    "recruiter.talent@google.com, Google Cloud Staffing\\n" +
    "sarah.connor@freshai2026.io, Lead Recruiter\\n" +
    "alex.v@nexustech.org, HR Partner\\n" +
    "bhargav@volgotechnologies.com\\n" +
    "careers@innovatefuture.dev";
  var el = document.getElementById('ms-batch-text');
  if (el) el.value = sample;
}

function mailStoreHandleDrop(event) {
  event.preventDefault();
  var dropZone = document.getElementById('ms-drop-zone');
  if (dropZone) {
    dropZone.style.borderColor = 'rgba(99,102,241,0.35)';
    dropZone.style.background = 'rgba(0,0,0,0.2)';
  }
  var files = event.dataTransfer ? event.dataTransfer.files : null;
  if (files && files.length > 0) {
    mailStoreProcessFile(files[0]);
  }
}

function mailStoreHandleFileSelect(event) {
  var files = event.target ? event.target.files : null;
  if (files && files.length > 0) {
    mailStoreProcessFile(files[0]);
  }
}

function mailStoreProcessFile(file) {
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(e) {
    var text = e.target.result;
    var ta = document.getElementById('ms-batch-text');
    if (ta) ta.value = text;
    if (typeof showToast === 'function') showToast('📁 Loaded file (' + file.name + '). Running deep audit...', 'info');
    mailStoreRunBatchAudit();
  };
  reader.readAsText(file);
}

async function mailStoreRunBatchAudit() {
  var ta = document.getElementById('ms-batch-text');
  var text = (ta ? ta.value : '').trim();
  if (!text) {
    if (typeof showToast === 'function') showToast('Please paste or drop email leads first', 'warn');
    return;
  }

  var baseUrl = typeof API_BASE !== 'undefined' ? API_BASE : '';
  if (typeof showToast === 'function') showToast('⚡ Running parallel in-memory audit on email batch...', 'info');

  try {
    var res = await fetch(baseUrl + '/api/email-analysis/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text })
    });
    var d = await res.json();
    if (!d.ok) return;

    _msBatchResults = d;
    _msBatchFilter = 'all';

    var summaryBox = document.getElementById('ms-batch-summary');
    if (summaryBox) summaryBox.style.display = 'block';

    mailStoreRenderBatchChips();
    mailStoreRenderBatchTable();

    if (typeof showToast === 'function') {
      showToast('🎉 Batch audit complete! Found: ' + d.total + ' (Fresh: ' + d.freshCount + ', Already Sent: ' + d.alreadySentCount + ')', 'success');
    }
  } catch(e) {
    console.error('Batch audit error:', e);
    if (typeof showToast === 'function') showToast('Batch audit error: ' + e.message, 'error');
  }
}

function mailStoreRenderBatchChips() {
  if (!_msBatchResults) return;
  var d = _msBatchResults;
  var container = document.getElementById('ms-batch-chips');
  if (!container) return;

  var chips = [
    { id: 'all', label: 'All (' + d.total + ')', color: 'var(--text)' },
    { id: 'fresh', label: '🟢 Fresh & Safe (' + d.freshCount + ')', color: 'var(--green)' },
    { id: 'already_sent', label: '🔴 Already Sent (' + d.alreadySentCount + ')', color: 'var(--red)' },
    { id: 'colleague', label: '🟡 Colleague Active (' + d.colleagueCount + ')', color: 'var(--yellow)' },
    { id: 'blocked', label: '⛔ Blocked (' + d.blockedCount + ')', color: 'var(--red)' }
  ];

  var html = '';
  chips.forEach(function(c) {
    var active = (_msBatchFilter === c.id);
    var style = 'padding:6px 12px;font-size:11px;border-radius:12px;cursor:pointer;font-weight:700;' +
      (active ? 'background:rgba(255,255,255,0.15);border:1px solid ' + c.color + ';color:' + c.color : 'background:rgba(0,0,0,0.25);border:1px solid rgba(255,255,255,0.06);color:var(--text-dim)');
    html += '<span style="' + style + '" data-filter="' + c.id + '" onclick="mailStoreFilterBatch(this.getAttribute(&quot;data-filter&quot;))">' + c.label + '</span>';
  });
  container.innerHTML = html;
}

function mailStoreFilterBatch(filter) {
  _msBatchFilter = filter;
  mailStoreRenderBatchChips();
  mailStoreRenderBatchTable();
}

function mailStoreRenderBatchTable() {
  if (!_msBatchResults || !_msBatchResults.results) return;
  var tb = document.getElementById('ms-batch-table-body');
  if (!tb) return;

  var items = _msBatchResults.results.filter(function(r) {
    if (_msBatchFilter === 'all') return true;
    if (_msBatchFilter === 'fresh') return r.status === 'FRESH';
    if (_msBatchFilter === 'already_sent') return r.status === 'ALREADY_SENT';
    if (_msBatchFilter === 'colleague') return r.status === 'COLLEAGUE_CONTACTED';
    if (_msBatchFilter === 'blocked') return r.status === 'BLOCKED';
    return true;
  });

  if (items.length === 0) {
    tb.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--text-dim)">No leads match the selected filter.</td></tr>';
    return;
  }

  var html = '';
  items.forEach(function(item) {
    var badgeBg = 'rgba(255,255,255,0.1)';
    var badgeColor = 'var(--text)';
    var badgeText = item.statusText;

    if (item.status === 'FRESH') {
      badgeBg = 'rgba(52,211,153,0.15)';
      badgeColor = 'var(--green)';
      badgeText = '✅ 100% FRESH';
    } else if (item.status === 'ALREADY_SENT') {
      badgeBg = 'rgba(248,113,113,0.15)';
      badgeColor = 'var(--red)';
      badgeText = '🚫 ALREADY SENT';
    } else if (item.status === 'COLLEAGUE_CONTACTED') {
      badgeBg = 'rgba(251,191,36,0.15)';
      badgeColor = 'var(--yellow)';
      badgeText = '⚠️ COLLEAGUE SENT';
    } else if (item.status === 'BLOCKED') {
      badgeBg = 'rgba(248,113,113,0.2)';
      badgeColor = 'var(--red)';
      badgeText = '⛔ BLOCKED';
    } else if (item.status === 'QUEUED') {
      badgeBg = 'rgba(96,165,250,0.15)';
      badgeColor = 'var(--blue)';
      badgeText = '📬 IN QUEUE';
    }

    var scoreColor = (item.qualityScore >= 80) ? 'var(--green)' : ((item.qualityScore >= 60) ? 'var(--yellow)' : 'var(--text-dim)');

    html += '<tr>' +
      '<td><span style="font-family:var(--mono);font-weight:700">' + escHtml(item.email) + '</span></td>' +
      '<td>' + escHtml(item.company || '@' + item.domain) + '</td>' +
      '<td><span style="font-size:10px;padding:2px 6px;border-radius:4px;border:1px solid ' + scoreColor + ';color:' + scoreColor + ';font-weight:800">' + (item.qualityScore || 50) + '%</span></td>' +
      '<td><span style="font-size:10px;padding:3px 8px;border-radius:6px;background:' + badgeBg + ';color:' + badgeColor + ';font-weight:800">' + badgeText + '</span></td>' +
      '<td><span style="color:var(--text-dim)">' + escHtml(item.lastDate || '—') + '</span></td>' +
      '<td><button class="btn btn-ghost" style="padding:2px 8px;font-size:11px" onclick="mailStoreInspectQuick(&quot;' + escAttr(item.email) + '&quot;)">Deep Audit</button></td>' +
    '</tr>';
  });
  tb.innerHTML = html;
}

async function mailStoreSaveBatchFresh() {
  if (!_msBatchResults || !_msBatchResults.results) return;
  var freshList = _msBatchResults.results.filter(function(r) { return r.status === 'FRESH'; });
  if (freshList.length === 0) {
    if (typeof showToast === 'function') showToast('No fresh leads found in this batch (all are already sent or blocked)', 'warn');
    return;
  }

  var baseUrl = typeof API_BASE !== 'undefined' ? API_BASE : '';
  try {
    var res = await fetch(baseUrl + '/api/mail-store/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        emails: freshList.map(function(r){ return r.email; }),
        destination: 'both',
        strictDedup: true
      })
    });
    var d = await res.json();
    if (d.ok) {
      if (typeof showToast === 'function') {
        showToast('🎉 Success: Stored & Queued ' + d.storedCount + ' fresh leads! Filtered ' + d.skippedCount + ' duplicates.', 'success');
      }
      loadMailStoreUI();
    }
  } catch(e) {
    console.error('Batch save error:', e);
  }
}

function mailStoreCopyFresh() {
  if (!_msBatchResults || !_msBatchResults.results) return;
  var fresh = _msBatchResults.results.filter(function(r) { return r.status === 'FRESH'; }).map(function(r) { return r.email; });
  if (fresh.length === 0) {
    if (typeof showToast === 'function') showToast('No fresh leads to copy', 'warn');
    return;
  }
  navigator.clipboard.writeText(fresh.join('\\n')).then(function() {
    if (typeof showToast === 'function') showToast('📋 Copied ' + fresh.length + ' fresh emails to clipboard', 'success');
  });
}

function mailStoreExportBatchCSV() {
  if (!_msBatchResults || !_msBatchResults.results) return;
  var rows = [['Email', 'Company', 'Status', 'QualityScore', 'LastContactDate', 'CanSendSafely']];
  _msBatchResults.results.forEach(function(r) {
    rows.push([r.email, r.company || r.domain, r.status, r.qualityScore || 50, r.lastDate, r.canSend ? 'YES' : 'NO']);
  });
  var csv = rows.map(function(row) {
    return row.map(function(cell) { return '"' + String(cell).replace(/"/g, '""') + '"'; }).join(',');
  }).join('\\n');

  var blob = new Blob([csv], { type: 'text/csv' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'email_audit_report_' + new Date().toISOString().split('T')[0] + '.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function mailStoreDebounceHistory(val) {
  if (_msHistoryTimer) clearTimeout(_msHistoryTimer);
  _msHistoryTimer = setTimeout(function() {
    mailStoreLoadHistory(1);
  }, 220);
}

async function mailStoreLoadHistory(page) {
  _msHistoryPage = page || 1;
  var q = (document.getElementById('ms-history-search') ? document.getElementById('ms-history-search').value : '').trim();
  var tb = document.getElementById('ms-history-table-body');
  if (tb) tb.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:18px;color:var(--text-dim)">Loading sent history...</td></tr>';

  var baseUrl = typeof API_BASE !== 'undefined' ? API_BASE : '';
  try {
    var res = await fetch(baseUrl + '/api/email-history?page=' + _msHistoryPage + '&limit=50&search=' + encodeURIComponent(q));
    var d = await res.json();
    if (!d.ok) return;

    if (tb) {
      if (!d.data || d.data.length === 0) {
        tb.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--text-dim)">No sent history records found.</td></tr>';
      } else {
        var html = '';
        d.data.forEach(function(r) {
          var openBadge = r.opened
            ? '<span style="font-size:10px;padding:2px 6px;border-radius:4px;background:rgba(52,211,153,0.15);color:var(--green)">👁️ Opened</span>'
            : '<span style="font-size:10px;color:var(--text-dim)">Unopened</span>';
          if (r.resumeClicked) {
            openBadge += ' <span style="font-size:10px;padding:2px 6px;border-radius:4px;background:rgba(129,140,248,0.15);color:var(--accent)">📄 Clicked</span>';
          }

          html += '<tr>' +
            '<td><span style="font-family:var(--mono);font-weight:700">' + escHtml(r.email) + '</span></td>' +
            '<td>' + escHtml(r.company || '—') + '</td>' +
            '<td><span style="color:var(--accent);font-weight:700">' + escHtml(r.date) + '</span></td>' +
            '<td><span style="color:var(--text-dim)">' + escHtml(r.hour) + '</span></td>' +
            '<td>' + openBadge + '</td>' +
            '<td><button class="btn btn-ghost" style="padding:2px 8px;font-size:11px" onclick="mailStoreInspectQuick(&quot;' + escAttr(r.email) + '&quot;)">&#x1F50D; Inspect</button></td>' +
          '</tr>';
        });
        tb.innerHTML = html;
      }
    }

    var info = document.getElementById('ms-history-pagination-info');
    if (info) {
      var totalPages = Math.ceil(d.total / d.limit) || 1;
      info.textContent = 'Showing page ' + d.page + ' of ' + totalPages + ' (' + d.total.toLocaleString() + ' sent records)';
    }

    var btnWrap = document.getElementById('ms-history-pagination-btns');
    if (btnWrap) {
      var totalPages = Math.ceil(d.total / d.limit) || 1;
      var bHtml = '';
      if (_msHistoryPage > 1) {
        bHtml += '<button class="btn btn-ghost" style="padding:3px 8px;font-size:11px" onclick="mailStoreLoadHistory(' + (_msHistoryPage - 1) + ')">&laquo; Prev</button>';
      }
      bHtml += '<span style="padding:3px 8px;font-size:11px;color:var(--cyan);font-weight:700">' + _msHistoryPage + '</span>';
      if (_msHistoryPage < totalPages) {
        bHtml += '<button class="btn btn-ghost" style="padding:3px 8px;font-size:11px" onclick="mailStoreLoadHistory(' + (_msHistoryPage + 1) + ')">Next &raquo;</button>';
      }
      btnWrap.innerHTML = bHtml;
    }

  } catch(e) {
    console.error('History load error:', e);
  }
}

`;

html = html.slice(0, startIdx) + ULTRA_JS + html.slice(endIdx);
fs.writeFileSync(indexPath, html, 'utf8');

// Test JS compilation with vm.Script!
const scriptMatch = html.match(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/i);
try {
  new vm.Script(scriptMatch[1], { filename: 'inline_script.js' });
  console.log('🎉 SUCCESS: Injected Ultra JS compiles with ZERO syntax errors!');
} catch (e) {
  console.error('Syntax error:', e.stack);
  process.exit(1);
}
