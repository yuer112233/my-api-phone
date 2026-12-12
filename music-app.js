/* music-app.js —— 桌面 App「音乐」
 * 网易云：搜索 / 我的歌单 / 播放（现取链接）/ 歌词，播放器像真的音乐 App。
 * 和 TA 一起听：TA 会跟着歌词和进度说话，边听边聊，聊天记录按角色保存。
 * 需要先在「设置」里配好你自己的网易云中转接口（和深夜电台共用）。 */
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const esc = (s) => escapeHtml(String(s == null ? '' : s));
    const pad = (n) => String(n).padStart(2, '0');
    const fmt = (t) => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + pad(t % 60); };
    const g = (k, d) => { const v = store.getItem(k); return v == null ? d : v; };
    const s = (k, v) => { try { v == null ? store.removeItem(k) : store.setItem(k, v); } catch (e) { } };
    const cid = () => getActiveCharId();
    const who = () => (typeof activeCharName === 'function' ? activeCharName() : '') || 'TA';
    const N = () => window.NCM;

    const IP = {
        play: '<path d="M8 5.5v13l11-6.5z"/>',
        pause: '<path d="M9 6v12M15 6v12"/>',
        prev: '<path d="M6.5 5.5v13"/><path d="M18 6l-8.5 6 8.5 6z"/>',
        next: '<path d="M17.5 5.5v13"/><path d="M6 6l8.5 6L6 18z"/>',
        note: '<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2.2"/><circle cx="17" cy="16" r="2.2"/>',
        chat: '<path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6a2.5 2.5 0 0 1-2.5 2.5H11l-3.5 3v-3A2.5 2.5 0 0 1 5 12.5z"/>',
        lrc: '<path d="M5 7h14M5 12h9M5 17h11"/>',
        search: '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>',
        x: '<path d="M6 6l12 12M18 6L6 18"/>'
    };
    const ic = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + IP[k] + '</svg>';

    const S = { song: null, queue: [], qi: -1, lrc: [], tab: 'search', res: [], resTitle: '', pls: [], q: '', stage: 'play' };
    let audio = null, built = false, taBusy = false, nextAt = 0, bubbleT = 0, attempt = 0, drawerOpen = false, lrcOpen = false, qrTimer = 0;

    try { if (allApps.indexOf('music') < 0) allApps.push('music'); GLYPH.music = IP.note; } catch (e) { }

    // ───────── 持久化 ─────────
    function saveState() {
        try { s('mz_state', JSON.stringify({ song: S.song, queue: S.queue.slice(0, 50), qi: S.qi, at: Date.now() })); } catch (e) { }
    }
    function loadState() {
        try { const o = JSON.parse(g('mz_state', 'null') || 'null'); if (o && o.song) { S.song = o.song; S.queue = o.queue || []; S.qi = o.qi; } } catch (e) { }
    }
    function recent() { try { return JSON.parse(g('mz_recent', '[]') || '[]') || []; } catch (e) { return []; } }
    function pushRecent(t) {
        if (!t || !t.id) return; const a = recent().filter(x => x.id !== t.id); a.unshift({ id: t.id, name: t.name, ar: t.ar, pic: t.pic }); s('mz_recent', JSON.stringify(a.slice(0, 30)));
    }
    const chatKey = () => 'mz_chat_' + (cid() || '_');
    function chats() { try { return JSON.parse(g(chatKey(), '[]') || '[]') || []; } catch (e) { return []; } }
    function addChat(r, t) {
        t = String(t || '').trim(); if (!t) return;
        const a = chats(); a.push({ r: r, t: t.slice(0, 300), ts: Date.now() }); s(chatKey(), JSON.stringify(a.slice(-60)));
        if (drawerOpen) renderChat(); else if (r === 'ta') bubble(t);
    }

    // ───────── 歌词 ─────────
    function parseLrc(raw) {
        const out = []; String(raw || '').split('\n').forEach(line => {
            const tags = line.match(/\[\d+:\d+(?:[.:]\d+)?\]/g); if (!tags) return;
            const txt = line.replace(/\[[^\]]*\]/g, '').trim(); if (!txt) return;
            if (/^(作词|作曲|编曲|制作人|混音|母带|发行|出品|监制|OP|SP)\s*[:：]/.test(txt)) return;
            tags.forEach(tg => { const m = /\[(\d+):(\d+)(?:[.:](\d+))?\]/.exec(tg); if (!m) return; out.push({ t: (+m[1]) * 60 + (+m[2]) + (m[3] ? +('0.' + m[3]) : 0), x: txt }); });
        });
        out.sort((a, b) => a.t - b.t);
        return out;
    }
    function lineAt(pos) { let cur = ''; for (const l of S.lrc) { if (l.t <= pos + .25) cur = l.x; else break; } return cur; }

    // ───────── 外壳 ─────────
    function ensure() {
        if ($('musicApp')) return;
        const el = document.createElement('div'); el.id = 'musicApp'; el.className = 'app-screen hidden';
        el.innerHTML = '<div class="app-header"><button id="mzBack">‹ 返回</button><span>音乐</span><button class="hdr-btn" id="mzCfg">设置</button></div><div class="mz-root" id="mzRoot"></div>';
        ($('callScreen') ? $('callScreen').parentElement : document.body).appendChild(el);
        audio = new Audio(); audio.preload = 'metadata'; audio.setAttribute('playsinline', ''); el.appendChild(audio);
        $('mzBack').onclick = () => { if (S.stage !== 'play') { stageHome(); return; } if (typeof goHome === 'function') goHome(); };
        $('mzCfg').onclick = settings;
        if (window.mountCharBar) mountCharBar('musicApp', () => { renderChat(); updateHero(); });
        audio.addEventListener('timeupdate', tick);
        audio.addEventListener('play', () => { attempt = 0; document.querySelector('.mz-disc') && document.querySelector('.mz-disc').classList.add('spin'); schedule(); updateHero(); });
        audio.addEventListener('pause', () => { const d = document.querySelector('.mz-disc'); if (d) d.classList.remove('spin'); updateHero(); });
        audio.addEventListener('loadedmetadata', tick);
        audio.addEventListener('ended', () => next());
        audio.addEventListener('error', onAudioError);
        loadState();
        new MutationObserver(() => { if (!el.classList.contains('hidden')) render(); }).observe(el, { attributes: true, attributeFilter: ['class'] });
        setInterval(() => { if (!$('musicApp').classList.contains('hidden') && audio && !audio.paused) { tick(); if (Date.now() >= nextAt && !taBusy && !document.hidden) react(); } }, 1000);
    }
    function stageHome() { if (typeof goHome === 'function') goHome(); }
    window.MusicApp = {
        open: (q) => { ensure(); openApp('music'); if (q) setTimeout(() => { S.tab = 'search'; S.q = q; render(); doSearch(q); }, 60); },
        search: (q) => { ensure(); openApp('music'); S.tab = 'search'; S.q = q || ''; render(); if (q) doSearch(q); }
    };

    function stage() {
        const n = N();
        if (!n || !n.base()) return g('mz_skip', '') === '1' ? 'play' : 'setup';
        if (!n.loggedIn()) return (g('mz_skip', '') === '1' || g('mz_nologin', '') === '1') ? 'play' : 'login';
        return 'play';
    }
    function render() {
        ensure(); const root = $('mzRoot'); if (!root) return;
        const st = S.stage = stage();
        stopQr();
        if (st === 'setup') { root.innerHTML = drawSetup(); bindGate(); return; }
        if (st === 'login') { root.innerHTML = drawLogin(); bindLogin(); return; }
        root.innerHTML = '<div class="mz-hero" id="mzHero"></div><div class="mz-tabs" id="mzTabs"><button data-tab="search"' + (S.tab === 'search' ? ' class="on"' : '') + '>搜索</button><button data-tab="pl"' + (S.tab === 'pl' ? ' class="on"' : '') + '>歌单</button><button data-tab="recent"' + (S.tab === 'recent' ? ' class="on"' : '') + '>最近</button></div><div class="mz-body" id="mzBody"></div>' +
            '<div class="mz-drawer" id="mzDrawer"><div class="mz-dh"><b>和 ' + esc(who()) + ' 一起听</b><button id="mzDrawerX" aria-label="关闭">' + ic('x') + '</button></div><div class="mz-chat" id="mzChat"></div><div class="mz-inrow"><input id="mzIn" placeholder="边听边说点什么…" autocomplete="off"><button id="mzSend">发送</button></div></div>' +
            '<div class="mz-lrc hidden" id="mzLrc" style="display:none"></div>';
        updateHero(); renderBody(); renderChat(); bindPlay();
        if (drawerOpen) $('mzDrawer').classList.add('on');
        if (lrcOpen) openLrc(true);
    }

    // ───────── 接入 / 登录 ─────────
    function drawSetup() {
        const CMD_DOCKER = 'docker run -d --name ncm -p 3000:3000 --restart always binaryify/netease_cloud_music_api';
        const VER = '用 GitHub 登录 vercel.com，Fork 并部署 <code>neteasecloudmusicapi-enhanced/api-enhanced</code>，就能拿到一个 https 地址';
        return '<div class="mz-gate"><div class="mz-gh"><div class="ico">' + ic('note') + '</div><h2>接上你的网易云</h2><p>音乐 App 需要一个只属于你的中转接口。已经配置过「深夜电台」的话，这里会自动沿用。</p></div>' +
            '<ol class="mz-steps"><li>有服务器的话，一条命令跑起来（需要 Docker）：<code class="mz-cmd" data-cp="' + esc(CMD_DOCKER) + '">' + esc(CMD_DOCKER) + '</code></li>' +
            '<li>用 Nginx 反代到你的域名并申请 https 证书（手机只肯连 https）</li>' +
            '<li>把 <code>https://你的域名</code> 粘到下面</li></ol>' +
            '<p class="mz-msg" style="text-align:left;color:var(--text-sub)">没有服务器？' + VER + '</p>' +
            '<div class="mz-form"><input id="mzBase" class="input-text" placeholder="https://你的接口地址" autocapitalize="off" autocorrect="off" spellcheck="false" value="' + esc((N() && N().base()) || '') + '"><button class="mz-btn solid" id="mzBaseOk">检测并保存</button></div>' +
            '<div class="mz-msg" id="mzGateMsg"></div>' +
            '<button class="mz-link" id="mzSkip">先不接网易云，进去看看</button></div>';
    }
    function bindGate() {
        $('mzBase').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) $('mzBaseOk').click(); });
        document.querySelectorAll('.mz-cmd').forEach(el => el.onclick = () => {
            const t = el.getAttribute('data-cp') || el.textContent;
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(() => { $('mzGateMsg').textContent = '已复制'; }, () => uiAlert('复制失败，长按手动复制'));
                else { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); $('mzGateMsg').textContent = '已复制'; }
            } catch (e) { uiAlert('复制失败，长按手动复制'); }
        });
        $('mzBaseOk').onclick = async () => {
            const u = $('mzBase').value.trim(), msg = $('mzGateMsg'); const n = N();
            if (!n) { msg.textContent = '网易云模块没加载出来，重新打开一次试试'; return; }
            if (!/^https:\/\//i.test(u)) { msg.textContent = '地址要以 https:// 开头'; return; }
            const old = n.base(); n.setBase(u); msg.textContent = '检测中…';
            try { const j = await n.ping(); if (j.code !== 200) throw new Error('接口有回应但不正常，确认部署的是 api-enhanced'); s('mz_skip', null); render(); }
            catch (e) { n.setBase(old); msg.textContent = e.message; }
        };
        $('mzSkip').onclick = () => { s('mz_skip', '1'); render(); };
    }
    function stopQr() { clearInterval(qrTimer); qrTimer = 0; }
    function drawLogin() {
        return '<div class="mz-gate"><div class="mz-gh"><div class="ico">' + ic('note') + '</div><h2>登录网易云</h2><p>用网易云 App 扫一扫下面的二维码。登录信息只保存在这台手机里。</p></div>' +
            '<div class="mz-qr" id="mzQr"><span>正在生成二维码</span></div><div class="mz-msg" id="mzQrMsg"></div>' +
            '<div class="mz-form"><button class="mz-btn" id="mzQrAgain">重新生成</button><button class="mz-btn" id="mzBaseChg">换接口地址</button></div>' +
            '<button class="mz-link" id="mzNoLogin">先不登录，直接进入</button></div>';
    }
    function bindLogin() {
        const draw = async () => {
            stopQr(); const n = N(); $('mzQr').innerHTML = '<span>正在生成二维码</span>'; $('mzQrMsg').textContent = '';
            try {
                const q = await n.qrStart(); $('mzQr').innerHTML = '<img alt="二维码" src="' + q.img + '">'; $('mzQrMsg').textContent = '等待扫码';
                qrTimer = setInterval(async () => {
                    try {
                        const c = await n.qrCheck(q.key);
                        if (c === 803) { stopQr(); s('mz_nologin', null); render(); }
                        else if (c === 802) $('mzQrMsg').textContent = '已扫码，请在手机上点确认';
                        else if (c === 800) { stopQr(); $('mzQr').innerHTML = '<span>二维码过期了</span>'; $('mzQrMsg').textContent = '点「重新生成」'; }
                    } catch (e) { }
                }, 2500);
            } catch (e) { $('mzQr').innerHTML = '<span>没生成出来</span>'; $('mzQrMsg').textContent = e.message || '接口没响应'; }
        };
        $('mzQrAgain').onclick = draw;
        $('mzBaseChg').onclick = () => { if (N()) N().setBase(''); s('mz_skip', null); render(); };
        $('mzNoLogin').onclick = () => { s('mz_nologin', '1'); render(); };
        draw();
    }

    // ───────── 播放页 ─────────
    function updateHero() {
        const hero = $('mzHero'); if (!hero) return;
        const t = S.song, playing = !!(audio && !audio.paused && t);
        hero.style.setProperty('--pic', t && t.pic ? 'url("' + String(t.pic).replace(/"/g, '') + '?param=300y300")' : 'none');
        const lr = lineAt(audio ? audio.currentTime || 0 : 0);
        hero.innerHTML = '<div class="mz-top"><div class="mz-disc' + (playing ? ' spin' : '') + '">' +
            (t && t.pic ? '<img alt="" src="' + esc(t.pic) + '?param=200y200">' : ic('note')) + '</div>' +
            '<div class="mz-meta"><b>' + (t ? esc(t.name) : '还没有在听歌') + '</b><small>' + (t ? esc(t.ar || '') : '搜一首歌，或者从歌单里挑一首') + '</small></div></div>' +
            '<div class="mz-live" id="mzLive">' + (lr ? esc(lr) : (t ? '正在播放' : '点下面的搜索找歌')) + '</div>' +
            '<input type="range" class="mz-seek" id="mzSeek" min="0" max="1" step="0.1" value="0">' +
            '<div class="mz-times"><span id="mzCur">0:00</span><span id="mzDur">--:--</span></div>' +
            '<div class="mz-ctl"><button id="mzPrev" aria-label="上一首">' + ic('prev') + '</button>' +
            '<button id="mzPlay" class="big" aria-label="播放">' + (playing ? ic('pause') : ic('play')) + '</button>' +
            '<button id="mzNext" aria-label="下一首">' + ic('next') + '</button></div>' +
            '<div class="mz-acts"><button id="mzLrcBtn">' + ic('lrc') + '<small>歌词</small></button><button id="mzChatBtn">' + ic('chat') + '<small>一起听</small></button>' +
            '<button data-tab="search">' + ic('search') + '<small>搜索</small></button><button data-tab="pl">' + ic('note') + '<small>歌单</small></button></div>' +
            '<div class="mz-bub" id="mzBub"></div>';
        const sk = $('mzSeek');
        if (sk) {
            sk.addEventListener('input', () => { if (!audio) return; $('mzCur').textContent = fmt(+sk.value); sk.style.setProperty('--p', (+sk.value / (+sk.max || 1) * 100) + '%'); });
            sk.addEventListener('change', () => { if (audio) audio.currentTime = +sk.value; });
        }
        $('mzPlay').onclick = () => {
            if (!S.song) { S.tab = 'search'; render(); return; }
            if (!audio.src) { start(S.song); return; }
            if (audio.paused) audio.play().catch(() => uiAlert('播放被浏览器拦了，再点一次'));
            else audio.pause();
        };
        $('mzPrev').onclick = () => step(-1);
        $('mzNext').onclick = () => next();
        $('mzLrcBtn').onclick = () => openLrc(!lrcOpen);
        $('mzChatBtn').onclick = () => { drawerOpen = true; $('mzDrawer').classList.add('on'); renderChat(); };
        hero.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; render(); });
        if (lrcOpen && $('mzLrc')) { $('mzLrc').style.display = 'flex'; }
    }
    function tick() {
        if (!audio) return; const d = audio.duration || 0, c = audio.currentTime || 0;
        const sk = $('mzSeek'), cur = $('mzCur'), dur = $('mzDur'), live = $('mzLive');
        if (sk) { sk.max = d || 1; sk.value = c; sk.style.setProperty('--p', (c / (d || 1) * 100) + '%'); }
        if (cur) cur.textContent = fmt(c);
        if (dur) dur.textContent = d ? fmt(d) : '--:--';
        const lr = lineAt(c);
        if (live) live.textContent = lr || (S.song ? (audio.paused ? '已暂停' : '正在播放') : '点下面的搜索找歌');
        if (lrcOpen) markLrc(c);
    }
    function bindPlay() {
        const tabs = $('mzTabs'); if (tabs) tabs.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; render(); });
        const dx = $('mzDrawerX'); if (dx) dx.onclick = () => { drawerOpen = false; $('mzDrawer').classList.remove('on'); };
        const send = () => { const i = $('mzIn'), v = i ? i.value : ''; if (i) i.value = ''; userSay(v); };
        const sb = $('mzSend'); if (sb) sb.onclick = send;
        const inp = $('mzIn'); if (inp) inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); } });
    }
    function step(d) {
        if (S.queue.length > 1) { const i = (S.qi + d + S.queue.length) % S.queue.length; start(S.queue[i], i); }
        else if (audio && isFinite(audio.duration)) audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + d * 15));
    }
    function next() { if (S.queue.length > 1) { const i = (S.qi + 1) % S.queue.length; start(S.queue[i], i); } }

    async function start(t, i) {
        if (!t || !t.id) return;
        if (typeof i === 'number') S.qi = i;
        S.song = t; S.lrc = []; S.lrcText = ''; attempt = 0; saveState(); pushRecent(t); render();
        try {
            const u = await N().songUrl(t.id);
            if (!u || !u.url) throw new Error('这首歌没有可用的播放链接（可能没版权或需要登录）');
            audio.src = u.url; audio.play().catch(() => { });
            if (lrcOpen) openLrc(true);
        } catch (e) { uiAlert(e.message || '播放失败', 2600); }
        N().lyric(t.id).then(l => {
            if (S.song !== t) return;
            S.lrc = parseLrc(l);
            if (lrcOpen) openLrc(true);
            if (S.lrc.length) tick();
        }).catch(() => { });
    }
    function onAudioError() {
        if (!S.song) return;
        if (attempt < 1) {   // 链接过期：重新取一次，从原来的位置接着播
            attempt++; const at1 = audio.currentTime || 0;
            N().songUrl(S.song.id).then(u => { if (u && u.url) { audio.src = u.url; audio.addEventListener('loadedmetadata', () => { try { audio.currentTime = at1; audio.play(); } catch (e) { } }, { once: true }); } }).catch(() => { });
            return;
        }
        uiAlert('这首播不了（链接失效或格式不支持），换一首试试', 2400);
    }

    // ───────── 列表 ─────────
    function renderBody() {
        const body = $('mzBody'); if (!body) return;
        if (S.tab === 'search') {
            body.innerHTML = '<div class="mz-search"><input id="mzQ" placeholder="搜歌名 / 歌手" autocomplete="off" value="' + esc(S.q) + '"><button id="mzGo">搜索</button></div><div id="mzRes"></div>';
            $('mzGo').onclick = () => doSearch($('mzQ').value.trim());
            $('mzQ').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); doSearch($('mzQ').value.trim()); } });
            paintRes();
            return;
        }
        if (S.tab === 'pl') {
            body.innerHTML = '<div id="mzRes"><p class="mz-sys">读取你的歌单…</p></div>';
            loadPlaylists();
            return;
        }
        const arr = recent();
        body.innerHTML = '<p class="mz-hr">最近播放</p><div id="mzRes"></div>';
        const box = $('mzRes');
        if (!arr.length) { box.innerHTML = '<p class="mz-sys">还没有播放记录</p>'; return; }
        box.innerHTML = arr.map((t, i) => songRow(t, i)).join('');
        bindSongs(arr);
    }
    function songRow(t, i) {
        return '<div class="mz-song" data-i="' + i + '"><i>' + (t.pic ? '<img alt="" src="' + esc(t.pic) + '?param=100y100">' : '♪') + '</i><div><b>' + esc(t.name) + '</b><small>' + esc(t.ar || '') + '</small></div><span class="pl">' + (S.song && S.song.id === t.id ? '在放' : '▷') + '</span></div>';
    }
    function bindSongs(arr) {
        const box = $('mzRes'); if (!box) return;
        box.querySelectorAll('.mz-song').forEach(el => el.onclick = () => start(arr[+el.dataset.i], +el.dataset.i));
    }
    function paintRes() {
        const box = $('mzRes'); if (!box) return;
        if (!S.res.length) { box.innerHTML = '<p class="mz-sys">' + (S.resTitle ? '没有结果' : '搜一首歌，或者看看「歌单」和「最近」') + '</p>'; return; }
        box.innerHTML = (S.resTitle ? '<p class="mz-hr">' + esc(S.resTitle) + '</p>' : '') + S.res.map((t, i) => songRow(t, i)).join('');
        bindSongs(S.res);
    }
    async function doSearch(q) {
        if (!q) return; const n = N(); if (!n || !n.base()) { uiAlert('还没有接上网易云接口'); return; }
        S.q = q; S.resTitle = '搜索：' + q;
        const box = $('mzRes'); if (box) box.innerHTML = '<p class="mz-sys">搜索中…</p>';
        try { S.res = await n.search(q); paintRes(); if (!S.res.length && box) box.innerHTML = '<p class="mz-sys">没搜到，换个关键词试试</p>'; }
        catch (e) { if (box) box.innerHTML = '<p class="mz-sys">' + esc(e.message || '搜索失败') + '</p>'; }
    }
    async function loadPlaylists() {
        const n = N(); const box = $('mzRes'); if (!box) return;
        try {
            const pls = await n.playlists(); S.pls = pls;
            if (!pls.length) { box.innerHTML = '<p class="mz-sys">没读到歌单。' + (n.loggedIn() ? '可能刚登录，退出后重新扫一次码。' : '登录网易云之后才能看到自己的歌单。') + '</p>'; return; }
            box.innerHTML = '<p class="mz-hr">我的歌单</p>' + pls.map((p, i) => '<div class="mz-song" data-pl="' + i + '"><i>♫</i><div><b>' + esc(p.name) + '</b><small>' + esc(p.n) + ' 首</small></div><span class="pl">›</span></div>').join('');
            box.querySelectorAll('[data-pl]').forEach(el => el.onclick = async () => {
                const p = pls[+el.dataset.pl]; box.innerHTML = '<p class="mz-sys">读取中…</p>';
                try { S.res = await n.tracks(p.id); S.resTitle = p.name; S.tab = 'search'; S.q = ''; renderBody(); paintRes(); } catch (e) { box.innerHTML = '<p class="mz-sys">' + esc(e.message || '读不出来') + '</p>'; }
            });
        } catch (e) { box.innerHTML = '<p class="mz-sys">' + esc(e.message || '读不出来') + '</p>'; }
    }

    // ───────── 歌词层 ─────────
    function openLrc(on) {
        lrcOpen = !!on;
        let el = $('mzLrc');
        if (!on) { if (el) { el.style.display = 'none'; el.classList.add('hidden'); } return; }
        if (!el) { el = document.createElement('div'); el.id = 'mzLrc'; el.className = 'mz-lrc'; $('mzRoot').appendChild(el); }
        el.style.display = 'flex'; el.classList.remove('hidden');
        el.innerHTML = '<div class="lh"><button id="mzLrcX">收起</button><b>' + esc(S.song ? S.song.name : '歌词') + '</b><button id="mzLrcChat">一起听</button></div><div class="lb" id="mzLb"></div>';
        $('mzLrcX').onclick = () => openLrc(false);
        $('mzLrcChat').onclick = () => { openLrc(false); drawerOpen = true; $('mzDrawer').classList.add('on'); renderChat(); };
        const lb = $('mzLb');
        if (!S.lrc.length) lb.innerHTML = '<p style="color:var(--text-sub);font-size:13px">' + (S.song ? '这首歌暂时没有歌词' : '先选一首歌') + '</p>';
        else lb.innerHTML = S.lrc.map((l, i) => '<p data-i="' + i + '">' + esc(l.x) + '</p>').join('');
        markLrc(audio ? audio.currentTime : 0, true);
    }
    function markLrc(pos, force) {
        const lb = $('mzLb'); if (!lb) return;
        let idx = -1; S.lrc.forEach((l, i) => { if (l.t <= pos + .25) idx = i; });
        const ps = lb.querySelectorAll('p[data-i]');
        ps.forEach((p, i) => p.classList.toggle('cur', i === idx));
        const cur = ps[idx];
        if (cur && (force || cur.dataset.seen !== '1')) { cur.dataset.seen = '1'; try { lb.scrollTo({ top: Math.max(0, cur.offsetTop - lb.clientHeight * 0.45), behavior: 'smooth' }); } catch (e) { } }
    }

    // ───────── 一起听 ─────────
    function renderChat() {
        const box = $('mzChat'); if (!box) return;
        const arr = chats();
        box.innerHTML = arr.length ? arr.map(m => '<div class="mz-msg' + (m.r === 'me' ? ' me' : '') + '"><small>' + (m.r === 'me' ? '我' : esc(who())) + '</small>' + esc(m.t) + '</div>').join('') : '<div class="mz-empty">选一首歌开始吧<br>TA 会跟着歌词和你聊两句</div>';
        box.scrollTop = box.scrollHeight;
    }
    function bubble(t) {
        const b = $('mzBub'); if (!b) return; b.textContent = t; b.classList.add('on');
        clearTimeout(bubbleT); bubbleT = setTimeout(() => b.classList.remove('on'), 6000);
    }
    function schedule() { const base = { quiet: 300, mid: 150, chatty: 80 }[g('mz_freq', 'mid')] || 150; nextAt = Date.now() + (base * (0.75 + Math.random() * 0.5)) * 1000; }
    function mediaCtx() {
        const pos = audio ? audio.currentTime || 0 : 0, d = audio ? audio.duration || 0 : 0;
        let t = '我们正在一起听《' + (S.song ? S.song.name : '') + '》' + (S.song && S.song.ar ? ' - ' + S.song.ar : '') + '，' + (audio && !audio.paused ? '正在播放' : '已暂停') + '，进度 ' + fmt(pos) + (d ? ' / ' + fmt(d) : '') + '。';
        const around = S.lrc.filter(l => l.t <= pos + 1).slice(-3);
        if (around.length) t += '\n刚唱到：' + around.map(l => l.x).join(' / ');
        else t += '\n（没有歌词：你听不到声音，只知道歌名和进度，不要编造歌词，可以聊这首歌本身或问我听到了什么。）';
        const h = chats().slice(-6); if (h.length) t += '\n刚聊过：' + h.map(m => (m.r === 'me' ? '我：' : '你：') + m.t).join(' / ');
        return t;
    }
    async function react() {
        if (taBusy || !S.song || !cid()) return;
        if (!(typeof API_KEY !== 'undefined' && API_KEY)) return;
        taBusy = true;
        try {
            const r = oneLine(await callPersona(cid(), timeContext() + '\n' + mediaCtx() + '\n请像真的坐在我旁边一起听歌一样，自然地说一句（口语，30字内，可以跟着歌词感叹、问我、或做个小动作；别总结、别报进度、别说系统）。只输出这句话。', 1.0));
            if (r) addChat('ta', r);
        } catch (e) { } finally { taBusy = false; schedule(); }
    }
    async function userSay(text) {
        text = String(text || '').trim(); if (!text) return;
        addChat('me', text); renderChat();
        if (!(typeof API_KEY !== 'undefined' && API_KEY)) { if (typeof needKey === 'function') needKey(); return; }
        if (!S.song) { addChat('ta', '（先选一首歌吧）'); renderChat(); return; }
        taBusy = true;
        try {
            const r = oneLine(await callPersona(cid(), timeContext() + '\n' + mediaCtx() + '\n我对你说：「' + text + '」。像一起听歌时聊天那样回我（口语，1-2句）。只输出这句话。', 1.0));
            if (r) addChat('ta', r);
        } catch (e) { uiAlert('TA 没回上：' + (e.message || e), 2200); }
        taBusy = false; schedule(); renderChat();
    }

    // ───────── 设置 ─────────
    async function settings() {
        const n = N(); if (!n) { uiAlert('网易云模块没加载出来'); return; }
        const v = await uiChoose('音乐设置', [
            { label: n.base() ? '重新填写接口地址' : '填写接口地址', v: 'base' },
            { label: n.loggedIn() ? '退出网易云登录' : '登录网易云（扫码）', v: 'login' },
            { label: '和 TA 插话频率：' + ({ quiet: '安静', mid: '适中', chatty: '话多' }[g('mz_freq', 'mid')] || '适中'), v: 'freq' },
            { label: '关闭', v: null }
        ]);
        if (v === 'base') { n.setBase(''); s('mz_skip', null); render(); }
        else if (v === 'login') { if (n.loggedIn()) { n.logout(); s('mz_nologin', null); render(); } else { s('mz_nologin', null); render(); } }
        else if (v === 'freq') { const cur = g('mz_freq', 'mid'); s('mz_freq', cur === 'quiet' ? 'mid' : cur === 'mid' ? 'chatty' : 'quiet'); uiAlert('已经换成：' + ({ quiet: '安静', mid: '适中', chatty: '话多' }[g('mz_freq', 'mid')]), 1600); }
    }

    // 让平时的聊天知道我们在听什么
    const _peek = window.peekContext;
    window.peekContext = function (c) {
        let t = ''; try { t = _peek ? _peek(c) : ''; } catch (e) { }
        try {
            if (S.song && audio && !audio.paused) t += '\n【此刻我们正在一起听《' + S.song.name + '》' + (S.song.ar ? ' - ' + S.song.ar : '') + '，进度 ' + fmt(audio.currentTime) + (lineAt(audio.currentTime) ? '，正在唱：' + lineAt(audio.currentTime) : '') + '】';
            else if (S.song) t += '\n【刚在听《' + S.song.name + '》' + (S.song.ar ? ' - ' + S.song.ar : '') + '】';
        } catch (e) { }
        return t;
    };
    window.musicNow = () => ({ title: S.song ? S.song.name : '', playing: !!(audio && !audio.paused && S.song), kind: 'audio' });
    window.addEventListener('pagehide', saveState);
})();
