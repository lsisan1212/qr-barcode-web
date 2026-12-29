import { BARCODE_FORMATS, formatLabel, validateBarcode, convertScanned, isUrl } from './logic.js';
import { isConfigured, initSharing } from './firebase.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const THEMES = [
  { id: 'classic', name: 'Classic Ink', poster: '#ffffff', frame: '#14213d', caption: '#14213d', fg: '#14213d', panel: '#ffffff', shape: 'square' },
  { id: 'coral', name: 'Coral Pop', poster: '#fff1ec', frame: '#ff6b4a', caption: '#c73e1d', fg: '#14213d', panel: '#ffffff', shape: 'rounded' },
  { id: 'teal', name: 'Teal Dots', poster: '#e6f7f4', frame: '#0f766e', caption: '#0f766e', fg: '#0b4f4a', panel: '#ffffff', shape: 'dots' },
  { id: 'grape', name: 'Grape Soda', poster: '#f3eafd', frame: '#7c3aed', caption: '#5b21b6', fg: '#2e1065', panel: '#ffffff', shape: 'rounded' },
  { id: 'forest', name: 'Forest', poster: '#ecf6ec', frame: '#2f7d32', caption: '#1b5e20', fg: '#12351a', panel: '#ffffff', shape: 'square' },
  { id: 'sunny', name: 'Sunny Day', poster: '#fff7db', frame: '#f2a007', caption: '#9a6200', fg: '#3d2c00', panel: '#ffffff', shape: 'dots' },
  { id: 'midnight', name: 'Midnight', poster: '#14213d', frame: '#f5c518', caption: '#ffffff', fg: '#14213d', panel: '#ffffff', shape: 'rounded' },
  { id: 'berry', name: 'Berry', poster: '#fdeef4', frame: '#d6336c', caption: '#a61e4d', fg: '#4a0e24', panel: '#ffffff', shape: 'dots' },
];

const S = {
  mode: 'qr', format: 'CODE128', detectedFormat: null,
  captionSize: 'M', theme: THEMES[0],
  user: null, group: null, designs: null, // null = not loaded / local mode
};
let sharing = null;

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('hidden'), 2600);
}

// ---------- Poster rendering ----------
function currentCode() {
  const content = $('#content').value.trim();
  if (!content) return { ok: false, empty: true };
  if (S.mode === 'qr') return { ok: true, kind: 'qr', value: content };
  const v = validateBarcode(S.format, content);
  return v.ok ? { ok: true, kind: 'barcode', value: v.value } : { ok: false, error: v.error };
}

function drawQr(ctx, text, x, y, size, theme) {
  window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs['UTF-8'];
  const qr = window.qrcode(0, 'M');
  qr.addData(text); qr.make();
  const n = qr.getModuleCount(), cell = size / n;
  ctx.fillStyle = theme.fg;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!qr.isDark(r, c)) continue;
    const px = x + c * cell, py = y + r * cell;
    if (theme.shape === 'dots') {
      ctx.beginPath(); ctx.arc(px + cell / 2, py + cell / 2, cell * 0.42, 0, 7); ctx.fill();
    } else if (theme.shape === 'rounded') {
      ctx.beginPath(); ctx.roundRect(px + cell * 0.06, py + cell * 0.06, cell * 0.88, cell * 0.88, cell * 0.3); ctx.fill();
    } else ctx.fillRect(px, py, Math.ceil(cell), Math.ceil(cell));
  }
}

function drawBarcode(ctx, value, x, y, w, h, theme) {
  const off = document.createElement('canvas');
  window.JsBarcode(off, value, {
    format: S.format, displayValue: true, lineColor: theme.fg,
    background: theme.panel, margin: 10, width: 3, height: 140,
    font: '"Baloo 2", sans-serif', fontSize: 28,
  });
  const scale = Math.min(w / off.width, h / off.height);
  const dw = off.width * scale, dh = off.height * scale;
  ctx.drawImage(off, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function wrapCaption(ctx, text, maxW) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = []; let line = '';
  for (const w of words) {
    const trial = line ? line + ' ' + w : w;
    if (ctx.measureText(trial).width > maxW && line) { lines.push(line); line = w; }
    else line = trial;
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

// Poster is designed at 600×720 and scaled to any width (download = 1200).
function drawPoster(canvas, width) {
  const k = width / 600;
  canvas.width = width; canvas.height = 720 * k;
  const ctx = canvas.getContext('2d'); ctx.scale(k, k);
  const t = S.theme, code = currentCode();
  ctx.fillStyle = t.poster; ctx.fillRect(0, 0, 600, 720);
  ctx.strokeStyle = t.frame; ctx.lineWidth = 14;
  ctx.beginPath(); ctx.roundRect(14, 14, 572, 692, 36); ctx.stroke();

  const caption = $('#caption').value.trim();
  const fontPx = { S: 36, M: 50, L: 66 }[S.captionSize];
  ctx.fillStyle = t.caption; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `800 ${fontPx}px "Baloo 2", system-ui, sans-serif`;
  const lines = caption ? wrapCaption(ctx, caption, 500) : [];
  lines.forEach((ln, i) => ctx.fillText(ln, 300, 92 + i * (fontPx + 8) - (lines.length - 1) * (fontPx + 8) / 2));

  ctx.fillStyle = t.panel;
  ctx.beginPath(); ctx.roundRect(60, 190, 480, 470, 28); ctx.fill();
  if (code.ok && code.kind === 'qr') drawQr(ctx, code.value, 100, 215, 400, t);
  else if (code.ok) drawBarcode(ctx, code.value, 85, 300, 430, 250, t);
  else {
    ctx.fillStyle = '#9aa3b2'; ctx.font = '700 26px "Baloo 2", system-ui, sans-serif';
    ctx.fillText(code.empty ? 'Your code will appear here' : 'Fix the content to preview', 300, 425);
  }
  return code;
}

function render() {
  $('#modeQr').classList.toggle('on', S.mode === 'qr');
  $('#modeBarcode').classList.toggle('on', S.mode === 'barcode');
  $('#formatRow').classList.toggle('hidden', S.mode !== 'barcode');
  document.querySelectorAll('#formatRow button').forEach(b => {
    b.classList.toggle('on', b.dataset.format === S.format);
    b.innerHTML = esc(formatLabel(b.dataset.format)) +
      (b.dataset.format === S.detectedFormat ? ' <span class="tag">detected</span>' : '');
  });
  document.querySelectorAll('#themes .theme').forEach(b =>
    b.classList.toggle('on', b.dataset.theme === S.theme.id));
  document.querySelectorAll('.seg button').forEach(b =>
    b.classList.toggle('on', b.dataset.size === S.captionSize));

  const code = drawPoster($('#preview'), 600);
  const err = $('#contentError');
  err.textContent = code.error || '';
  err.classList.toggle('hidden', !code.error);
  $('#previewLabel').textContent = !code.ok ? '' :
    S.mode === 'qr' ? 'QR Code' : `Barcode · ${formatLabel(S.format)} · ${code.value}`;
  $('#openBtn').disabled = !isUrl($('#content').value);
  $('#saveHint').textContent = !isConfigured
    ? 'Saved designs stay on this device (sharing not set up yet).'
    : S.user && S.group ? `Saving shares with “${S.group.name}”.`
    : 'Sign in and join a group to save & share designs.';
  renderSaved();
}

// ---------- Scanning ----------
function decodeCanvas(canvas) {
  const hits = new Map();
  const add = (fmt, text) => {
    if (!text) return;
    const hit = convertScanned(fmt, text);
    hits.set(`${hit.kind}|${hit.format}|${hit.content}`, hit);
  };
  try {
    const img = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    const qr = window.jsQR(img.data, img.width, img.height);
    if (qr) add('QR_CODE', qr.data);
  } catch { /* keep trying barcode */ }
  try {
    const Z = window.ZXing;
    const formats = ['CODE_128', 'CODE_93', 'CODE_39', 'EAN_13', 'EAN_8', 'UPC_A',
      'UPC_E', 'ITF', 'CODABAR', 'DATA_MATRIX', 'AZTEC', 'PDF_417']
      .map(n => Z.BarcodeFormat[n]);
    const hints = new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, formats],
      [Z.DecodeHintType.TRY_HARDER, true]]);
    const reader = new Z.MultiFormatReader(); reader.setHints(hints);
    const source = new Z.HTMLCanvasElementLuminanceSource(canvas);
    const bitmap = new Z.BinaryBitmap(new Z.HybridBinarizer(source));
    const result = reader.decode(bitmap);
    add(Z.BarcodeFormat[result.getBarcodeFormat()], result.getText());
  } catch { /* no barcode in this pass */ }
  return [...hits.values()];
}

async function decodeImage(blob) {
  const bmp = await createImageBitmap(blob);
  const hits = new Map();
  for (const rotate of [0, 90]) {
    for (const scale of [1, 0.5, 0.25]) {
      const w = Math.round((rotate ? bmp.height : bmp.width) * scale);
      const h = Math.round((rotate ? bmp.width : bmp.height) * scale);
      if (w < 40 || h < 40 || w > 2400 || h > 2400) continue;
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (rotate) { ctx.translate(w, 0); ctx.rotate(Math.PI / 2); }
      ctx.drawImage(bmp, 0, 0, bmp.width * scale, bmp.height * scale);
      for (const hit of decodeCanvas(canvas))
        hits.set(`${hit.kind}|${hit.format}|${hit.content}`, hit);
      if (hits.size >= 2) return [...hits.values()];
    }
    if (hits.size) break;
  }
  return [...hits.values()];
}

function applyHit(hit) {
  S.mode = hit.kind;
  if (hit.kind === 'barcode') { S.format = hit.format; S.detectedFormat = hit.format; }
  else S.detectedFormat = null;
  $('#content').value = hit.content;
  const banner = $('#detected');
  banner.textContent = `✅ Auto-detected: ${hit.detected}` + (hit.note ? ` — ${hit.note}` : '');
  banner.classList.remove('hidden');
  $('#choices').classList.add('hidden');
  $('#scanError').classList.add('hidden');
  render();
}

function handleHits(hits) {
  if (!hits.length) {
    const e = $('#scanError');
    e.textContent = 'No QR code or barcode found in that image. Try a clearer, closer photo.';
    e.classList.remove('hidden');
    return;
  }
  if (hits.length === 1) return applyHit(hits[0]);
  const box = $('#choices');
  box.innerHTML = '<div class="label">Found more than one code — which one?</div>' +
    hits.map((h, i) => `<button class="secondary" data-i="${i}" type="button">
      ${esc(h.detected)} · ${esc(h.content.slice(0, 60))}</button>`).join('');
  box.classList.remove('hidden');
  box.querySelectorAll('button').forEach(b =>
    b.onclick = () => applyHit(hits[Number(b.dataset.i)]));
}

let cameraStream = null, cameraTimer = null;
async function startCamera() {
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' }, audio: false });
  } catch {
    const e = $('#scanError');
    e.textContent = 'Camera unavailable or permission denied. Load from photo instead.';
    e.classList.remove('hidden'); return;
  }
  const video = $('#cameraVideo');
  video.srcObject = cameraStream;
  $('#cameraBox').classList.remove('hidden');
  await video.play().catch(() => {});
  const canvas = document.createElement('canvas');
  cameraTimer = setInterval(() => {
    if (!video.videoWidth) return;
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    const hits = decodeCanvas(canvas);
    if (hits.length) { stopCamera(); handleHits(hits); }
  }, 400);
}
function stopCamera() {
  clearInterval(cameraTimer); cameraTimer = null;
  cameraStream?.getTracks().forEach(t => t.stop()); cameraStream = null;
  $('#cameraBox').classList.add('hidden');
}

// ---------- Saved designs ----------
const localDesigns = () => JSON.parse(localStorage.getItem('qr-barcode-designs') || '[]');
const setLocalDesigns = list => localStorage.setItem('qr-barcode-designs', JSON.stringify(list));

function renderSaved() {
  const list = S.designs ?? localDesigns();
  $('#savedScope').textContent = S.designs ? `· shared with ${S.group?.name || 'your group'}` : '· on this device';
  $('#savedList').innerHTML = list.length ? list.map(d => {
    const theme = THEMES.find(t => t.id === d.theme) || THEMES[0];
    const kind = d.kind === 'qr' ? 'QR Code' : `Barcode · ${formatLabel(d.format)}`;
    const by = d.createdBy?.name ? ` · by ${d.createdBy.name}` : '';
    return `<div class="saved-item">
      <span class="dot" style="background:${theme.frame}"></span>
      <span class="meta"><span class="cap">${esc(d.caption || '(no text)')}</span><br>
      <span class="sub2">${esc(kind)} · ${esc(theme.name)}${esc(by)} · ${esc(d.content)}</span></span>
      <button class="load-btn" data-load="${esc(d.id)}" type="button">Load</button>
      <button class="del-btn" data-del="${esc(d.id)}" type="button" aria-label="Delete">🗑</button>
    </div>`;
  }).join('') : '<p class="empty">Nothing saved yet. Make a code and tap Save.</p>';
  $('#savedList').querySelectorAll('[data-load]').forEach(b => b.onclick = () => {
    const d = list.find(x => String(x.id) === b.dataset.load); if (!d) return;
    S.mode = d.kind; if (d.format) S.format = d.format;
    S.captionSize = d.captionSize || 'M';
    S.theme = THEMES.find(t => t.id === d.theme) || THEMES[0];
    $('#caption').value = d.caption || ''; $('#content').value = d.content || '';
    $('#detected').classList.add('hidden'); render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  $('#savedList').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (S.designs) { await sharing.deleteDesign(b.dataset.del).catch(e => toast(e.message)); }
    else { setLocalDesigns(localDesigns().filter(x => String(x.id) !== b.dataset.del)); render(); }
  });
}

async function saveDesign() {
  const code = currentCode();
  if (!code.ok) return toast(code.empty ? 'Enter some content first.' : code.error);
  const design = {
    content: $('#content').value.trim(), caption: $('#caption').value.trim(),
    captionSize: S.captionSize, theme: S.theme.id, kind: S.mode,
    format: S.mode === 'barcode' ? S.format : 'QR',
  };
  if (!isConfigured) {
    setLocalDesigns([{ ...design, id: Date.now() }, ...localDesigns()]);
    render(); return toast('Saved on this device.');
  }
  if (!S.user || !S.group) { openAuth(); return toast('Sign in and join a group to save & share.'); }
  try { await sharing.saveDesign(design); toast(`Saved & shared with ${S.group.name}.`); }
  catch (e) { toast(e.message); }
}

// ---------- Auth / group modal ----------
function openAuth() { $('#authModal').classList.remove('hidden'); renderAuth(); }
function closeAuth() { $('#authModal').classList.add('hidden'); }

function renderAuth() {
  const body = $('#authBody');
  if (!isConfigured) {
    body.innerHTML = `<h2>Sharing not set up yet</h2>
      <p class="hint">Firebase is not configured in this build, so saved designs stay on this device. The generator, scanner, download and share all work.</p>`;
    return;
  }
  if (!S.user) {
    body.innerHTML = `<h2>Sign in to share</h2>
      <p class="hint">Saved designs are shared with your group by invite code. The generator works without signing in.</p>
      <div class="field"><input id="authName" type="text" placeholder="Your name (new account)" autocomplete="name"></div>
      <div class="field"><input id="authEmail" type="email" placeholder="Email" autocomplete="email"></div>
      <div class="field"><input id="authPw" type="password" placeholder="Password (6+ characters)" autocomplete="current-password"></div>
      <div id="authError" class="error hidden"></div>
      <button id="loginBtn" class="primary" type="button">Sign in</button>
      <button id="registerBtn" class="secondary" type="button">Create account</button>`;
    const run = fn => async () => {
      try { await fn($('#authName').value.trim(), $('#authEmail').value.trim(), $('#authPw').value); }
      catch (e) { const el = $('#authError'); el.textContent = friendlyAuthError(e); el.classList.remove('hidden'); }
    };
    $('#loginBtn').onclick = run((n, e, p) => sharing.login(e, p));
    $('#registerBtn').onclick = run((n, e, p) => sharing.register(n, e, p));
    return;
  }
  if (!S.group) {
    body.innerHTML = `<h2>Hi, ${esc(S.user.name)}</h2>
      <p class="hint">Create a group and share its invite code, or join with a code you received. Everyone in the group sees the same saved designs.</p>
      <div class="field"><input id="groupName" type="text" placeholder="Group name (e.g. Family)"></div>
      <button id="createGroupBtn" class="primary" type="button">Create group</button>
      <div class="field" style="margin-top:16px"><input id="joinCode" type="text" placeholder="Invite code" autocomplete="off"></div>
      <button id="joinGroupBtn" class="secondary" type="button">Join group</button>
      <div id="authError" class="error hidden"></div>
      <button id="logoutBtn" class="secondary" type="button">Sign out</button>`;
    const fail = e => { const el = $('#authError'); el.textContent = e.message; el.classList.remove('hidden'); };
    $('#createGroupBtn').onclick = () => sharing.createGroup($('#groupName').value.trim()).catch(fail);
    $('#joinGroupBtn').onclick = () => sharing.joinGroup($('#joinCode').value).catch(fail);
    $('#logoutBtn').onclick = () => sharing.logout();
    return;
  }
  const members = Object.values(S.group.members || {}).join(', ');
  body.innerHTML = `<h2>${esc(S.group.name)}</h2>
    <p class="hint">Share this invite code so others can join and see the same saved designs:</p>
    <div class="invite-code">${esc(S.group.inviteCode || '')}</div>
    <button id="copyInviteBtn" class="primary" type="button">Copy invite code</button>
    <p class="hint">Members: ${esc(members || S.user.name)}</p>
    <p class="hint">Signed in as ${esc(S.user.email)}</p>
    <button id="logoutBtn" class="secondary" type="button">Sign out</button>`;
  $('#copyInviteBtn').onclick = () =>
    navigator.clipboard.writeText(S.group.inviteCode).then(() => toast('Invite code copied.'));
  $('#logoutBtn').onclick = () => sharing.logout();
}

const friendlyAuthError = e => ({
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/email-already-in-use': 'That email already has an account — sign in instead.',
  'auth/weak-password': 'Password needs at least 6 characters.',
  'auth/invalid-email': 'That email looks invalid.',
}[e.code] || e.message);

// ---------- Wiring ----------
$('#formatRow').innerHTML = BARCODE_FORMATS.map(f =>
  `<button type="button" data-format="${f.id}">${esc(f.label)}</button>`).join('');
$('#formatRow').querySelectorAll('button').forEach(b =>
  b.onclick = () => { S.format = b.dataset.format; render(); });
$('#themes').innerHTML = THEMES.map(t =>
  `<button type="button" class="theme" data-theme="${t.id}">
     <span class="swatch" style="background:${t.poster};border:4px solid ${t.frame}"></span>${esc(t.name)}
   </button>`).join('');
$('#themes').querySelectorAll('button').forEach(b =>
  b.onclick = () => { S.theme = THEMES.find(t => t.id === b.dataset.theme); render(); });
document.querySelectorAll('.seg button').forEach(b =>
  b.onclick = () => { S.captionSize = b.dataset.size; render(); });

$('#modeQr').onclick = () => { S.mode = 'qr'; render(); };
$('#modeBarcode').onclick = () => { S.mode = 'barcode'; render(); };
$('#caption').oninput = render;
$('#content').oninput = render;
$('#loadPhotoBtn').onclick = () => $('#photoInput').click();
$('#photoInput').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (file) handleHits(await decodeImage(file).catch(() => []));
};
document.addEventListener('paste', async e => {
  const item = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/'));
  if (item) handleHits(await decodeImage(item.getAsFile()).catch(() => []));
});
$('#scanBtn').onclick = startCamera;
$('#stopCameraBtn').onclick = stopCamera;
$('#copyBtn').onclick = () =>
  navigator.clipboard.writeText($('#content').value).then(() => toast('Copied.'));
$('#openBtn').onclick = () => { if (isUrl($('#content').value)) open($('#content').value.trim(), '_blank', 'noopener'); };
$('#clearBtn').onclick = () => {
  $('#content').value = ''; $('#caption').value = '';
  $('#detected').classList.add('hidden'); $('#choices').classList.add('hidden');
  $('#scanError').classList.add('hidden'); S.detectedFormat = null; render();
};

const posterBlob = () => new Promise(resolve => {
  const canvas = document.createElement('canvas');
  drawPoster(canvas, 1200);
  canvas.toBlob(resolve, 'image/png');
});
$('#downloadBtn').onclick = async () => {
  if (!currentCode().ok) return toast('Enter valid content first.');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await posterBlob());
  a.download = 'qr-barcode.png'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
$('#shareBtn').onclick = async () => {
  if (!currentCode().ok) return toast('Enter valid content first.');
  const file = new File([await posterBlob()], 'qr-barcode.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: 'QR Code Scanner & Generator' }).catch(() => {});
  } else { $('#downloadBtn').click(); toast('Sharing not supported here — downloaded instead.'); }
};
$('#saveBtn').onclick = saveDesign;
$('#accountBtn').onclick = openAuth;
$('#authClose').onclick = closeAuth;
$('#authModal').addEventListener('click', e => { if (e.target.id === 'authModal') closeAuth(); });

function renderAccount() {
  $('#accountBtn').textContent = !isConfigured ? '👤 On this device'
    : S.user ? `👤 ${S.group ? S.group.name : S.user.name}` : '👤 Sign in';
  if (!$('#authModal').classList.contains('hidden')) renderAuth();
  render();
}

render();
if (isConfigured) {
  initSharing(
    state => { S.user = state.user; S.group = state.group; renderAccount(); },
    designs => { S.designs = designs; render(); },
  ).then(s => { sharing = s; }).catch(e => toast('Sharing unavailable: ' + e.message));
} else renderAccount();
