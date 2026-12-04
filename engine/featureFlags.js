/**
 * ResumeAuto Feature Flags Engine (Phase 16)
 * Allows safe additive module toggles while preserving 100% backward compatibility.
 */
const fs = require("fs");
const path = require("path");
const { safeReadJsonSync, atomicWriteJsonSync } = require("./storage");

const FEATURE_FLAGS_FILE = path.resolve("./feature_flags.json");

const DEFAULT_FEATURE_FLAGS = {
  AI_COPILOT_ENABLED: true,
  RAG_ENABLED: true,
  JOB_DISCOVERY_ENABLED: true,
  AI_RESUME_ENABLED: true,
  AI_MATCHING_ENABLED: true,
  AI_INTERVIEW_ENABLED: true,
  WORKFLOW_BUILDER_ENABLED: true,
  ADVANCED_ANALYTICS_ENABLED: true,
};

let _flagsCache = null;
let _flagsMtimeMs = -1;

function loadFeatureFlags() {
  let mtimeMs = -1;
  try {
    if (fs.existsSync(FEATURE_FLAGS_FILE)) {
      mtimeMs = fs.statSync(FEATURE_FLAGS_FILE).mtimeMs;
    }
  } catch (_) {}

  if (_flagsCache && _flagsMtimeMs === mtimeMs) {
    return { ..._flagsCache };
  }

  const saved = safeReadJsonSync(FEATURE_FLAGS_FILE, {});
  const merged = { ...DEFAULT_FEATURE_FLAGS };
  if (saved && typeof saved === "object") {
    for (const key of Object.keys(DEFAULT_FEATURE_FLAGS)) {
      if (typeof saved[key] === "boolean") {
        merged[key] = saved[key];
      } else if (typeof process.env[key] === "string") {
        merged[key] = process.env[key].toLowerCase() !== "false";
      }
    }
  }
  _flagsMtimeMs = mtimeMs;
  _flagsCache = merged;
  return { ...merged };
}

function saveFeatureFlags(updates = {}) {
  const current = loadFeatureFlags();
  for (const key of Object.keys(DEFAULT_FEATURE_FLAGS)) {
    if (typeof updates[key] === "boolean") {
      current[key] = updates[key];
    }
  }
  atomicWriteJsonSync(FEATURE_FLAGS_FILE, current);
  _flagsCache = null;
  _flagsMtimeMs = -1;
  return loadFeatureFlags();
}

function isFeatureEnabled(flagName) {
  const flags = loadFeatureFlags();
  return flags[flagName] !== false;
}

module.exports = {
  FEATURE_FLAGS_FILE,
  DEFAULT_FEATURE_FLAGS,
  loadFeatureFlags,
  saveFeatureFlags,
  isFeatureEnabled,
};
