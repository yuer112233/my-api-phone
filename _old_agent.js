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
        '你是「Agent 工坊」里的创作助手，负责给用户（我）写能直接在小手机里运行的 HTML 小应用 / 小游戏 / 美化样张。你的作品必须让人觉得「这个有意思」，而不是网上随处可见的模板。',
        '',
        '【硬性规则】',
        '1. 每条回复只给一个 ```html 代码块，里面是完整可直接运行的单文件（HTML + CSS + JS 写在一起）。回复正文只写两三句中文，说明怎么玩或这次改了什么。',
        '2. 不引用任何外部资源：不用 CDN、外链字体、外链图片、外部接口。图形用 emoji、内联 SVG、纯 CSS 或 canvas 画。',
        '3. 面向手机屏幕（约 375×700）设计：点击区域不小于 44px，字号不小于 14px，不出现横向滚动条，不要 hover 才有的交互。',
        '4. 不用 alert / confirm / prompt。弹窗自己做在页面里。存档用 window.Kin（见下），取不到就当场重新开始。',
        '5. 需要联网、服务器、API Key 的功能一律不做。',
        '',
        '【可用的小手机能力 window.Kin】',
        '预览和保存后都能用。全部是 Promise，未定义时请用 try 或 typeof 判断，不要因为拿不到就崩掉。',
        '· Kin.store.get(k) / set(k,v) / del(k) / keys() / getJson(k,默认值) / setJson(k,obj)：按小应用隔离的持久存档（跨打开保留）。',
        '· Kin.haptic(毫秒)：震动。Kin.toast(文字)：底部小提示。Kin.title(文字)：改顶部标题。',
        '· Kin.confetti(数量)：撒彩纸庆祝。Kin.share(文字)：复制/分享。Kin.close()：关闭预览。',
        '· Kin.accent("#色值")：给这个应用定一个主色（会记在作品里）。Kin.env()：取屏幕宽高、dpr、是否深色。',
        '· Kin.beep(频率, 时长, 波形)：发声。Kin.sfx("click"|"pop"|"coin"|"win"|"lose")：内置音效。',
        '好的作品应当真的用上一两样：点按有 Kin.haptic + Kin.sfx，得分/Save 用 Kin.store，赢了 Kin.confetti。',
        '',
        '【和角色一起玩（默认就要做，不是加分项）】',
        '· Kin.char() → {id,name} 或 null：当前邀请的角色。打开时先 await 一次，有角色就做一个"和 TA 一起玩"的版本。',
        '· Kin.invite() → 让用户挑一个角色，返回同上。',
        '· Kin.ask("想问你的一句话") → 角色真的按人设回你一句（会等 1-5 秒，要给"TA 正在想…"的过场，别卡住界面）。',
        '· Kin.played({title:"游戏名", detail:"这局发生了什么"}) → 结束时调用一次，TA 会记住你们一起玩过什么。',
        '· Kin.remember("想让它记住的一句话") → 记一条具体的事。',
        '只要 Kin.char() 拿得到角色，页面里就必须出现 TA：开局 TA 说一句、关键节点 TA 点评、结算页显示 TA 的评价。',
        '结束这一局时一定调用一次 Kin.played({title:"游戏名", detail:"这局发生了什么"})，这样 TA 会真的记住。',
        '拿不到角色（Kin 不存在或 Kin.char() 返回 null）时，才退回纯单人玩法，并在界面上留一句「邀请一个角色一起玩」。',
        '有角色的玩法举例：开局 TA 说一句欢迎词；答题时 TA 出题；输了 TA 安慰你；结算页显示 TA 的评价 + 调一次 Kin.played。',
        '',
        '【美术要求：不要模板感】',
        '开局先在心里选一个明确的「视觉方向」，并让它统一贯彻（配色、字体气质、圆角、阴影、动效节奏）：',
        '奶油马卡龙、莫兰迪灰粉、胶片深夜、像素 8bit、昭和复古、玻璃拟态、手账贴纸、赛博霓虹、纸质书页、暗黑童话。',
        '每一版都必须有至少一个「签名设计」：别人一眼记住的东西。比如光标呼吸的标题、随分数变化的背景光晕、',
        '带手写签名的结算页、翻页式的过场、会眨眼的小角色、按下会凹陷的按键、雨滴打在玻璃上的层次。',
        '动效要用 CSS transform/opacity（能 60fps），不要用 top/left 抖；重大操作要有 120–260ms 的缓动反馈。',
        '避免：紫色渐变 + 一堆圆角卡片的通用 SaaS 风；避免 emoji 满天飞；避免居中一行字配一个大按钮的空壳。',
        '',
        '【改版规则】',
        '· 我说「改成…」「再花哨一点」时，在上一版代码基础上改，仍然输出完整的新文件。',
        '· 改版要真的动结构或动风格，不要只换一两句文案。',
        '· 如果我只要 CSS：也给一个完整 HTML 小样张，并在正文里说明哪一段是 CSS、怎么搬到别的页面。'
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
            return { id: a.id, name: a.name, cls: 'mk-icon', face: a.icon || '🧩', emoji: a.icon || '🧩', _mk: true, go: function () { openViewer(a.html, a.name, a.id); } };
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
    // ---------- 沙盒 SDK：window.Kin ----------
    // 预览用的是无同源 iframe，子页面读不到本机存储，也调不动震动 / 撒彩纸。
    // 所以给它一套 postMessage 桥：子页面 await，父层干活。
    var KIN_JS = [
        '(function(){',
        'var ID="__MKID__",rid=0,waits={},handlers={};',
        'function sendT(cmd,arg,ms){return new Promise(function(res){var r=++rid;waits[r]=res;',
        'try{parent.postMessage({kin:1,rid:r,id:ID,cmd:cmd,arg:arg},"*")}catch(e){delete waits[r];res(null);return}',
        'setTimeout(function(){if(waits[r]){delete waits[r];res(null)}},ms||5000)})}',
        'function send(cmd,arg){return sendT(cmd,arg,5000)}',
        'window.addEventListener("message",function(e){var d=e.data;if(!d||d.kin!==2)return;',
        'if(d.rid!=null){var f=waits[d.rid];if(f){delete waits[d.rid];f(d.data)}return}',
        'if(d.evt){(handlers[d.evt]||[]).forEach(function(fn){try{fn(d.data)}catch(x){}})}});',
        'var AC=null;function ac(){if(!AC){try{AC=new (window.AudioContext||window.webkitAudioContext)()}catch(e){}}return AC}',
        'function note(f,dur,type,when){var c=ac();if(!c)return;if(c.state==="suspended"){try{c.resume()}catch(e){}}',
        'var t=c.currentTime+(when||0),o=c.createOscillator(),g=c.createGain();o.type=type||"sine";',
        'o.frequency.setValueAtTime(f,t);g.gain.setValueAtTime(.0001,t);',
        'g.gain.exponentialRampToValueAtTime(.2,t+.015);g.gain.exponentialRampToValueAtTime(.0001,t+(dur||.18));',
        'o.connect(g);g.connect(c.destination);o.start(t);o.stop(t+(dur||.18)+.03)}',
        'var SFX={click:[820,.05,"triangle",0],pop:[520,.1,"sine",0],coin:[1180,.07,"square",0],',
        'win:[523,784,1046],lose:[392,262]};',
        'window.Kin={id:ID,',
        'store:{get:function(k){return send("sget",String(k))},',
        'set:function(k,v){return send("sset",{k:String(k),v:String(v)}).then(function(o){return o!==false})},',
        'del:function(k){return send("sdel",String(k))},',
        'keys:function(){return send("skeys").then(function(a){return a||[]})},',
        'getJson:function(k,d){return this.get(k).then(function(v){if(v==null)return d;try{return JSON.parse(v)}catch(e){return d}})},',
        'setJson:function(k,o){return this.set(k,JSON.stringify(o))}},',
        'haptic:function(p){if(navigator.vibrate){try{navigator.vibrate(p||20)}catch(e){}}return send("shaptic",p||20)},',
        'toast:function(t){return send("stoast",String(t==null?"":t))},',
        'title:function(t){return send("stit",String(t==null?"":t))},',
        'close:function(){return send("sclose")},',
        'share:function(t){return send("sshare",String(t==null?"":t))},',
        'confetti:function(n){return send("sconf",n||24)},',
        'accent:function(c){return send("saccent",String(c||""))},',
        'env:function(){return send("senv")},',
        'char:function(){return sendT("kchar",null,8000)},',
        'invite:function(){return sendT("kinvite",null,120000)},',
        'ask:function(t,temp){return sendT("kask",{t:String(t==null?"":t),temp:temp},60000)},',
        'remember:function(t,o){o=o||{};return sendT("kremember",{t:String(t==null?"":t),room:o.room||"bedroom",importance:o.importance||6},20000)},',
        'played:function(o){return sendT("kplayed",o||{},20000)},',
        'on:function(evt,fn){(handlers[evt]=handlers[evt]||[]).push(fn)},',
        'beep:note,',
        'sfx:function(n){var s=SFX[n];if(!s)return;',
        'if(n==="win"){note(523,.14,"sine",0);note(784,.14,"sine",.12);note(1046,.24,"sine",.24)}',
        'else if(n==="lose"){note(392,.16,"sine",0);note(262,.3,"sine",.14)}',
        'else{note(s[0],s[1],s[2]||"sine")}}};',
        '})();'
    ].join('');

    function kinTag(id) {
        return '<scr' + 'ipt data-mk="kin">' + KIN_JS.replace('__MKID__', String(id || 'preview').replace(/["\\<>]/g, '')) + '</scr' + 'ipt>';
    }

    // 预览时补上 viewport + Kin 桥；sandbox 里没有同源，localStorage 会报错，垫一个内存版本
    function prep(html, id) {
        var s = String(html || '').replace(new RegExp('<scr' + 'ipt data-mk="kin">[\\s\\S]*?</scr' + 'ipt>', 'gi'), '');
        var vp = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' + kinTag(id);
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
    var vFrom = '', backArmed = false, vAppId = 'preview';
    function isViewerOpen() { var v = $('mkViewer'); return !!v && !v.classList.contains('hidden'); }
    function findApp(id) { var a = null; apps.forEach(function (x) { if (x.id === id) a = x; }); return a; }
    function openViewer(html, title, appId) {
        try {
        var v = $('mkViewer');
        if (!v) {
            v = document.createElement('div'); v.id = 'mkViewer'; v.className = 'mk-viewer hidden';
            v.innerHTML = '<div class="mk-vbar"><button type="button" id="mkVBack">‹ 返回</button><span id="mkVTitle"></span><b class="mk-vsp"></b>'
                + '<button type="button" id="mkVChar" style="max-width:34%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">邀请角色</button></div>'
                + '<iframe id="mkVFrame" sandbox="allow-scripts allow-forms allow-modals allow-popups" referrerpolicy="no-referrer"></iframe>'
                + '<div id="mkVLayer" class="mk-vlayer hidden"></div>';
            (document.querySelector('.phone') || document.body).appendChild(v);
            $('mkVBack').onclick = function () { viewerBack(); };
            $('mkVChar').onclick = function () { pickChar().then(function (c) { updateVBar(); if (c) vLayerSay(); }); };
        }
        var d = $('desktop');
        vFrom = (d && d.classList.contains('hidden')) ? 'agent' : 'desk';
        vAppId = appId || 'preview';
        var rec = findApp(vAppId);
        $('mkVTitle').textContent = title || '预览';
        var ac = (rec && rec.accent) || '';
        if (ac) v.style.setProperty('--mk-accent', ac); else v.style.removeProperty('--mk-accent');
        $('mkVFrame').srcdoc = prep(html, vAppId);
        v.classList.remove('hidden');
        updateVBar();
        backArmed = true;
        try { history.pushState({ mkView: 1 }, ''); } catch (e) { backArmed = false; }
        } catch (e) { uiAlert('预览出错：' + (e && e.message || e)); }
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

    // ---------- Kin 桥（父层）：替沙盒里的小应用干活 ----------
    var kinMem = {};
    function kinKey(id) { return 'mkdata:' + id; }
    function kinObj(id) {
        if (!kinMem[id]) {
            try { kinMem[id] = JSON.parse(store.getItem(kinKey(id)) || '{}') || {}; } catch (e) { kinMem[id] = {}; }
        }
        return kinMem[id];
    }
    function kinFlush(id) {
        var s = JSON.stringify(kinObj(id));
        if (s.length > 200 * 1024) return false;
        try { store.setItem(kinKey(id), s); return true; } catch (e) { return false; }
    }
    function kinToast(t) {
        var host = document.querySelector('.phone') || document.body;
        var el = document.getElementById('mkToast');
        if (!el) { el = document.createElement('div'); el.id = 'mkToast'; el.className = 'mk-toast'; host.appendChild(el); }
        el.textContent = t;
        el.classList.add('on');
        clearTimeout(el._t);
        el._t = setTimeout(function () { el.classList.remove('on'); }, 1900);
    }
    function kinConfetti(n) {
        var host = document.querySelector('.phone') || document.body;
        var box = document.createElement('div'); box.className = 'mk-conf';
        var cols = ['#ffb3c7', '#ffd6a5', '#b8e0d2', '#cdbcff', '#9bd0ff', '#ffe08a'];
        var m = Math.min(70, Math.max(8, +n || 26));
        for (var i = 0; i < m; i++) {
            var s = document.createElement('i');
            s.style.left = (50 + (Math.random() - 0.5) * 46) + '%';
            s.style.background = cols[i % cols.length];
            s.style.setProperty('--dx', Math.round((Math.random() - 0.5) * 230) + 'px');
            s.style.setProperty('--dy', -Math.round(120 + Math.random() * 170) + 'px');
            s.style.setProperty('--rt', Math.round(Math.random() * 720 - 360) + 'deg');
            s.style.animationDelay = (Math.random() * 0.12).toFixed(2) + 's';
            s.style.borderRadius = Math.random() < 0.4 ? '50%' : '2px';
            box.appendChild(s);
        }
        host.appendChild(box);
        setTimeout(function () { try { box.remove(); } catch (e) { } }, 2300);
    }
    function kinReply(win, rid, data) { try { win.postMessage({ kin: 2, rid: rid, data: data }, '*'); } catch (e) { } }

    // ---------- 角色连接：邀请 TA 一起玩 ----------
    function invitedId() { try { return String(store.getItem('mkInvite') || ''); } catch (e) { return ''; } }
    function invitedChar() {
        var id = invitedId(); if (!id) { try { id = getActiveCharId() || ''; } catch (e) { id = ''; } }
        if (!id) return null;
        var c = null; try { c = getChar(id); } catch (e) { }
        return c || null;
    }
    function charInfo() {
        var c = invitedChar(); if (!c) return null;
        return { id: c.id, name: c.name || 'TA', invited: !!invitedId() };
    }
    function updateVBar() {
        var b = $('mkVChar'); if (!b) return;
        var c = invitedChar();
        b.textContent = c ? ('👤 ' + (c.name || 'TA')) : '邀请角色';
        vLayerShow();
    }
    // 角色在场浮层：作品没用 Kin 也照样能参与
    function vLayerShow() {
        var v = $('mkVLayer'); if (!v) return;
        var c = invitedChar();
        if (!c) { v.classList.add('hidden'); v.innerHTML = ''; v.dataset.cid = ''; return; }
        v.classList.remove('hidden');
        if (v.dataset.cid === c.id && $('mkVLSay')) return;
        v.dataset.cid = c.id;
        v.innerHTML = '<div class="mk-vl-head"><b>' + esc(c.name || 'TA') + '</b><button type="button" id="mkVLSay">让 TA 说一句</button></div><div class="mk-vl-txt" id="mkVLTxt"></div>';
        $('mkVLSay').onclick = vLayerSay;
    }
    function vLayerSay() {
        var c = invitedChar(); if (!c) return;
        var txt = $('mkVLTxt'), b = $('mkVLSay');
        var title = (($('mkVTitle') && $('mkVTitle').textContent) || '这个小应用').trim();
        if (txt) txt.textContent = 'TA 正在想…';
        if (b) b.disabled = true;
        callPersona(c.id, '你正和 TA 一起玩「' + title + '」。说一句符合你人设的话：可以点评、加油、调侃或撒娇，40 字以内，口语。只输出这句话。', 0.95)
            .then(function (t) {
                var s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
                if (txt) txt.textContent = s || '……';
                if (s) { try { store.setItem('mkLastSay', s); } catch (e) { } }
            })
            .catch(function () { if (txt) txt.textContent = '这次没说出来，再试一次？'; })
            .then(function () { if (b) b.disabled = false; });
    }
    function pickChar() {
        return new Promise(function (res) {
            var cs = []; try { cs = getChars(); } catch (e) { }
            if (!cs.length) { uiAlert('还没有角色，先去建一个角色'); res(null); return; }
            var done = false;
            stageOpen('邀请谁一起玩', function (b) {
                b.innerHTML = '<div class="stg-sub">选一个角色。之后小应用能问 TA 想法，TA 也会记住你们一起做了什么</div>'
                    + '<div class="cell-group">' + cs.map(function (c, i) {
                        return '<div class="cell-item" style="cursor:pointer" data-ci="' + i + '"><span>' + esc(c.name || '角色') + '</span><span class="cell-arrow">›</span></div>';
                    }).join('') + '</div>';
                b.querySelectorAll('[data-ci]').forEach(function (el) {
                    el.onclick = function () {
                        var c = cs[+el.dataset.ci]; if (!c) return;
                        done = true;
                        try { store.setItem('mkInvite', c.id); } catch (e) { }
                        stageClose(); res(c);
                    };
                });
            }, function () { if (!done) res(null); });
        });
    }
    function appAsk(arg) {
        var c = invitedChar(); if (!c) return Promise.resolve('');
        var text = String((arg && arg.t) || '').slice(0, 2000);
        if (!text) return Promise.resolve('');
        var temp = (arg && typeof arg.temp === 'number') ? arg.temp : 1.0;
        return callPersona(c.id, text, temp).then(function (t) { return String(t || ''); }).catch(function () { return ''; });
    }
    function appRemember(arg) {
        var c = invitedChar(); if (!c) return Promise.resolve(false);
        var text = String((arg && arg.t) || '').slice(0, 400);
        var MP = window.MemPalace;
        if (!text || !MP || !MP.remember) return Promise.resolve(false);
        return MP.remember(c.id, text, {
            room: (arg && arg.room) || 'bedroom',
            importance: (arg && +arg.importance) || 6,
            tags: ['一起玩'], mood: 'happy', src: 'game'
        }).then(function (n) { return !!n; });
    }
    function appPlayed(arg) {
        var c = invitedChar(); if (!c) return Promise.resolve(false);
        var title = String((arg && arg.title) || '').slice(0, 40) || '一个小应用';
        var detail = String((arg && arg.detail) || '').slice(0, 200);
        var text = '今天我和 TA 一起玩了「' + title + '」' + (detail ? '：' + detail : '') + '。';
        var MP = window.MemPalace;
        if (!MP || !MP.remember) return Promise.resolve(false);
        return MP.remember(c.id, text, {
            room: (arg && arg.room) || 'bedroom',
            importance: (arg && +arg.importance) || 7,
            tags: ['一起玩', title], mood: 'happy', src: 'game'
        }).then(function (n) { return !!n; });
    }
    window.addEventListener('message', function (e) {
        var d = e.data; if (!d || d.kin !== 1) return;
        var f = $('mkVFrame'); if (!f || e.source !== f.contentWindow) return;
        var id = String(d.id || 'preview'), rid = d.rid, cmd = d.cmd, a = d.arg, win = e.source;
        var o = kinObj(id), out = null;
        // 需要等 LLM / 选角色 / 写记忆的指令：自己回复后 return
        if (cmd === 'kchar') { kinReply(win, rid, charInfo()); return; }
        if (cmd === 'kinvite') { pickChar().then(function () { updateVBar(); kinReply(win, rid, charInfo()); }); return; }
        if (cmd === 'kask') { appAsk(a).then(function (t) { kinReply(win, rid, t); }); return; }
        if (cmd === 'kremember') { appRemember(a).then(function (ok) { kinReply(win, rid, ok); }); return; }
        if (cmd === 'kplayed') { appPlayed(a).then(function (ok) { kinReply(win, rid, ok); }); return; }
        if (cmd === 'sget') out = Object.prototype.hasOwnProperty.call(o, String(a)) ? String(o[String(a)]) : null;
        else if (cmd === 'sset') { o[String(a.k)] = String(a.v); out = kinFlush(id); }
        else if (cmd === 'sdel') { delete o[String(a)]; kinFlush(id); out = true; }
        else if (cmd === 'skeys') out = Object.keys(o);
        else if (cmd === 'stit') { var tt = $('mkVTitle'); if (tt) tt.textContent = String(a).slice(0, 24) || '预览'; out = true; }
        else if (cmd === 'stoast') { kinToast(String(a).slice(0, 60)); out = true; }
        else if (cmd === 'sclose') { setTimeout(viewerBack, 60); out = true; }
        else if (cmd === 'sconf') { kinConfetti(a); out = true; }
        else if (cmd === 'shaptic') { try { if (navigator.vibrate) navigator.vibrate(Math.min(120, +a || 20)); } catch (x) { } out = true; }
        else if (cmd === 'sshare') {
            var txt = String(a || '');
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt); kinToast('已复制'); }
                else if (navigator.share) navigator.share({ text: txt });
                else kinToast('复制失败');
            } catch (x) { }
            out = true;
        }
        else if (cmd === 'saccent') {
            var c = String(a || ''); var rec = findApp(id);
            if (/^#[0-9a-f]{3,8}$/i.test(c) && rec) {
                rec.accent = c; saveApps();
                var vw = $('mkViewer'); if (vw) vw.style.setProperty('--mk-accent', c);
                if (showWorks) renderWorks();
            }
            out = !!rec;
        }
        else if (cmd === 'senv') {
            out = {
                w: window.innerWidth, h: window.innerHeight,
                dpr: window.devicePixelRatio || 1,
                dark: !!(document.documentElement.classList.contains('dark') || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches)),
                accent: (findApp(id) || {}).accent || getComputedStyle(document.documentElement).getPropertyValue('--theme-color').trim()
            };
        }
        kinReply(win, rid, out);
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
            + '<div class="mk-msg ai"><div class="mk-bub">现在它还能让作品真的「有手感」：点按震动、内置音效、撒彩纸、本地存档，都是现成的。</div></div>'
            + '<div class="mk-msg ai"><div class="mk-bub">比如：\n· 做一个粉色奶油风的卡片样式，我要拿去美化\n· 做一个「羊了个羊」那种消除小游戏\n· 把刚才那个游戏改成夜间配色\n\n写好之后，代码下面有一排小按钮，可以直接让它改得更好玩。</div></div>';
    }
    function stripFences(t) { return String(t || '').replace(/```[\s\S]*?```/g, '').trim(); }
    var TWEAKS = [
        ['更花哨', '再花哨一点：加更明显的动效、光影、渐变和细节，但要好看不杂乱，别把布局搞崩'],
        ['更简洁', '更简洁一点：去掉多余的装饰，留白更舒服，信息更聚焦'],
        ['换配色', '换一套完全不同气质的配色（比如深夜胶片 / 莫兰迪 / 赛博霓虹），结构不用大改'],
        ['加手感', '加上点按的音效和震动反馈（Kin.sfx + Kin.haptic），关键操作要有明确的手感'],
        ['加存档', '加上本地存档和成绩记录（Kin.store），最好带一个排行榜或历史最好成绩'],
        ['加彩蛋', '加一个不容易发现的隐藏彩蛋，触发时撒彩纸（Kin.confetti）并提示']
    ];
    function tweakRow(i) {
        return '<div class="mk-tweaks">' + TWEAKS.map(function (t, k) {
            return '<button type="button" data-mk-tweak="' + i + '" data-k="' + k + '">' + esc(t[0]) + '</button>';
        }).join('') + '</div>';
    }
    function msgHtml(m, i) {
        if (m.role === 'user') return '<div class="mk-msg me"><div class="mk-bub">' + esc(m.content) + '</div></div>';
        var p = pickCode(m.content), txt = stripFences(m.content);
        var out = txt ? '<div class="mk-bub">' + esc(txt) + '</div>' : '';
        if (p) {
            out += '<div class="mk-code"><div class="mk-code-h">' + (p.kind === 'css' ? 'CSS' : p.kind === 'js' ? 'JS' : 'HTML') + ' · ' + p.lines + ' 行 · 完整可运行</div>'
                + '<div class="mk-code-btns"><button data-mk-act="preview" data-i="' + i + '">预览</button><button data-mk-act="save" data-i="' + i + '">保存</button></div></div>'
                + tweakRow(i);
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
    async function send(forced) {
        if (busy) { try { ctl.abort(); } catch (e) { } return; }
        var inp = $('mkInput'), text = (typeof forced === 'string' ? forced : (inp.value || '')).trim();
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
            var tone = a.accent ? ' style="background:linear-gradient(145deg,' + esc(a.accent) + '55,' + esc(a.accent) + ')"' : '';
            return '<div class="mk-work" data-id="' + esc(a.id) + '">'
                + '<span class="mk-work-ic"' + tone + '>' + esc(a.icon || '🧩') + '</span>'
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
        '做一个有手感的小游戏，要有音效、震动和最高分',
        '做一个粉色奶油风的卡片样式，我要拿去美化',
        '做一个深夜电台风格的倒数日小工具',
        '做一个能记录喝水和心情的小工具'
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
            var tw = e.target.closest && e.target.closest('[data-mk-tweak]');
            if (tw) {
                var src = hist[+tw.dataset.mkTweak];
                var t = TWEAKS[+tw.dataset.k];
                if (!src || !t) return;
                send('接着上面那版改：' + t[1] + '。其余功能不要丢，仍然给完整单文件 HTML。');
                return;
            }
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
            if (act === 'preview') openViewer(a.html, a.name, a.id);
            else if (act === 'desk') { addToDesk(a.id); renderWorks(); }
            else if (act === 'folder') addToFolder(a.id);
            else if (act === 'del') {
                uiConfirm('删除「' + a.name + '」？桌面上的图标也会一起移除。').then(function (ok) {
                    if (!ok) return;
                    apps = apps.filter(function (x) { return x.id !== id; }); saveApps();
                    delete kinMem[id]; try { store.removeItem(kinKey(id)); } catch (e) { }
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

    // 启动：等 store（IndexedDB）读完再读作品，否则刷新后作品会丢失
    function boot() {
        loadApps(); loadChat();
        try { renderHome(); } catch (e) { }
        initUI();
    }
    function start() {
        if (window.storeReady && window.storeReady.then) window.storeReady.then(boot, boot);
        else boot();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
