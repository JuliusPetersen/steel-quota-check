// Rule-based guess of the quota category from a buyer's item text (German or English).
// Two steps: extract attributes (form, steel type, process, coating, size), then map them to Annex I of Regulation (EU) 2026/1384.
// The same mapping runs on attributes an LLM extracts (see worker), so both extractors can be compared on one test set.

const has = (t, re) => re.test(t);

// Steel type from grade names and material numbers (EN 10027).
export function steelType(t) {
  if (has(t, /\b1\.4\d{3}\b|\bx\d+cr|\bx\d+crni|\b(aisi|sus)\s?3\d\d|\b30[1-9]l?\b|\b31[0-7]l?\b|\b4[0-4]\dl?\b|edelstahl|nichtrostend|rostfrei|stainless|\binox\b|\bv[24]a\b|duplex/i)) return "stainless";
  if (has(t, /\b1\.[2-8]\d{3}\b|\b\d{2}(crmo|crni|mncr|crmov|nicrmo|mnb|crv|simn|cr)\d?\b|42crmo4|34crnimo6|16mncr5|20mncr5|100cr6|51crv4|elektroband|electrical steel|siliz|silicon steel|legiert(?!e?r? baustahl)|alloy steel|\balloyed\b|werkzeugstahl|tool steel|schnellarbeit|high[- ]speed steel|\bhss\b/i)) return "alloy";
  if (has(t, /\b1\.0\d{3}\b|\b1\.1\d{3}\b|\bs\d{3}(j[r02]|n|m|ml|mc)?\b|\bdc0\d\b|\bdd1\d\b|\bdx5\d\b|\bc\d{2}e?\b|\b11smnpb?\d+\b|\be\d{3}\b|\bst\s?\d{2}\b|\bp\d{3}(gh|nh)?\b|\bl\d{3}\b|baustahl|unlegiert|non[- ]alloy|mild steel|carbon steel|kohlenstoffstahl|automatenstahl|free[- ]cutting|b500|bst\s?500/i)) return "non_alloy";
  return null;
}

export function sizes(t) {
  const num = (s) => +String(s).replace(",", ".");
  const out = {};
  let m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*[x×*]\s*(\d+(?:[.,]\d+)?)(?:\s*(?:mm)?\s*[x×*]\s*(\d+(?:[.,]\d+)?))?/i);
  if (m) out.dims = [m[1], m[2], m[3]].filter(Boolean).map(num);
  const gap = "\\s*(?:von|of|:|=)?\\s*(?:mehr als|more than|über|ca\\.?|etwa)?\\s*";
  m = t.match(new RegExp("(?:\\bt\\s*=|stärke|dicke|wanddicke|wall thickness|thickness)" + gap + "(\\d+(?:[.,]\\d+)?)", "i")) || t.match(/(\d+(?:[.,]\d+)?)\s*mm\b(?!\s*[x×*])/i);
  if (m) out.thickness = num(m[1]);
  m = t.match(new RegExp("(?:ø|⌀|außendurchmesser|aussendurchmesser|outside diameter|outer diameter|durchmesser|diameter|\\bod\\b)" + gap + "(\\d+(?:[.,]\\d+)?)", "i"));
  if (m) out.diameter = num(m[1]);
  m = t.match(new RegExp("(?:breite|width)" + gap + "(\\d+(?:[.,]\\d+)?)", "i"));
  if (m) out.width = num(m[1]);
  return out;
}

export function extract(text) {
  const t = ` ${String(text || "").toLowerCase()} `;
  const a = { _raw: String(text || ""), type: steelType(t), coil: has(t, /nicht in rollen|not in coils|tafel|platten?\b|grobblech|quarto|zugeschnitten|cut[- ]to[- ]length/) ? false : has(t, /coil|\bband\b|bandstahl|in rollen|\brolle\b|\bstrip\b|spaltband/) };
  a.plate = has(t, /grobblech|quartoblech|heavy plate|quarto|\bplate\b|blechtafel|\btafeln?\b/);
  if (has(t, /spundwand|sheet pil/)) a.form = "sheet_piling";
  else if (has(t, /eisenbahnschiene|\bschienen?\b|\brails?\b|weichenzunge|fishplate|schienenlasche/) && !has(t, /stromschiene|kupferschiene|führungsschiene|guide rail|profilschiene/)) a.form = "rail";
  else if (has(t, /halbzeug|vorblock|vormaterial|brammen?\b|knüppel|\bbillets?\b|\bblooms?\b|\bslabs?\b|semi-finished|ingot|rohblock/)) a.form = "semi";
  else if (has(t, /schraube|\bmuttern?\b|\bbolzen\b|\bbolts?\b|\bnuts?\b|screws?\b|washers?\b|unterlegscheibe|\bniete?n?\b|rivets?\b|druckfeder|zugfeder|\bsprings?\b|\bketten?\b|\bchains?\b|gussteil|castings?\b|schmiedeteil|forgings?\b|flansche?\b|flanges?\b|fittings?\b|rohrbogen|elbows?\b|zeichnungsteil|baugruppe|assembly|stahlkonstruktion|behälter|\btanks?\b/)) a.form = "article";
  else if (has(t, /rohr|tube|pipe|hohlprofil|hollow section|\bmsh\b|\bvkt\b|vierkantrohr|rechteckrohr|quadratrohr/)) a.form = "tube";
  else if (has(t, /walzdraht|wire rod|drahtstab|maschinendraht/)) a.form = "wire_rod";
  else if (has(t, /draht|\bwire\b/)) a.form = "wire";
  else if (has(t, /blech|elektroband|electrical steel|sheet|plate|platte|\bband\b|bandstahl|\bstrip\b|coil|spaltband|tafel|weißblech|tinplate|feinblech|grobblech|quarto|\bfl\.?\b|flachstahl|flat bar|breitflach/)) a.form = has(t, /flachstahl|flat bar|breitflach/) ? "bar" : "flat";
  else if (has(t, /\bhea\b|\bheb\b|\bhem\b|\bipe\b|\bipn\b|\bupn?\b|\bupe\b|\bhe ?\d|i-?träger|h-?träger|u-?profil|u-?stahl|träger|beam|channel|winkel|angle|\bl-?profil|t-?profil|t-?stahl|section|profil/)) a.form = "section";
  else if (has(t, /betonstahl|rebar|bewehrung|baustahlmatte|b500|bst\s?500/)) a.form = "rebar";
  else if (has(t, /rund|round|stab|stange|\bbar\b|bars|vierkant|sechskant|hexagon|square bar|blankstahl|bright bar|welle|shaft/)) a.form = "bar";
  a.rebar = has(t, /betonstahl|betonstab|rebar|bewehrung|gerippt|rippen|ribbed|b500|bst\s?500/);
  a.process = has(t, /kaltgewalzt|cold[- ]rolled|\bcr\b|\bdc0\d\b|kaltband/) ? "cold_rolled"
    : has(t, /warmgewalzt|hot[- ]rolled|\bhr\b|warmband|\bs\d{3}/) ? "hot_rolled"
    : has(t, /gezogen|drawn|blank|bright|geschält|peeled|geschliffen|ground|kaltgefertigt|cold[- ]finished|\bh9\b|\bh11\b|\bh10\b/) ? "cold_finished"
    : has(t, /geschmiedet|forged/) ? "forged"
    : has(t, /kaltgeformt|kalt geformt|cold[- ]formed|abgekantet|gekantet|aus flachgewalzten|from flat[- ]rolled|kaltprofil|rollprofiliert|roll[- ]formed/) ? "cold_formed" : null;
  if (has(t, /kaltgeformt|kalt geformt|cold[- ]formed|aus flachgewalzten|from flat[- ]rolled|kaltprofil|rollprofiliert|roll[- ]formed/) && a.process !== "cold_formed" && has(t, /profil|section/)) a.process = "cold_formed";
  a.coating = has(t, /weißblech|tinplate|verzinnt|tinned|\betp\b|\becc[s]?\b|chromed tin-free|tfs/) ? "tin"
    : has(t, /lackiert|bandbeschichtet|organic|painted|coil[- ]coated|pre[- ]?painted|\bpp?gi\b|kunststoffbeschichtet/) ? "organic"
    : has(t, /elektrolytisch verzinkt|electro[- ]?galv|\bzne\b|\bdc0\d\s*\+?ze/) ? "electro_zinc"
    : has(t, /verzinkt|galvani|\bdx5\d\b|\+z\d|\bz\d{3}\b|zink|aluzink|galvalume|\+az|\bhdg\b|feuerverzinkt|\bgi\b|\bgl\b|\+za|magnelis|zm\d/) ? "zinc"
    : has(t, /plattiert|clad/) ? "clad" : null;
  a.electrical = has(t, /elektroband|elektroblech|electrical steel|\bm\d{3}-\d{2}|non[- ]oriented|\bnicht kornorientiert|motorenblech|dynamo/);
  a.goes = has(t, /kornorientiert(?! nicht)|grain[- ]oriented|\bgoes\b|\bcrgo\b/) && !has(t, /nicht kornorientiert|non[- ]oriented/);
  a.seamless = has(t, /nahtlos|seamless|\bsmls\b/) ? true : has(t, /geschweißt|welded|\berw\b|längsnaht|spiral|\bhfi\b|\bsaw\b/) ? false : null;
  a.threaded = has(t, /gewinde|threaded|muffe|socket|\bgas(rohr)?\b|siederohr|en 10255|din 2440/);
  a.worked = has(t, /geschliffen|entzundert|poliert|gelocht|perforiert|ground\b|polished|perforated|descaled|gebürstet|brushed|geprägt|embossed/);
  a.linePipe = has(t, /line pipe|leitungsrohr|api 5l|pipeline/);
  a.hollow =has(t, /hohlprofil|hollow section|\bmsh\b|vierkantrohr|rechteckrohr|quadratrohr|\brhs\b|\bshs\b|en 10219|en 10210/);
  Object.assign(a, sizes(t));
  return a;
}

// Attributes to category. Returns { category, why } or { outOfScope, why } or { category: null, why }.
export function mapToCategory(a) {
  const why = [];
  if (!a.form) return { category: null, why: "No product form found (sheet, bar, wire, tube, section)." };
  if (a.form === "semi") return { outOfScope: true, why: "Semi-finished steel (slabs, blooms, billets) is not in Annex I." };
  if (a.form === "article") return { outOfScope: true, why: "Finished or semi-finished article (fasteners, castings, forgings, parts). Not in Annex I today; the Commission must assess downstream products by 30 June 2027." };
  if (a.form === "sheet_piling") return { category: "18", why: "Sheet piling." };
  if (a.form === "rail") return { category: "19", why: "Railway material." };
  if (a.form === "rebar" || a.rebar) return { category: "13", why: "Reinforcing bar." };
  const st = a.type;
  if (a.form === "wire_rod") return st === "stainless" ? { category: "15", why: "Stainless wire rod." } : { category: "16", why: "Wire rod (non-alloy or other alloy)." };
  if (a.form === "wire") {
    if (st === "stainless") return { outOfScope: true, why: "Stainless wire (7223) is not in Annex I. The Commission assesses adding it by 31 Dec 2026." };
    if (st === "alloy") return { outOfScope: true, why: "Alloy wire (7229) is not in Annex I. The Commission assesses adding it by 31 Dec 2026." };
    return { category: "28", why: "Non-alloy wire." + (st ? "" : " Steel type not stated; assumed non-alloy.") };
  }
  if (a.form === "tube") {
    if (a.seamless === true) return st === "stainless" ? { category: "22", why: "Seamless stainless tube." } : { category: "24", why: "Seamless tube, not stainless." };
    if (a.hollow) return { category: "21", why: "Welded square or rectangular hollow section." };
    const od = a.diameter || (a.dims && a.dims[0]);
    if (a.seamless === false && od > 406.4) {
      return a.linePipe ? { category: "25A", why: "Large welded line pipe for oil or gas, over 406.4 mm." } : { category: "25B", why: "Large welded tube over 406.4 mm, not line pipe." };
    }
    const small = !od || od <= 168.3;
    if (a.seamless !== true && st !== "stainless" && small && (a.threaded || a.coating === "zinc" || a.coating === "electro_zinc")) {
      return a.seamless === false
        ? { category: "20", why: "Welded non-alloy tube up to 168.3 mm, threaded, socketed or galvanised (7306 30 41 to 77)." }
        : { category: "20", candidates: ["20", "24"], why: "Threaded or galvanised tube up to 168.3 mm: welded means 20, seamless 24. Not stated." };
    }
    if (a.seamless === false) return { category: "26", why: "Other welded tube." };
    return { category: st === "stainless" ? "22" : "24", candidates: st === "stainless" ? ["22", "26"] : ["24", "26"], why: "Tube, but not stated whether seamless or welded. Both quotas are checked." };
  }
  if (a.form === "section") {
    if (st === "stainless") return { category: "14", why: "Stainless section." };
    if (a.process === "cold_formed") return { outOfScope: true, why: "Cold-formed sections (7216 61 to 69) are not in Annex I." };
    const h = a.dims ? a.dims[0] : a.diameter;
    const big = /\b(he|ipe|ipn|upn?|upe|hea|heb|hem|u-?profil|i-?profil|h-?profil|u-?stahl|i-?träger|h-?träger)\s?-?\s?(\d{2,4})/i.exec(a._text || "") || /(?:höhe|height)\s*(?:von|of)?\s*(\d{2,4})/i.exec(a._text || "");
    const height = big ? +(big[2] || big[1]) : h;
    if (st === "alloy") return { category: "12", why: "Alloy section (7228 70)." };
    if (height >= 80) return { category: "17", why: "U, I or H section, 80 mm or more high." };
    return { category: "12", why: "Section under 80 mm or other shape (merchant bars and light sections)." };
  }
  if (a.form === "bar") {
    if (st === "stainless") return { category: "14", why: "Stainless bar." };
    if (a.process === "forged") return { outOfScope: true, why: "Forged bars (7214 10, 7228 40) are not in Annex I. The Commission assesses adding them by 31 Dec 2026." };
    if (a.process === "cold_finished") return { category: "27", why: "Cold-finished (drawn, peeled, ground) bar." };
    if (a.process === "hot_rolled") return { category: "12", why: "Hot-rolled bar (merchant bars)." };
    return { category: "12", candidates: ["12", "27"], why: "Bar, but not stated whether hot-rolled (12) or cold-finished (27). Both quotas are checked." };
  }
  if (a.form === "flat") {
    const thick = a.thickness ?? (a.dims ? Math.min(...a.dims) : undefined);
    const dims = a.dims || [];
    const width = a.width ?? (dims.length >= 2 ? Math.max(...dims.slice(0, 2).filter((x) => x !== thick), 0) : undefined);
    const narrow = width !== undefined && width > 0 && width < 600;
    if (a.coating === "tin") return { category: "6", why: "Tin mill product." };
    if (a.coating === "organic") return { category: "5", why: "Organic coated (painted) sheet." };
    if (a.electrical && (a._text ? /elektro|electrical|motorenblech|dynamo|m\d{3}-\d{2}|kornorient|grain/i.test(a._text) : true)) {
      if (a.goes) return { outOfScope: true, why: "Grain-oriented electrical steel is not in Annex I." };
      return st === "alloy" || !st ? { category: "3B", why: "Non-oriented electrical sheet, alloy (silicon) grade." } : { category: "3A", why: "Electrical sheet, non-alloy." };
    }
    if (st === "stainless") {
      if (a.process === "cold_rolled") return { category: "9", why: "Cold-rolled stainless sheet or strip." };
      if (a.coil !== true && thick > 10 && !narrow) return { category: "10", why: "Hot-rolled stainless plate, over 10 mm, not in coils." };
      if (a.process === "hot_rolled" && !a.worked) return { category: "8", why: "Hot-rolled stainless sheet or strip." };
      return { category: "9", candidates: ["9", "8"], why: a.worked ? "Stainless flat product worked after rolling (ground, polished, perforated) usually falls under 7219 90 or 7220 90, category 9. Both quotas are checked." : "Stainless sheet; process not stated. Cold-rolled (9) is more common, hot-rolled is 8. Both are checked." };
    }
    if (a.coating === "electro_zinc") return { category: "4B", why: "Electrolytically zinc-coated sheet." };
    if (a.coating === "zinc") return { category: "4A", candidates: ["4A", "4B"], why: "Hot-dip coated sheet. 4A covers one chemistry (TARIC suffix 20 or 30), 4B the rest. Both quotas are checked; give the 10-digit code to narrow it." };
    if (a.coating === "clad") return { category: "7", why: "Clad plate (7210 90 30)." };
    if (a.process === "cold_rolled") return { category: "2", why: "Cold-rolled sheet." };
    if (!narrow && a.coil !== true && (thick > 10 || (a.plate && thick === undefined))) return { category: "7", why: "Plate over 10 mm, not in coils (quarto plate)." };
    if (a.worked && a.process !== "cold_rolled") return { category: "7", candidates: ["7", "1A"], why: "Hot-rolled sheet worked after rolling (ground, descaled, perforated) can fall under 7208 90, which the regulation puts in category 7. Both quotas are checked." };
    if (a.process === "hot_rolled" || thick >= 3) return { category: "1A", why: "Hot-rolled sheet or strip." + (a.process ? "" : " Process not stated; assumed hot-rolled at 3 mm or more.") };
    if (thick !== undefined && thick < 3) return { category: "2", why: "Sheet under 3 mm; process not stated, assumed cold-rolled." };
    return { category: null, why: "Flat product found but not whether hot- or cold-rolled or coated." };
  }
  return { category: null, why: "Could not map the product." };
}

// Facts the rules read reliably from keywords; the model is not asked for them or tends to over-set them.
const STEEL_WORD = /stahl|steel|eisen|iron|inox|blech|rohr|tube|pipe|draht|wire|stab|\bbar|profil|section|coil|band|plate|sheet|träger|beam|1\.[0-4]\d{3}|\bs[23]\d5/i;
const RULE_ONLY = ["plate", "rebar", "hollow", "threaded", "linePipe", "electrical", "goes", "worked"];
const MODEL_FIELDS = ["form", "type", "process", "coating", "coil", "seamless", "thickness", "width", "diameter"];

export function merge(rules, model) {
  const a = { ...rules };
  for (const k of MODEL_FIELDS) if (model && model[k] !== undefined && model[k] !== null) a[k] = model[k];
  if (["semi", "rail", "sheet_piling"].includes(rules.form)) a.form = rules.form;
  // Without any steel word in the text, do not trust a product form the model came up with.
  if (!rules.form && !STEEL_WORD.test(rules._raw || "")) delete a.form;
  if (rules.process === "cold_formed") a.process = "cold_formed";
  for (const k of RULE_ONLY) a[k] = rules[k];
  return a;
}

export function classify(text, model) {
  const a = model ? merge(extract(text), model) : extract(text);
  a._text = String(text || "");
  const r = mapToCategory(a);
  return { ...r, attributes: a };
}
