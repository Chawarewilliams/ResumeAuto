const http = require("http");
const assert = require("assert");
const { spawn } = require("child_process");

console.log("🌐 Starting server to test v10 APEX API endpoints...");

const TEST_PORT = 3999;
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

  console.log("Testing 1: GET /api/v10/summary");
  const summary = await request("/api/v10/summary");
  assert.strictEqual(summary.status, 200);
  assert.strictEqual(summary.body.version, "10.0.0 APEX");
  console.log("  ✅ /api/v10/summary verified (Version: 10.0.0 APEX)");

  console.log("Testing 2: POST /api/v10/spintax/preview");
  const spintax = await request("/api/v10/spintax/preview", {
    method: "POST",
    body: { text: "{Hello|Hi|Greetings} {team|folks}!" },
  });
  assert.strictEqual(spintax.status, 200);
  assert.strictEqual(spintax.body.totalVariations, 6);
  console.log("  ✅ /api/v10/spintax/preview verified (6 variations)");

  console.log("Testing 3: POST /api/v10/spam-score");
  const spam = await request("/api/v10/spam-score", {
    method: "POST",
    body: {
      subject: "Python Backend Developer Application - Milin Chaware",
      plainText: "Hi Hiring Team, I am an experienced backend engineer specializing in FastAPI and Django.",
      html: "<p>Hi Hiring Team, I am an experienced backend engineer specializing in FastAPI and Django.</p>",
    },
  });
  assert.strictEqual(spam.status, 200);
  assert.strictEqual(spam.body.verdict, "safe");
  console.log("  ✅ /api/v10/spam-score verified (verdict: safe)");

  console.log("Testing 4: GET /api/v10/optimizer/heatmap");
  const heatmap = await request("/api/v10/optimizer/heatmap");
  assert.strictEqual(heatmap.status, 200);
  assert.ok(heatmap.body.grid);
  console.log("  ✅ /api/v10/optimizer/heatmap verified");

  console.log("Testing 5: GET /api/v10/funnel");
  const funnel = await request("/api/v10/funnel");
  assert.strictEqual(funnel.status, 200);
  assert.ok(funnel.body.stages);
  console.log("  ✅ /api/v10/funnel verified");

  console.log("Testing 6: GET /api/v10/reports/digest");
  const digest = await request("/api/v10/reports/digest");
  assert.strictEqual(digest.status, 200);
  assert.ok(typeof digest.body.digest === "string");
  console.log("  ✅ /api/v10/reports/digest verified");

  console.log("\n🎉 ALL v10.0 APEX API ENDPOINTS VERIFIED ON RUNNING SERVER!");
  serverProc.kill();
  process.exit(0);
}

run().catch((err) => {
  console.error("❌ Test failed:", err);
  serverProc.kill();
  process.exit(1);
});

