"""Fetch TARIC quota detail pages for the 283 order numbers of Implementing Regulation (EU) 2026/1457.
Order numbers 09.9491-9497, 09.9500-9529, 09.9600-9629, 09.9700-9760, 09.9801-9955. Polite: ~1 request/second, cached in data/raw/details.
Usage: python3 scripts/crawl_details.py 2026-07-01 2026-10-01 2027-01-01 [--refresh 2026-10-01]"""
import sys, time, pathlib, urllib.request, urllib.error
ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "details"; RAW.mkdir(parents=True, exist_ok=True)
UA = "Mozilla/5.0 (research script; steel-quota-clock)"
URL = "https://ec.europa.eu/taxation_customs/dds2/taric/quota_tariff_details.jsp?Lang=en&StartDate={d}&Code={c}"
ORDERS = [f"0{n}" for r in [(99491, 99497), (99500, 99529), (99600, 99629), (99700, 99760), (99801, 99955)] for n in range(r[0], r[1] + 1)]
args = sys.argv[1:]
refresh = set(args[args.index("--refresh") + 1:]) if "--refresh" in args else set()
dates = [a for a in args if a[:2] == "20" and a not in refresh] + sorted(refresh)
for d in dates:
    for c in ORDERS:
        p = RAW / f"{d}_{c}.html"
        if p.exists() and d not in refresh: continue
        for attempt in range(3):
            try:
                t = urllib.request.urlopen(urllib.request.Request(URL.format(d=d, c=c), headers={"User-Agent": UA}), timeout=60).read()
                p.write_bytes(t); break
            except (urllib.error.URLError, TimeoutError) as e:
                print("retry", d, c, e, file=sys.stderr); time.sleep(5)
        time.sleep(0.8)
    print("done", d, file=sys.stderr)
