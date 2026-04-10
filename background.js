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
  // Skip restricted URLs where content scripts cannot run
  if (!tab.url || tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")
      || tab.url.startsWith("about:") || tab.url.startsWith("chrome-web-store://")) {
    return;
  }

  // Set icon to blue "translating" state
  chrome.action.setBadgeBackgroundColor({ color: "#1e40af", tabId: tab.id });
  chrome.action.setBadgeText({ text: "...", tabId: tab.id });

  try {
    await chrome.tabs.sendMessage(tab.id, { action: "translate" });
  } catch (err) {
    chrome.action.setBadgeBackgroundColor({ color: "#dc2626", tabId: tab.id });
    chrome.action.setBadgeText({ text: "!", tabId: tab.id });
    setTimeout(() => chrome.action.setBadgeText({ text: "", tabId: tab.id }), 3000);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "translateChunk") {
    handleTranslateChunk(message.text)
      .then((result) => sendResponse({ result }))
      .catch((err) => sendResponse({ error: err.message }));
    return true; // keep channel open for async response
  }

  if (message.action === "updateBadge") {
    if (!sender.tab) return;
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
