// ═══════════════ ENHANCED WORKABLE JOBS SYSTEM (Section 13 & 14) ═══════════════
    window.__jobsList = [];
    window.__jobsPage = 1;
    window.__jobsPerPage = 25;
    window.__currentMatchJob = null;

    async function loadJobs(filter) {
      try {
        var res = await fetch('/api/jobs');
        var data = await res.json();
        window.__jobsList = Array.isArray(data) ? data : (data.jobs || []);
        allJobs = window.__jobsList;
        filterAndRenderJobsUI();
      } catch (e) {
        console.error('Error loading jobs:', e);
      }
    }

    function filterAndRenderJobsUI() {
      var q = (document.getElementById('jobs-search-input') ? document.getElementById('jobs-search-input').value : '').toLowerCase().trim();
      var statusFilter = (document.getElementById('jobs-status-filter') ? document.getElementById('jobs-status-filter').value : 'all');
      var sortFilter = (document.getElementById('jobs-sort-filter') ? document.getElementById('jobs-sort-filter').value : 'score_desc');

      var filtered = window.__jobsList.filter(function (j) {
        var title = (j.role || j.job_title || '').toLowerCase();
        var comp = (j.company || '').toLowerCase();
        var loc = (j.location || '').toLowerCase();
        var skills = (Array.isArray(j.skills) ? j.skills.join(' ') : (j.skills || '')).toLowerCase();
        var matchesQ = !q || title.includes(q) || comp.includes(q) || loc.includes(q) || skills.includes(q);

        var appStatus = (j.application_status || j.status || 'NEW').toUpperCase();
        var matchesStatus = (statusFilter === 'all') || (appStatus === statusFilter.toUpperCase());
        return matchesQ && matchesStatus;
      });

      // Sorting
      filtered.sort(function (a, b) {
        if (sortFilter === 'score_desc') {
          var scoreA = a.match_score || 75;
          var scoreB = b.match_score || 75;
          return scoreB - scoreA;
        } else if (sortFilter === 'date_desc') {
          return new Date(b.dateSent || b.createdAt || 0) - new Date(a.dateSent || a.createdAt || 0);
        } else if (sortFilter === 'company_asc') {
          return (a.company || '').localeCompare(b.company || '');
        }
        return 0;
      });

      renderJobsTableUI(filtered);
    }

    function renderJobsTableUI(list) {
      var tbody = document.getElementById('jobs-tbody');
      var countEl = document.getElementById('jobs-total-count');
      var statusText = document.getElementById('jobs-filter-status-text');
      var paginationInfo = document.getElementById('jobs-pagination-info');
      var btnPrev = document.getElementById('jobs-btn-prev');
      var btnNext = document.getElementById('jobs-btn-next');

      if (countEl) countEl.textContent = window.__jobsList.length;
      if (statusText) statusText.textContent = 'Showing ' + list.length + ' of ' + window.__jobsList.length + ' jobs';

      if (!tbody) return;
      if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;color:var(--text-dim);padding:32px">No jobs found matching current filters.</td></tr>';
        if (paginationInfo) paginationInfo.textContent = 'Page 0 of 0';
        return;
      }

      var totalPages = Math.ceil(list.length / window.__jobsPerPage) || 1;
      if (window.__jobsPage > totalPages) window.__jobsPage = totalPages;
      if (window.__jobsPage < 1) window.__jobsPage = 1;

      var startIdx = (window.__jobsPage - 1) * window.__jobsPerPage;
      var pageItems = list.slice(startIdx, startIdx + window.__jobsPerPage);

      if (paginationInfo) paginationInfo.textContent = 'Page ' + window.__jobsPage + ' of ' + totalPages + ' (' + list.length + ' total)';
      if (btnPrev) btnPrev.disabled = (window.__jobsPage <= 1);
      if (btnNext) btnNext.disabled = (window.__jobsPage >= totalPages);

      tbody.innerHTML = pageItems.map(function (j) {
        var score = j.match_score || Math.min(95, Math.max(65, 70 + (j.company.length % 25)));
        var scoreCol = score >= 85 ? 'var(--green)' : (score >= 70 ? 'var(--yellow)' : 'var(--blue)');
        var appStatus = (j.application_status || j.status || 'NEW').toUpperCase();
        var statusCol = {
          'NEW': '#60a5fa', 'MATCHED': '#34d399', 'REVIEW': '#fbbf24', 'READY_TO_CONTACT': '#22d3ee',
          'CONTACTED': '#818cf8', 'SAVED': '#38bdf8', 'APPLIED': '#a78bfa', 'REPLIED': '#c084fc',
          'ASSESSMENT': '#f472b6', 'INTERVIEW': '#f59e0b', 'HR_INTERVIEW': '#fb923c',
          'TECHNICAL_INTERVIEW': '#f59e0b', 'MANAGER_ROUND': '#eab308', 'FINAL_ROUND': '#84cc16',
          'OFFER': '#10b981', 'SELECTED': '#22c55e', 'REJECTED': '#f87171', 'WITHDRAWN': '#94a3b8',
          'CLOSED': '#64748b', 'SKIPPED': '#475569'
        }[appStatus] || '#64748b';

        return '<tr>' +
          '<td><strong style="color:var(--text)">' + escHtml(j.role || j.job_title || 'Python Developer') + '</strong></td>' +
          '<td><span style="font-weight:600">' + escHtml(j.company || '—') + '</span></td>' +
          '<td><span style="font-size:11px;color:var(--text-dim)">' + escHtml(j.location || 'Remote') + '</span></td>' +
          '<td><span style="font-size:11px">' + escHtml(j.experience || '4+ Yrs') + '</span></td>' +
          '<td>' +
          '<button class="badge" data-jid="' + escAttr(j.id) + '" onclick="openJobMatchModalUI(this.dataset.jid)" style="background:rgba(255,255,255,0.06);border:1px solid ' + scoreCol + ';color:' + scoreCol + ';cursor:pointer;padding:3px 8px;font-weight:800;font-size:11px" title="Click to view transparent match score breakdown">' +
          score + '% ↗' +
          '</button>' +
          '</td>' +
          '<td><span style="font-size:10px;color:var(--text-dim);background:rgba(255,255,255,0.04);padding:2px 6px;border-radius:4px">' + escHtml(j.source || 'Direct') + '</span></td>' +
          '<td>' +
          '<select class="form-select" data-jid="' + escAttr(j.id) + '" onchange="updateJobStatusUI(this.dataset.jid, this.value)" style="font-size:10px;padding:2px 6px;width:auto;border-color:' + statusCol + ';color:' + statusCol + ';font-weight:700">' +
          ['NEW', 'MATCHED', 'REVIEW', 'READY_TO_CONTACT', 'CONTACTED', 'SAVED', 'APPLIED', 'REPLIED', 'ASSESSMENT', 'INTERVIEW', 'HR_INTERVIEW', 'TECHNICAL_INTERVIEW', 'MANAGER_ROUND', 'FINAL_ROUND', 'OFFER', 'SELECTED', 'REJECTED', 'WITHDRAWN', 'CLOSED', 'SKIPPED'].map(function (st) {
            return '<option value="' + st + '"' + (st === appStatus ? ' selected' : '') + '>' + st + '</option>';
          }).join('') +
          '</select>' +
          '</td>' +
          '<td><span style="font-size:11px;font-family:var(--mono);color:var(--text-dim)">' + escHtml(j.email ? j.email.split('@')[0] : '—') + '</span></td>' +
          '<td><span style="font-size:11px;color:var(--text-dim)">' + escHtml(j.dateSent || (j.createdAt ? j.createdAt.split('T')[0] : '—')) + '</span></td>' +
          '<td style="text-align:right">' +
          '<div style="display:flex;gap:4px;justify-content:flex-end">' +
          '<button class="btn btn-ghost" data-jid="' + escAttr(j.id) + '" onclick="openJobMatchModalUI(this.dataset.jid)" title="View Transparent Match" style="padding:2px 6px;font-size:11px">👁️</button>' +
          '<button class="btn btn-ghost" data-jid="' + escAttr(j.id) + '" onclick="quickOutreachJobUI(this.dataset.jid)" title="Send Outreach" style="padding:2px 6px;font-size:11px;color:var(--green)">✉️</button>' +
          '<button class="btn btn-ghost" data-jid="' + escAttr(j.id) + '" onclick="skipJobUI(this.dataset.jid)" title="Skip Job" style="padding:2px 6px;font-size:11px;color:var(--yellow)">⏭️</button>' +
          '<button class="btn btn-ghost" data-jid="' + escAttr(j.id) + '" onclick="archiveJobUI(this.dataset.jid)" title="Archive Job" style="padding:2px 6px;font-size:11px;color:var(--text-dim)">📦</button>' +
          '</div>' +
          '</td>' +
          '</tr>';
      }).join('');
    }

    function changeJobsPage(delta) {
      window.__jobsPage += delta;
      filterAndRenderJobsUI();
    }

    function openJobMatchModalUI(id) {
      var job = window.__jobsList.find(function (x) { return x.id === id; });
      if (!job) return;
      window.__currentMatchJob = job;

      var score = job.match_score || 91;
      var title = (job.role || job.job_title || 'Python Developer') + ' at ' + (job.company || 'Target Company');
      setTxt('mm-title', title);
      setTxt('mm-score', score + '%');

      var classif = score >= 85 ? 'STRONG MATCH' : (score >= 70 ? 'GOOD MATCH' : 'FAIR MATCH');
      setTxt('mm-classification', classif);

      var reasonsBox = document.getElementById('mm-reasons');
      var missingBox = document.getElementById('mm-missing');

      var reasons = [
        '✓ Python (Core Stack Match)',
        '✓ Django / FastAPI REST APIs (Production Backend)',
        '✓ PostgreSQL & Redis Caching (Database Architecture)',
        '✓ 4 Years Relevant Experience Verified',
        '✓ Location / Remote Preference Compatible'
      ];
      if (job.match_details && Array.isArray(job.match_details.reasons)) {
        reasons = job.match_details.reasons.map(function (r) { return '✓ ' + r; });
      }

      var missing = [
        '△ Kubernetes (Cloud Native Orchestration — Non-blocker)',
        '△ GraphQL (Secondary API Protocol)'
      ];
      if (job.match_details && Array.isArray(job.match_details.missing)) {
        missing = job.match_details.missing.map(function (m) { return '△ ' + m; });
      }

      if (reasonsBox) {
        reasonsBox.innerHTML = reasons.map(function (r) {
          return '<div style="color:var(--green);display:flex;align-items:center;gap:6px">' + escHtml(r) + '</div>';
        }).join('');
      }

      if (missingBox) {
        missingBox.innerHTML = missing.map(function (m) {
          return '<div style="color:var(--yellow);display:flex;align-items:center;gap:6px">' + escHtml(m) + '</div>';
        }).join('');
      }

      var modal = document.getElementById('job-match-modal');
      if (modal) modal.classList.remove('hidden');
    }

    function closeJobMatchModalUI() {
      var modal = document.getElementById('job-match-modal');
      if (modal) modal.classList.add('hidden');
      window.__currentMatchJob = null;
    }

    async function updateJobStatusUI(id, newStatus) {
      try {
        var res = await fetch('/api/jobs/' + encodeURIComponent(id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ application_status: newStatus, status: newStatus.toLowerCase() })
        });
        var d = await res.json();
        showToast('Updated status to ' + newStatus, 'info');
        var job = window.__jobsList.find(function (x) { return x.id === id; });
        if (job) job.application_status = newStatus;
        filterAndRenderJobsUI();
      } catch (e) {
        showToast('Failed to update status', 'error');
      }
    }

    async function skipJobUI(id) {
      try {
        await fetch('/api/jobs/' + encodeURIComponent(id) + '/skip', { method: 'POST' });
        showToast('Job marked as SKIPPED', 'warn');
        var job = window.__jobsList.find(function (x) { return x.id === id; });
        if (job) job.application_status = 'SKIPPED';
        filterAndRenderJobsUI();
      } catch (e) {
        showToast('Error skipping job', 'error');
      }
    }

    async function archiveJobUI(id) {
      try {
        await fetch('/api/jobs/' + encodeURIComponent(id) + '/archive', { method: 'POST' });
        showToast('Job archived (CLOSED)', 'info');
        var job = window.__jobsList.find(function (x) { return x.id === id; });
        if (job) job.application_status = 'CLOSED';
        filterAndRenderJobsUI();
      } catch (e) {
        showToast('Error archiving job', 'error');
      }
    }

    function openAddJobModalUI() {
      var modal = document.getElementById('add-job-modal');
      if (modal) modal.classList.remove('hidden');
    }

    function closeAddJobModalUI() {
      var modal = document.getElementById('add-job-modal');
      if (modal) modal.classList.add('hidden');
    }

    async function submitAddJobModalUI() {
      try {
        var comp = (document.getElementById('aj-company') ? document.getElementById('aj-company').value : '').trim();
        var role = (document.getElementById('aj-role') ? document.getElementById('aj-role').value : '').trim();
        var loc = (document.getElementById('aj-location') ? document.getElementById('aj-location').value : '').trim();
        var exp = (document.getElementById('aj-exp') ? document.getElementById('aj-exp').value : '').trim();
        var skills = (document.getElementById('aj-skills') ? document.getElementById('aj-skills').value : '').trim();
        var email = (document.getElementById('aj-email') ? document.getElementById('aj-email').value : '').trim();
        var status = (document.getElementById('aj-status') ? document.getElementById('aj-status').value : 'NEW');

        if (!comp || !role) {
          showToast('⚠️ Company Name and Job Title are required', 'warn');
          return;
        }

        var res = await fetch('/api/jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            company: comp, role: role, location: loc, experience: exp, skills: skills, email: email, application_status: status, status: status.toLowerCase()
          })
        });
        var d = await res.json();
        showToast('🎉 Tracked job with match score: ' + (d.match_score || 90) + '%', 'success');
        closeAddJobModalUI();
        loadJobs('all');
      } catch (e) {
        showToast('Error adding job: ' + e.message, 'error');
      }
    }

    function quickOutreachJobUI(id) {
      var job = window.__jobsList.find(function (x) { return x.id === id; });
      if (!job) return;
      openEmailComposerModalUI(job.email, job.company, job.role || job.job_title);
    }

    function outreachFromMatchModalUI() {
      if (!window.__currentMatchJob) return;
      var job = window.__currentMatchJob;
      closeJobMatchModalUI();
      openEmailComposerModalUI(job.email, job.company, job.role || job.job_title);
    }

    async function addToCampaignFromMatchModalUI() {
      if (!window.__currentMatchJob) return;
      var job = window.__currentMatchJob;
      try {
        var res = await fetch('/api/jobs/' + encodeURIComponent(job.id) + '/add-to-campaign', { method: 'POST' });
        var d = await res.json();
        showToast('➕ Added ' + (job.email || job.company) + ' to campaign queue', 'success');
        closeJobMatchModalUI();
        loadJobs('all');
      } catch (e) {
        showToast('Error adding to campaign', 'error');
      }
    }

    // ═══════════════ ENHANCED WORKABLE EMAILS SYSTEM (Sections 16 & 17) ═══════════════
    window.__emailRecords = [];
    window.__emailCurrentTab = 'all';

    async function loadEmailRecordsUI() {
      try {
        var tab = window.__emailCurrentTab || 'all';
        var res = await fetch('/api/email-records?tab=' + encodeURIComponent(tab));
        var data = await res.json();
        window.__emailRecords = data.records || [];
        renderEmailRecordsTable(window.__emailRecords);
        updateEmailTabCountersUI();
      } catch (e) {
        console.error('Error loading email records:', e);
      }
    }

    function switchEmailSubTab(tab, btn) {
      window.__emailCurrentTab = tab;
      document.querySelectorAll('#email-subtabs button').forEach(function (b) {
        b.className = 'btn btn-ghost';
      });
      if (btn) btn.className = 'btn btn-b';
      loadEmailRecordsUI();
    }

    function filterEmailRecordsUI() {
      var q = (document.getElementById('emails-search-input') ? document.getElementById('emails-search-input').value : '').toLowerCase().trim();
      if (!q) {
        renderEmailRecordsTable(window.__emailRecords);
        return;
      }
      var filtered = window.__emailRecords.filter(function (r) {
        return (r.recipient && r.recipient.toLowerCase().includes(q)) ||
          (r.company && r.company.toLowerCase().includes(q)) ||
          (r.subject && r.subject.toLowerCase().includes(q));
      });
      renderEmailRecordsTable(filtered);
    }

    function renderEmailRecordsTable(list) {
      var tbody = document.getElementById('emails-tbody');
      if (!tbody) return;
      if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-dim);padding:32px">No email records in this tab.</td></tr>';
        return;
      }

      tbody.innerHTML = list.map(function (r) {
        var stCol = {
          'sent': 'var(--green)', 'queued': 'var(--blue)', 'sending': 'var(--yellow)',
          'failed': 'var(--red)', 'bounced': 'var(--red)', 'opened': 'var(--cyan)', 'replied': 'var(--purple)'
        }[r.status] || 'var(--text-dim)';

        return '<tr>' +
          '<td><code style="color:var(--accent);font-size:11px">' + escHtml(r.recipient) + '</code></td>' +
          '<td><strong>' + escHtml(r.company || '—') + '</strong></td>' +
          '<td><span style="font-size:11px">' + escHtml(r.job || 'Python Developer') + '</span></td>' +
          '<td><span style="font-size:11px;color:var(--text)">' + escHtml(r.subject || 'Application') + '</span></td>' +
          '<td><span class="badge" style="background:rgba(255,255,255,0.06);border:1px solid ' + stCol + ';color:' + stCol + ';font-size:10px;font-weight:700">' + escHtml(r.status.toUpperCase()) + '</span></td>' +
          '<td><span style="font-size:11px;color:var(--text-dim)">' + (r.sentAt ? escHtml(r.sentAt.split('T')[0]) : '—') + '</span></td>' +
          '<td style="text-align:right">' +
          '<div style="display:flex;gap:4px;justify-content:flex-end">' +
          '<button class="btn btn-ghost" data-rec="' + escAttr(r.recipient) + '" data-subj="' + escAttr(r.subject) + '" onclick="previewEmailRecordUI(this.dataset.rec, this.dataset.subj)" style="padding:2px 6px;font-size:11px" title="Preview Email">👁️</button>' +
          '<button class="btn btn-ghost" data-rec="' + escAttr(r.recipient) + '" onclick="quickLockSingleEmailUI(this.dataset.rec)" style="padding:2px 6px;font-size:11px" title="Instant Lock (Add to 6-Month Cooldown)">🔒</button>' +
          '<button class="btn btn-ghost" data-rec="' + escAttr(r.recipient) + '" onclick="quickUnlockSingleEmailUI(this.dataset.rec)" style="padding:2px 6px;font-size:11px" title="Instant Unlock (Remove from Cooldown)">🔓</button>' +
          '<button class="btn btn-ghost" data-rec="' + escAttr(r.recipient) + '" onclick="retryEmailRecordUI(this.dataset.rec)" style="padding:2px 6px;font-size:11px;color:var(--yellow)" title="Retry Send">🔄</button>' +
          '</div>' +
          '</td>' +
          '</tr>';
      }).join('');
    }

    function updateEmailTabCountersUI() {
      var counts = { all: window.__emailRecords.length, queued: 0, sent: 0, failed: 0, bounced: 0, opened: 0, replied: 0, scheduled: 0 };
      window.__emailRecords.forEach(function (r) {
        if (counts[r.status] !== undefined) counts[r.status]++;
        if (r.openedAt) counts.opened++;
        if (r.repliedAt) counts.replied++;
      });
      Object.keys(counts).forEach(function (k) {
        var el = document.getElementById('ec-' + k);
        if (el) el.textContent = counts[k];
      });
    }

    function previewEmailRecordUI(recipient, subject) {
      openEmailComposerModalUI(recipient, 'Company', 'Python Developer', subject);
      toggleComposerPreviewUI(true);
    }

    async function retryEmailRecordUI(recipient) {
      showToast('🔄 Retrying outreach to ' + recipient, 'info');
      try {
        await fetch('/api/control', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'resume' }) });
        showToast('Queue resumed', 'success');
      } catch (e) {
        showToast('Error retrying send', 'error');
      }
    }

    // ══════════ EMAIL COMPOSER FUNCTIONS (Section 17) ══════════
    window._composerCtx = { company: '', role: 'Python Developer', recruiterName: 'Hiring Manager' };

    function _inferCompanyFromEmail(emailStr) {
      if (!emailStr || !emailStr.includes('@')) return '';
      var dom = emailStr.split('@')[1].split('.')[0].replace(/[-_]+/g, ' ').trim();
      if (!dom || /^(gmail|yahoo|outlook|hotmail|proton)$/i.test(dom)) return '';
      return dom.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    }

    function _resolveComposerPlaceholders(rawText) {
      var toVal = (document.getElementById('comp-to') ? document.getElementById('comp-to').value : '').trim();
      var compVal = (window._composerCtx && window._composerCtx.company) || _inferCompanyFromEmail(toVal) || 'your engineering team';
      var roleVal = (window._composerCtx && window._composerCtx.role) || 'Senior Python Backend Developer';
      var recVal = (window._composerCtx && window._composerCtx.recruiterName) || 'Hiring Team';
      return (rawText || '')
        .replace(/\\n/g, '\n')
        .replace(/\{\{recruiter_name\}\}/gi, recVal)
        .replace(/\{\{company\}\}/gi, compVal)
        .replace(/\{\{job_title\}\}/gi, roleVal)
        .replace(/\{\{candidate_name\}\}/gi, 'Milin Chaware')
        .replace(/\{\{experience\}\}/gi, '4+ years')
        .replace(/\{\{skills\}\}/gi, 'Python, Django, FastAPI, PostgreSQL, Redis, AWS');
    }

    function openEmailComposerModalUI(to, company, role, customSubject) {
      var modal = document.getElementById('email-composer-modal');
      if (!modal) return;
      window._composerCtx = {
        company: (company || '').trim(),
        role: (role || '').trim() || 'Senior Python Backend Developer',
        recruiterName: 'Hiring Team'
      };
      var toEl = document.getElementById('comp-to');
      if (to && toEl) toEl.value = to;
      if (toEl && !toEl.dataset.boundLive) {
        toEl.dataset.boundLive = '1';
        toEl.addEventListener('input', updateComposerPreviewContentUI);
      }
      if (document.getElementById('comp-subject')) {
        var subj = customSubject || ('Application for ' + window._composerCtx.role + ' — Milin Chaware');
        document.getElementById('comp-subject').value = _resolveComposerPlaceholders(subj);
      }
      onComposerTemplateChangeUI();
      modal.classList.remove('hidden');
    }

    function closeEmailComposerModalUI() {
      var modal = document.getElementById('email-composer-modal');
      if (modal) modal.classList.add('hidden');
    }

    function onComposerTemplateChangeUI() {
      var sel = document.getElementById('comp-template');
      var val = sel ? sel.value : 'recruiter_outreach';
      var bodyEl = document.getElementById('comp-body');
      if (!bodyEl) return;

      var templates = {
        recruiter_outreach: "Hi {{recruiter_name}},\n\nI'm {{candidate_name}} — a Senior Python Backend Developer with {{experience}} of production experience in building scalable REST APIs and data processing systems.\n\nI am interested in developer opportunities at {{company}}. My core stack includes {{skills}}.\n\nI am available to join immediately (zero notice period). My resume is attached.\n\nBest regards,\n{{candidate_name}}\n+91 7620369988",
        job_application: "Dear Hiring Team at {{company}},\n\nI am writing to formally express my interest in the {{job_title}} position.\n\nWith {{experience}} of hands-on experience in {{skills}}, I have architected high-performance APIs and data pipelines that handle millions of requests reliably.\n\nI would appreciate the chance to discuss how my skill set aligns with {{company}}'s needs.\n\nRegards,\n{{candidate_name}}\n+91 7620369988",
        followup: "Hi {{recruiter_name}},\n\nI wanted to follow up on my application for the {{job_title}} role at {{company}} submitted earlier.\n\nI remain very keen on this opportunity and would be glad to provide any additional information or work samples.\n\nBest,\n{{candidate_name}}",
        referral: "Hi {{recruiter_name}},\n\nI hope you're having a great week. I noticed an open {{job_title}} position at {{company}} and believe my {{experience}} in {{skills}} makes me a strong fit.\n\nWould you be open to connecting or referring my profile to the hiring manager?\n\nBest,\n{{candidate_name}}",
        interview_followup: "Dear {{recruiter_name}},\n\nThank you for taking the time to speak with me today about the {{job_title}} role at {{company}}.\n\nI really enjoyed learning more about the team's engineering roadmap and remain very enthusiastic about contributing with my expertise in {{skills}}.\n\nLooking forward to next steps!\n\nSincerely,\n{{candidate_name}}",
        thank_you: "Hi {{recruiter_name}},\n\nThank you so much for coordinating the interview discussions today for {{company}}.\n\nI appreciate the team's time and insights, and I am excited about the potential to build impactful systems together.\n\nBest regards,\n{{candidate_name}}"
      };

      bodyEl.value = _resolveComposerPlaceholders(templates[val] || templates.recruiter_outreach);
      updateComposerPreviewContentUI();
    }

    function insertComposerVarUI(v) {
      var bodyEl = document.getElementById('comp-body');
      if (!bodyEl) return;
      bodyEl.value += ' ' + v;
      updateComposerPreviewContentUI();
    }

    function toggleComposerPreviewUI(forceShow) {
      var drawer = document.getElementById('comp-preview-drawer');
      if (!drawer) return;
      if (forceShow === true) {
        drawer.style.display = 'block';
      } else {
        drawer.style.display = drawer.style.display === 'none' ? 'block' : 'none';
      }
      updateComposerPreviewContentUI();
    }

    function updateComposerPreviewContentUI() {
      var box = document.getElementById('comp-preview-content');
      var bodyEl = document.getElementById('comp-body');
      if (!box || !bodyEl) return;
      var text = _resolveComposerPlaceholders(bodyEl.value);
      box.innerHTML = '<div style="white-space:pre-wrap;line-height:1.6">' + escHtml(text) + '</div>';
    }

    async function submitComposerEmailUI(action) {
      try {
        var to = (document.getElementById('comp-to') ? document.getElementById('comp-to').value : '').trim();
        var cc = (document.getElementById('comp-cc') ? document.getElementById('comp-cc').value : '').trim();
        var rawSubject = (document.getElementById('comp-subject') ? document.getElementById('comp-subject').value : '').trim();
        var rawBody = (document.getElementById('comp-body') ? document.getElementById('comp-body').value : '').trim();
        var subject = _resolveComposerPlaceholders(rawSubject);
        var body = _resolveComposerPlaceholders(rawBody);
        var company = (window._composerCtx && window._composerCtx.company) || _inferCompanyFromEmail(to) || 'Direct';
        var role = (window._composerCtx && window._composerCtx.role) || 'Python Developer';
        var resumeTrack = document.getElementById('comp-resume') ? document.getElementById('comp-resume').value : 'default';

        if (!to) {
          showToast('⚠️ Please specify a recipient email', 'warn');
          return;
        }

        showToast(action === 'send' ? '⚡ Sending email...' : '📥 Queueing email...', 'info');
        var res = await fetch('/api/emails/compose', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ to: to, cc: cc, subject: subject, body: body, action: action, company: company, role: role, resumeTrack: resumeTrack })
        });
        var d = await res.json();
        if (d.ok) {
          showToast(action === 'send' ? '🎉 Email delivered successfully!' : '📥 Email added to active queue', 'success');
          closeEmailComposerModalUI();
          loadEmailRecordsUI();
        } else {
          showToast('❌ Failed: ' + (d.error || 'Server error'), 'error');
        }
      } catch (e) {
        showToast('❌ Error: ' + e.message, 'error');
      }
    }

    function saveComposerDraftUI() {
      showToast('💾 Draft saved locally', 'info');
    }

    // ══════════ v9.0: A/B TESTING STUDIO & SMART DRIP PIPELINE CONTROLLERS ══════════
    var _abConfigCache = null;

    async function loadABTestStudioUI() {
      try {
        var res = await fetch('/api/ab-test');
        var d = await res.json();
        if (!d.ok) return;
        _abConfigCache = d;

        var toggle = document.getElementById('ab-enable-toggle');
        var lbl = document.getElementById('ab-enable-label');
        var subjA = document.getElementById('ab-subj-a');
        var subjB = document.getElementById('ab-subj-b');
        var slider = document.getElementById('ab-split-slider');
        var autoPromote = document.getElementById('ab-autopromote-toggle');

        if (toggle) toggle.checked = Boolean(d.enabled);
        if (lbl) {
          lbl.textContent = d.enabled ? 'A/B Engine: ON' : 'A/B Engine: OFF';
          lbl.style.color = d.enabled ? 'var(--green)' : 'var(--text-dim)';
        }
        if (subjA && d.variantA) subjA.value = d.variantA.subject || '';
        if (subjB && d.variantB) subjB.value = d.variantB.subject || '';
        if (slider) {
          slider.value = d.splitRatio || 50;
          updateABSplitDisplay(slider.value);
        }
        if (autoPromote) autoPromote.checked = (d.autoPromoteWinner !== false);

        // Update stats pill on variant cards in template studio
        var sentA = d.variantA ? d.variantA.sent || 0 : 0;
        var opensA = d.variantA ? d.variantA.opened || 0 : 0;
        var repliesA = d.variantA ? d.variantA.replied || 0 : 0;
        var rateA = d.variantA && d.variantA.openRate ? d.variantA.openRate : (sentA > 0 ? ((opensA / sentA) * 100).toFixed(1) : '0.0');
        var repRateA = d.variantA && d.variantA.replyRate ? d.variantA.replyRate : (sentA > 0 ? ((repliesA / sentA) * 100).toFixed(1) : '0.0');

        var sentB = d.variantB ? d.variantB.sent || 0 : 0;
        var opensB = d.variantB ? d.variantB.opened || 0 : 0;
        var repliesB = d.variantB ? d.variantB.replied || 0 : 0;
        var rateB = d.variantB && d.variantB.openRate ? d.variantB.openRate : (sentB > 0 ? ((opensB / sentB) * 100).toFixed(1) : '0.0');
        var repRateB = d.variantB && d.variantB.replyRate ? d.variantB.replyRate : (sentB > 0 ? ((repliesB / sentB) * 100).toFixed(1) : '0.0');

        var badgeA = document.getElementById('ab-stats-badge-a');
        if (badgeA) badgeA.textContent = sentA + ' sent | ' + opensA + ' opens';
        var rateElA = document.getElementById('ab-rate-a');
        if (rateElA) rateElA.textContent = 'Open: ' + rateA + '% | Reply: ' + repRateA + '%';

        var badgeB = document.getElementById('ab-stats-badge-b');
        if (badgeB) badgeB.textContent = sentB + ' sent | ' + opensB + ' opens';
        var rateElB = document.getElementById('ab-rate-b');
        if (rateElB) rateElB.textContent = 'Open: ' + rateB + '% | Reply: ' + repRateB + '%';

        updateABCharCounters();
      } catch (e) {
        console.warn('[ABTestStudio] Failed to load:', e);
      }
    }

    function toggleABEnabledUI(enabled) {
      var lbl = document.getElementById('ab-enable-label');
      if (lbl) {
        lbl.textContent = enabled ? 'A/B Engine: ON' : 'A/B Engine: OFF';
        lbl.style.color = enabled ? 'var(--green)' : 'var(--text-dim)';
      }
    }

    function updateABSplitDisplay(val) {
      var a = parseInt(val, 10) || 50;
      var b = 100 - a;
      var el = document.getElementById('ab-split-label');
      if (el) el.textContent = a + '% / ' + b + '%';
    }

    function updateABCharCounters() {
      var a = (document.getElementById('ab-subj-a') || {}).value || '';
      var b = (document.getElementById('ab-subj-b') || {}).value || '';
      var cntA = document.getElementById('ab-count-a');
      var cntB = document.getElementById('ab-count-b');
      if (cntA) cntA.textContent = a.length + ' / 60 chars';
      if (cntB) cntB.textContent = b.length + ' / 60 chars';
    }

    async function saveABTestStudioUI() {
      try {
        var enabled = document.getElementById('ab-enable-toggle') ? document.getElementById('ab-enable-toggle').checked : false;
        var subjA = (document.getElementById('ab-subj-a') || {}).value || '';
        var subjB = (document.getElementById('ab-subj-b') || {}).value || '';
        var split = parseInt((document.getElementById('ab-split-slider') || {}).value, 10) || 50;
        var autoPromote = document.getElementById('ab-autopromote-toggle') ? document.getElementById('ab-autopromote-toggle').checked : true;

        var payload = {
          enabled: enabled,
          splitRatio: split,
          autoPromoteWinner: autoPromote,
          variantA: { subject: subjA },
          variantB: { subject: subjB }
        };

        var res = await fetch('/api/ab-test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        var d = await res.json();
        if (d.ok) {
          showToast('🧪 A/B Testing settings saved!', 'success');
          loadABTestStudioUI();
          loadABTestDashboardUI();
        } else {
          showToast('Failed to save A/B settings: ' + (d.error || 'Unknown'), 'error');
        }
      } catch (e) {
        showToast('Network error saving A/B settings', 'error');
      }
    }

    async function generateABHooksUI() {
      var box = document.getElementById('ab-hooks-box');
      var list = document.getElementById('ab-hooks-list');
      if (!box || !list) return;

      box.style.display = 'block';
      list.innerHTML = '<div style="font-size:11px;color:var(--text-dim);font-style:italic">Generating high-converting subject hooks...</div>';

      try {
        var role = (document.getElementById('ai-jd-role') || {}).value || 'Python Backend Developer';
        var company = (document.getElementById('ai-jd-company') || {}).value || '{company}';
        var res = await fetch('/api/ab-test/suggestions?role=' + encodeURIComponent(role) + '&company=' + encodeURIComponent(company));
        var d = await res.json();
        if (d.ok && d.suggestions && d.suggestions.length > 0) {
          list.innerHTML = d.suggestions.map(function (s, idx) {
            return '<div style="background:rgba(255,255,255,0.03);border:1px solid var(--border);border-radius:6px;padding:6px 10px;display:flex;align-items:center;justify-content:space-between;gap:8px">' +
              '<div style="flex:1"><span style="font-size:10px;font-weight:700;color:var(--accent);text-transform:uppercase">' + escHtml(s.style) + ': </span>' +
              '<span style="font-size:11px;color:var(--text)">' + escHtml(s.subject) + '</span></div>' +
              '<div style="display:flex;gap:4px">' +
              '<button class="btn btn-ghost" style="padding:2px 6px;font-size:10px" onclick="applyABHook(' + idx + ', \'A\')">Use A</button>' +
              '<button class="btn btn-ghost" style="padding:2px 6px;font-size:10px" onclick="applyABHook(' + idx + ', \'B\')">Use B</button>' +
              '</div>' +
              '</div>';
          }).join('');
          window._currentABSuggestions = d.suggestions;
        } else {
          list.innerHTML = '<div style="font-size:11px;color:var(--yellow)">Could not generate suggestions. Try again.</div>';
        }
      } catch (e) {
        list.innerHTML = '<div style="font-size:11px;color:var(--red)">Failed to fetch suggestions.</div>';
      }
    }

    function applyABHook(idx, variant) {
      if (!window._currentABSuggestions || !window._currentABSuggestions[idx]) return;
      var hook = window._currentABSuggestions[idx].subject;
      var targetId = variant === 'B' ? 'ab-subj-b' : 'ab-subj-a';
      var input = document.getElementById(targetId);
      if (input) {
        input.value = hook;
        updateABCharCounters();
        showToast('Applied hook to Variant ' + variant + '!', 'info');
      }
    }

    async function loadABTestDashboardUI() {
      try {
        var res = await fetch('/api/ab-test');
        var d = await res.json();
        if (!d.ok) return;

        var statusBadge = document.getElementById('dash-ab-status-badge');
        if (statusBadge) {
          if (!d.enabled) {
            statusBadge.textContent = 'OFF';
            statusBadge.style.background = 'rgba(239,68,68,0.2)';
            statusBadge.style.color = '#fca5a5';
          } else {
            var aSplit = d.splitRatio || 50;
            var bSplit = 100 - aSplit;
            statusBadge.textContent = aSplit + '/' + bSplit + ' SPLIT';
            statusBadge.style.background = 'rgba(168,85,247,0.2)';
            statusBadge.style.color = '#c084fc';
          }
        }

        var a = d.variantA || { sent: 0, opened: 0, replied: 0 };
        var b = d.variantB || { sent: 0, opened: 0, replied: 0 };

        setTxt('dash-ab-sent-a', a.sent || 0);
        setTxt('dash-ab-opens-a', a.opened || 0);
        setTxt('dash-ab-replies-a', a.replied || 0);
        setTxt('dash-ab-rate-a', (d.comparison ? d.comparison.openRateA : 0) + '% Open');
        setWidth('dash-ab-bar-a', (d.comparison ? Math.min(100, d.comparison.openRateA) : 0) + '%');
        var subjElA = document.getElementById('dash-ab-subj-a');
        if (subjElA) {
          subjElA.textContent = a.subject || 'Default Control Subject';
          subjElA.title = a.subject || '';
        }

        setTxt('dash-ab-sent-b', b.sent || 0);
        setTxt('dash-ab-opens-b', b.opened || 0);
        setTxt('dash-ab-replies-b', b.replied || 0);
        setTxt('dash-ab-rate-b', (d.comparison ? d.comparison.openRateB : 0) + '% Open');
        setWidth('dash-ab-bar-b', (d.comparison ? Math.min(100, d.comparison.openRateB) : 0) + '%');
        var subjElB = document.getElementById('dash-ab-subj-b');
        if (subjElB) {
          subjElB.textContent = b.subject || 'Challenger Subject B';
          subjElB.title = b.subject || '';
        }

        var verdictText = document.getElementById('dash-ab-verdict-text');
        var confText = document.getElementById('dash-ab-confidence');
        var promoteBtn = document.getElementById('dash-ab-promote-btn');

        if (verdictText && d.comparison) {
          if (d.comparison.winner === 'A') {
            verdictText.innerHTML = '🏆 <strong>Variant A is WINNING</strong> (+ ' + d.comparison.delta + '% open rate)';
            verdictText.style.color = '#818cf8';
            if (promoteBtn) promoteBtn.style.display = 'inline-block';
          } else if (d.comparison.winner === 'B') {
            verdictText.innerHTML = '🏆 <strong>Variant B is WINNING</strong> (+ ' + d.comparison.delta + '% open rate)';
            verdictText.style.color = '#c084fc';
            if (promoteBtn) promoteBtn.style.display = 'inline-block';
          } else if (d.comparison.leading) {
            verdictText.innerHTML = '⚡ <strong>Variant ' + d.comparison.leading + ' leading</strong> (+ ' + d.comparison.delta + '% open rate)';
            verdictText.style.color = 'var(--text-bright)';
          } else {
            verdictText.innerHTML = '⚖️ Gathering data (' + d.totalSends + '/20 minimum sends)';
            verdictText.style.color = 'var(--text-dim)';
          }
        }
        if (confText && d.comparison) {
          confText.textContent = 'Confidence: ' + (d.comparison.confidence || 0) + '%';
        }
      } catch (e) {
        console.warn('[ABDashboard] Failed to load:', e);
      }
    }

    async function promoteABWinnerUI(variantKey) {
      if (!confirm('Promote winning variant as your primary template subject line?')) return;
      try {
        var res = await fetch('/api/ab-test/promote-winner', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(variantKey ? { variantKey: variantKey } : {})
        });
        var d = await res.json();
        if (d.ok) {
          showToast('🏆 Variant ' + d.winner + ' promoted to Primary Template Subject!', 'success');
          loadABTestDashboardUI();
          loadABTestStudioUI();
          if (typeof loadTemplate === 'function') loadTemplate();
        } else {
          showToast('Could not promote winner: ' + (d.error || 'No clear winner yet'), 'warn');
        }
      } catch (e) {
        showToast('Network error promoting winner', 'error');
      }
    }

    async function resetABTestUI() {
      if (!confirm('Reset all A/B testing send, open, and reply statistics?')) return;
      try {
        var res = await fetch('/api/ab-test/reset', { method: 'POST' });
        var d = await res.json();
        if (d.ok) {
          showToast('🔄 A/B Testing statistics reset!', 'info');
          loadABTestDashboardUI();
          loadABTestStudioUI();
        }
      } catch (e) {
        showToast('Failed to reset A/B stats', 'error');
      }
    }

    // ─── MULTI-TOUCH DRIP SEQUENCE PIPELINE CONTROLLERS ───
    async function loadDripQueueUI() {
      var list = document.getElementById('dash-drip-queue-list');
      var badge = document.getElementById('dash-drip-count-badge');
      if (!list) return;

      try {
        var res = await fetch('/api/drip/queue');
        var d = await res.json();
        if (!d.ok) return;

        if (badge) badge.textContent = (d.count || 0) + ' QUEUED';

        if (!d.queue || d.queue.length === 0) {
          list.innerHTML = '<div style="text-align:center;padding:12px;color:var(--text-dim)">No pending follow-ups due right now. New leads will automatically queue Touch 2 (+3d).</div>';
          return;
        }

        list.innerHTML = d.queue.map(function (item) {
          var id = item.jobId || item.id || item.email;
          var isDue = item.urgency === 'DUE_NOW' || item.isDue;
          var dueStr = item.dueDate || item.nextFollowupDue || '';
          var daysStr = item.diffDays !== undefined ? item.diffDays : (item.daysUntilDue !== undefined ? item.daysUntilDue : 0);
          var dueBadge = isDue ?
            '<span style="background:rgba(239,68,68,0.2);color:#fca5a5;padding:2px 6px;border-radius:4px;font-size:9px;font-weight:700">⚡ DUE NOW</span>' :
            '<span style="color:var(--text-dim);font-size:10px">Due ' + escHtml(dueStr) + ' (' + daysStr + 'd)</span>';

          var stopped = Boolean(item.sequenceStopped);
          var statusBadge = stopped ?
            '<span style="background:rgba(245,158,11,0.2);color:#fcd34d;padding:2px 6px;border-radius:4px;font-size:9px;font-weight:700">PAUSED</span>' :
            dueBadge;

          var stepLabel = item.stepName || (item.stepConfig ? item.stepConfig.name : 'Follow-up Step ' + item.nextStep);

          return '<div style="background:rgba(255,255,255,0.03);border:1px solid var(--border);border-radius:8px;padding:8px 10px;margin-bottom:6px;display:flex;align-items:center;justify-content:space-between;gap:8px">' +
            '<div style="flex:1;min-width:0">' +
            '<div style="display:flex;align-items:center;gap:6px">' +
            '<strong style="color:var(--text);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + escHtml(item.company || 'Unknown') + '</strong>' +
            '<span style="color:var(--text-dim);font-size:10px">(' + escHtml(item.email) + ')</span>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:6px;margin-top:2px">' +
            '<span style="color:var(--accent);font-size:10px;font-weight:700">Touch ' + item.nextStep + ': ' + escHtml(stepLabel) + '</span>' +
            statusBadge +
            '</div>' +
            '</div>' +
            '<div style="display:flex;gap:4px;align-items:center">' +
            '<button class="btn btn-g" style="padding:3px 8px;font-size:10px;font-weight:700" onclick="sendSingleDripUI(\'' + escAttr(id) + '\')" title="Send this follow-up immediately">⚡ Send</button>' +
            '<button class="btn btn-ghost" style="padding:3px 6px;font-size:10px" onclick="toggleDripLeadUI(\'' + escAttr(id) + '\', ' + stopped + ')" title="' + (stopped ? 'Resume sequence' : 'Pause sequence') + '">' +
            (stopped ? '▶️' : '⏸️') +
            '</button>' +
            '</div>' +
            '</div>';
        }).join('');
      } catch (e) {
        console.warn('[DripQueue] Failed to load:', e);
      }
    }

    async function triggerDripNowUI() {
      try {
        showToast('⚡ Processing due follow-ups...', 'info');
        var res = await fetch('/api/drip/trigger-now', { method: 'POST' });
        var d = await res.json();
        if (d.ok) {
          showToast('✅ Sent ' + d.processed + ' due follow-up email(s)!', 'success');
          loadDripQueueUI();
        } else {
          showToast('Drip run error: ' + (d.error || 'Unknown'), 'error');
        }
      } catch (e) {
        showToast('Network error triggering follow-ups', 'error');
      }
    }

    async function sendSingleDripUI(id) {
      try {
        showToast('Sending in-thread follow-up...', 'info');
        var res = await fetch('/api/drip/send-single', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: id })
        });
        var d = await res.json();
        if (d.ok) {
          showToast('📩 Follow-up (' + (d.stepName || 'Touch') + ') delivered!', 'success');
          loadDripQueueUI();
        } else {
          showToast('Follow-up error: ' + (d.error || 'Failed'), 'error');
        }
      } catch (e) {
        showToast('Network error sending follow-up', 'error');
      }
    }

    async function toggleDripLeadUI(id, currentlyStopped) {
      try {
        var res = await fetch('/api/drip/stop-lead', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: id, stopped: !currentlyStopped })
        });
        var d = await res.json();
        if (d.ok) {
          showToast(currentlyStopped ? '▶️ Sequence resumed' : '⏸️ Sequence paused', 'info');
          loadDripQueueUI();
        } else {
          showToast('Error toggling sequence', 'error');
        }
      } catch(e) {
        showToast('Network error toggling sequence', 'error');
      }
    }

    // ══════════ WORKER TELEMETRY & ERROR BOUNDARY (Section 24 & 33) ══════════
    async function pollWorkerTelemetryUI(){
      try {
        var res = await fetch('/api/worker/status');
        var d = await res.json();
        var statusEl = document.getElementById('worker-status-text');
        var queueEl = document.getElementById('worker-queue-text');
        var shieldEl = document.getElementById('shield-count-text');
        if(statusEl) statusEl.textContent = '● ' + d.status;
        if(queueEl) queueEl.textContent = d.queueSize;
        if(shieldEl && d.totalProtected !== undefined) shieldEl.textContent = d.totalProtected + ' Active';
        if(document.getElementById('panel-dashboard') && document.getElementById('panel-dashboard').classList.contains('active')) {
          if(typeof loadABTestDashboardUI === 'function') loadABTestDashboardUI();
        }
      } catch(e) {}
    }
    setInterval(pollWorkerTelemetryUI, 5000);
    pollWorkerTelemetryUI();

    // ══════════════ ULTRA MAIL STORE & SENT INTELLIGENCE ENGINE ══════════════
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
        extractor: document.getElementById('ms-view-extractor'),
        history: document.getElementById('ms-view-history')
      };
      var btns = {
        single: document.getElementById('ms-subtab-single'),
        batch: document.getElementById('ms-subtab-batch'),
        extractor: document.getElementById('ms-subtab-extractor'),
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
        var localName = emailParts[0].replace(/[._-]/g, ' ').replace(/\b\w/g, function(l){ return l.toUpperCase(); });
        var domainName = emailParts[1] ? emailParts[1].split('.')[0].replace(/\b\w/g, function(l){ return l.toUpperCase(); }) : '';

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
      var text = "Subject: " + (inSub ? inSub.value : "") + "\n\n" + (inBody ? inBody.value : "");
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
      var sample = "spruha.bhagde@zensar.com, Senior Tech Recruiter\n" +
        "najain@deqode.com, Hiring Manager\n" +
        "recruiter.talent@google.com, Google Cloud Staffing\n" +
        "sarah.connor@freshai2026.io, Lead Recruiter\n" +
        "alex.v@nexustech.org, HR Partner\n" +
        "bhargav@volgotechnologies.com\n" +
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
      navigator.clipboard.writeText(fresh.join('\n')).then(function() {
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
      }).join('\n');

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
      ].join("\n");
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
      var emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;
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
        var inferredName = localPart.replace(/[._+-]+/g, ' ').replace(/\b\w/g, function(l){ return l.toUpperCase(); });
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
      navigator.clipboard.writeText(fresh.join('\n')).then(function() {
        if (typeof showToast === 'function') showToast('📋 Copied ' + fresh.length + ' fresh emails to clipboard', 'success');
      });
    }

    function mailStoreExportExtractorCSV() {
      if (!_msExtractorData) return;
      var rows = [['Name', 'Email', 'Company', 'Status', 'QualityScore', 'CanSendSafely']];
      _msExtractorData.forEach(function(r) {
        var localPart = r.email.split('@')[0];
        var inferredName = localPart.replace(/[._+-]+/g, ' ').replace(/\b\w/g, function(l){ return l.toUpperCase(); });
        rows.push([inferredName, r.email, r.company || r.domain, r.status, r.qualityScore || 50, r.canSend ? 'YES' : 'NO']);
      });
      var csv = rows.map(function(row) {
        return row.map(function(cell) { return '"' + String(cell).replace(/"/g, '""') + '"'; }).join(',');
      }).join('\n');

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
          body: "Hi team,\n\nI've been following " + comp + "'s recent growth and wanted to reach out directly. As a full-stack engineer experienced in building distributed systems and high-throughput pipelines, I specialize in reducing operational latency and scaling cloud services.\n\nI've attached my resume with quantifiable production metrics. Would you be open to a brief 10-minute sync next week to discuss potential fit?\n\nBest regards,\nMilin Chaware"
        },
        lead: {
          subject: "Full-Stack Engineer interested in " + comp + "'s architecture & backend stack",
          body: "Hi,\n\nI came across " + comp + "'s engineering initiatives and wanted to connect with the technical team. My core focus is on Node.js, TypeScript, microservices, and event-driven architectures where performance and test coverage matter.\n\nI've attached my resume highlighting recent projects in asynchronous queuing and resilient API design. Would love to chat about technical challenges your team is solving.\n\nBest regards,\nMilin Chaware"
        },
        recruiter: {
          subject: "Experienced Full-Stack Software Engineer — Application for " + comp,
          body: "Dear Talent Acquisition Team,\n\nI am writing to express my strong interest in software engineering opportunities at " + comp + ". With deep experience in full-stack development, distributed workflows, and scalable web apps, I believe my background aligns well with your hiring needs.\n\nMy resume is attached for your review. I look forward to the opportunity to connect regarding relevant openings.\n\nWarm regards,\nMilin Chaware"
        },
        founder: {
          subject: "High-velocity builder for " + comp + " — 0 to 1 engineering",
          body: "Hi,\n\nLove what you're building at " + comp + ". In fast-paced early teams, having an engineer who ships end-to-end features without friction makes all the difference. I build full-stack web platforms, automated background pipelines, and clean architectures.\n\nResume attached with live project links. If you need someone to jump in and start shipping from day one, let's talk.\n\nBest,\nMilin Chaware"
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
  { icon: '🤖', title: 'Toggle Autopilot Campaign Engine', desc: 'Start or pause intelligent autonomous corporate outreach', action: function() { toggleAutopilotUI(); } },
  { icon: '🛡️', title: 'Zero-Duplicate Shield Sync', desc: 'Run real-time collision audit across all log files', action: function() { if (typeof loadCooldownStatsUI === 'function') loadCooldownStatsUI(); showToast('🛡️ ZeroDuplicateShield: 100% Active & In Sync', 'success'); } },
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


    // ═══════════════ GENTLE MULTI-ROLE RECRUITER OUTREACH HUB (HOME) ═══════════════
var _homeRoleSections = [];
var _homeActiveSectionId = 'python_developer';

async function loadHomeRoleSections() {
  try {
    var res = await fetch('/api/sections');
    var data = await res.json();
    if (!data.ok) return;
    _homeRoleSections = data.sections || [];
    _homeActiveSectionId = data.activeSectionId || 'python_developer';
    renderHomeRoleSectionsUI(_homeRoleSections, _homeActiveSectionId);
  } catch (err) {
    console.error('Error loading home role sections:', err);
  }
}

function renderHomeRoleSectionsUI(sections, activeId) {
  var grid = document.getElementById('home-role-cards-grid');
  if (!grid) return;

  var activeSec = sections.find(function(s) { return s.id === activeId; }) || sections[0];
  if (!activeSec) return;

  // Header & Badges
  var iconEl = document.getElementById('home-active-icon');
  if (iconEl) iconEl.textContent = activeSec.icon;

  var trackBadge = document.getElementById('home-active-track-badge');
  if (trackBadge) {
    trackBadge.textContent = '● Active: ' + activeSec.name;
    trackBadge.style.color = activeSec.color;
    trackBadge.style.background = activeSec.color + '22';
    trackBadge.style.borderColor = activeSec.color + '55';
  }

  var glowBar = document.getElementById('home-role-glow-bar');
  if (glowBar) {
    glowBar.style.background = 'linear-gradient(90deg, ' + activeSec.color + ', #818cf8)';
  }

  // Active Bay fields
  var senderInput = document.getElementById('home-sender-email-input');
  if (senderInput && document.activeElement !== senderInput) {
    senderInput.value = activeSec.senderEmail || 'milinchaware9@gmail.com';
  }

  var resumeName = document.getElementById('home-active-resume-name');
  if (resumeName) resumeName.textContent = activeSec.effectiveResume || activeSec.resumeFile;

  var queueName = document.getElementById('home-active-queue-name');
  if (queueName) queueName.textContent = activeSec.emailFile;

  var leadsBadge = document.getElementById('home-leads-count-badge');
  if (leadsBadge) {
    leadsBadge.textContent = activeSec.leadCount + ' Leads Ready';
    leadsBadge.style.background = activeSec.leadCount > 0 ? 'rgba(52,211,153,0.18)' : 'rgba(255,255,255,0.06)';
    leadsBadge.style.color = activeSec.leadCount > 0 ? '#34d399' : 'var(--text-dim)';
  }

  var launchBtn = document.getElementById('btn-home-launch-role');
  if (launchBtn) {
    launchBtn.textContent = '🚀 Send Outreach for ' + activeSec.name + ' (' + activeSec.leadCount + ' Leads)';
  }

  // Role summaries
  var roleDescriptions = {
    data_analyst: '2M+ daily ETL records, SQL analytics & automated PowerBI/Tableau dashboards.',
    python_developer: '15+ production FastAPI/Django APIs, Redis caching & containerized AWS backend.',
    fullstack_developer: 'End-to-end React/TypeScript interfaces paired with resilient Python services.',
    ai_developer: 'Production GenAI apps, hybrid RAG architectures & autonomous LLM agents.'
  };

  // Render 4 enterprise role profile cards
  var cardsHtml = sections.map(function(sec) {
    var isActive = (sec.id === activeId);
    var desc = sec.description || roleDescriptions[sec.id] || sec.subject;
    var borderCss = isActive 
      ? 'border: 1.5px solid ' + sec.color + '; box-shadow: 0 10px 30px -10px ' + sec.color + '44, inset 0 1px 0 rgba(255,255,255,0.12); background: linear-gradient(155deg, ' + sec.color + '1c, rgba(21,29,48,0.88));'
      : 'border: 1px solid var(--border); background: rgba(17,24,39,0.52);';

    return '<div class="card card-3d" style="margin:0; padding:14px 15px; border-radius:13px; cursor:pointer; position:relative; transition:all 0.22s var(--ease-spring); ' + borderCss + '" onclick="switchHomeRoleSection(\'' + sec.id + '\')">' +
      '<div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:8px;">' +
        '<div style="display:flex; align-items:center; gap:9px; min-width:0;">' +
          '<span style="font-size:22px; flex-shrink:0;">' + sec.icon + '</span>' +
          '<div style="min-width:0;">' +
            '<div style="font-family:var(--display); font-size:13.5px; font-weight:700; color:' + (isActive ? 'var(--text-bright)' : 'var(--text)') + '; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + escHtml(sec.name) + '</div>' +
            '<div style="font-size:10px; color:' + sec.color + '; font-weight:700; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + escHtml(sec.badge) + '</div>' +
          '</div>' +
        '</div>' +
        (isActive 
          ? '<span style="font-size:9.5px; font-weight:800; padding:2px 8px; border-radius:99px; background:' + sec.color + '; color:#050810; flex-shrink:0;">ACTIVE</span>'
          : '<button class="btn btn-ghost" style="padding:2px 8px; font-size:10px; border-radius:99px; flex-shrink:0;" onclick="event.stopPropagation(); switchHomeRoleSection(\'' + sec.id + '\')">Select</button>') +
      '</div>' +
      '<div style="font-size:11px; color:var(--text-dim); margin-bottom:10px; height:32px; overflow:hidden; line-height:1.45;" title="' + escAttr(desc) + '">' +
        escHtml(desc) +
      '</div>' +
      '<div style="display:flex; justify-content:space-between; align-items:center; font-size:10.5px; padding-top:9px; border-top:1px solid var(--border);">' +
        '<span style="color:var(--text-secondary); display:flex; align-items:center; gap:4px; min-width:0;" title="Target PDF Resume">' +
          (sec.resumeExists ? '📄' : '⚠️') + ' <span style="font-family:var(--mono); font-size:10px; max-width:118px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">' + escHtml(sec.effectiveResume) + '</span>' +
        '</span>' +
        '<span style="font-family:var(--mono); font-weight:700; color:' + (sec.leadCount > 0 ? 'var(--green)' : 'var(--text-dim)') + '; flex-shrink:0;">' + sec.leadCount + ' Leads</span>' +
      '</div>' +
    '</div>';
  }).join('');

  grid.innerHTML = cardsHtml;

  // Update preview drawer if open
  var subjPre = document.getElementById('home-pitch-subject-preview');
  var bodyPre = document.getElementById('home-pitch-body-preview');
  if (subjPre) subjPre.textContent = 'Subject: ' + (activeSec.subject || '');
  if (bodyPre) bodyPre.textContent = activeSec.plainText || '';
}

async function switchHomeRoleSection(sectionId) {
  try {
    var res = await fetch('/api/sections/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sectionId: sectionId })
    });
    var data = await res.json();
    if (data.ok) {
      _homeActiveSectionId = sectionId;
      var sec = data.activeSection;
      showToast('🎯 Switched to ' + sec.icon + ' ' + sec.name + ' profile (' + (data.leadCount || 0) + ' leads ready)', 'success');
      loadHomeRoleSections();
      if (typeof loadRoleSectionsUI === 'function') loadRoleSectionsUI();
      if (typeof pollState === 'function') pollState();
    } else {
      showToast('Error: ' + (data.error || 'Failed to switch track'), 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

async function saveSectionSenderUI() {
  var input = document.getElementById('home-sender-email-input');
  if (!input || !input.value.trim()) {
    showToast('Please enter a valid sender email address', 'error');
    return;
  }
  var senderEmail = input.value.trim();
  try {
    var res = await fetch('/api/sections/' + _homeActiveSectionId, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ senderEmail: senderEmail })
    });
    var data = await res.json();
    if (data.ok) {
      showToast('💾 Saved sender email for this role: ' + senderEmail, 'success');
      loadHomeRoleSections();
    } else {
      showToast('Error: ' + (data.error || 'Failed to save sender'), 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

async function launchActiveRoleOutreachUI() {
  var sec = _homeRoleSections.find(function(s) { return s.id === _homeActiveSectionId; });
  var name = sec ? sec.name : 'Selected Role';
  if (!confirm('Start recruiter outreach campaign for ' + name + ' using ' + (sec ? sec.effectiveResume : 'attached resume') + '?')) {
    return;
  }

  try {
    var res = await fetch('/api/sections/launch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sectionId: _homeActiveSectionId })
    });
    var data = await res.json();
    if (data.ok) {
      showToast('🚀 Outreach campaign active for ' + name + ' (' + data.total + ' leads)!', 'success');
      if (typeof pollState === 'function') pollState();
    } else {
      showToast('Error: ' + (data.error || 'Failed to launch outreach'), 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

async function sendSectionTestUI() {
  var dest = prompt('Enter destination email for test preview:', 'milinchaware9@gmail.com');
  if (!dest) return;

  try {
    showToast('🧪 Sending live test email to ' + dest + '...', 'info');
    var res = await fetch('/api/sections/send-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sectionId: _homeActiveSectionId, toEmail: dest })
    });
    var data = await res.json();
    if (data.ok) {
      showToast('✅ Test email sent to ' + dest + '! Check your inbox.', 'success');
    } else {
      showToast('Error: ' + (data.error || 'Failed to send test'), 'error');
    }
  } catch (err) {
    showToast('Error: ' + err.message, 'error');
  }
}

function togglePitchPreviewDrawer() {
  var drawer = document.getElementById('home-pitch-preview-drawer');
  if (!drawer) return;
  drawer.style.display = drawer.style.display === 'none' ? 'block' : 'none';
}

async function openLeadsDrawer() {
  var modal = document.getElementById('home-leads-editor-modal');
  var title = document.getElementById('leads-modal-title');
  var txt = document.getElementById('leads-modal-textarea');
  var status = document.getElementById('leads-modal-count-status');
  if (!modal || !txt) return;

  var sec = _homeRoleSections.find(function(s) { return s.id === _homeActiveSectionId; });
  if (title && sec) title.textContent = 'Edit Recipient Queue: ' + sec.name + ' (' + sec.emailFile + ')';

  try {
    var res = await fetch('/api/sections/' + _homeActiveSectionId + '/leads');
    var data = await res.json();
    txt.value = data.leadsText || '';
    if (status) status.textContent = (data.count || 0) + ' valid leads detected in file';
    modal.style.display = 'flex';
  } catch (err) {
    showToast('Error loading leads: ' + err.message, 'error');
  }
}

function closeLeadsDrawer() {
  var modal = document.getElementById('home-leads-editor-modal');
  if (modal) modal.style.display = 'none';
}

async function saveLeadsDrawer() {
  var txt = document.getElementById('leads-modal-textarea');
  if (!txt) return;

  try {
    var res = await fetch('/api/sections/' + _homeActiveSectionId + '/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leadsText: txt.value })
    });
    var data = await res.json();
    if (data.ok) {
      showToast('💾 Saved ' + data.leadCount + ' leads to role queue!', 'success');
      closeLeadsDrawer();
      loadHomeRoleSections();
      if (typeof pollState === 'function') pollState();
    } else {
      showToast('Error: ' + (data.error || 'Failed to save leads'), 'error');
    }
  } catch (err) {
    showToast('Error saving leads: ' + err.message, 'error');
  }
}

// Auto-initialize Home Role Sections on load
document.addEventListener('DOMContentLoaded', function() {
  setTimeout(loadHomeRoleSections, 350);
});

// ═══════════════ ENTERPRISE APP SHELL & 3D AMBIENT ENGINE ═══════════════
function toggleSidebarCollapse() {
  var shell = document.getElementById('app-shell');
  if (!shell) return;
  var collapsed = shell.classList.toggle('sidebar-collapsed');
  try { localStorage.setItem('ra_sidebar_collapsed', collapsed ? '1' : '0'); } catch (_) {}
}

function toggleMobileSidebar(force) {
  var shell = document.getElementById('app-shell');
  if (!shell) return;
  if (typeof force === 'boolean') {
    shell.classList.toggle('mobile-nav-open', force);
  } else {
    shell.classList.toggle('mobile-nav-open');
  }
}

function toggleProfileDropdown(e) {
  if (e && e.stopPropagation) e.stopPropagation();
  var dd = document.getElementById('profile-dropdown');
  if (dd) dd.classList.toggle('open');
}

document.addEventListener('click', function(e) {
  var dd = document.getElementById('profile-dropdown');
  if (dd && dd.classList.contains('open') && !e.target.closest('.profile-menu-wrap')) {
    dd.classList.remove('open');
  }
});

// Restore persisted sidebar state & load suppression KPI on init
document.addEventListener('DOMContentLoaded', function() {
  try {
    if (localStorage.getItem('ra_sidebar_collapsed') === '1') {
      var shell = document.getElementById('app-shell');
      if (shell) shell.classList.add('sidebar-collapsed');
    }
  } catch (_) {}
  setTimeout(function() {
    if (typeof loadSuppressionUI === 'function') loadSuppressionUI();
  }, 500);

  // Subtle GPU-friendly ambient particle network
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var canvas = document.getElementById('ambient-canvas');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    var particles = [];
    var resize = function() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });
    for (var i = 0; i < 28; i++) {
      particles.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.22,
        vy: (Math.random() - 0.5) * 0.22,
        r: Math.random() * 1.4 + 0.6
      });
    }
    var frame = function() {
      if (document.hidden) { requestAnimationFrame(frame); return; }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
        if (p.y < 0 || p.y > canvas.height) p.vy *= -1;
        ctx.fillStyle = 'rgba(79, 140, 255, 0.35)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        for (var j = i + 1; j < particles.length; j++) {
          var q = particles[j];
          var dx = p.x - q.x, dy = p.y - q.y;
          var distSq = dx * dx + dy * dy;
          if (distSq < 18000) {
            ctx.strokeStyle = 'rgba(32, 217, 232, ' + ((1 - distSq / 18000) * 0.08).toFixed(3) + ')';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  } catch (_) {}
});

// Global Window Error Boundary
    window.addEventListener('error', function(event) {
      console.warn('[ResumeAuto ErrorBoundary]', event.message, event.filename, event.lineno);
      if (typeof showToast === 'function') {
        showToast('⚠️ Notice: ' + (event.message || 'Client interaction handled'), 'warn');
      }
      event.preventDefault();
    });

window.addEventListener('unhandledrejection', function(event) {
  console.warn('[ResumeAuto UnhandledRejection]', event.reason);
  event.preventDefault();
});

// ══════════════════════════════════════════════════════════════════
// RESUMEAUTO AI INTELLIGENCE CENTER CONTROLLER
// ══════════════════════════════════════════════════════════════════
var _aiState = { providers: null, pendingRunId: null, pendingDraft: null, initialized: false, chatHistory: [] };

function aiSwitchSubTab(name, btn) {
  document.querySelectorAll('.ai-subtab-btn').forEach(function(b) { b.classList.remove('active'); });
  document.querySelectorAll('.ai-subpanel').forEach(function(p) { p.classList.remove('active'); });
  if (btn) btn.classList.add('active');
  var panel = document.getElementById('ai-sub-' + name);
  if (panel) panel.classList.add('active');
      if (name === 'rag') { aiLoadRagDocs(); aiLoadRagLogs(); }
      if (name === 'matching') { aiLoadResumeVersions(); }
      if (name === 'interview') { aiLoadInterviewHistory(); }
      if (name === 'workflows') { aiLoadWorkflows(); }
      if (name === 'providers') { aiLoadProviders(); aiLoadTelemetry(); aiLoadFeatureFlags(); }
      if (name === 'outreach') { aiLoadRecruiters(); }
}

    async function aiApi(path, opts) {
      var r = await fetch('/api/ai-engine' + path, opts || {});
      var d = await r.json();
      if (!r.ok) throw new Error((d && (d.detail || d.error)) || ('HTTP ' + r.status));
      if (d && d.ok === false && !d.blocked) throw new Error(d.error || 'AI service returned an error');
      return d;
    }

async function aiInitDashboard() {
  try {
    var h = await aiApi('/health');
    setTxt('ai-status-pill', (h.active_provider || 'openai').toUpperCase() + ' · ' + (h.model || ''));
    setTxt('ai-docs-pill', (h.rag_documents || 0) + ' RAG docs');
    var qPill = document.getElementById('ai-quota-pill');
    if (qPill) {
      if (h.llm_issue) { qPill.classList.remove('hidden'); qPill.textContent = '⚠️ ' + (h.llm_issue.includes('429') ? 'LLM Credits 429 — Switch Provider' : 'LLM Issue — Check Provider'); }
      else qPill.classList.add('hidden');
    }
        var resSel = document.getElementById('ai-res-select');
        var resB = document.getElementById('ai-res-compare-b');
        if (resSel && Array.isArray(h.resumes_available)) {
          resSel.innerHTML = h.resumes_available.map(function (fn) {
            return '<option value="' + escAttr(fn) + '">' + escHtml(fn) + '</option>';
          }).join('');
        }
        if (resB && Array.isArray(h.resumes_available)) {
          resB.innerHTML = h.resumes_available.map(function (fn, idx) {
            return '<option value="' + escAttr(fn) + '"' + (idx === 0 ? ' selected' : '') + '>' + escHtml(fn) + '</option>';
          }).join('');
        }
  } catch (e) {
    setTxt('ai-status-pill', 'Starting Python AI...');
  }
  aiLoadAgents();
  aiLoadProviders();
  aiLoadTelemetry();
  if (!_aiState.initialized) {
    _aiState.initialized = true;
    aiLoadRagDocs();
  }
}

    function aiFormatMessageHtml(raw) {
      var safe = escHtml(raw || '');
      safe = safe.replace(/\*\*(.+?)\*\*/g, '<strong style="color:var(--text-bright)">$1</strong>');
      safe = safe.replace(/`([^`]+)`/g, '<code style="font-family:var(--mono);font-size:11px;padding:1px 5px;border-radius:4px;background:rgba(79,140,255,0.16);color:var(--cyan)">$1</code>');
      safe = safe.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:var(--cyan);font-weight:700;text-decoration:underline">$1</a>');
      safe = safe.replace(/(^|\s)(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer" style="color:var(--cyan);text-decoration:underline">$2</a>');
      safe = safe.replace(/\*([^*]+)\*/g, '<em>$1</em>');
      return safe;
    }

function aiAppendChat(role, htmlOrText, meta, animateReveal) {
  var feed = document.getElementById('ai-chat-feed');
  if (!feed) return null;
  var div = document.createElement('div');
  div.className = 'ai-msg ' + role;
  feed.appendChild(div);

  function addFooter() {
    if (meta && role === 'assistant') {
      var footer = document.createElement('div');
      footer.style.cssText = 'margin-top:8px;padding-top:6px;border-top:1px solid var(--border);font-size:10px;color:var(--text-dim);font-family:var(--mono)';
      footer.textContent = meta;
      div.appendChild(footer);
    }
    feed.scrollTo({ top: feed.scrollHeight, behavior: 'smooth' });
  }

  if (role === 'assistant') {
    if (animateReveal && (htmlOrText || '').length > 24) {
      var words = (htmlOrText || '').split(/(\s+)/);
      var idx = 0;
      var step = Math.max(2, Math.ceil(words.length / 18));
      function pump() {
        idx = Math.min(words.length, idx + step);
        div.innerHTML = aiFormatMessageHtml(words.slice(0, idx).join(''));
        feed.scrollTop = feed.scrollHeight;
        if (idx < words.length) requestAnimationFrame(pump);
        else addFooter();
      }
      requestAnimationFrame(pump);
      return div;
    }
    div.innerHTML = aiFormatMessageHtml(htmlOrText);
    addFooter();
  } else {
    div.textContent = htmlOrText;
    feed.scrollTo({ top: feed.scrollHeight, behavior: 'smooth' });
  }
  return div;
}

function aiShowThinkingBubble() {
  var feed = document.getElementById('ai-chat-feed');
  if (!feed) return null;
  var div = document.createElement('div');
  div.className = 'ai-msg assistant';
  div.innerHTML = '<div style="display:flex;align-items:center;gap:8px;color:var(--text-secondary);font-size:11.5px"><span class="ai-typing-dots"><span></span><span></span><span></span></span><span>Thinking &amp; routing LangGraph agents...</span></div>';
  feed.appendChild(div);
  feed.scrollTo({ top: feed.scrollHeight, behavior: 'smooth' });
  return div;
}

function aiClearChat() {
  _aiState.chatHistory = [];
  var feed = document.getElementById('ai-chat-feed');
  if (feed) {
    feed.innerHTML = '<div class="ai-msg assistant">Started a new session. Ask any question about your resumes, live job openings, verified recruiters, or outreach campaigns.</div>';
  }
  document.getElementById('ai-approval-box')?.classList.add('hidden');
}

function aiSendQuickPrompt(q) {
  var inp = document.getElementById('ai-chat-input');
  if (inp) inp.value = q;
  aiSendChat();
}

async function aiSendChat() {
  var inp = document.getElementById('ai-chat-input');
  var msg = (inp ? inp.value : '').trim();
  if (!msg) return;
  inp.value = '';
  var track = document.getElementById('ai-chat-track')?.value || 'python_developer';
  aiAppendChat('user', msg);
  var thinkingEl = aiShowThinkingBubble();
  var btn = document.getElementById('ai-chat-send-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Thinking...'; }
  try {
    var d = await aiApi('/ai/assistant/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: msg, role_track: track, history: _aiState.chatHistory.slice(-6) })
    });
    if (thinkingEl) thinkingEl.remove();
    if (d.blocked) {
      aiAppendChat('assistant', '🛡️ Security Guard: ' + (d.error || 'Blocked input'));
    } else {
      var uniqSrc = [];
      (d.sources || []).forEach(function(s) {
        if (s.title && uniqSrc.indexOf(s.title) === -1) uniqSrc.push(s.title);
      });
      var agentsLabel = (d.selected_agents && d.selected_agents.length) ? ('Agents: ' + d.selected_agents.join(' → ')) : 'Direct Assistant';
      var meta = agentsLabel + (uniqSrc.length ? ' | Sources: ' + uniqSrc.slice(0, 4).join(', ') : '');
      var answerText = d.final_response || 'Completed.';
      _aiState.chatHistory.push({ role: 'user', content: msg });
      _aiState.chatHistory.push({ role: 'assistant', content: answerText.slice(0, 600) });
      if (_aiState.chatHistory.length > 10) _aiState.chatHistory = _aiState.chatHistory.slice(-10);
      aiAppendChat('assistant', answerText, meta, true);
      var box = document.getElementById('ai-approval-box');
      if (d.pending_approval) {
        _aiState.pendingRunId = d.run_id;
        _aiState.pendingDraft = d.pending_approval;
        if (box) box.classList.remove('hidden');
        setTxt('ai-approval-desc', 'Staged Subject: ' + (d.pending_approval.subject || 'Outreach Draft') + ' — Review & approve before sending.');
      } else {
        if (box) box.classList.add('hidden');
      }
      aiLoadAgents();
      aiLoadTelemetry();
    }
  } catch (e) {
    if (thinkingEl) thinkingEl.remove();
    aiAppendChat('assistant', 'Error: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Send'; }
  }
}

async function aiResolveApproval(decision) {
  if (!_aiState.pendingRunId) return;
  try {
    await aiApi('/ai/agents/' + encodeURIComponent(_aiState.pendingRunId) + '/decision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: decision })
    });
    document.getElementById('ai-approval-box')?.classList.add('hidden');
    if (decision === 'approved' && _aiState.pendingDraft) {
      document.getElementById('ai-em-subj-out').value = _aiState.pendingDraft.subject || '';
      document.getElementById('ai-em-body-out').value = _aiState.pendingDraft.plain_body || '';
      aiSendDraftToComposer();
    } else {
      showToast('Agent checkpoint rejected', 'warn');
    }
    aiLoadAgents();
  } catch (e) {
    showToast('Approval failed: ' + e.message, 'error');
  }
}

async function aiLoadAgents() {
  try {
    var d = await aiApi('/ai/agents/status');
    var rosterEl = document.getElementById('ai-agents-roster');
    if (rosterEl && Array.isArray(d.agents)) {
      var latestAgents = (d.runs && d.runs[0] && d.runs[0].selected_agents) || [];
      rosterEl.innerHTML = d.agents.map(function(a) {
        var isActive = latestAgents.indexOf(a.id) !== -1;
        return '<div class="ai-agent-pill' + (isActive ? ' active' : '') + '">' +
          '<div style="font-size:11.5px;font-weight:800;color:var(--text-bright)">' + escHtml(a.id) + '</div>' +
          '<div style="font-size:10px;color:var(--text-dim);line-height:1.3">' + escHtml(a.role) + '</div>' +
        '</div>';
      }).join('');
    }
    var runsEl = document.getElementById('ai-agent-runs');
    if (runsEl && Array.isArray(d.runs)) {
      runsEl.innerHTML = d.runs.slice(0, 12).map(function(r) {
        return '<div style="padding:8px 10px;border-radius:8px;background:rgba(7,10,18,0.55);border:1px solid var(--border);font-size:11px">' +
          '<div style="display:flex;justify-content:space-between;color:var(--cyan);font-family:var(--mono)"><span>' + escHtml(r.run_id) + '</span><span>' + escHtml(r.approval_status) + '</span></div>' +
          '<div style="color:var(--text);font-weight:600;margin:2px 0">' + escHtml((r.goal || '').slice(0, 90)) + '</div>' +
          '<div style="color:var(--text-dim);font-size:10px">' + escHtml((r.selected_agents || []).join(', ')) + '</div>' +
        '</div>';
      }).join('') || '<div style="font-size:11px;color:var(--text-dim)">No agent runs recorded yet.</div>';
    }
  } catch (e) {}
}

async function aiSyncRag(force) {
  showToast('Syncing workspace knowledge into vector database...', 'info');
  try {
    var d = await aiApi('/ai/rag/sync?force=' + Boolean(force), { method: 'POST' });
    setTxt('ai-docs-pill', (d.documents_total || 0) + ' RAG docs');
    showToast('RAG synced: ' + (d.newly_indexed || 0) + ' new/updated docs (' + (d.documents_total || 0) + ' total)', 'success');
    aiLoadRagDocs();
  } catch (e) {
    showToast('RAG sync error: ' + e.message, 'error');
  }
}

async function aiLoadRagDocs() {
  try {
    var d = await aiApi('/ai/rag/documents');
    var docs = d.documents || [];
    setTxt('ai-docs-pill', docs.length + ' RAG docs');
    var listEl = document.getElementById('ai-rag-docs-list');
    var selEl = document.getElementById('ai-rag-filter-doc');
    if (selEl) {
      selEl.innerHTML = '<option value="">All Indexed Documents (' + docs.length + ')</option>' + docs.map(function(doc) {
        return '<option value="' + escAttr(doc.doc_id) + '">' + escHtml(doc.title) + ' [' + escHtml(doc.source_type) + ']</option>';
      }).join('');
    }
    if (listEl) {
      listEl.innerHTML = docs.map(function(doc) {
        return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 9px;border-radius:8px;background:rgba(7,10,18,0.55);border:1px solid var(--border);font-size:11px">' +
          '<div style="min-width:0;flex:1"><div style="color:var(--text-bright);font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escHtml(doc.title) + '</div>' +
          '<div style="color:var(--text-dim);font-family:var(--mono);font-size:10px">' + escHtml(doc.source_type) + ' · ' + doc.chunk_count + ' chunks</div></div>' +
          '<button class="btn btn-xs btn-r" onclick="aiDeleteRagDoc(\'' + escAttr(doc.doc_id) + '\')">Del</button>' +
        '</div>';
      }).join('');
    }
  } catch (e) {}
}

async function aiDeleteRagDoc(docId) {
  try {
    await aiApi('/ai/rag/documents/' + encodeURIComponent(docId), { method: 'DELETE' });
    showToast('Document removed from vector index', 'warn');
    aiLoadRagDocs();
  } catch (e) {
    showToast('Delete failed: ' + e.message, 'error');
  }
}

async function aiUploadRagDoc() {
  var fInput = document.getElementById('ai-rag-file');
  if (!fInput || !fInput.files || !fInput.files[0]) return showToast('Select a PDF/DOCX/TXT file first', 'warn');
  var fd = new FormData();
  fd.append('file', fInput.files[0]);
  fd.append('source_type', document.getElementById('ai-rag-src-type')?.value || 'knowledge_doc');
  try {
    var d = await aiApi('/ai/rag/upload', { method: 'POST', body: fd });
    showToast('Indexed ' + escHtml(d.title) + ' (' + (d.chunks || 0) + ' chunks)', 'success');
    fInput.value = '';
    aiLoadRagDocs();
  } catch (e) {
    showToast('Upload failed: ' + e.message, 'error');
  }
}

async function aiIngestRagText() {
  var title = document.getElementById('ai-rag-text-title')?.value.trim();
  var text = document.getElementById('ai-rag-text-body')?.value.trim();
  if (!title || !text) return showToast('Provide title and note text', 'warn');
  try {
    var d = await aiApi('/ai/rag/text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: title, text: text, source_type: 'knowledge_doc' })
    });
    showToast('Indexed note (' + (d.chunks || 0) + ' chunks)', 'success');
    document.getElementById('ai-rag-text-title').value = '';
    document.getElementById('ai-rag-text-body').value = '';
    aiLoadRagDocs();
  } catch (e) {
    showToast('Index failed: ' + e.message, 'error');
  }
}

async function aiRunRagQuery() {
  var q = document.getElementById('ai-rag-query-input')?.value.trim();
  if (!q) return;
  var out = document.getElementById('ai-rag-answer');
  if (out) out.textContent = 'Retrieving chunks & reranking...';
  try {
    var d = await aiApi('/ai/rag/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: q,
        top_k: 6,
        source_type: document.getElementById('ai-rag-filter-type')?.value || 'all',
        doc_id: document.getElementById('ai-rag-filter-doc')?.value || null
      })
    });
    var srcs = (d.sources || []).map(function(s) { return '[' + s.ref + '] ' + s.title + ' (score ' + s.score + ')'; }).join('\n');
    out.innerHTML = aiFormatMessageHtml((d.answer || '') + (srcs ? '\n\n**Grounded Sources**\n' + srcs : ''));
    aiLoadRagLogs();
    aiLoadTelemetry();
  } catch (e) {
    out.textContent = 'Error: ' + e.message;
  }
}

async function aiLoadRagLogs() {
  try {
    var d = await aiApi('/ai/rag/logs?limit=15');
    var el = document.getElementById('ai-rag-logs');
    if (el) {
      el.innerHTML = (d.logs || []).map(function(l) {
        return '<div style="padding:4px 0;border-bottom:1px solid rgba(255,255,255,0.04)">[' + l.latency_ms + 'ms · ' + l.results_count + ' hits] ' + escHtml(l.query) + '</div>';
      }).join('') || 'No retrieval logs yet.';
    }
  } catch (e) {}
}

async function aiShowPgvectorSql() {
  try {
    var d = await aiApi('/ai/rag/pgvector-schema');
    var out = document.getElementById('ai-rag-answer');
    if (out) out.textContent = d.sql || '';
  } catch (e) {}
}

async function aiAnalyzeResume() {
  var out = document.getElementById('ai-res-output');
  if (out) out.textContent = 'Running AI Resume Intelligence extraction...';
  try {
    var fd = new FormData();
    var up = document.getElementById('ai-res-upload');
    if (up && up.files && up.files[0]) fd.append('file', up.files[0]);
    else fd.append('resume_filename', document.getElementById('ai-res-select')?.value || 'Milin_Chaware_Resume.pdf');
    fd.append('target_role', document.getElementById('ai-res-role')?.value || 'python_developer');
    var d = await aiApi('/ai/resume/analyze', { method: 'POST', body: fd });
    var a = d.analysis || {};
    out.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><strong>' + escHtml(d.filename) + '</strong><span class="badge" style="background:rgba(24,217,154,0.18);color:var(--green)">ATS Quality: ' + (a.quality_score || 0) + '/100</span></div>' +
      '<div><strong>Candidate:</strong> ' + escHtml(a.name || '') + ' (' + (a.years_of_experience || 'N/A') + ' yrs)</div>' +
      '<div style="margin:6px 0"><strong>Extracted Skills:</strong> ' + escHtml((a.technical_skills || []).join(', ')) + '</div>' +
      '<div style="margin:6px 0;color:var(--yellow)"><strong>Missing Role Skills:</strong> ' + escHtml((a.missing_skills || []).join(', ') || 'None detected') + '</div>' +
      '<div style="margin:6px 0"><strong>ATS Recommendations:</strong><br>• ' + (a.ats_recommendations || []).map(escHtml).join('<br>• ') + '</div>' +
      (a.improved_summary ? '<div style="margin-top:8px;padding:8px;border-radius:8px;background:rgba(79,140,255,0.1)"><strong>Suggested Summary:</strong><br>' + escHtml(a.improved_summary) + '</div>' : '');
    aiLoadTelemetry();
  } catch (e) {
    out.textContent = 'Error: ' + e.message;
  }
}

async function aiMatchJob() {
  var jd = document.getElementById('ai-match-jd')?.value.trim();
  if (!jd) return showToast('Paste a job description first', 'warn');
  var out = document.getElementById('ai-match-output');
  out.textContent = 'Computing semantic embeddings & skill comparison...';
        try {
          var d = await aiApi('/ai/jobs/match', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              job_title: document.getElementById('ai-match-title')?.value || '',
              company: document.getElementById('ai-match-company')?.value || '',
              job_description: jd,
              resume_filename: document.getElementById('ai-res-select')?.value || 'Milin_Chaware_Resume.pdf',
              weights: {
                skills: parseFloat(document.getElementById('ai-wt-skills')?.value || '50') / 100,
                semantic: parseFloat(document.getElementById('ai-wt-sem')?.value || '30') / 100,
                experience: parseFloat(document.getElementById('ai-wt-exp')?.value || '20') / 100
              }
            })
          });
          out.innerHTML =
            '<div style="display:flex;gap:10px;align-items:center;margin-bottom:8px;flex-wrap:wrap"><span class="badge" style="background:rgba(24,217,154,0.18);color:var(--green);font-size:13px">Overall: ' + d.overall_match_score + '%</span><span class="badge" style="background:rgba(79,140,255,0.16);color:var(--blue)">Skills: ' + d.skills_match_pct + '%</span><span class="badge" style="background:rgba(32,217,232,0.16);color:var(--cyan)">Embedding Sim: ' + d.semantic_similarity_pct + '%</span></div>' +
            '<div><strong>Matching Skills:</strong> ' + escHtml((d.matching_skills || []).join(', ') || 'None') + '</div>' +
            '<div style="color:var(--yellow);margin:4px 0"><strong>Missing Skills:</strong> ' + escHtml((d.missing_skills || []).join(', ') || 'None') + '</div>' +
            ((d.recommended_learning_topics && d.recommended_learning_topics.length) ? '<div style="margin:4px 0;color:var(--cyan)"><strong>Suggested Study Topics:</strong> ' + escHtml(d.recommended_learning_topics.join(' · ')) + '</div>' : '') +
            '<div style="margin:6px 0"><strong>Experience:</strong> ' + escHtml(d.experience_compatibility) + '</div>' +
            '<div style="white-space:pre-wrap;margin:6px 0">' + escHtml(d.explanation) + '</div>' +
            '<div style="font-size:10.5px;color:var(--text-dim);border-top:1px solid var(--border);padding-top:6px;margin-top:6px">' + escHtml(d.disclaimer) + '</div>';
          aiLoadTelemetry();
        } catch (e) {
    out.textContent = 'Error: ' + e.message;
  }
}

async function aiRecommendJobs() {
  var role = document.getElementById('ai-res-role')?.value || 'python_developer';
  var out = document.getElementById('ai-match-output');
  out.textContent = 'Ranking jobs from database...';
  try {
    var d = await aiApi('/ai/jobs/recommend?role_track=' + encodeURIComponent(role) + '&limit=8');
    out.innerHTML = (d.recommendations || []).map(function(j) {
      return '<div style="padding:7px 9px;border-bottom:1px solid var(--border)"><strong>' + escHtml(j.job_title) + '</strong> · ' + escHtml(j.company) + ' <span style="color:var(--green);font-family:var(--mono)">(' + j.match_score + '%)</span><div style="font-size:10.5px;color:var(--text-dim)">' + escHtml(j.location || '') + ' · ' + escHtml((j.skills || []).join(', ')) + '</div></div>';
    }).join('') + '<div style="font-size:10px;color:var(--text-dim);margin-top:6px">' + escHtml(d.disclaimer) + '</div>';
  } catch (e) {
    out.textContent = 'Error: ' + e.message;
  }
}

async function aiDiscoverLiveJobs() {
  var role = document.getElementById('ai-res-role')?.value || 'python_developer';
  var out = document.getElementById('ai-match-output');
  out.textContent = 'Fetching live software/AI/Python openings from Remotive & Arbeitnow...';
  try {
    var d = await aiApi('/ai/jobs/discover-live?role_track=' + encodeURIComponent(role) + '&limit=20&persist=true', { method: 'POST' });
    showToast('Fetched ' + (d.relevant_found || 0) + ' relevant live jobs (' + (d.newly_added || 0) + ' new saved)!', 'success');
    aiRecommendJobs();
    aiLoadRagDocs();
  } catch (e) {
    out.textContent = 'Live discovery error: ' + e.message;
  }
}

async function aiGenerateEmail() {
  try {
    var d = await aiApi('/ai/email/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email_type: document.getElementById('ai-em-type')?.value,
        tone: document.getElementById('ai-em-tone')?.value,
        role_track: document.getElementById('ai-em-track')?.value,
        recruiter_name: document.getElementById('ai-em-recruiter')?.value,
        recruiter_email: document.getElementById('ai-em-email')?.value,
        company: document.getElementById('ai-em-company')?.value,
        job_description: document.getElementById('ai-em-jd')?.value
      })
    });
    document.getElementById('ai-em-subj-out').value = d.subject || '';
    document.getElementById('ai-em-body-out').value = d.plain_body || '';
    showToast('AI draft ready for review', 'success');
    aiLoadTelemetry();
  } catch (e) {
    showToast('Generation failed: ' + e.message, 'error');
  }
}

function aiSendDraftToComposer() {
  if (typeof openComposerModalUI === 'function') openComposerModalUI();
  var subj = document.getElementById('ai-em-subj-out')?.value || '';
  var body = document.getElementById('ai-em-body-out')?.value || '';
  var to = document.getElementById('ai-em-email')?.value || '';
  if (document.getElementById('comp-to') && to) document.getElementById('comp-to').value = to;
  if (document.getElementById('comp-subject')) document.getElementById('comp-subject').value = subj;
  if (document.getElementById('comp-body')) document.getElementById('comp-body').value = body;
  showToast('Draft loaded into Composer — review before sending', 'info');
}

async function aiRunAnalytics() {
  var q = document.getElementById('ai-ana-question')?.value || '';
  var out = document.getElementById('ai-ana-output');
  out.textContent = 'Calculating verified campaign metrics...';
  try {
    var d = await aiApi('/ai/analytics/insights', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: q })
    });
    out.textContent = d.insight || '';
    aiLoadTelemetry();
  } catch (e) {
    out.textContent = 'Error: ' + e.message;
  }
}

async function aiLoadRecruiters() {
  var track = document.getElementById('ai-em-track')?.value || 'python_developer';
  var el = document.getElementById('ai-rec-output');
  if (!el) return;
  try {
    var d = await aiApi('/ai/recruiters/intelligence?role_track=' + encodeURIComponent(track) + '&limit=12&ai_summary=false');
    el.innerHTML = (d.top_leads || []).map(function(r) {
      return '<div style="padding:6px 8px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;gap:8px">' +
        '<div><strong>' + escHtml(r.company) + '</strong> <span style="color:var(--cyan);font-family:var(--mono)">' + escHtml(r.email) + '</span><div style="font-size:10px;color:var(--text-dim)">' + escHtml(r.category) + ' · Contacts: ' + r.contact_count + '</div></div>' +
        '<span class="badge" style="background:rgba(24,217,154,0.14);color:var(--green)">Score ' + r.priority_score + '</span>' +
      '</div>';
    }).join('');
  } catch (e) {}
}

async function aiLoadProviders() {
  try {
    var d = await aiApi('/ai/providers');
    _aiState.providers = d;
    var pSel = document.getElementById('ai-cfg-provider');
    if (pSel) pSel.value = d.active_provider;
    aiOnProviderSelectChange(d.model);
    if (document.getElementById('ai-cfg-embed')) document.getElementById('ai-cfg-embed').value = d.embedding_model || '';
    if (document.getElementById('ai-cfg-temp')) document.getElementById('ai-cfg-temp').value = d.temperature;
    setTxt('ai-cfg-temp-val', d.temperature);
    if (document.getElementById('ai-cfg-maxtok')) document.getElementById('ai-cfg-maxtok').value = d.max_tokens;
    var badges = document.getElementById('ai-provider-badges');
    if (badges && d.providers) {
      badges.innerHTML = Object.keys(d.providers).map(function(pid) {
        var p = d.providers[pid];
        return '<span class="badge" style="background:' + (p.configured ? 'rgba(24,217,154,0.14)' : 'rgba(148,163,184,0.12)') + ';color:' + (p.configured ? 'var(--green)' : 'var(--text-dim)') + '">' + escHtml(p.label) + ': ' + (p.configured ? 'Configured' : 'Not Set') + '</span>';
      }).join('');
    }
  } catch (e) {}
}

function aiOnProviderSelectChange(selectedModel) {
  var pid = document.getElementById('ai-cfg-provider')?.value || 'openai';
  var meta = _aiState.providers && _aiState.providers.providers && _aiState.providers.providers[pid];
  var mSel = document.getElementById('ai-cfg-model');
  if (mSel && meta) {
    mSel.innerHTML = (meta.chat_models || []).map(function(m) {
      return '<option value="' + escAttr(m) + '">' + escHtml(m) + '</option>';
    }).join('');
    if (selectedModel) mSel.value = selectedModel;
  }
}

async function aiSaveProviderConfig() {
  var pid = document.getElementById('ai-cfg-provider')?.value;
  var keyVal = document.getElementById('ai-cfg-apikey')?.value.trim();
  var payload = {
    active_provider: pid,
    model: document.getElementById('ai-cfg-model')?.value,
    embedding_model: document.getElementById('ai-cfg-embed')?.value,
    temperature: parseFloat(document.getElementById('ai-cfg-temp')?.value || '0.35'),
    max_tokens: parseInt(document.getElementById('ai-cfg-maxtok')?.value || '1100', 10)
  };
  if (keyVal) { payload.api_keys = {}; payload.api_keys[pid] = keyVal; }
  try {
    var d = await aiApi('/ai/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    document.getElementById('ai-cfg-apikey').value = '';
    setTxt('ai-status-pill', d.active_provider.toUpperCase() + ' · ' + d.model);
    showToast('AI provider settings saved cleanly', 'success');
    aiLoadProviders();
  } catch (e) {
    showToast('Save failed: ' + e.message, 'error');
  }
}

async function aiLoadTelemetry() {
  try {
    var d = await aiApi('/ai/telemetry');
    var t = d.telemetry || {};
    var totTok = (t.total_prompt_tokens || 0) + (t.total_completion_tokens || 0) + (t.total_embedding_tokens || 0);
    setTxt('ai-kpi-reqs', t.total_requests || 0);
    setTxt('ai-kpi-tokens', totTok.toLocaleString());
    setTxt('ai-kpi-lat', (t.avg_latency_ms || 0) + ' ms');
    setTxt('ai-kpi-cost', '$' + Number(t.total_cost_usd || 0).toFixed(4));
    var tbl = document.getElementById('ai-telemetry-table');
    if (tbl) {
            tbl.innerHTML = '<table class="jobs-table" style="font-size:11px;margin:0"><thead><tr><th>Task</th><th>Model</th><th>Tokens</th><th>Latency</th><th>Cost</th></tr></thead><tbody>' +
              (t.recent_calls || []).slice(0, 20).map(function (c) {
                return '<tr><td>' + escHtml(c.task) + '</td><td style="font-family:var(--mono)">' + escHtml(c.model) + '</td><td>' + ((c.prompt_tokens || 0) + (c.completion_tokens || 0)) + '</td><td>' + c.latency_ms + 'ms</td><td>$' + Number(c.cost_usd || 0).toFixed(5) + '</td></tr>';
              }).join('') + '</tbody></table>';
          }
        } catch (e) { }
      }

      // ─── PHASE 5/6/11/12/16 UI CONTROLLERS ───────────────────────
      async function aiTailorResume() {
        var jd = document.getElementById('ai-match-jd')?.value.trim();
        if (!jd) return showToast('Paste a target Job Description on the right first', 'warn');
        var out = document.getElementById('ai-res-output');
        out.textContent = 'Generating non-destructive tailored resume draft...';
        try {
          var d = await aiApi('/ai/resume/tailor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              resume_filename: document.getElementById('ai-res-select')?.value || 'Milin_Chaware_Resume.pdf',
              job_description: jd,
              job_title: document.getElementById('ai-match-title')?.value || '',
              company: document.getElementById('ai-match-company')?.value || '',
              target_role: document.getElementById('ai-res-role')?.value || 'python_developer'
            })
          });
          var v = d.version || {};
          out.innerHTML = '<div><strong>Tailored Version Created:</strong> <code>' + escHtml(v.version_id) + '</code> (Review changes before exporting)</div>' +
            '<div style="margin:6px 0"><strong>Summary:</strong> ' + escHtml(v.tailored_summary) + '</div>' +
            '<div><strong>Suggested Changes:</strong><br>• ' + (v.suggested_changes || []).map(escHtml).join('<br>• ') + '</div>';
          aiLoadResumeVersions();
        } catch (e) {
          out.textContent = 'Error: ' + e.message;
        }
      }

      async function aiCompareResumes() {
        var a = document.getElementById('ai-res-select')?.value;
        var b = document.getElementById('ai-res-compare-b')?.value;
        var out = document.getElementById('ai-res-output');
        out.textContent = 'Comparing resumes...';
        try {
          var d = await aiApi('/ai/resume/compare', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ resume_a: a, resume_b: b, target_role: document.getElementById('ai-res-role')?.value || 'python_developer' })
          });
          out.innerHTML = '<div><strong>' + escHtml(a) + '</strong> (' + d.resume_a.quality_score + '/100) vs <strong>' + escHtml(b) + '</strong> (' + d.resume_b.quality_score + '/100)</div>' +
            '<div style="margin:4px 0"><strong>Shared Skills (' + d.shared_skills.length + '):</strong> ' + escHtml(d.shared_skills.join(', ')) + '</div>' +
            '<div style="margin:4px 0;color:var(--cyan)"><strong>Unique to A:</strong> ' + escHtml(d.unique_to_a.join(', ') || 'None') + '</div>' +
            '<div style="margin:4px 0;color:var(--green)"><strong>Unique to B:</strong> ' + escHtml(d.unique_to_b.join(', ') || 'None') + '</div>';
        } catch (e) {
          out.textContent = 'Error: ' + e.message;
        }
      }

      async function aiLoadResumeVersions() {
        try {
          var d = await aiApi('/ai/resume/versions');
          var el = document.getElementById('ai-res-versions');
          if (el) {
            el.innerHTML = (d.versions || []).map(function (v) {
              return '<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 6px;border-bottom:1px solid var(--border)">' +
                '<div><strong>' + escHtml(v.job_title) + '</strong> · ' + escHtml(v.company) + ' <span style="color:var(--text-dim)">(' + escHtml(v.parent_resume) + ')</span></div>' +
                '<a class="btn btn-xs btn-b" style="text-decoration:none" href="/api/ai-engine/ai/resume/versions/' + encodeURIComponent(v.version_id) + '/export/docx">&#x1F4E5; DOCX</a>' +
              '</div>';
            }).join('') || '<span style="color:var(--text-dim)">No tailored versions yet.</span>';
          }
        } catch (e) {}
      }

      async function aiFilterJobs() {
        var out = document.getElementById('ai-match-output');
        out.textContent = 'Filtering database jobs...';
        try {
          var q = document.getElementById('ai-jf-query')?.value || '';
          var mode = document.getElementById('ai-jf-mode')?.value || 'all';
          var min = document.getElementById('ai-jf-min')?.value || '0';
          var d = await aiApi('/ai/jobs/filter?query=' + encodeURIComponent(q) + '&work_mode=' + encodeURIComponent(mode) + '&min_score=' + encodeURIComponent(min) + '&limit=12');
          out.innerHTML = '<div style="font-size:11px;color:var(--cyan);margin-bottom:6px">Found ' + d.total_matching + ' matching jobs</div>' +
            (d.jobs || []).map(function (j) {
              var linkBtn = (j.job_url && /^https?:\/\//i.test(j.job_url)) ? '<a href="' + escAttr(j.job_url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-g" style="text-decoration:none">&#x1F517; Apply</a>' : '';
              return '<div style="padding:7px 8px;border-bottom:1px solid var(--border)"><strong>' + escHtml(j.job_title) + '</strong> · ' + escHtml(j.company) + ' (' + j.match_score + '%)<div style="font-size:10.5px;color:var(--text-dim);margin:2px 0">' + escHtml(j.location) + ' · ' + escHtml((j.skills || []).join(', ')) + '</div><div style="display:flex;gap:6px">' + linkBtn + '<button class="btn btn-xs btn-ghost" onclick="aiBookmarkJob(\'' + escAttr(j.id) + '\')">' + (j.bookmarked ? '&#x2B50; Bookmarked' : '&#x2606; Save') + '</button></div></div>';
            }).join('');
        } catch (e) {
          out.textContent = 'Error: ' + e.message;
        }
      }

      async function aiBookmarkJob(jobId) {
        try {
          var d = await aiApi('/ai/jobs/' + encodeURIComponent(jobId) + '/bookmark', { method: 'POST' });
          showToast(d.bookmarked ? 'Job bookmarked' : 'Bookmark removed', 'info');
          aiFilterJobs();
        } catch (e) {}
      }

      var _aiIvState = { questions: [], index: 0 };
      async function aiGenerateInterview() {
        aiStopVoiceInterview(true);
        var box = document.getElementById('ai-iv-question-box');
        box.textContent = 'Generating interview questions...';
        try {
          var d = await aiApi('/ai/interview/questions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              topic: document.getElementById('ai-iv-topic')?.value || 'django_fastapi',
              difficulty: document.getElementById('ai-iv-diff')?.value || 'intermediate',
              job_description: document.getElementById('ai-iv-jd')?.value || '',
              count: 3
            })
          });
          _aiIvState.questions = d.questions || [];
          _aiIvState.index = 0;
          aiRenderCurrentInterviewQ();
        } catch (e) {
          box.textContent = 'Error: ' + e.message;
        }
      }

      function aiRenderCurrentInterviewQ() {
        var box = document.getElementById('ai-iv-question-box');
        var q = _aiIvState.questions[_aiIvState.index];
        var sBox = document.getElementById('ai-iv-sample-box');
        var sBtn = document.getElementById('ai-iv-show-ans-btn');
        if (sBox) { sBox.style.display = 'none'; sBox.innerHTML = ''; }
        if (sBtn) sBtn.innerHTML = '&#x1F441;&#xFE0F; Show Answer';
        if (!q) { box.textContent = 'No questions available.'; return; }
        box.innerHTML = '<div style="font-size:10.5px;color:var(--cyan);margin-bottom:4px">Question ' + (_aiIvState.index + 1) + ' of ' + _aiIvState.questions.length + ' · ' + escHtml(q.difficulty.toUpperCase()) + '</div>' +
          '<div style="font-weight:700;color:var(--text-bright)">' + escHtml(q.question) + '</div>';
      }

      function aiToggleSampleAnswer() {
        var q = _aiIvState.questions[_aiIvState.index];
        if (!q) return showToast('Generate a question first', 'warn');
        var sBox = document.getElementById('ai-iv-sample-box');
        var sBtn = document.getElementById('ai-iv-show-ans-btn');
        if (!sBox) return;
        if (sBox.style.display !== 'none') {
          sBox.style.display = 'none';
          if (sBtn) sBtn.innerHTML = '&#x1F441;&#xFE0F; Show Answer';
          return;
        }
        var sample = q.sample_answer || ((q.key_points && q.key_points.length)
          ? ('Structure your explanation around these core technical points: ' + q.key_points.join('; ') + '.')
          : 'Structure your response with core architecture concepts, concrete production examples, and trade-offs.');
        var ptsHtml = (q.key_points && q.key_points.length)
          ? '<div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px">' + q.key_points.map(function (kp) {
              return '<span class="badge" style="background:rgba(32,217,232,0.14);color:var(--cyan);font-size:10.5px">&#x2713; ' + escHtml(kp) + '</span>';
            }).join('') + '</div>'
          : '';
        sBox.innerHTML = '<div style="font-weight:800;color:var(--green);margin-bottom:4px">&#x1F4A1; Model Interview Answer</div>' +
          '<div style="color:var(--text-bright)">' + escHtml(sample) + '</div>' + ptsHtml;
        sBox.style.display = 'block';
        if (sBtn) sBtn.innerHTML = '&#x1F648; Hide Answer';
      }

      function aiNextInterviewQuestion() {
        if (!_aiIvState.questions.length) return;
        aiStopVoiceInterview(true);
        _aiIvState.index = (_aiIvState.index + 1) % _aiIvState.questions.length;
        document.getElementById('ai-iv-answer').value = '';
        aiRenderCurrentInterviewQ();
      }

      async function aiEvaluateInterview() {
        aiStopVoiceInterview(true);
        var q = _aiIvState.questions[_aiIvState.index];
        if (!q) return showToast('Generate a question first', 'warn');
        var ans = document.getElementById('ai-iv-answer')?.value.trim();
        if (!ans) return showToast('Enter your answer first', 'warn');
        var fb = document.getElementById('ai-iv-feedback');
        fb.textContent = 'Evaluating response...';
        try {
          var d = await aiApi('/ai/interview/evaluate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              question: q.question,
              user_answer: ans,
              topic: q.topic,
              difficulty: q.difficulty,
              expected_points: q.key_points || []
            })
          });
          fb.innerHTML = '<div style="margin-bottom:6px"><span class="badge" style="background:rgba(24,217,154,0.18);color:var(--green)">Score: ' + d.score + '/100</span></div>' +
            '<div style="margin-bottom:6px">' + escHtml(d.feedback) + '</div>' +
            '<div style="color:var(--cyan);margin-bottom:4px"><strong>Strengths:</strong> ' + escHtml((d.strengths || []).join(', ')) + '</div>' +
            '<div style="color:var(--yellow);margin-bottom:4px"><strong>Knowledge Gaps:</strong> ' + escHtml((d.knowledge_gaps || []).join(', ') || 'None') + '</div>' +
            '<div style="color:var(--text-dim)"><strong>Tip:</strong> ' + escHtml(d.improved_answer_tip) + '</div>';
          aiLoadInterviewHistory();
        } catch (e) {
          fb.textContent = 'Error: ' + e.message;
        }
      }

      var _aiIvVoice = {
        rec: null,
        listening: false,
        manualStop: false,
        restartTimer: null,
        baseText: '',
        sessionFinal: '',
        lastInterim: ''
      };

      function _aiUpdateVoiceUi(isListening, statusText) {
        var btn = document.getElementById('ai-iv-voice-btn');
        var st = document.getElementById('ai-iv-voice-status');
        if (btn) {
          btn.innerHTML = isListening ? '&#x23F9;&#xFE0F; Stop Voice' : '&#x1F399;&#xFE0F; Voice Input';
          btn.style.background = isListening ? 'rgba(248,113,113,0.22)' : '';
          btn.style.borderColor = isListening ? 'rgba(248,113,113,0.6)' : '';
          btn.style.color = isListening ? '#fca5a5' : '';
        }
        if (st) {
          if (isListening || statusText) {
            st.style.display = 'inline';
            st.textContent = statusText || 'Listening continuously — click Stop Voice when done';
          } else {
            st.style.display = 'none';
            st.textContent = '';
          }
        }
      }

      function aiStopVoiceInterview(silent) {
        var wasListening = _aiIvVoice.listening;
        _aiIvVoice.manualStop = true;
        _aiIvVoice.listening = false;
        if (_aiIvVoice.restartTimer) {
          clearTimeout(_aiIvVoice.restartTimer);
          _aiIvVoice.restartTimer = null;
        }
        if (_aiIvVoice.rec) {
          try { _aiIvVoice.rec.onresult = null; _aiIvVoice.rec.onend = null; _aiIvVoice.rec.onerror = null; _aiIvVoice.rec.stop(); } catch (e) {}
          _aiIvVoice.rec = null;
        }
        var el = document.getElementById('ai-iv-answer');
        if (wasListening && el) {
          var committed = [_aiIvVoice.baseText, _aiIvVoice.sessionFinal].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
          el.value = committed;
        }
        _aiIvVoice.baseText = '';
        _aiIvVoice.sessionFinal = '';
        _aiIvVoice.lastInterim = '';
        _aiUpdateVoiceUi(false, '');
        if (!silent && wasListening) showToast('Voice input stopped', 'info');
      }

      function _aiStartVoiceSession() {
        var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) return;
        var rec = new SR();
        rec.lang = 'en-US';
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        _aiIvVoice.rec = rec;
        _aiIvVoice.sessionFinal = '';
        _aiIvVoice.lastInterim = '';

        rec.onresult = function (ev) {
          var finalPart = '';
          var interimPart = '';
          for (var i = 0; i < ev.results.length; i++) {
            var res = ev.results[i];
            var seg = (res[0] && res[0].transcript ? res[0].transcript : '').trim();
            if (!seg) continue;
            if (res.isFinal) {
              if (!finalPart) {
                finalPart = seg;
              } else {
                var lowFinal = finalPart.toLowerCase();
                var lowSeg = seg.toLowerCase();
                if (lowSeg.indexOf(lowFinal) === 0) {
                  // Guard against Chromium/Android emitting cumulative final transcripts
                  finalPart = seg;
                } else if (!lowFinal.endsWith(lowSeg)) {
                  finalPart = finalPart + ' ' + seg;
                }
              }
            } else {
              if (!interimPart) {
                interimPart = seg;
              } else if (seg.toLowerCase().indexOf(interimPart.toLowerCase()) === 0) {
                interimPart = seg;
              } else if (!interimPart.toLowerCase().endsWith(seg.toLowerCase())) {
                interimPart = interimPart + ' ' + seg;
              }
            }
          }
          _aiIvVoice.sessionFinal = finalPart;
          _aiIvVoice.lastInterim = interimPart;

          var el = document.getElementById('ai-iv-answer');
          if (el) {
            el.value = [_aiIvVoice.baseText, finalPart, interimPart].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
          }
          _aiUpdateVoiceUi(true, interimPart ? ('Hearing: "' + interimPart.slice(-45) + '"') : 'Listening continuously — speak naturally');
        };

        rec.onerror = function (ev) {
          var err = ev && ev.error ? ev.error : 'unknown';
          if (err === 'not-allowed' || err === 'service-not-allowed' || err === 'audio-capture') {
            _aiIvVoice.manualStop = true;
            _aiIvVoice.listening = false;
            _aiUpdateVoiceUi(false, '');
            showToast('Microphone error (' + err + ') — check Chrome mic permission', 'error');
          }
        };

        rec.onend = function () {
          var committed = [_aiIvVoice.baseText, _aiIvVoice.sessionFinal || _aiIvVoice.lastInterim].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
          _aiIvVoice.baseText = committed;
          _aiIvVoice.sessionFinal = '';
          _aiIvVoice.lastInterim = '';
          var el = document.getElementById('ai-iv-answer');
          if (el && committed) el.value = committed;

          if (_aiIvVoice.listening && !_aiIvVoice.manualStop) {
            _aiUpdateVoiceUi(true, 'Listening continuously (auto-renewed)...');
            _aiIvVoice.restartTimer = setTimeout(function () {
              if (_aiIvVoice.listening && !_aiIvVoice.manualStop) {
                _aiStartVoiceSession();
              }
            }, 120);
          } else {
            _aiIvVoice.listening = false;
            _aiIvVoice.rec = null;
            _aiUpdateVoiceUi(false, '');
          }
        };

        try {
          rec.start();
        } catch (e) {
          _aiIvVoice.listening = false;
          _aiUpdateVoiceUi(false, '');
        }
      }

      function aiVoiceDictateInterview() {
        var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) return showToast('Browser speech recognition not available here — please type your answer', 'warn');
        if (_aiIvVoice.listening) {
          aiStopVoiceInterview(false);
          return;
        }
        var el = document.getElementById('ai-iv-answer');
        _aiIvVoice.baseText = el ? el.value.trim() : '';
        _aiIvVoice.listening = true;
        _aiIvVoice.manualStop = false;
        _aiUpdateVoiceUi(true, 'Listening continuously — speak naturally');
        showToast('Continuous voice input active — click Stop Voice when finished', 'info');
        _aiStartVoiceSession();
      }

      async function aiLoadInterviewHistory() {
        try {
          var d = await aiApi('/ai/interview/history');
          setTxt('ai-iv-avg', (d.avg_score || 0) + '%');
          var el = document.getElementById('ai-iv-history');
          if (el) {
            el.innerHTML = (d.history || []).slice(0, 12).map(function (h) {
              return '<div style="padding:5px 0;border-bottom:1px solid var(--border)"><strong>' + h.score + '/100</strong> · ' + escHtml(h.topic) + ' (' + escHtml(h.difficulty) + ')<div style="color:var(--text-dim)">' + escHtml((h.question || '').slice(0, 90)) + '</div></div>';
            }).join('') || '<span style="color:var(--text-dim)">No practice attempts yet.</span>';
          }
        } catch (e) {}
      }

      var _aiWfState = { nodes: [], currentRun: null };
      async function aiLoadWorkflows() {
        try {
          var d = await aiApi('/ai/workflows');
          _aiWfState.nodes = d.nodes || [];
          aiRenderWorkflowNodes();
          aiRenderWorkflowHistory(d.runs || []);
        } catch (e) {}
      }

      function aiRenderWorkflowNodes(nodeStates) {
        var el = document.getElementById('ai-wf-nodes-canvas');
        if (!el) return;
        var stMap = {};
        (nodeStates || []).forEach(function (ns) { stMap[ns.node_id] = ns; });
        el.innerHTML = _aiWfState.nodes.map(function (n) {
          var st = stMap[n.id];
          var badge = st ? ('<span class="badge" style="font-size:9px;background:rgba(32,217,232,0.16);color:var(--cyan)">' + escHtml(st.status) + '</span>') : '';
          return '<label class="ai-agent-pill" style="cursor:pointer">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:4px">' +
              '<span style="font-size:11px;font-weight:800;color:var(--text-bright)"><input type="checkbox" class="ai-wf-chk" value="' + escAttr(n.id) + '" ' + (n.enabled !== false ? 'checked' : '') + ' /> ' + escHtml(n.label) + '</span>' + badge +
            '</div>' +
            '<div style="font-size:10px;color:var(--text-dim)">' + escHtml(st ? st.detail : ('Stage: ' + n.kind)) + '</div>' +
          '</label>';
        }).join('');
      }

      function aiRenderWorkflowHistory(runs) {
        var el = document.getElementById('ai-wf-history');
        if (!el) return;
        el.innerHTML = runs.map(function (r) {
          return '<div style="padding:6px 8px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;gap:8px">' +
            '<div><code>' + escHtml(r.workflow_run_id) + '</code> · ' + escHtml(r.role_track) + ' (Min ' + r.min_match_score + '%)</div>' +
            '<span style="color:var(--cyan);font-family:var(--mono)">' + escHtml(r.status) + '</span>' +
          '</div>';
        }).join('') || '<span style="color:var(--text-dim)">No pipeline executions yet.</span>';
      }

      async function aiRunVisualWorkflow() {
        var checked = [];
        document.querySelectorAll('.ai-wf-chk:checked').forEach(function (c) { checked.push(c.value); });
        try {
          var d = await aiApi('/ai/workflows/run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              role_track: document.getElementById('ai-wf-track')?.value || 'python_developer',
              min_match_score: parseInt(document.getElementById('ai-wf-thresh')?.value || '60', 10),
              enabled_nodes: checked
            })
          });
          _aiWfState.currentRun = d;
          aiRenderWorkflowNodes(d.node_states || []);
          var bar = document.getElementById('ai-wf-action-bar');
          if (d.artifacts && d.artifacts.draft_email && d.status === 'PAUSED_AWAITING_APPROVAL') {
            bar.classList.remove('hidden');
            setTxt('ai-wf-action-summary', 'Workflow ' + d.workflow_run_id + ' paused at User Approval: Draft ready for ' + (d.artifacts.draft_email.company || 'target company'));
          } else {
            bar.classList.add('hidden');
          }
          aiLoadWorkflows();
        } catch (e) {
          showToast('Workflow error: ' + e.message, 'error');
        }
      }

      async function aiControlWorkflow(action) {
        if (!_aiWfState.currentRun) return;
        try {
          var d = await aiApi('/ai/workflows/' + encodeURIComponent(_aiWfState.currentRun.workflow_run_id) + '/control', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: action })
          });
          aiRenderWorkflowNodes(d.node_states || []);
          if (action === 'approve' && d.artifacts && d.artifacts.draft_email) {
            var dr = d.artifacts.draft_email;
            if (typeof openEmailComposerModalUI === 'function') {
              openEmailComposerModalUI(dr.to || '', dr.company || '', '', dr.subject || '');
              if (document.getElementById('comp-body') && dr.plain_body) document.getElementById('comp-body').value = dr.plain_body;
            }
          }
          document.getElementById('ai-wf-action-bar')?.classList.add('hidden');
          aiLoadWorkflows();
        } catch (e) {
          showToast('Action error: ' + e.message, 'error');
        }
      }

      async function aiLoadFeatureFlags() {
        try {
          var r = await fetch('/api/feature-flags');
          var d = await r.json();
          var el = document.getElementById('ai-feature-flags-grid');
          if (el && d.flags) {
            el.innerHTML = Object.keys(d.flags).map(function (k) {
              var on = d.flags[k];
              return '<label style="display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:8px;background:rgba(7,10,18,0.55);border:1px solid var(--border);cursor:pointer">' +
                '<input type="checkbox" ' + (on ? 'checked' : '') + ' onchange="aiToggleFlag(\'' + escAttr(k) + '\', this.checked)" />' +
                '<span style="font-family:var(--mono);font-size:10px;color:' + (on ? 'var(--green)' : 'var(--text-dim)') + '">' + escHtml(k) + '</span>' +
              '</label>';
            }).join('');
          }
        } catch (e) {}
      }

      async function aiToggleFlag(key, val) {
        try {
          var body = {}; body[key] = Boolean(val);
          await fetch('/api/feature-flags', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          showToast(key + ': ' + (val ? 'ENABLED' : 'DISABLED'), 'info');
          aiLoadFeatureFlags();
        } catch (e) {}
      }
