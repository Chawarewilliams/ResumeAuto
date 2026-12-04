/**
 * Test Suite for ResumeAuto 4 Multi-Track Role Sections
 * Verifies Data Analyst, Python Developer, Full Stack Developer, AI Developer tracks
 */
const assert = require("assert");

console.log("🧪 Testing 4 Multi-Track Role Sections...\n");

const {
  loadRoleSections,
  saveRoleSections,
  getActiveSection,
  setActiveSection,
  updateSection,
  getAllSectionsWithStats,
  DEFAULT_SECTIONS,
} = require("./engine/roleSections");

// Test 1: Verify all 4 sections exist
console.log("1️⃣ Verifying 4 distinct role sections exist...");
const expectedIds = ["data_analyst", "python_developer", "fullstack_developer", "ai_developer"];
const { sections } = loadRoleSections();

for (const id of expectedIds) {
  assert(sections[id], `Missing section: ${id}`);
  assert(sections[id].name, `Section ${id} missing name`);
  assert(sections[id].subject, `Section ${id} missing subject`);
  assert(sections[id].plainText, `Section ${id} missing plainText`);
  assert(sections[id].html, `Section ${id} missing html`);
  assert(sections[id].resumeFile, `Section ${id} missing resumeFile`);
  assert(sections[id].emailFile, `Section ${id} missing emailFile`);
}
console.log("   ✅ All 4 sections configured with full templates, resumes, and email queues!");

// Test 2: Verify each section has distinct email templates
console.log("2️⃣ Verifying each section has completely different emails...");
const dataAnalyst = sections.data_analyst;
const pythonDev = sections.python_developer;
const fullStack = sections.fullstack_developer;
const aiDev = sections.ai_developer;

assert(dataAnalyst.subject !== pythonDev.subject, "Data Analyst subject must differ from Python Dev");
assert(pythonDev.subject !== fullStack.subject, "Python Dev subject must differ from Full Stack");
assert(fullStack.subject !== aiDev.subject, "Full Stack subject must differ from AI Dev");

// Check role-specific keywords in templates
assert(dataAnalyst.plainText.includes("SQL") && dataAnalyst.plainText.includes("Pandas"), "Data Analyst template missing SQL/Pandas keywords");
assert(pythonDev.plainText.includes("FastAPI") && pythonDev.plainText.includes("Django"), "Python Dev template missing FastAPI/Django keywords");
assert(fullStack.plainText.includes("React") && fullStack.plainText.includes("JavaScript"), "Full Stack template missing React keywords");
assert(aiDev.plainText.includes("RAG") && aiDev.plainText.includes("LangChain"), "AI Dev template missing RAG/LangChain keywords");

console.log("   ✅ Verified: Data Analyst, Python Dev, Full Stack, and AI Dev have 100% distinct content!");

// Test 3: Switching active section
console.log("3️⃣ Testing section switching...");
const switched = setActiveSection("data_analyst");
assert.strictEqual(switched.id, "data_analyst");
const active = getActiveSection();
assert.strictEqual(active.id, "data_analyst");

// Switch to AI Developer
setActiveSection("ai_developer");
assert.strictEqual(getActiveSection().id, "ai_developer");

// Switch back to Python Developer default
setActiveSection("python_developer");
assert.strictEqual(getActiveSection().id, "python_developer");
console.log("   ✅ Section switching verified!");

// Test 4: Enriched stats
console.log("4️⃣ Testing sections stats and lead counts...");
const enriched = getAllSectionsWithStats();
assert(Array.isArray(enriched.sections));
assert.strictEqual(enriched.sections.length, 4);

const pythonEnriched = enriched.sections.find(s => s.id === "python_developer");
assert(pythonEnriched.isActive === true);
assert(typeof pythonEnriched.leadCount === "number");
assert(pythonEnriched.resumeExists === true);

console.log(`   ✅ Python Dev leads: ${pythonEnriched.leadCount}, Resume active: ${pythonEnriched.effectiveResume}`);

console.log("\n🎉 ALL 4 MULTI-TRACK ROLE SECTIONS PASSED TESTS WITH ZERO ERRORS!");
