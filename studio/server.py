#!/usr/bin/env python3
"""Content Studio: a local dashboard to plan, review, approve and schedule social posts. Open http://localhost:8790
Only listens on this computer. Posting goes through bin/post-scheduler and bin/tiktok, which share their queues with this server.
Your content, settings and keys live in the workspace folder (STUDIO_HOME, default ./workspace), never in the code."""
import datetime, fcntl, pathlib, glob, hashlib, importlib.machinery, importlib.util, json, os, re, shutil, subprocess, sys, threading, time, traceback, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
import config
from config import CODE, ROOT
config.setup()
PORT = int(os.environ.get("STUDIO_PORT", 8790))
STATE = os.environ.get("STUDIO_STATE", f"{ROOT}/Posts/dashboard.json")
FROZEN = os.environ.get("STUDIO_FROZEN", f"{ROOT}/Posts/_scheduled")
APPROVED = os.environ.get("STUDIO_APPROVED", f"{ROOT}/Approved Videos")
UPLOADS = os.environ.get("STUDIO_UPLOADS", f"{ROOT}/Posts/_uploads")
COVERS = os.environ.get("STUDIO_COVERS", f"{ROOT}/Covers")  # Covers/<slug>/cover_vN.jpg, one folder per reel
CACHE = f"{ROOT}/.cache"; os.makedirs(CACHE, exist_ok=True)
_l = importlib.machinery.SourceFileLoader("ps", f"{CODE}/bin/post-scheduler")
ps = importlib.util.module_from_spec(importlib.util.spec_from_loader("ps", _l)); _l.exec_module(ps)
Err = ps.Err
_l = importlib.machinery.SourceFileLoader("tt", f"{CODE}/bin/tiktok")
tt = importlib.util.module_from_spec(importlib.util.spec_from_loader("tt", _l)); _l.exec_module(tt)
import studio
studio.ps, studio.Err = ps, Err
FB_MIN = 12 * 60
IG_REELS = os.environ.get("STUDIO_IG_REELS", "1") == "1"  # STUDIO_IG_REELS=0 turns Instagram reels off
mem, live, netlock = {}, dict(accounts=[], expires=None, seen=[], error=None, synced=0), threading.Lock()


class queue_lock:
    """Same lock file as post-scheduler, so the timer and the dashboard never write the queue at once."""
    def __enter__(self):
        self.f = open(ps.QUEUE + ".lock", "w")
        for n in range(50):
            try: return fcntl.flock(self.f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError: time.sleep(.3)
        self.f.close(); raise Err("an Instagram post is being sent right now; try again in a few minutes")
    def __exit__(self, *a):
        self.f.close()


def state():
    s = json.load(open(STATE)) if os.path.exists(STATE) else {}
    for k in ("approved", "changes", "posted", "covers"):
        s.setdefault(k, {})
    return s


statelock = threading.Lock()
def update(fn):
    with statelock:
        s = state(); fn(s)
        json.dump(s, open(STATE + ".tmp", "w"), indent=1, ensure_ascii=False); os.replace(STATE + ".tmp", STATE)


# ---------- what there is to post ----------
def version(p, rx=r"_v(\d+)"):
    m = re.search(rx, os.path.basename(p.rstrip("/"))); return int(m.group(1)) if m else -1


def section(path):
    if not os.path.exists(path):
        return ""
    m = re.search(r"## Caption\n\n(.*?)(?:\n## |$)", open(path).read(), re.S); return m.group(1).strip() if m else ""


def duration(p):
    k = (p, os.path.getmtime(p))
    if k not in mem:
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p], capture_output=True, text=True).stdout
        mem[k] = round(float(r.strip() or 0))
    return mem[k]


def title(cap, slug):
    t = re.sub(r"[^\w\s'’\"&,.!?:;%$()/+\-]", "", cap.split("\n")[0]).strip() if cap else ""
    return t or slug.replace("-", " ").capitalize()


def scan():
    out = []
    have, jm = {}, {j["post"]: j for j in reversed(studio.jobs()) if j.get("post")}  # newest chat about each post
    for v in sorted(glob.glob(f"{glob.escape(APPROVED)}/*.mp4")):
        day, slug = re.sub(r"_v\d+$", "", os.path.basename(v)[:-4]).split("_", 1)
        if slug in have and os.path.getmtime(have[slug]["src"]) >= os.path.getmtime(v): continue
        cap = export_caption(slug)
        have[slug] = dict(id="v_" + slug, kind="reel", date=day, title=title(cap, slug), src=v, ig=[v], fb=[v], igcap=cap, fbcap=cap, approved=True)
    for d in glob.glob(f"{glob.escape(ROOT)}/Exports/*/"):
        m = re.match(r"(\d{4}-\d\d-\d\d)_(?:\d\d-)?(.+)", os.path.basename(d[:-1]))
        if not m:
            continue
        vs = [p for p in glob.glob(f"{glob.escape(d)}*.mp4") if re.fullmatch(re.escape(m.group(2)) + r"_v\d+\.mp4", os.path.basename(p))]
        if vs:
            v = max(vs, key=version); old = have.get(m.group(2)); j = jm.get("v_" + m.group(2)) or {}
            if old:  # approved before: only a render made later, from its chat, takes its place
                t = os.path.getmtime(v)
                if j.get("base") and t > j["base"] and t > os.path.getmtime(old["src"]) and not os.path.samefile(v, old["src"]): old.update(src=v, ig=[v], fb=[v], approved=False)
                continue
            cap = export_caption(m.group(2))
            out.append(dict(id="v_" + m.group(2), kind="reel", date=m.group(1), title=title(cap, m.group(2)), src=v, ig=[v], fb=[v], igcap=cap, fbcap=cap, approved=False))
    out += have.values()
    for d in glob.glob(f"{glob.escape(ROOT)}/Posts/2*_*/"):
        n = os.path.basename(d[:-1]); outs = glob.glob(f"{glob.escape(d)}out/*_v*/")
        ig = [p for p in outs if "_fb_" not in p]; fb = [p for p in outs if "_fb_" in p]
        if not ig or not fb:
            continue
        a, b = max(ig, key=version), max(fb, key=version)
        sl = sorted(glob.glob(glob.escape(a) + "slide-*.png")); cap = section(d + "caption.md")
        out.append(dict(id="p_" + n, kind="carousel" if len(sl) > 1 else "image", date=n[:10], title=title(cap, n[14:]), src=a, ig=sl, fb=[b + "slide-01.png"],
                        igcap=cap, fbcap=section(d + "fb-caption.md"), approved=False))
    for d in glob.glob(f"{glob.escape(UPLOADS)}/*/"):  # the owner's own posts, added with "New post"
        if not os.path.exists(d + "meta.json"):
            continue
        j = json.load(open(d + "meta.json")); v = d + "reel.mp4"; sl = [v] if os.path.exists(v) else sorted(glob.glob(glob.escape(d) + "slide-*.png"))
        out.append(dict(id="u_" + os.path.basename(d[:-1]), kind="reel" if sl == [v] else "carousel" if len(sl) > 1 else "image", date=j["date"], title=title(j["caption"], "New post"),
                        src=sl[0], ig=sl, fb=sl[:1], igcap=j["caption"], fbcap=j["caption"], approved=True, brand=j["account"]))
    for i in out:
        j = jm.get(i["id"])
        if not j: continue
        i["brand"] = i.get("brand") or j["brand"]; i["base"] = j.get("base")
        if i["kind"] == "reel" and j.get("caption"): i["igcap"] = i["fbcap"] = j["caption"]
        if i["title"] == title("", i["id"][2:]): i["title"] = j["title"]
    for i in out:  # the newest cover made for a reel, if any
        cs = glob.glob(f"{glob.escape(COVERS)}/{glob.escape(i['id'][2:])}/cover_v*.jpg") if i["id"].startswith("v_") else []
        i["cover"] = max(cs, key=version) if cs else None
    return out


def norm(t):
    return re.sub(r"[^a-z0-9]+", " ", (t or "").split("\n")[0].lower()).strip()[:60]


def items():
    s, q, seen = state(), ps.load(), {}
    for x in live["seen"]:
        if len(norm(x["cap"])) > 12:
            seen.setdefault(norm(x["cap"]), {}).setdefault(x["on"], x["url"])
    ttq, ttseen = tt.jload(tt.QUEUE, []), {}
    for f in glob.glob(f"{glob.escape(TTCACHE)}/*.json"):  # TikTok's own list of posted videos: a sure match is the same caption
        for p in studio.read(f, {}).get("posts") or []:
            if len(norm(p.get("title"))) > 12: ttseen.setdefault(norm(p["title"]), p)
    follows = {n: {p["on"]: p["from"] for p in b.get("phone") or [] if p.get("from")} for n, b in studio.brands().items()}
    res = []
    for i in scan():
        ap, ch = s["approved"].get(i["id"]), s["changes"].get(i["id"])
        i["approved"] = i["approved"] or bool(ap and ap["src"] == i["src"])
        i["note"] = ch["note"] if ch and ch["src"] == i["src"] else None
        cv = s["covers"].get(i["id"]) or {}
        i["cover_ok"] = bool(i.get("cover") and cv.get("src") == i["cover"] and cv.get("ok"))
        i["cover_note"] = cv.get("note") if i.get("cover") and cv.get("src") == i["cover"] and not cv.get("ok") else None
        i["newver"] = bool(ch and ch["src"] != i["src"] and not i["approved"])
        i["queue"] = [dict(x, folder=None) for x in q if x.get("item") == i["id"] or i["id"].startswith("p_") and f"/{i['id'][2:]}/scheduled" in x["folder"]]
        if i["queue"]:  # show the captions as they were scheduled, not the originals
            d = next(x["folder"] for x in q if x["id"] == i["queue"][-1]["id"])
            for k, n in (("igcap", "instagram-caption.txt"), ("fbcap", "facebook-caption.txt")):
                f = f"{d}/{'caption.txt' if i['kind'] == 'reel' else n}"
                if os.path.exists(f): i[k] = open(f).read().strip()
        i["links"] = dict(seen.get(norm(i["igcap"]), {})) if i["igcap"] else {}
        i["plat"] = plat(i, s, ttq, ttseen, follows)
        i["marked"] = i["id"] in s["posted"] or any(v.get("how") == "marked" for v in i["plat"].values())
        active = [x for x in i["queue"] if x["fb"] in ("scheduled", "sending", "failed") or x["ig"] in ("waiting", "publishing", "missed", "failed", "check")]
        t = os.path.getmtime(i["src"])  # fresh = changed in its chat after it was posted or scheduled
        fresh = bool(i.get("base") and t > i["base"] and not any("posted" in (x["fb"], x["ig"]) and x["ts"] > t for x in i["queue"]) and s["posted"].get(i["id"], "") < time.strftime("%Y-%m-%d %H:%M", time.localtime(t)))
        i["stale"] = bool(active and fresh)
        if i.get("brand") == studio.OTHER: i["status"] = "kept"
        elif active: i["status"] = "scheduled"
        elif not fresh and (any("posted" in (x["fb"], x["ig"]) for x in i["queue"]) or i["links"] or i["marked"] or any(v["state"] == "posted" for v in i["plat"].values())): i["status"] = "posted"
        else: i["status"] = "ready" if i["approved"] else "review"
        i["secs"] = duration(i["src"]) if i["kind"] == "reel" else None
        res.append(i)
    return res


MARKS = dict(ig="ig_posted", fb="fb_posted", tt="tt_posted")  # posts the owner made by hand, per platform: {id: "YYYY-MM-DD HH:MM"}
IG_ACTIVE, FB_ACTIVE = ("waiting", "publishing", "missed", "failed", "check"), ("scheduled", "sending", "failed")


def plat(i, s, ttq, ttseen, follows):
    """Where one post is, per platform: posted (with date and how we know), scheduled, or nothing yet. Only sure signals."""
    out, iid = {}, i["id"]
    for k, active in (("ig", IG_ACTIVE), ("fb", FB_ACTIVE)):
        done = sorted((x for x in i["queue"] if x[k] == "posted"), key=lambda x: x["ts"]); on = [x for x in i["queue"] if x[k] in active]
        m = s.get(MARKS[k], {}).get(iid) or (s["posted"].get(iid) if k == "ig" else None)  # the old "Already posted" meant Instagram
        if done: out[k] = dict(state="posted", at=clock(done[0]["ts"])[:10], url=done[0].get(k + "_url"), how="studio")
        elif i["links"].get(k): out[k] = dict(state="posted", url=i["links"][k], how="found")
        elif m: out[k] = dict(state="posted", at=m[:10], how="marked")
        elif on: out[k] = dict(state="scheduled", ts=min(x.get(k + "_ts", x["ts"]) for x in on))
    src = follows.get(brand_of(i), {}).get("fb")  # e.g. Instagram shares itself to the personal Facebook
    if src and "fb" not in out and out.get(src, {}).get("state") == "posted": out["fb"] = dict(out[src], how="shared", url=None)
    if i["kind"] == "reel":
        q = [x for x in ttq if x.get("item") == iid]; done = sorted((x for x in q if x["status"] == "posted"), key=lambda x: x["ts"])
        f = ttseen.get(norm(i["igcap"] or (export_caption(iid[2:]) if iid.startswith("v_") else ""))); m = s.get("tt_posted", {}).get(iid)
        on = [x for x in q if x["status"] in ("waiting", "posting", "processing")]
        if done: out["tt"] = dict(state="posted", at=clock(done[0]["ts"])[:10], how="studio")
        elif f: out["tt"] = dict(state="posted", at=f["at"][:10], url=f.get("url"), how="found")
        elif m: out["tt"] = dict(state="posted", at=m[:10], how="marked")
        elif on: out["tt"] = dict(state="scheduled", ts=min(x["ts"] for x in on))
        elif any(x["status"] == "in TikTok drafts" for x in q): out["tt"] = dict(state="drafts")
    return out


def pmark(b):
    """The owner posted it by hand on one platform (date given), or undoes that."""
    i, k, d = find(b["id"]), b.get("on"), b.get("date")
    if k not in MARKS: raise Err("pick Instagram, Facebook or TikTok")
    if k == "tt" and i["kind"] != "reel": raise Err("TikTok takes reels only")
    if d:
        try: day = datetime.date.fromisoformat(d)
        except ValueError: raise Err("pick the date it was posted")
        if day > datetime.date.today(): raise Err("that date is still to come")
    def f(s):
        if d: s.setdefault(MARKS[k], {})[i["id"]] = f"{d} 12:00"
        else:
            s.setdefault(MARKS[k], {}).pop(i["id"], None)
            if k == "ig": s["posted"].pop(i["id"], None)
    update(f)


def export_caption(slug):
    """Caption from Exports/<date>_<slug>/caption.md (text between the title line and ---), for reels with no caption elsewhere."""
    for f in glob.glob(f"{glob.escape(ROOT)}/Exports/*_{glob.escape(slug)}/caption.md"):
        t = open(f).read().split("\n---", 1)[0].strip().split("\n")
        return "\n".join(t[1:] if t and t[0].startswith("#") else t).strip()
    return ""


def public(i):
    o = {k: v for k, v in i.items() if k not in ("src", "ig", "fb", "cover")}
    o["cover"] = version(i["cover"]) if i.get("cover") else None
    if i["kind"] == "reel" and not o["igcap"] and i["id"].startswith("v_"): o["igcap"] = export_caption(i["id"][2:])
    o["n"], o["v"] = len(i["ig"]), hashlib.md5(f'{i["id"]}{os.path.getmtime(i["src"])}{os.path.getsize(i["src"])}{i.get("cover")}'.encode()).hexdigest()[:8]
    o["path"] = os.path.relpath(i["src"], ROOT) if i["id"].startswith("v_") else "Posts/" + i["id"][2:] if i["id"].startswith("p_") else None
    return o


def find(iid):
    for i in items():
        if i["id"] == iid:
            return i
    raise Err("that post no longer exists; reload the page")


# ---------- Meta ----------
def post_ref(a, x):
    return x["fb_id"] if x["kind"] == "reel" or "_" in x["fb_id"] else f'{a["page"]}_{x["fb_id"]}'


def link(u):
    return ("https://www.facebook.com" + u if u and u.startswith("/") else u) or None


def sync():
    """Accounts, what is already on the pages, and links of posts that went out. Read-only at Meta."""
    with netlock:
        try:
            acc = ps.accounts(); t = open(ps.TOKEN).read().strip(); g = lambda p, tk, **f: ps.call("GET", f"{ps.G}/{ps.V}/{p}", tk, f)
            seen, rows = [], []
            for a in acc.values():
                rows.append(dict(name=a["name"], ig=a["ig"]["username"] if a["ig"] else None))
                try:
                    for x in g(a["page"] + "/published_posts", a["token"], fields="message,permalink_url", limit=100).get("data", []):
                        seen.append(dict(on="fb", cap=x.get("message", ""), url=link(x.get("permalink_url"))))
                    if a["ig"]:
                        for x in g(a["ig"]["id"] + "/media", a["token"], fields="caption,permalink", limit=100).get("data", []):
                            seen.append(dict(on="ig", cap=x.get("caption", ""), url=x.get("permalink")))
                except Err:
                    pass
            try: live["expires"] = g("debug_token", t, input_token=t)["data"].get("expires_at")
            except (Err, KeyError): pass
            new = {}
            for x in ps.load():
                a = acc.get(x["account"].lower())
                if not a: continue
                try:
                    if x["fb"] == "scheduled" and x.get("fb_ts", x["ts"]) < time.time():
                        r = g(post_ref(a, x), a["token"], fields="published,permalink_url" if x["kind"] == "reel" else "is_published,permalink_url")
                        if r.get("published") or r.get("is_published"):
                            new.setdefault(x["id"], {}).update(fb="posted", fb_url=link(r.get("permalink_url")))
                    if x["ig"] == "posted" and not x.get("ig_url"):
                        new.setdefault(x["id"], {}).update(ig_url=g(x["ig_id"], a["token"], fields="permalink").get("permalink"))
                except Err:
                    pass
            if new:
                with queue_lock():
                    q = ps.load()
                    for x in q: x.update(new.get(x["id"], {}))
                    ps.save(q)
            live.update(accounts=rows, seen=seen, error=None, synced=time.time())
        except Err as e:
            live["error"] = str(e)
        except Exception as e:
            live["error"] = f"{type(e).__name__} while reading Meta"


def loop():
    while True:
        sync()
        for a in live["accounts"]:  # numbers twice a day are enough
            if time.time() - studio.results(a["name"]).get("updated", 0) > 12 * 3600:
                try: studio.fetch(a["name"])
                except Err: pass
        time.sleep(180)


TTCACHE = f"{studio.DATA}/tiktok"


def tt_numbers(name, fresh=False):
    """TikTok numbers of one account, read at most every 6 hours."""
    a = next((x for x in tt.accounts() if name in (x["name"], x["open_id"])), None)
    if not a: return dict(error=f"TikTok {name} is not connected")
    f = f"{TTCACHE}/{a['open_id']}.json"; d = studio.read(f, {})
    if fresh or time.time() - d.get("updated", 0) > 6 * 3600:
        try: d = dict(tt.numbers(a["open_id"]), updated=time.time()); studio.write(f, d)
        except tt.Err as e: d = dict(d, error=str(e))
    return dict(d, name=a["name"], open_id=a["open_id"])


def overview(name):
    """Everything about one brand on one page: its accounts on each platform, their numbers and posts, series and inspirations."""
    b = studio.brands([name]).get(name)
    if b is None: raise Err("no such brand")
    meta = next((a for a in live["accounts"] if a["name"] == name), None); r = studio.results(name) if meta else {}
    q = [x for x in ps.load() if x["account"] == name]
    accs = []
    if meta:
        accs.append(dict(on="fb", handle=name + " (Page)", followers=r.get("fb"), how="studio"))
        if meta["ig"]: accs.append(dict(on="ig", handle="@" + meta["ig"], followers=r.get("ig"), how="studio"))
    for p in b.get("phone") or []: accs.append(dict(on=p["on"], handle=p["handle"], followers=None, how="phone", note=p.get("note", "")))
    tts = [tt_numbers(n) for n in b.get("tiktok") or []]
    for t in tts: accs.append(dict(on="tt", handle=t.get("name", "?"), followers=t.get("followers"), how="studio", error=t.get("error")))
    posts = list(r.get("posts") or []) + [p for t in tts for p in t.get("posts") or []]
    for a in accs:
        a["scheduled"] = sum(1 for x in q if x.get(a["on"]) in ("scheduled", "waiting")) if a["on"] in ("fb", "ig") and a["how"] == "studio" else sum(1 for x in tt.jload(tt.QUEUE, []) if x.get("account") == a["handle"] and x["status"] == "waiting") if a["on"] == "tt" else 0
        mine = [p for p in posts if p["on"] == a["on"] and (a["on"] != "tt" or any(p in t.get("posts", []) and t.get("name") == a["handle"] for t in tts))]
        a["week"] = sum(1 for p in mine if p["at"][:10] >= str(datetime.date.today() - datetime.timedelta(days=7))); a["last"] = max((p["at"] for p in mine), default=None)
    return dict(name=name, accounts=accs, posts=sorted(posts, key=lambda p: p["at"], reverse=True), updated=r.get("updated"),
                series=[s for s in studio.series() if s["brand"] == name], inspirations=b.get("inspirations") or [], tiktok=[t["name"] for t in tt.accounts()], mapped=b.get("tiktok") or [])


def brand_of(i):
    return i.get("brand") or next((a["name"] for a in live["accounts"] if studio.slug(a["name"]) in i["id"]), config.default_brand())


def parse(when):
    try: return int(datetime.datetime.strptime(when, "%Y-%m-%d %H:%M").replace(tzinfo=ps.ZONE).timestamp())
    except (ValueError, TypeError): raise Err("pick a date and time first")


def schedule(b):
    i = find(b["id"]); ts = parse(b["when"]); targets = [t for t in b["targets"] if t.get("fb") or t.get("ig")]; tts = [n for n in b.get("tiktok") or [] if n]
    if not i["approved"]: raise Err("approve this post first")
    if i.get("cover") and not i["cover_ok"]: raise Err("approve the cover first")
    if i["status"] == "scheduled" and targets: raise Err("this post is already scheduled; change its time or cancel it first")
    if not targets and not tts: raise Err("choose at least one account")
    if tts and i["kind"] != "reel": raise Err("TikTok takes reels only")
    if tts and not b["igcap"].strip(): raise Err("write a caption first")
    if ts < time.time() + FB_MIN and any(t.get("fb") for t in targets): raise Err("Facebook needs at least 12 minutes' notice; pick a later time")
    if ts < time.time(): raise Err("that time has already passed")
    if ts > time.time() + 28.9 * 86400: raise Err("pick a time within the next 28 days")
    igc, fbc = b["igcap"].strip(), b["fbcap"].strip()
    if any(t.get("ig") for t in targets) and not igc or any(t.get("fb") for t in targets) and not fbc: raise Err("write a caption first")
    if i["kind"] == "reel" and not IG_REELS and any(t.get("ig") for t in targets): raise Err("Instagram reels can't be scheduled from here yet")
    for n in tts: tt_one(i, n, b["when"], b["igcap"].strip())
    if not targets: return
    ids = []
    with queue_lock():
        for t in targets:
            d = f"{FROZEN}/{i['id']}__{re.sub(r'[^a-z0-9]+', '-', t['name'].lower())}__{int(time.time() * 1000)}"; os.makedirs(d)
            try:
                if i["kind"] == "reel":
                    try: os.link(i["src"], d + "/reel.mp4")
                    except OSError: shutil.copy(i["src"], d + "/reel.mp4")
                    open(d + "/caption.txt", "w").write(igc if t.get("ig") else fbc)
                    if i.get("cover"): shutil.copy(i["cover"], d + "/cover.jpg")  # the approved cover goes with the reel
                else:
                    for n, p in enumerate(i["ig"], 1): shutil.copy(p, f"{d}/instagram-{n}.png")
                    shutil.copy(i["fb"][0], d + "/facebook.png")
                    open(d + "/instagram-caption.txt", "w").write(igc or fbc); open(d + "/facebook-caption.txt", "w").write(fbc or igc)
                ps.add(t["name"], b["when"], d)
            except Err:
                shutil.rmtree(d); raise
            q = ps.load(); q[-1].update(item=i["id"], **{k: "skip" for k in ("fb", "ig") if not t.get(k)}); ids.append(q[-1]["id"]); ps.save(q)
        try: ps.approve(ids)
        except Err:
            ps.save([x for x in ps.load() if not (x["id"] in ids and x["fb"] in ("draft", "skip") and x["ig"] in ("draft", "skip"))]); raise
        bad = [x["error"] for x in ps.load() if x["id"] in ids and x.get("error")]
    if bad: raise Err("; ".join(bad))


def tt_one(i, acc, when, cap=None):
    """Queue one approved reel for a TikTok account, with its own frozen copy of the video."""
    if i["kind"] != "reel": raise Err("TikTok takes reels only")
    if not i["approved"]: raise Err("approve this post first")
    if any(x.get("item") == i["id"] and x.get("open_id") == tt.account(acc)["open_id"] and x["status"] in ("waiting", "posting", "processing") for x in tt.jload(tt.QUEUE, [])):
        raise Err(f"{i['title']} is already on the TikTok schedule")
    d = f"{FROZEN}/{i['id']}__tiktok__{int(time.time() * 1000)}"; os.makedirs(d)
    try: os.link(i["src"], d + "/reel.mp4")
    except OSError: shutil.copy(i["src"], d + "/reel.mp4")
    if cap is None: cap = i["igcap"] or (export_caption(i["id"][2:]) if i["id"].startswith("v_") else "")
    try: return tt.add(acc, when, d + "/reel.mp4", cap, item=i["id"])
    except tt.Err: shutil.rmtree(d); raise


def tt_kick():  # post what is due now instead of waiting for the timer
    subprocess.Popen([sys.executable, f"{CODE}/bin/tiktok", "run"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def ttnow(b):
    tt_one(find(b["id"]), b["account"], clock(time.time())); tt_kick()


def ttschedule(b):
    if parse(b["when"]) < time.time(): raise Err("that time has already passed")
    tt_one(find(b["id"]), b["account"], b["when"])


def ttbulk(b):
    """Plan many reels: one every `every` days from `start`, in the order given."""
    t0, every, its = parse(b["start"]), max(1, int(b.get("every") or 1)), {i["id"]: i for i in items()}
    if t0 < time.time(): raise Err("pick a start time in the future")
    if not b.get("ids"): raise Err("nothing to plan")
    done = 0
    for n, iid in enumerate(b["ids"]):
        if iid in its: tt_one(its[iid], b["account"], clock(t0 + n * every * 86400)); done += 1
    return dict(planned=done)


def ttcancel(b):
    tt.remove([int(b["qid"])])


def ttmark(b):
    find(b["id"])
    update(lambda s: s.setdefault("tt_posted", {}).update({b["id"]: time.strftime("%Y-%m-%d %H:%M")}) if b["on"] else s.setdefault("tt_posted", {}).pop(b["id"], None))



EKIT = f"{ROOT}/Editing Kit"


def ekit():
    try: m = json.load(open(f"{EKIT}/previews/kit.json"))
    except (OSError, ValueError): m = {"pieces": []}
    try: m["marks"] = json.load(open(f"{EKIT}/decisions.json"))
    except (OSError, ValueError): m["marks"] = {}
    try: m["hooks"] = json.load(open(f"{EKIT}/hooks.json"))
    except (OSError, ValueError): m["hooks"] = {"hooks": []}
    return m


def ekitmark(b):
    m = ekit(); ids = [x["id"] for x in m["pieces"]]
    todo = ids if b.get("id") == "*" else [b.get("id")]
    if not all(i in ids for i in todo): raise Err("Unknown kit piece")
    v = b.get("verdict")
    if v not in ("ok", "change", ""): raise Err("Unknown choice")
    note = str(b.get("note") or "").strip()[:2000]
    if v == "change" and not note: raise Err("Write what should change")
    for i in todo:
        if v: m["marks"][i] = {"verdict": v, "note": note, "at": time.strftime("%Y-%m-%d %H:%M")}
        else: m["marks"].pop(i, None)
    tmp = f"{EKIT}/decisions.json.tmp"; json.dump(m["marks"], open(tmp, "w"), indent=1); os.replace(tmp, f"{EKIT}/decisions.json")


def entry(q, qid):
    for x in q:
        if x["id"] == qid: return x
    raise Err("that post is no longer in the schedule")


def cancel(b):
    with queue_lock():
        q = ps.load(); x = entry(q, b["qid"])
        if x["ig"] == "publishing" or x["fb"] == "sending": raise Err("it is being posted right now; check the page in a minute")
        if x["fb"] == "scheduled":
            a = ps.accounts()[x["account"].lower()]
            if x.get("fb_ts", x["ts"]) < time.time(): raise Err("the Facebook post has already gone out; delete it on Facebook if needed")
            ps.call("DELETE", f"{ps.G}/{ps.V}/{post_ref(a, x)}", a["token"])
        if x["fb"] in ("scheduled", "failed"): x["fb"] = "cancelled"
        if x["ig"] in ("waiting", "missed", "failed", "check"): x["ig"] = "cancelled"
        x.pop("error", None)
        if "posted" not in (x["fb"], x["ig"]): q.remove(x)
        ps.save(q)


def move(b):
    ts = parse(b["when"])
    with queue_lock():
        q = ps.load(); x = entry(q, b["qid"]); a = ps.accounts()[x["account"].lower()]
        if x["ig"] in ("publishing", "check") or x["fb"] == "sending": raise Err("check the page first: this post may already be out")
        need_fb = x["fb"] in ("scheduled", "failed")
        if ts < time.time() + (FB_MIN if need_fb else 0): raise Err("Facebook needs at least 12 minutes' notice; pick a later time" if need_fb else "that time has already passed")
        if ts > time.time() + 28.9 * 86400: raise Err("pick a time within the next 28 days")
        if x["fb"] == "scheduled" and x.get("fb_ts", x["ts"]) < time.time() + 60: raise Err("the Facebook post is already out or about to go out")
        if x["fb"] == "scheduled" and x["kind"] != "reel":
            ps.call("POST", f"{ps.G}/{ps.V}/{post_ref(a, x)}", a["token"], dict(scheduled_publish_time=ts))
        elif need_fb:  # reels, and posts Facebook refused before: send again, then drop the old one
            old = x["fb_id"] if x["fb"] == "scheduled" else None
            x["fb_id"] = ps.facebook(a, dict(x, ts=ts)); x["fb"] = "scheduled"
            x["ts"] = ts; ps.save(q)
            if old: ps.call("DELETE", f"{ps.G}/{ps.V}/{old}", a["token"])
        if x["ig"] in ("missed", "failed"): x["ig"], x["tries"] = "waiting", 0
        x["ts"] = ts; x.pop("ig_ready", None); x.pop("fb_ts", None); x.pop("error", None); ps.save(q)


def approve(b):
    i = find(b["id"])
    if i["kind"] == "reel" and not i["approved"]:
        p = f"{APPROVED}/{datetime.date.today()}_{i['id'][2:]}"; n = version(i["src"])
        for out in (p + ".mp4", f"{p}_v{n}.mp4"):  # a later version approved the same day gets its number; nothing is overwritten
            if os.path.exists(out) and os.path.samefile(out, i["src"]): break
            if not os.path.exists(out): os.link(i["src"], out); break
    def f(s): s["approved"][i["id"]] = dict(src=i["src"], at=time.strftime("%Y-%m-%d %H:%M")); s["changes"].pop(i["id"], None)
    update(f)


def changes(b):
    i = find(b["id"]); note = b["note"].strip()[:2000]
    if not note: raise Err("write what should change")
    def f(s): s["changes"][i["id"]] = dict(src=i["src"], note=note, at=time.strftime("%Y-%m-%d %H:%M")); s["approved"].pop(i["id"], None)
    update(f)
    if b.get("run"): return studio.create_change(dict(i, brand=brand_of(i)), note, b.get("key"))


def new(b):
    """Finish a "New post": the files were uploaded one by one into a temporary folder."""
    key = b["key"]; tmp = f"{UPLOADS}/.new-{key}"; cap = b["caption"].strip()[:2200]
    if not re.fullmatch(r"[a-z0-9]{8,40}", key) or not os.path.isdir(tmp): raise Err("add a photo or a video first")
    files = sorted(glob.glob(tmp + "/*"))
    from PIL import Image, ImageOps
    out = f"{UPLOADS}/{datetime.date.today()}-{int(time.time())}"; stage = tmp + ".ready"
    shutil.rmtree(stage, ignore_errors=True); os.makedirs(stage)
    if any(f.endswith((".mp4", ".mov")) for f in files):
        if len(files) > 1: raise Err("add one video, or photos only")
        n = duration(files[0])
        if not 3 <= n <= 90: raise Err(f"the video is {n} seconds long; it has to be 3 to 90 seconds")
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", files[0], "-c", "copy", "-movflags", "+faststart", stage + "/reel.mp4"], capture_output=True)
        if r.returncode: raise Err("this video can't be read; save it as MP4 and try again")
    else:
        if not 1 <= len(files) <= 10: raise Err("add 1 to 10 photos")
        for n, f in enumerate(files, 1):
            try: im = ImageOps.exif_transpose(Image.open(f)).convert("RGB")
            except Exception: raise Err(f"photo {n} can't be read; use JPG or PNG")
            if not 0.795 <= im.width / im.height <= 1.92: raise Err(f"photo {n} is too {'tall' if im.width < im.height else 'wide'} for an Instagram post; crop it to 4:5 or square")
            im.thumbnail((1440, 1800)); im.save(f"{stage}/slide-{n:02d}.png")
    json.dump(dict(date=str(datetime.date.today()), caption=cap, account=b["account"]), open(stage + "/meta.json", "w"), ensure_ascii=False)
    os.rename(stage, out); shutil.rmtree(tmp)
    return {"id": "u_" + os.path.basename(out)}


def mark(b):
    i = find(b["id"])
    update(lambda s: s["posted"].update({i["id"]: time.strftime("%Y-%m-%d %H:%M")}) if b["on"] else s["posted"].pop(i["id"], None))


clock = lambda t: datetime.datetime.fromtimestamp(t, ps.ZONE).strftime("%Y-%m-%d %H:%M")


def snapshot():
    """What Claude sees when the owner asks to schedule something."""
    L = [i for i in items() if i["status"] != "kept"]; old = sorted((i for i in L if i["status"] == "posted"), key=lambda i: i["date"])[:-30]
    return dict(now=clock(time.time()), weekday=datetime.datetime.now(ps.ZONE).strftime("%A"), accounts=[dict(brand=a["name"], instagram=a["ig"], facebook=True) for a in live["accounts"]],
        posts=[dict(id=i["id"], brand=brand_of(i), type=i["kind"], seconds=i["secs"], title=i["title"], status=i["status"], caption=i["igcap"][:160], change_requested=i["note"], made=i["date"], picture=os.path.relpath(i["ig"][0], ROOT),
                    schedule=[dict(account=x["account"], when=clock(x["ts"]), instagram=x["ig"], facebook=x["fb"]) for x in i["queue"] if x["fb"] != "draft"]) for i in L if i not in old])


def coverok(b):
    i = find(b["id"])
    if not i.get("cover"): raise Err("this video has no cover yet")
    def f(s): s["covers"][i["id"]] = dict(src=i["cover"], ok=True, at=time.strftime("%Y-%m-%d %H:%M"))
    update(f)


def coverchange(b):
    i = find(b["id"]); note = b.get("note", "").strip()[:2000]
    if not i.get("cover"): raise Err("this video has no cover yet")
    if not note: raise Err("write what should change on the cover")
    def f(s): s["covers"][i["id"]] = dict(src=i["cover"], ok=False, note=note, at=time.strftime("%Y-%m-%d %H:%M"))
    update(f)
    c = os.path.relpath(i["cover"], ROOT)
    return studio.create_change(dict(i, src=i["cover"], brand=brand_of(i)), f"Change the cover only, not the video. The cover is {c}: make the next cover_vN.jpg in the same folder, never overwrite. The owner asks: {note}")


def act(a):
    """One line of a schedule the owner confirmed in the chat."""
    i = find(a["id"]); ts = parse(a["when"]) if a["do"] != "cancel" else 0
    on = [x for x in i["queue"] if x["fb"] in ("scheduled", "failed") or x["ig"] in ("waiting", "missed", "failed")]
    if a["do"] == "schedule":
        if on and all(x["ts"] == ts for x in on): return  # done in an earlier try
        n = brand_of(i); acc = next((x for x in live["accounts"] if x["name"] == n), None)
        if not acc: raise Err(f"{n} is not connected to Facebook or Instagram here")
        to = dict(name=n, ig="instagram" in a["on"] and bool(acc["ig"]), fb="facebook" in a["on"]); c = a.get("caption")
        if not (c or i["igcap"]): raise Err("this post has no caption yet")
        if ts < time.time() + FB_MIN: raise Err("that time is too close or has passed")
        if not i["approved"]: approve(a)
        return schedule(dict(id=i["id"], when=a["when"], igcap=c or i["igcap"], fbcap=c or i["fbcap"] or i["igcap"], targets=[to]))
    if not on and a["do"] == "move": raise Err("this post is not on the schedule")
    for x in on:
        if a["do"] == "cancel": cancel(dict(qid=x["id"]))
        elif x["ts"] != ts: move(dict(qid=x["id"], when=a["when"]))


studio.snapshot, studio.act = snapshot, act


def reveal(b):  # Share on WhatsApp: show the reel's own file in the Files app, selected, ready to drag into the chat
    i = find(b.get("id"))
    if not i or i["kind"] != "reel": raise Err("that video was not found")
    if sys.platform == "darwin":
        if subprocess.run(["open", "-R", i["src"]], capture_output=True, timeout=10).returncode: raise Err("could not open Finder")
        return
    u = pathlib.Path(i["src"]).resolve().as_uri()
    r = subprocess.run(["gdbus", "call", "--session", "--dest", "org.freedesktop.FileManager1", "--object-path", "/org/freedesktop/FileManager1",
                        "--method", "org.freedesktop.FileManager1.ShowItems", f"['{u}']", ""], capture_output=True, timeout=10)
    if r.returncode: raise Err("could not open the Files app")


ACTIONS = dict(pmark=pmark, reveal=reveal, ttnow=ttnow, ttschedule=ttschedule, ttbulk=ttbulk, ttcancel=ttcancel, ttmark=ttmark, ekitmark=ekitmark, schedule=schedule, coverok=coverok, coverchange=coverchange, cancel=cancel, move=move, approve=approve, changes=changes, mark=mark, new=new, refresh=lambda b: sync(),
               brand=studio.save_brand, results=lambda b: studio.fetch(b["name"]) and None, advice=studio.advice,
               competitor=studio.add_competitor, series=studio.save_series, dropseries=studio.drop_series, ttnumbers=lambda b: tt_numbers(b["name"], True) and None, dropcompetitor=studio.drop_competitor, competitors=lambda b: studio.fetch_competitors(b["name"]) and None,
               kit=studio.refresh_kit, job=studio.create, reply=studio.reply, stop=studio.stop, confirm=studio.confirm)


def thumb(src):
    out = f"{CACHE}/{hashlib.md5((src + str(os.path.getmtime(src))).encode()).hexdigest()}.jpg"
    if not os.path.exists(out):
        tmp = f"{out}.{threading.get_ident()}.jpg"
        if src.endswith(".mp4"):
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "2", "-i", src, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", tmp], check=True)
        else:
            from PIL import Image
            im = Image.open(src).convert("RGB"); im.thumbnail((540, 1000)); im.save(tmp, quality=84)
        os.replace(tmp, out)
    return out


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def ok_host(self):
        return self.headers.get("Host") in (f"localhost:{PORT}", f"127.0.0.1:{PORT}")
    def send(self, code, body, kind="application/json", extra=()):
        if not isinstance(body, bytes): body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Frame-Options", "DENY"); self.send_header("X-Content-Type-Options", "nosniff")
        for k, v in extra or [("Cache-Control", "no-store")]: self.send_header(k, v)
        self.end_headers(); self.wfile.write(body)
    def file(self, p):
        kind = {"mp4": "video/mp4", "png": "image/png", "jpg": "image/jpeg", "mp3": "audio/mpeg", "woff2": "font/woff2"}[p.rsplit(".", 1)[1]]
        size = os.path.getsize(p); m = re.match(r"bytes=(\d+)-(\d*)$", self.headers.get("Range", ""))
        a, z = (int(m.group(1)), min(int(m.group(2) or size - 1), size - 1)) if m else (0, size - 1)
        if a > z: return self.send(416, b"", kind, [("Content-Range", f"bytes */{size}")])
        self.send_response(206 if m else 200); self.send_header("Content-Type", kind); self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "private, max-age=86400"); self.send_header("Content-Length", str(z - a + 1))
        if m: self.send_header("Content-Range", f"bytes {a}-{z}/{size}")
        self.end_headers()
        with open(p, "rb") as f:
            f.seek(a); left = z - a + 1
            while left > 0:
                c = f.read(min(1 << 18, left))
                if not c: break
                self.wfile.write(c); left -= len(c)
    def download(self, i):
        name = re.sub(r"[^A-Za-z0-9]+", "-", i["title"]).strip("-")[:60] or "post"; z = None
        if i["kind"] == "reel": f, name = i["src"], name + ".mp4"
        elif len(i["ig"]) == 1: f, name = i["ig"][0], name + ".png"
        else:
            z = f = f"{CACHE}/download-{time.time_ns()}.zip"; name += ".zip"
            with zipfile.ZipFile(z, "w") as o:
                for n, p in enumerate(i["ig"], 1): o.write(p, f"{n}.png")
        try:
            self.send_response(200); self.send_header("Content-Type", "application/octet-stream"); self.send_header("Content-Length", str(os.path.getsize(f)))
            self.send_header("Content-Disposition", f'attachment; filename="{name}"'); self.send_header("Cache-Control", "no-store"); self.end_headers()
            with open(f, "rb") as s: shutil.copyfileobj(s, self.wfile, 1 << 18)
        finally:
            if z: os.remove(z)
    def do_GET(self):
        try:
            if not self.ok_host(): return self.send(403, {"error": "local use only"})
            p = [unquote(x) for x in urlparse(self.path).path.strip("/").split("/")]
            if p == [""]: return self.send(200, open(f"{HERE}/index.html", "rb").read(), "text/html; charset=utf-8")
            if p == ["api", "state"]:
                return self.send(200, dict(items=[public(i) for i in items()], now=time.time(), config=config.public(), ig_reels=IG_REELS, **{k: live[k] for k in ("accounts", "expires", "error", "synced")}, jobs=[studio.public(j) for j in studio.jobs()[:200]], kit=studio.kit(), brands=studio.brands([a["name"] for a in live["accounts"]]), stats=studio.followers(), tiktok=tt.accounts(), tt_queue=[{k: x.get(k) for k in ("id", "account", "open_id", "when", "ts", "status", "error", "item")} for x in tt.jload(tt.QUEUE, [])], tt_public=bool(tt.jload(tt.KEYS, {}).get("public")), tt_marked=state().get("tt_posted", {}), ekit=ekit()))
            if p == ["api", "brand"]:
                return self.send(200, overview(parse_qs(urlparse(self.path).query).get("name", [""])[0]))
            if p == ["api", "results"] or p == ["api", "connections"]:
                q = parse_qs(urlparse(self.path).query)
                if p[1] == "connections": return self.send(200, studio.connections(live, "fresh" in q))
                n = q.get("name", [""])[0]; return self.send(200, dict(results=studio.results(n), competitors=studio.competitors(n)))
            if len(p) == 2 and p[0] == "avatar" and re.fullmatch(r"[0-9a-f]{32}", p[1]) and os.path.exists(f"{studio.KIT}/avatars/{p[1]}.jpg"): return self.file(f"{studio.KIT}/avatars/{p[1]}.jpg")
            if len(p) == 2 and p[0] == "voice" and re.fullmatch(r"\w+", p[1]) and os.path.exists(f"{studio.KIT}/voices/{p[1]}.mp3"): return self.file(f"{studio.KIT}/voices/{p[1]}.mp3")
            if len(p) == 2 and p[0] == "download":
                i = next((x for x in items() if x["id"] == p[1]), None)
                if i: return self.download(i)
            if p == ["tiktok", "connect"]:
                self.send_response(302); self.send_header("Location", tt.connect()); self.send_header("Content-Length", "0"); self.send_header("Cache-Control", "no-store"); self.end_headers(); return
            if p == ["tiktok", "callback"]:
                try: msg = "Connected TikTok: " + tt.finish(self.path.split("?", 1)[1] if "?" in self.path else "")
                except tt.Err as e: msg = "TikTok was not connected: " + str(e)
                h = msg.replace("&", "&amp;").replace("<", "&lt;")
                return self.send(200, f'<!DOCTYPE html><meta charset="utf-8"><title>TikTok</title><body style="font:18px system-ui;max-width:640px;margin:60px auto"><p>{h}</p><p><a href="/#connections">Back to the Content Studio</a></p>'.encode(), "text/html; charset=utf-8")
            if len(p) == 2 and p[0] == "kit" and re.fullmatch(r"[a-z0-9-]+\.(mp4|jpg)", p[1]) and os.path.exists(f"{EKIT}/previews/{p[1]}"): return self.file(f"{EKIT}/previews/{p[1]}")
            if p == ["icon.svg"]: return self.send(200, open(f"{HERE}/icon.svg", "rb").read(), "image/svg+xml")
            if p == ["app.js"]: return self.send(200, open(f"{HERE}/app.js", "rb").read(), "text/javascript; charset=utf-8")
            if len(p) == 1 and re.fullmatch(r"Inter-\d+\.woff2", p[0]): return self.file(f"{HERE}/fonts/{p[0]}")
            if len(p) == 2 and p[0] == "cover":
                i = next((x for x in scan() if x["id"] == p[1]), None)
                if i and i.get("cover"): return self.file(i["cover"])
            if len(p) == 4 and p[0] in ("thumb", "file") and p[2] in ("ig", "fb"):
                i = next((x for x in scan() if x["id"] == p[1]), None); f = i and i[p[2]][int(p[3])]
                if f and p[0] == "thumb" and i.get("cover"): f = i["cover"]  # lists show the cover once there is one
                if f: return self.file(thumb(f) if p[0] == "thumb" else f)
            self.send(404, {"error": "not found"})
        except (BrokenPipeError, ConnectionResetError): pass
        except (IndexError, ValueError): self.send(404, {"error": "not found"})
        except Exception: traceback.print_exc(); self.send(500, {"error": "something went wrong in the dashboard"})
    def do_POST(self):
        try:
            # another website open in the browser must not be able to post: it cannot set this header or fake Origin
            if not self.ok_host() or self.headers.get("X-Studio") != "1" or self.headers.get("Origin") not in (None, f"http://localhost:{PORT}", f"http://127.0.0.1:{PORT}"):
                self.close_connection = True; return self.send(403, {"error": "local use only"})
            m = re.fullmatch(r"/api/upload/([a-z0-9]{8,40})/(\d\d)\.(jpg|jpeg|png|webp|mp4|mov)", self.path)
            if not m and self.path.startswith("/api/upload/"):
                self.close_connection = True; raise Err("use JPG, PNG, WebP, MP4 or MOV files")
            if m:
                left = int(self.headers.get("Content-Length", 0))
                if left > 300e6: self.close_connection = True; raise Err("that file is over 300 MB")
                d = f"{UPLOADS}/.new-{m.group(1)}"; os.makedirs(d, exist_ok=True)
                with open(f"{d}/{m.group(2)}.{m.group(3)}", "wb") as f:
                    while left > 0:
                        c = self.rfile.read(min(1 << 18, left))
                        if not c: break
                        f.write(c); left -= len(c)
                return self.send(200, {"ok": True})
            m = re.fullmatch(r"/api/(jobfile/([a-z0-9]{8,40})/([^/]{1,300})|voice(?:\?keep=([a-z]{2}))?)", self.path)
            if m:
                left = int(self.headers.get("Content-Length", 0))
                if left > (3e9 if m.group(2) else 60e6): self.close_connection = True; raise Err("that file is too big")
                if m.group(2):
                    n = re.sub(r"[^\w.\- ]+", "_", unquote(m.group(3))).lstrip(". ")[-120:] or "file"; out = f"{studio.JOBS}/.new-{m.group(2)}/{n}"
                else: out = f"{CACHE}/voice-{time.time_ns()}"
                os.makedirs(os.path.dirname(out), exist_ok=True)
                with open(out, "wb") as f:
                    while left > 0:
                        c = self.rfile.read(min(1 << 18, left))
                        if not c: break
                        f.write(c); left -= len(c)
                return self.send(200, {"ok": True} if m.group(2) else studio.transcribe(out, m.group(4)))
            b = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length", 0)), 100000)) or b"{}")
            f = ACTIONS.get(self.path[5:]) if self.path.startswith("/api/") else None
            if not f: return self.send(404, {"error": "not found"})
            r = f(b); self.send(200, r or {"ok": True})
        except (Err, tt.Err) as e:
            m = str(e); self.send(400, {"error": m[:1].upper() + m[1:]})
        except Exception: traceback.print_exc(); self.send(500, {"error": "Something went wrong in the dashboard. Nothing else was changed."})


if __name__ == "__main__":
    url = f"http://localhost:{PORT}"
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", PORT), H)
    except OSError:
        print(f"Content Studio is already running. Open {url} in your browser.")
        sys.exit(0)
    threading.Thread(target=loop, daemon=True).start()
    threading.Thread(target=studio.worker, daemon=True).start()
    print(f"Content Studio is running. Open {url} in your browser. Keep this window open.", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nContent Studio stopped.")
