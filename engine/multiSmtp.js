/**
 * ResumeAuto Engine — Multi-SMTP Transport Manager
 * Supports multiple email providers with round-robin rotation.
 */

const nodemailer = require("nodemailer");

/**
 * Provider configuration map.
 * Each entry contains SMTP host, port, and security settings.
 */
const PROVIDERS = {
  gmail: {
    name: "Gmail",
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
  },
  outlook: {
    name: "Outlook / Hotmail",
    host: "smtp-mail.outlook.com",
    port: 587,
    secure: false, // STARTTLS
  },
  hotmail: {
    name: "Hotmail",
    host: "smtp-mail.outlook.com",
    port: 587,
    secure: false,
  },
  yahoo: {
    name: "Yahoo",
    host: "smtp.mail.yahoo.com",
    port: 465,
    secure: true,
  },
  icloud: {
    name: "iCloud",
    host: "smtp.mail.me.com",
    port: 587,
    secure: false,
  },
  zoho: {
    name: "Zoho",
    host: "smtp.zoho.com",
    port: 465,
    secure: true,
  },
  aol: {
    name: "AOL",
    host: "smtp.aol.com",
    port: 465,
    secure: true,
  },
  custom: {
    name: "Custom SMTP",
    host: null,
    port: 587,
    secure: false,
  },
};

/**
 * Domain → provider key mapping for auto-detection.
 */
const DOMAIN_MAP = {
  "gmail.com": "gmail",
  "googlemail.com": "gmail",
  "outlook.com": "outlook",
  "hotmail.com": "hotmail",
  "hotmail.co.uk": "hotmail",
  "live.com": "outlook",
  "msn.com": "outlook",
  "yahoo.com": "yahoo",
  "yahoo.co.uk": "yahoo",
  "yahoo.co.in": "yahoo",
  "ymail.com": "yahoo",
  "icloud.com": "icloud",
  "me.com": "icloud",
  "mac.com": "icloud",
  "zoho.com": "zoho",
  "zohomail.com": "zoho",
  "aol.com": "aol",
};

/**
 * Create a nodemailer transport for a given provider.
 *
 * @param {string} provider - Provider key from PROVIDERS, or 'custom'
 * @param {string} email    - Full email address (used as auth user)
 * @param {string} password - Email password or app-specific password
 * @param {Object} [customConfig] - Custom SMTP settings when provider='custom'
 * @param {string} [customConfig.host] - Custom SMTP host
 * @param {number} [customConfig.port] - Custom SMTP port
 * @param {boolean} [customConfig.secure] - Custom SMTP secure flag
 * @returns {Object} nodemailer transport
 */
function createTransport(provider, email, password, customConfig = {}) {
  const providerKey = (provider || "").toLowerCase();
  const config = PROVIDERS[providerKey];

  if (!config) {
    throw new Error(`Unknown SMTP provider: "${provider}". Available: ${Object.keys(PROVIDERS).join(", ")}`);
  }

  const transportOptions = {
    host: providerKey === "custom" ? customConfig.host : config.host,
    port: providerKey === "custom" ? (customConfig.port || config.port) : config.port,
    secure: providerKey === "custom" ? (customConfig.secure !== undefined ? customConfig.secure : config.secure) : config.secure,
    auth: {
      user: email,
      pass: password,
    },
    // Connection pool for better throughput
    pool: false,
    // Timeouts
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
  };

  // For non-secure connections (STARTTLS), enable TLS upgrade
  if (!transportOptions.secure) {
    transportOptions.tls = {
      ciphers: "SSLv3",
      rejectUnauthorized: false,
    };
    transportOptions.requireTLS = true;
  }

  return nodemailer.createTransport(transportOptions);
}

// Round-robin index tracker (per-process, resets on restart)
let _rotateIndex = 0;

/**
 * Round-robin rotate across available accounts.
 * Each call returns the next account in the list.
 *
 * @param {Array<Object>} accounts - Array of account objects
 *   Each should have at least: { email, password, provider? }
 * @returns {Object} The next account to use
 */
function rotateProvider(accounts) {
  if (!accounts || accounts.length === 0) {
    throw new Error("No accounts provided for rotation");
  }

  const account = accounts[_rotateIndex % accounts.length];
  _rotateIndex++;
  return account;
}

/**
 * Test that a transport can connect and authenticate.
 *
 * @param {Object} transport - A nodemailer transport object
 * @returns {Promise<boolean>} true if connection succeeds
 */
async function testConnection(transport) {
  try {
    await transport.verify();
    return true;
  } catch (err) {
    console.error("[multiSmtp] Connection test failed:", err.message);
    return false;
  }
}

/**
 * Auto-detect the SMTP provider from an email address domain.
 *
 * @param {string} email - Full email address
 * @returns {string} Provider key (e.g. 'gmail', 'outlook') or 'custom'
 */
function getProviderFromEmail(email) {
  if (!email || typeof email !== "string") return "custom";

  const atIndex = email.lastIndexOf("@");
  if (atIndex === -1) return "custom";

  const domain = email.slice(atIndex + 1).toLowerCase().trim();
  return DOMAIN_MAP[domain] || "custom";
}

module.exports = {
  PROVIDERS,
  createTransport,
  rotateProvider,
  testConnection,
  getProviderFromEmail,
};
