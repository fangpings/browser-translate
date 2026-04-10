# Browser Translate — Chrome Extension Design

**Date:** 2026-04-10
**Status:** Approved

## Overview

A Chrome extension that translates entire web pages into Simplified Chinese using a local LLM hosted by LM Studio. The user clicks the extension icon, and all visible text is replaced in-place with Chinese translations. No cloud services, no API keys — everything runs locally.

## Architecture

**Pattern:** Background Service Worker Proxy (Manifest V3)

```
Content Script (content.js)
    ↕ chrome.runtime.sendMessage
Service Worker (background.js)
    ↕ fetch localhost:1234
LM Studio (local LLM)
```

**Files:**

```
browser-translate/
├── manifest.json      # MV3 manifest, permissions, service worker registration
├── background.js      # Service worker — LM Studio API calls
├── content.js         # Content script — DOM walking, text replacement
├── content.css        # Styles for floating progress badge
└── icons/             # Extension icons (16, 48, 128px) — 译 character
```

**Why this architecture:** Content scripts have CORS restrictions in MV3 and can't fetch `localhost:1234` from arbitrary page origins. The background service worker has unrestricted fetch access, making it the natural place for API calls. This is the standard MV3 pattern.

## Translation Flow

1. User clicks extension icon → service worker sends message to content script on current tab
2. Content script walks the DOM using `TreeWalker`, collecting text nodes
3. Text nodes are grouped into translation units by block-level ancestor
4. Translation units are batched into chunks of ~2000 characters
5. Each chunk is sent to the service worker via `chrome.runtime.sendMessage`
6. Service worker POSTs to LM Studio at `http://localhost:1234/v1/chat/completions`
7. Translated text is returned to content script
8. Content script parses numbered responses and replaces `textContent` of original nodes
9. Floating badge shows progress; fades out when complete

## DOM Walking & Chunking

**TreeWalker** traverses `document.body` collecting text nodes. Skip list:

- `<script>`, `<style>`, `<code>`, `<pre>`, `<noscript>` — code/metadata
- `<input>`, `<textarea>`, `<select>` — form elements
- Whitespace-only or number-only nodes
- Nodes already containing Chinese characters

**Translation units:** Text nodes sharing the same block-level ancestor (`p`, `div`, `li`, `h1`–`h6`, `td`, etc.) are grouped into one unit. This gives the LLM sentence-level context even when HTML splits text across multiple nodes (e.g., `<p>This is <b>important</b> text.</p>` → one unit: "This is important text.").

**Chunking:** Units are accumulated into chunks of ~2000 characters. Each chunk is formatted with numbered lines:

```
[1] First paragraph text here...
[2] Second paragraph text here...
[3] List item text...
```

The LLM returns translations in the same numbered format, allowing reliable mapping back to DOM nodes.

## LLM Prompt & API

**System prompt:**

```
You are a translation engine. Translate the following numbered text segments into Simplified Chinese.

Rules:
- Preserve the [N] numbering exactly
- Translate naturally, not word-for-word
- Keep proper nouns, brand names, URLs, and code unchanged
- Keep numbers and punctuation style appropriate for Chinese
- Output ONLY the translated segments, nothing else

Example:
Input: [1] Hello world
Output: [1] 你好世界
```

**API call:**

```json
{
  "model": "auto",
  "messages": [
    { "role": "system", "content": "<system prompt above>" },
    { "role": "user", "content": "[1] Text...\n[2] Text..." }
  ],
  "temperature": 0.1,
  "stream": false
}
```

- **`model: "auto"`** — LM Studio uses whatever model is currently loaded
- **`temperature: 0.1`** — low for consistent, deterministic translations
- **`stream: false`** — simpler parsing; chunks are small enough that waiting is fine

## UI & Progress

**Trigger:** Manual only — user clicks extension icon or uses keyboard shortcut.

**Extension icon:** Uses 译 character. Color changes by state:

| State | Icon Color | Toolbar Badge | Page Overlay |
|-------|-----------|---------------|--------------|
| Idle | Gray | None | None |
| Translating | Blue | `5/12` | Floating progress badge (bottom-right) |
| Done | Green | ✓ | Badge fades out after 2s |
| Error | Red | ! | "LM Studio not running" message |

**Floating badge:** Small overlay in bottom-right corner of the page showing "翻译中 5/12" with a dot progress indicator. Injected via content script, positioned with `position: fixed` and high `z-index`. Fades out 2 seconds after translation completes.

## Error Handling

- **LM Studio unreachable:** Show red icon with `!` badge and floating error "LM Studio not running". Do not retry automatically.
- **Chunk translation fails:** Skip the failed chunk, continue translating remaining chunks. Failed segments keep their original text.
- **Malformed LLM response:** If numbered format can't be parsed, skip that chunk. Original text is preserved.

## Manifest Permissions

```json
{
  "manifest_version": 3,
  "permissions": ["activeTab"],
  "host_permissions": ["http://localhost:1234/*"],
  "action": {},
  "background": { "service_worker": "background.js" },
  "content_scripts": [{
    "matches": ["<all_urls>"],
    "js": ["content.js"],
    "css": ["content.css"],
    "run_at": "document_idle"
  }]
}
```

- **`activeTab`** — access to current tab when user clicks the icon
- **`host_permissions` for localhost:1234** — allows service worker to call LM Studio API

## Out of Scope

- Auto-translate on page load
- Settings page / popup UI
- Multiple target languages
- Translation caching/persistence
- Safari or Firefox support
- Configurable LM Studio endpoint
