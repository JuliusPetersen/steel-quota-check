"""Send the EBTI case texts to the local Worker (/api/extract) and save the attributes per BTI reference."""
import json, pathlib, urllib.request, sys
ROOT = pathlib.Path(__file__).resolve().parent
import sys as _s
SET = _s.argv[1] if len(_s.argv) > 1 and not _s.argv[1].startswith("--") else "ebti_cases"
cases = json.loads((ROOT / f"{SET}.json").read_text())
out_path = ROOT / ("llm_attributes.json" if SET == "ebti_cases" else f"llm_attributes_{SET}.json")
out = json.loads(out_path.read_text()) if out_path.exists() and "--fresh" not in sys.argv else {}
todo = [c for c in cases if c["ref"] not in out]
for i in range(0, len(todo), 10):
    batch = todo[i:i + 10]
    req = urllib.request.Request("http://127.0.0.1:8847/api/extract", data=json.dumps({"texts": [c["text"] for c in batch]}).encode(),
                                 headers={"content-type": "application/json"})
    res = json.loads(urllib.request.urlopen(req, timeout=300).read())
    for c, r in zip(batch, res["results"]):
        if r.get("ok"): out[c["ref"]] = r["attributes"]
    out_path.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print(len(out), "of", len(cases), file=sys.stderr)
print("model", res.get("model"))
