/**
 * ResumeAuto Engine — Multi-Campaign Scheduling Queue with Priority
 * Manages campaign queue with priority-based scheduling, status tracking,
 * and persistent storage via campaigns_queue.json.
 */

const path = require("path");
const { safeReadJsonSync, atomicWriteJsonSync } = require("./storage");

const CAMPAIGNS_FILE = path.resolve("./campaigns_queue.json");

/**
 * Generate a unique campaign ID.
 */
function generateId() {
  return `camp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Load all campaigns from disk.
 * @returns {Array} List of campaign objects.
 */
function loadCampaigns() {
  const data = safeReadJsonSync(CAMPAIGNS_FILE, []);
  return Array.isArray(data) ? data : [];
}

/**
 * Save the full campaign list to disk atomically.
 * @param {Array} list - Campaign objects to persist.
 */
function saveCampaigns(list) {
  atomicWriteJsonSync(CAMPAIGNS_FILE, list);
}

/**
 * Add a new campaign to the scheduling queue.
 *
 * @param {Object} opts
 * @param {string} opts.name - Campaign display name.
 * @param {string} opts.emailFile - Path to the email list file.
 * @param {string} opts.template - Template name or ID to use.
 * @param {string|Date} opts.scheduledTime - ISO 8601 string or Date for when the campaign should start.
 * @param {number} [opts.priority=3] - Priority level 1 (highest) to 5 (lowest).
 * @returns {Object} The newly created campaign object.
 */
function addCampaign({ name, emailFile, template, scheduledTime, priority = 3 }) {
  if (!name || !emailFile || !template) {
    throw new Error("Campaign requires name, emailFile, and template");
  }

  const p = Math.max(1, Math.min(5, Math.round(Number(priority) || 3)));

  const campaign = {
    id: generateId(),
    name,
    emailFile,
    template,
    scheduledTime: new Date(scheduledTime || Date.now()).toISOString(),
    priority: p,
    status: "queued",
    targetCount: 0,
    sentCount: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // Try to count target emails
  try {
    const fs = require("fs");
    const resolved = path.resolve(emailFile);
    if (fs.existsSync(resolved)) {
      const content = fs.readFileSync(resolved, "utf8").trim();
      campaign.targetCount = content ? content.split("\n").filter(Boolean).length : 0;
    }
  } catch (_) {
    // Leave targetCount as 0 if we can't read
  }

  const campaigns = loadCampaigns();
  campaigns.push(campaign);
  saveCampaigns(campaigns);
  return campaign;
}

/**
 * Remove a campaign from the queue by ID.
 * @param {string} id - The campaign ID to remove.
 * @returns {boolean} True if a campaign was removed, false if not found.
 */
function removeCampaign(id) {
  const campaigns = loadCampaigns();
  const index = campaigns.findIndex((c) => c.id === id);
  if (index === -1) return false;

  campaigns.splice(index, 1);
  saveCampaigns(campaigns);
  return true;
}

/**
 * Get the next campaign to execute: highest priority (lowest number) among
 * queued campaigns whose scheduledTime has passed.
 *
 * @returns {Object|null} The next campaign to run, or null if none are ready.
 */
function getNextCampaign() {
  const now = Date.now();
  const campaigns = loadCampaigns();

  const ready = campaigns.filter(
    (c) => c.status === "queued" && new Date(c.scheduledTime).getTime() <= now
  );

  if (ready.length === 0) return null;

  // Sort by priority ascending (1 = highest), then by scheduledTime ascending (oldest first)
  ready.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return new Date(a.scheduledTime).getTime() - new Date(b.scheduledTime).getTime();
  });

  return ready[0];
}

/**
 * Update a campaign's status and optionally its sentCount.
 *
 * @param {string} id - Campaign ID.
 * @param {string} status - New status: queued|running|paused|completed.
 * @param {number} [sentCount] - Updated sent count (optional).
 * @returns {Object|null} The updated campaign, or null if not found.
 */
function updateCampaignStatus(id, status, sentCount) {
  const validStatuses = ["queued", "running", "paused", "completed"];
  if (!validStatuses.includes(status)) {
    throw new Error(`Invalid status "${status}". Must be one of: ${validStatuses.join(", ")}`);
  }

  const campaigns = loadCampaigns();
  const campaign = campaigns.find((c) => c.id === id);
  if (!campaign) return null;

  campaign.status = status;
  if (typeof sentCount === "number" && sentCount >= 0) {
    campaign.sentCount = sentCount;
  }
  campaign.updatedAt = new Date().toISOString();

  saveCampaigns(campaigns);
  return campaign;
}

/**
 * Get aggregate statistics for all campaigns.
 *
 * @returns {Object} Campaign overview with counts by status, totals, and list.
 */
function getCampaignStats() {
  const campaigns = loadCampaigns();

  const byStatus = { queued: 0, running: 0, paused: 0, completed: 0 };
  let totalTargets = 0;
  let totalSent = 0;

  for (const c of campaigns) {
    if (byStatus.hasOwnProperty(c.status)) {
      byStatus[c.status]++;
    }
    totalTargets += c.targetCount || 0;
    totalSent += c.sentCount || 0;
  }

  return {
    totalCampaigns: campaigns.length,
    byStatus,
    totalTargets,
    totalSent,
    overallProgress: totalTargets > 0 ? Math.round((totalSent / totalTargets) * 100) : 0,
    campaigns: campaigns.map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      priority: c.priority,
      scheduledTime: c.scheduledTime,
      progress: c.targetCount > 0
        ? `${c.sentCount}/${c.targetCount} (${Math.round((c.sentCount / c.targetCount) * 100)}%)`
        : `${c.sentCount}/0`,
    })),
  };
}

module.exports = {
  loadCampaigns,
  saveCampaigns,
  addCampaign,
  removeCampaign,
  getNextCampaign,
  updateCampaignStatus,
  getCampaignStats,
};
