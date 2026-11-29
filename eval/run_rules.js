// Category accuracy of the rule classifier on official German BTIs. Truth = category of the BTI's code.
import { readFileSync, writeFileSync } from "node:fs";
import { classify } from "../public/js/classify.js";
import { categoryFromCode } from "../public/js/check.js";
const cats = JSON.parse(readFileSync(new URL("../public/data/categories.json", import.meta.url)));
const set = process.argv[3] || "ebti_cases";
const cases = JSON.parse(readFileSync(new URL(`./${set}.json`, import.meta.url)));
const extractor = process.argv[2] || "rules";
const llm = extractor === "llm" ? JSON.parse(readFileSync(new URL(`./llm_attributes${set === "ebti_cases" ? "" : "_" + set}.json`, import.meta.url))) : null;

const rows = cases.map((c) => {
  const truth = categoryFromCode(c.code, cats);
  const want = truth.status === "ok" ? truth.category : truth.status === "out_of_scope" ? "out" : "split:" + truth.candidates.join("/");
  let r;
  r = llm ? classify(c.text, llm[c.ref] || null) : classify(c.text);
  const got = r.category || (r.outOfScope ? "out" : "none");
  const cands = r.candidates || (r.category ? [r.category] : []);
  const ok = want.startsWith("split:") ? want.slice(6).split("/").includes(got) : got === want || cands.includes(want);
  const exact = ok && cands.length <= 1;
  return { ref: c.ref, code: c.code, want, got, cands, ok, exact, why: r.why };
});
const n = rows.length, ok = rows.filter((r) => r.ok).length, none = rows.filter((r) => r.got === "none").length;
const wrong = rows.filter((r) => !r.ok && r.got !== "none");
const scope = rows.filter((r) => (r.want === "out") !== (r.got === "out") && r.got !== "none").length;
const exact = rows.filter((r) => r.exact).length;
console.log(JSON.stringify({ set, extractor, n, exact, narrowed_to_two: ok - exact, abstained: none, wrong: wrong.length, scope_errors: scope }, null, 0));
writeFileSync(new URL(`./result_${set}_${extractor}.json`, import.meta.url), JSON.stringify(rows, null, 1));
for (const r of wrong) console.log("WRONG", r.ref, r.code, "want", r.want, "got", r.got, "|", r.why);
