/**
 * Test Suite for ResumeAuto v10.0 APEX Modules
 */
const assert = require("assert");
const fs = require("fs");

const _apexBackups = {};
for (const f of ["warmup_state.json", "funnel_data.json"]) {
  _apexBackups[f] = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null;
}
function restoreApexBackups() {
  for (const [f, raw] of Object.entries(_apexBackups)) {
    try {
      if (raw === null) {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } else {
        fs.writeFileSync(f, raw, "utf8");
      }
    } catch (_) { }
  }
}

console.log("🧪 Testing ResumeAuto v10.0 APEX Modules...\n");

// 1. Spintax Engine
console.log("1️⃣ Testing Spintax Engine...");
const { processSpintax, countVariations } = require("./engine/spintaxEngine");
const spintaxTemplate = "{Hi|Hello|Hey} {there|friend}, I am {excited|thrilled} to connect!";
const count = countVariations(spintaxTemplate);
assert(count === 3 * 2 * 2, `Expected 12 variations, got ${count}`);
const processed = processSpintax(spintaxTemplate);
assert(typeof processed === "string" && processed.length > 0, "Spintax processing failed");
assert(!processed.includes("{") && !processed.includes("}"), "Spintax unprocessed brackets left");
console.log(`   ✅ Spintax works! Sample: "${processed}" (${count} variations)`);

// 2. Spam Scorer
console.log("2️⃣ Testing Spam Scorer...");
const { scoreEmail, SPAM_TRIGGERS } = require("./engine/spamScorer");
const cleanScore = scoreEmail({
  subject: "Python Backend Developer Application - Milin Chaware",
  plainText: "Hi Hiring Team, I am an experienced backend engineer specializing in FastAPI and Django.",
  html: "<p>Hi Hiring Team, I am an experienced backend engineer specializing in FastAPI and Django.</p>",
  fromName: "Milin Chaware",
  fromEmail: "milinchaware9@gmail.com"
});
assert(cleanScore.score <= 30, `Clean email spam score too high: ${cleanScore.score}`);
assert(cleanScore.verdict === "safe", `Clean email verdict was: ${cleanScore.verdict}`);

const spammyScore = scoreEmail({
  subject: "URGENT ACT NOW FREE MONEY GUARANTEE 100%!!!",
  plainText: "CLICK HERE TO WIN BIG FREE PRIZE NOW BUY NOW NO RISK",
  html: "<p>CLICK HERE</p>",
  fromName: "CASH WINNER",
  fromEmail: "spammer@gmail.com"
});
assert(spammyScore.score >= 50, `Spammy email score too low: ${spammyScore.score}`);
console.log(`   ✅ Spam Scorer works! Clean: ${cleanScore.score}/100 (${cleanScore.verdict}), Spammy: ${spammyScore.score}/100 (${spammyScore.verdict})`);

// 3. Multi-SMTP Manager
console.log("3️⃣ Testing Multi-SMTP Manager...");
const { PROVIDERS, getProviderFromEmail } = require("./engine/multiSmtp");
assert(PROVIDERS.gmail && PROVIDERS.outlook && PROVIDERS.yahoo, "Missing core SMTP providers");
const detectedGmail = getProviderFromEmail("user@gmail.com");
assert(detectedGmail === "gmail", `Expected gmail, got ${detectedGmail}`);
const detectedOutlook = getProviderFromEmail("recruiter@hotmail.com");
assert(detectedOutlook === "hotmail" || detectedOutlook === "outlook", `Expected hotmail/outlook, got ${detectedOutlook}`);
console.log("   ✅ Multi-SMTP Provider detection verified!");

// 4. Warm-Up Engine
console.log("4️⃣ Testing Warm-Up Engine...");
const { getWarmupLimit, isInWarmup, initWarmup, recordWarmupSend, getWarmupStatus } = require("./engine/warmupEngine");
const testAccount = `warmuptest_${Date.now()}@example.com`;
initWarmup(testAccount);
assert(isInWarmup(testAccount) === true, "Account should be in warmup");
const limit = getWarmupLimit(testAccount);
assert(limit > 0, "Warmup limit should be greater than 0");
recordWarmupSend(testAccount);
const status = getWarmupStatus(testAccount);
assert(status.sent >= 1, "Warmup send not recorded");
console.log(`   ✅ Warm-Up Engine works! Day: ${status.day}, Limit: ${limit}, Sent: ${status.sent}`);

// 5. Bounce Handler
console.log("5️⃣ Testing Bounce Handler...");
const { classifyBounce, BOUNCE_CODES } = require("./engine/bounceHandler");
const hardBounce = classifyBounce(550, "550 5.1.1 Mailbox does not exist");
assert(hardBounce.type === "hard_bounce", "550 should be hard bounce");
assert(hardBounce.action === "remove", "Hard bounce action should be remove");
const softBounce = classifyBounce(452, "452 4.2.2 Mailbox is full");
assert(softBounce.type === "soft_bounce", "452 should be soft bounce");
assert(softBounce.action === "retry", "Soft bounce action should be retry");
console.log("   ✅ Bounce Handler classification verified!");

// 6. Reply Classifier
console.log("6️⃣ Testing Reply Classifier...");
const { classifyReply, CATEGORIES } = require("./engine/replyClassifier");
const interestedReply = classifyReply("Re: Python Dev Role", "Hi Milin, we would like to schedule an interview with you next week. Please let us know your availability.");
assert(interestedReply.category === CATEGORIES.INTERVIEW_INVITE || interestedReply.category === CATEGORIES.INTERESTED, `Expected interview or interested, got ${interestedReply.category}`);

const rejectedReply = classifyReply("Re: Application", "Unfortunately, we have decided to move forward with other candidates at this time.");
assert(rejectedReply.category === CATEGORIES.REJECTED, `Expected REJECTED, got ${rejectedReply.category}`);

const oooReply = classifyReply("Automatic reply: Out of office", "I am currently out of office until Monday with limited access to email.");
assert(oooReply.category === CATEGORIES.OUT_OF_OFFICE, `Expected OUT_OF_OFFICE, got ${oooReply.category}`);
console.log(`   ✅ Reply Classifier verified! (Interview: ${interestedReply.category}, Reject: ${rejectedReply.category}, OOO: ${oooReply.category})`);

// 7. Send Time Optimizer
console.log("7️⃣ Testing Send Time Optimizer...");
const { getOptimalSendTime, shouldSendNow, getHeatmapData } = require("./engine/sendTimeOptimizer");
const optimal = getOptimalSendTime("Asia/Kolkata");
assert(typeof optimal.hour === "number", "Optimal hour should be number");
const heatmap = getHeatmapData();
assert(Array.isArray(heatmap.grid) && heatmap.grid.length === 7, "Heatmap grid should have 7 days");
console.log(`   ✅ Send Time Optimizer works! Optimal hour: ${optimal.hour}:00`);

// 8. Campaign Scheduler
console.log("8️⃣ Testing Campaign Scheduler...");
const { addCampaign, loadCampaigns, updateCampaignStatus, removeCampaign } = require("./engine/campaignScheduler");
const camp = addCampaign({
  name: "Apex Test Campaign",
  emailFile: "emails.txt",
  template: "default",
  priority: 3,
  scheduledTime: new Date().toISOString()
});
assert(camp && camp.id, "Campaign creation failed");
updateCampaignStatus(camp.id, "completed", 10);
removeCampaign(camp.id);
console.log("   ✅ Campaign Scheduler works!");

// 9. Report Exporter
console.log("9️⃣ Testing Report Exporter...");
const { generateDailyDigest, exportAnalyticsJSON } = require("./engine/reportExporter");
const digest = generateDailyDigest();
assert(typeof digest === "string", "Digest should be a string");
console.log("   ✅ Report Exporter digest generated!");

// 10. Funnel Analytics
console.log("🔟 Testing Funnel Analytics...");
const { recordFunnelEvent, getFunnelStats } = require("./engine/funnelAnalytics");
recordFunnelEvent("testlead@techcorp.com", "sent", { company: "TechCorp" });
recordFunnelEvent("testlead@techcorp.com", "opened");
const funnelStats = getFunnelStats();
assert(funnelStats.stages && funnelStats.stages.length > 0, "Funnel stats missing stages");
console.log(`   ✅ Funnel Analytics verified! Stages tracked: ${funnelStats.stages.length}`);

// 11. WebSocket Manager
console.log("1️⃣1️⃣ Testing WebSocket Manager...");
const { wsManager, getConnectedClients } = require("./engine/wsManager");
assert(typeof wsManager.broadcastLog === "function", "Missing broadcastLog");
assert(getConnectedClients() === 0, "Initial client count should be 0");
console.log("   ✅ WebSocket Manager loaded cleanly!");

restoreApexBackups();
console.log("\n🎉 ALL 11 v10.0 APEX ENGINE MODULES PASSED TESTS WITH ZERO ERRORS!");
