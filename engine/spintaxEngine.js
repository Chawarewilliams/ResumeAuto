/**
 * ResumeAuto Engine — Spintax Processor
 * Randomizes email text using {option1|option2} syntax to defeat spam filters.
 * Supports nested spintax and weighted selections.
 */

/**
 * Process a spintax string, resolving all {a|b|c} blocks recursively.
 * Supports:
 *   - Basic:    {Hi|Hello|Hey}
 *   - Nested:   {Hi|Hey {there|friend}}
 *   - Weighted: {Hi~3|Hello~1}  (Hi chosen 3x more often)
 *
 * @param {string} text - Input text containing spintax blocks
 * @returns {string} Randomized output with all spintax resolved
 */
function processSpintax(text) {
  if (typeof text !== "string") return "";

  // Keep resolving until no more spintax blocks remain (handles nesting)
  let result = text;
  const MAX_PASSES = 50; // safety limit for deeply nested spintax
  let pass = 0;

  while (pass < MAX_PASSES) {
    // Match innermost spintax blocks (no nested braces inside)
    const regex = /\{([^{}]+)\}/g;
    let found = false;

    result = result.replace(regex, (_match, inner) => {
      found = true;
      return _pickOption(inner);
    });

    if (!found) break;
    pass++;
  }

  return result;
}

/**
 * Pick one option from a pipe-delimited spintax interior string.
 * Handles weighted syntax: "Hi~3|Hello~1"
 *
 * @param {string} inner - The content inside braces, e.g. "Hi~3|Hello~1"
 * @returns {string} The chosen option
 */
function _pickOption(inner) {
  const parts = inner.split("|");
  const options = [];
  const weights = [];

  for (const part of parts) {
    const weightMatch = part.match(/^(.+?)~(\d+)$/);
    if (weightMatch) {
      options.push(weightMatch[1]);
      weights.push(parseInt(weightMatch[2], 10));
    } else {
      options.push(part);
      weights.push(1);
    }
  }

  // Weighted random selection
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let rand = Math.random() * totalWeight;

  for (let i = 0; i < options.length; i++) {
    rand -= weights[i];
    if (rand <= 0) return options[i];
  }

  // Fallback (shouldn't reach here)
  return options[options.length - 1];
}

/**
 * Count total number of unique variations possible from a spintax string.
 * For weighted spintax, each weighted option still counts as 1 variation
 * (weight affects probability, not the number of unique outputs).
 *
 * @param {string} text - Input text containing spintax blocks
 * @returns {number} Total number of possible unique outputs
 */
function countVariations(text) {
  if (typeof text !== "string") return 1;

  // We need to parse the spintax tree to count variations.
  // Strategy: recursively resolve from innermost blocks outward,
  // multiplying counts at each level.

  let result = text;
  const MAX_PASSES = 50;
  let pass = 0;
  let totalVariations = 1;

  while (pass < MAX_PASSES) {
    const regex = /\{([^{}]+)\}/g;
    let found = false;

    result = result.replace(regex, (_match, inner) => {
      found = true;
      const parts = inner.split("|");

      // Each option may itself carry a variation count (from a deeper pass
      // that left a numeric placeholder). But since we resolve innermost first,
      // inner options at this stage are plain text (no braces).
      // Count distinct options (strip weight suffixes).
      const uniqueOptions = parts.map((p) => {
        const wm = p.match(/^(.+?)~\d+$/);
        return wm ? wm[1] : p;
      });

      totalVariations *= uniqueOptions.length;

      // Replace with a placeholder so outer braces can still resolve
      return uniqueOptions[0];
    });

    if (!found) break;
    pass++;
  }

  return totalVariations;
}

module.exports = { processSpintax, countVariations };
