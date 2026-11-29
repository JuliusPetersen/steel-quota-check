// Static page plus one endpoint: POST /api/extract {texts: [...]} -> product attributes per item text.
import { MODEL, MAX_LINES, extractOne } from "./extract.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/extract") {
      if (request.method !== "POST") return json({ error: "POST only" }, 405);
      let body;
      try { body = await request.json(); } catch { return json({ error: "Send JSON: {\"texts\": [\"...\"]}" }, 400); }
      const texts = Array.isArray(body?.texts) ? body.texts.filter((t) => typeof t === "string" && t.trim()).slice(0, MAX_LINES) : [];
      if (!texts.length) return json({ error: "No item texts sent." }, 400);
      const results = await Promise.all(texts.map(async (t) => {
        try { return { ok: true, attributes: await extractOne(env, t) }; }
        catch (e) { return { ok: false, error: "The model did not answer for this line. The rule-based result is shown instead." }; }
      }));
      return json({ model: MODEL, results });
    }
    return env.ASSETS.fetch(request);
  },
};
