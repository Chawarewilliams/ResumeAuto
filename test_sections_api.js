const fs = require("fs");
const http = require("http");
const assert = require("assert");
const { spawn } = require("child_process");

console.log("🌐 Starting server to test 4 Role Sections API endpoints...");

// Snapshot live user config/queue files before running API tests
const BACKUP_FILES = ["role_sections.json", "template.json", "settings.json", "progress.json", "emails_data_analyst.txt"];
const _backups = {};
for (const f of BACKUP_FILES) {
  _backups[f] = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null;
}
function restoreBackups() {
  for (const f of BACKUP_FILES) {
    try {
      if (_backups[f] === null) {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } else {
        fs.writeFileSync(f, _backups[f], "utf8");
      }
    } catch (_) {}
  }
}

const TEST_PORT = 3998;
const serverProc = spawn("node", ["send_emails.js"], {
  env: { ...process.env, DASHBOARD_PORT: TEST_PORT, PORT: TEST_PORT, NO_BROWSER: "true", NODE_ENV: "test" },
  stdio: "pipe",
});

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: TEST_PORT,
        path,
        method: options.method || "GET",
        headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(data) });
          } catch (_) {
            resolve({ status: res.statusCode, body: data });
          }
        });
      }
    );
    req.on("error", reject);
    if (options.body) req.write(JSON.stringify(options.body));
    req.end();
  });
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  // Poll until server is ready
  let ready = false;
  for (let i = 0; i < 40; i++) {
    await wait(300);
    try {
      const ping = await request("/api/state");
      if (ping.status === 200) {
        ready = true;
        break;
      }
    } catch (_) {}
  }
  if (!ready) {
    serverProc.kill();
    throw new Error("Server failed to respond on port " + TEST_PORT);
  }

  // 1. GET /api/sections
  console.log("Testing 1: GET /api/sections");
  const getRes = await request("/api/sections");
  assert.strictEqual(getRes.status, 200);
  assert.ok(getRes.body.ok);
  assert.strictEqual(getRes.body.sections.length, 4);

  const secIds = getRes.body.sections.map(s => s.id);
  assert(secIds.includes("data_analyst"), "Missing data_analyst");
  assert(secIds.includes("python_developer"), "Missing python_developer");
  assert(secIds.includes("fullstack_developer"), "Missing fullstack_developer");
  assert(secIds.includes("ai_developer"), "Missing ai_developer");
  console.log("  ✅ /api/sections returned all 4 role sections");

  // 2. Switch to Data Analyst
  console.log("Testing 2: POST /api/sections/active (data_analyst)");
  const switchDA = await request("/api/sections/active", {
    method: "POST",
    body: { sectionId: "data_analyst" }
  });
  assert.strictEqual(switchDA.status, 200);
  assert.strictEqual(switchDA.body.activeSection.id, "data_analyst");
  assert(switchDA.body.template.plainText.includes("SQL"), "Data Analyst template missing SQL");
  console.log("  ✅ Switched to Data Analyst track successfully");

  // 3. Switch to Full Stack Developer
  console.log("Testing 3: POST /api/sections/active (fullstack_developer)");
  const switchFS = await request("/api/sections/active", {
    method: "POST",
    body: { sectionId: "fullstack_developer" }
  });
  assert.strictEqual(switchFS.status, 200);
  assert.strictEqual(switchFS.body.activeSection.id, "fullstack_developer");
  assert(switchFS.body.template.plainText.includes("React"), "Full Stack template missing React");
  console.log("  ✅ Switched to Full Stack track successfully");

  // 4. Switch to AI Developer
  console.log("Testing 4: POST /api/sections/active (ai_developer)");
  const switchAI = await request("/api/sections/active", {
    method: "POST",
    body: { sectionId: "ai_developer" }
  });
  assert.strictEqual(switchAI.status, 200);
  assert.strictEqual(switchAI.body.activeSection.id, "ai_developer");
  assert(switchAI.body.template.plainText.includes("RAG") || switchAI.body.template.plainText.includes("LangChain"), "AI template missing RAG/LangChain");
  console.log("  ✅ Switched to AI Developer track successfully");

  // 5. Switch back to Python Developer
  console.log("Testing 5: POST /api/sections/active (python_developer)");
  const switchPy = await request("/api/sections/active", {
    method: "POST",
    body: { sectionId: "python_developer" }
  });
  assert.strictEqual(switchPy.status, 200);
  assert.strictEqual(switchPy.body.activeSection.id, "python_developer");
  assert(switchPy.body.template.plainText.includes("FastAPI"), "Python template missing FastAPI");
  console.log("  ✅ Switched back to Python Developer track successfully");

  // 6. Update Section Template
  console.log("Testing 6: POST /api/sections/:id (Custom update)");
  const updateRes = await request("/api/sections/data_analyst", {
    method: "POST",
    body: { badge: "SQL · Pandas · PowerBI · Tableau · Python", senderEmail: "analyst@targetfirm.org", senderName: "Milin Chaware | Data Analyst" }
  });
  assert.strictEqual(updateRes.status, 200);
  assert.strictEqual(updateRes.body.section.badge, "SQL · Pandas · PowerBI · Tableau · Python");
  assert.strictEqual(updateRes.body.section.senderEmail, "analyst@targetfirm.org");
  console.log("  ✅ Updated Data Analyst section successfully (custom sender email & name verified)");

  // 7. Get section leads
  console.log("Testing 7: GET /api/sections/data_analyst/leads");
  const leadsRes = await request("/api/sections/data_analyst/leads");
  assert.strictEqual(leadsRes.status, 200);
  assert.ok(leadsRes.body.ok);
  assert.strictEqual(leadsRes.body.sectionId, "data_analyst");
  assert(leadsRes.body.count > 0, "Expected leads in data_analyst file");
  console.log("  ✅ GET /api/sections/:id/leads verified (" + leadsRes.body.count + " leads in queue)");

  // 8. Launch Role Campaign endpoint
  console.log("Testing 8: POST /api/sections/launch");
  const launchRes = await request("/api/sections/launch", {
    method: "POST",
    body: { sectionId: "data_analyst" }
  });
  assert.strictEqual(launchRes.status, 200);
  assert.ok(launchRes.body.ok);
  assert.strictEqual(launchRes.body.section.id, "data_analyst");
  assert(launchRes.body.total > 0, "Expected positive total leads");
  console.log("  ✅ POST /api/sections/launch verified (Track: Data Analyst, " + launchRes.body.total + " leads)");

  // 9. Quick Campaign Paste with save_only & duplicate-bypass verification
  console.log("Testing 9: POST /api/campaign/quick-paste (bypass lock & queue loading)");
  const quickRes = await request("/api/campaign/quick-paste", {
    method: "POST",
    body: {
      emails: "spruha.bhagde@zensar.com, Zensar\nquicktest_new@acmeanalytics.com, Acme Analytics",
      mode: "send_all",
      autoStart: false
    }
  });
  assert.strictEqual(quickRes.status, 200);
  assert.ok(quickRes.body.ok);
  assert.strictEqual(quickRes.body.summary.ready, 2, "Expected Bypass Lock to mark both leads ready");
  if (quickRes.body.savedFile && fs.existsSync(quickRes.body.savedFile)) {
    fs.unlinkSync(quickRes.body.savedFile);
  }
  console.log("  ✅ POST /api/campaign/quick-paste verified (Bypass Lock ready=2, active queue updated)");

  console.log("\n🎉 ALL 4 ROLE SECTIONS API INTEGRATION TESTS PASSED PERFECTLY!");
  serverProc.kill();
  restoreBackups();
  process.exit(0);
}

run().catch((err) => {
  console.error("❌ Test failed:", err);
  serverProc.kill();
  restoreBackups();
  process.exit(1);
});
