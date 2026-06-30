/* ░░░ img-adjust.js — live-preview filters & adjustments ░░░ */
import { el, dropzone, field, button, select, statusLine, downloadBlob, stripExt } from './util.js';
import { decode, canvas, encode } from './img-core.js';

function adjustTool(mount) {
  let img = null, name = 'image';
  const status = statusLine();
  const preview = el('canvas', { class: 'adjust-canvas' });
  const fmt = select([{ value: 'jpeg', label: 'JPEG' }, { value: 'png', label: 'PNG' }, { value: 'webp', label: 'WebP' }], 'jpeg');

  const sliders = {};
  const mk = (key, label, min, max, val, hint) => {
    const r = el('input', { type: 'range', min: String(min), max: String(max), value: String(val), class: 'range' });
    const out = el('span', { class: 'ctl__hint' }, String(val));
    r.addEventListener('input', () => { out.textContent = r.value; schedule(); });
    sliders[key] = r;
    return field(label, el('span', { class: 'range-wrap' }, [r, out]), hint);
  };
  const toggles = {};
  const mkT = (key, label) => { const c = el('input', { type: 'checkbox' }); c.addEventListener('change', schedule); toggles[key] = c; return field(label, c); };
  const tint = el('input', { type: 'color', value: '#ff8800', class: 'inp inp--color' });
  tint.addEventListener('input', schedule);

  function buildPipeline(source, sampleScale) {
    const w = Math.max(1, Math.round(source.width * sampleScale));
    const h = Math.max(1, Math.round(source.height * sampleScale));
    const c = canvas(w, h), ctx = c.getContext('2d');
    const v = (k) => +sliders[k].value;
    ctx.filter = [
      `brightness(${100 + v('brightness')}%)`,
      `contrast(${100 + v('contrast')}%)`,
      `saturate(${toggles.grayscale.checked ? 0 : 100 + v('saturation')}%)`,
      `hue-rotate(${v('hue')}deg)`,
      v('blur') ? `blur(${v('blur') * sampleScale}px)` : '',
      toggles.sepia.checked ? 'sepia(100%)' : '',
      toggles.invert.checked ? 'invert(100%)' : '',
    ].filter(Boolean).join(' ');
    ctx.drawImage(source, 0, 0, w, h);
    ctx.filter = 'none';

    const expo = Math.pow(2, v('exposure') / 100);
    const gamma = v('gamma') / 100;
    const post = v('posterize');
    const thr = toggles.bw.checked ? v('threshold') : -1;
    const tStr = v('tintStrength') / 100;
    const tc = hexRgb(tint.value);
    if (expo !== 1 || gamma !== 1 || post < 32 || thr >= 0 || tStr > 0) {
      const id = ctx.getImageData(0, 0, w, h), d = id.data;
      const step = post < 32 ? 255 / (post - 1) : 0;
      for (let i = 0; i < d.length; i += 4) {
        for (let k = 0; k < 3; k++) {
          let x = d[i + k] / 255;
          x *= expo;
          if (gamma !== 1) x = Math.pow(x, 1 / gamma);
          let val = Math.min(255, Math.max(0, x * 255));
          if (step) val = Math.round(val / step) * step;
          if (tStr > 0) val = val * (1 - tStr) + tc[k] * tStr * (val / 255 + 0.3);
          d[i + k] = val;
        }
        if (thr >= 0) { const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; const b = g >= thr ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = b; }
      }
      ctx.putImageData(id, 0, 0);
    }

    // vignette
    const vig = v('vignette');
    if (vig > 0) { const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${vig / 100})`); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
    // noise
    const nz = v('noise');
    if (nz > 0) { const id = ctx.getImageData(0, 0, w, h), d = id.data, amt = nz * 1.2; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; } ctx.putImageData(id, 0, 0); }
    return c;
  }

  let raf = 0;
  function schedule() { if (!img) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(renderPreview); }
  function renderPreview() {
    const maxW = Math.min(720, mount.clientWidth - 8 || 720);
    const s = Math.min(1, maxW / img.width);
    const c = buildPipeline(img, s);
    preview.width = c.width; preview.height = c.height;
    preview.getContext('2d').drawImage(c, 0, 0);
  }
  function reset() { Object.values(sliders).forEach((r) => { r.value = r.dataset.def; r.dispatchEvent(new Event('input')); }); Object.values(toggles).forEach((c) => { c.checked = false; }); schedule(); }

  const zone = dropzone({ accept: 'image/*', label: 'Drop an image to adjust', onFiles: async (fs) => { img = await decode(fs[0]); name = stripExt(fs[0].name); status.clear(); schedule(); } });

  async function save() {
    if (!img) { status.error('Add an image.'); return; }
    status.set('Rendering full resolution…');
    const c = buildPipeline(img, 1);
    downloadBlob(await encode(c, fmt.value, 0.92), `${name}-edited.${fmt.value === 'jpeg' ? 'jpg' : fmt.value}`);
    status.set('Saved.');
  }

  const controls = el('div', { class: 'controls' }, [
    mk('brightness', 'Brightness', -100, 100, 0), mk('contrast', 'Contrast', -100, 100, 0),
    mk('saturation', 'Saturation', -100, 100, 0), mk('exposure', 'Exposure', -100, 100, 0),
    mk('gamma', 'Gamma', 20, 300, 100), mk('hue', 'Hue rotate', 0, 360, 0),
    mk('blur', 'Blur', 0, 20, 0), mk('vignette', 'Vignette', 0, 100, 0),
    mk('noise', 'Noise', 0, 100, 0), mk('posterize', 'Posterize', 2, 32, 32, '32 = off'),
    mk('threshold', 'B&W threshold', 0, 255, 128), mk('tintStrength', 'Tint strength', 0, 100, 0),
    field('Tint colour', tint), mkT('grayscale', 'Grayscale'), mkT('sepia', 'Sepia'),
    mkT('invert', 'Invert'), mkT('bw', 'Black & white'), field('Format', fmt),
  ]);
  Object.values(sliders).forEach((r) => { r.dataset.def = r.value; });

  mount.append(zone, preview, controls,
    el('div', { class: 'actions' }, [button('Download', { primary: true, onclick: save }), button('Reset', { onclick: reset })]),
    status.node);
}

function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

export default { group: 'Adjust', tools: [{ id: 'adjust', label: 'Adjust · Filters', desc: 'Brightness, contrast, colour, blur, vignette, B&W, tint and more — live.', render: adjustTool }] };
