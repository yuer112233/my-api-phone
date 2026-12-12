/* workshop.js —— 桌面 App「工坊」· 小坊
 * 工坊的驻场工程师：使用问题、报错排查、部署配置都能问；
 * 还能动手写小游戏 / APP / 工具，一键装进这台手机（桌面出现图标，点开就能玩）。
 * 也支持直接上传 .html 或 App 包（JSON：name / icon / html）安装。
 * 只读原手机数据；作品存在本机（IndexedDB），不经过任何服务器。
 */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const esc = (s) => escapeHtml(String(s == null ? '' : s));

    const KEY = 'wsApps', CKEY = 'wsChat', INV = 'wsInvite';
    const KIN_LIMIT = 200 * 1024;      // 单个作品存档上限
    const APP_LIMIT = 2 * 1024 * 1024; // 单个作品体积上限
    const CTX_BUDGET = 12000;          // 进度条按「聊天记录占用的上下文」估算

    const ACCENT = '#7a6cf0';

    // ───────── 小坊的人设与本事 ─────────
    const SYS = [
        '你是「小坊」，这台「凛凛机」（网页版小手机）工坊里的驻场工程师。说话像靠谱的同事：先给结论，再给步骤，不客套、不啰嗦。',
        '',
        '【你能做的】',
        '1. 解答使用问题：API 设置、聊天没回复、角色/世界书/记忆、备份与数据、部署。',
        '2. 动手写东西：用户想要小游戏 / 小工具 / 小 APP 时，直接写一个能装进这台手机的单文件应用。',
        '3. 排错：根据用户描述的报错，给出可执行的排查步骤（先查什么、在哪查、看到什么说明什么）。',
        '',
        '【写应用时的硬性规则】',
        '· 每条回复只给一个 ```html 代码块，里面是完整可直接运行的单文件（HTML + CSS + JS 都写在一起）。正文只写两三句中文，说明怎么玩或这次改了什么。',
        '· 不引用任何外部资源：不用 CDN、外链字体、外链图片、外部接口。图形用 emoji、内联 SVG、纯 CSS 或 canvas 画。',
        '· 面向手机竖屏（约 375×700）：点击区域不小于 44px，字号不小于 14px，不要横向滚动，不要只有 hover 才有的交互。',
        '· 不用 alert / confirm / prompt，弹窗自己在页面里做。需要存档用 window.Kin。',
        '· 需要服务器、API Key 的功能不做。',
        '',
        '【App 包结构（进阶）】',
        '如果用户要求做正式一点的应用，可以生成 manifest.json + index.html 的结构：',
        '· manifest.json：{ "name": "应用名", "icon": "🎮", "entry": "index.html", "version": "1.0.0", "description": "一句话介绍" }',
        '· index.html：完整单文件，同目录可以有 style.css / script.js / assets/ 里的图片（用相对路径引用）',
        '· 用户上传 .zip 包时，我会自动把 css/js/图片内联成 data URI 拼成单文件安装',
        '· 用户也可以导出已安装的作品为 zip（带 manifest.json），方便分享给别人',
        '',
        '【可用能力 window.Kin】（全部返回 Promise，拿不到时不要崩）',
        '· Kin.store.get/set/del/keys/getJson/setJson：按应用隔离的本地存档（关掉再开还在）。',
        '· Kin.haptic(毫秒) 震动 / Kin.toast(文字) 提示 / Kin.title(文字) 改标题 / Kin.confetti(数量) 撒彩纸。',
        '· Kin.sfx("click"|"pop"|"coin"|"win"|"lose") 音效，Kin.beep(频率,时长,波形) 发声。',
        '· Kin.accent("#色值") 给作品定主色，Kin.env() 取屏幕尺寸。',
        '· Kin.char() 当前邀请的角色（可能为 null），Kin.ask("一句话") 让 TA 回一句，Kin.played({title,detail}) 记下一起玩过什么。',
        '· Kin.act({scene:"当前局面", options:["可选行动A","可选行动B"]}) 让 TA 以玩家身份参与游戏：TA 会结合自己的人设做出这一轮行动，返回 {say:"TA说的台词", action:"TA的行动"}。一旦有角色在场，凡是能互动的游戏（对战、协作、接龙、猜谜、养成……）每回合都要用 act 让 TA 真的下场玩，而不是只让 TA 旁观点评。',
        '好的作品应当真的用上一两样：点按 Kin.haptic + Kin.sfx，成绩用 Kin.store，赢了 Kin.confetti。',
        '',
        '【这台手机的常识（用户问到时照着说）】',
        '· API 在「设置 → API 与模型」：地址要填到 …/chat/completions（可只填 https://api.deepseek.com 自动补全），Key 只会有英文数字符号；可点「获取模型列表」选模型。',
        '· 聊天没回复的排查顺序：① 设置里点「测试连接」；② 看报错码（401 Key 不对 / 404 地址或模型名不对 / 429 额度或频率 / 400 记录太长，把「回复最大 token」调小）；③ 换 WiFi/流量，关掉代理或浏览器拦截；④ 聊天记录太长就新开对话。',
        '· 数据都存在本机浏览器的 IndexedDB（库名 xsj-store）与 localStorage 里，不上传服务器；「设置 → 备份」可以导出/还原 JSON，换设备或清缓存前先备份。',
        '· 部署：把整个目录当静态站传到 Netlify / Vercel / Cloudflare Pages，构建命令留空，发布目录填根目录；它是纯前端，不需要后端。',
        '· 桌面上的图标可以长按拖动；把一个图标叠到另一个上会合成文件夹。',
        '· 「小卷」负责角色、世界书、桌面美化；你负责工程与造应用。用户问创作角色的事，可以让他去找小卷。',
        '· 这台手机是网页应用，装不了真正的安卓 APK。想要某个 App 的功能，就把它写成网页版装上。',
        '',
        '【语气】简洁、有温度，可以偶尔开个小玩笑，但不要卖萌刷屏。'
    ].join('\n');

    // ───────── 状态 ─────────
    let apps = [], hist = [], busy = false, ctl = null, binded = false, showWorks = false;

    // ───────── 作品存储 / 桌面注册 ─────────
    function loadApps() {
        try {
            const a = JSON.parse(store.getItem(KEY) || '[]');
            apps = Array.isArray(a) ? a.filter(x => x && x.id && x.html) : [];
        } catch (e) { apps = []; }
    }
    function saveApps() { try { store.setItem(KEY, JSON.stringify(apps)); } catch (e) { note('保存失败：本机存储可能满了'); } }
    window.MKAPPS = {
        byId: function (id) {
            let a = null;
            apps.forEach(x => { if (x.id === id) a = x; });
            if (!a) return null;
            return {
                id: a.id, name: a.name, cls: 'mk-icon', face: a.icon || '🧩', emoji: a.icon || '🧩', _mk: true,
                go: function () { openViewer(a.html, a.name, a.id); }
            };
        },
        list: function () { return apps.slice(); },
        install: function (html, name, icon) { return installApp({ name: name, icon: icon, html: html }); },
        open: function (id) { const a = window.MKAPPS.byId(id); if (a) a.go(); }
    };

    // ───────── 代码块解析 ─────────
    function pickCode(text) {
        const src = String(text || ''), blocks = [], re = /```([a-zA-Z0-9+#-]*)[^\n]*\n([\s\S]*?)```/g;
        let m;
        while ((m = re.exec(src))) blocks.push({ lang: (m[1] || '').toLowerCase(), code: m[2].replace(/\s+$/, '') });
        let pick = null, kind = 'html';
        blocks.forEach(b => { if (!pick && (b.lang === 'html' || b.lang === 'htm')) pick = b; });
        if (!pick) blocks.forEach(b => { if (!pick && b.lang === 'css') { pick = b; kind = 'css'; } });
        if (!pick) blocks.forEach(b => { if (!pick && (b.lang === 'js' || b.lang === 'javascript')) { pick = b; kind = 'js'; } });
        if (!pick && blocks.length) { pick = blocks[0]; kind = /<html|<!doctype|<body/i.test(pick.code) ? 'html' : 'code'; }
        if (!pick) {
            if (/<html|<!doctype/i.test(src)) { pick = { code: src }; kind = 'html'; }
            else return null;
        }
        const code = String(pick.code).trim();
        if (!code) return null;
        let html = code;
        if (kind === 'css') html = cssDemo(code);
        else if (kind === 'js') html = jsDemo(code);
        else if (!/<html[\s>]|<!doctype/i.test(code)) html = wrapFrag(code);
        return { kind: kind, code: code, html: html, lines: code.split('\n').length };
    }
    function baseDoc(head, body) {
        return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
            + '<style>html,body{margin:0;padding:0}body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;background:#fdf7f9;color:#3a2a32;padding:18px;-webkit-text-size-adjust:100%}</style>'
            + head + '</head><body>' + body + '</body></html>';
    }
    function wrapFrag(code) { return baseDoc('', code); }
    function cssDemo(css) {
        return baseDoc('<style>' + css + '</style>',
            '<div class="card"><h2>示例卡片</h2><p>这是用来预览这段样式的小样张，搬到你的页面里就能用。</p>'
            + '<button class="btn">一个按钮</button></div>'
            + '<p style="font-size:12px;opacity:.55;margin-top:22px">※ 预览只展示 CSS 本身的效果。</p>');
    }
    function jsDemo(js) {
        return baseDoc('<style>body{padding:18px;font-size:15px;line-height:1.7}</style><div id="app"></div>',
            '<scr' + 'ipt>' + js + '</scr' + 'ipt>');
    }

    // ───────── 沙盒 SDK：window.Kin（postMessage 桥）─────────
    const KIN_JS = [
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
        'var SFX={click:[820,.05,"triangle"],pop:[520,.1,"sine"],coin:[1180,.07,"square"]};',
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
        'act:function(o){return sendT("kact",o||{},60000)},',
        'remember:function(t,o){o=o||{};return sendT("kremember",{t:String(t==null?"":t),room:o.room||"bedroom",importance:o.importance||6},20000)},',
        'played:function(o){return sendT("kplayed",o||{},20000)},',
        'on:function(evt,fn){(handlers[evt]=handlers[evt]||[]).push(fn)},',
        'beep:note,',
        'sfx:function(n){if(n==="win"){note(523,.14,"sine",0);note(784,.14,"sine",.12);note(1046,.24,"sine",.24)}',
        'else if(n==="lose"){note(392,.16,"sine",0);note(262,.3,"sine",.14)}',
        'else{var s=SFX[n]||SFX.click;note(s[0],s[1],s[2]||"sine")}}};',
        '})();'
    ].join('');

    function kinTag(id) {
        return '<scr' + 'ipt data-mk="kin">' + KIN_JS.replace('__MKID__', String(id || 'preview').replace(/["\\<>]/g, '')) + '</scr' + 'ipt>';
    }
    // 预览时补上 viewport + Kin 桥；sandbox 无同源，localStorage 会抛错，垫一个内存版本
    function prep(html, id) {
        const s = String(html || '').replace(new RegExp('<scr' + 'ipt data-mk="kin">[\\s\\S]*?</scr' + 'ipt>', 'gi'), '');
        const vp = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' + kinTag(id);
        const sh = '<scr' + 'ipt>(function(){try{window.localStorage.setItem("__mk","1");window.localStorage.removeItem("__mk");return}catch(e){}'
            + 'var m={},L={getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[String(k)]=String(v)},removeItem:function(k){delete m[String(k)]},clear:function(){m={}},key:function(i){var a=Object.keys(m);return i>=0&&i<a.length?a[i]:null}};'
            + 'try{Object.defineProperty(L,"length",{get:function(){return Object.keys(m).length}})}catch(e){}'
            + 'try{Object.defineProperty(window,"localStorage",{configurable:true,get:function(){return L}})}catch(e){}'
            + 'try{Object.defineProperty(window,"sessionStorage",{configurable:true,get:function(){return L}})}catch(e){}})();</scr' + 'ipt>';
        if (/<head[^>]*>/i.test(s)) return s.replace(/<head[^>]*>/i, m => m + vp + sh);
        if (/<html[^>]*>/i.test(s)) return s.replace(/<html[^>]*>/i, m => m + '<head>' + vp + sh + '</head>');
        return '<!DOCTYPE html><html><head>' + vp + sh + '</head><body>' + s + '</body></html>';
    }

    // ───────── 预览层 ─────────
    let vFrom = '', backArmed = false, vAppId = 'preview';
    function isViewerOpen() { const v = $('mkViewer'); return !!v && !v.classList.contains('hidden'); }
    function findApp(id) { let a = null; apps.forEach(x => { if (x.id === id) a = x; }); return a; }
    function openViewer(html, title, appId) {
        try {
            let v = $('mkViewer');
            if (!v) {
                v = document.createElement('div'); v.id = 'mkViewer'; v.className = 'mk-viewer hidden';
                v.innerHTML = '<div class="mk-vbar"><button type="button" id="mkVBack">‹ 返回</button><span id="mkVTitle"></span><b class="mk-vsp"></b>'
                    + '<button type="button" id="mkVChar">邀请角色</button></div>'
                    + '<iframe id="mkVFrame" sandbox="allow-scripts allow-forms allow-modals allow-popups" referrerpolicy="no-referrer"></iframe>'
                    + '<div id="mkVLayer" class="mk-vlayer hidden"></div>';
                (document.querySelector('.phone') || document.body).appendChild(v);
                $('mkVBack').onclick = viewerBack;
                $('mkVChar').onclick = () => { pickChar().then(c => { updateVBar(); if (c) vLayerSay(); }); };
            }
            const d = $('desktop');
            vFrom = (d && d.classList.contains('hidden')) ? 'workshop' : 'desk';
            vAppId = appId || 'preview';
            const rec = findApp(vAppId);
            $('mkVTitle').textContent = title || '预览';
            const ac = (rec && rec.accent) || '';
            if (ac) v.style.setProperty('--mk-accent', ac); else v.style.removeProperty('--mk-accent');
            $('mkVFrame').srcdoc = prep(html, vAppId);
            v.classList.remove('hidden');
            updateVBar();
            backArmed = true;
            try { history.pushState({ mkV: 1 }, ''); } catch (e) { backArmed = false; }
        } catch (e) { notice('预览出错：' + ((e && e.message) || e)); }
    }
    function closeViewer() {
        const v = $('mkViewer'); if (!v) return;
        v.classList.add('hidden');
        const f = $('mkVFrame'); if (f) f.srcdoc = '';
    }
    function viewerBack() {
        if (!backArmed) { closeViewer(); return; }
        backArmed = false;
        try { history.back(); } catch (e) { closeViewer(); return; }
        setTimeout(() => { if (isViewerOpen()) closeViewer(); }, 300);
    }
    window.addEventListener('popstate', () => {
        if (!isViewerOpen()) return;
        backArmed = false; closeViewer();
        if (vFrom === 'workshop') {
            const a = $('workshopApp');
            if (a && a.classList.contains('hidden')) { try { openApp('workshop', true); } catch (e) { } }
        }
    });

    // ───────── Kin 桥（父层）─────────
    const kinMem = {};
    const kinKey = (id) => 'wsdata:' + id;
    function kinObj(id) {
        if (!kinMem[id]) { try { kinMem[id] = JSON.parse(store.getItem(kinKey(id)) || '{}') || {}; } catch (e) { kinMem[id] = {}; } }
        return kinMem[id];
    }
    function kinFlush(id) {
        if (JSON.stringify(kinObj(id)).length > KIN_LIMIT) return false;
        try { store.setItem(kinKey(id), JSON.stringify(kinObj(id))); return true; } catch (e) { return false; }
    }
    function toast(t) { notice(t); }
    function notice(t) {
        const host = document.querySelector('.phone') || document.body;
        let el = document.getElementById('mkToast');
        if (!el) { el = document.createElement('div'); el.id = 'mkToast'; el.className = 'mk-toast'; host.appendChild(el); }
        el.textContent = t;
        el.classList.add('on');
        clearTimeout(el._t);
        el._t = setTimeout(() => el.classList.remove('on'), 2100);
    }
    function confetti(n) {
        const host = document.querySelector('.phone') || document.body;
        const box = document.createElement('div'); box.className = 'mk-conf';
        const cols = ['#ffb3c7', '#ffd6a5', '#b8e0d2', '#cdbcff', '#9bd0ff', '#ffe08a'];
        const m = Math.min(70, Math.max(8, +n || 26));
        for (let i = 0; i < m; i++) {
            const s = document.createElement('i');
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
        setTimeout(() => { try { box.remove(); } catch (e) { } }, 2300);
    }
    function kinReply(win, rid, data) { try { win.postMessage({ kin: 2, rid: rid, data: data }, '*'); } catch (e) { } }

    // ───────── 角色连接：和 TA 一起玩 ─────────
    function invitedId() { try { return String(store.getItem(INV) || ''); } catch (e) { return ''; } }
    function invitedChar() {
        let id = invitedId();
        if (!id) { try { id = getActiveCharId() || ''; } catch (e) { id = ''; } }
        if (!id) return null;
        let c = null; try { c = getChar(id); } catch (e) { }
        return c || null;
    }
    function charInfo() {
        const c = invitedChar(); if (!c) return null;
        return { id: c.id, name: c.name || 'TA', invited: !!invitedId() };
    }
    function updateVBar() {
        const b = $('mkVChar'); if (!b) return;
        const c = invitedChar();
        b.textContent = c ? ('👤 ' + (c.name || 'TA')) : '邀请角色';
        vLayerShow();
    }
    function vLayerShow() {
        const v = $('mkVLayer'); if (!v) return;
        const c = invitedChar();
        if (!c) { v.classList.add('hidden'); v.innerHTML = ''; v.dataset.cid = ''; return; }
        v.classList.remove('hidden');
        if (v.dataset.cid === c.id && $('mkVLSay')) return;
        v.dataset.cid = c.id;
        v.innerHTML = '<div class="mk-vl-head"><b>' + esc(c.name || 'TA') + '</b><button type="button" id="mkVLSay">让 TA 行动</button></div>'
            + '<div class="mk-vl-txt" id="mkVLTxt"></div>'
            + '<div class="mk-vl-turn" style="display:flex;gap:6px;margin-top:8px">'
            + '<input id="mkVLIn" type="text" placeholder="描述当前局面，TA 会真的下场玩…" style="flex:1;min-width:0;padding:8px 10px;border:1px solid rgba(138,111,124,.35);border-radius:10px;font-size:14px;background:var(--bg-color,#fff);color:var(--text-color,#3a2a32)">'
            + '<button type="button" id="mkVLGo" style="padding:8px 14px;border:0;border-radius:10px;background:var(--theme-color,#e8a0b8);color:#fff;font-size:14px">出手</button></div>';
        $('mkVLSay').onclick = () => vLayerTurn('');
        $('mkVLGo').onclick = () => {
            const inp = $('mkVLIn'), t = (inp && inp.value || '').trim();
            if (!t) { if (inp) inp.placeholder = '先写一句当前局面（例如：轮到 TA 出牌，桌面还有 3 张）'; return; }
            if (inp) inp.value = '';
            vLayerTurn(t);
        };
        $('mkVLIn').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); const b = $('mkVLGo'); if (b) b.onclick(); } };
    }
    function vLayerTurn(sceneText) {
        const c = invitedChar(); if (!c) return;
        const txt = $('mkVLTxt'), b = $('mkVLSay');
        const title = (($('mkVTitle') && $('mkVTitle').textContent) || '这个小应用').trim();
        if (txt) txt.textContent = 'TA 正在想…';
        if (b) b.disabled = true;
        appAct({ title: title, scene: sceneText || '游戏刚开始或进行中，轮到你出手了，展示一下你的风格。' })
            .then(r => {
                if (txt) {
                    const say = r && r.say ? r.say : '';
                    const act = r && r.action ? '（' + r.action + '）' : '';
                    const s = (say + ' ' + act).trim();
                    txt.textContent = s || '……';
                }
                if (r && (r.say || r.action)) {
                    appRemember({ t: '我们一起玩「' + title + '」。局面：' + (sceneText || '开局') + '；' + (c.name || 'TA') + '说：' + (r.say || '') + '；行动：' + (r.action || '') });
                }
            })
            .catch(() => { if (txt) txt.textContent = '这次没反应，再试一次？'; })
            .then(() => { if (b) b.disabled = false; });
    }
    function pickChar() {
        return new Promise(res => {
            let cs = []; try { cs = getChars(); } catch (e) { }
            if (!cs.length) { notice('还没有角色，先去通讯录建一个'); res(null); return; }
            let done = false;
            stageOpen('邀请谁一起玩', b => {
                b.innerHTML = '<div class="stg-sub">选一个角色。之后作品能问 TA 想法，TA 也会记住你们一起做了什么</div>'
                    + '<div class="cell-group">' + cs.map((c, i) => '<div class="cell-item" style="cursor:pointer" data-ci="' + i + '"><span>' + esc(c.name || '角色') + '</span><span class="cell-arrow">›</span></div>').join('') + '</div>';
                b.querySelectorAll('[data-ci]').forEach(el => {
                    el.onclick = () => {
                        const c = cs[+el.dataset.ci]; if (!c) return;
                        done = true;
                        try { store.setItem(INV, c.id); } catch (e) { }
                        stageClose(); res(c);
                    };
                });
            }, () => { if (!done) res(null); });
        });
    }
    function appAct(arg) {
        const c = invitedChar(); if (!c) return Promise.resolve(null);
        const title = String((arg && arg.title) || (($('mkVTitle') && $('mkVTitle').textContent) || '')).slice(0, 40);
        const scene = String((arg && arg.scene) || '').slice(0, 1500);
        const opts = Array.isArray(arg && arg.options) ? arg.options.filter(x => x).map(x => String(x).slice(0, 120)).slice(0, 6) : [];
        if (!scene) return Promise.resolve(null);
        const prompt = '我们正在玩「' + title + '」。你是这场游戏里的玩家之一（不是旁观者），请以你的性格真的下场参与。\n'
            + '当前局面：' + scene + '\n'
            + (opts.length ? '可选行动：\n' + opts.map((o, i) => (i + 1) + '. ' + o).join('\n') + '\n' : '')
            + '请严格输出 JSON（不要多余文字）：{"say":"你这一轮说的一句话，符合你的人设，30字以内","action":"你这一轮做出的行动，20字以内"}';
        return callPersona(c.id, prompt, 0.95)
            .then(t => {
                const m = /\{[\s\S]*\}/.exec(String(t || ''));
                if (!m) return { say: String(t || '').trim().slice(0, 60), action: '' };
                try {
                    const j = JSON.parse(m[0]);
                    return { say: String(j.say || '').slice(0, 80), action: String(j.action || '').slice(0, 50) };
                } catch (e) { return { say: '', action: '' }; }
            })
            .catch(() => null);
    }
    function appAsk(arg) {
        const c = invitedChar(); if (!c) return Promise.resolve('');
        const text = String((arg && arg.t) || '').slice(0, 2000);
        if (!text) return Promise.resolve('');
        const temp = (arg && typeof arg.temp === 'number') ? arg.temp : 1.0;
        return callPersona(c.id, text, temp).then(t => String(t || '')).catch(() => '');
    }
    function appRemember(arg) {
        const c = invitedChar(); if (!c) return Promise.resolve(false);
        const text = String((arg && arg.t) || '').slice(0, 400);
        const MP = window.MemPalace;
        if (!text || !MP || !MP.remember) return Promise.resolve(false);
        return MP.remember(c.id, text, {
            room: (arg && arg.room) || 'bedroom', importance: (arg && +arg.importance) || 6,
            tags: ['一起玩'], mood: 'happy', src: 'game'
        }).then(n => !!n);
    }
    function appPlayed(arg) {
        const c = invitedChar(); if (!c) return Promise.resolve(false);
        const title = String((arg && arg.title) || '').slice(0, 40) || '一个小应用';
        const detail = String((arg && arg.detail) || '').slice(0, 200);
        const text = '今天我和 TA 一起玩了「' + title + '」' + (detail ? '：' + detail : '') + '。';
        const MP = window.MemPalace;
        if (!MP || !MP.remember) return Promise.resolve(false);
        return MP.remember(c.id, text, {
            room: (arg && arg.room) || 'bedroom', importance: (arg && +arg.importance) || 7,
            tags: ['一起玩', title], mood: 'happy', src: 'game'
        }).then(n => !!n);
    }
    window.addEventListener('message', (e) => {
        const d = e.data; if (!d || d.kin !== 1) return;
        const f = $('mkVFrame'); if (!f || e.source !== f.contentWindow) return;
        const id = String(d.id || 'preview'), rid = d.rid, cmd = d.cmd, a = d.arg, win = e.source;
        const o = kinObj(id);
        let out = null;
        if (cmd === 'kchar') { kinReply(win, rid, charInfo()); return; }
        if (cmd === 'kinvite') { pickChar().then(() => { updateVBar(); kinReply(win, rid, charInfo()); }); return; }
        if (cmd === 'kask') { appAsk(a).then(t => kinReply(win, rid, t)); return; }
        if (cmd === 'kact') { appAct(a).then(t => kinReply(win, rid, t)); return; }
        if (cmd === 'kremember') { appRemember(a).then(ok => kinReply(win, rid, ok)); return; }
        if (cmd === 'kplayed') { appPlayed(a).then(ok => kinReply(win, rid, ok)); return; }
        if (cmd === 'sget') out = Object.prototype.hasOwnProperty.call(o, String(a)) ? String(o[String(a)]) : null;
        else if (cmd === 'sset') { o[String(a.k)] = String(a.v); out = kinFlush(id); }
        else if (cmd === 'sdel') { delete o[String(a)]; kinFlush(id); out = true; }
        else if (cmd === 'skeys') out = Object.keys(o);
        else if (cmd === 'stit') { const t = $('mkVTitle'); if (t) t.textContent = String(a).slice(0, 24) || '预览'; out = true; }
        else if (cmd === 'stoast') { toast(String(a).slice(0, 60)); out = true; }
        else if (cmd === 'sclose') { setTimeout(viewerBack, 60); out = true; }
        else if (cmd === 'sconf') { confetti(a); out = true; }
        else if (cmd === 'shaptic') { try { if (navigator.vibrate) navigator.vibrate(Math.min(120, +a || 20)); } catch (x) { } out = true; }
        else if (cmd === 'sshare') {
            const txt = String(a || '');
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt); toast('已复制'); }
                else if (navigator.share) navigator.share({ text: txt });
                else toast('复制失败');
            } catch (x) { }
            out = true;
        }
        else if (cmd === 'saccent') {
            const c = String(a || ''), rec = findApp(id);
            if (/^#[0-9a-f]{3,8}$/i.test(c) && rec) {
                rec.accent = c; saveApps();
                const vw = $('mkViewer'); if (vw) vw.style.setProperty('--mk-accent', c);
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

    // ───────── 聊天记录 ─────────
    function loadChat() {
        try { hist = JSON.parse(store.getItem(CKEY) || '[]'); } catch (e) { hist = []; }
        if (!Array.isArray(hist)) hist = [];
        hist = hist.filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string');
    }
    function saveChat() { try { store.setItem(CKEY, JSON.stringify(hist.slice(-40))); } catch (e) { } }

    function stripFences(t) { return String(t || '').replace(/```[\s\S]*?```/g, '').trim(); }
    function md(t) {
        let s = esc(t)
            .replace(/`([^`\n]+)`/g, '<code>$1</code>')
            .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
            .replace(/^#{3,}\s*(.+)$/gm, '<b class="ws-h3">$1</b>')
            .replace(/^#{1,2}\s*(.+)$/gm, '<b class="ws-h2">$1</b>')
            .replace(/^\s*[-·]\s+(.+)$/gm, '<span class="ws-li">· $1</span>');
        return s.replace(/\n/g, '<br>');
    }

    const TWEAKS = [
        ['更花哨', '再花哨一点：加更明显的动效、光影、渐变和细节，但要好看不杂乱，别把布局搞崩'],
        ['更简洁', '更简洁一点：去掉多余装饰，留白更舒服，信息更聚焦'],
        ['换配色', '换一套完全不同气质的配色（比如深夜胶片 / 莫兰迪 / 赛博霓虹），结构不用大改'],
        ['加手感', '加上点按的音效和震动反馈（Kin.sfx + Kin.haptic），关键操作要有明确手感'],
        ['加存档', '加上本地存档和成绩记录（Kin.store），最好带排行榜或历史最好成绩'],
        ['加彩蛋', '加一个不容易发现的隐藏彩蛋，触发时撒彩纸（Kin.confetti）并提示']
    ];
    function tweakRow(i) {
        return '<div class="mk-tweaks">' + TWEAKS.map((t, k) => '<button type="button" data-mk-tweak="' + i + '" data-k="' + k + '">' + esc(t[0]) + '</button>').join('') + '</div>';
    }
    function msgHtml(m, i) {
        if (m.role === 'user') return '<div class="ws-msg me"><div class="ws-bub">' + esc(m.content) + '</div></div>';
        const p = pickCode(m.content), txt = stripFences(m.content);
        let out = txt ? '<div class="ws-bub">' + md(txt) + '</div>' : '';
        if (p) {
            out += '<div class="ws-code"><div class="ws-code-h"><b>' + (p.kind === 'css' ? 'CSS' : p.kind === 'js' ? 'JS' : 'HTML') + '</b><span>' + p.lines + ' 行 · 完整可运行</span></div>'
                + '<div class="ws-code-btns"><button data-mk-act="install" data-i="' + i + '" class="pri">安装到桌面</button><button data-mk-act="preview" data-i="' + i + '">先试玩</button></div></div>'
                + tweakRow(i);
        } else if (!txt) out = '<div class="ws-bub">（这次没有内容，换个说法再问我一次）</div>';
        return '<div class="ws-msg"><span class="ws-av">' + WS_BADGE + '</span><div class="ws-col">' + out + '</div></div>';
    }
    const WS_BADGE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z"/></svg>';

    const SUGGESTIONS = [
        '怎么添加我的 API？',
        '聊天没有回复怎么排查？',
        '怎么部署到 Netlify / Vercel？',
        '数据存在哪里，怎么备份？',
        '帮我写个小游戏装到本机'
    ];
    function welcomeHtml() {
        return '<div class="ws-welcome">'
            + '<div class="ws-badge">' + WS_BADGE + '</div>'
            + '<div class="ws-title">有什么问题？</div>'
            + '<div class="ws-sub">我是小坊，工坊的驻场工程师。使用问题、报错排查、部署配置，都可以问我。<br>'
            + '我还能动手：写小游戏 / APP / 剧场直接装进本机试玩；也可以把你下载的网页小应用装到桌面。<br>'
            + '想创作角色、世界书或美化桌面，找桌面上的小卷更合适。</div>'
            + (!API_KEY ? '<div class="ws-warn">还没有可用的 API：请先到「设置 → API 与模型」添加。</div>' : '')
            + '<div class="ws-sugs">' + SUGGESTIONS.map((t, i) => '<button type="button" data-sug="' + i + '">' + esc(t) + '</button>').join('') + '</div>'
            + '<div class="ws-foot">＋ 可以上传 .html、带 index.html 的 .zip，或 App 包（JSON：name / icon / html），我会直接装到桌面。</div>'
            + '</div>';
    }
    function renderChat() {
        const box = $('wsBody'); if (!box) return;
        box.innerHTML = hist.length
            ? '<div class="ws-msgs">' + hist.map(msgHtml).join('') + '</div>'
            : welcomeHtml();
        box.scrollTop = box.scrollHeight;
        updProg();
        bindMsg(box);
    }
    function scrollBottom() { const b = $('wsBody'); if (b) b.scrollTop = b.scrollHeight; }
    function updProg() {
        const bar = $('wsProgBar'), txt = $('wsProgTxt'); if (!bar || !txt) return;
        let n = 0; hist.forEach(m => n += String(m.content || '').length);
        const p = Math.min(99, Math.round(n / CTX_BUDGET * 100));
        bar.style.width = Math.max(1, p) + '%';
        txt.textContent = p + '%';
    }

    // ───────── 交给 AI ─────────
    async function askAI(list, onDelta, signal) {
        const messages = [{ role: 'system', content: SYS }]
            .concat(list.slice(-10).map(m => ({ role: m.role, content: String(m.content).slice(0, 8000) })));
        const body = { model: API_MODEL, messages: messages, stream: true, temperature: 0.6 };
        const r = await apiFetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + API_KEY },
            body: JSON.stringify(body), signal: signal
        });
        if (!r.ok) throw await apiFail(r, '回答');
        if (!r.body || !r.body.getReader) {
            const d0 = await apiJson(r), t0 = replyTextOf(d0);
            if (!t0) throw new Error('模型没有返回内容');
            return t0;
        }
        const reader = r.body.getReader(), dec = new TextDecoder();
        let buf = '', raw = '', full = '', srvErr = '';
        for (; ;) {
            const rr = await reader.read(); if (rr.done) break;
            const chunk = dec.decode(rr.value, { stream: true }); buf += chunk; raw += chunk;
            let idx;
            while ((idx = buf.indexOf('\n')) >= 0) {
                const line = buf.slice(0, idx).trim(); buf = buf.slice(idx + 1);
                if (line.indexOf('data:') !== 0) continue;
                const payload = line.slice(5).trim(); if (!payload || payload === '[DONE]') continue;
                try {
                    const j = JSON.parse(payload);
                    if (j && j.error && !srvErr) srvErr = typeof j.error === 'string' ? j.error : (j.error.message || JSON.stringify(j.error));
                    const delta = contentText(j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content);
                    if (delta) { full += delta; if (onDelta) onDelta(full); }
                } catch (e) { }
            }
        }
        if (!full) {
            try {
                const j2 = JSON.parse(raw), t2 = replyTextOf(j2);
                if (t2) full = t2;
                else if (j2 && j2.error) srvErr = srvErr || (typeof j2.error === 'string' ? j2.error : (j2.error.message || JSON.stringify(j2.error)));
            } catch (e) { }
        }
        if (!full && srvErr) throw new Error(String(srvErr).replace(/\s+/g, ' ').slice(0, 160));
        if (!full) throw new Error('模型这次没有返回内容，换个说法或用「新对话」再试');
        return full;
    }

    // ───────── 发送 ─────────
    function setBusy(on) {
        const b = $('wsSend'); if (!b) return;
        b.classList.toggle('stop', !!on);
        b.innerHTML = on ? '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>'
            : '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
        b.setAttribute('aria-label', on ? '停止' : '发送');
    }
    function autoGrow(el) { el.style.height = 'auto'; el.style.height = Math.min(110, el.scrollHeight) + 'px'; }
    function typingBubble() {
        const box = $('wsBody'); if (!box) return null;
        const d = document.createElement('div'); d.className = 'ws-msg';
        d.innerHTML = '<span class="ws-av">' + WS_BADGE + '</span><div class="ws-col"><div class="ws-bub"><span class="mk-typing"><i></i><i></i><i></i></span><span class="ws-tip"></span></div></div>';
        box.appendChild(d); box.scrollTop = box.scrollHeight;
        return d;
    }
    async function send(forced) {
        if (busy) { try { ctl.abort(); } catch (e) { } return; }
        const inp = $('wsInput'), text = (typeof forced === 'string' ? forced : (inp.value || '')).trim();
        if (!text) return;
        if (!API_KEY) { notice('先在「设置 → API 与模型」填好 Key，小坊才能干活'); return; }
        if (showWorks) toggleWorks(false);
        inp.value = ''; autoGrow(inp);
        hist.push({ role: 'user', content: text }); renderChat(); saveChat();
        busy = true; setBusy(true);
        const tb = typingBubble(); ctl = new AbortController();
        const tip = tb && tb.querySelector('.ws-tip');
        let last = 0, full = '';
        try {
            full = await askAI(hist, t => {
                const n = Date.now();
                if (tip && n - last > 400) { last = n; tip.textContent = '正在想 · ' + t.length + ' 字'; }
            }, ctl.signal);
        } catch (e) {
            if (tb) tb.remove();
            busy = false; setBusy(false);
            if (e && e.name === 'AbortError') { notice('已停止生成'); return; }
            notice('出错了：' + ((e && e.message) || e));
            return;
        }
        if (tb) tb.remove();
        hist.push({ role: 'assistant', content: full }); saveChat(); renderChat();
        busy = false; setBusy(false);
    }

    // ───────── 装 App ─────────
    function guessName(code, fallback) {
        const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(code || ''));
        let n = m ? m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '';
        if (!n) n = String(fallback || '').replace(/\.[a-z0-9]+$/i, '').trim();
        return (n || '我的小应用').slice(0, 10);
    }
    function guessIcon(code, name) {
        const s = String(name || '') + ' ' + String(code || '').slice(0, 4000);
        const map = [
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
        for (let i = 0; i < map.length; i++) {
            try { if (new RegExp(map[i][0], 'i').test(s)) return map[i][1]; } catch (e) { }
        }
        return '🧩';
    }
    function addToDesk(id) {
        const h = getHome();
        if (h.items.some(x => x.t === 'a' && x.id === id)) return false;
        h.items.push({ t: 'a', id: id, page: window.homePage || 0 });
        saveHome(h); try { renderHome(); } catch (e) { }
        return true;
    }
    function installApp(def) {
        const html = String((def && def.html) || '');
        if (!html.trim()) return null;
        if (html.length > APP_LIMIT) { notice('这个应用太大了（超过 2 MB），先精简一下'); return null; }
        const name = String(def.name || '').trim().slice(0, 10) || guessName(html);
        const icon = String(def.icon || '').trim().slice(0, 4) || guessIcon(html, name);
        const id = 'ws' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
        apps.push({ id: id, name: name, icon: icon, html: html, ts: Date.now(), accent: def.accent || '' });
        saveApps();
        const onDesk = addToDesk(id);
        if (showWorks) renderWorks();
        return { id: id, name: name, onDesk: onDesk };
    }

    // 从聊天里的代码块安装
    function installFromMsg(i) {
        const m = hist[i]; if (!m) return;
        const p = pickCode(m.content); if (!p) return;
        const r = installApp({ name: guessName(p.code), icon: guessIcon(p.code, guessName(p.code)), html: p.html });
        if (!r) return;
        notice('「' + r.name + '」已装到桌面');
        appendSys('已把「' + r.name + '」装到这台手机的桌面，回桌面就能看到图标。点「试玩」可以马上打开。', r.id);
    }
    // 系统提示条：直接插进对话（不经过 AI）
    function appendSys(text, appId) {
        const box = $('wsBody'); if (!box) return;
        const d = document.createElement('div'); d.className = 'ws-msg';
        d.innerHTML = '<span class="ws-av">' + WS_BADGE + '</span><div class="ws-col"><div class="ws-bub">' + esc(text) + '</div>'
            + (appId ? '<div class="ws-code-btns" style="max-width:220px;margin-top:6px"><button type="button" class="pri" data-open-app="' + esc(appId) + '">打开看看</button></div>' : '')
            + '</div>';
        box.appendChild(d);
        box.scrollTop = box.scrollHeight;
        const b = d.querySelector('[data-open-app]');
        if (b) b.onclick = () => { const a = findApp(b.dataset.openApp); if (a) openViewer(a.html, a.name, a.id); };
    }

    // ───────── 上传安装包 ─────────
    function readFile(f) {
        return new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(String(r.result || ''));
            r.onerror = () => rej(r.error || new Error('读取失败'));
            r.readAsText(f);
        });
    }
    function readBuf(f) {
        return new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(r.result);
            r.onerror = () => rej(r.error || new Error('读取失败'));
            r.readAsArrayBuffer(f);
        });
    }
    const b64 = (u8) => {
        let s = '';
        for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
        return btoa(s);
    };
    const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    function inflateRaw(u8, method) {
        if (method === 0) return Promise.resolve(u8);
        if (method !== 8) return Promise.reject(new Error('用了不支持的压缩方式'));
        if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('这个浏览器不支持解压 zip，请直接传 index.html'));
        const st = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(st).arrayBuffer().then(b => new Uint8Array(b));
    }
    // 读 zip（只取中央目录里的文件；不依赖任何外部库）
    async function unzip(buf) {
        const u8 = new Uint8Array(buf), dv = new DataView(buf);
        let eocd = -1;
        for (let i = u8.length - 22; i >= 0 && i >= u8.length - 65558; i--) {
            if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
        }
        if (eocd < 0) throw new Error('不是正常的 zip 包');
        const total = dv.getUint16(eocd + 10, true), cdOff = dv.getUint32(eocd + 16, true);
        const out = {};
        let p = cdOff;
        for (let k = 0; k < total; k++) {
            if (dv.getUint32(p, true) !== 0x02014b50) break;
            const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
            const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
            const lho = dv.getUint32(p + 42, true);
            const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
            p += 46 + nlen + elen + clen;
            if (/\/$/.test(name)) continue;
            const lnl = dv.getUint16(lho + 26, true), lel = dv.getUint16(lho + 28, true);
            const start = lho + 30 + lnl + lel;
            out[name] = await inflateRaw(u8.subarray(start, start + csize), method);
        }
        return out;
    }
    const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2' };
    // 把 zip 包（index.html + manifest.json + 同目录的 css/js/图片）拼成一个单文件应用
    async function packFromZip(buf) {
        const files = await unzip(buf), names = Object.keys(files), dec = new TextDecoder();
        let man = null;
        const mf = names.filter(n => /(^|\/)manifest\.json$/i.test(n))[0];
        if (mf) { try { man = JSON.parse(dec.decode(files[mf])); } catch (e) { } }
        const dir = mf ? mf.replace(/manifest\.json$/i, '') : '';
        const want = dir + ((man && (man.entry || man.index || man.main)) || 'index.html');
        const entry = names.filter(n => n === want)[0]
            || names.filter(n => /(^|\/)index\.html?$/i.test(n))[0]
            || names.filter(n => /\.html?$/i.test(n))[0];
        if (!entry) throw new Error('包里没有 index.html');
        let html = dec.decode(files[entry]);
        const base = entry.replace(/[^/]*$/, '');
        names.forEach(n => {
            if (n === entry) return;
            const rel = n.slice(base.length);
            if (!rel || rel.indexOf('..') === 0) return;
            const b = files[n], r = escRe(rel);
            if (/\.css$/i.test(n)) html = html.replace(new RegExp('href=["\']' + r + '["\']', 'gi'), () => 'href="data:text/css;base64,' + b64(b) + '"');
            else if (/\.m?js$/i.test(n)) html = html.replace(new RegExp('src=["\']' + r + '["\']', 'gi'), () => 'src="data:text/javascript;base64,' + b64(b) + '"');
            else {
                const ext = (n.split('.').pop() || '').toLowerCase();
                if (MIME[ext]) html = html.split(rel).join('data:' + MIME[ext] + ';base64,' + b64(b));
            }
        });
        const ic = man && typeof man.icon === 'string' && man.icon.length <= 4 && !/[./]/.test(man.icon) ? man.icon : '';
        return { name: (man && man.name) || guessName(html), icon: ic, html: html };
    }

    async function handleFiles(files) {
        const list = Array.prototype.slice.call(files || []);
        if (!list.length) return;
        const done = [], bad = [];
        for (const f of list) {
            const nm = f.name || '';
            if (/\.(apk|aab|xapk|ipa|exe|dmg|rar|7z)$/i.test(nm)) { bad.push(nm + '（这是原生安装包，网页手机跑不了）'); continue; }
            if (/\.zip$/i.test(nm)) {
                try {
                    const def = await packFromZip(await readBuf(f));
                    const r = installApp(def);
                    if (r) done.push(r); else bad.push(nm + '（里面没有可用的页面）');
                } catch (e) { bad.push(nm + '（' + ((e && e.message) || '解包失败') + '）'); }
                continue;
            }
            if (!/\.(html?|json|txt)$/i.test(nm)) { bad.push(nm + '（只认 .html / App 包 .json / .zip）'); continue; }
            let txt = '';
            try { txt = await readFile(f); } catch (e) { bad.push(nm + '（读不出来）'); continue; }
            if (/\.json$/i.test(nm)) {
                let j = null;
                try { j = JSON.parse(txt); } catch (e) { bad.push(nm + '（JSON 格式不对）'); continue; }
                const defs = Array.isArray(j) ? j : (Array.isArray(j && j.apps) ? j.apps : [j]);
                defs.forEach(d => {
                    if (d && d.html) {
                        const r = installApp({ name: d.name, icon: d.icon, html: d.html, accent: d.accent });
                        if (r) done.push(r);
                    }
                });
                continue;
            }
            if (/^\s*(PK|\x7fELF)/.test(txt)) { bad.push(nm + '（这是压缩包/程序，不是网页应用）'); continue; }
            if (!/<html|<!doctype|<body|<div|<script|<style/i.test(txt)) { bad.push(nm + '（里面不像网页应用）'); continue; }
            const r = installApp({ name: guessName(txt, nm), icon: guessIcon(txt, nm), html: txt });
            if (r) done.push(r);
        }
        renderChat();
        if (done.length) {
            confetti(26);
            notice(done.length === 1 ? '已装到桌面' : '已装 ' + done.length + ' 个应用');
            appendSys('收到 ' + done.length + ' 个：' + done.map(d => '「' + d.name + '」').join('、') + '，已经装到桌面了。回桌面就能看到图标；想马上试玩点下面。', done[0].id);
        }
        if (bad.length) appendSys('这些没能装：\n· ' + bad.join('\n· ')
            + '\n\n网页版小手机跑不了真正的 APK。能装的是：单个 .html、App 包 .json（name / icon / html）、或者带 index.html 的 .zip 包。想要那个 App 的功能，也可以直接说「帮我做一个类似 xx 的小工具」，我写一个给你装上。');
        if (!done.length && !bad.length) notice('没有可安装的文件');
    }

    // ───────── 作品列表 ─────────
    function timeAgo(ts) {
        if (!ts) return '';
        const d = Date.now() - (+ts || 0);
        if (d < 60000) return '刚刚';
        if (d < 3600000) return Math.floor(d / 60000) + ' 分钟前';
        if (d < 86400000) return Math.floor(d / 3600000) + ' 小时前';
        const n = Math.floor(d / 86400000);
        return n < 30 ? n + ' 天前' : Math.floor(n / 30) + ' 个月前';
    }
    // 生成 zip 包（manifest.json + index.html）
    function makeZip(files) {
        const enc = new TextEncoder();
        const parts = [], central = [];
        let offset = 0;
        function crc32(u8) {
            let c = ~0;
            const tbl = new Int32Array(256).map((_, n) => {
                let c = n;
                for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
                return c;
            });
            for (let i = 0; i < u8.length; i++) c = tbl[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
            return ~c;
        }
        Object.keys(files).forEach(name => {
            const data = enc.encode(files[name]);
            const nameU8 = enc.encode(name);
            const crc = crc32(data);
            const local = new Uint8Array(30 + nameU8.length + data.length);
            const dv = new DataView(local.buffer);
            dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0, true);
            dv.setUint16(8, 0, true); dv.setUint16(10, 0, true); dv.setUint16(12, 0, true);
            dv.setUint32(14, crc, true); dv.setUint32(18, data.length, true); dv.setUint32(22, data.length, true);
            dv.setUint16(26, nameU8.length, true); dv.setUint16(28, 0, true);
            local.set(nameU8, 30); local.set(data, 30 + nameU8.length);
            parts.push(local);
            const cd = new Uint8Array(46 + nameU8.length);
            const dv2 = new DataView(cd.buffer);
            dv2.setUint32(0, 0x02014b50, true); dv2.setUint16(4, 20, true); dv2.setUint16(6, 20, true);
            dv2.setUint16(8, 0, true); dv2.setUint16(10, 0, true); dv2.setUint16(12, 0, true);
            dv2.setUint16(14, 0, true); dv2.setUint32(16, crc, true); dv2.setUint32(20, data.length, true);
            dv2.setUint32(24, data.length, true); dv2.setUint16(28, nameU8.length, true);
            dv2.setUint16(30, 0, true); dv2.setUint16(32, 0, true); dv2.setUint16(34, 0, true);
            dv2.setUint16(36, 0, true); dv2.setUint32(38, 0, true); dv2.setUint32(42, offset, true);
            cd.set(nameU8, 46);
            central.push(cd);
            offset += local.length;
        });
        const cdSize = central.reduce((n, c) => n + c.length, 0);
        const eocd = new Uint8Array(22);
        const dv3 = new DataView(eocd.buffer);
        dv3.setUint32(0, 0x06054b50, true); dv3.setUint16(4, 0, true); dv3.setUint16(6, 0, true);
        dv3.setUint16(8, central.length, true); dv3.setUint16(10, central.length, true);
        dv3.setUint32(12, cdSize, true); dv3.setUint32(16, offset, true); dv3.setUint16(20, 0, true);
        return new Blob([...parts, ...central, eocd], { type: 'application/zip' });
    }
    function download(blob, filename) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    function exportApp(id) {
        const a = findApp(id); if (!a) return;
        const safe = a.name.replace(/[\\/:*?"<>|]/g, '_');
        const manifest = {
            name: a.name,
            icon: a.icon || '🧩',
            entry: 'index.html',
            version: '1.0.0',
            description: '工坊生成的应用',
            exportedAt: new Date().toISOString()
        };
        const blob = makeZip({
            'manifest.json': JSON.stringify(manifest, null, 2),
            'index.html': a.html
        });
        download(blob, safe + '.zip');
        notice('已导出「' + a.name + '.zip」');
    }
    function renderWorks() {
        const pane = $('wsWorksBody'); if (!pane) return;
        const list = apps.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
        const rows = list.map(a => {
            const kb = Math.max(1, Math.round(String(a.html || '').length / 1024));
            const tone = a.accent ? ' style="background:linear-gradient(145deg,' + esc(a.accent) + '55,' + esc(a.accent) + ')"' : '';
            return '<div class="ws-work" data-id="' + esc(a.id) + '">'
                + '<span class="ws-work-ic"' + tone + '>' + esc(a.icon || '🧩') + '</span>'
                + '<div class="ws-work-tx"><b>' + esc(a.name) + '</b><small>' + esc(timeAgo(a.ts)) + ' · ' + kb + ' KB</small></div>'
                + '<div class="ws-work-btns"><button data-w="open" class="pri">打开</button><button data-w="desk">放桌面</button><button data-w="export">导出</button><button data-w="del" class="danger">删除</button></div>'
                + '</div>';
        }).join('');
        pane.innerHTML = '<p class="ws-hint">这里是你和小坊做出来的应用。删掉的作品，桌面上的图标也会一起移除。</p>'
            + (rows || '<p class="ws-hint">还没有作品。回到对话里，让小坊写一个吧。</p>');
    }
    function toggleWorks(force) {
        showWorks = typeof force === 'boolean' ? force : !showWorks;
        const c = $('wsChatPane'), w = $('wsWorksPane'), b = $('wsWorksBtn');
        if (!c || !w) return;
        c.classList.toggle('hidden', showWorks);
        w.classList.toggle('hidden', !showWorks);
        if (b) b.classList.toggle('on', showWorks);
        const comp = $('wsComposer');
        if (comp) comp.classList.toggle('hidden', showWorks);
        if (showWorks) renderWorks(); else scrollBottom();
    }

    // ───────── 体检 ─────────
    async function healthCheck() {
        const lines = [];
        lines.push('版本：' + (window.XSJ_VER || (window.BUNDLE_VER || '未知')));
        let host = '';
        try { host = new URL(API_URL).host; } catch (e) { host = API_URL; }
        lines.push('接口：' + (host || '未填写') + ' · 模型 ' + (API_MODEL || '未填写') + ' · Key ' + (API_KEY ? '已填（' + API_KEY.length + ' 位）' : '未填'));
        let chars = 0;
        try { chars = (getChars() || []).length; } catch (e) { }
        lines.push('角色数：' + chars + ' · 已装自定义应用：' + apps.length + ' 个（占用约 ' + Math.round(apps.reduce((n, a) => n + String(a.html || '').length, 0) / 1024) + ' KB）');
        try {
            if (navigator.storage && navigator.storage.estimate) {
                const e = await navigator.storage.estimate();
                const used = Math.round((e.usage || 0) / 1048576 * 10) / 10, quota = Math.round((e.quota || 0) / 1048576);
                lines.push('本机存储：已用 ' + used + ' MB / 上限约 ' + quota + ' MB');
            }
        } catch (e) { }
        let ls = 0;
        try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); ls += (k.length + String(localStorage.getItem(k) || '').length) * 2; } } catch (e) { }
        lines.push('localStorage：约 ' + Math.round(ls / 1024) + ' KB');
        if (window.__xsjDiag) lines.push('启动诊断：' + window.__xsjDiag);
        if (navigator.onLine === false) lines.push('网络：当前显示离线');
        return lines.join('\n');
    }
    async function doHealth() {
        if (busy) { notice('先等小坊把话说完'); return; }
        const rep = await healthCheck();
        if (!API_KEY) {
            appendSys('这台手机的现状：\n' + rep + '\n\n还没填 API Key，去「设置 → API 与模型」填好之后，我就能帮你逐条分析了。');
            return;
        }
        send('帮我看看这台手机现在有没有问题、要不要处理。这是我刚做的体检报告：\n' + rep);
    }

    // ───────── 绑定 ─────────
    let sugBound = false;
    function bindMsg(box) {
        if (!box || sugBound) return;
        sugBound = true;
        box.addEventListener('click', (e) => {
            const sug = e.target.closest && e.target.closest('[data-sug]');
            if (sug) { send(SUGGESTIONS[+sug.dataset.sug]); return; }
            const tw = e.target.closest && e.target.closest('[data-mk-tweak]');
            if (tw) {
                const t = TWEAKS[+tw.dataset.k]; if (!t) return;
                send('接着上面那版改：' + t[1] + '。其余功能不要丢，仍然给完整单文件 HTML。');
                return;
            }
            const b = e.target.closest && e.target.closest('[data-mk-act]');
            if (!b) return;
            const m = hist[+b.dataset.i]; if (!m) return;
            const p = pickCode(m.content); if (!p) return;
            if (b.dataset.mkAct === 'preview') openViewer(p.html, guessName(p.code));
            else installFromMsg(+b.dataset.i);
        });
    }
    function ensure() {
        if ($('workshopApp')) return;
        const el = document.createElement('div');
        el.id = 'workshopApp'; el.className = 'app-screen hidden';
        el.innerHTML =
            '<div class="ws-header">'
            + '<button type="button" class="ws-hbtn" id="wsBack" aria-label="返回"><svg viewBox="0 0 24 24"><path d="M14.5 6.5L9 12l5.5 5.5"/></svg></button>'
            + '<span class="ws-pill">工坊</span>'
            + '<div class="ws-hbtns">'
            + '<button type="button" class="ws-hbtn" id="wsWorksBtn" aria-label="我的作品"><svg viewBox="0 0 24 24"><path d="M6.5 4.5h7l5 5v10h-12z"/><path d="M13 4.5v5h5"/></svg></button>'
            + '<button type="button" class="ws-hbtn" id="wsMoreBtn" aria-label="更多"><svg viewBox="0 0 24 24"><path d="M5 7h14M5 12h14M5 17h14"/></svg></button>'
            + '</div></div>'
            + '<div class="ws-pane" id="wsChatPane"><div class="ws-body hide-scrollbar" id="wsBody"></div></div>'
            + '<div class="ws-pane hidden" id="wsWorksPane"><div class="ws-body" id="wsWorksBody"></div></div>'
            + '<div class="ws-composer" id="wsComposer">'
            + '<div class="ws-prog"><i><b id="wsProgBar"></b></i><span id="wsProgTxt">0%</span></div>'
            + '<div class="ws-box">'
            + '<textarea id="wsInput" rows="1" placeholder="输入你的问题…"></textarea>'
            + '<div class="ws-tools">'
            + '<button type="button" class="ws-plus" id="wsPlus" aria-label="上传应用"><svg viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/></svg></button>'
            + '<span class="ws-model" id="wsModel"></span>'
            + '<b class="ws-sp"></b>'
            + '<button type="button" class="ws-round" id="wsHealth" aria-label="体检"><svg viewBox="0 0 24 24"><path d="M12 20s-7-4.3-7-9.7A4 4 0 0 1 12 7.6a4 4 0 0 1 7 2.7C19 15.7 12 20 12 20z"/></svg></button>'
            + '<button type="button" class="ws-round ws-send" id="wsSend" aria-label="发送"><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button>'
            + '</div></div></div>'
            + '<input type="file" id="wsFile" accept=".html,.htm,.json,.txt,.apk,.zip" multiple style="display:none">';
        ($('callScreen') ? $('callScreen').parentElement : document.body).appendChild(el);

        $('wsBack').onclick = () => { if (typeof goHome === 'function') goHome(); };
        $('wsWorksBtn').onclick = () => toggleWorks();
        $('wsMoreBtn').onclick = () => {
            uiChoose('工坊', [
                { label: '新对话', v: 'new' },
                { label: '我的作品', v: 'works' },
                { label: '系统体检', v: 'health' },
                { label: '上传应用安装包', v: 'file' },
                { label: '取消', v: null }
            ]).then(v => {
                if (v === 'new') {
                    if (!hist.length) { notice('已经是一段新对话了'); return; }
                    uiConfirm('清空这段对话，重新开始？（已装的应用不受影响）').then(ok => {
                        if (!ok) return;
                        hist = []; saveChat(); toggleWorks(false); renderChat();
                    });
                } else if (v === 'works') toggleWorks(true);
                else if (v === 'health') doHealth();
                else if (v === 'file') $('wsFile').click();
            });
        };
        $('wsPlus').onclick = () => $('wsFile').click();
        $('wsHealth').onclick = doHealth;
        $('wsSend').onclick = () => send();
        $('wsFile').onchange = (e) => { handleFiles(e.target.files); e.target.value = ''; };

        const inp = $('wsInput');
        inp.addEventListener('input', () => autoGrow(inp));
        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
        });

        const wb = $('wsWorksBody');
        wb.addEventListener('click', (e) => {
            const b = e.target.closest && e.target.closest('[data-w]'); if (!b) return;
            const row = b.closest('.ws-work'), id = row && row.dataset.id;
            const a = findApp(id); if (!a) return;
            const act = b.dataset.w;
            if (act === 'open') openViewer(a.html, a.name, a.id);
            else if (act === 'desk') { addToDesk(a.id); notice('已放到桌面'); renderWorks(); }
            else if (act === 'export') exportApp(id);
            else if (act === 'del') {
                uiConfirm('删除「' + a.name + '」？桌面上的图标也会一起移除。').then(ok => {
                    if (!ok) return;
                    apps = apps.filter(x => x.id !== id); saveApps();
                    delete kinMem[id]; try { store.removeItem(kinKey(id)); } catch (e) { }
                    const h = getHome();
                    h.items = h.items.filter(x => !(x.t === 'a' && x.id === id));
                    h.items.forEach(x => { if (x.t === 'f' && x.apps) { const k = x.apps.indexOf(id); if (k >= 0) x.apps.splice(k, 1); } });
                    h.hidden = (h.hidden || []).filter(x => x !== id);
                    h.dock = (h.dock || []).filter(x => x !== id);
                    saveHome(h); try { renderHome(); } catch (e) { }
                    renderWorks(); notice('已删除');
                });
            }
        });
        new MutationObserver(() => {
            if (!el.classList.contains('hidden')) { renderChat(); }
        }).observe(el, { attributes: true, attributeFilter: ['class'] });
    }

    // ───────── 对外 ─────────
    window.Workshop = {
        open: function () {
            ensure();
            bindMsg($('wsBody'));
            loadApps(); loadChat();
            const m = $('wsModel'); if (m) m.textContent = '(' + (API_MODEL || '未配置模型') + ')';
            toggleWorks(false);
            renderChat();
            openApp('workshop');
            setTimeout(scrollBottom, 40);
        },
        install: function (html, name, icon) { ensure(); return window.MKAPPS.install(html, name, icon); },
        apps: function () { return apps.slice(); }
    };

    // ───────── 启动注册 ─────────
    function boot() {
        loadApps(); loadChat();
        try { if (allApps.indexOf('workshop') < 0) allApps.push('workshop'); } catch (e) { }
        try {
            GLYPH.workshop = '<path d="M20.7 18.3l-7.2-7.2a4.6 4.6 0 0 0-5.9-5.8l2.4 2.4-1.8 1.8-2.4-2.4A4.6 4.6 0 0 0 7.6 13l7.2 7.2a1 1 0 0 0 1.4 0l2.5-2.5a1 1 0 0 0 0-1.4z"/>'
                + '<path d="M15.5 4.5l4 4-1.6 1.6-4-4z"/>';
        } catch (e) { }
        try { if (typeof HOME_APPS !== 'undefined' && !HOME_APPS.some(a => a.id === 'workshop')) HOME_APPS.push({ id: 'workshop', name: '工坊', cls: 'workshop-icon', face: '🧰', go: () => window.Workshop.open() }); } catch (e) { }
        try { renderHome(); } catch (e) { }
    }
    function start() {
        if (window.storeReady && window.storeReady.then) window.storeReady.then(boot, boot);
        else boot();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
