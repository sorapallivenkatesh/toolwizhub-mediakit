/* ░░░ img-transform.js — rotate / flip / deskew · border / padding ░░░ */
import { canvas, encode, extFor, imagePipeline, el } from './img-core.js';
import { select } from './util.js';

const fmtSel = () => select([{ value: 'png', label: 'PNG' }, { value: 'jpeg', label: 'JPEG' }, { value: 'webp', label: 'WebP' }], 'png');
const numInp = (val, attrs = {}) => el('input', { class: 'inp', type: 'number', value: String(val), ...attrs });
const colorInp = (val) => el('input', { type: 'color', value: val, class: 'inp inp--color' });

function rotateFlip(mount) {
  const angle = el('input', { type: 'range', min: '-180', max: '180', value: '0', class: 'range' });
  const aVal = el('span', { class: 'ctl__hint' }, '0°');
  angle.addEventListener('input', () => { aVal.textContent = angle.value + '°'; });
  const quick = el('div', { class: 'btn-row' });
  [['⟲ 90°', -90], ['⟳ 90°', 90], ['180°', 180]].forEach(([t, d]) =>
    quick.append(el('button', { class: 'btn btn--sm', type: 'button', onclick: () => { angle.value = String(((+angle.value + d + 540) % 360) - 180); aVal.textContent = angle.value + '°'; } }, t)));
  const flipH = el('input', { type: 'checkbox' });
  const flipV = el('input', { type: 'checkbox' });
  const bg = colorInp('#00000000'.slice(0, 7));
  const transparent = el('input', { type: 'checkbox', checked: 'checked' });
  const fmt = fmtSel();

  imagePipeline(mount, {
    label: 'Drop an image to rotate / flip',
    fields: [
      { label: 'Angle', control: el('span', { class: 'range-wrap' }, [angle, aVal]), hint: 'arbitrary / deskew' },
      { label: 'Quick rotate', control: quick },
      { label: 'Flip horizontal', control: flipH },
      { label: 'Flip vertical', control: flipV },
      { label: 'Transparent background', control: transparent },
      { label: 'Fill colour', control: bg, hint: 'used if not transparent' },
      { label: 'Format', control: fmt },
    ],
    action: 'Apply & download',
    run: async (img, _s, name) => {
      const deg = +angle.value, rad = deg * Math.PI / 180;
      const w = img.width, h = img.height;
      const bw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
      const bh = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
      const c = canvas(bw, bh), ctx = c.getContext('2d');
      if (!transparent.checked || fmt.value === 'jpeg') { ctx.fillStyle = bg.value; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate(rad);
      ctx.scale(flipH.checked ? -1 : 1, flipV.checked ? -1 : 1);
      ctx.drawImage(img, -w / 2, -h / 2);
      return { blob: await encode(c, fmt.value, 0.92), name: `${name}-rotated.${extFor(fmt.value)}` };
    },
  });
}

function borderPad(mount) {
  const pad = numInp(0, { min: '0' });
  const border = numInp(12, { min: '0' });
  const matColor = colorInp('#ffffff');
  const borderColor = colorInp('#111317');
  const radius = numInp(0, { min: '0' });
  const fmt = fmtSel();
  imagePipeline(mount, {
    label: 'Drop an image to add border / padding',
    fields: [
      { label: 'Padding (px)', control: pad, hint: 'mat inside border' },
      { label: 'Mat colour', control: matColor },
      { label: 'Border (px)', control: border },
      { label: 'Border colour', control: borderColor },
      { label: 'Corner radius (px)', control: radius },
      { label: 'Format', control: fmt },
    ],
    action: 'Apply & download',
    run: async (img, _s, name) => {
      const p = +pad.value, b = +border.value, r = +radius.value;
      const w = img.width, h = img.height;
      const c = canvas(w + 2 * (p + b), h + 2 * (p + b)), ctx = c.getContext('2d');
      const rr = (x, y, ww, hh, rad) => { rad = Math.min(rad, ww / 2, hh / 2); ctx.beginPath(); ctx.moveTo(x + rad, y); ctx.arcTo(x + ww, y, x + ww, y + hh, rad); ctx.arcTo(x + ww, y + hh, x, y + hh, rad); ctx.arcTo(x, y + hh, x, y, rad); ctx.arcTo(x, y, x + ww, y, rad); ctx.closePath(); };
      ctx.fillStyle = borderColor.value; rr(0, 0, c.width, c.height, r); ctx.fill();
      ctx.fillStyle = matColor.value; rr(b, b, c.width - 2 * b, c.height - 2 * b, Math.max(0, r - b)); ctx.fill();
      ctx.drawImage(img, p + b, p + b);
      return { blob: await encode(c, fmt.value, 0.92), name: `${name}-framed.${extFor(fmt.value)}` };
    },
  });
}

export default {
  group: 'Transform',
  tools: [
    { id: 'rotate', label: 'Rotate · Flip · Deskew', desc: 'Rotate by any angle, flip, or straighten.', render: rotateFlip },
    { id: 'border', label: 'Border · Padding', desc: 'Add a mat, border and rounded corners.', render: borderPad },
  ],
};
