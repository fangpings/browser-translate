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
