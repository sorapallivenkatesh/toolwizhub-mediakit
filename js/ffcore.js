/* ░░░ ffcore.js — shared ffmpeg.wasm engine ░░░
 * One lazily-loaded FFmpeg instance shared by the Video tools and the Pipeline,
 * so the ~24 MB core loads at most once. Needs cross-origin isolation (_headers).
 */
import { loadScript } from './util.js';

let ff = null, loading = null, curStatus = null;

export async function getFF(status) {
  curStatus = status;
  if (ff) return ff;
  if (!loading) {
    loading = (async () => {
      if (status) status.set('Loading FFmpeg (~24 MB, one time)…');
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

export const extOf = (name) => (name.match(/\.([^.]+)$/) || [, 'bin'])[1].toLowerCase();

export function mimeFor(ext) {
  return { mp4: 'video/mp4', webm: 'video/webm', gif: 'image/gif', mp3: 'audio/mpeg', wav: 'audio/wav', mov: 'video/quicktime', mkv: 'video/x-matroska' }[ext] || 'application/octet-stream';
}

/** Write inputs, run args, read outName → Blob. inputs: [{vname, file|blob}] */
export async function runFF(inputs, args, outName, status) {
  const inst = await getFF(status);
  const { fetchFile } = window.FFmpeg;
  if (status) { status.set('Processing…'); status.progress(0); }
  for (const i of inputs) inst.FS('writeFile', i.vname, await fetchFile(i.file || i.blob));
  await inst.run(...args);
  const data = inst.FS('readFile', outName);
  for (const i of inputs) { try { inst.FS('unlink', i.vname); } catch (e) {} }
  try { inst.FS('unlink', outName); } catch (e) {}
  if (status) status.progress(null);
  return new Blob([data.buffer], { type: mimeFor(extOf(outName)) });
}
