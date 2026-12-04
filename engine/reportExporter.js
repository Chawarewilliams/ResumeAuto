/**
 * ResumeAuto Engine — Report Exporter
 * Export campaign reports in CSV and JSON formats.
 * Parses sent_log.txt, generates analytics exports, campaign reports, and daily digests.
 */

const fs = require("fs");
const path = require("path");

const REPORTS_DIR = path.resolve("./reports");
const SENT_LOG_DEFAULT = path.resolve("./sent_log.txt");

/**
 * Ensure the reports directory exists.
 */
function ensureReportsDir() {
  if (!fs.existsSync(REPORTS_DIR)) {
    fs.mkdirSync(REPORTS_DIR, { recursive: true });
  }
}

/**
 * Properly escape a single CSV field value.
 * Wraps in double-quotes if the value contains commas, double-quotes, or newlines.
 *
 * @param {*} value - The value to format.
 * @returns {string} CSV-safe string.
 */
function formatCSVRow(values) {
  return values
    .map((v) => {
      const str = v == null ? "" : String(v);
      // If it contains comma, double-quote, or newline, wrap and escape
      if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
        return '"' + str.replace(/"/g, '""') + '"';
      }
      return str;
    })
    .join(",");
}

/**
 * Parse sent_log.txt entries.
 * Format per line: email|date|hour
 *
 * @param {string} logPath - Path to the sent log file.
 * @returns {Array<Object>} Parsed entries with email, date, hour, domain, company.
 */
function parseSentLog(logPath) {
  const resolved = path.resolve(logPath);
  if (!fs.existsSync(resolved)) return [];

  const content = fs.readFileSync(resolved, "utf8").trim();
  if (!content) return [];

  const entries = [];
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const parts = trimmed.split("|");
    if (parts.length < 2) continue;

    const email = parts[0].trim();
    const date = parts[1].trim();
    const hour = parts[2] ? parts[2].trim() : "";

    // Extract domain and company from email
    const atIdx = email.indexOf("@");
    const domain = atIdx >= 0 ? email.slice(atIdx + 1).toLowerCase() : "";
    // Derive company from domain — strip TLD
    const domainParts = domain.split(".");
    const company =
      domainParts.length >= 2
        ? domainParts.slice(0, -1).join(".")
        : domain;

    entries.push({ email, date, hour, domain, company });
  }
  return entries;
}

/**
 * Export sent_log.txt as a CSV file.
 *
 * @param {string} [sentLogPath] - Path to the sent log file. Defaults to ./sent_log.txt.
 * @param {string} [outputPath] - Output CSV path. Defaults to ./reports/sent_log.csv.
 * @returns {Object} { rowCount, outputPath }
 */
function exportSentLogCSV(sentLogPath, outputPath) {
  ensureReportsDir();
  const logPath = sentLogPath || SENT_LOG_DEFAULT;
  const outPath = outputPath || path.join(REPORTS_DIR, "sent_log.csv");

  const entries = parseSentLog(logPath);
  const header = formatCSVRow(["email", "date", "hour", "domain", "company"]);

  const rows = [header];
  for (const e of entries) {
    rows.push(formatCSVRow([e.email, e.date, e.hour, e.domain, e.company]));
  }

  const resolved = path.resolve(outPath);
  const dir = path.dirname(resolved);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  fs.writeFileSync(resolved, rows.join("\n") + "\n", "utf8");

  return { rowCount: entries.length, outputPath: resolved };
}

/**
 * Export an analytics summary object as formatted JSON.
 *
 * @param {Object} analytics - The analytics data to export.
 * @param {string} [outputPath] - Output JSON path. Defaults to ./reports/analytics.json.
 * @returns {Object} { outputPath }
 */
function exportAnalyticsJSON(analytics, outputPath) {
  ensureReportsDir();
  const outPath = outputPath || path.join(REPORTS_DIR, "analytics.json");
  const resolved = path.resolve(outPath);
  const dir = path.dirname(resolved);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  fs.writeFileSync(resolved, JSON.stringify(analytics, null, 2) + "\n", "utf8");
  return { outputPath: resolved };
}

/**
 * Generate a comprehensive campaign report.
 *
 * @param {Object} [options]
 * @param {string} [options.sentLogPath] - Path to sent_log.txt.
 * @param {string} [options.outputPath] - Output path for the report JSON.
 * @param {string} [options.format='json'] - 'json' or 'csv'.
 * @returns {Object} The report data (also written to disk).
 */
function exportCampaignReport(options = {}) {
  ensureReportsDir();

  const sentLogPath = options.sentLogPath || SENT_LOG_DEFAULT;
  const entries = parseSentLog(sentLogPath);
  const totalSent = entries.length;

  // --- Top domains ---
  const domainCounts = {};
  for (const e of entries) {
    domainCounts[e.domain] = (domainCounts[e.domain] || 0) + 1;
  }
  const topDomains = Object.entries(domainCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([domain, count]) => ({ domain, count, percentage: totalSent > 0 ? +(count / totalSent * 100).toFixed(1) : 0 }));

  // --- Daily breakdown ---
  const dailyCounts = {};
  for (const e of entries) {
    const day = e.date || "unknown";
    dailyCounts[day] = (dailyCounts[day] || 0) + 1;
  }
  const dailyBreakdown = Object.entries(dailyCounts)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, count]) => ({ date, count }));

  // --- Hourly heatmap (0-23) ---
  const hourlyCounts = {};
  for (let h = 0; h < 24; h++) hourlyCounts[h] = 0;
  for (const e of entries) {
    const h = parseInt(e.hour, 10);
    if (!isNaN(h) && h >= 0 && h < 24) {
      hourlyCounts[h]++;
    }
  }
  const hourlyHeatmap = Object.entries(hourlyCounts).map(([hour, count]) => ({
    hour: parseInt(hour, 10),
    count,
  }));

  // --- Unique emails sent to ---
  const uniqueEmails = new Set(entries.map((e) => e.email));

  // --- Success rate estimate (unique / total, higher = less duplicate sending) ---
  const successRate =
    totalSent > 0
      ? +((uniqueEmails.size / totalSent) * 100).toFixed(1)
      : 0;

  const report = {
    generatedAt: new Date().toISOString(),
    summary: {
      totalSent,
      uniqueRecipients: uniqueEmails.size,
      successRate: `${successRate}%`,
      totalDays: dailyBreakdown.length,
      averagePerDay: dailyBreakdown.length > 0 ? +(totalSent / dailyBreakdown.length).toFixed(1) : 0,
    },
    topDomains,
    dailyBreakdown,
    hourlyHeatmap,
  };

  // Write the report to disk
  const format = options.format || "json";
  let outputPath;

  if (format === "csv") {
    outputPath = options.outputPath || path.join(REPORTS_DIR, "campaign_report.csv");
    const resolved = path.resolve(outputPath);
    const dir = path.dirname(resolved);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const lines = [];
    lines.push("Campaign Report");
    lines.push(`Generated At,${report.generatedAt}`);
    lines.push(`Total Sent,${report.summary.totalSent}`);
    lines.push(`Unique Recipients,${report.summary.uniqueRecipients}`);
    lines.push(`Success Rate,${report.summary.successRate}`);
    lines.push("");
    lines.push("Top Domains");
    lines.push(formatCSVRow(["domain", "count", "percentage"]));
    for (const d of topDomains) {
      lines.push(formatCSVRow([d.domain, d.count, `${d.percentage}%`]));
    }
    lines.push("");
    lines.push("Daily Breakdown");
    lines.push(formatCSVRow(["date", "count"]));
    for (const d of dailyBreakdown) {
      lines.push(formatCSVRow([d.date, d.count]));
    }
    lines.push("");
    lines.push("Hourly Heatmap");
    lines.push(formatCSVRow(["hour", "count"]));
    for (const h of hourlyHeatmap) {
      lines.push(formatCSVRow([h.hour, h.count]));
    }

    fs.writeFileSync(resolved, lines.join("\n") + "\n", "utf8");
    report.outputPath = resolved;
  } else {
    outputPath = options.outputPath || path.join(REPORTS_DIR, "campaign_report.json");
    const resolved = path.resolve(outputPath);
    const dir = path.dirname(resolved);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    fs.writeFileSync(resolved, JSON.stringify(report, null, 2) + "\n", "utf8");
    report.outputPath = resolved;
  }

  return report;
}

/**
 * Generate a text summary of today's sending activity.
 *
 * @returns {string} Human-readable daily digest.
 */
function generateDailyDigest() {
  const entries = parseSentLog(SENT_LOG_DEFAULT);
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  const todayEntries = entries.filter((e) => e.date === today);
  const todayCount = todayEntries.length;
  const uniqueToday = new Set(todayEntries.map((e) => e.email)).size;

  // Top domains today
  const domainCounts = {};
  for (const e of todayEntries) {
    domainCounts[e.domain] = (domainCounts[e.domain] || 0) + 1;
  }
  const topDomains = Object.entries(domainCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  // Peak hour
  const hourCounts = {};
  for (const e of todayEntries) {
    const h = e.hour || "?";
    hourCounts[h] = (hourCounts[h] || 0) + 1;
  }
  const peakHour = Object.entries(hourCounts).sort((a, b) => b[1] - a[1])[0];

  const lines = [];
  lines.push(`=== Daily Digest: ${today} ===`);
  lines.push(`Emails Sent: ${todayCount}`);
  lines.push(`Unique Recipients: ${uniqueToday}`);
  lines.push(`All-Time Total: ${entries.length}`);
  lines.push("");

  if (topDomains.length > 0) {
    lines.push("Top Domains:");
    for (const [domain, count] of topDomains) {
      lines.push(`  ${domain}: ${count}`);
    }
    lines.push("");
  }

  if (peakHour) {
    lines.push(`Peak Hour: ${peakHour[0]}:00 (${peakHour[1]} emails)`);
  }

  if (todayCount === 0) {
    lines.push("No emails sent today yet.");
  }

  return lines.join("\n");
}

module.exports = {
  exportSentLogCSV,
  exportAnalyticsJSON,
  exportCampaignReport,
  generateDailyDigest,
  formatCSVRow,
};
