'use strict';

// Guard against double-injection (can happen when executeScript is used as fallback)
if (window.__streamgif_loaded) {
  console.log('[StreamGIF] Already loaded, skipping re-init');
} else {
  window.__streamgif_loaded = true;
  initStreamGIF();
}

function initStreamGIF() {

  // ── Utilities ───────────────────────────────────────────────────────────────

  function getVideo() {
    return (
      document.querySelector('video.html5-main-video') ||
      document.querySelector('video.video-stream') ||
      document.querySelector('video')
    );
  }

  function seekTo(video, time) {
    return new Promise((resolve) => {
      if (Math.abs(video.currentTime - time) < 0.05) { resolve(); return; }
      const done = () => { video.removeEventListener('seeked', done); resolve(); };
      video.addEventListener('seeked', done);
      video.currentTime = time;
      setTimeout(resolve, 3500); // failsafe
    });
  }

  function fmtTime(sec) {
    if (sec == null || isNaN(sec)) return '—';
    const neg = sec < 0; sec = Math.abs(sec);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = (sec % 60).toFixed(2).padStart(5, '0');
    const str = h > 0 ? `${h}:${String(m).padStart(2,'0')}:${s}` : `${String(m).padStart(2,'0')}:${s}`;
    return neg ? '-' + str : str;
  }

  function fmtBytes(b) {
    if (b < 1024) return b + 'B';
    if (b < 1048576) return (b/1024).toFixed(0) + 'KB';
    return (b/1048576).toFixed(1) + 'MB';
  }

  // ── Frame Picker Overlay ────────────────────────────────────────────────────

  let overlayHost = null;
  let overlayRoot = null;
  let rafId = null;
  let inPoint = null;
  let outPoint = null;
  let dragTarget = null; // 'in' | 'out' | null

  function openPicker() {
    const video = getVideo();
    if (!video) return { status: 'error', message: 'No video element found on this page' };

    if (overlayHost) {
      // Already open — just make visible
      overlayHost.style.display = '';
      return { status: 'ok' };
    }

    overlayHost = document.createElement('div');
    overlayHost.id = 'streamgif-overlay-host';
    Object.assign(overlayHost.style, {
      position: 'fixed', bottom: '0', left: '0', right: '0',
      zIndex: '2147483647', pointerEvents: 'none', all: 'initial',
      display: 'block'
    });
    document.body.appendChild(overlayHost);

    overlayRoot = overlayHost.attachShadow({ mode: 'open' });
    overlayRoot.innerHTML = getOverlayHTML();

    setupOverlayEvents(video);
    startLoop(video);

    return { status: 'ok' };
  }

  function closePicker() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (overlayHost) { overlayHost.remove(); overlayHost = null; overlayRoot = null; }
    // Clean up doc-level listeners
    document.removeEventListener('mousemove', onDocMouseMove);
    document.removeEventListener('mouseup', onDocMouseUp);
    document.removeEventListener('keydown', onDocKeyDown);
  }

  // ── Overlay HTML/CSS ────────────────────────────────────────────────────────

  function getOverlayHTML() {
    return `
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }

  #panel {
    all: initial;
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    position: fixed;
    bottom: 72px;
    left: 50%;
    transform: translateX(-50%);
    width: min(700px, 95vw);
    background: rgba(7, 9, 12, 0.96);
    border: 1px solid rgba(255, 77, 0, 0.4);
    border-radius: 14px;
    box-shadow: 0 12px 60px rgba(0,0,0,0.85), 0 0 0 1px rgba(255,255,255,0.04) inset;
    backdrop-filter: blur(16px);
    pointer-events: all;
    user-select: none;
    color: #c8d4de;
    overflow: hidden;
  }

  /* Title bar */
  #titlebar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 10px 14px 9px;
    border-bottom: 1px solid rgba(255,255,255,0.06);
    cursor: grab;
  }
  #titlebar:active { cursor: grabbing; }
  #title {
    font-size: 10px; font-weight: 700; letter-spacing: 0.14em;
    text-transform: uppercase; color: rgba(255,255,255,0.45);
    font-family: 'Courier New', monospace;
  }
  #title b { color: #FF4D00; font-weight: 700; }
  #close-btn {
    width: 26px; height: 26px; border-radius: 7px;
    background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.08);
    color: rgba(255,255,255,0.4); cursor: pointer; font-size: 14px;
    display: flex; align-items: center; justify-content: center;
    line-height: 1; transition: background 0.15s, color 0.15s;
  }
  #close-btn:hover { background: rgba(255,77,0,0.25); color: #FF7340; border-color: rgba(255,77,0,0.3); }

  /* Scrubber */
  #scrubber-wrap { padding: 16px 16px 4px; }
  #scrubber {
    position: relative; height: 44px; cursor: crosshair;
  }
  #track {
    position: absolute; left: 0; right: 0;
    top: 50%; transform: translateY(-50%);
    height: 6px; background: rgba(255,255,255,0.08); border-radius: 3px;
  }
  #range-fill {
    position: absolute; top: 0; bottom: 0;
    background: rgba(255,77,0,0.4); border-radius: 3px; pointer-events: none;
  }
  #needle {
    position: absolute; top: 50%;
    transform: translate(-50%, -50%);
    width: 2px; height: 22px;
    background: white; border-radius: 2px; pointer-events: none;
    box-shadow: 0 0 8px rgba(255,255,255,0.8);
  }
  #needle::after {
    content: '';
    position: absolute; top: -5px; left: 50%; transform: translateX(-50%);
    border-left: 5px solid transparent; border-right: 5px solid transparent;
    border-top: 6px solid white;
  }
  .pt-handle {
    position: absolute; top: 50%;
    transform: translate(-50%, -50%);
    width: 16px; height: 16px; border-radius: 50%;
    border: 2.5px solid white; cursor: ew-resize; z-index: 3;
    transition: transform 0.1s;
  }
  .pt-handle:hover { transform: translate(-50%, -50%) scale(1.2); }
  #handle-in  { background: #00C87A; display: none; }
  #handle-out { background: #FF4D00; display: none; }
  .pt-label {
    position: absolute; top: -20px; left: 50%; transform: translateX(-50%);
    font-size: 8px; font-weight: 700; letter-spacing: 0.08em;
    white-space: nowrap; font-family: 'Courier New', monospace;
  }
  #lbl-in  { color: #00E5A0; }
  #lbl-out { color: #FF7340; }
  #ticks {
    display: flex; justify-content: space-between; margin-top: 6px; padding: 0 1px;
  }
  .tick { font-family: 'Courier New', monospace; font-size: 8px; color: rgba(255,255,255,0.18); }

  /* Transport */
  #transport {
    display: flex; align-items: center; justify-content: center;
    gap: 5px; padding: 10px 16px;
    border-top: 1px solid rgba(255,255,255,0.05);
    border-bottom: 1px solid rgba(255,255,255,0.05);
  }
  .tb {
    padding: 6px 11px; border-radius: 7px;
    background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.08);
    color: rgba(255,255,255,0.6); font-size: 10px; font-weight: 600;
    cursor: pointer; white-space: nowrap; transition: background 0.12s, color 0.12s;
    font-family: 'Courier New', monospace; letter-spacing: 0.02em;
  }
  .tb:hover { background: rgba(255,255,255,0.13); color: white; }
  .tb:active { opacity: 0.7; }
  #play-btn { min-width: 48px; font-size: 13px; }
  #play-btn.playing { background: rgba(255,255,255,0.12); color: white; }
  .tsep { width: 1px; height: 20px; background: rgba(255,255,255,0.07); flex-shrink: 0; margin: 0 2px; }

  /* Mark row */
  #mark-row {
    display: flex; gap: 8px; padding: 10px 16px;
  }
  .mark-btn {
    flex: 1; padding: 11px 10px; border-radius: 10px; border: none;
    cursor: pointer; display: flex; flex-direction: column; align-items: center;
    gap: 4px; transition: box-shadow 0.15s, background 0.15s;
  }
  .mark-btn:active { opacity: 0.8; transform: scale(0.98); }
  #btn-mark-in {
    background: rgba(0,200,122,0.12); border: 1px solid rgba(0,200,122,0.3); color: #00E5A0;
  }
  #btn-mark-in:hover { background: rgba(0,200,122,0.22); }
  #btn-mark-in.set { border-color: #00E5A0; background: rgba(0,200,122,0.18); }
  #btn-mark-out {
    background: rgba(255,77,0,0.1); border: 1px solid rgba(255,77,0,0.28); color: #FF7340;
  }
  #btn-mark-out:hover { background: rgba(255,77,0,0.2); }
  #btn-mark-out.set { border-color: #FF4D00; background: rgba(255,77,0,0.17); }
  .mark-title { font-size: 10px; font-weight: 700; letter-spacing: 0.06em; font-family: 'Courier New', monospace; }
  .mark-val   { font-size: 14px; font-weight: 700; font-family: 'Courier New', monospace; letter-spacing: 0.02em; opacity: 0.55; }
  .mark-val.set { opacity: 1; font-size: 15px; }

  /* Info + Apply */
  #bottom-row {
    display: flex; align-items: center; justify-content: space-between;
    padding: 8px 16px 14px; gap: 12px;
  }
  #info-text {
    font-size: 10px; font-family: 'Courier New', monospace; color: rgba(255,255,255,0.3);
    flex: 1;
  }
  #info-text b { color: #FF7340; }
  #now-wrap { font-size: 10px; font-family: 'Courier New', monospace; color: rgba(255,255,255,0.35); }
  #now-wrap b { color: rgba(255,255,255,0.7); font-size: 12px; }

  #apply-btn {
    padding: 10px 20px; background: #FF4D00; border: none; border-radius: 9px;
    color: white; font-family: 'Courier New', monospace; font-size: 10px;
    font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
    cursor: pointer; transition: background 0.15s, box-shadow 0.15s;
    box-shadow: 0 3px 16px rgba(255,77,0,0.35); white-space: nowrap; flex-shrink: 0;
  }
  #apply-btn:hover:not(:disabled) { background: #FF7340; box-shadow: 0 3px 20px rgba(255,77,0,0.5); }
  #apply-btn:disabled { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.2); box-shadow: none; cursor: not-allowed; }
  #apply-btn.done { background: #00C87A; box-shadow: 0 3px 16px rgba(0,200,122,0.35); }

  #kbd-hint {
    padding: 0 16px 10px;
    font-family: 'Courier New', monospace; font-size: 8px; color: rgba(255,255,255,0.18);
    letter-spacing: 0.04em; text-align: center;
  }
  kbd {
    background: rgba(255,255,255,0.08); border-radius: 3px;
    padding: 1px 4px; font-size: 8px;
  }
</style>

<div id="panel">
  <div id="titlebar">
    <div id="title"><b>STREAM</b>GIF &nbsp;·&nbsp; Frame Picker</div>
    <button id="close-btn">✕</button>
  </div>

  <div id="scrubber-wrap">
    <div id="scrubber">
      <div id="track">
        <div id="range-fill"></div>
      </div>
      <div id="needle"></div>
      <div id="handle-in" class="pt-handle">
        <div class="pt-label" id="lbl-in">IN</div>
      </div>
      <div id="handle-out" class="pt-handle">
        <div class="pt-label" id="lbl-out">OUT</div>
      </div>
    </div>
    <div id="ticks"></div>
  </div>

  <div id="transport">
    <button class="tb" id="btn-minus5">−5s</button>
    <button class="tb" id="btn-minus1f">−1f</button>
    <button class="tb" id="play-btn">▶</button>
    <button class="tb" id="btn-plus1f">+1f</button>
    <button class="tb" id="btn-plus5">+5s</button>
    <div class="tsep"></div>
    <button class="tb" id="btn-to-in">⟵ IN</button>
    <button class="tb" id="btn-to-out">OUT ⟶</button>
  </div>

  <div id="mark-row">
    <button class="mark-btn" id="btn-mark-in">
      <div class="mark-title">● MARK IN</div>
      <div class="mark-val" id="val-in">Not set</div>
    </button>
    <button class="mark-btn" id="btn-mark-out">
      <div class="mark-title">MARK OUT ●</div>
      <div class="mark-val" id="val-out">Not set</div>
    </button>
  </div>

  <div id="bottom-row">
    <div id="now-wrap">Now &nbsp;<b id="now-val">—</b></div>
    <div id="info-text">Set IN and OUT points to define your clip</div>
    <button id="apply-btn" disabled>APPLY → POPUP</button>
  </div>

  <div id="kbd-hint">
    <kbd>I</kbd> Mark IN &nbsp; <kbd>O</kbd> Mark OUT &nbsp; <kbd>Space</kbd> Play/Pause &nbsp;
    <kbd>←</kbd><kbd>→</kbd> Step frame &nbsp; <kbd>Shift+←→</kbd> ±5s &nbsp; <kbd>Esc</kbd> Close
  </div>
</div>
`;
  }

  // ── Overlay logic ───────────────────────────────────────────────────────────

  function setupOverlayEvents(video) {
    const $ = id => overlayRoot.getElementById(id);

    const panel      = $('panel');
    const scrubber   = $('scrubber');
    const needle     = $('needle');
    const rangeFill  = $('range-fill');
    const handleIn   = $('handle-in');
    const handleOut  = $('handle-out');
    const lblIn      = $('lbl-in');
    const lblOut     = $('lbl-out');
    const ticks      = $('ticks');
    const playBtn    = $('play-btn');
    const valIn      = $('val-in');
    const valOut     = $('val-out');
    const btnMarkIn  = $('btn-mark-in');
    const btnMarkOut = $('btn-mark-out');
    const nowVal     = $('now-val');
    const infoText   = $('info-text');
    const applyBtn   = $('apply-btn');
    const titlebar   = $('titlebar');
    const closeBtn   = $('close-btn');

    // ── Seekable range helpers ──
    function getRange() {
      if (video.seekable && video.seekable.length > 0) {
        return { start: video.seekable.start(0), end: video.seekable.end(0) };
      }
      return { start: 0, end: video.duration || 0 };
    }
    function toPct(t) {
      const { start, end } = getRange();
      if (end <= start) return 0;
      return Math.max(0, Math.min(100, ((t - start) / (end - start)) * 100));
    }
    function pctToTime(pct) {
      const { start, end } = getRange();
      return start + (pct / 100) * (end - start);
    }
    function clientToTime(clientX) {
      const rect = scrubber.getBoundingClientRect();
      const pct  = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      return pctToTime(pct);
    }

    // ── Build ticks ──
    function buildTicks() {
      const { start, end } = getRange();
      const dur = end - start;
      if (dur <= 0) return;
      ticks.innerHTML = '';
      [0, 0.25, 0.5, 0.75, 1].forEach(f => {
        const d = document.createElement('div');
        d.className = 'tick';
        d.textContent = fmtTime(start + dur * f).split('.')[0];
        ticks.appendChild(d);
      });
    }
    buildTicks();

    // ── Render loop ──
    function render() {
      const cur = video.currentTime;
      nowVal.textContent = fmtTime(cur);

      // Needle
      needle.style.left = toPct(cur) + '%';

      // Play button
      playBtn.textContent = video.paused ? '▶' : '⏸';
      playBtn.classList.toggle('playing', !video.paused);

      // Handles
      if (inPoint != null) {
        handleIn.style.display = '';
        handleIn.style.left = toPct(inPoint) + '%';
        lblIn.textContent = fmtTime(inPoint).split('.')[0];
      } else {
        handleIn.style.display = 'none';
      }
      if (outPoint != null) {
        handleOut.style.display = '';
        handleOut.style.left = toPct(outPoint) + '%';
        lblOut.textContent = fmtTime(outPoint).split('.')[0];
      } else {
        handleOut.style.display = 'none';
      }

      // Range fill
      if (inPoint != null && outPoint != null) {
        const p1 = toPct(inPoint), p2 = toPct(outPoint);
        rangeFill.style.left  = Math.min(p1, p2) + '%';
        rangeFill.style.width = Math.abs(p2 - p1) + '%';
      } else {
        rangeFill.style.width = '0';
      }

      // Info + apply
      if (inPoint != null && outPoint != null) {
        const dur = Math.abs(outPoint - inPoint);
        infoText.innerHTML = `Range: <b>${fmtTime(dur)}</b>`;
        applyBtn.disabled = false;
      } else {
        infoText.textContent = inPoint != null ? 'Now set OUT point' : 'Set IN and OUT points';
        applyBtn.disabled = true;
      }

      rafId = requestAnimationFrame(render);
    }

    // ── Scrubber mouse ──
    let scrubbing = false;
    scrubber.addEventListener('mousedown', (e) => {
      // Don't scrub when clicking a handle
      if (e.target === handleIn || e.target.parentElement === handleIn) return;
      if (e.target === handleOut || e.target.parentElement === handleOut) return;
      scrubbing = true;
      video.pause();
      video.currentTime = clientToTime(e.clientX);
      e.preventDefault(); e.stopPropagation();
    });

    // ── Handle drag ──
    handleIn.addEventListener('mousedown', (e) => {
      dragTarget = 'in'; e.preventDefault(); e.stopPropagation();
    });
    handleOut.addEventListener('mousedown', (e) => {
      dragTarget = 'out'; e.preventDefault(); e.stopPropagation();
    });

    // ── Doc-level mouse handlers ──
    function onDocMouseMove(e) {
      if (scrubbing) {
        video.currentTime = clientToTime(e.clientX);
      }
      if (dragTarget) {
        const t = clientToTime(e.clientX);
        if (dragTarget === 'in') {
          inPoint = t; valIn.textContent = fmtTime(t); valIn.classList.add('set');
        } else {
          outPoint = t; valOut.textContent = fmtTime(t); valOut.classList.add('set');
        }
      }
    }
    function onDocMouseUp() {
      scrubbing = false; dragTarget = null;
    }
    document.addEventListener('mousemove', onDocMouseMove);
    document.addEventListener('mouseup', onDocMouseUp);

    // ── Drag panel ──
    let panelDrag = false, px = 0, py = 0, pbottom = 0, pleft = 0;
    titlebar.addEventListener('mousedown', (e) => {
      if (e.target === closeBtn) return;
      panelDrag = true;
      const r = panel.getBoundingClientRect();
      px = e.clientX; py = e.clientY;
      pleft   = r.left + r.width / 2;  // center x
      pbottom = window.innerHeight - r.bottom;
      panel.style.transition = 'none';
      e.preventDefault();
    });
    document.addEventListener('mousemove', (e) => {
      if (!panelDrag) return;
      const dx = e.clientX - px, dy = e.clientY - py;
      panel.style.left      = (pleft + dx) + 'px';
      panel.style.bottom    = (pbottom - dy) + 'px';
      panel.style.transform = 'none';
    });
    document.addEventListener('mouseup', () => { panelDrag = false; });

    // ── Transport ──
    playBtn.addEventListener('click', () => { video.paused ? video.play() : video.pause(); });

    function step(frames) {
      video.pause();
      video.currentTime = Math.max(0, video.currentTime + frames / 30);
    }
    $('btn-minus1f').addEventListener('click', () => step(-1));
    $('btn-plus1f').addEventListener('click',  () => step(+1));
    $('btn-minus5').addEventListener('click',  () => { video.currentTime = Math.max(0, video.currentTime - 5); });
    $('btn-plus5').addEventListener('click',   () => { video.currentTime += 5; });
    $('btn-to-in').addEventListener('click',   () => { if (inPoint  != null) video.currentTime = inPoint; });
    $('btn-to-out').addEventListener('click',  () => { if (outPoint != null) video.currentTime = outPoint; });

    // ── Mark buttons ──
    function flash(el, color) {
      el.style.boxShadow = `0 0 20px ${color}`;
      setTimeout(() => { el.style.boxShadow = ''; }, 350);
    }

    // Save a mark to storage + try sending to popup if open
    function saveMark(field, time) {
      chrome.storage.local.set({ [`picker_${field}`]: time }, () => {
        // Also try sending to popup (works only if popup is currently open)
        chrome.runtime.sendMessage({ action: 'pickerTime', field, time }, () => {
          void chrome.runtime.lastError; // suppress if popup is closed
        });
      });
    }

    btnMarkIn.addEventListener('click', () => {
      inPoint = video.currentTime;
      valIn.textContent = fmtTime(inPoint); valIn.classList.add('set');
      btnMarkIn.classList.add('set');
      flash(btnMarkIn, 'rgba(0,229,160,0.6)');
      saveMark('start', inPoint); // save immediately — popup may be closed
    });
    btnMarkOut.addEventListener('click', () => {
      outPoint = video.currentTime;
      valOut.textContent = fmtTime(outPoint); valOut.classList.add('set');
      btnMarkOut.classList.add('set');
      flash(btnMarkOut, 'rgba(255,77,0,0.6)');
      saveMark('end', outPoint); // save immediately — popup may be closed
    });

    // ── Apply ──
    applyBtn.addEventListener('click', () => {
      if (inPoint == null || outPoint == null) return;
      const start = Math.min(inPoint, outPoint);
      const end   = Math.max(inPoint, outPoint);
      // Save both to storage so popup gets them on next open
      chrome.storage.local.set({ picker_start: start, picker_end: end }, () => {
        chrome.runtime.sendMessage({ action: 'pickerTime', field: 'start', time: start }, () => { void chrome.runtime.lastError; });
        chrome.runtime.sendMessage({ action: 'pickerTime', field: 'end',   time: end   }, () => { void chrome.runtime.lastError; });
      });
      applyBtn.textContent = '✓ SAVED — Reopen Popup';
      applyBtn.classList.add('done');
      setTimeout(() => { applyBtn.textContent = 'APPLY →'; applyBtn.classList.remove('done'); }, 3000);
    });

    // ── Close ──
    closeBtn.addEventListener('click', () => {
      closePicker();
      chrome.runtime.sendMessage({ action: 'pickerClosed' });
    });

    // ── Keyboard ──
    function onDocKeyDown(e) {
      if (!overlayHost) { document.removeEventListener('keydown', onDocKeyDown); return; }
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'i' || e.key === 'I') { btnMarkIn.click(); e.preventDefault(); }
      else if (e.key === 'o' || e.key === 'O') { btnMarkOut.click(); e.preventDefault(); }
      else if (e.key === ' ') { video.paused ? video.play() : video.pause(); e.preventDefault(); }
      else if (e.key === 'ArrowLeft')  { step(e.shiftKey ? -150 : -1); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { step(e.shiftKey ?  150 : +1); e.preventDefault(); }
      else if (e.key === 'Escape') { closeBtn.click(); }
    }
    document.addEventListener('keydown', onDocKeyDown);

    render();
  }

  function startLoop() { /* RAF started inside setupOverlayEvents */ }

  // Keep these at function scope for cleanup
  function onDocMouseMove() {}
  function onDocMouseUp() {}
  function onDocKeyDown() {}

  // ── GIF Capture ─────────────────────────────────────────────────────────────

  async function captureGIF({ startSec, endSec, speed, width, fps, watermark }) {
    const video = getVideo();
    if (!video) throw new Error('No video element found on this page');
    if (video.readyState < 2) throw new Error('Video not ready — press play first, then try again');

    const realDuration = endSec - startSec;
    const outDuration  = realDuration / speed;
    const frameCount   = Math.max(2, Math.round(outDuration * fps));
    const frameDelay   = Math.round(1000 / fps);
    const vidAspect    = video.videoWidth / video.videoHeight || 16 / 9;
    const outWidth     = Math.min(width, video.videoWidth || width);
    const outHeight    = Math.round(outWidth / vidAspect);
    const timeStep     = realDuration / frameCount;

    const canvas = document.createElement('canvas');
    canvas.width = outWidth; canvas.height = outHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    // Preload watermark image
    if (watermark && watermark.wm_enabled && watermark.wm_image_data) {
      await new Promise(resolve => {
        const img = new Image();
        img.onload = () => { watermark._wmImg = img; resolve(); };
        img.onerror = resolve;
        img.src = watermark.wm_image_data;
      });
    }

    function drawWM(ctx, w, h, wm) {
      if (!wm || !wm.wm_enabled) return;
      const pad = wm.wm_padding || 12;
      const pos = wm.wm_position || 'bottom-right';
      const opa = (wm.wm_opacity !== undefined ? wm.wm_opacity : 80) / 100;
      ctx.save(); ctx.globalAlpha = opa;
      if (wm._wmImg) {
        const sc = Math.min(w * 0.25 / wm._wmImg.width, 1);
        const sw = wm._wmImg.width * sc, sh = wm._wmImg.height * sc;
        const x = pos.includes('right') ? w - sw - pad : pad;
        const y = pos.includes('bottom') ? h - sh - pad : pad;
        ctx.drawImage(wm._wmImg, x, y, sw, sh);
      } else if (wm.wm_text) {
        const fs = wm.wm_font_size || 14;
        ctx.font = `bold ${fs}px Arial,sans-serif`;
        ctx.fillStyle = wm.wm_color || '#fff';
        ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 4;
        ctx.shadowOffsetX = 1; ctx.shadowOffsetY = 1;
        const tw = ctx.measureText(wm.wm_text).width;
        const x = pos.includes('right') ? w - tw - pad : pad;
        const y = pos.includes('bottom') ? h - pad : fs + pad;
        ctx.fillText(wm.wm_text, x, y);
      }
      ctx.restore();
    }

    const wasPlaying = !video.paused;
    video.pause();

    try {
      const frames = [];
      for (let i = 0; i < frameCount; i++) {
        const t = startSec + i * timeStep;
        sendProgress((i / frameCount) * 70, 'CAPTURING FRAMES', `Frame ${i+1}/${frameCount} @ ${t.toFixed(2)}s`);
        await seekTo(video, t);
        ctx.drawImage(video, 0, 0, outWidth, outHeight);
        drawWM(ctx, outWidth, outHeight, watermark);
        frames.push(ctx.getImageData(0, 0, outWidth, outHeight));
        await new Promise(r => setTimeout(r, 0));
      }

      sendProgress(72, 'ENCODING GIF', 'Quantizing colors...');
      await new Promise(r => setTimeout(r, 20));

      if (typeof GIFEncoder === 'undefined') throw new Error('GIF encoder not loaded — reload the YouTube page and try again');

      const encoder = new GIFEncoder(outWidth, outHeight);
      encoder.start();
      encoder.setRepeat(0);
      encoder.setDelay(frameDelay);
      encoder.setQuality(10);

      for (let i = 0; i < frames.length; i++) {
        sendProgress(72 + (i / frames.length) * 25, 'ENCODING GIF', `Encoding frame ${i+1}/${frames.length}...`);
        encoder.addFrame(frames[i]);
        if (i % 4 === 0) await new Promise(r => setTimeout(r, 0));
      }

      encoder.finish();
      sendProgress(98, 'COPYING TO CLIPBOARD', 'Writing GIF to clipboard...');
      await new Promise(r => setTimeout(r, 20));

      const bytes = encoder.getBytes();
      const blob  = new Blob([bytes], { type: 'image/gif' });

      await navigator.clipboard.write([new ClipboardItem({ 'image/gif': blob })]);

      sendProgress(100, 'DONE', `${frames.length} frames · ${fmtBytes(bytes.length)}`);
      await new Promise(r => setTimeout(r, 150));
      chrome.runtime.sendMessage({ action: 'done', size: bytes.length });

    } finally {
      if (wasPlaying) video.play();
    }
  }

  function sendProgress(pct, stage, log) {
    chrome.runtime.sendMessage({ action: 'progress', pct, stage, log });
  }

  // ── Message handler ─────────────────────────────────────────────────────────

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === 'openPicker') {
      const result = openPicker();
      sendResponse(result);
      return false;
    }
    if (msg.action === 'closePicker') {
      closePicker();
      sendResponse({ status: 'ok' });
      return false;
    }
    if (msg.action === 'captureGIF') {
      sendResponse({ status: 'started' });
      captureGIF(msg).catch(err => {
        chrome.runtime.sendMessage({ action: 'error', message: err.message });
      });
      return false;
    }
    return false;
  });

  console.log('[StreamGIF] Content script initialized');

} // end initStreamGIF
