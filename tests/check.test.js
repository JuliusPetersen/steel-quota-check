import test from "node:test";
import assert from "node:assert/strict";
import { data } from "./data.js";
import { categoryFromCode, quotaPath, assessTiming, importer, checkLine, parseLines, isoDate, normCountry } from "../public/js/check.js";
import { classify } from "../public/js/classify.js";

test("every order number has a category and three quarters", () => {
  assert.equal(data.quotas.length, 283);
  for (const q of data.quotas) {
    assert.ok(q.category, q.order);
    assert.ok(q.quarters["2026-07-01"] && q.quarters["2026-10-01"] && q.quarters["2027-01-01"], q.order);
  }
});

test("quarterly volumes add up to the yearly volume in Annex II of 2026/1384", () => {
  for (const c of data.categories) {
    const sum = data.quotas.filter((q) => q.category === c.id).reduce((a, q) => a + q.quarters["2027-01-01"].initial_t, 0);
    assert.ok(Math.abs(sum * 4 - c.yearly_t) / c.yearly_t < 0.005, `${c.id}: ${sum * 4} vs ${c.yearly_t}`);
  }
});

test("CN codes map to categories, splits and out-of-scope codes are flagged", () => {
  assert.equal(categoryFromCode("7208 51 20", data.categories).category, "7");
  assert.equal(categoryFromCode("72085120100", data.categories).category, "7");
  assert.equal(categoryFromCode("7304 41 00", data.categories).category, "22");
  assert.deepEqual(categoryFromCode("7210 49 00", data.categories).candidates.sort(), ["4A", "4B"]);
  assert.equal(categoryFromCode("7210 49 00 80", data.categories).category, "4B");
  assert.equal(categoryFromCode("7318 15 88", data.categories).status, "out_of_scope");
  assert.equal(categoryFromCode("7214 10 00", data.categories).status, "out_of_scope");
  assert.equal(categoryFromCode("72", data.categories).status, "short");
});

test("access rules follow Annex II of 2026/1457", () => {
  const tr = quotaPath("1A", "Türkiye", data);
  assert.equal(tr.kind, "path");
  assert.deepEqual(tr.steps.map((s) => s.quota.order), ["09.9801", "09.9500"]);
  const cn = quotaPath("1A", "China", data); // no own quota in 1A, China is not an FTA partner
  assert.equal(cn.kind, "either");
  assert.deepEqual(cn.steps.map((s) => s.quota.pool), ["other"]);
  const jp = quotaPath("4A", "Japan", data); // reserved share in the FTA part
  assert.equal(jp.steps[0].quota.order, "09.9716");
  const mx = quotaPath("2", "Mexico", data); // FTA partner without own quota, not listed by name
  assert.deepEqual(mx.steps.map((s) => s.quota.pool).sort(), ["fta_other_pool", "other"]);
  assert.equal(quotaPath("1A", "Norway", data).kind, "exempt");
  assert.equal(quotaPath("1A", "Germany", data).kind, "eu");
  const cn12 = quotaPath("12", "China", data); // own quota, no FTA pool, no Other countries
  assert.deepEqual(cn12.steps.map((s) => s.quota.order), ["09.9878"]);
});

test("timing uses Q3 and Q4 history", () => {
  const tr = quotaPath("1A", "Türkiye", data);
  const r = assessTiming(tr, "2027-01-15");
  assert.equal(r.level, "high");
  const kr = quotaPath("16", "Korea", data);
  assert.ok(["low", "medium", "high"].includes(assessTiming(kr, "2027-02-01").level));
  assert.equal(assessTiming(tr, "2025-01-01").level, "unknown");
});

test("Incoterm decides who imports", () => {
  assert.equal(importer("DDP Hamburg").who, "supplier");
  assert.equal(importer("FOB Mumbai").who, "buyer");
  assert.match(importer("FOB").text, /freight/);
  assert.equal(importer("").who, "unknown");
});

test("a full line gives a euro figure and evidence", () => {
  const r = checkLine({ code: "7208 51 20", origin: "Turkey", tonnes: 100, price: 650, incoterm: "CIF", clearance: "2027-01-20" }, data, classify);
  assert.equal(r.status, "checked");
  assert.equal(r.origin, "Türkiye");
  assert.equal(r.dutyAtRisk, 32500);
  assert.ok(r.evidence.length >= 2);
  const ns = checkLine({ code: "7318 15 88", origin: "China" }, data, classify);
  assert.equal(ns.status, "out_of_scope");
});

test("paste parsing handles German numbers, dates and headers", () => {
  const rows = parseLines("Beschreibung;KN;Ursprung;Schmelzland;Menge t;Preis €/t;Incoterm;Verzollung\nGrobblech S355;7208 51 20;Türkei;Türkei;120;1.234,50;FCA;15.01.2027");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].price, 1234.5);
  assert.equal(rows[0].clearance, "2027-01-15");
  assert.equal(normCountry(rows[0].origin), "Türkiye");
  assert.equal(isoDate("3/2/27"), "2027-02-03");
  assert.deepEqual(parseLines(""), []);
});

test("bad input does not throw", () => {
  for (const l of [{}, { origin: "Atlantis", code: "7208 51 20" }, { description: "???" }, { code: "abc" }]) {
    assert.doesNotThrow(() => checkLine(l, data, classify));
  }
});

test("two candidate categories: the riskier one is shown", () => {
  const r = checkLine({ code: "7210 49 00", origin: "Türkiye", tonnes: 10, price: 800, clearance: "2027-01-10" }, data, classify);
  assert.deepEqual(r.cats.sort(), ["4A", "4B"]);
  assert.equal(r.status, "checked");
  assert.match(r.text, /riskier|Same result/);
});

test("sanctioned origins are flagged, not given a quota", () => {
  const r = checkLine({ code: "7208 38 00", origin: "Russland", clearance: "2027-01-10" }, data, classify);
  assert.equal(r.status, "banned");
});

test("German thousands separators are read as thousands", () => {
  const rows = parseLines("Beschreibung;KN;Ursprung;Schmelzland;Menge t;Preis €/t;Incoterm;Verzollung\nBlech;7208 51 20;Türkei;Türkei;1.200;610;CIF;10.01.2027\nBlech;7208 51 20;Türkei;Türkei;12.500;1.234,50;CIF;10.01.2027");
  assert.equal(rows[0].tonnes, 1200);
  assert.equal(rows[1].tonnes, 12500);
  assert.equal(rows[1].price, 1234.5);
});

test("a quota that ran out earlier in Q4 than in Q3 is never rated low", () => {
  const rising = data.quotas.find((q) => {
    const a = q.quarters["2026-07-01"].days_to_exhaustion, b = q.quarters["2026-10-01"].days_to_exhaustion;
    return q.pool === "csq" && b !== null && a !== null && b > 5 && b < a;
  });
  if (!rising) return;
  const r = assessTiming({ kind: "path", steps: [{ quota: rising }] }, "2027-01-02");
  assert.notEqual(r.level, "low");
});
