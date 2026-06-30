/* ░░░ img-core.js — shared image helpers for all Image tools ░░░ */
import { el, button, humanSize, downloadBlob, stripExt } from './util.js';

export const MIMES = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif' };
export const extFor = (fmt) => (fmt === 'jpeg' ? 'jpg' : fmt);

// Decode any image File to an ImageBitmap (fallback to <img>).
export async function decode(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) {
    const url = URL.createObjectURL(file);
    try { return await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; }); }
    finally { setTimeout(() => URL.revokeObjectURL(url), 3000); }
  }
}

export function canvas(w, h) { const c = el('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
export function fromImage(img) { const c = canvas(img.width, img.height); c.getContext('2d').drawImage(img, 0, 0); return c; }

export function toBlobAsync(cv, mime, q) { return new Promise((res) => cv.toBlob((b) => res(b), mime, q)); }

// 24-bit BMP encoder (no canvas BMP support).
function bmpBlob(cv) {
  const { width: w, height: h } = cv;
  const data = cv.getContext('2d').getImageData(0, 0, w, h).data;
  const rowSize = Math.floor((24 * w + 31) / 32) * 4;
  const pixels = rowSize * h;
  const buf = new ArrayBuffer(54 + pixels), dv = new DataView(buf);
  dv.setUint16(0, 0x4d42, true); dv.setUint32(2, 54 + pixels, true); dv.setUint32(10, 54, true);
  dv.setUint32(14, 40, true); dv.setInt32(18, w, true); dv.setInt32(22, -h, true);
  dv.setUint16(26, 1, true); dv.setUint16(28, 24, true); dv.setUint32(34, pixels, true);
  let off = 54;
  for (let y = 0; y < h; y++) {
    let p = off + y * rowSize;
    for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; dv.setUint8(p++, data[i + 2]); dv.setUint8(p++, data[i + 1]); dv.setUint8(p++, data[i]); }
  }
  return new Blob([buf], { type: 'image/bmp' });
}

// ICO wrapping a PNG (valid in modern OSes; size capped at 256).
async function icoBlob(cv) {
  const side = Math.min(256, cv.width, cv.height);
  const c = canvas(side, side); c.getContext('2d').drawImage(cv, 0, 0, side, side);
  const png = await toBlobAsync(c, 'image/png');
  const pngBuf = new Uint8Array(await png.arrayBuffer());
  const head = new ArrayBuffer(22), dv = new DataView(head);
  dv.setUint16(0, 0, true); dv.setUint16(2, 1, true); dv.setUint16(4, 1, true);
  dv.setUint8(6, side >= 256 ? 0 : side); dv.setUint8(7, side >= 256 ? 0 : side);
  dv.setUint8(8, 0); dv.setUint8(9, 0); dv.setUint16(10, 1, true); dv.setUint16(12, 32, true);
  dv.setUint32(14, pngBuf.length, true); dv.setUint32(18, 22, true);
  return new Blob([head, pngBuf], { type: 'image/x-icon' });
}

/** Encode a canvas to a target format/quality. fmt: png|jpeg|webp|avif|bmp|ico */
export async function encode(cv, fmt, quality = 0.9) {
  if (fmt === 'bmp') return bmpBlob(cv);
  if (fmt === 'ico') return icoBlob(cv);
  const blob = await toBlobAsync(cv, MIMES[fmt] || 'image/png', quality);
  return blob || toBlobAsync(cv, 'image/png'); // fallback if format unsupported (e.g. avif encode)
}

/** Binary-search quality to hit a target byte size (jpeg/webp). */
export async function encodeToTarget(cv, fmt, targetBytes) {
  let lo = 0.05, hi = 0.98, best = await encode(cv, fmt, hi);
  if (best.size <= targetBytes) return best;
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) / 2;
    const b = await encode(cv, fmt, mid);
    if (b.size > targetBytes) hi = mid; else { lo = mid; best = b; }
  }
  return best;
}

/** A reusable output area: preview thumbnail + size + download button. */
export function resultArea() {
  const node = el('div', { class: 'result', hidden: 'hidden' });
  return {
    node,
    show(blob, filename) {
      node.hidden = false; node.innerHTML = '';
      const url = URL.createObjectURL(blob);
      const isImg = blob.type.startsWith('image/') && blob.type !== 'image/x-icon';
      node.append(
        isImg ? el('img', { class: 'result__img', src: url }) : el('div', { class: 'result__file' }, '📄 ' + filename),
        el('div', { class: 'result__meta' }, `${filename} · ${humanSize(blob.size)}`),
        button('Download', { primary: true, onclick: () => downloadBlob(blob, filename) }),
      );
    },
    clear() { node.hidden = true; node.innerHTML = ''; },
  };
}

/* Generic "drop one image → set options → run → preview+download" scaffold.
 * opts: { accept?, label?, fields:[{label,control,hint}], action, run(img,status)->{blob,name} }
 * `run` reads control values from closure. Returns nothing (shows result). */
import { dropzone, field, statusLine } from './util.js';
export function imagePipeline(mount, opts) {
  let img = null, fileName = 'image';
  const status = statusLine();
  const out = resultArea();
  const info = el('div', { class: 'file-list' });
  const zone = dropzone({
    accept: opts.accept || 'image/*', label: opts.label || 'Drop an image or click to choose',
    onFiles: async (fs) => {
      fileName = stripExt(fs[0].name); status.clear(); out.clear();
      img = await decode(fs[0]);
      info.innerHTML = '';
      info.append(el('div', { class: 'file-row' }, [el('span', { class: 'file-row__name' }, fs[0].name), el('span', { class: 'file-row__meta' }, `${img.width}×${img.height} · ${humanSize(fs[0].size)}`)]));
      if (opts.onLoad) opts.onLoad(img);
    },
  });
  async function go() {
    if (!img) { status.error('Add an image first.'); return; }
    try {
      status.clear();
      const r = await opts.run(img, status, fileName);
      if (r && r.blob) { out.show(r.blob, r.name || `${fileName}.png`); status.set('Done.'); }
    } catch (e) { status.error(String(e.message || e)); }
  }
  mount.append(zone, info,
    opts.fields && opts.fields.length ? el('div', { class: 'controls' }, opts.fields.map((f) => field(f.label, f.control, f.hint))) : '',
    el('div', { class: 'actions' }, [button(opts.action || 'Process', { primary: true, onclick: go })]),
    status.node, out.node);
  return { getImg: () => img };
}

export { stripExt, downloadBlob, el, button, humanSize };
