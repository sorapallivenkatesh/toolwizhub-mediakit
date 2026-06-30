/* ░░░ img-compose.js — watermark · meme · collage · side-by-side · redact ░░░ */
import { el, dropzone, field, button, select, statusLine, humanSize } from './util.js';
import { decode, canvas, encode, resultArea } from './img-core.js';

const POS = [{ value: 'br', label: 'Bottom-right' }, { value: 'bl', label: 'Bottom-left' }, { value: 'tr', label: 'Top-right' }, { value: 'tl', label: 'Top-left' }, { value: 'c', label: 'Centre' }];
const posXY = (p, W, H, w, h, m) => ({ tl: [m, m], tr: [W - w - m, m], bl: [m, H - h - m], br: [W - w - m, H - h - m], c: [(W - w) / 2, (H - h) / 2] }[p]);
const num = (v, a = {}) => el('input', { class: 'inp', type: 'number', value: String(v), ...a });
const color = (v) => el('input', { type: 'color', value: v, class: 'inp inp--color' });

/* ── Watermark (text + optional logo) ──────────────────────── */
function watermarkTool(mount) {
  let img = null, logo = null, name = 'image';
  const status = statusLine(), out = resultArea();
  const text = el('input', { class: 'inp', type: 'text', value: '© ToolWizHub', placeholder: 'watermark text' });
  const size = num(6, { min: '1', max: '40' });
  const col = color('#ffffff');
  const opacity = el('input', { type: 'range', min: '5', max: '100', value: '60', class: 'range' });
  const pos = select(POS, 'br');
  const tile = el('input', { type: 'checkbox' });
  const logoBtn = el('input', { type: 'file', accept: 'image/*' });
  const logoScale = num(18, { min: '2', max: '80' });
  logoBtn.addEventListener('change', async () => { if (logoBtn.files[0]) logo = await decode(logoBtn.files[0]); });

  const zone = dropzone({ accept: 'image/*', label: 'Drop the base image', onFiles: async (fs) => { img = await decode(fs[0]); name = fs[0].name.replace(/\.[^.]+$/, ''); status.clear(); out.clear(); } });

  async function run() {
    if (!img) { status.error('Add a base image.'); return; }
    const c = canvas(img.width, img.height), ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    ctx.globalAlpha = +opacity.value / 100;
    const m = Math.round(img.width * 0.02);
    if (text.value.trim()) {
      const fs = Math.round(img.width * +size.value / 100);
      ctx.font = `600 ${fs}px Inter, sans-serif`; ctx.fillStyle = col.value; ctx.textBaseline = 'top';
      if (tile.checked) {
        ctx.globalAlpha = Math.min(0.5, +opacity.value / 100); ctx.save(); ctx.rotate(-0.4);
        const tw = ctx.measureText(text.value).width + fs * 2;
        for (let y = -img.height; y < img.height * 1.5; y += fs * 3) for (let x = -img.width; x < img.width * 1.5; x += tw) ctx.fillText(text.value, x, y);
        ctx.restore();
      } else { const tw = ctx.measureText(text.value).width; const [x, y] = posXY(pos.value, c.width, c.height, tw, fs, m); ctx.fillText(text.value, x, y); }
    }
    if (logo) { const lw = img.width * +logoScale.value / 100, lh = lw * logo.height / logo.width; const [x, y] = posXY(pos.value, c.width, c.height, lw, lh, m); ctx.drawImage(logo, x, y, lw, lh); }
    ctx.globalAlpha = 1;
    out.show(await encode(c, 'png'), `${name}-watermarked.png`); status.set('Done.');
  }
  mount.append(zone, el('div', { class: 'controls' }, [
    field('Text', text), field('Text size (%)', size), field('Text colour', col),
    field('Opacity', el('span', { class: 'range-wrap' }, [opacity])), field('Position', pos), field('Tile across', tile),
    field('Logo image (optional)', logoBtn), field('Logo size (%)', logoScale),
  ]), el('div', { class: 'actions' }, [button('Add watermark', { primary: true, onclick: run })]), status.node, out.node);
}

/* ── Meme / caption ────────────────────────────────────────── */
function memeTool(mount) {
  let img = null, name = 'meme';
  const status = statusLine(), out = resultArea();
  const top = el('input', { class: 'inp', type: 'text', placeholder: 'TOP TEXT' });
  const bottom = el('input', { class: 'inp', type: 'text', placeholder: 'BOTTOM TEXT' });
  const size = num(9, { min: '3', max: '20' });
  const zone = dropzone({ accept: 'image/*', label: 'Drop an image for your meme', onFiles: async (fs) => { img = await decode(fs[0]); name = fs[0].name.replace(/\.[^.]+$/, ''); status.clear(); out.clear(); } });
  async function run() {
    if (!img) { status.error('Add an image.'); return; }
    const c = canvas(img.width, img.height), ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const fs = Math.round(img.width * +size.value / 100);
    ctx.font = `800 ${fs}px Impact, Inter, sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = Math.max(2, fs / 12); ctx.strokeStyle = '#000'; ctx.fillStyle = '#fff';
    const draw = (t, y, base) => { if (!t) return; ctx.textBaseline = base; const s = t.toUpperCase(); ctx.strokeText(s, c.width / 2, y); ctx.fillText(s, c.width / 2, y); };
    draw(top.value, fs * 0.5, 'top'); draw(bottom.value, c.height - fs * 0.5, 'bottom');
    out.show(await encode(c, 'jpeg', 0.92), `${name}-meme.jpg`); status.set('Done.');
  }
  mount.append(zone, el('div', { class: 'controls' }, [field('Top text', top), field('Bottom text', bottom), field('Text size (%)', size)]),
    el('div', { class: 'actions' }, [button('Make meme', { primary: true, onclick: run })]), status.node, out.node);
}

/* ── Collage / grid ────────────────────────────────────────── */
function collageTool(mount) {
  let imgs = [];
  const status = statusLine(), out = resultArea(), listEl = el('div', { class: 'file-list' });
  const cols = num(2, { min: '1', max: '8' });
  const cell = num(400, { min: '50' });
  const gap = num(8, { min: '0' });
  const bg = color('#0d0e18');
  const zone = dropzone({ accept: 'image/*', multiple: true, label: 'Drop images for the collage', onFiles: async (fs) => { for (const f of fs) imgs.push(await decode(f)); listEl.innerHTML = ''; imgs.forEach((im, i) => listEl.append(el('div', { class: 'file-row' }, [el('span', { class: 'file-row__name' }, `Image ${i + 1}`), el('span', { class: 'file-row__meta' }, `${im.width}×${im.height}`)]))); status.clear(); } });
  async function run() {
    if (imgs.length < 2) { status.error('Add at least two images.'); return; }
    const cn = +cols.value, cs = +cell.value, g = +gap.value, rows = Math.ceil(imgs.length / cn);
    const c = canvas(cn * cs + (cn + 1) * g, rows * cs + (rows + 1) * g), ctx = c.getContext('2d');
    ctx.fillStyle = bg.value; ctx.fillRect(0, 0, c.width, c.height);
    imgs.forEach((im, i) => { const cx = i % cn, cy = (i / cn) | 0; const x = g + cx * (cs + g), y = g + cy * (cs + g); const s = Math.max(cs / im.width, cs / im.height); const dw = im.width * s, dh = im.height * s; ctx.save(); ctx.beginPath(); ctx.rect(x, y, cs, cs); ctx.clip(); ctx.drawImage(im, x + (cs - dw) / 2, y + (cs - dh) / 2, dw, dh); ctx.restore(); });
    out.show(await encode(c, 'jpeg', 0.9), 'collage.jpg'); status.set(`Collage of ${imgs.length} images.`);
  }
  mount.append(zone, listEl, el('div', { class: 'controls' }, [field('Columns', cols), field('Cell size (px)', cell), field('Gap (px)', gap), field('Background', bg)]),
    el('div', { class: 'actions' }, [button('Make collage', { primary: true, onclick: run }), button('Clear', { onclick: () => { imgs = []; listEl.innerHTML = ''; out.clear(); } })]), status.node, out.node);
}

/* ── Side-by-side (before / after) ─────────────────────────── */
function sideBySideTool(mount) {
  let a = null, b = null;
  const status = statusLine(), out = resultArea();
  const dir = select([{ value: 'h', label: 'Horizontal' }, { value: 'v', label: 'Vertical' }], 'h');
  const gap = num(6, { min: '0' });
  const bg = color('#ffffff');
  const inA = el('input', { type: 'file', accept: 'image/*' });
  const inB = el('input', { type: 'file', accept: 'image/*' });
  inA.addEventListener('change', async () => { if (inA.files[0]) { a = await decode(inA.files[0]); status.clear(); } });
  inB.addEventListener('change', async () => { if (inB.files[0]) { b = await decode(inB.files[0]); status.clear(); } });
  async function run() {
    if (!a || !b) { status.error('Choose both images.'); return; }
    const g = +gap.value, horiz = dir.value === 'h';
    let c, ctx;
    if (horiz) { const h = Math.max(a.height, b.height); const aw = a.width * h / a.height, bw = b.width * h / b.height; c = canvas(aw + bw + g, h); ctx = c.getContext('2d'); ctx.fillStyle = bg.value; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(a, 0, 0, aw, h); ctx.drawImage(b, aw + g, 0, bw, h); }
    else { const w = Math.max(a.width, b.width); const ah = a.height * w / a.width, bh = b.height * w / b.width; c = canvas(w, ah + bh + g); ctx = c.getContext('2d'); ctx.fillStyle = bg.value; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(a, 0, 0, w, ah); ctx.drawImage(b, 0, ah + g, w, bh); }
    out.show(await encode(c, 'jpeg', 0.92), 'side-by-side.jpg'); status.set('Done.');
  }
  mount.append(el('div', { class: 'controls' }, [field('First image', inA), field('Second image', inB), field('Layout', dir), field('Gap (px)', gap), field('Gap colour', bg)]),
    el('div', { class: 'actions' }, [button('Combine', { primary: true, onclick: run })]), status.node, out.node);
}

/* ── Blur / redact regions ─────────────────────────────────── */
function redactTool(mount) {
  let src = null, scale = 1, boxes = [], drag = null;
  const status = statusLine(), out = resultArea();
  const mode = select([{ value: 'pixelate', label: 'Pixelate' }, { value: 'blur', label: 'Blur' }, { value: 'black', label: 'Black box' }], 'pixelate');
  const strength = num(16, { min: '2', max: '80' });
  const stage = el('div', { class: 'crop-stage' });
  const cv = el('canvas', { class: 'crop-canvas' }); stage.append(cv);
  const redraw = () => { if (!src) return; cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height); cv.getContext('2d').strokeStyle = '#22d3ee'; cv.getContext('2d').lineWidth = 2; boxes.forEach((b) => cv.getContext('2d').strokeRect(b.x, b.y, b.w, b.h)); };
  const draw = () => { const maxW = Math.min(680, mount.clientWidth - 8 || 680); scale = Math.min(1, maxW / src.width); cv.width = src.width * scale; cv.height = src.height * scale; redraw(); };
  stage.addEventListener('pointerdown', (e) => { if (!src) return; const r = cv.getBoundingClientRect(); drag = { x0: e.clientX - r.left, y0: e.clientY - r.top, cur: null }; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointermove', (e) => { if (!drag) return; const r = cv.getBoundingClientRect(); const x1 = e.clientX - r.left, y1 = e.clientY - r.top; drag.cur = { x: Math.min(drag.x0, x1), y: Math.min(drag.y0, y1), w: Math.abs(x1 - drag.x0), h: Math.abs(y1 - drag.y0) }; redraw(); const ctx = cv.getContext('2d'); ctx.strokeStyle = '#e879f9'; ctx.strokeRect(drag.cur.x, drag.cur.y, drag.cur.w, drag.cur.h); });
  stage.addEventListener('pointerup', () => { if (drag && drag.cur && drag.cur.w > 4) { boxes.push(drag.cur); } drag = null; redraw(); });
  const zone = dropzone({ accept: 'image/*', label: 'Drop an image, then drag over areas to hide', onFiles: async (fs) => { src = await decode(fs[0]); boxes = []; status.clear(); out.clear(); draw(); } });
  async function run() {
    if (!src) { status.error('Add an image.'); return; }
    if (!boxes.length) { status.error('Drag at least one area to redact.'); return; }
    const c = canvas(src.width, src.height), ctx = c.getContext('2d'); ctx.drawImage(src, 0, 0);
    for (const b of boxes) {
      const x = b.x / scale, y = b.y / scale, w = b.w / scale, h = b.h / scale;
      if (mode.value === 'black') { ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h); }
      else if (mode.value === 'pixelate') { const p = Math.max(2, +strength.value); const tw = Math.max(1, Math.round(w / p)), th = Math.max(1, Math.round(h / p)); const t = canvas(tw, th); t.getContext('2d').drawImage(c, x, y, w, h, 0, 0, tw, th); ctx.imageSmoothingEnabled = false; ctx.drawImage(t, 0, 0, tw, th, x, y, w, h); ctx.imageSmoothingEnabled = true; }
      else { const t = canvas(w, h); const tc = t.getContext('2d'); tc.filter = `blur(${+strength.value / 2}px)`; tc.drawImage(c, x, y, w, h, 0, 0, w, h); ctx.drawImage(t, x, y); }
    }
    out.show(await encode(c, 'png'), 'redacted.png'); status.set(`Hid ${boxes.length} area(s).`);
  }
  mount.append(zone, stage, el('div', { class: 'controls' }, [field('Method', mode), field('Strength', strength)]),
    el('div', { class: 'actions' }, [button('Apply & download', { primary: true, onclick: run }), button('Clear boxes', { onclick: () => { boxes = []; redraw(); out.clear(); } })]), status.node, out.node);
}

export default {
  group: 'Compose',
  tools: [
    { id: 'watermark', label: 'Watermark', desc: 'Text or logo, positioned or tiled.', render: watermarkTool },
    { id: 'meme', label: 'Meme / Caption', desc: 'Classic top & bottom text.', render: memeTool },
    { id: 'collage', label: 'Collage / Grid', desc: 'Combine images into a grid.', render: collageTool },
    { id: 'sidebyside', label: 'Side-by-side', desc: 'Before/after composite.', render: sideBySideTool },
    { id: 'redact', label: 'Blur / Redact', desc: 'Hide faces, plates or sensitive areas.', render: redactTool },
  ],
};
