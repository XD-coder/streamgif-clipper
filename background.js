'use strict';

// StreamGIF background service worker
// Minimal — most logic lives in popup.js and content.js

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') {
    // Open options page on first install to let user configure watermark
    chrome.tabs.create({ url: chrome.runtime.getURL('options.html') });
  }
});

// Relay messages between content script and popup
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Messages from content script (progress, done, error) are broadcast to popup
  // The popup's chrome.runtime.onMessage listener handles them
  // No relay needed since both popup and content script share the same runtime context
  return false;
});
