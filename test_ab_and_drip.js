/**
 * Test Suite for A/B Testing & Smart Multi-Touch Drip Sequence Engine
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const {
  loadABTestConfig,
  saveABTestConfig,
  getNextVariant,
  recordABSend,
  recordABOpen,
  recordABReply,
  evaluateWinner,
  resetABStats,
  getABAnalyticsSummary,
  generateSubjectSuggestions
} = require("./engine/abTesting");

const {
  loadDripConfig,
  saveDripConfig,
  getStepConfig,
  calculateNextFollowupDate,
  formatDripEmail,
  getUpcomingDripQueue
} = require("./engine/dripEngine");

console.log("🧪 Running A/B Testing & Multi-Touch Drip Engine Test Suite...\n");

// ─── PART 1: A/B TESTING ENGINE ───
console.log("Test 1: A/B Testing Config Loading & Persistence");
const initialCfg = loadABTestConfig();
assert(initialCfg !== null, "Config should load successfully");
assert(typeof initialCfg.splitRatio === "number", "splitRatio must be a number");
assert(initialCfg.variantA && initialCfg.variantB, "Both variants must be present");
console.log("  ✅ Config structure verified with variants A & B");

console.log("\nTest 2: Traffic Split Routing");
resetABStats();
saveABTestConfig({ enabled: true, splitRatio: 50, winner: null });
const sampleVariants = [];
for (let i = 0; i < 20; i++) {
  sampleVariants.push(getNextVariant());
}
const countA = sampleVariants.filter(v => v === "A").length;
const countB = sampleVariants.filter(v => v === "B").length;
assert(countA > 0 && countB > 0, "Both variants must be sampled");
assert(Math.abs(countA - countB) <= 2, "50/50 split should alternate evenly");
console.log(`  ✅ 20 sends routed evenly: ${countA} Variant A, ${countB} Variant B`);

console.log("\nTest 3: Variant Send, Open, and Reply Attribution");
resetABStats();
recordABSend("A");
recordABSend("A");
recordABSend("B");
recordABOpen("A");
recordABReply("A");

const summary = getABAnalyticsSummary();
assert.strictEqual(summary.variantA.sent, 2, "Variant A sent should be 2");
assert.strictEqual(summary.variantA.opened, 1, "Variant A opened should be 1");
assert.strictEqual(summary.variantA.replied, 1, "Variant A replied should be 1");
assert.strictEqual(summary.variantB.sent, 1, "Variant B sent should be 1");
assert.strictEqual(summary.variantB.opened, 0, "Variant B opened should be 0");
console.log("  ✅ Real-time open & reply attribution accurately tracked");

console.log("\nTest 4: Auto-Winner Detection & Evaluation");
// Simulate 25 sends with Variant B having a significant lead
for (let i = 0; i < 20; i++) recordABSend("A");
for (let i = 0; i < 20; i++) recordABSend("B");
for (let i = 0; i < 12; i++) recordABOpen("B"); // 60% open rate
for (let i = 0; i < 4; i++) recordABOpen("A");  // 20% open rate

const evalResult = evaluateWinner();
assert.strictEqual(evalResult.winner, "B", "Variant B should be detected as the winner");
assert(evalResult.delta >= 30, "Delta between B and A should exceed 30%");
assert(evalResult.confidence >= 80, "Confidence should exceed 80%");
console.log(`  ✅ Winner identified: Variant ${evalResult.winner} with +${evalResult.delta}% delta (${evalResult.confidence}% confidence)`);

console.log("\nTest 5: AI Subject Suggestions Generator");
const suggestions = generateSubjectSuggestions("Senior Python Engineer", "Google", "all");
assert(Array.isArray(suggestions), "Suggestions must be an array");
assert(suggestions.length >= 4, "Must generate at least 4 style suggestions");
suggestions.forEach(s => {
  assert(s.subject.includes("Google") || s.subject.includes("Python"), "Suggestion must contain context");
  assert(typeof s.style === "string", "Style must be defined");
});
console.log(`  ✅ Generated ${suggestions.length} high-converting hooks across styles: ${suggestions.map(s => s.style).join(", ")}`);

// ─── PART 2: DRIP SEQUENCE ENGINE ───
console.log("\nTest 6: Multi-Touch Drip Configuration & 4-Touch Steps");
const dripCfg = loadDripConfig();
assert(dripCfg.enabled !== undefined, "Drip config must have enabled property");
assert(Array.isArray(dripCfg.steps), "Steps must be an array");
assert(dripCfg.steps.length >= 3, "Must have follow-up sequence touches configured (Touches 2, 3, 4)");

const touch2 = getStepConfig(2);
const touch3 = getStepConfig(3);
const touch4 = getStepConfig(4);
assert.strictEqual(touch2.step, 2, "Touch 2 step ID must be 2");
assert.strictEqual(touch3.step, 3, "Touch 3 step ID must be 3");
assert.strictEqual(touch4.step, 4, "Touch 4 step ID must be 4");
console.log("  ✅ Touches 1-4 loaded with distinct step delay configurations");

console.log("\nTest 7: Follow-up Date Calculation & Time Offsets");
const nextDue = calculateNextFollowupDate(3);
const expectedDate = new Date(Date.now() + 3 * 86400000).toISOString().split("T")[0];
assert.strictEqual(nextDue, expectedDate, "Calculated due date must match exact offset");
console.log(`  ✅ Next follow-up accurately scheduled for +3 days (${nextDue})`);

console.log("\nTest 8: Dynamic Profile & In-Thread Template Formatting");
const mockJob = { company: "Microsoft", email: "recruiter@microsoft.com", role: "Python Specialist" };
const mockProfile = { name: "Milin Chaware", phone: "7620369988", email: "milinchaware@gmail.com", coreRole: "Senior Python Backend Developer" };
const formatted = formatDripEmail(touch2, mockJob, mockProfile);

assert(formatted.text.includes("Microsoft"), "Text must contain company name");
assert(formatted.text.includes("Milin Chaware"), "Text must contain candidate name");
assert(formatted.text.includes("7620369988"), "Text must contain candidate phone");
assert(formatted.html.includes("Microsoft"), "HTML must contain company name");
console.log("  ✅ Dynamic variables hydrated across plain text and HTML payloads");

console.log("\nTest 9: Upcoming Queue Filtering & Milestone Stop Rule");
const mockJobs = [
  { id: "1", company: "Company A", email: "a@co.com", sequenceStep: 1, nextFollowupDue: "2020-01-01", sequenceStopped: false }, // due
  { id: "2", company: "Company B", email: "b@co.com", sequenceStep: 1, nextFollowupDue: "2099-01-01", sequenceStopped: false }, // future
  { id: "3", company: "Company C", email: "c@co.com", sequenceStep: 1, nextFollowupDue: "2020-01-01", sequenceStopped: true },  // stopped
  { id: "4", company: "Company D", email: "d@co.com", sequenceStep: 4, nextFollowupDue: "2020-01-01", sequenceStopped: false }, // completed touch 4
];
const result = getUpcomingDripQueue(mockJobs);
const queue = result.queue;
assert.strictEqual(queue.length, 2, "Only non-stopped, pending touches should be in upcoming queue");
assert.strictEqual(queue[0].jobId, "1", "Overdue lead must be prioritized first");
assert.strictEqual(queue[0].urgency, "DUE_NOW", "Lead from 2020 must be flagged DUE_NOW");
assert.strictEqual(queue[1].urgency, "UPCOMING", "Lead from 2099 must be flagged UPCOMING");
console.log(`  ✅ Queue filtered and sorted: ${queue.length} valid upcoming leads (${result.dueNowCount} due now)`);

// Reset A/B test back to clean state
resetABStats();
saveABTestConfig({ enabled: true, splitRatio: 50 });

console.log("\n🎉 ALL 9/9 A/B TESTING & DRIP SEQUENCE TESTS PASSED PERFECTLY!\n");
