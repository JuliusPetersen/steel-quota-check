"""Fetch EBTI detail pages for the references in data/raw/ebti/refs.txt (German-language BTIs, chapters 72 and 73)."""
import pathlib, time, urllib.request, urllib.parse
ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "ebti"
UA = "Mozilla/5.0 (research script; steel-quota-clock)"
URL = ("https://ec.europa.eu/taxation_customs/dds2/ebti/ebti_details.jsp?Lang=en&selectedReference=&reference={r}"
       "&refcountry=&valstartdate=&valstartdateto=&valenddate=&valenddateto=&suppldate=&nomenc=7208&nomencto=7306"
       "&keywordsearch=&excludekeywordsearch=&descript=&orderby=&totalRecords=673&linkVal=&viewVal=&keywordmatchrule="
       "&specialkeyword=&excludespecialkeyword=&includeinvalid=true")
import sys
for line in (RAW / (sys.argv[1] if len(sys.argv) > 1 else "refs.txt")).read_text().split():
    ref = line.split("|")[0]
    p = RAW / (ref.replace("/", "_") + ".html")
    if p.exists(): continue
    p.write_bytes(urllib.request.urlopen(urllib.request.Request(URL.format(r=urllib.parse.quote(ref, safe="")), headers={"User-Agent": UA}), timeout=60).read())
    time.sleep(0.8)
print("done")
