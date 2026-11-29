"""Crawl the public TARIC quota list (all origins) for given years. Polite: 1 request/second, cached."""
import re, html, sys, time, json, pathlib, urllib.request
UA = "Mozilla/5.0 (research script; steel-quota-clock)"
BASE = "https://ec.europa.eu/taxation_customs/dds2/taric/quota_list.jsp?Lang=en&Origin=&Year={y}&Expand=true&Offset={o}"
raw = pathlib.Path(__file__).resolve().parent.parent / "data" / "raw" / "list"
raw.mkdir(parents=True, exist_ok=True)
ROW = re.compile(r"(\d{6})\s+(.+?)\s+(\d\d-\d\d-\d{4})\s+(\d\d-\d\d-\d{4})\s+([\d.]+)\s+(\w+)\s+\[More info\]")
def fetch(url, path):
    if path.exists(): return path.read_text(errors="ignore")
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    t = urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "ignore")
    path.write_text(t); time.sleep(1); return t
rows = []
for y in sys.argv[1:]:
    o = 0
    while True:
        t = fetch(BASE.format(y=y, o=o), raw / f"{y}_{o:05d}.html")
        txt = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", t)))
        found = ROW.findall(txt)
        if not found: break
        rows += [dict(order=a, origin=b, start=c, end=d, balance=float(e), unit=f, year=y) for a, b, c, d, e, f in found]
        o += 20
        if o > 6000: break
    print(y, "pages", o // 20, "rows", len(rows), file=sys.stderr)
out = pathlib.Path(__file__).resolve().parent.parent / "data" / "quota_list.json"
out.write_text(json.dumps(rows, indent=0))
print(len(rows))
