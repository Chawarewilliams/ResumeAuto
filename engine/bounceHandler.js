/**
 * ResumeAuto Engine — SMTP Bounce Handler & Auto-Cleaner
 * Parses SMTP bounce codes, tracks bounces, and removes hard-bounced emails.
 */

const fs = require("fs");
const path = require("path");
const { safeReadJsonSync, atomicWriteJsonSync } = require("./storage");

// ── Bounce code classification map ──────────────────────────────────────────
const BOUNCE_CODES = {
  550: { type: "hard_bounce", reason: "Mailbox not found" },
  551: { type: "hard_bounce", reason: "User not local" },
  552: { type: "soft_bounce", reason: "Mailbox full" },
  553: { type: "hard_bounce", reason: "Invalid mailbox name" },
  554: { type: "hard_bounce", reason: "Transaction failed" },
  421: { type: "soft_bounce", reason: "Service unavailable" },
  450: { type: "soft_bounce", reason: "Mailbox busy" },
  451: { type: "soft_bounce", reason: "Local processing error" },
  452: { type: "soft_bounce", reason: "Insufficient storage" },
};

const MAX_SOFT_RETRIES = 3;
const BOUNCES_FILE = path.join(__dirname, "..", "data", "bounces.json");

// ── Core classification ─────────────────────────────────────────────────────

/**
 * Classify an SMTP bounce by its code and optional diagnostic message.
 * @param {number|string} smtpCode - The SMTP status code (e.g. 550).
 * @param {string}        [message] - Optional SMTP diagnostic text.
 * @returns {{ type: string, code: number, reason: string, action: string }}
 */
function classifyBounce(smtpCode, message = "") {
  const code = Number(smtpCode);
  const entry = BOUNCE_CODES[code];

  if (!entry) {
    return {
      type: "unknown",
      code,
      reason: message || "Unrecognised bounce code",
      action: "ignore",
    };
  }

  let action;
  if (entry.type === "hard_bounce") {
    action = "remove";
  } else if (entry.type === "soft_bounce") {
    action = "retry";
  } else {
    action = "ignore";
  }

  return {
    type: entry.type,
    code,
    reason: message || entry.reason,
    action,
  };
}

// ── Persistence helpers ─────────────────────────────────────────────────────

/**
 * Load the full bounces ledger from disk.
 * @returns {Object} Keyed by email address, each value is an array of bounce records.
 */
function loadBounces() {
  return safeReadJsonSync(BOUNCES_FILE, {});
}

/**
 * Persist a bounce event for an email address.
 * @param {string} email      - The email address that bounced.
 * @param {Object} bounceInfo - Output of classifyBounce().
 */
function recordBounce(email, bounceInfo) {
  const bounces = loadBounces();
  if (!bounces[email]) {
    bounces[email] = [];
  }
  bounces[email].push({
    ...bounceInfo,
    timestamp: new Date().toISOString(),
  });
  atomicWriteJsonSync(BOUNCES_FILE, bounces);
}

// ── Query helpers ───────────────────────────────────────────────────────────

/**
 * Get a Set of emails that have hard-bounced at least once.
 * @returns {Set<string>}
 */
function getHardBounces() {
  const bounces = loadBounces();
  const set = new Set();
  for (const [email, records] of Object.entries(bounces)) {
    if (records.some((r) => r.type === "hard_bounce")) {
      set.add(email);
    }
  }
  return set;
}

/**
 * Get emails that have soft-bounced, together with their retry count.
 * @returns {Array<{ email: string, retryCount: number, lastBounce: Object }>}
 */
function getSoftBounces() {
  const bounces = loadBounces();
  const results = [];
  for (const [email, records] of Object.entries(bounces)) {
    const softRecords = records.filter((r) => r.type === "soft_bounce");
    if (softRecords.length > 0) {
      results.push({
        email,
        retryCount: softRecords.length,
        lastBounce: softRecords[softRecords.length - 1],
      });
    }
  }
  return results;
}

/**
 * Should we retry sending to this email after a soft bounce?
 * Returns false if the address has hard-bounced or exceeded MAX_SOFT_RETRIES.
 * @param {string} email
 * @returns {boolean}
 */
function shouldRetryAfterBounce(email) {
  const bounces = loadBounces();
  const records = bounces[email];
  if (!records || records.length === 0) return true;

  // Never retry a hard bounce
  if (records.some((r) => r.type === "hard_bounce")) return false;

  const softCount = records.filter((r) => r.type === "soft_bounce").length;
  return softCount < MAX_SOFT_RETRIES;
}

// ── Auto-cleaner ────────────────────────────────────────────────────────────

/**
 * Remove all hard-bounced email addresses from a newline-delimited email list file.
 * @param {string} emailListFile - Path to the text file (one email per line).
 * @returns {number} Number of addresses removed.
 */
function cleanBouncedEmails(emailListFile) {
  const hardBounces = getHardBounces();
  if (hardBounces.size === 0) return 0;

  const resolved = path.resolve(emailListFile);
  if (!fs.existsSync(resolved)) return 0;

  const lines = fs.readFileSync(resolved, "utf8").split("\n");
  const cleaned = [];
  let removed = 0;

  for (const line of lines) {
    const trimmed = line.trim().toLowerCase();
    if (trimmed && hardBounces.has(trimmed)) {
      removed++;
    } else {
      cleaned.push(line);
    }
  }

  if (removed > 0) {
    // Use atomic write via storage helper (writes string, not JSON)
    const { atomicWriteFileSync } = require("./storage");
    atomicWriteFileSync(resolved, cleaned.join("\n"));
  }

  return removed;
}

// ── Stats ───────────────────────────────────────────────────────────────────

/**
 * Aggregate bounce statistics.
 * @returns {{ totalHard: number, totalSoft: number, topBounceDomains: Array<{ domain: string, count: number }> }}
 */
function getBounceStats() {
  const bounces = loadBounces();
  let totalHard = 0;
  let totalSoft = 0;
  const domainCounts = {};

  for (const [email, records] of Object.entries(bounces)) {
    const domain = email.split("@")[1] || "unknown";
    for (const r of records) {
      if (r.type === "hard_bounce") totalHard++;
      else if (r.type === "soft_bounce") totalSoft++;
    }
    domainCounts[domain] = (domainCounts[domain] || 0) + records.length;
  }

  const topBounceDomains = Object.entries(domainCounts)
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return { totalHard, totalSoft, topBounceDomains };
}

// ── Exports ─────────────────────────────────────────────────────────────────
module.exports = {
  BOUNCE_CODES,
  classifyBounce,
  recordBounce,
  loadBounces,
  getHardBounces,
  getSoftBounces,
  shouldRetryAfterBounce,
  cleanBouncedEmails,
  getBounceStats,
};
