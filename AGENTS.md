---
description: "Guidance for working in the StreamGIF Chrome extension repo. Use when making changes or adding features."
---

# StreamGIF Agent Notes

## Project Summary
- Chrome extension (Manifest V3) written in vanilla JavaScript.
- No build or test system. Load unpacked in Chrome for manual testing.
- See the [README](README.md) for user-facing setup and usage.

## How To Run/Test
- Open `chrome://extensions/`, enable Developer Mode, and Load unpacked.
- Select the repo root folder.
- Use a YouTube livestream page to exercise capture flows.

## Key Files
- `popup.js`: popup UI and capture controls.
- `content.js`: in-page capture, frame picker overlay, GIF encoding.
- `options.js`: watermark settings UI using `chrome.storage`.
- `background.js`: service worker, minimal logic.
- `lib/gif-encoder-browser.js`: third-party GIF encoder.

## Conventions And Pitfalls
- No module system; shared helpers (e.g., `fmtTime`) are duplicated between `popup.js` and `content.js`.
- `content.js` guards double injection with `window.__streamgif_loaded`.
- YouTube selectors are fragile; prefer reusing existing selector logic when changing capture.
- Max segment length is capped (5 minutes) to control GIF size.
