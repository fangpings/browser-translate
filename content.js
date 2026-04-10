// content.js — Content script: DOM walking, chunking, translation, progress

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "translate") {
    console.log("Browser Translate: translate triggered");
    // TODO: Task 2 implements DOM walking, Task 4 wires it all together
  }
});
