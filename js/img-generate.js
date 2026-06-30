/* ░░░ img-generate.js — favicon · QR · placeholder · blurhash · spritesheet · ASCII ░░░ */
import { el, dropzone, field, button, select, statusLine, downloadBlob, stripExt, loadScript } from './util.js';
import { decode, canvas, encode, resultArea } from './img-core.js';

const num = (v, a = {}) => el('input', { class: 'inp', type: 'number', value: String(v), ...a });
const color = (v) => el('input', { type: 'color', value: v, class: 'inp inp--color' });

/* ── Favicon / PWA icon set ────────────────────────────────── */
function faviconTool(mount) {
  let img = null; const status = statusLine(), listEl = el('div', { class: 'file-list' });
  const sizes = [16, 32, 48, 64, 180, 192, 256, 512];
  const zone = dropzone({ accept: 'image/*', label: 'Drop a square-ish logo to make icons', onFiles: async (fs) => { img = await decode(fs[0]); status.clear(); listEl.innerHTML = ''; } });
  async function run() {
    if (!img) { status.error('Add an image.'); return; }
    listEl.innerHTML = '';
    for (const s of sizes) {
      const c = canvas(s, s); c.getContext('2d').drawImage(img, 0, 0, s, s);
      const blob = await encode(c, 'png');
      const row = el('div', { class: 'file-row' }, [el('span', { class: 'file-row__name' }, `icon-${s}.png`), button('Download', { onclick: () => downloadBlob(blob, `icon-${s}.png`) })]);
      listEl.append(row);
    }
    // favicon.ico from 48px
    const c = canvas(48, 48); c.getContext('2d').drawImage(img, 0, 0, 48, 48);
    const ico = await encode(c, 'ico');
    listEl.append(el('div', { class: 'file-row' }, [el('span', { class: 'file-row__name' }, 'favicon.ico'), button('Download', { onclick: () => downloadBlob(ico, 'favicon.ico') })]));
    status.set('Generated icon set — download each below.');
  }
  mount.append(zone, el('div', { class: 'actions' }, [button('Generate icons', { primary: true, onclick: run })]), status.node, listEl);
}

/* ── QR code ───────────────────────────────────────────────── */
function qrTool(mount) {
  const status = statusLine(), out = resultArea();
  const text = el('textarea', { class: 'inp ta', rows: '3', placeholder: 'https://… or any text' });
  const size = num(512, { min: '64' });
  const fg = color('#000000'); const bg = color('#ffffff');
  const ecc = select([{ value: 'L', label: 'L (7%)' }, { value: 'M', label: 'M (15%)' }, { value: 'Q', label: 'Q (25%)' }, { value: 'H', label: 'H (30%)' }], 'M');
  async function run() {
    if (!text.value.trim()) { status.error('Enter text or a URL.'); return; }
    await loadScript('lib/qrcode.min.js');
    const qr = window.qrcode(0, ecc.value); qr.addData(text.value); qr.make();
    const n = qr.getModuleCount(), px = +size.value, cell = Math.floor(px / (n + 2)), m = cell, dim = cell * n + m * 2;
    const c = canvas(dim, dim), ctx = c.getContext('2d');
    ctx.fillStyle = bg.value; ctx.fillRect(0, 0, dim, dim); ctx.fillStyle = fg.value;
    for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (qr.isDark(r, col)) ctx.fillRect(m + col * cell, m + r * cell, cell, cell);
    out.show(await encode(c, 'png'), 'qrcode.png'); status.set(`${n}×${n} modules.`);
  }
  mount.append(el('div', { class: 'controls' }, [field('Content', text), field('Size (px)', size), field('Error correction', ecc), field('Foreground', fg), field('Background', bg)]),
    el('div', { class: 'actions' }, [button('Generate QR', { primary: true, onclick: run })]), status.node, out.node);
}

/* ── Placeholder / solid / gradient ────────────────────────── */
function placeholderTool(mount) {
  const status = statusLine(), out = resultArea();
  const w = num(800, { min: '1' }), h = num(600, { min: '1' });
  const type = select([{ value: 'solid', label: 'Solid' }, { value: 'gradient', label: 'Gradient' }, { value: 'placeholder', label: 'Placeholder + size text' }], 'gradient');
  const c1 = color('#22d3ee'), c2 = color('#e879f9');
  const label = el('input', { class: 'inp', type: 'text', placeholder: '(optional label)' });
  async function run() {
    const W = +w.value, H = +h.value, c = canvas(W, H), ctx = c.getContext('2d');
    if (type.value === 'solid') { ctx.fillStyle = c1.value; ctx.fillRect(0, 0, W, H); }
    else { const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, c1.value); g.addColorStop(1, c2.value); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    if (type.value === 'placeholder' || label.value) { ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.font = `700 ${Math.round(Math.min(W, H) / 8)}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label.value || `${W}×${H}`, W / 2, H / 2); }
    out.show(await encode(c, 'png'), `placeholder-${W}x${H}.png`); status.set('Generated.');
  }
  mount.append(el('div', { class: 'controls' }, [field('Width', w), field('Height', h), field('Type', type), field('Colour 1', c1), field('Colour 2', c2), field('Label', label)]),
    el('div', { class: 'actions' }, [button('Generate', { primary: true, onclick: run })]), status.node, out.node);
}

/* ── Blurhash / LQIP ───────────────────────────────────────── */
const B83 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~";
const enc83 = (n, len) => { let r = ''; for (let i = 1; i <= len; i++) r += B83[Math.floor(n / Math.pow(83, len - i)) % 83]; return r; };
const sRGBToLin = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
const linTosRGB = (v) => { const x = Math.max(0, Math.min(1, v)); return x <= 0.0031308 ? Math.round(x * 12.92 * 255 + 0.5) : Math.round((1.055 * Math.pow(x, 1 / 2.4) - 0.055) * 255 + 0.5); };
const signPow = (v, e) => (v < 0 ? -1 : 1) * Math.pow(Math.abs(v), e);
function blurhash(px, w, h, cx, cy) {
  const factors = [];
  for (let y = 0; y < cy; y++) for (let x = 0; x < cx; x++) {
    const norm = (x === 0 && y === 0) ? 1 : 2; let r = 0, g = 0, b = 0;
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) { const basis = norm * Math.cos(Math.PI * x * i / w) * Math.cos(Math.PI * y * j / h); const p = (j * w + i) * 4; r += basis * sRGBToLin(px[p]); g += basis * sRGBToLin(px[p + 1]); b += basis * sRGBToLin(px[p + 2]); }
    const s = 1 / (w * h); factors.push([r * s, g * s, b * s]);
  }
  const dc = factors[0], ac = factors.slice(1);
  let hash = enc83((cx - 1) + (cy - 1) * 9, 1), maxVal;
  if (ac.length) { const actual = Math.max(...ac.map((f) => Math.max(...f.map(Math.abs)))); const q = Math.max(0, Math.min(82, Math.floor(actual * 166 - 0.5))); maxVal = (q + 1) / 166; hash += enc83(q, 1); } else { maxVal = 1; hash += enc83(0, 1); }
  hash += enc83((linTosRGB(dc[0]) << 16) + (linTosRGB(dc[1]) << 8) + linTosRGB(dc[2]), 4);
  for (const f of ac) { const q = (v) => Math.max(0, Math.min(18, Math.floor(signPow(v / maxVal, 0.5) * 9 + 9.5))); hash += enc83(q(f[0]) * 361 + q(f[1]) * 19 + q(f[2]), 2); }
  return hash;
}
function blurhashTool(mount) {
  let img = null; const status = statusLine();
  const result = el('div', { class: 'gen-out' });
  const zone = dropzone({ accept: 'image/*', label: 'Drop an image for a BlurHash + LQIP', onFiles: async (fs) => { img = await decode(fs[0]); status.clear(); run(); } });
  function run() {
    if (!img) return;
    const sw = 48, sh = Math.max(1, Math.round(48 * img.height / img.width));
    const c = canvas(sw, sh), ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, sw, sh);
    const px = ctx.getImageData(0, 0, sw, sh).data;
    const hash = blurhash(px, sw, sh, 4, 3);
    const lqip = c.toDataURL('image/jpeg', 0.4);
    result.innerHTML = '';
    const prev = canvas(sw * 6, sh * 6); prev.className = 'result__img'; prev.getContext('2d').drawImage(c, 0, 0, prev.width, prev.height);
    result.append(prev,
      field('BlurHash', el('input', { class: 'inp', value: hash, readonly: 'readonly' })),
      field('LQIP data-URI', el('textarea', { class: 'inp ta', rows: '2', readonly: 'readonly' }, lqip)),
      button('Copy BlurHash', { onclick: () => { navigator.clipboard.writeText(hash); status.set('Copied.'); } }));
    status.set('Generated.');
  }
  mount.append(zone, result, status.node);
}

/* ── Spritesheet ───────────────────────────────────────────── */
function spriteTool(mount) {
  let imgs = []; const status = statusLine(), out = resultArea(), listEl = el('div', { class: 'file-list' });
  const cols = num(4, { min: '1' });
  const coordsBox = el('textarea', { class: 'inp ta', rows: '4', readonly: 'readonly' });
  const zone = dropzone({ accept: 'image/*', multiple: true, label: 'Drop sprites (uniform size works best)', onFiles: async (fs) => { for (const f of fs) imgs.push({ img: await decode(f), name: f.name }); listEl.innerHTML = ''; imgs.forEach((o) => listEl.append(el('div', { class: 'file-row' }, [el('span', { class: 'file-row__name' }, o.name)]))); status.clear(); } });
  async function run() {
    if (imgs.length < 2) { status.error('Add at least two sprites.'); return; }
    const cw = Math.max(...imgs.map((o) => o.img.width)), ch = Math.max(...imgs.map((o) => o.img.height));
    const cn = +cols.value, rows = Math.ceil(imgs.length / cn);
    const c = canvas(cn * cw, rows * ch), ctx = c.getContext('2d');
    const coords = {};
    imgs.forEach((o, i) => { const x = (i % cn) * cw, y = ((i / cn) | 0) * ch; ctx.drawImage(o.img, x, y); coords[o.name] = { x, y, w: o.img.width, h: o.img.height }; });
    coordsBox.value = JSON.stringify(coords, null, 2);
    out.show(await encode(c, 'png'), 'spritesheet.png'); status.set(`Packed ${imgs.length} sprites (${cw}×${ch} cells).`);
  }
  mount.append(zone, listEl, el('div', { class: 'controls' }, [field('Columns', cols), field('Coordinates (JSON)', coordsBox)]),
    el('div', { class: 'actions' }, [button('Build spritesheet', { primary: true, onclick: run }), button('Clear', { onclick: () => { imgs = []; listEl.innerHTML = ''; out.clear(); } })]), status.node, out.node);
}

/* ── ASCII art ─────────────────────────────────────────────── */
function asciiTool(mount) {
  let img = null, name = 'image'; const status = statusLine();
  const widthC = num(100, { min: '20', max: '300' });
  const ramp = ' .:-=+*#%@';
  const pre = el('pre', { class: 'ascii-out' });
  const zone = dropzone({ accept: 'image/*', label: 'Drop an image to convert to ASCII', onFiles: async (fs) => { img = await decode(fs[0]); name = stripExt(fs[0].name); status.clear(); run(); } });
  function run() {
    if (!img) return;
    const cols = +widthC.value, rows = Math.max(1, Math.round(cols * img.height / img.width * 0.5));
    const c = canvas(cols, rows), ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, cols, rows);
    const d = ctx.getImageData(0, 0, cols, rows).data; let txt = '';
    for (let y = 0; y < rows; y++) { for (let x = 0; x < cols; x++) { const p = (y * cols + x) * 4; const lum = (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) / 255; txt += ramp[Math.min(ramp.length - 1, Math.floor((1 - lum) * (ramp.length - 1)))]; } txt += '\n'; }
    pre.textContent = txt; status.set('Generated — download as .txt below.');
    pre._txt = txt;
  }
  widthC.addEventListener('change', run);
  mount.append(zone, el('div', { class: 'controls' }, [field('Columns', widthC)]),
    el('div', { class: 'actions' }, [button('Download .txt', { primary: true, onclick: () => { if (pre._txt) downloadBlob(new Blob([pre._txt], { type: 'text/plain' }), `${name}-ascii.txt`); } })]), status.node, pre);
}

export default {
  group: 'Create',
  tools: [
    { id: 'favicon', label: 'Favicon / Icon set', desc: 'All icon sizes + .ico from one logo.', render: faviconTool },
    { id: 'qr', label: 'QR code', desc: 'Generate a QR from text or a URL.', render: qrTool },
    { id: 'placeholder', label: 'Placeholder / Gradient', desc: 'Solid, gradient or sized placeholder.', render: placeholderTool },
    { id: 'blurhash', label: 'BlurHash / LQIP', desc: 'Tiny placeholders for lazy loading.', render: blurhashTool },
    { id: 'sprite', label: 'Spritesheet', desc: 'Pack sprites + coordinates JSON.', render: spriteTool },
    { id: 'ascii', label: 'ASCII art', desc: 'Turn an image into text art.', render: asciiTool },
  ],
};
