/* ░░░ main.js — MediaKit workbench controller ░░░ */
import { $, el } from './util.js';
import imageConvert from './image.js';
import imgTransform from './img-transform.js';
import imgFormat from './img-format.js';
import imgAdjust from './img-adjust.js';
import imgCompose from './img-compose.js';
import imgGenerate from './img-generate.js';
import audioCat from './audio.js';
import videoCat from './video.js';
import pipelineCat from './pipeline.js';

// Compose the Image category from its sub-modules (each carries a `group`).
const IMAGE_MODULES = [imgTransform, imageConvert, imgFormat, imgAdjust, imgCompose, imgGenerate];
const imageCat = {
  id: 'image', label: 'Image', icon: '🖼',
  tools: IMAGE_MODULES.flatMap((m) => m.tools.map((t) => ({ ...t, group: m.group }))),
};

const CATS = [imageCat, audioCat, videoCat];      // normal category tabs
const ALL = [...CATS, pipelineCat];               // includes the standalone Pipeline
const findTool = (catId, toolId) => {
  const cat = ALL.find((c) => c.id === catId);
  return cat && { cat, tool: cat.tools.find((t) => t.id === toolId) || cat.tools[0] };
};

function dismissSplash() {
  const splash = $('#splash');
  if (!splash) return;
  setTimeout(() => { splash.classList.add('is-hiding'); try { sessionStorage.setItem('mediakit:splashed', '1'); } catch (e) {} }, 900);
  splash.addEventListener('click', () => splash.classList.add('is-hiding'));
}

// Top category tabs (Image / Audio / Video).
function buildTabs() {
  const tabs = $('#cat-tabs');
  tabs.innerHTML = '';
  for (const cat of CATS) {
    tabs.append(el('button', {
      type: 'button', class: 'cat-tab', 'data-cat': cat.id,
      onclick: () => { const cur = (location.hash.match(/^#([a-z]+)\//) || [])[1]; if (cur !== cat.id) location.hash = `#${cat.id}/${cat.tools[0].id}`; },
    }, [el('span', { class: 'cat-tab__icon' }, cat.icon), cat.label]));
  }
}

// Horizontal, wrapping tool pills for the active category (grouped).
function renderPills(catId) {
  const cat = CATS.find((c) => c.id === catId);
  const wrap = $('#tool-pills');
  wrap.innerHTML = '';
  if (!cat) return;
  let lastGroup = null;
  for (const tool of cat.tools) {
    if (tool.group && tool.group !== lastGroup) { wrap.append(el('span', { class: 'pill-group' }, tool.group)); lastGroup = tool.group; }
    wrap.append(el('a', { class: 'pill', href: `#${cat.id}/${tool.id}`, 'data-key': `${cat.id}/${tool.id}` }, tool.label));
  }
}

function selectTool(catId, toolId) {
  const found = findTool(catId, toolId);
  if (!found) return;
  const { cat, tool } = found;
  const isPipeline = cat.id === 'pipeline';
  const launch = $('#pipeline-launch');
  if (launch) launch.classList.toggle('is-active', isPipeline);
  document.querySelectorAll('.cat-tab').forEach((b) => b.classList.toggle('is-active', !isPipeline && b.dataset.cat === cat.id));
  const pills = $('#tool-pills');
  pills.hidden = isPipeline;
  if (!isPipeline) {
    if (pills.dataset.cat !== cat.id) { renderPills(cat.id); pills.dataset.cat = cat.id; }
    document.querySelectorAll('.pill').forEach((a) => a.classList.toggle('is-active', a.dataset.key === `${cat.id}/${tool.id}`));
  }
  $('#tool-title').textContent = tool.label;
  $('#tool-cat').textContent = `${cat.icon} ${cat.label}${tool.group ? ' · ' + tool.group : ''}`;
  $('#tool-desc').textContent = tool.desc;
  const note = $('#tool-note');
  note.textContent = cat.note || '';
  note.hidden = !cat.note;
  const mount = $('#tool-mount');
  mount.innerHTML = '';
  tool.render(mount);
  if (location.hash !== `#${cat.id}/${tool.id}`) history.replaceState(null, '', `#${cat.id}/${tool.id}`);
}

function route() {
  const m = location.hash.match(/^#([a-z]+)\/([a-z0-9]+)$/);
  if (m) selectTool(m[1], m[2]);
  else selectTool(CATS[0].id, CATS[0].tools[0].id);
}

function init() {
  dismissSplash();
  buildTabs();
  const launch = $('#pipeline-launch');
  if (launch) launch.addEventListener('click', () => { if (!location.hash.startsWith('#pipeline')) location.hash = '#pipeline/build'; });
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

document.addEventListener('DOMContentLoaded', init);
