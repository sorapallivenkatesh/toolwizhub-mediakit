/* ░░░ audio.js — Web Audio decode + lamejs MP3 encode ░░░
 * Trim/ringtone · join · convert. Decoding resamples every file to the
 * AudioContext rate, so buffers concatenate cleanly. 100% local.
 */

import { el, dropzone, field, button, select, statusLine, humanSize, downloadBlob, stripExt, loadScript, resultArea } from './util.js';

let ctx;
const audioCtx = () => (ctx || (ctx = new (window.AudioContext || window.webkitAudioContext)()));
const lamReady = () => loadScript('lib/lame.min.js');

async function decode(file) {
  const ab = await file.arrayBuffer();
  return await audioCtx().decodeAudioData(ab);
}

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function floatToInt16(f32) {
  const out = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) { const s = Math.max(-1, Math.min(1, f32[i])); out[i] = s < 0 ? s * 0x8000 : s * 0x7fff; }
  return out;
}

function bufferToMp3(buf, kbps = 192) {
  const ch = Math.min(2, buf.numberOfChannels);
  const enc = new window.lamejs.Mp3Encoder(ch, buf.sampleRate, kbps);
  const left = floatToInt16(buf.getChannelData(0));
  const right = ch > 1 ? floatToInt16(buf.getChannelData(1)) : null;
  const block = 1152, data = [];
  for (let i = 0; i < left.length; i += block) {
    const l = left.subarray(i, i + block);
    const mp3 = ch > 1 ? enc.encodeBuffer(l, right.subarray(i, i + block)) : enc.encodeBuffer(l);
    if (mp3.length) data.push(new Uint8Array(mp3));
  }
  const end = enc.flush();
  if (end.length) data.push(new Uint8Array(end));
  return new Blob(data, { type: 'audio/mpeg' });
}

function bufferToWav(buf) {
  const ch = buf.numberOfChannels, sr = buf.sampleRate, n = buf.length;
  const inter = new Float32Array(n * ch);
  for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) inter[i * ch + c] = d[i]; }
  const ab = new ArrayBuffer(44 + inter.length * 2), dv = new DataView(ab);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); dv.setUint32(4, 36 + inter.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true);
  str(36, 'data'); dv.setUint32(40, inter.length * 2, true);
  let off = 44; for (let i = 0; i < inter.length; i++) { const s = Math.max(-1, Math.min(1, inter[i])); dv.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true); off += 2; }
  return new Blob([dv], { type: 'audio/wav' });
}

function makeBuffer(ch, len, sr) { return audioCtx().createBuffer(ch, len, sr); }

function sliceBuffer(buf, startSec, endSec, fadeIn = 0, fadeOut = 0) {
  const sr = buf.sampleRate;
  const s = Math.max(0, Math.floor(startSec * sr));
  const e = Math.min(buf.length, Math.floor(endSec * sr));
  const len = Math.max(1, e - s);
  const out = makeBuffer(buf.numberOfChannels, len, sr);
  const fi = Math.floor(fadeIn * sr), fo = Math.floor(fadeOut * sr);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c), dst = out.getChannelData(c);
    for (let i = 0; i < len; i++) {
      let v = src[s + i];
      if (fi && i < fi) v *= i / fi;
      if (fo && i > len - fo) v *= (len - i) / fo;
      dst[i] = v;
    }
  }
  return out;
}

function concat(buffers) {
  const ch = Math.max(...buffers.map((b) => b.numberOfChannels));
  const sr = buffers[0].sampleRate;
  const len = buffers.reduce((a, b) => a + b.length, 0);
  const out = makeBuffer(ch, len, sr);
  let off = 0;
  for (const b of buffers) {
    for (let c = 0; c < ch; c++) {
      const src = b.getChannelData(c % b.numberOfChannels);
      out.getChannelData(c).set(src, off);
    }
    off += b.length;
  }
  return out;
}

function encode(buf, format, kbps) { return format === 'mp3' ? bufferToMp3(buf, kbps) : bufferToWav(buf); }
const fmtSel = () => select([{ value: 'mp3', label: 'MP3' }, { value: 'wav', label: 'WAV' }], 'mp3');
const kbpsSel = () => select([{ value: '320', label: '320 kbps' }, { value: '256', label: '256 kbps' }, { value: '192', label: '192 kbps' }, { value: '128', label: '128 kbps' }], '192');

/* ── Trim / Ringtone ───────────────────────────────────────── */
function trimTool(mount) {
  let buf = null, name = 'audio';
  const status = statusLine();
  const out = resultArea();
  const preview = el('audio', { controls: 'controls', class: 'audio-prev' });
  const start = el('input', { class: 'inp', type: 'number', min: '0', step: '0.1', value: '0' });
  const end = el('input', { class: 'inp', type: 'number', min: '0', step: '0.1', value: '0' });
  const fin = el('input', { class: 'inp', type: 'number', min: '0', step: '0.1', value: '0' });
  const fout = el('input', { class: 'inp', type: 'number', min: '0', step: '0.1', value: '0' });
  const fmt = fmtSel(), kbps = kbpsSel();
  const dur = el('span', { class: 'ctl__hint' }, '—');

  const zone = dropzone({
    accept: 'audio/*', label: 'Drop an audio file to trim',
    onFiles: async (fs) => {
      status.set('Decoding…'); name = stripExt(fs[0].name);
      preview.src = URL.createObjectURL(fs[0]);
      buf = await decode(fs[0]);
      end.value = buf.duration.toFixed(1); dur.textContent = `length ${fmtTime(buf.duration)}`;
      status.clear();
    },
  });

  async function run() {
    if (!buf) { status.error('Add an audio file.'); return; }
    await lamReady();
    status.set('Encoding…');
    const clip = sliceBuffer(buf, +start.value, +end.value, +fin.value, +fout.value);
    const blob = encode(clip, fmt.value, +kbps.value);
    out.show(blob, `${name}-trim.${fmt.value}`);
    status.set(`Trimmed ${fmtTime(clip.length / clip.sampleRate)} (${humanSize(blob.size)}). Preview below.`);
  }

  mount.append(zone, preview,
    el('div', { class: 'controls' }, [
      field('Start (sec)', start), field('End (sec)', end, dur),
      field('Fade in (sec)', fin), field('Fade out (sec)', fout),
      field('Format', fmt), field('MP3 bitrate', kbps),
    ]),
    el('div', { class: 'actions' }, [button('Trim', { primary: true, onclick: run })]),
    status.node, out.node);
}

/* ── Join / Merge ──────────────────────────────────────────── */
function joinTool(mount) {
  let items = [];
  const status = statusLine();
  const out = resultArea();
  const listEl = el('div', { class: 'file-list' });
  const fmt = fmtSel(), kbps = kbpsSel();

  const refresh = () => {
    listEl.innerHTML = '';
    items.forEach((it, i) => listEl.append(el('div', { class: 'file-row' }, [
      el('span', { class: 'file-row__name' }, `${i + 1}. ${it.name}`),
      el('span', { class: 'file-row__meta' }, fmtTime(it.buf.duration)),
    ])));
  };
  const zone = dropzone({
    accept: 'audio/*', multiple: true, label: 'Drop audio files to join (in order)',
    onFiles: async (fs) => {
      status.set('Decoding…');
      for (const f of fs) items.push({ name: f.name, buf: await decode(f) });
      refresh(); status.clear();
    },
  });

  async function run() {
    if (items.length < 2) { status.error('Add at least two files.'); return; }
    await lamReady();
    status.set('Joining & encoding…');
    const merged = concat(items.map((i) => i.buf));
    const blob = encode(merged, fmt.value, +kbps.value);
    out.show(blob, `joined.${fmt.value}`);
    status.set(`Joined ${items.length} clips → ${fmtTime(merged.length / merged.sampleRate)} (${humanSize(blob.size)}). Preview below.`);
  }

  mount.append(zone, listEl,
    el('div', { class: 'controls' }, [field('Format', fmt), field('MP3 bitrate', kbps)]),
    el('div', { class: 'actions' }, [button('Join', { primary: true, onclick: run }), button('Clear', { onclick: () => { items = []; refresh(); out.clear(); } })]),
    status.node, out.node);
}

/* ── Convert (batch) ───────────────────────────────────────── */
function convertTool(mount) {
  let files = [];
  const status = statusLine();
  const out = resultArea();
  const listEl = el('div', { class: 'file-list' });
  const fmt = fmtSel(), kbps = kbpsSel();
  const zone = dropzone({
    accept: 'audio/*', multiple: true, label: 'Drop audio files to convert',
    onFiles: (fs) => { files = fs; listEl.innerHTML = ''; fs.forEach((f) => listEl.append(el('div', { class: 'file-row' }, [el('span', { class: 'file-row__name' }, f.name), el('span', { class: 'file-row__meta' }, humanSize(f.size))]))); status.clear(); },
  });
  async function run() {
    if (!files.length) { status.error('Add audio files.'); return; }
    await lamReady(); out.clear();
    const results = [];
    for (let i = 0; i < files.length; i++) {
      status.set(`Converting ${i + 1}/${files.length}…`); status.progress(i / files.length);
      const buf = await decode(files[i]);
      results.push({ blob: encode(buf, fmt.value, +kbps.value), name: `${stripExt(files[i].name)}.${fmt.value}` });
    }
    status.progress(null); status.set(`Done — ${results.length} file(s). Preview below.`);
    if (results.length === 1) out.show(results[0].blob, results[0].name); else out.showMany(results);
  }
  mount.append(zone, listEl,
    el('div', { class: 'controls' }, [field('Format', fmt), field('MP3 bitrate', kbps)]),
    el('div', { class: 'actions' }, [button('Convert', { primary: true, onclick: run })]),
    status.node, out.node);
}

export default {
  id: 'audio', label: 'Audio', icon: '🎵',
  tools: [
    { id: 'trim', label: 'Cut / Trim / Ringtone', desc: 'Trim to a start–end range with optional fades.', render: trimTool },
    { id: 'join', label: 'Join / Merge', desc: 'Concatenate several clips into one.', render: joinTool },
    { id: 'convert', label: 'Convert', desc: 'Re-encode to MP3 or WAV. Batch supported.', render: convertTool },
  ],
};
