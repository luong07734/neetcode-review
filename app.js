const STORAGE_KEY = "neetcode-review-v1";
const INTERVALS = [1, 2, 4, 7, 15, 30, 60, 120];
const NEW_PER_DAY = 10;
const RATINGS = ["again", "hard", "good", "easy"];
const DIFF_ORDER = { Easy: 0, Medium: 1, Hard: 2 };

const byId = Object.fromEntries(PROBLEMS.map((p) => [p.id, p]));

function todayStr() { return new Date().toLocaleDateString("en-CA"); }
function addDays(dateStr, n) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA");
}
function daysBetween(a, b) {
  return Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { solved: {}, ...JSON.parse(raw) };
  } catch {}
  return { cards: {}, newLog: { date: "", count: 0 }, days: [], solved: {} };
}
function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

let state = load();
let queue = buildQueue();
let listFilter = { q: "", topic: "", diff: "", sort: "neetcode", status: "" };
let editor = null;
let currentTrace = null;
let running = false;

// ---------- spaced repetition ----------
function newUsedToday() {
  return state.newLog.date === todayStr() ? state.newLog.count : 0;
}
function buildQueue() {
  const t = todayStr();
  const due = PROBLEMS.filter((p) => state.cards[p.id] && state.cards[p.id].due <= t)
    .sort((a, b) => state.cards[a.id].due.localeCompare(state.cards[b.id].due));
  const fresh = PROBLEMS.filter((p) => !state.cards[p.id])
    .slice(0, Math.max(0, NEW_PER_DAY - newUsedToday()));
  return [...due, ...fresh].map((p) => p.id);
}
function nextBox(card, rating) {
  const box = card ? card.box : -1;
  if (rating === "again") return 0;
  if (rating === "hard") return Math.max(box, 0);
  if (rating === "good") return Math.max(box + 1, 0);
  return Math.max(box + 2, 1);
}
function rate(rating) {
  if (!queue.length) return;
  const id = queue[0];
  const isNew = !state.cards[id];
  const card = state.cards[id] || { box: -1, reps: 0, lapses: 0 };
  const t = todayStr();
  card.reps++;
  card.last = t;
  if (rating === "again") {
    card.box = 0; card.lapses++; card.due = t;
    queue.push(queue.shift());
  } else {
    card.box = Math.min(nextBox(card, rating), INTERVALS.length - 1);
    card.due = addDays(t, INTERVALS[card.box]);
    queue.shift();
  }
  if (isNew) state.newLog = { date: t, count: newUsedToday() + 1 };
  state.cards[id] = card;
  if (!state.days.includes(t)) { state.days.push(t); state.days = state.days.slice(-365); }
  save();
  render();
}
function streak() {
  const days = new Set(state.days);
  let cursor = todayStr();
  if (!days.has(cursor)) cursor = addDays(cursor, -1);
  let n = 0;
  while (days.has(cursor)) { n++; cursor = addDays(cursor, -1); }
  return n;
}
function srsStatus(p) {
  const c = state.cards[p.id];
  if (!c) return { label: "New", cls: "new" };
  const diff = daysBetween(todayStr(), c.due);
  if (diff <= 0) return { label: "Due", cls: "due" };
  return { label: `in ${diff}d`, cls: "scheduled" };
}

// ---------- shared UI ----------
function diffBadge(d) { return `<span class="diff ${d.toLowerCase()}">${d}</span>`; }
function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

function renderHeader() {
  const t = todayStr();
  const cards = Object.values(state.cards);
  const due = cards.filter((c) => c.due <= t).length;
  const solved = Object.keys(state.solved).length;
  const pct = solved / PROBLEMS.length;
  const R = 15.5, CIRC = 2 * Math.PI * R;
  document.getElementById("stats").innerHTML = `
    <svg class="ring" viewBox="0 0 40 40" width="44" height="44" role="img" aria-label="${solved} of ${PROBLEMS.length} solved">
      <circle cx="20" cy="20" r="${R}" fill="none" stroke="#2a2e38" stroke-width="4"/>
      <circle cx="20" cy="20" r="${R}" fill="none" stroke="url(#ring-grad)" stroke-width="4"
        stroke-linecap="round" stroke-dasharray="${CIRC}" stroke-dashoffset="${CIRC * (1 - pct)}"
        transform="rotate(-90 20 20)"/>
      <defs><linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#818cf8"/><stop offset="100%" stop-color="#c084fc"/>
      </linearGradient></defs>
      <text x="20" y="24" text-anchor="middle" class="ring-text">${Math.round(pct * 100)}%</text>
    </svg>
    <span class="stat"><b>${solved}</b> / ${PROBLEMS.length} solved</span>
    <span class="stat"><b>${due}</b> due for review</span>
    <span class="stat"><b>${streak()}</b> day streak</span>`;
  document.querySelectorAll("nav button").forEach((b) => {
    const tab = location.hash.startsWith("#/review") ? "review" : "problems";
    b.classList.toggle("active", b.dataset.tab === tab);
  });
}

// ---------- problem list ----------
function filteredProblems() {
  const f = listFilter;
  let items = PROBLEMS.filter((p) =>
    (!f.q || p.title.toLowerCase().includes(f.q) || p.category.toLowerCase().includes(f.q)) &&
    (!f.topic || p.category === f.topic) &&
    (!f.diff || p.difficulty === f.diff) &&
    (!f.status || (f.status === "solved") === Boolean(state.solved[p.id])));
  if (f.sort === "diff-asc") items = [...items].sort((a, b) => DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty]);
  if (f.sort === "diff-desc") items = [...items].sort((a, b) => DIFF_ORDER[b.difficulty] - DIFF_ORDER[a.difficulty]);
  if (f.sort === "title") items = [...items].sort((a, b) => a.title.localeCompare(b.title));
  if (f.sort === "topic") items = [...items].sort((a, b) => a.category.localeCompare(b.category) || DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty]);
  return items;
}

function renderList(view) {
  const topics = [...new Set(PROBLEMS.map((p) => p.category))];
  const items = filteredProblems();
  const rows = items.map((p) => {
    const s = srsStatus(p);
    const solved = Boolean(state.solved[p.id]);
    return `
      <a class="prow ${solved ? "solved" : ""}" href="#/problem/${p.id}">
        <span class="pcheck">${solved ? "✓" : ""}</span>
        <span class="ptitle">${esc(p.title)}</span>
        <span class="ptopic">${esc(p.category)}</span>
        ${diffBadge(p.difficulty)}
        <span class="status ${s.cls}">${s.label}</span>
      </a>`;
  }).join("");
  view.innerHTML = `
    <div class="toolbar">
      <input id="f-q" type="search" placeholder="Search problems..." value="${esc(listFilter.q)}" />
      <select id="f-topic">
        <option value="">All topics</option>
        ${topics.map((t) => `<option ${listFilter.topic === t ? "selected" : ""}>${esc(t)}</option>`).join("")}
      </select>
      <select id="f-diff">
        <option value="">All difficulties</option>
        ${["Easy", "Medium", "Hard"].map((d) => `<option ${listFilter.diff === d ? "selected" : ""}>${d}</option>`).join("")}
      </select>
      <select id="f-sort">
        <option value="neetcode">NeetCode order</option>
        <option value="diff-asc" ${listFilter.sort === "diff-asc" ? "selected" : ""}>Difficulty: easy first</option>
        <option value="diff-desc" ${listFilter.sort === "diff-desc" ? "selected" : ""}>Difficulty: hard first</option>
        <option value="topic" ${listFilter.sort === "topic" ? "selected" : ""}>Topic</option>
        <option value="title" ${listFilter.sort === "title" ? "selected" : ""}>Title A–Z</option>
      </select>
      <select id="f-status">
        <option value="">All statuses</option>
        <option value="unsolved" ${listFilter.status === "unsolved" ? "selected" : ""}>Unsolved</option>
        <option value="solved" ${listFilter.status === "solved" ? "selected" : ""}>Solved</option>
      </select>
    </div>
    <p class="list-count">${items.length} problem${items.length === 1 ? "" : "s"}</p>
    <div class="plist">${rows || '<p class="empty">No problems match your filters.</p>'}</div>`;
  const bind = (id, key) => document.getElementById(id).addEventListener("input", (e) => {
    listFilter[key] = e.target.value.trim().toLowerCase();
    if (key === "topic" || key === "diff") listFilter[key] = e.target.value;
    refreshList();
  });
  bind("f-q", "q"); bind("f-topic", "topic"); bind("f-diff", "diff");
  document.getElementById("f-sort").addEventListener("change", (e) => { listFilter.sort = e.target.value; refreshList(); });
  document.getElementById("f-status").addEventListener("change", (e) => { listFilter.status = e.target.value; refreshList(); });
}

function refreshList() {
  const items = filteredProblems();
  const list = document.querySelector(".plist");
  const count = document.querySelector(".list-count");
  if (!list) return;
  count.textContent = `${items.length} problem${items.length === 1 ? "" : "s"}`;
  list.innerHTML = items.map((p) => {
    const s = srsStatus(p);
    const solved = Boolean(state.solved[p.id]);
    return `
      <a class="prow ${solved ? "solved" : ""}" href="#/problem/${p.id}">
        <span class="pcheck">${solved ? "✓" : ""}</span>
        <span class="ptitle">${esc(p.title)}</span>
        <span class="ptopic">${esc(p.category)}</span>
        ${diffBadge(p.difficulty)}
        <span class="status ${s.cls}">${s.label}</span>
      </a>`;
  }).join("") || '<p class="empty">No problems match your filters.</p>';
}

// ---------- problem detail ----------
function renderDetail(view, slug) {
  const p = byId[slug];
  const content = PROBLEM_CONTENT[slug];
  if (!p || !content) { location.hash = "#/problems"; return; }
  view.innerHTML = `
    <div class="detail-head">
      <a class="back" href="#/problems">‹ All problems</a>
      <h2>${esc(p.title)}</h2>
      ${diffBadge(p.difficulty)}
      <span class="ptopic">${esc(p.category)}</span>
      ${state.solved[slug] ? '<span class="solved-badge">✓ Solved</span>' : ""}
    </div>
    <div class="detail-grid">
      <div class="detail-left">
        <div id="sub-problem" class="statement">${content.description}</div>
      </div>
      <div class="detail-right">
        <div class="editor-bar">
          <span class="lang">Python 3</span>
          <span id="run-status"></span>
          <button id="reset-code" class="ghost">Reset code</button>
          <button id="hint" class="ghost" title="Ask the AI tutor for a hint">💡 Hint</button>
          <button id="trace-btn" class="ghost" title="Step through your code line by line">⏵ Visualize</button>
          <button id="run" class="primary">Run ▸</button>
        </div>
        <textarea id="code"></textarea>
        <div id="tutor" hidden></div>
        <div id="results"></div>
        <div id="trace-panel"></div>
      </div>
    </div>`;

  const saved = localStorage.getItem("code-" + slug);
  editor = CodeMirror.fromTextArea(document.getElementById("code"), {
    mode: "python",
    theme: "material-darker",
    lineNumbers: true,
    indentUnit: 4,
    tabSize: 4,
    autoCloseBrackets: true,
    matchBrackets: true,
    extraKeys: {
      "Cmd-Enter": runCode, "Ctrl-Enter": runCode,
      Tab: (cm) => cm.replaceSelection("    "),
    },
  });
  editor.setValue(saved !== null ? saved : content.starter);
  editor.on("change", () => localStorage.setItem("code-" + slug, editor.getValue()));

  document.getElementById("run").addEventListener("click", runCode);
  document.getElementById("hint").addEventListener("click", () => tutor.hint());
  document.getElementById("trace-btn").addEventListener("click", visualize);
  const tutor = createTutor(p, () => document.getElementById("sub-problem").textContent, () => editor.getValue());
  document.getElementById("reset-code").addEventListener("click", () => {
    if (confirm("Reset your code to the starter template?")) editor.setValue(content.starter);
  });

  async function runCode() {
    if (running) return;
    running = true;
    const btn = document.getElementById("run");
    const status = document.getElementById("run-status");
    const results = document.getElementById("results");
    btn.disabled = true;
    results.innerHTML = "";
    try {
      const out = await runPython(content, editor.getValue(), (phase) => {
        status.textContent = phase === "loading" ? "Loading Python engine (first run only)..." : "";
      });
      status.textContent = "";
      if (out.error) {
        results.innerHTML = `<div class="run-error"><b>Error</b><pre>${esc(out.error)}</pre></div>`;
        tutor.onFail({ runError: out.error.slice(-3000) });
        return;
      }
      const passed = out.results.filter((r) => r.ok).length;
      const all = passed === out.results.length;
      if (all && !state.solved[slug]) {
        state.solved[slug] = Date.now();
        save();
        renderHeader();
        document.querySelector(".detail-head").insertAdjacentHTML("beforeend", '<span class="solved-badge">✓ Solved</span>');
        confetti();
      }
      results.innerHTML = `
        <div class="run-summary ${all ? "pass" : "fail"}">
          ${all ? "All tests passed — nice work!" : `${passed} / ${out.results.length} tests passed`}
        </div>` + out.results.map((r, i) => {
        const t = content.tests[i];
        return `
          <div class="test ${r.ok ? "pass" : "fail"}">
            <div class="test-head">${r.ok ? "✓" : "✗"} Test ${i + 1}</div>
            <div class="test-io"><span>Input</span><code>${esc(t.rawIn)}</code></div>
            <div class="test-io"><span>Expected</span><code>${esc(t.rawOut)}</code></div>
            ${r.error ? `<div class="test-io err"><span>Error</span><pre>${esc(r.error)}</pre></div>`
              : `<div class="test-io"><span>Your output</span><code>${esc(JSON.stringify(r.got))}</code></div>`}
            ${r.stdout ? `<div class="test-io"><span>Stdout</span><pre>${esc(r.stdout)}</pre></div>` : ""}
          </div>`;
      }).join("");
      if (all) tutor.onPass(out.results.length);
      else {
        const i = out.results.findIndex((r) => !r.ok);
        const r = out.results[i], t = content.tests[i];
        tutor.onFail({
          passed, total: out.results.length,
          failing: { input: t.rawIn, expected: t.rawOut, got: r.error ? undefined : JSON.stringify(r.got), error: r.error },
        });
      }
    } catch (err) {
      status.textContent = "";
      results.innerHTML = `<div class="run-error"><b>Engine failed to load</b><pre>${esc(err.message || err)}</pre>Check your internet connection — Python runs via a one-time WebAssembly download.</div>`;
      killWorker();
    } finally {
      running = false;
      btn.disabled = false;
    }
  }

  async function visualize() {
    const btn = document.getElementById("trace-btn");
    const panel = document.getElementById("trace-panel");
    const status = document.getElementById("run-status");
    if (currentTrace) { currentTrace.destroy(); currentTrace = null; }
    btn.disabled = true;
    status.textContent = "Tracing your code...";
    try {
      const out = await tracePython(content, editor.getValue(), (phase) => {
        status.textContent = phase === "loading" ? "Loading Python engine (first run only)..." : "Tracing your code...";
      });
      status.textContent = "";
      if (out.error || !out.steps || !out.steps.length) {
        panel.innerHTML = `<div class="run-error"><b>Nothing to visualize</b><pre>${esc(out.error || "No steps were recorded. Write some code inside the method first.")}</pre></div>`;
        return;
      }
      currentTrace = mountTrace(panel, out, editor, { input: content.tests[0].rawIn });
      panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (err) {
      status.textContent = "";
      panel.innerHTML = `<div class="run-error"><b>Visualizer failed</b><pre>${esc(err.message || err)}</pre></div>`;
      killWorker();
    } finally {
      btn.disabled = false;
    }
  }
}

// ---------- AI tutor ----------
const LEVEL_NAMES = ["Nudge", "Where it breaks", "The pattern"];

// Tiny safe formatter: escape first, then `code`, **bold**, and line breaks.
function fmtTutor(text) {
  return esc(text)
    .replace(/```[a-z]*\n?([\s\S]*?)```/g, (_, c) => `<pre>${c}</pre>`)
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
    .replace(/\n/g, "<br>");
}

function createTutor(problem, getStatement, getCode) {
  const panel = document.getElementById("tutor");
  let hints = [];      // texts of hints given since the last run
  let lastRun = {};    // failing-test context from the last run
  let review = null;   // review text after a pass
  let loading = false;
  let error = "";

  function paint() {
    panel.hidden = !hints.length && !review && !loading && !error;
    const cards = review !== null
      ? `<div class="tutor-card review"><div class="tutor-label">Code review</div><div>${fmtTutor(review)}</div></div>`
      : hints.map((h, i) => `
          <div class="tutor-card"><div class="tutor-label">Hint ${i + 1} · ${LEVEL_NAMES[i]}</div><div>${fmtTutor(h)}</div></div>`).join("");
    const canMore = review === null && hints.length > 0 && hints.length < 3 && !loading;
    panel.innerHTML = `
      <div class="tutor-head"><span class="tutor-title">✦ AI tutor</span>
        <span class="tutor-sub">${review !== null ? "You passed. Here's a review." : "Hints, not answers"}</span></div>
      ${cards}
      ${loading ? '<div class="tutor-loading">Reading your code<span class="dots"></span></div>' : ""}
      ${error ? `<div class="tutor-error">${esc(error)}</div>` : ""}
      ${canMore ? `<button class="tutor-more">More help → ${LEVEL_NAMES[hints.length]}</button>` : ""}
      ${review === null && hints.length >= 3 ? '<div class="tutor-note">That\'s all the help the tutor gives. Try it now, then hit Run.</div>' : ""}`;
    const more = panel.querySelector(".tutor-more");
    if (more) more.addEventListener("click", () => ask("hint"));
  }

  async function ask(mode, extra = {}) {
    if (loading) return;
    loading = true; error = ""; paint();
    try {
      const res = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode, level: hints.length + 1,
          title: problem.title, difficulty: problem.difficulty, category: problem.category,
          statement: getStatement(), code: getCode(),
          previousHints: hints, ...lastRun, ...extra,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!data) throw new Error("NO_SERVER"); // static server (e.g. python http.server) answered, not server.js
      if (!res.ok) throw new Error(data.error || `Tutor error (${res.status})`);
      if (mode === "review") review = data.text; else hints.push(data.text);
    } catch (err) {
      error = location.protocol === "file:" || err.message === "NO_SERVER" || err instanceof TypeError
        ? "The AI tutor needs its server. Set your AI key at the top of server.js, run npm start in the project folder, then open http://localhost:3000"
        : (err.message || "Tutor unavailable.");
    } finally {
      loading = false; paint();
    }
  }

  return {
    onFail(ctx) { hints = []; review = null; lastRun = ctx; ask("hint"); },
    onPass(total) { hints = []; review = null; lastRun = { total }; ask("review"); },
    hint() {
      if (review !== null) { review = null; hints = []; }
      if (hints.length >= 3) { panel.scrollIntoView({ behavior: "smooth", block: "nearest" }); return; }
      ask("hint");
    },
  };
}

// ---------- review tab ----------
function ratingPreview(card, rating) {
  if (rating === "again") return "now";
  const box = Math.min(nextBox(card, rating), INTERVALS.length - 1);
  return `${INTERVALS[box]}d`;
}

const RATING_TIPS = {
  again: "I blanked — show it again today until it sticks",
  hard: "I recalled it, but with real effort — keep the same gap",
  good: "I recalled it after a moment of thought — move to the next gap",
  easy: "Instant recall — jump two gaps ahead",
};

function reviewHowHtml() {
  const pref = localStorage.getItem("review-how-open");
  const open = pref !== null ? pref === "1" : Object.keys(state.cards).length === 0;
  return `
    <div class="how-review">
      <button id="how-toggle" class="how-toggle" aria-expanded="${open}">
        <span class="how-title">🧠 How Review works</span>
        <span class="how-sub">spaced repetition in 30 seconds</span>
        <span class="how-caret ${open ? "open" : ""}">▾</span>
      </button>
      <div id="how-body" class="how-body" ${open ? "" : "hidden"}>
        <ol class="how-steps">
          <li><b>Recall.</b> Read the problem title and explain the approach and its time/space complexity out loud — no peeking at your code. Stuck? Use “Practice it here”.</li>
          <li><b>Rate honestly.</b> Your rating schedules when this problem comes back. The better you remembered, the longer the gap: 1 → 2 → 4 → 7 → 15 → 30 → 60 → 120 days.</li>
          <li><b>Come back daily.</b> You get up to 10 new problems a day plus everything that’s due. Reviewing right before you’d forget is what makes it stick — and grows your streak.</li>
        </ol>
        <div class="how-ratings">
          <span class="hr again"><b>1 · Again</b> blanked — repeats today</span>
          <span class="hr hard"><b>2 · Hard</b> shaky — same gap</span>
          <span class="hr good"><b>3 · Good</b> solid — next gap</span>
          <span class="hr easy"><b>4 · Easy</b> instant — skips ahead</span>
        </div>
        <p class="how-note">Keys 1–4 work too. Progress is saved in your browser — nothing leaves your machine.</p>
      </div>
    </div>`;
}

function renderReview(view) {
  let body;
  if (!queue.length) {
    const upcoming = Object.values(state.cards).map((c) => c.due).sort()[0];
    const next = upcoming && upcoming > todayStr()
      ? `Next review ${upcoming} (${daysBetween(todayStr(), upcoming)}d).`
      : "Come back tomorrow for more.";
    body = `<div class="card done"><h2>All caught up</h2><p>${next}</p></div>`;
  } else {
    const p = byId[queue[0]];
    const card = state.cards[p.id];
    const buttons = RATINGS.map((r, i) => `
      <button class="rate ${r}" data-rating="${r}" title="${RATING_TIPS[r]}">
        <span class="rate-name">${r[0].toUpperCase() + r.slice(1)}</span>
        <span class="rate-next">${ratingPreview(card, r)}</span>
        <span class="rate-key">${i + 1}</span>
      </button>`).join("");
    body = `
      <div class="card">
        <div class="card-meta">
          <span class="category">${esc(p.category)}</span>
          ${diffBadge(p.difficulty)}
          ${state.solved[p.id] ? '<span class="solved-badge">✓ Solved</span>' : ""}
          <span class="queue-pos" title="Cards left in today's queue">${queue.length} left</span>
        </div>
        <h2>${esc(p.title)}</h2>
        <a class="lc-link" href="#/problem/${p.id}">Practice it here →</a>
        <p class="hint">Recall the approach and complexity out loud, then rate your recall.</p>
        <div class="ratings">${buttons}</div>
      </div>`;
  }
  view.innerHTML = reviewHowHtml() + body + `<button id="reset" class="danger">Reset all progress</button>`;
  const toggle = document.getElementById("how-toggle");
  toggle.addEventListener("click", () => {
    const bodyEl = document.getElementById("how-body");
    const open = bodyEl.hidden;
    bodyEl.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.querySelector(".how-caret").classList.toggle("open", open);
    localStorage.setItem("review-how-open", open ? "1" : "0");
  });
  view.querySelectorAll(".rate").forEach((b) =>
    b.addEventListener("click", () => rate(b.dataset.rating)));
  document.getElementById("reset").addEventListener("click", () => {
    if (!confirm("Reset all review progress and solved status? This cannot be undone.")) return;
    state = { cards: {}, newLog: { date: "", count: 0 }, days: [], solved: {} };
    save();
    queue = buildQueue();
    render();
  });
}

// ---------- router ----------
function cleanup() {
  if (currentTrace) { currentTrace.destroy(); currentTrace = null; }
  if (editor) { editor.toTextArea(); editor = null; }
}

function render() {
  cleanup();
  renderHeader();
  const view = document.getElementById("view");
  view.classList.remove("view-enter");
  void view.offsetWidth;
  view.classList.add("view-enter");
  const hash = location.hash || "#/problems";
  if (hash.startsWith("#/problem/")) renderDetail(view, hash.slice(10));
  else if (hash.startsWith("#/review")) renderReview(view);
  else renderList(view);
}

document.querySelectorAll("nav button").forEach((b) =>
  b.addEventListener("click", () => { location.hash = b.dataset.tab === "review" ? "#/review" : "#/problems"; }));

document.addEventListener("keydown", (e) => {
  if (!location.hash.startsWith("#/review") || e.target.tagName === "INPUT") return;
  const i = ["1", "2", "3", "4"].indexOf(e.key);
  if (i >= 0) rate(RATINGS[i]);
});

window.addEventListener("hashchange", render);
render();
mountChat();