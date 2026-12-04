/**
 * ResumeAuto Engine — Spam Scorer
 * Pre-send email quality and spam risk analysis.
 * Returns a 0-100 score, a verdict, and a list of issues found.
 */

/**
 * Dictionary of spam trigger words/phrases (lowercase).
 * Each carries a penalty weight (higher = more spammy).
 */
const SPAM_TRIGGERS = [
  // Financial / scam
  "free",
  "winner",
  "congratulations",
  "cash",
  "prize",
  "million",
  "billion",
  "investment",
  "income",
  "earnings",
  "profit",
  "money",
  "credit",
  "loan",
  "mortgage",
  // Urgency / pressure
  "urgent",
  "act now",
  "limited time",
  "expires",
  "hurry",
  "don't miss",
  "last chance",
  "immediately",
  "deadline",
  "time sensitive",
  // Action bait
  "click here",
  "click below",
  "buy now",
  "order now",
  "sign up free",
  "subscribe now",
  "apply now",
  "get started now",
  // Deceptive
  "no obligation",
  "risk free",
  "guaranteed",
  "no cost",
  "100% free",
  "double your",
  "as seen on",
  "this isn't spam",
  // Pharmaceutical / adult
  "viagra",
  "pharmacy",
  "weight loss",
  "diet",
  // Generic spam phrases
  "dear friend",
  "you have been selected",
  "you're a winner",
  "information you requested",
  "opt in",
  "bulk email",
  "mass email",
  "unsubscribe",
  "remove me",
];

/**
 * Score an email for spam risk before sending.
 *
 * @param {Object} email
 * @param {string} email.subject    - Email subject line
 * @param {string} [email.html]     - HTML body
 * @param {string} [email.plainText]- Plain text body
 * @param {string} [email.fromName] - Sender display name
 * @param {string} [email.fromEmail]- Sender email address
 * @returns {{ score: number, verdict: 'safe'|'risky'|'dangerous', issues: string[] }}
 */
function scoreEmail({ subject = "", html = "", plainText = "", fromName = "", fromEmail = "" } = {}) {
  const issues = [];
  let penalty = 0; // accumulate penalty points (0-100 scale)

  const rawCombinedText = [subject, plainText, _stripHtml(html)].join(" ");
  const combinedText = rawCombinedText.toLowerCase();
  const words = rawCombinedText.split(/\s+/).filter(Boolean);

  // ── 1. ALL CAPS words ratio ──────────────────────────────────────────
  if (words.length > 0) {
    const capsWords = words.filter((w) => w.length > 2 && w === w.toUpperCase() && /[A-Z]/.test(w));
    const capsRatio = capsWords.length / words.length;
    if (capsRatio > 0.3) {
      penalty += 20;
      issues.push(`Excessive ALL CAPS words (${(capsRatio * 100).toFixed(0)}% of words)`);
    } else if (capsRatio > 0.15) {
      penalty += 10;
      issues.push(`High ALL CAPS words ratio (${(capsRatio * 100).toFixed(0)}% of words)`);
    }
  }

  // ── 2. Spam trigger words ────────────────────────────────────────────
  const triggerHits = [];
  for (const trigger of SPAM_TRIGGERS) {
    if (combinedText.includes(trigger)) {
      triggerHits.push(trigger);
    }
  }
  if (triggerHits.length > 0) {
    const triggerPenalty = Math.min(triggerHits.length * 3, 30);
    penalty += triggerPenalty;
    issues.push(`Spam trigger words found (${triggerHits.length}): ${triggerHits.slice(0, 5).join(", ")}${triggerHits.length > 5 ? "..." : ""}`);
  }

  // ── 3. HTML/text ratio ───────────────────────────────────────────────
  if (html) {
    const htmlLength = html.length;
    const textLength = _stripHtml(html).trim().length;
    if (textLength === 0 && htmlLength > 0) {
      penalty += 15;
      issues.push("HTML body contains no visible text (image-only email)");
    } else if (htmlLength > 0 && textLength > 0) {
      const ratio = htmlLength / textLength;
      if (ratio > 10) {
        penalty += 10;
        issues.push(`Very high HTML-to-text ratio (${ratio.toFixed(1)}:1)`);
      } else if (ratio > 5) {
        penalty += 5;
        issues.push(`High HTML-to-text ratio (${ratio.toFixed(1)}:1)`);
      }
    }
  }

  // ── 4. Excessive punctuation ─────────────────────────────────────────
  const excessivePunct = (subject + " " + (plainText || _stripHtml(html))).match(/[!]{2,}|[?]{3,}|[!?]{3,}/g);
  if (excessivePunct) {
    penalty += Math.min(excessivePunct.length * 5, 15);
    issues.push(`Excessive punctuation (${excessivePunct.length} instance(s))`);
  }

  // ── 5. Link count ───────────────────────────────────────────────────
  const linkCount = ((html || "") + " " + (plainText || "")).match(/https?:\/\/[^\s"'<>]+/gi);
  const numLinks = linkCount ? linkCount.length : 0;
  if (numLinks > 10) {
    penalty += 15;
    issues.push(`Too many links (${numLinks})`);
  } else if (numLinks > 5) {
    penalty += 8;
    issues.push(`High link count (${numLinks})`);
  }

  // ── 6. Image-only email ──────────────────────────────────────────────
  if (html) {
    const imgTags = (html.match(/<img[\s>]/gi) || []).length;
    const textContent = _stripHtml(html).trim();
    if (imgTags > 0 && textContent.length < 50) {
      penalty += 15;
      issues.push(`Appears to be an image-only email (${imgTags} image(s), minimal text)`);
    }
  }

  // ── 7. Missing plain text fallback ───────────────────────────────────
  if (html && !plainText) {
    penalty += 8;
    issues.push("HTML email has no plain text fallback");
  }

  // ── 8. Subject line checks ──────────────────────────────────────────
  if (!subject || subject.trim().length === 0) {
    penalty += 10;
    issues.push("Missing subject line");
  } else {
    if (subject.length > 100) {
      penalty += 5;
      issues.push(`Subject line too long (${subject.length} chars, recommended < 60)`);
    } else if (subject.length > 60) {
      penalty += 2;
      issues.push(`Subject line is long (${subject.length} chars, recommended < 60)`);
    }
    if (subject === subject.toUpperCase() && /[A-Z]/.test(subject)) {
      penalty += 10;
      issues.push("Subject line is entirely ALL CAPS");
    }
    if (/^re:/i.test(subject) && !fromEmail) {
      penalty += 5;
      issues.push('Subject starts with "Re:" which may look deceptive');
    }
  }

  // ── Clamp and compute verdict ────────────────────────────────────────
  const score = Math.min(Math.max(Math.round(penalty), 0), 100);

  let verdict;
  if (score <= 30) {
    verdict = "safe";
  } else if (score <= 60) {
    verdict = "risky";
  } else {
    verdict = "dangerous";
  }

  return { score, verdict, issues };
}

/**
 * Strip HTML tags to extract visible text content.
 * @param {string} html
 * @returns {string}
 */
function _stripHtml(html) {
  if (!html) return "";
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

module.exports = { scoreEmail, SPAM_TRIGGERS };
