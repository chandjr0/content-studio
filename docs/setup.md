# Setup guide

Start the studio once with `bin/content-studio`. It creates `workspace/`, where everything below goes. To keep the workspace somewhere else, set `STUDIO_HOME` to that folder.

## Settings: `workspace/config.json`

| Setting | Meaning |
|---|---|
| `timezone` | Your time zone, for example `Europe/London`. All times on screen and in the queue use it. |
| `default_brand` | The brand for posts that name none. Empty means the first brand. |
| `default_voice` | The ElevenLabs voice picked first in Chat. |
| `voice_languages` | Languages you speak in voice notes, for example `["en", "ur"]`. |
| `reel_relay_repo` | `you/some-public-repo`, needed for Instagram reels (see below). |
| `whisper_dir` | Folder of whisper.cpp, for voice notes. |

Restart the studio after changing the time zone. Edit your brands on the Brands page, or in `workspace/Brands/brands.json`. Use the exact name of your Facebook Page as the brand name.

## Where posts come from

| Kind | Put it here |
|---|---|
| Video | `Exports/2026-01-31_my-topic/my-topic_v1.mp4`, with `caption.md` (a `# Title` line, then the caption) |
| Image post | `Posts/2026-01-31_01-my-topic/out/ig_v1/slide-01.png` and more slides, `out/post_fb_v1/slide-01.png`, `caption.md` and `fb-caption.md` (text under `## Caption`) |
| Reel cover | `Covers/my-topic/cover_v1.jpg` |

A higher version number replaces the older one in the list. Include the brand in the folder name (`2026-01-31_my-brand-my-topic`) if you have several. You can also press **Upload a finished post** on the Posts page.

## Facebook and Instagram

You need a Facebook Page, and an Instagram business or creator account linked to it.

1. Create an app at [developers.facebook.com](https://developers.facebook.com/).
2. In Meta Business Settings, create a system user, give it your Pages and Instagram accounts, and generate a token for the app. It needs permission to list and manage Pages, read engagement and insights, and publish to Instagram.
3. Save it with `bin/save-key meta`. The token is not shown on screen.
4. Check it with `bin/post-scheduler check`.

**Instagram reels** also need the [GitHub command line](https://cli.github.com/), signed in, and a public repository of yours with at least one commit, named in `reel_relay_repo`. The reel is attached to a temporary release there and deleted after Instagram has fetched it. During that time anyone with the link can see it.

## Sending posts on time

On Linux with systemd:

```bash
bin/install-timers
```

`bin/install-timers --remove` takes them away again. On macOS, add two lines with `crontab -e`, with your own folder:

```text
*/2 * * * * cd /path/to/content-studio && PATH=/opt/homebrew/bin:/usr/local/bin:$PATH python3 bin/post-scheduler run
*/2 * * * * cd /path/to/content-studio && PATH=/opt/homebrew/bin:/usr/local/bin:$PATH python3 bin/tiktok run
```

If you use a virtual environment, start `bin/install-timers` while it is active, or use its Python in the cron lines. A post more than three hours late is marked as missed and not sent.

## TikTok

1. Create an app at [developers.tiktok.com](https://developers.tiktok.com/) with Login Kit and the Content Posting API.
2. Save its keys as `workspace/.secrets/tiktok.json`:

   ```json
   {"client_key": "...", "client_secret": "...", "redirect_uri": "..."}
   ```

3. Press **Connect TikTok** on the Connections page. If your redirect address is not the studio itself (`/tiktok/callback`), finish with `bin/tiktok finish "<the address you landed on>"`.

Add `"public": true` after TikTok approves the app, and `"stats": true` if the app has the `user.info.stats` and `video.list` scopes.

## Claude Code

Install [Claude Code](https://code.claude.com) and sign in with `claude`. Chat then works. What the assistant may do in your workspace is written in `workspace/CLAUDE.md`; change it to fit how you work. Usage counts toward your own Claude plan.

- **HeyGen:** connect HeyGen's MCP server in Claude Code under the name `heygen`, then press Refresh under **HeyGen video** in Chat.
- **ElevenLabs:** save your key with `bin/save-key elevenlabs`.

Both can cost credits. The assistant is told to ask before spending any.

## Voice notes

Build [whisper.cpp](https://github.com/ggml-org/whisper.cpp), download the models `base` and `large-v3-turbo-q5_0` into its `models` folder, and set `whisper_dir`. In Chrome, the words also appear while you speak; for that, Chrome sends the sound to Google.

## Checking a video

`bin/viral-check video.mp4` measures length, cuts, pace, loudness and silences. The limits are rules of thumb.
