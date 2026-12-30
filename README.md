<div align="center">
<img src="studio/icon.svg" width="72" alt="">

# Content Studio

**Plan, review, approve and schedule social posts for all your brands, from your own computer.**

[![Tests](https://github.com/chandjr0/content-studio/actions/workflows/tests.yml/badge.svg)](https://github.com/chandjr0/content-studio/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)

[Try the demo](#try-it-in-a-minute) · [Setup guide](docs/setup.md) · [Ask a question](https://github.com/chandjr0/content-studio/discussions) · [Contribute](CONTRIBUTING.md)
</div>

![The dashboard: what needs your attention, your brands, and the next seven days](docs/home.png)

Content Studio is a small local web app for people who run several social accounts. Finished videos and image posts show up in one place. You approve them, pick a time, and they go out to Facebook, Instagram and TikTok. If you use [Claude Code](https://code.claude.com), you can also ask for new posts and changes in a chat.

There is no hosted service, no database and no sign-up. Your posts, settings and keys are plain files in one folder on your computer.

## What it does

- **Dashboard:** what is waiting for you, and what goes out in the next seven days, per brand.
- **Posts:** review, approve, ask for changes, and schedule reels, carousels and images. Nothing is sent before you approve it.
- **Chat:** ask for a plan, a new video, a change or a week of scheduling. You get a proposal first and confirm it with a button.
- **Results:** followers, views, watch time and saves from your own accounts, next to public numbers of pages you want to beat.
- **Brands:** what each brand is about, its language and editing styles. The assistant reads this before making anything.
- **Editing Kit:** hook patterns and your own reusable graphics, with approve and change notes.

![The posts page, with sample posts from the demo](docs/posts.png)

## Try it in a minute

The demo uses invented brands and a pretend Meta that runs on your computer. You need no accounts, and nothing is posted.

You need Python 3.10 or newer and [ffmpeg](https://ffmpeg.org/download.html), on Linux or macOS. On Windows, use WSL. On Ubuntu, install both with `sudo apt install ffmpeg python3-venv`.

```bash
git clone https://github.com/chandjr0/content-studio.git
cd content-studio
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
bin/content-studio --demo
```

Open http://localhost:8790 if the browser does not open by itself. Press Ctrl+C to stop; the sample posts are removed.

## Use it with your own accounts

```bash
bin/content-studio
```

The first start creates a `workspace` folder with your settings. Each connection is optional, so add only what you need:

| Connection | What it adds |
|---|---|
| Meta access token | Facebook and Instagram scheduling, results |
| TikTok developer app | TikTok scheduling |
| Claude Code | Chat, plans, advice, new videos |
| HeyGen and ElevenLabs | AI presenter and voice, through Claude |
| whisper.cpp | Voice notes to text, on your computer |

The [setup guide](docs/setup.md) covers each one, and where to put your videos and images.

## Good to know before you rely on it

- **Your computer has to be on.** Facebook posts are scheduled at Meta. Instagram and TikTok posts are sent from your computer at their time.
- **Instagram reels are briefly public.** Instagram only accepts a public link, so a reel is uploaded to a GitHub repository you choose, under a random name, and removed after Instagram has fetched it.
- **TikTok starts with drafts.** Until TikTok approves your developer app, videos go to your TikTok drafts and you post them from the phone.
- **The assistant can run commands.** Chat starts Claude Code in its automatic permission mode inside your workspace. It is told not to post or read your keys, but it is not a sandbox. See [SECURITY.md](SECURITY.md).
- **Platform rules are yours to follow.** Use the official APIs with accounts you own.

## How it works

```text
studio/      the web app: server.py (posts, schedule), studio.py (brands, results, chat), app.js (screens)
bin/         commands: start the studio, post to Meta and TikTok, check a video
template/    copied into a new workspace
demo/        sample posts, the pretend Meta, a stand-in for Claude
tests/       end-to-end tests that use the demo
workspace/   yours: posts, settings, keys (never committed)
```

The server uses the Python standard library plus Pillow, and the screens are plain JavaScript with no build step. It listens on `127.0.0.1` only.

## Questions and contributing

- **Questions and ideas:** [Discussions](https://github.com/chandjr0/content-studio/discussions)
- **Bugs:** [open an issue](https://github.com/chandjr0/content-studio/issues/new/choose)
- **Code:** read [CONTRIBUTING.md](CONTRIBUTING.md); small pull requests are welcome
- **Security problems:** report them privately, as described in [SECURITY.md](SECURITY.md)

## License

[MIT](LICENSE). The Inter font in `studio/fonts` has its own license, the [SIL Open Font License](studio/fonts/OFL.txt).

Content Studio is an independent project. It is not affiliated with Meta, TikTok, Anthropic, HeyGen or ElevenLabs.
