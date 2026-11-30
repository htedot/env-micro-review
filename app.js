/* 环境微生物学 · 三天冲刺 —— 单页应用（F1 数据 + 最小可用记忆流） */
'use strict';

const KEY = 'em_state_v1';
const DAY = 86400000;
const PLAN_DAYS = 3;
const BOX_MAX = 4;
const INTERVAL = { 0: 0.02, 1: 0.25, 2: 0.9, 3: 2.2, 4: 999 }; // 天

let DATA = null;
let ST = null;
const VIEW = { tab: 'today', chId: null, cardId: null, back: 'list', tblId: null, mask: {}, queue: null, qi: 0, done: false, star: 0 };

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
  return String(it.chName || '').replace(/\u3000+/g, ' ').replace(/\s+/g, ' ').trim();
}
function starHTML(it) {
  const n = starOf(it);
  const cls = n === 3 ? 's3' : n === 2 ? 's2' : 's1';
  return '<span class="star ' + cls + '">' + '★'.repeat(n) + '</span>';
}

/* ---------------- 队列：星级优先 ----------------
   今晚只有一晚：★★★ 先全部过一遍，再往 ★★ 走，★ 只做速览。
   每轮默认 20 条（NEWS），到期的复习优先插在前面。 */
const NEWS = 20;
function starOf(it) { return it.star || 2; }
function unmastered() {
  return DATA.items.filter(i => boxOf(i.id) < 0)
    .sort((a, b) => starOf(b) - starOf(a) || a.id.localeCompare(b.id));
}
function planInfo() {
  const pool = unmastered();
  const news = pool.slice(0, NEWS);
  const left3 = DATA.items.filter(i => starOf(i) === 3 && boxOf(i.id) < 3).length;
  const leftAll = pool.length;
  return { news, left3, leftAll };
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
    ids = DATA.items.filter(i => boxOf(i.id) < 0)
      .sort((a, b) => starOf(b) - starOf(a) || a.id.localeCompare(b.id))
      .slice(0, 10).map(i => i.id);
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
  setHeader('今晚冲刺', '★★★ 还剩 ' + p.left3 + ' 条 · 本轮 ' + p.news.length + ' 条 · 到期 ' + due);

  let h = '<div class="rowline"><div class="bar"><i style="width:' + (total ? Math.round(doneN / total * 100) : 100) + '%"></i></div>' +
          '<span>' + doneN + ' / ' + total + '</span></div>';

  if (VIEW.done || total === 0 || VIEW.qi >= total) {
    h += '<div class="card"><div class="q">' + (VIEW.done ? '这一轮走完了' : '本轮清空') + '</div>' +
         '<div class="ask">已掌握 ' + mastered() + ' / ' + DATA.items.length + ' 条，★★★ 还剩 ' + p.left3 + ' 条没吃透。' +
         '接着按「不会 / 模糊」再滚一遍，或者开新一轮。' + '</div>' +
         '<button class="btn wide primary" id="b-hard">再过一遍「不会 / 模糊」的</button>' +
         '<button class="btn wide" id="b-more">再刷 10 条没看过的</button>' +
         '<button class="btn wide" id="b-low">去「全部」按章看</button></div>';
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
       '<div class="meta">' + starHTML(it) +
       '<span>' + esc(itemLabel(it)) + ' · 第 ' + it.no + ' 条</span>' + (b >= 0 ? '<span>掌握 ' + '●'.repeat(b) + '○'.repeat(Math.max(0, BOX_MAX - b)) + '</span>' : '') + '</div>' +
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
  const all = DATA.items;
  const pool = VIEW.star ? all.filter(i => starOf(i) === VIEW.star) : all;
  setHeader('全部 ' + all.length + ' 条', VIEW.star ? '只看 ' + '★'.repeat(VIEW.star) + '（' + pool.length + ' 条）' : '按章过');
  let h = '<div class="chips">' +
    [[0, '全部 ' + all.length], [3, '★★★ ' + all.filter(i => starOf(i) === 3).length],
     [2, '★★ ' + all.filter(i => starOf(i) === 2).length], [1, '★ ' + all.filter(i => starOf(i) === 1).length]]
      .map(([s, label]) => '<button class="chip' + (VIEW.star === s ? ' on' : '') + '" data-s="' + s + '">' + label + '</button>').join('') +
    '</div>';
  DATA.parts[0].chapters.forEach(c => {
    const its = c.items.filter(i => !VIEW.star || starOf(i) === VIEW.star);
    if (!its.length) return;
    const done = its.filter(i => boxOf(i.id) >= 3).length;
    const started = its.filter(i => boxOf(i.id) >= 0).length;
    h += '<div class="item" data-ch="' + c.id + '">' +
         '<span class="dot ' + (done === its.length ? 'b3' : started ? 'b2' : '') + '"></span>' +
         '<div class="t"><b>' + esc(c.name) + '</b><br>' +
         '<span class="muted" style="font-size:12px">' + its.length + ' 条 · ★★★ ' + its.filter(i => starOf(i) === 3).length +
         ' · 已掌握 ' + done + '</span></div>' +
         '<span class="muted">›</span></div>';
  });
  app.innerHTML = h;
  app.querySelectorAll('[data-s]').forEach(el => {
    el.onclick = () => { VIEW.star = Number(el.dataset.s); VIEW.chId = null; render(); };
  });
  app.querySelectorAll('[data-ch]').forEach(el => { el.onclick = () => { VIEW.chId = el.dataset.ch; render(); }; });
}

function renderChapterItems(app) {
  const ch = chapterById(VIEW.chId);
  const its = ch.items.filter(i => !VIEW.star || starOf(i) === VIEW.star);
  setHeader(ch.name, its.length + ' 条' + (VIEW.star ? '（只看 ' + '★'.repeat(VIEW.star) + '）' : ''));
  let h = '<button class="btn wide" id="b-back">‹ 返回目录</button>';
  its.forEach(it => {
    const b = boxOf(it.id);
    h += '<div class="item ' + (b >= 3 ? 'done' : '') + '" data-it="' + it.id + '">' +
         '<span class="dot b' + Math.max(0, b) + '"></span>' +
         '<div class="t">' + starHTML(it) + ' <span class="qno">' + it.no + '.</span> ' + richText(it.title) + '</div></div>';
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
       '<div class="meta">' + starHTML(it) +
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

/* ---------------- 附录表 ---------------- */
function tables() {
  return (DATA.sheets || []).map((s, k) => ({ key: 's' + k, title: s.title, head: s.head, rows: s.rows }));
}
function renderTables(app) {
  const list = tables();
  setHeader('附录表', '共 ' + list.length + ' 张');
  let h = '<div class="ask" style="margin:2px 2px 12px">公式、反应式、易混六组——点任意一行遮住它，先默写，再点回来对答案。</div>';
  list.forEach(t => {
    h += '<div class="item" data-tbl="' + t.key + '"><span class="dot b2"></span>' +
         '<div class="t"><b>' + esc(t.title) + '</b><br>' +
         '<span class="muted" style="font-size:12px">' + t.rows.length + ' 行</span></div>' +
         '<span class="muted">›</span></div>';
  });
  app.innerHTML = h;
  app.querySelectorAll('[data-tbl]').forEach(el => { el.onclick = () => { VIEW.tblId = el.dataset.tbl; VIEW.mask = {}; render(); }; });
}
function renderTableOne(app) {
  const t = tables().find(x => x.key === VIEW.tblId);
  setHeader(t.title, t.rows.length + ' 行');
  let h = '<button class="btn wide" id="b-back">‹ 返回</button>';
  h += '<div class="card"><div class="q" style="font-size:16px">' + esc(t.title) + '</div>';
  h += tableHTML({ head: t.head, rows: t.rows }, VIEW.mask);
  h += '<div class="actions" style="grid-template-columns:1fr 1fr">' +
       '<button class="btn" id="b-maskall">全部遮住</button>' +
       '<button class="btn primary" id="b-showall">全部显示</button></div></div>';
  app.innerHTML = h;
  document.getElementById('b-back').onclick = () => { VIEW.tblId = null; render(); };
  document.getElementById('b-maskall').onclick = () => { t.rows.forEach((_, i) => { VIEW.mask[i] = true; }); render(); };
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
  h += '<div class="ask" style="margin:10px 2px">共 ' + items.length + ' 条：★★★ ' + items.filter(i => starOf(i) === 3).length +
       ' 条，★★ ' + items.filter(i => starOf(i) === 2).length + ' 条，★ ' + items.filter(i => starOf(i) === 1).length +
       ' 条。累计评分 ' + (ST.graded || 0) + ' 次。</div>';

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