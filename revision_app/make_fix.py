"""Create a follow-up fix task from a cross-check report: python revision/make_fix.py <task_id> [effort]
Copies the verify fix table into briefs/<id>_fix.md and queues <base>b_fix (same paths and model, verify off for small fixes)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dispatch as d
tid = sys.argv[1]; effort = sys.argv[2] if len(sys.argv) > 2 else "medium"
v = open(os.path.join(d.REV, "reports", f"{tid}__verify_REPORT.md"), encoding="utf-8").read()
i = v.find("VERDICT"); j = v.find("## Open issues", i)
fx = v[i:j if j > 0 else None]
fid = tid + "_fix"
open(os.path.join(d.REV, "briefs", fid + ".md"), "w", encoding="utf-8").write(
    f"Follow-up to {tid} (report: revision/reports/{tid}_REPORT.md). An independent cross-check found the issues below. Fix every item exactly, "
    "rerun the affected scripts and checks, and update RESULTS.md / PROPOSED_TEXT.md accordingly. Small task: do not start new analyses.\n\n" + fx)
t = d.load(); w = next(x for x in t if x["id"] == tid)
if not any(x["id"] == fid for x in t):
    t.append({"id": fid, "title": "Fix cross-check findings of " + tid, "model": w["model"], "effort": effort, "mode": "write",
              "paths": w["paths"], "network": w.get("network", False), "verify": False, "status": "queued"})
    d.save(t)
print("queued", fid)
