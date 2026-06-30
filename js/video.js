/* ░░░ video.js — ffmpeg.wasm video tools ░░░
 * Cut · join · convert · compress · extract-audio · to-GIF.
 * FFmpeg core (~32 MB) is fetched once on first use; your video never leaves
 * the browser. Single-thread build — no special host headers required.
 */

import { el, dropzone, field, button, select, statusLine, humanSize, downloadBlob, stripExt, loadScript, resultArea } from './util.js';

// ffmpeg.wasm 0.11 — local single-thread core (no COOP/COEP, fully offline).
let ff = null, loading = null, curStatus = null;

async function getFF(status) {
  curStatus = status;
  if (ff) return ff;
  if (!loading) {
    loading = (async () => {
      status.set('Loading FFmpeg (~24 MB, one time)…');
      await loadScript('lib/ffmpeg.min.js');
      const { createFFmpeg } = window.FFmpeg;
      const inst = createFFmpeg({
        corePath: new URL('lib/ffmpeg-core/ffmpeg-core.js', location.href).href,
        log: false,
        progress: ({ ratio }) => { if (curStatus && ratio >= 0) curStatus.progress(Math.min(1, ratio)); },
      });
      await inst.load();
      ff = inst;
      return ff;
    })();
  }
  return loading;
}

const extOf = (name) => (name.match(/\.([^.]+)$/) || [, 'bin'])[1].toLowerCase();

async function runFFmpeg(inputs, args, outName, status) {
  const inst = await getFF(status);
  const { fetchFile } = window.FFmpeg;
  status.set('Processing…'); status.progress(0);
  for (const i of inputs) inst.FS('writeFile', i.vname, await fetchFile(i.file));
  await inst.run(...args);
  const data = inst.FS('readFile', outName);
  for (const i of inputs) { try { inst.FS('unlink', i.vname); } catch (e) {} }
  try { inst.FS('unlink', outName); } catch (e) {}
  status.progress(null);
  return new Blob([data.buffer], { type: mimeFor(extOf(outName)) });
}

function mimeFor(ext) {
  return { mp4: 'video/mp4', webm: 'video/webm', gif: 'image/gif', mp3: 'audio/mpeg', wav: 'audio/wav', mov: 'video/quicktime', mkv: 'video/x-matroska' }[ext] || 'application/octet-stream';
}

// Common single-input picker scaffold; calls build(inName) -> { args, out }.
function singleInputTool(mount, { accept, label, controls, build, outLabel }) {
  let file = null, vname = null;
  const status = statusLine();
  const out = resultArea();
  const info = el('div', { class: 'file-list' });
  const zone = dropzone({
    accept, label,
    onFiles: (fs) => {
      file = fs[0]; vname = 'in.' + extOf(file.name); out.clear();
      info.innerHTML = '';
      info.append(el('div', { class: 'file-row' }, [el('span', { class: 'file-row__name' }, file.name), el('span', { class: 'file-row__meta' }, humanSize(file.size))]));
      status.clear();
    },
  });
  async function run() {
    if (!file) { status.error('Add a video file.'); return; }
    try {
      const { args, out: outFile } = build(vname);
      const blob = await runFFmpeg([{ vname, file }], args, outFile, status);
      out.show(blob, `${stripExt(file.name)}-${outLabel}.${extOf(outFile)}`);
      status.set(`Done — ${humanSize(blob.size)}. Preview below.`);
    } catch (e) { status.error('FFmpeg error: ' + (e.message || e)); }
  }
  mount.append(zone, info, el('div', { class: 'controls' }, controls.fields),
    el('div', { class: 'actions' }, [button(controls.action, { primary: true, onclick: run })]), status.node, out.node);
  return { runRef: run };
}

/* ── Trim / Cut ────────────────────────────────────────────── */
function trimTool(mount) {
  const start = el('input', { class: 'inp', type: 'number', min: '0', step: '0.1', value: '0' });
  const end = el('input', { class: 'inp', type: 'number', min: '0', step: '0.1', value: '10' });
  const precise = el('input', { type: 'checkbox' });
  singleInputTool(mount, {
    accept: 'video/*', label: 'Drop a video to trim', outLabel: 'trim',
    controls: { action: 'Trim & download', fields: [
      field('Start (sec)', start), field('End (sec)', end),
      field('Precise (re-encode)', precise, 'slower, frame-accurate'),
    ] },
    build: (inName) => {
      const out = 'out.mp4';
      const s = +start.value, e = +end.value, t = Math.max(0.1, e - s);
      const args = precise.checked
        ? ['-i', inName, '-ss', String(s), '-to', String(e), '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', out]
        : ['-ss', String(s), '-i', inName, '-t', String(t), '-c', 'copy', out];
      return { args, out };
    },
  });
}

/* ── Convert format ────────────────────────────────────────── */
function convertTool(mount) {
  const fmt = select([{ value: 'mp4', label: 'MP4 (H.264)' }, { value: 'webm', label: 'WebM (VP8)' }, { value: 'mkv', label: 'MKV' }], 'mp4');
  singleInputTool(mount, {
    accept: 'video/*', label: 'Drop a video to convert', outLabel: 'converted',
    controls: { action: 'Convert & download', fields: [field('Output format', fmt, 'WebM is slower')] },
    build: (inName) => {
      const f = fmt.value, out = 'out.' + f;
      const args = f === 'webm'
        ? ['-i', inName, '-c:v', 'libvpx', '-b:v', '1M', '-c:a', 'libvorbis', out]
        : ['-i', inName, '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', out];
      return { args, out };
    },
  });
}

/* ── Compress / Resize ─────────────────────────────────────── */
function compressTool(mount) {
  const w = el('input', { class: 'inp', type: 'number', min: '16', placeholder: 'auto' });
  const crf = el('input', { type: 'range', min: '18', max: '34', value: '26', class: 'range' });
  const crfVal = el('span', { class: 'ctl__hint' }, 'CRF 26');
  crf.addEventListener('input', () => { crfVal.textContent = 'CRF ' + crf.value; });
  singleInputTool(mount, {
    accept: 'video/*', label: 'Drop a video to compress', outLabel: 'compressed',
    controls: { action: 'Compress & download', fields: [
      field('Max width (px)', w, 'blank = keep'),
      field('Quality', el('span', { class: 'range-wrap' }, [crf, crfVal]), 'lower CRF = better/larger'),
    ] },
    build: (inName) => {
      const out = 'out.mp4';
      const vf = w.value ? ['-vf', `scale='min(${+w.value},iw)':-2`] : [];
      return { args: ['-i', inName, ...vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', crf.value, '-c:a', 'aac', '-b:a', '128k', out], out };
    },
  });
}

/* ── Extract audio → MP3 ───────────────────────────────────── */
function extractTool(mount) {
  const kbps = select([{ value: '320', label: '320 kbps' }, { value: '192', label: '192 kbps' }, { value: '128', label: '128 kbps' }], '192');
  singleInputTool(mount, {
    accept: 'video/*', label: 'Drop a video to extract its audio', outLabel: 'audio',
    controls: { action: 'Extract MP3 & download', fields: [field('MP3 bitrate', kbps)] },
    build: (inName) => ({ args: ['-i', inName, '-vn', '-c:a', 'libmp3lame', '-b:a', kbps.value + 'k', 'out.mp3'], out: 'out.mp3' }),
  });
}

/* ── Video → GIF ───────────────────────────────────────────── */
function gifTool(mount) {
  const start = el('input', { class: 'inp', type: 'number', min: '0', step: '0.1', value: '0' });
  const dur = el('input', { class: 'inp', type: 'number', min: '0.1', step: '0.1', value: '4' });
  const fps = select([{ value: '10', label: '10 fps' }, { value: '15', label: '15 fps' }, { value: '24', label: '24 fps' }], '12');
  const w = el('input', { class: 'inp', type: 'number', min: '16', value: '480' });
  singleInputTool(mount, {
    accept: 'video/*', label: 'Drop a video to turn into a GIF', outLabel: 'clip',
    controls: { action: 'Make GIF & download', fields: [
      field('Start (sec)', start), field('Duration (sec)', dur), field('Frame rate', fps), field('Width (px)', w),
    ] },
    build: (inName) => ({
      args: ['-ss', String(+start.value), '-t', String(+dur.value), '-i', inName,
        '-vf', `fps=${fps.value},scale=${+w.value}:-1:flags=lanczos`, '-loop', '0', 'out.gif'],
      out: 'out.gif',
    }),
  });
}

/* ── Join / Merge ──────────────────────────────────────────── */
function joinTool(mount) {
  let files = [];
  const status = statusLine();
  const out = resultArea();
  const listEl = el('div', { class: 'file-list' });
  const refresh = () => { listEl.innerHTML = ''; files.forEach((f, i) => listEl.append(el('div', { class: 'file-row' }, [el('span', { class: 'file-row__name' }, `${i + 1}. ${f.name}`), el('span', { class: 'file-row__meta' }, humanSize(f.size))]))); };
  const zone = dropzone({ accept: 'video/*', multiple: true, label: 'Drop videos to join (same format works best)', onFiles: (fs) => { files = files.concat(fs); refresh(); status.clear(); } });
  async function run() {
    if (files.length < 2) { status.error('Add at least two videos.'); return; }
    try {
      const inst = await getFF(status);
      const { fetchFile } = window.FFmpeg;
      status.set('Processing…'); status.progress(0);
      const names = [];
      for (let i = 0; i < files.length; i++) { const n = `j${i}.${extOf(files[i].name)}`; names.push(n); inst.FS('writeFile', n, await fetchFile(files[i])); }
      inst.FS('writeFile', 'list.txt', new TextEncoder().encode(names.map((n) => `file '${n}'`).join('\n')));
      await inst.run('-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', 'out.mp4');
      const data = inst.FS('readFile', 'out.mp4');
      for (const n of names) { try { inst.FS('unlink', n); } catch (e) {} }
      status.progress(null);
      out.show(new Blob([data.buffer], { type: 'video/mp4' }), 'joined.mp4');
      status.set('Joined ' + files.length + ' videos. Preview below.');
    } catch (e) { status.error('FFmpeg error (try same format/codec for all): ' + (e.message || e)); }
  }
  mount.append(zone, listEl, el('div', { class: 'actions' }, [button('Join', { primary: true, onclick: run }), button('Clear', { onclick: () => { files = []; refresh(); out.clear(); } })]), status.node, out.node);
}

export default {
  id: 'video', label: 'Video', icon: '🎬',
  note: 'First video action loads the FFmpeg engine (~24 MB) once, then works offline. Your video is never uploaded.',
  tools: [
    { id: 'trim', label: 'Cut / Trim', desc: 'Keep a start–end section.', render: trimTool },
    { id: 'join', label: 'Join / Merge', desc: 'Concatenate clips (same format works best).', render: joinTool },
    { id: 'convert', label: 'Convert', desc: 'Change container/codec (MP4/WebM/MKV).', render: convertTool },
    { id: 'compress', label: 'Compress / Resize', desc: 'Shrink file size and dimensions.', render: compressTool },
    { id: 'extract', label: 'Extract audio', desc: 'Save the soundtrack as MP3.', render: extractTool },
    { id: 'gif', label: 'Video → GIF', desc: 'Turn a clip into an animated GIF.', render: gifTool },
  ],
};
