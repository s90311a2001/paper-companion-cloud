'use strict';
{
/* ================= helpers ================= */
const $ = (s, r = document) => r.querySelector(s);
const SVGNS = 'http://www.w3.org/2000/svg';
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
function sv(tag, attrs) { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
const icon = (d) => { const s = sv('svg', { class: 'i', viewBox: '0 0 24 24' }); s.append(sv('path', { d })); return s; };
const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const rgb2css = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
const rid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const basename = (p) => p.split('/').pop();
const dirname = (p) => p.slice(0, p.lastIndexOf('/')) || '/';
const stem = (n) => n.replace(/\.pdf$/i, '');
const shq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
const tilde = (p) => (S.home && p.startsWith(S.home) ? '~' + p.slice(S.home.length) : p);
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (t) => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
function when(t) {
  if (!t) return '';
  const d = new Date(t), n = new Date();
  if (d.toDateString() === n.toDateString()) return '今天 ' + hhmm(t);
  const y = new Date(n); y.setDate(n.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return '昨天 ' + hhmm(t);
  return `${d.getFullYear() === n.getFullYear() ? '' : d.getFullYear() + '/'}${d.getMonth() + 1}/${d.getDate()}`;
}
const enc = new TextEncoder();
const bytesOf = (s) => enc.encode(s).length;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function withTimeout(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]); }
async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/* character maps (CJK PDFs) are packed into one JSON file, loaded on first need */
let cmapAll = null;
class CMapFactory {
  constructor() { }
  async fetch({ name }) {
    if (!cmapAll) cmapAll = fetch('cmaps.json').then((r) => { if (!r.ok) throw new Error('cmaps'); return r.json(); });
    const all = await cmapAll;
    const b = all[name];
    if (!b) throw new Error('Unknown CMap: ' + name);
    return { cMapData: Uint8Array.from(atob(b), (c) => c.charCodeAt(0)), compressionType: 1 };
  }
}

/* ================= constants ================= */
const MODELS = {
  haiku: { id: 'claude-haiku-5-5', tier: 'quick', label: 'Haiku' },
  sonnet: { id: 'claude-sonnet-5-5', tier: 'default', label: 'Sonnet' },
  opus: { id: 'claude-opus-5-5', tier: 'complex', label: 'Opus' },
};
const TIER_LABEL = { quick: 'Haiku 級', default: 'Sonnet 級', complex: 'Opus 級' };
const COLORS = {
  highlight: ['#ffd43b', '#8ce99a', '#74c0fc', '#faa2c1', '#ffa94d'],
  underline: ['#1c7ed6', '#e03131', '#2f9e44', '#16191d'],
  ink: ['#e03131', '#1c7ed6', '#2f9e44', '#16191d', '#f08c00'],
  freetext: ['#16191d', '#e03131', '#1c7ed6', '#2f9e44'],
  note: ['#ffd43b', '#8ce99a', '#74c0fc', '#faa2c1'],
};
const TOOLS = [
  ['select', '選取', 'V', 'M6 3l12 9-5.5 1.2L16 20l-2.6 1.2-3-6.6L6 18z'],
  ['highlight', '螢光筆', 'H', 'M5 20h7M8 16l9.5-9.5 3 3L11 19H8zM14 9l3 3'],
  ['underline', '底線', 'U', 'M7 4v7a5 5 0 0 0 10 0V4M5 20h14'],
  ['pen', '畫筆', 'P', 'M4 20l4.5-1L19 8.5 15.5 5 5 15.5zM13.5 7l3.5 3.5'],
  ['text', '文字框', 'T', 'M5 7V5h14v2M12 5v14M9 19h6'],
  ['note', '便利貼', 'N', 'M5 4h14v11l-5 5H5zM14 20v-5h5'],
  ['eraser', '橡皮擦', 'E', 'M9 20h11M4.5 14.5l8-8 6 6-6 6h-4z'],
  ['box', '框選圖表問 Claude', 'B', 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 12h6M12 9v6'],
];
const TOOL_TYPE = { highlight: 'highlight', underline: 'underline', pen: 'ink', text: 'freetext', note: 'note' };
const OTHER_NAME = { Stamp: '圖章', Square: '方框', Circle: '圓圈', Line: '線條', Polygon: '多邊形', PolyLine: '折線', Caret: '插入符號', FileAttachment: '附件', StrikeOut: '刪除線', Squiggly: '波浪線' };
const PAPER_BUDGET = 205000; // bytes of paper text per Claude call (limit is 256 KiB in total)
const NOTE_ICON = 'M6 8h12M6 12h12M6 16h8';

const INSTR = `你是陪研究生讀學術論文的助教。下面 <paper> 是她正在讀的論文，每一頁開頭標了〔p.頁碼〕。
回答規則：
1. 一律用繁體中文（台灣用語），白話、具體，像學長姐坐在旁邊講解；不要客套話。
2. 解釋段落時，先用一句話說明這段在全文的角色（例如：研究背景、研究問題、名詞定義、假設、方法、結果、討論、研究限制），再解釋內容。
3. 專有名詞第一次出現時保留英文，括號附中文翻譯。
4. 提到論文其他地方時一定標出頁碼，格式固定為〔p.12〕，跨頁寫〔p.12-13〕。
5. 以論文內容為準。論文沒有寫的要明說「論文沒有提到」；可以補充一般背景知識，但要標明「（一般背景）」。
6. 先講重點再講細節；除非她要求詳細，控制在 250 字以內，可以用簡短條列。`;
const GUIDE_PROMPT = `請為這篇論文做一張「導讀卡」，給第一次讀它的研究生預習用。用繁體中文與 Markdown，格式固定如下：
# 論文標題（保留原文）
**一句話總結**：……
## 研究問題
## 方法
## 主要發現
## 章節地圖
- 章節名稱〔p.起-迄〕：一句話重點
## 關鍵術語
- English term（中文）：一句話解釋〔p.N〕
總長控制在 700 字以內，只根據論文內容。`;

/* ================= state ================= */
const S = {
  desktop: null, db: null, user: null, sample: null, uid: null, home: '', menuSet: false,
  tool: 'select', color: { highlight: COLORS.highlight[0], underline: COLORS.underline[0], ink: COLORS.ink[0], freetext: COLORS.freetext[0], note: COLORS.note[0] }, penW: 2,
  path: null, name: '', pdf: null, pages: [], zoom: 1, curPage: 0,
  items: [], undo: [], redo: [], selId: null, deleted: new Set(),
  touch: false, sawPen: false, papers: null, papersLive: false, store: null, synced: new Map(), ts: new Map(), annReady: false,
  paper: null, texts: [], pageBytes: [], msgs: [], chunk: null, busy: null, guideBusy: false,
  model: 'sonnet', quoteSel: null, curSel: null, openSeq: 0,
};
const view = () => $('#view');
const canEdit = () => !!S.paper && !!S.store && S.annReady;
const dbOK = () => !!(S.db && S.uid);

/* ================= small UI ================= */
let toastT;
function toast(msg, ms = 3200) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hide'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hide'), ms); }
function banner(msg, act, fn) {
  $('#bannerTxt').textContent = msg; $('#banner').classList.toggle('hide', !msg);
  const b = $('#bannerAct'); b.classList.toggle('hide', !act); b.textContent = act || ''; b.onclick = fn || null;
}
function confirmDlg(title, body, yes = '確定') {
  return new Promise((res) => {
    $('#dlgT').textContent = title; $('#dlgB').textContent = body; $('#dlgYes').textContent = yes; $('#dlgNo').textContent = '取消';
    $('#dlg').classList.remove('hide');
    const done = (v) => { $('#dlg').classList.add('hide'); res(v); };
    $('#dlgYes').onclick = () => done(true); $('#dlgNo').onclick = () => done(false);
    $('#dlgYes').focus();
  });
}
function warnDlg(title, body, yes, no, noCheck) {
  return new Promise((res) => {
    $('#dlgT').textContent = title; $('#dlgB').textContent = body; $('#dlgYes').textContent = yes; $('#dlgNo').textContent = no;
    $('#dlgC').classList.toggle('hide', !!noCheck); $('#dlgCk').checked = false;
    $('#dlg').classList.remove('hide');
    const done = (ok) => { $('#dlg').classList.add('hide'); $('#dlgC').classList.add('hide'); $('#dlgNo').textContent = '取消'; res({ ok, skip: $('#dlgCk').checked }); };
    $('#dlgYes').onclick = () => done(true); $('#dlgNo').onclick = () => done(false);
    $('#dlgYes').focus();
  });
}
function promptDlg(title, value) {
  return new Promise((res) => {
    $('#dlgT').textContent = title; $('#dlgB').textContent = ''; $('#dlgYes').textContent = '確定'; $('#dlgNo').textContent = '取消';
    const inp = el('input', { class: 'dlgIn', value }); $('#dlgB').append(inp);
    $('#dlg').classList.remove('hide');
    const done = (v) => { $('#dlg').classList.add('hide'); $('#dlgB').textContent = ''; res(v); };
    $('#dlgYes').onclick = () => done(inp.value); $('#dlgNo').onclick = () => done(null);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) done(inp.value); });
    setTimeout(() => { inp.focus(); inp.select(); }, 0);
  });
}
function setSave(t, bad) { const s = $('#saveState'); s.textContent = t; s.classList.toggle('bad', !!bad); }
function loading(msg, pct) {
  const l = $('#loading');
  if (msg == null) return l.classList.add('hide');
  l.classList.remove('hide'); $('#loadMsg').textContent = msg; $('#loadBar').style.width = (pct || 0) + '%';
}
function isTyping() {
  const a = document.activeElement;
  return a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.isContentEditable);
}

/* ================= boot ================= */
const DEV = (() => { try { let d = localStorage.getItem('paperreader.dev'); if (!d) { d = rid('d'); localStorage.setItem('paperreader.dev', d); } return d; } catch (e) { return rid('d'); } })();
function layoutMode() {
  const w = innerWidth, h = document.documentElement;
  h.classList.toggle('phone', w < 700);
  h.classList.toggle('tablet', w >= 700 && w < 1100);
}
async function boot() {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';
  S.touch = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 1 && /Macintosh|iPad|iPhone/.test(navigator.userAgent));
  document.documentElement.classList.toggle('touch', S.touch);
  layoutMode();
  window.addEventListener('resize', layoutMode);
  const hasClaude = typeof claude !== 'undefined' && claude && typeof claude.use === 'function';
  if (!hasClaude) return gate('論文陪讀要在 Claude 裡打開（電腦、iPad、iPhone 的 Claude App 或網頁版都可以）。');
  const desktop = await claude.use('desktop').catch(() => null);
  S.installer = desktop?.install || null;
  if (desktop && desktop.fs) { S.desktop = desktop; document.documentElement.classList.add('macapp'); setupWindow(); }
  start();
}
function gate(msg) { $('#gate').classList.remove('hide'); $('#gateMsg').textContent = msg; }

function drawIcon() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#20453a'; g.beginPath(); g.roundRect(8, 8, 240, 240, 54); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(58, 40, 130, 172, 12); g.fill();
  g.fillStyle = '#ffd43b'; g.fillRect(76, 72, 94, 22);
  g.strokeStyle = '#20453a'; g.lineWidth = 9; g.lineCap = 'round';
  for (const y of [118, 142, 166]) { g.beginPath(); g.moveTo(80, y); g.lineTo(y === 166 ? 140 : 166, y); g.stroke(); }
  g.fillStyle = '#dcefe8'; g.beginPath(); g.arc(186, 186, 40, 0, 7); g.fill();
  g.strokeStyle = '#20453a'; g.lineWidth = 8;
  g.beginPath(); g.arc(186, 186, 22, Math.PI * 1.1, Math.PI * 2.1); g.stroke();
  g.beginPath(); g.arc(186, 186, 22, Math.PI * 0.1, Math.PI * 1.1); g.stroke();
  return c.toDataURL('image/png');
}

function setupWindow() {
  const d = S.desktop;
  d.app.dock.setIcon(drawIcon()).catch(() => { });
  d.window.setOptions({ titleBarStyle: 'hiddenInset', dragHeight: 12, width: 1320, height: 840, minWidth: 900, minHeight: 600 }).catch(() => { });
  const edit = (fn, native) => () => { if (isTyping()) document.execCommand(native); else fn(); };
  d.Menu.setApplicationMenu([
    { label: '檔案', submenu: [
      { label: '上傳 PDF…', accelerator: 'CmdOrCtrl+O', click: () => { showHome(); setTimeout(() => $('#fileIn').click(), 60); } },
      { label: '我的論文', accelerator: 'CmdOrCtrl+Shift+L', click: () => showHome() },
    ] },
    { label: '編輯', submenu: [
      { label: '復原', accelerator: 'CmdOrCtrl+Z', click: edit(undo, 'undo') },
      { label: '重做', accelerator: 'Shift+CmdOrCtrl+Z', click: edit(redo, 'redo') },
      { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
    ] },
    { label: '顯示', submenu: [
      { label: '放大', accelerator: 'CmdOrCtrl+=', click: () => zoomBy(1.15) },
      { label: '縮小', accelerator: 'CmdOrCtrl+-', click: () => zoomBy(1 / 1.15) },
      { label: '符合寬度', accelerator: 'CmdOrCtrl+0', click: () => fitWidth() },
      { type: 'separator' },
      { label: '顯示／隱藏 Claude', accelerator: 'CmdOrCtrl+J', click: () => toggleChat() },
      { label: '目錄與縮圖', accelerator: 'CmdOrCtrl+Shift+T', click: () => toggleThumbs() },
      { label: '跳到頁碼…', accelerator: 'CmdOrCtrl+G', click: () => focusPage() },
      { label: '全文搜尋', accelerator: 'CmdOrCtrl+F', click: () => openSearch() },
    ] },
  ]).then(() => { S.menuSet = true; }).catch(() => { });
}

async function start() {
  $('#bar').classList.remove('hide');
  const names = ['db', 'user', 'sample', 'assets', 'downloads'];
  const got = await Promise.all(names.map((n) => claude.use(n).catch(() => null)));
  names.forEach((n, i) => { S[n] = got[i]; });
  S.uid = S.user ? await S.user.id().catch(() => null) : null;
  buildChrome();
  showHome();
  if (S.desktop) Mirror.init();
  window.addEventListener('beforeunload', () => { if (S.store) S.store.flush(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.store) S.store.flush(); });
}

/* ================= chrome (toolbar, chat panel) ================= */
function buildChrome() {
  const tools = $('#tools');
  for (const [k, label, key, d] of TOOLS) {
    const b = el('button', { class: 'ico', 'data-tool': k, title: `${label}（${key}）`, 'aria-label': label, onclick: () => setTool(k) });
    b.append(icon(d)); tools.append(b);
  }
  $('#penW').onchange = (e) => { S.penW = +e.target.value; };
  $('#homeBtn').onclick = () => showHome();
  $('#zoomIn').onclick = () => zoomBy(1.15);
  $('#zoomOut').onclick = () => zoomBy(1 / 1.15);
  $('#zoomFit').onclick = () => fitWidth();
  $('#undoBtn').onclick = undo; $('#redoBtn').onclick = redo;
  $('#chatBtn').onclick = toggleChat;
  $('#helpBtn').onclick = () => $('#help').classList.remove('hide');
  $('#helpX').onclick = () => $('#help').classList.add('hide');
  $('#help').addEventListener('click', (e) => { if (e.target.id === 'help') $('#help').classList.add('hide'); });
  $('#thumbBtn').onclick = toggleThumbs;
  $('#pageIn').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const n = parseInt(e.target.value, 10); if (n >= 1 && n <= S.pages.length) { view().focus({ preventScroll: true }); goPage(n - 1); } else { toast('請輸入 1 到 ' + S.pages.length + ' 之間的頁碼'); e.target.select(); } }
    if (e.key === 'Escape') { e.target.value = S.curPage + 1; view().focus({ preventScroll: true }); }
  });
  $('#pageIn').addEventListener('focus', (e) => e.target.select());
  for (const b of document.querySelectorAll('#side .tabs button')) b.onclick = () => sideTab(b.dataset.t);
  let st;
  $('#sIn').addEventListener('input', (e) => { clearTimeout(st); st = setTimeout(() => runSearch(e.target.value), 220); });
  $('#sIn').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (S.sq !== e.target.value) runSearch(e.target.value); else stepSearch(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') { e.preventDefault(); view().focus({ preventScroll: true }); } });
  $('#sPrev').onclick = () => stepSearch(-1); $('#sNext').onclick = () => stepSearch(1);
  $('#dictX').onclick = closeDict;
  $('#chat').append($('#chatTpl').content.cloneNode(true));
  $('#model').onchange = (e) => { S.model = e.target.value; };
  $('#guideBtn').onclick = toggleGuide;
  $('#moreBtn').onclick = (e) => moreMenu(e.currentTarget);
  $('#quoteX').onclick = () => setQuote(null);
  $('#qChips').onclick = (e) => { const a = e.target.dataset.act; if (!a || !S.quoteSel) return; const q = S.quoteSel; setQuote(null); if (q.region) ask(a, { region: q.region }); else ask(a, { sel: q }); };
  const ta = $('#askIn');
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  $('#sendBtn').onclick = () => { if (S.busy) S.busy.ctl.abort(); else send(); };
  $('#chatBtn').classList.add('on');
  setTool('select');
  bindViewer();
  bindHome();
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', (e) => {
    if (!$('#pop').contains(e.target)) hidePop();
    if (!$('#selBar').contains(e.target) && !e.target.closest('.textLayer')) hideSelBar();
    if (!$('#dict').contains(e.target) && !$('#selBar').contains(e.target) && !$('#pop').contains(e.target)) closeDict();
  }, true);
}

function setTool(t) {
  if (t !== 'select' && t !== 'box' && !canEdit() && S.paper) { toast('筆記還在從雲端載入，稍等一下'); t = 'select'; }
  S.tool = t;
  document.body.className = 't-' + t;
  for (const b of document.querySelectorAll('#tools button')) { b.classList.toggle('on', b.dataset.tool === t); b.disabled = b.dataset.tool !== 'select' && b.dataset.tool !== 'box' && !!S.paper && !canEdit(); }
  const type = TOOL_TYPE[t];
  const sw = $('#swatches'); sw.textContent = '';
  if (type) for (const c of COLORS[type]) {
    const b = el('button', { title: c, 'aria-label': '顏色 ' + c, style: `background:${c}`, class: S.color[type] === c ? 'on' : '', onclick: () => { S.color[type] = c; setTool(t); } });
    sw.append(b);
  }
  $('#penW').classList.toggle('hide', t !== 'pen');
  if (t !== 'select') { selectItem(null); }
  if (t !== 'box') clearBox();
}

function onKey(e) {
  if (!$('#dlg').classList.contains('hide')) { if (e.key === 'Escape') $('#dlgNo').click(); return; }
  if (e.key === 'Escape' && !$('#help').classList.contains('hide')) { $('#help').classList.add('hide'); return; }
  if (e.key === 'Escape' && !$('#dict').classList.contains('hide')) { closeDict(); return; }
  if (e.key === 'Escape') { hidePop(); hideSelBar(); closeNote(true); clearBox(); if (S.tool !== 'select') setTool('select'); selectItem(null); return; }
  if (isTyping()) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'g' && !S.menuSet) { e.preventDefault(); focusPage(); return; }
  if (mod && e.key.toLowerCase() === 'f' && !S.menuSet) { e.preventDefault(); openSearch(); return; }
  if (mod && e.key.toLowerCase() === 'z' && !S.menuSet) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (!S.paper || mod || e.altKey) return;
  const k = e.key.toLowerCase();
  const t = TOOLS.find((x) => x[2].toLowerCase() === k);
  if (t) { setTool(t[0]); e.preventDefault(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && S.selId) { deleteItem(S.selId); e.preventDefault(); }
  if (e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) return;
}

/* ================= home: cloud library ================= */
const paperRef = (id) => S.db.doc(`data/users/${S.uid}/${id}`);
const MAX_PDF = 32 * 1024 * 1024;

function bindHome() {
  $('#uploadBtn').onclick = () => $('#fileIn').click();
  $('#fileIn').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; uploadFiles(fs); };
  $('#libQ').addEventListener('input', () => renderPapers());
  const ov = $('#dropOv');
  let depth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  document.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; ov.classList.remove('hide'); });
  document.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  document.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) ov.classList.add('hide'); });
  document.addEventListener('drop', (e) => {
    e.preventDefault(); depth = 0; ov.classList.add('hide');
    const fs = [...(e.dataTransfer?.files || [])];
    if (fs.length) uploadFiles(fs);
  });
}

async function showHome() {
  if (S.paper) await closeDoc();
  $('#reader').classList.add('hide');
  $('#home').classList.remove('hide');
  $('#bar').classList.add('home');
  hideSelBar(); hidePop();
  watchPapers();
  refreshUsage();
  Mirror.renderCard();
}

function watchPapers() {
  const box = $('#papers');
  if (!dbOK()) {
    box.textContent = '';
    box.append(el('div', { class: 'empty' }, S.uid ? '雲端資料暫時無法使用。' : '要先登入 Claude 才能使用雲端書櫃。'));
    return;
  }
  if (S.papersUnsub) return renderPapers();
  if (!S.papers) { box.textContent = ''; box.append(el('div', { class: 'empty' }, '讀取中…')); }
  const t = setTimeout(() => { if (!S.papersLive) { $('#libNote').textContent = '暫時連不上雲端，清單可能不是最新的。'; if (!S.papers) { box.textContent = ''; box.append(el('div', { class: 'empty' }, '暫時連不上雲端，請確認網路。')); } } }, 10000);
  S.papersUnsub = S.db.collection('data/users/' + S.uid).onSnapshot((snap) => {
    if (!snap.metadata.fromCache) { S.papersLive = true; clearTimeout(t); $('#libNote').textContent = ''; }
    S.papers = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((d) => d.kind === 'paper' && d.asset);
    renderPapers();
    Mirror.onPapers();
  }, (e) => { clearTimeout(t); S.papersUnsub = null; $('#libNote').textContent = '雲端連線中斷，重新整理頁面後再試。'; });
}

function renderPapers() {
  const box = $('#papers');
  if (!S.papers) return;
  const q = $('#libQ').value.trim().toLowerCase();
  const list = S.papers.filter((p) => !q || (p.title || '').toLowerCase().includes(q) || (p.fileName || '').toLowerCase().includes(q))
    .sort((a, b) => (b.lastOpened || 0) - (a.lastOpened || 0));
  $('#paperCount').textContent = S.papers.length ? S.papers.length + ' 篇' : '';
  box.textContent = '';
  if (!S.papers.length) { box.append(el('div', { class: 'empty' }, '書櫃還是空的。按「上傳 PDF」加入第一篇論文，之後在 iPad、iPhone、Mac 都能打開。')); return; }
  if (!list.length) { box.append(el('div', { class: 'empty' }, '找不到符合的論文。')); return; }
  for (const p of list) {
    const bits = [p.pages ? p.pages + ' 頁' : '', when(p.lastOpened), p.annCount ? p.annCount + ' 個筆記' : '', p.msgCount ? p.msgCount + ' 則對話' : ''].filter(Boolean);
    const row = el('div', { class: 'row' },
      el('button', { class: 'open', onclick: () => openPaper(p) },
        el('div', { class: 't', text: p.title || p.fileName }),
        el('div', { class: 's', text: bits.join(' · ') + (p.protected ? ' · 🔒 受保護' : '') })),
      el('button', { class: 'ico', title: '更多', 'aria-label': '更多', onclick: (e) => paperMenu(e.currentTarget, p) }, icon('M6 12h.01M12 12h.01M18 12h.01')));
    box.append(row);
  }
}

async function refreshUsage() {
  const m = $('#usage');
  if (!S.assets) { m.textContent = ''; return; }
  try {
    const { usage } = await withTimeout(S.assets.list(), 10000);
    const mb = (b) => (b / 1048576 >= 100 ? Math.round(b / 1048576) : (b / 1048576).toFixed(1)) + ' MB';
    const pct = Math.min(100, (usage.bytes / usage.maxBytes) * 100);
    m.textContent = '';
    m.append(el('div', { class: 'ub' }, el('i', { style: `width:${pct.toFixed(1)}%` })),
      el('div', { class: 's', text: `PDF 空間：已用 ${mb(usage.bytes)} / ${mb(usage.maxBytes)}（${pct < 1 ? '不到 1' : Math.round(pct)}%）` }));
    if (pct > 85) m.append(el('div', { class: 's', style: 'color:var(--h-coral)', text: '空間快滿了。可以把讀完的論文先下載備份，再從書櫃刪除。' }));
  } catch (e) { m.textContent = ''; }
}

function paperMenu(anchor, p) {
  const acts = [
    ['改名稱', () => renamePaper(p)],
    ['下載含筆記的 PDF', () => exportPdf(p, true)],
    ['下載原始 PDF', () => exportPdf(p, false)],
  ];
  if (Mirror.on && Mirror.pathOf(p.id)) acts.push(['在 Finder 中顯示', () => S.desktop.shell.showItemInFolder(Mirror.pathOf(p.id)).catch(() => toast('找不到檔案'))]);
  acts.push(null, ['從書櫃刪除…', () => deletePaper(p), true]);
  showPop(anchor.getBoundingClientRect(), acts);
}

async function renamePaper(p) {
  const v = await promptDlg('論文名稱', p.title || p.fileName || '');
  if (v == null || !v.trim() || v.trim() === p.title) return;
  try { await paperRef(p.id).update({ title: v.trim() }); } catch (e) { toast('改名失敗，請再試一次'); }
}

async function deletePaper(p) {
  const extra = Mirror.on && Mirror.pathOf(p.id) ? '\n\nAdobe 同步資料夾裡的那份 PDF 會移到垃圾桶。' : '';
  if (!(await confirmDlg('從書櫃刪除？', `「${p.title || p.fileName}」的 PDF、所有筆記、對話和導讀卡都會從雲端刪除，iPad、iPhone、Mac 上都會消失，無法復原。\n\n如果想留著，先用「下載含筆記的 PDF」存一份。${extra}`, '刪除'))) return;
  toast('刪除中…', 20000);
  try {
    for (const sub of ['ann', 'chat', 'notes']) {
      const snap = await paperRef(p.id).collection(sub).get().catch(() => ({ docs: [] }));
      for (const d of snap.docs) await paperRef(p.id).collection(sub).doc(d.id).delete();
    }
    await paperRef(p.id).delete();
    if (S.assets) await S.assets.delete(p.asset).catch(() => { });
    dropCached(p.asset);
    await Mirror.forget(p.id, true);
    toast('已刪除'); refreshUsage();
  } catch (e) { toast('刪除沒有完成，請再試一次'); }
}

/* ---------- upload ---------- */
async function uploadFiles(files) {
  const pdfs = files.filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
  if (!pdfs.length) return toast('只能上傳 PDF 檔');
  if (pdfs.length < files.length) toast('只會上傳其中的 PDF 檔');
  let last = null;
  for (let i = 0; i < pdfs.length; i++) {
    const r = await uploadOne(pdfs[i], pdfs.length > 1 ? `（${i + 1}/${pdfs.length}）` : '');
    if (r) last = r;
  }
  refreshUsage();
  if (last && pdfs.length === 1) openPaper(last);
  else if (last) toast(`已加入書櫃`);
}

async function sha256Bytes(bytes) {
  const b = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

function fpOf(texts, dims, name) {
  const t = texts.join('').replace(/\s+/g, '').toLowerCase().slice(0, 20000);
  if (t.length >= 200) return sha256('txt:' + t).then((h) => 'txt:' + h);
  return sha256(dims + '|' + name).then((h) => 'scan:' + h);
}

/* read a PDF once: page count, fingerprint, title, annotations, protection */
async function inspectPdf(bytes, name) {
  const out = { items: [], protected: null, signed: false, scanned: false, pages: 0, fp: '', title: '' };
  try { const doc = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false }); const info = PdfAnn.parse(doc); uniqueIds(info.items); out.items = info.items; out.signed = info.signed; }
  catch (e) { out.protected = /encrypt/i.test(String(e && e.message)) ? 'encrypted' : 'broken'; }
  let pdf;
  try { pdf = await pdfjsLib.getDocument({ data: bytes.slice(), CMapReaderFactory: CMapFactory, useWorkerFetch: false, isEvalSupported: false }).promise; }
  catch (e) { out.error = e && e.name === 'PasswordException' ? 'password' : 'broken'; return out; }
  try {
    const n = pdf.numPages; out.pages = n;
    const texts = [], dims = [];
    for (let i = 0; i < Math.min(3, n); i++) { const pg = await pdf.getPage(i + 1); texts.push(joinText(await pg.getTextContent())); const v = pg.getViewport({ scale: 1 }); dims.push(Math.round(v.width) + 'x' + Math.round(v.height)); }
    out.fp = await fpOf(texts, n + '|' + dims.join(','), name);
    const picks = [...new Set([0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1].filter((i) => i >= 0 && i < n))];
    let chars = 0;
    for (const i of picks) { const tc = await (await pdf.getPage(i + 1)).getTextContent(); chars += tc.items.reduce((a, it) => a + (it.str ? it.str.replace(/\s/g, '').length : 0), 0); }
    out.scanned = chars < 30 * picks.length;
    let meta = {}; try { meta = (await pdf.getMetadata()).info || {}; } catch (e) { }
    const mt = typeof meta.Title === 'string' ? meta.Title.trim() : '';
    out.title = mt.length > 8 && !/^(microsoft word|untitled|document)/i.test(mt) ? mt : stem(name);
  } finally { try { await pdf.destroy(); } catch (e) { } }
  return out;
}

async function uploadOne(f, tag) {
  if (!dbOK()) { toast('雲端暫時無法使用，請確認已登入 Claude'); return null; }
  if (!S.assets) { toast('這個裝置現在不能上傳檔案。請確認登入的是同一個 Claude 帳號。', 6000); return null; }
  if (f.size > MAX_PDF) { toast(`「${f.name}」超過 32 MB，雲端放不下。可以先用其他工具壓縮或拆成幾份。`, 7000); return null; }
  toast('讀取「' + f.name + '」' + tag + '…', 60000);
  const bytes = new Uint8Array(await f.arrayBuffer());
  const sha = await sha256Bytes(bytes);
  const known = (S.papers || []).find((p) => p.sha === sha);
  if (known) { toast('這份 PDF 已經在書櫃裡了'); return known; }
  const info = await inspectPdf(bytes, f.name);
  if (info.error === 'password') { toast('「' + f.name + '」需要密碼才能打開，目前不支援。', 6000); return null; }
  if (info.error) { toast('「' + f.name + '」無法解析，可能不是正常的 PDF。', 6000); return null; }
  $('#toast').classList.add('hide');
  const same = (S.papers || []).find((p) => p.fingerprint === info.fp);
  if (same) {
    const r = await warnDlg('書櫃裡已經有同一篇論文', `「${f.name}」看起來和書櫃裡的「${same.title || same.fileName}」是同一篇（可能是不同版本，或用其他程式加過筆記）。`, '另外新增一份', '打開書櫃那份', true);
    if (!r.ok) return same;
  }
  if (info.scanned || info.protected) {
    const lines = [];
    if (info.scanned) lines.push('・看起來是掃描檔：抽不到文字，所以不能選字、搜尋，Claude 也讀不到全文。可以用「框選」把某一塊拍給 Claude 看，也可以照常畫筆記。');
    if (info.protected) lines.push('・有保護或結構特殊：筆記照常存在雲端、各裝置都看得到，但下載的 PDF 和 Adobe 同步資料夾裡的檔案不會帶筆記。');
    const r = await warnDlg(info.scanned ? '這份 PDF 看起來是掃描檔' : '這份 PDF 有保護', '「' + f.name + '」\n\n' + lines.join('\n\n') + '\n\n要上傳嗎？', '上傳', '取消', true);
    if (!r.ok) return null;
  }
  toast('上傳「' + f.name + '」' + tag + '…', 120000);
  let up;
  try { up = await S.assets.upload(new Blob([bytes], { type: 'application/pdf' }), { type: 'application/pdf' }); }
  catch (e) {
    toast(e && e.code === 'quota_or_state' ? '雲端空間已滿，請先刪除一些讀完的論文。' : e && e.code === 'too_large' ? '檔案太大（上限 32 MB）。' : '上傳失敗，請檢查網路後再試一次。', 7000);
    return null;
  }
  putCached(up.id, bytes);
  const now = Date.now(), id = rid('p');
  const rec = { kind: 'paper', title: info.title, fileName: f.name, asset: up.id, size: up.sizeBytes, sha, fingerprint: info.fp, pages: info.pages, created: now, lastOpened: now, guide: '', summary: '', summarizedUpTo: 0, msgCount: 0, annCount: info.items.length, annTs: now, protected: info.protected, scanned: info.scanned };
  try { await paperRef(id).set(rec); }
  catch (e) {
    await S.assets.delete(up.id).catch(() => { });
    toast(e && e.code === 'quota_exceeded' ? '雲端資料已滿，請先刪除一些論文。' : '存到雲端失敗，請再試一次。', 6000);
    return null;
  }
  if (info.items.length) {
    const st = new AnnStore(id);
    for (const it of info.items) { it.ts = now; it.dev = DEV; st.queue(it.id, it.page, encItem(it)); }
    await st.flushAll();
  }
  $('#toast').classList.add('hide');
  return { id, ...rec };
}

/* ---------- PDF bytes: download once, keep a local copy on this device ---------- */
const CACHE = 'paperreader-pdf-v1';
const cacheKey = (id) => '/_blob/' + id;
async function getCached(id) { try { const c = await caches.open(CACHE); const r = await c.match(cacheKey(id)); if (r) return new Uint8Array(await r.arrayBuffer()); } catch (e) { } return null; }
async function putCached(id, bytes) {
  try {
    const c = await caches.open(CACHE);
    await c.put(cacheKey(id), new Response(bytes, { headers: { 'content-type': 'application/pdf' } }));
    let lru = []; try { lru = JSON.parse(localStorage.getItem('paperreader.lru') || '[]'); } catch (e) { }
    lru = [id, ...lru.filter((x) => x !== id)];
    for (const old of lru.slice(30)) await c.delete(cacheKey(old));
    localStorage.setItem('paperreader.lru', JSON.stringify(lru.slice(0, 30)));
  } catch (e) { }
}
async function dropCached(id) { try { const c = await caches.open(CACHE); await c.delete(cacheKey(id)); } catch (e) { } }
async function getAssetBytes(id, onPct) {
  const hit = await getCached(id);
  if (hit) return hit;
  const r = await fetch('/_blob/' + id);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const total = +r.headers.get('content-length') || 0;
  let bytes;
  if (r.body && total && onPct) {
    const rd = r.body.getReader(); const parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onPct(got / total); }
    bytes = new Uint8Array(got); let o = 0; for (const p of parts) { bytes.set(p, o); o += p.length; }
  } else bytes = new Uint8Array(await r.arrayBuffer());
  putCached(id, bytes);
  return bytes;
}

/* ---------- export ---------- */
async function annotatedPdf(p, items) {
  const base = await getAssetBytes(p.asset);
  if (p.protected) return { out: base, ok: false };
  const doc = await PDFLib.PDFDocument.load(base, { updateMetadata: false });
  await PdfAnn.apply(doc, items.map((it) => ({ ...it, dirty: false })), { paperId: p.id, pngFor: ftPng });
  const out = await doc.save();
  const chk = await pdfjsLib.getDocument({ data: out.slice(), isEvalSupported: false }).promise;
  const n = chk.numPages; await chk.destroy();
  if (n !== doc.getPageCount()) throw new Error('page count');
  return { out, ok: true };
}
async function exportPdf(p, withNotes) {
  if (!S.downloads) return toast('這個畫面不能下載檔案，請在 Claude App 或瀏覽器裡打開。', 6000);
  toast('準備檔案中…', 30000);
  try {
    let data, name = safeName(p.title || stem(p.fileName || 'paper'));
    if (withNotes) {
      if (S.paper && S.paper.id === p.id && S.store) await S.store.flushAll();
      const { items } = await fetchCloudItems(p.id);
      const r = await annotatedPdf(p, items);
      data = r.out; name += '（筆記）.pdf';
      if (!r.ok) toast('這份 PDF 有保護，下載的檔案不會帶筆記', 5000);
    } else { data = await getAssetBytes(p.asset); name += '.pdf'; }
    $('#toast').classList.add('hide');
    await S.downloads.save({ filename: name, data: new Blob([data], { type: 'application/pdf' }) });
  } catch (e) {
    if (e && e.code === 'declined') return $('#toast').classList.add('hide');
    toast(e && e.code === 'host_unavailable' ? '這個 App 不能存檔，請改用電腦或瀏覽器打開。' : '下載失敗：' + (e && e.message ? e.message : e), 6000);
  }
}
const safeName = (s) => String(s).replace(/[\/\\:*?"<>|#&'\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'paper';

/* ================= open / close ================= */
async function closeDoc() {
  if (S.store) { const st = S.store; S.store = null; st.flushAll().catch(() => { }); }
  if (S.annUnsub) { try { S.annUnsub(); } catch (e) { } S.annUnsub = null; }
  if (S.busy) S.busy.ctl.abort();
  S.openSeq++;
  try { S.io?.disconnect(); S.tio?.disconnect(); } catch (e) { }
  try { await S.pdf?.destroy(); } catch (e) { }
  Object.assign(S, { pdf: null, pages: [], items: [], undo: [], redo: [], selId: null, paper: null, texts: [], pageBytes: [], msgs: [], chunk: null, quoteSel: null, curSel: null, chatLoadFailed: false, guideErr: '', fitMode: true, notes: null, tf: null, outlinePages: null, quiz: null, indexErr: '', indexProg: '', annReady: false });
  S.synced = new Map(); S.ts = new Map();
  closeQuiz();
  $('#pages').textContent = ''; $('#thumbs').textContent = ''; $('#toc').textContent = ''; $('#msgs').textContent = ''; $('#sRes').textContent = ''; $('#sCount').textContent = ''; $('#sIn').value = ''; S.sq = ''; S.sHits = []; S.sCur = -1; closeDict(); clearBox();
  banner(''); setQuote(null); closeGuide(); updUndo(); setSave('');
}

async function openPaper(rec) {
  if (S.paper) await closeDoc();
  const seq = ++S.openSeq;
  $('#home').classList.add('hide'); $('#reader').classList.remove('hide'); $('#bar').classList.remove('home');
  $('#docTitle').textContent = rec.title || rec.fileName; setSave('');
  if (document.documentElement.classList.contains('tablet') || document.documentElement.classList.contains('phone')) { $('#chat').classList.add('hide'); $('#chatBtn').classList.remove('on'); $('#side').classList.add('hide'); }
  loading('下載論文…', 3);
  let bytes;
  try { bytes = await getAssetBytes(rec.asset, (f) => loading('下載論文…', 3 + Math.round(f * 20))); }
  catch (e) { loading(null); toast('下載不到這份 PDF，請檢查網路後再試一次。', 5000); return showHome(); }
  if (seq !== S.openSeq) return;
  S.paper = { ...rec }; S.name = rec.fileName || rec.title;
  loading('解析 PDF…', 24);
  try {
    S.pdf = await pdfjsLib.getDocument({ data: bytes.slice(), CMapReaderFactory: CMapFactory, useWorkerFetch: false, isEvalSupported: false }).promise;
  } catch (e) { loading(null); toast('這份 PDF 無法解析。', 5000); S.paper = null; return showHome(); }
  if (seq !== S.openSeq) return;
  const n = S.pdf.numPages;
  S.pages = [];
  for (let i = 0; i < n; i++) {
    const page = await S.pdf.getPage(i + 1);
    S.pages.push({ i, page, vp1: page.getViewport({ scale: 1 }), rz: 0 });
    if (i % 10 === 0) loading('解析 PDF…', 24 + Math.round((i / n) * 16));
  }
  if (seq !== S.openSeq) return;
  $('#pageCount').textContent = n;
  layoutPages();
  fitWidth(true);
  S.texts = []; S.pageBytes = [];
  for (let i = 0; i < n; i++) {
    const tc = await S.pages[i].page.getTextContent();
    S.pages[i].tc = tc;
    const t = joinText(tc);
    S.texts.push(t); S.pageBytes.push(bytesOf(t) + 12);
    if (i % 5 === 0) loading('整理全文…', 40 + Math.round((i / n) * 55));
    if (seq !== S.openSeq) return;
  }
  loading(null);
  observePages();
  $('#pageIn').value = 1; S.curPage = 0;
  if (!$('#side').classList.contains('hide')) sideTab(S.sideTab || 'toc');
  updUndo();
  view().focus({ preventScroll: true });
  setTool('select');
  if (rec.protected) banner('這份 PDF 有保護：筆記存在雲端，各裝置都看得到，但下載的 PDF 和 Adobe 同步資料夾裡的檔案不會帶筆記。');
  else if (!S.texts.join('').trim()) banner('這份 PDF 抽不出文字（可能是掃描檔），Claude 讀不到內容。可以用「框選」把某一塊拍給 Claude 看。');
  watchAnn(seq);
  dbUpdate({ lastOpened: Date.now() });
  await loadChat(seq);
  if (seq !== S.openSeq) return;
  renderMsgs();
  prepareClaude(seq);
}

function uniqueIds(items) {
  const seen = new Set();
  for (const it of items) { if (seen.has(it.id)) it.id = it.id + '~' + String(it.ref || rid('')).replace(' ', '-'); seen.add(it.id); it.v = 0; }
}

function joinText(tc) {
  let s = '';
  for (const it of tc.items) { if (it.str === undefined) continue; s += it.str; if (it.hasEOL) s += '\n'; }
  return s.replace(/-\n(?=[a-z])/g, '').replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* ================= viewer ================= */
function layoutPages() {
  const box = $('#pages'); box.textContent = '';
  for (const p of S.pages) {
    const d = el('div', { class: 'pg', 'data-i': p.i });
    const svg = sv('svg', { class: 'ann', viewBox: `0 0 ${p.vp1.width} ${p.vp1.height}`, preserveAspectRatio: 'none' });
    const tl = el('div', { class: 'textLayer' });
    const htm = el('div', { class: 'htm' });
    const cap = el('div', { class: 'cap' });
    const ssvg = sv('svg', { class: 'srch', viewBox: `0 0 ${p.vp1.width} ${p.vp1.height}`, preserveAspectRatio: 'none' });
    d.append(el('div', { class: 'ph', text: String(p.i + 1) }), svg, ssvg, tl, htm, cap);
    Object.assign(p, { el: d, svg, ssvg, tl, htm, cap, canvas: null, rz: 0, idx: null });
    bindCapture(p);
    box.append(d);
  }
  sizePages();
}
function sizePages() {
  for (const p of S.pages) {
    p.el.style.width = Math.floor(p.vp1.width * S.zoom) + 'px';
    p.el.style.height = Math.floor(p.vp1.height * S.zoom) + 'px';
    p.el.style.setProperty('--z', S.zoom);
  }
  $('#zoomTxt').textContent = Math.round(S.zoom * 100) + '%';
}
function observePages() {
  S.io = new IntersectionObserver((ents) => {
    for (const e of ents) { const p = S.pages[+e.target.dataset.i]; p.vis = e.isIntersecting; if (p.vis) renderPage(p); }
    prune();
  }, { root: view(), rootMargin: '900px 0px' });
  for (const p of S.pages) S.io.observe(p.el);
}
function prune() {
  const live = S.pages.filter((p) => p.canvas);
  if (live.length <= 14) return;
  for (const p of live) if (!p.vis && Math.abs(p.i - S.curPage) > 6) { p.canvas.remove(); p.canvas = null; p.rz = 0; p.tl.textContent = ''; }
}
async function renderPage(p) {
  if (p.rz === S.zoom || p.busy) return;
  p.busy = true;
  const z = S.zoom, seq = S.openSeq;
  try {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vp = p.page.getViewport({ scale: z * dpr });
    const c = document.createElement('canvas'); c.className = 'c';
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    const task = p.page.render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: vp, annotationMode: pdfjsLib.AnnotationMode.DISABLE });
    await task.promise;
    if (seq !== S.openSeq) return;
    if (p.canvas) p.canvas.replaceWith(c); else p.el.prepend(c);
    p.canvas = c;
    const ph = p.el.querySelector('.ph'); if (ph) ph.remove();
    if (!p.tc) p.tc = await p.page.getTextContent();
    p.tl.textContent = '';
    p.tl.style.setProperty('--scale-factor', z);
    const divs = [];
    await pdfjsLib.renderTextLayer({ textContentSource: p.tc, container: p.tl, viewport: p.page.getViewport({ scale: z }), textDivs: divs }).promise;
    p.textDivs = divs;
    p.rz = z;
    if (S.sHits && S.sHits.length) drawSearch(p);
  } catch (e) { console.warn('render', e); }
  finally { p.busy = false; }
  if (S.zoom !== z && p.vis && seq === S.openSeq) renderPage(p);
}
function setZoom(z, keep = true) {
  z = Math.max(0.4, Math.min(4, z));
  const v = view();
  const cp = S.pages[S.curPage];
  const off = cp ? (v.scrollTop - cp.el.offsetTop) / S.zoom : 0;
  S.zoom = z; sizePages();
  if (keep && cp) v.scrollTop = cp.el.offsetTop + off * z;
  for (const p of S.pages) if (p.vis) renderPage(p);
}
function zoomBy(f) { if (S.paper) { S.fitMode = false; setZoom(S.zoom * f); } }
function fitWidth(first) {
  if (!S.pages.length) return;
  S.fitMode = true;
  const w = Math.max(...S.pages.map((p) => p.vp1.width));
  setZoom((view().clientWidth - 44) / w, !first);
}
function goPage(i, y) {
  i = Math.max(0, Math.min(S.pages.length - 1, i));
  const p = S.pages[i]; if (!p) return;
  let top = p.el.offsetTop - 12;
  if (y != null) top = p.el.offsetTop + p.vp1.convertToViewportPoint(0, y)[1] * S.zoom - 24;
  view().scrollTo({ top, behavior: 'instant' });
}
function onScroll() {
  const v = view(), mid = v.scrollTop + v.clientHeight * 0.3;
  let cur = 0;
  for (const p of S.pages) { if (p.el.offsetTop <= mid) cur = p.i; else break; }
  if (cur !== S.curPage) { S.curPage = cur; markThumb(); }
  if (document.activeElement !== $('#pageIn')) $('#pageIn').value = cur + 1;
}
function toggleChat() { const c = $('#chat'); c.classList.toggle('hide'); $('#chatBtn').classList.toggle('on', !c.classList.contains('hide')); if (S.paper && S.fitMode && !document.documentElement.matches('.tablet,.phone')) requestAnimationFrame(() => fitWidth()); }
function focusPage() { if (!S.paper) return; const i = $('#pageIn'); i.focus(); i.select(); }
function toggleThumbs() {
  const t = $('#side'); t.classList.toggle('hide');
  if (!t.classList.contains('hide')) sideTab(S.sideTab || 'toc');
  if (S.paper && S.fitMode && !document.documentElement.matches('.tablet,.phone')) requestAnimationFrame(() => fitWidth());
}
function sideTab(t) {
  S.sideTab = t;
  for (const b of document.querySelectorAll('#side .tabs button')) b.classList.toggle('on', b.dataset.t === t);
  $('#toc').classList.toggle('hide', t !== 'toc'); $('#thumbs').classList.toggle('hide', t !== 'thumbs'); $('#srch').classList.toggle('hide', t !== 'search');
  if (t === 'search') setTimeout(() => { $('#sIn').focus(); $('#sIn').select(); }, 0);
  if (t === 'thumbs' && !$('#thumbs').childElementCount && S.pages.length) buildThumbs();
  if (t === 'toc' && !$('#toc').childElementCount && S.pdf) buildOutline();
}
async function buildOutline() {
  const box = $('#toc'); box.textContent = '';
  let ol = null;
  try { ol = await S.pdf.getOutline(); } catch (e) { }
  if (!ol || !ol.length) {
    box.append(el('div', { class: 'tocEmpty', text: '這份 PDF 沒有內建目錄。可以打開導讀卡，點「章節地圖」裡的頁碼跳轉。' }),
      el('div', { style: 'padding:0 10px' }, el('button', { class: 'btn', onclick: () => { if ($('#chat').classList.contains('hide')) toggleChat(); toggleGuide(); } }, '看導讀卡')));
    return;
  }
  const add = (items, d) => {
    for (const it of items) {
      if (it.dest) box.append(el('button', { class: 'toc d' + Math.min(d, 1), style: `padding-left:${8 + d * 14}px`, title: it.title || '', onclick: () => jumpDest(it.dest) }, it.title || '（無標題）'));
      else box.append(el('div', { class: 'toc d' + Math.min(d, 1), style: `padding-left:${8 + d * 14}px;color:var(--mute)`, text: it.title || '' }));
      if (it.items && it.items.length) add(it.items, d + 1);
    }
  };
  add(ol, 0);
}
async function jumpDest(dest) {
  try {
    if (typeof dest === 'string') dest = await S.pdf.getDestination(dest);
    if (!Array.isArray(dest)) throw new Error('dest');
    const ref = dest[0];
    const idx = typeof ref === 'number' ? ref : await S.pdf.getPageIndex(ref);
    const kind = dest[1] && dest[1].name;
    let y = null;
    if (kind === 'XYZ' && typeof dest[3] === 'number') y = dest[3];
    else if ((kind === 'FitH' || kind === 'FitBH') && typeof dest[2] === 'number') y = dest[2];
    goPage(idx, y == null ? undefined : y);
  } catch (e) { toast('跳不到這個章節'); }
}
function buildThumbs() {
  const t = $('#thumbs');
  S.tio = new IntersectionObserver(async (ents) => {
    for (const e of ents) if (e.isIntersecting && !e.target.dataset.done) {
      e.target.dataset.done = 1;
      const p = S.pages[+e.target.dataset.i];
      const vp = p.page.getViewport({ scale: 192 / p.vp1.width });
      const c = e.target.querySelector('canvas'); c.width = vp.width; c.height = vp.height;
      try { await p.page.render({ canvasContext: c.getContext('2d'), viewport: vp, annotationMode: pdfjsLib.AnnotationMode.DISABLE }).promise; } catch (x) { }
    }
  }, { root: t, rootMargin: '400px 0px' });
  for (const p of S.pages) {
    const c = el('canvas', { style: `aspect-ratio:${p.vp1.width}/${p.vp1.height}` });
    const b = el('button', { 'data-i': p.i, onclick: () => goPage(p.i) }, c, String(p.i + 1));
    t.append(b); S.tio.observe(b);
  }
  markThumb();
}
function markThumb() {
  for (const b of document.querySelectorAll('#thumbs button')) b.classList.toggle('on', +b.dataset.i === S.curPage);
}

/* coordinates */
function toPdf(p, cx, cy) { const r = p.el.getBoundingClientRect(); return p.vp1.convertToPdfPoint((cx - r.left) / S.zoom, (cy - r.top) / S.zoom); }
const c1 = (p, x, y) => p.vp1.convertToViewportPoint(x, y);
function pageAt(cx, cy) {
  for (const p of S.pages) { const r = p.el.getBoundingClientRect(); if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) return p; }
  return null;
}
function cssRectOf(p, r) { // pdf rect -> % box
  const a = c1(p, r[0], r[1]), b = c1(p, r[2], r[3]);
  const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]);
  return { l: (x / p.vp1.width) * 100, t: (y / p.vp1.height) * 100, w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
}

/* ================= annotation drawing ================= */
function redrawAll() { for (const p of S.pages) drawAnn(p); }
function drawAnn(p) {
  if (!p.svg) return;
  p.svg.textContent = ''; p.htm.textContent = '';
  for (const it of S.items) {
    if (it.page !== p.i) continue;
    const sel = it.id === S.selId;
    if (it.type === 'highlight' || (it.type === 'other' && it.quads)) {
      const isHl = it.type === 'highlight';
      for (const q of it.quads) {
        const pts = [[q[0], q[1]], [q[2], q[3]], [q[6], q[7]], [q[4], q[5]]].map(([x, y]) => c1(p, x, y).join(',')).join(' ');
        if (isHl) p.svg.append(sv('polygon', { points: pts, fill: rgb2css(it.color), class: 'hl', 'fill-opacity': Math.min(1, it.opacity ?? 1) * 0.9 }));
        else if (it.subtype === 'StrikeOut') { const a = c1(p, (q[0] + q[4]) / 2, (q[1] + q[5]) / 2), b = c1(p, (q[2] + q[6]) / 2, (q[3] + q[7]) / 2); p.svg.append(sv('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: rgb2css(it.color), 'stroke-width': 1.2 })); }
        else { const a = c1(p, q[4], q[5]), b = c1(p, q[6], q[7]); p.svg.append(sv('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: rgb2css(it.color), 'stroke-width': 1.2, 'stroke-dasharray': '2 1.5' })); }
      }
    } else if (it.type === 'underline') {
      for (const q of it.quads) {
        const h = Math.abs(q[1] - q[5]) || 10, t = Math.max(0.6, h / 15);
        const a = c1(p, q[4], q[5] + t), b = c1(p, q[6], q[7] + t);
        p.svg.append(sv('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: rgb2css(it.color), 'stroke-width': t }));
      }
    } else if (it.type === 'ink') {
      for (const path of it.paths) {
        const pts = []; for (let k = 0; k + 1 < path.length; k += 2) pts.push(c1(p, path[k], path[k + 1]).join(','));
        p.svg.append(sv('polyline', { points: pts.join(' '), fill: 'none', stroke: rgb2css(it.color), 'stroke-width': it.width || 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-opacity': it.opacity ?? 1 }));
      }
    } else if (it.type === 'freetext') {
      const r = cssRectOf(p, it.rect);
      const d = el('div', { class: 'ft' + (sel ? ' sel' : ''), 'data-id': it.id, style: `left:${r.l}%;top:${r.t}%;width:calc(var(--z)*${r.w}px);min-height:calc(var(--z)*${r.h}px);font-size:calc(var(--z)*${it.fontSize || 11}px);color:${rgb2css(it.color)}` });
      d.textContent = it.text || '';
      bindBox(d, it);
      d.addEventListener('dblclick', (e) => { e.stopPropagation(); editFT(it.id); });
      p.htm.append(d);
    } else if (it.type === 'note') {
      const r = cssRectOf(p, [it.rect[0], it.rect[1], it.rect[0] + 20, it.rect[1] + 20]);
      const d = el('div', { class: 'nt' + (sel ? ' sel' : ''), 'data-id': it.id, title: it.text || '便利貼', style: `left:${r.l}%;top:${r.t}%;width:calc(var(--z)*20px);height:calc(var(--z)*20px);background:${rgb2css(it.color)}` });
      d.append(icon(NOTE_ICON));
      bindBox(d, it, () => openNote(it.id));
      p.htm.append(d);
    }
    if (it.type === 'other' && !it.quads) {
      const r = cssRectOf(p, it.rect);
      const d = el('div', { class: 'ot' + (sel ? ' sel' : ''), 'data-id': it.id, title: (OTHER_NAME[it.subtype] || it.subtype) + (it.text ? '：' + it.text : ''), style: `left:${r.l}%;top:${r.t}%;width:calc(var(--z)*${r.w}px);height:calc(var(--z)*${r.h}px)` });
      d.append(el('span', { text: OTHER_NAME[it.subtype] || it.subtype }));
      bindBox(d, it);
      p.htm.append(d);
    }
    if (sel && (it.type === 'highlight' || it.type === 'underline' || it.type === 'ink' || (it.type === 'other' && it.quads))) {
      const b = it.quads ? PdfAnn.quadsBounds(it.quads) : PdfAnn.pathsBounds(it.paths, (it.width || 1.5) + 2);
      const a = c1(p, b[0], b[1]), c = c1(p, b[2], b[3]);
      p.svg.append(sv('rect', { x: Math.min(a[0], c[0]) - 2, y: Math.min(a[1], c[1]) - 2, width: Math.abs(c[0] - a[0]) + 4, height: Math.abs(c[1] - a[1]) + 4, fill: 'none', stroke: '#1f5fbf', 'stroke-width': 1, 'stroke-dasharray': '3 2' }));
    }
  }
}
const pageOfId = (id) => S.items.find((x) => x.id === id)?.page;
function redrawPage(i) { if (S.pages[i]) drawAnn(S.pages[i]); }

/* boxes: select, drag-move */
function bindBox(d, it, onClick) {
  d.addEventListener('pointerdown', (e) => {
    if (S.tool === 'eraser') { e.stopPropagation(); deleteItem(it.id); return; }
    if (S.tool !== 'select' || d.isContentEditable || e.button !== 0) return;
    const movable = it.type !== 'other';
    e.stopPropagation(); e.preventDefault();
    const p = S.pages[it.page];
    const start = toPdf(p, e.clientX, e.clientY);
    let moved = false; const before = snapshot();
    const orig = it.rect.slice();
    d.setPointerCapture(e.pointerId);
    const mv = (ev) => {
      const cur = toPdf(p, ev.clientX, ev.clientY);
      const dx = cur[0] - start[0], dy = cur[1] - start[1];
      if (!moved && Math.hypot(dx, dy) * S.zoom < 3) return;
      if (!canEdit() || !movable) return;
      moved = true;
      it.rect = [orig[0] + dx, orig[1] + dy, orig[2] + dx, orig[3] + dy];
      const r = cssRectOf(p, it.type === 'note' ? [it.rect[0], it.rect[1], it.rect[0] + 20, it.rect[1] + 20] : it.rect);
      d.style.left = r.l + '%'; d.style.top = r.t + '%';
    };
    const up = () => {
      d.removeEventListener('pointermove', mv); d.removeEventListener('pointerup', up);
      if (moved) { touch(it); S.undo.push(before); S.redo = []; afterChange(); }
      else { selectItem(it.id, d.getBoundingClientRect()); if (onClick) onClick(); }
    };
    d.addEventListener('pointermove', mv); d.addEventListener('pointerup', up);
  });
}

/* ================= edits / undo ================= */
const snapshot = () => JSON.stringify({ items: S.items, deleted: [...S.deleted] });
function restore(s) { const o = JSON.parse(s); S.items = o.items; S.deleted = new Set(o.deleted); }
function touch(it) { it.dirty = true; it.v = (it.v || 0) + 1; }
function commit(fn) {
  if (!canEdit()) return;
  const before = snapshot();
  fn();
  S.undo.push(before); if (S.undo.length > 150) S.undo.shift();
  S.redo = [];
  afterChange();
}
function afterChange() { redrawAll(); updUndo(); syncLocal(); }
function undo() { if (!S.undo.length || !canEdit()) return; S.redo.push(snapshot()); restore(S.undo.pop()); selectItem(null); afterChange(); }
function redo() { if (!S.redo.length || !canEdit()) return; S.undo.push(snapshot()); restore(S.redo.pop()); selectItem(null); afterChange(); }
function updUndo() { $('#undoBtn').disabled = !S.undo.length; $('#redoBtn').disabled = !S.redo.length; }
function newItem(o) { return { id: rid('cr-'), author: '我', text: '', ref: null, dirty: true, v: 1, opacity: 1, ...o }; }
function deleteItem(id) {
  const it = S.items.find((x) => x.id === id); if (!it) return;
  if (!canEdit()) return;
  commit(() => { S.items = S.items.filter((x) => x.id !== id); if (it.ref) S.deleted.add(it.ref); });
  if (S.selId === id) selectItem(null);
  hidePop();
}
function recolor(id, hex) {
  commit(() => { const it = S.items.find((x) => x.id === id); if (it) { it.color = hex2rgb(hex); touch(it); } });
}
function selectItem(id, rect) {
  const prev = S.selId; S.selId = id;
  if (prev != null && pageOfId(prev) != null) redrawPage(pageOfId(prev));
  if (id != null) redrawPage(pageOfId(id));
  if (id == null) return;
  const it = S.items.find((x) => x.id === id);
  if (!it || it.type === 'note') return;
  const acts = [];
  if (canEdit()) {
    const palette = COLORS[it.type] || (it.type === 'other' ? null : null);
    if (palette) acts.push(['__colors', palette.map((c) => [c, () => recolor(id, c)])]);
  }
  if (it.type === 'highlight' || it.type === 'underline') {
    const txt = textInQuads(S.pages[it.page], it.quads);
    if (txt) acts.push(['問 Claude 這段', () => ask('explain', { sel: { text: txt, quads: [{ page: it.page, quads: it.quads }] } })]);
  }
  if (it.type === 'freetext' && canEdit()) acts.push(['編輯文字', () => editFT(id)]);
  if (it.text && it.type !== 'freetext') acts.push(['看註解內容', () => toast(it.text, 6000)]);
  if (canEdit()) { acts.push(null); acts.push(['刪除', () => deleteItem(id), true]); }
  if (rect) showPop(rect, acts);
}

function textInQuads(p, quads) {
  if (!p || !p.tc) return '';
  const bs = quads.map((q) => PdfAnn.quadsBounds([q]));
  const out = [];
  for (const t of p.tc.items) {
    if (!t.str || !t.str.trim()) continue;
    const x = t.transform[4], y = t.transform[5], w = t.width, h = t.height || Math.hypot(t.transform[2], t.transform[3]);
    const cx = x + w / 2, cy = y + h / 2;
    if (bs.some((b) => cx >= b[0] - 2 && cx <= b[2] + 2 && cy >= b[1] - 2 && cy <= b[3] + 2)) out.push(t.str);
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

/* hit testing in pdf coords */
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function hit(i, x, y, tol = 3) {
  const list = S.items.filter((it) => it.page === i);
  for (let k = list.length - 1; k >= 0; k--) {
    const it = list[k];
    if (it.quads) { for (const q of it.quads) { const b = PdfAnn.quadsBounds([q]); if (x >= b[0] - 1 && x <= b[2] + 1 && y >= b[1] - 1 && y <= b[3] + 1) return it; } }
    else if (it.type === 'ink') {
      for (const p of it.paths) for (let j = 0; j + 3 < p.length; j += 2) if (segDist(x, y, p[j], p[j + 1], p[j + 2], p[j + 3]) <= (it.width || 1.5) / 2 + tol) return it;
    } else if (it.rect) {
      const r = it.type === 'note' ? [it.rect[0], it.rect[1], it.rect[0] + 20, it.rect[1] + 20] : it.rect;
      if (x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]) return it;
    }
  }
  return null;
}

/* ================= pointer tools (pen, eraser, text, note) ================= */
function bindCapture(p) {
  const cap = p.cap;
  // iPad: keep Safari from turning a quick Pencil stroke into a scroll or a text selection
  const stop = (e) => { if (e.cancelable) e.preventDefault(); };
  cap.addEventListener('touchstart', stop, { passive: false });
  cap.addEventListener('touchmove', stop, { passive: false });
  cap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.pointerType === 'pen') S.sawPen = true;
    // once a Pencil has been used, a finger scrolls the page instead of drawing
    if (e.pointerType === 'touch' && S.sawPen && S.tool !== 'box') { e.preventDefault(); return panWith(cap, e); }
    if (S.tool === 'box') { e.preventDefault(); return startBox(p, e); }
    if (!canEdit()) return;
    e.preventDefault();
    if (S.tool === 'highlight' || S.tool === 'underline') return dragMark(p, e);
    const [x, y] = toPdf(p, e.clientX, e.clientY);
    if (S.tool === 'pen') {
      const pts = [x, y];
      const line = sv('polyline', { fill: 'none', stroke: S.color.ink, 'stroke-width': S.penW, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      p.svg.append(line);
      const draw = () => { const a = []; for (let k = 0; k < pts.length; k += 2) a.push(c1(p, pts[k], pts[k + 1]).join(',')); line.setAttribute('points', a.join(' ')); };
      draw();
      cap.setPointerCapture(e.pointerId);
      const mv = (ev) => {
        for (const ce of (ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev])) {
          const [a, b] = toPdf(p, ce.clientX, ce.clientY);
          if (Math.hypot(a - pts[pts.length - 2], b - pts[pts.length - 1]) > 0.7 / S.zoom) pts.push(a, b);
        }
        draw();
      };
      const up = () => {
        cap.removeEventListener('pointermove', mv); cap.removeEventListener('pointerup', up); cap.removeEventListener('pointercancel', up);
        commit(() => S.items.push(newItem({ page: p.i, type: 'ink', color: hex2rgb(S.color.ink), width: S.penW, paths: [simplify(pts)] })));
      };
      cap.addEventListener('pointermove', mv); cap.addEventListener('pointerup', up); cap.addEventListener('pointercancel', up);
    } else if (S.tool === 'eraser') {
      const before = snapshot(); let changed = false;
      const er = (cx, cy) => {
        const [a, b] = toPdf(p, cx, cy);
        const it = hit(p.i, a, b, 4 / S.zoom + 2);
        if (it) { S.items = S.items.filter((z) => z !== it); if (it.ref) S.deleted.add(it.ref); changed = true; drawAnn(p); }
      };
      er(e.clientX, e.clientY);
      cap.setPointerCapture(e.pointerId);
      const mv = (ev) => er(ev.clientX, ev.clientY);
      const up = () => {
        cap.removeEventListener('pointermove', mv); cap.removeEventListener('pointerup', up);
        if (changed) { S.undo.push(before); S.redo = []; afterChange(); }
      };
      cap.addEventListener('pointermove', mv); cap.addEventListener('pointerup', up);
    } else if (S.tool === 'text') {
      const fs = 11, h = fs * 1.35 + 4;
      const it = newItem({ page: p.i, type: 'freetext', color: hex2rgb(S.color.freetext), fontSize: fs, rect: [x, y - h, x + 200, y], text: '' });
      commit(() => S.items.push(it));
      setTool('select');
      editFT(it.id, true);
    } else if (S.tool === 'note') {
      const it = newItem({ page: p.i, type: 'note', color: hex2rgb(S.color.note), rect: [x - 10, y - 10, x + 10, y + 10], text: '' });
      commit(() => S.items.push(it));
      setTool('select');
      openNote(it.id, true);
    }
  });
}
function panWith(cap, e) {
  const v = view(); let lx = e.clientX, ly = e.clientY;
  cap.setPointerCapture(e.pointerId);
  const mv = (ev) => { v.scrollBy(lx - ev.clientX, ly - ev.clientY); lx = ev.clientX; ly = ev.clientY; };
  const up = () => { cap.removeEventListener('pointermove', mv); cap.removeEventListener('pointerup', up); cap.removeEventListener('pointercancel', up); };
  cap.addEventListener('pointermove', mv); cap.addEventListener('pointerup', up); cap.addEventListener('pointercancel', up);
}
/* touch devices: drag across text with the highlighter or underline tool */
function caretAt(x, y) {
  document.body.classList.add('capoff');
  try {
    if (document.caretRangeFromPoint) return document.caretRangeFromPoint(x, y);
    const c = document.caretPositionFromPoint && document.caretPositionFromPoint(x, y);
    if (!c) return null;
    const r = document.createRange(); r.setStart(c.offsetNode, c.offset); return r;
  } finally { document.body.classList.remove('capoff'); }
}
function dragMark(p, e) {
  const cap = p.cap, x0 = e.clientX, y0 = e.clientY;
  const inText = (r) => r && r.startContainer && r.startContainer.parentElement && r.startContainer.parentElement.closest('.textLayer');
  const a = caretAt(x0, y0);
  let moved = false;
  cap.setPointerCapture(e.pointerId);
  const mv = (ev) => {
    if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
    moved = true;
    const b = caretAt(ev.clientX, ev.clientY);
    if (!inText(a) || !inText(b)) return;
    const r = document.createRange();
    if (a.compareBoundaryPoints(Range.START_TO_START, b) <= 0) { r.setStart(a.startContainer, a.startOffset); r.setEnd(b.startContainer, b.startOffset); }
    else { r.setStart(b.startContainer, b.startOffset); r.setEnd(a.startContainer, a.startOffset); }
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  };
  const up = (ev) => {
    cap.removeEventListener('pointermove', mv); cap.removeEventListener('pointerup', up); cap.removeEventListener('pointercancel', up);
    if (!moved) { // a tap: pick an existing note instead
      const [x, y] = toPdf(p, x0, y0); const it = hit(p.i, x, y);
      if (it) selectItem(it.id, { left: x0, right: x0, top: y0, bottom: y0 + 4 });
      return;
    }
    const sel = getSel();
    if (sel) addMarkup(S.tool, sel);
    getSelection().removeAllRanges();
  };
  cap.addEventListener('pointermove', mv); cap.addEventListener('pointerup', up); cap.addEventListener('pointercancel', up);
}
function simplify(pts) { // drop near-collinear points
  if (pts.length <= 6) return pts.map((v) => Math.round(v * 100) / 100);
  const out = [pts[0], pts[1]];
  for (let k = 2; k + 2 < pts.length; k += 2) {
    const d = segDist(pts[k], pts[k + 1], out[out.length - 2], out[out.length - 1], pts[k + 2], pts[k + 3]);
    if (d > 0.25) out.push(pts[k], pts[k + 1]);
  }
  out.push(pts[pts.length - 2], pts[pts.length - 1]);
  return out.map((v) => Math.round(v * 100) / 100);
}

/* free text editing */
function measureLines(text, width, fs) {
  const c = measureLines.c || (measureLines.c = document.createElement('canvas').getContext('2d'));
  c.font = `${fs}px -apple-system,"PingFang TC","Noto Sans TC",sans-serif`;
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const tok of para.match(/[⺀-鿿豈-﫿＀-￯　-〿]|[^\s⺀-鿿豈-﫿＀-￯　-〿]+\s*|\s+/g) || ['']) {
      if (line && c.measureText(line + tok).width > width) { lines.push(line); line = tok.trimStart(); }
      else line += tok;
    }
    lines.push(line);
  }
  return { lines, ctx: c };
}
function editFT(id, isNew) {
  const it = S.items.find((x) => x.id === id); if (!it || !canEdit()) return;
  const d = document.querySelector(`.ft[data-id="${CSS.escape(id)}"]`); if (!d) return;
  d.contentEditable = 'plaintext-only';
  d.focus();
  const r = document.createRange(); r.selectNodeContents(d); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  const done = () => {
    d.removeEventListener('blur', done); d.removeEventListener('keydown', kd);
    d.contentEditable = 'false';
    const txt = d.innerText.replace(/\n$/, '');
    if (!txt.trim()) { S.items = S.items.filter((x) => x.id !== id); if (it.ref) S.deleted.add(it.ref); afterChange(); return; }
    if (txt !== it.text) {
      commit(() => {
        it.text = txt;
        const fs = it.fontSize || 11, w = it.rect[2] - it.rect[0];
        const { lines } = measureLines(txt, w - 2, fs);
        const h = lines.length * fs * 1.35 + 4;
        it.rect = [it.rect[0], it.rect[3] - h, it.rect[2], it.rect[3]];
        touch(it);
      });
    } else redrawAll();
  };
  const kd = (e) => { if (e.key === 'Escape') { e.preventDefault(); d.blur(); } e.stopPropagation(); };
  d.addEventListener('blur', done); d.addEventListener('keydown', kd);
}
async function ftPng(it) {
  const fs = it.fontSize || 11, w = it.rect[2] - it.rect[0], h = it.rect[3] - it.rect[1], sc = 4;
  const c = document.createElement('canvas'); c.width = Math.ceil(w * sc); c.height = Math.ceil(h * sc);
  const g = c.getContext('2d'); g.scale(sc, sc);
  const { lines } = measureLines(it.text || '', w - 2, fs);
  g.font = `${fs}px -apple-system,"PingFang TC","Noto Sans TC",sans-serif`;
  g.fillStyle = rgb2css(it.color); g.textBaseline = 'top';
  lines.forEach((l, k) => g.fillText(l, 1, 2 + k * fs * 1.35));
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/* sticky note editor */
let noteState = null;
function openNote(id, isNew) {
  const it = S.items.find((x) => x.id === id); if (!it) return;
  closeNote(true);
  const d = document.querySelector(`.nt[data-id="${CSS.escape(id)}"]`);
  const r = d ? d.getBoundingClientRect() : { right: innerWidth / 2, top: innerHeight / 3 };
  const ed = $('#noteEd'); ed.classList.remove('hide');
  ed.style.left = Math.max(8, Math.min(innerWidth - Math.min(290, innerWidth - 16) - 8, r.right + 10)) + 'px';
  ed.style.top = Math.max(56, Math.min(innerHeight - 260, r.top)) + 'px';
  const ta = $('#noteTxt'); ta.value = it.text || ''; ta.readOnly = !canEdit();
  $('#noteWho').textContent = it.author ? it.author : '';
  $('#noteDel').classList.toggle('hide', !canEdit());
  noteState = { id, isNew };
  setTimeout(() => ta.focus(), 0);
  $('#noteOk').onclick = () => closeNote(true);
  $('#noteDel').onclick = () => { const s = noteState; noteState = null; ed.classList.add('hide'); deleteItem(s.id); };
}
function closeNote(save) {
  const ed = $('#noteEd');
  if (!noteState) { ed.classList.add('hide'); return; }
  const { id } = noteState; noteState = null;
  ed.classList.add('hide');
  const it = S.items.find((x) => x.id === id); if (!it || !canEdit()) return;
  const txt = $('#noteTxt').value;
  if (!txt.trim()) { S.items = S.items.filter((x) => x.id !== id); if (it.ref) S.deleted.add(it.ref); afterChange(); return; }
  if (save && txt !== it.text) commit(() => { it.text = txt; touch(it); });
}
document.addEventListener('pointerdown', (e) => {
  if (noteState && !$('#noteEd').contains(e.target) && !e.target.closest('.nt')) closeNote(true);
}, true);

/* ================= text selection ================= */
function bindViewer() {
  const v = view();
  v.addEventListener('scroll', () => { if (!S.scrollRaf) S.scrollRaf = requestAnimationFrame(() => { S.scrollRaf = 0; onScroll(); }); hideSelBar(); }, { passive: true });
  v.addEventListener('mouseup', (e) => setTimeout(() => onSelUp(e), 0));
  v.addEventListener('click', (e) => {
    if (S.tool !== 'select' || e.target.closest('.ft,.nt,.ot')) return;
    if (document.activeElement && document.activeElement.isContentEditable) return;
    if (noteState) return;
    const s = getSelection(); if (s && !s.isCollapsed) return;
    const p = pageAt(e.clientX, e.clientY); if (!p) return;
    const [x, y] = toPdf(p, e.clientX, e.clientY);
    const it = hit(p.i, x, y);
    if (it) selectItem(it.id, { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY + 4 });
    else if (S.selId) { selectItem(null); hidePop(); }
  });
  v.addEventListener('contextmenu', (e) => { if (S.touch) return; onContext(e); });
  // touch: there is no mouseup after a long-press selection, so watch the selection itself
  document.addEventListener('selectionchange', () => {
    if (!S.touch || !S.paper || S.tool !== 'select') return;
    clearTimeout(S.selT);
    S.selT = setTimeout(() => {
      const sel = getSel();
      if (sel) { S.curSel = sel; showSelBar(sel); }
      else if (!$('#selBar').contains(document.activeElement)) hideSelBar();
    }, 450);
  });
  // iPad pinch: preview with a transform, re-render at the new zoom when the fingers lift
  let g0 = null;
  v.addEventListener('gesturestart', (e) => { if (!S.paper) return; e.preventDefault(); g0 = { z: S.zoom }; $('#pages').style.transformOrigin = `50% ${v.scrollTop + v.clientHeight / 2}px`; });
  v.addEventListener('gesturechange', (e) => { if (!g0) return; e.preventDefault(); const z = Math.max(0.4, Math.min(4, g0.z * e.scale)); $('#pages').style.transform = `scale(${z / g0.z})`; });
  v.addEventListener('gestureend', (e) => { if (!g0) return; e.preventDefault(); const z = g0.z * e.scale; g0 = null; $('#pages').style.transform = ''; S.fitMode = false; setZoom(z); });
  v.addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); zoomBy(Math.exp(-e.deltaY / 300)); } }, { passive: false });
  window.addEventListener('resize', () => { if (S.paper && S.fitMode) fitWidth(); });
}
function getSel() {
  const s = getSelection();
  if (!s || !s.rangeCount || s.isCollapsed) return null;
  const range = s.getRangeAt(0);
  if (!$('#pages').contains(range.commonAncestorContainer)) return null;
  const text = s.toString().replace(/[ \t]*\n[ \t]*/g, '\n').replace(/-\n(?=[a-z])/g, '').trim();
  if (!text) return null;
  const rects = [...range.getClientRects()].filter((b) => b.width > 0.5 && b.height > 0.5);
  const groups = new Map();
  for (const b of rects) {
    const p = pageAt(b.left + b.width / 2, b.top + b.height / 2); if (!p) continue;
    const pr = p.el.getBoundingClientRect();
    if (b.width > pr.width * 0.9 && b.height > 40) continue;
    if (!groups.has(p.i)) groups.set(p.i, []);
    groups.get(p.i).push(b);
  }
  const quads = [];
  for (const [i, bs] of groups) {
    bs.sort((a, b) => a.top - b.top || a.left - b.left);
    const lines = [];
    for (const b of bs) {
      const l = lines[lines.length - 1];
      if (l && Math.abs(l.top - b.top) < Math.min(l.h, b.height) * 0.6 && b.left <= l.right + 12) { l.left = Math.min(l.left, b.left); l.right = Math.max(l.right, b.right); l.top = Math.min(l.top, b.top); l.bottom = Math.max(l.bottom, b.bottom); l.h = l.bottom - l.top; }
      else lines.push({ left: b.left, right: b.right, top: b.top, bottom: b.bottom, h: b.height });
    }
    const p = S.pages[i];
    const qs = lines.map((l) => {
      const ul = toPdf(p, l.left, l.top), ur = toPdf(p, l.right, l.top), ll = toPdf(p, l.left, l.bottom), lr = toPdf(p, l.right, l.bottom);
      return [...ul, ...ur, ...ll, ...lr].map((v) => Math.round(v * 100) / 100);
    });
    quads.push({ page: i, quads: qs });
  }
  if (!quads.length) return null;
  quads.sort((a, b) => a.page - b.page);
  const last = rects[rects.length - 1], first = rects[0];
  return { text: text.slice(0, 6000), quads, first, last };
}
function onSelUp(e) {
  if (e.target.closest && e.target.closest('.ft,.nt,.ot,#selBar')) return;
  const sel = getSel();
  if (!sel) { if (!$('#selBar').contains(document.activeElement)) hideSelBar(); return; }
  S.curSel = sel;
  if ((S.tool === 'highlight' || S.tool === 'underline') && canEdit()) { addMarkup(S.tool, sel); getSelection().removeAllRanges(); return; }
  showSelBar(sel);
}
function addMarkup(type, sel) {
  commit(() => { for (const g of sel.quads) S.items.push(newItem({ page: g.page, type, color: hex2rgb(S.color[type]), quads: g.quads })); });
}
const CJK = /[㐀-鿿豈-﫿]/g;
const isZh = (t) => { const s = String(t || '').replace(/\s/g, ''); return !!s && (s.match(CJK) || []).length / s.length > 0.3; };
const isShort = (sel) => isZh(sel.text)
  ? sel.text.replace(/\s/g, '').length <= 8 && !/[，。、；：？！,.;:?!「」（）]/.test(sel.text)
  : sel.text.length <= 40 && !/\n/.test(sel.text) && sel.text.trim().split(/\s+/).length <= 4;
function selActions(sel, withColors) {
  const pg = sel.quads[0].page;
  const zh = isZh(sel.text);
  const acts = [
    ['解釋這段', () => ask('explain', { sel })],
    zh ? ['白話改寫', () => ask('plain', { sel })] : ['翻譯成中文', () => ask('translate', { sel })],
    ['拆解長句', () => ask('parse', { sel })],
    ['名詞解釋', () => ask('term', { sel })],
    ['這段在全文的角色', () => ask('role', { sel })],
    ['前後呼應', () => ask('links', { sel })],
    ['批判性閱讀', () => ask('critique', { sel })],
    ['用這段考考我', () => openQuiz({ key: 'sel', label: '選取的段落', sel })],
    [zh ? '查詞' : '快速翻譯', () => quickTranslate(sel)],
    ['全文搜尋', () => openSearch(sel.text)],
    ['問 Claude…', () => { setQuote(sel); }],
    null,
  ];
  if (canEdit()) {
    if (withColors) acts.push(['__colors', COLORS.highlight.map((c) => [c, () => { S.color.highlight = c; addMarkup('highlight', sel); getSelection().removeAllRanges(); }])]);
    else acts.push(['螢光筆', () => { addMarkup('highlight', sel); getSelection().removeAllRanges(); }]);
    acts.push(['底線', () => { addMarkup('underline', sel); getSelection().removeAllRanges(); }]);
    acts.push(['加便利貼', () => { const q = sel.quads[0].quads[0]; const p = S.pages[pg]; const x = p.page.view[2] - 26; const it = newItem({ page: pg, type: 'note', color: hex2rgb(S.color.note), rect: [x, q[1] - 20, x + 20, q[1]] }); commit(() => S.items.push(it)); getSelection().removeAllRanges(); openNote(it.id, true); }]);
  }
  acts.push(['複製文字', () => navigator.clipboard.writeText(sel.text).then(() => toast('已複製'), () => toast('無法複製'))]);
  return acts;
}
function placeBar(bar, first, last) {
  bar.classList.remove('hide');
  const bw = bar.offsetWidth, bh = bar.offsetHeight;
  let x = Math.min(innerWidth - bw - 8, Math.max(8, last.right - bw / 2)), y = last.bottom + 8;
  if (y + bh > innerHeight - 8) y = first.top - bh - 8;
  bar.style.left = x + 'px'; bar.style.top = Math.max(52, y) + 'px';
}
function showSelBar(sel) {
  const bar = $('#selBar'); bar.textContent = '';
  const add = (label, fn, cls, style) => bar.append(el('button', { class: cls, style, title: label, onmousedown: (e) => e.preventDefault(), onclick: () => { hideSelBar(); fn(); } }, cls === 'dot' ? '' : label));
  const zh = isZh(sel.text);
  if (isShort(sel)) {
    add(zh ? '查詞' : '快速翻譯', () => quickTranslate(sel));
    add('名詞解釋', () => ask('term', { sel }));
    add('全文搜尋', () => openSearch(sel.text));
  } else {
    add('解釋這段', () => ask('explain', { sel }));
    if (zh) add('白話改寫', () => ask('plain', { sel })); else add('翻譯成中文', () => ask('translate', { sel }));
    add('拆解長句', () => ask('parse', { sel }));
  }
  add('問 Claude…', () => setQuote(sel));
  if (canEdit()) add('螢光筆', () => { addMarkup('highlight', sel); getSelection().removeAllRanges(); }, 'dot', `background:${S.color.highlight}`);
  bar.append(el('button', { title: '更多', onmousedown: (e) => e.preventDefault(), onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); hideSelBar(); showPop(r, selActions(sel, true)); } }, '⋯'));
  placeBar(bar, sel.first, sel.last);
}
function hideSelBar() { $('#selBar').classList.add('hide'); }
async function onContext(e) {
  const sel = getSel();
  let acts = null;
  if (sel) acts = selActions(sel, true);
  else {
    const p = pageAt(e.clientX, e.clientY); if (!p) return;
    const [x, y] = toPdf(p, e.clientX, e.clientY);
    const it = hit(p.i, x, y);
    if (it) { selectItem(it.id); acts = []; if (canEdit()) acts.push(['刪除', () => deleteItem(it.id), true]); if (it.type === 'note') acts.unshift(['開啟筆記', () => openNote(it.id)]); }
  }
  if (!acts || !acts.length) return;
  e.preventDefault();
  hideSelBar();
  // native menu first, HTML menu as fallback
  try {
    const tpl = acts.filter(Boolean).flatMap((a) => (a[0] === '__colors' ? [{ label: '螢光筆顏色', submenu: a[1].map(([c, fn], k) => ({ label: ['黃', '綠', '藍', '粉紅', '橘'][k] || c, click: fn })) }] : [{ label: a[0], click: a[1] }]));
    const withSep = []; let gi = 0;
    for (const a of acts) { if (a === null) withSep.push({ type: 'separator' }); else withSep.push(tpl[gi++]); }
    if (!S.desktop) throw new Error('no menu');
    await S.desktop.Menu.popup(withSep);
  } catch (err) { showPop({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, acts); }
}

/* popover menu */
function showPop(r, acts) {
  const pop = $('#pop'); pop.textContent = '';
  for (const a of acts) {
    if (a === null) { pop.append(el('hr')); continue; }
    if (a[0] === '__colors') {
      const sw = el('div', { class: 'sw' });
      for (const [c, fn] of a[1]) sw.append(el('button', { style: `background:${c}`, title: c, 'aria-label': '顏色', onclick: () => { hidePop(); fn(); } }));
      pop.append(sw); continue;
    }
    pop.append(el('button', { class: a[2] ? 'warn' : '', style: a[2] ? 'color:var(--bad)' : '', onclick: () => { hidePop(); a[1](); } }, a[0]));
  }
  if (!pop.childElementCount) return;
  pop.classList.remove('hide');
  const w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  pop.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
}
function hidePop() { $('#pop').classList.add('hide'); }

/* ================= cloud annotations: live on every device ================= */
/* Each page's notes live in one document (or a few, if a page fills up):
   paper/ann/p0003 = { items: { <id>: {page,type,...,ts,dev} } }.
   A deleted note stays as a small tombstone {del:true, ts} so other devices learn about it. */
const annCol = (pid) => paperRef(pid).collection('ann');
const FIELDS = ['color', 'opacity', 'width', 'rect', 'text', 'fontSize', 'author', 'subtype', 'ref'];
const NOSIG = new Set(['ref', 'ts', 'dev', 'dirty', 'v']);
function sigOf(it) { const o = {}; for (const k of Object.keys(it).sort()) if (!NOSIG.has(k) && it[k] !== undefined && it[k] !== null) o[k] = it[k]; return JSON.stringify(o); }
function encItem(it) {
  const o = { page: it.page, type: it.type, ts: it.ts || Date.now(), dev: it.dev || DEV, del: null };
  for (const k of FIELDS) o[k] = it[k] ?? null;
  o.q = it.quads ? it.quads.flat() : null;
  o.p = it.paths ? it.paths.map((p) => ({ p })) : null;
  return o;
}
function tombOf(id, page) {
  const o = { page, del: true, ts: Date.now(), dev: DEV, q: null, p: null };
  for (const k of FIELDS) o[k] = null;
  return o;
}
function decItem(id, o) {
  const it = { id, page: o.page, type: o.type, ts: o.ts || 0, dev: o.dev || '', ref: o.ref || null, opacity: o.opacity ?? 1, color: o.color || [1, 0.83, 0.23], author: o.author || '' };
  for (const k of ['width', 'rect', 'text', 'fontSize', 'subtype']) if (o[k] != null) it[k] = o[k];
  if (it.text == null) it.text = '';
  if (o.q) { it.quads = []; for (let i = 0; i + 7 < o.q.length; i += 8) it.quads.push(o.q.slice(i, i + 8)); }
  if (o.p) it.paths = o.p.map((x) => x.p || []);
  return it;
}

class AnnStore {
  constructor(pid) { this.pid = pid; this.loc = new Map(); this.bytes = new Map(); this.known = new Set(); this.pend = new Map(); this.timer = null; this.flushing = null; this.inflight = null; }
  absorb(docs) {
    for (const d of docs) {
      const items = (d.data() || {}).items || {};
      this.known.add(d.id);
      this.bytes.set(d.id, Math.max(this.bytes.get(d.id) || 0, JSON.stringify(items).length));
      for (const id in items) { const cur = this.loc.get(id); if (!cur || cur === d.id) this.loc.set(id, d.id); }
    }
  }
  docFor(id, page, tomb) {
    const cur = this.loc.get(id);
    if (cur && (tomb || (this.bytes.get(cur) || 0) < 230000)) return cur;
    const base = 'p' + String(page).padStart(4, '0');
    for (let k = 0; k < 60; k++) { const d = k ? base + '-' + k : base; if ((this.bytes.get(d) || 0) < 190000) { this.loc.set(id, d); return d; } }
    return base;
  }
  queue(id, page, enc) {
    const d = this.docFor(id, page, enc.del);
    if (!this.pend.has(d)) this.pend.set(d, {});
    this.pend.get(d)[id] = enc;
    this.bytes.set(d, (this.bytes.get(d) || 0) + JSON.stringify(enc).length + id.length + 6);
    this.kick();
  }
  kick(ms = 450) { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), ms); }
  pending(id) {
    for (const m of this.pend.values()) if (id in m) return true;
    return !!(this.inflight && this.inflight.has(id));
  }
  get dirty() { return this.pend.size > 0 || !!this.flushing; }
  async flush() {
    clearTimeout(this.timer);
    if (this.flushing) { this.again = true; return this.flushing; }
    if (!this.pend.size) return null;
    this.onState?.('saving');
    this.flushing = (async () => {
      const batch = this.pend; this.pend = new Map();
      this.inflight = new Set(); for (const m of batch.values()) for (const id in m) this.inflight.add(id);
      let failed = null;
      for (const [d, items] of batch) {
        try { await this.writeDoc(d, items); }
        catch (e) { failed = e; const later = this.pend.get(d) || {}; this.pend.set(d, { ...items, ...later }); }
      }
      this.inflight = null;
      return failed;
    })();
    const failed = await this.flushing;
    this.flushing = null;
    if (failed) { this.onState?.('error', failed); this.kick(failed.code === 'quota_exceeded' ? 60000 : 5000); }
    else {
      this.onState?.('saved');
      if (this.again || this.pend.size) { this.again = false; this.kick(250); }
    }
    return failed;
  }
  async flushAll() { for (let k = 0; k < 4 && (this.pend.size || this.flushing); k++) { if (this.flushing) await this.flushing; await this.flush(); } }
  async writeDoc(d, items) {
    const ref = annCol(this.pid).doc(d);
    try { await ref.update({ items }); this.known.add(d); return; }
    catch (e) {
      if (!e || e.code !== 'invalid_argument') throw e;
      if (!this.known.has(d)) { await ref.set({ items }); this.known.add(d); return; }
      // the page's document is full: move these notes to a fresh one
      this.bytes.set(d, 1e9);
      for (const id in items) { if (items[id].del) continue; this.loc.delete(id); this.queue(id, items[id].page, items[id]); }
    }
  }
}

/* read every note of a paper once (for export and the Adobe folder) */
async function fetchCloudItems(pid) {
  const st = new AnnStore(pid);
  const snap = await withTimeout(annCol(pid).get(), 15000);
  st.absorb(snap.docs);
  const best = new Map();
  for (const d of snap.docs) { const items = (d.data() || {}).items || {}; for (const id in items) { const o = items[id]; if (o && (!best.has(id) || (o.ts || 0) > (best.get(id).ts || 0))) best.set(id, o); } }
  const items = [];
  for (const [id, o] of best) if (!o.del && o.type) items.push(decItem(id, o));
  return { items, store: st, raw: best };
}

/* ---------- the open paper ---------- */
function watchAnn(seq) {
  const pid = S.paper.id;
  const st = new AnnStore(pid);
  S.store = st; S.synced = new Map(); S.ts = new Map(); S.annReady = false;
  st.onState = (s, e) => {
    if (S.store !== st) return;
    if (s === 'saving') setSave('同步中…');
    else if (s === 'saved') { setSave('已同步 ' + hhmm(Date.now())); dbUpdate({ annTs: Date.now(), annCount: S.items.length }); }
    else setSave(e && e.code === 'quota_exceeded' ? '雲端已滿' : '離線，稍後自動同步', true);
  };
  const t = setTimeout(() => { if (!S.annReady && S.openSeq === seq) banner('暫時連不上雲端，筆記還沒載入。網路恢復後會自動出現。'); }, 10000);
  S.annUnsub = annCol(pid).onSnapshot((snap) => {
    if (seq !== S.openSeq) return;
    clearTimeout(t);
    st.absorb(snap.docs);
    applyRemote(snap.docs);
    if (!S.annReady) { S.annReady = true; setTool(S.tool); if ($('#bannerTxt').textContent.startsWith('暫時連不上雲端')) banner(''); }
  }, (e) => { clearTimeout(t); if (seq === S.openSeq) banner('雲端連線中斷，筆記暫時不會同步。請回到書櫃再打開這篇。'); });
}

function applyRemote(docs) {
  const best = new Map();
  for (const d of docs) { const items = (d.data() || {}).items || {}; for (const id in items) { const o = items[id]; if (o && (!best.has(id) || (o.ts || 0) > (best.get(id).ts || 0))) best.set(id, o); } }
  let changed = false, foreign = false;
  const busyId = noteState ? noteState.id : (document.activeElement && document.activeElement.classList?.contains('ft') ? document.activeElement.dataset.id : null);
  for (const [id, o] of best) {
    const ts = o.ts || 0;
    if (ts <= (S.ts.get(id) || 0)) continue;
    if (S.store.pending(id) || id === busyId) continue;
    S.ts.set(id, ts);
    const i = S.items.findIndex((x) => x.id === id);
    if (o.del || !o.type) {
      if (i >= 0) { S.items.splice(i, 1); changed = true; if (o.dev !== DEV) foreign = true; }
      S.synced.delete(id);
      if (S.selId === id) S.selId = null;
      continue;
    }
    const it = decItem(id, o);
    if (i >= 0) S.items[i] = it; else S.items.push(it);
    S.synced.set(id, sigOf(it));
    changed = true; if (o.dev !== DEV) foreign = true;
  }
  if (!changed) return;
  if (foreign && S.annReady) { S.undo = []; S.redo = []; updUndo(); }
  redrawAll();
}

/* compare the notes on screen with what the cloud has and send the difference */
function syncLocal() {
  if (!S.store || !S.paper) return;
  const now = Date.now(), seen = new Set();
  for (const it of S.items) {
    seen.add(it.id);
    const s = sigOf(it);
    if (S.synced.get(it.id) === s) continue;
    if (S.synced.has(it.id) && it.ref) it.ref = null; // changed here, so exports rebuild it
    it.ts = now; it.dev = DEV;
    S.synced.set(it.id, s); S.ts.set(it.id, now);
    S.store.queue(it.id, it.page, encItem(it));
  }
  for (const id of [...S.synced.keys()]) {
    if (seen.has(id)) continue;
    S.synced.delete(id); S.ts.set(id, now);
    const d = S.store.loc.get(id);
    const page = d ? parseInt(d.slice(1), 10) : 0;
    S.store.queue(id, page, tombOf(id, page));
  }
}

/* ================= Mac: Adobe sync folder ================= */
/* The installed Mac app keeps a copy of every paper, with its notes written in as standard
   PDF annotations, in a folder Adobe can open. When a copy changes on disk (saved from Adobe),
   the changes are read back into the cloud. A small state file remembers what was last written. */
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
const rdn = (a, s = 2) => (a || []).map((v) => Math.round(v * s) / s);
function fileSig(it) { // what a note looks like inside the PDF, tolerant of rounding
  return fnv(JSON.stringify([it.type, it.subtype || '', it.page, rdn(it.color, 50),
    it.quads ? rdn(it.quads.flat()) : 0, it.paths ? it.paths.map((p) => rdn(p)) : 0,
    ['freetext', 'note', 'other'].includes(it.type) ? rdn(it.rect) : 0, it.text || '', it.type === 'freetext' ? Math.round(it.fontSize || 11) : 0]));
}
const cloudSig = (it) => fnv(sigOf(it));
const MIRROR_KEY = 'paperreader.mirror';
const STATE_FILE = '.paperreader-sync.json';

const Mirror = {
  on: false, dir: '', state: { v: 1, papers: {} }, busy: false, prog: '', err: '', iv: null, lastFull: 0,
  pathOf(pid) { const e = this.state.papers[pid]; return this.on && e && e.file ? this.dir + '/' + e.file : null; },
  cfg() { try { return JSON.parse(localStorage.getItem(MIRROR_KEY) || 'null'); } catch (e) { return null; } },
  async init() {
    const c = this.cfg();
    if (c && c.on && c.dir) {
      const st = await S.desktop.permissions.state('full-access').catch(() => 'unavailable');
      if (st === 'granted') await this.start(c.dir);
      else this.err = st === 'denied' ? '檔案權限被關掉了，按「開啟權限設定」打開。' : '需要允許讀寫檔案才能同步。';
    }
    this.renderCard();
  },
  async enable(dir) {
    try {
      const st = await S.desktop.permissions.state('full-access');
      if (st !== 'granted') {
        const r = await S.desktop.permissions.request(['full-access']);
        if (r['full-access'] !== 'granted') { this.err = r['full-access'] === 'denied' ? '沒有拿到檔案權限。按「開啟權限設定」打開後再試。' : '目前拿不到檔案權限，稍等幾秒再試。'; return this.renderCard(); }
      }
      const home = await S.desktop.os.homedir();
      dir = dir.replace(/^~/, home);
      await S.desktop.fs.mkdir(dir, { recursive: true });
      localStorage.setItem(MIRROR_KEY, JSON.stringify({ on: true, dir }));
      this.err = '';
      await this.start(dir);
    } catch (e) { this.err = '無法使用這個資料夾：' + e.message; this.renderCard(); }
  },
  async disable() {
    this.on = false; clearInterval(this.iv);
    localStorage.setItem(MIRROR_KEY, JSON.stringify({ on: false, dir: this.dir }));
    this.renderCard();
  },
  async start(dir) {
    this.dir = dir; this.on = true;
    try { this.state = JSON.parse(await S.desktop.fs.readFile(dir + '/' + STATE_FILE, 'utf8')); if (!this.state.papers) throw 0; }
    catch (e) { this.state = { v: 1, papers: {} }; }
    clearInterval(this.iv);
    this.iv = setInterval(() => this.scan(), 8000);
    if (!this.focusBound) { this.focusBound = true; window.addEventListener('focus', () => this.scan(true)); }
    this.renderCard();
    this.scan();
  },
  onPapers() { if (this.on) { clearTimeout(this.pt); this.pt = setTimeout(() => this.scan(), 1200); } },
  async saveState() { try { await S.desktop.fs.writeFile(this.dir + '/' + STATE_FILE, JSON.stringify(this.state)); } catch (e) { } },
  uniqueFile(p) {
    const used = new Set(Object.values(this.state.papers).map((e) => e.file));
    const base = safeName(p.title || stem(p.fileName || 'paper'));
    let f = base + '.pdf', k = 2;
    while (used.has(f)) f = `${base} ${k++}.pdf`;
    return f;
  },
  async scan(force) {
    if (!this.on || !S.papers || !S.papersLive || !dbOK()) return;
    if (this.busy) { this.again = true; return; }
    if (!force && !document.hasFocus() && Date.now() - this.lastFull < 30000) return;
    this.busy = true; this.lastFull = Date.now();
    const fs = S.desktop.fs;
    let n = 0, wrote = 0;
    try {
      const todo = S.papers.filter((p) => p.asset);
      for (const p of todo) {
        n++;
        if (!this.on) break;
        const e = this.state.papers[p.id];
        const path = e && e.file ? this.dir + '/' + e.file : null;
        const st = path ? await fs.stat(path).catch(() => null) : null;
        if (!st) { this.setProg(`正在放進資料夾 ${n}/${todo.length}`); await this.write(p, null); wrote++; continue; }
        if (Math.abs(st.mtimeMs - e.mtime) > 1 || st.size !== e.size) {
          const r = await this.importFile(p, path, e);
          if (r === 'replaced') continue;
          await this.write(p, e, true); wrote++; continue;
        }
        if ((p.annTs || 0) > (e.annTs || 0)) { await this.write(p, e); wrote++; }
      }
      // papers deleted on another device: move their untouched copies to the Trash
      for (const pid of Object.keys(this.state.papers)) if (!todo.some((p) => p.id === pid)) await this.forget(pid, true);
      this.err = '';
    } catch (e) { this.err = '同步時出了問題：' + (e && e.message ? e.message : e); }
    if (wrote) await this.saveState();
    this.busy = false; this.setProg('');
    if (this.again) { this.again = false; setTimeout(() => this.scan(true), 300); }
  },
  setProg(t) { this.prog = t; const s = $('#mirrorProg'); if (s) s.textContent = t; },
  async forget(pid, trash) {
    const e = this.state.papers[pid]; if (!e) return;
    if (trash && this.on && e.file) {
      const path = this.dir + '/' + e.file;
      const st = await S.desktop.fs.stat(path).catch(() => null);
      if (st && Math.abs(st.mtimeMs - e.mtime) <= 1) await S.desktop.shell.trashItem(path).catch(() => { });
    }
    delete this.state.papers[pid];
    await this.saveState();
  },
  /* write the paper with its current cloud notes. Base = the copy already in the folder,
     so anything Adobe added that we can't rebuild (shapes, stamps) stays in the file. */
  async write(p, e, afterImport) {
    const fs = S.desktop.fs;
    const { items } = await fetchCloudItems(p.id);
    const file = e && e.file ? e.file : this.uniqueFile(p);
    const path = this.dir + '/' + file;
    let out, msig = {}, mref = {}, mfirst = { ...(e?.mfirst || {}) };
    const gen = (e?.gen || 0) + 1;
    const csig = {}; for (const it of items) csig[it.id] = cloudSig(it);
    if (p.protected) out = await getAssetBytes(p.asset);
    else {
      let base = null, fromMirror = false;
      if (e && e.file) { base = await fs.readFile(path).catch(() => null); fromMirror = !!base; }
      if (fromMirror && e.csig) {
        const same = items.length === Object.keys(e.csig).length && items.every((it) => e.csig[it.id] === csig[it.id]);
        if (same) { // nothing new for this file: just remember we're current
          const st = await fs.stat(path);
          Object.assign(e, { mtime: st.mtimeMs, size: st.size, annTs: p.annTs || 0, title: p.title });
          return;
        }
      }
      if (!base) base = await getAssetBytes(p.asset);
      const doc = await PDFLib.PDFDocument.load(base, { updateMetadata: false });
      const prepared = items.map((it) => {
        const ref = fromMirror ? (e.csig && e.csig[it.id] === csig[it.id] && e.mref ? e.mref[it.id] || null : null) : it.ref;
        return { ...it, ref, dirty: false };
      });
      await PdfAnn.apply(doc, prepared, { paperId: p.id, pngFor: ftPng });
      out = await doc.save();
      const parsed = PdfAnn.parse(await PDFLib.PDFDocument.load(out, { updateMetadata: false })).items;
      uniqueIds(parsed);
      const want = prepared.filter((i) => i.type !== 'other' && !(i.type === 'ink' && !(i.paths || []).some((q) => q.length >= 2))).length;
      if (parsed.filter((i) => i.type !== 'other').length < want) throw new Error('寫出的檔案檢查沒通過');
      for (const it of parsed) { msig[it.id] = fileSig(it); mref[it.id] = it.ref; if (!(it.id in mfirst)) mfirst[it.id] = gen; }
    }
    await fs.writeFile(path, out); // overwrite in place (safer than rename inside iCloud folders)
    const st = await fs.stat(path);
    this.state.papers[p.id] = { file, mtime: st.mtimeMs, size: st.size, annTs: p.annTs || 0, title: p.title, gen, msig, mref, csig, mfirst };
  },
  /* the copy was changed outside (Adobe): bring its note changes into the cloud */
  async importFile(p, path, e) {
    const fs = S.desktop.fs;
    if (p.protected) return;
    let parsed, pages;
    try {
      const doc = await PDFLib.PDFDocument.load(await fs.readFile(path), { updateMetadata: false });
      pages = doc.getPageCount();
      parsed = PdfAnn.parse(doc).items; uniqueIds(parsed);
    } catch (err) { return; }
    if (pages !== p.pages) { // a different file now sits under this name: leave it alone
      delete this.state.papers[p.id];
      toast(`「${e.file}」在資料夾裡被換成別的檔案了，論文陪讀不會動它，會另外放一份新的。`, 7000);
      return 'replaced';
    }
    const { items, store } = await fetchCloudItems(p.id);
    const cloud = new Map(items.map((it) => [it.id, it]));
    const now = Date.now(), seen = new Set(parsed.map((it) => it.id));
    // Adobe saved a copy it had opened before our latest write? Then none of the notes that
    // write added are in it. Keep the cloud as it is and only take Adobe's new notes.
    const fresh = Object.keys(e.mfirst || {}).filter((id) => e.mfirst[id] === e.gen && e.gen > 1);
    const stale = fresh.length > 0 && !fresh.some((id) => seen.has(id));
    let add = 0, edit = 0, del = 0;
    for (const it of parsed) {
      const s = fileSig(it);
      const was = e.msig ? e.msig[it.id] : undefined;
      if (was === s) continue;
      if (was === undefined && cloud.has(it.id)) continue; // already in the cloud
      if (was !== undefined && stale) continue;
      const c = { ...it, ref: null, ts: now, dev: 'adobe' }; delete c.dirty; delete c.v;
      if (!c.author) c.author = 'Adobe';
      store.queue(c.id, c.page, encItem(c));
      if (was === undefined) add++; else edit++;
    }
    for (const id of Object.keys(e.msig || {})) {
      if (stale || seen.has(id) || !cloud.has(id)) continue;
      store.queue(id, cloud.get(id).page, { ...tombOf(id, cloud.get(id).page), dev: 'adobe' });
      del++;
    }
    if (add + edit + del) {
      await store.flushAll();
      const after = await fetchCloudItems(p.id);
      await paperRef(p.id).update({ annTs: Date.now(), annCount: after.items.length }).catch(() => { });
      const bits = [add && `新增 ${add}`, edit && `修改 ${edit}`, del && `刪除 ${del}`].filter(Boolean).join('、');
      toast(`已從 Adobe 帶回「${p.title || p.fileName}」的筆記變更（${bits}）`, 5000);
    }
    if (stale) {
      toast(`「${p.title || p.fileName}」在 Adobe 存的是較舊的版本：雲端的筆記都保留著，只加入 Adobe 新增的部分，資料夾裡的檔案會更新成最新版。`, 8000);
    }
    // the file itself becomes the new base
    const st = await fs.stat(path);
    const msig = {}, mref = {}; for (const it of parsed) { msig[it.id] = fileSig(it); mref[it.id] = it.ref; }
    const now2 = await fetchCloudItems(p.id);
    const csig = {}; for (const it of now2.items) if (it.id in msig) csig[it.id] = cloudSig(it);
    Object.assign(e, { mtime: st.mtimeMs, size: st.size, msig, mref, csig });
  },
  async renderCard() {
    const box = $('#mirrorCard'); if (!box) return;
    box.textContent = '';
    box.append(el('h3', { text: 'Adobe 同步資料夾' }));
    if (!S.desktop) {
      let st = 'unavailable';
      try { st = await S.installer?.state(); } catch (e) { }
      const isMacApp = st === 'available' || st === 'installed';
      box.append(el('p', { class: 's', text: isMacApp ? '在 Mac 上安裝成 App 後，每篇論文會連同筆記放進一個資料夾，用 Adobe 打開、修改的筆記也會同步回來。' : '在 Mac 的 Claude 桌面版打開這個頁面，安裝成 App，就能把論文連同筆記放進資料夾給 Adobe 使用。這台裝置不需要設定。' }));
      if (isMacApp) {
        const open = st === 'installed' && S.installer.open;
        box.append(el('button', { class: 'pill', onclick: () => S.installer[open ? 'open' : 'request']().catch(() => toast('無法安裝，請從 Claude 桌面版的選單選「安裝為 App」')) }, open ? '開啟 Mac App' : '安裝成 Mac App'));
      }
      return;
    }
    if (!this.on) {
      const c = this.cfg();
      box.append(el('p', { class: 's', text: '每篇論文會連同筆記存成一般 PDF 放在資料夾裡，用 Adobe 打開可以看、可以改；在 Adobe 存檔後，改過的筆記會自動回到雲端。' }));
      const sel = el('select', { id: 'mirrorDir', class: 'msel' },
        el('option', { value: '~/Documents/論文陪讀' }, '文件 ▸ 論文陪讀'),
        el('option', { value: '~/Library/Mobile Documents/com~apple~CloudDocs/論文陪讀' }, 'iCloud 雲碟 ▸ 論文陪讀'),
        el('option', { value: '~/Desktop/論文陪讀' }, '桌面 ▸ 論文陪讀'));
      if (c && c.dir) { const home = S.home || ''; for (const o of sel.options) if (o.value.replace('~', home) === c.dir) o.selected = true; }
      box.append(el('div', { class: 'mrow' }, sel, el('button', { class: 'pill pri', onclick: () => this.enable(sel.value) }, '開始同步')));
    } else {
      box.append(el('p', { class: 's', text: '資料夾：' + this.dir.replace(/^\/Users\/[^/]+/, '~') }));
      box.append(el('p', { class: 's', id: 'mirrorProg', text: this.prog }));
      box.append(el('div', { class: 'mrow' },
        el('button', { class: 'pill', onclick: () => S.desktop.shell.openPath(this.dir).catch(() => toast('打不開資料夾')) }, '在 Finder 打開'),
        el('button', { class: 'pill', onclick: () => this.disable() }, '停止同步')));
    }
    if (this.err) {
      box.append(el('p', { class: 's', style: 'color:var(--h-coral)', text: this.err }));
      if (/權限/.test(this.err)) box.append(el('button', { class: 'pill', onclick: async () => { try { await S.desktop.permissions.manage(); } catch (e) { } this.init(); } }, '開啟權限設定'));
    }
  },
};

/* ================= cloud data ================= */
let dbQ = Promise.resolve();
function dbUpdate(patch) {
  if (!dbOK() || !S.paper) return;
  Object.assign(S.paper, patch);
  const id = S.paper.id;
  dbQ = dbQ.then(() => paperRef(id).update(patch)).catch(() => { });
}
async function loadChat(seq) {
  S.msgs = []; S.chunk = { id: 'c0001', items: [] }; S.chatLoadFailed = false;
  try {
    const snap = await withTimeout(paperRef(S.paper.id).collection('chat').get(), 10000);
    if (seq !== S.openSeq) return;
    const docs = snap.docs.slice().sort((a, b) => a.id.localeCompare(b.id));
    for (const d of docs) S.msgs.push(...(d.data().items || []));
    if (docs.length) { const last = docs[docs.length - 1]; S.chunk = { id: last.id, items: [...(last.data().items || [])] }; }
  } catch (e) { S.chatLoadFailed = true; }
}
function persist(newMsgs) {
  if (!dbOK() || !S.paper || S.chatLoadFailed) return;
  const pid = S.paper.id;
  const ch = S.chunk;
  ch.items.push(...newMsgs);
  if (JSON.stringify(ch.items).length > 170000 && ch.items.length > newMsgs.length) {
    ch.items.splice(ch.items.length - newMsgs.length, newMsgs.length);
    const n = +ch.id.slice(1) + 1;
    S.chunk = { id: 'c' + String(n).padStart(4, '0'), items: [...newMsgs] };
  }
  const c = S.chunk, items = c.items.slice();
  dbQ = dbQ.then(() => paperRef(pid).collection('chat').doc(c.id).set({ items })).catch((e) => { toast(e && e.code === 'quota_exceeded' ? '雲端空間已滿，這段對話沒有存到' : '對話沒有存到雲端'); });
  dbUpdate({ msgCount: S.msgs.filter((m) => m.role === 'user').length, lastOpened: Date.now() });
}

/* ================= Claude ================= */
function paperBlock(focus, query) {
  if (isLong() && S.notes) return longBlock(focus, query || '');
  const total = S.pageBytes.reduce((a, b) => a + b, 0);
  const title = (S.paper?.title || S.name).replace(/"/g, "'");
  if (total <= PAPER_BUDGET) {
    return `<paper title="${title}" pages="${S.texts.length}">\n` + S.texts.map((t, i) => `〔p.${i + 1}〕\n${t}`).join('\n\n') + '\n</paper>';
  }
  const order = S.texts.map((_, i) => i).sort((a, b) => Math.abs(a - focus) - Math.abs(b - focus) || a - b);
  const keep = []; let used = 0;
  for (const i of order) { if (used + S.pageBytes[i] > PAPER_BUDGET) continue; keep.push(i); used += S.pageBytes[i]; }
  keep.sort((a, b) => a - b);
  return `（這份文件很長，共 ${S.texts.length} 頁，這次只附上第 ${keep[0] + 1}–${keep[keep.length - 1] + 1} 頁附近的內容；其他部分請參考導讀卡，沒附上的頁面不要臆測細節。）\n<paper title="${title}" pages="${S.texts.length}" partial="true">\n` + keep.map((i) => `〔p.${i + 1}〕\n${S.texts[i]}`).join('\n\n') + '\n</paper>';
}
function basePrefix(focus, query) {
  return [
    { role: 'user', content: INSTR + '\n\n' + paperBlock(focus, query) },
    { role: 'assistant', content: '我已經讀完這篇論文，可以開始提問。' },
  ];
}
function buildContext(focus, um) {
  const m = basePrefix(focus, (um.quote || '') + ' ' + ((um.act === 'ask' || um.act === 'figask') ? um.text || '' : ''));
  if (S.paper?.guide) m.push({ role: 'user', content: '這是你先前整理的導讀卡，回答時可以參考：\n\n' + S.paper.guide }, { role: 'assistant', content: '好的。' });
  if (S.paper?.summary) m.push({ role: 'user', content: '我們先前討論過的重點：\n' + S.paper.summary }, { role: 'assistant', content: '記得，我會接著這些討論回答。' });
  const after = S.paper?.summarizedUpTo || 0;
  const pairs = completePairs().filter(([u]) => u.ts > after && u.id !== um.id).slice(-4);
  for (const [u, a] of pairs) m.push({ role: 'user', content: (u.prompt || u.text) + (u.region ? '\n（這一輪附了框選的圖片，現在已經看不到圖片本身。）' : '') }, { role: 'assistant', content: a.text });
  m.push({ role: 'user', content: um.prompt });
  // stay under the request cap
  while (bytesOf(m.map((x) => x.content).join('')) > 250000 && m.length > 3) {
    const idx = m.findIndex((x, k) => k >= 2 && x.role === 'user' && !x.content.startsWith('這是你先前') && !x.content.startsWith('我們先前'));
    if (idx < 0 || idx >= m.length - 1) break;
    m.splice(idx, 2);
  }
  return m;
}
function completePairs() {
  const out = [];
  for (let k = 0; k + 1 < S.msgs.length; k++) {
    const u = S.msgs[k], a = S.msgs[k + 1];
    if (u.role === 'user' && a.role === 'assistant' && a.text && !a.err) out.push([u, a]);
  }
  return out;
}
function promptFor(act, quote, page, question) {
  if (act === 'explain') return `請解釋第 ${page} 頁的這段：\n「${quote}」\n\n格式：第一句以「角色：」開頭，說明這段在全文扮演的角色；接著用白話解釋它在說什麼，必要時提到相關段落的頁碼。`;
  if (act === 'term') return `請解釋這個詞或術語：「${quote}」（出現在第 ${page} 頁）。\n格式：1. 一般意思　2. 在這篇論文裡的具體意思　3. 論文在哪裡定義或使用它（附頁碼）。簡短就好。`;
  if (act === 'role') return `第 ${page} 頁的這段在全文扮演什麼角色？\n「${quote}」\n\n請說明：它屬於論文的哪個部分、要支撐或回應什麼（研究問題、假設、方法或結論），以及和前後哪些段落相關（附頁碼）。`;
  if (act === 'translate') return `請把第 ${page} 頁的這段翻譯成通順的繁體中文（台灣學術用語）：\n「${quote}」\n\n只輸出譯文，不要加解釋。專有名詞第一次出現時，在中文後面用括號附英文原文。`;
  if (act === 'links') return `第 ${page} 頁的這段，和論文其他地方有什麼關係？\n「${quote}」\n\n請找出全文中和它有關的段落，分成以下幾類（沒有就寫「沒有找到」）。每一點都附頁碼〔p.N〕，並引用原文的關鍵幾個字：\n**前面的鋪陳**：在哪裡先被提出、定義或預告\n**後面的呼應**：在哪裡被驗證、用到、延伸或總結\n**可能的矛盾或落差**：前後說法不一致，或結論說得比證據更多的地方\n最後用一句話說明這段在整篇論證中的位置。`;
  if (act === 'critique') return `請用批判性閱讀的角度，評估第 ${page} 頁的這段：\n「${quote}」\n\n格式：\n**主張**：這段在主張什麼（一句話）\n**證據**：用了什麼證據或推理支撐、夠不夠（附頁碼）\n**隱含假設**：沒有明說、但必須成立的前提\n**可能的問題**：樣本、方法、推論跳躍、其他可能的解釋等\n**可以追問作者的問題**：2～3 個\n最後給整體評價（論證強／中等／弱）並用一句話說明理由。語氣公允，先肯定做得好的地方。`;
  if (act === 'critiqueAll') return `請對整篇論文做批判性閱讀，幫我準備寫文獻回顧或課堂報告。格式：\n**研究問題與貢獻**\n**方法的優點**\n**方法的限制**\n**證據和結論是否相稱**\n**作者自己承認的限制**與**作者沒提到的限制**\n**可以延伸的研究方向**\n**寫文獻回顧時可以這樣描述**：一兩句中性的引用寫法\n每一點都附頁碼，總長 500 字以內。`;
  if (act === 'plain') return `請把第 ${page} 頁的這段改寫成好懂的白話中文：\n「${quote}」\n\n保留原意和關鍵術語（術語第一次出現時用一句話補充說明），把文言、倒裝、過長的句子拆成短句。只輸出改寫結果，最後用一行「重點：」總結這段在說什麼。`;
  if (act === 'parse' && isZh(quote)) return `請拆解第 ${page} 頁這段中文的句子結構，幫我讀懂長句：\n「${quote}」\n\n每一句都照這個格式（有好幾句就逐句處理）：\n**主幹**：主語＋謂語＋賓語（直接引用原文詞語）\n**修飾成分**：逐一列出定語、狀語、補語或插入的子句，說明它修飾哪個部分、是什麼功能（例如時間、條件、原因、讓步、對比）\n**白話重組**：把這句拆成 2～3 個簡短的白話句子`;
  if (act === 'parse') return `請拆解第 ${page} 頁這段的句子結構，幫我讀懂長句：\n「${quote}」\n\n每一句都照這個格式（有好幾句就逐句處理）：\n**主幹**：主詞＋動詞＋受詞（附英文原字）\n**修飾與子句**：逐一列出每個子句或片語、它修飾哪個部分、是什麼功能（例如原因、條件、關係子句、插入語）\n**白話重組**：用簡單的英文改寫成 2～3 個短句\n**中文翻譯**：一句通順的翻譯`;
  if (act === 'figure') return `附圖是我在第 ${page} 頁框選的區域（可能是圖、表格或公式）。請解釋：\n1. 這是什麼（類型、在呈現什麼）\n2. 怎麼讀（軸、欄位、符號或變數的意思）\n3. 重點結論是什麼\n4. 和論文哪些段落相關（附頁碼）`;
  if (act === 'figask') return `附圖是我在第 ${page} 頁框選的區域。\n\n我的問題：${question}`;
  if (quote) return `關於第 ${page} 頁的這段：\n「${quote}」\n\n我的問題：${question}`;
  return `${question}\n\n（我現在看到第 ${page} 頁。）`;
}
const ACT_LABEL = { links: '前後呼應', critique: '批判性閱讀', critiqueAll: '整篇論文的批判性閱讀', quiz: '考考我', explain: '解釋這段', term: '名詞解釋', role: '這段在全文的角色', translate: '翻譯成中文', plain: '白話改寫', parse: '拆解長句', figure: '解釋這張圖表' };
function errText(e) {
  const c = e && e.code;
  if (c === 'cancelled') return '已停止';
  if (c === 'rate_limited') return e.reason === 'usage_limit' ? '已達 Claude 的使用上限，請過一段時間再問。' : '問得有點快，請等一下再試。';
  if (c === 'not_granted' || c === 'sampling_disabled' || c === 'not_declared' || c === 'capability_disabled' || c === 'capability_removed') return '這個 App 目前沒有被允許使用 Claude。';
  if (c === 'prompt_too_large') return '內容超過一次能送出的上限，請選短一點的段落。';
  if (c === 'session_expired') return 'Claude 的登入已過期，請在 Claude 桌面版重新登入。';
  if (c === 'refused') return 'Claude 無法回答這個問題，換個方式問看看。';
  if (c === 'empty_completion') return '沒有產生回答，請換個方式問。';
  if (c === 'images_unavailable' || c === 'image_rejected') return '這張圖片沒辦法送給 Claude，請換個範圍再試。';
  return '連線中斷了，請再試一次。';
}
const quoteOf = (sel) => (sel ? sel.text : '');
async function ask(act, { sel, question, region } = {}) {
  if (!S.paper) return;
  if (!S.sample) { toast('這裡無法使用 Claude'); return; }
  if (S.busy) { toast('上一個問題還在回答中'); return; }
  let blob = null;
  if (region) {
    if (!(await canImages())) { toast('這個環境無法把圖片傳給 Claude'); return; }
    try { blob = await regionBlob(region); } catch (e) { toast('擷取圖片失敗，請再框一次'); return; }
    if (region.page !== undefined && !region.thumb) region.thumb = await thumbOf(blob);
    if (act === 'ask') act = 'figask';
  }
  if ($('#chat').classList.contains('hide')) toggleChat();
  closeGuide(); closeQuiz();
  const quote = quoteOf(sel);
  const page = region ? region.page + 1 : sel ? sel.quads[0].page + 1 : S.curPage + 1;
  const anchor = region ? [region.page, region.rect[3]] : sel ? [sel.quads[0].page, sel.quads[0].quads[0][1]] : null;
  const um = { id: rid('m'), role: 'user', act, text: (act === 'ask' || act === 'figask') ? question : ACT_LABEL[act], quote, page, anchor, ts: Date.now() };
  if (region) { um.region = { page: region.page, rect: region.rect.map((v) => Math.round(v * 10) / 10) }; um.img = region.thumb; }
  um.prompt = promptFor(act, quote, page, question);
  const am = { id: rid('m'), role: 'assistant', text: '', model: S.model, ts: Date.now() + 1 };
  S.msgs.push(um, am);
  renderMsgs(true);
  const ctl = new AbortController();
  S.busy = { ctl, am };
  setSending(true);
  const m = MODELS[S.model];
  try {
    const opts = { model: m.id, modelTier: m.tier, cache: false, signal: ctl.signal, onText: ({ text }) => { am.text = text; paintMsg(am); } };
    if (blob) opts.images = [blob];
    const res = await S.sample(buildContext(page - 1, um), opts);
    am.text = res.text;
    am.applied = res.modelApplied ? (Object.values(MODELS).find((x) => x.id === res.modelApplied)?.label || res.modelApplied) : (TIER_LABEL[res.modelTierApplied] || '');
    if (res.truncated) am.note = '回答太長被截斷了';
  } catch (e) {
    am.text = e && e.text ? e.text : '';
    am.err = errText(e);
  } finally {
    S.busy = null; setSending(false);
    paintMsg(am, true);
    if (S.paper) { persist([um, am]); maybeSummarize(); }
  }
}
function send() {
  const ta = $('#askIn'); const q = ta.value.trim();
  const sel = S.quoteSel;
  if (!q && !sel) return;
  ta.value = ''; ta.style.height = 'auto';
  setQuote(null);
  if (sel && sel.region) return q ? ask('ask', { region: sel.region, question: q }) : ask('figure', { region: sel.region });
  if (!q) return ask('explain', { sel });
  ask('ask', { sel, question: q });
}
function setSending(on) {
  const b = $('#sendBtn'); b.classList.toggle('stop', on); b.title = on ? '停止' : '送出';
  b.textContent = ''; b.append(icon(on ? 'M7 7h10v10H7z' : 'M5 12h13M13 6l6 6-6 6'));
}
function setQuote(sel) {
  S.quoteSel = sel;
  if (sel && $('#chat').classList.contains('hide')) toggleChat();
  $('#quote').classList.toggle('hide', !sel);
  $('#qChips').classList.toggle('hide', !sel);
  const img = $('#quoteImg');
  img.classList.add('hide'); $('#quote').classList.remove('img');
  const chips = $('#qChips'); chips.textContent = '';
  if (sel && sel.region) {
    $('#quoteTxt').textContent = `第 ${sel.region.page + 1} 頁框選的區域`;
    if (sel.region.thumb) { img.src = sel.region.thumb; img.classList.remove('hide'); $('#quote').classList.add('img'); }
    chips.append(el('button', { 'data-act': 'figure' }, '解釋這張圖表'));
  } else if (sel) {
    $('#quoteTxt').textContent = `第 ${sel.quads[0].page + 1} 頁：「${sel.text.length > 240 ? sel.text.slice(0, 240) + '…' : sel.text}」`;
    const zh = isZh(sel.text);
    for (const [k, l] of [['explain', '解釋這段'], zh ? ['plain', '白話改寫'] : ['translate', '翻譯成中文'], ['parse', '拆解長句'], ['term', '名詞解釋'], ['role', '在全文的角色'], ['links', '前後呼應'], ['critique', '批判性閱讀']]) chips.append(el('button', { 'data-act': k }, l));
  } else $('#quoteTxt').textContent = '';
  if (sel) {
    if ($('#chat').classList.contains('hide')) toggleChat();
    closeGuide();
    $('#askIn').focus();
  }
}

async function makeGuide(force) {
  if (!S.sample || S.guideBusy === S.openSeq || !S.paper) return;
  if (S.paper.guide && !force) return;
  const pid = S.paper.id, open = S.openSeq;
  S.guideBusy = open; S.guideErr = ''; S.guideLive = ''; renderHello(); paintGuide();
  try {
    if (isLong() && !S.notes) await buildIndex();
    if (open !== S.openSeq) return;
    const res = await S.sample([...(isLong() && S.notes ? notesOnlyPrefix() : basePrefix(0)), { role: 'user', content: GUIDE_PROMPT }], {
      model: MODELS.sonnet.id, modelTier: 'default', cache: false,
      onText: ({ text }) => { if (open === S.openSeq) { S.guideLive = text; paintGuide(); } },
    });
    if (open !== S.openSeq || !S.paper || S.paper.id !== pid) return;
    const g = res.text.trim();
    const tm = g.match(/^#\s+(.+)$/m);
    const patch = { guide: g };
    if (tm && tm[1].trim().length > 3) { patch.title = tm[1].trim().replace(/[*_`]/g, '').slice(0, 200); $('#docTitle').textContent = patch.title; }
    dbUpdate(patch);
    if (!dbOK()) Object.assign(S.paper, patch);
  } catch (e) {
    if (open === S.openSeq) S.guideErr = errText(e);
  } finally {
    if (S.guideBusy === open) S.guideBusy = false;
    if (open === S.openSeq) { S.guideLive = ''; renderHello(); paintGuide(); }
  }
}
async function maybeSummarize() {
  if (!S.sample || !S.paper || S.sumBusy) return;
  const after = S.paper.summarizedUpTo || 0;
  const pairs = completePairs().filter(([u]) => u.ts > after);
  if (pairs.length <= 6) return;
  const old = pairs.slice(0, pairs.length - 4);
  S.sumBusy = true;
  const pid = S.paper.id;
  const convo = old.map(([u, a]) => `Q（第 ${u.page} 頁）：${(u.act === 'ask' || u.act === 'figask') ? u.text : ACT_LABEL[u.act] || u.text}${u.quote ? '「' + u.quote.slice(0, 300) + '」' : ''}\nA：${a.text.slice(0, 1500)}`).join('\n\n');
  try {
    const res = await S.sample(`把下面的舊摘要和新對話整合成新的「先前討論重點」。用繁體中文條列，最多 10 點、每點一行；保留她問過的概念、關鍵解釋和頁碼〔p.N〕。只輸出條列。\n\n舊摘要：\n${S.paper.summary || '（無）'}\n\n新對話：\n${convo}`, { modelTier: 'quick', model: MODELS.haiku.id, cache: false });
    if (S.paper && S.paper.id === pid) dbUpdate({ summary: res.text.trim(), summarizedUpTo: old[old.length - 1][0].ts });
  } catch (e) { } finally { S.sumBusy = false; }
}

/* ================= chat rendering ================= */
function inline(str, onRef) {
  const out = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`|[〔［\[]\s*(?:p\.?|第)\s*(\d+)(?:\s*[-–~～]\s*(\d+))?\s*頁?\s*[〕］\]]/g;
  let last = 0, m;
  while ((m = re.exec(str))) {
    if (m.index > last) out.push(str.slice(last, m.index));
    if (m[1] != null) out.push(el('b', { text: m[1] }));
    else if (m[2] != null) out.push(el('code', { text: m[2] }));
    else { const n = +m[3]; out.push(el('button', { class: 'pref', title: '跳到第 ' + n + ' 頁', onclick: () => onRef(n) }, 'p.' + m[3] + (m[4] ? '–' + m[4] : ''))); }
    last = re.lastIndex;
  }
  if (last < str.length) out.push(str.slice(last));
  return out;
}
function renderMD(box, text) {
  box.textContent = '';
  const jump = (n) => { if (n >= 1 && n <= S.pages.length) goPage(n - 1); };
  let list = null, para = null;
  for (const raw of String(text).split('\n')) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { list = null; para = null; continue; }
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { list = null; para = null; box.append(el(m[1].length <= 2 ? 'h3' : 'h4', null, inline(m[2], jump))); continue; }
    if ((m = line.match(/^\s*(?:[-*•・]|(\d+)[.、)])\s+(.*)$/))) {
      const tag = m[1] ? 'ol' : 'ul';
      if (!list || list.tagName.toLowerCase() !== tag) { list = el(tag); box.append(list); }
      list.append(el('li', null, inline(m[2], jump))); para = null; continue;
    }
    list = null;
    if (para) { para.append(el('br'), ...inline(line, jump)); }
    else { para = el('p', null, inline(line, jump)); box.append(para); }
  }
}
function renderHello() {
  const box = $('#msgs');
  const old = box.querySelector('.hello'); if (old) old.remove();
  if (S.msgs.length) return;
  const h = el('div', { class: 'hello' },
    el('b', { text: '選一段文字，我來解釋' }),
    el('div', { class: 'muted', text: '我會讀過整篇論文再回答，引用的頁碼可以點。也可以直接在下面打問題。' }));
  if (S.texts.length && isLong()) {
    h.append(el('div', { class: 'muted', style: 'margin-top:8px;font-size:12px', text: `長文件模式：共 ${S.texts.length} 頁，超過一次能送給 Claude 的量。會先替每一頁做重點摘要，提問時送摘要加上最相關的幾頁全文。` }));
    if (S.indexBusy === S.openSeq) h.append(el('div', { class: 'think', style: 'margin-top:6px', text: '正在建立每頁重點（' + (S.indexProg || '準備中') + '）' }));
    else if (S.indexErr) h.append(el('div', { class: 'err', style: 'margin-top:6px', text: '每頁重點沒有建立完成：' + S.indexErr }), el('button', { class: 'btn', style: 'margin-top:6px', onclick: () => { S.indexErr = ''; buildIndex().then(() => { if (!S.paper.guide) makeGuide(); }); } }, '再試一次'));
  }
  const row = el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-top:10px' });
  if (S.guideBusy === S.openSeq) h.append(el('div', { class: 'think', style: 'margin-top:8px', text: '正在整理這篇論文的導讀卡' }));
  else if (S.paper?.guide) row.append(el('button', { class: 'btn', onclick: toggleGuide }, '看導讀卡'));
  if (S.paper && S.texts.join('').trim()) row.append(el('button', { class: 'btn', onclick: () => openQuiz() }, '考考我'));
  if (row.childElementCount) h.append(row);
  if (false) {}
  else if (S.guideErr) h.append(el('div', { class: 'err', style: 'margin-top:8px', text: '導讀卡沒有產生：' + S.guideErr }), el('button', { class: 'btn', style: 'margin-top:6px', onclick: () => { S.guideErr = ''; makeGuide(true); } }, '再試一次'));
  box.prepend(h);
}
function renderMsgs(scroll) {
  const box = $('#msgs'); box.textContent = '';
  renderHello();
  for (const m of S.msgs) box.append(msgNode(m));
  if (scroll !== false) box.scrollTop = box.scrollHeight;
}
function msgNode(m) {
  const n = el('div', { class: 'm ' + (m.role === 'user' ? 'u' : 'a'), 'data-id': m.id });
  if (m.role === 'user') {
    if (m.quote) {
      const q = el('div', { class: 'q', title: '點一下展開／跳到該頁', text: `p.${m.page}　${m.quote}` });
      q.onclick = () => { q.classList.toggle('open'); if (m.anchor) goPage(m.anchor[0], m.anchor[1]); else goPage(m.page - 1); };
      n.append(q);
    }
    if (m.img) { const im = el('img', { class: 'qimg', src: m.img, alt: '框選的圖片', title: '跳到第 ' + m.page + ' 頁' }); im.onclick = () => goPage(m.anchor ? m.anchor[0] : m.page - 1, m.anchor ? m.anchor[1] : undefined); n.append(im); }
    n.append(el('div', { class: 'bub', text: m.text || '' }));
  } else {
    const b = el('div', { class: 'bub' }); n.append(b);
    fillAssistant(n, m);
  }
  return n;
}
function fillAssistant(n, m) {
  const b = n.querySelector('.bub');
  if (m.text) renderMD(b, m.text); else b.textContent = '';
  if (!m.text && !m.err) b.append(el('span', { class: 'think', text: '思考中' }));
  const old = n.querySelector('.meta'); if (old) old.remove();
  const ex = n.querySelector('.err'); if (ex) ex.remove();
  if (m.err) n.append(el('div', { class: 'err', text: m.err }));
  if (S.busy && S.busy.am === m) return;
  const meta = el('div', { class: 'meta' });
  meta.append(el('span', { text: (MODELS[m.model]?.label || '') + (m.applied && m.applied !== MODELS[m.model]?.label ? `（實際：${m.applied}）` : '') + (m.note ? '・' + m.note : '') }));
  if (m.text) {
    meta.append(el('button', { onclick: () => pinNote(m) }, '釘成筆記'));
    meta.append(el('button', { onclick: () => navigator.clipboard.writeText(m.text).then(() => toast('已複製'), () => toast('無法複製')) }, '複製'));
  }
  if (m.err && m.err !== '已停止') {
    const k = S.msgs.indexOf(m), u = S.msgs[k - 1];
    if (u && u.role === 'user') meta.append(el('button', { onclick: () => retry(u, m) }, '再試一次'));
  }
  n.append(meta);
}
function paintMsg(m, final) {
  const n = document.querySelector(`.m[data-id="${CSS.escape(m.id)}"]`); if (!n) return;
  if (!final) { if (paintMsg.raf) return; paintMsg.raf = requestAnimationFrame(() => { paintMsg.raf = 0; fillAssistant(n, m); stick(); }); return; }
  fillAssistant(n, m); stick();
}
function stick() { const box = $('#msgs'); if (box.scrollHeight - box.scrollTop - box.clientHeight < 160) box.scrollTop = box.scrollHeight; }
function retry(u, a) {
  S.msgs = S.msgs.filter((x) => x !== u && x !== a);
  renderMsgs();
  if (u.region) return ask(u.act === 'figask' ? 'ask' : 'figure', { region: { ...u.region, thumb: u.img }, question: u.act === 'figask' ? u.text : undefined });
  const sel = u.quote ? { text: u.quote, quads: [{ page: u.anchor ? u.anchor[0] : u.page - 1, quads: [[0, u.anchor ? u.anchor[1] : 0, 0, 0, 0, 0, 0, 0]] }] } : null;
  ask(u.act || 'ask', { sel, question: u.act === 'ask' ? u.text : undefined });
}
function pinNote(m) {
  if (!canEdit()) { toast('筆記還在從雲端載入，稍等一下再釘'); return; }
  const k = S.msgs.indexOf(m), u = S.msgs[k - 1];
  const pi = u?.anchor ? u.anchor[0] : (u ? u.page - 1 : S.curPage);
  const p = S.pages[pi]; if (!p) return;
  const top = u?.anchor ? u.anchor[1] : p.page.view[3] - 40;
  const x = p.page.view[2] - 26;
  const plain = m.text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/^#{1,4}\s+/gm, '').replace(/[〔［\[]\s*p\.?\s*(\d+(?:\s*[-–]\s*\d+)?)\s*[〕］\]]/g, '(p.$1)');
  const head = u ? ((u.act === 'ask' || u.act === 'figask') ? '問：' + u.text : u.text) + '\n\n' : '';
  const it = newItem({ page: pi, type: 'note', author: 'Claude', color: hex2rgb('#ffd43b'), rect: [x, top - 20, x + 20, top], text: head + plain });
  commit(() => S.items.push(it));
  goPage(pi, top);
  toast('已釘成便利貼，會一起存進 PDF');
}

/* guide panel and more menu */
function toggleGuide() { const g = $('#guide'); if (g.classList.contains('hide')) { g.classList.remove('hide'); paintGuide(); } else closeGuide(); }
function closeGuide() { $('#guide').classList.add('hide'); }
function paintGuide() {
  const g = $('#guide'); if (g.classList.contains('hide')) return;
  g.textContent = '';
  const head = el('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px' }, el('b', { text: '論文導讀卡' }), el('button', { class: 'btn', onclick: closeGuide }, '關閉'));
  g.append(head);
  const b = el('div', { class: 'bub' }); g.append(b);
  if (S.guideBusy === S.openSeq) { if (S.guideLive) renderMD(b, S.guideLive); b.append(el('div', { class: 'think', text: '整理中' })); return; }
  if (S.paper?.guide) { renderMD(b, S.paper.guide); g.append(el('button', { class: 'btn', style: 'margin-top:14px', onclick: () => makeGuide(true) }, '重新產生')); }
  else g.append(el('p', { class: 'muted', text: '還沒有導讀卡。' }), el('button', { class: 'btn pri', onclick: () => makeGuide(true) }, '產生導讀卡'));
}
function moreMenu(anchor) {
  showPop(anchor.getBoundingClientRect(), [
    ['考考我', () => openQuiz()],
    ['整篇論文的批判性閱讀', () => ask('critiqueAll')],
    null,
    ['重新產生導讀卡', () => { if (!$('#guide').classList.contains('hide')) paintGuide(); makeGuide(true); }],
    ['下載含筆記的 PDF', () => exportPdf(S.paper, true)],
    ...(Mirror.on && Mirror.pathOf(S.paper.id) ? [['在 Finder 中顯示（Adobe 資料夾）', () => S.desktop.shell.showItemInFolder(Mirror.pathOf(S.paper.id)).catch(() => toast('找不到檔案'))]] : []),
    null,
    ['清除這篇的對話', async () => {
      if (!S.paper) return;
      if (!(await confirmDlg('清除對話？', '這篇論文的對話紀錄和討論摘要會從雲端刪除，導讀卡和 PDF 筆記會保留。', '清除'))) return;
      const pid = S.paper.id;
      S.msgs = []; S.chunk = { id: 'c0001', items: [] }; renderMsgs();
      dbUpdate({ summary: '', summarizedUpTo: 0, msgCount: 0 });
      if (dbOK()) dbQ = dbQ.then(async () => { const ch = await paperRef(pid).collection('chat').get(); for (const d of ch.docs) await paperRef(pid).collection('chat').doc(d.id).delete(); }).catch(() => toast('清除時發生錯誤'));
    }, true],
  ]);
}

/* ================= phase 3: long documents ================= */
const isLong = () => S.pageBytes.reduce((a, b) => a + b, 0) > PAPER_BUDGET;
const STOP = new Set('the and for with that this from are was were been have has had not but they their them which what when where who how its into than then also these those such can may will would could should our your his her one two all any each more most other some very about between within without upon over under using used use based study studies paper results result data analysis there here only both well even much many'.split(' '));
function toks(t) {
  const s = String(t || '').toLowerCase(), out = [];
  for (const w of s.match(/[a-z][a-z-]{2,}/g) || []) if (!STOP.has(w)) out.push(w);
  for (const seg of s.match(/[㐀-鿿]+/g) || []) for (let i = 0; i + 1 < seg.length; i++) out.push(seg.slice(i, i + 2));
  return out;
}
function termIndex() {
  if (S.tf) return S.tf;
  const pages = S.texts.map((t) => { const m = new Map(); const ts = toks(t); for (const w of ts) m.set(w, (m.get(w) || 0) + 1); return { m, n: ts.length || 1 }; });
  const df = new Map();
  for (const p of pages) for (const w of p.m.keys()) df.set(w, (df.get(w) || 0) + 1);
  return (S.tf = { pages, df });
}
function pickPages(focus, query, budget) {
  const { pages, df } = termIndex(), N = pages.length;
  const q = [...new Set(toks(query))];
  const scores = pages.map((p, i) => {
    let s = 0;
    for (const w of q) { const c = p.m.get(w); if (c) s += (1 + Math.log(c)) * Math.log(1 + N / (df.get(w) || 1)); }
    return [i, s / Math.sqrt(1 + p.n / 400)];
  });
  const order = [focus, focus + 1, focus - 1, focus + 2].filter((i) => i >= 0 && i < N);
  const top = scores.filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 25);
  top.forEach(([i], r) => { for (const j of r < 5 ? [i, i + 1, i - 1] : [i]) if (j >= 0 && j < N && !order.includes(j)) order.push(j); });
  const keep = []; let used = 0;
  for (const i of order) { if (used + S.pageBytes[i] > budget) continue; keep.push(i); used += S.pageBytes[i]; }
  return keep.sort((a, b) => a - b);
}
function notesText(maxBytes) {
  let lines = S.notes.map((t, i) => `〔p.${i + 1}〕${t || ''}`);
  let txt = lines.join('\n');
  if (bytesOf(txt) > maxBytes) { lines = S.notes.map((t, i) => `〔p.${i + 1}〕${(t || '').slice(0, 24)}`); txt = lines.join('\n'); }
  return txt;
}
function longBlock(focus, query) {
  const title = (S.paper?.title || S.name).replace(/"/g, "'");
  const notes = notesText(110000);
  const keep = pickPages(focus, query, PAPER_BUDGET - bytesOf(notes) - 3000);
  return `（這是長文件模式：全文共 ${S.texts.length} 頁，太長沒辦法一次附上。<page_notes> 是每一頁的重點摘要；<pages> 只附上和這次問題最相關的幾頁全文（第 ${keep.map((i) => i + 1).join('、')} 頁）。回答細節時以附上的全文為準；如果需要的內容只在摘要裡，請明說是根據摘要，並告訴她可以去看哪幾頁。）\n<page_notes title="${title}">\n${notes}\n</page_notes>\n<pages>\n` + keep.map((i) => `〔p.${i + 1}〕\n${S.texts[i]}`).join('\n\n') + '\n</pages>';
}
function notesOnlyPrefix() {
  const notes = notesText(150000);
  const room = PAPER_BUDGET - bytesOf(notes) - 3000;
  const first = []; let used = 0;
  for (let i = 0; i < Math.min(4, S.texts.length); i++) { if (used + S.pageBytes[i] > room) break; first.push(i); used += S.pageBytes[i]; }
  return [{ role: 'user', content: INSTR + `\n\n（長文件：共 ${S.texts.length} 頁。以下是每一頁的重點摘要，以及前幾頁的全文。）\n<page_notes>\n${notes}\n</page_notes>\n<pages>\n` + first.map((i) => `〔p.${i + 1}〕\n${S.texts[i]}`).join('\n\n') + '\n</pages>' }, { role: 'assistant', content: '我已經看過每頁重點和開頭幾頁，可以開始。' }];
}
const notesCol = (pid) => paperRef(pid).collection('notes');
async function loadNotes(seq) {
  if (!dbOK()) return;
  try {
    const snap = await withTimeout(notesCol(S.paper.id).get(), 10000);
    if (seq !== S.openSeq || !snap.docs.length) return;
    const notes = new Array(S.texts.length).fill('');
    for (const d of snap.docs) { const v = d.data(); (v.notes || []).forEach((t, k) => { if (v.from + k < notes.length) notes[v.from + k] = t; }); }
    if (notes.filter(Boolean).length >= S.texts.length * 0.6) S.notes = notes;
  } catch (e) { }
}
async function buildIndex() {
  if (!S.sample || !S.paper || S.indexBusy === S.openSeq) return;
  const open = S.openSeq, pid = S.paper.id, N = S.texts.length;
  S.indexBusy = open; S.indexErr = '';
  const chunks = []; let cur = [], used = 0;
  for (let i = 0; i < N; i++) {
    if (cur.length && (used + S.pageBytes[i] > 140000 || cur.length >= 60)) { chunks.push(cur); cur = []; used = 0; }
    cur.push(i); used += S.pageBytes[i];
  }
  if (cur.length) chunks.push(cur);
  const notes = new Array(N).fill('');
  try {
    for (let c = 0; c < chunks.length; c++) {
      S.indexProg = `${c + 1} / ${chunks.length}`; renderHello();
      const pg = chunks[c];
      const prompt = `下面是一份長文件的第 ${pg[0] + 1}–${pg[pg.length - 1] + 1} 頁。請為每一頁寫一行重點（繁體中文，30～60 字，保留關鍵術語原文），每頁一行，格式固定：
〔p.頁碼〕重點
空白頁、目錄或參考文獻頁寫簡短標記即可，例如「〔p.88〕參考文獻」。只輸出這些行，不要其他文字。

<pages>
${pg.map((i) => `〔p.${i + 1}〕\n${S.texts[i]}`).join('\n\n')}
</pages>`;
      const res = await S.sample(prompt, { model: MODELS.haiku.id, modelTier: 'quick', cache: false });
      if (open !== S.openSeq) return;
      for (const line of res.text.split('\n')) { const m = line.match(/〔\s*p\.?\s*(\d+)\s*〕\s*(.*)/); if (m && +m[1] >= 1 && +m[1] <= N) notes[+m[1] - 1] = m[2].trim().slice(0, 160); }
    }
    S.notes = notes; S.tf = null;
    if (dbOK()) {
      const col = notesCol(pid);
      for (let f = 0, k = 0; f < N; f += 300, k++) await col.doc('n' + String(k).padStart(3, '0')).set({ from: f, notes: notes.slice(f, f + 300) });
    }
  } catch (e) { if (open === S.openSeq) S.indexErr = errText(e); }
  finally { if (S.indexBusy === open) S.indexBusy = false; S.indexProg = ''; if (open === S.openSeq) renderHello(); }
}
async function prepareClaude(seq) {
  if (!S.texts.join('').trim()) return;
  if (isLong()) {
    await loadNotes(seq);
    if (seq !== S.openSeq) return;
    if (!S.notes) { renderHello(); await buildIndex(); if (seq !== S.openSeq) return; }
  }
  if (!S.paper.guide) makeGuide();
}

/* ================= phase 3: quiz ================= */
async function outlinePages() {
  if (S.outlinePages) return S.outlinePages;
  const out = [];
  try {
    const walk = async (items, d) => { for (const it of items) { if (d > 1) continue; try { let dest = it.dest; if (typeof dest === 'string') dest = await S.pdf.getDestination(dest); if (Array.isArray(dest)) { const idx = typeof dest[0] === 'number' ? dest[0] : await S.pdf.getPageIndex(dest[0]); out.push({ title: it.title, page: idx }); } } catch (e) { } if (it.items) await walk(it.items, d + 1); } };
    const ol = await S.pdf.getOutline(); if (ol) await walk(ol, 0);
  } catch (e) { }
  out.sort((a, b) => a.page - b.page);
  return (S.outlinePages = out);
}
async function sectionRange() {
  const cur = S.curPage, ol = await outlinePages();
  if (ol.length >= 2) {
    let k = -1; for (let i = 0; i < ol.length; i++) if (ol[i].page <= cur) k = i;
    if (k >= 0) { const a = ol[k].page; let b = S.pages.length - 1; for (let i = k + 1; i < ol.length; i++) if (ol[i].page > a) { b = ol[i].page - (ol[i].page > a ? 0 : 0); break; } return { a, b: Math.max(a, Math.min(b, S.pages.length - 1)), title: ol[k].title }; }
  }
  return { a: Math.max(0, cur - 1), b: Math.min(S.pages.length - 1, cur + 1), title: '' };
}
function closeQuiz() { $('#quiz').classList.add('hide'); }
async function openQuiz(preset) {
  if (!S.paper) return;
  if (!S.sample) { toast('這裡無法使用 Claude'); return; }
  if ($('#chat').classList.contains('hide')) toggleChat();
  closeGuide();
  const q = $('#quiz'); q.classList.remove('hide'); q.textContent = '';
  q.append(quizHead('考考我'));
  if (preset) return runQuiz(preset);
  const sr = await sectionRange();
  const sel = S.curSel && S.curSel.text && S.curSel.text.length > 30 ? S.curSel : null;
  const opts = [
    { key: 'all', label: '整篇論文', sub: '概念、方法和結論各出一題' },
    { key: 'sec', label: sr.title ? `目前這一節：${sr.title}` : '目前看的這幾頁', sub: `第 ${sr.a + 1}–${sr.b + 1} 頁`, a: sr.a, b: sr.b },
  ];
  if (sel) opts.push({ key: 'sel', label: '剛剛選取的段落', sub: sel.text.slice(0, 60) + (sel.text.length > 60 ? '…' : ''), sel });
  q.append(el('p', { class: 'muted', text: '選一個範圍，Claude 會出 3 題（2 題選擇、1 題簡答），答完會給回饋。' }));
  for (const o of opts) q.append(el('button', { class: 'qopt', onclick: () => runQuiz(o) }, el('b', { text: o.label }), el('span', { class: 'muted', text: o.sub })));
}
function quizHead(t) {
  return el('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:10px' }, el('b', { text: t }), el('button', { class: 'btn', onclick: closeQuiz }, '關閉'));
}
async function runQuiz(scope) {
  const q = $('#quiz'); q.textContent = ''; q.append(quizHead('考考我・' + scope.label));
  q.append(el('div', { class: 'think', text: '出題中' }));
  const open = S.openSeq;
  const focus = scope.a != null ? scope.a : scope.sel ? scope.sel.quads[0].page : S.curPage;
  const range = scope.key === 'all' ? '整篇論文（題目要分散在不同章節）' : scope.key === 'sec' ? `第 ${scope.a + 1}–${scope.b + 1} 頁的內容` : `這段文字：「${scope.sel.text.slice(0, 3000)}」`;
  const query = scope.key === 'sel' ? scope.sel.text : scope.key === 'sec' ? S.texts.slice(scope.a, scope.b + 1).join(' ').slice(0, 4000) : '';
  const msgs = basePrefix(focus, query);
  if (S.paper?.guide) msgs.push({ role: 'user', content: '這是你先前整理的導讀卡：\n\n' + S.paper.guide }, { role: 'assistant', content: '好的。' });
  msgs.push({ role: 'user', content: `請根據${range}出 3 題理解測驗，幫我確認有沒有真的讀懂。前兩題是選擇題（四個選項、只有一個正確，干擾選項要看似合理），第三題是簡答題。考概念理解、因果關係和推理，不要考數字或細節記憶。用繁體中文。
只輸出 JSON，格式：
{"questions":[{"type":"mc","q":"題目","options":["選項一","選項二","選項三","選項四"],"answer":0,"explain":"為什麼這個答案對、其他錯在哪（附〔p.N〕）","page":1},{"type":"short","q":"題目","reference":"參考答案的要點（附〔p.N〕）","page":1}]}` });
  const m = MODELS[S.model];
  let data;
  try { data = await S.sample.json(msgs, { model: m.id, modelTier: m.tier, cache: false }); }
  catch (e) { if (open !== S.openSeq) return; q.lastChild.remove(); q.append(el('div', { class: 'err', text: '出題失敗：' + errText(e) }), el('button', { class: 'btn', onclick: () => runQuiz(scope) }, '再試一次')); return; }
  if (open !== S.openSeq) return;
  const qs = (data && Array.isArray(data.questions) ? data.questions : []).filter((x) => x && typeof x.q === 'string' && (x.type === 'short' ? true : Array.isArray(x.options) && x.options.length >= 2 && Number.isInteger(x.answer) && x.answer >= 0 && x.answer < x.options.length)).slice(0, 5);
  if (!qs.length) { q.lastChild.remove(); q.append(el('div', { class: 'err', text: '題目格式不對，請再試一次。' }), el('button', { class: 'btn', onclick: () => runQuiz(scope) }, '再試一次')); return; }
  S.quiz = { scope, qs, i: 0, res: [], open };
  showQ();
}
function showQ() {
  const Z = S.quiz, q = $('#quiz'); if (!Z || Z.open !== S.openSeq) return;
  q.textContent = ''; q.append(quizHead('考考我・' + Z.scope.label));
  if (Z.i >= Z.qs.length) return finishQuiz();
  const it = Z.qs[Z.i];
  q.append(el('div', { class: 'muted', style: 'font-size:12px;margin-bottom:4px', text: `第 ${Z.i + 1} / ${Z.qs.length} 題${it.type === 'short' ? '・簡答' : '・選擇'}` }));
  const qb = el('div', { class: 'bub qtext' }); renderMD(qb, it.q); q.append(qb);
  const fb = el('div', { class: 'bub qfb' });
  const next = el('button', { class: 'btn pri', style: 'margin-top:12px', onclick: () => { Z.i++; showQ(); } }, Z.i + 1 < Z.qs.length ? '下一題' : '看結果');
  if (it.type !== 'short') {
    const btns = it.options.map((o, k) => el('button', { class: 'qopt', onclick: () => {
      for (const b of btns) b.disabled = true;
      btns[it.answer].classList.add('ok'); if (k !== it.answer) btns[k].classList.add('no');
      Z.res[Z.i] = { ok: k === it.answer, pick: k };
      fb.textContent = ''; fb.append(el('b', { text: k === it.answer ? '答對了！' : '再想想：正確答案是「' + it.options[it.answer] + '」' }));
      const ex = el('div'); renderMD(ex, it.explain || ''); fb.append(ex);
      q.append(fb, next);
    } }, String.fromCharCode(65 + k) + '. ' + o));
    for (const b of btns) q.append(b);
  } else {
    const ta = el('textarea', { class: 'qans', rows: 4, placeholder: '用自己的話回答，寫重點就好' });
    const go = el('button', { class: 'btn pri', style: 'margin-top:8px', onclick: async () => {
      const ans = ta.value.trim(); if (!ans) { toast('先寫一點答案'); return; }
      go.disabled = true; ta.readOnly = true;
      fb.textContent = ''; fb.append(el('div', { class: 'think', text: '批改中' })); q.append(fb);
      let txt = '';
      try {
        const r = await S.sample(`你是溫和但嚴謹的助教，請批改一題論文閱讀簡答題。用繁體中文，格式：第一行只寫「答對了」「部分正確」或「需要再想想」其中一個；接著用 2～3 句說明她答到了什麼、漏了什麼，最後附上可以回去看的頁碼〔p.N〕。\n\n題目：${it.q}\n參考答案要點：${it.reference || ''}\n她的回答：${ans}`, { model: MODELS.haiku.id, modelTier: 'quick', cache: false });
        txt = r.text.trim();
      } catch (e) { txt = '沒辦法批改：' + errText(e) + '\n\n參考答案要點：' + (it.reference || ''); }
      if (S.quiz !== Z) return;
      const verdict = /^答對/.test(txt) ? 'ok' : /^部分/.test(txt) ? 'part' : 'no';
      Z.res[Z.i] = { ans, verdict, fb: txt };
      fb.textContent = ''; renderMD(fb, txt);
      const ref = el('details', { style: 'margin-top:6px' }, el('summary', { text: '看參考答案' })); const rb = el('div'); renderMD(rb, it.reference || ''); ref.append(rb); fb.append(ref);
      q.append(next);
    } }, '送出答案');
    q.append(ta, go);
    setTimeout(() => ta.focus(), 0);
  }
}
function finishQuiz() {
  const Z = S.quiz, q = $('#quiz');
  const mcs = Z.qs.map((x, k) => [x, Z.res[k]]).filter(([x]) => x.type !== 'short');
  const right = mcs.filter(([, r]) => r && r.ok).length;
  const shorts = Z.qs.map((x, k) => [x, Z.res[k]]).filter(([x]) => x.type === 'short');
  const sv = { ok: '答對了', part: '部分正確', no: '需要再想想' };
  q.append(el('h3', { style: 'margin:6px 0', text: `選擇題答對 ${right} / ${mcs.length}` }));
  for (const [x, r] of shorts) q.append(el('p', { text: '簡答題：' + (r ? sv[r.verdict] : '沒有作答') }));
  q.append(el('p', { class: 'muted', text: '結果已經記在對話裡，之後問 Claude 時它也會知道你哪裡還不熟。' }));
  q.append(el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, el('button', { class: 'btn pri', onclick: () => runQuiz(Z.scope) }, '同範圍再出一份'), el('button', { class: 'btn', onclick: () => openQuiz() }, '換個範圍'), el('button', { class: 'btn', onclick: closeQuiz }, '回到對話')));
  // record in chat
  const lines = Z.qs.map((x, k) => {
    const r = Z.res[k];
    if (x.type === 'short') return `${k + 1}. ${x.q}\n- 她的回答：${r ? r.ans : '（沒有作答）'}\n- 批改：${r ? r.fb.replace(/\n+/g, ' ') : ''}`;
    return `${k + 1}. ${x.q}\n- 她選：${r ? x.options[r.pick] : '（沒有作答）'}（${r && r.ok ? '答對' : '答錯'}；正確答案：${x.options[x.answer]}）\n- ${(x.explain || '').replace(/\n+/g, ' ')}`;
  });
  const um = { id: rid('m'), role: 'user', act: 'quiz', text: '考考我：' + Z.scope.label, page: S.curPage + 1, ts: Date.now() };
  um.prompt = `（我剛做了一份「${Z.scope.label}」的理解測驗。）`;
  const am = { id: rid('m'), role: 'assistant', text: `**測驗結果：選擇題 ${right} / ${mcs.length}${shorts.length ? '，簡答題' + shorts.map(([, r]) => (r ? sv[r.verdict] : '沒有作答')).join('、') : ''}**\n\n` + lines.join('\n\n'), model: S.model, ts: Date.now() + 1 };
  S.msgs.push(um, am); renderMsgs(); persist([um, am]);
  S.quiz = null;
}

/* ================= phase 2: search ================= */
function pageIdx(p) {
  if (p.idx) return p.idx;
  let s = ''; const map = []; let ord = 0;
  for (let k = 0; k < (p.tc ? p.tc.items.length : 0); k++) {
    const it = p.tc.items[k]; if (it.str === undefined) continue;
    map.push([s.length, k, ord++]); s += it.str; if (it.hasEOL) s += ' ';
  }
  return (p.idx = { s, map });
}
function openSearch(q) {
  if (!S.paper) return;
  if ($('#side').classList.contains('hide')) toggleThumbs();
  sideTab('search');
  if (q != null) { $('#sIn').value = q.replace(/\s+/g, ' ').trim(); runSearch($('#sIn').value); }
}
function runSearch(q) {
  q = (q || '').replace(/\s+/g, ' ').trim();
  S.sq = $('#sIn').value; S.sHits = []; S.sCur = -1;
  const box = $('#sRes'); box.textContent = '';
  if (q.length < 1) { $('#sCount').textContent = ''; drawSearchAll(); return; }
  const re = new RegExp([...q.replace(/ /g, '')].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'), 'gi');
  for (const p of S.pages) {
    const { s } = pageIdx(p); re.lastIndex = 0; let m;
    while ((m = re.exec(s))) { if (!m[0].length) { re.lastIndex++; continue; } S.sHits.push({ page: p.i, a: m.index, b: m.index + m[0].length }); if (S.sHits.length >= 999) break; }
    if (S.sHits.length >= 999) break;
  }
  $('#sCount').textContent = S.sHits.length ? `共 ${S.sHits.length} 處` : '找不到';
  const shown = S.sHits.slice(0, 300);
  shown.forEach((h, k) => {
    const s = pageIdx(S.pages[h.page]).s;
    const pre = s.slice(Math.max(0, h.a - 40), h.a), post = s.slice(h.b, h.b + 60);
    box.append(el('button', { 'data-k': k, onclick: () => gotoHit(k) }, el('b', { text: '第 ' + (h.page + 1) + ' 頁' }), (h.a > 40 ? '…' : '') + pre, el('mark', { text: s.slice(h.a, h.b) }), post + '…'));
  });
  if (S.sHits.length > 300) box.append(el('div', { class: 'more', text: `只列出前 300 處，用 ↑↓ 可以逐一看完全部 ${S.sHits.length} 處` }));
  drawSearchAll();
  if (S.sHits.length) { const k = S.sHits.findIndex((h) => h.page >= S.curPage); S.sCur = (k < 0 ? 0 : k) - 1; }
}
function stepSearch(d) {
  if (!S.sHits.length) return;
  gotoHit((S.sCur + d + S.sHits.length) % S.sHits.length);
}
function hitRects(h) { // rects in page CSS units at zoom 1: [x, y, w, h]
  const p = S.pages[h.page], { map } = pageIdx(p), out = [];
  const pr = p.textDivs && p.rz ? p.el.getBoundingClientRect() : null;
  for (let j = 0; j < map.length; j++) {
    const [o, k, ord] = map[j], it = p.tc.items[k], L = it.str.length; if (!L) continue;
    const a = Math.max(h.a, o), b = Math.min(h.b, o + L); if (a >= b) continue;
    const div = pr && p.textDivs[ord];
    const tn = div && div.firstChild;
    if (tn && tn.nodeType === 3 && tn.textContent === it.str) {
      const r = document.createRange(); r.setStart(tn, a - o); r.setEnd(tn, b - o);
      for (const c of r.getClientRects()) out.push([(c.left - pr.left) / S.zoom, (c.top - pr.top) / S.zoom, c.width / S.zoom, c.height / S.zoom]);
      continue;
    }
    const tx = it.transform, w = it.width, hh = it.height || Math.hypot(tx[2], tx[3]);
    const x1 = tx[4] + (w * (a - o)) / L, x2 = tx[4] + (w * (b - o)) / L;
    const A = c1(p, x1, tx[5] + hh * 0.9), B = c1(p, x2, tx[5] - hh * 0.22);
    out.push([Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.abs(B[0] - A[0]), Math.abs(B[1] - A[1])]);
  }
  return out;
}
function drawSearch(p) {
  if (!p.ssvg) return;
  p.ssvg.textContent = '';
  S.sHits.forEach((h, k) => {
    if (h.page !== p.i) return;
    const cur = k === S.sCur;
    for (const r of hitRects(h)) p.ssvg.append(sv('rect', { x: r[0] - 0.5, y: r[1], width: r[2] + 1, height: r[3], fill: cur ? '#ff922b' : '#ffe066', 'fill-opacity': cur ? 0.75 : 0.6, rx: 1 }));
  });
}
function drawSearchAll() { for (const p of S.pages) drawSearch(p); }
function gotoHit(k) {
  const h = S.sHits[k]; if (!h) return;
  const prev = S.sHits[S.sCur];
  S.sCur = k;
  if (prev && prev.page !== h.page) drawSearch(S.pages[prev.page]);
  drawSearch(S.pages[h.page]);
  const r = hitRects(h)[0];
  if (r) { const p = S.pages[h.page]; view().scrollTo({ top: p.el.offsetTop + (r[1] - 80) * S.zoom, behavior: 'instant' }); } else goPage(h.page);
  $('#sCount').textContent = `${k + 1} / ${S.sHits.length}`;
  for (const b of document.querySelectorAll('#sRes button')) b.classList.toggle('on', +b.dataset.k === k);
  const on = document.querySelector('#sRes button.on'); if (on) on.scrollIntoView({ block: 'nearest' });
}

/* ================= phase 2: quick translate ================= */
function sentenceAround(pi, word) {
  const t = (S.texts[pi] || '').replace(/\s+/g, ' ');
  const w = word.replace(/\s+/g, ' ').trim();
  const i = t.toLowerCase().indexOf(w.toLowerCase());
  if (i < 0) return w;
  let a = i, b = i + w.length;
  const zend = /[。？！；]/, eend = /[.?!]/;
  while (a > 0 && i - a < 300 && !zend.test(t[a - 1]) && !(eend.test(t[a - 2] || '') && t[a - 1] === ' ')) a--;
  while (b < t.length && b - i < 300 && !zend.test(t[b - 1] || '') && !(eend.test(t[b - 1] || '') && (t[b] === ' ' || b === t.length))) b++;
  return t.slice(a, b).trim();
}
let dictCtl = null;
function closeDict() { if (dictCtl) { dictCtl.abort(); dictCtl = null; } $('#dict').classList.add('hide'); }
async function quickTranslate(sel) {
  if (!S.sample) { toast('這裡無法使用 Claude'); return; }
  closeDict();
  const word = sel.text.replace(/\s+/g, ' ').trim().slice(0, 80);
  const pi = sel.quads[0].page;
  const sentence = sentenceAround(pi, word);
  const card = $('#dict'), body = $('#dictB'), foot = $('#dictF');
  $('#dictW').textContent = word;
  body.textContent = ''; body.append(el('span', { class: 'think', text: '查詢中' }));
  foot.textContent = '';
  card.classList.remove('hide');
  card.style.left = Math.max(8, Math.min(innerWidth - 340, sel.last.left - 20)) + 'px';
  card.style.top = Math.max(56, Math.min(innerHeight - 260, sel.last.bottom + 10)) + 'px';
  const ctl = new AbortController(); dictCtl = ctl;
  const zh = isZh(word);
  $('#dictW').textContent = word;
  const prompt = zh ? `你是中文學術閱讀的隨身詞典。用繁體中文解釋下面的詞語，格式固定、簡短：
**${word}**　注音（漢語拼音）　詞性
**意思**：一般的意思，1～2 個
**在這篇論文**：它在下面這個句子裡的具體意思（一句話）；如果是學術術語，補上常見的英文對應詞
**例句**：一個簡短的學術用法例句
如果是專有名詞、人名或書名，就改成一兩句簡介，不用注音和詞性。

論文標題：${S.paper?.title || S.name}
出現的句子（第 ${pi + 1} 頁）：${sentence}` : `你是英文學術閱讀的隨身字典。用繁體中文解釋下面的英文字詞，格式固定、簡短：
**${word}** /KK 音標/ 詞性
**意思**：最常見的 1～2 個中文意思
**在這篇論文**：它在下面這個句子裡的意思（一句話）
**例句**：一個簡短的學術用法例句（英文，下一行附中文）
如果是片語或專有名詞，就解釋整個片語，音標可以省略。

論文標題：${S.paper?.title || S.name}
出現的句子（第 ${pi + 1} 頁）：${sentence}`;
  let text = '';
  try {
    const res = await S.sample(prompt, { model: MODELS.haiku.id, modelTier: 'quick', signal: ctl.signal, onText: ({ text: t }) => { text = t; renderMD(body, t); } });
    text = res.text; renderMD(body, text);
  } catch (e) {
    if (e && e.code === 'cancelled') return;
    body.textContent = ''; body.append(el('div', { class: 'err', text: errText(e) }));
  }
  if (dictCtl !== ctl) return;
  dictCtl = null;
  foot.append(el('button', { onclick: () => { closeDict(); openSearch(word); } }, '全文搜尋'));
  foot.append(el('button', { onclick: () => { closeDict(); setQuote(sel); } }, '追問 Claude'));
  if (text && canEdit()) foot.append(el('button', { onclick: () => {
    const q = sel.quads[0].quads[0], p = S.pages[pi], x = p.page.view[2] - 26;
    const plain = text.replace(/\*\*(.+?)\*\*/g, '$1');
    const it = newItem({ page: pi, type: 'note', author: 'Claude', color: hex2rgb('#ffd43b'), rect: [x, q[1] - 20, x + 20, q[1]], text: plain });
    commit(() => S.items.push(it)); closeDict(); toast('已釘成便利貼');
  } }, '釘成筆記'));
  if (text) foot.append(el('button', { onclick: () => navigator.clipboard.writeText(text).then(() => toast('已複製'), () => toast('無法複製')) }, '複製'));
}

/* ================= phase 2: box select for figures ================= */
let boxState = null;
function clearBox() { if (boxState && boxState.div) boxState.div.remove(); boxState = null; if ($('#selBar').dataset.box) { hideSelBar(); delete $('#selBar').dataset.box; } }
function startBox(p, e) {
  clearBox();
  const r = p.el.getBoundingClientRect();
  const x0 = e.clientX - r.left, y0 = e.clientY - r.top;
  const div = el('div', { class: 'boxsel', style: `left:${x0}px;top:${y0}px;width:0;height:0` });
  p.el.append(div);
  boxState = { p, div };
  p.cap.setPointerCapture(e.pointerId);
  let x1 = x0, y1 = y0;
  const mv = (ev) => {
    x1 = Math.max(0, Math.min(r.width, ev.clientX - r.left)); y1 = Math.max(0, Math.min(r.height, ev.clientY - r.top));
    Object.assign(div.style, { left: Math.min(x0, x1) + 'px', top: Math.min(y0, y1) + 'px', width: Math.abs(x1 - x0) + 'px', height: Math.abs(y1 - y0) + 'px' });
  };
  const up = (ev) => {
    p.cap.removeEventListener('pointermove', mv); p.cap.removeEventListener('pointerup', up);
    if (Math.abs(x1 - x0) < 12 || Math.abs(y1 - y0) < 12) { clearBox(); return; }
    const pr = p.el.getBoundingClientRect();
    const a = toPdf(p, pr.left + Math.min(x0, x1), pr.top + Math.min(y0, y1)), b = toPdf(p, pr.left + Math.max(x0, x1), pr.top + Math.max(y0, y1));
    const rect = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    const region = { page: p.i, rect };
    boxState.region = region;
    showBoxBar(region, div.getBoundingClientRect());
  };
  p.cap.addEventListener('pointermove', mv); p.cap.addEventListener('pointerup', up);
}
function showBoxBar(region, rr) {
  const bar = $('#selBar'); bar.textContent = ''; bar.dataset.box = '1';
  const add = (label, fn) => bar.append(el('button', { onclick: () => { hideSelBar(); delete bar.dataset.box; fn(); } }, label));
  add('解釋這張圖表', () => { clearBox(); setTool('select'); ask('figure', { region }); });
  add('問 Claude…', async () => {
    clearBox(); setTool('select');
    if (!(await canImages())) { toast('這個環境無法把圖片傳給 Claude'); return; }
    try { region.thumb = await thumbOf(await regionBlob(region)); } catch (e) { }
    setQuote({ region });
  });
  add('取消', () => clearBox());
  placeBar(bar, rr, rr);
}
async function canImages() {
  if (S.imgOK != null) return S.imgOK;
  try { const l = await S.sample.limits(); S.imgOK = !!(l && l.images); } catch (e) { S.imgOK = false; }
  return S.imgOK;
}
async function regionBlob(region) {
  const p = S.pages[region.page], r = region.rect;
  const a = c1(p, r[0], r[3]), b = c1(p, r[2], r[1]);
  const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
  const sc = Math.max(1, Math.min(4, 1600 / Math.max(w, h)));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
  const g = c.getContext('2d', { alpha: false }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  const vp = p.page.getViewport({ scale: sc, offsetX: -x * sc, offsetY: -y * sc });
  await p.page.render({ canvasContext: g, viewport: vp, annotationMode: pdfjsLib.AnnotationMode.DISABLE }).promise;
  return await new Promise((res, rej) => c.toBlob((bl) => (bl ? res(bl) : rej(new Error('blob'))), 'image/png'));
}
async function thumbOf(blob) {
  const bmp = await createImageBitmap(blob);
  const sc = Math.min(1, 360 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}

boot();
}
