/* 环境微生物学 · 三天冲刺 —— 单页应用（F1 数据 + 最小可用记忆流） */
'use strict';

const KEY = 'em_state_v1';
const DAY = 86400000;
const PLAN_DAYS = 3;
const BOX_MAX = 4;
const INTERVAL = { 0: 0.02, 1: 0.25, 2: 0.9, 3: 2.2, 4: 999 }; // 天

let DATA = null;
let ST = null;
const VIEW = { tab: 'today', chId: null, cardId: null, back: 'list', tblId: null, mask: {}, queue: null, qi: 0, done: false };

/* ---------------- 状态 ---------------- */
function today0() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
function loadState() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
  if (!s || s.v !== 1) s = { v: 1, start: today0(), box: {}, due: {}, wrong: {}, seen: {}, graded: 0 };
  return s;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(ST)); } catch (e) {} }
function boxOf(id) { const b = ST.box[id]; return b === undefined ? -1 : b; }
function mastered() { return DATA.items.filter(i => boxOf(i.id) >= 3).length; }

/* ---------------- 数据读取 ---------------- */
function keyItems() { return DATA.items.filter(i => i.part === 1); }
function lowItems() { return DATA.items.filter(i => i.part === 2); }
function itemById(id) { return DATA.items.find(i => i.id === id); }
function chapterById(id) { return DATA.parts.flatMap(p => p.chapters).find(c => c.id === id); }
function itemLabel(it) {
  let s = String(it.chName).trim().replace(/\u3000+/g, ' ').replace(/\s+/g, ' ');
  if (/^绪\s*论$/.test(s)) s = '绪论';
  return it.part === 1 ? s : '（二）' + s;
}

/* ---------------- 三日分片 ---------------- */
function planInfo() {
  const total = keyItems().length;
  const per = Math.ceil(total / PLAN_DAYS);
  const dayIdx = Math.min(PLAN_DAYS - 1, Math.max(0, Math.floor((today0() - ST.start) / DAY)));
  return { total, per, dayIdx, day: dayIdx + 1, news: keyItems().slice(dayIdx * per, (dayIdx + 1) * per) };
}

function dueIds() {
  const now = Date.now();
  return DATA.items
    .filter(i => { const b = boxOf(i.id); return b >= 0 && b <= 3 && (ST.due[i.id] || 0) <= now; })
    .sort((a, b) => (ST.due[a.id] || 0) - (ST.due[b.id] || 0))
    .map(i => i.id);
}

function buildQueue(mode) {
  mode = mode || 'today';
  const p = planInfo();
  let ids;
  if (mode === 'hard') {
    ids = DATA.items.filter(i => { const b = boxOf(i.id); return b >= 0 && b <= 2; })
      .sort((a, b) => (ST.wrong[b.id] || 0) - (ST.wrong[a.id] || 0)).map(i => i.id);
  } else if (mode === 'more') {
    ids = keyItems().filter(i => boxOf(i.id) < 0).slice(0, 10).map(i => i.id);
  } else {
    const news = p.news.filter(i => boxOf(i.id) < 0).map(i => i.id);
    ids = dueIds().concat(news).filter((v, k, a) => a.indexOf(v) === k);
  }
  return ids;
}

function applyGrade(id, tag) {
  let b = Math.max(0, boxOf(id));
  if (tag === 'good') b = Math.min(BOX_MAX, b + 1);
  else if (tag === 'mid') b = Math.max(1, b);
  else { b = 0; ST.wrong[id] = (ST.wrong[id] || 0) + 1; }
  ST.box[id] = b;
  ST.seen[id] = Date.now();
  ST.due[id] = Date.now() + INTERVAL[b] * DAY;
  ST.graded = (ST.graded || 0) + 1;
  save();
}

/* ---------------- 小工具 ---------------- */
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function richText(s) {
  let t = esc(s);
  t = t.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  t = t.replace(/\^(\+|-|[A-Za-z0-9\u4e00-\u9fa5]{1,4})(?=[\s，。；、）]|$)/g, '<sup>$1</sup>');
  return t;
}
function tableHTML(t, rowMask) {
  let h = '<table class="tbl"><thead><tr>' + t.head.map(c => '<th>' + richText(c) + '</th>').join('') + '</tr></thead><tbody>';
  t.rows.forEach((r, ri) => {
    const on = rowMask && rowMask[ri] ? ' class="m"' : '';
    h += '<tr' + on + ' data-r="' + ri + '">' + r.map(c => '<td>' + richText(c) + '</td>').join('') + '</tr>';
  });
  return h + '</tbody></table>';
}
function answerHTML(it) {
  let h = '';
  if (it.points && it.points.length) h += '<ul>' + it.points.map(p => '<li>' + richText(p) + '</li>').join('') + '</ul>';
  (it.tables || []).forEach(t => { h += tableHTML(t, null); });
  if (it.nums && it.nums.length) h += '<div class="ask">数字：' + it.nums.map(n => esc(n)).join('、') + '</div>';
  return h || '<div class="ask">（这条没有展开内容）</div>';
}
let toastTimer = null;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 1500);
}
function setHeader(a, b) {
  document.getElementById('h-chapter').textContent = a || '环境微生物学';
  document.getElementById('h-count').textContent = b || '';
}

/* ---------------- 路由 ---------------- */
function go(tab) { VIEW.tab = tab; VIEW.chId = null; VIEW.cardId = null; VIEW.tblId = null; render(); }

function render() {
  const app = document.getElementById('app');
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === VIEW.tab));
  window.scrollTo(0, 0);
  app.innerHTML = '';
  if (VIEW.tab === 'today') return renderToday(app);
  if (VIEW.tab === 'all') return VIEW.cardId ? renderCardDetail(app) : (VIEW.chId ? renderChapterItems(app) : renderAll(app));
  if (VIEW.tab === 'tables') return VIEW.tblId ? renderTableOne(app) : renderTables(app);
  if (VIEW.tab === 'me') return renderMe(app);
}

/* ---------------- 今日 ---------------- */
function renderToday(app) {
  if (!VIEW.queue) { VIEW.queue = buildQueue('today'); VIEW.qi = 0; }
  const p = planInfo();
  const total = VIEW.queue.length;
  const doneN = Math.min(VIEW.qi, total);
  const due = dueIds().length;
  setHeader('第 ' + p.day + ' 天 / 共 ' + PLAN_DAYS + ' 天', '今日新 ' + p.news.length + ' 条 · 到期 ' + due + ' 条');

  let h = '<div class="rowline"><div class="bar"><i style="width:' + (total ? Math.round(doneN / total * 100) : 100) + '%"></i></div>' +
          '<span>' + doneN + ' / ' + total + '</span></div>';

  if (VIEW.done || total === 0 || VIEW.qi >= total) {
    h += '<div class="card"><div class="q">' + (VIEW.done ? '这一轮走完了' : '今天的队列清空了') + '</div>' +
         '<div class="ask">已掌握 ' + mastered() + ' / ' + DATA.items.length + ' 条。' +
         (p.dayIdx < PLAN_DAYS - 1 ? '明天会自动放出下一批，今天到期的复习也会继续出现。' : '三天分片已走完，接下来靠复习队列。') + '</div>' +
         '<button class="btn wide primary" id="b-hard">再过一遍「不会 / 模糊」的</button>' +
         '<button class="btn wide" id="b-more">再多刷 10 条没看过的</button>' +
         '<button class="btn wide" id="b-low">速览后六章（低置信）</button></div>';
    app.innerHTML = h;
    document.getElementById('b-hard').onclick = () => { VIEW.queue = buildQueue('hard'); VIEW.qi = 0; VIEW.done = false; render(); };
    document.getElementById('b-more').onclick = () => {
      const ids = buildQueue('more');
      if (!ids.length) return toast('没有更多没看过的条目了');
      VIEW.queue = ids; VIEW.qi = 0; VIEW.done = false; render();
    };
    document.getElementById('b-low').onclick = () => go('all');
    return;
  }

  const it = itemById(VIEW.queue[VIEW.qi]);
  const b = boxOf(it.id);
  h += '<div class="card">' +
       '<div class="meta"><span class="tag ' + (it.part === 1 ? 'key' : 'low') + '">' + (it.part === 1 ? '重点' : '低置信') + '</span>' +
       '<span>' + esc(itemLabel(it)) + '</span>' + (b >= 0 ? '<span>掌握 ' + '●'.repeat(b) + '○'.repeat(Math.max(0, BOX_MAX - b)) + '</span>' : '') + '</div>' +
       '<div class="q"><span class="qno">' + it.no + '.</span> ' + richText(it.title) + '</div>' +
       '<div class="ask" id="hint">先自己回想一遍，想完再点「看要点」核对，或者直接评自己。</div>' +
       '<div class="actions"><button class="btn bad" data-g="bad">不会</button>' +
       '<button class="btn mid" data-g="mid">模糊</button>' +
       '<button class="btn good" data-g="good">会</button></div>' +
       '<button class="btn wide" id="b-reveal">看要点</button>' +
       '<div class="a hide" id="ans"></div>' +
       '</div>';
  app.innerHTML = h;

  document.getElementById('b-reveal').onclick = function () {
    const a = document.getElementById('ans');
    a.innerHTML = answerHTML(it); a.classList.remove('hide');
    document.getElementById('hint').classList.add('hide');
    this.remove();
  };
  app.querySelectorAll('[data-g]').forEach(btn => {
    btn.onclick = () => { applyGrade(it.id, btn.dataset.g); VIEW.qi++; if (VIEW.qi >= VIEW.queue.length) VIEW.done = true; render(); };
  });
}

/* ---------------- 全部 ---------------- */
function renderAll(app) {
  setHeader('全部知识点', DATA.items.length + ' 条');
  let h = '';
  DATA.parts.forEach(p => {
    h += '<h2 class="sec">' + (p.id === 1 ? '第一篇　有官方提纲（重点）' : '第二篇　无提纲（低置信，只求印象）') + '</h2>';
    p.chapters.forEach(c => {
      const done = c.items.filter(i => boxOf(i.id) >= 3).length;
      const started = c.items.filter(i => boxOf(i.id) >= 0).length;
      h += '<div class="item" data-ch="' + c.id + '">' +
           '<span class="dot ' + (done === c.items.length ? 'b3' : started ? 'b2' : '') + '"></span>' +
           '<div class="t"><b>' + esc(c.name.replace(/\u3000+/g, ' ')) + '</b><br>' +
           '<span class="muted" style="font-size:12px">' + c.items.length + ' 条 · 已掌握 ' + done + '</span></div>' +
           '<span class="muted">›</span></div>';
    });
  });
  app.innerHTML = h;
  app.querySelectorAll('[data-ch]').forEach(el => { el.onclick = () => { VIEW.chId = el.dataset.ch; render(); }; });
}

function renderChapterItems(app) {
  const ch = chapterById(VIEW.chId);
  setHeader(ch.name.replace(/\u3000+/g, ' '), ch.items.length + ' 条');
  let h = '<button class="btn wide" id="b-back">‹ 返回目录</button>';
  ch.items.forEach(it => {
    const b = boxOf(it.id);
    h += '<div class="item ' + (b >= 3 ? 'done' : '') + '" data-it="' + it.id + '">' +
         '<span class="dot b' + Math.max(0, b) + '"></span>' +
         '<div class="t"><span class="qno">' + it.no + '.</span> ' + richText(it.title) + '</div></div>';
  });
  app.innerHTML = h;
  document.getElementById('b-back').onclick = () => { VIEW.chId = null; render(); };
  app.querySelectorAll('[data-it]').forEach(el => {
    el.onclick = () => { VIEW.cardId = el.dataset.it; VIEW.back = 'list'; render(); };
  });
}

function renderCardDetail(app) {
  const it = itemById(VIEW.cardId);
  setHeader(itemLabel(it), '第 ' + it.no + ' 条');
  const b = boxOf(it.id);
  let h = '<button class="btn wide" id="b-back">‹ 返回</button>';
  h += '<div class="card">' +
       '<div class="meta"><span class="tag ' + (it.part === 1 ? 'key' : 'low') + '">' + (it.part === 1 ? '重点' : '低置信') + '</span>' +
       '<span>' + esc(itemLabel(it)) + ' · 第 ' + it.no + ' 条</span>' +
       (b >= 0 ? '<span>' + '●'.repeat(b) + '○'.repeat(Math.max(0, BOX_MAX - b)) + '</span>' : '') + '</div>' +
       '<div class="q">' + richText(it.title) + '</div>' +
       '<div class="a">' + answerHTML(it) + '</div></div>' +
       '<div class="actions"><button class="btn bad" data-g="bad">不会</button>' +
       '<button class="btn mid" data-g="mid">模糊</button>' +
       '<button class="btn good" data-g="good">会</button></div>';
  app.innerHTML = h;
  document.getElementById('b-back').onclick = () => { VIEW.cardId = null; render(); };
  app.querySelectorAll('[data-g]').forEach(btn => {
    btn.onclick = () => { applyGrade(it.id, btn.dataset.g); toast('已记录'); VIEW.cardId = null; render(); };
  });
}

/* ---------------- 对比表 ---------------- */
function tables() {
  const out = [];
  DATA.items.forEach(it => (it.tables || []).forEach((t, k) => out.push({ key: it.id + '_' + k, item: it, tbl: t })));
  return out;
}
function renderTables(app) {
  const list = tables();
  setHeader('对比表', '共 ' + list.length + ' 张');
  let h = '<div class="ask" style="margin:2px 2px 12px">点开一张表，点任意一行就能遮住它，先自己默写，再点回来对答案。</div>';
  list.forEach(t => {
    h += '<div class="item" data-tbl="' + t.key + '"><span class="dot b2"></span>' +
         '<div class="t"><b>' + richText(t.item.title) + '</b><br>' +
         '<span class="muted" style="font-size:12px">' + esc(itemLabel(t.item)) + ' · ' + t.tbl.rows.length + ' 行</span></div>' +
         '<span class="muted">›</span></div>';
  });
  app.innerHTML = h;
  app.querySelectorAll('[data-tbl]').forEach(el => { el.onclick = () => { VIEW.tblId = el.dataset.tbl; VIEW.mask = {}; render(); }; });
}
function renderTableOne(app) {
  const t = tables().find(x => x.key === VIEW.tblId);
  setHeader(t.item.title, t.tbl.rows.length + ' 行');
  let h = '<button class="btn wide" id="b-back">‹ 返回</button>';
  h += '<div class="card"><div class="meta"><span class="tag">' + esc(itemLabel(t.item)) + '</span></div>' +
       '<div class="q" style="font-size:16px">' + richText(t.item.title) + '</div>';
  const body = tableHTML(t.tbl, VIEW.mask);
  h += body;
  h += '<div class="actions" style="grid-template-columns:1fr 1fr">' +
       '<button class="btn" id="b-maskall">全部遮住</button>' +
       '<button class="btn primary" id="b-showall">全部显示</button></div></div>';
  app.innerHTML = h;
  document.getElementById('b-back').onclick = () => { VIEW.tblId = null; render(); };
  document.getElementById('b-maskall').onclick = () => { t.tbl.rows.forEach((_, i) => { VIEW.mask[i] = true; }); render(); };
  document.getElementById('b-showall').onclick = () => { VIEW.mask = {}; render(); };
  app.querySelectorAll('[data-r]').forEach(tr => {
    tr.onclick = () => {
      const i = tr.dataset.r;
      if (VIEW.mask[i]) delete VIEW.mask[i]; else VIEW.mask[i] = true;
      tr.classList.toggle('m');
    };
  });
}

/* ---------------- 我的 ---------------- */
function renderMe(app) {
  setHeader('进度', '');
  const items = DATA.items;
  const m = items.filter(i => boxOf(i.id) >= 3).length;
  const l = items.filter(i => boxOf(i.id) >= 0 && boxOf(i.id) < 3).length;
  const n = items.length - m - l;
  let h = '<div class="stats"><div class="stat"><b>' + m + '</b><span>已掌握</span></div>' +
          '<div class="stat"><b>' + l + '</b><span>学习中</span></div>' +
          '<div class="stat"><b>' + n + '</b><span>没看过</span></div></div>';
  h += '<div class="ask" style="margin:10px 2px">共 ' + items.length + ' 条：前六章 ' + keyItems().length +
       ' 条（有提纲），其余 ' + lowItems().length + ' 条（无提纲，低置信）。累计评分 ' + (ST.graded || 0) + ' 次。</div>';

  const left = items.filter(i => boxOf(i.id) < 0);
  h += '<h2 class="sec">一条不落</h2>';
  if (!left.length) h += '<div class="ask">每一条都至少翻过一次了。</div>';
  else {
    h += '<div class="ask" style="margin-bottom:8px">还有 ' + left.length + ' 条没看过：</div>';
    left.slice(0, 40).forEach(it => {
      h += '<div class="item" data-it="' + it.id + '"><span class="dot"></span><div class="t">' +
           '<span class="qno">' + it.no + '.</span> ' + richText(it.title) +
           '<br><span class="muted" style="font-size:12px">' + esc(itemLabel(it)) + '</span></div></div>';
    });
  }

  const wr = items.filter(i => (ST.wrong[i.id] || 0) > 0).sort((a, b) => ST.wrong[b.id] - ST.wrong[a.id]);
  if (wr.length) {
    h += '<h2 class="sec">错得最多的</h2>';
    wr.slice(0, 12).forEach(it => {
      h += '<div class="item" data-it="' + it.id + '"><span class="dot b1"></span><div class="t">' + richText(it.title) +
           '<br><span class="muted" style="font-size:12px">错 ' + ST.wrong[it.id] + ' 次 · ' + esc(itemLabel(it)) + '</span></div></div>';
    });
  }

  h += '<h2 class="sec">设置</h2>' +
       '<button class="btn wide" id="b-export">导出进度备份</button>' +
       '<button class="btn wide" id="b-reset" style="margin-top:8px">清空进度，从第一天重来</button>' +
       '<div class="ask" style="margin-top:14px;font-size:12px">进度只存在这台手机里（localStorage），不上传任何地方。数据生成于 ' + esc(DATA.generated || '—') + '。</div>';
  app.innerHTML = h;
  app.querySelectorAll('[data-it]').forEach(el => {
    el.onclick = () => { VIEW.cardId = el.dataset.it; VIEW.tab = 'all'; VIEW.chId = null; render(); };
  });
  document.getElementById('b-export').onclick = () => {
    const blob = new Blob([JSON.stringify(ST)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '环境微生物学进度-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    toast('已导出');
  };
  document.getElementById('b-reset').onclick = () => {
    if (!confirm('清空全部进度，从第一天重新开始？')) return;
    localStorage.removeItem(KEY);
    ST = loadState(); VIEW.queue = null; VIEW.qi = 0; VIEW.done = false;
    render(); toast('已清空');
  };
}

/* ---------------- 启动 ---------------- */
document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => go(b.dataset.tab); });
document.getElementById('btn-menu').onclick = () => go('me');

fetch('data.json').then(r => r.json()).then(d => {
  DATA = d; ST = loadState();
  const allTab = document.querySelector('[data-tab="all"] i');
  if (allTab) allTab.textContent = DATA.items.length + ' 条';
  render();
}).catch(e => {
  document.getElementById('app').innerHTML = '<div class="empty">data.json 没加载出来：' + esc(e.message) +
    '<br>如果是直接双击打开的 html，浏览器会拦截本地读取，需要用 http 服务打开。</div>';
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}