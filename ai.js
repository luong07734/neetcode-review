// Chat corner + celebration effects. Talks to server.js (/api/chat),
// which proxies to the configured AI provider — no key in the browser.

function mdLite(text) {
  return String(text)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/```[a-z]*\n?([\s\S]*?)```/g, (_, c) => `<pre>${c}</pre>`)
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
    .replace(/\n/g, "<br>");
}

function chatContext() {
  const m = location.hash.match(/^#\/problem\/(.+)$/);
  if (!m || typeof PROBLEM_CONTENT === "undefined") return "";
  const slug = m[1];
  const p = PROBLEMS.find((x) => x.id === slug);
  const c = PROBLEM_CONTENT[slug];
  if (!p || !c) return "";
  const div = document.createElement("div");
  div.innerHTML = c.description;
  const parts = [
    `The student is on problem "${p.title}" (${p.difficulty}, ${p.category}).`,
    `Problem statement:\n${div.textContent.slice(0, 3000)}`,
  ];
  const cm = document.querySelector(".CodeMirror");
  if (cm && cm.CodeMirror) parts.push(`Their current code:\n${cm.CodeMirror.getValue().slice(0, 3000)}`);
  return parts.join("\n\n");
}

function mountChat() {
  const wrap = document.createElement("div");
  wrap.id = "chat-corner";
  wrap.innerHTML = `
    <button id="chat-fab" title="Ask the AI tutor anything" aria-label="Open chat">
      <span class="fab-icon">✦</span>
    </button>
    <div id="chat-panel" hidden>
      <div class="chat-head">
        <span class="chat-title">✦ Ask the tutor</span>
        <span class="chat-sub">concepts · patterns · complexity</span>
        <button id="chat-close" aria-label="Close chat">✕</button>
      </div>
      <div id="chat-log"></div>
      <form id="chat-form">
        <input id="chat-input" type="text" placeholder="e.g. when do I use a monotonic stack?" autocomplete="off" />
        <button type="submit" id="chat-send" aria-label="Send">➤</button>
      </form>
    </div>`;
  document.body.appendChild(wrap);

  const fab = wrap.querySelector("#chat-fab");
  const panel = wrap.querySelector("#chat-panel");
  const log = wrap.querySelector("#chat-log");
  const input = wrap.querySelector("#chat-input");
  const sendBtn = wrap.querySelector("#chat-send");
  const history = [];
  let busy = false;

  function bubble(role, html) {
    const el = document.createElement("div");
    el.className = `chat-msg ${role}`;
    el.innerHTML = html;
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function open() {
    panel.hidden = false;
    wrap.classList.add("open");
    if (!log.children.length) {
      bubble("bot", mdLite("Hey! Ask me anything about algorithms, patterns, or complexity — or about the problem you're on. I'll guide, not spoil. ✦"));
    }
    input.focus();
  }
  function close() {
    panel.hidden = true;
    wrap.classList.remove("open");
  }

  fab.addEventListener("click", () => (panel.hidden ? open() : close()));
  wrap.querySelector("#chat-close").addEventListener("click", close);

  wrap.querySelector("#chat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || busy) return;
    input.value = "";
    busy = true; sendBtn.disabled = true;
    bubble("user", mdLite(text));
    history.push({ role: "user", content: text });
    const pending = bubble("bot typing", '<span class="dots"></span>');
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history, context: chatContext() }),
      });
      const data = await res.json().catch(() => null);
      if (!data) throw new Error("NO_SERVER");
      if (!res.ok) throw new Error(data.error || `Chat error (${res.status})`);
      pending.className = "chat-msg bot";
      pending.innerHTML = mdLite(data.text);
      history.push({ role: "assistant", content: data.text });
    } catch (err) {
      pending.className = "chat-msg bot error";
      pending.innerHTML = mdLite(
        location.protocol === "file:" || err.message === "NO_SERVER" || err instanceof TypeError
          ? "Chat needs the app server. Run `npm start` in the project folder and open http://localhost:3000"
          : err.message || "Chat unavailable.");
      history.pop();
    } finally {
      busy = false; sendBtn.disabled = false;
      log.scrollTop = log.scrollHeight;
      input.focus();
    }
  });
}

function confetti() {
  const canvas = document.createElement("canvas");
  canvas.className = "confetti";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  canvas.width = innerWidth; canvas.height = innerHeight;
  const colors = ["#818cf8", "#c084fc", "#4ade80", "#facc15", "#38bdf8", "#f472b6"];
  const parts = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * innerWidth * 0.4,
    y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 14,
    vy: -Math.random() * 13 - 4,
    size: Math.random() * 7 + 4,
    color: colors[(Math.random() * colors.length) | 0],
    rot: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
  }));
  const start = performance.now();
  (function tick(now) {
    const t = now - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.vx *= 0.99; p.rot += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, 1 - t / 2400);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      ctx.restore();
    }
    if (t < 2400) requestAnimationFrame(tick);
    else canvas.remove();
  })(start);
}