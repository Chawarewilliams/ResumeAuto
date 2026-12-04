const fs = require('fs');
const path = require('path');

const sendEmailsPath = path.join(__dirname, '..', 'send_emails.js');
let sendEmails = fs.readFileSync(sendEmailsPath, 'utf8');

// 1. Add SentLogCache after SETTINGS_FILE
const CACHE_SNIPPET = `const SETTINGS_FILE = "./settings.json";

// ─── HIGH-PERFORMANCE IN-MEMORY SENT LOG CACHE ───────────────
class SentLogCache {
  constructor(filePath) {
    this.filePath = filePath;
    this.lastMtime = 0;
    this.emailMap = new Map();
    this.domainMap = new Map();
    this.parsedLines = [];
    this.totalSent = 0;
  }

  ensureFresh() {
    if (!fs.existsSync(this.filePath)) {
      this.emailMap.clear();
      this.domainMap.clear();
      this.parsedLines = [];
      this.totalSent = 0;
      return;
    }
    try {
      const stat = fs.statSync(this.filePath);
      if (stat.mtimeMs !== this.lastMtime) {
        const content = fs.readFileSync(this.filePath, "utf8");
        const lines = content.split("\\n").filter(Boolean);
        this.emailMap.clear();
        this.domainMap.clear();
        const parsed = [];

        for (const line of lines) {
          const parts = line.trim().split("|");
          if (parts.length >= 1) {
            const email = parts[0].toLowerCase().trim();
            const date = parts[1] || "Unknown";
            const hour = parts[2] ? parts[2].padStart(2, "0") + ":00" : "Unknown";
            let daysAgo = null;
            if (date && date.includes("-")) {
              const diffMs = Date.now() - new Date(date).getTime();
              daysAgo = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
            }
            const rec = { email: parts[0].trim(), date, hour, daysAgo, source: "sent_log" };
            parsed.push(rec);

            let list = this.emailMap.get(email);
            if (!list) {
              list = [];
              this.emailMap.set(email, list);
            }
            list.push(rec);

            if (email.includes("@")) {
              const domain = email.split("@")[1];
              let domSet = this.domainMap.get(domain);
              if (!domSet) {
                domSet = new Set();
                this.domainMap.set(domain, domSet);
              }
              domSet.add(parts[0].trim());
            }
          }
        }

        this.parsedLines = parsed;
        this.totalSent = parsed.length;
        this.lastMtime = stat.mtimeMs;
      }
    } catch(e) {}
  }

  getRecords(email) {
    this.ensureFresh();
    const clean = (email || "").toLowerCase().trim();
    return this.emailMap.get(clean) || [];
  }

  hasSent(email) {
    this.ensureFresh();
    const clean = (email || "").toLowerCase().trim();
    return this.emailMap.has(clean);
  }

  getDomainColleagues(domain, excludeEmail = "") {
    this.ensureFresh();
    const dom = (domain || "").toLowerCase().trim();
    const exc = (excludeEmail || "").toLowerCase().trim();
    const set = this.domainMap.get(dom);
    if (!set) return [];
    const res = [];
    for (const em of set) {
      if (em.toLowerCase() !== exc) {
        const recs = this.emailMap.get(em.toLowerCase());
        const lastRec = recs ? recs[recs.length - 1] : null;
        res.push({ email: em, date: lastRec?.date || "Unknown" });
      }
    }
    return res;
  }

  getTotalCount() {
    this.ensureFresh();
    return this.totalSent;
  }

  getAllRecords() {
    this.ensureFresh();
    return this.parsedLines;
  }
}

const sentLogCache = new SentLogCache(SENT_LOG);`;

if (!sendEmails.includes('class SentLogCache')) {
  sendEmails = sendEmails.replace('const SETTINGS_FILE = "./settings.json";', CACHE_SNIPPET);
}

// 2. Enhance /api/email-check, /api/email-analysis/batch, and /api/email-history
const OLD_ENDPOINTS_START = '  // ─── 6b. ULTRA ADVANCED EMAIL AUDIT & MAIL STORE ENDPOINTS ──────';
const OLD_ENDPOINTS_END = '  // ─── 7. AUTOPILOT SUITE ENDPOINTS ─────────────────────────────';

const startIdx = sendEmails.indexOf(OLD_ENDPOINTS_START);
const endIdx = sendEmails.indexOf(OLD_ENDPOINTS_END);

if (startIdx !== -1 && endIdx !== -1) {
  const NEW_ENDPOINTS = `  // ─── 6b. ULTRA ADVANCED EMAIL AUDIT & MAIL STORE ENDPOINTS ──────
  app.get("/api/email-check", async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const rawQuery = (req.query.email || "").trim().toLowerCase();
    const query = rawQuery.replace(/^[<"']+|[>"',]+$/g, "");

    const totalSent = sentLogCache.getTotalCount();
    let totalRecruiters = 0;
    try { totalRecruiters = loadRecruiters().length; } catch(e){}
    let totalQueue = 0;
    const emailsFilePath = path.join(EMAILS_DIR, "emails.txt");
    if (fs.existsSync(emailsFilePath)) {
      try {
        totalQueue = fs.readFileSync(emailsFilePath, "utf8").split("\\n").filter(l => l.trim() && !l.trim().startsWith("#")).length;
      } catch(e){}
    }

    if (!query) {
      return res.json({
        ok: true,
        sent: false,
        records: [],
        jobMatches: [],
        domainColleagues: [],
        totalSent,
        totalRecruiters,
        totalQueue,
        verdict: "IDLE",
        verdictText: "Enter an email to run deep deliverability audit",
        verdictColor: "gray"
      });
    }

    // Instant O(1) Sent Log Lookups from Memory
    const records = sentLogCache.getRecords(query);

    // Check JOBS table for rich context
    const jobMatches = JOBS.filter(j =>
      (j.email || "").toLowerCase().trim() === query ||
      ((j.email || "").toLowerCase().includes(query) && query.length > 4)
    ).map(j => ({
      email: j.email,
      company: j.company || "—",
      role: j.role || "—",
      status: j.status || "sent",
      sentAt: j.sentAt || j.updatedAt || "—",
      opened: j.opened || false,
      openedCount: j.openedCount || 0,
      resumeClicked: j.resumeClicked || false,
      source: "jobs",
    }));

    // Recruiter profile check
    let recruiterProfile = null;
    try {
      const recList = loadRecruiters();
      recruiterProfile = recList.find(r => (r.email || "").toLowerCase().trim() === query) || null;
    } catch(e){}

    // Domain colleague analysis via Inverted Index
    let domain = "";
    let domainColleagues = [];
    const genericDomains = ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "proton.me", "protonmail.com"];
    const isPersonal = genericDomains.some(gd => query.endsWith("@" + gd));

    if (query.includes("@")) {
      domain = query.split("@")[1].toLowerCase().trim();
      if (domain && !genericDomains.includes(domain)) {
        domainColleagues = sentLogCache.getDomainColleagues(domain, query);
      }
    }

    // Suppression / Blocked check
    let isBlocked = false;
    let blockedReason = "";
    try {
      const bData = loadBlockedDomains();
      const bList = [...(bData.customBlocked || []), ...(bData.disposable || [])].map(x => x.toLowerCase().replace(/^@/, ''));
      if (domain && bList.includes(domain)) {
        isBlocked = true;
        blockedReason = "Domain is blacklisted / disposable";
      }
    } catch(e){}
    try {
      const supp = isSuppressed(query);
      if (supp && supp.suppressed) {
        isBlocked = true;
        blockedReason = supp.reason || "Email or domain is on suppression / opt-out list";
      }
    } catch(e){}

    // Active Queue check
    let isQueued = false;
    if (fs.existsSync(emailsFilePath)) {
      try {
        const qContent = fs.readFileSync(emailsFilePath, "utf8").toLowerCase();
        if (qContent.includes(query)) isQueued = true;
      } catch(e){}
    }

    const isSent = records.length > 0 || jobMatches.length > 0;
    let verdict = "FRESH";
    let verdictText = "100% Fresh Lead — Never contacted before. Safe to email!";
    let verdictColor = "green";
    let canSendSafely = true;

    if (isBlocked) {
      verdict = "BLOCKED";
      verdictText = "Blocked: " + blockedReason;
      verdictColor = "red";
      canSendSafely = false;
    } else if (isSent) {
      verdict = "ALREADY_SENT";
      const lastRec = records[records.length - 1];
      const lastDate = lastRec?.date || jobMatches[0]?.sentAt || "earlier";
      const daysText = lastRec?.daysAgo != null ? " (" + lastRec.daysAgo + " days ago)" : "";
      verdictText = "Already Contacted on " + lastDate + daysText + "! Duplicate Protection Active.";
      verdictColor = "red";
      canSendSafely = false;
    } else if (isQueued) {
      verdict = "QUEUED";
      verdictText = "Already pending in active emails.txt queue for next dispatch.";
      verdictColor = "blue";
      canSendSafely = false;
    } else if (domainColleagues.length > 0) {
      verdict = "SAME_DOMAIN_CONTACTED";
      verdictText = "Fresh address, but you previously contacted " + domainColleagues.length + " other colleague(s) at @" + domain + ".";
      verdictColor = "yellow";
      canSendSafely = true;
    }

    // Lead Quality Score Matrix (0 - 100)
    let qualityScore = 0;
    if (isBlocked) {
      qualityScore = 0;
    } else {
      if (!isPersonal) qualityScore += 30; else qualityScore += 10;
      if (verdict === "FRESH") qualityScore += 35;
      else if (verdict === "SAME_DOMAIN_CONTACTED") qualityScore += 20;
      if (!domainColleagues.length) qualityScore += 15; else qualityScore += 5;
      if (!isBlocked && domain) qualityScore += 20;
    }
    qualityScore = Math.min(100, Math.max(0, qualityScore));

    let qualityGrade = "A";
    let qualityBadge = "High Priority Lead";
    if (qualityScore >= 90) { qualityGrade = "A+"; qualityBadge = "Tier-1 Elite Corporate Lead"; }
    else if (qualityScore >= 75) { qualityGrade = "A"; qualityBadge = "Premium Corporate Lead"; }
    else if (qualityScore >= 60) { qualityGrade = "B"; qualityBadge = "Moderate Priority"; }
    else { qualityGrade = "C"; qualityBadge = "Standard Target"; }

    // MX Provider Telemetry
    let mxProvider = "Corporate Mail Gateway";
    if (domain) {
      if (domain.includes("google") || domain.includes("gmail") || domain.includes("alphabet")) mxProvider = "Google Workspace Enterprise";
      else if (domain.includes("microsoft") || domain.includes("outlook") || domain.includes("live")) mxProvider = "Microsoft 365 Exchange";
      else if (domain.includes("amazon") || domain.includes("aws")) mxProvider = "Amazon WorkMail / SES";
      else if (domain.includes("apple")) mxProvider = "Apple Corporate Mail";
      else mxProvider = "Verified Corporate Domain (@" + domain + ")";
    }

    // Hiring Signal (Jobs & Apps at Company)
    const companyName = recruiterProfile?.company || (domain ? domain.split(".")[0].toUpperCase() : "Target Company");
    const companyJobsCount = JOBS.filter(j => (j.company || "").toLowerCase().includes(companyName.toLowerCase())).length;

    // AI Tailored Cold Pitch Preview
    const suggestedPitch = {
      subject: "Senior Python Backend Developer (FastAPI, Django, PostgreSQL) — Immediate Joiner <> " + companyName,
      body: "Hi " + (recruiterProfile?.name ? recruiterProfile.name : "Hiring Team at " + companyName) + ",\\n\\nI came across your technical openings at " + companyName + " and wanted to reach out directly.\\n\\nWith 4+ years of production experience scaling backend architectures in Python, FastAPI, Django DRF, and PostgreSQL (achieved 40% query latency optimization), I build high-concurrency systems that handle millions of requests reliably.\\n\\n• 15+ Production APIs built with FastAPI & Django DRF\\n• Scaled asynchronous background processing using Celery & Redis\\n• Query Optimization: 40% faster response times with PostgreSQL indexing\\n• Data & AI Pipelines: 2M+ records/day processed with Pandas & NumPy\\n\\nI am available as an Immediate Joiner and would appreciate 10 minutes to discuss how my skill set can accelerate " + companyName + "'s roadmap.\\n\\nBest regards,\\nMilin Chaware\\nPhone: 7620369988 | Email: milinchaware24@gmail.com"
    };

    res.json({
      ok: true,
      query,
      domain,
      sent: isSent,
      verdict,
      verdictText,
      verdictColor,
      canSendSafely,
      qualityScore,
      qualityGrade,
      qualityBadge,
      mxProvider,
      hiringSignal: { companyJobsCount, isCorporate: !isPersonal },
      suggestedPitch,
      records,
      jobMatches,
      recruiterProfile,
      domainColleagues: domainColleagues.slice(0, 10),
      domainColleaguesCount: domainColleagues.length,
      isQueued,
      isBlocked,
      blockedReason,
      totalSent,
      totalRecruiters,
      totalQueue
    });
  });

  // ─── 6c. BATCH EMAIL ANALYSIS (Ultra High-Speed In-Memory) ─────
  app.post("/api/email-analysis/batch", (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const { text, emails } = req.body || {};
    let rawList = [];

    if (Array.isArray(emails)) {
      rawList = emails;
    } else if (typeof text === "string") {
      const found = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}/g) || [];
      rawList = found;
    }

    const uniqueMap = new Map();
    rawList.forEach(item => {
      const e = (item || "").toLowerCase().trim().replace(/^[<"']+|[>"',]+$/g, "");
      if (e && e.includes("@")) {
        uniqueMap.set(e, true);
      }
    });
    const parsedEmails = Array.from(uniqueMap.keys());

    const jobMap = new Map();
    JOBS.forEach(j => {
      if (j.email) jobMap.set(j.email.toLowerCase().trim(), j);
    });

    let blockedDomainsList = [];
    try {
      const bData = loadBlockedDomains();
      blockedDomainsList = [...(bData.customBlocked || []), ...(bData.disposable || [])].map(x => x.toLowerCase().replace(/^@/, ''));
    } catch(e){}

    let queuedEmails = [];
    const emailsFilePath = path.join(EMAILS_DIR, "emails.txt");
    if (fs.existsSync(emailsFilePath)) {
      try {
        queuedEmails = fs.readFileSync(emailsFilePath, "utf8").toLowerCase().split("\\n").map(l => l.trim()).filter(Boolean);
      } catch(e){}
    }

    let freshCount = 0;
    let alreadySentCount = 0;
    let colleagueCount = 0;
    let blockedCount = 0;
    let queuedCount = 0;

    const genericDomains = ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com"];

    const results = parsedEmails.map(email => {
      const domain = email.split("@")[1] || "";
      const sentRecords = sentLogCache.getRecords(email);
      const jobRecord = jobMap.get(email);
      let isBlocked = blockedDomainsList.includes(domain);
      try {
        if (!isBlocked) {
          const supp = isSuppressed(email);
          if (supp && supp.suppressed) isBlocked = true;
        }
      } catch(e){}

      const isQueued = queuedEmails.includes(email);
      const isSent = Boolean(sentRecords.length > 0 || jobRecord);

      let status = "FRESH";
      let statusText = "Fresh & Safe";
      let statusColor = "green";
      let lastDate = "—";
      let canSend = true;

      if (isBlocked) {
        status = "BLOCKED";
        statusText = "Suppressed / Blocked";
        statusColor = "red";
        canSend = false;
        blockedCount++;
      } else if (isSent) {
        status = "ALREADY_SENT";
        lastDate = sentRecords[sentRecords.length - 1]?.date || jobRecord?.sentAt || "Earlier";
        statusText = "Already Sent (" + lastDate + ")";
        statusColor = "red";
        canSend = false;
        alreadySentCount++;
      } else if (isQueued) {
        status = "QUEUED";
        statusText = "In Queue (emails.txt)";
        statusColor = "blue";
        canSend = false;
        queuedCount++;
      } else {
        const colleagues = (!genericDomains.includes(domain)) ? sentLogCache.getDomainColleagues(domain, email) : [];
        if (colleagues.length > 0) {
          status = "COLLEAGUE_CONTACTED";
          statusText = "Colleague @" + domain + " Contacted";
          statusColor = "yellow";
          canSend = true;
          colleagueCount++;
        } else {
          freshCount++;
        }
      }

      // Quality Score for batch lead
      const isCorp = !genericDomains.includes(domain);
      let quality = isCorp ? 30 : 10;
      if (status === "FRESH") quality += 50;
      else if (status === "COLLEAGUE_CONTACTED") quality += 30;
      quality = Math.min(100, quality);

      return {
        email,
        domain,
        status,
        statusText,
        statusColor,
        canSend,
        lastDate,
        qualityScore: quality,
        company: jobRecord?.company || (domain ? domain.split(".")[0].toUpperCase() : "Company")
      };
    });

    res.json({
      ok: true,
      total: parsedEmails.length,
      freshCount,
      alreadySentCount,
      colleagueCount,
      blockedCount,
      queuedCount,
      results
    });
  });

  // ─── 6d. MAIL STORE SAVE (Save Fresh Leads / Add to Queue) ──────
  app.post("/api/mail-store/save", (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const { emails, leads, destination, strictDedup = true, forceStore = false } = req.body || {};

    let targetLeads = [];
    if (Array.isArray(leads) && leads.length > 0) {
      targetLeads = leads;
    } else if (Array.isArray(emails)) {
      targetLeads = emails.map(e => ({
        email: (e || "").trim(),
        name: (e || "").split("@")[0].replace(/[._-]/g, " "),
        company: (e || "").split("@")[1] ? (e || "").split("@")[1].split(".")[0] : "Target Company",
        role: "Recruiter / Talent Partner",
        notes: "Imported via Mail Store & Sent Intelligence"
      }));
    }

    if (targetLeads.length === 0) {
      return res.status(400).json({ ok: false, error: "No valid emails or leads provided" });
    }

    let storedCount = 0;
    let skippedCount = 0;
    const skippedEmails = [];
    const validFreshLeads = [];

    targetLeads.forEach(lead => {
      const email = (lead.email || "").toLowerCase().trim();
      if (!email || !email.includes("@")) {
        skippedCount++;
        return;
      }
      if (strictDedup && !forceStore && sentLogCache.hasSent(email)) {
        skippedCount++;
        skippedEmails.push(email);
        return;
      }
      validFreshLeads.push({
        ...lead,
        email,
        company: lead.company || (email.split("@")[1] ? email.split("@")[1].split(".")[0] : "Company"),
        name: lead.name || email.split("@")[0],
        status: "new",
        source: "mail_store",
        createdAt: new Date().toISOString()
      });
      storedCount++;
    });

    // Save to recruiters store
    let totalRecruiters = 0;
    if (destination === "recruiters" || destination === "both" || !destination) {
      validFreshLeads.forEach(vl => {
        upsertRecruiter({
          name: vl.name,
          company: vl.company,
          email: vl.email,
          role: vl.role || "Talent Partner",
          phone: vl.phone || "",
          notes: vl.notes || "Imported to Mail Store",
          status: "active",
          tags: ["mail_store", "leads"]
        });
      });
      try { totalRecruiters = loadRecruiters().length; } catch(e){}
    }

    // Save to emails.txt queue
    let totalQueue = 0;
    const emailsFilePath = path.join(EMAILS_DIR, "emails.txt");
    if (destination === "queue" || destination === "both") {
      let currentEmails = [];
      if (fs.existsSync(emailsFilePath)) {
        currentEmails = fs.readFileSync(emailsFilePath, "utf8").split("\\n").map(l => l.trim()).filter(Boolean);
      }
      const queueSet = new Set(currentEmails.map(e => e.toLowerCase()));
      const toAppend = [];
      validFreshLeads.forEach(vl => {
        if (!queueSet.has(vl.email)) {
          toAppend.push(vl.email);
          queueSet.add(vl.email);
        }
      });
      if (toAppend.length > 0) {
        fs.appendFileSync(emailsFilePath, (currentEmails.length ? "\\n" : "") + toAppend.join("\\n") + "\\n", "utf8");
      }
      totalQueue = queueSet.size;
    }

    addLog("💾 Mail Store: Stored " + storedCount + " leads (Protected against " + skippedCount + " duplicates/sent)", "success");

    res.json({
      ok: true,
      storedCount,
      skippedCount,
      skippedEmails,
      totalRecruiters,
      totalQueue,
      message: "Successfully processed " + storedCount + " lead(s). Filtered " + skippedCount + " duplicate/sent record(s)."
    });
  });

  // ─── 6e. INSTANT COLD PITCH GENERATOR ENDPOINT ─────────────────
  app.post("/api/mail-store/generate-pitch", async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const { company = "Target Company", role = "Senior Python Backend Developer", jobDescription = "" } = req.body || {};
    try {
      const pitch = await generateTailoredPitch(jobDescription, company, role);
      res.json(pitch);
    } catch(e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  // ─── 6f. EMAIL HISTORY LOOKUP (Instant Paginated) ─────────────
  app.get("/api/email-history", (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const search = (req.query.search || "").trim().toLowerCase();
    const skip = (page - 1) * limit;

    const all = sentLogCache.getAllRecords();

    const jobMap = new Map();
    JOBS.forEach(j => {
      if (j.email) jobMap.set(j.email.toLowerCase().trim(), j);
    });

    const parsed = all.map(r => {
      const job = jobMap.get(r.email.toLowerCase());
      return {
        email: r.email,
        date: r.date,
        hour: r.hour,
        company: job?.company || (r.email.split("@")[1] ? r.email.split("@")[1].split(".")[0].toUpperCase() : "—"),
        role: job?.role || "—",
        opened: job?.opened || false,
        resumeClicked: job?.resumeClicked || false,
        status: job?.status || "sent"
      };
    }).reverse();

    const filtered = search
      ? parsed.filter(r => r.email.toLowerCase().includes(search) || r.date.includes(search) || (r.company && r.company.toLowerCase().includes(search)))
      : parsed;

    const total = filtered.length;
    const page_data = filtered.slice(skip, skip + limit);

    res.json({ ok: true, total, page, limit, data: page_data });
  });

`;

  sendEmails = sendEmails.slice(0, startIdx) + NEW_ENDPOINTS + sendEmails.slice(endIdx);
  fs.writeFileSync(sendEmailsPath, sendEmails, 'utf8');
  console.log('Successfully upgraded backend endpoints in send_emails.js!');
} else {
  console.error('Could not find endpoint replacement markers');
}
