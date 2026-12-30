# Contributing

Thank you for helping. Bug reports, fixes, documentation and ideas are all welcome.

## Before you start

- **A question or an idea:** use [Discussions](https://github.com/chandjr0/content-studio/discussions).
- **A bug:** open an issue with the steps to repeat it. Never paste tokens, or files from `.secrets`.
- **A larger change:** open an issue first, so we agree on the approach before you spend time on it.

## Working on the code

```bash
git clone https://github.com/YOUR-NAME/content-studio.git
cd content-studio
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
bin/content-studio --demo                  # try your change without real accounts
python3 -m unittest discover tests -v      # needs ffmpeg
node --check studio/app.js
```

A change to `app.js` or `index.html` shows after a page reload. Restart after changing Python files.

## What fits this project

- **Simple to use.** Prefer removing a step over adding an option.
- **Few dependencies.** Python standard library and Pillow; plain JavaScript without a build step.
- **Local and private.** No telemetry. Nothing leaves the computer unless the owner asked for it.
- **The owner decides.** Nothing is posted, scheduled or paid for without a clear action from the person using it.
- **Plain words** on screen. Say what happened and what to do next.

## Pull requests

1. Fork the repository and make a branch.
2. Keep it to one topic, and add a test when behaviour changes.
3. Run the commands above.
4. Describe what changed and why. For a visible change, add a screenshot from the demo.

By contributing you agree that your work is released under the [MIT license](LICENSE). Please follow the [code of conduct](CODE_OF_CONDUCT.md).
