import { checkLine, parseLines, fmtEur, fmtT, SNAPSHOT, daysBetween, dayText } from "./check.js";
import { classify } from "./classify.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LEVEL = { high: "High risk", medium: "Medium risk", low: "Low risk", unknown: "Not rated" };
const POOL = { csq: "own quota", fta_specific: "reserved FTA share", fta_csq_pool: "FTA pool", other: "Other countries", fta_other_pool: "FTA partners pool" };

// Made-up example lines in the shape of a German buyer's export. Not customer data.
const EXAMPLE = `Beschreibung;KN;Ursprung;Schmelzland;Menge t;Wert €/t;Incoterm;Verzollung
Warmband S235JR 3,0 x 1500 mm Coil;7208 38 00;Türkei;Türkei;250;610;CFR;05.01.2027
Rundstahl 42CrMo4 Ø60 blank gezogen;;Indien;Indien;40;980;FCA;20.01.2027
Präzisionsstahlrohr nahtlos E235+N 30x3;7304 31 80;China;China;18;1450;FOB;15.02.2027
Feuerverzinktes Blech DX51D+Z275 1,0 mm;7210 49 00;Korea;Korea;120;820;DDP;10.01.2027
Edelstahlblech 1.4301 2B kaltgewalzt 2 mm;7219 34 90;Taiwan;Taiwan;30;2300;CIF;03.03.2027
Walzdraht SAE1008 5,5 mm;7213 91 10;Ägypten;Ägypten;300;560;CIF;18.12.2026
Sechskantschraube DIN 933 M12x40 8.8;7318 15 88;China;China;5;2100;FOB;20.01.2027`;

let data;

async function load() {
  const [q, categories, access] = await Promise.all(["quotas", "categories", "access"].map((f) => fetch(`data/${f}.json`).then((r) => r.json())));
  const quotas = q.quotas.filter((x) => x.pool !== "ni");
  data = { quotas, categories, access, countries: [...new Set(quotas.filter((x) => x.pool === "csq" || x.pool === "fta_specific").map((x) => x.label))] };
  drawClock();
  fillLedger();
  let t; addEventListener("resize", () => { clearTimeout(t); t = setTimeout(drawClock, 150); });
}

function drawClock() {
  const W = Math.max(320, Math.min(1000, $("clock").clientWidth || 920)), narrow = W < 560;
  const rowH = 84, left = narrow ? 58 : 70, right = narrow ? 64 : 120, top = 18;
  const days = 92, x = (d) => left + (d / days) * (W - left - right);
  const rows = [["2026-07-01", "Q3 2026"], ["2026-10-01", "Q4 2026"]];
  let svg = `<svg viewBox="0 0 ${W} ${top + rowH * 2 + 30}" xmlns="http://www.w3.org/2000/svg">`;
  const stats = [];
  rows.forEach(([k, label], i) => {
    const y0 = top + i * rowH + rowH - 18;
    const gone = data.quotas.map((q) => q.quarters[k]?.days_to_exhaustion).filter((d) => d !== null && d !== undefined);
    const lasted = data.quotas.length - gone.length;
    const day1 = gone.filter((d) => d === 0).length;
    stats.push({ label, day1, gone: gone.length, lasted });
    svg += `<text class="row-label" x="0" y="${y0 + 4}">${label}</text>`;
    svg += `<line class="axis" x1="${left}" x2="${W - right}" y1="${y0 + 8}" y2="${y0 + 8}"/>`;
    const stack = {};
    gone.sort((a, b) => a - b).forEach((d) => {
      const n = (stack[d] = (stack[d] || 0) + 1) - 1;
      const col = Math.floor(n / 9), r = n % 9;
      const step = narrow ? 5 : 6;
      const cx = x(d) + col * step, cy = y0 - r * step;
      svg += `<circle class="dot${d === 0 ? " day1" : ""}" cx="${cx.toFixed(1)}" cy="${cy}" r="2.4"/>`;
    });
    svg += `<text x="${W - right + 8}" y="${y0 + 4}">${lasted} lasted</text>`;
    if (k === "2026-10-01") {
      const cut = x(daysBetween(k, SNAPSHOT));
      svg += `<line class="cutoff" x1="${cut}" x2="${cut}" y1="${y0 - 56}" y2="${y0 + 12}"/><text x="${cut + 4}" y="${y0 - 46}">27 Nov</text>`;
    }
  });
  const yb = top + rowH * 2 + 6;
  (narrow ? [[0, "day 1"], [45, "day 46"], [91, "day 92"]] : [[0, "day 1"], [30, "day 31"], [61, "day 62"], [91, "day 92"]]).forEach(([d, t]) => { svg += `<text x="${x(d)}" y="${yb + 12}" text-anchor="${d === 0 ? "start" : d === 91 ? "end" : "middle"}">${t}</text>`; });
  svg += `</svg>`;
  $("clock").innerHTML = svg;
  const [q3, q4] = stats;
  const both = data.quotas.filter((q) => q.quarters["2026-07-01"]?.days_to_exhaustion === 0 && q.quarters["2026-10-01"]?.days_to_exhaustion === 0);
  const bothT = both.reduce((a, q) => a + q.quarters["2026-10-01"].initial_t, 0);
  const allT = data.quotas.reduce((a, q) => a + q.quarters["2026-10-01"].initial_t, 0);
  $("clock-summary").textContent = `${q3.day1} quotas were used up on the opening day of Q3 and ${q4.day1} on the opening day of Q4 (red dots). ${both.length} were gone on day one both times. Together they hold ${fmtT(bothT)} a quarter, ${Math.round((100 * bothT) / allT)} % of the volume, most of it for Türkiye.`;
}

function fillLedger() {
  const sel = $("cat");
  sel.innerHTML = data.categories.map((c) => `<option value="${c.id}">${esc(c.id)} ${esc(c.name)}</option>`).join("");
  sel.addEventListener("change", () => renderLedger(sel.value));
  renderLedger(data.categories[0].id);
}
const daysText = (h, k) => (!h ? "" : h.days_to_exhaustion === null || h.days_to_exhaustion === undefined ? (k === "2026-10-01" ? "open on 27 Nov" : "lasted") : `day ${h.days_to_exhaustion + 1}`);
function renderLedger(cat) {
  const rows = data.quotas.filter((q) => q.category === cat).sort((a, b) => (a.pool === "csq" ? 0 : 1) - (b.pool === "csq" ? 0 : 1) || b.quarters["2027-01-01"].initial_t - a.quarters["2027-01-01"].initial_t);
  const td = (h, k) => `<td class="${h?.days_to_exhaustion === 0 ? "gone0" : ""}">${daysText(h, k)}</td>`;
  $("ledger").innerHTML = `<table><thead><tr><th>Origin</th><th>Quota</th><th class="num">Per quarter</th><th>Q3 used up</th><th>Q4 used up</th><th class="num">Q4 left on 27 Nov</th></tr></thead><tbody>${rows.map((q) => {
    const q4 = q.quarters["2026-10-01"];
    return `<tr><td>${esc(q.label)}</td><td>${esc(POOL[q.pool])}, ${esc(q.order)}</td><td class="num">${fmtT(q.quarters["2027-01-01"].initial_t)}</td>${td(q.quarters["2026-07-01"], "2026-07-01")}${td(q4, "2026-10-01")}<td class="num">${q4.days_to_exhaustion !== null && q4.days_to_exhaustion !== undefined ? "0 t" : fmtT(q4.balance_t)}</td></tr>`;
  }).join("")}</tbody></table>`;
}

async function aiAttributes(lines) {
  const need = lines.map((l, i) => [i, l]).filter(([, l]) => l.description && String(l.code || "").replace(/\D/g, "").length < 8);
  if (!need.length || !$("use-ai").checked) return {};
  try {
    const r = await fetch("api/extract", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texts: need.map(([, l]) => l.description) }) });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    const out = {};
    need.forEach(([i], k) => { if (j.results[k]?.ok) out[i] = j.results[k].attributes; });
    return out;
  } catch {
    $("status").textContent = "The AI reader did not answer. Descriptions were read with the rules only.";
    return {};
  }
}

function supplierDraft(r, line) {
  return `Betreff: Nachweis Schmelz- und Gießland für ${line.description || line.code}

Guten Tag,

für die Einfuhr in die EU brauchen wir seit dem 1. Oktober 2026 einen prüfbaren Nachweis des Landes, in dem der Stahl erschmolzen und gegossen wurde (Durchführungsverordnung (EU) 2026/1963).

Bitte senden Sie uns vor der Verladung das Werkszeugnis (Mill Test Certificate) mit
- Schmelz- und Gießland
- Schmelznummer (Heat Number)
- Ursprungsland der Ware

Ohne diesen Nachweis lehnt der Zoll die Einfuhr ab.

Danke und viele Grüße`;
}

function render(lines, results) {
  let total = 0;
  const html = results.map((r, i) => {
    const l = lines[i];
    const title = esc(l.description || l.code || `Line ${i + 1}`);
    if (r.status !== "checked") {
      return `<article class="line"><div class="line-head"><p class="line-title">${title}</p><span class="badge none">${r.status === "out_of_scope" ? "No quota applies" : r.status === "exempt" || r.status === "eu" ? "Not affected" : r.status === "none" ? "Always 50 %" : r.status === "banned" ? "Import banned" : "Needs input"}</span></div><p class="verdict">${esc(r.text)}</p></article>`;
    }
    const pays = r.importer.who === "buyer";
    if (pays && (r.level === "high" || r.level === "medium")) total += r.dutyAtRisk;
    const src = { code: "from the CN code", given: "given", description: "guessed from the description (rules)", description_ai: "guessed from the description (AI reader and rules)" }[r.catSource];
    const steps = r.path.steps.map((s) => `${esc(s.quota.label)} (${esc(POOL[s.quota.pool])}, ${esc(s.quota.order)}): Q3 ${dayText(s.quota.quarters["2026-07-01"], "2026-07-01")}, Q4 ${dayText(s.quota.quarters["2026-10-01"], "2026-10-01")}`).join("<br>");
    const alt = r.alternatives.length ? r.alternatives.map((a) => `${esc(a.country)} (${fmtT(a.quarter_t)} a quarter)`).join(", ") : "none of the country quotas in this category lasted both quarters";
    return `<article class="line ${r.level}">
      <div class="line-head"><p class="line-title">${title}</p><span class="badge ${r.level}">${LEVEL[r.level]}</span></div>
      <p class="verdict">${esc(r.text)}</p>
      <dl class="facts">
        <dt>Category</dt><dd>${esc(r.cat)} ${esc(r.catName)}, ${src}${r.catNote ? `. ${esc(r.catNote)}` : ""}</dd>
        <dt>Quota used</dt><dd>${r.path.kind === "either" ? "Either of these, the importer chooses:<br>" : ""}${steps}</dd>
        <dt>Who pays</dt><dd>${esc(r.importer.text)}</dd>
        <dt>Duty if out of quota</dt><dd class="money">${r.value ? fmtEur(r.dutyAtRisk) : "Add tonnes and value per tonne"}${r.value ? ` on a customs value of ${fmtEur(r.value)}` : ""}</dd>
        <dt>Origins that lasted</dt><dd>${alt}</dd>
      </dl>
      ${r.legalNote ? `<p class="note">${esc(r.legalNote)}</p>` : ""}
      ${r.options.length ? `<details><summary>Ways to lower the risk</summary><ul>${r.options.map((o) => `<li>${esc(o)}</li>`).join("")}</ul></details>` : ""}
      <details><summary>Evidence to ask for before shipping</summary><ul>${r.evidence.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>
        <p>Draft for the supplier (German):</p><div class="draft">${esc(supplierDraft(r, l))}</div></details>
    </article>`;
  }).join("");
  $("results").innerHTML = html + (total ? `<p class="totals">Duty you would carry on medium and high risk lines if they miss the quota: ${fmtEur(total)}.</p>` : "");
}

async function run() {
  const lines = parseLines($("lines").value).filter((l) => l.description || l.code);
  if (!lines.length) { $("status").textContent = "Paste at least one line, or load the example lines."; $("results").innerHTML = ""; return; }
  if (lines.length > 30) { $("status").textContent = "Up to 30 lines at a time. Only the first 30 were checked."; lines.length = 30; }
  const btn = $("run"); btn.disabled = true; $("status").textContent = "Checking…";
  const ai = await aiAttributes(lines);
  const results = lines.map((l, i) => checkLine(l, data, classify, ai[i]));
  render(lines, results);
  const checked = results.filter((r) => r.status === "checked").length;
  if (!/did not answer|Up to 30/.test($("status").textContent)) $("status").textContent = `${lines.length} lines read, ${checked} draw on a steel quota.`;
  btn.disabled = false;
}

$("run").addEventListener("click", run);
$("example").addEventListener("click", () => { $("lines").value = EXAMPLE; run(); });
load().catch(() => { $("status").textContent = "Quota data did not load. Reload the page."; });
