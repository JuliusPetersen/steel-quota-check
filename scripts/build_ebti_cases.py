"""Turn cached EBTI pages into eval/ebti_cases.json. The goods description is cut before the sentence that states
the classification, so the answer does not leak into the test input."""
import re, html, json, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "ebti"
LEAK = re.compile(r"(Die Ware ist|Die Waren sind|Die Ware wird|Einreihung|einzureihen|Codenummer|Unterposition|Position \d|Kapitel \d|KN-Code|Zolltarif|Allgemeinen Vorschriften|AV \d|Die Einreihung|eingereiht|Die vorliegende Ware|ist als .{0,80}(anzusehen|einzureihen))", re.I)
cases = []
REFS, OUT = (sys.argv[1], sys.argv[2]) if len(sys.argv) > 2 else ("refs.txt", "ebti_cases.json")
LANGS = set(sys.argv[3].split(",")) if len(sys.argv) > 3 else None
for line in (RAW / REFS).read_text().split():
    ref, code = line.split("|")
    p = RAW / (ref.replace("/", "_") + ".html")
    if not p.exists(): continue
    t = p.read_text(errors="ignore")
    t = re.sub(r"<(script|style)[^>]*>.*?</\1>", "", t, flags=re.S)
    t = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", t)))
    m = re.search(r"Description of goods (.*?) Keywords", t)
    if not m: continue
    desc = m.group(1).strip()
    lang = re.search(r"Language (\w\w)", t)
    sentences = re.split(r"(?<=[.!?])\s+", desc)
    kept = []
    for s in sentences:
        if LEAK.search(s): break
        kept.append(s)
    text = " ".join(kept).strip()
    if len(text) < 15: continue
    if LANGS and (not lang or lang.group(1) not in LANGS): continue
    cases.append(dict(ref=ref, code=code, lang=lang.group(1) if lang else None, text=text[:900]))
(ROOT / "eval" / OUT).write_text(json.dumps(cases, ensure_ascii=False, indent=1))
print(len(cases), "cases")
