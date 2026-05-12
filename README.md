# StreamGIF — Livestream Timelapse Capture

A Chrome extension that surgically extracts timelapse GIFs from YouTube livestreams and copies them directly to your clipboard.

## Features
- **Targeted extraction** — pulls only the requested time segment, no full downloads
- **Speed multiplier** — 2×–30× speed for timelapse effect
- **Zero-click export** — GIF lands directly on system clipboard, ready to paste
- **Permanent watermarks** — text or image watermarks stored locally, burned into every GIF
- **Configurable output** — width, FPS, start/end timestamps

## Installation (Developer Mode)
1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer Mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `streamgif-extension` folder
5. The extension icon will appear in your toolbar

## Usage
1. Navigate to a YouTube livestream (or any YouTube video with a seekable buffer)
2. Click the StreamGIF icon in the toolbar
3. Enter **Start Time** and **End Time** (format: `HH:MM:SS` or `MM:SS`)
4. Adjust **Speed Multiplier** (10× = 10-second clip becomes 1-second GIF)
5. Click **CAPTURE GIF**
6. Wait for encoding — the GIF is copied to your clipboard automatically
7. Paste directly into Discord, Slack, Twitter, etc.

## Watermark Setup
- Click the ⚙ settings icon in the popup (or go to extension options)
- Choose **Text Watermark** or **Image Watermark** (logo/PNG)
- Set position, opacity, font size, and color
- Click **SAVE WATERMARK** — settings persist across browser restarts

## Technical Notes
- GIF encoding runs entirely in your browser (no server, no uploads)
- NeuQuant neural network quantizes each frame to 256 colors
- LZW compression produces optimized GIF files
- Max segment length: 5 minutes (to keep GIF sizes manageable)
- The extension pauses the video temporarily during frame capture
- Clipboard write requires the YouTube tab to be in focus

## Limitations
- YouTube must allow seeking in the livestream buffer (most do for the last 2–3 hours)
- Some DRM-protected or private streams may not be seekable
- Very long segments + high FPS = large GIF files (check the size estimate in the footer)
- `image/gif` clipboard type support varies by OS/app — works in Discord, Slack, most browsers

## File Structure
```
streamgif-extension/
├── manifest.json           # Extension manifest (MV3)
├── popup.html / popup.js   # Main popup UI and logic
├── content.js              # Injected into YouTube — frame capture + GIF encoding
├── options.html / options.js  # Watermark settings page
├── background.js           # Service worker
├── lib/
│   └── gif-encoder-browser.js  # Browser-compatible GIF encoder (NeuQuant + LZW)
└── icons/                  # Extension icons
```
