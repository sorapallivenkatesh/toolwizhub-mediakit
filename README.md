# MediaKit — mediakit.toolwizhub.com

A free, **100% client-side** media toolkit. Convert and edit images, audio and
video right in your browser — nothing is ever uploaded.

## Tools

**🖼 Image** — a full sub-suite:
- *Transform*: rotate (any angle) / flip / deskew · border & padding
- *Convert*: format (PNG/JPG/WebP/AVIF/BMP/ICO) · resize (dimensions / % / target size) · compress · crop (aspect presets + circle) · batch
- *Format*: Base64 ↔ image · SVG → PNG · HEIC → JPG/PNG · raster → SVG · images ↔ PDF · GIF ↔ frames
- *Adjust*: live filters — brightness/contrast/saturation/exposure/gamma, hue/tint, grayscale/sepia/invert/B&W, blur/vignette/noise/posterize
- *Compose*: watermark · meme/caption · collage/grid · side-by-side · blur/redact
- *Create*: favicon/icon-set · QR code · placeholder/gradient · BlurHash/LQIP · spritesheet · ASCII art

**🎵 Audio** — cut / trim / ringtone (with fades) · join / merge · convert to
MP3 / WAV (batch). Decode via Web Audio, MP3 via lamejs.

**🎬 Video** — cut / trim · join / merge · convert (MP4/WebM/MKV) ·
compress / resize · extract audio → MP3 · video → GIF. Powered by ffmpeg.wasm.

## Privacy

No backend, no analytics, no cookies. Images and audio process fully offline.
Video uses FFmpeg compiled to WebAssembly; the engine (~32 MB) downloads once
from a CDN on first video use, but your **video is processed locally and never
uploaded**.

## How it works

| Layer | File | Tech |
|-------|------|------|
| Workbench / router | `js/main.js` | hash routes `#category/tool` |
| Shared helpers | `js/util.js` | dropzone, download, status/progress |
| Image | `js/image.js` | Canvas 2D |
| Audio | `js/audio.js` | Web Audio + `lamejs` |
| Video | `js/video.js` | `ffmpeg.wasm` (lazy single-thread core) |

## Run locally

```bash
npm start          # serves on http://localhost:8095 (with the headers below)
```

Must be served over HTTP (ES modules). **Video tools** need the page to be
cross-origin isolated (for `SharedArrayBuffer`), so the server must send:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
```

`npm start` does this via `serve.json`; deploys use the `_headers` file
(Netlify / Cloudflare Pages). Image and audio tools work without these headers.
A plain `python3 -m http.server` runs everything except video.

## Credits

- [lamejs](https://github.com/zhuker/lamejs) — MP3 encoder
- [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) — FFmpeg in the browser

## License

MIT — see [LICENSE](LICENSE).
