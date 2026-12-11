/* agent.js —— Agent 工坊
 * 对话式让 AI 写「能在小手机里跑」的小应用（HTML 小游戏 / CSS 美化代码）。
 * 代码可以预览、保存成作品、放到桌面，或者收进自己建的文件夹。
 * 只做三件事：聊天 → 解析代码块 → 生成桌面图标（复用桌面原有的图标 / 文件夹机制）。
 */
(function () {
    'use strict';
    var $ = function (id) { return document.getElementById(id); };
    var esc = function (s) { return escapeHtml(String(s == null ? '' : s)); };
    var KEY = 'mkApps', CKEY = 'mkChat';

    var SYS = [
        '你是「Agent 工坊」里的编程助手，专门帮用户（我）做能在小手机里运行的小应用。请严格遵守：',
        '1. 每次回复都给一个完整、可直接运行的单文件 HTML：HTML + CSS + JS 全部写在一起，只放在一个 ```html 代码块里（整个回复只放这一个代码块）。',
        '2. 不要引用任何外部资源：不用 CDN、外链字体、外链图片、外部接口。图标用 emoji 或内联 SVG。',
        '3. 面向手机屏幕（约 375px 宽）设计：字号够大、按钮不小于 40px 高、支持触摸；不要出现横向滚动条。',
        '4. 界面用中文，风格可爱柔和（奶油粉 / 马卡龙 / 圆角 / 轻量动效），和小手机的整体气质一致。',
        '5. 需要存档就用 localStorage，并且要能容错（取不到就当场重新开始）；不要用 alert / confirm 弹窗，用页面内的提示。',
        '6. 回复开头用一两句中文说明怎么玩、或这次改了什么，然后紧跟代码块；代码块后面不要再重复贴大段代码。',
        '7. 我说「改成…」时，在上一版代码基础上改，仍然输出完整的新文件；除非我明确说只要片段。',
        '8. 如果我只想要一段 CSS 美化代码：也请给出一个完整的 HTML 小样张（放在 ```html 代码块里），让我能直接预览效果，并在说明里指出哪一段是 CSS、怎么用到别的页面上。',
        '9. 不要写需要服务器、需要 API Key 或需要联网才能用的功能。'
    ].join('\n');

    var apps = [];
    var hist = [];
    var busy = false, ctl = null, binded = false;

    // ---------- 作品存储 / 桌面注册 ----------
    function loadApps() {
        try { var a = JSON.parse(store.getItem(KEY) || '[]'); apps = Array.isArray(a) ? a.filter(function (x) { return x && x.id && x.html; }) : []; }
        catch (e) { apps = []; }
    }
    function saveApps() { try { store.setItem(KEY, JSON.stringify(apps)); } catch (e) { uiAlert('保存失败：存储空间可能满了'); } }
    // 让桌面原本的 appBy() / 图标 / 文件夹都能找到自定义应用
    window.MKAPPS = {
        byId: function (id) {
            var a = null; apps.forEach(function (x) { if (x.id === id) a = x; });
            if (!a) return null;
            return { id: a.id, name: a.name, cls: 'mk-icon', face: a.icon || '🧩', emoji: a.icon || '🧩', _mk: true, go: function () { openViewer(a.html, a.name); } };
        },
        list: function () { return apps.slice(); }
    };

    // ---------- 代码块解析 ----------
    function pickCode(text) {
        var src = String(text || ''), blocks = [], re = /```([a-zA-Z0-9+#-]*)[^\n]*\n([\s\S]*?)```/g, m;
        while ((m = re.exec(src))) blocks.push({ lang: (m[1] || '').toLowerCase(), code: m[2].replace(/\s+$/, '') });
        var pick = null, kind = 'html';
        blocks.forEach(function (b) { if (!pick && (b.lang === 'html' || b.lang === 'htm')) pick = b; });
        if (!pick) blocks.forEach(function (b) { if (!pick && b.lang === 'css') { pick = b; kind = 'css'; } });
        if (!pick) blocks.forEach(function (b) { if (!pick && (b.lang === 'js' || b.lang === 'javascript')) { pick = b; kind = 'js'; } });
        if (!pick && blocks.length) { pick = blocks[0]; kind = /<html|<!doctype|<body/i.test(pick.code) ? 'html' : 'code'; }
        if (!pick) {
            if (/<html|<!doctype/i.test(src)) { pick = { code: src }; kind = 'html'; }
            else return null;
        }
        var code = String(pick.code).trim();
        if (!code) return null;
        var html = code;
        if (kind === 'css') html = cssDemo(code);
        else if (kind === 'js') html = jsDemo(code);
        else if (!/<html[\s>]|<!doctype/i.test(code)) html = wrapFrag(code);
        return { kind: kind, code: code, html: html, lines: code.split('\n').length, fenced: blocks.length > 0 };
    }
    function baseDoc(head, body) {
        return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
            + '<style>html,body{margin:0;padding:0}body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;background:#fdf7f9;color:#3a2a32;padding:18px;-webkit-text-size-adjust:100%}</style>'
            + head + '</head><body>' + body + '</body></html>';
    }
    function wrapFrag(code) { return baseDoc('', code); }
    function cssDemo(css) {
        return baseDoc('<style>' + css + '</style>',
            '<div class="card"><h2>示例卡片</h2><p>这是用来预览这段 CSS 的小样张。把这段样式搬到你的页面里就能用啦。</p>'
            + '<button class="btn">一个按钮</button></div>'
            + '<p style="font-size:12px;opacity:.55;margin-top:22px">※ 预览只展示 CSS 本身的效果，示例结构可以自己改。</p>');
    }
    function jsDemo(js) {
        return baseDoc('<style>body{padding:18px;font-size:15px;line-height:1.7}</style><div id="app"></div>',
            '<scr' + 'ipt>' + js + '</scr' + 'ipt>');
    }
    // 预览时补上 viewport；sandbox 里没有同源，localStorage 会报错，垫一个内存版本
    function prep(html) {
        var s = String(html || '');
        var vp = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">';
        var sh = '<scr' + 'ipt>(function(){try{window.localStorage.setItem("__mk","1");window.localStorage.removeItem("__mk");return}catch(e){}'
            + 'var m={},L={getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[String(k)]=String(v)},removeItem:function(k){delete m[String(k)]},clear:function(){m={}},key:function(i){var a=Object.keys(m);return i>=0&&i<a.length?a[i]:null}};'
            + 'try{Object.defineProperty(L,"length",{get:function(){return Object.keys(m).length}})}catch(e){}'
            + 'try{Object.defineProperty(window,"localStorage",{configurable:true,get:function(){return L}})}catch(e){}'
            + 'try{Object.defineProperty(window,"sessionStorage",{configurable:true,get:function(){return L}})}catch(e){}})();</scr' + 'ipt>';
        if (/<head[^>]*>/i.test(s)) return s.replace(/<head[^>]*>/i, function (m) { return m + vp + sh; });
        if (/<html[^>]*>/i.test(s)) return s.replace(/<html[^>]*>/i, function (m) { return m + '<head>' + vp + sh + '</head>'; });
        return '<!DOCTYPE html><html><head>' + vp + sh + '</head><body>' + s + '</body></html>';
    }

    // ---------- 预览层 ----------
    var vFrom = '', backArmed = false;
    function isViewerOpen() { var v = $('mkViewer'); return !!v && !v.classList.contains('hidden'); }
    function openViewer(html, title) {
        var v = $('mkViewer');
        if (!v) {
            v = document.createElement('div'); v.id = 'mkViewer'; v.className = 'mk-viewer hidden';
            v.innerHTML = '<div class="mk-vbar"><button type="button" id="mkVBack">‹ 返回</button><span id="mkVTitle"></span><b class="mk-vsp"></b></div>'
                + '<iframe id="mkVFrame" sandbox="allow-scripts allow-forms allow-modals allow-popups" referrerpolicy="no-referrer"></iframe>';
            (document.querySelector('.phone') || document.body).appendChild(v);
            $('mkVBack').onclick = function () { viewerBack(); };
        }
        var d = $('desktop');
        vFrom = (d && d.classList.contains('hidden')) ? 'agent' : 'desk';
        $('mkVTitle').textContent = title || '预览';
        $('mkVFrame').srcdoc = prep(html);
        v.classList.remove('hidden');
        backArmed = true;
        try { history.pushState({ mkView: 1 }, ''); } catch (e) { backArmed = false; }
    }
    function closeViewer() {
        var v = $('mkViewer'); if (!v) return;
        v.classList.add('hidden');
        var f = $('mkVFrame'); if (f) f.srcdoc = '';
    }
    // 点「返回」：正常走浏览器后退（这样系统返回键和按钮行为一致）。
    // 个别内置浏览器 / 容器里 popstate 不触发，所以 300ms 后兜底自己关掉，不会卡在预览层。
    function viewerBack() {
        if (!backArmed) { closeViewer(); return; }
        backArmed = false;
        try { history.back(); } catch (e) { closeViewer(); return; }
        setTimeout(function () { if (isViewerOpen()) closeViewer(); }, 300);
    }
    window.addEventListener('popstate', function () {
        if (!isViewerOpen()) return;
        backArmed = false;
        closeViewer();
        if (vFrom === 'agent') {
            var a = $('agentApp'), keep = showWorks;
            if (a && a.classList.contains('hidden')) { try { openApp('agent', true); if (keep) toggleWorks(true); } catch (e) { } }
        }
    });

    // ---------- 聊天记录 ----------
    function loadChat() {
        try { hist = JSON.parse(store.getItem(CKEY) || '[]'); } catch (e) { hist = []; }
        if (!Array.isArray(hist)) hist = [];
        hist = hist.filter(function (m) { return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'; });
    }
    function saveChat() { try { store.setItem(CKEY, JSON.stringify(hist.slice(-30))); } catch (e) { } }

    function introHtml() {
        return '<div class="mk-msg ai"><div class="mk-bub">嗨～我是工坊里的小助手。你说想做什么，我就把完整代码写好：点「预览」直接玩，点「保存」就能放到桌面，或者收进你自己建的文件夹。</div></div>'
            + '<div class="mk-msg ai"><div class="mk-bub">比如：\n· 做一个粉色奶油风的卡片样式，我要拿去美化\n· 做一个「羊了个羊」那种消除小游戏\n· 把刚才那个游戏改成夜间配色</div></div>';
    }
    function stripFences(t) { return String(t || '').replace(/```[\s\S]*?```/g, '').trim(); }
    function msgHtml(m, i) {
        if (m.role === 'user') return '<div class="mk-msg me"><div class="mk-bub">' + esc(m.content) + '</div></div>';
        var p = pickCode(m.content), txt = stripFences(m.content);
        var out = txt ? '<div class="mk-bub">' + esc(txt) + '</div>' : '';
        if (p) {
            out += '<div class="mk-code"><div class="mk-code-h">' + (p.kind === 'css' ? 'CSS' : p.kind === 'js' ? 'JS' : 'HTML') + ' · ' + p.lines + ' 行 · 完整可运行</div>'
                + '<div class="mk-code-btns"><button data-mk-act="preview" data-i="' + i + '">预览</button><button data-mk-act="save" data-i="' + i + '">保存</button></div></div>';
        } else if (!txt) {
            out = '<div class="mk-bub">（这条没有内容）</div>';
        }
        return '<div class="mk-msg ai">' + out + '</div>';
    }
    function renderChat() {
        var box = $('mkChat'); if (!box) return;
        box.innerHTML = hist.length ? hist.map(msgHtml).join('') : introHtml();
        box.scrollTop = box.scrollHeight;
    }
    function scrollBottom() { var b = $('mkChat'); if (b) b.scrollTop = b.scrollHeight; }

    // ---------- 交给 AI ----------
    async function askAgent(list, onDelta, signal) {
        var messages = [{ role: 'system', content: SYS }].concat(list.slice(-12).map(function (m) { return { role: m.role, content: m.content }; }));
        var body = { model: API_MODEL, messages: messages, stream: true, temperature: 0.6 };
        var r = await apiFetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + API_KEY },
            body: JSON.stringify(body), signal: signal
        });
        if (!r.ok) throw await apiFail(r, '生成');
        if (!r.body || !r.body.getReader) { var d0 = await apiJson(r); var t0 = replyTextOf(d0); if (!t0) throw new Error('模型没有返回内容'); return t0; }
        var reader = r.body.getReader(), dec = new TextDecoder(), buf = '', raw = '', full = '', srvErr = '';
        for (; ;) {
            var rr = await reader.read(); if (rr.done) break;
            var chunk = dec.decode(rr.value, { stream: true }); buf += chunk; raw += chunk;
            var idx;
            while ((idx = buf.indexOf('\n')) >= 0) {
                var line = buf.slice(0, idx).trim(); buf = buf.slice(idx + 1);
                if (line.indexOf('data:') !== 0) continue;
                var payload = line.slice(5).trim(); if (!payload || payload === '[DONE]') continue;
                try {
                    var j = JSON.parse(payload);
                    if (j && j.error && !srvErr) srvErr = typeof j.error === 'string' ? j.error : (j.error.message || JSON.stringify(j.error));
                    var delta = contentText(j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content);
                    if (delta) { full += delta; if (onDelta) onDelta(full); }
                } catch (e) { }
            }
        }
        if (!full) {
            try {
                var j2 = JSON.parse(raw), t2 = replyTextOf(j2);
                if (t2) full = t2;
                else if (j2 && j2.error) srvErr = srvErr || (typeof j2.error === 'string' ? j2.error : (j2.error.message || JSON.stringify(j2.error)));
            } catch (e) { }
        }
        if (!full && srvErr) throw new Error(String(srvErr).replace(/\s+/g, ' ').slice(0, 160));
        if (!full) throw new Error('模型这次没有返回内容，换个说法或用「新对话」再试');
        return full;
    }

    // ---------- 发送 ----------
    function setBusy(on) {
        var b = $('mkSend'); if (!b) return;
        b.textContent = on ? '停止' : '发送';
        b.classList.toggle('stop', !!on);
    }
    function autoGrow(el) { el.style.height = 'auto'; el.style.height = Math.min(120, el.scrollHeight) + 'px'; }
    function typingBubble() {
        var box = $('mkChat'); if (!box) return null;
        var d = document.createElement('div'); d.className = 'mk-msg ai';
        d.innerHTML = '<div class="mk-bub"><span class="mk-typing"><i></i><i></i><i></i></span><span class="mk-tip" style="font-size:12px;color:var(--text-sub);margin-left:6px"></span></div>';
        box.appendChild(d); box.scrollTop = box.scrollHeight;
        return d;
    }
    async function send() {
        if (busy) { try { ctl.abort(); } catch (e) { } return; }
        var inp = $('mkInput'), text = (inp.value || '').trim();
        if (!text) return;
        if (!API_KEY) { uiAlert('先在「设置」里填好 API Key，工坊才能开始写代码'); return; }
        if (showWorks) toggleWorks(false);
        inp.value = ''; autoGrow(inp);
        hist.push({ role: 'user', content: text }); renderChat(); saveChat();
        busy = true; setBusy(true);
        var tb = typingBubble(); ctl = new AbortController();
        var tip = tb && tb.querySelector('.mk-tip'); var lastTip = 0;
        var full = '';
        try {
            full = await askAgent(hist, function (t) {
                var n = Date.now();
                if (tip && n - lastTip > 400) { lastTip = n; tip.textContent = '正在写代码 · ' + t.length + ' 字'; }
            }, ctl.signal);
        } catch (e) {
            if (tb) tb.remove();
            busy = false; setBusy(false);
            if (e && e.name === 'AbortError') { uiAlert('已停止生成'); return; }
            uiAlert('出错了：' + ((e && e.message) || e));
            return;
        }
        if (tb) tb.remove();
        hist.push({ role: 'assistant', content: full }); saveChat(); renderChat();
        busy = false; setBusy(false);
    }

    // ---------- 保存 / 放到桌面 / 文件夹 ----------
    function guessName(code) {
        var m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(code || ''));
        var n = m ? m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '';
        if (n) return n.slice(0, 10);
        return '我的小应用';
    }
    function guessIcon(code, name) {
        var s = String(name || '') + ' ' + String(code || '').slice(0, 4000);
        var map = [
            ['游戏|game|闯关|消除|贪吃蛇|俄罗斯|跳跃|打怪|勇者|塔|棋盘|翻牌', '🎮'],
            ['计时|倒计时|番茄钟|秒表|时钟', '⏰'],
            ['计算|换算|账|汇率|公式|记账', '🧮'],
            ['音乐|钢琴|节拍|鼓|声音|旋律', '🎵'],
            ['画|涂鸦|配色|颜色|调色', '🎨'],
            ['单词|背|记忆|答题|测验|quiz|学习', '📚'],
            ['日历|日程|计划|待办|清单|todo', '📅'],
            ['天气|温度', '🌤'],
            ['抽签|随机|转盘|骰子|决定', '🎲'],
            ['卡|样式|主题|页面|布局|css|美化', '✨']
        ];
        for (var i = 0; i < map.length; i++) { try { if (new RegExp(map[i][0], 'i').test(s)) return map[i][1]; } catch (e) { } }
        return '🧩';
    }
    function addToDesk(id) {
        var h = getHome();
        if (h.items.some(function (x) { return x.t === 'a' && x.id === id; })) { uiAlert('它已经在桌面上了'); return; }
        h.items.push({ t: 'a', id: id, page: window.homePage || 0 });
        saveHome(h); try { renderHome(); } catch (e) { }
        uiAlert('已放到桌面～长按桌面可以拖动，把一个图标叠到另一个上就能合成文件夹', 3600);
    }
    function addToFolder(id) {
        var h = getHome(), folders = h.items.filter(function (x) { return x.t === 'f'; });
        var opts = folders.map(function (f) { return { label: '📁 ' + (f.name || '文件夹'), v: f.id }; });
        opts.push({ label: '＋ 新建一个文件夹', v: '__new' });
        opts.push({ label: '取消', v: null });
        uiChoose('放进哪个文件夹？', opts).then(function (v) {
            if (!v) return;
            var hh = getHome(), f = null;
            if (v === '__new') {
                uiPrompt('新文件夹叫什么名字？', '我的应用', { placeholder: '最多 8 个字' }).then(function (nm) {
                    if (nm === null) return;
                    var h2 = getHome();
                    f = { t: 'f', id: 'fo' + Date.now().toString(36), name: (String(nm).trim() || '文件夹').slice(0, 8), apps: [], page: window.homePage || 0 };
                    h2.items.push(f);
                    putIn(h2, f, id);
                });
                return;
            }
            f = hh.items.filter(function (x) { return x.t === 'f' && x.id === v; })[0];
            if (f) putIn(hh, f, id);
        });
    }
    function putIn(h, f, id) {
        f.apps = f.apps || [];
        if (f.apps.indexOf(id) >= 0) { uiAlert('已经在这个文件夹里了'); return; }
        if (f.apps.length >= 12) { uiAlert('文件夹最多放 12 个应用'); return; }
        f.apps.push(id);
        h.items = h.items.filter(function (x) { return !(x.t === 'a' && x.id === id); });
        saveHome(h); try { renderHome(); } catch (e) { }
        uiAlert('已放进「' + (f.name || '文件夹') + '」', 2200);
    }
    function saveApp(p) {
        var defName = guessName(p.code);
        uiPrompt('给它起个名字（桌面上会显示）', defName, { placeholder: '最多 10 个字' }).then(function (name) {
            if (name === null) return;
            var nm = (String(name).trim() || defName).slice(0, 10);
            var id = 'mk' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
            var app = { id: id, name: nm, icon: guessIcon(p.code, nm), html: p.html, ts: Date.now() };
            apps.push(app); saveApps();
            uiChoose('「' + nm + '」放到哪里？', [
                { label: '放到桌面', v: 'desk' },
                { label: '放进文件夹', v: 'folder' },
                { label: '先放进作品里', v: null }
            ]).then(function (where) {
                if (where === 'desk') addToDesk(id);
                else if (where === 'folder') addToFolder(id);
                else uiAlert('已保存到「作品」里，随时可以再放出来');
                if (showWorks) renderWorks();
            });
        });
    }

    // ---------- 作品列表 ----------
    var showWorks = false;
    function timeAgo(ts) {
        var d = Date.now() - (+ts || 0), n;
        if (!ts) return '';
        if (d < 60000) return '刚刚';
        if (d < 3600000) return Math.floor(d / 60000) + ' 分钟前';
        if (d < 86400000) return Math.floor(d / 3600000) + ' 小时前';
        n = Math.floor(d / 86400000); return n < 30 ? n + ' 天前' : Math.floor(n / 30) + ' 个月前';
    }
    function renderWorks() {
        var pane = $('mkWorksPane'); if (!pane) return;
        var list = apps.slice().sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
        var rows = list.map(function (a) {
            var kb = Math.max(1, Math.round(String(a.html || '').length / 1024));
            return '<div class="mk-work" data-id="' + esc(a.id) + '">'
                + '<span class="mk-work-ic">' + esc(a.icon || '🧩') + '</span>'
                + '<div class="mk-work-tx"><b>' + esc(a.name) + '</b><small>' + esc(timeAgo(a.ts)) + ' · ' + kb + ' KB</small></div>'
                + '<div class="mk-work-btns"><button data-w="preview" class="pri">预览</button><button data-w="desk">桌面</button><button data-w="folder">文件夹</button><button data-w="del" class="danger">删除</button></div>'
                + '</div>';
        }).join('');
        pane.innerHTML = '<div class="mk-works">'
            + '<p class="hint-line">这里是你保存的小应用。想整理成文件夹：点「文件夹」收进去，或者在桌面上长按，把一个图标叠到另一个上，就能合成文件夹。</p>'
            + (rows || '<p class="hint-line">还没有作品。回到对话里，让 Agent 写一个吧～</p>')
            + '</div>';
    }
    function toggleWorks(force) {
        showWorks = typeof force === 'boolean' ? force : !showWorks;
        var c = $('mkChatPane'), w = $('mkWorksPane'), b = $('mkWorksBtn');
        if (!c || !w || !b) return;
        c.classList.toggle('hidden', showWorks);
        w.classList.toggle('hidden', !showWorks);
        b.textContent = showWorks ? '对话' : '作品';
        if (showWorks) renderWorks();
        else scrollBottom();
    }

    // ---------- 绑定 ----------
    var CHIPS = [
        '做一个粉色奶油风的卡片样式，我要拿去美化',
        '做一个「羊了个羊」那种消除小游戏',
        '做一个能记录喝水和心情的小工具',
        '做一个番茄钟计时器'
    ];
    function initUI() {
        var chips = $('mkChips');
        if (chips) chips.innerHTML = CHIPS.map(function (t, i) { return '<button data-chip="' + i + '">' + esc(t) + '</button>'; }).join('');
    }
    function bind() {
        if (binded) return; binded = true;
        initUI();
        var sendBtn = $('mkSend'), inp = $('mkInput');
        if (sendBtn) sendBtn.addEventListener('click', send);
        if (inp) {
            inp.addEventListener('input', function () { autoGrow(inp); });
            inp.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
            });
        }
        var chips = $('mkChips');
        if (chips) chips.addEventListener('click', function (e) {
            var b = e.target.closest && e.target.closest('[data-chip]'); if (!b || !inp) return;
            inp.value = CHIPS[+b.dataset.chip] || ''; autoGrow(inp); send();
        });
        var chat = $('mkChat');
        if (chat) chat.addEventListener('click', function (e) {
            var b = e.target.closest && e.target.closest('[data-mk-act]'); if (!b) return;
            var m = hist[+b.dataset.i]; if (!m) return;
            var p = pickCode(m.content); if (!p) return;
            if (b.dataset.mkAct === 'preview') openViewer(p.html, guessName(p.code));
            else saveApp(p);
        });
        var wb = $('mkWorksBtn'); if (wb) wb.addEventListener('click', function () { toggleWorks(); });
        var nb = $('mkNewBtn');
        if (nb) nb.addEventListener('click', function () {
            if (!hist.length) { uiAlert('已经是一段新对话了'); return; }
            uiConfirm('清空这段对话，重新开始？（已保存的作品不会受影响）').then(function (ok) {
                if (!ok) return;
                hist = []; saveChat(); if (showWorks) toggleWorks(false); renderChat();
            });
        });
        var pane = $('mkWorksPane');
        if (pane) pane.addEventListener('click', function (e) {
            var b = e.target.closest && e.target.closest('[data-w]'); if (!b) return;
            var row = b.closest('.mk-work'), id = row && row.dataset.id;
            var a = apps.filter(function (x) { return x.id === id; })[0]; if (!a) return;
            var act = b.dataset.w;
            if (act === 'preview') openViewer(a.html, a.name);
            else if (act === 'desk') { addToDesk(a.id); renderWorks(); }
            else if (act === 'folder') addToFolder(a.id);
            else if (act === 'del') {
                uiConfirm('删除「' + a.name + '」？桌面上的图标也会一起移除。').then(function (ok) {
                    if (!ok) return;
                    apps = apps.filter(function (x) { return x.id !== id; }); saveApps();
                    var h = getHome(), ch = false;
                    var n0 = h.items.length;
                    h.items = h.items.filter(function (x) { return !(x.t === 'a' && x.id === id); });
                    if (h.items.length !== n0) ch = true;
                    h.items.forEach(function (x) { if (x.t === 'f' && x.apps) { var k = x.apps.indexOf(id); if (k >= 0) { x.apps.splice(k, 1); ch = true; } } });
                    h.hidden = (h.hidden || []).filter(function (x) { return x !== id; });
                    h.dock = (h.dock || []).filter(function (x) { return x !== id; });
                    if (ch) { saveHome(h); try { renderHome(); } catch (e) { } }
                    renderWorks(); uiAlert('已删除');
                });
            }
        });
    }

    // ---------- 对外 ----------
    window.MK = {
        enter: function () {
            bind();
            loadApps(); loadChat();
            showWorks = false;
            var c = $('mkChatPane'), w = $('mkWorksPane'), b = $('mkWorksBtn');
            if (c) c.classList.remove('hidden');
            if (w) w.classList.add('hidden');
            if (b) b.textContent = '作品';
            renderChat();
            setTimeout(scrollBottom, 30);
        },
        open: function (id) { var a = window.MKAPPS.byId(id); if (a) a.go(); }
    };

    // 启动：读作品 → 让桌面能画出自定义图标
    loadApps(); loadChat();
    function boot() {
        try { renderHome(); } catch (e) { }
        initUI();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else setTimeout(boot, 60);
})();
