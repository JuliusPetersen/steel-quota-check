"""Turn the annex text files into JSON the page uses (categories, access rules)."""
import json, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parent.parent
L = ROOT / "data" / "legal"
cats = []
for line in (L / "annex1_2026_1384.txt").read_text().splitlines():
    if not line.strip() or line.startswith("#"): continue
    cid, name, vol, codes = [x.strip() for x in line.split("|")]
    cn, _, taric = codes.partition("; T:")
    cats.append(dict(id=cid, name=name, yearly_t=int(vol),
                     cn=[c.replace(" ", "") for c in cn.split(",") if c.strip()],
                     taric=[c.replace(" ", "") for c in taric.split(",") if c.strip()]))
sec, access = None, {"fta_partners": [], "fta_csq_pool": {}, "no_other": {}, "fta_other": {}, "fta_specific": {}}
keys = {"II.1": "fta_partners", "II.2": "fta_csq_pool", "II.3": "no_other", "II.4": "fta_other", "II.5": "fta_specific"}
for line in (L / "annex2_2026_1457_access.txt").read_text().splitlines():
    m = re.match(r"\[(II\.\d)", line)
    if m: sec = keys[m.group(1)]; continue
    if not line.strip() or line.startswith("#") or not sec: continue
    if sec == "fta_partners": access[sec] = [c.strip() for c in line.split(",")]; continue
    country, _, ids = line.partition(":")
    access[sec][country.strip()] = "ALL" if ids.strip() == "ALL" else [i.strip() for i in ids.split(",")]
out = ROOT / "public" / "data"
(out / "categories.json").write_text(json.dumps(cats, ensure_ascii=False, indent=1))
(out / "access.json").write_text(json.dumps(access, ensure_ascii=False, indent=1))
print(len(cats), "categories;", len(access["fta_partners"]), "FTA partners")
