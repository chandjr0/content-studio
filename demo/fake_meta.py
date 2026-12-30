"""A tiny stand-in for Meta's Graph API, for the demo and the tests. It knows two invented brands and forgets everything when it stops."""
import json, re, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

PAGES = {"101": ("Northwind Coffee", "201", "northwind.coffee", 4820, 1930), "102": ("Trail Notes", "202", "trail.notes", 12650, 860)}
TITLES = ["Why your coffee tastes sour", "Three beans, one winner", "The 30 second pour-over", "What a barista never orders", "Is dark roast stronger?"]
sent = []  # every write call, so tests can look at it


def stamp(days): return time.strftime("%Y-%m-%dT18:00:00+0000", time.gmtime(time.time() - days * 86400))


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def reply(self, d):
        b = json.dumps(d).encode(); self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        u = urlparse(self.path); p = [x for x in u.path.split("/") if x and not re.fullmatch(r"v\d+\.0", x)]; f = parse_qs(u.query).get("fields", [""])[0]
        if p == ["me", "accounts"]: return self.reply({"data": [dict(id=k, name=n, access_token="demo-" + k, instagram_business_account=dict(id=ig, username=un)) for k, (n, ig, un, *_) in PAGES.items()]})
        if p == ["debug_token"]: return self.reply({"data": {"expires_at": int(time.time()) + 60 * 86400}})
        if len(p) == 2 and p[1] == "media": return self.reply({"data": [dict(id=f"{p[0]}{n}", caption=t, media_type="VIDEO", media_product_type="REELS", timestamp=stamp(n * 2 + 1), like_count=310 - n * 42, comments_count=18 - n * 2, permalink="https://example.com/") for n, t in enumerate(TITLES)]})
        if len(p) == 2 and p[1] == "insights":
            n = int(p[0][-1]); v = dict(reach=9400 - n * 1300, views=12800 - n * 1900, saved=96 - n * 12, shares=44 - n * 6, ig_reels_avg_watch_time=9200 - n * 900, reels_skip_rate=31 + n * 4)
            return self.reply({"data": [dict(name=k, values=[dict(value=x)]) for k, x in v.items()]})
        if len(p) == 2: return self.reply({"data": []})
        if "followers_count" in f:
            for k, (n, ig, un, a, b) in PAGES.items():
                if p[0] in (k, ig): return self.reply(dict(followers_count=a if p[0] == ig else b, media_count=40))
        if "business_discovery" in f: return self.reply({"error": {"message": "not in the demo", "code": 110}})
        if "status_code" in f: return self.reply(dict(status_code="FINISHED"))
        if "images" in f: return self.reply(dict(images=[dict(width=1080, source="https://example.com/a.jpg")]))
        self.reply(dict(id=p[0], permalink="https://example.com/", permalink_url="https://example.com/", published=True, is_published=True))
    def write(self):
        n = int(self.headers.get("Content-Length", 0)); body = self.rfile.read(n); sent.append((self.command, self.path, body[:4000]))
        i = str(9000 + len(sent)); self.reply(dict(id=i, post_id="101_" + i, video_id=i, success=True))
    do_POST = do_DELETE = write


def start(port=0):
    s = ThreadingHTTPServer(("127.0.0.1", port), Handler); threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, f"http://127.0.0.1:{s.server_port}"
