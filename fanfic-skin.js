/* fanfic-skin.js —— 同人文「外观」：阅读页 + 整页的低饱和线条风，所有参数都可以自己改
 * 存储：ffSkin（全部作品共用）、ffSkin_<书id>（只给这一本书单独设置）
 * 对外：window.FFSKIN = { reader, mount, applyPage, open, effective } */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var KEY = 'ffSkin', BK = 'ffSkin_';
  function jget(k, d) { try { var v = JSON.parse(store.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function jset(k, v) { try { store.setItem(k, JSON.stringify(v)); return true; } catch (e) { try { uiAlert('保存失败，空间不够了（图片太大的话换小一点的）'); } catch (_) { } return false; } }

  /* ── 低饱和配色 ── */
  var PRESETS = [
    { id: 'paper', n: '纸白', bg: '#f6f5f1', ink: '#3d3b37', sub: '#96928a', line: '#d9d5cc', ac: '#8a8578' },
    { id: 'mist', n: '雾灰', bg: '#f1f2f3', ink: '#34383c', sub: '#8b9095', line: '#d3d6d9', ac: '#7d868e' },
    { id: 'blue', n: '雾蓝', bg: '#eef1f4', ink: '#333b44', sub: '#8793a0', line: '#d0d8e0', ac: '#72879c' },
    { id: 'moss', n: '苔绿', bg: '#eff1ec', ink: '#363c35', sub: '#8a9487', line: '#d3d9ce', ac: '#7a8d76' },
    { id: 'rose', n: '藕粉', bg: '#f4efee', ink: '#433a3a', sub: '#9a8c8b', line: '#dfd3d1', ac: '#a38482' },
    { id: 'sand', n: '沙色', bg: '#f3efe6', ink: '#403a2e', sub: '#9a937f', line: '#ddd6c4', ac: '#9a8d6c' },
    { id: 'night', n: '夜墨', bg: '#1d1f22', ink: '#cfcdc8', sub: '#7f8286', line: '#34373b', ac: '#9a9588' }
  ];
  var FONTS = {
    app: ['跟随手机', ''],
    serif: ['宋体', '"Songti SC","STSong","Noto Serif CJK SC","Noto Serif SC","Source Han Serif SC","SimSun",serif'],
    sans: ['黑体', '"PingFang SC","Noto Sans CJK SC","Source Han Sans SC","Microsoft YaHei",sans-serif'],
    kai: ['楷体', '"Kaiti SC","STKaiti","KaiTi","BiauKai","AR PL UKai CN",serif'],
    fang: ['仿宋', '"STFangsong","FangSong","FangSong_GB2312",serif'],
    custom: ['自己填', '']
  };
  var DEF = {
    preset: 'paper', bg: '#f6f5f1', ink: '#3d3b37', sub: '#96928a', line: '#d9d5cc', ac: '#8a8578',
    font: 'serif', fontName: '', size: 16, lh: 2, ls: 0.4, pad: 22, para: 6,
    indent: true, align: 'justify', titleAlign: 'center', divider: 'diamond', frame: 'none',
    head: 'none', headImg: '', headH: 150, page: true, css: '',
    bgImg: '', bgSize: 'cover', bgPos: 'center', bgOp: 1, bgBlur: 0, bgVeil: 30,
    cardOp: 100, radius: 4, weight: 400, indentN: 2, tSize: 1.28, tLs: 0.14, tW: 500, chSize: 1.05, tc: ''
  };
  var ONE = ['preset', 'bg', 'ink', 'sub', 'line', 'ac'];

  function fixOld(o) { if (o && (o.v || 1) < 2) { delete o.align; o.v = 2; } return o; }
  function load(id) {
    var s = Object.assign({}, DEF, fixOld(jget(KEY, {})));
    if (id) { var b = fixOld(jget(BK + id, null)); if (b) s = Object.assign(s, b); }
    s.v = 2; return s;
  }
  function mine() { return jget('ffSkinMine', []); }
  function hasBook(id) { return !!(id && jget(BK + id, null)); }

  /* ── 颜色小工具 ── */
  function rgb(h) { h = String(h || '#000').replace('#', ''); if (h.length === 3) h = h.replace(/(.)/g, '$1$1'); var n = parseInt(h, 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function hex(a) { return '#' + a.map(function (x) { return ('0' + Math.max(0, Math.min(255, Math.round(x))).toString(16)).slice(-2); }).join(''); }
  function mix(a, b, t) { var x = rgb(a), y = rgb(b); return hex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]); }
  function lum(h) { var c = rgb(h); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }
  function fontCss(s) {
    if (s.font === 'custom') { var n = String(s.fontName || '').replace(/["'\\;{}]/g, '').trim(); return n ? '"' + n + '","Songti SC",serif' : FONTS.serif[1]; }
    return FONTS[s.font] ? FONTS[s.font][1] : '';
  }
  function headSrc(s, id) {
    if (s.head === 'img') return s.headImg || '';
    if (s.head === 'cover' && id) { var c = jget('ffBookCover_' + id, {}); return c.img || ''; }
    return '';
  }

  /* ── 把皮肤写到某个元素上 ── */
  function setCls(el, prefix, val) {
    Array.prototype.slice.call(el.classList).forEach(function (c) { if (c.indexOf(prefix) === 0) el.classList.remove(c); });
    if (val) el.classList.add(prefix + val);
  }
  function applyTo(el, s, id) {
    if (!el) return;
    var st = el.style;
    st.setProperty('--ffs-bg', s.bg); st.setProperty('--ffs-ink', s.ink); st.setProperty('--ffs-sub', s.sub);
    st.setProperty('--ffs-line', s.line); st.setProperty('--ffs-ac', s.ac);
    st.setProperty('--ffs-size', s.size + 'px'); st.setProperty('--ffs-lh', s.lh); st.setProperty('--ffs-ls', s.ls + 'px');
    st.setProperty('--ffs-pad', s.pad + 'px'); st.setProperty('--ffs-para', s.para + 'px');
    st.setProperty('--ffs-align', s.align === 'justify' ? 'justify' : 'left');
    st.setProperty('--ffs-headh', s.headH + 'px');
    var ca = (s.cardOp == null ? 100 : s.cardOp) / 100, bc = rgb(s.bg);
    st.setProperty('--ffs-card', ca >= 1 ? s.bg : 'rgba(' + bc.map(Math.round).join(',') + ',' + ca + ')');
    st.setProperty('--ffs-radius', s.radius + 'px'); st.setProperty('--ffs-weight', s.weight);
    st.setProperty('--ffs-indent', s.indentN + 'em'); st.setProperty('--ffs-tsize', s.tSize + 'em');
    st.setProperty('--ffs-tls', s.tLs + 'em'); st.setProperty('--ffs-tw', s.tW);
    st.setProperty('--ffs-chsize', s.chSize + 'em'); st.setProperty('--ffs-tc', s.tc || s.ink);
    el.classList.toggle('ffr-glass', ca < 1 && ca > 0);
    var f = fontCss(s); if (f) st.setProperty('--ffs-font', f); else st.removeProperty('--ffs-font');
    el.classList.toggle('ffr-ownfont', !!f);
    el.classList.toggle('ffr-ind', !!s.indent);
    setCls(el, 'ffr-d-', s.divider); setCls(el, 'ffr-fr-', s.frame); setCls(el, 'ffr-ta-', s.titleAlign);
    var hd = el.querySelector('.ffr-head'), src = headSrc(s, id);
    if (hd) { hd.style.backgroundImage = src ? 'url("' + src.replace(/"/g, '%22') + '")' : ''; }
    el.classList.toggle('ffr-has-head', !!src);
  }

  /* ── 整页：把同人文所有页面换成同一套配色（可在外观里关掉） ── */
  var PAGE_VARS = ['--bg-color', '--card-bg', '--text-main', '--text-sub', '--border-color', '--theme-color', '--theme-dark', '--on-accent', '--accent-soft'];
  /* 背景图：固定在屏幕后面，文字在上面滚动；L 里是「图片层 + 底色遮罩层」 */
  function bgStyle(L, s) {
    var im = L.firstChild, vl = L.lastChild, tile = s.bgSize === 'tile';
    im.style.backgroundImage = 'url("' + String(s.bgImg).replace(/"/g, '%22') + '")';
    im.style.backgroundSize = tile ? 'auto' : (s.bgSize === 'contain' ? 'contain' : 'cover');
    im.style.backgroundRepeat = tile ? 'repeat' : 'no-repeat';
    im.style.backgroundPosition = 'center ' + (s.bgPos === 'top' ? 'top' : s.bgPos === 'bottom' ? 'bottom' : 'center');
    im.style.opacity = s.bgOp; im.style.filter = s.bgBlur ? 'blur(' + s.bgBlur + 'px)' : '';
    vl.style.background = s.bg; vl.style.opacity = s.bgVeil / 100;
  }
  function bgLayer(app, s, reading) {
    var L = $('ffsBg'), on = !!s.bgImg && (!!s.page || !!reading);
    /* 用 data 属性而不是 class：fanfic.js 会监听 class 变化并重绘，用 class 会让阅读页在换背景时跳回顶部 */
    if (on) app.setAttribute('data-ffsbg', '1'); else app.removeAttribute('data-ffsbg');
    if (!on) { if (L) L.remove(); return; }
    if (!L) { L = document.createElement('div'); L.id = 'ffsBg'; L.innerHTML = '<i class="ffsb-img"></i><i class="ffsb-veil"></i>'; app.insertBefore(L, app.firstChild); }
    bgStyle(L, s);
  }
  function applyPage(id, over) {
    var app = $('fanficApp'); if (!app) return;
    var s = over || load(id), u = $('ffsUserCss');
    if (!u) { u = document.createElement('style'); u.id = 'ffsUserCss'; document.head.appendChild(u); }
    u.textContent = s.css || '';
    app.classList.toggle('ffs-on', !!s.page);
    bgLayer(app, s, !!id);
    if (!s.page) { PAGE_VARS.forEach(function (k) { app.style.removeProperty(k); }); ['--ffs-bg', '--ffs-ink', '--ffs-sub', '--ffs-line', '--ffs-ac'].forEach(function (k) { app.style.removeProperty(k); }); return; }
    var dark = lum(s.bg) < 0.5, card = dark ? mix(s.bg, '#ffffff', 0.05) : mix(s.bg, '#ffffff', 0.55);
    var on = lum(s.ac) > 0.62 ? '#1d1f22' : '#ffffff';
    var v = { '--bg-color': s.bg, '--card-bg': card, '--text-main': s.ink, '--text-sub': s.sub, '--border-color': s.line, '--theme-color': s.ac, '--theme-dark': s.ink, '--on-accent': on, '--accent-soft': s.line,
      '--ffs-bg': s.bg, '--ffs-ink': s.ink, '--ffs-sub': s.sub, '--ffs-line': s.line, '--ffs-ac': s.ac };
    Object.keys(v).forEach(function (k) { app.style.setProperty(k, v[k]); });
  }
  function applyAll(id, over) {
    var s = over || load(id); applyPage(id, s);
    var app = $('fanficApp'); if (!app) return;
    app.querySelectorAll('.ffr:not(.ffr-pv)').forEach(function (el) { applyTo(el, s, id); });
  }

  /* ── 阅读页 HTML ── */
  var CH = /^[—\-─]{2,}\s*第\s*(\d+)\s*章\s*(.*?)\s*[—\-─]{2,}$/;
  var CH2 = /^第\s*[0-9一二三四五六七八九十百零两]+\s*[章节回卷][^。！？!?，,]{0,22}$/;
  var SB = /^[\*＊\-—_·•\s]{3,}$/;
  /* 把正文拆成：章节标题 / 场景分隔 / 段落；并给每章一个编号，目录和跳转都用它 */
  function parse(text) {
    var items = [], chs = [], lines = String(text || '').split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
    lines.forEach(function (p) {
      var m = CH.exec(p), c = null;
      if (m) c = { chn: '第 ' + m[1] + ' 章', sub: m[2] || '' };
      else if (CH2.test(p) && p.length <= 26) { var mm = /^(第\s*[0-9一二三四五六七八九十百零两]+\s*[章节回卷])\s*(.*)$/.exec(p); c = { chn: mm[1].replace(/\s+/g, ' '), sub: mm[2] || '' }; }
      if (c) { c.t = 'ch'; c.k = chs.length; c.len = 0; items.push(c); chs.push(c); }
      else if (SB.test(p)) items.push({ t: 'sb' });
      else { items.push({ t: 'p', s: p }); if (chs.length) chs[chs.length - 1].len += p.replace(/\s/g, '').length; }
    });
    if (chs.length && items[0].t !== 'ch') {   // 有后续章节时，开头那段补一个「第 1 章」
      var first = { t: 'ch', chn: '第 1 章', sub: '', k: 0, len: 0 }; chs.forEach(function (c) { c.k++; });
      var n = 0; items.forEach(function (it) { if (it.t === 'p') n += it.s.replace(/\s/g, '').length; else if (it.t === 'ch') return; });
      var upto = 0; for (var q = 0; q < items.length; q++) { if (items[q].t === 'ch') break; if (items[q].t === 'p') upto += items[q].s.replace(/\s/g, '').length; }
      first.len = upto; items.unshift(first); chs.unshift(first);
    }
    return { items: items, chs: chs };
  }
  function reader(o, meta, pv) {
    var d = parse(o.text), body = '';
    d.items.forEach(function (it) {
      if (it.t === 'ch') body += '<div class="ffr-ch"' + (pv ? '' : ' id="ffch-' + it.k + '"') + '><span class="ffr-chn">' + esc(it.chn) + '</span>' + (it.sub ? '<span class="ffr-cht">' + esc(it.sub) + '</span>' : '') + '<div class="ffr-rule"><i></i></div></div>';
      else if (it.t === 'sb') body += '<div class="ffr-rule ffr-sb"><i></i></div>';
      else body += '<p class="ffr-p">' + esc(it.s) + '</p>';
    });
    return '<div class="ffr' + (pv ? ' ffr-pv' : '') + '"><div class="ffr-head"></div><div class="ffr-in"><h3 class="ffr-t">《' + esc(o.title || '无题') + '》</h3>'
      + (meta ? '<div class="ffr-meta">' + esc(meta) + '</div>' : '') + '<div class="ffr-rule"><i></i></div><div class="ffr-txt">' + body + '</div></div></div>';
  }
  /* 目录：列出每一章，点一下跳过去 */
  function openToc(o) {
    var app = $('fanficApp'); if (!app || app.querySelector('.ffs-toc-sheet')) return;
    var d = parse(o.text), tot = String(o.text || '').replace(/\s/g, '').length;
    var wrap = document.createElement('div'); wrap.className = 'ffs-sheet ffs-toc-sheet';
    var rows = d.chs.length ? d.chs.map(function (c) {
      return '<button class="ffs-toc-row" data-go="' + c.k + '"><span>' + esc(c.chn) + (c.sub ? '　' + esc(c.sub) : '') + '</span><em>' + c.len + ' 字</em></button>';
    }).join('') : '<button class="ffs-toc-row" data-go="top"><span>全文</span><em>' + tot + ' 字</em></button>';
    wrap.innerHTML = '<div class="ffs-bg" data-x="1"></div><div class="ffs-panel"><div class="ffs-hd"><span style="width:40px"></span><b>目录</b><button data-x="1">关闭</button></div>'
      + '<div class="ffs-body"><div class="ffs-toc-title">《' + esc(o.title || '无题') + '》<small>共 ' + Math.max(d.chs.length, 1) + ' 章 · ' + tot + ' 字</small></div>'
      + '<button class="ffs-toc-row" data-go="top"><span>书名页</span><em></em></button>' + rows + '</div></div>';
    app.appendChild(wrap);
    wrap.addEventListener('click', function (e) {
      var t = e.target.closest('[data-x],[data-go]'); if (!t) return;
      var g = t.dataset.go; wrap.remove(); if (!g) return;
      jump(g);
    });
  }
  /* 跳到某一章（g 为章节序号，或 'top'）；instant=true 时不做滚动动画 */
  function jump(g, instant) {
    var body = $('ffBody'); if (!body) return;
    var el = (g == null || g === 'top') ? null : $('ffch-' + g), bh = instant ? 'auto' : 'smooth';
    if (!el) { body.scrollTo({ top: 0, behavior: bh }); return; }
    var r = el.getBoundingClientRect(), br = body.getBoundingClientRect();
    body.scrollTo({ top: body.scrollTop + r.top - br.top - 12, behavior: bh });
  }
  /* 目录页：点开一本书先看到这个（封面 + 书名 + 每一章），再点章节进入阅读页 */
  function tocPage(o, opt) {
    opt = opt || {};
    var d = parse(o.text), tot = String(o.text || '').replace(/\s/g, '').length, n = Math.max(d.chs.length, 1);
    var last = opt.last && opt.last.r > 0.01 ? Math.min(99, Math.round(opt.last.r * 100)) : 0;
    var rows = d.chs.length ? d.chs.map(function (c) {
      return '<button class="ffs-toc-row" data-go="' + c.k + '"><span>' + esc(c.chn) + (c.sub ? '　' + esc(c.sub) : '') + '</span><em>' + c.len + ' 字</em></button>';
    }).join('') : '<button class="ffs-toc-row" data-go="top"><span>全文</span><em>' + tot + ' 字</em></button>';
    return '<div class="ffs-tp"><div class="ffs-tp-top"><div class="ffs-tp-cover">' + (opt.cover || '') + '</div><div class="ffs-tp-info">'
      + '<h3>《' + esc(o.title || '无题') + '》</h3><div class="ffs-tp-meta">' + (o.charName ? esc(o.charName) + '<br>' : '') + '共 ' + n + ' 章 · 约 ' + tot + ' 字</div>'
      + '<div class="ffs-tp-btns">' + (last ? '<button class="ffs-tp-pri" data-cont="1">继续阅读 · ' + last + '%</button><button data-start="1">从头开始</button>' : '<button class="ffs-tp-pri" data-start="1">开始阅读</button>') + '</div></div></div>'
      + '<div class="ffs-tp-h">目录<small>点一章直接去读</small></div>' + rows + '</div>';
  }
  function mount(root, id) { if (!root) return; applyPage(id); root.querySelectorAll('.ffr').forEach(function (el) { applyTo(el, load(id), id); }); }

  /* ══════ 外观面板 ══════ */
  var SAMPLE = {
    title: '示例书名',
    text: '雨停之后，街灯一盏一盏亮起来。她把伞收好，靠在门边，没有说话。\n他先开了口，声音很轻，像怕惊动什么。\n——— 第 2 章 另一个傍晚 ———\n天色比昨天暗得早一些，风里有桂花的味道。'
  };
  function openSheet(opt) {
    var app = $('fanficApp'); if (!app || $('ffsSheet')) return;
    var bookId = opt && opt.bookId || '', onChange = opt && opt.onChange, scope = hasBook(bookId) ? 'book' : 'all';
    var sk = load(bookId), timer = 0;
    function target() { return scope === 'book' && bookId ? BK + bookId : KEY; }
    function persist() { jset(target(), sk); }
    function commit() {
      clearTimeout(timer); persist();
      applyPrev();
      applyAll(bookId, sk);
    }
    function commitSoft() {
      clearTimeout(timer);
      applyPrev();
      applyAll(bookId, sk);
      timer = setTimeout(persist, 250);
    }

    var wrap = document.createElement('div'); wrap.id = 'ffsSheet'; wrap.className = 'ffs-sheet'; app.appendChild(wrap);

    function applyPrev() {
      var box = $('ffsPrev'); if (!box) return;
      applyTo(box.firstChild, sk, bookId);
      var L = box.querySelector('.ffs-pvbg');
      if (!sk.bgImg) { if (L) L.remove(); return; }
      if (!L) { L = document.createElement('div'); L.className = 'ffs-pvbg'; L.innerHTML = '<i class="ffsb-img"></i><i class="ffsb-veil"></i>'; box.insertBefore(L, box.firstChild); }
      bgStyle(L, sk);
    }
    function chips(key, list) {
      return '<div class="xa-chips">' + list.map(function (x) { return '<button data-set="' + key + '" data-v="' + x[0] + '" class="' + (String(key === 'scope' ? scope : sk[key]) === String(x[0]) ? 'on' : '') + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
    }
    function slider(key, label, min, max, step) {
      return '<div class="ffs-sl"><label>' + label + '<b id="ffsv_' + key + '">' + sk[key] + '</b></label><input type="range" data-sl="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + sk[key] + '"></div>';
    }
    function colorBox(key, label) { return '<label class="ffs-cp"><input type="color" data-col="' + key + '" value="' + sk[key] + '"><span>' + label + '</span></label>'; }
    function section(t, inner, hint) { return '<div class="ffs-sec"><h4>' + t + '</h4>' + (hint ? '<p>' + hint + '</p>' : '') + inner + '</div>'; }

    function draw() {
      var keep = wrap.querySelector('.ffs-body'), top = keep ? keep.scrollTop : 0;
      var coverOk = !!(bookId && jget('ffBookCover_' + bookId, {}).img);
      var h = '<div class="ffs-bg" data-close="1"></div><div class="ffs-panel">'
        + '<div class="ffs-hd"><button data-reset="1">恢复默认</button><b>外观</b><button data-close="1">完成</button></div>'
        + '<div class="ffs-pvbox" id="ffsPrev">' + reader({ title: SAMPLE.title, text: SAMPLE.text }, '角色 · 约 1200 字', true) + '</div>'
        + '<div class="ffs-body">';
      if (bookId) h += section('应用范围', chips('scope', [['all', '全部作品'], ['book', '只这一本']]), scope === 'book' ? '这一本书单独用下面的设置，不影响其他作品。切回「全部作品」会清掉这本的单独设置。' : '改动会用在所有作品上。');
      var ml = mine(), isMine = String(sk.preset).indexOf('mine:') === 0, showCols = sk.preset === 'custom' || isMine;
      function preBtn(id, n, p, attr) { return '<button ' + attr + ' class="ffs-pre' + (sk.preset === id ? ' on' : '') + '"><i style="background:' + p.bg + ';border-color:' + p.line + '"></i><i style="background:' + p.ac + '"></i>' + esc(n) + '</button>'; }
      h += section('配色', '<div class="xa-chips">' + PRESETS.map(function (p) { return preBtn(p.id, p.n, p, 'data-pre="' + p.id + '"'); }).join('')
        + ml.map(function (p) { return preBtn('mine:' + p.id, p.n, p, 'data-mine="' + p.id + '"'); }).join('')
        + '<button data-pre="custom" class="ffs-pre' + (sk.preset === 'custom' ? ' on' : '') + '">自定义</button></div>'
        + (showCols ? '<div class="ffs-cols">' + colorBox('bg', '背景') + colorBox('ink', '正文') + colorBox('sub', '次要字') + colorBox('line', '线条') + colorBox('ac', '强调') + '</div>'
          + '<div class="xa-btns"><button data-savemine="1">存为我的配色</button>' + (isMine ? '<button data-delmine="1" class="dan">删除这个配色</button>' : '') + '</div>' : ''), showCols ? '' : '选「自定义」可以自己调每一个颜色。');
      h += section('背景图', '<div class="xa-btns"><button data-pickbg="1">' + (sk.bgImg ? '更换背景图' : '上传背景图') + '</button>' + (sk.bgImg ? '<button data-rmbg="1" class="dan">移除</button>' : '') + '</div><input type="file" id="ffsBgFile" accept="image/*" style="display:none">'
        + (sk.bgImg ? '<h5>铺法</h5>' + chips('bgSize', [['cover', '铺满'], ['contain', '完整显示'], ['tile', '平铺']])
          + '<h5>位置</h5>' + chips('bgPos', [['top', '靠上'], ['center', '居中'], ['bottom', '靠下']])
          + slider('bgOp', '图片浓度', 0.1, 1, 0.05) + slider('bgBlur', '模糊', 0, 20, 1) + slider('bgVeil', '底色遮罩（让字更清楚）', 0, 90, 1) : ''),
        '背景图固定在屏幕上，文字在上面滚动。「整页风格」关掉时只在阅读页显示。字看不清就把遮罩调高，或在下面「阅读卡片」里提高卡片底色浓度。');
      h += section('字体', chips('font', Object.keys(FONTS).map(function (k) { return [k, FONTS[k][0]]; }))
        + (sk.font === 'custom' ? '<input type="text" class="ffs-in" data-txt="fontName" value="' + esc(sk.fontName) + '" placeholder="字体名，比如在字体里导入过的名字">' : '')
        + slider('size', '字号', 13, 26, 1) + slider('lh', '行距', 1.4, 3, 0.1) + slider('ls', '字间距', 0, 4, 0.1) + slider('pad', '左右边距', 8, 40, 1) + slider('para', '段间距', 0, 28, 1) + slider('weight', '字重（粗细）', 300, 700, 100));
      h += section('排版', '<h5>首行缩进</h5>' + chips('indent', [['true', '缩进'], ['false', '不缩进']]) + (sk.indent ? slider('indentN', '缩进距离（字）', 0, 4, 0.5) : '')
        + '<h5>正文对齐</h5>' + chips('align', [['justify', '两端对齐（小说排版）'], ['left', '靠左']])
        + '<h5>标题位置</h5>' + chips('titleAlign', [['center', '居中'], ['left', '靠左']]));
      h += section('标题', slider('tSize', '书名大小', 1, 2, 0.02) + slider('tLs', '书名字距', 0, 0.5, 0.02) + slider('chSize', '章节标题大小', 0.9, 1.6, 0.05)
        + '<h5>标题粗细</h5>' + chips('tW', [['400', '细'], ['500', '常规'], ['700', '粗']])
        + '<div class="ffs-cols"><label class="ffs-cp"><input type="color" data-col="tc" value="' + (sk.tc || sk.ink) + '"><span>标题颜色</span></label></div>'
        + (sk.tc ? '<div class="xa-btns"><button data-tcreset="1">标题颜色跟随正文</button></div>' : ''));
      h += section('阅读卡片', '<h5>卡片底色</h5>' + chips('cardOp', [['0', '透明（直接露出壁纸）'], ['45', '磨砂半透明'], ['100', '不透明']])
        + slider('cardOp', '卡片底色浓度（%）', 0, 100, 1) + slider('radius', '卡片圆角', 0, 28, 1), '手机壁纸或上面的背景图想透到阅读页，就选「透明」或「磨砂半透明」。字看不清就调高浓度。');
      h += section('线条', '<h5>分隔线</h5>' + chips('divider', [['diamond', '线加小菱形'], ['line', '细线'], ['double', '双线'], ['dash', '虚线'], ['dot', '点线'], ['none', '无']])
        + '<h5>页面边框</h5>' + chips('frame', [['none', '无'], ['line', '内细框'], ['double', '内双线框']]));
      h += section('顶部图片', chips('head', [['none', '不用'], ['img', '自己的图片'], ['cover', '用这本书的封面']])
        + (sk.head === 'img' ? '<div class="xa-btns"><button data-pick="1">' + (sk.headImg ? '更换图片' : '选择图片') + '</button>' + (sk.headImg ? '<button data-rmimg="1" class="dan">移除</button>' : '') + '</div><input type="file" id="ffsFile" accept="image/*" style="display:none">' : '')
        + (sk.head === 'cover' && !coverOk ? '<p class="ffs-warn">这本书还没有自己的封面图。到书架里点封面右上角的编辑按钮上传一张就能用了。</p>' : '')
        + (sk.head !== 'none' ? slider('headH', '图片高度', 70, 280, 2) + '<p>图片底部会自然淡出到页面底色。</p>' : ''));
      h += section('整页风格', chips('page', [['true', '整个同人文页面同风格'], ['false', '只改阅读页']]), '开启后，创作、记录、书架等页面都会换成这套配色和线条。');
      h += section('高级：自己写 CSS', '<textarea class="ffs-in" id="ffsCss" rows="5" placeholder=".ffr-t { letter-spacing: .3em }">' + esc(sk.css) + '</textarea>', '可用的类名：.ffr（整页）.ffr-t（标题）.ffr-p（段落）.ffr-ch（章节标题）.ffr-rule（分隔线）');
      h += '<div class="xa-btns"><button data-exp="1">复制样式代码</button><button data-imp="1">粘贴导入样式</button></div></div></div>';
      wrap.innerHTML = h;
      var b = wrap.querySelector('.ffs-body'); if (b) b.scrollTop = top;
      applyPrev();
    }
    draw();

    function close() { clearTimeout(timer); persist(); wrap.remove(); applyAll(bookId, sk); if (typeof onChange === 'function') onChange(); }
    function compress(file, cb, big) {
      var r = new FileReader();
      r.onload = function (ev) {
        var im = new Image();
        im.onerror = function () { try { uiAlert('这张图读不出来，换一张试试'); } catch (_) { } };
        im.onload = function () {
          var cap = big ? 700000 : 260000, k = big ? Math.min(1600 / Math.max(im.width, im.height), 1) : Math.min(1000 / im.width, 1);
          var c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
          var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
          var d = c.toDataURL('image/jpeg', big ? 0.8 : 0.78); if (d.length > cap) d = c.toDataURL('image/jpeg', big ? 0.62 : 0.6);
          if (big && d.length > cap) { var c2 = document.createElement('canvas'); c2.width = Math.round(c.width * 0.7); c2.height = Math.round(c.height * 0.7); c2.getContext('2d').drawImage(c, 0, 0, c2.width, c2.height); d = c2.toDataURL('image/jpeg', 0.6); }
          cb(d);
        };
        im.src = ev.target.result;
      };
      r.readAsDataURL(file);
    }

    wrap.addEventListener('click', async function (e) {
      var t = e.target;
      if (t.closest('[data-close]')) { if (t.closest('.ffs-panel') && !t.closest('.ffs-hd')) return; close(); return; }
      var b;
      if ((b = t.closest('[data-reset]'))) {
        if (!(await uiConfirm('把外观恢复成默认吗？' + (scope === 'book' ? '（这本书的单独设置会被清掉）' : '（图片和自定义 CSS 也会清掉）')))) return;
        if (scope === 'book' && bookId) { store.removeItem(BK + bookId); scope = 'all'; sk = load(bookId); }
        else { sk = Object.assign({}, DEF); }
        commit(); draw(); return;
      }
      if ((b = t.closest('[data-mine]'))) { var m = mine().filter(function (x) { return x.id === b.dataset.mine; })[0]; if (!m) return; sk.preset = 'mine:' + m.id; sk.bg = m.bg; sk.ink = m.ink; sk.sub = m.sub; sk.line = m.line; sk.ac = m.ac; commit(); draw(); return; }
      if (t.closest('[data-savemine]')) {
        var nm = await uiPrompt('给这套配色起个名字：', '', { placeholder: '比如：雨天书房' }); if (!nm || !String(nm).trim()) return;
        var id2 = 'm' + Date.now().toString(36), L = mine(); L.push({ id: id2, n: String(nm).trim().slice(0, 8), bg: sk.bg, ink: sk.ink, sub: sk.sub, line: sk.line, ac: sk.ac });
        jset('ffSkinMine', L); sk.preset = 'mine:' + id2; commit(); draw(); return;
      }
      if (t.closest('[data-delmine]')) {
        if (!(await uiConfirm('删除这个配色吗？（已经用上的颜色不会变）'))) return;
        var mid = String(sk.preset).slice(5); jset('ffSkinMine', mine().filter(function (x) { return x.id !== mid; })); sk.preset = 'custom'; commit(); draw(); return;
      }
      if ((b = t.closest('[data-pre]'))) { if (b.dataset.pre === 'custom') { sk.preset = 'custom'; commit(); draw(); return; } var p = PRESETS.filter(function (x) { return x.id === b.dataset.pre; })[0]; if (!p) return; sk.preset = p.id; sk.bg = p.bg; sk.ink = p.ink; sk.sub = p.sub; sk.line = p.line; sk.ac = p.ac; commit(); draw(); return; }
      if ((b = t.closest('[data-set]'))) {
        var k = b.dataset.set, v = b.dataset.v;
        if (k === 'scope') {
          if (v === 'book') { if (!hasBook(bookId)) jset(BK + bookId, sk); scope = 'book'; sk = load(bookId); }
          else { scope = 'all'; store.removeItem(BK + bookId); sk = load(''); }
          applyAll(bookId, sk); draw(); return;
        }
        sk[k] = (v === 'true') ? true : (v === 'false') ? false : (isNaN(+v) || k === 'font' || k === 'head' ? v : +v);
        commit(); draw(); return;
      }
      if (t.closest('[data-pick]')) { var f = $('ffsFile'); if (f) f.click(); return; }
      if (t.closest('[data-rmimg]')) { sk.headImg = ''; sk.head = 'none'; commit(); draw(); return; }
      if (t.closest('[data-pickbg]')) { var bf = $('ffsBgFile'); if (bf) bf.click(); return; }
      if (t.closest('[data-rmbg]')) { sk.bgImg = ''; commit(); draw(); return; }
      if (t.closest('[data-tcreset]')) { sk.tc = ''; commit(); draw(); return; }
      if (t.closest('[data-exp]')) { var j = JSON.stringify(Object.assign({}, sk, { headImg: '', bgImg: '' })); try { copyText(j); uiAlert('已复制（不含图片）', 1400); } catch (_) { uiPrompt('长按复制下面的样式代码：', j); } return; }
      if (t.closest('[data-imp]')) {
        var raw = await uiPrompt('粘贴样式代码：', '', { multiline: true }); if (!raw) return;
        try { var o = JSON.parse(raw); if (!o || typeof o !== 'object') throw 0; var keepImg = sk.headImg, keepBg = sk.bgImg; sk = Object.assign({}, DEF, o, { headImg: keepImg, bgImg: keepBg }); commit(); draw(); uiAlert('已导入', 1200); } catch (_) { uiAlert('这段代码读不出来，检查一下是不是完整复制了'); }
      }
    });
    wrap.addEventListener('input', function (e) {
      var t = e.target, k;
      if ((k = t.dataset.sl)) { sk[k] = +t.value; var lab = $('ffsv_' + k); if (lab) lab.textContent = t.value; commitSoft(); return; }
      if ((k = t.dataset.col)) { sk[k] = t.value; if (k !== 'tc') sk.preset = 'custom'; commitSoft(); return; }
      if ((k = t.dataset.txt)) { sk[k] = t.value; commitSoft(); return; }
      if (t.id === 'ffsCss') { sk.css = t.value; commitSoft(); }
    });
    wrap.addEventListener('change', function (e) {
      var t = e.target;
      if (t.id === 'ffsFile' && t.files && t.files[0]) { compress(t.files[0], function (d) { sk.headImg = d; sk.head = 'img'; commit(); draw(); }); }
      if (t.id === 'ffsBgFile' && t.files && t.files[0]) { compress(t.files[0], function (d) { sk.bgImg = d; commit(); draw(); }, true); }
    });
  }

  /* ══════ 样式 ══════ */
  var css = '\n'
    /* 阅读页 */
    + '.ffr{position:relative;overflow:hidden;background:var(--ffs-card,var(--ffs-bg,#f6f5f1));color:var(--ffs-ink,#3d3b37);border:1px solid var(--ffs-line,#d9d5cc);border-radius:var(--ffs-radius,4px);font-weight:var(--ffs-weight,400);font-size:var(--ffs-size,16px);line-height:var(--ffs-lh,2);letter-spacing:var(--ffs-ls,.4px);font-family:var(--ffs-font,inherit)}\n'
    + 'html.font-all .phone .ffr.ffr-ownfont,html.font-all .phone .ffr.ffr-ownfont *{font-family:var(--ffs-font)!important}\n'
    + '.ffr-head{display:none;height:var(--ffs-headh,150px);background-size:cover;background-position:center;-webkit-mask-image:linear-gradient(#000 55%,transparent);mask-image:linear-gradient(#000 55%,transparent)}\n'
    + '.ffr-has-head .ffr-head{display:block}\n'
    + '.ffr-in{padding:calc(var(--ffs-pad,22px)*.9) var(--ffs-pad,22px) calc(var(--ffs-pad,22px)*1.2)}\n'
    + '.ffr-has-head .ffr-in{padding-top:2px}\n'
    + '.ffr-t{margin:0;text-align:center;font-size:var(--ffs-tsize,1.28em);font-weight:var(--ffs-tw,500);letter-spacing:var(--ffs-tls,.14em);line-height:1.5;color:var(--ffs-tc,var(--ffs-ink))}\n'
    + '.ffr-meta{margin-top:6px;text-align:center;font-size:.72em;line-height:1.6;color:var(--ffs-sub);letter-spacing:.08em}\n'
    + '.ffr-ta-left .ffr-t,.ffr-ta-left .ffr-meta{text-align:left}\n'
    + '.ffr-p{margin:0 0 var(--ffs-para,6px);width:auto;max-width:none;box-sizing:border-box;text-align:var(--ffs-align,justify);text-justify:inter-character;text-align-last:left;line-break:strict;word-break:normal;overflow-wrap:anywhere;hyphens:none;color:var(--ffs-ink)}\n'
    + '.ffr-ind .ffr-p{text-indent:var(--ffs-indent,2em)}\n'
    + '.ffr-rule{display:flex;align-items:center;gap:10px;width:132px;margin:14px auto 18px}\n'
    + '.ffr-rule:before,.ffr-rule:after{content:"";flex:1;height:0;border-top:1px solid var(--ffs-line)}\n'
    + '.ffr-rule i{flex:none;width:5px;height:5px;border:1px solid var(--ffs-sub);transform:rotate(45deg)}\n'
    + '.ffr-ta-left .ffr-t~.ffr-rule{margin-left:0}\n'
    + '.ffr-d-line .ffr-rule{gap:0}.ffr-d-line .ffr-rule i{display:none}\n'
    + '.ffr-d-double .ffr-rule{gap:0}.ffr-d-double .ffr-rule i{display:none}.ffr-d-double .ffr-rule:before,.ffr-d-double .ffr-rule:after{border-top:3px double var(--ffs-line)}\n'
    + '.ffr-d-dash .ffr-rule{gap:0}.ffr-d-dash .ffr-rule i{display:none}.ffr-d-dash .ffr-rule:before,.ffr-d-dash .ffr-rule:after{border-top:1px dashed var(--ffs-sub)}\n'
    + '.ffr-d-dot .ffr-rule{gap:0}.ffr-d-dot .ffr-rule i{display:none}.ffr-d-dot .ffr-rule:before,.ffr-d-dot .ffr-rule:after{border-top:2px dotted var(--ffs-sub)}\n'
    + '.ffr-d-none .ffr-rule{display:none}\n'
    + '.ffr-sb{width:64px;margin:1.4em auto}\n'
    + '.ffr-ch{margin:2.2em 0 1.2em;text-align:center}\n'
    + '.ffr-ch .ffr-rule{margin:10px auto 0}\n'
    + '.ffr-chn{display:block;font-size:var(--ffs-chsize,1.05em);letter-spacing:.2em;color:var(--ffs-tc,var(--ffs-ink))}\n'
    + '.ffr-cht{display:block;font-size:.8em;margin-top:2px;color:var(--ffs-sub);letter-spacing:.1em}\n'
    + '.ffr-fr-line:after,.ffr-fr-double:after{content:"";position:absolute;inset:8px;border:1px solid var(--ffs-line);pointer-events:none;border-radius:2px}\n'
    + '.ffr-fr-double:after{inset:6px;border:3px double var(--ffs-line)}\n'
    /* 整页线条风 */
    + '#fanficApp.ffs-on{background:var(--ffs-bg);color:var(--ffs-ink)}\n'
    + '#fanficApp.ffs-on .app-header{background:var(--ffs-bg);color:var(--ffs-ink);border-bottom:1px solid var(--ffs-line);-webkit-backdrop-filter:none;backdrop-filter:none;font-weight:500;letter-spacing:.12em}\n'
    + '#fanficApp.ffs-on .app-header button{color:var(--ffs-ink);font-size:14px;letter-spacing:0}\n'
    + '#fanficApp.ffs-on .ff-sec,#fanficApp.ffs-on .ff-lib{background:transparent;border:1px solid var(--ffs-line);border-radius:6px;box-shadow:none}\n'
    + '#fanficApp.ffs-on .ff-sec h4{font-weight:500;letter-spacing:.06em}\n'
    + '#fanficApp.ffs-on .xa-chips button{background:transparent;border:1px solid var(--ffs-line);color:var(--ffs-sub);border-radius:4px;box-shadow:none}\n'
    + '#fanficApp.ffs-on .xa-chips button.on{background:transparent;border-color:var(--ffs-ink);color:var(--ffs-ink);font-weight:500}\n'
    + '#fanficApp.ffs-on .ff-tabs{background:transparent;border:0;border-bottom:1px solid var(--ffs-line);border-radius:0;padding:0}\n'
    + '#fanficApp.ffs-on .ff-tabs button{border-radius:0;color:var(--ffs-sub);border-bottom:2px solid transparent;margin-bottom:-1px;font-weight:400}\n'
    + '#fanficApp.ffs-on .ff-tabs button.on{background:transparent;color:var(--ffs-ink);border-bottom-color:var(--ffs-ink);font-weight:500}\n'
    + '#fanficApp.ffs-on .xa-btns button{background:transparent;border:1px solid var(--ffs-line);color:var(--ffs-ink);border-radius:6px}\n'
    + '#fanficApp.ffs-on .xa-btns button.pri,#fanficApp.ffs-on .ff-bar button{background:var(--ffs-ac);border-color:var(--ffs-ac);color:var(--on-accent);border-radius:6px}\n'
    + '#fanficApp.ffs-on .xa-btns button.dan{color:#a8645f}\n'
    + '#fanficApp.ffs-on .ff-bar{background:var(--ffs-bg);border-top:1px solid var(--ffs-line)}\n'
    + '#fanficApp.ffs-on .ff-fav{background:transparent;border:1px solid var(--ffs-line);color:var(--ffs-sub)}\n'
    + '#fanficApp.ffs-on .xa-title{color:var(--ffs-sub);letter-spacing:.1em;font-weight:400}\n'
    + '#fanficApp.ffs-on .ff-sec input[type=text],#fanficApp.ffs-on .ff-sec textarea{background:transparent;border:1px solid var(--ffs-line);border-radius:6px;color:var(--ffs-ink)}\n'
    + '#fanficApp.ffs-on .ffsh-group-title{border-bottom-color:var(--ffs-line);font-weight:500}\n'
    + '#fanficApp.ffs-on .ffsh-shelf-plank{height:1px;background:var(--ffs-line);box-shadow:none;border-radius:0}\n'
    + '#fanficApp.ffs-on .ffsh-badge.saved{background:transparent;border:1px solid var(--ffs-ink);color:var(--ffs-ink)}\n'
    + '#fanficApp.ffs-on .ffsh-badge.draft{background:transparent;border:1px solid var(--ffs-line);color:var(--ffs-sub)}\n'
    /* 面板 */
    + '.ffs-sheet{position:absolute;inset:0;z-index:80;display:flex;flex-direction:column;justify-content:flex-end}\n'
    + '.ffs-bg{position:absolute;inset:0;background:rgba(0,0,0,.32)}\n'
    + '.ffs-panel{position:relative;display:flex;flex-direction:column;max-height:92%;background:var(--bg-color);color:var(--text-main);border-top:1px solid var(--border-color);border-radius:12px 12px 0 0;padding-bottom:env(safe-area-inset-bottom,0)}\n'
    + '.ffs-hd{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid var(--border-color)}\n'
    + '.ffs-hd b{font-size:15px;font-weight:500;letter-spacing:.2em}\n'
    + '.ffs-hd button{border:0;background:none;color:var(--text-main);font-size:14px;padding:4px 2px;cursor:pointer}\n'
    + '.ffs-pvbox{flex:none;max-height:210px;overflow:hidden;padding:10px 12px;border-bottom:1px solid var(--border-color)}\n'
    + '.ffs-pvbox .ffr{font-size:min(var(--ffs-size,16px),18px)}\n'
    + '.ffs-body{flex:1;overflow-y:auto;padding:12px 12px 24px;-webkit-overflow-scrolling:touch}\n'
    + '.ffs-sec{border:1px solid var(--border-color);border-radius:6px;padding:12px;margin-bottom:10px}\n'
    + '.ffs-sec h4{margin:0 0 6px;font-size:14px;font-weight:500;letter-spacing:.06em;color:var(--text-main)}\n'
    + '.ffs-sec h5{margin:8px 0 0;font-size:12px;font-weight:400;color:var(--text-sub)}\n'
    + '.ffs-sec p{margin:4px 0 6px;font-size:12px;line-height:1.6;color:var(--text-sub)}\n'
    + '.ffs-sec .xa-chips button{background:transparent;border-radius:4px;border:1px solid var(--border-color);color:var(--text-sub)}\n'
    + '.ffs-sec .xa-chips button.on{background:transparent;border-color:var(--text-main);color:var(--text-main);font-weight:500}\n'
    + '.ffs-sec .xa-btns button{background:transparent;border-radius:6px;color:var(--text-main)}\n'
    + '.ffs-sec .xa-btns button.dan{color:#a8645f}\n'
    + '.ffs-pre{display:inline-flex;align-items:center;gap:5px}\n'
    + '.ffs-pre i{width:11px;height:11px;border-radius:50%;border:1px solid transparent;display:inline-block}\n'
    + '.ffs-cols{display:flex;flex-wrap:wrap;gap:10px;margin-top:2px}\n'
    + '.ffs-cp{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:11px;color:var(--text-sub)}\n'
    + '.ffs-cp input{width:34px;height:34px;padding:0;border:1px solid var(--border-color);border-radius:6px;background:none;cursor:pointer}\n'
    + '.ffs-sl{margin-top:8px}\n'
    + '.ffs-sl label{display:flex;justify-content:space-between;font-size:12px;color:var(--text-sub)}\n'
    + '.ffs-sl b{font-weight:400;color:var(--text-main)}\n'
    + '.ffs-sl input{width:100%;accent-color:var(--theme-color);margin:4px 0 0}\n'
    + '.ffs-in{width:100%;box-sizing:border-box;margin-top:6px;border:1px solid var(--border-color);background:transparent;color:var(--text-main);border-radius:6px;padding:8px 10px;font-size:13px;font-family:inherit;outline:none}\n'
    + '.ffs-warn{color:#a8645f!important}\n'
    + '.ffr-tools{display:flex;align-items:center;justify-content:space-between;margin:0 0 10px;font-size:12px;color:var(--text-sub)}\n'
    + '.ffr-tools button{border:1px solid var(--border-color);background:transparent;color:var(--text-main);border-radius:4px;padding:5px 14px;font-size:13px;cursor:pointer}\n'
    + '.ffs-toc-title{padding:4px 2px 12px;font-size:16px;letter-spacing:.1em;color:var(--text-main)}\n'
    + '.ffs-toc-title small{display:block;margin-top:4px;font-size:12px;color:var(--text-sub);letter-spacing:0}\n'
    + '.ffs-toc-row{display:flex;width:100%;align-items:center;justify-content:space-between;gap:10px;text-align:left;border:0;border-bottom:1px solid var(--border-color);background:transparent;color:var(--text-main);padding:13px 2px;font-size:14px;cursor:pointer}\n'
    + '.ffs-toc-row span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n'
    + '.ffs-toc-row em{font-style:normal;font-size:12px;color:var(--text-sub)}\n'
    /* 背景图 */
    + '#ffsBg{position:absolute;inset:0;z-index:-1;overflow:hidden;pointer-events:none}\n'
    + '.ffsb-img,.ffsb-veil{position:absolute;display:block}.ffsb-img{inset:-24px}.ffsb-veil{inset:0}\n'
    + '.ffs-pvbox{position:relative}.ffs-pvbg{position:absolute;inset:0;overflow:hidden;pointer-events:none}\n'
    + '.ffr-glass{-webkit-backdrop-filter:blur(5px);backdrop-filter:blur(5px)}\n'
    + '#fanficApp[data-ffsbg] .app-header{background:color-mix(in srgb,var(--ffs-bg,var(--bg-color)) 62%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}\n'
    + '#fanficApp[data-ffsbg] .ff-bar{background:color-mix(in srgb,var(--bg-color) 70%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}\n'
    + '#fanficApp[data-ffsbg].ffs-on .ff-sec,#fanficApp[data-ffsbg].ffs-on .ff-lib{background:color-mix(in srgb,var(--ffs-bg) 58%,transparent)}\n'
    + '#fanficApp[data-ffsbg] .ffr-tools,#fanficApp[data-ffsbg] .ffs-tp{background:color-mix(in srgb,var(--bg-color) 62%,transparent);border-radius:10px;padding:8px 10px}\n'
    /* 目录页 */
    + '.ffs-tp-top{display:flex;gap:16px;align-items:flex-end;padding:6px 2px 18px}\n'
    + '.ffs-tp-cover{flex:none;line-height:0}\n'
    + '.ffs-tp-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}\n'
    + '.ffs-tp-info h3{margin:0;font-size:17px;font-weight:500;letter-spacing:.08em;line-height:1.5;color:var(--text-main);word-break:break-all}\n'
    + '.ffs-tp-meta{font-size:12px;line-height:1.7;color:var(--text-sub)}\n'
    + '.ffs-tp-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}\n'
    + '.ffs-tp-btns button{border:1px solid var(--border-color);background:transparent;color:var(--text-main);border-radius:6px;padding:8px 14px;font-size:13px;cursor:pointer}\n'
    + '.ffs-tp-btns button.ffs-tp-pri{background:var(--theme-color);border-color:var(--theme-color);color:var(--on-accent,#fff)}\n'
    + '.ffs-tp-h{display:flex;align-items:baseline;justify-content:space-between;padding:10px 2px 6px;border-bottom:1px solid var(--border-color);font-size:14px;letter-spacing:.2em;color:var(--text-main)}\n'
    + '.ffs-tp-h small{font-size:11px;letter-spacing:0;color:var(--text-sub)}\n'
    /* 续写面板（在 fanfic.js 里用） */
    + '.ffc-sheet{position:absolute;inset:0;z-index:80;display:flex;flex-direction:column;justify-content:flex-end}\n'
    + '.ffc-panel{position:relative;display:flex;flex-direction:column;max-height:92%;min-height:55%;background:var(--bg-color);color:var(--text-main);border-top:1px solid var(--border-color);border-radius:12px 12px 0 0;padding-bottom:env(safe-area-inset-bottom,0)}\n'
    + '.ffc-hd{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid var(--border-color)}\n'
    + '.ffc-hd b{font-size:15px;font-weight:500;letter-spacing:.1em}\n'
    + '.ffc-hd button{border:0;background:none;color:var(--text-sub);font-size:14px;padding:4px 2px;cursor:pointer}\n'
    + '.ffc-hd button.ffc-go{color:var(--text-main);font-weight:600}\n'
    + '.ffc-body{flex:1;overflow-y:auto;padding:12px 12px 28px;-webkit-overflow-scrolling:touch}\n'
    + '.ffc-body .ff-sec textarea{min-height:90px}\n';
  var el = document.createElement('style'); el.textContent = css; document.head.appendChild(el);

  window.FFSKIN = { toc: openToc, tocPage: tocPage, jump: jump, chapters: function (t) { return parse(t).chs; }, reader: reader, mount: mount, applyPage: applyPage, open: openSheet, effective: load };
})();
