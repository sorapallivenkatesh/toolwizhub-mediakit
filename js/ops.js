/* ░░░ ops.js — typed pipeline operations ░░░
 * Each op declares input/output stream types and an async apply().
 * Image transforms work on a canvas (lossless between steps); the final encode
 * (format + quality = compress/convert) happens in the Output stage.
 *
 * Stream shapes:
 *   image → { kind:'image', canvas, name }
 *   video → { kind:'video', blob, ext, name }
 */
import { decode, canvas, encode, extFor } from './img-core.js';
import { getFF, runFF, extOf } from './ffcore.js';

const ctxOf = (c) => c.getContext('2d');
function copy(src, w = src.width, h = src.height) { const c = canvas(w, h); ctxOf(c).drawImage(src, 0, 0, w, h); return c; }

export async function fileToStream(file) {
  const img = await decode(file);
  return { kind: 'image', canvas: copy(img, img.width, img.height), name: file.name.replace(/\.[^.]+$/, '') };
}

/* ── Image transforms (image → image) ──────────────────────── */
function opResize(s, p) {
  const longest = +p.longest;
  if (!longest) return s;
  const cv = s.canvas, scale = longest / Math.max(cv.width, cv.height);
  return { ...s, canvas: copy(cv, Math.round(cv.width * scale), Math.round(cv.height * scale)) };
}
function opRotate(s, p) {
  const deg = +p.deg, cv = s.canvas, swap = deg === 90 || deg === 270;
  const c = canvas(swap ? cv.height : cv.width, swap ? cv.width : cv.height), ctx = ctxOf(c);
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate(deg * Math.PI / 180); ctx.drawImage(cv, -cv.width / 2, -cv.height / 2);
  return { ...s, canvas: c };
}
function opFlip(s, p) {
  const cv = s.canvas, c = canvas(cv.width, cv.height), ctx = ctxOf(c);
  const fh = p.dir === 'h' || p.dir === 'both', fv = p.dir === 'v' || p.dir === 'both';
  ctx.translate(fh ? cv.width : 0, fv ? cv.height : 0); ctx.scale(fh ? -1 : 1, fv ? -1 : 1); ctx.drawImage(cv, 0, 0);
  return { ...s, canvas: c };
}
function opFilter(s, p) {
  if (!p.filter || p.filter === 'none') return s;
  const cv = s.canvas, c = canvas(cv.width, cv.height), ctx = ctxOf(c);
  ctx.filter = { grayscale: 'grayscale(100%)', sepia: 'sepia(100%)', invert: 'invert(100%)', blur: 'blur(3px)' }[p.filter] || 'none';
  ctx.drawImage(cv, 0, 0);
  return { ...s, canvas: c };
}
function opCrop(s, p) {
  const ar = +p.aspect; if (!ar) return s;
  const cv = s.canvas; let w = cv.width, h = Math.round(w / ar);
  if (h > cv.height) { h = cv.height; w = Math.round(h * ar); }
  const c = canvas(w, h); ctxOf(c).drawImage(cv, (cv.width - w) / 2, (cv.height - h) / 2, w, h, 0, 0, w, h);
  return { ...s, canvas: c };
}
function opWatermark(s, p) {
  const cv = s.canvas, c = copy(cv), ctx = ctxOf(c);
  if (!p.text) return s;
  const fs = Math.round(cv.width * (+p.size || 6) / 100);
  ctx.globalAlpha = (+p.opacity || 60) / 100; ctx.fillStyle = p.color || '#ffffff'; ctx.textBaseline = 'bottom';
  ctx.font = `600 ${fs}px Inter, sans-serif`;
  const m = Math.round(cv.width * 0.02), tw = ctx.measureText(p.text).width;
  const pos = { br: [cv.width - tw - m, cv.height - m], bl: [m, cv.height - m], tr: [cv.width - tw - m, fs + m], tl: [m, fs + m], c: [(cv.width - tw) / 2, cv.height / 2] }[p.position || 'br'];
  ctx.fillText(p.text, pos[0], pos[1]); ctx.globalAlpha = 1;
  return { ...s, canvas: c };
}
function opBorder(s, p) {
  const cv = s.canvas, b = +p.border || 0, pad = +p.pad || 0, t = b + pad;
  const c = canvas(cv.width + 2 * t, cv.height + 2 * t), ctx = ctxOf(c);
  ctx.fillStyle = p.borderColor || '#111317'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = p.matColor || '#ffffff'; ctx.fillRect(b, b, c.width - 2 * b, c.height - 2 * b);
  ctx.drawImage(cv, t, t);
  return { ...s, canvas: c };
}

/* ── Cross-media: image + audio → video ────────────────────── */
async function opAddAudio(s, p, status) {
  if (!p.audio) throw new Error('Choose an audio file for the "Add audio" step.');
  const png = await encode(s.canvas, 'png');
  const aud = 'aud.' + extOf(p.audio.name);
  const blob = await runFF(
    [{ vname: 'img.png', blob: png }, { vname: aud, file: p.audio }],
    ['-loop', '1', '-i', 'img.png', '-i', aud, '-c:v', 'libx264', '-tune', 'stillimage',
      '-c:a', 'aac', '-b:a', '192k', '-pix_fmt', 'yuv420p',
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-shortest', 'out.mp4'],
    'out.mp4', status,
  );
  return { kind: 'video', blob, ext: 'mp4', name: s.name };
}

/* ── Registry ──────────────────────────────────────────────── */
const POS = [{ value: 'br', label: 'Bottom-right' }, { value: 'bl', label: 'Bottom-left' }, { value: 'tr', label: 'Top-right' }, { value: 'tl', label: 'Top-left' }, { value: 'c', label: 'Centre' }];

export const OPS = [
  { id: 'resize', label: 'Resize', icon: '⤢', in: 'image', out: 'image',
    params: [{ key: 'longest', type: 'number', label: 'Longest side (px)', placeholder: 'e.g. 1600', default: 1600 }], apply: opResize },
  { id: 'crop', label: 'Crop (aspect)', icon: '▦', in: 'image', out: 'image',
    params: [{ key: 'aspect', type: 'select', label: 'Aspect', default: '1', options: [{ value: '1', label: '1:1' }, { value: '1.7778', label: '16:9' }, { value: '1.3333', label: '4:3' }, { value: '0.8', label: '4:5' }, { value: '0.5625', label: '9:16' }] }], apply: opCrop },
  { id: 'rotate', label: 'Rotate', icon: '↻', in: 'image', out: 'image',
    params: [{ key: 'deg', type: 'select', label: 'Degrees', default: '90', options: [{ value: '90', label: '90°' }, { value: '180', label: '180°' }, { value: '270', label: '270°' }] }], apply: opRotate },
  { id: 'flip', label: 'Flip', icon: '⇋', in: 'image', out: 'image',
    params: [{ key: 'dir', type: 'select', label: 'Direction', default: 'h', options: [{ value: 'h', label: 'Horizontal' }, { value: 'v', label: 'Vertical' }, { value: 'both', label: 'Both' }] }], apply: opFlip },
  { id: 'filter', label: 'Filter', icon: '✨', in: 'image', out: 'image',
    params: [{ key: 'filter', type: 'select', label: 'Effect', default: 'grayscale', options: [{ value: 'grayscale', label: 'Grayscale' }, { value: 'sepia', label: 'Sepia' }, { value: 'invert', label: 'Invert' }, { value: 'blur', label: 'Blur' }] }], apply: opFilter },
  { id: 'watermark', label: 'Watermark', icon: '©', in: 'image', out: 'image',
    params: [
      { key: 'text', type: 'text', label: 'Text', default: '© ToolWizHub' },
      { key: 'size', type: 'number', label: 'Size %', default: 6 },
      { key: 'opacity', type: 'number', label: 'Opacity %', default: 60 },
      { key: 'color', type: 'color', label: 'Colour', default: '#ffffff' },
      { key: 'position', type: 'select', label: 'Position', default: 'br', options: POS },
    ], apply: opWatermark },
  { id: 'border', label: 'Border', icon: '▢', in: 'image', out: 'image',
    params: [
      { key: 'pad', type: 'number', label: 'Padding', default: 0 },
      { key: 'matColor', type: 'color', label: 'Mat', default: '#ffffff' },
      { key: 'border', type: 'number', label: 'Border', default: 16 },
      { key: 'borderColor', type: 'color', label: 'Border colour', default: '#111317' },
    ], apply: opBorder },
  { id: 'addaudio', label: 'Add audio → video', icon: '🎵', in: 'image', out: 'video', heavy: true,
    params: [{ key: 'audio', type: 'audiofile', label: 'Audio file' }], apply: opAddAudio },
];

export const getOp = (id) => OPS.find((o) => o.id === id);
export const opsFor = (type) => OPS.filter((o) => o.in === type);
export const defaultsFor = (op) => Object.fromEntries(op.params.map((f) => [f.key, f.default ?? '']));

/** Final encode of a stream → { blob, name }. */
export async function encodeOutput(stream, fmt, quality) {
  if (stream.kind === 'video') return { blob: stream.blob, name: `${stream.name}.${stream.ext}` };
  const blob = await encode(stream.canvas, fmt, quality);
  return { blob, name: `${stream.name}.${extFor(fmt)}` };
}

/** Thumbnail data-URL for a stream (for per-step previews). */
export function thumb(stream) {
  if (stream.kind === 'image') return stream.canvas.toDataURL('image/jpeg', 0.6);
  return null; // video previews handled via blob URL in the UI
}
