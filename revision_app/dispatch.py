"""Revision dispatcher: Claude orchestrates, Codex accounts do the work.

  python revision/dispatch.py limits              usage of every Codex account (5-hour and weekly windows)
  python revision/dispatch.py status              rewrite revision/TASKS.md from tasks.json and print it
  python revision/dispatch.py run <task_id>       run one task on the free account with most headroom (blocks; run in background)
  python revision/dispatch.py resume <task_id> [msg.md] [--same-account]   continue the same Codex conversation (another account by default),
                                                  optionally sending msg.md instead of the default 'continue' message
  python revision/dispatch.py commit <task_id>    commit the task's allowed paths to the local git repo (after review)

tasks.json entry: {"id","title","model","effort","mode":"write|read","paths":[...allowed paths...],"network":bool,
                   "verify":bool,"verify_of":id|null,"status","account","started","finished","report"}
Brief = revision/briefs/_contract.md + revision/briefs/<id>.md. Worker writes revision/reports/<id>_REPORT.md.
If verify is true, a read-only cross-check task "<id>__verify" runs afterwards on the other model family.
No secret is ever printed: the Discord webhook is read from credentials/ and only used for the POST.
"""
import datetime, glob, json, os, re, shutil, subprocess, sys, time, urllib.request, zoneinfo

REV = os.path.dirname(os.path.abspath(__file__))          # the work folder holding this script, tasks.json, briefs/, reports/
ROOT = os.environ.get("FLEET_ROOT") or os.path.dirname(REV)  # project root = parent of the work folder
TASKS = os.path.join(REV, "tasks.json")
RELAY = os.path.expanduser("~/.claude/skills/codex-delegate/scripts/relay.mjs")
HOME = os.path.expanduser("~")
# Fleet = ~/.codex_* homes only (30 Nov 2026: w01-w12 working, res01-res04 reserve). ~/.codex is the user's own Codex and is not used.
ACCOUNTS = {os.path.basename(h)[len(".codex_"):]: h for h in sorted(glob.glob(os.path.join(HOME, ".codex_*")))
                                                    if os.path.isfile(os.path.join(h, "auth.json"))}


def account_id(name):
    try:
        return json.load(open(os.path.join(ACCOUNTS[name], "auth.json"))).get("tokens", {}).get("account_id") or name
    except Exception:
        return name


def group(name):
    """All homes that log in to the same ChatGPT account (e.g. an export that duplicates main). They share one limit."""
    me = account_id(name)
    return [n for n in ACCOUNTS if account_id(n) == me]


def primary(name):
    return group(name)[0]


EXHAUSTED = os.path.join(HOME, ".codex_fleet_exhausted.json")  # shared across projects: an exhausted account is exhausted everywhere


def exhausted():
    try:
        d = json.load(open(EXHAUSTED))
    except Exception:
        d = {}
    return {k: v for k, v in d.items() if v > time.time()}


def mark_exhausted(name, hours=5):
    d = exhausted()
    for n in group(name):
        d[n] = time.time() + hours * 3600
    json.dump(d, open(EXHAUSTED, "w"))
CAIRO = zoneinfo.ZoneInfo("Africa/Cairo")
now = lambda: datetime.datetime.now(CAIRO)


def load():
    return json.load(open(TASKS, encoding="utf-8"))


def save(tasks):
    tmp = TASKS + ".tmp"
    json.dump(tasks, open(tmp, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    os.replace(tmp, TASKS)
    write_board(tasks)


def update(tid, **kw):
    """Read-modify-write under a lock file, so parallel dispatcher processes never overwrite each other's fields."""
    lock = TASKS + ".lock"
    for _ in range(240):
        try:
            fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        except FileExistsError:
            if time.time() - os.path.getmtime(lock) > 60:  # stale lock
                os.remove(lock)
            time.sleep(0.25)
            continue
        try:
            tasks = load()
            t = next(x for x in tasks if x["id"] == tid)
            t.update(kw)
            save(tasks)
            return t
        finally:
            os.close(fd)
            os.remove(lock)
    raise RuntimeError("could not lock tasks.json")


def usage(name):
    """Latest rate_limits seen in this account's session logs: (primary%, secondary%, primary_reset, secondary_reset)."""
    files = sorted((f for n in group(name) for f in glob.glob(os.path.join(ACCOUNTS[n], "sessions", "*", "*", "*", "*.jsonl"))),
                   key=os.path.getmtime)
    t = time.time()
    for f in reversed(files[-15:]):
        for line in reversed(open(f, encoding="utf-8", errors="replace").read().splitlines()):
            if '"rate_limits"' not in line:
                continue
            try:
                rl = json.loads(line).get("payload", {}).get("rate_limits") or {}
            except json.JSONDecodeError:
                continue
            p, s = rl.get("primary") or {}, rl.get("secondary") or {}
            pu = 0 if p.get("resets_at", 0) < t else p.get("used_percent", 0)
            su = 0 if s.get("resets_at", 0) < t else s.get("used_percent", 0)
            return pu, su, p.get("resets_at"), s.get("resets_at")
    return 0, 0, None, None


def busy(name):
    g = group(name)
    return any(t.get("status") == "running" and t.get("account") in g for t in load())


def pick(exclude=()):
    best = None
    excl = {n for e in exclude if e in ACCOUNTS for n in group(e)}
    for name, home in ACCOUNTS.items():
        if name != primary(name) or name in excl or name in exhausted() or not os.path.isfile(os.path.join(home, "auth.json")) or busy(name):
            continue
        pu, su, _, _ = usage(name)
        if pu >= 85 or su >= 90:
            continue
        score = max(pu, su)
        if best is None or score < best[0]:
            best = (score, name)
    return best and best[1]


WHAM = "https://chatgpt.com/backend-api/wham/rate-limit-reset-credits"


def _wham(name, url, body=None):
    """Call the ChatGPT reset-credit API as this account. The token is read from auth.json and never printed."""
    t = json.load(open(os.path.join(ACCOUNTS[name], "auth.json"))).get("tokens", {})
    h = {"Authorization": "Bearer " + t["access_token"], "ChatGPT-Account-Id": t.get("account_id") or "",
         "User-Agent": "codex_cli_rs/0.171.0", "originator": "codex_cli_rs", "Content-Type": "application/json"}
    req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), headers=h,
                                 method="GET" if body is None else "POST")
    return json.loads(urllib.request.urlopen(req, timeout=30).read() or b"{}")


def reset_credits(name):
    """Available banked full resets (weekly + 5 h) for this account, soonest expiry first."""
    try:
        r = _wham(name, WHAM)
    except Exception as e:
        return [], type(e).__name__
    av = [c for c in r.get("credits", []) if c.get("status") == "available" and c.get("reset_type") == "codex_rate_limits"]
    return sorted(av, key=lambda c: c.get("expires_at") or ""), None


def redeem_reset():
    """User rule (22 Nov 2026): when every account is blocked, automatically use the banked reset that expires first.
    Returns the account name that was reset, or None."""
    cands = []
    for n in ACCOUNTS:
        if n != primary(n) or busy(n):
            continue
        cr, err = reset_credits(n)
        if cr:
            cands.append((cr[0].get("expires_at") or "", n, cr[0]))
    if not cands:
        return None
    exp, n, c = sorted(cands)[0]
    cid = c.get("id") or c.get("credit_id")
    import uuid
    key = str(uuid.uuid4())
    last = None
    for body in ({"credit_id": cid, "idempotency_key": key}, {"creditId": cid, "idempotencyKey": key}):
        try:
            res = _wham(n, WHAM + "/consume", body)
            out = json.dumps(res)[:200]
            if any(x in out for x in ("nothingToReset", "nothing_to_reset", "noCredit", "no_credit")):
                last = out; continue
            d = exhausted()
            for m in group(n):
                d.pop(m, None)
            json.dump(d, open(EXHAUSTED, "w"))
            left = len(reset_credits(n)[0])
            discord(f"🔄 Used a banked Codex reset on {n}", 0x8B5CF6, {"Account": n, "Expired on": exp[:10],
                    "Resets left on this account": left, "Why": "every account was blocked"})
            return n
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code} {e.read()[:150]!r}"
    discord(f"⚠ Banked reset on {n} failed", 0xEF4444, {"Server said": str(last)[:300]})
    return None


def discord(title, colour, fields):
    try:
        hook_file = os.environ.get("FLEET_DISCORD_WEBHOOK_FILE") or os.path.join(ROOT, "credentials", "discord_webhook.txt")
        if not os.path.isfile(hook_file):
            return
        hook = open(hook_file, encoding="utf-8").read().strip()
        body = {"embeds": [{"title": title, "color": colour, "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                            "fields": [{"name": k, "value": str(v)[:1000], "inline": len(str(v)) < 40} for k, v in fields.items()],
                            "footer": {"text": "QSARify app fixes · Codex workers"}}]}
        req = urllib.request.Request(hook, json.dumps(body).encode(), {"Content-Type": "application/json", "User-Agent": "revision-dispatcher"})
        urllib.request.urlopen(req, timeout=15).read()
    except Exception as e:  # never fatal, never print the URL
        print("discord notify failed:", type(e).__name__)


def write_board(tasks):
    rows = ["# Revision task board", "", "Generated by `revision/dispatch.py`. Do not edit by hand; edit `tasks.json`.", "",
            "| id | title | model | effort | mode | status | account | started | finished | report |", "|---|---|---|---|---|---|---|---|---|---|"]
    for t in tasks:
        rows.append("| {id} | {title} | {model} | {effort} | {mode} | {status} | {account} | {started} | {finished} | {report} |".format(
            **{k: t.get(k) or "" for k in ["id", "title", "model", "effort", "mode", "status", "account", "started", "finished", "report"]}))
    open(os.path.join(REV, "TASKS.md"), "w", encoding="utf-8").write("\n".join(rows) + "\n")


def thread_of(out, res):
    if res.get("threadId"):
        return res["threadId"]
    try:
        for line in open(os.path.join(out, "events.jsonl"), encoding="utf-8", errors="replace"):
            if '"thread.started"' in line:
                return json.loads(line).get("thread_id")
    except Exception:
        pass
    return None


def transfer_session(thread, src, dst):
    """Copy the Codex session file of `thread` from account src to dst, so dst can resume the same conversation."""
    if src == dst:
        return True  # same account: the session file is already there
    base = os.path.join(ACCOUNTS[src], "sessions")
    for f in glob.glob(os.path.join(base, "*", "*", "*", f"*{thread}*.jsonl")):
        target = os.path.join(ACCOUNTS[dst], "sessions", os.path.relpath(f, base))
        os.makedirs(os.path.dirname(target), exist_ok=True)
        shutil.copy2(f, target)
        return True
    return False


CONTINUE = ("You were interrupted mid-task by an account usage limit; the conversation now continues on another account. "
            "Continue exactly where you stopped. Do not repeat finished steps. Finish the task and deliver the report as specified.")


def run(tid, exclude=(), cont=None, msg=None):
    """cont = (old_account, thread_id): resume that exact Codex conversation on a new account instead of starting over."""
    t = next(x for x in load() if x["id"] == tid)
    acct = pick(exclude)
    if not acct and all(primary(n) != n or n in exhausted() for n in ACCOUNTS if n not in exclude):
        if redeem_reset():  # every account is blocked by limits (not merely busy): use a banked reset
            acct = pick(exclude)
    if not acct:
        update(tid, status="waiting-for-account")
        discord(f"⏸ {tid}: no account with headroom", 0xF59E0B, {"Resume with": f"python revision/dispatch.py resume {tid}"})
        sys.exit("no free account with headroom")
    stamp = now().strftime("%Y-%m-%d_%H%M")
    out = os.path.join(REV, "runs", tid, f"{now().strftime('%Y-%m-%d_%H%M%S')}_{acct}")  # unique per attempt: never reuse old events
    os.makedirs(out, exist_ok=True)
    os.makedirs(os.path.join(REV, "reports"), exist_ok=True)
    bf = os.path.join(out, "brief.md")
    resuming = bool(cont and cont[1] and transfer_session(cont[1], cont[0], acct))
    if resuming:
        open(bf, "w", encoding="utf-8").write(msg or CONTINUE)
    else:
        brief = open(os.path.join(REV, "briefs", "_contract.md"), encoding="utf-8").read()
        brief = brief.replace("{TASK_ID}", tid).replace("{ALLOWED_PATHS}", "\n".join(f"- `{p}`" for p in t.get("paths", [])) or "- (none: read-only)")
        brief += "\n\n<task>\n" + open(os.path.join(REV, "briefs", t.get("brief", tid) + ".md"), encoding="utf-8").read() + "\n</task>\n"
        resume = os.path.join(REV, "briefs", f"_resume_{tid}.md")
        if os.path.isfile(resume):
            brief += open(resume, encoding="utf-8").read()
        open(bf, "w", encoding="utf-8").write(brief)
    update(tid, status="running", account=acct, started=stamp, finished=None)
    discord(("↪ Continued " if resuming else "▶ Started ") + tid, 0x3B82F6,
            {"Task": t["title"], "Model": t["model"], "Effort": t["effort"], "Account": acct} | ({"From": cont[0]} if resuming else {}))
    cmd = ["node", RELAY, "--brief", bf, "--cd", ROOT, "--skip-git-repo-check", "--model", t["model"], "--effort", t["effort"],
           "--web-search", "live", "--timeout", t.get("timeout", "3h"), "--out-dir", out]
    if resuming:
        cmd += ["--session", cont[1]]
    if t.get("mode") == "read":
        cmd.append("--read-only")
    elif t.get("network"):
        cmd += (["--sandbox", "workspace-write"] if resuming else []) + ["--network-access"]  # relay needs --sandbox on resume
    elif resuming:
        cmd += ["--sandbox", "workspace-write"]
    env = dict(os.environ, CODEX_HOME=ACCOUNTS[acct])
    t0 = time.time()
    pr = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", env=env)
    if not os.path.isfile(os.path.join(out, "result.json")):  # relay refused to start: keep its message for diagnosis
        open(os.path.join(out, "relay_error.txt"), "w", encoding="utf-8").write((pr.stderr or "") + (pr.stdout or "")[-2000:])
    mins = round((time.time() - t0) / 60)
    try:
        res = json.load(open(os.path.join(out, "result.json"), encoding="utf-8"))
    except Exception:
        res = {"status": "no_result"}
    try:
        ev = open(os.path.join(out, "events.jsonl"), encoding="utf-8", errors="replace").read()
    except Exception:
        ev = ""
    limit_hit = "usage limit" in ev
    if limit_hit and res.get("status") != "completed":
        m = re.search(r"try again at (\d{1,2}):(\d{2}) ?([AP]M)", ev)
        if m:  # exhausted until the time Codex names (local time), else 5 h
            h = int(m.group(1)) % 12 + (12 if m.group(3) == "PM" else 0)
            until = datetime.datetime.now().replace(hour=h, minute=int(m.group(2)), second=0, microsecond=0)
            if until < datetime.datetime.now():
                until += datetime.timedelta(days=1)
            mark_exhausted(acct, hours=(until - datetime.datetime.now()).total_seconds() / 3600 + 0.05)
        else:
            mark_exhausted(acct)
        thread = thread_of(out, res)
        update(tid, status="limit-continue", finished=now().strftime("%Y-%m-%d_%H%M"), threadId=thread, last_account=acct)
        discord(f"⚠ {tid}: account limit hit, continuing on another account", 0xF59E0B, {"Account": acct, "Minutes": mins, "Codex says": (m.group(0) if m else "usage limit (window not stated)")})
        resume = os.path.join(REV, "briefs", f"_resume_{tid}.md")  # fallback only if the session file cannot be moved
        open(resume, "w", encoding="utf-8").write(
            f"\n\n<resume>\nA previous attempt at this task stopped midway (account limit). Its partial files are already in the allowed paths. "
            f"Inspect them first, keep what is correct, and finish the task. Do not redo finished work.\n</resume>\n")
        return run(tid, exclude=tuple(exclude) + (acct,), cont=(acct, thread))
    rep = os.path.join(REV, "reports", f"{tid}_REPORT.md")
    if not os.path.isfile(rep) or os.path.getmtime(rep) < t0:  # worker could not write: save its final message as the report
        open(rep, "w", encoding="utf-8").write(f"<!-- saved from finalMessage by dispatcher -->\n\n{res.get('finalMessage') or ''}")
    ok = res.get("status") == "completed"
    parked = ok and bool(next((x for x in load() if x["id"] == tid), {}).get("molab_wait"))  # results still on Molab
    update(tid, status="parked" if parked else ("done" if ok else f"failed:{res.get('status')}"), finished=now().strftime("%Y-%m-%d_%H%M"),
           report=os.path.relpath(rep, ROOT).replace("\\", "/"), threadId=res.get("threadId"))
    pu, su, _, _ = usage(acct)
    discord(("✅ Done " if ok else "❌ Failed ") + tid, 0x22C55E if ok else 0xEF4444,
            {"Task": t["title"], "Status": res.get("status"), "Minutes": mins, "Account": f"{acct} (5h {pu:.0f}%, week {su:.0f}%)",
             "Report": os.path.relpath(rep, ROOT)})
    print(tid, res.get("status"), mins, "min ->", rep)
    if ok and t.get("verify") and not parked:
        vid = tid + "__verify"
        vmodel = "gpt-6.2-astra" if "sol" in t["model"] else "gpt-6.2-sol"
        tasks = load()
        if not any(x["id"] == vid for x in tasks):
            tasks.append({"id": vid, "title": "Cross-check of " + tid, "model": vmodel, "effort": "high", "mode": "read",
                          "paths": [], "brief": "_verify", "verify_of": tid, "status": "queued"})
            save(tasks)
        vb = os.path.join(REV, "briefs", "_verify.md")
        src = open(vb, encoding="utf-8").read().replace("{OF}", tid).replace("{PATHS}", ", ".join(f"`{p}`" for p in t.get("paths", [])))
        open(os.path.join(REV, "briefs", f"_verify_{tid}.md"), "w", encoding="utf-8").write(src)
        update(vid, brief=f"_verify_{tid}")
        run(vid, exclude=(acct,))


def commit(tid):
    t = next(x for x in load() if x["id"] == tid)
    rel = os.path.relpath(REV, ROOT).replace("\\", "/")
    paths = [re.sub(r"\s*\(.*\)$", "", p) for p in t.get("paths", [])]  # drop notes like "(build output)"
    paths += [f"{rel}/reports/{tid}_REPORT.md", f"{rel}/reports/{tid}__verify_REPORT.md", f"{rel}/tasks.json", f"{rel}/TASKS.md"]
    paths = [p for p in paths if os.path.exists(os.path.join(ROOT, p))]
    subprocess.run(["git", "-C", ROOT, "add", "--", *paths])
    subprocess.run(["git", "-C", ROOT, "commit", "-q", "-m", f"{tid}: {t['title']} (Codex {t['model']}, account {t.get('account')})"])
    update(tid, status="committed")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "status"
    if cmd == "limits":
        for n in ACCOUNTS:
            pu, su, pr, sr = usage(n)
            f = lambda e: datetime.datetime.fromtimestamp(e, CAIRO).strftime("%a %d %H:%M") if e else "-"
            print(f"{n:5s} 5h {pu:5.1f}% (reset {f(pr)})  week {su:5.1f}% (reset {f(sr)})  busy={busy(n)}  exhausted={n in exhausted()}")
    elif cmd == "resets":
        for n in ACCOUNTS:
            if n != primary(n):
                print(f"{n:5s} = same account as {primary(n)}"); continue
            cr, err = reset_credits(n)
            print(f"{n:5s} banked resets {len(cr)}  expiring {[c.get('expires_at','')[:10] for c in cr]}" + (f"  error {err}" if err else ""))
    elif cmd == "status":
        write_board(load()); print(open(os.path.join(REV, "TASKS.md"), encoding="utf-8").read())
    elif cmd == "run":
        run(sys.argv[2])
    elif cmd == "resume":  # continue a stopped task's exact Codex conversation on another account
        t = next(x for x in load() if x["id"] == sys.argv[2])
        old = t.get("last_account") or t.get("account")
        msg = open(sys.argv[3], encoding="utf-8").read() if len(sys.argv) > 3 else None  # optional follow-up message instead of CONTINUE
        same = len(sys.argv) > 4 and sys.argv[4] == "--same-account"
        run(t["id"], exclude=() if same else (old,), cont=(old, t.get("threadId")), msg=msg)
    elif cmd == "commit":
        commit(sys.argv[2])
