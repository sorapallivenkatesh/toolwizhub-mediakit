/* ░░░ img-format.js — base64 · SVG→PNG · HEIC · vectorize · PDF · GIF frames ░░░ */
import { el, dropzone, field, button, select, statusLine, downloadBlob, stripExt, loadScript } from './util.js';
import { decode, canvas, encode, resultArea } from './img-core.js';

const num = (v, a = {}) => el('input', { class: 'inp', type: 'number', value: String(v), ...a });

/* ── Base64 ↔ image ────────────────────────────────────────── */
function base64Tool(mount) {
  const status = statusLine(), out = resultArea();
  const ta = el('textarea', { class: 'inp ta', rows: '5', placeholder: 'data:image/...;base64,…  (paste to decode)' });
  const zone = dropzone({ accept: 'image/*', label: 'Drop an image to get its Base64 / data-URI', onFiles: (fs) => {
    const r = new FileReader(); r.onload = () => { ta.value = r.result; status.set(`${(r.result.length / 1024).toFixed(1)} KB data-URI — copy below.`); }; r.readAsDataURL(fs[0]);
  } });
  const decodeBtn = button('Decode to image', { primary: true, onclick: () => {
    const v = ta.value.trim(); if (!v) { status.error('Paste a data-URI or base64 string.'); return; }
    try { const uri = v.startsWith('data:') ? v : 'data:image/png;base64,' + v; fetch(uri).then((r) => r.blob()).then((b) => out.show(b, 'decoded.' + (b.type.split('/')[1] || 'png'))); status.clear(); }
    catch (e) { status.error('Invalid base64.'); }
  } });
  const copyBtn = button('Copy', { onclick: () => { navigator.clipboard.writeText(ta.value); status.set('Copied.'); } });
  mount.append(zone, el('div', { class: 'controls' }, [field('Base64 / data-URI', ta)]), el('div', { class: 'actions' }, [decodeBtn, copyBtn]), status.node, out.node);
}

/* ── SVG → PNG ─────────────────────────────────────────────── */
function svgRasterTool(mount) {
  let file = null; const status = statusLine(), out = resultArea();
  const scale = num(2, { min: '0.1', step: '0.1' });
  const fmt = select([{ value: 'png', label: 'PNG' }, { value: 'jpeg', label: 'JPEG' }, { value: 'webp', label: 'WebP' }], 'png');
  const zone = dropzone({ accept: 'image/svg+xml,.svg', label: 'Drop an SVG to rasterize', onFiles: (fs) => { file = fs[0]; status.clear(); out.clear(); } });
  async function run() {
    if (!file) { status.error('Add an SVG.'); return; }
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not load SVG')); i.src = url; });
      const s = +scale.value, c = canvas((img.width || 512) * s, (img.height || 512) * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      out.show(await encode(c, fmt.value, 0.95), `${stripExt(file.name)}.${fmt.value === 'jpeg' ? 'jpg' : fmt.value}`); status.set(`Rasterized ${c.width}×${c.height}.`);
    } catch (e) { status.error(String(e.message || e)); } finally { setTimeout(() => URL.revokeObjectURL(url), 3000); }
  }
  mount.append(zone, el('div', { class: 'controls' }, [field('Scale ×', scale), field('Format', fmt)]), el('div', { class: 'actions' }, [button('Rasterize', { primary: true, onclick: run })]), status.node, out.node);
}

/* ── HEIC → JPG/PNG ────────────────────────────────────────── */
function heicTool(mount) {
  let files = []; const status = statusLine(), out = resultArea(), listEl = el('div', { class: 'file-list' });
  const fmt = select([{ value: 'image/jpeg', label: 'JPEG' }, { value: 'image/png', label: 'PNG' }], 'image/jpeg');
  const zone = dropzone({ accept: '.heic,.heif,image/heic,image/heif', multiple: true, label: 'Drop HEIC/HEIF photos (iPhone)', onFiles: (fs) => { files = fs; listEl.innerHTML = ''; fs.forEach((f) => listEl.append(el('div', { class: 'file-row' }, [el('span', { class: 'file-row__name' }, f.name)]))); status.clear(); out.clear(); } });
  async function run() {
    if (!files.length) { status.error('Add HEIC files.'); return; }
    status.set('Loading HEIC decoder…'); await loadScript('lib/heic2any.min.js'); out.clear();
    const results = [];
    for (let i = 0; i < files.length; i++) {
      status.set(`Converting ${i + 1}/${files.length}…`); status.progress(i / files.length);
      try { const blob = await window.heic2any({ blob: files[i], toType: fmt.value, quality: 0.9 }); results.push({ blob: Array.isArray(blob) ? blob[0] : blob, name: `${stripExt(files[i].name)}.${fmt.value === 'image/png' ? 'png' : 'jpg'}` }); }
      catch (e) { status.error('Failed on ' + files[i].name + ': ' + (e.message || e)); return; }
    }
    status.progress(null); status.set(`Done — ${results.length} file(s). Preview below.`);
    if (results.length === 1) out.show(results[0].blob, results[0].name); else out.showMany(results);
  }
  mount.append(zone, listEl, el('div', { class: 'controls' }, [field('Output', fmt)]), el('div', { class: 'actions' }, [button('Convert', { primary: true, onclick: run })]), status.node, out.node);
}

/* ── Raster → SVG (vectorize) ──────────────────────────────── */
function vectorizeTool(mount) {
  let img = null, name = 'image'; const status = statusLine(), out = resultArea();
  const detail = select([{ value: '8', label: 'Low detail' }, { value: '16', label: 'Medium' }, { value: '32', label: 'High' }], '16');
  const zone = dropzone({ accept: 'image/*', label: 'Drop an image to trace into SVG', onFiles: async (fs) => { img = await decode(fs[0]); name = stripExt(fs[0].name); status.clear(); out.clear(); } });
  async function run() {
    if (!img) { status.error('Add an image.'); return; }
    status.set('Loading tracer…'); await loadScript('lib/imagetracer.min.js');
    const c = canvas(Math.min(img.width, 1000), Math.min(img.width, 1000) * img.height / img.width);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const id = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    status.set('Tracing…');
    const svg = window.ImageTracer.imagedataToSVG(id, { numberofcolors: +detail.value, ltres: 1, qtres: 1, pathomit: 8 });
    out.show(new Blob([svg], { type: 'image/svg+xml' }), `${name}.svg`); status.set('Traced to SVG.');
  }
  mount.append(zone, el('div', { class: 'controls' }, [field('Detail', detail)]), el('div', { class: 'actions' }, [button('Vectorize', { primary: true, onclick: run })]), status.node, out.node);
}

/* ── Image → PDF ───────────────────────────────────────────── */
function toPdfTool(mount) {
  let imgs = []; const status = statusLine(), out = resultArea(), listEl = el('div', { class: 'file-list' });
  const fit = select([{ value: 'page', label: 'One image per page' }, { value: 'a4', label: 'Fit to A4' }], 'page');
  const zone = dropzone({ accept: 'image/*', multiple: true, label: 'Drop images to combine into a PDF', onFiles: async (fs) => { for (const f of fs) imgs.push({ img: await decode(f), file: f }); listEl.innerHTML = ''; imgs.forEach((o, i) => listEl.append(el('div', { class: 'file-row' }, [el('span', { class: 'file-row__name' }, `${i + 1}. ${o.file.name}`)]))); status.clear(); } });
  async function run() {
    if (!imgs.length) { status.error('Add images.'); return; }
    status.set('Loading PDF engine…'); await loadScript('lib/jspdf.umd.min.js');
    const { jsPDF } = window.jspdf;
    let pdf;
    imgs.forEach((o, i) => {
      const c = canvas(o.img.width, o.img.height); c.getContext('2d').drawImage(o.img, 0, 0);
      const data = c.toDataURL('image/jpeg', 0.92);
      if (fit.value === 'a4') {
        if (!pdf) pdf = new jsPDF(); else pdf.addPage();
        const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight();
        const s = Math.min(pw / o.img.width, ph / o.img.height); const w = o.img.width * s, h = o.img.height * s;
        pdf.addImage(data, 'JPEG', (pw - w) / 2, (ph - h) / 2, w, h);
      } else {
        const orient = o.img.width >= o.img.height ? 'l' : 'p';
        if (!pdf) pdf = new jsPDF({ orientation: orient, unit: 'px', format: [o.img.width, o.img.height] });
        else pdf.addPage([o.img.width, o.img.height], orient);
        pdf.addImage(data, 'JPEG', 0, 0, o.img.width, o.img.height);
      }
    });
    out.show(pdf.output('blob'), 'images.pdf'); status.set(`PDF with ${imgs.length} page(s).`);
  }
  mount.append(zone, listEl, el('div', { class: 'controls' }, [field('Layout', fit)]), el('div', { class: 'actions' }, [button('Make PDF', { primary: true, onclick: run }), button('Clear', { onclick: () => { imgs = []; listEl.innerHTML = ''; out.clear(); } })]), status.node, out.node);
}

/* ── PDF → images ──────────────────────────────────────────── */
function fromPdfTool(mount) {
  let file = null; const status = statusLine(), out = resultArea();
  const scale = num(2, { min: '0.5', step: '0.5' });
  const zone = dropzone({ accept: 'application/pdf,.pdf', label: 'Drop a PDF to export pages as PNG', onFiles: (fs) => { file = fs[0]; status.clear(); out.clear(); } });
  async function run() {
    if (!file) { status.error('Add a PDF.'); return; }
    status.set('Loading PDF engine…'); await loadScript('lib/pdf.min.js'); out.clear();
    const pdfjs = window.pdfjsLib; pdfjs.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const results = [];
    for (let p = 1; p <= doc.numPages; p++) {
      status.set(`Rendering page ${p}/${doc.numPages}…`); status.progress((p - 1) / doc.numPages);
      const page = await doc.getPage(p); const vp = page.getViewport({ scale: +scale.value });
      const c = canvas(vp.width, vp.height); await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      results.push({ blob: await encode(c, 'png'), name: `${stripExt(file.name)}-p${p}.png` });
    }
    status.progress(null); status.set(`Exported ${results.length} page(s). Preview below.`);
    if (results.length === 1) out.show(results[0].blob, results[0].name); else out.showMany(results);
  }
  mount.append(zone, el('div', { class: 'controls' }, [field('Scale ×', scale)]), el('div', { class: 'actions' }, [button('Export pages', { primary: true, onclick: run })]), status.node, out.node);
}

/* ── Animated GIF → frames ─────────────────────────────────── */
function gifFramesTool(mount) {
  let file = null; const status = statusLine(), out = resultArea();
  const zone = dropzone({ accept: 'image/gif,.gif', label: 'Drop an animated GIF to split into frames', onFiles: (fs) => { file = fs[0]; status.clear(); out.clear(); } });
  async function run() {
    if (!file) { status.error('Add a GIF.'); return; }
    if (!('ImageDecoder' in window)) { status.error('Your browser lacks ImageDecoder; try Chrome/Edge.'); return; }
    out.clear();
    const dec = new window.ImageDecoder({ data: await file.arrayBuffer(), type: 'image/gif' });
    await dec.tracks.ready;
    const n = dec.tracks.selectedTrack.frameCount || 1;
    const results = [];
    for (let i = 0; i < n; i++) {
      status.set(`Frame ${i + 1}/${n}…`); status.progress(i / n);
      const { image } = await dec.decode({ frameIndex: i });
      const c = canvas(image.displayWidth, image.displayHeight); c.getContext('2d').drawImage(image, 0, 0);
      results.push({ blob: await encode(c, 'png'), name: `${stripExt(file.name)}-frame${String(i + 1).padStart(3, '0')}.png` });
      image.close();
    }
    status.progress(null); status.set(`Split into ${n} frame(s). Preview below.`);
    if (results.length === 1) out.show(results[0].blob, results[0].name); else out.showMany(results);
  }
  mount.append(zone, el('div', { class: 'actions' }, [button('Split frames', { primary: true, onclick: run })]), status.node, out.node);
}

/* ── Frames → animated GIF ─────────────────────────────────── */
function framesToGifTool(mount) {
  let imgs = []; const status = statusLine(), out = resultArea(), listEl = el('div', { class: 'file-list' });
  const delay = num(120, { min: '20' });
  const width = num(480, { min: '16' });
  const zone = dropzone({ accept: 'image/*', multiple: true, label: 'Drop frames (in order) to build a GIF', onFiles: async (fs) => { for (const f of fs) imgs.push(await decode(f)); listEl.innerHTML = ''; imgs.forEach((_, i) => listEl.append(el('div', { class: 'file-row' }, [el('span', { class: 'file-row__name' }, `Frame ${i + 1}`)]))); status.clear(); } });
  async function run() {
    if (imgs.length < 2) { status.error('Add at least two frames.'); return; }
    status.set('Encoding GIF…');
    const { GIFEncoder, quantize, applyPalette } = await import('../lib/gifenc.esm.js');
    const w = +width.value, h = Math.round(w * imgs[0].height / imgs[0].width);
    const gif = GIFEncoder(); const c = canvas(w, h), ctx = c.getContext('2d');
    for (let i = 0; i < imgs.length; i++) {
      status.progress(i / imgs.length);
      ctx.clearRect(0, 0, w, h); ctx.drawImage(imgs[i], 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      const palette = quantize(data, 256); const index = applyPalette(data, palette);
      gif.writeFrame(index, w, h, { palette, delay: +delay.value });
    }
    gif.finish(); status.progress(null);
    out.show(new Blob([gif.bytes()], { type: 'image/gif' }), 'animation.gif'); status.set(`GIF with ${imgs.length} frames.`);
  }
  mount.append(zone, listEl, el('div', { class: 'controls' }, [field('Frame delay (ms)', delay), field('Width (px)', width)]), el('div', { class: 'actions' }, [button('Build GIF', { primary: true, onclick: run }), button('Clear', { onclick: () => { imgs = []; listEl.innerHTML = ''; out.clear(); } })]), status.node, out.node);
}

export default {
  group: 'Format',
  tools: [
    { id: 'base64', label: 'Base64 ↔ Image', desc: 'Image to data-URI and back.', render: base64Tool },
    { id: 'svg2png', label: 'SVG → PNG', desc: 'Rasterize an SVG at any scale.', render: svgRasterTool },
    { id: 'heic', label: 'HEIC → JPG/PNG', desc: 'Convert iPhone photos.', render: heicTool },
    { id: 'vectorize', label: 'Image → SVG', desc: 'Trace a raster image to vector.', render: vectorizeTool },
    { id: 'topdf', label: 'Images → PDF', desc: 'Combine images into a PDF.', render: toPdfTool },
    { id: 'frompdf', label: 'PDF → Images', desc: 'Export PDF pages as PNG.', render: fromPdfTool },
    { id: 'gifsplit', label: 'GIF → Frames', desc: 'Split an animated GIF.', render: gifFramesTool },
    { id: 'gifmake', label: 'Frames → GIF', desc: 'Build an animated GIF.', render: framesToGifTool },
  ],
};
