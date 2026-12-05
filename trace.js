// Execution visualizer: step-through player for traced Python runs.
// Renders variables (arrays, dicts, sets, linked lists, trees, objects)
// per step and highlights the current line in the editor.

function mountTrace(container, data, editor, meta) {
  const steps = data.steps;
  let idx = 0, playing = false, timer = null, speed = 1;
  let prevLocals = {}, hlLine = null;

  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  function scalar(v) {
    if (v === null) return '<span class="tv-scalar none">None</span>';
    if (typeof v === "boolean") return `<span class="tv-scalar bool">${v ? "True" : "False"}</span>`;
    if (typeof v === "number") return `<span class="tv-scalar num">${v}</span>`;
    return `<span class="tv-scalar str">"${esc(v)}"</span>`;
  }

  function treeSvg(root) {
    const pos = [];
    let xi = 0, maxD = 0;
    (function walk(n, d) {
      if (!n) return;
      walk(n.left, d + 1);
      const px = xi++ * 40 + 26, py = d * 52 + 26;
      maxD = Math.max(maxD, d);
      pos.push({ n, px, py });
      walk(n.right, d + 1);
    })(root, 0);
    const find = (n) => pos.find((p) => p.n === n);
    let svg = "";
    for (const p of pos) {
      for (const child of [p.n.left, p.n.right]) {
        if (!child) continue;
        const c = find(child);
        svg += `<line x1="${p.px}" y1="${p.py}" x2="${c.px}" y2="${c.py}" stroke="#3d4250" stroke-width="1.5"/>`;
      }
    }
    for (const p of pos) {
      const label = typeof p.n.val === "object" ? "…" : String(p.n.val);
      svg += `<circle cx="${p.px}" cy="${p.py}" r="15" fill="#232733" stroke="#818cf8" stroke-width="1.5"/>` +
        `<text x="${p.px}" y="${p.py + 4}" text-anchor="middle" fill="#e6e6e6" font-size="11">${esc(label.slice(0, 5))}</text>`;
    }
    const w = Math.max(xi * 40 + 12, 60), h = (maxD + 1) * 52 + 12;
    return `<svg class="tv-tree" viewBox="0 0 ${w} ${h}" width="${Math.min(w, 560)}" height="${Math.min(h, 300)}">${svg}</svg>`;
  }

  function renderVal(v) {
    if (v === null || typeof v !== "object") return scalar(v);
    switch (v.t) {
      case "list": case "tuple": {
        const cells = v.v.map((x, i) =>
          `<div class="tv-cell"><span class="tv-idx">${i}</span>${renderVal(x)}</div>`).join("");
        const more = v.n > v.v.length ? `<span class="tv-more">+${v.n - v.v.length} more</span>` : "";
        return `<div class="tv-arr ${v.t}">${cells}${more}</div>`;
      }
      case "dict": {
        const rows = v.v.map(([k, x]) =>
          `<div class="tv-row"><span class="tv-key">${renderVal(k)}</span><span class="tv-arrow">→</span>${renderVal(x)}</div>`).join("");
        const more = v.n > v.v.length ? `<span class="tv-more">+${v.n - v.v.length} more</span>` : "";
        return `<div class="tv-dict">${rows || '<span class="tv-empty">{}</span>'}${more}</div>`;
      }
      case "set": {
        const chips = v.v.map((x) => renderVal(x)).join("");
        return `<div class="tv-set">${chips || '<span class="tv-empty">set()</span>'}</div>`;
      }
      case "listnode": {
        const nodes = v.v.map((n) =>
          `<div class="tv-node">${renderVal(n.val)}${n.random !== undefined ? `<span class="tv-rand">rand: ${n.random === null ? "None" : esc(n.random)}</span>` : ""}</div>`);
        return `<div class="tv-ll">${nodes.join('<span class="tv-next">→</span>')}${v.cycle ? '<span class="tv-next">↻</span>' : '<span class="tv-next">→ None</span>'}</div>`;
      }
      case "tree":
        return v.v ? treeSvg(v.v) : scalar(null);
      case "graphnode":
        return `<div class="tv-obj"><span class="tv-cls">Node(${esc(v.v.val)})</span><div class="tv-row"><span class="tv-key">neighbors</span><span class="tv-arrow">→</span><div class="tv-set">${v.v.neighbors.map((n) => scalar(n)).join("")}</div></div></div>`;
      case "obj": {
        const fields = Object.entries(v.v);
        if (!fields.length) return `<span class="tv-scalar obj">${esc(v.cls)}()</span>`;
        return `<div class="tv-obj"><span class="tv-cls">${esc(v.cls)}</span>${fields.map(([k, x]) =>
          `<div class="tv-row"><span class="tv-key">${esc(k)}</span><span class="tv-arrow">→</span>${renderVal(x)}</div>`).join("")}</div>`;
      }
      case "func": return `<span class="tv-scalar func">ƒ ${esc(v.v)}</span>`;
      case "cycle": return '<span class="tv-scalar cycle">↻ cycle</span>';
      case "deep": return '<span class="tv-scalar deep">…</span>';
      default: return `<span class="tv-scalar">${esc(v.v)}</span>`;
    }
  }

  container.innerHTML = `
    <div class="trace">
      <div class="trace-head">
        <span class="trace-title">⏵ Execution visualizer</span>
        <span class="trace-sub">${esc(meta.input || "")}</span>
        <button class="trace-close ghost">✕ Close</button>
      </div>
      <div class="viz-controls">
        <button class="t-prev" title="Previous step">‹</button>
        <button class="t-play viz-play">▶ Play</button>
        <button class="t-next" title="Next step">›</button>
        <select class="t-speed viz-speed">
          <option value="0.5">0.5×</option>
          <option value="1" selected>1×</option>
          <option value="2">2×</option>
          <option value="4">4×</option>
        </select>
        <input type="range" class="t-slider" min="0" max="${steps.length - 1}" value="0" />
        <span class="t-count viz-count"></span>
      </div>
      <div class="trace-note"></div>
      <div class="trace-body">
        <div class="trace-stack"></div>
        <div class="trace-vars"></div>
      </div>
      ${data.truncated ? '<div class="trace-trunc">Stopped after 1500 steps — try a smaller input or check for an infinite loop.</div>' : ""}
    </div>`;

  const note = container.querySelector(".trace-note");
  const stackEl = container.querySelector(".trace-stack");
  const varsEl = container.querySelector(".trace-vars");
  const count = container.querySelector(".t-count");
  const slider = container.querySelector(".t-slider");
  const playBtn = container.querySelector(".t-play");

  function render() {
    const s = steps[idx];
    if (hlLine !== null) editor.removeLineClass(hlLine, "background", "trace-hl");
    hlLine = s.line - 1;
    editor.addLineClass(hlLine, "background", "trace-hl");
    editor.scrollIntoView({ line: hlLine, ch: 0 }, 60);

    note.innerHTML = s.event === "return"
      ? `<span class="tn-ret">↩ ${esc(s.func)} returned</span> ${renderVal(s.ret)}`
      : `<span class="tn-line">${esc(s.func)} · line ${s.line}</span>`;

    stackEl.innerHTML = '<div class="ts-title">Call stack</div>' +
      s.stack.map((f, i) =>
        `<div class="ts-frame ${i === 0 ? "top" : ""}">${esc(f.func)}<span>line ${f.line}</span></div>`).join("");

    varsEl.innerHTML = Object.entries(s.locals).map(([name, v]) => {
      const json = JSON.stringify(v);
      const changed = prevLocals[name] !== undefined && prevLocals[name] !== json;
      const isNew = prevLocals[name] === undefined;
      return `<div class="tv ${changed || isNew ? "tv-changed" : ""}">
        <span class="tv-name">${esc(name)}</span>
        <div class="tv-val">${renderVal(v)}</div>
      </div>`;
    }).join("") || '<div class="tv-empty">no local variables yet</div>';
    prevLocals = Object.fromEntries(Object.entries(s.locals).map(([k, v]) => [k, JSON.stringify(v)]));

    count.textContent = `step ${idx + 1} / ${steps.length}`;
    slider.value = idx;
  }

  function stop() {
    playing = false;
    clearInterval(timer);
    playBtn.textContent = "▶ Play";
  }
  function goto(i) {
    idx = Math.max(0, Math.min(steps.length - 1, i));
    render();
  }
  function play() {
    if (playing) return stop();
    if (idx >= steps.length - 1) goto(0);
    playing = true;
    playBtn.textContent = "⏸ Pause";
    timer = setInterval(() => {
      if (idx >= steps.length - 1) return stop();
      goto(idx + 1);
    }, 900 / speed);
  }

  container.querySelector(".t-prev").addEventListener("click", () => { stop(); goto(idx - 1); });
  container.querySelector(".t-next").addEventListener("click", () => { stop(); goto(idx + 1); });
  playBtn.addEventListener("click", play);
  slider.addEventListener("input", () => { stop(); goto(Number(slider.value)); });
  container.querySelector(".t-speed").addEventListener("change", (e) => {
    speed = Number(e.target.value);
    if (playing) { stop(); play(); }
  });
  container.querySelector(".trace-close").addEventListener("click", () => destroy());

  function destroy() {
    stop();
    if (hlLine !== null) editor.removeLineClass(hlLine, "background", "trace-hl");
    container.innerHTML = "";
  }

  render();
  return { destroy };
}