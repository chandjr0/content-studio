# Security

## Report a problem

Please report privately with [GitHub's security form](https://github.com/chandjr0/content-studio/security/advisories/new), not in a public issue. Include the steps to repeat it. Fixes are made on the latest version only.

## What to know when you run it

- The server listens on `127.0.0.1` and refuses requests from other websites. It has no login, so anyone using your computer account can use it. Do not put it on the internet or behind a tunnel.
- Keys are stored as plain files in `workspace/.secrets`, readable only by your user. Git ignores the workspace.
- Chat runs Claude Code with `--permission-mode auto` inside the workspace. Reading `.secrets` and using the posting commands are on its deny list. That list prevents mistakes; it is not a sandbox. A link or file you give it could contain hostile instructions. Run the studio under a separate user or in a virtual machine if you need stronger isolation.
- Instagram reels are public for a short time while Instagram fetches them, in the repository you set as `reel_relay_repo`.

If a key leaks, revoke it at the service that issued it, then save a new one.
