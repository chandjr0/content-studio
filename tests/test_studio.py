"""End-to-end tests against the pretend Meta in demo/. No network, no accounts. Run: python3 -m unittest discover tests"""
import datetime, json, os, pathlib, socket, subprocess, sys, tempfile, time, unittest, urllib.error, urllib.request
CODE = pathlib.Path(__file__).resolve().parent.parent; sys.path.insert(0, str(CODE / "demo"))
import fake_meta, run as demo


class Studio(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory(); cls.root = pathlib.Path(cls.tmp.name); demo.fill(cls.root)
        cls.meta, url = fake_meta.start()
        with socket.socket() as s: s.bind(("127.0.0.1", 0)); cls.port = s.getsockname()[1]
        cls.proc = subprocess.Popen([sys.executable, str(CODE / "studio/server.py")], env=dict(demo.env(cls.root, url), STUDIO_PORT=str(cls.port)), stdout=subprocess.DEVNULL)
        for _ in range(80):
            try:
                if cls.get("/api/state")["synced"]: return
            except OSError: pass
            time.sleep(.25)
        raise RuntimeError("the server did not start")

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate(); cls.proc.wait(); cls.meta.shutdown(); cls.meta.server_close(); cls.tmp.cleanup()

    @classmethod
    def call(cls, path, body=None, headers=None):
        h = {"X-Studio": "1", "Content-Type": "application/json"} if headers is None else headers
        r = urllib.request.Request(f"http://127.0.0.1:{cls.port}{path}", data=None if body is None else json.dumps(body).encode(), headers=h)
        try:
            with urllib.request.urlopen(r, timeout=30) as u: return u.status, u.read()
        except urllib.error.HTTPError as e:
            with e: return e.code, e.read()

    @classmethod
    def get(cls, path): return json.loads(cls.call(path)[1])
    def item(self, iid): return next(i for i in self.get("/api/state")["items"] if i["id"] == iid)
    def post(self, path, **b):
        c, r = self.call("/api/" + path, b); self.assertEqual(c, 200, r); return json.loads(r)

    def test_posts_belong_to_their_brand(self):
        s = self.get("/api/state"); self.assertEqual(len(s["items"]), 6); self.assertEqual({a["name"] for a in s["accounts"]}, {"Northwind Coffee", "Trail Notes"})
        self.assertTrue(all(i["status"] == "review" for i in s["items"] if "moka" in i["id"] or "map" in i["id"]))

    def test_pages_and_files_load(self):
        for p in ("/", "/app.js", "/icon.svg", "/Inter-400.woff2", "/thumb/v_northwind-coffee-moka-pot/ig/0", "/api/connections", "/api/brand?name=Trail%20Notes"): self.assertEqual(self.call(p)[0], 200, p)

    def test_schedule_move_cancel(self):
        iid = "v_northwind-coffee-sour-coffee"; at = lambda h: (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=h)).strftime("%Y-%m-%d %H:%M")
        plan = dict(id=iid, when=at(5), igcap="Hello", fbcap="Hello", targets=[dict(name="Northwind Coffee", ig=True, fb=True)])
        c, r = self.call("/api/schedule", plan); self.assertEqual(c, 400); self.assertIn(b"Approve this post first", r)
        self.post("approve", id=iid); self.assertEqual(self.item(iid)["status"], "ready"); self.assertTrue(list((self.root / "Approved Videos").glob("*.mp4")))
        self.post("schedule", **plan); i = self.item(iid); self.assertEqual((i["status"], i["queue"][0]["fb"], i["queue"][0]["ig"]), ("scheduled", "scheduled", "waiting"))
        self.post("move", qid=i["queue"][0]["id"], when=at(8)); self.assertGreater(self.item(iid)["queue"][0]["ts"], i["queue"][0]["ts"])
        self.post("cancel", qid=i["queue"][0]["id"]); self.assertEqual(self.item(iid)["status"], "ready")

    def test_image_post_schedules(self):
        i = next(x for x in self.get("/api/state")["items"] if "trail-snacks" in x["id"]); self.assertEqual(i["kind"], "carousel"); self.post("approve", id=i["id"])
        w = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=2)).strftime("%Y-%m-%d %H:%M")
        self.post("schedule", id=i["id"], when=w, igcap="Hi", fbcap="Hi", targets=[dict(name="Trail Notes", ig=True, fb=True)]); self.assertEqual(self.item(i["id"])["status"], "scheduled")

    def test_chat_answers(self):
        j = self.post("job", name="Northwind Coffee", prompt="Plan a reel")["id"]
        for _ in range(60):
            x = next(x for x in self.get("/api/state")["jobs"] if x["id"] == j)
            if x["status"] == "done": break
            time.sleep(.25)
        self.assertEqual(x["status"], "done"); self.assertIn("demo", x["messages"][-1]["text"])

    def test_other_websites_are_refused(self):
        self.assertEqual(self.call("/api/approve", {"id": "x"}, {})[0], 403)
        self.assertEqual(self.call("/api/approve", {"id": "x"}, {"X-Studio": "1", "Origin": "https://evil.example"})[0], 403)
        self.assertEqual(self.call("/api/state", None, {"Host": "evil.example"})[0], 403)

    def test_keys_are_never_served(self):
        self.assertNotIn(b"demo-101", self.call("/api/state")[1])
        for p in ("/.secrets/meta.token", "/file/..%2f.secrets/ig/0", "/fonts/../../.secrets/meta.token"): self.assertEqual(self.call(p)[0], 404)


class Workspace(unittest.TestCase):
    def test_first_start_creates_it_and_keeps_edits(self):
        with tempfile.TemporaryDirectory() as t:
            go = lambda: subprocess.run([sys.executable, "-c", "import config; config.setup()"], cwd=CODE / "studio", env=dict(os.environ, STUDIO_HOME=t + "/new", PYTHONDONTWRITEBYTECODE="1"), check=True)
            go(); f = pathlib.Path(t, "new/config.json"); self.assertTrue(f.exists()); f.write_text('{"timezone": "Asia/Tokyo"}'); go(); self.assertIn("Tokyo", f.read_text())
            self.assertEqual(os.stat(t + "/new/.secrets").st_mode & 0o777, 0o700)


if __name__ == "__main__": unittest.main()
