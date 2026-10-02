/**
 * ResumeAuto Engine — Smart Multi-Touch Drip & Follow-up Sequence Engine
 * Features:
 *  - 4-Touch Automated Recruiter Outreach Lifecycle
 *  - Configurable Intervals & Dynamic Variable Replacement
 *  - Auto-Stop on Recruiter Reply, Interview Schedule, or Suppression
 *  - Real-time Follow-up Queue Inspection & Due Countdown
 */

const path = require("path");
const { safeReadJsonSync, atomicWriteJsonSync } = require("./storage");

const DRIP_FILE = path.resolve("./drip_sequences.json");

const DEFAULT_DRIP_CONFIG = {
  enabled: true,
  checkIntervalMinutes: 30,
  autoStopOnReply: true,
  autoStopOnInterview: true,
  maxSteps: 4,
  steps: [
    {
      step: 2,
      name: "Touch 2: Friendly Bump & Availability Check",
      delayDays: 4,
      subject: "Re: {previous_subject}",
      plainText: `Hi {name},

Just following up on my note from earlier regarding Python backend opportunities at {company}.

I am currently between roles and available to join immediately (zero notice period). I wanted to quickly re-share my details in case my previous message was buried in your inbox.

Core Stack: Python, Django REST Framework, FastAPI, PostgreSQL, Redis, Docker, AWS.

I've attached my resume for your convenience. Would love to connect if there are any relevant openings.

Best regards,
{candidate_name}
{phone} | {email}
{linkedin}`,
      html: `<div style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.6; color: #1f2937; max-width: 600px;">
  <p>Hi {name},</p>
  <p>Just following up on my note from earlier regarding Python backend opportunities at <strong>{company}</strong>.</p>
  <p>I am currently between roles and available to join immediately (<strong>zero notice period</strong>). I wanted to quickly re-share my details in case my previous message was buried in your inbox.</p>
  <p><strong>Core Stack:</strong> Python, Django REST Framework, FastAPI, PostgreSQL, Redis, Docker, AWS.</p>
  <p>My resume is attached for your review. Would love to connect if there are any current or upcoming openings on the engineering team.</p>
  <p>Best regards,<br><strong>{candidate_name}</strong><br>{phone} | <a href="mailto:{email}" style="color: #2563eb;">{email}</a><br><a href="{linkedin}" style="color: #2563eb;">LinkedIn Profile</a></p>
</div>`,
    },
    {
      step: 3,
      name: "Touch 3: Engineering Value Add & Benchmarks",
      delayDays: 4, // 4 days after step 2 (Day 8 total)
      subject: "Re: {previous_subject}",
      plainText: `Hi {name},

Sharing a quick update — I recently benchmarked high-throughput async pipelines in FastAPI and PostgreSQL indexing strategies that cut query latency by 40% in production systems.

If your team at {company} is scaling backend services or exploring data engineering talent, I would be thrilled to share practical solutions and contribute immediately.

Happy to jump on a brief 10-minute introductory call whenever convenient.

Best regards,
{candidate_name}
{phone} | {email}`,
      html: `<div style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.6; color: #1f2937; max-width: 600px;">
  <p>Hi {name},</p>
  <p>Sharing a quick update — I recently benchmarked high-throughput async pipelines in FastAPI and PostgreSQL query optimizations that cut query latency by <strong>40% in production systems</strong>.</p>
  <p>If your team at <strong>{company}</strong> is scaling backend services or exploring data engineering talent, I would be thrilled to share practical solutions and contribute immediately.</p>
  <p>Happy to jump on a brief 10-minute introductory call whenever convenient.</p>
  <p>Best regards,<br><strong>{candidate_name}</strong><br>{phone} | <a href="mailto:{email}" style="color: #2563eb;">{email}</a></p>
</div>`,
    },
    {
      step: 4,
      name: "Touch 4: Graceful Closing & Permission to Keep on File",
      delayDays: 6, // 6 days after step 3 (Day 14 total)
      subject: "Re: {previous_subject}",
      plainText: `Hi {name},

Following up one final time regarding backend roles at {company}.

If the timing isn't right or there are no current openings matching my profile, no problem at all! Please feel free to keep my resume on file for future opportunities.

Thank you again for your time and consideration.

Best regards,
{candidate_name}
{phone} | {email}`,
      html: `<div style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.6; color: #1f2937; max-width: 600px;">
  <p>Hi {name},</p>
  <p>Following up one final time regarding backend engineering roles at <strong>{company}</strong>.</p>
  <p>If the timing isn't right or there are no current openings matching my profile, no problem at all! Please feel free to keep my resume on file for future opportunities.</p>
  <p>Thank you again for your time and consideration.</p>
  <p>Best regards,<br><strong>{candidate_name}</strong><br>{phone} | <a href="mailto:{email}" style="color: #2563eb;">{email}</a></p>
</div>`,
    },
  ],
};

/**
 * Load Drip sequences configuration
 */
function loadDripConfig() {
  const current = safeReadJsonSync(DRIP_FILE, null);
  if (!current) {
    atomicWriteJsonSync(DRIP_FILE, DEFAULT_DRIP_CONFIG);
    return JSON.parse(JSON.stringify(DEFAULT_DRIP_CONFIG));
  }
  return {
    ...DEFAULT_DRIP_CONFIG,
    ...current,
    steps: Array.isArray(current.steps) && current.steps.length ? current.steps : DEFAULT_DRIP_CONFIG.steps,
  };
}

/**
 * Save Drip configuration
 */
function saveDripConfig(updates = {}) {
  const current = loadDripConfig();
  const merged = { ...current, ...updates };
  atomicWriteJsonSync(DRIP_FILE, merged);
  return merged;
}

/**
 * Get the next step configuration for a given current step index
 */
function getStepConfig(nextStepNumber) {
  const config = loadDripConfig();
  return config.steps.find((s) => s.step === nextStepNumber) || null;
}

/**
 * Calculate ISO date for next followup
 */
function calculateNextFollowupDate(delayDays = 4, baseDate = new Date()) {
  const target = new Date(baseDate.getTime() + delayDays * 86400000);
  return target.toISOString().split("T")[0];
}

/**
 * Format a drip email template with candidate and lead metadata
 */
function formatDripEmail(stepConfig, job, candidate = {}) {
  const company = (job.company && job.company !== "Your Company" && job.company !== "Target Company") ? job.company : "your team";
  const name = job.contactName || job.recruiterName || "there";
  const candidateName = candidate.name || "Milin Chaware";
  const phone = candidate.phone || "+91 7620369988";
  const email = candidate.email || "milinchaware@gmail.com";
  const linkedin = candidate.linkedin || "https://www.linkedin.com/in/milin-chaware-9a1b4b1a7/";
  const previousSubject = job.subject || "Python Backend Developer Application";

  const cleanPrev = previousSubject.replace(/^Re:\s*/i, "");

  const replacer = (str) => {
    if (!str) return "";
    return str
      .replace(/\{company\}/gi, company)
      .replace(/\{name\}/gi, name)
      .replace(/\{candidate_name\}/gi, candidateName)
      .replace(/\{phone\}/gi, phone)
      .replace(/\{email\}/gi, email)
      .replace(/\{linkedin\}/gi, linkedin)
      .replace(/\{previous_subject\}/gi, cleanPrev)
      .replace(/\{role\}/gi, job.title || "Python Backend Developer");
  };

  return {
    subject: replacer(stepConfig.subject),
    text: replacer(stepConfig.plainText),
    html: replacer(stepConfig.html),
  };
}

/**
 * Get upcoming drip follow-ups from the jobs list
 */
function getUpcomingDripQueue(jobs = []) {
  const config = loadDripConfig();
  const today = new Date().toISOString().split("T")[0];
  const now = Date.now();

  const queue = [];
  for (const job of jobs) {
    if (!job || !job.email) continue;

    // Check if stopped or replied
    if (job.sequenceStopped) continue;
    if (job.status === "replied" || job.status === "interview" || job.status === "offer" || job.status === "rejected") {
      continue;
    }

    const currentStep = job.sequenceStep || 1;
    const nextStep = currentStep + 1;
    const stepConfig = getStepConfig(nextStep);
    if (!stepConfig) continue; // sequence completed

    const dueDate = job.nextFollowupDue || today;
    const dueTime = new Date(dueDate).getTime();
    const diffDays = Math.ceil((dueTime - now) / 86400000);

    let urgency = "UPCOMING";
    if (dueDate <= today) urgency = "DUE_NOW";
    else if (diffDays <= 2) urgency = "SOON";

    queue.push({
      jobId: job.id,
      email: job.email,
      company: job.company || "Company",
      role: job.title || "Developer",
      currentStep,
      nextStep,
      stepName: stepConfig.name,
      dueDate,
      diffDays,
      urgency,
      status: job.status,
      dateSent: job.dateSent,
    });
  }

  // Sort: DUE_NOW first, then by dueDate ascending
  queue.sort((a, b) => {
    if (a.urgency === "DUE_NOW" && b.urgency !== "DUE_NOW") return -1;
    if (b.urgency === "DUE_NOW" && a.urgency !== "DUE_NOW") return 1;
    return a.dueDate.localeCompare(b.dueDate);
  });

  return {
    enabled: config.enabled,
    totalScheduled: queue.length,
    dueNowCount: queue.filter((q) => q.urgency === "DUE_NOW").length,
    queue,
  };
}

module.exports = {
  loadDripConfig,
  saveDripConfig,
  getStepConfig,
  calculateNextFollowupDate,
  formatDripEmail,
  getUpcomingDripQueue,
};
