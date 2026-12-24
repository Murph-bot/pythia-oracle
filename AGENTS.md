# Pythia

An AI oracle in the browser: static page in `public/`, one Pages Function in `functions/api/chat.js`.

- `bash scripts/check.sh` before a PR. CI runs the same script.
- Use the `verify` skill after any change to the page, the chat function or the prompts.
- Deploy only when the owner says so. It needs their Cloudflare login.
- Model replies are untrusted. Always render them with `textContent`, never `innerHTML`.
- `index.html` has no inline script, so the content security policy can stay strict.
- Only `public/` is published. Never point `pages_build_output_dir` at the repo root: it once leaked tests and config.
- Pin model names, never `-latest`. Never send visitor text to DeepSeek, GLM or MiniMax's own APIs.
- Read `docs/chat-notes.md` before changing the chat function. It covers modes, signed history, limits and model quirks.
