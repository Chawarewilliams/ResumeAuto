/**
 * Test Suite: Zero-Duplicate Protection Shield (शून्य डुप्लिकेट सुरक्षा)
 * Verifies that duplicate outreach emails are strictly and permanently impossible.
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const _shieldBackup = fs.existsSync("sent_log.txt") ? fs.readFileSync("sent_log.txt", "utf8") : null;
function restoreShieldBackup() {
  try {
    if (_shieldBackup === null) {
      if (fs.existsSync("sent_log.txt")) fs.unlinkSync("sent_log.txt");
    } else {
      fs.writeFileSync("sent_log.txt", _shieldBackup, "utf8");
    }
  } catch (_) {}
}
const {
  initDuplicateShield,
  isDuplicateEmail,
  getDuplicateDetails,
  registerSentEmail,
  deduplicateSentLog,
  filterOutDuplicates,
  getDuplicateShieldStats,
} = require("./engine/duplicateShield");

console.log("🛡️  Running Zero-Duplicate Protection Shield Test Suite...\n");

// 1. Initialization and indexing test
console.log("Test 1: Initializing Duplicate Shield...");
const initResult = initDuplicateShield();
assert(initResult.totalProtectedRecipients > 0, "Shield should index historical sent recipients");
console.log(`  ✅ Shield initialized with ${initResult.totalProtectedRecipients} protected recipients.`);

// 2. Lookup accuracy test
console.log("Test 2: Verifying detection of known sent recipients...");
const knownEmail = "spruha.bhagde@zensar.com";
assert.strictEqual(isDuplicateEmail(knownEmail), true, "Known sent recipient must be flagged as duplicate");
assert.strictEqual(isDuplicateEmail("  SPRUHA.BHAGDE@zensar.com  "), true, "Case & whitespace normalized lookup must succeed");

const details = getDuplicateDetails(knownEmail);
assert(details !== null, "Details for known email must exist");
assert.strictEqual(details.email, "spruha.bhagde@zensar.com");
console.log(`  ✅ Successfully detected ${knownEmail} (Last contacted: ${details.date})`);

// 3. Brand new email should not be duplicate
console.log("Test 3: Brand new recipient should be eligible...");
const brandNew = "uncontacted_lead_" + Date.now() + "@brandnewcompany123.com";
assert.strictEqual(isDuplicateEmail(brandNew), false, "Uncontacted lead should NOT be duplicate");
console.log("  ✅ Uncontacted lead correctly identified as eligible.");

// 4. Batch filtering test
console.log("Test 4: Batch filtering (filterOutDuplicates)...");
const batch = [
  "spruha.bhagde@zensar.com",
  brandNew,
  "jaya.hr7488@gmail.com", // also in sent_log
  brandNew, // duplicate inside same batch
];
const filterResult = filterOutDuplicates(batch);
assert.strictEqual(filterResult.eligible.length, 1, "Only the 1 unique brand new email should be eligible");
assert.strictEqual(filterResult.eligible[0], brandNew);
assert.strictEqual(filterResult.duplicates.length, 3, "3 duplicates should be intercepted");
console.log(`  ✅ Batch filter correctly separated 1 eligible and 3 duplicates:`);
filterResult.duplicates.forEach(d => console.log(`     - [BLOCKED] ${d.email}: ${d.reason}`));

// 5. Atomic registration test
console.log("Test 5: Live outreach registration (registerSentEmail)...");
const testOutreachLead = "recruiter_test_" + Date.now() + "@innovatecorp.io";
assert.strictEqual(isDuplicateEmail(testOutreachLead), false);
registerSentEmail(testOutreachLead, { company: "InnovateCorp", date: "2026-10-02" });
assert.strictEqual(isDuplicateEmail(testOutreachLead), true, "Lead must now be permanently indexed as sent");
const registeredDetails = getDuplicateDetails(testOutreachLead);
assert.strictEqual(registeredDetails.company, "InnovateCorp");
console.log(`  ✅ Newly sent lead ${testOutreachLead} registered and locked against any re-sends.`);

// 6. Stats reporting test
console.log("Test 6: Shield Stats Reporting...");
const stats = getDuplicateShieldStats();
assert.strictEqual(stats.shieldActive, true);
assert.strictEqual(stats.mode, "STRICT_ZERO_DUPLICATE");
assert(stats.totalProtectedRecipients > 0);
console.log(`  ✅ Shield Stats: Active, Mode=${stats.mode}, Protected=${stats.totalProtectedRecipients}`);

// 7. Deduplicate sent_log.txt on disk
console.log("Test 7: Deduplication of sent_log.txt on disk...");
const dedupResult = deduplicateSentLog();
console.log(`  ✅ Cleaned sent_log: before=${dedupResult.beforeCount}, after=${dedupResult.afterCount}, duplicatesRemoved=${dedupResult.duplicatesRemoved}`);
assert(dedupResult.afterCount <= dedupResult.beforeCount, "After count must be <= before count");

restoreShieldBackup();
console.log("\n🎉 ALL ZERO-DUPLICATE SHIELD TESTS PASSED PERFECTLY!\n");
