/**
 * ResumeAuto Engine — Email Warm-up Engine
 * Gradually ramps send volume for new email accounts to build reputation
 * and avoid spam folder placement.
 *
 * Ramp schedule:
 *   Day  1-3  :   5 emails/day
 *   Day  4-7  :  15 emails/day
 *   Day  8-14 :  50 emails/day
 *   Day 15-21 : 150 emails/day
 *   Day 22+   : full limit (no cap)
 */

const path = require("path");
const { safeReadJsonSync, atomicWriteJsonSync } = require("./storage");

/** Path to the warmup state persistence file */
const WARMUP_STATE_PATH = path.join(__dirname, "..", "warmup_state.json");

/** Ramp schedule definition */
const RAMP_SCHEDULE = [
  { maxDay: 3, limit: 5, phase: "ramp" },
  { maxDay: 7, limit: 15, phase: "ramp" },
  { maxDay: 14, limit: 50, phase: "ramp" },
  { maxDay: 21, limit: 150, phase: "graduating" },
  // Day 22+: full (no limit enforced by warmup)
];

/** Default daily limit when warmup is complete */
const FULL_LIMIT = Infinity;

/**
 * Load the full warmup state from disk.
 * @returns {Object} State object keyed by email address
 */
function loadWarmupState() {
  return safeReadJsonSync(WARMUP_STATE_PATH, {});
}

/**
 * Persist the full warmup state to disk atomically.
 * @param {Object} state - State object keyed by email address
 */
function saveWarmupState(state) {
  atomicWriteJsonSync(WARMUP_STATE_PATH, state);
}

/**
 * Calculate the warmup day number for an account.
 * @param {string} startDate - ISO date string of warmup start
 * @returns {number} Day number (1-based)
 */
function _dayNumber(startDate) {
  const start = new Date(startDate);
  const now = new Date();
  // Reset both to midnight UTC for consistent day counting
  start.setUTCHours(0, 0, 0, 0);
  now.setUTCHours(0, 0, 0, 0);
  const diffMs = now.getTime() - start.getTime();
  return Math.floor(diffMs / (24 * 60 * 60 * 1000)) + 1; // 1-based
}

/**
 * Get the daily send limit and phase for a given warmup day.
 * @param {number} day - 1-based day number
 * @returns {{ limit: number, phase: string }}
 */
function _getLimitForDay(day) {
  for (const tier of RAMP_SCHEDULE) {
    if (day <= tier.maxDay) {
      return { limit: tier.limit, phase: tier.phase };
    }
  }
  return { limit: FULL_LIMIT, phase: "full" };
}

/**
 * Get today's date key (YYYY-MM-DD in UTC).
 * @returns {string}
 */
function _todayKey() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Get the maximum number of emails this account can send today.
 * Returns Infinity if the account is past warmup or not in warmup.
 *
 * @param {string} accountEmail - The email address
 * @returns {number} Max sends allowed today
 */
function getWarmupLimit(accountEmail) {
  const state = loadWarmupState();
  const acct = state[accountEmail];

  if (!acct) return FULL_LIMIT; // not in warmup

  const day = _dayNumber(acct.startDate);
  const { limit } = _getLimitForDay(day);
  return limit;
}

/**
 * Check whether an account is currently in the warmup period.
 *
 * @param {string} accountEmail - The email address
 * @returns {boolean} true if still warming up (day <= 21)
 */
function isInWarmup(accountEmail) {
  const state = loadWarmupState();
  const acct = state[accountEmail];

  if (!acct) return false;

  const day = _dayNumber(acct.startDate);
  return day <= 21;
}

/**
 * Record that one email was sent from this account during warmup.
 * Increments today's send counter.
 *
 * @param {string} accountEmail - The email address
 */
function recordWarmupSend(accountEmail) {
  const state = loadWarmupState();
  const acct = state[accountEmail];

  if (!acct) return; // not in warmup, nothing to track

  const today = _todayKey();
  if (!acct.dailySends) acct.dailySends = {};
  acct.dailySends[today] = (acct.dailySends[today] || 0) + 1;
  acct.totalSent = (acct.totalSent || 0) + 1;

  saveWarmupState(state);
}

/**
 * Get detailed warmup status for an account.
 *
 * @param {string} accountEmail - The email address
 * @returns {{ day: number, limit: number, sent: number, phase: 'ramp'|'graduating'|'full' }}
 */
function getWarmupStatus(accountEmail) {
  const state = loadWarmupState();
  const acct = state[accountEmail];

  if (!acct) {
    return { day: 0, limit: FULL_LIMIT, sent: 0, phase: "full" };
  }

  const day = _dayNumber(acct.startDate);
  const { limit, phase } = _getLimitForDay(day);
  const today = _todayKey();
  const sent = (acct.dailySends && acct.dailySends[today]) || 0;

  return { day, limit, sent, phase };
}

/**
 * Initialize warmup tracking for a new email account.
 * If the account is already being warmed up, this is a no-op.
 *
 * @param {string} accountEmail - The email address to start warming up
 */
function initWarmup(accountEmail) {
  const state = loadWarmupState();

  if (state[accountEmail]) {
    // Already initialized — don't reset
    return;
  }

  state[accountEmail] = {
    startDate: new Date().toISOString(),
    totalSent: 0,
    dailySends: {},
  };

  saveWarmupState(state);
}

module.exports = {
  loadWarmupState,
  saveWarmupState,
  getWarmupLimit,
  isInWarmup,
  recordWarmupSend,
  getWarmupStatus,
  initWarmup,
};
