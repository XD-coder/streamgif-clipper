'use strict';

function fmtTime(sec) {
  if (sec == null || isNaN(sec)) return '—';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = (sec % 60).toFixed(2).padStart(5, '0');
  return h > 0
    ? `${h}:${String(m).padStart(2,'0')}:${s}`
    : `${String(m).padStart(2,'0')}:${s}`;
}

function fmtSize(bytes) {
  if (bytes < 1024) return bytes + 'B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(0) + 'KB';
  return (bytes / 1048576).toFixed(1) + 'MB';
}

// ── DOM refs ──────────────────────────────────────────────────────────────────
const streamUrlEl   = document.getElementById('stream-url');
const startTimeEl   = document.getElementById('start-time');
const endTimeEl     = document.getElementById('end-time');
const speedSlider   = document.getElementById('speed-slider');
const speedFill     = document.getElementById('speed-fill');
const speedThumb    = document.getElementById('speed-thumb');
const speedDisplay  = document.getElementById('speed-display');
const outputWidthEl = document.getElementById('output-width');
const outputFpsEl   = document.getElementById('output-fps');
const captureBtn    = document.getElementById('capture-btn');
const progressWrap  = document.getElementById('progress-wrap');
const progressStage = document.getElementById('progress-stage');
const progressPct   = document.getElementById('progress-pct');
const progressFill  = document.getElementById('progress-fill');
const progressLog   = document.getElementById('progress-log');
const statusDot     = document.getElementById('status-dot');
const statusText    = document.getElementById('status-text');
const estSize       = document.getElementById('estimated-size');
const estFrames     = document.getElementById('estimated-frames');
const wmThumb       = document.getElementById('wm-thumb');
const wmName        = document.getElementById('wm-name');
const wmMeta        = document.getElementById('wm-meta');
const toastEl       = document.getElementById('toast');
const toastMsg      = document.getElementById('toast-msg');
const openPickerBtn = document.getElementById('open-picker-btn');
const displayStart  = document.getElementById('display-start');
const displayEnd    = document.getElementById('display-end');
const displayDur    = document.getElementById('display-duration');
const timeRow       = document.getElementById('time-display-row');

// ── Picked times (declared early — updateSlider → updateEstimate reads these)
let pickedStart = null, pickedEnd = null;

// ── Speed slider ──────────────────────────────────────────────────────────────
function updateSlider(val) {
  const min = +speedSlider.min, max = +speedSlider.max;
  const pct = ((val - min) / (max - min)) * 100;
  speedFill.style.width = pct + '%';
  speedThumb.style.left = pct + '%';
  speedDisplay.innerHTML = val + '<span>×</span>';
  updateEstimate();
}
speedSlider.addEventListener('input', () => updateSlider(+speedSlider.value));
updateSlider(10);


function setPickedTime(field, sec) {
  if (field === 'start') {
    pickedStart = sec;
    startTimeEl.value = sec;
    displayStart.textContent = fmtTime(sec);
    displayStart.classList.toggle('marked', true);
  } else {
    pickedEnd = sec;
    endTimeEl.value = sec;
    displayEnd.textContent = fmtTime(sec);
    displayEnd.classList.toggle('marked', true);
  }
  const hasAny = pickedStart != null || pickedEnd != null;
  timeRow.classList.toggle('set', hasAny);
  if (pickedStart != null && pickedEnd != null && pickedEnd > pickedStart) {
    const speed = +speedSlider.value;
    displayDur.textContent = fmtTime((pickedEnd - pickedStart) / speed) + ' out';
  } else {
    displayDur.textContent = '—';
  }
  updateEstimate();
}

function updateEstimate() {
  const start = pickedStart, end = pickedEnd;
  const speed = +speedSlider.value, fps = +outputFpsEl.value || 15, width = +outputWidthEl.value || 480;
  if (start == null || end == null || end <= start) {
    estSize.textContent = '—'; estFrames.textContent = '—'; return;
  }
  const frames = Math.max(1, Math.round(((end - start) / speed) * fps));
  const h = Math.round(width * 9 / 16);
  estSize.textContent = fmtSize(width * h * frames / 4);
  estFrames.textContent = frames;
  if (pickedStart != null && pickedEnd != null && pickedEnd > pickedStart) {
    displayDur.textContent = fmtTime((end - start) / speed) + ' out';
  }
}
outputWidthEl.addEventListener('input', updateEstimate);
outputFpsEl.addEventListener('input', updateEstimate);

// ── Watermark preview ─────────────────────────────────────────────────────────
function loadWatermarkPreview() {
  chrome.storage.local.get(['wm_enabled','wm_text','wm_image_data','wm_position'], (data) => {
    if (data.wm_enabled) {
      wmName.textContent = data.wm_text || (data.wm_image_data ? 'Image watermark' : '—');
      wmMeta.textContent = (data.wm_position || 'bottom-right').replace('-', ' ') + ' · active';
      wmThumb.innerHTML = data.wm_image_data ? `<img src="${data.wm_image_data}" alt="wm"/>` : 'TXT';
    } else {
      wmName.textContent = 'No watermark configured';
      wmMeta.textContent = 'Click settings to add one';
      wmThumb.textContent = 'NONE';
    }
  });
}
loadWatermarkPreview();

// ── Tab detection ─────────────────────────────────────────────────────────────
// Requires "tabs" permission in manifest to get tab.url
let activeTabId = null;

chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  const tab = tabs && tabs[0];
  if (!tab) {
    statusText.textContent = 'No active tab found';
    return;
  }

  activeTabId = tab.id;
  const url = tab.url || tab.pendingUrl || '';
  document.getElementById('tab-domain').textContent = url ? new URL(url).hostname : '—';
  streamUrlEl.value = url;

  if (url.includes('youtube.com/watch') || url.includes('youtube.com/live')) {
    statusDot.className = 'status-dot live';
    statusText.textContent = 'YouTube stream detected — ready';
  } else if (url.includes('youtube.com')) {
    statusDot.className = 'status-dot ready';
    statusText.textContent = 'Navigate to a YouTube stream/video';
  } else {
    statusDot.className = 'status-dot';
    statusText.textContent = 'Open a YouTube video to use StreamGIF';
  }

  // Restore previously picked times
  chrome.storage.local.get(['picker_start','picker_end'], (d) => {
    if (d.picker_start != null) setPickedTime('start', d.picker_start);
    if (d.picker_end   != null) setPickedTime('end',   d.picker_end);
  });
});

// ── Options ───────────────────────────────────────────────────────────────────
document.getElementById('open-options').addEventListener('click', () => chrome.runtime.openOptionsPage());
document.getElementById('wm-edit-link').addEventListener('click', (e) => {
  e.preventDefault(); chrome.runtime.openOptionsPage();
});

// ── Frame picker ──────────────────────────────────────────────────────────────
let pickerOpen = false;

openPickerBtn.addEventListener('click', () => {
  if (!activeTabId) {
    showToast('No YouTube tab detected', 'error'); return;
  }

  if (pickerOpen) {
    // Toggle off
    chrome.tabs.sendMessage(activeTabId, { action: 'closePicker' }, () => {
      void chrome.runtime.lastError; // suppress unchecked error
    });
    pickerOpen = false;
    openPickerBtn.classList.remove('active');
    openPickerBtn.childNodes.forEach(n => {
      if (n.nodeType === 3) n.textContent = ' Open Frame Picker on Page';
    });
    return;
  }

  // Send directly — content script is auto-injected by manifest on YouTube pages.
  // If it's not loaded yet (tab opened before extension install), user needs to refresh.
  chrome.tabs.sendMessage(activeTabId, { action: 'openPicker' }, (resp) => {
    if (chrome.runtime.lastError) {
      // Content script not loaded — inject it now then retry
      chrome.scripting.executeScript(
        { target: { tabId: activeTabId }, files: ['lib/gif-encoder-browser.js', 'content.js'] },
        () => {
          if (chrome.runtime.lastError) {
            showToast('Not a YouTube page — open YouTube first', 'error'); return;
          }
          // Short delay for script to initialize, then retry
          setTimeout(() => {
            chrome.tabs.sendMessage(activeTabId, { action: 'openPicker' }, (resp2) => {
              if (chrome.runtime.lastError || !resp2) {
                showToast('Could not open picker — try refreshing YouTube', 'error'); return;
              }
              onPickerOpened();
            });
          }, 300);
        }
      );
      return;
    }
    if (!resp || resp.status === 'error') {
      showToast(resp?.message || 'No video found on this page', 'error'); return;
    }
    onPickerOpened();
  });
});

function onPickerOpened() {
  pickerOpen = true;
  openPickerBtn.classList.add('active');
  // Focus the YouTube tab so the user sees the picker
  chrome.tabs.update(activeTabId, { active: true });
}

// ── Messages from content script ──────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'pickerTime') {
    setPickedTime(msg.field, msg.time);
    chrome.storage.local.set({ [`picker_${msg.field}`]: msg.time });
  }
  if (msg.action === 'pickerClosed') {
    pickerOpen = false;
    openPickerBtn.classList.remove('active');
  }
  if (msg.action === 'progress') {
    setProgress(msg.pct, msg.stage, msg.log);
  }
  if (msg.action === 'done') {
    captureBtn.disabled = false;
    resetProgress();
    showToast('GIF copied to clipboard! ✓', 'success');
  }
  if (msg.action === 'error') {
    captureBtn.disabled = false;
    resetProgress();
    showToast(msg.message, 'error');
  }
});

// ── Toast ─────────────────────────────────────────────────────────────────────
let toastTimer;
function showToast(msg, type = 'success') {
  clearTimeout(toastTimer);
  toastMsg.textContent = msg;
  toastEl.className = `show ${type}`;
  toastTimer = setTimeout(() => { toastEl.className = ''; }, 3500);
}

// ── Progress ──────────────────────────────────────────────────────────────────
function setProgress(pct, stage, log) {
  progressWrap.style.display = 'flex';
  if (stage) progressStage.textContent = stage;
  if (log)   progressLog.textContent   = log;
  progressPct.textContent  = Math.round(pct) + '%';
  progressFill.style.width = pct + '%';
}
function resetProgress() {
  progressWrap.style.display = 'none';
  progressFill.style.width = '0%';
}

// ── Capture ───────────────────────────────────────────────────────────────────
captureBtn.addEventListener('click', async () => {
  const startSec = pickedStart;
  const endSec   = pickedEnd;
  const speed    = +speedSlider.value;
  const width    = +outputWidthEl.value || 480;
  const fps      = +outputFpsEl.value || 15;

  if (startSec == null || endSec == null) {
    showToast('Use the Frame Picker to set IN and OUT points', 'error'); return;
  }
  if (endSec <= startSec) {
    showToast('OUT must be after IN point', 'error'); return;
  }
  if (endSec - startSec > 3600) {
    showToast('Max segment length is 60 minutes', 'error'); return;
  }

  const wmData = await new Promise(res => chrome.storage.local.get(
    ['wm_enabled','wm_text','wm_image_data','wm_position','wm_opacity','wm_font_size','wm_color','wm_padding'], res
  ));

  const [tab] = await new Promise(res => chrome.tabs.query({ active: true, currentWindow: true }, res));
  if (!tab) { showToast('No active tab found', 'error'); return; }

  captureBtn.disabled = true;
  setProgress(0, 'INITIALIZING', 'Preparing capture...');

  if (pickerOpen) {
    chrome.tabs.sendMessage(tab.id, { action: 'closePicker' }, () => { void chrome.runtime.lastError; });
    pickerOpen = false;
    openPickerBtn.classList.remove('active');
  }

  chrome.tabs.sendMessage(tab.id, {
    action: 'captureGIF', startSec, endSec, speed, width, fps, watermark: wmData
  }, (resp) => {
    if (chrome.runtime.lastError || !resp) {
      captureBtn.disabled = false;
      resetProgress();
      showToast('Lost connection to page — try refreshing YouTube', 'error');
      return;
    }
    if (resp.status === 'error') {
      captureBtn.disabled = false;
      resetProgress();
      showToast(resp.message || 'Capture failed', 'error');
    } else {
      setProgress(5, 'CAPTURING FRAMES', 'Seeking to start position...');
    }
  });
});
