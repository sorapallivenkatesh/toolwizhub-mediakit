/* ░░░ main.js — MediaKit workbench (sidebar shell) ░░░ */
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

// Image category = its sub-modules merged (each carries a `group`).
const IMAGE_MODULES = [imgTransform, imageConvert, imgFormat, imgAdjust, imgCompose, imgGenerate];
const imageCat = { id: 'image', label: 'Image', icon: '🖼', tools: IMAGE_MODULES.flatMap((m) => m.tools.map((t) => ({ ...t, group: m.group }))) };

// Sidebar order: Pipeline first (highlighted), then the media categories.
const NAV = [pipelineCat, imageCat, audioCat, videoCat];
const findTool = (catId, toolId) => { const cat = NAV.find((c) => c.id === catId); return cat && { cat, tool: cat.tools.find((t) => t.id === toolId) || cat.tools[0] }; };
const groupsOf = (cat) => [...new Set(cat.tools.map((t) => t.group).filter(Boolean))];

function dismissSplash() {
  const splash = $('#splash'); if (!splash) return;
  setTimeout(() => { splash.classList.add('is-hiding'); try { sessionStorage.setItem('mediakit:splashed', '1'); } catch (e) {} }, 900);
  splash.addEventListener('click', () => splash.classList.add('is-hiding'));
}

function buildSidebar() {
  const nav = $('#side-nav'); nav.innerHTML = '';
  for (const cat of NAV) {
    nav.append(el('a', { class: 'nav-item', href: `#${cat.id}/${cat.tools[0].id}`, 'data-cat': cat.id },
      [el('span', { class: 'nav-item__ic' }, cat.icon), el('span', {}, cat.label)]));
  }
}

function renderSubtabs(cat, tool) {
  const tabs = $('#subtabs'), tools = $('#subtools');
  tabs.innerHTML = ''; tools.innerHTML = ''; tools.hidden = true;
  const groups = groupsOf(cat);
  if (groups.length) {
    // Image: group tabs + a tool pill row for the active group.
    groups.forEach((g) => {
      const first = cat.tools.find((t) => t.group === g);
      tabs.append(el('a', { class: 'subtab' + (g === tool.group ? ' is-active' : ''), href: `#${cat.id}/${first.id}` }, g));
    });
    const groupTools = cat.tools.filter((t) => t.group === tool.group);
    if (groupTools.length > 1) {
      tools.hidden = false;
      groupTools.forEach((t) => tools.append(el('a', { class: 'subtool' + (t.id === tool.id ? ' is-active' : ''), href: `#${cat.id}/${t.id}` }, t.label)));
    }
  } else if (cat.id !== 'pipeline') {
    // Audio / Video: tools directly as sub-tabs.
    cat.tools.forEach((t) => tabs.append(el('a', { class: 'subtab' + (t.id === tool.id ? ' is-active' : ''), href: `#${cat.id}/${t.id}` }, t.label)));
  }
}

function selectTool(catId, toolId) {
  const found = findTool(catId, toolId); if (!found) return;
  const { cat, tool } = found;
  document.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('is-active', a.dataset.cat === cat.id));
  renderSubtabs(cat, tool);
  const crumbTail = tool.group || (cat.id === 'pipeline' ? 'Builder' : tool.label);
  $('#crumb').innerHTML = `<span>${cat.label} Engine</span><span class="crumb__sep">›</span><span class="crumb__cur">${crumbTail}</span>`;
  $('#tool-title').textContent = tool.label;
  $('#tool-desc').textContent = tool.desc;
  const note = $('#tool-note'); note.textContent = cat.note || ''; note.hidden = !cat.note;
  document.title = `${tool.label} — MediaKit · ToolWizHub`;
  const mount = $('#tool-mount'); mount.innerHTML = ''; tool.render(mount);
  if (location.hash !== `#${cat.id}/${tool.id}`) history.replaceState(null, '', `#${cat.id}/${tool.id}`);
}

function route() {
  const m = location.hash.match(/^#([a-z]+)\/([a-z0-9]+)$/);
  if (m) selectTool(m[1], m[2]); else selectTool(NAV[0].id, NAV[0].tools[0].id);
}

/* ── Search ────────────────────────────────────────────────── */
function setupSearch() {
  const input = $('#tool-search'), results = $('#search-results');
  const ALL = NAV.flatMap((c) => c.tools.map((t) => ({ cat: c, tool: t })));
  const close = () => { results.hidden = true; results.innerHTML = ''; };
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { close(); return; }
    const hits = ALL.filter(({ cat, tool }) => (tool.label + ' ' + cat.label + ' ' + (tool.group || '') + ' ' + tool.desc).toLowerCase().includes(q)).slice(0, 8);
    results.innerHTML = '';
    if (!hits.length) { results.hidden = false; results.append(el('li', { class: 'tsearch__empty' }, 'No tools found')); return; }
    hits.forEach(({ cat, tool }) => {
      const li = el('li', { class: 'tsearch__opt' }, [el('span', { class: 'tsearch__opt-ic' }, cat.icon), el('span', {}, tool.label), el('span', { class: 'tsearch__opt-cat' }, cat.label)]);
      li.addEventListener('mousedown', (e) => { e.preventDefault(); location.hash = `#${cat.id}/${tool.id}`; input.value = ''; close(); });
      results.append(li);
    });
    results.hidden = false;
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { input.value = ''; close(); } });
}

function init() {
  dismissSplash();
  buildSidebar();
  setupSearch();
  const newBtn = $('#side-new');
  if (newBtn) newBtn.addEventListener('click', () => { location.hash = '#pipeline/build'; });
  window.addEventListener('hashchange', route);
  route();
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

document.addEventListener('DOMContentLoaded', init);
