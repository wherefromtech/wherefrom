// Gold-label review tool. Run `pnpm review` (or `node eval/review.mjs`) and open the address it
// prints. Every change is saved straight to eval/drafts.json and eval/checked.json.
// Afterwards run `node eval/build.mjs` to rebuild the cases. Listens on this computer only.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const draftsFile = join(here, "drafts.json");
const checkedFile = join(here, "checked.json");
const port = Number(process.env.PORT ?? 4310);
const LABELS = ["sourced", "interpreted", "reasoning", "none"];

const readJson = (file, fallback) =>
  existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : fallback;
const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) reject(new Error("too large"));
    });
    req.on("end", () => resolve(body ? JSON.parse(body) : {}));
    req.on("error", reject);
  });
}

const server = createServer(async (req, res) => {
  const send = (status, body, type = "application/json") => {
    res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  };
  try {
    if (req.method === "GET" && req.url === "/") return send(200, PAGE, "text/html; charset=utf-8");
    if (req.method === "GET" && req.url === "/api/data") {
      return send(200, { ...readJson(draftsFile, {}), checked: readJson(checkedFile, []) });
    }
    if (req.method === "POST" && req.url === "/api/case") {
      const { id, sentences } = await readBody(req);
      const data = readJson(draftsFile, {});
      const target = data.cases.find((c) => c.id === id);
      if (!target || !Array.isArray(sentences) || sentences.length !== target.sentences.length) {
        return send(400, { error: "unknown case or changed sentence count" });
      }
      target.sentences = target.sentences.map((old, i) => {
        const next = sentences[i];
        const label = LABELS.includes(next.label) ? next.label : old.label;
        const ids = (next.sources ?? []).filter((s) => target.sources.includes(s));
        // The text never changes here, so the splitter alignment stays intact.
        return { text: old.text, label, ...(ids.length ? { sources: ids } : {}) };
      });
      writeJson(draftsFile, data);
      return send(200, { ok: true });
    }
    if (req.method === "POST" && req.url === "/api/checked") {
      const { id, checked } = await readBody(req);
      const set = new Set(readJson(checkedFile, []));
      if (checked) set.add(id);
      else set.delete(id);
      writeJson(checkedFile, [...set].sort());
      return send(200, { ok: true, checked: [...set] });
    }
    send(404, { error: "not found" });
  } catch (error) {
    send(500, { error: String(error) });
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Wherefrom label review: http://localhost:${port}`);
  console.log(
    "Changes save as you go. Press Ctrl+C when you're done, then run: node eval/build.mjs",
  );
});

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Wherefrom label review</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--bg2:#f4f5f7;--ink:#111318;--ink2:#4a4f5a;--line:#e3e5ea;--s:#2e44d8;--i:#c98a00;--r:#e0452c;--hl:rgba(46,68,216,.14)}
@media(prefers-color-scheme:dark){:root{--bg:#0f1115;--bg2:#181b21;--ink:#eceef2;--ink2:#9aa0ab;--line:#2c3039;--s:#8e9bff;--i:#f2b630;--r:#ff7a62;--hl:rgba(142,155,255,.22)}}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
header{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;padding:14px 20px;border-bottom:1px solid var(--line)}
header h1{font-size:17px;margin:0}
.progress{color:var(--ink2)}
nav.cases{display:flex;gap:6px;flex-wrap:wrap;margin-left:auto}
nav.cases button{font:inherit;font-size:13px;padding:4px 9px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink);cursor:pointer}
nav.cases button[aria-current=true]{border-color:var(--ink);font-weight:600}
nav.cases button.done::before{content:"✓ ";color:var(--s)}
main{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:20px;padding:20px}
@media(max-width:900px){main{grid-template-columns:minmax(0,1fr)}}
.case-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 14px;margin-bottom:10px}
.case-head h2{margin:0;font-size:20px}
.row{border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:10px;cursor:pointer}
.row[aria-selected=true]{border-color:var(--ink);box-shadow:0 0 0 1px var(--ink)}
.row .text{margin-bottom:8px}
.row .num{color:var(--ink2);font-size:12px;margin-right:6px}
.controls{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.lab{font:inherit;font-size:13px;display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;border:1px solid var(--line);background:var(--bg);color:var(--ink);cursor:pointer}
.lab[aria-pressed=true]{font-weight:600;border-color:var(--ink);background:var(--bg2)}
.src{font:inherit;font-size:12px;padding:4px 9px;border-radius:8px;border:1px dashed var(--line);background:none;color:var(--ink2);cursor:pointer}
.src[aria-pressed=true]{border-style:solid;border-color:var(--s);color:var(--ink);background:var(--hl)}
.sep{width:1px;height:20px;background:var(--line);margin:0 4px}
aside{position:sticky;top:12px;align-self:start;display:flex;flex-direction:column;gap:12px}
.source{background:var(--bg2);border-radius:12px;padding:12px 14px;white-space:pre-wrap}
.source h3{margin:0 0 6px;font-size:14px}
mark{background:var(--hl);color:inherit;border-radius:3px}
.help{font-size:13px;color:var(--ink2);border:1px solid var(--line);border-radius:12px;padding:10px 14px}
.help b{color:var(--ink)}
kbd{font:12px ui-monospace,monospace;border:1px solid var(--line);border-bottom-width:2px;border-radius:5px;padding:0 5px}
footer{display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:0 20px 28px}
.big{font:inherit;font-weight:600;padding:10px 16px;border-radius:10px;border:1px solid var(--ink);background:var(--ink);color:var(--bg);cursor:pointer;min-height:44px}
.big.secondary{background:none;color:var(--ink);border-color:var(--line)}
.status{color:var(--ink2);font-size:13px}
button:focus-visible{outline:2px solid var(--s);outline-offset:2px}
</style>
</head>
<body>
<header>
  <h1>Wherefrom · gold-label review</h1>
  <span class="progress" id="progress"></span>
  <nav class="cases" id="cases" aria-label="Cases"></nav>
</header>
<main>
  <section>
    <div class="case-head"><h2 id="case-title"></h2><span class="status" id="case-status"></span></div>
    <div id="rows" role="listbox" aria-label="Sentences"></div>
  </section>
  <aside>
    <div class="help">
      <b>Sourced</b> a passage states it; numbers and dates must match. <b>Interpreted</b> follows from passages but isn't stated. <b>AI reasoning</b> no passage supports it; if one <i>contradicts</i> it, tick that source. <b>None</b> nothing to check.<br>
      Keys: <kbd>↑</kbd><kbd>↓</kbd> sentence · <kbd>1</kbd>–<kbd>4</kbd> label · <kbd>A</kbd><kbd>B</kbd><kbd>C</kbd> toggle a source · <kbd>Enter</kbd> mark case checked and go on · <kbd>←</kbd><kbd>→</kbd> case
    </div>
    <div id="sources"></div>
  </aside>
</main>
<footer>
  <button class="big" id="check" type="button"></button>
  <button class="big secondary" id="prev" type="button">Previous case</button>
  <button class="big secondary" id="next" type="button">Next case</button>
  <span class="status" id="saved" aria-live="polite"></span>
</footer>
<script>
{
const LABELS = [["sourced","Sourced"],["interpreted","Interpreted"],["reasoning","AI reasoning"],["none","None"]];
const MARK = {
  sourced: '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4.2" fill="var(--s)"/></svg>',
  interpreted: '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><rect x="2" y="2" width="6" height="6" transform="rotate(45 5 5)" fill="var(--i)"/></svg>',
  reasoning: '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="3.4" fill="none" stroke="var(--r)" stroke-width="1.8"/></svg>',
  none: ''
};
let data = null, checked = new Set(), ci = 0, si = 0, saveTimer = null;
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); Object.assign(n, props); for (const k of kids) n.append(k); return n; };

async function load() {
  const res = await fetch("/api/data");
  const json = await res.json();
  data = { sources: json.sources, cases: json.cases };
  checked = new Set(json.checked);
  ci = Math.max(0, data.cases.findIndex((c) => !checked.has(c.id)));
  render();
}

function words(text) {
  return new Set((text.toLowerCase().match(/[\\p{L}\\p{N}]{4,}/gu) || []));
}

function highlight(container, text, terms) {
  const parts = text.split(/([\\p{L}\\p{N}]+)/u);
  for (const part of parts) {
    if (part.length >= 4 && terms.has(part.toLowerCase())) container.append(el("mark", { textContent: part }));
    else container.append(document.createTextNode(part));
  }
}

function render() {
  const c = data.cases[ci];
  $("progress").textContent = checked.size + " of " + data.cases.length + " cases checked";
  $("cases").replaceChildren(...data.cases.map((x, i) => {
    const b = el("button", { type: "button", textContent: x.id, className: checked.has(x.id) ? "done" : "" });
    b.setAttribute("aria-current", String(i === ci));
    b.onclick = () => { ci = i; si = 0; render(); };
    return b;
  }));
  $("case-title").textContent = c.id + " · " + c.topic;
  $("case-status").textContent = checked.has(c.id) ? "Checked" : "Not checked yet";
  $("check").textContent = checked.has(c.id) ? "Mark as not checked" : "Mark case checked (Enter)";

  $("rows").replaceChildren(...c.sentences.map((s, i) => {
    const row = el("div", { className: "row" });
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(i === si));
    row.onclick = () => { si = i; render(); };
    const text = el("div", { className: "text" }, el("span", { className: "num", textContent: String(i + 1) }), s.text);
    const controls = el("div", { className: "controls" });
    for (const [key, name] of LABELS) {
      const b = el("button", { type: "button", className: "lab" });
      b.innerHTML = MARK[key];
      b.append(name);
      b.setAttribute("aria-pressed", String(s.label === key));
      b.onclick = (e) => { e.stopPropagation(); si = i; setLabel(key); };
      controls.append(b);
    }
    if (s.label !== "none") {
      controls.append(el("span", { className: "sep" }));
      c.sources.forEach((id, k) => {
        const b = el("button", { type: "button", className: "src", textContent: "ABC"[k] + " · " + (data.sources[id].title || id) });
        b.setAttribute("aria-pressed", String((s.sources || []).includes(id)));
        b.onclick = (e) => { e.stopPropagation(); si = i; toggleSource(k); };
        controls.append(b);
      });
    }
    row.append(text, controls);
    return row;
  }));
  $("rows").children[si]?.scrollIntoView({ block: "nearest" });

  const terms = words(c.sentences[si]?.text || "");
  $("sources").replaceChildren(...c.sources.map((id, k) => {
    const s = data.sources[id];
    const box = el("div", { className: "source" }, el("h3", { textContent: "ABC"[k] + " · " + (s.title || id) }));
    highlight(box, s.text, terms);
    return box;
  }));
}

function save() {
  const c = data.cases[ci];
  clearTimeout(saveTimer);
  $("saved").textContent = "Saving…";
  saveTimer = setTimeout(async () => {
    const res = await fetch("/api/case", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: c.id, sentences: c.sentences }) });
    $("saved").textContent = res.ok ? "Saved" : "Couldn't save: is the review server still running?";
  }, 250);
}

function setLabel(key) {
  const s = data.cases[ci].sentences[si];
  s.label = key;
  if (key === "none") delete s.sources;
  save(); render();
}

function toggleSource(k) {
  const c = data.cases[ci], s = c.sentences[si], id = c.sources[k];
  if (!id || s.label === "none") return;
  const set = new Set(s.sources || []);
  set.has(id) ? set.delete(id) : set.add(id);
  s.sources = c.sources.filter((x) => set.has(x));
  if (!s.sources.length) delete s.sources;
  save(); render();
}

async function toggleChecked(andNext) {
  const c = data.cases[ci];
  const want = !checked.has(c.id);
  const res = await fetch("/api/checked", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: c.id, checked: want }) });
  if (!res.ok) { $("saved").textContent = "Couldn't save"; return; }
  checked = new Set((await res.json()).checked);
  if (want && andNext && ci < data.cases.length - 1) { ci++; si = 0; }
  render();
}

$("check").onclick = () => toggleChecked(true);
$("prev").onclick = () => { if (ci > 0) { ci--; si = 0; render(); } };
$("next").onclick = () => { if (ci < data.cases.length - 1) { ci++; si = 0; render(); } };

document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const n = data.cases[ci].sentences.length;
  const k = e.key.toLowerCase();
  if (k === "arrowdown" || k === "j") { si = Math.min(n - 1, si + 1); render(); e.preventDefault(); }
  else if (k === "arrowup" || k === "k") { si = Math.max(0, si - 1); render(); e.preventDefault(); }
  else if (k === "arrowright") { $("next").click(); e.preventDefault(); }
  else if (k === "arrowleft") { $("prev").click(); e.preventDefault(); }
  else if (["1","2","3","4"].includes(k)) { setLabel(LABELS[Number(k) - 1][0]); }
  else if (["a","b","c"].includes(k)) { toggleSource("abc".indexOf(k)); }
  else if (k === "enter") { if (!checked.has(data.cases[ci].id)) toggleChecked(true); e.preventDefault(); }
});

load();
}
</script>
</body>
</html>`;
