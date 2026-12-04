/**
 * ResumeAuto Engine — Zero-Duplicate Protection Shield (शून्य डुप्लिकेट सुरक्षा)
 * Guarantees that no email address is EVER contacted more than once for cold outreach.
 *
 * Core Guarantees:
 *  1. Unified Persistent Index combining sent_log.txt + jobs.json + in-memory locks.
 *  2. O(1) Pre-Flight Interceptor in sendOne(): impossible to send duplicate outreach.
 *  3. Automatic cleanup & deduplication of sent_log.txt on startup.
 *  4. Strict multi-file deduplication in queue loading.
 *  5. Hard protection against Autopilot re-send loops.
 */

const fs = require("fs");
const path = require("path");
const { safeReadJsonSync, atomicWriteJsonSync } = require("./storage");
const { normalizeEmail } = require("./safetyEngine");

const SENT_LOG_FILE = path.resolve("./sent_log.txt");
const JOBS_FILE = path.resolve("./jobs.json");

// In-memory hot lookup table
const _contactedRegistry = new Map();
let _initialized = false;

/**
 * Clean and normalize an email key
 */
function cleanKey(raw) {
  return normalizeEmail(raw);
}

/**
 * Initialize the Zero-Duplicate Shield by indexing all historical sent emails
 */
function initDuplicateShield() {
  _contactedRegistry.clear();

  // 1. Index from sent_log.txt
  if (fs.existsSync(SENT_LOG_FILE)) {
    try {
      const raw = fs.readFileSync(SENT_LOG_FILE, "utf8");
      const lines = raw.split("\n");
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const parts = trimmed.split("|");
        const norm = cleanKey(parts[0]);
        if (!norm) continue;

        const date = (parts.length >= 2 && parts[1]) ? parts[1].trim() : "earlier";
        const hour = (parts.length >= 3 && parts[2]) ? parseInt(parts[2].trim(), 10) : null;

        if (!_contactedRegistry.has(norm)) {
          _contactedRegistry.set(norm, {
            email: norm,
            date,
            hour,
            source: "sent_log.txt",
            status: "sent",
          });
        }
      }
    } catch (err) {
      console.error("[ZeroDuplicateShield] Error loading sent_log.txt:", err.message);
    }
  }

  // 2. Index from jobs.json (Outreach tracking & ATS records)
  if (fs.existsSync(JOBS_FILE)) {
    try {
      const jobs = safeReadJsonSync(JOBS_FILE, []);
      if (Array.isArray(jobs)) {
        for (const job of jobs) {
          if (!job || !job.email) continue;
          const norm = cleanKey(job.email);
          if (!norm) continue;

          const activeStatuses = ["sent", "viewed", "replied", "interview", "offer", "rejected"];
          if (activeStatuses.includes(job.status)) {
            if (!_contactedRegistry.has(norm)) {
              _contactedRegistry.set(norm, {
                email: norm,
                date: job.dateSent || "prior_job",
                company: job.company || "Direct",
                source: "jobs.json",
                status: job.status,
              });
            }
          }
        }
      }
    } catch (err) {
      console.error("[ZeroDuplicateShield] Error loading jobs.json:", err.message);
    }
  }

  _initialized = true;
  return {
    totalProtectedRecipients: _contactedRegistry.size,
  };
}

/**
 * Check if an email address has EVER been contacted
 */
function isDuplicateEmail(rawEmail) {
  if (!_initialized) initDuplicateShield();
  const norm = cleanKey(rawEmail);
  if (!norm) return false;
  return _contactedRegistry.has(norm);
}

/**
 * Get historical contact details for an email
 */
function getDuplicateDetails(rawEmail) {
  if (!_initialized) initDuplicateShield();
  const norm = cleanKey(rawEmail);
  if (!norm) return null;
  return _contactedRegistry.get(norm) || null;
}

/**
 * Record a newly sent outreach email atomically
 */
function registerSentEmail(rawEmail, metadata = {}) {
  if (!_initialized) initDuplicateShield();
  const norm = cleanKey(rawEmail);
  if (!norm) return false;

  const now = new Date();
  const today = metadata.date || now.toISOString().split("T")[0];
  const hour = metadata.hour !== undefined ? metadata.hour : now.getHours();
  const company = metadata.company || "";

  // If already registered in memory, do not duplicate
  const isNew = !_contactedRegistry.has(norm);
  if (isNew) {
    _contactedRegistry.set(norm, {
      email: norm,
      date: today,
      hour,
      company,
      source: "live_outreach",
      status: "sent",
    });

    // Append to sent_log.txt
    try {
      fs.appendFileSync(SENT_LOG_FILE, `${norm}|${today}|${hour}\n`);
    } catch (e) {
      console.error("[ZeroDuplicateShield] Failed to append to sent_log.txt:", e.message);
    }
  }

  return true;
}

/**
 * Deduplicate sent_log.txt on disk, removing all redundant duplicate lines
 */
function deduplicateSentLog() {
  if (!fs.existsSync(SENT_LOG_FILE)) {
    return { beforeCount: 0, afterCount: 0, duplicatesRemoved: 0 };
  }

  try {
    const raw = fs.readFileSync(SENT_LOG_FILE, "utf8");
    const lines = raw.split("\n").filter((l) => l.trim().length > 0);
    const beforeCount = lines.length;

    const uniqueMap = new Map();
    for (const line of lines) {
      const parts = line.split("|");
      const norm = cleanKey(parts[0]);
      if (!norm) continue;

      const date = (parts.length >= 2 && parts[1]) ? parts[1].trim() : "earlier";
      const hour = (parts.length >= 3 && parts[2]) ? parts[2].trim() : "0";

      // Keep earliest record
      if (!uniqueMap.has(norm)) {
        uniqueMap.set(norm, `${norm}|${date}|${hour}`);
      }
    }

    const cleanLines = Array.from(uniqueMap.values());
    const afterCount = cleanLines.length;
    const duplicatesRemoved = beforeCount - afterCount;

    // Atomically write clean sent_log
    const tempFile = `${SENT_LOG_FILE}.clean.tmp`;
    fs.writeFileSync(tempFile, cleanLines.join("\n") + "\n", "utf8");
    fs.renameSync(tempFile, SENT_LOG_FILE);

    // Refresh memory
    initDuplicateShield();

    return { beforeCount, afterCount, duplicatesRemoved };
  } catch (err) {
    console.error("[ZeroDuplicateShield] Failed to deduplicate sent_log.txt:", err.message);
    return { error: err.message };
  }
}

/**
 * Filter an array of items and strip out all already-contacted emails
 */
function filterOutDuplicates(rawItems = []) {
  if (!_initialized) initDuplicateShield();
  const eligible = [];
  const duplicates = [];
  const seenInBatch = new Set();

  for (const item of rawItems) {
    const emailStr = typeof item === "string" ? item : (item && item.email ? item.email : "");
    const norm = cleanKey(emailStr);
    if (!norm) continue;

    // Check duplicate in same batch
    if (seenInBatch.has(norm)) {
      duplicates.push({
        email: norm,
        reason: "Duplicate entry inside input batch",
        company: typeof item === "object" ? item.company : "",
      });
      continue;
    }
    seenInBatch.add(norm);

    // Check against permanent historical registry
    if (isDuplicateEmail(norm)) {
      const details = getDuplicateDetails(norm);
      duplicates.push({
        email: norm,
        reason: `Already contacted on ${details.date || "prior campaign"} (${details.company || "Direct"})`,
        lastContactedDate: details.date,
        company: typeof item === "object" ? item.company : (details.company || ""),
      });
      continue;
    }

    eligible.push(item);
  }

  return { eligible, duplicates };
}

/**
 * Get current stats of the Zero-Duplicate Shield
 */
function getDuplicateShieldStats() {
  if (!_initialized) initDuplicateShield();
  return {
    shieldActive: true,
    totalProtectedRecipients: _contactedRegistry.size,
    mode: "STRICT_ZERO_DUPLICATE",
  };
}

module.exports = {
  initDuplicateShield,
  isDuplicateEmail,
  getDuplicateDetails,
  registerSentEmail,
  deduplicateSentLog,
  filterOutDuplicates,
  getDuplicateShieldStats,
};
