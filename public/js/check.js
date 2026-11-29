// Core logic of the steel quota check. Pure functions, no DOM, so the page and the tests share them.
// Legal basis: Regulation (EU) 2026/1384 (quotas, 50 % duty) and Implementing Regulation (EU) 2026/1457 (split, access rules).

export const DUTY = 0.5;
export const SNAPSHOT = "2026-11-27"; // last TARIC quota update in the cached data
export const QUARTERS = [
  { key: "2026-07-01", end: "2026-09-30", label: "Q3 2026" },
  { key: "2026-10-01", end: "2026-12-31", label: "Q4 2026" },
  { key: "2027-01-01", end: "2027-03-31", label: "Q1 2027" },
  { key: "2027-04-01", end: "2027-06-30", label: "Q2 2027" },
];
const EEA = ["Iceland", "Liechtenstein", "Norway"];
const EU = ["Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Finland", "France", "Germany",
  "Greece", "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta", "Netherlands", "Poland", "Portugal",
  "Romania", "Slovakia", "Slovenia", "Spain", "Sweden"];
// Names buyers type, mapped to the names used in the regulation.
const ALIASES = {
  turkey: "Türkiye", "türkei": "Türkiye", turkiye: "Türkiye", tuerkei: "Türkiye", tr: "Türkiye",
  "south korea": "Korea", "republic of korea": "Korea", "südkorea": "Korea", kr: "Korea",
  vietnam: "Viet Nam", vn: "Viet Nam", uk: "United Kingdom", gb: "United Kingdom", "great britain": "United Kingdom",
  "vereinigtes königreich": "United Kingdom", usa: "United States", us: "United States", uae: "United Arab Emirates",
  "vereinigte arabische emirate": "United Arab Emirates", in: "India", indien: "India", cn: "China", tw: "Taiwan",
  jp: "Japan", ua: "Ukraine", ägypten: "Egypt", egypt: "Egypt", brasilien: "Brazil", schweiz: "Switzerland",
  ch: "Switzerland", indonesien: "Indonesia", "südafrika": "South Africa", serbien: "Serbia", "nordmazedonien": "North Macedonia",
  kasachstan: "Kazakhstan", "saudi-arabien": "Saudi Arabia", malaysia: "Malaysia", moldau: "Moldova", algerien: "Algeria",
  australien: "Australia", argentinien: "Argentina", singapur: "Singapore", norwegen: "Norway", island: "Iceland",
  russland: "Russia", "russian federation": "Russia", ru: "Russia", belarus: "Belarus", weißrussland: "Belarus", by: "Belarus",
  deutschland: "Germany", de: "Germany", italien: "Italy", spanien: "Spain", polen: "Poland", frankreich: "France",
};

export function normCountry(raw, known = []) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const k = s.toLowerCase();
  if (ALIASES[k]) return ALIASES[k];
  const hit = [...known, ...EEA, ...EU].find((c) => c.toLowerCase() === k);
  return hit || s.replace(/\b\w/g, (m) => m.toUpperCase());
}

export const digits = (s) => String(s || "").replace(/\D/g, "");

// CN (8 digits) or TARIC (10 digits) to quota category. Some 8-digit codes split into two categories at TARIC level.
export function categoryFromCode(code, categories) {
  const d = digits(code);
  if (d.length < 8) return { status: "short", candidates: [] };
  const cn8 = d.slice(0, 8);
  const byTaric = d.length >= 10 ? categories.filter((c) => c.taric.includes(d.slice(0, 10))) : [];
  if (byTaric.length) return { status: "ok", category: byTaric[0].id, candidates: [byTaric[0].id] };
  const byCn = categories.filter((c) => c.cn.includes(cn8));
  if (byCn.length === 1) return { status: "ok", category: byCn[0].id, candidates: [byCn[0].id] };
  const split = categories.filter((c) => c.taric.some((t) => t.startsWith(cn8)));
  if (split.length) return { status: "needs_taric", candidates: split.map((c) => c.id) };
  return { status: "out_of_scope", candidates: [] };
}

const listed = (table, country, cat) => {
  const v = table[country];
  return v === "ALL" || (Array.isArray(v) && v.includes(cat));
};

// Which quotas a line from `country` in category `cat` can draw on, in the order an importer would use them.
export function quotaPath(cat, country, data) {
  if (EEA.includes(country)) return { kind: "exempt", steps: [] };
  if (["Russia", "Belarus"].includes(country)) return { kind: "banned", steps: [] };
  if (EU.includes(country)) return { kind: "eu", steps: [] };
  const { quotas, access } = data;
  const inCat = quotas.filter((q) => q.category === cat);
  const find = (pool, label) => inCat.find((q) => q.pool === pool && (!label || q.label === label));
  const fta = access.fta_partners.includes(country);
  const own = find("csq", country);
  const specific = find("fta_specific", country);
  if (own) {
    const steps = [{ quota: own, rule: `${country} has its own quota for this category.` }];
    if (listed(access.fta_csq_pool, country, cat)) {
      steps.push({ quota: find("fta_csq_pool"), rule: "When the own quota is used up, the shared FTA pool opens for it." });
    }
    return { kind: "path", steps };
  }
  if (specific) {
    const steps = [{ quota: specific, rule: `${country} has a reserved share inside the FTA part.` }];
    if (listed(access.fta_other, country, cat)) steps.push({ quota: find("fta_other_pool"), rule: "Then the pool for FTA partners without own quota." });
    return { kind: "path", steps };
  }
  // No own quota: the importer chooses between the general and the FTA pool where both are open.
  const options = [];
  if (!listed(access.no_other, country, cat)) options.push({ quota: find("other"), rule: "Open to all countries without own quota." });
  const explicitFta = Object.prototype.hasOwnProperty.call(access.fta_other, country);
  if (fta && (explicitFta ? listed(access.fta_other, country, cat) : access.fta_other["All other FTA partners"] === "ALL")) {
    options.push({ quota: find("fta_other_pool"), rule: "Open to FTA partners without own quota." });
  }
  if (!options.length) return { kind: "none", steps: [] };
  return { kind: "either", steps: options.filter((o) => o.quota) };
}

const day = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const daysBetween = (a, b) => Math.round((day(b) - day(a)) / 864e5);

export function quarterOf(iso) {
  return QUARTERS.find((q) => iso >= q.key && iso <= q.end) || null;
}

// Was the quota still open on day `d` of a past quarter? null = no data for that quarter.
function openOnDay(quota, qkey, d, snapshot) {
  const h = quota.quarters[qkey];
  if (!h) return null;
  if (h.days_to_exhaustion === null || h.days_to_exhaustion === undefined) {
    const elapsed = daysBetween(qkey, snapshot);
    if (elapsed >= 0 && elapsed < d && qkey <= snapshot) return "unknown"; // quarter still running, we have not reached that day
    return true;
  }
  return d < h.days_to_exhaustion || (d === 0 && h.days_to_exhaustion > 0);
}

// Risk for one clearance date. Looks at Q3 and Q4 2026: would a line cleared on the same day of the quarter have found quota?
export function assessTiming(path, clearance, snapshot = SNAPSHOT) {
  const q = quarterOf(clearance);
  if (!q) return { level: "unknown", text: "Clearance date outside July 2026 to June 2027, which the data covers." };
  const steps = path.steps;
  if (q.key <= snapshot && clearance <= q.end && q.key === "2026-10-01") {
    if (clearance < snapshot) return { level: "unknown", text: "Clearance date is in the past." };
    const left = steps.map((s) => s.quota.quarters[q.key]).filter(Boolean);
    const open = left.some((h) => !h.exhausted_on && h.balance_t > 0);
    if (!open) return { level: "high", text: `Out of quota now: every quota this line can use is exhausted for ${q.label}.` };
    const t = left.reduce((a, h) => a + (h.exhausted_on ? 0 : h.balance_t), 0);
    return { level: "medium", text: `Quota still open on ${snapshot} with ${fmtT(t)} left, but it can run out before your date.` };
  }
  const d = daysBetween(q.key, clearance);
  const past = ["2026-07-01", "2026-10-01"].map((k) => {
    const states = steps.map((s) => openOnDay(s.quota, k, d, snapshot));
    if (states.some((x) => x === true)) return true;
    if (states.some((x) => x === "unknown")) return "unknown";
    return false;
  });
  const closed = past.filter((x) => x === false).length;
  const unknown = past.filter((x) => x === "unknown").length;
  const dayOne = steps.every((s) => ["2026-07-01", "2026-10-01"].every((k) => s.quota.quarters[k]?.days_to_exhaustion === 0));
  const when = d === 0 ? "on the opening day" : `on day ${d + 1} of the quarter`;
  if (dayOne) {
    return { level: "high", text: d === 0
      ? "Gone on the opening day in Q3 and Q4 2026. Requests on that day exceeded the volume, so each got only a share in quota and the rest paid 50 %."
      : `Gone on the opening day in Q3 and Q4 2026, so a line cleared ${when} would have paid 50 %.` };
  }
  // Q4 ran out earlier than Q3 (or Q3 lasted): pressure is rising, so a clean history is not enough for "low".
  const rising = steps.some((s) => {
    const a = s.quota.quarters["2026-07-01"]?.days_to_exhaustion, b = s.quota.quarters["2026-10-01"]?.days_to_exhaustion;
    return b !== null && b !== undefined && (a === null || a === undefined || b < a);
  });
  if (closed === 2) return { level: "high", text: `A line cleared ${when} would have found no quota in Q3 or Q4 2026.` };
  if (closed === 1) return { level: "medium", text: `A line cleared ${when} would have found quota in one of the last two quarters, not in the other.` };
  if (unknown) return { level: "medium", text: `Quota was left ${when} in Q3 2026; Q4 2026 has not reached that day yet.` };
  if (rising) return { level: "medium", text: `A line cleared ${when} would have found quota in both Q3 and Q4 2026, but the quota ran out earlier in Q4 than in Q3.` };
  return { level: "low", text: `A line cleared ${when} would have found quota in both Q3 and Q4 2026.` };
}

export const OPTIONS = [
  "Declare on the opening day of the quarter. Everyone else does too, so expect only a share in quota.",
  "Hold the goods in a customs warehouse and release them into free circulation when a quarter has room. Duty is suspended while they are stored.",
  "Switch to an origin whose quota lasted, if the supplier has the steel melted and poured there.",
  "Ask for DDP or a clause that puts the out-of-quota duty on the supplier.",
];

export function dayText(h, qkey, snapshot = SNAPSHOT) {
  if (!h) return "no data";
  if (h.days_to_exhaustion === 0) return "used up on day 1";
  if (h.days_to_exhaustion !== null && h.days_to_exhaustion !== undefined) return `used up on day ${h.days_to_exhaustion + 1}`;
  const q = QUARTERS.find((x) => x.key === qkey);
  return q && snapshot < q.end ? `still open on ${snapshot.slice(8, 10)}.${snapshot.slice(5, 7)}.` : "lasted the quarter";
}

export function importer(incoterm) {
  const t = String(incoterm || "").trim().toUpperCase().slice(0, 3);
  if (t === "DDP") return { who: "supplier", text: "DDP: the supplier imports and pays the duty. Expect it in the price or a duty clause." };
  if (!t) return { who: "unknown", text: "No Incoterm given. Under every Incoterm except DDP you are the importer." };
  const freight = ["EXW", "FCA", "FAS", "FOB"].includes(t) ? " Customs value includes freight and insurance to the EU border, so the duty base is higher than the price." : "";
  return { who: "buyer", text: `${t}: you (or your customs agent) import, so the 50 % is your cost.${freight}` };
}

export function meltAndPour(origin, melt) {
  const m = String(melt || "").trim();
  const notes = [
    "Since 1 Oct 2026 the importer must provide a Mill Test Certificate with the melt-and-pour country and the heat number. Without verifiable evidence the import is rejected (Implementing Regulation (EU) 2026/1963, Art. 1 and 2).",
    "Without a mill certificate, invoices, delivery notes or long-term supplier declarations count only if they show both items, and only until 30 Sep 2027.",
  ];
  if (!m) notes.push("Melt-and-pour country unknown. Ask the supplier before shipping, not at the border.");
  else if (m !== origin) {
    notes.push(`Melted in ${m}, origin ${origin}. The quota follows non-preferential origin, so check that the work done in ${origin} really confers origin.`);
    if (EU.includes(m)) notes.push(`The steel was melted in the EU. If the processing in ${origin} did not change its origin, Art. 4(2) of Implementing Regulation (EU) 2026/1457 still treats it like goods from ${origin}.`);
  }
  return notes;
}

// Same category, other origins whose own quota lasted longest in Q3 and Q4 2026.
export function alternatives(cat, country, data, n = 3) {
  return data.quotas
    .filter((q) => q.category === cat && q.pool === "csq" && q.label !== country)
    .map((q) => {
      const h = ["2026-07-01", "2026-10-01"].map((k) => q.quarters[k]?.days_to_exhaustion);
      return { q, lasted: h.filter((x) => x === null || x === undefined).length, t: q.quarters["2027-01-01"]?.initial_t || 0 };
    })
    .filter((a) => a.lasted === 2)
    .sort((a, b) => b.t - a.t)
    .slice(0, n)
    .map((a) => ({ country: a.q.label, quarter_t: a.t }));
}

export function fmtT(t) {
  return `${Math.round(t).toLocaleString("en-GB")} t`;
}
export function fmtEur(v) {
  return `€${Math.round(v).toLocaleString("en-GB")}`;
}

// Full check of one line: { description, code, category (optional override), origin, melt, tonnes, price, incoterm, clearance }
// `classify(text, modelAttributes)` is the description classifier; `model` holds attributes from the LLM, if any.
const RANK = { high: 3, medium: 2, low: 1, unknown: 0 };
export function checkLine(line, data, classify, model) {
  const origin = normCountry(line.origin, data.countries);
  const melt = normCountry(line.melt, data.countries);
  let cats = [], catSource = null, catNote = "";
  if (line.category) { cats = [line.category]; catSource = "given"; }
  else if (digits(line.code).length >= 8) {
    const r = categoryFromCode(line.code, data.categories);
    if (r.status === "ok") { cats = [r.category]; catSource = "code"; }
    else if (r.status === "needs_taric") { cats = r.candidates; catSource = "code"; catNote = `This CN code splits into categories ${r.candidates.join(" and ")} by TARIC suffix. Both are checked; the 10-digit TARIC code settles it.`; }
    else if (r.status === "out_of_scope") return { origin, status: "out_of_scope", text: "This code is not in Annex I of Regulation (EU) 2026/1384, so no steel quota and no 50 % duty apply under it." };
  }
  if (!cats.length && classify && line.description) {
    const g = classify(line.description, model);
    if (g.category) { cats = g.candidates || [g.category]; catSource = model ? "description_ai" : "description"; catNote = g.why; }
    else if (g.outOfScope) return { origin, status: "out_of_scope", catSource: model ? "description_ai" : "description", text: g.why + " Read from the description only; confirm with the CN code." };
    else return { origin, status: "unclassified", text: g.why || "Could not tell the product from the description. Add the CN code." };
  }
  if (!cats.length) return { origin, status: "unclassified", text: "Add a CN code or a description." };
  if (!origin) return { origin, cat: cats[0], status: "no_origin", text: "Add the country of origin." };
  const per = cats.map((cat) => {
    const path = quotaPath(cat, origin, data);
    const timing = path.kind === "path" || path.kind === "either"
      ? (line.clearance ? assessTiming(path, line.clearance) : { level: "unknown", text: "Add the expected customs clearance date." })
      : null;
    return { cat, path, timing };
  });
  const worst = per.reduce((a, b) => (RANK[b.timing?.level] || 0) > (RANK[a.timing?.level] || 0) ? b : a);
  const cat = worst.cat, path = worst.path;
  const category = data.categories.find((c) => c.id === cat);
  const base = { origin, melt, cat, cats, catName: category?.name, catSource, catNote };
  if (path.kind === "exempt") return { ...base, status: "exempt", text: `${origin} is in the EEA. The steel measure does not apply.` };
  if (path.kind === "banned") return { ...base, status: "banned", level: "high", text: `EU sanctions prohibit importing these steel products from ${origin} (Council Regulation (EU) No 833/2014 for Russia, No 765/2006 for Belarus). No quota applies.` };
  if (path.kind === "eu") return { ...base, status: "eu", text: "EU origin: no import, no quota." };
  if (path.kind === "none") return { ...base, status: "none", level: "high", text: `${origin} has no quota it can use in this category, so every tonne pays 50 %.` };
  const value = (+line.tonnes || 0) * (+line.price || 0);
  return {
    ...base,
    status: "checked",
    path,
    level: worst.timing.level,
    text: worst.timing.text + (cats.length > 1
      ? (per.every((p) => p.timing?.level === worst.timing.level) ? ` Same result for categories ${cats.join(" and ")}.` : ` Shown for category ${cat}, the riskier of ${cats.join(" and ")}.`)
      : ""),
    importer: importer(line.incoterm),
    options: worst.timing.level === "high" || worst.timing.level === "medium" ? OPTIONS : [],
    legalNote: line.clearance >= "2027-01-01" ? "The country split in Implementing Regulation (EU) 2026/1457 applies until 31 December 2026. TARIC already lists the Q1 2027 volumes, but the act for 2027 was not published by 27 November." : "",
    dutyAtRisk: value * DUTY,
    value,
    evidence: meltAndPour(origin, melt),
    alternatives: alternatives(cat, origin, data),
  };
}

// Paste from Excel (tab) or CSV (; or ,). Header names in German or English.
const HEAD = {
  description: /^(desc|beschreibung|artikel|material|bezeichnung|item|text|produkt)/i,
  code: /^(cn|hs|taric|zolltarif|kn|code|warennummer)/i,
  origin: /^(origin|ursprung|herkunft|land|country)/i,
  melt: /^(melt|schmelz)/i,
  tonnes: /^(t$|tonnes|tons|tonnen|menge|qty|quantity|gewicht)/i,
  price: /^(price|preis|eur|€|value|wert)/i,
  incoterm: /^(incoterm|lieferbed|terms)/i,
  clearance: /^(clear|verzoll|eta|date|datum|ankunft|arrival)/i,
};
export function parseLines(text) {
  const rows = String(text || "").split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
  if (!rows.length) return [];
  const sep = rows[0].includes("\t") ? "\t" : rows[0].includes(";") ? ";" : ",";
  const cells = rows.map((r) => r.split(sep).map((c) => c.trim()));
  const header = cells[0].map((h) => Object.keys(HEAD).find((k) => HEAD[k].test(h)) || null);
  const hasHeader = header.filter(Boolean).length >= 2;
  const order = hasHeader ? header : ["description", "code", "origin", "melt", "tonnes", "price", "incoterm", "clearance"];
  return (hasHeader ? cells.slice(1) : cells).map((c) => {
    const o = {};
    order.forEach((k, i) => { if (k) o[k] = c[i] ?? ""; });
    o.tonnes = num(o.tonnes); o.price = num(o.price); o.clearance = isoDate(o.clearance);
    return o;
  });
}
function num(s) {
  const t = String(s ?? "").replace(/[^\d,.-]/g, "");
  if (!t) return 0;
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return +t.replace(/\./g, ""); // 1.200 or 12.500 = German thousands
  // 1.234,5 (German) or 1,234.5 (English)
  const de = /,\d{1,2}$/.test(t) || (t.includes(".") && t.includes(",") && t.lastIndexOf(",") > t.lastIndexOf("."));
  return +(de ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, ""));
}
export function isoDate(s) {
  const t = String(s || "").trim();
  let m = t.match(/^(\d{4})-(\d\d)-(\d\d)$/);
  if (m) return t;
  m = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "";
}
