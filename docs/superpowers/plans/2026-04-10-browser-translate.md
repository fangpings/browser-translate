# Browser Translate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Chrome extension that translates entire web pages into Simplified Chinese via a local LM Studio instance.

**Architecture:** Manifest V3 extension with a background service worker proxying API calls to LM Studio (localhost:1234) and a content script handling DOM walking, text chunking, and in-place replacement. Manual trigger via extension icon click.

**Tech Stack:** Chrome Extension Manifest V3, vanilla JavaScript, LM Studio OpenAI-compatible API

---

## File Structure

```
browser-translate/
├── manifest.json      # MV3 config: permissions, service worker, content script registration
├── background.js      # Service worker: icon click handler, LM Studio API proxy
├── content.js         # Content script: DOM walking, chunking, text replacement, progress badge
├── content.css        # Floating progress badge styles
├── icons/
│   ├── icon-16.png    # Toolbar icon
│   ├── icon-48.png    # Extensions page icon
│   └── icon-128.png   # Chrome Web Store icon
└── tests/
    └── test-page.html # Manual test page with mixed content
```

- `manifest.json` — extension entry point, declares all permissions and registrations
- `background.js` — listens for icon clicks (chrome.action.onClicked), receives translation requests from content script, calls LM Studio API, returns results. Also manages icon badge state.
- `content.js` — all DOM logic: TreeWalker text extraction, block-ancestor grouping, chunking, numbered format construction, response parsing, text replacement, and floating progress badge lifecycle.
- `content.css` — styles for the floating progress badge (position, animation, z-index)
- `tests/test-page.html` — a static HTML page with varied content (paragraphs, lists, headings, code blocks, forms, Chinese text) for manual testing

---

### Task 1: Manifest and Extension Skeleton

**Files:**
- Create: `manifest.json`
- Create: `background.js`
- Create: `content.js`
- Create: `content.css`

- [ ] **Step 1: Create manifest.json**

```json
{
  "manifest_version": 3,
  "name": "Browser Translate",
  "version": "1.0.0",
  "description": "Translate web pages into Simplified Chinese using local LM Studio",
  "permissions": ["activeTab"],
  "host_permissions": ["http://localhost:1234/*"],
  "action": {
    "default_title": "Translate this page"
  },
  "background": {
    "service_worker": "background.js"
  },
  "content_scripts": [
    {
      "matches": ["<all_urls>"],
      "js": ["content.js"],
      "css": ["content.css"],
      "run_at": "document_idle"
    }
  ],
  "icons": {
    "16": "icons/icon-16.png",
    "48": "icons/icon-48.png",
    "128": "icons/icon-128.png"
  }
}
```

- [ ] **Step 2: Create stub background.js**

```javascript
// background.js — Service worker: handles icon click and LM Studio API proxy

chrome.action.onClicked.addListener(async (tab) => {
  chrome.tabs.sendMessage(tab.id, { action: "translate" });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "translateChunk") {
    // TODO: Task 3 implements this
    sendResponse({ error: "not implemented" });
  }
  return true; // keep sendResponse channel open for async
});
```

- [ ] **Step 3: Create stub content.js**

```javascript
// content.js — Content script: DOM walking, chunking, translation, progress

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "translate") {
    console.log("Browser Translate: translate triggered");
    // TODO: Task 2 implements DOM walking, Task 4 wires it all together
  }
});
```

- [ ] **Step 4: Create empty content.css**

```css
/* content.css — Floating progress badge styles (Task 5) */
```

- [ ] **Step 5: Generate extension icons**

Create `icons/` directory with 16x16, 48x48, and 128x128 PNG icons. Generate simple icons with the 译 character on a gray background using a canvas script:

```javascript
// Save as /tmp/gen-icons.js and run with: node /tmp/gen-icons.js
const { createCanvas } = require("canvas");
const fs = require("fs");
const path = require("path");

const dir = path.join(process.argv[2] || ".", "icons");
fs.mkdirSync(dir, { recursive: true });

for (const size of [16, 48, 128]) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext("2d");

  // Gray background with rounded feel
  ctx.fillStyle = "#6b7280";
  ctx.fillRect(0, 0, size, size);

  // White 译 character
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold ${Math.round(size * 0.6)}px sans-serif`;
  ctx.fillText("译", size / 2, size / 2 + size * 0.03);

  const buf = canvas.toBuffer("image/png");
  fs.writeFileSync(path.join(dir, `icon-${size}.png`), buf);
  console.log(`Created icon-${size}.png`);
}
```

Run: `npm install canvas && node /tmp/gen-icons.js /Users/shifangping/Work/browser-translate`

If `canvas` npm package is hard to install (native deps), create icons manually: any 16/48/128 PNG with "译" text works. Or use a simple solid-color square as placeholder — the icon is cosmetic.

- [ ] **Step 6: Load extension in Chrome and verify**

1. Open `chrome://extensions/`
2. Enable "Developer mode" (top right)
3. Click "Load unpacked" → select the `browser-translate/` directory
4. Verify: extension appears with name "Browser Translate" and icon
5. Navigate to any page, click the extension icon
6. Open DevTools console → verify "Browser Translate: translate triggered" appears

- [ ] **Step 7: Commit**

```bash
git add manifest.json background.js content.js content.css icons/
git commit -m "feat: extension skeleton with manifest, stubs, and icons"
```

---

### Task 2: DOM Walking and Text Chunking

**Files:**
- Modify: `content.js`

- [ ] **Step 1: Create a test page for manual testing**

Create `tests/test-page.html`:

```html
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Translation Test Page</title></head>
<body>
  <h1>Main Heading</h1>
  <p>This is a simple paragraph with some text that should be translated.</p>
  <p>This paragraph has <b>bold text</b> and <em>italic text</em> mixed in.</p>

  <h2>A List</h2>
  <ul>
    <li>First item in the list</li>
    <li>Second item with a <a href="https://example.com">link</a></li>
    <li>Third item</li>
  </ul>

  <h2>Code Block (should be skipped)</h2>
  <pre><code>const x = 42;
console.log("hello world");</code></pre>

  <h2>Form Elements (should be skipped)</h2>
  <input type="text" placeholder="Type here">
  <textarea>Some textarea content</textarea>

  <h2>Already Chinese (should be skipped)</h2>
  <p>这段文字已经是中文了，不需要翻译。</p>

  <h2>Mixed Content</h2>
  <p>Visit <a href="https://google.com">Google</a> for more information about the product launch on January 15th.</p>

  <table>
    <tr><td>Row 1, Cell 1</td><td>Row 1, Cell 2</td></tr>
    <tr><td>Row 2, Cell 1</td><td>Row 2, Cell 2</td></tr>
  </table>
</body>
</html>
```

- [ ] **Step 2: Implement collectTextNodes function**

Add to `content.js`:

```javascript
const SKIP_TAGS = new Set([
  "SCRIPT", "STYLE", "CODE", "PRE", "NOSCRIPT",
  "INPUT", "TEXTAREA", "SELECT", "OPTION",
  "SVG", "MATH", "CANVAS",
]);

const BLOCK_TAGS = new Set([
  "P", "DIV", "LI", "H1", "H2", "H3", "H4", "H5", "H6",
  "TD", "TH", "BLOCKQUOTE", "ARTICLE", "SECTION", "HEADER",
  "FOOTER", "FIGCAPTION", "DT", "DD",
]);

function isChineseText(text) {
  const chineseChars = text.match(/[\u4e00-\u9fff]/g);
  if (!chineseChars) return false;
  const nonSpace = text.replace(/\s/g, "");
  return chineseChars.length / nonSpace.length > 0.5;
}

function getBlockAncestor(node) {
  let el = node.parentElement;
  while (el && el !== document.body) {
    if (BLOCK_TAGS.has(el.tagName)) return el;
    el = el.parentElement;
  }
  return document.body;
}

function collectTextNodes() {
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        // Skip nodes inside excluded tags
        let parent = node.parentElement;
        while (parent) {
          if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
          parent = parent.parentElement;
        }
        // Skip whitespace-only or number-only
        const trimmed = node.textContent.trim();
        if (!trimmed || /^\d+$/.test(trimmed)) return NodeFilter.FILTER_REJECT;
        // Skip already-Chinese text
        if (isChineseText(trimmed)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    }
  );

  const nodes = [];
  while (walker.nextNode()) {
    nodes.push(walker.currentNode);
  }
  return nodes;
}
```

- [ ] **Step 3: Implement groupByBlock function**

Add to `content.js`:

```javascript
function groupByBlock(textNodes) {
  const groups = new Map(); // blockElement -> [textNode, ...]

  for (const node of textNodes) {
    const block = getBlockAncestor(node);
    if (!groups.has(block)) {
      groups.set(block, []);
    }
    groups.get(block).push(node);
  }

  // Convert to array of translation units
  // Each unit: { text: combined text, nodes: [textNode, ...] }
  const units = [];
  for (const [block, nodes] of groups) {
    const text = nodes.map((n) => n.textContent.trim()).join(" ");
    if (text.length > 0) {
      units.push({ text, nodes });
    }
  }
  return units;
}
```

- [ ] **Step 4: Implement buildChunks function**

Add to `content.js`:

```javascript
const CHUNK_SIZE = 2000;

function buildChunks(units) {
  const chunks = []; // each chunk: [{ index, unit }, ...]
  let current = [];
  let currentLen = 0;
  let globalIndex = 0;

  for (const unit of units) {
    const entryLen = `[${globalIndex + 1}] ${unit.text}\n`.length;

    if (currentLen + entryLen > CHUNK_SIZE && current.length > 0) {
      chunks.push(current);
      current = [];
      currentLen = 0;
    }

    current.push({ index: globalIndex + 1, unit });
    currentLen += entryLen;
    globalIndex++;
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

function formatChunk(chunk) {
  return chunk.map((entry) => `[${entry.index}] ${entry.unit.text}`).join("\n");
}
```

- [ ] **Step 5: Test DOM walking manually**

1. Open `tests/test-page.html` in Chrome (with extension loaded)
2. Temporarily add to the message listener in `content.js`:

```javascript
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "translate") {
    const nodes = collectTextNodes();
    console.log("Text nodes found:", nodes.length);
    const units = groupByBlock(nodes);
    console.log("Translation units:", units.length);
    units.forEach((u, i) => console.log(`  Unit ${i}: "${u.text.substring(0, 60)}..."`));
    const chunks = buildChunks(units);
    console.log("Chunks:", chunks.length);
    chunks.forEach((c, i) => console.log(`  Chunk ${i}:\n${formatChunk(c)}`));
  }
});
```

3. Click extension icon on test page
4. Check DevTools console. Expected:
   - Text nodes: ~15-20 (paragraphs, headings, list items, table cells)
   - Translation units: ~12 (grouped by block)
   - Chunks: 1-2 (test page is small)
   - Code block content, form elements, and Chinese paragraph should NOT appear
   - "bold text", "italic text" should be merged into their parent paragraph's unit

- [ ] **Step 6: Commit**

```bash
git add content.js tests/test-page.html
git commit -m "feat: DOM walking with TreeWalker, block grouping, and text chunking"
```

---

### Task 3: Background Service Worker — LM Studio API Proxy

**Files:**
- Modify: `background.js`

- [ ] **Step 1: Implement the translation API call**

Replace `background.js` entirely:

```javascript
// background.js — Service worker: icon click handler and LM Studio API proxy

const LM_STUDIO_URL = "http://localhost:1234/v1/chat/completions";

const SYSTEM_PROMPT = `You are a translation engine. Translate the following numbered text segments into Simplified Chinese.

Rules:
- Preserve the [N] numbering exactly
- Translate naturally, not word-for-word
- Keep proper nouns, brand names, URLs, and code unchanged
- Keep numbers and punctuation style appropriate for Chinese
- Output ONLY the translated segments, nothing else

Example:
Input: [1] Hello world
Output: [1] 你好世界`;

chrome.action.onClicked.addListener(async (tab) => {
  // Set icon to blue "translating" state
  chrome.action.setBadgeBackgroundColor({ color: "#1e40af", tabId: tab.id });
  chrome.action.setBadgeText({ text: "...", tabId: tab.id });

  chrome.tabs.sendMessage(tab.id, { action: "translate" });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "translateChunk") {
    handleTranslateChunk(message.text)
      .then((result) => sendResponse({ result }))
      .catch((err) => sendResponse({ error: err.message }));
    return true; // keep channel open for async response
  }

  if (message.action === "updateBadge") {
    const tabId = sender.tab.id;
    if (message.state === "progress") {
      chrome.action.setBadgeBackgroundColor({ color: "#1e40af", tabId });
      chrome.action.setBadgeText({ text: message.text, tabId });
    } else if (message.state === "done") {
      chrome.action.setBadgeBackgroundColor({ color: "#16a34a", tabId });
      chrome.action.setBadgeText({ text: "✓", tabId });
      setTimeout(() => chrome.action.setBadgeText({ text: "", tabId }), 3000);
    } else if (message.state === "error") {
      chrome.action.setBadgeBackgroundColor({ color: "#dc2626", tabId });
      chrome.action.setBadgeText({ text: "!", tabId });
    }
  }
});

async function handleTranslateChunk(text) {
  const response = await fetch(LM_STUDIO_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "auto",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: text },
      ],
      temperature: 0.1,
      stream: false,
    }),
  });

  if (!response.ok) {
    throw new Error(`LM Studio returned ${response.status}: ${response.statusText}`);
  }

  const data = await response.json();
  return data.choices[0].message.content;
}
```

- [ ] **Step 2: Test API proxy with LM Studio running**

1. Start LM Studio and load a model
2. Reload extension at `chrome://extensions/`
3. Open DevTools on any page → Console
4. Run manually in console:

```javascript
chrome.runtime.sendMessage(
  { action: "translateChunk", text: "[1] Hello world\n[2] Good morning" },
  (response) => console.log("Response:", response)
);
```

5. Expected: `response.result` contains `[1] 你好世界\n[2] 早上好` (or similar)
6. If LM Studio is not running, expected: `response.error` contains connection error

- [ ] **Step 3: Test API proxy with LM Studio NOT running**

1. Stop LM Studio
2. Run the same console command from Step 2
3. Expected: `response.error` contains a connection error message (e.g., "Failed to fetch")

- [ ] **Step 4: Commit**

```bash
git add background.js
git commit -m "feat: service worker with LM Studio API proxy and badge management"
```

---

### Task 4: Wire Up Translation Pipeline

**Files:**
- Modify: `content.js`

- [ ] **Step 1: Implement parseTranslation function**

Add to `content.js`:

```javascript
function parseTranslation(responseText) {
  const translations = new Map(); // index -> translated text
  const lines = responseText.split("\n");

  for (const line of lines) {
    const match = line.match(/^\[(\d+)\]\s*(.+)$/);
    if (match) {
      translations.set(parseInt(match[1], 10), match[2].trim());
    }
  }

  return translations;
}
```

- [ ] **Step 2: Implement applyTranslations function**

Add to `content.js`:

```javascript
function applyTranslations(chunk, translations) {
  for (const entry of chunk) {
    const translated = translations.get(entry.index);
    if (!translated) continue;

    const nodes = entry.unit.nodes;
    if (nodes.length === 1) {
      // Simple case: one text node per unit
      nodes[0].textContent = translated;
    } else {
      // Multiple text nodes share one translation.
      // Put the full translation in the first node, clear the rest.
      nodes[0].textContent = translated;
      for (let i = 1; i < nodes.length; i++) {
        nodes[i].textContent = "";
      }
    }
  }
}
```

- [ ] **Step 3: Implement translateChunk wrapper**

Add to `content.js`:

```javascript
function translateChunk(text) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(
      { action: "translateChunk", text },
      (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (response.error) {
          reject(new Error(response.error));
        } else {
          resolve(response.result);
        }
      }
    );
  });
}
```

- [ ] **Step 4: Implement main translatePage function**

Replace the message listener in `content.js`:

```javascript
let isTranslating = false;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "translate" && !isTranslating) {
    translatePage();
  }
});

async function translatePage() {
  isTranslating = true;

  const nodes = collectTextNodes();
  if (nodes.length === 0) {
    isTranslating = false;
    return;
  }

  const units = groupByBlock(nodes);
  const chunks = buildChunks(units);
  const totalChunks = chunks.length;
  let completed = 0;

  showProgress(0, totalChunks);

  for (const chunk of chunks) {
    const formatted = formatChunk(chunk);
    try {
      const responseText = await translateChunk(formatted);
      const translations = parseTranslation(responseText);
      applyTranslations(chunk, translations);
    } catch (err) {
      console.error("Browser Translate: chunk failed:", err.message);
      // Skip failed chunk — original text preserved
      if (err.message.includes("Failed to fetch") || err.message.includes("NetworkError")) {
        showError("LM Studio not running");
        chrome.runtime.sendMessage({ action: "updateBadge", state: "error" });
        isTranslating = false;
        return;
      }
    }

    completed++;
    showProgress(completed, totalChunks);
    chrome.runtime.sendMessage({
      action: "updateBadge",
      state: "progress",
      text: `${completed}/${totalChunks}`,
    });
  }

  chrome.runtime.sendMessage({ action: "updateBadge", state: "done" });
  showDone();
  isTranslating = false;
}
```

- [ ] **Step 5: Add placeholder progress functions (Task 5 implements them fully)**

Add to `content.js` temporarily:

```javascript
function showProgress(completed, total) {
  console.log(`Browser Translate: ${completed}/${total}`);
}

function showError(message) {
  console.error(`Browser Translate: ${message}`);
}

function showDone() {
  console.log("Browser Translate: done");
}
```

- [ ] **Step 6: End-to-end test with LM Studio**

1. Start LM Studio with a model loaded
2. Reload extension at `chrome://extensions/`
3. Open `tests/test-page.html`
4. Click extension icon
5. Expected in console:
   - Progress logs: `0/1`, `1/1` (small test page = 1 chunk)
   - Page text replaced with Chinese translations
   - Code blocks, form elements, and already-Chinese text unchanged
   - Toolbar badge shows `1/1` then `✓`

- [ ] **Step 7: Test error case — LM Studio not running**

1. Stop LM Studio
2. Reload extension, open test page
3. Click extension icon
4. Expected: console error "LM Studio not running", badge shows `!`

- [ ] **Step 8: Commit**

```bash
git add content.js
git commit -m "feat: full translation pipeline — chunking, API calls, DOM replacement"
```

---

### Task 5: Floating Progress Badge

**Files:**
- Modify: `content.css`
- Modify: `content.js`

- [ ] **Step 1: Write the progress badge CSS**

Replace `content.css`:

```css
#browser-translate-badge {
  position: fixed;
  bottom: 20px;
  right: 20px;
  z-index: 2147483647;
  background: #1e293b;
  border: 1px solid #334155;
  border-radius: 10px;
  padding: 10px 16px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 13px;
  color: #e2e8f0;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  transition: opacity 0.5s ease;
  pointer-events: none;
}

#browser-translate-badge.fade-out {
  opacity: 0;
}

#browser-translate-badge .bt-progress-dots {
  display: inline-block;
  margin-left: 8px;
}

#browser-translate-badge .bt-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  margin-right: 3px;
  background: #334155;
}

#browser-translate-badge .bt-dot.filled {
  background: #60a5fa;
}

#browser-translate-badge.error {
  border-color: #dc2626;
  color: #fca5a5;
}
```

- [ ] **Step 2: Implement progress badge functions in content.js**

Replace the placeholder progress functions:

```javascript
function createBadge() {
  let badge = document.getElementById("browser-translate-badge");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "browser-translate-badge";
    document.body.appendChild(badge);
  }
  badge.className = "";
  badge.style.opacity = "1";
  return badge;
}

function removeBadge() {
  const badge = document.getElementById("browser-translate-badge");
  if (badge) badge.remove();
}

function showProgress(completed, total) {
  const badge = createBadge();
  const dots = Array.from({ length: total }, (_, i) => {
    const cls = i < completed ? "bt-dot filled" : "bt-dot";
    return `<span class="${cls}"></span>`;
  }).join("");

  badge.innerHTML = `翻译中 ${completed}/${total} <span class="bt-progress-dots">${dots}</span>`;
}

function showError(message) {
  const badge = createBadge();
  badge.className = "error";
  badge.textContent = message;
  setTimeout(removeBadge, 5000);
}

function showDone() {
  const badge = document.getElementById("browser-translate-badge");
  if (!badge) return;
  badge.innerHTML = "翻译完成 ✓";
  setTimeout(() => {
    badge.classList.add("fade-out");
    setTimeout(removeBadge, 500);
  }, 2000);
}
```

- [ ] **Step 3: Test the progress badge**

1. Start LM Studio, reload extension
2. Open `tests/test-page.html`, click extension icon
3. Expected:
   - Dark floating badge appears in bottom-right: "翻译中 0/1"
   - Dots fill in as chunks complete
   - Badge changes to "翻译完成 ✓" then fades out after 2 seconds
4. Test error state: stop LM Studio, reload, click icon
5. Expected: red-bordered badge "LM Studio not running", disappears after 5 seconds

- [ ] **Step 4: Test on a real website**

1. Start LM Studio
2. Navigate to a real English article (e.g., a Wikipedia article or news site)
3. Click extension icon
4. Expected:
   - Badge shows progress across multiple chunks
   - Text progressively replaced with Chinese
   - Page layout preserved — no structural changes
   - Navigation, buttons, and interactive elements still work

- [ ] **Step 5: Commit**

```bash
git add content.js content.css
git commit -m "feat: floating progress badge with dots, error state, and fade-out"
```

---

### Task 6: Final Polish and Manual QA

**Files:**
- Possibly modify: `content.js`, `background.js`

- [ ] **Step 1: Test double-click prevention**

1. Open any page, click extension icon twice rapidly
2. Expected: only one translation runs (the `isTranslating` guard prevents double execution)
3. Verify no duplicate badges, no console errors

- [ ] **Step 2: Test on pages with edge cases**

Test on each and verify:

| Page type | Expected behavior |
|-----------|------------------|
| Empty page (`about:blank`) | Nothing happens, no errors |
| Page with only images | Nothing to translate, no badge shown |
| Page with iframes | Only top-level content translated (content script doesn't reach into iframes — this is expected and fine) |
| Very long page (e.g., Wikipedia article) | Multiple chunks, progressive translation, badge shows progress |

- [ ] **Step 3: Verify skip list works on real pages**

On any page with code blocks, forms, and mixed content:
- Code inside `<pre>` / `<code>` should NOT be translated
- Form input placeholders and values should NOT be translated
- Already-Chinese text should NOT be re-translated
- Script/style tags should NOT be touched

- [ ] **Step 4: Commit any fixes**

```bash
git add -A
git commit -m "fix: address edge cases from manual QA"
```

(Skip this step if no fixes were needed.)

- [ ] **Step 5: Final commit — mark project complete**

Verify all files are committed:

```bash
git status
git log --oneline
```

Expected: clean working tree, 5-6 commits covering skeleton → DOM walking → API proxy → pipeline → progress badge → QA fixes.
