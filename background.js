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
