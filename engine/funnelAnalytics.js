/**
 * ResumeAuto Engine — Funnel Analytics
 * Visual funnel analytics tracking: Sent > Opened > Clicked > Replied > Interview > Offer > Hired.
 * Persistent storage via funnel_data.json.
 */

const path = require("path");
const { safeReadJsonSync, atomicWriteJsonSync } = require("./storage");

const FUNNEL_DATA_FILE = path.resolve("./funnel_data.json");

/**
 * Ordered funnel stages from top to bottom.
 */
const FUNNEL_STAGES = [
  "sent",
  "opened",
  "clicked",
  "replied",
  "interview",
  "offer",
  "hired",
];

/**
 * Default empty funnel data structure.
 */
function defaultFunnelData() {
  return {
    leads: {},    // { email: { currentStage, history: [{stage, timestamp, metadata}] } }
    events: [],   // flat list of all events for trend analysis
  };
}

/**
 * Load funnel data from disk.
 * @returns {Object} Funnel data object with leads and events.
 */
function loadFunnelData() {
  const data = safeReadJsonSync(FUNNEL_DATA_FILE, null);
  if (data && typeof data === "object" && data.leads) {
    return data;
  }
  return defaultFunnelData();
}

/**
 * Save funnel data to disk atomically.
 * @param {Object} data - The funnel data to persist.
 */
function saveFunnelData(data) {
  atomicWriteJsonSync(FUNNEL_DATA_FILE, data);
}

/**
 * Get the numeric index of a funnel stage.
 * @param {string} stage
 * @returns {number} Index, or -1 if invalid.
 */
function stageIndex(stage) {
  return FUNNEL_STAGES.indexOf(stage);
}

/**
 * Record a funnel event for a lead (email).
 *
 * @param {string} email - The lead's email address.
 * @param {string} stage - The funnel stage reached.
 * @param {Object} [metadata={}] - Additional metadata (e.g. { jobTitle, company }).
 * @returns {Object} The recorded event.
 */
function recordFunnelEvent(email, stage, metadata = {}) {
  if (!email || typeof email !== "string") {
    throw new Error("email is required");
  }

  const normalizedStage = String(stage).toLowerCase().trim();
  if (!FUNNEL_STAGES.includes(normalizedStage)) {
    throw new Error(
      `Invalid funnel stage "${stage}". Must be one of: ${FUNNEL_STAGES.join(", ")}`
    );
  }

  const data = loadFunnelData();
  const normalizedEmail = email.toLowerCase().trim();

  // Initialize lead if not tracked yet
  if (!data.leads[normalizedEmail]) {
    data.leads[normalizedEmail] = {
      currentStage: normalizedStage,
      history: [],
    };
  }

  const lead = data.leads[normalizedEmail];

  // Update current stage if the new stage is further in the funnel
  const currentIdx = stageIndex(lead.currentStage);
  const newIdx = stageIndex(normalizedStage);
  if (newIdx > currentIdx) {
    lead.currentStage = normalizedStage;
  }

  const event = {
    email: normalizedEmail,
    stage: normalizedStage,
    timestamp: new Date().toISOString(),
    metadata,
  };

  lead.history.push({
    stage: normalizedStage,
    timestamp: event.timestamp,
    metadata,
  });

  data.events.push(event);

  saveFunnelData(data);
  return event;
}

/**
 * Get aggregate funnel statistics.
 *
 * @returns {Object} { stages: [{name, count, percentage, dropoff}], conversionRate }
 */
function getFunnelStats() {
  const data = loadFunnelData();
  const leadList = Object.values(data.leads);
  const totalLeads = leadList.length;

  // Count how many leads have reached at least each stage
  const stageCounts = FUNNEL_STAGES.map((stage) => {
    const idx = stageIndex(stage);
    const count = leadList.filter((lead) => stageIndex(lead.currentStage) >= idx).length;
    return { name: stage, count };
  });

  // Build stats with percentage and dropoff
  const stages = stageCounts.map((s, i) => {
    const percentage = totalLeads > 0 ? +((s.count / totalLeads) * 100).toFixed(1) : 0;
    const prevCount = i === 0 ? totalLeads : stageCounts[i - 1].count;
    const dropoff =
      prevCount > 0 ? +(((prevCount - s.count) / prevCount) * 100).toFixed(1) : 0;

    return {
      name: s.name,
      count: s.count,
      percentage,
      dropoff,
    };
  });

  // Overall conversion rate: first stage → last stage
  const firstCount = stageCounts[0] ? stageCounts[0].count : 0;
  const lastCount = stageCounts[stageCounts.length - 1]
    ? stageCounts[stageCounts.length - 1].count
    : 0;
  const conversionRate =
    firstCount > 0 ? +((lastCount / firstCount) * 100).toFixed(2) : 0;

  return { stages, conversionRate };
}

/**
 * Get all leads currently at a specific funnel stage.
 *
 * @param {string} stage - The stage to query.
 * @returns {Array<Object>} List of leads at that stage.
 */
function getLeadsByStage(stage) {
  const normalizedStage = String(stage).toLowerCase().trim();
  if (!FUNNEL_STAGES.includes(normalizedStage)) {
    throw new Error(
      `Invalid funnel stage "${stage}". Must be one of: ${FUNNEL_STAGES.join(", ")}`
    );
  }

  const data = loadFunnelData();
  const results = [];

  for (const [email, lead] of Object.entries(data.leads)) {
    if (lead.currentStage === normalizedStage) {
      const lastEvent = lead.history[lead.history.length - 1];
      results.push({
        email,
        currentStage: lead.currentStage,
        lastUpdated: lastEvent ? lastEvent.timestamp : null,
        metadata: lastEvent ? lastEvent.metadata : {},
        stagesCompleted: lead.history.map((h) => h.stage),
      });
    }
  }

  return results;
}

/**
 * Promote a lead forward to a new funnel stage.
 *
 * @param {string} email - The lead's email.
 * @param {string} newStage - The stage to promote to.
 * @returns {Object|null} Updated lead info, or null if lead not found.
 */
function promoteLeadToStage(email, newStage) {
  const normalizedStage = String(newStage).toLowerCase().trim();
  if (!FUNNEL_STAGES.includes(normalizedStage)) {
    throw new Error(
      `Invalid funnel stage "${newStage}". Must be one of: ${FUNNEL_STAGES.join(", ")}`
    );
  }

  const normalizedEmail = email.toLowerCase().trim();
  const data = loadFunnelData();

  if (!data.leads[normalizedEmail]) {
    return null;
  }

  const lead = data.leads[normalizedEmail];
  const currentIdx = stageIndex(lead.currentStage);
  const newIdx = stageIndex(normalizedStage);

  if (newIdx <= currentIdx) {
    // Cannot move backward; return current state
    return {
      email: normalizedEmail,
      currentStage: lead.currentStage,
      message: `Lead is already at "${lead.currentStage}" (stage ${currentIdx + 1}/${FUNNEL_STAGES.length}). Cannot move to "${normalizedStage}" (stage ${newIdx + 1}).`,
    };
  }

  // Record the promotion event
  const event = {
    email: normalizedEmail,
    stage: normalizedStage,
    timestamp: new Date().toISOString(),
    metadata: { promotedFrom: lead.currentStage },
  };

  lead.currentStage = normalizedStage;
  lead.history.push({
    stage: normalizedStage,
    timestamp: event.timestamp,
    metadata: event.metadata,
  });

  data.events.push(event);
  saveFunnelData(data);

  return {
    email: normalizedEmail,
    previousStage: event.metadata.promotedFrom,
    currentStage: normalizedStage,
    timestamp: event.timestamp,
  };
}

/**
 * Get daily funnel trend data for the last N days.
 *
 * @param {number} [days=30] - Number of days to look back.
 * @returns {Array<Object>} Daily data: [{ date, stages: {sent: N, opened: N, ...} }]
 */
function getFunnelTrend(days = 30) {
  const data = loadFunnelData();
  const now = new Date();
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffStr = cutoff.toISOString();

  // Filter events within the date range
  const recentEvents = data.events.filter((e) => e.timestamp >= cutoffStr);

  // Build a map of date → stage → count
  const trendMap = {};

  for (const e of recentEvents) {
    const date = e.timestamp.slice(0, 10); // YYYY-MM-DD
    if (!trendMap[date]) {
      trendMap[date] = {};
      for (const s of FUNNEL_STAGES) trendMap[date][s] = 0;
    }
    if (FUNNEL_STAGES.includes(e.stage)) {
      trendMap[date][e.stage]++;
    }
  }

  // Fill in missing dates with zeros
  const result = [];
  const cursor = new Date(cutoff);
  cursor.setHours(0, 0, 0, 0);

  while (cursor <= now) {
    const dateStr = cursor.toISOString().slice(0, 10);
    const stages = {};
    for (const s of FUNNEL_STAGES) {
      stages[s] = trendMap[dateStr] ? trendMap[dateStr][s] || 0 : 0;
    }
    result.push({ date: dateStr, stages });
    cursor.setDate(cursor.getDate() + 1);
  }

  return result;
}

module.exports = {
  FUNNEL_STAGES,
  loadFunnelData,
  saveFunnelData,
  recordFunnelEvent,
  getFunnelStats,
  getLeadsByStage,
  promoteLeadToStage,
  getFunnelTrend,
};
