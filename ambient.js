// Chill ambient player (bottom-left corner). Every sound is synthesized live with the
// Web Audio API: no audio files, no licensing questions, works offline.
(() => {
  const KEY = "ambient-v1";
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
  const prefs = { volume: saved.volume ?? 0.6, layers: saved.layers || { rain: true }, open: false };
  const savePrefs = () => localStorage.setItem(KEY, JSON.stringify({ volume: prefs.volume, layers: prefs.layers }));

  const LAYERS = [
    { id: "rain", icon: "🌧️", name: "Rain" },
    { id: "lofi", icon: "🎹", name: "Lo-fi keys" },
    { id: "waves", icon: "🌊", name: "Ocean" },
    { id: "brown", icon: "🟤", name: "Brown noise" },
  ];

  let ctx = null, master = null, playing = false;
  const nodes = {}; // id -> { gain, stop() }

  // ---------- sound sources ----------
  function noiseBuffer(kind, seconds = 8) {
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0, b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
        else if (kind === "pink") {
          b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
          d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
        } else d[i] = w;
      }
    }
    return buf;
  }

  function loopNoise(kind) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(kind);
    src.loop = true;
    src.start();
    return src;
  }

  function filter(type, freq, q = 0.7) {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    return f;
  }

  const BUILD = {
    rain(out) {
      // steady downpour: pink noise, band-limited
      const src = loopNoise("pink");
      const hp = filter("highpass", 400), lp = filter("lowpass", 7000);
      const g = ctx.createGain(); g.gain.value = 0.55;
      src.connect(hp).connect(lp).connect(g).connect(out);
      // individual droplets: tiny filtered noise ticks at random times
      const tick = noiseBuffer("white", 0.05);
      const timer = setInterval(() => {
        if (!playing) return;
        for (let i = 0; i < 3; i++) {
          if (Math.random() > 0.6) continue;
          const s = ctx.createBufferSource(); s.buffer = tick;
          const bp = filter("bandpass", 1800 + Math.random() * 4000, 6);
          const dg = ctx.createGain();
          const t = ctx.currentTime + Math.random() * 0.25;
          dg.gain.setValueAtTime(0, t);
          dg.gain.linearRampToValueAtTime(0.25 + Math.random() * 0.3, t + 0.002);
          dg.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
          const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 2 - 1;
          s.connect(bp).connect(dg).connect(pan).connect(out);
          s.start(t); s.stop(t + 0.05);
        }
      }, 250);
      return () => { clearInterval(timer); src.stop(); };
    },

    waves(out) {
      const src = loopNoise("brown");
      const lp = filter("lowpass", 900);
      const g = ctx.createGain(); g.gain.value = 0.25;
      // slow swell: LFO on gain and cutoff, ~9s per wave
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.22;
      const lfoCut = ctx.createGain(); lfoCut.gain.value = 500;
      lfo.connect(lfoGain).connect(g.gain);
      lfo.connect(lfoCut).connect(lp.frequency);
      lfo.start();
      src.connect(lp).connect(g).connect(out);
      return () => { src.stop(); lfo.stop(); };
    },

    brown(out) {
      const src = loopNoise("brown");
      const lp = filter("lowpass", 1000);
      const g = ctx.createGain(); g.gain.value = 0.45;
      src.connect(lp).connect(g).connect(out);
      return () => src.stop();
    },

    lofi(out) {
      // warm, slightly detuned electric-piano chords + soft bass + vinyl crackle
      const bus = ctx.createGain(); bus.gain.value = 0.32;
      const tone = filter("lowpass", 1400);
      const delay = ctx.createDelay(); delay.delayTime.value = 0.38;
      const fb = ctx.createGain(); fb.gain.value = 0.25;
      bus.connect(tone).connect(out);
      tone.connect(delay); delay.connect(fb).connect(delay); delay.connect(out);

      const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
      // Fmaj7 → Em7 → Dm7 → Cmaj7 (voicings in MIDI notes) with bass roots
      const PROG = [
        { notes: [53, 57, 60, 64], bass: 41 },
        { notes: [52, 55, 59, 62], bass: 40 },
        { notes: [50, 53, 57, 60], bass: 38 },
        { notes: [48, 52, 55, 59], bass: 36 },
      ];
      const BAR = 3.2; // seconds per chord (~75 bpm feel)

      function note(freq, t, dur, vol, type = "triangle") {
        for (const detune of [-6, 6]) {
          const o = ctx.createOscillator(); o.type = type;
          o.frequency.value = freq; o.detune.value = detune;
          const e = ctx.createGain();
          e.gain.setValueAtTime(0, t);
          e.gain.linearRampToValueAtTime(vol, t + 0.04);
          e.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.8);
          e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          o.connect(e).connect(bus);
          o.start(t); o.stop(t + dur + 0.05);
        }
      }

      let step = 0, nextTime = ctx.currentTime + 0.1;
      function schedule() {
        while (nextTime < ctx.currentTime + 1.5) {
          const c = PROG[step % PROG.length];
          // lazy strum, slightly behind the beat
          c.notes.forEach((n, i) => note(midi(n), nextTime + i * 0.035 + Math.random() * 0.02, BAR * 0.95, 0.07));
          note(midi(c.bass), nextTime, BAR * 0.9, 0.12, "sine");
          // a soft off-beat re-hit of the top two notes
          c.notes.slice(2).forEach((n) => note(midi(n), nextTime + BAR * 0.62, BAR * 0.35, 0.04));
          step++; nextTime += BAR;
        }
      }
      schedule();
      const timer = setInterval(() => { if (playing) schedule(); else nextTime = ctx.currentTime + 0.1; }, 400);

      // vinyl crackle
      const crackleBuf = noiseBuffer("white", 0.01);
      const crackle = setInterval(() => {
        if (!playing || Math.random() > 0.5) return;
        const s = ctx.createBufferSource(); s.buffer = crackleBuf;
        const hp = filter("highpass", 3000);
        const g = ctx.createGain(); g.gain.value = 0.04 + Math.random() * 0.06;
        s.connect(hp).connect(g).connect(out);
        s.start(ctx.currentTime + Math.random() * 0.1);
      }, 120);
      return () => { clearInterval(timer); clearInterval(crackle); bus.disconnect(); delay.disconnect(); };
    },
  };

  // ---------- engine ----------
  function ensureCtx() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = prefs.volume;
    master.connect(ctx.destination);
  }

  function setLayer(id, on) {
    prefs.layers[id] = on;
    savePrefs();
    if (!ctx) return;
    if (on && !nodes[id]) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.5); // fade in
      gain.connect(master);
      nodes[id] = { gain, stop: BUILD[id](gain) };
    } else if (!on && nodes[id]) {
      const n = nodes[id]; delete nodes[id];
      n.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3); // fade out
      setTimeout(() => { n.stop(); n.gain.disconnect(); }, 1500);
    }
  }

  async function togglePlay() {
    ensureCtx();
    if (!Object.values(prefs.layers).some(Boolean)) prefs.layers.rain = true;
    playing = !playing;
    if (playing) {
      await ctx.resume();
      LAYERS.forEach((l) => setLayer(l.id, Boolean(prefs.layers[l.id])));
      master.gain.setTargetAtTime(prefs.volume, ctx.currentTime, 0.2);
    } else {
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      setTimeout(() => { if (!playing) ctx.suspend(); }, 600);
    }
    paint();
  }

  // ---------- UI ----------
  const root = document.createElement("div");
  root.id = "ambient";
  document.body.appendChild(root);

  function paint() {
    const active = LAYERS.filter((l) => prefs.layers[l.id]).map((l) => l.name).join(" + ") || "Pick a sound";
    root.className = (prefs.open ? "open " : "") + (playing ? "playing" : "");
    root.innerHTML = prefs.open ? `
      <div class="amb-card">
        <div class="amb-head">
          <span class="amb-title">Focus sounds</span>
          <button class="amb-x" title="Minimize">–</button>
        </div>
        <div class="amb-now">${playing ? '<span class="amb-eq"><i></i><i></i><i></i></span>' : ""}${active}</div>
        <div class="amb-layers">
          ${LAYERS.map((l) => `<button class="amb-layer ${prefs.layers[l.id] ? "on" : ""}" data-id="${l.id}">
            <span>${l.icon}</span>${l.name}</button>`).join("")}
        </div>
        <div class="amb-controls">
          <button class="amb-play">${playing ? "❚❚" : "▶"}</button>
          <input class="amb-vol" type="range" min="0" max="1" step="0.01" value="${prefs.volume}" aria-label="Volume" />
        </div>
        <div class="amb-foot">Mix layers · generated live in your browser</div>
      </div>` : `
      <button class="amb-pill" title="Focus sounds">
        ${playing ? '<span class="amb-eq"><i></i><i></i><i></i></span>' : "♪"}
        <span>${playing ? active : "Focus sounds"}</span>
      </button>`;

    const q = (s) => root.querySelector(s);
    if (!prefs.open) { q(".amb-pill").onclick = () => { prefs.open = true; paint(); }; return; }
    q(".amb-x").onclick = () => { prefs.open = false; paint(); };
    q(".amb-play").onclick = togglePlay;
    q(".amb-vol").oninput = (e) => {
      prefs.volume = Number(e.target.value); savePrefs();
      if (master && playing) master.gain.setTargetAtTime(prefs.volume, ctx.currentTime, 0.05);
    };
    root.querySelectorAll(".amb-layer").forEach((b) => b.onclick = () => {
      const on = !prefs.layers[b.dataset.id];
      if (playing) setLayer(b.dataset.id, on); else { prefs.layers[b.dataset.id] = on; savePrefs(); }
      if (!playing && on) togglePlay(); else paint();
    });
  }
  paint();
})();
