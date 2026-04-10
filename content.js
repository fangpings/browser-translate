// content.js — Content script: DOM walking, chunking, translation, progress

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

function translateChunk(text) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(
      { action: "translateChunk", text },
      (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (response && response.error) {
          reject(new Error(response.error));
        } else if (response && response.result !== undefined) {
          resolve(response.result);
        } else {
          reject(new Error("Empty response from service worker"));
        }
      }
    );
  });
}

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

let isTranslating = false;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "translate" && !isTranslating) {
    translatePage();
  }
});

async function translatePage() {
  isTranslating = true;

  try {
    const nodes = collectTextNodes();
    if (nodes.length === 0) {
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
  } catch (err) {
    console.error("Browser Translate: unexpected error:", err);
    showError("Translation failed");
    chrome.runtime.sendMessage({ action: "updateBadge", state: "error" });
  } finally {
    isTranslating = false;
  }
}
