/**
 * ResumeAuto Engine — Email Reply Classifier
 * Categorises incoming replies using keyword / pattern heuristics (no external APIs).
 */

// ── Category constants ──────────────────────────────────────────────────────
const CATEGORIES = {
  INTERESTED: "INTERESTED",
  REJECTED: "REJECTED",
  OUT_OF_OFFICE: "OUT_OF_OFFICE",
  ASK_INFO: "ASK_INFO",
  INTERVIEW_INVITE: "INTERVIEW_INVITE",
  AUTO_REPLY: "AUTO_REPLY",
  UNSUBSCRIBE: "UNSUBSCRIBE",
  FORWARDED: "FORWARDED",
  UNKNOWN: "UNKNOWN",
};

// ── Pattern rules (order = priority; first strong match wins) ────────────────
// Each rule: { category, patterns (RegExp[]), subjectPatterns?, weight }
const RULES = [
  // ── UNSUBSCRIBE ──
  {
    category: CATEGORIES.UNSUBSCRIBE,
    patterns: [
      /\bunsubscribe\b/i,
      /\bremove me\b/i,
      /\bstop\s+(sending|emailing|contacting)\b/i,
      /\bopt\s*out\b/i,
      /\bdo not (contact|email|send)\b/i,
    ],
    subjectPatterns: [/\bunsubscribe\b/i],
    weight: 95,
  },
  // ── OUT OF OFFICE ──
  {
    category: CATEGORIES.OUT_OF_OFFICE,
    patterns: [
      /\bout of (the\s+)?office\b/i,
      /\bOOO\b/,
      /\bon\s+(annual\s+)?leave\b/i,
      /\bon\s+vacation\b/i,
      /\blimited access to email\b/i,
      /\baway from\s+(the\s+)?office\b/i,
      /\bcurrently\s+(unavailable|traveling)\b/i,
      /\bwill (respond|reply|return|be back)\b/i,
    ],
    subjectPatterns: [
      /\bout of (the\s+)?office\b/i,
      /\bauto(matic)?\s*reply\b/i,
      /\bOOO\b/,
    ],
    weight: 90,
  },
  // ── AUTO REPLY ──
  {
    category: CATEGORIES.AUTO_REPLY,
    patterns: [
      /\bauto(matic|mated)?\s*(reply|response|responder|generated)\b/i,
      /\bthis is an? automated\b/i,
      /\bdo[\s-]?not[\s-]?reply\b/i,
      /\bnoreply\b/i,
      /\bthis mailbox is not monitored\b/i,
    ],
    subjectPatterns: [
      /\bauto(matic)?\s*reply\b/i,
      /\bauto(matic)?\s*response\b/i,
    ],
    weight: 85,
  },
  // ── INTERVIEW INVITE ──
  {
    category: CATEGORIES.INTERVIEW_INVITE,
    patterns: [
      /\binterview\b/i,
      /\bschedule\s+a\s+(call|meeting|chat)\b/i,
      /\bwould (love|like) to (meet|chat|speak|talk|connect)\b/i,
      /\bset\s+up\s+a\s+(time|call|meeting)\b/i,
      /\bcalendly\b/i,
      /\bbook\s+a\s+(slot|time)\b/i,
      /\bavailable\s+(for|to)\s+(a\s+)?(call|meeting|chat)\b/i,
    ],
    weight: 88,
  },
  // ── INTERESTED ──
  {
    category: CATEGORIES.INTERESTED,
    patterns: [
      /\binterested\b/i,
      /\bsend\s+(me\s+)?(your\s+)?resume\b/i,
      /\bforward\s+(me\s+)?(your\s+)?cv\b/i,
      /\blooks?\s+good\b/i,
      /\bgreat\s+(fit|profile|background|candidate)\b/i,
      /\blet'?s?\s+(connect|talk|discuss)\b/i,
      /\bwe'?d?\s+like to\b/i,
      /\bimpressive\b/i,
      /\bpromising\b/i,
      /\bplease\s+(send|share|provide)\b/i,
    ],
    weight: 80,
  },
  // ── FORWARDED ──
  {
    category: CATEGORIES.FORWARDED,
    patterns: [
      /\bforwarded\s+(your|this|the)\b/i,
      /\bpassed\s+(your|this|along)\b/i,
      /\bshared\s+(your|this|with)\b/i,
      /\breferred\s+(you|your|this)\b/i,
      /\bi'?ve\s+cc'?d\b/i,
      /\blooping in\b/i,
    ],
    subjectPatterns: [/^Fwd?:/i],
    weight: 70,
  },
  // ── ASK INFO ──
  {
    category: CATEGORIES.ASK_INFO,
    patterns: [
      /\bcan you (send|share|provide|tell)\b/i,
      /\bcould you (send|share|provide)\b/i,
      /\bmore (information|details|info)\b/i,
      /\bwhat\s+(is|are) your\b/i,
      /\bdo you have\b/i,
      /\bsalary\s+(expectation|range|requirement)\b/i,
      /\bnotice\s+period\b/i,
      /\bcurrent\s+(ctc|compensation|salary)\b/i,
      /\bexpected\s+(ctc|compensation|salary)\b/i,
      /\byears?\s+of\s+experience\b/i,
    ],
    weight: 72,
  },
  // ── REJECTED ──
  {
    category: CATEGORIES.REJECTED,
    patterns: [
      /\bnot\s+(interested|hiring|looking)\b/i,
      /\bno\s+(openings?|positions?|vacancies|roles?)\b/i,
      /\bposition\s+(has\s+been\s+)?filled\b/i,
      /\bunfortunately\b/i,
      /\bregret\s+to\b/i,
      /\bwe('ve| have)\s+decided\s+to\b/i,
      /\bwill\s+not\s+be\s+(moving|proceeding)\b/i,
      /\bdon'?t\s+have\s+any\s+(openings?|roles?)\b/i,
      /\bnot\s+a\s+(good\s+)?fit\b/i,
      /\bwish\s+you\s+(all\s+the\s+)?best\b/i,
    ],
    weight: 75,
  },
];

// ── Classification engine ───────────────────────────────────────────────────

/**
 * Classify a reply by its subject and body text.
 * @param {string} subject - Email subject line.
 * @param {string} body    - Email body (plain text preferred).
 * @returns {{ category: string, confidence: number, signals: string[] }}
 */
function classifyReply(subject = "", body = "") {
  const subjectNorm = (subject || "").trim();
  const bodyNorm = (body || "").trim();

  // Accumulate scores per category
  const scores = {}; // category → { score, signals }

  for (const rule of RULES) {
    const signals = [];

    // Check subject-specific patterns (higher individual signal weight)
    if (rule.subjectPatterns) {
      for (const pat of rule.subjectPatterns) {
        if (pat.test(subjectNorm)) {
          signals.push(`subject:${pat.source}`);
        }
      }
    }

    // Check body patterns
    for (const pat of rule.patterns) {
      if (pat.test(bodyNorm)) {
        signals.push(`body:${pat.source}`);
      }
      // Also check subject with general patterns
      if (pat.test(subjectNorm) && !signals.some((s) => s.includes(pat.source))) {
        signals.push(`subject:${pat.source}`);
      }
    }

    if (signals.length > 0) {
      // Score is the rule weight, boosted slightly for multiple signal hits
      const hitBoost = Math.min((signals.length - 1) * 3, 15);
      const score = Math.min(rule.weight + hitBoost, 100);

      if (!scores[rule.category] || scores[rule.category].score < score) {
        scores[rule.category] = { score, signals };
      }
    }
  }

  // Pick the highest-scoring category
  let best = { category: CATEGORIES.UNKNOWN, confidence: 0, signals: [] };

  for (const [category, data] of Object.entries(scores)) {
    if (data.score > best.confidence) {
      best = { category, confidence: data.score, signals: data.signals };
    }
  }

  return best;
}

// ── Batch helpers ───────────────────────────────────────────────────────────

/**
 * Classify an array of messages.
 * @param {Array<{ subject: string, body: string, [key: string]: any }>} messages
 * @returns {Array<{ ...message, classification: Object }>}
 */
function categorizeInbox(messages) {
  if (!Array.isArray(messages)) return [];
  return messages.map((msg) => ({
    ...msg,
    classification: classifyReply(msg.subject, msg.body),
  }));
}

/**
 * Aggregate reply statistics from a set of classifications.
 * @param {Array<{ classification: { category: string } }>} classifications
 * @returns {{ totalReplies: number, byCategory: Object, responseRate: number }}
 */
function getReplyStats(classifications) {
  if (!Array.isArray(classifications)) {
    return { totalReplies: 0, byCategory: {}, responseRate: 0 };
  }

  const totalReplies = classifications.length;
  const byCategory = {};

  for (const item of classifications) {
    const cat = (item.classification && item.classification.category) || CATEGORIES.UNKNOWN;
    byCategory[cat] = (byCategory[cat] || 0) + 1;
  }

  // Response rate = non-auto / non-unknown replies as a percentage
  const meaningfulCategories = [
    CATEGORIES.INTERESTED,
    CATEGORIES.REJECTED,
    CATEGORIES.ASK_INFO,
    CATEGORIES.INTERVIEW_INVITE,
    CATEGORIES.FORWARDED,
  ];
  const meaningfulCount = meaningfulCategories.reduce(
    (sum, cat) => sum + (byCategory[cat] || 0),
    0
  );
  const responseRate = totalReplies > 0 ? Math.round((meaningfulCount / totalReplies) * 100) : 0;

  return { totalReplies, byCategory, responseRate };
}

// ── Exports ─────────────────────────────────────────────────────────────────
module.exports = {
  CATEGORIES,
  classifyReply,
  categorizeInbox,
  getReplyStats,
};
