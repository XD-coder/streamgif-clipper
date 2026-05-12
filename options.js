'use strict';

// ── DOM refs ──────────────────────────────────────────────────────────────────
const wmEnabled   = document.getElementById('wm-enabled');
const wmType      = document.getElementById('wm-type');
const textCard    = document.getElementById('text-card');
const imageCard   = document.getElementById('image-card');
const wmText      = document.getElementById('wm-text');
const wmFontSize  = document.getElementById('wm-font-size');
const wmColor     = document.getElementById('wm-color');
const wmColorHex  = document.getElementById('wm-color-hex');
const wmPosition  = document.getElementById('wm-position');
const wmPadding   = document.getElementById('wm-padding');
const wmOpacity   = document.getElementById('wm-opacity');
const opacityFill = document.getElementById('opacity-fill');
const opacityDisp = document.getElementById('opacity-display');
const opacityVal  = document.getElementById('opacity-val');
const imgFile     = document.getElementById('img-file');
const uploadArea  = document.getElementById('upload-area');
const imgPreview  = document.getElementById('img-preview');
const clearImgBtn = document.getElementById('clear-image');
const saveBtn     = document.getElementById('save-btn');
const resetBtn    = document.getElementById('reset-btn');
const savedBadge  = document.getElementById('saved-badge');
const previewCanvas = document.getElementById('preview-canvas');
const pCtx        = previewCanvas.getContext('2d');

let imageData = null; // base64 of watermark image

// ── Type toggle ───────────────────────────────────────────────────────────────
wmType.addEventListener('change', () => {
  textCard.style.display  = wmType.value === 'text'  ? 'flex' : 'none';
  imageCard.style.display = wmType.value === 'image' ? 'flex' : 'none';
  renderPreview();
});

// ── Color sync ────────────────────────────────────────────────────────────────
wmColor.addEventListener('input', () => { wmColorHex.value = wmColor.value; renderPreview(); });
wmColorHex.addEventListener('input', () => {
  const v = wmColorHex.value;
  if (/^#[0-9A-Fa-f]{6}$/.test(v)) { wmColor.value = v; renderPreview(); }
});

// ── Opacity slider ────────────────────────────────────────────────────────────
wmOpacity.addEventListener('input', () => {
  const v = wmOpacity.value;
  opacityFill.style.width = v + '%';
  opacityDisp.textContent = v + '%';
  opacityVal.textContent  = v;
  renderPreview();
});

// ── Image upload ──────────────────────────────────────────────────────────────
uploadArea.addEventListener('click', (e) => {
  if (e.target !== clearImgBtn) imgFile.click();
});

imgFile.addEventListener('change', () => {
  const file = imgFile.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    imageData = e.target.result;
    showImagePreview(imageData);
    renderPreview();
  };
  reader.readAsDataURL(file);
});

clearImgBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  imageData = null;
  imgPreview.src = '';
  imgPreview.style.display = 'none';
  clearImgBtn.style.display = 'none';
  uploadArea.classList.remove('has-image');
  uploadArea.querySelector('.upload-text').style.display = '';
  uploadArea.querySelector('.upload-hint').style.display = '';
  uploadArea.querySelector('.upload-icon').style.display = '';
  renderPreview();
});

// Drag and drop
uploadArea.addEventListener('dragover', (e) => { e.preventDefault(); uploadArea.style.borderColor = 'var(--accent)'; });
uploadArea.addEventListener('dragleave', () => { uploadArea.style.borderColor = ''; });
uploadArea.addEventListener('drop', (e) => {
  e.preventDefault();
  uploadArea.style.borderColor = '';
  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith('image/')) {
    const reader = new FileReader();
    reader.onload = (ev) => { imageData = ev.target.result; showImagePreview(imageData); renderPreview(); };
    reader.readAsDataURL(file);
  }
});

function showImagePreview(src) {
  imgPreview.src = src;
  imgPreview.style.display = 'block';
  clearImgBtn.style.display = 'inline-block';
  uploadArea.classList.add('has-image');
  uploadArea.querySelector('.upload-text').style.display = 'none';
  uploadArea.querySelector('.upload-hint').style.display = 'none';
  uploadArea.querySelector('.upload-icon').style.display = 'none';
}

// ── All inputs → live preview ─────────────────────────────────────────────────
[wmText, wmFontSize, wmPosition, wmPadding, wmEnabled].forEach(el => {
  el.addEventListener('input', renderPreview);
  el.addEventListener('change', renderPreview);
});

// ── Live preview renderer ─────────────────────────────────────────────────────
function renderPreview() {
  const W = previewCanvas.width, H = previewCanvas.height;
  // Background: fake stream frame
  pCtx.fillStyle = '#0d1117';
  pCtx.fillRect(0, 0, W, H);

  // Grid overlay (simulating stream)
  pCtx.strokeStyle = '#1a2030';
  pCtx.lineWidth = 1;
  for (let x = 0; x < W; x += 40) { pCtx.beginPath(); pCtx.moveTo(x, 0); pCtx.lineTo(x, H); pCtx.stroke(); }
  for (let y = 0; y < H; y += 40) { pCtx.beginPath(); pCtx.moveTo(0, y); pCtx.lineTo(W, y); pCtx.stroke(); }

  // Center text label
  pCtx.fillStyle = '#1e2328';
  pCtx.font = '12px monospace';
  pCtx.textAlign = 'center';
  pCtx.fillText('STREAM PREVIEW', W/2, H/2);
  pCtx.textAlign = 'left';

  if (!wmEnabled.checked) {
    pCtx.fillStyle = 'rgba(92,107,122,0.6)';
    pCtx.font = '11px monospace';
    pCtx.textAlign = 'center';
    pCtx.fillText('Watermark disabled', W/2, H/2 + 22);
    pCtx.textAlign = 'left';
    return;
  }

  const pos     = wmPosition.value;
  const padding = parseInt(wmPadding.value) || 12;
  const opacity = parseInt(wmOpacity.value) / 100;

  pCtx.save();
  pCtx.globalAlpha = opacity;

  if (wmType.value === 'text' && wmText.value) {
    const fontSize = parseInt(wmFontSize.value) || 14;
    const color    = wmColor.value || '#FFFFFF';
    pCtx.font = `bold ${fontSize}px Arial, sans-serif`;
    pCtx.fillStyle = color;
    pCtx.shadowColor = 'rgba(0,0,0,0.8)';
    pCtx.shadowBlur  = 5;
    pCtx.shadowOffsetX = 1;
    pCtx.shadowOffsetY = 1;

    const tw = pCtx.measureText(wmText.value).width;
    let x = pos.includes('right')  ? W - tw - padding : padding;
    if (pos === 'center') x = W/2 - tw/2;
    let y = pos.includes('bottom') ? H - padding : fontSize + padding;
    if (pos === 'center') y = H/2 + fontSize/2;

    pCtx.fillText(wmText.value, x, y);

  } else if (wmType.value === 'image' && imageData) {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(W * 0.25 / img.width, 1);
      const sw = img.width * scale, sh = img.height * scale;
      let x = pos.includes('right')  ? W - sw - padding : padding;
      if (pos === 'center') x = W/2 - sw/2;
      let y = pos.includes('bottom') ? H - sh - padding : padding;
      if (pos === 'center') y = H/2 - sh/2;
      pCtx.save();
      pCtx.globalAlpha = opacity;
      pCtx.drawImage(img, x, y, sw, sh);
      pCtx.restore();
    };
    img.src = imageData;
  }

  pCtx.restore();
}

// ── Save ──────────────────────────────────────────────────────────────────────
saveBtn.addEventListener('click', () => {
  const data = {
    wm_enabled:    wmEnabled.checked,
    wm_type:       wmType.value,
    wm_text:       wmText.value,
    wm_font_size:  parseInt(wmFontSize.value) || 14,
    wm_color:      wmColor.value,
    wm_position:   wmPosition.value,
    wm_padding:    parseInt(wmPadding.value) || 12,
    wm_opacity:    parseInt(wmOpacity.value) || 80,
    wm_image_data: wmType.value === 'image' ? imageData : null,
  };

  chrome.storage.local.set(data, () => {
    savedBadge.classList.add('show');
    setTimeout(() => savedBadge.classList.remove('show'), 3000);
  });
});

// ── Reset ─────────────────────────────────────────────────────────────────────
resetBtn.addEventListener('click', () => {
  if (!confirm('Clear all watermark settings?')) return;
  chrome.storage.local.remove([
    'wm_enabled','wm_type','wm_text','wm_font_size','wm_color',
    'wm_position','wm_padding','wm_opacity','wm_image_data'
  ], () => loadSettings());
});

// ── Load saved settings ───────────────────────────────────────────────────────
function loadSettings() {
  chrome.storage.local.get([
    'wm_enabled','wm_type','wm_text','wm_font_size','wm_color',
    'wm_position','wm_padding','wm_opacity','wm_image_data'
  ], (data) => {
    wmEnabled.checked  = !!data.wm_enabled;
    wmType.value       = data.wm_type     || 'text';
    wmText.value       = data.wm_text     || '';
    wmFontSize.value   = data.wm_font_size || 14;
    wmColor.value      = data.wm_color    || '#FFFFFF';
    wmColorHex.value   = data.wm_color    || '#FFFFFF';
    wmPosition.value   = data.wm_position || 'bottom-right';
    wmPadding.value    = data.wm_padding  || 12;

    const op = data.wm_opacity !== undefined ? data.wm_opacity : 80;
    wmOpacity.value         = op;
    opacityFill.style.width = op + '%';
    opacityDisp.textContent = op + '%';
    opacityVal.textContent  = op;

    textCard.style.display  = wmType.value === 'text'  ? 'flex' : 'none';
    imageCard.style.display = wmType.value === 'image' ? 'flex' : 'none';

    if (data.wm_image_data) {
      imageData = data.wm_image_data;
      showImagePreview(imageData);
    }

    renderPreview();
  });
}

loadSettings();

// Close button (inline onclick removed for CSP compliance)
document.getElementById('back-btn').addEventListener('click', (e) => { e.preventDefault(); window.close(); });
