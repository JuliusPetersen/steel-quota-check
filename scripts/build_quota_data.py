"""Parse cached TARIC detail pages into public/data/quotas.json and print a summary.
Category is matched from the associated TARIC codes against Annex I of Regulation (EU) 2026/1384."""
import re, html, json, pathlib, datetime as dt, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "details"
QUARTERS = ["2026-07-01", "2026-10-01", "2027-01-01"]

def load_annex1():
    cats = []
    for line in (ROOT / "data/legal/annex1_2026_1384.txt").read_text().splitlines():
        if not line.strip() or line.startswith("#"): continue
        cid, name, vol, codes = [x.strip() for x in line.split("|")]
        cn, _, taric = codes.partition("; T:")
        cats.append(dict(id=cid, name=name, yearly_t=int(vol),
                         cn=[c.replace(" ", "") for c in cn.split(",") if c.strip()],
                         taric=[c.replace(" ", "") for c in taric.split(",") if c.strip()]))
    return cats

def text(p):
    t = p.read_text(errors="ignore")
    t = re.sub(r"<(script|style)[^>]*>.*?</\1>", "", t, flags=re.S)
    t = html.unescape(re.sub(r"<[^>]+>", " ", t))
    return re.sub(r"\s+", " ", t)

def field(t, label, nxt):
    m = re.search(re.escape(label) + r"\s*(.*?)\s*(?:" + "|".join(map(re.escape, nxt)) + ")", t)
    return m.group(1).strip() if m else None

def num_kg(s):
    m = re.match(r"([\d.]+)\s*Kilogram", s or "")
    return float(m.group(1)) if m else None

def date(s):
    m = re.search(r"(\d\d)-(\d\d)-(\d{4})", s or "")
    return dt.date(int(m.group(3)), int(m.group(2)), int(m.group(1))) if m else None

def parse(p):
    t = text(p)
    i = t.find("Order number")
    if i < 0: return None
    t = t[i:]
    origin = field(t, "Origin", ["Initial amount"]) or ""
    origin = re.sub(r"\s*European Union\s*", " ", origin).strip()
    origin = origin.replace("Korea, Republic of (South Korea)", "Korea").replace("Moldova, Republic of", "Moldova")
    rec = dict(
        origin=origin,
        initial_kg=num_kg(field(t, "Initial amount", ["Amount"])),
        amount_kg=num_kg(field(t, "Amount", ["Balance"]) if " Amount " in t else None),
        balance_kg=num_kg(field(t, "Balance", ["Transferred Amount"])),
        exhaustion=date(field(t, "Exhaustion date", ["Critical"])),
        last_allocation=date(field(t, "Last allocation date", ["Total awaiting"])),
        awaiting_kg=num_kg((field(t, "Total awaiting allocation ( indicative )", ["Blocking period"]) or "") + " Kilogram"),
        allocated_pct_last=field(t, "Allocated percentage at the last allocation", ["Associated TARIC code"]),
        transferred_kg=num_kg(field(t, "Transferred Amount", ["To ON", "Closed for"]) or ""),
        taric=re.findall(r"\d{4} \d\d \d\d \d\d", t.split("Associated TARIC code")[-1]),
    )
    # "Amount" follows "Initial amount"; take the second occurrence explicitly
    am = re.search(r"Initial amount [\d.]+ Kilogram Amount ([\d.]+) Kilogram", t)
    rec["amount_kg"] = float(am.group(1)) if am else rec["initial_kg"]
    return rec

def load_orders():
    m = {}
    for line in (ROOT / "data/legal/orders_2026_1457.txt").read_text().splitlines():
        if line.startswith("#") or ":" not in line: continue
        cat, rest = line.split(":")
        for part in rest.split(","):
            a, _, b = part.strip().partition("-")
            for n in range(int(a), int(b or a) + 1): m[f"09.{n}"] = cat.strip()
    return m

def pool(order, origin):
    n = int(order[3:])
    if 9491 <= n <= 9497: return "ni"
    if 9500 <= n <= 9529: return "fta_csq_pool"
    if 9600 <= n <= 9629: return "other"
    if 9700 <= n <= 9760: return "fta_other_pool" if origin == "FTA partners" else "fta_specific"
    return "csq"

def main():
    cats = load_annex1()
    order_cat = load_orders()
    def category(taric_codes):
        codes = {c.replace(" ", "") for c in taric_codes}
        best = None
        for c in cats:
            hits = sum(1 for x in codes if x[:8] in c["cn"] or x in c["taric"])
            if hits and (best is None or hits > best[0]): best = (hits, c["id"])
        return best[1] if best else None
    orders = sorted({p.name.split("_")[1].split(".")[0] for p in RAW.glob("*.html")})
    out = []
    for o in orders:
        row = dict(order=f"{o[:2]}.{o[2:]}", quarters={})
        for q in QUARTERS:
            p = RAW / f"{q}_{o}.html"
            r = parse(p) if p.exists() else None
            if not r: continue
            start = dt.date.fromisoformat(q)
            # TARIC also stamps an exhaustion date when the unused balance is moved to the next quarter.
            # Count it as exhausted only when nothing was transferred.
            transferred = r["transferred_kg"] or 0
            ex = r["exhaustion"] if (r["exhaustion"] and transferred == 0 and (r["balance_kg"] or 0) == 0) else None
            row.setdefault("origin", r["origin"])
            row.setdefault("label", {"fta_csq_pool": "FTA pool for countries whose own quota is used up",
                                     "other": "Other countries", "fta_other_pool": "FTA partners without own quota",
                                     "ni": "Northern Ireland from Great Britain"}.get(pool(row["order"], r["origin"]), r["origin"]))
            row.setdefault("category", order_cat[row["order"]])
            row.setdefault("pool", pool(row["order"], r["origin"]))
            tc = category(r["taric"])
            if tc and tc != row["category"]: print("category mismatch", row["order"], tc, row["category"], file=sys.stderr)
            row["quarters"][q] = dict(
                initial_t=round(r["initial_kg"] / 1000, 1) if r["initial_kg"] is not None else None,
                amount_t=round(r["amount_kg"] / 1000, 1) if r["amount_kg"] is not None else None,
                balance_t=round(r["balance_kg"] / 1000, 1) if r["balance_kg"] is not None else None,
                exhausted_on=ex.isoformat() if ex else None,
                days_to_exhaustion=(ex - start).days if ex else None,
                transferred_t=round(transferred / 1000, 1),
                awaiting_t=round((r["awaiting_kg"] or 0) / 1000, 1),
            )
        out.append(row)
    missing = [r["order"] for r in out if not r.get("category")]
    if missing: print("no category for", missing, file=sys.stderr)
    dest = ROOT / "public" / "data"; dest.mkdir(parents=True, exist_ok=True)
    meta = dict(source="European Commission, TARIC quota consultation", fetched="2026-11-28",
                legal=["Regulation (EU) 2026/1384", "Implementing Regulation (EU) 2026/1457"])
    (dest / "quotas.json").write_text(json.dumps(dict(meta=meta, quotas=out), ensure_ascii=False, indent=1))
    print(len(out), "order numbers written")

if __name__ == "__main__":
    main()
