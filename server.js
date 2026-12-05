// Static file server + AI tutor & chat endpoints.
// Two providers:
//   "qoder"  — runs the Qoder CLI headless on your signed-in Qoder account
//              (one-time setup: run `qodercli login` in a terminal).
//   "openai" — any OpenAI-compatible API via AI_BASE_URL / AI_API_KEY / AI_MODEL.
// Run: npm start   → http://localhost:3000
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

// ---- AI provider config ----
const AI = {
  provider: process.env.AI_PROVIDER || "qoder",
  // qoder provider:
  qodercli: process.env.QODER_CLI_PATH || path.join(os.homedir(), ".local/bin/qodercli"),
  model: process.env.AI_MODEL || "",            // empty = your Qoder default model
  // openai-compatible provider (used when provider === "openai"):
  baseURL: process.env.AI_BASE_URL || "https://openrouter.ai/api/v1",
  apiKey: process.env.AI_API_KEY || "YOUR_API_KEY_HERE",
  openaiModel: process.env.AI_MODEL || "anthropic/claude-3.5-haiku",
};

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".ico": "image/x-icon",
};

const SYSTEM = `You are a coding-interview tutor inside a LeetCode-style practice app. Your student is a CS student preparing for internship interviews. They want to get unstuck on their own, so never hand them the answer.

Hard rules:
- Never write a working solution or corrected code for their problem. No code longer than a single short expression, and never the fixed line.
- Talk to the student directly ("you"), warmly and briefly. Plain text; you may use \`inline code\` and **bold**. No headings.
- Base what you say on their actual code and the actual test data you are shown. Quote their variable names and line contents when useful.

Hint levels (the student asks for more help one level at a time):
- Level 1, nudge: 2-3 sentences. A guiding question or a small input to trace by hand that exposes the flaw. Do not say where the bug is.
- Level 2, point at the bug: name the specific line or part of their logic that goes wrong and explain why it fails on the failing test. Still don't give the fix.
- Level 3, name the pattern: name the algorithmic pattern this problem wants (e.g. two pointers, sliding window, hash map, BFS, monotonic stack, DP), explain in 2-4 sentences how that pattern applies here and what invariant to maintain. Still no code.
If there is no code yet, give the level's hint about how to start thinking about the problem.

Review mode (all tests passed): congratulate in one short line, state the time and space complexity of THEIR code with a one-line justification each, then ask one question that pushes them to do better (a faster approach, less memory, or an edge case). If their solution is already optimal, say so and ask a follow-up an interviewer might ask. Under 120 words.`;

const CHAT_SYSTEM = SYSTEM + `

You are now in the chat corner, answering free-form questions. You may explain concepts, patterns, and complexity freely, and use small pseudocode snippets — but for the problem the student is currently working on, keep guiding with hints rather than complete solutions. Under 150 words per reply unless they ask for depth.`;

function buildPrompt(b) {
  const parts = [
    `Problem: ${b.title} (${b.difficulty}, ${b.category})`,
    `<problem_statement>\n${String(b.statement || "").slice(0, 6000)}\n</problem_statement>`,
    `<student_code language="python">\n${b.code || "(empty)"}\n</student_code>`,
  ];
  if (b.mode === "review") {
    parts.push(`Result: all ${b.total} tests passed.`, "Give the review.");
  } else {
    if (b.runError) parts.push(`<run_error>\n${b.runError}\n</run_error>`);
    if (b.failing) {
      const f = b.failing;
      parts.push(`Result: ${b.passed}/${b.total} tests passed. First failing test:
<failing_test>
Input: ${f.input}
Expected: ${f.expected}
${f.error ? `Error:\n${f.error}` : `Student's output: ${f.got}`}
</failing_test>`);
    }
    if (!b.runError && !b.failing) parts.push("The student has not run their code yet and is asking for help.");
    const prev = (b.previousHints || []).map((h, i) => `Level ${i + 1}: ${h}`).join("\n");
    if (prev) parts.push(`<hints_already_given>\n${prev}\n</hints_already_given>\nDon't repeat these; go one step further.`);
    parts.push(`Give a level ${b.level} hint.`);
  }
  return parts.join("\n\n");
}

function callQoder(messages) {
  return new Promise((resolve, reject) => {
    const system = messages.find((m) => m.role === "system")?.content || "";
    const turns = messages.filter((m) => m.role !== "system");
    const prompt = turns.length === 1
      ? turns[0].content
      : turns.map((m) => `${m.role === "user" ? "Student" : "Tutor"}: ${m.content}`).join("\n\n") +
        "\n\nReply to the student's last message.";
    const args = ["--tools", "", "-p", "-o", "json", "--no-session-persistence",
      "--system-prompt", system, "--max-output-tokens", "2000"];
    if (AI.model) args.push("-m", AI.model);
    // When launched from inside Qoder Desktop, inherited SDK-worker env vars
    // make the CLI refuse to run standalone — strip them.
    const env = { ...process.env };
    for (const k of Object.keys(env)) {
      if (/^QODER_/.test(k) && /SDK|WORKER_RUNTIME|RUNTIME_PACKAGING/.test(k)) delete env[k];
    }
    delete env.QODERCLI_RUNTIME_PACKAGING;
    delete env.QODER_CLI;
    const child = spawn(AI.qodercli, args, { cwd: os.tmpdir(), env });
    let out = "", errOut = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), 90_000);
    child.stdout.on("data", (c) => { out += c; });
    child.stderr.on("data", (c) => { errOut += c; });
    child.on("error", () => {
      clearTimeout(timer);
      const e = new Error("QODER_CLI_MISSING");
      e.code = "QODER_CLI_MISSING";
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
      out = strip(out); errOut = strip(errOut);
      if (/not logged in/i.test(out + errOut)) {
        const e = new Error("NOT_LOGGED_IN");
        e.code = "NOT_LOGGED_IN";
        return reject(e);
      }
      let text = "";
      try {
        const data = JSON.parse(out);
        text = data.result ?? data.text ?? data.response ?? "";
        if (data.is_error) return reject(new Error(String(text) || "Qoder CLI returned an error"));
      } catch { text = out.trim(); }
      if (code !== 0 && !text) return reject(new Error(errOut.trim() || `qodercli exited with code ${code}`));
      resolve(String(text).trim() || "The tutor had nothing to say. Try again.");
    });
    child.stdin.write(prompt);
    child.stdin.end();
  });
}

async function callAI(messages) {
  if (AI.provider === "qoder") return callQoder(messages);
  if (!AI.apiKey || AI.apiKey === "YOUR_API_KEY_HERE") {
    const e = new Error("NO_KEY");
    e.code = "NO_KEY";
    throw e;
  }
  const res = await fetch(AI.baseURL.replace(/\/$/, "") + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${AI.apiKey}` },
    body: JSON.stringify({ model: AI.openaiModel, messages, max_tokens: 1000, temperature: 0.4 }),
  });
  if (!res.ok) {
    let detail = "";
    try { detail = (await res.json()).error?.message || ""; } catch {}
    const e = new Error(detail || `AI provider returned ${res.status}`);
    e.status = res.status;
    throw e;
  }
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content?.trim();
  return text || "The tutor had nothing to say. Try again.";
}

async function tutor(body) {
  const level = Math.min(3, Math.max(1, Number(body.level) || 1));
  const text = await callAI([
    { role: "system", content: SYSTEM },
    { role: "user", content: buildPrompt({ ...body, level }) },
  ]);
  return { text };
}

async function chat(body) {
  const history = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-16)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!history.length || history[history.length - 1].role !== "user") {
    const e = new Error("No user message");
    e.status = 400;
    throw e;
  }
  const context = String(body.context || "").slice(0, 8000);
  const text = await callAI([
    { role: "system", content: CHAT_SYSTEM + (context ? "\n\nCurrent context:\n" + context : "") },
    ...history,
  ]);
  return { text };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 200_000) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}

function send(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
}

function aiError(res, err) {
  console.error("AI error:", err.message);
  const msg = err.code === "NOT_LOGGED_IN"
    ? "Qoder CLI is not signed in. Run `qodercli login` in a terminal once, then try again."
    : err.code === "QODER_CLI_MISSING"
      ? `Qoder CLI not found at ${AI.qodercli}. Install it or set QODER_CLI_PATH to its path.`
      : err.code === "NO_KEY"
    ? "No AI API key configured. Set baseURL / apiKey / model at the top of server.js (or AI_BASE_URL / AI_API_KEY / AI_MODEL env vars), then restart."
    : err.status === 401 || err.status === 403
      ? "The AI provider rejected the API key. Check apiKey in server.js."
      : err.status === 429
        ? "Tutor is rate limited, wait a moment and try again."
        : err.status === 400
          ? err.message
          : "Tutor request failed. Check the server log.";
  return send(res, 502, { error: msg });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if ((url.pathname === "/api/tutor" || url.pathname === "/api/chat") && req.method === "POST") {
    let body;
    try { body = await readBody(req); } catch { return send(res, 400, { error: "Bad JSON" }); }
    try {
      return send(res, 200, url.pathname === "/api/tutor" ? await tutor(body) : await chat(body));
    } catch (err) {
      return aiError(res, err);
    }
  }
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
  const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
  const file = path.resolve(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep) || rel.split("/").some((s) => s.startsWith(".")) ||
      /^(node_modules|tools)\//.test(rel) || rel === "server.js" || rel.startsWith("package")) {
    res.writeHead(404); return res.end("Not found");
  }
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404); res.end("Not found");
  }
}).listen(PORT, () => {
  const desc = AI.provider === "qoder"
    ? `Qoder CLI (${AI.qodercli}${AI.model ? ", model " + AI.model : ""})`
    : `${AI.openaiModel} @ ${AI.baseURL}`;
  console.log(`NeetCode Review + AI tutor → http://localhost:${PORT}  (provider: ${desc})`);
  if (AI.provider === "openai" && (!AI.apiKey || AI.apiKey === "YOUR_API_KEY_HERE")) {
    console.warn("Warning: no AI API key configured — tutor and chat will show a setup message until you set one in server.js.");
  }
});