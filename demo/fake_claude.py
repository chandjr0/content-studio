#!/usr/bin/env python3
"""Stand-in for the claude command in demo mode: gives one fixed answer, costs nothing."""
import json, re, sys
if "-p" not in sys.argv or "--safe-mode" in sys.argv:
    print(json.dumps(dict(result="## What works\n- This is the demo. With Claude connected, advice from your own numbers shows here.", is_error=False)) if "-p" in sys.argv else ""); sys.exit()
text = sys.stdin.read(); m = re.search(r"put in (.+?/Jobs/[\w-]+)/result\.json", text)
if m: open("claude-demo-folder", "w").write(m[1])
folder = m[1] if m else open("claude-demo-folder").read()
msg = "This is the demo, so no AI is running. With Claude Code connected, I would plan this, show you the script, and wait for your approval before making anything."
json.dump(dict(status="done", title="Demo chat", message=msg), open(folder + "/result.json", "w"))
print(json.dumps(dict(type="system", subtype="init"))); print(json.dumps(dict(type="result", is_error=False, result=msg)))
