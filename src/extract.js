// LLM extraction of product attributes from a free-text item description. The legal mapping stays in public/js/classify.js.
export const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
export const MAX_CHARS = 600;
export const MAX_LINES = 30;

export const SCHEMA = {
  type: "object",
  properties: {
    form: { type: ["string", "null"], enum: ["flat", "bar", "section", "wire_rod", "wire", "tube", "rebar", "sheet_piling", "rail", "article", null] },
    type: { type: ["string", "null"], enum: ["stainless", "alloy", "non_alloy", null] },
    process: { type: ["string", "null"], enum: ["hot_rolled", "cold_rolled", "cold_finished", "forged", "cold_formed", null] },
    coating: { type: ["string", "null"], enum: ["tin", "organic", "electro_zinc", "zinc", "clad", null] },
    coil: { type: "boolean" },
    electrical: { type: "boolean" },
    goes: { type: "boolean" },
    seamless: { type: ["boolean", "null"] },
    threaded: { type: "boolean" },
    hollow: { type: "boolean" },
    linePipe: { type: "boolean" },
    rebar: { type: "boolean" },
    thickness: { type: ["number", "null"] },
    width: { type: ["number", "null"] },
    diameter: { type: ["number", "null"] },
  },
  required: ["form", "type", "process", "coating", "coil", "seamless"],
};

export const PROMPT = `You read item descriptions from steel purchase orders and certificates (German or English) and return only facts stated or clearly implied.
Fields:
- form: flat (sheet, plate, strip, coil, Blech, Band), bar (round, square, hexagon, flat bar, Stab, Stange, Flachstahl), section (H, I, U, angle, T, Profil, Träger), wire_rod (hot-rolled rod in irregular coils, Walzdraht), wire (cold-drawn wire, Draht), tube (Rohr, pipe, hollow section), rebar, sheet_piling, rail, article (finished parts: screws, castings, forgings, springs, assemblies).
- type: stainless (>=10.5 % Cr, 1.4xxx, X5CrNi, Edelstahl), alloy (other alloy steel, e.g. 42CrMo4, 1.2xxx-1.8xxx, silicon electrical steel, tool steel), non_alloy (S235, S355, DC01, C45, 1.0xxx, 1.1xxx). null if unknown.
- process: hot_rolled, cold_rolled (flat products), cold_finished (drawn, peeled, ground bars), forged, cold_formed (sections formed from sheet). null if unknown.
- coating: tin, organic (painted, plastic-coated), electro_zinc, zinc (hot-dip zinc, Al-Zn, Zn-Mg), clad. null if none.
- coil: true if in coils. electrical: electrical steel. goes: grain-oriented. seamless: true/false/null.
- threaded: threaded or socketed pipe. hollow: square or rectangular hollow section. linePipe: line pipe for oil or gas.
- thickness, width, diameter in mm (outside diameter for tubes). null if not stated.
Do not guess customs codes. Return JSON only.`;


export async function extractOne(env, text) {
  const out = await env.AI.run(MODEL, {
    messages: [{ role: "system", content: PROMPT }, { role: "user", content: text.slice(0, MAX_CHARS) }],
    response_format: { type: "json_schema", json_schema: SCHEMA },
    temperature: 0,
    max_tokens: 300,
  });
  const r = out && out.response;
  const obj = typeof r === "string" ? JSON.parse(r) : r;
  return sanitize(obj);
}

// Keep only known keys and allowed values, so the rules never see free text from the model.
export function sanitize(o) {
  const clean = {};
  if (!o || typeof o !== "object") return clean;
  for (const [k, spec] of Object.entries(SCHEMA.properties)) {
    const v = o[k];
    if (spec.enum) clean[k] = spec.enum.includes(v) ? v : null;
    else if (spec.type === "boolean" || (Array.isArray(spec.type) && spec.type.includes("boolean"))) clean[k] = typeof v === "boolean" ? v : null;
    else clean[k] = typeof v === "number" && isFinite(v) && v > 0 && v < 10000 ? v : null;
  }
  for (const k of Object.keys(clean)) if (clean[k] === null) delete clean[k];
  return clean;
}

