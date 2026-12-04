/**
 * ResumeAuto Engine — Send-Time Optimizer
 * Determines the best time to send emails based on historical open/reply data.
 */

const path = require("path");
const { safeReadJsonSync, atomicWriteJsonSync } = require("./storage");

// ── Timezone offsets (UTC hours) ────────────────────────────────────────────
const TIMEZONE_OFFSETS = {
  // India
  "Asia/Kolkata": 5.5,
  IST: 5.5,
  // United States
  "America/New_York": -5,
  EST: -5,
  EDT: -4,
  "America/Chicago": -6,
  CST: -6,
  CDT: -5,
  "America/Denver": -7,
  MST: -7,
  MDT: -6,
  "America/Los_Angeles": -8,
  PST: -8,
  PDT: -7,
  // United Kingdom
  "Europe/London": 0,
  GMT: 0,
  BST: 1,
  // Europe
  "Europe/Berlin": 1,
  CET: 1,
  CEST: 2,
  "Europe/Paris": 1,
  "Europe/Amsterdam": 1,
};

const EVENTS_FILE = path.join(__dirname, "..", "data", "send_events.json");

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// ── Default heuristic (Tue-Thu, 9-11 AM local) ─────────────────────────────
const DEFAULT_OPTIMAL = { hour: 10, day: "Tue", confidence: 40 };
const GOOD_DAYS = new Set(["Tue", "Wed", "Thu"]);
const GOOD_HOURS_START = 9;
const GOOD_HOURS_END = 11;

// ── Persistence helpers ─────────────────────────────────────────────────────

function _loadEvents() {
  return safeReadJsonSync(EVENTS_FILE, { sends: [], opens: [], replies: [] });
}

function _saveEvents(data) {
  atomicWriteJsonSync(EVENTS_FILE, data);
}

// ── Event recording ─────────────────────────────────────────────────────────

/**
 * Record that an email was sent.
 * @param {string} email    - Recipient address.
 * @param {string} timezone - Recipient's timezone key.
 */
function recordSendEvent(email, timezone) {
  const events = _loadEvents();
  events.sends.push({
    email,
    timezone,
    timestamp: new Date().toISOString(),
  });
  _saveEvents(events);
}

/**
 * Record that an email was opened.
 * @param {string} email    - Recipient address.
 * @param {string} timezone - Recipient's timezone key.
 */
function recordOpenEvent(email, timezone) {
  const events = _loadEvents();
  events.opens.push({
    email,
    timezone,
    timestamp: new Date().toISOString(),
  });
  _saveEvents(events);
}

/**
 * Record that a reply was received.
 * @param {string} email    - Replying address.
 * @param {string} timezone - Replying party's timezone key.
 */
function recordReplyEvent(email, timezone) {
  const events = _loadEvents();
  events.replies.push({
    email,
    timezone,
    timestamp: new Date().toISOString(),
  });
  _saveEvents(events);
}

// ── Analysis ────────────────────────────────────────────────────────────────

/**
 * Convert a UTC timestamp to local hour (0-23) given a timezone offset.
 */
function _utcToLocalHour(isoString, offsetHours) {
  const d = new Date(isoString);
  const utcHour = d.getUTCHours() + d.getUTCMinutes() / 60;
  const local = (utcHour + offsetHours + 24) % 24;
  return Math.floor(local);
}

/**
 * Convert a UTC timestamp to local day name given a timezone offset.
 */
function _utcToLocalDay(isoString, offsetHours) {
  const d = new Date(isoString);
  // Shift by offset in milliseconds
  const shifted = new Date(d.getTime() + offsetHours * 3600 * 1000);
  return DAY_NAMES[shifted.getUTCDay()];
}

/**
 * Get the optimal send time for a given timezone based on historical data.
 * Falls back to default heuristic (Tue-Thu, 9-11 AM) when insufficient data.
 *
 * @param {string} timezone - Key in TIMEZONE_OFFSETS.
 * @returns {{ hour: number, day: string, confidence: number }}
 */
function getOptimalSendTime(timezone) {
  const offset = TIMEZONE_OFFSETS[timezone];
  if (offset === undefined) {
    return { ...DEFAULT_OPTIMAL, confidence: 20 };
  }

  const events = _loadEvents();
  // Combine opens and replies as positive engagement signals
  const positiveEvents = [...events.opens, ...events.replies];

  if (positiveEvents.length < 5) {
    // Not enough data — fall back to heuristic
    return { ...DEFAULT_OPTIMAL };
  }

  // Build a score grid: dayIndex (0-6) x hour (0-23)
  const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));

  for (const evt of positiveEvents) {
    const h = _utcToLocalHour(evt.timestamp, offset);
    const d = new Date(evt.timestamp);
    const shifted = new Date(d.getTime() + offset * 3600 * 1000);
    const dayIdx = shifted.getUTCDay();
    grid[dayIdx][h]++;
  }

  // Find the cell with the highest engagement count
  let bestDay = 2; // default Tue
  let bestHour = 10;
  let bestCount = 0;

  for (let d = 0; d < 7; d++) {
    for (let h = 0; h < 24; h++) {
      if (grid[d][h] > bestCount) {
        bestCount = grid[d][h];
        bestDay = d;
        bestHour = h;
      }
    }
  }

  // Confidence scales with how many data points support the top cell
  const confidence = Math.min(50 + bestCount * 10, 100);

  return {
    hour: bestHour,
    day: DAY_NAMES[bestDay],
    confidence,
  };
}

// ── Heatmap for dashboard ───────────────────────────────────────────────────

/**
 * Return a 7×24 engagement grid for visualisation.
 * Each cell is the number of positive events (opens + replies) in that slot.
 *
 * @returns {{ days: string[], hours: number[], grid: number[][] }}
 */
function getHeatmapData() {
  const events = _loadEvents();
  const positiveEvents = [...events.opens, ...events.replies];

  // Use UTC when no timezone is specified
  const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));

  for (const evt of positiveEvents) {
    const d = new Date(evt.timestamp);
    // If the event carries a known timezone, shift; otherwise use UTC
    const offset = TIMEZONE_OFFSETS[evt.timezone] || 0;
    const shifted = new Date(d.getTime() + offset * 3600 * 1000);
    const dayIdx = shifted.getUTCDay();
    const hour = shifted.getUTCHours();
    grid[dayIdx][hour]++;
  }

  return {
    days: DAY_NAMES,
    hours: Array.from({ length: 24 }, (_, i) => i),
    grid,
  };
}

// ── Real-time gate ──────────────────────────────────────────────────────────

/**
 * Should an email be sent right now for the given timezone?
 * Returns true if the current local time falls within a good window.
 *
 * @param {string} timezone - Key in TIMEZONE_OFFSETS.
 * @returns {boolean}
 */
function shouldSendNow(timezone) {
  const offset = TIMEZONE_OFFSETS[timezone];
  if (offset === undefined) return true; // unknown tz — don't block

  const now = new Date();
  const shifted = new Date(now.getTime() + offset * 3600 * 1000);
  const localHour = shifted.getUTCHours();
  const localDay = DAY_NAMES[shifted.getUTCDay()];

  // First check learned optimal if enough data
  const optimal = getOptimalSendTime(timezone);
  if (optimal.confidence >= 60) {
    // Allow a ±1 hour window around the learned optimal hour on the optimal day
    if (
      localDay === optimal.day &&
      localHour >= optimal.hour - 1 &&
      localHour <= optimal.hour + 1
    ) {
      return true;
    }
  }

  // Fallback: default heuristic window
  return GOOD_DAYS.has(localDay) && localHour >= GOOD_HOURS_START && localHour <= GOOD_HOURS_END;
}

// ── Exports ─────────────────────────────────────────────────────────────────
module.exports = {
  TIMEZONE_OFFSETS,
  recordSendEvent,
  recordOpenEvent,
  recordReplyEvent,
  getOptimalSendTime,
  getHeatmapData,
  shouldSendNow,
};
