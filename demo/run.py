#!/usr/bin/env python3
"""Content Studio with invented brands and posts, against a pretend Meta. Everything stays in a temporary folder that is removed at the end."""
import colorsys, datetime, json, os, pathlib, signal, subprocess, sys, tempfile, webbrowser
from PIL import Image, ImageDraw, ImageFont
HERE = pathlib.Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
import fake_meta

REELS = [("sour-coffee", "Why does my coffee taste sour?", 0), ("first-frost", "Packing for the first frost", 1), ("moka-pot", "The moka pot mistake", 0)]
IMAGES = [("trail-snacks", "Five trail snacks that last", 1), ("milk-foam", "Milk foam, explained", 0), ("map-basics", "Read a map in one minute", 1)]
NAMES = ["northwind-coffee", "trail-notes"]


def picture(path, text, hue, size=(1080, 1350)):
    im = Image.new("RGB", size); d = ImageDraw.Draw(im)
    for y in range(size[1]): d.line([(0, y), (size[0], y)], fill=tuple(int(255 * c) for c in colorsys.hls_to_rgb(hue, .16 + .34 * y / size[1], .42)))
    d.ellipse([size[0] * .45, size[1] * .12, size[0] * 1.15, size[1] * .12 + size[0] * .7], fill=tuple(int(255 * c) for c in colorsys.hls_to_rgb(hue + .06, .62, .5)))
    f = ImageFont.load_default(size=104); lines, line = [], ""
    for w in text.split():
        if line and d.textlength(line + " " + w, font=f) > size[0] - 160: lines.append(line); line = w
        else: line = (line + " " + w).strip()
    d.multiline_text((80, size[1] - (150 if size[1] < size[0] * 1.5 else 310) - 124 * len(lines + [line])), "\n".join(lines + [line]), font=f, fill="white", spacing=16)
    path.parent.mkdir(parents=True, exist_ok=True); im.save(path)


def fill(root):
    """Write the sample brands and posts into an empty workspace."""
    root = pathlib.Path(root); day = datetime.date.today(); w = lambda p, t: (p.parent.mkdir(parents=True, exist_ok=True), p.write_text(t))
    brand = lambda about: dict(about=about, audience="Curious beginners", language="English", method="Our own phone videos with captions.", notes="Keep it friendly. One idea per post.", styles=[dict(name="Fast explainer", kind="reel", how="Hook in two seconds, one idea, a cut every two to three seconds.", example="")])
    w(root / "Brands/brands.json", json.dumps({"Northwind Coffee": brand("A small roastery that explains coffee in plain words."), "Trail Notes": brand("Short, practical hiking advice.")}, indent=1))
    w(root / "Brands/series.json", json.dumps([dict(id="0a1b2c3d", brand="Northwind Coffee", name="Coffee myths", season=1, idea="One myth per episode, tested on camera.", episodes=[dict(title="Sour means weak", post="v_northwind-coffee-sour-coffee"), dict(title="Dark roast is stronger", post=None)])]))
    w(root / "config.json", json.dumps(dict(timezone="UTC", default_brand="Northwind Coffee")))
    w(root / ".secrets/meta.token", "demo")
    for n, (slug, title, b) in enumerate(REELS):
        s = f"{NAMES[b]}-{slug}"; d = root / f"Exports/{day - datetime.timedelta(days=n)}_{s}"; still = d / "still.png"
        picture(still, title, .07 + .3 * b + .03 * n, (720, 1280)); w(d / "caption.md", f"# {title}\n\n{title}\n\nA sample caption for the demo. #demo\n")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-loop", "1", "-i", str(still), "-f", "lavfi", "-i", "sine=frequency=220:duration=6", "-t", "6", "-r", "24", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(d / f"{s}_v1.mp4")], check=True)
        still.unlink()
    for n, (slug, title, b) in enumerate(IMAGES):
        d = root / f"Posts/{day - datetime.timedelta(days=n)}_{n + 1:02d}-{NAMES[b]}-{slug}"
        for k, t in enumerate([title, "Start small", "Save this for later"], 1): picture(d / f"out/ig_v1/slide-{k:02d}.png", t, .1 + .3 * b + .05 * n)
        picture(d / "out/post_fb_v1/slide-01.png", title, .1 + .3 * b + .05 * n)
        for c in ("caption.md", "fb-caption.md"): w(d / c, f"# {title}\n\n## Caption\n\n{title}\n\nA sample caption for the demo.\n")


def env(root, url):
    return dict(os.environ, STUDIO_HOME=str(root), PS_GRAPH=url, PS_RUPLOAD=url, STUDIO_CLAUDE=str(HERE / "fake_claude.py"), PS_GH="false")


if __name__ == "__main__":
    port = os.environ.get("STUDIO_PORT", "8790"); signal.signal(signal.SIGTERM, signal.default_int_handler)  # clean up when closed, too
    with tempfile.TemporaryDirectory(prefix="content-studio-demo-") as root:
        print("Making sample posts", flush=True); fill(root); _, url = fake_meta.start()
        p = subprocess.Popen([sys.executable, str(HERE.parent / "studio/server.py")], env=env(root, url))
        if not os.environ.get("STUDIO_NO_BROWSER"): webbrowser.open(f"http://localhost:{port}")
        try: p.wait()
        except KeyboardInterrupt: p.terminate(); p.wait()
