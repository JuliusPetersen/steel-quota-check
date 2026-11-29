"""Back-test of the core assumption: does the day a quota ran out in Q3 2026 predict Q4 2026?
For every quota and every day of Q4 already observed (day 0 to 56, data to 27 Nov), compare
"open on that day in Q3" with "open on that day in Q4". Country quotas and pools, Northern Ireland excluded."""
import json, pathlib
d = json.loads((pathlib.Path(__file__).resolve().parent.parent / "public/data/quotas.json").read_text())["quotas"]
qs = [q for q in d if q["pool"] != "ni"]
OBS = 57  # days 0..56 of Q4 observed by 27 Nov
def open_on(x, day): return x is None or day < x
pairs = pred_open = pred_open_closed = pred_closed = pred_closed_open = 0
for q in qs:
    a = q["quarters"]["2026-07-01"]["days_to_exhaustion"]; b = q["quarters"]["2026-10-01"]["days_to_exhaustion"]
    for day in range(OBS):
        pairs += 1
        if open_on(a, day):
            pred_open += 1
            if not open_on(b, day): pred_open_closed += 1
        else:
            pred_closed += 1
            if open_on(b, day): pred_closed_open += 1
day1_q4 = [q for q in qs if q["quarters"]["2026-10-01"]["days_to_exhaustion"] == 0]
also_q3 = [q for q in day1_q4 if q["quarters"]["2026-07-01"]["days_to_exhaustion"] == 0]
earlier = [q for q in qs if q["quarters"]["2026-10-01"]["days_to_exhaustion"] is not None and (q["quarters"]["2026-07-01"]["days_to_exhaustion"] is None or q["quarters"]["2026-10-01"]["days_to_exhaustion"] < q["quarters"]["2026-07-01"]["days_to_exhaustion"])]
out = dict(quotas=len(qs), quota_days=pairs,
           q3_said_open=pred_open, of_which_closed_in_q4=pred_open_closed, false_comfort_rate=round(pred_open_closed / pred_open, 3),
           q3_said_closed=pred_closed, of_which_open_in_q4=pred_closed_open,
           q4_day_one=len(day1_q4), q4_day_one_also_q3=len(also_q3), ran_out_earlier_in_q4=len(earlier))
print(json.dumps(out))
(pathlib.Path(__file__).resolve().parent / "backtest.json").write_text(json.dumps(out, indent=1))
