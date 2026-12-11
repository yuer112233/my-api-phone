/* fanfic-shelf.js —— 同人文书架
 * 新增存储：ffBookCover_<id> → { pal, pat, worldId, en, img? }
 *   img: base64 DataURL，用户上传的自定义封面图（存 localStorage，建议压缩后 ≤150KB） */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var LIB = 'fanficLib', HIST = 'fanficHist', CV = 'ffBookCover_';

  /* ── 存储 ── */
  function jget(k, d) { try { var v = JSON.parse(store.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function jset(k, v) { try { store.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function getCov(id) { return jget(CV + id, {}); }
  function setCov(id, o) { jset(CV + id, o); }

  /* ── 配色盘 ── */
  var PAL = [
    { n: '雾红',  a: '#f3e6e2', b: '#e0c4bb', f: '#5e3a32', s: '#a8786c' },
    { n: '雾紫',  a: '#eee8f0', b: '#d3c6d9', f: '#4c3a5a', s: '#8d7a9a' },
    { n: '雾蓝',  a: '#e6edf2', b: '#bccbd8', f: '#2e4256', s: '#6a8399' },
    { n: '苔绿',  a: '#e7eee9', b: '#c0d0c5', f: '#2f4636', s: '#6f8a76' },
    { n: '沙棕',  a: '#f3ede0', b: '#dccfb0', f: '#51432a', s: '#9a8760' },
    { n: '墨黑',  a: '#2b2a2e', b: '#1d1c20', f: '#e6e3e8', s: '#9c97a6' },
    { n: '米白',  a: '#faf8f4', b: '#e8e1d6', f: '#4c4036', s: '#8c7b6c' },
    { n: '灰粉',  a: '#f1e6ea', b: '#dcbfca', f: '#573441', s: '#a07585' },
    { n: '夜蓝',  a: '#222a3a', b: '#161c2a', f: '#d4dbe8', s: '#8393b4' },
    { n: '灰抹茶', a: '#eaeee1', b: '#cfd8bb', f: '#38442a', s: '#7e8d63' }
  ];

  /* ── SVG 花纹 ── */
  var PATTERNS = {
    bloom: function (fc, op) {
      return '<pattern id="bp" x="0" y="0" width="40" height="40" patternUnits="userSpaceOnUse">'
        + '<circle cx="20" cy="20" r="4" fill="' + fc + '" opacity="' + op + '"/>'
        + '<circle cx="20" cy="8"  r="2" fill="' + fc + '" opacity="' + (op*.6) + '"/>'
        + '<circle cx="32" cy="14" r="2" fill="' + fc + '" opacity="' + (op*.6) + '"/>'
        + '<circle cx="32" cy="26" r="2" fill="' + fc + '" opacity="' + (op*.6) + '"/>'
        + '<circle cx="20" cy="32" r="2" fill="' + fc + '" opacity="' + (op*.6) + '"/>'
        + '<circle cx="8"  cy="26" r="2" fill="' + fc + '" opacity="' + (op*.6) + '"/>'
        + '<circle cx="8"  cy="14" r="2" fill="' + fc + '" opacity="' + (op*.6) + '"/>'
        + '</pattern>';
    },
    vine: function (fc, op) {
      return '<pattern id="bp" x="0" y="0" width="30" height="30" patternUnits="userSpaceOnUse">'
        + '<path d="M5 25 Q15 5 25 15 Q15 25 5 15 Q15 5 25 25" stroke="' + fc + '" stroke-width="1" fill="none" opacity="' + op + '"/>'
        + '<circle cx="5" cy="25" r="2" fill="' + fc + '" opacity="' + op + '"/>'
        + '<circle cx="25" cy="5" r="1.5" fill="' + fc + '" opacity="' + (op*.8) + '"/>'
        + '</pattern>';
    },
    geo: function (fc, op) {
      return '<pattern id="bp" x="0" y="0" width="20" height="20" patternUnits="userSpaceOnUse">'
        + '<polygon points="10,2 18,18 2,18" fill="none" stroke="' + fc + '" stroke-width=".8" opacity="' + op + '"/>'
        + '</pattern>';
    },
    dot: function (fc, op) {
      return '<pattern id="bp" x="0" y="0" width="16" height="16" patternUnits="userSpaceOnUse">'
        + '<circle cx="8" cy="8" r="1.5" fill="' + fc + '" opacity="' + op + '"/>'
        + '<circle cx="0" cy="0" r="1" fill="' + fc + '" opacity="' + (op*.5) + '"/>'
        + '<circle cx="16" cy="0" r="1" fill="' + fc + '" opacity="' + (op*.5) + '"/>'
        + '<circle cx="0" cy="16" r="1" fill="' + fc + '" opacity="' + (op*.5) + '"/>'
        + '<circle cx="16" cy="16" r="1" fill="' + fc + '" opacity="' + (op*.5) + '"/>'
        + '</pattern>';
    },
    star: function (fc, op) {
      return '<pattern id="bp" x="0" y="0" width="36" height="36" patternUnits="userSpaceOnUse">'
        + '<polygon points="18,4 20.6,13.4 30.6,13.4 22.6,19.4 25.2,28.8 18,22.8 10.8,28.8 13.4,19.4 5.4,13.4 15.4,13.4" fill="' + fc + '" opacity="' + op + '"/>'
        + '</pattern>';
    },
    wave: function (fc, op) {
      return '<pattern id="bp" x="0" y="0" width="40" height="20" patternUnits="userSpaceOnUse">'
        + '<path d="M0 10 Q10 0 20 10 Q30 20 40 10" stroke="' + fc + '" stroke-width="1.2" fill="none" opacity="' + op + '"/>'
        + '</pattern>';
    },
    none: function () { return ''; }
  };
  var PAT_NAMES = { bloom: '梅花', vine: '藤蔓', geo: '几何', dot: '点点', star: '星星', wave: '波浪', none: '留白' };

  /* 取配色：pal === 'custom' 时用自己调的四个颜色 */
  function palOf(cov, id) {
    if (cov && cov.pal === 'custom' && cov.cu) return Object.assign({ n: '自定义' }, PAL[0], cov.cu);
    var i = cov && cov.pal != null ? cov.pal : defaultPal(id);
    return PAL[i] || PAL[0];
  }
  function hashOf(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  function defaultPal(id) { return hashOf(id) % PAL.length; }
  function defaultPat(id) { var pats = ['bloom', 'vine', 'geo', 'dot', 'star', 'wave', 'none']; return pats[hashOf(id + 'p') % pats.length]; }

  /* ── 生成 SVG 封面（无自定义图时用） ── */
  var cvN = 0;
  function coverSvg(o, cov, w, h) {
    var u = 'k' + (++cvN);
    w = w || 90; h = h || 128;
    var pi  = cov.pal != null ? cov.pal : defaultPal(o.id);
    var pat = cov.pat || defaultPat(o.id);
    var p   = palOf(cov, o.id);
    var patSvg  = (PATTERNS[pat] || PATTERNS.none)(p.s, .22);
    var spineW  = Math.round(w * .14);
    var bodyW   = w - spineW;
    var title   = String(o.title || '无题');
    var maxChars = Math.floor(bodyW / 8.5);
    var titleLines = [];
    while (title.length > 0) { titleLines.push(title.slice(0, maxChars)); title = title.slice(maxChars); if (titleLines.length >= 3) break; }
    var cname   = String(o.charName || '').slice(0, 8);
    var en      = cov.en || (o.charName ? romanize(String(o.charName).split('×')[0]) : 'Story');
    var cornerDec = pat !== 'none' ? '<rect x="0" y="0" width="' + bodyW + '" height="' + h + '" fill="url(#bp)"/>' : '';

    return ('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">'
      + '<defs>'
      + (patSvg ? '<clipPath id="bcp"><rect x="' + spineW + '" y="0" width="' + bodyW + '" height="' + h + '"/></clipPath>' + patSvg : '')
      + '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="' + p.a + '"/><stop offset="100%" stop-color="' + p.b + '"/></linearGradient>'
      + '<linearGradient id="sp" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="' + p.b + '"/><stop offset="100%" stop-color="' + p.s + '" stop-opacity=".8"/></linearGradient>'
      + '</defs>'
      + '<rect x="0" y="0" width="' + spineW + '" height="' + h + '" fill="url(#sp)"/>'
      + '<text x="' + (spineW/2) + '" y="' + (h*.55) + '" fill="' + p.f + '" opacity=".9" font-size="8" text-anchor="middle" writing-mode="vertical-lr" font-family="serif" letter-spacing="2">' + esc(cname) + '</text>'
      + '<rect x="' + spineW + '" y="0" width="' + bodyW + '" height="' + h + '" fill="url(#bg)"/>'
      + (patSvg ? '<g clip-path="url(#bcp)" transform="translate(' + spineW + ',0)">' + cornerDec + '</g>' : '')
      + '<rect x="' + spineW + '" y="12" width="' + bodyW + '" height="1" fill="' + p.s + '" opacity=".3"/>'
      + '<rect x="' + spineW + '" y="' + (h-13) + '" width="' + bodyW + '" height="1" fill="' + p.s + '" opacity=".3"/>'
      + '<text x="' + (spineW+bodyW/2) + '" y="22" fill="' + p.s + '" opacity=".55" font-size="9" text-anchor="middle" font-family="\'XSJ Chorus\',serif" font-style="italic" letter-spacing="1">' + esc(en.slice(0,20)) + '</text>'
      + titleLines.map(function (line, i) {
          var yBase = h * .44 + (i - (titleLines.length-1)/2) * 16;
          return '<text x="' + (spineW+bodyW/2) + '" y="' + yBase + '" fill="' + p.f + '" font-size="11.5" text-anchor="middle" font-family="serif" font-weight="bold" letter-spacing="1">' + esc(line) + '</text>';
        }).join('')
      + '<text x="' + (spineW+bodyW/2) + '" y="' + (h-5) + '" fill="' + p.f + '" opacity=".55" font-size="8.5" text-anchor="middle" font-family="sans-serif" letter-spacing="1.5">' + esc(cname) + '</text>'
      + '</svg>').replace(/id="(bp|bcp|bg|sp)"/g, 'id="$1' + u + '"').replace(/url\(#(bp|bcp|bg|sp)\)/g, 'url(#$1' + u + ')');
  }

  /* ── 有自定义图时渲染带书脊的 HTML 封面（img + 书脊叠加） ── */
  function coverImgHtml(o, cov, w, h) {
    w = w || 90; h = h || 128;
    var k = w / 90;
    var spineW = Math.round(w * .14);
    var pi = cov.pal != null ? cov.pal : defaultPal(o.id);
    var p  = palOf(cov, o.id);
    var cname = String(o.charName || '').slice(0, 8);
    return '<div class="ffsh-img-cover" style="width:' + w + 'px;height:' + h + 'px;border-radius:2px 4px 4px 2px;overflow:hidden;position:relative;box-shadow:-3px 2px 8px rgba(0,0,0,.25)">'
      // 书脊
      + '<div style="position:absolute;left:0;top:0;width:' + spineW + 'px;height:100%;background:linear-gradient(to right,' + p.b + ',' + p.s + ');z-index:2;display:flex;align-items:center;justify-content:center">'
      + '<span style="writing-mode:vertical-lr;font-size:' + (8 * k).toFixed(1) + 'px;font-family:serif;letter-spacing:' + (2 * k).toFixed(1) + 'px;color:' + p.f + ';opacity:.9">' + esc(cname) + '</span>'
      + '</div>'
      // 图片
      + '<img src="' + esc(cov.img) + '" style="position:absolute;left:' + spineW + 'px;top:0;width:' + (w-spineW) + 'px;height:' + h + 'px;object-fit:cover">'
      // 底部半透标题遮罩
      + '<div style="position:absolute;left:' + spineW + 'px;bottom:0;right:0;background:linear-gradient(transparent,' + p.b + 'cc);padding:' + Math.round(14 * k) + 'px ' + Math.round(5 * k) + 'px ' + Math.round(4 * k) + 'px;z-index:3">'
      + '<span style="display:block;font-size:' + (9 * k).toFixed(1) + 'px;font-family:serif;font-weight:bold;color:' + p.f + ';text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(o.title) + '</span>'
      + '</div>'
      + '</div>';
  }

  /* ── 渲染单本书（SVG or img） ── */
  function bookCoverHtml(o, cov, w, h) {
    w = w || 90; h = h || 128;
    if (cov.img) return coverImgHtml(o, cov, w, h);
    /* SVG 封面按 90×128 画好，用 CSS 等比放大，文字、书脊、花纹一起跟着变大 */
    return '<div style="line-height:0">' + coverSvg(o, cov).replace('<svg ', '<svg style="width:' + w + 'px;height:' + h + 'px" ') + '</div>';
  }

  /* ── 简单汉字 romanize ── */
  var PMAP = { '上':'Shang','下':'Xia','中':'Zhong','大':'Da','小':'Xiao','天':'Tian','地':'Di','人':'Ren','月':'Yue','花':'Hua','雪':'Xue','风':'Feng','云':'Yun','星':'Xing','心':'Xin','梦':'Meng','光':'Guang','影':'Ying','春':'Chun','夏':'Xia','秋':'Qiu','冬':'Dong','爱':'Ai','情':'Qing','缘':'Yuan' };
  function romanize(s) {
    var r = '';
    for (var i = 0; i < Math.min(s.length, 3); i++) {
      var c = s[i];
      if (/[a-zA-Z]/.test(c)) { r += c; continue; }
      r += (PMAP[c] || (c.charCodeAt(0) > 127 ? '' : c));
    }
    return r || 'Story';
  }

  /* ── 世界书列表 ── */
  function worldList() { try { return (typeof getWorlds === 'function' ? getWorlds() : []) || []; } catch (e) { return []; } }

  /* ── 主书架渲染 ── */
  function renderShelf(body) {
    var lib  = jget(LIB, []);
    var hist = jget(HIST, []);
    var allBooks = lib.slice();
    var libIds = lib.map(function (x) { return x.id; });
    hist.forEach(function (h) { if (libIds.indexOf(h.id) < 0) allBooks.push(Object.assign({}, h, { _draft: true })); });

    if (!allBooks.length) { body.innerHTML = shelfEmpty(); return; }

    var groups = {}, order = [];
    allBooks.forEach(function (o) {
      var key = o.charName || '未知角色';
      if (!groups[key]) { groups[key] = []; order.push(key); }
      groups[key].push(o);
    });

    var worlds = worldList();
    var worldOpts = worlds.map(function (w) { return '<option value="' + esc(w.id) + '">' + esc(w.name) + '</option>'; }).join('');

    var cols = +jget('ffShelfCols', 2) || 2; if ([2, 3, 4].indexOf(cols) < 0) cols = 2;
    var gap = 12, avail = (body.clientWidth || 340) - 28;
    var cw = Math.max(64, Math.min(190, Math.floor((avail - gap * (cols - 1)) / cols))), ch = Math.round(cw * 1.42);

    var html = '<div class="ffsh-wrap" style="--ffsh-cols:' + cols + '">';
    html += '<div class="ffsh-tool"><span>封面大小</span><div class="xa-chips">'
      + [[2, '大'], [3, '中'], [4, '小']].map(function (x) { return '<button data-shcols="' + x[0] + '" class="' + (cols === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div></div>';
    order.forEach(function (charName) {
      var books = groups[charName];
      html += '<div class="ffsh-group">';
      html += '<div class="ffsh-group-title"><span>' + esc(charName) + '</span><small>' + books.length + ' 本</small></div>';
      html += '<div class="ffsh-shelf">';
      books.forEach(function (o) {
        var cov   = getCov(o.id);
        var wid   = cov.worldId || '';
        var wname = wid ? ((worlds.find(function (w) { return w.id === wid; }) || {}).name || '') : '';
        html += '<div class="ffsh-book" data-id="' + esc(o.id) + '" title="《' + esc(o.title) + '》">'
          + '<div class="ffsh-cover">' + bookCoverHtml(o, cov, cw, ch) + '</div>'
          + (o._draft ? '<div class="ffsh-badge draft">草稿</div>' : '<div class="ffsh-badge saved">已收藏</div>')
          + (wname ? '<div class="ffsh-wlink" style="max-width:' + cw + 'px">世界书 · ' + esc(wname) + '</div>' : '')
          + '<button class="ffsh-editbtn" data-editcov="' + esc(o.id) + '" title="自定义封面"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button>'
          + '</div>';
      });
      html += '<div class="ffsh-shelf-plank"></div></div></div>';
    });
    html += '</div>';
    body.innerHTML = html;

    body.querySelectorAll('[data-shcols]').forEach(function (b) {
      b.addEventListener('click', function () { jset('ffShelfCols', +b.dataset.shcols); renderShelf(body); });
    });
    body.querySelectorAll('.ffsh-book').forEach(function (el) {
      el.addEventListener('click', function (e) {
        if (e.target.closest('[data-editcov]')) return;
        var id = el.dataset.id;
        var o  = jget(LIB, []).find(function (x) { return x.id === id; }) || jget(HIST, []).find(function (x) { return x.id === id; });
        if (!o) return;
        openShelfBook(o);
      });
    });

    body.querySelectorAll('[data-editcov]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        editCover(btn.dataset.editcov, worldOpts, function () { renderShelf(body); });
      });
    });
  }

  /* ══════ 编辑封面弹层 ══════ */
  function editCover(id, worldOpts, cb) {
    var o = jget(LIB, []).find(function (x) { return x.id === id; }) || jget(HIST, []).find(function (x) { return x.id === id; });
    if (!o) return;
    var cov     = getCov(id);
    var curPal  = cov.pal  != null ? cov.pal  : defaultPal(id);
    var curPat  = cov.pat  || defaultPat(id);
    var curWorld = cov.worldId || '';
    var curEn   = cov.en   || '';
    var curImg  = cov.img  || '';   // base64 DataURL

    /* state 对象（img 单独存，避免频繁字符串操作） */
    var state = { pal: curPal, pat: curPat, world: curWorld, en: curEn, img: curImg, cu: cov.cu || null };
    if (!state.cu) { var b0 = PAL[typeof curPal === 'number' ? curPal : 0]; state.cu = { a: b0.a, b: b0.b, f: b0.f, s: b0.s }; }

    /* 配色 */
    var palHtml = PAL.map(function (p, i) {
      return '<button class="ffsh-pal-btn' + (i === curPal ? ' on' : '') + '" data-pi="' + i
        + '" style="background:linear-gradient(135deg,' + p.a + ',' + p.b + ');border:2px solid '
        + (i === curPal ? p.s : 'transparent') + '" title="' + p.n + '"></button>';
    }).join('')
      + '<button class="ffsh-pal-btn ffsh-pal-custom' + (curPal === 'custom' ? ' on' : '') + '" data-pi="custom" title="自定义">自定</button>';
    function cuHtml() {
      var L = [['a', '底色'], ['b', '渐变色'], ['f', '文字'], ['s', '书脊/线条']];
      return L.map(function (x) { return '<label class="ffsh-cu"><input type="color" data-cu="' + x[0] + '" value="' + state.cu[x[0]] + '"><span>' + x[1] + '</span></label>'; }).join('');
    }

    /* 花纹 */
    var patHtml = Object.keys(PAT_NAMES).map(function (k) {
      return '<button class="ffsh-pat-btn' + (k === curPat ? ' on' : '') + '" data-pk="' + k + '">' + PAT_NAMES[k] + '</button>';
    }).join('');

    /* 世界书 */
    var worldSection = worldOpts
      ? '<div class="ffsh-row"><label>关联世界书</label><select id="ffcovWorld"><option value="">— 不关联 —</option>' + worldOpts + '</select></div>'
      : '';

    /* 弹层 HTML */
    var modalHtml = '<div class="ffsh-modal-bg" id="ffcovModal">'
      + '<div class="ffsh-modal">'
      + '<div class="ffsh-modal-hd"><b>自定义封面</b><button id="ffcovClose" aria-label="关闭">×</button></div>'

      /* 实时预览 */
      + '<div class="ffsh-preview" id="ffcovPrev"></div>'

      /* ① 上传图片 */
      + '<div class="ffsh-row">'
      +   '<label>① 上传封面图片</label>'
      +   '<div class="ffsh-upload-area" id="ffcovUploadArea">'
      +     (curImg
            ? '<img id="ffcovThumb" class="ffsh-thumb" src="' + esc(curImg) + '" alt="当前封面">'
            : '<div class="ffsh-upload-placeholder" id="ffcovPlaceholder"><span class="ffsh-plus"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span><span>点击选择图片</span><small>jpg / png / webp，建议竖图</small></div>')
      +   '</div>'
      +   '<input type="file" id="ffcovFile" accept="image/*" style="display:none">'
      +   (curImg ? '<button class="ffsh-remove-img" id="ffcovRemoveImg">× 移除图片，改用配色封面</button>' : '')
      + '</div>'

      /* ② 配色（有图时仍可选，影响书脊和底部遮罩颜色） */
      + '<div class="ffsh-row">'
      +   '<label>② 书脊 / 配色<small class="ffsh-row-hint">（上传图片后仍影响书脊和底部遮罩）</small></label>'
      +   '<div class="ffsh-pal-row">' + palHtml + '</div>'
      +   '<div class="ffsh-cu-row" id="ffcovCu" style="display:' + (curPal === 'custom' ? 'flex' : 'none') + '">' + cuHtml() + '</div>'
      + '</div>'

      /* ③ 花纹（无图时有效） */
      + '<div class="ffsh-row" id="ffcovPatRow">'
      +   '<label>③ 花纹<small class="ffsh-row-hint">（上传图片后此项无效）</small></label>'
      +   '<div class="ffsh-pat-row">' + patHtml + '</div>'
      + '</div>'

      /* ④ 花体英文小字 */
      + '<div class="ffsh-row">'
      +   '<label>④ 封面英文小字</label>'
      +   '<input type="text" id="ffcovEn" maxlength="22" placeholder="可空，默认用角色名" value="' + esc(curEn) + '">'
      + '</div>'

      /* ⑤ 世界书 */
      + worldSection

      + '<div class="ffsh-modal-ft"><button id="ffcovSave" class="pri">保存封面</button></div>'
      + '</div></div>';

    var el = document.createElement('div');
    el.innerHTML = modalHtml;
    document.body.appendChild(el.firstChild);

    var modal = $('ffcovModal');

    /* ── 预览刷新 ── */
    function updatePreview() {
      var prev = $('ffcovPrev');
      if (!prev) return;
      if (state.img) {
        prev.innerHTML = coverImgHtml(o, state, 110, 155);
      } else {
        prev.innerHTML = coverSvg(o, state, 110, 155);
      }
    }
    updatePreview();

    /* ── 世界书下拉 ── */
    var wsel = $('ffcovWorld');
    if (wsel) { wsel.value = state.world; wsel.onchange = function () { state.world = wsel.value; }; }

    /* ── 配色按钮 ── */
    modal.querySelectorAll('.ffsh-pal-btn').forEach(function (b) {
      b.onclick = function () {
        var isCu = b.dataset.pi === 'custom';
        state.pal = isCu ? 'custom' : +b.dataset.pi;
        if (!isCu) { var q = PAL[state.pal]; state.cu = { a: q.a, b: q.b, f: q.f, s: q.s }; modal.querySelectorAll('[data-cu]').forEach(function (i) { i.value = state.cu[i.dataset.cu]; }); }
        modal.querySelectorAll('.ffsh-pal-btn').forEach(function (x) { x.classList.remove('on'); x.style.borderColor = 'transparent'; });
        b.classList.add('on'); b.style.borderColor = isCu ? 'var(--text-main)' : PAL[state.pal].s;
        var cr = $('ffcovCu'); if (cr) cr.style.display = isCu ? 'flex' : 'none';
        updatePreview();
      };
    });

    /* ── 自定义取色（改任何一个颜色就自动切到自定义） ── */
    modal.querySelectorAll('[data-cu]').forEach(function (i) {
      i.oninput = function () {
        state.cu[i.dataset.cu] = i.value; state.pal = 'custom';
        modal.querySelectorAll('.ffsh-pal-btn').forEach(function (x) { x.classList.toggle('on', x.dataset.pi === 'custom'); if (x.dataset.pi !== 'custom') x.style.borderColor = 'transparent'; });
        updatePreview();
      };
    });

    /* ── 花纹按钮 ── */
    modal.querySelectorAll('.ffsh-pat-btn').forEach(function (b) {
      b.onclick = function () {
        state.pat = b.dataset.pk;
        modal.querySelectorAll('.ffsh-pat-btn').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on'); updatePreview();
      };
    });

    /* ── 英文小字 ── */
    var enInput = $('ffcovEn');
    if (enInput) enInput.oninput = function () { state.en = enInput.value.trim(); updatePreview(); };

    /* ── 图片上传 ── */
    var uploadArea = $('ffcovUploadArea');
    var fileInput  = $('ffcovFile');

    function handleFile(file) {
      if (!file || !file.type.startsWith('image/')) return;
      /* 压缩到 ≤150KB，最大边 800px */
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var canvas = document.createElement('canvas');
          var maxSide = 800, q = .82;
          var ratio = Math.min(maxSide / img.width, maxSide / img.height, 1);
          canvas.width  = Math.round(img.width  * ratio);
          canvas.height = Math.round(img.height * ratio);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          /* 若还是太大，降质量再压一次 */
          var dataUrl = canvas.toDataURL('image/jpeg', q);
          if (dataUrl.length > 200000) dataUrl = canvas.toDataURL('image/jpeg', .65);
          state.img = dataUrl;
          /* 刷新上传区显示 */
          uploadArea.innerHTML = '<img id="ffcovThumb" class="ffsh-thumb" src="' + esc(dataUrl) + '" alt="封面图">';
          /* 显示移除按钮（如果没有的话） */
          var rmBtn = $('ffcovRemoveImg');
          if (!rmBtn) {
            rmBtn = document.createElement('button');
            rmBtn.className = 'ffsh-remove-img'; rmBtn.id = 'ffcovRemoveImg';
            rmBtn.textContent = '× 移除图片，改用配色封面';
            uploadArea.parentNode.insertBefore(rmBtn, uploadArea.nextSibling);
            bindRemoveBtn(rmBtn);
          }
          /* 花纹行灰显 */
          var patRow = $('ffcovPatRow');
          if (patRow) patRow.style.opacity = '.45';
          updatePreview();
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    }

    uploadArea.onclick = function () { fileInput.click(); };
    uploadArea.ondragover = function (e) { e.preventDefault(); uploadArea.classList.add('drag'); };
    uploadArea.ondragleave = function () { uploadArea.classList.remove('drag'); };
    uploadArea.ondrop = function (e) {
      e.preventDefault(); uploadArea.classList.remove('drag');
      var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFile(file);
    };
    fileInput.onchange = function () { if (fileInput.files[0]) handleFile(fileInput.files[0]); };

    function bindRemoveBtn(btn) {
      btn.onclick = function () {
        state.img = '';
        uploadArea.innerHTML = '<div class="ffsh-upload-placeholder" id="ffcovPlaceholder"><span class="ffsh-plus"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span><span>点击选择图片</span><small>jpg / png / webp，建议竖图</small></div>';
        btn.remove();
        var patRow = $('ffcovPatRow');
        if (patRow) patRow.style.opacity = '';
        updatePreview();
      };
    }
    var existingRm = $('ffcovRemoveImg');
    if (existingRm) bindRemoveBtn(existingRm);

    /* ── 若初始已有图，灰显花纹 ── */
    if (state.img) {
      var patRow = $('ffcovPatRow');
      if (patRow) patRow.style.opacity = '.45';
    }

    /* ── 关闭 / 保存 ── */
    $('ffcovClose').onclick = function () { modal.remove(); };
    modal.addEventListener('click', function (e) {
      if (e.target === modal) modal.remove();
    });

    $('ffcovSave').onclick = function () {
      setCov(id, { pal: state.pal, cu: state.cu, pat: state.pat, worldId: state.world, en: state.en, img: state.img });
      modal.remove();
      if (typeof cb === 'function') cb();
    };
  }

  /* ── 打开书籍 ── */
  function openShelfBook(o) {
    if (window.FANFIC && window.FANFIC.openBook) {
      window.FANFIC.openBook(o);
    } else {
      fallbackRead(o);
    }
  }

  /* ── 空状态 ── */
  function shelfEmpty() {
    return '<div class="ffsh-empty"><div class="ffsh-empty-ico"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h11a2 2 0 0 1 2 2V20H7a2 2 0 0 1-2-2z"/><path d="M5 18a2 2 0 0 1 2-2h11M9 8.5h6"/></svg></div>'
      + '<p>书架还空空的</p>'
      + '<small>生成同人文后点「收藏」，或者生成记录里的文章都会出现在这里</small></div>';
  }

  /* ── fallback 阅读弹窗 ── */
  function fallbackRead(o) {
    var el = document.createElement('div');
    el.className = 'ffsh-modal-bg';
    el.innerHTML = '<div class="ffsh-modal ffsh-read">'
      + '<div class="ffsh-modal-hd"><b>《' + esc(o.title) + '》</b><button id="ffreadClose">×</button></div>'
      + '<div class="ffsh-read-body"><p class="ffsh-meta">' + esc(o.charName) + ' · ' + String(o.text || '').replace(/\s/g,'').length + ' 字</p>'
      + '<div class="ffsh-read-text">' + esc(o.text || '').replace(/\n/g,'<br>') + '</div></div>'
      + '<div class="ffsh-modal-ft"><button id="ffreadCopy">复制全文</button></div></div>';
    document.body.appendChild(el);
    el.querySelector('#ffreadClose').onclick = function () { el.remove(); };
    el.querySelector('#ffreadCopy').onclick = function () {
      if (typeof copyText === 'function') copyText('《' + o.title + '》\n\n' + o.text);
      else { var t = document.createElement('textarea'); t.value = '《' + o.title + '》\n\n' + o.text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
      if (typeof uiAlert === 'function') uiAlert('已复制', 1200);
    };
  }

  /* ══════ 事件监听（由 fanfic.js 触发） ══════ */
  window.FFSHELF = { cover: function (o, w, h) { return bookCoverHtml(o, getCov(o.id), w, h); } };

  document.addEventListener('ffshelf:render', function (e) {
    var mount = e.detail && e.detail.mount;
    if (!mount) return;
    renderShelf(mount);
  });

  document.addEventListener('ffshelf:open', function (e) {
    openShelfBook(e.detail);
  });

  /* ══════ CSS 注入 ══════ */
  var css = `
/* ═══ 同人文书架 ═══ */
.ffsh-wrap { padding: 4px 8px 20px; }
.ffsh-group { margin-bottom: 20px; }
.ffsh-group-title {
  display: flex; align-items: baseline; gap: 8px;
  padding: 2px 4px 8px;
  font-size: 13px; font-weight: 600; color: var(--text-main);
  border-bottom: 1px solid var(--border-color); margin-bottom: 10px;
}
.ffsh-group-title small { font-size: 11px; color: var(--text-sub); font-weight: 400; }
.ffsh-tool { display: flex; align-items: center; justify-content: space-between; padding: 0 4px 12px; font-size: 12px; color: var(--text-sub); }
.ffsh-tool .xa-chips { margin: 0; }
.ffsh-shelf {
  position: relative;
  display: grid; grid-template-columns: repeat(var(--ffsh-cols, 2), minmax(0, 1fr)); gap: 18px 12px; justify-items: center;
  padding: 10px 6px 22px;
}
.ffsh-shelf-plank {
  position: absolute; left: 0; right: 0; bottom: 0; height: 8px;
  background: var(--border-color);
  border-radius: 2px;
}
.ffsh-book {
  position: relative; cursor: pointer;
  display: flex; flex-direction: column; align-items: center;
  transition: transform .18s, filter .18s;
}
.ffsh-book:hover { transform: translateY(-6px); filter: drop-shadow(0 8px 14px rgba(0,0,0,.25)); }
.ffsh-book:active { transform: translateY(-2px); }
.ffsh-cover svg, .ffsh-img-cover {
  display: block;
  border-radius: 2px 4px 4px 2px;
  box-shadow: -3px 2px 8px rgba(0,0,0,.25), inset -1px 0 2px rgba(0,0,0,.08);
}
.ffsh-badge {
  font-size: 10.5px; padding: 2px 8px; border-radius: 999px; margin-top: 7px; letter-spacing: .5px;
}
.ffsh-badge.saved { background: var(--theme-color); color: var(--on-accent); }
.ffsh-badge.draft { background: var(--border-color); color: var(--text-sub); }
.ffsh-wlink {
  font-size: 10px; color: var(--text-sub); margin-top: 3px;
  max-width: 86px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center;
}
.ffsh-editbtn {
  position: absolute; top: 3px; right: 1px;
  font-size: 11px; color: rgba(255,255,255,.9);
  background: rgba(0,0,0,.35); border: none; cursor: pointer;
  border-radius: 50%; width: 20px; height: 20px; line-height: 20px;
  display: flex; align-items: center; justify-content: center; padding: 0; opacity: 0; transition: opacity .15s; z-index: 2;
}
.ffsh-book:hover .ffsh-editbtn { opacity: 1; }
@media (hover: none) { .ffsh-editbtn { opacity: .8; } }
.ffsh-empty { text-align: center; padding: 50px 20px 30px; color: var(--text-sub); }
.ffsh-empty-ico { margin-bottom: 12px; opacity: .45; line-height: 0; }
.ffsh-empty p { font-size: 15px; color: var(--text-main); margin: 0 0 8px; }
.ffsh-empty small { font-size: 12px; line-height: 1.6; }

/* ─ 编辑封面弹层 ─ */
.ffsh-modal-bg {
  position: fixed; inset: 0; z-index: 9999;
  background: rgba(0,0,0,.55); display: flex; align-items: flex-end; justify-content: center;
}
.ffsh-modal {
  background: var(--bg-color); border-radius: 20px 20px 0 0;
  width: 100%; max-width: 480px; max-height: 90vh;
  overflow-y: auto; padding: 0 0 env(safe-area-inset-bottom, 0);
}
.ffsh-modal-hd {
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px 16px 10px;
  border-bottom: 1px solid var(--border-color);
  position: sticky; top: 0; background: var(--bg-color); z-index: 1;
}
.ffsh-modal-hd b { font-size: 14px; }
.ffsh-modal-hd button {
  background: var(--border-color); border: none; cursor: pointer;
  border-radius: 50%; width: 28px; height: 28px; font-size: 14px;
  color: var(--text-sub);
}
.ffsh-preview {
  display: flex; justify-content: center; padding: 16px 0 10px;
  background: repeating-linear-gradient(45deg, var(--border-color) 0, var(--border-color) 1px, transparent 0, transparent 50%) 0/18px 18px;
}
.ffsh-row {
  padding: 10px 16px;
  border-bottom: 1px solid var(--border-color);
  transition: opacity .2s;
}
.ffsh-row label { display: block; font-size: 12px; color: var(--text-sub); margin-bottom: 8px; font-weight: 500; }
.ffsh-row-hint { font-weight: 400; margin-left: 6px; opacity: .7; }

/* 上传区 */
.ffsh-upload-area {
  border: 1.5px dashed var(--border-color); border-radius: 12px;
  min-height: 90px; display: flex; align-items: center; justify-content: center;
  cursor: pointer; overflow: hidden; transition: border-color .15s, background .15s;
}
.ffsh-upload-area:hover, .ffsh-upload-area.drag { border-color: var(--theme-color); background: var(--accent-soft); }
.ffsh-upload-placeholder {
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  color: var(--text-sub); padding: 14px;
}
.ffsh-upload-placeholder .ffsh-plus { line-height: 0; }
.ffsh-upload-placeholder span { font-size: 13px; }
.ffsh-upload-placeholder small { font-size: 11px; opacity: .7; }
.ffsh-thumb {
  width: 100%; max-height: 160px; object-fit: cover; display: block; border-radius: 10px;
}
.ffsh-remove-img {
  display: block; width: 100%; margin-top: 6px; padding: 7px;
  font-size: 12px; color: var(--text-sub); background: none; border: none;
  cursor: pointer; text-align: center;
}
.ffsh-remove-img:hover { color: #e05050; }

/* 配色 & 花纹 */
.ffsh-pal-custom { background: transparent; border: 1.5px dashed var(--text-sub); color: var(--text-sub); font-size: 10px; padding: 0; }
.ffsh-pal-custom.on { border-style: solid; color: var(--text-main); }
.ffsh-cu-row { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 10px; }
.ffsh-cu { display: flex; flex-direction: column; align-items: center; gap: 3px; font-size: 11px; color: var(--text-sub); }
.ffsh-cu input { width: 36px; height: 36px; padding: 0; border: 1px solid var(--border-color); border-radius: 6px; background: none; cursor: pointer; }
.ffsh-pal-row { display: flex; flex-wrap: wrap; gap: 8px; }
.ffsh-pal-btn {
  width: 34px; height: 34px; border-radius: 50%; cursor: pointer;
  transition: transform .12s, box-shadow .12s;
  box-shadow: 0 1px 3px rgba(0,0,0,.2);
}
.ffsh-pal-btn.on { transform: scale(1.2); box-shadow: 0 2px 8px rgba(0,0,0,.3); }
.ffsh-pat-row { display: flex; flex-wrap: wrap; gap: 7px; }
.ffsh-pat-btn {
  border: 1px solid var(--border-color); background: var(--card-bg);
  color: var(--text-main); border-radius: 999px;
  padding: 5px 12px; font-size: 12px; cursor: pointer;
}
.ffsh-pat-btn.on { background: var(--theme-color); color: var(--on-accent); border-color: transparent; }
.ffsh-row input[type=text], .ffsh-row select {
  width: 100%; box-sizing: border-box;
  border: 1px solid var(--border-color); background: var(--bg-color);
  color: var(--text-main); border-radius: 10px;
  padding: 8px 10px; font-size: 13px; font-family: inherit; outline: none;
}
.ffsh-modal-ft { padding: 12px 16px; display: flex; justify-content: center; }
.ffsh-modal-ft button {
  border: none; border-radius: 999px; padding: 11px 36px;
  font-size: 15px; cursor: pointer;
  background: var(--border-color); color: var(--text-main);
}
.ffsh-modal-ft button.pri { background: var(--theme-color); color: var(--on-accent); }

/* 阅读弹窗 */
.ffsh-read-body { padding: 14px 16px; }
.ffsh-meta { font-size: 12px; color: var(--text-sub); margin: 0 0 12px; text-align: center; }
.ffsh-read-text {
  font-size: 15px; line-height: 2; color: var(--text-main);
  white-space: pre-wrap; word-break: break-word;
  background: var(--card-bg); border-radius: 12px; padding: 14px;
}
`;
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

})();
