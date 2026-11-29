import { readFileSync } from "node:fs";
const j = (p) => JSON.parse(readFileSync(new URL(`../public/data/${p}`, import.meta.url)));
const q = j("quotas.json");
export const data = {
  quotas: q.quotas,
  categories: j("categories.json"),
  access: j("access.json"),
  countries: [...new Set(q.quotas.filter((x) => x.pool === "csq" || x.pool === "fta_specific").map((x) => x.label))],
};
