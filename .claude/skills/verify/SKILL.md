---
name: verify
description: Run Pythia locally and talk to her like a visitor. Use after any change to the chat function, the page or the prompts, and before opening a PR.
---

# Verify Pythia

1. `npm run dev`. The `[ai]` binding needs a Cloudflare login, so without one the server stops. Then run a copy without it:

   ```bash
   d=$(mktemp -d) && cp -r functions public "$d" && sed '/^\[ai\]/,/^binding = "AI"/d' wrangler.toml > "$d/wrangler.toml" && cd "$d" && npx --yes wrangler@4.148.0 pages dev
   ```

2. In a browser, at desktop size and at 390px wide: click an example question, type `surprise` and `prophecy`, complete a command with Tab, reload and check that the log is still there. `share` must produce a picture, and the `prophecy` overlay must disappear again. The console must show no errors.
3. `POST /api/chat` with `{"mode":"nope","message":"x"}` must answer 400 `BAD_MODE`.

Without the `[ai]` binding or a provider key the replies are the fallback lines, so step 2 doesn't check the model. Say so in your report. `npm run eval` checks the replies and costs model money, so ask first.
