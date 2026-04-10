# Browser Translate

A Chrome extension that translates entire web pages into Simplified Chinese using a local LLM hosted by [LM Studio](https://lmstudio.ai/). No cloud services, no API keys — everything runs locally.

## How It Works

Click the extension icon on any web page. The extension walks the DOM, extracts text, batches it into chunks, and sends each chunk to your local LM Studio instance for translation. Translated text replaces the original in-place, preserving page layout.

## Prerequisites

- **Google Chrome** (or any Chromium-based browser)
- **LM Studio** running locally with a model loaded, serving on `http://localhost:1234`

## Installation

1. Clone this repository:
   ```bash
   git clone https://github.com/fangpings/browser-translate.git
   ```
2. Open `chrome://extensions/` in Chrome
3. Enable **Developer mode** (top right toggle)
4. Click **Load unpacked** and select the `browser-translate/` directory
5. The extension icon (译) appears in your toolbar

## Usage

1. Start LM Studio and load a translation-capable model
2. Navigate to any English web page
3. Click the 译 extension icon
4. Watch the floating progress badge as chunks are translated
5. Page text is replaced with Simplified Chinese in-place

## Architecture

```
Content Script (content.js)     ← DOM walking, text replacement
    ↕ chrome.runtime.sendMessage
Service Worker (background.js)  ← LM Studio API proxy
    ↕ fetch
LM Studio (localhost:1234)      ← Local LLM
```

- **Manifest V3** Chrome extension
- **Content script** extracts text nodes via `TreeWalker`, groups by block-level ancestor, batches into ~2000-char chunks with numbered format
- **Service worker** proxies API calls to LM Studio's OpenAI-compatible endpoint (`/v1/chat/completions`)
- **Floating badge** shows translation progress in the bottom-right corner

## Limitations

- Chrome only (Chromium-based browsers should also work)
- Translates to Simplified Chinese only
- No undo — reload the page to restore original text
- Does not translate inside iframes
- Skips `<code>`, `<pre>`, `<script>`, `<style>`, form elements, and text that is already Chinese
