/* ░░░ image.js — Convert/Resize/Compress + Crop (Image · Convert group) ░░░ */
import { $, el, dropzone, field, button, select, statusLine, humanSize, downloadBlob, stripExt } from './util.js';
import { decode, canvas, encode, encodeToTarget, extFor, resultArea } from './img-core.js';

const FMTS = [{ value: 'jpeg', label: 'JPEG' }, { value: 'png', label: 'PNG' }, { value: 'webp', label: 'WebP' },
  { value: 'avif', label: 'AVIF' }, { value: 'bmp', label: 'BMP' }, { value: 'ico', label: 'ICO' }];

function paint(src, { width, height, rotate = 0, flipH = false, flipV = false }) {
  const sw = src.width, sh = src.height;
  const w = width || sw, h = height || sh;
  const swap = rotate === 90 || rotate === 270;
  const c = canvas(swap ? h : w, swap ? w : h), ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(rotate * Math.PI / 180);
  ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  ctx.drawImage(src, -w / 2, -h / 2, w, h);
  return c;
}

/* ── Convert · Resize · Compress (batch) ───────────────────── */
function convertTool(mount) {
  let files = [];
  const status = statusLine();
  const out = resultArea();
  const listEl = el('div', { class: 'file-list' });
  const fmt = select(FMTS, 'jpeg');
  const mode = select([{ value: 'none', label: 'Keep size' }, { value: 'dim', label: 'By dimensions' }, { value: 'pct', label: 'By percentage' }, { value: 'target', label: 'Target file size' }], 'none');
  const wInp = el('input', { class: 'inp', type: 'number', min: '1', placeholder: 'auto' });
  const hInp = el('input', { class: 'inp', type: 'number', min: '1', placeholder: 'auto' });
  const lock = el('input', { type: 'checkbox', checked: 'checked' });
  const pct = el('input', { class: 'inp', type: 'number', min: '1', max: '400', value: '50' });
  const targetKB = el('input', { class: 'inp', type: 'number', min: '5', value: '200' });
  const quality = el('input', { type: 'range', min: '10', max: '100', value: '85', class: 'range' });
  const qVal = el('span', { class: 'ctl__hint' }, '85%');
  quality.addEventListener('input', () => { qVal.textContent = quality.value + '%'; });
  const rotate = select([{ value: '0', label: '0°' }, { value: '90', label: '90°' }, { value: '180', label: '180°' }, { value: '270', label: '270°' }], '0');
  const flipH = el('input', { type: 'checkbox' });
  const flipV = el('input', { type: 'checkbox' });

  const dimRow = field('Width × Height', el('div', { class: 'pair' }, [wInp, hInp]), 'blank = original');
  const lockRow = field('Lock aspect', lock);
  const pctRow = field('Scale %', pct);
  const targetRow = field('Target size (KB)', targetKB, 'JPEG/WebP');
  const syncMode = () => {
    const m = mode.value;
    dimRow.style.display = m === 'dim' ? '' : 'none';
    lockRow.style.display = m === 'dim' ? '' : 'none';
    pctRow.style.display = m === 'pct' ? '' : 'none';
    targetRow.style.display = m === 'target' ? '' : 'none';
  };
  mode.addEventListener('change', syncMode);

  const zone = dropzone({ accept: 'image/*', multiple: true, label: 'Drop images or click to choose',
    onFiles: (fs) => { files = fs; listEl.innerHTML = ''; fs.forEach((f) => listEl.append(el('div', { class: 'file-row' }, [el('span', { class: 'file-row__name' }, f.name), el('span', { class: 'file-row__meta' }, humanSize(f.size))]))); status.clear(); } });

  async function run() {
    if (!files.length) { status.error('Add at least one image.'); return; }
    const format = fmt.value, q = +quality.value / 100, m = mode.value;
    status.clear(); out.clear();
    const results = [];
    for (let i = 0; i < files.length; i++) {
      status.set(`Processing ${i + 1}/${files.length}…`); status.progress(i / files.length);
      const src = await decode(files[i]);
      let w = null, h = null;
      if (m === 'dim') {
        w = wInp.value ? +wInp.value : null; h = hInp.value ? +hInp.value : null;
        if (lock.checked) { const ar = src.width / src.height; if (w && !h) h = Math.round(w / ar); else if (h && !w) w = Math.round(h * ar); }
      } else if (m === 'pct') { const s = +pct.value / 100; w = Math.round(src.width * s); h = Math.round(src.height * s); }
      const c = paint(src, { width: w, height: h, rotate: +rotate.value, flipH: flipH.checked, flipV: flipV.checked });
      const blob = (m === 'target' && (format === 'jpeg' || format === 'webp'))
        ? await encodeToTarget(c, format, +targetKB.value * 1024)
        : await encode(c, format, q);
      results.push({ blob, name: `${stripExt(files[i].name)}.${extFor(format)}` });
      if (src.close) src.close();
    }
    status.progress(null); status.set(`Done — ${results.length} file(s). Preview below.`);
    if (results.length === 1) out.show(results[0].blob, results[0].name); else out.showMany(results);
  }

  mount.append(zone, listEl,
    el('div', { class: 'controls' }, [
      field('Output format', fmt), field('Resize', mode),
      dimRow, lockRow, pctRow, targetRow,
      field('Quality', el('span', { class: 'range-wrap' }, [quality, qVal]), 'JPEG / WebP / AVIF'),
      field('Rotate', rotate), field('Flip H', flipH), field('Flip V', flipV),
    ]),
    el('div', { class: 'actions' }, [button('Convert', { primary: true, onclick: run })]),
    status.node, out.node);
  syncMode();
}

/* ── Crop (aspect presets + circle) ────────────────────────── */
const ASPECTS = [{ value: '0', label: 'Free' }, { value: '1', label: '1:1' }, { value: '1.3333', label: '4:3' }, { value: '1.5', label: '3:2' }, { value: '1.7778', label: '16:9' }, { value: '0.8', label: '4:5' }, { value: '0.5625', label: '9:16' }];
function cropTool(mount) {
  let src = null, scale = 1, box = null, drag = null;
  const status = statusLine();
  const out = resultArea();
  const fmt = select([{ value: 'png', label: 'PNG' }, { value: 'jpeg', label: 'JPEG' }, { value: 'webp', label: 'WebP' }], 'png');
  const aspect = select(ASPECTS, '0');
  const circle = el('input', { type: 'checkbox' });
  const stage = el('div', { class: 'crop-stage' });
  const cv = el('canvas', { class: 'crop-canvas' });
  const sel = el('div', { class: 'crop-sel', style: 'display:none' });
  stage.append(cv, sel);

  const draw = () => { if (!src) return; const maxW = Math.min(680, mount.clientWidth - 8 || 680); scale = Math.min(1, maxW / src.width); cv.width = src.width * scale; cv.height = src.height * scale; cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height); };
  const setBox = (b) => { box = b; sel.style.display = 'block'; sel.style.left = b.x + 'px'; sel.style.top = b.y + 'px'; sel.style.width = b.w + 'px'; sel.style.height = b.h + 'px'; sel.style.borderRadius = circle.checked ? '50%' : '0'; };
  stage.addEventListener('pointerdown', (e) => { if (!src) return; const r = cv.getBoundingClientRect(); drag = { x0: e.clientX - r.left, y0: e.clientY - r.top }; stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return; const r = cv.getBoundingClientRect();
    const x1 = Math.max(0, Math.min(cv.width, e.clientX - r.left)), y1 = Math.max(0, Math.min(cv.height, e.clientY - r.top));
    let w = Math.abs(x1 - drag.x0), h = Math.abs(y1 - drag.y0);
    const ar = +aspect.value; if (ar) h = w / ar;
    setBox({ x: Math.min(drag.x0, x1), y: Math.min(drag.y0, y1), w, h });
  });
  stage.addEventListener('pointerup', () => { drag = null; });
  circle.addEventListener('change', () => { if (box) setBox(box); });

  const zone = dropzone({ accept: 'image/*', label: 'Drop an image to crop', onFiles: async (fs) => { src = await decode(fs[0]); status.clear(); sel.style.display = 'none'; box = null; draw(); } });

  async function run() {
    if (!src) { status.error('Add an image.'); return; }
    if (!box || box.w < 4 || box.h < 4) { status.error('Drag a crop area on the image.'); return; }
    const cw = Math.round(box.w / scale), ch = Math.round(box.h / scale);
    const c = canvas(cw, ch), ctx = c.getContext('2d');
    if (circle.checked) { ctx.beginPath(); ctx.ellipse(cw / 2, ch / 2, cw / 2, ch / 2, 0, 0, Math.PI * 2); ctx.clip(); }
    ctx.drawImage(src, box.x / scale, box.y / scale, cw, ch, 0, 0, cw, ch);
    const f = circle.checked ? 'png' : fmt.value;
    out.show(await encode(c, f, 0.92), `cropped.${extFor(f)}`);
    status.set(`Cropped ${cw}×${ch}. Preview below.`);
  }

  mount.append(zone, stage,
    el('div', { class: 'controls' }, [field('Aspect ratio', aspect), field('Circle crop', circle, 'exports PNG'), field('Format', fmt)]),
    el('div', { class: 'actions' }, [button('Crop', { primary: true, onclick: run })]), status.node, out.node);
}

export default {
  group: 'Convert',
  tools: [
    { id: 'convert', label: 'Convert · Resize · Compress', desc: 'Format, dimensions, %, target size, rotate. Batch.', render: convertTool },
    { id: 'crop', label: 'Crop', desc: 'Aspect presets, circle crop, drag a region.', render: cropTool },
  ],
};
