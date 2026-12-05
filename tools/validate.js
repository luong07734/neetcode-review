// Validates every problem's test harness by running doocs reference solutions locally.
const fs = require("fs");
const src = ["data.js", "problems-data.js", "runner.js"]
  .map((f) => fs.readFileSync(__dirname + "/../" + f, "utf8")).join("\n");
const gen = eval(src + `
(() => {
  const out = {};
  const missing = [];
  for (const p of PROBLEMS) {
    const c = PROBLEM_CONTENT[p.id];
    const md = fs.readFileSync("/tmp/nc150-cache/" + c.num + ".md", "utf8");
    const blocks = [...md.matchAll(/\\\`\\\`\\\`python\\n([\\s\\S]*?)\\\`\\\`\\\`/g)].map(m => m[1]);
    const want = c.config.design || (["codec", "stringCodec"].includes(c.config.special) ? "Codec" : "Solution");
    const code = blocks.find(b => new RegExp("^class " + want + "\\\\b", "m").test(b));
    if (!code) { missing.push(p.id); continue; }
    out[p.id] = buildScript(c, code);
  }
  return { out, missing };
})()`);
fs.mkdirSync("/tmp/harness-tests", { recursive: true });
for (const [slug, script] of Object.entries(gen.out)) {
  fs.writeFileSync(`/tmp/harness-tests/${slug}.py`, script);
}
console.log("generated:", Object.keys(gen.out).length, "missing:", gen.missing.join(",") || "none");