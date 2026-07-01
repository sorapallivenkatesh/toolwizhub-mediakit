/* ░░░ pipeline.js — drag-and-drop media workflow builder ░░░
 * Chain operations: image transforms (lossless between steps) and the
 * cross-media "Add audio → video" step. Final encode (format + quality) is the
 * Output stage. Reorder by drag or ▲▼. 100% local.
 */
import { el, dropzone, button, select, statusLine, humanSize, resultArea } from './util.js';
import { OPS, getOp, opsFor, defaultsFor, fileToStream, encodeOutput, thumb } from './ops.js';

const PRESETS = [
  { name: 'Web-optimize', steps: [['resize', { longest: 1600 }]], out: { fmt: 'webp', q: 80 } },
  { name: 'Square thumbnail', steps: [['crop', { aspect: '1' }], ['resize', { longest: 400 }]], out: { fmt: 'jpeg', q: 72 } },
  { name: 'Grayscale + frame', steps: [['filter', { filter: 'grayscale' }], ['border', { border: 18, borderColor: '#111317', matColor: '#ffffff' }]], out: { fmt: 'jpeg', q: 88 } },
  { name: 'Photo + music → video', steps: [['addaudio', {}]], out: { fmt: 'jpeg', q: 90 } },
  // ── Longer chains ──
  { name: 'Vintage postcard', steps: [['filter', { filter: 'sepia' }], ['border', { pad: 8, matColor: '#f5ecd9', border: 20, borderColor: '#3a2f1b' }], ['resize', { longest: 1200 }]], out: { fmt: 'jpeg', q: 82 } },
  { name: 'Social square + watermark', steps: [['crop', { aspect: '1' }], ['resize', { longest: 1080 }], ['watermark', { text: '@toolwizhub', size: 4, opacity: 70, position: 'br' }]], out: { fmt: 'jpeg', q: 85 } },
  { name: 'Studio finish', steps: [['filter', { filter: 'grayscale' }], ['border', { pad: 0, matColor: '#ffffff', border: 14, borderColor: '#111317' }], ['watermark', { text: '© ToolWizHub', size: 5, opacity: 60, position: 'br' }], ['resize', { longest: 1400 }]], out: { fmt: 'jpeg', q: 88 } },
  { name: 'Rotate · frame · compress', steps: [['rotate', { deg: '90' }], ['border', { pad: 6, matColor: '#0d0e18', border: 10, borderColor: '#22d3ee' }], ['resize', { longest: 1000 }]], out: { fmt: 'jpeg', q: 75 } },
  { name: 'Story 9:16 + music → video', steps: [['crop', { aspect: '0.5625' }], ['resize', { longest: 1280 }], ['watermark', { text: '@toolwizhub', size: 4, opacity: 65, position: 'bl' }], ['addaudio', {}]], out: { fmt: 'jpeg', q: 90 } },
  { name: 'Thumbnail (16:9) + mark', steps: [['crop', { aspect: '1.7778' }], ['resize', { longest: 640 }], ['watermark', { text: 'PREVIEW', size: 7, opacity: 45, position: 'c' }]], out: { fmt: 'webp', q: 78 } },
];

export function renderPipeline(mount) {
  const state = { input: null, steps: [], outFmt: 'jpeg', outQuality: 85, ran: null };
  const status = statusLine();
  const out = resultArea();
  const chain = el('div', { class: 'pl-chain' });

  /* type walk for validation + add-step menu */
  function walk() {
    let t = 'image'; const info = [];
    for (const st of state.steps) { const op = getOp(st.op); const valid = op.in === t; info.push({ valid, inType: t }); if (valid) t = op.out; }
    return { info, endType: t };
  }

  function paramControl(f, st) {
    const val = st.params[f.key];
    const onlbl = (e) => { st.params[f.key] = e.target.value; markStale(); };
    if (f.type === 'select') { const s = select(f.options, String(val)); s.addEventListener('change', () => { st.params[f.key] = s.value; markStale(); }); return s; }
    if (f.type === 'audiofile') {
      const inp = el('input', { type: 'file', accept: 'audio/*', class: 'inp' });
      inp.addEventListener('change', () => { if (inp.files[0]) { st.params[f.key] = inp.files[0]; markStale(); } });
      return inp;
    }
    const type = f.type === 'color' ? 'color' : f.type === 'text' ? 'text' : 'number';
    const inp = el('input', { class: 'inp' + (f.type === 'color' ? ' inp--color' : ''), type, value: val == null ? '' : val, placeholder: f.placeholder || '' });
    inp.addEventListener('input', onlbl);
    return inp;
  }

  const markStale = () => { if (state.ran) { state.ran = null; out.clear(); status.set('Edited — press Run to update.'); renderChain(); } };

  function move(i, d) { const j = i + d; if (j < 0 || j >= state.steps.length) return; const a = state.steps; [a[i], a[j]] = [a[j], a[i]]; state.ran = null; out.clear(); renderChain(); }
  function removeStep(i) { state.steps.splice(i, 1); state.ran = null; out.clear(); renderChain(); }

  function addMenu(anchor) {
    const { endType } = walk();
    const avail = opsFor(endType);
    const menu = el('div', { class: 'pl-add-menu' });
    if (!avail.length) { menu.append(el('div', { class: 'pl-add-empty' }, 'Output is video — no further steps.')); }
    avail.forEach((op) => menu.append(el('button', { type: 'button', class: 'pl-add-opt', onclick: () => { state.steps.push({ op: op.id, params: defaultsFor(op) }); state.ran = null; out.clear(); menu.remove(); renderChain(); } }, [el('span', { class: 'pl-add-opt__ic' }, op.icon), op.label])));
    anchor.replaceChildren(menu);
    setTimeout(() => document.addEventListener('click', function h(e) { if (!menu.contains(e.target)) { anchor.replaceChildren(); document.removeEventListener('click', h); } }), 0);
  }

  let dragIdx = -1;
  function renderChain() {
    chain.innerHTML = '';
    const { info, endType } = walk();
    // input node
    chain.append(el('div', { class: 'pl-node pl-node--io' }, [el('span', { class: 'pl-node__type t-image' }, 'IMAGE'), 'Input']));

    state.steps.forEach((st, i) => {
      const op = getOp(st.op);
      const card = el('div', { class: 'pl-step' + (info[i] && !info[i].valid ? ' is-invalid' : ''), draggable: 'true', 'data-i': i });
      card.addEventListener('dragstart', (e) => { dragIdx = i; card.classList.add('is-drag'); e.dataTransfer.effectAllowed = 'move'; });
      card.addEventListener('dragend', () => { dragIdx = -1; card.classList.remove('is-drag'); document.querySelectorAll('.pl-step').forEach((s) => s.classList.remove('is-over')); });
      card.addEventListener('dragover', (e) => { e.preventDefault(); card.classList.add('is-over'); });
      card.addEventListener('dragleave', () => card.classList.remove('is-over'));
      card.addEventListener('drop', (e) => { e.preventDefault(); if (dragIdx < 0 || dragIdx === i) return; const a = state.steps; const [m] = a.splice(dragIdx, 1); a.splice(i, 0, m); state.ran = null; out.clear(); renderChain(); });

      const head = el('div', { class: 'pl-step__head' }, [
        el('span', { class: 'pl-step__grip' }, '⋮⋮'),
        el('span', { class: 'pl-step__ic' }, op.icon),
        el('span', { class: 'pl-step__name' }, op.label),
        el('span', { class: 'pl-step__type ' + (op.out === 'video' ? 't-video' : 't-image') }, op.out),
        el('span', { class: 'pl-step__btns' }, [
          el('button', { type: 'button', class: 'pl-mini', title: 'Move up', onclick: () => move(i, -1) }, '▲'),
          el('button', { type: 'button', class: 'pl-mini', title: 'Move down', onclick: () => move(i, 1) }, '▼'),
          el('button', { type: 'button', class: 'pl-mini pl-mini--x', title: 'Remove', onclick: () => removeStep(i) }, '✕'),
        ]),
      ]);
      const params = el('div', { class: 'pl-step__params' }, op.params.map((f) => el('label', { class: 'pl-param' }, [el('span', {}, f.label), paramControl(f, st)])));
      card.append(head, params);
      if (info[i] && !info[i].valid) card.append(el('div', { class: 'pl-step__warn' }, `⚠ needs ${op.in} input but stream is ${info[i].inType}`));
      if (state.ran && state.ran[i]) {
        const r = state.ran[i];
        card.append(el('div', { class: 'pl-step__preview' }, [
          r.thumb ? el('img', { src: r.thumb }) : el('span', { class: 'pl-step__type t-video' }, '🎬 video'),
          el('span', { class: 'pl-step__meta' }, r.meta || ''),
        ]));
      }
      chain.append(el('div', { class: 'pl-arrow' }, '↓'), card);
    });

    // add-step
    const addHost = el('div', { class: 'pl-add-host' });
    chain.append(el('div', { class: 'pl-arrow' }, '↓'),
      el('div', { class: 'pl-add' }, [button('+ Add step', { onclick: () => addMenu(addHost) }), addHost]));

    // output node
    chain.append(el('div', { class: 'pl-arrow' }, '↓'));
    const outNode = el('div', { class: 'pl-node pl-node--out' });
    outNode.append(el('span', { class: 'pl-node__type ' + (endType === 'video' ? 't-video' : 't-image') }, endType.toUpperCase()), el('strong', {}, 'Output'));
    if (endType === 'image') {
      const fmt = select([{ value: 'jpeg', label: 'JPEG' }, { value: 'png', label: 'PNG' }, { value: 'webp', label: 'WebP' }, { value: 'avif', label: 'AVIF' }], state.outFmt);
      fmt.addEventListener('change', () => { state.outFmt = fmt.value; markStale(); });
      const q = el('input', { type: 'range', min: '10', max: '100', value: String(state.outQuality), class: 'range' });
      const qv = el('span', { class: 'ctl__hint' }, state.outQuality + '%');
      q.addEventListener('input', () => { state.outQuality = +q.value; qv.textContent = q.value + '%'; markStale(); });
      outNode.append(el('div', { class: 'pl-out-ctls' }, [
        el('label', { class: 'pl-param' }, [el('span', {}, 'Format'), fmt]),
        el('label', { class: 'pl-param' }, [el('span', {}, 'Quality (compress)'), el('span', { class: 'range-wrap' }, [q, qv])]),
      ]));
    } else {
      outNode.append(el('span', { class: 'pl-node__hint' }, 'MP4 video (H.264 + AAC)'));
    }
    chain.append(outNode);
  }

  async function run() {
    if (!state.input) { status.error('Drop an image to start the pipeline.'); return; }
    const { info, endType } = walk();
    const bad = info.findIndex((x) => !x.valid);
    if (bad >= 0) { status.error(`Step ${bad + 1} is incompatible — fix the order.`); return; }
    out.clear(); status.clear();
    try {
      let stream = await fileToStream(state.input);
      const ran = [];
      for (let i = 0; i < state.steps.length; i++) {
        const op = getOp(state.steps[i].op);
        status.set(`Step ${i + 1}/${state.steps.length}: ${op.label}…`); status.progress(state.steps.length > 1 ? i / state.steps.length : null);
        stream = await op.apply(stream, state.steps[i].params, status);
        ran.push({ thumb: thumb(stream), meta: stream.kind === 'image' ? `${stream.canvas.width}×${stream.canvas.height}` : 'video' });
      }
      status.set('Encoding output…');
      const result = await encodeOutput(stream, state.outFmt, state.outQuality / 100);
      status.progress(null); state.ran = ran; renderChain();
      out.show(result.blob, result.name);
      status.set(`Done — ${result.name} · ${humanSize(result.blob.size)}. Preview below.`);
    } catch (e) { status.progress(null); status.error(String(e.message || e)); }
  }

  function applyPreset(p) {
    state.steps = p.steps.map(([op, ov]) => ({ op, params: { ...defaultsFor(getOp(op)), ...ov } }));
    state.outFmt = p.out.fmt; state.outQuality = p.out.q; state.ran = null; out.clear(); renderChain();
  }

  const zone = dropzone({ accept: 'image/*', label: 'Drop an image to start your pipeline', onFiles: (fs) => { state.input = fs[0]; state.ran = null; out.clear(); status.set(`Loaded ${fs[0].name}. Build your chain and press Run.`); } });
  const presets = el('div', { class: 'pl-presets' }, [el('span', { class: 'pl-presets__label' }, 'Presets:'), ...PRESETS.map((p) => button(p.name, { onclick: () => applyPreset(p) }))]);

  mount.append(zone, presets, chain,
    el('div', { class: 'actions' }, [button('▶ Run pipeline', { primary: true, onclick: run })]),
    status.node, out.node);
  renderChain();
}

export default {
  id: 'pipeline', label: 'Pipeline', icon: '✨',
  tools: [{ id: 'build', label: 'Pipeline builder', desc: 'Chain tools into a workflow — drag to reorder. e.g. Resize → Watermark → Output, or Image + Audio → Video.', render: renderPipeline }],
};
