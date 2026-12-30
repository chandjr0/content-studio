"""Where things live, and the owner's settings. The code never stores anything next to itself: posts, settings and keys go in the workspace."""
import json, os, shutil

CODE = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))
ROOT = os.path.abspath(os.path.expanduser(os.environ.get("STUDIO_HOME") or f"{CODE}/workspace"))
FILE = f"{ROOT}/config.json"
DEFAULTS = dict(timezone="UTC", default_brand="", default_voice="", voice_languages=["en"], reel_relay_repo="", whisper_dir="")
FOLDERS = ("Approved Videos", "Exports", "Raw", "Covers", "Posts", "Brands", "Jobs", "Analytics/data", "Editing Kit")


def _read(p, d):
    try: return json.load(open(p))
    except (OSError, ValueError): return d


def setup():
    """Create the workspace the first time, from template/. Existing files are never touched."""
    for d in FOLDERS: os.makedirs(f"{ROOT}/{d}", exist_ok=True)
    os.makedirs(f"{ROOT}/.secrets", mode=0o700, exist_ok=True)
    for base, _, names in os.walk(f"{CODE}/template"):
        for n in names:
            to = os.path.join(ROOT, os.path.relpath(os.path.join(base, n), f"{CODE}/template"))
            if not os.path.exists(to): os.makedirs(os.path.dirname(to), exist_ok=True); shutil.copy(os.path.join(base, n), to)


def get(key):
    return _read(FILE, {}).get(key) or DEFAULTS[key]


def default_brand():
    return get("default_brand") or next(iter(_read(os.environ.get("STUDIO_BRANDS", f"{ROOT}/Brands/brands.json"), {})), "")


def secret(name):
    return f"{ROOT}/.secrets/{name}"


def public():
    """What the browser may know."""
    return dict(timezone=get("timezone"), default_brand=default_brand(), default_voice=get("default_voice"), voice_languages=get("voice_languages"))


def whisper():
    return os.path.expanduser(get("whisper_dir"))


def whisper_cli():
    w = whisper(); own = f"{w}/build/bin/whisper-cli"
    return own if w and os.path.exists(own) else None  # the models are read from the same folder
